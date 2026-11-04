import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { block, canvasTex, mat, plane, rnd, softPoint, std, woodTex, type RoomCtx, type RoomDef } from './kit'
import { crtMonitor, keyboard, LAVA_GREEN, lavaLamp, mouse } from './props'
import { decorSpot, LAMP_SPIN } from './decor'
import { realModel } from './models'

// Компьютерный стол из роликов «дела» (tasks/*.webp) и «деньги» (money/*.webp), 540×960: ЭЛТ-монитор на столе,
// на экране идёт ролик сцены (экран из каждого кадра — на выпуклое стекло модели), перед ним клавиатура с
// отдельными клавишами, мышь с проводом; камера низко, почти у клавиатуры. Экран — 0,30 × 0,23 м с центром
// (0; 0,985; 0), стол y = 0,75; камера подобрана по углам экрана, предметы — лучами кадра на стол. Стена с плакатами
// позади — кадр ролика (плакаты плоские).

const BASE = `${import.meta.env.BASE_URL}scenes/`

/** Синяя банка газировки: красно-бело-синие полосы и шарик-логотип. */
const sodaTex = () =>
  canvasTex(128, 64, (g) => {
    g.fillStyle = '#1838a8'
    g.fillRect(0, 0, 128, 64)
    g.fillStyle = '#f4f4f8'
    g.fillRect(0, 26, 128, 12)
    g.fillStyle = '#d81828'
    g.fillRect(0, 28, 128, 4)
    for (const x of [16, 80]) {
      g.beginPath()
      g.arc(x, 32, 13, 0, Math.PI * 2)
      g.fillStyle = '#f4f4f8'
      g.fill()
      g.beginPath()
      g.arc(x, 32, 11, Math.PI, 0)
      g.fillStyle = '#d81828'
      g.fill()
      g.font = 'bold 14px Arial'
      g.fillStyle = '#f4f4f8'
      g.fillText('PEPSI', x + 16, 22)
    }
  })

const shadowed = (g: THREE.Object3D) => {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) {
      m.castShadow = true
      m.receiveShadow = true
    }
  })
  return g
}

/** Банка: настоящий профиль — сужение к донышку и горлышку, кант, крышка с язычком; синяя с полосами. */
function soda() {
  const g = new THREE.Group()
  const alu = std({ color: 0xd8d8e0, metalness: 0.75, roughness: 0.25 })
  const prof: [number, number][] = [[0, 0.002], [0.022, 0], [0.03, 0.006], [0.033, 0.014], [0.033, 0.104], [0.029, 0.116], [0.0265, 0.121], [0.027, 0.123], [0.0255, 0.124], [0.024, 0.121], [0, 0.121]]
  const shell = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36), alu)
  // этикетка: цилиндр чуть поверх стенки, от донышка до горлышка
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0332, 0.0332, 0.09, 36, 1, true), std({ map: sodaTex(), metalness: 0.35, roughness: 0.3 }))
  label.position.y = 0.059
  const tab = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0015, 6, 14), alu)
  tab.rotation.x = -Math.PI / 2
  tab.scale.set(1, 1.6, 1)
  tab.position.set(0, 0.1222, 0.006)
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.004, 12), std({ color: 0x2a2a30 }))
  hole.rotation.x = -Math.PI / 2
  hole.position.set(0, 0.1215, -0.01)
  g.add(shell, label, tab, hole)
  return shadowed(g)
}

/** Плакат на стене: тонкий картон с картинкой из кадра, углы — лучами кадра на плоскость перед стеной. */
function poster(corners: THREE.Vector3[], map: THREE.Texture, glow = 0.85) {
  const c = corners.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(0.25)
  const local = corners.map((p) => p.clone().sub(c))
  const geo = new THREE.BufferGeometry()
  const back = local.map((p) => p.clone().add(new THREE.Vector3(0, 0, -0.004)))
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...local, ...back].flatMap((p) => p.toArray()), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0], 2))
  // лицо, оборот и четыре торца
  geo.setIndex([0, 3, 1, 1, 3, 2, 4, 5, 7, 5, 6, 7, 0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6, 3, 0, 7, 0, 4, 7])
  geo.addGroup(0, 6, 0)
  geo.addGroup(6, 30, 1)
  geo.computeVertexNormals()
  map.colorSpace = THREE.SRGBColorSpace
  // рисунок чуть светится сам — читается в тёмной комнате, но не выгорает (цвета насыщенные)
  const m = new THREE.Mesh(geo, [mat({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, side: THREE.DoubleSide }), mat({ color: 0xd8d4cc, side: THREE.DoubleSide })])
  const g = new THREE.Group()
  g.add(m)
  g.position.copy(c)
  return g
}

