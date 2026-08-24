"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ExecutionState } from "@/lib/contracts/state";
import { EmptyHint } from "@/components/ui/Panel";
import { TONE_CLASSES } from "@/lib/format";

export function ExecutionFlow({ state }: { state: ExecutionState }) {
  const steps = [...state.flow].slice(-14).reverse();

  if (steps.length === 0) {
    return <EmptyHint>Execution flow will appear here as the program runs.</EmptyHint>;
  }

  return (
    <ol className="space-y-1.5">
      <AnimatePresence initial={false}>
        {steps.map((step) => {
          const tone = TONE_CLASSES[step.tone];
          return (
            <motion.li
              key={step.sequence}
              layout
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 ${tone.border} ${tone.bg}`}
            >
              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
              <div className="min-w-0">
                <p className={`text-[11px] font-semibold ${tone.text}`}>
                  {step.label}
                  {step.line ? (
                    <span className="ml-1.5 text-slate-500">line {step.line}</span>
                  ) : null}
                </p>
                <p className="truncate mono text-[11px] text-slate-400">{step.detail}</p>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

export function LoopPanel({ state }: { state: ExecutionState }) {
  const loops = state.loops.slice(-2);
  if (loops.length === 0) return null;

  return (
    <div className="mt-3 space-y-3">
      {loops.map((loop) => {
        const iterations = loop.iterations.slice(-6);
        return (
          <div
            key={loop.id}
            className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <p className="panel-title">
                {loop.kind} loop · line {loop.line}
              </p>
              <span className="chip">
                {loop.active ? "running" : "finished"} · {loop.iterations.length} iter
              </span>
            </div>
            <p className="mb-2 text-[10px] text-slate-500">
              initialize → condition → body → increment → condition
            </p>
            <ul className="space-y-1">
              {iterations.map((iteration) => (
                <li
                  key={iteration.iteration}
                  className="flex items-center gap-2 rounded-md bg-black/20 px-2 py-1"
                >
                  <span className="w-16 shrink-0 text-[10px] uppercase tracking-wide text-slate-500">
                    iter {iteration.iteration}
                  </span>
                  <span className="truncate mono text-[11px] text-slate-200">
                    {iteration.watched
                      .map((item) => `${item.name} = ${item.value ?? "—"}`)
                      .join("   ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
