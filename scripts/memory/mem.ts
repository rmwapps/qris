#!/usr/bin/env bun
// Agent memory: one JSON file per memory under memory/, embedded for search.
//
//   bun run memwrite  "a durable fact"
//   bun run memread   "what do I know about X"
//   bun run memedit   <id> "the corrected fact"
//   bun run memdelete <id>
//
// The embedding lives in the same file as the text, so a clone searches offline.
// A file whose `embed.model` no longer matches MEMORY_EMBED_MODEL is re-embedded
// on read and rewritten in place.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Embed = { model: string; dim: number; input_type?: "document" | "query"; vector: number[] };
type Memory = { id: string; created_at: string; updated_at?: string; text: string; sha256: string; embed: Embed };

const DIR = process.env.MEMORY_DIR ?? "memory";
const TOP_K = Number(process.env.MEMORY_TOP_K ?? "5");

function config() {
	// Either the /v1 base or the full /embeddings URL: both are pasted in practice.
	const base = (process.env.MEMORY_EMBED_BASE_URL ?? "https://api.openai.com/v1")
		.replace(/\/+$/, "")
		.replace(/\/embeddings$/, "");
	const model = process.env.MEMORY_EMBED_MODEL;
	const key = process.env.MEMORY_EMBED_API_KEY;
	if (!model) {
		throw new Error(
			"MEMORY_EMBED_MODEL is not set. Add MEMORY_EMBED_BASE_URL, MEMORY_EMBED_MODEL and\n" +
				"MEMORY_EMBED_API_KEY to .env (see .env.example).",
		);
	}
	return { base, model, key };
}

// Voyage (and its OpenRouter resale) is asymmetric: a document and the query about it are
// embedded differently, and leaving `input_type` out halves the margin between a hit and noise.
const ASYMMETRIC = /voyage/i;

async function embed(text: string, inputType: "document" | "query"): Promise<Embed> {
	const { base, model, key } = config();
	const asymmetric = ASYMMETRIC.test(model);
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (key) headers.authorization = `Bearer ${key}`;
	const payload: Record<string, unknown> = { model, input: text };
	if (asymmetric) payload.input_type = inputType;
	const response = await fetch(`${base}/embeddings`, {
		method: "POST",
		headers,
		body: JSON.stringify(payload),
	});
	if (!response.ok) {
		throw new Error(`embedding request failed: ${response.status} ${(await response.text()).slice(0, 400)}`);
	}
	const body = (await response.json()) as { data?: { embedding?: number[] }[] };
	const vector = body.data?.[0]?.embedding;
	if (!Array.isArray(vector) || vector.length === 0) {
		throw new Error(`embedding response from ${base} has no data[0].embedding`);
	}
	return { model, dim: vector.length, ...(asymmetric ? { input_type: inputType } : {}), vector };
}

function cosine(a: number[], b: number[]): number {
	let dot = 0;
	let na = 0;
	let nb = 0;
	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		na += a[i] * a[i];
		nb += b[i] * b[i];
	}
	return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

function memoryId(text: string, created: Date): string {
	const stamp = created.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
	return `${stamp}-${createHash("sha256").update(text).digest("hex").slice(0, 6)}`;
}

async function loadAll(): Promise<Memory[]> {
	let names: string[];
	try {
		names = await readdir(DIR);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
	const memories: Memory[] = [];
	for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
		const path = join(DIR, name);
		try {
			memories.push(JSON.parse(await readFile(path, "utf8")) as Memory);
		} catch (error) {
			throw new Error(`${path} is not valid memory JSON: ${(error as Error).message}`);
		}
	}
	return memories;
}

// A full id, or a prefix that matches exactly one memory: memdelete must never guess.
async function resolve(selector: string): Promise<Memory> {
	const wanted = selector.trim();
	if (!wanted) throw new Error("which memory? pass its id or a unique prefix from memread");
	const memories = await loadAll();
	const exact = memories.find((m) => m.id === wanted);
	if (exact) return exact;
	const matches = memories.filter((m) => m.id.startsWith(wanted));
	if (matches.length === 1) return matches[0];
	if (matches.length === 0) throw new Error(`no memory matches ${wanted} (memread prints the ids)`);
	throw new Error(`${wanted} is ambiguous: ${matches.map((m) => m.id).join(", ")}`);
}

