# CVisual architecture

```
React/Next client
      ↓  POST /api/execution/run  (or SSE /api/execution/stream)
Execution orchestrator (route handler)
      ↓
Execution worker  (src/lib/engine — pure, sandboxed module)
      ↓
ExecutionEvent[]  (src/lib/contracts)
      ↓
Deterministic reducer (src/lib/execution/reducer.ts)
      ↓
ExecutionState
      ↓
Visualization engine (src/components/memory | execution | output)
```

## Layer rules

1. **contracts** (`src/lib/contracts`) — the only shared vocabulary. Discriminated
   `ExecutionEvent` union plus `ExecutionState` and its models (StackFrame, Variable,
   HeapBlock, PointerRelationship, OutputEntry, ExecutionError).
2. **engine** (`src/lib/engine`) — lexer → parser → instrumented interpreter for a C subset.
   It emits events only; it never touches React, the database, the network or the filesystem.
3. **execution** (`src/lib/execution`) — `reduce(state, event)` and `buildTimeline(events)`.
   Pure and deterministic: the same events always rebuild the same state, which is what makes
   Step, Replay and the Time Machine one implementation instead of three.
4. **components** — consume `ExecutionState` only. The visualization engine has no idea how C
   is compiled or executed.

## Why an instrumented interpreter instead of gcc

The target runtime for this deployment has no container runtime available, and running a real
compiler in-process would violate the security model. The interpreter is a drop-in worker: it
produces exactly the same `ExecutionEvent[]` contract a gcc + ptrace/valgrind worker would, so
swapping it out later requires no frontend change. Instrumentation is free and complete —
every variable creation, pointer dereference and heap operation is observable.

## Event → state → pixels

* `LINE_EXECUTED` moves the editor highlight and the frame's `currentLine`.
* `VARIABLE_CREATED/UPDATED/DESTROYED` mutate the variable list of one frame; the card animates
  its value change (150–400 ms) and pulses when `lastChangedAt === currentEvent.sequence`.
* `FUNCTION_ENTER/EXIT` push/pop stack frames with entry/exit animation.
* `MEMORY_ALLOCATED/FREED` maintain heap blocks and mark dangling pointer relationships.
* `POINTER_CREATED/DEREFERENCED` maintain the SVG pointer graph.
* The timeline stores one pre-folded state per event index, so seeking is O(1).
