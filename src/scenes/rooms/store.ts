import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { block, canvasTex, glb, mat, paint, plane, rnd, softPoint, std, woodTex, type RoomDef, type RoomLive } from './kit'
import { setBrowse, setOutside, type Nav } from './storeBus'

// Магазинчик из ролика «в магазин» (store/*.webp, 540×960): мы стоим за прилавком, смотрим вниз в торговый зал —
// справа стеллаж с пачками уходит влево вглубь, за ним задняя стена с плакатами, жалюзи и колонной, крупная светлая
// плитка; посередине крутится пачка Doritos. Пол y = 0, камера на 1,5 м с наклоном вниз; стеллаж, стена и прилавок
// поставлены лучами кадра (верх полок у дальнего и ближнего конца сошёлся на одной высоте — 0,85 м).
// Этикетки товаров и плакаты — кадр ролика, где пачка стоит боком и полок не закрывает, из точки камеры кадра.

// тот же кадр для задней стены, но без нарисованных пачки Doritos и стеллажа — они стоят в зале моделями, и с отодвинутой
// камеры их копии на фото съезжали в сторону
const WALL = `${import.meta.env.BASE_URL}scenes/store/022_wall.webp`
const STREET = `${import.meta.env.BASE_URL}scenes/store/street.png`
// названия товаров на полках — марки, не переводятся
const NAMES: Record<string, string> = {
  doritos: 'Doritos', cheetos: 'Cheetos', lays: "Lay's", fritos: 'Fritos', funyuns: 'Funyuns', ruffles: 'Ruffles', sunchips: 'SunChips',
  goldfish: 'Goldfish', sourpatch: 'Sour Patch Kids', funyuns_hot: "Funyuns Flamin' Hot", fritos_hoops: 'Fritos Hoops', doritos_purple: 'Doritos Spicy Sweet Chili',
  cheezit: 'Cheez-It', poptarts: 'Pop-Tarts', scooby: 'Scooby-Doo! Cereal', cheerios: 'Cheerios', frostedflakes: 'Frosted Flakes', nesquik: 'Nesquik',
  nescau: 'Nescau', hellokitty: 'Hello Kitty', cheesebits: 'Cheese Bits', shortcake: 'Strawberry Shortcake',
  poptarts_princess: 'Pop-Tarts Princess', poptarts_wild: "Pop-Tarts Wildlicious", caprisun: 'Capri-Sun', koolaid: 'Kool-Aid', bloxiade: 'Bloxiade',
  milktea: 'Milk Tea', kitkat: 'KitKat', hersheys: "Hershey's", mms: "M&M's", toblerone: 'Toblerone', snickers_bar: 'Snickers', oreo: 'Oreo',
  cupcake: 'Cupcake', donuts: 'Donuts', icecream: 'Ice Cream', pizza: 'Pizza', popcorn: 'Popcorn', nestle: 'Nestlé', cheetos_hot: "Cheetos Flamin' Hot",
  doritos_red: 'Doritos Nacho', cupnoodles: 'Cup Noodles', pringles: 'Pringles', snickers: 'Snickers', surge: 'Surge', twinkies: 'Twinkies',
  gansito: 'Gansito', chocotorro: 'Chocotorro', candybars: 'Candy Bars',
}

// модели Sketchfab (CC BY), упрощены до уровня PS1 (ps1_models/source/lowpoly.py): гондола — Low Poly Store Shelves
// and Supermarket Rack Pack; Lays Bags 10 flavours; Cheetos 4 flavours; Cereal Box; Soda Cans; Coca Cola Refrigerator;
// psx cashier stand; Shopping Cart; Stylized Vending machine; Food Collection - Game Ready (продукты, store/grocery.glb)
const STORE = 'store/'

