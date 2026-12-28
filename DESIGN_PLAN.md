# HCI Messenger — Design Plan

**Status:** Draft for review · **Date:** 2026-12-24

**Stack:** React + Vite + TypeScript (web) · Node.js + WebSocket (server) · PostgreSQL 16+ (proposed)

HCI Messenger is a text-first web messenger built around one loop: **open → find a conversation → send a message → know what happened**. The public site earns trust, sign-in asks for the minimum, and the chat workspace makes the common path fast while revealing power features only when they are needed.

---

## 1. Product intent

### Goals

- Make the first message fast and obvious on a 390 px phone and a 1440 px desktop.
- Feel instant without lying: paint the user's intent immediately, but show delivery and read states only when the server confirms them.
- Make conversation recoverable: offline, refresh, reconnect, timeout, and server restart must never silently lose a message.
- Be accessible and calm by default: keyboard-complete, screen-reader-complete, 44 px minimum targets, restrained motion, tuned light and dark themes.
- Ship only product claims the implementation can prove.

### Scope and phases

**Phase 1 (Core MVP):** landing page, email/password sign-in with a one-time-code fallback, one-to-one conversations, text and emoji messages, unread counts, optimistic send (`queued` / `sending` / `sent` / `failed`), offline outbox, reconnect catch-up, appearance settings (System / Light / Dark), responsive layout, and baseline accessibility.

**Phase 2 (Reliability and fluency):** delivered/read receipts with privacy controls, presence, typing indicators, drafts, conversation search and quick switcher, Help & shortcuts, settings (notifications, privacy), manual accessibility audit, load and chaos testing.

**Deferred (Phase 3+):** attachments, voice notes, group conversations, replies/reactions/edit/delete, passkeys and QR sign-in, background Web Push notifications, multi-language UI, horizontal scaling. Each has a reserved place in the layout and protocol so it can be added without redesigning the core loop.

**Not claimed:** end-to-end encryption, "unlimited" media or history, or security equivalent to Telegram. We implement TLS in transit, sensible access control, and data minimization; stronger privacy claims require a separate design and review.

### Product pillars

Telegram's landing page lists nine "Why Telegram?" cards: Simple, Private, Synced, Fast, Powerful, Open, Secure, Social, and Expressive. We keep four that directly shape this product and can be tested.

| Pillar | User promise | How the product proves it |
|---|---|---|
| Simple | One obvious next action on every screen. | Shallow navigation, one primary CTA per view, at most four composer controls, progressive disclosure for everything else. |
| Fast | Sending feels immediate. | Optimistic bubble painted before the network responds; optimistic paint ≤ 50 ms; server acknowledgment p95 ≤ 400 ms. |
| Synced | The same conversation is in the same order on every device. | Server-assigned sequence numbers, idempotent resend, reconnect catch-up, drafts per conversation. |
| Private | The product is careful with attention and data. | No message content in logs or analytics, read-receipt controls, no third-party ad trackers, plain-language privacy copy. |

---

## 2. What REA observed on telegram.org

### 2.1 Evidence provenance

All observations below come from **REA `capture_browser_scenario`** runs on 2026-12-24 using `rea-agents@6.8.0` (Playwright provider, Chromium 159.0.8154.6, headless, `en-US`, UTC, reduced-motion preference). Desktop viewport was 1440×900; mobile was 390×844. All six captures completed and their owned browsers terminated cleanly.

The configured REA MCP server was **not exposed in this session**. `rea doctor --client opencode` reported that the registration was invalid because `REA_MCP_OUTPUT_SCHEMA_PROFILE=compact` is not an accepted value (accepted values: `full` or `off`). The same REA operation was therefore run through REA's CLI fallback. No configuration was changed. To use REA MCP tools in later sessions, correct or remove that value in `~/.config/opencode/opencode.json` and restart OpenCode. Evidence IDs below are from the actual REA runs; this plan does not claim MCP tool use.

| Capture | URL / context | Evidence ID | What it establishes |
|---|---|---|---|
| Landing, light | `https://telegram.org/`, 1440×900 | `ev_4e9dab9f263f9421a73543f12138295b1aea8e8e16270081f8cda456c5132a88` | Shallow top navigation, centered brand hero, right-rail recent news, platform-labeled download links, 50 px top bar, icon-only theme button at top right. |
| Landing, mobile | `https://telegram.org/`, 390×844 | `ev_badfa2b0b64ff5cdf88e276435a5165485d6dccf8d9d7a4c42fa7efb96d21a43` | Two-row header (language and theme utilities above nav), API/Safety/Follow hidden, Recent News placed before the logo/hero, first download CTA near the bottom of the viewport. |
| Landing, dark | `https://telegram.org/`, clicked `Toggle light/dark theme` | `ev_c64b00162e80bb508887cbcf1dd298d3f8f2915c65bb09cfb8a019c5e3cc98cc` | Toggle action completed; `data-theme="dark"`; deep-navy palette with stable layout and blue accent. Persistence was not tested. |
| Apps directory | `https://telegram.org/apps`, 1440×900 | `ev_04d5e08f55d1b6ef21073968d2370f69d822b7763a90a0e5a4c9f4a3f5ded609` | One-column directory grouped as Mobile, Desktop, Web, TDLib, Unofficial; icon + plain-language label per link; generous whitespace. |
| Telegram Web entry | `https://telegram.org/dl/web` → `https://web.telegram.org/k/`, 1440×900 | `ev_d1b704c97953a19967fb75ac45e0fdf5121949c439ea37ee1e69c8111b7685a1` | Centered auth card on full-bleed illustrated background; QR panel showed a spinner at capture time; numbered 1–3 steps; single fallback "Log in by phone number"; sparse accessibility tree. |
| Phone sign-in fallback | `https://telegram.org/dl/web` → `https://web.telegram.org/a/`, clicked `Log in by phone number` | `ev_3fbf22bab21daa01e9aecfd39206c5e5b17e27223d3a12fc76e483f438114ead` | One-task phone screen with country, phone, "Keep me signed in"; QR and Passkey alternatives exposed as secondary buttons; no primary submit button visible in the incomplete-number state. |

**Limits of this evidence.** These are single-moment snapshots of public pages in headless Chromium, not a full usability or WCAG audit. Accessibility-tree output is not equivalent to a screen-reader test. No account was created, no message was sent, and no network bodies or timings were captured. The two Telegram Web captures landed on different entry screens (`/k/` and `/a/`), so their details illustrate a pattern rather than a deterministic flow. The QR spinner still being visible after three seconds does not prove it was stuck. The telegram.org landing has motion-capable markup in its DOM; we requested reduced motion and did not verify actual playback.

### 2.2 Findings that shape the design

