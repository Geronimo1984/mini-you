import * as THREE from 'three'
import { block, canvasTex, mat, paint, plane, rnd, softPoint, std, woodTex, type RoomDef } from './kit'
import { realModel } from './models'
import { GIFTS, giftLeft, giftState, openGift } from '../../lib/gifts'

// Трофеи из ролика (trophy/*.webp, 540×960): смотрим поверх открытой подарочной коробки (бумага с Санта-Клаусами,
// картонные клапаны), из неё вылетает и крутится коробка PolyStation; позади — ёлка с шарами и гирляндой, тёмный
// комод, обои с цветами, грамота в рамке, тёмная дверь справа. Пол y = 0, край подарка — y = 0,35.
// Стороны коробки, бумага и грамота вырезаны из кадров ролика (ps1_models/source/trophy_tex.py).

const TEX = `${import.meta.env.BASE_URL}textures/trophy/`

/** Красный бок коробки с вертикальной надписью. */
const sideTex = () =>
  canvasTex(64, 192, (g) => {
    g.fillStyle = '#c8141c'
    g.fillRect(0, 0, 64, 192)
    g.save()
    g.translate(40, 170)
    g.rotate(-Math.PI / 2)
    g.fillStyle = '#fff'
    g.font = 'bold italic 22px Arial'
    g.fillText('PolyStation', 0, 0)
    g.restore()
  })

/** Еловые лапы: тёмная хвоя с прожилками. */
const needles = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#0c2a1a'
    g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = rnd() > 0.5 ? 'rgba(60,120,80,0.7)' : 'rgba(0,10,4,0.8)'
      const x = rnd() * 64
      const y = rnd() * 64
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (rnd() - 0.5) * 8, y + 4 + rnd() * 4)
      g.stroke()
    }
  }, [4, 2])

function tree() {
  // ёлка из ярусов лап: каждая лапа — узкий конус хвои, наклонённый наружу и вниз; ствол; шары, гирлянда
  const g = new THREE.Group()
  const m = mat({ map: needles(), emissive: 0x06180c })
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.1, 8), std({ color: 0x3a2414, roughness: 0.9 }))
  trunk.position.y = 1.05
  g.add(trunk)
  const branchGeo = new THREE.ConeGeometry(0.07, 1, 6)
  branchGeo.translate(0, 0.5, 0) // основание лапы — у ствола
  const tiers = 9
  let count = 0
  const mats: THREE.Matrix4[] = []
  const o = new THREE.Object3D()
  for (let t = 0; t < tiers; t++) {
    const y = 0.25 + t * 0.21
    const len = 0.78 * (1 - t / (tiers + 1)) + 0.08
    const n = 9 - Math.floor(t / 2)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * 0.4 + rnd() * 0.3
      o.position.set(0, y, 0)
      o.rotation.set(0, -a, 0)
      o.rotateZ(-(Math.PI / 2 - 0.35 - rnd() * 0.2)) // лапа смотрит наружу и чуть вниз
      o.scale.set(1.4, len, 1.4)
      o.updateMatrix()
      mats.push(o.matrix.clone())
      count++
    }
  }
  const branches = new THREE.InstancedMesh(branchGeo, m, count)
  mats.forEach((mx, i) => branches.setMatrixAt(i, mx))
  branches.castShadow = true
  branches.receiveShadow = true
  g.add(branches)
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 8), m)
  top.position.y = 2.12
  g.add(top)
  // шары и огоньки гирлянды по поверхности кроны
  const colors = [0xd8a020, 0xd82820, 0x2050d0, 0xc8c8d8]
  const bulbs: THREE.Mesh[] = []
  for (let i = 0; i < 46; i++) {
    const h = 0.25 + rnd() * 1.75
    const r = (0.78 * (1 - (h - 0.25) / 2.0) + 0.08) * 0.92
    const a = rnd() * Math.PI * 2
    const big = i % 3 === 0
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(big ? 0.055 : 0.018, 12, 8),
      big ? std({ color: colors[i % 4], metalness: 0.7, roughness: 0.2 }) : new THREE.MeshBasicMaterial({ color: [0xff4ad0, 0x40ff60, 0x4a80ff, 0xffd040][i % 4] }),
    )
    s.position.set(Math.cos(a) * r, h - (big ? 0.05 : 0), Math.sin(a) * r)
    if (!big) bulbs.push(s)
    g.add(s)
  }
  // мишура: тонкая золотая спираль вокруг кроны
  const pts: THREE.Vector3[] = []
  for (let k = 0; k <= 120; k++) {
    const f = k / 120
    const h = 0.3 + f * 1.7
    const r = (0.78 * (1 - (h - 0.25) / 2.0) + 0.08) * 0.95
    pts.push(new THREE.Vector3(Math.cos(f * Math.PI * 9) * r, h, Math.sin(f * Math.PI * 9) * r))
  }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.004, 4), std({ color: 0xb89030, metalness: 0.8, roughness: 0.4 })))
  const twinkle = (t: number) => bulbs.forEach((b, i) => (b.visible = Math.sin(t * 2.2 + i * 1.7) > -0.6)) // гирлянда мигает
  return { g, twinkle }
}

