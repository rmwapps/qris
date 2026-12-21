---
name: memory
description: "Use when writing or reading agent memory with bun run memwrite / memread, or when deciding whether a fact belongs in memory, a skill, docs or AGENTS.md."
version: 1.0.0
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [memory, embeddings, bun, agents]
    related_skills: [skill-manager]
---

# Agent memory

## When to Use

Before a multi-step task (`bun run memread "<what you are about to touch>"`) and after learning
something durable that no file in the repo states — a decision and its reason, an incident, a
preference. Not for what a skill or `docs/` page already says, not for work logs, never for secrets.

## Procedure

1. **Recall.** `bun run memread "the thing you are about to touch"` prints `score  id  text`, best
   first, `MEMORY_TOP_K` lines (default 5); an empty store prints `no memories` and exits 0.
2. **Write.** `bun run memwrite "one self-contained fact, with the reason"`. The text is stored
   verbatim; nothing summarises it. The same text twice prints `already stored` and writes nothing.
3. **Correct or remove.** `bun run memedit <id> "the corrected fact"` replaces the text, re-embeds
   it, keeps the id and stamps `updated_at`; `bun run memdelete <id>` removes the file. The selector
   is a full id or a prefix matching exactly one memory — an unknown or ambiguous one exits 1 and
   touches nothing. Both are recoverable with `git checkout -- memory/`, which is why neither asks
   for confirmation.
4. **Cite.** A memory that shaped a change is named in the turn's receipt line.

## Shape

`memory/<UTC stamp>-<sha6>.json`, one file per memory, committed with the repo:

```json
{ "id": "20261210T164438Z-08d8f3", "created_at": "2026-12-10T16:44:38.445Z",
  "text": "…", "sha256": "…",
  "embed": { "model": "text-embedding-3-small", "dim": 1536, "input_type": "document",
             "vector": [ … ] } }
```

The vector lives in the same file, so a clone searches offline with no API call. `memread`
re-embeds any file whose `embed.model` differs from `MEMORY_EMBED_MODEL`, rewrites it, and prints
the count to stderr.

## Configuration

`.env` at the repo root, never committed: `MEMORY_EMBED_BASE_URL` (any OpenAI-compatible endpoint —
the `/v1` base or the full `/embeddings` URL), `MEMORY_EMBED_MODEL` (required),
`MEMORY_EMBED_API_KEY` (optional for a local server). A Voyage model (name contains `voyage`) is
asymmetric: documents embed with `input_type: document`, queries with `input_type: query`, the mode
is stored, and a vector made without it is re-embedded — omitting it roughly halves the margin
between a hit and noise. `MEMORY_DIR` (default `memory`) and `MEMORY_TOP_K` (default 5) are
optional. Bun loads `.env` itself, so run the commands from the repo root.

## Pitfalls & Edge Cases

- **No embedding, no write.** A failed request exits 1 and stores nothing, so search never misses
  a memory that was written — but a flaky endpoint means the fact is still only in the turn.
- **Changing the model rewrites the whole corpus** on the next read: an API cost proportional to
  the store, a mixed corpus is never searched, and the tree stays dirty until those files are
  committed.
- **Dedupe is exact text.** Rewording the same rule creates a second memory; `memedit` the old
  one instead of adding a near-duplicate.
- **An edited memory keeps its id**, so its `-sha6` suffix records the text it was created from,
  not the current text — identify a memory by its file, not by the hash in its name.
- **Committed vectors are heavy**: ~20 KB per 1024-dim memory. Past a few thousand, move them to a
  gitignored cache.
- **Memory is not a rule and not a procedure.** A repo-wide invariant belongs in `AGENTS.md`, a
  workflow in a skill; memory holds what neither can, and is recalled by similarity, not by
  guarantee.
- **A missing `MEMORY_EMBED_MODEL` is a configuration error, not an empty store** — both commands
  refuse rather than pretending there is nothing.

## Verification

- `bun test scripts/memory` — stub server, temp directory, no key: write, dedupe, ranking, model
  change and empty query.
- `bun run memwrite "test fact" && bun run memread "test fact"`, then `bun run memedit <id> "test
  fact, corrected"` and `bun run memdelete <id>` against the real endpoint.
- `ls memory/` shows what is stored; each file is readable JSON.
