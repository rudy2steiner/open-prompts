import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { serveGalleryHtml } from '../src/lib/cloudflare/gallery-html-cache';

function setup() {
  const entries = new Map<string, Response>();
  const pending: Promise<unknown>[] = [];
  const cache = {
    async match(r: Request) { return entries.get(r.url)?.clone(); },
    async put(r: Request, response: Response) { entries.set(r.url, response.clone()); },
  };
  const ctx = { waitUntil(p: Promise<unknown>) { pending.push(p); } };
  return { cache, ctx, pending, entries };
}
const request = (path = '/image-prompts', headers: HeadersInit = {}) => new Request(`https://www.open-prompts.com${path}`, { headers });
const html = () => new Response('<h1>Public gallery</h1>', { headers: {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
  'Set-Cookie': 'NEXT_LOCALE=en; Path=/; SameSite=lax',
} });

test('remake HTML caches supported categories separately and skips arbitrary queries', async () => {
  const s = setup();
  const render = async (r: Request) => new Response(new URL(r.url).search, {
    headers: { 'Content-Type': 'text/html' },
  });
  const run = (path: string, build = 'release-active') => serveGalleryHtml(request(path), render, s.cache, s.ctx, build);
  for (const category of ['', '?category=portrait', '?category=product', '?category=creative']) {
    const path = '/zh/remake' + category;
    assert.equal((await run(path)).headers.get('X-Gallery-HTML-Cache'), 'MISS');
    const hit = await run(path);
    assert.equal(hit.headers.get('X-Gallery-HTML-Cache'), 'HIT');
    assert.equal(await hit.text(), category);
  }
  assert.equal((await run('/zh/remake', 'release-inactive')).headers.get('X-Gallery-HTML-Cache'), 'MISS');
  for (const query of ['?category=other', '?category=product&category=creative', '?q=example']) {
    assert.equal((await run('/zh/remake' + query)).headers.get('X-Gallery-HTML-Cache'), null);
  }
});

test('anonymous HTML hits avoid rendering, preserve locale cookie and isolate builds/language', async () => {
  const s = setup(); let calls = 0;
  const render = async () => { calls++; return html(); };
  const run = (r = request(), build = 'build-a') => serveGalleryHtml(r, render, s.cache, s.ctx, build);
  assert.equal((await run()).headers.get('X-Gallery-HTML-Cache'), 'MISS');
  await Promise.all(s.pending);
  const hit = await run();
  assert.equal(hit.headers.get('X-Gallery-HTML-Cache'), 'HIT');
  assert.equal(calls, 1);
  assert.equal(await hit.text(), '<h1>Public gallery</h1>');
  assert.equal(hit.headers.get('Set-Cookie'), 'NEXT_LOCALE=en; Path=/; SameSite=lax');
  assert.equal(hit.headers.get('Cache-Control'), 'private, no-cache, no-store, max-age=0');
  assert.equal(hit.headers.get('X-Op-Gallery-Locale'), null);
  // SessionProvider 即使未登录，也会设置 CSRF 和 callback Cookie；它们不是用户会话。
  assert.equal((await run(request('/image-prompts', { cookie: '__Host-next-auth.csrf-token=test; __Secure-next-auth.callback-url=https%3A%2F%2Fwww.open-prompts.com' }))).headers.get('X-Gallery-HTML-Cache'), 'HIT');
  await run(request('/image-prompts', { 'Accept-Language': 'zh-CN', cookie: 'NEXT_LOCALE=zh' }));
  await run(request(), 'build-b');
  assert.equal(calls, 3);
});

