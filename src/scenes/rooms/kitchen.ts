import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { block, checkerTex, padTex, glb, graniteTex, mat, paint, plane, softPoint, std, woodTex, type RoomAction, type RoomCtx, type RoomDef, type RoomLive } from './kit'
import { MW_OPEN, microwave, type MwLive } from './micro'
import { microSfx, sfx } from '../../hud/sfx'
import { pillDrum } from './pills'
import { PILL_BOTTLES, realModel, realModelAnim } from './models'
import { fridgeNow, pickFridge } from './fridgeBus'
import { modelFor } from '../packModels'

// Кухня из кадра холодильника (fridge-empty.jpg, 561×900): смотрим сверху-спереди на открытый холодильник
// между двумя тумбами с гранитной столешницей; лиловая стена, шахматный пол, внутри холодильника — белый свет.
// Пол y = 0, задняя стена z = 0, метры.

const FR = { x: 0, w: 0.763, d: 0.631, h: 1.8, freezer: 0.473 } // холодильник у стены; пропорции — из подгонки по кадру
const COUNTER = { h: 0.9, d: 0.62 }

/** Тумба с дверцами и столешницей: от x0 до x1 вдоль стены. */
function counter(x0: number, x1: number, doors: number, wood: THREE.Material, top: THREE.Material) {
  const g = new THREE.Group()
  const w = x1 - x0
  const cx = (x0 + x1) / 2
  g.add(block(w, 0.1, COUNTER.d - 0.06, mat({ color: 0x1a1210 }), cx, 0, COUNTER.d / 2 - 0.03)) // цоколь
  g.add(block(w, COUNTER.h - 0.14, COUNTER.d - 0.02, wood, cx, 0.1, COUNTER.d / 2 - 0.01))
  g.add(block(w + 0.03, 0.04, COUNTER.d + 0.03, top, cx, COUNTER.h - 0.04, COUNTER.d / 2)) // гранит
  // дверцы-филёнки: рамка и утопленная панель, ручки-скобы
  const dw = w / doors
  for (let i = 0; i < doors; i++) {
    const x = x0 + dw * (i + 0.5)
    const z = COUNTER.d
    g.add(block(dw - 0.02, COUNTER.h - 0.22, 0.02, wood, x, 0.13, z)) // рамка двери
    const panel = block(dw - 0.12, COUNTER.h - 0.36, 0.012, mat({ color: 0x5a2c18 }), x, 0.2, z + 0.012)
    g.add(panel)
    const hx = x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05)
    g.add(block(0.012, 0.12, 0.02, std({ color: 0xb8b4c8, metalness: 0.7, roughness: 0.3 }), hx, COUNTER.h - 0.34, z + 0.03))
  }
  return g
}

function fridge() {
  const g = new THREE.Group()
  const white = std({ color: 0xeeeef0, roughness: 0.32, metalness: 0.05 }) // эмаль с бликом
  const gasket = std({ color: 0x8a8a96, roughness: 0.7 })
  const rounded = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.02) => {
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m)
    b.position.set(x, y + h / 2, z)
    b.castShadow = true
    b.receiveShadow = true
    return b
  }
  const inside = mat({ color: 0xf4f4fa, emissive: 0x5a5c70 }) // камера светится ровно изнутри, как в кадре
  const { w, d, h, freezer } = FR
  const t = 0.04 // толщина стенок
  const lowH = h - freezer
  // корпус: боковины, низ, перегородка, задняя стенка — внутри видно
  g.add(block(t, lowH, d, white, -w / 2 + t / 2, 0, d / 2))
  g.add(block(t, lowH, d, white, w / 2 - t / 2, 0, d / 2))
  g.add(block(w, 0.08, d, white, 0, 0, d / 2))
  g.add(block(w, t, d, white, 0, lowH - t, d / 2))
  g.add(block(w - 2 * t, lowH - 0.1, t, inside, 0, 0.08, t / 2))
  // изнанка камеры светлая — отдельные тонкие плоскости
  const lin = (wd: number, ht: number, x: number, y: number, z: number, ry: number) => {
    const p = plane(wd, ht, inside)
    p.position.set(x, y, z)
    p.rotation.y = ry
    g.add(p)
  }
  lin(d - t, lowH - 0.12, -w / 2 + t + 0.001, 0.08 + (lowH - 0.12) / 2, d / 2, Math.PI / 2)
  lin(d - t, lowH - 0.12, w / 2 - t - 0.001, 0.08 + (lowH - 0.12) / 2, d / 2, -Math.PI / 2)
  // решётчатые полки: рамка и прутья
  const wire = std({ color: 0xdadce8, metalness: 0.5, roughness: 0.4 })
  // сверху — сплошная белая полка, ниже две решётки, как в кадре
  g.add(block(w - 2 * t, 0.02, d - 0.06, inside, 0, 0.97, d / 2 - 0.01)) // высоты полок — по кадру
  for (const y of [0.37, 0.68]) {
    const frame = new THREE.Group()
    frame.add(block(w - 2 * t, 0.012, 0.012, wire, 0, y, d - 0.04))
    frame.add(block(w - 2 * t, 0.012, 0.012, wire, 0, y, 0.06))
    for (let i = 0; i <= 14; i++) frame.add(block(0.006, 0.006, d - 0.1, wire, -w / 2 + t + 0.02 + ((w - 2 * t - 0.04) * i) / 14, y + 0.003, d / 2 - 0.01))
    g.add(frame)
  }
  // на средней решётке, как в кадре, — пара светлых упаковок
  g.add(block(0.16, 0.03, 0.12, mat({ color: 0xf2e8f0, emissive: 0x302830 }), -0.14, 0.69, d / 2))
  g.add(block(0.12, 0.025, 0.1, mat({ color: 0xf0a8c8, emissive: 0x301020 }), 0.04, 0.69, d / 2 + 0.04))
  // ящик для овощей внизу
  g.add(rounded(w - 2 * t - 0.02, 0.2, d - 0.08, std({ color: 0xdfe6f2, roughness: 0.15, transparent: true, opacity: 0.7 }), 0, 0.08, d / 2, 0.012))
  g.add(block(w - 2 * t - 0.1, 0.03, 0.02, std({ color: 0xc8d0de, roughness: 0.3 }), 0, 0.22, d - 0.03)) // ручка-выемка ящика
  // морозилка: закрытая дверь с круглой выемкой-ручкой
  g.add(block(w, freezer, d - 0.04, white, 0, lowH, (d - 0.04) / 2))
  g.add(rounded(w, freezer - 0.02, 0.06, std({ color: 0xe4e3ec, roughness: 0.3 }), 0, lowH + 0.012, d + 0.01, 0.025))
  g.add(block(w - 0.01, 0.012, 0.02, gasket, 0, lowH + 0.002, d - 0.005)) // резиновый уплотнитель между дверями
  const dimple = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), mat({ color: 0x8a8898 }))
  dimple.position.set(0, lowH + freezer * 0.6, d + 0.031)
  g.add(dimple)
  // вертикальная ручка морозилки слева
  g.add(block(0.025, freezer * 0.62, 0.03, mat({ color: 0x9a98a8 }), -w / 2 + 0.06, lowH + freezer * 0.18, d + 0.045))
  // дверь камеры: на петлях справа, открыта к нам почти под прямым углом
  const hinge = new THREE.Group()
  hinge.position.set(w / 2, 0.02, d)
  const door = rounded(w, lowH - 0.04, 0.07, white, -w / 2, 0, 0.035, 0.025) // закрытая — слева от петли, перекрывает проём
  hinge.add(door)
  hinge.rotation.y = (90.8 * Math.PI) / 180 // распахнута к камере под прямым углом, как в кадре
  // изнанка двери: серый уплотнитель по краю, светлая вкладыш-панель, полочки с бортиками для бутылок
  const H = lowH - 0.04
  door.add(block(w - 0.03, H - 0.03, 0.012, gasket, 0, -(H - 0.03) / 2, -0.04))
  // изнанка двери не светится сама, как камера, и чуть серее: лампа холодильника бьёт в неё в упор — была белым пятном
  const doorInside = mat({ color: 0xb4b7c6 })
  door.add(block(w - 0.09, H - 0.09, 0.03, doorInside, 0, -(H - 0.09) / 2, -0.06))
  for (const y of [-0.42, -0.08, 0.26]) {
    door.add(block(w - 0.12, 0.012, 0.09, doorInside, 0, y, -0.11)) // дно полочки
    door.add(block(w - 0.12, 0.06, 0.008, std({ color: 0xe8ecf4, roughness: 0.2, transparent: true, opacity: 0.8 }), 0, y, -0.155)) // прозрачный бортик
  }
  // вертикальная ручка на двери снаружи
  door.add(rounded(0.024, H * 0.45, 0.035, std({ color: 0xb8b6c4, metalness: 0.4, roughness: 0.3 }), -w / 2 + 0.05, -H * 0.1, 0.05, 0.01))
  g.add(hinge)
  // лампочка в камере — плафон под верхней полкой
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: 0xf8faff }))
  bulb.position.set(w / 2 - t - 0.06, 0.94, 0.1)
  g.add(bulb)
  // решётка вентиляции внизу
  for (let i = 0; i < 6; i++) g.add(block(w - 0.1, 0.008, 0.01, std({ color: 0x3a3a44 }), 0, 0.012 + i * 0.011, d + 0.002))
  g.position.x = FR.x
  return g
}

