// Hostile raw-WebSocket checks (spec §8). Needs the server on :4000. Prints PASS/FAIL per check,
// exits 1 if any check fails.  Usage: node tests/hostile.mjs
import WebSocket from 'ws';
import sharp from 'sharp';

const HTTP = process.env.API_URL || 'http://localhost:4000';
const WS_URL = process.env.WS_URL || 'ws://localhost:4000/ws';
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const results = [];

function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${ok || !detail ? '' : ` -> ${detail}`}`);
}

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    ws.inbox = [];
    ws.closeCode = null;
    ws.on('message', (d) => {
      try { ws.inbox.push(JSON.parse(d.toString())); } catch { /* ignore */ }
    });
    ws.on('close', (code) => { ws.closeCode = code; });
    ws.on('error', () => {});
    ws.once('open', () => resolve(ws));
    setTimeout(() => reject(new Error('WebSocket open timeout')), 5000);
  });
}

async function waitFor(ws, predicate, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const i = ws.inbox.findIndex(predicate);
    if (i >= 0) return ws.inbox.splice(i, 1)[0];
    if (ws.closeCode !== null) return null;
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}

const sendJson = (ws, frame) => ws.send(JSON.stringify(frame));
const forId = (cid) => (f) => f.clientMessageId === cid || f.message?.clientMessageId === cid;
const describe = (f) => (f ? JSON.stringify({ type: f.type, code: f.code }) : 'no reply');

async function joinedClient(roomId, name) {
  const ws = await connect();
  sendJson(ws, { type: 'join', roomId, displayName: name });
  const joined = await waitFor(ws, (f) => f.type === 'joined');
  if (!joined) throw new Error('join failed');
  return ws;
}

async function main() {
  const rooms = await (await fetch(`${HTTP}/api/rooms`)).json();
  const web = rooms.find((r) => r.name === 'Web').id;
  const chung = rooms.find((r) => r.name === 'Chung').id;

  const a = await joinedClient(web, 'HostileA');
  const peer = await joinedClient(web, 'HostilePeer');

  // 1. Same clientMessageId twice -> one DB row, same id re-acked, no second broadcast
  {
    const cid = `dup-${RUN}-0001`;
    sendJson(a, { type: 'message:send', clientMessageId: cid, roomId: web, content: '<p>first</p>' });
    const first = await waitFor(a, forId(cid));
    await waitFor(peer, forId(cid));
    sendJson(a, { type: 'message:send', clientMessageId: cid, roomId: web, content: '<p>second</p>' });
    const second = await waitFor(a, forId(cid));
    const rebroadcast = await waitFor(peer, forId(cid), 500);
    const rows = first?.message
      ? (await (await fetch(`${HTTP}/api/rooms/${web}/messages?afterId=${first.message.id - 1}&limit=100`)).json())
        .filter((m) => m.clientMessageId === cid)
      : [];
    check(
      'duplicate clientMessageId stores exactly one row',
      first?.type === 'message:ack' && second?.type === 'message:ack' && second.message.id === first.message.id
        && rows.length === 1 && rows[0].contentHtml === '<p>first</p>' && !rebroadcast,
      `first=${describe(first)} second=${describe(second)} rows=${rows.length} rebroadcast=${!!rebroadcast}`,
    );
  }

  // 2. Send without join, and send to a room other than the joined one -> NOT_IN_ROOM, nothing stored
  {
    const fresh = await connect();
    const cid = `nojoin-${RUN}-01`;
    sendJson(fresh, { type: 'message:send', clientMessageId: cid, roomId: web, content: '<p>x</p>' });
    const r1 = await waitFor(fresh, forId(cid));
    check('send before join -> NOT_IN_ROOM', r1?.type === 'error' && r1.code === 'NOT_IN_ROOM', describe(r1));
    fresh.close();

    const cid2 = `wrongroom-${RUN}-01`;
    sendJson(a, { type: 'message:send', clientMessageId: cid2, roomId: chung, content: '<p>x</p>' });
    const r2 = await waitFor(a, forId(cid2));
    const leaked = (await (await fetch(`${HTTP}/api/rooms/${chung}/messages?limit=100`)).json())
      .some((m) => m.clientMessageId === cid2);
    check('send to a room not joined -> NOT_IN_ROOM, not stored', r2?.code === 'NOT_IN_ROOM' && !leaked, describe(r2));
  }

  // 3. Non-JSON frame and oversized frame
  {
    a.send('this is {not json');
    const r = await waitFor(a, (f) => f.type === 'error');
    check('non-JSON frame -> INVALID_PAYLOAD', r?.code === 'INVALID_PAYLOAD', describe(r));

    const big = await joinedClient(web, 'HostileBig');
    big.send(JSON.stringify({ type: 'message:send', clientMessageId: `big-${RUN}-01`, roomId: web, content: 'x'.repeat(70 * 1024) }));
    await waitFor(big, () => false, 1000);
    check('frame > 64 KB -> connection closed (1009)', big.closeCode === 1009, `close=${big.closeCode}`);
  }

  // 4. Empty content and content over 10 KB
  {
    for (const content of ['<p></p>', '<p>   </p><p><br></p>', '<script>only script</script>']) {
      const cid = `empty-${RUN}-${Math.random().toString(36).slice(2, 8)}`;
      sendJson(a, { type: 'message:send', clientMessageId: cid, roomId: web, content });
      const r = await waitFor(a, forId(cid));
      check(`empty content ${JSON.stringify(content)} -> EMPTY_CONTENT`, r?.code === 'EMPTY_CONTENT', describe(r));
    }
    const cid = `toolarge-${RUN}-01`;
    sendJson(a, { type: 'message:send', clientMessageId: cid, roomId: web, content: `<p>${'a'.repeat(11 * 1024)}</p>` });
    const r = await waitFor(a, forId(cid));
    check('content > 10 KB -> TOO_LARGE', r?.code === 'TOO_LARGE', describe(r));
  }

  // 5. Reusing an imageId that is already attached -> IMAGE_INVALID
  {
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#ff0000' } }).png().toBuffer();
    const form = new FormData();
    form.append('image', new Blob([png], { type: 'image/png' }), 'h.png');
    const upload = await (await fetch(`${HTTP}/api/images`, { method: 'POST', body: form })).json();
    const cid1 = `img1-${RUN}-01`;
    sendJson(a, { type: 'message:send', clientMessageId: cid1, roomId: web, content: '<p>with image</p>', imageId: upload.imageId });
    const first = await waitFor(a, forId(cid1));
    const cid2 = `img2-${RUN}-01`;
    sendJson(a, { type: 'message:send', clientMessageId: cid2, roomId: web, content: '<p>steal image</p>', imageId: upload.imageId });
    const second = await waitFor(a, forId(cid2));
    check(
      'reusing an attached imageId -> IMAGE_INVALID',
      first?.type === 'message:ack' && first.message.imageUrl === upload.url && second?.code === 'IMAGE_INVALID',
      `first=${describe(first)} second=${describe(second)}`,
    );

    sendJson(a, { type: 'message:send', clientMessageId: cid1, roomId: web, content: '<p>with image</p>', imageId: upload.imageId });
    const retry = await waitFor(a, forId(cid1));
    check('retry of a sent image message is idempotent (re-ack)', retry?.type === 'message:ack' && retry.message.id === first?.message?.id, describe(retry));

    const cid3 = `img3-${RUN}-01`;
    sendJson(a, { type: 'message:send', clientMessageId: cid3, roomId: web, content: '<p>ghost</p>', imageId: 'f'.repeat(32) });
    const ghost = await waitFor(a, forId(cid3));
    check('unknown imageId -> IMAGE_INVALID', ghost?.code === 'IMAGE_INVALID', describe(ghost));
  }

  // Extra protocol checks
  {
    sendJson(a, { type: 'message:send', clientMessageId: 'short', roomId: web, content: '<p>x</p>' });
    const r = await waitFor(a, (f) => f.type === 'error' || f.type === 'message:ack');
    check('clientMessageId shorter than 8 -> INVALID_PAYLOAD', r?.code === 'INVALID_PAYLOAD', describe(r));

    const n = await connect();
    sendJson(n, { type: 'join', roomId: web, displayName: 'x'.repeat(31) });
    const r2 = await waitFor(n, () => true);
    check('displayName longer than 30 -> INVALID_PAYLOAD', r2?.code === 'INVALID_PAYLOAD', describe(r2));
    n.close();

    a.send('null');
    const r3 = await waitFor(a, (f) => f.type === 'error');
    check('JSON null frame -> INVALID_PAYLOAD', r3?.code === 'INVALID_PAYLOAD', describe(r3));
  }

  a.close();
  peer.close();
  const failed = results.filter((ok) => !ok).length;
  console.log(`\n${results.length - failed}/${results.length} hostile checks passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('FAIL: hostile test crashed:', err);
  process.exit(1);
});
