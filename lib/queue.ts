import { v4 as uuidv4 } from "uuid";
import { DetectedPattern } from "./patterns";
import { generateSummary, IncidentSummary } from "./summarizer";
import { dbOperations, Incident } from "./db";

// Simple in-memory queue for job processing
// In production, this would be Redis/BullMQ

interface QueueJob {
  id: string;
  pattern: DetectedPattern;
  createdAt: Date;
  attempts: number;
  status: "pending" | "processing" | "completed" | "failed";
}

class InMemoryQueue {
  private jobs: Map<string, QueueJob> = new Map();
  private processing = false;
  private listeners: Set<(incident: Incident) => void> = new Set();

  // Add a job to the queue
  enqueue(pattern: DetectedPattern): string {
    const jobId = uuidv4();
    const job: QueueJob = {
      id: jobId,
      pattern,
      createdAt: new Date(),
      attempts: 0,
      status: "pending",
    };
    this.jobs.set(jobId, job);

    // Trigger processing
    this.processQueue();

    return jobId;
  }

  // Subscribe to completed incidents
  subscribe(listener: (incident: Incident) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Notify all listeners
  private notify(incident: Incident): void {
    for (const listener of this.listeners) {
      try {
        listener(incident);
      } catch (error) {
        console.error("Error in queue listener:", error);
      }
    }
  }

  // Process jobs from the queue
  private async processQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      const pendingJobs = Array.from(this.jobs.values())
        .filter((j) => j.status === "pending")
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

      for (const job of pendingJobs) {
        await this.processJob(job);
      }
    } finally {
      this.processing = false;
    }

    // Check if new jobs were added while processing
    const hasPending = Array.from(this.jobs.values()).some(
      (j) => j.status === "pending",
    );
    if (hasPending) {
      // Use setTimeout to avoid stack overflow
      setTimeout(() => this.processQueue(), 100);
    }
  }

  private async processJob(job: QueueJob): Promise<void> {
    job.status = "processing";
    job.attempts++;

    try {
      // Generate AI summary
      const summary = await generateSummary(job.pattern);

      // Create incident record
      const incident = this.createIncident(job.pattern, summary);

      // Save to database
      dbOperations.insertIncident(incident);

      // Notify listeners
      this.notify(incident);

      job.status = "completed";

      // Clean up completed jobs after a delay
      setTimeout(() => this.jobs.delete(job.id), 60000);
    } catch (error) {
      console.error(`Error processing job ${job.id}:`, error);

      if (job.attempts < 3) {
        job.status = "pending";
        // Exponential backoff for retry
        await new Promise((resolve) =>
          setTimeout(resolve, Math.pow(2, job.attempts) * 1000),
        );
      } else {
        job.status = "failed";

        // Create incident with fallback summary
        const fallbackIncident = this.createIncidentFallback(job.pattern);
        dbOperations.insertIncident(fallbackIncident);
        this.notify(fallbackIncident);
      }
    }
  }

  private createIncident(
    pattern: DetectedPattern,
    summary: IncidentSummary,
  ): Incident {
    return {
      id: uuidv4(),
      event_id: pattern.event.id,
      event_type: pattern.event.type,
      repo_name: pattern.event.repo.name,
      repo_url: pattern.event.repo.url,
      actor_login: pattern.event.actor.login,
      actor_avatar: pattern.event.actor.avatar_url,
      severity: pattern.severity,
      threat_score: pattern.threatScore,
      pattern_type: pattern.patternType,
      pattern_signals: JSON.stringify(pattern.signals),
      summary_root_cause: JSON.stringify(summary.rootCause),
      summary_impact: JSON.stringify(summary.impact),
      summary_next_steps: JSON.stringify(summary.nextSteps),
      raw_payload: JSON.stringify(pattern.event.payload),
      log_snippets: JSON.stringify(summary.logSnippets),
      created_at: pattern.event.created_at,
    };
  }

  private createIncidentFallback(pattern: DetectedPattern): Incident {
    return {
      id: uuidv4(),
      event_id: pattern.event.id,
      event_type: pattern.event.type,
      repo_name: pattern.event.repo.name,
      repo_url: pattern.event.repo.url,
      actor_login: pattern.event.actor.login,
      actor_avatar: pattern.event.actor.avatar_url,
      severity: pattern.severity,
      threat_score: pattern.threatScore,
      pattern_type: pattern.patternType,
      pattern_signals: JSON.stringify(pattern.signals),
      summary_root_cause: JSON.stringify([`${pattern.patternType} detected`]),
      summary_impact: JSON.stringify([`Severity: ${pattern.severity}`]),
      summary_next_steps: JSON.stringify(["Review event details"]),
      raw_payload: JSON.stringify(pattern.event.payload),
      log_snippets: JSON.stringify([]),
      created_at: pattern.event.created_at,
    };
  }

  // Get queue stats
  getStats(): {
    pending: number;
    processing: number;
    completed: number;
    failed: number;
  } {
    const jobs = Array.from(this.jobs.values());
    return {
      pending: jobs.filter((j) => j.status === "pending").length,
      processing: jobs.filter((j) => j.status === "processing").length,
      completed: jobs.filter((j) => j.status === "completed").length,
      failed: jobs.filter((j) => j.status === "failed").length,
    };
  }
}

// Singleton queue instance
export const jobQueue = new InMemoryQueue();

// SSE connection manager
class SSEManager {
  private connections: Set<ReadableStreamDefaultController> = new Set();

  addConnection(controller: ReadableStreamDefaultController): void {
    this.connections.add(controller);
  }

  removeConnection(controller: ReadableStreamDefaultController): void {
    this.connections.delete(controller);
  }

  broadcast(incident: Incident): void {
    const data = `data: ${JSON.stringify(incident)}\n\n`;
    const encoder = new TextEncoder();
    const encoded = encoder.encode(data);

    for (const controller of this.connections) {
      try {
        controller.enqueue(encoded);
      } catch (error) {
        // Connection closed, remove it
        this.connections.delete(controller);
      }
    }
  }

  getConnectionCount(): number {
    return this.connections.size;
  }
}

export const sseManager = new SSEManager();

// Subscribe queue to SSE manager
jobQueue.subscribe((incident) => {
  sseManager.broadcast(incident);
});
