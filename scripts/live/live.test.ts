// End-to-end check for scripts/live/live.ts: two sessions in a throwaway git repo, and whether
// the commands say the right thing about overlap, deltas, notes, expiry and migration numbers.
// Run: bun test scripts/live
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dir, "live.ts");

let repo: string;
let state: string;

function git(args: string[]): void {
	const result = Bun.spawnSync(["git", ...args], { cwd: repo, stdout: "pipe", stderr: "pipe" });
	if (result.exitCode !== 0) throw new Error(result.stderr.toString());
}

function run(session: string, args: string[], env: Record<string, string> = {}): { out: string; code: number } {
	const result = Bun.spawnSync(["bun", CLI, ...args], {
		cwd: repo,
		env: { ...process.env, LIVE_DIR: state, LIVE_SESSION: session, LIVE_WAIT_SEC: "0", LIVE_WAIT_POLL_MS: "20", ...env },
		stdout: "pipe",
		stderr: "pipe",
	});
	return { out: `${result.stdout.toString()}${result.stderr.toString()}`, code: result.exitCode };
}

beforeEach(() => {
	const root = mkdtempSync(join(tmpdir(), "repo-live-"));
	repo = join(root, "repo");
	state = join(root, "live");
	mkdirSync(repo, { recursive: true });
	mkdirSync(state, { recursive: true });
	git(["init", "-q"]);
	git(["config", "user.email", "test@example.com"]);
	git(["config", "user.name", "test"]);
	mkdirSync(join(repo, "src", "modules"), { recursive: true });
	mkdirSync(join(repo, "migrations"), { recursive: true });
	writeFileSync(join(repo, "src/modules/compose.rs"), "fn main() {}\n");
	writeFileSync(join(repo, "migrations/0103_agent_draft_hold.sql"), "-- 0103\n");
	git(["add", "."]);
	git(["commit", "-q", "-m", "base"]);
});

afterEach(() => rmSync(join(repo, ".."), { recursive: true, force: true }));

describe("claim", () => {
	test("refuses an empty claim", () => {
		const { out, code } = run("a", ["claim"]);
		expect(code).toBe(1);
		expect(out).toContain("nothing claimed");
	});

	test("registers the session and says there is no overlap", () => {
		const { out, code } = run("a", ["claim", "src/modules/*.rs", "compose work"]);
		expect(code).toBe(0);
		expect(out).toContain("claim  #a");
		expect(out).toContain("task: compose work");
		expect(out).toContain("overlap: none");
	});

	test("a second session on the same glob stops without claiming", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const { out, code } = run("b", ["claim", "src/modules/*.rs"]);
		expect(code).toBe(1);
		expect(out).toContain("OVERLAP (same paths): #a src/modules/*.rs");
		expect(out).toContain("do not edit those");
		expect(run("c", ["live"]).out).not.toContain("#b");
	});

	test("an overlapping claim waits until the holder releases", async () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const child = Bun.spawn(["bun", CLI, "claim", "src/modules/*.rs", "b work"], {
			cwd: repo,
			env: { ...process.env, LIVE_DIR: state, LIVE_SESSION: "b", LIVE_WAIT_POLL_MS: "20" },
			stdout: "pipe",
			stderr: "pipe",
		});
		const reader = child.stdout.getReader();
		const decoder = new TextDecoder();
		let out = "";
		while (!out.includes("waiting up to 300s")) {
			const { done, value } = await reader.read();
			if (done) break;
			out += decoder.decode(value);
		}
		expect(out).toContain("waiting up to 300s for #a");
		run("a", ["release", "done"]);
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			out += decoder.decode(value);
		}
		out += await new Response(child.stderr).text();
		expect(await child.exited).toBe(0);
		expect(out).toContain("claim  #b");
		expect(out).toContain("overlap: none");
	});

	test("a claim held by a dead harness process is pruned instead of waited on", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const file = join(state, "session-a.json");
		const session = JSON.parse(readFileSync(file, "utf8"));
		const dead = Bun.spawnSync(["bun", "-e", ""]);
		session.pid = dead.pid;
		writeFileSync(file, JSON.stringify(session));
		const { out, code } = run("b", ["claim", "src/modules/compose.rs"], { LIVE_WAIT_SEC: "0.3" });
		expect(code).toBe(0);
		expect(out).not.toContain("waiting up to");
		expect(out).toContain("claim  #b");
	});

	test("an overlapping claim stops when the wait times out and does not register", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const started = Date.now();
		const { out, code } = run("b", ["claim", "src/modules/*.rs"], { LIVE_WAIT_SEC: "0.3" });
		expect(code).toBe(1);
		expect(Date.now() - started).toBeGreaterThanOrEqual(250);
		expect(out).toContain("claim timed out after 0.3s");
		expect(out).toContain("OVERLAP (same paths): #a src/modules/*.rs");
		expect(out).toContain("bun run release --id a");
		expect(run("c", ["live"]).out).not.toContain("#b");
	});

	test("a glob matching a literal path is an overlap, not a neighbour", () => {
		run("a", ["claim", "src/modules/compose.rs"]);
		const { out } = run("b", ["claim", "src/modules/*.rs"]);
		expect(out).toContain("OVERLAP (same paths): #a src/modules/compose.rs");
	});

	test("two files in the same folder are adjacent", () => {
		run("a", ["claim", "web/src/app.css"]);
		const { out } = run("b", ["claim", "web/src/id.ts"]);
		expect(out).toContain("ADJACENT (same folder): #a web/src/app.css");
		expect(out).not.toContain("OVERLAP");
	});

	test("unrelated areas say nothing at all", () => {
		run("a", ["claim", "src/modules/compose.rs"]);
		const { out } = run("b", ["claim", "migrations/0104_x.sql"]);
		expect(out).toContain("overlap: none");
		expect(out).not.toContain("ADJACENT");
	});
});

