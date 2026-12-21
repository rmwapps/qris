# Dispatching lanes to parallel agents

One subagent per lane; the lane's tasks run sequentially inside that agent, in brief order. Pick the
parallel-agent tool the running harness offers — the lane plan, briefs, review and merge are the
same in every harness.

## Common rules

- **One batch, one call.** Spawn every lane in one message so they run concurrently; four lanes
  maximum. Never spawn one agent per task: two tasks of one lane must not run at once.
- **The brief is the agent's whole world.** The spawn prompt only names the brief file(s) in order:
  "Read your briefs at `<parent>/prompts/<task-id>.txt` then ... in full, in that order, and execute
  each as your entire task. Do not read or edit anything under specs/ or plans/." Briefs carry the
  task, its requirements and design lines, and the worktree path. `<parent>` is the absolute
  per-run directory from step 3 (forward slashes, e.g. `C:/lanes`).
- **One task, one commit.** The lane agent commits each brief's task on the lane branch, message a
  plain English sentence, and prints a `REPORT` block per task.
- **Lane agents may not start in their worktree.** A non-isolated subagent inherits the dispatcher's
  cwd (the main checkout), so the brief's rule — every shell command starts `cd <lane> &&` and
  edits use absolute paths under `<lane>` — is mandatory. After the lanes settle, confirm the
  dispatcher's `git rev-parse --short HEAD` is still `base` and `git status --porcelain` is empty;
  if not, a lane leaked into this checkout: stop and inspect, do not reset blindly.
- **Never poll.** Launch, then block on the jobs (`wait` tool) or yield; completion wakes the
  dispatcher.
- **A failed lane task is re-dispatched alone**, as a fresh agent in that lane's worktree naming
  the failure path; never rerun the whole batch.

## omp: one `task` batch

omp's `task` tool is the parallel agent tool. Spawn all lanes as one `tasks[]` batch; each item is
an independent background job and its full final output is saved at `agent://<name>`. Use CamelCase
lane names (`LaneApi`, `LaneWeb`) — they become the agent ids.

```json
{
  "context": "You are a dispatched lane worker: execute the brief file(s) your assignment names, in order, one commit per task, inside the worktree named in them. Your shell may start in the dispatcher checkout: prefix every shell command with `cd <worktree> &&` and edit files by absolute path inside the worktree; never run git in or modify the dispatcher checkout. Other lanes run in parallel in their own worktrees.",
  "tasks": [
    {
      "name": "LaneApi",
      "task": "Read your briefs at <parent>/prompts/T1.1.txt then <parent>/prompts/T1.2.txt in full, in that order, and execute each as your entire task. Do not read or edit anything under specs/ or plans/.",
      "solutionSpace": "one fix: task specified, files and Verify lines given"
    },
    {
      "name": "LaneWeb",
      "task": "Read your brief at <parent>/prompts/T2.1.txt in full and execute it as your entire task. Do not read or edit anything under specs/ or plans/.",
      "solutionSpace": "one fix: task specified, files and Verify lines given"
    }
  ]
}
```

- Omit `agent` (the default `task` worker); pass it only when the lane needs a specialist agent.
- Do not set `isolated: true` or rely on managed worktrees: the dispatcher creates the lanes and
  needs them for review and `cherry-pick`. Omit model/budget caps on mutation workers.
- If `task.batch` is off in this session, issue one flat `task` call per lane in the same message,
  inlining the shared context in each `task`.

### Watching and steering (omp)

- Full final output is `agent://<LaneName>`; the live transcript is `history://<LaneName>`.
- Results auto-deliver as async jobs. To block, use the `wait` tool; never sleep or poll.
- Message a live or parked child with `write agent://<LaneName>` (revives a parked one); cancel a
  running job through `proc://<jobId>/kill` with empty content.
- A child asking for a decision gets the `references/decisions.md` default, never the owner.
- If a lane stops with a STOP or a question in its report, apply the table's default and
  re-dispatch the remaining brief alone in that worktree.

## Other harnesses

Spawn one background agent process per lane with the lane worktree as its working directory (e.g.
`omp -p --cwd <lane>` or an equivalent CLI agent), give each the same brief-list prompt, redirect
its output to `<parent>/reports/<lane>.md`, then wait on the jobs. Never use a harness's managed
worktree flag; keep the dispatcher-created worktree.
