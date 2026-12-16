/**
 * Fill an empty `contentHtml` from the ORIGINAL WordPress HTML kept in seed/wp-full.json
 * (the Lexical import lost tables / heading structure). Only the slugs you pass are touched;
 * posts that already have contentHtml are skipped; the Lexical `content` is never modified.
 *
 *   pnpm tsx --env-file=.env scripts/seed-post-html.ts <slug> [slug…]            # dry run: writes files only
 *   pnpm tsx --env-file=.env scripts/seed-post-html.ts --apply <slug> [slug…]    # writes contentHtml
 *
 * Output (backup + proposed HTML) goes to OUT_DIR. Rollback: set contentHtml back to '' on the post.
 */
import config from '@payload-config'
import { getPayload } from 'payload'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const OUT_DIR = process.env.OUT_DIR || '/tmp/seed-html'

// same cleaning as scripts/sync-post-html.ts
const clean = (h: string) =>
  h.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
    .replace(/\[\/?[a-z_]+[^\]]*\]/gi, '')
    .replace(/(href=["'])https?:\/\/(?:new\.|www\.)?aivastra\.(?:com|local)(?=["'\/#?])/gi, '$1')
    .replace(/<h1/gi, '<h2').replace(/<\/h1>/gi, '</h2>')
    .replace(/<table\b([^>]*)>/gi, (_m, a) => `<table${a.replace(/\s(width|height)=["'][^"']*["']/gi, '').replace(/\sstyle=["'][^"']*["']/gi, '')}>`)

// WordPress stores paragraphs separated by blank lines and adds <p> on display (wpautop); do the same here.
const BLOCK = /^<(h[1-6]|table|ul|ol|div|figure|blockquote|pre|hr|p|section|iframe|style|script)\b/i
const autop = (h: string) =>
  h.replace(/\r\n?/g, '\n')
    .replace(/(<(?:h[1-6]|ul|ol|table|blockquote)\b)/gi, '\n\n$1')
    .replace(/(<\/(?:h[1-6]|ul|ol|table|blockquote)>)/gi, '$1\n\n')
    .split(/\n{2,}/).map((c) => c.trim()).filter(Boolean)
    .map((c) => (BLOCK.test(c) ? c : `<p>${c.replace(/\n/g, '<br />\n')}</p>`)).join('\n')

const words = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#\d+;|&\w+;/g, ' ').split(/\s+/).filter(Boolean).length
const lexText = (n: any): string => (n?.text ? n.text + ' ' : '') + (n?.children || []).map(lexText).join('')

async function main() {
  const args = process.argv.slice(2)
  const apply = args.includes('--apply')
  const slugs = args.filter((a) => !a.startsWith('--'))
  if (!slugs.length) throw new Error('give at least one slug')
  mkdirSync(OUT_DIR, { recursive: true })

  const seed = JSON.parse(readFileSync(new URL('../seed/wp-full.json', import.meta.url), 'utf8'))
  const bySlug = new Map<string, any>(seed.items.map((i: any) => [i.slug, i]))
  const payload = await getPayload({ config })

  for (const slug of slugs) {
    const src = bySlug.get(slug)
    if (!src?.html?.trim()) { console.log(slug, 'SKIP: no html in seed'); continue }
    const r = await payload.find({ collection: 'posts', where: { slug: { equals: slug } }, limit: 1, depth: 0, draft: false, overrideAccess: true })
    const p: any = r.docs[0]
    if (!p) { console.log(slug, 'SKIP: post not found'); continue }
    if (p.contentHtml?.trim()) { console.log(slug, 'SKIP: contentHtml already set'); continue }

    const html = autop(clean(src.html))
    const lexWords = words(lexText(p.content?.root))

    // A newer unpublished draft/autosave must not be published by accident: only proceed when the latest
    // version differs from the current doc in nothing but derived fields.
    const lv: any = (await payload.findVersions({ collection: 'posts', where: { parent: { equals: p.id } }, sort: '-updatedAt', limit: 1, depth: 0, overrideAccess: true })).docs[0]
    const IGN = new Set(['id', 'updatedAt', 'createdAt', 'modifiedAt', '_status', 'contentHtml', 'seoScore', 'internalLinks', 'externalLinks', 'incomingLinks'])
    const changed = lv ? Object.keys({ ...lv.version, ...p }).filter((k) => !IGN.has(k) && JSON.stringify(lv.version[k]) !== JSON.stringify(p[k])) : []
    if (changed.length) { console.log(slug, 'SKIP: has unpublished draft edits in', changed.join(',')); continue }

    writeFileSync(`${OUT_DIR}/${slug}.proposed.html`, html)
    writeFileSync(`${OUT_DIR}/${slug}.backup.json`, JSON.stringify({ id: p.id, slug, _status: p._status, modifiedAt: p.modifiedAt, updatedAt: p.updatedAt, contentHtml: p.contentHtml ?? null, content: p.content }, null, 1))
    console.log(slug, `| status=${p._status} | words lexical=${lexWords} seed=${words(html)} | tables=${(html.match(/<table/gi) || []).length}`)

    if (apply) {
      const wasPublished = p._status === 'published'
      await payload.update({
        collection: 'posts', id: p.id, data: { contentHtml: html, _status: wasPublished ? 'published' : 'draft' } as any, depth: 0, overrideAccess: true,
        draft: !wasPublished, context: { disableRevalidate: true, keepModified: true }, // no cache bust / IndexNow / email, keep "last modified"
      })
      const a: any = (await payload.find({ collection: 'posts', where: { id: { equals: p.id } }, limit: 1, depth: 0, draft: false, overrideAccess: true })).docs[0]
      console.log(`  -> written | status ${p._status} -> ${a._status}${a._status !== p._status ? '  !!! STATUS CHANGED' : ''}`)
    }
  }
  console.log(apply ? 'APPLIED' : 'DRY RUN only (nothing written to the database)')
  process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })
