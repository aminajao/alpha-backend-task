CREATE TABLE briefings (
    id              SERIAL PRIMARY KEY,
    company_name    VARCHAR(200)    NOT NULL,
    ticker          VARCHAR(20)     NOT NULL,
    sector          VARCHAR(120),
    analyst_name    VARCHAR(120)    NOT NULL,
    summary         TEXT            NOT NULL,
    recommendation  TEXT            NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'draft',
    generated_at    TIMESTAMPTZ,
    html_content    TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

CREATE TABLE briefing_points (
    id              SERIAL PRIMARY KEY,
    briefing_id     INT             NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
    point_type      VARCHAR(20)     NOT NULL,
    content         TEXT            NOT NULL,
    display_order   INT             NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

CREATE INDEX idx_briefing_points_briefing_id ON briefing_points(briefing_id);

CREATE TABLE briefing_metrics (
    id              SERIAL PRIMARY KEY,
    briefing_id     INT             NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
    name            VARCHAR(120)    NOT NULL,
    value           VARCHAR(120)    NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    UNIQUE (briefing_id, name)
);

CREATE INDEX idx_briefing_metrics_briefing_id ON briefing_metrics(briefing_id);
