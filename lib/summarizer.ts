import OpenAI from "openai";
import { DetectedPattern, PATTERN_DESCRIPTIONS } from "./patterns";

// Lazy initialization of OpenAI client
let _openai: OpenAI | null = null;

function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY || "dummy-key-for-build",
    });
  }
  return _openai;
}

export interface IncidentSummary {
  rootCause: string[];
  impact: string[];
  nextSteps: string[];
  logSnippets?: string[];
  riskAssessment: string;
}

// Cache for summaries to avoid duplicate API calls
const summaryCache = new Map<string, IncidentSummary>();

export async function generateSummary(
  pattern: DetectedPattern,
): Promise<IncidentSummary> {
  const cacheKey = `${pattern.event.id}-${pattern.patternType}`;

  // Check cache first
  if (summaryCache.has(cacheKey)) {
    return summaryCache.get(cacheKey)!;
  }

  const patternInfo = PATTERN_DESCRIPTIONS[pattern.patternType] || {
    title: pattern.patternType,
    icon: "⚠️",
  };

  const prompt = buildPrompt(pattern, patternInfo);

  try {
    const openai = getOpenAI();
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are a security analyst specializing in GitHub activity monitoring and DevOps security. 
You analyze suspicious GitHub events and provide concise, actionable incident summaries.
Always respond in valid JSON format with the exact structure requested.
Be specific and technical, but keep each bullet point under 100 characters.
Focus on what actually happened based on the evidence, don't speculate wildly.`,
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.3,
      max_tokens: 1000,
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("No response from OpenAI");
    }

    const parsed = JSON.parse(content) as IncidentSummary;

    // Validate and normalize the response
    const summary: IncidentSummary = {
      rootCause: ensureArray(parsed.rootCause, 3, 5),
      impact: ensureArray(parsed.impact, 3, 5),
      nextSteps: ensureArray(parsed.nextSteps, 3, 5),
      logSnippets: parsed.logSnippets || [],
      riskAssessment:
        parsed.riskAssessment || `${pattern.severity} severity incident`,
    };

    // Cache the result
    summaryCache.set(cacheKey, summary);

    return summary;
  } catch (error) {
    console.error("Error generating summary:", error);

    // Return fallback summary
    return generateFallbackSummary(pattern);
  }
}

function buildPrompt(
  pattern: DetectedPattern,
  patternInfo: { title: string; icon: string },
): string {
  const signalsText = pattern.signals
    .map(
      (s) =>
        `- ${s.description} (confidence: ${Math.round(s.confidence * 100)}%)\n  Evidence: ${s.evidence.join(", ")}`,
    )
    .join("\n");

  return `Analyze this GitHub security incident and provide a structured summary:

**Incident Type:** ${patternInfo.title}
**Severity:** ${pattern.severity.toUpperCase()}
**Threat Score:** ${pattern.threatScore}/100
**Repository:** ${pattern.event.repo.name}
**Actor:** ${pattern.event.actor.login}
**Timestamp:** ${pattern.event.created_at}
**Event Type:** ${pattern.event.type}

**Detected Signals:**
${signalsText}

**Raw Event Payload (excerpt):**
${JSON.stringify(pattern.event.payload, null, 2).slice(0, 2000)}

Please provide a JSON response with:
{
  "rootCause": ["3-5 bullet points explaining what happened and why"],
  "impact": ["3-5 bullet points on potential impact to the repository/organization"],
  "nextSteps": ["3-5 actionable recommendations for the security/dev team"],
  "logSnippets": ["any relevant log excerpts or code snippets from the event"],
  "riskAssessment": "one sentence overall risk assessment"
}

Keep each bullet point concise (under 100 characters). Be specific and actionable.`;
}

function ensureArray(arr: unknown, min: number, max: number): string[] {
  if (!Array.isArray(arr)) {
    return ["Analysis unavailable"];
  }

  const filtered = arr
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.slice(0, 150)); // Truncate long items

  if (filtered.length < min) {
    return [
      ...filtered,
      ...Array(min - filtered.length).fill("Additional analysis pending"),
    ];
  }

  return filtered.slice(0, max);
}

function generateFallbackSummary(pattern: DetectedPattern): IncidentSummary {
  const patternInfo = PATTERN_DESCRIPTIONS[pattern.patternType] || {
    title: pattern.patternType,
  };

  return {
    rootCause: [
      `${patternInfo.title} detected in ${pattern.event.repo.name}`,
      `Triggered by ${pattern.event.actor.login}`,
      `Event type: ${pattern.event.type}`,
    ],
    impact: [
      `Severity level: ${pattern.severity}`,
      `Threat score: ${pattern.threatScore}/100`,
      `${pattern.signals.length} suspicious signals detected`,
    ],
    nextSteps: [
      "Review the event details in the raw payload",
      "Check repository access logs for related activity",
      "Consider enabling additional branch protection rules",
    ],
    logSnippets: pattern.signals.flatMap((s) => s.evidence).slice(0, 5),
    riskAssessment: `${pattern.severity.charAt(0).toUpperCase() + pattern.severity.slice(1)} severity ${patternInfo.title.toLowerCase()} requiring review`,
  };
}

// Batch summarization for efficiency
export async function generateSummariesBatch(
  patterns: DetectedPattern[],
): Promise<Map<string, IncidentSummary>> {
  const results = new Map<string, IncidentSummary>();

  // Process in parallel with concurrency limit
  const BATCH_SIZE = 5;

  for (let i = 0; i < patterns.length; i += BATCH_SIZE) {
    const batch = patterns.slice(i, i + BATCH_SIZE);
    const promises = batch.map(async (pattern) => {
      const summary = await generateSummary(pattern);
      return { id: pattern.event.id, summary };
    });

    const batchResults = await Promise.all(promises);
    for (const { id, summary } of batchResults) {
      results.set(id, summary);
    }
  }

  return results;
}

// Clear old cache entries periodically
export function clearSummaryCache(): void {
  summaryCache.clear();
}
