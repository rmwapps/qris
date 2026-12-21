---
name: worktree
description: "Use when a spec (specs/<slug>/) or plans/ must run in git-worktree lanes by parallel subagents — one worker per task, every diff reviewed and merged in dependency order, owner never asked."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [worktree, lanes, parallel, subagents, merge]
    related_skills: [specs, skill-manager]
---

# Worktree

One task, one agent, one branch, one commit. Tasks sharing a file or depending on each other run
consecutively in one lane; disjoint ones run concurrently in separate worktrees. The dispatcher
owns the merge, version bump and index.

**The spec is the approval and you never ask.** `requirements.md`, `design.md` or `tasks.md`
answers it; where silent, the tree decides — apply `references/decisions.md`'s default, record it
under `Decisions:`, keep going.

Inputs: `specs/<slug>/` (why, contract, lanes) or `plans/NNN-*.md` (`Scope`, `Depends on`). One
task: run it yourself.

## Procedure

1. **Preflight** — `git status --porcelain` empty, `bun run live`, `bash scripts/check_gate.sh`
   green, `git rev-parse --short HEAD` as the base. A dirty tree or red gate is yours to fix.
2. **Lane map: computed, never approved** — read requirements and design before tasks, then
   `python .agents/skills/specs/references/spec-check.py specs/<slug>`; a failure is a spec to fix,
   not a lane to improvise. Group per `references/lanes.md`: union shared files, chain `Depends on:`,
   sweeps last, cross-lane = merge edge. Print the map and dispatch. Max four lanes.
3. **Create the lanes** — a fresh parent per run: `git worktree add -b advisor/lane-<n>
   <parent>/<n> <base>`. Install the repo's dependencies in the lane when its checks need them.
4. **One brief per task** — `references/dispatch-prompt.md`: the task verbatim, its requirements
   and design lines, and the overrides (no version bump, no index edit, no push, no formatter, no
   `memread`/`claim`), written to `<parent>/prompts/<task-id>.txt`.
5. **Launch one agent per lane** — use the harness's parallel agent tool per
   `references/parallel-agents.md`: on omp one `task` batch (item per lane naming its briefs in
   order; the brief's `cd <lane> &&` rule is mandatory since children inherit this cwd). Then wait
   or yield; completion wakes you, never poll. A child asking gets the `decisions.md` default,
   never the owner.
6. **Review each lane** — `git -C <lane> diff --stat <base>..HEAD` shows its tasks' files only;
   re-run every `Verify:` yourself — a report is a claim.
7. **Merge, then prove it** — `git cherry-pick <base>..advisor/lane-<first>` in step 2's order,
   then `bash scripts/check_gate.sh` on the merged tree. A conflict means the map was wrong: walk
   the ladder in `references/decisions.md` and record the rung. You own the bump, ticks, log and
   `bun run release`.

## Pitfalls & Edge Cases

- **Reaching for approval** — the failure this skill exists to prevent. Take the smallest
  reversible action; only a physical impossibility parks work.
- **`isolated: true` / `worktree: true` on a child** — managed workspaces auto-clean before review
  and `cherry-pick`; create lanes yourself; verify dispatcher `HEAD`/`git status` stay unchanged.
- **Rerunning after one lane failed** — relaunch restarts completed siblings in committed branches;
  dispatch the failed task alone in its lane's worktree.
- **Silence is not a stall** — a worker prints only at the end; read
  `git -C <lane> log --oneline -3`, `agent://<id>` or `history://<id>` before intervening.
- **A claim that will not clear** — `claim`/`release` key on the harness session id; clear a
  stale one with `release --id <session>`, or claim nothing in lanes. File-lock waits are normal.
- **Scope drift, a version bump, an index edit or a push** breaks the merge — forbid all four.

## Verification

- Every lane completed; every `Verify:` re-run on the lane branch; merged gate `all checks passed`;
  `tasks.md` ticked; log with SHAs, numbers, `Decisions:`; worktrees and branches removed;
  `bun run release`.

## Reference map

- `references/decisions.md` — defaults, stop conditions, conflict ladder.
- `references/lanes.md` · `dispatch-prompt.md` · `merge-and-verify.md`
- `references/parallel-agents.md` (harness dispatch, omp `task` batch, other harnesses)
