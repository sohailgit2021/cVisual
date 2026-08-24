import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { programs } from "@/db/schema";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const [row] = await db
    .select()
    .from(programs)
    .where(eq(programs.id, Number(id)))
    .limit(1);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ program: row });
}

export async function PUT(request: Request, context: Context) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    source?: string;
    bookmarked?: boolean;
  };

  const [row] = await db
    .update(programs)
    .set({
      ...(body.title !== undefined ? { title: body.title.slice(0, 120) } : {}),
      ...(body.source !== undefined ? { source: body.source.slice(0, 40_000) } : {}),
      ...(body.bookmarked !== undefined ? { bookmarked: body.bookmarked } : {}),
      updatedAt: new Date(),
    })
    .where(eq(programs.id, Number(id)))
    .returning();

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ program: row });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  await db.delete(programs).where(eq(programs.id, Number(id)));
  return NextResponse.json({ ok: true });
}
