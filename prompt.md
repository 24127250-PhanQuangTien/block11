# PROMPT SỬA LỖI + LÀM LẠI GIAO DIỆN: Chat Room Realtime (Block 11)

Bạn là coding agent. Ứng dụng chat đã có code (Express + `ws` + Prisma/PostgreSQL ở `/server`, React + Vite + Tiptap ở `/client`) nhưng đang có 3 vấn đề. Hãy xử lý TOÀN BỘ trong một phiên, chạy liên tục các giai đoạn, không dừng hỏi giữa chừng. Chỉ hỏi người dùng khi bị chặn hoàn toàn.

## 0. Ba vấn đề cần xử lý

1. **Hai user khác nhau trong CÙNG một phòng không thấy tin nhắn của nhau** (không realtime).
2. **Refresh trang hoặc đổi qua lại giữa hai phòng thì tin nhắn biến mất** (lịch sử không hiện, hoặc không được lưu).
3. **Giao diện quá sơ sài**: gần như HTML thô, nút và ô nhập không có style. Cần làm lại thành giao diện chat hiện đại, đẹp, dùng được trên cả máy tính và điện thoại.

Người dùng KHÔNG biết nguyên nhân gốc. Bạn phải tự tìm ra bằng bằng chứng (log, test, truy vấn DB), KHÔNG đoán mò rồi sửa bừa.

## 1. Quy tắc làm việc

- Giữ ngữ cảnh gọn: không đọc cả repo, chỉ đọc file liên quan; giới hạn output lệnh (`| tail -n 30`).
- Tạo `PROGRESS_FIX.md` dạng checklist các giai đoạn bên dưới, đánh dấu xong ngay sau mỗi giai đoạn. Nếu phiên bị ngắt, phiên sau đọc file này và làm tiếp từ mục chưa xong.
- Sau mỗi giai đoạn tự kiểm tra, tự sửa, rồi đi tiếp.
- Mọi thay đổi vẫn phải tuân thủ ràng buộc gốc: lưu DB thành công rồi mới phát; chỉ phát trong đúng phòng; chống trùng bằng `clientMessageId` unique; sanitize ở server; ảnh qua HTTP rồi message tham chiếu `imageId`. KHÔNG đổi giao ước HTTP và WebSocket trừ khi chính nó là nguyên nhân lỗi. Nếu đổi, ghi lại lý do trong `docs/DESIGN.md`.
- Ghi vào `AGENT_LOG.md` những gì bạn đã sửa hoặc sinh ra.

## 2. Giai đoạn A: Tái hiện và chẩn đoán (KHÔNG sửa code ứng dụng vội)

Làm lần lượt, ghi kết quả từng bước vào `PROGRESS_FIX.md`:

1. Khởi động DB, server, client. Bật log gỡ lỗi ở server (chỉ khi `DEBUG=1`): ghi lại mỗi lần có kết nối WS, `join` (kèm `roomId` và kiểu dữ liệu của nó), `message:send`, số connection trong phòng khi phát, và kết quả lưu DB.
2. Kiểm tra HTTP bằng `curl`: `GET /api/rooms` và `GET /api/rooms/1/messages`. Xác nhận **hình dạng response** (mảng hay object bọc), và đối chiếu với đúng cái client đang đọc.
3. Kiểm tra DB trực tiếp (script Prisma hoặc `psql`): có bản ghi trong bảng `Message` sau khi gửi tin không, `roomId` có đúng không.
4. **Viết test tái hiện TRƯỚC khi sửa**, phải thấy nó FAIL:
   - `tests/two-clients.mjs` (dùng thư viện `ws`): client A và B cùng `join` phòng 1, A gửi một tin, B phải nhận `message:new` trong vòng 2 giây, và tin đó phải có trong `GET /api/rooms/1/messages`.
   - Một test Playwright: hai browser context cùng vào phòng `Web`, A gửi, B thấy không cần reload; sau đó reload B, tin vẫn còn; đổi sang phòng `Chung` rồi quay lại `Web`, tin vẫn còn.
