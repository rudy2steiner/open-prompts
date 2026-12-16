CREATE TABLE p_email_codes (
  email TEXT PRIMARY KEY NOT NULL,
  digest TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX p_email_codes_expiry ON p_email_codes(expires);
