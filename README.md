# README - Realtime Chat Room (Block 11)

Ứng dụng chat realtime nhiều phòng sử dụng Node.js, Express, WebSocket thuần (`ws`), Prisma, PostgreSQL, React, Vite và Tiptap.

## Yêu cầu hệ thống
- Node.js 20+
- Docker (chạy PostgreSQL 16 và SeaweedFS)

## Hướng dẫn cài đặt và chạy

1. **Tạo file cấu hình** (`server/.env` và `seaweedfs/s3.json` không có trong git, mỗi người tự tạo từ file mẫu):
   ```bash
   cp .env.example server/.env
   cp seaweedfs/s3.example.json seaweedfs/s3.json
   ```
   Mở `seaweedfs/s3.json`, đổi `replace-with-local-access-key` và `replace-with-local-secret-key` thành hai chuỗi bất kỳ. Điền **đúng hai chuỗi đó** vào `S3_ACCESS_KEY_ID` và `S3_SECRET_ACCESS_KEY` trong `server/.env`.
   Không gửi hai file này cho người khác và không commit chúng; key chỉ dùng trên máy mình.

2. **Khởi động PostgreSQL và SeaweedFS (Docker)**:
   ```bash
   docker compose up -d
   ```
   - PostgreSQL: cổng `5433` trên máy (database `block11_chat`, user/mật khẩu `postgres`).
   - SeaweedFS: S3 API ở `http://localhost:8333`, giao diện filer ở `http://localhost:8888`. Bucket `block11-chat-images` tự được tạo khi server khởi động.
   - Nếu sửa `seaweedfs/s3.json` sau khi container đã chạy: `docker compose restart seaweedfs`.

3. **Cài đặt dependencies và chạy Migration / Seed** (npm workspaces: `npm install` ở gốc cài cả `server` và `client`):
   ```bash
   npm install
   npx playwright install chromium   # trình duyệt cho kiểm thử
   cd server
   npx prisma generate
   npx prisma migrate deploy         # hoặc: npx prisma migrate dev
   npm run prisma:seed               # tạo phòng "Chung" và "Web" (idempotent)
   ```
   Nếu dùng PostgreSQL cài sẵn trên máy thay cho Docker: tạo database `block11_chat` và sửa `DATABASE_URL` trong `server/.env` cho đúng user/mật khẩu/cổng.

4. **Chạy ứng dụng (Server & Client)**:
   - Terminal 1 (Server):
     ```bash
     cd server && npm run dev
     ```
   - Terminal 2 (Client):
     ```bash
     cd client && npm run dev
     ```
   - Mở trình duyệt tại `http://localhost:5173`.

5. **Kiểm thử tự động** (cần PostgreSQL đã migrate + seed):
   ```bash
   npm test                       # = playwright test: 8 kịch bản E2E + tests/hostile.mjs + tests/two-clients.mjs
   npx playwright test -g "malicious HTML"   # chạy một kịch bản theo tên
   npm run test:hostile           # chỉ script WebSocket hostile (cần server đang chạy)
   npm run test:two-clients       # chỉ script hai client (cần server đang chạy)
   ```
   Nếu server (:4000) và client (:5173) đang chạy, Playwright dùng lại; nếu chưa, Playwright tự khởi động cả hai (`playwright.config.js`). Mỗi lần chạy dùng dữ liệu riêng nên chạy lại nhiều lần vẫn PASS. Kết quả mới nhất: `docs/DESIGN.md` mục 7.

## Lưu trữ ảnh (SeaweedFS)
- Ảnh gửi trong chat được lưu trong SeaweedFS (qua S3 API), không lưu trên đĩa của server. Ảnh vẫn được lấy qua URL `/uploads/<key>`, server đọc từ SeaweedFS rồi trả về.
- Xem các ảnh đã lưu: `http://localhost:8888/buckets/block11-chat-images/`.
- Không muốn chạy SeaweedFS: đặt `STORAGE_DRIVER=local` trong `server/.env`, ảnh sẽ lưu vào `server/uploads/` như trước.
- Có ảnh cũ trong `server/uploads/` cần đưa lên SeaweedFS: `cd server && npm run storage:migrate`.

**Lỗi thường gặp**
- Server tắt ngay khi khởi động, báo "Không kết nối được object storage": SeaweedFS chưa chạy, hoặc key trong `seaweedfs/s3.json` và `server/.env` không khớp.
- `docker compose up` báo lỗi mount `s3.json`: chưa tạo `seaweedfs/s3.json` (bước 1).
- Upload ảnh báo `STORAGE_UNAVAILABLE`: SeaweedFS đang tắt, chạy lại `docker compose up -d`.
- Prisma không kết nối được database: kiểm tra `DATABASE_URL` dùng cổng `5433`.

## Tự kiểm tra Restart Server
- Gửi tin nhắn qua giao diện chat.
- Restart server (`Ctrl+C` rồi chạy lại `npm run dev` ở thư mục `server`).
- Reload lại trang web, lịch sử tin nhắn vẫn được bảo toàn nguyên vẹn từ cơ sở dữ liệu.
- Kiểm tra bằng lệnh: trước khi restart chạy `curl "http://localhost:4000/api/rooms/2/messages?limit=1"` và ghi lại `id`; sau khi restart chạy lại lệnh đó, phải thấy cùng `id`.
- Trong lúc server tắt, giao diện hiện "Đang kết nối lại…"; khi server chạy lại, client tự kết nối, `join` lại phòng và bù tin bị lỡ.

## Giao diện (Lumen)

- Chuyển giao diện sáng/tối bằng nút mặt trời/mặt trăng ở header (lưu `localStorage` khóa `chat_theme`, mặc định tối). Theme được đặt qua thuộc tính `data-theme` trên `<html>`.
- Đính kèm ảnh: nút ảnh trong toolbar, **dán** ảnh (Ctrl+V) vào ô soạn, hoặc **kéo thả** vào khung chat. Mỗi tin tối đa 1 ảnh, 5 MB, JPEG/PNG/WebP/GIF.
- Tìm phòng ở header không phân biệt dấu tiếng Việt (gõ `chung` tìm được "Chúng").
- Phím: Enter gửi, Shift+Enter xuống dòng, Esc đóng ngăn kéo/hộp thoại/ảnh phóng to.
- Font Outfit và Open Sans được tự host qua `@fontsource-variable/*` (không cần mạng Google). Cấu trúc CSS: `client/src/styles/{tokens,base,layout,components}.css`.
