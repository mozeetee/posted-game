import { useEffect, useRef, useState } from 'react'
import { MX, rpc, usePoll, coinWord, Coin, Page, useTheme } from './mxShared'
import { resolveTheme } from './theme'
import { fmtWhen, timeLeft } from './MissionHost'

// One guest's private dossier: their bank, their sealed missions, and the
// leaderboard (if the Game Master shows it).
export default function MissionGuest({ code, agentKey }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [spin, setSpin] = useState(false)
  const lastCoins = useRef(null)

  const load = async () => {
    try {
      const r = await rpc('mission_guest_get', { p_code: code, p_key: agentKey })
      if (lastCoins.current !== null && r.me.coins > lastCoins.current) {
        setSpin(true); setTimeout(() => setSpin(false), 1100)
      }
      lastCoins.current = r.me.coins
      setD(r); setErr('')
    } catch (e) { setErr(e.message) }
  }
  useEffect(() => { load() }, [])
  usePoll(load, 8000)

  if (err && !d) return <Page dark><div style={{ color: MX.onBg, textAlign: 'center', paddingTop: 80, fontWeight: 700 }}>{err}</div></Page>
  if (!d) return <Page dark><div style={{ color: MX.onBgMuted, textAlign: 'center', paddingTop: 80 }}>Decrypting your dossier…</div></Page>

  const { game, me, slips, board } = d
  const cn = game.coin_name
  const done = slips.filter(s => s.status === 'done').length
  const allDone = game.status === 'live' && slips.length > 0 && slips.every(s => s.status === 'done')
  const w = resolveTheme(game.theme).words

  return (
    <Page dark theme={game.theme}>
      <div style={{ color: MX.onBg, textAlign: 'center', padding: '14px 0 18px' }}>
        <div style={{ color: MX.onBgMuted, fontWeight: 700, fontSize: 14 }}>{game.title}</div>
        <div className="mx-stamp" style={{ color: MX.seal, background: '#fff', margin: '10px 0 8px' }}>{w.stamp}</div>
        <h1 className="mx-fd" style={{ fontSize: 36, margin: 0, fontWeight: 700 }}>{w.agent ? `${w.agent} ` : ''}{me.name}</h1>
      </div>

      {/* Bank */}
      <div className="mx-card" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
        <Coin size={60} spin={spin} />
        <div style={{ flex: 1 }}>
          <div className="mx-label">Your bank</div>
          <div className="mx-fd" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.1 }}>
            {me.coins} <span style={{ fontSize: 20, color: MX.muted }}>{coinWord(me.coins, cn)}</span>
          </div>
          <div style={{ color: MX.muted, fontSize: 14, fontWeight: 700 }}>
            {done} of {slips.length || me.total} {w.mission.toLowerCase()}s complete{me.bonus ? ` · ${me.bonus > 0 ? '+' : ''}${me.bonus} bonus` : ''}
          </div>
        </div>
      </div>

      {game.status === 'live' && game.ends_at && (
        <div style={{ color: MX.onBgMuted, textAlign: 'center', fontWeight: 700, fontSize: 14, margin: '-4px 0 14px' }}>
          ⏰ Missions close {fmtWhen(game.ends_at)} · <span style={{ color: MX.gold }}>{timeLeft(game.ends_at)}</span>
        </div>
      )}

      {game.welcome && (
        <div className="mx-card mx-tw" style={{ padding: '14px 18px', marginBottom: 16, fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
          {game.welcome}
        </div>
      )}

      {game.status === 'setup' && (
        <div className="mx-card" style={{ padding: 22, textAlign: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 36 }}>✉️</div>
          <div className="mx-fd" style={{ fontSize: 22, fontWeight: 700, margin: '6px 0' }}>Your missions are being prepared</div>
          <div style={{ color: MX.muted }}>
            {me.total > 0 ? `${me.total} sealed mission${me.total === 1 ? ' is' : 's are'} waiting for you. ` : ''}
            They'll appear here the moment the game starts. Keep this link handy!
          </div>
        </div>
      )}

      {game.status === 'ended' && (
        <div className="mx-card" style={{ padding: 22, textAlign: 'center', marginBottom: 16, background: MX.gold }}>
          <div style={{ fontSize: 40 }}>🏆</div>
          <div className="mx-fd" style={{ fontSize: 24, fontWeight: 700, color: MX.night }}>Mission period over!</div>
          {board && board[0] && (
            <div style={{ fontWeight: 800, color: MX.night, marginTop: 4 }}>
              {winners(board)} {winners(board).includes('&') ? 'win' : 'wins'} with {board[0].coins} {coinWord(board[0].coins, cn)}
            </div>
          )}
        </div>
      )}

      {game.status !== 'setup' && (
        <>
          <div className="mx-label" style={{ color: MX.onBgMuted, margin: '6px 4px 10px' }}>Your {w.mission.toLowerCase()}s</div>
          {slips.length === 0 && (
            <div className="mx-card" style={{ padding: 20, color: MX.muted, textAlign: 'center', marginBottom: 12 }}>
              No missions yet — the {w.gm} is still dealing.
            </div>
          )}
          {allDone && (
            <div className="mx-card mx-pop" style={{ padding: 18, textAlign: 'center', marginBottom: 12, background: '#fff4e0' }}>
              <div style={{ fontSize: 30 }}>{resolveTheme(game.theme).celebrate}</div>
              <div className="mx-fd" style={{ fontSize: 20, fontWeight: 700 }}>All missions complete!</div>
              <div style={{ color: MX.muted, fontSize: 14 }}>The {w.gm} is cooking up your next one — it'll show up right here.</div>
            </div>
          )}
          {slips.map((s, i) => (
            <Slip key={s.id} n={i + 1} s={s} cn={cn} live={game.status === 'live'} code={code} agentKey={agentKey} onChange={load} />
          ))}
        </>
      )}

      {board && (
        <div className="mx-card" style={{ padding: 20, marginTop: 18 }}>
          <div className="mx-label" style={{ marginBottom: 8 }}>The vault · standings</div>
          {board.map((b, i) => (
            <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0',
              borderTop: i ? `1px solid ${MX.line}` : 0, fontWeight: b.id === me.id ? 800 : 600 }}>
              <div style={{ width: 24, color: MX.muted, fontWeight: 800 }}>{i === 0 && b.coins > 0 ? '👑' : i + 1}</div>
              <div style={{ flex: 1 }}>{b.name}{b.id === me.id ? ' (you)' : ''}</div>
              <div style={{ color: MX.muted, fontSize: 13 }}>{b.done} done</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 54, justifyContent: 'flex-end' }}>
                <Coin size={20} /> {b.coins}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ color: MX.onBgMuted, fontSize: 12, textAlign: 'center', marginTop: 22 }}>
        This link is yours alone — don't share it, or your cover is blown. 🤫
      </div>
    </Page>
  )
}

