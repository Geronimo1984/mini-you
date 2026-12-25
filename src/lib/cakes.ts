// «Торт по заказу»: правила без рисования — что можно положить на торт, какой заказ придёт, что делать дальше.

export type Layer = { b: number; c: number } // тесто и крем по краю (−1 — без крема)
export type CakeSpec = { shape: number; layers: Layer[]; icing: number; top: number }
/** Станции по порядку ленты: форма, тесто, крем, глазурь, украшение; на каждой — три варианта. */
export const STATIONS = 5
export const MAX_LAYERS = 3
export const emptyCake = (): CakeSpec => ({ shape: -1, layers: [], icing: -1, top: -1 })

export function canPut(k: CakeSpec, st: number): boolean {
  const last = k.layers[k.layers.length - 1]
  if (st === 0) return k.shape < 0
  if (st === 1) return k.shape >= 0 && k.icing < 0 && k.top < 0 && k.layers.length < MAX_LAYERS
  if (!last) return false
  if (st === 2) return last.c < 0 && k.icing < 0 && k.top < 0
  if (st === 3) return k.icing < 0 && k.top < 0
  return k.top < 0
}

export function put(k: CakeSpec, st: number, v: number): boolean {
  if (!canPut(k, st)) return false
  if (st === 0) k.shape = v
  else if (st === 1) k.layers.push({ b: v, c: -1 })
  else if (st === 2) k.layers[k.layers.length - 1].c = v
  else if (st === 3) k.icing = v
  else k.top = v
  return true
}

export const same = (a: CakeSpec, b: CakeSpec) => JSON.stringify(a) === JSON.stringify(b)

/** Следующий шаг к заказу [станция, вариант]; null — торт готов или уже испорчен. */
export function nextStep(k: CakeSpec, want: CakeSpec): [number, number] | null {
  if (k.shape < 0) return [0, want.shape]
  const n = k.layers.length
  if (n && k.layers[n - 1].c < 0 && want.layers[n - 1]?.c >= 0) return [2, want.layers[n - 1].c]
  if (n < want.layers.length) return [1, want.layers[n].b]
  if (k.icing < 0 && want.icing >= 0) return [3, want.icing]
  if (k.top < 0 && want.top >= 0) return [4, want.top]
  return null
}

/** Заказ: done — сколько тортов уже сдано (дальше — выше и сложнее). */
export function makeOrder(done: number, rnd: () => number = Math.random): CakeSpec {
  const pick = () => Math.floor(rnd() * 3)
  const high = done < 3 ? 1 : done < 9 ? (rnd() < 0.55 ? 2 : 1) : 1 + Math.floor(rnd() * 3)
  const layers = Array.from({ length: high }, (_, i) => ({ b: pick(), c: i < high - 1 || (done > 0 && rnd() < 0.45) ? pick() : -1 }))
  return { shape: pick(), layers, icing: done > 4 && rnd() < 0.15 ? -1 : pick(), top: pick() }
}

/** Сколько секунд ждут этот торт. */
export const patience = (want: CakeSpec, done: number) => Math.round(Math.max(22, 38 - done * 0.7) + (want.layers.length - 1) * 9)
/** Сколько тортов разом на ленте. */
export const onBelt = (done: number) => (done < 4 ? 1 : 2)
