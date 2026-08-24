import type {
  CTypeInfo,
  CTypeKind,
  ExecutionEvent,
  ExecutionEventType,
  ScalarValue,
  VariableSnapshot,
} from "@/lib/contracts/events";
import type { CompileDiagnostic, ExecutionResult } from "@/lib/contracts/state";
import {
  CompileError,
  type Expr,
  type FunctionDecl,
  type Stmt,
  type TranslationUnit,
  type TypeSpec,
} from "./ast";
import { parse } from "./parser";

export const EXECUTION_LIMITS = {
  maxSteps: 200_000,
  maxEvents: 12_000,
  maxOutputBytes: 20_000,
  maxSourceBytes: 40_000,
  timeoutMs: 4_000,
  maxHeapBytes: 1_048_576,
  maxCallDepth: 200,
  maxLoopIterations: 100_000,
};

const STACK_BASE = 0x7ffc0000;
const HEAP_BASE = 0x00a00000;
const RODATA_BASE = 0x00400000;

class RuntimeError extends Error {
  line: number | null;
  hint?: string;

  constructor(message: string, line: number | null, hint?: string) {
    super(message);
    this.name = "RuntimeError";
    this.line = line;
    this.hint = hint;
  }
}

class LimitError extends Error {
  kind: "TIMEOUT" | "MEMORY_LIMIT";

  constructor(message: string, kind: "TIMEOUT" | "MEMORY_LIMIT") {
    super(message);
    this.kind = kind;
  }
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal {
  constructor(public value: EvalResult) {}
}

interface EvalResult {
  value: number;
  type: CTypeInfo;
  /** Set when the value came directly from a named pointer variable. */
  originName?: string;
}

interface VarRecord {
  id: string;
  name: string;
  type: CTypeInfo;
  address: number;
  isArray: boolean;
  length: number;
  frameId: string | null;
  scope: "global" | "local" | "parameter";
}

interface Frame {
  id: string;
  name: string;
  scopes: Map<string, VarRecord>[];
}

interface HeapBlockRecord {
  id: string;
  address: number;
  size: number;
  elementSize: number;
  elementCount: number;
  freed: boolean;
}

function baseSize(kind: CTypeKind): number {
  switch (kind) {
    case "char":
      return 1;
    case "double":
      return 8;
    case "float":
      return 4;
    case "void":
      return 1;
    default:
      return 4;
  }
}

export function makeType(
  kind: CTypeKind,
  pointerDepth: number,
  arrayLength?: number,
): CTypeInfo {
  const size = pointerDepth > 0 ? 8 : baseSize(kind);
  const stars = "*".repeat(pointerDepth);
  const display =
    arrayLength === undefined
      ? `${kind}${pointerDepth > 0 ? ` ${stars}` : ""}`
      : `${kind}${pointerDepth > 0 ? ` ${stars}` : ""}[${arrayLength}]`;
  return { kind, pointerDepth, arrayLength, display, size };
}

function pointeeType(type: CTypeInfo): CTypeInfo {
  if (type.pointerDepth <= 0) return makeType(type.kind, 0);
  return makeType(type.kind, type.pointerDepth - 1);
}

function isFloatType(type: CTypeInfo): boolean {
  return type.pointerDepth === 0 && (type.kind === "float" || type.kind === "double");
}

export class Interpreter {
  private unit: TranslationUnit;
  private sourceLines: string[];
  private events: ExecutionEvent[] = [];
  private sequence = 0;
  private steps = 0;
  private outputBytes = 0;
  private startedAt = 0;
  private truncated = false;
  private stopped = false;
  private inputBuffer: string;
  private inputCursor = 0;

  private memory = new Map<number, ScalarValue>();
  private owners = new Map<
    number,
    { variableId: string; name: string; index: number | null; kind: "variable" | "heap" }
  >();
  private labels = new Map<number, string>();
  private stringPool = new Map<number, string>();
  private stringCursor = RODATA_BASE;

  private stackCursor = STACK_BASE;
  private heapCursor = HEAP_BASE;
  private heapUsed = 0;
  private heapBlocks: HeapBlockRecord[] = [];

  private globals = new Map<string, VarRecord>();
  private frames: Frame[] = [];
  private frameCounter = 0;
  private loopCounter = 0;
  private functions = new Map<string, FunctionDecl>();
  private lastLine: number | null = null;

  constructor(source: string, inputs = "") {
    this.sourceLines = source.split("\n");
    this.inputBuffer = inputs;
    this.unit = parse(source);
    for (const fn of this.unit.functions) {
      if (fn.body.body.length > 0 || !this.functions.has(fn.name)) {
        this.functions.set(fn.name, fn);
      }
    }
  }

  // ---------------------------------------------------------------- events

  private get currentFrame(): Frame | null {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1] : null;
  }

  private emit<T extends ExecutionEventType>(
    type: T,
    payload: unknown,
    line: number | null,
  ): void {
    if (this.events.length >= EXECUTION_LIMITS.maxEvents) {
      this.truncated = true;
      throw new LimitError("Execution history truncated: too many events", "TIMEOUT");
    }
    const frame = this.currentFrame;
    this.events.push({
      id: `e${this.sequence}`,
      sequence: this.sequence,
      timestamp: this.sequence,
      type,
      sourceLine: line,
      function: frame ? frame.name : null,
      frameId: frame ? frame.id : null,
      payload,
    } as ExecutionEvent);
    this.sequence += 1;
  }

  private tick(line: number | null): void {
    this.steps += 1;
    if (this.steps > EXECUTION_LIMITS.maxSteps) {
      throw new LimitError(
        `Execution exceeded ${EXECUTION_LIMITS.maxSteps} steps (possible infinite loop)`,
        "TIMEOUT",
      );
    }
    if ((this.steps & 0x3ff) === 0 && Date.now() - this.startedAt > EXECUTION_LIMITS.timeoutMs) {
      throw new LimitError("Execution timed out", "TIMEOUT");
    }
    this.lastLine = line ?? this.lastLine;
  }

  private snippet(line: number): string {
    return (this.sourceLines[line - 1] ?? "").trim().slice(0, 160);
  }

  // ---------------------------------------------------------------- memory

  private align(value: number, alignment: number): number {
    return Math.ceil(value / alignment) * alignment;
  }

  private allocateStack(size: number, count: number): number {
    const address = this.align(this.stackCursor, Math.min(Math.max(size, 1), 8));
    this.stackCursor = address + size * count + 4;
    return address;
  }

  private readMemory(address: number, line: number | null): number {
    const value = this.memory.get(address);
    if (value === undefined) {
      const owner = this.owners.get(address);
      if (!owner) {
        throw new RuntimeError(
          `Invalid memory access at 0x${address.toString(16).toUpperCase()}`,
          line,
          "This address does not belong to any variable, array or heap block.",
        );
      }
      return 0;
    }
    return typeof value === "number" ? value : 0;
  }

  private writeMemory(
    address: number,
    value: number,
    line: number | null,
    context: { expression?: string; via?: string },
  ): void {
    const owner = this.owners.get(address);
    if (!owner) {
      throw new RuntimeError(
        `Segmentation fault: write to unmapped address 0x${address.toString(16).toUpperCase()}`,
        line,
        "The pointer does not reference valid memory.",
      );
    }
    if (owner.kind === "heap") {
      const block = this.heapBlocks.find((candidate) => candidate.id === owner.variableId.slice(5));
      if (block?.freed) {
        throw new RuntimeError(
          "Use after free: writing through a dangling pointer",
          line,
          "The heap block was released with free(). The pointer still holds the old address.",
        );
      }
    }
    const previous = this.memory.get(address) ?? null;
    this.memory.set(address, value);
    this.emit(
      "VARIABLE_UPDATED",
      {
        variableId: owner.variableId,
        name: owner.name,
        previousValue: previous,
        value,
        elementIndex: owner.index ?? undefined,
        expression: context.expression,
      },
      line,
    );
  }

