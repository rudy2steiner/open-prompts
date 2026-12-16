import { getOrCreateUserId } from '~/lib/credits/fingerprint';
import type { RemakeTemplate } from '~/lib/generation/remake-campaign';

export function trackRemake(template: RemakeTemplate, stage: 'impression' | 'start' | 'buy') {
  void fetch('/api/remake-events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ visitor: getOrCreateUserId(), template, stage }),
    keepalive: true,
  }).catch(() => {});
}
