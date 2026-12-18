import { useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { ThemeCtx, useTheme, resolveTheme, themeVars, loadThemeFonts } from './theme'

// ── Look: "classified dossier" — midnight navy, cream paper slips,
//    gold coins, a red wax-seal accent, typewriter mission text. ──
//    Every themeable color is a CSS variable, set per game from its theme
//    (see theme.js), so the Game Master's "Make it yours" choices flow everywhere.
export const MX = {
  night: 'var(--mx-bg)',
  paper: 'var(--mx-paper)',
  paper2: 'var(--mx-paper2)',
  ink: '#2b261f',
  muted: '#7a6f5d',
  line: 'color-mix(in srgb, var(--mx-paper2) 82%, #6b5a36)',
  gold: 'var(--mx-accent)',
  goldDeep: 'color-mix(in srgb, var(--mx-accent) 70%, #000)',
  seal: 'var(--mx-seal)',
  green: '#3f7d5a',
  onBg: 'var(--mx-on)',
  onBgMuted: 'var(--mx-on-muted)',
  onAccent: 'var(--mx-on-accent)',
}

let cssDone = false
export function injectMissionCss() {
  if (cssDone || typeof document === 'undefined') return
  cssDone = true
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito+Sans:wght@400;600;700;800&family=Special+Elite&display=swap'
  document.head.appendChild(link)
  const s = document.createElement('style')
  s.textContent = `
  .mx { ${Object.entries(themeVars(resolveTheme(null))).map(([k, v]) => `${k}: ${v};`).join(' ')}
    font-family: 'Nunito Sans', system-ui, sans-serif; color: ${MX.ink}; -webkit-font-smoothing: antialiased; }
  .mx * { box-sizing: border-box; }
  .mx-fd { font-family: var(--mx-fd); }
  .mx-tw { font-family: var(--mx-tw); }
  .mx button { font-family: inherit; cursor: pointer; }
  .mx button:disabled { opacity: .5; cursor: default; }
  .mx input, .mx textarea, .mx select { font-family: inherit; font-size: 16px; color: ${MX.ink}; }
  .mx-btn { border: 0; border-radius: 14px; padding: 12px 18px; font-weight: 800; font-size: 15px;
    background: ${MX.night}; color: ${MX.onBg}; transition: transform .08s ease, filter .15s; }
  .mx-btn:active { transform: scale(.97); }
  .mx-btn:hover:not(:disabled) { filter: brightness(1.12); }
  .mx-btn.gold { background: ${MX.gold}; color: ${MX.onAccent}; }
  .mx-btn.seal { background: ${MX.seal}; color: #fff; }
  .mx-btn.green { background: ${MX.green}; color: #fff; }
  .mx-btn.ghost { background: transparent; color: ${MX.ink}; box-shadow: inset 0 0 0 2px ${MX.line}; }
  .mx-btn.small { padding: 8px 12px; font-size: 13px; border-radius: 10px; }
  .mx-field { width: 100%; padding: 12px 14px; border-radius: 12px; border: 2px solid ${MX.line};
    background: #fffdf8; outline-color: ${MX.gold}; }
  .mx-card { background: ${MX.paper}; border-radius: 18px; box-shadow: 0 1px 0 rgba(0,0,0,.04), 0 8px 24px rgba(16,24,48,.10); }
  .mx-label { font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: ${MX.muted}; }
  .mx-stamp { display: inline-block; font-family: var(--mx-tw); letter-spacing: .14em;
    border: 2px solid currentColor; border-radius: 6px; padding: 2px 8px; transform: rotate(-4deg); font-size: 13px; }
  .mx-slip { background: repeating-linear-gradient(var(--mx-paper), var(--mx-paper) 27px, var(--mx-paper2) 28px); }
  @keyframes mxPop { from { transform: scale(.9) rotate(-2deg); opacity: 0 } to { transform: none; opacity: 1 } }
  .mx-pop { animation: mxPop .28s cubic-bezier(.2,.9,.3,1.3); }
  @keyframes mxFlip { 0%{transform:rotateY(0)} 100%{transform:rotateY(360deg)} }
  .mx-coin { display:inline-grid; place-items:center; border-radius:50%;
    background: radial-gradient(circle at 35% 30%, #ffe7a3, ${MX.gold} 55%, ${MX.goldDeep});
    color: ${MX.onAccent}; font-weight: 800; line-height: 1; box-shadow: inset 0 -2px 0 rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.2); }
  .mx-coin.spin { animation: mxFlip 1s ease; }
  @media (prefers-reduced-motion: reduce) { .mx-pop, .mx-coin.spin { animation: none; } }
  `
  document.head.appendChild(s)
}

export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(error.message || 'Something went wrong')
  return data
}

