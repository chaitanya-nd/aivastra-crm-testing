/**
 * True when `u` looks like an image file URL (absolute, or a site path such as /api/media/file/…).
 * Guards against a wrong value (e.g. a page link like https://site/lehengas/) pasted into "Featured image URL",
 * which would otherwise render as a broken image.
 */
export function isImageUrl(u: unknown): u is string {
  if (typeof u !== 'string') return false
  const s = u.trim()
  if (!s || /^(javascript|data):/i.test(s)) return false
  if (!/^(https?:)?\/\//i.test(s) && !s.startsWith('/')) return false
  const path = s.split(/[?#]/)[0]
  return /\.(jpe?g|png|webp|avif|gif|svg)$/i.test(path) || /\/api\/media\/file\//i.test(path)
}

/** The URL if it is a usable image, else undefined (so callers fall back to the default image). */
export const safeImg = (u: unknown): string | undefined => (isImageUrl(u) ? u.trim() : undefined)
