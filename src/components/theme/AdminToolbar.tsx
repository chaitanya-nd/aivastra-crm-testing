'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { STROKE } from '@/components/admin/nav-icons'
import { STAFF_MARKER } from '@/lib/staffMarker'
import './admin-toolbar.css'

type Link = { href: string; label: string }
type Data = { user: { id: number; name: string; role: string }; edit: Link | null; add: Link[]; comments: number | null; seo: boolean }

const Icon = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={STROKE[n]} /></svg>

const ADD_ICONS: Record<string, string> = { Post: 'post', Page: 'page', Guide: 'article', 'Case study': 'star', Update: 'update', Media: 'media' }

/** Studio bar for logged-in staff. Rendered in the browser only, so public HTML never contains it. */
export function AdminToolbar() {
  const path = usePathname()
  const [data, setData] = useState<Data | null>(null)

  useEffect(() => {
    // Not inside the CMS live-preview iframe
    if (window.self !== window.top) return
    try { if (!localStorage.getItem(STAFF_MARKER)) return } catch { return }
    const ctl = new AbortController()
    fetch(`/api/av/toolbar?path=${encodeURIComponent(window.location.pathname)}`, { credentials: 'same-origin', cache: 'no-store', signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) return setData(null)
        const j = await r.json()
        if (!j.user) localStorage.removeItem(STAFF_MARKER)
        setData(j.user ? j : null)
      })
      .catch(() => {})
    return () => ctl.abort()
  }, [path])

  const shown = Boolean(data)
  useEffect(() => {
    if (!shown) return
    document.documentElement.classList.add('has-av-toolbar')
    return () => document.documentElement.classList.remove('has-av-toolbar')
  }, [shown])

  if (!data) return null

  const logout = async () => {
    await fetch('/api/users/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {})
    window.location.reload()
  }

  const initials = data.user.name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'A'

  return (
    <nav id="av-toolbar" aria-label="Admin toolbar">
      <div className="avtb-side">
        <div className="avtb-item">
          <a href="/admin" className="avtb-brand">
            <img src="/brand/favicon.svg?v=2" alt="" width={20} height={20} />
            <span className="avtb-text">Studio</span>
            <Icon n="chevron" />
          </a>
          <div className="avtb-menu">
            <a href="/admin"><Icon n="dashboard" />Dashboard</a>
            <a href="/admin/collections/posts"><Icon n="post" />Posts</a>
            <a href="/admin/collections/pages"><Icon n="page" />Pages</a>
            <a href="/admin/collections/media"><Icon n="media" />Media</a>
          </div>
        </div>
        {data.edit && (
          <div className="avtb-item">
            <a href={data.edit.href} className="avtb-edit" title={data.edit.label}><Icon n="edit" /><span className="avtb-text">{data.edit.label}</span></a>
          </div>
        )}
        {data.add.length > 0 && (
          <div className="avtb-item">
            <button type="button" aria-label="Create"><Icon n="plus" /><span className="avtb-text">Create</span></button>
            <div className="avtb-menu">{data.add.map((l) => <a key={l.href} href={l.href}><Icon n={ADD_ICONS[l.label] || 'plus'} />{l.label}</a>)}</div>
          </div>
        )}
      </div>
      <div className="avtb-side">
        {data.comments !== null && (
          <div className="avtb-item">
            <a href="/admin/collections/comments" className="avtb-round" title={`${data.comments} comments pending`} aria-label={`${data.comments} comments pending`}>
              <Icon n="comment" />{data.comments > 0 && <b>{data.comments}</b>}
            </a>
          </div>
        )}
        {data.seo && <div className="avtb-item"><a href="/admin/seo-audit" className="avtb-round" title="SEO audit" aria-label="SEO audit"><Icon n="seo" /></a></div>}
        <div className="avtb-item">
          <button type="button" className="avtb-user" aria-label={`Account: ${data.user.name}`}><i>{initials}</i></button>
          <div className="avtb-menu avtb-right">
            <p><strong>{data.user.name}</strong><small>{data.user.role}</small></p>
            <a href={`/admin/collections/users/${data.user.id}`}><Icon n="users" />Edit profile</a>
            <button type="button" onClick={logout}><Icon n="redirect" />Log out</button>
          </div>
        </div>
      </div>
    </nav>
  )
}
