import { sql } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { isRemakeTemplate, REMAKE_TEMPLATES } from '~/lib/generation/remake-campaign';

export type RemakeReportRow = {
  template: string;
  impressions: number;
  starts: number;
  attempts: number;
  participants: number;
  completed: number;
  openaiCompleted: number;
  atlascloudCompleted: number;
  buyClicks: number;
  firstBuyers: number;
};

type PlacementStat = { placement: 'banner' | 'detail'; exposed: number; clicked: number };

export async function loadRemakePlacements() {
  const db = getDb();
  const start = Date.parse(process.env.PROMPT_TRIAL_START ?? '');
  if (!db || !Number.isFinite(start)) return null;
  try {
    return await db.all<PlacementStat>(sql`
      SELECT placement, COUNT(*) AS exposed, COUNT(clicked_at) AS clicked
      FROM p_remake_placements
      WHERE campaign_start = ${start}
      GROUP BY placement
    `);
  } catch (error) {
    console.error('[remake-placements]', error instanceof Error ? error.message : 'Unavailable');
    return null;
  }
}

export async function loadRemakeReport() {
  const db = getDb();
  if (!db) return null;
  try {
    const rows = await db.all<RemakeReportRow>(sql`
      WITH templates AS (
        SELECT template FROM p_remake_events
        UNION SELECT template FROM p_remake_claims
      ), events AS (
        SELECT template, SUM(stage = 'impression') AS impressions,
          SUM(stage = 'start') AS starts, SUM(stage = 'buy') AS buyClicks
        FROM p_remake_events GROUP BY template
      ), first_payment AS (
        SELECT owner_id, MIN(paid_at) AS paid_at FROM p_orders
        WHERE status = 'paid' AND paid_at IS NOT NULL GROUP BY owner_id
      ), trials AS (
        SELECT c.template, COUNT(*) AS attempts, COUNT(DISTINCT c.owner_id) AS participants,
          SUM(c.status = 'succeeded') AS completed,
          SUM(CASE WHEN c.status = 'succeeded' AND c.provider_job_id LIKE 'openai:%' THEN 1 ELSE 0 END) AS openaiCompleted,
          SUM(CASE WHEN c.status = 'succeeded' AND c.provider_job_id LIKE 'atlascloud:%' THEN 1 ELSE 0 END) AS atlascloudCompleted,
          COUNT(p.owner_id) AS firstBuyers
        FROM p_remake_claims c
        LEFT JOIN first_payment p ON c.status = 'succeeded' AND p.owner_id = c.owner_id
          AND p.paid_at >= c.updated_at AND p.paid_at < c.updated_at + 604800000
        GROUP BY c.template
      )
      SELECT t.template, COALESCE(e.impressions, 0) AS impressions,
        COALESCE(e.starts, 0) AS starts, COALESCE(e.buyClicks, 0) AS buyClicks,
        COALESCE(r.attempts, 0) AS attempts, COALESCE(r.participants, 0) AS participants,
        COALESCE(r.completed, 0) AS completed, COALESCE(r.firstBuyers, 0) AS firstBuyers,
        COALESCE(r.openaiCompleted, 0) AS openaiCompleted, COALESCE(r.atlascloudCompleted, 0) AS atlascloudCompleted
      FROM templates t
      LEFT JOIN events e ON t.template = e.template
      LEFT JOIN trials r ON t.template = r.template
      WHERE COALESCE(e.starts, 0) > 0 OR COALESCE(e.buyClicks, 0) > 0 OR COALESCE(r.attempts, 0) > 0
      ORDER BY participants DESC, impressions DESC, t.template
    `);
    return rows.map(row => ({
      ...row,
      title: isRemakeTemplate(row.template) ? REMAKE_TEMPLATES[row.template].title : row.template,
    }));
  } catch (error) {
    console.error('[remake-report]', error instanceof Error ? error.message : 'Unavailable');
    return null;
  }
}
