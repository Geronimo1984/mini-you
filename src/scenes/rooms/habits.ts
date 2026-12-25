import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { bad } from './bad'
import { desk } from './desk'
import { LAVA_GREEN, lavaLamp, type LavaColors } from './props'
import { block, canvasTex, glb, gltfLoader, loadsIdle, mat, paint, plane, rnd, std, woodTex, type RoomCtx, type RoomDef, type RoomLive } from './kit'

// Привычки — одна комната, обе стороны в одном кадре: слева полезные (стол с лава-лампой и дисками, синяя ночь),
// справа вредные (стол с пивом и сигаретами, бильярд, тёплая лампа). Стороны собраны своими построителями в своих
// группах на общем полу, у общей стены с постерами; стол слева уменьшен до настоящего размера (его сцена была крупнее
// жизни). За бильярдом — окно на ночную улицу (те же таунхаусы, что за витриной магазина).
// Нажатие на сторону — камера подлетает к ней, лист привычек показывает её привычки; нажатие на аквариум — подлёт
// к нему; «Назад» — к общему виду.

type Mode = 'good' | 'bad' | 'tank' | 'music' | 'window'

let backToRoom: (() => void) | null = null
// параллакс общего вида, как в спальне: палец (мышь) или наклон телефона чуть сдвигает камеру — ближнее едет сильнее
// дальнего, и комната читается объёмной; слушатели — одни на модуль
const lean = { tx: 0, ty: 0, x: 0, y: 0 }
window.addEventListener('pointermove', (e) => {
  lean.tx = (e.clientX / window.innerWidth) * 2 - 1
  lean.ty = (e.clientY / window.innerHeight) * 2 - 1
})
window.addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || e.beta == null) return
  lean.tx = Math.max(-1, Math.min(1, e.gamma / 25))
  lean.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25))
})
/** «Назад» из листа привычек, когда камера у одной из сторон: вернуться к общему виду комнаты. */
export const habitsBack = () => backToRoom?.()

// стол полезных привычек: пол сцены на y = −1, всё в 1/0,75 больше жизни
const GOOD = { pos: new THREE.Vector3(-0.6, 0.75, -2.45), scale: 0.75 } // стена стола — на общей задней стене
const BAD = { pos: new THREE.Vector3(2.1, 0, 0.4), scale: 0.8 }
const BAR_CORNER = new THREE.Vector3(0.72, 0, 0.45) // ближний левый угол сукна бильярда — крупным планом справа внизу кадра

const place = (side: typeof GOOD, v: [number, number, number]) => new THREE.Vector3(...v).multiplyScalar(side.scale).add(side.pos)

// вид каждой стороны вблизи — их прежние камеры, перенесённые в общую комнату
// аквариум посередине у задней стены, на тумбе
const WALL_Z = -2.75
const TANK = new THREE.Vector3(0.62, 0, WALL_Z + 0.32)
const SIDES: Record<Mode, { cam: THREE.Vector3; look: THREE.Vector3; fov: number }> = {
  good: { cam: place(GOOD, desk.cam), look: place(GOOD, desk.look), fov: desk.vfov ?? 62 },
  bad: { cam: place(BAD, bad.cam), look: place(BAD, bad.look), fov: bad.vfov ?? 62 },
  // аквариум — ракурс выставлен хозяйкой в свободной камере: слева сверху, наискось
  // (угол — по рамке кадра: 42° свободной камеры на весь экран = 31,9° по кадру)
  tank: { cam: new THREE.Vector3(-0.28, 1.54, -0.3), look: new THREE.Vector3(1.12, 0.65, -2.8), fov: 31.9 },
  // столик с бумбоксом под окном
  music: { cam: new THREE.Vector3(1.755, 1.75, WALL_Z + 1.59), look: new THREE.Vector3(1.955, 1.4, WALL_Z + 0.46), fov: 44 },
  // вид из окна на ночную улицу — ракурс выставлен хозяйкой в свободной камере: вплотную к стеклу, наискось вправо и чуть вверх
  window: { cam: new THREE.Vector3(1.72, 1.92, WALL_Z + 0.38), look: new THREE.Vector3(2.5, 2.45, WALL_Z - 2.47), fov: 70 },
}

