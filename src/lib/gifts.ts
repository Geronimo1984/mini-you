// Подарки: раз в сутки открывается новый (держит пользователя — завтра будет ещё). Хранится отдельно от
// основного сохранения: какие подарки уже открыты и когда будет готов следующий.

const KEY = 'mini-ty:gifts'

/** Все подарки: id, название, модель (public/models/trophy) и поворот лицом к нам [x, y] (сначала y — надпись
 * встаёт ровно, потом x — лицом к камере); каждый сверен на картинке. Модели — CC BY, авторы в
 * комментариях; PolyStation — своя коробка в комнате трофеев.
 * pose — как вещь лежит на полке (в руках — всегда лицом): 'lie' — плашмя, как приставка на столе; 'lean' — тонкая,
 * прислонена к стене; без pose — стоит, как коробка. */
export const GIFTS: { id: string; title: string; file?: string; rot?: [number, number]; pose?: 'lie' | 'lean' }[] = [
  { id: 'polystation', title: 'PolyStation' },
  { id: 'gb_box', title: 'Game Boy', file: 'gb_box' }, // Game Boy Original Box Packaging — adilvr
  { id: 'sms_box', title: 'Sega Master System', file: 'sms_box', rot: [Math.PI / 2, -Math.PI / 2] }, // Sega Master System Box Remastered — Melipone
  { id: 'tetris_box', title: 'Tetris', file: 'tetris_box' }, // коробки игр Game Boy, SNES, TMNT — Frank Rennau (rennau)
  { id: 'marioland_box', title: 'Super Mario Land', file: 'marioland_box' },
  { id: 'dk_box', title: 'Donkey Kong', file: 'dk_box' },
  { id: 'castlevania_box', title: 'Castlevania II', file: 'castlevania_box' },
  { id: 'asterix', title: 'Astérix', file: 'asterix' },
  { id: 'snes_mario', title: 'Super Mario World', file: 'snes_mario', rot: [0, -Math.PI / 2] },
  { id: 'snes_zelda', title: 'Zelda: A Link to the Past', file: 'snes_zelda', rot: [0, -Math.PI / 2] },
  { id: 'tmnt4', title: 'TMNT IV: Turtles in Time', file: 'tmnt4', rot: [0, -Math.PI / 2] },
  { id: 'nes_zelda', title: 'The Legend of Zelda', file: 'nes_zelda' }, // Nes Icons - Zelda Box — ahurig
  { id: 'ps1_case', title: 'PlayStation', file: 'ps1_case' }, // PS1 Case - Deathtrap Dungeon — mackydesign
  { id: 'dendy', title: 'Dendy Junior', file: 'dendy', rot: [0.7, 0], pose: 'lie' }, // Dendy Junior — otztava
  { id: 'ps1', title: 'PlayStation', file: 'ps1', rot: [0.5, 0], pose: 'lie' }, // PlayStation 1 — fabioroloff
  { id: 'gameboy', title: 'Game Boy', file: 'gameboy', pose: 'lean' }, // Nintendo GAME BOY — user12350
  { id: 'gbc', title: 'Game Boy Color', file: 'gbc', pose: 'lean' }, // Game Boy Color — pagesm
  { id: 'ps2_card', title: 'Memory Card', file: 'ps2_card', pose: 'lean' }, // ps2 memory card — DinixGlasses
  { id: 'walkman', title: 'Walkman', file: 'walkman' }, // Walkman — bloodmeat08
  { id: 'discman', title: 'Discman', file: 'discman', rot: [Math.PI / 2, 0], pose: 'lie' }, // Sony Discman D-181 — yanix
  { id: 'cassette', title: 'Mixtape', file: 'cassette', pose: 'lean' }, // Cassette Tape — joshtmc
  { id: 'vhs', title: 'VHS', file: 'vhs', pose: 'lean' }, // VHS Tape — setsubou
  { id: 'polaroid', title: 'Polaroid', file: 'polaroid', rot: [0, 0.6] }, // Polaroid 600 — perry_wubben
  { id: 'charizard', title: 'Charizard', file: 'charizard', rot: [Math.PI / 2, 0], pose: 'lean' }, // Pokemon TCG Charizard — rtql8d
  { id: 'card_pack', title: 'Pokémon Cards', file: 'card_pack', rot: [Math.PI / 2, Math.PI / 2], pose: 'lean' }, // Trading Card Pack — goonmize1
  { id: 'barbie', title: 'Barbie', file: 'barbie', rot: [0, -Math.PI / 2] }, // Barbie Box — shinnymodels
  { id: 'lego', title: 'LEGO', file: 'lego' }, // lego box — jubblys
  { id: 'nesquik', title: 'Nesquik', file: 'nesquik', rot: [0, -Math.PI / 2] }, // Nesquik Cereal Box — marcodesimone888
]
export const GIFT_IDS = GIFTS.map((g) => g.id)
export const GIFT_EVERY = 24 * 60 * 60 * 1000 // новый подарок — раз в сутки
/** Отладка: таймер всегда 0, подарки открываются без конца (повторы, когда новые кончились). В сборке — false. */
const GIFT_DEBUG = false

export interface GiftState {
  opened: string[] // id открытых подарков, по порядку
  nextAt: number // когда можно открыть следующий (мс)
}

export function giftState(): GiftState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as GiftState
  } catch {
    // нет хранилища — как в первый раз
  }
  return { opened: ['polystation'], nextAt: 0 } // PolyStation уже подарена, первый новый подарок ждёт сразу
}

function save(s: GiftState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // без хранилища подарок откроется, но не запомнится
  }
  window.dispatchEvent(new Event('gifts-change'))
}

/** Сколько мс до следующего подарка (0 — готов). */
export const giftLeft = (s = giftState()) => GIFT_DEBUG ? 0 : (GIFT_IDS.some((id) => !s.opened.includes(id)) ? Math.max(0, s.nextAt - Date.now()) : Infinity)

/** Открыть следующий подарок: случайный из ещё не открытых; следующий — через сутки. */
export function openGift(): string | null {
  const s = giftState()
  let left = GIFT_IDS.filter((id) => !s.opened.includes(id))
  if (GIFT_DEBUG && !left.length) left = GIFT_IDS.filter((id) => id !== s.opened[s.opened.length - 1])
  if (!left.length || (!GIFT_DEBUG && s.nextAt > Date.now())) return null
  const id = left[Math.floor(Math.random() * left.length)]
  save({ opened: [...s.opened.filter((x) => x !== id), id], nextAt: Date.now() + GIFT_EVERY })
  return id
}
