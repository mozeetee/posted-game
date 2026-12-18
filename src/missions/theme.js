// Per-game look for Secret Missions ("Make it yours"). A theme is a small
// object saved on the game; anything missing falls back to the Classic look.
import { createContext, useContext } from 'react'

export const HEAD_FONTS = [
  { label: 'Rounded (Fredoka)', value: 'Fredoka', g: 'Fredoka:wght@500;600;700' },
  { label: 'Festive (Mountains of Christmas)', value: 'Mountains of Christmas', g: 'Mountains+of+Christmas:wght@700' },
  { label: 'Script (Pacifico)', value: 'Pacifico', g: 'Pacifico' },
  { label: 'Tall poster (Bebas Neue)', value: 'Bebas Neue', g: 'Bebas+Neue' },
  { label: 'Bubbly (Baloo 2)', value: 'Baloo 2', g: 'Baloo+2:wght@600;800' },
  { label: 'Elegant (Playfair Display)', value: 'Playfair Display', g: 'Playfair+Display:wght@700' },
  { label: 'Spooky (Creepster)', value: 'Creepster', g: 'Creepster' },
]
export const SLIP_FONTS = [
  { label: 'Typewriter', value: 'Special Elite', g: 'Special+Elite' },
  { label: 'Handwritten', value: 'Caveat', g: 'Caveat:wght@500;700' },
  { label: 'Marker', value: 'Patrick Hand', g: 'Patrick+Hand' },
  { label: 'Courier', value: 'Courier Prime', g: 'Courier+Prime' },
  { label: 'Plain', value: 'Nunito Sans', g: null },
]

export const DEFAULT_WORDS = { agent: 'Agent', gm: 'Game Master', mission: 'Mission', stamp: 'TOP SECRET · EYES ONLY' }

export const PRESETS = [
  { id: 'classic', label: 'Top Secret', swatch: '🕵️',
    bg: '#16203a', paper: '#f7f0df', paper2: '#efe4cb', accent: '#d9a441', seal: '#b8322f',
    coinEmoji: '★', sealEmoji: '', celebrate: '🎉', headFont: 'Fredoka', slipFont: 'Special Elite' },
  { id: 'christmas', label: 'Christmas Eve', swatch: '🎄',
    bg: '#1f3d2b', paper: '#fbf5e9', paper2: '#efe3c8', accent: '#d4a537', seal: '#c0392b',
    coinEmoji: '🎁', sealEmoji: '❄️', celebrate: '🎄', headFont: 'Mountains of Christmas', slipFont: 'Caveat' },
  { id: 'candycane', label: 'Candy Cane', swatch: '🍬',
    bg: '#a8202c', paper: '#fffaf5', paper2: '#f6e7e2', accent: '#fdf3e7', seal: '#2e7d4f',
    coinEmoji: '🍬', sealEmoji: '🎀', celebrate: '🍭', headFont: 'Baloo 2', slipFont: 'Patrick Hand' },
  { id: 'winter', label: 'Winter Wonderland', swatch: '❄️',
    bg: '#1d3557', paper: '#f5f9fc', paper2: '#e1ecf4', accent: '#a8dadc', seal: '#e63946',
    coinEmoji: '❄️', sealEmoji: '⛄', celebrate: '☃️', headFont: 'Playfair Display', slipFont: 'Caveat' },
  { id: 'birthday', label: 'Party Pastel', swatch: '🎈',
    bg: '#f4cfe0', paper: '#fffafc', paper2: '#fbe8f1', accent: '#ffb703', seal: '#8e44ad',
    coinEmoji: '🎈', sealEmoji: '💜', celebrate: '🥳', headFont: 'Baloo 2', slipFont: 'Patrick Hand' },
  { id: 'tropical', label: 'Tropical', swatch: '🌺',
    bg: '#0b6e6e', paper: '#fff8ec', paper2: '#f6e9d0', accent: '#ffb347', seal: '#ff5d73',
    coinEmoji: '🌺', sealEmoji: '🌴', celebrate: '🍍', headFont: 'Pacifico', slipFont: 'Caveat' },
  { id: 'halloween', label: 'Spooky', swatch: '🎃',
    bg: '#1a1423', paper: '#f7efe2', paper2: '#eadcc4', accent: '#f28c28', seal: '#6a2c91',
    coinEmoji: '🎃', sealEmoji: '🦇', celebrate: '👻', headFont: 'Creepster', slipFont: 'Special Elite' },
]

const BASE = PRESETS[0]

export function resolveTheme(t) {
  const x = t && typeof t === 'object' ? t : {}
  const pick = (k) => (typeof x[k] === 'string' && x[k] !== '' ? x[k] : BASE[k])
  return {
    preset: x.preset || 'classic',
    bg: pick('bg'), paper: pick('paper'), paper2: pick('paper2'), accent: pick('accent'), seal: pick('seal'),
    coinEmoji: pick('coinEmoji'), sealEmoji: typeof x.sealEmoji === 'string' ? x.sealEmoji : BASE.sealEmoji,
    celebrate: pick('celebrate'), headFont: pick('headFont'), slipFont: pick('slipFont'),
    // blank = use the default, except "players are called", which may be blank on purpose
    words: { ...DEFAULT_WORDS, ...Object.fromEntries(Object.entries(x.words || {})
      .filter(([k, v]) => typeof v === 'string' && (v.trim() || k === 'agent'))) },
  }
}

// Is this color light? (decides whether text on it should be dark or light)
function isLight(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return false
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4
}

// CSS variables the whole UI reads (see MX in mxShared).
export function themeVars(t) {
  const light = isLight(t.bg)
  return {
    '--mx-bg': t.bg,
    '--mx-paper': t.paper,
    '--mx-paper2': t.paper2,
    '--mx-accent': t.accent,
    '--mx-seal': t.seal,
    '--mx-on': light ? '#2b261f' : '#ffffff',
    '--mx-on-muted': light ? 'rgba(43,38,31,.68)' : 'rgba(255,255,255,.72)',
    '--mx-on-accent': isLight(t.accent) ? '#2b261f' : '#ffffff',
    '--mx-fd': `'${t.headFont}', 'Fredoka', system-ui, sans-serif`,
    '--mx-tw': `'${t.slipFont}', 'Special Elite', 'Courier New', monospace`,
  }
}

const loaded = new Set()
export function loadThemeFonts(t) {
  if (typeof document === 'undefined') return
  for (const f of [...HEAD_FONTS, ...SLIP_FONTS]) {
    if ((f.value === t.headFont || f.value === t.slipFont) && f.g && !loaded.has(f.g)) {
      loaded.add(f.g)
      const l = document.createElement('link')
      l.rel = 'stylesheet'
      l.href = `https://fonts.googleapis.com/css2?family=${f.g}&display=swap`
      document.head.appendChild(l)
    }
  }
}

export const ThemeCtx = createContext(resolveTheme(null))
export const useTheme = () => useContext(ThemeCtx)
