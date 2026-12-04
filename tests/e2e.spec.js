import { test, expect } from '@playwright/test';

test.describe('Realtime Chat Room E2E', () => {
  test('Two tabs in room Web: tab A message appears in tab B instantly, room Chung does not see it', async ({ browser }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const contextC = await browser.newContext();

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();

    // Login Alice
    await pageA.goto('http://localhost:5173');
    await pageA.fill('input[placeholder="Name"]', 'Alice');
    await pageA.click('button[type="submit"]');
    await expect(pageA.locator('.room-item', { hasText: 'Chung' })).toBeVisible();

    // Login Bob (Web room)
    await pageB.goto('http://localhost:5173');
    await pageB.fill('input[placeholder="Name"]', 'Bob');
    await pageB.click('button[type="submit"]');
    await pageB.click('.room-item:has-text("Web")');
    await expect(pageB.locator('.room-item.active:has-text("Web")')).toBeVisible();

    // Login Charlie (Chung room)
    await pageC.goto('http://localhost:5173');
    await pageC.fill('input[placeholder="Name"]', 'Charlie');
    await pageC.click('button[type="submit"]');
    await expect(pageC.locator('.room-item', { hasText: 'Chung' })).toBeVisible();

    // Switch Alice to Web room
    await pageA.click('.room-item:has-text("Web")');
    await expect(pageA.locator('h2', { hasText: '#Web' })).toBeVisible();
    await expect(pageB.locator('h2', { hasText: '#Web' })).toBeVisible();

    // Alice sends message in Web room
    const editorA = pageA.locator('.ProseMirror');
    await editorA.fill('Hello from Alice in Web!');
    await pageA.click('button:has-text("Send")');

    await expect(pageB.locator('.message-html', { hasText: 'Hello from Alice in Web!' })).toBeVisible();
    await expect(pageC.locator('.message-html', { hasText: 'Hello from Alice in Web!' })).not.toBeVisible();

    await contextA.close();
    await contextB.close();
    await contextC.close();
  });

  test('XSS sanitization protection', async ({ page }) => {
    await page.goto('http://localhost:5173');
    await page.fill('input[placeholder="Name"]', 'XSSUser');
    await page.click('button[type="submit"]');

    const editor = page.locator('.ProseMirror');
    await editor.fill('<script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Click me</a>Safe text');
    await page.click('button:has-text("Send")');

    await expect(page.locator('.message-html', { hasText: 'Safe text' })).toBeVisible();
    await expect(page.locator('.message-html script')).not.toBeVisible();
  });
});
