# Operations

How the running system is installed, released, rolled back and recovered. Facts that can go stale
carry the date they were recorded. Read this page before anything that deletes files, changes a
database, or touches production.

## Layout

Vite SPA in `src/` (production artifact `dist/`, gitignored, rebuildable) plus Node.js Vercel
Functions at `api/entry.ts` (handshake HTML injection) and `api/qris.ts` (ENC decrypt + QRIS
fetch), with `middleware.ts` rewriting `/` to `/api/entry` before static files. ENC crypto lives
in `server/enc-auth.ts`; entry escaping in `server/entry.ts`. No database, server process, or
runtime state. Vercel secrets are `X_API_EMAIL`, `X_API_KEY`, numbered
`ENC_DECRYPTION_KEY_<n>` vars (one key per var), and optional `X_MERCHANT_ID`; upstream `?user=`
is always the decrypted `payload.idmember`, and `X-Merchant-ID` is `X_MERCHANT_ID` when non-blank,
otherwise the decrypted `payload.idmember`. Agent-loop state lives in `memory/` (committed JSON, empty until
configured) and `.agents/live/` (untracked).

## Deploying

Vercel auto-detects Vite, the `api/` directory, and root Routing Middleware:

1. Run `bash scripts/check_gate.sh` on the exact commit being deployed.
2. In Vercel, set `X_API_EMAIL`, `X_API_KEY`, one `ENC_DECRYPTION_KEY_<n>` per key (numbered from
   `_1`, each `<6-hex-color><strict-base64-secret>` with no commas), and optionally
   `X_MERCHANT_ID` as Secrets for the target environment. Do not set `VITE_*` or expose them to
   the client.
3. Deploy the commit (Git integration or `vercel deploy` after `vercel link`). Vercel builds with
   `npm run build`, serves `dist/`, deploys `api/entry.ts` as `/api/entry` and `api/qris.ts` as
   `/api/qris`, and runs `middleware.ts` on `/`. `vercel.json` includes `dist/index.html` in the
   `api/entry` function bundle.
4. Smoke-test: call `/` with `Authorization: ENC ...` and confirm the HTML contains an injected
   `daily-checkin-auth` meta (not the placeholder) with `Cache-Control: no-store`; call `/api/qris`
   with a valid header and verify `200`, expected theme color, and QR image; open the SPA through
   the handshake in a browser and check both schemes plus ~390px width with no console errors.
   Opening `/` without a header (or with a `401` / upstream lookup `502` from `/api/qris`) serves
  the "Belum terdaftar" state with the **Daftar QRIS** link in a new tab; opening the QR image and
  going back (or reloading) renders the tab's cached `localStorage` payload without re-calling
  `/api/qris`, an entry untouched for 6 days is removed, and another valid account gets its own
  cache entry keyed by idmember. Hold or tap the heading five times to reveal developer metadata.

Environment variable changes require a redeploy/new deployment to take effect.

## Rollback

Redeploy the previous deployment from Vercel or revert the commit and redeploy. No schema or data
migration is attached; repository changes are reversible with git.

## Backups

Source and committed memory live in git. `.env` / `.env.local` are untracked; back up the Vercel
secret values in the team's secret store. The functions have no persistent runtime data.

## Destructive commands

- `rm -rf dist node_modules` — safe, both are rebuilt by `npm install` / `npm run build`.
- `git reset --hard`, `git clean -fdx` — discard local work, including `.env` and `.agents/live/`
  claims; check `bun run live` and confirm no other session is active first.
- Never commit `.env`, `.env.local`, or `.agents/live/` (ignored by `.gitignore`).

## Observability and smoke tests

The functions return no-store responses and log nothing sensitive; upstream failures surface as
`502`, invalid/expired ENC headers as `401`, and missing/invalid server configuration as `500`,
each with a safe `reason` code. Normal UI shows plain copy; the developer panel (unlocked by
holding the heading or tapping it five times) shows meta state, header scheme/length, page path,
API status/reason, theme color, and auth date—never raw header/token/secrets. Local proof:
`bash scripts/check_gate.sh` green, `bun test tests` for ENC/API/entry behavior, and browser
verification of the hidden developer gesture plus mocked `/api/qris` states. There is no database
or production telemetry.

Memory commands (`bun run memread`/`memwrite`) require `MEMORY_EMBED_*` in `.env`; without them they
exit 1 by design.
