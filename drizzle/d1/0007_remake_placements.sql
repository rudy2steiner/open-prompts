CREATE TABLE p_remake_placements (
  campaign_start INTEGER NOT NULL,
  placement TEXT NOT NULL CHECK (placement IN ('banner', 'detail')),
  visitor TEXT NOT NULL,
  exposed_at INTEGER NOT NULL,
  clicked_at INTEGER,
  PRIMARY KEY (campaign_start, placement, visitor)
);
