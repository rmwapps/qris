# QRIS URL — Code Style and Standards

This repository runs a closed loop: memory before reading, claims before editing, skills for
procedures, specs for features, worktree lanes for parallel work, docs for rules and rationale.
Every change leaves the loop truer than it found it.

## Memory: Look It Up Before You Read Anything

Memory is consulted on essentially every run: before the first file read, run
`bun run memread "<what you are about to do>"`. One offline command over JSON in `memory/`, so
looking is never expensive enough to skip, and a hit is a constraint until the source contradicts
it. Record a durable fact the moment you learn it with `bun run memwrite "<fact, with the reason>"`,
correct a wrong memory with `bun run memedit` instead of adding a second, and name it in the turn's
receipt. The `memory` skill has the shape and the pitfalls.

## Parallel Sessions Share This Directory

Another agent may be editing this checkout while you work: one `git` index, one working tree, so
their writes land inside your diff. A change you did not author is never "not mine, ignored".

1. `memread` first. Read and plan freely — another session's claim only stops writes. Before you
   edit, `bun run claim "<globs>" "the task"` — e.g. `bun run claim "src/*.rs, migrations/" "the task"`.
   An overlapping claim waits up to 5 minutes for the holder to `release`, then registers and
   returns; if the command backgrounds, keep reading and `wait` before editing. If it times out it
   exits 1 with `OVERLAP (same paths)`: do not edit those files, name the holding session and
   stop. `ADJACENT (same folder)` means read their claim and note, then continue.
2. `bun run release "<one line: what landed>"` when you hand back, so the next session reads it.
   Claims stick until released (no idle expiry); a claim whose owning harness process on this host
   is gone is pruned automatically, and `bun run release --id <session> "<reason>"` clears a dead
   claim from a harness that exported no owner pid.
3. When a file moved under you, `bun run live` and name the session that claims it — never
   silently adopt, revert or ignore someone else's change.

Claims are local and untracked (`.agents/live/`), so they never become a commit or a conflict.

## Skill Index

Read the matching `.agents/skills/<name>/SKILL.md` before acting in its area.

|Skill|Path|Trigger / Purpose|
|---|---|---|
|`memory`|`.agents/skills/memory/SKILL.md`|writing or reading agent memory (`memread`/`memwrite`), deciding memory vs skill vs AGENTS.md|
|`skill-manager`|`.agents/skills/skill-manager/SKILL.md`|creating, patching, compacting, retiring a skill; keeping this index true|
|`specs`|`.agents/skills/specs/SKILL.md`|a feature request that needs a spec: `specs/<slug>/` requirements, design, tasks|
|`worktree`|`.agents/skills/worktree/SKILL.md`|running a spec's tasks in parallel git-worktree lanes|
|`ponytail`|`.agents/skills/ponytail/SKILL.md`|the smallest complete change on any coding task; levels lite/full/ultra|
|`ponytail-review`|`.agents/skills/ponytail-review/SKILL.md`|review a change: bugs, security, load, tests, speed, lean|
|`ponytail-audit`|`.agents/skills/ponytail-audit/SKILL.md`|audit the whole repo, ranked, one-shot|
|`ponytail-debt`|`.agents/skills/ponytail-debt/SKILL.md`|harvest `shortcut:` comments into a debt ledger|
|`ui-sdk`|`.agents/skills/ui-sdk/SKILL.md`|building or changing any interface that uses `@ui-sdk/*` components|

Project skills go in the same table, one row each, path resolving to a real directory.

## Autonomous Learning & Skill Loop

1. **Recall First**: before any multi-step task, debugging session or domain workflow, run
   `bun run memread "<the task>"`, then check the Skill Index above and read the matching skill.
2. **Crystallize New Workflows**: after a task that took more than 3 tool calls, a non-obvious error
   or an undocumented workflow, create `.agents/skills/<topic>/SKILL.md` from the `skill-manager`
   template and add it to `## Skill Index`.
3. **Patch Stale Skills**: when a skill's command, flag or edge case is wrong, patch that `SKILL.md`
   with the working fix once resolved — the code wins over the skill, and a file near the ceiling is
   not exempt.
