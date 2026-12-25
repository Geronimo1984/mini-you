import * as THREE from 'three'

/** Комната кадра: камера ролика и сборка сцены. Размер кадра w×h — тот же, что у сцены в catalog. */
export interface RoomDef {
  lean?: boolean // тяжёлая комната: свой графический движок (gl.ts), картинки, ушедшие на видеокарту, из обычной памяти убираются (models.ts releaseUploaded)
  group?: string // виды одной комнаты (зоны кухни): одна живая сцена, между видами камера перелетает
  still?: boolean // камера общего вида стоит неподвижно — без «дыхания»
  sheetLift?: boolean // нижний лист (карточка) закрывает низ кадра — картинка сдвигается вверх на половину его высоты
  flight?: number // время перелёта камеры, с (по умолчанию 1,3)
  mode?: string // какой это вид в группе — комната узнаёт о смене через RoomLive.setMode
  w: number
  h: number
  vfov?: number
  cam: [number, number, number]
  look: [number, number, number]
  eye?: [number, number, number] // где стоит живая камера, если не там же, где камера кадра (cam)
  gaze?: [number, number, number] // куда смотрит живая камера, если не туда же, куда камера кадра (look)
  bg?: number
  tint?: [number, number, number] // тон фильтра ролика
  vignette?: number
  bloom?: number
  zoom?: number // приближение общего вида: <1 — ближе (уже угол), как выставлено в свободной камере превью
  parallax?: number // параллакс общего вида: на сколько метров палец/наклон сдвигает камеру (0 — нет)
  nearFill?: number // сила подсветки при подлёте к предмету (1 — обычная), меньше — без засвета светлых вещей
  ao?: number // радиус тёмных углов (AO), м: под масштаб комнаты — мелкие предметы требуют маленького; 0 — без AO
  build: (scene: THREE.Scene, ctx: RoomCtx) => RoomLive | void
}

/** Что сборка комнаты может вернуть: покадровое обновление и свои жесты (вернуть true — жест обработан). */
export interface RoomLive {
  ready?: Promise<unknown> // комната показывается, когда это исполнится (все модели загружены), — не по одной вещи на чёрном
  prepare?: () => void | Promise<void> // всё загружено, комнату сейчас покажут: привести сцену к окончательному виду (число ламп, склейка) до сборки шейдеров
  later?: () => THREE.Object3D[] // что понадобится позже (соседние залы): готовится понемногу, пока комната на экране
  tick?: (t: number) => void
  setMode?: (mode: string) => void // сменился вид той же комнаты (зона кухни)
  dispose?: () => void // комнату закрыли: снять подписки на события окна (иначе старая комната отвечает на кнопки новой)
  tap?: (hit: THREE.Object3D | null) => boolean
  double?: (hit: THREE.Object3D | null) => boolean // двойной тап по предмету
  grab?: (obj: THREE.Object3D) => boolean // можно ли сейчас крутить этот предмет пальцем
  swipe?: (dx: number, dy: number) => boolean
  back?: () => boolean
}

/** Подготовка новой вещи к показу в живой комнате (Room3D): шейдеры, картинки и сетки уходят на видеокарту порциями, и
 *  вещь появляется без рывка. Пока комната грузится — ничего не ждёт: там всё готовится разом. */
export const warmBus = { run: null as ((o: THREE.Object3D) => Promise<void>) | null }
export const warmed = async (o: THREE.Object3D) => {
  if (warmBus.run) await Promise.race([warmBus.run(o).catch(() => {}), new Promise((r) => setTimeout(r, 4000))])
}

/** Действие предмета в меню подлёта: перейти в место игры (go) или мини-ты что-то скажет (say). */
export interface RoomAction {
  label: string
  go?: string
  say?: string
  reply?: string // ответ самого предмета (продавца) — облачком над ним, а не репликой мини-тебя внизу экрана
}

