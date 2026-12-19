import { useState, useEffect, useRef, createElement } from 'react'
import { supabase } from './supabase'
import { ImageUploadSlot } from './ImageUpload'
import { compressImage, readFileAsDataUrl } from './ImageUpload'
import { DEFAULT_THEME, THEME_PRESETS, FONT_OPTIONS, getTheme, ensureGoogleFont, withAlpha, contrastColor, BRAND_NAME, BRAND_TAGLINE, EDITIONS, getEditionConfig, getBrandParts, HOLIDAY_CARD_QUESTIONS, BRIDE_SAMPLE_QUESTIONS, BONUS_POINT_OPTIONS, questionPoints, isHolidayTheme, SHOP_URL } from './theme'
import PlayerRoom from './PlayerRoom'
import { previewCard, resolvePreview, fillNames, PREVIEW_LAYOUTS, PREVIEW_DECOR, PREVIEW_MESSAGES, CARD_W, CARD_H } from './previewCard'
import { Avatar, avatarRing, AVATARS } from './Avatar'
import { BUZZER_PRESETS } from './buzzer/presets'

const DASH_MODE_KEY = 'wpt_dash_mode'

function resizeChoices(arr, n) {
  const next = arr.slice(0, n)
  while (next.length < n) next.push('')
  return next
}

// Ensure a bride question has at least 4 answer slots to fill in.
function padChoices(arr) {
  const c = [...(arr || [])]
  while (c.length < 4) c.push('')
  return c
}

function shuffleArr(arr) {
  const c = [...arr]
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[c[i], c[j]] = [c[j], c[i]]
  }
  return c
}

function generateGameId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase()
}

function generateHostKey() {
  return Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10)
}

// SHA-256 of the admin password — the password itself never appears in the code
const ADMIN_PASSWORD_HASH = 'e22173b8c6cda8399e9de7c3a94e3b17d1394968b5a3cb8c5080544e8d2b1b79'
const ADMIN_UNLOCK_STORAGE_KEY = 'wpt_admin_unlocked'

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

const EMPTY_POST = { post: '', author: '', choices: ['', '', '', ''], questionImage: null, revealImage: null, questionLabel: '', revealNote: '' }

