# QRIS URL — ENC entry point on Vercel Functions

Vite + Svelte 5 (runes) + Tailwind CSS v4 + [UI SDK](https://github.com/vercel-labs/ui),
with a Node.js Vercel Function at `/api/qris`.

## Flow

1. The parent handshake injects the full ENC authorization header into
   `<meta name="daily-checkin-auth" content="ENC Key=... Signature=...">` (the protocol is in
   [`enc-authorization-decryption.md`](./enc-authorization-decryption.md)).
2. `src/App.svelte` reads that meta tag and calls `GET /api/qris` with the header.
3. `api/qris.ts` decrypts the header with the configured brand secrets, extracts
   `payload.idmember`, and sends it upstream as `X-Merchant-ID` (or uses the optional
   `X_MERCHANT_ID` env var when non-blank):
   `https://portalmitra.akunqu.com/api/plugins/qris/corporate?user=APPS0119`.
4. The function returns a whitelisted result plus `theme.color` for the matched decryption key;
   the Svelte card uses that color for its accent bar, border, pill, and glow.

A caller can also invoke `GET /api/qris` directly with the `Authorization` header; no browser
navigation can attach that header on its own.

## Vercel secrets

Set these in **Project Settings → Environment Variables** as Secrets (not `VITE_*`):

| Name | Value |
| --- | --- |
| `X_API_EMAIL` | Upstream `X-API-Email` header |
| `X_API_KEY` | Upstream `X-API-Key` header |
| `ENC_DECRYPTION_KEYS` | Comma list of `<6-hex-color><strict-base64-brand-secret>` entries, e.g. `036d99<base64>,272d3e<base64>` |
| `X_MERCHANT_ID` | Optional fixed upstream `X-Merchant-ID`; when non-blank it overrides the decrypted `payload.idmember` |

The first entry whose HMAC-SHA3-512 matches supplies the theme color. Without `X_MERCHANT_ID` (or
when it is blank), the function sends the decrypted `payload.idmember` as the upstream
`X-Merchant-ID`; `reseller_code` in the response is always the decrypted `idmember`. Never commit
`.env`.

The function returns `Cache-Control: no-store`. The decrypted `token` and upstream extra fields
are not returned. Errors are generic: `401` invalid/expired header, `500` server configuration,
`502` upstream lookup failure, `405` non-GET.

## Scripts

```bash
npm install
npm run dev        # SPA only; /api/qris needs Vercel CLI or a deployment
npm run check      # svelte-check + tsc (includes api/ and server/)
npm run build
npm run preview
bash scripts/check_gate.sh
```

For full-stack local development with `/api/qris`, run `npx vercel dev` (requires Vercel CLI login)
and provide the secrets through `vercel env pull` / `.env.local`.

## Tests

`bun test tests` exercises the ENC parser/decryption, multi-key theme selection, header freshness,
and the Vercel handler against a mocked upstream. The gate also runs the Epimetheus loop tests.

## Limits

- Streaming/edge runtime is not used: Node.js runtime is required for Node `crypto` (SHA3-512,
  AES-CBC, RSA-OAEP-SHA1).
- No CORS headers are sent; call `/api/qris` same-origin or server-to-server, or add an explicit
  allowlist before exposing it cross-origin.
- No state, database, or cross-request cache; upstream timeout is 8 seconds.
- The timestamp in the ENC payload is interpreted as UTC and must be within 300 seconds.
