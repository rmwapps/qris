---
name: skill-manager
description: "Use when creating, patching, compacting or retiring a skill in .agents/skills/, or when the Skill Index in AGENTS.md and the skills on disk disagree."
version: 1.0.0
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [skills, memory, agents, documentation]
    related_skills: [memory, specs, worktree]
---

# Skill manager

## When to Use

Any skill change, and whenever `## Skill Index` in `AGENTS.md` and the directories under
`.agents/skills/` disagree.

## Standard shape

`SKILL.md` frontmatter: `name` (equal to the directory), `description` (what it is for and when to
load it, under 1,024 characters, quoted if it holds a colon), `version`, `license`, optional
`platforms`, and `metadata.hermes.tags` / `related_skills` (local skills only — a foreign entry is
a dead pointer).

Body, in this order:

1. `## When to Use` — the trigger and the paths or commands that identify it.
2. `## Procedure` — numbered, one action per step, commands fenced.
3. `## Pitfalls & Edge Cases` — the failures that cost time, each with its error string.
4. `## Verification` — what to run or measure before claiming it works.
5. `## Reference map` — only when depth lives in `references/`.

Keep `SKILL.md` a router: rules inline, depth in `references/<topic>.md`, named for the question
it answers.

## Procedure — create

1. Search `.agents/skills/` first. A near-match is patched, never duplicated.
2. `mkdir -p .agents/skills/<name>`, lowercase and hyphenated, and copy the shape above.
3. Write the sections from the work just done: the commands you ran, the errors you saw.
4. `LC_ALL=C.UTF-8 wc -m .agents/skills/<name>/SKILL.md`, then compact until `<= 4500`.
5. Add one row to `## Skill Index` in `AGENTS.md`: skill, path, trigger.

## Procedure — patch

1. Reproduce the stale command or missing edge case once: the fix is evidence, not a guess.
2. Edit the sentence in place. Never append a dated "update" — that is the log the loop forbids.
3. Re-measure, then re-run the step it describes.

## Procedure — compact

1. `LC_ALL=C.UTF-8 wc -m <path>` for the real count: plain `wc -m` in the C locale counts
   **bytes** and overstates `—`, `≤` or `→`; `wc -c` is never the answer.
2. Split at `##` headings: keep the rules, the traps, the verification; move whole sections
   **verbatim** into `references/<slug>.md`, so nothing is lost to paraphrase.
3. Replace each moved section with a digest of at most five bullets plus the pointer.
4. Re-measure until `<= 4500`. 4,49x is legal, never finished: the next edit cuts more than it
   adds; the next touch compacts again.

## Procedure — retire

1. Confirm nothing points at it: `grep -rn '<name>' .agents/skills AGENTS.md docs/`.
2. Move lessons that outlive the subject into the owning skill, then delete its directory,
   `## Skill Index` row and every `related_skills` entry naming it.

## Pitfalls & Edge Cases

- **The index is part of the skill.** A skill missing from `## Skill Index` is invisible to the
  next session; a row naming a deleted directory points at a 404.
- **At the ceiling is not "done".** A 4,49x `SKILL.md` is still patched when wrong, and never
  padded to fill the budget: an unneeded rule is worse than a shorter file.
- **A skill that duplicates `AGENTS.md` drifts.** `AGENTS.md` holds rules; a skill holds one procedure.
- **Never overwrite a curated reference with a section dump.** `ls references/` first; if taken,
  write `references/sections/<slug>.md` instead.
- **A skill that does not appear** was created after the agent's startup scan (reload or new
  session), or its frontmatter failed to parse: an unquoted `: ` in `description` is invalid YAML
  and the loader skips the file silently.
- **`references/` files are outside the ceiling**: one topic per file, a heading that says its question.

## Verification

- `LC_ALL=C.UTF-8 wc -m .agents/skills/*/SKILL.md` — every file `<= 4500`, anything above 4,400
  justified here.
- Frontmatter parses: `name` = the directory, `description` < 1,024 characters, and no unquoted
  `: ` inside it — `grep -nE '^description: [^"]*: ' .agents/skills/*/SKILL.md` prints nothing.
- Every `references/...` path the body names exists.
- `## Skill Index` has exactly one row per directory, and every path in it resolves.
- The procedure runs: execute its first and last command on a scratch copy.
