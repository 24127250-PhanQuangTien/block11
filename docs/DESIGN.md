# Thiết kế hệ thống — Chat Room realtime (Block 11)

## 1. Kiến trúc

```
Trình duyệt (React + Tiptap + DOMPurify)
   │  HTTP  /api/*, /uploads/*        │  WebSocket /ws
   ▼                                  ▼
Express 4 (api.js)          ws WebSocketServer (websocket.js)
   │  multer → file-type → sharp       │  zod → sanitize-html → Prisma transaction
   ▼                                  ▼
server/uploads/<32-hex>.<ext>     PostgreSQL 16 (Room, Image, Message)
```

- Dev: Vite (:5173) proxy `/api`, `/uploads`, `/ws` sang server (:4000), nên client chỉ dùng URL tương đối.
- Membership phòng nằm trong bộ nhớ: `Map<roomId, Set<ws>>` và `Map<ws, {roomId, displayName}>`.

## 2. Luồng dữ liệu của một message

1. **Soạn**: nội dung nằm trong state của Tiptap (đậm, nghiêng, danh sách, liên kết). Upload lỗi hay mất kết nối không xoá draft.
2. **Upload ảnh (tuỳ chọn)**: `POST /api/images` (field `image`, ≤ 5 MB, 1 file). Server kiểm tra magic bytes bằng `file-type` (chỉ jpeg/png/webp/gif), `sharp` đọc và re-encode (bỏ metadata, cạnh dài ≤ 2000px), lưu tên ngẫu nhiên 32-hex, tạo `Image` `unattached`, trả `{imageId, url}`. Lỗi → client hiện thông báo, draft giữ nguyên.
3. **Gửi**: client tạo `clientMessageId` (UUID), thêm tin "Đang gửi…" vào CUỐI danh sách, gửi `message:send {clientMessageId, roomId, content, imageId?}`.
4. **Kiểm tra**: đã `join` đúng phòng (nếu không: `NOT_IN_ROOM`), content ≤ 10 KB (`TOO_LARGE`), zod (`INVALID_PAYLOAD`), sanitize, text rỗng và không có ảnh → `EMPTY_CONTENT`.
5. **Lưu**: nếu `clientMessageId` đã tồn tại → trả lại bản ghi cũ trong `message:ack` (không phát lại). Ngược lại, trong MỘT transaction: chiếm ảnh bằng `updateMany where status='unattached'` (count ≠ 1 → `IMAGE_INVALID`) rồi tạo `Message`. Lỗi unique `P2002` (gửi trùng đồng thời) → re-ack; lỗi khác → `DB_ERROR`.
6. **Phát**: chỉ sau khi lưu thành công: `message:ack` cho người gửi, `message:new` cho các connection KHÁC trong cùng phòng.
7. **Hiển thị**: client hợp nhất theo `id` (ack thay tin lạc quan khớp `clientMessageId`), sắp theo `id` tăng dần, tin chưa ack ở cuối. `contentHtml` render qua `DOMPurify` với cùng allowlist.
8. **Khôi phục**: khi chọn phòng hoặc kết nối lại, client gửi `join`, chờ `joined`, rồi lần đầu tải trang mới nhất (`limit=30`); những lần sau gọi `afterId=<id lớn nhất>` lặp tới khi trang ngắn hơn `limit`. Reconnect backoff 1s, 2s, 4s, 8s, tối đa 15s; sự kiện `offline`/`online` của trình duyệt đóng/mở socket ngay. Tin đang gửi khi mất kết nối chuyển "Gửi lỗi" + "Gửi lại" (cùng `clientMessageId`, server chống trùng).

## 3. Đặc tả HTTP

Lỗi luôn có dạng `{"error": {"code", "message"}}`.

| Endpoint | Kết quả | Lỗi |
|---|---|---|
| `GET /api/rooms` | `[{id, name}]` | |
| `GET /api/rooms/:roomId/messages?limit=30&beforeId=` | tin cũ hơn `beforeId`, id tăng dần | 400 `INVALID_PARAM`, 404 `ROOM_NOT_FOUND` |
| `GET /api/rooms/:roomId/messages?afterId=&limit=100` | tin mới hơn `afterId`, id tăng dần | như trên; `limit` 1..100, không dùng đồng thời `beforeId` và `afterId` |
| `POST /api/images` (multipart `image`) | 201 `{imageId, url}` | 400 `IMAGE_INVALID`, 413 `TOO_LARGE` |
| `GET /uploads/:storageKey` | ảnh tĩnh, header `X-Content-Type-Options: nosniff` | 404 |

