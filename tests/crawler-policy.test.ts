import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getCrawlerBlockResponse } from '../src/lib/cloudflare/crawler-policy';

const request = (path: string, userAgent: string) =>
  new Request(`https://www.open-prompts.com${path}`, {
    headers: { 'User-Agent': userAgent },
  });

test('identified crawlers outside the search allowlist are rejected before rendering', async () => {
  const blocked = getCrawlerBlockResponse(
    request('/image-prompts', 'Mozilla/5.0 (compatible; SemrushBot/7~bl)'),
  );

  assert.ok(blocked);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(blocked.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(await blocked.text(), 'Crawler access denied');
});

test('an unapproved crawler cannot bypass the gate by appending an approved name', () => {
  for (const userAgent of [
    'EvilGooglebotImpersonator/1.0',
    'Mozilla/5.0 (compatible; SemrushBot/7~bl) Googlebot/2.1',
  ]) {
    assert.equal(getCrawlerBlockResponse(request('/image-prompts', userAgent))?.status, 403);
  }
});

test('approved search crawlers continue to reach the application', () => {
  for (const userAgent of [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 AppleWebKit/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot',
    'Mozilla/5.0 AppleWebKit/537.36; compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  ]) {
    assert.equal(getCrawlerBlockResponse(request('/image-prompts', userAgent)), null);
  }
});

test('ordinary browsers are not classified as crawlers', () => {
  assert.equal(
    getCrawlerBlockResponse(
      request(
        '/image-prompts',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36',
      ),
    ),
    null,
  );
});

test('every crawler can read robots.txt without invoking an application page', () => {
  assert.equal(
    getCrawlerBlockResponse(
      request('/robots.txt', 'Mozilla/5.0 (compatible; SemrushBot/7~bl)'),
    ),
    null,
  );
});