/** Системный блок: бежевый корпус, отсеки дисководов, щель дискеты, огонёк. */
function tower() {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.42, 0.42, 3, 0.012), std({ color: 0xccc6c6, roughness: 0.6 }))
  body.position.y = 0.21
  g.add(body)
  const bay = std({ color: 0xb0aaac, roughness: 0.5 })
  for (let i = 1; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.006), bay)
    b.position.set(0, 0.36 - i * 0.05, 0.211)
    g.add(b)
  }
  // верхний отсек — CD-привод: панель с лотком выезжает (g.userData.tray), на лотке диск (g.userData.disc)
  const tray = new THREE.Group()
  tray.position.set(0, 0.36, 0)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.006), bay)
  door.position.z = 0.211
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.006, 0.15), std({ color: 0x2a2830, roughness: 0.7 }))
  plate.position.set(0, -0.012, 0.211 - 0.078)
  const cd = canvasTex(64, 64, (c) => {
    // радужный отлив CD: секторы цветов по кругу, серебряная середина и прозрачная втулка
    for (let a = 0; a < 360; a += 15) {
      c.fillStyle = `hsl(${(a * 2) % 360}, 70%, 75%)`
      c.beginPath()
      c.moveTo(32, 32)
      c.arc(32, 32, 32, (a * Math.PI) / 180, ((a + 15) * Math.PI) / 180)
      c.fill()
    }
    c.fillStyle = 'rgba(230,230,240,0.55)'
    c.beginPath()
    c.arc(32, 32, 30, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#9a9aa8'
    c.beginPath()
    c.arc(32, 32, 9, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#2a2830'
    c.beginPath()
    c.arc(32, 32, 4, 0, Math.PI * 2)
    c.fill()
  })
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.0015, 32), [std({ color: 0xc8c8d0, metalness: 0.6, roughness: 0.3 }), std({ map: cd, metalness: 0.5, roughness: 0.25, emissive: 0x202028 }), std({ color: 0xe8e4f0 })])
  disc.position.set(0, -0.007, 0.211 - 0.078)
  tray.add(door, plate, disc)
  g.add(tray)
  g.userData.tray = tray
  g.userData.disc = disc
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.004, 0.004), std({ color: 0x2a2830 }))
  slot.position.set(0, 0.26, 0.214)
  g.add(slot)
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.003), new THREE.MeshBasicMaterial({ color: 0x40ff60 }))
  led.position.set(0.06, 0.12, 0.212)
  g.add(led)
  shadowed(g)
  // лоток и диск — без тени: тень пересчитывается раз в три кадра и у движущегося диска дёргалась, диск «дрожал»
  tray.traverse((o) => ((o.castShadow = false), (o.receiveShadow = false)))
  return g
}

/** Кружка: стенки, ручка, тёмный напиток внутри. */
function mug() {
  const g = new THREE.Group()
  const cer = std({ color: 0xd8d4dc, roughness: 0.35 })
  const prof: [number, number][] = [[0, 0], [0.036, 0], [0.04, 0.005], [0.041, 0.09], [0.037, 0.09], [0.035, 0.012], [0, 0.012]]
  const cup = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), cer)
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16, Math.PI), cer)
  handle.rotation.z = -Math.PI / 2
  handle.position.set(0.04, 0.045, 0)
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.035, 20), std({ color: 0x2a1408, roughness: 0.2 }))
  tea.rotation.x = -Math.PI / 2
  tea.position.y = 0.07
  g.add(cup, handle, tea)
  return shadowed(g)
}

/** Пар над горячим кофе: мягкие облачка поднимаются, расплываются вширь, колышутся и тают. */
function steam() {
  const g = new THREE.Group()
  const tex = canvasTex(64, 64, (c) => {
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,255,255,0.55)')
    gr.addColorStop(0.5, 'rgba(255,255,255,0.18)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = gr
    c.fillRect(0, 0, 64, 64)
  })
  const puffs = Array.from({ length: 9 }, (_, i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xe8e4ff, transparent: true, depthWrite: false, opacity: 0 }))
    g.add(sp)
    return { sp, off: i / 9, wob: i * 1.7 }
  })
  const LIFE = 3.2 // секунд от кружки до исчезновения
  const update = (t: number) => {
    for (const p of puffs) {
      const a = (t / LIFE + p.off) % 1 // 0 — у кофе, 1 — растаял
      p.sp.position.set(Math.sin(t * 1.3 + p.wob) * 0.012 * a + Math.sin(p.wob) * 0.006, 0.075 + a * 0.2, Math.cos(t * 1.1 + p.wob) * 0.01 * a)
      p.sp.scale.setScalar(0.03 + a * 0.07)
      p.sp.material.opacity = Math.sin(Math.min(1, a * 4) * Math.PI * 0.5) * (1 - a) * 0.6
      p.sp.material.rotation = p.wob + t * 0.3
    }
  }
  return { group: g, update }
}

/**
 * Падающая звезда за окном — пасхалка: раз в 10 секунд светящийся хвост неспешно пролетает по небу,
 * хвост догоняет голову, и звезда ярко вспыхивает и тает. Лента из сегментов повёрнута к живой камере.
 */
