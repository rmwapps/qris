# The decision ladder

The spec is the approval, so a question during dispatch is answered here, not asked. Apply the
default, **write it down** (`design.md`'s Decisions table when the spec is wrong about reality, the
execution log when it is only this run), and keep going.

## Defaults, by what the lane hands back

| Situation | Default | Record it in |
|---|---|---|
| A lane touched a path outside its `Files:` list | read the diff; unrelated → reject the commit and re-run the lane with the path excluded; related and small → keep it and widen the task | execution log |
| A lane added a dependency, abstraction or option the task did not ask for | send it back: apply the `ponytail` ladder; keep only what the requirement needs | execution log |
| A lane reports a deliberate deviation from `design.md` | judge it against the requirement it serves; if the requirement is still met, accept and change `design.md` to match the code — the code wins | `design.md` Decisions |
| A lane asks mid-run whether to keep a behaviour that contradicts an `R` | the `R` wins; answer with the default from this table through the lane's message channel (`write agent://<id>` on omp), never the owner, and the lane keeps the behaviour out | execution log |
| A lane skipped a `Verify:` because it needs a database, a provider or the release binary | accept the skip, never the claim; put a hand-check in the execution log | execution log |
| A lane's test count differs from the task's expected number | the real number wins; a count is a claim like any other | execution log |
| Two lanes contradict each other on a field name or a payload | the lane whose task owns the contract keeps it, the other adopts it in a follow-up commit | execution log |
| The gate is red on a file a lane did not name | the merge is wrong, not the lane: `git log --oneline <base>..HEAD` names the commit | execution log |
| A task is one tiny edit the lane spent minutes on | nothing to do — a lane is also a re-verification of the tree | — |
| Docs, skill or `README` look stale after a merge | the dispatcher patches them; no lane is dispatched for prose | execution log |

## The conflict ladder

A conflict at `cherry-pick` means the lane map was wrong: two lanes named one file. Do not
hand-resolve. Walk down until one rung applies:

1. **Re-read `Files:`.** If one task named the file and the other only implied it, the naming task
   owns it: revert the second lane's commit, re-run its task on the merged tree, merge again.
2. **Same task, two lanes.** Not possible from a checked `tasks.md`; if it happened, the spec was
   edited after `spec-check` ran. Re-run `spec-check`, fix the map, restart those two lanes.
3. **Generated files** (lockfiles, build outputs, route tables) are never a lane's business: take
   `HEAD`'s copy and regenerate with the project's own tool.
4. **The dispatcher's own edits** (version, `specs/`, `memory/`, `.agents/`) conflict with nothing
   because they happen after every merge — if one is in a lane's diff, the lane ignored an override:
   keep yours, drop theirs, and say so.

## Stop conditions

Only these park work, and each names what the next turn needs:

- the worktree cannot be created or the gate cannot run at all (disk, credentials, a broken tool);
- an agent launch or runtime failure repeats after one same-protocol retry (a failed task inside a
  lane is re-dispatched alone, not parked);
- a lane's task requires a secret, a deployment or a destructive data change to verify;
- two rungs of the ladder above leave a file with no defensible owner.

Everything else — a missing test, a skipped probe, a wrong count, an ambiguous field — is a
decision with a default in the table above.