async function save(memory: Memory): Promise<string> {
	await mkdir(DIR, { recursive: true });
	const path = join(DIR, `${memory.id}.json`);
	await writeFile(path, `${JSON.stringify(memory, null, 2)}\n`);
	return path;
}

async function write(text: string): Promise<void> {
	const trimmed = text.trim();
	if (!trimmed) throw new Error('nothing to write: pass the memory as an argument, bun run memwrite "…"');
	const sha256 = createHash("sha256").update(trimmed).digest("hex");
	const existing = (await loadAll()).find((m) => m.sha256 === sha256);
	if (existing) {
		console.log(`already stored: ${existing.id}`);
		return;
	}
	const created = new Date();
	const memory: Memory = {
		id: memoryId(trimmed, created),
		created_at: created.toISOString(),
		text: trimmed,
		sha256,
		embed: await embed(trimmed, "document"),
	};
	console.log(`wrote ${await save(memory)}  id=${memory.id} (${memory.embed.model}, ${memory.embed.dim}d)`);
}

async function read(query: string): Promise<void> {
	const trimmed = query.trim();
	if (!trimmed) throw new Error('nothing to search for: bun run memread "…"');
	// Configuration is checked before the empty-store shortcut: a missing model is a
	// setup error, never "there is nothing to find".
	const { model } = config();
	const memories = await loadAll();
	if (memories.length === 0) {
		console.log(`no memories in ${DIR}/ yet`);
		return;
	}
	// A file is stale when the model changed, or when the stored embedding was made without
	// the input_type this model needs.
	const expected = ASYMMETRIC.test(model) ? "document" : undefined;
	let stale = 0;
	for (const memory of memories) {
		if (memory.embed.model === model && memory.embed.input_type === expected) continue;
		memory.embed = await embed(memory.text, "document");
		await save(memory);
		stale++;
	}
	if (stale > 0) console.error(`re-embedded ${stale} memory file(s) for ${model}`);
	const queryVector = await embed(trimmed, "query");
	const ranked = memories
		.filter((m) => m.embed.dim === queryVector.dim)
		.map((m) => ({ memory: m, score: cosine(queryVector.vector, m.embed.vector) }))
		.sort((a, b) => b.score - a.score)
		.slice(0, TOP_K);
	for (const { memory, score } of ranked) {
		console.log(`${score.toFixed(3)}  ${memory.id}  ${memory.text.replace(/\s+/g, " ")}`);
	}
}

async function edit(selector: string, text: string): Promise<void> {
	const trimmed = text.trim();
	if (!trimmed) throw new Error('nothing to write: bun run memedit <id> "new text"');
	const memory = await resolve(selector);
	const sha256 = createHash("sha256").update(trimmed).digest("hex");
	if (sha256 === memory.sha256) {
		console.log(`unchanged: ${memory.id}`);
		return;
	}
	memory.text = trimmed;
	memory.sha256 = sha256;
	memory.updated_at = new Date().toISOString();
	memory.embed = await embed(trimmed, "document");
	console.log(`edited ${await save(memory)}  id=${memory.id} (${memory.embed.model}, ${memory.embed.dim}d)`);
}

async function remove(selector: string): Promise<void> {
	const memory = await resolve(selector);
	await unlink(join(DIR, `${memory.id}.json`));
	console.log(`deleted ${memory.id}  ${memory.text.replace(/\s+/g, " ").slice(0, 80)}`);
}

const [command, ...rest] = process.argv.slice(2);
try {
	if (command === "write") await write(rest.join(" "));
	else if (command === "read") await read(rest.join(" "));
	else if (command === "edit") await edit(rest[0] ?? "", rest.slice(1).join(" "));
	else if (command === "delete") await remove(rest.join(" "));
	else
		throw new Error(
			'usage: bun scripts/memory/mem.ts write "text" | read "query" | edit <id> "text" | delete <id>',
		);
} catch (error) {
	console.error(`mem: ${(error as Error).message}`);
	process.exit(1);
}