Job dọn dẹp chạy mỗi giờ: xoá file và bản ghi `Image` `unattached` quá 24 giờ.

## 4. Đặc tả WebSocket (`/ws`, frame JSON `{type, ...}`, `maxPayload` 64 KB)

| Hướng | Frame | Ghi chú |
|---|---|---|
| C→S | `join {roomId, displayName}` | `displayName` 1..30 ký tự sau trim; rời phòng cũ, vào phòng mới |
| C→S | `message:send {clientMessageId, roomId, content, imageId?}` | `clientMessageId` 8..64 ký tự, `content` ≤ 10 KB, `imageId` 32 hex |
| S→C | `joined {roomId}` | |
| S→C | `message:ack {clientMessageId, message}` | chỉ người gửi |
| S→C | `message:new {message}` | mọi connection KHÁC trong cùng phòng |
| S→C | `error {code, message, clientMessageId?}` | `NOT_IN_ROOM`, `INVALID_PAYLOAD`, `EMPTY_CONTENT`, `TOO_LARGE`, `IMAGE_INVALID`, `DB_ERROR` |

`message` (giống nhau ở lịch sử HTTP, ack, message:new — hàm `formatMessageResponse`):
`{id, roomId, displayName, clientMessageId, contentFormat: "html", contentVersion: 1, contentHtml, imageUrl | null, createdAt}`.

Frame không phải JSON, `null`, mảng, thiếu `type` hoặc `type` lạ → `INVALID_PAYLOAD`. Frame > 64 KB → `ws` đóng connection với mã 1009. Heartbeat: ping mỗi 30 giây, không có pong thì `terminate()` và gỡ khỏi phòng.

## 5. Quyết định thiết kế

- **`ws` thay vì Socket.IO**: giao thức là JSON thuần do mình định nghĩa, kiểm soát trực tiếp `maxPayload`, heartbeat, phạm vi phát; không cần fallback long-polling hay client riêng. Đổi lại phải tự viết reconnect và join lại (đã làm ở client).
- **HTML đã sanitize là nguồn chuẩn**: lưu `contentHtml` sau allowlist (+ `contentFormat`, `contentVersion` để sau này đổi định dạng), `contentText` sinh lại từ HTML để kiểm tra rỗng và tìm kiếm. Không lưu JSON của Tiptap nên server không phụ thuộc editor.
- **Hiển thị lạc quan, xác nhận bằng ack**: tin hiện ngay ở trạng thái "Đang gửi…", chỉ "Đã gửi" khi có `message:ack` mang `id` của server. Lỗi → "Gửi lỗi" + "Gửi lại" với cùng `clientMessageId`; ràng buộc unique làm việc gửi lại an toàn (kể cả tin có ảnh đã gắn).
- **Ảnh trên local filesystem**: đơn giản cho bài tập, DB chỉ giữ `storageKey`, URL do server dựng. Ảnh được upload trước, gắn vào message bằng `imageId` trong cùng transaction.
- **Lưu rồi mới phát**: không client nào thấy tin mà DB không có; ack/broadcast chỉ chạy sau transaction.

## 6. Chính sách sanitize và license

- Server (`sanitize-html`, ranh giới tin cậy): chỉ giữ `p, br, strong, em, ul, ol, li, a`. Thẻ `a` chỉ giữ `href` scheme `http`, `https`, `mailto`, luôn thêm `target="_blank"` và `rel="noopener noreferrer"`; link scheme khác (javascript:, data:, đường dẫn tương đối) bị bỏ thẻ nhưng giữ chữ. Mọi thuộc tính khác (`on*`, `style`, …) bị loại; `script`/`style` bị xoá cả nội dung.
- Client (`DOMPurify`, phòng thủ thêm): cùng allowlist thẻ, chỉ `href/target/rel`, URI chỉ `http/https/mailto`, hook ép `target`/`rel`.

