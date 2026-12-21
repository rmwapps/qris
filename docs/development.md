# Development rules and workflow

How work lands in this repository. These rules bind people and agents alike. Procedures live in
the repository's skills under [`.agents/skills/`](../.agents/skills); `AGENTS.md` tells agents
which one to load. Facts that can go stale carry the date they were recorded.

## Ground rules

- **Stack and style.** Vite 8 + Svelte 5 runes + TypeScript + Tailwind CSS v4 + UI SDK
  (`@ui-sdk/svelte`, `@ui-sdk/core` beta), plus a Node.js Vercel Function in `api/qris.ts` with
  shared crypto helpers in `server/`. Visible surfaces use the tokens in `src/app.css` and UI SDK
  parts from `@ui-sdk/svelte/*`, styled with Tailwind utilities and state attributes; never
  hand-roll ARIA widgets (`role="dialog"`, `role="tablist"`, etc.).
- **One gate.** `bash scripts/check_gate.sh` runs everything a change must pass, in the order that
  fails fastest: `npm run check`, `npm run build`, then `bun test scripts/memory scripts/live tests`.
  It is the only definition of green; a change may not add to its failures.
- **Loop first.** Before reading, `bun run memread "<task>"`; plan freely, then before editing
  `bun run claim "<globs>" "<task>"` (waits up to five minutes for an overlapping claim, then
  exits 1 with `OVERLAP (same paths)`); on hand-back, `bun run release "<what landed>"`. Memory
  holds durable facts and their reasons, not work logs or secrets.
- **Ponytail.** Smallest complete change: reuse before adding; no unrequested dependency,
  abstraction or option; mark shortcuts `shortcut: <limit>, <when to upgrade>`; review with
  `ponytail-review`; ledger deferred shortcuts with `ponytail-debt`.

## Toolchain

Recorded 2026-12-21: Node 26.5.1, npm 10.9.2, Bun 1.4.3, Vite 8.4.x, Svelte 5.61.x, TypeScript 6.0.x,
Tailwind CSS 4.3.x, UI SDK 0.1.0-beta.26.

| Task | Command |
| --- | --- |
| Dev server | `npm run dev` (SPA only, default http://localhost:5173) |
| Full-stack dev | `npx vercel dev` (Vercel CLI login; serves `api/qris.ts`) |
| Type/static check | `npm run check` (`svelte-check` + `tsc -p tsconfig.node.json`, includes API/server) |
| Production build | `npm run build` (outputs `dist/`) |
| Preview build | `npm run preview` |
| Gate | `bash scripts/check_gate.sh` |
| API/ENC tests | `bun test tests` |
| Loop tests only | `bun test scripts/memory scripts/live` |

- **Agent memory** (`scripts/memory/mem.ts`): `bun run memwrite`, `memread`, `memedit`,
  `memdelete`. Configuration is `MEMORY_EMBED_*` in `.env`; without `MEMORY_EMBED_MODEL` every
  command refuses rather than pretending the store is empty. Vectors live beside the text in
  `memory/<stamp>-<sha6>.json`, so a clone searches offline.
- **Parallel sessions** (`scripts/live/live.ts`): `claim`, `live`, `release` and `release --id
  <session>`; state lives in the untracked `.agents/live/`. Claims stick until released, a claim
  whose owning harness process on this host is gone is pruned automatically, and an overlapping
  `claim` waits `LIVE_WAIT_SEC` (300s) before exiting 1. `LIVE_TTL_MIN > 0` restores an idle expiry.
- **Platform.** Windows with Git Bash: pass absolute paths to Bun as `E:/...` or `C:/...`, not
  `/e/...`. Browser checks run against the Vite dev server (help: `npm run dev -- --port 5183`).
- **Vercel Function secrets.** `X_API_EMAIL`, `X_API_KEY`, numbered
  `ENC_DECRYPTION_KEY_<n>` vars (one `<6-hex-color><strict-base64-secret>` per var, no commas),
  and optional `X_MERCHANT_ID` are server-only; upstream `?user=` is always the decrypted
  `payload.idmember`, and upstream `X-Merchant-ID` is `X_MERCHANT_ID` when non-blank, otherwise
  decrypted `payload.idmember`. Never log or return the Authorization header,
  brand secrets, decrypted token, or upstream raw body.
 - **Entry handshake.** `middleware.ts` rewrites `/` to `api/entry.ts` before static files;
   `api/entry.ts` injects the request `Authorization` into the `__DAILY_CHECKIN_AUTH__` meta
   placeholder and decrypts valid auth to inject `payload.idmember` into the
   `__DAILY_CHECKIN_ACCOUNT__` meta placeholder (HTML-escaped, `Cache-Control: no-store`). The SPA
   caches validated QRIS payloads in `localStorage` under `qris-payloads` keyed by `idmember`
   (`{payload,lastUsedAt}` entries, 6-day inactivity TTL). A matching authenticated account renders
   its cache without `/api/qris`; unknown/invalid accounts call the API, and no-auth back/reload
   uses the tab-scoped `qris-last-account` or newest valid cache. Expired/invalid entries are
   removed and legacy `qris-payload` is migrated; the ENC header is never stored. `npm run
   dev`/`npm run preview` do not run middleware/functions, so they show the "Belum terdaftar"
   registration state; unlock developer metadata by holding the page heading or tapping it five
   times. Use `npx vercel dev` or a deployment for the handshake.
 - **Vercel Node imports.** Relative imports inside `api/*.ts` must use the compiled `.js`
   extension (`../server/entry.js`), because `@vercel/node` emits native Node ESM per file.
   `.ts` specifiers work in Bun/tsc but crash the deployed function before its handler.

## Workflow

1. **Small change:** edit, run the gate, commit, update skill/docs/memory if the change made one stale.
2. **Feature over three files or one session:** `specs` skill — write
   `specs/<slug>/{requirements,design,tasks}.md` until
   `python .agents/skills/specs/references/spec-check.py specs/<slug>` prints `ok`, then hand the
   tasks to the `worktree` skill, which runs one subagent per lane in its own worktree, reviews
   every `Verify:`, merges in the printed order and runs the gate on the merged tree.
3. **After every merge:** tick `tasks.md`, append the execution log with SHAs and real numbers,
   fix stale docs in the same commit, and write a memory only for a fact no file states.

Migrations: none. There is no database or persisted schema; the Vercel Function is stateless.

Versioning: `package.json` starts at `0.0.0`; while pre-1.0 bump patch for fixes and minor for
visible features, and keep `package-lock.json` in the same commit.

## Verification

- Run `bash scripts/check_gate.sh` after the last edit; never yield a code change unverified.
- A change that keeps behaviour needs the project's static check. A behaviour change needs the
  tests of the changed code and its callers. Every edge case the request names must be run.
- UI changes: verify the actual surface in a real browser in light and dark schemes and at a
  ~390px viewport; check the console has no errors.
- New tests only on request or for edge cases; keep them deterministic and isolated.
- Delete throwaway scripts after the smoke proof. Docs/changelog only when user-visible behaviour
  changed, in the repository's own wording.
