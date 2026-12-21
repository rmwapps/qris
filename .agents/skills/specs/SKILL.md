---
name: specs
description: "Use when a request needs a plan rather than an answer: it turns a product ask into a Kiro-style specification in specs/<slug>/ — requirements.md (numbered EARS acceptance criteria), design.md (how it fits this repository) and tasks.md (lane-executable tasks with files, dependencies and verification) — then hands the tasks to the worktree skill, which runs them in lanes and never asks again."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [specs, kiro, requirements, design, tasks, planning]
    related_skills: [worktree, skill-manager]
---

# Specs

Three artifacts in `specs/<slug>/`, written together: `requirements.md` (what and why, as criteria
nobody can argue with), `design.md` (how, in this repository's own terms), `tasks.md` (who does what,
in what order, verified how). `tasks.md` is machine-consumed: `worktree` runs one agent per task,
so a vague task is a failed lane.

**A spec is pre-approval.** The asking happens while it is written — never after. Once the three files
exist and `spec-check` prints `ok`, nothing in them is open for confirmation: the run reads them,
decides, records and executes, unattended; what they leave unsaid `worktree`'s
`references/decisions.md` answers. There is no signature step.

## When to Use

- "build / add / design X" — a feature with UI, API or data, or anything over three files or one
  session. Not for a one-line fix, a version bump or a bug whose cause is known: just do it.

## Procedure

### 0. Recon before writing a word

`bun run memread "<feature>"`, then plan, then `bun run claim "<globs>" "<feature>"` before writing. Read `AGENTS.md`,
`docs/design-notes.md`, `docs/development.md` and the touched module's manifest; list what the feature
must join (the existing screen that must not gain a sibling, the permission namespace, the next
migration number). The repository decides much of the design before you do.

### 1. `requirements.md` — the contract

Shell: `references/requirements-template.md`. Number each `R1, R2, …` as an EARS sentence a test could
fail:

```
WHEN an operator reopens a closed conversation
THE SYSTEM SHALL keep the customer's read cursor where it was.
```

No design nouns (no table, endpoint, component or column names); one behaviour per requirement;
observable from outside; non-goals stated; open questions listed with the decision you need. Ask them
**one at a time**, each with your recommended answer, and land the answer in the file — this is the
asking; nothing is asked once the spec is made.

### 2. `design.md` — how it fits here

Shell: `references/design-template.md` — its checklist is exactly where a repository has an opinion
(placement, authorization, data, API, events, screen states, translations, style tokens, repo
invariants). Add the API table, screen states, new translations, and rejected alternatives with
reasons. Nothing is signed here either: a decision is written down, never deferred.

### 3. `tasks.md` — the executable order

Shell and exact grammar: `references/tasks-template.md` — one task = one agent, one branch, one commit,
one `Verify:` with its expected result. Rules that make a lane succeed:

- **Order is the design.** `Depends on:` names tasks; lanes group tasks that may run at the same time.
  Two lanes may never name the same file.
- **Every task carries one command with its expected result**, and every `R` appears in at least one
  task. `references/tasks-template.md` has the vertical-slice rule and a worked lane.

## Verification

- `python .agents/skills/specs/references/spec-check.py specs/<slug>` → `ok` (requirements covered,
  task fields complete, lanes file-disjoint, every `Files:` path exists). `ok` means dispatch — there
  is nothing left to ask.
- Each artifact ends with a decision written down, never a question left open: "we'll see" is a task
  that will be guessed at.

## Reference map

- `references/` — `requirements-template.md` (EARS shell, non-goals, open questions),
  `design-template.md` (the invariant checklist), `tasks-template.md` (the grammar `worktree` parses
  and a worked lane), `spec-check.py` (traceability, lane-disjointness).
