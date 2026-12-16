'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { PAGEVIEW_EVENTS, trackPageviewEvent } from '~/lib/analytics/pageview';

const reportedOrders = new Set<string>();

export function PurchaseConversion({ orderNo, status, plan }: { orderNo: string; status: string; plan: string }) {
  const router = useRouter();
  const refreshes = useRef(0);
  useEffect(() => {
    if (status === 'created') {
      const interval = window.setInterval(() => {
        if (++refreshes.current > 8) {
          window.clearInterval(interval);
          return;
        }
        router.refresh();
      }, 2500);
      return () => window.clearInterval(interval);
    }
    if (status !== 'paid' || reportedOrders.has(orderNo)) return;
    const key = `op-purchase-tracked:${orderNo}`;
    try {
      if (window.localStorage.getItem(key)) return;
    } catch { /* Storage may be unavailable. */ }
    reportedOrders.add(orderNo);
    void trackPageviewEvent(PAGEVIEW_EVENTS.purchaseConfirmed, { plan }).then((delivered) => {
      if (!delivered) {
        reportedOrders.delete(orderNo);
        return;
      }
      try { window.localStorage.setItem(key, '1'); } catch { /* In-memory deduplication still applies. */ }
    });
  }, [orderNo, plan, router, status]);
  return null;
}
