// @ts-ignore OpenNext 在构建时生成此模块。
import handler from './.open-next/worker.js';
// @ts-ignore Wrangler 将构建 ID 作为 Text 模块导入，隔离不同部署。
import buildId from './.open-next/assets/BUILD_ID';
import { getCrawlerBlockResponse } from './src/lib/cloudflare/crawler-policy';
import { getAnonymousApiResponse } from './src/lib/cloudflare/anonymous-api';
import { serveGalleryHtml } from './src/lib/cloudflare/gallery-html-cache';
import { remakeCampaignActive } from './src/lib/generation/remake-campaign';

export default {
  async fetch(request: Request, env: Record<string, unknown>, ctx: { waitUntil(promise: Promise<unknown>): void }) {
    const crawlerBlock = getCrawlerBlockResponse(request);
    if (crawlerBlock) return crawlerBlock;
    const anonymousApi = getAnonymousApiResponse(request);
    if (anonymousApi) return anonymousApi;

    const render = (publicRequest: Request) => handler.fetch(publicRequest, env, ctx);
    if (env.DB_MIGRATION_MODE === 'read-only') return render(request);
    const cache = (globalThis.caches as CacheStorage & { default?: Cache } | undefined)?.default;
    const trialStart = typeof env.PROMPT_TRIAL_START === 'string' ? env.PROMPT_TRIAL_START : undefined;
    const trialEnd = typeof env.PROMPT_TRIAL_END === 'string' ? env.PROMPT_TRIAL_END : '';
    // 活动状态同时影响头部、页脚和模板详情入口。
    const cacheBuild = remakeCampaignActive(trialStart, Date.now(), trialEnd) ? `${buildId.trim()}-remake-active` : buildId.trim();
    return serveGalleryHtml(request, render, cache, ctx, cacheBuild);
  },
};

// @ts-ignore 保留 OpenNext 的 Durable Object 导出。
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from './.open-next/worker.js';
