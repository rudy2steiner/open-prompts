import Link from 'next/link';
import { Suspense } from 'react';
import { OpenPromptsSiteHeader } from '~/components/open-prompts/OpenPromptsSiteHeader';
import { loadRemakePlacements, loadRemakeReport } from '~/lib/admin/remake-report';
import { REMAKE_BUDGET_CENTS, REMAKE_CAP, REMAKE_ESTIMATED_ATTEMPT_CENTS } from '~/lib/generation/remake-campaign';
import { buildLocaleHref } from '~/lib/op-locale';

export function AdminRemakeReport({ locale }: { locale: string }) {
  const zh = locale === 'zh';
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <OpenPromptsSiteHeader locale={locale} activeNav="account" langPathSuffix="/admin/remake" />
      <main className="mx-auto max-w-6xl px-5 py-10">
        <Link href={buildLocaleHref(locale, '/admin')} className="text-sm underline">
          {zh ? '返回管理后台' : 'Back to admin'}
        </Link>
        <h1 className="mt-3 text-3xl font-semibold">{zh ? '免费生成活动' : 'Free generation campaign'}</h1>
        <Suspense fallback={<p role="status" className="mt-6">{zh ? '正在加载活动数据…' : 'Loading campaign data…'}</p>}>
          <PlacementMetrics locale={locale} />
          <RemakeMetrics locale={locale} />
        </Suspense>
      </main>
    </div>
  );
}

async function PlacementMetrics({ locale }: { locale: string }) {
  const zh = locale === 'zh';
  const rows = await loadRemakePlacements();
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  return (
    <section className="my-6">
      <h2 className="text-lg font-semibold">{zh ? '活动入口点击率' : 'Campaign entry click rates'}</h2>
      {rows === null ? <p className="mt-2 text-sm">{zh ? '入口数据暂不可用。' : 'Entry data is unavailable.'}</p> : (
        <table className="mt-2 w-full text-left text-sm">
          <thead><tr className="border-b border-[var(--border)]">
            {(zh ? ['入口', '曝光访客', '点击访客', '点击率'] : ['Entry', 'Exposed visitors', 'Clicking visitors', 'Click rate'])
              .map(heading => <th key={heading} scope="col" className="px-2 py-2 font-medium">{heading}</th>)}
          </tr></thead>
          <tbody>
            {(['banner', 'detail'] as const).map(placement => {
              const row = rows.find(item => item.placement === placement);
              const exposed = row?.exposed ?? 0;
              const clicked = row?.clicked ?? 0;
              return (
                <tr className="border-b border-[var(--border)]" key={placement}>
                  <th scope="row" className="px-2 py-2 font-medium">{placement === 'banner'
                    ? (zh ? '置顶横幅' : 'Top banner')
                    : (zh ? '模板详情免费试做' : 'Template detail free trial')}</th>
                  <td className="px-2 py-2 tabular-nums">{exposed}</td>
                  <td className="px-2 py-2 tabular-nums">{clicked}</td>
                  <td className="px-2 py-2 tabular-nums">{exposed ? percent.format(clicked / exposed) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

async function RemakeMetrics({ locale }: { locale: string }) {
  const zh = locale === 'zh';
  const rows = await loadRemakeReport();
  if (rows === null) {
    return <p role="status" className="mt-6">{zh ? '活动数据暂不可用。' : 'Campaign data is unavailable.'}</p>;
  }
  const attempts = rows.reduce((sum, row) => sum + row.attempts, 0);
  const completed = rows.reduce((sum, row) => sum + row.completed, 0);
  const headings = zh
    ? ['模板', '曝光访客', '开始点击', '试做人数', '提交次数', '成功人数', '购买点击', '7 天首购']
    : ['Template', 'Exposed visitors', 'Start clicks', 'Trial users', 'Attempts', 'Completed', 'Buy clicks', '7-day first buyers'];
  return (
    <>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt>{zh ? '成功名额' : 'Completed slots'}</dt><dd className="font-semibold">{completed} / {REMAKE_CAP}</dd></div>
        <div><dt>{zh ? '预算占用（估算）' : 'Estimated budget used'}</dt><dd className="font-semibold">US${(attempts * REMAKE_ESTIMATED_ATTEMPT_CENTS / 100).toFixed(2)} / US${(REMAKE_BUDGET_CENTS / 100).toFixed(2)}</dd></div>
      </dl>
      <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-[var(--border)]">
            <tr>{headings.map(label => <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={headings.length} className="px-4 py-6">{zh ? '暂无模板点击或试做记录。' : 'No template clicks or trials yet.'}</td></tr>
            ) : null}
            {rows.map(row => (
              <tr key={row.template} className="border-b border-[var(--border)] last:border-0">
                <th scope="row" className="px-4 py-3 font-medium">
                  <a className="underline-offset-4 hover:underline" href={buildLocaleHref(locale, `/image-prompts/${encodeURIComponent(row.template)}`)}>{row.title}</a>
                </th>
                {[row.impressions, row.starts, row.participants, row.attempts].map((count, index) => (
                  <td key={headings[index + 1]} className="px-4 py-3 tabular-nums">{count}</td>
                ))}
                <td className="px-4 py-3 tabular-nums">
                  {row.completed}
                  {row.openaiCompleted > 0 ? <span className="block text-xs text-[var(--text2)]">OpenAI {row.openaiCompleted}</span> : null}
                  {row.atlascloudCompleted > 0 ? <span className="block text-xs text-[var(--text2)]">AtlasCloud {row.atlascloudCompleted}</span> : null}
                </td>
                <td className="px-4 py-3 tabular-nums">{row.buyClicks}</td>
                <td className="px-4 py-3 tabular-nums">{row.firstBuyers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
