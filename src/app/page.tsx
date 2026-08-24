import Link from "next/link";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { TopNavigation } from "@/components/layout/TopNavigation";

const FEATURES = [
  {
    title: "Time Machine",
    body: "Rewind and replay any execution. Every position on the timeline rebuilds the exact stack, heap, pointers and output of that moment.",
    accent: "var(--color-exec)",
    glyph: "⏱",
  },
  {
    title: "Memory Lens",
    body: "Select a variable and trace it end to end: value → address → what points at it → what it points to.",
    accent: "var(--color-scope)",
    glyph: "🔍",
  },
  {
    title: "Pointer graph",
    body: "Pointers are drawn as real connections between memory cells, including dangling pointers after free().",
    accent: "var(--color-memory)",
    glyph: "↗",
  },
  {
    title: "Predict before run",
    body: "Commit to an answer first, then watch the program prove you right — or show you exactly where your model broke.",
    accent: "var(--color-ok)",
    glyph: "🎯",
  },
];

const PIPELINE = [
  "Write code",
  "Run / Step",
  "Execution engine",
  "Execution events",
  "Memory visualizer",
  "You understand",
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <TopNavigation>
        <Link href="/playground" className="btn-primary text-[13px]">
          Start Coding
        </Link>
      </TopNavigation>

      <main id="main" className="mx-auto w-full max-w-[1200px] px-4 pb-20">
        <section className="grid items-center gap-10 py-14 lg:grid-cols-[1fr_1.05fr] lg:py-20">
          <div>
            <span className="chip border-[color:var(--color-exec)]/40 text-[color:var(--color-exec)]">
              Not another online compiler
            </span>
            <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-slate-50 sm:text-5xl lg:text-6xl">
              See Your C Code
              <br />
              <span className="bg-gradient-to-r from-[color:var(--color-exec)] via-[color:var(--color-scope)] to-[color:var(--color-memory)] bg-clip-text text-transparent">
                Come Alive.
              </span>
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-400">
              Write C. Run it. Watch the memory change. CVisual turns every line into
              execution events and rebuilds the stack, heap and pointer graph in front of you.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/playground" className="btn-primary px-5 py-2.5">
                Start Coding
              </Link>
              <Link href="/dashboard" className="btn px-5 py-2.5">
                Explore Examples
              </Link>
            </div>

            <ul className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] text-slate-500">
              {PIPELINE.map((step, index) => (
                <li key={step} className="flex items-center gap-2">
                  <span className="chip">{step}</span>
                  {index < PIPELINE.length - 1 ? <span aria-hidden>→</span> : null}
                </li>
              ))}
            </ul>
          </div>

          <HeroDemo />
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <article
              key={feature.title}
              className="panel p-5 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <span
                className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl text-lg"
                style={{
                  background: `color-mix(in srgb, ${feature.accent} 16%, transparent)`,
                  border: `1px solid color-mix(in srgb, ${feature.accent} 40%, transparent)`,
                }}
              >
                {feature.glyph}
              </span>
              <h2 className="text-[15px] font-semibold text-slate-100">{feature.title}</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{feature.body}</p>
            </article>
          ))}
        </section>

        <section className="panel mt-6 flex flex-col items-center gap-3 px-6 py-10 text-center">
          <h2 className="text-2xl font-semibold text-slate-100">
            &ldquo;Oh! So <span className="text-[color:var(--color-exec)]">that</span> is what C is
            actually doing.&rdquo;
          </h2>
          <p className="max-w-xl text-[13.5px] text-slate-400">
            Variables, conditions, loops, functions, arrays, pointers and dynamic memory —
            each one visualised with the same synchronized execution state.
          </p>
          <Link href="/playground" className="btn-primary mt-2 px-5 py-2.5">
            Open the workspace
          </Link>
        </section>
      </main>

      <footer className="border-t border-white/5 py-6 text-center text-[11px] text-slate-600">
        CVisual · execution events → execution state → memory visualization
      </footer>
    </div>
  );
}
