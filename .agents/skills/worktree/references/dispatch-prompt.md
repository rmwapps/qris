# The per-task brief

One file per task, written to `<parent>/prompts/<task-id>.txt`. The dispatcher spawns the lane with
a one-line assignment naming its brief file(s) in order (`parallel-agents.md`: an omp batch item, a
harness workflow stage, another harness's background agent); the brief is the executor's whole
world, and it has not seen the spec. Fill every `{{…}}`.

```text
You are a dispatched executor. One task, executed completely, inside your own git worktree; other
lanes may be running in parallel in their own worktrees, so touch nothing outside yours.

Worktree: {{lane_dir}} (branch {{branch}}, based on {{base}}). Your shell may start in the
dispatcher checkout, not here: prefix every shell command with `cd {{lane_dir}} &&` and edit files
by absolute path inside the worktree. Never write, commit or run git in the dispatcher checkout.
Spec: {{spec_dir}}/ — the task below is yours; the requirements and design lines are the parts of
the spec that bind it. Do not read or edit anything under specs/ or plans/.

## Task — {{task_id}} · {{task_title}}

{{the task's block from tasks.md, verbatim, including its Files / Depends on / Verify / Notes}}

## Requirements this task satisfies

{{for each R named by the task, its full sentence from requirements.md}}

## Design that constrains it

{{the design.md sections that decide this task's shape: the API row, the permission, the
migration number, the new strings, the components, the event payload. Quote them; do not
paraphrase.}}

## Dispatcher rules (these override anything in the spec)

1. Stay inside this task's `Files:` list. If the work needs another file, STOP and report.
2. Do NOT bump the project version, do NOT touch `plans/`, `specs/`, `memory/` or `.agents/`.
   The dispatcher owns those.
3. Do NOT push, merge, rebase or switch branches. Commit once per task on this branch only,
   message style a plain English sentence.
4. Do NOT run a formatter over files you did not edit — it rewrites unrelated code and breaks
   the merge.
5. Never print `.env` or any secret value.
6. Honour AGENTS.md and the repository's rules (visible strings, styles, warnings, dead code).
7. Run every `Verify:` command in the task and compare against its expected result. If a check
   needs a database or a live server that is not here, skip it and say so — never claim a check
   you did not run.
8. A "Blocking waiting for file lock" line is normal; wait, do not kill it.
9. Do NOT run `bun run memread`, `claim` or `release`: this worktree has its own `.agents/live/`
   and cannot see the other lanes' claims.
10. If you need a decision, do not stall: apply the smallest reversible default, or stop and put
    the question in your report. The dispatcher answers from the spec, not from the owner.
11. Apply the `ponytail` skill: smallest complete change; reuse what exists before adding; no
    unrequested dependency, abstraction or config; never cut validation, error handling, security
    or accessibility; mark shortcuts `shortcut: <limit>, <when to upgrade>`; new non-trivial logic
    leaves one small test.

When finished with each task, commit, then print one report block that starts with the line REPORT
and gives: the task id, the files you changed, each verification command with its exact result,
what you skipped, and what the reviewer must check by hand. If a STOP condition applies, commit
nothing further and report exactly what you found.
```

## Why each block earns its space

- **Task verbatim** — agents are weak at inferring, and a paraphrase of `Files:` becomes a scope
  drift.
- **Requirement sentences** — an executor that knows *why* makes the right call when a detail is
  off; one that only knows *what* improvises.
- **Design quotes** — the permission key, migration number and new strings are decided there, and
  an agent that has not read them will invent a second convention.
- **Overrides** — without them, a task literally telling the agent to bump the version guarantees a
  conflict in every lane.
- **REPORT line** — gives the dispatcher a stable thing to `grep` in `<parent>/reports/<task-id>.md`.

## Worked detail

Name the *other* lanes in the brief so the agent knows it is not alone in the repository, and
record the base commit when a task mentions a drift check — otherwise every drift check reports
the commits that happened between.
