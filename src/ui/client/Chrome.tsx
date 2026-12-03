'use client'

import { useEffect, useState } from 'react'
import { FormRenderer } from '@/components/FormRenderer'

export type NavItem = { label: string; href: string; newTab?: boolean; children?: { label: string; href: string }[] }

/** Floating pill header with dropdowns + full-screen mobile menu. */
export function HeaderBar({ logo, items, signText, signHref, catalogueText }: { logo: string; items: NavItem[]; signText?: string; signHref?: string; catalogueText?: string }) {
  const [open, setOpen] = useState(false)
  if (!items.some((i) => /contact/i.test(i.label) || i.href.replace(/\/$/, '') === '/contact')) items = [...items, { label: 'Contact Us', href: '/contact/' }]
  const [solid, setSolid] = useState(false)
  const [hide, setHide] = useState(false)
  useEffect(() => {
    let last = 0
    const on = () => {
      const y = window.scrollY
      setSolid(y > 24)
      setHide(y > last && y > 400)
      last = y
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('av-lock', open)
    ;(window as any).__lenis?.[open ? 'stop' : 'start']?.()
  }, [open])
  return (
    <>
      <header className={`av-hdr${solid ? ' is-solid' : ''}${hide && !open ? ' is-hide' : ''}`}>
        <div className="av-hdr-pill">
          <a href="/" rel="home" className="av-logo"><img src={logo} alt="Ai Vastra" width={174} height={34} /></a>
          <nav className="av-nav" aria-label="Primary">
            {items.map((it) => (
              <div className={`av-nav-i${it.children?.length ? ' has-sub' : ''}`} key={it.label + it.href}>
                <a href={it.href} {...(it.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{it.label}</a>
                {it.children?.length ? (
                  <div className="av-sub">
                    {it.children.map((c) => <a href={c.href} key={c.href + c.label}>{c.label}</a>)}
                  </div>
                ) : null}
              </div>
            ))}
          </nav>
          <div className="av-hdr-cta">
            {catalogueText && <a data-demo className="av-link">{catalogueText}</a>}
            <a href="https://apps.shopify.com/aivastra" target="_blank" rel="noopener noreferrer" className="av-store" aria-label="Shopify App"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#95BF47" d="M15.3 3.2c-.1 0-.3-.1-.4-.1-.1-.3-.3-.6-.5-.8-.6-.6-1.3-.8-2.1-.7-.1-.1-.2-.2-.3-.3-.6-.5-1.3-.4-1.9.1-.6.4-1 1.2-1.3 2.1l-1.6.5c-.5.1-.5.2-.6.6L5.3 18.6 15.9 21l5.7-1.4S15.4 3.3 15.3 3.2zm-2.4 1.3-1.1.3c.2-.8.6-1.6 1-1.9.2.4.2 1 .1 1.6zm-1.7-2.2c.2 0 .3.1.4.2-.5.2-1 .9-1.2 2.1l-.9.3c.3-1 .9-2.6 1.7-2.6z"/><path fill="#5E8E3E" d="m15.3 3.2-.4-.1-.8 17.9 7.4-1.8S15.4 3.3 15.3 3.2z"/><path fill="#fff" d="m12.4 8.6-.7 2.3s-.7-.4-1.6-.3c-1.3.1-1.3.9-1.3 1.1.1 1.2 3.200 1.400 3.400 4.1.2 2.200-1.1 3.600-2.900 3.700-2.200.1-3.400-1.200-3.400-1.200l.5-2s1.200.9 2.200.8c.6 0 .9-.6.8-1-.2-1.600-2.700-1.500-2.900-4.1-.1-2.200 1.300-4.400 4.400-4.600.6 0 1.500.2 1.500.2z"/></svg></a>
            <a href="https://play.google.com/store/apps/details?id=aivastra.nice.interactive" target="_blank" rel="noopener noreferrer" className="av-store" aria-label="Get it on Google Play"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#00D7FE" d="M3.600 2.300c-.2.200-.3.600-.3 1v17.400c0 .4.1.8.300 1l.1.1 9.700-9.700v-.2z"/><path fill="#FFCE00" d="m16.600 15.200-3.200-3.200v-.2l3.200-3.200.1.1 3.800 2.200c1.1.6 1.1 1.600 0 2.200l-3.800 2.1z"/><path fill="#F63448" d="m16.700 15.1-3.300-3.300-9.800 9.800c.4.400 1 .4 1.600.1l11.500-6.600"/><path fill="#00F076" d="M16.700 8.500 5.200 2c-.6-.3-1.200-.3-1.600.1l9.800 9.700z"/></svg></a>
            {signText && <a href={signHref || '#'} target="_blank" rel="noopener" className="av-btn av-btn-sm" data-magnetic>{signText}</a>}
          </div>
          <button className="av-burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><i /><i /></button>
        </div>
      </header>
      <div className={`av-mnav${open ? ' is-open' : ''}`} aria-hidden={!open}>
        <nav>
          {items.map((it, i) => (
            <div key={it.label + it.href} style={{ ['--i' as any]: i }}>
              <a href={it.href} onClick={() => setOpen(false)}>{it.label}</a>
              {it.children?.length ? <div className="av-mnav-sub">{it.children.map((c) => <a key={c.href + c.label} href={c.href} onClick={() => setOpen(false)}>{c.label}</a>)}</div> : null}
            </div>
          ))}
        </nav>
        {catalogueText && <a data-demo className="av-mnav-demo" onClick={() => setOpen(false)}>{catalogueText}</a>}
        {signText && <a href={signHref || '#'} target="_blank" rel="noopener" className="av-btn">{signText}</a>}
      </div>
    </>
  )
}

/** Demo-request modal: opens from any element with `data-demo` / legacy `#popupbtn`. */
export function DemoModal({ form, title }: { form: any; title: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest?.('[data-demo], #popupbtn')) {
        e.preventDefault()
        setOpen(true)
      }
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('click', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('click', click)
      document.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    ;(window as any).__lenis?.[open ? 'stop' : 'start']?.()
  }, [open])
  return (
    <div className={`av-modal${open ? ' is-open' : ''}`} role="dialog" aria-modal="true" aria-hidden={!open} onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="av-modal-box">
        <button className="av-modal-x" aria-label="Close" onClick={() => setOpen(false)}>×</button>
        <h2 className="av-h3">{title}</h2>
        {form && <FormRenderer form={form} />}
      </div>
    </div>
  )
}
