from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import Briefing, BriefingMetric, BriefingPoint  # noqa: F401 — registers tables


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    testing_session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

    Base.metadata.create_all(bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = testing_session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


VALID_PAYLOAD: dict = {
    "company_name": "Acme Holdings",
    "ticker": "acme",
    "sector": "Industrial Technology",
    "analyst_name": "Jane Doe",
    "summary": "Acme is benefiting from strong enterprise demand.",
    "recommendation": "Monitor for margin expansion before increasing exposure.",
    "key_points": [
        "Revenue grew 18% year-over-year.",
        "Management raised full-year guidance.",
    ],
    "risks": [
        "Top two customers account for 41% of total revenue.",
    ],
    "metrics": [
        {"name": "Revenue Growth", "value": "18%"},
        {"name": "P/E Ratio", "value": "28.1x"},
    ],
}


def test_create_briefing_success(client: TestClient) -> None:
    resp = client.post("/briefings", json=VALID_PAYLOAD)
    assert resp.status_code == 201
    data = resp.json()
    assert data["company_name"] == "Acme Holdings"
    assert data["status"] == "draft"
    assert data["generated_at"] is None
    assert len(data["points"]) == 3  # 2 key_points + 1 risk
    assert len(data["metrics"]) == 2


def test_ticker_normalized_to_uppercase(client: TestClient) -> None:
    resp = client.post("/briefings", json=VALID_PAYLOAD)
    assert resp.status_code == 201
    assert resp.json()["ticker"] == "ACME"


def test_create_missing_company_name(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD}
    del payload["company_name"]
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422


def test_create_missing_summary(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD}
    del payload["summary"]
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422


def test_create_missing_recommendation(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD}
    del payload["recommendation"]
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422


def test_create_too_few_key_points(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "key_points": ["Only one point."]}
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422
    assert "key_points" in resp.text.lower() or "2" in resp.text


def test_create_no_risks(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "risks": []}
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422


def test_create_duplicate_metric_names(client: TestClient) -> None:
    payload = {
        **VALID_PAYLOAD,
        "metrics": [
            {"name": "Revenue Growth", "value": "18%"},
            {"name": "Revenue Growth", "value": "22%"},
        ],
    }
    resp = client.post("/briefings", json=payload)
    assert resp.status_code == 422


def test_get_briefing(client: TestClient) -> None:
    create_resp = client.post("/briefings", json=VALID_PAYLOAD)
    assert create_resp.status_code == 201
    briefing_id = create_resp.json()["id"]

    get_resp = client.get(f"/briefings/{briefing_id}")
    assert get_resp.status_code == 200
    data = get_resp.json()
    assert data["id"] == briefing_id
    assert data["company_name"] == "Acme Holdings"
    assert data["ticker"] == "ACME"


def test_get_briefing_not_found(client: TestClient) -> None:
    resp = client.get("/briefings/99999")
    assert resp.status_code == 404


def test_generate_briefing_transitions_status(client: TestClient) -> None:
    create_resp = client.post("/briefings", json=VALID_PAYLOAD)
    briefing_id = create_resp.json()["id"]
    assert create_resp.json()["status"] == "draft"

    gen_resp = client.post(f"/briefings/{briefing_id}/generate")
    assert gen_resp.status_code == 200
    data = gen_resp.json()
    assert data["status"] == "generated"
    assert data["generated_at"] is not None


def test_html_before_generate_returns_409(client: TestClient) -> None:
    create_resp = client.post("/briefings", json=VALID_PAYLOAD)
    briefing_id = create_resp.json()["id"]

    html_resp = client.get(f"/briefings/{briefing_id}/html")
    assert html_resp.status_code == 409


def test_html_after_generate_returns_html(client: TestClient) -> None:
    create_resp = client.post("/briefings", json=VALID_PAYLOAD)
    briefing_id = create_resp.json()["id"]

    client.post(f"/briefings/{briefing_id}/generate")

    html_resp = client.get(f"/briefings/{briefing_id}/html")
    assert html_resp.status_code == 200
    assert "text/html" in html_resp.headers["content-type"]
    assert "Acme Holdings" in html_resp.text
    assert "ACME" in html_resp.text
    assert "Jane Doe" in html_resp.text
