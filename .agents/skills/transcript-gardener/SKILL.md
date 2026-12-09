---
name: transcript-gardener
description: >-
  Retrospective over recent work in this repo: finds corrections and friction the user had to repeat,
  rework cycles (revert, redo, "fix review findings"), and numbers or docs that went stale, then proposes
  minimal rule, script or test changes. Use for "run the gardener", "learn from today", "what keeps going
  wrong", "review my recent sessions", or a periodic rule-gardening pass. Propose-only: never edits rules.
---

# Transcript Gardener

Ported from the Antigravity skill of the same name. Same method, new inputs: Claude Code session logs, the
project chat, and GitHub history replace Antigravity's `brain/*/transcript.jsonl`.

Goal: find **repeated friction** (the same thing fixed, corrected or re-explained 2+ times) and turn it into the
cheapest durable fix. Order of leverage, highest first:

1. **A deterministic check** — a test, `npm run check` step, script or CI rule. Prose rules are ignored under load; a failing test is not.
2. **A sharp rule** in `.agents/rules/*.md` (shared with Antigravity; `CLAUDE.md` only imports them) or a skill. Every added line must be paired with a line to delete, so rule size stays flat.
3. **A live-state doc** (`docs/roadmap.md`, `docs/core_mechanics.md`) when the user keeps re-stating a fact or decision.

**Propose-only.** Edit no rule, script, skill, memory or config until the user approves numbered items. Write nothing
outside the repo without showing the user first.

## Step 1 — Collect evidence (use every source that is reachable, and say which were not)

**A. Local Claude Code sessions** (always available; this machine only):

```bash
python3 .agents/skills/transcript-gardener/scripts/collect_transcripts.py \
  --workspace "$(pwd)" --since YYYY-MM-DD --exclude-session <current-session-id>
```

Prints each session's user turns. Sessions started by a coordinator carry the human's words as `[USER]` (from
`<cited author="user">`) and the coordinator's paraphrase as `[COORD]`. Treat `[COORD]` as context, never as
evidence of what the user said. Logs live in `~/.claude/projects/<cwd with / and . replaced by ->/`. Limits: only
sessions run on this machine; cloud/project threads leave no file here.

**B. Project chat and threads** (only when the `mcp__hearthbot__*` tools exist, i.e. you run as a project thread):
`read_project_chat` for the user's own messages (filter `author == "user"`; save the output to a file and filter with `jq`/python because it is huge), `list_threads` for the day's work, and `read_thread` on threads with many replies
(rework hides there). These contain the user's corrections, decisions and "ask me with options" requests. They do **not** contain the cloud sessions' tool calls.

**C. GitHub history** (needs `gh`):

```bash
gh pr list --state all --limit 60 --json number,title,state,createdAt,mergedAt,additions,deletions
gh pr view N --json comments,reviews          # review bodies; inline comments: gh api repos/{owner}/{repo}/pulls/N/comments
git log --since=YYYY-MM-DD --format='%h %s' | grep -iE 'revert|fix review|rework|restore|tune'
```

Rework signals: reverts, closed-unmerged PRs, "fix review findings" commits, a PR whose numbers changed 3+ times, tests loosened to pass, docs-catch-up PRs, "merge main into branch" repeats.

## Step 2 — Read current guardrails before proposing anything

Read `CLAUDE.md`, `.agents/rules/*.md`, `.agents/skills/*/SKILL.md`, `package.json` scripts (`npm run check`), `.github/workflows/`. Run `wc -c` on rule files. Never propose a rule that already exists; propose pruning duplicates instead. Check the user's auto-memory index (`~/.claude/projects/*/memory/MEMORY.md`) for entries that today's behavior contradicts. Report those, do not edit them.

## Step 3 — Filter hard

Keep a pattern only if it occurred **2+ times**, or once with a large cost (a revert, a wrong number shipped in docs). Drop typos, one-off tasks and anything the tooling already enforces. For each pattern record: the evidence (session/PR/message, with times), the count, the root cause (not the symptom), and why the existing guardrails missed it.

Lenses for this repo:

- **Stale numbers/docs:** a value in `docs/core_mechanics.md`, README or a PR body that disagreed with code. Candidate: a spec that asserts documented constants against code.
- **Measurement validity:** balance or win-rate claims from a simulator (run length, setup, run count, enemy mix not matching the mission generator). Candidate: a committed simulator script with a fixed protocol and confidence intervals.
- **Rework cycles:** what was built before a gating decision, review or look-at-it step? Candidate: a gate earlier in the flow.
- **Defects found by adversarial review that a test could have caught** (resource disposal, missing consumer of a changed constant, budgets).
- **Re-explained preferences:** things the user restated across threads. Candidate: one line in `.agents/rules/` or project instructions, whichever the agent that needs it actually reads. Cloud threads do not read local memory.
- **Parallel-work friction:** catch-up merges, stale branches, missing CI or branch protection.

## Step 4 — Report

Deliver in chat (a short doc only if the user asks), with:

1. **Coverage:** sources read, sources not reachable, date range, counts, rule-file sizes. Be plain about gaps and about thin samples (one day is thin; say which findings rest on 2 data points).
2. **Findings**, ranked by leverage: pattern, count and evidence, root cause, proposed fix, the exact check or rule text, what to delete to pay for it.
3. **Weak ideas:** proposals you considered and rejected, and why. Push back on ideas that add process without removing a failure.
4. **Approval prompt:** numbered items to apply. Edit nothing until answered.

Be brutally honest: if the data shows the user's own process caused the churn, say so.
