'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { trackRemake } from '~/lib/analytics/remake-events';
import { PAGEVIEW_EVENTS, trackPageviewEvent } from '~/lib/analytics/pageview';
import type { RemakeTemplate } from '~/lib/generation/remake-campaign';

export function RemakeEntry({ template, href, locale, placement, children }: {
  template: RemakeTemplate; href: string; locale: string; placement?: 'detail'; children?: ReactNode;
}) {
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const campaign = useTranslations('OpenPrompts.remakeCampaign');
  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      trackRemake(template, 'impression');
      observer.disconnect();
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [template]);
  return (
    <Link
      ref={anchorRef}
      href={href}
      prefetch={false}
      data-remake-placement={placement}
      onClick={() => {
        trackRemake(template, 'start');
        trackPageviewEvent(PAGEVIEW_EVENTS.templateUse, { template, source: 'remake' });
      }}
      className={children
        ? 'group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--amber)]'
        : 'rounded-lg bg-[var(--amber)] px-4 py-2 text-center text-sm font-semibold text-[var(--bg)] hover:bg-[var(--amber2)]'}
    >
      {children ?? (locale === 'zh' ? '免费生成' : 'Generate free')}
      {placement === 'detail' ? (
        <span className="ml-2 inline-block whitespace-nowrap rounded border border-current px-1.5 py-0.5 align-middle text-xs">
          {campaign('detailBadge')}
        </span>
      ) : null}
    </Link>
  );
}
