import type { ReactNode } from 'react'
import Link from 'next/link'

// Building blocks of the legal pages (mentions légales, privacy policy,
// cookies). Their text lives in messages/*.json; these are the tags it may use
// with t.rich:
//   <b>…</b>                 bold
//   <br></br>                line break
//   <contact>…</contact>     link to the contact page
//   <privacy>…</privacy>     link to the privacy policy
//   <cookies>…</cookies>     link to the cookie page
//   <url>https://…</url>     outside link; the text is the address
//   <todo>…</todo>           information the owner still has to give: shown
//                            on purpose, so the page cannot go live unnoticed
//                            with a gap in it.
export function legalTags(locale: string) {
  const internal = (path: string) => {
    const InternalLink = (chunks: ReactNode) => (
      <Link href={`/${locale}${path}`} className="text-pirate-red underline">
        {chunks}
      </Link>
    )
    return InternalLink
  }
  return {
    b: (chunks: ReactNode) => <strong>{chunks}</strong>,
    br: () => <br />,
    contact: internal('/contact'),
    privacy: internal('/politique-confidentialite'),
    cookies: internal('/cookies'),
    url: (chunks: ReactNode) => {
      const href = String(Array.isArray(chunks) ? chunks.join('') : chunks)
      return (
        <a href={href} className="text-pirate-red underline break-words" target="_blank" rel="noopener noreferrer">
          {href}
        </a>
      )
    },
    todo: (chunks: ReactNode) => (
      <mark className="bg-yellow-200 text-ink px-1 font-semibold" data-legal-todo="">
        {chunks}
      </mark>
    ),
  }
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="heading-section-on-light">{title}</h2>
      {children}
    </section>
  )
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc list-inside stack-y-1 ml-4">{children}</ul>
}
