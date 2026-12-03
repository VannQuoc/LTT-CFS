import type { MetadataRoute } from 'next';
import { siteOrigin } from './site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteOrigin + '/' }];
}
