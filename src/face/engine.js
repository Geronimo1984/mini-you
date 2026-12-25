// @ts-nocheck
// Герой по фото: найти лицо → вылепить голову → нарисовать кожу и волосы → снять слепок для хранения.
// Грузится отдельным куском, только когда открыто создание по фото (ui — PhotoHero.tsx, хранение — saved.ts).
import * as THREE from 'three'
import { marker, shot, release, releaseMarker, releaseRenderer } from './core.js'
import { fit, SKIN } from './fit.js'
import { paint, med, patch, px } from './paint.js'
import { cullWig } from './wig.js'
import { judge } from './judge'

export { release }

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
/** Дать экрану перерисоваться: лепка идёт в основном потоке. */
const breathe = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))

const SIZE = 1000 // сторона вырезанного лица, точки

/** Фото любого размера → квадрат с лицом, оценка и замечания; null — лица нет. */
export async function preparePhoto(file) {
  const url = URL.createObjectURL(file)
  const big = new Image()
  big.src = url
  try {
    await big.decode() // поворот из камеры браузер учитывает сам
  } catch {
    throw new Error('format')
  } finally {
    URL.revokeObjectURL(url)
  }
  const W = big.naturalWidth
  const H = big.naturalHeight
  const K = await marker()
  await breathe()
  const k = Math.min(1, 1200 / Math.max(W, H))
  const small = canvas(Math.round(W * k), Math.round(H * k))
  small.getContext('2d').drawImage(big, 0, 0, small.width, small.height)
  const all = K.detect(small).faceLandmarks
  let found = biggest(all)
  let at = found && { x: 0, y: 0, w: W, h: H }
  // лицо мелкое — ищем по частям кадра
  if (!found)
    out: for (const f of [0.75, 0.5])
      for (let y = 0; y <= 1; y += 0.5)
        for (let x = 0; x <= 1; x += 0.25) {
          const s = Math.min(W, H) * f
          const c = canvas(800, 800)
          const p = { x: x * (W - s), y: y * (H - s), w: s, h: s }
          c.getContext('2d').drawImage(big, p.x, p.y, s, s, 0, 0, 800, 800)
          await breathe()
          found = biggest(K.detect(c).faceLandmarks)
          if (found) {
            at = p
            break out
          }
        }
  if (!found) return null
  const xs = found.map((p) => at.x + p.x * at.w)
  const ys = found.map((p) => at.y + p.y * at.h)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const face = y1 - y0
  const S = face * 2.4
  const crop = canvas(SIZE, SIZE)
  const g = crop.getContext('2d', { willReadFrequently: true })
  g.fillStyle = '#777'
  g.fillRect(0, 0, SIZE, SIZE)
  g.imageSmoothingQuality = 'high'
  g.drawImage(big, (x0 + x1) / 2 - S / 2, (y0 + y1) / 2 - face * 0.12 - S / 2, S, S, 0, 0, SIZE, SIZE)
  const r = K.detect(crop)
  // в вырезанном квадрате тоже может быть сосед — нужное лицо всегда посередине
  const n = r.faceLandmarks.indexOf(biggest(r.faceLandmarks))
  if (n < 0) return null
  // соседнее лицо считается, если оно не мельче 40% нашего: случайный прохожий вдали не мешает
  const people = all.filter((f) => sizeOf(f) > sizeOf(biggest(all)) * 0.4).length
  const q = measure(crop, r, n, face, people)
  if (import.meta.env.DEV) console.info('face photo', JSON.stringify(q))
  return { crop, ...judge(q), q }
}

const sizeOf = (L) => Math.max(...L.map((p) => p.y)) - Math.min(...L.map((p) => p.y))
const biggest = (list) => list.reduce((a, b) => (!a || sizeOf(b) > sizeOf(a) ? b : a), undefined)

