from dataclasses import dataclass, field
from datetime import timezone

from app.services.report_formatter import ReportFormatter


@dataclass
class MetricViewModel:
    name: str
    value: str


@dataclass
class BriefingViewModel:
    title: str
    company_name: str
    ticker: str
    sector: str | None
    analyst_name: str
    summary: str
    recommendation: str
    key_points: list[str]
    risks: list[str]
    metrics: list[MetricViewModel]
    generated_at: str
    created_at: str


class BriefingReportFormatter:
    """Transforms a Briefing ORM object into a template-ready view model and renders HTML."""

    _formatter = ReportFormatter()

    def build_view_model(self, briefing: "Briefing") -> BriefingViewModel:  # type: ignore[name-defined]
        key_points = [
            p.content
            for p in sorted(
                (p for p in briefing.points if p.point_type == "key_point"),
                key=lambda p: p.display_order,
            )
        ]
        risks = [
            p.content
            for p in sorted(
                (p for p in briefing.points if p.point_type == "risk"),
                key=lambda p: p.display_order,
            )
        ]
        metrics = [
            MetricViewModel(name=m.name, value=m.value)
            for m in briefing.metrics
        ]

        if briefing.generated_at is not None:
            ts = briefing.generated_at.astimezone(timezone.utc)
            generated_at_str = ts.strftime("%d %B %Y, %H:%M UTC")
        else:
            generated_at_str = ReportFormatter.generated_timestamp()

        created_at_str = briefing.created_at.astimezone(timezone.utc).strftime("%d %B %Y")

        return BriefingViewModel(
            title=f"Briefing Report — {briefing.company_name} ({briefing.ticker})",
            company_name=briefing.company_name,
            ticker=briefing.ticker,
            sector=briefing.sector,
            analyst_name=briefing.analyst_name,
            summary=briefing.summary,
            recommendation=briefing.recommendation,
            key_points=key_points,
            risks=risks,
            metrics=metrics,
            generated_at=generated_at_str,
            created_at=created_at_str,
        )

    def render(self, briefing: "Briefing") -> str:  # type: ignore[name-defined]
        vm = self.build_view_model(briefing)
        return self._formatter._env.get_template("briefing_report.html").render(briefing=vm)
