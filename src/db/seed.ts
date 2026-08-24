import { sql } from "drizzle-orm";
import { db } from "@/db";
import { challenges, conceptProgress, programs } from "@/db/schema";
import { CHALLENGES, CONCEPTS, EXAMPLE_PROGRAMS } from "@/lib/examples";

let seeded = false;

/** Idempotent bootstrap so a fresh database is immediately useful. */
export async function ensureSeed(): Promise<void> {
  if (seeded) return;
  try {
    const [{ count: programCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(programs);

    if (programCount === 0) {
      await db.insert(programs).values(
        EXAMPLE_PROGRAMS.map((example) => ({
          title: example.title,
          description: example.description,
          source: example.source,
          concept: example.concept,
          difficulty: example.difficulty,
          isExample: true,
        })),
      );
    }

    const [{ count: conceptCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conceptProgress);

    if (conceptCount === 0) {
      await db.insert(conceptProgress).values(
        CONCEPTS.map((concept, index) => ({
          slug: concept.slug,
          label: concept.label,
          orderIndex: index,
          mastery: 0,
          completed: false,
        })),
      );
    }

    const [{ count: challengeCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(challenges);

    if (challengeCount === 0) {
      await db.insert(challenges).values(CHALLENGES);
    }

    seeded = true;
  } catch (error) {
    console.error("[cvisual] seed skipped:", error);
  }
}
