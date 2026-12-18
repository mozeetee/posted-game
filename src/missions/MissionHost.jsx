import { useEffect, useMemo, useState } from 'react'
import { MX, rpc, usePoll, coinWord, Coin, Page, agentLink, hostLink, sendLink, copyText, rememberGame, forgetGame } from './mxShared'
import { IDEA_GROUPS } from './ideas'
import ThemePanel from './ThemePanel'
import { resolveTheme } from './theme'

// The Game Master's dashboard for one game.
export default function MissionHost({ code, hostKey }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState('missions')
  const [toast, setToast] = useState('')
  const [nextFor, setNextFor] = useState(null)   // guest id → "What's next?" flow
  const [starting, setStarting] = useState(false) // start-the-game panel
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t) }, [])

  const load = async () => {
    try {
      const r = await rpc('mission_host_get', { p_code: code, p_key: hostKey })
      setD(r); setErr('')
    } catch (e) { setErr(e.message) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => { if (d) rememberGame({ code, key: hostKey, title: d.game.title }) }, [d?.game?.title])
  usePoll(load, 5000)

  const flash = (t) => { setToast(t); clearTimeout(flash.t); flash.t = setTimeout(() => setToast(''), 2200) }
  const call = async (name, args = {}) => {
    try { const r = await rpc(name, { p_code: code, p_key: hostKey, ...args }); await load(); return r }
    catch (e) { flash('⚠️ ' + e.message); throw e }
  }

  if (err && !d) return <Page dark><div style={{ color: MX.onBg, textAlign: 'center', paddingTop: 80, fontWeight: 700 }}>{err}</div></Page>
  if (!d) return <Page dark><div style={{ color: MX.onBgMuted, textAlign: 'center', paddingTop: 80 }}>Opening the vault…</div></Page>

  const { game, guests, slips } = d
  // After a mission is approved: if that guest now has nothing left to do,
  // jump straight to "What's next?" for them.
  const afterApprove = (s) => {
    if (game.status !== 'live' || !s.guest_id) return
    const left = slips.some(x => x.guest_id === s.guest_id && x.id !== s.id && x.status !== 'done')
    if (!left) setNextFor(s.guest_id)
  }
  const endNow = async () => {
    if (!confirm('End the game now and show the final standings to everyone?')) return
    await call('mission_save_game', { p_patch: { status: 'ended' } })
    setNextFor(null)
    flash('Game over — standings are up 🏆')
  }
  const idle = game.status === 'live' ? idleGuests(guests, slips) : []
  const ctx = { code, hostKey, game, guests, slips, call, flash, reload: load, afterApprove, setNextFor, endNow, setTab }
  const inbox = slips.filter(s => s.status === 'claimed')
  const status = {
    setup: { label: 'Getting ready', color: MX.muted, next: 'live', btn: '▶ Start the game', hint: 'Guests can see their links but not their missions yet.' },
    live: { label: 'Game is live', color: MX.green, next: 'ended', btn: '■ End the game', hint: 'Guests can see their missions and turn them in.' },
    ended: { label: 'Game over', color: MX.seal, next: 'live', btn: '↺ Reopen', hint: 'Final standings are showing on everyone’s page.' },
  }[game.status]

  const tabs = [
    ['inbox', inbox.length ? `🔴 Inbox ${inbox.length}` : 'Inbox'],
    ['missions', 'Missions'],
    ['guests', 'Guests'],
    ['vault', 'Bank'],
    ['settings', 'Settings'],
  ]

  return (
    <Page max={720} theme={game.theme}>
      <div style={{ background: MX.night, color: MX.onBg, borderRadius: 20, padding: '18px 18px 0', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div className="mx-label" style={{ color: MX.onBgMuted }}>{resolveTheme(game.theme).words.gm} · {code}</div>
            <div className="mx-fd" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15 }}>{game.title}</div>
            <div style={{ fontSize: 13, color: MX.onBgMuted, marginTop: 4 }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: status.color === MX.muted ? MX.onBgMuted : status.color, marginRight: 6 }} />
              <b>{status.label}</b> — {status.hint}
            </div>
          </div>
          <button className={`mx-btn ${game.status === 'live' ? 'seal' : 'gold'}`}
            onClick={async () => {
              if (game.status === 'setup') return setStarting(true)
              if (game.status === 'live') return endNow()
              await call('mission_save_game', { p_patch: { status: 'live' } })
              flash('Reopened — missions can be turned in again')
            }}>{status.btn}</button>
        </div>
        {game.status === 'live' && (
          <div style={{ marginTop: 12, fontSize: 14, color: MX.onBgMuted, fontWeight: 700 }}>
            ⏰ {game.ends_at
              ? <>Ends {fmtWhen(game.ends_at)} · <span style={{ color: MX.gold }}>{timeLeft(game.ends_at)}</span></>
              : <>No end time — you'll end it yourself. <button onClick={() => setTab('settings')} style={{ background: 'none', border: 0, color: MX.onBg, fontWeight: 800, padding: 0, textDecoration: 'underline' }}>Set one</button></>}
          </div>
        )}
        <div style={{ display: 'flex', gap: 2, overflowX: 'auto', margin: '16px -8px 0' }}>
          {tabs.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              flex: '1 0 auto', border: 0, padding: '10px 9px', borderRadius: '12px 12px 0 0', fontWeight: 800, fontSize: 13.5, whiteSpace: 'nowrap',
              background: tab === k ? MX.paper2 : 'transparent', color: tab === k ? MX.ink : MX.onBgMuted,
            }}>{l}</button>
          ))}
        </div>
      </div>

      {idle.length > 0 && <IdleAlert idle={idle} {...ctx} />}

      {tab === 'inbox' && <Inbox {...ctx} />}
      {tab === 'missions' && <Missions {...ctx} />}
      {tab === 'guests' && <Guests {...ctx} />}
      {tab === 'vault' && <Vault {...ctx} />}
      {tab === 'settings' && <Settings {...ctx} />}

      {nextFor && guests.some(g => g.id === nextFor) && game.status === 'live' && (
        <NextMission guest={guests.find(g => g.id === nextFor)} {...ctx} onClose={() => setNextFor(null)} />
      )}
      {starting && <StartGame {...ctx} onClose={() => setStarting(false)} />}

      {toast && (
        <div style={{ position: 'fixed', left: 0, right: 0, top: 16, display: 'flex', justifyContent: 'center', zIndex: 50, pointerEvents: 'none', padding: '0 16px' }}>
          <div className="mx-pop" style={{ background: MX.night, color: MX.onBg, padding: '12px 18px', borderRadius: 14, fontWeight: 800,
            boxShadow: '0 8px 30px rgba(0,0,0,.3)', textAlign: 'center' }}>{toast}</div>
        </div>
      )}
    </Page>
  )
}

