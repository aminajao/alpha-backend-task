# InsightOps Python Service Starter

FastAPI starter service for the backend assessment.

This service includes:

- FastAPI app bootstrap and health endpoint
- SQLAlchemy wiring
- Manual SQL migration runner
- One small `sample_items` example feature
- Jinja template wiring with a minimal base template
- Pytest setup
- **Briefing Report Generator** — full CRUD + HTML generation endpoint

## Prerequisites

- Python 3.12
- PostgreSQL running from repository root:

```bash
docker compose up -d postgres
```

## Setup

```bash
cd python-service
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

## Environment

`.env.example` includes:

- `DATABASE_URL`
- `APP_ENV`
- `APP_PORT`

## Run Migrations (Manual SQL Runner)

Apply pending migrations:

```bash
cd python-service
source .venv/bin/activate
python -m app.db.run_migrations up
```

Roll back the latest migration:

```bash
cd python-service
source .venv/bin/activate
python -m app.db.run_migrations down --steps 1
```

How it works:

- SQL files live in `python-service/db/migrations/`
- A `schema_migrations` table tracks applied filenames
- Up files are applied in sorted filename order (`*.sql` or `*.up.sql`)
- Rollback uses a paired `*.down.sql` file for each applied migration
- Applied migration files are skipped on subsequent runs

## Run Service

```bash
cd python-service
source .venv/bin/activate
python -m uvicorn app.main:app --reload --port 8000
```

## Run Tests

```bash
cd python-service
source .venv/bin/activate
python -m pytest
```

## Briefing API

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/briefings` | Create a briefing (returns 201) |
| `GET` | `/briefings/{id}` | Retrieve stored briefing data |
| `POST` | `/briefings/{id}/generate` | Render the HTML report and mark as generated |
| `GET` | `/briefings/{id}/html` | Return rendered HTML (409 if not generated yet) |

**Example request:**

```bash
curl -X POST http://localhost:8000/briefings \
  -H "Content-Type: application/json" \
  -d '{
    "company_name": "Acme Holdings",
    "ticker": "ACME",
    "sector": "Industrial Technology",
    "analyst_name": "Jane Doe",
    "summary": "Acme is benefiting from strong enterprise demand.",
    "recommendation": "Monitor before increasing exposure.",
    "key_points": ["Revenue grew 18% YoY.", "Guidance raised."],
    "risks": ["Customer concentration is high."],
    "metrics": [{"name": "P/E Ratio", "value": "28.1x"}]
  }'
```

## Project Layout

- `app/main.py`: FastAPI bootstrap and router wiring
- `app/config.py`: environment config
- `app/db/`: SQLAlchemy session management and migration runner
- `db/migrations/`: SQL migration files
- `app/models/`: ORM models (`Briefing`, `BriefingPoint`, `BriefingMetric`, `SampleItem`)
- `app/schemas/`: Pydantic request/response schemas
- `app/services/`: service-layer logic, `briefing_service.py`, `briefing_formatter.py`
- `app/api/`: route handlers (`briefings.py`, `sample_items.py`, `health.py`)
- `app/templates/`: Jinja templates (`briefing_report.html`, `base.html`)
- `tests/`: test suite
