import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { userCan } from '@/access/caps'
import { aiConfig, costUsd } from '@/lib/ai/config'
import { AiError, generate, parseJsonObject, type ChatTurn } from '@/lib/ai/provider'
import { normalizeSections } from '@/lib/ai/blocks'
import { autoLinkList, mediaFor, pageSummary, sitePages } from '@/lib/ai/context'
import { contextMessage, systemPrompt } from '@/lib/ai/prompts'
import { getPath, SITE_URL } from '@/lib/urls'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** Collections the assistant can work on (each has the `aiSections` field). */
const SUPPORTED = new Set(['pages'])

async function gate(req: Request) {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: req.headers })
  const cfg = aiConfig()
  if (!user) return { payload, user: null, cfg, off: 'Not logged in.', status: 401 }
  const settings: any = await payload.findGlobal({ slug: 'ai-settings' as any, depth: 0, overrideAccess: true }).catch(() => ({}))
  let off: string | null = null
  if (!cfg.enabled) off = 'The AI assistant is switched off on this server (AI_ENABLED).'
  else if (settings?.enabled === false) off = 'The AI assistant is switched off in Settings → AI assistant.'
  else if (!(await userCan(payload, user, 'use_ai'))) off = 'Your role is not allowed to use the AI assistant.'
  else if (!cfg.hasKey) off = `No API key is set for ${cfg.provider} on this server.`
  return { payload, user, cfg, settings, off, status: off ? 403 : 200 }
}

/** Status for the editor UI: should the assistant show, and with which model. */
export async function GET(req: Request) {
  const g = await gate(req)
  if (!g.user) return new NextResponse(null, { status: 401 })
  return NextResponse.json({ available: !g.off, reason: g.off, provider: g.cfg.provider, model: g.cfg.model })
}

