# UI/UX redesign: "Block 11" realtime chat, gallery-style dark theme

Paste everything below the line into Claude Code.
Suggested session setup: **Opus 5.5, high effort** for Phase 1 (read, audit, propose). After the proposal is approved, you may `/model` down to **Sonnet 5.5, high effort** for the implementation. Switch back to Opus at the end for the review pass.

---

## Role and goal

You are redesigning the UI of a multi-room realtime chat app (HCMUS Web course, "Block 11"). My teammate wants the app to carry the visual language of https://4kwallpapers.com/, a dark, neon-lime-accented photo gallery site. Adapt its *visual language* (colors, type, surfaces, motion, spacing) to a chat app. Do **not** copy its layout, logo, copy, wallpaper content or branding. The product is chat, not a gallery. The app needs its own wordmark and name treatment.

The skill `ui-ux-pro-max` is available. Use it. **The constraints below always override any skill suggestion** (framework, library, font-delivery or stack recommendations included).

## Hard constraints

- Plain JavaScript ESM, no TypeScript. React 18 + Vite + Tiptap in `client/`; Express + raw `ws` + Prisma/PostgreSQL in `server/`. npm workspaces.
- Styling is **plain CSS in `client/src/styles.css`** (you may split it into a few imported CSS files under `client/src/` if that is cleaner). **No Tailwind, no CSS-in-JS, no UI component libraries** (no MUI, shadcn, Radix, Chakra, etc.).
- Icons: `lucide-react` only. No Font Awesome.
- Fonts: Outfit (UI/headings) and Open Sans (body). Add them via an npm font package or a Google Fonts `<link>`; ask me if you need a new dependency. Keep a `system-ui` fallback stack.
- **HTTP and WebSocket contracts stay unchanged.** Do not change message shapes, endpoints, event names, `formatMessageResponse`, sanitizer rules, or the server. If a UI feature seems to need a contract change, stop and ask.
- Keep the existing client pure helpers in `client/src/chat.js` working. Keep DOMPurify rendering of `contentHtml` via `dangerouslySetInnerHTML`.
- Keep `roomId` numeric end-to-end.
- UI strings stay Vietnamese if they already are (match the current app); docs are Vietnamese. Code, comments and identifiers stay English.
- Existing Playwright tests (`tests/e2e.spec.js` etc.) hit the real UI. Preserve accessible names, roles and selectors they use, or update the tests in the same change and say so.
- An audit and bug-fix pass is running or was just done. Do not undo its fixes. If `PROGRESS_FIX.md` lists open items in the area you touch, finish them rather than working around them.

## Phase 0: Read first (no code yet)

1. `PROMPT_block11_chat.md` (the authoritative spec): every UI-visible feature, state, error code, and test scenario.
2. `PROGRESS_FIX.md` (current checklist) and `AGENT_LOG.md` (what earlier agents changed and why).
3. `CLAUDE.md`, `docs/DESIGN.md`, `client/src/App.jsx`, `client/src/chat.js`, `client/src/styles.css`, `client/src/main.jsx`.
4. Reference screenshots of the target style are in `docs/ui-reference/` (`4kwallpapers-desktop.jpg`, `4kwallpapers-mobile.jpg`). Look at them. If you have a browser tool and can open the site yourself, do so to confirm the details below.

Then write a short inventory: every screen/region/component the app has today and every UI feature the spec requires (room list, join/display name, message list, history paging, reconnect catch-up, optimistic/pending/failed messages with "Gửi lại", toasts, Tiptap composer with formatting and links, image attach + preview + upload, any file sending the spec asks for, etc.). Flag anything the spec requires that the UI does not yet do.

## Phase 1: Proposal (STOP and wait for my approval)

Invoke `ui-ux-pro-max` and produce, in a single reply (and also saved as `docs/UI_PROPOSAL.md`):

1. **Design tokens** as CSS custom properties (dark and light), adapted from the reference below. Show the full `:root` block.
2. **Layout plan** for desktop (>=1024px), tablet (768-1023px) and mobile (<768px): wireframes in ASCII or a simple table, region by region.
3. **Component list** with states (default, hover, focus-visible, active, disabled, loading, error).
4. **State matrix**: loading, empty, error, uploading, disconnected/reconnecting, failed-send, for each relevant region, on desktop and mobile.
5. **Accessibility notes**: contrast numbers for text and accent on each surface, focus rings, keyboard flow, `aria-live` for new messages and toasts, `prefers-reduced-motion`.
6. **Risks**: test selectors that will change, anything touching the contracts.
7. Where you deliberately deviate from the reference or from a `ui-ux-pro-max` suggestion, say why.

