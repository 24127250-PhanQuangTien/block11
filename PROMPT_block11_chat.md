# PROMPT CHO AGENT: Chat Room Realtime (Block 11)

Bạn là coding agent. Hãy xây dựng TOÀN BỘ ứng dụng dưới đây trong một phiên làm việc, chạy hết các giai đoạn liên tục, không dừng lại hỏi giữa chừng. Chỉ hỏi người dùng khi bị chặn hoàn toàn (ví dụ thiếu quyền cài đặt). Nếu có chỗ chưa rõ, tự chọn phương án hợp lý nhất, ghi lý do vào `docs/DESIGN.md`.

## 0. Quy tắc làm việc (rất quan trọng)

- Giữ ngữ cảnh gọn: KHÔNG đọc cả repo, KHÔNG in log dài. Khi chạy lệnh, giới hạn output (ví dụ `| tail -n 30`).
- Viết mỗi file một lần cho đầy đủ, tránh sửa vụn vặt nhiều lần. File nhỏ, mỗi file một trách nhiệm.
- Tạo `PROGRESS.md` ở gốc repo, liệt kê các giai đoạn dạng checklist. Đánh dấu xong ngay sau mỗi giai đoạn. Nếu phiên bị ngắt (hết quota, lỗi 429), phiên sau đọc `PROGRESS.md` rồi tiếp tục từ mục chưa xong.
- Sau mỗi giai đoạn, tự kiểm tra nhanh (build hoặc chạy thử lệnh liên quan), tự sửa lỗi rồi đi tiếp ngay.
- Ghi vào `AGENT_LOG.md`: phần nào do agent sinh ra. Để trống mục "Người dùng đã rà soát hoặc chỉnh sửa" cho người dùng điền.
- Dùng JavaScript (ESM) cho cả server và client, không dùng TypeScript, để giảm lỗi biên dịch.

## 1. Mục tiêu và phạm vi

Ứng dụng chat nhiều phòng, tin nhắn cập nhật tức thời qua WebSocket.

Bắt buộc:
- Có sẵn 2 phòng: `Chung` và `Web` (seed vào DB). Mỗi phòng có lịch sử riêng, còn nguyên sau reload trang và sau khi restart server.
- Người dùng nhập display name (nhãn tự nhập, KHÔNG phải danh tính, không dùng cho phân quyền), rồi chọn phòng.
- Tin nhắn mới hiện ngay ở các tab cùng phòng, không lọt sang phòng khác.
- Editor hỗ trợ: đoạn văn, in đậm, in nghiêng, danh sách (bullet và số), liên kết.
- Mỗi tin nhắn tối đa 1 ảnh. Nếu upload ảnh lỗi thì nội dung đang soạn KHÔNG bị mất.
- Nội dung hiển thị an toàn trước mã độc (XSS).

Ngoài phạm vi (KHÔNG làm): đăng nhập, phân quyền, tạo hoặc xóa phòng, trạng thái online, sửa hoặc xóa tin nhắn, nhiều ảnh một tin nhắn.

## 2. Stack (đã chốt, không đổi)

