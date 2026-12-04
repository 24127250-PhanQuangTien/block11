import { test, expect } from '@playwright/test';
import WebSocket from 'ws';
import sharp from 'sharp';

// Every run uses unique text, so tests never depend on (or trip over) data from earlier runs.
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const API = 'http://localhost:4000';
const WS_URL = 'ws://localhost:4000/ws';

async function openTab(browser, name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.fill('#display-name', name);
  await page.click('button[type="submit"]');
  await expect(page.locator('.room-btn', { hasText: 'Chung' })).toBeVisible();
  await expect(page.locator('.connection-pill')).toHaveAttribute('data-state', 'connected');
  return { context, page };
}

async function goRoom(page, roomName) {
  await page.locator('.room-btn', { hasText: roomName }).click();
  await expect(page.locator('.room-title')).toHaveText(`#${roomName}`);
  await expect(page.locator('button.send-btn')).toBeEnabled(); // join confirmed
}

async function typeAndSend(page, text) {
  await page.locator('.ProseMirror').click();
  await page.keyboard.type(text);
  await page.locator('button.send-btn').click();
}

const messageGroup = (page, text) => page.locator('.message-group', { hasText: text });

async function roomIdByName(request, name) {
  const rooms = await (await request.get(`${API}/api/rooms`)).json();
  return rooms.find((r) => r.name === name).id;
}

