import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The legal pages (mentions légales, privacy policy, cookies) are drawn from
// messages/*.json by components/legal/LegalDocument.tsx: the shape of the text
// is the shape of the page, so French and English must match key for key.

const NAMESPACES = ['legal', 'legalNotice', 'privacy', 'cookiePolicy'];
// The tags legalTags() knows (components/legal/LegalSection.tsx).
const TAGS = new Set(['b', 'br', 'contact', 'privacy', 'cookies', 'url', 'todo']);

type Tree = string | { [key: string]: Tree };
const load = (locale: string) =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8')) as Record<string, Tree>;
const fr = load('fr');
const en = load('en');

function shape(tree: Tree, path = ''): string[] {
  if (typeof tree === 'string') return [path];
  return Object.entries(tree).flatMap(([key, value]) => shape(value, `${path}.${key}`));
}

function texts(tree: Tree): string[] {
  return typeof tree === 'string' ? [tree] : Object.values(tree).flatMap(texts);
}

test('the legal texts have the same sections, paragraphs and list items in French and English', () => {
  for (const namespace of NAMESPACES) {
    assert.ok(fr[namespace], `messages/fr.json has no ${namespace}`);
    assert.deepEqual(shape(en[namespace]), shape(fr[namespace]), namespace);
  }
});

test('the legal texts use only the tags the legal pages know', () => {
  for (const namespace of NAMESPACES) {
    for (const text of [...texts(fr[namespace]), ...texts(en[namespace])]) {
      for (const [, tag] of text.matchAll(/<\/?([a-zA-Z]+)>/g)) {
        assert.ok(TAGS.has(tag), `unknown tag <${tag}> in ${namespace}: ${text.slice(0, 60)}`);
      }
    }
  }
});

test('the legal texts give no address of the unlinked v3 shop', () => {
  for (const namespace of NAMESPACES) {
    assert.doesNotMatch(JSON.stringify([fr[namespace], en[namespace]]), /boutique-v3/);
  }
});
