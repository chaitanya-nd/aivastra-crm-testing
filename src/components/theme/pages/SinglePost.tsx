import { bodyOf, hasBody } from '@/lib/body'
import { RichText } from '@/components/RichText'
import { CustomSchema } from '@/components/CustomSchema'
import { JsonLd } from '@/components/JsonLd'
import { LivePreview } from '@/components/LivePreview'
import { Comments } from '@/components/Comments'
import { cookies } from 'next/headers'
import { adjacentPosts, getSettings, isDraft, getPluginSettings, readMorePosts } from '@/lib/data'
import { tokenMatches, unlockCookie } from '@/lib/postPassword'
import { BodyClass } from '../BodyClass'
import { type Heading, extractHeadings } from '@/lib/richtext'
import { withDefaultSchema, articleSchema, breadcrumbSchema, faqSchema } from '@/lib/schema'
import { formatDate } from '@/lib/dates'
import { getPath, SITE_URL } from '@/lib/urls'
import { CtaBand } from '@/ui/shell'
import { ArtCards, ArtCover, ArtHero } from './Article'
import { Accordion, FormBlock, hasFaqLd, excerptOf, strip, THEME_URL, texturize } from '../util'
import { safeImg } from '@/lib/imageUrl'

let dateSettings: any = null
const fmt = (d?: string) => formatDate(d, dateSettings)

const SHARE_ICONS = {
  copy: <path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />,
  twitter: <path fill="#1D9BF0" d="M23.95 4.57a10 10 0 0 1-2.82.77 4.96 4.96 0 0 0 2.16-2.72c-.95.56-2 .96-3.12 1.18a4.92 4.92 0 0 0-8.39 4.48A13.93 13.93 0 0 1 1.64 3.16a4.92 4.92 0 0 0 1.52 6.57 4.9 4.9 0 0 1-2.23-.61v.06a4.92 4.92 0 0 0 3.95 4.83 4.96 4.96 0 0 1-2.21.08 4.94 4.94 0 0 0 4.6 3.42A9.87 9.87 0 0 1 0 19.54 13.94 13.94 0 0 0 7.55 21.75c9.05 0 14-7.5 14-13.98 0-.21 0-.42-.02-.63a9.94 9.94 0 0 0 2.46-2.55z" />,
  facebook: <path fill="#1877F2" d="M24 12.07C24 5.45 18.63.07 12 .07S0 5.45 0 12.07c0 5.99 4.39 10.95 10.13 11.85v-8.38H7.08v-3.47h3.05V9.43c0-3 1.79-4.67 4.53-4.67 1.31 0 2.69.23 2.69.23v2.96h-1.51c-1.49 0-1.96.93-1.96 1.87v2.25h3.33l-.53 3.47h-2.8v8.38C19.61 23.02 24 18.06 24 12.07z" />,
  linkedin: <path fill="#0A66C2" d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.42v1.56h.04c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />,
}

const shareIcon = (name: keyof typeof SHARE_ICONS) => <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">{SHARE_ICONS[name]}</svg>

function Share({ url, title }: { url: string; title: string }) {
  const u = encodeURIComponent(url)
  const t = encodeURIComponent(title)
  return (
    <div className="share-buttons">
      <a className="copy-btn" data-link={url} href="">{shareIcon('copy')}Copy</a>
      <a className="twitter" target="_blank" rel="noopener" href={`https://twitter.com/intent/tweet?url=${u}&text=${t}`}>{shareIcon('twitter')}Twitter</a>
      <a className="facebook" target="_blank" rel="noopener" href={`https://www.facebook.com/sharer/sharer.php?u=${u}`}>{shareIcon('facebook')}Facebook</a>
      <a className="linkedin" target="_blank" rel="noopener" href={`https://www.linkedin.com/sharing/share-offsite/?url=${u}`}>{shareIcon('linkedin')}LinkedIn</a>
    </div>
  )
}

