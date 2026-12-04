import { PrismaClient } from '@prisma/client';
import { getObjectStore } from './storage/objectStore.js';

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
      try {
        await getObjectStore().delete(img.storageKey); // no-op if already gone
      } catch (err) {
        // storage unreachable: keep the row so the next run retries
        console.error(`Could not delete orphan image ${img.id} from storage:`, err.message);
        continue;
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