4. **Codify Corrections into `AGENTS.md`**: when the user corrects code, tooling or architecture —
   or you find an invariant — merge the rule into this file.
5. **Bounded Memory Hygiene**: never append chronological logs or duplicate rules; consolidate in
   place, offload playbooks into skills, record durable facts with `bun run memwrite`.
6. **Skill Size Ceiling**: **4,500 characters** per `SKILL.md` is a ceiling, never a target;
   `description` under 1,024. Measure with `LC_ALL=C.UTF-8 wc -m` after every edit. Offload depth to
   `references/<topic>.md`.

## Development Docs: Rules, Operations, Rationale

- `docs/development.md` — rules: toolchain, verification gate, versioning, migrations, git workflow.
  Read before the first commit.
- `docs/operations.md` — install, deploy, rollback, backups, destructive commands, smoke tests.
  Read before anything that deletes files or touches production.
- `docs/design-notes.md` — why shipped features are the way they are.

**Precedence when a page and the tree disagree** — the tree wins, and the page is fixed in the same
commit. Order: the code, then this file, then `docs/`, then `.agents/skills/`, then memory. Specs
under `specs/` are contracts while they execute; memory is recalled by similarity and supplements
the pages, never replaces one.

## Code Generation Rules — Ponytail

Take the `ponytail` skill's ladder before writing code; read every place the change must reach
(callers, tests, fixtures, config, exports). **The smallest complete change wins:**

1. Does it need to exist? Skip features, options and flexibility nobody asked for; name them in one line.
2. Already in this codebase (a helper, component, service, pattern)? Use it the way the code around it does.
3. Standard library or platform feature? Use it; a house component beats a native widget.
4. An installed dependency? Use it. Never add a dependency for a few lines.
5. Can it be one line a reader gets at a glance? One line.
6. Otherwise: the minimum code that works.

- Lazy about the solution, never about the change: finish callers, tests and fixtures your change breaks.
- No abstraction, wrapper, option, config or "for later" code nobody asked for; deletion beats
  addition; keep the structure the codebase already has; shortest working diff once complete.
- Bug fix: grep every caller, then fix the root cause once in the shared code.
- Comment only the why the code cannot show, in one line; a known shortcut gets
  `shortcut: <the limit>, <when to upgrade>`.
- Between equal-size options, take the one correct on edge cases.
- Lazy code without its check is unfinished: new non-trivial logic (branch, loop, parser, money,
  security, new script/app) leaves one small test or assert-based self-check. Trivial changes need none.
- Never cut: trust-boundary validation, error handling that prevents data loss, security,
  accessibility, hardware calibration, anything the user asked for.
- End a coding reply with one or two lines: what you skipped or did not check, and any risk.
- Review with `ponytail-review`, audit the whole repo with `ponytail-audit`, list deferred shortcuts
  with `ponytail-debt`.

**NO FUTURE/TODO CODE**

- Only generate code that is immediately used and requested.
- No placeholder functions, structs or modules for "future use"; no `TODO` comments; no feature
  that was not requested.

**NO UNUSED CODE SUPPRESSION**

- Never suppress dead-code or unused warnings (`#[allow(dead_code)]`, `// eslint-disable`, `# noqa`
  for unused symbols); never prefix variables with `_` to silence them.
- If code is unused, remove it instead of suppressing the warning.

## Behavioral Guidelines

- **Think, then keep it small.** State assumptions, present competing interpretations instead of
  choosing silently, and push back when a simpler approach exists; no abstraction for single-use
  code, no unrequested configurability.
- **A spec is pre-approval.** Asking happens while the spec is written, never after. Once
  `specs/<slug>/` exists and `spec-check.py` prints `ok`, everything in it is settled: read it,
  decide from it, record the decision, execute — unattended if that is the run.
- **Surgical changes.** Do not improve adjacent code or refactor what is not broken; match the
  existing style and remove only the orphans your change created.
- **Goal-driven.** Turn the task into something verifiable and loop until it passes; state a plan
  with a check per step. No new documentation files; comments only where needed.

