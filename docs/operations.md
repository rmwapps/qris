# Operations

How the running system is installed, released, rolled back and recovered. Facts that can go stale
carry the date they were recorded. Read this page before anything that deletes files, changes a
database, or touches production.

## Layout

Vite SPA in `src/` (production artifact `dist/`, gitignored, rebuildable) plus one Node.js Vercel
Function at `api/qris.ts`, importing ENC crypto helpers from `server/enc-auth.ts`. No database,
server process, or runtime state. Vercel secrets are `X_API_EMAIL`, `X_API_KEY`,
`ENC_DECRYPTION_KEYS`, and optional `X_MERCHANT_ID`; the upstream `X-Merchant-ID` is
`X_MERCHANT_ID` when non-blank, otherwise the decrypted `payload.idmember`. Agent-loop
state lives in `memory/` (committed JSON, empty until configured) and `.agents/live/` (untracked).

## Deploying

Vercel auto-detects Vite and the `api/` directory:

1. Run `bash scripts/check_gate.sh` on the exact commit being deployed.
2. In Vercel, set `X_API_EMAIL`, `X_API_KEY`, `ENC_DECRYPTION_KEYS`, and optionally `X_MERCHANT_ID`
   as Secrets for the target environment. Do not set `VITE_*` or expose them to the client.
3. Deploy the commit (Git integration or `vercel deploy` after `vercel link`). Vercel builds with
   `npm run build`, serves `dist/`, and deploys `api/qris.ts` as `/api/qris`.
4. Smoke-test: run `npx vercel dev` locally or call the preview URL with a valid ENC header and
   verify `200`, `Cache-Control: no-store`, the expected theme color, and the QR image; open the
   SPA with the handshake meta tag in a browser and check both schemes plus ~390px width with no
   console errors.

Environment variable changes require a redeploy/new deployment to take effect.

## Rollback

Redeploy the previous deployment from Vercel or revert the commit and redeploy. No schema or data
migration is attached; repository changes are reversible with git.

## Backups

Source and committed memory live in git. `.env` / `.env.local` are untracked; back up the Vercel
secret values in the team's secret store. The function has no persistent runtime data.

## Destructive commands

- `rm -rf dist node_modules` — safe, both are rebuilt by `npm install` / `npm run build`.
- `git reset --hard`, `git clean -fdx` — discard local work, including `.env` and `.agents/live/`
  claims; check `bun run live` and confirm no other session is active first.
- Never commit `.env`, `.env.local`, or `.agents/live/` (ignored by `.gitignore`).

## Observability and smoke tests

The function returns no-store JSON and logs nothing sensitive; upstream failures surface as generic
`502`, invalid/expired ENC headers as `401`, and missing server configuration as `500`. Local proof:
`bash scripts/check_gate.sh` green, `bun test tests` for ENC/API behavior, and browser verification
of the SPA with a mocked or real `/api/qris`. There is no database or production telemetry.

Memory commands (`bun run memread`/`memwrite`) require `MEMORY_EMBED_*` in `.env`; without them they
exit 1 by design.
