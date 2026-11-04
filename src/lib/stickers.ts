import { addDays, daysBetween, type DayKey } from './date'
import { budgetScore, dayLog, daysTogether, streak } from './pet'
import type { State } from './types'
import { t } from './i18n'

export interface StickerDef {
  id: string
  title: string
  desc: string
  icon: string // имя пиксельной иконки
  check: (s: State, today: DayKey) => boolean
}

const lastDays = (today: DayKey, n: number) => Array.from({ length: n }, (_, i) => addDays(today, -i))

function runOf(marks: DayKey[], today: DayKey): number {
  const set = new Set(marks)
  let k = set.has(today) ? today : addDays(today, -1)
  let n = 0
  while (set.has(k)) {
    n++
    k = addDays(k, -1)
  }
  return n
}

export function cleanRun(since: DayKey, lapses: DayKey[], today: DayKey): number {
  const last = [...lapses].sort().pop()
  const from = last && last >= since ? addDays(last, 1) : since
  return Math.max(0, daysBetween(from, today) + 1)
}

export function habitRun(h: { kind: 'good' | 'bad'; since: DayKey; marks: DayKey[] }, today: DayKey): number {
  return h.kind === 'good' ? runOf(h.marks, today) : cleanRun(h.since, h.marks, today)
}

const totalTasks = (s: State) => s.tasks.filter((t) => t.done).length

export const STICKERS: StickerDef[] = [
  { id: 'hello', title: t('Привет!'), desc: t('Создал{|а} мини-себя'), icon: 'star', check: (s) => !!s.look },
  { id: 'water', title: t('Водохлёб'), desc: t('Выпил{|а} норму воды за день'), icon: 'drop', check: (s, t) => dayLog(s, t).water >= s.settings.waterGoal },
  {
    id: 'water3',
    title: t('Река'),
    desc: t('Норма воды 3 дня подряд'),
    icon: 'wave',
    check: (s, t) => lastDays(t, 3).every((d) => dayLog(s, d).water >= s.settings.waterGoal),
  },
  { id: 'meal', title: t('Приятного!'), desc: t('Покормил{|а} из холодильника'), icon: 'food', check: (s) => Object.values(s.days).some((d) => d.meals.length > 0) },
  { id: 'fridge', title: t('Полный холодильник'), desc: t('5 продуктов в холодильнике'), icon: 'fridge', check: (s) => s.shop.filter((i) => i.status === 'fridge').length >= 5 },
  { id: 'task1', title: t('Первый шаг'), desc: t('Закрыл{|а} первую задачу'), icon: 'check', check: (s) => totalTasks(s) >= 1 },
  { id: 'task10', title: t('Делатель'), desc: t('Закрыл{|а} 10 задач'), icon: 'trophy', check: (s) => totalTasks(s) >= 10 },
  {
    id: 'clean',
    title: t('Чистый лист'),
    desc: t('Закрыл{|а} все задачи дня (от 3)'),
    icon: 'paper',
    check: (s, t) => {
      const day = s.tasks.filter((x) => x.day === t)
      return day.length >= 3 && day.every((x) => x.done)
    },
  },
  {
    id: 'pills3',
    title: t('Аптечка'),
    desc: t('Таблетки 3 дня подряд'),
    icon: 'pill',
    check: (s, t) => s.settings.pills.length > 0 && lastDays(t, 3).every((d) => s.settings.pills.every((p) => dayLog(s, d).pills.includes(p))),
  },
  { id: 'sleep', title: t('Соня'), desc: t('Проспал{|а} 7–9 часов'), icon: 'moon', check: (s) => Object.values(s.days).some((d) => d.sleepH !== undefined && d.sleepH >= 7 && d.sleepH <= 9.5) },
  { id: 'mood5', title: t('Дневник'), desc: t('Отметил{|а} настроение 5 раз'), icon: 'heart', check: (s) => Object.values(s.days).filter((d) => d.mood).length >= 5 },
  { id: 'budget', title: t('Копейка'), desc: t('День в рамках бюджета'), icon: 'coin', check: (s, t) => (budgetScore(s, t) ?? 0) >= 90 && s.money.some((x) => x.day === t) },
  { id: 'saver', title: t('Копилка'), desc: t('Отложил{|а} на желание'), icon: 'piggy', check: (s) => s.money.some((x) => x.kind === 'save') },
  { id: 'wish', title: t('Мечта сбылась'), desc: t('Накопил{|а} на желание'), icon: 'gift', check: (s) => s.wishes.some((w) => w.doneDay) },
  { id: 'habit7', title: t('Неделя силы'), desc: t('Полезная привычка 7 дней подряд'), icon: 'flame', check: (s, t) => s.habits.some((h) => h.kind === 'good' && habitRun(h, t) >= 7) },
  { id: 'bad7', title: t('Свобода'), desc: t('7 дней без вредной привычки'), icon: 'shield', check: (s, t) => s.habits.some((h) => h.kind === 'bad' && habitRun(h, t) >= 7) },
  { id: 'streak7', title: t('Неделя вместе'), desc: t('7 дней подряд'), icon: 'cal', check: (s, t) => streak(s, t) >= 7 },
  { id: 'streak30', title: t('Месяц вместе'), desc: t('30 дней подряд'), icon: 'crown', check: (s, t) => streak(s, t) >= 30 },
  { id: 'teen', title: t('Подрос!'), desc: t('Мини-ты стал{|а} подростком'), icon: 'up', check: (s) => daysTogether(s) >= 7 },
  { id: 'adult', title: t('Взросл{ый|ая}'), desc: t('Мини-ты вырос{|ла}'), icon: 'crown', check: (s) => daysTogether(s) >= 30 },
  { id: 'back', title: t('С возвращением'), desc: t('Вернул{ся|ась} после перерыва'), icon: 'door', check: (s) => !!s.welcomeBack },
  { id: 'letter', title: t('Почтальон'), desc: t('Прочитал{|а} письмо'), icon: 'mail', check: (s) => s.letters.some((l) => l.read) },
]

/** Новые стикеры, которые только что заработаны. */
export function newStickers(s: State, today: DayKey): StickerDef[] {
  return STICKERS.filter((d) => !s.stickers[d.id] && d.check(s, today))
}
