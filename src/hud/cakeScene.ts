import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CakeSpec } from '../lib/cakes'
import { makeFood } from './foodCast'
import { blob, crumbTex, film, floorTex, roomEnv, rosette, shade } from './studio'

// Кондитерская для «Торта по заказу»: в духе казуальных игр середины 2000-х — персиковая стена, хром, лиловые глянцевые
// кнопки, шахматный пол, причудливые аппараты под потолком. Всё собрано из простых форм. Правила — lib/cakes, ход — CakeShop.

export const BATTER = ['#5e2a10', '#ff3d8a', '#ffb42e']
export const CREAM = ['#e0092f', '#19cf98', '#fff4ea']
export const ICING = ['#3a1507', '#ff1f8a', '#ffcc00']
export const TRAYS = ['#33cdd6', '#ff8a3c']
const STEP_X = 1.18
export const stX = (i: number) => (i - 2.5) * STEP_X
const LAYER = 0.27
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  draw(cv.getContext('2d')!)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
/** Контур торта (круг, квадрат, сердце острым краем к игроку), k — размер. */
function outline(s: number, k = 1) {
  const p = new THREE.Shape()
  if (s === 0) p.absarc(0, 0, 0.44 * k, 0, Math.PI * 2, false)
  else if (s === 1) {
    const a = 0.4 * k
    const r = 0.11
    p.moveTo(-a + r, -a).lineTo(a - r, -a).quadraticCurveTo(a, -a, a, -a + r).lineTo(a, a - r).quadraticCurveTo(a, a, a - r, a).lineTo(-a + r, a).quadraticCurveTo(-a, a, -a, a - r).lineTo(-a, -a + r).quadraticCurveTo(-a, -a, -a + r, -a)
  } else {
    const q = (x: number) => x * k
    p.moveTo(0, q(-0.46)).bezierCurveTo(q(0.2), q(-0.3), q(0.5), q(-0.08), q(0.5), q(0.17)).bezierCurveTo(q(0.5), q(0.48), q(0.1), q(0.52), 0, q(0.27))
    p.bezierCurveTo(q(-0.1), q(0.52), q(-0.5), q(0.48), q(-0.5), q(0.17)).bezierCurveTo(q(-0.5), q(-0.08), q(-0.2), q(-0.3), 0, q(-0.46))
  }
  return p
}
/** Плита по контуру: низ на y = 0, верх на h, края скруглены. */
function slab(s: number, k: number, h: number, bev: number, hole = 0) {
  const p = outline(s, k - bev / 0.44)
  if (hole) p.holes.push(new THREE.Path(outline(s, hole).getPoints(24)))
  const g = new THREE.ExtrudeGeometry(p, { depth: h - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 5, curveSegments: 28 })
  return g.translate(0, 0, bev).rotateX(-Math.PI / 2)
}
const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g)
const join = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map(flat))
const lathe = (pts: [number, number][], seg = 40) =>
  new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), seg)
const tint = (g: THREE.BufferGeometry, col: string) => {
  const c = new THREE.Color(col)
  const f = flat(g)
  const a = new Float32Array(f.attributes.position.count * 3)
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i)
  f.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return f
}

