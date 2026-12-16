import assert from 'node:assert/strict';
import { test } from 'node:test';
import { providerForImageModel } from '../src/lib/generation/capabilities';
import { createOpenAIProvider } from '../src/lib/generation/providers/openai';
import { createRemakeGeneration } from '../src/lib/generation/remake-generation';

const settings = { prompt: 'Watercolor lake', aspectRatio: '1:1', quality: '1k' };
const imageValue = 'iVBORw0KGgo=';

test('a confirmed regional rejection uploads the same photo and returns the AtlasCloud job', async (t) => {
  const file = new File(['photo'], 'original.jpg', { type: 'image/jpeg' });
  t.mock.method(globalThis, 'fetch', async () => Response.json(
    { error: { code: 'unsupported_country_region_territory' } }, { status: 403 },
  ));
  const source = { ...settings, model: 'openai/gpt-image-2/edit', referenceFiles: [file] };
  const atlascloud = {
    provider: 'atlascloud',
    async create(params: typeof source & { referenceImages?: string[] }) {
      assert.equal(params.prompt, source.prompt);
      assert.equal(params.model, source.model);
      assert.equal(params.referenceFiles, undefined);
      assert.deepEqual(params.referenceImages, ['https://atlas.example/photo.jpg']);
      return { status: 'queued' as const, providerJobId: 'atlas-job' };
    },
  };
  const outcome = await createRemakeGeneration(
    createOpenAIProvider('test-key'), source, atlascloud, async uploaded => {
      assert.equal(uploaded, file);
      return 'https://atlas.example/photo.jpg';
    },
  );
  assert.deepEqual(outcome, { provider: 'atlascloud', result: { status: 'queued', providerJobId: 'atlas-job' } });
});

test('moderation, generic 403, and transport errors do not submit to AtlasCloud', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(
    { error: { code: 'moderation_blocked' } }, { status: 403 },
  ));
  const primary = createOpenAIProvider('test-key');
  const source = { ...settings, model: 'openai/gpt-image-2/edit', referenceFiles: [new File(['photo'], 'ref.jpg')] };
  const atlascloud = { provider: 'atlascloud', create: async () => assert.fail('AtlasCloud must not be called') };
  const upload = async () => assert.fail('Reference must not be uploaded');
  assert.equal((await createRemakeGeneration(primary, source, atlascloud, upload)).provider, 'openai');
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  assert.equal((await createRemakeGeneration(primary, source, atlascloud, upload)).provider, 'openai');
  fetchMock.mock.mockImplementation(async () => { throw new Error('network failure'); });
  await assert.rejects(createRemakeGeneration(primary, source, atlascloud, upload), /network failure/);
});

test('OpenAI routes can be enabled for GPT Image while Nano Banana stays on AtlasCloud', () => {
  assert.equal(providerForImageModel('openai', 'GPT Image 2'), 'openai');
  assert.equal(providerForImageModel('openai', 'Nano Banana 2'), 'atlascloud');
  assert.equal(providerForImageModel('atlascloud', 'GPT Image 2'), 'atlascloud');
});

test('OpenAI adapts the official generation response to the shared result', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations');
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-key');
    assert.deepEqual(JSON.parse(String(init.body)), {
      model: 'gpt-image-2', prompt: settings.prompt, quality: 'low', size: '1024x1024', n: 2, output_format: 'png',
    });
    return Response.json({ data: [{ b64_json: imageValue }, { b64_json: imageValue }] });
  });
  const result = await createOpenAIProvider('test-key').create({
    ...settings, model: 'openai/gpt-image-2/text-to-image', count: 2,
  });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(result.status, 'succeeded');
  assert.deepEqual(result.images, Array(2).fill(`data:image/png;base64,${imageValue}`));
});

test('OpenAI sends reference image bytes and normalizes moderation rejection', async (t) => {
  const bytes = Uint8Array.of(1, 2, 3);
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/images/edits');
    assert.ok(init.body instanceof FormData);
    assert.equal(init.body.get('model'), 'gpt-image-2.6-flare');
    const image = init.body.get('image[]');
    assert.ok(image instanceof File);
    assert.equal(image.type, 'image/jpeg');
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()), bytes);
    return Response.json({ error: { code: 'moderation_blocked' } }, { status: 400 });
  });
  const result = await createOpenAIProvider('test-key').create({
    ...settings, model: 'openai/gpt-image-2.6-flare/edit',
    referenceFiles: [new File([bytes], 'reference.jpg', { type: 'image/jpeg' })],
  });
  assert.equal(result.status, 'failed');
  assert.match(result.error ?? '', /blocked by the safety policy/);
  assert.equal(result.images, undefined);
});
