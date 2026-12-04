// One-off: copy images from server/uploads/ (old local storage) into the configured object store.
// Run from server/:  node scripts/migrate-uploads-to-s3.js
// Idempotent: re-uploading the same key overwrites it with identical bytes. Local files are kept.
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { getObjectStore } from '../src/storage/objectStore.js';

const prisma = new PrismaClient();
const store = getObjectStore();
if (store.describe().driver !== 's3') {
  console.error('STORAGE_DRIVER is not s3, nothing to migrate.');
  process.exit(1);
}
await store.ensureReady();

const uploadsDir = path.join(process.cwd(), 'uploads');
const images = await prisma.image.findMany({ select: { storageKey: true, mimeType: true } });
let copied = 0;
let missing = 0;
for (const { storageKey, mimeType } of images) {
  let body;
  try {
    body = await fs.readFile(path.join(uploadsDir, storageKey));
  } catch {
    missing += 1;
    continue;
  }
  await store.put(storageKey, body, { contentType: mimeType });
  copied += 1;
}
console.log(`Copied ${copied} image(s) to`, store.describe(), `— ${missing} DB row(s) had no local file.`);
await prisma.$disconnect();
