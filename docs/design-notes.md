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
- **Theme tokens use `light-dark()`.** `src/app.css` defines Tailwind `@theme inline` colors and
  `--ui-*` overrides from `:root` variables backed by `light-dark()`, and the page follows the system
  color scheme. **Why:** one token set serves both schemes and keeps UI SDK `web.css` in sync with
  Tailwind utilities. **Trap:** hardcoding light-only Tailwind colors in `App.svelte` breaks dark mode;
  check both schemes in a browser.
- **UI SDK components instead of native widgets.** `src/App.svelte` uses `Tabs`, `Select`, `Field`,
  `Input`/`InputClear`, `Switch`, `Button`, `Dialog`, and `Toast` from `@ui-sdk/svelte/*`, with
  state in Svelte 5 runes (`$state`, `$derived`). **Why:** keyboard, focus recovery, dismissal and
  ARIA come from `@ui-sdk/core`; hand-written `role=` markup drifts from that behavior. **Trap:**
  `Select` trigger shows its label in DOM content, not a native input value; tests must read its
  accessible text, not `.value`.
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
