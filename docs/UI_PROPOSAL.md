# Đề xuất UI: Block 11 chat, giao diện "gallery tối + lime"

Trạng thái: **đã duyệt và đã triển khai** (xem mục "Quyết định đã chốt" cuối tài liệu). (Tài liệu này viết bằng tiếng Việt cho phần mô tả; token, selector giữ nguyên tiếng Anh.)

## 0. Kiểm kê (Phase 0)

### UI hiện có (`App.jsx`, 714 dòng, một file)
| Vùng | Hiện trạng |
|---|---|
| Màn nhập tên | `.login-container` > `.login-card`, input `#display-name`, nút "Vào chat" |
| Sidebar | logo "Room Chat", `.room-btn` (aria-current), footer: avatar, tên, nút đổi tên |
| Header chat | nút mở sidebar (mobile), `.room-title` `#Tên`, `.connection-pill[data-state]` |
| Toast | `.toast-container > .toast.error[role=alert]` (một banner duy nhất, không tự tắt) |
| Danh sách tin | `.messages-container[aria-live=polite]`, `.message-group[data-message-id][data-status]`, avatar, tên, giờ, `.message-bubble`, `.message-html`, `img.message-img` (bọc `<a>` mở tab mới) |
| Trạng thái gửi | `.message-footer-status` "Đang gửi…" / "Đã gửi" / "Gửi lỗi" + nút "Gửi lại" |
| Phân trang | `.btn-load-more` "Tải tin cũ hơn" (khi `hasMore`) |
| Composer | toolbar (đậm, nghiêng, bullet, số, link, ảnh), `.ProseMirror`, `.image-preview-banner`, `.composer-error`, `button.send-btn` |
| Kết nối | pill 3 màu, nghe `online/offline`, backoff 1/2/4/8/15s |

### Spec yêu cầu mà UI chưa làm hoặc làm thiếu
1. Room list: **không có** loading, error + retry (lỗi chỉ ra toast), empty state. Lỗi `/api/rooms` hiện chỉ báo toast, không có nút thử lại.
2. Tin nhắn: chưa gộp theo người gửi/thời gian, chưa phân cách ngày, chưa có skeleton khi tải lịch sử lần đầu, chưa có nút "cuộn xuống tin mới" (đã ghi "Hoãn" trong `PROGRESS_FIX.md`, sẽ làm ở đây).
3. Ảnh: chỉ mở tab mới (cần lightbox), chưa có tỉ lệ khung giữ chỗ (ảnh gây nhảy layout, vì server trả `imageUrl` chứ không trả width/height), chưa có tiến trình upload, chưa có nút thử lại khi upload lỗi, chưa kéo-thả/dán.
4. Composer: chưa có placeholder (đã ghi "Hoãn"), chưa có phản hồi "rỗng" và giới hạn 10 KB, chưa tắt toolbar khi offline, nút Gửi chỉ `disabled` không giải thích.
5. A11y: overlay đóng drawer (Hoãn), skip link, focus ring, trap focus cho drawer/lightbox, `prefers-reduced-motion`.
6. Toast: một slot duy nhất, không tự tắt, các lỗi ghi đè nhau.
7. Header: chưa có tìm phòng, nút theme (light/dark có biến CSS nhưng không có công tắc).
8. Spec **chỉ cho ảnh** (tối đa 1 ảnh/tin). Không làm upload file khác. Không làm "unread/typing/online" vì ngoài phạm vi và cần đổi hợp đồng.

> Quyết định về "unread": WS chỉ `message:new` cho phòng đang `join`, nên không có dữ liệu unread cho phòng khác nếu không đổi contract. **Không làm unread.** "Latest indicator" chỉ giới hạn ở "tin mới bên dưới" trong phòng hiện tại.

## 1. Design tokens

Giữ nguyên bộ token trong yêu cầu, bổ sung: `--on-error`, `--ok`, `--warn`, `--r-xs`, `--space-*`, `--z-*`, `--dur-*`, bản light, `--accent-text` (chữ nhấn, khác với lớp nền lime).

