import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { t as tr } from '../../lib/i18n'
import { block, mat, softPoint, std, type RoomDef } from './kit'
import { LAVA_GREEN, lavaLamp } from './props'
import { editNow, heroNow } from './heroBus'
import { isMine } from '../../face/saved'
import { loadHero, prefetchHeroes } from './heroes'

// Комната создания: готовая модель «Corner of the Room (90's Teenager Theme)» (Sketchfab, CC BY-SA; текстуры ужаты
// до 512 px — ps1_models/source/glb_shrink.py → models/create/teen_room.glb). Угол открытый, без потолка: пол y = 0,
// задняя стена с окном над столом (z ≈ −0,4), левая — с окном и шторами (x ≈ −1,53), у неё ТВ на тумбе.
// Из прежней комнаты перенесены: зелёная лава-лампа (на столе), картина с черепом и плакаты (на задней стене),
// приставка PS1 со стопкой игр у телевизора — нажатие открывает барабан из коробок, диск выезжает и крутится.
// Модели Sketchfab (CC BY): PSX PS1 Console & Controller; DVD/PS2/Wii case. Обложки игр — из статей Википедии.

const TEX = `${import.meta.env.BASE_URL}textures/create/`
const MODELS = `${import.meta.env.BASE_URL}models/create/`
const DESK = 0.7 // столешница в модели комнаты

// модели комнаты: каждая грузится один раз (коробка игры — на пять коробок в стопке), дальше копия;
// loading — всё, что грузит текущая сборка: комната показывается, когда догрузилось всё (а не по одной вещи)
const models = new Map<string, Promise<THREE.Group>>()
const model = (file: string) => {
  if (!models.has(file)) models.set(file, new GLTFLoader().loadAsync(MODELS + file).then((g) => g.scene))
  return models.get(file)!.then((m) => m.clone(true))
}
let loading: Promise<unknown>[] = []

/** Модель Sketchfab нужного размера (по наибольшей стороне) вместо заглушки, если файл уже скачан. */
function swapIn(holder: THREE.Group, file: string, size: number) {
  const done = model(file)
    .then((m) => {
      const box = new THREE.Box3().setFromObject(m)
      const s = box.getSize(new THREE.Vector3())
      m.scale.setScalar(size / Math.max(s.x, s.y, s.z))
      const b2 = new THREE.Box3().setFromObject(m)
      const c = b2.getCenter(new THREE.Vector3())
      m.position.set(-c.x, -b2.min.y, -c.z) // стоит дном на месте заглушки, по центру
      m.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals()
        mesh.castShadow = true
        mesh.receiveShadow = true
      })
      holder.clear()
      holder.add(m)
    })
    .catch(() => {}) // модели ещё нет — остаётся заглушка
  loading.push(done)
}

/** Объект: заглушка той же формы, пока модель не скачана. */
function prop(file: string, size: number, stand: THREE.Object3D) {
  const g = new THREE.Group()
  g.add(stand)
  swapIn(g, file, size)
  return g
}

/** Плоская вещь (плакат, обложка, экран) — тонкая доска с вырезкой из референса. */
function card(ctx: Parameters<RoomDef['build']>[1], file: string, w: number, h: number, glow = 0) {
  const t = ctx.loader.load(TEX + file)
  t.colorSpace = THREE.SRGBColorSpace
  const face = glow ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(glow, glow, glow) }) : mat({ map: t })
  const edge = mat({ color: 0x2a2620 })
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.006), [edge, edge, edge, edge, face, edge])
  m.castShadow = true
  return m
}

const GAMES = [
  { id: 'crash', name: 'Crash Bandicoot' },
  { id: 'spyro', name: 'Spyro the Dragon' },
  { id: 'thps2', name: "Tony Hawk's Pro Skater 2" },
  { id: 'mgs', name: 'Metal Gear Solid' },
  { id: 'ff7', name: 'Final Fantasy VII' },
  { id: 're2', name: 'Resident Evil 2' },
  { id: 'silenthill', name: 'Silent Hill' },
  { id: 'gt', name: 'Gran Turismo' },
  { id: 'tekken3', name: 'Tekken 3' },
  { id: 'driver', name: 'Driver' },
]

