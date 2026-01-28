import { NextRequest, NextResponse } from "next/server";
import { dbOperations } from "@/lib/db";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const since = searchParams.get("since");
    const limit = parseInt(searchParams.get("limit") || "50", 10);

    let incidents;

    if (since) {
      // Parse the timestamp - support both ISO strings and Unix timestamps
      let sinceDate: string;

      if (/^\d+$/.test(since)) {
        // Unix timestamp (seconds or milliseconds)
        const timestamp = parseInt(since, 10);
        sinceDate = new Date(
          timestamp > 1e12 ? timestamp : timestamp * 1000,
        ).toISOString();
      } else {
        // ISO string
        sinceDate = new Date(since).toISOString();
      }

      incidents = dbOperations.getIncidentsSince(sinceDate);
    } else {
      incidents = dbOperations.getRecentIncidents(Math.min(limit, 100));
    }

    // Transform incidents for API response
    const transformedIncidents = incidents.map((incident) => ({
      id: incident.id,
      eventId: incident.event_id,
      eventType: incident.event_type,
      repoName: incident.repo_name,
      repoUrl: incident.repo_url,
      actor: {
        login: incident.actor_login,
        avatar: incident.actor_avatar,
      },
      severity: incident.severity,
      threatScore: incident.threat_score,
      patternType: incident.pattern_type,
      signals: safeJsonParse(incident.pattern_signals, []),
      summary: {
        rootCause: safeJsonParse(incident.summary_root_cause, []),
        impact: safeJsonParse(incident.summary_impact, []),
        nextSteps: safeJsonParse(incident.summary_next_steps, []),
      },
      rawPayload: safeJsonParse(incident.raw_payload, {}),
      logSnippets: safeJsonParse(incident.log_snippets, []),
      createdAt: incident.created_at,
      processedAt: incident.processed_at,
    }));

    return NextResponse.json({
      success: true,
      count: transformedIncidents.length,
      incidents: transformedIncidents,
    });
  } catch (error) {
    console.error("Error fetching summaries:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch summaries" },
      { status: 500 },
    );
  }
}

function safeJsonParse<T>(str: string | undefined, defaultValue: T): T {
  if (!str) return defaultValue;
  try {
    return JSON.parse(str) as T;
  } catch {
    return defaultValue;
  }
}
