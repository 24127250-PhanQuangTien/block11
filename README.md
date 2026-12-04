# README - Realtime Chat Room (Block 11)

Ứng dụng chat realtime nhiều phòng sử dụng Node.js, Express, WebSocket thuần (`ws`), Prisma, PostgreSQL, React, Vite và Tiptap.

## Yêu cầu hệ thống
- Node.js 20+
- PostgreSQL 16 (hoặc qua Docker)

## Hướng dẫn cài đặt và chạy

1. **Khởi động PostgreSQL (Docker)**:
   ```bash
   docker compose up -d
   ```

2. **Cài đặt dependencies và chạy Migration / Seed**:
   ```bash
   npm install
   cd server && npm install
   npx prisma migrate dev --name init
   npm run prisma:seed
   cd ../client && npm install
   ```

3. **Chạy ứng dụng (Server & Client)**:
   - Terminal 1 (Server):
     ```bash
     cd server && npm run dev
     ```
   - Terminal 2 (Client):
     ```bash
     cd client && npm run dev
     ```
   - Mở trình duyệt tại `http://localhost:5173`.

4. **Kiểm thử tự động**:
   ```bash
   npm test
   ```

## Tự kiểm tra Restart Server
- Gửi tin nhắn qua giao diện chat.
- Restart server (`Ctrl+C` rồi chạy lại `npm run dev` ở thư mục `server`).
- Reload lại trang web, lịch sử tin nhắn vẫn được bảo toàn nguyên vẹn từ cơ sở dữ liệu.