test.describe('Realtime chat (spec §8)', () => {
  test('two tabs in Web see each other instantly; tab in Chung does not', async ({ browser }) => {
    const A = await openTab(browser, 'Alice');
    const B = await openTab(browser, 'Bob');
    const C = await openTab(browser, 'Charlie');
    await goRoom(A.page, 'Web');
    await goRoom(B.page, 'Web');
    await goRoom(C.page, 'Chung');

    const text = `web-msg-${RUN}`;
    await typeAndSend(A.page, text);

    await expect(messageGroup(B.page, text)).toHaveCount(1);
    await expect(messageGroup(A.page, text)).toHaveAttribute('data-status', 'sent');
    await expect(messageGroup(A.page, text).locator('.message-footer-status')).toHaveText('Đã gửi');

    // Message in Chung must not reach Web either
    const chungText = `chung-msg-${RUN}`;
    await typeAndSend(C.page, chungText);
    await expect(messageGroup(C.page, chungText)).toHaveAttribute('data-status', 'sent');

    await A.page.waitForTimeout(500);
    await expect(messageGroup(C.page, text)).toHaveCount(0);
    await expect(messageGroup(A.page, chungText)).toHaveCount(0);
    await expect(messageGroup(B.page, chungText)).toHaveCount(0);

    for (const t of [A, B, C]) await t.context.close();
  });

  test('history survives a reload', async ({ browser }) => {
    const A = await openTab(browser, 'Reloader');
    await goRoom(A.page, 'Web');
    const text = `persist-${RUN}`;
    await typeAndSend(A.page, text);
    await expect(messageGroup(A.page, text)).toHaveAttribute('data-status', 'sent');

    await A.page.reload();
    await goRoom(A.page, 'Web');
    await expect(messageGroup(A.page, text)).toHaveCount(1);
    await A.context.close();
  });

  test('returning to a room shows messages posted while away', async ({ browser }) => {
    const A = await openTab(browser, 'Stayer');
    const B = await openTab(browser, 'Wanderer');
    await goRoom(A.page, 'Web');
    await goRoom(B.page, 'Web');
    await goRoom(B.page, 'Chung');

    const text = `while-away-${RUN}`;
    await typeAndSend(A.page, text);
    await expect(messageGroup(A.page, text)).toHaveAttribute('data-status', 'sent');

    await goRoom(B.page, 'Web');
    await expect(messageGroup(B.page, text)).toHaveCount(1);
    for (const t of [A, B]) await t.context.close();
  });

  test('malicious HTML is neutralised on screen and stored sanitized', async ({ browser, request }) => {
    const viewer = await openTab(browser, 'Viewer');
    let dialogs = 0;
    viewer.page.on('dialog', (d) => { dialogs++; d.dismiss(); });
    await goRoom(viewer.page, 'Web');

    // Raw frame straight to the server: the editor would escape this, the attacker would not.
    const webId = await roomIdByName(request, 'Web');
    const clientMessageId = `xss-${RUN}-0001`;
    const payload = `<p>xss-${RUN}</p><script>window.__xss=1</script>`
      + '<img src=x onerror="window.__xss=1;alert(1)">'
      + '<a href="javascript:window.__xss=1">js-link</a> '
      + '<a href="https://example.com/ok" onclick="window.__xss=1" style="color:red">ok-link</a>'
      + '<p onmouseover="window.__xss=1">hover</p>';
    const ws = new WebSocket(WS_URL);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    const acked = new Promise((resolve) => ws.on('message', (d) => {
      const f = JSON.parse(d.toString());
      if (f.type === 'message:ack' && f.clientMessageId === clientMessageId) resolve(f);
    }));
    ws.send(JSON.stringify({ type: 'join', roomId: webId, displayName: 'Mallory' }));
    await new Promise((r) => setTimeout(r, 200));
    ws.send(JSON.stringify({ type: 'message:send', clientMessageId, roomId: webId, content: payload }));
    const ack = await acked;
    ws.close();

    const group = messageGroup(viewer.page, `xss-${RUN}`);
    await expect(group).toHaveCount(1);
    const body = group.locator('.message-html');
    await expect(body.locator('script, img, [onerror], [onclick], [onmouseover], [style]')).toHaveCount(0);
    await expect(body.locator('a[href^="javascript"]')).toHaveCount(0);
    const okLink = body.locator('a', { hasText: 'ok-link' });
    await expect(okLink).toHaveAttribute('href', 'https://example.com/ok');
    await expect(okLink).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(okLink).toHaveAttribute('target', '_blank');
    await okLink.hover();
    await body.locator('p', { hasText: 'hover' }).hover();
    expect(await viewer.page.evaluate(() => window.__xss)).toBeUndefined();
    expect(dialogs).toBe(0);

    // What is stored (and served by the history API) is already sanitized.
    const history = await (await request.get(`${API}/api/rooms/${webId}/messages?afterId=${ack.message.id - 1}&limit=5`)).json();
    const stored = history.find((m) => m.clientMessageId === clientMessageId);
    expect(stored.contentHtml).not.toMatch(/<script|<img|onerror|onclick|onmouseover|style=|javascript:/i);
    expect(stored.contentHtml).toContain('rel="noopener noreferrer"');
    await viewer.context.close();
  });

  test('fake image (.txt renamed .png) is rejected and the draft is kept', async ({ browser }) => {
    const A = await openTab(browser, 'Uploader');
    await goRoom(A.page, 'Web');
    const draft = `draft-${RUN}`;
    await A.page.locator('.ProseMirror').click();
    await A.page.keyboard.type(draft);
    await A.page.setInputFiles('input[type="file"]', {
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: Buffer.from('This is a plain text file pretending to be a PNG.'),
    });
    await expect(A.page.locator('.composer-error')).toContainText('Tải ảnh lỗi');
    await expect(A.page.locator('.ProseMirror')).toHaveText(draft);
    await expect(A.page.locator('.image-preview-banner')).toHaveCount(0);
    await A.context.close();
  });

  test('message with a real image is shown in both tabs', async ({ browser }) => {
    const A = await openTab(browser, 'Photographer');
    const B = await openTab(browser, 'Watcher');
    await goRoom(A.page, 'Web');
    await goRoom(B.page, 'Web');

    const png = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#2a9d8f' } }).png().toBuffer();
    const text = `photo-${RUN}`;
    await A.page.locator('.ProseMirror').click();
    await A.page.keyboard.type(text);
    await A.page.setInputFiles('input[type="file"]', { name: 'photo.png', mimeType: 'image/png', buffer: png });
    await expect(A.page.locator('.image-preview-banner')).toBeVisible();
    await A.page.locator('button.send-btn').click();

    for (const page of [A.page, B.page]) {
      const img = messageGroup(page, text).locator('img.message-img');
      await expect(img).toHaveCount(1);
      await expect(img).toHaveAttribute('src', /^\/uploads\/[0-9a-f]{32}\.png$/);
      await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth)).toBe(120);
    }
    await expect(messageGroup(A.page, text)).toHaveAttribute('data-status', 'sent');
    for (const t of [A, B]) await t.context.close();
  });

  test('send error shows "Gửi lỗi"; "Gửi lại" resends with the same clientMessageId', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const sentIds = [];
    let failedOnce = false;
    // Intercept the socket: answer the first message:send with an error frame, pass everything else through.
    await page.routeWebSocket(/\/ws$/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((raw) => {
        const frame = JSON.parse(String(raw));
        if (frame.type === 'message:send') {
          sentIds.push(frame.clientMessageId);
          if (!failedOnce) {
            failedOnce = true;
            ws.send(JSON.stringify({ type: 'error', code: 'DB_ERROR', message: 'simulated', clientMessageId: frame.clientMessageId }));
            return;
          }
        }
        server.send(raw);
      });
    });
    await page.goto('/');
    await page.fill('#display-name', 'Retrier');
    await page.click('button[type="submit"]');
    await goRoom(page, 'Web');

    const text = `retry-${RUN}`;
    await typeAndSend(page, text);
    const group = messageGroup(page, text);
    await expect(group).toHaveAttribute('data-status', 'failed');
    await expect(group.locator('.message-footer-status')).toContainText('Gửi lỗi');

    await group.getByRole('button', { name: 'Gửi lại' }).click();
    await expect(group).toHaveAttribute('data-status', 'sent');
    await expect(group).toHaveCount(1);
    expect(sentIds).toHaveLength(2);
    expect(sentIds[1]).toBe(sentIds[0]);
    await context.close();
  });

  test('offline tab catches up after reconnect without duplicates', async ({ browser }) => {
    const A = await openTab(browser, 'Online');
    const B = await openTab(browser, 'Flaky');
    await goRoom(A.page, 'Web');
    await goRoom(B.page, 'Web');

    await B.context.setOffline(true);
    await expect(B.page.locator('.connection-pill')).toHaveAttribute('data-state', 'offline');

    const texts = [1, 2, 3].map((i) => `missed-${i}-${RUN}`);
    for (const t of texts) {
      await typeAndSend(A.page, t);
      await expect(messageGroup(A.page, t)).toHaveAttribute('data-status', 'sent');
    }
    await B.page.waitForTimeout(500);
    for (const t of texts) await expect(messageGroup(B.page, t)).toHaveCount(0);

    await B.context.setOffline(false);
    await expect(B.page.locator('.connection-pill')).toHaveAttribute('data-state', 'connected');
    for (const t of texts) await expect(messageGroup(B.page, t)).toHaveCount(1);

    // order follows server ids
    const ids = await B.page.locator('.message-group[data-message-id]').evaluateAll(
      (els) => els.map((e) => Number(e.dataset.messageId)).filter(Boolean),
    );
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    for (const t of [A, B]) await t.context.close();
  });
});