test('public gallery strips identity before rendering and shares only anonymous HTML', async () => {
  const s = setup();
  const original = request('/zh/image-prompts', { cookie: 'NEXT_LOCALE=zh; __Secure-next-auth.session-token.0=private; unknown=private', authorization: 'Bearer private' });
  let calls = 0;
  const render = async (r: Request) => {
    calls++;
    assert.equal(r.headers.get('cookie'), null);
    assert.equal(r.headers.get('authorization'), null);
    return html();
  };
  await serveGalleryHtml(original, render, s.cache, s.ctx, 'a');
  await Promise.all(s.pending);
  const hit = await serveGalleryHtml(request('/zh/image-prompts', { cookie: 'NEXT_LOCALE=zh; __Secure-next-auth.session-token=other', 'Accept-Language': 'fr-FR,fr;q=0.8' }), render, s.cache, s.ctx, 'a');
  assert.equal(hit.headers.get('X-Gallery-HTML-Cache'), 'HIT');
  assert.equal(calls, 1);
  assert.ok(original.headers.get('cookie')?.includes('private'));
});

test('APIs, query filters and every RSC variant bypass the HTML cache', async () => {
  const s = setup();
  const requests = [
    request('/gallery'), request('/zh/gallery'), request('/image-prompts?model=GPT'), request('/api/gallery-bootstrap'), request('/account'),
    request('/image-prompts', { RSC: '1' }),
    request('/image-prompts', { 'Next-Router-State-Tree': 'test' }),
    request('/image-prompts', { 'Next-Router-Prefetch': '1' }),
    request('/image-prompts', { 'Next-Router-Segment-Prefetch': '/_tree' }),
    new Request('https://www.open-prompts.com/image-prompts', { method: 'POST' }),
  ];
  for (const r of requests) assert.equal((await serveGalleryHtml(r, async received => { assert.equal(received, r); return html(); }, s.cache, s.ctx, 'a')).headers.get('X-Gallery-HTML-Cache'), null);
  const sessionQuery = request('/image-prompts?model=GPT', { cookie: 'next-auth.session-token=private' });
  await serveGalleryHtml(sessionQuery, async received => { assert.equal(received.headers.get('cookie'), 'next-auth.session-token=private'); return html(); }, s.cache, s.ctx, 'a');
  assert.equal(s.entries.size, 0);
});

test('redirects, errors and non-locale Set-Cookie responses are never cached', async () => {
  const s = setup();
  for (const response of [Response.redirect('https://www.open-prompts.com/zh/image-prompts'), new Response('failed', { status: 500 }),
    new Response('private', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'session=secret; Path=/' } })]) {
    await serveGalleryHtml(request(), async () => response, s.cache, s.ctx, 'a');
  }
  await Promise.all(s.pending);
  assert.equal(s.entries.size, 0);
});

test('cache failure serves original HTML', async () => {
  const s = setup();
  const failing = { async match() { throw Error('cache unavailable'); }, async put() { throw Error('cache unavailable'); } };
  const r = await serveGalleryHtml(request(), async () => html(), failing, s.ctx, 'a');
  assert.equal(await r.text(), '<h1>Public gallery</h1>');
  await Promise.all(s.pending);
});

test('prompt detail pages cache anonymously with a longer TTL', async () => {
  const s = setup(); let calls = 0;
  const render = async () => { calls++; return html(); };
  const detail = request('/zh/image-prompts/iced-coffee-product-shot-3d3bc92e');
  assert.equal((await serveGalleryHtml(detail, render, s.cache, s.ctx, 'build-a')).headers.get('X-Gallery-HTML-Cache'), 'MISS');
  await Promise.all(s.pending);
  const stored = Array.from(s.entries.values())[0];
  assert.equal(stored.headers.get('Cache-Control'), 'public, max-age=1800');
  const hit = await serveGalleryHtml(request('/zh/image-prompts/iced-coffee-product-shot-3d3bc92e', { 'Accept-Language': 'en-US,en;q=0.9', cookie: 'NEXT_LOCALE=ja; session=private' }), render, s.cache, s.ctx, 'build-a');
  assert.equal(hit.headers.get('X-Gallery-HTML-Cache'), 'HIT');
  assert.equal(calls, 1);
});