## Verification

- The gate is `bash scripts/check_gate.sh`; a change may not add to its failures. Run it after the
  last edit; a change that keeps behaviour needs only the project's static check, a behaviour change
  needs the tests of the changed code and its callers, and every edge case the request names must
  be run — reasoning is not evidence.
- Every check runs in seconds on the code in question alone: its tests and its callers', a
  micro-benchmark, a scaled-down input — never the whole suite when a narrower check answers.
- Report only verification actually run; label unobserved claims as inference.

## Code Review Checklist

- [ ] No TODO or placeholder code; no dead-code suppression, no underscore variables; everything used.
- [ ] Assumptions stated, tradeoffs surfaced, success criteria verified, changes surgical.
- [ ] Memory consulted (`bun run memread`) and updated if durable; matching skill read; every skill
      or docs page made stale updated; touched `SKILL.md` ≤ 4,500 chars (`wc -m`).
- [ ] Ponytail pass: every line needed, no unrequested abstraction or dependency, shortcuts marked
      `shortcut: <limit>, <when to upgrade>`, new non-trivial logic has one small test.
- [ ] `bash scripts/check_gate.sh` green after the last edit.
- [ ] Both `bun run live` (no unclaimed conflict) and `bun run release` done on hand-back.

## Project Rules

- **Stack.** Vite 8, Svelte 5 (runes mode only: `$state`, `$derived`, `$props`), TypeScript,
  Tailwind CSS v4 via `@tailwindcss/vite`, and UI SDK (`@ui-sdk/svelte` + `@ui-sdk/core`, beta).
  `src/App.svelte` is the QRIS display; `api/entry.ts` injects the handshake meta into the built
  shell via `middleware.ts` on `/`, and `api/qris.ts` (`GET /api/qris`) imports pure ENC crypto
  from `server/enc-auth.ts`. No database or state.
- **Commands.** `npm run dev`, `npm run check` (svelte-check + tsc, includes `api/` and `server/`),
  `npm run build`, `npm run preview`. Bun 1.4 is used for the Epimetheus scripts (`mem*`, `claim`,
  `live`, `release`) and tests; app packages use npm. `npm run dev` serves only the SPA; use
  `npx vercel dev` for local `/api/qris`.
