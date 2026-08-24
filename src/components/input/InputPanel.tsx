"use client";

import type { ExecutionState } from "@/lib/contracts/state";

interface InputPanelProps {
  value: string;
  state: ExecutionState;
  onChange: (value: string) => void;
}

export function InputPanel({ value, state, onChange }: InputPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <textarea
        aria-label="Program input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Type scanf input here, separated by spaces or lines"
        className="min-h-32 w-full resize-y rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs leading-relaxed text-slate-200 outline-none placeholder:text-slate-600 focus:border-[color:var(--color-exec)]/60"
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <p className="panel-title mb-2">Consumed input</p>
        {state.inputEntries.length === 0 ? (
          <p className="text-xs text-slate-600">Run the program to see values consumed by scanf.</p>
        ) : (
          <ul className="space-y-2">
            {state.inputEntries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <span className="mono text-slate-400">{entry.variable}</span>
                <span className="mono text-[color:var(--color-ok)]">{entry.value}</span>
                <span className="mono text-[10px] text-slate-600">{entry.format}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}