5. Từ kết quả, xác định nguyên nhân gốc. Hãy kiểm tra cụ thể các nghi vấn thường gặp sau (đây là gợi ý để điều tra, KHÔNG phải kết luận):

   **Server**
   - `roomId` kiểu chuỗi hay số: nếu `Map<roomId, Set>` được khoá bằng giá trị từ JSON (có thể là `"1"`) trong khi nơi khác dùng số `1`, thì phòng không khớp và broadcast không tới ai. Chuẩn hoá `roomId` thành số ở MỘT chỗ (zod `coerce`) rồi dùng nhất quán.
   - Truy vấn Prisma `where: { roomId }` bị truyền chuỗi (lỗi hoặc trả rỗng).
   - Broadcast chỉ gửi cho người gửi, hoặc lặp qua sai tập connection, hoặc bỏ qua connection có `readyState !== OPEN` nhưng tập đã bị gỡ nhầm.
   - Connection bị gỡ khỏi phòng quá sớm, hoặc `join` ghi đè sai.
   - Lưu DB lỗi nhưng bị nuốt (catch rỗng) nên tưởng đã gửi.
   - Server khởi tạo nhiều lần (nhiều `WebSocketServer`, hoặc nhiều `Map`) khiến mỗi connection nằm ở một Map khác nhau.
   - API lịch sử trả sai thứ tự, thiếu `include` để lấy `imageUrl`, hoặc `limit` làm cắt mất tin.

   **Client**
   - WebSocket trỏ sai địa chỉ (hard-code `localhost:cổng` khác, hoặc thiếu proxy `/ws` trong `vite.config.js`), hoặc chưa chờ `open` đã gửi `join`.
   - React StrictMode ở môi trường dev chạy effect hai lần, tạo hai socket, gỡ listener sai, gây mất `message:new` hoặc nhân đôi.
   - Closure cũ (stale closure): handler `onmessage` giữ `currentRoomId` cũ nên bỏ qua tin vì "không đúng phòng". Hãy giữ phòng hiện tại trong `useRef` và cập nhật state bằng dạng hàm.
   - So sánh `message.roomId !== currentRoomId` giữa số và chuỗi.
   - Khi đổi phòng hoặc mount lại thì `setMessages([])` nhưng KHÔNG gọi lại API lịch sử (hoặc gọi trước khi `joined`, hoặc dùng sai `roomId`, hoặc client đọc sai field của response).
   - Thiếu proxy `/api` và `/uploads` trong Vite khiến fetch trả HTML thay vì JSON.

6. Ghi nguyên nhân gốc đã xác nhận (kèm bằng chứng: log hoặc test fail) vào `PROGRESS_FIX.md`.

## 3. Giai đoạn B: Sửa lỗi

Sửa đúng nguyên nhân gốc đã xác nhận. Yêu cầu tối thiểu cho kết quả cuối (đúng bất kể nguyên nhân là gì):

- **Chuẩn hoá kiểu dữ liệu:** `roomId` là số ở mọi nơi (server parse một lần; client chuyển về số ngay khi nhận).
- **Client quản lý state theo phòng:** lưu `messagesByRoom` (hoặc tương đương); khi đổi phòng luôn gửi `join`, chờ `joined`, rồi tải lịch sử bằng HTTP và hợp nhất theo `id`, không bao giờ để danh sách trống chỉ vì đổi phòng hoặc refresh.
- **Một socket duy nhất cho một phiên:** tạo và quản lý ngoài vòng render (service hoặc hook với `useRef`), cleanup đúng trong `useEffect` để StrictMode không tạo socket thừa. URL WebSocket dựng từ `location` (`ws:` hoặc `wss:` + `location.host` + `/ws`), không hard-code cổng. Cấu hình proxy `/api`, `/uploads`, `/ws` (với `ws: true`) trong `vite.config.js`.
- **Handler tin nhắn không bị closure cũ:** đọc phòng hiện tại từ ref, cập nhật state bằng hàm.
- **Server:** không nuốt lỗi; mọi lỗi lưu DB phải trả `error` `DB_ERROR` cho client và hiện thông báo ở UI.
- **Hợp nhất tin theo `id`**, và theo `clientMessageId` cho tin đang chờ ack, để không bị trùng khi vừa có ack vừa có lịch sử.
- Giữ nguyên chức năng: ảnh đính kèm, reconnect, bù tin bằng `afterId`, trạng thái đang gửi, đã gửi, gửi lỗi.

Sau khi sửa, chạy lại hai test tái hiện ở giai đoạn A: PHẢI chuyển sang PASS. Chạy lại toàn bộ test cũ (`npm test`, `tests/hostile.mjs`) và sửa mọi thứ bị hỏng do thay đổi.

## 4. Giai đoạn C: Làm lại giao diện

Dùng CSS thuần (một file `client/src/styles.css` hoặc CSS modules), KHÔNG thêm framework CSS nặng. Được thêm `lucide-react` cho icon. Phải có style thật sự, không để mặc định của trình duyệt.

**Thiết kế chung**
- Phong cách hiện đại, gọn, giống Slack hoặc Discord. Dùng CSS variables cho màu, bo góc, khoảng cách, bóng; hỗ trợ sáng và tối theo `prefers-color-scheme`. Font hệ thống hoặc Inter (nếu dùng web font thì có fallback).
- Có trạng thái hover, focus (viền rõ cho bàn phím), active, disabled cho mọi nút và ô nhập. Có transition nhẹ.

**Màn hình nhập tên**
- Thẻ căn giữa, tiêu đề, ô nhập tên có nhãn, nút "Vào chat" nổi bật, thông báo lỗi khi tên rỗng hoặc quá 30 ký tự.

