import { NextResponse } from "next/server";
import { createInitialState } from "@/lib/execution/reducer";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json({ state: createInitialState() });
}
