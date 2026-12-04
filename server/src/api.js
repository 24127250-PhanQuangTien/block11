import express from 'express';
import multer from 'multer';
import { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { fileTypeFromBuffer } from 'file-type';
import { formatMessageResponse } from './sanitizer.js';
import { getObjectStore } from './storage/objectStore.js';

const prisma = new PrismaClient();
const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1,
  },
});

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const httpError = (res, status, code, message) => res.status(status).json({ error: { code, message } });

// multer errors (size, file count, wrong field) -> {error:{code,message}} instead of a 500
function uploadSingleImage(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') return httpError(res, 413, 'TOO_LARGE', 'Image exceeds 5 MB');
      return httpError(res, 400, 'IMAGE_INVALID', 'Send exactly one file in field "image"');
    }
    next(err);
  });
}

const positiveInt = z.coerce.number().int().positive();
const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  beforeId: positiveInt.optional(),
  afterId: positiveInt.optional(),
}).refine((q) => !(q.beforeId && q.afterId), { message: 'Use beforeId or afterId, not both' });

// GET /api/rooms
router.get('/rooms', async (req, res, next) => {
  try {
    const rooms = await prisma.room.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
    res.json(rooms);
  } catch (err) {
    next(err);
  }
});

// GET /api/rooms/:roomId/messages?limit=30&beforeId=<id>&afterId=<id>
router.get('/rooms/:roomId/messages', async (req, res, next) => {
  try {
    const roomIdResult = positiveInt.safeParse(req.params.roomId);
    if (!roomIdResult.success) return httpError(res, 400, 'INVALID_PARAM', 'Invalid roomId');
    const roomId = roomIdResult.data;

    const query = historyQuerySchema.safeParse(req.query);
    if (!query.success) return httpError(res, 400, 'INVALID_PARAM', 'Invalid limit, beforeId or afterId');
    const { limit, beforeId, afterId } = query.data;

    const room = await prisma.room.findUnique({ where: { id: roomId }, select: { id: true } });
    if (!room) return httpError(res, 404, 'ROOM_NOT_FOUND', 'Room not found');

    let messages;
    if (beforeId) {
      messages = await prisma.message.findMany({
        where: {
          roomId,
          id: { lt: beforeId },
        },
        orderBy: { id: 'desc' },
        take: limit,
        include: { image: true },
      });
      messages.reverse(); // return ascending
    } else if (afterId) {
      messages = await prisma.message.findMany({
        where: {
          roomId,
          id: { gt: afterId },
        },
        orderBy: { id: 'asc' },
        take: limit,
        include: { image: true },
      });
    } else {
      messages = await prisma.message.findMany({
        where: { roomId },
        orderBy: { id: 'desc' },
        take: limit,
        include: { image: true },
      });
      messages.reverse(); // return ascending
    }

    res.json(messages.map(formatMessageResponse));
  } catch (err) {
    next(err);
  }
});

// POST /api/images
router.post('/images', uploadSingleImage, async (req, res, next) => {
  try {
    if (!req.file) {
      return httpError(res, 400, 'IMAGE_INVALID', 'No image file provided');
    }

    const buffer = req.file.buffer;

    // Check magic bytes with file-type
    const ft = await fileTypeFromBuffer(buffer);
    if (!ft || !ALLOWED_MIME.includes(ft.mime)) {
      return httpError(res, 400, 'IMAGE_INVALID', 'Only JPEG, PNG, WebP or GIF images are accepted');
    }

    // Process with sharp (re-encode, strip metadata, max 2000px long edge)
    let processedBuffer;
    let metadata;
    try {
      const imageSharp = sharp(buffer, { failOnError: true });
      metadata = await imageSharp.metadata();

      let pipeline = imageSharp.rotate(); // auto-rotate based on exif before stripping

      if (metadata.width > 2000 || metadata.height > 2000) {
        if (metadata.width >= metadata.height) {
          pipeline = pipeline.resize({ width: 2000 });
        } else {
          pipeline = pipeline.resize({ height: 2000 });
        }
      }

      if (ft.mime === 'image/jpeg') {
        processedBuffer = await pipeline.jpeg({ quality: 85 }).toBuffer();
      } else if (ft.mime === 'image/png') {
        processedBuffer = await pipeline.png().toBuffer();
      } else if (ft.mime === 'image/webp') {
        processedBuffer = await pipeline.webp({ quality: 85 }).toBuffer();
      } else if (ft.mime === 'image/gif') {
        processedBuffer = await pipeline.gif().toBuffer();
      } else {
        processedBuffer = await pipeline.jpeg({ quality: 85 }).toBuffer();
      }

      metadata = await sharp(processedBuffer).metadata();
    } catch (err) {
      return httpError(res, 400, 'IMAGE_INVALID', 'Image could not be decoded');
    }

    const imageId = crypto.randomBytes(16).toString('hex'); // 32 hex chars
    const ext = ft.ext === 'jpeg' ? 'jpg' : ft.ext;
    const storageKey = `${imageId}.${ext}`;
    const mimeType = metadata.format ? `image/${metadata.format}` : ft.mime;
    const store = getObjectStore();

    // Store the already re-encoded bytes as-is (no second encode, so sizeBytes is accurate).
    try {
      await store.put(storageKey, processedBuffer, { contentType: mimeType });
    } catch (storeErr) {
      console.error('Image upload to object store failed:', storeErr.message);
      return httpError(res, 503, 'STORAGE_UNAVAILABLE', 'Image storage is unavailable, try again later');
    }

    let savedImage;
    try {
      savedImage = await prisma.image.create({
        data: {
          id: imageId,
          storageKey,
          mimeType,
          width: metadata.width || 0,
          height: metadata.height || 0,
          sizeBytes: processedBuffer.length,
          status: 'unattached',
        },
      });
    } catch (dbErr) {
      await store.delete(storageKey).catch(() => {});
      throw dbErr;
    }

    res.status(201).json({
      imageId: savedImage.id,
      url: `/uploads/${storageKey}`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
