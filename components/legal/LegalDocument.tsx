import { useTranslations } from 'next-intl'
import { LegalList, LegalSection, legalTags } from './LegalSection'

type Block = string | Record<string, string>
type Sections = Record<string, { title: string } & Record<string, Block>>

/**
 * A legal page whose whole text is in messages/*.json under `namespace`:
 * `title`, then `sections`, each with a `title` and blocks in order. A block
 * that is a string is a paragraph; a block that is an object is a bulleted
 * list, one item per entry. Text may use the tags of legalTags().
 */
export default function LegalDocument({ namespace, locale }: { namespace: string; locale: string }) {
  const t = useTranslations(namespace)
  const tLegal = useTranslations('legal')
  const tags = legalTags(locale)
  const sections = t.raw('sections') as Sections

  return (
    <div className="mt-8">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="title-page">{t('title')}</h1>

        <div className="prose prose-lg max-w-none text-ink stack-y-8">
          {Object.entries(sections).map(([sectionKey, section]) => (
            <LegalSection key={sectionKey} title={t(`sections.${sectionKey}.title`)}>
              {Object.entries(section)
                .filter(([blockKey]) => blockKey !== 'title')
                .map(([blockKey, block], index) => {
                  const path = `sections.${sectionKey}.${blockKey}`
                  const spacing = index === 0 ? '' : 'mt-4'
                  if (typeof block === 'string') {
                    return (
                      <p key={blockKey} className={spacing}>
                        {t.rich(path, tags)}
                      </p>
                    )
                  }
                  return (
                    <div key={blockKey} className={spacing}>
                      <LegalList>
                        {Object.keys(block).map((itemKey) => (
                          <li key={itemKey}>{t.rich(`${path}.${itemKey}`, tags)}</li>
                        ))}
                      </LegalList>
                    </div>
                  )
                })}
            </LegalSection>
          ))}

          <p className="legal-update-note">{tLegal('updated', { date: t('updatedOn') })}</p>
        </div>
      </div>
    </div>
  )
}
