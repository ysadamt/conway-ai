import { sseManager } from "@/lib/queue";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // Add this connection to the SSE manager
      sseManager.addConnection(controller);

      // Send initial heartbeat
      controller.enqueue(encoder.encode(": heartbeat\n\n"));

      // Set up periodic heartbeat to keep connection alive
      const heartbeatInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          // Connection closed
          clearInterval(heartbeatInterval);
        }
      }, 30000); // Every 30 seconds

      // Clean up on close
      const cleanup = () => {
        clearInterval(heartbeatInterval);
        sseManager.removeConnection(controller);
      };

      // Handle controller errors
      controller.enqueue(
        encoder.encode('event: connected\ndata: {"status":"connected"}\n\n'),
      );
    },
    cancel() {
      sseManager.removeConnection(
        this as unknown as ReadableStreamDefaultController,
      );
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // Disable nginx buffering
    },
  });
}
