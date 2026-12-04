# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/e2e.spec.js >> Realtime Chat Room E2E >> Two tabs in room Web: tab A message appears in tab B instantly, room Chung does not see it
- Location: tests/e2e.spec.js:4:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.message-html').filter({ hasText: 'Hello from Alice in Web!' })
Expected: visible
Error: strict mode violation: locator('.message-html').filter({ hasText: 'Hello from Alice in Web!' }) resolved to 3 elements:
    1) <div class="message-html">…</div> aka locator('div').filter({ hasText: /^Hello from Alice in Web!$/ }).nth(1)
    2) <div class="message-html">…</div> aka locator('div').filter({ hasText: /^Hello from Alice in Web!$/ }).nth(5)
    3) <div class="message-html">…</div> aka locator('div:nth-child(4) > .message-content-wrapper > .message-bubble > .message-html')

Call log:
  - Expect "toBeVisible" locator('.message-html').filter({ hasText: 'Hello from Alice in Web!' }) with timeout 5000ms
  - waiting for locator('.message-html').filter({ hasText: 'Hello from Alice in Web!' })

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - complementary [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]: Room Chat
      - button [ref=e9]
    - generic [ref=e13]: Danh sách phòng
    - generic [ref=e14]:
      - button "#Chung" [ref=e15]
      - button "#Web" [ref=e16]
    - generic [ref=e18]:
      - generic [ref=e19]: A
      - generic [ref=e20]: AliceĐang hoạt động
      - button "Đổi tên" [ref=e21]
  - main [ref=e25]:
    - generic [ref=e26]:
      - generic [ref=e27]:
        - button [ref=e28]
        - generic [ref=e30]:
          - heading "#Web" [level=2] [ref=e31]
          - text: Phòng chat trực tuyến
      - generic [ref=e32]: Đã kết nối
    - generic [ref=e34]:
      - generic [ref=e35]:
        - generic "tien" [ref=e36]: T
        - generic [ref=e37]:
          - generic [ref=e38]: tien08:09 AM
          - paragraph [ref=e41]: jiijiijjiijij
      - generic [ref=e43]:
        - generic [ref=e44]: Alice08:39 AM
        - paragraph [ref=e47]: Hello from Alice in Web!
      - paragraph [ref=e52]: Hello from Alice in Web!
      - paragraph [ref=e57]: Hello from Alice in Web!
      - paragraph [ref=e62]: Hello from Alice in Web!
    - generic [ref=e64]:
      - generic [ref=e65]:
        - button "In đậm" [ref=e66]
        - button "In nghiêng" [ref=e69]
        - button "Danh sách dấu chấm" [ref=e72]
        - button "Danh sách số" [ref=e74]
        - button "Chèn liên kết" [ref=e78]
        - generic "Đính kèm ảnh" [ref=e83]
      - paragraph [ref=e91]
      - generic [ref=e92]:
        - text: Nhấn Enter để gửi, Shift + Enter để xuống dòng
        - button "Gửi tin nhắn" [active] [ref=e93]: Send
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Realtime Chat Room E2E', () => {
  4  |   test('Two tabs in room Web: tab A message appears in tab B instantly, room Chung does not see it', async ({ browser }) => {
  5  |     const contextA = await browser.newContext();
  6  |     const contextB = await browser.newContext();
  7  |     const contextC = await browser.newContext();
  8  | 
  9  |     const pageA = await contextA.newPage();
  10 |     const pageB = await contextB.newPage();
  11 |     const pageC = await contextC.newPage();
  12 | 
  13 |     // Login Alice
  14 |     await pageA.goto('http://localhost:5173');
  15 |     await pageA.fill('input[placeholder="Name"]', 'Alice');
  16 |     await pageA.click('button[type="submit"]');
  17 |     await expect(pageA.locator('.room-item', { hasText: 'Chung' })).toBeVisible();
  18 | 
  19 |     // Login Bob (Web room)
  20 |     await pageB.goto('http://localhost:5173');
  21 |     await pageB.fill('input[placeholder="Name"]', 'Bob');
  22 |     await pageB.click('button[type="submit"]');
  23 |     await pageB.click('.room-item:has-text("Web")');
  24 |     await expect(pageB.locator('.room-item.active:has-text("Web")')).toBeVisible();
  25 | 
  26 |     // Login Charlie (Chung room)
  27 |     await pageC.goto('http://localhost:5173');
  28 |     await pageC.fill('input[placeholder="Name"]', 'Charlie');
  29 |     await pageC.click('button[type="submit"]');
  30 |     await expect(pageC.locator('.room-item', { hasText: 'Chung' })).toBeVisible();
  31 | 
  32 |     // Switch Alice to Web room
  33 |     await pageA.click('.room-item:has-text("Web")');
  34 |     await expect(pageA.locator('h2', { hasText: '#Web' })).toBeVisible();
  35 |     await expect(pageB.locator('h2', { hasText: '#Web' })).toBeVisible();
  36 | 
  37 |     // Alice sends message in Web room
  38 |     const editorA = pageA.locator('.ProseMirror');
  39 |     await editorA.fill('Hello from Alice in Web!');
  40 |     await pageA.click('button:has-text("Send")');
  41 | 
> 42 |     await expect(pageB.locator('.message-html', { hasText: 'Hello from Alice in Web!' })).toBeVisible();
     |                                                                                           ^ Error: expect(locator).toBeVisible() failed
  43 |     await expect(pageC.locator('.message-html', { hasText: 'Hello from Alice in Web!' })).not.toBeVisible();
  44 | 
  45 |     await contextA.close();
  46 |     await contextB.close();
  47 |     await contextC.close();
  48 |   });
  49 | 
  50 |   test('XSS sanitization protection', async ({ page }) => {
  51 |     await page.goto('http://localhost:5173');
  52 |     await page.fill('input[placeholder="Name"]', 'XSSUser');
  53 |     await page.click('button[type="submit"]');
  54 | 
  55 |     const editor = page.locator('.ProseMirror');
  56 |     await editor.fill('<script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Click me</a>Safe text');
  57 |     await page.click('button:has-text("Send")');
  58 | 
  59 |     await expect(page.locator('.message-html', { hasText: 'Safe text' })).toBeVisible();
  60 |     await expect(page.locator('.message-html script')).not.toBeVisible();
  61 |   });
  62 | });
  63 | 
```