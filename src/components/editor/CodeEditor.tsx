"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Editor, loader, type Monaco } from "@monaco-editor/react";
import type { editor } from "monaco-editor";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  currentLine: number | null;
  errorLine: number | null;
  readOnly?: boolean;
}

const THEME_NAME = "cvisual-dark";

function defineTheme(monaco: Monaco) {
  monaco.editor.defineTheme(THEME_NAME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "5c6579", fontStyle: "italic" },
      { token: "keyword", foreground: "a982ff" },
      { token: "number", foreground: "f5c451" },
      { token: "string", foreground: "35d399" },
      { token: "identifier", foreground: "e6ebf5" },
      { token: "type", foreground: "4c8dff" },
    ],
    colors: {
      "editor.background": "#0b0f1a",
      "editor.lineHighlightBackground": "#121a29",
      "editorLineNumber.foreground": "#3b465e",
      "editorLineNumber.activeForeground": "#8ea6d6",
      "editorCursor.foreground": "#4c8dff",
      "editor.selectionBackground": "#1e3357",
      "editorIndentGuide.background1": "#151c2b",
    },
  });
}

/** Lightweight offline fallback used when the Monaco bundle cannot be fetched. */
function FallbackEditor({ value, onChange, currentLine, errorLine, readOnly }: CodeEditorProps) {
  const lines = useMemo(() => value.split("\n"), [value]);
  return (
    <div className="relative flex h-full min-h-0 overflow-auto bg-[#0b0f1a] mono text-[13px] leading-[21px]">
      <div
        aria-hidden
        className="sticky left-0 select-none border-r border-white/5 px-3 py-3 text-right text-slate-600"
      >
        {lines.map((_, index) => (
          <div
            key={index}
            className={
              index + 1 === currentLine
                ? "text-[color:var(--color-exec)]"
                : index + 1 === errorLine
                  ? "text-[color:var(--color-danger)]"
                  : ""
            }
          >
            {index + 1}
          </div>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        {currentLine ? (
          <div
            aria-hidden
            className="cv-current-line pointer-events-none absolute inset-x-0 h-[21px]"
            style={{ top: (currentLine - 1) * 21 + 12 }}
          />
        ) : null}
        <textarea
          aria-label="C source code"
          spellCheck={false}
          readOnly={readOnly}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="relative h-full min-h-full w-full resize-none bg-transparent px-3 py-3 leading-[21px] text-slate-100 outline-none"
          style={{ minHeight: `${lines.length * 21 + 24}px` }}
        />
      </div>
    </div>
  );
}

export function CodeEditor(props: CodeEditorProps) {
  const { value, onChange, currentLine, errorLine, readOnly } = props;
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const decorationsRef = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const timeout = setTimeout(() => {
      if (!cancelled) setStatus((current) => (current === "loading" ? "failed" : current));
    }, 6000);

    loader
      .init()
      .then(() => {
        if (!cancelled) setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const instance = editorRef.current;
    const monaco = monacoRef.current;
    if (!instance || !monaco) return;

    const decorations: editor.IModelDeltaDecoration[] = [];
    if (currentLine) {
      decorations.push({
        range: new monaco.Range(currentLine, 1, currentLine, 1),
        options: {
          isWholeLine: true,
          className: "cv-current-line",
          glyphMarginClassName: "cv-glyph",
        },
      });
    }
    if (errorLine) {
      decorations.push({
        range: new monaco.Range(errorLine, 1, errorLine, 1),
        options: { isWholeLine: true, className: "cv-error-line" },
      });
    }
    decorationsRef.current = instance.deltaDecorations(decorationsRef.current, decorations);

    if (currentLine) instance.revealLineInCenterIfOutsideViewport(currentLine);
  }, [currentLine, errorLine, status]);

  if (status !== "ready") {
    if (status === "loading") {
      return (
        <div className="flex h-full items-center justify-center bg-[#0b0f1a] text-xs text-slate-500">
          Loading editor…
        </div>
      );
    }
    return <FallbackEditor {...props} />;
  }

  return (
    <Editor
      height="100%"
      defaultLanguage="c"
      language="c"
      theme={THEME_NAME}
      value={value}
      onChange={(next) => onChange(next ?? "")}
      beforeMount={(monaco) => defineTheme(monaco)}
      onMount={(instance, monaco) => {
        editorRef.current = instance;
        monacoRef.current = monaco;
        monaco.editor.setTheme(THEME_NAME);
        instance.updateOptions({ readOnly });
      }}
      options={{
        fontSize: 13,
        lineHeight: 21,
        fontFamily:
          'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
        minimap: { enabled: false },
        glyphMargin: true,
        scrollBeyondLastLine: false,
        smoothScrolling: true,
        renderLineHighlight: "all",
        padding: { top: 12, bottom: 12 },
        tabSize: 4,
        automaticLayout: true,
        readOnly,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      }}
    />
  );
}
