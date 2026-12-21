# requirements.md — the contract

Copy this file to `specs/<slug>/requirements.md` and fill it. The spec is written in one pass with
`design.md` and `tasks.md`; once `spec-check.py` prints `ok`, it is pre-approved and execution
starts.

## Why this exists

`requirements.md` says what the system must do, from outside, with no opinion about how. Every
line is an acceptance criterion: a reviewer should be able to read one and say "the test suite
proves that, or it does not". If a sentence names a table, an endpoint, a column or a component,
it belongs in `design.md` — move it.

## Shape

```markdown
# <Feature> — requirements

## Problem

Two or three sentences: who is hurting, what they do today by hand, what it costs. Not a
solution.

## Users

| Who | What they need |
|---|---|
| Support operator | reopen a closed thread without losing where the customer was reading |

## Requirements

### R1 — <short name>

WHEN an operator reopens a closed conversation
THE SYSTEM SHALL keep the customer's read cursor where it was.

### R2 — <short name>

WHILE the customer has unread messages
THE SYSTEM SHALL clear the unread badge only after the thread has been opened.

### R3 — <short name>

IF the reopen is refused
THEN THE SYSTEM SHALL tell the operator why, in their language, and leave the thread unchanged.

## Non-goals

| Not doing | Because |
|---|---|
| a second settings screen | this repository keeps settings inline on the existing page |

## Open questions

| Question | Recommended answer | Decision |
|---|---|---|
| Should a reopened thread count as a new response for the reports? | No — the read is not a reply | decided: no |
```

## EARS patterns (use exactly one per requirement)

| Pattern | When |
|---|---|
| `WHEN <trigger> THE SYSTEM SHALL <response>` | an event happens |
| `WHILE <state> THE SYSTEM SHALL <response>` | a state holds |
| `IF <condition> THEN THE SYSTEM SHALL <response>` | a failure or edge case |
| `THE SYSTEM SHALL <response>` | always true |

## Checklist before dispatch

- [ ] Every requirement has an id (`R1`…) and exactly one behaviour.
- [ ] Each one is observable from outside; none describes an implementation.
- [ ] The failure path has its own requirement (what the operator sees when it breaks).
- [ ] Repository invariants from `AGENTS.md` and `docs/` are implied where relevant (locales,
      themes, copy rules, style tokens, data rules).
- [ ] Non-goals exist, and each has a reason.
- [ ] Every open question has a recommended answer **and a landed decision** — nothing left open.
- [ ] Nothing here contradicts `AGENTS.md`.
