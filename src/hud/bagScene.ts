import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOCK, type Bag } from '../lib/bags'
import { CAST, makeFood } from './foodCast'
import { blob, film, floorTex, paperTex, roomEnv, shade } from './studio'

// Супермаркет для «Пакетов на кассе»: зал с полками, лента, стол-парковка, пакеты на колёсиках. Правила — в BagJam.
// Оси: x — вправо, z — к зрителю. Сзади полки, перед ними лента, места у кассы, ближе всего — затор из пакетов.
// Одинаковые вещи (продукты, подставки, искры) — одной сеткой-копиркой, поэтому сцена лёгкая.

/** Продукты на ленте и цвет их пакета. Наборы: Fast Food Essentials (Cloudy Creates), Food Mega Pack (Binbun, CC0), Tiny Treats (Isa Lousberg, CC0), Food Kit (Kenney, CC0). */
export const FOOD: [string, string][] = [
  ['melon.glb', '#0fb336'],
  ['orange.glb', '#ff5500'],
  ['milk.glb', '#0f62ff'],
  ['donut_pink.gltf', '#ff2f9a'],
  ['burger.glb', '#ffcc00'],
  ['fries.glb', '#e0061f'],
  ['grapes.glb', '#6a1cf0'],
]
const SHELF = ['cake1.glb', 'cake2.glb', 'cake_strawberry.gltf', 'bread.gltf', 'croissant.gltf', 'cupcake.gltf', 'jam.glb', 'honey.glb', 'cheese.glb', 'pineapple.glb', 'pumpkin.glb', 'bottle.glb', 'can.glb', 'apple.glb', 'pepper.glb', 'banana.glb']

export const BELT_Y = 0.62
export const FRONT_Z = -3.05
export const BACK_Z = -4.15
export const SLOT_Z = -1.22
export const GRID_Z = 0.15 // дальний край стола
const WALL_Z = -6.6
const KRAFT = '#9c6236'

type Model = { geo: THREE.BufferGeometry; mat: THREE.Material }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

let loading: Promise<Map<string, Model>> | null = null
/** Модели одним куском: наибольший размер 1, стоят на y = 0, середина — в нуле. */
function loadModels() {
  loading ??= (async () => {
    const url = (f: string) => `${import.meta.env.BASE_URL}models/bag/${f}`
    const pal = await new THREE.TextureLoader().loadAsync(url('fast.png'))
    pal.colorSpace = THREE.SRGBColorSpace
    const out = new Map<string, Model>()
    await Promise.all([...FOOD.map((f) => f[0]), ...SHELF].map(async (f) => {
      const g = (await new GLTFLoader().loadAsync(url(f))).scene
      g.updateMatrixWorld(true)
      const parts: THREE.BufferGeometry[] = []
      let map: THREE.Texture | null = null
      g.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const p = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld)
        for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv'].includes(k)) p.deleteAttribute(k)
        parts.push(p)
        map ??= (m.material as THREE.MeshStandardMaterial).map
      })
      const geo = mergeGeometries(parts)
      geo.computeBoundingBox()
      const b = geo.boundingBox!
      const c = b.getCenter(V())
      const s = b.getSize(V())
      geo.translate(-c.x, -b.min.y, -c.z)
      geo.scale(1 / Math.max(s.x, s.y, s.z), 1 / Math.max(s.x, s.y, s.z), 1 / Math.max(s.x, s.y, s.z))
      out.set(f, { geo, mat: new THREE.MeshPhysicalMaterial({ map: /burger|fries/.test(f) ? pal : map, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.18 }) })
    }))
    return out
  })()
  loading.catch(() => (loading = null))
  return loading
}

const plain = (color: string, rough = 0.4, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...more })
/** Глянцевый пластик, как леденец. */
const shiny = (color: string) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 })
function add(to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.castShadow = shadow
  m.receiveShadow = true
  to.add(m)
  return m
}
const block = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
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
/** Стрелка с толщиной, лежит на плоскости, смотрит вдаль (−z). */
const arrowGeo = () => {
  const s = new THREE.Shape()
  s.moveTo(0, 0.3).lineTo(0.28, 0.02).lineTo(0.12, 0.02).lineTo(0.12, -0.28).lineTo(-0.12, -0.28).lineTo(-0.12, 0.02).lineTo(-0.28, 0.02).closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.025, bevelSegments: 3 })
  return g.rotateX(-Math.PI / 2)
}
const TURN = { up: 0, right: -Math.PI / 2, down: Math.PI, left: Math.PI / 2 }

/** Пакет на экране. Размер в сцене задаёт root.scale, крышка открывается от 0 до 1. */
export type BagView = { root: THREE.Group; lid: THREE.Group; body: THREE.MeshStandardMaterial; arrow: THREE.Mesh; ok: THREE.Group; load: THREE.InstancedMesh | null; pips: THREE.Mesh[]; w: number; d: number }