export function coinWord(n, name = 'coins') {
  if (Math.abs(n) === 1 && /s$/i.test(name)) return name.replace(/s$/i, '')
  return name
}

export function Coin({ size = 28, spin = false, children }) {
  const t = useTheme()
  const glyph = children ?? t.coinEmoji
  const emoji = /\p{Extended_Pictographic}/u.test(glyph)
  return (
    <span className={`mx-coin${spin ? ' spin' : ''}`}
      style={{ width: size, height: size, fontSize: size * (emoji ? 0.56 : 0.48) }}>{glyph}</span>
  )
}

// Links ---------------------------------------------------------------------
export const hostLink = (code, key) => `${location.origin}/missions?game=${code}&gm=${key}`
export const agentLink = (code, key) => `${location.origin}/missions?game=${code}&agent=${key}`

// Send a guest their private link: the phone's share sheet (Messages, WhatsApp…)
// when there is one, otherwise open a text message, otherwise copy it.
export async function sendLink({ text, url }) {
  const full = `${text}\n${url}`
  if (navigator.share) {
    try { await navigator.share({ text, url }); return 'shared' } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled'
    }
  }
  if (/iPhone|iPad|Android/i.test(navigator.userAgent)) {
    window.location.href = `sms:?&body=${encodeURIComponent(full)}`
    return 'sms'
  }
  await copyText(full)
  return 'copied'
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true } catch {
    const ta = document.createElement('textarea')
    ta.value = t; document.body.appendChild(ta); ta.select()
    try { document.execCommand('copy') } finally { ta.remove() }
    return true
  }
}

// Remember games this device created (so the Game Master can find them again).
const LS = 'mx_my_games'
export function myGames() {
  try { return JSON.parse(localStorage.getItem(LS) || '[]') } catch { return [] }
}
export function rememberGame(g) {
  const list = myGames().filter(x => x.code !== g.code)
  list.unshift({ ...g, at: Date.now() })
  localStorage.setItem(LS, JSON.stringify(list.slice(0, 30)))
}
export function forgetGame(code) {
  localStorage.setItem(LS, JSON.stringify(myGames().filter(x => x.code !== code)))
}

// Poll while the tab is visible; refresh right away when it comes back.
export function usePoll(fn, ms) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    let t
    const tick = () => { if (document.visibilityState === 'visible') ref.current() }
    t = setInterval(tick, ms)
    const vis = () => { if (document.visibilityState === 'visible') ref.current() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [ms])
}

export function Page({ children, dark = false, max = 560, theme }) {
  const t = resolveTheme(theme)
  loadThemeFonts(t)
  return (
    <ThemeCtx.Provider value={t}>
    <div className="mx" style={{ ...themeVars(t), minHeight: '100vh', background: dark ? MX.night : MX.paper2, padding: '20px 16px 60px' }}>
      <div style={{ maxWidth: max, margin: '0 auto' }}>{children}</div>
    </div>
    </ThemeCtx.Provider>
  )
}

// A themed island (used for the live preview in "Make it yours").
export function ThemeScope({ theme, children, style }) {
  const t = resolveTheme(theme)
  loadThemeFonts(t)
  return <ThemeCtx.Provider value={t}><div style={{ ...themeVars(t), ...style }}>{children}</div></ThemeCtx.Provider>
}
export { useTheme }
