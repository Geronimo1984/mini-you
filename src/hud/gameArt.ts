// Места действия мини-игр: у каждой игры своё — крыша ночного города (ритм), клуб (коврик), ночное поле (барашек),
// магазинчик (ловец), кафе (торт), ковёр в комнате (память). Неподвижное рисуется один раз в картинку под размер
// игры (paint), поверх каждый кадр — только живое: огни, люди, искры. Тени-размытия — только в готовых картинках.

export type C2 = CanvasRenderingContext2D
type Paint = (c: C2, w: number, h: number) => void

const TAU = Math.PI * 2
const store = new Map<string, HTMLCanvasElement>()

/** Картинка w×h, нарисованная один раз (с учётом плотности экрана). На имя хранится одна — под последний размер. */
export function paint(name: string, w: number, h: number, draw: Paint) {
  const size = `${Math.round(w)}x${Math.round(h)}`
  const had = store.get(name)
  if (had?.dataset.size === size) return had
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const cv = document.createElement('canvas')
  cv.width = Math.max(1, Math.round(w * dpr))
  cv.height = Math.max(1, Math.round(h * dpr))
  const c = cv.getContext('2d')!
  c.scale(dpr, dpr)
  draw(c, w, h)
  cv.dataset.size = size
  store.set(name, cv)
  return cv
}

/** Повторяемая «случайность»: место выглядит одинаково при каждом входе. */
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const fillGrad = (c: C2, x: number, y: number, w: number, h: number, stops: [number, string][]) => {
  const g = c.createLinearGradient(0, y, 0, y + h)
  for (const [k, col] of stops) g.addColorStop(k, col)
  c.fillStyle = g
  c.fillRect(x, y, w, h)
}
const round = (c: C2, x: number, y: number, w: number, h: number, r: number, col?: string) => {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  if (col) (c.fillStyle = col), c.fill()
}
const disc = (c: C2, x: number, y: number, r: number, col: string, ry = r) => {
  c.fillStyle = col
  c.beginPath()
  c.ellipse(x, y, r, ry, 0, 0, TAU)
  c.fill()
}
const line = (c: C2, pts: [number, number][], col: string, width: number) => {
  c.strokeStyle = col
  c.lineWidth = width
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
}

/** Мягкое пятно света: заранее нарисованный кружок, складывается с тем, что под ним. */
export function glow(c: C2, x: number, y: number, r: number, col: string, a = 1) {
  const pic = paint('glow' + col, 64, 64, (g) => {
    const k = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    k.addColorStop(0, col)
    k.addColorStop(0.35, col + '66')
    k.addColorStop(1, col + '00')
    g.fillStyle = k
    g.fillRect(0, 0, 64, 64)
  })
  const was = c.globalAlpha
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = was * Math.max(0, Math.min(1, a))
  c.drawImage(pic, x - r, y - r, r * 2, r * 2)
  c.globalAlpha = was
  c.globalCompositeOperation = 'source-over'
}

