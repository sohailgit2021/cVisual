import type { ExecutionEvent } from "@/lib/contracts/events";
import type { CompileDiagnostic, ExecutionResult } from "@/lib/contracts/state";
import { CompileError } from "./ast";
import { EXECUTION_LIMITS, Interpreter, makeType } from "./interpreter";

export { EXECUTION_LIMITS, makeType };

function failure(
  diagnostics: CompileDiagnostic[],
  kind: "COMPILE_ERROR" | "SANDBOX_ERROR",
  message: string,
  line?: number,
  column?: number,
): ExecutionResult {
  const event: ExecutionEvent = {
    id: "e0",
    sequence: 0,
    timestamp: 0,
    type: "ERROR",
    sourceLine: line ?? null,
    function: null,
    frameId: null,
    payload: { error: { kind, message, line, column } },
  };
  return {
    ok: false,
    events: [event],
    diagnostics,
    truncated: false,
    durationMs: 0,
    limits: {
      maxSteps: EXECUTION_LIMITS.maxSteps,
      maxEvents: EXECUTION_LIMITS.maxEvents,
      maxOutputBytes: EXECUTION_LIMITS.maxOutputBytes,
      maxSourceBytes: EXECUTION_LIMITS.maxSourceBytes,
      timeoutMs: EXECUTION_LIMITS.timeoutMs,
      maxHeapBytes: EXECUTION_LIMITS.maxHeapBytes,
    },
  };
}

/**
 * Orchestrator entry point. Every program is treated as untrusted input:
 * it is parsed and interpreted inside a pure module with hard step, time,
 * heap and output limits, and no access to IO, timers, network or globals.
 */
export function runProgram(source: string, inputs = ""): ExecutionResult {
  if (typeof source !== "string" || source.trim().length === 0) {
    return failure(
      [{ line: 1, column: 1, message: "Source is empty", severity: "error" }],
      "COMPILE_ERROR",
      "Source is empty",
      1,
      1,
    );
  }
  if (source.length > EXECUTION_LIMITS.maxSourceBytes) {
    return failure(
      [
        {
          line: 1,
          column: 1,
          message: `Source exceeds ${EXECUTION_LIMITS.maxSourceBytes} bytes`,
          severity: "error",
        },
      ],
      "COMPILE_ERROR",
      "Source too large",
      1,
      1,
    );
  }

  try {
    const interpreter = new Interpreter(source, inputs);
    return interpreter.run();
  } catch (error) {
    if (error instanceof CompileError) {
      return failure(
        [
          {
            line: error.line,
            column: error.column,
            message: error.message,
            severity: "error",
          },
        ],
        "COMPILE_ERROR",
        error.message,
        error.line,
        error.column,
      );
    }
    return failure(
      [],
      "SANDBOX_ERROR",
      error instanceof Error ? error.message : "Unknown sandbox failure",
    );
  }
}
