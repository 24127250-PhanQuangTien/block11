// Local-disk object store (the old behaviour: server/uploads/<key>).
import fs from 'fs/promises';
import path from 'path';
import { validateObjectKey } from './objectStore.js';

function notFound(key, cause) {
  return Object.assign(new Error('Object not found: ' + key, { cause }), { code: 'NOT_FOUND' });
}

export function createLocalObjectStore(uploadRoot) {
  const root = path.resolve(uploadRoot);

  function objectPath(key) {
    validateObjectKey(key); // key is flat <hex>.<ext>, so no path traversal is possible
    return path.join(root, key);
  }

  async function put(key, body) {
    const filePath = objectPath(key);
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(filePath, body);
  }

  async function getStream(key) {
    const filePath = objectPath(key);
    let handle;
    try {
      handle = await fs.open(filePath, 'r');
      const stat = await handle.stat();
      if (!stat.isFile()) throw notFound(key);
      return { body: handle.createReadStream(), contentLength: stat.size };
    } catch (error) {
      if (handle) await handle.close();
      if (error.code === 'ENOENT') throw notFound(key, error);
      throw error;
    }
  }

  async function deleteObject(key) {
    try {
      await fs.unlink(objectPath(key));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  async function ensureReady() {
    await fs.mkdir(root, { recursive: true });
  }

  function describe() {
    return { driver: 'local', root };
  }

  return { put, getStream, delete: deleteObject, ensureReady, describe };
}
