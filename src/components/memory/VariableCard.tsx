"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { Variable } from "@/lib/contracts/state";
import { formatScalar, hexAddress } from "@/lib/format";

interface VariableCardProps {
  variable: Variable;
  highlight: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
}

const SCOPE_LABEL: Record<Variable["scope"], string> = {
  global: "global",
  local: "local",
  parameter: "param",
};

function ArrayCells({ variable, highlight }: { variable: Variable; highlight: boolean }) {
  const elements = variable.elements ?? [];
  return (
    <div className="mt-2 overflow-x-auto pb-1">
      <div className="flex min-w-max">
        {elements.map((element, index) => {
          const active = highlight && variable.lastChangedIndex === index;
          return (
            <div key={index} className="flex flex-col items-stretch">
              <div
                className={`flex h-9 min-w-[54px] items-center justify-center border border-white/10 px-2 mono text-[13px] transition-colors duration-200 ${
                  index === 0 ? "rounded-l-lg" : "-ml-px"
                } ${index === elements.length - 1 ? "rounded-r-lg" : ""} ${
                  active
                    ? "bg-[color:var(--color-warn)]/20 text-[color:var(--color-warn)] shadow-[0_0_18px_-4px_var(--color-warn)]"
                    : "bg-white/[0.03] text-slate-100"
                }`}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={String(element)}
                    initial={{ y: -8, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 8, opacity: 0 }}
                    transition={{ duration: 0.22 }}
                  >
                    {formatScalar(element, { ...variable.type, arrayLength: undefined })}
                  </motion.span>
                </AnimatePresence>
              </div>
              <div className="mt-1 text-center text-[9px] text-slate-500 mono">
                {hexAddress(variable.address + index * variable.type.size).slice(-4)}
              </div>
              <div className="text-center text-[9px] text-slate-600">{index}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VariableCard({ variable, highlight, selected, onSelect }: VariableCardProps) {
  const isPointer = variable.type.pointerDepth > 0 && !variable.elements;
  const isArray = Boolean(variable.elements);

  return (
    <motion.button
      type="button"
      layout
      onClick={() => onSelect(variable.id)}
      aria-pressed={selected}
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{
        opacity: 1,
        y: 0,
        scale: 1,
        boxShadow: highlight
          ? "0 0 0 1px rgba(245,196,81,0.5), 0 0 26px -6px rgba(245,196,81,0.6)"
          : "0 0 0 0 rgba(0,0,0,0)",
      }}
      exit={{ opacity: 0, y: -6, scale: 0.98 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-exec)] ${
        selected
          ? "border-[color:var(--color-exec)]/60 bg-[color:var(--color-exec)]/10"
          : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="mono text-sm font-semibold text-slate-100">{variable.name}</span>
        <span className="mono text-[10px] text-slate-500">{variable.type.display}</span>
      </div>

      {isArray ? (
        <ArrayCells variable={variable} highlight={highlight} />
      ) : (
        <div className="mt-1.5 flex items-end justify-between gap-3">
          <div className="relative h-8 min-w-0 flex-1 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`${variable.id}:${String(variable.value)}`}
                initial={{ y: -14, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 14, opacity: 0 }}
                transition={{ duration: 0.24, ease: "easeOut" }}
                className={`absolute inset-x-0 top-0 truncate mono text-xl font-semibold ${
                  highlight ? "text-[color:var(--color-warn)]" : "text-slate-50"
                }`}
              >
                {formatScalar(variable.value, variable.type)}
              </motion.span>
            </AnimatePresence>
          </div>
          {isPointer ? (
            <span className="chip border-[color:var(--color-memory)]/40 text-[color:var(--color-memory)]">
              ↗ pointer
            </span>
          ) : null}
        </div>
      )}

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="mono text-[10px] text-slate-500">{hexAddress(variable.address)}</span>
        <span className="text-[10px] uppercase tracking-wide text-slate-600">
          {SCOPE_LABEL[variable.scope]}
        </span>
      </div>
    </motion.button>
  );
}
