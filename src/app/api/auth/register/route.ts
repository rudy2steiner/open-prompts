import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { users } from '~/db/schema';

import { consumeCode, normalizeEmail } from '~/lib/auth/email-code';
import { isAdminEmail } from '~/lib/auth/session';

export async function POST(request: Request) {
  const db = getDb();
  const secret = process.env.NEXTAUTH_SECRET;
  if (!db || !secret) return new Response(null, { status: 503 });
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const { action, code, password } = body ?? {};
  const invalid = () => new Response(null, { status: 400 });
  if (!email || isAdminEmail(email) || typeof code !== 'string' ||
      !['register', 'reset', 'ticket'].includes(action)) return invalid();

  if (action !== 'reset' && (typeof password !== 'string' || password.length < 8 ||
      new TextEncoder().encode(password).length > 72)) return new Response(null, { status: 422 });
  const receipt = await consumeCode(db, email, code, secret, action);
  if (!receipt) return invalid();
  if (action === 'reset') return NextResponse.json({ ticket: receipt }, { headers: { 'Cache-Control': 'no-store' } });

  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date();
  if (action === 'register') {
    const [created] = await db.insert(users).values({ email, passwordHash, emailVerified: now })
      .onConflictDoNothing({ target: users.email }).returning({ id: users.id });
    if (!created) return new Response(null, { status: 409 });
  } else {
    const [updated] = await db.update(users).set({ passwordHash, emailVerified: now, updatedAt: now })
      .where(eq(users.email, email)).returning({ id: users.id });
    if (!updated) return invalid();
  }
  return new Response(null, { status: 204 });
}
