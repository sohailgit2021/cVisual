import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSeed } from "@/db/seed";
import { conceptProgress, executionRuns, programs } from "@/db/schema";
import { TopNavigation } from "@/components/layout/TopNavigation";
import { Panel } from "@/components/ui/Panel";

export const dynamic = "force-dynamic";

function statusTone(status: string): string {
  if (status === "COMPLETED") return "text-[color:var(--color-ok)]";
  if (status === "COMPILE_ERROR" || status === "RUNTIME_ERROR")
    return "text-[color:var(--color-danger)]";
  return "text-[color:var(--color-warn)]";
}

export default async function DashboardPage() {
  await ensureSeed();

  const [concepts, runs, examples, saved] = await Promise.all([
    db.select().from(conceptProgress).orderBy(conceptProgress.orderIndex),
    db.select().from(executionRuns).orderBy(desc(executionRuns.createdAt)).limit(8),
    db.select().from(programs).where(eq(programs.isExample, true)).orderBy(programs.id),
    db
      .select()
      .from(programs)
      .where(eq(programs.isExample, false))
      .orderBy(desc(programs.updatedAt))
      .limit(6),
  ]);

  const overall =
    concepts.length === 0
      ? 0
      : Math.round(
          concepts.reduce((total, concept) => total + concept.mastery, 0) / concepts.length,
        );

  return (
    <div className="min-h-screen">
      <TopNavigation>
        <Link href="/playground" className="btn-primary text-[13px]">
          New program
        </Link>
      </TopNavigation>

      <main id="main" className="mx-auto w-full max-w-[1200px] px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">Welcome back</h1>
        <p className="mt-1 text-[13px] text-slate-400">
          Your C journey, execution history and everything you have visualised so far.
        </p>

        <section className="panel mt-6 p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="panel-title">Your C journey</h2>
            <span className="mono text-sm text-slate-200">{overall}%</span>
          </div>
          <div
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/8"
            role="progressbar"
            aria-valuenow={overall}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[color:var(--color-exec)] to-[color:var(--color-scope)] transition-[width] duration-500"
              style={{ width: `${Math.max(overall, 2)}%` }}
            />
          </div>

          <ul className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {concepts.map((concept) => (
              <li
                key={concept.slug}
                className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2"
              >
                <span className="flex items-center gap-2 text-[13px] text-slate-200">
                  <span
                    className={
                      concept.mastery > 0
                        ? "text-[color:var(--color-ok)]"
                        : "text-slate-600"
                    }
                  >
                    {concept.mastery >= 100 ? "✓" : concept.mastery > 0 ? "◐" : "○"}
                  </span>
                  {concept.label}
                </span>
                <span className="mono text-[11px] text-slate-500">{concept.mastery}%</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Panel title="Guided examples" className="min-h-[220px]">
            <ul className="grid gap-2 sm:grid-cols-2">
              {examples.map((example) => (
                <li key={example.id}>
                  <Link
                    href={`/playground?program=${example.id}`}
                    className="block h-full rounded-xl border border-white/8 bg-white/[0.02] p-3 transition-colors hover:border-[color:var(--color-exec)]/40 hover:bg-[color:var(--color-exec)]/[0.06]"
                  >
                    <p className="text-[13px] font-medium text-slate-100">{example.title}</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
                      {example.description}
                    </p>
                    <span className="chip mt-2">{example.concept}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel title="Recently saved" className="min-h-[120px]">
              {saved.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nothing saved yet — press Save in the workspace to keep a program here.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {saved.map((program) => (
                    <li key={program.id}>
                      <Link
                        href={`/playground?program=${program.id}`}
                        className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[13px] text-slate-300 hover:bg-white/5"
                      >
                        <span className="truncate">{program.title}</span>
                        <span className="mono text-[10px] text-slate-500">
                          {new Date(program.updatedAt).toLocaleDateString()}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Execution history" className="min-h-[180px]">
              {runs.length === 0 ? (
                <p className="text-xs text-slate-500">No runs recorded yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {runs.map((run) => (
                    <li
                      key={run.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/6 bg-white/[0.02] px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate text-[12.5px] text-slate-300">
                        {run.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="mono text-[10px] text-slate-500">
                          {run.eventCount} events
                        </span>
                        <span className={`mono text-[10px] ${statusTone(run.status)}`}>
                          {run.status.toLowerCase()}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </main>
    </div>
  );
}
