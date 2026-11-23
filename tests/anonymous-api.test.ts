import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getAnonymousApiResponse } from '../src/lib/cloudflare/anonymous-api';

const request = (path: string, headers: HeadersInit = {}, method = 'GET') =>
  new Request(`https://www.open-prompts.com${path}`, { headers, method });

test('anonymous balance and session calls short-circuit without the app pipeline', async () => {
  const headerVariants: HeadersInit[] = [{}, { cookie: '__Host-next-auth.csrf-token=abc' }];
  for (const path of ['/api/billing/balance', '/api/auth/session']) {
    for (const headers of headerVariants) {
      const response = getAnonymousApiResponse(request(path, headers));
      assert.ok(response, path);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), 'application/json');
      const expected = path === '/api/billing/balance' ? { balance: 0, identified: false } : {};
      assert.deepEqual(await response.json(), expected);
    }
  }
});

test('requests carrying identity cookies always reach the application', () => {
  for (const cookie of [
    '__Secure-next-auth.session-token.0=part0; __Secure-next-auth.session-token.1=part1',
    'op_guest=token',
    'x=1; op_guest=token',
    '__Host-next-auth.csrf-token=abc; __Secure-next-auth.session-token=jwt',
  ]) {
    for (const path of ['/api/billing/balance', '/api/auth/session']) {
      assert.equal(getAnonymousApiResponse(request(path, { cookie })), null, `${cookie} ${path}`);
    }
  }
});

test('other paths, mutations and unknown APIs bypass the fast path', () => {
  for (const call of [
    request('/api/gallery-bootstrap'),
    request('/api/billing/checkout'),
    request('/api/billing/balance', {}, 'POST'),
    request('/api/auth/session', { cookie: 'op_guest=t' }, 'HEAD'),
  ]) {
    assert.equal(getAnonymousApiResponse(call), null, call.url);
  }
});
