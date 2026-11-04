import { addDays, daysBetween, plural, type DayKey } from './date'
import { gx } from './gender'
import { dayLog, spentOn, streak } from './pet'
import type { State } from './types'
import { t } from './i18n'

// Письмо от питомца раз в 2–3 дня по данным за последние дни. Тон — забота.

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length]
}

function seedOf(k: DayKey): number {
  let h = 7
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) | 0
  return h
}

export function letterDue(s: State, today: DayKey): boolean {
  if (s.activeDays.length < 2) return false
  const last = s.letters[s.letters.length - 1]
  if (!last) return true
  const gap = daysBetween(last.day, today)
  return gap >= 3 || (gap === 2 && seedOf(today) % 2 === 0)
}

export function writeLetter(s: State, today: DayKey): string {
  const name = s.look?.name || t('друг')
  const seed = seedOf(today)
  const days = [1, 2, 3].map((i) => addDays(today, -i))
  const logs = days.map((d) => dayLog(s, d))
  const lines: string[] = []

  lines.push(pick([t('Привет, {0}!', name), t('Дорог{ой|ая} {0},', name), t('{0}, привет из нашей комнаты!', name)], seed))

  const water = logs.reduce((a, l) => a + l.water, 0) / days.length
  const goal = s.settings.waterGoal
  if (water >= goal) lines.push(t('Ты пил{|а} воду как настоящ{ий|ая} чемпион{|ка}. Мне от этого так свежо!'))
  else if (water > 0)
    lines.push(t('В среднем выходило {0} из {1} стаканов воды. Давай поставим бутылку на видное место?', water.toFixed(1), goal))
  else lines.push(t('Я давно не видел{|а}, как ты пьёшь воду. Один стаканчик — и мне уже легче.'))

  const done = s.tasks.filter((t) => t.done && t.doneDay && days.includes(t.doneDay)).length
  if (done >= 5) lines.push(t('Ты закрыл{|а} {0} {1}! Я горжусь тобой. Не забывай отдыхать.', done, plural(done, t('задачу'), t('задачи'), t('задач'))))
  else if (done > 0) lines.push(t('Ты закрыл{|а} {0} {1}. Маленькие шаги — тоже шаги.', done, plural(done, t('задачу'), t('задачи'), t('задач'))))

  const sleeps = logs.map((l) => l.sleepH).filter((h): h is number => h !== undefined)
  if (sleeps.length) {
    const avg = sleeps.reduce((a, b) => a + b, 0) / sleeps.length
    if (avg < 6.5) lines.push(t('Мне кажется, ты маловато спишь. Может, сегодня ляжем пораньше вместе?'))
    else lines.push(t('Ты хорошо высыпаешься — по тебе видно!'))
  }

  const { budgetDay } = s.settings
  if (budgetDay) {
    const okDays = days.filter((d) => spentOn(s, d) <= budgetDay).length
    if (okDays === days.length) lines.push(t('Ты держал{ся|ась} в бюджете все эти дни. Копилка тихонько радуется.'))
    else lines.push(t('С деньгами было непросто, но это нормально. Завтра новый день.'))
  }
  const wish = s.wishes.find((w) => !w.doneDay && w.saved > 0)
  if (wish) {
    const pct = Math.round((wish.saved / wish.target) * 100)
    lines.push(t('На «{0}» уже {1}%. Я верю, что получится!', wish.name, pct))
  }

  const good = s.habits.filter((h) => h.kind === 'good' && days.some((d) => h.marks.includes(d)))
  if (good.length) lines.push(t('Привычка «{0}» у тебя получается. Это здорово.', good[0].name))

  const st = streak(s, today)
  if (st >= 3) lines.push(t('Мы вместе уже {0} {1} подряд.', st, plural(st, t('день'), t('дня'), t('дней'))))

  lines.push(pick([t('Береги себя.'), t('Обнимаю.'), t('Я рядом.'), t('До встречи вечером.')], seed >> 3))
  lines.push(t('— тво{й|я} мини-{0}', name))
  return gx(lines.join('\n\n'), s.look?.gender)
}