| Area | Observation on telegram.org | HCI reading and our decision |
|---|---|---|
| Navigation | Six shallow top-level links; active Home link underlined; utilities grouped right. | Recognition over recall and consistency. Mirror the shallow, predictable order in our app shell; landing header gets at most four items plus one primary CTA. Active state uses underline plus `aria-current="page"`, never color alone. |
| Task priority | Desktop hero leads with a large brand mark; desktop download links start at the bottom edge of the 1440×900 viewport. On mobile, Recent News precedes the logo and the first download CTA sits near the bottom. | Aesthetic polish can delay the primary task. Our landing puts a headline, value sentence, and 48 px primary CTA above the fold at 390×844; product proof and release notes follow. Updates never precede the action. |
| Choice architecture | Apps are grouped by user mental model (Mobile, Desktop, Web) with an icon and plain label per choice. | Match with the real world. Use outcome labels ("Start a chat", "Send", "Retry", "Delivered") and group settings by user goals, not protocol concepts. |
| Theme | Dark mode is a tuned navy palette, not a color inversion; the toggle is an icon-only control in the top-right with a 44×44 canvas and 50 px hit height. | Visibility and target acquisition. Theme belongs in Settings → Appearance as 56 px rows plus a System/Light/Dark choice; if a quick toggle remains in a header, it is 44×44, named, and has a visible tooltip. |
| Auth focus | Telegram Web gives one task per screen: QR card with three numbered steps, then a separate phone screen. | Progressive disclosure and recognition over recall. Our sign-in shows one method at a time, numbered/clear instructions, and a full-size button for the alternative method. |
| Auth status | The QR panel showed a spinner at capture time with no explicit loading text in the accessibility snapshot. The phone screen showed no visible submit action while the number was incomplete. | Visibility of system status and error prevention. Loading states always pair a spinner with text and offer recovery after a timeout. The primary submit button stays in a fixed place; when unavailable, it explains what is missing. |
| Semantics | The landing accessibility tree exposed a logo link with no accessible name, a blank level-3 heading, and a large inline SVG wordmark. The phone screen's checkbox name included an unexpected private-use glyph. | Accessibility is not guaranteed by visual polish. Make the logo link name "HCI Messenger home", forbid blank headings, hide decorative SVGs, and test accessible names in CI. |

**Borrow, adapt, reject.**

- **Borrow:** shallow navigation, restrained accent color on neutral surfaces, platform/goal-labeled choices, a single-task auth card, numbered auth instructions, and a genuinely tuned dark palette.
- **Adapt:** keep the primary task above the fold, turn low-emphasis fallback links into 44–48 px buttons, and make theme easy to find outside a tiny glyph.
- **Reject:** brand-first mobile ordering, multiple hidden or missing primary actions, autoplay media, icon-only controls without names, and marketing claims that outrun the implementation.

---

## 3. HCI principles in practice

### 3.1 Fitts's Law: make intent physically easy

Fitts's Law says target-acquisition time increases with distance and decreases with target width. In practice: keep frequent controls large, near where the pointer, thumb, or focus already is, and in a stable position.

**Rules**

- Primary controls are 48×48 px; every other control, tab, menu row, and standalone button is at least 44×44 px. Inline links in prose are the only exception and get at least a 24×24 px effective target through line-height and spacing.
- The Send button never moves, never changes size, and never swaps places with another action. Its enabled/disabled appearance changes in place.
- Group related controls with 8–12 px gaps; separate destructive actions from Send by at least 16 px and a menu/dialog boundary.
- Keep mobile frequent actions in the bottom thumb zone. On desktop, anchor navigation to the left edge and the composer to the bottom of the thread so targets are reachable without hunting.
- Compose with the native `<button>` and `<a>` elements so keyboard focus, Enter/Space activation, and browser zoom all work.

| Target | Minimum size | Placement | Why |
|---|---|---|---|
| Send | 48×48 px | Right end of composer, 8 px from the text field; fixed on desktop and mobile | Most frequent action; large and predictable. |
| Emoji (and Attach in Phase 3) | 44×44 px | Left side of composer, 8 px gaps | Secondary actions stay close but do not rival Send; Attach is added only when it ships. |
| Conversation row | Full width × 72 px | Whole row clickable; avatar 44 px inside | A full-row target is much easier than a name-only link; 72 px keeps preview and time legible. |
| Rail navigation | 80 px wide × 64 px high | Left edge of desktop shell; icon plus visible label | Edge-anchored items are fast to acquire and remain recognizable without hover. |
| New chat | 56×56 px FAB | Bottom-right of mobile/tablet conversation list, 16 px inset plus safe area; 44 px header button on desktop | High-frequency creation action in the thumb zone. |
| Back (mobile) | 44×44 px | Top-left of thread header, pinned to edge | Predictable escape route; supports platform back gesture as an alternative. |
| Alternate auth method | 44–48 px tall, full-width button | Directly below the primary form action | Matches the observed one-method-at-a-time pattern without a tiny link target. |
| Appearance / theme | 56 px setting rows; optional 44×44 header toggle | Settings → Appearance; header toggle only if user testing proves it is needed | Discoverable, labeled, and easy to hit. |
| Destructive action | 48 px menu row | Inside overflow/context menu; never adjacent to Send | Error prevention through spatial separation. |

### 3.2 Nielsen's ten heuristics: concrete commitments

| Heuristic | Commitments | Primary surfaces |
|---|---|---|
| Visibility of system status | Show a connection banner only when degraded for more than 1.5 s; label every message state; show typing, unread counts, upload progress, and pending auth; delay loaders until 300 ms, then pair spinner with text; announce connection and send failures through a live region. Never invent another person's receipt. | Thread, composer, auth, global banner |
| Match between system and the real world | Use "Chats", "Message", "Delivered", "Read", "Not sent"; use local time formats; explain limits in plain language; never expose event names, sequence numbers, or error codes in primary copy. | All |
| User control and freedom | Esc closes the topmost overlay; back preserves list scroll and filters; drafts and per-chat scroll position are restored; failed messages offer Retry, Copy, and Delete; uploads can be canceled; signing out with queued messages asks before discarding them. | Thread, dialogs, settings |
| Consistency and standards | One icon family and stroke weight; outgoing messages right, incoming left; Enter sends on desktop, Shift+Enter inserts a newline, mobile Enter inserts a newline; identical navigation order at every breakpoint; visible 2 px focus ring everywhere. | All |
| Error prevention | Validate on blur, not on every keystroke; use generic auth failure copy; keep Send visible and explain why it is unavailable; show a character counter with 200 characters remaining; confirm destructive actions; enforce one DM per user pair; ignore Enter during IME composition. | Auth, composer, new chat, dialogs |
| Recognition rather than recall | Always show avatar, name, last-message preview, and timestamp in rows; quick switcher begins with recent conversations; delivery details spell out status in words; shortcut hints appear in menus; reply/edit context stays visible above the composer. | List, composer, overlays |
| Flexibility and efficiency of use | Ctrl/Cmd+K quick switcher; `/` focuses conversation search; `?` opens Help & shortcuts; textarea auto-grows up to eight lines; conversation list is fully keyboard-navigable; accelerators are optional, never required. | List, composer |
| Aesthetic and minimalist design | One primary action per view; at most four composer controls; no autoplay video, animated stickers, or decorative motion; whitespace and one accent carry hierarchy; announcements and release notes sit below the core task. | Landing, auth, shell |
| Help users recognize, diagnose, and recover from errors | Plain-language inline error plus a next action; preserve typed text; failed bubbles stay in context with a 44 px Retry button; offline copy explains queuing; error boundary offers Reload and a copyable correlation ID. | Forms, thread, error boundary |
| Help and documentation | Empty states teach the next step; "Help & shortcuts" opens a concise cheat sheet; contextual hints are dismissible; the sign-in code screen explains expiry and resend. | Empty states, menus, auth |

