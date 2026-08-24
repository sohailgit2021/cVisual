import type { ExecutionEvent } from "@/lib/contracts/events";
import type { ExecutionState } from "@/lib/contracts/state";

export interface Explanation {
  title: string;
  lines: string[];
  tone: "execution" | "success" | "change" | "error" | "scope" | "memory";
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "uninitialised";
  return String(value);
}

function hex(address: number): string {
  return `0x${address.toString(16).toUpperCase()}`;
}

/**
 * The educational layer is a pure projection of (event, state).
 * It never triggers execution, so toggling explanations cannot change a run.
 */
export function explainEvent(
  event: ExecutionEvent | null,
  state: ExecutionState,
): Explanation {
  if (!event) {
    return {
      title: "Ready when you are",
      lines: [
        "Press Run to execute the whole program, or Step to walk through it one event at a time.",
        "Every step shows which line runs and how memory changes because of it.",
      ],
      tone: "execution",
    };
  }

  switch (event.type) {
    case "PROGRAM_STARTED":
      return {
        title: "Program started",
        lines: [
          `The operating system calls ${event.payload.entryPoint}() first.`,
          "A stack frame will be created for it, holding its local variables.",
        ],
        tone: "execution",
      };

    case "LINE_EXECUTED":
      return {
        title: `Line ${event.payload.line} is executing`,
        lines: [
          event.payload.snippet || "This line runs next.",
          "The highlighted source line and the memory panel always describe the same moment in time.",
        ],
        tone: "execution",
      };

    case "VARIABLE_CREATED": {
      const variable = event.payload.variable;
      const isPointer = variable.type.pointerDepth > 0;
      const isArray = Boolean(variable.elements);
      return {
        title: `${variable.name} was created`,
        lines: [
          `${variable.type.display} ${variable.name} reserves ${
            variable.type.size * (variable.elements?.length ?? 1)
          } bytes in the current stack frame.`,
          `Its address is ${hex(variable.address)}.`,
          isArray
            ? "Array elements live next to each other in memory, which is why a[i] is just address + i * element size."
            : isPointer
              ? "A pointer stores an address — not a value. It is currently uninitialised."
              : "Until you assign something, the contents are whatever was left in that memory.",
        ],
        tone: "scope",
      };
    }

    case "VARIABLE_UPDATED": {
      const { name, previousValue, value, elementIndex, expression } = event.payload;
      const target = elementIndex === undefined ? name : `${name}[${elementIndex}]`;
      return {
        title: `${target} changed`,
        lines: [
          `${target}: ${formatValue(previousValue)} → ${formatValue(value)}`,
          expression ? `The right-hand side ${expression} was evaluated first.` : "",
          "The value is written into the memory cell reserved for this variable.",
        ].filter(Boolean),
        tone: "change",
      };
    }

    case "VARIABLE_DESTROYED":
      return {
        title: `${event.payload.name} left scope`,
        lines: [
          "The block that declared this variable ended, so its stack memory is released.",
          "Any pointer still holding that address is now dangling.",
        ],
        tone: "scope",
      };

    case "FUNCTION_ENTER":
      return {
        title: `${event.payload.name}() was called`,
        lines: [
          "A new stack frame is pushed on top of the call stack.",
          event.payload.args.length > 0
            ? `Parameters are copies: ${event.payload.args
                .map((arg) => `${arg.name} = ${formatValue(arg.value)}`)
                .join(", ")}.`
            : "This function takes no parameters.",
          "Locals declared inside only exist while this frame is alive.",
        ],
        tone: "scope",
      };

    case "FUNCTION_EXIT":
      return {
        title: `${event.payload.name}() returned`,
        lines: [
          event.payload.returnValue === null
            ? "The function returns nothing (void)."
            : `It hands back ${formatValue(event.payload.returnValue)} to its caller.`,
          "Its stack frame is popped and all of its locals disappear.",
        ],
        tone: "scope",
      };

    case "CONDITION_EVALUATED":
      return {
        title: `Condition evaluated to ${event.payload.result}`,
        lines: [
          event.payload.expression,
          event.payload.result
            ? "Because the condition is true (non-zero), the body runs."
            : "Because the condition is false (zero), this branch is skipped.",
          "In C any non-zero value is true — there is no separate boolean type by default.",
        ],
        tone: event.payload.result ? "success" : "change",
      };

    case "LOOP_ENTER":
      return {
        title: `${event.payload.kind} loop started`,
        lines: [
          "A loop repeats: initialise → check condition → run body → update → check again.",
          "Watch the loop panel to see how the variables evolve on every iteration.",
        ],
        tone: "execution",
      };

    case "LOOP_ITERATION":
      return {
        title: `Iteration ${event.payload.iteration}`,
        lines: [
          event.payload.watched
            .map((item) => `${item.name} = ${formatValue(item.value)}`)
            .join("   "),
          "Nothing new is allocated — the same memory cells are reused each iteration.",
        ].filter(Boolean),
        tone: "change",
      };

    case "MEMORY_ALLOCATED":
      return {
        title: `${event.payload.allocator}() reserved ${event.payload.size} bytes`,
        lines: [
          `The heap block starts at ${hex(event.payload.address)}.`,
          event.payload.zeroed
            ? "calloc() also zeroes the memory it hands back."
            : "malloc() does not initialise the memory — reading it before writing is undefined behaviour.",
          "Heap memory stays alive until you call free(), even when the function returns.",
        ],
        tone: "memory",
      };

    case "MEMORY_FREED":
      return {
        title: "Heap block released",
        lines: [
          `free() returns the block at ${hex(event.payload.address)} to the allocator.`,
          event.payload.danglingPointers.length > 0
            ? `${event.payload.danglingPointers.join(", ")} still hold${
                event.payload.danglingPointers.length === 1 ? "s" : ""
              } that address — they are now dangling pointers.`
            : "No pointer refers to it anymore.",
          "Using memory after free() is undefined behaviour, even if it seems to work.",
        ],
        tone: "memory",
      };

    case "POINTER_CREATED":
      return {
        title: `${event.payload.pointerName} points somewhere`,
        lines: [
          `${event.payload.pointerName} stores the address ${hex(
            event.payload.targetAddress ?? 0,
          )}.`,
          event.payload.targetLabel
            ? `That address is the memory of ${event.payload.targetLabel}.`
            : "That address is raw memory.",
          `*${event.payload.pointerName} means "the value stored at that address".`,
        ],
        tone: "memory",
      };

    case "POINTER_DEREFERENCED":
      return {
        title: `*${event.payload.pointerName} was ${
          event.payload.mode === "write" ? "written" : "read"
        }`,
        lines: [
          `The pointer holds ${hex(event.payload.targetAddress)}${
            event.payload.targetLabel ? `, the memory of ${event.payload.targetLabel}` : ""
          }.`,
          event.payload.mode === "write"
            ? `Writing through the pointer changes ${
                event.payload.targetLabel ?? "that memory"
              } to ${formatValue(event.payload.value)} — the pointer itself does not change.`
            : `Reading through the pointer produced ${formatValue(event.payload.value)}.`,
        ],
        tone: "memory",
      };

    case "ARRAY_ACCESS":
      return {
        title: `${event.payload.name}[${event.payload.index}] ${
          event.payload.mode === "write" ? "written" : "read"
        }`,
        lines: [
          `The compiler computes the address as ${event.payload.name} + ${event.payload.index} × element size.`,
          event.payload.outOfBounds
            ? "This index is outside the array — C performs no bounds checking, so this corrupts other memory."
            : `Current value: ${formatValue(event.payload.value)}.`,
        ],
        tone: event.payload.outOfBounds ? "error" : "change",
      };

    case "OUTPUT_WRITTEN":
      return {
        title: "Output produced",
        lines: [
          `printf wrote: ${JSON.stringify(event.payload.text)}`,
          "Formatted output is built from the format string plus the argument values.",
        ],
        tone: "success",
      };

    case "PROGRAM_FINISHED":
      return {
        title: "Program finished",
        lines: [
          `main() returned ${event.payload.exitCode}. Exit code 0 means success.`,
          `${state.output.length} output chunk(s) were produced during this run.`,
          "Use the timeline to rewind and inspect any earlier moment.",
        ],
        tone: "success",
      };

    case "ERROR":
      return {
        title: event.payload.error.kind.replace(/_/g, " "),
        lines: [
          event.payload.error.message,
          event.payload.error.hint ?? "Fix the highlighted line and run again.",
        ],
        tone: "error",
      };

    default:
      return {
        title: "Execution step",
        lines: ["The execution state advanced."],
        tone: "execution",
      };
  }
}