const nameOf = (guests, id) => guests.find(g => g.id === id)?.name || 'Unassigned'

// Guests with nothing left to do: every mission they have is done (or they have none).
function idleGuests(guests, slips) {
  return guests.filter(g => !slips.some(s => s.guest_id === g.id && s.status !== 'done'))
}

export function fmtWhen(iso) {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
export function timeLeft(iso) {
  const ms = new Date(iso) - Date.now()
  if (ms <= 0) return 'ending now'
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return (d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`) + ' left'
}
// ISO ⇄ the value an <input type="datetime-local"> wants (local time, no zone)
const toLocalInput = (iso) => { if (!iso) return ''; const x = new Date(iso); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }
const fromLocalInput = (v) => v ? new Date(v).toISOString() : ''
function defaultEnd() { // next Sunday 7pm — a typical weekend wrap-up
  const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); d.setHours(19, 0, 0, 0); return d.toISOString()
}

function Modal({ children, onClose }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(16,22,40,.6)', zIndex: 40,
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 12 }}>
      <div className="mx-card mx-pop" onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto', padding: 20, marginBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        {children}
      </div>
    </div>
  )
}

// ── Can't-miss alert: someone has nothing to do ─────────────────────────
function IdleAlert({ idle, slips, setNextFor, endNow }) {
  const pile = slips.filter(s => !s.guest_id).length
  return (
    <div className="mx-card" style={{ padding: 16, marginBottom: 14, background: '#fff4e0', boxShadow: `inset 0 0 0 2px ${MX.gold}, 0 8px 24px rgba(16,24,48,.10)` }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <div style={{ fontSize: 24, lineHeight: 1 }}>⚠️</div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>
            {idle.length === 1 ? `${idle[0].name} has no mission right now` : `${idle.length} players have no mission right now`}
          </div>
          <div style={{ color: MX.muted, fontSize: 14, marginTop: 2 }}>
            Give them a new one so they stay in the game{pile ? ` — you have ${pile} unassigned in your pile` : ''}, or end the game.
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {idle.map(g => (
          <button key={g.id} className="mx-btn gold small" onClick={() => setNextFor(g.id)}>Give {g.name} a mission →</button>
        ))}
        <button className="mx-btn ghost small" style={{ color: MX.seal }} onClick={endNow}>End the game</button>
      </div>
    </div>
  )
}

// ── "What's next for Mom?" ──────────────────────────────────────────────
function NextMission({ guest, slips, guests, game, call, flash, endNow, onClose }) {
  const pile = slips.filter(s => !s.guest_id)
  const [text, setText] = useState('')
  const [coins, setCoins] = useState(1)
  const [busy, setBusy] = useState(false)
  const used = new Set(slips.map(s => s.body.trim().toLowerCase()))
  const fresh = IDEA_GROUPS.flatMap(g => g.ideas).filter(i => !used.has(i.toLowerCase()))
  const done = slips.filter(s => s.guest_id === guest.id && s.status === 'done').length
  const stillIdle = idleGuests(guests, slips).filter(g => g.id !== guest.id)

  const finish = (msg) => {
    flash(msg)
    onClose()
  }
  const give = async (s) => {
    setBusy(true)
    try { await call('mission_save_slip', { p_id: s.id, p_body: s.body, p_coins: s.coins, p_guest: guest.id }); finish(`New mission sent to ${guest.name} ✉️`) }
    finally { setBusy(false) }
  }
  const write = async () => {
    if (!text.trim()) return
    setBusy(true)
    try { await call('mission_add_slips', { p_bodies: [text.trim()], p_coins: coins, p_guest: guest.id }); finish(`New mission sent to ${guest.name} ✉️`) }
    finally { setBusy(false) }
  }

  return (
    <Modal onClose={onClose}>
      <div className="mx-label">What's next?</div>
      <div className="mx-fd" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.15, margin: '4px 0 6px' }}>
        {guest.name} is out of missions
      </div>
      <div style={{ color: MX.muted, fontSize: 14, marginBottom: 14 }}>
        They've finished {done} mission{done === 1 ? '' : 's'}. Hand them another so they stay in the game — it shows up on their phone right away.
      </div>

      {pile.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>From your pile ({pile.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pile.slice(0, 6).map(s => (
              <button key={s.id} disabled={busy} onClick={() => give(s)}
                style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', border: `1.5px solid ${MX.line}`, background: '#fffdf8', borderRadius: 12, padding: '10px 12px', color: MX.ink }}>
                <span className="mx-tw" style={{ flex: 1, fontSize: 15 }}>{s.body}</span>
                <span style={{ fontWeight: 800, whiteSpace: 'nowrap', fontSize: 13 }}>+{s.coins} · Give →</span>
              </button>
            ))}
            {pile.length > 6 && <div style={{ color: MX.muted, fontSize: 13 }}>…and {pile.length - 6} more on the Missions tab.</div>}
          </div>
        </div>
      )}

      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>{pile.length ? 'Or write a new one' : 'Write a new one'}</div>
      <textarea className="mx-field mx-tw" rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={`A fresh mission for ${guest.name}…`} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <Stepper value={coins} onChange={setCoins} />
        {fresh.length > 0 && (
          <button className="mx-btn ghost small" onClick={() => setText(fresh[Math.floor(Math.random() * fresh.length)])}>🎲 Surprise me</button>
        )}
        <div style={{ flex: 1 }} />
        <button className="mx-btn gold" disabled={busy || !text.trim()} onClick={write}>Send to {guest.name}</button>
      </div>

      <div style={{ borderTop: `1px solid ${MX.line}`, marginTop: 18, paddingTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="mx-btn ghost small" style={{ color: MX.seal }} onClick={endNow}>Wrapping up? End the game</button>
        <div style={{ flex: 1 }} />
        <button className="mx-btn ghost small" onClick={onClose}>Decide later</button>
      </div>
      {stillIdle.length > 0 && (
        <div style={{ color: MX.muted, fontSize: 13, marginTop: 10 }}>Also waiting: {stillIdle.map(g => g.name).join(', ')}</div>
      )}
    </Modal>
  )
}

// ── Start the game: pick how it ends ────────────────────────────────────
function StartGame({ guests, slips, call, flash, onClose }) {
  const [mode, setMode] = useState('time')
  const [when, setWhen] = useState(toLocalInput(defaultEnd()))
  const [busy, setBusy] = useState(false)
  const empty = idleGuests(guests, slips)
  const past = mode === 'time' && when && new Date(when) <= new Date()
  const start = async () => {
    setBusy(true)
    try {
      await call('mission_save_game', { p_patch: { status: 'live', ends_at: mode === 'time' ? fromLocalInput(when) : '' } })
      flash('Game on! Missions are visible 🤫'); onClose()
    } finally { setBusy(false) }
  }
  return (
    <Modal onClose={onClose}>
      <div className="mx-fd" style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Start the game</div>
      <div style={{ color: MX.muted, fontSize: 14, marginBottom: 14 }}>Guests will see their missions the moment you start.</div>

      {guests.length === 0 && <div style={{ color: MX.seal, fontWeight: 700, marginBottom: 12 }}>You haven't added any guests yet.</div>}
      {guests.length > 0 && empty.length > 0 && (
        <div style={{ background: '#fff4e0', borderRadius: 12, padding: '10px 12px', fontSize: 14, marginBottom: 14 }}>
          ⚠️ <b>{empty.map(g => g.name).join(', ')}</b> {empty.length === 1 ? "doesn't" : "don't"} have a mission yet. You can start anyway and give them one after.
        </div>
      )}

      <div style={{ fontWeight: 800, marginBottom: 8 }}>When does the game end?</div>
      {[['time', 'At a set time', 'It ends on its own — no more turn-ins, final standings go up.'],
        ['manual', "I'll end it myself", 'Tap “End the game” whenever you’re ready.']].map(([k, l, d]) => (
        <label key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, marginBottom: 8, cursor: 'pointer',
          border: `2px solid ${mode === k ? MX.gold : MX.line}`, background: mode === k ? '#fffaf0' : 'transparent' }}>
          <input type="radio" checked={mode === k} onChange={() => setMode(k)} style={{ marginTop: 3 }} />
          <div><div style={{ fontWeight: 800 }}>{l}</div><div style={{ color: MX.muted, fontSize: 13 }}>{d}</div></div>
        </label>
      ))}
      {mode === 'time' && (
        <input type="datetime-local" className="mx-field" value={when} onChange={e => setWhen(e.target.value)} style={{ marginTop: 2 }} />
      )}
      {past && <div style={{ color: MX.seal, fontWeight: 700, fontSize: 13, marginTop: 6 }}>That time has already passed — pick a later one.</div>}
      <div style={{ color: MX.muted, fontSize: 13, marginTop: 8 }}>You can always change this in Settings, or end early.</div>

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button className="mx-btn ghost" style={{ flex: 1 }} onClick={onClose}>Not yet</button>
        <button className="mx-btn gold" style={{ flex: 2 }} disabled={busy || past || (mode === 'time' && !when)} onClick={start}>▶ Start the game</button>
      </div>
    </Modal>
  )
}
function scores(guests, slips) {
  return guests.map(g => {
    const mine = slips.filter(s => s.guest_id === g.id)
    const done = mine.filter(s => s.status === 'done')
    return { ...g, total: mine.length, opened: mine.filter(s => s.opened_at).length, done: done.length,
      coins: g.bonus + done.reduce((a, s) => a + s.coins, 0) }
  }).sort((a, b) => b.coins - a.coins || a.name.localeCompare(b.name))
}

function Section({ title, children, right }) {
  return (
    <div className="mx-card" style={{ padding: 18, marginBottom: 14 }}>
      {(title || right) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div className="mx-label" style={{ flex: 1 }}>{title}</div>{right}
        </div>
      )}
      {children}
    </div>
  )
}

function Stepper({ value, onChange, min = 0 }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button className="mx-btn ghost small" style={{ padding: '6px 10px' }} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 40, justifyContent: 'center', fontWeight: 800 }}><Coin size={18} />{value}</span>
      <button className="mx-btn ghost small" style={{ padding: '6px 10px' }} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

// ── Inbox: guests who say they pulled it off ────────────────────────────
function Inbox({ guests, slips, game, call, flash, afterApprove }) {
  const claimed = slips.filter(s => s.status === 'claimed').sort((a, b) => (a.claimed_at || '').localeCompare(b.claimed_at || ''))
  const recent = slips.filter(s => s.status === 'done').sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).slice(0, 8)
  const cn = game.coin_name
  return (
    <>
      <Section title="Waiting for your OK">
        {claimed.length === 0 && <div style={{ color: MX.muted }}>Nothing to check right now. When someone taps “Mission accomplished”, it shows up here.</div>}
        {claimed.map(s => (
          <div key={s.id} className="mx-pop" style={{ borderTop: `1px solid ${MX.line}`, padding: '14px 0' }}>
            <div style={{ fontWeight: 800, fontSize: 17 }}>{nameOf(guests, s.guest_id)} <span style={{ color: MX.muted, fontWeight: 600 }}>says they did it</span></div>
            <div className="mx-tw" style={{ fontSize: 16, margin: '6px 0' }}>{s.body}</div>
            {s.note && <div style={{ background: '#fff', borderRadius: 10, padding: '8px 12px', fontSize: 15, marginBottom: 8 }}>“{s.note}”</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="mx-btn ghost" style={{ flex: 1 }} onClick={async () => { await call('mission_review', { p_id: s.id, p_approve: false }); flash('Sent back — they’ll see “not quite yet”') }}>Not yet</button>
              <button className="mx-btn green" style={{ flex: 2 }} onClick={async () => { await call('mission_review', { p_id: s.id, p_approve: true }); flash(`+${s.coins} ${coinWord(s.coins, cn)} to ${nameOf(guests, s.guest_id)} 🪙`); afterApprove(s) }}>
                Approve · +{s.coins} {coinWord(s.coins, cn)}
              </button>
            </div>
          </div>
        ))}
      </Section>
      {recent.length > 0 && (
        <Section title="Recently paid out">
          {recent.map(s => (
            <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', borderTop: `1px solid ${MX.line}`, padding: '10px 0' }}>
              <div style={{ flex: 1, fontSize: 14 }}><b>{nameOf(guests, s.guest_id)}</b> · <span className="mx-tw">{s.body}</span></div>
              <span style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>+{s.coins}</span>
              <button className="mx-btn ghost small" onClick={() => call('mission_review', { p_id: s.id, p_approve: false })}>Undo</button>
            </div>
          ))}
        </Section>
      )}
    </>
  )
}

// ── Missions: write, assign, deal ───────────────────────────────────────
function Missions({ guests, slips, game, call, flash, afterApprove }) {
  const [text, setText] = useState('')
  const [coins, setCoins] = useState(1)
  const [assign, setAssign] = useState('')
  const [ideas, setIdeas] = useState(false)
  const [filter, setFilter] = useState('all')
  const unassigned = slips.filter(s => !s.guest_id).length
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const used = useMemo(() => new Set(slips.map(s => s.body.trim().toLowerCase())), [slips])

  const add = async () => {
    if (!lines.length) return
    await call('mission_add_slips', { p_bodies: lines, p_coins: coins, p_guest: assign || null })
    setText('')
    flash(lines.length === 1 ? 'Mission added ✉️' : `${lines.length} missions added ✉️`)
  }
  const shown = slips.filter(s => filter === 'all' ? true : filter === 'none' ? !s.guest_id : s.guest_id === filter)

  return (
    <>
      <Section title="Write a mission" right={<button className="mx-btn ghost small" onClick={() => setIdeas(!ideas)}>{ideas ? 'Close ideas' : '💡 Idea bank'}</button>}>
        <textarea className="mx-field mx-tw" rows={3} value={text} onChange={e => setText(e.target.value)}
          style={{ fontSize: 17, lineHeight: 1.45 }}
          placeholder={'Get someone to say "cheers" without saying it first.\n(Tip: put one mission per line to add a bunch at once)'} />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>Worth</span>
          <Stepper value={coins} onChange={setCoins} />
          <select className="mx-field" style={{ width: 'auto', flex: 1, minWidth: 150, padding: '9px 12px' }} value={assign} onChange={e => setAssign(e.target.value)}>
            <option value="">Don't assign yet (deal later)</option>
            {guests.map(g => <option key={g.id} value={g.id}>Give to {g.name}</option>)}
          </select>
          <button className="mx-btn gold" disabled={!lines.length} onClick={add}>
            Add{lines.length > 1 ? ` ${lines.length}` : ''}
          </button>
        </div>
        {ideas && (
          <div style={{ marginTop: 14, borderTop: `1px solid ${MX.line}`, paddingTop: 10, maxHeight: 360, overflowY: 'auto' }}>
            <div style={{ color: MX.muted, fontSize: 13, marginBottom: 6 }}>Tap an idea to drop it in the box — then tweak it to fit your crew.</div>
            {IDEA_GROUPS.map(g => (
              <div key={g.label} style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 800, fontSize: 13, margin: '8px 0 6px' }}>{g.label}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {g.ideas.map(idea => {
                    const isUsed = used.has(idea.toLowerCase())
                    return (
                      <button key={idea} disabled={isUsed} onClick={() => setText(t => (t.trim() ? t.trim() + '\n' : '') + idea)}
                        style={{ border: `1.5px solid ${MX.line}`, background: '#fffdf8', borderRadius: 10, padding: '6px 10px',
                          fontSize: 13, textAlign: 'left', color: MX.ink, textDecoration: isUsed ? 'line-through' : 'none' }}>
                        {idea}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={`All missions · ${slips.length}`} right={
        <button className="mx-btn small" disabled={!unassigned || !guests.length} title={!guests.length ? 'Add guests first' : ''}
          onClick={async () => { const n = await call('mission_deal'); flash(`Dealt ${n} mission${n === 1 ? '' : 's'} 🃏`) }}>
          🃏 Deal {unassigned || ''} unassigned
        </button>}>
        {!guests.length && slips.length > 0 && (
          <div style={{ color: MX.muted, fontSize: 14, marginBottom: 10 }}>Add your guests on the Guests tab, then deal these out (shuffled, evenly).</div>
        )}
        {slips.length > 0 && (
          <select className="mx-field" style={{ padding: '9px 12px', marginBottom: 6 }} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">Show everyone's missions</option>
            <option value="none">Unassigned only ({unassigned})</option>
            {guests.map(g => <option key={g.id} value={g.id}>{g.name}'s missions ({slips.filter(s => s.guest_id === g.id).length})</option>)}
          </select>
        )}
        {slips.length === 0 && <div style={{ color: MX.muted }}>No missions yet. Write one above or grab some from the idea bank.</div>}
        {shown.map(s => <SlipRow key={s.id} s={s} guests={guests} game={game} call={call} afterApprove={afterApprove} />)}
      </Section>
    </>
  )
}

const STATUS = (s) => !s.guest_id ? ['Unassigned', MX.muted]
  : s.status === 'done' ? ['Complete', MX.green]
  : s.status === 'claimed' ? ['Turned in', MX.goldDeep]
  : s.bounced ? ['Sent back', MX.seal]
  : s.opened_at ? ['Opened', MX.night] : ['Sealed', MX.muted]

function SlipRow({ s, guests, call, afterApprove }) {
  const [edit, setEdit] = useState(false)
  const [body, setBody] = useState(s.body)
  const [del, setDel] = useState(false)
  const [label, color] = STATUS(s)
  const save = (patch) => call('mission_save_slip', {
    p_id: s.id, p_body: patch.body ?? s.body, p_coins: patch.coins ?? s.coins,
    p_guest: patch.guest !== undefined ? patch.guest : (s.guest_id || ''),
  })
  return (
    <div style={{ borderTop: `1px solid ${MX.line}`, padding: '12px 0' }}>
      {edit ? (
        <div style={{ display: 'flex', gap: 8, flexDirection: 'column' }}>
          <textarea className="mx-field mx-tw" rows={2} value={body} onChange={e => setBody(e.target.value)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="mx-btn ghost small" onClick={() => { setBody(s.body); setEdit(false) }}>Cancel</button>
            <button className="mx-btn small" onClick={async () => { await save({ body }); setEdit(false) }}>Save</button>
          </div>
        </div>
      ) : (
        <div className="mx-tw" style={{ fontSize: 16, lineHeight: 1.4, cursor: 'text' }} onClick={() => { setBody(s.body); setEdit(true) }}>{s.body}</div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <span className="mx-stamp" style={{ color, fontSize: 11, transform: 'none', padding: '1px 6px' }}>{label.toUpperCase()}</span>
        <select className="mx-field" style={{ width: 'auto', padding: '6px 10px', fontSize: 14 }} value={s.guest_id || ''}
          onChange={e => {
            if (s.status !== 'open' && !confirm('Moving it resets this mission (and any coins it earned). Continue?')) return
            save({ guest: e.target.value })
          }}>
          <option value="">Unassigned</option>
          {guests.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <Stepper value={s.coins} onChange={v => save({ coins: v })} />
        <div style={{ flex: 1 }} />
        {s.guest_id && s.status !== 'done' && (
          <button className="mx-btn green small" title="Award it (e.g. they redeemed it in person)" onClick={async () => { await call('mission_review', { p_id: s.id, p_approve: true }); afterApprove(s) }}>Award</button>
        )}
        {s.status === 'done' && <button className="mx-btn ghost small" onClick={() => call('mission_review', { p_id: s.id, p_approve: false })}>Undo</button>}
        {del ? (
          <>
            <button className="mx-btn seal small" onClick={() => call('mission_delete_slip', { p_id: s.id })}>Delete it</button>
            <button className="mx-btn ghost small" onClick={() => setDel(false)}>Keep</button>
          </>
        ) : <button className="mx-btn ghost small" onClick={() => setDel(true)}>🗑</button>}
      </div>
    </div>
  )
}

// ── Guests: add people, text them their private links ───────────────────
function Guests({ code, guests, slips, game, call, flash }) {
  const [names, setNames] = useState('')
  const list = names.split(/\n|,/).map(n => n.trim()).filter(Boolean)
  const stats = scores(guests, slips)
  const byId = Object.fromEntries(stats.map(s => [s.id, s]))

  const send = async (g) => {
    const how = await sendLink({
      text: `🤫 TOP SECRET — ${g.name}, you've been given secret missions for ${game.title}. Open this in private and don't let anyone see:`,
      url: agentLink(code, g.key),
    })
    if (how === 'copied') flash(`Copied ${g.name}'s message — paste it in a text`)
  }

  return (
    <>
      <Section title="Add guests">
        <textarea className="mx-field" rows={3} value={names} onChange={e => setNames(e.target.value)}
          placeholder={'One name per line (or separated by commas)\nMom\nDad\nUncle Joe'} />
        <button className="mx-btn gold" style={{ marginTop: 10 }} disabled={!list.length}
          onClick={async () => { await call('mission_add_guests', { p_names: list }); setNames(''); flash(`Added ${list.length} guest${list.length === 1 ? '' : 's'}`) }}>
          Add {list.length || ''} guest{list.length === 1 ? '' : 's'}
        </button>
      </Section>

      <Section title={`Guests · ${guests.length}`}>
        {guests.length === 0 && <div style={{ color: MX.muted }}>No guests yet.</div>}
        {guests.length > 0 && (
          <div style={{ color: MX.muted, fontSize: 14, marginBottom: 6 }}>
            Tap <b>Send</b> to text each person their own private link. Each link only shows <i>that</i> person's missions.
          </div>
        )}
        {guests.map(g => <GuestRow key={g.id} g={g} st={byId[g.id]} code={code} game={game} call={call} flash={flash} onSend={() => send(g)} />)}
      </Section>
    </>
  )
}

function GuestRow({ g, st, code, game, call, flash, onSend }) {
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(g.name)
  const [del, setDel] = useState(false)
  const seen = g.last_seen ? 'Opened their link' : 'Hasn’t opened their link yet'
  return (
    <div style={{ borderTop: `1px solid ${MX.line}`, padding: '12px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160 }}>
          {edit ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="mx-field" style={{ padding: '6px 10px' }} value={name} onChange={e => setName(e.target.value)} />
              <button className="mx-btn small" onClick={async () => { await call('mission_update_guest', { p_guest: g.id, p_name: name, p_bonus_delta: 0 }); setEdit(false) }}>Save</button>
            </div>
          ) : (
            <div style={{ fontWeight: 800, fontSize: 17, cursor: 'text' }} onClick={() => { setName(g.name); setEdit(true) }}>{g.name}</div>
          )}
          <div style={{ fontSize: 13, color: MX.muted }}>
            {st.total} mission{st.total === 1 ? '' : 's'} · {st.opened} opened · {st.coins} {coinWord(st.coins, game.coin_name)} ·{' '}
            <span style={{ color: g.last_seen ? MX.green : MX.muted }}>{seen}</span>
          </div>
        </div>
        <button className="mx-btn gold small" onClick={onSend}>✉️ Send</button>
        <button className="mx-btn ghost small" onClick={async () => { await copyText(agentLink(code, g.key)); flash('Link copied') }}>Copy link</button>
        <a className="mx-btn ghost small" href={agentLink(code, g.key)} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Peek</a>
        {del ? (
          <>
            <button className="mx-btn seal small" onClick={() => call('mission_remove_guest', { p_guest: g.id })}>Remove</button>
            <button className="mx-btn ghost small" onClick={() => setDel(false)}>Keep</button>
          </>
        ) : <button className="mx-btn ghost small" title="Remove guest" onClick={() => setDel(true)}>🗑</button>}
      </div>
    </div>
  )
}

// ── Bank: standings + bonus coins ───────────────────────────────────────
function Vault({ guests, slips, game, call }) {
  const st = scores(guests, slips)
  return (
    <Section title="Standings">
      {st.length === 0 && <div style={{ color: MX.muted }}>Add guests to see the standings.</div>}
      {st.map((g, i) => (
        <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: i ? `1px solid ${MX.line}` : 0, padding: '12px 0' }}>
          <div style={{ width: 26, fontWeight: 800, color: MX.muted }}>{i === 0 && g.coins > 0 ? '👑' : i + 1}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800 }}>{g.name}</div>
            <div style={{ fontSize: 13, color: MX.muted }}>{g.done}/{g.total} missions{g.bonus ? ` · ${g.bonus > 0 ? '+' : ''}${g.bonus} bonus` : ''}</div>
          </div>
          <button className="mx-btn ghost small" title="Take a coin" onClick={() => call('mission_update_guest', { p_guest: g.id, p_name: null, p_bonus_delta: -1 })}>−1</button>
          <span className="mx-fd" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 22, fontWeight: 700, minWidth: 64, justifyContent: 'center' }}>
            <Coin size={24} />{g.coins}
          </span>
          <button className="mx-btn ghost small" title="Bonus coin" onClick={() => call('mission_update_guest', { p_guest: g.id, p_name: null, p_bonus_delta: 1 })}>+1</button>
        </div>
      ))}
      {st.length > 0 && <div style={{ color: MX.muted, fontSize: 13, marginTop: 8 }}>Use −1 / +1 for bonus coins, penalties, or anything off-script.</div>}
    </Section>
  )
}