function shootingStar(path: THREE.Vector3[], eye: THREE.Vector3) {
  const curve = new THREE.CatmullRomCurve3(path)
  const N = 24
  const pos = new Float32Array((N + 1) * 2 * 3)
  const col = new Float32Array((N + 1) * 2 * 3)
  const idx: number[] = []
  for (let i = 0; i < N; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(idx)
  const star = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
  star.frustumCulled = false
  star.userData.noAO = true // в проходе тёмных углов её нет — иначе вокруг тонкой ленты темнеет
  star.visible = false
  // вспышка в конце пути — звёздочка-искра: яркое ядро, четыре длинных луча крестом и четыре коротких наискосок
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: canvasTex(128, 128, (c) => {
        const C = 64
        const core = c.createRadialGradient(C, C, 0, C, C, 22)
        core.addColorStop(0, 'rgba(255,255,255,1)')
        core.addColorStop(0.35, 'rgba(230,238,255,0.55)')
        core.addColorStop(1, 'rgba(180,200,255,0)')
        c.fillStyle = core
        c.fillRect(0, 0, 128, 128)
        c.globalCompositeOperation = 'lighter'
        // луч — тонкий ромб, сужается к концу и гаснет
        const ray = (ang: number, len: number, w: number, a: number) => {
          c.save()
          c.translate(C, C)
          c.rotate(ang)
          const gr = c.createLinearGradient(0, 0, len, 0)
          gr.addColorStop(0, `rgba(255,255,255,${a})`)
          gr.addColorStop(0.5, `rgba(215,228,255,${a * 0.45})`)
          gr.addColorStop(1, 'rgba(200,215,255,0)')
          c.fillStyle = gr
          c.beginPath()
          c.moveTo(0, -w)
          c.lineTo(len, 0)
          c.lineTo(0, w)
          c.closePath()
          c.fill()
          c.restore()
        }
        for (let i = 0; i < 4; i++) ray((i * Math.PI) / 2, 62, 3.2, 1)
        for (let i = 0; i < 4; i++) ray((i * Math.PI) / 2 + Math.PI / 4, 30, 2, 0.6)
      }),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  flash.position.copy(curve.getPointAt(1))
  flash.visible = false
  const g = new THREE.Group()
  g.add(star, flash)
  const PERIOD = 10
  const FLY = 2.4 // секунды пролёта
  const FLASH = 0.7 // секунды вспышки
  const TAIL = 0.35 // длина хвоста — доля пути
  const p = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const side = new THREE.Vector3()
  const tint = new THREE.Color(0xdfe8ff)
  const update = (t: number) => {
    const c = (t + 6) % PERIOD // первая — через 4 секунды после входа
    const e = c / FLY
    const fl = (c - FLY) / FLASH
    flash.visible = fl > -0.15 && fl < 1
    if (flash.visible) {
      // загорается чуть раньше, чем хвост догнал голову, ярко вспыхивает и тает
      // искра раскрывается лучами, чуть поворачивается, мерцает и стягивается в точку
      const k = fl < 0 ? (fl + 0.15) / 0.15 : (1 - fl) ** 1.4
      const open = fl < 0 ? 0.25 : Math.sin(Math.min(1, fl * 3) * Math.PI * 0.5) * (1 - 0.6 * Math.max(0, fl - 0.4) / 0.6)
      flash.material.opacity = Math.min(1, k * (1 + 0.25 * Math.sin(fl * 40)))
      flash.material.rotation = 0.2 + Math.max(0, fl) * 0.5
      flash.scale.setScalar(0.04 + 0.17 * open)
    }
    star.visible = e < 1
    if (!star.visible) return
    const head = 0.15 + 0.85 * (1 - (1 - e) ** 1.6) // вылетает из-за края окна и к концу чуть замедляется
    const tail = TAIL * (1 - THREE.MathUtils.smoothstep(e, 0.75, 1)) // хвост догоняет голову
    const fade = Math.min(1, e * 6) // загорается сразу и горит до вспышки
    for (let i = 0; i <= N; i++) {
      const f = i / N // 0 — конец хвоста, 1 — голова
      const u = THREE.MathUtils.clamp(head - tail * (1 - f), 0, 1)
      curve.getPointAt(u, p)
      curve.getTangentAt(u, tan)
      side.subVectors(eye, p).cross(tan).normalize().multiplyScalar(0.005 * (0.25 + f)) // хвост тоньше головы
      p.clone().sub(side).toArray(pos, i * 6) // края ленты: p − side … p + side
      p.clone().add(side).toArray(pos, i * 6 + 3)
      const k = fade * f ** 2.2 * (u > 0 ? 1 : 0)
      for (const o of [0, 3]) {
        col[i * 6 + o] = tint.r * k
        col[i * 6 + o + 1] = tint.g * k
        col[i * 6 + o + 2] = tint.b * k
      }
    }
    geo.attributes.position.needsUpdate = true
    geo.attributes.color.needsUpdate = true
  }
  return { mesh: g, update }
}

/** Клетчатая обивка стула. */
const plaidTex = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#1a1a3a'
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = 'rgba(120,120,190,0.5)'
    for (let i = 0; i < 64; i += 16) {
      g.fillRect(i, 0, 5, 64)
      g.fillRect(0, i, 64, 5)
    }
    g.fillStyle = 'rgba(230,230,250,0.6)'
    for (let i = 7; i < 64; i += 16) for (let k = 0; k < 64; k += 3) g.fillRect(i, k, 1, 1)
  }, [3, 3])

/** Луч из камеры комнаты через пиксель кадра — до плоскости z: где на сцене стоит то, что видно в этом месте кадра. */
function rayFrom(room: RoomDef) {
  const cam = new THREE.Vector3(...room.cam)
  const f = new THREE.Vector3(...room.look).sub(cam).normalize()
  const r = f.clone().cross(new THREE.Vector3(0, 1, 0)).normalize()
  const u = r.clone().cross(f)
  const t = Math.tan(((room.vfov ?? 60) * Math.PI) / 360)
  return (px: number, py: number, z: number) => {
    const d = f.clone().addScaledVector(r, (px / room.w * 2 - 1) * t * (room.w / room.h)).addScaledVector(u, (1 - py / room.h * 2) * t)
    return cam.clone().addScaledVector(d, (z - cam.z) / d.z)
  }
}

/** Задняя стена 4×3 с проёмом окна [x0, x1, y0, y1] (в мире): текстура лежит так же, как на целой стене. */
function wallWithHole(m: THREE.Material, [x0, x1, y0, y1]: [number, number, number, number]) {
  const outline = new THREE.Shape([new THREE.Vector2(-2, -0.1), new THREE.Vector2(2, -0.1), new THREE.Vector2(2, 2.9), new THREE.Vector2(-2, 2.9)])
  outline.holes.push(new THREE.Path([new THREE.Vector2(x0, y0), new THREE.Vector2(x0, y1), new THREE.Vector2(x1, y1), new THREE.Vector2(x1, y0)]))
  const g = new THREE.ShapeGeometry(outline)
  const pos = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 2) / 4, (pos.getY(i) + 0.1) / 3)
  return new THREE.Mesh(g, m)
}

