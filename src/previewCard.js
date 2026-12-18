// The custom link-preview card for a game (what shows up when someone texts
// the player link). ONE definition drives both places it appears:
//   - the host dashboard's live "how it looks in Messages" mock (React DOM)
//   - the real 1200x630 image a Netlify Edge Function renders for crawlers
//     (netlify/edge-functions/og-card.jsx, via satori)
// So it only uses what satori supports: flexbox (every multi-child div is
// display:flex), absolute positioning, plain images. Pass React.createElement
// (or any compatible h) in, get an element tree out. No imports on purpose, so
// the edge bundle stays tiny.

export const CARD_W = 1200
export const CARD_H = 630

export const PREVIEW_LAYOUTS = [
  { id: 'cozy', label: 'Cozy card', needsPhoto: false },
  { id: 'photo', label: 'Photo card', needsPhoto: true },
  { id: 'polaroid', label: 'Polaroid', needsPhoto: true },
]

export const PREVIEW_DECOR = [
  { id: 'snow', label: '❄️ Snowflakes' },
  { id: 'confetti', label: '🎉 Confetti' },
  { id: 'none', label: 'None' },
]

// Ready-made wording a host can tap to fill in. {names} becomes the guest of
// honor's name(s), or the game title if that's blank.
export const PREVIEW_MESSAGES = [
  { headline: 'Merry Christmas from {names}!', subline: 'We made you a quiz instead of a card.' },
  { headline: 'No Christmas cards this year...', subline: '...so we made you a quiz about our year 🎄' },
  { headline: 'How well do you know {names}?', subline: 'Take our holiday quiz and see where you rank.' },
  { headline: 'Happy Holidays from {names}', subline: "Guess what we got up to this year. Can you beat Grandma's score?" },
  { headline: 'How well do you know {names}?', subline: 'Take the quiz and see how you stack up.' },
]

const DEFAULTS = {
  backgroundColor: '#ece4d2', cardColor: '#fffdf7', textColor: '#332f27',
  primaryColor: '#4f6b50', secondaryColor: '#5f8f6b', accentColor: '#c26742',
}

function hexToRgb(hex) {
  const h = (hex || '').replace('#', '')
  if (h.length !== 6) return [0, 0, 0]
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}
function alpha(hex, a) {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}
function readableOn(hex) {
  const [r, g, b] = hexToRgb(hex)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#2a2420' : '#ffffff'
}

export function fillNames(text, game) {
  const names = (game?.brideName || '').trim() || (game?.title || '').trim() || 'us'
  return (text || '').replace(/\{names\}/g, names)
}

// Fill in anything the host left blank so a half-set-up preview still looks right.
export function resolvePreview(game) {
  const lp = game?.linkPreview || {}
  const theme = { ...DEFAULTS, ...(game?.theme || {}) }
  const isXmas = (theme.accentColor || '').toLowerCase() === '#b8383b'
  const first = PREVIEW_MESSAGES[isXmas ? 0 : 4]
  const headline = fillNames(lp.headline?.trim() || first.headline, game)
  const subline = fillNames(lp.subline?.trim() ?? first.subline, game)
  let layout = lp.layout || 'cozy'
  if (PREVIEW_LAYOUTS.find(l => l.id === layout)?.needsPhoto && !lp.photo) layout = 'cozy'
  return {
    headline,
    subline,
    title: fillNames(lp.title?.trim() || headline, game),
    layout,
    decor: lp.decor || (isXmas ? 'snow' : 'confetti'),
    photo: lp.photo || null,
    theme,
  }
}

function headlineSize(text, wide) {
  const n = text.length
  if (wide) return n <= 22 ? 96 : n <= 36 ? 80 : n <= 56 ? 66 : 54
  return n <= 18 ? 80 : n <= 30 ? 66 : n <= 48 ? 56 : 46
}