/** Неоновая надпись (только внутри paint: свечение — размытием). */
function neon(c: C2, s: string, x: number, y: number, size: number, col: string) {
  c.save()
  c.font = `700 ${size}px Comfortaa, sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.shadowColor = col
  c.shadowBlur = size * 0.7
  c.strokeStyle = col
  c.lineWidth = size * 0.12
  c.lineJoin = 'round'
  c.strokeText(s, x, y)
  c.shadowBlur = size * 0.25
  c.fillStyle = '#fff6ff'
  c.fillText(s, x, y)
  c.restore()
}

/** Искры, конфетти, звёздочки: burst — вспышка, draw — шаг и рисование. */
export class Sparks {
  list: { x: number; y: number; vx: number; vy: number; a: number; r: number; col: string; paper: boolean }[] = []
  burst(x: number, y: number, cols: string[], n = 12, v = 170, paper = false) {
    if (this.list.length > 160) return
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU
      const k = v * (0.35 + Math.random() * 0.65)
      this.list.push({ x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k - v * 0.3, a: 0.6 + Math.random() * 0.5, r: 2 + Math.random() * 3, col: cols[i % cols.length], paper })
    }
  }
  draw(c: C2, dt: number) {
    for (const p of this.list) {
      p.a -= dt * (p.paper ? 0.55 : 1.3)
      p.vy += (p.paper ? 160 : 260) * dt
      if (p.paper) p.vx *= 1 - dt * 2
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.a <= 0) continue
      c.globalAlpha = Math.min(1, p.a * 2)
      if (p.paper) {
        c.fillStyle = p.col
        c.fillRect(p.x, p.y, p.r * 2, p.r * 2 * Math.abs(Math.sin(p.a * 9 + p.r)))
      } else {
        glow(c, p.x, p.y, p.r * 3.2, p.col, 0.8)
        disc(c, p.x, p.y, p.r * 0.45, '#ffffff')
      }
    }
    c.globalAlpha = 1
    this.list = this.list.filter((p) => p.a > 0)
  }
}

const PARTY = ['#ff7ac8', '#ffd86a', '#7ad8ff', '#a8f0a0', '#c9a0ff']

/* ---------- ритм: концерт на крыше ночного города ---------- */

function towers(c: C2, w: number, base: number, seed: number, hMin: number, hMax: number, body: string, lit: string[], share: number) {
  const rnd = seeded(seed)
  for (let x = -20; x < w; ) {
    const bw = 34 + rnd() * 46
    const bh = hMin + rnd() * (hMax - hMin)
    const top = base - bh
    c.fillStyle = body
    c.fillRect(x, top, bw - 3, bh)
    c.fillStyle = 'rgba(255,190,255,0.14)' // край, на который светит луна
    c.fillRect(x + bw - 5, top, 2, bh)
    const kind = rnd()
    c.fillStyle = body
    if (kind < 0.25) {
      // бак с водой на ножках
      c.fillRect(x + bw * 0.3, top - 22, bw * 0.4, 14)
      c.fillRect(x + bw * 0.34, top - 8, 2, 8)
      c.fillRect(x + bw * 0.62, top - 8, 2, 8)
      c.beginPath()
      c.moveTo(x + bw * 0.26, top - 22)
      c.lineTo(x + bw * 0.5, top - 32)
      c.lineTo(x + bw * 0.74, top - 22)
      c.fill()
    } else if (kind < 0.55) {
      c.fillRect(x + bw * 0.5, top - 26, 2, 26) // антенна
      c.fillRect(x + bw * 0.5 - 6, top - 18, 14, 2)
    } else if (kind < 0.7) c.fillRect(x + bw * 0.2, top - 9, bw * 0.45, 9)
    for (let yy = top + 8; yy < base - 6; yy += 11)
      for (let xx = x + 6; xx < x + bw - 11; xx += 9)
        if (rnd() < share) {
          c.globalAlpha = 0.35 + rnd() * 0.6
          c.fillStyle = lit[Math.floor(rnd() * lit.length)]
          c.fillRect(xx, yy, 5, 6)
        }
    c.globalAlpha = 1
    x += bw
  }
}

const roofBack: Paint = (c, w, h) => {
  fillGrad(c, 0, 0, w, h, [[0, '#120b34'], [0.42, '#3b1f6e'], [0.68, '#9c4a93'], [0.82, '#e28a9c'], [1, '#2a1648']])
  const rnd = seeded(77)
  for (let i = 0; i < 90; i++) {
    c.globalAlpha = 0.3 + rnd() * 0.7
    disc(c, rnd() * w, rnd() * h * 0.45, 0.5 + rnd(), '#fff')
  }
  c.globalAlpha = 1
  // луна с кольцом света и облака-полоски
  const mx = w * 0.8
  const my = h * 0.17
  const halo = c.createRadialGradient(mx, my, 10, mx, my, 150)
  halo.addColorStop(0, 'rgba(255,225,240,0.5)')
  halo.addColorStop(1, 'rgba(255,200,240,0)')
  c.fillStyle = halo
  c.fillRect(0, 0, w, h * 0.6)
  disc(c, mx, my, 38, '#fff0dc')
  for (const [dx, dy, r] of [[-12, -8, 8], [10, 6, 10], [-6, 16, 5], [16, -14, 5]]) disc(c, mx + dx, my + dy, r, 'rgba(214,180,190,0.5)')
  for (let i = 0; i < 9; i++) {
    c.globalAlpha = 0.13
    disc(c, rnd() * w, h * (0.2 + rnd() * 0.35), 60 + rnd() * 90, '#ffc0e0', 5 + rnd() * 6)
  }
  c.globalAlpha = 1
  towers(c, w, h * 0.8, 11, h * 0.16, h * 0.36, '#5a2f7a', ['#ffd9a0', '#ffb0d0'], 0.25)
  towers(c, w, h * 0.84, 29, h * 0.12, h * 0.3, '#34205c', ['#ffe08a', '#9ad8ff', '#ff9ac8'], 0.42)
  c.save()
  c.translate(w * 0.12, h * 0.54)
  round(c, -13, -44, 26, 96, 5, '#1a1030')
  ;['R', 'A', 'D', 'I', 'O'].forEach((s, i) => neon(c, s, 0, -31 + i * 17, 13, '#ff5ab4'))
  c.restore()
  round(c, w * 0.8, h * 0.56, 62, 30, 6, '#1a1030')
  neon(c, '24 / 7', w * 0.8 + 31, h * 0.56 + 16, 15, '#3fe0ff')
  // крыша: кирпичный бортик, настил
  fillGrad(c, 0, h * 0.82, w, h * 0.18, [[0, '#4a2a58'], [1, '#1c1030']])
  for (let y = h * 0.82, r = 0; y < h; y += 11, r++)
    for (let x = r % 2 ? -14 : 0; x < w; x += 28) {
      c.fillStyle = rnd() > 0.5 ? 'rgba(255,170,190,0.09)' : 'rgba(20,8,40,0.2)'
      c.fillRect(x + 1, y + 1, 26, 9)
    }
  c.fillStyle = '#7c4c80'
  c.fillRect(0, h * 0.82 - 6, w, 7)
}

const speaker: Paint = (c, w, h) => {
  round(c, 0, 0, w, h, 6, '#171226')
  c.strokeStyle = '#4a3f6a'
  c.lineWidth = 2
  round(c, 1.5, 1.5, w - 3, h - 3, 5)
  c.stroke()
  for (const [x, y] of [[7, 7], [w - 7, 7], [7, h - 7], [w - 7, h - 7]]) disc(c, x, y, 2, '#8a80a8')
}

const cone = (c: C2, x: number, y: number, r: number, k: number) => {
  disc(c, x, y, r, '#0a0814')
  disc(c, x, y, r * 0.88, '#3a3252')
  disc(c, x, y, r * (0.68 + k * 0.08), '#1f1a30')
  disc(c, x, y, r * (0.3 + k * 0.08), '#7f74a4')
  disc(c, x - r * 0.08, y - r * 0.1, r * 0.13, '#cfc6ee')
}

/** Крыша: bounce 0…1 — удар бита, combo — серия (толпа и салюты), t — время. */
export function roofShow(c: C2, w: number, h: number, t: number, bounce: number, combo: number, sparks: Sparks) {
  c.drawImage(paint('roof', w, h, roofBack), 0, 0, w, h)
  // прожекторы с крыши
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 4; i++) {
    const x = (w * (i + 0.5)) / 4
    const a = Math.sin(t * 0.7 + i * 1.7) * 0.5
    c.fillStyle = PARTY[i] + '1c'
    c.beginPath()
    c.moveTo(x, h * 0.82)
    c.lineTo(x + Math.sin(a - 0.09) * h, h * 0.82 - Math.cos(a) * h)
    c.lineTo(x + Math.sin(a + 0.09) * h, h * 0.82 - Math.cos(a) * h)
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
  // самолёт
  const ax = ((t * 26) % (w + 300)) - 100
  disc(c, ax, h * 0.1, 1.6, '#fff')
  if (t % 1 < 0.2) glow(c, ax - 5, h * 0.1, 10, '#ff4a4a')
  // эквалайзер из окон ближних домов
  const n = Math.max(8, Math.round(w / 34))
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * w) / n
    const v = (0.35 + 0.65 * Math.abs(Math.sin(t * 2.3 + i * 1.9) * Math.cos(t * 1.1 + i))) * (0.55 + bounce * 0.45)
    const rows = 9
    c.fillStyle = '#1b1138'
    c.fillRect(x - 13, h * 0.82 - rows * 10 - 6, 26, rows * 10 + 6)
    for (let k = 0; k < rows; k++) {
      c.fillStyle = k / rows < v ? (k > 6 ? '#ff7ac8' : k > 3 ? '#ffd86a' : '#7ad8ff') : 'rgba(255,255,255,0.07)'
      c.fillRect(x - 9, h * 0.82 - 10 - k * 10, 7, 6)
      c.fillRect(x + 2, h * 0.82 - 10 - k * 10, 7, 6)
    }
  }
  // гирлянда
  c.strokeStyle = '#241640'
  c.lineWidth = 2
  c.beginPath()
  for (let x = 0; x <= w; x += 10) c.lineTo(x, 16 + 26 * Math.sin(((x % 170) / 170) * Math.PI))
  c.stroke()
  for (let x = 12, i = 0; x < w; x += 26, i++) {
    const y = 20 + 26 * Math.sin(((x % 170) / 170) * Math.PI)
    const on = (i + Math.floor(t * 3)) % 3 !== 0
    if (on) glow(c, x, y, 13 + bounce * 5, PARTY[i % 5], 0.75)
    disc(c, x, y, 3.2, on ? '#fff4e0' : PARTY[i % 5])
  }
  // колонки по бокам
  const sw = 62
  const sh = 128
  for (const x of [-10, w - sw + 10]) {
    c.drawImage(paint('speaker', sw, sh, speaker), x, h - sh - 12, sw, sh)
    cone(c, x + sw / 2, h - sh + 20, 13, bounce)
    cone(c, x + sw / 2, h - sh + 72, 25, bounce)
  }
  if (combo >= 8 && Math.random() < 0.025) sparks.burst(w * (0.1 + Math.random() * 0.8), h * (0.12 + Math.random() * 0.25), [PARTY[Math.floor(Math.random() * 5)], '#ffffff'], 24, 150)
}

/** Толпа у нижнего края: головы, поднятые руки со светящимися палочками; чем длиннее серия — тем выше прыгают. */
export function crowd(c: C2, w: number, h: number, t: number, bounce: number, combo: number) {
  const hype = Math.min(1, combo / 16)
  const n = Math.round(w / 24)
  for (let row = 0; row < 2; row++)
    for (let i = 0; i <= n; i++) {
      const s = Math.sin(i * 12.9 + row * 7.7)
      const x = (i + (row ? 0.5 : 0)) * (w / n) + s * 5
      const y = h - 10 + row * 12 - (0.3 + hype) * 9 * Math.abs(Math.sin(t * 5.4 + i * 0.9 + row)) - bounce * 3
      c.strokeStyle = c.fillStyle = row ? '#0d0720' : '#1d1038'
      c.lineCap = 'round'
      c.lineWidth = 5
      if (s > 0.1 - hype * 0.9) {
        const hx = x + 9 + Math.sin(t * 3 + i) * 6
        const hy = y - 24 - hype * 6
        c.beginPath()
        c.moveTo(x + 6, y + 6)
        c.lineTo(hx, hy)
        c.stroke()
        const col = PARTY[(i + row) % 5]
        c.strokeStyle = col
        c.lineWidth = 2.5
        c.beginPath()
        c.moveTo(hx, hy)
        c.lineTo(hx + Math.sin(t * 3 + i) * 8, hy - 13)
        c.stroke()
        glow(c, hx + Math.sin(t * 3 + i) * 5, hy - 8, 12, col, 0.6)
        c.fillStyle = row ? '#0d0720' : '#1d1038'
      }
      c.beginPath()
      c.arc(x, y - 3, 8, 0, TAU)
      if (i % 3 === 0) c.arc(x - 8, y - 9, 4, 0, TAU), c.arc(x + 8, y - 9, 4, 0, TAU) // два пучка
      c.fill()
      c.beginPath()
      c.ellipse(x, y + 16, 13, 13, 0, 0, TAU)
      c.fill()
    }
}

/* ---------- танцевальный коврик: клуб начала 2000-х ---------- */

const FLOOR_Y = 0.6
const clubBack: Paint = (c, w, h) => {
  const fy = h * FLOOR_Y
  fillGrad(c, 0, 0, w, fy, [[0, '#150a30'], [1, '#48206a']])
  const rnd = seeded(5)
  // стена из мягких ромбов с пуговками
  for (let y = 60, r = 0; y < fy; y += 26, r++)
    for (let x = r % 2 ? 0 : 26; x < w + 26; x += 52) {
      c.fillStyle = `rgba(255,150,230,${0.03 + rnd() * 0.05})`
      c.beginPath()
      c.moveTo(x, y - 25)
      c.lineTo(x + 25, y)
      c.lineTo(x, y + 25)
      c.lineTo(x - 25, y)
      c.fill()
      disc(c, x, y - 26, 1.8, 'rgba(255,210,250,0.35)')
    }
  neon(c, 'DANCE', 41, 46, 16, '#ff5ab4')
  neon(c, '2000', w - 41, 46, 16, '#3fe0ff')
  // ферма с прожекторами
  c.strokeStyle = '#6c5c92'
  c.lineWidth = 2
  c.strokeRect(-4, 8, w + 8, 13)
  for (let x = 0; x < w; x += 14) line(c, [[x, 21], [x + 7, 8], [x + 14, 21]], '#54467a', 1.5)
  // пульт диджея: вертушки, микшер, наклейки
  const dx = w / 2
  round(c, dx - 92, fy - 62, 184, 62, 8, '#1b1030')
  fillGrad(c, dx - 92, fy - 62, 184, 7, [[0, '#ff7ac8'], [1, '#a03a90']])
  for (const s of [-1, 1]) {
    disc(c, dx + s * 50, fy - 66, 28, '#0c0816', 8)
    disc(c, dx + s * 50, fy - 67, 9, '#ffd86a', 3)
  }
  round(c, dx - 16, fy - 74, 32, 12, 3, '#3a2c5a')
  c.font = '700 17px Comfortaa, sans-serif'
  c.textAlign = 'center'
  c.fillStyle = '#ffd86a'
  c.fillText('DJ MINI', dx, fy - 24)
  // колонки-башни
  for (const x of [4, w - 58])
    for (let k = 0; k < 2; k++) c.drawImage(paint('speaker54', 54, 76, speaker), x, fy - 76 * (k + 1) + 4, 54, 76)
  fillGrad(c, 0, fy, w, h - fy, [[0, '#2a1046'], [1, '#0c0618']])
}

type Pose = [number, number, number, number] // углы: левая рука, правая рука, левая нога, правая нога
const POSES: Pose[] = [
  [-2.5, -0.5, 0.25, -0.1],
  [-0.7, -2.3, 0.1, -0.35],
  [-2.7, 2.7, 0.35, -0.35],
  [-1.5, 1.5, 0.05, -0.45],
  [-0.5, 2.6, 0.45, -0.05],
]
function dancer(c: C2, x: number, y: number, s: number, t: number, i: number, bounce: number, rim: string) {
  const step = Math.floor(t * 1.87 + i * 0.37)
  const a = POSES[(step * 7 + i * 3) % POSES.length]
  const hipY = y - 30 * s - bounce * 5 * s
  const sway = Math.sin(t * 5.9 + i) * 3 * s
  const limb = (fx: number, fy: number, ang: number, len: number, bend: number) => {
    const kx = fx + Math.sin(ang) * len
    const ky = fy + Math.cos(ang) * len
    c.lineTo(kx, ky)
    c.lineTo(kx + Math.sin(ang + bend) * len, ky + Math.cos(ang + bend) * len)
  }
  const body = () => {
    const sx = x + sway
    const shY = hipY - 26 * s
    for (const [ang, side] of [[a[2], -1], [a[3], 1]]) {
      c.beginPath()
      c.moveTo(x + side * 4 * s, hipY)
      limb(x + side * 4 * s, hipY, ang * -1 + side * 0.12, 15 * s, side * -0.25)
      c.stroke()
    }
    for (const [ang, side] of [[a[0], -1], [a[1], 1]]) {
      c.beginPath()
      c.moveTo(sx + side * 8 * s, shY)
      limb(sx + side * 8 * s, shY, ang, 12 * s, side * -0.7)
      c.stroke()
    }
    c.beginPath()
    c.moveTo(sx - 6 * s, shY)
    c.lineTo(sx + 6 * s, shY)
    c.quadraticCurveTo(x + 2 * s, shY + 14 * s, x + 5 * s, hipY + 2 * s)
    c.lineTo(x - 5 * s, hipY + 2 * s)
    c.quadraticCurveTo(x - 2 * s, shY + 14 * s, sx - 6 * s, shY)
    c.closePath()
    c.fill()
    c.stroke()
    c.beginPath()
    c.arc(sx, shY - 14 * s, 8.5 * s, 0, TAU)
    if (i % 3 === 0) c.ellipse(sx - 9 * s, shY - 10 * s, 3.4 * s, 9 * s, 0.5, 0, TAU) // хвост
    if (i % 3 === 1) c.ellipse(sx, shY - 19 * s, 9 * s, 4 * s, 0, 0, TAU) // панама
    c.fill()
  }
  c.lineCap = c.lineJoin = 'round'
  c.save()
  c.translate(1.6 * s, -1.4 * s)
  c.strokeStyle = c.fillStyle = rim // цветной контур от прожектора
  c.lineWidth = 7 * s
  body()
  c.restore()
  c.strokeStyle = c.fillStyle = '#23123f'
  c.lineCap = c.lineJoin = 'round'
  c.lineWidth = 6 * s
  body()
}

export function clubShow(c: C2, w: number, h: number, t: number, beat: number, bounce: number, combo: number, sparks: Sparks) {
  const fy = h * FLOOR_Y
  c.drawImage(paint('club', w, h, clubBack), 0, 0, w, h)
  // танцпол: плитки в перспективе загораются узором под бит
  const rows = 6
  const cols = 8
  const edge = (r: number) => fy + (h - fy) * Math.pow(r / rows, 1.7)
  for (let r = 0; r < rows; r++) {
    const y0 = edge(r)
    const y1 = edge(r + 1)
    const k0 = 0.55 + 0.75 * ((y0 - fy) / (h - fy))
    const k1 = 0.55 + 0.75 * ((y1 - fy) / (h - fy))
    for (let q = 0; q < cols; q++) {
      const on = (q * 5 + r * 3 + beat * 7) % 4 === 0
      const X = (i: number, k: number) => w / 2 + (i / cols - 0.5) * w * 1.35 * k
      c.globalAlpha = on ? 0.4 + bounce * 0.35 : 0.1
      c.fillStyle = PARTY[(q + r + beat) % 5]
      c.beginPath()
      c.moveTo(X(q, k0) + 1, y0 + 1)
      c.lineTo(X(q + 1, k0) - 1, y0 + 1)
      c.lineTo(X(q + 1, k1) - 1, y1 - 1)
      c.lineTo(X(q, k1) + 1, y1 - 1)
      c.fill()
    }
  }
  c.globalAlpha = 1
  for (const x of [31, w - 31]) for (const k of [38, 114]) cone(c, x, fy - k + 4, 21, bounce)
  // диджей
  c.save()
  c.beginPath()
  c.rect(0, 0, w, fy - 56) // ниже — пульт
  c.clip()
  dancer(c, w / 2, fy - 40, 1.05, t, 2, bounce, '#ffd86a')
  c.restore()
  round(c, w / 2 - 92, fy - 56, 184, 8, 3, '#1b1030')
  // лучи с фермы
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 6; i++) {
    const x = ((i + 0.5) * w) / 6
    const to = x + Math.sin(t * 1.3 + i * 1.1) * 150
    const g = c.createLinearGradient(0, 20, 0, h * 0.9)
    g.addColorStop(0, PARTY[i % 5] + '55')
    g.addColorStop(1, PARTY[i % 5] + '00')
    c.globalAlpha = 0.45 + bounce * 0.4
    c.fillStyle = g
    c.beginPath()
    c.moveTo(x - 4, 21)
    c.lineTo(x + 4, 21)
    c.lineTo(to + 44, h * 0.9)
    c.lineTo(to - 44, h * 0.9)
    c.fill()
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 6; i++) round(c, ((i + 0.5) * w) / 6 - 8, 16, 16, 12, 3, '#0c0816')
  // диско-шар и зайчики от него по стенам
  const bx = w / 2
  const by = h * 0.15
  for (let i = 0; i < 26; i++) {
    const a = t * 0.35 + i * 0.77
    const x = w / 2 + Math.sin(a) * w * 0.62
    const y = 40 + ((i * 53) % (fy - 60)) + Math.cos(a * 1.3) * 12
    if (Math.cos(a) > -0.3) disc(c, x, y, 3.5, `rgba(255,240,255,${0.16 + bounce * 0.16})`, 2.3)
  }
  line(c, [[bx, 21], [bx, by - 26]], '#8a7cb0', 1.5)
  glow(c, bx, by, 62 + bounce * 14, '#c9a0ff', 0.45)
  disc(c, bx, by, 26, '#8d84b8')
  for (let r = -3; r <= 3; r++) {
    const y = by + r * 7
    const half = Math.sqrt(Math.max(0, 26 * 26 - r * r * 49))
    for (let q = 0; q < 9; q++) {
      const a = ((q + ((t * 1.2) % 1)) / 9 - 0.5) * Math.PI
      const x = bx + Math.sin(a) * half
      const tw = Math.sin(q * 3.1 + r * 5.7 + Math.floor(t * 6)) * 0.5 + 0.5
      c.fillStyle = tw > 0.75 ? '#ffffff' : tw > 0.4 ? '#c8bdf0' : '#5f5590'
      const ww = (half / 4.6) * Math.cos(a)
      c.fillRect(x - ww / 2, y - 2.8, ww * 0.85, 5.6)
    }
  }
  // танцующие: сначала по краям, с серией их больше
  const place = [[0.09, 0.72], [0.92, 0.74], [0.2, 0.66], [0.8, 0.67], [0.04, 0.9], [0.97, 0.92], [0.33, 0.64], [0.68, 0.65]]
  const n = Math.min(place.length, 4 + Math.floor(combo / 6))
  place.slice(0, n).map((p, i) => ({ p, i })).sort((a, b) => a.p[1] - b.p[1]).forEach(({ p, i }) => dancer(c, p[0] * w, p[1] * h + 20, 0.7 + (p[1] - 0.6) * 2.4, t, i, bounce, PARTY[(i + beat) % 5]))
  if (combo >= 10 && Math.random() < 0.05) sparks.burst(Math.random() * w, -6, PARTY, 8, 60, true)
}

/* ---------- сонный барашек: ночное поле ---------- */

const LOOP = 960 // ширина полосы, которая повторяется
/** Полоса пейзажа без шва: каждую деталь рисуем трижды — со сдвигом на ширину полосы. */
const strip = (name: string, h: number, draw: (c: C2, h: number) => void) =>
  paint(name, LOOP, h, (c) => {
    for (const d of [-LOOP, 0, LOOP]) {
      c.save()
      c.translate(d, 0)
      draw(c, h)
      c.restore()
    }
  })
function roll(c: C2, pic: HTMLCanvasElement, w: number, y: number, h: number, shift: number) {
  for (let x = -(((shift % LOOP) + LOOP) % LOOP); x < w; x += LOOP) c.drawImage(pic, x, y, LOOP + 0.5, h)
}
const ridge = (c: C2, h: number, seed: number, base: number, amp: number, col: string) => {
  const f = [1, 2, 3, 5].map((k, i) => [k, ((seed * (i + 3) * 1.7) % 6.28), 1 / (i + 1)])
  c.fillStyle = col
  c.beginPath()
  c.moveTo(0, h)
  for (let x = 0; x <= LOOP; x += 8) c.lineTo(x, base - amp * f.reduce((a, [k, p, m]) => a + m * Math.sin((x / LOOP) * TAU * k + p), 0))
  c.lineTo(LOOP, h)
  c.fill()
}
const mountains = (c: C2, h: number) => {
  const rnd = seeded(3)
  for (let i = 0; i < 8; i++) {
    const x = i * 120 + rnd() * 40
    const mh = h * (0.45 + rnd() * 0.5)
    c.fillStyle = i % 2 ? '#46427e' : '#3c3872'
    c.beginPath()
    c.moveTo(x - 120, h)
    c.lineTo(x, h - mh)
    c.lineTo(x + 130, h)
    c.fill()
    c.fillStyle = 'rgba(225,225,255,0.5)' // снег
    c.beginPath()
    c.moveTo(x, h - mh)
    c.lineTo(x + 30, h - mh * 0.77)
    c.lineTo(x + 13, h - mh * 0.8)
    c.lineTo(x + 2, h - mh * 0.7)
    c.lineTo(x - 10, h - mh * 0.81)
    c.lineTo(x - 26, h - mh * 0.78)
    c.fill()
  }
}
const pine = (c: C2, x: number, y: number, s: number, col: string) => {
  c.fillStyle = '#231a34'
  c.fillRect(x - 2 * s, y - 8 * s, 4 * s, 9 * s)
  c.fillStyle = col
  for (let k = 0; k < 4; k++) {
    c.beginPath()
    c.moveTo(x, y - (48 - k * 9) * s)
    c.lineTo(x + (8 + k * 3.4) * s, y - (30 - k * 8.4) * s)
    c.lineTo(x - (8 + k * 3.4) * s, y - (30 - k * 8.4) * s)
    c.fill()
  }
}
const village = (c: C2, h: number) => {
  const rnd = seeded(41)
  ridge(c, h, 2, h * 0.62, 9, '#24375a')
  for (let i = 0; i < 26; i++) pine(c, rnd() * LOOP, h * 0.66 + rnd() * 8, 0.6 + rnd() * 0.5, i % 2 ? '#1c3150' : '#223a5a')
  const house = (x: number, y: number, s: number, roof: string) => {
    c.fillStyle = '#4d4470'
    c.fillRect(x, y - 24 * s, 38 * s, 24 * s)
    c.fillStyle = '#37305a'
    c.fillRect(x + 26 * s, y - 44 * s, 6 * s, 14 * s)
    c.fillStyle = roof
    c.beginPath()
    c.moveTo(x - 5 * s, y - 23 * s)
    c.lineTo(x + 19 * s, y - 44 * s)
    c.lineTo(x + 43 * s, y - 23 * s)
    c.fill()
    for (const k of [6, 24]) {
      const g = c.createRadialGradient(x + (k + 4) * s, y - 13 * s, 0, x + (k + 4) * s, y - 13 * s, 17 * s)
      g.addColorStop(0, 'rgba(255,205,110,0.75)')
      g.addColorStop(1, 'rgba(255,205,110,0)')
      c.fillStyle = g
      c.fillRect(x + (k - 14) * s, y - 31 * s, 36 * s, 36 * s)
      c.fillStyle = '#ffe2a0'
      c.fillRect(x + k * s, y - 17 * s, 8 * s, 9 * s)
      c.fillStyle = '#4d4470'
      c.fillRect(x + (k + 3.4) * s, y - 17 * s, 1.2 * s, 9 * s)
    }
  }
  house(150, h * 0.76, 1, '#6a3f66')
  house(208, h * 0.8, 1.15, '#54498a')
  house(276, h * 0.75, 0.85, '#7a4a5c')
  house(700, h * 0.78, 1.1, '#54498a')
  // мельница (крылья — живьём)
  c.fillStyle = '#5a4f80'
  c.beginPath()
  c.moveTo(545, h * 0.8)
  c.lineTo(552, h * 0.8 - 58)
  c.lineTo(570, h * 0.8 - 58)
  c.lineTo(578, h * 0.8)
  c.fill()
  disc(c, 561, h * 0.8 - 58, 10, '#7a4a5c')
  c.fillStyle = '#ffe2a0'
  c.fillRect(557, h * 0.8 - 34, 8, 10)
}
const meadow = (c: C2, h: number) => {
  const rnd = seeded(17)
  ridge(c, h, 5, 24, 7, '#22503f')
  // спящие овечки вдалеке
  for (const [x, s] of [[90, 0.8], [128, 0.6], [470, 0.75], [840, 0.8], [806, 0.55]]) {
    for (const [dx, dy, r] of [[-9, 0, 8], [0, -4, 9], [9, 0, 8]]) disc(c, x + dx * s, 25 + dy * s, r * s, '#c9cfe4')
    disc(c, x + 16 * s, 27, 5 * s, '#3a3550')
  }
  for (let i = 0; i < 90; i++) {
    const x = rnd() * LOOP
    line(c, [[x, 40 + rnd() * 20], [x + rnd() * 4 - 2, 32 + rnd() * 16]], '#2f6a4e', 1.5)
  }
}
const lawn = (c: C2, h: number) => {
  const rnd = seeded(23)
  fillGrad(c, 0, 0, LOOP, h, [[0, '#3f7d57'], [0.18, '#2f6549'], [1, '#132c2c']])
  // тропинка
  c.fillStyle = '#7a6a68'
  c.fillRect(0, 5, LOOP, 11)
  c.fillStyle = '#93817a'
  for (let i = 0; i < 60; i++) c.fillRect(rnd() * LOOP, 6 + rnd() * 8, 6 + rnd() * 12, 2)
  c.lineCap = 'round'
  for (let i = 0; i < 260; i++) {
    const x = rnd() * LOOP
    const y = 18 + rnd() * (h - 18)
    const s = 0.6 + (y / h) * 1.3
    line(c, [[x, y], [x + (rnd() * 6 - 3) * s, y - (5 + rnd() * 7) * s]], ['#4b9468', '#3a7a58', '#285a48'][i % 3], 1.6 * s)
  }
  for (let i = 0; i < 46; i++) {
    const x = rnd() * LOOP
    const y = 26 + rnd() * (h - 32)
    const s = 1 + (y / h) * 1.4
    const col = ['#ffd0ea', '#d8c8ff', '#fff2b8', '#bfe0ff'][i % 4]
    line(c, [[x, y], [x, y - 9 * s]], '#3f8a5c', 1.4)
    for (let k = 0; k < 5; k++) disc(c, x + Math.cos((k * TAU) / 5) * 2.4 * s, y - 9 * s + Math.sin((k * TAU) / 5) * 2.4 * s, 1.7 * s, col)
    disc(c, x, y - 9 * s, 1.4 * s, '#ffc64a')
  }
  // грибы, что чуть светятся
  for (const x of [70, 86, 330, 610, 628, 880]) {
    const y = h * 0.52 + ((x * 7) % 30)
    const g = c.createRadialGradient(x, y - 10, 0, x, y - 10, 26)
    g.addColorStop(0, 'rgba(150,240,255,0.5)')
    g.addColorStop(1, 'rgba(150,240,255,0)')
    c.fillStyle = g
    c.fillRect(x - 26, y - 36, 52, 52)
    round(c, x - 2.5, y - 10, 5, 11, 2, '#e6f6ff')
    c.fillStyle = '#7ad0e8'
    c.beginPath()
    c.arc(x, y - 9, 9, Math.PI, 0)
    c.fill()
    disc(c, x - 3, y - 13, 1.6, '#eaffff')
    disc(c, x + 4, y - 12, 1.2, '#eaffff')
  }
  // пруд с луной
  disc(c, 480, h * 0.62, 74, '#1d3a5e', 15)
  disc(c, 480, h * 0.61, 66, '#35608c', 11)
  disc(c, 500, h * 0.6, 15, 'rgba(255,245,210,0.65)', 3)
}

const star = (c: C2, x: number, y: number, r: number, col: string) => {
  c.fillStyle = col
  c.beginPath()
  c.moveTo(x, y - r)
  c.quadraticCurveTo(x, y, x + r, y)
  c.quadraticCurveTo(x, y, x, y + r)
  c.quadraticCurveTo(x, y, x - r, y)
  c.quadraticCurveTo(x, y, x, y - r)
  c.fill()
}
const nightcap = (c: C2, x: number, y: number, s: number, tail: number, col: string) => {
  c.fillStyle = col
  c.beginPath()
  c.moveTo(x - 13 * s, y)
  c.quadraticCurveTo(x - 9 * s, y - 24 * s, x + 6 * s, y - 24 * s)
  c.quadraticCurveTo(x + 20 * s, y - 22 * s, x + 24 * s, y - (6 - tail) * s)
  c.quadraticCurveTo(x + 14 * s, y - 14 * s, x + 13 * s, y)
  c.fill()
  disc(c, x + 24 * s, y - (4 - tail) * s, 4.2 * s, '#fff')
  round(c, x - 15 * s, y - 3 * s, 30 * s, 6.5 * s, 3 * s, '#fff')
}

/** Ночное поле: небо меняется с каждым десятком барашков — вечер, глубокая ночь, сияние, предрассветная дымка. */
const SKIES = [['#1a1c4e', '#5d4a94'], ['#0d1238', '#34407e'], ['#081230', '#1f5a72'], ['#2b1c52', '#b0648e']]
const mix = (a: string, b: string, k: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')
export function nightField(c: C2, w: number, h: number, gy: number, t: number, run: number, stage: number) {
  const i = Math.floor(stage) % SKIES.length
  const k = stage % 1
  const nx = SKIES[(i + 1) % SKIES.length]
  fillGrad(c, 0, 0, w, gy, [[0, mix(SKIES[i][0], nx[0], k)], [1, mix(SKIES[i][1], nx[1], k)]])
  const rnd = seeded(9)
  for (let q = 0; q < 70; q++) {
    const x = (((rnd() * w - run * 0.015) % w) + w) % w
    const y = rnd() * gy * 0.62
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + rnd()) + q))
    c.globalAlpha = tw
    if (q % 9 === 0) star(c, x, y, 5, '#fff3c8')
    else disc(c, x, y, 0.8 + (q % 3) * 0.35, '#fff')
  }
  c.globalAlpha = 1
  // сияние — на третьем небе
  const au = Math.max(0, 1 - Math.abs((stage % 4) - 2))
  if (au > 0.02)
    for (let q = 0; q < 3; q++) {
      c.globalAlpha = au * 0.3
      const g = c.createLinearGradient(0, gy * 0.08, 0, gy * 0.55)
      g.addColorStop(0, '#7affc800')
      g.addColorStop(0.6, ['#7affc8', '#7ad8ff', '#c9a0ff'][q])
      g.addColorStop(1, '#7affc800')
      c.fillStyle = g
      c.beginPath()
      for (let x = 0; x <= w; x += 16) c.lineTo(x, gy * (0.12 + q * 0.06) + Math.sin(x / 90 + t * 0.5 + q) * 22)
      for (let x = w; x >= -16; x -= 16) c.lineTo(x, gy * (0.4 + q * 0.05) + Math.sin(x / 110 + t * 0.4 + q * 2) * 26)
      c.fill()
      c.globalAlpha = 1
    }
  // падающая звезда — раз в семь секунд
  const sh = (t % 7) / 0.8
  if (sh < 1) {
    const x = w * (0.15 + 0.13 * (Math.floor(t / 7) % 5)) + sh * 190
    const y = gy * 0.1 + sh * 80
    const g = c.createLinearGradient(x - 70, y - 30, x, y)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(1, `rgba(255,255,255,${1 - sh})`)
    c.strokeStyle = g
    c.lineWidth = 2.5
    c.beginPath()
    c.moveTo(x - 70, y - 30)
    c.lineTo(x, y)
    c.stroke()
  }
  // луна спит в колпаке
  const mx = w * 0.78
  const my = gy * 0.25 + Math.sin(t * 0.8) * 3
  glow(c, mx, my, 110, '#ffeec0', 0.4)
  disc(c, mx, my, 34, '#fff3cf')
  disc(c, mx - 14, my + 13, 5, 'rgba(228,200,150,0.5)')
  disc(c, mx + 17, my + 2, 4, 'rgba(228,200,150,0.5)')
  c.strokeStyle = '#8a6a5a'
  c.lineWidth = 2
  c.lineCap = 'round'
  for (const dx of [-11, 8]) {
    c.beginPath()
    c.arc(mx + dx, my - 1, 5, 0.2, Math.PI - 0.2)
    c.stroke()
  }
  disc(c, mx - 1, my + 12, 3 + Math.sin(t * 1.6), '#8a6a5a')
  disc(c, mx - 18, my + 8, 5, 'rgba(255,150,150,0.4)', 3)
  disc(c, mx + 15, my + 8, 5, 'rgba(255,150,150,0.4)', 3)
  nightcap(c, mx + 2, my - 25, 1.5, Math.sin(t * 1.6) * 3, '#8f7fe0')
  c.fillStyle = '#fff3cf'
  for (let q = 0; q < 3; q++) {
    const a = (t * 0.45 + q / 3) % 1
    c.globalAlpha = Math.sin(a * Math.PI)
    c.font = `700 ${11 + a * 9}px Comfortaa, sans-serif`
    c.fillText('z', mx - 42 - a * 26, my - 12 - a * 40)
  }
  c.globalAlpha = 1
  // облака
  for (let q = 0; q < 4; q++) {
    const x = ((((q * 290 - run * (0.04 + q * 0.012)) % (w + 260)) + w + 260) % (w + 260)) - 130
    const y = gy * (0.14 + ((q * 37) % 30) / 100)
    c.globalAlpha = 0.24
    for (const [dx, dy, r] of [[-34, 4, 18], [-10, -5, 25], [20, 0, 21], [42, 6, 14]]) disc(c, x + dx, y + dy, r, '#cfc8ff', r * 0.62)
  }
  c.globalAlpha = 1
  const mh = Math.min(170, gy * 0.4)
  roll(c, strip('mountains', mh, mountains), w, gy - mh - 30, mh, run * 0.05)
  const vh = 170
  const vs = run * 0.16
  roll(c, strip('village', vh, village), w, gy - vh + 22, vh, vs)
  for (let x = -(vs % LOOP) - LOOP; x < w + 60; x += LOOP) {
    // крылья мельницы и дым из труб
    const cx = x + 561
    const cy = gy - vh + 22 + vh * 0.8 - 58
    if (cx > -50 && cx < w + 50)
      for (let q = 0; q < 4; q++) {
        c.save()
        c.translate(cx, cy)
        c.rotate(t * 0.6 + (q * Math.PI) / 2)
        c.fillStyle = '#d8c8f0'
        c.fillRect(-1.2, 0, 2.4, 36)
        c.fillStyle = 'rgba(216,200,240,0.55)'
        c.fillRect(1.2, 9, 8, 27)
        c.restore()
      }
    for (const [hx, hy] of [[179, 0.76 * vh - 44], [241, 0.8 * vh - 50], [732, 0.78 * vh - 48]])
      if (x + hx > -30 && x + hx < w + 30)
        for (let q = 0; q < 4; q++) {
          const a = (t * 0.28 + q / 4) % 1
          c.globalAlpha = 0.28 * (1 - a)
          disc(c, x + hx + a * 20 + Math.sin(a * 7) * 3, gy - vh + 22 + hy - a * 36, 3 + a * 8, '#dcd4f4')
        }
    c.globalAlpha = 1
  }
  roll(c, strip('meadow', 64, meadow), w, gy - 42, 64, run * 0.45)
  roll(c, strip('lawn', h - gy, lawn), w, gy, h - gy, run)
  // светлячки
  for (let q = 0; q < 14; q++) {
    const x = (((q * 97 - run * 0.7 + Math.sin(t + q) * 24) % (w + 40)) + w + 40) % (w + 40) - 20
    const y = gy - 26 + ((q * 41) % Math.max(60, h - gy)) + Math.sin(t * 1.3 + q * 2) * 14
    glow(c, x, y, 11, '#e8ff8a', 0.35 + 0.65 * Math.max(0, Math.sin(t * 2 + q * 1.7)))
  }
}

/** Забор: дощечки, перекладины с гвоздями; на некоторых — сова, цветы или фонарик. */
export function fence(c: C2, x: number, gy: number, hgt: number, t: number) {
  const kind = Math.floor(hgt * 10) % 4
  disc(c, x, gy + 3, 26, 'rgba(10,20,30,0.35)', 5)
  for (const dx of [-13, -1, 11]) {
    c.fillStyle = '#a87a4c'
    c.beginPath()
    c.moveTo(x + dx - 4, gy + 2)
    c.lineTo(x + dx - 4, gy - hgt + 5)
    c.lineTo(x + dx, gy - hgt)
    c.lineTo(x + dx + 4, gy - hgt + 5)
    c.lineTo(x + dx + 4, gy + 2)
    c.fill()
    c.fillStyle = '#e0b482'
    c.fillRect(x + dx - 4, gy - hgt + 5, 2, hgt - 4)
  }
  for (const k of [0.72, 0.32]) {
    c.fillStyle = '#c4935e'
    c.fillRect(x - 19, gy - hgt * k - 3, 37, 6)
    c.fillStyle = '#8a6038'
    c.fillRect(x - 19, gy - hgt * k + 2, 37, 1.5)
    for (const dx of [-13, -1, 11]) disc(c, x + dx, gy - hgt * k, 1.1, '#5c3f28')
  }
  const top = gy - hgt
  if (kind === 0) {
    // сова
    disc(c, x - 1, top - 9, 8, '#8a7098', 10)
    disc(c, x - 1, top - 5, 5, '#c8b4d0', 6)
    for (const dx of [-4, 3]) disc(c, x + dx, top - 12, 3.4, '#fff'), disc(c, x + dx, top - 12, t % 3 < 0.15 ? 0.3 : 1.7, '#2a2038')
    disc(c, x - 0.5, top - 9, 1.3, '#ffb04e')
  } else if (kind === 1)
    for (const [dx, dy, col] of [[-14, 0, '#ffb0dc'], [-4, 5, '#fff2b8'], [9, 1, '#d8c8ff'], [15, 7, '#ffb0dc']] as [number, number, string][]) {
      disc(c, x + dx, top + 8 + dy, 5, '#3f8a5c', 3)
      disc(c, x + dx, top + 6 + dy, 3.4, col)
      disc(c, x + dx, top + 6 + dy, 1.2, '#ffc64a')
    }
  else if (kind === 2) {
    line(c, [[x + 11, top + 6], [x + 20, top + 6], [x + 20, top + 11]], '#4a3a4a', 2)
    glow(c, x + 20, top + 17, 30, '#ffd070', 0.75)
    round(c, x + 16, top + 11, 8, 12, 2, '#ffe9a8')
    round(c, x + 15, top + 9, 10, 3, 1, '#4a3a4a')
  }
}

/** Барашек: кудряшки с тенью, мордочка, ножки в беге, ночной колпак. */
export function sheep(c: C2, x: number, cy: number, t: number, air: boolean, asleep: boolean, gy: number) {
  const bob = !air && !asleep ? Math.sin(t * 16) * 1.5 : 0
  disc(c, x + 2, gy + 3, air ? 17 : 26, 'rgba(10,20,30,0.35)', air ? 3 : 5)
  c.lineCap = 'round'
  ;[-12, -5, 7, 14].forEach((lx, i) => {
    const a = asleep ? (i < 2 ? 1 : -1) : air ? (i < 2 ? 0.7 : -0.7) : Math.sin(t * 16 + i * 1.7) * 0.5
    line(c, [[x + lx, cy + 8], [x + lx - Math.sin(a) * 13, cy + 8 + Math.cos(a) * 13]], '#3a3048', 4)
  })
  disc(c, x - 25, cy - 2 + bob, 6, '#e4e0f0')
  const wool: [number, number, number][] = [[-15, 1, 12], [-8, -10, 12], [6, -12, 12], [16, -3, 11], [11, 8, 11], [-5, 9, 12], [0, -1, 15]]
  for (const [dx, dy, r] of wool) disc(c, x + dx, cy + dy + bob + 2, r + 1, '#bdb4d8')
  for (const [dx, dy, r] of wool) disc(c, x + dx, cy + dy + bob, r, '#f8f5ff')
  c.strokeStyle = '#d5cde8'
  c.lineWidth = 1.6
  for (const [dx, dy] of [[-13, 0], [-2, -8], [6, 3], [-6, 8], [9, -10]]) {
    c.beginPath()
    c.arc(x + dx, cy + dy + bob, 4.2, 0.4, 4)
    c.stroke()
  }
  const hx = x + 25
  const hy = cy - 7 + bob
  c.save()
  c.translate(hx - 7, hy - 1)
  c.rotate(air ? -0.5 : 0.5)
  disc(c, -5, 0, 7, '#4a3d58', 3.4)
  c.restore()
  disc(c, hx, hy, 11, '#4a3d58', 9)
  disc(c, hx + 6, hy + 3, 6, '#6a5878', 5)
  disc(c, hx + 9, hy + 1, 1, '#2a2038')
  disc(c, hx + 1, hy + 4, 3, 'rgba(255,140,170,0.5)', 2)
  c.strokeStyle = '#fff'
  c.lineWidth = 1.8
  if (asleep || t % 3.1 < 0.12) {
    c.beginPath()
    c.arc(hx + 3, hy - 3, 3, 0.2, Math.PI - 0.2)
    c.stroke()
  } else {
    disc(c, hx + 3, hy - 3, 3.4, '#fff')
    disc(c, hx + 4, hy - 2.8, 2, '#2a2038')
    disc(c, hx + 4.8, hy - 3.8, 0.8, '#fff')
  }
  c.save()
  c.translate(hx - 3, hy - 7)
  c.rotate(-0.15)
  nightcap(c, 0, 0, 0.66, air ? -12 : Math.sin(t * 8) * 3, '#ff8ab8')
  c.restore()
}

/* ---------- ловец перекусов: ночной магазинчик ---------- */

const SHOP_TINT = ['#ff9ad0', '#7ac8ff', '#ffc86a', '#a8f0b0', '#c9a0ff']
type Pics = Record<string, HTMLCanvasElement>
export const shopFloor = (h: number) => h - Math.min(120, h * 0.2)

const shopBack = (snacks: string[], pics: Pics): Paint => (c, w, h) => {
  const fl = shopFloor(h)
  fillGrad(c, 0, 0, w, h, [[0, '#3a2a62'], [1, '#1d1538']])
  // потолок: плиты, вывеска
  fillGrad(c, 0, 0, w, 64, [[0, '#57497e'], [1, '#3b2f60']])
  for (let i = -6; i <= 6; i++) line(c, [[w / 2 + i * w * 0.16, 0], [w / 2 + i * w * 0.1, 64]], 'rgba(255,255,255,0.09)', 1)
  for (const y of [14, 32, 52]) line(c, [[0, y], [w, y]], 'rgba(255,255,255,0.08)', 1)
  // стеллажи; справа — холодильник с напитками
  const cold = Math.min(120, w * 0.26)
  const rackW = w - cold
  const row = 92
  const rnd = seeded(8)
  let r = 0
  for (let y = 158; y < fl + row; y += row, r++) {
    const yy = Math.min(y, fl - 6)
    fillGrad(c, 0, yy - row + 13, rackW, row - 13, [[0, '#150f2c'], [0.35, '#33285a'], [1, '#423470']])
    for (let x = -14 + (r % 2) * 20, i = r * 3; x < rackW - 24; x += 46, i++) {
      const pic = pics[snacks[(i + Math.floor(rnd() * 2)) % snacks.length]]
      if (!pic) continue
      c.globalAlpha = 0.45
      c.drawImage(pic, x + 9, yy - 74, 62, 62) // второй ряд в глубине
      c.globalAlpha = 1
      c.drawImage(pic, x, yy - 68, 68, 68)
    }
    fillGrad(c, 0, yy, rackW, 13, [[0, '#f0ecff'], [0.3, '#b9b0d8'], [1, '#6a608e']])
    for (let x = 12; x < rackW - 30; x += 46) {
      const sale = rnd() > 0.7
      round(c, x, yy + 2, 26, 10, 2, sale ? '#ffd84a' : '#ffffff')
      c.fillStyle = sale ? '#c02a5a' : '#3a3458'
      c.font = '700 8px Verdana, sans-serif'
      c.fillText(`$${Math.floor(rnd() * 3)}.${49 + Math.floor(rnd() * 5) * 10}`, x + 2.5, yy + 10)
    }
    if (yy === fl - 6) break
  }
  for (let x = 0; x < rackW; x += Math.max(150, rackW / 2 - 4)) fillGrad(c, x, 66, 7, fl - 66, [[0, '#cfc6ee'], [1, '#6a608e']])
  // холодильник: стекло, банки рядами, ручка
  const cx = rackW
  fillGrad(c, cx, 66, cold, fl - 66, [[0, '#e8f6ff'], [1, '#8aa4cc']])
  fillGrad(c, cx + 8, 96, cold - 16, fl - 110, [[0, '#d5f4ff'], [1, '#5f94c8']])
  neon(c, 'COLD', cx + cold / 2, 82, 15, '#3fa0ff')
  const cans = ['#ff5a7a', '#4ad07a', '#ffb04e', '#8a6aff', '#3fb0ff', '#ff7ac8']
  for (let y = 150, k = 0; y < fl - 20; y += 54, k++) {
    for (let x = cx + 13, i = 0; x < cx + cold - 24; x += 17, i++) {
      const col = cans[(k + Math.floor(i / 2)) % cans.length]
      round(c, x, y - 34, 14, 33, 3, col)
      c.fillStyle = 'rgba(255,255,255,0.55)'
      c.fillRect(x + 2.5, y - 32, 2.5, 29)
      disc(c, x + 7, y - 34, 6, '#e6eaf4', 2)
      disc(c, x + 7, y - 18, 3.6, 'rgba(255,255,255,0.8)')
    }
    c.fillStyle = 'rgba(255,255,255,0.85)'
    c.fillRect(cx + 8, y, cold - 16, 3)
  }
  c.fillStyle = 'rgba(255,255,255,0.16)'
  c.beginPath()
  c.moveTo(cx + 16, 96)
  c.lineTo(cx + 46, 96)
  c.lineTo(cx + 22, fl - 14)
  c.lineTo(cx + 8, fl - 14)
  c.lineTo(cx + 8, 140)
  c.fill()
  round(c, cx + 11, h * 0.36, 5, 74, 2.5, '#5a6484')
  // притушить стеллажи: летящие пачки должны читаться
  fillGrad(c, 0, 66, w, fl - 66, [[0, 'rgba(24,14,48,0.5)'], [1, 'rgba(24,14,48,0.62)']])
  // вывеска на цепях
  const sx = rackW / 2
  for (const d of [-54, 54]) line(c, [[sx + d, 0], [sx + d, 24]], '#b0a4d8', 1.5)
  round(c, sx - 78, 22, 156, 38, 9, '#190f30')
  c.strokeStyle = '#6a5a9a'
  c.lineWidth = 2
  c.stroke()
  neon(c, 'SNACKS', sx, 42, 24, '#ff5ab4')
  // пол: шашечки в перспективе, коврик
  fillGrad(c, 0, fl, w, h - fl, [[0, '#8a7cb8'], [1, '#4a3c78']])
  const rows = 5
  for (let q = 0; q < rows; q++) {
    const y0 = fl + (h - fl) * Math.pow(q / rows, 1.6)
    const y1 = fl + (h - fl) * Math.pow((q + 1) / rows, 1.6)
    for (let i = -12; i < 12; i++) {
      if ((i + q) % 2) continue
      const X = (n: number, y: number) => w / 2 + n * 46 * (1 + ((y - fl) / (h - fl)) * 0.7)
      c.fillStyle = 'rgba(30,18,60,0.55)'
      c.beginPath()
      c.moveTo(X(i, y0), y0)
      c.lineTo(X(i + 1, y0), y0)
      c.lineTo(X(i + 1, y1), y1)
      c.lineTo(X(i, y1), y1)
      c.fill()
    }
  }
  fillGrad(c, 0, fl, w, 12, [[0, 'rgba(10,4,30,0.6)'], [1, 'rgba(10,4,30,0)']])
  // стикеры-звёзды «SALE»
  for (const [x, y, a] of [[rackW * 0.12, h * 0.63, -0.2], [rackW * 0.88, h * 0.42, 0.16]]) {
    c.save()
    c.translate(x, y)
    c.rotate(a)
    c.fillStyle = '#ffd84a'
    c.beginPath()
    for (let k = 0; k < 24; k++) c.lineTo(Math.cos((k * TAU) / 24) * (k % 2 ? 19 : 25), Math.sin((k * TAU) / 24) * (k % 2 ? 19 : 25))
    c.fill()
    c.fillStyle = '#c02a5a'
    c.font = '800 13px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText('SALE', 0, 5)
    c.restore()
  }
}

/** Магазин: stage — «смена» (каждые 15 пойманных меняется цвет света), t — время. */
export function shop(c: C2, w: number, h: number, t: number, stage: number, snacks: string[], pics: Pics) {
  c.drawImage(paint('shop', w, h, shopBack(snacks, pics)), 0, 0, w, h)
  const fl = shopFloor(h)
  const i = Math.floor(stage) % SHOP_TINT.length
  const tint = mix(SHOP_TINT[i], SHOP_TINT[(i + 1) % SHOP_TINT.length], stage % 1)
  // лампы: одна иногда мигает; их отблеск на полу
  for (const [k, x] of [0.2, 0.5, 0.8].entries()) {
    const on = k === 2 && t % 6 < 0.5 && Math.floor(t * 18) % 2 ? 0.25 : 1
    c.globalAlpha = on
    round(c, w * x - 40, 9, 80, 6, 3, '#fffaff')
    c.globalAlpha = 1
    glow(c, w * x, 14, 90, '#e8d8ff', 0.4 * on)
    glow(c, w * x, fl + 46, 80, '#c9b8ff', 0.18 * on)
  }
  c.globalAlpha = 0.15
  c.globalCompositeOperation = 'overlay'
  c.fillStyle = tint
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  const cold = Math.min(120, w * 0.26)
  glow(c, (w - cold) / 2, 42, 110, '#ff5ab4', 0.2 + 0.07 * Math.sin(t * 7))
  glow(c, w - cold / 2, h * 0.42, 130, '#7ad8ff', 0.22)
  // кот гуляет по верхней полке
  const range = w - cold - 60
  const u = (t * 0.045) % 2
  const dir = u < 1 ? 1 : -1
  const x = 30 + (u < 1 ? u : 2 - u) * range
  c.save()
  c.translate(x, 158)
  c.scale(dir, 1)
  c.lineCap = 'round'
  for (const [q, lx] of [-13, -7, 7, 12].entries()) line(c, [[lx, -10], [lx + Math.sin(t * 5 + q * 1.6) * 3.5, 0]], '#c9743f', 3.4)
  c.strokeStyle = '#e8935a'
  c.lineWidth = 4
  c.beginPath()
  c.moveTo(-15, -14)
  c.quadraticCurveTo(-28, -16, -25 + Math.sin(t * 2) * 4, -32)
  c.stroke()
  disc(c, 0, -13, 17, '#e8935a', 7.5)
  for (const d of [-9, -3, 3]) line(c, [[d, -20], [d + 1.5, -14]], '#b8622f', 2.4) // полоски
  disc(c, 2, -8, 9, '#ffe0c0', 2.6)
  disc(c, 17, -20, 7.5, '#e8935a', 6.8)
  for (const d of [12, 19]) {
    c.fillStyle = '#e8935a'
    c.beginPath()
    c.moveTo(d, -24)
    c.lineTo(d + 2, -32)
    c.lineTo(d + 5, -24)
    c.fill()
  }
  if (t % 4 > 0.15) for (const d of [16, 21]) disc(c, d, -20.5, 1.5, '#2a3a20')
  line(c, [[10, -15], [15, -13]], '#ff5a7a', 2.5)
  c.restore()
  // пылинки в свете
  for (let q = 0; q < 16; q++) {
    c.globalAlpha = 0.25 + 0.25 * Math.sin(t + q)
    disc(c, (q * 71 + Math.sin(t * 0.4 + q) * 30) % w, (q * 47 + t * 7) % fl, 1.2, '#fff0ff')
  }
  c.globalAlpha = 1
}

/** Корзинка покупателя: пойманное торчит из неё; hop — прыжок после удачной ловли. */
export function basket(c: C2, x: number, y: number, bw: number, inside: HTMLCanvasElement[], hop: number, tilt: number) {
  const bh = 40
  disc(c, x, y + bh + 4, bw * 0.52, 'rgba(10,4,30,0.4)', 7)
  c.save()
  c.translate(x, y - hop * 5)
  c.rotate(tilt)
  c.strokeStyle = '#8f1f4c'
  c.lineWidth = 5
  c.beginPath()
  c.ellipse(0, 4, bw * 0.4, 34, 0, Math.PI, 0)
  c.stroke()
  inside.forEach((p, i) => {
    c.save()
    c.translate((i - (inside.length - 1) / 2) * bw * 0.17, -4 - (i % 2) * 7)
    c.rotate((i % 2 ? 0.3 : -0.25) + i * 0.05)
    c.drawImage(p, -24, -24, 48, 48)
    c.restore()
  })
  const g = c.createLinearGradient(-bw / 2, 0, bw / 2, 0)
  g.addColorStop(0, '#d63a72')
  g.addColorStop(0.35, '#ff7aa8')
  g.addColorStop(1, '#b02a60')
  c.fillStyle = g
  c.beginPath()
  c.moveTo(-bw / 2, 0)
  c.lineTo(bw / 2, 0)
  c.lineTo(bw * 0.41, bh)
  c.lineTo(-bw * 0.41, bh)
  c.fill()
  c.fillStyle = 'rgba(80,8,44,0.5)'
  for (let r = 0; r < 2; r++)
    for (let i = -4; i <= 4; i++) {
      c.beginPath()
      c.roundRect(i * bw * (0.098 - r * 0.006) - 3, 12 + r * 13, 6, 9, 2)
      c.fill()
    }
  round(c, -bw / 2 - 5, -4, bw + 10, 9, 4.5, '#ff9cc0')
  c.fillStyle = 'rgba(255,255,255,0.55)'
  c.fillRect(-bw / 2, -2.5, bw * 0.55, 2)
  c.restore()
}

/* ---------- торт по заказу: кафе ---------- */

export type Guest = { skin: string; hair: string; top: string; style: number }
export const newGuest = (): Guest => ({
  skin: ['#ffdcc4', '#f2c09c', '#c98f68', '#8f5c42'][Math.floor(Math.random() * 4)],
  hair: ['#3a2a30', '#7a4a34', '#ffcf7a', '#ff7ac8', '#7ab8ff', '#b04a3a'][Math.floor(Math.random() * 6)],
  top: ['#ff9ac8', '#9ad8ff', '#ffe08a', '#b8a0ff', '#a8e8b8'][Math.floor(Math.random() * 5)],
  style: Math.floor(Math.random() * 5),
})

/** Гость по пояс. mood: 0 — ждёт, 1 — рад, −1 — расстроен. */
export function guest(c: C2, x: number, y: number, s: number, g: Guest, mood: number, t: number) {
  const hop = mood > 0 ? Math.abs(Math.sin(t * 9)) * 7 : Math.sin(t * 1.7 + g.style) * 1.2
  c.save()
  c.translate(x, y - hop)
  c.scale(s, s)
  // волосы сзади
  if (g.style === 0) round(c, -20, -62, 40, 48, 16, g.hair)
  if (g.style === 1) for (const d of [-22, 22]) disc(c, d, -52, 9, g.hair, 13)
  if (g.style === 4) disc(c, 0, -76, 10, g.hair)
  round(c, -25, -22, 50, 40, 15, g.top)
  c.fillStyle = 'rgba(255,255,255,0.35)'
  c.fillRect(-25, -4, 50, 5)
  round(c, -6, -30, 12, 13, 5, g.skin)
  if (mood > 0) for (const d of [-1, 1]) (c.lineCap = 'round'), line(c, [[d * 22, -14], [d * 32, -40]], g.skin, 7)
  disc(c, 0, -47, 18, g.skin, 17)
  // чёлка
  c.fillStyle = g.hair
  c.beginPath()
  c.arc(0, -50, 19, Math.PI * 1.02, Math.PI * 1.98)
  if (g.style === 2) c.quadraticCurveTo(4, -58, -19, -46)
  else c.quadraticCurveTo(0, -60, -18.5, -50)
  c.fill()
  if (g.style === 2) {
    // кепка
    c.fillStyle = '#ff5a7a'
    c.beginPath()
    c.arc(0, -53, 19, Math.PI, 0)
    c.fill()
    round(c, -2, -55, 28, 5, 2.5, '#c03a5a')
  }
  if (g.style === 3) {
    // наушники
    c.strokeStyle = '#3a3458'
    c.lineWidth = 3.5
    c.beginPath()
    c.arc(0, -49, 20.5, Math.PI, 0)
    c.stroke()
    for (const d of [-20, 20]) round(c, d - 4, -52, 8, 13, 3.5, '#8a7aff')
  }
  disc(c, -10, -41, 3.6, 'rgba(255,110,130,0.4)', 2.4)
  disc(c, 10, -41, 3.6, 'rgba(255,110,130,0.4)', 2.4)
  c.strokeStyle = c.fillStyle = '#3a2838'
  c.lineWidth = 1.9
  c.lineCap = 'round'
  for (const d of [-7, 7]) {
    c.beginPath()
    if (mood > 0) c.arc(d, -45, 3, Math.PI, 0), c.stroke()
    else c.ellipse(d, -46, 2, (t + g.style) % 3.7 < 0.13 ? 0.4 : 2.7, 0, 0, TAU), c.fill()
  }
  if (mood < 0) for (const d of [-1, 1]) line(c, [[d * 10, -53], [d * 4, -50]], '#3a2838', 1.9)
  c.beginPath()
  if (mood > 0) c.arc(0, -40, 4.5, 0, Math.PI), c.fill()
  else if (mood < 0) c.arc(0, -34, 4, Math.PI * 1.15, Math.PI * 1.85), c.stroke()
  else c.arc(0, -41, 3.4, 0.35, Math.PI - 0.35), c.stroke()
  c.restore()
}

export function cherry(c: C2, x: number, y: number, r: number) {
  c.lineCap = 'round'
  c.strokeStyle = '#5a8a3a'
  c.lineWidth = r * 0.22
  c.beginPath()
  c.moveTo(x, y - r * 0.6)
  c.quadraticCurveTo(x + r * 0.2, y - r * 1.6, x + r * 0.9, y - r * 1.8)
  c.stroke()
  disc(c, x, y, r, '#d8204a')
  disc(c, x - r * 0.35, y - r * 0.35, r * 0.28, '#ffb0c0')
}
export function berry(c: C2, x: number, y: number, r: number) {
  c.fillStyle = '#ff4a5a'
  c.beginPath()
  c.moveTo(x, y + r * 1.1)
  c.bezierCurveTo(x - r * 1.5, y, x - r * 0.9, y - r, x, y - r * 0.7)
  c.bezierCurveTo(x + r * 0.9, y - r, x + r * 1.5, y, x, y + r * 1.1)
  c.fill()
  for (const [dx, dy] of [[-0.45, -0.1], [0.4, -0.15], [0, 0.25], [-0.2, 0.65], [0.3, 0.6]]) disc(c, x + dx * r, y + dy * r, r * 0.1, '#ffe08a', r * 0.15)
  c.fillStyle = '#4aa85a'
  c.beginPath()
  for (let k = 0; k < 10; k++) c.lineTo(x + Math.cos((k * TAU) / 10) * r * (k % 2 ? 0.3 : 0.8), y - r * 0.8 + Math.sin((k * TAU) / 10) * r * (k % 2 ? 0.12 : 0.34))
  c.fill()
}
export function sprinkles(c: C2, x: number, y: number, r: number) {
  c.lineCap = 'round'
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4
    const d = Math.sqrt(k / 13) * r * 1.5
    const px = x + Math.cos(a) * d
    const py = y + Math.sin(a) * d * 0.45
    line(c, [[px, py], [px + Math.cos(k * 1.3) * r * 0.36, py + Math.sin(k * 1.3) * r * 0.22]], PARTY[k % 5], r * 0.2)
  }
}

const cafeBack: Paint = (c, w, h) => {
  const belt = h * 0.8
  fillGrad(c, 0, 0, w, belt, [[0, '#6a5296'], [0.6, '#b483b4'], [1, '#d8a0b8']])
  for (let x = 0; x < w; x += 32) {
    c.fillStyle = 'rgba(255,235,250,0.1)'
    c.fillRect(x, 0, 16, belt)
  }
  // окно: вечерний торговый центр
  const wx = 14
  const wy = 34
  const ww = Math.min(150, w * 0.27)
  const wh = Math.min(124, h * 0.3)
  round(c, wx - 6, wy - 6, ww + 12, wh + 12, 8, '#f4e6f4')
  c.save()
  round(c, wx, wy, ww, wh, 4)
  c.clip()
  fillGrad(c, wx, wy, ww, wh, [[0, '#1c1448'], [1, '#7a3f8c']])
  towers(c, wx + ww, wy + wh, 61, wh * 0.25, wh * 0.62, '#2a1a56', ['#ffe08a', '#7ad8ff', '#ff9ac8'], 0.5)
  neon(c, 'MALL', wx + ww * 0.5, wy + wh * 0.26, 15, '#3fe0ff')
  c.restore()
  c.fillStyle = '#f4e6f4'
  c.fillRect(wx + ww / 2 - 2, wy, 4, wh)
  round(c, wx - 10, wy + wh + 4, ww + 20, 7, 3, '#fff4fb')
  // цветок на подоконнике
  round(c, wx + ww * 0.7, wy + wh - 12, 18, 16, 3, '#ff8a6a')
  for (const [dx, dy] of [[-7, -20], [2, -27], [10, -19]]) disc(c, wx + ww * 0.7 + 9 + dx * 0.8, wy + wh + dy, 6.5, '#5ab87a'), disc(c, wx + ww * 0.7 + 9 + dx * 0.8, wy + wh + dy - 2, 3.2, '#ffd0ea')
  // меловая доска с рожками
  const bx = w - Math.min(150, w * 0.27) - 12
  round(c, bx, 30, w - bx - 12, 92, 6, '#c48a5c')
  round(c, bx + 5, 35, w - bx - 22, 82, 4, '#2c3a40')
  c.font = '700 13px Comfortaa, sans-serif'
  c.fillStyle = '#ffeec8'
  c.textAlign = 'center'
  c.fillText('ICE CAFÉ', (bx + w - 12) / 2, 53)
  ;['#ffb0d0', '#b8e8b0', '#ffe0a0'].forEach((col, i) => {
    const x = bx + ((w - bx - 12) * (i + 0.7)) / 3.4 + 4
    line(c, [[x - 7, 84], [x, 104], [x + 7, 84], [x - 7, 84]], '#e0b482', 2)
    c.strokeStyle = col
    c.beginPath()
    c.arc(x, 81, 8, Math.PI, 0)
    c.stroke()
  })
  // полка с банками сиропа, посыпкой и чашками
  const py = belt - Math.min(120, h * 0.27)
  round(c, 0, py, w, 7, 2, '#fff0f6')
  c.fillStyle = 'rgba(80,30,90,0.25)'
  c.fillRect(0, py + 7, w, 5)
  const jar = ['#ff7aa8', '#ffd86a', '#8ad8a0', '#a08aff', '#ff9a5a', '#7ac8ff']
  for (let x = 12, i = 0; x < w - 14; x += 27, i++) {
    if (i % 4 === 3) {
      round(c, x, py - 14, 15, 14, 4, '#fffafc')
      c.strokeStyle = '#fffafc'
      c.lineWidth = 2.5
      c.beginPath()
      c.arc(x + 16, py - 8, 4, -1.5, 1.5)
      c.stroke()
      continue
    }
    const jh = 19 + (i % 3) * 5
    round(c, x, py - jh, 18, jh, 4, 'rgba(255,255,255,0.5)')
    round(c, x + 2, py - jh * 0.72, 14, jh * 0.72 - 2, 3, jar[i % 6])
    round(c, x - 1, py - jh - 4, 20, 6, 2, i % 2 ? '#c48a5c' : '#8f7fc0')
    c.fillStyle = 'rgba(255,255,255,0.7)'
    c.fillRect(x + 4, py - jh + 3, 2, jh - 7)
  }
  // флажки под потолком
  for (let x = 0, i = 0; x < w; x += 24, i++) {
    const y = 5 + 11 * Math.sin(((x % 144) / 144) * Math.PI)
    c.fillStyle = ['#ffd0e4', '#fff0b8', '#c8e8ff', '#d8ccff'][i % 4]
    c.beginPath()
    c.moveTo(x + 2, y)
    c.lineTo(x + 22, y + 1)
    c.lineTo(x + 12, y + 17)
    c.fill()
  }
  // под лентой — витрина с пирожными
  const vy = belt + 24
  fillGrad(c, 0, vy, w, h - vy, [[0, '#8a5a8a'], [1, '#4a2c5a']])
  round(c, 8, vy + 7, w - 16, h - vy - 13, 7, '#ffe9c8')
  fillGrad(c, 12, vy + 11, w - 24, h - vy - 21, [[0, '#ffdca8'], [1, '#e8a08a']])
  const fy = h - 15
  for (let x = 38, i = 0; x < w - 26; x += 45, i++) {
    disc(c, x, fy, 18, '#fff', 4)
    if (i % 4 === 0) {
      // капкейк
      c.fillStyle = '#c05a8a'
      c.beginPath()
      c.moveTo(x - 11, fy - 15)
      c.lineTo(x + 11, fy - 15)
      c.lineTo(x + 8, fy - 1)
      c.lineTo(x - 8, fy - 1)
      c.fill()
      disc(c, x, fy - 18, 12, '#fff0f8', 7)
      disc(c, x, fy - 24, 7, '#ffd0e4', 5)
      cherry(c, x, fy - 30, 3)
    } else if (i % 4 === 1) {
      // кусок торта
      round(c, x - 14, fy - 24, 28, 23, 2, '#fff2d8')
      c.fillStyle = '#ff8ab0'
      c.fillRect(x - 14, fy - 24, 28, 6)
      c.fillRect(x - 14, fy - 13, 28, 3)
      berry(c, x, fy - 29, 4.5)
    } else if (i % 4 === 2) {
      // пончик
      disc(c, x, fy - 9, 15, '#d89a5c', 9)
      disc(c, x, fy - 12, 14, '#ff9ac8', 7)
      disc(c, x, fy - 12, 4.5, '#b87848', 2)
      sprinkles(c, x, fy - 13, 6)
    } else {
      // рулет
      round(c, x - 15, fy - 19, 30, 18, 9, '#8a5634')
      c.strokeStyle = '#fff0dc'
      c.lineWidth = 2.4
      c.beginPath()
      for (let a = 0; a < 9; a += 0.4) c.lineTo(x + 5 + Math.cos(a) * a * 0.75, fy - 10 + Math.sin(a) * a * 0.75)
      c.stroke()
    }
  }
  c.fillStyle = 'rgba(255,255,255,0.2)'
  for (const x of [w * 0.12, w * 0.52]) {
    c.beginPath()
    c.moveTo(x + 24, vy + 11)
    c.lineTo(x + 58, vy + 11)
    c.lineTo(x + 34, h - 10)
    c.lineTo(x, h - 10)
    c.fill()
  }
}

export function cafe(c: C2, w: number, h: number, t: number) {
  c.drawImage(paint('cafe', w, h, cafeBack), 0, 0, w, h)
  for (const [i, x] of [0.36, 0.64].entries()) {
    const sway = Math.sin(t * 0.9 + i * 2) * 3
    line(c, [[w * x, 0], [w * x + sway, 20]], '#5a4478', 2)
    glow(c, w * x + sway, 34, 95, '#ffd9a0', 0.42)
    c.fillStyle = i ? '#ff9ac8' : '#8fd0ff'
    c.beginPath()
    c.moveTo(w * x + sway - 5, 18)
    c.lineTo(w * x + sway + 5, 18)
    c.lineTo(w * x + sway + 17, 32)
    c.lineTo(w * x + sway - 17, 32)
    c.fill()
    disc(c, w * x + sway, 33, 6, '#fff6d8', 4)
  }
}

/** Машина над лентой: печь, мороженое, посыпка. down 0…1 — поршень, live — под ней ждёт торт. */
export function machine(c: C2, i: number, x: number, belt: number, down: number, live: boolean, t: number, name: string, flavors: string[]) {
  const col = ['#ffb04e', '#ff7ac8', '#3fd0ff'][i]
  const top = belt - 190
  const shake = down > 0 ? Math.sin(t * 70) * 1.2 : 0
  c.save()
  c.translate(x + shake, 0)
  // сопло
  const dn = down * 26
  c.fillStyle = '#b4adcc'
  c.fillRect(-6, top + 74, 12, 22 + dn)
  c.fillStyle = '#e6e2f4'
  c.fillRect(-6, top + 74, 4, 22 + dn)
  round(c, -15, top + 92 + dn, 30, 11, 4, '#8a82aa')
  c.fillStyle = col
  c.beginPath()
  c.moveTo(-10, top + 103 + dn)
  c.lineTo(10, top + 103 + dn)
  c.lineTo(5, top + 113 + dn)
  c.lineTo(-5, top + 113 + dn)
  c.fill()
  // верх: труба печи, баки со вкусами, банка посыпки
  if (i === 0) {
    round(c, 12, top - 17, 11, 21, 2, '#a59cc0')
    for (let k = 0; k < 3; k++) {
      const a = (t * 0.6 + k / 3) % 1
      c.globalAlpha = 0.45 * (1 - a)
      disc(c, 17 + Math.sin(a * 6) * 4, top - 20 - a * 26, 4 + a * 7, '#fff')
    }
    c.globalAlpha = 1
  } else if (i === 1)
    flavors.forEach((f, k) => {
      const bx = -34 + k * 17.4
      round(c, bx, top - 23, 15, 27, 5, 'rgba(255,255,255,0.55)')
      round(c, bx + 1.5, top - 15 + Math.sin(t * 2 + k) * 1.2, 12, 18, 3, f)
      round(c, bx + 1, top - 26, 13, 5, 2, '#8a82aa')
    })
  else {
    disc(c, 0, top - 8, 20, 'rgba(255,255,255,0.45)', 17)
    for (let k = 0; k < 18; k++) disc(c, Math.cos(k * 2.4 + t * 0.4) * Math.sqrt(k) * 3.8, top - 3 + Math.sin(k * 2.4) * Math.sqrt(k) * 2.4, 2.4, PARTY[k % 5])
    round(c, -9, top - 28, 18, 6, 3, '#8a82aa')
  }
  // корпус
  const g = c.createLinearGradient(-40, 0, 40, 0)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.5, '#ece6f8')
  g.addColorStop(1, '#b4a8d0')
  round(c, -40, top, 80, 76, 11)
  c.fillStyle = g
  c.fill()
  round(c, -40, top, 80, 18, 9, col)
  c.fillStyle = 'rgba(255,255,255,0.45)'
  c.fillRect(-33, top + 3, 50, 3)
  if (i === 0) {
    // окошко печи: жар
    round(c, -27, top + 37, 36, 29, 5, '#3a2038')
    glow(c, -9, top + 54, 24, '#ff9a3a', 0.75 + 0.25 * Math.sin(t * 5))
    for (const k of [44, 52, 60]) line(c, [[-24, top + k], [6, top + k]], 'rgba(255,220,160,0.55)', 1.2)
  } else if (i === 1) {
    disc(c, -9, top + 52, 15, '#fff')
    c.strokeStyle = '#ff9ac8'
    c.lineWidth = 3.5
    c.beginPath()
    for (let a = 0; a < 11; a += 0.4) c.lineTo(-9 + Math.cos(a + t * 2) * a, top + 52 + Math.sin(a + t * 2) * a)
    c.stroke()
  } else {
    round(c, -27, top + 38, 36, 27, 5, '#2a2450')
    for (let k = 0; k < 5; k++) c.fillStyle = PARTY[k], c.fillRect(-23 + k * 6, top + 61, 4, -(5 + 13 * Math.abs(Math.sin(t * 3 + k * 1.3))))
  }
  for (let k = 0; k < 3; k++) {
    const on = live ? Math.floor(t * 8) % 3 === k : Math.floor(t * 1.4) % 3 === k
    disc(c, 25, top + 42 + k * 11, 3.6, on ? '#fff6c8' : '#9a8cb8')
    if (on) glow(c, 25, top + 42 + k * 11, 13, live ? '#7aff9a' : col, 0.85)
  }
  c.fillStyle = '#4a3868'
  c.font = '700 10.5px Comfortaa, sans-serif'
  c.textAlign = 'center'
  c.fillText(name, 0, top + 31)
  c.textAlign = 'left'
  c.restore()
}

export function belt(c: C2, w: number, y: number, shift: number) {
  fillGrad(c, 0, y - 3, w, 27, [[0, '#8a82a8'], [0.18, '#5a5278'], [1, '#332c4e']])
  const off = shift % 24
  c.fillStyle = 'rgba(255,255,255,0.13)'
  for (let x = -24 + off; x < w; x += 24) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + 9, y)
    c.lineTo(x + 5, y + 9)
    c.lineTo(x - 4, y + 9)
    c.fill()
  }
  for (let x = 12; x < w; x += 34) {
    disc(c, x, y + 17, 6, '#c8c0de')
    line(c, [[x - Math.cos(shift / 6) * 4, y + 17 - Math.sin(shift / 6) * 4], [x + Math.cos(shift / 6) * 4, y + 17 + Math.sin(shift / 6) * 4]], '#6a6288', 2)
  }
}

/* ---------- память дисков: ковёр в комнате ---------- */

const rugBack: Paint = (c, w, h) => {
  // ночной паркет, поверх — ковёр с узором из 90-х
  const rnd = seeded(31)
  for (let x = 0, i = 0; x < w; x += 34, i++) {
    c.fillStyle = ['#3a2444', '#42294c', '#35203f'][i % 3]
    c.fillRect(x, 0, 33, h)
    for (let y = rnd() * 120; y < h; y += 90 + rnd() * 80) c.clearRect(x, y, 33, 1.5)
  }
  const m = 10
  round(c, m, m, w - m * 2, h - m * 2, 16, '#2b2560')
  c.save()
  c.clip()
  for (let i = 0; i < (w * h) / 5200; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const col = ['#ff7ac8', '#7ad8ff', '#ffd86a', '#a08aff', '#7ae0b0'][Math.floor(rnd() * 5)]
    c.save()
    c.translate(x, y)
    c.rotate(rnd() * TAU)
    c.globalAlpha = 0.5
    c.strokeStyle = c.fillStyle = col
    c.lineWidth = 4
    c.lineCap = c.lineJoin = 'round'
    c.beginPath()
    const k = i % 5
    if (k === 0) for (let q = 0; q < 5; q++) c.lineTo(q * 9 - 18, q % 2 ? 6 : -6)
    else if (k === 1) c.arc(0, 0, 9, 0, Math.PI)
    else if (k === 2) c.moveTo(0, -10), c.lineTo(10, 8), c.lineTo(-10, 8), c.closePath()
    else if (k === 3) for (let q = -18; q <= 18; q += 2) c.lineTo(q, Math.sin(q / 3.4) * 5)
    if (k === 4) for (let q = 0; q < 6; q++) disc(c, (q % 3) * 8 - 8, Math.floor(q / 3) * 8 - 4, 2, col)
    else c.stroke()
    c.restore()
  }
  c.restore()
  c.strokeStyle = '#ff9ad0'
  c.lineWidth = 3
  round(c, m + 5, m + 5, w - m * 2 - 10, h - m * 2 - 10, 12)
  c.stroke()
  // бахрома
  for (let x = m + 8; x < w - m; x += 7) line(c, [[x, h - m], [x + 1, h - 1]], '#e8d8f4', 2), line(c, [[x, m], [x - 1, 1]], '#e8d8f4', 2)
}

/** Мелочи на полу у краёв ковра: геймпад, кассета, банка, носки. */
const padToy = (c: C2) => {
  c.fillStyle = 'rgba(10,4,30,0.4)'
  disc(c, 4, 8, 50, 'rgba(10,4,30,0.35)', 24)
  c.fillStyle = '#4a4560'
  c.beginPath()
  c.roundRect(-44, -20, 88, 32, 15)
  c.fill()
  for (const s of [-1, 1]) {
    c.save()
    c.translate(s * 34, 10)
    c.rotate(s * -0.35)
    round(c, -10, -16, 20, 42, 10, '#4a4560')
    c.restore()
  }
  c.fillStyle = 'rgba(255,255,255,0.16)'
  c.fillRect(-34, -18, 68, 3)
  round(c, -33, -9, 5, 15, 1.5, '#25213a')
  round(c, -38, -4, 15, 5, 1.5, '#25213a')
  for (const [dx, dy, col] of [[30, -9, '#3fd08a'], [37, -2, '#ff5a5a'], [30, 5, '#9aa6ff'], [23, -2, '#ff7ac8']] as [number, number, string][]) disc(c, dx, dy, 3.2, col)
  for (const d of [-14, 14]) disc(c, d, 9, 8, '#25213a'), disc(c, d, 7.5, 6, '#6a6486')
}
const tape = (c: C2, col: string) => {
  disc(c, 4, 6, 34, 'rgba(10,4,30,0.35)', 20)
  round(c, -32, -20, 64, 40, 5, col)
  round(c, -26, -15, 52, 22, 3, '#fff6e6')
  line(c, [[-21, -10], [16, -10]], '#ff7ac8', 2)
  round(c, -17, -5, 34, 11, 5, '#3a3458')
  disc(c, -10, 0.5, 4, '#fff')
  disc(c, 10, 0.5, 4, '#fff')
}
const canTop = (c: C2) => {
  disc(c, 5, 6, 23, 'rgba(10,4,30,0.4)')
  disc(c, 0, 0, 22, '#3fb870')
  disc(c, 0, 0, 19, '#e4e8f2')
  disc(c, 0, 0, 16, '#b4bacc')
  disc(c, 0, 6, 5, '#2a2440', 6)
  c.strokeStyle = '#f6f8ff'
  c.lineWidth = 3
  c.beginPath()
  c.ellipse(0, -5, 4.5, 6, 0, 0, TAU)
  c.stroke()
}
export function rug(c: C2, w: number, h: number, t: number, found: number, sparks: Sparks) {
  c.drawImage(
    paint('rug', w, h, (g, ww, hh) => {
      rugBack(g, ww, hh)
      const put = (x: number, y: number, a: number, k: number, f: (q: C2) => void) => (g.save(), g.translate(x, y), g.rotate(a), g.scale(k, k), f(g), g.restore())
      put(ww * 0.86, hh * 0.045 + 14, 0.35, 0.95, padToy)
      put(ww * 0.1, hh * 0.05 + 8, -0.4, 0.95, (q) => tape(q, '#7a6ad8'))
      put(ww * 0.07, hh * 0.955 - 8, 0.2, 1, canTop)
      put(ww * 0.9, hh * 0.96 - 12, -0.25, 0.95, (q) => tape(q, '#ff8ab8'))
      const v = g.createRadialGradient(ww / 2, hh / 2, hh * 0.2, ww / 2, hh / 2, hh * 0.75)
      v.addColorStop(0, 'rgba(14,6,36,0)')
      v.addColorStop(1, 'rgba(14,6,36,0.75)')
      g.fillStyle = v
      g.fillRect(0, 0, ww, hh)
    }),
    0, 0, w, h,
  )
  // отсветы телевизора бегают по ковру; с каждой найденной парой — теплее
  const cols = ['#7ab0ff', '#ff8ad0', '#8affd0']
  const k = Math.floor(t * 0.7) % 3
  glow(c, w * 0.5 + Math.sin(t * 0.6) * w * 0.2, h * 0.1, h * 0.6, cols[k], 0.13 + 0.05 * Math.sin(t * 9))
  glow(c, w * 0.5, h, h * 0.5, '#ffc070', found * 0.05)
  if (found >= 6 && Math.random() < 0.2) sparks.burst(Math.random() * w, h * 0.2, PARTY, 10, 160, true)
}

/* ---------- кран: зал позади автомата ---------- */

/** Фон зала игровых автоматов: ряды светящихся экранов, вывески, ковёр. Далёкий план — мягкий, без мелких линий. */
export const hallBack: Paint = (c, w, h) => {
  fillGrad(c, 0, 0, w, h, [[0, '#140a2c'], [0.55, '#3b1c5c'], [1, '#1a0d30']])
  const rnd = seeded(13)
  for (let i = 0; i < 12; i++) {
    const x = (i + 0.5) * (w / 12)
    const col = PARTY[i % 5]
    const top = h * (0.4 + rnd() * 0.05)
    round(c, x - w / 27, top, w / 13.5, h * 0.42, 8, '#1a1030')
    round(c, x - w / 32, top + 7, w / 16, h * 0.045, 4, col)
    round(c, x - w / 34, top + h * 0.075, w / 17, h * 0.12, 4, '#0e1430')
    const g = c.createRadialGradient(x, top + h * 0.13, 0, x, top + h * 0.13, w / 12)
    g.addColorStop(0, col + 'aa')
    g.addColorStop(1, col + '00')
    c.fillStyle = g
    c.fillRect(x - w / 12, top - h * 0.04, w / 6, h * 0.34)
    round(c, x - w / 28, top + h * 0.21, w / 14, h * 0.03, 3, '#4a3870')
    for (let k = 0; k < 4; k++) disc(c, x - w / 48 + k * (w / 72), top + h * 0.22, 3, PARTY[(i + k) % 5])
  }
  neon(c, 'GAME ZONE', w * 0.17, h * 0.3, h * 0.055, '#ff5ab4')
  neon(c, 'WIN!', w * 0.42, h * 0.352, h * 0.06, '#ff5ab4')
  neon(c, 'PRIZES', w * 0.565, h * 0.352, h * 0.05, '#3fe0ff')
  neon(c, 'PLAY', w * 0.83, h * 0.3, h * 0.055, '#ffd84a')
  fillGrad(c, 0, h * 0.82, w, h * 0.18, [[0, '#2a1650'], [1, '#120824']])
  for (let i = 0; i < 90; i++) disc(c, rnd() * w, h * (0.83 + rnd() * 0.17), 3 + rnd() * 5, PARTY[i % 5] + '66', 2)
}

export { PARTY }