export default function HostDashboard({ hostGameId = null, hostAccessKey = '' }) {
  const isHostMode = !!hostGameId
  const [screen, setScreen] = useState(isHostMode ? 'hostloading' : 'home')
  const [games, setGames] = useState([])
  const [currentGame, setCurrentGame] = useState(null)
  const [newPost, setNewPost] = useState(EMPTY_POST)
  const [gameTitle, setGameTitle] = useState('')
  const [copied, setCopied] = useState(false)
  const [activeTab, setActiveTab] = useState('questions')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [revealedMap, setRevealedMap] = useState({})
  const [guestName, setGuestName] = useState('')
  const [guestCopied, setGuestCopied] = useState(false)
  const [hostCopied, setHostCopied] = useState(false)
  const [screenCopied, setScreenCopied] = useState(false)
  const [unlocked, setUnlocked] = useState(isHostMode || localStorage.getItem(ADMIN_UNLOCK_STORAGE_KEY) === ADMIN_PASSWORD_HASH)
  const [pwInput, setPwInput] = useState('')
  const [pwError, setPwError] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [editDraft, setEditDraft] = useState(null)
  const [mockReturnScreen, setMockReturnScreen] = useState('manage')
  const [dashMode, setDashMode] = useState(() => localStorage.getItem(DASH_MODE_KEY) || 'light')
  // Live gameplay state from the round_state() SQL function: players, totals,
  // and current-round answers in one ~1KB response — the manage screen never
  // re-downloads the game blob or the full answers list while running.
  const [liveAnswers, setLiveAnswers] = useState({})
  const [livePlayers, setLivePlayers] = useState([])
  const [openPhotos, setOpenPhotos] = useState({}) // Build Trivia: which questions show their photo slots
  const holidayAvatars = isHolidayTheme(getTheme(currentGame))
  const [msgCopied, setMsgCopied] = useState(false)
  const [liveAvatars, setLiveAvatars] = useState({}) // player_name -> avatar id
  const [liveTotals, setLiveTotals] = useState([])
  const [answersExist, setAnswersExist] = useState(false)
  // True while a start/next/finish request is in flight, so the button can't
  // be double-clicked into skipping a question (the reported bug).
  const [advancing, setAdvancing] = useState(false)
  const advancingRef = useRef(false)
  // Bride Edition: edition chooser on the home screen, plus live survey status
  // (whether the bride has submitted and how many she's answered).
  const [showEditionPicker, setShowEditionPicker] = useState(false)
  const [surveyStatus, setSurveyStatus] = useState({ submitted: false, count: 0 })
  const [surveyCopied, setSurveyCopied] = useState(false)
  const [pullingAnswers, setPullingAnswers] = useState(false)
  const { s, c } = buildDashTheme(dashMode, currentGame?.edition)
  const pendingSaveRef = useRef(false)

  function toggleDashMode() {
    setDashMode(m => {
      const next = m === 'dark' ? 'light' : 'dark'
      localStorage.setItem(DASH_MODE_KEY, next)
      return next
    })
  }

  useEffect(() => {
    ensureGoogleFont("'Fredoka', sans-serif")
    ensureGoogleFont("'Nunito Sans', sans-serif")
    ensureGoogleFont("'Poppins', sans-serif")
  }, [])

  useEffect(() => { if (unlocked) loadGames() }, [unlocked])

  async function tryUnlock() {
    setPwError('')
    if (await sha256Hex(pwInput) === ADMIN_PASSWORD_HASH) {
      localStorage.setItem(ADMIN_UNLOCK_STORAGE_KEY, ADMIN_PASSWORD_HASH)
      setUnlocked(true)
    } else {
      setPwError('Wrong password. Try again.')
      setPwInput('')
    }
  }

  // Host mode: load only the linked game and require a matching host key
  useEffect(() => {
    if (!isHostMode) return
    ;(async () => {
      const { data } = await supabase.from('games').select('data').eq('game_id', hostGameId).single()
      const g = data?.data
      if (!g || !g.hostKey || g.hostKey !== hostAccessKey) { setScreen('hosterror'); return }
      setCurrentGame(g)
      setGameTitle(g.title || '')
      setScreen('manage')
    })()
  }, [])

  useEffect(() => {
    if (!currentGame?.theme) return
    ensureGoogleFont(currentGame.theme.headingFont)
    ensureGoogleFont(currentGame.theme.bodyFont)
  }, [currentGame?.theme?.headingFont, currentGame?.theme?.bodyFont])

  // Live sync while managing a game: answers and joined players come from
  // their own small tables (bytes, not megabytes), plus a tiny status check
  // in case another host tab (admin vs. customer) advanced the game.
  useEffect(() => {
    if (screen !== 'manage' || !currentGame) return
    const gameId = currentGame.id
    const qIdx = currentGame.currentQuestion
    let stopped = false
    async function tick() {
      const [rs, st, av] = await Promise.all([
        supabase.rpc('round_state', { gid: gameId, qidx: qIdx }),
        supabase.from('games').select('status:data->>status,current_question:data->currentQuestion').eq('game_id', gameId).single(),
        supabase.from('game_players').select('player_name,avatar').eq('game_id', gameId),
      ])
      if (stopped) return
      if (!av.error && av.data) setLiveAvatars(Object.fromEntries(av.data.map(r => [r.player_name, r.avatar || null])))
      if (rs.data) {
        setLivePlayers(rs.data.map(r => ({ name: r.player_name })))
        setLiveTotals(rs.data.map(r => [r.player_name, r.total]))
        setLiveAnswers(Object.fromEntries(rs.data.filter(r => r.round_answer != null).map(r => [`${r.player_name}:::${qIdx}`, r.round_answer])))
        if (rs.data.some(r => r.round_answer != null || r.total > 0)) setAnswersExist(true)
      }
      if (st.data) setCurrentGame(g => {
        if (!g || (g.status === st.data.status && g.currentQuestion === st.data.current_question)) return g
        // Guard against a stale read landing right after an optimistic advance:
        // during active play the question only ever moves forward, so ignore a
        // server value that's behind our local one (a genuine external change —
        // reset, or another host tab jumping ahead — still differs and applies).
        if (g.status === 'active' && st.data.status === 'active' && st.data.current_question < g.currentQuestion) return g
        return { ...g, status: st.data.status, currentQuestion: st.data.current_question }
      })
    }
    tick()
    const poll = setInterval(tick, 2500)
    return () => { stopped = true; clearInterval(poll) }
  }, [screen, currentGame?.id, currentGame?.currentQuestion])

  // Survey polling while the host is setting up or managing the game, so live
  // status updates on its own. Bride Edition tracks one bride's single submit
  // ("Awaiting bride… → Submitted (X/N)"). The Social Media edition's optional
  // guest survey instead tracks how many posts have come in and from how many
  // different guests (many people fill the same link). We only ever select
  // `answer` here, never the (heavy) screenshot column.
  useEffect(() => {
    const ed = currentGame?.edition
    const isBride = ed === 'bride'
    const hasGuest = getEditionConfig(ed).hasGuestSurvey
    if (!isBride && !hasGuest) return
    if (screen !== 'create' && screen !== 'manage') return
    const gameId = currentGame.id
    let stopped = false
    async function tick() {
      if (isBride) {
        const [meta, resp] = await Promise.all([
          supabase.from('survey_meta').select('submitted').eq('game_id', gameId).maybeSingle(),
          supabase.from('survey_responses').select('answer').eq('game_id', gameId),
        ])
        if (stopped) return
        const count = (resp.data || []).filter(r => (r.answer || '').trim()).length
        setSurveyStatus({ submitted: !!meta.data?.submitted, count })
      } else {
        const { data } = await supabase.from('survey_responses').select('answer').eq('game_id', gameId)
        if (stopped) return
        const rows = (data || []).filter(r => (r.answer || '').trim())
        const contributors = new Set(rows.map(r => r.answer.trim().toLowerCase())).size
        setSurveyStatus({ submitted: false, count: rows.length, posts: rows.length, contributors })
      }
    }
    tick()
    const poll = setInterval(tick, 3000)
    return () => { stopped = true; clearInterval(poll) }
  }, [screen, currentGame?.id, currentGame?.edition])

  // When the host opens the bride "Build Trivia" tab, make sure every question
  // has at least 4 answer slots so they're ready to fill in (esp. when filling
  // it out in person without the survey).
  useEffect(() => {
    if (screen !== 'create' || activeTab !== 'questions' || currentGame?.edition !== 'bride') return
    setCurrentGame(g => {
      let changed = false
      const questions = g.questions.map(q => {
        // Only seed slots for brand-new/empty questions. Once the host has any
        // answers, leave the count alone so trimming to 2–3 options sticks.
        if ((q.choices || []).length >= 1) return q
        changed = true
        return { ...q, choices: padChoices(q.choices) }
      })
      return changed ? { ...g, questions } : g
    })
  }, [screen, activeTab, currentGame?.edition])

  // Home list needs titles and counts, not every game's full blob with all
  // its images — the list_games() function returns just those few columns.
  async function loadGames() {
    if (isHostMode) return
    const { data, error } = await supabase.rpc('list_games')
    if (!error && data) {
      setGames(data.map(r => ({ id: r.game_id, title: r.title, status: r.status || 'lobby', questionCount: r.question_count, playerCount: r.player_count })))
      return
    }
    // Fallback for databases that haven't run the multiplayer migration yet
    const res = await supabase.from('games').select('game_id, data').order('created_at', { ascending: false })
    if (!res.error && res.data) {
      setGames(res.data.map(r => ({ id: r.data.id, title: r.data.title, status: r.data.status || 'lobby', questionCount: (r.data.questions || []).length, playerCount: (r.data.players || []).length })))
    }
  }

  // Fetch one game's full blob (questions, images, theme) on demand.
  async function openManage(gameId) {
    const { data } = await supabase.from('games').select('data').eq('game_id', gameId).single()
    if (!data?.data) return
    setCurrentGame(data.data)
    setGameTitle(data.data.title || '')
    setLiveAnswers({})
    setLivePlayers([])
    setLiveTotals([])
    // Header-only count: powers the "players already answered" editor warning
    const { count } = await supabase.from('answers').select('*', { count: 'exact', head: true }).eq('game_id', gameId)
    setAnswersExist((count || 0) > 0)
    setScreen('manage')
  }

  async function saveGame(game) {
    setSaving(true)
    setSaveError('')
    try {
      const { error } = await supabase
        .from('games')
        .upsert({ game_id: game.id, data: game, created_at: new Date().toISOString() }, { onConflict: 'game_id' })
      if (error) throw error
      await loadGames()
      return true
    } catch (e) {
      setSaveError('Save failed: ' + (e.message || 'unknown error'))
      return false
    } finally {
      setSaving(false)
    }
  }

  // A game is only worth persisting once it has a title and at least one question.
  function isSaveable(game, title) {
    return !!(game && title.trim() && game.questions.length > 0)
  }

  // Immediately save any pending edit, bypassing the autosave debounce — used
  // whenever the host navigates away from the editor, so nothing is lost.
  async function flushSave() {
    if (!pendingSaveRef.current || !isSaveable(currentGame, gameTitle)) return
    pendingSaveRef.current = false
    await saveGame({ ...currentGame, title: gameTitle })
  }

  // Debounced autosave: fires ~900ms after the host stops editing.
  useEffect(() => {
    if (screen !== 'create' || !currentGame) return
    pendingSaveRef.current = true
    if (!isSaveable(currentGame, gameTitle)) return
    const timer = setTimeout(async () => {
      const ok = await saveGame({ ...currentGame, title: gameTitle })
      if (ok) pendingSaveRef.current = false
    }, 900)
    return () => clearTimeout(timer)
  }, [currentGame, gameTitle, screen])

  // Warn before closing/refreshing the tab if there's an edit the debounce hasn't saved yet.
  useEffect(() => {
    function handleBeforeUnload(e) {
      if (screen === 'create' && pendingSaveRef.current && isSaveable(currentGame, gameTitle)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [screen, currentGame, gameTitle])

  async function deleteGame(gameId) {
    await Promise.all([
      supabase.from('games').delete().eq('game_id', gameId),
      supabase.from('reveals').delete().eq('game_id', gameId),
      supabase.from('answers').delete().eq('game_id', gameId),
      supabase.from('game_players').delete().eq('game_id', gameId),
      supabase.from('survey_responses').delete().eq('game_id', gameId),
      supabase.from('survey_meta').delete().eq('game_id', gameId),
    ])
    await loadGames()
    if (currentGame?.id === gameId) { setCurrentGame(null); setScreen('home') }
  }

  function startNewGame(edition = 'posted') {
    const id = generateGameId()
    const cfg = getEditionConfig(edition)
    // Deep-clone the starter questions so edits don't mutate the shared samples.
    const questions = cfg.sampleQuestions.map(q => ({ ...q, choices: [...(q.choices || [])] }))
    const base = {
      id, title: '', hostKey: generateHostKey(), edition, theme: { ...(cfg.newGameTheme || cfg.defaultTheme) },
      questions, players: [], status: 'lobby', currentQuestion: 0, createdAt: Date.now(),
      answers: {}, revealMode: 'auto',
    }
    if (edition === 'bride') { base.brideName = ''; base.surveyKey = generateHostKey(); base.surveyStatus = 'building' }
    setCurrentGame(base)
    setGameTitle('')
    setNewPost(EMPTY_POST)
    setEditingId(null)
    setEditDraft(null)
    setShowEditionPicker(false)
    setScreen('create')
    setActiveTab(edition === 'bride' ? 'survey' : 'questions')
  }

  // Buzzer edition is a different beast (three screens, a pre-filled board, live
  // state in its own tables). Create it straight into the DB, seed its state
  // row, and jump to the share screen — there's no questions editor for it yet.
  async function startBuzzerGame(presetId = 'party') {
    const preset = BUZZER_PRESETS[presetId] || BUZZER_PRESETS.party
    const id = generateGameId()
    const data = {
      id, title: preset.title, hostKey: generateHostKey(), edition: 'buzzer',
      gameType: 'buzzer', board: preset.board,
      settings: { lockoutMs: 1000, theme: preset.theme || {} },
      status: 'lobby', createdAt: Date.now(),
    }
    const { error } = await supabase.from('games').insert({ game_id: id, data })
    if (error) { setSaveError(error.message); return }
    await supabase.rpc('buzzer_init', { p_game: id })
    setShowEditionPicker(false)
    setCurrentGame(data)
    setGameTitle(data.title)
    setScreen('manage')
    loadGames()
  }

  async function startMockPreview(fromScreen) {
    if (!currentGame || currentGame.questions.length === 0) return
    await flushSave()
    setMockReturnScreen(fromScreen)
    setScreen('mockplay')
  }

  function updateTheme(patch) {
    setCurrentGame(g => ({ ...g, theme: { ...getTheme(g), ...patch } }))
  }

  function setRevealMode(mode) {
    setCurrentGame(g => ({ ...g, revealMode: mode }))
  }

  function applyPreset(preset) {
    updateTheme(preset.theme)
  }

  // Games autosave as you edit; this just flushes any pending save and moves on.
  async function goToManage() {
    await flushSave()
    setCurrentGame(g => ({ ...g, title: gameTitle }))
    setScreen('manage')
  }

  // Game-flow changes are one tiny atomic database call (advance_game) instead
  // of re-uploading the whole multi-MB blob. The host view updates optimistically
  // (instant feedback, no dead-time where a slow-wifi host thinks the click
  // didn't register and clicks again), and advancingRef blocks overlapping
  // calls so a double-click can't skip a question.
  async function advanceGameState(status, currentQuestion) {
    if (advancingRef.current) return false
    advancingRef.current = true
    setAdvancing(true)
    setSaveError('')
    const prev = currentGame
    setCurrentGame(g => ({ ...g, status, currentQuestion }))
    const { error } = await supabase.rpc('advance_game', { gid: currentGame.id, new_status: status, new_q: currentQuestion })
    advancingRef.current = false
    setAdvancing(false)
    if (error) {
      setSaveError('Update failed: ' + error.message)
      setCurrentGame(prev) // roll back the optimistic move
      return false
    }
    return true
  }

  async function startGame() {
    await advanceGameState('active', 0)
  }

  async function nextQuestion() {
    if (advancingRef.current) return
    const next = currentGame.currentQuestion + 1
    setRevealedMap(m => ({ ...m, [next]: false }))
    // clear reveal flag for next question
    await supabase.from('reveals').delete().eq('game_id', currentGame.id).eq('question_idx', next)
    await advanceGameState(next >= currentGame.questions.length ? 'finished' : 'active', next)
  }

  async function resetGame() {
    if (currentGame.playMode === 'anytime' && !window.confirm('Reset this game? Everyone who already played will be wiped from the scoreboard.')) return
    await Promise.all([
      supabase.from('reveals').delete().eq('game_id', currentGame.id),
      supabase.from('answers').delete().eq('game_id', currentGame.id),
      supabase.from('game_players').delete().eq('game_id', currentGame.id),
    ])
    const ok = await advanceGameState('lobby', 0)
    if (ok) { setRevealedMap({}); setLiveAnswers({}); setLivePlayers([]); setLiveTotals([]); setAnswersExist(false) }
  }

  async function toggleReveal(qIdx) {
    const next = !revealedMap[qIdx]
    setRevealedMap(m => ({ ...m, [qIdx]: next }))
    if (next) {
      await supabase.from('reveals').upsert({ game_id: currentGame.id, question_idx: qIdx }, { onConflict: 'game_id,question_idx' })
    } else {
      await supabase.from('reveals').delete().eq('game_id', currentGame.id).eq('question_idx', qIdx)
    }
  }

  function addQuestion() {
    if (!newPost.post.trim() || !newPost.author.trim()) return
    const filledChoices = newPost.choices.filter(c => c.trim())
    if (filledChoices.length < 2) return
    const q = { id: Date.now(), post: newPost.post, author: newPost.author, choices: filledChoices, questionImage: newPost.questionImage || null, revealImage: newPost.revealImage || null, revealNote: newPost.revealNote?.trim() || null, questionLabel: newPost.questionLabel?.trim() || null }
    setCurrentGame(g => ({ ...g, questions: [...g.questions, q] }))
    setNewPost(EMPTY_POST)
  }

  function removeQuestion(id) {
    setCurrentGame(g => ({ ...g, questions: g.questions.filter(q => q.id !== id) }))
  }

  function moveQuestion(index, dir) {
    setCurrentGame(g => {
      const j = index + dir
      if (j < 0 || j >= g.questions.length) return g
      const qs = [...g.questions]
      ;[qs[index], qs[j]] = [qs[j], qs[index]]
      return { ...g, questions: qs }
    })
  }

  function startEditQuestion(q) {
    setEditingId(q.id)
    setEditDraft({ ...q, choices: [...q.choices], questionLabel: q.questionLabel || '' })
  }

  function cancelEditQuestion() {
    setEditingId(null)
    setEditDraft(null)
  }

  function updateEditChoice(i, val) {
    setEditDraft(d => {
      const c = [...d.choices]; c[i] = val
      return { ...d, choices: c }
    })
  }

  function saveEditQuestion() {
    if (!editDraft.post.trim() || !editDraft.author.trim()) return
    const filledChoices = editDraft.choices.filter(c => c.trim())
    if (filledChoices.length < 2) return
    setCurrentGame(g => ({
      ...g,
      questions: g.questions.map(q => q.id === editingId ? { ...editDraft, choices: filledChoices, revealNote: editDraft.revealNote?.trim() || null, questionLabel: editDraft.questionLabel?.trim() || null } : q),
    }))
    cancelEditQuestion()
  }

  function updateChoice(i, val) {
    const c = [...newPost.choices]; c[i] = val
    setNewPost(p => ({ ...p, choices: c }))
  }

  // Ready-to-paste text for the no-host "send it out" box.
  function shareMessage() {
    const names = (currentGame?.brideName || '').trim()
    if (isHolidayTheme(getTheme(currentGame))) {
      return currentGame?.honoree === 'self'
        ? `We skipped the paper cards this year! 🎄 Take our little quiz and see how well you know our year.${names ? ` Love, ${names}` : ''}`
        : `How well do you know ${names || 'them'}? 🎄 Take the holiday quiz and see how you stack up.`
    }
    return currentGame?.honoree === 'self'
      ? `How well do you know ${names ? names : 'us'}? Take the quiz and see where you land on the leaderboard!`
      : `How well do you know ${names || 'them'}? Take the quiz and see where you land on the leaderboard!`
  }
  async function copyShareMessage() {
    try { await navigator.clipboard.writeText(`${shareMessage()}\n${getGameLink(currentGame.id)}`); setMsgCopied(true); setTimeout(() => setMsgCopied(false), 2000) } catch {}
  }

  function getGameLink(gameId) {
    // Guest of Honor games add &ed=card so the shared join link gets that
    // edition's preview card (old &ed=bride links still work).
    const edition = currentGame?.edition === 'bride' ? '&ed=card' : ''
    // A custom text preview adds &v=<version>: texting apps remember a link's
    // preview, so every edit makes a fresh link that shows the new card.
    const lp = currentGame?.linkPreview
    const version = lp?.enabled && lp.v ? `&v=${lp.v}` : ''
    return `${window.location.origin}/?game=${gameId}&role=player${edition}${version}`
  }

  useEffect(() => {
    if (activeTab === 'textpreview') { ensureGoogleFont("'Fredoka', sans-serif"); ensureGoogleFont("'Nunito Sans', sans-serif") }
  }, [activeTab])

  function updateLinkPreview(patch) {
    setCurrentGame(g => ({ ...g, linkPreview: { ...(g.linkPreview || {}), ...patch, v: Date.now().toString(36) } }))
  }

  function getGuestLink(gameId) {
    return `${getGameLink(gameId)}&name=${encodeURIComponent(guestName.trim())}`
  }

  async function copyLink(gameId) {
    try { await navigator.clipboard.writeText(getGameLink(gameId)); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch {}
  }

  async function copyGuestLink(gameId) {
    if (!guestName.trim()) return
    try { await navigator.clipboard.writeText(getGuestLink(gameId)); setGuestCopied(true); setTimeout(() => setGuestCopied(false), 2000) } catch {}
  }

  function getHostLink(game) {
    // Guest of Honor games add &ed=card for that edition's preview card.
    const edition = game.edition === 'bride' ? '&ed=card' : ''
    return `${window.location.origin}/?game=${game.id}&role=host&key=${game.hostKey || ''}${edition}`
  }

  function getScreenLink(gameId) {
    return `${window.location.origin}/?game=${gameId}&role=screen`
  }

  // Bride Edition: the private link the bride uses to fill in her real answers.
  function getSurveyLink(game) {
    return `${window.location.origin}/?game=${game.id}&role=bride&key=${game.surveyKey || ''}`
  }

  async function copySurveyLink() {
    let game = currentGame
    if (!game.surveyKey) game = { ...game, surveyKey: generateHostKey() }
    // Persist the game so the bride's link resolves to a real row (a brand-new
    // game may not be saved yet if the host hasn't typed a title).
    await saveGame({ ...game, title: gameTitle })
    setCurrentGame(game)
    try { await navigator.clipboard.writeText(getSurveyLink(game)); setSurveyCopied(true); setTimeout(() => setSurveyCopied(false), 2000) } catch {}
  }

  // Social Media edition: the link the host texts to the whole group so each
  // guest submits their OWN posts (shares the same surveyKey as the bride flow).
  function getGuestSurveyLink(game) {
    return `${window.location.origin}/?game=${game.id}&role=guest&key=${game.surveyKey || ''}`
  }

  async function copyGuestSurveyLink() {
    let game = currentGame
    if (!game.surveyKey) game = { ...game, surveyKey: generateHostKey() }
    // Persist so the guests' link resolves to a real row even on a brand-new game.
    await saveGame({ ...game, title: gameTitle })
    setCurrentGame(game)
    try { await navigator.clipboard.writeText(getGuestSurveyLink(game)); setSurveyCopied(true); setTimeout(() => setSurveyCopied(false), 2000) } catch {}
  }

  // Pull the bride's submitted answers into the questions as the correct answer
  // (and first choice), so the host can add decoys and build the trivia.
  async function pullBrideAnswers() {
    setPullingAnswers(true)
    const { data } = await supabase.from('survey_responses').select('*').eq('game_id', currentGame.id)
    const rows = data || []
    // Split her responses: answers/passes to preloaded questions vs. questions
    // she suggested herself (those carry a `prompt`).
    const byId = {}
    const brideAdded = []
    rows.forEach(r => {
      if (r.prompt && r.prompt.trim()) brideAdded.push({ id: r.question_id, prompt: r.prompt.trim(), answer: (r.answer || '').trim() })
      else byId[r.question_id] = { answer: (r.answer || '').trim(), passed: !!r.passed }
    })
    let questions = currentGame.questions.map(q => {
      const row = byId[String(q.id)]
      if (!row) return q
      if (row.passed) return { ...q, passedByBride: true, brideAnswer: '', author: '', choices: padChoices([]) }
      if (!row.answer) return { ...q, passedByBride: false, choices: padChoices(q.choices) }
      // Seed the correct answer + keep any decoys the host already added, pad to
      // 4 slots, and shuffle so the right answer isn't always in the same spot.
      const existingDecoys = (q.choices || []).filter(c => c && c !== row.answer && c !== q.brideAnswer && c !== q.author)
      return { ...q, passedByBride: false, brideAnswer: row.answer, author: row.answer, choices: shuffleArr(padChoices([row.answer, ...existingDecoys])) }
    })
    // Append her own suggested questions (idempotent: track their survey id).
    const seen = new Set(questions.map(q => q.brideSurveyId).filter(Boolean))
    brideAdded.forEach((a, i) => {
      if (seen.has(a.id)) return
      questions.push({ id: Date.now() + i, brideSurveyId: a.id, round: "Bride's Picks", post: a.prompt, brideAnswer: a.answer, author: a.answer, choices: shuffleArr(padChoices(a.answer ? [a.answer] : [])), questionImage: null, revealImage: null })
    })
    const updated = { ...currentGame, questions, surveyStatus: 'ready' }
    setCurrentGame(updated)
    await saveGame({ ...updated, title: gameTitle })
    setPullingAnswers(false)
    setActiveTab('questions')
  }

  // Social Media edition: pull the guests' submitted posts into the game. Each
  // submission (name + post text and/or screenshot) becomes a "Who Posted This?"
  // question where that guest is the correct answer, and every question's guess
  // options auto-fill from the full roster of everyone who contributed. The host
  // then puts on the final touches in the Questions tab. Idempotent — re-pulling
  // only appends posts that came in since (tracked by guestSubmissionId).
  async function pullGuestSubmissions() {
    setPullingAnswers(true)
    const { data } = await supabase.from('survey_responses').select('*').eq('game_id', currentGame.id)
    const subs = (data || [])
      .filter(r => (r.answer || '').trim() && ((r.prompt || '').trim() || r.image))
      .map(r => ({ id: String(r.question_id), name: r.answer.trim(), text: (r.prompt || '').trim(), image: r.image || null }))
    // Full roster of contributors (deduped, preserving first-seen order) — these
    // become the shared guess options across every question.
    const roster = []
    subs.forEach(sub => { if (!roster.some(n => n.toLowerCase() === sub.name.toLowerCase())) roster.push(sub.name) })
    const seen = new Set(currentGame.questions.map(q => q.guestSubmissionId).filter(Boolean))
    const newQuestions = subs
      .filter(sub => !seen.has(sub.id))
      .map((sub, i) => ({
        id: Date.now() + i,
        guestSubmissionId: sub.id,
        post: sub.text,
        author: sub.name,
        // Same roster on every question so the guessing stays consistent; shuffled
        // so the author isn't always in the same spot. Host can trim per question.
        choices: shuffleArr(roster.length ? [...roster] : [sub.name]),
        questionImage: sub.image,
        revealImage: null,
        questionLabel: '',
      }))
    const questions = [...currentGame.questions, ...newQuestions]
    const updated = { ...currentGame, questions }
    setCurrentGame(updated)
    await saveGame({ ...updated, title: gameTitle })
    setPullingAnswers(false)
    setActiveTab('questions')
  }

  // ── Bride "Build Trivia" answer editing ──
  // Answers live in `choices` (display order). `author` is the correct answer's
  // text. Editing the correct answer's text keeps `author` in sync, so the host
  // can fix wording ("I" → "her") and the game still scores it correctly.
  function mapQ(qId, fn) {
    setCurrentGame(g => ({ ...g, questions: g.questions.map(q => (q.id === qId ? fn(q) : q)) }))
  }

  function updateBrideChoiceText(qId, idx, val) {
    mapQ(qId, q => {
      const choices = padChoices(q.choices)
      const wasCorrect = choices[idx] !== '' && choices[idx] === q.author
      choices[idx] = val
      return { ...q, choices, author: wasCorrect ? val : q.author, passedByBride: false }
    })
  }

  // Mark which answer is the correct one (independent of its position).
  function setBrideCorrect(qId, idx) {
    mapQ(qId, q => ({ ...q, author: padChoices(q.choices)[idx] || '' }))
  }

  function moveBrideChoice(qId, idx, dir) {
    mapQ(qId, q => {
      const c = padChoices(q.choices)
      const j = idx + dir
      if (j < 0 || j >= c.length) return q
      ;[c[idx], c[j]] = [c[j], c[idx]]
      return { ...q, choices: c }
    })
  }

  function shuffleBrideChoices(qId) {
    mapQ(qId, q => ({ ...q, choices: shuffleArr(padChoices(q.choices)) }))
  }

  function addBrideChoice(qId) {
    mapQ(qId, q => (padChoices(q.choices).length >= 6 ? q : { ...q, choices: [...padChoices(q.choices), ''] }))
  }

  function removeBrideChoice(qId, idx) {
    mapQ(qId, q => {
      const c = padChoices(q.choices)
      if (c.length <= 2) return q
      const removed = c[idx]
      c.splice(idx, 1)
      return { ...q, choices: c, author: removed === q.author ? '' : q.author }
    })
  }

  // Add a brand-new, fully host-authored question (prompt + 4 blank answers).
  function addBrideBuiltQuestion() {
    setCurrentGame(g => ({ ...g, questions: [...g.questions, { id: Date.now(), round: '', post: '', author: '', choices: ['', '', '', ''], questionImage: null, revealImage: null }] }))
  }

  // Edit a bride question's prompt text (before the survey is sent).
  function updateBridePrompt(qId, val) {
    setCurrentGame(g => ({ ...g, questions: g.questions.map(q => q.id === qId ? { ...q, post: val } : q) }))
  }

  // One tap to load the holiday-card questions. If the game still has only the
  // untouched starter questions, swap them out; otherwise add to the end.
  function addHolidayPack() {
    setCurrentGame(g => {
      const starterIds = new Set(BRIDE_SAMPLE_QUESTIONS.map(q => q.id))
      const untouched = g.questions.every(q => starterIds.has(q.id) && !q.brideAnswer && !q.author && BRIDE_SAMPLE_QUESTIONS.find(sq => sq.id === q.id)?.post === q.post)
      const have = new Set(g.questions.map(q => q.post))
      const base = Date.now()
      const pack = HOLIDAY_CARD_QUESTIONS.filter(h => untouched || !have.has(h.post))
        .map((h, i) => ({ id: base + i, round: h.round, post: h.post, author: '', choices: ['', '', '', ''], questionImage: null, revealImage: null }))
      return { ...g, questions: untouched ? pack : [...g.questions, ...pack] }
    })
  }

  // Insert a bonus follow-up right after a question (e.g. "How old did we
  // turn?" then "Bonus: what did we each do for our birthdays?").
  function addBonusAfter(qId) {
    setCurrentGame(g => {
      const i = g.questions.findIndex(q => q.id === qId)
      const base = g.questions[i]
      const bonus = { id: Date.now(), round: base?.round || '', post: 'Bonus: ', author: '', choices: ['', '', '', ''], questionImage: null, revealImage: null, bonus: true, points: 2 }
      const qs = [...g.questions]; qs.splice(i + 1, 0, bonus)
      return { ...g, questions: qs }
    })
  }

  function setQuestionImage(qId, key, val) {
    setCurrentGame(g => ({ ...g, questions: g.questions.map(q => q.id === qId ? { ...q, [key]: val } : q) }))
  }

  function setPlayMode(mode) {
    setCurrentGame(g => ({ ...g, playMode: mode }))
  }

  function addBridePrompt() {
    setCurrentGame(g => ({ ...g, questions: [...g.questions, { id: Date.now(), post: '', round: '', author: '', choices: [], questionImage: null, revealImage: null }] }))
  }

  async function copyScreenLink(gameId) {
    try { await navigator.clipboard.writeText(getScreenLink(gameId)); setScreenCopied(true); setTimeout(() => setScreenCopied(false), 2000) } catch {}
  }

  // Games created before host links exist get a key generated on first copy
  async function copyHostLink() {
    let game = currentGame
    if (!game.hostKey) {
      game = { ...game, hostKey: generateHostKey() }
      await saveGame(game)
      setCurrentGame(game)
    }
    try { await navigator.clipboard.writeText(getHostLink(game)); setHostCopied(true); setTimeout(() => setHostCopied(false), 2000) } catch {}
  }

  // Running totals come pre-computed and pre-sorted from round_state()
  function computeScores() {
    return liveTotals
  }

  // How often each person shows up as an answer choice vs. is the correct answer,
  // so the host can spot lopsided questions and keep the game unpredictable.
  function computePersonStats(game) {
    const stats = {}
    ;(game.questions || []).forEach(q => {
      ;(q.choices || []).forEach(c => {
        if (!stats[c]) stats[c] = { featured: 0, correct: 0 }
        stats[c].featured++
      })
      if (q.author) {
        if (!stats[q.author]) stats[q.author] = { featured: 0, correct: 0 }
        stats[q.author].correct++
      }
    })
    return Object.entries(stats).sort((a, b) => b[1].correct - a[1].correct)
  }

  // ── ADMIN LOCK SCREEN ─────────────────────────────────────────────────────
  if (!isHostMode && !unlocked) return (
    <div style={s.page}>
      <div style={{ ...s.container, maxWidth: 380, textAlign: 'center', paddingTop: 60, position: 'relative' }}>
        <button style={s.modeToggle} onClick={toggleDashMode} title="Toggle light/dark mode">{dashMode === 'dark' ? '☀️' : '🌙'}</button>
        <div style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: 600, fontSize: 34, color: c.text, marginTop: 40, marginBottom: 18, lineHeight: 1 }}>{getBrandParts().lead} <span style={{ color: c.accent }}>{getBrandParts().accent}</span></div>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8, fontFamily: "'Fredoka', sans-serif" }}>Admin access</div>
        <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 28, letterSpacing: 1 }}>Enter the admin password to manage games.</div>
        <input
          type="password"
          inputMode="numeric"
          style={{ ...s.input, textAlign: 'center', fontSize: 20, letterSpacing: 8, marginBottom: 14 }}
          placeholder="••••••"
          value={pwInput}
          onChange={e => setPwInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && tryUnlock()}
          autoFocus
        />
        {pwError && <div style={{ color: c.danger, fontSize: 12, marginBottom: 14 }}>{pwError}</div>}
        <button style={s.bigBtn} onClick={tryUnlock}>Unlock →</button>
      </div>
    </div>
  )

  // ── HOST MODE: LOADING / ERROR ────────────────────────────────────────────
  if (screen === 'hostloading') return (
    <div style={s.page}>
      <div style={{ ...s.container, textAlign: 'center', paddingTop: 120 }}>
        <div style={{ fontSize: 14, color: c.textMuted, letterSpacing: 1 }}>Loading your game…</div>
      </div>
    </div>
  )
  if (screen === 'hosterror') return (
    <div style={s.page}>
      <div style={{ ...s.container, textAlign: 'center', paddingTop: 120 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Invalid host link</div>
        <div style={{ fontSize: 13, color: c.textFaint, lineHeight: 1.6 }}>This link is missing or has the wrong host key.<br />Ask the game organizer to send you a fresh one.</div>
      </div>
    </div>
  )

  // ── HOME ──────────────────────────────────────────────────────────────────
  if (screen === 'home') return (
    <div style={s.page}>
      <div style={s.container}>
        <header style={s.header}>
          <button style={s.modeToggle} onClick={toggleDashMode} title="Toggle light/dark mode">{dashMode === 'dark' ? '☀️' : '🌙'}</button>
          <div style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: 600, fontSize: 42, color: c.text, margin: '4px auto 6px', lineHeight: 1 }}>{getBrandParts().lead} <span style={{ color: c.accent }}>{getBrandParts().accent}</span></div>
          <p style={s.tagline}>{BRAND_TAGLINE}</p>
        </header>
        {!showEditionPicker ? (
          <button style={s.bigBtn} onClick={() => setShowEditionPicker(true)}><span>＋</span> Create New Game</button>
        ) : (
          <div style={{ background: c.card, border: `1px solid ${c.border}`, borderRadius: 10, padding: 16 }}>
            <h2 style={{ ...s.sectionTitle, marginBottom: 12 }}>CHOOSE AN EDITION</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                ...Object.values(EDITIONS).filter(ed => ed.id !== 'buzzer').map(ed => ({ ...ed, onPick: () => startNewGame(ed.id) })),
                ...Object.values(BUZZER_PRESETS).map(p => ({ ...p, onPick: () => startBuzzerGame(p.id) })),
              ].map(ed => (
                <button key={ed.id} style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', background: c.cardAlt, border: `1px solid ${c.border}`, borderRadius: 14, padding: '14px 16px', cursor: 'pointer', color: c.text, fontFamily: "'Nunito Sans', sans-serif" }} onClick={ed.onPick}>
                  <span style={{ fontSize: 26 }}>{ed.emoji}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontWeight: 800, fontSize: 15 }}>{ed.label}</span>
                    <span style={{ fontSize: 12, color: c.textFaint, lineHeight: 1.4 }}>{ed.blurb}</span>
                  </span>
                </button>
              ))}
            </div>
            <button style={{ ...s.ghost, marginTop: 12 }} onClick={() => setShowEditionPicker(false)}>Cancel</button>
          </div>
        )}
        {games.length > 0 && (
          <div style={s.section}>
            <h2 style={s.sectionTitle}>YOUR GAMES</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {games.map(g => {
                const statusColor = g.status === 'active' ? c.success : g.status === 'finished' ? c.danger : c.accent
                return (
                  <div key={g.id} style={s.gameCard}>
                    <div>
                      <div style={s.gameCardTitle}>{g.title || 'Untitled'}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                        <span style={{ ...s.badge, background: statusColor, color: contrastColor(statusColor) }}>{g.status.toUpperCase()}</span>
                        <span style={s.meta}>{g.questionCount} Qs · {g.playerCount} players</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      {confirmDeleteId === g.id ? (
                        <>
                          <span style={{ fontSize: 12, fontWeight: 700, color: c.textMuted }}>Delete this game?</span>
                          <button style={s.ghost} onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                          <button style={{ ...s.ghost, color: '#fff', background: c.danger, borderColor: c.danger }}
                            onClick={() => { setConfirmDeleteId(null); deleteGame(g.id) }}>Delete</button>
                        </>
                      ) : (
                        <>
                          <button style={s.ghost} onClick={() => openManage(g.id)}>Manage</button>
                          <button style={{ ...s.ghost, color: c.danger }} onClick={() => setConfirmDeleteId(g.id)}>Delete</button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {games.length === 0 && (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🎲</div>
            <p style={{ color: c.textFaint, fontSize: 14 }}>No games yet — create your first one above!</p>
          </div>
        )}
      </div>
    </div>
  )

  // ── CREATE ────────────────────────────────────────────────────────────────
  if (screen === 'create') {
    const theme = getTheme(currentGame)
    const isBride = currentGame.edition === 'bride'
    const isSelf = isBride && currentGame.honoree === 'self'
    // Social Media edition: an optional "Collect" tab where the host texts a
    // survey link and guests submit their own posts (the host can still build
    // every question by hand in the Questions tab — both options stay available).
    const hasGuestSurvey = !isBride && getEditionConfig(currentGame.edition).hasGuestSurvey
    const isPublished = isHostMode || games.some(g => g.id === currentGame.id)
    const autosaveLabel = saving
      ? '● Saving…'
      : saveError
      ? `⚠ ${saveError}`
      : isPublished
      ? '✓ Saved'
      : (gameTitle.trim() && currentGame.questions.length > 0 ? '● Unsaved' : '')
    return (
    <div style={s.page}>
      <div style={s.container}>
        <div style={s.topBar}>
          <button style={s.back} onClick={async () => { await flushSave(); setScreen(isPublished ? 'manage' : 'home') }}>← {isPublished ? 'Back to Manage' : 'Back'}</button>
          <div style={{ textAlign: 'center' }}>
            <div style={s.step}>{isPublished ? 'EDIT GAME' : 'GAME SETUP'} · {currentGame.id}</div>
            {autosaveLabel && <div style={{ fontSize: 10, letterSpacing: 1, marginTop: 3, color: saveError ? c.danger : c.textFaint }}>{autosaveLabel}</div>}
          </div>
          <button style={s.modeToggle} onClick={toggleDashMode} title="Toggle light/dark mode">{dashMode === 'dark' ? '☀️' : '🌙'}</button>
        </div>
        <div style={s.tabs}>
          {(isBride ? ['survey', 'questions', 'customize', 'textpreview', 'preview'] : hasGuestSurvey ? ['questions', 'collect', 'customize', 'textpreview', 'preview'] : ['questions', 'customize', 'textpreview', 'preview']).map(t => {
            const label = t === 'textpreview' ? 'TEXT PREVIEW' : t === 'survey' ? (isSelf ? 'QUESTIONS' : 'SURVEY') : t === 'collect' ? 'COLLECT' : (t === 'questions' && isBride) ? 'BUILD TRIVIA' : t.toUpperCase()
            return <button key={t} style={{ ...s.tab, ...(activeTab === t ? s.tabOn : {}) }} onClick={() => setActiveTab(t)}>{label}</button>
          })}
        </div>

        {isBride && activeTab === 'survey' && (
          <>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>GAME TITLE</label>
              <input style={s.input} placeholder="e.g. Merry Christmas from Us!" value={gameTitle} onChange={e => setGameTitle(e.target.value)} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>WHO IS THIS TRIVIA GAME ABOUT?</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Making a quiz about someone else (a bride, a birthday friend)? Send them a survey. Making one about yourself, like a holiday card or "how well do you know me?" Just fill in your own answers.</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={{ ...s.revealModeBtn, ...(!isSelf ? s.revealModeBtnOn : {}) }} onClick={() => setCurrentGame(g => ({ ...g, honoree: 'other' }))}>💌 Someone else</button>
                <button style={{ ...s.revealModeBtn, ...(isSelf ? s.revealModeBtnOn : {}) }} onClick={() => setCurrentGame(g => ({ ...g, honoree: 'self', playMode: 'anytime' }))}>🙋 It's me (or us)</button>
              </div>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>{isSelf ? 'YOUR NAME (OR NAMES)' : 'THEIR NAME (OR NAMES)'}</label>
              <input style={s.input} placeholder={isSelf ? 'e.g. Moriah & Corey' : 'e.g. Sarah'} value={currentGame.brideName || ''} onChange={e => setCurrentGame(g => ({ ...g, brideName: e.target.value }))} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>HOW WILL PEOPLE PLAY?</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>{currentGame.playMode === 'anytime' ? 'No host needed. Text or post the link, and anyone who opens it takes the quiz on their own, whenever they like, then sees how they rank. Perfect for a virtual holiday card.' : 'Everyone plays together at a party while you run it from this dashboard, moving through the questions as a group.'}</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={{ ...s.revealModeBtn, ...(currentGame.playMode !== 'anytime' ? s.revealModeBtnOn : {}) }} onClick={() => setPlayMode('live')}>🎉 Live, with a host</button>
                <button style={{ ...s.revealModeBtn, ...(currentGame.playMode === 'anytime' ? s.revealModeBtnOn : {}) }} onClick={() => setPlayMode('anytime')}>💌 On their own, no host</button>
              </div>
            </div>

            {!isSelf && <>
            <div style={{ ...s.shareBox, borderColor: withAlpha(c.success, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>💌 STEP 1 — SEND THEM THE SURVEY</div>
              <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10, lineHeight: 1.5 }}>Tweak the questions below first if you like, then send this private link to your guest of honor. They fill in their real answers, and the guesses come later.</div>
              {currentGame.surveyKey && <div style={{ fontSize: 11, color: c.textMuted, wordBreak: 'break-all', marginBottom: 10, lineHeight: 1.5 }}>{getSurveyLink(currentGame)}</div>}
              <button style={{ ...s.copyBtn, background: c.success, color: c.successText }} onClick={copySurveyLink}>{surveyCopied ? '✓ Copied!' : 'Copy Survey Link'}</button>
            </div>

            <div style={{ ...s.shareBox, borderColor: withAlpha(surveyStatus.submitted ? c.success : c.accent, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: surveyStatus.submitted ? c.success : c.accent, marginBottom: 6 }}>📥 STEP 2 — THEIR ANSWERS</div>
              {surveyStatus.submitted ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 700, color: c.success, marginBottom: 6 }}>✓ {currentGame.brideName || 'Your guest of honor'} submitted their answers!</div>
                  <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 12 }}>{surveyStatus.count} of {currentGame.questions.length} answered. Pull them in to build the trivia, and you'll add the wrong-answer choices.</div>
                  <button style={{ ...s.bigBtn, background: c.success, color: c.successText, opacity: pullingAnswers ? 0.6 : 1 }} disabled={pullingAnswers} onClick={pullBrideAnswers}>{pullingAnswers ? 'Loading…' : '→ Build the Trivia'}</button>
                </>
              ) : (
                <div style={{ fontSize: 13, color: c.textMuted }}>
                  ⏳ Awaiting their answers…{surveyStatus.count > 0 && <span style={{ color: c.accent }}> ({surveyStatus.count} answered so far)</span>}
                  <div style={{ fontSize: 11, color: c.textFaint, marginTop: 6 }}>This updates automatically when they submit. Leave this open or check back later.</div>
                </div>
              )}
            </div>

            </>}
            <div style={s.section}>
              <h2 style={s.sectionTitle}>{isSelf ? 'YOUR QUESTIONS' : 'SURVEY QUESTIONS'} ({currentGame.questions.length})</h2>
              <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 16, lineHeight: 1.5 }}>{isSelf ? "Pick the questions people will guess. Reword, remove, or add your own, then fill in your real answers (and some wrong ones) in Build Trivia. Rounds just group them into sections." : 'These are what your guest of honor answers. Reword, remove, or add your own. Rounds just group them into sections.'}</div>
              <div style={{ background: withAlpha(c.accent, 0.07), border: `1px solid ${withAlpha(c.accent, 0.25)}`, borderRadius: 12, padding: '14px 16px', marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: c.text }}>🎄 Making a virtual holiday card?</div>
                  <button style={{ ...s.copyBtn, whiteSpace: 'nowrap' }} onClick={addHolidayPack}>Use the holiday card questions</button>
                </div>
                <div style={{ fontSize: 11.5, color: c.textMuted, marginTop: 6, lineHeight: 1.5 }}>Swaps these starter questions for a year-in-review quiz about you: trips, the dogs, Christmas at your house, who's more likely to… You can still reword or remove any of them.</div>
              </div>
              {currentGame.questions.map((q, i) => (
                <div key={q.id} style={s.qRow}>
                  <div style={s.qNum}>{q.bonus ? `⭐ Bonus` : q.round ? q.round : `Q${i + 1}`}</div>
                  <div style={{ flex: 1 }}>
                    <textarea style={{ ...s.textarea, minHeight: 48, marginBottom: 0 }} value={q.post} onChange={e => updateBridePrompt(q.id, e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <button style={{ ...s.arrowBtn, opacity: i === 0 ? 0.25 : 1 }} disabled={i === 0} onClick={() => moveQuestion(i, -1)} title="Move up">▲</button>
                    <button style={{ ...s.arrowBtn, opacity: i === currentGame.questions.length - 1 ? 0.25 : 1 }} disabled={i === currentGame.questions.length - 1} onClick={() => moveQuestion(i, 1)} title="Move down">▼</button>
                  </div>
                  <button style={s.x} onClick={() => removeQuestion(q.id)}>✕</button>
                </div>
              ))}
              <button style={{ ...s.editBtn, marginTop: 6 }} onClick={addBridePrompt}>＋ Add a question</button>
            </div>
            {isSelf
              ? <button style={{ ...s.bigBtn, marginTop: 24 }} onClick={() => setActiveTab('questions')}>Next: fill in your answers →</button>
              : <button style={{ ...s.bigBtn, opacity: (!gameTitle.trim()) ? 0.4 : 1, marginTop: 24 }} onClick={goToManage} disabled={!gameTitle.trim()}>Go to Share &amp; Manage →</button>}
          </>
        )}

        {activeTab === 'questions' && isBride && (
          <>
            <div style={s.section}>
              <h2 style={s.sectionTitle}>BUILD THE TRIVIA</h2>
              <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 16, lineHeight: 1.55 }}>
                Mark the correct answer with the ○ button, then fill in believable <strong>wrong</strong> answers. Edit any answer's wording (e.g. change "I" to "they"), drag the order with ▲▼ or tap <strong>Shuffle</strong> so the right answer isn't always first. Only need 2 or 3 options? Just leave the extra answers blank or remove them with ✕. Filling it out together with your guest of honor in person? Just type their answers here.
              </div>
              {isSelf && (
                <div style={{ fontSize: 12, color: c.accent, background: withAlpha(c.accent, 0.07), border: `1px solid ${withAlpha(c.accent, 0.2)}`, borderRadius: 6, padding: '12px 14px', marginBottom: 16 }}>
                  Type your real answer to each question and tap ○ to mark it correct, then add a few believable wrong answers to keep everyone guessing.
                </div>
              )}
              {!isSelf && !surveyStatus.submitted && currentGame.questions.every(q => !q.brideAnswer) && (
                <div style={{ fontSize: 12, color: c.accent, background: withAlpha(c.accent, 0.07), border: `1px solid ${withAlpha(c.accent, 0.2)}`, borderRadius: 6, padding: '12px 14px', marginBottom: 16 }}>
                  Your guest of honor hasn't submitted their survey yet, but you can fill their answers in right here (great for doing it together in person), or send them the link from the <strong>Survey</strong> tab.
                </div>
              )}
              {currentGame.questions.map((q, i) => {
                const choices = q.choices || []
                const filled = choices.filter(ch => ch && ch.trim()).length
                const correctSet = !!q.author && choices.some(ch => ch === q.author)
                const photosOpen = openPhotos[q.id] ?? !!(q.questionImage || q.revealImage || q.revealNote)
                return (
                  <div key={q.id} style={{ ...s.qRow, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <div style={s.qNum}>{q.bonus ? '⭐' : ''}Q{i + 1}</div>
                      <textarea style={{ ...s.textarea, minHeight: 44, marginBottom: 0, flex: 1 }} value={q.post} placeholder="Type the question…" onChange={e => updateBridePrompt(q.id, e.target.value)} />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <button style={{ ...s.arrowBtn, opacity: i === 0 ? 0.25 : 1 }} disabled={i === 0} onClick={() => moveQuestion(i, -1)} title="Move question up">▲</button>
                        <button style={{ ...s.arrowBtn, opacity: i === currentGame.questions.length - 1 ? 0.25 : 1 }} disabled={i === currentGame.questions.length - 1} onClick={() => moveQuestion(i, 1)} title="Move question down">▼</button>
                      </div>
                      <button style={s.x} onClick={() => removeQuestion(q.id)} title="Remove question">✕</button>
                    </div>
                    {q.bonus && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: withAlpha(c.accent, 0.08), border: `1px solid ${withAlpha(c.accent, 0.3)}`, borderRadius: 10, padding: '8px 12px' }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: c.accent }}>⭐ BONUS QUESTION</span>
                        <span style={{ fontSize: 12, color: c.textMuted }}>worth</span>
                        {BONUS_POINT_OPTIONS.map(n => (
                          <button key={n} style={{ ...s.ghost, padding: '3px 10px', borderRadius: 14, border: `1px solid ${questionPoints(q) === n ? c.accent : c.border}`, background: questionPoints(q) === n ? withAlpha(c.accent, 0.15) : 'none', color: questionPoints(q) === n ? c.accent : c.textMuted, fontWeight: 700 }} onClick={() => setQuestionImage(q.id, 'points', n)}>{n} pts</button>
                        ))}
                        <button style={{ ...s.ghost, marginLeft: 'auto', fontSize: 11 }} onClick={() => setQuestionImage(q.id, 'bonus', false)}>Make it a normal question</button>
                      </div>
                    )}
                    {q.brideSurveyId && <span style={{ ...chip(c.success), alignSelf: 'flex-start' }}>💡 their own question</span>}
                    {q.passedByBride && !correctSet && <span style={{ ...chip(c.accent), alignSelf: 'flex-start' }}>⤼ they passed, fill it in or remove it</span>}

                    {choices.map((ch, idx) => {
                      const isCorrect = ch !== '' && ch === q.author
                      return (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <label title="Mark as the correct answer" style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', color: isCorrect ? c.success : c.textFaint, fontSize: 10, fontWeight: 700, minWidth: 62, whiteSpace: 'nowrap' }}>
                            <input type="radio" name={`correct-${q.id}`} checked={isCorrect} onChange={() => setBrideCorrect(q.id, idx)} style={{ accentColor: c.success, width: 16, height: 16 }} />
                            {isCorrect ? '✓ correct' : ''}
                          </label>
                          <input style={{ ...s.input, borderColor: isCorrect ? withAlpha(c.success, 0.6) : c.border }} placeholder={`Answer ${idx + 1}`} value={ch} onChange={e => updateBrideChoiceText(q.id, idx, e.target.value)} />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <button style={{ ...s.arrowBtn, opacity: idx === 0 ? 0.25 : 1 }} disabled={idx === 0} onClick={() => moveBrideChoice(q.id, idx, -1)} title="Move answer up">▲</button>
                            <button style={{ ...s.arrowBtn, opacity: idx === choices.length - 1 ? 0.25 : 1 }} disabled={idx === choices.length - 1} onClick={() => moveBrideChoice(q.id, idx, 1)} title="Move answer down">▼</button>
                          </div>
                          <button style={{ ...s.x, opacity: choices.length <= 2 ? 0.3 : 1 }} disabled={choices.length <= 2} onClick={() => removeBrideChoice(q.id, idx)} title="Remove answer">✕</button>
                        </div>
                      )
                    })}

                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                      {choices.length < 6 && <button style={s.ghost} onClick={() => addBrideChoice(q.id)}>＋ Add answer</button>}
                      <button style={s.ghost} onClick={() => shuffleBrideChoices(q.id)}>🔀 Shuffle order</button>
                      {!q.bonus && <button style={s.ghost} onClick={() => addBonusAfter(q.id)} title="Add a bonus question right after this one">⭐ Add bonus follow-up</button>}
                      <button style={s.ghost} onClick={() => setOpenPhotos(o => ({ ...o, [q.id]: !photosOpen }))}>📷 {photosOpen ? 'Hide photos & story' : (q.questionImage || q.revealImage || q.revealNote) ? 'Photos & story ✓' : 'Add photos & story'}</button>
                    </div>
                    {photosOpen && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <ImageUploadSlot label="QUESTION PHOTO" hint="Shown while people guess" value={q.questionImage} onChange={v => setQuestionImage(q.id, 'questionImage', v)} accentColor={c.accent} cropAspect={1} />
                        <ImageUploadSlot label="REVEAL PHOTO" hint="Shown after they answer" value={q.revealImage} onChange={v => setQuestionImage(q.id, 'revealImage', v)} accentColor={c.success} cropAspect={1} />
                      </div>
                    )}
                    {photosOpen && (
                      <div>
                        <label style={s.label}>THE STORY BEHIND IT <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
                        <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Pops up after they answer, right or wrong. A life update, the backstory, the funny details.</div>
                        <textarea style={{ ...s.textarea, minHeight: 80, marginBottom: 0 }} placeholder="e.g. It was Biscuit! On March 3rd he ate a whole sock and needed surgery. He's totally fine now, and still eats socks." value={q.revealNote || ''} onChange={e => setQuestionImage(q.id, 'revealNote', e.target.value)} />
                      </div>
                    )}
                    {filled < 2 && <div style={{ fontSize: 11, color: c.danger }}>⚠ Add at least 2 answers.</div>}
                    {filled >= 2 && !correctSet && <div style={{ fontSize: 11, color: c.danger }}>⚠ Tap ○ to mark the correct answer.</div>}
                  </div>
                )
              })}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                <button style={s.editBtn} onClick={addBrideBuiltQuestion}>＋ Add a question</button>
                <button style={s.editBtn} onClick={addHolidayPack}>🎄 Holiday card questions</button>
              </div>
            </div>
            {saveError && <div style={{ color: c.danger, fontSize: 12, marginTop: 12 }}>{saveError}</div>}
            <div style={{ fontSize: 11, color: c.textFaint, textAlign: 'center', marginTop: 20, marginBottom: 8 }}>Your changes save automatically as you go.</div>
            <button
              style={{ ...s.bigBtn, opacity: (!gameTitle.trim() || currentGame.questions.length === 0) ? 0.4 : 1 }}
              onClick={goToManage}
              disabled={!gameTitle.trim() || currentGame.questions.length === 0}
            >{isPublished ? 'Go to Share & Manage →' : 'Save & Get Share Link →'}</button>
          </>
        )}

        {hasGuestSurvey && activeTab === 'collect' && (
          <>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>GAME TITLE</label>
              <input style={s.input} placeholder="e.g. Sarah's Bachelorette Party 🎉" value={gameTitle} onChange={e => setGameTitle(e.target.value)} />
            </div>

            <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 20, lineHeight: 1.55 }}>
              Don't want to dig up everyone's posts yourself? Text this link to the whole group. Each guest adds a few of their <strong>own</strong> posts — a caption, a hot take, a throwback screenshot — and it all lands here. You pull them in and put on the final touches. (Prefer to build it all yourself? Just use the <strong>Questions</strong> tab — both ways work.)
            </div>

            <div style={{ ...s.shareBox, borderColor: withAlpha(c.success, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>📣 STEP 1 — SEND GUESTS THE LINK</div>
              <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10, lineHeight: 1.5 }}>One link for everyone — text it, drop it in the group chat, or share it however you like. Guests just add their name and their posts.</div>
              {currentGame.surveyKey && <div style={{ fontSize: 11, color: c.textMuted, wordBreak: 'break-all', marginBottom: 10, lineHeight: 1.5 }}>{getGuestSurveyLink(currentGame)}</div>}
              <button style={{ ...s.copyBtn, background: c.success, color: c.successText }} onClick={copyGuestSurveyLink}>{surveyCopied ? '✓ Copied!' : 'Copy Guest Survey Link'}</button>
              <div style={{ marginTop: 14 }}>
                <label style={s.label}>DEADLINE (OPTIONAL)</label>
                <input style={s.input} placeholder="e.g. this Friday" defaultValue={currentGame.collectDeadline || ''}
                  onBlur={async e => { const v = e.target.value.trim(); const updated = { ...currentGame, collectDeadline: v }; setCurrentGame(updated); await saveGame({ ...updated, title: gameTitle }) }} />
                <div style={{ fontSize: 11, color: c.textFaint, marginTop: 4, lineHeight: 1.5 }}>Shown on the guest survey to nudge people to add their posts in time.</div>
              </div>
            </div>

            <div style={{ ...s.shareBox, borderColor: withAlpha((surveyStatus.posts > 0) ? c.success : c.accent, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: (surveyStatus.posts > 0) ? c.success : c.accent, marginBottom: 6 }}>📥 STEP 2 — WHAT'S COME IN</div>
              {surveyStatus.posts > 0 ? (
                <>
                  <div style={{ fontSize: 14, fontWeight: 700, color: c.success, marginBottom: 6 }}>✓ {surveyStatus.posts} {surveyStatus.posts === 1 ? 'post' : 'posts'} from {surveyStatus.contributors} {surveyStatus.contributors === 1 ? 'guest' : 'guests'}</div>
                  <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 12 }}>Pull them into the game — each becomes a "Who Posted This?" question, with the guess options filled in from everyone who contributed. You can keep pulling as more come in.</div>
                  <button style={{ ...s.bigBtn, background: c.success, color: c.successText, opacity: pullingAnswers ? 0.6 : 1 }} disabled={pullingAnswers} onClick={pullGuestSubmissions}>{pullingAnswers ? 'Loading…' : '→ Pull posts into the game'}</button>
                </>
              ) : (
                <div style={{ fontSize: 13, color: c.textMuted }}>
                  ⏳ No posts yet — this updates on its own as guests submit.
                  <div style={{ fontSize: 11, color: c.textFaint, marginTop: 6 }}>Leave this open or check back later. Then pull them in and polish in the Questions tab.</div>
                </div>
              )}
            </div>

            <button style={{ ...s.bigBtn, opacity: (!gameTitle.trim()) ? 0.4 : 1, marginTop: 8 }} onClick={goToManage} disabled={!gameTitle.trim()}>Go to Share &amp; Manage →</button>
          </>
        )}

        {activeTab === 'questions' && !isBride && (
          <>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>GAME TITLE</label>
              <input style={s.input} placeholder="e.g. Sarah's Bachelorette Party 🎉" value={gameTitle} onChange={e => setGameTitle(e.target.value)} />
            </div>
            {hasGuestSurvey && (
              <div style={{ fontSize: 12, color: c.accent, background: withAlpha(c.accent, 0.07), border: `1px solid ${withAlpha(c.accent, 0.2)}`, borderRadius: 6, padding: '12px 14px', marginBottom: 16, lineHeight: 1.5 }}>
                💡 Don't want to source every post yourself? Open the <button style={{ background: 'none', border: 'none', padding: 0, color: c.accent, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }} onClick={() => setActiveTab('collect')}>Collect</button> tab to text guests a survey and have them add their own.
              </div>
            )}
            <div style={s.section}>
              <h2 style={s.sectionTitle}>QUESTIONS ({currentGame.questions.length})</h2>
              {currentGame.questions.map((q, i) => (
                <div key={q.id} style={s.qRow}>
                  <div style={s.qNum}>Q{i + 1}</div>
                  {editingId === q.id ? (
                    <div style={{ flex: 1 }}>
                      <label style={s.label}>PROMPT TEXT</label>
                      <div style={{ fontSize: 11, color: c.textFaint, marginTop: -12, marginBottom: 10 }}>The caption, quote, or question shown to players</div>
                      <textarea style={s.textarea} value={editDraft.post} onChange={e => setEditDraft(d => ({ ...d, post: e.target.value }))} />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 4 }}>
                        <ImageUploadSlot label="QUESTION IMAGE" hint="Shown while players are guessing" value={editDraft.questionImage} onChange={v => setEditDraft(d => ({ ...d, questionImage: v }))} accentColor={c.accent} cropAspect={1} />
                        <ImageUploadSlot label="REVEAL IMAGE" hint="Shown after everyone answers" value={editDraft.revealImage} onChange={v => setEditDraft(d => ({ ...d, revealImage: v }))} accentColor={c.success} cropAspect={1} />
                      </div>
                      <label style={s.label}>THE STORY BEHIND IT <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
                      <textarea style={{ ...s.textarea, minHeight: 70 }} placeholder="Shown to everyone after they answer, right or wrong" value={editDraft.revealNote || ''} onChange={e => setEditDraft(d => ({ ...d, revealNote: e.target.value }))} />
                      <label style={s.label}>CORRECT ANSWER</label>
                      <input style={{ ...s.input, marginBottom: 16 }} placeholder="Must exactly match one choice" value={editDraft.author} onChange={e => setEditDraft(d => ({ ...d, author: e.target.value }))} />
                      <label style={s.label}>QUESTION PROMPT OVERRIDE <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
                      <input style={{ ...s.input, marginBottom: 16 }} placeholder={`Leave blank to use the game default: "${theme.questionLabel}"`} value={editDraft.questionLabel} onChange={e => setEditDraft(d => ({ ...d, questionLabel: e.target.value }))} />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <label style={{ ...s.label, marginBottom: 0 }}>ANSWER CHOICES</label>
                        <select style={{ ...s.input, width: 70, padding: '6px 8px', fontSize: 12 }} value={editDraft.choices.length} onChange={e => setEditDraft(d => ({ ...d, choices: resizeChoices(d.choices, Number(e.target.value)) }))}>
                          {Array.from({ length: 9 }, (_, n) => n + 2).map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                        {editDraft.choices.map((val, ci) => (
                          <input key={ci} style={s.input} placeholder={`Choice ${ci + 1}`} value={val} onChange={e => updateEditChoice(ci, e.target.value)} />
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button style={s.addBtn} onClick={saveEditQuestion}>✓ Save Question</button>
                        <button style={s.ghost} onClick={cancelEditQuestion}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ flex: 1 }}>
                        {q.questionImage && <img src={q.questionImage} alt="" style={{ width: 80, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 4, marginBottom: 6 }} />}
                        <div style={s.qText}>"{q.post}"</div>
                        <div style={s.qSub}>✓ {q.author} · {q.choices.join(', ')}</div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                          {q.questionImage && <span style={chip(c.accent)}>📷 question img</span>}
                          {q.revealImage && <span style={chip(c.success)}>🎉 reveal img</span>}
                          {q.revealNote && <span style={chip(c.success)}>📝 story</span>}
                          {q.questionLabel?.trim() && <span style={chip(c.accent)}>💬 "{q.questionLabel}"</span>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <button style={{ ...s.arrowBtn, opacity: i === 0 ? 0.25 : 1 }} disabled={i === 0} onClick={() => moveQuestion(i, -1)} title="Move up">▲</button>
                        <button style={{ ...s.arrowBtn, opacity: i === currentGame.questions.length - 1 ? 0.25 : 1 }} disabled={i === currentGame.questions.length - 1} onClick={() => moveQuestion(i, 1)} title="Move down">▼</button>
                      </div>
                      <button style={s.editIconBtn} onClick={() => startEditQuestion(q)} title="Edit question">✎</button>
                      <button style={s.x} onClick={() => removeQuestion(q.id)}>✕</button>
                    </>
                  )}
                </div>
              ))}
              {answersExist && (
                <div style={{ fontSize: 11, color: c.accent, background: withAlpha(c.accent, 0.07), border: `1px solid ${withAlpha(c.accent, 0.2)}`, borderRadius: 4, padding: '10px 14px', marginTop: 4 }}>
                  ⚠ Players have already answered some questions — editing, reordering, or removing questions now can mix up their scores. Best to reset the game after big changes.
                </div>
              )}
            </div>

            <div style={s.addBox}>
              <h3 style={s.addTitle}>ADD A QUESTION</h3>
              <label style={s.label}>PROMPT TEXT</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -12, marginBottom: 10 }}>The caption, quote, or question shown to players</div>
              <textarea style={s.textarea} placeholder="e.g. Who is in the pic with this caption? 'Double, Double, Toil &amp; Trouble'" value={newPost.post} onChange={e => setNewPost(p => ({ ...p, post: e.target.value }))} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 4 }}>
                <ImageUploadSlot label="QUESTION IMAGE" hint="Shown while players are guessing" value={newPost.questionImage} onChange={v => setNewPost(p => ({ ...p, questionImage: v }))} accentColor={c.accent} cropAspect={1} />
                <ImageUploadSlot label="REVEAL IMAGE" hint="Shown after everyone answers" value={newPost.revealImage} onChange={v => setNewPost(p => ({ ...p, revealImage: v }))} accentColor={c.success} cropAspect={1} />
              </div>
              <label style={s.label}>THE STORY BEHIND IT <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
              <textarea style={{ ...s.textarea, minHeight: 70 }} placeholder="Shown to everyone after they answer, right or wrong" value={newPost.revealNote || ''} onChange={e => setNewPost(p => ({ ...p, revealNote: e.target.value }))} />
              <label style={s.label}>CORRECT ANSWER</label>
              <input style={{ ...s.input, marginBottom: 16 }} placeholder="Must exactly match one choice" value={newPost.author} onChange={e => setNewPost(p => ({ ...p, author: e.target.value }))} />
              <label style={s.label}>QUESTION PROMPT OVERRIDE <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
              <input style={{ ...s.input, marginBottom: 16 }} placeholder={`Leave blank to use the game default: "${theme.questionLabel}"`} value={newPost.questionLabel} onChange={e => setNewPost(p => ({ ...p, questionLabel: e.target.value }))} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <label style={{ ...s.label, marginBottom: 0 }}>ANSWER CHOICES</label>
                <select style={{ ...s.input, width: 70, padding: '6px 8px', fontSize: 12 }} value={newPost.choices.length} onChange={e => setNewPost(p => ({ ...p, choices: resizeChoices(p.choices, Number(e.target.value)) }))}>
                  {Array.from({ length: 9 }, (_, n) => n + 2).map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                {newPost.choices.map((val, i) => (
                  <input key={i} style={s.input} placeholder={`Choice ${i + 1}`} value={val} onChange={e => updateChoice(i, e.target.value)} />
                ))}
              </div>
              <button style={s.addBtn} onClick={addQuestion}>Add Question →</button>
            </div>

            {saveError && <div style={{ color: c.danger, fontSize: 12, marginTop: 12, padding: '10px 14px', background: withAlpha(c.danger, 0.07), borderRadius: 4 }}>{saveError}</div>}
            <div style={{ fontSize: 11, color: c.textFaint, textAlign: 'center', marginTop: 20, marginBottom: 8 }}>Your changes save automatically as you go.</div>
            <button
              style={{ ...s.bigBtn, opacity: (!gameTitle.trim() || currentGame.questions.length === 0) ? 0.4 : 1 }}
              onClick={goToManage}
              disabled={!gameTitle.trim() || currentGame.questions.length === 0}
            >{isPublished ? 'Go to Share & Manage →' : 'Save & Get Share Link →'}</button>
          </>
        )}

        {activeTab === 'customize' && (
          <div>
            <div style={{ marginBottom: 20 }}>
              <label style={s.label}>GAME NAME</label>
              <input style={s.input} placeholder="e.g. Sarah's Bachelorette Party 🎉" value={gameTitle} onChange={e => setGameTitle(e.target.value)} />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={s.label}>TAGLINE</label>
              <input style={s.input} placeholder="Shown under the logo on the join screen" value={theme.tagline} onChange={e => updateTheme({ tagline: e.target.value })} />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={s.label}>QUESTION PROMPT</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Shown above the answer choices — default for every question. You can also override it per question when adding or editing one, e.g. "WHO DREW THIS?" for a doodle round.</div>
              <input style={s.input} placeholder="e.g. WHO SAID THIS? or WHO'S IN THE PHOTO?" value={theme.questionLabel} onChange={e => updateTheme({ questionLabel: e.target.value })} />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={s.label}>HOW PEOPLE PLAY</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Live is a party: you host, start the game, and move everyone through the questions together. No host is for sending a link (a text, a group chat, Instagram, a holiday card): whoever opens it takes the quiz on their own, sees the answers as they go, and lands on a leaderboard that fills in as more people play.</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={{ ...s.revealModeBtn, ...(currentGame.playMode !== 'anytime' ? s.revealModeBtnOn : {}) }} onClick={() => setPlayMode('live')}>🎉 Live, with a host</button>
                <button style={{ ...s.revealModeBtn, ...(currentGame.playMode === 'anytime' ? s.revealModeBtnOn : {}) }} onClick={() => setPlayMode('anytime')}>💌 On their own, no host</button>
              </div>
            </div>
            {currentGame.playMode !== 'anytime' && <div style={{ marginBottom: 8 }}>
              <label style={s.label}>ANSWER REVEAL</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Auto shows each player the correct answer right after they submit. Manual keeps it hidden for everyone until you reveal it from your dashboard — good for building suspense or stopping players peeking at each other's screens.</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={{ ...s.revealModeBtn, ...((currentGame.revealMode || 'auto') === 'auto' ? s.revealModeBtnOn : {}) }} onClick={() => setRevealMode('auto')}>⚡ Auto</button>
                <button style={{ ...s.revealModeBtn, ...(currentGame.revealMode === 'manual' ? s.revealModeBtnOn : {}) }} onClick={() => setRevealMode('manual')}>🎬 Manual</button>
              </div>
            </div>}
            <div style={{ marginBottom: 8 }}>
              <label style={s.label}>{currentGame.playMode === 'anytime' ? 'WELCOME MESSAGE' : 'LOBBY WELCOME MESSAGE'}</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>{currentGame.playMode === 'anytime' ? 'Shown on the first screen, like the note inside a card. Leave blank to skip it. Line breaks are kept.' : 'Shown to players while they wait in the lobby for you to start. Leave blank to skip it. Line breaks are kept.'}</div>
              <textarea
                style={{ ...s.textarea, minHeight: 160 }}
                placeholder={currentGame.edition === 'bride'
                  ? "e.g. Skipping the paper cards this year! 🎄\nSee how well you know our year.\n\nLove, Moriah & Corey"
                  : "e.g. Welcome to the party! 🎉\nGet ready to find out how well you really know each other..."}
                value={theme.welcomeMessage}
                onChange={e => updateTheme({ welcomeMessage: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: 8, marginTop: 8 }}>
              <label style={s.label}>GOODBYE PAGE (OPTIONAL)</label>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8, lineHeight: 1.5 }}>A last page people can open after the leaderboard: a thank-you, a holiday wish, a photo. Leave it all blank to skip it.</div>
              <textarea
                style={{ ...s.textarea, minHeight: 120 }}
                placeholder={isHolidayTheme(theme)
                  ? "e.g. Thanks for playing! We hope it made you smile. 🎄\nMerry Christmas and a happy New Year!\n\nLove, Moriah & Corey"
                  : "e.g. Thanks for playing! We hope you had as much fun as we did. 💛"}
                value={theme.goodbyeMessage || ''}
                onChange={e => updateTheme({ goodbyeMessage: e.target.value })}
              />
              <div style={{ maxWidth: 260, marginTop: 10 }}>
                <ImageUploadSlot label="GOODBYE PHOTO" hint="Optional, e.g. a family photo" value={theme.goodbyePhoto || null} onChange={v => updateTheme({ goodbyePhoto: v })} accentColor={c.accent} cropAspect={4 / 3} maxDim={1100} />
              </div>
              <div style={{ fontSize: 11, color: c.textFaint, margin: '12px 0 6px' }}>Optional button on that page, e.g. a registry, a photo album, or a shop:</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8 }}>
                <input style={s.input} placeholder="Button text, e.g. See our photo album" value={theme.endLinkLabel || ''} onChange={e => updateTheme({ endLinkLabel: e.target.value })} />
                <input style={s.input} placeholder="https://…" value={theme.endLinkUrl || ''} onChange={e => updateTheme({ endLinkUrl: e.target.value })} />
              </div>
              {SHOP_URL && (
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 14, fontSize: 12.5, color: c.textMuted, cursor: 'pointer', lineHeight: 1.45 }}>
                  <input type="checkbox" checked={theme.showMakeYourOwn !== false} onChange={e => updateTheme({ showMakeYourOwn: e.target.checked })} style={{ marginTop: 2 }} />
                  <span>Show a small "make your own" link at the very end, so guests who loved it can get their own game.</span>
                </label>
              )}
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>QUICK PRESETS</h2>
              <div style={s.presetGrid}>
                {THEME_PRESETS.map(preset => (
                  <button key={preset.id} style={s.presetBtn} onClick={() => applyPreset(preset)}>
                    <span style={{ fontSize: 22 }}>{preset.emoji}</span>
                    <span style={{ display: 'flex', gap: 4 }}>
                      {[preset.theme.primaryColor, preset.theme.secondaryColor, preset.theme.backgroundColor].map((swatch, i) => (
                        <span key={i} style={{ width: 12, height: 12, borderRadius: '50%', background: swatch, border: `1px solid ${withAlpha(c.text, 0.2)}` }} />
                      ))}
                    </span>
                    <span style={{ fontSize: 11, color: c.textMuted, textAlign: 'center' }}>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>CHARACTERS</h2>
              <div style={{ fontSize: 11, color: c.textFaint, marginTop: -6, marginBottom: 10 }}>The creatures players pick when they join. Holiday outfits come on automatically with the Cozy Christmas look.</div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button style={{ ...s.revealModeBtn, ...(!isHolidayTheme(theme) ? s.revealModeBtnOn : {}) }} onClick={() => updateTheme({ avatarStyle: 'classic' })}>Classic</button>
                <button style={{ ...s.revealModeBtn, ...(isHolidayTheme(theme) ? s.revealModeBtnOn : {}) }} onClick={() => updateTheme({ avatarStyle: 'holiday' })}>🎄 Holiday outfits</button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                {AVATARS.map(a => <Avatar key={a.id} id={a.id} size={40} holiday={isHolidayTheme(theme)} />)}
              </div>
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>COLORS</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <ColorField s={s} label="PRIMARY" value={theme.primaryColor} onChange={v => updateTheme({ primaryColor: v })} />
                <ColorField s={s} label="SECONDARY" value={theme.secondaryColor} onChange={v => updateTheme({ secondaryColor: v })} />
                <ColorField s={s} label="BACKGROUND" value={theme.backgroundColor} onChange={v => updateTheme({ backgroundColor: v })} />
                <ColorField s={s} label="CARD" value={theme.cardColor} onChange={v => updateTheme({ cardColor: v })} />
                <ColorField s={s} label="TEXT" value={theme.textColor} onChange={v => updateTheme({ textColor: v })} />
              </div>
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>FONTS</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label style={s.label}>HEADING FONT</label>
                  <select style={s.input} value={theme.headingFont} onChange={e => updateTheme({ headingFont: e.target.value })}>
                    {FONT_OPTIONS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </div>
                <div>
                  <label style={s.label}>BODY FONT</label>
                  <select style={s.input} value={theme.bodyFont} onChange={e => updateTheme({ bodyFont: e.target.value })}>
                    {FONT_OPTIONS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>BRANDING IMAGES</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <ImageUploadSlot label="LOGO" hint="Shown instead of the text logo" value={theme.logoImage} onChange={v => updateTheme({ logoImage: v })} accentColor={theme.primaryColor} />
                <ImageUploadSlot label="BACKGROUND IMAGE" hint="Faint full-page background" value={theme.backgroundImage} onChange={v => updateTheme({ backgroundImage: v })} accentColor={theme.secondaryColor} maxDim={1600} />
              </div>
            </div>

            <div style={s.section}>
              <h2 style={s.sectionTitle}>LIVE PREVIEW</h2>
              <ThemePreview theme={theme} title={gameTitle} />
            </div>
          </div>
        )}

        {activeTab === 'textpreview' && (() => {
          const lp = currentGame.linkPreview || {}
          const on = !!lp.enabled
          const resolved = resolvePreview(currentGame)
          const scale = 0.27
          const standardImg = isBride ? '/og-bride-player.png' : '/og-image.png'
          const standardTitle = isBride ? "You're Invited 🎉" : "That's So Them"
          return (
            <div>
              <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 18, lineHeight: 1.55 }}>This is what people see when you text, email or post your game link, before they even tap it. For a virtual holiday card, it's the front of the card.</div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 22 }}>
                <button style={{ ...s.revealModeBtn, ...(!on ? s.revealModeBtnOn : {}) }} onClick={() => updateLinkPreview({ enabled: false })}>Standard preview</button>
                <button style={{ ...s.revealModeBtn, ...(on ? s.revealModeBtnOn : {}) }} onClick={() => updateLinkPreview({ enabled: true })}>✨ Make it ours</button>
              </div>

              <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 320px', minWidth: 300 }}>
                  {on ? (
                    <>
                      <label style={s.label}>MESSAGE IDEAS</label>
                      <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Tap one to start, then make it yours below.</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18 }}>
                        {PREVIEW_MESSAGES.map((m, i) => (
                          <button key={i} style={{ textAlign: 'left', background: c.card, border: `1px solid ${c.border}`, borderRadius: 10, padding: '9px 12px', cursor: 'pointer', fontFamily: 'inherit', color: c.text }} onClick={() => updateLinkPreview({ headline: fillNames(m.headline, currentGame), subline: fillNames(m.subline, currentGame) })}>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>{fillNames(m.headline, currentGame)}</div>
                            <div style={{ fontSize: 11.5, color: c.textMuted, marginTop: 2 }}>{m.subline}</div>
                          </button>
                        ))}
                      </div>
                      <label style={s.label}>HEADLINE ON THE CARD</label>
                      <input style={{ ...s.input, marginBottom: 14 }} placeholder={resolved.headline} value={lp.headline || ''} onChange={e => updateLinkPreview({ headline: e.target.value })} />
                      <label style={s.label}>SMALLER LINE <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
                      <input style={{ ...s.input, marginBottom: 14 }} placeholder="e.g. We made you a quiz instead of a card." value={lp.subline ?? ''} onChange={e => updateLinkPreview({ subline: e.target.value })} />
                      <label style={s.label}>BOLD LINE UNDER THE PICTURE <span style={{ textTransform: 'none', fontWeight: 400 }}>(optional)</span></label>
                      <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Messages shows this under the card. Leave blank to repeat your headline.</div>
                      <input style={{ ...s.input, marginBottom: 18 }} placeholder={resolved.headline} value={lp.title || ''} onChange={e => updateLinkPreview({ title: e.target.value })} />

                      <label style={s.label}>LAYOUT</label>
                      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                        {PREVIEW_LAYOUTS.map(l => (
                          <button key={l.id} style={{ ...s.revealModeBtn, flex: '1 1 90px', ...((lp.layout || 'cozy') === l.id ? s.revealModeBtnOn : {}) }} onClick={() => updateLinkPreview({ layout: l.id })}>{l.label}{l.needsPhoto ? ' 📷' : ''}</button>
                        ))}
                      </div>
                      {(PREVIEW_LAYOUTS.find(l => l.id === (lp.layout || 'cozy'))?.needsPhoto || lp.photo) && (
                        <div style={{ marginBottom: 14, maxWidth: 240 }}>
                          <ImageUploadSlot label="CARD PHOTO" hint={lp.photo ? 'Shown on the Photo card and Polaroid layouts' : 'Add a photo to use this layout (a family pic, the dog...)'} value={lp.photo || null} onChange={v => updateLinkPreview({ photo: v })} accentColor={c.accent} cropAspect={1} maxDim={900} />
                        </div>
                      )}
                      <label style={s.label}>SPRINKLES</label>
                      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                        {PREVIEW_DECOR.map(d => (
                          <button key={d.id} style={{ ...s.revealModeBtn, ...(resolved.decor === d.id ? s.revealModeBtnOn : {}) }} onClick={() => updateLinkPreview({ decor: d.id })}>{d.label}</button>
                        ))}
                      </div>
                      <div style={{ fontSize: 11, color: c.textFaint, lineHeight: 1.5 }}>Colors follow your Customize theme.</div>
                    </>
                  ) : (
                    <div style={{ fontSize: 13, color: c.textMuted, lineHeight: 1.6 }}>Right now your link shows the standard That's So Them card. Tap <strong>✨ Make it ours</strong> to put your names, your message and a photo on it.</div>
                  )}
                </div>

                <div style={{ flex: '0 0 auto' }}>
                  <label style={s.label}>HOW IT LOOKS IN MESSAGES</label>
                  <div style={{ width: CARD_W * scale + 40, background: '#ffffff', borderRadius: 26, padding: '22px 20px', boxShadow: `0 12px 30px -18px ${withAlpha('#000000', 0.5)}`, border: `1px solid ${c.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                      <div style={{ background: '#0b84fe', color: '#fff', fontSize: 13, padding: '7px 12px', borderRadius: 16, fontFamily: '-apple-system, Helvetica, Arial, sans-serif' }}>{on ? 'Merry Christmas!! Play this 🎄' : 'Play this!'}</div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div style={{ width: CARD_W * scale, borderRadius: 16, overflow: 'hidden', background: '#e9e9eb', fontFamily: '-apple-system, Helvetica, Arial, sans-serif' }}>
                        <div style={{ width: CARD_W * scale, height: CARD_H * scale, overflow: 'hidden', position: 'relative' }}>
                          {on
                            ? <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: CARD_W, height: CARD_H, position: 'absolute', left: 0, top: 0 }}>{previewCard(createElement, currentGame)}</div>
                            : <img src={standardImg} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
                        </div>
                        <div style={{ padding: '8px 12px 10px' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#111', lineHeight: 1.3 }}>{on ? resolved.title : standardTitle}</div>
                          <div style={{ fontSize: 11.5, color: '#8a8a8e', marginTop: 2 }}>{window.location.host.includes('localhost') ? 'thatssothem.netlify.app' : window.location.host}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                  {on && <div style={{ fontSize: 11, color: c.textFaint, marginTop: 10, maxWidth: CARD_W * scale + 40, lineHeight: 1.5 }}>Phones remember a link's preview, so each change makes a fresh link. After editing, copy your link again from Share &amp; Manage.</div>}
                </div>
              </div>
            </div>
          )
        })()}

        {activeTab === 'preview' && (
          <div>
            <button style={{ ...s.bigBtn, marginBottom: 28 }} onClick={() => startMockPreview('create')}>🎮 Play as a Guest (Preview)</button>
            <h2 style={s.sectionTitle}>PREVIEW</h2>
            {currentGame.questions.map((q, i) => (
              <div key={q.id} style={s.prevCard}>
                <div style={{ fontSize: 10, letterSpacing: 2, color: q.bonus ? c.accent : c.textFaint, fontWeight: q.bonus ? 800 : 400, marginBottom: 10 }}>Question {i + 1}{q.bonus ? ` · ⭐ BONUS, WORTH ${questionPoints(q)} POINTS` : ''}</div>
                {q.questionImage && <img src={q.questionImage} alt="" style={{ width: '100%', maxWidth: 400, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 6, marginBottom: 12, border: `1px solid ${withAlpha(c.accent, 0.2)}`, display: 'block' }} />}
                <div style={s.prevPost}>"{q.post}"</div>
                <div style={{ textAlign: 'center', fontSize: 10, letterSpacing: 2, color: c.textFaint, marginBottom: 10 }}>{theme.questionLabel}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                  {q.choices.filter(c => c && c.trim()).map(choice => (
                    <div key={choice} style={{ padding: '10px 14px', borderRadius: 4, fontSize: 13, textAlign: 'center', fontWeight: 700, background: choice === q.author ? withAlpha(c.success, 0.13) : c.cardAlt, color: choice === q.author ? c.success : c.textMuted, border: `1px solid ${choice === q.author ? withAlpha(c.success, 0.27) : c.borderSoft}` }}>
                      {choice === q.author ? '✓ ' : ''}{choice}
                    </div>
                  ))}
                </div>
                {q.revealImage && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>🎉 REVEAL IMAGE</div>
                    <img src={q.revealImage} alt="" style={{ width: '100%', maxWidth: 400, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 6, border: `1px solid ${withAlpha(c.success, 0.2)}`, display: 'block' }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {['customize', 'textpreview', 'preview'].includes(activeTab) && (
          <button style={{ ...s.bigBtn, opacity: (!gameTitle.trim()) ? 0.4 : 1, marginTop: 28 }} onClick={goToManage} disabled={!gameTitle.trim()}>
            {currentGame.playMode === 'anytime' ? 'All done? Get your link to send →' : (isPublished ? 'Go to Share & Manage →' : 'Save & Get Share Link →')}
          </button>
        )}
      </div>
    </div>
    )
  }

  // ── MANAGE ────────────────────────────────────────────────────────────────
  if (screen === 'manage' && currentGame && currentGame.gameType === 'buzzer') {
    return <BuzzerManage game={currentGame} s={s} c={c} isHostMode={isHostMode}
      onHome={() => setScreen('home')} onToggleMode={toggleDashMode} dashMode={dashMode} />
  }

  if (screen === 'manage' && currentGame) {
    const isBride = currentGame.edition === 'bride'
    const isSelf = isBride && currentGame.honoree === 'self'
    const hasGuestSurvey = !isBride && getEditionConfig(currentGame.edition).hasGuestSurvey
    const scores = computeScores()
    const personStats = isBride ? [] : computePersonStats(currentGame)
    const maxCorrect = Math.max(1, ...personStats.map(([, st]) => st.correct))
    const maxFeatured = Math.max(1, ...personStats.map(([, st]) => st.featured))
    const qIdx = currentGame.currentQuestion
    const q = currentGame.questions[qIdx]
    const answeredPlayers = new Set(
      Object.keys(liveAnswers).filter(k => k.endsWith(`:::${qIdx}`)).map(k => k.split(':::')[0])
    )
    const isRevealed = !!revealedMap[qIdx]
    const allAnswered = livePlayers.length > 0 && answeredPlayers.size >= livePlayers.length

    return (
      <div style={s.page}>
        <div style={s.container}>
          <div style={s.topBar}>
            {isHostMode
              ? <div style={{ ...s.step, color: c.accent }}>YOU'RE THE HOST</div>
              : <button style={s.back} onClick={() => setScreen('home')}>← Home</button>}
            <div style={s.step}>{currentGame.title}</div>
            <button style={s.modeToggle} onClick={toggleDashMode} title="Toggle light/dark mode">{dashMode === 'dark' ? '☀️' : '🌙'}</button>
          </div>
          <div style={s.shareBox}>
            {currentGame.playMode === 'anytime' ? (
              <>
                <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 6 }}>💌 SEND IT TO YOUR FRIENDS & FAMILY</div>
                <div style={{ fontSize: 13, color: c.textMuted, marginBottom: 12, lineHeight: 1.55 }}>Text it, email it, or post it. Everyone uses this same link, and each person plays on their own time.</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  {typeof navigator !== 'undefined' && navigator.share && (
                    <button style={s.copyBtn} onClick={() => navigator.share({ text: shareMessage(), url: getGameLink(currentGame.id) }).catch(() => {})}>📤 Send…</button>
                  )}
                  <button style={s.copyBtn} onClick={() => copyLink(currentGame.id)}>{copied ? '✓ Copied!' : '🔗 Copy link'}</button>
                  <button style={{ ...s.copyBtn, background: 'none', color: c.accent, border: `1px solid ${withAlpha(c.accent, 0.4)}` }} onClick={copyShareMessage}>{msgCopied ? '✓ Copied!' : '💬 Copy a message + link'}</button>
                </div>
                <div style={{ fontSize: 12, color: c.text, background: withAlpha(c.accent, 0.05), border: `1px dashed ${withAlpha(c.accent, 0.3)}`, borderRadius: 10, padding: '10px 12px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{shareMessage()}{'\n'}{getGameLink(currentGame.id)}</div>
                <div style={{ fontSize: 11, color: c.textFaint, marginTop: 8, lineHeight: 1.5 }}>Paste it into a group text, Instagram story, or email. {currentGame.linkPreview?.enabled ? 'Your custom picture shows up under the link in texts.' : <>Want your names on the picture that shows in texts? Set it up in <button style={{ ...s.ghost, padding: 0, textDecoration: 'underline', color: c.accent }} onClick={() => { setActiveTab('textpreview'); setScreen('create') }}>Text Preview</button>.</>}</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 6 }}>SHARE WITH PLAYERS</div>
                <div style={{ fontSize: 12, color: c.textMuted, wordBreak: 'break-all', marginBottom: 10, lineHeight: 1.5 }}>{getGameLink(currentGame.id)}</div>
                <button style={s.copyBtn} onClick={() => copyLink(currentGame.id)}>{copied ? '✓ Copied!' : 'Copy Link'}</button>
              </>
            )}
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${withAlpha(c.accent, 0.13)}` }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 6 }}>PERSONALIZED LINK</div>
              <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10 }}>Type a guest's name to make a link that pre-fills it on their join screen.</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input style={{ ...s.input, flex: 1 }} placeholder="Guest name, e.g. Sarah" value={guestName} onChange={e => { setGuestName(e.target.value); setGuestCopied(false) }} />
                <button style={{ ...s.copyBtn, opacity: guestName.trim() ? 1 : 0.4, whiteSpace: 'nowrap' }} disabled={!guestName.trim()} onClick={() => copyGuestLink(currentGame.id)}>{guestCopied ? '✓ Copied!' : 'Copy'}</button>
              </div>
              {guestName.trim() && <div style={{ fontSize: 11, color: c.textMuted, wordBreak: 'break-all', marginTop: 8, lineHeight: 1.5 }}>{getGuestLink(currentGame.id)}</div>}
            </div>
            {!isHostMode && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${withAlpha(c.accent, 0.13)}` }}>
                <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>HOST LINK — FOR YOUR CUSTOMER</div>
                <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10 }}>Lets them edit and run this game without seeing your other games.</div>
                {currentGame.hostKey && <div style={{ fontSize: 11, color: c.textMuted, wordBreak: 'break-all', marginBottom: 8, lineHeight: 1.5 }}>{getHostLink(currentGame)}</div>}
                <button style={{ ...s.copyBtn, background: c.success, color: c.successText }} onClick={copyHostLink}>{hostCopied ? '✓ Copied!' : 'Copy Host Link'}</button>
              </div>
            )}
          </div>
          {isBride && !isSelf && (
            <div style={{ ...s.shareBox, borderColor: withAlpha(surveyStatus.submitted ? c.success : c.accent, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: surveyStatus.submitted ? c.success : c.accent, marginBottom: 6 }}>💌 SURVEY</div>
              {surveyStatus.submitted ? (
                <div style={{ fontSize: 13, color: c.success, fontWeight: 700, marginBottom: 10 }}>✓ {currentGame.brideName || 'Your guest of honor'} submitted their answers ({surveyStatus.count}/{currentGame.questions.length})</div>
              ) : (
                <div style={{ fontSize: 13, color: c.textMuted, marginBottom: 10 }}>⏳ Awaiting their answers…{surveyStatus.count > 0 && ` (${surveyStatus.count} answered)`}</div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button style={s.copyBtn} onClick={copySurveyLink}>{surveyCopied ? '✓ Copied!' : 'Copy Survey Link'}</button>
                {surveyStatus.submitted && <button style={{ ...s.copyBtn, background: c.success, color: c.successText, opacity: pullingAnswers ? 0.6 : 1 }} disabled={pullingAnswers} onClick={pullBrideAnswers}>{pullingAnswers ? 'Loading…' : '↻ Pull in her answers'}</button>}
              </div>
            </div>
          )}
          {hasGuestSurvey && (
            <div style={{ ...s.shareBox, borderColor: withAlpha((surveyStatus.posts > 0) ? c.success : c.accent, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: (surveyStatus.posts > 0) ? c.success : c.accent, marginBottom: 6 }}>📣 COLLECT FROM GUESTS</div>
              {surveyStatus.posts > 0 ? (
                <div style={{ fontSize: 13, color: c.success, fontWeight: 700, marginBottom: 10 }}>✓ {surveyStatus.posts} {surveyStatus.posts === 1 ? 'post' : 'posts'} in from {surveyStatus.contributors} {surveyStatus.contributors === 1 ? 'guest' : 'guests'}</div>
              ) : (
                <div style={{ fontSize: 13, color: c.textMuted, marginBottom: 10 }}>⏳ Text guests the link and their posts will show up here.</div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button style={s.copyBtn} onClick={copyGuestSurveyLink}>{surveyCopied ? '✓ Copied!' : 'Copy Guest Survey Link'}</button>
                {surveyStatus.posts > 0 && <button style={{ ...s.copyBtn, background: c.success, color: c.successText, opacity: pullingAnswers ? 0.6 : 1 }} disabled={pullingAnswers} onClick={pullGuestSubmissions}>{pullingAnswers ? 'Loading…' : '↻ Pull posts in'}</button>}
              </div>
            </div>
          )}
          {currentGame.playMode !== 'anytime' && <div style={{ ...s.shareBox, borderColor: withAlpha(c.success, 0.3) }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>📺 BIG SCREEN — CAST TO A TV</div>
            <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10, lineHeight: 1.5 }}>A shared view for the room: the question, live "locked in" counter, the reveal, and the leaderboard. Open it on a laptop plugged into a TV, or cast the browser tab. It follows along automatically — no clicking needed.</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={{ ...s.copyBtn, background: c.success, color: c.successText }} onClick={() => window.open(getScreenLink(currentGame.id), '_blank')}>Open Big Screen ↗</button>
              <button style={{ ...s.copyBtn, background: 'none', color: c.success, border: `1px solid ${withAlpha(c.success, 0.4)}` }} onClick={() => copyScreenLink(currentGame.id)}>{screenCopied ? '✓ Copied!' : 'Copy Link'}</button>
            </div>
          </div>}
          <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            {isBride && <button style={s.editBtn} onClick={() => { setGameTitle(currentGame.title); setActiveTab('survey'); setScreen('create') }}>{isSelf ? '📝 Questions' : '💌 Survey'}</button>}
            {hasGuestSurvey && <button style={s.editBtn} onClick={() => { setGameTitle(currentGame.title); setActiveTab('collect'); setScreen('create') }}>📣 Collect</button>}
            <button style={s.editBtn} onClick={() => { setGameTitle(currentGame.title); setActiveTab('questions'); setScreen('create') }}>✎ {isBride ? 'Build Trivia' : 'Edit Questions'}</button>
            <button style={s.editBtn} onClick={() => { setGameTitle(currentGame.title); setActiveTab('customize'); setScreen('create') }}>🎨 Customize Theme</button>
            <button style={s.editBtn} onClick={() => { setGameTitle(currentGame.title); setActiveTab('textpreview'); setScreen('create') }}>💬 Text Preview{currentGame.linkPreview?.enabled ? ' ✓' : ''}</button>
          </div>
          <button style={{ ...s.bigBtn, marginBottom: 20 }} onClick={() => startMockPreview('manage')}>🎮 Play as a Guest (Preview)</button>

          {personStats.length > 0 && (
            <div style={s.section}>
              <h2 style={s.sectionTitle}>QUESTION BALANCE</h2>
              <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 16, lineHeight: 1.5 }}>How often each person is a choice vs. the correct answer — keep these close so guesses stay random and no one's an obvious giveaway.</div>
              {personStats.map(([name, st]) => (
                <div key={name} style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                    <span style={{ fontWeight: 700 }}>{name}</span>
                    <span style={{ color: c.textFaint }}>{st.correct} correct answer{st.correct !== 1 ? 's' : ''} · {st.featured} appearance{st.featured !== 1 ? 's' : ''}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <div style={{ flex: 1, height: 4, background: c.borderSoft, borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(st.correct / maxCorrect) * 100}%`, background: c.accent, borderRadius: 2 }} />
                    </div>
                    <div style={{ flex: 1, height: 4, background: c.borderSoft, borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(st.featured / maxFeatured) * 100}%`, background: c.success, borderRadius: 2 }} />
                    </div>
                  </div>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 16, fontSize: 10, color: c.textFaint, letterSpacing: 1 }}>
                <span><span style={{ color: c.accent }}>■</span> correct answers</span>
                <span><span style={{ color: c.success }}>■</span> total appearances</span>
              </div>
            </div>
          )}
          {currentGame.playMode === 'anytime' ? (
            <div style={{ ...s.shareBox, borderColor: withAlpha(c.success, 0.3) }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 6 }}>💌 NO HOST NEEDED</div>
              <div style={{ fontSize: 13, color: c.textMuted, lineHeight: 1.55 }}>No need to start anything. Text or post the link above, and anyone who opens it takes the quiz on their own. The scoreboard below fills in as people play.</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: c.text, marginTop: 10 }}>{livePlayers.length} {livePlayers.length === 1 ? 'person has' : 'people have'} played so far</div>
              {livePlayers.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {livePlayers.map(p => (
                    <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 13px 5px 5px', border: `1px solid ${c.border}`, borderRadius: 22, fontSize: 12.5, fontWeight: 700, color: c.textDim }}>
                      <Avatar holiday={holidayAvatars} id={liveAvatars[p.name]} fallback={p.name} ringColor={avatarRing(p.name)} size={22} />
                      {p.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
            <div style={{ fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>
              <span style={{ color: currentGame.status === 'active' ? c.success : currentGame.status === 'finished' ? c.danger : c.accent }}>● </span>
              {currentGame.status.toUpperCase()}
            </div>
            <div style={s.meta}>{livePlayers.length} players joined</div>
          </div>
          {livePlayers.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
              {livePlayers.map(p => (
                <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 13px 5px 5px', border: `1px solid ${answeredPlayers.has(p.name) ? c.success : c.border}`, borderRadius: 22, fontSize: 12.5, fontWeight: 700, color: c.textDim, transition: 'border-color 0.3s' }}>
                  <Avatar holiday={holidayAvatars} id={liveAvatars[p.name]} fallback={p.name} ringColor={avatarRing(p.name)} size={22} />
                  {p.name}{answeredPlayers.has(p.name) && <span style={{ color: c.success }}> ✓</span>}
                </div>
              ))}
            </div>
          )}
          {currentGame.status === 'lobby' && (
            <button style={{ ...s.bigBtn, background: c.success, color: c.successText, opacity: advancing ? 0.6 : 1 }} onClick={startGame} disabled={advancing}>{advancing ? 'Starting…' : '🚀 Start Game'}</button>
          )}
          {currentGame.status === 'active' && q && (
            <div style={s.activeCard}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 10 }}>QUESTION {qIdx + 1} OF {currentGame.questions.length}</div>
              {q.questionImage && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 6 }}>📷 QUESTION IMAGE</div>
                  <img src={q.questionImage} alt="" style={{ width: '100%', maxWidth: 400, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 6, border: `1px solid ${withAlpha(c.accent, 0.2)}`, display: 'block' }} />
                </div>
              )}
              <div style={{ fontSize: 15, fontStyle: 'italic', color: c.text, lineHeight: 1.6, marginBottom: 10 }}>"{q.post}"</div>
              <div style={{ fontSize: 13, color: c.textFaint, marginBottom: 10 }}>
                {answeredPlayers.size} / {livePlayers.length} answered
                {allAnswered && <span style={{ color: c.success, marginLeft: 8 }}>· Everyone's in! ✓</span>}
              </div>
              {livePlayers.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {livePlayers.filter(pl => answeredPlayers.has(pl.name)).map(pl => {
                      const correct = liveAnswers[`${pl.name}:::${qIdx}`] === q.author
                      return (
                        <span key={pl.name} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px 4px 4px', borderRadius: 20, fontSize: 12, fontWeight: 700, border: `1px solid ${correct ? withAlpha(c.success, 0.53) : withAlpha(c.danger, 0.53)}`, background: correct ? withAlpha(c.success, 0.08) : withAlpha(c.danger, 0.08), color: c.textDim }}>
                          <Avatar holiday={holidayAvatars} id={liveAvatars[pl.name]} fallback={pl.name} ringColor={avatarRing(pl.name)} size={20} /> {correct ? '✅' : '❌'} {pl.name}
                        </span>
                      )
                    })}
                    {livePlayers.filter(pl => !answeredPlayers.has(pl.name)).map(pl => (
                      <span key={pl.name} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px 4px 4px', borderRadius: 20, fontSize: 12, fontWeight: 700, border: `1px dashed ${c.border}`, color: c.textFaint }}>
                        <Avatar holiday={holidayAvatars} id={liveAvatars[pl.name]} fallback={pl.name} ringColor={avatarRing(pl.name)} size={20} /> ⏳ {pl.name}
                      </span>
                    ))}
                  </div>
                  {answeredPlayers.size > 0 && !allAnswered && (
                    <div style={{ fontSize: 11, color: c.textFaint }}>
                      Waiting on: {livePlayers.filter(pl => !answeredPlayers.has(pl.name)).map(pl => pl.name).join(', ')}
                    </div>
                  )}
                </div>
              )}
              {(q.revealImage || currentGame.revealMode === 'manual') ? (
                <div style={s.revealBox}>
                  <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 8 }}>{q.revealImage ? '🎉 REVEAL IMAGE' : '✅ ANSWER REVEAL'}</div>
                  {isRevealed ? (
                    <>
                      {q.revealImage && <img src={q.revealImage} alt="reveal" style={{ width: '100%', maxWidth: 400, aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 6, marginBottom: 10, border: `1px solid ${withAlpha(c.success, 0.27)}`, display: 'block' }} />}
                      <div style={{ fontSize: 11, color: c.success, marginBottom: 8 }}>✓ {q.revealImage ? 'Players can see this image now' : 'Players can now see the correct answer'}</div>
                      <button style={s.hideRevealBtn} onClick={() => toggleReveal(qIdx)}>{q.revealImage ? 'Hide Reveal Image' : 'Hide Correct Answer'}</button>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10 }}>
                        {q.revealImage
                          ? (currentGame.revealMode === 'manual' ? 'Reveal shows the correct answer and this image to everyone at once.' : 'Drop the bonus image after players have answered.')
                          : "Players won't see the correct answer until you reveal it."}
                      </div>
                      <button style={s.showRevealBtn} onClick={() => toggleReveal(qIdx)}>{q.revealImage ? '🎉 Show Reveal to Players' : '✅ Reveal Correct Answer'}</button>
                    </>
                  )}
                </div>
              ) : (
                <div style={s.revealBox}>
                  <div style={{ fontSize: 10, letterSpacing: 2, color: c.success, marginBottom: 8 }}>📺 REVEAL ON BIG SCREEN</div>
                  <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 10 }}>Phones reveal on their own as each person answers. The big screen flips to the answer + leaderboard once everyone's in — tap here to reveal it to the room sooner.</div>
                  <button style={s.showRevealBtn} onClick={() => toggleReveal(qIdx)}>{isRevealed ? '✓ Revealed to the room' : '📺 Reveal Answer to the Room'}</button>
                </div>
              )}
              <button style={{ ...s.bigBtn, background: c.accent, color: c.accentText, marginTop: 12, opacity: advancing ? 0.6 : 1 }} onClick={nextQuestion} disabled={advancing}>
                {advancing ? 'Advancing…' : qIdx + 1 >= currentGame.questions.length ? 'Finish Game →' : 'Next Question →'}
              </button>
            </div>
          )}
          {currentGame.status === 'finished' && <div style={{ textAlign: 'center', fontSize: 28, padding: '30px 0', color: c.accent }}>🎉 Game Over!</div>}
          </>)}
          {scores.length > 0 && (
            <div style={s.section}>
              <h2 style={s.sectionTitle}>LIVE SCOREBOARD</h2>
              {scores.map(([name, score], i) => (
                <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 12 }}>
                  <div style={{ width: 26, fontSize: 16, textAlign: 'center' }}>{['🏆','🥈','🥉'][i] || `#${i+1}`}</div>
                  <Avatar holiday={holidayAvatars} id={liveAvatars[name]} fallback={name} ringColor={avatarRing(name)} size={30} />
                  <div style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{name}</div>
                  <div style={{ fontSize: 13, color: c.accent, minWidth: 50, textAlign: 'right' }}>{score} pt{score !== 1 ? 's' : ''}</div>
                  <div style={{ width: 80, height: 4, background: c.borderSoft, borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: c.accent, borderRadius: 2, width: `${scores[0][1] > 0 ? (score / scores[0][1]) * 100 : 0}%`, transition: 'width 0.5s' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 28 }}>
            <button style={{ ...s.ghost, color: c.danger }} onClick={resetGame}>↺ Reset Game</button>
          </div>
          {saveError && <div style={{ color: c.danger, fontSize: 12, marginTop: 12 }}>{saveError}</div>}
        </div>
      </div>
    )
  }

  // ── MOCK PREVIEW ──────────────────────────────────────────────────────────
  if (screen === 'mockplay' && currentGame) {
    return <PlayerRoom gameId={currentGame.id} mockGame={currentGame} onExitMock={() => setScreen(mockReturnScreen)} />
  }

  return null
}

