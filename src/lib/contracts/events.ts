/**
 * CVisual shared contracts — execution events.
 *
 * This file is the ONLY thing the visualization engine is allowed to know about
 * the execution worker. It never learns how C is lexed, parsed or executed.
 */

export type CTypeKind = "int" | "float" | "double" | "char" | "void";

export interface CTypeInfo {
  /** Base kind, e.g. `int`. */
  kind: CTypeKind;
  /** Number of `*` levels, 0 for a plain scalar. */
  pointerDepth: number;
  /** Length when the declaration is an array (`int a[5]` -> 5). */
  arrayLength?: number;
  /** Human readable rendering, e.g. `int *`, `char[4]`. */
  display: string;
  /** Size in (simulated) bytes of one element. */
  size: number;
}

export type ScalarValue = number | string | null;

export interface VariableSnapshot {
  id: string;
  name: string;
  type: CTypeInfo;
  address: number;
  /** Scalar value, or null when uninitialized. */
  value: ScalarValue;
  /** Element values when the variable is an array. */
  elements?: ScalarValue[];
  /** Set when the variable is a pointer: the address it currently points to. */
  pointsTo?: number | null;
  scope: "global" | "local" | "parameter";
}

export interface ExecutionErrorInfo {
  kind:
    | "COMPILE_ERROR"
    | "RUNTIME_ERROR"
    | "TIMEOUT"
    | "MEMORY_LIMIT"
    | "SANDBOX_ERROR";
  message: string;
  line?: number;
  column?: number;
  hint?: string;
}

export const EXECUTION_EVENT_TYPES = [
  "PROGRAM_STARTED",
  "PROGRAM_FINISHED",
  "LINE_EXECUTED",
  "VARIABLE_CREATED",
  "VARIABLE_UPDATED",
  "VARIABLE_DESTROYED",
  "FUNCTION_ENTER",
  "FUNCTION_EXIT",
  "LOOP_ENTER",
  "LOOP_ITERATION",
  "LOOP_EXIT",
  "CONDITION_EVALUATED",
  "MEMORY_ALLOCATED",
  "MEMORY_FREED",
  "POINTER_CREATED",
  "POINTER_DEREFERENCED",
  "ARRAY_ACCESS",
  "OUTPUT_WRITTEN",
  "INPUT_READ",
  "ERROR",
] as const;

export type ExecutionEventType = (typeof EXECUTION_EVENT_TYPES)[number];

interface EventBase<TType extends ExecutionEventType, TPayload> {
  id: string;
  sequence: number;
  timestamp: number;
  type: TType;
  sourceLine: number | null;
  function: string | null;
  /** Frame identifier the event belongs to (null for globals / program level). */
  frameId: string | null;
  payload: TPayload;
}

export type ProgramStartedEvent = EventBase<
  "PROGRAM_STARTED",
  { entryPoint: string; sourceHash: string }
>;

export type ProgramFinishedEvent = EventBase<
  "PROGRAM_FINISHED",
  { exitCode: number; steps: number }
>;

export type LineExecutedEvent = EventBase<
  "LINE_EXECUTED",
  { line: number; snippet: string }
>;

export type VariableCreatedEvent = EventBase<
  "VARIABLE_CREATED",
  { variable: VariableSnapshot }
>;

export type VariableUpdatedEvent = EventBase<
  "VARIABLE_UPDATED",
  {
    variableId: string;
    name: string;
    previousValue: ScalarValue;
    value: ScalarValue;
    elementIndex?: number;
    pointsTo?: number | null;
    expression?: string;
  }
>;

export type VariableDestroyedEvent = EventBase<
  "VARIABLE_DESTROYED",
  { variableId: string; name: string }
>;

export type FunctionEnterEvent = EventBase<
  "FUNCTION_ENTER",
  {
    frameId: string;
    name: string;
    returnType: string;
    args: { name: string; value: ScalarValue }[];
    depth: number;
  }
>;

export type FunctionExitEvent = EventBase<
  "FUNCTION_EXIT",
  { frameId: string; name: string; returnValue: ScalarValue }
>;

export type LoopEnterEvent = EventBase<
  "LOOP_ENTER",
  { loopId: string; kind: "for" | "while" | "do-while"; line: number }
>;

export type LoopIterationEvent = EventBase<
  "LOOP_ITERATION",
  {
    loopId: string;
    iteration: number;
    watched: { name: string; value: ScalarValue }[];
  }
>;

export type LoopExitEvent = EventBase<
  "LOOP_EXIT",
  { loopId: string; iterations: number }
>;

export type ConditionEvaluatedEvent = EventBase<
  "CONDITION_EVALUATED",
  { expression: string; result: boolean; branch: "then" | "else" | "loop" }
>;

export type MemoryAllocatedEvent = EventBase<
  "MEMORY_ALLOCATED",
  {
    blockId: string;
    address: number;
    size: number;
    elementSize: number;
    elementCount: number;
    allocator: "malloc" | "calloc" | "realloc";
    zeroed: boolean;
  }
>;

export type MemoryFreedEvent = EventBase<
  "MEMORY_FREED",
  { blockId: string; address: number; danglingPointers: string[] }
>;

export type PointerCreatedEvent = EventBase<
  "POINTER_CREATED",
  {
    pointerId: string;
    pointerName: string;
    address: number;
    targetAddress: number | null;
    targetLabel: string | null;
  }
>;

export type PointerDereferencedEvent = EventBase<
  "POINTER_DEREFERENCED",
  {
    pointerName: string;
    targetAddress: number;
    targetLabel: string | null;
    mode: "read" | "write";
    value: ScalarValue;
  }
>;

export type ArrayAccessEvent = EventBase<
  "ARRAY_ACCESS",
  {
    variableId: string;
    name: string;
    index: number;
    mode: "read" | "write";
    value: ScalarValue;
    outOfBounds: boolean;
  }
>;

export type OutputWrittenEvent = EventBase<
  "OUTPUT_WRITTEN",
  { text: string; stream: "stdout" | "stderr" }
>;

export type InputReadEvent = EventBase<
  "INPUT_READ",
  {
    callee: string;
    format?: string;
    variableName: string;
    value: ScalarValue;
    rawInput: string;
  }
>;

export type ErrorEvent = EventBase<"ERROR", { error: ExecutionErrorInfo }>;

export type ExecutionEvent =
  | ProgramStartedEvent
  | ProgramFinishedEvent
  | LineExecutedEvent
  | VariableCreatedEvent
  | VariableUpdatedEvent
  | VariableDestroyedEvent
  | FunctionEnterEvent
  | FunctionExitEvent
  | LoopEnterEvent
  | LoopIterationEvent
  | LoopExitEvent
  | ConditionEvaluatedEvent
  | MemoryAllocatedEvent
  | MemoryFreedEvent
  | PointerCreatedEvent
  | PointerDereferencedEvent
  | ArrayAccessEvent
  | OutputWrittenEvent
  | InputReadEvent
  | ErrorEvent;
