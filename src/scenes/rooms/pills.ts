import * as THREE from 'three'
import { block, canvasTex, padTex, softPoint, type RoomCtx, type RoomDef, type RoomLive } from './kit'
import { askShift, askTake, pillsNow } from './pillsBus'
import { PILL_BOTTLES, realModel } from './models'

// Аптечка из ролика (pills/*.webp, 540×960): экран инвентаря в духе хорроров 90-х — тёмный фон, лиловая полоса,
// синяя рамка ячейки. Предметы — барабан с лекарствами: в ячейке выбранное (крутится само и пальцем), по бокам
// соседние уходят по кругу назад. Барабан поворачивается вместе со списком на экране (pillsBus) и свайпом.
// Лекарства — баночки с таблетками (готовые модели, см. PILL_BOTTLES).
// Камера смотрит прямо на плоскость z = 0; 1 м на ней = 597 px кадра, центр кадра — (270, 480).

const PX = 597
const at = (x: number, y: number) => [(x - 270) / PX, (480 - y) / PX] as const

/** Баночка-модель на барабане: центр по высоте — в нуле, как у капсул. */
const bottle = (file: string) => () => {
  const g = new THREE.Group()
  void realModel(file, 0.13).then((m) => {
    m.position.y = -0.065
    g.add(m)
  })
  return g
}
const MEDS = PILL_BOTTLES.map(bottle)

/**
 * Барабан с лекарствами: выбранное — спереди (крутится само и пальцем), соседние по кругу уходят назад.
 * Поворачивается вместе со списком на экране аптечки (pillsBus), свайп листает список. Ставится в любую комнату.
 */
export function pillDrum(ctx: RoomCtx, R = 0.42, size = 2.2) {
  const group = new THREE.Group()
  let slots: THREE.Group[] = []
  let pop: number[] = [] // насколько выдвинуто каждое место: выбранное выезжает вперёд и крупнеет
  let angle = 0
  let goal = 0
  const build = () => {
    for (const s of slots) {
      ctx.unspin(s.children[0])
      group.remove(s)
    }
    const n = Math.max(pillsNow.n, 1)
    const S = Math.max(6, n) // на барабане не меньше шести мест — видно соседей
    slots = Array.from({ length: S }, (_, k) => {
      const slot = new THREE.Group()
      const a = (k / S) * Math.PI * 2
      slot.position.set(Math.sin(a) * R, 0, Math.cos(a) * R)
      const med = MEDS[(n > 1 ? k % n : k) % MEDS.length]() // пока лекарств нет — на барабане все баночки, а не одна и та же
      med.scale.multiplyScalar(size)
      slot.add(med)
      group.add(slot)
      ctx.spin(med, { idle: 0.5, tilt: 0.15, sway: 0.6, float: 0.006 })
      return slot
    })
    pop = slots.map(() => 0)
  }
  build()
  let shownN = pillsNow.n
  const onIndex = () => {
    if (pillsNow.n !== shownN) {
      shownN = pillsNow.n
      build()
    }
    const want = -(pillsNow.i / slots.length) * Math.PI * 2
    let d = want - goal // кратчайший путь к выбранному
    d = Math.atan2(Math.sin(d), Math.cos(d))
    goal += d
  }
  window.addEventListener('pills-index', onIndex)
  onIndex()
  angle = goal
  // ✕ над выбранным, пока его сегодня не приняли: двойной тап по баночке — принять
  const xMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: padTex('#9aa6ff', 'x'), depthTest: false, transparent: true }))
  xMark.scale.setScalar(0.07)
  xMark.renderOrder = 10
  group.add(xMark)
  let lastTap = 0
  const frontSlot = () => slots[((Math.round(-angle / ((Math.PI * 2) / slots.length)) % slots.length) + slots.length) % slots.length]
  const live: RoomLive = {
    dispose: () => window.removeEventListener('pills-index', onIndex),
    tap: (hit) => {
      const f = frontSlot()
      for (let o = hit; o; o = o.parent)
        if (o === f) {
          const now = performance.now()
          if (now - lastTap < 380) askTake(), (lastTap = 0)
          else lastTap = now
          return true
        }
      return true
    },
    tick: () => {
      angle += (goal - angle) * 0.12
      group.rotation.y = angle
      // выбранное (переднее) плавно выезжает из барабана к нам и крупнеет — его видно и удобно крутить пальцем
      const S = slots.length
      const front = ((Math.round(-goal / ((Math.PI * 2) / S)) % S) + S) % S
      slots.forEach((s, k) => {
        s.rotation.y = -angle // каждое лекарство смотрит на нас
        pop[k] += ((k === front ? 1 : 0) - pop[k]) * 0.1
        const a = (k / S) * Math.PI * 2
        const r = R * (1 + 0.75 * pop[k])
        s.position.set(Math.sin(a) * r, 0, Math.cos(a) * r)
        s.scale.setScalar(1 + 0.3 * pop[k])
      })
      // ✕ — над выбранной баночкой, в мире (барабан повёрнут — ставим в его координатах перед нами)
      const f = slots[front]
      xMark.visible = pillsNow.ready && pillsNow.n > 0
      if (f) xMark.position.set(f.position.x, 0.17 * (1 + 0.3 * pop[front]) + 0.01 * Math.sin(performance.now() / 300), f.position.z)
      xMark.material.opacity = 0.75 + 0.25 * Math.sin(performance.now() / 200)
    },
    swipe: (dx) => {
      // с одним лекарством или пустым списком листать нечего — барабан всё равно поворачивается на место
      if (pillsNow.n > 1) askShift(dx < 0 ? 1 : -1)
      else goal -= ((dx < 0 ? 1 : -1) * Math.PI * 2) / slots.length
      return true
    },
    grab: (obj) => {
      // крутить пальцем можно только переднее; по остальным — свайп листает
      const front = slots[((Math.round(-angle / ((Math.PI * 2) / slots.length)) % slots.length) + slots.length) % slots.length]
      for (let o: THREE.Object3D | null = obj; o; o = o.parent) if (o === front) return true
      return false
    },
  }
  return { group, R, live }
}