/** Объёмные стрелки листания по бокам холодильника: бледно-лиловые, под свет кухни, со светлой фаской; мягко светятся, пульсируют и тянутся наружу —
 *  видно, что их нажимают. */
function arrows() {
  const g = new THREE.Group()
  // скруглённый треугольник остриём вправо, с толщиной и фаской
  const sh = new THREE.Shape()
  const P = [[0.075, 0], [-0.045, 0.075], [-0.045, -0.075]].map(([x, y]) => new THREE.Vector2(x, y))
  P.forEach((p, i) => {
    const from = p.clone().lerp(P[(i + 2) % 3], 0.16)
    const to = p.clone().lerp(P[(i + 1) % 3], 0.16)
    if (i) sh.lineTo(from.x, from.y)
    else sh.moveTo(from.x, from.y)
    sh.quadraticCurveTo(p.x, p.y, to.x, to.y)
  })
  sh.closePath()
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.016, bevelSegments: 4, curveSegments: 6 })
  geo.translate(0, 0, -0.015)
  const m = std({ color: 0xb9acd8, metalness: 0.1, roughness: 0.4, emissive: 0x6c5ca8 })
  const edge = std({ color: 0xf1ecff, metalness: 0.1, roughness: 0.25, emissive: 0x9a8cc8 }) // фаска светлее — читается толщина
  // ореол вокруг стрелки
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32)
  gr.addColorStop(0, 'rgba(200,186,255,0.6)')
  gr.addColorStop(0.4, 'rgba(160,140,235,0.22)')
  gr.addColorStop(1, 'rgba(130,110,220,0)')
  x.fillStyle = gr
  x.fillRect(0, 0, 64, 64)
  const halo = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const area = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  const movers: [THREE.Object3D, number][] = []
  for (const s of [-1, 1]) {
    const a = new THREE.Group()
    a.userData.arrow = s // −1 — влево, 1 — вправо: листают виды кухни
    a.position.set(s < 0 ? -0.72 : 0.621, s < 0 ? 0.78 : 0.751, s < 0 ? 1.45 : 1.452) // по бокам, за краями холодильника — не ложатся на полки с продуктами
    const body = new THREE.Mesh(geo, [m, edge])
    body.rotation.set(-0.25, s < 0 ? Math.PI - 0.5 : 0.5, 0) // вполоборота — видны толщина и фаска
    body.castShadow = true
    const glow = new THREE.Sprite(halo)
    glow.scale.setScalar(0.4)
    glow.position.z = -0.05
    glow.raycast = () => {} // нажимается сама стрелка с запасом (area), а не весь ореол
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), area)
    hit.position.z = 0.05
    hit.userData.noAO = true
    a.add(glow, body, hit)
    movers.push([body, s])
    g.add(a)
  }
  g.position.set(-0.0595, 0.1385, 0.006) // пара стрелок выше и левее — расстановка хозяйки
  g.scale.setScalar(1.041)
  g.userData.tick = (t: number) => {
    const k = 0.5 + 0.5 * Math.sin(t * 3.4)
    m.emissiveIntensity = 0.2 + 0.5 * k
    edge.emissiveIntensity = 0.3 + 0.6 * k
    halo.opacity = 0.25 + 0.55 * k
    for (const [o, s] of movers) o.position.x = s * 0.018 * k
  }
  return g
}

