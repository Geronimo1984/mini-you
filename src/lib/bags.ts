// «Пакеты на кассе» (механика Color Bus Jam): уровни без рисования — раскладка пакетов, очередь продуктов, условия.
// Уровень с одним номером всегда одинаковый и всегда проходим: пакеты ставятся с конца (последний уезжающий — первым),
// а очередь продуктов собирается по этому же порядку. Продукты едут по кругу (BELT штук), остальные ждут места на ленте.

export type Dir = 'up' | 'down' | 'left' | 'right'
export const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
/** x, y — левая верхняя клетка; w, h — размер в клетках; kind — какой продукт; cap — сколько влезает; paper — без цвета, с картинкой. */
export type Bag = { id: number; x: number; y: number; w: number; h: number; dir: Dir; kind: number; cap: number; paper: boolean }
export type Level = { n: number; cols: number; rows: number; slots: number; time: number; tint: boolean; bags: Bag[]; queue: { kind: number; hidden: boolean }[]; order: number[] }

export const KINDS = 7
export const FLOCK = 3 // продукты мелкие и держатся стайками по столько штук
export const BELT = 14 * FLOCK // сколько продуктов разом едет по ленте
export const LAP = 7 // секунд на круг
export const DROP = 0.14 / FLOCK // через сколько секунд падает следующий

export function bagsRnd(seed: number) {
  let s = (seed * 48271) % 2147483647 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/** Свободен ли путь пакета до края стола. */
export function clearWay(b: Bag, others: Bag[], cols: number, rows: number): boolean {
  const [dx, dy] = STEP[b.dir]
  for (let x = b.x + dx, y = b.y + dy; x + b.w > 0 && y + b.h > 0 && x < cols && y < rows; x += dx, y += dy)
    if (others.some((o) => o.id !== b.id && x < o.x + o.w && x + b.w > o.x && y < o.y + o.h && y + b.h > o.y)) return false
  return true
}

export function makeLevel(n: number): Level {
  const rnd = bagsRnd(n * 7919 + 13)
  const int = (k: number) => Math.floor(rnd() * k)
  const kinds = Math.min(KINDS, 3 + Math.floor((n - 1) / 2))
  const cols = Math.min(6, 4 + Math.floor(n / 3))
  const rows = Math.min(6, 3 + Math.floor((n + 1) / 2))
  const fill = Math.min(0.9, 0.6 + n * 0.025)
  const paperFrom = 8 // отсюда — сложнее: у продуктов нет цветной подставки, часть пакетов бумажные, с картинкой
  const shift = int(KINDS)
  const bags: Bag[] = []
  let cells = 0
  for (let tries = 0; tries < 900 && cells < cols * rows * fill; tries++) {
    const dir = (['up', 'up', 'left', 'right', 'down'] as Dir[])[int(n < 3 ? 4 : 5)]
    const big = rnd() < 0.35
    const flat = dir === 'left' || dir === 'right'
    const w = big && flat ? 2 : 1
    const h = big && !flat ? 2 : 1
    const b: Bag = { id: bags.length, x: int(cols - w + 1), y: int(rows - h + 1), w, h, dir, kind: 0, cap: (big ? 6 : 4) * FLOCK, paper: false }
    if (bags.some((o) => b.x < o.x + o.w && b.x + w > o.x && b.y < o.y + o.h && b.y + h > o.y)) continue
    if (!clearWay(b, bags, cols, rows)) continue
    // загородить уже стоящий можно: тот уезжает позже, когда этот уже ушёл — из этого и складывается затор
    b.kind = (shift + (bags.length < kinds ? bags.length : int(kinds))) % KINDS
    b.paper = n >= paperFrom && rnd() < 0.5
    bags.push(b)
    cells += w * h
  }
  const order = bags.map((b) => b.id).reverse()
  // очередь: одновременно «открыто» несколько пакетов из порядка, продукты идут вперемешку, небольшими стайками
  const open = Math.min(3, 1 + Math.floor((n + 1) / 3))
  const next = order.map((id) => ({ kind: bags[id].kind, left: bags[id].cap }))
  const live: typeof next = []
  const queue: Level['queue'] = []
  while (next.length || live.length) {
    while (live.length < open && next.length) live.push(next.shift()!)
    const pick = live[int(live.length)]
    for (let run = 1 + int(3); run > 0 && pick.left > 0; run--, pick.left -= FLOCK) {
      const hidden = n >= 12 && rnd() < 0.22
      for (let i = 0; i < FLOCK; i++) queue.push({ kind: pick.kind, hidden })
    }
    if (!pick.left) live.splice(live.indexOf(pick), 1)
  }
  const lv = { n, cols, rows, slots: 4, tint: n < paperFrom, bags, queue, order }
  // время — от прохождения именно этого уровня: сначала запас двойной, к 20-му — полуторный
  return { ...lv, time: Math.round(playTime(lv) * Math.max(1.5, 2.05 - n * 0.028)) }
}

/** Где на ленте спрыгивают к пакету: чуть правее него, чтобы бежать к нему через проход, на виду. */
export const gate = (bagX: number, half: number) => Math.min(bagX + 0.72, half - 0.25)

/** Партия как в игре (BagJam): лента по кругу, прыжок мимо своего пакета; игрок нажимает раз в 1,3 с. Возвращает секунды; Infinity — тупик. */
export function playTime(lv: Omit<Level, 'time'>): number {
  const HALF = 3 // половина прямого участка ленты, м (в телефонном кадре)
  const len = 4 * HALF + 2 * Math.PI * 0.55
  const belt: (number | null)[] = [...Array(BELT)].map((_, i) => lv.queue[i]?.kind ?? null)
  const queue = lv.queue.slice(BELT).map((q) => q.kind)
  let grid = [...lv.bags]
  const order = [...lv.order]
  const slots: ({ kind: number; left: number; at: number; gone: number } | null)[] = Array(lv.slots).fill(null)
  const dt = 1 / 30
  let tap = 1.5
  let drop = 0
  for (let t = 0; t < 900; t += dt) {
    slots.forEach((b, i) => b && b.gone && t > b.gone && (slots[i] = null))
    const free = slots.indexOf(null)
    if (t > tap && order.length && free >= 0) {
      const b = grid.find((q) => q.id === order[0])!
      order.shift()
      if (!clearWay(b, grid, lv.cols, lv.rows)) return Infinity
      grid = grid.filter((q) => q !== b)
      slots[free] = { kind: b.kind, left: b.cap, at: t + 1.2, gone: 0 }
      tap = t + 1.3
    }
    for (let j = 0; j < BELT; j++) {
      const d = ((((j * len) / BELT - (t * len) / LAP) % len) + len) % len
      if (belt[j] === null) {
        if (d > 2 * HALF + 0.55 * Math.PI && d < len - 0.55 * Math.PI && t > drop && queue.length) (belt[j] = queue.shift()!), (drop = t + DROP)
        continue
      }
      const b = d < 2 * HALF && slots.find((q, i) => q && q.left && q.at < t && q.kind === belt[j] && Math.abs(gate((i - (lv.slots - 1) / 2) * 1.75, HALF) - (d - HALF)) < 0.3)
      if (!b) continue
      belt[j] = null
      if (--b.left === 0) b.gone = t + 1.1
    }
    if (!queue.length && belt.every((q) => q === null)) return t
    const stuck = belt.every((q) => q !== null) && slots.every((q) => q && q.at < t && !q.gone) && !slots.some((q) => belt.includes(q!.kind))
    if (stuck) return Infinity
  }
  return Infinity
}
