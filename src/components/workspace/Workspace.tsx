"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CodeEditor } from "@/components/editor/CodeEditor";
import { CodeProblems } from "@/components/editor/CodeProblems";
import { EditorToolbar } from "@/components/editor/EditorToolbar";
import { ExecutionFlow, LoopPanel } from "@/components/execution/ExecutionFlow";
import { ExecutionTimeline } from "@/components/execution/ExecutionTimeline";
import { ExplanationPanel } from "@/components/execution/ExplanationPanel";
import { MemoryPanel } from "@/components/memory/MemoryPanel";
import { PointerGraph } from "@/components/memory/PointerGraph";
import { InputPanel } from "@/components/input/InputPanel";
import { OutputPanel } from "@/components/output/OutputPanel";
import { Panel } from "@/components/ui/Panel";
import { useCurrentEvent, useCurrentState, useExecutionStore } from "@/store/execution-store";

interface ProgramSummary {
  id: number;
  title: string;
  source: string;
  concept: string;
  description: string;
}

type WorkspaceTab = "memory" | "flow" | "explanation" | "output" | "input";

function formatCode(source: string): string {
  const lines = source.replace(/\t/g, "    ").split("\n");
  let depth = 0;
  return lines
    .map((raw) => {
      const line = raw.trim();
      if (line.startsWith("}")) depth = Math.max(0, depth - 1);
      const indented = line.length === 0 ? "" : `${"    ".repeat(depth)}${line}`;
      const opens = (line.match(/{/g) ?? []).length;
      const closes = (line.match(/}/g) ?? []).length;
      depth += opens - closes;
      if (depth < 0) depth = 0;
      return indented;
    })
    .join("\n");
}

