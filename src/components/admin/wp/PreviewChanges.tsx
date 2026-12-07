'use client'

import { useConfig, useDocumentInfo, useForm, useFormModified } from '@payloadcms/ui'
import { useState } from 'react'
import { formatSlug } from '@/lib/slug'
import { getPath } from '@/lib/urls'

const WAIT = '<!doctype html><title>Preview</title><p style="font:16px system-ui,sans-serif;padding:32px;color:#555">Saving draft and loading preview…</p>'

/**
 * WordPress "Preview" / "Preview Changes": saves the current edits as a draft (the live page is not
 * touched) and opens the page as it will look, in a new tab. Works before the first publish too.
 */
export function PreviewChanges() {
  const { submit, getData } = useForm()
  const modified = useFormModified()
  const { id, collectionSlug, setUnpublishedVersionCount, hasPublishedDoc } = useDocumentInfo() as any
  const { config: { routes: { api } } } = useConfig()
  const [busy, setBusy] = useState(false)
  if (!collectionSlug) return null

  async function preview() {
    const data = getData() as any
    const slug = String(data.slug || '') || formatSlug(String(data.title || ''))
    if (!slug) { alert('Add a title first, then preview.'); return }
    // Open the tab now, inside the click — browsers block pop-ups opened after an await.
    const win = window.open('', '_blank')
    win?.document.write(WAIT)
    setBusy(true)
    try {
      if (modified || !id || !data.slug) {
        const res = await submit({
          action: `${api}/${collectionSlug}${id ? `/${id}` : ''}?depth=0&draft=true`,
          method: id ? 'PATCH' : 'POST',
          overrides: { _status: 'draft', ...(data.slug ? {} : { slug }) },
          skipValidation: true,
        })
        if (!res?.res?.ok) { win?.close(); return } // Payload already showed the error toast
        setUnpublishedVersionCount?.((n: number) => n + 1)
      }
      const url = `/api/preview?path=${encodeURIComponent(getPath(collectionSlug, { ...data, slug }))}`
      if (win) win.location.href = url
      else window.open(url, '_blank')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" className="btn btn--style-secondary btn--size-medium av-preview-btn" style={{ margin: 0 }} disabled={busy} onClick={preview} title="Save a draft and open it in a new tab">
      {busy ? 'Saving…' : hasPublishedDoc && modified ? 'Preview Changes' : 'Preview'}
    </button>
  )
}