```css
:root,
[data-theme='dark'] {
  color-scheme: dark;

  /* surfaces */
  --bg: #2d3137;
  --bg-2: #212429;
  --surface: #272b31;
  --surface-2: #383d44;
  --line: rgba(255, 255, 255, .04);
  --line-2: rgba(255, 255, 255, .08);
  --field-line: #818790;
  --search-focus: #737b86;
  --search-focus-soft: rgba(115, 123, 134, .14);

  /* text */
  --text: #eef1f6;
  --text-2: #cfd2d7;
  --text-3: #b1b6bf;

  /* accent */
  --accent: #90ff00;         /* fill only, or text on dark */
  --accent-2: #70cc00;
  --accent-ink: #0d1700;     /* text on lime */
  --accent-text: #90ff00;    /* accent used as text/icon colour */
  --accent-soft: rgba(144, 255, 0, .10);
  --accent-line: rgba(144, 255, 0, .40);
  --accent-glow: rgba(144, 255, 0, .28);
  --focus: #b5ff55;
  --blue: #46b6fe;

  /* status */
  --error-text: #ffb4b8;
  --error-line: rgba(255, 180, 184, .55);
  --error-soft: rgba(255, 104, 120, .10);
  --warn-text: #ffc08b;
  --warn-soft: rgba(255, 192, 139, .10);
  --warn-line: rgba(255, 192, 139, .45);

  /* tags (avatar / sender colour pool) */
  --tag-cyan: #70dfe2; --tag-violet: #c9adff; --tag-lime: #b5ed7d;
  --tag-peach: #ffc08b; --tag-pink: #f7a3d5;

  /* glass / overlay / elevation */
  --header-bg: rgba(33, 36, 41, .72);
  --panel-bg: rgba(33, 36, 41, .78);
  --scrim: rgba(0, 0, 0, .6);
  --shadow-1: 0 1px 2px rgba(0, 0, 0, .35);
  --shadow-2: 0 14px 34px -14px rgba(0, 0, 0, .65);

  /* shape, type, layout */
  --r-xs: 5px; --r-s: 8px; --r-m: 12px; --r-l: 16px; --pill: 999px;
  --font-ui: 'Outfit', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-body: 'Open Sans', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --header-h: 64px; --gutter: 24px; --max: 1400px; --sidebar-w: 280px; --chat-max: 880px;

  /* motion */
  --ease: cubic-bezier(.2, .7, .2, 1);
  --dur-1: .15s;  /* hover colour, press */
  --dur-2: .2s;   /* background/colour */
  --dur-3: .3s;   /* transform, underline, drawer */
  --dur-4: .5s;   /* card-in */

  /* spacing (4px rhythm) and z-index scale */
  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-5: 24px; --s-6: 32px;
  --z-sticky: 20; --z-drawer: 40; --z-modal: 60; --z-toast: 80;
}

[data-theme='light'] {
  color-scheme: light;
  --bg: #f3f5f8; --bg-2: #ffffff; --surface: #ffffff; --surface-2: #e6ebf2;
  --line: rgba(27, 39, 57, .12); --line-2: rgba(27, 39, 57, .25);
  --field-line: #7b8799; --search-focus: #657083; --search-focus-soft: rgba(101, 112, 131, .12);
  --text: #1b2739; --text-2: #435166; --text-3: #596477;

  --accent: #90ff00;          /* fill only */
  --accent-2: #7bd900;
  --accent-ink: #0d1700;
  --accent-text: #3e700e;     /* text/icon accent in light mode */
  --accent-soft: rgba(110, 190, 0, .14);
  --accent-line: rgba(62, 112, 14, .45);
  --accent-glow: rgba(110, 190, 0, .30);
  --focus: #2f6a00;
  --blue: #0b6fb3;

  --error-text: #a3262f; --error-line: rgba(163, 38, 47, .45); --error-soft: rgba(220, 53, 69, .08);
  --warn-text: #985008; --warn-soft: rgba(152, 80, 8, .08); --warn-line: rgba(152, 80, 8, .4);

  --tag-cyan: #086e73; --tag-violet: #7542b1; --tag-lime: #3e700e;
  --tag-peach: #985008; --tag-pink: #a22e79;

  --header-bg: rgba(255, 255, 255, .80); --panel-bg: rgba(255, 255, 255, .86);
  --scrim: rgba(20, 28, 40, .55);
  --shadow-1: 0 1px 2px rgba(27, 39, 57, .12);
  --shadow-2: 0 14px 34px -14px rgba(27, 39, 57, .35);
}
```

