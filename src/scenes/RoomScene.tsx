import { useEffect, useRef } from 'react'
import { giftLeft } from '../lib/gifts'
import { t as tr } from '../lib/i18n'
import { realModel } from './rooms/models'
import { homeDecor } from './rooms/decor'
import { roomBus } from './rooms/roomBus'
import * as THREE from 'three'
import { takeRenderer } from './rooms/gl'
import { QUALITY, qualityWatch, SCALE } from './rooms/quality'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

const BASE = import.meta.env.BASE_URL
const DPR = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)

// камера исходного кадра комнаты: из этой точки и под этим углом комната выглядит как в ролике
/** Модели комнаты грузятся и разбираются один раз за сеанс: при возвращении в комнату — готовые копии, без лага. */
const glbScenes = new Map<string, Promise<THREE.Group>>()
const loadGlb = (url: string) => {
  if (!glbScenes.has(url)) glbScenes.set(url, new GLTFLoader().loadAsync(url).then((g) => g.scene))
  return glbScenes.get(url)!.then((g) => g.clone(true))
}

const FW = 736
const FH = 1308
const VFOV = 62 // вертикальный угол обзора, градусы
const TAN = Math.tan((VFOV * Math.PI) / 360)
const ASP = FW / FH
// стартовый вид как на референсе игрока: камера та же, но обзор шире и взгляд чуть вверх — виден весь вентилятор
const VIEW_ZOOM = 0.814 // во сколько раз мельче, чем на кадре расстановки (угол обзора — выставлен хозяйкой в превью)
const VIEW_TAN = TAN / VIEW_ZOOM

/** Луч камеры кадра через пиксель (px, py): направление в системе камеры (смотрит в -Z). */
const ray = (px: number, py: number) => new THREE.Vector3((px / FW * 2 - 1) * TAN * ASP, (1 - py / FH * 2) * TAN, -1)

// стены комнаты, снятые по кадру: плоскость = нормаль внутрь комнаты + точка
const BACK_Z = -3
const FLOOR_Y = -1.15
// стена с телевизором — прямо: у постера RHCP на ней левая и правая стороны одной высоты (310 и 313 px)
const BACK_YAW = 0
const BACK = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(Math.sin(BACK_YAW), 0, Math.cos(BACK_YAW)), new THREE.Vector3(0, 0, BACK_Z))
const corner = (px: number) => new THREE.Ray(new THREE.Vector3(), ray(px, 600).normalize()).intersectPlane(BACK, new THREE.Vector3())!
const LEFT = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0.55, 0, 0.83).normalize(), corner(240)) // с жалюзи
const RIGHT = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(-0.5, 0, 0.87).normalize(), corner(575)) // с Nirvana
const CEIL_Y = new THREE.Ray(new THREE.Vector3(), ray(391, 287).normalize()).intersectPlane(BACK, new THREE.Vector3())!.y // стык потолка с задней стеной в референсе — (600, 545)

/** Точка стены, которую видно через пиксель кадра. */
const onPlane = (pl: THREE.Plane, px: number, py: number) => new THREE.Ray(new THREE.Vector3(), ray(px, py).normalize()).intersectPlane(pl, new THREE.Vector3())!
/** x вертикальной стены на глубине z. */
const xAt = (pl: THREE.Plane, z: number) => -(pl.normal.z * z + pl.constant) / pl.normal.x

// кровать: в кадре дальний длинный край идёт от подушки у левой стены (170, 930) вправо-вниз к (736, 1010);
// при высоте покрывала BED_Y эти две точки задают её разворот. Изголовье — у левой стены
const BED_Y = -0.62 // лежим на кровати, голова приподнята: по размеру подушки в референсе камера ~0,6 м над покрывалом
const bedEdge = (px: number, py: number) => ray(px, py).multiplyScalar(BED_Y / ray(px, py).y)
// дальний край покрывала в референсе: от подушки (290, 1440) к (720, 1560) — в кадре расстановки (172, 920) → (476, 1005)
const BED_AXIS = bedEdge(476, 1005).sub(bedEdge(172, 920)).setY(0).normalize() // вдоль кровати
const BED_ACROSS = new THREE.Vector3(BED_AXIS.z, 0, -BED_AXIS.x).negate() // поперёк, к камере
const BED_HEAD = (() => {
  // от дальнего края назад вдоль оси — до левой стены
  const p = bedEdge(172, 920)
  const r = new THREE.Ray(p, BED_AXIS.clone().negate())
  return r.intersectPlane(LEFT, new THREE.Vector3()) ?? p
})()
// в референсе изножье кровати закругляется вниз под пакетом чипсов: пакет лежит на краю и свешивается
const BED_LEN = bedEdge(470, 1080).sub(BED_HEAD).dot(BED_AXIS)
const BED_WIDTH = 1.9
const bedAt = (u: number, v: number, y = BED_Y) => BED_HEAD.clone().addScaledVector(BED_AXIS, u).addScaledVector(BED_ACROSS, v).setY(y)

/** Предмет: рамка в пикселях кадра (x, y, ширина, высота) и к какой стене он прислонён. */
interface Item {
  id: string
  file: string
  box: [number, number, number, number]
  wall: THREE.Plane
  off: number // отступ центра от стены к камере, м
  fit?: 'w' | 'h' // по ширине или высоте подгонять размер
  rot?: [number, number, number] // свой поворот вместо стены (пакет на кровати)
  yaw?: number // поворот у стены, градусы: − — лицом налево, к кровати
  build?: () => THREE.Object3D // модель собирается в коде
  top?: boolean // совмещать с рамкой верх (низ предмета в кадре не виден)
  quad?: number[] // постер: углы в кадре (лв, пв, пн, лн — x, y попарно)
  exact?: boolean // рисунок ровно по углам, без продления за край кадра
  onBed?: boolean
}
// комод со всем, что на нём, в референсе ближе к кровати: рамки, сверенные с кадром, растут одним масштабом
// от середины передней кромки столешницы — телевизор, лампа и банка сохраняют места относительно комода
const GROUP_SCALE = 1.12
const GROUP_AT: [number, number] = [487, 742]
const grow = (r: [number, number, number, number]): [number, number, number, number] => [
  GROUP_AT[0] + (r[0] - GROUP_AT[0]) * GROUP_SCALE,
  GROUP_AT[1] + (r[1] - GROUP_AT[1]) * GROUP_SCALE,
  r[2] * GROUP_SCALE,
  r[3] * GROUP_SCALE,
]
const growPx = (x: number, y: number): [number, number] => [GROUP_AT[0] + (x - GROUP_AT[0]) * GROUP_SCALE, GROUP_AT[1] + (y - GROUP_AT[1]) * GROUP_SCALE]
const P = (r: [number, number, number, number]): [number, number, number, number] => [(r[0] * FW) / 100, (r[1] * FH) / 100, (r[2] * FW) / 100, (r[3] * FH) / 100]
const ITEMS: Item[] = [
  // комод, телевизор, лампа и чипсы в референсе чуть крупнее — ближе к нам (рамки на 7% больше от центра)
  { id: 'dresser', file: '', build: dresserModel, box: grow([237, 742, 500, 270]), wall: BACK, off: 0.3, top: true, yaw: -10 },
  { id: 'tv', file: 'tv.glb', box: grow([264, 487, 328, 256]), wall: BACK, off: 0.55, yaw: -15 }, // экран развёрнут к кровати (налево), откуда мы смотрим
  { id: 'lamp', file: '', build: lampModel, box: grow([620, 533, 111, 203]), wall: RIGHT, off: 0.25, fit: 'h' },
  { id: 'rhcp', file: 'poster_rhcp.png', box: P([54.4, 21.5, 17, 16.8]), wall: BACK, off: 0.004, quad: [399, 273, 530, 266, 532, 487, 399, 492], exact: true },
  { id: 'believe', file: 'poster_believe.png', box: P([10.5, 27.5, 22.5, 22.4]), wall: LEFT, off: 0.004, quad: [96, 374, 245, 400, 240, 659, 81, 634], exact: true },
  { id: 'nirvana', file: 'poster_nirvana.png', box: P([79.5, 25.5, 29.2, 23.5]), wall: RIGHT, off: 0.004, quad: [589, 350, 779, 319, 779, 630, 589, 633], exact: true },
  { id: 'southpark', file: 'poster_southpark.png', box: [0, 455, 48, 320], wall: LEFT, off: 0.004, quad: [-33, 446, 32, 450, 32, 722, -33, 725] }, // целый постер (Characters maxi, вертикальная вырезка): от правого края в кадре — влево по пропорции рисунка // все постеры вырезаны из референса по этим углам (poster_tex.py)
  { id: 'chips', file: 'store_bag.glb', box: [320, 969, 749, 492], wall: BACK, off: 0, rot: [-1.5, 0, 0.3], onBed: true } // развёрнутый пакет: рамка по его габариту в референсе с запасом,
]