export type Shop = ReturnType<typeof makeCakeShop>
export function makeCakeShop(canvas: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  r.shadowMap.enabled = true
  film(r, 1.12)
  r.shadowMap.autoUpdate = false
  let odd = false
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#f3a488')
  scene.environmentIntensity = 0.62
  scene.add(new THREE.HemisphereLight('#fff3ea', '#a07ad0', 0.55))
  const sun = new THREE.DirectionalLight('#fff7ec', 2.6)
  sun.position.set(-3, 4.7, 10) // невысоко: тень на стене — рядом с самим предметом, а не под лентой
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 6, bottom: -5, near: 1, far: 22 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 9
  sun.shadow.blurSamples = 20
  scene.add(sun)
  const rim = new THREE.DirectionalLight('#b9a8ff', 0.9) // холодный контровой: отрывает предметы от тёплой стены
  rim.position.set(6, 4, -3)
  scene.add(rim)

  // материалы — по цвету и глянцу, общие
  const mats = new Map<string, THREE.MeshPhysicalMaterial>()
  const gloss = (color: string, rough = 0.18, coat = 1, metal = 0) => {
    const k = [color, rough, coat, metal].join()
    let m = mats.get(k)
    if (!m) mats.set(k, (m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.06, metalness: metal })))
    return m
  }
  const chrome = gloss('#e6e9f4', 0.13, 0, 1)
  const violet = gloss('#7d22d6')
  const lilac = gloss('#c08cf0', 0.2)
  const teal = gloss('#00a9c4')
  const yellow = gloss('#ffbe00')
  const pink = gloss('#ff2b92')
  const white = gloss('#ffffff', 0.2)
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const o = new THREE.Mesh(geo, m)
    o.position.set(x, y, z)
    o.castShadow = shadow
    o.receiveShadow = true
    to.add(o)
    return o
  }
  const crumb = crumbTex()
  crumb.repeat.set(1.3, 1.3)
  const cakes = BATTER.map((color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, bumpMap: crumb, bumpScale: 5, vertexColors: true, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(color) }))
  const box = (w: number, h: number, d: number, rad: number) => new RoundedBoxGeometry(w, h, d, 4, rad)

  // ---------- зал ----------
  const wall = paint(2560, 1024, (c) => {
    const g = c.createRadialGradient(1280, 560, 60, 1280, 560, 1150)
    g.addColorStop(0, '#ffb48c')
    g.addColorStop(0.55, '#ee7f5f')
    g.addColorStop(1, '#b84a5c')
    c.fillStyle = g
    c.fillRect(0, 0, 2560, 1024)
    // выдавленный в штукатурке торт: светлый и тёмный контур со сдвигом
    for (const [d, col] of [[4, 'rgba(150,60,70,0.28)'], [-3, 'rgba(255,240,225,0.5)']] as const) {
      c.save()
      c.translate(1280 + d, 470 + d)
      c.strokeStyle = col
      c.lineWidth = 9
      c.lineJoin = c.lineCap = 'round'
      for (const [w, y, h] of [[330, 90, 110], [250, -20, 110], [170, -120, 100]]) {
        c.beginPath()
        c.roundRect(-w / 2, y, w, h, 24)
        c.stroke()
        c.beginPath()
        for (let i = 0; i < 6; i++) c.arc(-w / 2 + (w / 6) * (i + 0.5), y + 12, w / 12, 0, Math.PI)
        c.stroke()
      }
      c.beginPath()
      c.arc(0, -150, 28, 0, 7)
      c.stroke()
      c.restore()
    }
  })
  add(scene, new THREE.PlaneGeometry(32.5, 13), new THREE.MeshStandardMaterial({ map: wall, roughness: 0.75 }), 0, 1.7, -2.3, false)
  const side = new THREE.MeshStandardMaterial({ color: '#b84a5c', roughness: 0.75 })
  for (const s of [-1, 1]) add(scene, new THREE.PlaneGeometry(14, 13), side, s * 23.2, 1.7, -2.3, false)
  const tiles = floorTex('#ffffff', '#c98cc0', 'rgba(120,50,110,0.4)')
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping
  tiles.repeat.set(9, 2.5)
  const floor = add(scene, new THREE.PlaneGeometry(36, 10), new THREE.MeshPhysicalMaterial({ map: tiles, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }), 0, -3.2, 2, false)
  floor.rotation.x = -Math.PI / 2
  // фестоны под потолком
  for (let i = -21; i <= 21; i++) {
    const o = add(scene, new THREE.CylinderGeometry(0.42, 0.42, 0.14, 28).rotateX(Math.PI / 2), i % 2 ? white : pink, i * 0.8, 5.55, -0.9, false)
    o.receiveShadow = false // иначе мягкие тени считают его и отбрасывающим
    o.scale.y = 1.15
  }
  add(scene, box(36, 1.2, 0.3, 0.1), violet, 0, 6.2, -0.9, false).receiveShadow = false

  // кафельный фартук с хромовой полосой
  const splash = paint(512, 256, (c) => {
    c.fillStyle = '#b8587c'
    c.fillRect(0, 0, 512, 256)
    for (let y = 0; y < 2; y++) for (let x = -1; x < 4; x++) {
      const px = x * 128 + (y % 2) * 64 + 3
      const g = c.createLinearGradient(0, y * 128, 0, y * 128 + 128)
      g.addColorStop(0, '#ffd3e0')
      g.addColorStop(0.12, '#ff9dbd')
      g.addColorStop(0.85, '#f5729f')
      g.addColorStop(1, '#c74a7c')
      c.fillStyle = g
      c.beginPath()
      c.roundRect(px, y * 128 + 3, 122, 122, 12)
      c.fill()
    }
  })
  splash.wrapS = splash.wrapT = THREE.RepeatWrapping
  splash.repeat.set(16, 1)
  add(scene, new THREE.PlaneGeometry(32.5, 1.6), new THREE.MeshPhysicalMaterial({ map: splash, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }), 0, 0.32, -2.22, false)
  add(scene, box(32.5, 0.1, 0.14, 0.045), chrome, 0, 1.12, -2.2)

  // ---------- стойка с лентой ----------
  const W = 34
  const cx = 0
  const rubber = paint(256, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128)
    g.addColorStop(0, '#3a3743')
    g.addColorStop(0.5, '#5b5766')
    g.addColorStop(1, '#3a3743')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 128)
    c.fillStyle = '#211e29'
    c.fillRect(0, 0, 12, 128)
    c.fillStyle = 'rgba(255,255,255,0.22)'
    c.fillRect(12, 0, 5, 128)
  })
  rubber.wrapS = rubber.wrapT = THREE.RepeatWrapping
  rubber.repeat.set(W / STEP_X, 1)
  add(scene, new THREE.PlaneGeometry(W, 1.3).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ map: rubber, roughness: 0.32, clearcoat: 0.6 }), cx, 0, 0, false)
  add(scene, box(W, 0.16, 0.16, 0.07), chrome, cx, 0, 0.72)
  add(scene, box(W, 0.16, 0.16, 0.07), chrome, cx, 0, -0.72)
  add(scene, box(W, 2.9, 1.3, 0.05), gloss('#8c50cc', 0.25), cx, -1.7, 0)
  add(scene, box(W, 0.22, 0.2, 0.08), chrome, cx, -2.98, 0.72)
  for (let i = -12; i < 18; i++) {
    const inside = i >= 0 && i < 5
    add(scene, box(STEP_X - 0.06, 2.45, 0.2, 0.09), inside ? white : lilac, stX(i), -1.5, 0.68)
    if (inside) continue
    add(scene, box(STEP_X - 0.3, 1.75, 0.08, 0.035), violet, stX(i), -1.62, 0.78)
    add(scene, box(STEP_X - 0.38, 1.67, 0.08, 0.035), lilac, stX(i), -1.62, 0.81)
    add(scene, new THREE.CapsuleGeometry(0.04, 0.4, 6, 14).rotateZ(Math.PI / 2), chrome, stX(i), -0.52, 0.86)
  }

  // ---------- части торта ----------
  const geos = new Map<string, THREE.BufferGeometry>()
  const geo = (k: string, make: () => THREE.BufferGeometry) => {
    let g = geos.get(k)
    if (!g) geos.set(k, (g = make()))
    return g
  }
  const around = (s: number, k: number, n: number) => outline(s, k).getSpacedPoints(n).slice(0, n)
  const panGeo = (s: number) => geo('pan' + s, () => join([slab(s, 1.1, 0.3, 0.025, 1), slab(s, 1.08, 0.05, 0.02)]))
  const layerGeo = (s: number) => geo('lay' + s, () => shade(flat(slab(s, 1, LAYER, 0.055)), 0, LAYER * 0.8, 0.5))
  const creamGeo = (s: number) => geo('cr' + s, () =>
    join([slab(s, 0.98, 0.08, 0.035), ...around(s, 0.96, 17).map((p, i) => rosette(0.105, 0.15, 6, 1.3, 8, 30).rotateY(i).translate(p.x, 0, -p.y))]))
  const icingGeo = (s: number) => geo('ic' + s, () => {
    const list: THREE.BufferGeometry[] = [slab(s, 1.09, 0.13, 0.06)]
    around(s, 1.04, 17).forEach((p, i) => {
      const len = [0.17, 0.06, 0.12, 0.03, 0.2, 0.08][i % 6]
      list.push(new THREE.CapsuleGeometry(0.062, len, 6, 12).translate(p.x, 0.045 - len / 2, -p.y))
    })
    return join(list)
  })
  const cherryG = geo('ch', () => join([new THREE.SphereGeometry(0.1, 22, 16)]))
  const stemG = geo('st', () => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, 0.08, 0), V(0.02, 0.2, 0), V(0.09, 0.27, 0)), 8, 0.012, 6))
  const swirlG = geo('sw', () => rosette(0.16, 0.23))
  const heartG = geo('he', () => {
    const p = outline(2, 0.42)
    const g = new THREE.ExtrudeGeometry(p, { depth: 0.05, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.05, bevelSegments: 6, curveSegments: 20 })
    return g.translate(0, 0, -0.025)
  })
  const sprinkG = geo('sp', () => {
    const cols = ['#ff3d7f', '#ffd21e', '#36c8ff', '#6fe04a', '#b05cff', '#ffffff', '#ff8a1e']
    const list: THREE.BufferGeometry[] = []
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4
      const d = 0.33 * Math.sqrt((i + 0.5) / 46)
      list.push(tint(new THREE.CapsuleGeometry(0.02, 0.055, 4, 8).rotateZ(Math.PI / 2 + ((i % 3) - 1) * 0.35).rotateY(i * 1.7).translate(Math.cos(a) * d, 0.02, Math.sin(a) * d), cols[i % cols.length]))
    }
    return mergeGeometries(list)
  })
  const sprinkM = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1 })
  const topping = (v: number) => {
    const g = new THREE.Group()
    if (v === 1) add(g, sprinkG, sprinkM, 0, 0, 0.02)
    else if (v === 0) for (const [x, z] of [[-0.2, 0.08], [0.2, 0.08], [0, -0.17]]) {
      add(g, swirlG, white, x, 0, z)
      add(g, cherryG, gloss('#e3062c', 0.08), x, 0.2, z)
      add(g, stemG, gloss('#4d8f2a', 0.4), x, 0.2, z)
    } else {
      add(g, swirlG, white, 0, 0, 0).scale.setScalar(1.5)
      const h = add(g, heartG, gloss('#ff1f4b', 0.06), 0, 0.34, 0.02)
      h.scale.setScalar(1.15)
      for (let i = 0; i < 6; i++) add(g, cherryG, yellow, Math.cos(i * 1.047 + 0.5) * 0.27, 0.03, Math.sin(i * 1.047 + 0.5) * 0.27).scale.setScalar(0.42)
    }
    return g
  }
  /** Торт целиком; последняя положенная часть — userData.fresh (её роняют сверху). */
  const buildCake = (k: CakeSpec, tray?: string) => {
    const g = new THREE.Group()
    if (tray) add(g, geo('tray', () => join([new THREE.CylinderGeometry(0.55, 0.5, 0.05, 40).translate(0, 0.025, 0), new THREE.TorusGeometry(0.545, 0.025, 10, 48).rotateX(Math.PI / 2).translate(0, 0.05, 0)])), gloss(tray))
    let y = 0.05
    let last: THREE.Object3D | null = null
    if (k.shape >= 0 && !k.layers.length) last = add(g, panGeo(k.shape), gloss('#ffa3c4', 0.12), 0, y)
    for (const l of k.layers) {
      last = add(g, layerGeo(k.shape), cakes[l.b], 0, y)
      y += LAYER - 0.01
      if (l.c < 0) continue
      last = add(g, creamGeo(k.shape), gloss(CREAM[l.c], 0.16), 0, y)
      y += 0.09
    }
    if (k.icing >= 0) {
      last = add(g, icingGeo(k.shape), gloss(ICING[k.icing], 0.09), 0, y - 0.02)
      y += 0.1
    }
    if (k.top >= 0) {
      last = topping(k.top)
      last.position.y = y
      g.add(last)
    }
    g.userData = { fresh: last, freshY: last?.position.y ?? 0, high: y }
    return g
  }

  // ---------- аппараты под потолком ----------
  const candy = paint(64, 64, (c) => {
    c.fillStyle = '#fff6fb'
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = '#ff3f8e'
    c.beginPath()
    for (const o of [-64, 0, 64]) c.moveTo(o, 0), c.lineTo(o + 32, 0), c.lineTo(o + 96, 64), c.lineTo(o + 64, 64), c.closePath()
    c.fill()
  })
  candy.wrapS = candy.wrapT = THREE.RepeatWrapping
  const stripes = (u: number, v: number) => {
    const m = candy.clone()
    m.repeat.set(u, v)
    return new THREE.MeshPhysicalMaterial({ map: m, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 })
  }
  const pipeM = stripes(2, 6)
  const TIP = 1.98
  const rigs: THREE.Group[] = []
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group()
    g.position.set(stX(i), TIP, 0)
    scene.add(g)
    rigs.push(g)
    if (i) add(g, new THREE.CylinderGeometry(0.075, 0.075, 3.2, 18), pipeM, 0, 2.7, -0.05)
    if (i) {
      add(g, new THREE.CylinderGeometry(0.1, 0.13, 0.12, 28), chrome, 0, -0.01)
      add(g, new THREE.TorusGeometry(0.13, 0.03, 12, 30).rotateX(Math.PI / 2), chrome, 0, 0.05)
      for (const y of [1.45, 2.5]) add(g, new THREE.CylinderGeometry(0.115, 0.115, 0.13, 26), chrome, 0, y, -0.05)
    }
    if (i === 0) {
      // пресс для форм: пирамидка из глянцевых бусин с колпаком
      add(g, lathe([[0.4, 0], [0.43, 0.04], [0.36, 0.2], [0.16, 0.34], [0.1, 0.42]]), teal)
      ;[[0.24, 0.52, yellow], [0.3, 0.8, violet], [0.24, 1.07, teal], [0.18, 1.28, yellow]].forEach(([q, y, m]) => (add(g, new THREE.SphereGeometry(q as number, 28, 20), m as THREE.Material, 0, y as number).scale.y = 0.62))
      add(g, new THREE.CylinderGeometry(0.07, 0.07, 2.4, 16), chrome, 0, 2.3)
    } else if (i === 1) {
      // воронка с тремя чашами теста
      add(g, lathe([[0.08, 0], [0.11, 0.05], [0.1, 0.22], [0.26, 0.42], [0.3, 0.55]]), teal)
      ;[[-0.27, 0.72, 0.05], [0.27, 0.72, 0.05], [0, 0.62, 0.24]].forEach(([x, y, z], n) => {
        add(g, lathe([[0, -0.16], [0.13, -0.13], [0.24, 0.02], [0.27, 0.14], [0.24, 0.13]]), [violet, yellow, chrome][n], x, y, z)
        add(g, new THREE.SphereGeometry(0.235, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), gloss(BATTER[[1, 2, 0][n]], 0.12), x, y + 0.11, z)
      })
      add(g, new THREE.TorusGeometry(0.31, 0.04, 12, 32).rotateX(Math.PI / 2), chrome, 0, 1.12, 0)
    } else if (i === 2) {
      // хромовый шар с лиловыми пуговицами — крем
      add(g, lathe([[0.05, 0], [0.09, 0.04], [0.12, 0.2], [0.2, 0.3]]), violet)
      add(g, new THREE.SphereGeometry(0.34, 36, 26), chrome, 0, 0.6)
      add(g, new THREE.TorusGeometry(0.345, 0.045, 12, 40).rotateX(Math.PI / 2), pink, 0, 0.6)
      for (const a of [-0.8, 0, 0.8]) add(g, new THREE.SphereGeometry(0.065, 16, 12), [gloss(CREAM[0]), white, gloss(CREAM[1])][Math.round(a / 0.8) + 1], Math.sin(a) * 0.33, 0.78, Math.cos(a) * 0.27)
      add(g, new THREE.SphereGeometry(0.16, 24, 16), violet, 0, 1.0)
    } else if (i === 3) {
      // три закрученных кондитерских мешка — глазурь
      ICING.forEach((col, n) => {
        const s = new THREE.Group()
        s.position.set((n - 1) * 0.26, n === 1 ? 0 : 0.14, n === 1 ? 0.12 : 0)
        s.rotation.z = (1 - n) * -0.2
        g.add(s)
        for (let q = 0; q < 7; q++) add(s, new THREE.TorusGeometry(0.035 + q * 0.024, 0.05, 10, 24).rotateX(Math.PI / 2 + 0.16), q % 2 ? white : gloss(col), 0, 0.04 + q * 0.088, 0)
      })
      add(g, new THREE.TorusGeometry(0.42, 0.055, 12, 36).rotateX(Math.PI / 2).scale(1, 1, 0.65), violet, 0, 0.82, 0)
      add(g, new THREE.SphereGeometry(0.4, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 0.62), pink, 0, 0.82, 0)
    } else {
      // корзинка с конфетами под стеклянным куполом — украшения
      add(g, lathe([[0.06, 0], [0.1, 0.04], [0.12, 0.2], [0.32, 0.4], [0.4, 0.62]]), violet)
      add(g, new THREE.TorusGeometry(0.4, 0.05, 12, 40).rotateX(Math.PI / 2), yellow, 0, 0.62)
      const cols = ['#ff3d7f', '#ffd21e', '#36c8ff', '#6fe04a', '#ff8a1e', '#ffffff']
      for (let q = 0; q < 26; q++) {
        const d = 0.31 * Math.sqrt((q + 0.5) / 26)
        add(g, new THREE.SphereGeometry(0.085, 14, 10), gloss(cols[q % 6]), Math.cos(q * 2.4) * d, 0.68 + (0.31 - d) * 0.6, Math.sin(q * 2.4) * d, false)
      }
      add(g, new THREE.SphereGeometry(0.39, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, roughness: 0.02, clearcoat: 1, depthWrite: false }), 0, 0.64, 0, false)
      add(g, new THREE.SphereGeometry(0.1, 20, 14), violet, 0, 1.07)
    }
  }

  // манометры у пресса и крема, заклёпки по ободам
  const dial = paint(128, 128, (c) => {
    c.fillStyle = '#fffaf0'
    c.fillRect(0, 0, 128, 128)
    c.lineWidth = 12
    ;['#35c95f', '#ffc400', '#ff2f4e'].forEach((col, n) => {
      c.strokeStyle = col
      c.beginPath()
      c.arc(64, 64, 46, Math.PI * (0.8 + n * 0.47), Math.PI * (1.24 + n * 0.47))
      c.stroke()
    })
    c.strokeStyle = '#3a1838'
    c.lineWidth = 7
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(64, 64)
    c.lineTo(88, 38)
    c.stroke()
  })
  const dialM = new THREE.MeshPhysicalMaterial({ map: dial, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02 })
  for (const [n, x, y, z] of [[0, 0.0, 0.8, 0.33], [2, 0, 0.42, 0.24]]) {
    add(rigs[n], new THREE.CylinderGeometry(0.13, 0.13, 0.07, 32).rotateX(Math.PI / 2), chrome, x, y, z)
    add(rigs[n], new THREE.CircleGeometry(0.105, 32), dialM, x, y, z + 0.037, false)
  }
  for (const [n, y, q] of [[0, 0.1, 0.42], [4, 0.62, 0.45], [2, 0.6, 0.385]]) for (let k = 0; k < 14; k++) add(rigs[n], new THREE.SphereGeometry(0.022, 10, 8), n === 4 ? violet : chrome, Math.cos(k * 0.4488) * q, y, Math.sin(k * 0.4488) * q, false)

  // ---------- кнопки: на панелях под аппаратами ----------
  type Key = { root: THREE.Group; mat: THREE.MeshPhysicalMaterial; press: number; hit: THREE.Object3D }
  const keys: Key[][] = []
  const padG = box(0.94, 0.62, 0.16, 0.075)
  for (let st = 0; st < 5; st++) {
    keys.push([])
    for (let v = 0; v < 3; v++) {
      const root = new THREE.Group()
      root.position.set(stX(st), -0.72 - v * 0.74, 0.84)
      scene.add(root)
      const mat = new THREE.MeshPhysicalMaterial({ color: '#a052ec', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04, emissive: '#ff9adf', emissiveIntensity: 0 })
      const hit = add(root, padG, mat)
      add(root, box(0.8, 0.48, 0.05, 0.02), gloss('#d9b8fa', 0.4, 0.3), 0, 0, 0.075, false)
      const ic = new THREE.Group()
      ic.position.set(0, 0.03, 0.2)
      ic.rotation.x = 0.98
      ic.scale.setScalar(0.52)
      root.add(ic)
      if (st === 0) {
        add(ic, panGeo(v), gloss('#ff7fb2', 0.1), 0, 0, 0).scale.setScalar(1.05)
        ic.rotation.x = 0.85
      } else if (st === 1) add(ic, layerGeo(0), cakes[v]).scale.set(1.15, 1.2, 1.15)
      else if (st === 2) {
        add(ic, geo('puff', () => rosette(0.46, 0.62, 7, 1.4, 16, 56)), gloss(CREAM[v], 0.24))
      } else if (st === 3) {
        add(ic, layerGeo(0), cakes[2])
        add(ic, icingGeo(0), gloss(ICING[v], 0.08), 0, 0.24)
      } else {
        const o = topping(v)
        o.scale.setScalar(v === 1 ? 1.5 : 1.55)
        o.position.y = v === 2 ? -0.15 : 0
        ic.add(o)
        if (v !== 1) ic.rotation.x = 0.3
      }
      root.traverse((o) => (o.userData.key = [st, v]))
      keys[st].push({ root, mat, press: 0, hit })
    }
  }

  // ---------- большие кнопки ленты, ведро ----------
  const base = add(scene, box(3.3, 0.3, 1.35, 0.12), white, stX(1.35), -3.03, 2.25)
  base.castShadow = true
  const arrow = new THREE.Shape()
  arrow.moveTo(0.32, 0).lineTo(-0.02, 0.29).lineTo(-0.02, 0.12).lineTo(-0.3, 0.12).lineTo(-0.3, -0.12).lineTo(-0.02, -0.12).lineTo(-0.02, -0.29).closePath()
  const arrowG = new THREE.ExtrudeGeometry(arrow, { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 })
  const domes = [-1, 1].map((d) => {
    const g = new THREE.Group()
    g.position.set(stX(1.35) + d * 0.8, -2.8, 2.25)
    g.rotation.x = 0.4
    scene.add(g)
    add(g, new THREE.CylinderGeometry(0.7, 0.74, 0.16, 48), chrome, 0, 0.05)
    add(g, new THREE.CylinderGeometry(0.6, 0.62, 0.2, 48), gloss('#2a2433', 0.25), 0, 0.12)
    const cap = new THREE.Group()
    g.add(cap)
    add(cap, new THREE.SphereGeometry(0.6, 44, 22, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), gloss(d < 0 ? '#00a82e' : '#b012e0', 0.1), 0, 0.2)
    const a = add(cap, arrowG, white, 0, 0.545, 0.29, false)
    a.rotation.set(-1.18, 0, d < 0 ? Math.PI : 0)
    a.scale.setScalar(0.85)
    g.traverse((o) => (o.userData.go = d))
    return { g, cap, press: 0 }
  })
  const bin = new THREE.Group()
  bin.position.set(stX(4.95), -3.2, 1.75)
  scene.add(bin)
  add(bin, lathe([[0, 0], [0.4, 0], [0.42, 0.04], [0.5, 0.95], [0.52, 1.0]], 44), chrome)
  add(bin, new THREE.TorusGeometry(0.52, 0.05, 12, 44).rotateX(Math.PI / 2), gloss('#bfc4d6', 0.12, 0, 1), 0, 1.0)
  add(bin, new THREE.CircleGeometry(0.49, 40).rotateX(-Math.PI / 2), gloss('#17131d', 0.6, 0), 0, 0.95, 0, false)
  const x1 = add(bin, box(0.42, 0.1, 0.05, 0.02), pink, 0, 0.5, 0.48, false)
  const x2 = add(bin, box(0.42, 0.1, 0.05, 0.02), pink, 0, 0.5, 0.48, false)
  x1.rotation.z = 0.78
  x2.rotation.z = -0.78
  bin.traverse((o) => (o.userData.bin = true))

  // ---------- выдача: коврик со звездой, шеф ----------
  const starS = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5
    const q = i % 2 ? 0.2 : 0.42
    i ? starS.lineTo(Math.cos(a) * q, Math.sin(a) * q) : starS.moveTo(Math.cos(a) * q, Math.sin(a) * q)
  }
  add(scene, box(1.16, 0.07, 1.2, 0.03), gloss('#b7a3ff'), stX(5), 0.03, 0)
  add(scene, new THREE.ExtrudeGeometry(starS, { depth: 0.02, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02 }).rotateX(-Math.PI / 2), yellow, stX(5), 0.065, 0, false)
  const chef = new THREE.Group()
  const CHEF_Y = 0.3
  const BIG = 1.24
  chef.position.set(stX(5) - 0.1, CHEF_Y, -1.35)
  scene.add(chef)
  // круглая тумба, на которой он стоит
  add(scene, new THREE.CylinderGeometry(0.62, 0.7, 1.1, 48), teal, chef.position.x, CHEF_Y - 0.6, -1.35)
  add(scene, new THREE.TorusGeometry(0.62, 0.05, 14, 48).rotateX(Math.PI / 2), chrome, chef.position.x, CHEF_Y - 0.06, -1.35)
  blob(scene, 0.95, 0.75, chef.position.x, CHEF_Y - 0.045, -1.33, 0.8)
  const body = makeFood(3)
  body.scale.setScalar(1.55)
  chef.add(body)
  const top = new THREE.Box3().setFromObject(body).max.y - chef.position.y
  const hat = new THREE.Group()
  hat.position.set(0.04, top - 0.12, 0)
  hat.rotation.z = -0.12
  chef.add(hat)
  add(hat, new THREE.CylinderGeometry(0.36, 0.33, 0.34, 32), white, 0, 0.12)
  for (const [x, y, z, q] of [[-0.25, 0.42, 0, 0.27], [0.25, 0.42, 0, 0.27], [0, 0.46, 0.18, 0.28], [0, 0.46, -0.18, 0.28], [0, 0.58, 0, 0.3]]) add(hat, new THREE.SphereGeometry(q, 24, 18), white, x, y, z)
  const limb = ['armL', 'armR', 'legL', 'legR'].map((n) => body.getObjectByName(n)!)
  limb[0].scale.setScalar(1.25)
  limb[1].scale.setScalar(1.25)
  // венчик в руке
  const whisk = new THREE.Group()
  whisk.position.set(0.15, 0.02, 0.07)
  whisk.rotation.z = -0.5
  limb[1].add(whisk)
  add(whisk, new THREE.CapsuleGeometry(0.018, 0.13, 6, 12), pink, 0, 0.04)
  for (let i = 0; i < 4; i++) {
    const o = add(whisk, new THREE.TorusGeometry(0.055, 0.006, 8, 26), chrome, 0, 0.2)
    o.scale.y = 1.55
    o.rotation.y = i * 0.785
  }
  // лицо: глаза, блики, щёки, рот — по отдельности; брови добавляем свои
  const mug = body.getObjectByName('face')!
  mug.scale.setScalar(1.08)
  const eyes = [mug.children[0], mug.children[3]]
  const glints = [mug.children[1], mug.children[4]]
  const mouth = [mug.children[6], mug.children[7]]
  const rest = [...eyes, ...glints, ...mouth].map((o) => ({ o, p: o.position.clone(), s: o.scale.clone() }))
  const brows = [-1, 1].map((d) => add(mug, new THREE.CapsuleGeometry(0.011, 0.06, 4, 10).rotateZ(Math.PI / 2), gloss('#3a1d3a', 0.4, 0.3), d * 0.125, 0.105, 0.005, false))
  const act = { blink: 2, turn: 0, lean: 0, arms: [-0.3, 0.3], y: 0, vy: 0, hat: 0, squash: 0, nod: 0, glad: 0, sad: 0 }
  /** Шеф: x — где торт, на который он смотрит; hurry 0..1 — насколько мало осталось времени. */
  const playChef = (dt: number, time: number, mood: number, x: number, hurry: number) => {
    const to = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k)
    act.glad = to(act.glad, mood > 0 ? 1 : 0, 10)
    act.sad = to(act.sad, mood < 0 ? 1 : 0, 9)
    act.nod = Math.max(0, act.nod - dt * 2.6)
    const calm = 1 - Math.max(act.glad, act.sad)
    const pace = 3.4 + hurry * 5 // приплясывает; чем меньше времени, тем чаще
    const beat = Math.sin(time * pace)
    // прыжки радости: настоящий полёт с приземлением
    if (mood > 0 && act.y <= 0 && act.vy <= 0) act.vy = 3.1
    act.vy -= dt * 13
    act.y += act.vy * dt
    if (act.y <= 0) {
      if (act.vy < -1.5) act.squash = 0.2
      act.y = 0
      act.vy = Math.max(0, act.vy)
    }
    act.squash = to(act.squash, 0, 9)
    const breathe = Math.sin(time * 2.2) * 0.012 + Math.abs(beat) * 0.03 * calm
    const sy = 1 + breathe - act.squash - act.sad * 0.07 + Math.min(0.12, Math.abs(act.vy) * 0.03) * act.glad
    chef.scale.set((BIG * (2 - sy) + BIG) / 2, BIG * sy, BIG)
    chef.position.y = CHEF_Y + act.y
    // поворот к торту, наклон, кивок, отрицательное качание головой
    act.turn = to(act.turn, act.glad > 0.5 ? 0 : Math.max(-0.75, Math.min(0.5, (x - chef.position.x) * 0.2)), 5)
    chef.rotation.y = act.turn + act.sad * Math.sin(time * 13) * 0.28
    act.lean = to(act.lean, x > stX(3.6) ? 0.16 : 0.03, 4) // торт рядом — тянется посмотреть
    chef.rotation.x = act.lean * calm + Math.sin(act.nod * Math.PI) * 0.2 + act.sad * 0.12
    chef.rotation.z = beat * 0.075 * calm + act.glad * Math.sin(time * 8) * 0.1
    // руки: помешивает венчиком / машет над головой / хватается за колпак
    const want = act.sad > 0.4 ? [-1.6, 1.6] : act.glad > 0.4 ? [-1.05 + Math.sin(time * 17) * 0.4, 1.05 - Math.sin(time * 17) * 0.4] : [-0.25 + beat * 0.3, 0.75 + Math.sin(time * 7) * 0.22]
    act.arms = act.arms.map((a, i) => to(a, want[i], 16))
    limb[0].rotation.z = act.arms[0]
    limb[1].rotation.z = act.arms[1]
    limb[0].position.z = limb[1].position.z = 0.02 + act.sad * 0.17 // за колпак — руками спереди
    limb[1].rotation.x = Math.cos(time * 7) * 0.3 * calm
    // ноги: переступает, в прыжке поджимает
    limb[2].rotation.x = Math.max(0, beat) * -0.45 * calm + act.y * 1.6
    limb[3].rotation.x = Math.max(0, -beat) * -0.45 * calm - act.y * 1.6
    // лицо
    for (const q of rest) q.o.position.copy(q.p), q.o.scale.copy(q.s)
    act.blink -= dt
    if (act.blink < -0.13) act.blink = 1.4 + Math.random() * 2.8
    const lid = act.blink < 0 ? 0.08 : act.glad > 0.5 ? 0.45 : 1 + act.sad * 0.18
    for (const e of eyes) {
      e.scale.y *= lid
      e.position.x += act.turn * 0.03
      e.position.y -= calm * 0.008
    }
    glints.forEach((o) => ((o.visible = lid > 0.4), (o.position.x += act.turn * 0.05), (o.position.y -= calm * 0.012)))
    const open = act.glad * 0.75 + act.sad * 0.1 + Math.sin(act.nod * Math.PI) * 0.35 + (Math.sin(time * 0.9) > 0.6 ? 0.12 : -0.25) * calm
    mouth.forEach((m) => ((m.scale.y *= 1 + open), (m.scale.x *= 1 + act.glad * 0.5 - act.sad * 0.25)))
    brows.forEach((b, i) => {
      const d = i ? 1 : -1
      b.position.y = 0.105 + act.glad * 0.03 + act.sad * 0.012 + Math.sin(act.nod * Math.PI) * 0.03
      b.rotation.z = d * (act.sad * -0.5 + hurry * calm * 0.35 - act.glad * 0.15 - calm * 0.2)
    })
    // колпак отстаёт от прыжка и подпрыгивает сам
    act.hat = to(act.hat, act.y * 0.35 + act.squash * 0.25, 9)
    hat.position.y = top - 0.12 + act.hat
    hat.rotation.z = -0.12 - beat * 0.06 * calm + act.sad * Math.sin(time * 13 + 1) * 0.12
  }

  // ---------- экраны заказов ----------
  const tvs = [0, 1].map((n) => {
    const g = new THREE.Group()
    g.position.set(-2.05 + n * 2.45, 4.7, 0.75)
    g.scale.setScalar(0.96)
    scene.add(g)
    add(g, box(2.2, 1.95, 0.5, 0.2), gloss(TRAYS[n]), 0, 0, -0.35)
    add(g, box(1.94, 1.52, 0.1, 0.05), gloss('#262043', 0.3), 0, 0.13, -0.1)
    const glow = paint(128, 128, (c) => {
      const q = c.createRadialGradient(64, 70, 5, 64, 64, 80)
      q.addColorStop(0, '#fff3ff')
      q.addColorStop(0.5, '#c8b2ff')
      q.addColorStop(1, '#7b62d8')
      c.fillStyle = q
      c.fillRect(0, 0, 128, 128)
    })
    add(g, box(1.82, 1.4, 0.02, 0.009), new THREE.MeshBasicMaterial({ color: '#b8a2f6' }), 0, 0.13, -0.045, false)
    add(g, new THREE.PlaneGeometry(1.78, 1.36), new THREE.MeshBasicMaterial({ map: glow }), 0, 0.13, -0.03, false)
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 1.6, 14), chrome, 0, 1.6, -0.4, false)
    add(g, box(1.9, 0.16, 0.08, 0.035), gloss('#3a2d5c', 0.3), 0, -0.78, -0.08, false)
    const bar = add(g, box(1.8, 0.11, 0.08, 0.035), new THREE.MeshPhysicalMaterial({ color: '#5fe07a', roughness: 0.15, clearcoat: 1, emissive: '#2fae4f', emissiveIntensity: 0.4 }), 0, -0.78, -0.04, false)
    const slot = new THREE.Group()
    g.traverse((o) => (o.castShadow = o.receiveShadow = false)) // тень экрана на стене только пачкает её
    slot.position.set(0, -0.42, 0.32)
    slot.rotation.x = 0.3
    g.add(slot)
    return { g, bar, slot, on: 0 }
  })

  // ---------- струя из аппарата, коробки, искры ----------
  const streams = [...Array(5)].map((_, i) => {
    const o = add(scene, new THREE.CylinderGeometry(0.06, 0.085, 1, 16).translate(0, -0.5, 0), new THREE.MeshPhysicalMaterial({ roughness: 0.1, clearcoat: 1 }), stX(i), TIP + 0.05, 0)
    o.visible = false
    return { o, t: 0, len: 1 }
  })
  const makeBox = () => {
    const g = new THREE.Group()
    add(g, box(1.12, 0.95, 1.1, 0.05), gloss('#ffb3d6', 0.25), 0, 0.5)
    add(g, box(1.2, 0.2, 1.18, 0.05), gloss('#ff6fb4', 0.2), 0, 1.02)
    add(g, box(0.16, 1.16, 1.21, 0.02), yellow, 0, 0.57)
    for (const s of [-1, 1]) {
      const o = add(g, new THREE.TorusGeometry(0.17, 0.055, 12, 28), yellow, s * 0.17, 1.24)
      o.scale.y = 0.75
      o.rotation.z = s * 0.4
    }
    return g
  }
  const boxes: { g: THREE.Group; t: number }[] = []
  type Bit = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; size: number; col: THREE.Color }
  const bits: Bit[] = []
  const bitM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 240)
  bitM.frustumCulled = false
  bitM.count = 0
  bitM.setColorAt(0, new THREE.Color('#fff'))
  scene.add(bitM)
  const burst = (x: number, y: number, z: number, cols: string[], n: number, speed: number) => {
    for (let i = 0; i < n && bits.length < 240; i++) {
      const a = Math.random() * 6.283
      const u = Math.random()
      const life = 0.45 + Math.random() * 0.7
      bits.push({ p: V(x, y, z), v: V(Math.cos(a) * speed * u, speed * (0.4 + Math.random() * 0.8), Math.sin(a) * speed * u), life, max: life, size: 0.6 + Math.random(), col: new THREE.Color(cols[i % cols.length]) })
    }
  }

  // ---------- витрины по бокам (видны в широком окне) ----------
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, roughness: 0.03, clearcoat: 1, depthWrite: false })
  for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
    const y = 1.75 + row * 1.25
    const x0 = side * 6.6
    add(scene, box(4.2, 0.1, 0.75, 0.04), white, x0, y, -1.85)
    add(scene, box(4.24, 0.05, 0.05, 0.02), chrome, x0, y, -1.46, false)
    for (let n = 0; n < 4; n++) {
      const x = x0 + (n - 1.5) * 1.02
      blob(scene, 0.95, 0.7, x, y + 0.055, -1.85, 0.6)
      if ((n + row + (side > 0 ? 1 : 0)) % 2) {
        const c = buildCake({ shape: (n + row) % 3, layers: [{ b: n % 3, c: (row + 1) % 3 }, { b: (row + n + 1) % 3, c: -1 }], icing: (n + row * 2) % 3, top: (n * 2 + row) % 3 }, '#ffffff')
        c.position.set(x, y + 0.05, -1.85)
        c.scale.setScalar(0.7)
        scene.add(c)
      } else {
        add(scene, new THREE.CylinderGeometry(0.27, 0.27, 0.55, 30), glass, x, y + 0.33, -1.85, false)
        add(scene, new THREE.CylinderGeometry(0.24, 0.24, 0.1, 30), [pink, teal, yellow][(n + row) % 3], x, y + 0.65, -1.85)
        for (let q = 0; q < 16; q++) add(scene, new THREE.SphereGeometry(0.085, 12, 10), gloss(['#ff2b72', '#ffbe00', '#17a8ff', '#4fcf3a', '#fff4ea'][(q + n) % 5]), x + Math.cos(q * 2.4) * 0.15, y + 0.13 + Math.floor(q / 5) * 0.12, -1.85 + Math.sin(q * 2.4) * 0.15, false)
      }
    }
  }
  blob(scene, 3.9, 2.1, stX(1.35), -3.19, 2.3, 0.7)
  blob(scene, 1.7, 1.5, stX(4.95), -3.19, 1.75, 0.8)
  blob(scene, 34, 1.7, 0, -3.19, 0.85, 0.75)
  const trayBlobs = [0, 1].map(() => blob(scene, 1.5, 1.3, 0, 0.012, 0, 0.75))

  // ---------- камера: вся кондитерская в кадре, стоячем и лежачем ----------
  const cam = new THREE.PerspectiveCamera(26, 1, 0.5, 80)
  const home = V()
  const look = V(0, 0.95, 0)
  const fit = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)) // чёткость против памяти
    r.setSize(w, h, false)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    const pts = [V(-3.62, -2, 0.9), V(3.62, -2, 0.9), V(0, -3.2, 2.95), V(0, 5.72, 0.9), V(-3.3, 5.72, 0.9), V(3.6, 0, 0.7)]
    const p = V()
    for (let d = 9; d < 45; d += 0.25) {
      cam.position.set(0, look.y + d * 0.235, d)
      cam.lookAt(look)
      cam.updateMatrixWorld()
      if (pts.every((q) => (p.copy(q).project(cam), Math.abs(p.x) < 0.985 && Math.abs(p.y) < 0.985))) break
    }
    home.copy(cam.position)
  }
  fit()
  const ro = new ResizeObserver(fit)
  ro.observe(canvas)
  const env = roomEnv(r, scene, V(0, 1.3, 2.2))
  const caster = new THREE.Raycaster()
  const aim = (e: { clientX: number; clientY: number }) => {
    const b = canvas.getBoundingClientRect()
    caster.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), cam)
    const h = caster.intersectObjects([...keys.flat().map((k) => k.root), ...domes.map((d) => d.g), bin], true)[0]
    return (h?.object.userData ?? {}) as { key?: [number, number]; go?: number; bin?: boolean }
  }

  const green = new THREE.Color('#4fe070')
  const red = new THREE.Color('#ff3b4e')
  const mx = new THREE.Matrix4()
  const qt = new THREE.Quaternion()
  const sc = V()
  let mood = 0 // шеф: >0 радуется, <0 огорчён
  return {
    scene, cam, buildCake, burst, aim, keys, domes,
    /** Тень под подносом едет вместе с ним. */
    shadeTray: (n: number, x: number, on: boolean) => ((trayBlobs[n].visible = on), (trayBlobs[n].position.x = x)),
    setMood: (m: number) => (mood = m),
    /** Аппарат сработал: струя нужного цвета до верха торта. */
    pour: (st: number, col: string, high: number) => {
      const s = streams[st]
      ;(s.o.material as THREE.MeshPhysicalMaterial).color.set(col)
      s.t = 0.32
      act.nod = 1
      s.len = Math.max(0.1, TIP - high)
    },
    pack: (x: number) => {
      const g = makeBox()
      g.position.set(x, 3, 0)
      scene.add(g)
      boxes.push({ g, t: 0 })
    },
    setOrder: (n: number, k: CakeSpec | null) => {
      tvs[n].slot.clear()
      if (k) tvs[n].slot.add(buildCake(k))
      const high = tvs[n].slot.children[0]?.userData.high ?? 1
      tvs[n].slot.scale.setScalar(Math.min(1.15, 1.32 / (high + 0.35)))
      tvs[n].on = k ? 1 : 0
    },
    setBar: (n: number, k: number) => {
      const m = tvs[n].bar.material as THREE.MeshPhysicalMaterial
      tvs[n].bar.scale.x = Math.max(0.03, k)
      tvs[n].bar.position.x = -(1 - k) * 0.9
      m.color.copy(red).lerp(green, Math.min(1, Math.max(0, (k - 0.15) * 2)))
      m.emissive.copy(m.color).multiplyScalar(0.5)
    },
    frame: (dt: number, time: number, roll: number, live: (st: number, v: number) => number, cue: { x: number; hurry: number }) => {
      rubber.offset.x = -(roll / STEP_X) % 1
      mood -= Math.sign(mood) * Math.min(Math.abs(mood), dt)
      keys.forEach((row, st) => row.forEach((k, v) => {
        k.press = Math.max(0, k.press - dt * 5)
        const on = live(st, v)
        k.root.position.z = 0.84 - Math.sin(k.press * Math.PI) * 0.08
        k.mat.emissiveIntensity = on ? on * (0.3 + 0.22 * Math.sin(time * 6)) : 0
        k.root.scale.setScalar(1 + (on > 1 ? 0.05 + Math.sin(time * 6) * 0.04 : 0))
      }))
      for (const d of domes) {
        d.press = Math.max(0, d.press - dt * 4.5)
        d.cap.position.y = -Math.sin(d.press * Math.PI) * 0.14
      }
      rigs.forEach((g, i) => {
        g.rotation.z = Math.sin(time * 1.3 + i) * 0.018
        const s = streams[i]
        s.t = Math.max(0, s.t - dt)
        s.o.visible = s.t > 0
        const k = 1 - s.t / 0.32
        s.o.scale.set(1 - k * 0.5, s.len * Math.min(1, k * 3), 1 - k * 0.5)
        g.scale.set(1 + (s.t > 0 ? Math.sin(k * Math.PI) * 0.1 : 0), 1 - (s.t > 0 ? Math.sin(k * Math.PI) * 0.09 : 0), 1 + (s.t > 0 ? Math.sin(k * Math.PI) * 0.1 : 0)).multiplyScalar(1.2)
      })
      for (const tv of tvs) {
        tv.g.position.y += ((tv.on ? 4.7 : 9.6) - tv.g.position.y) * Math.min(1, dt * 7)
        tv.slot.rotation.y = Math.sin(time * 0.9) * 0.5
      }
      playChef(dt, time, mood, cue.x, cue.hurry)
      for (let i = boxes.length - 1; i >= 0; i--) {
        const b = boxes[i]
        b.t += dt
        // накрыла торт сверху, пружинка, уехала вправо
        const f = Math.min(1, b.t / 0.32)
        b.g.position.y = 0.05 + (1 - f * f) * 2.6
        const sq = b.t > 0.32 && b.t < 0.55 ? Math.sin(((b.t - 0.32) / 0.23) * Math.PI) * 0.14 : 0
        b.g.scale.set(1 + sq, 1 - sq, 1 + sq)
        if (b.t > 0.75) b.g.position.x += (1.5 + (b.t - 0.75) * 16) * dt
        if (b.t > 2) scene.remove(b.g), boxes.splice(i, 1)
      }
      bitM.count = 0
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= dt
        if (b.life <= 0) {
          bits.splice(i, 1)
          continue
        }
        b.v.y -= dt * 8
        b.p.addScaledVector(b.v, dt)
        bitM.setMatrixAt(bitM.count, mx.compose(b.p, qt, sc.setScalar(b.size * Math.min(1, (b.life / b.max) * 2))))
        bitM.setColorAt(bitM.count++, b.col)
      }
      bitM.instanceMatrix.needsUpdate = true
      if (bitM.instanceColor) bitM.instanceColor.needsUpdate = true
      cam.position.set(home.x + Math.sin(time * 0.4) * 0.12, home.y, home.z)
      cam.lookAt(look)
      odd = !odd
      if (odd) r.shadowMap.needsUpdate = true
      else r.info.render.frame++ // тени — через кадр; без сдвига счётчика копии рисовались бы на вчерашних местах
      r.render(scene, cam)
    },
    dispose: () => {
      ro.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        for (const x of [m.material].flat()) (x as THREE.MeshStandardMaterial).map?.dispose(), x.dispose()
      })
      geos.forEach((g) => g.dispose())
      bitM.dispose()
      sun.shadow.map?.dispose()
      env.dispose()
      r.dispose()
      r.forceContextLoss()
    },
  }
}
