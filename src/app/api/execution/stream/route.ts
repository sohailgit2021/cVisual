import { runProgram } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events transport for the same execution result.
 * The event stream is the contract; the client reducer does not care whether
 * events arrived in one batch (run) or progressively (stream).
 */
export async function POST(request: Request) {
  const { source, inputs } = (await request.json().catch(() => ({ source: "" }))) as {
    source?: string;
    inputs?: string;
  };
  const result = runProgram(source ?? "", typeof inputs === "string" ? inputs : "");
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      send("meta", {
        diagnostics: result.diagnostics,
        truncated: result.truncated,
        limits: result.limits,
        total: result.events.length,
      });

      const batchSize = 64;
      for (let index = 0; index < result.events.length; index += batchSize) {
        send("events", result.events.slice(index, index + batchSize));
      }

      send("done", { durationMs: result.durationMs });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
