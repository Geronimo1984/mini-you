import { describe, expect, it } from 'vitest'
import { addDays, dayKey } from './date'
import { letterDue, writeLetter } from './letters'
import { guessMacro } from './nutrition'
import { computeStats, FLOOR, stageFor, streak } from './pet'
import { habitRun } from './stickers'
import { applyUpdate, dayOf, defaultState, missedDays, uid } from './store'

const NOW = new Date(2026, 9, 28, 14, 0)
const TODAY = dayKey(NOW)

describe('настроение', () => {
  it('никогда не опускается ниже пола', () => {
    const s = defaultState()
    s.settings.budgetDay = 100
    s.settings.pills = ['витамин D']
    s.money.push({ id: '1', kind: 'out', amount: 5000, note: '', day: TODAY, ts: 0 })
    s.tasks.push({ id: 't', title: 'x', day: TODAY, done: false })
    s.habits.push({ id: 'h', name: 'сигареты', kind: 'bad', since: TODAY, marks: [TODAY] })
    dayOf(s, TODAY).sleepH = 3
    dayOf(s, TODAY).mood = 1
    const st = computeStats(s, NOW)
    for (const v of [st.food, st.water, st.sleep, st.total, st.budget!, st.pills!, st.tasks!, st.habits!]) {
      expect(v).toBeGreaterThanOrEqual(FLOOR)
    }
    expect(st.need).toBe('hungry')
  })

  it('хороший день даёт «счастлив»', () => {
    const s = defaultState()
    const d = dayOf(s, TODAY)
    d.water = 8
    d.sleepH = 8
    d.mood = 5
    d.meals.push({ id: 'm', name: 'гречка', ts: NOW.getTime() - 3600000, kcal: 300, p: 1, f: 1, c: 1 })
    s.tasks.push({ id: 't', title: 'x', day: TODAY, done: true, doneDay: TODAY })
    expect(computeStats(s, NOW).mood).toBe('happy')
  })

  it('перерасход бюджета вызывает тревогу, а не наказание', () => {
    const s = defaultState()
    s.settings.budgetDay = 1000
    dayOf(s, TODAY).water = 8
    dayOf(s, TODAY).meals.push({ id: 'm', name: 'x', ts: NOW.getTime(), kcal: 1, p: 1, f: 1, c: 1 })
    s.money.push({ id: '1', kind: 'out', amount: 2000, note: '', day: TODAY, ts: 0 })
    const st = computeStats(s, NOW)
    expect(st.need).toBe('anxious')
    expect(st.budget).toBeGreaterThanOrEqual(30)
  })

  it('после перерыва питомец скучает', () => {
    const s = defaultState()
    s.activeDays = [addDays(TODAY, -4)]
    expect(computeStats(s, NOW).mood).toBe('missing')
    expect(missedDays(s, NOW)).toBe(3)
  })
})

describe('эволюция и стрик', () => {
  it('стадии зависят от дней вместе', () => {
    expect(stageFor(0)).toBe('baby')
    expect(stageFor(7)).toBe('teen')
    expect(stageFor(30)).toBe('adult')
  })

  it('стрик считает дни подряд и не рвётся до конца сегодняшнего дня', () => {
    const s = defaultState()
    s.activeDays = [addDays(TODAY, -5), addDays(TODAY, -2), addDays(TODAY, -1)]
    expect(streak(s, TODAY)).toBe(2)
  })

  it('дни с действиями отмечаются один раз', () => {
    let s = defaultState()
    s = applyUpdate(s, (d) => (dayOf(d, TODAY).water += 1), NOW).next
    s = applyUpdate(s, (d) => (dayOf(d, TODAY).water += 1), NOW).next
    expect(s.activeDays).toEqual([TODAY])
  })
})

describe('стикеры и письма', () => {
  it('выдаёт стикер за норму воды один раз', () => {
    let s = defaultState()
    s.settings.waterGoal = 1
    const r1 = applyUpdate(s, (d) => (dayOf(d, TODAY).water = 1), NOW)
    expect(r1.earned.map((x) => x.id)).toContain('water')
    s = r1.next
    const r2 = applyUpdate(s, (d) => (dayOf(d, TODAY).water = 2), NOW)
    expect(r2.earned.map((x) => x.id)).not.toContain('water')
  })

  it('письмо не чаще раза в 2 дня', () => {
    const s = defaultState()
    s.look = { name: 'Ника', hair: 0, hairColor: 0, skin: 0, shirt: 0 }
    s.activeDays = [addDays(TODAY, -1), TODAY]
    expect(letterDue(s, TODAY)).toBe(true)
    s.letters.push({ id: uid(), day: addDays(TODAY, -1), text: '', read: false })
    expect(letterDue(s, TODAY)).toBe(false)
    expect(writeLetter(s, TODAY)).toContain('Ника')
  })

  it('серия без вредной привычки считается от последнего срыва', () => {
    const h = { kind: 'bad' as const, since: addDays(TODAY, -20), marks: [addDays(TODAY, -3)] }
    expect(habitRun(h, TODAY)).toBe(3)
  })
})

describe('БЖУ', () => {
  it('находит более точное совпадение', () => {
    expect(guessMacro('Сырники с вареньем').kcal).toBe(420)
    expect(guessMacro('что-то странное').known).toBe(false)
  })
})

describe('род', () => {
  it('подставляет окончания по полу', async () => {
    const { gx } = await import('./gender')
    expect(gx('Ты вернул{ся|ась}! Я скучал{|а}.', 'f')).toBe('Ты вернулась! Я скучала.')
    expect(gx('Ты вернул{ся|ась}! Я скучал{|а}.', undefined)).toBe('Ты вернулся! Я скучал.')
  })

  it('письмо без незаменённых скобок', () => {
    const s = defaultState()
    s.look = { name: 'Ника', gender: 'f', hair: 0, hairColor: 0, skin: 0, shirt: 0 }
    s.settings.budgetDay = 1000
    const text = writeLetter(s, TODAY)
    expect(text).not.toMatch(/[{}|]/)
    expect(text).toContain('твоя мини-Ника')
  })
})
