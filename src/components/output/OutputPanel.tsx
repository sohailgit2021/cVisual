"use client";

import { useEffect, useRef } from "react";
import type { ExecutionState } from "@/lib/contracts/state";

export function OutputPanel({ state }: { state: ExecutionState }) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [state.output.length]);

  return (
    <div className="mono text-[12.5px] leading-relaxed">
      {state.output.length === 0 ? (
        <p className="text-slate-600">
          <span className="text-slate-500">$</span> program output appears here
        </p>
      ) : (
        <pre className="whitespace-pre-wrap break-words">
          {state.output.map((entry) => (
            <span
              key={entry.id}
              className={
                entry.stream === "stderr"
                  ? "text-[color:var(--color-danger)]"
                  : "text-slate-200"
              }
            >
              {entry.text}
            </span>
          ))}
        </pre>
      )}

      {state.inputEntries.length > 0 ? (
        <div className="mt-3 space-y-1 border-t border-white/10 pt-2">
          {state.inputEntries.map((entry) => (
            <p key={entry.id} className="text-[color:var(--color-ok)]">
              {entry.value} <span className="text-[10px] text-slate-500">&lt;- input ({entry.variable})</span>
            </p>
          ))}
        </div>
      ) : null}

      {state.error ? (
        <p className="mt-2 rounded-lg border border-[color:var(--color-danger)]/40 bg-[color:var(--color-danger)]/10 px-2.5 py-2 text-[color:var(--color-danger)]">
          {state.error.kind.replace(/_/g, " ")}: {state.error.message}
          {state.error.line ? ` (line ${state.error.line})` : ""}
        </p>
      ) : null}

      {state.exitCode !== null ? (
        <p className="mt-2 text-[11px] text-[color:var(--color-ok)]">
          process exited with code {state.exitCode}
        </p>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
