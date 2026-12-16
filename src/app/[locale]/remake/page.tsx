import Link from 'next/link';
import Image from 'next/image';
import { setRequestLocale } from 'next-intl/server';
import { OpenPromptsSiteHeader } from '~/components/open-prompts/OpenPromptsSiteHeader';
import { OpenPromptsSiteFooter } from '~/components/open-prompts/OpenPromptsSiteFooter';
import { RemakeGallery } from '~/components/generation/RemakeGallery';
import { remakeCampaignActive, REMAKE_TEMPLATES, type RemakeScenario } from '~/lib/generation/remake-campaign';
import { buildLocaleHref } from '~/lib/op-locale';
import { galleryCoverUrl } from '~/lib/prompts/gallery-cover-url';
import { normalizeLocale } from '~/lib/seo/metadata';
import './remake-page.css';

export const dynamic = 'force-dynamic';

const categories = ['all', 'product', 'portrait', 'creative'] as const;
type Category = typeof categories[number];

function browseHref(locale: string, category: Category) {
  const query = new URLSearchParams();
  if (category !== 'all') query.set('category', category);
  return buildLocaleHref(locale, `/remake${query.size ? '?' + query : ''}#templates`);
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const locale = normalizeLocale((await params).locale);
  setRequestLocale(locale);
  const zh = locale === 'zh';
  const active = remakeCampaignActive(process.env.PROMPT_TRIAL_START);
  const query = await searchParams;
  const category = categories.find(value => value === query.category) ?? 'all';
  const selected = Object.entries(REMAKE_TEMPLATES)
    .filter(([, item]) => category === 'all' || item.scenario === category)
    .map(([id, item]) => ({
      id, title: item.title, preview: galleryCoverUrl(item.preview, 'small') ?? item.preview,
      aspectRatio: item.aspectRatio.replace(':', ' / '),
    }));
  const categoryNames: Record<RemakeScenario | 'all', string> = zh
    ? { all: '全部', product: '商品与海报', portrait: '人像', creative: '创意风格' }
    : { all: 'All', product: 'Products & posters', portrait: 'Portraits', creative: 'Creative styles' };
  const examples = [
    { url: '/creation-references/site-cola-product-remake.webp', caption: zh ? '原始照片' : 'Original photo' },
    { url: '/creation-results/site-cola-poster-1-remake.webp', caption: zh ? '生成示例' : 'Generated example' },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <OpenPromptsSiteHeader locale={locale} activeNav="remake" langPathSuffix="/remake" />
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <section className="remake-hero rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8 lg:p-10">
          <div>
            <h1 className="font-semibold tracking-tight" lang={zh ? 'zh' : undefined}>
              {zh ? <><span className="block">用自己的照片</span><span className="block">做同款</span></> : 'Try the look with your own photo'}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-7 text-[var(--text2)] sm:text-base">
              {active
                ? zh ? '选个模板，上传照片。提示词可以改，成图可以免费下载。' : 'Pick a template and upload a photo. Edit the prompt and download your result for free.'
                : zh ? '免费生成活动暂未开放。' : 'Free generation is currently unavailable.'}
            </p>
            <Link href={active ? '#templates' : buildLocaleHref(locale, '/create')} className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-[var(--amber)] px-5 text-sm font-semibold text-[var(--bg)] hover:bg-[var(--amber2)]">
              {active ? (zh ? '选个模板' : 'Choose a template') : (zh ? '前往创作' : 'Go to create')}
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[var(--surface2)] p-3 sm:gap-4 sm:p-4">
            {examples.map(({ url, caption }) => (
              <figure key={url} className="min-w-0">
                <div className="remake-image-frame relative rounded-lg bg-[var(--bg)]">
                  <Image src={url} alt={caption} fill unoptimized loading="eager" className="object-contain" />
                </div>
                <figcaption className="mt-2 text-center text-xs font-medium text-[var(--text2)]">{caption}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        {active ? (
          <section id="templates" className="remake-gallery mt-9 sm:mt-12">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-2xl font-semibold tracking-tight">{zh ? '精选模板' : 'Featured templates'}</h2>
              <nav aria-label={zh ? '模板分类' : 'Template categories'} className="flex flex-wrap gap-2">
                {categories.map(value => (
                  <Link key={value} href={browseHref(locale, value)} aria-current={category === value ? 'page' : undefined}
                    className={`rounded-full border px-4 py-2 text-sm ${category === value ? 'border-[var(--text)] bg-[var(--text)] text-[var(--bg)]' : 'border-[var(--border)] text-[var(--text2)] hover:border-[var(--text2)]'}`}>
                    {categoryNames[value]}
                  </Link>
                ))}
              </nav>
            </div>
            <RemakeGallery key={category} locale={locale} items={selected} />
          </section>
        ) : null}
      </main>
      <OpenPromptsSiteFooter locale={locale} />
    </div>
  );
}
