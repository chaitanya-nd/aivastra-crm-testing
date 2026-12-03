import type { Block, Field } from 'payload'
import { pageBlocks } from '@/blocks/config'
import { hrefsIn, sanitizeHtml, unwrapLinks } from './sanitize'

/**
 * The page-builder blocks the assistant may use, described to the model straight from
 * src/blocks/config.ts (add a block there and the assistant can use it — add a note below).
 * Left out on purpose: hero (renders an <h1>; AI sections sit below a template that already has one),
 * pricing and testimonials (the model would invent prices / customers),
 * contactForm (needs a form picked by a person) and richText (Lexical JSON — use `html` instead).
 */
const NOTES: Record<string, string> = {
  imageText: 'Text beside an image. Only when a suitable media id from MEDIA exists (image is required).',
  featureGrid: '2–4 column grid of short feature cards.',
  steps: 'Numbered how-it-works steps (3–5).',
  tabs: 'Tabbed panels; each tab has a heading and text.',
  faq: 'Questions and answers. Answers are plain text, 1–3 sentences.',
  cta: 'Call-to-action band with one button. Link to a real page (e.g. /contact-us/ or /pricing/).',
  postFeed: 'Automatic list of latest blog posts/guides/cases/updates. No text to write besides the heading.',
  html: 'Free-form section: semantic HTML in `html` plus optional CSS in `css` (scoped to this section automatically). Use for layouts the other blocks cannot express. No <script>, no forms, no iframes. Use <h2>/<h3> (never <h1>).',
}
export const AI_BLOCKS = Object.keys(NOTES)
const BY_SLUG = new Map(pageBlocks.filter((b) => AI_BLOCKS.includes(b.slug)).map((b) => [b.slug, b] as const))

const flat = (fields: Field[]): Field[] =>
  fields.flatMap((f: any) => (f.type === 'row' || f.type === 'collapsible' ? flat(f.fields) : f.type === 'tabs' ? f.tabs.flatMap((t: any) => flat(t.fields)) : [f]))
const isLinkGroup = (f: any) => f.type === 'group' && flat(f.fields).some((x: any) => x.name === 'reference')
const opts = (f: any): string[] => (f.options || []).map((o: any) => (typeof o === 'string' ? o : o.value))

function describe(fields: Field[], indent = '    '): string {
  return flat(fields)
    .filter((f: any) => f.name && f.type !== 'ui' && f.type !== 'relationship')
    .map((f: any) => {
      const req = f.required ? ' (required)' : ''
      if (isLinkGroup(f)) return `${indent}${f.name}: { label: string, url: string, newTab?: boolean }${req}`
      if (f.type === 'array') return `${indent}${f.name}: array${f.maxRows ? ` (max ${f.maxRows})` : ''} of {\n${describe(f.fields, indent + '  ')}\n${indent}}${req}`
      if (f.type === 'group') return `${indent}${f.name}: {\n${describe(f.fields, indent + '  ')}\n${indent}}`
      if (f.type === 'select' || f.type === 'radio') return `${indent}${f.name}: one of ${opts(f).map((o) => JSON.stringify(o)).join(' | ')}${req}`
      if (f.type === 'upload') return `${indent}${f.name}: media id from MEDIA (number)${req}`
      if (f.type === 'number') return `${indent}${f.name}: number${req}`
      if (f.type === 'checkbox') return `${indent}${f.name}: boolean`
      return `${indent}${f.name}: string${f.type === 'textarea' ? ' (plain text, may contain line breaks)' : f.type === 'code' ? ` (${f.admin?.language || 'code'})` : ''}${req}`
    })
    .join('\n')
}

/** Text catalogue of the blocks for the system prompt. */
export function blockCatalogue(): string {
  return [...BY_SLUG.values()]
    .map((b: Block) => `- blockType "${b.slug}" — ${NOTES[b.slug]}\n${describe(b.fields)}`)
    .join('\n\n')
}

export type LinkCheck = { has: (path: string) => boolean; site: string }
export type NormCtx = { mediaIds: Set<string>; links: LinkCheck; warnings: string[] }

