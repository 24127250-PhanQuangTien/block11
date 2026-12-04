// Object storage for chat images: SeaweedFS (S3 gateway) or local disk.
// Ported from Block10 src/storage/objectStore.js (CJS -> ESM, block11 key format).
import path from 'path';
import { createLocalObjectStore } from './local.js';
import { createS3ObjectStore } from './s3.js';

// Keys are <imageId>.<ext>, imageId = 32 hex chars (see POST /api/images).
export const imageKeyPattern = /^[0-9a-f]{32}\.(jpg|png|webp|gif)$/;

export function isObjectKey(key) {
  return typeof key === 'string' && imageKeyPattern.test(key);
}

export function validateObjectKey(key) {
  if (!isObjectKey(key)) throw Object.assign(new Error('Invalid object key'), { code: 'INVALID_KEY' });
}

/**
 * @typedef {object} ObjectStore
 * @property {(key: string, body: Buffer, options: {contentType: string}) => Promise<void>} put
 * @property {(key: string) => Promise<{body: import('stream').Readable, contentLength?: number}>} getStream
 * @property {(key: string) => Promise<void>} delete  resolves even if the object is already gone
 * @property {() => Promise<void>} ensureReady
 * @property {() => object} describe
 */

const requiredS3Variables = [
  'S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_FORCE_PATH_STYLE',
];

export function loadS3Config(env) {
  const missing = requiredS3Variables.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error('Thiếu biến môi trường cho S3: ' + missing.join(', '));

  let endpoint;
  try {
    endpoint = new URL(env.S3_ENDPOINT);
  } catch {
    throw new Error('S3_ENDPOINT phải là URL HTTP hoặc HTTPS hợp lệ');
  }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password
    || endpoint.search || endpoint.hash) {
    throw new Error('S3_ENDPOINT phải là URL HTTP hoặc HTTPS không chứa thông tin xác thực, query hay fragment');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.S3_BUCKET)) {
    throw new Error('S3_BUCKET phải dài 3–63 ký tự, chỉ gồm chữ thường, số và dấu gạch ngang');
  }
  if (!['true', 'false'].includes(env.S3_FORCE_PATH_STYLE)) {
    throw new Error('S3_FORCE_PATH_STYLE phải là true hoặc false');
  }
  return {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
  };
}

/** @returns {ObjectStore} */
export function createObjectStore(env = process.env) {
  const driver = env.STORAGE_DRIVER || 'local';
  if (driver === 'local') return createLocalObjectStore(path.join(process.cwd(), 'uploads'));
  if (driver === 's3') return createS3ObjectStore(loadS3Config(env));
  throw new Error('STORAGE_DRIVER phải là local hoặc s3');
}

// Created lazily: ESM imports run before dotenv.config() in index.js.
let store;
export function getObjectStore() {
  store ??= createObjectStore();
  return store;
}
