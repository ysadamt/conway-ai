import { GitHubEvent } from "./github";
import { dbOperations } from "./db";

export interface PatternSignal {
  type: string;
  confidence: number; // 0-1
  description: string;
  evidence: string[];
}

export interface DetectedPattern {
  patternType: string;
  severity: "low" | "medium" | "high" | "critical";
  threatScore: number; // 0-100
  signals: PatternSignal[];
  event: GitHubEvent;
  additionalContext?: Record<string, unknown>;
}

// Pattern weights for threat scoring
const PATTERN_WEIGHTS: Record<string, number> = {
  force_push_main: 25,
  force_push_protected: 30,
  workflow_failure: 15,
  workflow_failure_repeated: 25,
  bursty_issues: 20,
  bursty_comments: 20,
  suspicious_commit_message: 15,
  large_deletion: 20,
  sensitive_file_change: 25,
  mass_forking: 15,
  permission_escalation: 30,
  repo_made_public: 20,
  dependency_change: 15,
  ci_config_change: 20,
  secret_pattern_detected: 35,
  unusual_commit_time: 10,
  new_contributor_sensitive: 25,
  release_without_review: 20,
};

// Severity thresholds
function calculateSeverity(
  threatScore: number,
): "low" | "medium" | "high" | "critical" {
  if (threatScore >= 80) return "critical";
  if (threatScore >= 60) return "high";
  if (threatScore >= 40) return "medium";
  return "low";
}

// Check for force push to main/master
function detectForcePush(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "PushEvent") return null;

  const payload = event.payload as {
    ref?: string;
    forced?: boolean;
    commits?: Array<{ sha: string; message: string }>;
  };

  if (!payload.forced) return null;

  const ref = payload.ref || "";
  const isMainBranch = ref.includes("main") || ref.includes("master");

  if (isMainBranch) {
    return {
      type: "force_push_main",
      confidence: 0.95,
      description: "Force push detected to main/master branch",
      evidence: [
        `Branch: ${ref}`,
        `Repository: ${event.repo.name}`,
        `Actor: ${event.actor.login}`,
      ],
    };
  }

  return {
    type: "force_push_protected",
    confidence: 0.7,
    description: "Force push detected to branch",
    evidence: [`Branch: ${ref}`, `Repository: ${event.repo.name}`],
  };
}

// Check for workflow failures
function detectWorkflowFailure(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "WorkflowRunEvent") return null;

  const payload = event.payload as {
    action?: string;
    workflow_run?: {
      conclusion?: string;
      name?: string;
      head_branch?: string;
      run_attempt?: number;
    };
  };

  if (payload.action !== "completed") return null;

  const run = payload.workflow_run;
  if (!run || run.conclusion !== "failure") return null;

  const isRepeatedFailure = (run.run_attempt || 1) > 1;

  return {
    type: isRepeatedFailure ? "workflow_failure_repeated" : "workflow_failure",
    confidence: 0.9,
    description: isRepeatedFailure
      ? `Workflow "${run.name}" failed multiple times`
      : `Workflow "${run.name}" failed`,
    evidence: [
      `Workflow: ${run.name}`,
      `Branch: ${run.head_branch}`,
      `Attempt: ${run.run_attempt || 1}`,
    ],
  };
}

// Check for bursty issue creation
function detectBurstyIssues(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "IssuesEvent") return null;

  const payload = event.payload as {
    action?: string;
  };

  if (payload.action !== "opened") return null;

  // Check event velocity
  const recentCount = dbOperations.getEventVelocity(
    event.repo.name,
    "IssuesEvent",
    10,
  );

  if (recentCount >= 5) {
    return {
      type: "bursty_issues",
      confidence: Math.min(0.5 + (recentCount - 5) * 0.1, 0.95),
      description: `Unusual spike in issue creation detected`,
      evidence: [
        `${recentCount} issues created in last 10 minutes`,
        `Repository: ${event.repo.name}`,
      ],
    };
  }

  return null;
}

