/**
 * Lists docs whose "Featured image URL" is not a usable image (e.g. a page link like https://site/lehengas/),
 * which would render as a broken image. Read-only.
 *   pnpm check:featured-images            (uses DATABASE_URL from .env; point it at production to audit production)
 *   pnpm check:featured-images --fix      clears the bad value so the default image is used (asks nothing: run on purpose)
 */
import config from '@payload-config'
import { getPayload } from 'payload'
import { isImageUrl } from '../src/lib/imageUrl'

const COLLECTIONS = ['posts', 'guides', 'cases', 'updates', 'reviews', 'pages'] as const
const fix = process.argv.includes('--fix')

async function main() {
  const payload = await getPayload({ config })
  let bad = 0
  for (const collection of COLLECTIONS) {
    let res: any
    try {
      res = await payload.find({ collection: collection as any, pagination: false, limit: 5000, depth: 0, overrideAccess: true, draft: false })
    } catch { continue }
    for (const d of res.docs as any[]) {
      const u = d.featuredImageUrl
      if (!u || d.featuredImage || isImageUrl(u)) continue
      bad++
      console.log(`${collection}\t${d.slug || d.id}\t${u}`)
      if (fix) await payload.update({ collection: collection as any, id: d.id, data: { featuredImageUrl: '' } as any, overrideAccess: true, context: { skipHooks: true } })
    }
  }
  console.log(bad ? `\n${bad} doc(s) with a bad featured image URL${fix ? ' — cleared' : ' (run with --fix to clear them)'}.` : 'All featured image URLs look fine.')
  process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })
