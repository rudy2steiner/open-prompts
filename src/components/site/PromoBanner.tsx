import { PAGEVIEW_DOMAIN, PAGEVIEW_ENDPOINT, PAGEVIEW_EVENTS, type PageviewEvent } from '~/lib/analytics/pageview';
import { VISITOR_STORAGE_KEY } from '~/lib/credits/fingerprint';

const trackBanner = `(() => {
  if (document.documentElement.dataset.promoTracking) return;
  document.documentElement.dataset.promoTracking = '1';
  const countdown = () => {
    const timer = document.querySelector('[data-promo-deadline]');
    if (!timer) return;
    const seconds = Math.max(0, Math.ceil((Number(timer.dataset.promoDeadline) - Date.now()) / 1000));
    if (!seconds) {
      timer.textContent = timer.dataset.ended;
      return;
    }
    const days = Math.floor(seconds / 86400);
    const dayText = days ? new Intl.NumberFormat(document.documentElement.lang, {
      style: 'unit', unit: 'day', unitDisplay: 'short'
    }).format(days) : '';
    const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
    timer.textContent = [timer.dataset.label, dayText, clock].filter(Boolean).join(' ');
  };
  if (document.querySelector('[data-promo-deadline]')) {
    countdown();
    setInterval(countdown, 1000);
  }
  const domain = ${JSON.stringify(PAGEVIEW_DOMAIN)};
  if (location.hostname !== domain && location.hostname !== 'www.' + domain) return;
  const selector = 'a[data-remake-placement]';
  const placementEvents = ${JSON.stringify({
    banner: { impression: PAGEVIEW_EVENTS.remakeBannerImpression, click: PAGEVIEW_EVENTS.remakeBanner },
    detail: { impression: PAGEVIEW_EVENTS.remakeDetailImpression, click: PAGEVIEW_EVENTS.remakeDetail },
  })};
  const exposed = new Set();
  let visitor;
  function optedOut() {
    try { return localStorage.getItem('plausible_ignore') === 'true'; } catch { return false; }
  }
  function visitorId() {
    if (visitor) return visitor;
    const key = ${JSON.stringify(VISITOR_STORAGE_KEY)};
    try {
      const stored = localStorage.getItem(key);
      if (stored) return visitor = stored;
    } catch {}
    visitor = crypto.randomUUID?.() || ('u_' + Date.now() + '_' + Math.random().toString(16).slice(2));
    try { localStorage.setItem(key, visitor); } catch {}
    return visitor;
  }
  function pageview(name) {
    fetch(${JSON.stringify(PAGEVIEW_ENDPOINT)}, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ n: name, d: domain, u: location.origin + location.pathname })
    }).catch(() => {});
  }
  function placementEvent(placement, stage) {
    fetch('/api/remake-events', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor: visitorId(), placement, stage })
    }).catch(() => {});
    pageview(placementEvents[placement][stage]);
  }
  function impression(placement) {
    if (exposed.has(placement)) return;
    exposed.add(placement);
    placementEvent(placement, 'impression');
  }
  function track(event) {
    const link = event.target.closest?.('a[data-promo-event], ' + selector);
    if (!link || (event.type === 'auxclick' && event.button !== 1)) return;
    if (optedOut()) return;
    const placement = link.dataset.remakePlacement;
    if (placementEvents[placement]) {
      impression(placement);
      placementEvent(placement, 'click');
    } else if (link.dataset.promoEvent) {
      pageview(link.dataset.promoEvent);
    }
  }
  document.addEventListener('click', track, true);
  document.addEventListener('auxclick', track, true);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (document.visibilityState !== 'visible' || optedOut()) return;
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.5) continue;
        impression(entry.target.dataset.remakePlacement);
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.5 });
    function observe(root) {
      if (root.matches?.(selector)) observer.observe(root);
      root.querySelectorAll?.(selector).forEach(link => observer.observe(link));
    }
    observe(document);
    new MutationObserver(records => {
      for (const record of records) record.addedNodes.forEach(observe);
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      observer.disconnect();
      observe(document);
    });
  }
})();`;

export function PromoBanner({ text, href, eventName, countdown }: {
  text: string;
  href?: string;
  eventName?: PageviewEvent;
  countdown?: { deadline: number; locale: string; compactText: string; label: string; ended: string };
}) {
  const banner = text.trim();
  if (!banner) return null;
  let initialTime: string | undefined;
  if (countdown) {
    const seconds = Math.max(0, Math.ceil((countdown.deadline - Date.now()) / 1000));
    const days = Math.floor(seconds / 86400);
    const dayText = days ? new Intl.NumberFormat(countdown.locale, { style: 'unit', unit: 'day', unitDisplay: 'short' }).format(days) : '';
    const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
    initialTime = seconds ? [countdown.label, dayText, clock].filter(Boolean).join(' ') : countdown.ended;
  }
  const content = href?.trim() ? (
    <a href={href.trim()} data-promo-event={eventName} data-remake-placement={eventName === PAGEVIEW_EVENTS.remakeBanner ? 'banner' : undefined}
      className="inline-flex max-w-full items-center gap-1.5 underline-offset-4 hover:underline">
      <span className={countdown ? 'hidden truncate sm:inline' : 'truncate'}>{banner}</span>
      {countdown ? (
        <>
          <span className="truncate sm:hidden">{countdown.compactText}</span>
          <time role="timer" aria-live="off" dateTime={new Date(countdown.deadline).toISOString()}
            data-promo-deadline={countdown.deadline} data-label={countdown.label} data-ended={countdown.ended}
            suppressHydrationWarning
            className="shrink-0 whitespace-nowrap rounded bg-[color-mix(in_oklab,var(--amber)_20%,var(--bg))] px-1.5 text-xs font-semibold tabular-nums">
            {initialTime}
          </time>
        </>
      ) : null}
    </a>
  ) : banner;
  return (
    <div
      role="status"
      className="sticky top-0 z-[70] flex h-9 shrink-0 items-center justify-center border-b border-[color-mix(in_oklab,var(--amber)_18%,var(--border))] bg-[color-mix(in_oklab,var(--amber)_12%,var(--bg))] px-4 text-center text-sm font-medium text-[var(--text)]"
    >
      {content}
      {eventName && href?.trim() ? <script dangerouslySetInnerHTML={{ __html: trackBanner }} /> : null}
    </div>
  );
}
