# Design notes

Why shipped features are the way they are: decisions, constraints and the traps found on the way.
The code is the authority; a newer change may have moved a detail. This page is for the moment a
change looks wrong and you need to know whether the oddness is on purpose.

Procedures are not here. They live in the repository's skills
([`.agents/skills/`](../.agents/skills)) and in [`development.md`](./development.md) and
[`operations.md`](./operations.md).

## Format

Each entry names the decision, the reason it exists, and the trap it prevents:

- **Decision** — what is done this way, with the file or surface it affects.
- **Why** — the constraint, incident or product choice that forced it.
- **Trap** — what breaks when someone "fixes" it without knowing the reason.

## Decisions

- **CSS import order in `src/app.css`.** `@ui-sdk/core/layer.css` declares the `ui-sdk` layer first,
  Tailwind v4 comes next, and `@ui-sdk/core/web.css` is imported in `layer(components)` after
  Tailwind. **Why:** UI SDK parts are unstyled and rely on that layer for popup/dialog behavior and
  default sizes; Tailwind's preflight would otherwise reset them and utilities would lose to them.
  **Trap:** importing `web.css` from `main.ts`, or reordering the imports, silently breaks popup
  hiding and component sizing.
- **Theme tokens use `light-dark()`.** `src/app.css` defines Hallmark Dose tokens in `:root`
  backed by `light-dark()` (Dose white and night grounds) and maps `--ui-*` overrides from them;
  the page follows the system color scheme. **Why:** one token set serves both schemes and keeps
  UI SDK `web.css` in sync. **Trap:** hardcoding light-only colors in `App.svelte` or adding
  literal colors outside `:root` breaks dark mode and the Hallmark floor; check both schemes in a
  browser.
- **UI SDK components instead of native widgets.** `src/App.svelte` uses `Button` from
  `@ui-sdk/svelte/button` for the retry and image-link actions, with state in Svelte 5 runes
  (`$state`, `$derived`). **Why:** keyboard, pending announcements, focus retention and link
  semantics come from `@ui-sdk/core`; hand-written `role=` or button markup drifts from that
  behavior. **Trap:** do not replace the `render` snippet for the image link with a plain styled
  anchor; keep the UI SDK button behavior and style it through `.dose-button`.
- **Local compact of the installed `ui-sdk` skill.** `.agents/skills/ui-sdk/SKILL.md` was trimmed
  to the Epimetheus 4,500-character ceiling; moved detail lives in `references/setup.md`,
  `references/done.md`, and `references/report-a-bug.md`. **Why:** the skills CLI installed the
  upstream 7,146-character file, which exceeds the repository ceiling. **Trap:** running
  `npx skills update` reinstalls the upstream file; re-apply the split and keep the references.
 - **Epimetheus managed vs repo-owned files.** `.agents/skills/**`, `scripts/memory/**`, and
   `scripts/live/**` are refreshed by `bun <epimetheus-skill>/scripts/bootstrap.ts . --update`;
   `AGENTS.md`, `docs/**`, `scripts/check_gate.sh`, and `package.json` edits are repo-owned. **Trap:**
   putting repo-specific rules in a managed skill loses them on update; put them in a repo-owned skill
   or `AGENTS.md` instead.
- **ENC authorization stays in the Node Vercel Function.** `api/qris.ts` imports
   `server/enc-auth.ts`, which verifies HMAC-SHA3-512 before AES-256-CBC/RSA-OAEP-SHA1 decryption
   and enforces the 300-second timestamp window. **Why:** brand secrets and the decrypted token
   must never reach the browser, and Node's `crypto` provides SHA3-512 that browser Web Crypto
  lacks. **Trap:** moving decryption into the SPA or an Edge runtime breaks the protocol or leaks
  secrets; never log the Authorization header, secrets, or payload.
- **ENC payload date is Asia/Jakarta local time (UTC+7), not UTC.** The parent handshake stamps
  `date` as `Y-m-d H:i:s` local time; `daily_checkin` compares it against server local time, while
  Vercel functions run UTC. `isFresh` parses the date with an explicit `+07:00` offset. **Trap:**
  parsing it as UTC makes every fresh header look seven hours stale (`stale_authorization`).
- **`X-Merchant-ID` defaults to decrypted `idmember`, with optional `X_MERCHANT_ID` override.**
   The function sends the decrypted `payload.idmember` as upstream `X-Merchant-ID`, unless a
   non-blank `X_MERCHANT_ID` env var is set, in which case the env value wins. **Why:** supports
   per-reseller lookup by default and a fixed merchant credential without code changes;
   `reseller_code` in the response stays the decrypted `idmember`. **Trap:** leaving
   `X_MERCHANT_ID` set forces every request to that merchant; blank falls back to `idmember`.
 - **Vercel Node Functions keep `.js` specifiers for relative imports.** `api/entry.ts` imports
   `../server/entry.js` and `api/qris.ts` imports `../server/enc-auth.js` even though sources are
   `.ts`. **Why:** `@vercel/node` compiles each file separately as native Node ESM; `.ts`
   specifiers resolve under Bun/tsc but fail at module load in production with
   `FUNCTION_INVOCATION_FAILED` before the handler runs. **Trap:** local `bun test` and `npm run
   check` cannot catch this; verify with `vercel build` / actual deployment.
 - **The interface keeps Hallmark's Dose structure with a key-driven palette.** Schibsted Grotesk
  display, Instrument Sans body, DM Mono for codes and time, and a large QR label on a tinted
  tray whose frame follows the image's natural aspect ratio (no fixed square or letterbox); no
  page header, cool neutral surfaces, and the matched `theme.color` drives the page tint, tray,
  heading, and primary action. **Why:** the earlier warm paper and green read as a
  fixed Dose skin instead of the applied ENC key theme, and a header plus a wide container made
  the QR small; the upstream QRIS poster is portrait (1400x1972), so a square frame wasted space.
  **Trap:** surface colors, focus rings and text stay token-backed; the dynamic key accent is
  applied through `--key-accent` and an ink chosen for contrast, never as body text; keep the QR
  label large and dominant without forcing a square aspect ratio, and keep the tray, label, and
  image radii concentric via `--qr-label-radius` / `--qr-image-radius` (each subtracts the inner
  padding), otherwise corners do not line up.
