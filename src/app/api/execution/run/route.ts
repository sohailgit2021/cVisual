import { NextResponse } from "next/server";
import { db } from "@/db";
import { executionRuns } from "@/db/schema";
import { runProgram } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RunRequest {
  source?: string;
  title?: string;
  programId?: number | null;
  inputs?: string;
  persist?: boolean;
}

export async function POST(request: Request) {
  let body: RunRequest;
  try {
    body = (await request.json()) as RunRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const source = typeof body.source === "string" ? body.source : "";
  const started = Date.now();
  const inputs = typeof body.inputs === "string" ? body.inputs : "";
  const result = runProgram(source, inputs);

  const errorEvent = result.events.find((event) => event.type === "ERROR");
  const status = errorEvent
    ? (errorEvent.payload as { error: { kind: string } }).error.kind
    : "COMPLETED";
  const outputPreview = result.events
    .filter((event) => event.type === "OUTPUT_WRITTEN")
    .map((event) => (event.payload as { text: string }).text)
    .join("")
    .slice(0, 500);

  if (body.persist !== false) {
    try {
      await db.insert(executionRuns).values({
        programId: body.programId ?? null,
        title: body.title?.slice(0, 120) || "Untitled program",
        status,
        eventCount: result.events.length,
        durationMs: Math.max(result.durationMs, Date.now() - started),
        outputPreview,
        errorMessage: errorEvent
          ? (errorEvent.payload as { error: { message: string } }).error.message
          : null,
      });
    } catch (error) {
      console.error("[cvisual] failed to record run", error);
    }
  }

  return NextResponse.json(result);
}