export function Workspace({ initialProgram }: { initialProgram?: ProgramSummary | null }) {
  const store = useExecutionStore();
  const state = useCurrentState();
  const currentEvent = useCurrentEvent();
  const [examples, setExamples] = useState<ProgramSummary[]>([]);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("memory");
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const {
    source,
    userInputs,
    title,
    events,
    cursor,
    isPlaying,
    speedMs,
    machineStatus,
    diagnostics,
    explanationsEnabled,
    selectedVariableId,
    dirty,
    truncated,
  } = store;

  useEffect(() => {
    if (initialProgram) {
      store.loadProgram({
        id: initialProgram.id,
        title: initialProgram.title,
        source: initialProgram.source,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProgram?.id]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/programs?examples=true")
      .then((response) => response.json())
      .then((data: { programs?: ProgramSummary[] }) => {
        if (!cancelled) setExamples(data.programs ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Replay loop — a single interval drives Play; Step reuses the same transition.
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const current = useExecutionStore.getState();
      if (current.cursor >= current.timeline.length - 1) {
        current.pause();
        return;
      }
      current.stepForward();
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMs]);

  const handleRun = useCallback(() => {
    void useExecutionStore.getState().compileAndRun(true);
    setWorkspaceTab("memory");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.source]);

  const handleStep = useCallback(async () => {
    const current = useExecutionStore.getState();
    if (current.events.length === 0 || current.dirty) {
      await current.compileAndRun(false);
      useExecutionStore.getState().stepForward();
      return;
    }
    current.stepForward();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        handleRun();
        return;
      }
      if (event.key === "F10") {
        event.preventDefault();
        store.stepOver();
        return;
      }
      if (event.key === "F11") {
        event.preventDefault();
        if (event.shiftKey) store.stepOut();
        else void handleStep();
        return;
      }
      if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        void handleStep();
      }
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        store.stepBackward();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRun, handleStep, store]);

  const handleSave = useCallback(async () => {
    const current = useExecutionStore.getState();
    const response = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: current.title, source: current.source }),
    });
    if (response.ok) {
      setSavedMessage("Saved to your library");
      window.setTimeout(() => setSavedMessage(null), 2500);
    }
  }, []);

  const atEnd = cursor >= store.timeline.length - 1;
  const errorLine = useMemo(
    () => diagnostics[0]?.line ?? state.error?.line ?? null,
    [diagnostics, state.error],
  );
  const currentSequence = currentEvent?.sequence ?? -1;
  const resumeInput = () => {
    const resumeLine = state.error?.line ?? state.currentLine ?? undefined;
    void useExecutionStore.getState().compileAndRun(true, resumeLine);
  };

  const codePanel = (
    <Panel
      title="C code"
      subtitle={title}
      className="min-h-[320px] flex-1"
      bodyClassName="p-0"
      actions={
        <select
          aria-label="Load example program"
          className="max-w-[190px] rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-exec)]"
          value=""
          onChange={(event) => {
            const example = examples.find(
              (item) => item.id === Number(event.target.value),
            );
            if (example) {
              store.loadProgram({
                id: example.id,
                title: example.title,
                source: example.source,
              });
            }
          }}
        >
          <option value="">Examples…</option>
          {examples.map((example) => (
            <option key={example.id} value={example.id}>
              {example.title}
            </option>
          ))}
        </select>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="min-h-0 flex-1">
          <CodeEditor
            value={source}
            onChange={store.setSource}
            currentLine={state.currentLine}
            errorLine={errorLine}
          />
        </div>
        <CodeProblems
          diagnostics={diagnostics}
          runtimeError={
            state.error && state.error.kind !== "COMPILE_ERROR"
              ? {
                  message: state.error.message,
                  line: state.error.line,
                  hint: state.error.hint,
                }
              : null
          }
        />
        {state.error?.message === "Input required" ? (
          <div className="border-t border-[color:var(--color-exec)]/30 bg-[color:var(--color-exec)]/[0.08] px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[color:var(--color-exec)]">Program input required</span>
              <span className="mono text-[10px] text-slate-500">execution paused</span>
            </div>
            <div className="flex gap-2">
              <input
                aria-label="Enter program input"
                value={userInputs}
                onChange={(event) => store.setUserInputs(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") resumeInput();
                }}
                placeholder="Enter value(s), separated by spaces"
                autoFocus
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 font-mono text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-[color:var(--color-exec)]/60"
              />
              <button
                type="button"
                onClick={resumeInput}
                className="rounded-lg bg-[color:var(--color-exec)] px-3 py-2 text-xs font-semibold text-white"
              >
                Continue
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );

  const outputPanel = (
    <Panel
      title="Output"
      className="h-full min-h-0"
      actions={
        truncated ? (
          <span className="chip border-[color:var(--color-warn)]/40 text-[color:var(--color-warn)]">
            history truncated
          </span>
        ) : null
      }
    >
      <OutputPanel state={state} />
    </Panel>
  );

  const inputPanel = (
    <Panel title="Program input" subtitle="Pre-provided stdin" className="h-full min-h-0">
      <InputPanel value={userInputs} state={state} onChange={store.setUserInputs} />
    </Panel>
  );

  const memoryPanel = (
    <Panel
      title="Memory"
      subtitle={state.currentLine ? `line ${state.currentLine}` : undefined}
      className="h-full min-h-0"
      actions={
        <span className="chip">
          {state.callStack.length} frame{state.callStack.length === 1 ? "" : "s"} ·{" "}
          {state.heap.filter((block) => block.state === "allocated").length} heap
        </span>
      }
    >
      <MemoryPanel
        state={state}
        currentSequence={currentSequence}
        selectedVariableId={selectedVariableId}
        onSelect={store.selectVariable}
      />
    </Panel>
  );

  const pointerPanel = (
    <Panel title="Pointers" className="max-h-64 shrink-0">
      <PointerGraph state={state} />
    </Panel>
  );

  const flowPanel = (
    <Panel title="Execution flow" className="h-full min-h-0">
      <ExecutionFlow state={state} />
      <LoopPanel state={state} />
    </Panel>
  );

  const explanationPanel = (
    <Panel title="Explanation" className="h-full min-h-0">
      <ExplanationPanel
        event={currentEvent}
        state={state}
        enabled={explanationsEnabled}
        onToggle={store.toggleExplanations}
      />
    </Panel>
  );

  const timelinePanel = (
    <Panel title="Time machine" className="shrink-0">
      <ExecutionTimeline
        events={events}
        cursor={cursor}
        isPlaying={isPlaying}
        speedMs={speedMs}
        onSeek={store.seek}
        onPrevious={store.stepBackward}
        onNext={() => void handleStep()}
        onTogglePlay={() => (isPlaying ? store.pause() : store.play())}
        onSpeedChange={store.setSpeed}
      />
    </Panel>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-3 px-3 pb-3">
      <div className="panel flex flex-wrap items-center gap-3 px-3 py-2.5">
        <input
          aria-label="Program title"
          value={title}
          onChange={(event) => store.setTitle(event.target.value)}
          className="w-44 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[13px] text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-exec)]"
        />
        <div className="min-w-0 flex-1">
          <EditorToolbar
            status={machineStatus}
            hasEvents={events.length > 0}
            isPlaying={isPlaying}
            atEnd={atEnd}
            dirty={dirty}
            onRun={handleRun}
            onStepInto={() => void handleStep()}
            onStepOver={store.stepOver}
            onStepOut={store.stepOut}
            onStepBack={store.stepBackward}
            onPauseContinue={() => (isPlaying ? store.pause() : store.play())}
            onReset={store.reset}
            onSave={() => void handleSave()}
            onFormat={() => store.setSource(formatCode(source))}
          />
        </div>
        {savedMessage ? (
          <span className="chip border-[color:var(--color-ok)]/40 text-[color:var(--color-ok)]">
            {savedMessage}
          </span>
        ) : null}
      </div>

      <div className="grid min-h-0 gap-3 lg:h-[calc(100vh-9.5rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
        <div className="flex min-h-0">{codePanel}</div>

        <div
          className="grid min-h-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-3"
        >
          {timelinePanel}
          <div className="panel flex gap-1 overflow-x-auto p-1" role="tablist" aria-label="Workspace sections">
            {(["memory", "flow", "explanation", "output"] as WorkspaceTab[]).map((tab) => (
              <button
                key={tab}
                role="tab"
                aria-selected={workspaceTab === tab}
                onClick={() => setWorkspaceTab(tab)}
                className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-[12px] capitalize transition-colors ${
                  workspaceTab === tab
                    ? "bg-[color:var(--color-exec)]/20 text-[color:var(--color-exec)]"
                    : "text-slate-400 hover:bg-white/5"
                }`}
              >
                {tab === "flow" ? "Execution Flow" : tab}
              </button>
            ))}
          </div>
          <div className="min-h-0">
            {workspaceTab === "memory" ? (
              <div className="grid h-full min-h-0 gap-3 overflow-auto md:grid-cols-2">
                <div className="min-w-0">{memoryPanel}</div>
                <div className="min-w-0">{pointerPanel}</div>
              </div>
            ) : null}
            {workspaceTab === "flow" ? flowPanel : null}
            {workspaceTab === "explanation" ? explanationPanel : null}
            {workspaceTab === "output" ? outputPanel : null}
            {workspaceTab === "input" ? inputPanel : null}
          </div>
        </div>
      </div>
    </div>
  );
}
