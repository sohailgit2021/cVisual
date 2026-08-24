import { NextResponse } from "next/server";
import { runSelfTests } from "@/lib/execution/self-test";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const report = runSelfTests();
  return NextResponse.json(report, { status: report.failed === 0 ? 200 : 500 });
}
