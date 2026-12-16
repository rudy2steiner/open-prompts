'use client';

import { useEffect, useMemo, useState } from 'react';
import type { PromptGalleryItem } from '~/data/promptGallery';
import { PROMPT_TEMPLATES } from '~/data/promptTemplates';
import { renderPromptTemplate, TemplateValidationError } from '~/lib/templates/render';
import { IMAGE_RESOLUTIONS, modelDisplayLabel, PROVIDER_CAPABILITIES, qualityDisplayLabel } from '~/lib/generation/capabilities';
import { notifyCreditsChanged } from '~/lib/billing/credits-changed';
import { generateButtonCredits, shouldOpenPricing } from '~/lib/billing/generation-charge';
import { GenerationBillingPrompt, generationBillingOffer } from '~/components/generation/GenerationBillingPrompt';
import { GenerationWaiting } from '~/components/generation/GenerationWaiting';
import { signIn, useSession } from 'next-auth/react';
import { pickAtlasSize } from '~/lib/generation/providers/atlascloud';
import type { ImageResolution } from '~/lib/generation/types';
import {useTranslations} from 'next-intl';
import { getOrCreateUserId } from '~/lib/credits/fingerprint';
import { localeApiPath } from '~/lib/locale-api-path';

type Props = {
  open: boolean;
  onClose: () => void;
  locale: string;
  item: PromptGalleryItem;
};

type UiState = 'idle' | 'queued' | 'running' | 'succeeded' | 'failed';

