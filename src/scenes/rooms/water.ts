import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { block, canvasTex, checkerTex, mat, paint, plane, rnd, softPoint, std, type RoomDef } from './kit'

// Вода из ролика (water/*.webp, 540×960): старый серый холодильник открыт, внутри белая камера и полосатые
// решётки, на полке маленькие бутылочки Yakult, ниже яйца и лайм; перед ним крутится большая бутылка Yakult.
// Проём камеры — плоскость z = 0, пол y = 0. Камера — по углам проёма и полок (угол обзора как у соседних роликов,
// фасад плоский — по нему одному он не определяется).

const OPEN = { w: 0.7, y0: 0.15, y1: 1.15, d: 0.55 }

/** Этикетка Yakult: кремовая бутылка, красная надпись наискосок и овальный логотип, мелкий текст. */
export const yakultTex = () =>
  canvasTex(256, 256, (g) => {
    g.fillStyle = '#f2e6c8'
    g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(220,170,90,0.35)' : 'rgba(255,255,255,0.4)'
      g.fillRect((rnd() * 256) | 0, (rnd() * 256) | 0, 2, 2)
    }
    // рисунок — посередине развёртки (передняя половина бутылки)
    g.fillStyle = '#e8141c'
    g.save()
    g.translate(66, 112)
    g.rotate(-0.28)
    g.font = 'italic bold 46px Arial'
    g.fillText('Yakult', 0, 0)
    g.restore()
    g.strokeStyle = '#e8141c'
    g.lineWidth = 10
    g.beginPath()
    g.ellipse(128, 176, 58, 24, -0.12, 0, Math.PI * 2)
    g.stroke()
    g.font = 'italic bold 30px Arial'
    g.fillText('Yakult', 84, 186)
    g.globalAlpha = 0.7
    for (let y = 212; y < 250; y += 8) g.fillRect(74, y, 110 - (y % 3) * 12, 3)
  })

export function yakult(h: number, label: THREE.Texture) {
  // бутылочка: узкая «талия», круглое плечо, красная крышка из фольги
  const k = h / 1
  const prof: [number, number][] = [[0, 0], [0.2, 0], [0.24, 0.05], [0.24, 0.35], [0.18, 0.5], [0.21, 0.66], [0.2, 0.8], [0.14, 0.92], [0.13, 1]]
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * k, y * k)), 24),
    mat({ map: label, emissive: 0x6a6458, emissiveMap: label }),
  )
  body.castShadow = true
  body.rotation.y = Math.PI / 2 // середина этикетки — к нам
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * k, 0.13 * k, 0.02 * k, 24), mat({ color: 0xc81820, emissive: 0x300404 }))
  cap.position.y = k
  const g = new THREE.Group()
  g.add(body, cap)
  return g
}

/** Решётка-полка: полосы прутьев. */
const shelfTex = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#e8e8ec'
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = '#15151a'
    for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 4, 64)
  }, [6, 1])

