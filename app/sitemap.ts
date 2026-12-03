import type { MetadataRoute } from 'next'
import { locales } from '@/i18n'
import { INDEXED_PAGES, languageAlternates, pageUrl } from '@/lib/seo'

export const dynamic = 'force-static'

// https://picaron.fr/sitemap.xml: every indexed page (lib/seo.ts) in each
// language, each entry linking to its other languages. Submitted in Google
// Search Console; robots.txt points to it.
export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXED_PAGES.flatMap(({ path, priority }) =>
    locales.map((locale) => ({
      url: pageUrl(locale, path),
      changeFrequency: 'monthly' as const,
      priority,
      alternates: { languages: languageAlternates(path) },
    }))
  )
}
