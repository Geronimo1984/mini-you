// варианты иконки mini-you, третья серия: только предметы игры. window.__png(n) — рисунок 1024 × 1024
const N = 1024
type G = CanvasRenderingContext2D
const canvas = (w = N, h = w) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}
const radial = (g: G, x: number, y: number, r: number, stops: [number, string][], sy = 1) => {
  g.save()
  g.translate(x, y)
  g.scale(1, sy)
  const q = g.createRadialGradient(0, 0, 0, 0, 0, r)
  for (const [k, c] of stops) q.addColorStop(k, c)
  g.fillStyle = q
  g.fillRect(-r, -r, r * 2, r * 2)
  g.restore()
}
const linear = (g: G, y0: number, y1: number, stops: [number, string][]) => {
  const q = g.createLinearGradient(0, y0, 0, y1)
  for (const [k, c] of stops) q.addColorStop(k, c)
  return q
}
/** Кадр главной комнаты из самой игры (без интерфейса). */
async function room() {
  const f = document.createElement('iframe')
  f.src = '/'
  document.body.append(f)
  const w = () => f.contentWindow as any
  for (let i = 0; i < 40 && !w()?.__room; i++) await new Promise((k) => setTimeout(k, 500))
  await new Promise((k) => setTimeout(k, 5000))
  // надпись «подарок ждёт» и искры — спрайты: в иконке не нужны
  w().__room?.scene.traverse((o: any) => { if (o.isSprite || o.isPoints) o.material.visible = false })
  await new Promise((k) => setTimeout(k, 400))
  const [cv, g] = canvas(1000)
  await new Promise<void>((done) => w().requestAnimationFrame(() => w().requestAnimationFrame(() => {
    const all = [...f.contentDocument!.querySelectorAll('canvas')].filter((x) => x.width > 400).sort((a, b) => b.width - a.width)
    ;(window as any).__cv = all.map((x) => x.width + 'x' + x.height)
    if (all[0]) g.drawImage(all[0], 0, 0, 1000, 1000)
    done()
  })))
  f.remove()
  return cv
}

type Key = 'x' | 'o' | 'tri' | 'sq'
const PAD: Record<Key, string> = { x: '#9aa6ff', o: '#ff5a5a', tri: '#3fd08a', sq: '#ff7ac8' } // src/hud/Pad.tsx
const sign = (g: G, k: Key, x: number, y: number, s: number) => {
  g.beginPath()
  if (k === 'x') (g.moveTo(x - s * 0.8, y - s * 0.8), g.lineTo(x + s * 0.8, y + s * 0.8), g.moveTo(x + s * 0.8, y - s * 0.8), g.lineTo(x - s * 0.8, y + s * 0.8))
  if (k === 'o') g.arc(x, y, s, 0, 7)
  if (k === 'sq') g.rect(x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7)
  if (k === 'tri') (g.moveTo(x, y - s), g.lineTo(x + s, y + s * 0.75), g.lineTo(x - s, y + s * 0.75), g.closePath())
}
/** Знак кнопки из светящегося воска: толстая мягкая линия, объём и блик. */
const wax = (g: G, k: Key, x: number, y: number, s: number, w: number, rot = 0) => {
  g.save()
  g.translate(x, y)
  g.rotate(rot)
  g.lineCap = g.lineJoin = 'round'
  for (const [width, col, blur] of [[w, PAD[k], w * 1.3], [w * 0.62, '#ffffff55', 0], [w * 0.2, '#ffffffcc', 0]] as const) {
    g.lineWidth = width
    g.strokeStyle = col
    g.shadowColor = PAD[k]
    g.shadowBlur = blur
    g.save()
    if (width < w) g.translate(-w * 0.09, -w * 0.11)
    sign(g, k, 0, 0, s)
    g.stroke()
    g.restore()
  }
  g.restore()
}
/** Ночная стена с полосами света от жалюзи — как в главной комнате. */
const nightWall = (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#120a34'], [0.6, '#1d1050'], [1, '#07040f']])
  g.fillRect(0, 0, N, N)
  g.save()
  g.transform(1, 0.12, 0, 1, 0, -60)
  g.filter = 'blur(9px)'
  for (let i = 0; i < 9; i++) {
    const q = g.createLinearGradient(0, 0, N, 0)
    q.addColorStop(0, '#8a78ffcc')
    q.addColorStop(0.55, '#6a50f077')
    q.addColorStop(1, '#4a30c000')
    g.fillStyle = q
    g.fillRect(-20, 40 + i * 112, N, 44)
  }
  g.restore()
}
const chrome: [number, string][] = [[0, '#2a2c44'], [0.18, '#e8ecff'], [0.34, '#8a90b8'], [0.55, '#f6f8ff'], [0.75, '#5a5e84'], [1, '#1a1b2e']]
const across = (g: G, x0: number, x1: number, stops: [number, string][]) => {
  const q = g.createLinearGradient(x0, 0, x1, 0)
  for (const [k, c] of stops) q.addColorStop(k, c)
  return q
}

