"use client";

import { motion } from "framer-motion";
import type { ExecutionState } from "@/lib/contracts/state";
import type { Variable } from "@/lib/contracts/state";
import { formatScalar, hexAddress } from "@/lib/format";
import { HeapView } from "./HeapView";
import { StackView } from "./StackView";

function findVariable(state: ExecutionState, id: string | null): Variable | null {
  if (!id) return null;
  for (const frame of state.callStack) {
    const found = frame.variables.find((variable) => variable.id === id);
    if (found) return found;
  }
  return state.globals.find((variable) => variable.id === id) ?? null;
}

function MemoryLens({ state, variable }: { state: ExecutionState; variable: Variable }) {
  const isPointer = variable.type.pointerDepth > 0 && !variable.elements;
  const target = isPointer
    ? state.pointers.find((pointer) => pointer.fromVariableId === variable.id)
    : undefined;

  const chain: { label: string; value: string }[] = [
    { label: "variable", value: variable.name },
    { label: "type", value: variable.type.display },
    {
      label: "value",
      value: variable.elements
        ? `[${variable.elements.map((element) => formatScalar(element)).join(", ")}]`
        : formatScalar(variable.value, variable.type),
    },
    { label: "address", value: hexAddress(variable.address) },
  ];

  if (isPointer) {
    chain.push({ label: "points to", value: target?.targetLabel ?? "unmapped memory" });
    chain.push({
      label: "*" + variable.name,
      value:
        target?.targetKind === "dangling"
          ? "freed memory (dangling)"
          : formatScalar(
              (() => {
                const address = variable.pointsTo ?? 0;
                for (const block of state.heap) {
                  if (address >= block.address && address < block.address + block.size) {
                    return block.values[
                      Math.floor((address - block.address) / block.elementSize)
                    ];
                  }
                }
                for (const frame of state.callStack) {
                  for (const candidate of frame.variables) {
                    if (candidate.address === address) return candidate.value;
                    if (candidate.elements) {
                      const span = candidate.elements.length * candidate.type.size;
                      if (address >= candidate.address && address < candidate.address + span) {
                        return candidate.elements[
                          Math.floor((address - candidate.address) / candidate.type.size)
                        ];
                      }
                    }
                  }
                }
                return null;
              })(),
            ),
    });
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="mt-4 rounded-2xl border border-[color:var(--color-exec)]/35 bg-[color:var(--color-exec)]/[0.07] p-3"
    >
      <p className="panel-title mb-2 text-[color:var(--color-exec)]">Memory lens</p>
      <ol className="space-y-1">
        {chain.map((item, index) => (
          <li key={item.label} className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-[10px] uppercase tracking-wide text-slate-500">
              {item.label}
            </span>
            <span className="mono text-xs text-slate-100">{item.value}</span>
            {index < chain.length - 1 ? (
              <span aria-hidden className="ml-auto text-[10px] text-slate-600">
                ↓
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </motion.div>
  );
}

interface MemoryPanelProps {
  state: ExecutionState;
  currentSequence: number;
  selectedVariableId: string | null;
  onSelect: (id: string) => void;
}

export function MemoryPanel({
  state,
  currentSequence,
  selectedVariableId,
  onSelect,
}: MemoryPanelProps) {
  const selected = findVariable(state, selectedVariableId);

  return (
    <div>
      <p className="panel-title mb-2">Stack</p>
      <StackView
        frames={state.callStack}
        globals={state.globals}
        currentSequence={currentSequence}
        selectedVariableId={selectedVariableId}
        onSelect={onSelect}
      />
      <HeapView blocks={state.heap} currentSequence={currentSequence} />
      {selected ? <MemoryLens state={state} variable={selected} /> : null}
    </div>
  );
}
