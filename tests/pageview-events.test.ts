import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGEVIEW_EVENTS, trackPageviewEvent } from '../src/lib/analytics/pageview';

test('Pageview clicks keep the request alive without sharing the page query or hash', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const location = new URL('https://www.open-prompts.com/zh/create?order=private#private');
  let optedOut = false;
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { location, localStorage: { getItem: () => optedOut ? 'true' : null } },
  });
  const collect = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://app.pageview.app/api/event');
    assert.equal(init.keepalive, true);
    assert.deepEqual(JSON.parse(String(init.body)), {
      n: 'Remake Banner Click',
      d: 'open-prompts.com',
      u: 'https://www.open-prompts.com/zh/create',
    });
    return new Response(null, { status: 202 });
  });
  assert.equal(await trackPageviewEvent(PAGEVIEW_EVENTS.remakeBanner), true);
  optedOut = true;
  assert.equal(await trackPageviewEvent(PAGEVIEW_EVENTS.remakeBanner), false);
  optedOut = false;
  location.hostname = 'localhost';
  assert.equal(await trackPageviewEvent(PAGEVIEW_EVENTS.remakeBanner), false);
  assert.equal(collect.mock.callCount(), 1);
});
