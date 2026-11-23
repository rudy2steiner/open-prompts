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

test('headless browsers and tool clients are rejected before rendering', () => {
  for (const userAgent of [
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/122.0.6261.69 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) HeadlessChrome/131.0.0.0 Safari/537.36',
    'PhantomJS/2.1.1 Safari/537.36',
    'python-requests/2.31.0',
    'python-urllib/3.9',
    'Go-http-client/2.0',
    'curl/8.7.1',
    'Wget/1.21.4',
    'Scrapy/2.11.0',
    'okhttp/4.12.0',
    'Apache-HttpClient/4.5.13',
    'Apache-HttpClient/4.5.13 (Java/1.8.0_181)',
    'node-fetch/3.3.2',
    'axios/1.7.2',
    'aiohttp/3.9.5',
    'httpx/0.27.0',
    'Mozilla/5.0 (compatible; facebookexternalhit/1.1; +http://www.facebook.com/externalhit_uahml.html)',
    'facebookcatalog/1.0',
    'meta-externalagent/1.1',
  ]) {
    assert.equal(getCrawlerBlockResponse(request('/image-prompts', userAgent))?.status, 403, userAgent);
  }
});

test('requests without a user agent are rejected before rendering', () => {
  assert.equal(getCrawlerBlockResponse(request('/image-prompts', ''))?.status, 403);
});

test('ordinary browsers with tool-like substrings stay unaffected', () => {
  for (const userAgent of [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Safari/605.1.15',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:160.0) Gecko/20100101 Firefox/160.0',
  ]) {
    assert.equal(getCrawlerBlockResponse(request('/image-prompts', userAgent)), null, userAgent);
  }
});
