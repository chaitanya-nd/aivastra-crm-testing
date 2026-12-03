'use client'

import { useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'

/**
 * AI page assistant: a chat panel that opens as soon as a page is being edited (or created).
 * On a new page the chat sets the page up: it proposes title, URL, sections and SEO, and "Create page"
 * saves it as a draft and opens it. The model proposes sections / SEO; nothing changes
 * until the editor clicks "Apply to draft", which saves a draft version (the live page is untouched until
 * the normal Publish). Every request is logged in Settings → AI requests.
 */

type Proposal = { sessionId: string | number; action: 'none' | 'append' | 'replace'; sections: any[]; seo: any; page?: { title: string; slug: string } | null; warnings: string[] }
type Msg = { role: 'user' | 'assistant'; text: string; history?: string; proposal?: Proposal; error?: boolean; applied?: boolean }

const QUICK_NEW = [
  'Build a landing page for our AI virtual try-on for Shopify fashion stores',
  'Build a page explaining how AI model photos replace studio shoots, for marketplace sellers',
  'Build a use-case page for jewellery brands',
]
const QUICK = [
  'Add an FAQ section (5 questions) based on this page, with links to related pages',
  'Add a 3-step “how it works” section',
  'Add a feature grid of the main benefits',
  'Write the SEO title, description and focus keyword for this page',
  'Add a call-to-action section linking to the contact page',
]

const LABEL: Record<string, string> = { html: 'Custom HTML', faq: 'FAQ', steps: 'Steps', featureGrid: 'Feature grid', tabs: 'Tabs', cta: 'Call to action', imageText: 'Image + text', postFeed: 'Content feed' }

function sectionTitle(s: any): string {
  if (s.heading) return s.heading
  if (s.blockType === 'html') return String(s.html || '').match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i)?.[1]?.replace(/<[^>]+>/g, '').trim() || 'Custom section'
  return LABEL[s.blockType] || s.blockType
}
function sectionLinks(s: any): string[] {
  const out = new Set<string>()
  const walk = (v: any) => {
    if (!v) return
    if (typeof v === 'string') { for (const m of v.matchAll(/href=["']([^"']+)["']/g)) out.add(m[1]!) }
    else if (Array.isArray(v)) v.forEach(walk)
    else if (typeof v === 'object') { if (typeof v.url === 'string' && v.type === 'custom') out.add(v.url); Object.values(v).forEach(walk) }
  }
  walk(s)
  return [...out]
}

