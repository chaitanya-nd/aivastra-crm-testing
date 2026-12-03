/**
 * Scope a Custom HTML block's CSS to that block, so it can never restyle the rest of the page.
 *   .card { … }            →  [data-b="ID"] .card { … }
 *   @media (…) { h2 { … } }  →  @media (…) { [data-b="ID"] h2 { … } }
 * Drops @import / @font-face / @charset / @namespace / @layer, javascript: URLs and IE expression().
 */
export function scopeCss(css: unknown, scope: string): string {
  let src = String(css || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/@(import|charset|namespace)[^;]*;/gi, '')
    .replace(/expression\s*\(/gi, '(')
    .replace(/url\(\s*(['"]?)\s*javascript:[^)]*\)/gi, 'none')
  src = src.replace(/<\//g, '<\\/')
  return scopeBlock(src, scope)
}

function scopeBlock(src: string, scope: string): string {
  let out = ''
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i)
    if (open < 0) break
    const prelude = src.slice(i, open).trim()
    const close = matching(src, open)
    if (close < 0) break
    const body = src.slice(open + 1, close)
    if (prelude.startsWith('@')) {
      const at = prelude.toLowerCase()
      if (at.startsWith('@media') || at.startsWith('@supports') || at.startsWith('@container')) out += `${prelude}{${scopeBlock(body, scope)}}`
      else if (at.startsWith('@keyframes') || at.startsWith('@-webkit-keyframes')) out += `${prelude}{${body}}`
      // anything else (@font-face, @layer, @page …) is dropped
    } else if (prelude) {
      const sel = prelude
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (/^(:root|html|body)\b/.test(s) ? s.replace(/^(:root|html|body)/, scope) : s.startsWith('&') ? s.replace('&', scope) : `${scope} ${s}`))
        .join(', ')
      out += `${sel}{${body}}`
    }
    i = close + 1
  }
  return out
}

function matching(s: string, open: number): number {
  let depth = 0
  for (let j = open; j < s.length; j++) {
    if (s[j] === '{') depth++
    else if (s[j] === '}' && --depth === 0) return j
  }
  return -1
}
