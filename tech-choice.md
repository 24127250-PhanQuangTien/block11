# Công nghệ sử dụng (Tech Choice)

Phiên bản đã cài thực tế (kiểm tra ngày 2026-12-04 bằng `node_modules/*/package.json`).

| Thành phần | Phiên bản | License | Vai trò |
|---|---|---|---|
| Node.js | 20+ (đã chạy trên 26.13) | MIT | Runtime |
| PostgreSQL | 16 (Docker `postgres:16-alpine`) | PostgreSQL | Database |
| express | 4.22.3 | MIT | HTTP framework |
| ws | 8.23.1 | MIT | WebSocket thuần (server + script test) |
| prisma / @prisma/client | 5.22.0 | Apache-2.0 | ORM, migration |
| zod | 4.6.7 | MIT | Validate frame WS và query HTTP |
| sanitize-html | 2.18.2 | MIT | Sanitize HTML phía server (ranh giới tin cậy) |
| multer | 1.4.5-lts.2 | MIT | Nhận multipart upload |
| sharp | 0.35.6 | Apache-2.0 | Đọc / re-encode ảnh, bỏ metadata, resize |
| file-type | 22.3.0 | MIT | Kiểm tra magic bytes |
| dotenv | 16.6.1 | BSD-2-Clause | Đọc `.env` |
| cors | 2.8.6 | MIT | CORS cho origin client dev |
| react / react-dom | 18.3.1 | MIT | UI |
| vite | 8.4.1 | MIT | Dev server + build |
| @tiptap/react, @tiptap/starter-kit, @tiptap/extension-link | 2.27.3 | MIT | Rich text editor |
| dompurify | 3.5.1 | MPL-2.0 OR Apache-2.0 | Sanitize khi render (phòng thủ thêm) |
| lucide-react | 1.87.0 | ISC | Icon |
| @playwright/test | 1.65.2 | Apache-2.0 | Kiểm thử E2E nhiều browser context |

Ghi chú: `multer` 1.x đã bị đánh dấu deprecated (npm khuyên lên 2.x). Giữ nguyên vì stack đã chốt; nên nâng cấp khi được phép đổi phiên bản.