export const water: RoomDef = {
  w: 540,
  h: 960,
  vfov: 34,
  cam: [0.064, 0.91, 2.577],
  look: [0.052, 0.734, 0.585],
  tint: [0.92, 0.86, 1.04],
  build(scene, ctx) {
    const gray = mat({ map: paint('#8a8890', 0.18, [2, 2]) })
    const white = mat({ color: 0xc8c8d2, emissive: 0x2c2c34 }) // камера серовато-белая, в полутени, как в кадре
    const { w, y0, y1, d } = OPEN
    // корпус: бока, морозилка сверху, низ; камера внутри — белая
    scene.add(block(0.06, 1.9, d, gray, -w / 2 - 0.03, 0, -d / 2))
    scene.add(block(0.06, 1.9, d, gray, w / 2 + 0.03, 0, -d / 2))
    scene.add(block(w + 0.12, 0.6, d + 0.04, gray, 0, y1 + 0.02, -d / 2 + 0.02)) // морозилка, закрыта
    scene.add(block(w + 0.1, 0.01, 0.01, std({ color: 0x2a2a30 }), 0, y1 + 0.02, 0.025)) // шов между дверями
    scene.add(block(0.4, 0.03, 0.04, std({ color: 0xb8b8c0, metalness: 0.5, roughness: 0.3 }), 0, y1 + 0.08, 0.04)) // ручка морозилки
    scene.add(block(w + 0.12, y0, d, mat({ color: 0x2a2a30 }), 0, 0, -d / 2))
    scene.add(block(w, y1 - y0, 0.02, white, 0, y0, -d + 0.01))
    for (const s of [-1, 1]) {
      const side = plane(d, y1 - y0, white)
      side.position.set((s * w) / 2 - s * 0.001, (y0 + y1) / 2, -d / 2)
      side.rotation.y = (-s * Math.PI) / 2
      scene.add(side)
    }
    // полки-решётки и ящик внизу
    const shelf = mat({ map: shelfTex() })
    for (const y of [0.91, 0.7, 0.5]) scene.add(block(w, 0.012, d - 0.04, shelf, 0, y, -d / 2 + 0.01))
    scene.add(block(w - 0.04, 0.23, d - 0.06, mat({ color: 0x4a4c56 }), 0, y0 + 0.002, -d / 2 + 0.02)) // ящик внизу, до 0,39
    // дверь открыта вправо, белой изнанкой к нам
    const door = block(w + 0.1, y1 - y0 + 0.05, 0.06, gray, -(w + 0.1) / 2, 0, 0.03)
    // изнанка двери: уплотнитель, вкладыш, полочки с бортиками и бутылками, как у настоящего холодильника
    const H = y1 - y0 + 0.05
    door.add(block(w + 0.06, H - 0.02, 0.012, std({ color: 0x5a5a64, roughness: 0.8 }), 0, -(H - 0.02) / 2, -0.036))
    door.add(block(w - 0.05, H - 0.1, 0.02, white, 0, -(H - 0.1) / 2, -0.05))
    for (const y of [-0.35, -0.05, 0.25]) {
      door.add(block(w - 0.1, 0.012, 0.08, white, 0, y, -0.1))
      door.add(block(w - 0.1, 0.05, 0.008, std({ color: 0xd0d4e0, roughness: 0.2, transparent: true, opacity: 0.75 }), 0, y, -0.14))
    }
    for (const [x, c] of [[-0.2, 0xe8f0f8], [-0.08, 0x3a8a3a], [0.05, 0xf0e8c8]] as const) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 12), std({ color: c, roughness: 0.2, transparent: c === 0xe8f0f8, opacity: 0.8 }))
      b.position.set(x, -0.35 + 0.11, -0.1)
      b.castShadow = true
      door.add(b)
    }
    door.add(block(0.03, 0.4, 0.04, std({ color: 0xb8b8c0, metalness: 0.5, roughness: 0.3 }), -(w + 0.1) / 2 + 0.05, -0.1, 0.05)) // ручка снаружи
    const hinge = new THREE.Group()
    hinge.position.set(w / 2 + 0.05, y0 - 0.02, 0.02)
    hinge.rotation.y = (100 * Math.PI) / 180
    hinge.add(door)
    scene.add(hinge)
    ctx.item(hinge, tr('Дверца холодильника'), [{ label: tr('Закрыть'), go: 'home' }])
    // на полках: две маленькие бутылочки, яйца, лайм
    const label = yakultTex()
    for (const x of [-0.26, -0.16]) {
      const b = yakult(0.14, label)
      b.position.set(x, 0.92, -0.12)
      scene.add(b)
    }
    const egg = mat({ color: 0xf4f0e8 })
    for (const [x, z] of [[-0.27, -0.1], [-0.2, -0.16]]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), egg)
      e.scale.y = 1.3
      e.position.set(x, 0.745, z)
      e.castShadow = true
      scene.add(e)
    }
    const lime = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat({ color: 0xb8e030, emissive: 0x203000 }))
    lime.position.set(-0.1, 0.735, -0.08)
    scene.add(lime)
    // пол
    const floor = plane(6, 6, mat({ map: checkerTex('#cbbfa8', '#1c1a1e', [10, 10]) }))
    floor.rotation.x = -Math.PI / 2
    floor.position.z = 2
    scene.add(floor)
    const wall = plane(6, 4, mat({ map: paint('#3a3844', 0.08, [2, 2]) }))
    wall.position.set(0, 2, -d - 0.05)
    scene.add(wall)
    // большая бутылка перед холодильником — крутится сама и пальцем
    const big = yakult(0.62, label)
    const spinner = new THREE.Group()
    big.position.y = -0.31
    spinner.add(big)
    spinner.position.set(0.02, 0.76, 0.32)
    spinner.rotation.z = -0.12
    scene.add(spinner)
    ctx.spin(spinner, { idle: 0.4, tilt: 0.1 })
    ctx.item(spinner, 'Yakult', [{ label: tr('Холодильник'), go: 'eat' }])

    // свет: холодильник светит изнутри, мягкий серый рассеянный
    scene.add(new THREE.HemisphereLight(0xc8c4d8, 0x16141a, 0.9))
    const inside = softPoint(0xf0f4ff, 1.4, 3, 1.4, 12)
    inside.position.set(0, y1 - 0.08, -0.15)
    scene.add(inside)
    const front = softPoint(0xfff4e8, 1.0, 4, 1.3, 14)
    front.position.set(0.5, 1.4, 1.6)
    scene.add(front)
  },
}