/** Что движок даёт сборке комнаты. */
export interface RoomCtx {
  /** Экран (телевизор, монитор), на котором идёт исходный ролик сцены: кадры ложатся на поверхность из точки камеры кадра. */
  video: (dir: string, count: number, glow?: number) => THREE.Material
  /** Экран с роликом: прямоугольник экрана (x, y, w, h в пикселях кадра) из каждого кадра — на плоскость экрана модели. */
  screen: (dir: string, count: number, rect: [number, number, number, number], glow?: number) => THREE.Material
  /** Предмет, который можно крутить пальцем (с инерцией), а сам он медленно поворачивается, как в ролике. */
  /** turn — ровное вращение (рад/с), как на поддоне микроволновки; sway — размах покачивания; float — высота парения (м) */
  spin: (obj: THREE.Object3D, opts?: { idle?: number; tilt?: number; turn?: number; sway?: number; float?: number }) => void
  /** Неподвижный кадр ролика, положенный на поверхность из точки камеры кадра: этикетки на полках, плакаты. */
  photo: (url: string, glow?: number, crisp?: boolean) => THREE.Material // crisp — без сглаживания, пиксели квадратами
  /** Предмет, к которому можно подлететь: подсветка под пальцем, по нажатию — камера к нему, ещё раз — назад. */
  /** frame — куда смотреть при подлёте, если не на весь предмет (у кровати — на пиццу и комиксы на ней). */
  /** menu — где показать меню предмета (классы положения), если сверху по центру оно закроет сам предмет. */
  item: (obj: THREE.Object3D, title: string, actions?: RoomAction[], frame?: THREE.Box3, menu?: string) => void
  /** Свой вид камеры комнаты (прогулка по полкам): куда встать и куда смотреть; null — обычный вид. */
  view: (pos: THREE.Vector3 | null, look?: THREE.Vector3, fov?: number, via?: THREE.Vector3 | THREE.Vector3[], keepLean?: boolean, lookVia?: THREE.Vector3 | THREE.Vector3[]) => void // fov — свой угол обзора вида; via — середина дуги перелёта или точки пути (плавная кривая через все, одним движением); keepLean — покачивание и параллакс не гаснут; lookVia — куда смотреть в середине перелёта (взгляд ведётся по дуге через эту точку) или, массивом, опоры взгляда: тогда via и lookVia — опоры одной гладкой кривой (Безье, ход киношной камеры), не точки, через которые обязательно пролетать
  unspin: (obj: THREE.Object3D) => void
  loader: THREE.TextureLoader
  camera: THREE.Camera // живая камера — поставить что-то прямо перед глазами (барабан игр)
}

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]) {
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

export const rnd = (() => {
  let s = 11
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
})()

/** Крашеная стена: тон, мягкие пятна штукатурки и мелкая «апельсиновая корка». */
export const paint = (base: string, spread: number, repeat: [number, number] = [1, 1]) =>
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
  }, repeat)

/** Дерево: продольные волокна и сучки. */
export const woodTex = (base: string, repeat: [number, number] = [1, 1]) =>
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
  }, repeat)

/** Гранит столешницы: тёмная крошка с белыми и серыми зёрнами. */
export const graniteTex = (repeat: [number, number] = [1, 1]) =>
  canvasTex(128, 128, (g) => {
    g.fillStyle = '#3a3846'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 1800; i++) {
      const v = rnd()
      g.fillStyle = v > 0.8 ? 'rgba(235,232,245,0.85)' : v > 0.45 ? 'rgba(120,116,140,0.8)' : 'rgba(10,8,16,0.8)'
      const s = 1 + ((rnd() * 2.5) | 0)
      g.fillRect((rnd() * 128) | 0, (rnd() * 128) | 0, s, s)
    }
  }, repeat)

