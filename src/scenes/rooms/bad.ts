import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { block, canvasTex, mat, plane, rnd, softPoint, std, type RoomDef } from './kit'

// Вредные привычки из ролика (bad/*.webp, 540×960): сверху на светлый деревянный стол — две банки Modelo,
// восьмиугольная стеклянная пепельница с окурками, пачка Marlboro, сигарета; за столом — бильярдный стол
// с зелёным сукном и шарами, кий, тёмная стена. Столешница y = 0,75, камера смотрит вниз под 45°; предметы —
// лучами кадра на столешницу (сцена крупнее жизни в ~1,5 раза, это не важно — важны пропорции кадра).
// Этикетка банки и лицо пачки вырезаны из кадра (ps1_models/source/bad_tex.py).

const TEX = `${import.meta.env.BASE_URL}textures/bad/`
const T = 0.75
const K = 1.15 // масштаб сцены относительно настоящих размеров (сверено по высоте банки в кадре)

/** Светлые доски столешницы с волокнами. */
const planks = () =>
  canvasTex(128, 128, (g) => {
    g.fillStyle = '#c8905c'
    g.fillRect(0, 0, 128, 128)
    for (let y = 0; y < 128; y++) {
      const a = Math.sin(y * 0.5 + Math.sin(y * 0.07) * 3) * 0.05 + (rnd() - 0.5) * 0.04
      g.fillStyle = a > 0 ? `rgba(255,220,180,${a})` : `rgba(80,30,10,${-a})`
      g.fillRect(0, y, 128, 1)
    }
    g.fillStyle = 'rgba(70,30,10,0.5)'
    for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 1, 128)
  }, [3, 3])

/** Банка: настоящий профиль (сужение к донышку и горлышку, кант), этикетка из кадра, крышка с язычком. */
function can(label: THREE.Texture) {
  const g = new THREE.Group()
  const k = K
  const alu = std({ color: 0xe0e0e8, metalness: 0.55, roughness: 0.28 })
  const prof: [number, number][] = [[0, 0.002], [0.022, 0], [0.03, 0.006], [0.033, 0.014], [0.033, 0.104], [0.029, 0.116], [0.0265, 0.121], [0.027, 0.123], [0.0255, 0.124], [0.024, 0.121], [0, 0.121]]
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * k, y * k)), 36), alu))
  // этикетка чуть поверх стенки; банки в кадре светлые — этикетка слегка светится
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0332 * k, 0.0332 * k, 0.09 * k, 36, 1, true), mat({ map: label, emissive: 0x585460, emissiveMap: label }))
  body.position.y = 0.059 * k
  body.rotation.y = -Math.PI / 2
  g.add(body)
  const tab = new THREE.Mesh(new THREE.TorusGeometry(0.006 * k, 0.0015 * k, 6, 14), alu)
  tab.rotation.x = -Math.PI / 2
  tab.scale.set(1, 1.6, 1)
  tab.position.set(0, 0.1222 * k, 0.006 * k)
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0045 * k, 12), mat({ color: 0x050405 }))
  hole.rotation.x = -Math.PI / 2
  hole.position.set(0, 0.1218 * k, -0.011 * k)
  g.add(tab, hole)
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true))
  return g
}

/** Фильтр — пробковая бумага в крапинку. */
const corkTex = () =>
  canvasTex(32, 32, (g) => {
    g.fillStyle = '#d8902a'
    g.fillRect(0, 0, 32, 32)
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,230,180,0.6)' : 'rgba(120,50,10,0.5)'
      g.fillRect(rnd() * 32, rnd() * 32, 1.5, 1.5)
    }
  })

