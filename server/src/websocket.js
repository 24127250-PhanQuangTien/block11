import { WebSocketServer } from 'ws';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { sanitizeMessageContent, formatMessageResponse } from './sanitizer.js';

const prisma = new PrismaClient();

const sendSchema = z.object({
  type: z.literal('message:send'),
  clientMessageId: z.string().min(1),
  roomId: z.number().int(),
  content: z.string(),
  imageId: z.string().optional().nullable(),
});

const joinSchema = z.object({
  type: z.literal('join'),
  roomId: z.number().int(),
  displayName: z.string().min(1).max(50),
});

export function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map();
  const clients = new Map();

  const isDebug = process.env.DEBUG === '1' || process.env.DEBUG === 'true';

  wss.on('connection', (ws) => {
    if (isDebug) console.log('[WS] New client connected');
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', async (data) => {
      if (data.length > 64 * 1024) {
        return ws.send(JSON.stringify({ code: 'TOO_LARGE', message: 'Payload too large' }));
      }
      let packet;
      try {
        packet = JSON.parse(data.toString());
      } catch {
        return ws.send(JSON.stringify({ code: 'INVALID_PAYLOAD', message: 'Invalid JSON payload' }));
      }

      if (packet.type === 'join') {
        const parseResult = joinSchema.safeParse(packet);
        if (!parseResult.success) {
          if (isDebug) console.log('[WS] Invalid join payload:', packet);
          return ws.send(JSON.stringify({ code: 'INVALID_PAYLOAD', message: 'Invalid join payload' }));
        }
        const roomId = Number(parseResult.data.roomId);
        const displayName = parseResult.data.displayName;

        if (isDebug) console.log(`[WS] join received: roomId=${roomId} (${typeof roomId}), displayName=${displayName}`);

        const existing = clients.get(ws);
        if (existing) {
          const oldSet = rooms.get(existing.roomId);
          if (oldSet) {
            oldSet.delete(ws);
            if (oldSet.size === 0) rooms.delete(existing.roomId);
          }
        }
        clients.set(ws, { roomId, displayName });
        if (!rooms.has(roomId)) rooms.set(roomId, new Set());
        rooms.get(roomId).add(ws);

        if (isDebug) {
          const roomSet = rooms.get(roomId);
          console.log(`[WS] Room ${roomId} connection count: ${roomSet ? roomSet.size : 0}`);
        }

        return ws.send(JSON.stringify({ type: 'joined', roomId }));
      }

      if (packet.type === 'message:send') {
        const clientInfo = clients.get(ws);
        if (!clientInfo) {
          return ws.send(JSON.stringify({ code: 'NOT_IN_ROOM', message: 'Not joined any room' }));
        }
        const parseResult = sendSchema.safeParse(packet);
        if (!parseResult.success) {
          return ws.send(JSON.stringify({ code: 'INVALID_PAYLOAD', message: 'Invalid message payload' }));
        }
        const { clientMessageId, roomId, content, imageId } = parseResult.data;
        if (clientInfo.roomId !== roomId) {
          return ws.send(JSON.stringify({ code: 'NOT_IN_ROOM', message: 'Room ID mismatch' }));
        }
        const { contentHtml: sanitizedHtml, contentText: plainText } = sanitizeMessageContent(content);
        const hasImage = Boolean(imageId);

        if (!plainText && !hasImage) {
          return ws.send(JSON.stringify({ clientMessageId, code: 'EMPTY_CONTENT', message: 'Message content cannot be empty' }));
        }

        try {
          let savedMessage;
          await prisma.$transaction(async (tx) => {
            if (imageId) {
              const imgRecord = await tx.image.findUnique({ where: { id: imageId } });
              if (!imgRecord || imgRecord.status !== 'unattached') {
                throw new Error('IMAGE_INVALID');
              }
              await tx.image.update({ where: { id: imageId }, data: { status: 'attached' } });
            }
            savedMessage = await tx.message.create({
              data: {
                roomId,
                displayName: clientInfo.displayName,
                clientMessageId,
                contentFormat: 'html',
                contentVersion: 1,
                contentHtml: sanitizedHtml,
                contentText: plainText,
                imageId: imageId || null,
              },
              include: { image: true },
            });
          });

          const formatted = formatMessageResponse(savedMessage);
          ws.send(JSON.stringify({ type: 'message:ack', clientMessageId, message: formatted }));

          const roomSet = rooms.get(roomId);
          if (roomSet) {
            const broadcastPayload = JSON.stringify({ type: 'message:new', message: formatted });
            for (const clientWs of roomSet) {
              if (clientWs.readyState === ws.OPEN) {
                clientWs.send(broadcastPayload);
              }
            }
          }
        } catch (err) {
          if (err.code === 'P2002') {
            try {
              const existingMsg = await prisma.message.findUnique({
                where: { clientMessageId },
                include: { image: true },
              });
              if (existingMsg) {
                const formatted = formatMessageResponse(existingMsg);
                return ws.send(JSON.stringify({ type: 'message:ack', clientMessageId, message: formatted }));
              }
            } catch {}
          }
          if (err.message === 'IMAGE_INVALID') {
            return ws.send(JSON.stringify({ clientMessageId, code: 'IMAGE_INVALID', message: 'Invalid or already attached image' }));
          }
          return ws.send(JSON.stringify({ clientMessageId, code: 'DB_ERROR', message: 'Database error' }));
        }
      }
    });

    ws.on('close', () => {
      const existing = clients.get(ws);
      if (existing) {
        const oldSet = rooms.get(existing.roomId);
        if (oldSet) {
          oldSet.delete(ws);
          if (oldSet.size === 0) rooms.delete(existing.roomId);
        }
        clients.delete(ws);
      }
    });

    ws.on('error', () => { ws.terminate(); });
  });

  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => { clearInterval(interval); });
}