// Check for suspicious commit messages
function detectSuspiciousCommit(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "PushEvent") return null;

  const payload = event.payload as {
    commits?: Array<{ sha: string; message: string; author: { name: string } }>;
  };

  const commits = payload.commits || [];
  const suspiciousPatterns = [
    /secret/i,
    /password/i,
    /api.?key/i,
    /token/i,
    /credential/i,
    /\.env/i,
    /config.*prod/i,
    /remove.*log/i,
    /delete.*evidence/i,
    /hotfix.*urgent/i,
    /bypass/i,
    /disable.*security/i,
    /skip.*ci/i,
  ];

  const evidence: string[] = [];
  let maxConfidence = 0;

  for (const commit of commits) {
    for (const pattern of suspiciousPatterns) {
      if (pattern.test(commit.message)) {
        evidence.push(
          `Commit ${commit.sha.slice(0, 7)}: "${commit.message.slice(0, 100)}"`,
        );
        maxConfidence = Math.max(maxConfidence, 0.6);
      }
    }
  }

  if (evidence.length > 0) {
    return {
      type: "suspicious_commit_message",
      confidence: maxConfidence,
      description: "Commit message contains potentially sensitive keywords",
      evidence,
    };
  }

  return null;
}

// Check for sensitive file changes
function detectSensitiveFileChange(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "PushEvent") return null;

  const payload = event.payload as {
    commits?: Array<{
      sha: string;
      message: string;
      added?: string[];
      modified?: string[];
      removed?: string[];
    }>;
  };

  const sensitivePatterns = [
    /\.env/i,
    /config\.prod/i,
    /secrets?\./i,
    /credentials/i,
    /\.pem$/i,
    /\.key$/i,
    /id_rsa/i,
    /\.github\/workflows/i,
    /Dockerfile/i,
    /docker-compose/i,
    /package-lock\.json/i,
    /yarn\.lock/i,
    /requirements\.txt/i,
    /Gemfile\.lock/i,
    /\.npmrc/i,
    /\.pypirc/i,
  ];

  const evidence: string[] = [];
  const commits = payload.commits || [];

  for (const commit of commits) {
    const allFiles = [
      ...(commit.added || []),
      ...(commit.modified || []),
      ...(commit.removed || []),
    ];

    for (const file of allFiles) {
      for (const pattern of sensitivePatterns) {
        if (pattern.test(file)) {
          evidence.push(`${file} (commit ${commit.sha.slice(0, 7)})`);
        }
      }
    }
  }

  if (evidence.length > 0) {
    return {
      type: "sensitive_file_change",
      confidence: 0.75,
      description: "Changes detected in sensitive files",
      evidence: evidence.slice(0, 10), // Limit evidence
    };
  }

  return null;
}

// Check for mass forking (potential coordinated attack prep)
function detectMassForking(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "ForkEvent") return null;

  // Check actor's recent fork activity
  const recentForkCount = dbOperations.getEventCountByActorRecent(
    event.actor.login,
    new Date(Date.now() - 30 * 60 * 1000).toISOString(),
  );

  if (recentForkCount >= 3) {
    return {
      type: "mass_forking",
      confidence: Math.min(0.5 + (recentForkCount - 3) * 0.15, 0.9),
      description: "User forking multiple repositories rapidly",
      evidence: [
        `${recentForkCount} forks in last 30 minutes`,
        `Actor: ${event.actor.login}`,
        `Latest fork: ${event.repo.name}`,
      ],
    };
  }

  return null;
}

// Check for repo going public
function detectRepoMadePublic(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "PublicEvent") return null;

  return {
    type: "repo_made_public",
    confidence: 0.8,
    description: "Repository visibility changed to public",
    evidence: [`Repository: ${event.repo.name}`, `Actor: ${event.actor.login}`],
  };
}

// Check for permission changes
function detectPermissionChange(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "MemberEvent") return null;

  const payload = event.payload as {
    action?: string;
    member?: { login: string };
  };

  if (payload.action === "added") {
    return {
      type: "permission_escalation",
      confidence: 0.7,
      description: "New member added to repository",
      evidence: [
        `New member: ${payload.member?.login || "unknown"}`,
        `Repository: ${event.repo.name}`,
        `Added by: ${event.actor.login}`,
      ],
    };
  }

  return null;
}

