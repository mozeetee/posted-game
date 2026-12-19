// Theme defaults, presets, and small color helpers shared by the host
// dashboard (customizer) and the player room (renderer).

export const BRAND_NAME = "That's So Them"
export const BRAND_TAGLINE = "The party game where it's always SO them"

// Splits the brand name into a leading part and an accent-colored last word,
// e.g. for the logo treatment: "THAT'S SO" + accented "THEM".
export function getBrandParts() {
  const words = BRAND_NAME.split(' ')
  const last = words.pop()
  return { lead: words.join(' '), accent: last }
}

export const DEFAULT_THEME = {
  tagline: BRAND_TAGLINE,
  questionLabel: 'WHO POSTED THIS?',
  welcomeMessage: '',
  // Boutique "Field Notes" system: warm oat paper, sage lead, clay + honey
  // warmth, ink text — rounded Fredoka display over friendly Nunito Sans.
  primaryColor: '#4f6b50',   // sage — buttons, brand, the current pick
  secondaryColor: '#5f8f6b', // leaf green — the correct answer / success
  accentColor: '#c26742',    // clay — eyebrows, question card, letter badges
  backgroundColor: '#ece4d2',// oat paper
  cardColor: '#fffdf7',      // warm white
  textColor: '#332f27',      // warm ink
  headingFont: "'Fredoka', sans-serif",
  bodyFont: "'Nunito Sans', sans-serif",
  backgroundImage: null,
  logoImage: null,
}

// `google` holds the Google Fonts family spec (as used in the fonts.googleapis.com
// CSS2 URL) for fonts that aren't system fonts. `null` means it's a web-safe font
// that needs no loading.
export const FONT_OPTIONS = [
  { label: 'Fredoka (Rounded Display)', value: "'Fredoka', sans-serif", google: 'Fredoka:wght@400;500;600;700' },
  { label: 'Nunito Sans (Friendly Sans)', value: "'Nunito Sans', sans-serif", google: 'Nunito+Sans:wght@400;600;700;800' },
  { label: 'Quicksand (Rounded, Lighter)', value: "'Quicksand', sans-serif", google: 'Quicksand:wght@400;500;600;700' },
  { label: 'Courier New (Retro Mono)', value: "'Courier New', monospace", google: null },
  { label: 'Arial Black (Bold Sans)', value: "'Arial Black', sans-serif", google: null },
  { label: 'Georgia (Classic Serif)', value: 'Georgia, serif', google: null },
  { label: 'Poppins (Modern Sans)', value: "'Poppins', sans-serif", google: 'Poppins:wght@400;700;900' },
  { label: 'Montserrat (Clean Sans)', value: "'Montserrat', sans-serif", google: 'Montserrat:wght@400;700;900' },
  { label: 'Playfair Display (Elegant Serif)', value: "'Playfair Display', serif", google: 'Playfair+Display:wght@700;900' },
  { label: 'Pacifico (Playful Script)', value: "'Pacifico', cursive", google: 'Pacifico' },
  { label: 'Bebas Neue (Tall Display)', value: "'Bebas Neue', sans-serif", google: 'Bebas+Neue' },
]

// A faint scattered-snowflake + sprig backdrop for the Christmas preset, as an
// inline SVG so it needs no upload. Drawn big so backgroundSize:cover keeps the
// flakes small and soft on a phone.
const flake = (x, y, r, c) => `<g transform='translate(${x} ${y})' stroke='${c}' stroke-width='5' stroke-linecap='round' opacity='.6'>` +
  [0, 60, 120].map(a => `<line x1='0' y1='-${r * 1.5}' x2='0' y2='${r * 1.5}' transform='rotate(${a})'/>`).join('') + '</g>'
