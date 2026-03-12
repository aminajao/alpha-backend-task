from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class MetricCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    value: str = Field(min_length=1, max_length=120)


class MetricRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    value: str


class BriefingPointRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    point_type: str
    content: str
    display_order: int


class BriefingCreate(BaseModel):
    company_name: str = Field(min_length=1, max_length=200)
    ticker: str = Field(min_length=1, max_length=20)
    sector: str | None = Field(default=None, max_length=120)
    analyst_name: str = Field(min_length=1, max_length=120)
    summary: str = Field(min_length=1)
    recommendation: str = Field(min_length=1)
    key_points: list[str] = Field(min_length=1)
    risks: list[str] = Field(min_length=1)
    metrics: list[MetricCreate] | None = Field(default=None)

    @model_validator(mode="after")
    def validate_content(self) -> "BriefingCreate":
        if len(self.key_points) < 2:
            raise ValueError("at least 2 key_points are required")
        if len(self.risks) < 1:
            raise ValueError("at least 1 risk is required")
        if self.metrics:
            names = [m.name.strip().lower() for m in self.metrics]
            if len(names) != len(set(names)):
                raise ValueError("metric names must be unique within a briefing")
        return self


class BriefingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_name: str
    ticker: str
    sector: str | None
    analyst_name: str
    summary: str
    recommendation: str
    status: str
    generated_at: datetime | None
    created_at: datetime
    points: list[BriefingPointRead]
    metrics: list[MetricRead]