/** Звёздное ночное небо за окном. */
const nightSky = () =>
  canvasTex(512, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 512)
    gr.addColorStop(0, '#05061a')
    gr.addColorStop(1, '#1e1846')
    g.fillStyle = gr
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 260; i++) {
      const a = 0.35 + rnd() * 0.65
      g.fillStyle = `rgba(230,235,255,${a})`
      const r = rnd() < 0.08 ? 2 : 1
      g.fillRect(rnd() * 512, rnd() * 512, r, r)
    }
  })

function desk(ctx: RoomCtx, frame: string, extra: (scene: THREE.Scene) => void, painted = false, win?: [number, number, number, number]) {
  return (scene: THREE.Scene) => {
    // painted — стена штукатуркой, а не фото кадра: на фото нарисованы монитор, блок и банка, которые в комнате
    // стоят моделями, — на широком ракурсе они повторялись двойниками по краям
    let photo: THREE.Material
    if (painted) {
      // обои нарисованы пикселями (полосы, ромбик, полка с книгами, выключатель) — tasks/wall_room.png
      const t = ctx.loader.load(`${import.meta.env.BASE_URL}textures/tasks/wall_room.png`)
      t.colorSpace = THREE.SRGBColorSpace
      t.magFilter = THREE.NearestFilter
      t.minFilter = THREE.NearestFilter
      t.generateMipmaps = false
      photo = mat({ map: t })
    } else photo = ctx.photo(frame, 1.0)
    if (win) {
      // настоящее окно в задней стене: проём, откосы, рама с переплётом, подоконник, стекло; за ним — ночное небо
      const wall = wallWithHole(photo, win)
      wall.position.z = -0.6
      scene.add(wall)
      const [x0, x1, y0, y1] = win
      const W = x1 - x0
      const H = y1 - y0
      const cx = (x0 + x1) / 2
      const reveal = mat({ color: 0x2a2442 })
      const D = 0.14 // глубина откоса
      scene.add(block(W, 0.01, D, reveal, cx, y1, -0.6 - D / 2))
      scene.add(block(W, 0.01, D, reveal, cx, y0 - 0.01, -0.6 - D / 2))
      scene.add(block(0.01, H, D, reveal, x0 - 0.005, y0, -0.6 - D / 2))
      scene.add(block(0.01, H, D, reveal, x1 + 0.005, y0, -0.6 - D / 2))
      const frameMat = std({ color: 0xd8d4e4, roughness: 0.5 })
      const fz = -0.6 - D + 0.03
      const t = 0.03
      scene.add(block(W, t, 0.04, frameMat, cx, y1 - t, fz))
      scene.add(block(W, t, 0.04, frameMat, cx, y0, fz))
      scene.add(block(t, H, 0.04, frameMat, x0 + t / 2, y0, fz))
      scene.add(block(t, H, 0.04, frameMat, x1 - t / 2, y0, fz))
      scene.add(block(0.02, H, 0.03, frameMat, cx, y0, fz)) // переплёт
      scene.add(block(W, 0.02, 0.03, frameMat, cx, y0 + H * 0.62, fz))
      const sill = new THREE.Mesh(new RoundedBoxGeometry(W + 0.1, 0.03, D + 0.08, 2, 0.006), frameMat) // подоконник — выступает в комнату
      sill.position.set(cx, y0 - 0.015, -0.6 - D / 2 + 0.04)
      sill.castShadow = sill.receiveShadow = true
      scene.add(sill)
      const glass = plane(W, H, new THREE.MeshBasicMaterial({ color: 0x8a90d0, transparent: true, opacity: 0.08, depthWrite: false }))
      glass.position.set(cx, y0 + H / 2, fz - 0.005)
      scene.add(glass)
      const sky = plane(5, 4, new THREE.MeshBasicMaterial({ map: nightSky(), fog: false }))
      sky.position.set(-1.4, 2.3, -2.4)
      scene.add(sky)
    } else {
      const wall = plane(4, 3, photo)
      wall.position.set(0, 1.4, -0.6)
      scene.add(wall)
    }
    const side = plane(3, 3, photo)
    side.rotation.y = Math.PI / 2
    side.position.set(-0.75, 1.4, 0.5)
    scene.add(side)
    // столешница: тёплое дерево со скруглённой кромкой, видна в свете экрана
    const top = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.04, 1.0, 2, 0.008), mat({ map: woodTex('#6a4430', [3, 1]) }))
    top.position.set(0, 0.73, 0)
    top.receiveShadow = true
    top.castShadow = true
    scene.add(top)
    scene.add(block(2.2, 0.71, 0.04, mat({ color: 0x100c12 }), 0, 0, 0.45))
    extra(scene)
  }
}

