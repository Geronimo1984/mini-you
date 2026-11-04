import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { block, canvasTex, mat, paint, plane, rnd, softPoint, std, woodTex, type RoomDef } from './kit'
import { albums } from './cds'
import { lavaLamp, mouse } from './props'

// Стол с лава-лампой из кадра привычек (desk.jpg, 599×900): смотрим сверху-слева на угол стола — башня с дисками
// под доской-полкой, слева лава-лампа, на столе мышь и коробка The Sims 2, справа окно с жалюзи; всё в синем свете
// лампы, по столу — полосы лунного света из жалюзи. Столешница y = 0, перед башни z = 0.
// Камера и положения предметов сняты с кадра (подгонка по углам башни, ошибка ~7 px; точки предметов — лучом на стол).

const TEX = `${import.meta.env.BASE_URL}textures/desk/`
const TOWER = { w: 0.42, h: 0.977, d: 0.36 }

/** Плоскость по четырём точкам (лв, пв, пн, лн) с картинкой ровно по углам — как постеры главной комнаты. */
function quad(pts: THREE.Vector3[], map: THREE.Texture, m: (map: THREE.Texture) => THREE.Material) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2))
  geo.setIndex([0, 3, 1, 1, 3, 2])
  geo.computeVertexNormals()
  map.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(geo, m(map))
  mesh.receiveShadow = true
  return mesh
}

function blinds() {
  // окно справа от башни: рама и наклонные ламели
  const g = new THREE.Group()
  const slat = mat({ color: 0x9aa8f0, emissive: 0x2a3070 }) // жалюзи светятся лунным светом, как в кадре
  for (let y = 0.1; y < 1.7; y += 0.075) {
    const s = block(0.95, 0.008, 0.06, slat, 0.95, y, -0.36)
    s.rotation.x = -0.6
    g.add(s)
  }
  g.add(block(0.04, 1.8, 0.05, mat({ color: 0x3a3c78 }), 0.46, -0.1, -0.36)) // рама
  return g
}

