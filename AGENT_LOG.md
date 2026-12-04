# Agent Log - Realtime Chat Room (Block 11)

## Generated Files & Code
- Project structure setup by AI agent.
- Server implementation (Express, WebSocket `ws`, Prisma, Multer, Sharp, file-type, sanitize-html, zod).
- Client implementation (React, Vite, Tiptap, DOMPurify).
- E2E tests with Playwright and WebSocket test script (`tests/hostile.mjs`).
- Documentation (`README.md`, `docs/DESIGN.md`, `tech-choice.md`).

## 2026-12-04 — Audit theo spec và sửa lỗi (Claude Code, Claude Opus 5.5)

Người dùng nghi chỉ chat text hoạt động. Agent đối chiếu `PROMPT_block11_chat.md` với code, chạy thật để lấy bằng chứng (không tin các mục đã đánh dấu), trình bảng audit + kế hoạch, sửa sau khi được duyệt.

**Môi trường kiểm thử (chỉ ở máy local, không commit):** PostgreSQL cài sẵn trên máy chiếm cổng 5432 và từ chối thông tin đăng nhập trong `server/.env`. Theo yêu cầu người dùng: bật Docker Desktop, chạy container `block11_postgres` ở cổng host **5433** bằng file override ngoài repo (`docker compose -f docker-compose.yml -f <override> up -d`), và sửa `DATABASE_URL` trong `server/.env` sang cổng 5433. `docker-compose.yml`, `README.md`, `.env.example` vẫn dùng 5432. Không động vào PostgreSQL cài sẵn.

**Kết quả baseline (trước khi sửa):** probe server 24/37 PASS, probe client 1/7 PASS, test cũ chỉ PASS trên DB trống (lần chạy thứ hai fail vì dữ liệu cũ). Lỗi chính: client gửi `imageId: null` (đọc `data.id`), không xử lý ack/error, không bù tin khi quay lại phòng hoặc reconnect, `styles.css` không được import, nhiều quy tắc server thiếu (xem `PROGRESS_FIX.md` Giai đoạn E).

**File agent đã sửa / tạo:**
- `server/src/sanitizer.js`, `server/src/websocket.js`, `server/src/api.js`, `server/src/index.js` — sửa theo spec (chi tiết trong `PROGRESS_FIX.md`).
- `client/src/App.jsx` (viết lại), `client/src/chat.js` (mới: merge/sort theo id, DOMPurify, backoff, fetch), `client/src/main.jsx` (import `styles.css`), `client/src/styles.css` (thêm style còn thiếu), xoá `client/src/index.css` (đã gộp), build lại `client/dist`.
- `tests/e2e.spec.js` (viết lại, 8 kịch bản), `tests/hostile.mjs` (viết lại, 15 kiểm tra), `tests/two-clients.mjs` (viết lại), `tests/node-scripts.spec.js` (mới), `playwright.config.js` (mới).
- `package.json` (gốc: `"type": "module"`, `npm test` = `playwright test`, thêm `sharp` cho test), `client/package.json` (chuyển `lucide-react` vào; bỏ `sharp`, `file-type`), `server/package.json` (bỏ `vite`), `package-lock.json`.
- `docs/DESIGN.md` (viết lại), `README.md` (cài đặt, test, kiểm tra restart), `tech-choice.md` (phiên bản thực tế), `.gitignore`, `PROGRESS_FIX.md`, `AGENT_LOG.md`.

**Kết quả cuối:** `npm test` 10/10 PASS (8 E2E + hostile 15/15 + two-clients 5/5), chạy lại nhiều lần vẫn PASS, PASS cả khi Playwright tự khởi động server/client. Lịch sử còn sau restart server (đã kiểm tra).

**Chưa làm / cần người dùng quyết định:** các mục giao diện thẩm mỹ của Giai đoạn C (lightbox, phân cách ngày, gộp tin, skeleton, placeholder, chụp màn hình) được hoãn theo phạm vi đã chốt. `server/.env` (chứa mật khẩu DB local) đang được commit vào git; agent không gỡ khỏi git khi chưa được hỏi. Agent không tạo commit nào.

## Giai đoạn F — Thiết kế lại UI "Lumen" (2026-12-04)

**Agent sinh ra:** toàn bộ giao diện mới theo `docs/UI_PROPOSAL.md` (đã được người dùng duyệt). Không đổi server, HTTP/WS contract, `formatMessageResponse`, sanitizer.

**Vì sao:** yêu cầu mang ngôn ngữ thị giác của một site gallery tối/lime vào ứng dụng chat, đồng thời làm nốt các mục "Hoãn" ở Giai đoạn C.

