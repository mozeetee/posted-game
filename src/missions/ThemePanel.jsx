import { useEffect, useState } from 'react'
import { MX, Coin, ThemeScope, coinWord } from './mxShared'
import { PRESETS, HEAD_FONTS, SLIP_FONTS, DEFAULT_WORDS, resolveTheme } from './theme'

const COIN_EMOJIS = ['★', '🪙', '🎁', '🍬', '❄️', '🎄', '⭐', '💎', '🍪', '🎈', '🌺', '🎃', '🔑', '💰']
const SEAL_EMOJIS = ['', '★', '❄️', '🎀', '❤️', '💜', '⛄', '🦇', '🌴', '🔒']
const PARTY_EMOJIS = ['🎉', '🎄', '🥳', '🍾', '☃️', '🎊', '👻', '🍍', '🏆', '🙌']
const WORD_SETS = [
  { label: 'Agent · Game Master', words: DEFAULT_WORDS },
  { label: 'Elf · Santa', words: { agent: 'Elf', gm: 'Santa', mission: 'Task', stamp: "SANTA'S EYES ONLY" } },
  { label: 'Spy · Handler', words: { agent: 'Spy', gm: 'Handler', mission: 'Mission', stamp: 'CLASSIFIED' } },
  { label: 'Player · Host', words: { agent: '', gm: 'Host', mission: 'Challenge', stamp: 'SHHH… SECRET' } },
]