function chip(color) {
  return { fontSize: 10, color, background: color + '22', border: `1px solid ${color}44`, borderRadius: 3, padding: '2px 7px', letterSpacing: 1 }
}

function ColorField({ s, label, value, onChange }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={s.label}>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input type="color" value={value} onChange={e => onChange(e.target.value)} style={s.colorSwatch} />
        <input type="text" value={value} onChange={e => onChange(e.target.value)} style={{ ...s.input, flex: 1 }} />
      </div>
    </div>
  )
}

function ThemePreview({ theme, title }) {
  return (
    <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: `1px solid ${withAlpha(theme.textColor, 0.15)}`, background: theme.backgroundColor, padding: '28px 22px', fontFamily: theme.bodyFont }}>
      {theme.backgroundImage && (
        <div style={{ position: 'absolute', inset: 0, backgroundImage: `url(${theme.backgroundImage})`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.5 }} />
      )}
      <div style={{ position: 'relative' }}>
        {theme.logoImage ? (
          <img src={theme.logoImage} alt="logo" style={{ maxWidth: 140, maxHeight: 70, objectFit: 'contain', display: 'block', margin: '0 auto 10px' }} />
        ) : (
          <div style={{ textAlign: 'center', fontFamily: theme.headingFont, fontSize: 22, fontWeight: 900, letterSpacing: 2, color: theme.textColor, marginBottom: 6 }}>
            {title || 'YOUR GAME'}
          </div>
        )}
        <div style={{ textAlign: 'center', fontSize: 11, letterSpacing: 1, color: withAlpha(theme.textColor, 0.6), marginBottom: 20 }}>{theme.tagline}</div>
        <div style={{ background: theme.cardColor, border: `1px solid ${withAlpha(theme.textColor, 0.12)}`, borderRadius: 10, padding: '14px 16px', marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: withAlpha(theme.textColor, 0.5), marginBottom: 6 }}>@someone</div>
          <div style={{ fontSize: 14, color: theme.textColor, lineHeight: 1.5 }}>"Just spent 3 hours reorganizing my spice cabinet alphabetically."</div>
        </div>
        <div style={{ textAlign: 'center', fontSize: 10, letterSpacing: 2, color: withAlpha(theme.textColor, 0.5), marginBottom: 10 }}>{theme.questionLabel}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div style={{ padding: '10px 8px', borderRadius: 6, textAlign: 'center', fontSize: 12, fontWeight: 700, background: theme.primaryColor, color: contrastColor(theme.primaryColor) }}>Alex</div>
          <div style={{ padding: '10px 8px', borderRadius: 6, textAlign: 'center', fontSize: 12, fontWeight: 700, background: theme.secondaryColor, color: contrastColor(theme.secondaryColor) }}>Jordan ✓</div>
        </div>
      </div>
    </div>
  )
}

