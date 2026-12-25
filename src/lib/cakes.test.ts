import { describe, expect, it } from 'vitest'
import { canPut, emptyCake, makeOrder, nextStep, put, same } from './cakes'

describe('торт по заказу', () => {
  it('любой заказ собирается по шагам и совпадает', () => {
    for (let i = 0; i < 3000; i++) {
      const want = makeOrder(i % 30)
      const k = emptyCake()
      for (let n = 0; n < 12; n++) {
        const s = nextStep(k, want)
        if (!s) break
        expect(put(k, s[0], s[1])).toBe(true)
      }
      expect(same(k, want)).toBe(true)
    }
  })
  it('без формы нет теста, без теста — крема, глазури и украшения; второй раз то же не кладётся', () => {
    const k = emptyCake()
    expect([1, 2, 3, 4].some((s) => canPut(k, s))).toBe(false)
    put(k, 0, 1)
    expect([0, 2, 3, 4].some((s) => canPut(k, s))).toBe(false)
    put(k, 1, 0)
    put(k, 3, 2)
    expect(canPut(k, 1) || canPut(k, 2) || canPut(k, 3)).toBe(false)
    expect(put(k, 4, 0)).toBe(true)
    expect(canPut(k, 4)).toBe(false)
  })
})