// Darken a hex color a little (for the page background behind cards).
function shade(hex, amt = 0.07) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex
  const n = parseInt(m[1], 16)
  const f = (c) => Math.max(0, Math.round(c * (1 - amt))).toString(16).padStart(2, '0')
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// "Make it yours": presets, colors, emojis, fonts and wording, with a live
// preview of a guest's phone. Saved on the game; everyone sees it next refresh.
export default function ThemePanel({ game, call, flash }) {
  const saved = resolveTheme(game.theme)
  const [t, setT] = useState(saved)
  const [open, setOpen] = useState(false)
  useEffect(() => { setT(resolveTheme(game.theme)) }, [JSON.stringify(game.theme)])
  const dirty = !same(t, saved)
  const set = (patch) => setT(x => ({ ...x, ...patch, preset: patch.preset || 'custom' }))
  const setWord = (k, v) => setT(x => ({ ...x, preset: x.preset, words: { ...x.words, [k]: v } }))

  const save = async () => {
    // agent can be intentionally blank ("Player · Host"), so store words as typed
    await call('mission_save_game', { p_patch: { theme: { ...t, words: t.words } } })
    flash('New look saved — everyone sees it on their next refresh ✨')
  }

  return (
    <div className="mx-card" style={{ padding: 18, marginBottom: 14, boxShadow: `inset 0 0 0 2px ${MX.gold}, 0 8px 24px rgba(16,24,48,.10)` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div className="mx-label">Make it yours</div>
          <div style={{ fontWeight: 800, fontSize: 17 }}>Colors, emojis, fonts & wording</div>
        </div>
        {!open && <button className="mx-btn gold small" onClick={() => setOpen(true)}>🎨 Customize</button>}
      </div>

      {!open && (
        <div style={{ color: MX.muted, fontSize: 14, marginTop: 6 }}>
          Current look: <b style={{ color: MX.ink }}>{PRESETS.find(p => p.id === saved.preset)?.label || 'Custom'}</b>. Pick a theme or tweak every detail.
        </div>
      )}

      {open && (
        <>
          <Preview t={t} coinName={game.coin_name} title={game.title} />

          <Group title="Start from a theme">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 8 }}>
              {PRESETS.map(p => (
                <button key={p.id} onClick={() => setT(x => ({ ...resolveTheme({ ...p, preset: p.id }), words: x.words }))}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, textAlign: 'left', color: MX.ink,
                    background: '#fffdf8', border: `2px solid ${t.preset === p.id ? MX.ink : MX.line}` }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: p.bg, display: 'grid', placeItems: 'center', fontSize: 18, flexShrink: 0,
                    boxShadow: `inset -10px -10px 0 ${p.accent}` }}>{p.swatch}</span>
                  <span style={{ fontWeight: 800, fontSize: 13 }}>{p.label}</span>
                </button>
              ))}
            </div>
          </Group>

          <Group title="Colors">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
              <ColorPick label="Background" value={t.bg} onChange={v => set({ bg: v })} />
              <ColorPick label="Cards & slips" value={t.paper} onChange={v => set({ paper: v, paper2: shade(v) })} />
              <ColorPick label="Coins & buttons" value={t.accent} onChange={v => set({ accent: v })} />
              <ColorPick label="Seal & stamps" value={t.seal} onChange={v => set({ seal: v })} />
            </div>
          </Group>

          <Group title="Emojis">
            <EmojiPick label="Coin" value={t.coinEmoji} options={COIN_EMOJIS} onChange={v => set({ coinEmoji: v || '★' })} />
            <EmojiPick label="Envelope seal" value={t.sealEmoji} options={SEAL_EMOJIS} onChange={v => set({ sealEmoji: v })} allowNone />
            <EmojiPick label="Celebration" value={t.celebrate} options={PARTY_EMOJIS} onChange={v => set({ celebrate: v || '🎉' })} />
          </Group>

          <Group title="Fonts">
            <label style={{ fontWeight: 700, fontSize: 13 }}>Headings</label>
            <select className="mx-field" style={{ margin: '4px 0 10px', padding: '9px 12px' }} value={t.headFont} onChange={e => set({ headFont: e.target.value })}>
              {HEAD_FONTS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <label style={{ fontWeight: 700, fontSize: 13 }}>Mission slips</label>
            <select className="mx-field" style={{ marginTop: 4, padding: '9px 12px' }} value={t.slipFont} onChange={e => set({ slipFont: e.target.value })}>
              {SLIP_FONTS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </Group>

          <Group title="Wording">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {WORD_SETS.map(ws => (
                <button key={ws.label} className="mx-btn ghost small" onClick={() => setT(x => ({ ...x, words: { ...ws.words } }))}
                  style={same(t.words, ws.words) ? { boxShadow: `inset 0 0 0 2px ${MX.ink}` } : null}>{ws.label}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <WordField label="Players are called" value={t.words.agent} ph="Agent" onChange={v => setWord('agent', v)} />
              <WordField label="You're called" value={t.words.gm} ph="Game Master" onChange={v => setWord('gm', v)} />
              <WordField label="Missions are called" value={t.words.mission} ph="Mission" onChange={v => setWord('mission', v)} />
              <WordField label="Stamp text" value={t.words.stamp} ph="TOP SECRET · EYES ONLY" onChange={v => setWord('stamp', v)} />
            </div>
            <div style={{ color: MX.muted, fontSize: 13, marginTop: 6 }}>The coin name ({game.coin_name}) is under Game details below.</div>
          </Group>

          <div style={{ position: 'sticky', bottom: 0, background: MX.paper, display: 'flex', gap: 8, flexWrap: 'wrap', padding: '12px 0 2px', marginTop: 8, borderTop: `1px solid ${MX.line}` }}>
            <button className="mx-btn ghost small" onClick={() => setT(resolveTheme(null))}>Reset to classic</button>
            {dirty && <button className="mx-btn ghost small" onClick={() => setT(saved)}>Undo changes</button>}
            <div style={{ flex: 1 }} />
            <button className="mx-btn ghost small" onClick={() => { setT(saved); setOpen(false) }}>Close</button>
            <button className="mx-btn gold" disabled={!dirty} onClick={save}>Save look</button>
          </div>
        </>
      )}
    </div>
  )
}

function Group({ title, children }) {
  return (
    <div style={{ borderTop: `1px solid ${MX.line}`, paddingTop: 12, marginTop: 14 }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  )
}

function ColorPick({ label, value, onChange }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 12, border: `1.5px solid ${MX.line}`, background: '#fffdf8', cursor: 'pointer' }}>
      <input type="color" value={value} onChange={e => onChange(e.target.value)}
        style={{ width: 34, height: 34, border: 0, padding: 0, background: 'none', borderRadius: 8, cursor: 'pointer' }} />
      <span style={{ fontWeight: 700, fontSize: 13 }}>{label}</span>
    </label>
  )
}

