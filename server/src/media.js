// GET /uploads/:key — streams a chat image from the object store (SeaweedFS or local disk).
// Modelled on Block10 src/routes/media.js. The URL shape is unchanged, so the client needs no change.
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { getObjectStore, isObjectKey } from './storage/objectStore.js';

const prisma = new PrismaClient();
const router = express.Router();

router.get('/:key', async (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const { key } = req.params;
  if (!isObjectKey(key)) return res.sendStatus(404);

  try {
    // imageId is the 32-hex prefix of the key; only serve keys that have an Image row.
    const image = await prisma.image.findUnique({
      where: { id: key.slice(0, 32) },
      select: { storageKey: true, mimeType: true },
    });
    if (!image || image.storageKey !== key) return res.sendStatus(404);

    let object;
    try {
      object = await getObjectStore().getStream(key);
    } catch (error) {
      if (error.code === 'NOT_FOUND') return res.sendStatus(404);
      return res.sendStatus(502);
    }

    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); // keys are random and never reused
    if (object.contentLength !== undefined) res.setHeader('Content-Length', object.contentLength);

    object.body.once('error', () => {
      if (!res.headersSent) res.sendStatus(502);
      else res.destroy();
    });
    res.once('close', () => object.body.destroy());
    object.body.pipe(res);
  } catch (err) {
    next(err);
  }
});

export default router;
