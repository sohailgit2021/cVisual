import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureSeed } from "@/db/seed";
import { challengeAttempts, challenges, conceptProgress } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeed();
  const rows = await db.select().from(challenges).orderBy(challenges.id);
  return NextResponse.json({ challenges: rows });
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => ({}))) as {
    challengeId?: number;
    selectedIndex?: number;
  };
  if (typeof body.challengeId !== "number" || typeof body.selectedIndex !== "number") {
    return NextResponse.json(
      { error: "challengeId and selectedIndex are required" },
      { status: 400 },
    );
  }

  const [challenge] = await db
    .select()
    .from(challenges)
    .where(eq(challenges.id, body.challengeId))
    .limit(1);
  if (!challenge) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const correct = challenge.correctIndex === body.selectedIndex;
  await db.insert(challengeAttempts).values({
    challengeId: challenge.id,
    selectedIndex: body.selectedIndex,
    correct,
  });

  if (correct) {
    await db
      .update(conceptProgress)
      .set({
        mastery: sql`LEAST(100, ${conceptProgress.mastery} + 15)`,
        updatedAt: new Date(),
      })
      .where(eq(conceptProgress.slug, challenge.concept));
  }

  return NextResponse.json({
    correct,
    correctIndex: challenge.correctIndex,
    explanation: challenge.explanation,
  });
}
