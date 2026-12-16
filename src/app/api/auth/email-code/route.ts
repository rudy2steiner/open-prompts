import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getDb } from '~/db/client';
import { eq } from 'drizzle-orm';
import { users } from '~/db/schema';
import { issueCode, normalizeEmail } from '~/lib/auth/email-code';
import { isAdminEmail } from '~/lib/auth/session';

type Mailer = { send(message: { from: string; to: string; subject: string; text: string }): Promise<unknown> };

export async function POST(request: Request) {
  const db = getDb();
  const secret = process.env.NEXTAUTH_SECRET;
  if (!db || !secret) return new Response(null, { status: 503 });
  const { EMAIL, AUTH_LIMIT } = getCloudflareContext().env as unknown as {
    EMAIL?: Mailer;
    AUTH_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  };
  if (!EMAIL || !AUTH_LIMIT) return new Response(null, { status: 503 });
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const purpose = body?.purpose;
  if (!email || (purpose !== 'register' && purpose !== 'reset') ||
      !request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response(null, { status: 400 });
  }
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await AUTH_LIMIT.limit({ key: 'mail:' + ip })).success) return new Response(null, { status: 429 });
  try {
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
    if (isAdminEmail(email) || (purpose === 'reset' && !existing)) return new Response(null, { status: 204 });
    const sent = await issueCode(db, email, secret, purpose, async code => {
      const zh = body.locale === 'zh';
      const reset = purpose === 'reset';
      const action = zh ? (reset ? '重置密码' : '注册') : (reset ? 'password reset' : 'sign-up');
      await EMAIL.send({
        from: 'noreply@auth.open-prompts.com', to: email,
        subject: zh ? `Open Prompts ${action}验证码` : `Open Prompts ${action} code`,
        text: zh ? `你的${action}验证码是 ${code}，5 分钟内有效。请勿分享，如非本人操作请忽略。`
          : `Your ${action} code is ${code}. It expires in 5 minutes. Do not share it. Ignore this email if you did not request it.`,
      });
    });
    return new Response(null, { status: sent ? 204 : 429 });
  } catch (error) {
    console.error('[email-code] delivery failed', error instanceof Error ? error.name : 'unknown');
    return new Response(null, { status: 503 });
  }
}