Chọn theme: `<html data-theme>`; mặc định dark; lần đầu tôn trọng `prefers-color-scheme: light`? **Đề xuất: dark mặc định, không theo hệ điều hành** (đúng yêu cầu "dark default"), lưu `localStorage` key `chat_theme`.

Font: gói npm `@fontsource-variable/outfit` và `@fontsource-variable/open-sans` (tự host, không phụ thuộc mạng Google, tải khi build). **Cần dependency mới, xin duyệt.** Phương án B: `<link>` Google Fonts.

Wordmark: **LUMEN**, hai chữ đầu "LU" màu lime `--accent`, "MEN" màu `--text`, Outfit 800 in hoa, tracking .14em, gradient mờ ở mép dưới bằng `background-clip: text` (mask `linear-gradient(#000 60%, transparent)`). Kèm biểu tượng SVG nhỏ (khối bong bóng thoại cắt góc) tự vẽ, không dùng logo ngoài.

## 2. Layout

Bố cục chung: `grid` hai cột (sidebar | chat), header sticky 64px trải toàn chiều rộng, composer dính đáy, khu tin nhắn là vùng cuộn duy nhất. Chiều cao dùng `100dvh`.

### Desktop >= 1024px
```
+------------------------------------------------------------------------------+
| LUMEN        [ (o) Tìm phòng...                      ]   (• Đã kết nối) (T)(U)|  header 64px, blur
+----------------+-------------------------------------------------------------+
| ▌ Phòng        |  ▌ #Web                               2 tin mới ↓ (nổi)     |
| [Tất cả|Đã vào]|  ---------------------------------------------------------  |
| ┌────────────┐ |   [ Tải tin cũ hơn ]                                        |
| │# Chung     │ |   ── Hôm nay ──                                             |
| └────────────┘ |   (A) An · 10:02                                            |
| ┃# Web (act.)  |       [ bong bóng ... ]                                     |
|                |       [ bong bóng ... ]                                     |
|                |                         Bạn · 10:03 (B)                     |
|                |                   [ bong bóng own, lime-tint ]  Đã gửi      |
| ---------      |  ---------------------------------------------------------  |
| (U) Tên        |  [B][I][•][1.][link][img]                                   |
| Đổi tên        |  [ Soạn tin nhắn...                              ] [ Gửi ▶] |
+----------------+-------------------------------------------------------------+
 sidebar 280px      cột chat: tin nhắn max-width 880px, canh giữa
```
(T) = nút theme, (U) = nút tên hiển thị (mở popover đổi tên).

### Tablet 768-1023px
Sidebar thu thành **rail 72px** (chỉ biểu tượng `#` + chữ cái đầu, tooltip + `aria-label` đầy đủ tên phòng); nhấn nút menu mở rộng thành drawer 280px phủ lên. Ô tìm phòng ở header thu về pill 40px.

### Mobile < 768px
```
+------------------------------+
| LUMEN            (•)  (T)(U) |  header 56px (không phải 64)
| [≡ Phòng: #Web ▾] [🔍 Tìm]   |  hàng 2: nút mở drawer + pill tìm
|------------------------------|
| (chat full width)            |
|  bong bóng 100% - 56px       |
|                              |
|------------------------------|
| [ B I • 1. 🔗 🖼 ]            |
| [ Soạn...            ] (Gửi) |  composer, padding-bottom: env(safe-area-inset-bottom)
+------------------------------+
```
- Drawer phòng: trượt từ trái, rộng `min(86vw, 320px)`, có scrim + blur, nút đóng, đóng bằng Esc/nhấn scrim, trap focus.
- Tìm phòng (<768): pill mở **modal tìm** (scrim, 16px radius, input 48px, 16px chữ) với kết quả là danh sách phòng, chọn là vào phòng.
- Toolbar composer cuộn ngang nếu thiếu chỗ (không tràn trang), nút 44px.
- Không có tab segmented thật sự: spec chỉ có 2 phòng, nên "tabs" dùng cho **bộ lọc "Tất cả / Đang vào"**? Phòng "đang vào" chỉ có một, bộ lọc này vô nghĩa. **Đề xuất bỏ tab**, thay bằng track segmented nhỏ ở sidebar chỉ khi số phòng > 6 (hiện không hiện). Xem mục 7.

