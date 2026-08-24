"use client";

import { motion } from "framer-motion";
import type { ExecutionState } from "@/lib/contracts/state";
import type { ScalarValue } from "@/lib/contracts/events";
import { EmptyHint } from "@/components/ui/Panel";
import { formatScalar, hexAddress } from "@/lib/format";

function valueAtAddress(state: ExecutionState, address: number): ScalarValue {
  for (const block of state.heap) {
    if (address >= block.address && address < block.address + block.size) {
      const index = Math.floor((address - block.address) / block.elementSize);
      return block.values[index] ?? null;
    }
  }
  const scan = (variables: ExecutionState["globals"]): ScalarValue | undefined => {
    for (const variable of variables) {
      if (variable.address === address) return variable.value;
      if (variable.elements) {
        const span = variable.elements.length * variable.type.size;
        if (address >= variable.address && address < variable.address + span) {
          const index = Math.floor((address - variable.address) / variable.type.size);
          return variable.elements[index] ?? null;
        }
      }
    }
    return undefined;
  };
  for (let i = state.callStack.length - 1; i >= 0; i -= 1) {
    const found = scan(state.callStack[i].variables);
    if (found !== undefined) return found;
  }
  return scan(state.globals) ?? null;
}

const KIND_COLOR: Record<string, string> = {
  stack: "var(--color-exec)",
  heap: "var(--color-memory)",
  dangling: "var(--color-danger)",
  null: "var(--color-warn)",
  unknown: "var(--color-warn)",
};

export function PointerGraph({ state }: { state: ExecutionState }) {
  const pointers = state.pointers.filter((pointer) => pointer.active);

  if (pointers.length === 0) {
    return (
      <EmptyHint>
        No pointers yet. Declare one — <span className="mono">int *p = &amp;x;</span> — to see the
        relationship drawn here.
      </EmptyHint>
    );
  }

  return (
    <ul className="space-y-3">
      {pointers.map((pointer) => {
        const color = KIND_COLOR[pointer.targetKind] ?? "var(--color-warn)";
        const value =
          pointer.targetKind === "null" ? null : valueAtAddress(state, pointer.targetAddress);
        return (
          <li key={pointer.id} className="flex items-stretch gap-0">
            <div className="w-[42%] rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
              <p className="mono text-xs font-semibold text-slate-100">{pointer.fromLabel}</p>
              <p className="mono text-[11px]" style={{ color }}>
                {hexAddress(pointer.targetAddress)}
              </p>
            </div>

            <div className="relative flex-1">
              <svg
                viewBox="0 0 100 60"
                preserveAspectRatio="none"
                className="h-full w-full"
                role="img"
                aria-label={`${pointer.fromLabel} points to ${pointer.targetLabel ?? "memory"}`}
              >
                <defs>
                  <marker
                    id={`arrow-${pointer.id}`}
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                  >
                    <path d="M0,0 L6,3 L0,6 Z" fill={color} />
                  </marker>
                </defs>
                <motion.path
                  d="M2,30 C 40,30 55,30 92,30"
                  fill="none"
                  stroke={color}
                  strokeWidth={1.6}
                  strokeDasharray={pointer.targetKind === "dangling" ? "4 3" : undefined}
                  markerEnd={`url(#arrow-${pointer.id})`}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>

            <div
              className="w-[42%] rounded-xl border p-2.5"
              style={{ borderColor: `${color}55`, background: `${color}12` }}
            >
              <p className="mono text-xs font-semibold text-slate-100">
                {pointer.targetLabel ?? "unmapped"}
              </p>
              <p className="mono text-[11px] text-slate-400">
                {pointer.targetKind === "dangling"
                  ? "freed memory"
                  : pointer.targetKind === "null"
                    ? "NULL"
                    : `value ${formatScalar(value)}`}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
