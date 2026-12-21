#!/usr/bin/env bun
// Parallel agents on one checkout: who is alive, what they claim, and what moved under you.
//
//   bun run claim "src/modules/*.rs, migrations/"   register, waiting out overlaps up to 5 min
//   bun run claim "web/src/**" "telegram media"     …with a task the others can read
//   bun run live                                    sessions, unclaimed deltas, unread notes
//   bun run release "done: compose.rs + 0106"       drop the claim, leave one line
//   bun run release --id <session> "stale"          clear a dead session's claim
//
// State is local and untracked (`.agents/live/`): a claim is never a commit, never a merge
// conflict, and never part of the tree that has to be clean to deploy. A claim sticks until
// `release`, unless its owning harness process on this host is gone (LIVE_TTL_MIN > 0 adds an
// idle expiry, off by default). An overlapping `claim` waits up to LIVE_WAIT_SEC (300) for the
// holder to release or die, then exits 1.
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";

type Snapshot = { head: string; files: Record<string, number> };

type Session = {
	id: string;
	host: string;
	cwd: string;
	pid?: number;
	started_at: string;
	heartbeat_at: string;
	task: string;
	globs: string[];
	snapshot: Snapshot;
	seen: number;
};

const DIR = process.env.LIVE_DIR ?? resolve(".agents/live");
const TTL_MIN = Number(process.env.LIVE_TTL_MIN ?? "0");
const WAIT_SEC = Number(process.env.LIVE_WAIT_SEC ?? "300");
const WAIT_POLL_MS = Number(process.env.LIVE_WAIT_POLL_MS ?? "1000");
// The harness process that owns this shell: stable across bash calls, gone when the agent exits.
const OWNER_PID =
	Number(
		process.env.PI_TERMINAL_OWNER_PID ||
			(/@(\d+)$/.exec(process.env.OMP_BASH_SESSION ?? "") ?? [])[1] ||
			0,
	) || 0;
const SELF =
	process.env.LIVE_SESSION ??
	process.env.PI_SESSION_ID ??
	process.env.OMP_BASH_SESSION ??
	(OWNER_PID > 0 ? `pid-${OWNER_PID}` : `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`);
const HOST = hostname();
const NOTES = () => join(DIR, "notes.log");
const MINE = () => join(DIR, `session-${SELF}.json`);

// ---------------------------------------------------------------- claims

function globRegex(glob: string): RegExp {
	const source = glob
		.replace(/\/+$/, "/**")
		.split("/")
		.map((segment) =>
			segment === "**"
				? ".*"
				: segment
						.split("*")
						.map((part) => part.replace(/[.+^${}()|[\]\\]/g, "\\$&"))
						.join("[^/]*"),
		)
		.join("/");
	return new RegExp(`^${source}$`);
}

const wildcard = (glob: string) => /[*?]/.test(glob) || glob.endsWith("/");

function matches(glob: string, path: string): boolean {
	return globRegex(glob).test(path);
}

function directory(glob: string): string {
	const segments = glob.replace(/\/+$/, "").split("/");
	const first = segments.findIndex((segment) => wildcard(segment));
	return (first === -1 ? segments.slice(0, -1) : segments.slice(0, first)).join("/");
}

// Two claims collide when one names a file the other names or matches; they merely interfere
// when they work in the same directory. Only the first is a reason to stop, so the difference
// is reported as two different words.
function relation(a: string, b: string): "overlap" | "adjacent" | null {
	if (a === b) return "overlap";
	if (!wildcard(a) && matches(b, a)) return "overlap";
	if (!wildcard(b) && matches(a, b)) return "overlap";
	const [da, db] = [directory(a), directory(b)];
	if (!da || !db) return null;
	if (da === db || da.startsWith(`${db}/`) || db.startsWith(`${da}/`)) return "adjacent";
	return null;
}

// ---------------------------------------------------------------- tree state

function git(args: string[]): string {
	const result = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" });
	return result.exitCode === 0 ? result.stdout.toString() : "";
}

function dirty(): string[] {
	return git(["status", "--porcelain=v1"])
		.split("\n")
		.filter((line) => line.trim().length > 3)
		.map((line) => line.slice(3).split(" -> ").pop()!.trim().replace(/^"|"$/g, ""))
		.filter((path) => path.length > 0);
}

// Only the dirty set is stamped: it is the part of the tree another session can move under you,
// and it keeps the snapshot cheap on a checkout this size.
function snapshot(): Snapshot {
	const files: Record<string, number> = {};
	for (const path of dirty()) {
		try {
			files[path] = Math.round(statSync(path).mtimeMs);
		} catch {
			files[path] = 0;
		}
	}
	return { head: git(["rev-parse", "--short", "HEAD"]).trim(), files };
}

// ---------------------------------------------------------------- state files

function expired(session: Session): boolean {
	return TTL_MIN > 0 && Date.now() - Date.parse(session.heartbeat_at) > TTL_MIN * 60_000;
}

function processAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

function load(): Session[] {
	if (!existsSync(DIR)) return [];
	const alive: Session[] = [];
	for (const name of readdirSync(DIR)) {
		if (!name.startsWith("session-") || !name.endsWith(".json")) continue;
		let session: Session;
		try {
			session = JSON.parse(readFileSync(join(DIR, name), "utf8")) as Session;
		} catch {
			continue;
		}
		// A claim whose owning harness process on this host is gone cannot be released by anyone.
		const abandoned =
			session.host === HOST && typeof session.pid === "number" && session.pid > 0 && !processAlive(session.pid);
		if (expired(session) || abandoned) {
			rmSync(join(DIR, name), { force: true });
			continue;
		}
		alive.push(session);
	}
	return alive.sort((a, b) => a.started_at.localeCompare(b.started_at));
}

function mine(): Session | null {
	if (!existsSync(MINE())) return null;
	try {
		return JSON.parse(readFileSync(MINE(), "utf8")) as Session;
	} catch {
		return null;
	}
}

function save(session: Session): void {
	mkdirSync(DIR, { recursive: true });
	writeFileSync(MINE(), `${JSON.stringify(session, null, "\t")}\n`);
}

function notes(): { at: string; id: string; text: string }[] {
	if (!existsSync(NOTES())) return [];
	return readFileSync(NOTES(), "utf8")
		.split("\n")
		.filter((line) => line.includes("\t"))
		.map((line) => {
			const [at, id, ...rest] = line.split("\t");
			return { at, id, text: rest.join("\t") };
		});
}

const age = (iso: string) => {
	const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
	return minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60)}h`;
};

const listed = (list: string[]) => (list.length === 0 ? "none" : list.join(", "));

// ---------------------------------------------------------------- migrations

function highestMigration(): number {
	if (!existsSync("migrations")) return 0;
	return Math.max(
		0,
		...readdirSync("migrations")
			.map((name) => Number((/^(\d+)_/.exec(name) ?? [])[1]))
			.filter((number) => Number.isFinite(number)),
	);
}

function migrationLine(sessions: Session[], selfId: string, selfGlobs: string[]): string | null {
	const all = [...sessions.filter((session) => session.id !== selfId), { id: selfId, globs: selfGlobs }];
	const holders = all.filter((session) => session.globs.some((glob) => glob.startsWith("migrations")));
	if (holders.length === 0) return null;
	// The number to hand out is the one after the highest on disk and the highest another
	// session has already named — never after the caller's own choice, which is why it may take.
	const others = holders.filter((session) => session.id !== selfId);
	const claimed = others
		.flatMap((session) => session.globs)
		.map((glob) => Number((/migrations\/(\d{4})/.exec(glob) ?? [])[1]))
		.filter((number) => Number.isFinite(number));
	const next = String(Math.max(highestMigration(), ...claimed) + 1).padStart(4, "0");
	const who = (others.length > 0 ? others : holders).map((session) => `#${session.id}`).join(", ");
	return `migrations claimed by ${who}: take ${next}, or agree with them`;
}

// ---------------------------------------------------------------- reporting

type Hit = { other: Session; kind: "overlap" | "adjacent" };

function hits(sessions: Session[], selfId: string, globs: string[]): Hit[] {
	const found: Hit[] = [];
	for (const other of sessions.filter((session) => session.id !== selfId)) {
		const relations = globs.flatMap((a) => other.globs.map((b) => relation(a, b)));
		const kind = relations.includes("overlap") ? "overlap" : relations.includes("adjacent") ? "adjacent" : null;
		if (kind) found.push({ other, kind });
	}
	return found;
}

function report(sessions: Session[], selfId: string, globs: string[]): Hit[] {
	const found = hits(sessions, selfId, globs);
	if (found.length === 0) console.log("overlap: none");
	for (const { other, kind } of found) {
		if (kind === "overlap") {
			console.log(`OVERLAP (same paths): #${other.id} ${listed(other.globs)} — do not edit those; report to the owner`);
		} else {
			console.log(`ADJACENT (same folder): #${other.id} ${listed(other.globs)} — read their note and continue`);
		}
	}
	const migrations = migrationLine(sessions, selfId, globs);
	if (migrations) console.log(migrations);
	return found;
}

function delta(sessions: Session[], self: Session, before: Snapshot, now: Snapshot): void {
	if (now.head !== before.head) console.log(`HEAD moved ${before.head || "(none)"} -> ${now.head}`);
	const seen = new Set<string>();
	for (const [path, mtime] of Object.entries(now.files)) {
		if (before.files[path] === mtime) continue;
		seen.add(path);
		// The alarm is another session's claim; a change inside your own claim is expected,
		// and anything neither of you claimed is the one worth asking about.
		const other = sessions.find((s) => s.id !== SELF && s.globs.some((glob) => matches(glob, path)));
		const own = self.globs.some((glob) => matches(glob, path));
		const when = mtime === 0 ? "unreadable" : `${age(new Date(mtime).toISOString())} ago`;
		const owner = other ? `claimed by #${other.id}` : own ? "inside your claim" : "unattributed";
		console.log(`changed: ${path}  ${when}  ${owner}`);
	}
	for (const path of Object.keys(before.files)) {
		if (seen.has(path) || path in now.files) continue;
		console.log(`changed: ${path}  no longer modified (committed or reverted)`);
	}
}