function buildHabits(scene: THREE.Scene, ctx: RoomCtx) {
  const left = new THREE.Group()
  left.position.copy(GOOD.pos)
  left.scale.setScalar(GOOD.scale)
  const right = new THREE.Group()
  right.position.copy(BAD.pos)
  right.scale.setScalar(BAD.scale)
  scene.add(left, right)
  // сторона, к которой подлетели; null — общий вид на обе
  let side: Mode | null = null
  const sideView = () => {
    if (!side) ctx.view(null)
    else ctx.view(SIDES[side].cam, SIDES[side].look, SIDES[side].fov)
  }
  const go = (to: Mode | null) => {
    side = to
    sideView()
    window.dispatchEvent(new CustomEvent('habits-side', { detail: side })) // лист привычек — под сторону (у аквариума — оба листа)
  }
  // «вернуться к общему виду» у построителя стороны — к виду этой стороны, где стоим
  const wrap = (own: Mode): RoomCtx => ({
    ...ctx,
    view: (pos, look, fov) => (pos ? ctx.view(pos, look, fov ?? SIDES[own].fov) : sideView()),
  })
  // построители рассчитаны на сцену, но кладут всё через add — группа подходит
  const a = desk.build(left as unknown as THREE.Scene, wrap('good')) || undefined
  const b = bad.build(right as unknown as THREE.Scene, wrap('bad')) || undefined
  // интерьер общий: свои стены, пол и рассеянный свет у сторон убираем — один пол, одни стены, один свет на комнату;
  // у каждой стороны остаётся свой местный свет (лава-лампа и луна слева, лампа над столом справа)
  const own: THREE.Object3D[] = []
  for (const g of [left, right])
    g.traverse((o) => {
      const p = ((o as THREE.Mesh).geometry as THREE.PlaneGeometry | undefined)?.parameters
      if ((o as THREE.HemisphereLight).isHemisphereLight) own.push(o)
      else if ((o as THREE.Mesh).isMesh && p && 'width' in p && p.width === 6) own.push(o) // стены 6×4 / 6×3 и пол 6×6
    })
  const gone = (o: THREE.Object3D) => {
    o.visible = false
    o.traverse((m) => ((m as THREE.Mesh).raycast = () => {})) // луч нажатия видит и невидимое — убранное не должно перехватывать
  }
  own.forEach(gone)
  // ровный свет слабый — комнату лепят лампы пятнами: лава-лампы, аквариум, неон, лампа над бильярдом и улица в окне
  scene.add(new THREE.HemisphereLight(0x8a84d8, 0x1c1420, 0.42))
  scene.fog = new THREE.Fog(0x0c0a1c, 3.5, 10) // дальнее чуть тонет в темноте, как в спальне
  const H = 3.2
  const wallMat = mat({ map: paint('#2e2a58', 0.07, [4, 2]) })
  const wallPiece = (x0: number, x1: number, y0: number, y1: number) => {
    const w = plane(x1 - x0, y1 - y0, wallMat)
    w.position.set((x0 + x1) / 2, (y0 + y1) / 2, WALL_Z)
    scene.add(w)
  }
  // задняя стена с проёмом окна за бильярдом
  const WIN = { x0: 1.6, x1: 2.7, y0: 1.35, y1: 2.4 } // компактное окно над столиком с бумбоксом
  const SCONCE = { x: 0.42, y: 2.2 } // лава-бра — справа от Nevermind
  wallPiece(-3.6, WIN.x0, 0, H)
  wallPiece(WIN.x1, 4.6, 0, H)
  wallPiece(WIN.x0, WIN.x1, 0, WIN.y0)
  wallPiece(WIN.x0, WIN.x1, WIN.y1, H)
  // боковые стены
  for (const x of [-3.6, 4.6]) {
    const side = plane(6, H, wallMat)
    side.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2
    side.position.set(x, H / 2, 0.25)
    scene.add(side)
  }
  const floor = plane(8.2, 6, mat({ map: woodTex('#3a2c3a', [6, 4]) }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0.5, 0, 0.25)
  scene.add(floor)
  // потолок: без него над стенами просвечивала улица за окном
  const ceiling = plane(8.2, 6, mat({ map: paint('#1c1a30', 0.05, [4, 3]) }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(0.5, H, 0.25)
  scene.add(ceiling)
  const plinth = mat({ color: 0x1a1428 })
  scene.add(block(8.2, 0.08, 0.02, plinth, 0.5, 0, WALL_Z + 0.01))
  // окно: рама, подоконник, стекло с лёгким отражением
  const frame = mat({ map: woodTex('#d8d0e0', [1, 1]) })
  const cx = (WIN.x0 + WIN.x1) / 2
  scene.add(block(WIN.x1 - WIN.x0 + 0.1, 0.06, 0.08, frame, cx, WIN.y1, WALL_Z))
  scene.add(block(WIN.x1 - WIN.x0 + 0.2, 0.05, 0.2, frame, cx, WIN.y0 - 0.05, WALL_Z + 0.06))
  for (const x of [WIN.x0 - 0.03, cx, WIN.x1 + 0.03]) scene.add(block(0.06, WIN.y1 - WIN.y0, 0.08, frame, x, WIN.y0, WALL_Z))
  const glass = plane(WIN.x1 - WIN.x0, WIN.y1 - WIN.y0, new THREE.MeshBasicMaterial({ color: 0x6070c0, transparent: true, opacity: 0.12, depthWrite: false }))
  glass.position.set(cx, (WIN.y0 + WIN.y1) / 2, WALL_Z)
  scene.add(glass)
  // за окном — ночной Нью-Йорк: таунхаусы напротив, яркие мигающие неоновые вывески, фонари,
  // по дороге едут такси и машины с фарами (модели улицы магазина)
  const night = new THREE.Group()
  night.position.set(cx, 0, WALL_Z) // улица вровень с полом: окно на первом этаже, из общего вида видны дорога и витрины напротив
  scene.add(night)
  const flat = (w: number, d: number, z: number, color: number) => {
    const p = plane(w, d, new THREE.MeshBasicMaterial({ color }))
    p.rotation.x = -Math.PI / 2
    p.position.set(0, 0, z)
    night.add(p)
  }
  flat(60, 2, -1, 0x3a3648) // тротуар под окном
  flat(60, 5, -4.5, 0x1c1a26) // дорога
  flat(60, 2, -8, 0x3a3648) // тротуар напротив
  for (let x = -28; x < 28; x += 3) {
    const dash = plane(1.4, 0.12, new THREE.MeshBasicMaterial({ color: 0xd8c060 }))
    dash.rotation.x = -Math.PI / 2
    dash.position.set(x, 0.01, -4.5)
    night.add(dash)
  }
  const sky = plane(120, 50, new THREE.MeshBasicMaterial({ color: 0x0a0820 }))
  sky.position.set(0, 15, -60)
  night.add(sky)
  const FACADE = -9 // фасады напротив
  void glb('store/nyc_homes.glb', 14).then((homes) => {
    homes.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (/Construction|Fence|Walls/.test(m.name)) gone(m) // ограда модели велика и заходит в комнату — и не ловит нажатий
      const src = m.material as THREE.MeshStandardMaterial
      m.material = new THREE.MeshBasicMaterial({ map: src.map ?? null, color: new THREE.Color(0.2, 0.19, 0.38), side: THREE.DoubleSide }) // ночь: тёмные, синеватые
    })
    const h = new THREE.Group()
    h.add(homes)
    const front = new THREE.Box3()
    h.updateMatrixWorld(true)
    homes.traverse((o) => o.visible && (o as THREE.Mesh).isMesh && front.expandByObject(o))
    h.position.z = FACADE - front.max.z
    night.add(h)
  })
  const glow = (color: number) => new THREE.MeshBasicMaterial({ color, toneMapped: false })
  // неоновые вывески: надпись светится, контур мигает, у некоторых бегут огни
  // вертикальная (выше, чем шире) — буквы столбиком, как у вывесок отелей
  const neon = (text: string, color: string, w: number, h: number) =>
    canvasTex(256, Math.round((256 * h) / w), (g) => {
      const H = g.canvas.height
      g.fillStyle = '#05030a'
      g.fillRect(0, 0, 256, H)
      g.strokeStyle = color
      g.lineWidth = 6
      g.shadowColor = color
      g.shadowBlur = 18
      g.strokeRect(8, 8, 240, H - 16)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const lines = h > w ? [...text] : [text]
      const step = (H - 40) / lines.length
      g.font = `bold ${Math.round(h > w ? Math.min(step * 0.8, 180) : H * 0.5)}px Arial, sans-serif`
      for (const [color2, alpha] of [['#fff', 1], [color, 0.6]] as const) {
        g.fillStyle = color2
        g.globalAlpha = alpha
        lines.forEach((l, i) => g.fillText(l, 128, h > w ? 20 + step * (i + 0.5) : H / 2 + 2))
      }
      g.globalAlpha = 1
    })
  // ореол вокруг вывески — мягкое свечение на фасаде, дышит вместе с ней
  const haloTex = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,0.9)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })
  const signs: { m: THREE.Mesh; halo: THREE.MeshBasicMaterial; bulbs: THREE.MeshBasicMaterial[]; speed: number; ph: number; burst: number }[] = []
  const SIGNS: [string, string, number, number, number, number][] = [
    // надпись, цвет, x, y, ширина, высота
    // через окно из общего вида видна полоса x ≈ −1…5 на высоте до ~2,5 м — там вывесок больше
    ['BAR', '#ff2a6a', 0.2, 1.9, 1.6, 0.6],
    ['PIZZA', '#ffb020', 2.4, 2.2, 2.0, 0.6],
    ['OPEN 24H', '#30f0ff', 4.4, 1.7, 1.8, 0.5],
    ['LIQUOR', '#7aff4a', -2.4, 2.1, 2.0, 0.6],
    ['HOTEL', '#ff3030', 1.3, 4.2, 0.8, 2.6],
    ['DELI', '#ff7ae0', 6.6, 2.0, 1.6, 0.6],
    ['DINER', '#4aa0ff', -5.2, 2.0, 2.0, 0.6],
    ['XXX', '#ff40c0', 3.4, 2.75, 1.0, 0.4],
  ]
  SIGNS.forEach(([text, color, x, y, w, h], n) => {
    const m = plane(w, h, new THREE.MeshBasicMaterial({ map: neon(text, color, w, h), toneMapped: false }))
    m.position.set(x, y, FACADE + 0.25)
    night.add(m)
    const halo = new THREE.MeshBasicMaterial({ map: haloTex, color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    const hp = plane(w * 1.9, h * 1.9, halo)
    hp.position.set(x, y, FACADE + 0.22)
    night.add(hp)
    // у каждой второй — бегущие огоньки по рамке, как у старых вывесок
    const bulbs: THREE.MeshBasicMaterial[] = []
    if (n % 2 === 0) {
      const per = 2 * (w + h)
      const count = Math.round(per / 0.14)
      for (let i = 0; i < count; i++) {
        let d = (i / count) * per
        const at: [number, number] = d < w ? [d - w / 2, h / 2] : (d -= w) < h ? [w / 2, h / 2 - d] : (d -= h) < w ? [w / 2 - d, -h / 2] : [-w / 2, -h / 2 + (d - w)]
        const bm = new THREE.MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false })
        const b = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), bm)
        b.position.set(x + at[0] * 1.06, y + at[1] * 1.06, FACADE + 0.26)
        night.add(b)
        bulbs.push(bm)
      }
    }
    signs.push({ m, halo, bulbs, speed: 1 + rnd() * 4, ph: rnd() * 6, burst: 2 + rnd() * 8 })
  })
  // фонари вдоль тротуаров — тёплые шары света
  for (const [x, z] of [[-6, -1.8], [1, -1.8], [8, -1.8], [-3, -7.4], [4, -7.4], [11, -7.4]]) {
    night.add(block(0.08, 3.6, 0.08, mat({ color: 0x14121c }), x, 0, z))
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), glow(0xffe0a0))
    head.position.set(x, 3.6, z)
    night.add(head)
  }
  // машины: такси и седаны с фарами и стоп-сигналами, едут в обе стороны
  const cars: { o: THREE.Object3D; v: number; wait: number }[] = []
  const carModels: [string, number, number][] = [['store/nyc_taxi.glb', 1.5, Math.PI / 2], ['store/psx_sedan.glb', 1.45, 0], ['store/nyc_taxi.glb', 1.5, Math.PI / 2], ['store/nyc_taxi.glb', 1.5, Math.PI / 2], ['store/psx_sedan.glb', 1.45, 0]]
  carModels.forEach(([file, h, yaw], i) => {
    void glb(file, h).then((car) => {
      car.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const src = m.material as THREE.MeshStandardMaterial
        m.material = new THREE.MeshBasicMaterial({ map: src.map ?? null, color: (src.map ? new THREE.Color(1, 1, 1) : src.color.clone()).multiply(new THREE.Color(0.5, 0.46, 0.75)) })
      })
      const body = new THREE.Group()
      car.rotation.y = yaw
      body.add(car)
      // фары спереди (+x), стоп-сигналы сзади
      for (const dz of [-0.55, 0.55]) {
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), glow(0xfff4d0))
        head.position.set(2.3, 0.6, dz)
        body.add(head)
        const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(0xff2020))
        tail.position.set(-2.3, 0.65, dz)
        body.add(tail)
      }
      const v = (5 + rnd() * 4) * (i % 2 ? -1 : 1)
      const turn = new THREE.Group()
      turn.add(body)
      turn.rotation.y = v > 0 ? 0 : Math.PI
      turn.position.set(v > 0 ? -30 : 30, 0, v > 0 ? -3.4 : -5.6)
      night.add(turn)
      cars.push({ o: turn, v, wait: i * 1.7 })
    })
  })
  let lastT = 0
  const streetTick = (t: number) => {
    const dt = Math.min(0.1, lastT ? t - lastT : 0)
    lastT = t
    for (const s of signs) {
      // живой неон: гудит (мелкая дрожь яркости), дышит ореолом, иногда «заикается» серией вспышек и гаснет на миг;
      // огоньки по рамке бегут
      const buzz = 0.9 + 0.1 * Math.sin(t * 47 + s.ph * 9) * Math.sin(t * 13 + s.ph)
      const k = Math.sin(t * s.speed + s.ph)
      let flick = k > 0.93 ? 0.25 : k > 0.88 ? 0.7 : 1
      const cycle = (t + s.ph * 3) % (s.burst + 1.2) // раз в несколько секунд — серия коротких морганий
      if (cycle > s.burst) flick = Math.sin(cycle * 40) > 0 ? 0.15 : 1
      const on = flick * buzz
      ;(s.m.material as THREE.MeshBasicMaterial).color.setScalar(on)
      s.halo.opacity = 0.22 + 0.16 * on * (0.8 + 0.2 * Math.sin(t * 2 + s.ph))
      const step = Math.floor(t * 8 + s.ph * 10)
      s.bulbs.forEach((b, i) => b.color.setScalar((i + step) % 3 === 0 ? 1 : 0.18))
    }
    for (const c of cars) {
      if (c.wait > 0) {
        c.wait -= dt
        continue
      }
      c.o.position.x += c.v * dt
      if (Math.abs(c.o.position.x) > 30) {
        c.o.position.x = c.v > 0 ? -30 : 30
        c.wait = rnd() * 3
      }
    }
  }
  // бильярдный стол: вместо зелёной коробки — модель старинного стола на резных ножках (Pool Table Traditional,
  // fizyman, CC BY). Сукно модели — на месте прежнего (верх 0,55 в системе стола), шары и кий — свои: по ним бьёт биток
  let poolBox: THREE.Object3D | null = null
  let tableShift: { pool: THREE.Object3D; dx: number; dz: number } | null = null
  right.traverse((o) => {
    const p = ((o as THREE.Mesh).geometry as THREE.BoxGeometry | undefined)?.parameters
    if ((o as THREE.Mesh).isMesh && p && 'depth' in p && p.width === 3 && p.height === 0.55 && p.depth === 2) poolBox = o.parent
  })
  if (poolBox) {
    const pool = poolBox as THREE.Object3D
    const K = 1.227 // модель в метрах: высота стола 0,815 → 1,0 в системе бара (в комнате ×0,8 — 0,8 м)
    pool.position.y += 0.762 * K - 0.55 // ножки модели — на полу
    pool.children.forEach((o) => {
      const p = ((o as THREE.Mesh).geometry as THREE.BoxGeometry | undefined)?.parameters
      if ((o as THREE.Mesh).isMesh && p && 'depth' in p) gone(o) // коробка-сукно и борт
    })
    void glb('habits/pool_table.glb', 2.246 * K).then((table) => {
      table.traverse((o) => {
        if (/billiard_ball|pool_cue|ceiling_light/.test(o.name)) gone(o) // свои шары, кий; лампа висела бы посреди кадра
      })
      const holder = new THREE.Group()
      holder.add(table)
      holder.rotation.y = Math.PI / 2 // длинной стороной вдоль оси стола
      holder.position.set(0.5, 0.55 - 0.762 * K, -1) // середина и верх сукна — как у прежнего
      pool.add(holder)
      let tries = 0
      const placeTable = () => {
        // сдвиг модели стола относительно шаров — из расстановки хозяйки (стол мог загрузиться раньше или позже неё)
        if (!tableShift) return void (tries++ < 100 && setTimeout(placeTable, 50))
        pool.updateMatrixWorld(true)
        const inv = new THREE.Matrix4().copy(pool.matrixWorld).invert().setPosition(0, 0, 0)
        holder.position.add(new THREE.Vector3(tableShift.dx, 0, tableShift.dz).applyMatrix4(inv))
      }
      placeTable()
    })
  }
  // деревянной столешницы бара нет: банки, пачка, пепельница и сигареты лежат прямо на сукне бильярда,
  // крупнее (в общем виде терялись), той же кучкой у ближнего края стола
  right.updateMatrixWorld(true)
  let planks: THREE.Object3D | null = null
  let cloth: THREE.Mesh | null = null
  right.traverse((o) => {
    const p = ((o as THREE.Mesh).geometry as THREE.BoxGeometry | undefined)?.parameters
    if (!(o as THREE.Mesh).isMesh || !p || !('depth' in p)) return
    if (p.width === 3 && p.height === 0.05 && p.depth === 1.6) planks = o.parent
    if (p.width === 3 && p.height === 0.55 && p.depth === 2) cloth = o as THREE.Mesh
  })
  // угол бильярдного стола — как в кадре «Вредных привычек»: на месте прежней доски, так же по диагонали, крупным
  // планом справа внизу, выглядывает из правой части комнаты; на сукне у угла банки, пачка, пепельница и сигарета
  const bits: THREE.Object3D[] = []
  for (const o of [...right.children]) {
    if ((o as THREE.Light).isLight || !o.visible || o === planks) continue
    const sz = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3())
    if (sz.length() > 0.6 || sz.length() < 1e-4) continue
    bits.push(o)
  }
  if (planks && cloth) {
    const board = planks as THREE.Object3D
    const pool = (cloth as THREE.Mesh).parent!
    gone(board)
    // стол встаёт на место доски: тот же разворот, его ближний левый угол сукна (−1; 0) — в ближний левый угол доски
    // (−0,9; 1,6); высота — своя, на ножках
    pool.rotation.y = board.rotation.y
    const shift = new THREE.Vector3(-0.9 + 1, 0, 1.6).applyEuler(board.rotation)
    pool.position.set(board.position.x + shift.x, pool.position.y, board.position.z + shift.z)
    pool.updateMatrix()
    right.updateMatrixWorld(true)
    // мелочь — кучкой на сукне у угла, крупнее (в общем виде терялась). Каждую вешаем на свою подставку: сами
    // предметы парят и крутятся (движок держит их высоту в своей системе) — двигаем подставку, а не их
    // каждому предмету — своё место у угла, с промежутками (кучкой они перекрывали друг друга): высокие банки — сзади,
    // плоские пачка, пепельница и сигарета — впереди, у ближнего борта
    const SPOTS: [number, number][] = [[-0.66, -0.78], [-0.47, -0.72], [-0.76, -0.4], [-0.55, -0.36], [-0.36, -0.44], [-0.3, -0.62]] // внутри бортов
    const sized = bits.map((o) => ({ o, b: new THREE.Box3().setFromObject(o) })).sort((p, q) => q.b.getSize(new THREE.Vector3()).y - p.b.getSize(new THREE.Vector3()).y)
    sized.forEach(({ o, b }, i) => {
      const base = right.worldToLocal(new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2))
      const [sx, sz] = SPOTS[i % SPOTS.length]
      const target = new THREE.Vector3(sx, 0.55 + 0.018, sz).applyMatrix4(pool.matrix) // над сукном: парят и покачиваются — не задевают его
      const holder = new THREE.Group()
      holder.matrixAutoUpdate = false
      holder.matrix
        .makeTranslation(target.x, target.y, target.z)
        .multiply(new THREE.Matrix4().makeScale(1.7, 1.7, 1.7))
        .multiply(new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z))
      right.add(holder)
      holder.add(o) // своя позиция предмета — прежняя, в системе бара
      // парит и медленно поворачивается, но без наклона: крутятся вокруг своей точки (у пачки и пепельницы она не в
      // середине) — с наклоном край нырял в сукно
      ctx.unspin(o)
      ctx.spin(o, { idle: 0.3, sway: 0.2, tilt: 0, float: 0.006 })
    })
    // шары крупнее (их 4 см в общем виде не видно) и на виду: цветные треугольником за предметами, биток перед ними —
    // нажми на стол, и он ударит
    const balls: THREE.Object3D[] = []
    pool.children.forEach((o) => {
      const p = ((o as THREE.Mesh).geometry as THREE.SphereGeometry | undefined)?.parameters
      if ((o as THREE.Mesh).isMesh && p && 'radius' in p && Math.abs(p.radius - 0.022) < 1e-6) balls.push(o)
    })
    const K = 1.7
    const R = 0.022 * K
    // расставила хозяйка (scripts/mover.js): цветные — кучкой за предметами, биток — слева (в координатах стола)
    const RACK: [number, number][] = [[-0.635, -1.08], [-0.564, -1.031], [-0.537, -1.105], [-0.443, -1.062], [-0.488, -0.959]]
    balls.forEach((m, i) => {
      m.scale.setScalar(K)
      const [x, z] = i < balls.length - 1 ? RACK[i % RACK.length] : [-0.863, -1.089] // последний — биток
      m.position.set(x, 0.55 + R, z)
    })
    let cueStick: THREE.Object3D | null = null
    right.traverse((o) => {
      const p = ((o as THREE.Mesh).geometry as THREE.CylinderGeometry | undefined)?.parameters
      if ((o as THREE.Mesh).isMesh && p && 'radiusTop' in p && p.height === 1.6) cueStick = o
    })
    if (cueStick) {
      const c = cueStick as THREE.Object3D
      pool.add(c)
      c.position.set(0.5, 0.55 + 0.013, -0.25) // вдоль ближнего борта, правее предметов
      c.rotation.set(0, 0.06, Math.PI / 2)
    }
    // угол стола — в правой нижней части кадра, сам стол уходит за правый край
    right.updateMatrixWorld(true)
    const corner = pool.localToWorld(new THREE.Vector3(-1, 0, 0))
    right.position.x += BAR_CORNER.x - corner.x
    right.position.z += BAR_CORNER.z - corner.z
    right.updateMatrixWorld(true)
    // расстановка хозяйки в превью (scripts/mover.js), в мировых координатах: стол с шарами и кием — чуть правее и
    // дальше, сама модель стола ещё сдвинута относительно шаров; мелочь — каждая на своё место
    const toLocal = (o: THREE.Object3D, dx: number, dz: number) => {
      const inv = new THREE.Matrix4().copy(o.parent!.matrixWorld).invert().setPosition(0, 0, 0)
      return new THREE.Vector3(dx, 0, dz).applyMatrix4(inv)
    }
    pool.position.add(toLocal(pool, 0.092, 0.013))
    pool.updateMatrix()
    tableShift = { pool, dx: -0.046, dz: -0.152 }
    const ITEM_MOVES: [number, number, number, number][] = [
      // откуда (x, z) → куда (x, z)
      [1.375, 0.163, 1.425, -0.433],
      [1.268, 0.046, 1.537, -0.364],
      [1.046, 0.269, 1.143, 0.106],
      [1.176, 0.381, 1.345, 0.137],
      [1.275, 0.447, 1.177, -0.014],
    ]
    right.updateMatrixWorld(true)
    const at = new THREE.Vector3()
    for (const { o } of sized) {
      o.getWorldPosition(at)
      const mv = ITEM_MOVES.find(([fx, fz]) => Math.hypot(at.x - fx, at.z - fz) < 0.03)
      if (!mv) continue
      const holder = o.parent!
      holder.matrix.premultiply(new THREE.Matrix4().makeTranslation(toLocal(holder, mv[2] - mv[0], mv[3] - mv[1])))
    }
    right.updateMatrixWorld(true)
    // вид стороны плохих привычек — ракурс выставлен хозяйкой в свободной камере: сверху на бильярд, наискось
    SIDES.bad.cam.set(0.862, 1.91, 1.579)
    SIDES.bad.look.set(1.562, 0.328, -0.872)
    SIDES.bad.fov = 31.9 // 42° свободной камеры (на весь экран) = 31,9° по рамке кадра
  }
  // аквариум посередине, на тумбе между сторонами (Fishless Aquarium — Gabriela_Ojeda; неоны — AeroPlankton; CC BY)
  const tankG = new THREE.Group() // всё аквариума — нажатие по нему подлетает к аквариуму
  scene.add(tankG)
  // тумба — в стиле надувной мебели комнаты: неоново-голубой прозрачный глянцевый винил со скруглёнными рёбрами и
  // светящимся кантом по верху и низу
  // тот же винил, что у оранжевого столика (одна коллекция): та же плотность, глянец и двусторонность — задняя стенка
  // изнутри добавляет цвета, иначе тумба выглядела почти пустой
  const neonVinyl = new THREE.MeshPhysicalMaterial({ color: 0x30c8ff, emissive: 0x0b4a7a, transparent: true, opacity: 0.62, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: THREE.DoubleSide })
  const stand = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.72, 0.44, 4, 0.07), neonVinyl)
  stand.position.set(TANK.x, 0.36, TANK.z)
  tankG.add(stand)
  // дно внутри тумбы: сквозь винил был виден пол с тенью аквариума — чёрные ступеньки; дно ровное, теней не ловит
  const standFloor = plane(0.94, 0.38, new THREE.MeshBasicMaterial({ color: 0x123c66 }))
  standFloor.rotation.x = -Math.PI / 2
  standFloor.position.set(TANK.x, 0.004, TANK.z)
  standFloor.userData.noShadow = true
  tankG.add(standFloor)
  const standEdge = new THREE.MeshBasicMaterial({ color: 0x60e8ff })
  for (const y of [0.02, 0.7]) tankG.add(block(0.9, 0.012, 0.012, standEdge, TANK.x, y, TANK.z + 0.222))
  let tankMixer: THREE.AnimationMixer | null = null
  let stripMat: THREE.MeshBasicMaterial | null = null
  const tankLights: THREE.PointLight[] = []
  let waterMat: THREE.MeshStandardMaterial | null = null
  let tankT = 0
  const TURQ = new THREE.Color(0x20e8c8)
  const AZURE = new THREE.Color(0x2a8cff)
  let fishMixer: THREE.AnimationMixer | null = null
  const fish: { o: THREE.Object3D; a: number; r: number; y: number; v: number }[] = []
  void (async () => {
    const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js')
    const loader = await gltfLoader()
    // аквариум и рыбки — разом, а не по очереди
    const tetraP = loader.loadAsync(`${import.meta.env.BASE_URL}models/habits/neon_tetra.glb`)
    const tank = await loader.loadAsync(`${import.meta.env.BASE_URL}models/habits/aquarium.glb`)
    const t = tank.scene
    const b = new THREE.Box3().setFromObject(t)
    const k = 0.95 / b.getSize(new THREE.Vector3()).x
    t.scale.setScalar(k)
    const c = b.getCenter(new THREE.Vector3())
    t.position.set(TANK.x - c.x * k, 0.72 - b.min.y * k, TANK.z - c.z * k)
    // стекло и вода — после рыбок, матовые (лампа бликовала круглым пятном посередине); вода прозрачнее и сама
    // светится цветом подсветки — ровно, без пятна
    t.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const src = m.material as THREE.MeshStandardMaterial
      if (src.name === 'lambert4') m.material = neonVinyl // нижняя рамка аквариума — как тумба и крышка
      if (!src.transparent) return
      m.renderOrder = 2
      const water = src.opacity > 0.3
      m.material = new THREE.MeshStandardMaterial({ color: src.color, transparent: true, opacity: water ? 0.16 : 0.1, roughness: 1, metalness: 0, depthWrite: false, emissive: water ? 0x20e8c8 : 0x000000, emissiveIntensity: water ? 0.35 : 0 })
      if (water) waterMat = m.material as THREE.MeshStandardMaterial
    })
    tankG.add(t)
    // подсветка, как у классических стоячих аквариумов: крышка (неоново-голубой винил, как тумба), по её краям — светящиеся полосы; цвет
    // плавно переливается бирюзовый ↔ лазурный, вода и рыбки светятся им же; отсвет на стене и полу
    const top = 0.72 + (b.max.y - b.min.y) * k
    const depth = (b.max.z - b.min.z) * k
    const lid = new THREE.Mesh(new RoundedBoxGeometry(0.99, 0.045, depth + 0.03, 3, 0.015), neonVinyl)
    lid.position.set(TANK.x, top + 0.0125, TANK.z)
    lid.renderOrder = 3
    tankG.add(lid)
    const strip = new THREE.MeshBasicMaterial({ color: 0x30e0d0, toneMapped: false })
    stripMat = strip
    for (const dz of [-depth / 2, depth / 2]) tankG.add(block(0.95, 0.012, 0.018, strip, TANK.x, top - 0.016, TANK.z + dz)) // вдоль передней и задней кромки
    for (const dx of [-0.47, 0.47]) tankG.add(block(0.018, 0.012, depth, strip, TANK.x + dx, top - 0.016, TANK.z)) // по бокам
    // свет — от полосы у передней кромки крышки, вниз в воду; у стены ламп нет: вплотную к ней они рисовали над
    // аквариумом яркий круг
    const edge = new THREE.PointLight(0x30e0d0, 1.0, 0.7, 1.6)
    edge.position.set(TANK.x, top - 0.03, TANK.z + depth / 2 - 0.03)
    scene.add(edge)
    tankLights.push(edge)
    if (tank.animations.length) {
      tankMixer = new THREE.AnimationMixer(t)
      tankMixer.clipAction(tank.animations[0]).play()
    }
    // стайка неонов: плывут по кругу внутри, каждый на своей высоте и скорости
    const tetra = await tetraP
    const fb = new THREE.Box3().setFromObject(tetra.scene)
    const fk = 0.13 / fb.getSize(new THREE.Vector3()).z // крупнее настоящих — чтобы было видно из общего вида
    const school = new THREE.Group()
    school.position.set(TANK.x, 0.72 + (b.max.y - b.min.y) * k * 0.45, TANK.z)
    tankG.add(school)
    fishMixer = new THREE.AnimationMixer(school)
    for (let i = 0; i < 10; i++) {
      const one = clone(tetra.scene)
      one.scale.setScalar(fk)
      one.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const src = m.material as THREE.MeshStandardMaterial
        // непрозрачные — вода рисуется поверх; светятся своими красками (синяя и красная полоса), как настоящие неоны
        m.material = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.5, emissive: 0xffffff, emissiveMap: src.map, emissiveIntensity: 0.9 })
        m.frustumCulled = false
      })
      const holder = new THREE.Group()
      holder.add(one)
      school.add(holder)
      const act = fishMixer.clipAction(tetra.animations[0], one)
      act.time = rnd() * tetra.animations[0].duration
      act.play()
      fish.push({ o: holder, a: rnd() * Math.PI * 2, r: 0.18 + rnd() * 0.17, y: (rnd() - 0.5) * 0.2, v: (0.5 + rnd() * 0.5) * (i % 3 ? 1 : -1) })
    }
  })()
  const tankTick = (dt: number) => {
    tankT += dt
    const c = TURQ.clone().lerp(AZURE, 0.5 + 0.5 * Math.sin(tankT * 0.6)) // переливка бирюзовый ↔ лазурный
    stripMat?.color.copy(c)
    for (const l of tankLights) l.color.copy(c)
    waterMat?.emissive.copy(c)
    tankMixer?.update(dt)
    fishMixer?.update(dt)
    for (const f of fish) {
      f.a += f.v * dt
      f.o.position.set(Math.cos(f.a) * f.r, f.y + Math.sin(f.a * 2) * 0.02, Math.sin(f.a) * f.r * 0.35)
      f.o.rotation.y = -f.a + (f.v > 0 ? Math.PI : 0) // носом по ходу
    }
  }
  // постеры развешаны небрежно, как у подростка, и закрывают почти всю стену выше мебели: каждый в одном экземпляре,
  // разного размера, под разными углами и на разной высоте; окно, жалюзи у стола и мебель обходим. Только группы и игры
  // PlayStation: плакаты Nirvana и RHCP, обложки альбомов и игр (те же, что у дисков на столе)
  const ART: [string, number][] = [
    // файл, ширина / высота: только группы и игры PlayStation
    ['poster_nirvana.png', 0.62], ['poster_rhcp.png', 0.6],
    ...['nevermind', 'dookie', 'enema', 'smash', 'aknf', 'wolves', 'colour', 'ten', 'californication', 'hybrid', 'isthisit', 'weezer', 'thps2', 'thug', 'vicecity', 'ssx'].map(
      (n): [string, number] => [`desk/cds/${n}.jpg`, 1],
    ),
    // ещё обложки из статей Википедии (textures/posters, 256 px): альбомы и игры PlayStation
    ...['americanidiot', 'meteora', 'toxicity', 'americana', 'infected', 'significant', 'toypaj', 'crash', 'ff7'].map((n): [string, number] => [`posters/${n}.jpg`, 1]),
    ['posters/tekken3.jpg', 0.67],
  ]
  const tex = new Map<string, THREE.Texture>()
  const art = (file: string) => {
    if (!tex.has(file)) {
      const t = ctx.loader.load(`${import.meta.env.BASE_URL}textures/${file}`)
      t.colorSpace = THREE.SRGBColorSpace
      tex.set(file, t)
    }
    return tex.get(file)!
  }
  // каждый плакат — один раз: колода перемешана, раздаём по стенам; сначала крупные, потом в оставшиеся промежутки —
  // маленькие плакаты игр PlayStation той поры (textures/posters, обложки из статей Википедии)
  const shuffle = (list: [string, number][]) => list.map((x) => [x, rnd()] as const).sort((p, q) => p[1] - q[1]).map(([x]) => x)
  const deck = shuffle(ART)
  const SMALL = shuffle(
    ['spyro', 'mgs', 'silenthill', 'gt', 'thps', 'ctr', 'tm2', 'parappa', 'abe', 'driver', 'moh', 'sotn'].map((n): [string, number] => [`posters/${n}.jpg`, 1]).concat([
      ['posters/re2.jpg', 0.67],
      ['posters/tombraider.jpg', 0.79],
    ]),
  )
  const onBack: Put = (u, y, w, h, rot, file) => {
    const p = plane(w, h, mat({ map: art(file) }))
    p.position.set(u, y, WALL_Z + 0.012 + rnd() * 0.004)
    p.rotation.z = rot
    scene.add(p)
  }
  type Rect = [number, number, number, number] // [от, до] вдоль стены × [низ, верх]
  type Put = (u: number, y: number, w: number, h: number, rot: number, file: string) => void
  // размер — как у плакатов основной комнаты: там плакат (RHCP, Nirvana) по высоте ~28 % стены; квадратные обложки —
  // той же площади (~22 % стены по стороне)
  const bigSize = (ar: number) => (ar < 0.9 ? 0.28 : 0.22) * H * (0.95 + rnd() * 0.1)
  const smallSize = () => 0.2 + rnd() * 0.12
  const hang = (along: [number, number], taken: Rect[], count: number, put: Put, from = deck, size: (ar: number) => number = bigSize) => {
    for (let n = 0, tries = 0; n < count && tries < 1500 && from.length; tries++) {
      const [file, ar] = from[from.length - 1]
      const h = size(ar)
      const w = Math.min(h * ar, 0.95)
      const hh = w / ar
      const u = along[0] + 0.1 + w / 2 + rnd() * (along[1] - along[0] - 0.2 - w)
      const y = 1.0 + hh / 2 + rnd() * (H - 0.1 - 1.0 - hh)
      const r: Rect = [u - w / 2 - 0.04, u + w / 2 + 0.04, y - hh / 2 - 0.04, y + hh / 2 + 0.04] // с небольшим промежутком
      if (taken.some(([u0, u1, y0, y1]) => r[1] > u0 && r[0] < u1 && r[3] > y0 && r[2] < y1)) continue
      taken.push(r)
      from.pop()
      put(u, y, w, hh, (rnd() - 0.5) * 0.16, file) // до ±5° — приклеены как попало
      n++
    }
  }
  // задняя стена: окно за бильярдом, жалюзи у стола
  // некоторые висят на своих местах: Nevermind над жалюзи (рядом с ним — лава-бра), SSX над столом — его повесила
  // хозяйка в превью; остальные раздаются вокруг
  const PINNED: { file: string; u: number; y: number; s: number; rot: number }[] = [
    { file: 'desk/cds/nevermind.jpg', u: -0.12, y: 2.52, s: 0.22 * H, rot: -0.04 },
    { file: 'desk/cds/ssx.jpg', u: -1.108, y: 1.49, s: 0.69, rot: 0.016 },
  ]
  const back: Rect[] = [
    [WIN.x0 - 0.12, WIN.x1 + 0.12, WIN.y0 - 0.15, WIN.y1 + 0.12], // окно
    [-0.3, 0.53, 0.75, 2.08], // жалюзи
    [SCONCE.x - 0.12, SCONCE.x + 0.12, SCONCE.y - 0.05, SCONCE.y + 0.5], // лава-бра
  ]
  for (const pin of PINNED) {
    deck.splice(deck.findIndex(([f]) => f === pin.file), 1)
    onBack(pin.u, pin.y, pin.s, pin.s, pin.rot, pin.file)
    back.push([pin.u - pin.s / 2 - 0.04, pin.u + pin.s / 2 + 0.04, pin.y - pin.s / 2 - 0.04, pin.y + pin.s / 2 + 0.04])
  }
  hang([-3.6, 4.6], back, 18, onBack)
  // боковые стены
  const sides = [-3.6, 4.6].map((sideX) => {
    const taken: Rect[] = []
    const put: Put = (u, y, w, h, rot, file) => {
      const p = plane(w, h, mat({ map: art(file) }))
      p.rotation.y = sideX < 0 ? Math.PI / 2 : -Math.PI / 2
      p.rotateZ(rot)
      p.position.set(sideX + (sideX < 0 ? 0.012 : -0.012), y, u)
      scene.add(p)
    }
    hang([-2.7, 3.2], taken, 5, put)
    return { taken, put }
  })
  // маленькие — в промежутки между крупными
  hang([-3.6, 4.6], back, 10, onBack, SMALL, smallSize)
  for (const { taken, put } of sides) hang([-2.7, 3.2], taken, 2, put, SMALL, smallSize)
  // под окном — надувной столик в духе конца 90-х: ярко-оранжевый прозрачный «гриб-тюльпан» — широкая пухлая шляпка
  // на тонкой ножке, расходящейся книзу в круглое основание, со сварными швами по краям; на столике старый бумбокс (Boombox — mailis, CC BY) играет музыку: подпрыгивает на басах,
  // динамики пульсируют в ритм, столик пружинит, рядом розовый отсвет вспыхивает на каждый удар
  const BPM = 96
  const nook = new THREE.Group()
  nook.position.set(cx - 0.195, 0, WALL_Z + 0.462) // чуть левее окна — поставила хозяйка в превью
  scene.add(nook)
  const TOP = WIN.y0 - 0.05 // высота столешницы — вровень с подоконником
  const chrome = std({ color: 0xc8c8d8, metalness: 0.9, roughness: 0.25 })
  const vinyl = (color: number) => new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.5, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: THREE.DoubleSide })
  const puff = new THREE.Group() // надувная часть — пружинит на басах
  nook.add(puff)
  const orange = vinyl(0xff6a00)
  orange.opacity = 0.62
  orange.emissive = new THREE.Color(0x5a1800) // в ночной комнате оранжевый должен гореть, а не темнеть
  // профиль вращения [радиус, высота] столика в 0,52 м: основание → тонкая ножка → тюльпан расходится в шляпку →
  // плоский верх; до подоконника его дотягивает ножка (основание и шляпка своей толщины), всё чуть шире
  const lift = (y: number) => (y <= 0.1 ? y : y <= 0.34 ? 0.1 + ((y - 0.1) * (TOP - 0.28)) / 0.24 : y + TOP - 0.52)
  const WIDE = 1.15
  const tulip = [
    [0, 0], [0.2, 0], [0.225, 0.02], [0.2, 0.05], [0.1, 0.1], [0.065, 0.18], [0.07, 0.26], [0.13, 0.34],
    [0.25, 0.4], [0.33, 0.45], [0.35, 0.48], [0.335, 0.505], [0.29, 0.52], [0, 0.52],
  ].map(([r, y]) => new THREE.Vector2(r * WIDE, lift(y)))
  puff.add(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(tulip).getPoints(60), 56), orange))
  const seam = vinyl(0xffb060) // сварные швы надувного винила — светлее и плотнее
  seam.opacity = 0.8
  for (const [R, y] of [[0.348, 0.478], [0.205, 0.03]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * WIDE, 0.007, 8, 56), seam)
    ring.rotation.x = Math.PI / 2
    ring.position.y = lift(y)
    puff.add(ring)
  }
  const top = new THREE.Group()
  top.position.y = TOP
  nook.add(top)
  const nookLight = new THREE.PointLight(0xff40d0, 0.8, 1.6, 1.6)
  nookLight.position.set(0, TOP - 0.1, 0.15)
  nook.add(nookLight)
  let box: THREE.Object3D | null = null
  const cones: THREE.Object3D[] = []
  void glb('habits/boombox.glb', 0.26).then((m) => {
    const b = new THREE.Group()
    b.add(m)
    b.rotation.y = -0.18 // чуть к нам
    b.position.y = 0.013
    top.add(b)
    box = b
    // динамики: тёмные конусы с хромовым ободом поверх решёток слева и справа — пульсируют в ритм
    const bb = new THREE.Box3().setFromObject(m)
    const size = bb.getSize(new THREE.Vector3())
    const R = size.x * 0.115
    for (const side of [-1, 1]) {
      const cone = new THREE.Group()
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 32), std({ color: 0x18181c, roughness: 0.8 }))
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, R * 0.09, 8, 40), chrome)
      const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0x2a2a30, roughness: 0.4 }))
      cap.rotation.x = Math.PI / 2
      cone.add(disc, ring, cap)
      cone.position.set(side * size.x * 0.31, bb.min.y + size.y * 0.33, bb.max.z + 0.002)
      m.parent!.add(cone)
      cones.push(cone)
    }
  })
  const musicTick = (t: number) => {
    const beat = (t * BPM) / 60
    const ph = beat % 1
    const kick = Math.exp(-ph * 7) // удар баса и затухание
    const half = Math.exp(-((beat * 2) % 1) * 9) * 0.4 // восьмые — помельче
    if (box) {
      box.position.y = 0.013 + kick * 0.012 // подпрыгивает на басах
      box.scale.set(1 + kick * 0.02, 1 - kick * 0.03, 1 + kick * 0.02)
    }
    cones.forEach((c) => c.scale.setScalar(1 + Math.max(kick, half) * 0.14))
    puff.scale.set(1 + kick * 0.015, 1 - kick * 0.025, 1 + kick * 0.015) // надувной столик пружинит
    top.position.y = TOP * (1 - kick * 0.025)
    nookLight.color.setHSL((t * 0.05) % 1, 1, 0.55)
    nookLight.intensity = 0.6 + kick * 0.9
  }
  // коктейльное кресло в духе Bratz: розовое прозрачное виниловое основание-тюльпан, низкая спинка полукругом и
  // розовая пушистая подушка с комками меха по краю
  const chair = new THREE.Group()
  chair.position.set(-0.814, 0, -1.853) // слегка задвинуто под стол полезных привычек (край стола z −1.97, спинка ниже столешницы)
  chair.rotation.y = Math.PI - 0.35 // сиденьем к столу, чуть развёрнуто — будто только что встали
  scene.add(chair)
  const pink = vinyl(0xff50c0)
  pink.opacity = 0.6
  const SEAT = 0.42 // высота сиденья
  const pedestal = [
    [0, 0], [0.26, 0], [0.275, 0.02], [0.24, 0.045], [0.09, 0.1], [0.065, 0.22], [0.11, 0.31], [0.27, 0.37], [0.34, SEAT - 0.02], [0.33, SEAT], [0, SEAT],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  chair.add(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pedestal).getPoints(50), 48), pink))
  const chairBack = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.31, 0.3, 40, 1, true, Math.PI * 0.55, Math.PI * 0.9), pink) // спинка — сзади, полукругом
  chairBack.position.y = SEAT + 0.15
  chair.add(chairBack)
  const backRim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 10, 40, Math.PI * 0.9), pink) // пухлый кант по верху спинки
  backRim.rotation.x = Math.PI / 2 // дуга ложится в плоскость пола
  const rimTurn = new THREE.Group() // поворот дуги ровно на спинку
  rimTurn.rotation.y = Math.PI * 0.95
  rimTurn.position.y = SEAT + 0.3
  rimTurn.add(backRim)
  chair.add(rimTurn)
  const furTex = canvasTex(64, 64, (g) => {
    g.fillStyle = '#ff8ad8'
    g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 500; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,220,245,0.6)' : 'rgba(200,60,160,0.45)'
      g.fillRect(rnd() * 64, rnd() * 64, 1, 2 + rnd() * 3) // ворс
    }
  }, [3, 3])
  const fur = std({ map: furTex, roughness: 1 })
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.31, 32, 20), fur)
  cushion.scale.set(1, 0.3, 1)
  cushion.position.y = SEAT + 0.05
  chair.add(cushion)
  for (let i = 0; i < 9; i++) {
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.06 + rnd() * 0.03, 12, 8), fur) // пушистые комки по краю
    const a = (i / 9) * Math.PI * 2
    tuft.position.set(Math.cos(a) * 0.27, SEAT + 0.06 + rnd() * 0.02, Math.sin(a) * 0.27)
    chair.add(tuft)
  }
  // лава-бра на стене рядом с обложкой Nevermind (Nirvana): хромовая пластина, кронштейн, чашка — в ней наша живая лава-лампа
  const sconce = new THREE.Group()
  sconce.position.set(SCONCE.x, SCONCE.y, WALL_Z)
  scene.add(sconce)
  sconce.add(block(0.08, 0.16, 0.012, chrome, 0, 0.08, 0.006)) // пластина на стене
  const armCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.08, 0.012), new THREE.Vector3(0, -0.02, 0.1), new THREE.Vector3(0, 0.02, 0.15))
  sconce.add(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 16, 0.012, 8, false), chrome))
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.035, 0.05, 24), chrome)
  cup.position.set(0, 0.03, 0.15)
  sconce.add(cup)
  const wallLava = lavaLamp(0.4, LAVA_GREEN)
  wallLava.group.position.set(0, 0.04, 0.15)
  sconce.add(wallLava.group)
  // лава-лампы 90-х: корпус — из модели (Groovy Lava Lamp — thelaughingdingo, Lava Lamp — mizuhi; CC BY), её
  // неподвижный воск убран, внутри колбы — наша жидкость с живым воском, подогнанная по колбе
  const LAVA_ORANGE: LavaColors = { metal: 0x2a2a30, liquid: [0xffb020, 0xd06010, 0xfff0a0], wax: [0xff3020, 0xa01008, 0xffa070], light: 0xffa040 }
  const LAVA_VIOLET: LavaColors = { metal: 0x18141c, liquid: [0x7a20f0, 0x3a0aa0, 0xc080ff], wax: [0xff60e0, 0xa01890, 0xffb0f0], light: 0xd060ff }
  const lavas: { update: (t: number) => void }[] = [wallLava]
  // glass — сетка стекла (для Groovy) или null: у цельной модели колба — y0…y1 доли высоты, внутренности вырезаем
  // корпус лампы: как glb из kit, но материал сохраняет имя (по нему ищем стекло и воск) и прозрачность модели
  const shellGlb = async (path: string, h: number) => {
    const g = (await (await gltfLoader()).loadAsync(`${import.meta.env.BASE_URL}models/${path}`)).scene
    const b = new THREE.Box3().setFromObject(g)
    const size = b.getSize(new THREE.Vector3())
    g.scale.setScalar(h / size.y)
    const c = b.getCenter(new THREE.Vector3()).multiplyScalar(h / size.y)
    g.position.set(-c.x, -b.min.y * (h / size.y), -c.z)
    g.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const src = m.material as THREE.MeshStandardMaterial
      if (src.map) src.map.colorSpace = THREE.SRGBColorSpace
      m.material = new THREE.MeshLambertMaterial({ name: src.name, map: src.map, side: THREE.DoubleSide, transparent: src.transparent, opacity: src.opacity })
    })
    const holder = new THREE.Group()
    holder.add(g)
    return holder
  }
  const shellLamp = (file: string, H: number, col: LavaColors, pos: THREE.Vector3, parts: { glass?: RegExp; wax?: RegExp; band?: [number, number] }) =>
    shellGlb(file, H).then((m) => {
      const holder = new THREE.Group()
      holder.position.copy(pos)
      holder.add(m)
      scene.add(holder)
      holder.updateMatrixWorld(true)
      let y0: number, y1: number, R: number, axis: THREE.Vector3
      if (parts.glass) {
        let glassMesh: THREE.Mesh | null = null
        m.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          const name = (mesh.material as THREE.Material).name
          if (parts.wax?.test(name)) mesh.visible = false // неподвижные капли модели
          if (parts.glass!.test(name)) {
            glassMesh = mesh
            const gm = (mesh.material as THREE.MeshStandardMaterial).clone() // стекло модели почти непрозрачное — воска не видно
            gm.transparent = true
            gm.opacity = 0.16
            gm.depthWrite = false
            gm.roughness = 0.05
            mesh.material = gm
            mesh.renderOrder = 3
          }
        })
        const gb = new THREE.Box3().setFromObject(glassMesh!, true)
        y0 = gb.min.y
        y1 = gb.max.y
        R = Math.min(gb.max.x - gb.min.x, gb.max.z - gb.min.z) / 2
        axis = gb.getCenter(new THREE.Vector3())
      } else {
        // цельная модель: воск внутри колбы — треугольники глубже стекла; стекло — самый внешний слой на этой высоте
        const [b0, b1] = parts.band!
        const whole = new THREE.Box3().setFromObject(m, true)
        y0 = whole.min.y + (whole.max.y - whole.min.y) * b0
        y1 = whole.min.y + (whole.max.y - whole.min.y) * b1
        axis = whole.getCenter(new THREE.Vector3())
        R = 0
        m.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
          const pa = geo.attributes.position
          const w = new THREE.Vector3()
          const bins = new Map<number, number>()
          const at = (i: number) => {
            w.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld)
            return { y: w.y, r: Math.hypot(w.x - axis.x, w.z - axis.z) }
          }
          for (let i = 0; i < pa.count; i++) {
            const { y, r } = at(i)
            const bin = Math.floor((y - y0) / ((y1 - y0) / 12))
            bins.set(bin, Math.max(bins.get(bin) ?? 0, r))
          }
          for (let b = 0; b < 12; b++) R = Math.max(R, bins.get(b) ?? 0)
          const keep: number[] = []
          for (let i = 0; i < pa.count; i += 3) {
            const vs = [at(i), at(i + 1), at(i + 2)]
            const inside = vs.every(({ y, r }) => y > y0 && y < y1 && r < (bins.get(Math.floor((y - y0) / ((y1 - y0) / 12))) ?? 0) * 0.82)
            if (!inside) keep.push(i, i + 1, i + 2)
          }
          const out = new THREE.BufferGeometry()
          for (const name of Object.keys(geo.attributes)) {
            const a = geo.attributes[name]
            const arr = new (a.array.constructor as Float32ArrayConstructor)(keep.length * a.itemSize)
            keep.forEach((src, j) => {
              for (let c = 0; c < a.itemSize; c++) arr[j * a.itemSize + c] = a.array[src * a.itemSize + c]
            })
            out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize))
          }
          mesh.geometry = out
        })
      }
      // наша лампа: только жидкость и воск (подставка, стекло, крышка и кольцо — от модели); колба 0,246…0,68, радиус 0,096
      const lava = lavaLamp(0.78, col)
      ;[0, 2, 3, 4].forEach((i) => (lava.group.children[i].visible = false))
      const sy = (y1 - y0) / 0.434
      const sr = (R * 0.9) / 0.096
      const inner = holder.worldToLocal(new THREE.Vector3(axis.x, y0 - 0.246 * sy, axis.z))
      lava.group.position.copy(inner)
      lava.group.scale.set(sr, sy, sr)
      holder.add(lava.group)
      lavas.push(lava)
      return holder
    })
  // оранжевая — на полу между столом и аквариумом, фиолетовая, выше — на полу между аквариумом и столиком с бумбоксом
  void shellLamp('habits/lava_groovy.glb', 0.85, LAVA_ORANGE, new THREE.Vector3(-0.05, 0, WALL_Z + 0.2), { glass: /glass/, wax: /^lava$/ })
  void shellLamp('habits/lava_hourglass.glb', 1.0, LAVA_VIOLET, new THREE.Vector3(1.32, 0, WALL_Z + 0.36), { band: [0.36, 0.66] })
  // воск каждой лампы — «марширующие кубы», пересчёт на процессоре: все лампы каждый кадр тормозили комнату до
  // ~8 кадров/с. Воск движется медленно — за кадр пересчитываем по две лампы по очереди (вместе с лампой на столе)
  let lavaTurn = 0
  const decorTick = (t: number) => {
    const all = [...lavas.map((l) => l.update), ...(a?.tick ? [a.tick] : [])]
    for (let i = 0; i < Math.min(2, all.length); i++) all[lavaTurn++ % all.length](t)
  }
  // пасхалка: раз в 10 с (после того как убежал) из-под бильярда выбегает хаски (animated low poly dog game ready — creosine, CC BY),
  // посреди комнаты останавливается мордой к нам, виляет хвостом, с интересом склоняет голову набок то в одну, то в другую сторону — и убегает влево
  const dog = new THREE.Group()
  dog.visible = false
  scene.add(dog)
  let dogMixer: THREE.AnimationMixer | null = null
  let dogWalk: THREE.AnimationAction | null = null
  let dogStand: THREE.AnimationAction | null = null
  let tail: THREE.Object3D[] = []
  let headBone: THREE.Object3D | null = null
  let chest: THREE.Object3D | null = null
  let dogT = 12.8 // первый раз — через 6 с после входа
  const DOG_A = new THREE.Vector3(3.3, 0, -1.25)
  // путь — поглубже в комнате: ближе к камере хаски пробегал под узким листом календаря слева внизу
  const DOG_B = new THREE.Vector3(0.2, 0, -1.25) // посреди комнаты, перед аквариумом
  const DOG_C = new THREE.Vector3(-3.4, 0, -1.3)
  const RUN = 3.2 // с на перебежку: спокойная трусца ~1 м/с
  const WAG = 2.6 // с стоит: виляет хвостом и осматривается
  void (async () => {
    const g = await (await gltfLoader()).loadAsync(`${import.meta.env.BASE_URL}models/habits/husky.glb`)
    const m = g.scene
    const b = new THREE.Box3().setFromObject(m)
    const k = 0.55 / b.getSize(new THREE.Vector3()).y
    m.scale.setScalar(k)
    const c = b.getCenter(new THREE.Vector3())
    m.position.set(-c.x * k, -b.min.y * k, -c.z * k)
    m.traverse((o) => {
      ;(o as THREE.Mesh).raycast = () => {} // пёс — не цель нажатия
      o.frustumCulled = false
      if (/Tail/.test(o.name) && (o as THREE.Bone).isBone) tail.push(o)
      if (/Head_07/.test(o.name)) headBone = o
      if (/Spine1_04/.test(o.name)) chest = o
    })
    tail = tail.filter((o) => !/Nub/.test(o.name))
    // морда — вдоль +x группы: модель длинной стороной по z, голова — со стороны кости головы
    m.updateMatrixWorld(true)
    let head = 0
    m.traverse((o) => /Head/.test(o.name) && (head = o.getWorldPosition(new THREE.Vector3()).z))
    const turn = new THREE.Group()
    turn.rotation.y = head > 0 ? Math.PI / 2 : -Math.PI / 2
    turn.add(m)
    dog.add(turn)
    // анимация модели — нарезка подряд: 0–1,33 с — цикл шага, 1,8–15,5 с — стоит, дальше прыжок. Вырезаем шаг
    // (зациклен, пока бежит) и стойку (пока виляет хвостом); раньше играла вся подряд — ноги стояли, пёс скользил
    if (g.animations.length) {
      dogMixer = new THREE.AnimationMixer(m)
      const clip = g.animations[0]
      dogWalk = dogMixer.clipAction(THREE.AnimationUtils.subclip(clip, 'walk', 0, 40, 30))
      // стойка — первый кадр после шага (1,8 с): стоит ровно, голова прямо; дальше в нарезке он садится и оглядывается
      dogStand = dogMixer.clipAction(THREE.AnimationUtils.subclip(clip, 'stand', 54, 55, 30))
      dogWalk.timeScale = 1.35 // рысцой, в такт скорости ~1 м/с
      dogWalk.play()
      dogStand.play()
    }
  })()
  const spinQ = new THREE.Quaternion()
  const pose = new Map<THREE.Object3D, THREE.Quaternion>() // поза костей в начале остановки
  const Y_AXIS = new THREE.Vector3(0, 1, 0)
  const Z_AXIS = new THREE.Vector3(0, 0, 1)
  const face = (dx: number, dz: number) => (dog.rotation.y = Math.atan2(-dz, dx)) // морда (+x группы) — по направлению
  const dogTick = (dt: number) => {
    if (!dogMixer) return
    dogT += dt
    const t = dogT % (RUN * 2 + WAG + 10) // убежал — через 10 с снова
    dog.visible = t < RUN * 2 + WAG
    if (!dog.visible) return
    const standing = t >= RUN && t < RUN + WAG
    // плавно — с шага на стойку и обратно; стоя — шаг гаснет до нуля и не идёт (иначе остаток шага дрожал)
    const wTo = standing ? 0 : 1
    const wNow = dogWalk!.getEffectiveWeight()
    let w = wNow + (wTo - wNow) * Math.min(1, dt * 7)
    if (Math.abs(w - wTo) < 0.03) w = wTo
    dogWalk!.setEffectiveWeight(w)
    dogWalk!.paused = w === 0
    dogStand!.setEffectiveWeight(1 - w)
    dogMixer.update(dt)
    if (!standing && pose.size) {
      pose.forEach((q, o) => o.quaternion.copy(q)) // ушёл с остановки — кости в исходную позу
      pose.clear()
    }
    if (t < RUN) {
      // выбегает из-под бильярда; к концу перебежки замедляется
      const k = t / RUN
      dog.position.lerpVectors(DOG_A, DOG_B, k < 0.8 ? k * 1.05 : 0.84 + (1 - Math.pow(1 - (k - 0.8) / 0.2, 2)) * 0.16)
      face(DOG_B.x - DOG_A.x, DOG_B.z - DOG_A.z)
    } else if (standing) {
      // стоит мордой к нам, виляет хвостом и с интересом склоняет голову — потом убегает
      dog.position.copy(DOG_B)
      face(1.3 - DOG_B.x, 2.45 - DOG_B.z)
      const s = t - RUN
      // повороты — вокруг собственных осей костей (к позе анимации домножаем кватернион; прибавка к углам Эйлера
      // крутила не туда): хвост — вокруг своей «вертикальной» y, грудь — вокруг поперечной z, голова — вокруг оси морды y
      // в кадре стойки у хвоста, груди и головы своих ключей нет — анимация их не сбрасывает: поворот — от позы,
      // запомненной в начале остановки, иначе копился бы и голова переворачивалась
      const turnFrom = (o: THREE.Object3D, axis: THREE.Vector3, a: number) => {
        if (!pose.has(o)) pose.set(o, o.quaternion.clone())
        o.quaternion.copy(pose.get(o)!).multiply(spinQ.setFromAxisAngle(axis, a))
      }
      const wag = Math.sin(s * 18) * 0.7
      tail.forEach((o, i) => turnFrom(o, Y_AXIS, wag * (1 + i * 0.4)))
      if (chest) turnFrom(chest, Z_AXIS, Math.sin(s * 9) * 0.015) // дышит
      // склоняет голову набок, как заинтересованная собака: ухом к плечу в одну сторону, замер — в другую, замер —
      // и снова прямо (поворот головы вокруг оси морды)
      const ease = (x: number) => x * x * (3 - 2 * x)
      const seg = (a: number, b: number) => ease(THREE.MathUtils.clamp((s - a) / (b - a), 0, 1))
      const tilt = 0.42 * (seg(0.25, 0.6) - 2 * seg(1.15, 1.55) + seg(2.05, 2.4))
      if (headBone && s > 0.22) turnFrom(headBone, Y_AXIS, tilt) // поза головы — когда шаг уже погас
    } else {
      const k = (t - RUN - WAG) / RUN
      dog.position.lerpVectors(DOG_B, DOG_C, k * k * (3 - 2 * k) * 0.3 + k * 0.7) // трогается не рывком
      face(DOG_C.x - DOG_B.x, DOG_C.z - DOG_B.z)
    }
  }
  const inside = (o: THREE.Object3D | null, g: THREE.Object3D) => {
    for (; o; o = o.parent) if (o === g) return true
    return false
  }
  // тёплая лампа над бильярдом (своя лампа модели убрана — висела посреди кадра): пятно света на сукне, мягкие тени
  const poolLamp = new THREE.SpotLight(0xffc080, 9, 4.5, 0.75, 0.6, 1.4)
  poolLamp.position.set(2.15, H - 0.2, 0.4)
  poolLamp.target.position.set(2.15, 0.8, 0.4)
  poolLamp.castShadow = true
  poolLamp.shadow.mapSize.set(1024, 1024)
  poolLamp.shadow.radius = 6
  poolLamp.shadow.blurSamples = 12
  poolLamp.shadow.bias = -0.0005
  scene.add(poolLamp, poolLamp.target)
  // улица в окне: холодный свет фонарей падает в комнату — рама окна ложится тенью на пол и бильярд
  const streetLight = new THREE.SpotLight(0x8aa0ff, 6, 8, 0.6, 0.7, 1.2)
  streetLight.position.set((WIN.x0 + WIN.x1) / 2, WIN.y1 + 0.3, WALL_Z - 0.8)
  streetLight.target.position.set(1.4, 0, 0.8)
  streetLight.castShadow = true
  streetLight.shadow.mapSize.set(512, 512)
  streetLight.shadow.radius = 8
  streetLight.shadow.blurSamples = 12
  streetLight.shadow.bias = -0.001
  scene.add(streetLight, streetLight.target)
  // тени и дымка: модели догружаются — несколько раз за первые секунды раздаём тени всем объёмным вещам; плоское
  // (стены, пол, плакаты) и прозрачное тени не отбрасывает; улица за окном — без дымки, иначе она тонет в темноте
  const wp = new THREE.Vector3()
  const shade = () =>
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshLambertMaterial[]
      m.getWorldPosition(wp)
      if (wp.z < WALL_Z - 0.05) {
        m.castShadow = false
        for (const mt of mats)
          if (mt.fog) {
            mt.fog = false
            mt.needsUpdate = true
          }
        return
      }
      // прозрачное тени не принимает и не отбрасывает: двусторонний винил ловил тень сам от себя — чёрные ступеньки
      // внутри тумбы аквариума
      const clear = mats.some((mt) => mt.transparent)
      m.receiveShadow = !clear && !m.userData.noShadow
      m.castShadow = m.geometry.type !== 'PlaneGeometry' && !clear
    })
  const SHADE_AT = [1, 4, 9]
  let shadeT = 0
  // параллакс — только в общем виде; при подлёте к стороне плавно гаснет
  let leanW = 0
  let leanT = 0
  const camDir = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  const camRight = new THREE.Vector3()
  const leaned = new THREE.Vector3(NaN, 0, 0)
  scene.onBeforeRender = (_r, _s, camera) => {
    if (leanW < 0.001 || camera.position.equals(leaned)) return // за кадр сцена рисуется не один раз — сдвиг один
    camera.getWorldDirection(camDir)
    camLook.copy(camera.position).addScaledVector(camDir, 4)
    camRight.crossVectors(camDir, camera.up).normalize()
    camera.position.addScaledVector(camRight, lean.x * 0.14 * leanW).addScaledVector(camera.up, -lean.y * 0.08 * leanW)
    camera.lookAt(camLook)
    camera.updateMatrixWorld()
    leaned.copy(camera.position)
  }
  const depthTick = (t: number, dt: number) => {
    if (!leanT) leanT = t
    while (SHADE_AT[shadeT] !== undefined && t - leanT > SHADE_AT[shadeT]) {
      shade()
      shadeT++
    }
    const k = 1 - Math.exp(-dt * 3)
    lean.x += (lean.tx - lean.x) * k
    lean.y += (lean.ty - lean.y) * k
    leanW += ((side ? 0 : 1) - leanW) * k
  }
  // «Назад» листа привычек у стороны — к общему виду (комната слушает, пока она открыта: обработчик один на модуль)
  backToRoom = () => window.dispatchEvent(new Event('room-unfocus'))
  // предмет крупным планом: «Назад» сначала закрывает его, и только потом — к общему виду
  let near = false
  const onNear = (e: Event) => (near = !!(e as CustomEvent).detail)
  // «Вредные / Полезные привычки» в меню предмета — перелёт к той стороне (после того, как меню закроется)
  const onGoSide = (e: Event) => {
    const to = (e as CustomEvent<{ go?: string }>).detail?.go
    if (to === 'habits' || to === 'bad') setTimeout(() => go(to === 'bad' ? 'bad' : 'good'))
  }
  window.addEventListener('room-focus', onNear)
  window.addEventListener('room-action', onGoSide)
  const live: RoomLive = {
    ready: loadsIdle(), // готово, когда загрузчик полсекунды стоит без дела (модели грузятся цепочками)
    tick: (t) => {
      const dt = Math.min(0.1, lastT ? t - lastT : 0)
      b?.tick?.(t)
      streetTick(t)
      tankTick(dt)
      dogTick(dt)
      musicTick(t)
      decorTick(t)
      depthTick(t, dt)
    },
    tap: (hit) => {
      // в общем виде нажатие по стороне — сначала подлёт к ней (иначе бильярд сразу бил битком, а камера стояла);
      // вблизи — действия самих предметов
      // по шару — сразу удар битком, даже из общего вида
      const p = ((hit as THREE.Mesh | null)?.geometry as THREE.SphereGeometry | undefined)?.parameters
      if (p && 'radius' in p && Math.abs(p.radius - 0.022) < 1e-6) return !!b?.tap?.(hit)
      if (!side && hit) {
        hit.getWorldPosition(wp)
        const atWindow = wp.z < WALL_Z + 0.05 && wp.y > WIN.y0 - 0.1 && wp.x > WIN.x0 - 0.1 && wp.x < WIN.x1 + 0.1 // стекло, рама или улица за ним
        const to: Mode | null = inside(hit, left) ? 'good' : inside(hit, right) ? 'bad' : inside(hit, tankG) ? 'tank' : inside(hit, nook) ? 'music' : atWindow ? 'window' : null
        if (to) {
          go(to)
          return true
        }
      }
      return !!(a?.tap?.(hit) || b?.tap?.(hit))
    },
    dispose: () => {
      window.removeEventListener('room-focus', onNear)
      window.removeEventListener('room-action', onGoSide)
    },
    back: () => {
      if (a?.back?.()) return true
      if (near) return false
      if (side) {
        go(null)
        return true
      }
      return false
    },
  }
  return live
}

// общий вид: камера по центру комнаты, обе стороны в кадре
// начальный ракурс выставлен хозяйкой в свободной камере: сверху наискось, видны пол, углы и обе стороны
const ROOM: RoomDef = { ...desk, parallax: 0 /* свой параллакс — в buildHabits */, vfov: 55.5, cam: [1.27, 2.66, 2.13], look: [0.898, 1.282, -0.509], build: (s, c) => buildHabits(s, c) }
export const habitsGood = ROOM
export const habitsBad = ROOM