Điểm ngắt: 1024 / 768 / 560 (thu gọn hàng 2 header, ảnh 1 cột) / 360 (giảm padding).

## 3. Component và trạng thái

Cấu trúc thư mục mới: `client/src/components/` + `client/src/styles/` (tokens.css, base.css, layout.css, components.css), `styles.css` import tất cả. Logic socket giữ nguyên trong `App.jsx` trước, chỉ tách phần JSX (không đổi hook/ref) để không đụng bản sửa audit.

| Component | default | hover | focus-visible | active | disabled | loading | error |
|---|---|---|---|---|---|---|---|
| `Wordmark` | lime+trắng | - | outline nếu là link | - | - | - | - |
| `IconButton` (40px, tròn; 44px khi `(pointer: coarse)`) | `--text-2`, viền `--line-2` | nền `--surface-2`, chữ `--text` | vòng 2px `--focus` offset 2 | `scale(.96)` | opacity .45 + `cursor: not-allowed` | spinner | - |
| `PillButton` / `Button` primary | lime fill, chữ `--accent-ink`, Outfit 600 | sáng về `--focus` + glow `0 0 0 4px --accent-soft` | vòng `--focus` | `translateY(1px)` | nền `--surface-2`, chữ `--text-3` | spinner thay icon | - |
| `Button` secondary | `--surface` + viền `--line-2` | `--surface-2` | như trên | - | như trên | - | - |
| `SearchPill` | 40px, bo pill, viền `--line-2` | viền sáng nhẹ | viền `--search-focus` + nền `--search-focus-soft` | - | - | - | - |
| `ConnectionPill` | chấm lime + "Đã kết nối", shimmer rất nhẹ ở chấm (tối đa 1 chỗ) | - | - | - | - | "Đang kết nối lại… (lần n, còn X giây)" chấm cam nhấp nháy | "Mất mạng" chấm đỏ + icon `WifiOff` (không chỉ dùng màu) |
| `RoomList` / `RoomCard` | thẻ `--surface`, vòng 1px `--line`, `#` + tên | `translateY(-3px)` + `--shadow-2` (desktop có hover) | vòng focus | - | - | skeleton 4 thẻ | khối lỗi + nút "Thử lại" |
| `RoomCard.active` | vạch lime 3px bên trái, nền `--accent-soft`, `aria-current` | - | - | - | - | - | - |
| `MessageGroup` | gộp cùng người gửi trong 5 phút, avatar chỉ ở tin đầu | hiện giờ chính xác (`title`) | - | - | - | - | xem dưới |
| `MessageBubble` (người khác) | `--surface`, vòng `--line`, bo 12px | - | - | - | - | - | - |
| `MessageBubble` (của mình) | nền `--accent-soft`, viền `--accent-line` | - | - | - | - | - | - |
| `MessageStatus` | "Đang gửi…" (icon quay) / "Đã gửi" (icon check) | - | - | - | - | - | "Gửi lỗi: lý do" + nút "Gửi lại" (giữ tên truy cập `Gửi lại`) |
| `LoadOlder` | pill secondary | như Button | như Button | - | - | spinner + "Đang tải…" | "Không tải được, thử lại" |
| `JumpToLatest` | pill lime nổi góc phải dưới, chỉ khi cuộn lên > 240px; đếm tin mới | glow | vòng focus | - | - | - | - |
| `Composer` | khung `--surface`, viền `--line-2` | - | viền `--focus` + glow | - | mờ, toolbar vô hiệu, placeholder "Đang kết nối…" | - | viền `--error-line` + thông báo dưới khung |
| `ToolbarButton` | 36px (44px mobile), `aria-pressed` | `--surface-2` | vòng focus | `is-active`: nền `--accent-soft`, chữ `--accent-text` | opacity .4 | - | - |
| `AttachmentChip` | thumbnail 56px + tên + dung lượng + nút "Bỏ ảnh" | - | - | - | - | thanh tiến trình + "Đang tải ảnh…" | "Tải ảnh lỗi: …" + "Thử lại" + "Bỏ" |
| `ImageTile` (trong tin) | khung `aspect-ratio` cố định, `--surface-2` placeholder | ảnh `scale(1.04)` .6s | vòng focus | mở lightbox | - | shimmer đến khi `onLoad` | icon `ImageOff` + "Không tải được ảnh" |
| `Lightbox` | scrim + blur 8px, dialog 16px radius, ảnh `object-fit: contain`, nút đóng | - | trap focus, Esc đóng, trả focus về ảnh | - | - | spinner | như ImageTile error |
| `Toast` | xếp chồng, `aria-live=polite` (lỗi nghiêm trọng `role=alert`), tự tắt 5s (lỗi giữ tới khi đóng nếu có hành động) | dừng đếm khi hover/focus | - | - | - | - | `--error-*` |
| `Drawer` | như mục layout | - | trap focus | - | - | - | - |
| `Skeleton` | khối `--surface-2` + shimmer 1.4s | - | - | - | - | - | - |

