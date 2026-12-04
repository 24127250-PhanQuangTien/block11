import { PrismaClient } from '@prisma/client';
import fs from 'fs/promises';
import path from 'path';

const prisma = new PrismaClient();

export async function cleanupOrphanImages() {
  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const unattachedImages = await prisma.image.findMany({
      where: {
        status: 'unattached',
        createdAt: { lt: cutoff },
      },
    });

    for (const img of unattachedImages) {
      const filePath = path.join(process.cwd(), 'uploads', img.storageKey);
      try {
        await fs.unlink(filePath);
      } catch (err) {
        // file might already be deleted
      }
      await prisma.image.delete({
        where: { id: img.id },
      });
      console.log(`Cleaned up orphan image: ${img.id}`);
    }
  } catch (err) {
    console.error('Error in cleanupOrphanImages job:', err);
  }
}

export function startCleanupJob() {
  // Run every hour
  setInterval(cleanupOrphanImages, 60 * 60 * 1000);
}
