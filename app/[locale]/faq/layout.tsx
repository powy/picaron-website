import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

// /faq only redirects to /boucaniers/faq: kept out of search results, with
// the real FAQ as its canonical address.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'faq', '/boucaniers/faq', { index: false })
}

export default function FaqLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
