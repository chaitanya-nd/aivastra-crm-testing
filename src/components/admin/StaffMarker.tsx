'use client'

import { useEffect } from 'react'
import { STAFF_MARKER } from '@/lib/staffMarker'

export function StaffMarker() {
  useEffect(() => {
    try { localStorage.setItem(STAFF_MARKER, '1') } catch { /* storage blocked: no toolbar */ }
  }, [])
  return null
}