| Thư viện | Phiên bản | License |
|---|---|---|
| express | 4.22.3 | MIT |
| ws | 8.23.1 | MIT |
| prisma / @prisma/client | 5.22.0 | Apache-2.0 |
| zod | 4.6.7 | MIT |
| sanitize-html | 2.18.2 | MIT |
| multer | 1.4.5-lts.2 | MIT |
| sharp | 0.35.6 | Apache-2.0 |
| file-type | 22.3.0 | MIT |
| dotenv | 16.6.1 | BSD-2-Clause |
| cors | 2.8.6 | MIT |
| react / react-dom | 18.3.1 | MIT |
| vite | 8.4.1 | MIT |
| @tiptap/react, starter-kit, extension-link | 2.27.3 | MIT |
| dompurify | 3.5.1 | MPL-2.0 OR Apache-2.0 |
| lucide-react | 1.87.0 | ISC |
| @playwright/test | 1.65.2 | Apache-2.0 |

## 7. Kết quả kiểm thử

Chạy ngày 2026-12-04 (Windows 11, Node 26.13, PostgreSQL 16 trong Docker), `npm test` = `playwright test` (Chromium). Chạy lại nhiều lần đều PASS vì mỗi lần chạy dùng dữ liệu riêng (không phụ thuộc dữ liệu cũ); cũng PASS khi Playwright tự khởi động server và client qua `webServer`.

| Kịch bản | Kết quả |
|---|---|
| 2 tab cùng phòng Web thấy tin ngay; tab ở Chung không thấy (và ngược lại) | PASS |
| Reload trang: lịch sử còn | PASS |
| Rời phòng rồi quay lại: thấy tin đăng trong lúc vắng mặt | PASS |
| Payload độc (`<script>`, `<img onerror>`, `javascript:`, `onclick`, `style`) không chạy, không có dialog; DB chỉ chứa HTML đã sanitize, link có `rel` | PASS |
| Upload file `.txt` đổi tên `.png`: bị từ chối, draft còn nguyên | PASS |
| Tin kèm ảnh thật: cả hai tab thấy ảnh (tải được, đúng kích thước) | PASS |
| Lỗi gửi → "Gửi lỗi"; "Gửi lại" gửi cùng `clientMessageId` → "Đã gửi" | PASS |
| `setOffline(true)` → tab B offline, tab A gửi 3 tin, bật mạng → B bù đủ 3 tin, không trùng, đúng thứ tự | PASS |
| `tests/hostile.mjs` (chạy trong `npm test`) | 15/15 PASS |
| `tests/two-clients.mjs` (chạy trong `npm test`) | 5/5 PASS |

`tests/hostile.mjs` kiểm tra: trùng `clientMessageId` chỉ 1 bản ghi và không phát lại; gửi khi chưa join và gửi sai phòng → `NOT_IN_ROOM`; frame không phải JSON → `INVALID_PAYLOAD`; frame > 64 KB → đóng 1009; nội dung rỗng (`<p></p>`, chỉ khoảng trắng, chỉ `<script>`) → `EMPTY_CONTENT`; > 10 KB → `TOO_LARGE`; dùng lại `imageId` đã gắn hoặc `imageId` không tồn tại → `IMAGE_INVALID`; gửi lại tin có ảnh là idempotent; `clientMessageId` < 8 ký tự, `displayName` > 30, frame `null` → `INVALID_PAYLOAD`.

Kiểm tra restart server (thủ công): ghi lại id tin mới nhất, dừng server, chạy lại, `GET /api/rooms/:id/messages` vẫn trả tin đó (đã làm khi audit: tin id 55 còn sau restart).

## 8. Giới hạn còn lại

- Membership phòng lưu trong bộ nhớ của process nên chỉ đúng với **một** server instance; chạy nhiều instance cần pub/sub (ví dụ Redis) và sticky session.
- Display name là nhãn tự nhập, **không** phải danh tính xác thực; ai cũng có thể dùng trùng tên. "Tin của tôi" ở client cũng chỉ so theo tên.
- `imageId` chỉ khó đoán (128 bit ngẫu nhiên), **không** có xác thực quyền sở hữu: ai biết `imageId` còn `unattached` có thể gắn nó vào tin của mình.
- Mở rộng allowlist sau này **không** áp lại cho dữ liệu cũ: HTML đã lưu được sanitize theo allowlist lúc lưu (vì vậy có `contentVersion`).
- Ảnh mồ côi (upload nhưng không gửi) chỉ được dọn **theo chu kỳ** (mỗi giờ, quá 24 giờ), nên tồn tại tạm thời trên đĩa.
- GIF động bị re-encode thành một khung hình (sharp đọc trang đầu).
- Không giới hạn tần suất gửi (rate limit) trên WebSocket hay upload.

