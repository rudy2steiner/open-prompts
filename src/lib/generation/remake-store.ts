import { sql } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { REMAKE_ATTEMPT_CAP, REMAKE_CAP, REMAKE_HOLD_MS, type RemakeTemplate } from './remake-campaign';

export async function reserveRemake(ownerId: string, attemptId: string, template: RemakeTemplate, visitor: string | null, now = Date.now(), db = getDb()) {
  if (!db) return 'unavailable' as const;
  const deadline = now - REMAKE_HOLD_MS;
  await db.run(sql`
    UPDATE p_remake_claims SET status = 'failed'
    WHERE status = 'pending' AND updated_at <= ${deadline}
  `);
  const result = await db.run(sql`
    INSERT OR IGNORE INTO p_remake_claims (owner_id, attempt_id, template, visitor, status, updated_at)
    SELECT ${ownerId}, ${attemptId}, ${template}, ${visitor}, 'pending', ${now}
    WHERE (SELECT COUNT(*) FROM p_remake_claims
      WHERE status = 'succeeded' OR (status = 'pending' AND updated_at > ${deadline})) < ${REMAKE_CAP}
      AND (SELECT COUNT(*) FROM p_remake_claims) < ${REMAKE_ATTEMPT_CAP}
  `);
  return result.meta.changes === 1 ? 'reserved' as const : 'unavailable' as const;
}

export async function bindRemakeJob(ownerId: string, attemptId: string, jobId: string) {
  const result = await getDb()?.run(sql`
    UPDATE p_remake_claims SET provider_job_id = ${jobId}
    WHERE owner_id = ${ownerId} AND attempt_id = ${attemptId} AND status = 'pending'
  `);
  return result?.meta.changes === 1;
}

export function readRemakeJob(ownerId: string, attemptId: string, jobId: string) {
  return getDb()?.get<{ status: string }>(sql`
    SELECT status FROM p_remake_claims
    WHERE owner_id = ${ownerId} AND attempt_id = ${attemptId} AND provider_job_id = ${jobId}
  `);
}

export async function settleRemake(
  ownerId: string,
  attemptId: string,
  status: 'succeeded' | 'failed',
  { now = Date.now(), db = getDb(), providerJobId }: { now?: number; db?: ReturnType<typeof getDb>; providerJobId?: string } = {},
) {
  const result = await db?.run(sql`
    UPDATE p_remake_claims SET status = ${status}, updated_at = ${now},
      provider_job_id = COALESCE(${providerJobId ?? null}, provider_job_id)
    WHERE owner_id = ${ownerId} AND attempt_id = ${attemptId} AND status = 'pending'
      AND ( ${status} = 'failed' OR updated_at > ${now - REMAKE_HOLD_MS} )
  `);
  return result?.meta.changes === 1;
}
