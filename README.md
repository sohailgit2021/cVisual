# CVisual

Interactive platform for learning C by watching memory change.

```
WRITE CODE → RUN / STEP → EXECUTION ENGINE → EXECUTION EVENTS → EXECUTION STATE
→ MEMORY VISUALIZATION → CODE HIGHLIGHT + MEMORY CHANGE → STUDENT UNDERSTANDS
```

## Layout

The deployment target is a single Next.js (App Router) + PostgreSQL runtime, so the monorepo
boundaries from the specification are preserved as strictly separated modules:

| Spec package | Here |
| --- | --- |
| `packages/contracts` | `src/lib/contracts` (events + state models, framework free) |
| `services/execution-worker` | `src/lib/engine` (lexer, parser, instrumented interpreter, hard limits) |
| `apps/api` | `src/app/api/**` (execution orchestrator, programs, progress, challenges, self-tests) |
| `apps/web` | `src/app/**` pages + `src/components/**` visualization engine |
| `database/` | `src/db/schema.ts` (Drizzle) + `src/db/seed.ts` |
| `tests/` | `src/lib/execution/self-test.ts`, served at `GET /api/tests` |
| `docs/` | `docs/architecture`, `docs/security`, `docs/decisions` |

## Routes

* `/` — landing page with an animated hero visualization
* `/playground` — the workspace (editor, memory, pointers, flow, timeline, explanation, output)
* `/dashboard` — progress, guided examples, saved programs, execution history
* `/challenges` — predict-before-run challenges
* `POST /api/execution/run` · `POST /api/execution/stream` (SSE) · `POST /api/execution/reset`
* `GET /api/tests` — execution engine, instrumentation, visualization and security suites

## Supported C subset

MVP1–MVP3 (structs excluded): `int`, `float`, `double`, `char`, arrays, pointers and pointer
arithmetic, functions and recursion, `if/else`, `for`, `while`, `do/while`, `break`, `continue`,
`printf/puts/putchar`, `malloc/calloc/realloc/free`, `sizeof`, casts. Unsupported constructs
produce educational compile or runtime errors rather than silent misbehaviour.

## Execution controls

Run · Pause · Continue · Step Into (F11) · Step Over (F10) · Step Out (Shift+F11) · Step Back ·
Reset · Time Machine slider (any position rebuilds the exact state at that moment).