test('motion detail pages cache and invalid slugs bypass the HTML cache', async () => {
  const s = setup(); let calls = 0;
  const render = async () => { calls++; return html(); };
  const motion = request('/en/motion-prompts/3d-lean-aircraft-manufacturing-simulation-with-three-js');
  assert.equal((await serveGalleryHtml(motion, render, s.cache, s.ctx, 'build-a')).headers.get('X-Gallery-HTML-Cache'), 'MISS');
  await Promise.all(s.pending);
  assert.equal((await serveGalleryHtml(request('/en/motion-prompts/3d-lean-aircraft-manufacturing-simulation-with-three-js'), render, s.cache, s.ctx, 'build-a')).headers.get('X-Gallery-HTML-Cache'), 'HIT');
  assert.equal(calls, 1);
  // 非法 slug、深层路径与带查询的详情页不进缓存，避免污染键空间。
  for (const path of [
    '/image-prompts/UPPER_CASE_SLUG', '/image-prompts/slug/', '/image-prompts/a/b', '/image-prompts/' + 'x'.repeat(200),
    '/motion-prompts/slug?utm=spam', '/zh/image-prompts/slug/extra',
  ]) {
    const r = request(path);
    await serveGalleryHtml(r, async received => { assert.equal(received, r); return html(); }, s.cache, s.ctx, 'build-a');
  }
  assert.equal(s.entries.size, 1);
});

test('static marketing pages cache anonymously with the long TTL', async () => {
  const s = setup(); let calls = 0;
  const render = async () => { calls++; return html(); };
  for (const path of ['/zh/pricing', '/create', '/pt/submit', '/category']) {
    assert.equal((await serveGalleryHtml(request(path), render, s.cache, s.ctx, 'build-a')).headers.get('X-Gallery-HTML-Cache'), 'MISS', path);
    await Promise.all(s.pending);
    const stored = Array.from(s.entries.values()).at(-1);
    assert.equal(stored?.headers.get('Cache-Control'), 'public, max-age=1800', path);
  }
  assert.equal((await serveGalleryHtml(request('/zh/pricing', { 'Accept-Language': 'de-DE,de;q=0.8', cookie: 'NEXT_LOCALE=fr; x=1' }), render, s.cache, s.ctx, 'build-a')).headers.get('X-Gallery-HTML-Cache'), 'HIT');
  assert.equal(calls, 4);
});

test('create page with query params bypasses the HTML cache', async () => {
  const s = setup();
  const r = request('/create?template=photo');
  await serveGalleryHtml(r, async received => { assert.equal(received, r); return html(); }, s.cache, s.ctx, 'build-a');
  await Promise.all(s.pending);
  assert.equal(s.entries.size, 0);
});

test('new locale HTML caches preserve each locale cookie without mixing languages', async () => {
  const s = setup();
  for (const locale of ['ko','fr','de','es','pt']) {
    const r = request(`/${locale}/image-prompts`, {cookie: `NEXT_LOCALE=${locale}; session=private`});
    const render = async (received: Request) => {
      assert.equal(received.headers.get('cookie'), null);
      return new Response(`<h1>${locale}</h1>`, {headers: {'Content-Type':'text/html', 'Set-Cookie':`NEXT_LOCALE=${locale}; Path=/; SameSite=lax`}});
    };
    assert.equal((await serveGalleryHtml(r, render, s.cache, s.ctx, 'languages')).headers.get('X-Gallery-HTML-Cache'), 'MISS');
    await Promise.all(s.pending);
    const hit = await serveGalleryHtml(r, render, s.cache, s.ctx, 'languages');
    assert.equal(hit.headers.get('X-Gallery-HTML-Cache'), 'HIT');
    assert.equal(await hit.text(), `<h1>${locale}</h1>`);
    assert.ok(hit.headers.get('set-cookie')?.startsWith(`NEXT_LOCALE=${locale};`));
  }
});