export type Shop = Awaited<ReturnType<typeof makeShop>>
export async function makeShop(canvas: HTMLCanvasElement, cols: number, rows: number, slots: number, tint: boolean) {
  const models = await loadModels()
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  r.shadowMap.enabled = true
  film(r, 1.12)
  r.shadowMap.autoUpdate = false // тени — через кадр: они дороже всего остального
  let odd = false
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#ee7f5f')
  scene.environmentIntensity = 0.62
  scene.add(new THREE.HemisphereLight('#fff3ea', '#a07ad0', 0.5))
  const paper = paperTex()
  const sun = new THREE.DirectionalLight('#fff7ec', 2.6)
  sun.position.set(-5, 11, 6)
  sun.target.position.set(0, 0, -1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 30 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 4
  sun.shadow.blurSamples = 12
  scene.add(sun, sun.target)

  // пол — глянцевая плитка
  const tile = floorTex('#efe6f2', '#cdb0d6', 'rgba(110,60,120,0.3)')
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.repeat.set(10, 7)
  const floor = add(scene, new THREE.PlaneGeometry(48, 34), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.24 }), 0, 0, 4, false)
  floor.rotation.x = -Math.PI / 2

  // стена
  add(scene, new THREE.PlaneGeometry(48, 14), plain('#ea6f4f', 0.7), 0, 7, WALL_Z - 0.55, false)
  add(scene, block(48, 0.35, 0.2), plain('#ffffff', 0.4), 0, 0.17, WALL_Z - 0.4, false)

  // полки: каждая со своим цветом, навесом и товарами
  const goods = new Map<string, THREE.Matrix4[]>() // ключ с «*» — вещь отбрасывает тень
  const put = (f: string, x: number, y: number, z: number, size: number, turn = 0, cast = false) => {
    const k = f + (cast ? '*' : '')
    if (!goods.has(k)) goods.set(k, [])
    goods.get(k)!.push(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(size, size, size)))
  }
  const units: { x: number; col: string; stripe: string; rows: string[][] }[] = [
    { x: 0, col: '#ff4d9f', stripe: '#f0107c', rows: [['cake1.glb', 'cake_strawberry.gltf', 'cake2.glb'], ['donut_pink.gltf', 'cupcake.gltf', 'donut_pink.gltf', 'cupcake.gltf'], ['bread.gltf', 'croissant.gltf', 'bread.gltf']] },
    { x: -4.3, col: '#ffae12', stripe: '#ff7400', rows: [['jam.glb', 'honey.glb', 'jam.glb', 'honey.glb'], ['cheese.glb', 'honey.glb', 'cheese.glb'], ['pumpkin.glb', 'pumpkin.glb', 'pumpkin.glb']] },
    { x: 4.3, col: '#1fa8f5', stripe: '#0b62f0', rows: [['bottle.glb', 'milk.glb', 'bottle.glb', 'milk.glb', 'bottle.glb'], ['can.glb', 'can.glb', 'can.glb', 'can.glb', 'can.glb'], ['milk.glb', 'milk.glb', 'milk.glb', 'milk.glb']] },
    { x: -8.6, col: '#4fcb3c', stripe: '#0f9d34', rows: [['pineapple.glb', 'pineapple.glb', 'pineapple.glb', 'pineapple.glb'], ['apple.glb', 'pepper.glb', 'apple.glb', 'pepper.glb'], ['melon.glb', 'melon.glb', 'melon.glb']] },
    { x: 8.6, col: '#9a5cf5', stripe: '#6420d8', rows: [['grapes.glb', 'banana.glb', 'grapes.glb', 'banana.glb'], ['orange.glb', 'orange.glb', 'orange.glb', 'orange.glb'], ['cake2.glb', 'cake1.glb', 'cake_strawberry.gltf']] },
    { x: -12.9, col: '#ff4d9f', stripe: '#f0107c', rows: [['bread.gltf', 'croissant.gltf', 'bread.gltf'], ['jam.glb', 'jam.glb', 'honey.glb', 'jam.glb'], ['pumpkin.glb', 'melon.glb', 'pumpkin.glb']] },
    { x: 12.9, col: '#ffae12', stripe: '#ff7400', rows: [['can.glb', 'bottle.glb', 'can.glb', 'bottle.glb'], ['cheese.glb', 'cheese.glb', 'cheese.glb'], ['apple.glb', 'apple.glb', 'apple.glb', 'apple.glb']] },
  ]
  const white = plain('#ffffff', 0.3)
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1cf').multiplyScalar(1.5) })
  const backs = paint(64, 256, (c) => {
    // задняя стенка: светлее под лампой каждой полки, темнее к низу
    for (const [y0, y1] of [[0, 82], [82, 154], [154, 256]]) {
      const g = c.createLinearGradient(0, y0, 0, y1)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.5, '#d9d0dc')
      g.addColorStop(1, '#75607c')
      c.fillStyle = g
      c.fillRect(0, y0, 64, y1 - y0)
    }
  })
  const tagTex = paint(128, 64, (c) => {
    c.fillStyle = '#fffbe6'
    c.fillRect(0, 0, 128, 64)
    c.fillStyle = '#e5123f'
    c.fillRect(0, 0, 128, 14)
    c.fillStyle = '#3a1838'
    c.font = '700 38px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText('99', 64, 52)
  })
  const tagM = new THREE.MeshPhysicalMaterial({ map: tagTex, roughness: 0.3, clearcoat: 1 })
  const tagG = new RoundedBoxGeometry(0.34, 0.2, 0.03, 2, 0.012)
  for (const u of units) {
    const g = new THREE.Group()
    g.position.set(u.x, 0, WALL_Z)
    scene.add(g)
    const col = plain(u.col, 0.45)
    col.map = backs
    add(g, block(3.9, 3.7, 0.12), plain(u.stripe, 0.5), 0, 1.85, -0.46)
    add(g, new THREE.PlaneGeometry(3.7, 3.6), col, 0, 1.85, -0.39, false)
    blob(g, 5, 2.4, 0, 0.012, 0.35, 0.8)
    for (const d of [-1, 1]) add(g, block(0.16, 3.7, 1), white, d * 1.92, 1.85, 0)
    u.rows.forEach((row, i) => {
      const y = [2.5, 1.45, 0.4][i]
      add(g, block(3.8, 0.14, 1), white, 0, y - 0.07, 0.02)
      add(g, block(3.8, 0.16, 0.05, 0.02), plain(u.stripe, 0.4), 0, y - 0.08, 0.54, false)
      add(g, block(3.6, 0.05, 0.08, 0.02), lamp, 0, y + (i ? 0.88 : 0.98), 0.3, false).receiveShadow = false
      for (const x of [-1.2, 0, 1.2]) add(g, tagG, tagM, x, y - 0.08, 0.575, false)
      const size = Math.min(0.86, 3.5 / row.length)
      row.forEach((f, k) => {
        const x = (k - (row.length - 1) / 2) * (3.6 / row.length)
        put(f, u.x + x, y, WALL_Z + 0.12, size, (k % 3) * 0.4 - 0.3)
        put(f, u.x + x + 0.12, y, WALL_Z - 0.22, size * 0.92, (k % 3) * 0.6 + 0.5) // второй ряд: полка не пустая
        blob(g, size * 1.25, 0.95, x, y + 0.004, 0.1, 0.55)
      })
    })
    // полосатый навес с фестонами
    const n = 8
    for (let i = 0; i < n; i++) {
      const m = i % 2 ? white : plain(u.stripe, 0.5)
      const x = (i - (n - 1) / 2) * (4 / n)
      const top = add(g, new THREE.BoxGeometry(4 / n, 0.06, 1.05), m, x, 3.72, 0.35)
      top.rotation.x = 0.42
      const lip = add(g, new THREE.CylinderGeometry(2 / n, 2 / n, 0.06, 20, 1, false, -Math.PI / 2, Math.PI), m, x, 3.5, 0.84)
      lip.rotation.x = Math.PI / 2
    }
  }

  // столики с фруктами по бокам и тележки-корзины — видны на широком экране
  for (const [x, z, col, f] of [[-7.6, 0.6, '#ff9d5c', 'orange.glb'], [7.6, 0.6, '#8adf7a', 'apple.glb'], [-7.9, 3.7, '#c4a2ff', 'melon.glb'], [7.9, 3.7, '#ff8fc0', 'pumpkin.glb'], [-11.3, 1.8, '#6cc8ff', 'pineapple.glb'], [11.3, 1.8, '#ffc24a', 'banana.glb']] as const) {
    const g = new THREE.Group()
    g.position.set(x, 0, z)
    scene.add(g)
    add(g, block(2.3, 0.7, 1.6, 0.14), plain(col, 0.4), 0, 0.35, 0)
    add(g, block(2.42, 0.16, 1.72, 0.07), white, 0, 0.74, 0)
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 3 - layer; i++) for (let k = 0; k < 2 - (layer > 1 ? 1 : 0); k++)
      put(f, x + (i - (2 - layer) / 2) * 0.68, 0.8 + layer * 0.4, z + (k - 0.5) * 0.66 * (layer > 1 ? 0 : 1) + 0.06, 0.7, i * 1.3 + layer + k, true)
  }
  for (const [f, list] of goods) {
    const m = models.get(f.replace('*', ''))!
    const im = new THREE.InstancedMesh(m.geo, m.mat, list.length)
    list.forEach((x, i) => im.setMatrixAt(i, x))
    im.castShadow = f.endsWith('*')
    im.receiveShadow = true
    im.frustumCulled = false
    scene.add(im)
  }

  // лента: овальная дорожка, строится под ширину экрана
  const belt = new THREE.Group()
  scene.add(belt)
  const rubber = paint(64, 32, (c) => {
    c.fillStyle = '#2b2834'
    c.fillRect(0, 0, 64, 32)
    c.fillStyle = '#4a4656'
    c.fillRect(0, 0, 30, 32)
  })
  rubber.wrapS = rubber.wrapT = THREE.RepeatWrapping
  const beltMat = new THREE.MeshStandardMaterial({ map: rubber, roughness: 0.55 })
  const pink = shiny('#8a22e0')
  const gold = shiny('#ffb800')
  const chrome = plain('#e6e9f4', 0.13, { metalness: 1 })
  const turnR = (FRONT_Z - BACK_Z) / 2
  const midZ = (FRONT_Z + BACK_Z) / 2
  let half = 4
  const buildBelt = () => {
    for (const o of [...belt.children]) {
      belt.remove(o)
      ;(o as THREE.Mesh).geometry.dispose()
    }
    const oval = (rad: number) => {
      const s = new THREE.Shape()
      s.absarc(half, 0, rad, -Math.PI / 2, Math.PI / 2, false)
      s.absarc(-half, 0, rad, Math.PI / 2, Math.PI * 1.5, false)
      return s
    }
    const slab = (rad: number, h: number, y: number, m: THREE.Material, hole = 0) => {
      const s = oval(rad)
      if (hole) s.holes.push(new THREE.Path(oval(hole).getPoints(24)))
      const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 24 })
      g.rotateX(-Math.PI / 2)
      return add(belt, g, m, 0, y, midZ)
    }
    blob(belt, half * 2 + 3.6, 3.4, 0, 0.012, midZ + 0.15, 0.9)
    slab(turnR + 0.5, 0.4, 0.05, pink)
    slab(turnR + 0.56, 0.06, 0.3, white)
    slab(turnR + 0.6, 0.1, 0.5, chrome, turnR + 0.46)
    slab(0.1, 0.12, 0.52, chrome)
    // сама дорожка: полоса вдоль овала, картинка едет
    const N = 120
    const len = 4 * half + 2 * Math.PI * turnR
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= N; i++) {
      const [x, z, nx, nz] = track((i / N) * len, len)
      for (const d of [-1, 1]) {
        pos.push(x + nx * 0.44 * d, 0, z + nz * 0.44 * d)
        uv.push((i / N) * Math.round(len / 0.5), d > 0 ? 1 : 0)
      }
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    if (g.attributes.normal.getY(0) < 0) g.setIndex(idx.reverse()), g.computeVertexNormals()
    add(belt, g, beltMat, 0, BELT_Y, 0, false)
  }
  /** Точка дорожки на расстоянии d от левого конца переднего ряда: вправо, поворот, назад влево. */
  function track(d: number, len = 4 * half + 2 * Math.PI * turnR): [number, number, number, number] {
    d = ((d % len) + len) % len
    const arc = Math.PI * turnR
    if (d < 2 * half) return [-half + d, FRONT_Z, 0, 1]
    d -= 2 * half
    if (d < arc) return [half + Math.sin(d / turnR) * turnR, midZ + Math.cos(d / turnR) * turnR, Math.sin(d / turnR), Math.cos(d / turnR)]
    d -= arc
    if (d < 2 * half) return [half - d, BACK_Z, 0, -1]
    d -= 2 * half
    return [-half - Math.sin(d / turnR) * turnR, midZ - Math.cos(d / turnR) * turnR, -Math.sin(d / turnR), -Math.cos(d / turnR)]
  }

  // места у кассы
  const slotW = 1.75
  const slotX = (i: number) => (i - (slots - 1) / 2) * slotW
  blob(scene, slots * slotW + 1.3, 3, 0, 0.006, SLOT_Z, 0.7)
  add(scene, block(slots * slotW + 0.35, 0.12, 1.95, 0.06), shiny('#8a22e0'), 0, 0, SLOT_Z, false)
  const padPic = (n: number) => paint(160, 140, (c) => {
    c.fillStyle = '#c9f3fb'
    c.fillRect(0, 0, 160, 140)
    c.strokeStyle = '#12a9c6'
    c.lineWidth = 6
    c.setLineDash([14, 10])
    c.beginPath()
    c.roundRect(14, 14, 132, 112, 18)
    c.stroke()
    c.fillStyle = '#12a9c6'
    c.font = '700 74px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText(String(n), 80, 96)
  })
  for (let i = 0; i < slots; i++) {
    add(scene, block(1.6, 0.1, 1.56, 0.05), gold, slotX(i), 0.05, SLOT_Z, false)
    add(scene, new THREE.PlaneGeometry(1.46, 1.42).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: padPic(i + 1), roughness: 0.35 }), slotX(i), 0.105, SLOT_Z, false)
  }

  // стол-парковка
  const cell = Math.min(6.4 / cols, 5.1 / rows, 1.4)
  const gw = cell * cols
  const gd = cell * rows
  blob(scene, gw + 1.9, gd + 1.9, 0, 0.008, GRID_Z + gd / 2 + 0.1, 0.8)
  add(scene, block(gw + 0.5, 0.16, gd + 0.45, 0.08), chrome, 0, 0, GRID_Z + gd / 2, false)
  const lot = paint(cols * 96, rows * 96, (c) => {
    c.fillStyle = '#035f78'
    c.fillRect(0, 0, cols * 96, rows * 96)
    c.strokeStyle = 'rgba(255,255,255,0.35)'
    c.lineWidth = 4
    c.setLineDash([12, 12])
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      c.beginPath()
      c.roundRect(x * 96 + 8, y * 96 + 8, 80, 80, 16)
      c.stroke()
    }
  })
  const lotM = add(scene, new THREE.PlaneGeometry(gw + 0.16, gd + 0.12), new THREE.MeshStandardMaterial({ map: lot, roughness: 0.4 }), 0, 0.085, GRID_Z + gd / 2, false)
  lotM.rotation.x = -Math.PI / 2

  // ---- пакеты ----
  const aGeo = arrowGeo()
  const pipGeo = new THREE.SphereGeometry(0.055, 14, 10)
  const okGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.08, 32).rotateX(Math.PI / 2)
  const okTex = paint(128, 128, (c) => {
    c.fillStyle = '#35c95f'
    c.fillRect(0, 0, 128, 128)
    c.strokeStyle = '#fff'
    c.lineWidth = 20
    c.lineCap = c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(34, 66)
    c.lineTo(56, 88)
    c.lineTo(96, 42)
    c.stroke()
  })
  const okFace = new THREE.MeshStandardMaterial({ map: okTex, roughness: 0.3 })
  const wheel = plain('#3a2b58', 0.4)
  const pipOff = plain('#ffffff', 0.4)
  const pipOn = plain('#ffe04a', 0.2, { emissive: '#ffb300', emissiveIntensity: 0.5 })
  const H = 0.86
  const makeBag = (b: Bag): BagView => {
    const kraft = b.paper || !tint
    const w = b.w - 0.14
    const d = b.h - 0.16
    const col = b.paper ? KRAFT : FOOD[b.kind][1]
    const skin = (vertexColors: boolean) => new THREE.MeshPhysicalMaterial(b.paper
      ? { color: col, roughness: 0.78, bumpMap: paper, bumpScale: 2.2, vertexColors }
      : { color: col, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, vertexColors })
    const body = skin(false)
    const light = plain('#' + new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.45).getHexString(), 0.35)
    const root = new THREE.Group()
    // мешок: к низу у́же, бока надуты
    const g = new RoundedBoxGeometry(w, H, d, 3, 0.13)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / H + 0.5
      const k = 0.86 + 0.14 * y + Math.sin(y * Math.PI) * 0.06
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k)
    }
    g.computeVertexNormals()
    const sack = skin(true)
    sack.emissive = body.emissive
    sack.color = body.color // цвет общий: пакет темнеет и вспыхивает целиком
    add(root, shade(g, -H / 2, H * 0.3, 0.42), sack, 0, H / 2 + 0.1, 0)
    blob(root, w * 1.45, d * 1.5, 0, 0.095, 0.05, 0.85)
    // светлая отделка (кант и ручки: задняя стоит, передняя откинута) и тёмное (колёса, нутро) — по одному куску
    const hr = Math.min(0.25, w * 0.32)
    const arc = () => new THREE.TorusGeometry(hr, 0.045, 7, 14, Math.PI).scale(1, 1.3, 1)
    const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g)
    add(root, mergeGeometries([
      new RoundedBoxGeometry(w + 0.05, 0.12, d + 0.05, 2, 0.055).translate(0, H + 0.06, 0),
      arc().translate(0, H + 0.08, -d / 2 + 0.02),
      arc().rotateX(Math.PI * 0.95).translate(0, H + 0.03, d / 2 + 0.05),
    ].map(flat)), light)
    const dark: THREE.BufferGeometry[] = [new THREE.BoxGeometry(w - 0.14, 0.02, d - 0.14).translate(0, H + 0.115, 0)]
    for (const x of [-1, 1]) for (const z of [-1, 1]) dark.push(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12).rotateZ(Math.PI / 2).translate(x * (w / 2 - 0.16), 0.11, z * (d / 2 - 0.12)))
    add(root, mergeGeometries(dark.map(flat)), wheel)
    // крышка со стрелкой откидывается назад
    const lid = new THREE.Group()
    lid.position.set(0, H + 0.13, -d / 2 + 0.05)
    root.add(lid)
    add(lid, new RoundedBoxGeometry(w - 0.02, 0.18, d - 0.04, 3, 0.088), body, 0, 0.03, d / 2 - 0.05)
    const arrow = add(lid, aGeo, plain('#ffffff', 0.3), 0, 0.13, d / 2 - 0.05, false)
    arrow.rotation.y = TURN[b.dir]
    const big = Math.max(b.w, b.h) > 1 ? 1.2 : 1
    arrow.scale.setScalar(big)
    if (kraft) {
      // картинка на пакете: сам продукт на крышке, стрелка — рядом, поменьше
      const m = models.get(FOOD[b.kind][0])!
      const mini = add(lid, m.geo, m.mat, 0, 0.11, d / 2 - 0.05)
      mini.scale.setScalar(0.44)
      mini.rotation.set(0.25, 0.4, 0)
      arrow.scale.setScalar(0.78)
      if (b.w > 1) (mini.position.x = 0.4), (arrow.position.x = -0.4), arrow.scale.setScalar(1)
      else if (b.h > 1) (mini.position.z -= 0.45), (arrow.position.z += 0.42), arrow.scale.setScalar(1)
      else (mini.position.z -= 0.2), (arrow.position.z += 0.17)
    }
    const pips: THREE.Mesh[] = []
    const lamps = b.cap / FLOCK // лампочка — за каждую стайку
    for (let i = 0; i < lamps; i++) {
      const m = add(root, pipGeo, pipOff, (i - (lamps - 1) / 2) * 0.145, 0.3, d / 2 - 0.01, false)
      m.visible = false
      pips.push(m)
    }
    const ok = new THREE.Group()
    ok.add(new THREE.Mesh(okGeo, white))
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.25, 32), okFace)
    f.position.z = 0.045
    ok.add(f)
    ok.position.set(0, H * 0.62, d / 2 + 0.08)
    ok.rotation.x = -0.25
    ok.scale.setScalar(0)
    root.add(ok)
    scene.add(root)
    return { root, lid, body, arrow, ok, load: null, pips, w, d }
  }
  /** Где в пакете лежит n-й продукт: рядами, верхние — горкой. */
  const heap = (v: BagView, n: number): [number, number, number] => {
    const cols = v.w > 1.2 ? 5 : 3
    const row = Math.floor(n / cols)
    const layer = Math.floor(row / 3)
    return [((n % cols) - (cols - 1) / 2) * (v.w * (layer ? 0.62 : 0.8) / cols), H - 0.1 + layer * 0.12 + (n % 2) * 0.02, ((row % 3) - 1 + layer * 0.5) * v.d * 0.27]
  }
  /** Ещё один продукт лёг в пакет: выглядывает сверху; набралась стайка — загорелась лампочка. */
  const fillBag = (v: BagView, kind: number, n: number, cap: number) => {
    if (!v.load) {
      const m = models.get(FOOD[kind][0])!
      v.load = new THREE.InstancedMesh(m.geo, m.mat, cap)
      v.load.count = 0
      v.load.castShadow = v.load.receiveShadow = true
      v.load.frustumCulled = false
      v.root.add(v.load)
    }
    v.load.count = n + 1
    if ((n + 1) % FLOCK === 0 && v.pips[(n + 1) / FLOCK - 1]) v.pips[(n + 1) / FLOCK - 1].material = pipOn
  }
  /** В пакете тоже крутятся и толкаются; open — крышка: закрывается, и они пригибаются. */
  const stir = (v: BagView, time: number, spin: number, open: number) => {
    if (!v.load) return
    const k = v.root.scale // пакет вытянут под своё место, а продукты внутри — обычной формы
    const low = 0.25 + 0.75 * open
    for (let n = 0; n < v.load.count; n++) {
      const [x, y, z] = heap(v, n)
      qt.setFromEuler(eu.set(0.2, n * 1.9 + time * spin, 0))
      v.load.setMatrixAt(n, mx.compose(at.set(x, y + 0.07 * open + Math.abs(Math.sin(time * 6 + n * 1.3)) * 0.06 * open, z), qt, sc.set(0.42 / k.x, (0.42 / k.y) * low, 0.42 / k.z)))
    }
    v.load.instanceMatrix.needsUpdate = true
  }

  // ---- продукты на ленте: по одной сетке-копирке на вид ----
  const MAX = 110
  const crowd = FOOD.map(([f]) => {
    const m = models.get(f)!
    const im = new THREE.InstancedMesh(m.geo, m.mat, MAX)
    im.castShadow = im.receiveShadow = true
    im.frustumCulled = false
    im.count = 0
    scene.add(im)
    return im
  })
  const plates = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 28), plain('#ffffff', 0.3), MAX * 2)
  const qTex = paint(128, 128, (c) => {
    c.fillStyle = '#dcd6f2'
    c.fillRect(0, 0, 128, 128)
    c.fillStyle = '#5a3fa8'
    c.font = '700 92px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText('?', 64, 96)
  })
  const foil = new THREE.InstancedMesh(new RoundedBoxGeometry(0.62, 0.66, 0.5, 3, 0.1), new THREE.MeshStandardMaterial({ map: qTex, roughness: 0.2, metalness: 0.35 }), MAX)
  for (const im of [plates, foil]) {
    im.castShadow = im.receiveShadow = true
    im.frustumCulled = false
    im.count = 0
    scene.add(im)
  }
  const cols7 = FOOD.map((f) => new THREE.Color(f[1]))
  const mx = new THREE.Matrix4()
  const qt = new THREE.Quaternion()
  const eu = new THREE.Euler()
  const at = V()
  const sc = V()
  const startFrame = () => {
    for (const im of [...crowd, plates, foil]) im.count = 0
  }
  /** Продукт в этом кадре: squash — сплющивание (0 — нет), turn — поворот вокруг себя, lean — наклон на бегу. */
  const drawFood = (kind: number, x: number, y: number, z: number, size: number, squash: number, turn: number, lean: number, hidden: boolean, plate: boolean) => {
    const im = hidden ? foil : crowd[kind]
    if (im.count >= MAX) return
    qt.setFromEuler(eu.set(0, turn, lean))
    mx.compose(at.set(x, y + (hidden ? size * 0.36 : 0), z), qt, sc.set(size * (1 + squash * 0.5), size * (1 - squash), size * (1 + squash * 0.5)))
    im.setMatrixAt(im.count++, mx)
    if (!plate || plates.count >= MAX * 2) return
    mx.compose(at.set(x, BELT_Y + 0.02, z), qt.identity(), sc.set(size * 1.25, 0.6, size * 1.25))
    plates.setMatrixAt(plates.count, mx)
    plates.setColorAt(plates.count++, hidden ? white.color : cols7[kind])
  }

  // ---- искры и конфетти ----
  type Bit = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; size: number; col: THREE.Color; flat: boolean }
  const bits: Bit[] = []
  const bitMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 260)
  bitMesh.frustumCulled = false
  bitMesh.count = 0
  bitMesh.setColorAt(0, white.color)
  scene.add(bitMesh)
  const burst = (x: number, y: number, z: number, colors: string[], n: number, speed: number, flat = false) => {
    for (let i = 0; i < n && bits.length < 260; i++) {
      const a = Math.random() * 6.283
      const u = Math.random()
      const life = 0.4 + Math.random() * 0.6 + (flat ? 0.6 : 0)
      bits.push({ p: V(x, y, z), v: V(Math.cos(a) * speed * u, speed * (0.5 + Math.random() * 0.9), Math.sin(a) * speed * u), life, max: life, size: 0.6 + Math.random() * 0.9, col: new THREE.Color(colors[i % colors.length]), flat })
    }
  }

  // ---- супер-еда ----
  const heroId = Math.floor(Math.random() * CAST.length)
  const hero = makeFood(heroId)
  hero.visible = false
  hero.scale.setScalar(1.35)
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    depthWrite: false, transparent: true, toneMapped: false,
    map: paint(256, 256, (c) => {
      const g = c.createRadialGradient(128, 128, 20, 128, 128, 128)
      g.addColorStop(0, 'rgba(255,250,190,1)')
      g.addColorStop(0.45, 'rgba(255,224,90,0.75)')
      g.addColorStop(1, 'rgba(255,200,40,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 256, 256)
    }),
  }))
  halo.scale.setScalar(2.2)
  halo.position.set(0, 0.5, -0.35)
  hero.add(halo)
  scene.add(hero)
  const limb = (n: string) => hero.getObjectByName(n)
  const limbs = [limb('legL'), limb('legR'), limb('armL'), limb('armR')]
  /** Персонаж шагает и машет. */
  const walkHero = (time: number) => {
    const s = Math.sin(time * 13)
    if (limbs[0]) limbs[0].rotation.x = s * 0.8
    if (limbs[1]) limbs[1].rotation.x = -s * 0.8
    if (limbs[2]) limbs[2].rotation.z = -0.9 + Math.sin(time * 9) * 0.5
    if (limbs[3]) limbs[3].rotation.z = 0.9 - Math.sin(time * 9 + 1) * 0.5
    halo.material.rotation = time
    halo.scale.setScalar(2.1 + Math.sin(time * 5) * 0.2)
  }

  // ---- камера ----
  const cam = new THREE.PerspectiveCamera(30, 1, 0.5, 80)
  const home = V()
  const look = V()
  const PITCH = 0.74
  const fit = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1))
    r.setSize(w, h, false)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    const wide = Math.max(gw / 2 + 0.55, slots * slotW * 0.5 + 0.1)
    const pts = [V(-wide, 0, GRID_Z + gd + 0.3), V(wide, 0, GRID_Z + gd + 0.3), V(-wide, 0, SLOT_Z), V(wide, 0, SLOT_Z), V(0, 3.4, WALL_Z)]
    const p = V()
    let mid = 0
    for (let dist = 9; dist < 50; dist += 0.3) {
      let ok = true
      for (let turn = 0; turn < 4; turn++) {
        cam.position.set(0, Math.sin(PITCH) * dist, mid + Math.cos(PITCH) * dist)
        cam.lookAt(0, 0, mid)
        cam.updateMatrixWorld()
        let lo = 9
        let hi = -9
        ok = true
        for (const q of pts) {
          p.copy(q).project(cam)
          lo = Math.min(lo, p.y)
          hi = Math.max(hi, p.y)
          if (Math.abs(p.x) > 0.97) ok = false
        }
        if (hi - lo > 1.94) ok = false
        mid -= ((lo + hi) / 2) * dist * 0.3
      }
      if (ok) break
    }
    home.copy(cam.position)
    look.set(0, 0, mid)
    // лента — во всю видимую ширину, но не дальше боковых столов
    const lineZ = V(0, BELT_Y, midZ).project(cam).y
    const edge = V(1, lineZ, 0.5).unproject(cam).sub(cam.position)
    const k = (BELT_Y - cam.position.y) / edge.y
    half = Math.max(2.6, Math.min(4.6, edge.x * k - turnR - 0.75))
    buildBelt()
  }
  fit()
  const ro = new ResizeObserver(fit)
  ro.observe(canvas)

  const env = roomEnv(r, scene, V(0, 1.6, 0.5)) // отражения — когда зал и лента уже стоят
  const caster = new THREE.Raycaster()
  const aim = (e: { clientX: number; clientY: number }) => {
    const b = canvas.getBoundingClientRect()
    caster.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), cam)
    return caster
  }
  r.compile(scene, cam)

  return {
    models, cell, gw, gd, slotX, makeBag, fillBag, stir, startFrame, drawFood, burst, hero, walkHero, aim,
   
    cam,
    beltHalf: () => half,
    beltLen: () => 4 * half + 2 * Math.PI * turnR,
    /** Точка ленты на расстоянии d по кругу и какая это сторона: передняя (у пакетов), задняя или поворот. */
    /** off — сдвиг поперёк ленты: продукты идут в два ряда. */
    beltAt: (d: number, off = 0): [number, number, 'front' | 'back' | 'turn'] => {
      const [x, z, nx, nz] = track(d)
      return [x + nx * off, z + nz * off, nz === 1 ? 'front' : nz === -1 ? 'back' : 'turn']
    },
    drop: (v: BagView) => (v.load?.dispose(), scene.remove(v.root)),
    frame: (dt: number, time: number, kick: number, speed: number) => {
      rubber.offset.x = (rubber.offset.x + dt * speed * 2) % 1 // клетка картинки — 0,5 м ленты
      bitMesh.count = 0
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.life -= dt
        if (b.life <= 0) {
          bits.splice(i, 1)
          continue
        }
        b.v.y -= dt * (b.flat ? 7 : 9)
        if (b.flat) b.v.multiplyScalar(1 - dt * 1.2)
        b.p.addScaledVector(b.v, dt)
        const s = b.size * Math.min(1, (b.life / b.max) * 2)
        qt.setFromEuler(eu.set(time * 7 + i, i, time * 5))
        mx.compose(b.p, qt, sc.set(s * (b.flat ? 1.5 : 1), s * (b.flat ? 0.3 : 1), s))
        bitMesh.setMatrixAt(bitMesh.count, mx)
        bitMesh.setColorAt(bitMesh.count++, b.col)
      }
      for (const im of [...crowd, plates, foil, bitMesh]) {
        im.instanceMatrix.needsUpdate = true
        if (im.instanceColor) im.instanceColor.needsUpdate = true
      }
      cam.position.set(home.x + Math.sin(time * 0.5) * 0.12, home.y - kick * 0.12, home.z - kick * 0.12)
      cam.lookAt(look)
      odd = !odd
      if (odd) r.shadowMap.needsUpdate = true
      // three отсылает места копий на видеокарту раз за номер кадра, и проход теней этот номер уже занял:
      // без сдвига кадр без теней рисовал бы вчерашние места (и новые копии — в центре зала)
      else r.info.render.frame++
      r.render(scene, cam)
    },
    dispose: () => {
      ro.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh && !(o as THREE.Sprite).isSprite) return
        m.geometry?.dispose()
        for (const x of [m.material].flat()) {
          ;(x as THREE.MeshStandardMaterial).map?.dispose()
          x.dispose()
        }
        ;(o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose()
      })
      sun.shadow.map?.dispose()
      env.dispose()
      r.dispose()
      r.forceContextLoss()
    },
  }
}
