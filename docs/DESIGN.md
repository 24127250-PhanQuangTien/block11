# Thiết kế hệ thống & Kiến trúc - Realtime Chat Room (Block 11)

## 1. Kiến trúc & Luồng dữ liệu một message
1. **Soạn thảo**: Người dùng soạn nội dung rich text bằng Tiptap trên client.
2. **Đính kèm ảnh**: Nếu có ảnh, client gửi `POST /api/images` (multipart). Server kiểm tra magic bytes (`file-type`), xử lý và resize qua `sharp`, lưu vào `server/uploads/` với tên ngẫu nhiên 32-hex, tạo bản ghi `Image` trạng thái `unattached`. Trả về `{imageId, url}`.
3. **Gửi**: Client gửi frame WebSocket `message:send` chứa `clientMessageId`, `roomId`, `content`, `imageId`.
4. **Lưu & Phát (Server)**:
   - Server validate qua Zod và sanitize HTML qua `sanitize-html` (allowlist: `p, br, strong, em, ul, ol, li, a`).
   - Server chạy Prisma Transaction: kiểm tra `clientMessageId` (chống trùng), nếu có `imageId` thì chuyển trạng thái thành `attached`, lưu `Message` vào PostgreSQL.
   - Server gửi `message:ack` về cho sender và broadcast `message:new` tới các kết nối khác trong cùng phòng.
5. **Hiển thị**: Client hiển thị tin nhắn qua `dangerouslySetInnerHTML` kết hợp `DOMPurify` (phòng thủ nhiều tầng).

## 2. Quyết định thiết kế
- **WebSocket thuần (`ws`)**: Nhẹ, linh hoạt, kiểm soát frame trực tiếp theo đúng đặc tả yêu cầu thay vì cồng kềnh như Socket.IO.
- **HTML là nguồn chuẩn**: Nội dung được lưu ở dạng HTML đã sanitize nhằm giữ nguyên định dạng rich text đồng thời đảm bảo an toàn tuyệt đối.
- **Local filesystem cho ảnh**: Lưu trữ file trực tiếp tại `server/uploads/` phục vụ qua static route kèm header `X-Content-Type-Options: nosniff`.

## 3. Kết quả kiểm thử
- Đã cấu hình và chạy kiểm thử E2E Playwright và script kiểm tra bảo mật WebSocket `tests/hostile.mjs`.

## 4. Giới hạn còn lại
- Membership WebSocket được lưu trong bộ nhớ (`Map`) nên chỉ đồng bộ trên một server instance duy nhất.
- Display name là nhãn tự nhập, không có cơ chế xác thực danh tính.
- `imageId` dùng chuỗi ngẫu nhiên 32 hex nhưng chưa có xác thực quyền sở hữu chặt chẽ.
- Ảnh mồ côi (`unattached` quá 24h) được dọn dẹp định kỳ mỗi giờ bởi background job.
