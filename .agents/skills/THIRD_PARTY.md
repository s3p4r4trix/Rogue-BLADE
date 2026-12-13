# Third-party skills

Vendored unmodified (MIT). Project rules in `.agents/rules/` and `docs/core_mechanics.md` win on any conflict. Skills are not auto-invoked by default: use them on request or where their description clearly applies. Do not rely on any skill's "must always invoke" language; the project's own `verify` and `interrogate` skills remain the PR gates.

## obra/superpowers @ 522986d
Source: https://github.com/obra/superpowers (skills/)

Vendored: `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `receiving-code-review`.

Not vendored, on purpose:
- `using-superpowers`: forces skill invocation before any response; overrides project startup reading.
- `brainstorming`, `writing-plans`: write specs/plans to `docs/superpowers/`, hard-gate on approval; brainstorming ships a local HTTP server (`server.cjs`) that loads a remote logo.
- `subagent-driven-development`, `executing-plans`, `dispatching-parallel-agents`: conflict with the "no subagents unless asked" rule.
- `requesting-code-review`: overlaps `interrogate`.
- `finishing-a-development-branch`, `using-git-worktrees`: conflict with the fixed branch/PR flow.
- `writing-skills`, `diagnosing-superpowers`: skill-authoring and Superpowers bug-report tooling.

Known friction: `test-driven-development` ("delete code written before the test") is stricter than `vitest-sdet.md`; read both. Cross-references to excluded superpowers skills are dead.

## addyosmani/agent-skills @ 57d90c8
Source: https://github.com/addyosmani/agent-skills (skills/)

Vendored: `source-driven-development`, `incremental-implementation` (with its `definition-of-done.md` reference).

Not vendored: the other 24 skills. Most target generic web/backend work (APIs, DB, CI/CD, observability) or overlap existing skills (`doubt-driven-development` and `code-review-and-quality` vs `interrogate`, `browser-testing-with-devtools` vs `verify`, `spec-driven-development` and `planning-and-task-breakdown` write root `SPEC.md` and `tasks/plan.md`, bypassing `docs/`). Hooks, commands and agents from the repo are not installed.

Known friction: `incremental-implementation` references skills not installed here (`git-workflow-and-versioning`, `test-driven-development` "Discover the Stack"). Examples are React/DB flavoured.

## Licences

### obra/superpowers
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### addyosmani/agent-skills
MIT License

Copyright (c) 2025 Addy Osmani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