function EmojiPick({ label, value, options, onChange, allowNone }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontWeight: 700, fontSize: 13, flex: 1 }}>{label}</span>
        <input className="mx-field" value={value} maxLength={8} onChange={e => onChange(e.target.value.trim())}
          placeholder={allowNone ? 'none' : ''} aria-label={`${label} emoji`}
          style={{ width: 70, textAlign: 'center', padding: '6px 8px', fontSize: 20 }} />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {options.map(o => (
          <button key={o || 'none'} onClick={() => onChange(o)} title={o || 'No emoji'}
            style={{ width: 38, height: 38, borderRadius: 10, fontSize: o ? 20 : 11, fontWeight: 800, color: MX.muted,
              background: value === o ? '#fff' : 'transparent', border: `2px solid ${value === o ? MX.ink : MX.line}` }}>
            {o || 'none'}
          </button>
        ))}
      </div>
    </div>
  )
}

function WordField({ label, value, ph, onChange }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontWeight: 700, fontSize: 12 }}>
      {label}
      <input className="mx-field" value={value} placeholder={ph} maxLength={40} onChange={e => onChange(e.target.value)} style={{ padding: '8px 10px', fontSize: 15 }} />
    </label>
  )
}

// A mini guest phone, rendered with the draft theme.
function Preview({ t, coinName, title }) {
  const w = t.words
  return (
    <ThemeScope theme={t} style={{ background: 'var(--mx-bg)', borderRadius: 18, padding: 16, marginTop: 14 }}>
      <div style={{ textAlign: 'center', color: MX.onBg }}>
        <div style={{ color: MX.onBgMuted, fontSize: 12, fontWeight: 700 }}>{title} · preview</div>
        <div className="mx-stamp" style={{ color: MX.seal, background: '#fff', margin: '8px 0 6px', fontSize: 11 }}>{w.stamp}</div>
        <div className="mx-fd" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>{w.agent ? `${w.agent} ` : ''}Mom</div>
      </div>
      <div className="mx-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, marginTop: 12 }}>
        <Coin size={40} />
        <div>
          <div className="mx-label" style={{ fontSize: 10 }}>Your bank</div>
          <div className="mx-fd" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1 }}>3 <span style={{ fontSize: 14, color: MX.muted }}>{coinWord(3, coinName)}</span></div>
        </div>
      </div>
      <div className="mx-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, marginTop: 10 }}>
        <div style={{ width: 44, height: 32, borderRadius: 5, background: MX.paper2, position: 'relative', flexShrink: 0, boxShadow: `inset 0 0 0 2px ${MX.line}` }}>
          <div style={{ position: 'absolute', inset: 0, clipPath: 'polygon(0 0, 100% 0, 50% 60%)', background: MX.line }} />
          <div style={{ position: 'absolute', left: '50%', top: '52%', width: 18, height: 18, borderRadius: '50%', background: MX.seal,
            transform: 'translate(-50%,-50%)', display: 'grid', placeItems: 'center', fontSize: 10 }}>{t.sealEmoji}</div>
        </div>
        <div style={{ flex: 1 }}>
          <div className="mx-fd" style={{ fontWeight: 700, fontSize: 16 }}>{w.mission} #2 <span style={{ color: MX.seal, fontSize: 11 }}>· NEW</span></div>
          <div style={{ color: MX.muted, fontSize: 12 }}>Sealed — tap to open in private</div>
        </div>
      </div>
      <div className="mx-card" style={{ overflow: 'hidden', marginTop: 10 }}>
        <div className="mx-slip" style={{ padding: '10px 12px' }}>
          <div className="mx-label" style={{ fontSize: 10 }}>{w.mission} #1</div>
          <div className="mx-tw" style={{ fontSize: 17, lineHeight: '28px' }}>Get someone to say "cheers" without saying it first.</div>
        </div>
        <div style={{ padding: 10, display: 'flex', gap: 8 }}>
          <button className="mx-btn green small" style={{ flex: 1 }} tabIndex={-1}>✓ Done!</button>
          <button className="mx-btn gold small" style={{ flex: 1 }} tabIndex={-1}>{t.celebrate} Turn it in</button>
        </div>
      </div>
    </ThemeScope>
  )
}