/** Turn any link the model wrote into a site path we can check, or null for external / special links. */
export function toInternalPath(url: string, site: string): string | null {
  let u = url.trim()
  if (!u || u.startsWith('#') || /^(mailto|tel):/i.test(u)) return null
  const hosts = [site.replace(/\/$/, ''), 'https://aivastra.com', 'https://www.aivastra.com', 'http://aivastra.com']
  for (const h of hosts) if (u.toLowerCase().startsWith(h.toLowerCase())) { u = u.slice(h.length) || '/'; break }
  if (/^https?:\/\//i.test(u)) return null
  if (!u.startsWith('/')) u = `/${u}`
  u = u.split('#')[0]!.split('?')[0]!
  return u.endsWith('/') ? u : `${u}/`
}

/** Check a link: internal ones must be real published pages; external must be https. Returns the cleaned URL or null. */
export function checkLink(url: unknown, ctx: NormCtx, where: string): string | null {
  const raw = String(url || '').trim()
  if (!raw) return null
  if (raw.startsWith('#') || /^(mailto|tel):/i.test(raw)) return raw
  const p = toInternalPath(raw, ctx.links.site)
  if (p === null) {
    if (/^https:\/\//i.test(raw)) { ctx.warnings.push(`External link kept in ${where}: ${raw}`); return raw }
    ctx.warnings.push(`Removed a non-https link in ${where}: ${raw}`)
    return null
  }
  if (p === '/' || ctx.links.has(p)) return p
  ctx.warnings.push(`Removed a link to a page that doesn't exist in ${where}: ${p}`)
  return null
}

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)

function norm(fields: Field[], input: any, ctx: NormCtx, where: string): { value: any; missing: string[] } {
  const out: any = {}
  const missing: string[] = []
  const src = input && typeof input === 'object' ? input : {}
  for (const f of flat(fields) as any[]) {
    if (!f.name || f.type === 'ui') continue
    const v = src[f.name]
    if (isLinkGroup(f)) {
      const url = v && typeof v === 'object' ? checkLink(v.url, ctx, where) : null
      if (url) out[f.name] = { type: 'custom', url, label: clip(v.label, 80) || 'Learn more', newTab: Boolean(v.newTab) }
      else if (f.required) missing.push(f.name)
      continue
    }
    switch (f.type) {
      case 'text': case 'textarea': case 'email': {
        // plain-text fields render as text: drop any markup the model slipped in
        let s = clip(String(v ?? '').replace(/<[^>]*>/g, ''), f.type === 'text' ? 300 : 4000)
        // URL-ish text fields (e.g. imageUrl): only https or a site path
        if (s && /url$/i.test(f.name) && !/^(https:\/\/|\/)/i.test(s)) { ctx.warnings.push(`Ignored an invalid ${f.name} in ${where}: ${s}`); s = '' }
        if (s) out[f.name] = s
        else if (f.required) missing.push(f.name)
        break
      }
      case 'code': {
        const s = String(v ?? '').slice(0, 60_000)
        if (s.trim()) out[f.name] = s
        else if (f.required) missing.push(f.name)
        break
      }
      case 'select': case 'radio': {
        const o = opts(f)
        if (o.includes(String(v))) out[f.name] = String(v)
        else if (f.defaultValue !== undefined) out[f.name] = f.defaultValue
        else if (f.required) missing.push(f.name)
        break
      }
      case 'number': {
        let n = Number(v)
        if (!Number.isFinite(n)) { if (f.defaultValue !== undefined) out[f.name] = f.defaultValue; break }
        if (f.min !== undefined) n = Math.max(f.min, n)
        if (f.max !== undefined) n = Math.min(f.max, n)
        out[f.name] = n
        break
      }
      case 'checkbox':
        if (v !== undefined) out[f.name] = Boolean(v)
        break
      case 'upload': {
        const id = v && typeof v === 'object' ? v.id : v
        if (id != null && ctx.mediaIds.has(String(id))) out[f.name] = Number(id) || id
        else {
          if (id != null && id !== '') ctx.warnings.push(`Ignored an unknown image (${id}) in ${where}`)
          if (f.required) missing.push(f.name)
        }
        break
      }
      case 'array': {
        const items = Array.isArray(v) ? v.slice(0, f.maxRows || 24) : []
        const rows = items.map((x: any, i: number) => norm(f.fields, x, ctx, `${where} › ${f.name} ${i + 1}`)).filter((r) => !r.missing.length).map((r) => r.value)
        if (rows.length) out[f.name] = rows
        else if (f.required || f.minRows) missing.push(f.name)
        break
      }
      case 'group': {
        const r = norm(f.fields, v, ctx, where)
        out[f.name] = r.value
        missing.push(...r.missing.map((m) => `${f.name}.${m}`))
        break
      }
      default:
        break // relationship / json / blocks: never set by the assistant
    }
  }
  return { value: out, missing }
}

/** Validate the sections the model proposed. Unknown or incomplete sections are dropped with a warning. */
export function normalizeSections(raw: unknown, ctx: NormCtx): any[] {
  const list = Array.isArray(raw) ? raw.slice(0, 20) : []
  const out: any[] = []
  list.forEach((s: any, i: number) => {
    const type = String(s?.blockType || '')
    const block = BY_SLUG.get(type)
    const where = `section ${i + 1} (${type || 'unknown'})`
    if (!block) { ctx.warnings.push(`Skipped ${where}: not a block the assistant can use`); return }
    const input = { ...s }
    if (type === 'html') {
      const clean = sanitizeHtml(input.html)
      const bad = new Set<string>()
      for (const h of hrefsIn(clean)) if (checkLink(h, ctx, where) === null && !h.startsWith('#')) bad.add(h)
      input.html = unwrapLinks(clean, bad).replace(/<h1\b/gi, '<h2').replace(/<\/h1>/gi, '</h2>')
    }
    const r = norm(block.fields, input, ctx, where)
    if (r.missing.length) { ctx.warnings.push(`Skipped ${where}: missing ${r.missing.join(', ')}`); return }
    out.push({ blockType: type, blockName: clip(s.blockName, 60) || undefined, ...r.value })
  })
  return out
}