### 3.3 Progressive disclosure: essential first, power on demand

**Rule:** everything needed to complete the primary task is visible; secondary tools are one action away; settings, metadata, and power features appear on request. Errors, connection state, and the primary submit action are never hidden.

| Layer | Messaging workspace | Auth and onboarding |
|---|---|---|
| Always visible | Conversation list, selected thread, composer, Send, connection state when degraded | Primary method's fields, primary submit button, one alternate-method button, error region |
| One action away | Search (Phase 2), New chat, Emoji picker, message actions; Attach when it ships | Switch method (email code ↔ password), Create account, Forgot password |
| Contextual | Message actions on hover/focus/long-press or swipe; delivery details; upload preview (Phase 3); Help & shortcuts | Inline validation, caps-lock hint, code expiry and resend |
| Settings / drawers | Appearance, notifications, privacy/read receipts, account, sign out | Passkey or QR options in a later phase, in the same alternate-method slot |

**Sign-in flow**

1. `/login` presents one card: email, password, and a 48 px "Sign in" button. Below it are a 44 px "Email me a sign-in code" button and a 44 px "Create account" link row.
2. Choosing the code method replaces the password field and primary button in place, preserves the email, and exposes a "Back to password" button. The URL reflects the method (`?method=code`) so browser Back and deep links work.
3. After requesting a code, show "Check your email" with a one-time-code field, a resend timer (30 s), and "Use a different email". Copy avoids confirming whether an account exists.
4. Passkeys and QR device sign-in join the same alternate-method slot later; the primary card does not grow extra fields.

**Composer disclosure**

- Resting state in Phase 1: **Emoji · message field · Send** — three controls, no formatting ribbon, no always-visible emoji grid. Phase 3 adds Attach as the single fourth control; never show a disabled or placeholder button before then.
- Emoji opens a labeled popover with search and recents; selecting inserts at the caret, keeps focus in the composer, and is lazily loaded so the landing and initial chat bundles stay within budget.
- Attach (Phase 3) opens an anchored menu or bottom sheet with labeled 48 px rows (Photo, File; Voice note in a later phase). Maximum five items, ordered by expected frequency.
- Selecting a file opens a preview card above the composer with an upload state, Remove, and explicit Send. Nothing is sent merely by choosing a file.
- Hover-only actions always have a focus, long-press, context-menu, or keyboard equivalent. Touch users never depend on hover.
- Do not nest disclosure beyond two levels: primary surface → menu/sheet → confirmation dialog only when required.

### 3.4 Optimistic UI: instant confidence without false claims

Nielsen's response-time limits are a useful contract: **0.1 s** feels instant, **1.0 s** keeps the user's flow, and **10 s** is where attention breaks. Optimistic UI protects the 0.1 s band. Anything claiming what another person received or read waits for server truth.

**Optimistic state machine**

```text
draft ──submit──▶ queued ──socket open──▶ sending ──ack──▶ sent ──▶ delivered ──▶ read
                    ▲                        │
                    │ socket closed          ├─ 10 s timeout or rejection ─▶ failed
                    └────────────────────────┘                                 │
                                                              Retry (same clientMessageId)
                                                                    └──────────▶ sending
```

| UI status | Visual and accessible label | Meaning | Source of truth |
|---|---|---|---|
| Queued | Clock icon; label "Waiting for connection" | Saved locally, not yet sent | Client outbox in IndexedDB |
| Sending | Clock icon; label "Sending…" | Sent over WebSocket, awaiting acknowledgment | Client attempt |
| Sent | Single check; label "Sent" | Server persisted the message with a sequence number | Server `message.ack` |
| Delivered (Phase 2) | Double check; label "Delivered" | Recipient client has synced through this sequence number | Server `receipt.update` |
| Read (Phase 2) | Filled double check; label "Read" | Recipient has read through this sequence number | Server `receipt.update` |
| Failed | Alert icon; label "Not sent" + Retry button | Rejected, or no acknowledgment within 10 s | Client timeout or server `message.rejected` |

Queued, Sending, Sent, and Failed ship in Phase 1. Delivered and Read follow in Phase 2; the UI must never anticipate them before then. Icons are never the only signal: each has an accessible name, and the delivery-details sheet spells out status, time, and privacy state in words. Only the latest outgoing message in a cluster shows a tick by default; a failed message always shows its failed row.

**Send lifecycle**

1. **Submit:** reject empty or whitespace-only text; create `clientMessageId = crypto.randomUUID()`; append a pending bubble immediately; clear the composer; keep focus in the composer; pin the thread to the bottom. Target: pending bubble visible within 50 ms of Enter/tap.
2. **Offline or socket closed:** write the outbox entry to IndexedDB with status `queued`; show a subtle clock/queued label; add a one-line composer notice, "You're offline. Messages will send when you reconnect."
3. **Socket open:** mark `sending` and send `message.send` with `{ conversationId, clientMessageId, text }`.
4. **Acknowledgment:** replace the pending bubble with the canonical message from `message.ack`, keyed by `clientMessageId`. Preserve reading position: if the user is within 80 px of the bottom, stay pinned; otherwise do not scroll and show a "New messages" pill.
5. **Failure:** on a non-retryable server rejection, or on no acknowledgment while the socket stays open for 10 s, mark `failed`; keep the bubble and text in place; show **Retry**, **Copy**, and **Delete**; announce the failure politely. **A late acknowledgment for the same `clientMessageId` always replaces the failed state with Sent.**
6. **Reconnect:** re-send queued and in-flight outbox entries with the same `clientMessageId`; request sync from the last known sequence number per conversation; apply missed events in sequence order; clear duplicates. Retry is idempotent: the server returns the original acknowledgment instead of creating a second message.

**What may and may not be optimistic**

| Action | Immediate UI | Confirmation | Failure handling |
|---|---|---|---|
| Own text message | Append pending bubble, clear composer, stay pinned | `message.ack` with server id and `seq` | Failed bubble with Retry / Copy / Delete; late ack wins. |
| Mark conversation read | Clear local unread count and advance local read pointer | Server persists `last_read_seq` and emits `receipt.update` | Retry quietly on reconnect; other people only see confirmed read state. |
| Appearance preference | Apply theme immediately | localStorage preference | Fall back to system theme; no error dialog needed. |
| Peer delivered / read ticks | Nothing | `receipt.update` from server | Never shown if confirmation is absent. |
| Peer presence / typing | None; show only after a server event arrives | Ephemeral server event with expiry | Auto-expire after 5 s; no error state. |
| Edit / delete / upload (later) | Pending overlay or progress on the affected item | Server acknowledgment | Roll back with an explicit message and Restore/Retry action. |

