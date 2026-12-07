'use client'

import { useAllFormFields, useDocumentInfo } from '@payloadcms/ui'
import { useCallback, useEffect, useState } from 'react'
import { getPath } from '@/lib/urls'

type Block = { source: 'Automatic' | 'Custom JSON-LD field' | 'Site-wide'; types: string[]; json: string }
type Result = { blocks: Block[]; faqMicrodata: number; from: 'live' | 'draft' } | { error: string }

const norm = (s: string) => { try { return JSON.stringify(JSON.parse(s)) } catch { return s.trim() } }
const typesOf = (o: any): string[] => {
  const nodes = Array.isArray(o?.['@graph']) ? o['@graph'] : Array.isArray(o) ? o : [o]
  return nodes.map((n: any) => (Array.isArray(n?.['@type']) ? n['@type'].join('/') : n?.['@type'])).filter(Boolean)
}
const customBlocks = (html: string) => {
  if (!html.trim()) return [] as string[]
  const m = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((x) => x[1])
  return (m.length ? m : [html]).map(norm)
}
const countFaq = (o: any): number => (o && typeof o === 'object' ? (o['@type'] === 'FAQPage' ? 1 : 0) + Object.values(o).reduce((n: number, v) => n + countFaq(v), 0) : 0)

/** Read-only view of the structured data the saved page really outputs (automatic + custom), with a duplicate-FAQ check. */
export function SchemaPreview() {
  const [fields] = useAllFormFields()
  const { collectionSlug, id } = useDocumentInfo()
  const v = (p: string) => (fields?.[p]?.value as any) ?? ''
  const slug = String(v('slug') || '')
  const custom = String(v('meta.customSchema') || '')
  const rows = Number(v('breadcrumbs')) || 0
  const crumb = rows > 0 ? String(v(`breadcrumbs.${rows - 1}.url`) || '') : ''
  const path = collectionSlug && slug ? getPath(collectionSlug, { slug, breadcrumbs: crumb ? [{ url: crumb }] : undefined } as any) : ''
  const [res, setRes] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!path || !id) return
    setBusy(true)
    try {
      const page = path.endsWith('/') ? path : `${path}/`
      let from: 'live' | 'draft' = 'live'
      let r = await fetch(`${page}?schema-preview=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin' })
      if (!r.ok) {
        // Not published yet: render the saved draft (same as the Preview button).
        from = 'draft'
        r = await fetch(`/api/preview?path=${encodeURIComponent(page)}`, { cache: 'no-store', credentials: 'same-origin' })
      }
      if (!r.ok) throw new Error(`Page returned ${r.status}`)
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html')
      const mine = customBlocks(custom)
      const blocks: Block[] = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => {
        const raw = s.textContent || ''
        let obj: any = null
        try { obj = JSON.parse(raw) } catch { /* shown as-is */ }
        const types = obj ? typesOf(obj) : ['(invalid JSON)']
        const source: Block['source'] = mine.includes(norm(raw)) ? 'Custom JSON-LD field' : types.some((t) => t === 'Organization' || t === 'WebSite' || t === 'LocalBusiness') ? 'Site-wide' : 'Automatic'
        return { source, types, json: obj ? JSON.stringify(obj, null, 2) : raw }
      })
      setRes({ blocks, faqMicrodata: doc.querySelectorAll('[itemtype$="schema.org/FAQPage"]').length, from })
    } catch (e: any) {
      setRes({ error: e?.message || 'Could not load the page' })
    } finally {
      setBusy(false)
    }
  }, [path, id, custom])

  useEffect(() => { void load() }, [path, id]) // eslint-disable-line react-hooks/exhaustive-deps

  const box: React.CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 4, padding: '12px 14px', marginBottom: 24, background: 'var(--theme-elevation-50)' }
  const tag = (bg: string): React.CSSProperties => ({ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: bg, color: '#fff', whiteSpace: 'nowrap' })
  const colors = { Automatic: '#2271b1', 'Custom JSON-LD field': '#8c5e00', 'Site-wide': '#646970' } as const

  let body: React.ReactNode
  if (!id) body = <p style={{ margin: 0 }}>Save the document once to see the schema it outputs.</p>
  else if (!res || busy) body = <p style={{ margin: 0 }}>Loading the page…</p>
  else if ('error' in res) body = <p style={{ margin: 0, color: 'var(--theme-error-500)' }}>{res.error}</p>
  else {
    const faqLd = res.blocks.reduce((n, b) => { try { return n + countFaq(JSON.parse(b.json)) } catch { return n } }, 0)
    const faqTotal = faqLd + res.faqMicrodata
    body = (
      <>
        {res.from === 'draft' && <p style={{ margin: '0 0 8px' }}>Not published yet: showing the last saved draft.</p>}
        <p style={{ margin: '0 0 10px', fontWeight: 600, color: faqTotal > 1 ? 'var(--theme-error-500)' : undefined }}>
          FAQ schemas on this page: {faqTotal}
          {faqTotal > 1 && ' — duplicate! Google will see the FAQ more than once.'}
          {res.faqMicrodata > 0 && ` (${res.faqMicrodata} as microdata in the FAQ section)`}
        </p>
        {res.blocks.map((b, i) => (
          <div key={i} style={{ borderTop: '1px solid var(--theme-elevation-150)', padding: '8px 0' }}>
            <button type="button" onClick={() => setOpen(open === i ? null : i)} style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
              <span>{open === i ? '▾' : '▸'}</span>
              <span style={{ flex: 1, fontFamily: 'monospace' }}>{b.types.join(', ') || '(no @type)'}</span>
              <span style={tag(colors[b.source])}>{b.source}</span>
            </button>
            {open === i && <pre style={{ margin: '8px 0 0', maxHeight: 420, overflow: 'auto', fontSize: 12, background: 'var(--theme-elevation-0)', padding: 10, borderRadius: 4, whiteSpace: 'pre-wrap' }}>{b.json}</pre>}
          </div>
        ))}
      </>
    )
  }

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <strong style={{ flex: 1 }}>Generated schema (read-only)</strong>
        {id && <button type="button" className="btn btn--style-secondary btn--size-small" style={{ margin: 0 }} onClick={() => void load()} disabled={busy}>Refresh</button>}
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--theme-elevation-500)' }}>
        What this page outputs right now, made automatically from its fields. It updates when you save. Only add something in Custom JSON-LD below if it is not already listed here.
      </p>
      {body}
    </div>
  )
}
