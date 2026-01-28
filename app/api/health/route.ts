import { NextResponse } from "next/server";
import { dbOperations } from "@/lib/db";
import { jobQueue, sseManager } from "@/lib/queue";
import { getPollingStatus } from "@/lib/ingest";

export async function GET() {
  const rateLimitState = dbOperations.getRateLimitState();
  const pollingStatus = getPollingStatus();
  const queueStats = jobQueue.getStats();

  return NextResponse.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    rateLimit: rateLimitState,
    polling: pollingStatus,
    queue: queueStats,
    sseConnections: sseManager.getConnectionCount(),
  });
}
