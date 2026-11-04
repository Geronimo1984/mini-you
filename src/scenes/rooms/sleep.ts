import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { block, canvasTex, glb, mat, paint, plane, rnd, softPoint, std, woodTex, type RoomDef } from './kit'
import { crtMonitor } from './props'

// Спальня из ролика «сон» (sleep/*.webp, 540×960): смотрим сверху на кровать по диагонали — белая постель
// в складках, два комикса и кусок пиццы, точёные столбики изножья; у стены комод с ящиками, на нём телевизор
// (на экране — ролик сцены) и приставка; слева в глубине книжный шкаф с книгами, на стене плакат, под потолком
// плафон. Всё — объёмные модели; плоские только плакат и обложки комиксов (вырезаны из кадра, sleep_tex.py).
// Пол y = 0, камера на 2,2 м с наклоном вниз; кровать, комод, шкаф и вещи на постели — лучами кадра.

const TEX = `${import.meta.env.BASE_URL}textures/sleep/`
const DIR = `${import.meta.env.BASE_URL}scenes/sleep`

/** Ковролин: тёплая мелкая крошка. */
const carpetTex = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#4a3c34'
    g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(160,140,120,0.35)' : 'rgba(10,6,4,0.4)'
      g.fillRect((rnd() * 64) | 0, (rnd() * 64) | 0, 1, 1)
    }
  }, [10, 10])

/** Плоскость по четырём точкам с картинкой ровно по углам (лв, пв, пн, лн). */
function quad(pts: THREE.Vector3[], m: THREE.Material) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2))
  geo.setIndex([0, 3, 1, 1, 3, 2])
  geo.computeVertexNormals()
  const q = new THREE.Mesh(geo, m)
  q.receiveShadow = true
  return q
}

/** Книжный шкаф: корпус, полки, книги разной высоты и цвета с полосками на корешках. */
function bookcase() {
  const g = new THREE.Group()
  const wood = mat({ map: woodTex('#3a2618', [1, 2]) })
  const W = 0.9
  const H = 1.3
  const D = 0.32
  g.add(block(0.03, H, D, wood, -W / 2, 0, 0))
  g.add(block(0.03, H, D, wood, W / 2, 0, 0))
  g.add(block(W, 0.03, D, wood, 0, H - 0.03, 0))
  g.add(block(W, H, 0.02, wood, 0, 0, -D / 2 + 0.01))
  const colors = [0x8a2a2a, 0x2a4a8a, 0xc8b060, 0x3a6a3a, 0xd8d0c0, 0x6a3a7a, 0xa86a2a, 0x2a2a3a]
  for (const y of [0.04, 0.36, 0.68, 1.0]) {
    g.add(block(W, 0.025, D, wood, 0, y - 0.025, 0))
    for (let x = -W / 2 + 0.03; x < W / 2 - 0.05; ) {
      const t = 0.025 + rnd() * 0.025
      const h = 0.2 + rnd() * 0.08
      const book = block(t, h, 0.22, mat({ color: colors[(rnd() * colors.length) | 0] }), x + t / 2, y, 0.02)
      book.rotation.z = rnd() > 0.92 ? 0.15 : 0
      g.add(book)
      g.add(block(t + 0.001, 0.012, 0.004, mat({ color: 0xe8d8a0 }), x + t / 2, y + h * 0.7, 0.132)) // полоска на корешке
      x += t + 0.003
    }
  }
  return g
}

/** Комод: корпус, три ящика с ручками, цоколь. */
function dresser() {
  const g = new THREE.Group()
  const wood = mat({ map: woodTex('#3a2418', [1, 1]) })
  g.add(block(0.8, 0.72, 0.42, wood, 0, 0.03, 0))
  g.add(block(0.76, 0.03, 0.4, mat({ color: 0x140c08 }), 0, 0, 0))
  for (let i = 0; i < 3; i++) {
    g.add(block(0.72, 0.2, 0.015, wood, 0, 0.07 + i * 0.22, 0.215))
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), std({ color: 0xb8a070, metalness: 0.6, roughness: 0.35 }))
    knob.position.set(0, 0.17 + i * 0.22, 0.235)
    knob.castShadow = true
    g.add(knob)
  }
  return g
}

