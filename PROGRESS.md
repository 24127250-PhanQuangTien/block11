# Progress - Realtime Chat Room (Block 11)

- [x] 1. Khởi tạo: cấu trúc thư mục, package.json, .env.example, docker-compose.yml, schema Prisma, migrate, seed.
- [x] 2. Server HTTP: /api/rooms, API lịch sử (beforeId, afterId), xử lý lỗi thống nhất.
- [x] 3. WebSocket: kết nối, join/leave, validate, sanitize, lưu rồi phát, ack, chống trùng, heartbeat.
- [x] 4. Ảnh: POST /api/images, kiểm tra magic bytes, re-encode, gắn ảnh trong transaction, job dọn dẹp, /uploads.
- [x] 5. Client: giao diện, editor, gửi tin, trạng thái gửi, đính kèm ảnh, reconnect và bù tin.
- [x] 6. Kiểm thử (Playwright & hostile.mjs).
- [x] 7. Tài liệu (README.md, docs/DESIGN.md, AGENT_LOG.md, tech-choice.md).