const PILL_NUDGE: [string, string, [number, number, number]][] = [
  ['b1228c14949646a598d3b84b7a5067befbx', 'RootNode', [228.5719, -94.2729, 43.9589]],
  ['PillBottlefbx', 'RootNode', [-115.2533, -94.3438, 217.0163]],
  ['pillobjcleanermaterialmergergles', 'Object_2', [2.9571, 0.3266, -3.1037]],
]

// стрелки у холодильника листают виды одной кухни по кругу слева направо: вода — холодильник — микроволновка — аптечка
const KITCHEN_VIEWS = ['water', 'eat', 'micro', 'pills'] as const
// общий план микроволновки и аптечки — выставлен хозяйкой в превью
const KITCHEN_WIDE = { pos: [0.021, 1.599, 4.303], look: [1.111, 1.279, 1.526] }

type Mode = 'eat' | 'water' | 'micro' | 'pills'

/** Шкафчик-аптечка на стене: белый корпус, полки с янтарными баночками, зеркальная дверца с красным крестом. */
/** Аптечка (Old Medicine Cabinet — jimthekiwifruit, CC BY): задняя стенка в z = 0, низ y = 0; дверца открыта. */
function medicineCabinet() {
  const g = new THREE.Group()
  const H = 0.55
  void realModelAnim('kitchen/med_cabinet.glb', H).then(({ holder, clips }) => {
    const box = new THREE.Box3().setFromObject(holder)
    holder.position.z = -box.min.z // задняя стенка — к стене
    holder.getObjectByName('MedicineCabinet_01')?.position.set(10.5454, 0.9525, 0.9517) // корпус чуть сдвинут — расстановка хозяйки
    holder.getObjectByName('MedicineCabinet_01_Material_0')?.position.set(0.0035, -0.0003, -0.0023)
    g.add(holder)
    if (clips[0]) {
      // дверца открыта: анимация модели — открывание, берём её последний кадр
      const mixer = new THREE.AnimationMixer(holder.children[0])
      const act = mixer.clipAction(clips[0])
      act.play()
      mixer.setTime(clips[0].duration - 0.001)
    }
    // баночки на полках — как их разложила хозяйка в превью (scripts/mover.js)
    const D = box.max.z - box.min.z
    const SPOTS: [number, number][] = [[-0.074, 0.09], [0.173, 0.093], [0.165, 0.427]] // (x, y) по PILL_BOTTLES
    PILL_BOTTLES.forEach((file, i) =>
      void realModel(file, i % 2 ? 0.085 : 0.1).then((m) => {
        m.position.set(SPOTS[i][0], SPOTS[i][1], D * 0.45)
        m.rotation.y = 0.4 - i * 0.3
        // баночки внутри своих моделей подвинуты хозяйкой в превью
        for (const [model, node, p] of PILL_NUDGE) m.getObjectByName(model)?.getObjectByName(node)?.position.set(...p)
        g.add(m)
      }),
    )
  })
  return g
}

/** Уголок с водой: большая бутыль на подставке с краником, стакан воды, три бутылочки Yakult.
 *  Расстановка — хозяйкой в превью (scripts/mover.js); бутыль светится неоном, как аквариум, внутри поднимаются пузырьки. */