## 9. Giao diện (Lumen)

Đề xuất đầy đủ và lý do từng quyết định: `docs/UI_PROPOSAL.md`. Chỉ CSS thuần + `lucide-react`, không dùng thư viện UI.

### 9.1 Design token (`client/src/styles/tokens.css`)
- Hai bộ token: `:root, [data-theme='dark']` (mặc định) và `[data-theme='light']`. Đổi theme bằng `document.documentElement.dataset.theme` (xem `client/src/theme.js`); script nhỏ trong `index.html` áp theme trước khi vẽ để không bị nháy.
- Nền: `--bg #2d3137`, `--bg-2 #212429`, `--surface #272b31`, `--surface-2 #383d44`. Chữ: `--text`, `--text-2`, `--text-3`. Nhấn: `--accent #90ff00` (chỉ dùng làm màu nền; chữ/biểu tượng nhấn dùng `--accent-text`, ở light là `#3e700e` vì lime không đủ tương phản trên nền trắng), `--accent-ink` cho chữ trên nền lime, `--focus` cho vòng focus.
- Trạng thái: `--error-*`, `--warn-*`. Màu avatar/tên người gửi: `--tag-cyan|violet|lime|peach|pink` (ổn định theo tên).
- Hình dạng/chuyển động/khoảng cách: `--r-*`, `--pill`, `--ease`, `--dur-1..4`, `--s-1..6`, `--z-*`.
- Font: `--font-ui` (Outfit) và `--font-body` (Open Sans). Outfit không có glyph tiếng Việt xếp dấu (U+1EA0–1EF1) nên stack fallback sang Open Sans từng glyph.

### 9.2 Cấu trúc component (`client/src/components/`)
`App.jsx` giữ toàn bộ state, WebSocket, đồng bộ lịch sử (không đổi so với bản đã audit) và render:

| Component | Việc |
|---|---|
| `Header` (+ `ConnectionPill`) | wordmark, ô tìm phòng, trạng thái kết nối, đổi theme, đổi tên |
| `Sidebar` | danh sách phòng (skeleton / lỗi + thử lại / rỗng), rail 72px ở tablet, ngăn kéo < 1024px |
| `SearchModal` | tìm phòng trên mobile |
| `MessageList`, `ImageTile` | gộp tin, phân cách ngày, ghim đáy / nút "Tin mới nhất", giữ vị trí khi tải tin cũ, khung ảnh giữ chỗ |
| `Composer`, `editorExtensions.js` | toolbar Tiptap, upload ảnh có tiến trình, kiểm tra rỗng/10 KB, Enter-gửi có chặn IME |
| `Lightbox`, `ToastStack`, `Wordmark` | ảnh phóng to, thông báo, nhận diện |
| `useFocusTrap`, `useMedia` | giữ focus trong hộp thoại; `matchMedia` |

Giữ nguyên các selector mà test dùng: `.room-btn`, `.room-title`, `.connection-pill[data-state]`, `button.send-btn`, `.ProseMirror`, `.message-group[data-message-id][data-status]`, `.message-footer-status`, `.message-html`, `img.message-img`, `.composer-error`, `.image-preview-banner` (chỉ có khi ảnh đã tải lên thành công; trạng thái đang tải/lỗi dùng `.attachment-chip`).

### 9.3 Responsive
>= 1024px: sidebar 280px. 768-1023px: rail 72px, nút mở rộng thành ngăn kéo. < 768px: ngăn kéo + ô tìm mở hộp thoại, mục tiêu chạm >= 44px, `100dvh`, `env(safe-area-inset-bottom)`. Đã kiểm tra 360/375/768/1024/1440 không tràn ngang.

### 9.4 Quyết định riêng cho tiếng Việt
Tên hiển thị chuẩn hoá NFC; tìm phòng bỏ dấu và `đ`; giờ/ngày `vi-VN`; bộ đếm 10 KB tính theo byte UTF-8; Enter trong lúc gõ IME (Telex/VNI) không gửi tin; `lang="vi"` trên `<html>` và ô soạn.

### 9.5 Không làm (cần đổi contract)
Unread theo phòng (WS chỉ phát `message:new` cho phòng đang join) và kích thước ảnh thật (message không có width/height). Khung ảnh dùng tỉ lệ 4:3 giữ chỗ rồi cập nhật khi ảnh tải xong.