// ---------- текстуры, нарисованные кодом: мелкий шум и рисунок, без запечённого света ----------

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...repeat)
  t.anisotropy = 4
  return t
}
const rnd = (() => {
  let s = 7
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
})()
/** Крашеная стена: тон, крупные мягкие пятна штукатурки, как в кадре, и мелкая «апельсиновая корка». */
const paint = (base: string, spread: number) =>
  canvasTex(128, 128, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 40; i++) {
      const x = rnd() * 128
      const y = rnd() * 128
      const r = 8 + rnd() * 22
      const gr = g.createRadialGradient(x, y, 0, x, y, r)
      const a = (rnd() - 0.5) * spread * 1.2
      gr.addColorStop(0, a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`)
      gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr
      g.fillRect(0, 0, 128, 128)
    }
    for (let i = 0; i < 2600; i++) {
      const a = (rnd() - 0.5) * spread
      g.fillStyle = a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`
      g.fillRect((rnd() * 128) | 0, (rnd() * 128) | 0, 1 + ((rnd() * 2) | 0), 1)
    }
  })
/** Дерево комода: продольные волокна и сучки. */
const woodTex = (base: string) =>
  canvasTex(256, 256, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 1) {
      const a = Math.sin(y * 0.35 + Math.sin(y * 0.05) * 4) * 0.06 + (rnd() - 0.5) * 0.05
      g.fillStyle = a > 0 ? `rgba(255,200,150,${a})` : `rgba(30,10,0,${-a})`
      g.fillRect(0, y, 256, 1)
    }
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = 'rgba(40,15,5,0.25)'
      g.beginPath()
      g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 8, 3 + rnd() * 2, 0, 0, Math.PI * 2)
      g.stroke()
    }
  })
/** Подушка: пухлая середина, к краям тоньше, углы приплюснуты «ушками», по краю — шов; чуть неровная, как примятая. */
const pillowGeo = (w: number, h: number, d: number) => {
  const g = new THREE.BoxGeometry(1, 1, 1, 24, 6, 18)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2
    const y = p.getY(i) * 2
    const z = p.getZ(i) * 2
    const puff = Math.pow(Math.max(0, (1 - x ** 4) * (1 - z ** 4)), 0.6) // 1 в середине, 0 на краях
    const dent = 1 - 0.12 * Math.exp(-((x + 0.15) ** 2 + (z - 0.1) ** 2) * 3) // примятость, где лежала голова
    p.setXYZ(i, (x * w) / 2 * (1 - 0.06 * (1 - puff)), ((y * h) / 2) * (0.08 + 0.92 * puff) * (y > 0 ? dent : 1), (z * d) / 2)
  }
  g.computeVertexNormals()
  return g
}
/** Тень жалюзи для лунного света из окна: светлые полосы ламелей. */
const blindsTex = () => {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 256, 256)
    for (let y = 4; y < 252; y += 20) {
      const gr = g.createLinearGradient(0, y, 0, y + 11)
      gr.addColorStop(0, 'rgba(255,255,255,0)')
      gr.addColorStop(0.4, 'rgba(255,255,255,1)')
      gr.addColorStop(1, 'rgba(255,255,255,0.2)')
      g.fillStyle = gr
      g.fillRect(20, y, 216, 11)
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

const mat = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o)

/** Части модели — в одну систему координат (одна матрица на всю модель). */
function baked(g: THREE.Group) {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.updateMatrix()
    m.geometry = m.geometry.clone().applyMatrix4(m.matrix)
    m.position.set(0, 0, 0)
    m.rotation.set(0, 0, 0)
    m.scale.set(1, 1, 1)
  })
  return g
}

/**
 * Комод из кадра (размеры — по пикселям ролика): слева и справа дверцы с филёнками, по центру колонка ящиков
 * с ручками; столешница со свесом, цоколь, зазоры между фасадами. Дерево — своя текстура, свет — от лампы.
 */
function dresserModel() {
  const k = 1 / 200
  const W = 500 // в референсе комод кончается у x 1090, перед правой стеной
  const H = 390 // до пола; низ в кадре закрыт кроватью
  const DEPTH = 170
  const g = new THREE.Group()
  const grainH = woodTex('#9a5a2c')
  const grainV = woodTex('#925428')
  grainV.rotation = Math.PI / 2
  const body = mat({ map: grainH, color: 0x8a5a40 })
  const face = mat({ map: grainV, color: 0xa86e48 })
  const drawer = mat({ map: grainH, color: 0xa86e48 })
  const dark = mat({ color: 0x1a0c06 })
  const box = (x: number, y: number, w: number, h: number, z: number, d: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w * k, h * k, d * k), m)
    b.position.set((x + w / 2 - W / 2) * k, (H - y - h / 2) * k, (z - d / 2) * k)
    g.add(b)
  }
  box(4, 8, W - 8, H - 22, -2, DEPTH - 4, body) // корпус
  box(0, 0, W, 9, 6, DEPTH + 6, mat({ map: grainH, color: 0x8a5a40 })) // столешница со свесом
  box(10, H - 14, W - 20, 14, -6, DEPTH - 12, dark) // цоколь
  box(4, 8, W - 8, H - 22, -1, 1, dark) // зазоры между фасадами
  const panel = (x: number, y: number, w: number, h: number, door: boolean) => {
    box(x, y, w, h, 2, 3, door ? face : drawer)
    if (door) {
      box(x + 10, y + 10, w - 20, h - 20, 3.2, 1.2, drawer) // выпуклая филёнка с рамкой
      box(x + 16, y + 16, w - 32, h - 32, 4.2, 1, face)
    }
  }
  panel(8, 12, 112, H - 30, true)
  panel(124, 12, 172, 58, false)
  panel(124, 74, 172, 58, false)
  panel(124, 136, 172, H - 154, true) // под ящиками — высокая филёнка, как в кадре
  panel(300, 12, W - 308, H - 30, true)
  // фасад из референса (front_tex.py) на всю высоту: сверху ящики и дверцы со светом лампы, к полу — уходит в тень
  const front = new THREE.TextureLoader().load(`${BASE}textures/dresser_front.png`)
  front.colorSpace = THREE.SRGBColorSpace
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(W * k, H * k), new THREE.MeshBasicMaterial({ map: front }))
  decal.position.set(0, (H / 2) * k, 6.4 * k) // чуть впереди лица столешницы (она на 6): в одной плоскости край комода мерцал
  g.add(decal)
  const knob = new THREE.MeshStandardMaterial({ color: 0x4a3018, metalness: 0.5, roughness: 0.4 }) // тёмные деревянные ручки
  for (const [x, y] of [[210, 41], [210, 103]]) {
    const kn = new THREE.Mesh(new THREE.SphereGeometry(5 * k, 10, 6), knob)
    kn.scale.z = 0.7
    kn.position.set((x - W / 2) * k, (H - y) * k, 6.5 * k)
    g.add(kn)
  }
  return baked(g)
}

/**
 * Настольная лампа (профиль снят по пикселям ролика): тёмный абажур — усечённый конус, лампочка внутри,
 * основание — тёмная круглая ваза. Абажур отбрасывает тень: свет идёт вниз на комод и вверх на постер.
 */
function lampModel() {
  const k = 1 / 200
  const lathe = (pts: [number, number][], seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * k, (203 - y) * k)), seg)
  const g = new THREE.Group()
  const shade = new THREE.Mesh(
    lathe([[56, 94], [53, 86], [43, 52], [31, 12], [25, 0]]), // классический абажур: открыт сверху и снизу
    mat({ color: 0x3e3060, side: THREE.DoubleSide, emissive: 0x1a0c06, emissiveIntensity: 1 }),
  )
  shade.name = 'shade'
  // изнанка абажура светится от лампочки — видна сверху вблизи
  const inner = new THREE.Mesh(
    lathe([[54.5, 94], [51.5, 86], [41.5, 52], [29.5, 12], [23.5, 1]]),
    new THREE.MeshBasicMaterial({ color: 0xc07848, side: THREE.DoubleSide }),
  )
  inner.name = 'bulb'
  const top = new THREE.Mesh(new THREE.TorusGeometry(25 * k, 1.6 * k, 6, 24), new THREE.MeshBasicMaterial({ color: 0xd89868 }))
  top.rotation.x = Math.PI / 2
  top.position.y = 203 * k
  top.name = 'bulb'
  // крышка только для тени (на экран не рисуется): в общем виде свет вниз, как в кадре; вблизи её тень снимаем
  const cap = new THREE.Mesh(lathe([[25, 0], [0, 0]]), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }))
  cap.name = 'cap'
  const base = new THREE.Mesh(
    lathe([[0, 92], [7, 92], [9, 102], [16, 108], [33, 113], [39, 126], [40, 160], [39, 188], [35, 199], [28, 203], [0, 203]]),
    new THREE.MeshStandardMaterial({ color: 0x3a3650, metalness: 0.35, roughness: 0.35, emissive: 0x0c0b16 }), // тёмная сине-фиолетовая глазурь с бликом, видна в полумраке, как в кадре
  )
  base.name = 'base' // тень вазы на стене шире её силуэта — в кадре её нет
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(13 * k, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 }))
  bulb.position.y = (203 - 84) * k
  bulb.name = 'bulb'
  // светящаяся нижняя кромка абажура — как в кадре
  const rim = new THREE.Mesh(new THREE.TorusGeometry(55 * k, 2.2 * k, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffb468 }))
  rim.rotation.x = Math.PI / 2
  rim.position.y = (203 - 93) * k
  rim.name = 'bulb'
  // горлышко под абажуром — тёплый светящийся конус, как в кадре
  const neck = new THREE.Mesh(lathe([[2, 92], [12, 98], [20, 106], [0, 106]], 16), new THREE.MeshBasicMaterial({ color: 0xff8a3a }))
  neck.name = 'neck'
  g.add(shade, inner, top, cap, base, bulb, rim, neck)
  return g
}

