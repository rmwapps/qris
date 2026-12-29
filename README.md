# QRIS URL — ENC entry point on Vercel Functions

Vite + Svelte 5 (runes) + Tailwind CSS v4 + [UI SDK](https://github.com/vercel-labs/ui),
with Node.js Vercel Functions at `/api/entry` and `/api/qris`.

## Flow

1. The parent navigates to `/` with `Authorization: ENC Key=... Signature=...` (the protocol is
   in [`enc-authorization-decryption.md`](./enc-authorization-decryption.md)).
2. `middleware.ts` rewrites `/` to `/api/entry` before static files are served (static files take
   precedence over `vercel.json` rewrites). `api/entry.ts` HTML-escapes the header and injects it
   into `<meta name="daily-checkin-auth">` in `dist/index.html`, replacing
   `__DAILY_CHECKIN_AUTH__`, then returns the shell with `Cache-Control: no-store`.
3. `src/App.svelte` reads that meta tag and calls `GET /api/qris` with the header.
4. `api/qris.ts` decrypts the header with the configured brand secrets, extracts
   `payload.idmember`, and sends it upstream as `?user=<idmember>` and `X-Merchant-ID`; the
   optional `X_MERCHANT_ID` env var, when non-blank, overrides only `X-Merchant-ID`:
   `https://portalmitra.akunqu.com/api/plugins/qris/corporate?user=<idmember>`.
5. The function returns a whitelisted result plus `theme.color` for the matched decryption key;
   the Svelte screen derives its page tint, QR tray, heading, and primary action from
   that color. The QR frame follows the image's natural aspect ratio. While loading, and until the
   remote QR image loads, the frame shows the compressed placeholder poster
   (`public/qris-placeholder.webp`, 832×1171) so it never collapses thin. Opening the QR image link
   appends `?newbrowser=ok` and opens in a new tab.

A caller can also invoke `GET /api/qris` directly with the `Authorization` header; no browser
navigation can attach that header on its own.

Validated QRIS payloads, including `theme.color`, are kept in persistent `localStorage` under
`qris-payloads`, keyed by the decrypted `idmember` (`payload.reseller_code`), as
`{ payload, lastUsedAt }` entries for **6 days of inactivity**. `api/entry.ts` decrypts valid
handshake auth and injects the account id into `<meta name="daily-checkin-account">`; a matching
cache renders immediately without `/api/qris`. Each valid read refreshes `lastUsedAt`; expired or
invalid entries are removed. Without handshake auth, the tab-scoped `qris-last-account` (or newest
valid cache) renders the last QRIS, so opening another account in the same browser uses its own
cache key instead of the previous account's. The ENC header itself is never stored.

## Developer metadata

The normal screen only presents the user's QRIS. Developer metadata is hidden behind a gesture:
hold the page heading for 700ms, or tap it five times quickly. It shows:

- tag meta state: `tidak ada`, `kosong`, `placeholder (handshake belum berjalan)`, or `ada` with
  the scheme and header length (never the raw header or payload);
- `jalur halaman`;
- `/api/qris` status (`status api`) and a safe `alasan api` code such as `malformed_header`,
  `key_mismatch`, `decrypt_failed`, `invalid_payload`, `stale_authorization`,
  `missing_upstream_credentials`, `encryption_keys_missing`, `encryption_keys_invalid`,
  `brand_secret_invalid`, or `upstream_failed`;
- `warna tema` and `tanggal auth` on success.

When `/` is opened without the handshake (for example `npm run dev`, `npm run preview`, or a plain
browser visit), `/api/entry` serves the shell with the placeholder still in place. The screen shows
the plain "Belum terdaftar" state; unlock developer metadata with the heading gesture to
inspect why.

## Registration

Missing authorization, a `401`, or an upstream lookup `502` from `/api/qris` is treated as an
unregistered account. The screen shows "Belum terdaftar" beside the placeholder QR poster with a
**Daftar QRIS** button that opens
`https://portalmitra.akunqu.com/api/qris-pendaftaran/c9411d6beac6b676955c6e92f25405840afe/?newbrowser=ok`
in a new tab. The actual failure reason stays in the hidden developer metadata panel.

`vercel.json` includes `dist/index.html` in the `api/entry` function bundle so the handshake can
read the built shell at runtime.

## Vercel secrets

Set these in **Project Settings → Environment Variables** as Secrets (not `VITE_*`):

| Name | Value |
| --- | --- |
| `X_API_EMAIL` | Upstream `X-API-Email` header |
| `X_API_KEY` | Upstream `X-API-Key` header |
| `ENC_DECRYPTION_KEY_<n>` | One key per numbered var (`_1`, `_2`, ...), each `<6-hex-color><strict-base64-brand-secret>` with no commas, e.g. `ENC_DECRYPTION_KEY_1=036d99<base64>` |
| `X_MERCHANT_ID` | Optional fixed upstream `X-Merchant-ID`; when non-blank it overrides the decrypted `payload.idmember` |

Numbered keys are read in numeric order; the first whose HMAC-SHA3-512 matches supplies the theme
color. Without `X_MERCHANT_ID` (or when it is blank), the function sends the decrypted
`payload.idmember` as the upstream
`X-Merchant-ID`; `reseller_code` in the response is always the decrypted `idmember`. Never commit
`.env`.

The function returns `Cache-Control: no-store`. The decrypted `token` and upstream extra fields
are not returned. Errors are generic plus a safe `reason` code: `401` invalid/expired header, `500`
server configuration, `502` upstream request failure, `405` non-GET.

## Scripts

```bash
npm install
npm run dev        # SPA only; /api/qris needs Vercel CLI or a deployment
npm run check      # svelte-check + tsc (includes api/, server/, middleware)
npm run build
npm run preview
bash scripts/check_gate.sh
```

For full-stack local development with root middleware and `/api/entry` + `/api/qris`, run
`npx vercel dev` (requires Vercel CLI login) and provide the secrets through `vercel env pull` /
`.env.local`.

## Tests

`bun test tests` exercises the ENC parser/decryption, multi-key theme selection, header freshness,
entry HTML injection/middleware rewrite, and the Vercel handler against a mocked upstream. The
gate also runs the Epimetheus loop tests.

## Limits

- Streaming/edge runtime is not used: Node.js runtime is required for Node `crypto` (SHA3-512,
  AES-CBC, RSA-OAEP-SHA1).
- No CORS headers are sent; call `/api/qris` same-origin or server-to-server, or add an explicit
  allowlist before exposing it cross-origin.
- No state, database, or cross-request cache; upstream timeout is 8 seconds.
- The timestamp in the ENC payload is interpreted as Asia/Jakarta local time (WIB, UTC+7) and must
  be within 300 seconds.
- `npm run dev` / `npm run preview` serve the static shell only; root middleware and `/api/entry`
  run on Vercel or `npx vercel dev`.