/** Модель целиком, Lambert с картой или цветом материала (у части моделей цвет без текстуры). */
async function model(path: string) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  const g = (await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${path}`)).scene
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals()
    const src = m.material as THREE.MeshStandardMaterial
    if (src.map) src.map.colorSpace = THREE.SRGBColorSpace
    m.material = new THREE.MeshLambertMaterial({ map: src.map ?? null, color: src.map ? 0xffffff : src.color, side: THREE.DoubleSide, transparent: src.transparent, opacity: src.opacity })
    m.castShadow = true
  })
  return g
}

/** Набор товаров (10 пачек Lay's и т. п.) → отдельные товары: каждая сетка — своя группа высотой h, низ в нуле. */
async function pieces(path: string, h: number) {
  const g = await model(path)
  g.updateMatrixWorld(true)
  // части одного товара (у банки — этикетка и металл с крышкой) стоят в модели друг в друге: собираем их вместе,
  // иначе каждая масштабировалась отдельно и крышка висела над банкой как свой товар
  const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; b: THREE.Box3 }[] = []
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
    geo.computeBoundingBox()
    if (geo.boundingBox!.getSize(new THREE.Vector3()).y < 1e-4) return
    parts.push({ geo, mat: m.material, b: geo.boundingBox! })
  })
  const groups: (typeof parts)[] = []
  for (const q of parts) {
    const c = q.b.getCenter(new THREE.Vector3())
    const same = groups.find((gr) => gr.some((o) => c.x > o.b.min.x && c.x < o.b.max.x && c.z > o.b.min.z && c.z < o.b.max.z))
    if (same) same.push(q)
    else groups.push([q])
  }
  return groups.map((gr) => {
    const b = gr.reduce((a, q) => a.union(q.b), new THREE.Box3())
    const k = h / b.getSize(new THREE.Vector3()).y
    const c = b.getCenter(new THREE.Vector3())
    const p = new THREE.Group()
    for (const q of gr) {
      q.geo.translate(-c.x, -b.min.y, -c.z)
      q.geo.scale(k, k, k)
      const one = new THREE.Mesh(q.geo, q.mat)
      one.castShadow = true
      p.add(one)
    }
    return p
  })
}

/** Набор продуктов Food Collection: каждый товар — своя группа в общем масштабе k (размеры в наборе — настоящие, в метрах),
 * низ в нуле; название — по имени сетки. Что не подписано в GROCERY, на полки не идёт. */
// какие товары набора стоят на полках — по названию из таблицы; пусто — набор не грузится вовсе
const GROCERY_ON = new Set<string>(['Молоко', 'Сок', 'Вино', 'Пиво', 'Вода', 'Оливковое масло', 'Соус', 'Консервы', 'Протеин', 'Шоколадка', 'Конфеты', 'Батончик', 'Сосиски', 'Каша', 'Кофе', 'Хлопья', 'Макароны', 'Соль'])
const GROCERY: [RegExp, string, number][] = [
  // [имя сетки, название, полка: 0 — напитки, 1 — консервы, 2 — сладкое, 3 — бакалея]
  [/Milk_Bottle/, 'Молоко', 0],
  [/Juice_Carton/, 'Сок', 0],
  [/Wine_Bottle/, 'Вино', 0],
  [/Beer_Bottle|Beer_Can/, 'Пиво', 0],
  [/SM_Bottle_01/, 'Вода', 0],
  [/Olive_Oil/, 'Оливковое масло', 0],
  [/Sause/, 'Соус', 1],
  [/Canned_Food/, 'Консервы', 1],
  [/Protein_Jar/, 'Протеин', 1],
  [/Chocolate_Bar/, 'Шоколадка', 2],
  [/Candies/, 'Конфеты', 2],
  [/Snack_01/, 'Батончик', 2],
  [/Sausages/, 'Сосиски', 2],
  [/Porridge/, 'Каша', 3],
  [/Coffee_Box/, 'Кофе', 3],
  [/Cereal_01/, 'Хлопья', 3],
  [/Pasta/, 'Макароны', 3],
  [/Salt_02/, 'Соль', 3],
]
async function grocery(path: string, k: number) {
  const g = await model(path)
  g.updateMatrixWorld(true)
  const out: { obj: THREE.Group; name: string; row: number }[] = []
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const id = (m.name || m.parent?.name || '') + ' ' + (m.parent?.name ?? '')
    const hit = GROCERY.find(([re]) => re.test(id))
    if (!hit || !GROCERY_ON.has(hit[1])) return
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
    geo.computeBoundingBox()
    const b = geo.boundingBox!
    const c = b.getCenter(new THREE.Vector3())
    geo.translate(-c.x, -b.min.y, -c.z)
    geo.scale(k, k, k)
    const one = new THREE.Mesh(geo, m.material)
    one.castShadow = true
    const p = new THREE.Group()
    p.add(one)
    out.push({ obj: p, name: tr(hit[1]), row: hit[2] })
  })
  return out
}

/** Модель высотой h, низ — в нуле, центр по x/z — в нуле. */
async function placed(path: string, h: number) {
  const g = await model(path)
  const b = new THREE.Box3().setFromObject(g)
  const size = b.getSize(new THREE.Vector3())
  const k = h / size.y
  g.scale.setScalar(k)
  const c = b.getCenter(new THREE.Vector3())
  g.position.set(-c.x * k, -b.min.y * k, -c.z * k)
  const holder = new THREE.Group()
  holder.add(g)
  return holder
}

/** Нажатие проходит сквозь скрытое: луч движка видит и невидимые сетки — спрятанные стрелки, затемнение и детали кассы
 * перехватывали нажатие, и движок подлетал к товару с пустым меню. */
function tapOnlyShown(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.raycast = (r, out) => {
      for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) return
      THREE.Mesh.prototype.raycast.call(m, r, out)
    }
  })
}

/** Группа вдоль направления (x, z) от точки p: локальная ось x — вдоль, +z — к нам. */
function along(p: [number, number], dir: [number, number]) {
  const g = new THREE.Group()
  g.position.set(p[0], 0, p[1])
  g.rotation.y = Math.atan2(-dir[1], dir[0])
  return g
}

/** Крупная светлая плитка пола с тёмной затиркой. */
const floorTex = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#e4e0e8'
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = 'rgba(70,66,80,0.45)'
    g.fillRect(0, 0, 64, 1)
    g.fillRect(0, 0, 1, 64)
  }, [12, 12])

/** Пиксельный крашеный металл полок: крупные пиксели 16×16 с перепадом тона и бликом по краю. */
const pixelMetal = (base: THREE.Color) => {
  const t = canvasTex(16, 16, (g) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const k = 0.74 + rnd() * 0.32 + (y < 2 ? 0.16 : y > 13 ? -0.16 : 0) // заметные пиксели; светлая кромка сверху, тень снизу
        g.fillStyle = `#${base.clone().multiplyScalar(k).getHexString()}`
        g.fillRect(x, y, 1, 1)
      }
  }, [10, 10])
  t.magFilter = t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  return t
}

