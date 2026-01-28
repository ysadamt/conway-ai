# Aegis - GitHub Threat Monitor

An AI-powered warning system that continuously ingests public GitHub activity, detects suspicious patterns, and streams incident summaries to a real-time user interface.

## 🎯 Novelty: Multi-Signal Threat Scoring with Behavioral Velocity Analysis

**What makes this approach unique:**

1. **Composite Threat Scoring**: Instead of simple pattern matching, Conway AI combines multiple weak signals into a weighted threat score (0-100). A force push alone might score 25, but combined with suspicious commit messages (+15) and sensitive file changes (+25) elevates it to critical status. This mimics how security analysts actually triage incidents.

2. **Behavioral Velocity Detection**: The system tracks event velocity per-actor and per-repo over sliding time windows. Bursty behavior (5+ issues in 10 minutes, multiple forks in 30 minutes) triggers additional signals. This catches coordinated attacks and spam campaigns that individual event analysis would miss.

3. **Contextual AI Summarization**: Rather than generic descriptions, the OpenAI integration receives full signal context (detected patterns, confidence levels, evidence chains) to generate actionable 3-5 bullet summaries for root cause, impact, and next steps.

4. **Real-time Threat Dashboard**: The UI shows aggregate threat levels, severity breakdowns, and trending patterns - giving security teams a SOC-style overview rather than just a log viewer.

## 🏗️ Architecture

### Frontend (Next.js)

The frontend consists of three main components:

- **Threat Dashboard** - Displays aggregate threat metrics and severity breakdowns
- **Incident Feed** - Real-time incident list connected via Server-Sent Events (SSE)
- **Status Bar** - System status display with polling controls

The frontend communicates with the backend via `GET /api/summary` for fetching summaries and `GET /api/stream` for real-time SSE updates.

### Backend (Next.js API)

The backend pipeline processes events through three stages:

1. **Ingest Service** - Polls GitHub Events API every 15 seconds
2. **Pattern Detection Engine** - Analyzes events for suspicious patterns and calculates threat scores
3. **AI Summarizer** - Uses OpenAI GPT-4o-mini to generate actionable incident summaries

All components feed into a **Message Queue** (in-memory, Redis-ready architecture) which handles:

- **SQLite Database** - Persists raw events and processed incidents
- **SSE Manager** - Broadcasts updates to all connected clients in real-time

### External Integration

- **GitHub Events API** - Polled every 15 seconds with exponential backoff and rate limit handling

## 📋 Features

### Signal Detection Patterns

| Pattern                     | Severity Weight | Description                                |
| --------------------------- | --------------- | ------------------------------------------ |
| `force_push_main`           | 25              | Force push to main/master branch           |
| `force_push_protected`      | 30              | Force push to any protected branch         |
| `workflow_failure_repeated` | 25              | CI/CD failing multiple times               |
| `workflow_failure`          | 15              | Single CI/CD failure                       |
| `bursty_issues`             | 20              | Unusual spike in issue creation            |
| `suspicious_commit_message` | 15              | Commit message contains sensitive keywords |
| `sensitive_file_change`     | 25              | Changes to .env, secrets, CI configs       |
| `secret_pattern_detected`   | 35              | Potential secret/credential exposure       |
| `mass_forking`              | 15              | User forking multiple repos rapidly        |
| `permission_escalation`     | 30              | New member added to repository             |
| `repo_made_public`          | 20              | Private repo made public                   |
| `release_without_review`    | 20              | Release with minimal description           |

### API Endpoints

- `GET /api/summary?since=TIMESTAMP&limit=50` - Fetch incident summaries
- `GET /api/stream` - Server-Sent Events stream for real-time updates
- `POST /api/ingest` - Control ingestion (start/stop polling, generate synthetic data)
- `GET /api/health` - System health and status

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- GitHub Personal Access Token (for real data)
- OpenAI API Key (for AI summarization)

### Installation

