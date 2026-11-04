import { lang, t } from './i18n'
// Дни храним как строки YYYY-MM-DD в локальном времени.

export type DayKey = string

export function dayKey(d: Date = new Date()): DayKey {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseDay(k: DayKey): Date {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(k: DayKey, n: number): DayKey {
  const d = parseDay(k)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export function daysBetween(a: DayKey, b: DayKey): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
}

/** Понедельник недели, в которую попадает день. */
export function weekStart(k: DayKey): DayKey {
  const wd = (parseDay(k).getDay() + 6) % 7
  return addDays(k, -wd)
}

const MONTHS = [t('янв'), t('фев'), t('мар'), t('апр'), t('мая'), t('июн'), t('июл'), t('авг'), t('сен'), t('окт'), t('ноя'), t('дек')]

export function humanDay(k: DayKey): string {
  const d = parseDay(k)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function hhmm(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function plural(n: number, one: string, few: string, many: string): string {
  if (lang === 'en') return Math.abs(n) === 1 ? one : many
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}