**Ordering and deduplication rules**

- Confirmed messages render in ascending server `seq` order, never local timestamp order. Pending messages stay in local submission order at the tail until acknowledged.
- `clientMessageId` is unique per sender at the database level. The server serializes sends per conversation so rapid sends keep submission order and receive monotonically increasing `seq` values.
- `seq` is strictly monotonic, but clients must not assume it is contiguous and must never derive unread counts from `maxSeq - lastReadSeq`. After reconnect, sync from `lastSeq` and deduplicate by server `id` and `clientMessageId`.
- The read pointer advances monotonically. A stale acknowledgment never moves status or unread counts backward.

**React and WebSocket notes**

- Keep a normalized `chatStore` (Zustand or equivalent) with separate `messagesByConversation` and `outbox` maps. Pending entries never live in the canonical message map; a memoized selector merges confirmed messages plus pending tail for rendering.
- Do not rely on React `useOptimistic` as the only mechanism: it is tied to transitions and does not survive reload or offline gaps. IndexedDB (`idb`) is the durable source for outbox entries and drafts; the socket client is a singleton outside React.
- Session credentials stay in `HttpOnly` cookies, never in `localStorage`, IndexedDB, or URLs. On sign-out, clear local message/draft data after warning about queued messages.
- A single live region announces "Message sent", "Message not sent. Retry available", and connection changes. Do not re-announce an entire list on each tick.
- Use `performance.mark` around submit and pending paint, and server histograms around receive-to-ack, to verify the budgets without logging message content.

---

## 4. Experience blueprint

### 4.1 Routes and responsive layout

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Landing page; header CTA becomes "Open app" when signed in. |
| `/login`, `/signup` | Public; redirect to `/app` when signed in | Sign-in with `?method=password` or `?method=code`; account creation. Validate `next` as an internal path only. |
| `/app`, `/app/c/:conversationId` | Protected | Chat shell; conversation id in the URL for deep links, reload, and back behavior. |
| `/settings/:section?` | Protected | Appearance, notifications, privacy, account; modal on desktop, full-height sheet on mobile. |
| `*` | Public | Plain 404 with a link home. |

| Breakpoint | Layout | Behavior |
|---|---|---|
| `< 768 px` (compact) | One pane | Conversation list or thread, never both. Composer fixed to bottom with safe-area padding. New-chat FAB 56 px. List header has the account/navigation button and title; thread header has Back and the conversation identity. |
| `768–1023 px` (medium) | Two panes | Conversation list (300 px) + thread or empty placeholder. The rail's destinations move into an account/navigation button in the list header; touch-sized controls. |
| `≥ 1024 px` (expanded) | Three panes | 80 px rail + 320 px conversation list + fluid thread. Rail items show icon and label, with an account button at the bottom. Message column and composer cap at 880 px and center in the thread. |
| `> 1440 px` | Expanded, centered | Extra width becomes margin; bubbles never stretch wider than readable measure. |

Selecting a conversation on compact pushes a route and moves focus to the thread heading; Back returns to the list and restores focus to the selected row. Route-level code splitting keeps the landing/auth bundle separate from the chat shell.

### 4.2 Landing page

**Goal:** get a returning user into the app or a new user into account creation without first scrolling past brand decoration.

- **Header (64 px):** named logo link; at most three links (`Product`, `Safety`, `Help`); right side `Sign in` (44 px) and `Open HCI Messenger` (44 px primary). On compact screens keep logo + primary CTA, with secondary links in the footer.
- **Hero (above the fold at 390×844 and 1440×900):** one `<h1>` ("Messages that keep up with you."), two lines of supporting copy, 48 px primary CTA (`Open HCI Messenger` or `Create account`), secondary `Sign in` button, and a small trust line. No autoplay media.
- **Proof:** a static, optimized product preview (a compressed image or a non-interactive HTML/CSS mock that imports no chat runtime code) with descriptive alt text and explicit dimensions. An optional demo is click-to-play, muted, captioned, and respects reduced motion.
- **Pillars:** three compact sections (Fast, Synced, Private by design) mapped to the product pillars above, while Simple is expressed in the interface rather than a landing card; each section gives a concrete explanation rather than a slogan.
- **Trust:** a short, honest statement of what is encrypted in transit, what is not end-to-end encrypted, what is stored, and which controls users have. Link to Privacy and Help.
- **Close:** repeat one primary CTA, then a four-column footer with Product, Safety, Help, and Legal. Release notes are linked from the footer, not placed above the hero.

**Landing acceptance criteria:** primary CTA fully visible without scrolling at 390×844 and 1440×900; landing JavaScript budget ≤ 80 KB gzipped and chat code is not loaded; accessibility tree has one `<h1>`, a named logo link, no blank headings, and visible focus styles; no motion plays under `prefers-reduced-motion: reduce`.

### 4.3 Sign-in and sign-up

- **Composition:** centered card, max-width 400 px; CSS-only subtle background pattern; no hero image competing with the form. Page follows the saved/system theme. On desktop, the card is vertically centered; on mobile it uses full width minus 16 px page padding and scrolls above the software keyboard.
- **Sign-in card:** `<h1>` "Welcome back", one-line supporting text, labeled Email and Password fields, a 44×44 show/hide password button inside the field, Forgot password link (44 px row), full-width 48 px `Sign in` button, full-width 44 px `Email me a sign-in code` button, and a 44 px row for `New here? Create account`. State while submitting: button keeps its size, shows spinner + "Signing in…", and fields remain readable but not editable.
- **Code method:** switching replaces password with the code-request state in place, preserving the email. After submission, show "Check your email", a single `inputmode="numeric" autocomplete="one-time-code"` field, `Verify and sign in` (48 px), resend timer, and "Use a different email". Resend becomes available after 30 s. Expired or wrong codes show inline text and keep the email.
- **Sign-up:** name, email, password, and a single hint ("At least 12 characters"), `Create account` 48 px, and terms copy. Password strength feedback appears only after typing begins. Verification email state mirrors the code state.
- **Errors:** inline beneath the relevant field with `aria-describedby`; form-level errors in a bordered alert above the button. Invalid credentials: "That email or password doesn't match. Try again." Rate limited: "Too many attempts. Try again in 30 seconds." No account-existence disclosure, no raw status codes.
- **Accessibility:** every field has a persistent label, `autocomplete` attributes, and 16 px minimum text on mobile; focus moves to the first invalid field on submit; errors use `role="alert"`; the method switch moves focus to the new first field; pressing Back restores the previous method and focus.

### 4.4 Chat workspace

The workspace below describes the target end state across Phases 1–2. Phase 1 ships the list, thread, composer, unread counts, and appearance/account settings. Delivered/read receipts, presence, typing, drafts, search, quick switcher, Help & shortcuts, and the remaining settings arrive in Phase 2 and must not be mocked before their server support exists.

#### Conversation list

