import { NextRequest, NextResponse } from "next/server";
import {
  ingestEvents,
  startPolling,
  stopPolling,
  getPollingStatus,
  generateSyntheticIncidents,
} from "@/lib/ingest";
import { jobQueue } from "@/lib/queue";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const action = body.action || "ingest";

    switch (action) {
      case "ingest": {
        const result = await ingestEvents();
        return NextResponse.json({
          success: true,
          ...result,
        });
      }

      case "start": {
        const interval = body.interval || 15000;
        startPolling(interval);
        return NextResponse.json({
          success: true,
          message: "Polling started",
          interval,
        });
      }

      case "stop": {
        stopPolling();
        return NextResponse.json({
          success: true,
          message: "Polling stopped",
        });
      }

      case "status": {
        const status = getPollingStatus();
        const queueStats = jobQueue.getStats();
        return NextResponse.json({
          success: true,
          polling: status,
          queue: queueStats,
        });
      }

      case "synthetic": {
        const count = body.count || 5;
        generateSyntheticIncidents(count);
        return NextResponse.json({
          success: true,
          message: `Generated ${count} synthetic incidents`,
        });
      }

      default:
        return NextResponse.json(
          { success: false, error: "Unknown action" },
          { status: 400 },
        );
    }
  } catch (error) {
    console.error("Error in ingest endpoint:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  const status = getPollingStatus();
  const queueStats = jobQueue.getStats();

  return NextResponse.json({
    success: true,
    polling: status,
    queue: queueStats,
  });
}
