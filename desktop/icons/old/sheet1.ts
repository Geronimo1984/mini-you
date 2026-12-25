// варианты иконки приложения из моделей игры; window.__png(n) — готовый рисунок 1024×1024 для icon.swift
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { realModel } from '../../src/scenes/rooms/models'

const N = 1024
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
r.setSize(N, N, false)
r.toneMapping = THREE.NoToneMapping // цвета сочные, без выбеливания
const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture

type Shot = { name: string; bg: [string, string, string]; make: (s: THREE.Scene, c: THREE.PerspectiveCamera) => Promise<void>; post?: (g: CanvasRenderingContext2D) => void; pop?: number }
const backdrop = ([a, b, glow]: [string, string, string], draw?: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  const l = g.createLinearGradient(0, 0, 0, N)
  l.addColorStop(0, a)
  l.addColorStop(1, b)
  g.fillStyle = l
  g.fillRect(0, 0, N, N)
  const q = g.createRadialGradient(N / 2, N * 0.52, 0, N / 2, N * 0.52, N * 0.55)
  q.addColorStop(0, glow)
  q.addColorStop(1, glow.slice(0, 7) + '00')
  g.fillStyle = q
  g.fillRect(0, 0, N, N)
  draw?.(g)
  return c
}
const aim = (c: THREE.PerspectiveCamera, p: number[], l: number[], fov: number) => {
  c.fov = fov
  c.position.set(p[0], p[1], p[2])
  c.lookAt(l[0], l[1], l[2])
  c.updateProjectionMatrix()
}
const fit = async (s: THREE.Scene, path: string, rot: [number, number, number], h = 1) => {
  const m = await realModel(path, h, 'max')
  const w = new THREE.Group()
  const b = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())
  m.position.sub(b)
  w.add(m)
  w.rotation.set(...rot)
  s.add(w)
  return w
}
// --- соединения: телевизор + лава-лампа + кристалл + медуза ---
const crystal = (h: number) => {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffb400, emissive: 0xff7a00, emissiveIntensity: 0.32, roughness: 0.2, envMapIntensity: 0.5, flatShading: true })
  const u = new THREE.Group()
  const up = new THREE.Mesh(new THREE.CylinderGeometry(0, h * 0.3, h / 2, 6), m), lo = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.3, 0, h / 2, 6), m)
  up.position.y = h / 4
  lo.position.y = -h / 4
  u.add(up, lo)
  u.rotation.y = 0.3
  return u
}
const jelly = async (h: number) => {
  const m = await realModel('decor/jellyfish.glb', h, 'max')
  m.position.sub(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()))
  m.traverse((o) => {
    const k = o as THREE.Mesh
    if (!k.isMesh) return
    k.renderOrder = 2
    for (const x of (Array.isArray(k.material) ? k.material : [k.material]) as THREE.MeshStandardMaterial[]) if (x.emissive) (x.emissive.set(0xff4fc0), (x.emissiveIntensity = 0.55))
  })
  const g = new THREE.Group()
  g.add(m)
  return g
}
const blob = (r: number, x: number, y: number, z = 0, sy = 1) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0x3fdc18, emissive: 0x1fb008, emissiveIntensity: 0.45, roughness: 0.3, envMapIntensity: 0.5 }))
  m.position.set(x, y, z)
  m.scale.y = sy
  m.renderOrder = 1
  return m
}
const lathe = (p: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(p.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60), 72), m)
/** Лампа пошире настоящей — чтобы в колбе была видна медуза; вместо крышки — кристалл. */
const jellyLamp = async (withJelly = true) => {
  const g = new THREE.Group()
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, metalness: 1, roughness: 0.16 })
  const wall: [number, number][] = [[0.27, -0.28], [0.285, -0.1], [0.26, 0.12], [0.2, 0.36], [0.15, 0.5]]
  const back = lathe(wall, new THREE.MeshBasicMaterial({ color: 0x2338d8, side: THREE.BackSide }))
  const glass = lathe(wall, new THREE.MeshPhysicalMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.16, roughness: 0.04, clearcoat: 1, depthWrite: false }))
  glass.renderOrder = 5
  g.add(back, glass, lathe([[0.28, -0.27], [0.24, -0.38], [0.17, -0.47], [0.2, -0.57], [0.29, -0.67], [0.29, -0.7], [0, -0.7]], chrome), lathe([[0.158, 0.48], [0.165, 0.52], [0.15, 0.56], [0, 0.565]], chrome))
  g.add(blob(0.2, 0, -0.27, 0, 0.5), blob(0.055, 0.13, -0.08, 0.05), blob(0.035, -0.13, 0.03, 0.08))
  if (withJelly) {
    const j = await jelly(0.62)
    j.position.set(0, 0.1, 0.02)
    j.rotation.set(0.12, 0.4, 0.1)
    g.add(j)
  }
  const c = crystal(0.4)
  c.position.y = 0.72
  g.add(c)
  return g
}
/** Рамка телевизора прямо по краям иконки: пластик, экран-«подушка», строки, блик, красный огонёк. */
const bezel = (g: CanvasRenderingContext2D) => {
  const screen = new Path2D('M 120 150 Q 512 96 904 150 Q 946 470 904 800 Q 512 850 120 800 Q 78 470 120 150 Z')
  g.save()
  g.clip(screen)
  g.fillStyle = '#00002026'
  for (let y = 0; y < N; y += 14) g.fillRect(0, y, N, 6)
  const v = g.createRadialGradient(512, 470, 260, 512, 470, 600)
  v.addColorStop(0, '#00000000')
  v.addColorStop(1, '#000010b0')
  g.fillStyle = v
  g.fillRect(0, 0, N, N)
  g.fillStyle = '#ffffff1c'
  g.fill(new Path2D('M 120 150 Q 512 96 904 150 L 830 230 Q 500 190 210 250 Q 150 420 170 640 L 110 700 Q 78 470 120 150 Z'))
  g.restore()
  const frame = new Path2D()
  frame.rect(0, 0, N, N)
  frame.addPath(screen)
  const p = g.createLinearGradient(0, 0, 0, N)
  p.addColorStop(0, '#6a5a9a')
  p.addColorStop(0.5, '#33285c')
  p.addColorStop(1, '#171030')
  g.fillStyle = p
  g.fill(frame, 'evenodd')
  g.lineWidth = 16
  g.strokeStyle = '#0a0618'
  g.stroke(screen)
  g.lineWidth = 4
  g.strokeStyle = '#a894e855'
  g.stroke(screen)
  g.fillStyle = '#ff4a4a'
  g.shadowColor = '#ff4a4a'
  g.shadowBlur = 24
  g.beginPath()
  g.arc(850, 905, 17, 0, 7)
  g.fill()
  g.shadowBlur = 0
  g.fillStyle = '#0a0618'
  for (let i = 0; i < 6; i++) g.fillRect(170 + i * 40, 885, 18, 42)
}
/** Свой рисунок — на экран модели телевизора (развёртка экрана приводится к целой картинке). */
const onScreen = (tv: THREE.Object3D, cv: HTMLCanvasElement) =>
  tv.traverse((o) => {
    const k = o as THREE.Mesh
    if (!k.isMesh || !/screen/i.test(o.name)) return
    k.geometry = k.geometry.clone()
    const uv = k.geometry.attributes.uv, u: number[] = [], v: number[] = []
    for (let i = 0; i < uv.count; i++) (u.push(uv.getX(i)), v.push(uv.getY(i)))
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v)
    k.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(u.flatMap((x, i) => [(x - u0) / (u1 - u0), (v[i] - v0) / (v1 - v0)]), 2))
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false
    k.material = new THREE.MeshBasicMaterial({ map: t, toneMapped: false })
  })
