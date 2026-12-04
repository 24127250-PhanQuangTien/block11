import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import apiRouter from './api.js';
import mediaRouter from './media.js';
import { getObjectStore } from './storage/objectStore.js';
import { setupWebSocket } from './websocket.js';
import { startCleanupJob } from './cleanup.js';

// Global error handlers to prevent silent crashes
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('UNHANDLED REJECTION at:', promise, 'reason:', reason);
});

dotenv.config();

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

// Chat images, streamed from the object store (SeaweedFS S3 or local disk, see STORAGE_DRIVER)
app.use('/uploads', mediaRouter);

app.use('/api', apiRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API route' } });
});

// Global error handler: same {error:{code,message}} shape, no internal details leaked
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_PAYLOAD', message: 'Invalid JSON body' } });
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' } });
});

const store = getObjectStore();
try {
  await store.ensureReady(); // creates the S3 bucket / uploads dir if missing
} catch (err) {
  console.error('Object storage is not ready:', err.message);
  process.exit(1);
}

setupWebSocket(server);
startCleanupJob();

server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
  console.log('Object storage:', store.describe());
});
