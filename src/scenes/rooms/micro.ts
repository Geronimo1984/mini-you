import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { block, checkerTex, glb, mat, paint, plane, softPoint, std, tileTex, type RoomDef } from './kit'
import { realModel } from './models'

// Микроволновка из ролика «разогреть своё» (micro/*.webp, 540×960): чёрная микроволновка в углу кухонной стойки
// с плиточной столешницей; за стеклом светится камера, на поддоне крутится стакан лапши. Под стойкой — тёмные дверцы,
// справа — шахматный пол, лиловая стена. Низ микроволновки y = 0, её фасад z = 0.
// Камера — по углам микроволновки на кадре (ошибка ~6 px); край стойки — лучами кадра на плоскость столешницы.

export const MW = { w: 0.52, h: 0.31, d: 0.4 }
export const MW_OPEN = 1.45 // дверца открывается чуть меньше прямого угла — не заходит в корпус слева от петли
const MW_TURN = 0 // поворот модели фасадом к нам
// передний край стойки на кадре: от (0, 742) до (460, 545) → на столешнице
const EDGE_A = new THREE.Vector3(-0.195, 0, 0.424)
const EDGE_B = new THREE.Vector3(0.443, 0, -0.142)

/** Живая микроволновка кухни: дверца на петлях, тёплый свет в камере при подогреве, голубые кнопки с таймером. */
export interface MwLive {
  door: THREE.Group // петля дверцы: rotation.y 0 — закрыта, −MW_OPEN — распахнута
  inside: THREE.Vector3 // середина поддона, на его верхе (в координатах микроволновки)
  front: number // z фасада (в координатах микроволновки)
  heat: (k: number, left: number) => void // свет в камере 0…1 и секунды на таймере
}

export function microwave(opt: { open?: boolean; shift?: [number, number, number]; live?: (mw: MwLive) => void } = {}) {
  // готовая модель (Microwave Oven — Mustafa97, CC BY): по высоте MW.h, низ y = 0, фасад — в z = 0
  const g = new THREE.Group()
  void realModel('kitchen/microwave.glb', MW.h).then((m) => {
    m.position.z = -MW.d / 2
    m.rotation.y = MW_TURN
    if (opt.shift) m.getObjectByName('Collada_visual_scene_group')?.position.set(...opt.shift)
    if (!opt.open && !opt.live) return void g.add(m)
    // дверца (Cube030) с ручкой (Cube029) — на петле слева; рамки считаем без поворота самой микроволновки
    m.updateWorldMatrix(false, true)
    const boxOf = (name: string) => {
      const o = m.getObjectByName(name)
      return o ? new THREE.Box3().setFromObject(o) : null
    }
    const doorBox = boxOf('Cube030')!
    const body = boxOf('Cube028') ?? doorBox
    const hinge = new THREE.Group()
    hinge.position.set(doorBox.min.x, 0, doorBox.max.z)
    hinge.updateMatrix()
    const toHinge = hinge.matrix.clone().invert()
    for (const name of ['Cube030', 'Cube029']) {
      const o = m.getObjectByName(name)
      if (!o) continue
      const inG = o.matrixWorld.clone()
      o.removeFromParent()
      hinge.add(o)
      toHinge.clone().multiply(inG).decompose(o.position, o.quaternion, o.scale)
    }
    g.add(m, hinge)
    if (opt.open) hinge.rotation.y = -MW_OPEN
    if (!opt.live) return
    // тёплый свет в камере — светящиеся изнутри стенки (без лампы: она пересвечивала стакан и корпус сверху)
    // дно камеры — на четверти высоты корпуса (поддон модели лежит ниже видимого дна — стакан тонул в нём)
    const inside = new THREE.Vector3((doorBox.min.x + doorBox.max.x) / 2, body.min.y + (body.max.y - body.min.y) * 0.23, (body.min.z + body.max.z) / 2 + 0.02)
    const cavH = body.max.y - body.min.y
    const warm = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false })
    const cav = new THREE.Mesh(new THREE.BoxGeometry((doorBox.max.x - doorBox.min.x) * 0.82, cavH * 0.55, (body.max.z - body.min.z) * 0.6), warm)
    cav.position.set(inside.x, inside.y + cavH * 0.29, inside.z)
    cav.userData.noAO = true
    g.add(cav)
    // пульт справа от дверцы: голубой дисплей с таймером и сетка кнопок (пиксельно, как вывески)
    const c = document.createElement('canvas')
    c.width = 24
    c.height = 64
    const tex = new THREE.CanvasTexture(c)
    tex.magFilter = tex.minFilter = THREE.NearestFilter
    tex.colorSpace = THREE.SRGBColorSpace
    const draw = (left: number) => {
      const x = c.getContext('2d')!
      x.clearRect(0, 0, 24, 64)
      x.fillStyle = '#0a1830'
      x.fillRect(2, 3, 20, 9)
      x.fillStyle = '#7fd4ff'
      x.font = '8px monospace'
      x.textAlign = 'center'
      x.fillText(left > 0 ? `0:${String(Math.ceil(left)).padStart(2, '0')}` : 'END', 12, 10)
      for (let r = 0; r < 5; r++)
        for (let k = 0; k < 3; k++) {
          x.fillStyle = r === 4 && k === 2 ? '#a8ecff' : '#4aa8e8'
          x.fillRect(3 + k * 7, 17 + r * 8, 5, 5)
        }
      tex.needsUpdate = true
    }
    draw(0)
    const pw = body.max.x - doorBox.max.x - 0.006
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(pw, cavH * 0.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: 0xb8d8ff }))
    panel.position.set(doorBox.max.x + 0.003 + pw / 2, body.min.y + cavH * 0.5, body.max.z + 0.002)
    panel.userData.noAO = true
    g.add(panel)
    let shown = -1
    opt.live({
      door: hinge,
      inside,
      front: body.max.z,
      heat: (k, left) => {
        warm.opacity = 0.4 * k
        const sec = Math.ceil(left)
        if (sec !== shown) draw(left), (shown = sec)
      },
    })
  })
  return g
}

