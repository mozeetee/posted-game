// Renders a game's custom link-preview card as a 1200x630 PNG (the og:image
// that game-preview.js points texting apps at). Same design code as the host
// dashboard's live mock: src/previewCard.js.
import React from 'https://esm.sh/react@18.2.0'
import { ImageResponse } from 'https://deno.land/x/og_edge@0.0.6/mod.ts'
import { loadPreviewGame } from '../edge-lib/game.js'
import { previewCard, CARD_W, CARD_H } from '../../src/previewCard.js'

// Google Fonts serves TTF (which satori needs) to non-browser user agents.
const fontCache = {}
async function googleFont(family, weight) {
  const key = `${family}:${weight}`
  if (!fontCache[key]) {
    fontCache[key] = (async () => {
      const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`)).text()
      const src = css.match(/src: url\((.+?)\)/)?.[1]
      return src ? await (await fetch(src)).arrayBuffer() : null
    })()
  }
  return fontCache[key]
}

// Satori fetches a font for any glyph our fonts lack, and that lookup can fail
// on odd characters, so swap common typographic ones for plain ASCII and drop
// anything else outside Latin-1 (emoji are kept: they're drawn as images).
function plain(s) {
  if (typeof s !== 'string') return s
  return s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...').replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\u0000-\u00FF\p{Extended_Pictographic}\u200D\uFE0F]/gu, '')
}

export default async (request) => {
  const url = new URL(request.url)
  const game = await loadPreviewGame(url.searchParams.get('game')).catch(() => null)
  if (!game) return Response.redirect(`${url.origin}/og-image.png`, 302)
  const [fredoka, nunito] = await Promise.all([googleFont('Fredoka', 600), googleFont('Nunito Sans', 400)])
  const fonts = []
  if (fredoka) fonts.push({ name: 'Fredoka', data: fredoka, weight: 600, style: 'normal' })
  if (nunito) fonts.push({ name: 'Nunito Sans', data: nunito, weight: 400, style: 'normal' })
  const lp = game.linkPreview || {}
  const clean = { ...game, title: plain(game.title), brideName: plain(game.brideName), linkPreview: { ...lp, headline: plain(lp.headline), subline: plain(lp.subline) } }
  return new ImageResponse(previewCard(React.createElement, clean), {
    width: CARD_W, height: CARD_H, fonts, emoji: 'twemoji',
    headers: { 'cache-control': 'public, max-age=86400, immutable' },
  })
}

export const config = { path: '/og-card' }
