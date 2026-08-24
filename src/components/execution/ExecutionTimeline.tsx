"use client";

import { useMemo } from "react";
import type { ExecutionEvent } from "@/lib/contracts/events";

interface TimelineProps {
  events: ExecutionEvent[];
  cursor: number;
  isPlaying: boolean;
  speedMs: number;
  onSeek: (cursor: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
  onSpeedChange: (speedMs: number) => void;
}

const MARKER_TONES: Partial<Record<ExecutionEvent["type"], string>> = {
  FUNCTION_ENTER: "var(--color-scope)",
  FUNCTION_EXIT: "var(--color-scope)",
  MEMORY_ALLOCATED: "var(--color-memory)",
  MEMORY_FREED: "var(--color-memory)",
  OUTPUT_WRITTEN: "var(--color-ok)",
  ERROR: "var(--color-danger)",
};

export function ExecutionTimeline({
  events,
  cursor,
  isPlaying,
  speedMs,
  onSeek,
  onPrevious,
  onNext,
  onTogglePlay,
  onSpeedChange,
}: TimelineProps) {
  const total = events.length;

  // Virtualised markers: never render more than 120 ticks regardless of run size.
  const markers = useMemo(() => {
    if (total === 0) return [];
    const stride = Math.max(1, Math.ceil(total / 120));
    const result: { position: number; color: string }[] = [];
    events.forEach((event, index) => {
      const color = MARKER_TONES[event.type];
      if (!color) return;
      if (index % stride !== 0 && event.type !== "ERROR") return;
      result.push({ position: ((index + 1) / total) * 100, color });
    });
    return result;
  }, [events, total]);

  const currentEvent = cursor > 0 ? events[cursor - 1] : null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="btn px-2.5 py-1.5"
            onClick={onPrevious}
            disabled={cursor === 0}
            aria-label="Previous event"
          >
            ◀
          </button>
          <button
            type="button"
            className="btn-primary px-3 py-1.5"
            onClick={onTogglePlay}
            disabled={total === 0}
            aria-label={isPlaying ? "Pause replay" : "Play replay"}
          >
            {isPlaying ? "❚❚" : "▶"}
          </button>
          <button
            type="button"
            className="btn px-2.5 py-1.5"
            onClick={onNext}
            disabled={total === 0 || cursor >= total}
            aria-label="Next event"
          >
            ▶
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-[10px] uppercase tracking-wide text-slate-500" htmlFor="speed">
            speed
          </label>
          <input
            id="speed"
            type="range"
            min={60}
            max={900}
            step={60}
            value={1000 - speedMs}
            onChange={(event) => onSpeedChange(1000 - Number(event.target.value))}
            className="h-1 w-24 cursor-pointer appearance-none rounded-full bg-white/15 accent-[color:var(--color-exec)]"
          />
          <span className="mono text-[11px] text-slate-400">
            {cursor} / {total}
          </span>
        </div>
      </div>

      <div className="relative mt-3">
        <input
          type="range"
          min={0}
          max={Math.max(total, 1)}
          value={cursor}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label="Execution timeline position"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/12 accent-[color:var(--color-exec)]"
        />
        <div className="pointer-events-none absolute inset-x-0 top-[-6px] h-2">
          {markers.map((marker, index) => (
            <span
              key={index}
              className="absolute top-0 h-2 w-[2px] rounded-full opacity-70"
              style={{ left: `${marker.position}%`, background: marker.color }}
            />
          ))}
        </div>
      </div>

      <p className="mt-2 truncate mono text-[11px] text-slate-500">
        {currentEvent
          ? `${currentEvent.sequence}. ${currentEvent.type}${
              currentEvent.sourceLine ? ` · line ${currentEvent.sourceLine}` : ""
            }`
          : "Position 0 — before the program starts"}
      </p>
    </div>
  );
}
