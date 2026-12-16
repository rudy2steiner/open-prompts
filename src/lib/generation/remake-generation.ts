import type { GenerationCreateParams, ImageGenerationProvider } from './types';

export async function createRemakeGeneration(
  primary: ImageGenerationProvider,
  params: GenerationCreateParams,
  atlascloud: ImageGenerationProvider | undefined,
  upload: (file: File) => Promise<string | null>,
) {
  const result = await primary.create(params);
  const [file] = params.referenceFiles ?? [];
  if (primary.provider !== 'openai' || result.status !== 'failed'
    || result.failureReason !== 'unsupported_region' || !atlascloud || !file) {
    return { provider: primary.provider, result };
  }

  const url = await upload(file);
  if (!url) return { provider: primary.provider, result: { ...result, error: 'Reference image upload failed' } };
  const fallback = await atlascloud.create({ ...params, referenceFiles: undefined, referenceImages: [url] });
  return { provider: atlascloud.provider, result: fallback };
}
