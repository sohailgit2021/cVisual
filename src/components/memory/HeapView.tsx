"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { HeapBlock } from "@/lib/contracts/state";
import { formatScalar, hexAddress } from "@/lib/format";

function MemoryBlockView({
  block,
  currentSequence,
}: {
  block: HeapBlock;
  currentSequence: number;
}) {
  const freed = block.state === "freed";
  const changed = block.lastChangedAt === currentSequence;

  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: 16, scale: 0.97 }}
      animate={{
        opacity: freed ? 0.55 : 1,
        x: 0,
        scale: 1,
      }}
      exit={{ opacity: 0, x: 16 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`rounded-2xl border p-3 ${
        freed
          ? "border-[color:var(--color-danger)]/35 bg-[color:var(--color-danger)]/[0.06]"
          : "border-[color:var(--color-memory)]/40 bg-[color:var(--color-memory)]/[0.07]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="mono text-xs font-semibold text-[color:var(--color-memory)]">
          {block.allocator}() · {block.size} bytes
        </span>
        <span
          className={`chip ${
            freed
              ? "border-[color:var(--color-danger)]/40 text-[color:var(--color-danger)]"
              : "border-[color:var(--color-ok)]/40 text-[color:var(--color-ok)]"
          }`}
        >
          {freed ? "released" : "allocated"}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {block.values.slice(0, 32).map((value, index) => (
          <div
            key={index}
            className={`min-w-[54px] rounded-lg border px-2 py-1.5 text-center mono text-[13px] transition-colors duration-200 ${
              changed
                ? "border-[color:var(--color-warn)]/60 bg-[color:var(--color-warn)]/15 text-[color:var(--color-warn)]"
                : "border-white/10 bg-black/25 text-slate-100"
            } ${freed ? "line-through decoration-[color:var(--color-danger)]/70" : ""}`}
          >
            {formatScalar(value)}
          </div>
        ))}
        {block.values.length > 32 ? (
          <span className="self-center text-[10px] text-slate-500">
            +{block.values.length - 32} more
          </span>
        ) : null}
      </div>

      <p className="mt-2 mono text-[10px] text-slate-500">
        {hexAddress(block.address)} · {block.elementCount} × {block.elementSize}B
        {block.allocatedAtLine ? ` · line ${block.allocatedAtLine}` : ""}
        {block.freedAtLine ? ` → freed at line ${block.freedAtLine}` : ""}
      </p>
    </motion.li>
  );
}

export function HeapView({
  blocks,
  currentSequence,
}: {
  blocks: HeapBlock[];
  currentSequence: number;
}) {
  if (blocks.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="panel-title mb-2">Heap</p>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {blocks.map((block) => (
            <MemoryBlockView key={block.id} block={block} currentSequence={currentSequence} />
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
