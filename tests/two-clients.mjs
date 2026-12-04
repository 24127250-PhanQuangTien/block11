// Two-client broadcast check over raw WebSocket. Needs the server on :4000.
// A and B join Web, C joins Chung. A sends: A gets message:ack (no echo), B gets message:new, C gets nothing.
// Then C sends in Chung: neither A nor B receives it.  Usage: node tests/two-clients.mjs
import WebSocket from 'ws';

const HTTP = process.env.API_URL || 'http://localhost:4000';
const WS_URL = process.env.WS_URL || 'ws://localhost:4000/ws';
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let failures = 0;

function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${ok || !detail ? '' : ` -> ${detail}`}`);
}

function client() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    ws.inbox = [];
    ws.on('message', (d) => ws.inbox.push(JSON.parse(d.toString())));
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function waitFor(ws, predicate, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const f = ws.inbox.find(predicate);
    if (f) return f;
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}

const about = (cid) => (f) => f.clientMessageId === cid || f.message?.clientMessageId === cid;

async function main() {
  const rooms = await (await fetch(`${HTTP}/api/rooms`)).json();
  const web = rooms.find((r) => r.name === 'Web').id;
  const chung = rooms.find((r) => r.name === 'Chung').id;

  const [a, b, c] = await Promise.all([client(), client(), client()]);
  a.send(JSON.stringify({ type: 'join', roomId: web, displayName: 'Alice' }));
  b.send(JSON.stringify({ type: 'join', roomId: web, displayName: 'Bob' }));
  c.send(JSON.stringify({ type: 'join', roomId: chung, displayName: 'Carol' }));
  for (const ws of [a, b, c]) await waitFor(ws, (f) => f.type === 'joined');

  const cidWeb = `two-web-${RUN}`;
  a.send(JSON.stringify({ type: 'message:send', clientMessageId: cidWeb, roomId: web, content: '<p>hello Web</p>' }));
  const ack = await waitFor(a, (f) => f.type === 'message:ack' && f.clientMessageId === cidWeb);
  const onB = await waitFor(b, (f) => f.type === 'message:new' && f.message.clientMessageId === cidWeb);
  await new Promise((r) => setTimeout(r, 300));
  check('sender A receives message:ack with a server id', Number.isInteger(ack?.message?.id));
  check('A does not receive its own message:new', !a.inbox.some((f) => f.type === 'message:new' && about(cidWeb)(f)));
  check('B (same room) receives message:new instantly', onB?.message?.id === ack?.message?.id);
  check('C (room Chung) does not receive the Web message', !c.inbox.some(about(cidWeb)));

  const cidChung = `two-chung-${RUN}`;
  c.send(JSON.stringify({ type: 'message:send', clientMessageId: cidChung, roomId: chung, content: '<p>hello Chung</p>' }));
  await waitFor(c, (f) => f.type === 'message:ack' && f.clientMessageId === cidChung);
  await new Promise((r) => setTimeout(r, 300));
  check('A and B (room Web) do not receive the Chung message', ![a, b].some((ws) => ws.inbox.some(about(cidChung))));

  for (const ws of [a, b, c]) ws.close();
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error('FAIL: two-clients test crashed:', err);
  process.exit(1);
});