// ── Settings: name, coin name, message, replay, delete ──────────────────
function EndTime({ game, call, flash, endNow }) {
  const [when, setWhen] = useState(toLocalInput(game.ends_at))
  useEffect(() => { setWhen(toLocalInput(game.ends_at)) }, [game.ends_at])
  const changed = when !== toLocalInput(game.ends_at)
  const past = when && new Date(when) <= new Date()
  return (
    <Section title="When the game ends">
      {game.status === 'ended' ? (
        <div style={{ color: MX.muted }}>The game is over. Reopen it from the top to keep playing.</div>
      ) : (
        <>
          <div style={{ color: MX.muted, fontSize: 14, marginBottom: 10 }}>
            {game.ends_at ? <>Ends <b style={{ color: MX.ink }}>{fmtWhen(game.ends_at)}</b> ({timeLeft(game.ends_at)}). At that time turn-ins close and final standings go up.</>
              : 'No end time set — the game runs until you end it.'}
          </div>
          <input type="datetime-local" className="mx-field" value={when} onChange={e => setWhen(e.target.value)} />
          {past && changed && <div style={{ color: MX.seal, fontWeight: 700, fontSize: 13, marginTop: 6 }}>That time has already passed.</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button className="mx-btn small" disabled={!changed || !when || past}
              onClick={async () => { await call('mission_save_game', { p_patch: { ends_at: fromLocalInput(when) } }); flash('End time saved ⏰') }}>Save end time</button>
            {game.ends_at && <button className="mx-btn ghost small" onClick={async () => { await call('mission_save_game', { p_patch: { ends_at: '' } }); flash("No end time — you'll end it yourself") }}>No end time</button>}
            {game.status === 'live' && <button className="mx-btn seal small" onClick={endNow}>End the game now</button>}
          </div>
        </>
      )}
    </Section>
  )
}

function Settings({ code, hostKey, game, guests, call, flash, endNow }) {
  const [f, setF] = useState({ title: game.title, coin_name: game.coin_name, welcome: game.welcome, show_board: game.show_board })
  const [copyGuests, setCopyGuests] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [delStep, setDelStep] = useState(0)
  const dirty = f.title !== game.title || f.coin_name !== game.coin_name || f.welcome !== game.welcome || f.show_board !== game.show_board

  return (
    <>
      <ThemePanel game={game} call={call} flash={flash} />

      <Section title="Game details">
        <label style={{ fontWeight: 700, fontSize: 14 }}>Game name</label>
        <input className="mx-field" style={{ margin: '6px 0 12px' }} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <label style={{ fontWeight: 700, fontSize: 14 }}>What are the coins called?</label>
        <input className="mx-field" style={{ margin: '6px 0 12px' }} value={f.coin_name} placeholder="coins, candy canes, gold stars…" onChange={e => setF({ ...f, coin_name: e.target.value })} />
        <label style={{ fontWeight: 700, fontSize: 14 }}>Message to every agent (optional)</label>
        <textarea className="mx-field mx-tw" rows={3} style={{ margin: '6px 0 12px' }} value={f.welcome}
          placeholder="Rules, deadline, prizes… e.g. “All missions must be turned in by Sunday brunch!”" onChange={e => setF({ ...f, welcome: e.target.value })} />
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 700 }}>
          <input type="checkbox" checked={f.show_board} onChange={e => setF({ ...f, show_board: e.target.checked })} />
          Let guests see the standings during the game
        </label>
        <div style={{ color: MX.muted, fontSize: 13, margin: '4px 0 0 26px' }}>Turn off to keep everyone guessing — standings always show once the game ends.</div>
        <button className="mx-btn" style={{ marginTop: 14 }} disabled={!dirty}
          onClick={async () => { await call('mission_save_game', { p_patch: f }); flash('Saved') }}>Save changes</button>
      </Section>

      <EndTime game={game} call={call} flash={flash} endNow={endNow} />

      <Section title="Your Game Master link">
        <div style={{ color: MX.muted, fontSize: 14, marginBottom: 10 }}>
          This link is your key to this game — save it somewhere (or text it to yourself) so you can get back in from any phone.
        </div>
        <button className="mx-btn ghost" onClick={async () => { await copyText(hostLink(code, hostKey)); flash('Game Master link copied') }}>Copy my Game Master link</button>
      </Section>

      <Section title="Play again with a new group">
        <div style={{ color: MX.muted, fontSize: 14, marginBottom: 10 }}>
          Starts a fresh game with all these missions copied over (un-dealt, no coins). Edit them for the new crowd.
        </div>
        <input className="mx-field" value={newTitle} placeholder="New game name, e.g. New Year's Eve" onChange={e => setNewTitle(e.target.value)} />
        {guests.length > 0 && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0 0', fontSize: 14, fontWeight: 700 }}>
            <input type="checkbox" checked={copyGuests} onChange={e => setCopyGuests(e.target.checked)} /> Keep the same guest list
          </label>
        )}
        <button className="mx-btn gold" style={{ marginTop: 12 }} onClick={async () => {
          try {
            const r = await rpc('mission_create', { p_title: newTitle.trim() || `${game.title} (again)`, p_copy_from: code, p_copy_key: hostKey, p_copy_guests: copyGuests })
            rememberGame({ code: r.code, key: r.key, title: newTitle.trim() || `${game.title} (again)` })
            window.location.href = hostLink(r.code, r.key)
          } catch (e) { flash('⚠️ ' + e.message) }
        }}>Create the new game →</button>
      </Section>

      <Section title="Danger zone">
        {delStep === 0 && <button className="mx-btn ghost" style={{ color: MX.seal }} onClick={() => setDelStep(1)}>Delete this game…</button>}
        {delStep === 1 && (
          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>This permanently deletes the game, every mission, and all the coins. Guests' links stop working. This can't be undone.</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="mx-btn ghost" onClick={() => setDelStep(0)}>Keep it</button>
              <button className="mx-btn seal" onClick={async () => {
                await rpc('mission_delete_game', { p_code: code, p_key: hostKey })
                forgetGame(code); window.location.href = '/missions'
              }}>Yes, delete forever</button>
            </div>
          </div>
        )}
      </Section>
    </>
  )
}

