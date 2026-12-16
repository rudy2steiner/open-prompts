import { fetchXImage } from '~/lib/prompts/x-image-headers';

export const runtime = 'nodejs';

function isHttpUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const UA_GENERIC =
  'Mozilla/5.0 (compatible; open-prompts-image-proxy/1.0; +https://github.com/rudy2steiner/open-prompts)';
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const url = String(searchParams.get('url') || '').trim();
  if (!url || !isHttpUrl(url)) {
    return new Response(JSON.stringify({ error: 'Missing or invalid url' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Best-effort proxy for hotlink-protected images.
  // If the upstream still requires auth/signatures, this will still fail.
  const host = new URL(url).hostname;
  const upstream = await (host.endsWith('twimg.com') ? fetchXImage(url) : fetch(url, {
    headers: { 'user-agent': UA_GENERIC, accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
    cache: 'no-store',
    redirect: 'follow',
  })).catch((e: any) => ({ ok: false, status: 502, statusText: e?.message || 'fetch failed' } as any));

  if (!upstream?.ok) {
    return new Response(JSON.stringify({ error: 'Upstream fetch failed', status: upstream?.status || 502 }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    });
  }

  const rawType = upstream.headers.get('content-type') || '';
  const contentTypeLower = rawType.split(';')[0]?.trim().toLowerCase() || '';
  if (contentTypeLower.includes('text/html')) {
    return new Response(JSON.stringify({ error: 'Upstream returned HTML (likely blocked or login wall)' }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    });
  }

  const contentType = rawType || 'application/octet-stream';
  const buf = await upstream.arrayBuffer();

  return new Response(buf, {
    status: 200,
    headers: {
      'content-type': contentType,
      // Cache a bit to reduce repeated upstream hits.
      'cache-control': 'public, max-age=3600',
    },
  });
}

