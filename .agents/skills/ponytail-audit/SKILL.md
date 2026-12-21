---
name: ponytail-audit
description: "Quality audit of a whole repo: bugs, security holes, what breaks under real load, risky code without tests, slow paths, and what to delete, merge or split. Ranked, each finding explained in plain English. One-shot report, changes nothing. Use for 'audit this codebase', 'review the whole repo', 'find bloat', 'what can I delete'."
version: 5.0.0
author: DietrichGebert
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [ponytail, audit, code-review, bloat]
    related_skills: [ponytail, ponytail-review, ponytail-debt]
---

# Ponytail audit

Audit the repo like the senior developer who just inherited it and will be paged when it breaks.
Order: correct, safe, holds under load, tested, fast, lean — extra lines must be read, tested and
fixed later. Give the full report the user asked for.

## 1. Map first

- Audit what the user names (folder, package, repo); nothing named means the whole repo.
- Read the README, the deploy and build config, the dependency list, the entry points (main,
  routes, handlers, jobs, CLI commands) and the tests.
- Find the expected load: one person running a script, or many users and processes at once. Judge
  scale against that, and say which load you assumed.
- Trace the main flows end to end: where data comes in, what is stored, what goes out. Read those
  paths fully: input from users, money, auth, data writes, background jobs, anything shared
  between processes.
- Big repo: go deep where a mistake costs the most, not file by file. Say which parts you did not
  read.

## 2. Look for

1. **Bug:** wrong result, crash, missed edge case (empty, zero, last item, rounding, time zones),
   callers that disagree with what a function returns, the same rule applied differently in two
   places.
2. **Risk:** security holes (injection, weak randomness, secrets in code, missing checks on input
   from users), data loss (errors swallowed, writes in the wrong order, no transaction).
3. **Scale:** fine for one user, wrong for many: check-then-write races, the same work done by
   every process, memory or lists that only grow, a query per item, O(n^2) on big input,
   per-process state that must be shared.
4. **Missing test:** risky logic (a branch, a parser, money, security, data writes) with no test
   that fails when it breaks. One good test, not coverage.
5. **Speed:** big slowdowns are problems. Small wins (work repeated in a hot loop) are suggestions;
   some software counts every millisecond.
6. **Lean:** code that should not exist or should be smaller.
   - delete: dead code, unused options, flags and config, speculative features
   - reuse: two helpers doing the same thing (keep one, name the path)
   - stdlib / native: the standard library or platform already does it; a dependency doing what a
     few lines or the platform can do
   - yagni: interface with one implementation, factory with one product, wrapper that only passes
     calls through
   - merge: near-copies that must change together
   - split: one function or class doing several unrelated jobs, so it is hard to read or test.
     Split by job, never by line count, and never into helpers that exist only to make a function
     shorter.

## 3. Check before you report

- Every finding needs a concrete case: "this input or situation leads to this wrong result". No
  case, no finding.
- Before calling code unused, grep the whole tree for it, including tests, fixtures, config, and
  string or dynamic references.
- A shortcut marked with a `shortcut:` comment that names its limit is a decision, not a finding,
  unless the expected load already crosses it.
- Propose the smallest fix that works. Prefer fixes that delete code. Never add layers, frameworks
  or config the problem does not need.
- No style taste, no "consider", no vague worries.

## 4. Output

Follow `references/output-format.md` exactly: plain English; `What this repo does:` and expected
load first; at most 20 numbered findings across **Must fix** / **Should fix** / **Nice to have**,
each with **What this is**, **Problem**, **Fix**, **If we skip it**; `Verdict:`, optional `Lean:`,
`Not checked:`. Nothing found: `Healthy. Nothing to fix.` One-shot report, changes no code.

## Reference map

- `references/output-format.md` — the full output template and worked finding.
