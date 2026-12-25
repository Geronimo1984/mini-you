import { addDays, daysBetween, type DayKey } from './date'
import { t } from './i18n'
import { dayLog, spentOn } from './pet'
import type { State, Track } from './types'

// Игровой слой поверх трекера: квесты дня, монеты, серия дней с «заморозкой», коллекция дисков, места открываются
// по дням, главы по стадиям, сезоны. Всё — чистые функции от состояния; события (монеты, диск, новое место, глава)
// возвращаются наружу, App показывает их всплывающими окнами.

export interface GameState {
  coins: number
  quests: { day: DayKey; ids: string[]; done: string[]; bonus: boolean }
  freezes: number // «заморозки» серии: спасают один пропущенный день
  frozen: DayKey[] // дни, засчитанные заморозкой
  discs: string[] // собранные диски
  owned: string[] // купленные вещи (комната, одежда)
  unlocked: string[] // открытые места (SceneId)
  chapter: number // последняя показанная глава
  play?: { day: DayKey; coins: number } // монеты из мини-игр за день (с потолком)
  best?: Record<string, number> // рекорды мини-игр
  boxes?: number // неоткрытые коробки-сюрпризы
  hidden?: string[] // купленные вещи, убранные из комнаты
  place?: Record<string, [number, number, number, number]> // своя расстановка вещи: x, y, z, поворот
  devBought?: string[] // куплено в разработке (COINS_DEBUG) — после перезапуска снова не куплено
}

/** Стоит в зале с самого начала: без него на первом уровне в игровой не во что было играть (24.12.2026). */
export const STARTER = 'arcadeA'

export const newGame = (): GameState => ({
  coins: 0,
  quests: { day: '', ids: [], done: [], bonus: false },
  freezes: 1,
  frozen: [],
  discs: [],
  owned: [STARTER],
  unlocked: [],
  chapter: 0,
})

/* ---------- квесты дня ---------- */

interface QuestDef {
  id: string
  track: Track
  title: string // показывается через t()
  coins: number
  done: (s: State, day: DayKey) => boolean
}

export const QUESTS: QuestDef[] = [
  { id: 'water4', track: 'water', title: 'Выпить 4 стакана воды', coins: 10, done: (s, d) => dayLog(s, d).water >= 4 },
  { id: 'waterGoal', track: 'water', title: 'Выпить всю воду за день', coins: 20, done: (s, d) => dayLog(s, d).water >= s.settings.waterGoal },
  { id: 'meal2', track: 'food', title: 'Поесть 2 раза', coins: 10, done: (s, d) => dayLog(s, d).meals.length >= 2 },
  { id: 'task1', track: 'tasks', title: 'Закрыть одно дело', coins: 15, done: (s, d) => s.tasks.some((x) => x.done && x.doneDay === d) },
  { id: 'task3', track: 'tasks', title: 'Закрыть три дела', coins: 25, done: (s, d) => s.tasks.filter((x) => x.done && x.doneDay === d).length >= 3 },
  { id: 'mood', track: 'mood', title: 'Рассказать, как ты', coins: 10, done: (s, d) => dayLog(s, d).mood !== undefined },
  { id: 'sleep', track: 'sleep', title: 'Отметить сон', coins: 10, done: (s, d) => dayLog(s, d).sleepH !== undefined },
  { id: 'habit', track: 'habits', title: 'Сделать полезную привычку', coins: 15, done: (s, d) => s.habits.some((h) => h.kind === 'good' && h.marks.includes(d)) },
  { id: 'pills', track: 'pills', title: 'Принять все таблетки', coins: 10, done: (s, d) => s.settings.pills.length > 0 && dayLog(s, d).pills.length >= s.settings.pills.length },
  { id: 'money', track: 'money', title: 'Записать трату или доход', coins: 10, done: (s, d) => s.money.some((x) => x.day === d) || spentOn(s, d) > 0 },
]
export const QUEST_BONUS = 30 // все три за день

