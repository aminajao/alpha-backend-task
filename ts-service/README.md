# TalentFlow TypeScript Service Starter

NestJS starter service for the backend assessment.

This service includes:

- Nest bootstrap with global validation
- TypeORM + migration setup
- Fake auth context (`x-user-id`, `x-workspace-id`)
- Tiny workspace-scoped sample module
- Queue abstraction module
- LLM provider abstraction (Gemini real provider + fake for tests)
- Jest test setup
- **Candidate Document Intake** — upload and store candidate documents
- **Async Summary Generation** — queue-based LLM summarization workflow

## Prerequisites

- Node.js 22+
- npm
- PostgreSQL running from repository root:

```bash
docker compose up -d postgres
```

## Setup

```bash
cd ts-service
npm install
cp .env.example .env
```

## Environment

- `PORT`
- `DATABASE_URL`
- `NODE_ENV`
- `GEMINI_API_KEY` (leave blank unless implementing a real provider)

Do not commit API keys or secrets.

Candidates may create a free Gemini API key through Google AI Studio for the full assessment implementation.

## Run Migrations

```bash
cd ts-service
npm run migration:run
```

## Run Service

```bash
cd ts-service
npm run start:dev
```

## Run Tests

```bash
cd ts-service
npm test
npm run test:e2e
```

## Fake Auth Headers

Sample endpoints in this starter are protected by a fake local auth guard.
Include these headers in requests:

- `x-user-id`: any non-empty string (example: `user-1`)
- `x-workspace-id`: workspace identifier used for scoping (example: `workspace-1`)

## Candidate Documents & Summaries API

All endpoints require `x-user-id` and `x-workspace-id` headers. Candidates are scoped to the authenticated workspace.

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/candidates/:candidateId/documents` | Upload a candidate document (201) |
| `POST` | `/candidates/:candidateId/summaries/generate` | Queue async LLM summary generation (202) |
| `GET` | `/candidates/:candidateId/summaries` | List summaries for a candidate |
| `GET` | `/candidates/:candidateId/summaries/:summaryId` | Get a single summary |

**Example workflow:**

```bash
# 1. Create a candidate (via sample module)
curl -X POST http://localhost:3000/sample/candidates \
  -H "x-user-id: u1" -H "x-workspace-id: w1" \
  -H "Content-Type: application/json" \
  -d '{"fullName": "Ada Lovelace", "email": "ada@example.com"}'

# 2. Upload a document
curl -X POST http://localhost:3000/candidates/<candidateId>/documents \
  -H "x-user-id: u1" -H "x-workspace-id: w1" \
  -H "Content-Type: application/json" \
  -d '{"documentType":"resume","fileName":"cv.txt","storageKey":"uploads/u1/cv.txt","rawText":"..."}'

# 3. Request summary generation (returns 202 immediately)
curl -X POST http://localhost:3000/candidates/<candidateId>/summaries/generate \
  -H "x-user-id: u1" -H "x-workspace-id: w1"

# 4. Poll for result (worker processes within ~1 second)
curl http://localhost:3000/candidates/<candidateId>/summaries \
  -H "x-user-id: u1" -H "x-workspace-id: w1"
```

## LLM Provider

By default (no `GEMINI_API_KEY`), the service uses `FakeSummarizationProvider` which returns deterministic mock data. Set `GEMINI_API_KEY` in `.env` to enable the real Gemini 1.5 Flash provider.

Get a free key at [Google AI Studio](https://aistudio.google.com).

## Layout Highlights

- `src/auth/`: fake auth guard, user decorator, auth types
- `src/entities/`: entities (`SampleCandidate`, `SampleWorkspace`, `CandidateDocument`, `CandidateSummary`)
- `src/sample/`: tiny example module (controller/service/dto)
- `src/candidates/`: document + summary module (controller, service, worker, DTOs)
- `src/queue/`: in-memory queue abstraction
- `src/llm/`: provider interface, fake provider, Gemini provider
- `src/migrations/`: TypeORM migration files
