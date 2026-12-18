// Shared by the link-preview edge functions. This is the PUBLIC anon key, the
// same one shipped to every visitor in the site's JavaScript bundle; it only
// reads what the browser app can already read.
const SB_URL = 'https://rupjmamnwvjgzpppuzyj.supabase.co'
const SB_KEY = 'sb_publishable_-h5ud0I3iVNXPTyP0yoeyw_rnehTDtI'

// Fetch just the bits of a game a preview needs (never the question images).
export async function loadPreviewGame(gameId) {
  if (!/^[A-Za-z0-9]{4,12}$/.test(gameId || '')) return null
  const cols = 'linkPreview:data->linkPreview,theme:data->theme,title:data->>title,brideName:data->>brideName'
  const r = await fetch(`${SB_URL}/rest/v1/games?game_id=eq.${gameId}&select=${cols}`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  })
  if (!r.ok) return null
  const rows = await r.json()
  return rows?.[0] || null
}