// Boutique "Field Notes" chrome for the host/admin dashboard — warm oat paper
// with a sage lead (posted) or plum (bride), and a warm cozy dark for hosts who
// prefer it. Kept distinct from each game's own player-facing theme.
const DASH_PALETTES = {
  dark: {
    bg: '#211d17', card: '#2b2519', cardAlt: '#241f15', border: '#3d3524', borderSoft: '#332c1e',
    text: '#f2ead8', textDim: '#e0d7c2', textMuted: '#b7ad95', textFaint: '#8a8069', textGhost: '#4a4232',
    accent: '#7d9d78', accentText: '#1a160f',
    success: '#8bbf8a', successText: '#1a160f',
    danger: '#e0876a',
  },
  light: {
    bg: '#ece4d2', card: '#fffdf7', cardAlt: '#f4ecdb', border: '#e0d6c0', borderSoft: '#ebe3d1',
    text: '#332f27', textDim: '#4a4438', textMuted: '#6b6353', textFaint: '#938a76', textGhost: '#c9bfa9',
    accent: '#4f6b50', accentText: '#fdf8ec',
    success: '#5f8f6b', successText: '#ffffff',
    danger: '#c0553a',
  },
  // Bridal chrome (warm plum + rose) so a Bride Edition game's dashboard reads
  // clearly different from the posted game's sage.
  brideDark: {
    bg: '#241820', card: '#31212b', cardAlt: '#2a1d25', border: '#43303b', borderSoft: '#392833',
    text: '#f5e9ef', textDim: '#e6d5de', textMuted: '#c2a9b5', textFaint: '#8a6f7d', textGhost: '#4a3a44',
    accent: '#c88aa0', accentText: '#241820',
    success: '#8bbf8a', successText: '#241820',
    danger: '#e0876a',
  },
  brideLight: {
    bg: '#f0e7dd', card: '#fffdf8', cardAlt: '#f6ece4', border: '#e6d8cc', borderSoft: '#f0e4da',
    text: '#3a2e30', textDim: '#4d3a40', textMuted: '#6d5560', textFaint: '#9a8290', textGhost: '#cbb9c2',
    accent: '#8f5a73', accentText: '#ffffff',
    success: '#6f8f6a', successText: '#ffffff',
    danger: '#c0553a',
  },
}

// Builds the admin/host dashboard's own chrome styling (distinct from each
// game's player-facing theme). Returns `s` (ready-to-use style objects) and
// `c` (the raw palette) for one-off inline styling.
function buildDashTheme(mode, edition) {
  const key = edition === 'bride' ? (mode === 'light' ? 'brideLight' : 'brideDark') : mode
  const c = DASH_PALETTES[key] || DASH_PALETTES.light
  const bodyFont = "'Nunito Sans', -apple-system, system-ui, sans-serif"
  const headingFont = "'Fredoka', sans-serif"
  const s = {
    page: { minHeight: '100vh', background: c.bg, color: c.text, fontFamily: bodyFont, padding: '0 0 80px' },
    container: { maxWidth: 680, margin: '0 auto', padding: '24px 20px' },
    header: { textAlign: 'center', padding: '32px 0 32px', position: 'relative' },
    logoImg: { width: 96, height: 96, borderRadius: 24, display: 'block' },
    tagline: { color: c.textMuted, fontSize: 14, marginTop: 4 },
    modeToggle: { position: 'absolute', top: 0, right: 0, background: c.card, border: `1px solid ${c.border}`, borderRadius: 20, width: 38, height: 38, cursor: 'pointer', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    bigBtn: { width: '100%', padding: '17px 24px', background: c.accent, color: c.accentText, border: 'none', borderRadius: 16, fontSize: 16, fontWeight: 600, cursor: 'pointer', fontFamily: headingFont, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: `0 8px 18px -12px ${withAlpha(c.accent, 0.9)}` },
    section: { marginTop: 34 },
    sectionTitle: { fontSize: 11, letterSpacing: '.16em', color: c.textMuted, marginBottom: 16, fontWeight: 800, textTransform: 'uppercase' },
    gameCard: { background: c.card, border: `1px solid ${c.border}`, borderRadius: 16, padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    gameCardTitle: { fontSize: 17, fontWeight: 600, fontFamily: headingFont },
    badge: { padding: '3px 9px', borderRadius: 20, fontSize: 10, fontWeight: 800, letterSpacing: '.06em' },
    meta: { fontSize: 12, color: c.textFaint },
    ghost: { background: 'none', border: 'none', cursor: 'pointer', color: c.textMuted, fontSize: 13, fontFamily: bodyFont },
    topBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, position: 'relative', gap: 10 },
    back: { background: 'none', border: 'none', color: c.textMuted, cursor: 'pointer', fontSize: 14, fontFamily: bodyFont, fontWeight: 700 },
    step: { fontSize: 11, letterSpacing: '.16em', color: c.textFaint, fontWeight: 700 },
    tabs: { display: 'flex', gap: 2, marginBottom: 28, borderBottom: `1px solid ${c.border}` },
    tab: { background: 'none', border: 'none', color: c.textFaint, cursor: 'pointer', padding: '10px 20px', fontSize: 11, letterSpacing: '.08em', fontFamily: bodyFont, fontWeight: 700 },
    tabOn: { color: c.accent, borderBottom: `2px solid ${c.accent}` },
    label: { display: 'block', fontSize: 10, letterSpacing: '.12em', color: c.textFaint, marginBottom: 8, fontWeight: 800, textTransform: 'uppercase' },
    input: { width: '100%', background: c.card, border: `1px solid ${c.border}`, borderRadius: 12, color: c.text, padding: '12px 14px', fontSize: 14, fontFamily: bodyFont, boxSizing: 'border-box' },
    textarea: { width: '100%', background: c.card, border: `1px solid ${c.border}`, borderRadius: 12, color: c.text, padding: '12px 14px', fontSize: 14, fontFamily: bodyFont, boxSizing: 'border-box', minHeight: 80, resize: 'vertical', marginBottom: 16 },
    addBox: { background: c.card, border: `1px solid ${c.border}`, borderRadius: 16, padding: 20, marginTop: 24 },
    addTitle: { fontSize: 11, letterSpacing: '.14em', color: c.accent, marginBottom: 16, fontWeight: 800, textTransform: 'uppercase' },
    addBtn: { background: c.accent, color: c.accentText, border: 'none', borderRadius: 12, padding: '11px 20px', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: headingFont },
    qRow: { background: c.card, border: `1px solid ${c.borderSoft}`, borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 10 },
    qNum: { color: c.accent, fontSize: 12, fontWeight: 800, minWidth: 24, paddingTop: 2, fontFamily: headingFont },
    qText: { fontSize: 13, color: c.textDim, marginBottom: 4 },
    qSub: { fontSize: 11, color: c.textFaint },
    x: { background: 'none', border: 'none', color: c.textGhost, cursor: 'pointer', fontSize: 16 },
    arrowBtn: { background: c.cardAlt, border: `1px solid ${c.borderSoft}`, color: c.textMuted, cursor: 'pointer', fontSize: 10, borderRadius: 6, padding: '4px 8px', lineHeight: 1 },
    editIconBtn: { background: 'none', border: 'none', color: c.accent, cursor: 'pointer', fontSize: 15 },
    prevCard: { background: c.card, border: `1px solid ${c.borderSoft}`, borderRadius: 14, padding: 20, marginBottom: 14 },
    prevPost: { fontSize: 15, color: c.text, marginBottom: 16, lineHeight: 1.5, fontFamily: headingFont, fontWeight: 500 },
    shareBox: { background: c.card, border: `1px solid ${withAlpha(c.accent, 0.2)}`, borderRadius: 16, padding: '16px 20px', marginBottom: 20 },
    copyBtn: { background: c.accent, color: c.accentText, border: 'none', borderRadius: 12, padding: '9px 16px', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: headingFont },
    activeCard: { background: c.card, border: `1px solid ${withAlpha(c.success, 0.2)}`, borderRadius: 16, padding: 24, marginBottom: 20 },
    revealBox: { background: c.cardAlt, border: `1px solid ${withAlpha(c.success, 0.13)}`, borderRadius: 14, padding: 16, marginBottom: 12 },
    showRevealBtn: { width: '100%', padding: '13px 16px', background: withAlpha(c.success, 0.13), color: c.success, border: `1px solid ${withAlpha(c.success, 0.27)}`, borderRadius: 12, cursor: 'pointer', fontSize: 14, fontWeight: 700, fontFamily: headingFont },
    hideRevealBtn: { background: 'none', border: `1px solid ${withAlpha(c.danger, 0.27)}`, color: c.danger, borderRadius: 20, padding: '6px 14px', cursor: 'pointer', fontSize: 12, fontFamily: bodyFont, fontWeight: 700 },
    editBtn: { flex: 1, padding: '12px 16px', background: c.card, color: c.accent, border: `1px solid ${withAlpha(c.accent, 0.27)}`, borderRadius: 12, cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: headingFont },
    presetGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 },
    presetBtn: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, background: c.card, border: `1px solid ${c.border}`, borderRadius: 14, padding: '14px 10px', cursor: 'pointer', fontFamily: bodyFont },
    colorSwatch: { width: 40, height: 40, padding: 0, border: `1px solid ${c.border}`, borderRadius: 10, background: 'none', cursor: 'pointer' },
    revealModeBtn: { flex: 1, padding: '12px 16px', background: c.card, color: c.textMuted, border: `1px solid ${c.border}`, borderRadius: 12, cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: bodyFont },
    revealModeBtnOn: { background: withAlpha(c.accent, 0.13), color: c.accent, border: `1px solid ${withAlpha(c.accent, 0.4)}` },
  }
  return { s, c }
}

