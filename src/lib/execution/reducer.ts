import type { ExecutionEvent, ScalarValue } from "@/lib/contracts/events";
import type {
  ExecutionState,
  FlowStep,
  HeapBlock,
  LoopState,
  PointerRelationship,
  StackFrame,
  Variable,
} from "@/lib/contracts/state";

const MAX_FLOW_STEPS = 60;
const MAX_OUTPUT_ENTRIES = 400;

export function createInitialState(): ExecutionState {
  return {
    status: "READY",
    currentLine: null,
    callStack: [],
    heap: [],
    globals: [],
    output: [],
    pointers: [],
    loops: [],
    flow: [],
    inputEntries: [],
    currentEventIndex: -1,
    lastEventType: null,
    exitCode: null,
    stepsExecuted: 0,
  };
}

function pushFlow(state: ExecutionState, step: FlowStep): FlowStep[] {
  const next = [...state.flow, step];
  return next.length > MAX_FLOW_STEPS ? next.slice(next.length - MAX_FLOW_STEPS) : next;
}

function classifyTarget(
  state: ExecutionState,
  address: number | null,
): { kind: PointerRelationship["targetKind"]; label: string | null } {
  if (address === null || address === 0) return { kind: "null", label: "NULL" };
  for (const block of state.heap) {
    if (address >= block.address && address < block.address + block.size) {
      const index = Math.floor((address - block.address) / block.elementSize);
      return {
        kind: block.state === "freed" ? "dangling" : "heap",
        label: `${block.id}[${index}]`,
      };
    }
  }
  const scan = (variables: Variable[]): string | null => {
    for (const variable of variables) {
      if (variable.address === address) return variable.name;
      if (variable.elements) {
        const span = variable.elements.length * variable.type.size;
        if (address > variable.address && address < variable.address + span) {
          const index = Math.floor((address - variable.address) / variable.type.size);
          return `${variable.name}[${index}]`;
        }
      }
    }
    return null;
  };
  for (let i = state.callStack.length - 1; i >= 0; i -= 1) {
    const label = scan(state.callStack[i].variables);
    if (label) return { kind: "stack", label };
  }
  const globalLabel = scan(state.globals);
  if (globalLabel) return { kind: "stack", label: globalLabel };
  return { kind: "unknown", label: null };
}

function mapFrames(
  frames: StackFrame[],
  frameId: string | null,
  updater: (frame: StackFrame) => StackFrame,
): StackFrame[] {
  return frames.map((frame) => (frame.id === frameId ? updater(frame) : frame));
}

function updateVariable(
  variables: Variable[],
  variableId: string,
  updater: (variable: Variable) => Variable,
): { variables: Variable[]; changed: boolean } {
  let changed = false;
  const next = variables.map((variable) => {
    if (variable.id !== variableId) return variable;
    changed = true;
    return updater(variable);
  });
  return { variables: next, changed };
}

/**
 * Pure, deterministic transition: (state, event) -> state.
 * Given the same inputs it always produces the same output, which is what
 * makes Step, Replay and the Time Machine share one implementation.
 */