Ghi chú vận hành:
- "Gộp tin" và "phân cách ngày" tính ở client từ `createdAt`, không đổi contract. Tin đang gửi (id null) vẫn gộp theo `displayName`.
- Kích thước ảnh: server không trả width/height. Giữ chỗ bằng khung **aspect-ratio 4/3 + max-height 320px + `object-fit: cover` cho tới khi load**, sau đó đổi sang tỉ lệ thật qua `naturalWidth/naturalHeight` bằng `onLoad`. Đổi này vẫn có thể gây nhảy nhẹ một lần; để triệt để cần thêm width/height vào message, đó là **đổi contract, tôi sẽ không làm** nếu không được bạn cho phép. Để tránh nhảy khi cuộn xuống đáy, tôi gọi lại scroll-to-bottom nếu người dùng đang ở sát đáy khi ảnh load xong.
- Kéo-thả và dán ảnh: code hiện **chưa** hỗ trợ; thêm được mà không đổi contract (cùng đường `POST /api/images`). Đề xuất làm, qua cùng hàm `handleImageSelect`.

## 4. Ma trận trạng thái

| Vùng | Loading | Empty | Error | Uploading | Disconnected/Reconnecting | Failed-send |
|---|---|---|---|---|---|---|
| **Danh sách phòng** (desktop sidebar / mobile drawer) | 4 skeleton card | "Chưa có phòng nào." (không có nút tạo, ngoài phạm vi) | thẻ lỗi + "Thử lại" (gọi lại `/api/rooms`) | - | vẫn hiển thị danh sách đã tải; không chặn chọn phòng (join sẽ chờ) | - |
| **Danh sách tin** (cả hai kích cỡ) | 6 skeleton bong bóng xen kẽ trái/phải khi phòng chưa tải trang đầu | icon + "Chưa có tin nhắn. Hãy gửi tin đầu tiên." | khối lỗi trong vùng tin + "Thử lại" (gọi lại `syncRoom`) | tin có ảnh đang gửi: ảnh mờ + spinner | dải thông tin trên cùng vùng tin: "Mất kết nối. Đang thử lại (lần 3, 4s)…", tin cũ vẫn đọc được; bù tin `afterId` xong thì dải tự mất, **không cuộn nhảy** (neo scroll nếu người dùng đang đọc phía trên) | từng tin: viền `--error-line`, nhãn "Gửi lỗi", nút "Gửi lại" |
| **Composer** | nút Gửi disabled cho tới khi `joined` | placeholder "Nhập tin nhắn…" | lỗi ngay dưới khung (rỗng, quá 10 KB, link không hợp lệ) | chip có tiến trình, nút Gửi disabled, nội dung đang soạn **không** bị khoá | khung mờ + chú thích "Đang kết nối lại, nội dung của bạn được giữ"; không cho gửi | upload lỗi: chip lỗi + "Thử lại", draft giữ nguyên |
| **Header** | - | - | - | - | pill kết nối đổi trạng thái + icon (không chỉ màu) | - |
| **Toast** | - | - | lỗi `error` frame không có `clientMessageId` | - | không tạo toast mỗi lần retry (tránh spam) | - |
| **Ảnh trong tin** | shimmer khung | - | `ImageOff` + "Không tải được ảnh" | - | - | - |

