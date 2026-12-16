import { getDb } from '~/db/client';
import { importXPost } from '~/lib/x-import/import-x-post';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: { url?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  return importXPost(typeof body?.url === 'string' ? body.url.trim() : '', getDb());
}
