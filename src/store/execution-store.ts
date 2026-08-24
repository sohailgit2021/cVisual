"use client";

import { create } from "zustand";
import type { ExecutionEvent } from "@/lib/contracts/events";
import type {
  CompileDiagnostic,
  ExecutionResult,
  ExecutionState,
  ProgramStatus,
} from "@/lib/contracts/state";
import { buildTimeline, createInitialState } from "@/lib/execution/reducer";
import { DEFAULT_PROGRAM } from "@/lib/examples";

export type MachineStatus =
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

interface ExecutionStore {
  source: string;
  userInputs: string;
  title: string;
  programId: number | null;
  machineStatus: MachineStatus;
  events: ExecutionEvent[];
  timeline: ExecutionState[];
  cursor: number;
  isPlaying: boolean;
  speedMs: number;
  explanationsEnabled: boolean;
  selectedVariableId: string | null;
  diagnostics: CompileDiagnostic[];
  truncated: boolean;
  durationMs: number;
  dirty: boolean;

  setSource: (source: string) => void;
  setUserInputs: (userInputs: string) => void;
  setTitle: (title: string) => void;
  loadProgram: (program: { id?: number | null; title: string; source: string }) => void;
  compileAndRun: (autoPlay: boolean, resumeLine?: number) => Promise<void>;
  reset: () => void;
  stepForward: () => void;
  stepBackward: () => void;
  stepOver: () => void;
  stepInto: () => void;
  stepOut: () => void;
  seek: (cursor: number) => void;
  play: () => void;
  pause: () => void;
  setSpeed: (speedMs: number) => void;
  toggleExplanations: () => void;
  selectVariable: (id: string | null) => void;
}

const INITIAL_STATE = createInitialState();

function statusFromState(state: ExecutionState, atEnd: boolean): MachineStatus {
  if (state.status === "COMPLETED") return "COMPLETED";
  if (
    state.status === "COMPILE_ERROR" ||
    state.status === "RUNTIME_ERROR" ||
    state.status === "TIMEOUT" ||
    state.status === "MEMORY_LIMIT" ||
    state.status === "SANDBOX_ERROR"
  ) {
    return state.status as MachineStatus;
  }
  return atEnd ? "PAUSED" : "PAUSED";
}

function depthAt(state: ExecutionState): number {
  return state.callStack.length;
}