/** Фон экрана инвентаря: чёрный сверху, лиловая полоса посередине, серый низ. */
const bgTex = () =>
  canvasTex(16, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, '#060608')
    gr.addColorStop(0.3, '#2a2a30')
    gr.addColorStop(0.322, '#24234a')
    gr.addColorStop(0.58, '#1c1c3a')
    gr.addColorStop(0.585, '#3a3a40')
    gr.addColorStop(0.75, '#2a2a2e')
    gr.addColorStop(1, '#060608')
    g.fillStyle = gr
    g.fillRect(0, 0, 16, 256)
  })

export const pills: RoomDef = {
  w: 540,
  h: 960,
  vfov: 30,
  cam: [0, 0, 3],
  look: [0, 0, 0],
  tint: [0.96, 0.92, 1.05],
  vignette: 0.6,
  build(scene, ctx) {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.75), new THREE.MeshBasicMaterial({ map: bgTex() }))
    bg.position.z = -0.4
    bg.scale.setScalar(1.25) // дальше от камеры — шире
    scene.add(bg)
    // синяя рамка ячейки и уголки, как в кадре
    const line = new THREE.MeshBasicMaterial({ color: 0x5a58f0 })
    const [l, tp] = at(140, 280)
    const [r, bt] = at(410, 575)
    const w = r - l
    const h = tp - bt
    scene.add(block(w, 0.006, 0.006, line, (l + r) / 2, tp - 0.003, 0))
    scene.add(block(w, 0.006, 0.006, line, (l + r) / 2, bt - 0.003, 0))
    scene.add(block(0.006, h, 0.006, line, l, bt, 0))
    scene.add(block(0.006, h, 0.006, line, r, bt, 0))
    const [l2, t2] = at(130, 268)
    scene.add(block(0.23, 0.005, 0.005, line, l2 + 0.115, t2, -0.01))
    scene.add(block(0.005, 0.2, 0.005, line, l2, t2 - 0.2, -0.01))
    const [bx, by] = at(275, 430)
    const drum = pillDrum(ctx)
    drum.group.position.set(bx, by, 0.05 - drum.R)
    scene.add(drum.group)

    scene.add(new THREE.HemisphereLight(0xc8c0ff, 0x101018, 0.8))
    const key = softPoint(0xfff0e0, 2.0, 4, 1.2, 8)
    key.position.set(0.5, 0.6, 1.2)
    scene.add(key)
    return drum.live
  },
}
