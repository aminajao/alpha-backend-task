# Implementation Notes

## Part A — FastAPI/Python: Briefing Report Generator

### Schema Design

I used three tables rather than storing key points, risks, and metrics as JSON arrays in a single column. This keeps the data normalized and query-friendly:

- **`briefings`** — scalar fields + lifecycle state (`status`, `generated_at`, `html_content`)
- **`briefing_points`** — both key points and risks share this table, differentiated by a `point_type` enum (`key_point` | `risk`). A `display_order` column preserves insertion order for rendering.
- **`briefing_metrics`** — a `UNIQUE(briefing_id, name)` constraint enforces the uniqueness rule at the database level, not just application level.

I stored the rendered `html_content` on the `briefings` row rather than re-rendering on every `GET /html` request. This separates the generate step from the fetch step and makes the HTML endpoint a cheap read.

### Validation

Cross-field rules (minimum 2 key points, minimum 1 risk, unique metric names) live in a Pydantic `@model_validator`. This keeps them in the schema layer where FastAPI will return a standard 422 response, rather than scattering them across the service.

Ticker normalization (uppercase) is applied in the service, following the pattern already used by `sample_item_service.py` for name stripping.

### Formatter / View Model Layer

`BriefingReportFormatter` transforms ORM objects into a `BriefingViewModel` dataclass before Jinja2 rendering. This decouples the template from SQLAlchemy internals — the template only sees plain strings and lists, never ORM attributes. It also handles display-specific concerns: sorting points by `display_order`, separating `key_point` from `risk` type points, and formatting the timestamp for display.

The existing `ReportFormatter` Jinja2 wrapper (already in the starter) is reused directly. No new template engine setup was needed.

### Status Lifecycle

`draft` → `generated`. Attempting to fetch HTML from a `draft` briefing returns a `409 Conflict` with a descriptive message, not a 404, because the resource exists — it just isn't ready.

---

## Part B — NestJS/TypeScript: Candidate Document Intake + Summary Workflow

### Schema Design

`candidate_documents` and `candidate_summaries` both carry a `workspace_id` column. This is a denormalization (workspace could be derived through `sample_candidates.workspace_id`), but it allows every access-control query to filter on `(candidate_id, workspace_id)` without a join. Both tables have composite indexes on these two columns.

`strengths` and `concerns` are stored as `jsonb` (arrays of strings), which avoids a third junction table for what are essentially unordered string lists.

`recommended_decision` is stored as a `varchar(60)`. A PostgreSQL enum would be more correct, but it requires extra DDL for migrations and makes future enum value additions require a migration. A constrained varchar with application-level validation is simpler.

### Queue / Worker Pattern

The `QueueService` is an in-memory append-only log — it has no consumer. The `SummaryWorker` runs a `setInterval` polling loop started in `onModuleInit`. It maintains a `Set<string>` of processed job IDs and marks each job as processed *before* the async work begins, preventing double-processing if a poll tick fires before the previous job resolves.

Status transitions: `pending` (on enqueue) → `completed` (on success) or `failed` (on error). The `errorMessage` field captures the failure reason so it's visible via the API without needing log access.

### Access Control

Access control uses the `workspaceId` from the authenticated user (extracted by `FakeAuthGuard` from the `x-workspace-id` header). Every service method validates that the target `candidateId` belongs to the caller's workspace before proceeding. On mismatch, a `NotFoundException` (404) is returned rather than a 403, to avoid leaking the existence of resources in other workspaces.

### LLM Provider

`GeminiSummarizationProvider` uses the `@google/generative-ai` SDK with `gemini-1.5-flash` (available on the free tier). The `responseMimeType: 'application/json'` generation config asks Gemini to return structured JSON directly, rather than parsing JSON embedded in markdown.

The response is validated before saving — if Gemini returns malformed output, the worker catches the error and marks the summary as `failed` rather than crashing or saving invalid data.

`LlmModule` conditionally injects the real or fake provider based on whether `GEMINI_API_KEY` is set at module load time. Tests always inject `FakeSummarizationProvider` directly, with no real API calls.

---

## What I Would Improve With More Time

**Python service:**
- Add `GET /briefings` (list) endpoint with pagination
- Support updating a briefing before generation
- Move `html_content` storage to a separate object store (S3/local files) and store a reference — large HTML blobs in the DB row aren't ideal
- Add request logging middleware

**TypeScript service:**
- Replace the `setInterval` polling worker with a proper queue backend (BullMQ + Redis) for reliability across restarts and multiple instances
- Add a `GET /candidates/:id/documents` endpoint
- Store file content to disk or an object store rather than in the DB; `storageKey` already models this — the implementation would write the file and store the key
- Add pagination to `listSummaries`
- E2E tests with a test database rather than only unit tests with mocked repositories