export const useExecutionStore = create<ExecutionStore>((set, get) => ({
  source: DEFAULT_PROGRAM,
  userInputs: "",
  title: "Variables and a sum",
  programId: null,
  machineStatus: "IDLE",
  events: [],
  timeline: [INITIAL_STATE],
  cursor: 0,
  isPlaying: false,
  speedMs: 420,
  explanationsEnabled: true,
  selectedVariableId: null,
  diagnostics: [],
  truncated: false,
  durationMs: 0,
  dirty: false,

  setSource: (source) =>
    set({
      source,
      dirty: true,
      machineStatus: "IDLE",
      isPlaying: false,
    }),

  setUserInputs: (userInputs) => set({ userInputs }),

  setTitle: (title) => set({ title }),

  loadProgram: (program) =>
    set({
      source: program.source,
      title: program.title,
      programId: program.id ?? null,
      machineStatus: "IDLE",
      events: [],
      timeline: [INITIAL_STATE],
      cursor: 0,
      isPlaying: false,
      diagnostics: [],
      selectedVariableId: null,
      dirty: false,
    }),

  compileAndRun: async (autoPlay, resumeLine) => {
    const { source, userInputs, title, programId } = get();
    set({ machineStatus: "COMPILING", isPlaying: false });

    try {
      const response = await fetch("/api/execution/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, inputs: userInputs, title, programId }),
      });
      const result = (await response.json()) as ExecutionResult;
      const timeline = buildTimeline(result.events);
      const finalState = timeline[timeline.length - 1];

      const resumeCursor = resumeLine === undefined
        ? 0
        : Math.max(
            0,
            result.events.findIndex(
              (event) => event.type === "INPUT_READ" && event.sourceLine === resumeLine,
            ) + 1,
          );

      set({
        events: result.events,
        timeline,
        diagnostics: result.diagnostics,
        truncated: result.truncated,
        durationMs: result.durationMs,
        cursor: resumeCursor,
        dirty: false,
        machineStatus: result.diagnostics.length > 0 ? "COMPILE_ERROR" : "READY",
        selectedVariableId: null,
      });

      if (result.diagnostics.length > 0) {
        set({ cursor: timeline.length - 1, machineStatus: "COMPILE_ERROR" });
        return;
      }

      if (autoPlay) {
        set({ isPlaying: true, machineStatus: "RUNNING" });
      } else {
        set({ machineStatus: statusFromState(finalState, false) });
      }
    } catch {
      set({
        machineStatus: "SANDBOX_ERROR",
        diagnostics: [
          {
            line: 1,
            column: 1,
            message: "Could not reach the execution service.",
            severity: "error",
          },
        ],
      });
    }
  },

  reset: () =>
    set({
      cursor: 0,
      isPlaying: false,
      selectedVariableId: null,
      machineStatus: get().events.length > 0 ? "READY" : "IDLE",
    }),

  stepForward: () => {
    const { cursor, timeline } = get();
    if (cursor >= timeline.length - 1) {
      set({ isPlaying: false, machineStatus: statusFromState(timeline[cursor], true) });
      return;
    }
    const next = cursor + 1;
    set({
      cursor: next,
      machineStatus: next === timeline.length - 1
        ? statusFromState(timeline[next], true)
        : get().isPlaying
          ? "RUNNING"
          : "PAUSED",
    });
  },

  stepBackward: () => {
    const { cursor } = get();
    if (cursor <= 0) return;
    set({ cursor: cursor - 1, isPlaying: false, machineStatus: "PAUSED" });
  },

  stepInto: () => get().stepForward(),

  stepOver: () => {
    const { cursor, timeline } = get();
    if (cursor >= timeline.length - 1) return;
    const startDepth = depthAt(timeline[cursor]);
    let next = cursor + 1;
    while (next < timeline.length - 1 && depthAt(timeline[next]) > startDepth) {
      next += 1;
    }
    set({ cursor: next, isPlaying: false, machineStatus: "PAUSED" });
  },

  stepOut: () => {
    const { cursor, timeline } = get();
    if (cursor >= timeline.length - 1) return;
    const startDepth = depthAt(timeline[cursor]);
    let next = cursor + 1;
    while (next < timeline.length - 1 && depthAt(timeline[next]) >= startDepth) {
      next += 1;
    }
    set({ cursor: next, isPlaying: false, machineStatus: "PAUSED" });
  },

  seek: (cursor) => {
    const { timeline } = get();
    const clamped = Math.max(0, Math.min(timeline.length - 1, cursor));
    set({ cursor: clamped, isPlaying: false, machineStatus: "PAUSED" });
  },

  play: () => {
    const { events, timeline, cursor } = get();
    if (events.length === 0) return;
    set({
      isPlaying: true,
      machineStatus: "RUNNING",
      cursor: cursor >= timeline.length - 1 ? 0 : cursor,
    });
  },

  pause: () => set({ isPlaying: false, machineStatus: "PAUSED" }),

  setSpeed: (speedMs) => set({ speedMs }),

  toggleExplanations: () => set({ explanationsEnabled: !get().explanationsEnabled }),

  selectVariable: (id) =>
    set({ selectedVariableId: get().selectedVariableId === id ? null : id }),
}));

export function useCurrentState(): ExecutionState {
  return useExecutionStore((store) => store.timeline[store.cursor] ?? INITIAL_STATE);
}

export function useCurrentEvent(): ExecutionEvent | null {
  return useExecutionStore((store) =>
    store.cursor > 0 ? store.events[store.cursor - 1] ?? null : null,
  );
}

export type { ProgramStatus };