interface Sheet {
  map: THREE.Texture
  cell: [number, number]
  cols: number
  sheet: [number, number]
  frames: { cell: number; ms: number }[]
  avg: THREE.Color[] // средний цвет каждой ячейки — им светит телевизор
  i: number
  next: number
}

/**
 * Комната из кадра в настоящем 3D: стены, потолок, пол, кровать и мебель — геометрия со своими текстурами,
 * объём даёт свет — тёплая лампа под абажуром, мерцающий телевизор и лунные полосы от жалюзи, с тенями.
 * Камера и расстановка — как в кадре ролика; при выборе предмета — киношный подлёт к нему.
 */
export default function RoomScene({ hot, focus, dive = false }: { hot: string | null; focus: string | null; dive?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const hotRef = useRef(hot)
  hotRef.current = hot
  const focusRef = useRef(focus)
  focusRef.current = focus
  const diveRef = useRef(dive)
  diveRef.current = dive

  useEffect(() => {
    const gl = takeRenderer(ref.current!) // общий движок: шейдеры не пересобираются при каждом входе
    const renderer = gl.renderer
    const canvas = renderer.domElement
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.VSMShadowMap // мягкие тени с плавными переходами, как в кадре
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x05040a)
    scene.fog = new THREE.Fog(0x0c0a1c, 3, 9)
    const camera = new THREE.PerspectiveCamera(VFOV, ASP, 0.05, 30)
    if (import.meta.env.DEV) (window as unknown as { __room: unknown }).__room = { scene, camera, THREE } // ракурс и расстановка в превью (scripts/freecam.js, mover.js)

    const room: THREE.Object3D[] = []
    const add = (m: THREE.Mesh, cast = false) => {
      m.receiveShadow = true
      m.castShadow = cast
      scene.add(m)
      return m
    }

    // ---------- коробка комнаты ----------
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, m: THREE.Material, tile = 1) => {
      // a-b-c-d по кругу; uv — в метрах, чтобы текстура не тянулась
      const geo = new THREE.BufferGeometry()
      const w = a.distanceTo(b) / tile
      const h = a.distanceTo(d) / tile
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray(), ...d.toArray()], 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, h, w, h, w, 0, 0, 0], 2))
      geo.setIndex([0, 3, 1, 1, 3, 2])
      geo.computeVertexNormals()
      const mesh = add(new THREE.Mesh(geo, m))
      room.push(mesh)
      return mesh
    }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const NEAR_Z = 2
    const wallMat = mat({ map: paint('#544886', 0.2), side: THREE.DoubleSide })
    // углы комнаты — где сходятся вертикальные стены (на виде сверху)
    const meet = (a: THREE.Plane, b: THREE.Plane) => {
      const [a1, a2, a3, b1, b2, b3] = [a.normal.x, a.normal.z, a.constant, b.normal.x, b.normal.z, b.constant]
      const det = a1 * b2 - a2 * b1
      return { x: (a2 * b3 - b2 * a3) / det, z: (b1 * a3 - a1 * b3) / det }
    }
    const cl = meet(BACK, LEFT)
    const cr = meet(BACK, RIGHT)
    quad(V(cl.x, CEIL_Y, cl.z), V(cr.x, CEIL_Y, cr.z), V(cr.x, FLOOR_Y, cr.z), V(cl.x, FLOOR_Y, cl.z), wallMat) // задняя
    quad(V(xAt(LEFT, NEAR_Z), CEIL_Y, NEAR_Z), V(cl.x, CEIL_Y, cl.z), V(cl.x, FLOOR_Y, cl.z), V(xAt(LEFT, NEAR_Z), FLOOR_Y, NEAR_Z), wallMat) // левая
    quad(V(cr.x, CEIL_Y, cr.z), V(xAt(RIGHT, NEAR_Z), CEIL_Y, NEAR_Z), V(xAt(RIGHT, NEAR_Z), FLOOR_Y, NEAR_Z), V(cr.x, FLOOR_Y, cr.z), wallMat) // правая
    quad(V(-8, CEIL_Y, NEAR_Z), V(8, CEIL_Y, NEAR_Z), V(8, CEIL_Y, -6), V(-8, CEIL_Y, -6), mat({ map: paint('#24223e', 0.12), side: THREE.DoubleSide })) // потолок — тёмный, как в кадре
    quad(V(-8, FLOOR_Y, -6), V(8, FLOOR_Y, -6), V(8, FLOOR_Y, NEAR_Z), V(-8, FLOOR_Y, NEAR_Z), mat({ map: paint('#4a3428', 0.25) }), 0.5) // ковролин
    // плинтус по задней и правой стене
    const skirt = mat({ color: 0xd8d0e8 })
    const sk = add(new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(cr.x - cl.x, cr.z - cl.z), 0.08, 0.015), skirt))
    sk.position.set((cl.x + cr.x) / 2, FLOOR_Y + 0.04, (cl.z + cr.z) / 2).addScaledVector(BACK.normal, 0.008)
    sk.rotation.y = BACK_YAW

    // ---------- кровать: каркас, матрас, стёганое покрывало со складками, подушка ----------
    const bedRot = -Math.atan2(BED_AXIS.z, BED_AXIS.x)
    const bedCenter = bedAt(BED_LEN / 2, BED_WIDTH / 2)
    const frameMesh = add(new THREE.Mesh(new THREE.BoxGeometry(BED_LEN - 0.04, BED_Y - 0.3 - FLOOR_Y, BED_WIDTH - 0.04), mat({ color: 0x2a1c18 })), true)
    frameMesh.position.copy(bedCenter).setY((BED_Y - 0.3 + FLOOR_Y) / 2)
    frameMesh.rotation.y = bedRot
    const mattress = add(new THREE.Mesh(new THREE.BoxGeometry(BED_LEN, 0.26, BED_WIDTH, 4, 2, 4), mat({ color: 0x8a8890 })), true) // в тон серой простыни
    mattress.position.copy(bedCenter).setY(BED_Y - 0.17)
    mattress.rotation.y = bedRot
    // покрывало: сетка над матрасом, мягкие волны складок; за краем матраса свисает вниз
    const NU = 70
    const NV = 66
    const over = 0.28
    const bpos: number[] = []
    const buv: number[] = []
    const fold = (u: number, v: number) =>
      0.018 * Math.sin(u * 5.1 + v * 1.3) + 0.012 * Math.sin(v * 7.3 - u * 2.1) + 0.02 * Math.exp(-((u - 1.3) ** 2 + (v - 1.1) ** 2) * 3) // ком у ног
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const u = -0.02 + (i / NU) * (BED_LEN + over)
        const v = -0.02 + (j / NV) * (BED_WIDTH + over)
        const outU = Math.max(0, u - BED_LEN)
        const outV = Math.max(0, v - BED_WIDTH)
        const out = Math.hypot(outU, outV)
        const y = BED_Y + 0.02 + fold(u, v) * (out > 0 ? 0.3 : 1) - Math.min(out * 1.6, 0.42) // в складках не ниже верха матраса — иначе он проступал белыми пятнами
        const p = bedAt(Math.min(u, BED_LEN + 0.02) + outU * 0.15, Math.min(v, BED_WIDTH + 0.02) + outV * 0.15, y)
        bpos.push(p.x, p.y, p.z)
        buv.push(u, v)
      }
    const bidx: number[] = []
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i
        bidx.push(a, a + NU + 1, a + 1, a + 1, a + NU + 1, a + NU + 2)
      }
    const blanketGeo = new THREE.BufferGeometry()
    blanketGeo.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3))
    blanketGeo.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2))
    blanketGeo.setIndex(bidx)
    blanketGeo.computeVertexNormals()
    // бельё — как на кровати в комнате сна (PSX-Style Retro Wooden Bed): светло-серая простыня в мелкую клетку,
    // серая наволочка; кусок текстуры её модели (клетка ~9 см — 14 клеток на 1,3 м)
    const linen = (file: string, repeat: number) => {
      const t = new THREE.TextureLoader().load(`${BASE}textures/room/${file}`)
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(repeat, repeat)
      t.anisotropy = 4
      return t
    }
    const blanket = add(new THREE.Mesh(blanketGeo, mat({ map: linen('bed_sheet.png', 1 / 1.3), color: 0xf2eef8, side: THREE.DoubleSide })), true)
    // подушка у изголовья — пухлая, в углу слева
    const pillow = add(new THREE.Mesh(pillowGeo(0.66, 0.2, 0.46), mat({ map: linen('bed_pillow.png', 1) })), true)
    pillow.position.copy(ray(70, 888).multiplyScalar((BED_Y + 0.1) / ray(70, 888).y))
    pillow.position.add(new THREE.Vector3(-0.036, 0, 0.099)) // чуть ближе к нам — расстановка хозяйки в превью
    pillow.rotation.y = bedRot + 0.15
    const bedParts = [blanket, mattress, pillow]

    // ---------- свет ----------
    const hemi = new THREE.HemisphereLight(0x5a4ab0, 0x0c080e, 0.46) // комната светлее — предметы читаются и без подлёта
    scene.add(hemi) // ночь: мало рассеянного света, низ комнаты — в тени, как в кадре
    // лунный свет через жалюзи: полосы на левой стене и постере, как в кадре
    const moon = new THREE.SpotLight(0xb4b8ff, 30, 12, 0.26, 0.3, 1.2)
    moon.position.set(1.4, 0.45, -0.1) // окно справа у камеры: луч идёт поперёк комнаты на левую стену, мимо задней
    moon.target.position.copy(onPlane(LEFT, 60, 560))
    moon.map = blindsTex()
    moon.castShadow = true
    moon.shadow.mapSize.set(1024, 1024)
    moon.shadow.bias = -0.0005
    moon.shadow.radius = 4
    moon.shadow.blurSamples = 12
    scene.add(moon, moon.target)
    // лампа: тёплый свет из-под абажура, абажур даёт тень — свет конусом вниз и вверх
    const lampLight = new THREE.PointLight(0xffa850, 2.1, 5, 1.6) // в кадре лампа светит мягко: тёплое пятно, не прожектор
    lampLight.castShadow = true
    lampLight.shadow.mapSize.set(512, 512)
    lampLight.shadow.bias = -0.003
    lampLight.shadow.camera.near = 0.02
    lampLight.shadow.radius = 10
    lampLight.shadow.blurSamples = 16
    scene.add(lampLight)
    // телевизор: свет цвета текущего кадра заставки; лампа от него бросает мягкую тень на постер Nirvana
    const tvLight = new THREE.PointLight(0xc8d8ff, 2.2, 2.6, 1.8)
    tvLight.castShadow = false // тень лампы от экрана выходила большим тёмным пятном на стене — в кадре его нет
    tvLight.shadow.mapSize.set(256, 256)
    tvLight.shadow.radius = 12
    tvLight.shadow.blurSamples = 16
    tvLight.shadow.bias = -0.004
    tvLight.shadow.intensity = 0.55 // тень от экрана мягкая и неполная — комнату ещё подсвечивают лампа и луна
    tvLight.shadow.camera.near = 0.05
    scene.add(tvLight)
    // отражённый тёплый свет лампы на фасад комода (в кадре фасад под лампой тёплый)
    const lampBounce = new THREE.PointLight(0xffa868, 0.22, 0.8, 1.4)
    scene.add(lampBounce)

    // ---------- предметы ----------
    const items: { id: string; root: THREE.Object3D }[] = []
    const sheets: Sheet[] = []
    let alive = true
    const ref0 = new THREE.PerspectiveCamera(VFOV, ASP, 0.05, 30)
    ref0.updateMatrixWorld()
    const project = (obj: THREE.Object3D) => {
      const b = new THREE.Box3().setFromObject(obj)
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
      for (let k = 0; k < 8; k++) {
        const v = new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).project(ref0)
        const px = ((v.x + 1) / 2) * FW
        const py = ((1 - v.y) / 2) * FH
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py)
      }
      return { x0, y0, x1, y1 }
    }
    const shoot = new THREE.Raycaster()
    /** Ближайшая поверхность комнаты или кровати по лучу через пиксель кадра. */
    const surface = (px: number, py: number, targets: THREE.Object3D[]) => {
      shoot.set(new THREE.Vector3(), ray(px, py).normalize())
      shoot.far = 20
      return shoot.intersectObjects(targets, false)[0]?.point ?? bedEdge(px, py) // мимо кровати — на высоте покрывала
    }

    // постер — плоскость ровно по его углам в кадре на плоскости своей стены; рисунок вырезан из кадра по тем же углам (poster_tex.py)
    function placePoster(it: Item, map: THREE.Texture) {
      const q = it.quad!
      const wall = it.wall
      const at = (px: number, py: number) => onPlane(wall, px, py).addScaledVector(wall.normal, it.off)
      const tl = at(q[0], q[1])
      let tr = at(q[2], q[3])
      let br = at(q[4], q[5])
      const bl = at(q[6], q[7])
      const img = map.image as { width: number; height: number } | undefined
      if (q[2] >= FW && img && !it.exact) {
        // обрезанный краем кадра — на свою настоящую ширину по пропорции рисунка
        const w = tl.distanceTo(bl) * (img.width / img.height)
        tr = tl.clone().add(tr.clone().sub(tl).setLength(w))
        br = bl.clone().add(br.clone().sub(bl).setLength(w))
      }
      if (q[0] <= 0 && img && !it.exact) {
        // уходит за левый край — продолжается влево
        const w = tr.distanceTo(br) * (img.width / img.height)
        tl.copy(tr.clone().add(tl.clone().sub(tr).setLength(w)))
        bl.copy(br.clone().add(bl.clone().sub(br).setLength(w)))
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...tl.toArray(), ...tr.toArray(), ...br.toArray(), ...bl.toArray()], 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)) // текстура без переворота по v
      geo.setIndex([0, 3, 1, 1, 3, 2])
      geo.computeVertexNormals()
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 4
      const holder = new THREE.Group()
      // вырезанный из референса рисунок уже со светом кадра — без повторного освещения
      // Nirvana — рядом с лампой и телевизором: рисунок из кадра светится сам, но принимает тени (абажур на постере)
      const lit = it.id === 'nirvana'
      const mesh = new THREE.Mesh(
        geo,
        lit
          ? mat({ map, emissiveMap: map, emissive: 0xb4acb4, color: 0x6a6268, side: THREE.DoubleSide })
          : it.exact
            ? new THREE.MeshBasicMaterial({ map, color: 0xd8d0d8, side: THREE.DoubleSide })
            : mat({ map, side: THREE.DoubleSide }),
      )
      mesh.receiveShadow = true
      holder.add(mesh)
      if (it.id === 'believe') holder.position.set(-0.054, 0.14, 0.036) // выше и левее по стене — расстановка хозяйки в превью
      scene.add(holder)
      items.push({ id: it.id, root: holder })
    }

    for (const it of ITEMS) {
      const place = (root: THREE.Object3D) => {
        if (!alive) return
        root.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.castShadow = !['bulb', 'neck', 'base'].includes(mesh.name)
          mesh.receiveShadow = true
          if (it.build) return // у собранных в коде моделей материалы свои
          const old = mesh.material as THREE.MeshStandardMaterial
          const map = old.map
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace
            map.anisotropy = 4
          }
          if ((old.name === 'screen' || old.name === 'lava') && map) {
            map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping
            map.minFilter = THREE.LinearFilter
            map.generateMipmaps = false
            mesh.material = new THREE.MeshBasicMaterial({ map, color: old.name === 'screen' ? 0x9c96a8 : 0xffffff }) // экран кинескопа не слепит
            mesh.castShadow = false
            void fetch(`${BASE}models/${old.name === 'lava' ? 'lava_frames' : 'tv_screens'}.json`)
              .then((r) => r.json())
              .then((j) => sheets.push({ map, cell: j.cell, cols: j.cols, sheet: j.sheet, frames: j.frames, avg: cellColors(map, j), i: 0, next: 0 }))
          } else mesh.material = mat({ map, color: map ? 0xffffff : old.color })
        })
        if (it.id === 'tv') dressTv(root)
        const holder = new THREE.Group()
        holder.add(root)
        // лицом от стены (к камере): у модели перёд смотрит в +Z
        const n = it.wall.normal
        holder.rotation.y = Math.atan2(n.x, n.z) + ((it.yaw ?? 0) * Math.PI) / 180
        if (it.rot) holder.rotation.set(...it.rot)
        // подгонка по кадру: центр на луче через центр рамки, размер — по рамке
        const [bx, by, bw, bh] = it.box
        const cx = bx + bw / 2
        const cy = by + bh / 2
        const base = it.onBed ? surface(cx, cy, bedParts) : onPlane(it.wall, cx, cy)
        holder.position.copy(ray(cx, cy).normalize().multiplyScalar(base.length() - it.off))
        for (let k = 0; k < 4; k++) {
          holder.updateMatrixWorld(true)
          const pr = project(holder)
          holder.scale.multiplyScalar(it.fit === 'h' ? bh / (pr.y1 - pr.y0) : bw / (pr.x1 - pr.x0))
          holder.updateMatrixWorld(true)
          const p2 = project(holder)
          const dx = cx - (p2.x0 + p2.x1) / 2
          const dy = it.top ? by - p2.y0 : cy - (p2.y0 + p2.y1) / 2
          const d = holder.position.length()
          holder.position.add(new THREE.Vector3((dx / FW) * 2 * TAN * ASP * d, (-dy / FH) * 2 * TAN * d, 0))
        }
        if (it.id === 'chips') {
          // пакет — меньше и ближе к комоду, как его поставила хозяйка в превью (scripts/mover.js); уже после подгонки
          // по рамке, иначе подгонка снова растягивала его и утапливала в кровать
          const bag = root.getObjectByProperty('isMesh', true)
          if (bag) {
            bag.scale.multiplyScalar(0.62)
            bag.rotation.y += 0.06
            holder.updateMatrixWorld(true)
            holder.position.add(new THREE.Vector3(0.045, -0.528, -1.659).sub(bag.getWorldPosition(new THREE.Vector3())))
          }
        }
        scene.add(holder)
        items.push({ id: it.id, root: holder })
        ground()
      }
      if (it.quad)
        new THREE.TextureLoader().load(`${BASE}textures/${it.file}`, (tex) => {
          tex.flipY = false
          if (alive) placePoster(it, tex)
        })
      else if (it.build) queueMicrotask(() => place(it.build!()))
      else void loadGlb(`${BASE}models/${it.file}`).then(place)
    }

    /** Телевизор из кадра: серебристый пластик, тёмная рамка кинескопа, на нём — чёрный видеомагнитофон. */
    function dressTv(root: THREE.Object3D) {
      root.scale.y = 1.12 // в кадре кинескоп выше: высота к ширине 0,81, у модели 0,72
      root.updateMatrixWorld(true)
      let body: THREE.Mesh | null = null
      let screen: THREE.Mesh | null = null
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        if (m.material instanceof THREE.MeshBasicMaterial) screen = m
        else body = m
      })
      if (!body || !screen) return
      const b = body as THREE.Mesh
      const sc = screen as THREE.Mesh
      b.visible = false // корпус строится заново по кадру
      const box = (m: THREE.Mesh) => {
        m.geometry.computeBoundingBox()
        return m.geometry.boundingBox!.clone().applyMatrix4(m.matrix)
      }
      const B = box(b)
      const S = box(sc)
      const front = B.max.z
      const TW = B.max.x - B.min.x
      const TH = B.max.y - B.min.y
      const bx = (B.min.x + B.max.x) / 2
      const by = (B.min.y + B.max.y) / 2
      // проём и экран — по пропорциям референса: проём смещён влево (рамка слева 4% ширины, справа 12%),
      // занимает 84% ширины и 88% высоты лицевой панели
      const sw = (TW * 0.97 * 0.84) / 1.14
      const sh = (TH * 0.95 * 0.877) / 1.18
      const scx = bx - 0.037 * TW * 0.97
      const scy = by + 0.02 * TH * 0.95
      // корпус кинескопа: серо-лиловый пластик со своей светотенью (почти без самосвечения), скруглённые углы;
      // сзади — сужающаяся колба
      const plastic = mat({ color: 0xa49cb8, emissive: 0x0c0b14 })
      const shellD = (B.max.z - B.min.z) * 0.5
      const cabinet = new THREE.Mesh(new RoundedBoxGeometry(TW, TH, shellD, 5, TW * 0.04), plastic)
      // передняя стенка корпуса — за проёмом экрана (иначе закрывает углублённое стекло)
      cabinet.position.set(bx, by, front - 0.07 - shellD / 2)
      const tube = new THREE.Mesh(new RoundedBoxGeometry(TW * 0.72, TH * 0.76, (B.max.z - B.min.z) * 0.55, 3, 0.03), plastic)
      tube.position.set(bx, by + TH * 0.04, B.min.z + (B.max.z - B.min.z) * 0.27)
      const rr = (w: number, h: number, r: number, cx = 0, cy = 0) => {
        const p = new THREE.Path()
        p.moveTo(cx - w / 2 + r, cy - h / 2)
        p.lineTo(cx + w / 2 - r, cy - h / 2)
        p.quadraticCurveTo(cx + w / 2, cy - h / 2, cx + w / 2, cy - h / 2 + r)
        p.lineTo(cx + w / 2, cy + h / 2 - r)
        p.quadraticCurveTo(cx + w / 2, cy + h / 2, cx + w / 2 - r, cy + h / 2)
        p.lineTo(cx - w / 2 + r, cy + h / 2)
        p.quadraticCurveTo(cx - w / 2, cy + h / 2, cx - w / 2, cy + h / 2 - r)
        p.lineTo(cx - w / 2, cy - h / 2 + r)
        p.quadraticCurveTo(cx - w / 2, cy - h / 2, cx - w / 2 + r, cy - h / 2)
        return p
      }
      // лицевая панель: выпуклая рамка вокруг проёма с фаской — даёт объём и блик по кромке
      const ow = sw * 1.14
      const oh = sh * 1.18
      const face = new THREE.Shape(rr(TW * 0.97, TH * 0.95, TW * 0.04).getPoints())
      face.holes.push(rr(ow * 1.02, oh * 1.02, sw * 0.05, scx - bx, scy - by))
      // толстая передняя рамка — на всю глубину проёма, от корпуса до лица
      const faceGeo = new THREE.ExtrudeGeometry(face, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 3, curveSegments: 8 })
      const facePlate = new THREE.Mesh(faceGeo, mat({ color: 0xb0a8c4, emissive: 0x0e0d16 }))
      facePlate.position.set(bx, by, front - 0.074)
      // лицо корпуса из референса (front_tex.py); проём вырезан по нашей геометрии — в нём живой экран
      const fw = TW * 0.97
      const fh = TH * 0.95
      const hole = document.createElement('canvas')
      hole.width = 256
      hole.height = 196
      const hg = hole.getContext('2d')!
      hg.fillStyle = '#fff'
      hg.fillRect(0, 0, 256, 196)
      hg.fillStyle = '#000'
      hg.beginPath()
      hg.roundRect(
        ((scx - bx + fw / 2 - (ow * 1.02) / 2) / fw) * 256,
        ((fh / 2 - (scy - by) - (oh * 1.02) / 2) / fh) * 196,
        ((ow * 1.02) / fw) * 256,
        ((oh * 1.02) / fh) * 196,
        8,
      )
      hg.fill()
      const faceTex = new THREE.TextureLoader().load(`${BASE}textures/tv_front.png`)
      faceTex.colorSpace = THREE.SRGBColorSpace
      const skin = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), new THREE.MeshBasicMaterial({ map: faceTex, alphaMap: new THREE.CanvasTexture(hole), alphaTest: 0.5 }))
      skin.position.set(bx, by, front + 0.0075)
      // проём: глубокие тёмные стенки-«тоннель» до экрана — в кадре видна их толщина, справа и снизу темнее
      const depth = 0.06
      const sleeve = new THREE.Shape(rr(ow * 1.02, oh * 1.02, sw * 0.05).getPoints())
      sleeve.holes.push(rr(ow, oh, sw * 0.05))
      const tunnel = new THREE.Mesh(new THREE.ExtrudeGeometry(sleeve, { depth, bevelEnabled: false, curveSegments: 8 }), mat({ color: 0x2c2838, side: THREE.DoubleSide }))
      tunnel.position.set(scx, scy, front - depth + 0.006)
      const back = new THREE.Mesh(new THREE.PlaneGeometry(ow, oh), mat({ color: 0x16141e }))
      back.position.set(scx, scy, front - depth + 0.004)
      // выпуклое стекло кинескопа: сетка с прогибом вперёд, uv — как у исходного экрана (лист заставок)
      const uvA = sc.geometry.getAttribute('uv')
      let u0 = 1, u1 = 0, v0 = 1, v1 = 0
      for (let i = 0; i < uvA.count; i++) {
        u0 = Math.min(u0, uvA.getX(i)); u1 = Math.max(u1, uvA.getX(i)); v0 = Math.min(v0, uvA.getY(i)); v1 = Math.max(v1, uvA.getY(i))
      }
      const glass = new THREE.PlaneGeometry(sw, sh, 16, 12)
      const gp = glass.getAttribute('position')
      const gu = glass.getAttribute('uv')
      for (let i = 0; i < gp.count; i++) {
        const nx = gp.getX(i) / (sw / 2)
        const ny = gp.getY(i) / (sh / 2)
        gp.setZ(i, 0.022 * (1 - nx * nx * 0.6) * (1 - ny * ny * 0.6))
        gu.setXY(i, u0 + gu.getX(i) * (u1 - u0), v0 + (1 - gu.getY(i)) * (v1 - v0))
      }
      sc.geometry = glass
      sc.position.set(scx, scy, front - depth + 0.012)
      sc.scale.set(1, 1, 1)
      // подбородок: огонёк питания и кнопки
      const chinY = B.min.y + (S.min.y - B.min.y) * 0.45
      const led = new THREE.Mesh(new THREE.CircleGeometry(sw * 0.008, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }))
      led.position.set(S.min.x + sw * 0.02, chinY, front + 0.002)
      const btnMat = mat({ color: 0x8a84a0 })
      const btns = [0, 1, 2].map((i) => {
        const k = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.03, sh * 0.025, 0.008), btnMat)
        k.position.set(S.max.x - sw * (0.04 + i * 0.045), chinY, front + 0.002)
        return k
      })
      ;[cabinet, tube, facePlate].forEach((m) => (m.castShadow = m.receiveShadow = true))
      sc.parent!.add(cabinet, tube, facePlate, skin, tunnel, back, led, ...btns) // огонёк и кнопки — под лицом из референса, там они уже есть
      const W = B.max.x - B.min.x
      const H = B.max.y - B.min.y
      const D = B.max.z - B.min.z
      // видеомагнитофон: левая половина крышки, ближе к задней стенке
      const vcr = new THREE.Group()
      const vw = W * 0.48
      const vh = H * 0.12
      const vd = D * 0.55
      const shell = new THREE.Mesh(new THREE.BoxGeometry(vw, vh, vd), mat({ color: 0x141218 }))
      shell.castShadow = shell.receiveShadow = true
      const slot = new THREE.Mesh(new THREE.PlaneGeometry(vw * 0.45, vh * 0.16), new THREE.MeshBasicMaterial({ color: 0x050407 }))
      slot.position.set(-vw * 0.12, vh * 0.12, vd / 2 + 0.001)
      vcr.add(shell, slot)
      for (let i = 0; i < 3; i++) {
        const led = new THREE.Mesh(new THREE.PlaneGeometry(vw * 0.02, vh * 0.08), new THREE.MeshBasicMaterial({ color: i ? 0xe8e8ff : 0x60ff80 }))
        led.position.set(vw * (0.2 + i * 0.06), -vh * 0.15, vd / 2 + 0.001)
        vcr.add(led)
      }
      vcr.position.set(B.min.x + vw / 2 + W * 0.01, B.max.y + vh / 2, B.min.z + D * 0.4)
      sc.parent!.add(vcr)
    }

    /** Средний цвет каждой ячейки листа заставок — им телевизор подсвечивает комнату. */
    function cellColors(map: THREE.Texture, j: { cell: [number, number]; cols: number; sheet: [number, number] }) {
      const out: THREE.Color[] = []
      const img = map.image as CanvasImageSource | undefined
      if (!img) return out
      const c = document.createElement('canvas')
      c.width = j.sheet[0] / 16
      c.height = j.sheet[1] / 16
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0, c.width, c.height)
      const cw = j.cell[0] / 16
      const ch = j.cell[1] / 16
      const rows = Math.round(j.sheet[1] / j.cell[1])
      for (let n = 0; n < rows * j.cols; n++) {
        const d = g.getImageData((n % j.cols) * cw, Math.floor(n / j.cols) * ch, cw, ch).data
        let r = 0, gg = 0, b = 0
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]
          gg += d[i + 1]
          b += d[i + 2]
        }
        const cnt = d.length / 4
        out.push(new THREE.Color(r / cnt / 255, gg / cnt / 255, b / cnt / 255).convertSRGBToLinear())
      }
      return out
    }

    // физика: предмет сдвигается вдоль луча камеры кадра с тем же изменением размера — на кадре он не меняется.
    // Комод — вплотную к стене и на полу, телевизор и лампа — на его столешнице, пакет — на покрывале
    const slid = new Set<string>()
    const boxOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o)
    const slide = (o: THREE.Object3D, f: number) => {
      o.position.multiplyScalar(f)
      o.scale.multiplyScalar(f)
    }
    function settleOnto(obj: THREE.Object3D) {
      obj.updateMatrixWorld(true)
      const pts: THREE.Vector3[] = []
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const pos = mesh.geometry.getAttribute('position')
        for (let k = 0; k < pos.count; k += 2) pts.push(new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld))
      })
      const down = new THREE.Raycaster()
      const dir = new THREE.Vector3(0, -1, 0)
      const gap = (f: number) => {
        let worst = -1e9
        for (const v of pts) {
          const p = v.clone().multiplyScalar(f)
          down.set(p.clone().add(new THREE.Vector3(0, 1, 0)), dir)
          const h = down.intersectObjects(bedParts, false)[0]
          if (h) worst = Math.max(worst, h.point.y - p.y)
        }
        return worst
      }
      // ближе к камере, пока ни одна точка не уходит под покрывало
      let f = 1
      while (f > 0.6 && gap(f) > 0.004) f -= 0.01
      slide(obj, f)
    }
    // предмет целиком внутри комнаты (не входит в стены) и, если нужно, в пределах столешницы
    const WALLS = [BACK, LEFT, RIGHT]
    const corners = (b: THREE.Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z))
    /** Самый глубокий сдвиг вдоль луча, при котором предмет не входит в стены (и выполняет within). */
    function deepest(o: THREE.Object3D, within?: (c: THREE.Vector3) => boolean) {
      const cs = corners(boxOf(o))
      for (let f = 1.6; f >= 0.5; f -= 0.005)
        if (cs.every((c) => {
          const p = c.clone().multiplyScalar(f)
          return WALLS.every((w) => w.distanceToPoint(p) >= 0.01) && (!within || within(p))
        }))
          return f
      return 1
    }
    // контактная тень: мягкое тёмное пятно под предметом — плавный переход, как в кадре
    const blob = (() => {
      const c = document.createElement('canvas')
      c.width = c.height = 64
      const g = c.getContext('2d')!
      const r = g.createRadialGradient(32, 32, 2, 32, 32, 32)
      r.addColorStop(0, 'rgba(0,0,0,0.75)')
      r.addColorStop(0.5, 'rgba(0,0,0,0.35)')
      r.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = r
      g.fillRect(0, 0, 64, 64)
      return new THREE.CanvasTexture(c)
    })()
    const contacts = new Map<string, THREE.Mesh>()
    function contact(id: string, obj: THREE.Object3D, y: number, k: number) {
      const b = boxOf(obj)
      const m = contacts.get(id) ?? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }))
      m.rotation.set(-Math.PI / 2, 0, 0)
      m.scale.set((b.max.x - b.min.x) * k, (b.max.z - b.min.z) * k, 1)
      m.position.set((b.min.x + b.max.x) / 2, y + 0.003, (b.min.z + b.max.z) / 2)
      if (!contacts.has(id)) scene.add(m)
      contacts.set(id, m)
    }
    // вещи из магазина (rooms/decor.ts): живут сами и отвечают на нажатие
    const decor = homeDecor(scene, camera, canvas, CEIL_Y)
    // над кроватью парит подарок в обёртке (Gift — zhixson, CC BY): крутится и покачивается, под ним светится
    // таймер до следующего подарка (lib/gifts); готов — коробка подпрыгивает, таймер мигает «ПОДАРОК ЖДЁТ!»
    const giftFloat = new THREE.Group()
    // подарок скачет на подушке — там, где его поставила хозяйка в превью: точка подушки на том же луче из камеры
    giftFloat.position.set(-0.485, -0.455 + 0.078, -2.145)
    giftFloat.scale.setScalar(1.65)
    scene.add(giftFloat)
    const giftSpin = new THREE.Group()
    giftFloat.add(giftSpin)
    void realModel('trophy/wrap_box.glb', 0.2, 'max').then((m) => {
      const box = new THREE.Box3().setFromObject(m)
      m.position.y -= (box.max.y - box.min.y) / 2
      m.traverse((o) => /Placation/.test(o.name) && (o.visible = false)) // плоская подложка модели — проступала прозрачным кубом за надписью
      // в стиле комнаты: крупные пиксели текстуры и те же ночные лиловые тона, матовый — как остальная мебель
      m.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const src = mesh.material as THREE.MeshStandardMaterial
        const map = src.map
        if (map) {
          map.magFilter = THREE.NearestFilter
          map.minFilter = THREE.NearestFilter
          map.generateMipmaps = false
          map.needsUpdate = true
        }
        const tone = new THREE.Color(src.color).lerp(new THREE.Color(0xc8b8ff), 0.15) // свои цвета, чуть в лиловый — как вся комната
        mesh.material = mat({ map, color: tone, emissive: tone.clone().multiply(new THREE.Color(0xffd8b0)).multiplyScalar(0.3), emissiveMap: map }) // слегка светится тёплым — не теряется в темноте
      })
      giftSpin.add(m)
    })
    const giftHalo = new THREE.PointLight(0xffb060, 0.12, 0.45, 2) // тёплый мягкий отсвет на покрывало — короткий, до пачки чипсов не достаёт
    giftFloat.add(giftHalo)
    // таймер — пиксельными буквами, как надписи старых игр: каждый пиксель буквы — свой квадратик, без плоскости
    // под ними (любая плоскость, даже с вырезанным фоном, проступала плашкой: её ловили тени и затемнение углов)
    const TW = 128
    const TH = 32
    const timerCanvas = document.createElement('canvas')
    timerCanvas.width = TW
    timerCanvas.height = TH
    const tg = timerCanvas.getContext('2d', { willReadFrequently: true })!
    const PX = 0.2 / TW // размер пикселя буквы
    const timerDots = new THREE.InstancedMesh(new THREE.PlaneGeometry(PX * 1.02, PX * 1.02), new THREE.MeshBasicMaterial({ color: 0xe8dcff, toneMapped: false, side: THREE.DoubleSide }), TW * TH)
    timerDots.count = 0
    timerDots.frustumCulled = false
    const timer = new THREE.Group()
    timer.position.y = 0.13 // над коробкой, выше её прыжков
    timer.add(timerDots)
    giftFloat.add(timer)
    const dot = new THREE.Matrix4()
    let timerText = ''
    // где подарок на экране — зоне нажатия в главной комнате (HomeScenes): нажатие ведёт к трофеям, открыть его
    const giftSpot = { x: -1, y: -1 }
    const giftAt = new THREE.Vector3()
    const giftTick = (t: number) => {
      giftFloat.getWorldPosition(giftAt).project(camera)
      const frame = canvas.parentElement!.getBoundingClientRect()
      const sx = ((((giftAt.x + 1) / 2) * window.innerWidth - frame.left) / frame.width) * 100
      const sy = ((((1 - giftAt.y) / 2) * window.innerHeight - frame.top) / frame.height) * 100
      if (Math.abs(sx - giftSpot.x) > 0.3 || Math.abs(sy - giftSpot.y) > 0.3) {
        giftSpot.x = sx
        giftSpot.y = sy
        window.dispatchEvent(new CustomEvent('gift-spot', { detail: { x: sx, y: sy } }))
      }
      const ms = giftLeft()
      giftSpin.rotation.y = t * 0.5
      // мягко подпрыгивает на подушке: плавный подъём и спуск (sin², без резкого отскока), лёгкое примятие внизу;
      // готов — прыгает чуть выше
      const hop = Math.sin(t * (ms <= 0 ? 1.6 : 1.1)) ** 2
      giftSpin.position.y = hop * (ms <= 0 ? 0.035 : 0.02)
      const squash = 1 - (1 - hop) ** 4 * 0.04
      giftSpin.scale.set(2 - squash, squash, 2 - squash)
      giftHalo.intensity = ms <= 0 ? 0.16 + Math.sin(t * 4) * 0.05 : 0.1
      timer.lookAt(camera.position) // табличка всегда лицом к нам
      const sec = Math.ceil(ms / 1000)
      const text = ms === Infinity ? '' : ms <= 0 ? (Math.floor(t * 2) % 2 ? tr('Подарок ждёт!') : ' ') : `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
      if (text === timerText) return
      timerText = text
      tg.clearRect(0, 0, TW, TH)
      tg.font = `bold ${ms <= 0 ? 14 : 20}px "Courier New", monospace`
      tg.textAlign = 'center'
      tg.textBaseline = 'middle'
      tg.fillStyle = '#fff'
      tg.fillText(text, TW / 2, TH / 2 + 1)
      // целые пиксели, как в PS1: где буква — квадратик светлого лилового (как свет экрана в комнате), где нет — пусто
      const px = tg.getImageData(0, 0, TW, TH).data
      let n = 0
      for (let y = 0; y < TH; y++)
        for (let x = 0; x < TW; x++)
          if (px[(y * TW + x) * 4 + 3] > 90) timerDots.setMatrixAt(n++, dot.makeTranslation((x - TW / 2 + 0.5) * PX, (TH / 2 - y - 0.5) * PX, 0))
      timerDots.count = n
      timerDots.instanceMatrix.needsUpdate = true
    }
    function ground() {
      const chips = items.find((i) => i.id === 'chips')
      if (chips && !slid.has('chips')) {
        slid.add('chips')
        settleOnto(chips.root)
        contact('chips', chips.root, boxOf(chips.root).min.y + 0.004, 1.05)
      }
      const dresser = items.find((i) => i.id === 'dresser')
      if (!dresser) return
      if (!slid.has('dresser')) {
        slid.add('dresser')
        slide(dresser.root, deepest(dresser.root)) // как можно ближе к стене, но не в ней — правый край уходит в угол
      }
      const D = boxOf(dresser.root)
      const top = D.max.y
      const onTop = (id: string) => {
        const it = items.find((i) => i.id === id)
        if (!it) return
        if (!slid.has(id)) {
          slid.add(id)
          // у стены, но целиком на столешнице и не в стене (лампа — перед постером на правой стене)
          slide(it.root, deepest(it.root, (p) => p.x >= D.min.x && p.x <= D.max.x && p.z >= D.min.z + 0.01 && p.z <= D.max.z - 0.01))
        }
        // на 3 мм выше крышки: дно в одной плоскости с крышкой дрожало полоской, пока камера покачивается
        it.root.position.y += top + 0.003 - boxOf(it.root).min.y
      }
      onTop('tv')
      onTop('lamp')
      if (!slid.has('can')) {
        slid.add('can')
        // в референсе банка справа от лампы, у края кадра: тот же столбец кадра, на столешнице у передней кромки
        const D2 = boxOf(dresser.root)
        const z = D2.max.z - 0.07
        const at: THREE.Vector3 | null = ray(...growPx(745, 700)).multiplyScalar(-z).setY(top) // в референсе банка у самого края, частично за ним
        at.x -= 0.328 // левее и ближе к стене — расстановка хозяйки в превью
        at.z -= 0.203
        if (RIGHT.distanceToPoint(at) < 0.05) at.addScaledVector(RIGHT.normal, 0.05 - RIGHT.distanceToPoint(at))
        if (at) {
          const can = new THREE.Group()
          const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 16), new THREE.MeshStandardMaterial({ color: 0xa81616, roughness: 0.6, metalness: 0.25 }) /* матовее: рядом лампа — блик засвечивал банку */)
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0335, 0.02, 16), mat({ color: 0xece6e6 }))
          band.position.y = 0.01
          const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.031, 0.008, 16), new THREE.MeshStandardMaterial({ color: 0xb0b0b8, metalness: 0.5, roughness: 0.5 }))
          lid.position.y = 0.064
          can.add(tin, band, lid)
          can.traverse((o) => (o.castShadow = o.receiveShadow = true))
          can.position.copy(at).setY(top + 0.061)
          scene.add(can)
          contact('can', can, top, 1.8)
        }
      }

      for (const id of ['tv', 'lamp']) {
        const it = items.find((i) => i.id === id)
        if (it) contact(id, it.root, top, 1.05) // пятно не шире самого предмета
      }
      const lamp = items.find((i) => i.id === 'lamp')
      lamp?.root.traverse((o) => {
        if (o.name === 'bulb') {
          o.updateMatrixWorld(true)
          lampLight.position.setFromMatrixPosition(o.matrixWorld)
          lampBounce.position.copy(lampLight.position).add(new THREE.Vector3(-0.25, -0.35, 0.32)) // к фасаду комода, не на кровать
        }
      })
      const tv = items.find((i) => i.id === 'tv')
      if (tv) {
        const b = boxOf(tv.root)
        tvLight.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z + 0.35)
      }
    }

    // ---------- потолочный вентилятор, как в кадре: три светлые лопасти, светлая ступица, у самого потолка ----------
    const fan = new THREE.Group()
    const fanMat = mat({ color: 0xc8bede, emissive: 0x1e1a30 })
    const blades = new THREE.Group()
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group()
      arm.rotation.y = (i * Math.PI * 2) / 3 + 0.4
      const blade = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.01, 0.085, 2, 0.004), fanMat)
      blade.position.x = 0.33
      blade.rotation.x = 0.1
      blade.castShadow = true
      arm.add(blade)
      blades.add(arm)
    }
    const hubGeo = new THREE.SphereGeometry(0.065, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2) // купол ступицы
    hubGeo.scale(1, 0.55, 1)
    const hub = new THREE.Mesh(hubGeo, mat({ color: 0xdcd2ee, emissive: 0x3a3058 }))
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.065, 0.03, 20), mat({ color: 0xd0c6e6 }))
    cap.position.y = 0.02
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8), fanMat)
    rod.position.y = 0.09
    // снизу ступицы — плафон: светлое кольцо с точками, как в кадре
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8e0f8 })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 32), ringMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = -0.03
    const dots = new THREE.Group()
    for (let i = 0; i < 16; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.004, 4, 3), new THREE.MeshBasicMaterial({ color: 0x4a4060 }))
      const a = (i / 16) * Math.PI * 2
      d.position.set(Math.cos(a) * 0.05, -0.028, Math.sin(a) * 0.05)
      dots.add(d)
    }
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), new THREE.MeshBasicMaterial({ color: 0xd8d0f0 }))
    lens.rotation.x = Math.PI / 2
    lens.position.y = -0.036
    fan.add(blades, hub, cap, rod, ring, dots, lens)
    fan.position.copy(onPlane(new THREE.Plane(new THREE.Vector3(0, -1, 0), CEIL_Y - 0.1), 462, 32)).add(new THREE.Vector3(-0.021, 0, -0.157)) // чуть дальше — под новый ракурс
    scene.add(fan)

    // ---------- камера: точка кадра, лёгкий параллакс; при выборе — подлёт ----------
    let tx = 0, ty = 0, x = 0, y = 0
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1
      ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      tx = Math.max(-1, Math.min(1, e.gamma / 25))
      ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25))
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('deviceorientation', onTilt)
    // общий вид выставлен хозяйкой в свободной камере (scripts/freecam.js): чуть ближе к комоду и ниже точки кадра
    const home = new THREE.Vector3(-0.01, 0, -0.57)
    const homeLook = new THREE.Vector3(-0.099, -0.136, -3.566)
    const camPos = home.clone()
    const camLook = homeLook.clone()
    const goPos = new THREE.Vector3()
    const goLook = new THREE.Vector3()

    const resize = () => {
      // холст — на весь экран, а не только на рамку кадра: кадр (рамка) виден целиком по ширине, как в ролике,
      // а выше и ниже 3D-комната продолжается (потолок, кровать) — на узком телефоне ничего не обрезается по бокам
      const box = canvas.parentElement!.getBoundingClientRect()
      if (!box.width || !box.height) return
      const w = window.innerWidth
      const h = window.innerHeight
      Object.assign(canvas.style, { left: `${-box.left}px`, top: `${-box.top}px`, width: `${w}px`, height: `${h}px` })
      const k = DPR * SCALE[QUALITY.level] // авто-качество (rooms/quality): слабому устройству — меньше пикселей
      renderer.setSize(Math.round(w * k), Math.round(h * k), false)
      composer.setSize(Math.round(w * k), Math.round(h * k))
      ao.enabled = QUALITY.level < 2
      camera.aspect = w / h
      // рамка кадра занимает свою высоту в пикселях — в ней обзор ровно как в ролике; высота — по раскладке
      // (offsetHeight), а не по экрану: при входе сцена увеличивается анимацией, и обзор выходил то шире, то уже
      const frameH = canvas.parentElement!.offsetHeight || box.height
      camera.fov = (2 * Math.atan(VIEW_TAN * (h / frameH)) * 180) / Math.PI
      camera.updateProjectionMatrix()
    }
    window.addEventListener('resize', resize)
    const settleTimer = setTimeout(resize, 500) // после анимации появления сцены (она масштабирует рамку)
    const ro = new ResizeObserver(resize)
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    // затенение там, где поверхности сходятся: углы комнаты, стык комода со стеной и полом, под телевизором и лампой —
    // в кадре именно эти плавные тени дают глубину
    const ao = new GTAOPass(scene, camera, 256, 256)
    ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1, thickness: 1, scale: 1.3, samples: 12 })
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 })
    ao.blendIntensity = 1
    composer.addPass(ao)
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.72)
    composer.addPass(bloom)
    const grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
        float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(c, c * vec3(0.95, 0.78, 1.12), 0.6);          // лиловый тон ночи, как в ролике
          c = mix(vec3(l), c, 1.08);                              // чуть насыщеннее
          float d = distance(vUv, vec2(0.5, 0.48));
          c *= mix(1.0, 0.52, smoothstep(0.3, 0.8, d));           // виньетка: края и низ уходят в плавную тень
          c *= mix(0.84, 1.0, smoothstep(0.0, 0.35, vUv.y));      // низ кадра темнее — под комодом и у пола, как в ролике
          c *= 1.15;                                              // комната чуть светлее
          c += (rnd(vUv * 900.0 + uTime) - 0.5) * 0.018;          // зерно видео
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
    composer.addPass(grade)
    composer.addPass(new OutputPass())
    ro.observe(canvas.parentElement!)

    // точка подлёта: по лучу взгляда; если предмет загорожен другим (постер Nirvana — лампой), камера выше
    const views = new Map<string, THREE.Vector3>()
    const sight = new THREE.Raycaster()
    function viewPoint(f: { id: string; root: THREE.Object3D }, c: THREE.Vector3) {
      const done = views.get(f.id)
      if (done) return done
      const base = c.clone().normalize().multiplyScalar(c.length() - Math.min(1.1, c.length() * 0.5))
      const others = items.filter((i) => i !== f).map((i) => i.root)
      const b = new THREE.Box3().setFromObject(f.root)
      const marks = [c, ...[0.2, 0.5, 0.8].map((fx) => new THREE.Vector3(b.min.x + (b.max.x - b.min.x) * fx, b.min.y + (b.max.y - b.min.y) * 0.2, c.z))]
      const blocked = (p: THREE.Vector3) =>
        marks.some((m) => {
          const d = m.clone().sub(p)
          sight.set(p, d.clone().normalize())
          sight.far = d.length() - 0.05
          return sight.intersectObjects(others, true).length > 0
        })
      let p = base
      for (let lift = 0; lift <= 0.9; lift += 0.05) {
        p = base.clone().add(new THREE.Vector3(0, lift, 0))
        if (!blocked(p)) break
      }
      views.set(f.id, p)
      return p
    }

    let raf = 0
    const tvColor = new THREE.Color(0xc8d8ff)
    let lampCap: THREE.Object3D | undefined
    let near = 0 // 0 — общий вид, 1 — подлетели к предмету: лампа светит ярче, иначе вблизи темно
    const nearFill = new THREE.PointLight(0xffc89a, 0, 3.5, 1.5) // тёплый свет от лампы на то, к чему подлетели (абажур сверху закрыт)
    scene.add(nearFill)
    let centerOf: { id: string; c: THREE.Vector3; box: THREE.Box3 } | null = null
    // выбранный предмет на экране (px окна) — меню предмета встаёт рядом с ним (HomeScenes)
    const corner = new THREE.Vector3()
    const projectFocus = (box: THREE.Box3 | null) => {
      if (!box) return void (roomBus.focusRect = null)
      const c = canvas.getBoundingClientRect()
      let l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera)
        const x = c.left + ((corner.x + 1) / 2) * c.width
        const y = c.top + ((1 - corner.y) / 2) * c.height
        l = Math.min(l, x), r = Math.max(r, x), tp = Math.min(tp, y), b = Math.max(b, y)
      }
      roomBus.focusRect = { l, t: tp, r, b }
    }
    let pillowBox: THREE.Box3 | null = null
    let glowFor: string | undefined // для какого предмета сейчас стоит подсветка
    const watch = qualityWatch()
    const startT = performance.now() / 1000 // первые секунды — загрузка моделей, кадры не в счёт
    let prevT = 0
    let shadowFrame = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const t = now / 1000
      if (watch(t, prevT ? t - prevT : 0, t - startT > 3)) resize() // кадры не успевают — качество на ступень ниже
      prevT = t
      // на нижней ступени качества тени (луна, лампа, телевизор — 8 проходов сцены) пересчитываются раз в 6 кадров
      renderer.shadowMap.autoUpdate = QUALITY.level < 3
      if (QUALITY.level >= 3 && ++shadowFrame % 6 === 1) renderer.shadowMap.needsUpdate = true
      x += (tx + Math.sin(t * 0.25) * 0.35 - x) * 0.05
      y += (ty + Math.sin(t * 0.33 + 1) * 0.25 - y) * 0.05
      const f = focusRef.current ? items.find((it) => it.id === focusRef.current) : null
      lampCap ??= items.find((it) => it.id === 'lamp')?.root.getObjectByName('cap')
      const bed = focusRef.current === 'bed'
      if (bed) {
        // кровать: подлёт к подушке; «лечь спать» — камера опускается на кровать
        const p = pillow.position
        goLook.copy(p).add(new THREE.Vector3(0, 0.05, 0))
        goPos.copy(p).lerp(home, diveRef.current ? 0.25 : 0.55).add(new THREE.Vector3(0, diveRef.current ? 0.05 : 0.25, 0))
      } else if (f) {
        // центр предмета — один раз на подлёт, а не каждый кадр (у телевизора тысячи вершин)
        if (centerOf?.id !== f.id) {
          const box = new THREE.Box3().setFromObject(f.root)
          centerOf = { id: f.id, c: box.getCenter(new THREE.Vector3()), box }
        }
        const c = centerOf.c
        goLook.copy(c)
        goPos.copy(viewPoint(f, c))
      } else {
        goPos.copy(home).add(new THREE.Vector3(x * 0.12, -y * 0.07, 0))
        goLook.copy(homeLook)
      }
      const k = diveRef.current ? 0.03 : f || bed ? 0.045 : 0.06
      camPos.lerp(goPos, k)
      camLook.lerp(goLook, k)
      camera.position.copy(camPos)
      camera.lookAt(camLook)
      camera.updateMatrixWorld()
      projectFocus(bed ? (pillowBox ??= new THREE.Box3().setFromObject(pillow)) : f ? centerOf!.box : null)
      blades.rotation.y = t * 1.4
      giftTick(t)
      decor.tick(t)
      // телевизор светит цветом текущего кадра и чуть мерцает, лампа — ровно, с лёгким дыханием нити
      // свет экрана меняется плавно: резкие скачки цвета за кадрами и частое дрожание давали мерцание комода и телевизора
      tvLight.color.lerp(tvColor, 0.03)
      tvLight.intensity = 1.3 + Math.sin(t * 1.7) * 0.05 + Math.sin(t * 0.9) * 0.03
      near += ((f || bed ? (f?.id === 'chips' ? 0.35 : 0.8) : 0) - near) * 0.04 // вблизи светлее; у чипсов — мягче (яркая пачка пересвечивалась)
      if (lampCap) lampCap.castShadow = near < 0.3 // вблизи абажур открыт сверху: свет идёт и вверх по стене
      lampLight.intensity = (2.5 + Math.sin(t * 1.7) * 0.06) * (1 + near * 0.2)
      lampBounce.intensity = 0.22 * (1 + near * 3)
      hemi.intensity = 0.46 * (1 + near * 0.5)
      nearFill.position.copy(camPos).lerp(camLook, 0.35)
      nearFill.intensity = near * 0.7 // вблизи — мягкая подсветка, без засвета
      // подсветка выбранного — только когда выбор сменился (или догрузилась модель), а не обход всех сеток каждый кадр
      const glowKey = `${hotRef.current}:${items.length}`
      if (glowKey !== glowFor)
        for (const it of items)
          it.root.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
            if (!m || !('emissive' in m)) return
            const base = (m.userData.glow ??= m.emissive.getHex()) as number // своё свечение материала сохраняется
            m.emissive.setHex(hotRef.current === it.id ? base + 0x10101e : base) // мягкая подсветка выбранного
          })
      glowFor = glowKey
      for (const s of sheets) {
        if (now < s.next) continue
        const fr = s.frames[s.i % s.frames.length]
        const [cw, ch] = s.cell
        s.map.offset.set(((fr.cell % s.cols) * cw) / s.sheet[0], (Math.floor(fr.cell / s.cols) * ch) / s.sheet[1])
        if (s.avg[fr.cell]) tvColor.copy(s.avg[fr.cell]).multiplyScalar(1.1)
        s.next = now + fr.ms
        s.i++
      }
      grade.uniforms.uTime.value = t % 10
      composer.render()
    }
    raf = requestAnimationFrame(tick)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('resize', resize)
      clearTimeout(settleTimer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('deviceorientation', onTilt)
      decor.dispose()
      gl.release(scene, composer)
    }
  }, [])

  // мягкость видеокадра, как у ролика
  return <canvas ref={ref} className="pointer-events-none absolute" style={{ filter: 'blur(0.5px)' }} />
}