- **Header:** account/navigation button (44 px, compact and medium); `<h2>Chats</h2>` (visually compact); search control (Phase 2: 44 px icon that opens a search row on compact, full field from medium up with placeholder "Search conversations"); New chat (44 px icon button on desktop; 56 px FAB on touch layouts).
- **Rows:** 72 px minimum; 44 px avatar; name; single-line message preview; timestamp aligned right; unread count badge. Unread uses weight change + badge + dot, not color alone. Active row uses `aria-current="true"`, a tinted background, and a 3 px start-edge accent.
- **Live behavior:** typing replaces the preview without changing row height and auto-expires after 5 s. Rows reorder to most recent activity; animate position for 150 ms and preserve keyboard focus on the moved row.
- **Empty and search states:** no conversations → "No conversations yet" + `Start a chat`; no search matches → "No conversations match “{query}”" + `Clear search`; offline → cached list remains usable and a small "Offline" chip appears beside the heading.
- **Keyboard:** one tab stop for the list; Up/Down moves between rows; Enter or Space opens; Home/End jump; typeahead jumps by name. `aria-label` includes unread count, for example "Alex Rivera, 2 unread".

#### Thread

- **Header:** 64 px. Back (44 px, compact only), avatar 36 px, name as `<h2>`, and presence line (Phase 2). No overflow menu until a real thread-level action exists; the header stays limited to Back and the conversation identity.
- **Reading area:** messages bottom-aligned; incoming left on `surface-2`, outgoing right on `accent` with `on-accent` text; body 16/24 px; bubble max-width `min(72%, 560px)`; long words wrap; URLs are linkified only for `http`, `https`, and `mailto` and open with `rel="noopener noreferrer"`. Consecutive messages from the same sender within five minutes group together.
- **Meta:** date dividers (`Today`, `Yesterday`, `12 Mar`); time inside the last bubble of a group; full timestamp and delivery details in an accessible tooltip/sheet. Screen readers always receive sender, full time, and status from the message's accessible name.
- **Paging:** load the latest 50 messages first; fetching older messages shows a slim top progress line, preserves the anchored message's pixel position, and ends with "Beginning of conversation". Do not virtualize in the MVP; re-evaluate only after testing windowing with screen readers.
- **Scroll rules:** if the user is within 80 px of the bottom when a message arrives, keep them pinned; otherwise leave scroll position untouched and show a 44 px "New messages" pill above the composer. Sending a message always pins to bottom.
- **Typing:** one line in the header ("Alex is typing…") and list preview; three dots animate only when motion is allowed, otherwise static text appears; auto-expire after 5 s. Never show the user's own typing indicator to themselves.
- **Empty conversation:** a single quiet line, "This is the start of your conversation with Alex. Say hello." No promotional cards or fake bubbles.
- **Accessibility:** message list is a labeled `role="log"` with `aria-live="polite"`; incoming messages are announced unless the tab is hidden, in which case unread counts and document title (`(3) HCI Messenger`) carry status. Selecting a conversation on compact moves focus to the thread heading, then to the message log when navigating by keyboard.

#### Composer

- **Structure:** docked at the bottom of the thread column, max-width 880 px, solid `surface` with a top border and safe-area padding. Phase 1 single row: Emoji (44 px) · auto-growing textarea · Send (48 px). Phase 3 adds Attach (44 px) as the first control, keeping at most four; never show a disabled or placeholder Attach before then.
- **Emoji popover (Phase 1):** opens above the button with search and recents; selection inserts at the caret, returns focus to the composer, and keeps the composer row unchanged. Load the picker on first open, not in the initial chat bundle.
- **Input behavior:** 16 px text; 1–8 visible lines then internal scroll; placeholder "Message Alex" plus an `aria-label`; max 4,000 characters with a counter shown at 200 remaining; over-limit text is flagged with the exact overage and Send explains why it is unavailable. Whitespace-only content cannot send.
- **Keyboard:** desktop Enter sends, Shift+Enter inserts a newline; mobile Enter inserts a newline and Send sends; `isComposing` prevents sending during IME composition. After sending, focus stays in the composer. Drafts persist per conversation and restore on return.
- **Disabled state:** Send remains in the same 48×48 slot with a visible-but-muted style and `aria-disabled="true"`; helper text or tooltip explains "Type a message to send" or the over-limit reason.
- **Offline state:** composer remains active. A slim notice above it says "You're offline. Messages will send when you reconnect." Queued sends show the clock state.
- **Attachments (Phase 3):** Attach opens a labeled menu; selection creates a preview card with Remove and Send; progress is shown on the card; uploads can be canceled; failure stays in the card with Retry.

#### Overlays, settings, shortcuts

- **Navigation:** the expanded rail holds Chats, Settings, Help & shortcuts (Phase 2), and an account button at the bottom that opens Account settings. On compact and medium layouts, a 44 px account/navigation button in the list header opens a menu with Settings, Help & shortcuts (Phase 2), and Sign out (with the queued-message warning). The thread header never carries a dead overflow button.
- Dialogs use native `<dialog>` semantics: labeled heading, focus trap, Esc/backdrop close, and focus restored to the trigger. On compact layouts, secondary dialogs become bottom sheets with a visible close button (44 px).
- Settings sections: **Appearance** (Phase 1: System / Light / Dark, preview swatch), **Notifications** (Phase 2: desktop alerts opt-in only after a click and only while the app is open; sound off by default), **Privacy** (Phase 2: reciprocal read receipts, coarse presence), **Account** (Phase 1: display name, email, sign out). Each section is one task; save actions confirm inline rather than with a toast alone.
- Quick switcher (Ctrl/Cmd+K, Phase 2): a 480 px dialog with a labeled combobox, recent conversations as the empty state, live-filtered results with name and unread count, Up/Down and Enter to open, Esc to close. It reuses the conversation-row component and returns focus to the composer when closed.
- Help & shortcuts (`?` or menu, Phase 2): a two-column list of shortcuts with a close button. Shortcuts: Ctrl/Cmd+K quick switch, `/` focus search when not typing, Enter/Shift+Enter composer behavior, Esc close topmost overlay, Tab/Shift+Tab move focus, `?` open Help & shortcuts.

### 4.5 Visual system

The visual direction borrows Telegram's restraint — one confident blue accent, neutral surfaces, clear type hierarchy, and a separately tuned dark palette — without using Telegram's logo, stickers, or assets.

**Color tokens**

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F6F8FB` | `#0C141D` | Page background |
| `--surface` | `#FFFFFF` | `#141F2B` | Cards, headers, composer |
| `--surface-2` | `#EEF3F8` | `#1D2B3A` | Incoming bubbles, hover, fields |
| `--text` | `#0F1B2D` | `#EDF3F9` | Primary text |
| `--text-muted` | `#516174` | `#A8B8C9` | Metadata, secondary text |
| `--border` | `#D5DEE8` | `#2A3B4D` | Decorative dividers only |
| `--border-control` | `#788A9E` | `#61788F` | Input and control boundaries |
| `--accent` | `#0A66C2` | `#37A8EA` | Primary button, outgoing bubble |
| `--accent-hover` | `#0856A5` | `#5CB8F5` | Hover state |
| `--accent-text` | `#0757A6` | `#7CC7F7` | Links and selected text |
| `--on-accent` | `#FFFFFF` | `#061826` | Text/icons on accent |
| `--focus` | `#0A66C2` | `#7CC7F7` | 2 px focus ring, 2 px offset |
| `--success` | `#16794B` | `#5FD39A` | Sent/online status with icon |
| `--danger` | `#B42318` | `#FF8A80` | Error/failed |
| `--warning` | `#8A5300` | `#F5C16C` | Queued/rate-limit |