/** Комод: корпус, ящики с латунными ручками. */
function chest() {
  const g = new THREE.Group()
  const wood = mat({ map: woodTex('#2a1a12', [1, 1]) })
  g.add(block(0.9, 0.8, 0.45, wood, 0, 0, 0))
  for (let i = 0; i < 3; i++) {
    g.add(block(0.82, 0.22, 0.015, wood, 0, 0.06 + i * 0.25, 0.23))
    for (const x of [-0.22, 0.22]) {
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), std({ color: 0xc8a050, metalness: 0.7, roughness: 0.3 }))
      k.position.set(x, 0.17 + i * 0.25, 0.25)
      g.add(k)
    }
  }
  return g
}

export const trophy: RoomDef = {
  w: 540,
  h: 960,
  // камера и расстановка — лучами кадра 000 (коробка ещё в глубине): края подарка, основание ёлки, верх комода, грамота
  vfov: 50,
  cam: [0, 1.25, 1.6],
  look: [0, 0.6, -0.4],
  tint: [1.0, 0.86, 1.05],
  build(scene, ctx) {
    const load = (f: string) => {
      const t = ctx.loader.load(TEX + f)
      t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    // комната: обои, пол, грамота, тёмный комод и дверь
    const wall = plane(6, 3, mat({ map: paint('#5a4a5e', 0.12, [3, 2]) }))
    wall.position.set(0, 1.5, -2.1)
    scene.add(wall)
    const floor = plane(6, 6, mat({ map: woodTex('#3a2618', [3, 3]) }))
    floor.rotation.x = -Math.PI / 2
    scene.add(floor)
    const cert = plane(0.36, 0.26, mat({ map: load('cert.png') }))
    cert.position.set(-0.18, 1.58, -2.08)
    scene.add(cert)
    scene.add(block(0.4, 0.3, 0.03, mat({ color: 0x1a0e08 }), -0.18, 1.43, -2.1)) // рамка
    // в комнате трофеев нажимается только подарок: у мебели нет меню и подлёта (комод за подарком перехватывал
    // промахи по коробке — камера влетала в неё и всплывало «Комод»)
    const ch = chest()
    ch.position.set(0.2, 0, -1.95)
    scene.add(ch)
    scene.add(block(0.35, 2.2, 0.05, mat({ color: 0x120e14 }), 0.85, 0, -2.06)) // дверь
    const t = tree()
    t.g.position.set(-0.6, 0, -1.5)
    scene.add(t.g)
    // подарочная коробка под нами — та же, что скачет на подушке в главной комнате: бирюзовая бумага с красной
    // лентой посередине каждой стенки и клапана, бант спереди; картонное дно
    const giftPaper = (ribbon: 'v' | 'h' | 'edgeL' | 'edgeR') =>
      canvasTex(128, 128, (g) => {
        g.fillStyle = '#4a96a0'
        g.fillRect(0, 0, 128, 128)
        for (let i = 0; i < 260; i++) {
          g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,30,40,0.08)' // фактура бумаги
          g.fillRect(rnd() * 128, rnd() * 128, 2, 2)
        }
        g.fillStyle = '#c42a26'
        if (ribbon === 'v') g.fillRect(56, 0, 16, 128)
        if (ribbon === 'h') g.fillRect(0, 56, 128, 16)
        if (ribbon === 'edgeL') g.fillRect(120, 0, 8, 128) // у края, где клапаны сходятся, — половина ленты
        if (ribbon === 'edgeR') g.fillRect(0, 0, 8, 128)
        g.fillStyle = 'rgba(255,255,255,0.18)'
        if (ribbon === 'v') g.fillRect(58, 0, 3, 128) // блик на ленте
        if (ribbon === 'h') g.fillRect(0, 58, 128, 3)
      })
    const paper = mat({ map: giftPaper('v') })
    const card = mat({ map: woodTex('#8a6a3a', [2, 1]) })
    const W = 1.23
    const D = 1.13
    const H = 0.35
    const F = 0.273 // передний край подарка
    scene.add(block(W, H, 0.02, paper, 0, 0, F))
    scene.add(block(0.02, H, D, paper, -W / 2, 0, F - D / 2))
    scene.add(block(0.02, H, D, paper, W / 2, 0, F - D / 2))
    scene.add(block(W, H, 0.02, paper, 0, 0, F - D))
    scene.add(block(W, 0.02, D, card, 0, 0.02, F - D / 2))
    // клапаны раскрыты наружу: петля — на краю коробки
    // closed — угол, при котором клапан лёг внутрь поверх проёма (через верх, не сквозь стенку)
    const flaps: { pivot: THREE.Group; open: [number, number]; closed: [number, number] }[] = []
    const flap = (w: number, d: number, at: [number, number], off: [number, number], rot: [number, number], closed: [number, number], lift = 0) => {
      const pivot = new THREE.Group()
      pivot.position.set(at[0], H + lift, at[1])
      const f = block(w, 0.015, d, mat({ map: giftPaper(off[0] < 0 ? 'edgeL' : off[0] > 0 ? 'edgeR' : 'h') }), off[0], 0, off[1])
      pivot.add(f)
      pivot.rotation.set(rot[0], 0, rot[1])
      scene.add(pivot)
      flaps.push({ pivot, open: rot, closed })
    }
    // боковые клапаны — по полширины: закрывшись, сходятся посередине и прячут коробку целиком, без щели
    flap(W / 2, D, [-W / 2, F - D / 2], [-W / 4, 0], [0, 0.5], [0, -Math.PI])
    flap(W / 2, D, [W / 2, F - D / 2], [W / 4, 0], [0, -0.5], [0, Math.PI])
    flap(W, 0.4, [0, F - D], [0, -0.2], [-0.5, 0], [Math.PI, 0], 0.016) // ложится поверх боковых
    // бант на передней стенке, у верхнего края — тот же, что у подарка на подушке в спальне (Gift — zhixson, CC BY):
    // из ленты модели берём только сам бант — всё, что выше крышки коробки
    void realModel('trophy/wrap_box.glb', 1, 'max').then((m) => {
      m.updateMatrixWorld(true)
      let ribbon: THREE.Mesh | null = null
      m.traverse((o) => /Ribbon/.test(o.name) && (o as THREE.Mesh).isMesh && (ribbon = o as THREE.Mesh))
      if (!ribbon) return
      const rib = ribbon as THREE.Mesh
      const geo = (rib.geometry.index ? rib.geometry.toNonIndexed() : rib.geometry.clone()).applyMatrix4(rib.matrixWorld)
      geo.computeBoundingBox()
      const { min, max } = geo.boundingBox!
      const cut = min.y + (max.y - min.y) * (15.6 / 22.83) // крышка коробки модели — на 15,24 из 22,83 по высоте ленты
      const pos = geo.attributes.position
      const keep: number[] = []
      for (let i = 0; i < pos.count; i += 3) if (pos.getY(i) > cut && pos.getY(i + 1) > cut && pos.getY(i + 2) > cut) keep.push(i, i + 1, i + 2)
      const out = new THREE.BufferGeometry()
      for (const name of Object.keys(geo.attributes)) {
        const at = geo.attributes[name]
        const arr = new Float32Array(keep.length * at.itemSize)
        keep.forEach((src, j) => {
          for (let c = 0; c < at.itemSize; c++) arr[j * at.itemSize + c] = at.array[src * at.itemSize + c]
        })
        out.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize))
      }
      out.computeBoundingBox()
      const bb = out.boundingBox!
      const c = bb.getCenter(new THREE.Vector3())
      out.translate(-c.x, -bb.min.y, -c.z)
      const bow = new THREE.Mesh(out, rib.material)
      const w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z)
      bow.scale.setScalar(0.3 / w) // шириной ~30 см — по размеру большой коробки
      bow.rotation.x = Math.PI / 2 - 0.35 // бант стоит на стенке, развёрнут к камере сверху
      bow.position.set(0, H - 0.06, F + 0.01)
      bow.castShadow = true
      scene.add(bow)
    })
    // коробка PolyStation: лицо, оборот, красные бока — крутится сама и пальцем
    const side = mat({ map: sideTex() })
    const ps = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.33, 0.13), [side, side, side, side, mat({ map: load('ps_front.png'), emissive: 0x202020, emissiveMap: load('ps_front.png') }), mat({ map: load('ps_back.png'), emissive: 0x202020, emissiveMap: load('ps_back.png') })])
    ps.castShadow = true
    ps.scale.setScalar(1.5) // крупнее — главный трофей
    const s = new THREE.Group()
    const pop = new THREE.Group() // внутренняя группа — для «распаковки», вращение и парение — у внешней
    pop.add(ps)
    s.add(pop)
    s.position.set(0, 0.75, -0.6)
    scene.add(s)
    ctx.spin(s, { idle: 0.3, tilt: 0.18, float: 0.015 })
    // меню у подарка нет: над ним мигает кнопка ✕ — нажатие сразу распаковывает
    // подарки (lib/gifts): раз в сутки — новый. Пока он ждёт, в руках закрытая коробка в обёртке (Gift — zhixson,
    // CC BY) и над ней крутится кнопка ✕; нажатие — распаковка, вылетает случайный ещё не открытый подарок.
    // Модели грузятся по одной, когда нужны: по размеру — как коробка PolyStation, центром — в середине, лицом к нам
    const WRAP = 'wrap'
    const loaded = new Map<string, Promise<THREE.Object3D>>()
    const centered = (m: THREE.Object3D, rot?: [number, number]) => {
      const w = new THREE.Group()
      // стекло с преломлением (экран Game Boy Color) рисует всю сцену второй раз за кадр — меняем на простую полупрозрачность
      m.traverse((o) => {
        const mt = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined
        if (mt?.transmission) Object.assign(mt, { transmission: 0, transparent: true, opacity: 0.2, depthWrite: false })
      })
      m.rotation.set(rot?.[0] ?? 0, rot?.[1] ?? 0, 0)
      w.add(m)
      w.updateMatrixWorld(true)
      m.position.sub(new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3()))
      return w
    }
    const giftModel = (id: string) => {
      if (!loaded.has(id)) {
        const g = GIFTS.find((x) => x.id === id)
        loaded.set(
          id,
          id === WRAP
            ? realModel('trophy/wrap_box.glb', 0.55, 'max').then((m) => (m.traverse((o) => /Placation/.test(o.name) && (o.visible = false)), centered(m))) // без плоской подложки модели
            : !g?.file
              ? Promise.resolve(ps)
              : realModel(`trophy/${g.file}.glb`, 0.6, 'max').then((m) => centered(m, g.rot)),
        )
      }
      return loaded.get(id)!
    }
    const shown = new Map<string, THREE.Object3D>()
    let held = 'polystation' // что сейчас в руках
    let next = held // что вылетит после распаковки
    const showGift = (id: string) => {
      const o = shown.get(id)
      if (!o) return false
      pop.remove(...pop.children)
      pop.add(o)
      held = id
      window.dispatchEvent(new CustomEvent('gift-held', { detail: id })) // подпись под подарком на экране трофеев
      return true
    }
    const want = (id: string) => void giftModel(id).then((o) => (shown.set(id, o), id === next && unbox < 0 && showGift(id)))
    // кнопка ✕ над коробкой: крутится монеткой и пульсирует — зовёт нажать
    const cross = canvasTex(128, 128, (g) => {
      const r = g.createRadialGradient(56, 50, 8, 64, 64, 60)
      r.addColorStop(0, '#5a5a66')
      r.addColorStop(1, '#16161c')
      g.fillStyle = r
      g.beginPath()
      g.arc(64, 64, 60, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#8ab4ff'
      g.lineWidth = 12
      g.lineCap = 'round'
      g.shadowColor = '#4a8aff'
      g.shadowBlur = 14
      g.beginPath()
      g.moveTo(40, 40)
      g.lineTo(88, 88)
      g.moveTo(88, 40)
      g.lineTo(40, 88)
      g.stroke()
    })
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.09, 40), new THREE.MeshBasicMaterial({ map: cross, transparent: true, side: THREE.DoubleSide, toneMapped: false }))
    sign.visible = false
    scene.add(sign)
    // что в руках при входе: подарок готов — коробка в обёртке, нет — последний открытый
    const ready = () => giftLeft() === 0
    next = ready() ? WRAP : (giftState().opened.at(-1) ?? 'polystation')
    want(next)
    // конфетти для распаковки
    const bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.018, 0.01), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 90)
    const palette = [0xff3a5a, 0xffd23a, 0x3ad0ff, 0x7aff5a, 0xff8af0, 0xffffff].map((c) => new THREE.Color(c))
    const conf = Array.from({ length: 90 }, (_, i) => {
      bits.setColorAt(i, palette[i % palette.length])
      return { v: new THREE.Vector3(), p: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(rnd() * 8, rnd() * 8, rnd() * 8) }
    })
    bits.visible = false
    bits.frustumCulled = false
    scene.add(bits)
    let unbox = -1 // время начала распаковки
    const easeOut = (x: number) => 1 - Math.pow(1 - THREE.MathUtils.clamp(x, 0, 1), 3)
    const easeIn = (x: number) => Math.pow(THREE.MathUtils.clamp(x, 0, 1), 2)
    const back = (x: number) => {
      // разлёт с перелётом и возвратом
      x = THREE.MathUtils.clamp(x, 0, 1)
      const c = 2.2
      return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
    }
    let now = 0
    const animate = (t: number) => {
      now = t
      if (unbox < 0) return
      const e = t - unbox
      const inY = 0.13 - 0.75 // внутри подарка: верх коробки ниже закрытых клапанов
      // 0–0,6 с: коробка ныряет в подарок, 0,4–0,9: клапаны закрываются, 0,9–1,5: подарок вздрагивает,
      // 1,5–2,1: клапаны распахиваются, коробка вылетает вверх с оборотом, 2,1–2,8: успокаивается
      let y = 0
      let turn = 0
      if (e < 0.6) y = inY * easeIn(e / 0.6)
      else if (e < 1.5) y = inY
      else y = inY * (1 - back((e - 1.5) / 0.7))
      if (e > 1.5) turn = easeOut((e - 1.5) / 1.1) * Math.PI * 2
      pop.position.y = y
      if (e > 1.0 && held !== next) showGift(next) // подменяем, пока коробка спрятана в подарке
      // пока коробка в подарке — стоит ровно (покачивание внешней группы гасим), к концу вылета снова качается
      const upright = new THREE.Quaternion().copy(s.quaternion).invert()
      const calm = e < 1.9 ? 1 : 1 - THREE.MathUtils.clamp((e - 1.9) / 0.6, 0, 1)
      pop.quaternion.slerpQuaternions(new THREE.Quaternion(), upright, calm).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn))
      // в подарок большая коробка не влезает: ныряя, сжимается до прежнего размера, вылетая — растёт обратно
      const k = 0.4 // в подарке — маленький: любой подарок целиком под закрытыми клапанами, не просвечивает сквозь них
      const small = e < 0.6 ? 1 - (1 - k) * easeIn(e / 0.6) : e < 1.5 ? k : k + (1 - k) * easeOut((e - 1.5) / 0.6)
      pop.scale.setScalar(small * (e > 1.5 && e < 2.3 ? 1 + Math.sin(((e - 1.5) / 0.8) * Math.PI) * 0.12 : 1))
      const shut = e < 0.4 ? 0 : e < 0.9 ? easeOut((e - 0.4) / 0.5) : e < 1.5 ? 1 : 1 - back((e - 1.5) / 0.5)
      const shake = e > 0.9 && e < 1.5 ? Math.sin(e * 60) * 0.02 * Math.sin(((e - 0.9) / 0.6) * Math.PI) : 0
      for (const f of flaps) f.pivot.rotation.set(THREE.MathUtils.lerp(f.open[0], f.closed[0], shut) + shake, 0, THREE.MathUtils.lerp(f.open[1], f.closed[1], shut) + shake)
      // конфетти — в момент вылета
      if (e >= 1.5 && !bits.visible) {
        bits.visible = true
        for (const c of conf) {
          c.p.set((rnd() - 0.5) * 0.5, 0.36, F - D / 2 + (rnd() - 0.5) * 0.5)
          c.v.set((rnd() - 0.5) * 1.6, 1.4 + rnd() * 1.6, (rnd() - 0.5) * 1.6 + 0.4)
        }
      }
      if (bits.visible) {
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        const sc = new THREE.Vector3(1, 1, 1)
        for (const [i, c] of conf.entries()) {
          c.v.y -= 2.4 / 60
          c.v.multiplyScalar(0.985)
          c.p.addScaledVector(c.v, 1 / 60)
          c.r.set(c.r.x + c.w.x / 60, c.r.y + c.w.y / 60, c.r.z + c.w.z / 60)
          bits.setMatrixAt(i, m.compose(c.p, q.setFromEuler(c.r), sc))
        }
        bits.instanceMatrix.needsUpdate = true
      }
      if (e > 4.5) {
        unbox = -1
        bits.visible = false
        pop.position.y = 0
        pop.quaternion.identity()
        pop.scale.setScalar(1)
        ctx.view(null)
      }
    }

    // полка полученных подарков — на стене над комодом, четыре яруса: каждый открытый подарок стоит маленьким.
    // Нажатие по полке или подарку — подлёт к нему; дальше ◀ ▶ и свайп листают подарки по порядку (экран трофеев
    // рисует стрелки по событию gift-browse), пальцем подарок крутится; «Назад» и нажатие мимо — обратно
    const SHELF = { x: 0.42, z: -2.0, w: 0.8, rows: [1.0, 1.26, 1.52, 1.78], per: 7 }
    const shelf = new THREE.Group()
    const plank = mat({ map: woodTex('#6a4a2a', [2, 1]) })
    for (const y of SHELF.rows) {
      shelf.add(block(SHELF.w, 0.025, 0.2, plank, SHELF.x, y - 0.025, SHELF.z))
      for (const dx of [-SHELF.w / 2 + 0.06, SHELF.w / 2 - 0.06]) shelf.add(block(0.02, 0.06, 0.14, mat({ color: 0x2a2018 }), SHELF.x + dx, y - 0.085, SHELF.z - 0.03)) // кронштейны
    }
    scene.add(shelf)
    // подсветка полки: тёплый свет перед ней мягко «дышит» — видно, что подарки можно выбрать, они не теряются в темноте
    const shelfLight = softPoint(0xffe2b0, 1.3, 1.6, 1.2, 8)
    shelfLight.position.set(SHELF.x, SHELF.rows.at(-1)! + 0.45, SHELF.z + 0.45) // сверху-спереди, не на линии взгляда
    scene.add(shelfLight)
    // над полкой — та же мигающая кнопка ✕, что над подарком в руках: полку можно нажать
    const shelfSign = new THREE.Mesh(new THREE.CircleGeometry(0.06, 40), sign.material)
    shelfSign.position.set(SHELF.x, SHELF.rows[0] + 0.17, SHELF.z + 0.16) // у нижнего яруса, где подарки, — в кадре
    shelf.add(shelfSign) // в группе полки: нажатие по кнопке — как по полке
    // по полке трудно попасть: за подарками — невидимая мишень крупнее полки (нажатие по подарку — ему, он впереди)
    const target = new THREE.Mesh(new THREE.PlaneGeometry(SHELF.w + 0.3, SHELF.rows.at(-1)! - SHELF.rows[0] + 0.5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    target.position.set(SHELF.x, (SHELF.rows[0] + SHELF.rows.at(-1)!) / 2 + 0.05, SHELF.z - 0.09)
    shelf.add(target)
    const shelfGlow: THREE.MeshStandardMaterial[] = [] // свечение подарков на полке — только издали (вблизи засвет)
    const onShelf: { id: string; holder?: THREE.Group; at: [number, number, number]; yaw: number; lie: boolean }[] = [] // по порядку мест на полке
    const shelfSlot = (i: number): [number, number, number] => {
      const row = SHELF.rows[Math.min(SHELF.rows.length - 1, Math.floor(i / SHELF.per))]
      const col = i % SHELF.per
      return [SHELF.x - SHELF.w / 2 + 0.06 + col * ((SHELF.w - 0.12) / (SHELF.per - 1)), row, SHELF.z + 0.02]
    }
    const HALF = 0.5 // поворот подарков на полке, рад
    const LEAN = 0.24 // наклон прислонённых к стене, рад
    const WALL = -2.085 // плоскость стены за полкой
    // Polaroid в самой модели наклонён (верх смотрит в сторону UP) — на полке ставим на дно
    const level = (m: THREE.Object3D) => {
      const UP = new THREE.Vector3(0.285, 0.933, 0.221).normalize()
      const w = new THREE.Group()
      m.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0, 1, 0)))
      return w.add(m)
    }
    const putOnShelf = (id: string) => {
      if (onShelf.some((x) => x.id === id)) return
      const g = GIFTS.find((x) => x.id === id)
      const lean = g?.pose === 'lean'
      const slot: (typeof onShelf)[number] = { id, at: shelfSlot(onShelf.length), yaw: lean ? 0 : HALF, lie: g?.pose === 'lie' }
      onShelf.push(slot)
      const small = g?.file ? realModel(`trophy/${g.file}.glb`, 0.12, 'max').then((m) => centered(id === 'polaroid' ? level(m) : m, slot.lie || id === 'polaroid' ? undefined : g.rot)) : Promise.resolve(centered(ps.clone(), undefined))
      void small.then((o) => {
        if (!g?.file) o.scale.setScalar(0.12 / (0.44 * 1.5)) // коробка PolyStation — по размеру остальных
        const holder = new THREE.Group()
        if (lean) o.rotation.x = -LEAN // верхом к стене
        // по точкам модели (true), а не по рамкам деталей: у наклонённых рамка больше вещи — та висела над доской
        o.position.y -= new THREE.Box3().setFromObject(o, true).min.y // стоит на доске
        holder.add(o)
        holder.position.set(...slot.at)
        holder.rotation.y = slot.yaw // полубоком: видны лицо и бок коробки — объёмно; прислонённые — ровно вдоль стены
        if (lean) {
          slot.at[2] += WALL - new THREE.Box3().setFromObject(holder, true).min.z // верхний край касается стены
          holder.position.z = slot.at[2]
        }
        // свой материал с лёгким свечением текстуры — на тёмной стене подарок виден и зовёт нажать (у большого подарка
        // в руках материал прежний: модель та же, материалы копируем)
        holder.traverse((m) => {
          const mm = m as THREE.Mesh
          if (!mm.isMesh) return
          mm.castShadow = true
          const glow = (x: THREE.Material) => {
            // материал без освещения (PS2 Memory Card) и так яркий; свечение ему задавать нельзя: кадр обрывался ошибкой,
            // движок не освобождал память, и вместе со стеклом Game Boy Color уходило 4 ГБ в секунду (24.12.2026)
            if (!(x as THREE.MeshStandardMaterial).isMeshStandardMaterial) return x
            const c = (x as THREE.MeshStandardMaterial).clone()
            Object.assign(c, { roughness: 1, metalness: 0 }) // матовые — без блика от подсветки полки, вблизи не засвечивает
            if (c.map) Object.assign(c, { emissive: new THREE.Color(0xffffff), emissiveMap: c.map, emissiveIntensity: 0.35 })
            shelfGlow.push(c)
            return c
          }
          mm.material = Array.isArray(mm.material) ? mm.material.map(glow) : glow(mm.material)
        })
        shelf.add(holder)
        slot.holder = holder
      })
    }
    new Set(giftState().opened).forEach(putOnShelf)
    let browse = -1 // какой подарок с полки рассматриваем
    window.dispatchEvent(new CustomEvent('gift-browse', { detail: null })) // комната собрана заново — стрелок полки нет
    let near = 1 // приближение камеры к подарку: колесо, щипок и нажатие по нему, 0,6 — ближе всего, 1,5 — дальше
    const look = () => {
      const { at, lie } = onShelf[browse]
      // подлёт — прямо спереди; из-за подарка в руках он не мешает
      // лежащие плашмя — сверху-спереди, иначе видна одна кромка; не выше 0,19 — ярусы через 0,26
      const [up, mid] = lie ? [0.17 * Math.min(near, 1.1), 0.015] : [0.05 + 0.03 * near, 0.05]
      ctx.view(new THREE.Vector3(at[0], at[1] + up, at[2] + (lie ? 0.36 : 0.45) * near), new THREE.Vector3(at[0], at[1] + mid, at[2]))
    }
    const viewGift = (i: number) => {
      const was = onShelf[browse]
      was?.holder?.rotation.set(0, was.yaw, 0) // прежний встаёт на полку как стоял
      browse = (i + onShelf.length) % onShelf.length
      near = 1
      look()
      window.dispatchEvent(new CustomEvent('gift-browse', { detail: { id: onShelf[browse].id, i: browse, n: onShelf.length } }))
    }
    const stopBrowse = () => {
      if (browse < 0) return false
      onShelf[browse].holder?.rotation.set(0, onShelf[browse].yaw, 0)
      browse = -1
      ctx.view(null)
      window.dispatchEvent(new CustomEvent('gift-browse', { detail: null }))
      return true
    }
    const onStep = (e: Event) => browse >= 0 && viewGift(browse + (e as CustomEvent<number>).detail)
    window.addEventListener('gift-step', onStep)
    // рассматриваемый подарок крутится пальцем из любого места экрана (по маленькой коробке трудно попасть):
    // вбок — вокруг себя, вверх-вниз — наклон; колесо и два пальца — ближе и дальше
    const onScene = (e: Event) => {
      const el = e.target as Element | null
      return !!el?.closest?.('.scene-in') && !el.closest('button, input, textarea, .ps-panel, .list-scene')
    }
    let turn: { x: number; y: number } | null = null
    let turned = false
    let pinch = 0
    const onDown = (e: PointerEvent) => {
      turned = false
      turn = browse >= 0 && e.isPrimary && onScene(e) ? { x: e.clientX, y: e.clientY } : null
    }
    const onMove = (e: PointerEvent) => {
      const h = onShelf[browse]?.holder
      if (!turn || !h || !e.isPrimary || pinch) return
      h.rotation.y += (e.clientX - turn.x) * 0.012
      h.rotation.x = THREE.MathUtils.clamp(h.rotation.x + (e.clientY - turn.y) * 0.008, -0.9, 0.9)
      if (Math.hypot(e.clientX - turn.x, e.clientY - turn.y) > 2) turned = true
      turn = { x: e.clientX, y: e.clientY }
    }
    const onUp = () => (turn = null)
    const zoom = (k: number) => {
      if (browse < 0) return
      near = THREE.MathUtils.clamp(near * k, 0.6, 1.5)
      look()
    }
    const onWheel = (e: WheelEvent) => {
      if (browse < 0 || !onScene(e)) return
      e.preventDefault()
      zoom(Math.exp(e.deltaY * 0.0015))
    }
    const spread = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    const onTouchStart = (e: TouchEvent) => (pinch = browse >= 0 && e.touches.length === 2 ? spread(e) : 0)
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      const d = spread(e)
      zoom(pinch / d)
      pinch = d
    }
    const onTouchEnd = (e: TouchEvent) => e.touches.length < 2 && (pinch = 0)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd)
    const inShelf = (o: THREE.Object3D | null) => {
      for (; o; o = o.parent) if (o === shelf) return true
      return false
    }
    const shelfIndex = (o: THREE.Object3D | null) => {
      for (; o; o = o.parent) {
        const i = onShelf.findIndex((x) => x.holder === o)
        if (i >= 0) return i
      }
      return -1
    }

    // свет: тёплая лампа сверху, огоньки ёлки, тёмная ночная комната
    scene.add(new THREE.HemisphereLight(0x9a8aaa, 0x2a1a10, 1.2))
    const lamp = softPoint(0xffd8a8, 3.4, 6, 1.1, 12)
    lamp.position.set(0.3, 1.9, 0.4)
    scene.add(lamp)
    const lights = softPoint(0x80ff90, 0.6, 2, 1.5, 6)
    lights.position.set(-0.6, 1.0, -1.1)
    scene.add(lights)
    const start = (id: string) => {
      next = id
      want(id)
      putOnShelf(id) // новый подарок — сразу и на полку
      unbox = now
      ctx.view(new THREE.Vector3(0, 1.23, 1.45), new THREE.Vector3(0, 0.58, -0.42)) // чуть ближе общего вида — едва заметно
    }
    const inBox = (o: THREE.Object3D | null) => {
      for (; o; o = o.parent) if (o === s) return true
      return false
    }
    return {
      dispose: () => (
        window.removeEventListener('gift-step', onStep),
        window.removeEventListener('pointerdown', onDown),
        window.removeEventListener('pointermove', onMove),
        window.removeEventListener('pointerup', onUp),
        window.removeEventListener('wheel', onWheel),
        window.removeEventListener('touchstart', onTouchStart),
        window.removeEventListener('touchmove', onTouchMove),
        window.removeEventListener('touchend', onTouchEnd)
      ),
      back: () => stopBrowse(), // «Назад» — сначала из полки
      // свайп листает подарки, но не когда палец крутил подарок
      swipe: (dx) => (browse >= 0 ? (turned || viewGift(browse + (dx < 0 ? 1 : -1)), true) : false),
      tick: (time) => {
        // подарок дождался, пока мы в комнате, — в руках снова коробка в обёртке
        if (unbox < 0 && held !== WRAP && next !== WRAP && ready()) {
          next = WRAP
          want(WRAP)
        }
        sign.visible = unbox < 0 // кнопка ✕ над подарком — всегда, кроме самой распаковки
        if (sign.visible) {
          sign.position.set(s.position.x, s.position.y + 0.5 + Math.sin(time * 2.4) * 0.03, s.position.z)
          sign.rotation.y = time * 1.6
          sign.scale.setScalar(1 + Math.sin(time * 5) * 0.12)
        }
        t.twinkle(time)
        // издали полка мягко «дышит» светом и подарки светятся; вблизи (рассматриваем) — ровный неяркий свет, без засвета
        shelfLight.intensity = browse < 0 ? 1.3 + Math.sin(time * 1.8) * 0.35 : 0.35
        // вблизи — без свечения и чуть темнее: светлые обложки не расцветают пятном (свечение кадра, bloom)
        trophy.nearFill = browse < 0 ? 1 : 0 // подсветка подлёта висит в 15 см от коробки — у полки она и есть пятно-засвет
        for (const m of shelfGlow) (m.emissiveIntensity = browse < 0 ? 0.35 : 0), m.color.setScalar(browse < 0 ? 1 : 0.72)
        // подарки на полке чуть парят над доской — каждый в своём ритме
        onShelf.forEach((s, i) => s.holder && (s.holder.position.y = s.at[1] + 0.025 + Math.sin(time * 1.7 + i * 0.9) * 0.01))
        shelfSign.visible = browse < 0 && onShelf.length > 0
        shelfSign.rotation.y = time * 1.6
        shelfSign.scale.setScalar(1 + Math.sin(time * 5) * 0.12)
        lights.intensity = 0.5 + Math.sin(time * 2.2) * 0.15 // гирлянда мигает и подсвечивает
        animate(time)
      },
      // нажатие по подарку или по кнопке над ним: закрытая коробка — распаковка нового (его выбирает lib/gifts),
      // уже открытый — распаковать ещё раз его же
      tap: (hit) => {
        // полка: нажатие по подарку — к нему, по полке — к первому; пока рассматриваем, нажатие мимо полки — обратно
        if (inShelf(hit)) {
          const i = shelfIndex(hit)
          // по тому же подарку ещё раз — крупный план, как у выбранного предмета; ещё раз — обратно
          if (browse >= 0 && i === browse) zoom(near > 0.85 ? 0.6 / near : 1 / near)
          else viewGift(i >= 0 ? i : Math.max(0, browse))
          return true
        }
        if (stopBrowse()) return true
        if (!inBox(hit) && hit !== sign) return false
        if (unbox >= 0) return true // во время распаковки нажатие ничего не делает — и не открывает меню с одной кнопкой «Назад»
        if (held === WRAP) {
          const id = openGift()
          if (id) start(id)
        } else start(held)
        return true
      },
    }
  },
}
