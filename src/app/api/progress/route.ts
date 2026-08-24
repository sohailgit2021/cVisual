import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureSeed } from "@/db/seed";
import { conceptProgress, executionRuns, programs } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeed();
  const concepts = await db
    .select()
    .from(conceptProgress)
    .orderBy(conceptProgress.orderIndex);
  const runs = await db
    .select()
    .from(executionRuns)
    .orderBy(desc(executionRuns.createdAt))
    .limit(12);
  const recent = await db
    .select()
    .from(programs)
    .orderBy(desc(programs.updatedAt))
    .limit(8);

  const overall =
    concepts.length === 0
      ? 0
      : Math.round(
          concepts.reduce((total, concept) => total + concept.mastery, 0) / concepts.length,
        );

  return NextResponse.json({ concepts, runs, recent, overall });
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    slug?: string;
    mastery?: number;
  };
  if (!body.slug) {
    return NextResponse.json({ error: "slug is required" }, { status: 400 });
  }
  const mastery = Math.max(0, Math.min(100, Math.round(body.mastery ?? 0)));

  const [row] = await db
    .update(conceptProgress)
    .set({ mastery, completed: mastery >= 100, updatedAt: new Date() })
    .where(eq(conceptProgress.slug, body.slug))
    .returning();

  return NextResponse.json({ concept: row ?? null });
}