// ---------------------------------------------------------------- commands

async function claim(args: string[]): Promise<void> {
	const globs = (args[0] ?? "")
		.split(",")
		.map((glob) => glob.trim())
		.filter(Boolean);
	const task = args.slice(1).join(" ").trim();
	if (globs.length === 0) throw new Error('nothing claimed: bun run claim "src/modules/*.rs, migrations/" ["task"]');
	let sessions = load();
	const overlapping = () => hits(sessions, SELF, globs).filter((hit) => hit.kind === "overlap");
	if (overlapping().length > 0 && WAIT_SEC > 0) {
		const holders = overlapping().map((hit) => `#${hit.other.id} (${listed(hit.other.globs)})`);
		console.log(`waiting up to ${WAIT_SEC}s for ${holders.join(", ")} to release...`);
		const deadline = Date.now() + WAIT_SEC * 1000;
		while (overlapping().length > 0 && Date.now() < deadline) {
			await Bun.sleep(Math.min(WAIT_POLL_MS, Math.max(0, deadline - Date.now())));
			sessions = load();
		}
	}
	if (overlapping().length > 0) {
		console.log(WAIT_SEC > 0 ? `claim timed out after ${WAIT_SEC}s; still held:` : "claim blocked; overlapping path held:");
		report(sessions, SELF, globs);
		for (const hit of overlapping()) {
			console.log(`if #${hit.other.id} is gone: bun run release --id ${hit.other.id} "<reason>"`);
		}
		process.exitCode = 1;
		return;
	}
	const previous = mine();
	const now = snapshot();
	const session: Session = {
		id: SELF,
		host: HOST,
		cwd: process.cwd(),
		...(OWNER_PID > 0 ? { pid: OWNER_PID } : {}),
		started_at: previous?.started_at ?? new Date().toISOString(),
		heartbeat_at: new Date().toISOString(),
		task: task || previous?.task || "",
		globs,
		snapshot: now,
		seen: previous?.seen ?? notes().length,
	};
	save(session);
	console.log(`claim  #${SELF}  ${listed(globs)}${session.task ? `  task: ${session.task}` : ""}`);
	sessions = load();
	const others = sessions.filter((other) => other.id !== SELF);
	report(sessions, SELF, globs);
	if (others.length > 0) {
		console.log(`also live: ${others.map((other) => `#${other.id} ${age(other.heartbeat_at)} idle`).join(", ")}`);
	}
	if (previous) delta(sessions, session, previous.snapshot, now);
}

function live(): void {
	const sessions = load();
	const self = mine();
	console.log(`live sessions (${sessions.length}${self ? "" : ", this one has not claimed"})`);
	for (const session of sessions) {
		const label = session.id === SELF ? "this session" : `${age(session.heartbeat_at)} idle`;
		console.log(`  #${session.id}  ${label}${session.task ? `  task: ${session.task}` : ""}`);
		console.log(`      claims ${listed(session.globs)}`);
	}
	if (sessions.length === 0) console.log("  nobody is claiming anything");
	if (self) {
		report(sessions, self.id, self.globs);
		delta(sessions, self, self.snapshot, snapshot());
	}
	const unread = notes().slice(self?.seen ?? 0);
	if (unread.length > 0) {
		console.log("notes since your last look:");
		for (const note of unread) console.log(`  [${note.at.slice(11, 16)}Z] #${note.id}  ${note.text}`);
		if (self) save({ ...self, seen: notes().length });
	}
}

function release(args: string[]): void {
	let target = SELF;
	if (args[0] === "--id") {
		target = (args[1] ?? "").replace(/^#/, "");
		if (!target) throw new Error('missing session id: bun run release --id <session> ["note"]');
		args = args.slice(2);
	}
	const text = args.join(" ").trim();
	if (text) {
		mkdirSync(DIR, { recursive: true });
		appendFileSync(NOTES(), `${new Date().toISOString()}\t${SELF}\t${text}\n`);
	}
	rmSync(join(DIR, `session-${target}.json`), { force: true });
	console.log(`released #${target}${text ? `  note: ${text}` : ""}`);
}

const [command, ...rest] = process.argv.slice(2);
try {
	if (command === "claim") await claim(rest);
	else if (command === "live") live();
	else if (command === "release") release(rest);
	else throw new Error('usage: live.ts claim "<globs>" ["task"] | live | release [--id <session>] ["note"]');
} catch (error) {
	console.error(`live: ${(error as Error).message}`);
	process.exit(1);
}