- **Styling.** Global CSS lives in `src/app.css` and follows the Hallmark **Dose** structure
  (Schibsted Grotesk / Instrument Sans / DM Mono, label-on-tray; no page header) over cool
  neutral surfaces, with a key-driven accent and the Hallmark stamp + critique on the first two
  lines. Keep UI SDK imports in this order: `@import "@ui-sdk/core/layer.css";` first, then
  `@import "tailwindcss";`, then `@import "@ui-sdk/core/web.css" layer(components);`. Tokens are
  declared in `:root` with `light-dark()`; both color schemes must stay legible. The API's
  `theme.color` drives `.qr-themed` via inline `--key-accent`: `--accent`, `--accent-deep`,
  `--accent-ink`, `--page-bg`, `--surface-bg`, `--label-bg`, `--rule`, `--heading`, and
  `--label-heading` are derived from it, and `App.svelte` picks readable ink per accent
  (`data-accent-ink`). The QR label must stay large and dominant, its frame must follow the
  image's natural aspect ratio (no fixed square crop or letterbox), and tray/label/image radii
  must stay concentric (`--qr-label-radius` subtracts tray padding, `--qr-image-radius` subtracts
  frame padding); keep focus rings on `--color-focus` and never put the dynamic accent on body
  text. The loading state, a still-pending remote QR image, and the unregistered ("Belum
  terdaftar") state show the compressed `public/qris-placeholder.webp` (832×1171) placeholder in
  the same QR label, sized by its natural aspect ratio so the frame never collapses thin.
- **ENC entry point.** `api/qris.ts` decrypts the `Authorization: ENC ...` header exactly per
  `enc-authorization-decryption.md`: verify HMAC-SHA3-512 before AES-256-CBC, RSA-OAEP SHA-1,
  enforce the 300-second Asia/Jakarta (WIB, UTC+7) timestamp window, never log or return the
  header, secrets, decrypted token, or raw upstream body. Always send the decrypted
  `payload.idmember` as upstream `?user=`; send `X_MERCHANT_ID` when non-blank as upstream
  `X-Merchant-ID`, otherwise the decrypted `payload.idmember`; `X_API_EMAIL`, `X_API_KEY`,
  numbered `ENC_DECRYPTION_KEY_<n>` vars (one `<6-hex-color><strict-base64-secret>` per var, no
  commas; lowest-numbered HMAC match wins), and optional `X_MERCHANT_ID` are server-only Vercel
  secrets. Responses are `Cache-Control: no-store`; expose only whitelisted result fields,
  reseller code, date, and theme color.
- **SPA auth + UI.** Parent navigation to `/` carries `Authorization: ENC ...`; `middleware.ts`
  rewrites root to `api/entry.ts`, which escapes/injects it into the
  `<meta name="daily-checkin-auth">` placeholder (`__DAILY_CHECKIN_AUTH__`) with `no-store`, and
  decrypts valid auth to inject `payload.idmember` into the
  `<meta name="daily-checkin-account">` placeholder (`__DAILY_CHECKIN_ACCOUNT__`).
  `src/App.svelte` treats missing/placeholder as absent, validates and caches whitelisted QRIS
  payloads (including theme color) in `localStorage` under `qris-payloads` as a map keyed by
  `idmember` (`payload.reseller_code`); each entry is `{payload,lastUsedAt}` with a 6-day sliding
  inactivity TTL. With meta auth and account present, a valid cache for that account renders
  without `/api/qris` and refreshes `lastUsedAt`; a cache miss for an authenticated account calls
  `/api/qris`. Without meta auth (back/reload), the app uses the tab-scoped `qris-last-account`
  (falling back to the newest valid cache) so the previous account still renders. Expired/invalid
  entries are removed, and legacy `qris-payload` migrates into the map. Never store the ENC
  header/token; persistent storage holds only validated whitelisted payloads. Normal UI presents
  the user's QRIS and shows no ENC, lookup, or
  developer metadata; auth failures (missing/placeholder header, `401`, or upstream lookup `502`)
  show a "Belum terdaftar" state with a **Daftar QRIS** button opening
  `https://portalmitra.akunqu.com/api/qris-pendaftaran/c9411d6beac6b676955c6e92f25405840afe/?newbrowser=ok`
  in a new tab. Other error copy stays plain; the hidden developer panel (meta state,
  scheme/length, page path, API status/reason, theme color, auth date) unlocks by holding the
  heading or tapping it five times, never showing raw header/token. Show loading/error/retry/
  success states with the QRIS image; use UI SDK `Button` for retry, register, and image-link
  actions. The QR image link appends `?newbrowser=ok` and opens in a new tab.
- **UI SDK.** Use UI SDK parts instead of hand-rolled ARIA widgets (currently `Button` for retry,
  register, and image-link actions). Before using ui-sdk, follow the `ui-sdk` skill and read
  `node_modules/@ui-sdk/svelte/docs/llms.txt`; style parts through `data-slot`, state attributes,
  and class hooks. Never replace the image-link `render` snippet with a plain anchor.
- **UI verification.** A visible UI change is verified in a real browser: both color schemes, a
  desktop width and ~390px mobile with no horizontal overflow, and an empty console error list.
  Verify the missing-auth/401/502 registration state, the hidden developer metadata gesture, and
  the seeded meta-tag auth path against a mocked `/api/qris` when real secrets are absent. Run
  `bun test tests` for ENC/API/entry behavior.
- **Memory configuration.** `.env` is untracked; copy `.env.example` and set `MEMORY_EMBED_*`
  (endpoint, model, API key) before using `bun run memread`/`memwrite`. Without a model every memory
  command exits 1 — a setup error, not an empty store.
- **Existing docs.** `enc-authorization-decryption.md` describes the backend `ENC` header protocol;
  leave it untouched unless a task concerns that protocol.
