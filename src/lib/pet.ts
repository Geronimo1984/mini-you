import { addDays, dayKey, daysBetween, weekStart, type DayKey } from './date'
import type { DayLog, State, Track } from './types'
import { t } from './i18n'

// Вся логика питомца — чистые функции от состояния и текущего времени.
// Питомец не умирает и не наказывает: ни одна шкала не опускается ниже FLOOR.

export const FLOOR = 20

export type Stage = 'baby' | 'teen' | 'adult'

export type Mood = 'happy' | 'good' | 'ok' | 'meh' | 'missing'

export type Need = 'hungry' | 'thirsty' | 'sleepy' | 'anxious' | null

export interface Stats {
  food: number | null // null — не отслеживается (настройки)
  water: number | null
  pills: number | null
  sleep: number | null
  tasks: number | null
  budget: number | null
  habits: number | null
  own: number | null
  total: number
  mood: Mood
  need: Need
  sleeping: boolean
}

export const EMPTY_DAY: DayLog = { water: 0, pills: [], meals: [] }

const clamp = (v: number, lo = FLOOR, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v)))

export function dayLog(s: State, k: DayKey): DayLog {
  return s.days[k] ?? EMPTY_DAY
}

export function spentOn(s: State, k: DayKey): number {
  return s.money.filter((t) => t.kind === 'out' && t.day === k).reduce((a, t) => a + t.amount, 0)
}

export function savedOn(s: State, k: DayKey): number {
  return s.money.filter((t) => t.kind === 'save' && t.day === k).reduce((a, t) => a + t.amount, 0)
}

export function spentWeek(s: State, k: DayKey): number {
  const from = weekStart(k)
  return s.money
    .filter((t) => t.kind === 'out' && t.day >= from && t.day <= k)
    .reduce((a, t) => a + t.amount, 0)
}

function foodScore(s: State, now: Date): number {
  const today = dayKey(now)
  const meals = [...dayLog(s, today).meals, ...dayLog(s, addDays(today, -1)).meals]
  const last = meals.reduce((m, x) => Math.max(m, x.ts), 0)
  if (!last) return now.getHours() < 10 ? 60 : 35
  const hours = (now.getTime() - last) / 3600000
  const byTime = clamp(100 - Math.max(0, hours - 1) * 11)
  // калории — мягко, для подростков: важно только «поела достаточно к этому часу» (день еды — с 8 до 20);
  // съесть больше цели не наказывается и цифры нигде не показываются
  const goal = s.settings.kcalGoal
  const expected = goal * Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - 8) / 12))
  if (!goal || expected < 300) return byTime
  const eaten = dayLog(s, today).meals.reduce((a, m) => a + (m.kcal || 0), 0)
  const enough = clamp(40 + (eaten / (expected * 0.7)) * 60)
  return clamp(byTime * 0.6 + enough * 0.4)
}

function waterScore(s: State, today: DayKey): number {
  const goal = Math.max(1, s.settings.waterGoal)
  return clamp(30 + (dayLog(s, today).water / goal) * 70)
}

function pillsScore(s: State, today: DayKey): number | null {
  const need = s.settings.pills
  if (!need.length) return null
  const taken = dayLog(s, today).pills.filter((p) => need.includes(p)).length
  return clamp(55 + (taken / need.length) * 45)
}

export function sleepScoreFor(hours: number | undefined): number {
  if (hours === undefined) return 65
  if (hours >= 7 && hours <= 9.5) return 100
  if (hours >= 6) return 80
  if (hours >= 5) return 60
  return 45
}

function tasksScore(s: State, today: DayKey): number | null {
  const list = s.tasks.filter((t) => t.day === today || (t.done && t.doneDay === today))
  if (!list.length) return null
  const done = list.filter((t) => t.done).length
  return clamp(50 + (done / list.length) * 50)
}

/** Бюджет: уложился — радуется, отложил — ещё больше, перетратил — тревожится. */
export function budgetScore(s: State, today: DayKey): number | null {
  const { budgetDay, budgetWeek } = s.settings
  if (!budgetDay && !budgetWeek) return null
  const saved = savedOn(s, today) > 0 ? 10 : 0
  let ratio = 0
  if (budgetDay) ratio = Math.max(ratio, spentOn(s, today) / budgetDay)
  if (budgetWeek) ratio = Math.max(ratio, spentWeek(s, today) / budgetWeek)
  if (ratio <= 1) return clamp(90 + saved)
  return clamp(90 - (ratio - 1) * 110 + saved, 30)
}

function habitsScore(s: State, today: DayKey): number | null {
  if (!s.habits.length) return null
  let score = 0
  for (const h of s.habits) {
    const marked = h.marks.includes(today)
    if (h.kind === 'good') score += marked ? 100 : 60
    else score += marked ? 45 : 95
  }
  return clamp(score / s.habits.length)
}

function ownScore(s: State, today: DayKey): number | null {
  const m = dayLog(s, today).mood
  return m ? clamp(20 + m * 16) : null
}

/** Был ли пользователь давно (больше суток без действий). */
export function isMissing(s: State, now: Date): boolean {
  const last = s.activeDays[s.activeDays.length - 1]
  if (!last) return false
  return daysBetween(last, dayKey(now)) >= 2
}

const WEIGHTS = { food: 3, water: 2, pills: 1.5, sleep: 2, tasks: 2, budget: 1.5, habits: 1.5, own: 1.5 }

