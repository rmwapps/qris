# design.md — how it fits *this* repository

Copy to `specs/<slug>/design.md`. Written with `requirements.md` and `tasks.md`. The point of
this file is not a generic architecture: it answers every question where this repository already
has an opinion, so the executor never improvises one.

## The invariant checklist

Work through it and write the answer, or write "not touched" and why.

### Placement

- **Where does the change live?** Name the module/package/directory, and which existing layer owns
  the behaviour. Read `AGENTS.md` and `docs/development.md` for the repository's boundaries.
- **Does it extend an existing surface or add a new one?** Prefer extending an existing screen,
  endpoint or command; justify a new one.
- **What existing patterns must it match?** Name the exemplar file the executor should copy the
  conventions from.

### Authorization and access

- Every entry point's permission/role check is declared **and** enforced; state which role gets a
  new key and whether a grant/seed change is part of the plan.
- Object access is checked against ownership/membership, never by id alone.

### Data

- Next migration number (`ls migrations | tail -4`), zero-padded, with both up and down migrations.
  Never edit an applied migration.
- Soft delete (`deleted_at`) or hard delete? Who owns the bytes/files?
- Retention: does the row belong in a sweep job? Say yes or no.

### API

Table with one row per endpoint — no prose:

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| PATCH | `/api/v1/example/{id}` | `example.write` | `{}` | `Example` |

Also: pagination shape, error envelope (`code` + `message`), and whether the change breaks an
existing contract.

### Events / realtime

- Does a screen change silently? State the event name, its version/payload keys, and which
  subscribers receive it. Any payload about one person carries an audience restriction.

### Interface / screen

- Which screen, and its states: loading, empty, error, disabled, focus ring, and the narrow width.
  Both themes, checked with the real control.
- Components/controllers: which existing wrappers or primitives are reused; state how state
  attributes are styled; forbid native substitutes the repo has replaced.
- Every new visible string, listed verbatim, with its translation where the repo is localized:

| Key (source language) | Translation |
|---|---|
| `Reopen conversation` | `Buka kembali percakapan` |

### Style

Design tokens only; no hardcoded colours; no bespoke CSS where an existing component/utility
exists. A change of library or design language needs a prototype and owner approval before the
shared stylesheet is touched.

### Lean (ponytail)

- Can the change be smaller? Take the first rung that works: skip what nobody asked for, reuse an
  existing helper/component, use the standard library or platform, use an installed dependency,
  one line, then the minimum code.
- No new dependency, abstraction, config option or "for later" code without a stated need.
- State what is explicitly not built (non-goals), and mark every deliberate shortcut as
  `shortcut: <the limit>, <when to upgrade>`.
- Never cut trust-boundary validation, data-loss error handling, security or accessibility.

### Repository invariants

<!-- Fill from AGENTS.md / docs/development.md for this repository: languages, themes, copy rules,
     data rules, compatibility floors, audit scripts that must stay green. -->

## Decisions

| Decision | Chosen | Rejected | Because |
|---|---|---|---|
| where the cursor lives | `conversations.read_by` | second table | one row per conversation, no join |

## Risks and rollback

What breaks if this is wrong, how it is noticed (which screen, log line or test), and how it is
undone without a migration.