// Scattered snowflakes or confetti in the theme's colors, as an SVG data URL
// (satori and browsers both draw it as a plain image).
function decorSvg(kind, theme) {
  if (kind === 'none') return null
  const cols = [theme.primaryColor, theme.accentColor, theme.secondaryColor]
  let s = 7, out = ''
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280
  for (let i = 0; i < 26; i++) {
    const x = Math.round(rnd() * CARD_W), y = Math.round(rnd() * CARD_H), c = cols[i % 3]
    if (x > 150 && x < 1050 && y > 110 && y < 530) continue // keep the text area clear
    if (kind === 'snow') {
      const r = Math.round(12 + rnd() * 14)
      out += `<g transform="translate(${x} ${y})" stroke="${c}" stroke-width="4" stroke-linecap="round" opacity="0.32">` +
        [0, 60, 120].map(a => `<line x1="0" y1="-${r}" x2="0" y2="${r}" transform="rotate(${a})"/>`).join('') + '</g>'
    } else {
      const w = Math.round(10 + rnd() * 12), rot = Math.round(rnd() * 180)
      out += `<rect x="${x}" y="${y}" width="${w}" height="${Math.round(w * 0.45)}" rx="3" fill="${c}" opacity="0.4" transform="rotate(${rot} ${x} ${y})"/>`
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = Math.round(rnd() * CARD_W), y = Math.round(rnd() * CARD_H)
    if (x > 150 && x < 1050 && y > 110 && y < 530) continue
    out += `<circle cx="${x}" cy="${y}" r="${Math.round(5 + rnd() * 5)}" fill="${cols[(i + 1) % 3]}" opacity="0.3"/>`
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">${out}</svg>`
  return `data:image/svg+xml;base64,${typeof btoa === 'function' ? btoa(svg) : Buffer.from(svg).toString('base64')}`
}

export function previewCard(h, game) {
  const p = resolvePreview(game)
  const t = p.theme
  const heading = "'Fredoka', sans-serif"
  const body = "'Nunito Sans', sans-serif"
  const decor = decorSvg(p.decor, t)
  const brand = (color) => h('div', { style: { position: 'absolute', right: 34, bottom: 24, fontFamily: heading, fontWeight: 600, fontSize: 22, color } }, "That's So Them")
  const pill = (bg) => h('div', { style: { display: 'flex', marginTop: 36, background: bg, color: readableOn(bg), padding: '16px 40px', borderRadius: 50, fontFamily: heading, fontWeight: 600, fontSize: 30 } }, 'Tap to play')
  const root = (bg, kids) => h('div', { style: { width: CARD_W, height: CARD_H, display: 'flex', position: 'relative', background: bg, fontFamily: body, overflow: 'hidden' } }, ...kids)
  const decorImg = decor ? h('img', { src: decor, width: CARD_W, height: CARD_H, style: { position: 'absolute', left: 0, top: 0 } }) : null

  if (p.layout === 'photo') {
    return root(t.backgroundColor, [
      decorImg,
      h('img', { src: p.photo, width: 540, height: CARD_H, style: { width: 540, height: CARD_H, objectFit: 'cover' } }),
      h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', width: 660, height: CARD_H, padding: '50px 60px 60px 64px' } },
        h('div', { style: { display: 'flex', fontFamily: heading, fontWeight: 600, fontSize: headlineSize(p.headline, false), lineHeight: 1.05, color: t.primaryColor } }, p.headline),
        p.subline ? h('div', { style: { display: 'flex', fontSize: 30, lineHeight: 1.35, marginTop: 20, color: alpha(t.textColor, 0.78) } }, p.subline) : null,
        pill(t.primaryColor),
      ),
      brand(alpha(t.textColor, 0.45)),
    ].filter(Boolean))
  }

  if (p.layout === 'polaroid') {
    const ink = readableOn(t.primaryColor)
    return root(t.primaryColor, [
      decor ? h('img', { src: decorSvg(p.decor, { primaryColor: ink, accentColor: t.accentColor, secondaryColor: ink }), width: CARD_W, height: CARD_H, style: { position: 'absolute', left: 0, top: 0, opacity: 0.6 } }) : null,
      h('div', { style: { display: 'flex', width: 470, height: CARD_H, alignItems: 'center', justifyContent: 'center' } },
        h('div', { style: { display: 'flex', flexDirection: 'column', background: '#ffffff', padding: '20px 20px 70px', transform: 'rotate(-5deg)', boxShadow: '0 24px 50px rgba(0,0,0,0.35)' } },
          h('img', { src: p.photo, width: 360, height: 360, style: { width: 360, height: 360, objectFit: 'cover' } }),
        ),
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', width: 730, height: CARD_H, padding: '50px 70px 60px 30px' } },
        h('div', { style: { display: 'flex', fontFamily: heading, fontWeight: 600, fontSize: headlineSize(p.headline, false), lineHeight: 1.05, color: ink } }, p.headline),
        p.subline ? h('div', { style: { display: 'flex', fontSize: 30, lineHeight: 1.35, marginTop: 20, color: alpha(ink === '#ffffff' ? '#ffffff' : '#2a2420', 0.85) } }, p.subline) : null,
        pill(t.accentColor),
      ),
      brand(alpha(ink === '#ffffff' ? '#ffffff' : '#2a2420', 0.6)),
    ].filter(Boolean))
  }

  // cozy (default): centered text on the theme background
  return root(t.backgroundColor, [
    decorImg,
    h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', width: CARD_W, height: CARD_H, padding: '60px 110px', textAlign: 'center' } },
      h('div', { style: { display: 'flex', justifyContent: 'center', fontFamily: heading, fontWeight: 600, fontSize: headlineSize(p.headline, true), lineHeight: 1.04, color: t.primaryColor, textAlign: 'center' } }, p.headline),
      p.subline ? h('div', { style: { display: 'flex', justifyContent: 'center', fontSize: 34, lineHeight: 1.35, marginTop: 22, color: alpha(t.textColor, 0.78), textAlign: 'center' } }, p.subline) : null,
      pill(t.primaryColor),
    ),
    brand(alpha(t.textColor, 0.45)),
  ].filter(Boolean))
}