/** Коробка игры: лоток с диском и крышка-обложка на петле слева — открывается, диск выезжает. */
function gameCase(ctx: Parameters<RoomDef['build']>[1], id: string) {
  const W = 0.135
  const H = 0.19
  const g = new THREE.Group()
  const black = std({ color: 0x14141a, roughness: 0.4 })
  g.add(block(W, H, 0.007, black, 0, -H / 2, -0.0035))
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 20), std({ color: 0x2a2a34 }))
  hub.rotation.x = Math.PI / 2
  hub.position.z = 0.002
  g.add(hub)
  // диск: напечатанная сторона — та же обложка кругом, низ синий, как у дисков PS2
  const t = ctx.loader.load(`${TEX}games/${id}.jpg`)
  t.colorSpace = THREE.SRGBColorSpace
  const disc = new THREE.Group()
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.06, 48), mat({ map: t }))
  top.position.z = 0.0008
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.0012, 48), std({ color: 0x2a3ab8, metalness: 0.7, roughness: 0.2 }))
  base.rotation.x = Math.PI / 2
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 20), new THREE.MeshBasicMaterial({ color: 0x050508 }))
  hole.position.z = 0.0012
  disc.add(base, top, hole)
  disc.position.z = 0.003
  g.add(disc)
  // крышка: петля по левому краю, лицом — обложка
  const lid = new THREE.Group()
  lid.position.set(-W / 2, 0, 0.008)
  const cover = card(ctx, `games/${id}.jpg`, W, H)
  cover.position.set(W / 2, 0, 0)
  lid.add(cover)
  g.add(lid)
  return { g, lid, disc }
}

/** Барабан с играми перед камерой: свайп листает, нажатие на переднюю — открыть и достать диск. */
function gameDrum(ctx: Parameters<RoomDef['build']>[1], scene: THREE.Scene) {
  const R = 0.42
  const holder = new THREE.Group()
  const cam = new THREE.Vector3(...create.cam)
  const dir = new THREE.Vector3(...create.look).sub(cam).normalize()
  holder.position.copy(cam).addScaledVector(dir, 1.0)
  holder.lookAt(cam)
  holder.visible = false
  scene.add(holder)
  const ring = new THREE.Group()
  ring.position.z = -R
  holder.add(ring)
  const S = GAMES.length
  const slots = GAMES.map((gm, k) => {
    const slot = new THREE.Group()
    const a = (k / S) * Math.PI * 2
    slot.position.set(Math.sin(a) * R, 0.1, Math.cos(a) * R)
    const c = gameCase(ctx, gm.id)
    c.g.scale.setScalar(2.3) // крупно — обложку видно
    slot.add(c.g)
    ring.add(slot)
    return { slot, ...c, name: gm.name }
  })
  let i = 0
  let angle = 0
  let goal = 0
  let pop = 0 // 0 — барабан спрятан, 1 — показан
  let shown = false
  let opened = -1 // какая коробка открыта
  let openK = 0
  let spinT = 0
  const say = (title: string | null) => window.dispatchEvent(new CustomEvent('room-focus', { detail: title ? { title, actions: [] } : null }))
  const go = (d: number) => {
    i = (i + d + S) % S
    let delta = -(i / S) * Math.PI * 2 - goal
    delta = Math.atan2(Math.sin(delta), Math.cos(delta))
    goal += delta
    opened = -1
    say(slots[i].name)
  }
  const api = {
    get open() {
      return shown
    },
    show() {
      // перед живой камерой, где бы она ни была (подлетела к приставке — иначе коробка во весь экран, размытая)
      const c = ctx.camera
      const d = new THREE.Vector3()
      c.getWorldDirection(d)
      holder.position.copy(c.position).addScaledVector(d, 1.0)
      holder.lookAt(c.position)
      shown = true
      holder.visible = true
      say(slots[i].name)
    },
    back() {
      if (opened >= 0) {
        opened = -1
        return true
      }
      if (shown) {
        shown = false
        say(null)
        return true
      }
      return false
    },
    tap(hit: THREE.Object3D | null) {
      const k = slots.findIndex((s) => {
        for (let o = hit; o; o = o.parent) if (o === s.slot) return true
        return false
      })
      if (k < 0) return true // мимо барабана — ничего, он остаётся
      if (k !== i) go(((k - i + S + S / 2) % S) - S / 2)
      else opened = opened === i ? -1 : i // передняя — открыть или закрыть
      return true
    },
    swipe(dx: number) {
      go(dx < 0 ? 1 : -1)
      return true
    },
    grab(obj: THREE.Object3D) {
      for (let o: THREE.Object3D | null = obj; o; o = o.parent) if (o === slots[i].slot) return true
      return false
    },
    tick(t: number) {
      pop += ((shown ? 1 : 0) - pop) * 0.15
      holder.scale.setScalar(Math.max(0.001, pop))
      if (pop < 0.01 && !shown) holder.visible = false
      angle += (goal - angle) * 0.12
      ring.rotation.y = angle
      openK += ((opened >= 0 ? 1 : 0) - openK) * 0.12
      for (const [k, s] of slots.entries()) {
        s.slot.rotation.y = -angle // коробки смотрят на нас
        s.slot.position.y = 0.1 + Math.sin(t * 1.6 + k) * 0.006 // слегка парят
        const o = k === i ? openK : 0
        s.lid.rotation.y = -o * 1.9
        s.disc.position.set(o * 0.12, o * 0.05, 0.003 + o * 0.04) // диск выезжает из коробки вперёд и вбок
        if (k === i && o > 0.3) s.disc.rotation.z = (spinT += 0.05) // и крутится
      }
    },
  }
  return api
}

