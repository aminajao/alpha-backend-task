from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.briefing import Briefing, BriefingMetric, BriefingPoint
from app.schemas.briefing import BriefingCreate


def _get_with_relations(db: Session, briefing_id: int) -> Briefing:
    """Load a briefing with its points and metrics eagerly."""
    result = db.scalars(
        select(Briefing)
        .where(Briefing.id == briefing_id)
        .options(
            selectinload(Briefing.points),
            selectinload(Briefing.metrics),
        )
    ).first()
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Briefing not found")
    return result


def create_briefing(db: Session, payload: BriefingCreate) -> Briefing:
    briefing = Briefing(
        company_name=payload.company_name.strip(),
        ticker=payload.ticker.strip().upper(),
        sector=payload.sector.strip() if payload.sector else None,
        analyst_name=payload.analyst_name.strip(),
        summary=payload.summary.strip(),
        recommendation=payload.recommendation.strip(),
        status="draft",
    )
    db.add(briefing)
    db.flush()  # get the PK before inserting children

    for i, content in enumerate(payload.key_points):
        db.add(BriefingPoint(
            briefing_id=briefing.id,
            point_type="key_point",
            content=content.strip(),
            display_order=i,
        ))

    for i, content in enumerate(payload.risks):
        db.add(BriefingPoint(
            briefing_id=briefing.id,
            point_type="risk",
            content=content.strip(),
            display_order=i,
        ))

    if payload.metrics:
        for metric in payload.metrics:
            db.add(BriefingMetric(
                briefing_id=briefing.id,
                name=metric.name.strip(),
                value=metric.value.strip(),
            ))

    db.commit()
    db.refresh(briefing)
    return _get_with_relations(db, briefing.id)


def get_briefing(db: Session, briefing_id: int) -> Briefing:
    return _get_with_relations(db, briefing_id)


def generate_briefing(db: Session, briefing_id: int) -> Briefing:
    from app.services.briefing_formatter import BriefingReportFormatter  # avoid circular at module level

    briefing = _get_with_relations(db, briefing_id)

    formatter = BriefingReportFormatter()
    html = formatter.render(briefing)

    briefing.html_content = html
    briefing.status = "generated"
    briefing.generated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(briefing)
    return _get_with_relations(db, briefing.id)


def get_briefing_html(db: Session, briefing_id: int) -> Briefing:
    briefing = _get_with_relations(db, briefing_id)
    if briefing.status != "generated":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Report has not been generated yet. Call POST /briefings/{id}/generate first.",
        )
    return briefing