export function PageAssistant() {
  const { id, collectionSlug, hasPublishedDoc } = useDocumentInfo()
  const modified = useFormModified()
  const formTitle = useFormFields(([fields]) => fields?.title?.value) as string | undefined
  const aiCount = useFormFields(([fields]) => Number(fields?.aiSections?.value) || 0)
  // Set-up mode: a page that has never been published and has no AI sections yet (Create page autosaves
  // an empty draft straight away, so a brand-new page already has an id).
  const isNew = !id || (!hasPublishedDoc && aiCount === 0)
  const closedKey = `aia-closed:${collectionSlug}:${id ?? 'new'}`
  const [status, setStatus] = useState<{ available: boolean; reason?: string; model?: string } | null>(null)
  const [open, setOpenState] = useState(false)
  const setOpen = (v: boolean) => {
    setOpenState(v)
    try { v ? sessionStorage.removeItem(closedKey) : sessionStorage.setItem(closedKey, '1') } catch { /* storage blocked */ }
  }
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [applying, setApplying] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const [wide, setWideState] = useState(false)
  const setWide = (v: boolean) => { setWideState(v); try { localStorage.setItem('aia-wide', v ? '1' : '0') } catch { /* storage blocked */ } }
  useEffect(() => { try { setWideState(localStorage.getItem('aia-wide') === '1') } catch { /* storage blocked */ } }, [])
  // grow the composer with its text, like ChatGPT / Claude (up to ~8 lines)
  useEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
    el.style.overflowY = el.scrollHeight > 200 ? 'auto' : 'hidden'
  }, [input, open])

  useEffect(() => {
    fetch('/api/av/ai/chat', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setStatus(d || { available: false, reason: 'Could not check the AI assistant status.' })
        // open by itself when editing starts, unless the editor closed it for this page in this tab
        let closed = false
        try { closed = sessionStorage.getItem(closedKey) === '1' } catch { /* storage blocked */ }
        if (!closed) setOpenState(true)
      })
      .catch(() => { setStatus({ available: false, reason: 'Could not reach the server.' }); setOpenState(true) })
  }, [closedKey])
  // docked panel: make room for it beside the editor
  useEffect(() => {
    document.body.classList.toggle('aia-docked', open && !wide)
    document.body.classList.toggle('aia-wide', open && wide)
    return () => document.body.classList.remove('aia-docked', 'aia-wide')
  }, [open, wide])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy])

  if (!status) return null
  const ready = status.available

  async function send(text: string) {
    const t = text.trim()
    if (!t || busy) return
    const next: Msg[] = [...msgs, { role: 'user', text: t }]
    setMsgs(next); setInput(''); setBusy(true)
    const messages = next.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.role === 'assistant' ? m.history || m.text : m.text }))
    try {
      const r = await fetch('/api/av/ai/chat', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ collection: collectionSlug, id: id ?? undefined, setup: isNew, title: formTitle || '', messages }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) setMsgs([...next, { role: 'assistant', text: d.error || `Request failed (${r.status}).`, error: true }])
      else setMsgs([...next, {
        role: 'assistant', text: d.reply, history: d.history,
        proposal: d.action !== 'none' || d.seo || d.page ? { sessionId: d.sessionId, action: d.action, sections: d.sections || [], seo: d.seo, page: d.page, warnings: d.warnings || [] } : undefined,
      }])
    } catch {
      setMsgs([...next, { role: 'assistant', text: 'Could not reach the server.', error: true }])
    }
    setBusy(false)
  }

  async function apply(i: number, what: 'all' | 'seo') {
    const p = msgs[i]?.proposal
    if (!p || applying) return
    if (!isNew && modified && !confirm('You have unsaved changes in the form. Applying saves a draft and reloads the editor, which discards them. Continue?')) return
    setApplying(true)
    if (!id) return createPage(i, p)
    try {
      const cur = await (await fetch(`/api/${collectionSlug}/${id}?depth=0&draft=true`, { credentials: 'include' })).json()
      const body: any = { _status: 'draft' }
      if (what === 'all' && p.action !== 'none') {
        const existing = Array.isArray(cur.aiSections) ? cur.aiSections : []
        body.aiSections = p.action === 'replace' ? p.sections : [...existing, ...p.sections]
      }
      if (p.seo) body.meta = { ...(cur.meta || {}), ...Object.fromEntries(Object.entries(p.seo).filter(([, v]) => v)) }
      // a page being set up gets the suggested title / URL, but never overwrites ones the editor already typed
      if (what === 'all' && p.page) {
        if (!String(cur.title || '').trim()) body.title = p.page.title
        if (!String(cur.slug || '').trim() || /^\d+$/.test(String(cur.slug))) body.slug = p.page.slug
      }
      const r = await fetch(`/api/${collectionSlug}/${id}?depth=0&draft=true`, { method: 'PATCH', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      if (!r.ok) {
        const e = await r.json().catch(() => ({}))
        alert(`Could not apply: ${e?.errors?.[0]?.message || r.statusText}`)
        setApplying(false)
        return
      }
      await fetch('/api/av/ai/chat', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'applied', sessionId: p.sessionId }) }).catch(() => null)
      setMsgs((m) => m.map((x, j) => (j === i ? { ...x, applied: true } : x)))
      setTimeout(() => window.location.reload(), 500)
    } catch {
      alert('Could not apply the proposal.')
      setApplying(false)
    }
  }

  /** New page: create it as a draft with everything proposed, then open it in the editor. */
  async function createPage(i: number, p: Proposal) {
    const title = p.page?.title || formTitle
    if (!title) { alert('Ask the assistant for a page title first, or type one in the Title field.'); setApplying(false); return }
    const body: any = { title, _status: 'draft', template: 'default', aiSections: p.action === 'none' ? [] : p.sections }
    if (p.page?.slug) body.slug = p.page.slug
    if (p.seo) body.meta = Object.fromEntries(Object.entries(p.seo).filter(([, v]) => v))
    try {
      const r = await fetch(`/api/${collectionSlug}?depth=0&draft=true`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.doc?.id) {
        alert(`Could not create the page: ${d?.errors?.[0]?.message || r.statusText}`)
        setApplying(false)
        return
      }
      await fetch('/api/av/ai/chat', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'applied', sessionId: p.sessionId }) }).catch(() => null)
      setMsgs((m) => m.map((x, j) => (j === i ? { ...x, applied: true } : x)))
      window.location.assign(`/admin/collections/${collectionSlug}/${d.doc.id}`)
    } catch {
      alert('Could not create the page.')
      setApplying(false)
    }
  }

  const greeting = isNew ? 'What page are we building today?' : 'How should we improve this page?'
  const intro = isNew
    ? 'Tell me what the page is about, who it’s for and what visitors should do next. I’ll draft the title, URL, sections, internal links and SEO for you to review.'
    : 'Ask for new sections, rewrites, internal links or SEO. I use the site’s own blocks and only link to real pages. Nothing goes live until you publish.'

  return (
    <>
      {!open && (
        <button type="button" className="aia-tab" onClick={() => setOpen(true)} aria-label="Open AI page builder">
          <span aria-hidden className="aia-tab-icon">✦</span>
          <span className="aia-tab-label">AI builder</span>
        </button>
      )}
      {open && (
        <aside className={`aia-panel${wide ? ' wide' : ''}`} aria-label="AI page builder">
          <header className="aia-head">
            <div className="aia-head-title">
              <span aria-hidden className="aia-logo">✦</span>
              <div>
                <b>AI page builder</b>
                <small>{ready ? `${isNew ? 'Setting up this page' : 'Editing this page'} · ${status.model}` : 'Setup needed'}</small>
              </div>
            </div>
            <div className="aia-head-actions">
              {msgs.length > 0 && <button type="button" onClick={() => { setMsgs([]); setInput('') }} title="New chat" aria-label="New chat">＋</button>}
              <button type="button" onClick={() => setWide(!wide)} title={wide ? 'Dock to the side' : 'Expand to full screen'} aria-label={wide ? 'Dock to the side' : 'Expand to full screen'}>{wide ? '⇥' : '⤢'}</button>
              <button type="button" onClick={() => setOpen(false)} title="Close" aria-label="Close">✕</button>
            </div>
          </header>

          <div className="aia-scroll">
            <div className="aia-thread">
              {!ready && (
                <div className="aia-setup">
                  <b>The AI page builder isn’t switched on yet</b>
                  <p>{status.reason}</p>
                  <ol>
                    <li>Get a free Gemini API key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> (or use a Claude key).</li>
                    <li>In the server’s <code>.env</code> set <code>AI_ENABLED=true</code> and paste the key after <code>GOOGLE_GENERATIVE_AI_API_KEY=</code> (Claude: <code>AI_PROVIDER=anthropic</code> + <code>ANTHROPIC_API_KEY=</code>).</li>
                    <li>Restart the site. Admins can turn it on or off in <a href="/admin/globals/ai-settings">Settings → AI assistant</a>.</li>
                  </ol>
                  <p className="aia-mute">Never paste API keys into chat or commit them to Git.</p>
                </div>
              )}

              {ready && msgs.length === 0 && (
                <div className="aia-welcome">
                  <span aria-hidden className="aia-logo lg">✦</span>
                  <h2>{greeting}</h2>
                  <p>{intro}</p>
                  <div className="aia-suggest">
                    {(isNew ? QUICK_NEW : QUICK).map((q) => (
                      <button key={q} type="button" onClick={() => send(q)}>{q}</button>
                    ))}
                  </div>
                </div>
              )}

              {msgs.map((m, i) => (
                <div key={i} className={`aia-turn ${m.role}${m.error ? ' err' : ''}`}>
                  {m.role === 'assistant' && <span aria-hidden className="aia-logo sm">✦</span>}
                  <div className="aia-turn-body">
                    <div className="aia-text">{m.text}</div>
                    {m.proposal && (
                      <div className="aia-card">
                        <div className="aia-card-h">{isNew ? 'Page draft' : 'Proposed changes'}</div>
                        {m.proposal.page && (
                          <dl className="aia-kv">
                            <div><dt>Title</dt><dd>{m.proposal.page.title}</dd></div>
                            <div><dt>URL</dt><dd><code>/{m.proposal.page.slug}/</code></dd></div>
                          </dl>
                        )}
                        {m.proposal.action !== 'none' && m.proposal.sections.length > 0 && (
                          <>
                            <div className="aia-sub">{m.proposal.action === 'replace' ? 'Replace AI sections with' : 'Add'} {m.proposal.sections.length} section{m.proposal.sections.length === 1 ? '' : 's'}</div>
                            <ol className="aia-sections">
                              {m.proposal.sections.map((s, k) => {
                                const links = sectionLinks(s)
                                return (
                                  <li key={k}>
                                    <span className="aia-tag">{LABEL[s.blockType] || s.blockType}</span>
                                    <span>{sectionTitle(s)}</span>
                                    {links.length > 0 && <div className="aia-links">{links.map((l) => <code key={l}>{l}</code>)}</div>}
                                  </li>
                                )
                              })}
                            </ol>
                          </>
                        )}
                        {m.proposal.seo && (
                          <>
                            <div className="aia-sub">SEO</div>
                            <dl className="aia-kv">
                              {m.proposal.seo.title && <div><dt>Title</dt><dd>{m.proposal.seo.title} <em>{m.proposal.seo.title.length}</em></dd></div>}
                              {m.proposal.seo.description && <div><dt>Description</dt><dd>{m.proposal.seo.description} <em>{m.proposal.seo.description.length}</em></dd></div>}
                              {m.proposal.seo.focusKeyword && <div><dt>Keyword</dt><dd>{m.proposal.seo.focusKeyword}</dd></div>}
                            </dl>
                          </>
                        )}
                        {m.proposal.warnings.length > 0 && (
                          <details className="aia-warn"><summary>{m.proposal.warnings.length} adjustment{m.proposal.warnings.length === 1 ? '' : 's'} made for safety</summary><ul>{m.proposal.warnings.map((w, k) => <li key={k}>{w}</li>)}</ul></details>
                        )}
                        {m.applied ? (
                          <div className="aia-done">{isNew ? 'Page created as a draft. Opening it…' : 'Applied to the draft. Reloading…'}</div>
                        ) : (
                          <div className="aia-actions">
                            {(m.proposal.sections.length > 0 || m.proposal.seo || m.proposal.page) && <button type="button" className="aia-primary" disabled={applying} onClick={() => apply(i, 'all')}>{applying ? (isNew ? 'Creating…' : 'Applying…') : isNew ? 'Create page' : 'Apply to draft'}</button>}
                            {!isNew && m.proposal.seo && m.proposal.sections.length > 0 && <button type="button" disabled={applying} onClick={() => apply(i, 'seo')}>Apply SEO only</button>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="aia-turn assistant">
                  <span aria-hidden className="aia-logo sm">✦</span>
                  <div className="aia-turn-body"><span className="aia-dots" aria-label="Thinking"><i /><i /><i /></span></div>
                </div>
              )}
              <div ref={end} />
            </div>
          </div>

          {/* not a <form>: this panel lives inside Payload's document form, and forms can't nest */}
          <div className="aia-composer-wrap">
            <div className={`aia-composer${!ready ? ' off' : ''}`}>
              <textarea
                id="aia-input"
                ref={ta}
                value={input}
                placeholder={ready ? (isNew ? 'Describe the page you want to build…' : 'Ask for a change to this page…') : 'Set up the AI builder to start chatting'}
                rows={1}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
                disabled={busy || !ready}
              />
              <button type="button" className="aia-send" disabled={busy || !ready || !input.trim()} onClick={() => send(input)} aria-label="Send">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
            <p className="aia-foot">AI can make mistakes. Review the draft before you publish.</p>
          </div>
        </aside>
      )}
    </>
  )
}
