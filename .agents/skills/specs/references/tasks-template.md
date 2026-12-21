# tasks.md — the grammar `worktree` parses

Copy to `specs/<slug>/tasks.md`. This file is read by a machine: the `worktree` skill splits it
into lanes, writes one prompt per task and runs one agent per lane. Keep the shape exactly.

## Grammar

- `## Lane <letter> — <name>` opens a lane. Everything until the next lane belongs to it.
- An optional `> Files: …` line right under a lane heading declares the lane's whole footprint;
  a task's own `- Files:` lines must be a subset of it.
- `### T<number>.<number> — <title>` opens a task. The id is what `Depends on:` names.
- Inside a task: `- Requirement:`, `- Files:`, `- Depends on:`, `- Verify:` are mandatory, in any
  order; `- Notes:` is optional and carries only what the executor cannot infer.

Rules the checker enforces (`references/spec-check.py`):

- every `R` in `requirements.md` is named by at least one task;
- every task has all four mandatory fields, and every `Files:` path exists in the repository;
- every `R` appears in `design.md`;
- two lanes never name the same file;
- every `Depends on:` id exists, no dependency cycle exists, and cross-lane edges are printed as
  the merge order the worktree skill must use.

## Lane planning (do this before writing tasks)

A lane is one worktree, one branch, one agent at a time. Group by:

1. **Dependency chain first.** If T2 needs T1's file, they are the same lane, in order.
2. **Then file-disjointness.** Two tasks that touch the same file can never be in different lanes,
   even if they "only" edit different functions — the merge is per file, not per hunk.
3. **Then balance.** Three or four lanes is the useful maximum on one machine.
4. **Whole-repo sweeps go last, alone.** Formatter pass, lint cleanup, version bump, index edit:
   one lane after everything merges, never beside another lane.

Vertical slices beat horizontal ones: "migration + route + screen for one behaviour" is one task,
whereas "all routes" + "all screens" blocks the second task on the first for no benefit.

Every task applies the `ponytail` skill: the smallest complete change, no unrequested dependency or
abstraction, shortcuts marked `shortcut: <limit>, <when to upgrade>`, and one small test for new
non-trivial logic named in `Verify:`.

## Worked example

```markdown
# Read cursor — tasks

> Base: the commit this file was written on. Every lane runs `bash scripts/check_gate.sh`
> before it claims its line green.

## Lane A — the cursor survives a reopen (parallel-safe: Lane B)
> Files: `src/chat/mod.rs`, `migrations/0107_support_read_cursor.up.sql`, `migrations/0107_support_read_cursor.down.sql`

### T1.1 — Store and read the cursor per conversation
- Requirement: R1
- Files: `migrations/0107_support_read_cursor.up.sql`, `migrations/0107_support_read_cursor.down.sql`, `src/chat/mod.rs`
- Depends on: none
- Verify: `cargo test --lib support_read` → the new tests pass, `cargo test --lib` count +2
- Notes: reuse the existing read-state column if one exists; check before adding another.

### T1.2 — Send the cursor with the thread
- Requirement: R1, R3
- Files: `src/chat/mod.rs`
- Depends on: T1.1
- Verify: `cargo test --lib support_read` → all pass
- Notes: an empty cursor must serialise as `null`, not as the epoch.

## Lane B — the screen keeps the cursor (parallel-safe: Lane A)
> Files: `web/src/routes/support/+page.svelte`, `web/src/lib/i18n/id.ts`

### T2.1 — Render the operator's place in the thread
- Requirement: R1, R2
- Files: `web/src/routes/support/+page.svelte`, `web/src/lib/i18n/id.ts`
- Depends on: T1.2
- Verify: `bun test` → passes, touched file gains no diagnostic
- Notes: add the new visible string to the translation map.

## Lane C — the gate (after A and B merge)
> Files: `Cargo.toml`, `Cargo.lock`

### T3.1 — Version bump and full gate
- Requirement: R1, R2, R3
- Files: `Cargo.toml`, `Cargo.lock`
- Depends on: T1.2, T2.1
- Verify: `bash scripts/check_gate.sh` → `all checks passed`
- Notes: follow the versioning rule in `docs/development.md`.
```

The example parses: run `spec-check.py` over it and the only failures it reports are the two
`migrations/0107_*` files, which the task is meant to create.

Lane A and Lane B overlap on **no file**, so they run at the same time. `T2.1` names `T1.2` across
lanes: that is a **merge-order** edge, not a wait — both lanes are dispatched together because
`design.md` fixes the contract (the JSON field name), so the web lane can be written against a
field that does not exist yet. The lane holding the dependency merges first. Lane C names
`Cargo.toml`, which no other lane names, which is what makes the bump safe.

A cross-lane `Depends on:` is only honest when `design.md` names the exact shape both sides agree
on. If the contract is not written down, the two tasks belong in one lane.