export const tasks: RoomDef = {
  parallax: 0, // у доски дел камера стоит неподвижно: без покачивания и «дыхания»
  still: true,
  w: 540,
  h: 960,
  vfov: 66,
  cam: [-0.085, 0.896, 0.877],
  look: [-0.004, 0.751, -1.116],
  eye: [-0.164, 0.871, 0.99], // ракурс выставлен хозяйкой в свободной камере (с тем же углом, что видит игра)
  gaze: [0.294, 0.435, -1.943], // чуть ниже — под открытую доску дел (хозяйка, свободная камера)
  tint: [0.9, 0.84, 1.12],
  bloom: 0.25, // экран без ореола вокруг корпуса
  nearFill: 0, // подлёт без подсветки совсем: экран и комната и так светят, засвета не нужно
  ao: 0.08, // мелкие детали монитора и клавиатуры
  build(scene, ctx) {
    const bulbs: { m: THREE.MeshBasicMaterial; base: THREE.Color; ph: number }[] = []
    const paper = mat({ color: 0x9a94a4 }) // торцы листов — в тени
    let drive: { tray: THREE.Group; disc: THREE.Mesh } | null = null
    desk(ctx, `${import.meta.env.BASE_URL}textures/tasks/wall.jpg`, (s) => {
      const mon = crtMonitor(ctx.screen(`${BASE}tasks`, 57, [197, 240, 246, 218], 0.72))
      mon.position.z = 0.012
      s.add(mon)
      ctx.item(mon, tr('Монитор'), [{ label: tr('Компьютер: деньги'), go: 'money' }])
      const kb = keyboard(0.36)
      kb.position.set(0.007, 0.75, 0.287) // края клавиатуры — лучами кадра на стол
      kb.rotation.y = 0.24
      s.add(kb)
      ctx.item(kb, tr('Клавиатура'), [{ label: tr('Напечатать'), say: tr('Пишу себе список дел. Короткий.') }])
      const can = soda()
      can.position.set(-0.263, 0.75, 0.205) // расстановка хозяйки в превью
      can.rotation.y = 0.6
      s.add(can)
      ctx.spin(can, { idle: 0.4, sway: 0.3, tilt: 0.04, float: 0.008 }) // парит — её можно взять и покрутить
      ctx.item(can, tr('Газировка'), [{ label: tr('Выпить воды вместо'), go: 'water' }])
      // плакаты: объёмные листы перед стеной ровно там, где на кадре; со стены они стёрты (tasks_tex.py)
      const ray = rayFrom(tasks)
      for (const [f, q, title, say] of [
        ['spider.png', [[179, 0], [369, 0], [386, 195], [207, 168]], tr('Плакат Spider-Man'), tr('С большой силой приходит большой список дел.')],
        ['gta.png', [[394, 15], [522, 75], [531, 357], [400, 335]], tr('Плакат GTA III'), tr('Сначала дела, потом миссии.')],
      ] as const) {
        const p = poster(q.map(([x, y]) => ray(x, y, -0.597)), ctx.loader.load(`${import.meta.env.BASE_URL}textures/tasks/${f}`)) // на самой стене, как остальные
        p.position.add(f === 'spider.png' ? new THREE.Vector3(0.286, -0.048, 0) : new THREE.Vector3(-0.413, 0.045, 0)) // хозяйка поменяла их местами в превью
        s.add(p)
        ctx.item(p, title, [{ label: tr('Рассмотреть'), say }])
      }
      // ещё плакаты — обложки ретро-игр: небольшие листы вплотную к обоям, неподвижные, в свете комнаты
      // (не светятся сами и не парят — иначе казались картинками перед камерой)
      for (const [f, x, y, title] of [
        ['mgs', -0.37, 1.491, 'Metal Gear Solid'],
        ['ff7', 0.545, 1.125, 'Final Fantasy VII'],
        ['thps2', 0.282, 1.163, "Tony Hawk's Pro Skater 2"],
      ] as const) {
        const tex = ctx.loader.load(`${import.meta.env.BASE_URL}textures/create/games/${f}.jpg`)
        tex.colorSpace = THREE.SRGBColorSpace
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.19, 0.002), [paper, paper, paper, paper, mat({ map: tex, color: 0xb4acbc, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 }), paper]) // белые рамки обложек — в тон обоям, не светятся
        sheet.position.set(x, y, -0.597)
        sheet.rotation.z = (x > 0 ? 1 : -1) * 0.03 // висят чуть криво, как приклеенные скотчем
        sheet.receiveShadow = true
        s.add(sheet)
        ctx.item(sheet, tr('Плакат') + ' ' + title, [{ label: tr('Рассмотреть'), say: tr('Сначала дела, потом миссии.') }])
      }
      // гирлянда по верху стены: провисает между гвоздиками, лампочки разных цветов мигают вразнобой
      const wire = new THREE.CatmullRomCurve3(
        // чуть ниже верха кадра и перед плакатами — провисает поверх них, как настоящая
        [[-0.78, 1.6], [-0.52, 1.47], [-0.26, 1.58], [0, 1.47], [0.26, 1.58], [0.52, 1.47], [0.78, 1.6]].map(([x, y]) => new THREE.Vector3(x, y, -0.575)), // у самой стены, на гвоздиках
      )
      s.add(new THREE.Mesh(new THREE.TubeGeometry(wire, 80, 0.0025, 4), mat({ color: 0x1a2a1a })))
      const hues = [0xff4040, 0xffd040, 0x40e060, 0x40a0ff, 0xff60d0]
      for (let i = 0; i < 26; i++) {
        const at = wire.getPointAt((i + 0.5) / 26)
        const m = new THREE.MeshBasicMaterial({ color: hues[i % hues.length] })
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), m)
        bulb.scale.y = 1.4
        bulb.position.copy(at).add(new THREE.Vector3(0, -0.014, 0.006))
        s.add(bulb)
        bulbs.push({ m, base: new THREE.Color(hues[i % hues.length]), ph: i * 1.7 })
      }
      const pc = tower()
      pc.position.set(-0.342, 0.75, -0.245) // расстановка хозяйки в превью
      pc.rotation.y = 0.15
      s.add(pc)
      drive = pc.userData as { tray: THREE.Group; disc: THREE.Mesh }
      ctx.item(pc, tr('Системный блок'), [{ label: tr('Компьютер: деньги'), go: 'money' }])
    }, true)(scene)
    scene.add(new THREE.HemisphereLight(0x6a60b0, 0x0c0a10, 0.6))
    const glow = softPoint(0x6ad8ff, 0.3, 1.6, 1.6, 10) // экран светит на клавиатуру и стол, рамку не засвечивает
    glow.position.set(0, 0.9, 0.26)
    scene.add(glow)
    const lamp = softPoint(0xd8d0ff, 0.6, 4, 1.2, 14) // мягкий свет комнаты сверху-справа: объём корпуса
    lamp.position.set(0.8, 1.6, 0.9)
    scene.add(lamp)
    const garland = new THREE.PointLight(0xffd8a8, 0.55, 1.3, 1.6) // тёплый свет гирлянды — только на стену с плакатами, комнату не заливает
    garland.position.set(0, 1.45, -0.48)
    scene.add(garland)
    return {
      tick: (t) => {
        // мигает вразнобой: каждая лампочка то ярче, то тусклее, иногда гаснет на миг
        for (const b of bulbs) {
          const k = 0.45 + 0.55 * Math.max(0, Math.sin(t * 2.3 + b.ph)) * (Math.sin(t * 0.7 + b.ph * 3) > -0.85 ? 1 : 0.2)
          b.m.color.copy(b.base).multiplyScalar(k)
        }
        garland.intensity = 0.52 + Math.sin(t * 1.3) * 0.05
        // раз в 10 с из привода выезжает лоток, диск подпрыгивает и крутится, ложится обратно, лоток заезжает
        if (drive) {
          const c = t % 10
          const ease = (x: number) => THREE.MathUtils.smoothstep(x, 0, 1)
          const out = c < 0.5 ? ease(c / 0.5) : c < 2.6 ? 1 : c < 3.1 ? 1 - ease((c - 2.6) / 0.5) : 0
          drive.tray.position.z = out * 0.13
          const hop = c > 0.6 && c < 2.4 ? Math.sin(((c - 0.6) / 1.8) * Math.PI) : 0
          drive.disc.position.y = -0.007 + hop * 0.07
          drive.disc.rotation.y = hop > 0 ? (c - 0.6) * 9 : 0
          drive.disc.rotation.x = hop * 0.35 // в прыжке чуть наклоняется — видно радужный отлив
        }
      },
    }
  },
}

