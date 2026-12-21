# Operations

How the running system is installed, released, rolled back and recovered. Facts that can go stale
carry the date they were recorded. Read this page before anything that deletes files, changes a
database, or touches production.

## Layout

Client-only Vite SPA. Source lives in `src/` with `index.html`; the production artifact is `dist/`
(gitignored, rebuildable). There is no server process, database, or runtime state. Agent-loop state
lives in `memory/` (committed JSON, empty until configured) and `.agents/live/` (untracked).

## Deploying

No deploy target is configured yet. When one is chosen:

1. Run `bash scripts/check_gate.sh` on the exact commit being deployed.
2. Build with `npm ci && npm run build`.
3. Publish the contents of `dist/` to the static host.
4. Smoke-test with `npm run preview` and a browser check of the workspace (tabs, save toast) with
   an empty console.

## Rollback

Redeploy the previous `dist/` artifact or rebuild the previous commit with `npm ci && npm run build`.
No data or schema is attached to a deployment.

## Backups

Source and committed memory live in git; push to a remote once one exists. `.env` is untracked and
must be backed up by its owner if the embedding key is not stored elsewhere. No runtime data to back up.

## Destructive commands

- `rm -rf dist node_modules` — safe, both are rebuilt by `npm install` / `npm run build`.
- `git reset --hard`, `git clean -fdx` — discard local work, including `.env` and `.agents/live/`
  claims; check `bun run live` and confirm no other session is active first.
- Never commit `.env` or `.agents/live/` (both are ignored by `.gitignore`).

## Observability and smoke tests

Local proof: `bash scripts/check_gate.sh` is green, `npm run dev` serves the page, and the browser
console has no errors while exercising the workspace. There is no production telemetry or logging.

Memory commands (`bun run memread`/`memwrite`) require `MEMORY_EMBED_*` in `.env`; without them they
exit 1 by design.