- **Loading, pending and unregistered states show the compressed placeholder poster in the QR
  label.** `public/qris-placeholder.webp` (832×1171 WebP, ~50 KB from the 424 KB source PNG)
  fills the `.qr-label` frame during the initial load, stays behind the remote QR image until it
  fires `load`, and accompanies the "Belum terdaftar" registration state so unregistered users
  see the same QR sheet. The natural portrait ratio keeps the frame from collapsing to a thin
  strip. **Why:** the frame hugs the image's natural aspect ratio, so an image with no loaded
  intrinsic size gives the frame zero height. **Trap:** keep the placeholder in normal flow with
  explicit `width`/`height` (or the pending overlay class) rather than a fixed square; remove it
  once the real image loads.
- **Theme color comes from the matched decryption key.** Numbered `ENC_DECRYPTION_KEY_<n>` vars
   each hold one `<6-hex><base64 brand secret>`; keys are sorted numerically and the first HMAC
   match supplies `theme.color`, which the SPA sets
   as inline `--key-accent` on `.qr-themed`; derived `--accent`, `--accent-deep`, and
   `--accent-ink` are declared on that same element, and `App.svelte` sets `data-accent-ink` to
   pick readable ink for the accent. **Why:** one deployment serves multiple brands/resellers and
   the card should visually identify which key authenticated it. **Trap:** computing derived
   tokens on `:root` ignores the per-request override; and never use the dynamic accent for body
   text or the focus ring because arbitrary hex colors can fail 3:1/4.5:1 contrast.
- **SPA auth arrives through `<meta name="daily-checkin-auth">`.** `index.html` ships a
  `__DAILY_CHECKIN_AUTH__` placeholder. Parent navigation to `/` carries the ENC header; Vercel
  root Routing Middleware (`middleware.ts`) rewrites `/` to `api/entry.ts`, which escapes the
  header into the meta tag and serves the built shell (`vercel.json` includes `dist/index.html`).
  `src/App.svelte` treats missing/placeholder as absent and replays the header to same-origin
  `/api/qris`. This mirrors `E:\Rizki\daily_checkin`'s `initialize_auth` handshake, adapted to
  Vercel because static files take precedence over `vercel.json` rewrites. **Why:** browser
  navigation cannot attach a custom `Authorization` header to a static page. **Trap:** missing
  middleware or `includeFiles` leaves the shell without auth and shows the plain "Belum terdaftar"
  state; never put the header in URLs, never show/log raw headers or tokens (the hidden
  developer panel shows only meta state, scheme/length, page path, API status/reason, theme color,
  and auth date), and do not add wildcard CORS.
 - **Developer metadata is hidden behind a heading gesture.** Normal UI presents the user's QRIS
  with no ENC, lookup, or developer details; hold the page heading 700ms or tap it five times to
  toggle a metadata panel. **Why:** the screen is for presenting a payment QR to a customer, not
  for debugging the handshake. **Trap:** error copy stays plain; never expose raw headers, tokens,
  or server secrets in the panel.
- **QR image link appends `?newbrowser=ok`.** The "Buka gambar QRIS" link opens the upstream
  image URL with `newbrowser=ok` in a new tab; the inline QR image `src` stays untouched. **Why:**
  the upstream QR image endpoint needs the new-browser marker when opened as a standalone tab.
  **Trap:** do not mutate `result.url` used by the image; only build the button href from it.
- **Validated QRIS payload is cached per `idmember` in `localStorage` for 6 days of inactivity.**
  `api/entry.ts` decrypts valid handshake auth and injects `payload.idmember` into the
  `__DAILY_CHECKIN_ACCOUNT__` meta placeholder; `src/App.svelte` stores `{ payload, lastUsedAt }`
  entries under `qris-payloads` keyed by that idmember (`payload.reseller_code`). A matching
  account cache renders the QRIS and its `theme.color` without `/api/qris`, refreshing
  `lastUsedAt`; unknown accounts fetch; no-auth back/reload uses the tab-scoped
  `qris-last-account` (or newest valid entry). Expired (>= 6 days) or invalid entries are removed;
  legacy `qris-enc-auth` and single `qris-payload` keys are removed/migrated. **Why:** entry
  injects auth only on the handshake navigation, reopening should present the stored QRIS and
  color immediately without upstream lookup, and two accounts sharing a browser must not show each
  other's QRIS. **Trap:** cache only the validated, whitelisted payload; never store the ENC header
  or token. Do not key the cache client-side without the server-decrypted account id; the ENC
  payload is opaque to the browser.
- **Auth and lookup failures are treated as "Belum terdaftar".** Missing/placeholder
   authorization, `/api/qris` `401`, and upstream lookup `502` responses show a registration state
   whose **Daftar QRIS** button opens
   `https://portalmitra.akunqu.com/api/qris-pendaftaran/c9411d6beac6b676955c6e92f25405840afe/?newbrowser=ok`
   in a new tab. **Why:** an unauthenticated visitor is a registration lead, not an error to
   debug. **Trap:** keep the real reason (`key_mismatch`, `stale_authorization`, etc.) in hidden
   developer metadata; do not expose auth failure details in the customer copy.