Mobile khác desktop ở: drawer thay sidebar, dải kết nối nằm dưới header (không chồng lên composer), toolbar cuộn ngang, "Gửi lại" là nút 44px, modal tìm phòng toàn màn hình.

## 5. Accessibility

**Contrast (đo bằng WCAG relative luminance, tính ngày 2026-12-04):**

| Cặp | Tỉ lệ | Kết luận |
|---|---|---|
| `--text` #eef1f6 trên `--bg` #2d3137 | 11.55 | AA, AAA |
| `--text-2` trên `--bg` | 8.63 | AA, AAA |
| `--text-3` trên `--bg` | 6.42 | AA |
| `--text-3` trên `--bg-2` #212429 | 7.64 | AA, AAA |
| `--text-3` trên `--surface-2` #383d44 (tab/hover) | 5.37 | AA |
| `--accent` #90ff00 trên `--bg` | 10.27 | AA (dùng được làm chữ trên nền tối) |
| `--accent` trên `--bg-2` | 12.22 | AA, AAA |
| `--accent-ink` #0d1700 trên lime | 14.47 | AA, AAA (nút chính) |
| `--error-text` trên `--bg` / `--bg-2` | 7.77 / 9.25 | AA |
| `--blue` (link) trên `--bg` | 5.84 | AA |
| `--field-line` #818790 trên `--surface` (viền ô nhập, non-text) | 3.93 | đạt 3:1 |
| Light: `--text` trên `--bg` | 13.77 | AAA |
| Light: `--text-3` trên trắng / `--bg` | 5.98 / 5.47 | AA |
| Light: `--text-2` trên `--surface-2` | 6.72 | AA |
| Light: `--accent-text` #3e700e trên trắng / `--bg` | 5.95 / 5.45 | AA |
| Light: `--focus` #2f6a00 trên trắng | 6.60 | AA, vòng focus đủ 3:1 |
| Light: `--error-text` #a3262f trên trắng | 7.30 | AA |
| Light: viền ô nhập #7b8799 trên trắng | 3.64 | đạt 3:1 |
| Light: lime #90ff00 **làm nền** trên trắng | 1.27 | **không đạt** cho ranh giới; nút chính ở light mode thêm viền 1px `--accent-text` (hoặc đổ bóng) để thấy được ranh giới nút |

Hệ quả: ở light mode lime **không** dùng làm chữ hay icon, chỉ dùng làm nền nút với chữ `--accent-ink`.

**Focus và bàn phím**
- Mọi điều khiển có `:focus-visible` rõ: dark `outline: 2px solid var(--focus)` offset 2px; light cùng quy tắc với `--focus` đậm. Không bao giờ `outline: none` mà không thay thế.
- Skip link "Bỏ qua tới khung chat" ở đầu trang.
- Thứ tự Tab: skip link, logo, tìm phòng, kết nối, theme, tên, danh sách phòng, "Tải tin cũ hơn", tin (nút Gửi lại/ảnh), toolbar, trình soạn, Gửi.
- Drawer, modal tìm, lightbox: trap focus, Esc đóng, trả focus về nút gọi; nền ngoài modal đặt `inert`. Sticky header/composer không che phần tử đang focus: `scroll-padding-top/bottom` đúng chiều cao các thanh.
- Phím tắt: giữ Enter gửi, Shift+Enter xuống dòng (như hiện tại); trong danh sách, Enter thêm mục.
- Hover không phải đường duy nhất: `(hover: none)` luôn hiện hành động (Gửi lại, xem ảnh).

