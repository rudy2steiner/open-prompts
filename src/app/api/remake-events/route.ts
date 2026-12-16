import { sql } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { isRemakeTemplate, remakeCampaignActive, remakeVisitorId } from '~/lib/generation/remake-campaign';

export async function POST(request: Request) {
  const start = process.env.PROMPT_TRIAL_START;
  if (!remakeCampaignActive(start)) return new Response(null, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const { visitor, template, stage, placement } = await request.json().catch(() => null) ?? {};
  const visitorId = remakeVisitorId(visitor);
  if (placement !== undefined) {
    if (!visitorId || (placement !== 'banner' && placement !== 'detail') || (stage !== 'impression' && stage !== 'click')) {
      return new Response(null, { status: 400 });
    }
    const db = getDb();
    if (!db) return new Response(null, { status: 503 });
    const now = Date.now();
    await db.run(sql`
      INSERT INTO p_remake_placements (campaign_start, placement, visitor, exposed_at, clicked_at)
      VALUES (${Date.parse(start!)}, ${placement}, ${visitorId}, ${now}, ${stage === 'click' ? now : null})
      ON CONFLICT (campaign_start, placement, visitor) DO UPDATE
      SET clicked_at = excluded.clicked_at
      WHERE p_remake_placements.clicked_at IS NULL AND excluded.clicked_at IS NOT NULL
    `);
    return new Response(null, { status: 204 });
  }
  if (!isRemakeTemplate(template) || !['impression', 'start', 'buy'].includes(stage) || !visitorId) {
    return new Response(null, { status: 400 });
  }
  const db = getDb();
  if (!db) return new Response(null, { status: 503 });
  await db.run(sql`
    INSERT OR IGNORE INTO p_remake_events (visitor, template, stage, created_at)
    VALUES (${visitorId}, ${template}, ${stage}, ${Date.now()})
  `);
  return new Response(null, { status: 204 });
}