**Do not write implementation code until I reply "approved".**

## Phase 2: Implementation (after approval)

Cover every UI feature in the spec, at minimum:

- **Header**: wordmark (own design, lime accent on first syllable or mark), connection status indicator (connected / reconnecting / offline), optional room search/filter, theme toggle (dark default, light supported), display-name control.
- **Room list**: sidebar on desktop, drawer or full-screen list on mobile. Active room marker, unread/latest indicator if feasible without contract changes, loading skeletons, empty state, error state with retry.
- **Message list**: grouped by sender and time, own vs other styling, pending / sent / failed states with "Gửi lại", history paging (`beforeId`) with a clear "load older" affordance, jump-to-latest button when scrolled up, reconnect catch-up (`afterId`) without visual jumps, rich content from `contentHtml` (lists, links, emphasis) styled consistently, safe link styling.
- **Tiptap composer**: toolbar (bold, italic, lists, link) using lucide icons, focus ring, placeholder, disabled state when offline/not joined, Enter-to-send behavior as currently implemented, character/empty validation feedback, auto-grow with max height.
- **Image/file sending**: attach button, drag-and-drop and paste if the current code supports it (add only if it does not change contracts), preview chip/thumbnail with remove button before sending, upload progress and uploading state, error state (type/size rejected, upload failed) with retry, image rendering inside messages with a lightbox or enlarge-on-click, lazy loading, fixed aspect-ratio placeholders so the list does not jump. For non-image files, follow whatever the spec says; if the spec only allows images, do not invent file uploads.
- **Global states**: initial loading, no rooms, no messages, network error, WS disconnected banner with auto-retry status (backoff already exists in `chat.js`), toasts for WS `error` frames.
- **Responsive**: verify at 360, 375, 768, 1024, 1280 and 1440 px. No horizontal scroll. Touch targets >= 44px on mobile. Composer must stay usable with the mobile keyboard (use `dvh`, not `vh`).
- Accessibility: semantic landmarks, `aria-label`s, visible `:focus-visible`, `aria-live="polite"` on the message log, `prefers-reduced-motion` disables card-in and hover transforms.

Work in small commits-worthy steps (do not commit unless I ask). Keep components in separate files under `client/src/components/` if `App.jsx` is getting large; that is a refactor, not a contract change.

## Phase 3: Verify and document

1. `cd client && npm run build` must pass (output goes to `client/dist`, which is committed).
2. With PostgreSQL up, migrated and seeded, and servers running, run `npm test` from the repo root, plus `node tests/hostile.mjs` and `node tests/two-clients.mjs`. Report real output. If something fails, say so and fix or explain; do not claim success.
3. Manually check the spec test scenarios in a browser at desktop and mobile widths, including: two clients in the same room, a client in another room, XSS payload rendering, image send, reconnect, failed send + resend, light theme.
4. Update `PROGRESS_FIX.md` (tick completed items, add a UI phase), append to `AGENT_LOG.md` (what, why, files, test results), update `README.md` and `docs/DESIGN.md` (in Vietnamese) with the new design tokens, component structure and how to switch themes.
5. Final report: what changed, what was verified and how, what remains, anything you could not verify.

---

## Reference: observed style of 4kwallpapers.com (values read from the live site's CSS, 2026-12-04)

### Design tokens (dark, default)