export const SHOTS: Shot[] = [
  { name: 'иконка-телевизор: лампа с медузой, крышка — кристалл', bg: ['#2a0f6a', '#7a1fa0', '#ff7ae0aa'], post: bezel, pop: 175, make: async (s, c) => {
    s.add(await jellyLamp())
    aim(c, [0, 0.12, 4], [0, 0.17, 0], 23)
  } },
  { name: 'та же лампа крупно, без телевизора', bg: ['#1c0b52', '#8a22b0', '#7dff5a77'], make: async (s, c) => {
    s.add(await jellyLamp())
    aim(c, [0, 0.12, 4], [0, 0.1, 0], 25)
  } },
  { name: 'телевизор, на экране медуза в лаве, над ним кристалл', bg: ['#3a1a8a', '#c0379a', '#ffd84a66'], make: async (s, c) => {
    const hs = new THREE.Scene(), hc = new THREE.PerspectiveCamera(24, 4 / 3, 0.01, 50)
    hs.background = new THREE.CanvasTexture(backdrop(['#1f6bff', '#07103f', '#6ad0ffcc']))
    ;(hs.background as THREE.Texture).colorSpace = THREE.SRGBColorSpace
    hs.environment = env
    const j = await jelly(1.15)
    j.rotation.set(0.1, 0.4, 0.35)
    hs.add(j, blob(0.13, -0.52, -0.3), blob(0.08, 0.5, 0.3), blob(0.18, 0.55, -0.52, -0.2, 0.8), blob(0.05, -0.4, 0.2))
    aim(hc, [0, 0, 3], [0, 0, 0], 24)
    await new Promise((f) => setTimeout(f, 500))
    r.render(hs, hc)
    const cv = document.createElement('canvas')
    cv.width = 1024; cv.height = 768
    const g = cv.getContext('2d')!
    g.drawImage(r.domElement, 0, 0, 1024, 768)
    g.fillStyle = '#00103030'
    for (let y = 0; y < 768; y += 14) g.fillRect(0, y, 1024, 5)
    const tv = await fit(s, 'tv.glb', [0.08, -0.3, 0])
    onScreen(tv, cv)
    tv.position.y = -0.16
    const k = crystal(0.42)
    k.position.set(0, 0.42, 0)
    k.rotation.z = 0.08
    s.add(k)
    aim(c, [0, 0.12, 3], [0, 0.04, 0], 24)
  } },
  { name: 'иконка-телевизор: медуза внутри кристалла, вокруг лава', bg: ['#0a1a7a', '#1f0a4a', '#3ac0ffaa'], post: bezel, make: async (s, c) => {
    const k = crystal(1.28)
    k.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) (m.material = new THREE.MeshPhysicalMaterial({ color: 0xffb400, emissive: 0xff9000, emissiveIntensity: 0.45, envMapIntensity: 0.5, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, flatShading: true, depthWrite: false })), (m.renderOrder = 5)
    })
    const j = await jelly(0.72)
    j.rotation.set(0.1, 0.4, 0.12)
    s.add(k, j, blob(0.13, -0.62, -0.42), blob(0.09, 0.6, 0.42), blob(0.17, 0.62, -0.5, -0.1, 0.85), blob(0.06, -0.55, 0.35))
    aim(c, [0, 0.1, 4], [0, -0.06, 0], 27)
  } },
]
const full: HTMLCanvasElement[] = []
;(window as any).__png = (n: number) => full[n - 1].toDataURL('image/png')
const grid = document.getElementById('g')!
for (const [i, sh] of SHOTS.entries()) {
  const cell = document.createElement('div')
  cell.className = 'c'
  grid.append(cell)
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(25, 1, 0.01, 50)
  s.background = new THREE.CanvasTexture(backdrop(sh.bg))
  ;(s.background as THREE.Texture).colorSpace = THREE.SRGBColorSpace
  s.environment = env
  s.environmentIntensity = 0.7
  const key = new THREE.DirectionalLight(0xffffff, 1.7), rim = new THREE.DirectionalLight(0xff7ae0, 1.6)
  key.position.set(1.5, 2, 3); rim.position.set(-2, 1.5, -1.5)
  s.add(key, rim)
  try { await sh.make(s, c) } catch (e) { cell.append(String(e)) }
  await new Promise((f) => setTimeout(f, 600))
  r.render(s, c)
  const big = document.createElement('canvas')
  big.className = 'big'
  big.width = big.height = N
  const g = big.getContext('2d')!
  g.beginPath(); g.roundRect(0, 0, N, N, N * 0.225); g.clip()
  g.drawImage(r.domElement, 0, 0)
  sh.post?.(g)
  if (sh.pop) { // верх предмета выступает из экрана поверх рамки
    s.background = null
    r.setClearColor(0, 0)
    r.render(s, c)
    g.save()
    g.beginPath(); g.rect(0, 0, N, sh.pop); g.clip()
    g.shadowColor = '#000a'; g.shadowBlur = 30; g.shadowOffsetY = 12
    g.drawImage(r.domElement, 0, 0)
    g.restore()
  }
  const shine = g.createLinearGradient(0, 0, 0, N * 0.5)
  shine.addColorStop(0, '#ffffff38'); shine.addColorStop(1, '#ffffff00')
  g.fillStyle = shine; g.fillRect(0, 0, N, N * 0.5)
  full.push(big)
  const sm = document.createElement('canvas')
  sm.className = 'sm'; sm.width = sm.height = 96
  const sg = sm.getContext('2d')!; sg.imageSmoothingQuality = 'high'; sg.drawImage(big, 0, 0, 96, 96)
  const cap = document.createElement('div')
  cap.append(String(i + 1), sm)
  cell.append(big, cap)
}
document.title = 'готово'
