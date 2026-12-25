import * as THREE from 'three'

// Продукты-персонажи для кассы: круглые, глянцевые, с лицом, ручками и ножками. Всё из простых форм, без файлов моделей.
// Лицом — к +z, стоят на y = 0, рост около 1.

type M = THREE.Material
const mats = new Map<string, M>()
const mat = (col: string, rough = 0.32, coat = 0.7): M => {
  const k = col + rough + coat
  let m = mats.get(k)
  if (!m) mats.set(k, (m = new THREE.MeshPhysicalMaterial({ color: col, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.2 })))
  return m
}
const mesh = (g: THREE.BufferGeometry, m: M, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  return o
}
const ball = (r: number, m: M, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  const o = mesh(new THREE.SphereGeometry(r, 32, 24), m, x, y, z)
  o.scale.set(sx, sy, sz)
  return o
}
/** Тело вращения по точкам [радиус, высота], сглаженное. */
const lathe = (pts: [number, number][], m: M) =>
  mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(50).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 48), m)
/** Плоская форма с толщиной и круглыми краями. */
const slab = (s: THREE.Shape, depth: number, bevel: number, m: M) => {
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 8, curveSegments: 32 })
  g.translate(0, 0, -depth / 2)
  return mesh(g, m)
}
const box = (w: number, h: number, r: number) => {
  const s = new THREE.Shape()
  const x = -w / 2, y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y)
  return s
}
const tube = (pts: [number, number, number][], r: number, m: M) =>
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 10), m)

const INK = '#3a1d3a'
function face(g: THREE.Group, y: number, z: number, k = 1, mood = 0) {
  const f = new THREE.Group()
  for (const d of [-1, 1]) {
    f.add(ball(0.052, mat(INK, 0.12, 1), d * 0.125, 0, 0, 1, 1.3, 0.5))
    f.add(ball(0.019, mat('#ffffff', 0.3, 0), d * 0.125 + 0.016, 0.03, 0.024, 1, 1, 0.5))
    f.add(ball(0.045, mat('#ff7d9c', 0.6, 0), d * 0.215, -0.07, -0.01, 1.2, 0.75, 0.3))
  }
  if (mood === 1) f.add(ball(0.045, mat('#8a2140', 0.4, 0.4), 0, -0.07, 0, 1, 1.05, 0.4), ball(0.026, mat('#ff8a9a', 0.5, 0.2), 0, -0.092, 0.012, 1, 0.7, 0.4))
  else f.add(tube([[-0.045, -0.05, 0.005], [0, -0.085, 0.01], [0.045, -0.05, 0.005]], 0.012, mat(INK, 0.3, 0.4)))
  f.name = 'face'
  f.position.set(0, y, z)
  f.scale.setScalar(k)
  g.add(f)
}
/** Ручки и ножки: группы armL/armR/legL/legR вращаются от плеча и бедра. */
function limbs(g: THREE.Group, w: number, y: number, col: string, shoe: string, hip = 0.12) {
  for (const d of [-1, 1]) {
    const arm = new THREE.Group()
    arm.name = d < 0 ? 'armL' : 'armR'
    arm.position.set(d * w, y, 0.02)
    arm.add(tube([[0, 0, 0], [d * 0.07, -0.05, 0.02], [d * 0.13, -0.02, 0.05]], 0.026, mat(col)), ball(0.046, mat(col), d * 0.14, -0.01, 0.05))
    const leg = new THREE.Group()
    leg.name = d < 0 ? 'legL' : 'legR'
    leg.position.set(d * hip, 0.24, 0)
    leg.add(tube([[0, 0, 0], [0, -0.09, 0.01], [0, -0.17, 0]], 0.032, mat(col)), ball(0.072, mat(shoe, 0.25, 1), 0, -0.19, 0.035, 0.95, 0.68, 1.4), ball(0.074, mat('#ffffff', 0.5, 0.2), 0, -0.215, 0.035, 0.98, 0.34, 1.42))
    g.add(arm, leg)
  }
}

