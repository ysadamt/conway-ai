export interface PatternSignal {
  type: string;
  confidence: number;
  description: string;
  evidence: string[];
}

export interface IncidentSummary {
  rootCause: string[];
  impact: string[];
  nextSteps: string[];
}

export interface Incident {
  id: string;
  eventId: string;
  eventType: string;
  repoName: string;
  repoUrl?: string;
  actor: {
    login?: string;
    avatar?: string;
  };
  severity: "low" | "medium" | "high" | "critical";
  threatScore: number;
  patternType: string;
  signals: PatternSignal[];
  summary: IncidentSummary;
  rawPayload: Record<string, unknown>;
  logSnippets: string[];
  createdAt: string;
  processedAt?: string;
}

export interface IncidentResponse {
  success: boolean;
  count: number;
  incidents: Incident[];
}

export const SEVERITY_CONFIG: Record<
  string,
  { color: string; bg: string; border: string; glow: string }
> = {
  critical: {
    color: "text-red-400",
    bg: "bg-red-950/50",
    border: "border-red-500/50",
    glow: "shadow-red-500/20",
  },
  high: {
    color: "text-orange-400",
    bg: "bg-orange-950/50",
    border: "border-orange-500/50",
    glow: "shadow-orange-500/20",
  },
  medium: {
    color: "text-yellow-400",
    bg: "bg-yellow-950/50",
    border: "border-yellow-500/50",
    glow: "shadow-yellow-500/20",
  },
  low: {
    color: "text-blue-500",
    bg: "bg-white",
    border: "border-blue-500",
    glow: "shadow-blue-500/20",
  },
};

export const PATTERN_ICONS: Record<string, string> = {
  force_push_main: "⚠️",
  force_push_protected: "⚡",
  workflow_failure: "❌",
  workflow_failure_repeated: "🔴",
  bursty_issues: "📢",
  suspicious_commit_message: "🔍",
  sensitive_file_change: "🔐",
  mass_forking: "🍴",
  repo_made_public: "🌐",
  permission_escalation: "👤",
  release_without_review: "📦",
};

export const PATTERN_TITLES: Record<string, string> = {
  force_push_main: "Force Push to Main",
  force_push_protected: "Force Push",
  workflow_failure: "CI/CD Failure",
  workflow_failure_repeated: "Repeated CI/CD Failure",
  bursty_issues: "Issue Spam",
  suspicious_commit_message: "Suspicious Commit",
  sensitive_file_change: "Sensitive File Changed",
  mass_forking: "Mass Forking",
  repo_made_public: "Repo Made Public",
  permission_escalation: "Permission Change",
  release_without_review: "Suspicious Release",
};
