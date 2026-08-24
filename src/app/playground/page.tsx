import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { programs } from "@/db/schema";
import { TopNavigation } from "@/components/layout/TopNavigation";
import { Workspace } from "@/components/workspace/Workspace";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ program?: string; src?: string; title?: string }>;
}

export default async function PlaygroundPage({ searchParams }: PageProps) {
  const params = await searchParams;
  let initialProgram: {
    id: number;
    title: string;
    source: string;
    concept: string;
    description: string;
  } | null = null;

  if (params.program) {
    const [row] = await db
      .select()
      .from(programs)
      .where(eq(programs.id, Number(params.program)))
      .limit(1);
    if (row) {
      initialProgram = {
        id: row.id,
        title: row.title,
        source: row.source,
        concept: row.concept,
        description: row.description,
      };
    }
  } else if (params.src) {
    try {
      const decoded = Buffer.from(params.src, "base64").toString("utf8").slice(0, 40_000);
      initialProgram = {
        id: -1,
        title: params.title?.slice(0, 80) ?? "Shared program",
        source: decoded,
        concept: "variables",
        description: "",
      };
    } catch {
      initialProgram = null;
    }
  }

  return (
    <div className="min-h-screen">
      <TopNavigation>
        <Link href="/challenges" className="btn text-[13px]">
          Predict challenge
        </Link>
      </TopNavigation>
      <main id="main" className="pt-3">
        <Workspace initialProgram={initialProgram} />
      </main>
    </div>
  );
}
