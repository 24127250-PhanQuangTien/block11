import DOMPurify from 'dompurify';

// Same allowlist as server/src/sanitizer.js. The server is the trust boundary; this is defense in depth.
export const ALLOWED_TAGS = ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'];
export const SAFE_HREF = /^(?:https?:|mailto:)/i;
export const HISTORY_PAGE = 30;
export const CATCH_UP_PAGE = 100;
export const MAX_NAME = 30;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

export function purify(html) {
  return DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'target', 'rel'],
    ALLOWED_URI_REGEXP: SAFE_HREF,
  });
}

/**
 * Confirmed messages (server `id`) sorted by id; pending ones (id === null, waiting for ack)
 * always stay at the end, in the order they were sent.
 */
export function sortMessages(list) {
  const confirmed = list.filter((m) => m.id != null).sort((a, b) => a.id - b.id);
  const pending = list.filter((m) => m.id == null);
  return [...confirmed, ...pending];
}

/** Merge server messages (HTTP history, ack, message:new) into a room list, deduplicated by id. */
export function mergeMessages(current = [], incoming = []) {
  const byKey = new Map();
  const keyOf = (m) => (m.id != null ? `id:${m.id}` : `cid:${m.clientMessageId}`);
  for (const m of current) byKey.set(keyOf(m), m);
  for (const raw of incoming) {
    const m = { ...raw, status: 'sent', error: undefined, frame: undefined };
    byKey.delete(`cid:${m.clientMessageId}`); // the server copy replaces the optimistic one
    byKey.set(`id:${m.id}`, m);
  }
  return sortMessages([...byKey.values()]);
}

export function maxMessageId(list = []) {
  let max = 0;
  for (const m of list) if (m.id != null && m.id > max) max = m.id;
  return max;
}

/** Reconnect backoff: 1s, 2s, 4s, 8s, then 15s max. */
export function backoffDelay(attempt) {
  return Math.min(1000 * 2 ** attempt, 15000);
}

export function newClientMessageId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchMessages(roomId, params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`/api/rooms/${roomId}/messages?${qs}`);
  const data = await readJson(res);
  if (!res.ok || !Array.isArray(data)) {
    throw new Error(data?.error?.message || `HTTP ${res.status}`);
  }
  return data;
}

const COLORS = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#4f46e5', '#ca8a04'];
export function avatarColor(name = '') {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

// ---------------------------------------------------------------------------------------------
// UI helpers (pure, no contract impact)
// ---------------------------------------------------------------------------------------------

export const MAX_CONTENT_BYTES = 10 * 1024; // mirrors server spec §5 rule 3
export const GROUP_WINDOW_MS = 5 * 60 * 1000;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const STICK_THRESHOLD_PX = 80;

/** UTF-8 byte length (Vietnamese letters take 2-3 bytes, so .length would under-count). */
export function byteLength(str = '') {
  return new TextEncoder().encode(str).length;
}

/** Diacritic- and case-insensitive key: "Chúng Ta" and "chung ta" match; đ/Đ folds to d. */
export function foldText(str = '') {
  return str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function filterRooms(rooms, query) {
  const q = foldText(query.trim());
  if (!q) return rooms;
  return rooms.filter((r) => foldText(r.name).includes(q));
}

/** NFC so a name typed with combining marks (macOS, some IMEs) has the same length the server counts. */
export function normalizeName(name = '') {
  return name.normalize('NFC').trim();
}

export function initialOf(name = '') {
  const first = Array.from(normalizeName(name))[0] || '?';
  return first.toLocaleUpperCase('vi');
}

const TONES = ['cyan', 'violet', 'lime', 'peach', 'pink'];
/** CSS variable for a stable per-name tint (see --tag-* tokens). */
export function avatarTone(name = '') {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `var(--tag-${TONES[h % TONES.length]})`;
}

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function dayLabel(iso, now = new Date()) {
  const d = new Date(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return 'Hôm nay';
  if (dayKey(d) === dayKey(yesterday)) return 'Hôm qua';
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

/**
 * Flat render list: day separators + messages. `continuation` is true when the previous message has the
 * same sender, is on the same day and is less than 5 minutes older (avatar/name are then omitted).
 * One entry per message is kept so every message stays its own `.message-group` element.
 */
export function buildTimeline(messages) {
  const items = [];
  let prev = null;
  for (const msg of messages) {
    const d = new Date(msg.createdAt);
    const newDay = !prev || dayKey(new Date(prev.createdAt)) !== dayKey(d);
    if (newDay) items.push({ type: 'day', key: `day-${dayKey(d)}-${msg.clientMessageId}`, label: dayLabel(msg.createdAt) });
    const continuation = !newDay
      && prev.displayName === msg.displayName
      && d - new Date(prev.createdAt) < GROUP_WINDOW_MS
      && d - new Date(prev.createdAt) >= 0;
    items.push({ type: 'message', key: msg.clientMessageId, msg, continuation });
    prev = msg;
  }
  return items;
}

export function isImageFile(file) {
  return !!file && (!file.type || ALLOWED_IMAGE_TYPES.includes(file.type));
}

const UPLOAD_ERROR_TEXT = {
  TOO_LARGE: 'Ảnh vượt quá 5 MB',
  IMAGE_INVALID: 'Tệp không phải ảnh hợp lệ (chỉ nhận JPEG, PNG, WebP, GIF)',
};

/**
 * POST /api/images with progress (fetch has no upload progress). Resolves {imageId, url};
 * rejects with Error (Vietnamese message) and `err.aborted` when cancelled through `signal`.
 */
export function uploadImage(file, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/images');
    xhr.responseType = 'text';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && data?.imageId) {
        resolve({ imageId: data.imageId, url: data.url });
        return;
      }
      const code = data?.error?.code;
      reject(new Error(UPLOAD_ERROR_TEXT[code] || data?.error?.message || `Lỗi máy chủ (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Không kết nối được máy chủ'));
    xhr.onabort = () => {
      const err = new Error('Đã huỷ');
      err.aborted = true;
      reject(err);
    };
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    const form = new FormData();
    form.append('image', file);
    xhr.send(form);
  });
}