export const sleep: RoomDef = {
  w: 540,
  h: 960,
  vfov: 50,
  cam: [0, 2.2, 0],
  look: [0, 0.61, -2.544],
  tint: [0.9, 0.82, 1.18],
  build(scene, ctx) {
    const load = (f: string) => {
      const t = ctx.loader.load(TEX + f)
      t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    // стены и пол: задняя с плакатом, ниша с книжным шкафом слева в глубине
    const wall = mat({ map: paint('#3a3470', 0.08, [3, 2]) })
    const back = plane(5, 3, wall)
    back.position.set(1.5, 1.5, -3.0)
    scene.add(back)
    const deep = plane(2, 3, wall)
    deep.position.set(-1.0, 1.5, -4.3)
    scene.add(deep)
    const join = plane(1.3, 3, wall)
    join.rotation.y = Math.PI / 2
    join.position.set(0, 1.5, -3.65)
    scene.add(join)
    const floor = plane(8, 8, mat({ map: carpetTex() }))
    floor.rotation.x = -Math.PI / 2
    floor.position.z = -2
    scene.add(floor)
    const ceil = plane(8, 8, mat({ map: paint('#28244a', 0.06, [3, 3]) }))
    ceil.rotation.x = Math.PI / 2
    ceil.position.set(0, 2.7, -2)
    scene.add(ceil)
    // плафон под потолком
    const shade = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std({ color: 0xd8d4f0, emissive: 0x3a3650, roughness: 0.3, side: THREE.DoubleSide }))
    shade.position.set(0, 2.69, -1.9)
    scene.add(shade)
    // плакат на стене — плоский, по углам кадра
    scene.add(quad([new THREE.Vector3(-0.244, 1.229, -2.99), new THREE.Vector3(-0.006, 1.229, -2.99), new THREE.Vector3(-0.006, 0.813, -2.99), new THREE.Vector3(-0.244, 0.813, -2.99)], mat({ map: load('poster.png') })))
    // книжный шкаф в нише
    const bc = bookcase()
    bc.position.set(-0.82, 0, -4.1)
    scene.add(bc)
    ctx.item(bc, tr('Книжный шкаф'), [{ label: tr('Полезные привычки'), go: 'habits' }])
    // комод и телевизор: на экране — ролик сцены; рядом приставка
    const dr = dresser()
    dr.position.set(0.32, 0, -2.78)
    scene.add(dr)
    ctx.item(dr, tr('Комод'), [{ label: tr('Аптечка'), go: 'pills' }])
    const tv = crtMonitor(ctx.screen(DIR, 60, [252, 310, 143, 115], 0.85), 0.36, 0.27, 0.97, 0x3a3844)
    // телевизор крупнее (×1,8), по центру комода; в глубину — меньше, чтобы корпус не уходил в стену
    tv.scale.set(1.8, 1.8, 1.6)
    tv.position.set(0.32, 0, -2.5)
    scene.add(tv)
    tv.updateMatrixWorld(true)
    const tvBox = new THREE.Box3().setFromObject(tv)
    tv.position.y += 0.75 - tvBox.min.y // ножка — на крышке комода
    ctx.item(tv, tr('Телевизор'), [{ label: tr('Переключить канал'), say: tr('Опять реклама. Сплю дальше.') }])
    const vcr = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.08, 0.26, 2, 0.01), std({ color: 0x1a1820, roughness: 0.4 }))
    vcr.position.set(0.32, tvBox.max.y + 0.75 - tvBox.min.y + 0.04, -2.8) // видик — на телевизоре
    vcr.castShadow = true
    scene.add(vcr)
    // кровать (Sketchfab: PSX-Style Retro Wooden Bed; клетка на простыне дорисована в текстуре, как сетка на её превью) — вдоль диагонали кадра, как прежняя: в своей системе
    // ось x — вдоль кровати (изголовье в −x, изножье у x = 0,1), z — поперёк (середина постели — z = 0,72)
    const bed = new THREE.Group()
    const ax = new THREE.Vector2(0.938, 1.384).normalize()
    bed.position.set(0.361, 0, -1.705)
    bed.rotation.y = Math.atan2(-ax.y, ax.x)
    scene.add(bed)
    // подлёт к кровати — к пицце и комиксам на ней, а не к середине пустого одеяла (рамка — по ним, когда лягут)
    const onBed = new THREE.Box3(new THREE.Vector3(-0.7, 0.56, -2.8), new THREE.Vector3(0.05, 0.8, -1.65))
    ctx.item(bed, tr('Кровать'), [{ label: tr('Укрыться'), say: tr('Ещё пять минуточек…') }], onBed)
    // на постели: три комикса (Comics from Fallout 4) и пицца в коробке (Pizza box, PSX-Inspired Low-Poly Pizza Slice) —
    // места заданы в системе кровати, высота — по одеялу под ними; всё слегка парит, можно взять и покрутить
    const LEN = 2.25 // длина кровати, м
    // точные габариты (по вершинам): у повёрнутых внутри моделей обычная рамка раздута, по ней всё выходило мельче
    const exact = (o: THREE.Object3D) => (o.updateMatrixWorld(true), new THREE.Box3().setFromObject(o, true))
    void Promise.all([glb('sleep/bed.glb', 1), glb('sleep/comics.glb', 0.011), glb('sleep/pizza_box.glb', 0.13), glb('sleep/pizza_slice.glb', 0.012)]).then(([frame, set, box, slice]) => {
      const sz = exact(frame).getSize(new THREE.Vector3())
      frame.scale.setScalar(LEN / Math.max(sz.x, sz.z))
      frame.position.set(-1.0, 0, 0.72) // середина модели — где была середина постели
      if (sz.z > sz.x) frame.rotation.y = Math.PI / 2 // длинной стороной вдоль оси кровати
      frame.scale.z *= (1.46 * Math.max(sz.x, sz.z)) / (LEN * Math.min(sz.x, sz.z)) // ширина — как у прежней (1,46 м), двуспальная не влезала в кадр
      bed.add(frame)
      scene.updateMatrixWorld(true)
      const ray = new THREE.Raycaster()
      const down = new THREE.Vector3(0, -1, 0)
      const topAt = (u: number, v: number, what: THREE.Object3D) => {
        const p = bed.localToWorld(new THREE.Vector3(u, 0, v))
        ray.set(new THREE.Vector3(p.x, 3, p.z), down)
        return { p, y: ray.intersectObject(what, true)[0]?.point.y ?? 0.6 }
      }
      const onTop = (u: number, v: number, obj: THREE.Object3D, ry: number, tilt: number) => {
        const { p, y } = topAt(u, v, frame)
        obj.rotation.set(tilt, ry, 0) // брошен как попало, но чуть наклонён к камере — видно целиком, а не ребром
        obj.position.set(p.x, 0, p.z)
        obj.position.y = y + 0.015 - exact(obj).min.y // низ предмета — чуть над одеялом
        scene.add(obj)
        ctx.spin(obj, { idle: 0.25, sway: 0.1, tilt: 0.03, float: 0.012 })
        onBed.union(exact(obj))
      }
      onBed.makeEmpty()
      set.updateMatrixWorld(true)
      const books: THREE.Mesh[] = []
      set.traverse((o) => (o as THREE.Mesh).isMesh && books.push(o as THREE.Mesh))
      // разбросаны: каждый повёрнут по-своему и наклонён по-своему
      const spots: [number, number, number, number][] = [
        [-1.2, 0.3, 0.7, 0.32],
        [-0.05, 0.38, 2.5, 0.28],
        [-0.62, 0.12, -1.05, 0.42],
      ]
      books.slice(0, 3).forEach((m, i) => {
        const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
        geo.computeBoundingBox()
        const c = geo.boundingBox!.getCenter(new THREE.Vector3())
        geo.translate(-c.x, -c.y, -c.z) // крутится вокруг своей середины
        const book = new THREE.Mesh(geo, m.material)
        book.castShadow = true
        const g = new THREE.Group()
        g.scale.setScalar(2)
        g.add(book)
        onTop(spots[i][0], spots[i][1], g, spots[i][2], spots[i][3])
      })
      // кусок — по центру крышки коробки, вплотную
      const w = new THREE.Group()
      w.add(box)
      const bb = exact(box)
      const sb = exact(slice)
      slice.position.set(bb.getCenter(new THREE.Vector3()).x, bb.max.y - sb.min.y + 0.002, bb.getCenter(new THREE.Vector3()).z)
      w.add(slice)
      w.scale.setScalar(2)
      onTop(-0.45, 0.55, w, -0.65, 0.3)
    })
    // неоновая вывеска слева от телевизора, за надписью «Zzz…» (Sketchfab: Woman in Martini Neon Sign): трубки светятся сами, вокруг — розовый отсвет
    const neonLight = new THREE.PointLight(0xff4fb8, 0.9, 2.6, 1.6)
    neonLight.position.set(-0.47, 1.62, -2.75)
    scene.add(neonLight)
    void glb('sleep/neon_martini.glb', 0.0064).then((sign) => {
      sign.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.castShadow = false
        m.receiveShadow = false
        m.material = new THREE.MeshBasicMaterial({ color: /martini|glass/i.test(m.name + (m.parent?.name ?? '')) ? 0x6ff4ff : 0xff5ac8 })
      })
      const g = new THREE.Group()
      g.add(sign)
      g.rotation.x = Math.PI / 2 // модель лежит плашмя — встаёт на стену лицом к комнате
      const holder = new THREE.Group()
      holder.position.set(-0.47, 1.47, -2.96)
      holder.add(g)
      // трубки в модели тонкие и плоские — толще их делают копии вокруг, сдвинутые на пару миллиметров по стене
      const R = 0.0035
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const c = g.clone()
        c.position.set(Math.cos(a) * R, Math.sin(a) * R, -0.001)
        holder.add(c)
      }
      scene.add(holder)
      // подлёт к вывеске: рамка ниже неё — вывеска в верхней части кадра, меню под ней на пустой стене
      const nb = new THREE.Box3().setFromObject(holder, true)
      const frameN = nb.clone().translate(new THREE.Vector3(0, -0.25, 0))
      ctx.item(holder, tr('Неоновая вывеска'), [{ label: tr('Помигать'), say: tr('Бз-з-з… Красиво мигает.') }], frameN, 'left-[3%] top-[56%]')
    })

    // свет: синее мерцание телевизора, тусклая ночь, плафон почти не светит
    scene.add(new THREE.HemisphereLight(0x5a50a0, 0x100c10, 0.6))
    const tvl = softPoint(0x9ab8ff, 1.0, 4, 1.3, 10)
    tvl.position.set(0.32, 1.45, -1.9)
    scene.add(tvl)
    const lamp = softPoint(0xb0a0ff, 0.7, 5, 1.2, 14)
    lamp.position.set(0, 2.5, -1.9)
    scene.add(lamp)
    return {
      tick: (t) => {
        tvl.intensity = 0.9 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.08
        neonLight.intensity = Math.sin(t * 0.7) > 0.97 && Math.sin(t * 31) > 0 ? 0.15 : 0.9 // неон изредка моргает
      },
    }
  },
}
