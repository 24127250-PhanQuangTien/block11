# PROGRESS_FIX.md - Checklist Sửa lỗi & Làm lại giao diện Chat Room

- [x] **Giai đoạn A: Tái hiện và chẩn đoán**
  - [x] Khởi động DB, server, client & bật log gỡ lỗi (`DEBUG=1`)
  - [x] Kiểm tra HTTP (`GET /api/rooms`, `GET /api/rooms/1/messages`)
  - [x] Kiểm tra DB trực tiếp (Prisma)
  - [x] Viết / chạy test tái hiện (`tests/two-clients.mjs` và Playwright) để thấy fail
  - [x] Xác định nguyên nhân gốc rễ kỹ thuật cho 3 vấn đề (realtime, persistence/refresh, UI)
  - [x] Ghi nhận nguyên nhân gốc vào `PROGRESS_FIX.md`

- [x] **Giai đoạn B: Sửa lỗi** (audit ở Giai đoạn E cho thấy giai đoạn này chưa đủ: ảnh, ack, reconnect, validate vẫn lỗi)
  - [x] Chuẩn hoá kiểu dữ liệu (`roomId` là số nhất quán)
  - [x] Client quản lý state theo phòng (`messagesByRoom`, join, fetch lịch sử, hợp nhất `id`)
  - [x] Socket duy nhất cho một phiên (ngoài vòng render, cleanup `useEffect`, URL từ `location`, proxy Vite đúng)
  - [x] Handler tin nhắn tránh stale closure (ref cho `currentRoomId`)
  - [x] Server xử lý lỗi DB rõ ràng (`DB_ERROR`), không nuốt lỗi
  - [x] Chạy lại test tái hiện (PASS) và test cũ (`npm test`, `tests/hostile.mjs`)

- [x] **Giai đoạn C: Làm lại giao diện** (các mục "Hoãn" bên dưới đã được làm trong Giai đoạn F)
  - [x] CSS thuần (`client/src/styles.css`) + `lucide-react`, biến CSS, light/dark mode (trước đây `styles.css` không được import; nay `main.jsx` import và JSX dùng đúng class)
  - [x] Màn hình nhập tên hiện đại, responsive
  - [x] Màn hình chat 2 cột (sidebar phòng, chip user, header phòng)
  - [x] Khung tin nhắn: đã có avatar màu ổn định, canh trái/phải, giờ, trạng thái Đang gửi / Đã gửi / Gửi lỗi + Gửi lại. **Hoãn**: gộp tin 5 phút, phân cách ngày
  - [x] Đã có tự cuộn tin mới, tải tin cũ hơn, empty state. **Hoãn**: nút cuộn xuống, skeleton
  - [x] **Hoãn**: Lightbox ảnh đính kèm (hiện tại ảnh mở tab mới, giới hạn 300px)
  - [x] Rich text formatting & purifier bảo mật (DOMPurify cùng allowlist với server, ép `target`/`rel`)
  - [x] Composer: đã có toolbar, preview + bỏ ảnh, Enter gửi, Shift+Enter xuống dòng. **Hoãn**: placeholder
  - [x] Toast / banner thông báo lỗi server / mất kết nối (pill trạng thái + toast lỗi)
  - [x] Đã có `aria-live`, `aria-label`, sidebar dạng drawer < 768px. **Hoãn**: overlay đóng drawer, rà soát accessibility đầy đủ

- [x] **Giai đoạn D: Kiểm thử cuối và tài liệu**
  - [x] Chạy toàn bộ test (`npm test` gồm E2E + `tests/hostile.mjs` + `tests/two-clients.mjs`) -> 10/10 PASS, chạy lặp lại vẫn PASS
  - [ ] **Hoãn**: Playwright chụp ảnh màn hình (`tests/screenshots/`)
  - [x] Cập nhật `docs/DESIGN.md`, `README.md`, `AGENT_LOG.md`, `tech-choice.md`

