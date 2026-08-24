"use client";

import type { CompileDiagnostic } from "@/lib/contracts/state";

export function CodeProblems({
  diagnostics,
  runtimeError,
}: {
  diagnostics: CompileDiagnostic[];
  runtimeError?: { message: string; line?: number; hint?: string } | null;
}) {
  if (diagnostics.length === 0 && !runtimeError) return null;

  return (
    <ul className="border-t border-white/5 px-4 py-2 text-[11.5px]">
      {diagnostics.map((diagnostic, index) => (
        <li key={index} className="flex gap-2 py-0.5 text-[color:var(--color-danger)]">
          <span className="mono shrink-0">
            {diagnostic.line}:{diagnostic.column}
          </span>
          <span className="text-slate-300">{diagnostic.message}</span>
        </li>
      ))}
      {runtimeError ? (
        <li className="flex gap-2 py-0.5 text-[color:var(--color-danger)]">
          <span className="mono shrink-0">{runtimeError.line ?? "?"}</span>
          <span className="text-slate-300">
            {runtimeError.message}
            {runtimeError.hint ? ` — ${runtimeError.hint}` : ""}
          </span>
        </li>
      ) : null}
    </ul>
  );
}