function seedOf(k: string): number {
  let h = 11
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

/** Три квеста на день: по дате, только из того, что отслеживается (таблетки — если они заданы). */
export function questsFor(s: State, day: DayKey): string[] {
  const pool = QUESTS.filter((q) => s.settings.track?.[q.track] !== false && (q.id !== 'pills' || s.settings.pills.length > 0))
  const out: string[] = []
  let seed = seedOf(day)
  while (out.length < Math.min(3, pool.length)) {
    const q = pool[seed % pool.length]
    if (!out.includes(q.id) && !(out.includes('water4') && q.id === 'waterGoal') && !(out.includes('waterGoal') && q.id === 'water4') && !(out.includes('task1') && q.id === 'task3') && !(out.includes('task3') && q.id === 'task1')) out.push(q.id)
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
  }
  return out
}

/* ---------- серия дней ---------- */

/** Серия: дни подряд с отметками, дни-«заморозки» тоже считаются. */
export function streakOf(s: State, today: DayKey): number {
  const set = new Set([...s.activeDays, ...(s.game?.frozen ?? [])])
  let k = set.has(today) ? today : addDays(today, -1)
  let n = 0
  while (set.has(k)) {
    n++
    k = addDays(k, -1)
  }
  return n
}
const STREAK_PRIZES: [number, number, number][] = [
  // [дней, монет, заморозок]
  [3, 20, 0],
  [7, 50, 1],
  [14, 80, 1],
  [30, 150, 2],
  [60, 300, 2],
]

/* ---------- диски ---------- */

/** Коллекция дисков: те же, что крутятся на загрузке (textures/discs). */
export const DISCS: { id: string; title: string }[] = [
  { id: 'crash', title: 'Crash Bandicoot' },
  { id: 'crash_art', title: 'Crash Bandicoot (art)' },
  { id: 'vicecity', title: 'GTA: Vice City' },
  { id: 're2', title: 'Resident Evil 2' },
  { id: 'silenthill', title: 'Silent Hill' },
  { id: 'sims2', title: 'The Sims 2' },
  { id: 'tekken3', title: 'Tekken 3' },
  { id: 'thps2', title: "Tony Hawk's Pro Skater 2" },
]

/* ---------- мини-игры на PolyStation ---------- */

/** Сколько монет в день можно заработать играми: копить надо в основном заботой о себе, игры — приятный довесок. */
export const PLAY_CAP = 40
export const playCap = (g: GameState | undefined) => (setDone(g, 'arcade') ? 60 : PLAY_CAP)

/** Итог партии: рекорд и монеты (не больше дневного потолка). Возвращает, сколько монет начислено. */
export function playReward(s: State, today: DayKey, id: string, score: number, coins: number): number {
  const g = (s.game ??= newGame())
  if (!g.play || g.play.day !== today) g.play = { day: today, coins: 0 }
  const got = Math.max(0, Math.min(Math.floor(coins), playCap(g) - g.play.coins))
  g.play.coins += got
  g.coins += got
  g.best = { ...g.best, [id]: Math.max(g.best?.[id] ?? 0, score) }
  return got
}

/* ---------- вещи для комнаты: магазин, редкость, наборы, уют ---------- */

export type Rarity = 'common' | 'rare' | 'epic' | 'legend'
export const RARITY: Record<Rarity, { title: string; color: string }> = {
  common: { title: 'Обычная', color: '#9aa6c8' },
  rare: { title: 'Редкая', color: '#6aa8ff' },
  epic: { title: 'Эпическая', color: '#c27aff' },
  legend: { title: 'Легендарная', color: '#ffd86a' },
}

export interface DecorDef {
  id: string
  title: string
  desc: string
  price: number // 0 — не продаётся (приз)
  rarity: Rarity
  cozy: number // сколько уюта добавляет
  set?: 'neon' | 'arcade'
  lvl?: number // с какого уровня уюта появляется в магазине
  game?: 'rhythm' | 'catch' | 'sheep' | 'memory' | 'claw' | 'dance' | 'bags' // автомат запускает мини-игру
  figure?: boolean // фигурка: стоит на стеклянной полке
}

/** Каталог: модели — в scenes/rooms/decor.ts (там же авторы). Окончательный набор моделей ещё утверждается. */
export const DECOR: DecorDef[] = [
  { id: 'stars', title: 'Звёзды на потолке', desc: 'Светятся в темноте и тихо мерцают', price: 60, rarity: 'common', cozy: 2, set: 'neon' },
  { id: 'lava', title: 'Лава-лампа', desc: 'Восковые капли плывут вверх и вниз', price: 70, rarity: 'common', cozy: 2, set: 'neon' },
  { id: 'lavaPs1', title: 'Лава-лампа 2000-х', desc: 'Стоит на столе у компьютера, воск переливается', price: 90, rarity: 'rare', cozy: 2, lvl: 2 },
  { id: 'chair', title: 'Надувное кресло', desc: 'Прозрачное, мягкое — пружинит от нажатия', price: 110, rarity: 'rare', cozy: 3, lvl: 2 },
  { id: 'jelly', title: 'Лампа с медузами', desc: 'Медузы плавают в светящейся колбе', price: 130, rarity: 'epic', cozy: 3, set: 'neon', lvl: 2 },
  { id: 'neonName', title: 'Неон с именем', desc: 'Твоё имя розовым неоном на стене', price: 150, rarity: 'legend', cozy: 4, set: 'neon', lvl: 3 },
  { id: 'arcadeA', title: 'Автомат «Захватчики»', desc: 'Нажми — сыграешь в «Ловца перекусов»', price: 120, rarity: 'rare', cozy: 3, set: 'arcade', lvl: 2, game: 'catch' },
  { id: 'arcadeB', title: 'Автомат «Драка»', desc: 'Нажми — сыграешь в «Ритм ✕○△□»', price: 140, rarity: 'epic', cozy: 3, set: 'arcade', lvl: 3, game: 'rhythm' },
  { id: 'claw', title: 'Автомат с игрушками', desc: 'Нажми — сыграешь в «Кран с игрушками»', price: 130, rarity: 'rare', cozy: 3, set: 'arcade', lvl: 2, game: 'claw' },
  { id: 'arcSheep', title: 'Автомат «Барашек»', desc: 'Нажми — сыграешь в «Сонного барашка»', price: 80, rarity: 'common', cozy: 2, game: 'sheep' },
  { id: 'arcKirby', title: 'Автомат «Пакеты на кассе»', desc: 'Нажми — разложишь продукты по пакетам', price: 100, rarity: 'rare', cozy: 3, game: 'bags' },
  { id: 'arcFortune', title: 'Гадалка в будке', desc: 'Нажми — предскажет, каким будет день', price: 110, rarity: 'rare', cozy: 3, lvl: 2 },
  { id: 'arcPinball', title: 'Пинбол', desc: 'Нажми — замигает и зазвенит', price: 130, rarity: 'rare', cozy: 3, lvl: 2 },
  { id: 'arcDance', title: 'Танцевальный автомат', desc: 'Нажми — сыграешь в танцы', price: 140, rarity: 'epic', cozy: 4, lvl: 3, game: 'dance' },
  { id: 'shelf', title: 'Стеклянная полка', desc: 'С подсветкой — для фигурок', price: 0, rarity: 'rare', cozy: 2 },
  { id: 'figCake', title: 'Фигурка «Тортик»', desc: 'Приз за 3 дня подряд', price: 0, rarity: 'rare', cozy: 1, figure: true },
  { id: 'figPumpkin', title: 'Фигурка «Тыква»', desc: 'Приз за 7 дней подряд', price: 0, rarity: 'epic', cozy: 1, figure: true },
]
export const decorOf = (id: string) => DECOR.find((d) => d.id === id)

/** Фигурки — за серию дней (первая приходит вместе с полкой). */
const STREAK_FIGURES: Record<number, string> = { 3: 'figCake', 7: 'figPumpkin' }

export const SETS: Record<'neon' | 'arcade', { title: string; bonus: string; coins: number }> = {
  neon: { title: 'Неоновая ночь', bonus: 'Комната светится по-ночному, +60 🪙', coins: 60 },
  arcade: { title: 'Зал автоматов', bonus: 'Потолок монет из игр — 60 в день, +80 🪙', coins: 80 },
}
export const setDone = (g: GameState | undefined, set: 'neon' | 'arcade') => DECOR.filter((d) => d.set === set).every((d) => g?.owned.includes(d.id))

/** Уют: сумма за вещи в комнате; уровень открывает новые вещи в магазине. */
const COZY_LVL = [0, 4, 9, 15, 22]
export function cozyOf(g: GameState | undefined) {
  const pts = DECOR.filter((d) => g?.owned.includes(d.id) && !g?.hidden?.includes(d.id)).reduce((a, d) => a + d.cozy, 0)
  const lvl = COZY_LVL.filter((x) => pts >= x).length
  return { pts, lvl, next: COZY_LVL[lvl] ?? null }
}

/** Тестовая сборка приложения для хозяйки (desktop/build.sh ставит VITE_TEST=1): монет бесконечно, всё открыто.
 *  Перед выпуском для других — собрать с MINI_TEST=0. */
const TEST_BUILD = import.meta.env.VITE_TEST === '1'
/** Отладка (разработка и тестовая сборка): монет бесконечно — покупка не списывает, всё по карману. */
export const COINS_DEBUG = import.meta.env.DEV || TEST_BUILD
export const canPay = (g: GameState, price: number) => COINS_DEBUG || g.coins >= price
/** При запуске (разработка): купленное с бесконечными монетами снова не куплено — анимацию покупки можно смотреть заново. */
export function forgetDevBought(g: GameState | undefined) {
  if (TEST_BUILD) return // в тестовой сборке купленное остаётся
  if (!g?.devBought?.length) return
  const was = new Set(g.devBought.filter((id) => id !== STARTER))
  g.owned = g.owned.filter((id) => !was.has(id))
  g.devBought = []
}

/** Купить вещь: хватает монет и уровня — списывает и кладёт в комнату. */
export function buyDecor(s: State, id: string): boolean {
  const g = (s.game ??= newGame())
  const d = decorOf(id)
  if (!d || !d.price || g.owned.includes(id) || !canPay(g, d.price) || (d.lvl ?? 1) > cozyLvl(g)) return false
  if (COINS_DEBUG) (g.devBought ??= []).push(id)
  else g.coins -= d.price
  g.owned.push(id)
  return true
}

/** Коробка-сюрприз: монеты, заморозка или вещь, которой ещё нет. */
export type BoxPrize = { kind: 'coins'; n: number } | { kind: 'freeze' } | { kind: 'decor'; id: string }
export function openBox(s: State, rnd: () => number = Math.random): BoxPrize | null {
  const g = (s.game ??= newGame())
  if (!g.boxes) return null
  g.boxes--
  const r = rnd()
  const lvl = cozyOf(g).lvl
  const pool = DECOR.filter((d) => d.price && !g.owned.includes(d.id) && (d.rarity === 'common' || d.rarity === 'rare') && (d.lvl ?? 1) <= lvl)
  if (r < 0.15 && pool.length) {
    const d = pool[Math.floor(rnd() * pool.length)]
    g.owned.push(d.id)
    return { kind: 'decor', id: d.id }
  }
  if (r < 0.35) {
    g.freezes++
    return { kind: 'freeze' }
  }
  const n = 15 + Math.floor(rnd() * 6) * 5
  g.coins += n
  return { kind: 'coins', n }
}

/* ---------- места открываются по дням ---------- */

/** С какого «дня вместе» открывается место (кухня, дела и трофеи — сразу). */
export const UNLOCK_DAY: Record<string, number> = { habits: 2, bad: 2, mood: 3, store: 4, money: 5 }
/** Отладка (разработка и тестовая сборка): открыты все места и все зоны игровой, как будто уют на максимуме. */
export const UNLOCK_DEBUG = import.meta.env.DEV || TEST_BUILD
export const placeOpen = (s: State, scene: string) => UNLOCK_DEBUG || (UNLOCK_DAY[scene] ?? 1) <= s.activeDays.length || !!s.game?.unlocked.includes(scene)
/** Уровень уюта для открытия зон и вещей (при отладке — всё открыто). */
export const cozyLvl = (g: GameState | undefined) => (UNLOCK_DEBUG ? 99 : cozyOf(g).lvl)

/* ---------- главы ---------- */

export const CHAPTERS: { day: number; title: string; text: string }[] = [
  { day: 1, title: 'Глава 1. Знакомство', text: 'Привет! Я — это ты, только маленький. Будем жить вместе в этой комнате и заботиться друг о друге.' },
  { day: 3, title: 'Глава 2. Обживаемся', text: 'Мы уже три дня вместе! Комната стала уютнее. Кажется, здесь можно что-то поменять — копи монеты.' },
  { day: 7, title: 'Глава 3. Подросток', text: 'Неделя! Я подрос. Теперь у меня свой характер — и свой стиль. Загляни в гардероб.' },
  { day: 14, title: 'Глава 4. Свои правила', text: 'Две недели подряд — это уже привычка, а не случайность. Горжусь нами.' },
  { day: 30, title: 'Глава 5. Взрослые', text: 'Месяц вместе. Я вырос — и ты тоже, даже если не замечаешь. Спасибо, что не бросил{|а} меня.' },
]

/* ---------- сезоны ---------- */

export type Season = 'halloween' | 'newyear' | 'valentine' | null
export function seasonOf(now: Date = new Date()): Season {
  const m = now.getMonth() + 1
  const d = now.getDate()
  if ((m === 10 && d >= 25) || (m === 11 && d <= 2)) return 'halloween'
  if ((m === 12 && d >= 20) || (m === 1 && d <= 10)) return 'newyear'
  if (m === 2 && d >= 10 && d <= 15) return 'valentine'
  return null
}
export const SEASON_TITLE: Record<Exclude<Season, null>, string> = { halloween: 'Хэллоуин', newyear: 'Новый год', valentine: 'День святого Валентина' }

/* ---------- ход игры после каждого изменения ---------- */

export type GameEvent =
  | { kind: 'quest'; title: string; coins: number }
  | { kind: 'bonus'; coins: number }
  | { kind: 'disc'; id: string; title: string }
  | { kind: 'streak'; days: number; coins: number; freezes: number }
  | { kind: 'freeze'; day: DayKey }
  | { kind: 'unlock'; scene: string }
  | { kind: 'chapter'; n: number }
  | { kind: 'box' }
  | { kind: 'figure'; id: string }
  | { kind: 'set'; set: 'neon' | 'arcade'; coins: number }

/** Применяется к новому состоянию после каждого действия (store.applyUpdate): квесты, награды, серия, места. */
export function gameTick(s: State, today: DayKey, rnd: () => number = Math.random): GameEvent[] {
  const ev: GameEvent[] = []
  if (!s.game) {
    s.game = newGame()
    // старое сохранение: всё, что уже было открыто, остаётся открытым, пройденные главы не показываются заново
    if (s.look && s.activeDays.length) {
      s.game.unlocked = Object.keys(UNLOCK_DAY)
      s.game.chapter = CHAPTERS.filter((c) => s.activeDays.length >= c.day).length
    }
  }
  const g = s.game
  // новый день — новые квесты
  if (g.quests.day !== today) g.quests = { day: today, ids: questsFor(s, today), done: [], bonus: false }
  for (const id of g.quests.ids) {
    const q = QUESTS.find((x) => x.id === id)
    if (!q || g.quests.done.includes(id) || !q.done(s, today)) continue
    g.quests.done.push(id)
    g.coins += q.coins
    ev.push({ kind: 'quest', title: q.title, coins: q.coins })
  }
  if (!g.quests.bonus && g.quests.ids.length && g.quests.done.length === g.quests.ids.length) {
    g.quests.bonus = true
    g.coins += QUEST_BONUS
    ev.push({ kind: 'bonus', coins: QUEST_BONUS })
    // и коробка-сюрприз
    g.boxes = (g.boxes ?? 0) + 1
    ev.push({ kind: 'box' })
    // за полный день — диск в коллекцию (пока есть несобранные)
    const left = DISCS.filter((d) => !g.discs.includes(d.id))
    if (left.length) {
      const d = left[Math.floor(rnd() * left.length)]
      g.discs.push(d.id)
      ev.push({ kind: 'disc', id: d.id, title: d.title })
    }
  }
  // заморозка: пропущен ровно один день — он засчитывается, серия не рвётся
  const prev = s.activeDays.filter((k) => k < today).pop()
  if (prev && daysBetween(prev, today) === 2 && g.freezes > 0) {
    const gap = addDays(today, -1)
    if (!g.frozen.includes(gap)) {
      g.freezes--
      g.frozen.push(gap)
      ev.push({ kind: 'freeze', day: gap })
    }
  }
  // награды за серию — один раз на каждый рубеж (рубеж помечается заморозкой-историей в owned)
  const st = streakOf(s, today)
  for (const [days, coins, freezes] of STREAK_PRIZES) {
    const key = `streak:${days}`
    if (st >= days && !g.owned.includes(key)) {
      g.owned.push(key)
      g.coins += coins
      g.freezes += freezes
      ev.push({ kind: 'streak', days, coins, freezes })
      // фигурка за серию: первая приходит со стеклянной полкой
      const fig = STREAK_FIGURES[days]
      if (fig && !g.owned.includes(fig)) {
        if (!g.owned.includes('shelf')) g.owned.push('shelf')
        g.owned.push(fig)
        ev.push({ kind: 'figure', id: fig })
      }
    }
  }
  // собранный набор — бонус один раз
  for (const set of ['neon', 'arcade'] as const) {
    const key = `set:${set}`
    if (setDone(g, set) && !g.owned.includes(key)) {
      g.owned.push(key)
      g.coins += SETS[set].coins
      ev.push({ kind: 'set', set, coins: SETS[set].coins })
    }
  }
  // места: новые открылись по дням
  for (const [scene, day] of Object.entries(UNLOCK_DAY)) {
    if (s.activeDays.length >= day && !g.unlocked.includes(scene)) {
      g.unlocked.push(scene)
      if (scene !== 'bad' && s.activeDays.length > 1) ev.push({ kind: 'unlock', scene })
    }
  }
  // главы
  const ch = CHAPTERS.filter((c) => s.activeDays.length >= c.day).length
  if (ch > g.chapter) {
    g.chapter = ch
    ev.push({ kind: 'chapter', n: ch })
  }
  return ev
}

export const questTitle = (id: string) => t(QUESTS.find((q) => q.id === id)?.title ?? id)
