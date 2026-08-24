"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const LINES = [
  "int main()",
  "{",
  "    int x = 10;",
  "    int y = 20;",
  "    int sum = x + y;",
  "    printf(\"%d\\n\", sum);",
  "    return 0;",
  "}",
];

interface Frame {
  line: number;
  vars: { name: string; value: string; address: string; changed?: boolean }[];
  output: string;
  note: string;
}

const FRAMES: Frame[] = [
  { line: 0, vars: [], output: "", note: "main() stack frame appears" },
  {
    line: 2,
    vars: [{ name: "x", value: "10", address: "0x7FFC0010", changed: true }],
    output: "",
    note: "x is created and set to 10",
  },
  {
    line: 3,
    vars: [
      { name: "x", value: "10", address: "0x7FFC0010" },
      { name: "y", value: "20", address: "0x7FFC0018", changed: true },
    ],
    output: "",
    note: "y is created and set to 20",
  },
  {
    line: 4,
    vars: [
      { name: "x", value: "10", address: "0x7FFC0010" },
      { name: "y", value: "20", address: "0x7FFC0018" },
      { name: "sum", value: "30", address: "0x7FFC0020", changed: true },
    ],
    output: "",
    note: "x + y is evaluated → sum becomes 30",
  },
  {
    line: 5,
    vars: [
      { name: "x", value: "10", address: "0x7FFC0010" },
      { name: "y", value: "20", address: "0x7FFC0018" },
      { name: "sum", value: "30", address: "0x7FFC0020" },
    ],
    output: "30",
    note: "printf writes 30 to stdout",
  },
];

export function HeroDemo() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % FRAMES.length);
    }, 1700);
    return () => window.clearInterval(timer);
  }, []);

  const frame = FRAMES[index];

  return (
    <div className="panel grid gap-0 overflow-hidden md:grid-cols-2">
      <div className="border-b border-white/5 bg-[#0b0f1a]/80 p-4 md:border-b-0 md:border-r">
        <p className="panel-title mb-3">C code</p>
        <pre className="mono text-[12.5px] leading-[22px]">
          {LINES.map((line, lineIndex) => (
            <div
              key={lineIndex}
              className={`-mx-2 flex gap-3 rounded px-2 transition-colors duration-300 ${
                lineIndex === frame.line
                  ? "cv-current-line text-slate-50"
                  : "text-slate-400"
              }`}
            >
              <span className="w-4 shrink-0 text-right text-slate-600">{lineIndex + 1}</span>
              <span>{line}</span>
            </div>
          ))}
        </pre>
      </div>

      <div className="p-4">
        <p className="panel-title mb-3">Memory · main()</p>
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {frame.vars.map((variable) => (
              <motion.li
                key={variable.name}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  boxShadow: variable.changed
                    ? "0 0 0 1px rgba(245,196,81,0.45), 0 0 24px -8px rgba(245,196,81,0.8)"
                    : "0 0 0 0 rgba(0,0,0,0)",
                }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3 }}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <div className="flex items-center justify-between">
                  <span className="mono text-sm text-slate-100">{variable.name}</span>
                  <span className="mono text-[10px] text-slate-500">int</span>
                </div>
                <div className="flex items-end justify-between">
                  <motion.span
                    key={variable.value}
                    initial={{ y: -10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className={`mono text-xl font-semibold ${
                      variable.changed ? "text-[color:var(--color-warn)]" : "text-slate-50"
                    }`}
                  >
                    {variable.value}
                  </motion.span>
                  <span className="mono text-[10px] text-slate-500">{variable.address}</span>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>

        <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3">
          <p className="panel-title mb-1">Output</p>
          <p className="mono text-sm text-[color:var(--color-ok)]">
            {frame.output || <span className="text-slate-600">—</span>}
          </p>
        </div>

        <p className="mt-3 text-[12px] text-slate-400">
          <span className="text-[color:var(--color-exec)]">💡</span> {frame.note}
        </p>
      </div>
    </div>
  );
}
