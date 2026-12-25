import { createContext, useContext } from 'react'
import { daysBetween, dayKey, type DayKey } from './date'
import { COINS_DEBUG, forgetDevBought, gameTick, STARTER, type GameEvent } from './game'
import { letterDue, writeLetter } from './letters'
import { EMPTY_DAY } from './pet'
import { newStickers, type StickerDef } from './stickers'
import type { DayLog, State } from './types'

const KEY = 'mini-ty:v1'

export function defaultState(): State {
  return {
    v: 1,
    look: null,
    settings: {
      waterGoal: 8,
      kcalGoal: 2000,
      pills: [],
      budgetDay: 0,
      budgetWeek: 0,
      notify: false,
      track: { food: true, water: true, sleep: true, tasks: true, money: true, habits: true, pills: true, mood: true },
    },
    days: {},
    shop: [],
    money: [],
    wishes: [],
    tasks: [],
    habits: [],
    stickers: {},
    letters: [],
    activeDays: [],
  }
}

export function loadState(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState()
    const s = migrate(JSON.parse(raw))
    if (COINS_DEBUG) forgetDevBought(s.game)
    return s
  } catch {
    return defaultState()
  }
}

/** Новые поля добавляются со значениями по умолчанию, старые данные не теряются. */
export function migrate(data: Partial<State>): State {
  const base = defaultState()
  const settings = { ...base.settings, ...data.settings }
  settings.track = { ...base.settings.track, ...data.settings?.track }
  // стартовый автомат — и тем, кто начал играть раньше
  const game = data.game && !data.game.owned.includes(STARTER) ? { ...data.game, owned: [...data.game.owned, STARTER] } : data.game
  return { ...base, ...data, game, settings, v: 1 }
}

export function saveState(s: State): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // хранилище недоступно (приватный режим) — работаем в памяти
  }
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

/** Лог дня для изменения: создаёт запись, если её ещё нет. */
export function dayOf(s: State, k: DayKey = dayKey()): DayLog {
  if (!s.days[k]) s.days[k] = { ...EMPTY_DAY, pills: [], meals: [] }
  return s.days[k]
}

export function markActive(s: State, k: DayKey): void {
  if (s.activeDays[s.activeDays.length - 1] !== k && !s.activeDays.includes(k)) {
    s.activeDays.push(k)
    s.activeDays.sort()
  }
}

/** Применить изменение: отметить день, выдать стикеры и письмо. */
export function applyUpdate(prev: State, fn: (d: State) => void, now = new Date()): { next: State; earned: StickerDef[]; events: GameEvent[] } {
  const next = structuredClone(prev)
  fn(next)
  const today = dayKey(now)
  markActive(next, today)
  if (letterDue(next, today)) {
    next.letters.push({ id: uid(), day: today, text: writeLetter(next, today), read: false })
  }
  const earned = newStickers(next, today)
  for (const st of earned) next.stickers[st.id] = now.getTime()
  const events = next.look ? gameTick(next, today) : [] // квесты, монеты, серия, места, главы
  return { next, earned, events }
}

/** Сколько дней пропущено с последнего действия (0 — заходил сегодня или вчера). */
export function missedDays(s: State, now = new Date()): number {
  const last = s.activeDays[s.activeDays.length - 1]
  if (!last) return 0
  const gap = daysBetween(last, dayKey(now))
  return gap >= 2 ? gap - 1 : 0
}

export interface StoreApi {
  state: State
  update: (fn: (d: State) => void) => void
  replace: (s: State) => void
}

export const StoreContext = createContext<StoreApi | null>(null)

export function useStore(): StoreApi {
  const api = useContext(StoreContext)
  if (!api) throw new Error('StoreContext не задан')
  return api
}