/** Шахматная плитка пола: светлая и тёмная, с затиркой и лёгкими потёртостями. */
export const checkerTex = (light: string, dark: string, repeat: [number, number]) => {
  const t = canvasTex(128, 128, (g) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        g.fillStyle = (x + y) % 2 ? dark : light
        g.fillRect(x * 64, y * 64, 64, 64)
      }
    for (let i = 0; i < 900; i++) {
      const a = (rnd() - 0.5) * 0.12
      g.fillStyle = a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`
      g.fillRect((rnd() * 128) | 0, (rnd() * 128) | 0, 2, 2)
    }
    g.strokeStyle = 'rgba(40,36,50,0.55)'
    g.lineWidth = 1.5
    for (let k = 0; k <= 128; k += 64) {
      g.beginPath()
      g.moveTo(k, 0)
      g.lineTo(k, 128)
      g.moveTo(0, k)
      g.lineTo(128, k)
      g.stroke()
    }
  }, repeat)
  return t
}

export const mat = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o)
export const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)

/** Ящик по габаритам: центр низа (x, y, z), ширина, высота, глубина. Тени отбрасывает и принимает. */
export function block(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  b.position.set(x, y + h / 2, z)
  b.castShadow = true
  b.receiveShadow = true
  return b
}

/** Плоскость-стена: принимает тени, сама их не даёт. */
export function plane(w: number, h: number, m: THREE.Material) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
  p.receiveShadow = true
  return p
}

/** Мягкий точечный свет с тенью VSM. */
export function softPoint(color: number, intensity: number, distance: number, decay = 1.6, radius = 8) {
  const l = new THREE.PointLight(color, intensity, distance, decay)
  l.castShadow = true
  l.shadow.mapSize.set(512, 512)
  l.shadow.bias = -0.003
  l.shadow.camera.near = 0.02
  l.shadow.radius = radius
  l.shadow.blurSamples = 16
  return l
}

/** Загрузчик .glb, понимающий сжатые gltfpack сетки (meshopt) — модели тяжёлых комнат ужаты им. */
let loaderP: Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTFLoader> | null = null
export function gltfLoader() {
  loaderP ??= Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  )
  return loaderP
}

/** Модель .glb из public/models: по высоте h, низ — в нуле, центр по x/z — в нуле. */
const glbCache = new Map<string, Promise<THREE.Group>>()
export async function glb(path: string, h: number) {
  // файл грузится и разбирается один раз — дальше копия (сетки и текстуры общие, материалы свои): перекладка
  // продуктов в холодильнике больше не грузит все модели заново
  if (!glbCache.has(path))
    glbCache.set(
      path,
      tracked(gltfLoader().then((l) => l.loadAsync(`${import.meta.env.BASE_URL}models/${path}`))).then((r) => r.scene),
    )
  const g = (await glbCache.get(path)!).clone(true)
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && !Array.isArray(m.material)) m.material = m.material.clone()
  })
  const b = new THREE.Box3().setFromObject(g)
  const size = b.getSize(new THREE.Vector3())
  g.scale.setScalar(h / size.y)
  const c = b.getCenter(new THREE.Vector3()).multiplyScalar(h / size.y)
  g.position.set(-c.x, -b.min.y * (h / size.y), -c.z)
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = true
    m.receiveShadow = true
    if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals() // модели перекусов без нормалей — иначе свет их не видит, они чёрные
    const old = m.material as THREE.MeshStandardMaterial
    const map = old.map
    if (map) map.colorSpace = THREE.SRGBColorSpace
    // без текстуры — цвет материала из модели (жёлтый початок был белым)
    m.material = new THREE.MeshLambertMaterial({ map, color: map ? 0xffffff : old.color, side: THREE.DoubleSide })
  })
  const holder = new THREE.Group()
  holder.add(g)
  return holder
}

/** Плитка столешницы: светлые квадраты с затиркой. */
export const tileTex = (base: string, grout: string, repeat: [number, number]) =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 300; i++) {
      const a = (rnd() - 0.5) * 0.1
      g.fillStyle = a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`
      g.fillRect((rnd() * 64) | 0, (rnd() * 64) | 0, 2, 2)
    }
    g.fillStyle = grout
    g.fillRect(0, 0, 64, 2)
    g.fillRect(0, 0, 2, 64)
  }, repeat)

/** Значок кнопки PS2 для парящих подсказок: серый шарик с цветным ✕ или ○. */
export function padTex(color: string, k: 'x' | 'o' | 'tri') {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(26, 22, 4, 32, 32, 30)
  gr.addColorStop(0, '#5a5a62')
  gr.addColorStop(1, '#24242a')
  x.fillStyle = gr
  x.beginPath()
  x.arc(32, 32, 30, 0, Math.PI * 2)
  x.fill()
  x.strokeStyle = color
  x.lineWidth = 7
  x.lineCap = 'round'
  x.beginPath()
  if (k === 'x') x.moveTo(20, 20), x.lineTo(44, 44), x.moveTo(44, 20), x.lineTo(20, 44)
  else if (k === 'tri') (x.lineJoin = 'round'), x.moveTo(32, 17), x.lineTo(47, 43), x.lineTo(17, 43), x.closePath()
  else x.arc(32, 32, 13, 0, Math.PI * 2)
  x.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// сколько файлов комнат (модели, текстуры) сейчас грузится — через общий загрузчик three: комната показывается
// целиком, когда всё догрузилось, а не по одной вещи (Room3D ждёт, пока загрузчик полсекунды стоит без дела)
export const loads = { pending: 0, done: 0, total: 0 }
{
  const mgr = THREE.DefaultLoadingManager
  const start = mgr.itemStart.bind(mgr)
  const end = mgr.itemEnd.bind(mgr)
  const fail = mgr.itemError.bind(mgr)
  mgr.itemStart = (url) => (loads.pending++, loads.total++, start(url))
  mgr.itemEnd = (url) => (loads.pending--, loads.done++, end(url))
  mgr.itemError = (url) => (loads.pending--, loads.done++, fail(url))
}

/** Загрузка, которая идёт мимо загрузчика three (модуль GLTFLoader подтягивается import'ом, и пока он грузится,
 * файлов ещё не видно): считается начатой сразу, чтобы комната не решила, что всё уже загрузилось. */
export function tracked<T>(p: Promise<T>) {
  loads.pending++
  const done = () => void loads.pending--
  p.then(done, done)
  return p
}

/** Обещание: все начатые загрузки закончились и полсекунды не начинаются новые (модели грузятся цепочками). */
export const loadsIdle = () =>
  new Promise<void>((res) => {
    let idle = 0
    const check = () => {
      idle = loads.pending > 0 ? 0 : idle + 1
      if (idle >= 5) res()
      else setTimeout(check, 100)
    }
    setTimeout(check, 150)
  })
