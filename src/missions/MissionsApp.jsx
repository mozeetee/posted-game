import { useState } from 'react'
import { MX, injectMissionCss, rpc, rememberGame, myGames, forgetGame, hostLink, Coin, Page } from './mxShared'
import MissionHost from './MissionHost'
import MissionGuest from './MissionGuest'

// /missions                       → Game Master home (create / reopen a game)
// /missions?game=CODE&gm=KEY      → Game Master dashboard for one game
// /missions?game=CODE&agent=KEY   → one guest's private mission dossier
export default function MissionsApp({ params }) {
  injectMissionCss()
  const code = (params.get('game') || '').toUpperCase()
  if (code && params.get('agent')) return <MissionGuest code={code} agentKey={params.get('agent')} />
  if (code && params.get('gm')) return <MissionHost code={code} hostKey={params.get('gm')} />
  return <MissionHome />
}

function MissionHome() {
  const [title, setTitle] = useState('')
  const [copyFrom, setCopyFrom] = useState('')
  const [copyGuests, setCopyGuests] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [games, setGames] = useState(myGames())

  const create = async () => {
    setBusy(true); setErr('')
    try {
      const src = games.find(g => g.code === copyFrom)
      const res = await rpc('mission_create', {
        p_title: title.trim() || 'Secret Missions',
        p_copy_from: src ? src.code : null,
        p_copy_key: src ? src.key : null,
        p_copy_guests: !!(src && copyGuests),
      })
      rememberGame({ code: res.code, key: res.key, title: title.trim() || 'Secret Missions' })
      window.location.href = hostLink(res.code, res.key)
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  return (
    <Page dark>
      <div style={{ textAlign: 'center', color: '#fff', padding: '28px 0 22px' }}>
        <div className="mx-stamp" style={{ color: MX.seal, background: '#fff', marginBottom: 14 }}>TOP SECRET</div>
        <h1 className="mx-fd" style={{ fontSize: 44, lineHeight: 1.05, margin: '4px 0 10px', fontWeight: 700 }}>Secret Missions</h1>
        <p style={{ color: '#c9d0e3', fontSize: 16, lineHeight: 1.5, maxWidth: 420, margin: '0 auto' }}>
          Hand everyone secret missions. They pull them off all weekend, check in for coins, and whoever has the most coins at the end wins.
        </p>
      </div>

      <div className="mx-card" style={{ padding: 20, marginBottom: 18 }}>
        <div className="mx-label" style={{ marginBottom: 12 }}>How it works</div>
        {[
          ['✍️', 'Write the missions', 'Type your own or pick from the idea bank. Choose how many coins each is worth.'],
          ['✉️', 'Deal & text them out', 'Add your guests, deal the missions, and text each person their private link.'],
          ['🤫', 'They do it in secret', 'Guests open their sealed missions and tap “I did it” when they pull one off.'],
          ['🪙', 'You pay out', 'Approve it and the coins land in their bank. Most coins at the end wins.'],
        ].map(([e, h, p]) => (
          <div key={h} style={{ display: 'flex', gap: 12, padding: '8px 0' }}>
            <div style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{e}</div>
            <div><div style={{ fontWeight: 800 }}>{h}</div><div style={{ color: MX.muted, fontSize: 14 }}>{p}</div></div>
          </div>
        ))}
      </div>

      <div className="mx-card" style={{ padding: 20, marginBottom: 18 }}>
        <div className="mx-label" style={{ marginBottom: 10 }}>Start a new game</div>
        <input className="mx-field" value={title} onChange={e => setTitle(e.target.value)}
          placeholder="e.g. Christmas Weekend 2026" onKeyDown={e => e.key === 'Enter' && create()} />
        {games.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <select className="mx-field" value={copyFrom} onChange={e => setCopyFrom(e.target.value)}>
              <option value="">Start with a blank slate</option>
              {games.map(g => <option key={g.code} value={g.code}>Reuse the missions from “{g.title}”</option>)}
            </select>
            {copyFrom && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontSize: 14, fontWeight: 700 }}>
                <input type="checkbox" checked={copyGuests} onChange={e => setCopyGuests(e.target.checked)} />
                Same guest list too
              </label>
            )}
          </div>
        )}
        <button className="mx-btn gold" style={{ width: '100%', marginTop: 14, fontSize: 17 }} disabled={busy} onClick={create}>
          {busy ? 'Creating…' : 'Create game →'}
        </button>
        {err && <div style={{ color: MX.seal, marginTop: 10, fontWeight: 700 }}>{err}</div>}
      </div>

      {games.length > 0 && (
        <div className="mx-card" style={{ padding: 20 }}>
          <div className="mx-label" style={{ marginBottom: 6 }}>Your games on this device</div>
          {games.map(g => (
            <div key={g.code} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: `1px solid ${MX.line}` }}>
              <Coin size={26} />
              <a href={hostLink(g.code, g.key)} style={{ flex: 1, color: MX.ink, fontWeight: 800, textDecoration: 'none' }}>
                {g.title} <span style={{ color: MX.muted, fontWeight: 600, fontSize: 13 }}>· {g.code}</span>
              </a>
              <button className="mx-btn ghost small" onClick={() => { forgetGame(g.code); setGames(myGames()) }}>Hide</button>
            </div>
          ))}
        </div>
      )}
    </Page>
  )
}
