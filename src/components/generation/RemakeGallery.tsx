'use client';

import { useEffect, useRef, useState } from 'react';
import { CoverImage } from '~/components/prompt-gallery/CoverImage';
import { PromptGalleryMasonry } from '~/components/prompt-gallery/PromptGalleryMasonry';
import { RemakeEntry } from '~/components/generation/RemakeEntry';
import { remakeCreatePath } from '~/lib/generation/remake-campaign';
import { buildLocaleHref } from '~/lib/op-locale';

const batchSize = 8;

type TemplateCard = { id: string; title: string; preview: string; aspectRatio: string };

export function RemakeGallery({ locale, items }: { locale: string; items: TemplateCard[] }) {
  const [visibleCount, setVisibleCount] = useState(batchSize);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = visibleCount < items.length;
  const nextCount = Math.min(visibleCount + batchSize, items.length);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!hasMore || !sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setVisibleCount(nextCount);
    }, { rootMargin: '320px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, nextCount]);

  return (
    <>
      <div className="mt-5">
        <PromptGalleryMasonry items={items.slice(0, visibleCount)} itemKey={item => item.id} columnMinWidth={240}
          renderItem={({ id, title, preview, aspectRatio }) => (
            <RemakeEntry template={id} href={buildLocaleHref(locale, remakeCreatePath(id))} locale={locale}>
              <article className="min-w-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] transition-colors group-hover:border-[var(--amber)]">
                <CoverImage src={preview} alt="" sizes="(min-width: 1056px) 265px, (min-width: 800px) 33vw, (min-width: 528px) 50vw, 100vw"
                  naturalAspectRatio={aspectRatio} errorText={locale === 'zh' ? '示例图片加载失败' : 'Preview unavailable'} />
                <h3 className="line-clamp-2 px-3 py-2.5 text-sm font-semibold leading-5 sm:px-4">{title}</h3>
              </article>
            </RemakeEntry>
          )} />
      </div>
      {hasMore ? (
        <div ref={sentinelRef} className="mt-6 flex justify-center">
          <button type="button" className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm" onClick={() => setVisibleCount(nextCount)}>
            {locale === 'zh' ? '加载更多' : 'Load more'}
          </button>
        </div>
      ) : null}
    </>
  );
}