**Thông báo**
- `.messages-container` giữ `aria-live="polite"`; nhưng cả danh sách live sẽ đọc lại nhiều lần khi tải lịch sử. Giải pháp: danh sách dùng `role="log"` + `aria-relevant="additions"`; **tắt** announce khi đang nạp lịch sử/skeleton (`aria-busy="true"`).
- Toast: vùng `aria-live=polite` cố định; lỗi gửi dùng `role="alert"`. Toast không cướp focus.
- Pill kết nối: `role="status"`; thông báo "đã kết nối lại" chỉ một lần.
- Icon trang trí cạnh chữ: `aria-hidden="true"`; icon-only có `aria-label` (giữ nguyên các nhãn hiện tại).
- Không dùng màu làm tín hiệu duy nhất: lỗi có icon + chữ, trạng thái kết nối có icon + chữ.

**Chuyển động**
- `@media (prefers-reduced-motion: reduce)`: tắt `card-in`, `translateY` khi hover, scale ảnh, shimmer, nhấp nháy chấm, drawer chuyển tức thì; giữ đổi màu tức thì.
- Duration lấy từ token (`--dur-*`), thoát nhanh hơn vào (~65%).

**Cảm ứng**: mục tiêu >= 44px khi `(pointer: coarse)` hoặc < 768px; khoảng cách >= 8px; input >= 16px (không zoom iOS); `touch-action: manipulation`; `dvh` + `env(safe-area-inset-*)`.

## 6. Rủi ro

**Selector test sẽ giữ nguyên (giữ tên class/thuộc tính):** `.room-btn`, `.room-title` (nội dung `#Tên`), `.connection-pill[data-state]`, `button.send-btn`, `.ProseMirror`, `.message-group[data-message-id][data-status]`, `.message-footer-status` (nội dung chính xác `Đã gửi`, chứa `Gửi lỗi`), `.message-html`, `img.message-img`, `.composer-error` (chứa `Tải ảnh lỗi`), `.image-preview-banner` (phải **biến mất khỏi DOM** khi upload lỗi, `toHaveCount(0)`), role button tên `Gửi lại`, `#display-name`.

**Dễ vỡ nếu tôi làm cẩu thả:**
1. Gộp tin theo người gửi: `.message-group` phải vẫn là **một phần tử cho mỗi tin** (test tìm theo `hasText`). Tôi sẽ gộp bằng class (`.is-continuation`) chứ không gộp DOM.
2. Chip upload lỗi "Thử lại" phải không giữ `.image-preview-banner` khi lỗi. Dùng class khác (`.attachment-chip`) cho trạng thái lỗi, còn `.image-preview-banner` chỉ khi đã upload thành công.
3. Ảnh bọc `<a>` mở tab mới hiện tại; chuyển thành nút mở lightbox. Test chỉ kiểm `img.message-img` nên ổn; nếu có test nhấn `<a>` tôi sẽ cập nhật và nói rõ.
4. Nút Gửi hiện `disabled` khi chưa `joined`; test dựa vào `toBeEnabled()` làm tín hiệu "đã join". **Giữ nguyên ngữ nghĩa này.**
5. Tách file làm đổi `useCallback`/ref dễ gây listener trùng khi reconnect (lỗi đã sửa ở audit). **Không đụng effect WebSocket**; chỉ tách JSX.
6. `data-theme` mới trên `<html>`, `index.html` hiện có class Tailwind (`bg-gray-100`...) không có tác dụng, sẽ bỏ.

**Chạm contract:** không có. Hai thứ cần tôi tránh và đã né: (a) kích thước ảnh trong message (cần width/height từ server), (b) unread theo phòng (cần WS gửi cho cả phòng chưa join). Cả hai xin hỏi nếu bạn muốn.

**Khác:** dependency mới `@fontsource-variable/outfit`, `@fontsource-variable/open-sans` (cần bạn duyệt). `client/dist` được commit nên build sẽ tạo diff lớn.