/** Полка с играми для PlayStation на стене (IKEA FJÄLLBO Wall Shelf — LowKenEn, Sketchfab CC BY): на ней рядком
 *  стоят и чуть парят пиксельные коробки дисков PS1, как подарки в трофеях, со вкладышами наших игр; каждую можно
 *  взять и покрутить. */
function psShelf(ctx: RoomCtx) {
  const g = new THREE.Group()
  g.name = 'psShelf' // имя — для расстановки в превью (редактор)
  const T = `${import.meta.env.BASE_URL}textures/`
  // файл обложки, название, цвет корешка
  // файл обложки, название, цвет корешка
  const GAMES: [string, string, string][] = [
    ['posters/ff7.jpg', 'FINAL FANTASY VII', '#3a6ad8'],
    ['posters/crash.jpg', 'CRASH BANDICOOT', '#f08a1a'],
    ['posters/spyro.jpg', 'SPYRO THE DRAGON', '#8a4ad8'],
    ['posters/re2.jpg', 'RESIDENT EVIL 2', '#c81a1a'],
    ['posters/silenthill.jpg', 'SILENT HILL', '#8a8a7a'],
    ['posters/mgs.jpg', 'METAL GEAR SOLID', '#4a6a5a'],
    ['posters/tekken3.jpg', 'TEKKEN 3', '#e8c020'],
    ['posters/gt.jpg', 'GRAN TURISMO', '#2a5ad8'],
    ['posters/sotn.jpg', 'CASTLEVANIA: SYMPHONY OF THE NIGHT', '#6a1a2a'],
    ['posters/tombraider.jpg', 'TOMB RAIDER', '#c89a4a'],
    ['posters/ctr.jpg', 'CRASH TEAM RACING', '#e8501a'],
    ['posters/abe.jpg', "ODDWORLD: ABE'S ODDYSEE", '#5a8a2a'],
    ['posters/driver.jpg', 'DRIVER', '#d8a01a'],
    ['posters/moh.jpg', 'MEDAL OF HONOR', '#6a5a3a'],
    ['posters/parappa.jpg', 'PARAPPA THE RAPPER', '#e85aa0'],
    ['posters/tm2.jpg', 'TWISTED METAL 2', '#d82a1a'],
    ['posters/thps.jpg', "TONY HAWK'S PRO SKATER", '#1a1a1a'],
    ['desk/cds/thps2.jpg', "TONY HAWK'S PRO SKATER 2", '#d82a1a'],
    ['desk/cds/vicecity.jpg', 'GTA VICE CITY', '#f05aa0'],
    ['desk/cds/thug.jpg', "TONY HAWK'S UNDERGROUND", '#e8c040'],
    ['desk/cds/ssx.jpg', 'SSX TRICKY', '#2a8ad8'],
  ]
  const img = (url: string) =>
    new Promise<HTMLImageElement>((ok) => {
      const im = new Image()
      im.onload = () => ok(im)
      im.src = url
    })
  void Promise.all([realModel('decor/y2k/shelf_ikea.glb', 0.8, 'max'), ...GAMES.map(([f]) => img(T + f))]).then(async ([shelf, ...covers]) => {
    // полка — длинной стороной вдоль стены, задним краем к стене
    let b = new THREE.Box3().setFromObject(shelf)
    if (b.max.z - b.min.z > b.max.x - b.min.x) shelf.rotation.y = Math.PI / 2
    shelf.updateMatrixWorld(true)
    b = new THREE.Box3().setFromObject(shelf)
    shelf.position.set(-(b.min.x + b.max.x) / 2, -b.max.y, -b.min.z)
    g.add(shelf)
    const D = b.max.z - b.min.z
    // на полке стоят коробки дисков PS1 в пиксельном стиле коробок-подарков из трофеев: крупные пиксели вкладыша
    // (обложка, корешок с названием, тёмный оборот), прозрачная пластиковая кромка; чуть парят над доской и
    // покачиваются; каждую можно взять и покрутить
    const px = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
      const cv = document.createElement('canvas')
      cv.width = w
      cv.height = h
      const c = cv.getContext('2d')!
      c.imageSmoothingEnabled = true
      draw(c)
      const t = new THREE.CanvasTexture(cv)
      t.colorSpace = THREE.SRGBColorSpace
      t.magFilter = THREE.NearestFilter // крупные пиксели, как у коробок-подарков
      t.minFilter = THREE.NearestFilter
      t.generateMipmaps = false
      return t
    }
    const glow = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.25 }) // в тёмной комнате вкладыш чуть светится
    const CW = 0.12 // коробка PS1 — крупнее настоящей (14,2 × 12,4 × 1 см), чтобы обложки читались в кадре
    const CH = 0.105
    const CT = 0.009
    const clear = new THREE.MeshPhysicalMaterial({ color: 0xdfe6ff, transparent: true, opacity: 0.22, roughness: 0.05, clearcoat: 1, depthWrite: false })
    const FRONT = [0, 5, 18] // FF7, Metal Gear Solid (нижний ряд) и Vice City (верхний) — обложкой вперёд
    // полка в два яруса: вторая доска той же модели выше на высоту коробки с запасом; игры — поровну на оба
    const GAP = CH + 0.07
    const upper = shelf.clone(true)
    upper.position.y += GAP
    g.add(upper)
    const half = Math.ceil(GAMES.length / 2)
    const rowOf = (i: number) => (i < half ? 0 : 1)
    const rowW = (r: number) => GAMES.reduce((w, _, i) => w + (rowOf(i) !== r ? 0 : FRONT.includes(i) ? CW + 0.008 : CT + 0.003), 0)
    const xs = [-rowW(0) / 2, -rowW(1) / 2] // каждый ряд — посередине своей доски
    GAMES.forEach(([, title, col], i) => {
      const row = rowOf(i)
      let x = xs[row]
      const front = px(64, 56, (c) => c.drawImage(covers[i], 0, 0, 64, 56))
      const spine = px(8, 64, (c) => {
        c.fillStyle = '#0c0c10'
        c.fillRect(0, 0, 8, 64)
        c.fillStyle = col
        c.fillRect(0, 0, 8, 9)
        c.fillStyle = '#e8e8e8'
        for (let k = 0; k < Math.min(18, title.length); k++) if (title[k] !== ' ') c.fillRect(3, 12 + k * 2.8, 2, 2) // название — точками-«буквами», как на крошечном корешке
      })
      const back = px(32, 28, (c) => {
        c.fillStyle = '#101018'
        c.fillRect(0, 0, 32, 28)
        c.globalAlpha = 0.5
        c.drawImage(covers[i], 6, 4, 20, 14)
      })
      const dark = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.4 })
      // грани: +x корешок, −x кромка, +y/−y торцы, +z обложка, −z оборот
      const box = new THREE.Mesh(new THREE.BoxGeometry(CW, CH, CT), [glow(spine), dark, dark, dark, glow(front), glow(back)])
      const shell = new THREE.Mesh(new THREE.BoxGeometry(CW + 0.003, CH + 0.003, CT + 0.003), clear) // прозрачная коробка поверх
      shell.raycast = () => {}
      const d = new THREE.Group()
      d.name = `case-${i}`
      d.add(box, shell)
      d.children.forEach((m) => (m.position.y = CH / 2))
      // стоят рядком, как настоящие игры: корешками наружу, две — обложкой вперёд; чуть парят над доской
      const showFront = FRONT.includes(i)
      const y = 0.008 + row * GAP
      if (showFront) {
        d.rotation.x = -0.08
        d.position.set(x + CW / 2, y, D * 0.4)
        x += CW + 0.008
      } else {
        d.rotation.y = -Math.PI / 2 // корешок (правая грань) — в комнату
        d.position.set(x + CT / 2, y, D * 0.5)
        x += CT + 0.003
      }
      xs[row] = x
      g.add(d)
      ctx.item(d, title)
      ctx.spin(d, { idle: 0, sway: 0, tilt: 0, float: 0.006 })
    })
  })
  return g
}

