import { createHash, timingSafeEqual } from 'node:crypto';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { getDb } from '~/db/client';
import { createPromptOperationsServer } from '~/lib/prompts/operations-mcp';

export const dynamic = 'force-dynamic';

function secret() {
  try {
    return (getCloudflareContext().env as { PROMPT_MCP_TOKEN?: string }).PROMPT_MCP_TOKEN ?? process.env.PROMPT_MCP_TOKEN;
  } catch {
    return process.env.PROMPT_MCP_TOKEN;
  }
}

function match(token: string, expected: string | undefined) {
  if (!expected || expected.length < 32) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(token), digest(expected));
}

async function handle(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return new Response('Forbidden', { status: 403 });
  }
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1] ?? '';
  if (!match(token, secret())) {
    return new Response('Unauthorized', { status: 401, headers: { 'WWW-Authenticate': 'Bearer', 'Cache-Control': 'no-store' } });
  }
  // The server only returns JSON responses to POSTs and does not offer an SSE stream.
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  const db = getDb();
  if (!db) return new Response('Database unavailable', { status: 503 });

  const server = createPromptOperationsServer(db);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

export { handle as DELETE, handle as GET, handle as POST };