export async function POST(req: Request) {
  const g = await gate(req)
  if (g.off || !g.user) return NextResponse.json({ error: g.off }, { status: g.status })
  const { payload, user, cfg, settings } = g
  const body: any = await req.json().catch(() => ({}))

  // The editor applied a proposal to the draft — record it.
  if (body.action === 'applied') {
    const s: any = await payload.findByID({ collection: 'ai-sessions' as any, id: String(body.sessionId), depth: 0, overrideAccess: true }).catch(() => null)
    if (!s || String(typeof s.user === 'object' ? s.user?.id : s.user) !== String(user.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await payload.update({ collection: 'ai-sessions' as any, id: s.id, data: { applied: true }, overrideAccess: true })
    return NextResponse.json({ ok: true })
  }

  const collection = String(body.collection || '')
  if (!SUPPORTED.has(collection)) return NextResponse.json({ error: 'The assistant works on pages only for now.' }, { status: 400 })
  const turns: ChatTurn[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-12)
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 8000) }))
  const prompt = turns.at(-1)
  if (!prompt || prompt.role !== 'user') return NextResponse.json({ error: 'Type a request first.' }, { status: 400 })

  // Rate limit + monthly budget, from the audit log itself.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString()
  const recent = await payload.count({ collection: 'ai-sessions' as any, overrideAccess: true, where: { and: [{ user: { equals: user.id } }, { createdAt: { greater_than: hourAgo } }] } })
  if (recent.totalDocs >= cfg.ratePerHour) return NextResponse.json({ error: `Limit reached: ${cfg.ratePerHour} requests per hour. Try again later.` }, { status: 429 })
  if (cfg.monthlyBudgetUsd > 0) {
    const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0)
    const month = await payload.find({ collection: 'ai-sessions' as any, overrideAccess: true, pagination: false, depth: 0, select: { costUsd: true } as any, where: { createdAt: { greater_than_equal: start.toISOString() } } })
    const spent = (month.docs as any[]).reduce((n, d) => n + (Number(d.costUsd) || 0), 0)
    if (spent >= cfg.monthlyBudgetUsd) return NextResponse.json({ error: 'This month’s AI budget is used up. An admin can raise AI_MONTHLY_BUDGET_USD.' }, { status: 429 })
  }

  // The page, read with the editor's own permissions (no access = no assistant). No id = a new page being set up.
  const isNew = !body.id
  if (isNew && !(await userCan(payload, user, 'edit_posts'))) return NextResponse.json({ error: 'Your role cannot create pages.' }, { status: 403 })
  const doc: any = isNew
    ? { id: 'new', title: String(body.title || '').slice(0, 200), template: 'default', _status: 'draft', aiSections: [] }
    : await payload.findByID({ collection: collection as any, id: String(body.id), depth: 0, draft: true, overrideAccess: false, user }).catch(() => null)
  if (!doc) return NextResponse.json({ error: 'Page not found, or you cannot edit it.' }, { status: 404 })

  const started = Date.now()
  const path = isNew ? '' : getPath(collection, doc)
  // Set-up mode: a new page, or a never-published one the editor is building from scratch.
  const summary = pageSummary(doc, path)
  const setup = isNew || (body.setup === true && doc._status !== 'published' && !summary.aiSections.length && !summary.templateContent)
  const [pages, media, autoLinks, site]: any[] = await Promise.all([
    sitePages(payload),
    mediaFor(payload, prompt.content),
    autoLinkList(payload),
    payload.findGlobal({ slug: 'site-settings' as any, depth: 0, overrideAccess: true }).catch(() => ({})),
  ])
  const system = systemPrompt({ voice: settings?.brandVoice, rules: settings?.rules, siteName: site?.siteName })
  const ctxTurn: ChatTurn = { role: 'user', content: contextMessage({ page: { ...summary, isNew: setup }, pages, media, autoLinks }) }
  const ack: ChatTurn = { role: 'assistant', content: '{"reply":"Got the page and site context. What would you like to build?","action":"none","sections":[],"seo":null}' }

  const log = (data: Record<string, unknown>) =>
    payload.create({
      collection: 'ai-sessions' as any,
      overrideAccess: true,
      data: { user: user.id, userEmail: (user as any).email, collectionSlug: collection, docId: String(doc.id), prompt: prompt.content.slice(0, 4000), provider: cfg.provider, model: cfg.model, ms: Date.now() - started, ...data },
    })

  try {
    const gen = await generate(system, [ctxTurn, ack, ...turns])
    const out = parseJsonObject(gen.text)
    const warnings: string[] = []
    const pathSet = new Set(pages.map((p: any) => p.path))
    const ctx = { mediaIds: new Set<string>(media.map((m: any) => m.id)), links: { has: (p: string) => pathSet.has(p) && p !== path, site: SITE_URL }, warnings }
    const action = ['append', 'replace'].includes(out.action) ? out.action : 'none'
    const sections = action === 'none' ? [] : normalizeSections(out.sections, ctx)
    let seo: any = null
    if (out.seo && typeof out.seo === 'object') {
      seo = {
        title: String(out.seo.title || '').trim().slice(0, 70) || undefined,
        description: String(out.seo.description || '').trim().slice(0, 170) || undefined,
        focusKeyword: String(out.seo.focusKeyword || '').trim().slice(0, 80) || undefined,
      }
      if (!seo.title && !seo.description && !seo.focusKeyword) seo = null
    }
    // New page: the title and URL slug the assistant suggests (slug must be new).
    let page: { title: string; slug: string } | null = null
    if (setup && out.page && typeof out.page === 'object') {
      const title = String(out.page.title || doc.title || '').replace(/<[^>]*>/g, '').trim().slice(0, 120)
      const slug = String(out.page.slug || title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
      if (title && slug) {
        if (pathSet.has(`/${slug}/`) && `/${slug}/` !== path) warnings.push(`The URL /${slug}/ is already used; change the slug after creating the page.`)
        page = { title, slug }
      }
    }
    const reply = String(out.reply || '').slice(0, 1500) || (sections.length ? 'Here is a proposal.' : 'Done.')
    const finalAction = action !== 'none' && !sections.length && action === 'append' ? 'none' : action
    const session: any = await log({
      reply,
      proposal: { action: finalAction, sections, seo, page },
      warnings,
      inputTokens: gen.inputTokens,
      outputTokens: gen.outputTokens,
      costUsd: Number(costUsd(gen.model, gen.inputTokens, gen.outputTokens).toFixed(6)),
      model: gen.model,
    })
    // What the model said, re-sent as history on the next turn (keeps multi-turn edits coherent).
    const history = JSON.stringify({ reply, action: finalAction, sections, seo, page })
    return NextResponse.json({ sessionId: session.id, reply, action: finalAction, sections, seo, page, warnings, history })
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError('Something went wrong while generating.', 500)
    await log({ error: err.message }).catch(() => null)
    if (!(e instanceof AiError)) console.error('[ai/chat]', e)
    return NextResponse.json({ error: err.message }, { status: err.status })
  }
}
