import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, lt, lte, sql } from 'drizzle-orm';
import type { Db } from '~/db/client';
import { emailCodes as codes } from '~/db/schema';

const lifetime = 300_000;
const cooldown = 60_000;

export function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9_+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

export type Purpose = 'register' | 'reset';
function digest(purpose: Purpose | 'ticket', email: string, code: string, secret: string) {
  return createHmac('sha256', secret).update(purpose + ':' + email + ':' + code).digest('hex');
}

export async function issueCode(db: Db, email: string, secret: string, purpose: Purpose, send: (code: string) => Promise<void>) {
  const code = randomInt(1_000_000).toString().padStart(6, '0');
  const now = Date.now();
  const values = { email, digest: digest(purpose, email, code, secret), expires: now + lifetime, attempts: 0 };
  await db.delete(codes).where(lte(codes.expires, now));
  const [reserved] = await db.insert(codes).values(values).onConflictDoUpdate({
    target: codes.email, set: values, setWhere: lte(codes.expires, now + lifetime - cooldown),
  }).returning();
  if (!reserved) return false;
  try {
    await send(code);
    return true;
  } catch (error) {
    await db.delete(codes).where(and(eq(codes.email, email), eq(codes.digest, values.digest), eq(codes.expires, values.expires)));
    throw error;
  }
}

// 重置密码先交换一次性凭证。验证码和凭证共用原始有效期。
export async function consumeCode(db: Db, email: string, code: string, secret: string, purpose: Purpose | 'ticket') {
  if (purpose === 'ticket' ? !/^[a-f0-9-]{36}$/.test(code) : !/^\d{6}$/.test(code)) return null;
  const candidate = digest(purpose, email, code, secret);
  const receipt = crypto.randomUUID();
  const next = digest('ticket', email, receipt, secret);
  const [row] = await db.update(codes).set({
    digest: sql`case when ${codes.digest} = ${candidate} then ${next} else ${codes.digest} end`,
    attempts: sql`case when ${codes.digest} = ${candidate} then ${purpose === 'reset' ? 0 : 5} else ${codes.attempts} + 1 end`,
  }).where(and(eq(codes.email, email), gt(codes.expires, Date.now()), lt(codes.attempts, 5))).returning();
  return row && timingSafeEqual(Buffer.from(row.digest), Buffer.from(next)) ? receipt : null;
}