**Màn hình chat (bố cục hai cột)**
- Sidebar trái: tên ứng dụng, danh sách phòng (phòng đang chọn được tô nổi), chip tên người dùng ở dưới cùng kèm nút đổi tên.
- Header phòng: tên phòng và chỉ báo kết nối (đã kết nối, đang kết nối lại) dạng pill có màu.
- Khung tin nhắn: có avatar tròn là chữ cái đầu của tên, màu sinh ổn định từ tên; tin của mình canh phải với màu nhấn, tin người khác canh trái; gộp các tin liên tiếp cùng người trong 5 phút (chỉ hiện avatar và tên ở tin đầu); thời gian dạng giờ:phút; vạch phân cách theo ngày ("Hôm nay", "Hôm qua", ngày cụ thể). Trạng thái "đang gửi", "đã gửi", "gửi lỗi" có icon nhỏ, "gửi lỗi" kèm nút "Gửi lại".
- Tự cuộn xuống tin mới CHỈ khi người dùng đang ở gần đáy; nếu đang đọc tin cũ thì hiện nút nổi "Tin nhắn mới ↓".
- Nút "Tải tin cũ hơn" ở đầu danh sách, có trạng thái đang tải. Có skeleton hoặc spinner khi tải lịch sử, và empty state thân thiện khi phòng chưa có tin ("Chưa có tin nhắn nào, hãy gửi lời chào!").
- Ảnh trong tin nhắn: bo góc, giới hạn kích thước (ví dụ tối đa 320px), bấm vào để xem lớn trong lightbox đơn giản (đóng bằng nút hoặc phím Esc).
- Nội dung rich text trong tin nhắn (đoạn văn, danh sách, link, đậm, nghiêng) có style đẹp, link có màu và gạch chân khi hover.

**Composer (khung soạn tin)**
- Thẻ có viền bo góc, nằm cố định cuối khung chat. Thanh công cụ dạng nút icon (đậm, nghiêng, bullet, số, link, đính kèm ảnh) có tooltip (`title`) và trạng thái bật/tắt khi đang áp dụng định dạng.
- Vùng soạn Tiptap có style riêng cho `.ProseMirror` (chiều cao tối thiểu, giãn tới mức tối đa rồi cuộn, placeholder "Nhập tin nhắn…", bỏ outline mặc định thay bằng viền focus đẹp).
- Preview ảnh đính kèm dạng thumbnail kèm nút bỏ ảnh; lỗi upload hiện ngay dưới composer bằng thông báo, và nội dung đang soạn được giữ nguyên.
- Nút Gửi nổi bật, bị vô hiệu khi nội dung rỗng; `Enter` để gửi, `Shift+Enter` để xuống dòng.

**Thông báo và tiện ích**
- Toast hoặc banner cho lỗi server (`DB_ERROR`, `IMAGE_INVALID`, mất kết nối), tự biến mất sau vài giây.

**Responsive và truy cập**
- Dưới 768px: sidebar thành ngăn kéo (nút menu ở header), khung chat chiếm toàn màn hình, composer vừa khít, không tràn ngang.
- Danh sách tin có `aria-live="polite"`; mọi nút icon có `aria-label`; tương phản màu đạt mức đọc rõ.

Dù thiết kế thế nào, KHÔNG làm thay đổi bảo mật: nội dung tin nhắn vẫn phải qua DOMPurify trước khi `dangerouslySetInnerHTML`.

## 5. Giai đoạn D: Kiểm thử cuối và tài liệu

- Chạy lại toàn bộ test (`npm test`, `tests/two-clients.mjs`, `tests/hostile.mjs`): tất cả PASS. Nếu test cũ cần cập nhật vì selector UI đổi, hãy cập nhật hợp lý (không xoá test để cho qua).
- Dùng Playwright chụp ảnh màn hình (`tests/screenshots/`) của: màn nhập tên, phòng có tin nhắn, composer đang có ảnh, bản mobile. Dùng ảnh này để tự đánh giá giao diện có còn "sơ sài" không, nếu còn thì cải thiện thêm.
- Cập nhật `docs/DESIGN.md`: thêm mục "Lỗi đã sửa" (triệu chứng, nguyên nhân gốc, cách sửa, cách đã xác minh) và cập nhật kết quả kiểm thử.
- Cập nhật `README.md` nếu cách chạy đổi (ví dụ proxy Vite).
- Cập nhật `AGENT_LOG.md`.

## 6. Tiêu chí hoàn thành

- Hai tab (hai user khác tên) cùng phòng thấy tin của nhau ngay lập tức, không reload.
- Refresh trang và đổi qua lại hai phòng nhiều lần: tin nhắn của từng phòng luôn hiện đúng, không mất, không trùng.
- Giao diện đúng mô tả mục 4, dùng tốt trên màn hình hẹp.
- Mọi test PASS, `PROGRESS_FIX.md` đã tick đủ.
- Kết thúc bằng một tin nhắn ngắn: nguyên nhân gốc của từng lỗi, những gì đã đổi, và lệnh để người dùng tự chạy lại.