describe("live", () => {
	test("lists the other session and its claim", () => {
		run("a", ["claim", "src/modules/*.rs", "compose work"]);
		const { out } = run("b", ["live"]);
		expect(out).toContain("live sessions (1, this one has not claimed)");
		expect(out).toContain("#a");
		expect(out).toContain("claims src/modules/*.rs");
	});

	test("a file moved since the last look is named at the next claim", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		writeFileSync(join(repo, "src/modules/compose.rs"), "fn main() { /* a */ }\n");
		const { out } = run("a", ["claim", "src/modules/*.rs"]);
		expect(out).toContain("changed: src/modules/compose.rs");
		expect(out).toContain("inside your claim");
	});

	test("a change made after the claim is reported by live", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		writeFileSync(join(repo, "src/modules/compose.rs"), "fn main() { /* b */ }\n");
		expect(run("a", ["live"]).out).toContain("changed: src/modules/compose.rs");
	});

	test("a file reverted out of the dirty set is reported once", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		writeFileSync(join(repo, "src/modules/compose.rs"), "fn main() { /* c */ }\n");
		run("a", ["claim", "src/modules/*.rs"]);
		git(["checkout", "--", "src/modules/compose.rs"]);
		expect(run("a", ["live"]).out).toContain("no longer modified");
	});

	test("a claim sticks past the old idle TTL", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const file = join(state, "session-a.json");
		const session = JSON.parse(readFileSync(file, "utf8"));
		session.heartbeat_at = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
		writeFileSync(file, JSON.stringify(session));
		expect(run("c", ["live"]).out).toContain("#a");
	});

	test("an explicit LIVE_TTL_MIN still prunes an expired claim", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const file = join(state, "session-a.json");
		const session = JSON.parse(readFileSync(file, "utf8"));
		session.heartbeat_at = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
		writeFileSync(file, JSON.stringify(session));
		const { out } = run("c", ["live"], { LIVE_TTL_MIN: "30" });
		expect(out).toContain("nobody is claiming anything");
	});
});

describe("notes", () => {
	test("a release line is read by the other session once", () => {
		run("b", ["claim", "web/src/id.ts"]);
		run("a", ["claim", "src/modules/*.rs"]);
		run("a", ["release", "done: compose.rs, master has 0.60.0"]);
		const first = run("b", ["live"]).out;
		expect(first).toContain("notes since your last look:");
		expect(first).toContain("#a  done: compose.rs, master has 0.60.0");
		const second = run("b", ["live"]).out;
		expect(second).not.toContain("notes since your last look");
	});

	test("release drops the claim", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		run("a", ["release"]);
		expect(run("b", ["live"]).out).toContain("nobody is claiming anything");
	});

	test("release --id clears another session's claim", () => {
		run("a", ["claim", "src/modules/*.rs"]);
		const { out, code } = run("b", ["release", "--id", "a", "stale"]);
		expect(code).toBe(0);
		expect(out).toContain("released #a  note: stale");
		expect(run("c", ["live"]).out).toContain("nobody is claiming anything");
	});

	test("claim and release share the harness session id without LIVE_SESSION", () => {
		const env = { ...process.env, LIVE_DIR: state, LIVE_WAIT_SEC: "0", PI_SESSION_ID: "sess-1" };
		delete env.LIVE_SESSION;
		const spawn = (args: string[]) => {
			const result = Bun.spawnSync(["bun", CLI, ...args], {
				cwd: repo,
				env,
				stdout: "pipe",
				stderr: "pipe",
			});
			return { out: `${result.stdout.toString()}${result.stderr.toString()}`, code: result.exitCode };
		};
		spawn(["claim", "src/modules/*.rs"]);
		expect(spawn(["live"]).out).toContain("#sess-1");
		expect(spawn(["release"]).out).toContain("released #sess-1");
		expect(spawn(["live"]).out).toContain("nobody is claiming anything");
	});

	test("claim and release share the terminal owner pid when no session id is exported", () => {
		const env = {
			...process.env,
			LIVE_DIR: state,
			LIVE_WAIT_SEC: "0",
			PI_TERMINAL_OWNER_PID: String(process.pid),
		};
		delete env.LIVE_SESSION;
		delete env.PI_SESSION_ID;
		delete env.OMP_BASH_SESSION;
		const spawn = (args: string[]) => {
			const result = Bun.spawnSync(["bun", CLI, ...args], {
				cwd: repo,
				env,
				stdout: "pipe",
				stderr: "pipe",
			});
			return { out: `${result.stdout.toString()}${result.stderr.toString()}`, code: result.exitCode };
		};
		expect(spawn(["claim", "src/modules/*.rs"]).out).toContain(`claim  #pid-${process.pid}`);
		expect(spawn(["release"]).out).toContain(`released #pid-${process.pid}`);
		expect(spawn(["live"]).out).toContain("nobody is claiming anything");
	});
});

describe("migrations", () => {
	test("a directory claim reserves the number after the highest one", () => {
		run("a", ["claim", "migrations/"]);
		const { out } = run("b", ["claim", "migrations/0104_x.sql"]);
		expect(out).toContain("migrations claimed by #a");
		expect(out).toContain("take 0104");
	});
});
