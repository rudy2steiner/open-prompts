import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const base = new URL(process.env.PROMPT_MCP_BASE_URL ?? 'http://localhost:3107');
assert.equal(base.hostname, 'localhost', 'Run against the isolated local server');
const endpoint = new URL('/mcp', base);
const sourceUrl = process.env.PROMPT_MCP_X_URL ?? '';
assert(sourceUrl && process.env.PROMPT_MCP_TOKEN);

async function connect(token: string) {
  const client = new Client({ name: 'prompt-operations-e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: 'Bearer ' + token } },
  }));
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError ?? false, false, JSON.stringify(result.content));
  assert(result.structuredContent);
  return result.structuredContent as Record<string, unknown>;
}

async function main() {
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: {
    Authorization: 'Bearer ' + process.env.PROMPT_MCP_TOKEN,
  } })).status, 405);
  const client = await connect(process.env.PROMPT_MCP_TOKEN!);
  try {
    assert.deepEqual((await client.listTools()).tools.map(tool => tool.name).sort(),
      ['inspect_x_post', 'list_prompt_categories', 'publish_prompt', 'submit_prompt']);
    const categories = await call(client, 'list_prompt_categories');
    assert.equal((categories.categories as unknown[]).length, 7);
    assert((categories.models as string[]).includes('nanoBanana3'));
    const inspection = await call(client, 'inspect_x_post', { url: sourceUrl });
    assert.equal(inspection.status, 'ready');
    assert((inspection.images as string[]).length > 0);

    const args = {
      sourceUrl,
      title: 'Editorial Reference Portrait',
      description: 'A colored-pencil portrait based on a reference photograph.',
      prompt: 'Draw a detailed colored-pencil fashion portrait based on the attached reference photo.',
      category: 'artStyles',
      modelId: 'nanoBanana3',
      tags: ['Illustration', 'Portrait'],
    };
    const [first, second] = await Promise.all([call(client, 'submit_prompt', args), call(client, 'submit_prompt', args)]);
    assert.deepEqual([first.status, second.status].sort(), ['duplicate', 'pending']);
    assert.equal(first.id, second.id);
    const id = first.id;
    const pendingSlug = String(first.slug);
    assert.equal((await fetch(new URL('/zh/image-prompts/' + pendingSlug, base))).status, 404);

    const result = await call(client, 'publish_prompt', { id });
    assert.equal(result.status, 'approved');
    assert.equal(result.galleryVisible, true);
    const duplicate = await call(client, 'inspect_x_post', { url: sourceUrl.replace('x.com', 'twitter.com') });
    assert.equal(duplicate.status, 'duplicate');
    assert.equal(duplicate.id, id);
    assert.equal(typeof result.path, 'string');
    const detail = await fetch(new URL('/zh' + result.path, base));
    assert.equal(detail.status, 200);
    const html = await detail.text();
    assert(html.includes(args.description));
    assert(html.includes('Nano Banana 3'));
    const gallery = await fetch(new URL('/zh/image-prompts', base));
    assert((await gallery.text()).includes(pendingSlug));
    console.log('MCP E2E passed: X import, concurrent deduplication, pending visibility, approval, detail and gallery.');
  } finally {
    await client.close();
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
