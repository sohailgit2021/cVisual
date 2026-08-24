# ADR 0001 — Event-sourced visualization

## Status
Accepted.

## Context
The product must support Run, Step Into/Over/Out, Pause, Reset, Replay and a Time Machine that
can jump to any earlier moment, on desktop, tablet and mobile, with all views synchronized.

## Decision
Execution produces an append-only `ExecutionEvent[]`. The UI never talks to the engine for
state; it folds events with a pure reducer and pre-computes one `ExecutionState` per index.

## Consequences
* Step, Replay and Time Machine are the same operation: move a cursor.
* State reconstruction is testable without a browser (`/api/tests`).
* Long runs must be bounded — the engine truncates at 12 000 events and the reducer keeps a
  rolling window for the flow log and console output.
* Streaming (SSE) and batch responses are interchangeable because the payload is identical.

# ADR 0002 — Interpreter as the execution worker

## Status
Accepted for this deployment target.

## Context
The runtime has no container sandbox and the API process must never execute untrusted native
code. A real gcc worker requires container isolation that is not available here.

## Decision
Implement an instrumented interpreter for a C subset that emits the same event contract.

## Consequences
* Full instrumentation (variables, pointers, heap) with no ptrace/valgrind complexity.
* A subset of C is supported (MVP1–MVP3 minus structs); unsupported constructs produce clear
  educational errors instead of silent misbehaviour.
* Replacing the worker later is a backend-only change.