Contrast was checked with the WCAG relative-luminance formula for the core pairs: primary text on surface is 17.3:1 (light) and 14.9:1 (dark); muted text on surface is 6.3:1 and 8.2:1; `on-accent` on `accent` is 5.7:1 and 6.8:1; initial control borders are at least 3.1:1 against their adjacent surfaces. Hover and status tokens remain above 4.5:1 for small text. Re-run these checks whenever a token changes.

**Typography and space**

- System UI stack (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) to avoid font blocking and respect user settings. Tabular numerals for timestamps and counts.
- Scale: display 44/50 desktop and 32/38 compact; h1 28/36; h2 20/28; h3 16/24; body 16/24; UI 14/20; meta 13/18; badge 12/16. Never drop metadata below 12 px.
- 4 px base spacing scale, common steps 8/12/16/24/32/48. Controls use 8 px radius, cards and bubbles 12 px, dialogs 16 px, avatars circular.
- Light mode uses one restrained elevation token for overlays; dark mode separates layers with `surface-2` and borders rather than heavy shadows.

**Motion**

- Durations: 120 ms for state changes, 180 ms for bubble/menu entry, 240 ms for sheets. Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Under `prefers-reduced-motion: reduce`, animations become instant or opacity-only. No parallax, auto-playing video, animated stickers, flashing, or bouncing unread badges.
- Loaders appear only after 300 ms; an optimistic send shows no spinner in the composer.

### 4.6 Copy, states, and internationalization

| State | Copy |
|---|---|
| Offline | "You're offline. Messages will send when you reconnect." |
| Reconnecting | "Reconnecting…" then, after 10 s, "Still trying to reconnect." + `Retry` |
| Failed message | "Not sent." + `Retry` · `Copy` · `Delete` |
| Empty thread | "This is the start of your conversation with Alex. Say hello." |
| No selection (desktop) | "Pick a conversation or start a new one." + `New chat` |
| Invalid credentials | "That email or password doesn't match. Try again." |
| Code sent | "If an account exists for alex@example.com, a sign-in code is on its way. It expires in 10 minutes." |
| Rate limited | "Too many attempts. Try again in 30 seconds." |
| Over limit | "Your message is 12 characters over the 4,000-character limit." |

Times: local time for today ("14:32"), weekday within seven days ("Tue"), day + month otherwise ("12 Mar"); full localized date and time in the details sheet. Copy is short, blames the situation rather than the user, and never uses protocol words. Externalize strings into message keys and use `Intl.DateTimeFormat` from the start so additional languages (prominent in the observed telegram.org language menu) do not require a rewrite. Use CSS logical properties so right-to-left layouts are feasible later.

### 4.7 Accessibility and inclusive design

- **Target:** WCAG 2.2 AA, plus our stricter 44 px control target rule. Automated axe checks catch regressions; manual keyboard and screen-reader passes are release gates.
- **Structure:** one `<h1>` per page, ordered headings, landmarks (`header`, `nav`, `main`, `aside`, `footer`), a named logo link, no blank headings, decorative SVGs marked `aria-hidden="true"`. This directly addresses gaps observed in Telegram's captured accessibility trees.
- **Keyboard:** all flows complete without a pointer; visible focus ring; logical focus order; roving tabindex in the conversation list; focus trapped in dialogs and returned on close; Esc closes only the topmost layer.
- **Screen readers:** live announcements for connection loss, send failure, and incoming messages when the thread is not focused; status icons carry text alternatives; unread badges read as "3 unread"; the thread is a labeled log; form errors are associated and announced.
- **Perception:** color is never the only signal; text can be zoomed to 200% without loss; layout reflows at 320 px width; forced-colors mode keeps borders and focus visible; motion respects user preference; contrast is token-tested.
- **Motor and input:** 44 px minimum targets; no drag-only or hover-only actions; generous spacing around Send, New chat, and dialog buttons; IME-safe Enter behavior.

---

## 5. Technical architecture

### 5.1 Stack and repository shape

- **Web:** React 19 + Vite + TypeScript, React Router, TanStack Query for REST resources (session, profile, settings), Zustand (or equivalent) for real-time chat state, `idb` for IndexedDB, Zod schemas from the shared package, CSS custom properties + CSS Modules.
- **Server:** Node.js 24 LTS + TypeScript, Fastify with `@fastify/websocket` (`ws`), PostgreSQL 16+, `pg` or Drizzle, Zod validation, Argon2id password hashing, Pino structured logging with redaction.
- **Deployment:** single origin. Fastify serves the built Vite app plus `/api` and `/ws`; Vite proxies both in development. No wildcard CORS, no tokens in query strings.
- **State boundary:** TanStack Query owns REST resources. The chat store owns conversations, confirmed messages, pending messages, outbox, and connection state. REST responses hydrate the chat store once; message arrays are never mirrored in two caches.

```text
hci-messenger/
  apps/
    web/src/
      app/            routing, providers, error boundary
      features/       auth, chats, messages, presence, settings
      components/     primitives and composites
      lib/            ws client, outbox, IndexedDB, api, format
      styles/         tokens.css, base.css
    server/src/
      http/           auth, REST, session cookies
      ws/             connection gateway, fan-out, rate limits
      domain/         messages, receipts, conversations
      db/             migrations, queries
  packages/
    shared/           protocol schemas, event types, limits
  DESIGN_PLAN.md
```

### 5.2 WebSocket protocol and lifecycle

Every frame uses a small versioned envelope:

```json
{ "v": 1, "type": "message.send", "requestId": "optional-id", "payload": {} }
```

Both ends parse with shared Zod discriminated unions. The server rejects unknown types, malformed payloads, oversized frames (limit 32 KiB for text frames), and any client-supplied `senderId`, `seq`, or timestamp. Attachments, when added, use authenticated HTTP uploads and send only an attachment id over WebSocket.