// где стоит персонаж и его рост (комната в метрах, пол y = 0); на первом плане, перед телевизором — хозяйка в превью
// за телевизором, вплотную к его правому краю (между тумбой, столом и торшером): виден в полный рост выше панели
// создания внизу экрана — в середине комнаты ноги уходили под панель
const HERO_AT: [number, number, number] = [-0.2849, 0.04, 0.8019]
const HERO_H = 1.3

export const create: RoomDef = {
  nearFill: 0, // при подлёте к герою — без подсветки (засвечивала девушку)
  group: 'hero', // карточка и окно создания — одна живая комната: между ними камера перелетает, а не строится заново
  w: 736,
  h: 1308,
  vfov: 62,
  cam: [0.95, 1.5, 2.15],
  look: [-0.55, 0.75, 0.1],
  eye: [0.713, 1.119, 1.611], // общий вид (карточка) — хозяйка в превью: ниже, герой в полный рост рядом с карточкой
  gaze: [-1.259, -0.02, -0.343],
  zoom: 1.3056,
  tint: [1.0, 0.97, 0.92],
  bloom: 0.25,
  build(scene, ctx) {
    loading = []
    // сама комната — модель целиком, в метрах, пол на y = 0
    const roomDone = model('teen_room.glb').then((room) => {
      room.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals()
        m.castShadow = true
        m.receiveShadow = true
      })
      // мебель подвинута хозяйкой в превью: стул, кресло-мешок, ковёр, батарея (узлы модели, её единицы — сантиметры)
      const at = (name: string, p: [number, number, number], q?: [number, number, number, number]) => {
        const o = room.getObjectByName(name)
        o?.position.set(...p)
        if (o && q) o.quaternion.set(...q)
      }
      at('Chair_Chair_0', [-0.4001, 51.7007, 0], [0, -0.1494, 0, 0.9888])
      at('Beanbag_Beanbag_0', [36.5816, -71.9484, 0])
      at('Carpet_low_carpet_0', [-4.6172, -50.8263, 0])
      at('Radiator_low_Radiator_0', [31.3485, -0.8288, 0])
      scene.add(room)
    })

    // герой — человек из Microsoft Rocketbox (rooms/heroes.ts): стоит перед телевизором лицом к нам, играет своё
    // спокойное движение; пальцем его можно повернуть. Модели грузятся по выбору, раз загруженные — только показ
    const hero = new THREE.Group()
    hero.position.set(...HERO_AT)
    const HERO_TURN = 0.929 // лицом к камере — поворот хозяйки в превью
    hero.rotation.y = HERO_TURN
    scene.add(hero)
    // загруженные герои: группа и её анимация; движется только видимый
    const loaded: Record<string, Awaited<ReturnType<typeof loadHero>>> = {}
    const pending = new Set<string>()
    let visible = ''
    let last = 0
    // прежний герой стоит, пока новый не загрузился, — без пустого кадра; потом сразу подмена
    const swapTo = (id: string) => {
      for (const [k, h] of Object.entries(loaded)) h.group.visible = k === id
      visible = id
      // свои герои (по фото) создаются по нескольку раз подряд — прежние пробы в памяти не держим
      for (const [k, h] of Object.entries(loaded)) {
        if (k === id || !isMine(k)) continue
        h.group.removeFromParent()
        h.group.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          m.geometry.dispose()
          for (const mt of [m.material].flat() as THREE.MeshStandardMaterial[]) (mt.map?.dispose(), mt.dispose())
        })
        delete loaded[k]
      }
    }
    const showHero = () => {
      const id = heroNow.id
      if (!id) return
      if (loaded[id]) return swapTo(id)
      if (pending.has(id)) return
      pending.add(id)
      void loadHero(id, HERO_H).then((h) => {
        pending.delete(id)
        loaded[id] = h
        h.group.visible = false
        hero.add(h.group)
        if (heroNow.id === id) swapTo(id)
      })
    }
    showHero()
    window.addEventListener('hero-change', showHero)
    // нажатие по герою — камера подлетает, он виден в полный рост (без меню, не качается и не крутится)
    hero.userData.view = { pos: [0.348, 1.097, 1.207], look: [-1.878, 0.195, -0.591] } // подлёт — ракурс хозяйки в превью
    ctx.item(hero, '', [], undefined, 'hidden')
    // героя не крутят и не качают нажатием; в окне создания камера подлетает к нему — ракурс хозяйки (свободная камера:
    // угол 49,8° против 79,3° общего вида → в единицах кадра 47,45°)
    const EDIT_EYE = new THREE.Vector3(1.473, 1.551, 2.737)
    const EDIT_LOOK = new THREE.Vector3(-0.343, 1.121, 0.388) // ракурс — хозяйка в превью 24.12: дальше, лицо под окном выбора
    const EDIT_FOV = 47.45
    // в окне создания камера стоит на одном ракурсе — без приближения (колесо, щипок и нажатие по герою его не меняют)
    const onEdit = () => {
      if (!editNow.on) {
        hero.rotation.y = HERO_TURN
        ctx.view(null)
        return
      }
      ctx.view(EDIT_EYE, EDIT_LOOK, EDIT_FOV)
      prefetchHeroes() // открыт выбор — остальных героев качаем заранее
    }
    // в окне создания героя крутят, ведя пальцем или мышью по комнате (вокруг своей оси); при выходе — поворот хозяйки;
    // и в подлёте к герою из карточки (камера у него — его можно рассмотреть со всех сторон); улетели — поворот хозяйки
    let near = false
    const onFocus = (e: Event) => {
      const was = near
      near = (e as CustomEvent<{ menu?: string } | null>).detail?.menu === 'hidden' // герой — единственный предмет без меню
      if (was && !near && !editNow.on) hero.rotation.y = HERO_TURN
    }
    window.addEventListener('room-focus', onFocus)
    let turnX: number | null = null
    // палец по сцене (поверх холста лежит прозрачный слой — смотрим на всю сцену), но не по окнам и кнопкам
    const onScene = (e: PointerEvent) => {
      const el = e.target as Element | null
      return !!el?.closest?.('.scene-in') && !el.closest('button, input, textarea, .ps-panel, .list-scene')
    }
    const onDown = (e: PointerEvent) => (turnX = (editNow.on || near) && e.isPrimary && onScene(e) ? e.clientX : null)
    const onMove = (e: PointerEvent) => {
      if (turnX === null || !e.isPrimary) return
      hero.rotation.y += (e.clientX - turnX) * 0.012
      turnX = e.clientX
    }
    const onUp = () => (turnX = null)
    onEdit()
    window.addEventListener('hero-edit', onEdit)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)

    // лава-лампа — на столе, рядом с настольной лампой
    const lava = lavaLamp(0.42, LAVA_GREEN)
    lava.group.position.set(-0.52, DESK, 0.08)
    scene.add(lava.group)
    ctx.spin(lava.group, { idle: 0.2, sway: 0, tilt: 0 })
    ctx.item(lava.group, tr('Лава-лампа'), [{ label: tr('Как я себя чувствую?'), go: 'mood' }])

    // картина с черепом — на задней стене под плакатами (они нарисованы в текстуре стены), над телевизором;
    // три маленьких плаката — справа от окна, столбиком
    for (const [f, w, h, x, y] of [
      ['skull.jpg', 0.4, 0.52, -1.1, 1.08],
      ['poster_left.jpg', 0.26, 0.2, 0.86, 2.05],
      ['poster_orange.jpg', 0.24, 0.19, 0.86, 1.75],
      ['poster_low.jpg', 0.26, 0.13, 0.86, 1.45],
    ] as const) {
      const p = card(ctx, f, w, h)
      p.position.set(x, y, -0.395)
      scene.add(p)
      if (f === 'skull.jpg') ctx.item(p, tr('Картина'), [{ label: tr('Рассмотреть'), say: tr('Горящий череп. Очень по-нашему.') }])
    }

    // приставка PS1 и стопка коробок с играми на столе (низ экрана закрыт панелью создания); нажатие — барабан игр
    const ps = prop('psone.glb', 0.42, block(0.27, 0.06, 0.2, std({ color: 0xb8b4b8 }), 0, 0, 0))
    ps.position.set(-0.22, DESK, 0.05)
    ps.rotation.y = 0.5 // лицом к нам
    scene.add(ps)
    const stack = new THREE.Group()
    stack.position.set(0.08, DESK, 0.08)
    stack.rotation.y = 0.5
    GAMES.forEach((gm, i) => {
      if (i > 4) return
      // коробка — модель, поверх неё обложка игры (модель при загрузке заменяет только своё содержимое)
      const c = new THREE.Group()
      c.add(prop('game_case.glb', 0.19, block(0.135, 0.19, 0.014, std({ color: 0x1a2a6a }), 0, 0, 0)))
      const cover = card(ctx, `games/${gm.id}.jpg`, 0.13, 0.185)
      cover.position.set(0, 0.095, 0.0075)
      c.add(cover)
      c.rotation.set(-Math.PI / 2, 0, i % 2 ? 0.08 : -0.05)
      c.position.y = 0.007 + i * 0.015
      stack.add(c)
    })
    scene.add(stack)
    ctx.item(ps, tr('PlayStation'), [{ label: tr('Выбрать игру'), say: tr('Нажми на коробки рядом — выберем диск.') }])
    const games = gameDrum(ctx, scene)

    // свет: дневной из окон (сзади-слева), тёплый комнатный
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x403428, 1.25))
    const sun = new THREE.DirectionalLight(0xfff0d8, 1.6)
    sun.position.set(-2.5, 3, -1.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = sun.shadow.camera.bottom = -3
    sun.shadow.camera.right = sun.shadow.camera.top = 3
    scene.add(sun)
    const fill = softPoint(0xffe8c8, 1.0, 5, 1.2, 12)
    fill.position.set(0.3, 1.8, 1.4)
    scene.add(fill)

    const inside = (o: THREE.Object3D | null, root: THREE.Object3D) => {
      for (; o; o = o.parent) if (o === root) return true
      return false
    }
    return {
      // models.clear(): сюда заходят редко, а текстуры комнаты (190 МБ) иначе висят в памяти всю игру
      dispose: () => (models.clear(), window.removeEventListener('hero-change', showHero), window.removeEventListener('hero-edit', onEdit), window.removeEventListener('pointerdown', onDown), window.removeEventListener('pointermove', onMove), window.removeEventListener('pointerup', onUp), window.removeEventListener('room-focus', onFocus)),
      ready: Promise.allSettled([roomDone, ...loading]),
      tick: (t) => {
        loaded[visible]?.update(Math.min(0.1, t - last))
        last = t
        lava.update(t)
        games.tick(t)
      },
      tap: (hit) => {
        if (games.open) return games.tap(hit)
        // в окне создания нажатие по герою ничего не делает (без приближения); в карточке — обычный подлёт к нему
        if (editNow.on && inside(hit, hero)) return true
        if (inside(hit, stack) || inside(hit, ps)) {
          games.show()
          return true
        }
        return false
      },
      back: () => games.back(),
      // у героя (окно создания, подлёт из карточки) палец крутит его самого — лава-лампа не перехватывает жест
      grab: (obj) => (games.open ? games.grab(obj) : !((editNow.on || near) && obj === lava.group)),
      swipe: (dx) => (games.open ? games.swipe(dx) : false),
    }
  },
}