  private labelFor(address: number): string | null {
    return this.labels.get(address) ?? null;
  }

  private internString(text: string): number {
    for (const [address, value] of this.stringPool) {
      if (value === text) return address;
    }
    const address = this.stringCursor;
    this.stringPool.set(address, text);
    this.stringCursor += Math.max(text.length + 1, 8);
    return address;
  }

  private readCString(address: number): string {
    const pooled = this.stringPool.get(address);
    if (pooled !== undefined) return pooled;
    let result = "";
    let cursor = address;
    for (let i = 0; i < 1024; i += 1) {
      const value = this.memory.get(cursor);
      if (value === undefined || value === 0 || value === null) break;
      result += String.fromCharCode(Number(value));
      cursor += 1;
    }
    return result;
  }

  private inputToken(): string | null {
    const remaining = this.inputBuffer.slice(this.inputCursor);
    const match = /^\s*(\S+)/.exec(remaining);
    if (!match) return null;
    this.inputCursor += match[0].length;
    return match[1];
  }

  private inputLine(): string | null {
    if (this.inputCursor >= this.inputBuffer.length) return null;
    const remaining = this.inputBuffer.slice(this.inputCursor);
    const lineEnd = remaining.search(/[\r\n]/);
    const value = lineEnd < 0 ? remaining : remaining.slice(0, lineEnd);
    this.inputCursor += lineEnd < 0 ? remaining.length : lineEnd + (remaining[lineEnd] === "\r" && remaining[lineEnd + 1] === "\n" ? 2 : 1);
    return value;
  }

  private writeInputString(address: number, value: string, limit: number | null, line: number): void {
    const text = limit === null ? value : value.slice(0, Math.max(0, limit - 1));
    for (let index = 0; index <= text.length; index += 1) {
      this.writeMemory(address + index, index < text.length ? text.charCodeAt(index) : 0, line, {});
    }
  }

  // ---------------------------------------------------------------- scopes

  private lookup(name: string): VarRecord | null {
    const frame = this.currentFrame;
    if (frame) {
      for (let i = frame.scopes.length - 1; i >= 0; i -= 1) {
        const record = frame.scopes[i].get(name);
        if (record) return record;
      }
    }
    return this.globals.get(name) ?? null;
  }

  private snapshotOf(record: VarRecord): VariableSnapshot {
    const snapshot: VariableSnapshot = {
      id: record.id,
      name: record.name,
      type: record.type,
      address: record.address,
      value: record.isArray ? null : this.memory.get(record.address) ?? null,
      scope: record.scope,
    };
    if (record.isArray) {
      snapshot.elements = Array.from({ length: record.length }, (_, index) => {
        const value = this.memory.get(record.address + index * record.type.size);
        return value === undefined ? null : value;
      });
    }
    if (record.type.pointerDepth > 0 && !record.isArray) {
      const value = this.memory.get(record.address);
      snapshot.pointsTo = typeof value === "number" ? value : null;
    }
    return snapshot;
  }

  private declareVariable(
    name: string,
    type: CTypeInfo,
    options: {
      isArray: boolean;
      length: number;
      scope: "global" | "local" | "parameter";
      line: number;
    },
  ): VarRecord {
    const frame = this.currentFrame;
    const frameId = options.scope === "global" ? null : frame?.id ?? null;
    const address = this.allocateStack(type.size, Math.max(options.length, 1));
    const record: VarRecord = {
      id: `${frameId ?? "global"}#${name}`,
      name,
      type: options.isArray ? { ...type, arrayLength: options.length, display: `${type.kind}${type.pointerDepth > 0 ? " " + "*".repeat(type.pointerDepth) : ""}[${options.length}]` } : type,
      address,
      isArray: options.isArray,
      length: options.isArray ? options.length : 1,
      frameId,
      scope: options.scope,
    };

    const slots = record.isArray ? record.length : 1;
    for (let index = 0; index < slots; index += 1) {
      const slotAddress = address + index * type.size;
      this.memory.set(slotAddress, record.isArray ? 0 : null);
      this.owners.set(slotAddress, {
        variableId: record.id,
        name,
        index: record.isArray ? index : null,
        kind: "variable",
      });
      this.labels.set(
        slotAddress,
        record.isArray ? `${name}[${index}]` : name,
      );
    }
    if (!record.isArray) this.memory.set(address, null);

    if (options.scope === "global") {
      this.globals.set(name, record);
    } else if (frame) {
      frame.scopes[frame.scopes.length - 1].set(name, record);
    }

    this.emit("VARIABLE_CREATED", { variable: this.snapshotOf(record) }, options.line);
    return record;
  }

  // ------------------------------------------------------------- execution

