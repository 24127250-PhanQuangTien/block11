import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { PrismaClient } from '@prisma/client';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import { sanitizeMessageContent, formatMessageResponse } from './sanitizer.js';

const prisma = new PrismaClient();
const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
    files: 1,
  },
});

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
    const roomId = parseInt(req.params.roomId, 10);
    if (isNaN(roomId)) {
      return res.status(400).json({ error: { code: 'INVALID_PARAM', message: 'Invalid roomId' } });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit || '30', 10), 1), 100);
    const beforeId = req.query.beforeId ? parseInt(req.query.beforeId, 10) : undefined;
    const afterId = req.query.afterId ? parseInt(req.query.afterId, 10) : undefined;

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
router.post('/images', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: { code: 'IMAGE_INVALID', message: 'No image file provided' } });
    }

    const buffer = req.file.buffer;

    // Check magic bytes with file-type
    const ft = await fileTypeFromBuffer(buffer);
    if (!ft || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(ft.mime)) {
      return res.status(400).json({ error: { code: 'IMAGE_INVALID', message: 'Invalid image file type' } });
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
      return res.status(400).json({ error: { code: 'IMAGE_INVALID', message: 'Failed to process image' } });
    }

    const imageId = crypto.randomBytes(16).toString('hex'); // 32 hex chars
    const ext = ft.ext === 'jpeg' ? 'jpg' : ft.ext;
    const storageKey = `${imageId}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'uploads');
    const filePath = path.join(uploadsDir, storageKey);

    await sharp(processedBuffer).toFile(filePath);

    const savedImage = await prisma.image.create({
      data: {
        id: imageId,
        storageKey,
        mimeType: metadata.format ? `image/${metadata.format}` : ft.mime,
        width: metadata.width || 0,
        height: metadata.height || 0,
        sizeBytes: processedBuffer.length,
        status: 'unattached',
      },
    });

    res.status(201).json({
      imageId: savedImage.id,
      url: `/uploads/${storageKey}`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
