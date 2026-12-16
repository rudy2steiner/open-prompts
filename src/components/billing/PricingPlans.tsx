'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { signIn, useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { queuePricingClick } from '~/lib/analytics/events';
import { PAGEVIEW_EVENTS, trackPageviewEvent } from '~/lib/analytics/pageview';
import { checkoutQuote, PURCHASABLE_PLANS, savingsVersusStarter, type PaymentMethod, type PurchasablePlan } from '~/lib/billing/catalog';
import { approximateImageCount, STARTER_CREDIT_MATRIX } from '~/lib/billing/quotes';

const PLAN_NAME: Record<PurchasablePlan['id'], 'planStarter' | 'planPopular' | 'planPlus' | 'planMonthly'> = {
  'one-time': 'planStarter',
  'one-time-9': 'planPopular',
  'one-time-19': 'planPlus',
  monthly: 'planMonthly',
};

export function PricingPlans({ locale }: { locale: string }) {
  const t = useTranslations('OpenPrompts');
  const { status } = useSession();
  const [tab, setTab] = useState<'one_time' | 'monthly'>('one_time');
  const [selectedId, setSelectedId] = useState<PurchasablePlan['id']>('one-time-9');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingPurchase, setPendingPurchase] = useState<{ planId: PurchasablePlan['id']; paymentMethod: PaymentMethod } | null>(null);
  const [loginPending, setLoginPending] = useState(false);
  const plans = PURCHASABLE_PLANS.filter((plan) => plan.kind === tab);
  const recordedView = useRef(false);

  useEffect(() => {
    if (recordedView.current) return;
    recordedView.current = true;
    const source = new URLSearchParams(window.location.search).get('utm_campaign') === 'remake' ? 'remake' : 'site';
    void trackPageviewEvent(PAGEVIEW_EVENTS.pricingView, { source });
  }, []);

  useEffect(() => {
    if (!pendingPurchase) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingPurchase(null);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [pendingPurchase]);

  const buy = async (planId: string, paymentMethod: PaymentMethod) => {
    setError(null);
    setBusyId(`${planId}:${paymentMethod}`);
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planId, locale, paymentMethod }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.url !== 'string') {
        setError(t('pricingPage.checkoutError'));
        setBusyId(null);
        return;
      }
      trackPageviewEvent(PAGEVIEW_EVENTS.checkoutStart, { plan: planId, paymentMethod });
      window.location.assign(body.url);
    } catch {
      setError(t('pricingPage.checkoutError'));
      setBusyId(null);
    }
  };

  const startPurchase = (planId: PurchasablePlan['id'], paymentMethod: PaymentMethod) => {
    const plan = PURCHASABLE_PLANS.find((item) => item.id === planId);
    const quote = plan ? checkoutQuote(plan, paymentMethod) : null;
    if (plan && quote) {
      trackPageviewEvent(PAGEVIEW_EVENTS.pricingPlan, { plan: plan.id, paymentMethod });
      queuePricingClick({
        planId: plan.id,
        price: quote.currency === 'cny' ? `¥${quote.amount / 100}` : `$${(quote.amount / 100).toFixed(2)}`,
        locale: document.documentElement.lang || locale,
        page: window.location.pathname,
        billingType: plan.kind,
        paymentMethod,
        currency: quote.currency,
      });
    }
    setSelectedId(planId);
    if (status === 'authenticated') {
      void buy(planId, paymentMethod);
      return;
    }
    setPendingPurchase({ planId, paymentMethod });
  };

  const loginWithAccount = async () => {
    setLoginPending(true);
    setError(null);
    try {
      await signIn(undefined, { callbackUrl: window.location.href });
    } catch {
      setLoginPending(false);
      setError(t('pricingPage.checkoutError'));
    }
  };
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-12 md:px-6">
      <div className="mx-auto max-w-xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-[var(--text)]">{t('pricingPage.title')}</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--text3)]">{t('pricingPage.description')}</p>
      </div>
      <div className="mx-auto mt-8 flex w-max max-w-full gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface2)] p-1" role="group" aria-label={t('pricingPage.title')}>
        {(['one_time', 'monthly'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            className={`min-w-28 rounded-md px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)]'}`}
            onClick={() => {
              setTab(value);
              setSelectedId(value === 'monthly' ? 'monthly' : 'one-time-9');
            }}
          >
            <span>{value === 'one_time' ? t('pricingPage.oneTime') : t('pricingPage.monthlyTab')}</span>
            {value === 'monthly' ? (
              <span className="ml-2 rounded-full bg-[color-mix(in_oklab,var(--amber)_18%,transparent)] px-2 py-0.5 text-[10px] font-bold text-[var(--amber2)]">
                {t('pricingPage.subscriptionSave')}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div className={`mx-auto mt-7 grid max-w-5xl gap-6 ${plans.length === 1 ? 'max-w-sm' : 'md:grid-cols-3'}`} role="radiogroup" aria-label={t('pricingPage.title')}>
        {plans.map((plan) => {
          const selected = selectedId === plan.id;
          const recommended = plan.id === 'one-time-9' || plan.id === 'monthly';
          return (
            <article
              key={plan.id}
              role="radio"
              aria-checked={selected}
              tabIndex={0}
              onClick={() => setSelectedId(plan.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedId(plan.id);
                }
              }}
              className={`relative flex cursor-pointer flex-col rounded-lg border bg-[var(--surface)] p-7 ${selected ? 'border-[var(--amber)] shadow-[0_0_0_2px_color-mix(in_oklab,var(--amber)_18%,transparent)]' : recommended ? 'border-[var(--text)] shadow-md' : 'border-[var(--border)]'}`}
            >
              {recommended ? <span className="absolute right-4 top-4 rounded-full bg-[var(--text)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--bg)]">{t('pricingPage.recommended')}</span> : null}
              <h2 className="text-xl font-semibold text-[var(--text)]">{t(`pricingPage.${PLAN_NAME[plan.id]}`)}</h2>
              <div className="mt-3 text-3xl font-semibold tracking-tight text-[var(--text)]">
                ${(plan.amount / 100).toFixed(2)}
                {plan.kind === 'monthly' ? <span className="text-base font-medium text-[var(--text3)]">{t('pricingPage.perMonth')}</span> : null}
              </div>
              <p className="mt-2 text-sm font-medium text-[var(--text)]">{t('pricingPage.credits', { count: plan.credits })}</p>
              <p className="mt-1 text-sm text-[var(--text3)]">{t('pricingPage.approxImages', { count: approximateImageCount(plan.credits) })}</p>
              <ul className="my-6 grid flex-1 gap-2 text-sm text-[var(--text)]">
                {plan.id === 'monthly' ? (
                  <li className="font-medium text-[var(--amber)]">{t('pricingPage.monthlyBonus')}</li>
                ) : savingsVersusStarter(plan) > 0 ? (
                  <li className="font-medium text-[var(--amber)]">{t('pricingPage.save', { percent: savingsVersusStarter(plan) })}</li>
                ) : null}
                <li>{t('pricingPage.allTemplates')}</li>
                <li>{plan.downloadLimit === null ? t('pricingPage.batchDownloadUnlimited') : t('pricingPage.batchDownload', { count: plan.downloadLimit })}</li>
              </ul>
              <div className="grid gap-2">
                <button
                  type="button"
                  disabled={busyId === `${plan.id}:card`}
                  className={`w-full rounded-md px-4 py-2.5 text-sm font-semibold ${selected ? 'bg-[var(--amber)] text-[var(--bg)]' : 'border border-[var(--border2)] bg-transparent text-[var(--text)]'}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    startPurchase(plan.id, 'card');
                  }}
                >
                  {busyId === `${plan.id}:card` ? '…' : plan.kind === 'monthly' ? t('pricingPage.subscribe') : t('pricingPage.buy')}
                </button>
                {locale === 'zh' && plan.kind === 'one_time' && plan.cnyAmount !== null ? (
                  <button
                    type="button"
                    disabled={busyId === `${plan.id}:wechat_pay`}
                    className="w-full rounded-md border border-[var(--border2)] bg-transparent px-4 py-2.5 text-sm font-semibold text-[var(--text)]"
                    onClick={(event) => {
                      event.stopPropagation();
                      startPurchase(plan.id, 'wechat_pay');
                    }}
                  >
                    {busyId === `${plan.id}:wechat_pay` ? '…' : t('pricingPage.wechatPay')}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      <p className="mx-auto mt-6 max-w-xl text-center text-xs leading-5 text-[var(--text3)]">{t('pricingPage.note')}</p>
      {error ? <p className="mt-3 text-center text-sm text-red-600" role="alert">{error}</p> : null}
      <section className="mx-auto mt-14 max-w-3xl border-t border-[var(--border)] pt-8">
        <h2 className="text-xl font-semibold text-[var(--text)]">{t('pricingPage.rateTitle')}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text3)]">{t('pricingPage.rateNote')}</p>
        <table className="mt-5 w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text3)]">
              <th className="py-3 font-medium">{t('pricingPage.rateModel')}</th>
              <th className="py-3 text-right font-medium">{t('pricingPage.rateText')}</th>
              <th className="py-3 text-right font-medium">{t('pricingPage.rateReference')}</th>
              <th className="py-3 text-right font-medium">{t('pricingPage.rateEdit')}</th>
            </tr>
          </thead>
          <tbody>
            {STARTER_CREDIT_MATRIX.map((row) => (
              <tr key={row.model} className="border-b border-[var(--border)] last:border-0">
                <th className="py-3 font-medium">{row.model}</th>
                <td className="py-3 text-right">{row.text}</td>
                <td className="py-3 text-right">{row.reference}</td>
                <td className="py-3 text-right">{row.edit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {pendingPurchase && typeof document !== 'undefined' ? createPortal(
        <div className="fixed inset-0 z-[200] grid place-items-center bg-black/45 p-5 backdrop-blur-sm" onMouseDown={(event) => { if (event.currentTarget === event.target) setPendingPurchase(null); }}>
          <section className="relative w-full max-w-[430px] rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-7 text-left text-[var(--text)] shadow-[0_24px_70px_rgba(17,17,17,0.27)]" role="dialog" aria-modal="true" aria-labelledby="pricing-auth-title">
            <button type="button" className="absolute right-4 top-3.5 h-8 w-8 text-2xl leading-none text-[var(--text3)]" aria-label={t('pricingPage.dialogClose')} onClick={() => setPendingPurchase(null)}>×</button>
            <h2 id="pricing-auth-title" className="pr-10 text-[23px] font-semibold leading-tight">{t('pricingPage.dialogTitle')}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text3)]">{t('pricingPage.dialogBody')}</p>
            <div className="mt-6 grid gap-2.5">
              <button type="button" className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border2)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold" disabled={loginPending} onClick={() => void loginWithAccount()}>
                {loginPending ? '…' : t('pricingPage.dialogLogin')}
              </button>
              <button type="button" className="w-full rounded-md border border-[var(--border2)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold" disabled={loginPending} onClick={() => { const purchase = pendingPurchase; setPendingPurchase(null); void buy(purchase.planId, purchase.paymentMethod); }}>{t('pricingPage.dialogGuest')}</button>
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </main>
  );
}
