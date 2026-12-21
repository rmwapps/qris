# Lane planning

A **lane** is one worktree, one branch, and one agent at a time. Inside a lane, tasks run
**consecutively** in the order written. Across lanes, tasks run **in parallel**. Every rule below
exists to keep the merge a `cherry-pick` instead of a conflict resolution.

## The algorithm

1. **Read the inputs.** `requirements.md` (why), `design.md` (the contract both sides of a
   cross-lane dependency agree on), `tasks.md` (the lanes). Verify with
   `python .agents/skills/specs/references/spec-check.py specs/<slug>` — it fails when two lanes
   name the same file, which is the one mistake this whole procedure exists to prevent.
2. **Chain by dependency.** If `T2` names `T1` in `Depends on:`, they share a lane, in that order.
3. **Union by file.** Two tasks naming the same path are the same lane, whatever the dependency
   graph says. A merge is per file, not per hunk: two "independent" edits to the same file in two
   lanes conflict even when they touch different functions.
4. **Sweeps last, alone.** Formatter pass, lint cleanup, version bump, index edits: one lane, after
   everything else merges. They name files every other lane may touch, so running them beside a
   lane is a guaranteed conflict.
5. **Balance.** Three or four lanes is the useful maximum on one machine: builds may serialise on a
   shared cache lock and one human reads the reports.
6. **Compute the merge order.** `spec-check.py` prints it from the cross-lane edges. A lane
   merges before every lane that depends on it. If it reports a cycle, the spec is wrong.

## Decision table

| Situation | Decision |
|---|---|
| Two tasks edit the same file | same lane, one after the other |
| `T2` depends on `T1`'s *output* | same lane |
| `T2` depends on `T1`'s *contract* (a field name, a response shape) that `design.md` fixes | different lanes; `T1`'s lane merges first |
| A task touches the version file, the index or `plans/` | its own lane, last |
| A whole-repo sweep (formatter, linter, dependency bump) | its own lane, last, never beside another |
| One task | no lane: run it yourself, verify, commit |
| Two tasks, one file each, no dependency | two lanes, in parallel — this is the case that pays |

## Sizing a task for a lane

A task is one agent's whole job. It fails when it is:

- **too wide** — more than about five files, or several layers of the same feature: split it
  vertically (one behaviour end to end) instead of horizontally (all routes, then all screens);
- **too vague** — no `Verify:` command, or a `Verify:` that cannot fail;
- **unverifiable without a database it does not have** — say so in `Notes:` so the agent reports
  "skipped" instead of inventing evidence.

If a task cannot be verified on its own branch, it belongs in the same lane as the task that makes
it observable.