**File:**
- Mới: `client/src/components/` (`Header`, `Sidebar`, `SearchModal`, `MessageList`, `ImageTile`, `Composer`, `Lightbox`, `ToastStack`, `Wordmark`, `editorExtensions.js`, `useFocusTrap.js`, `useMedia.js`), `client/src/styles/` (`tokens`, `base`, `layout`, `components`), `client/src/theme.js`, `client/public/favicon.svg`, `docs/UI_PROPOSAL.md`.
- Sửa: `client/src/App.jsx` (giữ nguyên logic socket/sync, thêm toast, trạng thái phòng/lịch sử, upload có tiến trình, kéo-thả/dán), `client/src/chat.js` (thêm helper thuần: `foldText`, `filterRooms`, `buildTimeline`, `uploadImage`...; các export cũ giữ nguyên), `client/src/main.jsx`, `client/src/styles.css`, `client/index.html`, `client/package.json` (+ `@fontsource-variable/outfit`, `@fontsource-variable/open-sans`), `client/dist`.
- Tài liệu: `PROGRESS_FIX.md`, `README.md`, `docs/DESIGN.md`.

**Quyết định đáng chú ý:**
- Tiếng Việt: Outfit không chứa glyph U+1EA0–1EF1 → font stack fallback sang Open Sans (có subset Vietnamese). Tên hiển thị chuẩn hoá NFC (server đếm 30 ký tự theo UTF-16). Tìm phòng không phân biệt dấu/`đ`. Giờ/ngày theo `vi-VN`. Bộ đếm 10 KB tính theo byte UTF-8. Enter khi đang gõ IME (kể cả Safari bắn `compositionend` trước `keydown`) không gửi tin.
- Bỏ tab segmented / category strip (chỉ có 2 phòng). Không làm unread theo phòng và kích thước ảnh thật (cần đổi contract); khung ảnh giữ chỗ 4:3 rồi đổi sang tỉ lệ thật khi ảnh tải xong.
- Tự cuộn khi có tin mới là tức thời (cuộn mượt làm sinh sự kiện scroll giữa chừng và bỏ ghim danh sách); chỉ nút "Tin mới nhất" cuộn mượt.
- Composer vẫn cho gõ khi mất kết nối (draft giữ nguyên), chỉ nút Gửi bị khoá kèm gợi ý.

**Kiểm thử thật:** `npm run build` OK. `npm test`: 10/10 PASS (8 E2E, hostile 15/15, two-clients 5/5). Một lần chạy trước đó `hostile.mjs` báo FAIL ở "frame > 64 KB" (đóng với mã 1006 thay vì 1009) khi chạy cùng Playwright; chạy riêng 3 lần đều 15/15 và chạy lại `npm test` đều PASS, nên đây là kiểm tra không ổn định theo thời gian của test server, không do thay đổi UI (không sửa server). Kiểm tra bằng trình duyệt thật (Playwright, script tạm ngoài repo): 29/29 (tiếng Việt qua 2 tab, IME, dán/kéo-thả ảnh, upload lỗi + thử lại, lightbox, nút tin mới, tải tin cũ, đổi theme, tìm phòng, offline, drawer/modal mobile, focus trap, mục tiêu chạm ≥ 44px); không có tràn ngang ở 360/375/768/1024/1440 (cả dark và light).

**Chưa kiểm chứng:** chưa thử trên thiết bị iOS/Android thật và trên trình duyệt Safari/Firefox (chỉ Chromium); chưa chạy trình đọc màn hình; độ tương phản đã tính bằng công thức WCAG, chưa dùng công cụ ngoài.

## 2026-12-04: Chuyển nơi lưu ảnh sang SeaweedFS (lấy từ Block10)

**Đã làm:**
- Thêm `server/src/storage/` (objectStore, s3, local), chuyển từ CommonJS của Block10 sang ESM. Biến `STORAGE_DRIVER=s3|local` chọn nơi lưu.
- `api.js` lưu ảnh bằng `put`; nếu SeaweedFS không chạy thì trả 503 `STORAGE_UNAVAILABLE`. `cleanup.js` xóa bằng `delete`.
- `media.js` thay cho thư mục tĩnh `/uploads`. URL giữ nguyên nên client không phải sửa.
- `docker-compose.yml` thêm service `seaweedfs` (S3 :8333). Thêm `seaweedfs/s3.example.json`; file `s3.json` thật đã đưa vào `.gitignore`.
- Thêm `npm run storage:migrate` để đẩy ảnh cũ từ `uploads/` lên bucket.

**Đã kiểm chứng:**
- `npx playwright test`: 10/10 pass.
- Upload xong thì ảnh có trong bucket. Header trả về đúng `Content-Type`, có `nosniff` và `immutable`.
- Key sai trả 404.
- Tắt SeaweedFS: xem ảnh trả 502, upload trả 503. Bật lại thì chạy bình thường.
- Ảnh `unattached` cũ hơn 24h bị xóa khỏi cả bucket lẫn DB.

## Người dùng đã rà soát hoặc chỉnh sửa
<!-- Trống cho người dùng điền -->
