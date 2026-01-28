import { v4 as uuidv4 } from "uuid";
import {
  fetchGlobalEvents,
  filterInterestingEvents,
  GitHubEvent,
} from "./github";
import { detectPatterns } from "./patterns";
import { dbOperations } from "./db";
import { jobQueue } from "./queue";

// Track last seen event ID to avoid reprocessing
let lastSeenEventId: string | null = null;

// Polling state
let isPolling = false;
let pollIntervalId: NodeJS.Timeout | null = null;

// Default poll interval (15 seconds, respecting rate limits)
const DEFAULT_POLL_INTERVAL = 15000;

export interface IngestResult {
  eventsProcessed: number;
  patternsDetected: number;
  newEvents: number;
}

// Main ingestion function
export async function ingestEvents(): Promise<IngestResult> {
  const result: IngestResult = {
    eventsProcessed: 0,
    patternsDetected: 0,
    newEvents: 0,
  };

  try {
    // Fetch events from GitHub
    const events = await fetchGlobalEvents();

    if (events.length === 0) {
      return result;
    }

    result.eventsProcessed = events.length;

    // Filter for interesting events
    const interestingEvents = filterInterestingEvents(events);

    // Process each new event
    for (const event of interestingEvents) {
      // Skip if we've already seen this event
      if (lastSeenEventId && event.id <= lastSeenEventId) {
        continue;
      }

      // Check if event exists in database
      if (dbOperations.eventExists(event.id)) {
        continue;
      }

      result.newEvents++;

      // Store raw event
      const rawEvent = {
        id: uuidv4(),
        event_id: event.id,
        event_type: event.type,
        repo_name: event.repo.name,
        repo_url: event.repo.url,
        actor_login: event.actor.login,
        actor_avatar: event.actor.avatar_url,
        payload: JSON.stringify(event.payload),
        created_at: event.created_at,
      };

      dbOperations.insertRawEvent(rawEvent);

      // Detect patterns
      const pattern = detectPatterns(event);

      if (pattern) {
        result.patternsDetected++;

        // Queue for AI summarization
        jobQueue.enqueue(pattern);
      }
    }

    // Update last seen event ID
    if (events.length > 0) {
      // Events are returned newest first, so first event is the most recent
      lastSeenEventId = events[0].id;
    }
  } catch (error) {
    console.error("Error during event ingestion:", error);
  }

  return result;
}

// Start continuous polling
export function startPolling(interval: number = DEFAULT_POLL_INTERVAL): void {
  if (isPolling) {
    console.log("Polling already active");
    return;
  }

  isPolling = true;
  console.log(`Starting GitHub event polling (interval: ${interval}ms)`);

  // Initial fetch
  ingestEvents().then((result) => {
    console.log(
      `Initial ingestion: ${result.eventsProcessed} events, ${result.patternsDetected} patterns detected`,
    );
  });

  // Set up interval
  pollIntervalId = setInterval(async () => {
    const result = await ingestEvents();
    if (result.newEvents > 0 || result.patternsDetected > 0) {
      console.log(
        `Ingested: ${result.newEvents} new events, ${result.patternsDetected} patterns`,
      );
    }
  }, interval);
}

// Stop polling
export function stopPolling(): void {
  if (pollIntervalId) {
    clearInterval(pollIntervalId);
    pollIntervalId = null;
  }
  isPolling = false;
  console.log("Polling stopped");
}

// Get polling status
export function getPollingStatus(): {
  isPolling: boolean;
  lastSeenEventId: string | null;
} {
  return {
    isPolling,
    lastSeenEventId,
  };
}

// Generate synthetic incidents for testing/demo
export function generateSyntheticIncidents(count: number = 5): void {
  const syntheticEvents: GitHubEvent[] = [
    {
      id: `synthetic-${Date.now()}-1`,
      type: "PushEvent",
      actor: {
        id: 1,
        login: "suspicious-user",
        gravatar_id: "",
        url: "https://api.github.com/users/suspicious-user",
        avatar_url: "https://avatars.githubusercontent.com/u/1?v=4",
      },
      repo: {
        id: 12345,
        name: "acme-corp/production-api",
        url: "https://api.github.com/repos/acme-corp/production-api",
      },
      payload: {
        ref: "refs/heads/main",
        forced: true,
        commits: [
          {
            sha: "abc123def456",
            message: "hotfix: urgent production fix - skip ci",
            author: { name: "suspicious-user" },
          },
        ],
      },
      public: true,
      created_at: new Date().toISOString(),
    },
    {
      id: `synthetic-${Date.now()}-2`,
      type: "WorkflowRunEvent",
      actor: {
        id: 2,
        login: "github-actions",
        gravatar_id: "",
        url: "https://api.github.com/users/github-actions",
        avatar_url: "https://avatars.githubusercontent.com/u/65916846?v=4",
      },
      repo: {
        id: 12346,
        name: "startup-inc/backend-service",
        url: "https://api.github.com/repos/startup-inc/backend-service",
      },
      payload: {
        action: "completed",
        workflow_run: {
          conclusion: "failure",
          name: "Production Deploy",
          head_branch: "main",
          run_attempt: 3,
        },
      },
      public: true,
      created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    },
    {
      id: `synthetic-${Date.now()}-3`,
      type: "PushEvent",
      actor: {
        id: 3,
        login: "new-contributor",
        gravatar_id: "",
        url: "https://api.github.com/users/new-contributor",
        avatar_url: "https://avatars.githubusercontent.com/u/12345?v=4",
      },
      repo: {
        id: 12347,
        name: "enterprise/core-platform",
        url: "https://api.github.com/repos/enterprise/core-platform",
      },
      payload: {
        ref: "refs/heads/feature/update-deps",
        commits: [
          {
            sha: "xyz789abc123",
            message: "chore: update dependencies",
            added: [".github/workflows/deploy.yml"],
            modified: ["package-lock.json", ".env.example", "Dockerfile"],
          },
        ],
      },
      public: true,
      created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    },
    {
      id: `synthetic-${Date.now()}-4`,
      type: "PublicEvent",
      actor: {
        id: 4,
        login: "dev-manager",
        gravatar_id: "",
        url: "https://api.github.com/users/dev-manager",
        avatar_url: "https://avatars.githubusercontent.com/u/54321?v=4",
      },
      repo: {
        id: 12348,
        name: "company/internal-tools",
        url: "https://api.github.com/repos/company/internal-tools",
      },
      payload: {},
      public: true,
      created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    },
    {
      id: `synthetic-${Date.now()}-5`,
      type: "ReleaseEvent",
      actor: {
        id: 5,
        login: "release-bot",
        gravatar_id: "",
        url: "https://api.github.com/users/release-bot",
        avatar_url: "https://avatars.githubusercontent.com/u/98765?v=4",
      },
      repo: {
        id: 12349,
        name: "opensource/popular-lib",
        url: "https://api.github.com/repos/opensource/popular-lib",
      },
      payload: {
        action: "published",
        release: {
          tag_name: "v0.0.1-alpha",
          prerelease: true,
          draft: false,
          body: "",
        },
      },
      public: true,
      created_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    },
  ];

  // Process synthetic events
  for (const event of syntheticEvents.slice(0, count)) {
    const pattern = detectPatterns(event);
    if (pattern) {
      jobQueue.enqueue(pattern);
    }
  }

  console.log(
    `Generated ${Math.min(count, syntheticEvents.length)} synthetic incidents`,
  );
}
