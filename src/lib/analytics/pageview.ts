export const PAGEVIEW_EVENTS = {
  remakeBanner: 'Remake Banner Click',
  remakeBannerImpression: 'Remake Banner Impression',
  remakeDetail: 'Remake Detail Click',
  remakeDetailImpression: 'Remake Detail Impression',
  topBanner: 'Top Banner Click',
  templateView: 'Template View',
  templateCopy: 'Template Prompt Copied',
  templateUse: 'Template Use Click',
  generationSubmit: 'Generation Submitted',
  generationSuccess: 'Generation Succeeded',
  pricingView: 'Pricing View',
  pricingPlan: 'Pricing Plan Click',
  checkoutStart: 'Checkout Started',
  purchaseConfirmed: 'Purchase Confirmed',
} as const;

export type PageviewEvent = typeof PAGEVIEW_EVENTS[keyof typeof PAGEVIEW_EVENTS];
export const PAGEVIEW_DOMAIN = 'open-prompts.com';
export const PAGEVIEW_ENDPOINT = 'https://app.pageview.app/api/event';

export async function trackPageviewEvent(name: PageviewEvent, props?: Record<string, string>) {
  if (typeof window === 'undefined') return false;
  const { hostname, origin, pathname } = window.location;
  if (hostname !== PAGEVIEW_DOMAIN && hostname !== `www.${PAGEVIEW_DOMAIN}`) return false;
  try {
    if (window.localStorage.getItem('plausible_ignore') === 'true') return false;
  } catch { /* Storage may be unavailable. */ }

  // Match the site's Pageview collector format, keeping the request alive during navigation.
  try {
    const response = await fetch(PAGEVIEW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      keepalive: true,
      body: JSON.stringify({ n: name, d: PAGEVIEW_DOMAIN, u: origin + pathname, p: props }),
    });
    return response.ok && response.headers.get('x-plausible-dropped') !== '1';
  } catch {
    return false;
  }
}
