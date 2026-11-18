import type { MetadataRoute } from 'next';
import { getSiteUrl } from '~/lib/seo/metadata';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User'],
        allow: '/',
        disallow: ['/api/', '/account/'],
      },
      { userAgent: '*', disallow: '/' },
    ],
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
