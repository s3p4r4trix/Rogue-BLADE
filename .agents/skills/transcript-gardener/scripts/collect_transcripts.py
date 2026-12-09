#!/usr/bin/env python3
"""
collect_transcripts.py — Extract user prompts and friction signals from Claude Code
session logs (~/.claude/projects/<slug>/*.jsonl) for one workspace.
Read-only, standard library only.

Why: the gardener needs the *human's* words (corrections, re-explanations), not tool
output. Sessions spawned by a coordinator carry the human's words inside <cited
author="user"> tags in a relay message, so those are extracted separately from the
coordinator's paraphrase (<note>), which is not evidence of what the user said.
"""

import argparse
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

PROJECTS_ROOT = Path.home() / ".claude" / "projects"
CITED_RE = re.compile(r'<cited author="user">(.*?)</cited>', re.DOTALL)
NOTE_RE = re.compile(r"<note>(.*?)</note>", re.DOTALL)
WAKE_MSG_RE = re.compile(r"<message[^>]*from=\"human\"[^>]*>(.*?)</message>", re.DOTALL)
CORRECTION_RE = re.compile(
    r"\b(revert|undo|roll ?back|instead|not what i|wrong|why did you|don'?t|stop|again|"
    r"i (said|asked|told)|too much|that'?s not|no[,.] )\b",
    re.IGNORECASE,
)


def workspace_slug(workspace: Path) -> str:
    """Claude Code names a project folder after the cwd with '/' and '.' replaced by '-'."""
    return re.sub(r"[/.]", "-", str(workspace))


def message_text(message) -> str:
    """Flatten a message body to its text blocks; tool_result blocks are deliberately dropped."""
    content = message.get("content") if isinstance(message, dict) else message
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            block.get("text", "") for block in content
            if isinstance(block, dict) and block.get("type") == "text"
        )
    return ""


def clean(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 3] + "..."


def parse_session(path: Path, limit: int):
    turns, first_ts, last_ts, corrections = [], None, None, 0
    with path.open("r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            timestamp = entry.get("timestamp")
            if timestamp:
                first_ts = first_ts or timestamp
                last_ts = timestamp
            if entry.get("type") != "user" or entry.get("isSidechain"):
                continue
            text = message_text(entry.get("message"))
            if not text.strip() or text.lstrip().startswith(("<system-reminder", "<command-")):
                continue
            quoted = CITED_RE.findall(text) + WAKE_MSG_RE.findall(text)
            if quoted:
                for q in quoted:
                    turns.append(("USER", clean(q, limit)))
                note = NOTE_RE.search(text)
                if note:
                    turns.append(("COORD", clean(note.group(1), limit)))
            elif "<relay" in text[:200] or "<wake" in text[:200]:
                note = NOTE_RE.search(text)
                turns.append(("COORD", clean(note.group(1) if note else text, limit)))
            elif entry.get("isMeta"):
                continue
            else:
                turns.append(("USER", clean(text, limit)))
    for kind, body in turns:
        if kind == "USER" and CORRECTION_RE.search(body):
            corrections += 1
    return turns, first_ts, last_ts, corrections


def main():
    parser = argparse.ArgumentParser(description="Collect recent Claude Code sessions for a workspace.")
    parser.add_argument("--workspace", default=".", help="Workspace path (default: cwd).")
    parser.add_argument("--since", help="ISO date (YYYY-MM-DD); overrides --days. Compared in local time.")
    parser.add_argument("--days", type=int, default=14)
    parser.add_argument("--limit", type=int, default=15, help="Max sessions printed.")
    parser.add_argument("--chars", type=int, default=400, help="Max chars per turn.")
    parser.add_argument("--exclude-session", action="append", default=[], help="Session id to skip (e.g. the current one).")
    args = parser.parse_args()

    workspace = Path(args.workspace).resolve()
    folder = PROJECTS_ROOT / workspace_slug(workspace)
    if not folder.is_dir():
        print(f"No Claude Code log folder for {workspace} (expected {folder}).")
        return
    if args.since:
        cutoff = datetime.fromisoformat(args.since).timestamp()
    else:
        cutoff = time.time() - args.days * 86400

    sessions = sorted(
        (p for p in folder.glob("*.jsonl") if p.stat().st_mtime >= cutoff and p.stem not in args.exclude_session),
        key=lambda p: p.stat().st_mtime, reverse=True,
    )
    print(f"# Session scan: {folder.name} | since {datetime.fromtimestamp(cutoff):%Y-%m-%d %H:%M} | {len(sessions)} candidate files\n")
    shown = 0
    for path in sessions:
        if shown >= args.limit:
            break
        turns, first_ts, last_ts, corrections = parse_session(path, args.chars)
        if not any(kind == "USER" for kind, _ in turns):
            continue
        shown += 1
        user_count = sum(1 for kind, _ in turns if kind == "USER")
        print(f"## [{shown}] {path.stem} | {first_ts} -> {last_ts} | {user_count} user turns | {corrections} correction-like")
        for index, (kind, body) in enumerate(turns, 1):
            print(f"  {index}. [{kind}] {body}")
        print()
    print(f"Sessions shown: {shown}. Sessions with no user-authored text are skipped (pure coordinator/automation).")
    print("Not covered: Antigravity (~/.gemini) history, other machines, GitHub PR/review history.")


if __name__ == "__main__":
    main()
