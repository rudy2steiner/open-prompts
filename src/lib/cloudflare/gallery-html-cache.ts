type HtmlCache = { match(request: Request): Promise<Response | undefined>; put(request: Request, response: Response): Promise<unknown> };
type Context = { waitUntil(promise: Promise<unknown>): void };
const PRIVATE = 'private, no-cache, no-store, max-age=0';
const LOCALE_OPT = 'en|zh|ja|ko|fr|de|es|pt';
// 列表页、公开详情页与匿名静态页都可缓存；slug 限定小写词元，避免任意路径撑爆缓存键空间。
const CACHEABLE_PAGE_PATTERN = new RegExp(
  `^/(?:(?:${LOCALE_OPT})/)?(?:image-prompts(?:/[a-z0-9][a-z0-9-]{0,99})?|motion-prompts(?:/[a-z0-9][a-z0-9-]{0,99})?|pricing|create|submit|category|remake)$`,
);
// 详情页与静态营销页内容按构建隔离、几乎不变，TTL 放宽以摊薄爬虫与访客的渲染成本；列表页保持短 TTL。
const LONG_TTL_PAGE_PATTERN = new RegExp(
  `^/(?:(?:${LOCALE_OPT})/)?(?:(?:image|motion)-prompts/|pricing|create|submit|category)`,
);

const LOCALE_PREFIX_PATTERN = /^\/(?:en|zh|ja|ko|fr|de|es|pt)\//;

function cacheRequest(request: Request, build: string) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || !CACHEABLE_PAGE_PATTERN.test(url.pathname)) return;
  const categoryQuery = url.pathname.endsWith('/remake') && /^\?category=(?:product|portrait|creative)$/.test(url.search)
    ? url.search
    : '';
  if (url.search && !categoryQuery) return;
  if (['range', 'rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch', 'next-action', 'next-url'].some(h => request.headers.has(h))) return;
  const cookies = (request.headers.get('cookie') ?? '').split(';').map(c => c.trim()).filter(Boolean);
  const localeCookie = cookies.find(c => c.startsWith('NEXT_LOCALE=')) ?? '';
  const language = request.headers.get('accept-language') ?? '';
  if (language.length > 512 || localeCookie.length > 64) return;
  const headers = new Headers(request.headers);
  headers.delete('cookie');
  headers.delete('authorization');
  if (LOCALE_PREFIX_PATTERN.test(url.pathname)) {
    // 带语言前缀的路径渲染结果与 Accept-Language/Cookie 无关；键只含路径。
    // 否则爬虫轮换请求头会把缓存键打散（上线首日 9 小时 4.4k miss、仅 2 hit）。
    url.pathname = `/__edge-cache/gallery-html/${encodeURIComponent(build)}/${encodeURIComponent(url.pathname)}`;
    url.search = categoryQuery;
    return { key: new Request(url), publicRequest: new Request(request, { headers }) };
  }
  // 无前缀路径存在语言协商，键保留归一化后的主语言与 locale Cookie。
  const primary = (language.split(',')[0] ?? '').split(';')[0].split('-')[0].trim().slice(0, 8).toLowerCase();
  url.pathname = `/__edge-cache/gallery-html/${encodeURIComponent(build)}/${encodeURIComponent(url.pathname)}`;
  const search = new URLSearchParams(categoryQuery);
  search.set('language', primary);
  search.set('locale', localeCookie);
  url.search = search.toString();
  if (localeCookie) headers.set('cookie', localeCookie);
  return { key: new Request(url), publicRequest: new Request(request, { headers }) };
}

/** 缓存公开页面的匿名 HTML；RSC 和 API 保留原请求。 */
export async function serveGalleryHtml(request: Request, render: (request: Request) => Promise<Response>, cache: HtmlCache | undefined, ctx: Context, build: string) {
  const entry = cacheRequest(request, build);
  if (!entry) return render(request);
  const { key, publicRequest } = entry;
  if (!cache) return render(publicRequest);
  const ttl = LONG_TTL_PAGE_PATTERN.test(new URL(request.url).pathname) ? 1800 : 300;
  const started = performance.now();
  try {
    const cached = await cache.match(key);
    if (cached) {
      const response = new Response(cached.body, cached);
      const locale = response.headers.get('X-Op-Gallery-Locale');
      response.headers.delete('X-Op-Gallery-Locale');
      if (locale && /^(en|zh|ja|ko|fr|de|es|pt)$/.test(locale)) response.headers.set('Set-Cookie', `NEXT_LOCALE=${locale}; Path=/; SameSite=lax`);
      response.headers.set('Cache-Control', PRIVATE);
      response.headers.set('X-Gallery-HTML-Cache', 'HIT');
      response.headers.append('Server-Timing', `gallery-html;dur=${(performance.now() - started).toFixed(1)}`);
      return response;
    }
  } catch { /* 缓存故障不影响原页面。 */ }
  const original = await render(publicRequest);
  const cookie = original.headers.get('set-cookie');
  const locale = cookie?.match(/^NEXT_LOCALE=(en|zh|ja|ko|fr|de|es|pt); Path=\/; SameSite=lax$/i)?.[1];
  if (original.status !== 200 || !original.headers.get('content-type')?.startsWith('text/html') || (cookie && !locale) || original.headers.get('vary')?.includes('*')) return original;
  const response = new Response(original.body, original);
  response.headers.set('X-Gallery-HTML-Cache', 'MISS');
  response.headers.append('Server-Timing', `gallery-html;dur=${(performance.now() - started).toFixed(1)}`);
  const stored = response.clone();
  stored.headers.delete('set-cookie');
  stored.headers.delete('Server-Timing');
  stored.headers.set('Cache-Control', `public, max-age=${ttl}`);
  if (locale) stored.headers.set('X-Op-Gallery-Locale', locale);
  ctx.waitUntil(cache.put(key, stored).catch(() => {}));
  return response;
}
