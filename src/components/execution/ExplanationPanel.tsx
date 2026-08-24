"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ExecutionEvent } from "@/lib/contracts/events";
import type { ExecutionState } from "@/lib/contracts/state";
import { explainEvent } from "@/lib/execution/explain";
import { TONE_CLASSES } from "@/lib/format";

interface ExplanationPanelProps {
  event: ExecutionEvent | null;
  state: ExecutionState;
  enabled: boolean;
  onToggle: () => void;
}

export function ExplanationPanel({
  event,
  state,
  enabled,
  onToggle,
}: ExplanationPanelProps) {
  const explanation = explainEvent(event, state);
  const tone = TONE_CLASSES[explanation.tone];

  return (
    <div>
      <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs text-slate-300">
        <input
          type="checkbox"
          checked={enabled}
          onChange={onToggle}
          className="h-3.5 w-3.5 accent-[color:var(--color-exec)]"
        />
        Explain execution
      </label>

      {enabled ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={event?.id ?? "idle"}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className={`rounded-xl border p-3 ${tone.border} ${tone.bg}`}
          >
            <p className={`mb-1.5 text-sm font-semibold ${tone.text}`}>
              💡 {explanation.title}
            </p>
            <ul className="space-y-1.5">
              {explanation.lines.map((line, index) => (
                <li key={index} className="text-[12.5px] leading-relaxed text-slate-300">
                  {line}
                </li>
              ))}
            </ul>
          </motion.div>
        </AnimatePresence>
      ) : (
        <p className="text-xs text-slate-500">
          Explanations are off. Turn them back on whenever you want a narrated walkthrough.
        </p>
      )}
    </div>
  );
}