/** LuckyWP-compatible markup so the theme's .lwptoc styles apply. */
export async function LwpToc({ headings }: { headings: Heading[] }) {
  const ps: any = await getPluginSettings()
  if (ps?.tocEnabled === false) return null
  const depth = Number(ps?.tocDepth || 4)
  const hs = headings.filter((h) => h.level <= depth)
  if (hs.length < (ps?.tocMinHeadings ?? 2)) return null
  const numbered = ps?.tocNumbered !== false
  return (
    <div className="lwptoc lwptoc-autoWidth lwptoc-baseItems lwptoc-light lwptoc-notInherit" data-smooth-scroll="1">
      <div className="lwptoc_i">
        <div className="lwptoc_header">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" style={{ opacity: 0.85 }}>
            <line x1="3" y1="6" x2="21" y2="6"/>
            <line x1="3" y1="12" x2="16" y2="12"/>
            <line x1="3" y1="18" x2="19" y2="18"/>
          </svg>
          <b className="lwptoc_title">{ps?.tocTitle || 'Table of Contents'}</b>
        </div>
        <div className="lwptoc_items lwptoc_items-visible">
          <div className="lwptoc_itemWrap">
            {hs.map((h, i) => (
              <div className={`lwptoc_item lwptoc_level_${h.level}`} key={h.id} style={h.level > 2 ? { paddingLeft: (h.level - 2) * 12 } : undefined}>
                <a href={`#${h.id}`}>
                  {numbered && <span className="lwptoc_item_number">{i + 1}.</span>}
                  <span className="lwptoc_item_label">{h.text}</span>
                </a>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** single.php */
const BACK: Record<string, [string, string]> = { posts: ['Blog', '/blog'], updates: ['Product Updates', '/documentations/product-updates'], reviews: ['Reviews', '/review'] }

/** single.php — blog posts, and (like WordPress falling back to single.php) product updates and reviews. */
/** <!--nextpage--> (wp_link_pages): the body split into numbered pages /slug/, /slug/2/, … */
export const bodyParts = (doc: any): string[] | null => {
  const h = typeof doc?.contentHtml === 'string' ? doc.contentHtml : ''
  if (!h.includes('<!--nextpage-->')) return null
  return h.split(/<!--nextpage-->/).map((x: string) => x.replace(/^\s*<\/p>|<p>\s*$/g, '').trim()).filter(Boolean)
}

export async function SinglePost({ doc, gc, collection = 'posts', part = 1 }: { doc: any; gc: any; collection?: string; part?: number }) {
  const [settings, draft, ps] = await Promise.all([getSettings(), isDraft(), getPluginSettings()])
  dateSettings = settings
  const [readMore, adjacent] = await Promise.all([readMorePosts(doc, (ps as any)?.relatedMode), collection === 'posts' && (ps as any)?.showPrevNext ? adjacentPosts(doc) : Promise.resolve(null)])
  // WordPress password-protected post: content stays hidden until the visitor enters the password.
  const jar = collection === 'posts' && doc.visibility === 'password' && !draft ? await cookies() : null
  const locked = Boolean(jar) && !tokenMatches(jar!.get(unlockCookie(doc.id))?.value, doc.id, doc.postPassword || '')
  const wrongPassword = locked && jar!.get('avpp_err')?.value === String(doc.id)
  const path = getPath(collection, doc)
  const [backLabel, backHref] = BACK[collection] ?? BACK.posts
  const url = `${SITE_URL}${path}/`
  const cat = (doc.primaryCategory && typeof doc.primaryCategory === 'object' && doc.primaryCategory) || (doc.categories ?? []).find((c: any) => typeof c === 'object') || (doc.category && typeof doc.category === 'object' ? doc.category : null)
  const author = doc.author && typeof doc.author === 'object' ? doc.author : null
  const tags = (doc.tags ?? []).filter((t: any) => typeof t === 'object')
  const parts = bodyParts(doc)
  const headings = doc.showToc === false ? [] : extractHeadings(parts ? parts[Math.min(part, parts.length) - 1] : bodyOf(doc))
  const faq = (doc.faq ?? []) as { question: string; answer: string }[]

  // Estimated reading time
  const bodyText = typeof doc.body === 'string' ? doc.body : JSON.stringify(bodyOf(doc))
  const wordCount = (bodyText.match(/\b\w+\b/g) || []).length
  const readTime = Math.max(2, Math.ceil(wordCount / 220))

  return (
    <>
      {collection === 'posts' && <BodyClass classes={`format-${doc.format || 'standard'}${doc.sticky ? ' sticky' : ''}${doc.visibility === 'password' ? ' post-password-required' : ''}`} />}
      {draft && <LivePreview />}
      <JsonLd data={articleSchema(withDefaultSchema(doc, collection, settings), path, settings, collection === 'posts' ? 'BlogPosting' : 'Article')} />
      <JsonLd data={breadcrumbSchema([{ name: 'Home', path: '/' }, { name: backLabel, path: backHref }, ...(cat && collection === 'posts' ? [{ name: cat.name, path: getPath('categories', cat) }] : []), { name: doc.title, path }])} />
      {faq.length > 0 && !locked && !hasFaqLd(doc) && <JsonLd data={faqSchema(faq)} />}
      <CustomSchema html={doc.meta?.customSchema} />

      <div className="av-art av-art-post">
        <ArtHero
          crumbs={<div className="av-art-back"><a href={`${backHref}/`}>← Back to {backLabel}</a></div>}
          pill={cat?.name}
          title={texturize(`${doc.visibility === 'password' ? 'Protected: ' : doc.visibility === 'private' ? 'Private: ' : ''}${doc.title}`)}
          meta={
            <>
              <span className="av-art-meta-item">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                {fmt(doc.publishedAt || doc.releaseDate)}
              </span>
              <span className="av-art-meta-item">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {readTime} min read
              </span>
              {(doc.modifiedAt || doc.updatedAt) && (
                <span className="av-art-meta-item">
                  Updated {fmt(doc.modifiedAt || doc.updatedAt)}
                </span>
              )}
            </>
          }
          aside={<div className="av-art-share"><Share url={url} title={doc.title} /></div>}
        />
        <ArtCover src={safeImg(doc.featuredImageUrl) || `${THEME_URL}/images/newdefault-img.jpg`} alt={doc.featuredImageAlt || doc.title} />
        <main id="page-content" className="av-art-main">
          <div className={`av-art-wrap av-art-grid ${headings.length > 0 ? 'av-art-grid-2' : 'av-art-grid-1'}`}>
            {headings.length > 0 && (
              <aside className="av-art-side">
                <LwpToc headings={headings} />
                <div className="av-art-author">
                  <div className="av-art-author-top">
                    <img src="/brand/aivastra-icon-black.png" alt={author?.name || 'AI Vastra'} />
                    <div>
                      <strong>{author?.name || 'AI Vastra Team'}</strong>
                      <span>{author?.role || 'Product & Research'}</span>
                    </div>
                  </div>
                  <p>{author?.bio || 'Retail insights on AI fashion catalogues, virtual try-on technology, and automated visual merchandising.'}</p>
                </div>
                <div className="av-art-side-share">
                  <span className="av-art-side-share-title">Share Article</span>
                  <Share url={url} title={doc.title} />
                </div>
              </aside>
            )}
            <article id={`post-${doc.id}`} className="av-art-article">
              <div className="av-prose entry-content-body">
                {locked ? (
                  <form className="post-password-form" action="/api/av/unlock" method="post">
                    <p>This content is password protected. To view it please enter your password below:</p>
                    {wrongPassword && <p className="post-password-error" role="alert">The password you entered is incorrect.</p>}
                    <input type="hidden" name="id" value={String(doc.id)} />
                    <p><label>Password: <input name="post_password" type="password" required /></label> <input type="submit" value="Enter" /></p>
                  </form>
                ) : (
                  <>
                    {parts ? <RichText data={parts[Math.min(part, parts.length) - 1]} className="" autoLink={path} /> : hasBody(doc) && <RichText data={bodyOf(doc)} className="" autoLink={path} />}
                    {parts && (
                      <nav className="page-links" aria-label="Pages">
                        <span>Pages:</span>
                        {parts.map((_, i) => (i + 1 === part ? <span key={i} className="post-page-numbers current" aria-current="page">{i + 1}</span> : <a key={i} className="post-page-numbers" href={`${path.replace(/\/$/, '')}/${i > 0 ? `${i + 1}/` : ''}`}>{i + 1}</a>))}
                      </nav>
                    )}
                    {doc.body && !doc.content && <p>{doc.body}</p>}
                  </>
                )}
              </div>
              <div className="av-art-foot">
                {tags.length > 0 && (
                  <div className="av-art-foot-sec">
                    <h5>Tags</h5>
                    <div className="av-art-tags">{tags.map((t: any) => <a key={t.id} href={`/tag/${t.slug}/`}>#{t.name}</a>)}</div>
                  </div>
                )}
                <div className="av-art-foot-sec">
                  <h5>Share this article</h5>
                  <div className="av-art-share"><Share url={url} title={doc.title} /></div>
                </div>
              </div>
              {adjacent && (adjacent.prev || adjacent.next) && (
                <nav className="post-navigation av-art-adjacent" aria-label="Posts">
                  {adjacent.prev ? <a rel="prev" href={`/${adjacent.prev.slug}/`}><small>Previous</small>{adjacent.prev.title}</a> : <span />}
                  {adjacent.next ? <a rel="next" href={`/${adjacent.next.slug}/`}><small>Next</small>{adjacent.next.title}</a> : <span />}
                </nav>
              )}
              {collection === 'posts' && !locked && <Comments doc={doc} collection={collection} />}
              {!locked && faq.length > 0 && (
                <Accordion a={{ accordion_list: faq.map((q) => ({ accordion_question: q.question, accordion_answer: q.answer })), category_accordion_title: doc.faqTitle || 'Frequently Asked Questions' }} microdata={false} />
              )}
            </article>
          </div>
        </main>
        <ArtCards title="Read More" items={(readMore as any[]).map((p: any) => ({ id: p.id, href: `/${p.slug}/`, img: safeImg(p.featuredImageUrl) || `${THEME_URL}/images/newdefault-img.jpg`, title: p.title, text: excerptOf(p, 18) }))} linkLabel="Read article" action={{ label: 'View More Blogs', href: '/blog/' }} />
      </div>
      <CtaBand title={gc.footer_top_left_title} content={strip(gc.footer_top_left_content)} formTitle={gc.footer_top_right_title} form={gc.contactForm} />
    </>
  )
}