function winners(board) {
  const top = board[0].coins
  return board.filter(b => b.coins === top).map(b => b.name).join(' & ')
}

function Slip({ n, s, cn, live, code, agentKey, onChange }) {
  const t = useTheme(), w = t.words
  const [peek, setPeek] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const open = async () => {
    setPeek(true)
    if (!s.opened) { try { await rpc('mission_open', { p_code: code, p_key: agentKey, p_id: s.id }) } catch {} }
  }
  const claim = async () => {
    setBusy(true); setErr('')
    try {
      await rpc('mission_claim', { p_code: code, p_key: agentKey, p_id: s.id, p_note: note })
      setClaiming(false); setNote(''); setPeek(false); await onChange()
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }

  const value = <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800 }}><Coin size={20} />{s.coins} {coinWord(s.coins, cn)}</span>

  if (s.status === 'done') {
    return (
      <div className="mx-card" style={{ padding: 16, marginBottom: 12, opacity: .92, position: 'relative' }}>
        <div className="mx-label">{w.mission} #{n}</div>
        <div className="mx-tw" style={{ fontSize: 16, margin: '6px 0 10px', textDecoration: 'line-through', color: MX.muted }}>{s.body}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mx-stamp" style={{ color: MX.green }}>COMPLETE</span>{value}
        </div>
      </div>
    )
  }

  if (!peek) {
    return (
      <button className="mx-card" onClick={open} style={{ width: '100%', border: 0, padding: 0, marginBottom: 12, textAlign: 'left', overflow: 'hidden', display: 'block' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16 }}>
          <div style={{ width: 54, height: 40, borderRadius: 6, background: MX.paper2, position: 'relative', flexShrink: 0,
            boxShadow: `inset 0 0 0 2px ${MX.line}` }}>
            <div style={{ position: 'absolute', inset: 0, clipPath: 'polygon(0 0, 100% 0, 50% 60%)', background: MX.line }} />
            <div style={{ position: 'absolute', left: '50%', top: '52%', width: 22, height: 22, borderRadius: '50%',
              background: MX.seal, transform: 'translate(-50%,-50%)', boxShadow: '0 1px 2px rgba(0,0,0,.3)',
              display: 'grid', placeItems: 'center', fontSize: 13, lineHeight: 1 }}>{t.sealEmoji}</div>
          </div>
          <div style={{ flex: 1 }}>
            <div className="mx-fd" style={{ fontSize: 19, fontWeight: 700, color: MX.ink }}>
              {w.mission} #{n} {s.opened ? '' : <span style={{ color: MX.seal, fontSize: 13 }}>· NEW</span>}
            </div>
            <div style={{ color: MX.muted, fontSize: 14, fontWeight: 600 }}>
              {s.status === 'claimed' ? `⏳ Waiting for the ${w.gm} to confirm`
                : s.bounced ? '↩︎ Not quite yet — tap to see it again'
                : s.opened ? 'Tap to peek (check no one\'s looking 👀)' : 'Sealed — tap to open in private'}
            </div>
          </div>
          {value}
        </div>
      </button>
    )
  }

  return (
    <div className="mx-card mx-pop" style={{ marginBottom: 12, overflow: 'hidden' }}>
      <div className="mx-slip" style={{ padding: '16px 18px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="mx-label">{w.mission} #{n}</div>{value}
        </div>
        <div className="mx-tw" style={{ fontSize: 20, lineHeight: '28px', margin: '10px 0 6px', whiteSpace: 'pre-wrap' }}>{s.body}</div>
        {s.bounced && s.status === 'open' && (
          <div style={{ color: MX.seal, fontWeight: 700, fontSize: 14 }}>The {w.gm} says: not quite yet — keep at it!</div>
        )}
      </div>
      <div style={{ padding: 14, background: MX.paper, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {s.status === 'claimed' && (
          <div style={{ color: MX.muted, fontWeight: 700, textAlign: 'center' }}>⏳ Sent! Waiting for the {w.gm} to confirm.</div>
        )}
        {s.status === 'open' && live && !claiming && (
          <button className="mx-btn green" onClick={() => setClaiming(true)}>✓ Mission accomplished</button>
        )}
        {s.status === 'open' && !live && (
          <div style={{ color: MX.muted, fontWeight: 700, textAlign: 'center', fontSize: 14 }}>The game isn't live, so missions can't be turned in.</div>
        )}
        {claiming && (
          <>
            <textarea className="mx-field" rows={2} value={note} onChange={e => setNote(e.target.value)}
              placeholder="How'd you pull it off? (optional — who, when, proof…)" />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="mx-btn ghost" style={{ flex: 1 }} onClick={() => setClaiming(false)}>Cancel</button>
              <button className="mx-btn gold" style={{ flex: 2 }} disabled={busy} onClick={claim}>{busy ? 'Sending…' : 'Turn it in for coins'}</button>
            </div>
          </>
        )}
        {err && <div style={{ color: MX.seal, fontWeight: 700 }}>{err}</div>}
        <button className="mx-btn ghost small" onClick={() => { setPeek(false); setClaiming(false) }}>Hide mission</button>
      </div>
    </div>
  )
}