function waterCorner() {
  const g = new THREE.Group()
  const bubbles: THREE.Mesh[] = []
  // кулер с бутылью (Water Dispenser — dmytronikonov, CC BY), настольный — по высоте тумбе под стать
  void realModel('kitchen/water_cooler.glb', 0.55).then((m) => {
    m.getObjectByName('RootNode')?.position.set(14.469, 0, 13.7787)
    const bottle = m.getObjectByName('Bottle')
    bottle?.position.set(0, 395.0756, 0)
    bottle?.scale.setScalar(2.1091)
    const glassPart = m.getObjectByName('Bottle_1_0') as THREE.Mesh | undefined
    glassPart?.position.set(0.0441, 20.7157, 38.1087)
    glassPart?.scale.setScalar(0.8613)
    g.add(m)
    if (!glassPart) return
    // бутыль — полупрозрачная вода с лёгким голубым свечением изнутри
    glassPart.material = new THREE.MeshStandardMaterial({ color: 0x6a8ec0, transparent: true, opacity: 0.38, roughness: 0.25, emissive: 0x2a70b0, emissiveIntensity: 0.07, depthWrite: false }) // приглушённая, в тон сиреневой кухне
    glassPart.renderOrder = 2
    g.updateWorldMatrix(true, true)
    const box = new THREE.Box3().setFromObject(glassPart)
    const inv = g.matrixWorld.clone().invert()
    box.applyMatrix4(inv) // в координатах уголка
    const c = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const glow = new THREE.PointLight(0x30c8ff, 0.15, 0.45, 2) // слабый голубой отсвет на стену — выше бутыли, кулер под ней не заливает
    glow.position.set(c.x, box.max.y + 0.05, c.z - size.z * 0.4)
    g.add(glow)
    // пузырьки: всплывают снизу вверх, каждый со своей скоростью; сверху — снова вниз
    const bub = new THREE.MeshBasicMaterial({ color: 0xc8e0f0, transparent: true, opacity: 0.4 })
    const geo = new THREE.SphereGeometry(1, 8, 6)
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(geo, bub)
      b.scale.setScalar(0.003 + Math.random() * 0.004)
      b.renderOrder = 3
      b.userData = { x: c.x + (Math.random() - 0.5) * size.x * 0.4, z: c.z + (Math.random() - 0.5) * size.z * 0.4, y0: box.min.y + size.y * 0.3, h: size.y * 0.55, v: 0.05 + Math.random() * 0.07, p: Math.random(), w: Math.random() * 6 }
      bubbles.push(b)
      g.add(b)
    }
  })
  // стакан воды: тонкое прозрачное стекло с бликом на ободке, вода почти бесцветная — лишь холодный оттенок и
  // светлая гладь сверху, как у настоящей воды (не светящаяся голубая)
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xf2f8ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false })
  const glass = new THREE.Group()
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.105, 24, 1, true), glassMat)
  wall.position.y = 0.0525
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0016, 6, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 0.1, emissive: 0x8090a8, emissiveIntensity: 0.25 }))
  rim.rotation.x = Math.PI / 2
  rim.position.y = 0.105
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 24), glassMat)
  bottom.position.y = 0.004
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0295, 0.07, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfdcec, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, emissive: 0x1a3040, emissiveIntensity: 0.15, side: THREE.DoubleSide, depthWrite: false }))
  water.position.y = 0.043
  water.renderOrder = 1
  const surface = new THREE.Mesh(new THREE.CircleGeometry(0.0333, 24), new THREE.MeshStandardMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.45, roughness: 0.02, metalness: 0.3, emissive: 0x405868, emissiveIntensity: 0.2, depthWrite: false }))
  surface.rotation.x = -Math.PI / 2
  surface.position.y = 0.078
  surface.renderOrder = 1
  water.add(surface)
  surface.position.y -= water.position.y
  wall.renderOrder = 2
  glass.add(bottom, water, wall, rim)
  glass.position.set(0.1307, 0, 0.0853)
  g.add(glass)
  // бутылочки Yakult (Yakult but free — BimiLike3d, CC BY); узлы внутри моделей сдвинуты хозяйкой в превью
  const yak: [number, number, number, [number, number, number], number, number][] = [
    [0.42, 0.05, 0.4, [-7.5114, 0, -2.1215], 0, 0],
    [0.5, 0.0, -0.3, [-1.821, 0, 1.2844], 0, -0.0162],
    [0.47, 0.13, 1.1, [-7.5635, 0, -3.9515], -0.72, 0],
  ]
  // у модели бутылочка рыже-коричневая, а настоящая — молочно-белый полупрозрачный пластик с красной надписью:
  // фон текстуры перекрашивается в молочный, красное остаётся (одна перекрашенная текстура на все бутылочки)
  let milkMap: THREE.Texture | null = null
  const milky = (bottle: THREE.Mesh) => {
    const mat = (bottle.material as THREE.MeshStandardMaterial).clone()
    const src = mat.map?.image as CanvasImageSource & { width: number; height: number } | undefined
    if (!milkMap && src) {
      const cv = document.createElement('canvas')
      cv.width = src.width
      cv.height = src.height
      const c2 = cv.getContext('2d')!
      c2.drawImage(src, 0, 0)
      const px = c2.getImageData(0, 0, cv.width, cv.height)
      const d = px.data
      for (let i = 0; i < d.length; i += 4) {
        const red = d[i] - Math.max(d[i + 1], d[i + 2]) // насколько пиксель «красный» (надпись), а не рыжий фон
        const k = THREE.MathUtils.clamp((red - 90) / 50, 0, 1) // 0 — фон, 1 — надпись
        d[i] = d[i] * k + 246 * (1 - k)
        d[i + 1] = d[i + 1] * k + 240 * (1 - k)
        d[i + 2] = d[i + 2] * k + 226 * (1 - k)
      }
      c2.putImageData(px, 0, 0)
      milkMap = new THREE.CanvasTexture(cv)
      milkMap.colorSpace = THREE.SRGBColorSpace
      milkMap.flipY = mat.map!.flipY
    }
    if (milkMap) mat.map = milkMap
    mat.roughness = 0.4
    bottle.material = mat
  }
  // каждая — в своей группе сразу (модель догрузится): по ней можно подлететь и покрутить пальцем
  const yakults: THREE.Group[] = []
  for (const [x, z, r, node, nodeRot, dy] of yak) {
    const y = new THREE.Group()
    y.position.set(x, 0, z)
    y.rotation.y = r
    g.add(y)
    yakults.push(y)
    void realModel('kitchen/yakult.glb', 0.11).then((m) => {
      const root = m.getObjectByName('RootNode')
      root?.position.set(...node)
      if (root) root.rotation.y = nodeRot
      const bottle = m.getObjectByName('Yakult_Bottle_0') as THREE.Mesh | undefined
      if (bottle) bottle.position.y += dy
      if (bottle) milky(bottle)
      y.add(m)
    })
  }
  g.userData.yakults = yakults
  g.userData.tick = (t: number) => {
    for (const b of bubbles) {
      const u = b.userData
      const k = (u.p + t * u.v) % 1
      b.position.set(u.x + Math.sin(t * 3 + u.w) * 0.003, u.y0 + k * u.h, u.z) // только внутри бутыли: выше горлышка и ниже донышка
    }
  }
  return g
}

