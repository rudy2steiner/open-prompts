CREATE TABLE p_remake_claims (
  owner_id TEXT NOT NULL REFERENCES p_users(id),
  attempt_id TEXT PRIMARY KEY NOT NULL,
  template TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
  provider_job_id TEXT,
  updated_at INTEGER NOT NULL
);

CREATE INDEX p_remake_claims_status_idx ON p_remake_claims(status, updated_at);
CREATE UNIQUE INDEX p_remake_claims_active_owner_idx ON p_remake_claims(owner_id)
  WHERE status IN ('pending', 'succeeded');

CREATE TABLE p_remake_events (
  visitor TEXT NOT NULL,
  template TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('impression', 'start', 'buy')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (visitor, template, stage)
);
