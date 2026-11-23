// 无身份 Cookie 的匿名 GET 请求，这两个 API 的响应是恒定的；
// 在进入 OpenNext 渲染管线之前直接短路，摊薄爬虫与匿名访客的调用成本。
const ANONYMOUS_API_BODIES: Readonly<Record<string, string>> = {
  '/api/billing/balance': '{"balance":0,"identified":false}',
  '/api/auth/session': '{}',
};
// 任何带会话或访客凭据的请求都必须走真实渲染；CSRF 等 NextAuth 辅助 Cookie 不代表身份。
const IDENTITY_COOKIE_PATTERN =
  /(?:^|;\s*)(?:__Secure-next-auth\.session-token(?:\.\d+)?|__Host-next-auth\.session-token(?:\.\d+)?|op_guest)=/;

export function getAnonymousApiResponse(request: Request): Response | null {
  if (request.method !== 'GET') return null;
  const body = ANONYMOUS_API_BODIES[new URL(request.url).pathname];
  if (!body) return null;
  const cookie = request.headers.get('cookie');
  if (cookie && IDENTITY_COOKIE_PATTERN.test(cookie)) return null;
  return new Response(body, {
    status: 200,
    headers: {
      'Cache-Control': 'private, max-age=30',
      'Content-Type': 'application/json',
    },
  });
}
