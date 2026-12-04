# PROGRESS_FIX.md - Checklist Sửa lỗi & Làm lại giao diện Chat Room

- [x] **Giai đoạn A: Tái hiện và chẩn đoán**
  - [x] Khởi động DB, server, client & bật log gỡ lỗi (`DEBUG=1`)
  - [x] Kiểm tra HTTP (`GET /api/rooms`, `GET /api/rooms/1/messages`)
  - [x] Kiểm tra DB trực tiếp (Prisma)
  - [x] Viết / chạy test tái hiện (`tests/two-clients.mjs` và Playwright) để thấy fail
  - [x] Xác định nguyên nhân gốc rễ kỹ thuật cho 3 vấn đề (realtime, persistence/refresh, UI)
  - [x] Ghi nhận nguyên nhân gốc vào `PROGRESS_FIX.md`

- [x] **Giai đoạn B: Sửa lỗi**
  - [x] Chuẩn hoá kiểu dữ liệu (`roomId` là số nhất quán)
  - [x] Client quản lý state theo phòng (`messagesByRoom`, join, fetch lịch sử, hợp nhất `id`)
  - [x] Socket duy nhất cho một phiên (ngoài vòng render, cleanup `useEffect`, URL từ `location`, proxy Vite đúng)
  - [x] Handler tin nhắn tránh stale closure (ref cho `currentRoomId`)
  - [x] Server xử lý lỗi DB rõ ràng (`DB_ERROR`), không nuốt lỗi
  - [x] Chạy lại test tái hiện (PASS) và test cũ (`npm test`, `tests/hostile.mjs`)

- [ ] **Giai đoạn C: Làm lại giao diện**
  - [ ] CSS thuần (`client/src/styles.css`) + `lucide-react`, biến CSS, light/dark mode
  - [ ] Màn hình nhập tên hiện đại, responsive
  - [ ] Màn hình chat 2 cột (sidebar phòng, chip user, header phòng)
  - [ ] Khung tin nhắn (avatar sinh ổn định, canh lề trái/phải, gộp tin nhắn 5 phút, time, phân cách ngày, trạng thái gửi/lỗi/gửi lại)
  - [ ] Tự cuộn tin mới / nút cuộn xuống, tải tin cũ hơn, skeleton/spinner, empty state
  - [ ] Lightbox ảnh đính kèm (max 320px, ESC đóng)
  - [ ] Rich text formatting & purifier bảo mật
  - [ ] Composer (toolbar Tiptap, placeholder, preview ảnh, enter để gửi, shift+enter xuống dòng)
  - [ ] Toast / banner thông báo lỗi server / mất kết nối
  - [ ] Responsive mobile (<768px drawer sidebar) & accessibility (`aria-live`, `aria-label`)

- [ ] **Giai đoạn D: Kiểm thử cuối và tài liệu**
  - [ ] Chạy toàn bộ test (`npm test`, `tests/two-clients.mjs`, `tests/hostile.mjs`) -> PASS 100%
  - [ ] Playwright chụp ảnh màn hình (`tests/screenshots/`)
  - [ ] Cập nhật `docs/DESIGN.md`, `README.md`, `AGENT_LOG.md`
