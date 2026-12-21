#!/usr/bin/env python3
"""Check a spec folder before handing it to the worktree skill.

    python .agents/skills/specs/references/spec-check.py specs/<slug>

Exit 0 and print `ok` when:
  - every R<n> in requirements.md is named by at least one task,
  - every task has Requirement / Files / Depends on / Verify,
  - every `Files:` path exists in the repository,
  - no two lanes name the same file,
  - every `Depends on:` id exists and the graph has no cycle.

It prints the lane merge order (cross-lane dependencies) on success, because that is the order the
worktree skill has to merge in.

Standard library only, no arguments beyond the folder. Paths in `Files:` are repository-relative.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REQ_ID = re.compile(r"\bR(\d+)\b")
TASK_HEAD = re.compile(r"^###\s+(T[\d.]+)\s*(?:—|-|:)?\s*(.*)$")
LANE_HEAD = re.compile(r"^##\s+Lane\s+(\w+)\b\s*(?:—|-|:)?\s*(.*)$")
LANE_FILES = re.compile(r"^>\s*Files:\s*(.+)$")
FIELD = re.compile(r"^-\s*(Requirement|Files|Depends on|Verify|Notes):\s*(.*)$")
PATH = re.compile(r"`([^`]+)`")
MANDATORY = ("Requirement", "Files", "Depends on", "Verify")


def paths_in(value: str) -> list[str]:
    return [p.strip() for p in PATH.findall(value)]


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    spec = Path(argv[1])
    req_file, task_file = spec / "requirements.md", spec / "tasks.md"
    design_file = spec / "design.md"
    errors: list[str] = []

    for required in (req_file, task_file):
        if not required.is_file():
            print(f"missing {required}")
            return 1

    root = spec.resolve().parent.parent
    requirements = {f"R{n}" for n in REQ_ID.findall(req_file.read_text(encoding="utf-8"))}
    if not requirements:
        errors.append("requirements.md names no requirement (expected R1, R2, …)")

    design = design_file.read_text(encoding="utf-8") if design_file.is_file() else ""
    if not design:
        errors.append("design.md is missing")

    lanes: dict[str, dict] = {}
    lane = None
    task = None
    for line in task_file.read_text(encoding="utf-8").splitlines():
        lane_match = LANE_HEAD.match(line)
        if lane_match:
            lane = lane_match.group(1)
            lanes[lane] = {"tasks": {}, "files": set(), "declared": set()}
            task = None
            continue
        files_match = LANE_FILES.match(line)
        if files_match and lane and not task:
            lanes[lane]["declared"] = set(paths_in(files_match.group(1)))
            continue
        task_match = TASK_HEAD.match(line)
        if task_match:
            if lane is None:
                errors.append(f"{task_match.group(1)} appears before any `## Lane`")
                continue
            task = {"id": task_match.group(1), "title": task_match.group(2), "fields": {}}
            lanes[lane]["tasks"][task["id"]] = task
            continue
        field_match = FIELD.match(line)
        if field_match and task is not None:
            task["fields"][field_match.group(1)] = field_match.group(2).strip()

    if not lanes:
        errors.append("tasks.md has no `## Lane` heading")

    by_id: dict[str, str] = {}
    for name, data in lanes.items():
        for task_id, task in data["tasks"].items():
            by_id[task_id] = name
            for field in MANDATORY:
                if not task["fields"].get(field):
                    errors.append(f"{task_id} is missing `- {field}:`")
            for path in paths_in(task["fields"].get("Files", "")):
                if not (root / path).exists():
                    errors.append(f"{task_id} names a file that does not exist: {path}")
                data["files"].add(path)
            for requirement in REQ_ID.findall(task["fields"].get("Requirement", "")):
                if f"R{requirement}" not in requirements:
                    errors.append(f"{task_id} names R{requirement}, which requirements.md does not define")
        if not data["tasks"]:
            errors.append(f"Lane {name} has no task")

    covered = {f"R{n}" for data in lanes.values() for t in data["tasks"].values()
               for n in REQ_ID.findall(t["fields"].get("Requirement", ""))}
    for requirement in sorted(requirements - covered):
        errors.append(f"{requirement} is not named by any task")
    for requirement in sorted(requirements - {f"R{n}" for n in REQ_ID.findall(design)}):
        errors.append(f"{requirement} never appears in design.md")

    names = sorted(lanes)
    for index, left in enumerate(names):
        for right in names[index + 1:]:
            shared = lanes[left]["files"] & lanes[right]["files"]
            if shared:
                errors.append(
                    f"Lanes {left} and {right} both name {', '.join(sorted(shared))}: "
                    "put them in one lane, in order"
                )

    edges: set[tuple[str, str]] = set()
    for name, data in lanes.items():
        for task_id, task in data["tasks"].items():
            for dep in re.findall(r"\bT[\d.]+\b", task["fields"].get("Depends on", "")):
                if dep not in by_id:
                    errors.append(f"{task_id} depends on {dep}, which does not exist")
                elif by_id[dep] != name:
                    edges.add((by_id[dep], name))

    # A cycle between lanes would make the merge order impossible to satisfy.
    graph: dict[str, set[str]] = {name: set() for name in names}
    for before, after in edges:
        graph[before].add(after)
    order, seen = [], set()

    def visit(node: str, stack: tuple[str, ...]) -> None:
        if node in stack:
            errors.append(f"merge-order cycle: {' -> '.join(stack + (node,))}")
            return
        if node in seen:
            return
        for nxt in sorted(graph[node]):
            visit(nxt, stack + (node,))
        seen.add(node)
        order.append(node)

    for name in names:
        visit(name, ())

    # Post-order DFS appends a lane after its dependencies, so reverse for the merge order.
    merge_order = list(reversed(order))
    if edges and not errors:
        print("merge order from cross-lane dependencies: " + " -> ".join(merge_order))
    if errors:
        for error in errors:
            print(f"FAIL {error}")
        return 1
    print("ok")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
