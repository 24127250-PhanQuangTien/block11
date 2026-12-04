import { WebSocketServer, WebSocket } from 'ws';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { sanitizeMessageContent, formatMessageResponse } from './sanitizer.js';

const prisma = new PrismaClient();

const MAX_FRAME_BYTES = 64 * 1024; // spec §5 rule 9
const MAX_CONTENT_BYTES = 10 * 1024; // spec §5 rule 3
const HEARTBEAT_MS = 30_000; // spec §5 rule 8

const roomIdSchema = z.number().int().positive();

const joinSchema = z.object({
  type: z.literal('join'),
  roomId: roomIdSchema,
  displayName: z.string().trim().min(1).max(30),
});

const sendSchema = z.object({
  type: z.literal('message:send'),
  clientMessageId: z.string().min(8).max(64),
  roomId: roomIdSchema,
  content: z.string(),
  imageId: z.string().regex(/^[0-9a-f]{32}$/).optional().nullable(),
});

class WsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function send(ws, frame) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
}

function sendError(ws, code, message, clientMessageId) {
  const frame = { type: 'error', code, message };
  if (clientMessageId) frame.clientMessageId = clientMessageId;
  send(ws, frame);
}

export function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_FRAME_BYTES });
  /** @type {Map<number, Set<WebSocket>>} */
  const rooms = new Map();
  /** @type {Map<WebSocket, {roomId: number, displayName: string}>} */
  const clients = new Map();
  const debug = process.env.DEBUG === '1' || process.env.DEBUG === 'true';
  const log = (...args) => { if (debug) console.log('[WS]', ...args); };

  function leaveRoom(ws) {
    const info = clients.get(ws);
    if (!info) return;
    const set = rooms.get(info.roomId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) rooms.delete(info.roomId);
    }
    clients.delete(ws);
  }

  async function handleJoin(ws, packet) {
    const parsed = joinSchema.safeParse(packet);
    if (!parsed.success) return sendError(ws, 'INVALID_PAYLOAD', 'Invalid join payload');
    const { roomId, displayName } = parsed.data;

    const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
    if (!room) return sendError(ws, 'INVALID_PAYLOAD', 'Room not found');

    leaveRoom(ws);
    clients.set(ws, { roomId, displayName });
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(ws);
    log(`join room=${roomId} name=${displayName} size=${rooms.get(roomId).size}`);
    send(ws, { type: 'joined', roomId });
  }

  async function handleSend(ws, packet) {
    const cmid = typeof packet.clientMessageId === 'string' && packet.clientMessageId.length <= 64
      ? packet.clientMessageId
      : undefined;

    const info = clients.get(ws);
    if (!info) return sendError(ws, 'NOT_IN_ROOM', 'Join a room first', cmid);

    if (typeof packet.content === 'string' && Buffer.byteLength(packet.content, 'utf8') > MAX_CONTENT_BYTES) {
      return sendError(ws, 'TOO_LARGE', 'Content exceeds 10 KB', cmid);
    }

    const parsed = sendSchema.safeParse(packet);
    if (!parsed.success) return sendError(ws, 'INVALID_PAYLOAD', 'Invalid message payload', cmid);
    const { clientMessageId, roomId, content } = parsed.data;
    const imageId = parsed.data.imageId || null;

    if (info.roomId !== roomId) {
      return sendError(ws, 'NOT_IN_ROOM', 'Not joined to this room', clientMessageId);
    }

    const { contentHtml, contentText } = sanitizeMessageContent(content);
    if (!contentText && !imageId) {
      return sendError(ws, 'EMPTY_CONTENT', 'Message content cannot be empty', clientMessageId);
    }

    const ackExisting = (existing) => {
      if (existing.roomId !== roomId) {
        return sendError(ws, 'INVALID_PAYLOAD', 'clientMessageId already used', clientMessageId);
      }
      // Idempotent retry: re-ack the stored row, never re-broadcast (spec §5 rule 7).
      send(ws, { type: 'message:ack', clientMessageId, message: formatMessageResponse(existing) });
    };

    let saved;
    try {
      // Retries of an already-saved message (possibly with an attached image) must re-ack,
      // not fail the image check.
      const existing = await prisma.message.findUnique({ where: { clientMessageId }, include: { image: true } });
      if (existing) return ackExisting(existing);

      saved = await prisma.$transaction(async (tx) => {
        if (imageId) {
          // Atomic claim: only one message can move the image from unattached to attached.
          const claimed = await tx.image.updateMany({
            where: { id: imageId, status: 'unattached' },
            data: { status: 'attached' },
          });
          if (claimed.count !== 1) throw new WsError('IMAGE_INVALID', 'Image not found or already used');
        }
        return tx.message.create({
          data: {
            roomId,
            displayName: info.displayName,
            clientMessageId,
            contentFormat: 'html',
            contentVersion: 1,
            contentHtml,
            contentText,
            imageId,
          },
          include: { image: true },
        });
      });
    } catch (err) {
      if (err instanceof WsError) return sendError(ws, err.code, err.message, clientMessageId);
      if (err?.code === 'P2002') {
        const target = String(err.meta?.target ?? '');
        if (target.includes('imageId')) {
          return sendError(ws, 'IMAGE_INVALID', 'Image already used', clientMessageId);
        }
        try {
          const existing = await prisma.message.findUnique({ where: { clientMessageId }, include: { image: true } });
          if (existing) return ackExisting(existing);
        } catch (lookupErr) {
          console.error('[WS] duplicate lookup failed:', lookupErr);
        }
      }
      console.error('[WS] DB error while saving message:', err);
      return sendError(ws, 'DB_ERROR', 'Database error', clientMessageId);
    }

    // Persisted: ack the sender, then broadcast to the OTHER connections in this room only.
    const message = formatMessageResponse(saved);
    send(ws, { type: 'message:ack', clientMessageId, message });
    const payload = JSON.stringify({ type: 'message:new', message });
    for (const peer of rooms.get(roomId) ?? []) {
      if (peer !== ws && peer.readyState === WebSocket.OPEN) peer.send(payload);
    }
    log(`message id=${message.id} room=${roomId} peers=${(rooms.get(roomId)?.size ?? 1) - 1}`);
  }

  wss.on('connection', (ws) => {
    log('connected');
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', async (data, isBinary) => {
      let packet;
      try {
        packet = JSON.parse(isBinary ? Buffer.from(data).toString('utf8') : data.toString());
      } catch {
        return sendError(ws, 'INVALID_PAYLOAD', 'Frame is not valid JSON');
      }
      if (!packet || typeof packet !== 'object' || Array.isArray(packet) || typeof packet.type !== 'string') {
        return sendError(ws, 'INVALID_PAYLOAD', 'Frame must be a JSON object with a type');
      }

      try {
        if (packet.type === 'join') return await handleJoin(ws, packet);
        if (packet.type === 'message:send') return await handleSend(ws, packet);
        return sendError(ws, 'INVALID_PAYLOAD', `Unknown frame type: ${packet.type.slice(0, 32)}`);
      } catch (err) {
        console.error('[WS] handler error:', err);
        return sendError(ws, 'DB_ERROR', 'Server error');
      }
    });

    ws.on('close', () => {
      leaveRoom(ws);
      log('closed');
    });
    ws.on('error', () => ws.terminate());
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        leaveRoom(ws);
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
