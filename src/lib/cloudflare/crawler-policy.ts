const APPROVED_CRAWLER_TOKEN_PATTERN =
  /(^|[\s;(])(?:googlebot(?:-[a-z]+)?|bingbot|oai-searchbot|chatgpt-user)(?=\/|[\s;)]|$)/gi;
const IDENTIFIED_CRAWLER_TOKEN_PATTERN =
  /(?:^|[\s;(])[a-z0-9._-]*(?:bot|crawler|spider|slurp|archiver|indexer|webindex)[a-z0-9._-]*(?=\/|[\s;)]|$)/i;

export function getCrawlerBlockResponse(request: Request): Response | null {
  if (new URL(request.url).pathname === '/robots.txt') return null;

  const userAgent = request.headers.get('User-Agent') ?? '';
  const withoutApprovedCrawler = userAgent.replace(APPROVED_CRAWLER_TOKEN_PATTERN, '$1');
  const hasApprovedCrawler = withoutApprovedCrawler !== userAgent;
  const hasAnotherCrawler = IDENTIFIED_CRAWLER_TOKEN_PATTERN.test(withoutApprovedCrawler);
  if (hasApprovedCrawler && !hasAnotherCrawler) return null;
  if (!IDENTIFIED_CRAWLER_TOKEN_PATTERN.test(userAgent)) return null;

  return new Response('Crawler access denied', {
    status: 403,
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