```bash
# Clone the repository
git clone https://github.com/ysadamt/conway-ai.git
cd conway-ai

# Install dependencies
npm install

# Copy environment variables
cp .env.example .env.local

# Edit .env.local with your API keys
# GITHUB_TOKEN=ghp_xxxxx
# OPENAI_API_KEY=sk-xxxxx

# Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the dashboard.

### Testing with Synthetic Data

If you don't have API keys or want to test immediately:

1. Open the app at `http://localhost:3000`
2. Click the ⚙️ Settings icon in the bottom status bar
3. Click "Generate Test Incidents" to create sample data

## 🔧 Configuration

### Environment Variables

| Variable         | Required | Description                                        |
| ---------------- | -------- | -------------------------------------------------- |
| `GITHUB_TOKEN`   | Yes\*    | GitHub PAT for API access (5000 req/hr)            |
| `OPENAI_API_KEY` | Yes\*    | OpenAI API key for summarization                   |
| `DATABASE_PATH`  | No       | SQLite database path (default: `./data/conway.db`) |

\*Required for production; synthetic data works without them.

### Rate Limiting

The system implements exponential backoff with jitter:

- Base interval: 15 seconds between polls
- Respects GitHub's X-RateLimit headers
- Automatic backoff on 403/429 responses
- Maximum backoff: 60 seconds

## 📦 Deployment

### Fly.io (Recommended)

```bash
# Install Fly CLI
curl -L https://fly.io/install.sh | sh

# Login to Fly
fly auth login

# Create app and volume
fly launch --no-deploy
fly volumes create conway_data --size 1

# Set secrets
fly secrets set GITHUB_TOKEN=ghp_xxxxx OPENAI_API_KEY=sk-xxxxx

# Deploy
fly deploy
```

### Docker

```bash
# Build image
docker build -t conway-ai .

# Run container
docker run -p 3000:3000 \
  -e GITHUB_TOKEN=ghp_xxxxx \
  -e OPENAI_API_KEY=sk-xxxxx \
  -v conway_data:/app/data \
  conway-ai
```

## 🧪 Testing

```bash
# Run linter
npm run lint

# Type checking
npx tsc --noEmit

# Test API endpoints
curl http://localhost:3000/api/health
curl http://localhost:3000/api/summary?limit=10
```

## 🛠️ Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Database**: SQLite (better-sqlite3)
- **Queue**: In-memory (Redis-ready architecture)
- **AI**: OpenAI GPT-4o-mini
- **UI**: React 19, Tailwind CSS, Framer Motion
- **Icons**: Phosphor Icons

## 📁 Project Structure

```
conway-ai/
├── app/
│   ├── api/
│   │   ├── health/route.ts    # Health check endpoint
│   │   ├── ingest/route.ts    # Ingestion control
│   │   ├── stream/route.ts    # SSE endpoint
│   │   └── summary/route.ts   # Summary endpoint
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── IncidentCard.tsx       # Individual incident display
│   ├── IncidentFeed.tsx       # Live incident list
│   ├── StatusBar.tsx          # System status & controls
│   └── ThreatDashboard.tsx    # Aggregate threat metrics
├── hooks/
│   └── useIncidents.ts        # Real-time incident hook
├── lib/
│   ├── db.ts                  # SQLite operations
│   ├── github.ts              # GitHub API client
│   ├── ingest.ts              # Event ingestion
│   ├── patterns.ts            # Pattern detection engine
│   ├── queue.ts               # Message queue & SSE
│   ├── summarizer.ts          # AI summarization
│   └── types.ts               # TypeScript types
├── Dockerfile
├── fly.toml
└── README.md
```

## 🔒 Security Considerations

- API tokens are never logged or exposed to the frontend
- Rate limit state is tracked to prevent abuse
- SQLite WAL mode for safe concurrent access
- Input validation on all API endpoints
- Secrets stored in environment variables only

## 📝 License

MIT
