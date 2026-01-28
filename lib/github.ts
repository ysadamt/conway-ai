import { dbOperations } from "./db";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

// Rate limiting state
let currentBackoff = 1000; // Start with 1 second
const MAX_BACKOFF = 60000; // Max 1 minute
const MIN_BACKOFF = 1000;

export interface GitHubEvent {
  id: string;
  type: string;
  actor: {
    id: number;
    login: string;
    display_login?: string;
    gravatar_id: string;
    url: string;
    avatar_url: string;
  };
  repo: {
    id: number;
    name: string;
    url: string;
  };
  payload: Record<string, unknown>;
  public: boolean;
  created_at: string;
  org?: {
    id: number;
    login: string;
    gravatar_id: string;
    url: string;
    avatar_url: string;
  };
}

export interface RateLimitInfo {
  remaining: number;
  limit: number;
  reset: Date;
  used: number;
}

// Add jitter to prevent thundering herd
function addJitter(ms: number): number {
  const jitter = Math.random() * 0.3 * ms; // Up to 30% jitter
  return ms + jitter;
}

// Exponential backoff with jitter
function calculateBackoff(currentBackoff: number): number {
  const nextBackoff = Math.min(currentBackoff * 2, MAX_BACKOFF);
  return addJitter(nextBackoff);
}

function resetBackoff(): void {
  currentBackoff = MIN_BACKOFF;
}

// Sleep utility
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Parse rate limit headers
function parseRateLimitHeaders(headers: Headers): RateLimitInfo {
  return {
    remaining: parseInt(headers.get("x-ratelimit-remaining") || "5000", 10),
    limit: parseInt(headers.get("x-ratelimit-limit") || "5000", 10),
    reset: new Date(
      parseInt(headers.get("x-ratelimit-reset") || "0", 10) * 1000,
    ),
    used: parseInt(headers.get("x-ratelimit-used") || "0", 10),
  };
}

// Main fetch function with rate limiting
async function fetchWithRateLimit(
  url: string,
  retries = 3,
): Promise<{ data: unknown; rateLimit: RateLimitInfo } | null> {
  const headers: HeadersInit = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Conway-AI-Monitor/1.0",
  };

  if (GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${GITHUB_TOKEN}`;
  }

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await fetch(url, { headers });
      const rateLimit = parseRateLimitHeaders(response.headers);

      // Update rate limit state in DB
      dbOperations.updateRateLimitState(
        rateLimit.remaining,
        rateLimit.reset.toISOString(),
      );

      // Handle rate limiting
      if (response.status === 403 || response.status === 429) {
        const resetTime = rateLimit.reset.getTime() - Date.now();
        const waitTime = Math.max(resetTime, calculateBackoff(currentBackoff));

        console.warn(
          `Rate limited. Waiting ${Math.round(waitTime / 1000)}s before retry...`,
        );
        currentBackoff = calculateBackoff(currentBackoff);

        await sleep(waitTime);
        continue;
      }

      // Success - reset backoff
      if (response.ok) {
        resetBackoff();
        const data = await response.json();
        return { data, rateLimit };
      }

      // Other errors
      console.error(
        `GitHub API error: ${response.status} ${response.statusText}`,
      );

      if (response.status >= 500) {
        // Server error - retry with backoff
        await sleep(calculateBackoff(currentBackoff));
        currentBackoff = calculateBackoff(currentBackoff);
        continue;
      }

      return null;
    } catch (error) {
      console.error("Fetch error:", error);
      await sleep(calculateBackoff(currentBackoff));
      currentBackoff = calculateBackoff(currentBackoff);
    }
  }

  return null;
}

// Fetch global events
export async function fetchGlobalEvents(): Promise<GitHubEvent[]> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/events?per_page=100`,
  );

  if (!result) {
    return [];
  }

  return result.data as GitHubEvent[];
}

// Fetch events for a specific repo (for additional context)
export async function fetchRepoEvents(
  owner: string,
  repo: string,
): Promise<GitHubEvent[]> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/events?per_page=30`,
  );

  if (!result) {
    return [];
  }

  return result.data as GitHubEvent[];
}

// Fetch workflow run details (for failed workflows)
export async function fetchWorkflowRun(
  owner: string,
  repo: string,
  runId: number,
): Promise<Record<string, unknown> | null> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}`,
  );

  if (!result) {
    return null;
  }

  return result.data as Record<string, unknown>;
}

// Fetch workflow run logs URL
export async function fetchWorkflowRunLogs(
  owner: string,
  repo: string,
  runId: number,
): Promise<string | null> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}/logs`,
  );

  if (!result) {
    return null;
  }

  // This returns a redirect URL to the logs
  return result.data as string;
}

// Fetch check runs for a commit (for CI/CD context)
export async function fetchCheckRuns(
  owner: string,
  repo: string,
  ref: string,
): Promise<Record<string, unknown> | null> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/commits/${ref}/check-runs`,
  );

  if (!result) {
    return null;
  }

  return result.data as Record<string, unknown>;
}

// Fetch repository info for context
export async function fetchRepoInfo(
  owner: string,
  repo: string,
): Promise<Record<string, unknown> | null> {
  const result = await fetchWithRateLimit(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}`,
  );

  if (!result) {
    return null;
  }

  return result.data as Record<string, unknown>;
}

// Get current rate limit status
export async function getRateLimitStatus(): Promise<RateLimitInfo | null> {
  const result = await fetchWithRateLimit(`${GITHUB_API_BASE}/rate_limit`);

  if (!result) {
    return null;
  }

  return result.rateLimit;
}

// Event type constants for filtering
export const INTERESTING_EVENT_TYPES = [
  "PushEvent", // For force pushes, suspicious commits
  "WorkflowRunEvent", // For failed CI/CD
  "IssuesEvent", // For bursty issue creation
  "IssueCommentEvent", // For spam detection
  "CreateEvent", // For branch/tag creation patterns
  "DeleteEvent", // For suspicious deletions
  "PullRequestEvent", // For suspicious PRs
  "PullRequestReviewEvent",
  "ForkEvent", // For mass forking
  "WatchEvent", // For star manipulation
  "ReleaseEvent", // For suspicious releases
  "SecurityAdvisoryEvent", // Security related
  "PublicEvent", // Repo going public (potential leak)
  "MemberEvent", // Permission changes
] as const;

export type InterestingEventType = (typeof INTERESTING_EVENT_TYPES)[number];

// Filter for interesting events
export function filterInterestingEvents(events: GitHubEvent[]): GitHubEvent[] {
  return events.filter((event) =>
    INTERESTING_EVENT_TYPES.includes(event.type as InterestingEventType),
  );
}
