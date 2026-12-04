# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/e2e.spec.js >> Realtime Chat Room E2E >> XSS sanitization protection
- Location: tests/e2e.spec.js:50:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.message-html').filter({ hasText: 'Safe text' })
Expected: visible
Error: strict mode violation: locator('.message-html').filter({ hasText: 'Safe text' }) resolved to 4 elements:
    1) <div class="message-html">…</div> aka locator('.message-group.me > .message-content-wrapper > .message-bubble > .message-html').first()
    2) <div class="message-html">…</div> aka locator('div:nth-child(5) > .message-content-wrapper > .message-bubble > .message-html')
    3) <div class="message-html">…</div> aka locator('div').filter({ hasText: /^Safe text$/ }).nth(3)
    4) <div class="message-html">…</div> aka locator('div:nth-child(7) > .message-content-wrapper > .message-bubble > .message-html')

Call log:
  - Expect "toBeVisible" locator('.message-html').filter({ hasText: 'Safe text' }) with timeout 5000ms
  - waiting for locator('.message-html').filter({ hasText: 'Safe text' })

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
      - generic [ref=e19]: X
      - generic [ref=e20]: XSSUserĐang hoạt động
      - button "Đổi tên" [ref=e21]
  - main [ref=e25]:
    - generic [ref=e26]:
      - generic [ref=e27]:
        - button [ref=e28]
        - generic [ref=e30]:
          - heading "#Chung" [level=2] [ref=e31]
          - text: Phòng chat trực tuyến
      - generic [ref=e32]: Đã kết nối
    - generic [ref=e34]:
      - generic [ref=e35]:
        - generic "Alice" [ref=e36]: A
        - generic [ref=e37]:
          - generic [ref=e38]: Alice01:33 PM
          - generic [ref=e39]: Hello from two-clients test
      - generic [ref=e41]:
        - generic "pqt" [ref=e42]: P
        - generic [ref=e43]:
          - generic [ref=e44]: pqt08:07 AM
          - generic [ref=e46]:
            - paragraph [ref=e47]: dsafdsaf
            - paragraph [ref=e48]: sdfsf
      - generic [ref=e49]:
        - generic "tien" [ref=e50]: T
        - generic [ref=e51]:
          - generic [ref=e52]: tien08:07 AM
          - paragraph [ref=e55]: dsfadsf
      - generic [ref=e57]:
        - generic [ref=e58]: XSSUser08:39 AM
        - paragraph [ref=e61]: <script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Click me</a>Safe text
      - paragraph [ref=e66]: <script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Click me</a>Safe text
      - paragraph [ref=e71]: Safe text
      - paragraph [ref=e76]: <script>alert("xss")</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">Click me</a>Safe text
    - generic [ref=e78]:
      - generic [ref=e79]:
        - button "In đậm" [ref=e80]
        - button "In nghiêng" [ref=e83]
        - button "Danh sách dấu chấm" [ref=e86]
        - button "Danh sách số" [ref=e88]
        - button "Chèn liên kết" [ref=e92]
        - generic "Đính kèm ảnh" [ref=e97]
      - paragraph [ref=e105]
      - generic [ref=e106]:
        - text: Nhấn Enter để gửi, Shift + Enter để xuống dòng
        - button "Gửi tin nhắn" [active] [ref=e107]: Send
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
  42 |     await expect(pageB.locator('.message-html', { hasText: 'Hello from Alice in Web!' })).toBeVisible();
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
> 59 |     await expect(page.locator('.message-html', { hasText: 'Safe text' })).toBeVisible();
     |                                                                           ^ Error: expect(locator).toBeVisible() failed
  60 |     await expect(page.locator('.message-html script')).not.toBeVisible();
  61 |   });
  62 | });
  63 | 
```