"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";

interface Challenge {
  id: number;
  title: string;
  concept: string;
  source: string;
  question: string;
  options: string[];
}

interface AttemptResult {
  correct: boolean;
  correctIndex: number;
  explanation: string;
}

function toBase64(source: string): string {
  if (typeof window === "undefined") return "";
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary);
}

export function PredictChallenges() {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [results, setResults] = useState<Record<number, AttemptResult>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/challenges")
      .then((response) => response.json())
      .then((data: { challenges?: Challenge[] }) => setChallenges(data.challenges ?? []))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const submit = async (challengeId: number, selectedIndex: number) => {
    setAnswers((current) => ({ ...current, [challengeId]: selectedIndex }));
    const response = await fetch("/api/challenges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId, selectedIndex }),
    });
    if (!response.ok) return;
    const result = (await response.json()) as AttemptResult;
    setResults((current) => ({ ...current, [challengeId]: result }));
  };

  if (loading) {
    return <p className="mt-6 text-xs text-slate-500">Loading challenges…</p>;
  }

  return (
    <ul className="mt-6 space-y-4">
      {challenges.map((challenge) => {
        const answer = answers[challenge.id];
        const result = results[challenge.id];
        return (
          <li key={challenge.id} className="panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-slate-100">{challenge.title}</h2>
              <span className="chip">{challenge.concept}</span>
            </div>

            <pre className="mt-3 overflow-x-auto rounded-xl border border-white/8 bg-[#0b0f1a] p-3 mono text-[12.5px] leading-[21px] text-slate-300">
              {challenge.source.trim()}
            </pre>

            <p className="mt-3 text-[13.5px] text-slate-200">{challenge.question}</p>

            <div className="mt-3 flex flex-wrap gap-2">
              {challenge.options.map((option, index) => {
                const chosen = answer === index;
                const isCorrect = result && result.correctIndex === index;
                const isWrongChoice = result && chosen && !result.correct;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => submit(challenge.id, index)}
                    disabled={Boolean(result)}
                    className={`rounded-xl border px-3.5 py-2 mono text-[13px] transition-colors ${
                      isCorrect
                        ? "border-[color:var(--color-ok)]/60 bg-[color:var(--color-ok)]/15 text-[color:var(--color-ok)]"
                        : isWrongChoice
                          ? "border-[color:var(--color-danger)]/60 bg-[color:var(--color-danger)]/15 text-[color:var(--color-danger)]"
                          : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] disabled:opacity-60"
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>

            <AnimatePresence>
              {result ? (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                >
                  <p
                    className={`text-[13px] font-semibold ${
                      result.correct
                        ? "text-[color:var(--color-ok)]"
                        : "text-[color:var(--color-warn)]"
                    }`}
                  >
                    {result.correct ? "Correct!" : "Not quite."}
                  </p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-slate-300">
                    {result.explanation}
                  </p>
                  <Link
                    href={`/playground?src=${encodeURIComponent(
                      toBase64(challenge.source),
                    )}&title=${encodeURIComponent(challenge.title)}`}
                    className="btn-primary mt-3 text-[12.5px]"
                  >
                    Run it visually
                  </Link>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}