function buildKitchen(scene: THREE.Scene, ctx: RoomCtx, mode0: Mode) {
    let mode = mode0 // зона кухни; меняется без пересборки (setMode) — камера перелетает
    const wall = mat({ map: paint('#8a80b8', 0.08, [3, 3]) })
    const wood = mat({ map: woodTex('#6a3418', [1, 2]) })
    const granite = mat({ map: graniteTex([4, 2]) })
    // стены и пол
    const back = plane(8, 4, wall)
    back.position.set(0, 2, 0)
    scene.add(back)
    const left = plane(6, 4, mat({ map: paint('#4a4660', 0.06, [2, 2]) }))
    left.rotation.y = Math.PI / 2
    left.position.set(-1.6, 2, 3)
    scene.add(left)
    const floor = plane(8, 8, mat({ map: checkerTex('#d4d0dc', '#3e3c48', [16, 16]) }))
    floor.rotation.set(-Math.PI / 2, 0, Math.PI / 4) // плитка уложена по диагонали, как в кадре
    floor.position.set(0, 0, 4)
    scene.add(floor)
    // тумбы слева и справа от холодильника, холодильник между ними
    const cl = counter(-1.6, FR.x - FR.w / 2 - 0.02, 2, wood, granite)
    const cr = counter(FR.x + FR.w / 2 + 0.02, 2.2, 3, wood, granite)
    cr.position.set(0.0222, 0.0108, 0) // правая тумба чуть сдвинута — расстановка хозяйки
    const fr = fridge()
    fr.position.y = 0.05 // холодильник чуть приподнят — расстановка хозяйки
    cl.position.set(0.006, 0, 0.026) // левая тумба чуть сдвинута — расстановка хозяйки
    scene.add(cl, cr, fr)
    ctx.item(fr, tr('Холодильник'), [{ label: tr('Что поесть'), go: 'eat' }, { label: tr('В магазин'), go: 'store' }])
    cl.userData.view = { pos: [-0.677, 1.844, 2.951], look: [-0.608, 1.116, 0.041] } // тумба с кулером — тот же ракурс хозяйки, что у воды
    ctx.item(cl, tr('Тумба'), [{ label: tr('Заглянуть внутрь'), say: tr('Тут только кастрюли и пакет с пакетами.') }])

    // на правой тумбе — микроволновка с лапшой на поддоне
    const T = COUNTER.h
    // лапша стоит в открытой микроволновке на поддоне; нажали на микроволновку → дверца закрывается, свет в камере и таймер, стакан крутится →
    // дверца открывается, стакан плавно выезжает вперёд и опускается на столешницу, над ним — ✕ «съесть» →
    // съели — на поддоне новый стакан. Расстановка и ракурс подлёта — хозяйкой в превью
    const HEAT = 8
    const PRESS = 2.1 // дверца закрылась (0.7 с), набрали время на кнопках — и загудело
    const BEEP = 1.15 // три сигнала готовности, потом открывается дверца
    let heatFor = HEAT
    let own = false // греем своё (вписанное в строку): готово — съедается само
    const noodle = new THREE.Group()
    const eatAct = { label: tr('Съесть лапшу'), say: tr('М-м, горячая лапша!') }
    ctx.item(noodle, tr('Лапша'), [], undefined, 'hidden') // раньше микроволновки: стакан — свой подлёт, без меню; готовый съедают нажатием
    let mwLive: MwLive | undefined
    const mw = microwave({ shift: [27.8836, -13.4982, 0], live: (l) => (mwLive = l) })
    mw.position.set(1.2143, T, 0.3957)
    mw.rotation.y = -0.33
    scene.add(mw)
    const HEAT_VIEW = { pos: [0.526, 1.599, 3.051], look: [1.619, 1.188, 0.288] } // ракурс хозяйки на подогрев
    noodle.userData.view = HEAT_VIEW // нажатие по стакану — в ракурс подогрева, не вплотную к нему
    // в общем плане микроволновки нажатие по ней сразу греет лапшу — без меню; из других зон нажатие — перелёт к ней
    ctx.item(mw, tr('Микроволновка'), [], undefined, 'hidden')
    mw.add(noodle)
    noodle.visible = false // до загрузки микроволновки — не знаем, где поддон
    void glb('food/cupnoodles.glb', 0.17).then((cup) => {
      cup.scale.setScalar(0.9143)
      noodle.add(cup)
    })
    // ✕ над готовой лапшой — как кнопка PS2: серый шарик с голубым крестиком
    const xTex = padTex('#9aa6ff', 'x')
    const xMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: xTex, depthTest: false, transparent: true }))
    xMark.scale.setScalar(0.075)
    xMark.renderOrder = 10
    xMark.visible = false
    noodle.add(xMark)
    // ○ над микроволновкой (зелёный, как кнопка PS2): пока лапша ждёт — нажми, чтобы разогреть
    const start = new THREE.Sprite(new THREE.SpriteMaterial({ map: padTex('#3fd08a', 'o'), depthTest: false, transparent: true }))
    start.scale.setScalar(0.07)
    start.renderOrder = 10
    start.visible = false
    mw.add(start)
    let phase: 'idle' | 'close' | 'heat' | 'out' | 'ready' | 'eat' = 'idle'
    let fresh = false // новый стакан после съеденного — появляется, а не стоит сразу
    let opened = false // щелчок открытия уже был
    let t0 = -1
    const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k))
    // подогрев начинается, только когда в общем плане нажали на саму микроволновку
    const mwTitle = tr('Микроволновка')
    const onFocus = (e: Event) => {
      if (mode === 'micro' && (e as CustomEvent<{ title: string } | null>).detail?.title === mwTitle && phase === 'idle') (phase = 'close'), (t0 = -1)
    }
    const onEat = (e: Event) => {
      if ((e as CustomEvent<RoomAction>).detail?.label === eatAct.label && phase === 'ready') (phase = 'eat'), (t0 = -1)
    }
    const onOwn = () => {
      own = true
      if (phase === 'idle') (phase = 'close'), (t0 = -1), (heatFor = 5)
    }
    window.addEventListener('micro-heat', onOwn)
    window.addEventListener('room-focus', onFocus)
    window.addEventListener('room-action', onEat)
    // готовую лапшу съедают сразу нажатием по стакану или ✕ над ним — без меню
    const noodleTap = (hit: THREE.Object3D | null) => {
      if (phase !== 'ready') return false
      for (let o = hit; o; o = o.parent) {
        if (o !== noodle) continue
        sfx.select()
        window.dispatchEvent(new CustomEvent('room-action', { detail: eatAct }))
        return true
      }
      return false
    }
    const mwTick = (t: number) => {
      const l = mwLive
      if (!l) return
      if (t0 < 0) {
        t0 = t
        if (phase === 'close') microSfx.shut(0.58), microSfx.keys(1.05)
      }
      const k = t - t0
      const go = (p: typeof phase) => ((phase = p), (t0 = t))
      const cupIn = l.inside
      const front = new THREE.Vector3(cupIn.x, cupIn.y, l.front + 0.1) // перед дверным проёмом, на высоте поддона
      const out = new THREE.Vector3(cupIn.x, 0.01, l.front + 0.12) // на столешнице
      noodle.visible = true
      xMark.visible = phase === 'ready'
      start.visible = mode === 'micro' && phase === 'idle'
      start.position.set(cupIn.x, 0.4 + 0.012 * Math.sin(t * 3), cupIn.z)
      start.material.opacity = 0.75 + 0.25 * Math.sin(t * 5)
      if (phase === 'idle' || phase === 'close') {
        // стоит в открытой микроволновке; потом дверца плавно закрывается
        noodle.position.copy(cupIn)
        noodle.scale.setScalar(phase === 'idle' && fresh ? Math.min(1, 0.001 + ease(k / 0.4)) : 1) // новый стакан появляется
        noodle.rotation.y = 0
        l.heat(0, phase === 'close' && k > 1.5 ? heatFor : 0) // набрали — время на табло
        l.door.rotation.y = phase === 'idle' ? -MW_OPEN : -MW_OPEN * (1 - ease(k / 0.7))
        if (phase === 'close' && k >= PRESS) go('heat'), (fresh = false)
      } else if (phase === 'heat') {
        noodle.position.copy(cupIn)
        noodle.rotation.y = k * 0.8 // крутится на поддоне
        l.door.rotation.y = 0
        l.heat(0.75 + 0.25 * Math.sin(t * 9) * Math.sin(t * 2.3), heatFor - k)
        microSfx.hum(mode === 'micro' ? 0.13 : 0.05) // из другого угла кухни — тише
        if (k >= heatFor) go('out'), (heatFor = HEAT), (opened = false), microSfx.done()
      } else if (phase === 'out') {
        // три сигнала (BEEP), потом дверца открывается (0–0.7 с); стакан выезжает вперёд из проёма (0.7–1.5), потом плавно опускается (1.5–2.1)
        l.heat(0, 0)
        const o = k - BEEP
        if (o >= 0 && !opened) (opened = true), microSfx.open()
        l.door.rotation.y = -MW_OPEN * ease(o / 0.7)
        const a = ease((o - 0.7) / 0.8)
        const b = ease((o - 1.5) / 0.6)
        noodle.position.lerpVectors(cupIn, front, a).lerp(out, b)
        if (o >= 2.1) go('ready')
      } else if (phase === 'ready' && own) {
        go('eat'), (own = false)
        window.dispatchEvent(new Event('micro-done'))
      } else if (phase === 'ready') {
        noodle.position.copy(out)
        noodle.rotation.y = 0.2 * Math.sin(k * 1.5)
        xMark.position.set(0, 0.23 + 0.012 * Math.sin(k * 3), 0) // ✕ над стаканом покачивается
        xMark.material.opacity = 0.75 + 0.25 * Math.sin(k * 5)
        l.door.rotation.y = -MW_OPEN
      } else {
        // съели: подскок и исчезает; на поддоне появится новый
        const e = k / 0.45
        noodle.position.copy(out)
        noodle.position.y += Math.sin(Math.min(1, e) * Math.PI) * 0.05
        noodle.scale.setScalar(Math.max(0.001, 1 - ease(e)))
        if (e >= 1.4) go('idle'), (fresh = true)
      }
    }
    // над ней — шкафчик-аптечка: зеркальная дверца приоткрыта, внутри баночки с таблетками
    const cab = medicineCabinet()
    cab.position.set(1.9462, 1.9117, 0.025) // выше и чуть правее — расстановка хозяйки; чуть от стены — повёрнутый угол не уходит в неё
    cab.rotation.y = 0.09
    scene.add(cab)
    // △ у аптечки — как ○ у микроволновки: нажми, чтобы открыть (видно в зоне микроволновки; нажатие — zoneTap)
    const cabMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: padTex('#3fd08a', 'tri'), depthTest: false, transparent: true }))
    cabMark.scale.setScalar(0.07)
    cabMark.renderOrder = 10
    cab.add(cabMark)
    const cabTick = (t: number) => {
      cabMark.visible = mode === 'micro'
      cabMark.position.set(0.05, 0.27 + 0.012 * Math.sin(t * 3), 0.3)
      cabMark.material.opacity = 0.75 + 0.25 * Math.sin(t * 5)
    }
    ctx.item(cab, tr('Аптечка'), [{ label: tr('Открыть аптечку'), go: 'pills' }])
    // на левой тумбе — вода: большая бутыль, стакан, бутылочки Yakult
    const drink = waterCorner()
    drink.position.set(-0.8949, T, 0.347) // расстановка хозяйки в превью
    drink.rotation.y = 0.18
    drink.userData.view = { pos: [-0.677, 1.844, 2.951], look: [-0.608, 1.116, 0.041] } // подлёт — тот же ракурс, что у вида «вода»
    scene.add(drink)
    // у воды бутылочки Yakult: нажатие — выбранная выплывает из ряда к нам и крупнеет, её можно покрутить пальцем;
    // ещё нажатие (или мимо) — возвращается на место. Крутится только в воздухе — не проходит сквозь кулер и тумбу
    const yakults = drink.userData.yakults as THREE.Group[]
    const yakHome = yakults.map((y) => y.position.clone())
    const yakSpin = yakults.map((y) => {
      const g = new THREE.Group() // крутится эта группа, а сама бутылочка летает
      while (y.children.length) g.add(y.children[0])
      // место бутылочки держит внешняя группа: покачивание (Room3D) само ставит высоту своей группы от нуля —
      // раньше из-за этого бутылочки на полвысоты (5,5 см) уходили в столешницу
      y.add(new THREE.Group().add(g))
      ctx.spin(g, { idle: 0.2, sway: 0.08, tilt: 0.01 }) // на столе покачиваются, как продукты в холодильнике
      return g
    })
    // модель догружается позже — дети приходят в y, переносим их в группу вращения
    // ось вращения — середина бутылочки: крутится на месте в любую сторону, не заваливаясь в соседей
    yakults.forEach((y, k) => y.addEventListener('childadded', (e) => {
      const c = (e as unknown as { child: THREE.Object3D }).child
      const hold = yakSpin[k].parent!
      if (c === hold) return
      yakSpin[k].add(c)
      // пока модель грузилась, группа уже покачивалась: меряем в покое, иначе бутылочка уезжала с места — тем дальше,
      // чем дольше загрузка
      const turned = yakSpin[k].quaternion.clone()
      yakSpin[k].quaternion.identity()
      y.updateWorldMatrix(true, true)
      const mid = y.worldToLocal(new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3()))
      // дно — ровно на столешнице (y = 0 уголка)
      const low = y.worldToLocal(new THREE.Vector3(0, new THREE.Box3().setFromObject(c, true).min.y, 0)).y
      hold.position.copy(mid).setY(mid.y - low + 0.001)
      c.position.sub(mid)
      yakSpin[k].quaternion.copy(turned)
    }))
    let yakSel = -1
    const yakK = yakults.map(() => 0) // насколько выплыла каждая
    // выбранная бутылочка — куда её поставила хозяйка (её «корень» модели — сюда) и во сколько крупнее; камера — её ракурс
    const YAK_AT = new THREE.Vector3(-0.418, 1.293, 1.076)
    const YAK_S = 3.14
    const YAK_EYE = new THREE.Vector3(-0.667, 1.841, 2.951)
    const YAK_LOOK = new THREE.Vector3(-0.286, 0.931, 0.118)
    const yakOff = yakults.map(() => null as THREE.Vector3 | null) // от группы бутылочки до корня модели (в мире, без увеличения)
    const yakTap = (hit: THREE.Object3D | null) => {
      if (mode !== 'water') return false
      const k = yakults.findIndex((y) => {
        for (let o = hit; o; o = o.parent) if (o === y) return true
        return false
      })
      if (k < 0 && yakSel < 0) return false
      sfx.select()
      yakSel = k === yakSel ? -1 : k
      if (yakSel >= 0) ctx.view(YAK_EYE, YAK_LOOK, 33.8, undefined, true) // с покачиванием — картинка остаётся объёмной
      else ctx.view(null)
      return true
    }
    let yakT = 0
    const yakTick = (dt: number) => {
      yakT += dt
      drink.updateMatrixWorld(true)
      yakults.forEach((y, k) => {
        yakK[k] += ((k === yakSel && mode === 'water' ? 1 : 0) - yakK[k]) * (1 - Math.exp(-dt * 5))
        const e = yakK[k] * yakK[k] * (3 - 2 * yakK[k])
        // выплывает туда, куда её поставила хозяйка, и крупнеет; корень модели — ровно в точку хозяйки
        const homeW = drink.localToWorld(yakHome[k].clone())
        if (!yakOff[k] && e < 0.001) {
          const root = y.getObjectByName('RootNode')
          if (root) yakOff[k] = root.getWorldPosition(new THREE.Vector3()).sub(homeW)
        }
        const toW = YAK_AT.clone().sub((yakOff[k] ?? new THREE.Vector3()).clone().multiplyScalar(YAK_S))
        y.position.copy(yakHome[k]).lerp(drink.worldToLocal(toW), e)
        y.position.y += Math.sin(e * Math.PI) * 0.06 // взлетает из ряда дугой, а не сквозь соседей
        y.position.y += (1 - e) * 0.004 * (0.5 + 0.5 * Math.sin(yakT * 1.8 + k * 2)) // на столе слегка подпрыгивает — только вверх
        y.scale.setScalar(1 + (YAK_S - 1) * e)
      })
    }
    ctx.item(drink, tr('Вода'), [{ label: tr('Выпить воды'), go: 'water' }])
    // у микроволновки на стене — киноафиша (Movie Poster — omccartan, CC BY), размер и место — хозяйкой в превью
    void realModel('kitchen/movie_poster.glb', 0.55).then((m) => {
      m.position.set(1.2, 1.55, 0.052)
      const n = m.getObjectByName('defaultMaterial')
      n?.position.set(0.2659, 0, 0.1053)
      n?.scale.setScalar(1.3887)
      scene.add(m)
    })
    // за кулером на стене — винтажный плакат (Vintage Posters — marielos.morones, CC BY)
    void realModel('kitchen/vintage_poster.glb', 0.5).then((m) => {
      m.position.set(-0.45, 1.3, 0.012)
      m.getObjectByName('Unbenannt003_0')?.position.set(-0.2797, 0.1469, 0) // левее и выше — расстановка хозяйки
      scene.add(m)
    })
    let eatTap: (hit: THREE.Object3D | null) => boolean = () => false
    let placeRef = () => {}
    {
      // в открытом холодильнике на полках парят мини-версии продуктов; нажатие — выбрать продукт
      const minis: THREE.Group[] = []
      // продукты расставлены по полкам поровну, ровными рядами, как в магазинном холодильнике: стоят прямо, лицом к нам,
      // каждый — по центру своего места; размер — наибольший, что влезает: по высоте полки, по ширине места и глубине
      const SHELF_Y = [0.385, 0.695, 0.99]
      const INNER = FR.w - 0.12 // ширина камеры без стенок и запаса
      const H_MAX = 0.25 // до следующей полки ~0.3
      const FLAT = /doritos|cheetos|fritos|funyun|sourpatch|goldfish|snickers|kitkat|hershey|toblerone|oreo|pizza|poptarts|twinkie|mms|gansito|chocotorro|lays|ruffles|sunchips|chips/i
      const place = () => {
        for (const m of minis) {
          ctx.unspin(m)
          fr.remove(m)
        }
        minis.length = 0
        const names = fridgeNow.names
        names.forEach((name, i) => {
          const shelf = i % SHELF_Y.length // по кругу: сначала по одному на каждую полку
          const slot = Math.floor(i / SHELF_Y.length)
          const onShelf = Math.ceil((names.length - shelf) / SHELF_Y.length)
          const w = INNER / onShelf
          const m = new THREE.Group()
          m.position.set(-INNER / 2 + w * (slot + 0.5), SHELF_Y[shelf], FR.d * 0.45)
          fr.add(m)
          minis.push(m)
          const file = modelFor(name)
          void glb(file, H_MAX).then((o) => {
            // плоское (батончик, пачка чипсов, печенье, пицца) — лежит лицом вверх, чуть приподнято к нам; коробки хлопьев,
            // напитки, стаканчики — стоят
            if (FLAT.test(file)) o.rotation.x += -Math.PI / 2 + 0.3
            const b0 = new THREE.Box3().setFromObject(o, true).getSize(new THREE.Vector3())
            o.scale.multiplyScalar(Math.min(H_MAX / b0.y, Math.min(w * 0.86, 0.32) / b0.x, (FR.d * 0.7) / b0.z))
            const c = new THREE.Box3().setFromObject(o, true).getCenter(new THREE.Vector3())
            o.position.sub(c)
            const stand = new THREE.Group()
            stand.add(o)
            m.add(stand)
            stand.position.y = -new THREE.Box3().setFromObject(o, true).min.y + 0.004 // низ — на решётке
          })
          ctx.spin(m, { idle: 0.6, sway: 0.05, tilt: 0, float: 0.012 }) // чуть левитирует над полкой и едва поворачивается, лицом к нам
        })
      }
      place()
      window.addEventListener('fridge-items', place)
      placeRef = place
      eatTap = (hit) => {
        const i = minis.findIndex((m) => {
          for (let o = hit; o; o = o.parent) if (o === m) return true
          return false
        })
        if (i < 0) return false
        pickFridge(i)
        return true
      }
    }
    // барабан с лекарствами выплывает перед аптечкой — в зоне аптечки
    const drum = pillDrum(ctx, 0.24, 1.15)
    drum.group.position.set(1.846, 1.73, 1.346 - drum.R) // ближе к нам, под шкафчиком — расстановка хозяйки в превью
    drum.group.scale.setScalar(1.083)
    scene.add(drum.group)
    // у аптечки таблетки только листают (свайп, стрелки, крутить переднюю пальцем) — нажатие никуда не подлетает

    // свет: ночь, мягкий лиловый рассеянный; белый свет из холодильника на пол и дверь; лампа сверху справа на стену
    scene.add(new THREE.HemisphereLight(0xb8b0dc, 0x1a1420, 0.95)) // холодильник в кадре нейтрально-серый, лиловая только стена
    const fridgeLight = softPoint(0xe8f0ff, 0.9, 3.2, 1.4, 14) // лампочка в камере: мягко, у самого проёма
    fridgeLight.position.set(FR.x, 0.95, FR.d - 0.05)
    scene.add(fridgeLight)
    const spill = new THREE.SpotLight(0xd8e0ff, 3.2, 3.5, 0.9, 0.9, 1.4) // свет из открытой камеры — пятно на полу
    spill.position.set(FR.x, 0.9, FR.d * 0.6)
    spill.target.position.set(FR.x + 0.1, 0, FR.d + 1.1)
    spill.castShadow = true
    spill.shadow.radius = 8
    spill.shadow.mapSize.set(512, 512)
    scene.add(spill, spill.target)
    const room = softPoint(0xb8a8ff, 3.2, 8, 1.1, 12) // стена светлеет кверху справа, как в кадре
    room.position.set(1.3, 2.9, 2.2)
    scene.add(room)
    const sideArrows = arrows()
    scene.add(sideArrows)
    // зоны кухни: нажатие по чужой зоне — сразу перелёт туда, без меню (холодильник, вода, микроволновка, аптечка)
    const zones: [THREE.Object3D, Mode][] = [[fr, 'eat'], [drink, 'water'], [cl, 'water'], [mw, 'micro'], [cab, 'pills']]
    const zoneTap = (hit: THREE.Object3D | null) => {
      for (let o = hit; o; o = o.parent)
        for (const [obj, zone] of zones)
          if (o === obj && zone !== mode) {
            sfx.select()
            window.dispatchEvent(new CustomEvent('room-action', { detail: { label: '', go: zone } }))
            return true
          }
      return false
    }
    const arrowTap = (hit: THREE.Object3D | null) => {
      for (let o = hit; o; o = o.parent) {
        const dir = o.userData.arrow as number | undefined
        if (!dir) continue
        const i = KITCHEN_VIEWS.indexOf(mode)
        const go = KITCHEN_VIEWS[(i + dir + KITCHEN_VIEWS.length) % KITCHEN_VIEWS.length]
        sfx.select()
        window.dispatchEvent(new CustomEvent('room-action', { detail: { label: '', go } }))
        return true
      }
      return false
    }
    // что зависит от зоны: ракурсы подлёта, барабан аптечки
    const applyMode = () => {
      mw.userData.view = mode === 'micro' ? HEAT_VIEW : KITCHEN_WIDE // в общем плане микроволновки — ракурс подогрева
      cab.userData.view = mode === 'pills' ? undefined : KITCHEN_WIDE
      drum.group.visible = mode === 'pills'
    }
    applyMode()
    let lastT = 0
    const live: RoomLive = {
      tap: (hit) => arrowTap(hit) || zoneTap(hit) || yakTap(hit) || noodleTap(hit) || (mode === 'eat' ? eatTap(hit) : mode === 'pills' ? (drum.live.tap?.(hit), true) : false),
      tick: (t) => (mode === 'pills' && drum.live.tick?.(t), drink.userData.tick(t), mwTick(t), cabTick(t), sideArrows.userData.tick(t), yakTick(Math.min(0.1, t - (lastT || t))), (lastT = t)),
      swipe: (dx, dy) => (mode === 'pills' ? (drum.live.swipe?.(dx, dy) ?? false) : false),
      grab: (obj) => {
        if (mode === 'pills') return drum.live.grab?.(obj) ?? true
        const k = yakSpin.indexOf(obj as THREE.Group)
        return k < 0 || k === yakSel // бутылочку крутят только выбранную, в воздухе
      },
      dispose: () => {
        window.removeEventListener('micro-heat', onOwn)
        window.removeEventListener('room-focus', onFocus)
        window.removeEventListener('room-action', onEat)
        window.removeEventListener('fridge-items', placeRef)
        drum.live.dispose?.()
      },
      setMode: (m) => {
        mode = m as Mode
        if (yakSel >= 0) ctx.view(null)
        yakSel = -1
        applyMode()
      },
    }
    return live
}

