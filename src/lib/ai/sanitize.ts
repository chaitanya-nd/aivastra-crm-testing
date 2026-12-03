/**
 * Clean HTML written by the model before it can be applied to a page (defence in depth: staff can
 * already paste raw HTML, but a prompt could pull in hostile text). Removes active content and
 * event handlers; keeps ordinary markup, classes and inline styles.
 */
const DROP_WITH_CONTENT = ['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'frame', 'frameset', 'applet', 'base', 'link', 'meta', 'form', 'textarea', 'select', 'button', 'input']

export function sanitizeHtml(html: unknown): string {
  let s = String(html || '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  for (const t of DROP_WITH_CONTENT) {
    s = s.replace(new RegExp(`<${t}\\b[\\s\\S]*?<\\/${t}\\s*>`, 'gi'), '')
    s = s.replace(new RegExp(`<\\/?${t}\\b[^>]*>`, 'gi'), '')
  }
  // event handlers: onclick="…", onload='…', onerror=x
  s = s.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  // javascript:/vbscript:/data:text urls in href/src/action/formaction/xlink:href
  s = s.replace(/\s+(href|src|action|formaction|xlink:href|poster)\s*=\s*("|')\s*(javascript|vbscript|data:text)[^"']*\2/gi, '')
  s = s.replace(/\s+(href|src)\s*=\s*(javascript|vbscript):[^\s>]*/gi, '')
  // srcdoc can carry a whole document
  s = s.replace(/\s+srcdoc\s*=\s*("[^"]*"|'[^']*')/gi, '')
  return s.trim()
}

/** Every href in a piece of HTML (for link checks). */
export function hrefsIn(html: string): string[] {
  const out: string[] = []
  const re = /<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) out.push(m[1]!)
  return out
}

/** Replace <a href="BAD">text</a> with just its text. */
export function unwrapLinks(html: string, bad: Set<string>): string {
  if (!bad.size) return html
  return html.replace(/<a\b([^>]*?)\bhref\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi, (all, _a, href, _b, text) => (bad.has(href) ? text : all))
}