/** Измерить фото: поворот, свет, тени, резкость, глаза и рот. */
function measure(crop, r, n, face, people) {
  const D = px(crop)
  const L = r.faceLandmarks[n]
  const lum = (i, rad) => {
    const c = patch(D, L[i].x * SIZE, L[i].y * SIZE, rad)
    return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
  }
  const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().fromArray(r.facialTransformationMatrixes[n].data), 'YXZ')
  const cm = (Math.abs(L[454].x - L[234].x) * SIZE) / 14.3 // точек на сантиметр лица
  const rad = Math.max(2, Math.round(cm * 0.25))
  const skin = med(SKIN.map((i) => lum(i, 5)))
  const bridge = Math.min(...[168, 6, 197].map((i) => lum(i, Math.max(1, Math.round(cm * 0.08))))) / skin
  const sides = Math.max(...[[50, 280], [205, 425], [108, 337], [117, 346]].map(([a, b]) => Math.abs(Math.log(lum(a, rad) / lum(b, rad)))))
  const deg = (v) => Math.round(v * 57.3)
  const shape = (name) => r.faceBlendshapes[n].categories.find((c) => c.categoryName === name).score
  return {
    yaw: deg(e.y),
    pitch: deg(e.x),
    light: +skin.toFixed(3),
    bridge: +bridge.toFixed(2),
    sides: +sides.toFixed(2),
    face: Math.round(face),
    people,
    ...shadows(D, crop, L),
    sharp: sharpness(crop, L),
    blink: +Math.max(shape('eyeBlinkLeft'), shape('eyeBlinkRight')).toFixed(2),
    jaw: +shape('jawOpen').toFixed(2),
  }
}

/** Лицо в сером, side × side; уменьшаем вдвое за шаг — иначе браузер пропускает точки и добавляет ложную резкость. */
function grey(crop, L, side) {
  const xs = L.map((p) => p.x * SIZE)
  const ys = L.map((p) => p.y * SIZE)
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)]
  const s = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0)
  let src = crop
  let k = 1
  while (s * k > side * 2) {
    k /= 2
    const h = canvas(Math.round(SIZE * k), Math.round(SIZE * k))
    h.getContext('2d').drawImage(src, 0, 0, h.width, h.height)
    src = h
  }
  const c = canvas(side, side)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, x0 * k, y0 * k, s * k, s * k, 0, 0, side, side)
  const d = g.getImageData(0, 0, side, side).data
  const v = new Float32Array(side * side)
  for (let i = 0; i < v.length; i++) v[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]
  return { v, at: (p) => [((p.x * SIZE - x0) / s) * side, ((p.y * SIZE - y0) / s) * side] }
}
const part = (list, f) => list.sort((a, b) => a - b)[Math.floor((list.length - 1) * f)] ?? 0

/** Резкость у глаз: там всегда есть мелкие детали. Перепад соседних точек к размаху яркости — от света не зависит. */
function sharpness(crop, L) {
  const side = 160
  const { v, at } = grey(crop, L, side)
  let best = 0
  for (const [a, b] of [[33, 133], [362, 263]]) {
    const [ax, ay] = at(L[a])
    const [bx, by] = at(L[b])
    const [cx, cy, w] = [(ax + bx) / 2, (ay + by) / 2, Math.hypot(bx - ax, by - ay) * 0.75]
    const edge = []
    const tone = []
    for (let y = Math.max(1, Math.round(cy - w * 0.6)); y < Math.min(side - 1, cy + w * 0.6); y++)
      for (let x = Math.max(1, Math.round(cx - w)); x < Math.min(side - 1, cx + w); x++) {
        const k = y * side + x
        edge.push(Math.abs(4 * v[k] - v[k - 1] - v[k + 1] - v[k - side] - v[k + side]))
        tone.push(v[k])
      }
    best = Math.max(best, part(edge, 0.95) / (part(tone, 0.95) - part(tone, 0.05) + 8))
  }
  return +best.toFixed(3)
}

// щека с каждой стороны — контур по точкам лица; рядом — бок носа и середина щеки
const CHEEKS = [
  { ring: [117, 118, 101, 36, 205, 187, 147, 123], nose: [198, 129], mid: 50 },
  { ring: [346, 347, 330, 266, 425, 411, 376, 352], nose: [420, 358], mid: 280 },
]

