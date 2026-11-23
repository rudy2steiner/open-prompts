const APPROVED_CRAWLER_TOKEN_PATTERN =
  /(^|[\s;(])(?:googlebot(?:-[a-z]+)?|bingbot|oai-searchbot|chatgpt-user)(?=\/|[\s;)]|$)/gi;
const IDENTIFIED_CRAWLER_TOKEN_PATTERN =
  /(?:^|[\s;(])[a-z0-9._-]*(?:bot|crawler|spider|slurp|archiver|indexer|webindex)[a-z0-9._-]*(?=\/|[\s;)]|$)/i;
// 无头浏览器与 HTTP 工具库的 UA 标记；正常浏览器 UA 不会包含这些词。
const TOOL_CLIENT_TOKEN_PATTERN =
  /(?:^|[\s;)(/])(?:headlesschrome|phantomjs|python-requests|python-urllib|aiohttp|httpx|go-http-client|curl|wget|scrapy|okhttp|apache-httpclient|node-fetch|axios|java\/\d|externalhit|externalagent|meta-externalagent|facebookcatalog|facebookexternalhit)(?=\/|[\s;)]|$)/i;

export function getCrawlerBlockResponse(request: Request): Response | null {
  if (new URL(request.url).pathname === '/robots.txt') return null;

  const userAgent = request.headers.get('User-Agent') ?? '';
  if (!userAgent.trim()) return deniedResponse();
  const withoutApprovedCrawler = userAgent.replace(APPROVED_CRAWLER_TOKEN_PATTERN, '$1');
  const hasApprovedCrawler = withoutApprovedCrawler !== userAgent;
  const hasAnotherCrawler = IDENTIFIED_CRAWLER_TOKEN_PATTERN.test(withoutApprovedCrawler);
  if (hasApprovedCrawler && !hasAnotherCrawler) return null;
  if (!IDENTIFIED_CRAWLER_TOKEN_PATTERN.test(userAgent)) {
    if (!TOOL_CLIENT_TOKEN_PATTERN.test(userAgent)) return null;
    return deniedResponse();
  }

  return deniedResponse();
}

function deniedResponse(): Response {
  return new Response('Crawler access denied', {
    status: 403,
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