| Direction | Event | Payload | Purpose |
|---|---|---|---|
| C → S | `message.send` | `conversationId`, `clientMessageId`, `text` | Send a text message. Text is 1–4,000 characters after whitespace validation. |
| C → S | `sync.request` | `cursors: [{ conversationId, lastSeq, lastReadSeq }]` | Catch up after connect/reconnect. |
| C → S | `receipt.delivered` / `receipt.read` | `conversationId`, `upToSeq` | Advance delivery or read pointer (phase 2). |
| C → S | `typing.set` | `conversationId`, `state: "start" \| "stop"` | Ephemeral typing state (phase 2). |
| C → S | `heartbeat.ack` | `nonce` | Reply to server heartbeat. |
| S → C | `ready` | `user`, `serverTime`, `limits` | Session accepted after cookie and origin validation at upgrade. |
| S → C | `message.ack` | `clientMessageId`, `message` | Canonical persisted message with server id and `seq`, sent to the originating socket. |
| S → C | `message.new` | `message` | New confirmed message for other participants and the sender's other devices. |
| S → C | `message.rejected` | `clientMessageId`, `code`, `retryable`, `message` | Explicit rejection; no canonical message created. |
| S → C | `receipt.update` | `conversationId`, `userId`, `lastDeliveredSeq`, `lastReadSeq` | Monotonic receipt update (phase 2). |
| S → C | `presence.update` / `typing.update` | user or conversation state with expiry | Ephemeral presence/typing (phase 2). |
| S → C | `sync.result` | conversations, messages, receipts, `hasMore` | Ordered catch-up page; client pages if `hasMore`. |
| S → C | `heartbeat` | `nonce` | Server liveness probe every 20 s. |
| S → C | `error` | `requestId?`, `code`, `message`, `retryable` | Protocol-level failure for a specific request. |

**Lifecycle**

1. **Upgrade:** authenticate from the `HttpOnly; Secure; SameSite=Lax` session cookie, validate `Origin`, and attach the socket to the user's connection set. Multiple tabs/devices may connect.
2. **Ready and sync:** server sends `ready`; client sends its per-conversation cursors; server returns ordered pages; client applies messages in `seq` order, then flushes its outbox.
3. **Heartbeat:** server sends `heartbeat` every 20 s; client replies `heartbeat.ack`. Either side treats 45 s of silence as a dead connection. On close, the client transitions to `reconnecting`, begins full-jitter exponential backoff from 500 ms to 30 s, and retries immediately on `online` or when a hidden tab becomes visible.
4. **Resync:** after reconnecting, sync cursors first (or concurrently with outbox replay), then apply missed messages and acknowledgments. Resend in-flight and queued messages with the same `clientMessageId`; the server's unique constraint makes replay safe.
5. **Backpressure:** if a client socket's buffered output exceeds 1 MiB, close it with a retryable "slow consumer" code; the client reconnects and syncs. Never buffer unbounded per-socket queues.
6. **Rate limiting:** per-user token buckets on `message.send` (for example, burst 10, refill 20 per 10 s) and per-IP/account limits on auth; return `RATE_LIMITED` with `retryAfterMs`. The UI shows a countdown and keeps the unsent text recoverable.

**Delivery semantics:** at-least-once transport with idempotent application. The UI achieves exactly-once display by deduplicating on `clientMessageId` and server `id`.

### 5.3 Server data, ordering, and receipts

| Table | Essential fields | Constraint / note |
|---|---|---|
| `users` | `id`, `email`, `password_hash`, `display_name`, `created_at` | Email uniqueness is case-insensitive. Never log email or message text. |
| `sessions` | `id`, `user_id`, `token_hash`, `expires_at`, `created_at` | Cookie contains an opaque random token; database stores its hash. Session TTL 30 days when "Keep me signed in" is selected, browser-session otherwise. |
| `conversations` | `id`, `kind`, `next_seq`, `created_at` | `next_seq` starts at 1 and is incremented inside the message transaction. |
| `conversation_members` | `conversation_id`, `user_id`, `last_delivered_seq`, `last_read_seq`, `joined_at` | Composite primary key; pointers only move forward via `GREATEST`. |
| `messages` | `id`, `conversation_id`, `sender_id`, `client_message_id`, `seq`, `body`, `created_at`, `edited_at`, `deleted_at` | Unique `(sender_id, client_message_id)`; unique `(conversation_id, seq)`; index `(conversation_id, seq DESC)`. |
| `dm_pairs` | `user_low_id`, `user_high_id`, `conversation_id` | Unique canonical pair prevents duplicate one-to-one conversations. |