/** Жёсткие тени: cast — бок носа намного темнее щеки рядом (солнце сбоку), edge — резкая граница света на щеке. */
function shadows(D, crop, L) {
  const dark = (i) => {
    const c = patch(D, L[i].x * SIZE, L[i].y * SIZE, 8)
    return Math.log(0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] + 0.002)
  }
  const cast = Math.max(...CHEEKS.map((c) => dark(c.mid) - (dark(c.nose[0]) + dark(c.nose[1])) / 2))
  const side = 96
  const { v, at } = grey(crop, L, side)
  const l = (k) => Math.log(v[k] + 6)
  const edge = CHEEKS.map(({ ring }) => {
    const P = ring.map((i) => at(L[i]))
    const inside = (x, y) => {
      let on = false
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[j][1] > y !== P[i][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) on = !on
      return on
    }
    const steps = []
    for (let y = 1; y < side - 1; y++)
      for (let x = 1; x < side - 1; x++) {
        if (!inside(x, y)) continue
        const k = y * side + x
        steps.push(Math.hypot(l(k + 1) - l(k - 1), l(k + side) - l(k - side)))
      }
    return part(steps, 0.95)
  })
  return { cast: +cast.toFixed(2), edge: +Math.max(...edge).toFixed(2) }
}

// вид выбран на пробах: «нарисованный» — мазки, 512 точек, чуть контрастнее
const LOOK = { wide: 0.965, kuw: 7, final: 512, contrast: 1.05 }

/** Вылепить героя: base — чьё тело, long — готовая длинная причёска; возвращает слепок для saved.ts. */
export async function buildHero(crop, base, long, onStep) {
  try {
    const o = long ? { ...LOOK, dark: 0.6, hairKuw: 2, wig: true, part: base === 'Female_Adult_08' } : LOOK
    onStep(0)
    await breathe()
    const f = await fit(base, crop, o)
    releaseMarker()
    onStep(1)
    await breathe()
    paint(f, o)
    if (long) {
      onStep(2)
      await breathe()
      cullWig(f, { min: 8 })
    }
    if (import.meta.env.DEV) console.info('face hero', JSON.stringify(f.log))
    const thumb = portrait(f)
    return { model: await snapshot(f), thumb }
  } finally {
    releaseRenderer()
  }
}

/** Портрет для стены выбора — как у остальных: синий фон, голова и плечи вполоборота. */
function portrait(f) {
  const sc = new THREE.Scene()
  sc.background = new THREE.Color(0x1a2a5a)
  sc.add(new THREE.HemisphereLight(0xffffff, 0x777788, 1.7), f.m)
  const key = new THREE.DirectionalLight(0xfff1e0, 1.7)
  key.position.set(-60, 220, 160)
  sc.add(key)
  const y = f.A[1].y - 1
  const cam = new THREE.PerspectiveCamera(18, 1, 1, 2000)
  cam.position.set(-50, y, 110)
  cam.lookAt(0, y, 0)
  return shot(sc, cam, 192, 192).toDataURL('image/jpeg', 0.85)
}

const blob = (c) => new Promise((res) => c.toBlob(res, 'image/webp', 0.92))

/** Слепок: сетка, картинки кожи и причёска — без самого фото. */
async function snapshot(f) {
  const geo = (g) => ({
    attributes: Object.fromEntries(
      ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].map((n) => {
        const a = g.attributes[n]
        return [n, { array: a.array.slice(), size: a.itemSize, norm: a.normalized }]
      }),
    ),
    index: g.index ? g.index.array.slice() : null,
    groups: g.groups.map((x) => ({ ...x })),
  })
  const maps = {}
  for (const m of f.mesh.material) if (m.map?.image instanceof HTMLCanvasElement) maps[m.name] = await blob(m.map.image)
  const wig = f.wig && {
    parts: f.wig.map((q) => geo(q.geometry)),
    // цвет под прозрачным нужен целым (иначе светлая кайма у прядей) — храним точки как есть, не картинкой
    map: { data: f.wig[0].material.map.image.data, size: f.wig[0].material.map.image.width, flipY: f.wig[0].material.map.flipY },
  }
  return { mesh: geo(f.mesh.geometry), maps, wig: wig ?? null }
}