let scene: HTMLCanvasElement // кадр комнаты с лавой на экране телевизора
const X = 0.285, Y = 0.175, K = 0.5
const tv = async (g: G) => {
  const frame = await room()
  const at = (x: number, y: number) => [((x - X) / K) * N, ((y - Y) / K) * N] as const
  g.imageSmoothingQuality = 'high'
  g.filter = 'brightness(1.75) saturate(1.15)'
  g.drawImage(frame, X * 1000, Y * 1000, K * 1000, K * 1000, 0, 0, N, N)
  g.filter = 'none'
  const p = [at(0.441, 0.366), at(0.651, 0.359), at(0.652, 0.535), at(0.437, 0.528)]
  const [cx, cy] = at(0.545, 0.447)
  g.save()
  g.beginPath()
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.clip()
  g.fillStyle = '#080f4a'
  g.fillRect(0, 0, N, N)
  radial(g, cx, cy, 290, [[0, '#5f8cff'], [0.6, '#2440c8'], [1, '#080f4a00']])
  wax(g, 'tri', cx, cy - 92, 34, 21); wax(g, 'sq', cx - 98, cy, 32, 21); wax(g, 'o', cx + 98, cy, 34, 21); wax(g, 'x', cx, cy + 92, 34, 21)
  g.fillStyle = '#00083030'
  for (let y = 0; y < N; y += 10) g.fillRect(0, y, N, 4)
  g.restore()
  g.globalCompositeOperation = 'screen'
  radial(g, cx, cy, 560, [[0, '#4a70ff66'], [1, '#1030a000']])
  g.globalCompositeOperation = 'source-over'
  const [cv, k] = canvas()
  k.drawImage(g.canvas, 0, 0)
  scene = cv
}
const lamp = async (g: G) => {
  nightWall(g)
  radial(g, 512, 470, 520, [[0, '#b06affcc'], [0.5, '#7a3af055'], [1, '#4a20c000']])
  const glass = new Path2D('M 400 150 L 624 150 Q 742 480 722 742 L 302 742 Q 282 480 400 150 Z')
  g.save()
  g.shadowColor = '#c07aff'; g.shadowBlur = 90
  g.fillStyle = linear(g, 150, 742, [[0, '#3a1a9a'], [0.55, '#7a2ae0'], [1, '#ff7ad0']])
  g.fill(glass)
  g.restore()
  g.save()
  g.clip(glass)
  radial(g, 512, 760, 420, [[0, '#ffd0f0ee'], [0.5, '#ff7ad088'], [1, '#ff7ad000']])
  // воск лампы — знаки кнопок геймпада
  wax(g, 'tri', 512, 262, 48, 36, 0.12)
  wax(g, 'o', 448, 418, 54, 38)
  wax(g, 'sq', 588, 520, 54, 38, 0.25)
  wax(g, 'x', 440, 632, 54, 40, 0.1)
  g.fillStyle = across(g, 280, 744, [[0, '#0a042acc'], [0.16, '#0a042a00'], [0.84, '#0a042a00'], [1, '#0a042acc']])
  g.fillRect(0, 0, N, N)
  g.filter = 'blur(7px)'
  g.fillStyle = '#ffffff66'
  g.fill(new Path2D('M 420 175 L 452 175 Q 372 470 366 720 L 334 720 Q 330 470 420 175 Z'))
  g.restore()
  g.fillStyle = across(g, 400, 624, chrome)
  g.fill(new Path2D('M 396 156 L 440 52 Q 446 38 462 38 L 562 38 Q 578 38 584 52 L 628 156 Z'))
  g.fillStyle = across(g, 290, 734, chrome)
  g.fill(new Path2D('M 296 736 L 728 736 Q 700 830 626 862 Q 690 900 744 1030 L 280 1030 Q 334 900 398 862 Q 324 830 296 736 Z'))
}
const pad = async (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#23285c'], [1, '#070818']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 512, 600, [[0, '#5a6ae0aa'], [1, '#2a30a000']])
  for (const [k, x, y] of [['tri', 512, 262], ['sq', 262, 512], ['o', 762, 512], ['x', 512, 762]] as [Key, number, number][]) {
    const R = 168
    g.save()
    g.shadowColor = PAD[k]; g.shadowBlur = 70
    g.fillStyle = '#101222'
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fill()
    g.restore()
    g.save()
    g.beginPath(); g.arc(x, y, R, 0, 7); g.clip()
    g.fillStyle = linear(g, y - R, y + R, [[0, '#4a4d68'], [0.45, '#1c1e30'], [1, '#0a0b16']])
    g.fillRect(x - R, y - R, R * 2, R * 2)
    radial(g, x, y + R, R * 1.25, [[0, PAD[k] + 'cc'], [1, PAD[k] + '00']])
    wax(g, k, x, y + 6, 62, 30)
    g.fillStyle = linear(g, y - R, y + 10, [[0, '#ffffffa8'], [1, '#ffffff08']])
    g.beginPath(); g.ellipse(x, y - R * 0.5, R * 0.78, R * 0.44, 0, 0, 7); g.fill()
    g.restore()
    g.lineWidth = 7
    g.strokeStyle = linear(g, y - R, y + R, [[0, '#c4c8e8'], [1, '#20223a']])
    g.beginPath(); g.arc(x, y, R - 3, 0, 7); g.stroke()
  }
}
const card = async (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#0a1850'], [0.6, '#1a48c0'], [1, '#050a26']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 520, 600, [[0, '#8ac8ffcc'], [0.5, '#3a7af055'], [1, '#1a40b000']])
  g.save()
  g.translate(512, 512)
  g.rotate(-0.1)
  const body = new Path2D('M -285 -400 Q -285 -430 -255 -430 L 255 -430 Q 285 -430 285 -400 L 285 330 L 215 430 L -215 430 L -285 330 Z')
  g.save()
  g.shadowColor = '#000c'; g.shadowBlur = 60; g.shadowOffsetY = 34
  g.fillStyle = linear(g, -430, 430, [[0, '#3c3f58'], [0.5, '#1c1e30'], [1, '#0c0d18']])
  g.fill(body)
  g.restore()
  g.lineWidth = 6
  g.strokeStyle = linear(g, -430, 430, [[0, '#aab4e8'], [0.4, '#4a5080'], [1, '#1a1c30']])
  g.stroke(body)
  // окошко карты — внутри сохранена вся комната
  const win = new Path2D()
  win.roundRect(-225, -365, 450, 450, 34)
  g.save()
  g.clip(win)
  g.drawImage(scene, 90, 60, 860, 860, -225, -365, 450, 450)
  g.fillStyle = '#ffffff22'
  g.fill(new Path2D('M -225 -365 L 90 -365 L -110 85 L -225 85 Z'))
  g.restore()
  g.lineWidth = 9; g.strokeStyle = '#05060e'; g.stroke(win)
  g.lineWidth = 3; g.strokeStyle = '#8ab4ff88'; g.stroke(win)
  ;(['tri', 'o', 'x', 'sq'] as Key[]).forEach((k, i) => wax(g, k, -150 + i * 100, 185, 24, 12))
  g.fillStyle = '#05060e'
  for (let i = 0; i < 8; i++) { g.beginPath(); g.roundRect(-176 + i * 46, 300, 28, 92, 8); g.fill() }
  g.fillStyle = linear(g, 306, 386, [[0, '#ffe08a'], [1, '#a86a10']])
  for (let i = 0; i < 8; i++) { g.beginPath(); g.roundRect(-171 + i * 46, 306, 18, 80, 5); g.fill() }
  g.restore()
}
const disc = async (g: G) => {
  nightWall(g)
  const R = 420, c = 512
  g.save()
  g.shadowColor = '#8a6aff'; g.shadowBlur = 90
  g.fillStyle = '#9aa0d0'
  g.beginPath(); g.arc(c, c, R, 0, 7); g.fill()
  g.restore()
  g.save()
  g.beginPath(); g.arc(c, c, R, 0, 7); g.clip()
  g.fillStyle = linear(g, c - R, c + R, [[0, '#3a48b8'], [1, '#141a5a']])
  g.fillRect(0, 0, N, N)
  // радуга диска цветами кнопок
  const q = g.createConicGradient(-0.5, c, c)
  const rainbow = ['#2a38b000', '#3fd08a', '#8af0ff', '#9aa6ff', '#2a38b000', '#2a38b000', '#ff7ac8', '#ff5a5a', '#ffd86a', '#2a38b000', '#2a38b000', '#9aa6ff', '#ffffff', '#ff7ac8', '#2a38b000']
  rainbow.forEach((x, i) => q.addColorStop(i / (rainbow.length - 1), x))
  g.filter = 'blur(10px)'
  g.fillStyle = q
  g.fillRect(0, 0, N, N)
  g.filter = 'none'
  g.strokeStyle = '#ffffff14'
  g.lineWidth = 2
  for (let k = 170; k < R; k += 9) { g.beginPath(); g.arc(c, c, k, 0, 7); g.stroke() }
  g.restore()
  g.lineWidth = 8; g.strokeStyle = '#e4e8ffcc'
  g.beginPath(); g.arc(c, c, R - 4, 0, 7); g.stroke()
  // середина диска — экран с кнопкой ✕, с которой начинается игра
  g.fillStyle = '#c8ccec'; g.beginPath(); g.arc(c, c, 158, 0, 7); g.fill()
  g.fillStyle = linear(g, c - 140, c + 140, [[0, '#3a3e60'], [0.5, '#14162a'], [1, '#080916']])
  g.beginPath(); g.arc(c, c, 142, 0, 7); g.fill()
  wax(g, 'x', c, c, 58, 30)
}
const crystal = async (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#080a2c'], [0.55, '#22106a'], [1, '#05030f']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 512, 560, [[0, '#a070ffdd'], [0.5, '#5a3ae066'], [1, '#2a10a000']])
  const T = [512, 50], B = [512, 974], P = [[196, 500], [400, 566], [650, 566], [828, 500]]
  const hull = new Path2D('M 512 50 L 828 500 L 512 974 L 196 500 Z')
  g.save()
  g.shadowColor = '#b48aff'; g.shadowBlur = 80
  g.fillStyle = '#1a0f50'
  g.fill(hull)
  g.restore()
  // каждая грань преломляет комнату по-своему
  const facet = (a: number[], b: number[], c: number[], dx: number, dy: number, k: number, light: string) => {
    g.save()
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.clip()
    g.drawImage(scene, dx, dy, N * k, N * k)
    g.fillStyle = light
    g.fillRect(0, 0, N, N)
    g.restore()
  }
  facet(T, P[0], P[1], -40, 40, 1.1, '#c8b4ff40')
  facet(T, P[1], P[2], 0, 10, 1, '#ffffff14')
  facet(T, P[2], P[3], -120, 60, 1.1, '#1a0a5a66')
  facet(B, P[0], P[1], 90, 170, 0.9, '#0a044a55')
  facet(B, P[1], P[2], 0, -70, 1.05, '#ff8ad022')
  facet(B, P[2], P[3], -60, 150, 0.95, '#05023088')
  g.lineJoin = 'round'
  g.strokeStyle = '#f0e8ffdd'
  g.lineWidth = 7
  g.shadowColor = '#c8a8ff'; g.shadowBlur = 20
  g.beginPath()
  for (const p of P) (g.moveTo(T[0], T[1]), g.lineTo(p[0], p[1]), g.lineTo(B[0], B[1]))
  P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])))
  g.stroke()
}
// --- четвёртая серия: кристалл (6) и стеклянные кнопки (3) вместе ---
const deep = (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#161a52'], [0.55, '#2a1674'], [1, '#05040f']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 512, 580, [[0, '#8a70ffcc'], [0.5, '#4a38d055'], [1, '#2010a000']])
}
/** Кристалл чёрного стекла: x, y — середина, w, h — размеры; tint — цвета свечения граней (верх: 3, низ: 3). */
const gem = (g: G, x: number, y: number, w: number, h: number, tint: string[], glow: string, line: number, inside?: (g: G) => void) => {
  const at = (u: number, v: number) => [x + (u * w) / 2, y + (v * h) / 2]
  const T = at(0, -1), B = at(0, 1), P = [at(-1, -0.03), at(-0.36, 0.11), at(0.44, 0.11), at(1, -0.03)]
  const path = (...p: number[][]) => {
    g.beginPath()
    p.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b)))
    g.closePath()
  }
  g.save()
  g.shadowColor = glow; g.shadowBlur = 90
  g.fillStyle = '#0a0b18'
  path(T, P[3], B, P[0]); g.fill(); g.fill()
  g.restore()
  const faces = [[T, P[0], P[1]], [T, P[1], P[2]], [T, P[2], P[3]], [B, P[0], P[1]], [B, P[1], P[2]], [B, P[2], P[3]]]
  const shade: [string, string][] = [['#4c5074', '#14162a'], ['#6a6e96', '#1c1e36'], ['#2a2c48', '#0a0b18'], ['#1a1c32', '#07080f'], ['#262846', '#0a0b16'], ['#101122', '#05060c']]
  faces.forEach((f, k) => {
    g.save()
    path(...f); g.clip()
    const up = k < 3
    g.fillStyle = up ? linear(g, T[1], P[1][1], [[0, shade[k][0]], [1, shade[k][1]]]) : linear(g, P[0][1], B[1], [[0, shade[k][0]], [1, shade[k][1]]])
    g.fillRect(x - w, y - h, w * 2, h * 2)
    const cx = (f[0][0] + f[1][0] + f[2][0]) / 3, cy = (f[1][1] + f[2][1]) / 2
    radial(g, cx, cy, h * 0.36, [[0, tint[k] + 'dd'], [0.6, tint[k] + '44'], [1, tint[k] + '00']])
    g.restore()
  })
  if (inside) {
    g.save()
    path(T, P[3], B, P[0]); g.clip()
    inside(g)
    g.restore()
  }
  // блик по левой верхней грани
  g.save()
  path(T, P[0], P[1]); g.clip()
  g.fillStyle = linear(g, T[1], P[1][1], [[0, '#ffffff99'], [0.7, '#ffffff10']])
  path(T, at(-0.86, -0.1), at(-0.5, -0.02)); g.fill()
  g.restore()
  g.save()
  g.lineJoin = 'round'
  g.lineWidth = line
  g.strokeStyle = linear(g, T[1], B[1], [[0, '#ffffffee'], [0.5, '#d8d4ffbb'], [1, '#8a80d0aa']])
  g.shadowColor = glow; g.shadowBlur = line * 3
  path(T, P[3], B, P[0]); g.stroke()
  g.lineWidth = line * 0.6
  g.beginPath()
  for (const p of [P[1], P[2]]) (g.moveTo(T[0], T[1]), g.lineTo(p[0], p[1]), g.lineTo(B[0], B[1]))
  P.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])))
  g.stroke()
  g.restore()
}
/** 1. Кристалл из стекла кнопок, внутри четыре знака. */
const gemSigns = async (g: G) => {
  await tv(g) // заодно готовит кадр комнаты для варианта 3
  deep(g)
  gem(g, 512, 512, 760, 960, [PAD.sq, PAD.tri, PAD.o, PAD.sq, PAD.x, PAD.o], '#9a80ff', 9, (k) => {
    wax(k, 'tri', 520, 330, 66, 34)
    wax(k, 'sq', 282, 512, 46, 28)
    wax(k, 'o', 762, 512, 48, 28)
    wax(k, 'x', 520, 690, 62, 34)
  })
}
/** 2. Четыре кнопки, посередине кристалл. */
const padGem = async (g: G) => {
  await pad(g)
  gem(g, 512, 512, 190, 250, ['#ffffff', '#c8b4ff', '#9aa6ff', '#ff7ac8', '#c8b4ff', '#9aa6ff'], '#d8c8ff', 6)
}
/** 3. Кристалл с комнатой: светлее, комната целиком на передних гранях. */
const gemRoom = async (g: G) => {
  deep(g)
  gem(g, 512, 512, 780, 970, ['#8a78ff', '#9aa6ff', '#ff7ac8', '#8a78ff', '#ff9a5a', '#ff5a5a'], '#b48aff', 9, (k) => {
    k.globalAlpha = 0.94
    k.filter = 'brightness(1.15) saturate(1.1)'
    k.drawImage(scene, 60, 70, 900, 900)
    k.filter = 'none'
    k.globalAlpha = 1
    // боковые грани темнее, верх блестит — объём
    for (const [pts, col] of [['M 512 27 L 122 497 L 372 565 Z', '#b0a0ff38'], ['M 512 27 L 684 565 L 902 497 Z', '#0a043a88'], ['M 512 997 L 122 497 L 372 565 Z', '#0a043a66'], ['M 512 997 L 684 565 L 902 497 Z', '#05021faa']] as const) {
      k.fillStyle = col
      k.fill(new Path2D(pts))
    }
  })
}
/** 4. Кнопки сами стали кристаллами. */
const fourGems = async (g: G) => {
  deep(g)
  for (const [k, x, y] of [['tri', 512, 254], ['sq', 268, 512], ['o', 756, 512], ['x', 512, 770]] as [Key, number, number][]) {
    const c = PAD[k]
    gem(g, x, y, 330, 420, [c, c, c, c, c, c], c, 6, (q) => wax(q, k, x + 6, y + 8, 50, 26))
  }
}
const full: HTMLCanvasElement[] = []
;(window as any).__png = (n: number) => full[n - 1].toDataURL('image/png')
for (const [i, draw] of [gemSigns, padGem, gemRoom, fourGems].entries()) {
  const cell = document.createElement('div')
  cell.className = 'c'
  document.getElementById('g')!.append(cell)
  const [big, g] = canvas()
  big.className = 'big'
  g.beginPath(); g.roundRect(0, 0, N, N, N * 0.225); g.clip()
  try { await draw(g) } catch (e) { cell.append(String(e)) }
  full.push(big)
  const cap = document.createElement('div')
  cap.append(String(i + 1))
  for (const [cls, px] of [['sm', 96], ['sm xs', 48]] as const) {
    const [sm, sg] = canvas(px)
    sm.className = cls
    sg.imageSmoothingQuality = 'high'
    sg.drawImage(big, 0, 0, px, px)
    cap.append(sm)
  }
  cell.append(big, cap)
}
document.title = 'готово'
