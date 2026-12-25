// варианты иконки mini-you, вторая серия: один предмет в кадре, цвета игры. window.__png(n) — рисунок 1024 × 1024
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { loadHero } from '../../src/scenes/rooms/heroes'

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
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
r.setSize(N, N, false)
r.setClearColor(0, 0)
r.toneMapping = THREE.ACESFilmicToneMapping
const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture

/** Маленькая ты: герой игры с большой головой, холодный контровой свет; прозрачный фон. */
async function mini(o: { yaw?: number; cam: number[]; look: number[]; fov: number }) {
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(o.fov, 1, 0.01, 50)
  s.environment = env
  s.environmentIntensity = 0.22
  const l = (col: number, k: number, x: number, y: number, z: number) => {
    const d = new THREE.DirectionalLight(col, k)
    d.position.set(x, y, z)
    s.add(d)
  }
  l(0xfff0e4, 2.6, 1.2, 1.6, 3)
  l(0x4a8cff, 6, -2.5, 1.6, -1.6)
  l(0xb46aff, 5, 2.5, 1.2, -2)
  const rnd = Math.random
  Math.random = () => 0 // движение — всегда с одного и того же кадра
  const h = await loadHero('Female_Adult_08', 1.7).finally(() => (Math.random = rnd))
  h.group.visible = true
  h.update(0.01)
  h.group.rotation.y = o.yaw ?? 0
  let head: THREE.Object3D | null = null
  h.group.traverse((b) => { if (!head && /head$/i.test(b.name)) head = b })
  ;(window as any).__head = (head as any)?.name
  ;(head as THREE.Object3D | null)?.scale.setScalar(2.35)
  h.group.scale.set(1.14, 0.9, 1.14) // коренастая фигурка-значок, а не худой манекен
  h.group.updateMatrixWorld(true)
  s.add(h.group)
  c.position.set(o.cam[0], o.cam[1], o.cam[2])
  c.lookAt(o.look[0], o.look[1], o.look[2])
  await new Promise((f) => setTimeout(f, 500))
  r.render(s, c)
  const [cv, g] = canvas()
  g.drawImage(r.domElement, 0, 0)
  return cv
}
/** Пустота меню PS2: тёмно-синий, туман света и редкие искры. */
const voidBg = (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#050a26'], [0.55, '#0d1f66'], [1, '#02040f']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 560, 560, [[0, '#5a9cffcc'], [0.4, '#2a55d877'], [1, '#0a1a5a00']])
}
const logo = (g: G, x: number, y: number, px: number, blur = 0.5) => {
  g.save()
  g.font = `italic 900 ${px}px 'Trebuchet MS'`
  g.textAlign = 'center'
  g.shadowColor = '#8cbeff'
  g.shadowBlur = px * blur
  g.fillStyle = '#fff'
  g.fillText('mini-you', x, y)
  g.shadowBlur = 0
  g.fillText('mini-you', x, y)
  g.restore()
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

const save = async (g: G) => {
  voidBg(g)
  // круг света под ногами — значок парит над ним
  radial(g, 512, 905, 330, [[0, '#d8ecffee'], [0.25, '#6ab0ffaa'], [1, '#2a60ff00']], 0.2)
  const m = await mini({ yaw: -0.25, cam: [0, 1.1, 5.2], look: [0, 0.93, 0], fov: 23 })
  g.save()
  g.shadowColor = '#5aa4ff'
  g.shadowBlur = 70
  g.drawImage(m, 0, -20)
  g.restore()
}
const button = async (g: G) => {
  g.fillStyle = linear(g, 0, N, [[0, '#101a4a'], [1, '#02030c']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 512, 560, [[0, '#4a78ffaa'], [1, '#1a30a000']])
  const R = 390
  const disc = (x: number, y: number, q: number) => (g.beginPath(), g.arc(x, y, q, 0, 7))
  g.save()
  g.shadowColor = '#000c'; g.shadowBlur = 60; g.shadowOffsetY = 30
  g.fillStyle = linear(g, 512 - R, 512 + R, [[0, '#8f94ac'], [0.5, '#3a3d50'], [1, '#14151f']])
  disc(512, 512, R); g.fill()
  g.restore()
  g.save()
  disc(512, 512, R - 26); g.clip()
  g.fillStyle = linear(g, 140, 890, [[0, '#3a3c52'], [0.5, '#15162a'], [1, '#070816']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 860, 420, [[0, '#5a78ffdd'], [0.5, '#3a48c866'], [1, '#2a30a000']], 0.8)
  // силуэт той же маленькой тебя — светящийся знак, как ✕ на кнопке
  const [sil, sg] = canvas()
  sg.drawImage(await mini({ yaw: 0, cam: [0, 1.1, 5.2], look: [0, 0.95, 0], fov: 35 }), 0, 0)
  sg.globalCompositeOperation = 'source-in'
  sg.fillStyle = linear(sg, 200, 840, [[0, '#ffffff'], [1, '#aab4ff']])
  sg.fillRect(0, 0, N, N)
  for (const [blur, col] of [[100, '#7f92ff'], [40, '#aab4ff'], [12, '#e0e4ff']] as const) {
    g.shadowBlur = blur
    g.shadowColor = col
    g.drawImage(sil, 0, 14)
  }
  g.shadowBlur = 0
  g.fillStyle = linear(g, 160, 480, [[0, '#ffffffb0'], [1, '#ffffff10']])
  g.beginPath(); g.ellipse(512, 300, 290, 150, 0, 0, 7); g.fill()
  g.restore()
}
let frame: HTMLCanvasElement
const night = async (g: G) => {
  frame = await room()
  g.imageSmoothingQuality = 'high'
  // крупно: телевизор, полосы жалюзи и лампа; комната чуть светлее — иконка маленькая
  const K = 0.5, X = 0.285, Y = 0.175
  const at = (x: number, y: number) => [((x - X) / K) * N, ((y - Y) / K) * N] as const
  g.filter = 'brightness(1.75) saturate(1.15)'
  g.drawImage(frame, X * 1000, Y * 1000, K * 1000, K * 1000, 0, 0, N, N)
  g.filter = 'none'
  // на экране — маленькая ты
  const p = [at(0.441, 0.366), at(0.651, 0.359), at(0.652, 0.535), at(0.437, 0.528)]
  g.save()
  g.beginPath()
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  g.clip()
  const [cx, cy] = at(0.545, 0.447)
  g.fillStyle = '#0c1f78'
  g.fillRect(0, 0, N, N)
  radial(g, cx, cy, 250, [[0, '#a8d8ff'], [0.5, '#3f7cf0'], [1, '#0c1f7800']])
  const m = await mini({ yaw: -0.1, cam: [0, 1.4, 4], look: [0, 1.3, 0], fov: 21 })
  g.drawImage(m, cx - 230, cy - 215, 460, 460)
  g.fillStyle = '#00083026'
  for (let y = 0; y < N; y += 10) g.fillRect(0, y, N, 4)
  g.restore()
  g.globalCompositeOperation = 'screen'
  radial(g, cx, cy, 560, [[0, '#3a70ff66'], [1, '#1030a000']])
  g.globalCompositeOperation = 'source-over'
}
const box = async (g: G) => {
  const [cv, k] = canvas(720, 1020)
  k.save()
  k.scale(720 / N, 1020 / N)
  voidBg(k)
  k.restore()
  const m = await mini({ yaw: -0.2, cam: [0, 1.4, 4], look: [0, 1.3, 0], fov: 19 })
  k.shadowColor = '#5aa4ff'; k.shadowBlur = 60
  k.drawImage(m, -150, 150, 1020, 1020)
  k.shadowBlur = 0
  k.fillStyle = linear(k, 780, 1020, [[0, '#02040f00'], [0.6, '#02040fee']])
  k.fillRect(0, 780, 720, 240)
  logo(k, 360, 950, 150)
  k.fillStyle = '#05060c'; k.fillRect(0, 0, 720, 84)
  k.fillStyle = '#9aa6ff'; k.fillRect(0, 84, 720, 5)
  k.font = "600 40px 'Trebuchet MS'"; k.fillStyle = '#dfe6ff'; k.fillText('DIGITAL TWIN', 34, 57)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 16
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, 0.01, 50)
  s.environment = env
  s.environmentIntensity = 0.5
  const plastic = new THREE.MeshPhysicalMaterial({ color: 0x0a0c18, roughness: 0.25, clearcoat: 1 })
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.13), plastic)
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.346), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }))
  face.position.z = 0.0665
  b.add(face)
  b.rotation.set(0.03, 0.36, 0.05)
  s.add(b)
  const d = new THREE.DirectionalLight(0x6a9cff, 5)
  d.position.set(-3, 1, 1)
  s.add(d)
  c.position.set(0, 0, 3.75)
  r.render(s, c)
  g.fillStyle = linear(g, 0, N, [[0, '#4a6ae0'], [1, '#141c5c']])
  g.fillRect(0, 0, N, N)
  radial(g, 512, 512, 600, [[0, '#a8d0ffcc'], [1, '#3a60e000']])
  g.shadowColor = '#000a'; g.shadowBlur = 50; g.shadowOffsetY = 26
  g.drawImage(r.domElement, 0, 0)
  g.shadowColor = 'transparent'
}
const full: HTMLCanvasElement[] = []
;(window as any).__png = (n: number) => full[n - 1].toDataURL('image/png')
for (const [i, draw] of [save, button, night, box].entries()) {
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
