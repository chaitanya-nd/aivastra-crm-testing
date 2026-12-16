import { NextResponse } from 'next/server'
import { capsOf, isStaff } from '@/access'
import { ROLE_LABELS, type Role } from '@/access/caps'
import { ownerField } from '@/access/content'
import { findOne, findTerm, getClient, resolvePath } from '@/lib/data'

export const dynamic = 'force-dynamic'

/** URL base → collection, for the content types and archives that have their own routes. */
const ENTRIES: Record<string, string> = { guide: 'guides', case: 'cases', updates: 'updates', review: 'reviews' }
const TERMS: Record<string, [collection: string, kind?: string]> = {
  category: ['categories'],
  tag: ['tags'],
  'guide-category': ['section-categories', 'guide'],
  'case-category': ['section-categories', 'case'],
  'update-category': ['section-categories', 'update'],
}
const LABELS: Record<string, string> = { pages: 'Page', posts: 'Post', guides: 'Guide', cases: 'Case study', updates: 'Update', reviews: 'Review', categories: 'Category', tags: 'Tag', 'section-categories': 'Category' }

type Hit = { collection: string; doc: any } | null

/** Which CMS document is shown at this public path? */
async function docAt(path: string): Promise<Hit> {
  const all = path.split('/').filter(Boolean)
  const paged = all.length >= 2 && all[all.length - 2] === 'page' && /^\d+$/.test(all[all.length - 1])
  const segments = paged ? all.slice(0, -2) : all
  const [base, slug] = segments
  if (base && ENTRIES[base]) {
    if (!slug) return null
    const doc = await findOne(ENTRIES[base] as any, { slug: { equals: slug } }, { depth: 0 })
    return doc ? { collection: ENTRIES[base], doc } : null
  }
  if (base && TERMS[base]) {
    const [collection, kind] = TERMS[base]
    const doc = slug ? await findTerm(collection as any, slug, kind) : null
    return doc ? { collection, doc } : null
  }
  const hit = await resolvePath(segments)
  if (hit) return hit.collection === 'blog' ? null : hit
  // /my-post/2/ → page 2 of a split post
  return segments.length === 2 && /^\d+$/.test(segments[1]) ? resolvePath([segments[0]]) : null
}

/** Data for the front-end admin toolbar. Read-only; returns { user: null } to anyone who is not staff. */
export async function GET(req: Request) {
  const headers = { 'cache-control': 'private, no-store' }
  const payload = await getClient()
  const { user } = await payload.auth({ headers: req.headers })
  if (!user || !isStaff(user)) return NextResponse.json({ user: null }, { headers })

  const caps = await capsOf(payload, user)
  let edit: { href: string; label: string } | null = null
  const hit = await docAt(new URL(req.url).searchParams.get('path') || '/')
  if (hit) {
    const isTerm = ['categories', 'tags', 'section-categories'].includes(hit.collection)
    const owner = hit.doc[ownerField(hit.collection)]
    const own = String(owner?.id ?? owner) === String(user.id)
    const allowed = isTerm ? caps.has('manage_categories') : caps.has('edit_others_posts') || (own && caps.has('edit_posts'))
    if (allowed) edit = { href: `/admin/collections/${hit.collection}/${hit.doc.id}`, label: `Edit ${LABELS[hit.collection] || 'entry'}` }
  }

  const add: { href: string; label: string }[] = []
  if (caps.has('edit_posts')) for (const c of ['posts', 'pages', 'guides', 'cases', 'updates']) add.push({ href: `/admin/collections/${c}/create`, label: LABELS[c] })
  if (caps.has('upload_files')) add.push({ href: '/admin/collections/media/create', label: 'Media' })

  const comments = caps.has('moderate_comments')
    ? (await payload.count({ collection: 'comments' as any, where: { status: { equals: 'pending' } }, overrideAccess: true })).totalDocs
    : null

  return NextResponse.json(
    { user: { id: user.id, name: (user as any).name || user.email, role: ROLE_LABELS[(user as any).role as Role] || '' }, edit, add, comments, seo: caps.has('manage_seo_tools') },
    { headers },
  )
}