/** Компьютер во Frutiger Aero (Frutiger Aero Apple Computer — lit09, Sketchfab CC BY): полупрозрачный корпус, как
 *  у iMac G3; лицом к нам. На экран — тот же ролик программы, что был на ЭЛТ-мониторе: плоскость поверх стекла. */
function aeroMonitor(screen: THREE.Material) {
  const g = new THREE.Group()
  g.name = 'aeroPc' // имя — для расстановки в превью (редактор)
  const H = 0.37 // как прежний ЭЛТ-монитор: лампы по бокам видны
  const k = H / 0.5 // замеры экрана сделаны на модели высотой 0,5 м
  void realModel('decor/y2k/aero_computer.glb', H).then((m) => {
    m.rotation.y = -Math.PI / 2 // в модели перед смотрит вдоль +x
    g.add(m)
  })
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.36 * k, 0.27 * k), screen)
  glass.position.set(0, 0.29 * k, 0.258 * k)
  g.add(glass)
  return g
}

export const money: RoomDef = {
  sheetLift: true, // карточка Money.exe закрывает полэкрана — монитор поднимается над ней
  w: 540,
  h: 960,
  vfov: 80,
  cam: [0.176, 0.98, 0.856],
  look: [-0.285, 0.728, -1.074],
  eye: [0.148, 0.965, 0.74], // живая камера чуть ближе к столу, чем камера кадра
  nearFill: 0.3, // при подлёте светлые вещи (клавиатура, кружка) пересвечивались
  tint: [0.88, 0.84, 1.15],
  bloom: 0.25,
  ao: 0.08, // мелкие детали монитора и клавиатуры
  build(scene, ctx) {
    let pc: THREE.Object3D | null = null
    let vapor: ReturnType<typeof steam> | null = null
    // окно — настоящее, в задней стене слева (было фото кадра на стенах и «ехало» при движении камеры); звезда
    // летит по небу за стеклом — в той части неба, что видна в окно из живой камеры
    const WIN: [number, number, number, number] = [-0.72, -0.28, 1.15, 1.95]
    const star = shootingStar([new THREE.Vector3(-1.8, 3.0, -2.38), new THREE.Vector3(-1.45, 2.65, -2.38), new THREE.Vector3(-1.05, 2.2, -2.38)], new THREE.Vector3(0.148, 0.965, 0.74))
    scene.add(star.mesh)
    const lava = lavaLamp(0.42, LAVA_GREEN)
    lava.group.position.set(0.307, 0.75, -0.141) // справа от монитора — расстановка хозяйки в превью
    desk(ctx, `${BASE}money/000.webp`, (s) => {
      const mon = aeroMonitor(ctx.screen(`${BASE}money`, 41, [199, 316, 184, 176], 0.72))
      mon.position.set(0.022, 0.75, -0.131) // на столешнице — расстановка хозяйки в превью
      mon.rotation.y = -0.18
      s.add(mon)
      pc = mon // монитор — не подлёт, а сам компьютер: нажатие открывает окно программ
      const kb = keyboard(0.36)
      kb.position.set(0.009, 0.75, 0.291) // расстановка хозяйки в превью
      kb.rotation.y = -0.36
      s.add(kb)
      ctx.item(kb, tr('Клавиатура'), [{ label: tr('Напечатать'), say: tr('Считаю траты. Без паники.') }])
      const cup = mug()
      cup.position.set(-0.294, 0.75, 0.144)
      cup.rotation.y = 2.4
      s.add(cup)
      vapor = steam()
      vapor.group.position.copy(cup.position)
      s.add(vapor.group)
      ctx.item(cup, tr('Кружка'), [{ label: tr('Выпить воды'), go: 'water' }])
      const m = mouse(0x9a96a6, 0x9a9cae, false)
      m.position.set(0.249, 0.75, 0.173) // правее клавиатуры — расстановка хозяйки в превью
      m.rotation.y = -0.3
      s.add(m)
      // провод — от носа мыши по столу за монитор, к компьютеру
      m.updateMatrixWorld()
      const nose = m.localToWorld(new THREE.Vector3(0, 0.008, -0.055))
      const wire = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            // провод лежит свободно: петля вправо по столу, изгиб назад и за монитор
            nose,
            m.localToWorld(new THREE.Vector3(0.002, 0.004, -0.08)),
            new THREE.Vector3(0.27, 0.7525, 0.06),
            new THREE.Vector3(0.31, 0.7525, 0.0),
            new THREE.Vector3(0.28, 0.7525, -0.06),
            new THREE.Vector3(0.2, 0.7525, -0.05),
            new THREE.Vector3(0.12, 0.7525, -0.1),
            new THREE.Vector3(0.09, 0.7525, -0.2),
            new THREE.Vector3(0.04, 0.8, -0.3),
          ]),
          80,
          0.0022,
          8,
        ),
        std({ color: 0x9a96a6, roughness: 0.6 }),
      )
      wire.castShadow = true
      s.add(wire)
      ctx.item(m, tr('Мышь'), [{ label: tr('Дела на сегодня'), go: 'tasks' }])
      // зелёная лава-лампа — справа от монитора
      s.add(lava.group)
      ctx.spin(lava.group, { idle: 0.2, sway: 0, tilt: 0 })
      ctx.item(lava.group, tr('Лава-лампа'), [{ label: tr('Как я себя чувствую?'), go: 'mood' }])
      // спинка стула в клетку — внизу слева, как в кадре
      const chair = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.5, 0.08, 3, 0.03), mat({ map: plaidTex() }))
      chair.position.set(-0.35, 0.55, 0.62)
      chair.rotation.y = 0.5
      chair.castShadow = true
      s.add(chair)
    }, true, WIN)(scene) // стены — те же обои, что у «Дел на сегодня» (фото с нарисованным окном ехало при движении камеры)
    scene.add(new THREE.HemisphereLight(0x5a50a0, 0x0c0a10, 0.55))
    const glow = softPoint(0x6ad8ff, 0.5, 1.6, 1.6, 10)
    glow.position.set(0, 0.95, 0.12)
    scene.add(glow)
    const moon = softPoint(0x8a9aff, 0.8, 4, 1.2, 12) // ночное окно слева
    moon.position.set(-0.9, 1.4, 0.2)
    scene.add(moon)
    // полка с играми PlayStation — на стене справа от окна, над монитором
    const shelf = psShelf(ctx)
    shelf.position.set(0.255, 1.32, -0.538) // место и размер выставила хозяйка в превью
    shelf.scale.setScalar(1.17)
    scene.add(shelf)
    // лава-лампа 2000-х из магазина (decor.ts): пока не куплена — неоновый силуэт на столе слева у окна
    const ps1 = decorSpot(scene, 'lavaPs1', [-0.412, 0.75, -0.201, 0])
    ctx.spin(ps1.group, LAMP_SPIN) // крутится пальцем, как зелёная; воск отстаёт и догоняет
    return {
      dispose: () => ps1.dispose(),
      tick: (t) => {
        lava.update(t)
        ps1.tick(t)
        vapor?.update(t)
        star.update(t)
      },
      tap: (hit) => {
        for (let o = hit; o; o = o.parent)
          if (o === pc) {
            window.dispatchEvent(new Event('pc-open'))
            return true
          }
        return false
      },
    }
  },
}