// одна кухня — четыре вида: холодильник (еда), вода, микроволновка (подогрев), аптечка; между ними камера летит по той же кухне
const base = {
  group: 'kitchen',
  w: 540,
  h: 960,
  tint: [0.95, 0.82, 1.12] as [number, number, number],
  nearFill: 0.4, // при подлёте белая аптечка и холодильник пересвечивались
}

export const kitchen: RoomDef = {
  w: 561,
  h: 900,
  // ракурс выставлен хозяйкой в свободной камере (scripts/freecam.js): ближе и ниже прежнего, слева-спереди
  vfov: 26.9,
  cam: [-2.08, 2.06, 6.05],
  look: [-0.93, 1.35, 3.37],
  zoom: 1.068, // угол обзора чуть шире — выставлен хозяйкой (33,3° против 31,3°)
  tint: base.tint,
  nearFill: base.nearFill,
  group: base.group,
  mode: 'eat',
  build: (scene, ctx) => buildKitchen(scene, ctx, 'eat'),
}
// ракурс у кулера выставлен хозяйкой в превью (угол 30,3° против 35,8°)
export const kitchenWater: RoomDef = { ...base, vfov: 34, cam: [-0.6, 1.85, 2.95], look: [-0.95, 1.05, 0.3], eye: [-0.677, 1.844, 2.951], gaze: [-0.608, 1.116, 0.041], zoom: 0.8383, mode: 'water', build: (s, c) => buildKitchen(s, c, 'water') }
// вид «микроволновка» — общий план хозяйки; ракурс подогрева — по нажатию на микроволновку
export const kitchenMicro: RoomDef = { ...base, vfov: 32, cam: [0.75, 1.6, 2.3], look: [1.2, 1.05, 0.25], eye: KITCHEN_WIDE.pos as [number, number, number], gaze: KITCHEN_WIDE.look as [number, number, number], mode: 'micro', build: (s, c) => buildKitchen(s, c, 'micro') }
// ракурс аптечки выставлен хозяйкой в свободной камере: аптечка и передняя баночка — по центру
export const kitchenPills: RoomDef = { ...base, parallax: 0 /* у аптечки камера стоит ровно — без покачивания */, vfov: 45.5, cam: [1.646, 1.87, 2.876], look: [1.999, 1.464, -0.075], mode: 'pills', build: (s, c) => buildKitchen(s, c, 'pills') }