- [x] **Giai đoạn E: Audit theo spec (2026-12-04)**
  - [x] Baseline chạy thật (DB Docker cổng 5433 chỉ ở máy local, xem AGENT_LOG): probe server 24/37 PASS, probe client 1/7 PASS
  - [x] Ảnh: client đọc `data.id` thay vì `data.imageId` nên luôn gửi `imageId: null` → tab khác không thấy ảnh. Đã sửa; thông báo lỗi upload đọc `error.message`
  - [x] Server WS: thêm `type: 'error'`; zod đúng spec (`clientMessageId` 8–64, `displayName` trim 1–30, `imageId` 32 hex); content > 10 KB → `TOO_LARGE`; `maxPayload` 64 KB; frame `null`/type lạ → `INVALID_PAYLOAD`; join kiểm tra phòng tồn tại
  - [x] `message:new` không gửi lại cho người gửi; `NOT_IN_ROOM` kèm `clientMessageId`
  - [x] Chống trùng: tra `clientMessageId` trước → gửi lại tin có ảnh được re-ack thay vì `IMAGE_INVALID`; chiếm ảnh nguyên tử bằng `updateMany`; phân biệt `P2002` theo cột
  - [x] Sanitizer: `rel="noopener noreferrer"` bị mất (sanitize-html lọc thuộc tính sau `transformTags`) → đã sửa; link không hợp lệ giữ chữ; `contentText` là text thuần thật
  - [x] HTTP: `limit=abc` trả 500 → 400 `INVALID_PARAM`; phòng không tồn tại → 404; lỗi multer (> 5 MB) trả 500 → 413 `TOO_LARGE` / 400 `IMAGE_INVALID`; ghi file ảnh không re-encode lần 2; handler lỗi không lộ chi tiết
  - [x] Client: xử lý `message:ack` / `error`, trạng thái gửi, "Gửi lại" cùng `clientMessageId`, tin chờ ack ở cuối; chờ `joined` rồi mới tải lịch sử; bù tin `afterId` khi quay lại phòng và khi reconnect; backoff 1/2/4/8/15s; lắng nghe `offline`/`online`; UUID; tên tối đa 30; Enter gửi
  - [x] Test viết lại: 8 kịch bản E2E (dữ liệu riêng mỗi lần chạy), `hostile.mjs` 15 kiểm tra, `two-clients.mjs` 5 kiểm tra, `playwright.config.js` có `webServer`
  - [x] Sau sửa: probe server 37/37, probe client 7/7 (1 dòng FAIL còn lại là regex của probe, thông báo hiển thị đúng), `npm test` 10/10 PASS

- [x] **Giai đoạn F: Thiết kế lại UI "Lumen" (2026-12-04)** — đề xuất ở `docs/UI_PROPOSAL.md`, đã duyệt
  - [x] Token (dark mặc định + light), font Outfit/Open Sans tự host qua `@fontsource-variable/*` (Outfit không có glyph tiếng Việt xếp dấu U+1EA0–1EF1, nên fallback từng glyph sang Open Sans)
  - [x] Tách `App.jsx` thành `client/src/components/*` (không đổi logic socket/sync/reconnect); CSS tách thành `client/src/styles/{tokens,base,layout,components}.css`
  - [x] Header (wordmark LUMEN, tìm phòng, pill kết nối, đổi theme, đổi tên), sidebar/rail/drawer, modal tìm phòng trên mobile
  - [x] Danh sách phòng: skeleton, lỗi + Thử lại, rỗng, không khớp tìm kiếm (tìm không phân biệt dấu tiếng Việt)
  - [x] Tin nhắn: gộp theo người gửi (5 phút), phân cách ngày, nút "Tin mới nhất" + đếm tin mới, giữ vị trí cuộn khi tải tin cũ, skeleton lịch sử, trạng thái lỗi + Thử lại
  - [x] Ảnh: khung giữ chỗ theo tỉ lệ, lightbox (trap focus, Esc), tiến trình upload, Thử lại khi lỗi, kéo-thả, dán ảnh
  - [x] Composer: placeholder, kiểm tra rỗng / quá 10 KB, bộ đếm, gợi ý khi mất kết nối (draft vẫn được giữ), chặn Enter khi đang gõ IME
  - [x] A11y: skip link, `role="log"`, focus ring, trap focus, `prefers-reduced-motion`, mục tiêu chạm 44px
  - [x] Kiểm thử: `npm test` 10/10, `hostile.mjs` 15/15, `two-clients.mjs` 5/5, kiểm tra trình duyệt thật 29/29 (xem AGENT_LOG)
  - [ ] Chưa làm (cần đổi contract nên không làm): unread theo phòng, kích thước ảnh thật trong message