const donut = (g: THREE.Group) => {
  const b = new THREE.Group()
  b.add(mesh(new THREE.TorusGeometry(0.25, 0.155, 32, 64), mat('#e8a052', 0.5, 0.25)))
  // глазурь с волнистым краем
  const t = new THREE.TorusGeometry(0.25, 0.166, 32, 96)
  const p = t.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i))
    const wave = 0.02 + Math.sin(a * 9) * 0.022 + Math.sin(a * 5 + 1) * 0.014
    if (p.getZ(i) < wave) {
      const k = 0.8
      p.setXYZ(i, Math.cos(a) * (0.25 + (r - 0.25) * k), Math.sin(a) * (0.25 + (r - 0.25) * k), p.getZ(i) * k)
    }
  }
  t.computeVertexNormals()
  b.add(mesh(t, mat('#ff6fb0', 0.16, 1)))
  const cols = ['#ffffff', '#ffe14a', '#5ad8ff', '#8a5cff', '#7dea6a']
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4, u = 0.65 + ((i * 7) % 10) / 9 * 1.8 // угол вокруг трубки, 90° — лицом к зрителю
    if (Math.sin(a) < 0.1) continue
    const r = 0.25 + Math.cos(u) * 0.168
    const s = mesh(new THREE.CapsuleGeometry(0.012, 0.035, 4, 8), mat(cols[i % 5], 0.3, 0.8), Math.cos(a) * r, Math.sin(a) * r, Math.sin(u) * 0.168)
    s.rotation.set(0.3, 0, i * 1.7)
    b.add(s)
  }
  b.position.y = 0.62
  g.add(b)
  face(g, 0.41, 0.17, 0.82, 1)
  limbs(g, 0.39, 0.55, '#d98a40', '#8a5cff')
}
const milk = (g: THREE.Group) => {
  g.add(slab(box(0.44, 0.5, 0.05), 0.36, 0.035, mat('#fbfdff', 0.35, 0.6)))
  g.children[0].position.y = 0.48
  const wave = slab(box(0.45, 0.17, 0.05), 0.37, 0.035, mat('#3fa4ff', 0.25, 0.9))
  wave.position.y = 0.3
  g.add(wave)
  const roof = new THREE.Shape()
  roof.moveTo(-0.2, 0)
  roof.lineTo(0.2, 0)
  roof.lineTo(0.035, 0.18)
  roof.lineTo(-0.035, 0.18)
  const r = slab(roof, 0.43, 0.035, mat('#3fa4ff', 0.25, 0.9))
  r.rotation.y = Math.PI / 2
  r.position.y = 0.76
  const top = slab(box(0.46, 0.09, 0.02), 0.03, 0.02, mat('#ffffff', 0.35, 0.6))
  top.position.y = 1.0
  g.add(r, top)
  face(g, 0.58, 0.222)
  limbs(g, 0.255, 0.5, '#dcecff', '#ff5470')
}
const apple = (g: THREE.Group) => {
  const b = lathe([[0, -0.26], [0.1, -0.3], [0.24, -0.24], [0.36, -0.03], [0.36, 0.14], [0.25, 0.29], [0.1, 0.29], [0, 0.2]], mat('#ff3b4e', 0.18, 1))
  b.position.y = 0.52
  const leaf = ball(0.1, mat('#5fd04a', 0.3, 0.8), 0.13, 0.9, 0, 1.25, 0.32, 0.65)
  leaf.rotation.z = 0.45
  g.add(b, tube([[0, 0.7, 0], [0.01, 0.82, 0], [0.05, 0.93, 0]], 0.026, mat('#7a4a2a', 0.6, 0.1)), leaf)
  face(g, 0.55, 0.352, 1, 1)
  limbs(g, 0.34, 0.5, '#e02c42', '#ffd23f')
}
const soda = (g: THREE.Group) => {
  const b = lathe([[0, 0.2], [0.18, 0.2], [0.245, 0.26], [0.25, 0.32], [0.25, 0.8], [0.24, 0.86], [0.2, 0.92]], mat('#28c76a', 0.15, 1))
  const rim = mesh(new THREE.TorusGeometry(0.195, 0.022, 14, 48), mat('#e8eef6', 0.12, 1), 0, 0.925, 0)
  rim.rotation.x = Math.PI / 2
  g.add(b, rim, mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 40), mat('#cdd6e2', 0.2, 1), 0, 0.912, 0))
  g.add(mesh(new THREE.CylinderGeometry(0.2535, 0.2535, 0.09, 48), mat('#ffe14a', 0.2, 1), 0, 0.36, 0), mesh(new THREE.CylinderGeometry(0.2535, 0.2535, 0.035, 48), mat('#ffffff', 0.2, 1), 0, 0.44, 0))
  g.add(tube([[0.05, 0.9, 0], [0.07, 1.08, 0], [0.1, 1.15, 0.02], [0.2, 1.19, 0.04]], 0.024, mat('#ff5470', 0.25, 0.9)))
  face(g, 0.67, 0.247)
  limbs(g, 0.245, 0.58, '#1fae5a', '#ffffff')
}
const cone = (g: THREE.Group) => {
  const waf = mesh(new THREE.CylinderGeometry(0.23, 0.13, 0.36, 40), mat('#f0a94e', 0.55, 0.2), 0, 0.38, 0)
  g.add(waf)
  for (let i = 0; i < 12; i++) for (const d of [-1, 1]) {
    const pts: [number, number, number][] = []
    for (let k = 0; k <= 6; k++) {
      const a = (i / 12) * Math.PI * 2 + d * k * 0.13, r = 0.133 + (k / 6) * 0.1
      pts.push([Math.cos(a) * r, 0.2 + (k / 6) * 0.36, Math.sin(a) * r])
    }
    g.add(tube(pts, 0.008, mat('#c97c2c', 0.6, 0.1)))
  }
  const pink = mat('#ff9fd0', 0.3, 0.8)
  g.add(ball(0.29, pink, 0, 0.72, 0, 1, 0.92, 1))
  for (let i = 0; i < 11; i++) g.add(ball(0.082, pink, Math.cos((i / 11) * 6.283) * 0.235, 0.565 - (i % 3) * 0.014, Math.sin((i / 11) * 6.283) * 0.235))
  g.add(lathe([[0, 0.86], [0.1, 0.86], [0.25, 0.86], [0.225, 0.93], [0.15, 1.01], [0.08, 1.04], [0, 1.04]], mat('#fff6e4', 0.35, 0.7)), ball(0.07, mat('#ff2f4c', 0.1, 1), 0, 1.08, 0), tube([[0, 1.13, 0], [0.02, 1.2, 0], [0.08, 1.25, 0]], 0.01, mat('#5a8a30')))
  face(g, 0.73, 0.285, 0.95, 1)
  limbs(g, 0.25, 0.6, '#ff8ac4', '#38c8ff', 0.08)
}
const cheese = (g: THREE.Group) => {
  const s = new THREE.Shape()
  s.moveTo(-0.33, 0)
  s.lineTo(0.33, 0)
  s.lineTo(0.33, 0.26)
  s.lineTo(-0.27, 0.5)
  s.quadraticCurveTo(-0.33, 0.52, -0.33, 0.44)
  const b = slab(s, 0.3, 0.045, mat('#ffc62e', 0.3, 0.7))
  b.position.y = 0.26
  g.add(b)
  for (const [x, y, r] of [[-0.24, 0.66, 0.055], [0.27, 0.33, 0.045], [-0.27, 0.35, 0.05], [0.16, 0.56, 0.035]] as const) g.add(ball(r, mat('#e89a12', 0.5, 0.3), x, y, 0.19, 1, 1, 0.28))
  face(g, 0.47, 0.198, 0.95)
  limbs(g, 0.365, 0.42, '#f0ae1c', '#ff6fb0', 0.15)
}
const eggplant = (g: THREE.Group) => {
  const b = new THREE.Group()
  b.add(lathe([[0, -0.33], [0.14, -0.31], [0.29, -0.2], [0.32, -0.05], [0.25, 0.12], [0.19, 0.26], [0.1, 0.34], [0, 0.35]], mat('#8f5bff', 0.22, 1)))
  b.position.y = 0.56
  // шапочка баклажана — листьями
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283
    const l = ball(0.12, mat('#56c945', 0.35, 0.7), Math.cos(a) * 0.13, 0.88, Math.sin(a) * 0.13, 1.25, 0.28, 0.6)
    l.rotation.set(0, -a, -0.35)
    g.add(l)
  }
  g.add(b, tube([[0, 0.88, 0], [0, 0.98, 0], [0.05, 1.06, 0]], 0.028, mat('#3f9a34')))
  face(g, 0.53, 0.312)
  limbs(g, 0.295, 0.55, '#7a48e6', '#ffe14a', 0.1)
}

/** Кто есть на кассе: цвет пакета и сборка. Цвет персонажа и пакета совпадает. */
export const CAST: { id: string; bag: string; make: (g: THREE.Group) => void }[] = [
  { id: 'soda', bag: '#28c76a', make: soda },
  { id: 'cheese', bag: '#ffc62e', make: cheese },
  { id: 'milk', bag: '#3fa4ff', make: milk },
  { id: 'donut', bag: '#ff6fb0', make: donut },
  { id: 'apple', bag: '#ff3b4e', make: apple },
  { id: 'eggplant', bag: '#8f5bff', make: eggplant },
  { id: 'icecream', bag: '#ff9fd0', make: cone },
]
export function makeFood(i: number): THREE.Group {
  const g = new THREE.Group()
  CAST[i].make(g)
  return g
}