export function reduce(state: ExecutionState, event: ExecutionEvent): ExecutionState {
  const base: ExecutionState = {
    ...state,
    currentEventIndex: event.sequence,
    lastEventType: event.type,
  };

  switch (event.type) {
    case "PROGRAM_STARTED":
      return {
        ...base,
        status: "RUNNING",
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: "Program started",
          detail: `Execution begins at ${event.payload.entryPoint}()`,
          tone: "execution",
          line: null,
        }),
      };

    case "PROGRAM_FINISHED":
      return {
        ...base,
        status: "COMPLETED",
        currentLine: null,
        exitCode: event.payload.exitCode,
        stepsExecuted: event.payload.steps,
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: "Program finished",
          detail: `Exit code ${event.payload.exitCode}`,
          tone: "success",
          line: null,
        }),
      };

    case "LINE_EXECUTED":
      return {
        ...base,
        currentLine: event.payload.line,
        callStack: mapFrames(base.callStack, event.frameId, (frame) => ({
          ...frame,
          currentLine: event.payload.line,
        })),
      };

    case "FUNCTION_ENTER": {
      const frame: StackFrame = {
        id: event.payload.frameId,
        name: event.payload.name,
        returnType: event.payload.returnType,
        depth: event.payload.depth,
        variables: [],
        currentLine: event.sourceLine,
        returnValue: null,
        args: event.payload.args,
      };
      return {
        ...base,
        callStack: [...base.callStack, frame],
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `${event.payload.name}() entered`,
          detail:
            event.payload.args.length > 0
              ? `Arguments: ${event.payload.args
                  .map((arg) => `${arg.name} = ${arg.value}`)
                  .join(", ")}`
              : "New stack frame pushed",
          tone: "scope",
          line: event.sourceLine,
        }),
      };
    }

    case "FUNCTION_EXIT": {
      const callStack = base.callStack.filter((frame) => frame.id !== event.payload.frameId);
      return {
        ...base,
        callStack,
        pointers: base.pointers.map((pointer) =>
          pointer.fromVariableId.startsWith(`${event.payload.frameId}#`)
            ? { ...pointer, active: false }
            : pointer,
        ),
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `${event.payload.name}() returned`,
          detail:
            event.payload.returnValue === null
              ? "Stack frame popped"
              : `Return value ${event.payload.returnValue}`,
          tone: "scope",
          line: event.sourceLine,
        }),
      };
    }

    case "VARIABLE_CREATED": {
      const variable: Variable = {
        ...event.payload.variable,
        lastChangedAt: event.sequence,
        lastChangedIndex: null,
      };
      if (variable.scope === "global") {
        return { ...base, globals: [...base.globals, variable] };
      }
      return {
        ...base,
        callStack: mapFrames(base.callStack, event.frameId, (frame) => ({
          ...frame,
          variables: [...frame.variables, variable],
        })),
      };
    }

    case "VARIABLE_UPDATED": {
      const { variableId, value, elementIndex, pointsTo } = event.payload;

      if (variableId.startsWith("heap:")) {
        const blockId = variableId.slice(5);
        return {
          ...base,
          heap: base.heap.map((block) => {
            if (block.id !== blockId) return block;
            const values = [...block.values];
            values[elementIndex ?? 0] = value;
            return { ...block, values, lastChangedAt: event.sequence };
          }),
        };
      }

      const apply = (variable: Variable): Variable => {
        if (elementIndex !== undefined && variable.elements) {
          const elements = [...variable.elements];
          elements[elementIndex] = value;
          return {
            ...variable,
            elements,
            lastChangedAt: event.sequence,
            lastChangedIndex: elementIndex,
          };
        }
        return {
          ...variable,
          value,
          pointsTo:
            variable.type.pointerDepth > 0
              ? typeof value === "number"
                ? value
                : (pointsTo ?? null)
              : variable.pointsTo,
          lastChangedAt: event.sequence,
          lastChangedIndex: null,
        };
      };

      let handled = false;
      const callStack = base.callStack.map((frame) => {
        const result = updateVariable(frame.variables, variableId, apply);
        if (!result.changed) return frame;
        handled = true;
        return { ...frame, variables: result.variables };
      });
      if (handled) return { ...base, callStack };

      const globalsResult = updateVariable(base.globals, variableId, apply);
      return { ...base, globals: globalsResult.variables };
    }

    case "VARIABLE_DESTROYED":
      return {
        ...base,
        callStack: mapFrames(base.callStack, event.frameId, (frame) => ({
          ...frame,
          variables: frame.variables.filter(
            (variable) => variable.id !== event.payload.variableId,
          ),
        })),
        pointers: base.pointers.map((pointer) =>
          pointer.fromVariableId === event.payload.variableId
            ? { ...pointer, active: false }
            : pointer,
        ),
      };

    case "LOOP_ENTER": {
      const loop: LoopState = {
        id: event.payload.loopId,
        kind: event.payload.kind,
        line: event.payload.line,
        iterations: [],
        active: true,
      };
      return {
        ...base,
        loops: [...base.loops.filter((item) => item.id !== loop.id), loop],
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `${event.payload.kind} loop`,
          detail: "initialize → condition → body → increment",
          tone: "execution",
          line: event.payload.line,
        }),
      };
    }

    case "LOOP_ITERATION":
      return {
        ...base,
        loops: base.loops.map((loop) =>
          loop.id === event.payload.loopId
            ? {
                ...loop,
                iterations: [
                  ...loop.iterations.slice(-49),
                  {
                    loopId: loop.id,
                    iteration: event.payload.iteration,
                    watched: event.payload.watched,
                  },
                ],
              }
            : loop,
        ),
      };

    case "LOOP_EXIT":
      return {
        ...base,
        loops: base.loops.map((loop) =>
          loop.id === event.payload.loopId ? { ...loop, active: false } : loop,
        ),
      };

    case "CONDITION_EVALUATED":
      return {
        ...base,
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `Condition ${event.payload.result ? "true" : "false"}`,
          detail: event.payload.expression,
          tone: event.payload.result ? "success" : "change",
          line: event.sourceLine,
        }),
      };

    case "MEMORY_ALLOCATED": {
      const block: HeapBlock = {
        id: event.payload.blockId,
        address: event.payload.address,
        size: event.payload.size,
        elementSize: event.payload.elementSize,
        elementCount: event.payload.elementCount,
        values: Array.from({ length: event.payload.elementCount }, () =>
          event.payload.zeroed ? 0 : (null as ScalarValue),
        ),
        state: "allocated",
        allocator: event.payload.allocator,
        allocatedAtLine: event.sourceLine,
        freedAtLine: null,
        lastChangedAt: event.sequence,
      };
      return {
        ...base,
        heap: [...base.heap, block],
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `${event.payload.allocator}()`,
          detail: `${event.payload.size} bytes at 0x${event.payload.address
            .toString(16)
            .toUpperCase()}`,
          tone: "memory",
          line: event.sourceLine,
        }),
      };
    }

    case "MEMORY_FREED":
      return {
        ...base,
        heap: base.heap.map((block) =>
          block.id === event.payload.blockId
            ? { ...block, state: "freed", freedAtLine: event.sourceLine }
            : block,
        ),
        pointers: base.pointers.map((pointer) =>
          pointer.targetAddress === event.payload.address
            ? { ...pointer, targetKind: "dangling" }
            : pointer,
        ),
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: "free()",
          detail:
            event.payload.danglingPointers.length > 0
              ? `Dangling pointer(s): ${event.payload.danglingPointers.join(", ")}`
              : "Heap block released",
          tone: "memory",
          line: event.sourceLine,
        }),
      };

    case "POINTER_CREATED": {
      const target = classifyTarget(base, event.payload.targetAddress);
      const relationship: PointerRelationship = {
        id: event.payload.pointerId,
        fromVariableId: event.payload.pointerId,
        fromLabel: event.payload.pointerName,
        targetAddress: event.payload.targetAddress ?? 0,
        targetLabel: event.payload.targetLabel ?? target.label,
        targetKind: target.kind,
        active: true,
      };
      return {
        ...base,
        pointers: [
          ...base.pointers.filter((pointer) => pointer.id !== relationship.id),
          relationship,
        ],
      };
    }

    case "POINTER_DEREFERENCED":
      return {
        ...base,
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `*${event.payload.pointerName} ${event.payload.mode}`,
          detail: `${event.payload.targetLabel ?? "memory"} = ${event.payload.value}`,
          tone: "memory",
          line: event.sourceLine,
        }),
      };

    case "ARRAY_ACCESS": {
      const apply = (variable: Variable): Variable => ({
        ...variable,
        lastChangedIndex: event.payload.index,
      });
      let handled = false;
      const callStack = base.callStack.map((frame) => {
        const result = updateVariable(frame.variables, event.payload.variableId, apply);
        if (!result.changed) return frame;
        handled = true;
        return { ...frame, variables: result.variables };
      });
      if (handled) return { ...base, callStack };
      const globalsResult = updateVariable(base.globals, event.payload.variableId, apply);
      return { ...base, globals: globalsResult.variables };
    }

    case "OUTPUT_WRITTEN": {
      const output = [
        ...base.output,
        {
          id: event.id,
          sequence: event.sequence,
          text: event.payload.text,
          stream: event.payload.stream,
        },
      ];
      return {
        ...base,
        output:
          output.length > MAX_OUTPUT_ENTRIES
            ? output.slice(output.length - MAX_OUTPUT_ENTRIES)
            : output,
      };
    }

    case "INPUT_READ":
      return {
        ...base,
        inputEntries: [
          ...base.inputEntries.slice(-MAX_OUTPUT_ENTRIES + 1),
          {
            id: event.id,
            sequence: event.sequence,
            variable: event.payload.variableName,
            value: String(event.payload.value ?? "NULL"),
            format: event.payload.format ?? event.payload.callee,
          },
        ],
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: `${event.payload.callee}() read input`,
          detail: `${event.payload.variableName} = ${event.payload.value ?? "NULL"}`,
          tone: "change",
          line: event.sourceLine,
        }),
      };

    case "ERROR":
      return {
        ...base,
        status: event.payload.error.kind,
        error: event.payload.error,
        currentLine: event.payload.error.line ?? base.currentLine,
        flow: pushFlow(base, {
          sequence: event.sequence,
          label: event.payload.error.kind.replace("_", " ").toLowerCase(),
          detail: event.payload.error.message,
          tone: "error",
          line: event.payload.error.line ?? null,
        }),
      };

    default:
      return base;
  }
}

/**
 * Pre-folds every prefix of the event list so the timeline / Time Machine can
 * jump to any position in O(1) without replaying events on each interaction.
 */
export function buildTimeline(events: ExecutionEvent[]): ExecutionState[] {
  const states: ExecutionState[] = [createInitialState()];
  let current = states[0];
  for (const event of events) {
    current = reduce(current, event);
    states.push(current);
  }
  return states;
}
