import type {
  ExecutionErrorInfo,
  ExecutionEvent,
  ScalarValue,
  VariableSnapshot,
} from "./events";

export type ProgramStatus =
  | "IDLE"
  | "COMPILING"
  | "READY"
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "COMPILE_ERROR"
  | "RUNTIME_ERROR"
  | "TIMEOUT"
  | "MEMORY_LIMIT"
  | "SANDBOX_ERROR";

export type Variable = VariableSnapshot & {
  /** Sequence number of the last event that touched the variable. */
  lastChangedAt: number | null;
  /** Element index touched most recently (arrays). */
  lastChangedIndex?: number | null;
};

export interface StackFrame {
  id: string;
  name: string;
  returnType: string;
  depth: number;
  variables: Variable[];
  currentLine: number | null;
  returnValue: ScalarValue;
  args: { name: string; value: ScalarValue }[];
}

export interface HeapBlock {
  id: string;
  address: number;
  size: number;
  elementSize: number;
  elementCount: number;
  values: ScalarValue[];
  state: "allocated" | "freed";
  allocator: "malloc" | "calloc" | "realloc";
  allocatedAtLine: number | null;
  freedAtLine: number | null;
  lastChangedAt: number | null;
}

export interface PointerRelationship {
  id: string;
  fromVariableId: string;
  fromLabel: string;
  targetAddress: number;
  targetLabel: string | null;
  targetKind: "stack" | "heap" | "unknown" | "null" | "dangling";
  active: boolean;
}

export interface OutputEntry {
  id: string;
  sequence: number;
  text: string;
  stream: "stdout" | "stderr";
}

export interface LoopIterationRecord {
  loopId: string;
  iteration: number;
  watched: { name: string; value: ScalarValue }[];
}

export interface LoopState {
  id: string;
  kind: "for" | "while" | "do-while";
  line: number;
  iterations: LoopIterationRecord[];
  active: boolean;
}

export interface FlowStep {
  sequence: number;
  label: string;
  detail: string;
  tone: "execution" | "success" | "change" | "error" | "scope" | "memory";
  line: number | null;
}

export interface InputEntry {
  id: string;
  sequence: number;
  variable: string;
  value: string;
  format: string;
}

export interface ExecutionState {
  status: ProgramStatus;
  currentLine: number | null;
  callStack: StackFrame[];
  heap: HeapBlock[];
  globals: Variable[];
  output: OutputEntry[];
  pointers: PointerRelationship[];
  loops: LoopState[];
  flow: FlowStep[];
  inputEntries: InputEntry[];
  currentEventIndex: number;
  lastEventType: ExecutionEvent["type"] | null;
  error?: ExecutionErrorInfo;
  exitCode: number | null;
  stepsExecuted: number;
}

export interface CompileDiagnostic {
  line: number;
  column: number;
  message: string;
  severity: "error" | "warning";
}

export interface ExecutionResult {
  ok: boolean;
  events: ExecutionEvent[];
  diagnostics: CompileDiagnostic[];
  truncated: boolean;
  durationMs: number;
  limits: {
    maxSteps: number;
    maxEvents: number;
    maxOutputBytes: number;
    maxSourceBytes: number;
    timeoutMs: number;
    maxHeapBytes: number;
  };
}
