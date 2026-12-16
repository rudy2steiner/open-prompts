import { atlasQuality } from '~/lib/billing/quotes';
import type { ImageGenerationProvider } from '~/lib/generation/types';
import { pickAtlasSize } from './atlascloud';

export function createOpenAIProvider(apiKey = process.env.OPENAI_API_KEY): ImageGenerationProvider {
  if (!apiKey) throw new Error('Missing OPENAI_API_KEY');
  return {
    provider: 'openai',
    async create(params) {
      const model = /^openai\/(gpt-image-2(?:\.[56]-(?:flare|sunburst))?)\/(?:edit|text-to-image)$/.exec(params.model ?? '')?.[1];
      const size = pickAtlasSize(params.aspectRatio, params.resolution);
      const quality = atlasQuality(params.quality);
      if (!model || !size || !quality) throw new Error('Unsupported OpenAI image settings');
      const fields = {
        model,
        prompt: params.prompt,
        quality,
        size: `${size.width}x${size.height}`,
        n: params.count ?? 1,
        output_format: 'png',
      };
      const references = params.referenceFiles ?? [];
      const headers = new Headers({ authorization: `Bearer ${apiKey}` });
      let body: BodyInit;
      if (references.length) {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
        for (const reference of references) {
          form.append('image[]', reference, reference.name);
        }
        body = form;
      } else {
        headers.set('content-type', 'application/json');
        body = JSON.stringify(fields);
      }
      const endpoint = references.length ? 'edits' : 'generations';
      const response = await fetch(`https://api.openai.com/v1/images/${endpoint}`, { method: 'POST', headers, body });
      const result = await response.json().catch(() => null) as {
        data?: { b64_json?: string }[];
        error?: { code?: string };
      } | null;
      if (!response.ok) {
        const code = result?.error?.code;
        console.warn('[op:generation:openai-rejected]', {
          endpoint,
          status: response.status,
          code: typeof code === 'string' && /^[a-z0-9_]{1,80}$/i.test(code) ? code : null,
          requestId: response.headers.get('x-request-id'),
          contentType: response.headers.get('content-type'),
        });
        const reason = code === 'content_policy_violation' || code === 'moderation_blocked'
          ? 'Your request was blocked by the safety policy. Please modify your input and try again.'
          : `OpenAI image generation failed (HTTP ${response.status}).`;
        return {
          providerJobId: crypto.randomUUID(),
          status: 'failed',
          error: reason,
          ...(response.status === 403 && code === 'unsupported_country_region_territory'
            ? { failureReason: 'unsupported_region' as const }
            : {}),
        };
      }
      const outputs = result?.data;
      if (!outputs || outputs.length !== fields.n || outputs.some(image => !image.b64_json)) {
        throw new Error('OpenAI returned an incomplete image result');
      }
      return {
        providerJobId: crypto.randomUUID(),
        status: 'succeeded',
        images: outputs.map(image => `data:image/png;base64,${image.b64_json}`),
      };
    },
  };
}