  run(): ExecutionResult {
    this.startedAt = Date.now();
    const diagnostics: CompileDiagnostic[] = [];

    try {
      this.emit(
        "PROGRAM_STARTED",
        { entryPoint: "main", sourceHash: String(this.sourceLines.length) },
        null,
      );

      // Global declarations execute before main.
      for (const globalDecl of this.unit.globals) {
        this.execVarDecl(globalDecl, "global");
      }

      const main = this.functions.get("main");
      if (!main) {
        throw new CompileError("Program must define 'int main()'", { line: 1, column: 1 });
      }

      const result = this.callFunction(main, [], main.pos.line);
      this.reportLeaks();
      this.emit(
        "PROGRAM_FINISHED",
        { exitCode: Math.trunc(result.value) || 0, steps: this.steps },
        null,
      );
    } catch (error) {
      this.handleFailure(error, diagnostics);
    }

    return {
      ok: diagnostics.length === 0,
      events: this.events,
      diagnostics,
      truncated: this.truncated,
      durationMs: Date.now() - this.startedAt,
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

  private handleFailure(error: unknown, diagnostics: CompileDiagnostic[]): void {
    if (error instanceof CompileError) {
      diagnostics.push({
        line: error.line,
        column: error.column,
        message: error.message,
        severity: "error",
      });
      this.safeEmitError({
        kind: "COMPILE_ERROR",
        message: error.message,
        line: error.line,
        column: error.column,
      });
      return;
    }
    if (error instanceof LimitError) {
      this.truncated = true;
      this.safeEmitError({
        kind: error.kind,
        message: error.message,
        line: this.lastLine ?? undefined,
        hint: "CVisual stops runaway programs to keep the sandbox safe.",
      });
      return;
    }
    if (error instanceof RuntimeError) {
      this.safeEmitError({
        kind: "RUNTIME_ERROR",
        message: error.message,
        line: error.line ?? undefined,
        hint: error.hint,
      });
      return;
    }
    this.safeEmitError({
      kind: "SANDBOX_ERROR",
      message: error instanceof Error ? error.message : "Unknown execution failure",
    });
  }

  private safeEmitError(error: {
    kind: "COMPILE_ERROR" | "RUNTIME_ERROR" | "TIMEOUT" | "MEMORY_LIMIT" | "SANDBOX_ERROR";
    message: string;
    line?: number;
    column?: number;
    hint?: string;
  }): void {
    if (this.stopped) return;
    this.stopped = true;
    const frame = this.currentFrame;
    this.events.push({
      id: `e${this.sequence}`,
      sequence: this.sequence,
      timestamp: this.sequence,
      type: "ERROR",
      sourceLine: error.line ?? this.lastLine,
      function: frame ? frame.name : null,
      frameId: frame ? frame.id : null,
      payload: { error },
    } as ExecutionEvent);
    this.sequence += 1;
  }

  private reportLeaks(): void {
    const leaked = this.heapBlocks.filter((block) => !block.freed);
    if (leaked.length === 0) return;
    const bytes = leaked.reduce((total, block) => total + block.size, 0);
    this.emit(
      "OUTPUT_WRITTEN",
      {
        text: `\n[cvisual] memory leak: ${leaked.length} block(s), ${bytes} bytes never freed\n`,
        stream: "stderr",
      },
      null,
    );
  }

  private callFunction(fn: FunctionDecl, args: EvalResult[], line: number): EvalResult {
    if (this.frames.length >= EXECUTION_LIMITS.maxCallDepth) {
      throw new RuntimeError(
        "Stack overflow: call depth limit reached",
        line,
        "A recursive function is probably missing its base case.",
      );
    }
    this.frameCounter += 1;
    const frame: Frame = {
      id: `frame${this.frameCounter}`,
      name: fn.name,
      scopes: [new Map()],
    };
    this.frames.push(frame);

    this.emit(
      "FUNCTION_ENTER",
      {
        frameId: frame.id,
        name: fn.name,
        returnType: makeType(fn.returnType.kind, fn.returnType.pointerDepth).display,
        args: fn.params.map((param, index) => ({
          name: param.name,
          value: args[index]?.value ?? null,
        })),
        depth: this.frames.length,
      },
      line,
    );

    fn.params.forEach((param, index) => {
      const type = makeType(param.type.kind, param.type.pointerDepth);
      const record = this.declareVariable(param.name, type, {
        isArray: false,
        length: 1,
        scope: "parameter",
        line: fn.pos.line,
      });
      const value = args[index]?.value ?? 0;
      this.memory.set(record.address, value);
      this.emit(
        "VARIABLE_UPDATED",
        {
          variableId: record.id,
          name: record.name,
          previousValue: null,
          value,
          expression: `argument ${index + 1}`,
          pointsTo: type.pointerDepth > 0 ? value : undefined,
        },
        fn.pos.line,
      );
      if (type.pointerDepth > 0) {
        this.emit(
          "POINTER_CREATED",
          {
            pointerId: record.id,
            pointerName: record.name,
            address: record.address,
            targetAddress: value,
            targetLabel: this.labelFor(value),
          },
          fn.pos.line,
        );
      }
    });

    let returnValue: EvalResult = {
      value: 0,
      type: makeType(fn.returnType.kind, fn.returnType.pointerDepth),
    };

    try {
      this.execBlock(fn.body, false);
    } catch (signal) {
      if (signal instanceof ReturnSignal) {
        returnValue = signal.value;
      } else {
        throw signal;
      }
    }

    this.emit(
      "FUNCTION_EXIT",
      {
        frameId: frame.id,
        name: fn.name,
        returnValue: fn.returnType.kind === "void" ? null : returnValue.value,
      },
      this.lastLine,
    );
    this.frames.pop();
    return returnValue;
  }

  private execBlock(block: { body: Stmt[] }, ownScope = true): void {
    const frame = this.currentFrame;
    if (ownScope && frame) frame.scopes.push(new Map());
    try {
      for (const stmt of block.body) {
        this.execStmt(stmt);
      }
    } finally {
      if (ownScope && frame) {
        const scope = frame.scopes.pop();
        if (scope) {
          for (const record of scope.values()) {
            this.emit(
              "VARIABLE_DESTROYED",
              { variableId: record.id, name: record.name },
              this.lastLine,
            );
          }
        }
      }
    }
  }

  private execStmt(stmt: Stmt): void {
    this.tick(stmt.pos.line);

    switch (stmt.kind) {
      case "Block":
        this.execBlock(stmt);
        return;
      case "Empty":
        return;
      case "VarDecl":
        this.emitLine(stmt.pos.line);
        this.execVarDecl(stmt, "local");
        return;
      case "ExprStmt":
        this.emitLine(stmt.pos.line);
        this.evaluate(stmt.expression);
        return;
      case "If": {
        this.emitLine(stmt.pos.line);
        const condition = this.evaluate(stmt.condition);
        const truthy = condition.value !== 0;
        this.emit(
          "CONDITION_EVALUATED",
          {
            expression: this.snippet(stmt.pos.line).replace(/^\s*/, ""),
            result: truthy,
            branch: truthy ? "then" : "else",
          },
          stmt.pos.line,
        );
        if (truthy) this.execStmt(stmt.then);
        else if (stmt.otherwise) this.execStmt(stmt.otherwise);
        return;
      }
      case "While":
      case "DoWhile":
        this.execWhile(stmt);
        return;
      case "For":
        this.execFor(stmt);
        return;
      case "Switch": {
        this.emitLine(stmt.pos.line);
        const discriminant = this.evaluate(stmt.expression).value;
        const selected = stmt.cases.findIndex(
          (item) => item.value !== null && this.evaluate(item.value).value === discriminant,
        );
        const fallback = stmt.cases.findIndex((item) => item.value === null);
        const start = selected >= 0 ? selected : fallback;
        if (start < 0) return;
        try {
          for (let caseIndex = start; caseIndex < stmt.cases.length; caseIndex += 1) {
            for (const bodyStmt of stmt.cases[caseIndex].body) this.execStmt(bodyStmt);
          }
        } catch (signal) {
          if (!(signal instanceof BreakSignal)) throw signal;
        }
        return;
      }
      case "Return": {
        this.emitLine(stmt.pos.line);
        const value = stmt.value
          ? this.evaluate(stmt.value)
          : { value: 0, type: makeType("void", 0) };
        throw new ReturnSignal(value);
      }
      case "Break":
        this.emitLine(stmt.pos.line);
        throw new BreakSignal();
      case "Continue":
        this.emitLine(stmt.pos.line);
        throw new ContinueSignal();
      default:
        return;
    }
  }

  private emitLine(line: number): void {
    this.emit("LINE_EXECUTED", { line, snippet: this.snippet(line) }, line);
  }

  private watchedVariables(): { name: string; value: ScalarValue }[] {
    const frame = this.currentFrame;
    if (!frame) return [];
    const result: { name: string; value: ScalarValue }[] = [];
    for (const scope of frame.scopes) {
      for (const record of scope.values()) {
        if (record.isArray) continue;
        result.push({ name: record.name, value: this.memory.get(record.address) ?? null });
      }
    }
    return result.slice(0, 8);
  }

  private execWhile(stmt: Extract<Stmt, { kind: "While" | "DoWhile" }>): void {
    this.loopCounter += 1;
    const loopId = `loop${this.loopCounter}`;
    const kind = stmt.kind === "While" ? "while" : "do-while";
    this.emit("LOOP_ENTER", { loopId, kind, line: stmt.pos.line }, stmt.pos.line);

    let iterations = 0;
    const runBody = (): boolean => {
      iterations += 1;
      if (iterations > EXECUTION_LIMITS.maxLoopIterations) {
        throw new LimitError("Loop iteration limit reached", "TIMEOUT");
      }
      this.emit(
        "LOOP_ITERATION",
        { loopId, iteration: iterations, watched: this.watchedVariables() },
        stmt.pos.line,
      );
      try {
        this.execStmt(stmt.body);
      } catch (signal) {
        if (signal instanceof BreakSignal) return false;
        if (!(signal instanceof ContinueSignal)) throw signal;
      }
      return true;
    };

    if (stmt.kind === "DoWhile") {
      for (;;) {
        if (!runBody()) break;
        this.emitLine(stmt.pos.line);
        const condition = this.evaluate(stmt.condition);
        this.emit(
          "CONDITION_EVALUATED",
          { expression: this.snippet(stmt.pos.line), result: condition.value !== 0, branch: "loop" },
          stmt.pos.line,
        );
        if (condition.value === 0) break;
      }
    } else {
      for (;;) {
        this.tick(stmt.pos.line);
        this.emitLine(stmt.pos.line);
        const condition = this.evaluate(stmt.condition);
        this.emit(
          "CONDITION_EVALUATED",
          { expression: this.snippet(stmt.pos.line), result: condition.value !== 0, branch: "loop" },
          stmt.pos.line,
        );
        if (condition.value === 0) break;
        if (!runBody()) break;
      }
    }

    this.emit("LOOP_EXIT", { loopId, iterations }, stmt.pos.line);
  }

  private execFor(stmt: Extract<Stmt, { kind: "For" }>): void {
    const frame = this.currentFrame;
    if (frame) frame.scopes.push(new Map());
    this.loopCounter += 1;
    const loopId = `loop${this.loopCounter}`;

    try {
      this.emitLine(stmt.pos.line);
      if (stmt.init) this.execStmtSilent(stmt.init);
      this.emit("LOOP_ENTER", { loopId, kind: "for", line: stmt.pos.line }, stmt.pos.line);

      let iterations = 0;
      for (;;) {
        this.tick(stmt.pos.line);
        if (stmt.condition) {
          const condition = this.evaluate(stmt.condition);
          this.emit(
            "CONDITION_EVALUATED",
            {
              expression: this.snippet(stmt.pos.line),
              result: condition.value !== 0,
              branch: "loop",
            },
            stmt.pos.line,
          );
          if (condition.value === 0) break;
        }
        iterations += 1;
        if (iterations > EXECUTION_LIMITS.maxLoopIterations) {
          throw new LimitError("Loop iteration limit reached", "TIMEOUT");
        }
        this.emit(
          "LOOP_ITERATION",
          { loopId, iteration: iterations, watched: this.watchedVariables() },
          stmt.pos.line,
        );
        try {
          this.execStmt(stmt.body);
        } catch (signal) {
          if (signal instanceof BreakSignal) break;
          if (!(signal instanceof ContinueSignal)) throw signal;
        }
        if (stmt.update) {
          this.emitLine(stmt.pos.line);
          this.evaluate(stmt.update);
        }
      }
      this.emit("LOOP_EXIT", { loopId, iterations }, stmt.pos.line);
    } finally {
      if (frame) {
        const scope = frame.scopes.pop();
        if (scope) {
          for (const record of scope.values()) {
            this.emit(
              "VARIABLE_DESTROYED",
              { variableId: record.id, name: record.name },
              this.lastLine,
            );
          }
        }
      }
    }
  }

  private execStmtSilent(stmt: Stmt): void {
    if (stmt.kind === "VarDecl") {
      this.execVarDecl(stmt, "local");
      return;
    }
    if (stmt.kind === "ExprStmt") {
      this.evaluate(stmt.expression);
      return;
    }
    this.execStmt(stmt);
  }

  private execVarDecl(
    stmt: Extract<Stmt, { kind: "VarDecl" }>,
    scope: "global" | "local",
  ): void {
    for (const declarator of stmt.declarators) {
      const baseType = makeType(declarator.type.kind, declarator.type.pointerDepth);
      let length = 1;
      if (declarator.isArray) {
        if (declarator.arrayLength) {
          length = Math.trunc(this.evaluate(declarator.arrayLength).value);
        } else if (declarator.initList) {
          length = declarator.initList.length;
        } else if (declarator.init && declarator.init.kind === "StringLit") {
          length = declarator.init.value.length + 1;
        }
        if (length <= 0 || length > 4096) {
          throw new RuntimeError(
            `Unsupported array length ${length} for '${declarator.name}'`,
            declarator.pos.line,
            "CVisual visualizes arrays up to 4096 elements.",
          );
        }
      }

      const record = this.declareVariable(declarator.name, baseType, {
        isArray: declarator.isArray,
        length,
        scope,
        line: declarator.pos.line,
      });

      if (declarator.initList) {
        declarator.initList.forEach((element, index) => {
          if (index >= length) return;
          const value = this.evaluate(element).value;
          const address = record.address + index * baseType.size;
          const previous = this.memory.get(address) ?? null;
          this.memory.set(address, value);
          this.emit(
            "VARIABLE_UPDATED",
            {
              variableId: record.id,
              name: record.name,
              previousValue: previous,
              value,
              elementIndex: index,
            },
            declarator.pos.line,
          );
        });
      } else if (declarator.init) {
        if (declarator.isArray && declarator.init.kind === "StringLit") {
          const text = declarator.init.value;
          for (let index = 0; index < length; index += 1) {
            const value = index < text.length ? text.charCodeAt(index) : 0;
            this.memory.set(record.address + index * baseType.size, value);
            this.emit(
              "VARIABLE_UPDATED",
              {
                variableId: record.id,
                name: record.name,
                previousValue: null,
                value,
                elementIndex: index,
              },
              declarator.pos.line,
            );
          }
        } else {
          const result = this.evaluate(declarator.init);
          const coerced = this.coerce(result.value, record.type);
          this.memory.set(record.address, coerced);
          this.emit(
            "VARIABLE_UPDATED",
            {
              variableId: record.id,
              name: record.name,
              previousValue: null,
              value: coerced,
              pointsTo: record.type.pointerDepth > 0 ? coerced : undefined,
              expression: this.exprToString(declarator.init),
            },
            declarator.pos.line,
          );
          if (record.type.pointerDepth > 0) {
            this.emit(
              "POINTER_CREATED",
              {
                pointerId: record.id,
                pointerName: record.name,
                address: record.address,
                targetAddress: coerced,
                targetLabel: this.labelFor(coerced),
              },
              declarator.pos.line,
            );
          }
        }
      }
    }
  }

  private coerce(value: number, type: CTypeInfo): number {
    if (type.pointerDepth > 0) return Math.trunc(value);
    if (type.kind === "int") return Math.trunc(value);
    if (type.kind === "char") return Math.trunc(value) & 0xff;
    return value;
  }

  // ------------------------------------------------------------ expressions

  private exprToString(expr: Expr): string {
    switch (expr.kind) {
      case "NumberLit":
        return String(expr.value);
      case "CharLit":
        return `'${expr.raw}'`;
      case "StringLit":
        return `"${expr.value}"`;
      case "Ident":
        return expr.name;
      case "Binary":
        return `${this.exprToString(expr.left)} ${expr.op} ${this.exprToString(expr.right)}`;
      case "Logical":
        return `${this.exprToString(expr.left)} ${expr.op} ${this.exprToString(expr.right)}`;
      case "Unary":
        return `${expr.op}${this.exprToString(expr.operand)}`;
      case "Update":
        return expr.prefix
          ? `${expr.op}${this.exprToString(expr.target)}`
          : `${this.exprToString(expr.target)}${expr.op}`;
      case "Assign":
        return `${this.exprToString(expr.target)} ${expr.op} ${this.exprToString(expr.value)}`;
      case "Call":
        return `${expr.callee}(${expr.args.map((arg) => this.exprToString(arg)).join(", ")})`;
      case "Index":
        return `${this.exprToString(expr.target)}[${this.exprToString(expr.index)}]`;
      default:
        return "expression";
    }
  }

  private lvalue(expr: Expr): {
    address: number;
    type: CTypeInfo;
    record?: VarRecord;
    index?: number;
    viaPointer?: string;
  } {
    switch (expr.kind) {
      case "Ident": {
        const record = this.lookup(expr.name);
        if (!record) {
          throw new RuntimeError(`Unknown identifier '${expr.name}'`, expr.pos.line);
        }
        if (record.isArray) {
          throw new RuntimeError(
            `Cannot assign to array '${expr.name}' directly`,
            expr.pos.line,
            "Assign to individual elements, e.g. a[0] = 1;",
          );
        }
        return { address: record.address, type: record.type, record };
      }
      case "Index": {
        const base = this.evaluate(expr.target);
        const index = Math.trunc(this.evaluate(expr.index).value);
        const element = pointeeType(base.type);
        const address = base.value + index * element.size;
        const record =
          expr.target.kind === "Ident" ? this.lookup(expr.target.name) ?? undefined : undefined;
        const outOfBounds = Boolean(
          record && record.isArray && (index < 0 || index >= record.length),
        );
        if (record) {
          this.emit(
            "ARRAY_ACCESS",
            {
              variableId: record.id,
              name: record.name,
              index,
              mode: "write",
              value: this.memory.get(address) ?? null,
              outOfBounds,
            },
            expr.pos.line,
          );
        }
        if (outOfBounds) {
          throw new RuntimeError(
            `Array index ${index} is out of bounds for '${record?.name}' (length ${record?.length})`,
            expr.pos.line,
            "C does not check array bounds — this corrupts nearby memory in a real program.",
          );
        }
        return { address, type: element, record, index };
      }
      case "Unary": {
        if (expr.op !== "*") break;
        const pointer = this.evaluate(expr.operand);
        const element = pointeeType(pointer.type);
        return {
          address: pointer.value,
          type: element,
          viaPointer: pointer.originName ?? this.exprToString(expr.operand),
        };
      }
      default:
        break;
    }
    throw new RuntimeError("Invalid assignment target", expr.pos.line);
  }

  private evaluate(expr: Expr): EvalResult {
    this.tick(expr.pos.line);

    switch (expr.kind) {
      case "NumberLit":
        return {
          value: expr.value,
          type: makeType(expr.isFloat ? "double" : "int", 0),
        };
      case "CharLit":
        return { value: expr.value, type: makeType("char", 0) };
      case "StringLit":
        return { value: this.internString(expr.value), type: makeType("char", 1) };
      case "Ident": {
        const record = this.lookup(expr.name);
        if (!record) {
          throw new RuntimeError(`Unknown identifier '${expr.name}'`, expr.pos.line);
        }
        if (record.isArray) {
          return {
            value: record.address,
            type: makeType(record.type.kind, record.type.pointerDepth + 1),
            originName: record.name,
          };
        }
        const raw = this.memory.get(record.address);
        if (raw === null || raw === undefined) {
          return { value: 0, type: record.type, originName: record.name };
        }
        return { value: Number(raw), type: record.type, originName: record.name };
      }
      case "Assign":
        return this.evalAssign(expr);
      case "Binary":
        return this.evalBinary(expr);
      case "Logical": {
        const left = this.evaluate(expr.left);
        if (expr.op === "&&") {
          if (left.value === 0) return { value: 0, type: makeType("int", 0) };
          const right = this.evaluate(expr.right);
          return { value: right.value !== 0 ? 1 : 0, type: makeType("int", 0) };
        }
        if (left.value !== 0) return { value: 1, type: makeType("int", 0) };
        const right = this.evaluate(expr.right);
        return { value: right.value !== 0 ? 1 : 0, type: makeType("int", 0) };
      }
      case "Unary":
        return this.evalUnary(expr);
      case "Update":
        return this.evalUpdate(expr);
      case "Index": {
        const base = this.evaluate(expr.target);
        const index = Math.trunc(this.evaluate(expr.index).value);
        const element = pointeeType(base.type);
        const address = base.value + index * element.size;
        const record =
          expr.target.kind === "Ident" ? this.lookup(expr.target.name) ?? undefined : undefined;
        const outOfBounds = Boolean(
          record && record.isArray && (index < 0 || index >= record.length),
        );
        const value = outOfBounds ? 0 : this.readMemory(address, expr.pos.line);
        if (record) {
          this.emit(
            "ARRAY_ACCESS",
            {
              variableId: record.id,
              name: record.name,
              index,
              mode: "read",
              value,
              outOfBounds,
            },
            expr.pos.line,
          );
        }
        if (outOfBounds) {
          throw new RuntimeError(
            `Array index ${index} is out of bounds for '${record?.name}' (length ${record?.length})`,
            expr.pos.line,
            "Reading outside an array is undefined behaviour in C.",
          );
        }
        return { value, type: element };
      }
      case "Ternary": {
        const condition = this.evaluate(expr.condition);
        return condition.value !== 0
          ? this.evaluate(expr.whenTrue)
          : this.evaluate(expr.whenFalse);
      }
      case "Cast": {
        const operand = this.evaluate(expr.operand);
        const type = makeType(expr.type.kind, expr.type.pointerDepth);
        return { value: this.coerce(operand.value, type), type };
      }
      case "SizeOfType":
        return {
          value: makeType(expr.type.kind, expr.type.pointerDepth).size,
          type: makeType("int", 0),
        };
      case "SizeOfExpr": {
        if (expr.operand.kind === "Ident") {
          const record = this.lookup(expr.operand.name);
          if (record) {
            return {
              value: record.type.size * (record.isArray ? record.length : 1),
              type: makeType("int", 0),
            };
          }
        }
        const operand = this.evaluate(expr.operand);
        return { value: operand.type.size, type: makeType("int", 0) };
      }
      case "Call":
        return this.evalCall(expr);
      default:
        throw new RuntimeError("Unsupported expression", this.lastLine);
    }
  }

  private evalAssign(expr: Extract<Expr, { kind: "Assign" }>): EvalResult {
    const target = this.lvalue(expr.target);
    let value: number;
    const rhs = this.evaluate(expr.value);

    if (expr.op === "=") {
      value = rhs.value;
    } else {
      const current = this.readMemory(target.address, expr.pos.line);
      const op = expr.op.slice(0, -1);
      value = this.applyBinary(op, current, rhs.value, target.type, rhs.type, expr.pos.line);
    }

    value = this.coerce(value, target.type);

    if (target.viaPointer) {
      this.emit(
        "POINTER_DEREFERENCED",
        {
          pointerName: target.viaPointer,
          targetAddress: target.address,
          targetLabel: this.labelFor(target.address),
          mode: "write",
          value,
        },
        expr.pos.line,
      );
    }

    this.writeMemory(target.address, value, expr.pos.line, {
      expression: this.exprToString(expr.value),
      via: target.viaPointer,
    });

    if (target.type.pointerDepth > 0 && target.record) {
      this.emit(
        "POINTER_CREATED",
        {
          pointerId: target.record.id,
          pointerName: target.record.name,
          address: target.record.address,
          targetAddress: value,
          targetLabel: this.labelFor(value),
        },
        expr.pos.line,
      );
    }

    return { value, type: target.type };
  }

  private applyBinary(
    op: string,
    left: number,
    right: number,
    leftType: CTypeInfo,
    rightType: CTypeInfo,
    line: number,
  ): number {
    const floating = isFloatType(leftType) || isFloatType(rightType);

    if (leftType.pointerDepth > 0 && (op === "+" || op === "-") && rightType.pointerDepth === 0) {
      const stride = pointeeType(leftType).size;
      return op === "+" ? left + right * stride : left - right * stride;
    }

    switch (op) {
      case "+":
        return left + right;
      case "-":
        return left - right;
      case "*":
        return left * right;
      case "/":
        if (right === 0) {
          throw new RuntimeError(
            "Division by zero",
            line,
            "Dividing an integer by zero crashes a real C program.",
          );
        }
        return floating ? left / right : Math.trunc(left / right);
      case "%":
        if (right === 0) throw new RuntimeError("Modulo by zero", line);
        return Math.trunc(left) % Math.trunc(right);
      case "<":
        return left < right ? 1 : 0;
      case ">":
        return left > right ? 1 : 0;
      case "<=":
        return left <= right ? 1 : 0;
      case ">=":
        return left >= right ? 1 : 0;
      case "==":
        return left === right ? 1 : 0;
      case "!=":
        return left !== right ? 1 : 0;
      case "&":
        return left & right;
      case "|":
        return left | right;
      case "^":
        return left ^ right;
      case "<<":
        return left << right;
      case ">>":
        return left >> right;
      case ",":
        return right;
      default:
        throw new RuntimeError(`Unsupported operator '${op}'`, line);
    }
  }

  private evalBinary(expr: Extract<Expr, { kind: "Binary" }>): EvalResult {
    const left = this.evaluate(expr.left);
    const right = this.evaluate(expr.right);
    const value = this.applyBinary(
      expr.op,
      left.value,
      right.value,
      left.type,
      right.type,
      expr.pos.line,
    );
    const comparison = ["<", ">", "<=", ">=", "==", "!="].includes(expr.op);
    let type = makeType("int", 0);
    if (!comparison) {
      if (left.type.pointerDepth > 0) type = left.type;
      else if (right.type.pointerDepth > 0) type = right.type;
      else if (isFloatType(left.type) || isFloatType(right.type)) type = makeType("double", 0);
    }
    return { value, type };
  }

  private evalUnary(expr: Extract<Expr, { kind: "Unary" }>): EvalResult {
    if (expr.op === "&") {
      if (expr.operand.kind === "Ident") {
        const record = this.lookup(expr.operand.name);
        if (!record) {
          throw new RuntimeError(`Unknown identifier '${expr.operand.name}'`, expr.pos.line);
        }
        return {
          value: record.address,
          type: makeType(record.type.kind, record.type.pointerDepth + 1),
        };
      }
      const target = this.lvalue(expr.operand);
      return {
        value: target.address,
        type: makeType(target.type.kind, target.type.pointerDepth + 1),
      };
    }

    if (expr.op === "*") {
      const pointer = this.evaluate(expr.operand);
      if (pointer.value === 0) {
        throw new RuntimeError(
          "Null pointer dereference",
          expr.pos.line,
          "The pointer is NULL, so there is no memory to read.",
        );
      }
      const element = pointeeType(pointer.type);
      const value = this.readMemory(pointer.value, expr.pos.line);
      this.emit(
        "POINTER_DEREFERENCED",
        {
          pointerName: pointer.originName ?? this.exprToString(expr.operand),
          targetAddress: pointer.value,
          targetLabel: this.labelFor(pointer.value),
          mode: "read",
          value,
        },
        expr.pos.line,
      );
      return { value, type: element };
    }

    const operand = this.evaluate(expr.operand);
    switch (expr.op) {
      case "-":
        return { value: -operand.value, type: operand.type };
      case "+":
        return operand;
      case "!":
        return { value: operand.value === 0 ? 1 : 0, type: makeType("int", 0) };
      case "~":
        return { value: ~Math.trunc(operand.value), type: makeType("int", 0) };
      default:
        throw new RuntimeError(`Unsupported unary operator '${expr.op}'`, expr.pos.line);
    }
  }

  private evalUpdate(expr: Extract<Expr, { kind: "Update" }>): EvalResult {
    const target = this.lvalue(expr.target);
    const current = this.readMemory(target.address, expr.pos.line);
    const stride = target.type.pointerDepth > 0 ? pointeeType(target.type).size : 1;
    const next = this.coerce(
      expr.op === "++" ? current + stride : current - stride,
      target.type,
    );
    this.writeMemory(target.address, next, expr.pos.line, {
      expression: `${this.exprToString(expr.target)} ${expr.op}`,
    });
    return { value: expr.prefix ? next : current, type: target.type };
  }

  // -------------------------------------------------------------- builtins

  private evalCall(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    const { callee } = expr;

    if (callee === "printf" || callee === "puts" || callee === "putchar") {
      return this.evalOutput(expr);
    }
    if (callee === "malloc" || callee === "calloc" || callee === "realloc") {
      return this.evalAllocation(expr);
    }
    if (callee === "free") {
      return this.evalFree(expr);
    }
    if (callee === "scanf") {
      return this.evalScanf(expr);
    }
    if (callee === "gets" || callee === "fgets") {
      return this.evalGets(expr);
    }
    if (callee === "getchar") {
      const rawInput = this.inputBuffer[this.inputCursor];
      if (!rawInput) {
        throw new RuntimeError(
          "Input required",
          expr.pos.line,
          "Enter a value below the editor to continue this program.",
        );
      }
      this.inputCursor += 1;
      this.emit(
        "INPUT_READ",
        { callee, variableName: "return value", value: rawInput.charCodeAt(0), rawInput },
        expr.pos.line,
      );
      return { value: rawInput.charCodeAt(0), type: makeType("int", 0) };
    }
    if ([
      "abs", "sqrt", "pow", "fabs", "strlen", "rand", "ceil", "floor", "round", "log",
      "log10", "sin", "cos", "tan", "atoi", "toupper", "tolower", "isalpha", "isdigit",
      "isalnum", "isspace", "strcmp", "strcpy", "strncpy", "strcat", "memset",
    ].includes(callee)) {
      const args = expr.args.map((arg) => this.evaluate(arg));
      switch (callee) {
        case "abs":
          return { value: Math.trunc(Math.abs(args[0]?.value ?? 0)), type: makeType("int", 0) };
        case "fabs":
          return { value: Math.abs(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "sqrt":
          return { value: Math.sqrt(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "pow":
          return {
            value: Math.pow(args[0]?.value ?? 0, args[1]?.value ?? 0),
            type: makeType("double", 0),
          };
        case "ceil":
          return { value: Math.ceil(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "floor":
          return { value: Math.floor(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "round":
          return { value: Math.round(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "log":
          return { value: Math.log(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "log10":
          return { value: Math.log10(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "sin":
          return { value: Math.sin(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "cos":
          return { value: Math.cos(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "tan":
          return { value: Math.tan(args[0]?.value ?? 0), type: makeType("double", 0) };
        case "strlen":
          return {
            value: this.readCString(args[0]?.value ?? 0).length,
            type: makeType("int", 0),
          };
        case "atoi":
          return { value: Number.parseInt(this.readCString(args[0]?.value ?? 0), 10) || 0, type: makeType("int", 0) };
        case "strcmp": {
          const left = this.readCString(args[0]?.value ?? 0);
          const right = this.readCString(args[1]?.value ?? 0);
          return { value: left === right ? 0 : left < right ? -1 : 1, type: makeType("int", 0) };
        }
        case "strcpy":
        case "strncpy": {
          const source = this.readCString(args[1]?.value ?? 0);
          const count = callee === "strncpy" ? Math.trunc(args[2]?.value ?? source.length) : source.length;
          this.writeInputString(args[0]?.value ?? 0, source, count + 1, expr.pos.line);
          return { value: args[0]?.value ?? 0, type: makeType("char", 1) };
        }
        case "strcat": {
          const destination = args[0]?.value ?? 0;
          const text = this.readCString(destination) + this.readCString(args[1]?.value ?? 0);
          this.writeInputString(destination, text, null, expr.pos.line);
          return { value: destination, type: makeType("char", 1) };
        }
        case "memset": {
          const address = args[0]?.value ?? 0;
          const value = Math.trunc(args[1]?.value ?? 0);
          const count = Math.max(0, Math.trunc(args[2]?.value ?? 0));
          for (let index = 0; index < count; index += 1) {
            this.writeMemory(address + index, value, expr.pos.line, {});
          }
          return { value: address, type: makeType("char", 1) };
        }
        case "toupper":
          return { value: String.fromCharCode(Math.trunc(args[0]?.value ?? 0)).toUpperCase().charCodeAt(0), type: makeType("int", 0) };
        case "tolower":
          return { value: String.fromCharCode(Math.trunc(args[0]?.value ?? 0)).toLowerCase().charCodeAt(0), type: makeType("int", 0) };
        case "isalpha":
          return { value: /^[A-Za-z]$/.test(String.fromCharCode(Math.trunc(args[0]?.value ?? 0))) ? 1 : 0, type: makeType("int", 0) };
        case "isdigit":
          return { value: /^[0-9]$/.test(String.fromCharCode(Math.trunc(args[0]?.value ?? 0))) ? 1 : 0, type: makeType("int", 0) };
        case "isalnum":
          return { value: /^[A-Za-z0-9]$/.test(String.fromCharCode(Math.trunc(args[0]?.value ?? 0))) ? 1 : 0, type: makeType("int", 0) };
        case "isspace":
          return { value: /^\s$/.test(String.fromCharCode(Math.trunc(args[0]?.value ?? 0))) ? 1 : 0, type: makeType("int", 0) };
        default:
          return { value: 0, type: makeType("int", 0) };
      }
    }

    const fn = this.functions.get(callee);
    if (!fn) {
      throw new RuntimeError(
        `Unknown function '${callee}'`,
        expr.pos.line,
        "Define the function before calling it, or use one of the supported library functions.",
      );
    }
    const args = expr.args.map((arg) => this.evaluate(arg));
    return this.callFunction(fn, args, expr.pos.line);
  }

  private evalScanf(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    const formatExpr = expr.args[0];
    if (!formatExpr) throw new RuntimeError("scanf requires a format string", expr.pos.line);
    const format = formatExpr.kind === "StringLit" ? formatExpr.value : this.readCString(this.evaluate(formatExpr).value);
    const destinations = expr.args.slice(1);
    let destinationIndex = 0;
    let assigned = 0;
    for (let index = 0; index < format.length && destinationIndex < destinations.length; index += 1) {
      if (format[index] !== "%") continue;
      const match = /^%(?:\d+)?(?:l|ll|h)?([diufFeEsc])/.exec(format.slice(index));
      if (!match) continue;
      index += match[0].length - 1;
      const destination = destinations[destinationIndex];
      const record = destination.kind === "Ident" ? this.lookup(destination.name) : null;
      const pointer = this.evaluate(destination);
      const target = {
        address: pointer.value,
        type: pointeeType(pointer.type),
        record: record?.isArray ? record : undefined,
      };
      const rawInput = match[1] === "c" ? (this.inputBuffer[this.inputCursor] ?? "") : this.inputToken();
      if (match[1] === "c" && rawInput) this.inputCursor += 1;
      if (rawInput === null || rawInput === "") {
        throw new RuntimeError(
          "Input required",
          expr.pos.line,
          "Enter a value below the editor to continue this program.",
        );
      }
      let value: number | string = rawInput;
      if (match[1] === "s") {
        this.writeInputString(target.address, rawInput, target.record?.length ?? null, expr.pos.line);
      } else {
        value = match[1] === "c"
          ? rawInput.charCodeAt(0)
          : match[1] === "f" || match[1] === "e"
            ? Number.parseFloat(rawInput)
            : Number.parseInt(rawInput, 10);
        if (typeof value !== "number" || Number.isNaN(value)) break;
        this.writeMemory(target.address, this.coerce(value, target.type), expr.pos.line, {});
      }
      this.emit(
        "INPUT_READ",
        { callee: "scanf", format: match[0], variableName: this.exprToString(destination), value: match[1] === "c" ? rawInput : value, rawInput },
        expr.pos.line,
      );
      destinationIndex += 1;
      assigned += 1;
    }
    return { value: assigned, type: makeType("int", 0) };
  }

  private evalGets(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    const destination = expr.args[0];
    if (!destination) throw new RuntimeError(`${expr.callee} requires a destination`, expr.pos.line);
    const record = destination.kind === "Ident" ? this.lookup(destination.name) : null;
    const pointer = this.evaluate(destination);
    const target = {
      address: pointer.value,
      type: pointeeType(pointer.type),
      record: record?.isArray ? record : undefined,
    };
    const rawInput = this.inputLine();
    if (rawInput === null) {
      throw new RuntimeError(
        "Input required",
        expr.pos.line,
        "Enter a value below the editor to continue this program.",
      );
    }
    const limit = expr.callee === "fgets" && expr.args[1] ? Math.trunc(this.evaluate(expr.args[1]).value) : null;
    this.writeInputString(target.address, rawInput, limit, expr.pos.line);
    this.emit(
      "INPUT_READ",
      { callee: expr.callee, variableName: this.exprToString(destination), value: rawInput, rawInput },
      expr.pos.line,
    );
    return { value: target.address, type: makeType("char", 1) };
  }

  private writeOutput(text: string, line: number | null): void {
    this.outputBytes += text.length;
    if (this.outputBytes > EXECUTION_LIMITS.maxOutputBytes) {
      throw new LimitError("Output limit exceeded", "MEMORY_LIMIT");
    }
    this.emit("OUTPUT_WRITTEN", { text, stream: "stdout" }, line);
  }

  private evalOutput(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    if (expr.callee === "putchar") {
      const arg = this.evaluate(expr.args[0]);
      this.writeOutput(String.fromCharCode(Math.trunc(arg.value)), expr.pos.line);
      return { value: arg.value, type: makeType("int", 0) };
    }
    if (expr.callee === "puts") {
      const arg = this.evaluate(expr.args[0]);
      const text = `${this.readCString(arg.value)}\n`;
      this.writeOutput(text, expr.pos.line);
      return { value: text.length, type: makeType("int", 0) };
    }

    const [formatExpr, ...rest] = expr.args;
    if (!formatExpr) {
      throw new RuntimeError("printf requires a format string", expr.pos.line);
    }
    const format =
      formatExpr.kind === "StringLit"
        ? formatExpr.value
        : this.readCString(this.evaluate(formatExpr).value);
    const args = rest.map((arg) => this.evaluate(arg));
    const text = this.formatPrintf(format, args, expr.pos.line);
    this.writeOutput(text, expr.pos.line);
    return { value: text.length, type: makeType("int", 0) };
  }

  private formatPrintf(format: string, args: EvalResult[], line: number): string {
    let result = "";
    let argIndex = 0;
    for (let i = 0; i < format.length; i += 1) {
      const char = format[i];
      if (char !== "%") {
        result += char;
        continue;
      }
      const match = /^%([-+ 0#]*)(\d*)(?:\.(\d+))?(?:l|ll|h)?([diufFeEgGxXocsp%])/.exec(
        format.slice(i),
      );
      if (!match) {
        result += char;
        continue;
      }
      const [full, flags, widthRaw, precisionRaw, conversion] = match;
      i += full.length - 1;
      if (conversion === "%") {
        result += "%";
        continue;
      }
      const arg = args[argIndex];
      argIndex += 1;
      if (!arg) {
        throw new RuntimeError(
          "printf has more format specifiers than arguments",
          line,
          "Every %d / %f / %s needs a matching argument.",
        );
      }
      let piece: string;
      switch (conversion) {
        case "d":
        case "i":
          piece = String(Math.trunc(arg.value));
          break;
        case "u":
          piece = String(Math.abs(Math.trunc(arg.value)));
          break;
        case "f":
        case "F":
          piece = arg.value.toFixed(precisionRaw ? Number(precisionRaw) : 6);
          break;
        case "e":
        case "E":
          piece = arg.value.toExponential(precisionRaw ? Number(precisionRaw) : 6);
          break;
        case "g":
        case "G":
          piece = String(arg.value);
          break;
        case "x":
          piece = (Math.trunc(arg.value) >>> 0).toString(16);
          break;
        case "X":
          piece = (Math.trunc(arg.value) >>> 0).toString(16).toUpperCase();
          break;
        case "o":
          piece = (Math.trunc(arg.value) >>> 0).toString(8);
          break;
        case "c":
          piece = String.fromCharCode(Math.trunc(arg.value));
          break;
        case "s":
          piece = this.readCString(arg.value);
          break;
        case "p":
          piece = `0x${(Math.trunc(arg.value) >>> 0).toString(16).toUpperCase()}`;
          break;
        default:
          piece = "";
      }
      const width = widthRaw ? Number(widthRaw) : 0;
      if (width > piece.length) {
        piece = flags.includes("-")
          ? piece.padEnd(width, " ")
          : piece.padStart(width, flags.includes("0") ? "0" : " ");
      }
      result += piece;
    }
    return result;
  }

  private evalAllocation(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    const args = expr.args.map((arg) => this.evaluate(arg));
    let bytes = 0;
    let elementSize = 4;
    let elementCount = 1;
    let zeroed = false;

    if (expr.callee === "malloc") {
      bytes = Math.trunc(args[0]?.value ?? 0);
      elementSize = this.inferElementSize(expr.args[0]) ?? 4;
      elementCount = Math.max(1, Math.floor(bytes / elementSize));
    } else if (expr.callee === "calloc") {
      elementCount = Math.trunc(args[0]?.value ?? 0);
      elementSize = Math.trunc(args[1]?.value ?? 4) || 4;
      bytes = elementCount * elementSize;
      zeroed = true;
    } else {
      const oldAddress = Math.trunc(args[0]?.value ?? 0);
      bytes = Math.trunc(args[1]?.value ?? 0);
      const previous = this.heapBlocks.find(
        (block) => block.address === oldAddress && !block.freed,
      );
      elementSize = previous?.elementSize ?? 4;
      elementCount = Math.max(1, Math.floor(bytes / elementSize));
      if (previous) {
        previous.freed = true;
        this.emit(
          "MEMORY_FREED",
          { blockId: previous.id, address: previous.address, danglingPointers: [] },
          expr.pos.line,
        );
      }
    }

    if (bytes <= 0) {
      throw new RuntimeError(
        `${expr.callee} called with a size of ${bytes} bytes`,
        expr.pos.line,
      );
    }
    this.heapUsed += bytes;
    if (this.heapUsed > EXECUTION_LIMITS.maxHeapBytes) {
      throw new LimitError("Heap memory limit exceeded", "MEMORY_LIMIT");
    }

    const address = this.align(this.heapCursor, 8);
    this.heapCursor = address + bytes + 8;
    const block: HeapBlockRecord = {
      id: `heap${this.heapBlocks.length + 1}`,
      address,
      size: bytes,
      elementSize,
      elementCount,
      freed: false,
    };
    this.heapBlocks.push(block);

    for (let index = 0; index < elementCount; index += 1) {
      const slot = address + index * elementSize;
      this.memory.set(slot, zeroed ? 0 : null);
      this.owners.set(slot, {
        variableId: `heap:${block.id}`,
        name: block.id,
        index,
        kind: "heap",
      });
      this.labels.set(slot, `${block.id}[${index}]`);
    }

    this.emit(
      "MEMORY_ALLOCATED",
      {
        blockId: block.id,
        address,
        size: bytes,
        elementSize,
        elementCount,
        allocator: expr.callee as "malloc" | "calloc" | "realloc",
        zeroed,
      },
      expr.pos.line,
    );

    return { value: address, type: makeType("void", 1) };
  }

  private inferElementSize(arg: Expr | undefined): number | null {
    if (!arg) return null;
    if (arg.kind === "SizeOfType") return makeType(arg.type.kind, arg.type.pointerDepth).size;
    if (arg.kind === "Binary") {
      return this.inferElementSize(arg.left) ?? this.inferElementSize(arg.right);
    }
    if (arg.kind === "SizeOfExpr") return 4;
    return null;
  }

  private evalFree(expr: Extract<Expr, { kind: "Call" }>): EvalResult {
    const arg = this.evaluate(expr.args[0]);
    const address = Math.trunc(arg.value);
    const block = this.heapBlocks.find((candidate) => candidate.address === address);
    if (!block) {
      throw new RuntimeError(
        "free() called with a pointer that was not returned by malloc/calloc",
        expr.pos.line,
        "Only free memory you allocated, exactly once.",
      );
    }
    if (block.freed) {
      throw new RuntimeError(
        "Double free detected",
        expr.pos.line,
        "The block was already released. Set the pointer to NULL after free().",
      );
    }
    block.freed = true;
    this.heapUsed -= block.size;

    const dangling: string[] = [];
    const inspect = (record: VarRecord) => {
      if (record.type.pointerDepth === 0 || record.isArray) return;
      const value = this.memory.get(record.address);
      if (
        typeof value === "number" &&
        value >= block.address &&
        value < block.address + block.size
      ) {
        dangling.push(record.name);
      }
    };
    for (const record of this.globals.values()) inspect(record);
    for (const frame of this.frames) {
      for (const scope of frame.scopes) {
        for (const record of scope.values()) inspect(record);
      }
    }

    this.emit(
      "MEMORY_FREED",
      { blockId: block.id, address: block.address, danglingPointers: dangling },
      expr.pos.line,
    );
    return { value: 0, type: makeType("void", 0) };
  }
}