/** Сигарета: белая бумага, пробковый фильтр с золотой полоской; burnt — окурок с пеплом и обугленным концом. */
function cigarette(len: number, burnt = false) {
  const g = new THREE.Group()
  const r = 0.0042 * K
  const paperLen = burnt ? len * 0.35 : len * 0.75
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(r, r, paperLen, 14), std({ color: 0xf4f2f4, roughness: 0.8 }))
  paper.position.y = paperLen / 2
  const fl = len * 0.25
  const filter = new THREE.Mesh(new THREE.CylinderGeometry(r, r, fl, 14), std({ map: corkTex(), roughness: 0.7 }))
  filter.position.y = paperLen + fl / 2
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.0015, 14), std({ color: 0xc8a040, metalness: 0.6, roughness: 0.3 }))
  band.position.y = paperLen + 0.001
  g.add(paper, filter, band)
  // обугленный край: пепел и тёмное кольцо
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.8, 0.004, 14), std({ color: burnt ? 0x2a2624 : 0x8a8a88, roughness: 1 }))
  tip.position.y = -0.002
  g.add(tip)
  if (burnt) {
    const ash = new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 8, 6), std({ color: 0x6a6866, roughness: 1 }))
    ash.scale.set(1, 0.6, 1)
    ash.position.y = -0.004
    g.add(ash)
  }
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true))
  return g
}

/** Восьмиугольная стеклянная пепельница: толстое дно, чаша, три выемки под сигареты, внутри пепел и окурки. */
function ashtray() {
  const g = new THREE.Group()
  const R = 0.064
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdce6ff, roughness: 0.06, transmission: 0.7, thickness: 0.02, ior: 1.5, transparent: true, opacity: 0.75, clearcoat: 1 })
  const prof: [number, number][] = [[0, 0], [R, 0], [R * 1.02, 0.004], [R * 0.98, 0.024], [R * 0.9, 0.026], [R * 0.72, 0.024], [R * 0.6, 0.012], [0, 0.011]]
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 8), glass)
  bowl.rotation.y = Math.PI / 8
  g.add(bowl)
  for (let i = 0; i < 3; i++) {
    // выемка на ободе — тёмная полукруглая щель
    const a = (i / 3) * Math.PI * 2 + 0.3
    const notch = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, R * 0.3, 10, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x9aa4c0, transparent: true, opacity: 0.6 }))
    notch.rotation.set(0, -a, Math.PI / 2)
    notch.position.set(Math.cos(a) * R * 0.85, 0.026, Math.sin(a) * R * 0.85)
    g.add(notch)
  }
  const ash = new THREE.Mesh(
    new THREE.CircleGeometry(R * 0.6, 20),
    std({
      map: canvasTex(32, 32, (c) => {
        c.fillStyle = '#5a5856'
        c.fillRect(0, 0, 32, 32)
        for (let i = 0; i < 160; i++) {
          c.fillStyle = rnd() > 0.5 ? 'rgba(200,200,196,0.6)' : 'rgba(20,20,20,0.5)'
          c.fillRect(rnd() * 32, rnd() * 32, 1, 1)
        }
      }),
      roughness: 1,
    }),
  )
  ash.rotation.x = -Math.PI / 2
  ash.position.y = 0.0125
  g.add(ash)
  for (const [x, z, ry, tilt] of [[-0.012, 0.004, 0.4, 0.18], [0.014, -0.01, 2.2, 0.12]]) {
    const butt = cigarette(0.05, true)
    butt.rotation.set(Math.PI / 2 - tilt, ry, 0)
    butt.position.set(x, 0.017, z)
    g.add(butt)
  }
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true))
  return g
}

/** Лежит на столе от точки a к точке b. */
function lay(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  o.position.copy(a)
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  return o
}