## 7. Chỗ tôi cố tình khác tham chiếu hoặc khác gợi ý skill

| Chỗ khác | Lý do |
|---|---|
| Bỏ "tab segmented" và "category strip" | Chỉ có 2 phòng; thêm tab/strip sẽ là trang trí thừa. Giữ **ngôn ngữ thị giác** (track `--bg-2`, thanh lime 3px) cho thanh chọn phòng trên tablet/mobile và cho bộ lọc nếu số phòng tăng. |
| Không có "hot shimmer" cho nhãn | Chỉ một điểm shimmer: chấm "Đã kết nối" (tắt khi reduced-motion). |
| Dark mặc định, không theo `prefers-color-scheme` | Yêu cầu của bạn; light vẫn có công tắc. |
| Wordmark LUMEN + biểu tượng riêng | Không sao chép logo/tên của site tham chiếu. |
| Hover nâng thẻ `-3px` chỉ áp cho **thẻ phòng và ảnh**, **không** áp cho bong bóng tin | Bong bóng nhảy khi rê chuột trong luồng đọc sẽ gây khó chịu; skill cũng khuyên chuyển động phải có ý nghĩa. |
| Hiệu ứng vào `card-in` chỉ cho **tin mới đến** (không cho cả trang lịch sử) | 30 tin x 40ms stagger quá chậm, và gây giật khi bù tin sau reconnect. Lịch sử hiện ngay. |
| Skill gợi ý bộ icon Phosphor | Bạn đã chốt `lucide-react`; dùng lucide. |
| Skill gợi ý nhiều mục "App UI" (safe area, haptic) | Áp dụng một phần cho web mobile (safe-area-inset, 44px), bỏ haptic. |
| Cảm giác nền: không dùng ảnh nền wallpaper | Chat không phải gallery; chỉ giữ bề mặt phẳng + vòng 1px + glass ở header. |

## 8. Kế hoạch triển khai (sau khi duyệt)
1. Token + base + font; công tắc theme; header + wordmark + pill kết nối.
2. Sidebar/drawer/modal tìm phòng, skeleton + lỗi + empty.
3. Danh sách tin: gộp, phân cách ngày, jump-to-latest, trạng thái.
4. Composer, chip ảnh có tiến trình/thử lại, kéo-thả/dán, lightbox.
5. Toast stack, a11y, reduced-motion.
6. Kiểm tra 360/375/768/1024/1280/1440, `npm run build`, `npm test`, `hostile.mjs`, `two-clients.mjs`, cập nhật tài liệu.

## Câu hỏi cần bạn trả lời khi duyệt
1. Font: gói npm `@fontsource-variable/*` (khuyến nghị) hay `<link>` Google Fonts?
2. Tên wordmark **LUMEN** có ổn không, hay bạn có tên khác?
3. Bỏ tab segmented/category strip như mục 7?
4. Có cho phép thêm kéo-thả và dán ảnh (không đổi contract)?
5. Có chấp nhận ảnh giữ chỗ theo tỉ lệ ước lượng (4/3) thay vì đổi contract để lấy kích thước thật?

## Quyết định đã chốt (2026-12-04)
1. Font: gói npm `@fontsource-variable/outfit` và `@fontsource-variable/open-sans`. Phát hiện thêm khi triển khai: Outfit **không** có glyph tiếng Việt xếp dấu (U+1EA0–1EF1), nên stack font fallback sang Open Sans (có subset Vietnamese) để chữ Việt không rơi về font hệ thống.
2. Tên wordmark: **LUMEN**.
3. Bỏ tab segmented / category strip.
4. Thêm kéo-thả và dán ảnh; phải hoạt động với tiếng Việt (NFC, IME, tìm không dấu, `vi-VN`).
5. Khung ảnh giữ chỗ 4:3 rồi chuyển sang tỉ lệ thật khi ảnh tải xong; không đổi contract.

Khác với đề xuất ban đầu: composer vẫn cho gõ khi mất kết nối (draft được giữ, chỉ khoá nút Gửi), thay vì làm mờ và khoá cả khung soạn.