// Check for suspicious release patterns
function detectSuspiciousRelease(event: GitHubEvent): PatternSignal | null {
  if (event.type !== "ReleaseEvent") return null;

  const payload = event.payload as {
    action?: string;
    release?: {
      tag_name?: string;
      prerelease?: boolean;
      draft?: boolean;
      body?: string;
    };
  };

  if (payload.action !== "published") return null;

  const release = payload.release;
  if (!release) return null;

  const evidence: string[] = [];
  let confidence = 0.5;

  // Check for suspicious version patterns
  if (release.tag_name && /0\.0\.|alpha|beta|rc/i.test(release.tag_name)) {
    evidence.push(`Pre-release version: ${release.tag_name}`);
    confidence += 0.1;
  }

  // Check for empty release body
  if (!release.body || release.body.length < 10) {
    evidence.push("Release has minimal or no description");
    confidence += 0.2;
  }

  if (evidence.length > 0) {
    return {
      type: "release_without_review",
      confidence: Math.min(confidence, 0.9),
      description: "Potentially unreviewed release published",
      evidence: [
        `Release: ${release.tag_name}`,
        `Repository: ${event.repo.name}`,
        ...evidence,
      ],
    };
  }

  return null;
}

// Main pattern detection function
export function detectPatterns(event: GitHubEvent): DetectedPattern | null {
  const signals: PatternSignal[] = [];

  // Run all detectors
  const detectors = [
    detectForcePush,
    detectWorkflowFailure,
    detectBurstyIssues,
    detectSuspiciousCommit,
    detectSensitiveFileChange,
    detectMassForking,
    detectRepoMadePublic,
    detectPermissionChange,
    detectSuspiciousRelease,
  ];

  for (const detector of detectors) {
    const signal = detector(event);
    if (signal) {
      signals.push(signal);
    }
  }

  // No signals = no pattern detected
  if (signals.length === 0) {
    return null;
  }

  // Calculate threat score
  let threatScore = 0;
  for (const signal of signals) {
    const weight = PATTERN_WEIGHTS[signal.type] || 10;
    threatScore += weight * signal.confidence;
  }

  // Cap at 100
  threatScore = Math.min(Math.round(threatScore), 100);

  // Determine primary pattern type (highest weight signal)
  const primarySignal = signals.reduce((prev, curr) => {
    const prevWeight = PATTERN_WEIGHTS[prev.type] || 0;
    const currWeight = PATTERN_WEIGHTS[curr.type] || 0;
    return currWeight * curr.confidence > prevWeight * prev.confidence
      ? curr
      : prev;
  });

  return {
    patternType: primarySignal.type,
    severity: calculateSeverity(threatScore),
    threatScore,
    signals,
    event,
  };
}

// Pattern descriptions for UI
export const PATTERN_DESCRIPTIONS: Record<
  string,
  { title: string; icon: string; color: string }
> = {
  force_push_main: {
    title: "Force Push to Main",
    icon: "⚠️",
    color: "red",
  },
  force_push_protected: {
    title: "Force Push",
    icon: "⚡",
    color: "orange",
  },
  workflow_failure: {
    title: "CI/CD Failure",
    icon: "❌",
    color: "yellow",
  },
  workflow_failure_repeated: {
    title: "Repeated CI/CD Failure",
    icon: "🔴",
    color: "red",
  },
  bursty_issues: {
    title: "Issue Spam Detected",
    icon: "📢",
    color: "orange",
  },
  suspicious_commit_message: {
    title: "Suspicious Commit",
    icon: "🔍",
    color: "yellow",
  },
  sensitive_file_change: {
    title: "Sensitive File Changed",
    icon: "🔐",
    color: "orange",
  },
  mass_forking: {
    title: "Mass Forking Activity",
    icon: "🍴",
    color: "yellow",
  },
  repo_made_public: {
    title: "Repo Made Public",
    icon: "🌐",
    color: "orange",
  },
  permission_escalation: {
    title: "Permission Change",
    icon: "👤",
    color: "orange",
  },
  release_without_review: {
    title: "Suspicious Release",
    icon: "📦",
    color: "yellow",
  },
};
