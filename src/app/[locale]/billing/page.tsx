import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { AccountBilling } from '~/components/billing/AccountBilling';
import { PurchaseConversion } from '~/components/billing/PurchaseConversion';
import { and, eq } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { orders } from '~/db/schema';
import { getAuthSession } from '~/lib/auth/session';
import { GUEST_COOKIE_NAME } from '~/lib/billing/guest';
import { settleLoginLedger } from '~/lib/billing/identity';
import { loadUserBilling, userBillingPage, userBillingTab } from '~/lib/billing/account-view';
import { buildPageMetadata, normalizeLocale } from '~/lib/seo/metadata';
import { buildLocaleHref } from '~/lib/op-locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  setRequestLocale(locale);
  return buildPageMetadata({ locale, path: '/billing', title: 'Billing', description: 'Your Open Prompts credits and subscription.', robots: { index: false, follow: false } });
}

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; page?: string; order?: string }> }) {
  const locale = normalizeLocale((await params).locale);
  setRequestLocale(locale);
  const query = await searchParams;
  const orderNo = typeof query.order === 'string' && /^[\w-]{1,80}$/.test(query.order) ? query.order : null;
  const session = await getAuthSession();
  if (!session?.user?.id) {
    const login = buildLocaleHref(locale, '/login');
    const callback = orderNo ? buildLocaleHref(locale, `/billing?order=${encodeURIComponent(orderNo)}`) : '';
    redirect(callback ? `${login}?callbackUrl=${encodeURIComponent(callback)}` : login);
  }
  const guest = (await cookies()).get(GUEST_COOKIE_NAME)?.value ?? null;
  await settleLoginLedger(session.user.id, guest);
  const tab = userBillingTab(query.tab);
  const page = userBillingPage(query.page);
  const [billing, returnedOrder] = await Promise.all([
    loadUserBilling(session.user.id, tab, page),
    orderNo ? getDb()?.select({ status: orders.status, plan: orders.productId }).from(orders)
      .where(and(eq(orders.orderNo, orderNo), eq(orders.ownerId, session.user.id))).get() : null,
  ]);
  return (
    <>
      {orderNo && returnedOrder ? <PurchaseConversion key={orderNo} orderNo={orderNo} {...returnedOrder} /> : null}
      <AccountBilling
        userId={session.user.id}
        locale={locale}
        tab={tab}
        page={page}
        summary={billing.summary}
        orders={billing.orders}
        credits={billing.credits}
        generations={billing.generations}
        hasNext={billing.hasNext}
      />
    </>
  );
}