- Server: Node.js 20+, Express 4, `ws` (WebSocket thuần, KHÔNG dùng Socket.IO), Prisma 5, PostgreSQL, `zod`, `sanitize-html`, `multer`, `sharp`, `file-type`, `dotenv`, `cors` (chỉ cho origin của client dev).
- Client: React 18 + Vite, Tiptap (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`), `dompurify` (phòng thủ thêm khi render).
- Kiểm thử: Playwright (nhiều browser context mô phỏng nhiều tab) và một script Node dùng thư viện `ws` để gửi frame tùy ý.
- Hạ tầng: `docker-compose.yml` chạy PostgreSQL 16. Nếu không chạy được Docker, vẫn viết xong toàn bộ code và ghi hướng dẫn kết nối DB vào README.

Cấu trúc thư mục:
```
/server   (src/, prisma/, uploads/)
/client   (src/)
/tests    (e2e.spec.js, hostile.mjs)
/docs     (DESIGN.md)
README.md, PROGRESS.md, AGENT_LOG.md, docker-compose.yml, .env.example
```

## 3. Mô hình dữ liệu (Prisma)

- `Room`: `id` Int autoincrement, `name` String unique, `createdAt`.
- `Image`: `id` String (32 ký tự hex ngẫu nhiên, khó đoán), `storageKey` String, `mimeType`, `width`, `height`, `sizeBytes`, `status` (`unattached` | `attached`), `createdAt`.
- `Message`: `id` Int autoincrement (nguồn chuẩn để sắp thứ tự), `roomId` (FK), `displayName`, `clientMessageId` String **unique**, `contentFormat` String (giá trị `html`), `contentVersion` Int (giá trị 1), `contentHtml` (đã sanitize, là nguồn chuẩn), `contentText` (text thuần sinh lại từ HTML để kiểm tra rỗng và tìm kiếm), `imageId` String? unique (FK), `createdAt`.
- Index: `Message(roomId, id)`.
- Bytes ảnh nằm ở `server/uploads/`, DB chỉ giữ `storageKey`. Message tham chiếu `imageId`, KHÔNG tham chiếu đường dẫn file. URL ảnh do server tạo từ `storageKey` khi trả message.
- Seed 2 phòng `Chung`, `Web` (idempotent).

## 4. Giao ước HTTP

- `GET /api/rooms` → `[{id, name}]`.
- `GET /api/rooms/:roomId/messages?limit=30&beforeId=<id>` → tin cũ hơn `beforeId`, trả theo id tăng dần.
- `GET /api/rooms/:roomId/messages?afterId=<id>&limit=100` → tin mới hơn `afterId` (dùng để bù tin bị bỏ lỡ sau reconnect).
- `POST /api/images` (multipart, field `image`):
  - Giới hạn 5 MB, 1 file.
  - Kiểm tra NỘI DUNG file bằng `file-type` (magic bytes), chỉ nhận jpeg, png, webp, gif. KHÔNG tin tên file, MIME hay đuôi từ client.
  - Dùng `sharp` đọc và re-encode (bỏ metadata, giới hạn cạnh dài tối đa 2000px). Nếu `sharp` không đọc được thì từ chối.
  - Lưu file với tên ngẫu nhiên, tạo bản ghi `Image` trạng thái `unattached`, trả `{imageId, url}`.
- `GET /uploads/:storageKey`: phục vụ ảnh tĩnh, kèm header `X-Content-Type-Options: nosniff`.
- Mã lỗi thống nhất: JSON `{error: {code, message}}`.
- Job dọn dẹp chạy mỗi giờ: xóa file và bản ghi `Image` `unattached` quá 24 giờ.

## 5. Giao ước WebSocket (endpoint `/ws`, frame là JSON `{type, ...}`)

Client gửi:
- `join` `{roomId}`: server tự gỡ connection khỏi phòng cũ rồi thêm vào phòng mới, trả `joined` `{roomId}`.
- `message:send` `{clientMessageId, roomId, content, imageId?}`.

Server gửi:
- `joined` `{roomId}`.
- `message:ack` `{clientMessageId, message}`: chỉ gửi cho người gửi, `message` có `id` do server cấp.
- `message:new` `{message}`: gửi cho MỌI connection KHÁC trong cùng phòng.
- `error` `{clientMessageId?, code, message}`. Mã gồm: `NOT_IN_ROOM`, `INVALID_PAYLOAD`, `EMPTY_CONTENT`, `TOO_LARGE`, `IMAGE_INVALID`, `DB_ERROR`.

Cấu trúc `message` (giống nhau ở HTTP lịch sử, ack và message:new): `{id, roomId, displayName, clientMessageId, contentFormat, contentVersion, contentHtml, imageUrl|null, createdAt}`.

Quy tắc server (bắt buộc đúng):
1. Server giữ `Map<roomId, Set<connection>>` và `roomId` hiện tại trên mỗi connection. Khi connection đóng, xóa khỏi phòng.
2. `message:send` chỉ hợp lệ khi `roomId` trùng phòng connection đã join. Ngược lại trả `NOT_IN_ROOM` và KHÔNG lưu, KHÔNG phát. Chỉ phát trong đúng phòng, KHÔNG broadcast toàn hệ thống.
3. Validate bằng `zod`: `clientMessageId` (chuỗi 8 đến 64 ký tự), `displayName` (1 đến 30 ký tự sau trim, lấy từ lúc `join` hoặc kèm trong frame, server tự kiểm tra), `content` tối đa 10 KB.
4. Sanitize `content` theo allowlist bằng `sanitize-html`: chỉ giữ `p, br, strong, em, ul, ol, li, a`. Thẻ `a` chỉ giữ `href` với scheme `https`, `http`, `mailto`; tự thêm `rel="noopener noreferrer"` và `target="_blank"`. Loại mọi thuộc tính khác (kể cả `on*`, `style`). Chuyển HTML đã sanitize sang text thuần; nếu text rỗng sau trim thì trả `EMPTY_CONTENT` (kiểm tra rỗng trên text, không phải độ dài chuỗi).
5. **Lưu DB thành công rồi MỚI phát.** Nếu DB lỗi: trả `error` `DB_ERROR`, không phát gì.
6. Nếu có `imageId`: trong CÙNG một transaction, kiểm tra ảnh tồn tại và còn `unattached`, tạo message, rồi đặt ảnh `attached`. Ảnh không hợp lệ hoặc đã dùng → `IMAGE_INVALID`, không lưu message.
7. Chống trùng bằng ràng buộc unique `clientMessageId`: khi gặp lỗi unique (Prisma `P2002`), đọc bản ghi cũ và trả lại trong `message:ack`, KHÔNG tạo bản ghi mới và KHÔNG phát lại `message:new`.
8. Heartbeat: ping mỗi 30 giây, connection không phản hồi pong thì `terminate()` và gỡ khỏi phòng.
9. Giới hạn kích thước frame (`maxPayload` 64 KB) và bỏ qua frame không phải JSON hợp lệ (trả `INVALID_PAYLOAD`).

## 6. Client (React + Vite)

Giao diện:
- Màn hình nhập display name (lưu `localStorage`), sau đó là sidebar danh sách phòng + khung chat.
- Khung chat: danh sách tin (render theo id tăng dần, tự cuộn xuống tin mới), composer có Tiptap + toolbar (đậm, nghiêng, bullet, số, link), nút đính kèm ảnh với preview và nút bỏ ảnh, nút Gửi.
- Chỉ báo trạng thái kết nối (đã kết nối, đang kết nối lại) và nút "tải tin cũ hơn" (phân trang theo `beforeId`).

Hành vi:
- Chọn phòng: gửi `join`, chờ `joined`, rồi tải lịch sử qua HTTP. Hợp nhất hai nguồn (HTTP và WebSocket) theo `id`, KHÔNG để trùng.
- Gửi tin: tạo `clientMessageId` (uuid) ở client, hiển thị lạc quan ở trạng thái "đang gửi" và đặt CUỐI danh sách cho tới khi có ack. Chỉ chuyển "đã gửi" khi nhận `message:ack` có `id` do server cấp (khớp bằng `clientMessageId`). Nếu `error` thì hiện "gửi lỗi" kèm nút "Gửi lại" (gửi lại với CÙNG `clientMessageId`).
- Đính kèm ảnh: upload qua `POST /api/images` TRƯỚC khi gửi message, rồi gửi `imageId` trong `message:send`. Upload lỗi thì hiện lỗi và GIỮ NGUYÊN nội dung đang soạn.
- Reconnect tự động với backoff tăng dần (1s, 2s, 4s, tối đa 15s). Sau khi mở lại connection: gửi lại `join`, rồi gọi `GET ...?afterId=<id lớn nhất đang có>` lặp tới khi hết, hợp nhất theo `id`. Khi reconnect không được gắn thêm listener trùng: gỡ listener cũ trong hàm cleanup của `useEffect`.
- Render nội dung: dùng `dangerouslySetInnerHTML` CHỈ với HTML đã qua `DOMPurify` (cùng allowlist với server). Server vẫn là ranh giới tin cậy.
- Draft đang soạn nằm trong state của Tiptap, không mất khi upload ảnh lỗi hoặc mất kết nối.

## 7. Các giai đoạn (thực hiện tuần tự, không dừng)

Đánh dấu từng giai đoạn trong `PROGRESS.md` ngay khi xong.

1. **Khởi tạo**: cấu trúc thư mục, `package.json`, `.env.example` (`DATABASE_URL`, `PORT`, `CLIENT_ORIGIN`), `docker-compose.yml`, schema Prisma, migrate, seed.
2. **Server HTTP**: `/api/rooms`, API lịch sử (`beforeId`, `afterId`), xử lý lỗi thống nhất.
3. **WebSocket**: kết nối, join/leave, validate, sanitize, lưu rồi phát, ack, chống trùng, heartbeat.
4. **Ảnh**: `POST /api/images`, kiểm tra magic bytes, re-encode, gắn ảnh trong transaction, job dọn dẹp, `/uploads`.
5. **Client**: giao diện, editor, gửi tin, trạng thái gửi, đính kèm ảnh, reconnect và bù tin.
6. **Kiểm thử** (mục 8).
7. **Tài liệu** (mục 9).

## 8. Kiểm thử (tự động, chạy được bằng `npm test` ở gốc)

Playwright (mỗi tab là một browser context riêng), các kịch bản:
- Hai tab cùng phòng `Web`: tab A gửi thì tab B thấy ngay, không reload. Tab C ở phòng `Chung` KHÔNG thấy.
- Reload trang: lịch sử vẫn còn. (Ghi trong README cách tự kiểm tra restart server.)
- Gửi payload độc (`<script>`, `<img onerror>`, `<a href="javascript:...">`): hiển thị không chạy mã, DB chỉ chứa HTML đã sanitize.
- Upload file giả (file `.txt` đổi tên `.png`): bị từ chối, nội dung đang soạn còn nguyên.
- Gửi tin kèm ảnh thật: cả hai tab thấy ảnh.
- Mất mạng: dùng `context.setOffline(true)`, tab B gửi thêm tin, bật lại mạng rồi kiểm tra tab A bù đủ tin, không trùng.

Script `tests/hostile.mjs` (thư viện `ws`, không qua giao diện), in kết quả PASS/FAIL:
- Gửi lặp cùng `clientMessageId` 2 lần: chỉ có 1 bản ghi trong DB.
- Gửi vào phòng chưa `join`: nhận `NOT_IN_ROOM`.
- Frame không phải JSON và frame quá lớn: bị từ chối.
- Nội dung rỗng (`<p></p>`) và nội dung quá 10 KB: bị từ chối.
- Dùng lại một `imageId` đã `attached`: nhận `IMAGE_INVALID`.

Sau khi viết xong test, hãy chạy chúng, sửa lỗi thật của ứng dụng (không sửa test cho qua), và ghi kết quả cuối cùng vào `docs/DESIGN.md` mục "Kết quả kiểm thử".

## 9. Tài liệu cần sinh

- `README.md`: cách cài đặt và chạy (DB, migrate, seed, server, client, test) và cách tự kiểm tra restart server.
- `docs/DESIGN.md` (ngắn, đủ ý): kiến trúc và luồng dữ liệu một message (soạn, upload ảnh, gửi, lưu, phát, hiển thị, khôi phục); đặc tả HTTP và WebSocket; quyết định thiết kế kèm lý do (ws thay vì Socket.IO, HTML là nguồn chuẩn, hiển thị lạc quan hay chờ ack, local filesystem cho ảnh); chính sách sanitize và license các thư viện đã dùng; kết quả kiểm thử; **giới hạn còn lại**, nói thẳng, gồm tối thiểu: membership lưu trong bộ nhớ nên chỉ đúng với một server instance; display name không phải danh tính xác thực; `imageId` chỉ khó đoán chứ không có xác thực; mở rộng allowlist sau này không áp lại cho dữ liệu cũ; ảnh mồ côi chỉ được dọn theo chu kỳ.
- `AGENT_LOG.md`: danh sách phần do agent sinh, và mục trống "Người dùng đã rà soát hoặc chỉnh sửa".
- `tech-choice.md`: stack đã dùng, phiên bản và giấy phép của các thư viện chính.

## 10. Tiêu chí hoàn thành

- `docker compose up -d`, `npx prisma migrate dev`, `npm run dev` (server và client) chạy được; mở hai tab thì chat realtime hoạt động đầy đủ theo mục 1.
- `npm test` chạy được và kết quả đã ghi vào tài liệu.
- Mọi mục trong `PROGRESS.md` đã được đánh dấu.
- Kết thúc bằng một tin nhắn ngắn: những gì đã làm, những gì chưa chạy được (nếu có, ví dụ do không có Docker) và lệnh để người dùng tự chạy.