export function GenerateModal({ open, onClose, locale, item }: Props) {
  const t = useTranslations('OpenPrompts');
  const { status: authStatus } = useSession();
  const [billingOpen, setBillingOpen] = useState(false);
  const template = useMemo(() => {
    const id = item.templateId;
    return PROMPT_TEMPLATES.find((t) => t.id === id) ?? PROMPT_TEMPLATES[0];
  }, [item.templateId]);

  const [values, setValues] = useState<Record<string, any>>({});
  const [rendered, setRendered] = useState<{ prompt: string; negativePrompt?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creditsRefunded, setCreditsRefunded] = useState(false);

  const [provider, setProvider] = useState<string>('atlascloud');
  const [model, setModel] = useState<string>('GPT Image 2.6 Sunburst');
  const [imagePath, setImagePath] = useState<'text-to-image' | 'edit'>('edit');
  const [referenceImage, setReferenceImage] = useState('');
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [resolution, setResolution] = useState<ImageResolution>('1k');
  useEffect(() => {
    if (!pickAtlasSize(aspectRatio, resolution)) setResolution('1k');
  }, [aspectRatio, resolution]);
  const [quality, setQuality] = useState<string>('1k');
  const [count, setCount] = useState<number>(1);

  const capabilities = PROVIDER_CAPABILITIES[provider] || PROVIDER_CAPABILITIES.atlascloud;

  const [uiState, setUiState] = useState<UiState>('idle');
  const [providerJobId, setProviderJobId] = useState<string | null>(null);
  const [generationId, setGenerationId] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    // reset on open
    setValues({});
    setRendered(null);
    setError(null);
    setUiState('idle');
    setProviderJobId(null);
    setImages([]);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    try {
      const r = renderPromptTemplate(template, values);
      setRendered(r);
      setError(null);
    } catch (e: any) {
      if (e instanceof TemplateValidationError) {
        setRendered(null);
        setError(e.message);
        return;
      }
      setRendered(null);
      setError(t('gen.templateRenderFailed'));
    }
  }, [open, template, values]);

  useEffect(() => {
    if (!open) return;
    if (!providerJobId) return;
    if (uiState !== 'queued' && uiState !== 'running') return;

    let cancelled = false;
    const tick = async () => {
      try {
        const generationQuery = generationId ? `?generationId=${encodeURIComponent(generationId)}` : '';
        const res = await fetch(localeApiPath(locale, `/api/generations/${encodeURIComponent(providerJobId)}${generationQuery}`), {
          cache: 'no-store',
        }).then((r) => r.json());
        if (cancelled) return;
        if (res?.status === 'running' || res?.status === 'queued') {
          setUiState(res.status);
          return;
        }
        if (res?.status === 'succeeded') {
          setUiState('succeeded');
          setImages(Array.isArray(res.images) ? res.images : []);
          notifyCreditsChanged();
          return;
        }
        setUiState('failed');
        notifyCreditsChanged();
        setCreditsRefunded(res?.creditsRefunded === true);
        setError(res?.error || t('gen.generationFailed'));
      } catch (e: any) {
        if (cancelled) return;
        setUiState('failed');
        setError(e?.message || t('gen.pollingFailed'));
      }
    };

    const interval = setInterval(tick, 2000);
    tick();
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [open, locale, providerJobId, generationId, uiState]);

  const canGenerate = uiState === 'idle' || uiState === 'failed' || uiState === 'succeeded';

  const size = pickAtlasSize(aspectRatio, provider === 'atlascloud' ? resolution : undefined);
  const buttonCredits = generateButtonCredits({ model, path: imagePath, quality, width: size?.width, height: size?.height, count, byok: false });

  const onGenerate = async (skipAuth = false) => {
    if (!rendered?.prompt) {
      setError(error || t('gen.missingPrompt'));
      return;
    }
    if (!skipAuth && authStatus !== 'authenticated') {
      setBillingOpen(true);
      return;
    }
    if (buttonCredits == null) {
      if (skipAuth || authStatus !== 'authenticated') {
        window.location.assign(localeApiPath(locale, '/pricing'));
        return;
      }
      setError(t('pricingPage.rateNote'));
      setUiState('idle');
      return;
    }
    const balance = await fetch('/api/billing/balance', { cache: 'no-store' }).then((response) => response.json()).catch(() => ({ balance: 0 }));
    if (shouldOpenPricing({ byok: false, credits: buttonCredits, balance: Number(balance.balance || 0) })) {
      window.location.assign(localeApiPath(locale, '/pricing'));
      return;
    }
    setCreditsRefunded(false);
    setError(null);
    setUiState('queued');
    setImages([]);
    try {
      const res = await fetch(localeApiPath(locale, '/api/generations'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-op-user-id': getOrCreateUserId() },
        body: JSON.stringify({
          provider,
          prompt: rendered.prompt,
          negativePrompt: rendered.negativePrompt,
          model,
          path: imagePath,
          referenceImages: imagePath === 'edit' && referenceImage.trim() ? [referenceImage.trim()] : [],
          aspectRatio,
          ...(provider === 'atlascloud' ? { resolution } : {}),
          quality,
          count,
        }),
      }).then((r) => r.json());

      const refunded = res?.creditsRefunded === true;
      setCreditsRefunded(refunded);
      if (refunded) notifyCreditsChanged();
      if (res?.error) throw new Error(res.error);
      setGenerationId(typeof res.generationId === 'string' ? res.generationId : null);
      setProviderJobId(res.providerJobId);
      if (res.status === 'succeeded' && Array.isArray(res.images)) setImages(res.images);
      setUiState(res.status || 'queued');
      notifyCreditsChanged();
    } catch (e: any) {
      if (authStatus !== 'authenticated' && generationBillingOffer(e?.message)) {
        setUiState('idle');
        setBillingOpen(true);
        return;
      }
      setUiState('failed');
      setError(e?.message || t('gen.createFailed'));
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-stone-900">{t('gen.title')}</div>
            <div className="truncate text-xs text-stone-500">{template.title}</div>
          </div>
          <button className="rounded-lg bg-stone-100 px-3 py-1 text-sm font-semibold text-stone-700" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="grid gap-0 md:grid-cols-2">
          <div className="border-b border-stone-200 p-5 md:border-b-0 md:border-r">
            <div className="text-xs font-semibold text-stone-500">{t('gen.params')}</div>
            <div className="mt-3 grid gap-3">
              {template.variables.map((v) => (
                <div key={v.name}>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-stone-600">
                    <span>
                      {v.label}
                      {v.required ? <span className="ml-1 text-red-500">*</span> : null}
                    </span>
                    <span className="text-stone-400">{v.type}</span>
                  </div>
                  {v.type === 'enum' ? (
                    <select
                      className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                      value={values[v.name] ?? v.default ?? ''}
                      onChange={(e) => setValues((cur) => ({ ...cur, [v.name]: e.target.value }))}
                    >
                      {(v.enum || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                      value={values[v.name] ?? v.default ?? ''}
                      onChange={(e) => setValues((cur) => ({ ...cur, [v.name]: e.target.value }))}
                      placeholder={String(v.default ?? '')}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.model')}</div>
                <select className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400" value={model} onChange={(e) => setModel(e.target.value)}>
                  {(capabilities.models ?? []).map((item) => <option key={item.value ?? item.label} value={item.value ?? item.label}>{modelDisplayLabel(item.label, t)}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.path')}</div>
                <select className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400" value={imagePath} onChange={(e) => setImagePath(e.target.value === 'edit' ? 'edit' : 'text-to-image')}>
                  <option value="text-to-image">{t('gen.textToImage')}</option>
                  <option value="edit">{t('gen.imageToImage')}</option>
                </select>
              </div>
              {imagePath === 'edit' ? (
                <div className="col-span-2">
                  <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.referenceImage')}</div>
                  <input className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400" value={referenceImage} onChange={(e) => setReferenceImage(e.target.value)} placeholder="https://" />
                </div>
              ) : null}
              <div className="col-span-2">
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.provider')}</div>
                <select
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  <option value="atlascloud">atlascloud</option>
                  <option value="replicate">replicate</option>
                </select>
              </div>
              <div className={provider === 'atlascloud' ? '' : 'col-span-2'}>
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.aspectRatio')}</div>
                <select
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                >
                  {capabilities.aspectRatios.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {provider === 'atlascloud' ? (
                <label className="min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold text-stone-600">{t('gen.resolution')}</span>
                  <select
                    className="w-full min-w-0 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as ImageResolution)}
                  >
                    {IMAGE_RESOLUTIONS.map((value) => {
                      const dimensions = pickAtlasSize(aspectRatio, value);
                      return <option key={value} value={value} disabled={!dimensions}>{value.toUpperCase()}{dimensions ? ` · ${dimensions.width}×${dimensions.height}` : ''}</option>;
                    })}
                  </select>
                </label>
              ) : null}
              {provider === 'atlascloud' ? <p className="col-span-2 text-[11px] text-stone-500">{t('gen.resolutionExperimental')}</p> : null}
              <div>
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.quality')}</div>
                <select
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                >
                  {capabilities.qualities.map((v) => (
                    <option key={v} value={v}>
                      {qualityDisplayLabel(v, t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold text-stone-600">{t('gen.count')}</div>
                <select
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-orange-400"
                  value={String(count)}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {Array.from({ length: capabilities.maxCount }, (_, i) => String(i + 1)).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6">
              <button
                disabled={!canGenerate}
                onClick={() => void onGenerate()}
                className="w-full rounded-xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uiState === 'queued' || uiState === 'running'
                  ? t('gen.generating')
                  : `${t('gen.generate')} · ${buttonCredits == null ? t('gen.unpricedLabel') : t('pricingPage.credits', { count: buttonCredits })}`}
              </button>
              {(error || uiState === 'failed') && !generationBillingOffer(error) ? (
                <div className="mt-2 text-xs text-red-600">
                  {error || t('gen.generationFailed')}
                  {uiState === 'failed' && creditsRefunded ? <p className="mt-2">{t('gen.creditsRefunded')}</p> : null}
                </div>
              ) : null}
              {providerJobId ? (
                <div className="mt-2 text-[11px] text-stone-500">
                  {t('gen.jobLabel')}: {providerJobId}
                </div>
              ) : null}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-semibold text-stone-500">{t('gen.prompt')}</div>
            <textarea
              className="mt-2 h-44 w-full resize-none rounded-xl border border-stone-200 bg-white p-3 text-sm leading-relaxed text-stone-800 outline-none focus:border-orange-400"
              value={rendered?.prompt ?? ''}
              readOnly
            />

            <div className="mt-5 text-xs font-semibold text-stone-500">{t('gen.generatedImages')}</div>
            <div className="mt-3">
              {uiState === 'idle' ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                  {t('gen.resultsPlaceholder')}
                </div>
              ) : null}
              {uiState === 'queued' || uiState === 'running' ? (
                <GenerationWaiting label={t('gen.generating')} />
              ) : null}
              {uiState === 'succeeded' ? (
                images.length ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {images.map((u, index) => (
                      <a
                        key={u}
                        href={generationId ? `/api/generations/${generationId}/images/${index}` : u}
                        download={Boolean(generationId)}
                        target={generationId ? undefined : '_blank'}
                        rel="noreferrer"
                        className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
                        title={t('gen.openDownload')}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="" className="h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-black/0 transition group-hover:bg-black/25" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                    {t('gen.successNoImages')}
                  </div>
                )
              ) : null}
              {uiState === 'failed' && !generationBillingOffer(error) ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {t('gen.failedPrefix')}
                  {error || t('gen.tryAgain')}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <GenerationBillingPrompt
        open={billingOpen}
        onClose={() => setBillingOpen(false)}
        onLogin={() => void signIn(undefined, { callbackUrl: window.location.href })}
        onGuest={() => {
          setBillingOpen(false);
          void onGenerate(true);
        }}
        copy={{
          title: t('pricingPage.dialogTitle'),
          body: t('pricingPage.dialogBody'),
          login: t('pricingPage.dialogLogin'),
          guest: t('pricingPage.dialogGuest'),
          close: t('pricingPage.dialogClose'),
        }}
      />
    </div>
  );
}

