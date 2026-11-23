import type { MetadataRoute } from 'next';
import { getSiteUrl } from '~/lib/seo/metadata';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        // Bing 爬取频率远高于其它允许的爬虫，用 Crawl-delay 限速（Bing 遵守该指令，上限 30 秒）。
        userAgent: ['Bingbot'],
        allow: '/',
        disallow: ['/api/', '/account/'],
        crawlDelay: 30,
      },
      {
        userAgent: ['Googlebot', 'OAI-SearchBot', 'ChatGPT-User'],
        allow: '/',
        disallow: ['/api/', '/account/'],
      },
      { userAgent: '*', disallow: '/' },
    ],
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