export const store: RoomDef = {
  flight: 0.6, // по полкам — быстро: ассортимент большой
  parallax: 0, // стена за витриной — фото кадра, спроецированное из его камеры: при покачивании поехала бы
  w: 540,
  h: 960,
  vfov: 45,
  cam: [0, 1.5, 0],
  eye: [-0.546, 1.892, 1.048], // общий вид выставлен хозяйкой в свободной камере превью (камера кадра — прежняя, для фото стены)
  gaze: [0.084, 0.829, -1.685],
  zoom: 1.0974, // угол обзора шире, как в превью (51,3° против 47,3°)
  look: [0, -0.221, -2.457],
  tint: [0.98, 0.86, 1.08],
  ao: 0.06, // полки через 15 см — тёмные углы мельче
  bloom: 0.15, // дневной магазин: вблизи полки не светятся
  build(scene, ctx) {
    setBrowse(null) // подпись прошлого захода к полке не должна висеть в общем виде
    setOutside(false)
    // задняя стена: жалюзи, колонна, плакаты — рисунок из кадра
    const wallG = along([-0.531, -1.731], [0.83, -0.56])
    const wall = plane(4.2, 3, ctx.photo(WALL, 1.0)) // от рамы витрины (0,3) вправо: левее — стекло, за ним 3D-улица
    wall.position.set(2.4, 1.5, 0)
    wallG.add(wall)
    // верх стены над кадром — ровная краска (выше кадр зеркалился бы), под потолком
    const wallTop = plane(4.2, 0.8, mat({ map: paint('#4a4268', 0.06, [2, 1]) }))
    wallTop.position.set(2.4, 1.95, 0.005)
    wallG.add(wallTop)
    const overWindow = plane(1.8, 0.35, mat({ map: paint('#4a4268', 0.06, [1, 1]) })) // над высокой створкой витрины
    overWindow.position.set(-0.6, 2.175, 0.005)
    wallG.add(overWindow)
    // левее края кадра фото зеркалилось — жалюзи и колонна двоились; там продолжение витрины: жалюзи подняты, стекло
    // полупрозрачное, за ним через дорогу — 3D-дома (ps1_models/source/store_street.py рисует створку)
    const streetTex = ctx.loader.load(STREET)
    streetTex.colorSpace = THREE.SRGBColorSpace
    // створка высокая, до 2 м: камера стоит выше витрины и смотрит вниз — через низкое стекло видно только асфальт
    const wallLeft = plane(1.8, 2.0, new THREE.MeshBasicMaterial({ map: streetTex, transparent: true, depthWrite: false }))
    wallLeft.position.set(-0.6, 1.0, 0.004)
    wallG.add(wallLeft)
    // улица за витриной: наш тротуар, дорога с разметкой, тротуар напротив и ряд таунхаусов (Low Poly classical New York City
    // homes, 99.Miles, CC BY); без света — свой тон ночи ролика, как у фото
    const outside = new THREE.Group()
    wallG.add(outside)
    const flat = (w: number, d: number, x: number, z: number, map: THREE.Texture | null, color = 0xffffff) => {
      const p = plane(w, d, new THREE.MeshBasicMaterial({ map, color }))
      p.rotation.x = -Math.PI / 2
      p.position.set(x, 0.002, z)
      outside.add(p)
    }
    const road = canvasTex(64, 64, (g) => {
      g.fillStyle = '#3a3644'
      g.fillRect(0, 0, 64, 64)
      for (let i = 0; i < 300; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'
        g.fillRect(rnd() * 64, rnd() * 64, 1, 1)
      }
      g.fillStyle = '#d8c868'
      g.fillRect(0, 31, 36, 2) // прерывистая разметка
    }, [8, 1])
    // широкая улица: дома напротив далеко, в 12 м от стекла — целиком их видно из вида в окно (нажатие на витрину)
    flat(40, 2, -2, -1, paint('#7e7a88', 0.08, [16, 1]))
    flat(40, 7, -2, -5.5, road)
    flat(40, 3, -2, -10.5, paint('#7e7a88', 0.08, [16, 1]))
    const sky = plane(80, 30, new THREE.MeshBasicMaterial({ map: canvasTex(4, 64, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 64)
      gr.addColorStop(0, '#2a2048')
      gr.addColorStop(1, '#8a6a9a')
      g.fillStyle = gr
      g.fillRect(0, 0, 4, 64)
    }) }))
    sky.position.set(-2, 12, -40)
    outside.add(sky)
    void placed(STORE + 'nyc_homes.glb', 15).then((homes) => {
      homes.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        if (/Construction|Fence|Walls/.test(m.name)) m.visible = false // строительный забор и леса перед домами закрывали всю улицу
        const night = (x: THREE.Material) => new THREE.MeshBasicMaterial({ map: (x as THREE.MeshStandardMaterial).map ?? null, color: new THREE.Color(0.85, 0.74, 1.0), side: THREE.DoubleSide })
        m.material = Array.isArray(m.material) ? m.material.map(night) : night(m.material)
      })
      const front = new THREE.Box3()
      homes.updateMatrixWorld(true)
      homes.traverse((o) => o.visible && (o as THREE.Mesh).isMesh && front.expandByObject(o))
      homes.position.set(-2, 0, -12 - front.max.z) // фасады — по краю тротуара напротив
      outside.add(homes)
    })
    // жизнь на улице — только в виде из окна: прохожие (Low Detail Animated Crowd, Shahriar Shahrabi) и машины
    // (Ford Crown Victoria NYC Taxi — Aeroux, PSX Sedan — jonniemadeit; CC BY); грузятся при первом подходе к стеклу
    const life = new THREE.Group()
    life.visible = false
    outside.add(life)
    const movers: { o: THREE.Object3D; v: number; wait: number; act?: THREE.AnimationAction }[] = []
    let lifeMixer: THREE.AnimationMixer | null = null
    let lifeLoad: Promise<void> | null = null
    let lifeUntil = 0 // после ухода от окна улица ещё видна, пока камера улетает
    const NEAR_X = -14
    const FAR_X = 11
    const nightBasic = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const src = m.material as THREE.MeshStandardMaterial
        if (src.map) src.map.colorSpace = THREE.SRGBColorSpace
        m.material = new THREE.MeshBasicMaterial({ map: src.map ?? null, color: (src.map ? new THREE.Color(1, 1, 1) : src.color.clone()).multiply(new THREE.Color(0.85, 0.74, 1.0)), side: THREE.DoubleSide })
        m.frustumCulled = false // скелетные сетки считают рамку по позе покоя — на краю кадра пропадали бы
      })
    const loadLife = () =>
      (lifeLoad ??= (async () => {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const gl = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${STORE}street_crowd.glb`)
        gl.scene.updateMatrixWorld(true)
        // в модели 18 человек сеткой, у каждого свой скелет: каждого — в свою группу, ростом 1,7 м, на тротуар
        const crowd = new THREE.Group()
        const skinned: THREE.SkinnedMesh[] = []
        gl.scene.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && skinned.push(o as THREE.SkinnedMesh))
        lifeMixer = new THREE.AnimationMixer(crowd)
        const clip = gl.animations[0]
        skinned.forEach((m, i) => {
          let arm: THREE.Object3D = m.skeleton.bones[0]
          while (arm.parent && arm.parent !== m.parent) arm = arm.parent
          const b = new THREE.Box3().setFromObject(m, true)
          const c = b.getCenter(new THREE.Vector3())
          const p = new THREE.Group()
          p.position.set(c.x, b.min.y, c.z)
          crowd.add(p)
          crowd.updateMatrixWorld(true)
          p.attach(arm)
          p.attach(m)
          p.scale.setScalar(1.7 / Math.max(1e-3, b.max.y - b.min.y))
          // своя копия шага у каждого — со сдвигом по времени, чтобы не шли в ногу
          const names = new Set<string>()
          arm.traverse((o) => names.add(o.name))
          const own = new THREE.AnimationClip(`walk${i}`, clip.duration, clip.tracks.filter((tr) => names.has(tr.name.slice(0, tr.name.lastIndexOf('.')))))
          const v = (1.1 + rnd() * 0.5) * (i % 2 ? 1 : -1)
          const act = lifeMixer!.clipAction(own, crowd)
          act.time = rnd() * clip.duration
          act.timeScale = Math.abs(v) / 1.3
          act.play()
          const near = i < 8
          p.position.set(NEAR_X + rnd() * (FAR_X - NEAR_X), 0, near ? -1.0 - rnd() * 0.6 : -9.8 - rnd() * 1.4)
          p.rotation.y = v > 0 ? Math.PI / 2 : -Math.PI / 2 // лицом по ходу
          movers.push({ o: p, v, wait: 0, act })
        })
        nightBasic(crowd)
        life.add(crowd)
        // машины: по ближней полосе — вправо, по дальней — влево; уехав, возвращаются через пару секунд
        const cars: [string, number, number][] = [['nyc_taxi.glb', 1.5, Math.PI / 2], ['psx_sedan.glb', 1.45, 0], ['nyc_taxi.glb', 1.5, Math.PI / 2], ['psx_sedan.glb', 1.45, 0]]
        for (const [i, [file, h, yaw]] of cars.entries()) {
          const car = await placed(STORE + file, h)
          nightBasic(car)
          const v = (6 + rnd() * 3) * (i % 2 ? -1 : 1)
          const turn = new THREE.Group()
          car.rotation.y = yaw
          turn.add(car)
          turn.rotation.y = v > 0 ? 0 : Math.PI
          turn.position.set(v > 0 ? NEAR_X - 8 : FAR_X + 8, 0, v > 0 ? -4.2 : -7.4)
          life.add(turn)
          movers.push({ o: turn, v, wait: i * 2.5 })
        }
      })())
    const lifeTick = (dt: number) => {
      life.visible = atWindow || now < lifeUntil
      if (!life.visible) return
      lifeMixer?.update(dt)
      for (const m of movers) {
        if (m.wait > 0) {
          m.wait -= dt
          continue
        }
        m.o.position.x += m.v * dt
        const car = !m.act
        const lo = NEAR_X - (car ? 8 : 0)
        const hi = FAR_X + (car ? 8 : 0)
        if (m.o.position.x > hi || m.o.position.x < lo) {
          m.o.position.x = m.v > 0 ? lo : hi
          if (car) m.wait = 1 + rnd() * 4
        }
      }
    }
    scene.add(wallG)
    const column = block(0.12, 2.6, 0.12, mat({ map: paint('#6a5c90', 0.06) }), -0.137, 0, -1.922)
    scene.add(column)
    // пол
    const floor = plane(10, 10, mat({ map: floorTex() }))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0, -2)
    scene.add(floor)
    // стеллаж — магазинная гондола (модель): средняя стенка — по линии прежнего задника, к проходу — передние полки;
    // товары — наши модели перекусов и холодильника вперемешку с новыми (Lay's, Cheetos, хлопья, газировка)
    const rack = along([0.039, -1.767], [0.82, 0.572])
    scene.add(rack)
    const G = 2.6 / 2.92 // ширина гондолы в модели — 2,92 м, стеллаж — 2,6 м
    const shelves = [0.1, 0.66, 1.22, 1.79].map((y) => y * G + 0.004) // полки гондолы (по геометрии модели); надстройка — выше
    const CEIL = 2.3
    let raiseCeiling = (y: number) => void y // задаётся у потолка ниже
    void placed(STORE + 'gondola.glb', 2.17 * G).then((gd) => {
      gd.position.set(1.3, 0, -0.42) // центр модели по глубине — средняя стенка гондолы
      // полки — пиксельные, как всё ретро: своя текстура — уменьшена до 64 px и без сглаживания,
      // одноцветный металл — крупная пиксельная фактура того же цвета
      gd.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
        if (!(o as THREE.Mesh).isMesh || !m) return
        // тон — средний цвет своей текстуры (почти однотонная, уменьшение её не меняло) или цвет материала
        const base = m.color.clone()
        if (m.map?.image) {
          const c = document.createElement('canvas')
          c.width = c.height = 1
          const g2 = c.getContext('2d')!
          g2.drawImage(m.map.image as CanvasImageSource, 0, 0, 1, 1)
          const [r, g, b] = g2.getImageData(0, 0, 1, 1).data
          base.multiply(new THREE.Color(r / 255, g / 255, b / 255).convertSRGBToLinear())
        }
        base.multiplyScalar(0.36) // стеллажи темнее, чтобы не выбивались из полутёмного магазина
        m.map = pixelMetal(base)
        m.color.set(0xffffff)
        m.needsUpdate = true
      })
      rack.add(gd)
    })
    // товары — наши модели перекусов и холодильника вперемешку с моделями Sketchfab (Lay's, Cheetos, хлопья, газировка);
    // шаг на полке — по настоящей ширине пачки, чтобы все помещались и не налезали друг на друга
    const bags = ['food/doritos', 'food/cheetos', 'food/lays', 'food/fritos', 'food/funyuns', 'food/ruffles', 'food/sunchips', 'fridge/goldfish', 'fridge/sourpatch', 'fridge/funyuns_hot', 'fridge/fritos_hoops', 'fridge/doritos_purple']
    const boxes = ['food/cheezit', 'food/poptarts', 'fridge/scooby', 'fridge/cheerios', 'fridge/frostedflakes', 'fridge/nesquik', 'fridge/nescau', 'fridge/hellokitty', 'fridge/cheesebits', 'fridge/shortcake']
    // всё, что бывает в холодильнике (packModels) и в нашей еде, — тоже на полках; не влезшее — на новых полках сверху
    // корявые модели заменены (store2/, авторы — в packModels): пицца — коробка Ristorante, пончики, мороженое, Snickers,
    // Hershey's, шоколадки вместо M&M's, попкорн, Twinkies
    const rest = ['fridge/poptarts_princess', 'fridge/poptarts_wild', 'fridge/caprisun', 'fridge/koolaid', 'fridge/bloxiade', 'fridge/milktea', 'fridge/kitkat', 'store2/hersheys', 'store2/candybars', 'fridge/toblerone', 'store2/snickers', 'fridge/oreo', 'fridge/cupcake', 'store2/donuts', 'store2/icecream', 'store2/pizza', 'store2/popcorn', 'fridge/nestle', 'fridge/cheetos_hot', 'fridge/doritos_red', 'food/cupnoodles', 'food/pringles', 'food/surge', 'store2/twinkies', 'gansito', 'chocotorro']
    // настоящий размер товара по самой длинной стороне, м (×1,4 — как остальные товары, чуть крупнее жизни): раньше все
    // подгонялись под одну высоту, и плоские батончики (Kit Kat, Oreo) вырастали до полуметра в ширину
    const REAL: Record<string, number> = { kitkat: 0.15, oreo: 0.15, snickers_bar: 0.13, mms: 0.14, hersheys: 0.16, toblerone: 0.2, poptarts_princess: 0.21, poptarts_wild: 0.21, caprisun: 0.16, koolaid: 0.17, bloxiade: 0.22, milktea: 0.19, cupcake: 0.08, donuts: 0.25, icecream: 0.18, popcorn: 0.24, pizza: 0.3, snickers: 0.13, candybars: 0.2, nestle: 0.2, cheetos_hot: 0.22, doritos_red: 0.22, cupnoodles: 0.11, pringles: 0.23, surge: 0.12, twinkies: 0.2, gansito: 0.15, chocotorro: 0.14 }
    const realSize = (list: Good[]) =>
      list.map((g) => {
        const sz = new THREE.Box3().setFromObject(g.obj).getSize(new THREE.Vector3())
        const real = REAL[restName.get(g.obj) ?? '']
        if (real) g.obj.scale.multiplyScalar((real * 1.4) / Math.max(sz.x, sz.y, sz.z))
        return g
      })
    const restName = new Map<THREE.Object3D, string>()
    type Good = { obj: THREE.Object3D; name: string }
    const ours = (list: string[], h: number) => Promise.all(list.map((b) => glb(`${b}.glb`, h).then((o): Good => ({ obj: o, name: NAMES[b.split('/').pop()!] ?? b }))))
    const theirs = (file: string, h: number, name: string) => pieces(STORE + file, h).then((ps) => ps.map((o): Good => ({ obj: o, name })))
    void Promise.all([ours(bags, 0.22), ours(boxes, 0.3), theirs('lays.glb', 0.24, "Lay's"), theirs('cheetos.glb', 0.24, 'Cheetos'), theirs('soda.glb', 0.13, tr('Газировка')), GROCERY_ON.size ? grocery(STORE + 'grocery.glb', 1.1) : [], ours(rest, 0.24).then((gs) => (gs.forEach((g, i) => restName.set(g.obj, rest[i].split('/').pop()!)), realSize(gs)))])
      .then(([bagP, boxP, laysP, cheetosP, sodaP, groc, restP]) => {
        const more = (row: number): Good[] => groc.filter((q) => q.row === row)
        // что на какой полке: внизу напитки и хлопья, посередине пачки с консервами и сладким, наверху коробки и бакалея
        const plan: Good[][] = [
          [...sodaP, ...more(0)],
          [...bagP.slice(0, 7), ...laysP, ...more(1)],
          [...bagP.slice(7), ...cheetosP, ...bagP.slice(0, 3), ...more(2)],
          [...boxP, ...more(3)],
        ]
        // остальные товары — каждый по разу, рядами на новых полках над гондолой (сколько нужно)
        const L0 = 0.15
        const R0 = 2.45
        const extra: Good[][] = [[]]
        let fill = L0
        for (const g of restP) {
          const w = new THREE.Box3().setFromObject(g.obj).getSize(new THREE.Vector3()).x
          if (fill + w > R0 && extra[extra.length - 1].length) extra.push([]), (fill = L0)
          extra[extra.length - 1].push(g)
          fill += w + 0.02
        }
        const STEP = 0.36 // шаг полок надстройки: товары на ней в натуральный размер
        extra.forEach((list) => {
          const y = shelves[shelves.length - 1] + STEP
          shelves.push(y)
          plan.push(list)
          // полка надстройки: доска и стойки по бокам до неё — тем же пиксельным металлом, что гондола
          const metal = mat({ map: pixelMetal(new THREE.Color(0x8a8aa0).multiplyScalar(0.36)) })
          rack.add(block(2.36, 0.025, 0.42, metal, 1.3, y - 0.025, -0.24))
          for (const x of [0.11, 2.49]) rack.add(block(0.04, STEP + 0.02, 0.42, metal, x, y - STEP, -0.24))
        })
        // потолок поднимается над надстройкой (с лампами и верхом стен) — новые полки не упираются в него
        raiseCeiling(Math.max(CEIL, shelves[shelves.length - 1] + 0.42))
        shelves.forEach((y, row) => {
          const list = plan[row]
          const once = row >= 4 // на надстройке — каждый товар по разу, без повторов, в натуральный размер
          rows[row] = []
          // товары в 1,5 раза крупнее; ряд целиком между стойками гондолы (0,15…2,45) — крайние не режутся стенками;
          // соседи слегка заходят друг на друга (через одного — чуть глубже), ряд заполняет полку от стойки до стойки
          const L = 0.15
          const R = 2.45
          const GAP = -0.04
          const put: { p: THREE.Object3D; w: number; name: string }[] = []
          for (let i = 0, x = L; list.length && i < (once ? list.length : 200); i++) {
            const k = once ? i : (i * 7 + row * 3) % list.length
            const p = list[k].obj.clone()
            if (!once) p.scale.multiplyScalar(1.5)
            // не выше, чем до следующей полки (с запасом): товар не залезает на чужой стеллаж
            const room = (shelves[row + 1] ?? y + 0.6) - y - 0.06
            const h = new THREE.Box3().setFromObject(p).getSize(new THREE.Vector3()).y
            if (h > room) p.scale.multiplyScalar(room / h)
            const w = new THREE.Box3().setFromObject(p).getSize(new THREE.Vector3()).x
            if (x + w > R) break
            put.push({ p, w, name: list[k].name })
            x += w + GAP
          }
          const gap = put.length > 1 ? Math.min(-0.01, GAP + (R - L - put.reduce((a, q) => a + q.w + GAP, -GAP)) / (put.length - 1)) : 0
          const used = put.reduce((a, q) => a + q.w + gap, -gap)
          let x = L + (R - L - used) / 2
          put.forEach(({ p, w, name }, i) => {
            rows[row].push({ obj: p, name })
            p.traverse((o) => {
              const m = o as THREE.Mesh
              if (m.isMesh) m.receiveShadow = false // мелкие пачки в тени полок чернеют от карты теней (VSM)
            })
            // низ модели — ровно на полке, середина — по месту в ряду (у моделей начало координат бывает где угодно)
            const pb = new THREE.Box3().setFromObject(p)
            const dx = (pb.min.x + pb.max.x) / 2 - p.position.x
            const dy = pb.min.y - p.position.y
            p.position.set(x + w / 2 - dx, y - dy, -0.26 + (i % 2) * 0.07) // заходящие друг на друга — на разной глубине, не прорезаются
            p.rotation.y = (rnd() - 0.5) * 0.12
            p.rotation.x = row === 1 || row === 2 ? -0.08 : 0 // пакеты чуть откинуты назад
            rack.add(p)
            ctx.spin(p, { idle: 0, tilt: 0, sway: 0, float: 0.003 }) // товар чуть парит, не качаясь, — не задевает соседей и полку
            x += w + gap
          })
        })
      })
      .catch((e) => console.warn('store goods', e))

    // прогулка по полкам: нажатие на стеллаж — камера встаёт к товару; свайп влево-вправо — вдоль полки,
    // вверх-вниз — на другую полку; нажатие на пачку — снять её и покрутить пальцем; «Назад» — вернуть / уйти
    const rows: { obj: THREE.Object3D; name: string }[][] = []
    let at: { row: number; i: number } | null = null
    let up = false // смотрим на потолок
    const inRack = (o: THREE.Object3D | null) => {
      for (let x = o; x; x = x.parent) if (x === rack) return true
      return false
    }
    const productOf = (o: THREE.Object3D | null) => {
      for (const [row, list] of rows.entries())
        for (const [i, p] of (list ?? []).entries())
          for (let x = o; x; x = x.parent) if (x === p.obj) return { row, i }
      return null
    }
    // у полки меню рисует экран магазина (как в холодильнике) — сцена сообщает, что выбрано
    const shelfLight = new THREE.PointLight(0xfff4e8, 0, 2.2, 1.2)
    scene.add(shelfLight)
    const show = (row: number | null, i = 0) =>
      setBrowse(row === null ? null : { name: rows[row][i].name, row, rows: shelves.length, i, n: rows[row].length, held: !!held })
    const normal = new THREE.Vector3(Math.sin(rack.rotation.y), 0, Math.cos(rack.rotation.y)) // лицо стеллажа — к проходу
    // выбор как в холодильнике: у полки выбранная пачка крупно выплывает вперёд (крутится пальцем, нажатие — оборот),
    // по бокам те же стрелки, что у холодильника: следующая пачка прилетает сбоку, прежняя улетает и встаёт на место
    const ARROW = std({ color: 0xf4f2fa, metalness: 0.2, roughness: 0.35, emissive: 0x30303a })
    const arrowCone = (rz: number, x: number, y: number, nav: Nav) => {
      const a = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 4), ARROW)
      a.rotation.set(0.5, 0, rz)
      a.position.set(x, y, 0)
      a.scale.setScalar(0.13)
      a.userData.nav = nav
      return a
    }
    const arrowsG = new THREE.Group()
    arrowsG.add(arrowCone(Math.PI / 2, -0.1, 0, 'left'), arrowCone(-Math.PI / 2, 0.1, 0, 'right'), arrowCone(0, 0, 0.125, 'up'), arrowCone(Math.PI, 0, -0.125, 'down'))
    arrowsG.visible = false
    scene.add(arrowsG)
    tapOnlyShown(arrowsG)
    const navOf = (o: THREE.Object3D | null) => {
      for (; o; o = o.parent) if (o.userData.nav) return o.userData.nav as Nav
      return null
    }
    // holder — куда летит и куда смотрит, spinG — покачивание и поворот пальцем вокруг середины товара,
    // faceG — лежащий товар (шоколадка) встаёт лицом к нам, yawG — его длинной стороной по горизонтали, copy — сам товар, серединой в нуле
    type Held = { orig: THREE.Object3D; copy: THREE.Object3D; holder: THREE.Group; spinG: THREE.Group; faceG: THREE.Group; yawG: THREE.Group; home: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t0: number; k: number; turn: number }
    let held: Held | null = null
    const eyeNow = new THREE.Vector3()
    const lookNow = new THREE.Vector3()
    const leaving: { h: Held; q: THREE.Quaternion; t0: number; qs?: THREE.Quaternion[] }[] = []
    let now = 0
    // пачка Doritos в проходе стоит на пути к полкам: улетая к полке, она сворачивается (сжимается с оборотом),
    // при возврате — разворачивается, когда камера уже пролетела мимо
    let fold = 1 // 1 — пачка на месте, 0 — свёрнута
    let foldGoal = 1
    let foldAt = 0 // с какого времени разворачивать
    // перелёт между общим видом и полкой — дугой над кассой, как пролёт камеры в играх
    const HOME = new THREE.Vector3(0, 1.9, 0.75)
    const crane = (a: THREE.Vector3, b: THREE.Vector3) => {
      const v = a.clone().lerp(b, 0.5)
      v.y = Math.max(a.y, b.y) + 0.3
      return v
    }
    const putBack = (side = 0) => {
      if (!held) return
      ctx.unspin(held.spinG)
      // возвращается на своё место на полке серединой к середине (не дном — иначе проваливалась под полку), уменьшаясь
      // и поворачиваясь так, как стоит на полке
      if (side) leaving.push({ h: held, q: held.orig.getWorldQuaternion(new THREE.Quaternion()), t0: now })
      else {
        scene.remove(held.holder)
        held.orig.visible = true
      }
      held = null
    }
    const screenX = () => new THREE.Vector3(0, 1, 0).cross(normal).normalize().negate() // вправо по экрану у полки
    const pickUp = (row: number, i: number, side = 0) => {
      putBack(side)
      const orig = rows[row][i].obj
      const copy = orig.clone()
      copy.visible = true // листнули туда и сразу обратно: пачка на полке ещё спрятана, и копия выходила невидимой
      copy.position.set(0, 0, 0)
      copy.rotation.set(0, 0, 0)
      const local = new THREE.Box3().setFromObject(copy)
      const size = local.getSize(new THREE.Vector3())
      const flat = size.y < 0.4 * Math.min(size.x, size.z) // лежит плашмя (шоколадка, батончик) — лицевая сторона сверху
      // лежащий товар в модели бывает повёрнут наискосок: его длинная сторона (главная ось точек по x/z) — по горизонтали экрана
      let yaw = 0
      let long = size.x
      let short = size.z
      if (flat) {
        let sxx = 0, szz = 0, sxz = 0
        const c = local.getCenter(new THREE.Vector3())
        const v = new THREE.Vector3()
        copy.updateMatrixWorld(true)
        copy.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry.attributes.position
          for (let j = 0; j < pos.count; j += 3) {
            v.fromBufferAttribute(pos, j).applyMatrix4(m.matrixWorld).sub(c)
            sxx += v.x * v.x
            szz += v.z * v.z
            sxz += v.x * v.z
          }
        })
        yaw = 0.5 * Math.atan2(2 * sxz, sxx - szz)
        const turned = new THREE.Box3().setFromObject(new THREE.Group().add(copy.clone()).rotateY(yaw)).getSize(new THREE.Vector3())
        long = turned.x
        short = turned.z
      }
      const at0 = orig.getWorldPosition(new THREE.Vector3())
      const home = new THREE.Box3().setFromObject(orig).getCenter(new THREE.Vector3())
      // в 0,55 м перед глазами, ровно по взгляду и чуть выше середины — над подписью внизу экрана
      const to = eyeNow.clone().addScaledVector(lookNow.clone().sub(eyeNow).normalize(), 0.55).add(new THREE.Vector3(0, 0.035, 0))
      copy.position.copy(local.getCenter(new THREE.Vector3())).negate() // крутится вокруг середины, не вокруг дна
      // первая пачка встаёт с полки, следующие прилетают сбоку — как в холодильнике
      const from = side ? to.clone().addScaledVector(screenX(), side * 0.5) : home.clone()
      const holder = new THREE.Group()
      holder.position.copy(to)
      holder.lookAt(eyeNow) // лицом к нам, как пачка в холодильнике
      holder.position.copy(from)
      const spinG = new THREE.Group()
      const faceG = new THREE.Group()
      if (flat) faceG.rotation.x = Math.PI / 2 // верхней (лицевой) стороной к камере
      const yawG = new THREE.Group()
      yawG.rotation.y = yaw
      yawG.add(copy)
      faceG.add(yawG)
      spinG.add(faceG)
      holder.add(spinG)
      scene.add(holder)
      orig.visible = false
      // вблизи под светом полки светлые коробки (Strawberry Shortcake) выгорали в белое — у взятой пачки цвет чуть приглушён
      copy.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const dim = (x: THREE.Material) => {
          const c = x.clone() as THREE.MeshStandardMaterial
          c.color?.multiplyScalar(0.72)
          return c
        }
        m.material = Array.isArray(m.material) ? m.material.map(dim) : dim(m.material)
      })
      ctx.spin(spinG, { idle: 0.3, tilt: 0.04, sway: 0.15, float: 0.004 })
      // в кадре: высота ~ как пачка в холодильнике; лежащий товар — по его ширине, плитка может быть пошире
      const k = flat ? Math.min(0.2 / Math.max(short, 0.03), 0.22 / Math.max(long, 0.05)) : Math.min(0.2 / Math.max(size.y, 0.05), 0.14 / Math.max(size.x, 0.05))
      held = { orig, copy, holder, spinG, faceG, yawG, home, from, to, t0: now, k, turn: 0 }
      veil.position.copy(at0).addScaledVector(normal, 0.2) // перед пачками в 1,5 раза крупнее (иначе режет их пополам), но за взятой
      veil.quaternion.copy(rack.quaternion)
      arrowsG.position.copy(to)
      arrowsG.lookAt(eyeNow)
      arrowsG.visible = true
      arrowsG.children[0].visible = i > 0
      arrowsG.children[1].visible = i < rows[row].length - 1
      arrowsG.children[2].visible = row < shelves.length - 1
      arrowsG.children[3].visible = row > 0
      show(row, i)
    }
    // вид в окно: в шаге от стекла, взгляд чуть вверх на дома через улицу, угол обзора пошире
    let atWindow = false
    const outEye = new THREE.Vector3()
    const lookOut = () => {
      wallG.updateMatrixWorld(true)
      outEye.copy(wallG.localToWorld(new THREE.Vector3(-0.6, 1.5, 0.95)))
      const look = wallG.localToWorld(new THREE.Vector3(-0.6, 3.6, -12)) // в кадре рама витрины, улица и дома напротив целиком
      ctx.view(outEye, look, 62, crane(HOME, outEye))
      void loadLife()
      atWindow = true
      setOutside(true)
    }
    const goTo = (row: number, i: number, side = 0) => {
      const list = rows[row]
      if (!list?.length) return
      i = THREE.MathUtils.clamp(i, 0, list.length - 1)
      const fromHome = !at
      at = { row, i }
      const p = list[i].obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0))
      // глаза не ниже 0,8 м: фото зала спроецировано с высоты 1,5 м и снизу растягивается; к нижним полкам — смотрим сверху и чуть дальше
      const eye = p.clone().addScaledVector(normal, 0.9 + Math.max(0, 0.8 - p.y) * 0.3) // товары в 1,5 раза крупнее — стоим чуть дальше
      eye.y = Math.max(p.y + 0.12, 1.0) // не ниже верха кассы (0,95 м) — иначе камера оказывается внутри стойки
      ctx.view(eye, p, undefined, fromHome ? crane(HOME, eye) : undefined)
      eyeNow.copy(eye)
      lookNow.copy(p)
      foldGoal = 0
      foldAt = 0
      shelfLight.position.copy(eye)
      shelfLight.intensity = 0.35 // полку чуть подсвечиваем — в глубине она тёмная, но без засвета на пачке
      aisle.intensity = 0.9 // свет прохода висит у верхних полок — у полки он пересвечивал светлые коробки
      pickUp(row, i, side)
    }
    // взятый товар выплывает с полки на передний план, полка за ним притемняется
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.MeshBasicMaterial({ color: 0x06040a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))
    veil.visible = false
    scene.add(veil)
    tapOnlyShown(veil)
    const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, x), 3)
    const animate = (t: number) => {
      const dt = Math.min(0.1, t - now)
      now = t
      lifeTick(dt)
      if (foldAt && t >= foldAt) {
        foldAt = 0
        foldGoal = 1
      }
      if (fold !== foldGoal) {
        fold = foldGoal > fold ? Math.min(1, fold + dt / 0.5) : Math.max(0, fold - dt / 0.35)
        const e = fold * fold * (3 - 2 * fold)
        // касса стоит между камерой у полки и нижними полками: пока камера краном уходит вверх, она плавно опускается в пол
        // и встаёт обратно, когда камера возвращается высоко над ней
        counter.position.y = (e - 1) * 1.0
        counter.visible = fold > 0
        if (aisleBag) {
          aisleBag.scale.setScalar(Math.max(0.001, e))
          aisleBag.children[0].rotation.y = (1 - e) * Math.PI * 1.5 // сворачивается с оборотом
          aisleBag.visible = fold > 0
        }
      }
      const m = veil.material as THREE.MeshBasicMaterial
      m.opacity += ((held ? 0.78 : 0) - m.opacity) * 0.12 // блум и цветокор осветляют — заметно темнеет только от ~0,75
      veil.visible = m.opacity > 0.01
      for (const l of [...leaving]) {
        const e = ease((t - l.t0) / 0.35)
        l.h.holder.position.lerpVectors(l.h.to, l.h.home, e)
        if (!l.qs) l.qs = [l.h.holder.quaternion.clone(), l.h.spinG.quaternion.clone(), l.h.faceG.quaternion.clone(), l.h.yawG.quaternion.clone()]
        l.h.holder.quaternion.slerpQuaternions(l.qs[0], l.q, e)
        l.h.spinG.quaternion.slerpQuaternions(l.qs[1], new THREE.Quaternion(), e)
        l.h.faceG.quaternion.slerpQuaternions(l.qs[2], new THREE.Quaternion(), e)
        l.h.yawG.quaternion.slerpQuaternions(l.qs[3], new THREE.Quaternion(), e)
        l.h.holder.scale.setScalar(l.h.k + (1 - l.h.k) * e) // к полке — снова своего размера, без гигантов по бокам
        if (e >= 1) {
          scene.remove(l.h.holder)
          if (held?.orig !== l.h.orig) l.h.orig.visible = true // её уже снова взяли — на полке пусто
          leaving.splice(leaving.indexOf(l), 1)
        }
      }
      if (!held) return
      const e = ease((t - held.t0) / 0.45)
      held.holder.position.lerpVectors(held.from, held.to, e)
      held.holder.scale.setScalar(1 + (held.k - 1) * e)
      // нажатие на пачку — полный оборот, как в холодильнике
      if (held.turn > 0) {
        const d = Math.min(held.turn, dt * 9)
        held.turn -= d
        held.holder.rotateY(d)
      }
    }

    // прилавок, за которым мы стоим, — касса (модель psx cashier stand); пока грузится — деревянная тумба
    // придвинута к нам на 0,45 м — иначе в узком (телефонном) кадре касса закрывала нижнюю полку
    const counter = along([0.165, -0.026], [0.331, -0.119])
    const desk = block(2.4, 0.9, 0.6, mat({ map: woodTex('#5a2a14', [3, 1]) }), 0, 0, 0.3)
    counter.add(desk)
    scene.add(counter)
    void placed(STORE + 'cashier.glb', 0.95).then((c) => {
      c.position.set(0, 0, -0.3) // глубина стойки ~0,8 м — вся перед нами, крыло не уходит под камеру
      c.rotation.y = Math.PI // кассой к нам
      // витрина с конфетами на стойке — у самой камеры, её мелкая текстура там превращалась в непонятное пятно;
      // низкое крыло стойки с лентой закрывало от отодвинутой камеры весь пол зала с тележкой
      c.traverse((o) => {
        if (['Object_8', 'Object_10', 'Object_20', 'Object_22'].includes(o.name)) o.visible = false
      })
      counter.remove(desk)
      counter.add(c)
      tapOnlyShown(c)
    })
    // пачка Doritos в проходе — крутится сама и пальцем
    let aisleBag: THREE.Group | null = null
    void glb('store_bag.glb', 0.36).then((bag) => {
      const s = new THREE.Group()
      bag.position.y = -0.18
      bag.scale.multiplyScalar(1.431) // место и размер — расстановка хозяйки в превью (поворот — свой, пачка крутится)
      s.add(bag)
      s.position.set(-0.273, 1.182, -1.195)
      scene.add(s)
      ctx.spin(s, { idle: 0.35, tilt: 0.12 })
      aisleBag = s
      s.scale.setScalar(Math.max(0.001, fold))
      s.visible = fold > 0
      ctx.item(s, 'Doritos', [{ label: tr('Холодильник'), go: 'eat' }])
    })

    // свет: дневной магазинный, ровный, сверху
    // потолок: светлая плитка «армстронг» и три лампы-трубки (модель Weathered Fluorescent Light, упрощена)
    const tubes: THREE.Object3D[] = []
    const tubeLights: THREE.Light[] = []
    raiseCeiling = (y: number) => {
      const d = y - ceil.position.y
      if (d <= 0) return
      ceil.position.y = y
      for (const o of [...tubes, ...tubeLights]) o.position.y += d
      top.position.y += d
      // верх стен — до нового потолка
      wallTop.scale.y = (y - 1.55) / 0.8
      wallTop.position.y = (1.55 + y) / 2
      overWindow.scale.y = (y - 2.0) / 0.35
      overWindow.position.y = (2.0 + y) / 2
    }
    const ceilTex = canvasTex(64, 64, (g) => {
      g.fillStyle = '#8a8894'
      g.fillRect(0, 0, 64, 64)
      for (let i = 0; i < 160; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(120,118,130,0.25)' : 'rgba(255,255,255,0.3)'
        g.fillRect(rnd() * 64, rnd() * 64, 1, 1)
      }
      g.fillStyle = '#5a5866'
      g.fillRect(0, 0, 64, 2)
      g.fillRect(0, 0, 2, 64)
    }, [10, 8])
    // потолок — только внутри зала, по стену с витриной: раньше он выходил за стекло и сеткой плитки закрывал улицу
    ceilTex.repeat.set(17.5, 10)
    const ceil = plane(14, 8, mat({ map: ceilTex }))
    ceil.rotation.x = Math.PI / 2
    ceil.position.set(1, CEIL, 4)
    wallG.add(ceil)
    for (const z of [-0.6, -1.25, -1.9]) {
      void placed(STORE + 'fluorescent.glb', 0.09).then((f) => {
        f.position.set(0, ceil.position.y - 0.09, z)
        tubes.push(f)
        f.rotation.y = Math.PI / 2 // трубка вдоль зала поперёк взгляда
        f.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh) (m.material as THREE.MeshLambertMaterial).emissive = new THREE.Color(0xfff4dc) // трубка светится
        })
        scene.add(f)
      })
      const l = softPoint(0xfff6e8, 0.45, 5, 1.3, 10)
      l.castShadow = false // тень даёт общий верхний свет; у каждой трубки своя — ещё 6 проходов сцены на лампу
      l.position.set(0, 2.05, z)
      tubeLights.push(l)
      scene.add(l)
    }
    scene.add(new THREE.HemisphereLight(0xf0e8ff, 0x302838, 1.0))
    const top = softPoint(0xfff8f0, 1.6, 6, 1.1, 14)
    top.position.set(0.1, 2.6, -0.9)
    scene.add(top)
    // ровный магазинный свет со стороны прохода — полки сверху не закрывают товар от него (без теней)
    const aisle = new THREE.PointLight(0xfff4ea, 2.2, 5, 1.0)
    aisle.position.set(-0.4, 1.3, 0.2)
    scene.add(aisle)
    const sideways = (d: number) => at && rows[at.row][at.i + d] && goTo(at.row, at.i + d, d)
    const shelf = (d: number) => {
      if (!at) return
      const row = THREE.MathUtils.clamp(at.row + d, 0, shelves.length - 1)
      const x = rows[at.row][at.i].obj.position.x
      const list = rows[row]
      let best = 0
      list.forEach((q, k) => {
        if (Math.abs(q.obj.position.x - x) < Math.abs(list[best].obj.position.x - x)) best = k
      })
      goTo(row, best)
    }
    const nav = (n: Nav) => {
      if (n === 'back') return void live.back?.()
      if (n === 'take') return void (held && (held.turn += Math.PI * 2))
      if (n === 'left') sideways(-1)
      if (n === 'right') sideways(1)
      if (n === 'up') shelf(1)
      if (n === 'down') shelf(-1)
    }
    // кнопки меню у полки (экран магазина)
    const onNav = (e: Event) => nav((e as CustomEvent<Nav>).detail)
    window.addEventListener('store-nav', onNav)
    const live: RoomLive = {
      dispose: () => window.removeEventListener('store-nav', onNav),
      tick: animate,
      grab: (obj) => !at || obj === held?.spinG, // у полки крутится только выбранная пачка (её группа вращения)
      tap: (hit) => {
        const n = navOf(hit)
        if (n) {
          nav(n)
          return true
        }
        if (held && hit && productOf(hit) === null) {
          for (let x: THREE.Object3D | null = hit; x; x = x.parent)
            if (x === held.copy) {
              held.turn += Math.PI * 2 // нажатие на пачку — полный оборот, как в холодильнике
              return true
            }
        }
        const p = productOf(hit)
        if (at && p) {
          if (p.row !== at.row || p.i !== at.i) goTo(p.row, p.i)
          return true
        }
        if (!at && inRack(hit)) {
          goTo(p?.row ?? 3, p?.i ?? 6)
          return true
        }
        // нажатие на стекло витрины — камера краном подходит к окну и смотрит на улицу и дома напротив
        if (atWindow) return true
        if (!at)
          for (let o = hit; o; o = o.parent)
            if (o === wallLeft) {
              lookOut()
              return true
            }
        // касса стоит перед нижней полкой: нажатие по ней — к нижней полке (иначе движок подлетал к товару за ней с пустым меню)
        for (let o = hit; o; o = o.parent)
          if (o === counter) {
            if (!at) goTo(0, Math.floor((rows[0]?.length ?? 1) / 2))
            return true
          }
        // по пачке (на полке, взятой или возвращающейся) — всегда наш жест: иначе движок подлетает к ней вплотную с пустым меню
        for (let o = hit; o; o = o.parent) if (o === held?.holder || leaving.some((l) => l.h.holder === o)) return true
        return !!at || productOf(hit) !== null
      },
      swipe: (dx, dy) => {
        if (!at && !held && Math.abs(dy) > Math.abs(dx)) {
          // в общем виде: свайп вверх — посмотреть на потолок с лампами, вниз — обратно в зал
          up = dy < 0
          ctx.view(up ? new THREE.Vector3(0, 1.5, 0) : null, up ? new THREE.Vector3(0, 2.6, -2.2) : undefined)
          return true
        }
        if (!at) return false
        if (Math.abs(dx) > Math.abs(dy)) sideways(dx < 0 ? 1 : -1)
        else shelf(dy < 0 ? 1 : -1)
        return true
      },
      back: () => {
        if (atWindow) {
          atWindow = false
          lifeUntil = now + 1.4 // пока камера улетает от окна
          setOutside(false)
          ctx.view(null, undefined, undefined, crane(outEye, HOME))
          return true
        }
        if (at) {
          putBack()
          arrowsG.visible = false
          at = null
          ctx.view(null, undefined, undefined, crane(eyeNow, HOME))
          shelfLight.intensity = 0
          aisle.intensity = 2.2
          foldAt = now + 0.4 // камера уже поднялась над кассой и пачкой — они встают на место к концу перелёта
          show(null)
          return true
        }
        return false
      },
    }
    return live
  },
}