export const micro: RoomDef = {
  w: 540,
  h: 960,
  vfov: 40.3,
  cam: [-0.196, 0.532, 1.531],
  look: [0.212, 0.038, -0.364],
  tint: [0.95, 0.82, 1.1],
  build(scene, ctx) {
    // стойка: передний край по кадру, плиточная столешница, тёмные дверцы с ручками
    const along = EDGE_B.clone().sub(EDGE_A).normalize()
    const yaw = Math.atan2(-along.z, along.x)
    const counter = new THREE.Group()
    counter.position.copy(EDGE_B)
    counter.rotation.y = yaw
    const len = 3
    counter.add(block(len, 0.04, 0.8, mat({ map: tileTex('#d8ccb6', '#8a7e6a', [30, 8]) }), -len / 2, -0.04, -0.4))
    counter.add(block(len, 0.86, 0.76, mat({ color: 0x141016 }), -len / 2, -0.9, -0.4))
    const handle = std({ color: 0x9a96a8, metalness: 0.7, roughness: 0.3 })
    for (const x of [-0.42, -0.24]) counter.add(block(0.012, 0.2, 0.02, handle, x, -0.42, 0.0))
    for (const x of [-0.4, -0.2, -0.62]) counter.add(block(0.004, 0.8, 0.004, mat({ color: 0x050405 }), x - 0.08, -0.88, -0.015))
    scene.add(counter)
    // стены угла и пол
    const wall = mat({ map: paint('#7a7290', 0.07, [2, 2]) })
    const back = plane(6, 3, wall) // стена за микроволновкой — параллельно её фасаду
    back.position.set(-1.5, 1, -MW.d - 0.05)
    scene.add(back)
    const side = plane(4, 3, mat({ map: paint('#3e3858', 0.06, [2, 2]) }))
    side.position.set(0.39, 1, -0.45 - 2)
    side.rotation.y = -Math.PI / 2
    scene.add(side)
    const floor = plane(8, 8, mat({ map: checkerTex('#5a566a', '#22202c', [14, 14]) }))
    floor.rotation.set(-Math.PI / 2, 0, Math.PI / 4)
    floor.position.y = -0.9
    scene.add(floor)
    // микроволновка: в углу, фасадом к нам
    // в кадре микроволновка развёрнута левым краем к нам (слева она выше) — поворот вокруг правого переднего угла
    const mw = microwave()
    const pivot = new THREE.Group()
    pivot.position.set(MW.w / 2, 0, 0)
    mw.position.x = -MW.w / 2
    pivot.add(mw)
    pivot.rotation.y = -0.38
    scene.add(pivot)
    ctx.item(pivot, tr('Микроволновка'), [{ label: tr('Холодильник'), go: 'eat' }])
    // стакан лапши на поддоне — крутится сам, пальцем тоже
    void glb('food/cupnoodles.glb', 0.17).then((cup) => {
      cup.position.set(-0.07, 0.045, -MW.d / 2)
      scene.add(cup)
      ctx.spin(cup, { turn: 0.8, tilt: 0 })
      ctx.item(cup, tr('Лапша'), [{ label: tr('Понюхать'), say: tr('Пахнет курицей и детством.') }])
    })

    // свет: тёплый свет камеры микроволновки на стакан и плитку перед ней, ночной лиловый — остальное
    scene.add(new THREE.HemisphereLight(0x8a80c0, 0x14101a, 1.2))
    const inside = softPoint(0xfff0d8, 0.22, 2.2, 1.6, 8)
    inside.position.set(0.05, MW.h - 0.03, -0.12) // лампочка под потолком камеры, справа
    scene.add(inside)
    const spill = softPoint(0xffe8d0, 0.3, 1.4, 1.6, 10) // свет из окошка на столешницу
    spill.position.set(-0.07, 0.15, 0.12)
    scene.add(spill)
    const moon = softPoint(0xb0a8e8, 2.6, 6, 1.1, 14) // стена над микроволновкой светлая, как в кадре
    moon.position.set(-0.6, 1.4, 1.0)
    scene.add(moon)
  },
}
