// Per-game link previews. Texting apps (iMessage, WhatsApp, etc.) read the
// page's og: tags without running any JavaScript, so a static page can only
// ever show one card. For player links of a game whose host set up a custom
// preview, this swaps in their message and points og:image at their card
// (rendered by og-card.jsx). Anything else, or any error, passes through
// untouched, so the game itself can never be broken by this.
import { loadPreviewGame } from '../edge-lib/game.js'
import { resolvePreview } from '../../src/previewCard.js'

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setMeta(html, key, value) {
  const re = new RegExp(`(<meta\\s+(?:property|name)="${key.replace(/:/g, '\\:')}"\\s+content=")[^"]*(")`)
  return re.test(html) ? html.replace(re, `$1${esc(value)}$2`) : html.replace('</head>', `  <meta property="${key}" content="${esc(value)}" />\n  </head>`)
}

export default async (request, context) => {
  const url = new URL(request.url)
  const gameId = url.searchParams.get('game')
  if (!gameId || url.searchParams.get('role') !== 'player') return
  try {
    const [game, res] = await Promise.all([loadPreviewGame(gameId), context.next()])
    if (!game?.linkPreview?.enabled) return res
    if (!(res.headers.get('content-type') || '').includes('text/html')) return res
    const p = resolvePreview(game)
    const img = `${url.origin}/og-card?game=${encodeURIComponent(gameId)}&v=${encodeURIComponent(game.linkPreview.v || '0')}`
    let html = await res.text()
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`)
    for (const [k, v] of [
      ['og:title', p.title], ['twitter:title', p.title],
      ['og:description', p.subline || p.headline], ['twitter:description', p.subline || p.headline], ['description', p.subline || p.headline],
      ['og:image', img], ['twitter:image', img], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', p.headline],
      ['og:url', url.href],
    ]) html = setMeta(html, k, v)
    const headers = new Headers(res.headers)
    headers.delete('content-length')
    headers.set('cache-control', 'public, max-age=0, must-revalidate')
    return new Response(html, { status: res.status, headers })
  } catch {
    return // fall back to the normal page
  }
}

export const config = { path: '/' }
