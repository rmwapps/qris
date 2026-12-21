// End-to-end check for scripts/memory/mem.ts against a local stub embedding server:
// no API key, no network, and the real CLI path (write, dedupe, rank, re-embed, edit, delete).
// Run: bun test scripts/memory
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dir, "mem.ts");

// Bag-of-words into 64 buckets: enough for cosine to rank the matching memory first.
function vectorize(text: string, dim = 64): number[] {
	const vector = new Array(dim).fill(0);
	for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
		let hash = 0;
		for (let i = 0; i < word.length; i++) hash = (hash * 31 + word.charCodeAt(i)) >>> 0;
		vector[hash % dim] += 1;
	}
	return vector;
}

let server: ReturnType<typeof Bun.serve>;
let dir: string;
let seen: (string | undefined)[] = [];

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "repo-memory-"));
	server = Bun.serve({
		port: 0,
		async fetch(request) {
			const { input, input_type } = (await request.json()) as { input: string; input_type?: string };
			seen.push(input_type);
			return Response.json({ data: [{ embedding: vectorize(input) }] });
		},
	});
});

afterAll(() => server.stop(true));

function run(command: string, args: string[], model: string | null = "stub-1") {
	const child = Bun.spawn(["bun", CLI, command, ...args], {
		env: {
			...process.env,
			MEMORY_DIR: dir,
			MEMORY_EMBED_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
			MEMORY_EMBED_MODEL: model ?? "",
			MEMORY_EMBED_API_KEY: "",
		},
		stdout: "pipe",
		stderr: "pipe",
	});
	return {
		exit: child.exited,
		stdout: new Response(child.stdout).text(),
		stderr: new Response(child.stderr).text(),
	};
}

async function idOf(text: string): Promise<string> {
	const output = await run("write", [text]).stdout;
	const id = output.match(/id=(\S+)/)?.[1];
	if (!id) throw new Error(`no id in: ${output}`);
	return id;
}

describe("mem", () => {
	test("write stores text with its embedding, once", async () => {
		const first = run("write", ["the deploy script copies web over the served folder"]);
		expect(await first.exit).toBe(0);
		expect(await first.stdout).toContain("wrote ");
		expect(await first.stdout).toContain("id=");

		const again = run("write", ["the deploy script copies web over the served folder"]);
		expect(await again.exit).toBe(0);
		expect(await again.stdout).toContain("already stored");
		expect((await readdir(dir)).length).toBe(1);
	});

	test("read ranks the memory that shares words with the query", async () => {
		await run("write", ["traefik watches dynamic.yml and reloads in two seconds"]).exit;
		await run("write", ["session cookies live in the sessions table"]).exit;
		const read = run("read", ["does traefik reload dynamic.yml"]);
		expect(await read.exit).toBe(0);
		const [top] = (await read.stdout).trim().split("\n");
		expect(top).toContain("traefik");
		expect(Number(top.split(/\s+/)[0])).toBeGreaterThan(0.5);
	});

	test("a new model re-embeds stored memories in place", async () => {
		const read = run("read", ["traefik"], "stub-2");
		expect(await read.exit).toBe(0);
		expect(await read.stderr).toContain("re-embedded 3 memory file(s) for stub-2");
		for (const name of await readdir(dir)) {
			const stored = JSON.parse(await readFile(join(dir, name), "utf8"));
			expect(stored.embed.model).toBe("stub-2");
		}
	});

	test("edit re-embeds in place and keeps the id", async () => {
		const id = await idOf("the proxy listens on eight thousand and eighty eight");
		const edited = run("edit", [id, "traefik proxies to 8088 on loopback"]);
		expect(await edited.exit).toBe(0);
		expect(await edited.stdout).toContain("edited ");
		const stored = JSON.parse(await readFile(join(dir, `${id}.json`), "utf8"));
		expect(stored.id).toBe(id);
		expect(stored.text).toContain("traefik");
		expect(stored.updated_at).toBeString();
		expect(stored.embed.vector.length).toBe(64);

		const unchanged = run("edit", [id, "traefik proxies to 8088 on loopback"]);
		expect(await unchanged.stdout).toContain("unchanged");

		const read = run("read", ["traefik 8088 loopback"]);
		expect((await read.stdout).split("\n")[0]).toContain(id);
	});

	test("delete needs an unambiguous selector and removes the file", async () => {
		const id = await idOf("a memory that will be deleted");
		const ambiguous = run("delete", ["2026"]);
		expect(await ambiguous.exit).toBe(1);
		expect(await ambiguous.stderr).toContain("ambiguous");
		const missing = run("delete", ["nope"]);
		expect(await missing.exit).toBe(1);
		expect(await missing.stderr).toContain("no memory matches");
		// A prefix that still names exactly one memory: the id minus its last character.
		const removed = run("delete", [id.slice(0, -1)]);
		expect(await removed.exit).toBe(0);
		expect(await removed.stdout).toContain("deleted");
		expect(await Bun.file(join(dir, `${id}.json`)).exists()).toBe(false);
	});

	test("a voyage model is told which side of the query it is embedding", async () => {
		seen = [];
		const write = Bun.spawn(["bun", CLI, "write", "voyage needs the input type"], {
			env: {
				...process.env,
				MEMORY_DIR: dir,
				MEMORY_EMBED_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
				MEMORY_EMBED_MODEL: "voyage-4-lite",
				MEMORY_EMBED_API_KEY: "",
			},
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(await write.exited).toBe(0);
		const read = Bun.spawn(["bun", CLI, "read", "what does voyage need"], {
			env: {
				...process.env,
				MEMORY_DIR: dir,
				MEMORY_EMBED_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
				MEMORY_EMBED_MODEL: "voyage-4-lite",
				MEMORY_EMBED_API_KEY: "",
			},
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(await read.exited).toBe(0);
		// every earlier memory is re-embedded as a document, then the query itself
		expect(seen.slice(0, -1).every((t) => t === "document")).toBe(true);
		expect(seen.at(-1)).toBe("query");
	});

	test("a base URL that already ends in /embeddings is not doubled", async () => {
		const child = Bun.spawn(["bun", CLI, "write", "the base url ends in embeddings"], {
			env: {
				...process.env,
				MEMORY_DIR: dir,
				MEMORY_EMBED_BASE_URL: `http://127.0.0.1:${server.port}/v1/embeddings`,
				MEMORY_EMBED_MODEL: "stub-1",
				MEMORY_EMBED_API_KEY: "",
			},
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(await child.exited).toBe(0);
	});

	test("an empty store is not a substitute for configuration", async () => {
		const empty = await mkdtemp(join(tmpdir(), "repo-memory-empty-"));
		const child = Bun.spawn(["bun", CLI, "read", "anything"], {
			env: {
				...process.env,
				MEMORY_DIR: empty,
				MEMORY_EMBED_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
				MEMORY_EMBED_MODEL: "",
				MEMORY_EMBED_API_KEY: "",
			},
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(await child.exited).toBe(1);
		expect(await new Response(child.stderr).text()).toContain("MEMORY_EMBED_MODEL is not set");
	});

	test("no query is an error, not an empty result", async () => {
		const empty = run("read", [""]);
		expect(await empty.exit).toBe(1);
		expect(await empty.stderr).toContain("nothing to search for");
	});
});
