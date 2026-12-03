import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

// Placeholder page: kept out of search results until it has content.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'medias', '/boucaniers/medias', { index: false })
}

export default function MediasPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="title-page">Médias</h1>
      <p className="text-ink text-lg">
        Contenu à venir - galerie de médias, vidéos, et presse.
      </p>
    </div>
  )
}