export function computeStats(s: State, now: Date = new Date()): Stats {
  const today = dayKey(now)
  const log = dayLog(s, today)
  const lastNight = log.sleepH ?? dayLog(s, addDays(today, -1)).sleepH
  const on = (k: Track) => s.settings.track?.[k] !== false
  const parts = {
    food: on('food') ? foodScore(s, now) : null,
    water: on('water') ? waterScore(s, today) : null,
    pills: on('pills') ? pillsScore(s, today) : null,
    sleep: on('sleep') ? sleepScoreFor(lastNight) : null,
    tasks: on('tasks') ? tasksScore(s, today) : null,
    budget: on('money') ? budgetScore(s, today) : null,
    habits: on('habits') ? habitsScore(s, today) : null,
    own: on('mood') ? ownScore(s, today) : null,
  }
  let sum = 0
  let w = 0
  for (const [k, v] of Object.entries(parts)) {
    if (v === null) continue
    const wk = WEIGHTS[k as keyof typeof WEIGHTS]
    sum += v * wk
    w += wk
  }
  const total = clamp((w ? sum / w : 75) + (log.bonus ?? 0))
  const sleeping = s.sleepSince !== undefined

  let mood: Mood
  if (isMissing(s, now)) mood = 'missing'
  else if (total >= 85) mood = 'happy'
  else if (total >= 68) mood = 'good'
  else if (total >= 50) mood = 'ok'
  else mood = 'meh'

  let need: Need = null
  if (parts.budget !== null && parts.budget < 60) need = 'anxious'
  if (parts.water !== null && parts.water < 50) need = 'thirsty'
  if (parts.food !== null && parts.food < 45) need = 'hungry'
  if (on('sleep') && !sleeping && (now.getHours() >= 23 || now.getHours() < 5)) need = 'sleepy'
  // пока есть нужда, «счастлив» не бывает — максимум «доволен»
  if (need && mood === 'happy') mood = 'good'

  return { ...parts, total, mood, need, sleeping }
}

/** «Дни вместе» — дни, в которые было хотя бы одно действие. От них растёт питомец. */
export function daysTogether(s: State): number {
  return s.activeDays.length
}

export function stageFor(days: number): Stage {
  if (days >= 30) return 'adult'
  if (days >= 7) return 'teen'
  return 'baby'
}

export const STAGE_NAME: Record<Stage, string> = { baby: t('малыш{|ка}'), teen: t('подросток'), adult: t('взросл{ый|ая}') }

export function nextStageAt(days: number): number | null {
  if (days < 7) return 7
  if (days < 30) return 30
  return null
}

/** Текущая серия дней подряд (сегодня или вчера должны быть активными). */
export function streak(s: State, today: DayKey): number {
  const set = new Set(s.activeDays)
  let k = set.has(today) ? today : addDays(today, -1)
  let n = 0
  while (set.has(k)) {
    n++
    k = addDays(k, -1)
  }
  return n
}

export const MOOD_TEXT: Record<Mood, string> = {
  happy: t('СЧАСТЛИВ{|А}'),
  good: t('ДОВОЛ{ЕН|ЬНА}'),
  ok: t('НОРМАЛЬНО'),
  meh: t('ВЯЛ{ЫЙ|АЯ}'),
  missing: t('СКУЧАЕТ'),
}

export const NEED_TEXT: Record<Exclude<Need, null>, string> = {
  hungry: t('хочет есть'),
  thirsty: t('хочет пить'),
  sleepy: t('пора спать'),
  anxious: t('переживает за деньги'),
}

/** Что сказать в облачке над питомцем. */
export function speech(st: Stats, name: string): string {
  if (st.sleeping) return 'Zzz...'
  if (st.mood === 'missing') return t('{0}, я скучал{|а}...', name)
  switch (st.need) {
    case 'hungry':
      return t('Давай перекусим?')
    case 'thirsty':
      return t('Стаканчик воды?')
    case 'sleepy':
      return t('Уже поздно. Отдохнём?')
    case 'anxious':
      return t('Траты сегодня большие. Ничего, завтра выровняем.')
  }
  if (st.mood === 'happy') return t('Отличный день!')
  if (st.mood === 'good') return t('Мне хорошо с тобой.')
  if (st.mood === 'ok') return t('Как ты?')
  return t('Немного вяло... Может, воды?')
}

/** Полоски на экране: только то, что отслеживается; key — куда ведёт нажатие на полоску. */
export type NeedKey = 'food' | 'water' | 'sleep' | 'tasks' | 'money' | 'habits'
export function needRows(st: Stats, track: Partial<Record<Track, boolean>> | undefined): [NeedKey, string, number | null][] {
  const all: [NeedKey, string, number | null][] = [
    ['food', t('Сытость'), st.food],
    ['water', t('Вода'), st.water],
    ['sleep', t('Сон'), st.sleep],
    ['tasks', t('Дела'), st.tasks],
    ['money', t('Деньги'), st.budget],
    ['habits', t('Привычки'), st.habits],
  ]
  return all.filter(([k]) => track?.[k] !== false)
}

/** Чего больше всего не хватает сейчас — для подсказки «почему мне так» (null — всё хорошо). */
export function weakest(st: Stats, track: Partial<Record<Track, boolean>> | undefined): { key: NeedKey | 'pills'; value: number } | null {
  const rows: [NeedKey | 'pills', number | null][] = [...needRows(st, track).map(([k, , v]): [NeedKey, number | null] => [k, v]), ['pills', st.pills]]
  let best: { key: NeedKey | 'pills'; value: number } | null = null
  for (const [k, v] of rows) if (v !== null && v < 60 && (!best || v < best.value)) best = { key: k, value: v }
  return best
}