export const desk: RoomDef = {
  w: 599,
  h: 900,
  vfov: 24.3,
  cam: [-0.876, 2.846, 3.265],
  look: [-0.477, 1.617, 1.739],
  tint: [0.85, 0.8, 1.2],
  build(scene, ctx) {
    const wood = mat({ map: woodTex('#7c7896', [2, 1]) })
    const loader = new THREE.TextureLoader()
    // стол: столешница, ножка справа спереди
    scene.add(block(2.6, 0.05, 1.3, wood, -1.0, -0.05, 0.0))
    scene.add(block(0.07, 0.95, 0.07, wood, 0.25, -1.0, 0.6))
    // стена за столом и пол
    const wall = plane(6, 4, mat({ map: paint('#2a2e78', 0.08, [3, 2]) }))
    wall.position.set(0, 0.8, -0.4)
    scene.add(wall)
    const floor = plane(6, 6, mat({ color: 0x14143a }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -1.0
    scene.add(floor)
    // башня с дисками: боковины-стойки, дно, доска-полка сверху, торцы дисков — вырезаны из кадра
    const { w, h, d } = TOWER
    scene.add(block(0.04, h, d, wood, -w / 2 + 0.02, 0, -d / 2 + 0.01))
    scene.add(block(0.04, h, d, wood, w / 2 - 0.02, 0, -d / 2 + 0.01))
    scene.add(block(w, 0.03, d, wood, 0, 0, -d / 2 + 0.01))
    scene.add(block(w - 0.08, h, 0.02, mat({ color: 0x0a0a20 }), 0, 0, -d + 0.02))
    scene.add(block(2.1, 0.055, 0.46, mat({ map: woodTex('#5a546e', [3, 1]) }), -0.8, h, -0.17)) // доска сверху
    // коробки дисков стопкой: у каждой — своя обложка сверху и корешок к нам; некоторые чуть выдвинуты.
    // Нажатие на диск — он выезжает, встаёт обложкой к нам, парит и крутится пальцем; «Назад» — на место
    const N = 17
    const cds = new THREE.Group()
    scene.add(cds)
    ctx.item(cds, tr('Диски'), [{ label: tr('Поставить диск'), say: tr('Включаю что-нибудь из девяностых. Громче!') }])
    const caseH = (h - 0.06) / N
    const plastic = std({ color: 0x1a1a2a, roughness: 0.2, metalness: 0.1 })
    const list = albums(loader)
    const discs: { mesh: THREE.Mesh; album: (typeof list)[number] }[] = []
    for (let i = 0; i < N; i++) {
      const al = list[i % list.length]
      const spine = mat({ map: al.spine, emissive: 0x404050, emissiveMap: al.spine })
      const cover = mat({ map: al.cover, emissive: 0x303040, emissiveMap: al.cover })
      const cd = new THREE.Mesh(new THREE.BoxGeometry(w - 0.09, caseH * 0.9, 0.3), [plastic, plastic, cover, plastic, spine, plastic])
      cd.position.set((rnd() - 0.5) * 0.01, 0.035 + caseH * (i + 0.5), -0.18 + (rnd() > 0.75 ? 0.025 : 0))
      cd.castShadow = true
      cd.receiveShadow = true
      cds.add(cd)
      discs.push({ mesh: cd, album: al })
    }
    // коробка The Sims 2: настоящая коробка (обложка сверху без мерцания, бока с логотипом) — парит над столом
    const corners = [[0.178, 0.022], [0.288, 0.519], [0.012, 0.609], [-0.138, 0.154]].map(([x, z]) => new THREE.Vector3(x, 0.07, z))
    const c = corners.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(0.25)
    const ax = corners[1].clone().sub(corners[0])
    const sims = new THREE.Group()
    sims.position.set(c.x, 0, c.z)
    sims.rotation.y = Math.atan2(ax.x, ax.z)
    const simsSide = canvasTex(256, 32, (g) => {
      g.fillStyle = '#0c1640'
      g.fillRect(0, 0, 256, 32)
      g.fillStyle = '#58d838'
      g.fillRect(0, 0, 256, 3)
      g.fillStyle = '#f4f4ff'
      g.font = 'bold 18px Arial Black, sans-serif'
      g.fillText('THE SIMS 2', 70, 23)
    })
    const sideM = mat({ map: simsSide, emissive: 0x202030, emissiveMap: simsSide })
    const body = new THREE.Mesh(new THREE.BoxGeometry(corners[0].distanceTo(corners[3]), 0.07, ax.length()), sideM)
    body.position.y = 0.035
    body.castShadow = true
    body.receiveShadow = true
    sims.add(body)
    const inv = new THREE.Matrix4().makeRotationY(-sims.rotation.y)
    // обложка — ровно по крышке коробки (углы с кадра не прямоугольник — по ним она съезжала с граней)
    const raw = corners.map((p) => p.clone().sub(new THREE.Vector3(c.x, 0, c.z)).applyMatrix4(inv))
    const hx = corners[0].distanceTo(corners[3]) / 2
    const hz = ax.length() / 2
    const sx = Math.sign(raw[3].x - raw[0].x) || 1
    const local = [[-sx * hx, -hz], [-sx * hx, hz], [sx * hx, hz], [sx * hx, -hz]].map(([x, z]) => new THREE.Vector3(x, 0.0702, z))
    sims.add(quad(local, loader.load(TEX + 'sims.png'), (map) => mat({ map, emissive: 0x383848, emissiveMap: map, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })))
    scene.add(sims)
    ctx.spin(sims, { idle: 0.3, sway: 0.12, tilt: 0.03, float: 0.02 })
    ctx.item(sims, tr('Коробка The Sims 2'), [{ label: tr('Поиграть'), say: tr('Ещё одну неделю за симов — и спать.') }, { label: tr('Вредные привычки'), go: 'bad' }])
    // лава-лампа: стекло, синяя жидкость, живые капли воска; сама светит на стол и башню; крутится пальцем — воск отстаёт
    const lava = lavaLamp(0.78)
    lava.group.position.set(-0.44, 0, 0.14) // сверено наложением на кадр
    scene.add(lava.group)
    ctx.spin(lava.group, { idle: 0.2, sway: 0, tilt: 0 })
    ctx.item(lava.group, tr('Лава-лампа'), [{ label: tr('Как я себя чувствую?'), go: 'mood' }])
    const m = mouse()
    m.scale.setScalar(2.6) // сцена крупнее жизни — как башня и коробка
    m.position.set(-0.432, 0, 0.425)
    m.rotation.y = 0.5
    scene.add(m)
    ctx.item(m, tr('Мышь'), [{ label: tr('Компьютер: деньги'), go: 'money' }, { label: tr('Дела на сегодня'), go: 'tasks' }])
    scene.add(blinds())

    // свет: синее сияние лава-лампы, ночной рассеянный, луна сквозь жалюзи — полосы на столе
    scene.add(new THREE.HemisphereLight(0x7a80f0, 0x181838, 1.45))
    const spill = softPoint(0x6a58ff, 1.8, 3.5, 1.3, 12) // отсвет лампы на стол спереди
    spill.position.set(-0.3, 0.4, 0.4)
    scene.add(spill)
    const stripes = canvasTex(128, 128, (g) => {
      g.fillStyle = '#000'
      g.fillRect(0, 0, 128, 128)
      g.fillStyle = '#fff'
      for (let y = 4; y < 128; y += 14) g.fillRect(0, y, 128, 7)
    })
    stripes.wrapS = stripes.wrapT = THREE.ClampToEdgeWrapping
    const moon = new THREE.SpotLight(0x9ab0ff, 14, 8, 0.45, 0.5, 1)
    moon.position.set(1.6, 1.9, 0.2)
    moon.target.position.set(-0.45, 0, 0.55)
    moon.map = stripes
    moon.castShadow = true
    moon.shadow.mapSize.set(512, 512)
    moon.shadow.radius = 4
    scene.add(moon, moon.target)
    wall.castShadow = false
    let held: { orig: THREE.Mesh; holder: THREE.Group; title: string } | null = null
    const camHome = new THREE.Vector3(...desk.cam)
    const putBack = () => {
      if (!held) return
      ctx.unspin(held.holder)
      scene.remove(held.holder)
      held.orig.visible = true
      held = null
    }
    const show = (title: string | null) => window.dispatchEvent(new CustomEvent('room-focus', { detail: title ? { title, actions: [{ label: tr('Поставить диск'), say: tr('Включаю что-нибудь из девяностых. Громче!') }] } : null }))
    const pull = (d: (typeof discs)[number]) => {
      putBack()
      const at = new THREE.Vector3(-0.05, 0.62, 0.42)
      const copy = d.mesh.clone()
      copy.position.set(0, 0, 0)
      copy.rotation.set(Math.PI / 2, 0, 0) // обложка — к нам
      const holder = new THREE.Group()
      holder.add(copy)
      holder.position.copy(at)
      holder.rotation.x = -0.55 // чуть к камере: смотрим сверху
      scene.add(holder)
      d.mesh.visible = false
      ctx.spin(holder, { idle: 0.3, sway: 0.25, tilt: 0.05, float: 0.015 })
      held = { orig: d.mesh, holder, title: `${d.album.artist} — ${d.album.title}` }
      // стол может стоять в общей комнате со сдвигом — камере нужны мировые координаты
      scene.updateMatrixWorld()
      const atW = scene.localToWorld(at.clone())
      const camW = scene.localToWorld(camHome.clone())
      ctx.view(atW.clone().add(camW.sub(atW).normalize().multiplyScalar(2.0)), atW)
      show(held.title)
    }
    return {
      tick: lava.update, // воск всплывает и тонет
      tap: (hit) => {
        if (held) {
          for (let o = hit; o; o = o.parent) if (o === held.holder) return true // тап по диску в руках — ничего, крутим
          putBack()
          ctx.view(null)
          show(null)
          return true
        }
        const d = discs.find((q) => q.mesh === hit)
        if (!d) return false
        pull(d)
        return true
      },
      back: () => {
        if (!held) return false
        putBack()
        ctx.view(null)
        show(null)
        return true
      },
    }
  },
}