```css
:root {
  color-scheme: dark;
  --bg: #2d3137;          /* page background */
  --bg-2: #212429;        /* header, dialogs, nav track (darker) */
  --surface: #272b31;     /* search field, card base, inputs */
  --surface-2: #383d44;   /* selected tab, hover surfaces */
  --line: rgba(255,255,255,.04);   /* hairline borders / card ring */
  --line-2: rgba(255,255,255,.08); /* inputs, icon buttons, dialogs */
  --field-line: #818790;
  --search-focus: #737b86;
  --text: #eef1f6;
  --text-2: #cfd2d7;
  --text-3: #b1b6bf;      /* inactive nav, captions */
  --accent: #90ff00;      /* signature neon lime */
  --accent-2: #70cc00;
  --accent-ink: #0d1700;  /* text on lime */
  --accent-soft: rgba(144,255,0,.10);
  --accent-line: rgba(144,255,0,.40);
  --accent-glow: rgba(144,255,0,.28);
  --focus: #b5ff55;
  --blue: #46b6fe;
  --error-text: #ffb4b8;
  --error-line: rgba(255,180,184,.55);
  --error-soft: rgba(255,104,120,.10);
  /* tag colors used for small colored labels */
  --tag-cyan: #70dfe2; --tag-violet: #c9adff; --tag-lime: #b5ed7d;
  --tag-peach: #ffc08b; --tag-pink: #f7a3d5;
  --header-bg: rgba(33,36,41,.72);   /* + backdrop blur */
  --panel-bg: rgba(33,36,41,.78);
  --scrim: rgba(0,0,0,.6);
  --shadow-1: 0 1px 2px rgba(0,0,0,.35);
  --shadow-2: 0 14px 34px -14px rgba(0,0,0,.65);
  --r-s: 8px; --r-m: 12px; --r-l: 16px; --pill: 999px;
  --ease: cubic-bezier(.2,.7,.2,1);
  --font-ui: 'Outfit', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-body: 'Open Sans', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --header-h: 64px; --gutter: 24px; --max: 1400px;
}
```

### Light theme (exists on the site; mirror it)

`--bg #f3f5f8`, `--bg-2 #ffffff`, `--surface #ffffff`, `--surface-2 #e6ebf2`, `--line rgba(27,39,57,.12)`, `--line-2 rgba(27,39,57,.25)`, `--field-line #7b8799`, `--search-focus #657083`, `--text #1b2739`, `--text-2 #435166`, `--text-3 #596477`; tag colors darken for contrast (cyan `#086e73`, violet `#7542b1`, lime `#3e700e`, peach `#985008`, pink `#a22e79`). The neon lime does not have enough contrast as text on white: in light mode use a darker lime/green for accent *text* and keep `#90ff00` only as a fill with `--accent-ink` text. Check contrast yourself.

### Typography

- Headings and all UI labels (nav, tabs, buttons, category links): **Outfit**. h1/h2 24px / 30px line-height, weight 600, letter-spacing -0.24px, bottom margin 16px.
- Body and captions: **Open Sans** 14px / 1.5, weight 400, antialiased.
- Tabs: Outfit 15px, weight 600 when selected. Category links: Outfit 14px, 400.
- Logo wordmark: bold uppercase, wide display type, first segment in lime (`#90ff00`), remainder in off-white with a subtle fade/shine at the bottom edge. Make your own wordmark in this spirit, not the same text.

### Header (sticky, 64px)

- Background `--header-bg` over `--bg-2`, backdrop blur, 1px bottom border `--line`.
- Left: wordmark. Center: **pill search**, 40px high, max 520px, `--surface` background, 1px `--line-2` border, `border-radius: 999px`, 4px left padding, input padding `0 6px 0 14px`, 14px text, placeholder in `--text-3`, search icon button inside on the right. Focus: border becomes `--search-focus`, background gets a faint `--search-focus-soft`.
- Right: pill button "Categories" with a menu icon, then two **40x40 circular icon buttons** (display settings, theme toggle) with 1px `--line-2` border, icon color `--text-2`; hover raises background to `--surface-2` and text to `--text`.
- Mobile (<768px): the search collapses to a pill button ("Search") that opens a modal search window: full-screen scrim `--scrim` + 8px blur, dialog max-width 640px, padding 20px, radius 16px, background `--bg-2`, border `--line-2`, `--shadow-2`, input 48px high, 16px font (avoids iOS zoom).

### Primary navigation (segmented tabs)

- Track: background `--bg-2`, radius 12px, padding 4px, centered, with a **3px-wide lime vertical bar** marking the active group start.
- Items: 44px high, padding `0 22px`, radius 8px, gap 10px between icon and label, text `--text-3`. Selected item: background `--surface-2`, text `--text`, weight 600, no shadow. Transition `background .2s, color .2s, box-shadow .2s`. A thin lime underline (`::after`) fades in on hover/selected.
- Mobile: labels collapse to icons only, except the selected item which keeps icon + label.

