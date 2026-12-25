import { describe, expect, it } from 'vitest'
import { judge, type PhotoQ } from './judge'

const ok: PhotoQ = { yaw: -4, pitch: 6, light: 0.45, bridge: 1.2, sides: 0.7, face: 600, people: 1, sharp: 0.4, cast: 0.1, edge: 0.1, blink: 0.1, jaw: 0 }

describe('оценка фото', () => {
  it('хорошее фото — без замечаний', () => expect(judge(ok)).toEqual({ grade: 'good', notes: [] }))
  it('один недостаток — можно, но хуже', () => {
    expect(judge({ ...ok, bridge: 0.3, edge: 0.7 })).toEqual({ grade: 'fair', notes: ['glasses'] }) // край оправы — не тень
    expect(judge({ ...ok, cast: 1 }).notes).toEqual(['shadow'])
    expect(judge({ ...ok, sharp: 0.1 }).grade).toBe('fair')
    expect(judge({ ...ok, people: 2 }).grade).toBe('fair')
  })
  it('сильный недостаток или три сразу — не подойдёт', () => {
    expect(judge({ ...ok, sharp: 0.05 }).grade).toBe('bad')
    expect(judge({ ...ok, yaw: 45 }).grade).toBe('bad')
    expect(judge({ ...ok, yaw: 25, light: 0.15, cast: 1 })).toEqual({ grade: 'bad', notes: ['dark', 'turn', 'shadow'] })
    expect(judge({ ...ok, people: 3, yaw: 25, light: 0.15 }).grade).toBe('fair')
  })
})
