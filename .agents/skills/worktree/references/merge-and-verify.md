# Merge, prove, record, clean up

The dispatcher does this. A lane never merges itself, bumps the version, ticks the spec or pushes.

## 0. Before any lane exists

```sh
git status --porcelain          # empty; a lane diff must be yours alone
bun run live                    # someone else's claim changes the plan
bash scripts/check_gate.sh      # green, so a lane's red is attributable
git rev-parse --short HEAD      # the base every lane branch starts from
```

Record the base: every later command uses it, and the execution log names it.

## 1. Review a finished lane

```sh
git -C <parent>/<lane> log --oneline <base>..HEAD
git -C <parent>/<lane> diff --stat <base>..HEAD
```

- Every path must appear in that lane's tasks' `Files:` lists. A path that does not is scope drift:
  read the diff before merging, and reject the commit if it is unrelated.
- No version file, `plans/`, `specs/`, `memory/` or `.agents/` in the stat.
- Re-run each task's `Verify:` on the lane branch yourself. An agent's report is a claim.
- Run a `ponytail-review` pass on the lane diff: every path in scope, every line needed, no
  unrequested dependency or abstraction, shortcuts marked `shortcut: <limit>, <when to upgrade>`,
  and risky logic has a test.
- Read the lane's `REPORT` blocks — `agent://<LaneId>` on omp, or
  `<parent>/reports/<task-id>.md` from another harness: skipped checks, STOP findings, anything it
  wants a human to see. Every lane agent must have completed without error, and the dispatcher's
  own `HEAD` and `git status` must be unchanged.

## 2. Merge in the printed order

```sh
git checkout <default-branch>
git cherry-pick <base>..advisor/lane-<first>
git cherry-pick <base>..advisor/lane-<next>
```

`cherry-pick` keeps history linear and fails loudly instead of silently merging wrong. **A conflict
means the lane map was wrong** — two lanes named one file. Stop, do not hand-resolve: work out which
lane should own the file, re-run that task in the other lane, and merge again.

## 3. The dispatcher's own edits

After the merges, and only then:

- The project version bump follows `docs/development.md`; do not invent a rule mid-run.
- `tasks.md`: tick `- [ ]` → `- [x]` for every task that is now true, and only those.
- The execution log, appended to `tasks.md` (or to the spec's `README.md` if it has one):

  ```markdown
  ## Execution log — <date>

  | Lane | Tasks | Commits |
  |---|---|---|
  | api | T1.1 → T1.2 | 8b6ea71, 09032bc |

  - Merged `7392ab1..1227bb4`, no conflicts.
  - `bash scripts/check_gate.sh` → all checks passed.
  - Skipped by design: the live integration check (no service on this machine).
  ```

- `bun run release "<one line: what landed>"`.

## 4. Prove the merged tree

```sh
bash scripts/check_gate.sh     # the one command; only its "all checks passed" proves the merge
```

If it fails, the failure is in the merge, not in a lane: `git log --oneline <base>..HEAD` and the
gate's own output say which commit.

Then, if the spec shipped something user-visible: refresh the README / docs the change touched, and
follow `docs/operations.md` for deploy steps.

## 5. Clean up

```sh
git worktree remove "<parent>/<lane>" --force
git cherry <default-branch> advisor/lane-<name>   # every lane commit must print '-' (already applied)
git branch -D advisor/lane-<name>                 # -D, by name: cherry-pick rewrote the SHA, so -d refuses
```

`git branch -d` cannot work after a `cherry-pick` merge: the lane's commits have different SHAs on
the default branch, so git reports "not fully merged" for a branch whose every patch is applied.
Prove it with `git cherry` first — a `+` line means a commit that is **not** on the default branch,
and that one must be investigated, never deleted — then remove with `-D`.

Keep the briefs and reports (`<parent>/prompts/`, `reports/`) until the owner has read them; they
are the only record of what each agent claimed and skipped. Remove the harness directory only
after that.

## When the owner does not want the merge yet

Leave each lane on its branch, and write in the execution log: the lane, its commits, the measured
numbers, and the merge command. A branch that is green but unmerged is a decision the owner can
take tomorrow; a conflicted default branch is not.
