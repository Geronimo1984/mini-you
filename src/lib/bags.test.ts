import { describe, expect, it } from 'vitest'
import { makeLevel, playTime } from './bags'

describe('пакеты на кассе', () => {
  it('каждый из 200 уровней проходится, если выпускать пакеты в задуманном порядке, и времени хватает', () => {
    for (let n = 1; n <= 200; n++) {
      const lv = makeLevel(n)
      expect(lv.queue.length).toBe(lv.bags.reduce((a, b) => a + b.cap, 0))
      const sec = playTime(lv)
      expect(sec, `уровень ${n}: тупик`).toBeLessThan(200)
      expect(lv.time, `уровень ${n}: времени мало`).toBeGreaterThan(sec * 1.45)
    }
  })
  it('уровень с одним номером всегда одинаковый, и пакетов достаточно', () => {
    expect(makeLevel(5)).toEqual(makeLevel(5))
    for (let n = 1; n <= 60; n++) expect(makeLevel(n).bags.length).toBeGreaterThanOrEqual(n < 3 ? 5 : 8)
  })
})
