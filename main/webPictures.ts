import type { LocalTool } from './openai'

/**
 * The pictures on a web page, so a reply can show what something looks like (a product's photo) rather than only
 * link to it. Web search finds pages, not image links: this reads the page the model found and returns its main
 * photo (og:image and the like) and its larger <img>s. The reply then shows one with ![name](link).
 */

const MAX_HTML = 1_500_000
export const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const MAX_PICTURES = 8

/** Pages on this computer or its network are not fetched (only public web pages). */
export function isPublic(u: URL): boolean {
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '::1' || h === '0.0.0.0') return false
  if (/^(127|10)\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false
  if (/^(fc|fd|fe80)/.test(h) && h.includes(':')) return false
  return true
}

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? (m[2] ?? m[3] ?? m[4] ?? '').trim() : undefined
}
const decode = (s: string): string => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
/** Logos, icons, tracking pixels and the like: never the picture someone asked to see. */
const NOT_A_PHOTO = /(logo|icon|sprite|avatar|badge|flag|pixel|spacer|blank|placeholder|loader|spinner|rating|star|arrow|button|banner-ad|\/ads?\/)|\.svg(\?|$)|\.gif(\?|$)|^data:/i

/** The same, said in a picture's query or its alt text (…?assetDescr=logo-epson, alt="US flag"). */
const NOT_A_PHOTO_NAMED = /(logo|flag|icon|sprite|avatar|badge)s?|(logo|flag|icon)[-_]|[-_](logo|flag|icon)/i

export async function pagePictures(pageUrl: string, signal?: AbortSignal): Promise<{ page: string; title?: string; pictures: { url: string; alt?: string; main?: boolean }[] }> {
  const start = new URL(pageUrl)
  if (!isPublic(start)) throw new Error('Only public web pages can be read.')
  const res = await fetch(start, {
    redirect: 'follow',
    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000)
  })
  const final = new URL(res.url || start.href)
  if (!isPublic(final)) throw new Error('Only public web pages can be read.')
  if (!res.ok) throw new Error(`The page answered ${res.status}.`)
  const type = res.headers.get('content-type') ?? ''
  // the link was a picture already
  if (type.startsWith('image/')) return { page: final.href, pictures: [{ url: final.href, main: true }] }
  const html = (await res.text()).slice(0, MAX_HTML)
  const found: { url: string; alt?: string; main?: boolean }[] = []
  const add = (src: string | undefined, alt?: string, main?: boolean): void => {
    if (!src) return
    let u: URL
    try {
      u = new URL(decode(src), final)
    } catch {
      return
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return
    if (NOT_A_PHOTO.test(u.pathname) || NOT_A_PHOTO_NAMED.test(`${u.search} ${alt ?? ''}`) || found.some((f) => f.url === u.href)) return
    found.push({ url: u.href, ...(alt ? { alt: decode(alt).slice(0, 120) } : {}), ...(main ? { main: true } : {}) })
  }
  const title = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(html)?.[1]?.trim()
  // the page's own main picture first (what it shows when shared)
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attr(tag, 'property') ?? attr(tag, 'name') ?? '').toLowerCase()
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'og:image:url' || key === 'twitter:image' || key === 'twitter:image:src') add(attr(tag, 'content'), title, true)
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) if ((attr(tag, 'rel') ?? '').toLowerCase() === 'image_src') add(attr(tag, 'href'), title, true)
  // product data (schema.org) names its photos
  for (const m of html.matchAll(/"image"\s*:\s*(\[[^\]]{0,2000}\]|"[^"]{1,600}")/g)) {
    for (const u of m[1]!.match(/"(https?:[^"]+)"/g) ?? []) add(u.slice(1, -1).replace(/\\\//g, '/'), title, true)
  }
  // then the page's larger pictures
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (found.length >= MAX_PICTURES * 2) break
    const w = Number(attr(tag, 'width') ?? 0)
    const h = Number(attr(tag, 'height') ?? 0)
    if ((w && w < 120) || (h && h < 120)) continue
    const srcset = attr(tag, 'srcset') ?? attr(tag, 'data-srcset')
    const best = srcset?.split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean).pop()
    add(attr(tag, 'data-src') ?? attr(tag, 'data-lazy-src') ?? best ?? attr(tag, 'src'), attr(tag, 'alt'))
  }
  return { page: final.href, ...(title ? { title: decode(title) } : {}), pictures: found.slice(0, MAX_PICTURES) }
}

/** Sent with web search (it is small): reads a page's pictures so a reply can show one. */
export function pagePicturesTool(): LocalTool {
  return {
    name: 'page_pictures',
    description: "Get the pictures on a public web page (its main photo first), to show the user what something looks like: give the page (e.g. a product's page found with web search). Show the best one in your reply as ![what it is](picture link).",
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    label: () => 'Looking for pictures…',
    run: async (args, signal) => {
      try {
        const r = await pagePictures(String(args['url'] ?? ''), signal)
        return { output: JSON.stringify(r.pictures.length ? r : { ...r, note: 'No pictures found on this page: try the maker’s product page, or another page.' }) }
      } catch (e) {
        return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
      }
    }
  }
}