const dot = (x, y, r, c) => `<circle cx='${x}' cy='${y}' r='${r * 1.6}' fill='${c}' opacity='.5'/>`
const CHRISTMAS_BG_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='1600' viewBox='0 0 1200 1600'>` +
  [[90,120,22],[420,60,16],[760,150,24],[1100,90,18],[250,380,14],[620,420,20],[980,360,16],[120,700,20],[480,760,15],[860,680,22],[1140,820,14],[300,1050,22],[700,1000,16],[1040,1120,20],[150,1380,16],[540,1320,22],[900,1450,18]]
    .map(([x, y, r], i) => flake(x, y, r, i % 3 === 0 ? '#b8383b' : '#2f5d46')).join('') +
  [[260,200,6],[580,250,5],[930,240,6],[60,520,5],[380,560,6],[760,560,5],[1080,560,6],[220,880,6],[620,860,5],[980,940,6],[460,1180,5],[820,1220,6],[100,1180,5],[340,1500,6],[740,1560,5],[1120,1360,6]]
    .map(([x, y, r], i) => dot(x, y, r, i % 2 ? '#c9a227' : '#b8383b')).join('') + '</svg>'
// Quotes and parens escaped too: the app drops this into CSS url(...) unquoted.
export const CHRISTMAS_BG = `data:image/svg+xml;utf8,${encodeURIComponent(CHRISTMAS_BG_SVG).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29')}`

export const THEME_PRESETS = [
  {
    id: 'sage',
    label: 'Sage & Clay',
    emoji: '🌿',
    theme: { primaryColor: '#4f6b50', secondaryColor: '#5f8f6b', accentColor: '#c26742', backgroundColor: '#ece4d2', cardColor: '#fffdf7', textColor: '#332f27', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif" },
  },
  {
    id: 'terracotta',
    label: 'Terracotta',
    emoji: '🏺',
    theme: { primaryColor: '#b85f3c', secondaryColor: '#6f8f5e', accentColor: '#d99a52', backgroundColor: '#f2e6d4', cardColor: '#fffdf7', textColor: '#3a2c22', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif" },
  },
  {
    id: 'plum',
    label: 'Plum & Rose',
    emoji: '🍇',
    theme: { primaryColor: '#8f5a73', secondaryColor: '#6f8f6a', accentColor: '#b06f86', backgroundColor: '#f0e7dd', cardColor: '#fffdf8', textColor: '#3a2e30', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif" },
  },
  {
    id: 'forest',
    label: 'Forest & Honey',
    emoji: '🌲',
    theme: { primaryColor: '#3f5742', secondaryColor: '#6f8f5e', accentColor: '#dca04a', backgroundColor: '#e9e3d1', cardColor: '#fdfaf1', textColor: '#2c2b22', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif" },
  },
  {
    id: 'christmas',
    label: 'Cozy Christmas',
    emoji: '🎄',
    // Pine lead, cranberry accent, a honey-gold glow, on warm cream with soft
    // snowflakes. Green stays the "correct answer" color so it reads right.
    theme: { primaryColor: '#2f5d46', secondaryColor: '#4e8a5e', accentColor: '#b8383b', backgroundColor: '#f5ede0', cardColor: '#fffdf8', textColor: '#33261f', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif", backgroundImage: CHRISTMAS_BG },
  },
  {
    id: 'dusk',
    label: 'Dusk & Berry',
    emoji: '🫐',
    theme: { primaryColor: '#5b6b86', secondaryColor: '#6f8f6a', accentColor: '#b0617a', backgroundColor: '#e8e6dd', cardColor: '#fffef9', textColor: '#2e2f33', headingFont: "'Fredoka', sans-serif", bodyFont: "'Nunito Sans', sans-serif" },
  },
]

// ── Editions ──────────────────────────────────────────────────────────────
// "That's So Them" ships in flavors. Each edition sets a default theme, the
// prompt label, and the starter questions a new game is seeded with. The game
// blob stores `edition`; anything without one is the original 'posted' game.

// The original "Who Posted This?" starter questions (moved here from
// HostDashboard so both editions are defined in one place).
export const POSTED_SAMPLE_QUESTIONS = [
  { id: 1, post: "Just spent 3 hours reorganizing my spice cabinet alphabetically. No regrets.", author: "Alex", choices: ["Alex", "Jordan", "Sam", "Riley"], questionImage: null, revealImage: null },
  { id: 2, post: "Unpopular opinion: pineapple on pizza is objectively correct and I won't be taking questions.", author: "Sam", choices: ["Alex", "Jordan", "Sam", "Riley"], questionImage: null, revealImage: null },
  { id: 3, post: "Why do I always have the best ideas at 2am? Probably going to patent this tomorrow.", author: "Riley", choices: ["Alex", "Jordan", "Sam", "Riley"], questionImage: null, revealImage: null },
]

// Guest-of-honor starter questions. The guest of honor fills in the real answer
// via their survey; the host then adds decoy choices. So `author`/`choices`
// start empty and `round` groups them for the survey + big-screen labels.
// Kept occasion-neutral so the same edition works for a bridal shower, birthday,
// baby shower, retirement, or any party with a guest of honor.
export const BRIDE_SAMPLE_QUESTIONS = [
  { id: 101, round: 'Their Past', post: "What's their middle name?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 102, round: 'Their Past', post: "What was their first job?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 103, round: 'Their Past', post: "What elementary school did they go to?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 104, round: 'Their Past', post: "What city were they born in?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 105, round: 'Their Past', post: "What did they want to be when they grew up?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 106, round: 'Their Past', post: "What was the make and model of their first car?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 107, round: 'Their Past', post: "How many siblings do they have?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 108, round: 'Their Present', post: "What's their go-to coffee or drink order?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 109, round: 'Their Present', post: "What's one thing they're weirdly good at?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 110, round: 'Their Present', post: "What's their most-used emoji in texts?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 111, round: 'Their Present', post: "What's a habit their friends always tease them about?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 112, round: 'Their Present', post: "If they had a theme song, what would it be?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 113, round: 'Their Present', post: "What's their karaoke go-to song?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 114, round: 'Their Present', post: "What's their star sign?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 115, round: 'Just for Fun', post: "What's their go-to comfort food?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 116, round: 'Just for Fun', post: "What show could they rewatch forever?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 117, round: 'Just for Fun', post: "Where's their dream vacation?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 118, round: 'Just for Fun', post: "What's their most-used app?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 119, round: 'Just for Fun', post: "What's a hidden talent most people don't know about?", author: '', choices: [], questionImage: null, revealImage: null },
  { id: 120, round: 'Just for Fun', post: "What three words best describe them?", author: '', choices: [], questionImage: null, revealImage: null },
]

// "Holiday card" pack for the guest-of-honor game: instead of mailing a card,
// a family or couple makes a little year-in-review quiz for friends to play.
// Written in "we/our" voice since the hosts are the guests of honor. Rounds
// group them on the survey + big screen. Every question can carry a photo
// (the dog, the trip) on the question and/or as the reveal.
export const HOLIDAY_CARD_QUESTIONS = [
  { round: 'Our Year', post: 'Where did we go on our favorite trip this year?' },
  { round: 'Our Year', post: 'What new hobby did we pick up this year?' },
  { round: 'Our Year', post: 'What was the best meal we had all year?' },
  { round: 'Our Year', post: 'What show did we binge this year?' },
  { round: 'Our Year', post: 'What was the biggest thing that happened to us this year?' },
  { round: 'The Dogs', post: 'Which pet cost us the most money this year?' },
  { round: 'The Dogs', post: "What's the naughtiest thing the dog did this year?" },
  { round: 'The Dogs', post: "What's the dog's favorite toy?" },
  { round: 'The Dogs', post: 'What nickname do we actually call the dog the most?' },
  { round: 'The Dogs', post: 'Where does the dog really sleep at night?' },
  { round: 'Christmas at Our House', post: "What's on top of our Christmas tree?" },
  { round: 'Christmas at Our House', post: 'Which Christmas movie do we watch every single year?' },
  { round: 'Christmas at Our House', post: "What's our must-make holiday treat?" },
  { round: 'Christmas at Our House', post: 'Presents on Christmas Eve or Christmas morning?' },
  { round: "Who's More Likely To", post: 'Who shakes their presents to guess what is inside?' },
  { round: "Who's More Likely To", post: 'Who hogs the blankets?' },
  { round: "Who's More Likely To", post: 'Who started the Christmas music in November?' },
  { round: "Who's More Likely To", post: 'Who cried at a movie this year?' },
]

// Elegant bridal default theme (light/airy blush + gold on deep plum).
// Every key is editable in the host's Colors/Fonts customizer.
// Bride edition — same boutique bones, shifted to a warm plum + rose accent so
// the two games read as siblings rather than strangers.
export const BRIDE_THEME = {
  ...DEFAULT_THEME,
  tagline: 'How well do you know them?',
  questionLabel: 'WHAT DID THEY SAY?',
  primaryColor: '#8f5a73',   // plum
  secondaryColor: '#6f8f6a', // leaf green — success stays legible
  accentColor: '#b06f86',    // rose
  backgroundColor: '#f0e7dd',// warm blush cream
  cardColor: '#fffdf8',
  textColor: '#3a2e30',      // warm aubergine ink
  headingFont: "'Fredoka', sans-serif",
  bodyFont: "'Nunito Sans', sans-serif",
}

// What a NEW guest-of-honor game starts with: the Cozy Christmas look (for the
// holiday-card season). Existing games keep their saved colors; BRIDE_THEME
// stays the fallback for any keys an older game never saved.
export const GUEST_OF_HONOR_NEW_THEME = {
  ...BRIDE_THEME,
  ...THEME_PRESETS.find(p => p.id === 'christmas').theme,
}

export const EDITIONS = {
  posted: {
    id: 'posted',
    label: "Who Posted This?",
    emoji: '🕵️',
    blurb: 'Guess who posted each quote, photo, or hot take.',
    defaultTheme: DEFAULT_THEME,
    sampleQuestions: POSTED_SAMPLE_QUESTIONS,
    hasSurvey: false,
    // Optional: the host can text a survey link to the group so each guest
    // digs up and submits their OWN posts, instead of the host sourcing them
    // all. The host still keeps the build-it-yourself flow. See GuestSurvey.jsx.
    hasGuestSurvey: true,
  },
  // Kept the internal id 'bride' for data compatibility with games already
  // created, but the edition is now the occasion-neutral "guest of honor" game.
  bride: {
    id: 'bride',
    label: 'How Well Do You Know Them?',
    emoji: '🎉',
    blurb: "A guest of honor fills in a survey, and everyone guesses their answers.",
    defaultTheme: BRIDE_THEME,
    newGameTheme: GUEST_OF_HONOR_NEW_THEME,
    sampleQuestions: BRIDE_SAMPLE_QUESTIONS,
    hasSurvey: true,
  },
  // Buzzer game-show edition — a different, three-screen architecture (TV /
  // host / player). It doesn't use the questions/theme model; its board + live
  // state live in dedicated tables (see supabase-migration-buzzer.sql). The
  // dashboard only creates it and hands out the three links.
  buzzer: {
    id: 'buzzer',
    label: 'Buzzed In · Game Show',
    emoji: '📣',
    blurb: 'A live buzzer board game — pick clues, race to buzz in, scores on the TV.',
    gameType: 'buzzer',
  },
}

// Resolve an edition config, defaulting to the original 'posted' game.
export function getEditionConfig(edition) {
  return EDITIONS[edition] || EDITIONS.posted
}

// The "make your own" blurb at the very end of every game (hosts can turn it
// off in Customize). Hidden everywhere until SHOP_URL is filled in.
export const SHOP_URL = 'https://mozees.etsy.com'
export const MAKE_YOUR_OWN_LINE = 'Loved this? Make a game about your own people, for any occasion.'

// Holiday outfits on the characters: on when the host picks them, or
// automatically for games using the Cozy Christmas colors (unless turned off).
export function isHolidayTheme(theme) {
  if (theme?.avatarStyle === 'holiday') return true
  if (theme?.avatarStyle === 'classic') return false
  return (theme?.accentColor || '').toLowerCase() === '#b8383b' && (theme?.primaryColor || '').toLowerCase() === '#2f5d46'
}

// Bonus questions are worth extra points (default 2); everything else is 1.
export const BONUS_POINT_OPTIONS = [2, 3, 5]
export function questionPoints(q) {
  return q?.bonus ? (Number(q.points) || 2) : 1
}
export function totalPoints(questions) {
  return (questions || []).reduce((sum, q) => sum + questionPoints(q), 0)
}

// Merge a game's saved theme (partial) over the defaults so older games
// without a `theme` field, or games missing individual keys, still render fine.
// Uses the game's edition default as the base so bride games fall back to the
// bridal palette, not the dark 'posted' one.
export function getTheme(game) {
  const base = getEditionConfig(game?.edition).defaultTheme
  return { ...base, ...(game?.theme || {}) }
}

// Append an alpha channel to a 6-digit hex color, e.g. withAlpha('#f0f0f0', 0.5) -> '#f0f0f080'
export function withAlpha(hex, alpha) {
  if (!hex || typeof hex !== 'string' || hex[0] !== '#' || hex.length !== 7) return hex
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0')
  return `${hex}${a}`
}

// Pick black or white text for readability on top of an arbitrary background color.
export function contrastColor(hex) {
  if (!hex || typeof hex !== 'string' || hex.length < 7) return '#111111'
  const c = hex.replace('#', '')
  const r = parseInt(c.substring(0, 2), 16)
  const g = parseInt(c.substring(2, 4), 16)
  const b = parseInt(c.substring(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#111111' : '#ffffff'
}

const loadedFonts = new Set()

// Injects a <link> tag for a Google Font if the given font-family value needs one.
// Safe to call repeatedly — each family is only loaded once.
export function ensureGoogleFont(fontValue) {
  if (typeof document === 'undefined') return
  const opt = FONT_OPTIONS.find(f => f.value === fontValue)
  if (!opt || !opt.google || loadedFonts.has(opt.google)) return
  loadedFonts.add(opt.google)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${opt.google}&display=swap`
  document.head.appendChild(link)
}