// Share screen for a buzzer game — three links (TV / host / player) instead of
// the questions-based manage view. The board is pre-filled; a board editor can
// come later.
function BuzzerManage({ game, s, c, isHostMode, onHome, onToggleMode, dashMode }) {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const links = [
    { key: 'tv', label: 'CAST TO THE TV', hint: 'Open on the TV (or a laptop plugged into it). Display only — no controls.', url: `${origin}/?game=${game.id}&type=buzzer&role=tv`, open: true },
    { key: 'host', label: 'HOST CONTROLLER — FOR YOU', hint: 'Your private controller: reveal clues, judge answers, keep the game moving.', url: `${origin}/?game=${game.id}&type=buzzer&role=host&key=${game.hostKey || ''}`, open: true },
    { key: 'player', label: "PLAYERS' BUZZERS", hint: 'Send this to every guest — their phone becomes their buzzer.', url: `${origin}/?game=${game.id}&type=buzzer`, open: false },
  ]
  const [copied, setCopied] = useState('')
  const copy = async (k, url) => { try { await navigator.clipboard.writeText(url); setCopied(k); setTimeout(() => setCopied(''), 1600) } catch {} }

  // Teams setup — saved to the game so the join screen can offer them.
  const [teamsOn, setTeamsOn] = useState(!!game.settings?.teams?.length)
  const [teamNames, setTeamNames] = useState(game.settings?.teams?.length ? game.settings.teams : ['Red', 'Blue'])
  const [teamSaved, setTeamSaved] = useState(false)
  const saveTeams = async (on, names) => {
    const cleaned = names.map(n => n.trim()).filter(Boolean)
    const settings = { ...(game.settings || {}), teams: on ? cleaned : null }
    game.settings = settings
    await supabase.from('games').update({ data: { ...game, settings } }).eq('game_id', game.id)
    setTeamSaved(true); setTimeout(() => setTeamSaved(false), 1500)
  }
  const teamPill = on => ({ flex: 1, padding: '10px', borderRadius: 10, fontWeight: 800, cursor: 'pointer',
    fontFamily: 'inherit', border: `1.5px solid ${on ? c.accent : c.border}`,
    background: on ? c.accent : 'transparent', color: on ? contrastColor(c.accent) : c.text })

  const [editing, setEditing] = useState(false)
  if (editing) return <BuzzerBoardEditor game={game} s={s} c={c} onDone={() => setEditing(false)} />
  return (
    <div style={s.page}><div style={s.container}>
      <div style={s.topBar}>
        {isHostMode ? <div style={{ ...s.step, color: c.accent }}>YOU'RE THE HOST</div> : <button style={s.back} onClick={onHome}>← Home</button>}
        <div style={s.step}>{game.title}</div>
        <button style={s.modeToggle} onClick={onToggleMode} title="Toggle light/dark mode">{dashMode === 'dark' ? '☀️' : '🌙'}</button>
      </div>
      <div style={{ ...s.shareBox, marginBottom: 16 }}>
        <div style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: 600, fontSize: 20, color: c.text, marginBottom: 4 }}>📣 Buzzed In — game show</div>
        <div style={{ fontSize: 13, color: c.textMuted, lineHeight: 1.5 }}>Your board comes pre-filled with 30 clues. Open the three links below to play: the TV for the room, your controller, and a buzzer link for every guest.</div>
        <button style={{ ...s.editBtn, marginTop: 12 }} onClick={() => setEditing(true)}>✎ Edit the board &amp; clues</button>
      </div>

      <div style={{ ...s.shareBox, marginBottom: 16 }}>
        <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 8 }}>HOW THEY PLAY</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={teamPill(!teamsOn)} onClick={() => { setTeamsOn(false); saveTeams(false, teamNames) }}>Individuals</button>
          <button style={teamPill(teamsOn)} onClick={() => { setTeamsOn(true); saveTeams(true, teamNames) }}>Teams</button>
        </div>
        {teamsOn && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 8 }}>Name the teams — guests pick one when they join, so set this before you share the buzzer link.</div>
            {teamNames.map((n, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input value={n} onChange={e => { const nn = [...teamNames]; nn[i] = e.target.value; setTeamNames(nn) }}
                  onBlur={() => saveTeams(true, teamNames)} style={{ ...s.input, flex: 1 }} />
                {teamNames.length > 2 && <button style={s.ghost} onClick={() => { const nn = teamNames.filter((_, j) => j !== i); setTeamNames(nn); saveTeams(true, nn) }}>✕</button>}
              </div>
            ))}
            {teamNames.length < 4 && <button style={s.ghost} onClick={() => setTeamNames([...teamNames, `Team ${teamNames.length + 1}`])}>+ Add team</button>}
            <span style={{ fontSize: 11, color: c.success, marginLeft: 10 }}>{teamSaved ? '✓ Saved' : ''}</span>
          </div>
        )}
      </div>

      {links.map(l => (
        <div key={l.key} style={{ ...s.shareBox, marginBottom: 14 }}>
          <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 6 }}>{l.label}</div>
          <div style={{ fontSize: 11, color: c.textFaint, marginBottom: 8 }}>{l.hint}</div>
          <div style={{ fontSize: 12, color: c.textMuted, wordBreak: 'break-all', marginBottom: 10, lineHeight: 1.5 }}>{l.url}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={s.copyBtn} onClick={() => copy(l.key, l.url)}>{copied === l.key ? '✓ Copied!' : 'Copy Link'}</button>
            {l.open && <button style={{ ...s.copyBtn, background: c.success, color: c.successText }} onClick={() => window.open(l.url, '_blank')}>Open ↗</button>}
          </div>
        </div>
      ))}
    </div></div>
  )
}

