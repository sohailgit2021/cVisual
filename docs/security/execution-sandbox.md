# Execution security model

Every submitted program is treated as hostile input.

## Enforced today (in-process interpreter)

| Control | Value | Where |
| --- | --- | --- |
| Source size limit | 40 000 bytes | `runProgram()` |
| Step limit | 200 000 interpreter steps | `Interpreter.tick()` |
| Wall-clock timeout | 4 000 ms | `Interpreter.tick()` |
| Loop iteration limit | 100 000 per loop | `execWhile` / `execFor` |
| Call depth limit | 200 frames | `callFunction()` |
| Heap limit | 1 MiB | `evalAllocation()` |
| Output limit | 20 000 bytes | `writeOutput()` |
| Event history limit | 12 000 events (then truncated) | `emit()` |

The interpreter has **no** host bindings: no `fs`, no `net`, no `child_process`, no `eval`, no
timers, no environment access. Only a fixed allow-list of library functions is callable
(`printf`, `puts`, `putchar`, `malloc`, `calloc`, `realloc`, `free`, `abs`, `fabs`, `sqrt`,
`pow`, `strlen`). Anything else — including `system()`, `fopen()`, `socket()` — raises a
runtime error instead of executing. Memory is a `Map<address, value>` owned by the interpreter
instance, so a program can never address host memory; out-of-bounds, use-after-free and double
free are detected and reported as teaching moments.

## Required before production with a real compiler

If the interpreter is replaced by gcc/clang in a worker, the following must exist before
deployment: container isolation (gVisor/Firecracker or rootless container per run), seccomp
syscall filtering, dropped capabilities, read-only root filesystem with a tmpfs work dir,
no network namespace, cgroup CPU/memory/pids limits, wall-clock kill, output truncation, and
automatic container teardown. The API must never share credentials or environment secrets with
the worker; results travel back as `ExecutionEvent[]` JSON only.

## Abuse tests

`GET /api/tests` runs the security suite: infinite loops, oversized allocations, output floods,
forbidden function calls (`system`), and invalid memory access. All must be contained.
