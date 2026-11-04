import type { DayKey } from './date'
import type { Gender } from './gender'
import type { GameState } from './game'

export interface Look {
  name: string
  gender?: Gender // старые данные без пола читаются как мужской род
  hero?: string // кто стоит в комнате мини-себя — id персонажа Rocketbox (rooms/heroes.ts); старые «girl», «boy», «leon», «jesse» — первый своего пола
  gear?: string[] // надетые аксессуары героя — id вещей гардероба (lib/game WARDROBE)
  hair: number // индекс в HAIR_STYLES
  hairColor: number
  skin: number
  shirt: number
}

/** Что мини-ты отслеживает: выключенное не влияет на настроение и не показывается полоской. */
export type Track = 'food' | 'water' | 'sleep' | 'tasks' | 'money' | 'habits' | 'pills' | 'mood'

export interface Settings {
  waterGoal: number // стаканов в день
  kcalGoal: number // 0 — не считать; считается мягко: только «поела ли достаточно», без наказания за лишнее
  pills: string[] // что нужно принимать ежедневно
  budgetDay: number // ₽, 0 = не задан
  budgetWeek: number
  notify: boolean // напоминания (уведомления браузера)
  track: Record<Track, boolean>
  summarySeen?: DayKey // день, за который итоги уже показаны
  sleepAsked?: DayKey // утро, когда уже спросили про сон
}

export interface Macro {
  kcal: number
  p: number
  f: number
  c: number
}

export interface Meal extends Macro {
  id: string
  name: string
  ts: number
}

export interface DayLog {
  water: number
  pills: string[]
  meals: Meal[]
  mood?: number // 1..5, как себя чувствует сам пользователь
  sleepH?: number
  bonus?: number // бонус настроения (возвращение и т.п.)
}

export interface ShopItem extends Macro {
  id: string
  name: string
  status: 'buy' | 'fridge'
}

export interface Tx {
  id: string
  kind: 'in' | 'out' | 'save'
  amount: number
  note: string
  day: DayKey
  ts: number
  wishId?: string
}

export interface Wish {
  id: string
  name: string
  target: number
  saved: number
  doneDay?: DayKey
}

export interface Task {
  id: string
  title: string
  day: DayKey
  done: boolean
  doneDay?: DayKey
}

export interface Habit {
  id: string
  name: string
  kind: 'good' | 'bad'
  since: DayKey
  marks: DayKey[] // good: дни выполнения; bad: дни срыва
}

export interface Letter {
  id: string
  day: DayKey
  text: string
  read: boolean
}

export interface State {
  v: 1
  look: Look | null
  settings: Settings
  days: Record<DayKey, DayLog>
  sleepSince?: number
  shop: ShopItem[]
  money: Tx[]
  wishes: Wish[]
  tasks: Task[]
  habits: Habit[]
  stickers: Record<string, number>
  letters: Letter[]
  activeDays: DayKey[]
  welcomeBack?: { day: DayKey; gap: number }
  game?: GameState // игровой слой: монеты, квесты, серия, диски, вещи (lib/game)
}
