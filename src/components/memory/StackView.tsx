"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { StackFrame, Variable } from "@/lib/contracts/state";
import { EmptyHint } from "@/components/ui/Panel";
import { VariableCard } from "./VariableCard";
import { formatScalar } from "@/lib/format";

interface StackViewProps {
  frames: StackFrame[];
  globals: Variable[];
  currentSequence: number;
  selectedVariableId: string | null;
  onSelect: (id: string) => void;
}

function StackFrameView({
  frame,
  isTop,
  currentSequence,
  selectedVariableId,
  onSelect,
}: {
  frame: StackFrame;
  isTop: boolean;
  currentSequence: number;
  selectedVariableId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.97 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`rounded-2xl border p-3 ${
        isTop
          ? "border-[color:var(--color-scope)]/45 bg-[color:var(--color-scope)]/[0.07] shadow-[0_0_30px_-16px_var(--color-scope)]"
          : "border-white/8 bg-white/[0.02]"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="mono text-sm font-semibold text-[color:var(--color-scope)]">
            {frame.name}()
          </span>
          {isTop ? (
            <span className="chip border-[color:var(--color-scope)]/40 text-[color:var(--color-scope)]">
              active
            </span>
          ) : null}
        </div>
        <span className="mono text-[10px] text-slate-500">
          depth {frame.depth}
          {frame.currentLine ? ` · line ${frame.currentLine}` : ""}
        </span>
      </div>

      {frame.variables.length === 0 ? (
        <p className="px-1 py-2 text-[11px] text-slate-500">No locals yet.</p>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {frame.variables.map((variable) => (
              <VariableCard
                key={variable.id}
                variable={variable}
                highlight={variable.lastChangedAt === currentSequence}
                selected={selectedVariableId === variable.id}
                onSelect={onSelect}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {frame.returnValue !== null ? (
        <p className="mt-2 text-[11px] text-[color:var(--color-ok)]">
          returns {formatScalar(frame.returnValue)}
        </p>
      ) : null}
    </motion.li>
  );
}

export function StackView({
  frames,
  globals,
  currentSequence,
  selectedVariableId,
  onSelect,
}: StackViewProps) {
  const ordered = [...frames].reverse();

  return (
    <div className="space-y-3">
      {globals.length > 0 ? (
        <div className="rounded-2xl border border-white/8 bg-white/[0.02] p-3">
          <p className="panel-title mb-2">Globals</p>
          <div className="space-y-2">
            {globals.map((variable) => (
              <VariableCard
                key={variable.id}
                variable={variable}
                highlight={variable.lastChangedAt === currentSequence}
                selected={selectedVariableId === variable.id}
                onSelect={onSelect}
              />
            ))}
          </div>
        </div>
      ) : null}

      {ordered.length === 0 ? (
        <EmptyHint>
          The call stack is empty. Run or step the program to see stack frames appear.
        </EmptyHint>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {ordered.map((frame, index) => (
              <StackFrameView
                key={frame.id}
                frame={frame}
                isTop={index === 0}
                currentSequence={currentSequence}
                selectedVariableId={selectedVariableId}
                onSelect={onSelect}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
