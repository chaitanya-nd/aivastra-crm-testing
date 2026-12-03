import type { Payload, Where } from 'payload'
import { collect, SOURCES } from '@/lib/sitemap'
import { SITE_URL } from '@/lib/urls'

/** Published, indexable URLs with titles — the only internal links the assistant may use. Cached briefly. */
let pagesCache: { at: number; rows: { path: string; title: string; kind: string }[] } | null = null

export async function sitePages(payload: Payload) {
  if (pagesCache && Date.now() - pagesCache.at < 5 * 60_000) return pagesCache.rows
  const [ps, settings]: any[] = await Promise.all([
    payload.findGlobal({ slug: 'plugin-settings' as any, depth: 0, overrideAccess: true }).catch(() => ({})),
    payload.findGlobal({ slug: 'site-settings' as any, depth: 0, overrideAccess: true }).catch(() => ({})),
  ])
  const rows: { path: string; title: string; kind: string }[] = []
  for (const src of SOURCES) {
    const { rows: entries } = await collect(src, settings, ps).catch(() => ({ rows: [] as any[] }))
    for (const e of entries) {
      const path = e.loc.startsWith(SITE_URL) ? e.loc.slice(SITE_URL.length) || '/' : e.loc
      rows.push({ path, title: String(e.title || '').replace(/\s+/g, ' ').slice(0, 90), kind: src.key })
    }
  }
  pagesCache = { at: Date.now(), rows }
  return rows
}

export type MediaRow = { id: string; alt: string; url: string }

/** Images the assistant may place: ones matching words from the request, plus the latest uploads. */
export async function mediaFor(payload: Payload, request: string): Promise<MediaRow[]> {
  const words = [...new Set(request.toLowerCase().match(/[a-z][a-z-]{3,}/g) || [])].slice(0, 6)
  const select = { alt: true, url: true, filename: true, mimeType: true, externalUrl: true } as any
  const [match, recent] = await Promise.all([
    words.length
      ? payload.find({ collection: 'media', depth: 0, limit: 40, overrideAccess: true, select, where: { or: words.flatMap((w): Where[] => [{ alt: { like: w } }, { filename: { like: w } }]) } })
      : Promise.resolve({ docs: [] as any[] }),
    payload.find({ collection: 'media', depth: 0, limit: 20, overrideAccess: true, select, sort: '-createdAt' }),
  ])
  const seen = new Set<string>()
  const out: MediaRow[] = []
  for (const m of [...match.docs, ...recent.docs] as any[]) {
    const id = String(m.id)
    if (seen.has(id) || (m.mimeType && !String(m.mimeType).startsWith('image/'))) continue
    seen.add(id)
    out.push({ id, alt: String(m.alt || m.filename || '').slice(0, 100), url: m.externalUrl || m.url || '' })
  }
  return out.slice(0, 50)
}

/** Active auto-link keywords → URL, so suggested anchor text lines up with the site's linking plan. */
export async function autoLinkList(payload: Payload) {
  const r = await payload.find({ collection: 'auto-links' as any, depth: 0, limit: 200, overrideAccess: true, where: { active: { equals: true } } }).catch(() => ({ docs: [] as any[] }))
  return (r.docs as any[]).map((d) => `${d.keyword} → ${d.url}`)
}

/** A compact, readable summary of the page being edited (what the model needs, not the raw document). */
export function pageSummary(doc: any, path: string) {
  const text = (v: any): string[] => {
    if (typeof v === 'string') return v.trim() ? [v.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()] : []
    if (Array.isArray(v)) return v.flatMap(text)
    if (v && typeof v === 'object') return Object.entries(v).filter(([k]) => !['id', 'blockType', 'blockName'].includes(k)).flatMap(([, x]) => text(x))
    return []
  }
  const content = text(doc.acf).concat(text(doc.contentHtml)).join(' • ').slice(0, 6000)
  return {
    title: doc.title,
    path,
    template: doc.template,
    status: doc._status,
    seo: { title: doc.meta?.title || '', description: doc.meta?.description || '', focusKeyword: doc.meta?.focusKeyword || '' },
    templateContent: content,
    aiSections: Array.isArray(doc.aiSections) ? doc.aiSections.map(({ id, ...b }: any) => b) : [],
  }
}
