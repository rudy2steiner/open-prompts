import { eq } from 'drizzle-orm';
import { getDb } from '~/db/client';
import { guestSessions } from '~/db/schema';
import { getAuthSession } from '~/lib/auth/session';
import { markGenerationSucceeded, persistGenerationCharge, readCreditAccount, refundGenerationCharge } from '~/lib/billing/accounts';
import { decideGeneration } from '~/lib/billing/generation-charge';
import { hashGuestToken, readGuestToken } from '~/lib/billing/guest';
import { settleLoginLedger } from '~/lib/billing/identity';
import { getProviderRegistry, getDefaultProviderName, getRemakeProviderName, encodeProviderJobId } from '~/lib/generation/registry';
import type { GenerationCreateParams } from '~/lib/generation/types';
import { isModelComingSoon, providerForImageModel, referenceImageLimit } from '~/lib/generation/capabilities';
import { createAtlascloudProviderWithOptions, pickAtlasSize } from '~/lib/generation/providers/atlascloud';
import { createReplicateProviderWithOptions } from '~/lib/generation/providers/replicate';
import { uploadAtlasReference, uploadFileError } from '~/lib/generation/upload-media';
import { createRemakeGeneration } from '~/lib/generation/remake-generation';
import { isRemakeTemplate, remakeCampaignActive, remakeVisitorId, REMAKE_TEMPLATES } from '~/lib/generation/remake-campaign';
import { bindRemakeJob, reserveRemake, settleRemake } from '~/lib/generation/remake-store';

function safeId() {
  return (
    (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.() || `req_${Date.now()}_${Math.random().toString(16).slice(2)}`
  );
}

function preview(text: string, max = 120) {
  const oneLine = String(text || '').replace(/\s+/g, ' ').trim();
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max)}…`;
}

async function ownerFromRequest(req: Request): Promise<string | null> {
  const session = await getAuthSession();
  if (session?.user?.id) {
    try { await settleLoginLedger(session.user.id, readGuestToken(req)); } catch (error) {
      console.error('[op:billing:settle]', error instanceof Error ? error.message : error);
    }
    return session.user.id;
  }
  const token = readGuestToken(req);
  const db = getDb();
  if (!token || !db) return null;
  const row = await db.select({ guestId: guestSessions.guestId, expiresAt: guestSessions.expiresAt })
    .from(guestSessions).where(eq(guestSessions.tokenHash, await hashGuestToken(token))).get();
  if (!row || row.expiresAt.getTime() <= Date.now()) return null;
  return row.guestId;
}

export async function POST(req: Request) {
  const requestId = safeId();
  const startedAt = Date.now();
  const useTestMode = String(process.env.USE_TEST_MODE || '').toLowerCase() === 'true';
  const testImageUrl = String(process.env.TEST_IMAGE_URL || '').trim();
  const multipart = (req.headers.get('content-type') || '').startsWith('multipart/form-data');
  const form = multipart ? await req.formData().catch(() => null) : null;
  const payload = multipart
    ? await new Response(String(form?.get('settings') ?? '')).json().catch(() => ({}))
    : await req.json().catch(() => ({}));
  const json = (payload && typeof payload === 'object' ? payload : {}) as Partial<GenerationCreateParams> & {
    provider?: string;
    apiKey?: string;
    path?: 'text-to-image' | 'reference' | 'edit';
    remake?: string;
  };
  const remake = json.remake;
  if (remake !== undefined && (!isRemakeTemplate(remake) || !remakeCampaignActive(process.env.PROMPT_TRIAL_START))) {
    return Response.json({ error: 'remake_unavailable' }, { status: 409 });
  }
  const prompt = String(json.prompt || '').trim();
  if (!prompt) return Response.json({ error: 'Missing prompt' }, { status: 400 });

  const apiKey = typeof json.apiKey === 'string' ? json.apiKey.trim() : '';
  const model = String(json.model || 'GPT Image 2');
  if (isModelComingSoon(model)) return Response.json({ error: 'model_coming_soon' }, { status: 400 });
  const configuredProvider = remake ? getRemakeProviderName() : json.provider || getDefaultProviderName();
  const providerName = providerForImageModel(configuredProvider.toLowerCase(), model);
  const supportsResolution = providerName === 'atlascloud' || providerName === 'openai';
  if (providerName === 'openai' && !useTestMode && !process.env.OPENAI_API_KEY) {
    return Response.json({ error: 'OpenAI image generation is unavailable' }, { status: 503 });
  }
  const usesClientApiKey = Boolean(apiKey) && (providerName === 'atlascloud' || providerName === 'replicate');
  if (json.path !== undefined && !['text-to-image', 'reference', 'edit'].includes(json.path)) {
    return Response.json({ error: 'invalid_path' }, { status: 400 });
  }
  const path = json.path ?? 'text-to-image';
  const referenceImages = path !== 'text-to-image' && Array.isArray(json.referenceImages) ? json.referenceImages.map(String).filter(Boolean) : [];
  const references = path !== 'text-to-image' ? form?.getAll('reference') ?? [] : [];
  if ((multipart && (providerName !== 'openai' || !form)) || (providerName === 'openai' && referenceImages.length)) {
    return Response.json({ error: 'invalid_reference_input' }, { status: 400 });
  }
  const referenceFiles = references.filter((file): file is File => file instanceof File);
  const maxReferenceImages = referenceImageLimit(model);
  if (maxReferenceImages !== null && referenceImages.length + references.length > maxReferenceImages) {
    return Response.json({ error: 'too_many_reference_images', max: maxReferenceImages }, { status: 400 });
  }
  if (referenceFiles.length !== references.length || referenceFiles.some(file =>
    uploadFileError(file) || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))) {
    return Response.json({ error: 'invalid_reference_input' }, { status: 400 });
  }
  const requestedCount = json.count === undefined ? 1 : json.count;
  if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 4) {
    return Response.json({ error: 'invalid_count' }, { status: 400 });
  }
  const resolution = json.resolution === undefined ? '1k' : json.resolution;
  const size = pickAtlasSize(json.aspectRatio, resolution);
  if (supportsResolution && !size) return Response.json({ error: 'unsupported_size' }, { status: 400 });
  if (!supportsResolution && json.resolution !== undefined) return Response.json({ error: 'unsupported_size' }, { status: 400 });
  if (remake && (apiKey || !supportsResolution || model !== 'GPT Image 2' || path !== 'reference' || resolution !== '1k'
    || json.aspectRatio !== REMAKE_TEMPLATES[remake].aspectRatio || json.quality !== '1k' || requestedCount !== 1
    || referenceImages.length + referenceFiles.length !== 1)) {
    return Response.json({ error: 'remake_invalid_settings' }, { status: 400 });
  }
  const ownerId = remake ? (await getAuthSession())?.user?.id ?? null : usesClientApiKey ? null : await ownerFromRequest(req);
  if (remake && !ownerId) return Response.json({ error: 'remake_sign_in' }, { status: 401 });
  const decision = decideGeneration({
    byok: usesClientApiKey || Boolean(remake),
    ownerId,
    account: ownerId && !remake ? await readCreditAccount(ownerId) : null,
    model,
    path,
    quality: json.quality,
    width: size?.width,
    height: size?.height,
    count: requestedCount,
    hasReference: referenceImages.length > 0 || referenceFiles.length > 0,
    now: Date.now(),
  });
  if (decision.action === 'reject') {
    return Response.json({ error: decision.error, credits: decision.credits, pricing: decision.error === 'insufficient' }, { status: decision.status });
  }

  const provider = apiKey && providerName === 'atlascloud'
    ? createAtlascloudProviderWithOptions({ apiKey })
    : apiKey && providerName === 'replicate'
      ? createReplicateProviderWithOptions({ token: apiKey })
      : getProviderRegistry()[providerName];
  if (!provider && !useTestMode) return Response.json({ error: `Unknown provider: ${providerName}` }, { status: 400 });

  const remakeId = remake && ownerId ? safeId() : null;
  if (remake && ownerId && remakeId
    && await reserveRemake(ownerId, remakeId, remake, remakeVisitorId(req.headers.get('x-op-user-id'))) !== 'reserved') {
    return Response.json({ error: 'remake_unavailable' }, { status: 409 });
  }

  let generationId: string | null = null;
  if (decision.action === 'charge') {
    if (!ownerId) return Response.json({ error: 'no_identity' }, { status: 402 });
    generationId = safeId();
    const saved = await persistGenerationCharge({ ownerId, generationId, model: decision.slug, credits: decision.credits });
    if (saved === 'insufficient' || saved === 'unavailable') {
      return Response.json({ error: saved, credits: decision.credits, pricing: saved === 'insufficient' }, { status: saved === 'unavailable' ? 503 : 402 });
    }
  }

  if (useTestMode) {
    if (remakeId && ownerId) {
      await settleRemake(ownerId, remakeId, testImageUrl ? 'succeeded' : 'failed');
      return Response.json({
        status: testImageUrl ? 'succeeded' : 'failed', images: testImageUrl ? [testImageUrl] : [],
        providerJobId: encodeProviderJobId('test', remakeId), remakeId,
      });
    }
    console.info('[op:generation:create]', { requestId, provider: 'test', testImageUrl: Boolean(testImageUrl), promptLen: prompt.length, promptPreview: preview(prompt), elapsedMs: Date.now() - startedAt });
    return Response.json({ provider: 'test', providerJobId: encodeProviderJobId('test', safeId()), generationId, status: 'queued', credits: decision.action === 'charge' ? decision.credits : 0 });
  }

  try {
    const params: GenerationCreateParams = {
      prompt,
      negativePrompt: json.negativePrompt,
      model: decision.slug,
      aspectRatio: json.aspectRatio,
      ...(supportsResolution ? { resolution } : {}),
      quality: json.quality,
      count: requestedCount,
      referenceImages,
      referenceFiles,
    };
    const { provider: actualProvider, result } = remakeId && providerName === 'openai'
      ? await createRemakeGeneration(provider!, params, getProviderRegistry().atlascloud, (file) =>
        uploadAtlasReference(file, process.env.ATLASCLOUD_BASE_URL!, process.env.ATLASCLOUD_API_KEY!))
      : { provider: providerName, result: await provider!.create(params) };
    const creditsRefunded = result.status === 'failed' && generationId && ownerId
      ? await refundGenerationCharge(generationId, ownerId)
      : false;
    if (providerName === 'openai' && generationId && ownerId && result.status === 'succeeded') {
      await markGenerationSucceeded(generationId, ownerId);
    }
    const jobId = encodeProviderJobId(actualProvider, result.providerJobId);
    const status = remakeId && result.status === 'succeeded' && !result.images?.length ? 'running' : result.status;
    if (remakeId && ownerId) {
      if (status === 'failed' || status === 'succeeded') {
        if (!await settleRemake(ownerId, remakeId, status, status === 'succeeded' ? { providerJobId: jobId } : {})) {
          return Response.json({ error: 'remake_unavailable' }, { status: 409 });
        }
      } else if (!await bindRemakeJob(ownerId, remakeId, jobId)) {
        return Response.json({ error: 'remake_unavailable' }, { status: 409 });
      }
    }
    return Response.json({
      provider: actualProvider,
      providerJobId: jobId,
      status,
      generationId,
      creditsRefunded,
      images: result.images,
      remakeId,
      error: result.error,
      credits: decision.action === 'charge' ? decision.credits : 0,
    });
  } catch (error) {
    if (remakeId && ownerId) await settleRemake(ownerId, remakeId, 'failed');
    const creditsRefunded = generationId && ownerId ? await refundGenerationCharge(generationId, ownerId) : false;
    console.error('[op:generation:create:error]', { requestId, provider: providerName, elapsedMs: Date.now() - startedAt, error: error instanceof Error ? error.message : String(error) });
    return Response.json({ error: error instanceof Error ? error.message : 'create failed', creditsRefunded }, { status: 500 });
  }
}