### Secondary strip (category links)

- Horizontally scrolling text links, centered when they fit (`justify-content: safe center`), scrollbar hidden, a chevron button on the right to scroll.
- Links: Outfit 14px, `--text-3`, min-height 40px, padding `6px 4px`, radius 5px; **1px vertical separators** (10px tall, 12px side margins, `--text-3` at 22% opacity) between items.
- Hover: text to `--text`, and a **1px lime underline animates in from the left** (`right: 100% -> 0`, 0.3s `--ease`). Focus-visible: 2px outline `--text-3`, offset -2px.
- One "hot" item uses a **shimmering gradient text** (pink/orange/violet, 2.4s linear loop) and a small glowing bolt icon. Use the same idea for one "live" or "new" indicator at most, and disable it under reduced motion.

### Section headings

h2 with a short **lime vertical bar (about 3-4px wide, heading-height) to the left**, 24px Outfit 600. Use this for sidebar and panel titles, e.g. the active room name.

### Cards (wallpaper tiles, map to message bubbles, image attachments, room cards)

- Container: `border-radius: 12px`, `overflow: hidden`, background `--surface`, **1px ring via `box-shadow: 0 0 0 1px var(--line)`**, no real border.
- Hover/focus-within: `transform: translateY(-3px)` and `box-shadow: var(--shadow-2)`, transition `.3s var(--ease)`. Image inside scales to 1.04 over 0.6s `--ease`.
- Entrance animation `card-in` 0.5s `--ease` with 40ms stagger per item (cap the delay after the 8th).
- Caption below the image: 14px, `--text-2`, comma-separated tags where some are colored with the `--tag-*` colors. Hover reveals overlay action buttons (download, etc.) as small pills with 1px `rgba(255,255,255,.16)` border and a lime icon.
- Grid: wrapper max-width 1400px, gutter 24px, 3 columns at about 1014px wide, gap about 22px rows / 12-18px columns, 1 column on phones.

### Buttons and fields

- Pill and circle shapes dominate (999px / 50%). Rectangular controls use 8-12px radius.
- Primary action: lime `--accent` fill, `--accent-ink` text, Outfit 600, hover brightens toward `--focus`/glow `0 0 0 4px var(--accent-soft)` or `--accent-glow`. Secondary: transparent or `--surface`, 1px `--line-2`, hover `--surface-2`.
- Focus ring: `--focus` (#b5ff55) or a 2px `--text-3` outline on dark surfaces. Never remove focus indication.
- Error: `--error-text` on `--error-soft` with `--error-line` border.
- Transitions are short (0.2s color/background, 0.3s transform/underline) and use `--ease`.

### Responsive breakpoints used by the site

`max-width: 1535 / 1339 / 1023 / 899 / 767 / 559 / 479 / 400 / 359` px, and `min-width: 1100` px. `(hover: none)` variants show actions always instead of on hover. Respect `prefers-reduced-motion`.

### Mobile look (375px)

Compact header (wordmark left, two circular icon buttons right), second row with search pill + "Categories" pill, then icon-only tab track, then the strip, then single-column full-width cards with 12px radius and 18px row gap.

## Mapping to chat (starting suggestion; refine in the proposal)

| Site element | Chat equivalent |
|---|---|
| Sticky blurred header, pill search | App header with wordmark, room search/filter, connection status pill, theme toggle |
| Segmented tabs (Recent/Popular/...) | Room switcher on mobile, or filter tabs (All / Joined) above the room list |
| Category text strip | Optional quick-room strip on mobile |
| Lime-bar h2 | Active room title and panel headings |
| Wallpaper card | Room card in the list; message bubble (surface + 1px ring, lime-tinted `--accent-soft` + `--accent-line` for own messages); image attachment tile with hover zoom and lightbox |
| Search modal | Mobile room search; image lightbox reuses the scrim + blur + 16px radius dialog |
| Neon lime on near-black | Send button, active room marker, unread dot, focus accents, typing/connected indicator |
| Shimmer "hot" label | At most one subtle "live/connected" shimmer; off under reduced motion |

Things not to copy: the site's logo text, its category names, wallpaper imagery, its download/resolution UI, ad or footer sections.
