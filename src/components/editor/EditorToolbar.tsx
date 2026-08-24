"use client";

import type { MachineStatus } from "@/store/execution-store";

const STATUS_STYLES: Record<MachineStatus, string> = {
  IDLE: "text-slate-400 border-white/10",
  COMPILING: "text-[color:var(--color-exec)] border-[color:var(--color-exec)]/40",
  READY: "text-[color:var(--color-exec)] border-[color:var(--color-exec)]/40",
  RUNNING: "text-[color:var(--color-exec)] border-[color:var(--color-exec)]/40",
  PAUSED: "text-[color:var(--color-warn)] border-[color:var(--color-warn)]/40",
  COMPLETED: "text-[color:var(--color-ok)] border-[color:var(--color-ok)]/40",
  COMPILE_ERROR: "text-[color:var(--color-danger)] border-[color:var(--color-danger)]/40",
  RUNTIME_ERROR: "text-[color:var(--color-danger)] border-[color:var(--color-danger)]/40",
  TIMEOUT: "text-[color:var(--color-danger)] border-[color:var(--color-danger)]/40",
  MEMORY_LIMIT: "text-[color:var(--color-danger)] border-[color:var(--color-danger)]/40",
  SANDBOX_ERROR: "text-[color:var(--color-danger)] border-[color:var(--color-danger)]/40",
};

interface EditorToolbarProps {
  status: MachineStatus;
  hasEvents: boolean;
  isPlaying: boolean;
  atEnd: boolean;
  dirty: boolean;
  onRun: () => void;
  onStepInto: () => void;
  onStepOver: () => void;
  onStepOut: () => void;
  onStepBack: () => void;
  onPauseContinue: () => void;
  onReset: () => void;
  onSave: () => void;
  onFormat: () => void;
}

export function EditorToolbar({
  status,
  hasEvents,
  isPlaying,
  atEnd,
  dirty,
  onRun,
  onStepInto,
  onStepOver,
  onStepOut,
  onStepBack,
  onPauseContinue,
  onReset,
  onSave,
  onFormat,
}: EditorToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className="btn-primary" onClick={onRun} title="Run (Ctrl+Enter)">
        ▶ Run
      </button>
      <button
        type="button"
        className="btn"
        onClick={onStepInto}
        disabled={!hasEvents || atEnd}
        title="Step into (F11)"
      >
        ⤓ Step
      </button>
      <button
        type="button"
        className="btn"
        onClick={onStepOver}
        disabled={!hasEvents || atEnd}
        title="Step over (F10)"
      >
        ⤼ Over
      </button>
      <button
        type="button"
        className="btn"
        onClick={onStepOut}
        disabled={!hasEvents || atEnd}
        title="Step out (Shift+F11)"
      >
        ⤴ Out
      </button>
      <button
        type="button"
        className="btn"
        onClick={onStepBack}
        disabled={!hasEvents}
        title="Step back"
      >
        ↺ Back
      </button>
      <button
        type="button"
        className="btn"
        onClick={onPauseContinue}
        disabled={!hasEvents}
        title="Pause / continue"
      >
        {isPlaying ? "❚❚ Pause" : "⏵ Continue"}
      </button>
      <button type="button" className="btn" onClick={onReset} title="Reset execution">
        ⟲ Reset
      </button>

      <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />

      <button type="button" className="btn" onClick={onFormat} title="Format code">
        ⌘ Format
      </button>
      <button type="button" className="btn" onClick={onSave} title="Save program">
        {dirty ? "● Save" : "Save"}
      </button>

      <span
        className={`chip ml-auto border ${STATUS_STYLES[status]}`}
        role="status"
        aria-live="polite"
      >
        {status.replace(/_/g, " ").toLowerCase()}
      </span>
    </div>
  );
}
