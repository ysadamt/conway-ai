import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH =
  process.env.DATABASE_PATH || path.join(process.cwd(), "data", "conway.db");

// Lazy database initialization
let _db: Database.Database | null = null;

function getDb(): Database.Database {
  if (_db) return _db;

  // Ensure data directory exists
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  _db = new Database(DB_PATH);

  // Enable WAL mode for better concurrent access
  _db.pragma("journal_mode = WAL");

  // Initialize schema
  _db.exec(`
    CREATE TABLE IF NOT EXISTS raw_events (
      id TEXT PRIMARY KEY,
      event_id TEXT UNIQUE NOT NULL,
      event_type TEXT NOT NULL,
      repo_name TEXT NOT NULL,
      repo_url TEXT,
      actor_login TEXT,
      actor_avatar TEXT,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      ingested_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      repo_name TEXT NOT NULL,
      repo_url TEXT,
      actor_login TEXT,
      actor_avatar TEXT,
      severity TEXT NOT NULL DEFAULT 'medium',
      threat_score REAL DEFAULT 0.0,
      pattern_type TEXT NOT NULL,
      pattern_signals TEXT,
      summary_root_cause TEXT,
      summary_impact TEXT,
      summary_next_steps TEXT,
      raw_payload TEXT NOT NULL,
      log_snippets TEXT,
      created_at TEXT NOT NULL,
      processed_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (event_id) REFERENCES raw_events(event_id)
    );

    CREATE TABLE IF NOT EXISTS rate_limit_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      remaining INTEGER DEFAULT 5000,
      reset_at TEXT,
      last_updated TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents(severity);
    CREATE INDEX IF NOT EXISTS idx_incidents_pattern_type ON incidents(pattern_type);
    CREATE INDEX IF NOT EXISTS idx_raw_events_created_at ON raw_events(created_at DESC);
  `);

  // Initialize rate limit state if not exists
  const rateLimitExists = _db
    .prepare("SELECT COUNT(*) as count FROM rate_limit_state")
    .get() as { count: number };
  if (rateLimitExists.count === 0) {
    const resetTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    _db
      .prepare(
        "INSERT INTO rate_limit_state (id, remaining, reset_at) VALUES (1, 5000, ?)",
      )
      .run(resetTime);
  }

  return _db;
}

export interface RawEvent {
  id: string;
  event_id: string;
  event_type: string;
  repo_name: string;
  repo_url?: string;
  actor_login?: string;
  actor_avatar?: string;
  payload: string;
  created_at: string;
  ingested_at?: string;
}

export interface Incident {
  id: string;
  event_id: string;
  event_type: string;
  repo_name: string;
  repo_url?: string;
  actor_login?: string;
  actor_avatar?: string;
  severity: "low" | "medium" | "high" | "critical";
  threat_score: number;
  pattern_type: string;
  pattern_signals?: string;
  summary_root_cause?: string;
  summary_impact?: string;
  summary_next_steps?: string;
  raw_payload: string;
  log_snippets?: string;
  created_at: string;
  processed_at?: string;
}

export interface RateLimitState {
  remaining: number;
  reset_at: string;
  last_updated: string;
}

export const dbOperations = {
  insertRawEvent: (event: RawEvent): boolean => {
    try {
      const db = getDb();
      const stmt = db.prepare(`
        INSERT OR IGNORE INTO raw_events (id, event_id, event_type, repo_name, repo_url, actor_login, actor_avatar, payload, created_at)
        VALUES (@id, @event_id, @event_type, @repo_name, @repo_url, @actor_login, @actor_avatar, @payload, @created_at)
      `);
      const result = stmt.run(event);
      return result.changes > 0;
    } catch (error) {
      console.error("Error inserting raw event:", error);
      return false;
    }
  },

  insertIncident: (incident: Incident): boolean => {
    try {
      const db = getDb();
      const stmt = db.prepare(`
        INSERT INTO incidents (id, event_id, event_type, repo_name, repo_url, actor_login, actor_avatar, severity, threat_score, pattern_type, pattern_signals, summary_root_cause, summary_impact, summary_next_steps, raw_payload, log_snippets, created_at)
        VALUES (@id, @event_id, @event_type, @repo_name, @repo_url, @actor_login, @actor_avatar, @severity, @threat_score, @pattern_type, @pattern_signals, @summary_root_cause, @summary_impact, @summary_next_steps, @raw_payload, @log_snippets, @created_at)
      `);
      const result = stmt.run(incident);
      return result.changes > 0;
    } catch (error) {
      console.error("Error inserting incident:", error);
      return false;
    }
  },

  getIncidentsSince: (since: string): Incident[] => {
    const db = getDb();
    const stmt = db.prepare(`
      SELECT * FROM incidents WHERE created_at >= @since ORDER BY created_at DESC LIMIT 100
    `);
    return stmt.all({ since }) as Incident[];
  },

  getRecentIncidents: (limit: number = 50): Incident[] => {
    const db = getDb();
    const stmt = db.prepare(`
      SELECT * FROM incidents ORDER BY created_at DESC LIMIT @limit
    `);
    return stmt.all({ limit }) as Incident[];
  },

  getRateLimitState: (): RateLimitState | undefined => {
    const db = getDb();
    const stmt = db.prepare("SELECT * FROM rate_limit_state WHERE id = 1");
    return stmt.get() as RateLimitState | undefined;
  },

  updateRateLimitState: (remaining: number, resetAt: string): void => {
    const db = getDb();
    const stmt = db.prepare(`
      UPDATE rate_limit_state SET remaining = @remaining, reset_at = @reset_at, last_updated = CURRENT_TIMESTAMP WHERE id = 1
    `);
    stmt.run({ remaining, reset_at: resetAt });
  },

  eventExists: (eventId: string): boolean => {
    const db = getDb();
    const stmt = db.prepare("SELECT 1 FROM raw_events WHERE event_id = ?");
    return stmt.get(eventId) !== undefined;
  },

  getRecentEventsByRepo: (repoName: string, since: string): RawEvent[] => {
    const db = getDb();
    const stmt = db.prepare(`
      SELECT * FROM raw_events WHERE repo_name = @repo_name AND created_at >= @since ORDER BY created_at DESC
    `);
    return stmt.all({ repo_name: repoName, since }) as RawEvent[];
  },

  getEventCountByActorRecent: (actorLogin: string, since: string): number => {
    const db = getDb();
    const stmt = db.prepare(`
      SELECT COUNT(*) as count FROM raw_events WHERE actor_login = @actor_login AND created_at >= @since
    `);
    const result = stmt.get({ actor_login: actorLogin, since }) as {
      count: number;
    };
    return result.count;
  },

  getEventVelocity: (
    repoName: string,
    eventType: string,
    windowMinutes: number = 10,
  ): number => {
    const db = getDb();
    const since = new Date(
      Date.now() - windowMinutes * 60 * 1000,
    ).toISOString();
    const stmt = db.prepare(`
      SELECT COUNT(*) as count FROM raw_events 
      WHERE repo_name = @repo_name AND event_type = @event_type AND created_at >= @since
    `);
    const result = stmt.get({
      repo_name: repoName,
      event_type: eventType,
      since,
    }) as { count: number };
    return result.count;
  },

  cleanupOldEvents: (): void => {
    const db = getDb();
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    db.prepare("DELETE FROM raw_events WHERE created_at < ?").run(cutoff);
  },
};

export default getDb;