**Persist before broadcast.** In one database transaction: validate membership; if `(sender_id, client_message_id)` already exists, return that message as the acknowledgment; otherwise lock the conversation row, increment `next_seq`, insert the message with that sequence number, and commit. Only after commit, send `message.ack` to the originating socket and `message.new` to other online members (including the sender's other devices). A failed transaction produces `message.rejected`; no message and no sequence increment remain.

**Per-conversation serialization.** The conversation row lock (or an in-process queue keyed by conversation for the single-instance MVP) guarantees that message sequence order matches commit order, including rapid sends from one client. For horizontal scaling later, add Redis pub/sub or Postgres `LISTEN/NOTIFY` for cross-instance fan-out and a database advisory lock keyed by conversation id; the database remains the source of truth.

**Receipts (phase 2).** A recipient client advances `last_delivered_seq` after applying messages and `last_read_seq` only when the conversation is visible and the window has focus for at least 500 ms. Both updates are monotonic and broadcast as `receipt.update`. In direct messages, the sender derives status from the peer's pointers: `sent` on acknowledgment, `delivered` when `lastDeliveredSeq >= seq`, `read` when `lastReadSeq >= seq`. Read-receipt privacy is reciprocal: if either participant disables receipts, neither sees delivered/read ticks and both see only `Sent`. This default is flagged for validation in section 7.

### 5.4 Security and privacy baseline

- **Sessions:** opaque random session token in an `HttpOnly; Secure; SameSite=Lax` cookie; hash stored server-side; rotate on login; revoke on sign-out. Validate `Origin` on WebSocket upgrade and on state-changing HTTP requests; do not rely on CORS alone. No credentials in URLs, logs, or client storage.
- **Passwords:** Argon2id with tuned memory/time parameters; generic invalid-credentials response; rate-limit login, sign-up, and code requests by account and IP; constant-time comparisons where relevant.
- **Content:** render text as text (React escaping); never render user HTML; linkify only `http`, `https`, and `mailto` with safe `rel`; validate length, conversation membership, and payload shape on the server; cap frames and outbox size.
- **Transport and storage:** TLS everywhere in production (HTTPS and `wss://`); encrypt database and backups at rest where infrastructure allows; restrict database access; secrets via environment/secret store.
- **Logging and analytics:** structured logs contain ids, event names, latencies, and error codes, never message bodies, email addresses, cookies, or tokens. Product analytics are aggregate and privacy-respecting; no third-party ad trackers.
- **Claims:** this MVP is not end-to-end encrypted and the landing/settings copy must say so plainly. Do not use "heavily encrypted", "no limits", or "secure" as blanket claims. Any future E2EE design must precede matching copy and be reviewed for metadata and multi-device implications.
- **Deletion and retention:** define message-retention and account-deletion jobs before launch; deleted content is removed from primary storage and expires from backups on a stated schedule. Sign-out offers to discard queued local messages.

### 5.5 Performance budgets

| Metric | Target | How it is checked |
|---|---|---|
| Optimistic bubble paint after submit | p95 ≤ 50 ms | `performance.mark` around submit and React commit; Playwright trace. |
| Server receive → `message.ack` | p95 ≤ 400 ms in-region, p99 ≤ 800 ms | Server histogram of receive/commit/ack timestamps. |
| Landing first-load JS | ≤ 80 KB gzipped | Vite bundle report in CI. |
| Chat route JS | ≤ 180 KB gzipped initially | Route-level chunk report; lazy-load emoji and later features. |
| Core Web Vitals (mobile p75) | LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 | Lighthouse CI / field data when available. |
| Reconnect and sync after network restore | ≤ 2 s p95 for a small backlog; paged for large backlogs | Playwright offline/online and throttled-network tests. |
| Scroll smoothness | No long task > 50 ms while scrolling a 50-message page | Performance trace; pagination keeps DOM bounded. |

Landing LCP should be the text headline or an eager, dimensioned preview; no autoplay video, no external fonts, and no third-party scripts in the first-load path.

### 5.6 Testing and HCI validation

- **Unit:** outbox transitions (queued → sending → sent/failed), retry with the same id, late-ack reconciliation, seq sorting, unread/delivery pointer monotonicity, typing expiry, Zod schemas.
- **Server integration:** concurrent sends in one conversation preserve order; duplicate `clientMessageId` returns one message; transaction failure leaves no sequence gap; receipts never move backward; membership checks reject non-members.
- **End-to-end with two browser contexts:** A sends while B is offline; B reconnects and receives exactly once; drop the socket mid-send; delay ack past 10 s then deliver it; click Retry several times; refresh while queued; verify no message is lost or duplicated. Also test keyboard-only sign-in and send, IME composition, 200% zoom, compact layout, dark mode, reduced motion, and forced-colors mode.
- **Accessibility:** axe checks in CI for zero critical/serious findings; custom Playwright audit that every button, tab, menu row, and standalone link measures at least 44×44 px; manual NVDA or VoiceOver pass on auth, thread, failed-send recovery, and settings before each release; manual keyboard walkthrough.
- **Usability tests:** 5–8 participants on the clickable prototype and MVP. Tasks: sign in, find a conversation, send a message, understand a failed send and recover, switch theme, recover from offline. Measure task success, time to first message, time to recover, target misses, Single Ease Question score, and think-aloud friction. Do not record message content.
- **Visual regression:** key surfaces at 390×844 and 1440×900 in light/dark; explicitly include auth loading/error, empty list, no selection, failed message, offline banner, and 200% zoom.

---

## 6. Delivery plan

Durations are indicative and assume a small cross-functional team (design, frontend, backend, QA).

| Phase | Scope | Exit criteria |
|---|---|---|
| 0 — Frame and test | Low-fidelity landing, auth, list, thread, and failed-send prototypes; design tokens; 5-user usability session. | All primary tasks succeed without help; target sizes and copy validated; high-risk patterns updated before code. |
| 1 — Core MVP | Landing, sign-in/sign-up, protected shell, one-to-one conversations, WS send/ack, optimistic states (queued/sending/sent/failed), IndexedDB outbox, reconnect sync, unread counts, appearance settings, responsive layout, baseline accessibility. | Two-context offline/retry e2e tests pass; no lost or duplicated messages after refresh/reconnect; axe has no critical/serious findings; performance budgets met on the chat path. |
| 2 — Reliability and fluency | Delivered/read receipts, presence, typing, drafts, conversation search, quick switcher, Help & shortcuts, settings (notifications, privacy), manual accessibility audit, load and chaos tests. | Delivered/read receipts are server-confirmed and monotonic; reconnect/sync meets budget; keyboard-only and screen-reader flows pass; 44 px audit passes. |
| 3 — Enrichment | Attachments with preview/cancel/retry, replies, reactions, edit/delete with undo semantics, group conversations, passkeys/QR, additional languages. | Each feature fits the disclosure model, preserves the four-control resting composer, and passes the same offline, accessibility, and performance gates. |
| 4 — Harden and scale | Multi-instance fan-out with Redis or Postgres notifications, observability, retention/deletion jobs, privacy review, security test. | Load test at target concurrency passes; security review has no open critical/high findings; landing privacy copy matches the shipped system. |

**Definition of done for any user-facing feature**

- [ ] Works keyboard-only, at 200% zoom, with reduced motion, in light and dark themes.
- [ ] Every new interactive target is at least 44×44 px, and primary actions are 48 px where specified.
- [ ] Has designed idle, loading, empty, success, error, offline, and retry states.
- [ ] Never shows another person's delivery/read state without server confirmation.
- [ ] Preserves user text and offers an explicit next step on failure.
- [ ] Adds no message content, email, or token to logs or analytics.
- [ ] Passes automated accessibility and target-size checks, plus a manual keyboard pass.
- [ ] Keeps landing claims and settings descriptions aligned with what the code actually does.

---

## 7. Risks and open questions

| Risk | Mitigation |
|---|---|
| Reconnect races cause duplicates, reordering, or apparent message loss. | Server idempotency key, per-conversation serialization, monotonic `seq`, cursor sync, late-ack reconciliation, and two-context chaos tests. |
| Optimistic UI overpromises and erodes trust. | Separate local pending state from server-confirmed state; never fake delivered/read; failed bubbles stay recoverable in context. |
| Accessibility regressions from virtualization or custom widgets. | No virtualization in the MVP; native buttons/dialogs; strict accessible-name tests; manual screen-reader gates. |
| Scope creep turns the composer into a toolbar. | Four-control resting composer; feature gates in phases; disclosure audit for every new control. |
| Privacy or security copy drifts from implementation. | Explicit "no E2EE in MVP" statement; copy review as a release gate; no third-party trackers. |

**Open questions to resolve before or during Phase 1**

1. **Read receipts and presence default.** Proposed: receipts on by default and reciprocal; presence limited to "Online" / "Active recently". Confirm with user research and privacy review.
2. **Attachments in MVP?** Proposed: defer to Phase 3 and reserve the Attach slot in the design, but do not show the control until it works. Phase 1's resting composer has three controls (Emoji, message field, Send); Attach becomes the fourth later without moving Send.
3. **Encryption roadmap.** If end-to-end encryption is planned, its design must address multi-device, search, and backups before any public claim. Until then, use precise transport/storage language.
4. **Multi-tab behavior.** At minimum, multiple tabs may receive messages, and IndexedDB outbox replay stays idempotent through `clientMessageId`. Decide whether Phase 1 coordinates outbox ownership across tabs with `BroadcastChannel` or accepts that each tab may replay the same entry; read-state coordination follows with receipts in Phase 2. Test whichever is chosen.
5. **Unsaved work on sign-out.** Proposed: warn when queued messages or unsent drafts exist, then discard local copies only after explicit confirmation.

---

## References

- Fitts, P. M. (1954). The information capacity of the human motor system in controlling the amplitude of movement. *Journal of Experimental Psychology*, 47(6), 381–391.
- Nielsen, J. (1994, revised 2024). *10 Usability Heuristics for User Interface Design*. Nielsen Norman Group.
- Nielsen, J. (2006). *Progressive Disclosure*. Nielsen Norman Group.
- Nielsen, J. (1993). *Response Times: The 3 Important Limits*. Nielsen Norman Group.
