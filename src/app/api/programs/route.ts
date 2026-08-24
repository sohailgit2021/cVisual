import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureSeed } from "@/db/seed";
import { programs } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await ensureSeed();
  const { searchParams } = new URL(request.url);
  const onlyExamples = searchParams.get("examples") === "true";

  const rows = onlyExamples
    ? await db
        .select()
        .from(programs)
        .where(eq(programs.isExample, true))
        .orderBy(programs.id)
    : await db.select().from(programs).orderBy(desc(programs.updatedAt)).limit(50);

  return NextResponse.json({ programs: rows });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    source?: string;
    concept?: string;
    description?: string;
  };

  if (!body.source || body.source.trim().length === 0) {
    return NextResponse.json({ error: "source is required" }, { status: 400 });
  }

  const [row] = await db
    .insert(programs)
    .values({
      title: body.title?.slice(0, 120) || "Untitled program",
      description: body.description?.slice(0, 400) ?? "",
      source: body.source.slice(0, 40_000),
      concept: body.concept ?? "variables",
      isExample: false,
    })
    .returning();

  return NextResponse.json({ program: row }, { status: 201 });
}