// Edit any of the 30 clues (or the Final), rename categories, and mark up to a
// couple of hidden Daily Doubles. Values stay fixed by row ($200–$1000).
const BZ_ACCENTS = ['#8f5a73', '#4f6b50', '#c98a2f', '#c0553a', '#4f7d73', '#5b6bb0', '#b0446f', '#2b2030']
const BZ_FONTS = ['Fredoka', 'Poppins', 'Quicksand', 'Baloo 2', 'Righteous', 'Luckiest Guy']

function BuzzerBoardEditor({ game, s, c, onDone }) {
  const [board, setBoard] = useState(() => structuredClone(game.board))
  const [name, setName] = useState(game.title || '')
  const [welcome, setWelcome] = useState(game.settings?.welcome || '')
  const [theme, setThemeState] = useState(() => ({ ...(game.settings?.theme || {}) }))
  const [saving, setSaving] = useState(false)
  const edit = fn => setBoard(b => { const nb = structuredClone(b); fn(nb); return nb })
  const accent = theme.accent || '#8f5a73'
  const save = async () => {
    setSaving(true)
    const settings = { ...(game.settings || {}), theme, welcome }
    game.board = board; game.title = name; game.settings = settings
    await supabase.from('games').update({ data: { ...game, title: name, board, settings } }).eq('game_id', game.id)
    setSaving(false); onDone()
  }
  const ddCount = board.categories.flatMap(cat => cat.clues).filter(cl => cl.dd).length
  const fld = { ...s.input, marginBottom: 6 }
  return (
    <div style={s.page}><div style={s.container}>
      <div style={s.topBar}>
        <button style={s.back} onClick={onDone}>← Back</button>
        <div style={s.step}>Edit the board</div>
        <div style={{ width: 40 }} />
      </div>
      <div style={{ fontSize: 12, color: c.textFaint, marginBottom: 14, lineHeight: 1.5 }}>
        Swap any clue for your own — quotes, photos in words, inside jokes. Tick “Daily Double” on a clue or two to hide a surprise.
        {' '}<b style={{ color: ddCount === 2 ? c.success : c.accent }}>{ddCount} Daily Double{ddCount !== 1 ? 's' : ''} set.</b>
      </div>
      <div style={{ ...s.shareBox, marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 10 }}>GAME SETUP</div>
        <label style={s.label}>NAME</label>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Kat’s Birthday Showdown" style={{ ...s.input, marginBottom: 14 }} />
        <label style={s.label}>WELCOME MESSAGE</label>
        <div style={{ fontSize: 11, color: c.textFaint, marginTop: -4, marginBottom: 8 }}>Shown to players in the lobby while they wait for you to start. Leave blank to skip it.</div>
        <textarea value={welcome} onChange={e => setWelcome(e.target.value)} rows={3}
          placeholder={"e.g. Welcome to game night! 🎉\nGrab a drink and get ready to buzz in."}
          style={{ ...s.input, marginBottom: 14, resize: 'vertical', fontFamily: 'inherit' }} />
        <label style={s.label}>ACCENT COLOR</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '4px 0 14px' }}>
          {BZ_ACCENTS.map(col => (
            <button key={col} onClick={() => setThemeState(t => ({ ...t, accent: col }))} aria-label={`accent ${col}`}
              style={{ width: 34, height: 34, borderRadius: '50%', background: col, cursor: 'pointer',
                border: accent === col ? `3px solid ${c.text}` : `3px solid ${c.border}` }} />
          ))}
        </div>
        <label style={s.label}>FONT</label>
        <select value={theme.font || 'Fredoka'} onChange={e => setThemeState(t => ({ ...t, font: e.target.value }))}
          style={{ ...s.input, fontFamily: theme.font ? `'${theme.font}', sans-serif` : undefined }}>
          {BZ_FONTS.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      {board.categories.map((cat, ci) => (
        <div key={ci} style={{ ...s.shareBox, marginBottom: 14 }}>
          <input value={cat.name} onChange={e => edit(b => { b.categories[ci].name = e.target.value })}
            style={{ ...s.input, fontWeight: 800, marginBottom: 4 }} />
          {cat.clues.map((cl, ii) => (
            <div key={ii} style={{ borderTop: `1px solid ${c.border}`, paddingTop: 10, marginTop: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: 600, color: c.accent }}>${cl.v}</span>
                <label style={{ fontSize: 12, color: c.textMuted, display: 'flex', gap: 6, alignItems: 'center', marginLeft: 'auto', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!cl.dd} onChange={() => edit(b => { b.categories[ci].clues[ii].dd = !cl.dd })} /> Daily Double
                </label>
              </div>
              <input value={cl.clue} placeholder="Clue" onChange={e => edit(b => { b.categories[ci].clues[ii].clue = e.target.value })} style={fld} />
              <input value={cl.answer} placeholder="Answer" onChange={e => edit(b => { b.categories[ci].clues[ii].answer = e.target.value })} style={s.input} />
            </div>
          ))}
        </div>
      ))}
      <div style={{ ...s.shareBox, marginBottom: 14 }}>
        <div style={{ fontSize: 10, letterSpacing: 2, color: c.accent, marginBottom: 8 }}>FINAL JEOPARDY</div>
        <input value={board.final?.category || ''} placeholder="Category" onChange={e => edit(b => { b.final = { ...b.final, category: e.target.value } })} style={fld} />
        <input value={board.final?.clue || ''} placeholder="Clue" onChange={e => edit(b => { b.final = { ...b.final, clue: e.target.value } })} style={fld} />
        <input value={board.final?.answer || ''} placeholder="Answer" onChange={e => edit(b => { b.final = { ...b.final, answer: e.target.value } })} style={s.input} />
      </div>
      <button style={{ ...s.bigBtn, opacity: saving ? 0.5 : 1 }} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save board →'}</button>
    </div></div>
  )
}