export const bad: RoomDef = {
  w: 540,
  h: 960,
  vfov: 50,
  cam: [0, 1.3, 0.6],
  look: [0, -0.114, -0.814],
  tint: [0.95, 0.86, 1.06],
  build(scene, ctx) {
    const load = (f: string) => {
      const t = ctx.loader.load(TEX + f)
      t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    // столешница и бильярдный стол позади
    // столешница стоит наискось: дальний край по кадру — от (−0,22; −0,02) вправо к нам, доски вдоль него
    const table = new THREE.Group()
    table.position.set(-0.217, 0, -0.018)
    table.rotation.y = Math.atan2(-0.5, 0.866)
    table.add(block(3, 0.05, 1.6, mat({ map: planks() }), 0.6, T - 0.05, 0.8))
    scene.add(table)
    // бильярдный стол позади, тоже наискось; сукно ниже столешницы (так сходится с кадром)
    const pool = new THREE.Group()
    pool.position.set(-0.313, 0, -0.673)
    pool.rotation.y = Math.atan2(-0.668, 0.744)
    pool.add(block(3, 0.55, 2, mat({ color: 0x0e5a4c }), 0.5, 0, -1.0)) // сукно
    pool.add(block(3, 0.07, 0.1, mat({ color: 0x5a2014 }), 0.5, 0.55, 0.0)) // борт
    scene.add(pool)
    ctx.item(pool, tr('Бильярд'), [{ label: tr('Сыграть партию'), say: tr('Шар в лузу — и минус одна сигарета.') }])
    const wall = plane(6, 3, mat({ color: 0x1a1418 }))
    wall.position.set(0, 1.4, -2.3)
    scene.add(wall)
    const cue = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 1.6, 8), mat({ color: 0x6a4024 }))
    cue.position.set(-0.32, 1.15, -0.9)
    cue.rotation.z = 0.35
    scene.add(cue)
    // шары на сукне — лучами кадра; живут в системе стола: нажал на стол — биток бьёт в ближний шар, все разлетаются
    const start: [number, number, number][] = [[-0.02, -0.645, 0xe8a020], [-0.011, -0.62, 0x2040c0], [0.097, -0.558, 0xe8c840], [0.135, -0.558, 0x101010], [0.174, -0.558, 0xc81820], [0.295, -0.546, 0xf4f4f0]]
    const BR = 0.022
    pool.updateMatrixWorld()
    const balls = start.map(([x, z, c]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(BR, 20, 14), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, clearcoat: 1 }))
      m.castShadow = true
      m.position.copy(pool.worldToLocal(new THREE.Vector3(x, 0.572, z)))
      pool.add(m)
      return { m, v: new THREE.Vector2() }
    })
    const cueBall = balls[balls.length - 1]
    const strike = () => {
      const others = balls.filter((b) => b !== cueBall)
      const target = others.reduce((a, b) => (b.m.position.distanceTo(cueBall.m.position) < a.m.position.distanceTo(cueBall.m.position) ? b : a))
      const dir = new THREE.Vector2(target.m.position.x - cueBall.m.position.x, target.m.position.z - cueBall.m.position.z).normalize()
      dir.rotateAround(new THREE.Vector2(), (rnd() - 0.5) * 0.08) // чуть мимо центра — разлёт не одинаковый
      cueBall.v.copy(dir.multiplyScalar(2.4))
    }
    const roll = (dt: number) => {
      const steps = 4
      const h = dt / steps
      for (let n = 0; n < steps; n++) {
        for (const b of balls) {
          b.m.position.x += b.v.x * h
          b.m.position.z += b.v.y * h
          // борта: сукно по x −0,9…1,9, по z −1,74…−0,26 (внутри бортов стола); радиус — с учётом масштаба шара
          const r = BR * b.m.scale.x
          if (b.m.position.x < -0.9 + r || b.m.position.x > 1.9 - r) {
            b.v.x *= -0.8
            b.m.position.x = THREE.MathUtils.clamp(b.m.position.x, -0.9 + r, 1.9 - r)
          }
          if (b.m.position.z < -1.74 + r || b.m.position.z > -0.26 - r) {
            b.v.y *= -0.8
            b.m.position.z = THREE.MathUtils.clamp(b.m.position.z, -1.74 + r, -0.26 - r)
          }
        }
        // упругие столкновения шаров одной массы
        for (let i = 0; i < balls.length; i++)
          for (let j = i + 1; j < balls.length; j++) {
            const a = balls[i]
            const b = balls[j]
            const dx = b.m.position.x - a.m.position.x
            const dz = b.m.position.z - a.m.position.z
            const d = Math.hypot(dx, dz)
            const rr = BR * (a.m.scale.x + b.m.scale.x) // сумма радиусов — шары бывают увеличены
            if (d >= rr || d === 0) continue
            const nx = dx / d
            const nz = dz / d
            const push = (rr - d) / 2
            a.m.position.x -= nx * push
            a.m.position.z -= nz * push
            b.m.position.x += nx * push
            b.m.position.z += nz * push
            const rel = (a.v.x - b.v.x) * nx + (a.v.y - b.v.y) * nz
            if (rel <= 0) continue
            a.v.x -= rel * nx * 0.96
            a.v.y -= rel * nz * 0.96
            b.v.x += rel * nx * 0.96
            b.v.y += rel * nz * 0.96
          }
      }
      for (const b of balls) {
        const sp = b.v.length()
        if (sp < 0.01) {
          b.v.set(0, 0)
          continue
        }
        b.v.multiplyScalar(Math.max(0, sp - 0.7 * dt) / sp) // сукно тормозит
        // катится, а не скользит
        const axis = new THREE.Vector3(b.v.y, 0, -b.v.x).normalize().applyQuaternion(pool.quaternion)
        b.m.rotateOnWorldAxis(axis, (sp * dt) / BR)
      }
    }
    // банки Modelo
    const label = load('modelo.png')
    for (const [x, z, ry] of [[-0.111, 0.039, 0.4], [0.0, 0.115, 0]]) {
      const c = can(label)
      c.position.set(x, T, z)
      c.rotation.y = ry
      scene.add(c)
      ctx.spin(c, { idle: 0.35, sway: 0.25, tilt: 0.03, float: 0.01 })
      ctx.item(c, 'Modelo', [{ label: tr('Выпить воды вместо'), go: 'water' }])
    }
    // пепельница: восьмиугольное стекло, в ней окурки; парит и крутится
    const ash = ashtray()
    ash.position.set(-0.068, T + 0.001, 0.206)
    scene.add(ash)
    ctx.spin(ash, { idle: 0.3, sway: 0.25, tilt: 0.04, float: 0.01 })
    ctx.item(ash, tr('Пепельница'), [{ label: tr('Вытряхнуть'), say: tr('Чисто. Пусть так и останется.') }])
    // пачка Marlboro лежит: лицо — по углам кадра
    const corners = [[0.003, 0.138], [0.146, 0.086], [0.176, 0.182], [0.037, 0.247]].map(([x, z]) => new THREE.Vector3(x, T + 0.03, z))
    const c = corners.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(0.25)
    const ax = corners[1].clone().sub(corners[0])
    const L = ax.length()
    const Wd = corners[0].distanceTo(corners[3])
    const white = std({ color: 0xf4f2f0, roughness: 0.5 })
    const side = canvasTex(64, 16, (g) => {
      g.fillStyle = '#f4f2f0'
      g.fillRect(0, 0, 64, 16)
      g.fillStyle = '#c81820'
      g.fillRect(0, 0, 64, 5)
      g.fillStyle = '#1a1a1a'
      g.font = 'bold 8px Arial'
      g.fillText('Marlboro', 14, 14)
    })
    const sideM = std({ map: side, roughness: 0.5 })
    const pack = new THREE.Mesh(new RoundedBoxGeometry(L, 0.03, Wd, 2, 0.003), [sideM, sideM, std({ map: load('marlboro.png'), roughness: 0.45, emissive: 0x202020 }), white, sideM, sideM])
    pack.castShadow = true
    // лицо из кадра — верх коробки; крышка — тонкая линия у дальнего края
    const lid = block(L * 1.002, 0.0012, 0.0015, std({ color: 0xb8b4b0 }), 0, 0.009, -Wd * 0.22)
    const box = new THREE.Group()
    box.add(pack, lid)
    box.position.set(c.x, T + 0.016, c.z)
    box.rotation.y = Math.atan2(-ax.z, ax.x)
    scene.add(box)
    ctx.spin(box, { idle: 0.3, sway: 0.2, tilt: 0.04, float: 0.012 })
    ctx.item(box, 'Marlboro', [{ label: tr('Полезные привычки'), go: 'habits' }])
    // сигарета на столе
    scene.add(lay(cigarette(0.12), new THREE.Vector3(0.05, T + 0.007, 0.341), new THREE.Vector3(0.144, T + 0.007, 0.275)))

    // свет: тёплая лампа над столом, тёмный зал
    scene.add(new THREE.HemisphereLight(0xb0a0c8, 0x2a1a10, 0.8))
    const lamp = softPoint(0xfff0d8, 2.6, 4, 1.2, 10)
    lamp.position.set(0.25, 1.6, 0.4)
    scene.add(lamp)
    let last = 0
    return {
      tick: (t) => {
        roll(Math.min(0.05, last ? t - last : 0))
        last = t
      },
      tap: (hit) => {
        for (let o = hit; o; o = o.parent)
          if (o === pool) {
            strike() // удар кием — шары разлетаются по сукну
            return true
          }
        return false
      },
    }
  },
}
