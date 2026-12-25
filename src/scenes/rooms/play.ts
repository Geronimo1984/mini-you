import * as THREE from 'three'
import { sfx } from '../../hud/sfx'
import { decorOf } from '../../lib/game'
import { t as tr } from '../../lib/i18n'
import { decorGhost, decorIn, inflatableSofa, LAMP_SPIN, SPIN_LAMPS, vinylGloss } from './decor'
import { loadHero } from './heroes'
import { realModel } from './models'
import { decorNow, PLAY_ZONES, playNow, type Place } from './decorBus'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { canvasTex, mat, plane, std, type RoomDef } from './kit'

// Игровая — аркада в торговом центре 90-х, от первого лица. Атриум: глянцевая плитка, фонтан, пальмы в кадках,
// стеклянный потолок, витрины с неоновыми вывесками. Из атриума — зоны: зал автоматов, лаунж, фудкорт, эскалатор
// на второй этаж. Зона открывается на своём уровне уюта (PLAY_ZONES), закрытая — за рольставней с табличкой.
// Вещи из магазина стоят в своих зонах; где вещь ещё не куплена — светится её место с ценой (нажмёшь — магазин).
// Ходьба — точками обзора: стрелки внизу экрана (PlayScene → playGo), камера перелетает по коридору; свайп —
// осмотреться по сторонам. Пол y = 0; коридор вдоль x, витрины на стене z = −4, напротив — закрытые магазины z = 6.

/** Настоящий материал (ambientCG, CC0; карты 512 px в textures/mall): цвет, рельеф и шероховатость. rep — сколько раз
 *  рисунок повторяется на поверхности (по её размеру в метрах), чтобы плитка и швы были в настоящем масштабе. */
const TL = new THREE.TextureLoader()
const TEXM = `${import.meta.env.BASE_URL}textures/mall/`
function pbr(name: string, rep: [number, number], o: THREE.MeshStandardMaterialParameters = {}) {
  const t = (k: string, srgb: boolean) => {
    const x = TL.load(`${TEXM}${name}_${k}.jpg`)
    x.wrapS = x.wrapT = THREE.RepeatWrapping
    x.repeat.set(rep[0], rep[1])
    x.anisotropy = 4
    if (srgb) x.colorSpace = THREE.SRGBColorSpace
    return x
  }
  return new THREE.MeshStandardMaterial({ map: t('color', true), normalMap: t('normal', false), roughnessMap: t('rough', false), ...o })
}
/** Стена-штукатурка нужного размера (повтор рисунка — по метрам). */
const plasterOf = (w: number, h: number) => pbr('plaster001', [w / 2.5, h / 2.5], { color: 0xf6e8da })
const metal = () => pbr('metal009', [1, 3], { metalness: 0.9, roughness: 0.5, color: 0xe8ecf4 })

/** Брусок со скруглёнными гранями (фаска ловит свет — предметы не выглядят плоскими коробками); y — низ бруска. */
function block(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const r = Math.min(w, h, d) * 0.22
  const b = new THREE.Mesh(r > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), m)
  b.position.set(x, y + h / 2, z)
  b.castShadow = true
  b.receiveShadow = true
  return b
}

// Модели атриума (Sketchfab, CC BY; текстуры ужаты до 512 px — glb_shrink.py): Realistic HD Bamboo palm — PlantCatalog;
// Park Bench — RBG_illustrations; «Starvending» Tokyo — RaizVR; Street Lamp — bez_glaza; Low Poly Gumball Machine —
// zzzhya; Japanese Payphone 86' — naprimerjenya; Rocket ship kiddie ride — ian.steagall; Popcorn Machine — Jared64;
// Flower Box — savannah.gehosky; Fountain — jolly.sweets; New York Hot Dog Cart — outlier_spa; Photo Booth — DaBois22;
// Wall Clock — felipeprodev; Wet Floor Sign — louir-muir; Metaretail: Escalator — vmmaniac; Air Balloons — leha_pu;
// Renova Shopping Bag — bahasukkar; Hanging Pothos — kemowolfpaw; VHS Rack — glowbox3d; Renal Reception Counter (Н4);
// «Got Ring?» Blimp (Н6); Trash Can — longtail; Alien Poster — chaitanyak; The Incredibles Poster — eonie316;
// Mall Directories — kapookkt; Christmas Carousel — SkyeSladeUT; Mannequin Female Torso Stand — patrickmatthew;
// Wardrobe Rack — ngdkh; Shopping Trolley — mehran1500; Common fig tree — PlantCatalog; Bar Ceiling Light — mark-peters;
// Candy Cotton Machine — zack_taylor; News Paper Box — uttamg911; Slide PlayGround — vaedskalw (сетки упрощены lowpoly.py).
// Интерьеры: Laser tag todo beio — PaulinDELRawr; Ice Cream Parlor — BrimanFunkman.
/** Готовая модель атриума (models/mall, Sketchfab, CC BY): группа на месте сразу, модель догружается в неё. */
/** Неподвижные модели-украшения (кадки, пальмы, плющ, урны, люстры…): после загрузки сшиваются в одну сетку на
 *  материал в каждой зоне — вместо сотни мелких отрисовок за кадр несколько; на телефоне от этого и лагало. */
const STATIC_PROPS = new Set(['flowerbox', 'palm', 'pothos', 'ficus', 'trashcan', 'chandelier', 'bench', 'lamppost', 'bag', 'mannequin', 'clothesrack', 'newsbox', 'wetfloor', 'vhsrack', 'poster'])

function mergeStatic(scene: THREE.Scene, zoneAt: (p: THREE.Vector3) => string) {
  const props = scene.children.filter((c) => c.userData.prop && STATIC_PROPS.has(c.name))
  if (props.some((c) => !c.children.some((k) => k.children.length))) return false // ещё грузятся
  // и отдельные детали, собранные в коде (колонны, рамы, балки): непрозрачные, без нажатий и своей анимации
  const loose = scene.children.filter((c) => {
    const m = c as THREE.Mesh
    return m.isMesh && !Array.isArray(m.material) && !(m.material as THREE.Material).transparent && !Object.keys(m.userData).length && m.name !== 'merged' && !m.children.length
  })
  const src = [...props, ...loose]
  const flt = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const out = new Float32Array(a.count * a.itemSize)
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = a.getComponent(i, j)
    return new THREE.BufferAttribute(out, a.itemSize)
  }
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; at: THREE.Vector3; from: THREE.Object3D[] }>()
  const keep: THREE.Object3D[] = []
  for (const c of src) {
    c.updateMatrixWorld(true)
    const zone = zoneAt(c.position)
    let ok = true
    const mine: [string, THREE.MeshStandardMaterial, THREE.BufferGeometry][] = []
    c.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if ((m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material)) return void (ok = false)
      const mt = m.material as THREE.MeshStandardMaterial
      const g = m.geometry
      const has = ['normal', 'uv', 'color'].filter((n) => g.attributes[n])
      // свои детали — только с тем же самым материалом (у ламп-гирлянд он у каждой свой и мигает), модели — по виду
      const key = c.userData.prop ? '' : mt.uuid
      const look = [zone, key, mt.type, mt.map?.uuid, mt.normalMap?.uuid, mt.emissiveMap?.uuid, mt.alphaMap?.uuid, mt.color?.getHex(), mt.emissive?.getHex(), mt.roughness, mt.metalness, mt.transparent, mt.opacity, mt.alphaTest, mt.side, mt.vertexColors, has.join()].join('|')
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', flt(g.attributes.position))
      for (const n of has) geo.setAttribute(n, flt(g.attributes[n]))
      geo.setIndex(g.index ? Array.from(g.index.array) : [...Array(g.attributes.position.count).keys()])
      geo.applyMatrix4(m.matrixWorld)
      mine.push([look, mt, geo])
    })
    if (!ok) {
      keep.push(c) // со скелетом или несколькими материалами — не трогаем целиком
      continue
    }
    for (const [look, mt, geo] of mine) {
      let grp = groups.get(look)
      if (!grp) groups.set(look, (grp = { mat: mt, geos: [], at: c.position.clone(), from: [] }))
      grp.from.push(c)
      geo.translate(-grp.at.x, -grp.at.y, -grp.at.z)
      grp.geos.push(geo)
    }
  }
  // деталь, которой не с кем сшиться, остаётся как была
  for (const g of groups.values()) if (g.geos.length < 2 && !g.from[0].userData.prop) keep.push(g.from[0])
  for (const c of src) if (!keep.includes(c)) c.removeFromParent()
  for (const { mat, geos, at, from } of groups.values()) {
    if (geos.length < 2 && !from[0].userData.prop) continue
    const merged = mergeGeometries(geos)
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, mat)
    mesh.position.copy(at) // по этой точке отсев решает, в какой зоне сетка
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = 'merged'
    scene.add(mesh)
  }
  return true
}

/** Непрозрачность «стекла» моделей, где 0,4 — слишком прозрачно (столик-гриб). */
const SOLID: Record<string, number> = { mushtable: 0.6 }

/** Служебные картинки материалов (рельеф, блеск, тени в складках) — не крупнее 256: в торговом центре их сотни, вместе
 *  с цветными они занимали 600 МБ видеопамяти и столько же обычной. Цветные не трогаем. */
async function shrinkDetailMaps(scene: THREE.Object3D) {
  const color = new Set<THREE.Source>()
  const detail = new Map<THREE.Source, THREE.Texture[]>()
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material
    for (const x of (Array.isArray(m) ? m : m ? [m] : []) as THREE.MeshStandardMaterial[]) {
      for (const t of [x.map, x.emissiveMap, x.alphaMap]) if (t) color.add(t.source)
      for (const t of [x.normalMap, x.roughnessMap, x.metalnessMap, x.aoMap]) if (t) detail.set(t.source, [...(detail.get(t.source) ?? []), t])
    }
  })
  await Promise.all(
    [...detail].map(async ([src, textures]) => {
      const img = src.data as HTMLImageElement | ImageBitmap | null
      if (color.has(src) || !img || !('width' in img) || Math.max(img.width, img.height) <= 256) return
      const k = 256 / Math.max(img.width, img.height)
      src.data = await createImageBitmap(img, { resizeWidth: Math.round(img.width * k), resizeHeight: Math.round(img.height * k), resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      if (img instanceof ImageBitmap) img.close() // большая больше не нужна
      for (const t of textures) t.dispose(), (t.needsUpdate = true) // размер картинки в видеокарте сменился — место под неё заводится заново
    }),
  )
}

function prop(file: string, size: number, fit: 'h' | 'max', x: number, y: number, z: number, ry: number, name: string) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = ry
  g.name = name // имя — для расстановки в превью (scripts/mover.js)
  g.userData.prop = true // модель грузится сюда сама (realModel) — для сшивки неподвижных (mergeStatic)
  void realModel(`mall/${file}`, size, fit).then((m) => {
    // стекло с преломлением (transmission) рисует всю сцену второй раз за кадр — меняем на простую полупрозрачность
    m.traverse((o) => {
      const mt = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined
      if (!mt?.transmission) return
      Object.assign(mt, { transmission: 0, transparent: true, opacity: SOLID[name] ?? 0.4, depthWrite: false })
      // своё стекло (гриб) — после винила диванов: стоит перед ними, и они его не перекрывают, а сквозь него видны
      if (SOLID[name]) (o as THREE.Mesh).renderOrder = 5
    })
    g.add(m)
  })
  return g
}

/** Где стоят вещи игровой, пока хозяйка их не переставила: x, y, z, поворот. */
const AT: Record<string, Place> = {
  // зал автоматов — внутри коридора лазертага: автоматы вдоль левой стены, кран — у правой
  // расставила хозяйка (scripts/mover.js): всё у левой стены, кран — в глубине, крупнее
  arcadeA: [-1.316, 0, -8.223, 1.301],
  arcadeB: [-1.458, 0, -9.548, 0.611],
  claw: [-1.509, 0, -11.456, 1.592, 1.361],
  lava: [-1.03, 0.6, -7.6, Math.PI / 2, 2.33], // большая, на тумбочке у входа
  // дальний зал — глубина того же коридора: проход посередине свободен, танцевальный — в конце, лицом к входу
  arcKirby: [-1.45, 0, -13.9, 0.95],
  arcSheep: [-1.2, 0, -15.4, 0.8],
  arcPinball: [0.95, 0, -14.1, -0.75],
  arcFortune: [1.0, 0, -16.3, -0.6],
  arcDance: [0.1, 0, -18.9, 0],
  chair: [11.111, 0, -5.98, -0.23, 0.991],
  jelly: [10.16, 0, -5.217, -0.35, 1.93],
}
/** В какой зоне вещь (места под некупленные показываются только в открытых зонах). */
const ZONE_OF: Record<string, string> = { arcadeA: 'hall', arcadeB: 'hall', claw: 'hall', arcKirby: 'arc', arcSheep: 'arc', arcPinball: 'arc', arcFortune: 'arc', arcDance: 'arc', lava: 'hall', chair: 'lounge', jelly: 'lounge' }
const BIG = Object.keys(AT)
/** Дальний зал — тот же коридор, что и зал автоматов: свет, видимость и проход у них общие. */
const wing = (z: string) => (z === 'arc' ? 'hall' : z)
/** На какую высоту смотреть у вещи (по умолчанию — экран обычного автомата). */
const EYE: Record<string, number> = { arcFortune: 1.4, arcDance: 1.3 }

/** Точки обзора по зонам: где стоять, куда смотреть; через коридор — по дуге. */
const VIEWS: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov?: number }> = {
  atrium: { pos: [8.6, 2.0, 5.4], look: [2.6, 1.2, -3.5] },
  hall: { pos: [0.94, 1.65, -6.155], look: [-0.895, 1.337, -8.507], fov: 63.1 }, // кадр выставила хозяйка (freecam: 68,5° на весь экран = 63,1° по рамке кадра)
  arc: { pos: [0.36, 1.75, -10.3], look: [-0.36, 1.0, -16], fov: 64 },
  lounge: { pos: [11.627, 2.056, -3.379], look: [10.627, 0.965, -5.989], fov: 70.9 }, // кадр зафиксировала хозяйка (редактор 71,9° в окне 549×994 → 70,9° по рамке)
  food: { pos: [23.36, 1.594, -10.732], look: [21.517, 0.514, -8.625], fov: 75.7 }, // кадр выставила хозяйка (редактор 90° в окне 434×994 → 75,7° по рамке)
  up: { pos: [25.5, 1.65, 2.6], look: [28.5, 3, -6] },
}
const V = (a: [number, number, number]) => new THREE.Vector3(...a)

/** Неоновая надпись (канва со свечением): над витриной, на стене. */
function neon(text: string, color: string, w: number, font = 'italic 700 150px "Comfortaa", sans-serif') {
  const tex = canvasTex(1024, 256, (g) => {
    g.font = font
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.shadowColor = color
    g.shadowBlur = 40
    g.lineWidth = 14
    g.strokeStyle = color
    g.strokeText(text, 512, 128)
    g.shadowBlur = 0
    g.lineWidth = 5
    g.strokeStyle = '#ffffff'
    g.strokeText(text, 512, 128)
  })
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  NEONS.push(m)
  return plane(w, w / 4, m)
}
/** Все неоновые вывески торгового центра — мигают в tick (как настоящие трубки: ровно горят, иногда моргают). */
const NEONS: THREE.MeshBasicMaterial[] = []
const neonTime = { value: 0 }
/** Лампы и вывески в стенах лазертага (одна текстура свечения на весь коридор): трубки — бегущая волна вдоль
 *  коридора, вывески — моргают по отрезкам стены, каждая в своё время. */
function blinkWalls(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNeonT = neonTime
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNeonW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvNeonW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNeonT;\nvarying vec3 vNeonW;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 e = totalEmissiveRadiance;
        float tube = step(0.15, e.g - e.b); // жёлто-зелёные трубки
        float seg = floor(vNeonW.z / 2.5) + floor(vNeonW.x / 2.5) * 7.0;
        // трубки горят ровно: волна по ним (их в кадре много) качала яркость всего кадра — казалось, что мигает экран;
        // живёт только бегущий блик — узкий, по одной трубке за раз
        float wave = 1.0 + 0.25 * pow(max(0.0, sin(vNeonW.z * 0.5 - uNeonT * 2.0)), 24.0);
        float h = fract(sin(floor(uNeonT * 3.0) * 1.7 + seg * 12.9898) * 43758.5453);
        float lit = h > 0.985 ? 0.7 : 1.0; // вывеска изредка чуть притухает — по одной, не все сразу
        totalEmissiveRadiance = e * mix(lit, wave, tube) * 1.4;
      }`,
    )
  }
  m.needsUpdate = true
}

/** Фонтан: модель (Fountain — jolly.sweets, CC BY), вода — своя, под форму модели. После загрузки модель
 *  «прощупывается» лучами сверху: где край чаши поднимается выше середины — там чаша; в неё наливается вода с рябью,
 *  с края переливается завеса (полосы бегут вниз и тают), внизу пена; сверху бьёт струйка, над чашей лёгкая дымка. */
function fountain() {
  const g = new THREE.Group()
  const ticks: ((t: number, dt: number) => void)[] = []
  const ripples = (() => {
    const S = 256
    const cv = document.createElement('canvas')
    cv.width = cv.height = S
    const c = cv.getContext('2d')!
    const img = c.createImageData(S, S)
    const h = (x: number, y: number) => Math.sin(x * 0.11 + Math.sin(y * 0.05) * 2) * 0.5 + Math.sin(y * 0.13 + x * 0.04) * 0.35 + Math.sin((x + y) * 0.07) * 0.25
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4
        img.data[i] = 128 + (h(x + 1, y) - h(x - 1, y)) * 90
        img.data[i + 1] = 128 + (h(x, y + 1) - h(x, y - 1)) * 90
        img.data[i + 2] = 255
        img.data[i + 3] = 255
      }
    c.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(cv)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(3, 3)
    return t
  })()
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x3a8ab8, roughness: 0.03, transparent: true, opacity: 0.7, normalMap: ripples, normalScale: new THREE.Vector2(0.4, 0.4), clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false })
  // завеса: тонкие светлые полосы разной яркости, сверху плотнее, книзу тают
  const sheetTex = canvasTex(256, 256, (c) => {
    for (let x = 0; x < 256; x += 2) {
      const a = 0.15 + Math.random() * 0.55
      const gr = c.createLinearGradient(0, 0, 0, 256)
      gr.addColorStop(0, `rgba(235,248,255,${a})`)
      gr.addColorStop(0.5, `rgba(220,240,255,${a * 0.8})`)
      gr.addColorStop(1, `rgba(220,240,255,${a * 0.5})`)
      c.fillStyle = gr
      c.fillRect(x, 0, 1 + Math.random() * 1.5, 256)
    }
    for (let i = 0; i < 160; i++) {
      c.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`
      c.fillRect(Math.random() * 256, Math.random() * 256, 1, 6 + Math.random() * 20)
    }
  })
  sheetTex.wrapS = sheetTex.wrapT = THREE.RepeatWrapping
  const fade = canvasTex(4, 128, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 128)
    gr.addColorStop(0, '#ffffff')
    gr.addColorStop(0.75, '#a0a0a0')
    gr.addColorStop(1, '#000000')
    c.fillStyle = gr
    c.fillRect(0, 0, 4, 128)
  })
  const sheetMat = new THREE.MeshBasicMaterial({ map: sheetTex, alphaMap: fade, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
  const foamTex = canvasTex(256, 64, (c) => {
    for (let i = 0; i < 700; i++) {
      c.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.6})`
      c.beginPath()
      c.arc(Math.random() * 256, Math.random() * 64, 1 + Math.random() * 3, 0, Math.PI * 2)
      c.fill()
    }
  })
  foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping
  const dropTex = canvasTex(64, 64, (c) => {
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 30)
    gr.addColorStop(0, 'rgba(255,255,255,1)')
    gr.addColorStop(0.45, 'rgba(210,240,255,0.7)')
    gr.addColorStop(1, 'rgba(180,225,255,0)')
    c.fillStyle = gr
    c.fillRect(0, 0, 64, 64)
  })
  const noPick = <T extends THREE.Object3D>(o: T) => ((o.raycast = () => {}), o)

  void realModel('mall/fountain.glb', 2.6, 'h').then((m) => {
    g.add(m)
    g.updateWorldMatrix(true, true)
    // профиль по радиусу: высота верхней поверхности модели (в системе фонтана)
    const box = new THREE.Box3().setFromObject(m)
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert()
    const lb = box.clone().applyMatrix4(inv)
    const R = Math.max(lb.max.x, -lb.min.x, lb.max.z, -lb.min.z)
    const ray = new THREE.Raycaster()
    const N = 120
    const prof: number[] = []
    for (let i = 0; i <= N; i++) {
      const r = (i / N) * R
      let sum = 0
      let n = 0
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const from = g.localToWorld(new THREE.Vector3(Math.cos(a) * r, lb.max.y + 1, Math.sin(a) * r))
        ray.set(from, new THREE.Vector3(0, -1, 0))
        const hit = ray.intersectObject(m, true)[0]
        if (hit) (sum += g.worldToLocal(hit.point.clone()).y), n++
      }
      prof.push(n ? sum / n : 0)
    }
    // чаши: край (местный максимум), а внутри от края ниже хотя бы на 6 см
    const bowls: { r: number; y: number }[] = []
    for (let i = N - 1; i > 4; i--) {
      if (!(prof[i] >= prof[i + 1] && prof[i] > prof[i - 1])) continue
      const inside = Math.min(...prof.slice(Math.max(0, i - Math.round(N * 0.25)), i - 1))
      if (prof[i] - inside < 0.06) continue
      if (bowls.some((b) => Math.abs(b.r - (i / N) * R) < R * 0.08)) continue
      bowls.push({ r: (i / N) * R, y: prof[i] })
    }
    if (!bowls.length) bowls.push({ r: R * 0.9, y: lb.max.y * 0.25 })
    bowls.sort((a, b) => b.y - a.y) // сверху вниз
    // ложные «чаши» от неровностей упрощённой сетки: каждая следующая — заметно ниже и шире предыдущей
    const kept: typeof bowls = []
    for (const b of bowls) {
      const prev = kept[kept.length - 1]
      if (b.r < 0.2) continue
      if (prev && (b.y > prev.y - 0.25 || b.r < prev.r + 0.08)) continue
      kept.push(b)
    }
    bowls.splice(0, bowls.length, ...kept)
    // у модели нет бассейна внизу — свой: круглая чаша на полу с профилированным каменным бортиком и мозаикой внутри
    const lowest = bowls[bowls.length - 1]
    if (lowest.y > 0.5) {
      const pr = Math.max(1.35, lowest.r * 1.8)
      const stone = std({ color: 0xcfc6ba, roughness: 0.55 })
      const rimShape = [new THREE.Vector2(pr - 0.02, 0), new THREE.Vector2(pr + 0.1, 0), new THREE.Vector2(pr + 0.12, 0.08), new THREE.Vector2(pr + 0.08, 0.32), new THREE.Vector2(pr + 0.14, 0.4), new THREE.Vector2(pr + 0.12, 0.46), new THREE.Vector2(pr - 0.06, 0.46), new THREE.Vector2(pr - 0.08, 0.4), new THREE.Vector2(pr - 0.06, 0.05)]
      const poolRim = new THREE.Mesh(new THREE.LatheGeometry(rimShape, 64), stone)
      const mosaic = canvasTex(256, 256, (c) => {
        const pal = ['#1a5a7a', '#2a7a9a', '#14485f', '#3a8aa8']
        for (let x = 0; x < 256; x += 12) for (let y = 0; y < 256; y += 12) {
          c.fillStyle = pal[Math.floor(Math.random() * pal.length)]
          c.fillRect(x + 1, y + 1, 10, 10)
        }
      }, [3, 3])
      const floor = new THREE.Mesh(new THREE.CircleGeometry(pr, 64), std({ map: mosaic, roughness: 0.4 }))
      floor.rotation.x = -Math.PI / 2
      floor.position.y = 0.04
      g.add(poolRim, floor)
      bowls.push({ r: pr, y: 0.4 })
    }
    bowls.forEach((b, k) => {
      const level = b.y - 0.035
      const water = noPick(new THREE.Mesh(new THREE.CircleGeometry(b.r * 0.97, 48), waterMat))
      water.rotation.x = -Math.PI / 2
      water.position.y = level
      g.add(water)
      // завеса с края — до воды нижней чаши (у нижней — нет)
      const below = bowls[k + 1]
      if (below) {
        const hgt = level - (below.y - 0.035)
        const sheet = noPick(new THREE.Mesh(new THREE.CylinderGeometry(b.r * 1.01, b.r * 1.08, hgt, 48, 1, true), sheetMat))
        sheet.position.y = level - hgt / 2
        g.add(sheet)
        const foam = noPick(new THREE.Mesh(new THREE.RingGeometry(b.r * 0.92, b.r * 1.22, 48), new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.7, depthWrite: false })))
        foam.rotation.x = -Math.PI / 2
        foam.position.y = below.y - 0.03
        g.add(foam)
        ticks.push((t) => {
          foam.rotation.z = t * 0.08
          ;(foam.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 3 + k) * 0.12
        })
      }
    })
    // струйка сверху: поднимается из навершия и осыпается каплями в верхнюю чашу
    const top = bowls[0]
    const tipY = prof[0] + 0.02
    const jet = noPick(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.45, 10, 1, true), sheetMat))
    jet.position.y = tipY + 0.22
    g.add(jet)
    const n = 160
    const pos = new Float32Array(n * 3)
    const drops = Array.from({ length: n }, () => ({ t: Math.random(), a: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 0.6 }))
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const spray = noPick(new THREE.Points(geo, new THREE.PointsMaterial({ map: dropTex, color: 0xe8f6ff, size: 0.045, transparent: true, opacity: 0.85, depthWrite: false })))
    g.add(spray)
    ticks.push((_t, dt) => {
      drops.forEach((d, i) => {
        d.t = (d.t + dt * 0.8) % 1
        const r = d.t * d.s * top.r * 0.9
        pos[i * 3] = Math.cos(d.a) * r
        pos[i * 3 + 1] = Math.max(top.y - 0.03, tipY + 0.45 + d.t * 0.15 - d.t * d.t * 0.75)
        pos[i * 3 + 2] = Math.sin(d.a) * r
      })
      geo.attributes.position.needsUpdate = true
    })
    // дымка над нижней чашей
    const mistTex = canvasTex(64, 64, (c) => {
      const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32)
      gr.addColorStop(0, 'rgba(255,255,255,0.5)')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = gr
      c.fillRect(0, 0, 64, 64)
    })
    const low = bowls[bowls.length - 1]
    for (let i = 0; i < 10; i++) {
      const sp = noPick(new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.12, depthWrite: false })))
      const a = (i / 10) * Math.PI * 2
      sp.scale.setScalar(0.7)
      g.add(sp)
      ticks.push((t) => sp.position.set(Math.cos(a + t * 0.05) * low.r * 0.55, low.y + 0.25 + Math.sin(t * 0.7 + i) * 0.08, Math.sin(a + t * 0.05) * low.r * 0.55))
    }
  })
  // своей лампы у фонтана нет: стояла у самой воды и светилась в чаше шаром — его освещает атриум
  return {
    g,
    tick: (dt: number) => {
      const t = performance.now() / 1000
      ripples.offset.set(t * 0.03, t * 0.045)
      sheetTex.offset.y = t * 1.3 // полосы бегут вниз
      ticks.forEach((f) => f(t, dt))
    },
  }
}

/** Витрина магазина в стене z = −4: рама, стёкла по бокам, проход посередине, неоновая вывеска над ним. */
function storefront(x: number, w: number, text: string, color: string) {
  const g = new THREE.Group()
  const frame = pbr('metal009', [1, 3], { metalness: 0.85, roughness: 0.45, color: 0x8a8ca0 })
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false })
  g.add(block(w + 0.3, 0.9, 0.2, frame, 0, 3.15, 0)) // карниз под вывеску
  for (const s of [-1, 1]) g.add(block(0.15, 3.6, 0.2, frame, (s * (w + 0.15)) / 2, 1.8, 0))
  const sign = neon(text, color, Math.min(3.2, w * 0.8))
  sign.position.set(0, 3.15, 0.11)
  const light = new THREE.PointLight(new THREE.Color(color), 0.9, 5, 1.6)
  light.position.set(0, 3, 0.8)
  g.add(sign, light)
  // стёкла по краям прохода
  for (const s of [-1, 1]) {
    const p = plane(w * 0.22, 2.7, glass)
    p.position.set(s * w * 0.39, 1.35, 0)
    g.add(p)
  }
  g.position.set(x, 0, -4)
  return g
}

/** Рольставня закрытой зоны с табличкой «уют N». */
function shutter(w: number, lvl: number) {
  const g = new THREE.Group()
  const tex = canvasTex(256, 256, (c) => {
    c.fillStyle = '#8a8c98'
    c.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 16) {
      c.fillStyle = '#6c6e7a'
      c.fillRect(0, y, 256, 3)
      c.fillStyle = '#a8aab6'
      c.fillRect(0, y + 3, 256, 2)
    }
  }, [1, 2.5])
  const door = plane(w * 0.56, 2.7, std({ map: tex, roughness: 0.5, metalness: 0.3 }))
  door.position.y = 1.35
  const sign = canvasTex(512, 200, (c) => {
    c.fillStyle = '#10142c'
    c.fillRect(0, 0, 512, 200)
    c.strokeStyle = '#ffd86a'
    c.lineWidth = 8
    c.strokeRect(8, 8, 496, 184)
    c.fillStyle = '#ffd86a'
    c.textAlign = 'center'
    c.font = '700 64px "Comfortaa", sans-serif'
    c.fillText(lvl >= 99 ? tr('СКОРО') : tr('🔒 УЮТ {0}', lvl), 256, 125)
  })
  const plate = plane(1.1, 0.43, new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }))
  plate.position.set(0, 1.6, 0.02)
  g.add(door, plate)
  return g
}

/** Место под некупленную вещь: светящееся кольцо на полу и табличка «?» с ценой над ним. */
function slot(id: string, open: boolean) {
  const d = decorOf(id)
  const g = new THREE.Group()
  g.name = `slot-${id}` // имя — для расстановки в превью (scripts/mover.js)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.39, 40), new THREE.MeshBasicMaterial({ color: 0x8ec0ff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.01
  const tag = canvasTex(256, 160, (c) => {
    c.fillStyle = 'rgba(10,14,34,0.82)'
    c.strokeStyle = '#6aa8ff'
    c.lineWidth = 4
    c.beginPath()
    c.roundRect(6, 6, 244, 148, 18)
    c.fill()
    c.stroke()
    c.textAlign = 'center'
    c.fillStyle = '#bfd4ff'
    c.font = '700 70px "Comfortaa", sans-serif'
    c.fillText('?', 128, 78)
    c.fillStyle = '#ffd86a'
    c.font = '700 34px "Comfortaa", sans-serif'
    c.fillText(open ? `${d?.price ?? ''} 🪙` : tr('🔒 уют {0}', d?.lvl ?? 1), 128, 130)
  })
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag, transparent: true, depthWrite: false, toneMapped: false }))
  sign.scale.set(0.42, 0.26, 1)
  sign.position.y = 0.75
  sign.renderOrder = 5 // табличка — после прозрачного винила (он рисуется позже и иначе закрывает её)
  g.add(ring, sign)
  // силуэт самой вещи — чтобы место не пустовало (как в старых играх); табличка — над ним
  const p = AT[id]
  const ghost = decorGhost(id)
  if (ghost) {
    ghost.root.rotation.y = p[3]
    ghost.root.scale.setScalar(p[4] ?? 1)
    g.add(ghost.root)
  }
  g.userData.slot = id
  return { g, ring, sign, ghost, top: 0.75, open }
}



/** Витрина закрытого магазина напротив: подсвеченное окно с товарами по теме магазина, рама, полосатый козырёк. */
function shopWindow(kind: string, color: string) {
  const g = new THREE.Group()
  const tex = canvasTex(512, 320, (c) => {
    const bg = c.createLinearGradient(0, 0, 0, 320)
    bg.addColorStop(0, '#fff8ea')
    bg.addColorStop(1, '#d8c8b8')
    c.fillStyle = bg
    c.fillRect(0, 0, 512, 320)
    const pal = ['#ff4e8a', '#3fe0ff', '#ffd86a', '#c8ff3f', '#8a6aff', '#ff8a3a']
    const r = (n: number) => Math.floor(Math.random() * n)
    if (kind === 'ВИДЕО') {
      // стена кассет: корешки и обложки
      for (let row = 0; row < 4; row++) {
        c.fillStyle = '#6a4a3a'
        c.fillRect(0, 70 + row * 64, 512, 6)
        for (let i = 0; i < 16; i++) {
          c.fillStyle = pal[r(6)]
          c.fillRect(8 + i * 31, 18 + row * 64, 26, 52)
          c.fillStyle = 'rgba(0,0,0,0.35)'
          c.fillRect(8 + i * 31, 52 + row * 64, 26, 8)
        }
      }
    } else if (kind === 'МУЗЫКА') {
      // пластинки на стене и стойка с дисками
      for (let i = 0; i < 6; i++) {
        const x = 50 + i * 82
        c.fillStyle = '#111'
        c.beginPath()
        c.arc(x, 90, 34, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = pal[i % 6]
        c.beginPath()
        c.arc(x, 90, 12, 0, Math.PI * 2)
        c.fill()
      }
      for (let i = 0; i < 20; i++) {
        c.fillStyle = pal[r(6)]
        c.fillRect(20 + i * 24, 200, 20, 90)
      }
    } else if (kind === 'ИГРУШКИ') {
      // полки с коробками и плюшевыми мишками
      for (let row = 0; row < 3; row++) {
        c.fillStyle = '#ffffff'
        c.fillRect(0, 96 + row * 96, 512, 6)
        for (let i = 0; i < 8; i++) {
          if ((i + row) % 3 === 0) {
            c.fillStyle = '#b07a4a'
            c.beginPath()
            c.arc(32 + i * 62, 70 + row * 96, 20, 0, Math.PI * 2)
            c.arc(20 + i * 62, 50 + row * 96, 8, 0, Math.PI * 2)
            c.arc(44 + i * 62, 50 + row * 96, 8, 0, Math.PI * 2)
            c.fill()
          } else {
            c.fillStyle = pal[r(6)]
            c.fillRect(10 + i * 62, 30 + row * 96, 46, 66)
            c.fillStyle = 'rgba(255,255,255,0.6)'
            c.fillRect(16 + i * 62, 40 + row * 96, 34, 18)
          }
        }
      }
    } else if (kind === 'ПИЦЦА') {
      c.fillStyle = '#d83a3a'
      c.fillRect(0, 210, 512, 110)
      for (let i = 0; i < 3; i++) {
        const x = 100 + i * 156
        c.fillStyle = '#f4c46a'
        c.beginPath()
        c.arc(x, 150, 58, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = '#d8402a'
        c.beginPath()
        c.arc(x, 150, 48, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = '#ffe8a0'
        for (let k = 0; k < 7; k++) c.fillRect(x - 40 + r(80), 110 + r(80), 10, 10)
      }
    } else {
      // кино: афиши
      for (let i = 0; i < 4; i++) {
        const gr = c.createLinearGradient(0, 20, 0, 300)
        gr.addColorStop(0, pal[i])
        gr.addColorStop(1, '#10142c')
        c.fillStyle = gr
        c.fillRect(20 + i * 124, 20, 104, 280)
        c.fillStyle = '#ffffff'
        c.font = '700 22px "Comfortaa", sans-serif'
        c.fillText(['ALIEN', 'LOVE', 'RACE', 'GHOST'][i], 30 + i * 124, 270)
      }
    }
  })
  const win = plane(3.4, 2.1, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xd8d0c8 }))
  win.position.y = 1.55
  const glass = plane(3.4, 2.1, new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.12, roughness: 0.02, clearcoat: 1, depthWrite: false }))
  glass.position.set(0, 1.55, 0.04)
  const frame = pbr('metal009', [1, 3], { metalness: 0.85, roughness: 0.45, color: 0x8a8ca0 })
  g.add(win, glass, block(3.6, 0.12, 0.12, frame, 0, 2.66, 0.04), block(3.6, 0.5, 0.2, frame, 0, 0.25, 0.08), block(0.12, 2.2, 0.12, frame, -1.74, 1.55, 0.04), block(0.12, 2.2, 0.12, frame, 1.74, 1.55, 0.04))
  // полосатый козырёк в цвет вывески
  const stripe = canvasTex(256, 64, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : color
      c.fillRect(i * 32, 0, 32, 64)
    }
  })
  const awn = plane(3.8, 0.6, std({ map: stripe, side: THREE.DoubleSide, roughness: 0.7 }))
  awn.position.set(0, 2.95, 0.3)
  awn.rotation.x = -0.6
  g.add(awn)
  return g
}

/** Детали атриума: колонны с бра, подвесные светильники, клумбы с цветами, лавочки из реек, урны, лайтбоксы. */
function atriumDetails(add: (...o: THREE.Object3D[]) => void) {
  const cream = pbr('tiles078', [0.5, 4], { roughness: 0.4 }) // колонны — розовый мрамор
  const gold = std({ color: 0xd8b060, roughness: 0.3, metalness: 0.5 })
  const glow = (c: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.45, roughness: 0.35 }) // светятся мягко, без засвета
  // колонны между витринами на обеих стенах: светлый ствол, золотой пояс, бра светит вверх
  const pil = (x: number, z: number, face: number) => {
    add(block(0.42, 6, 0.3, cream, x, 3, z), block(0.46, 0.12, 0.34, gold, x, 1.0, z), block(0.46, 0.12, 0.34, gold, x, 4.6, z))
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.18, 16, 1, true), glow(0xfff0c8))
    cup.position.set(x, 2.6, z + face * 0.25)
    add(cup)
  }
  for (const x of [-2.9, 2.9, 7.1, 12.9, 15.7, 24.3]) pil(x, -3.85, 1)
  for (const x of [-6, -2, 2, 6, 10, 14, 18, 22, 26, 30]) pil(x, 5.85, -1)
  // люстры (модель) в ряд под стеклянной крышей, на тросах
  for (let x = -6; x <= 30; x += 4) add(prop('chandelier.glb', 1.1, 'h', x, 4.3, 1, 0, 'chandelier'), block(0.015, 0.7, 0.015, gold, x, 5.35, 1))
  for (let x = -4; x <= 28; x += 16) {
    const l = new THREE.PointLight(0xffe8c8, 1.0, 12, 1.3)
    l.position.set(x, 4, 1)
    add(l)
  }
  // цветочные ящики вдоль витрин
  const bed = (x0: number, x1: number) => {
    for (let x = x0 + 0.65; x < x1 - 0.4; x += 2.6) add(prop('flowerbox.glb', 1.2, 'max', x, 0, -3.45, 0, 'flowerbox'))
  }
  bed(-8.5, -3.3)
  bed(3.3, 5.3)
  bed(24.6, 32.5)
  // лавочки
  const bench = (x: number, z: number, ry: number) => add(prop('bench.glb', 1.8, 'max', x, 0, z, ry, 'bench'))
  bench(2, 4.9, Math.PI)
  bench(13.5, 4.9, Math.PI)
  bench(22, 4.9, Math.PI)
  bench(10.6, 0.6, -Math.PI / 2)
  // урны: ряд баков для раздельного мусора (модель) — у лавочек и у зала автоматов
  for (const [x, z, r] of [[3.9, 5.2, Math.PI], [23.9, 5.2, Math.PI], [-1.2, -3.3, 0]]) add(prop('trashcan.glb', 0.95, 'h', x, 0, z, r, 'trashcan'))
  // рекламные лайтбоксы на стене с витринами
  const ads: [number, string, string, string][] = [
    [-6, 'SUMMER SALE', '−50%', '#ff4e8a'],
    [5, 'NEW!', 'TAMAGOTCHI', '#3fe0ff'],
    [14.3, 'VHS', '2 for 1', '#ffd86a'],
    [29, 'GAME', 'OVER?', '#c8ff3f'],
  ]
  for (const [x, a, b, col] of ads) {
    const tex = canvasTex(256, 384, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, 384)
      gr.addColorStop(0, col)
      gr.addColorStop(1, '#10142c')
      c.fillStyle = gr
      c.fillRect(0, 0, 256, 384)
      c.fillStyle = '#ffffff'
      c.textAlign = 'center'
      c.font = '700 40px "Comfortaa", sans-serif'
      c.fillText(a, 128, 120)
      c.font = '700 52px "Comfortaa", sans-serif'
      c.fillText(b, 128, 230)
    })
    const box = plane(1.0, 1.5, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }))
    box.position.set(x, 2.2, -3.93)
    add(box, block(1.1, 1.6, 0.06, std({ color: 0xd8dce8, metalness: 0.4, roughness: 0.3 }), x, 2.2, -3.97))
  }
}


/** Детали лаунжа: гирлянда-лампочки, пластинки на стене, постеры, бархатный диван с подушками, торшер, растение,
 *  ковёр с узором, диско-шар с бликами по стенам. Вернёт покадровое обновление (шар крутится, гирлянда мигает). */
function loungeDetails(add: (...o: THREE.Object3D[]) => void) {
  const ticks: ((t: number) => void)[] = []
  const X = 10
  // гирлянда: провис по задней стене, тёплые лампочки мигают волной
  const bulbs: THREE.MeshBasicMaterial[] = []
  for (let i = 0; i <= 22; i++) {
    const u = i / 22
    const x = X - 2.4 + u * 4.8
    const y = 3.25 - Math.sin(u * Math.PI) * 0.35
    const m = new THREE.MeshBasicMaterial({ color: 0xffd8a0, toneMapped: false })
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), m)
    b.position.set(x, y, -11.93)
    add(b)
    bulbs.push(m)
  }
  ticks.push((t) => bulbs.forEach((m, i) => m.color.setHSL(0.09, 1, 0.55 + 0.25 * Math.sin(t * 3 - i * 0.6))))
  // пластинки на левой стене — одной группой (в превью двигаются вместе), в углу у окна
  const records = new THREE.Group()
  records.name = 'records'
  records.position.set(X - 2.3, 0, -10.4) // сама группа — в лаунже: зону (видимость) считают по её положению
  add(records)
  for (let i = 0; i < 6; i++) {
    const rec = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), std({ color: 0x111116, roughness: 0.3 }))
    const label = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: [0xff4e8a, 0x3fe0ff, 0xffd86a, 0xc8ff3f, 0x8a6aff, 0xff8a3a][i] }))
    const g = new THREE.Group()
    label.position.z = 0.002
    g.add(rec, label)
    g.rotation.y = Math.PI / 2
    g.position.set(0, 1.55 + (i % 2) * 0.5, 0.5 - Math.floor(i / 2) * 0.5) // на стене интерьера (x 7,67)
    records.add(g)
  }
  // на правой стене вместо постеров — неоновые вывески (mallNeon)
  // надувной диван — в комплект к надувному креслу (decor.inflatableSofa)
  const sofa = inflatableSofa(0xff2a9e) // насыщеннее кресла (просила хозяйка)
  sofa.name = 'sofa'
  sofa.position.set(X - 0.116, 0, -11.089)
  sofa.scale.setScalar(1.245)
  add(sofa)
  // второй надувной диван — бирюзовый, сбоку, лицом к центру (как на фото-референсе)
  const sofa2 = inflatableSofa(0x19c9c0)
  sofa2.name = 'sofa2'
  sofa2.position.set(X - 1.342, 0, -8.155)
  sofa2.rotation.y = 1.391
  sofa2.scale.setScalar(1.068)
  add(sofa2)
  // торшер-дуга (Floor Lamp — mattpoast, CC BY) с тёплым светом
  const lamp = prop('floorlamp.glb', 1.74, 'h', X - 1.433, 0, -11.42, -0.14, 'floorlamp')
  const warm = new THREE.PointLight(0xffc880, 1.6, 4, 1.5)
  warm.position.y = 1.6
  lamp.add(warm)
  add(lamp)
  // монстера на подставке (Monstera Deliciosa Potted Mid-Century — ChubbyPanda, CC BY)
  add(prop('monstera.glb', 1.35, 'h', X - 1.891, 0, -10.695, -0.6, 'monstera'))
  // проигрыватель пластинок под пластинками на стене (Yamaha TT-300 Record Player — AleixoAlonso, CC BY)
  add(prop('turntable.glb', 0.45, 'max', X - 2.2, 0, -8.6, Math.PI / 2, 'turntable'))
  // уголок с приставкой в дальнем правом углу (выбрала хозяйка, Sketchfab CC BY): A retro-style, cartoon TV —
  // fariddunyamaliyev; Sony PlayStation 2 — Dolgov12. Тумба — своя. Нажатие по телевизору или приставке — мини-игра
  // «танцевальный коврик»; на экране крутится заставка этой игры (стрелки в такт).
  // Место, поворот и размер выставила хозяйка в редакторе
  const stand = new THREE.Group()
  stand.name = 'tvStand'
  stand.position.set(X + 1.786, 0.04, -10.391)
  stand.rotation.y = -0.641
  stand.scale.setScalar(1.678)
  // тумба — стеклянная, как столик-гриб, цвета бирюзового надувного дивана, плотнее гриба (прозрачная терялась)
  // форма 90-х: бока изогнуты «песочными часами» (тоньше в талии), круглые «иллюминаторы» насквозь
  const side = new THREE.Shape()
  const W2 = 0.45
  const H = 0.42
  side.moveTo(-W2, -H / 2)
  side.lineTo(W2, -H / 2)
  side.bezierCurveTo(W2 - 0.12, -0.05, W2 - 0.12, 0.05, W2, H / 2)
  side.lineTo(-W2, H / 2)
  side.bezierCurveTo(-W2 + 0.12, 0.05, -W2 + 0.12, -0.05, -W2, -H / 2)
  for (const x of [-0.16, 0.16]) {
    const hole = new THREE.Path()
    hole.absarc(x, 0, 0.075, 0, Math.PI * 2, true)
    side.holes.push(hole)
  }
  const cabGeo = new THREE.ExtrudeGeometry(side, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 6, curveSegments: 24 })
  cabGeo.translate(0, 0, -0.17)
  // стекло: тот же глянец, что у винила диванов (резкие блики окружения, к краям — густой цвет), только плотнее;
  // внутренняя сторона — отдельно, раньше лицевой: сквозь толщу видны грани иллюминаторов
  const box = new THREE.Mesh(cabGeo, vinylGloss(0x19c9c0, 0.5, 0.97))
  const boxBack = new THREE.Mesh(cabGeo, vinylGloss(0x0fa8a0, 0.35, 0.9, THREE.BackSide))
  boxBack.raycast = () => {}
  box.add(boxBack)
  // стекло тумбы — до винила диванов и с записью глубины, как твёрдая вещь: прозрачный диван ближе к камере рисуется
  // поверх неё, а не наоборот (рисовалась последней — и казалось, что тумба «заходит» за диван)
  ;(box.material as THREE.Material).depthWrite = true
  boxBack.renderOrder = 0
  box.renderOrder = 1
  box.position.set(-0.128, 0, -0.016) // расстановка хозяйки в превью
  box.rotation.y = -0.54
  box.scale.setScalar(0.861)
  box.position.y = 0.21 * 0.861
  const tv = prop('tv_cartoon.glb', 0.48, 'max', -0.116, 0.42 * 0.861, -0.086, -0.48, 'tvLounge') // расстановка хозяйки в превью
  tv.scale.setScalar(1.22)
  // экран телевизора (материал «Replaceable» у модели) — заставка танцевальной игры: стрелки поднимаются в такт
  const scr = document.createElement('canvas')
  scr.width = 256
  scr.height = 192
  const scrTex = new THREE.CanvasTexture(scr)
  scrTex.colorSpace = THREE.SRGBColorSpace
  const scrMat = new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false })
  const swapScreen = () =>
    tv.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m.material as THREE.Material).name !== 'Replaceable') return
      // координаты экрана в сжатой модели занимают долю квадрата — растягиваем картинку на них
      const uv = m.geometry.attributes.uv
      let mu = 0
      let mv = 0
      for (let i = 0; i < uv.count; i++) (mu = Math.max(mu, uv.getX(i))), (mv = Math.max(mv, uv.getY(i)))
      scrTex.repeat.set(1 / (mu || 1), 1 / (mv || 1))
      m.material = scrMat
    })
  const ARR = ['#ff5ab4', '#3fd0ff', '#5aff9a', '#ffd84a']
  const ROT = [-Math.PI / 2, Math.PI, 0, Math.PI / 2]
  let scrT = 0
  ticks.push((t) => {
    if (t - scrT < 0.08) return // ~12 кадров в секунду хватает
    scrT = t
    swapScreen()
    const c = scr.getContext('2d')!
    const bg = c.createLinearGradient(0, 0, 0, 192)
    bg.addColorStop(0, '#1a0a3a')
    bg.addColorStop(1, '#3a0a4a')
    c.fillStyle = bg
    c.fillRect(0, 0, 256, 192)
    for (let i = 0; i < 4; i++) {
      const x = 40 + i * 58
      const draw = (y: number, fill: boolean) => {
        c.save()
        c.translate(x, y)
        c.rotate(ROT[i])
        c.beginPath()
        c.moveTo(0, -16)
        c.lineTo(15, 0)
        c.lineTo(6, 0)
        c.lineTo(6, 16)
        c.lineTo(-6, 16)
        c.lineTo(-6, 0)
        c.lineTo(-15, 0)
        c.closePath()
        if (fill) (c.fillStyle = ARR[i]), c.fill()
        else (c.strokeStyle = 'rgba(200,210,255,0.6)'), (c.lineWidth = 3), c.stroke()
        c.restore()
      }
      draw(30, false)
      for (let k = 0; k < 2; k++) draw(30 + ((t * 70 + i * 47 + k * 97) % 190), true)
    }
    c.fillStyle = '#ffd84a'
    c.font = '700 18px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText(Math.floor(t * 2) % 2 ? 'PRESS START' : '', 128, 180)
    scrTex.needsUpdate = true
  })
  stand.add(box, tv, prop('ps2.glb', 0.3 / 1.678, 'max', 0.283, 0.42 * 0.861, 0.058, 0, 'ps2')) // приставка — на тумбе рядом с телевизором
  add(stand)
  // диско-шар на цепочке (Animated Disco Ball - Low Poly — GrafilArtwork, CC BY): крутится, по стенам бегут блики
  const ball = prop('discoball.glb', 1.06, 'h', X, 2.3, -8.5, 0, 'discoball')
  ball.userData.anim = true
  add(ball)
  const spots: THREE.SpotLight[] = []
  ;[0xff4ec8, 0x3fe0ff, 0xffd86a].forEach((c) => {
    const sp = new THREE.SpotLight(c, 6, 8, 0.12, 0.5, 1.2)
    sp.position.copy(ball.position)
    add(sp, sp.target)
    spots.push(sp)
  })
  // лучи от шара, как от прожекторов в дымке: тонкие цветные конусы во все стороны вниз, крутятся вместе с шаром;
  // ярче у шара и гаснут к концу, слегка мерцают (свет — сложением, без теней и без лишних источников света)
  const beams = new THREE.Group()
  beams.name = 'beams'
  beams.userData.anim = true
  beams.position.set(X, 2.555, -8.5) // центр зеркального шара
  const beamGeo = new THREE.CylinderGeometry(0.006, 0.11, 4.2, 10, 1, true).translate(0, -2.1, 0) // узкий конец — в шаре
  const beamMats: THREE.ShaderMaterial[] = []
  const BEAM_C = [0xff4ec8, 0x3fe0ff, 0xffd86a, 0xa86bff, 0x5cff9a, 0xff7a4e]
  for (let i = 0; i < 22; i++) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(BEAM_C[i % BEAM_C.length]) }, uA: { value: 0.5 } },
      vertexShader: `varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uA; varying float vY;
        void main() { float a = uA * pow(vY, 1.6); gl_FragColor = vec4(uColor * a, a); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    beamMats.push(m)
    const beam = new THREE.Mesh(beamGeo, m)
    beam.raycast = () => {}
    // направление: по кругу, вниз на 20–75°
    const yaw = (i / 22) * Math.PI * 2 + Math.random() * 0.25
    const down = 0.35 + Math.random() * 0.95
    beam.rotation.set(0, yaw, 0, 'YXZ')
    beam.rotateX(-(Math.PI / 2 - down)) // от вертикали вниз к горизонту
    beams.add(beam)
  }
  add(beams)
  ticks.push((t) => {
    ball.rotation.y = t * 0.6
    beams.rotation.y = t * 0.6
    beamMats.forEach((m, i) => (m.uniforms.uA.value = 0.32 + 0.18 * Math.sin(t * 2.3 + i * 1.7)))
    spots.forEach((sp, i) => {
      const a = t * 0.6 + (i * Math.PI * 2) / 3
      sp.target.position.set(X + Math.cos(a) * 2.4, 1.2 + Math.sin(t * 0.7 + i) * 0.5, -8.5 + Math.sin(a) * 3)
    })
  })
  // ковёр с узором вместо простого круга
  const rugTex = canvasTex(256, 256, (c) => {
    c.fillStyle = '#ff9be0'
    c.beginPath()
    c.arc(128, 128, 126, 0, Math.PI * 2)
    c.fill()
    for (let r = 110; r > 10; r -= 22) {
      c.strokeStyle = r % 44 ? '#ffffff' : '#c27aff'
      c.lineWidth = 6
      c.beginPath()
      c.arc(128, 128, r, 0, Math.PI * 2)
      c.stroke()
    }
  })
  return { tick: (t: number) => ticks.forEach((f) => f(t)), rugTex }
}


/** Неоновые вывески с анимацией, стена телевизоров, гирлянды над витринами, баннеры и постеры 90-х (обложки из
 *  textures/posters) — по всем залам. Вывеска — канва 256×256, перерисовывается ~15 раз в секунду, пока её видно. */
function mallNeon(add: (...o: THREE.Object3D[]) => void, ctx: { loader: THREE.TextureLoader }) {
  const ticks: ((t: number) => void)[] = []
  const signs: { mesh: THREE.Mesh; c: CanvasRenderingContext2D; tex: THREE.CanvasTexture; draw: (c: CanvasRenderingContext2D, t: number) => void; last: number }[] = []
  // неоновая трубка: цветное свечение и светлая сердцевина
  const tube = (c: CanvasRenderingContext2D, color: string, w: number, path: () => void) => {
    c.save()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.shadowColor = color
    c.shadowBlur = 18
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    path()
    c.stroke()
    c.shadowBlur = 0
    c.strokeStyle = 'rgba(255,255,255,0.85)'
    c.lineWidth = Math.max(1.5, w * 0.3)
    c.beginPath()
    path()
    c.stroke()
    c.restore()
  }
  const star = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2
      const rr = i % 2 ? r * 0.45 : r
      i ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
  }
  // надпись трубкой: буквы зажигаются по одной, потом горят и изредка моргают
  const neonText = (c: CanvasRenderingContext2D, t: number, text: string, color: string) => {
    c.font = `italic 700 ${Math.min(96, Math.floor(420 / text.length))}px "Comfortaa", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const lit = Math.floor((t % 6) * 3)
    const w = c.measureText(text).width
    let x = 128 - w / 2
    ;[...text].forEach((ch, i) => {
      const cw = c.measureText(ch).width
      c.globalAlpha = i < lit ? (Math.sin(t * 11 + i * 5) > 0.97 ? 0.3 : 1) : 0.18
      c.save()
      c.shadowColor = color
      c.shadowBlur = 20
      c.lineWidth = 6
      c.strokeStyle = color
      c.strokeText(ch, x + cw / 2, 128)
      c.shadowBlur = 0
      c.lineWidth = 2
      c.strokeStyle = '#ffffff'
      c.strokeText(ch, x + cw / 2, 128)
      c.restore()
      x += cw
    })
    c.globalAlpha = 1
  }
  const DRAW: Record<string, (c: CanvasRenderingContext2D, t: number) => void> = {
    // пальма на закате: полосы солнца бегут вниз
    palm: (c, t) => {
      for (let i = 0; i < 4; i++) tube(c, '#ff8a3a', 4, () => {
        const y = 150 + i * 14 + ((t * 12) % 14)
        const half = Math.sqrt(Math.max(0, 60 * 60 - (y - 150) ** 2))
        c.moveTo(150 - half, y)
        c.lineTo(150 + half, y)
      })
      tube(c, '#ff4ec8', 5, () => c.arc(150, 150, 60, Math.PI, 0))
      tube(c, '#3fe0b0', 6, () => {
        c.moveTo(90, 230)
        c.quadraticCurveTo(100, 150, 80, 80)
        for (const [dx, dy] of [[-50, 10], [-30, -30], [20, -35], [50, 0], [40, 25]]) {
          c.moveTo(80, 80)
          c.quadraticCurveTo(80 + dx * 0.5, 80 + dy - 20, 80 + dx, 80 + dy)
        }
      })
    },
    // сердце бьётся: два удара и пауза
    heart: (c, t) => {
      const ph = t % 1.2
      const k = 1 + (ph < 0.15 ? ph / 0.15 : ph < 0.3 ? (0.3 - ph) / 0.15 : ph < 0.45 ? (ph - 0.3) / 0.15 * 0.6 : ph < 0.6 ? (0.6 - ph) / 0.15 * 0.6 : 0) * 0.12
      c.save()
      c.translate(128, 132)
      c.scale(k, k)
      tube(c, '#ff4e8a', 8, () => {
        c.moveTo(0, 70)
        c.bezierCurveTo(-110, 0, -60, -90, 0, -35)
        c.bezierCurveTo(60, -90, 110, 0, 0, 70)
      })
      c.restore()
    },
    // кассета: катушки крутятся
    cassette: (c, t) => {
      tube(c, '#3fe0ff', 5, () => c.roundRect(28, 64, 200, 128, 14))
      tube(c, '#ff4ec8', 4, () => c.roundRect(64, 92, 128, 44, 8))
      for (const x of [94, 162]) {
        tube(c, '#ffd86a', 4, () => c.arc(x, 114, 16, 0, Math.PI * 2))
        tube(c, '#ffd86a', 3, () => {
          for (let i = 0; i < 3; i++) {
            const a = t * 3 + (i * Math.PI * 2) / 3
            c.moveTo(x, 114)
            c.lineTo(x + Math.cos(a) * 14, 114 + Math.sin(a) * 14)
          }
        })
      }
      tube(c, '#3fe0ff', 4, () => {
        c.moveTo(80, 192)
        c.lineTo(92, 168)
        c.lineTo(164, 168)
        c.lineTo(176, 192)
      })
    },
    // звёзды мерцают по очереди
    stars: (c, t) => {
      ;[[90, 100, 44, '#ffd86a'], [178, 80, 28, '#3fe0ff'], [170, 176, 34, '#ff4ec8']].forEach(([x, y, r, col], i) => {
        c.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + i * 2.1))
        tube(c, col as string, 5, () => star(c, x as number, y as number, r as number))
      })
      c.globalAlpha = 1
    },
    // стрелка: шевроны бегут к входу
    arrow: (c, t) => {
      for (let i = 0; i < 3; i++) {
        const on = Math.floor(t * 4) % 3 === 2 - i
        c.globalAlpha = on ? 1 : 0.25
        tube(c, '#c8ff3f', 9, () => {
          const x = 200 - i * 55
          c.moveTo(x, 70)
          c.lineTo(x - 50, 128)
          c.lineTo(x, 186)
        })
      }
      c.globalAlpha = 1
    },
    // «1999» — цифры мерцают, как старые трубки
    y1999: (c, t) => {
      c.font = 'italic 700 92px "Comfortaa", sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      ;[...'1999'].forEach((ch, i) => {
        const flick = Math.sin(t * 13 + i * 7) > 0.96 ? 0.25 : 1
        c.globalAlpha = flick
        c.save()
        c.shadowColor = '#c27aff'
        c.shadowBlur = 20
        c.lineWidth = 6
        c.strokeStyle = '#c27aff'
        c.strokeText(ch, 50 + i * 52, 128)
        c.shadowBlur = 0
        c.lineWidth = 2
        c.strokeStyle = '#ffffff'
        c.strokeText(ch, 50 + i * 52, 128)
        c.restore()
      })
      c.globalAlpha = 1
    },
    // молния вспыхивает
    bolt: (c, t) => {
      const ph = t % 2.4
      c.globalAlpha = ph < 0.08 || (ph > 0.16 && ph < 0.24) ? 1 : 0.55
      tube(c, '#ffd86a', 8, () => {
        c.moveTo(150, 30)
        c.lineTo(90, 140)
        c.lineTo(140, 140)
        c.lineTo(100, 230)
        c.lineTo(180, 110)
        c.lineTo(128, 110)
        c.lineTo(170, 30)
        c.closePath()
      })
      c.globalAlpha = 1
    },
    // рожок мороженого: шарик переливается цветами
    icecream: (c, t) => {
      tube(c, '#ffb04e', 6, () => {
        c.moveTo(88, 130)
        c.lineTo(128, 236)
        c.lineTo(168, 130)
        c.moveTo(100, 160)
        c.lineTo(156, 160)
      })
      tube(c, `hsl(${(t * 60) % 360}, 100%, 70%)`, 7, () => {
        c.moveTo(80, 130)
        c.bezierCurveTo(70, 60, 186, 60, 176, 130)
        c.closePath()
      })
      tube(c, '#ff4e8a', 5, () => c.arc(128, 54, 10, 0, Math.PI * 2))
    },
    // лаунж: виниловая пластинка крутится, блик бежит по бороздкам
    vinyl: (c, t) => {
      tube(c, '#c27aff', 6, () => c.arc(128, 128, 96, 0, Math.PI * 2))
      tube(c, '#c27aff', 3, () => c.arc(128, 128, 70, 0, Math.PI * 2))
      tube(c, '#ff4ec8', 5, () => c.arc(128, 128, 30, 0, Math.PI * 2))
      tube(c, '#ffffff', 4, () => c.arc(128, 128, 84, t * 2.5, t * 2.5 + 0.7))
    },
    // ноты подпрыгивают по очереди
    notes: (c, t) => {
      ;[[80, '#3fe0ff'], [168, '#ff4ec8']].forEach(([x, col], i) => {
        const y = 150 + Math.sin(t * 4 + i * 1.6) * 14
        tube(c, col as string, 6, () => {
          c.ellipse((x as number) - 16, y + 40, 18, 13, -0.4, 0, Math.PI * 2)
          c.moveTo((x as number) + 1, y + 36)
          c.lineTo((x as number) + 1, y - 60)
          c.lineTo((x as number) + 40, y - 40)
        })
      })
    },
    // месяц и звёздочки — «chill»-ночь
    moon: (c, t) => {
      tube(c, '#ffd86a', 7, () => {
        c.arc(120, 128, 78, 0.6, Math.PI * 2 - 0.6)
        c.arc(150, 112, 62, Math.PI * 2 - 0.85, 0.85, true)
      })
      ;[[196, 70, 14], [210, 150, 9]].forEach(([x, y, r], i) => {
        c.globalAlpha = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.5 + i * 2))
        tube(c, '#3fe0ff', 4, () => star(c, x, y, r))
      })
      c.globalAlpha = 1
    },
    // губы: поцелуй пульсирует
    lips: (c, t) => {
      const k = 1 + Math.max(0, Math.sin(t * 2.2)) * 0.06
      c.save()
      c.translate(128, 128)
      c.scale(k, k)
      tube(c, '#ff4e8a', 7, () => {
        c.moveTo(-90, 0)
        c.bezierCurveTo(-60, -50, -20, -40, 0, -22)
        c.bezierCurveTo(20, -40, 60, -50, 90, 0)
        c.bezierCurveTo(50, 60, -50, 60, -90, 0)
        c.moveTo(-90, 0)
        c.quadraticCurveTo(0, 18, 90, 0)
      })
      c.restore()
    },
    // радуга: дуги загораются по очереди
    rainbow: (c, t) => {
      ;['#ff4e8a', '#ffb04e', '#ffd86a', '#3fe0b0', '#3fe0ff', '#c27aff'].forEach((col, i) => {
        c.globalAlpha = Math.floor(t * 5) % 7 >= i ? 1 : 0.25
        tube(c, col, 6, () => c.arc(128, 190, 110 - i * 14, Math.PI, 0))
      })
      c.globalAlpha = 1
    },
    // коктейль с трубочкой: пузырьки поднимаются
    cocktail: (c, t) => {
      tube(c, '#3fe0ff', 6, () => {
        c.moveTo(60, 60)
        c.lineTo(196, 60)
        c.lineTo(128, 140)
        c.closePath()
        c.moveTo(128, 140)
        c.lineTo(128, 214)
        c.moveTo(92, 216)
        c.lineTo(164, 216)
      })
      tube(c, '#ff4ec8', 5, () => {
        c.moveTo(150, 90)
        c.lineTo(190, 24)
      })
      for (let i = 0; i < 3; i++) {
        const y = 110 - ((t * 30 + i * 20) % 50)
        tube(c, '#c8ff3f', 3, () => c.arc(112 + i * 14, y, 4, 0, Math.PI * 2))
      }
    },
    // вишенки покачиваются
    cherry: (c, t) => {
      const a = Math.sin(t * 2) * 0.12
      c.save()
      c.translate(128, 60)
      c.rotate(a)
      tube(c, '#3fe0b0', 5, () => {
        c.moveTo(0, 0)
        c.quadraticCurveTo(-40, 60, -50, 120)
        c.moveTo(0, 0)
        c.quadraticCurveTo(30, 60, 50, 110)
        c.moveTo(0, 0)
        c.quadraticCurveTo(40, -20, 70, -10)
      })
      tube(c, '#ff4e8a', 7, () => {
        c.moveTo(-14, 150)
        c.arc(-50, 150, 36, 0, Math.PI * 2)
        c.moveTo(86, 140)
        c.arc(50, 140, 36, 0, Math.PI * 2)
      })
      c.restore()
    },
    // надписи (лаунж): текст трубкой, буквы зажигаются по одной
    vibes: (c, t) => neonText(c, t, 'VIBES', '#ff4ec8'),
    love: (c, t) => neonText(c, t, 'LOVE', '#ff4e8a'),
    open247: (c, t) => neonText(c, t, '24/7', '#3fe0ff'),
    // джойстик: ручка качается, кнопки мигают
    joystick: (c, t) => {
      tube(c, '#3fe0ff', 6, () => c.roundRect(40, 160, 176, 56, 12))
      const a = Math.sin(t * 2.4) * 0.35
      tube(c, '#ff4ec8', 7, () => {
        c.moveTo(100, 160)
        c.lineTo(100 + Math.sin(a) * 90, 160 - Math.cos(a) * 90)
      })
      tube(c, '#ff4ec8', 6, () => c.arc(100 + Math.sin(a) * 100, 160 - Math.cos(a) * 100, 18, 0, Math.PI * 2))
      ;['#ffd86a', '#c8ff3f'].forEach((col, i) => {
        c.globalAlpha = Math.floor(t * 3 + i) % 2 ? 1 : 0.3
        tube(c, col, 5, () => c.arc(160 + i * 30, 188, 10, 0, Math.PI * 2))
      })
      c.globalAlpha = 1
    },
  }
  const sign = (kind: string, size: number, x: number, y: number, z: number, ry: number) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 256
    const c = cv.getContext('2d')!
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }))
    mesh.position.set(x, y, z)
    mesh.rotation.y = ry
    mesh.name = `neon-${kind}` // имя — для расстановки в превью (scripts/mover.js)
    mesh.userData.anim = true
    add(mesh)
    signs.push({ mesh, c, tex, draw: DRAW[kind], last: -1 })
  }
  // атриум: задняя стена между витринами и стена напротив, над закрытыми магазинами
  sign('arrow', 0.9, 3.7, 2.1, -3.93, 0)
  sign('heart', 1.0, 5.9, 3.0, -3.93, 0)
  sign('stars', 1.0, 14.3, 3.1, -3.93, 0)
  sign('bolt', 1.0, 25.2, 2.6, -3.93, 0)
  sign('palm', 1.4, 0, 3.4, 5.9, Math.PI)
  sign('y1999', 1.4, 16, 3.4, 5.9, Math.PI)
  // зал автоматов: джойстик на левой стене коридора; лаунж: кассета на задней стене; фудкорт: рожок у стойки кафе
  sign('joystick', 0.8, -2.05, 1.9, -10.8, Math.PI / 2)
  sign('cassette', 0.98, 7.7, 1.346, -8.687, Math.PI / 2)
  // лаунж: на стенах вместо постеров — неон (пластинка, ноты, месяц, губы)
  sign('vinyl', 0.9, 12.3, 1.9, -6.6, -Math.PI / 2)
  sign('notes', 0.8, 12.3, 2.0, -8.1, -Math.PI / 2)
  sign('moon', 0.9, 12.3, 1.9, -9.6, -Math.PI / 2)
  sign('lips', 1.04, 7.7, 1.063, -10.224, Math.PI / 2)
  sign('cherry', 0.81, 7.7, 2.251, -11.451, Math.PI / 2)
  sign('open247', 0.8, 7.7, 2.95, -11.55, Math.PI / 2)
  sign('rainbow', 1.21, 7.7, 2.802, -8.918, Math.PI / 2)
  sign('vibes', 1.1, 7.7, 2.056, -8.776, Math.PI / 2)
  sign('cocktail', 0.8, 7.7, 1.05, -11.45, Math.PI / 2)
  sign('love', 0.9, 12.3, 1.9, -11.0, -Math.PI / 2)
  sign('icecream', 0.9, 20.5, 2.1, -12.3, 0)
  ticks.push((t) => {
    for (const s of signs) {
      if (!s.mesh.visible || t - s.last < 1 / 10) continue // 10 раз в секунду: размытие свечения на канве недёшево
      s.last = t
      s.c.clearRect(0, 0, 256, 256)
      s.draw(s.c, t)
      s.tex.needsUpdate = true
    }
  })

  // стена телевизоров у задней стены атриума: шесть ящиков, на экранах — настроечная таблица, помехи и цветные полосы
  const tvs: { draw: (t: number) => void }[] = []
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group()
    g.position.set(13.85 + (i % 3) * 0.48, Math.floor(i / 3) * 0.42, -3.62)
    g.name = 'tvwall'
    add(g)
    const cv = document.createElement('canvas')
    cv.width = 64
    cv.height = 48
    const c = cv.getContext('2d')!
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    const screen = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    void realModel('tv.glb', 0.4).then((m) => {
      m.traverse((o) => void (/screen/i.test(o.name) && (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material = screen)))
      m.traverse((o) => void (/screen/i.test(o.name) && o.traverse((k) => void ((k as THREE.Mesh).isMesh && ((k as THREE.Mesh).material = screen)))))
      g.add(m)
    })
    const mode = i % 3
    tvs.push({
      draw: (t) => {
        if (mode === 0) {
          // цветные полосы настройки
          ;['#fff', '#ff0', '#0ff', '#0f0', '#f0f', '#f00', '#00f'].forEach((col, k) => ((c.fillStyle = col), c.fillRect(k * 9.2, 0, 9.2, 48)))
          c.fillStyle = 'rgba(0,0,0,0.25)'
          c.fillRect(0, (t * 40) % 48, 64, 4)
        } else if (mode === 1) {
          // помехи
          const img = c.createImageData(64, 48)
          for (let p = 0; p < img.data.length; p += 4) img.data[p] = img.data[p + 1] = img.data[p + 2] = Math.random() * 255, (img.data[p + 3] = 255)
          c.putImageData(img, 0, 0)
        } else {
          // переливающийся экран заставки
          const gr = c.createLinearGradient(0, 0, 64, 48)
          gr.addColorStop(0, `hsl(${(t * 50 + i * 40) % 360},90%,55%)`)
          gr.addColorStop(1, `hsl(${(t * 50 + i * 40 + 120) % 360},90%,35%)`)
          c.fillStyle = gr
          c.fillRect(0, 0, 64, 48)
        }
        tex.needsUpdate = true
      },
    })
  }
  let tvLast = 0
  ticks.push((t) => {
    if (t - tvLast < 1 / 12) return
    tvLast = t
    tvs.forEach((v) => v.draw(t))
  })

  // гирлянды-лампочки над проходами витрин (один InstancedMesh — одна отрисовка), огоньки бегут волной
  const spots: [number, number][] = [[-2.6, 2.6], [7.4, 12.6], [16, 24]]
  const per = 18
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), spots.length * per)
  const m4 = new THREE.Matrix4()
  spots.forEach(([a, b], s) => {
    for (let i = 0; i < per; i++) {
      const u = i / (per - 1)
      m4.makeTranslation(a + (b - a) * u, 3.75 - Math.sin(u * Math.PI) * 0.18, -3.82)
      bulbs.setMatrixAt(s * per + i, m4)
      bulbs.setColorAt(s * per + i, new THREE.Color(0xffd8a0))
    }
  })
  bulbs.frustumCulled = false
  bulbs.userData.anim = true
  bulbs.position.set(0, 0, 0)
  add(bulbs)
  const bc = new THREE.Color()
  ticks.push((t) => {
    for (let k = 0; k < spots.length * per; k++) bulbs.setColorAt(k, bc.setHSL(((k % 4) * 0.22 + 0.05) % 1, 1, 0.45 + 0.3 * Math.max(0, Math.sin(t * 4 - k * 0.7))))
    bulbs.instanceColor!.needsUpdate = true
  })

  // ещё свисающие баннеры над атриумом — покачиваются
  const banners: [number, string, string][] = [[5, '♥', '#ff4ec8'], [12, 'Y2K', '#8a6aff'], [19, 'WOW', '#3fe0b0'], [26, 'NEW', '#ffd86a']]
  const bans: THREE.Mesh[] = []
  for (const [x, text, col] of banners) {
    const tex = canvasTex(128, 300, (c) => {
      c.fillStyle = col
      c.fillRect(0, 0, 128, 300)
      c.fillStyle = '#ffffff'
      c.font = '700 46px "Comfortaa", sans-serif'
      c.textAlign = 'center'
      ;[...text].forEach((ch, i) => c.fillText(ch, 64, 70 + i * 62))
    })
    const b = plane(0.55, 1.3, std({ map: tex, side: THREE.DoubleSide, roughness: 0.7 }))
    b.geometry.translate(0, -0.65, 0)
    b.position.set(x, 5.7, -1.4)
    b.rotation.y = 0.3
    b.userData.anim = true
    add(b)
    bans.push(b)
  }
  ticks.push((t) => bans.forEach((b, i) => (b.rotation.z = Math.sin(t * 0.7 + i * 1.3) * 0.04)))

  // постеры 90-х: обложки альбомов и игр (textures/posters, из статей Википедии) — на стене напротив витрин и в лаунже
  const poster = (file: string, w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const t = ctx.loader.load(`${import.meta.env.BASE_URL}textures/posters/${file}.jpg`)
    t.colorSpace = THREE.SRGBColorSpace
    const p = plane(w, h, std({ map: t, roughness: 0.6 }))
    p.position.set(x, y, z)
    p.rotation.y = ry
    p.name = 'poster90'
    p.userData.anim = true // не сшивать: у каждого своя картинка
    add(p)
  }
  ;([['ff7', -0.45], ['crash', 0.45]] as const).forEach(([f, dx]) => poster(f, 0.6, 0.6, 8 + dx, 1.9, 5.92, Math.PI))
  ;([['re2', -0.45], ['spyro', 0.45]] as const).forEach(([f, dx]) => poster(f, 0.6, 0.6, 24 + dx, 1.9, 5.92, Math.PI))

  return { tick: (t: number) => ticks.forEach((f) => f(t)) }
}

/** Ещё детали атриума: небо с облаками в стеклянной крыше, балкон второго этажа с плющом, бегущие огни вокруг входа
 *  в аркаду, детская ракета-качалка за монетку, табличка «мокрый пол», стойка информации, пакеты с покупками. */
function atriumMore(add: (...o: THREE.Object3D[]) => void) {
  const ticks: ((t: number, dt: number) => void)[] = []
  const fx: Record<string, () => void> = {}
  const tag = (o: THREE.Object3D, id: string) => (o.traverse((x) => (x.userData.fx = id)), o)
  const gold = std({ color: 0xd8b060, roughness: 0.3, metalness: 0.5 })
  // небо: голубой градиент с облаками над стеклянной крышей
  const sky = canvasTex(1024, 256, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, '#6aa0ff')
    gr.addColorStop(1, '#bfe0ff')
    c.fillStyle = gr
    c.fillRect(0, 0, 1024, 256)
    for (let i = 0; i < 18; i++) {
      const x = Math.random() * 1024
      const y = 30 + Math.random() * 190
      c.fillStyle = 'rgba(255,255,255,0.85)'
      for (let k = 0; k < 6; k++) {
        c.beginPath()
        c.arc(x + k * 18 - 45, y + Math.sin(k) * 6, 16 + Math.random() * 14, 0, Math.PI * 2)
        c.fill()
      }
    }
  })
  const skyPlane = plane(44, 11, new THREE.MeshBasicMaterial({ map: sky, color: 0xa8b4cc })) // небо чуть приглушено — не выбеливает кадр
  skyPlane.rotation.x = Math.PI / 2
  skyPlane.position.set(12, 6.6, 1)
  add(skyPlane)
  ticks.push((_t, dt) => (sky.offset.x = (sky.offset.x + dt * 0.004) % 1))
  // балкон второго этажа над витринами: плита, стеклянные перила с золотым поручнем, плющ свисает вниз
  const deck = plasterOf(42, 1.4)
  add(block(42, 0.25, 1.4, deck, 12, 4.15, -3.3))
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.2, roughness: 0.02, clearcoat: 1, depthWrite: false })
  const rail = plane(42, 0.9, glass)
  rail.position.set(12, 4.72, -2.6)
  add(rail, block(42, 0.06, 0.08, gold, 12, 5.2, -2.6))
  const ivy = std({ color: 0x3a8a4a, roughness: 0.8 })
  for (let x = -8; x <= 32; x += 1.6) {
    const n = 3 + Math.floor(Math.random() * 4)
    for (let k = 0; k < n; k++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), ivy)
      leaf.scale.set(1, 0.6, 0.5)
      leaf.position.set(x + (Math.random() - 0.5) * 0.4, 4.0 - k * 0.17, -2.58)
      add(leaf)
    }
  }
  // бегущие огни: лампочки рамкой вокруг входа в аркаду
  const bulbs: THREE.MeshBasicMaterial[] = []
  const frame: [number, number][] = []
  for (let y = 0.2; y <= 3.4; y += 0.22) frame.push([-2.75, y], [2.75, y])
  for (let x = -2.6; x <= 2.6; x += 0.22) frame.push([x, 3.65])
  frame.forEach(([x, y]) => {
    const m = new THREE.MeshBasicMaterial({ color: 0xffd86a, toneMapped: false })
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), m)
    b.position.set(x, y, -3.85)
    add(b)
    bulbs.push(m)
  })
  ticks.push((t) => bulbs.forEach((m, i) => m.color.setHex((Math.floor(t * 8) + i) % 3 === 0 ? 0xffffff : 0xff9a3a)))
  // детская ракета-качалка за монетку
  const ride = new THREE.Group()
  const rocket = prop('rocketride.glb', 1.6, 'h', 0, 0, 0, 0, 'rocketride')
  ride.add(rocket)
  ride.position.set(1.0, 0, -0.9)
  ride.position.set(-1.7, 0, 0.6) // в стороне от стрелки к залу автоматов
  ride.rotation.y = 0.9
  add(tag(ride, 'ride'))
  let rock = 0
  fx.ride = () => {
    rock = 4
    ;[392, 494, 587, 784].forEach((f, i) => setTimeout(() => sfx.blip(f, 0.15, 'square', 0.04), i * 140))
  }
  ticks.push((t, dt) => {
    rock = Math.max(0, rock - dt)
    rocket.rotation.z = Math.sin(t * 6) * 0.06 * Math.min(1, rock)
    rocket.position.y = Math.abs(Math.sin(t * 6)) * 0.04 * Math.min(1, rock)
  })
  // табличка «осторожно, мокрый пол» у фонтана
  add(prop('wetfloor.glb', 0.65, 'h', 3.7, 0, 3.2, 0.4, 'wetfloor'))
  // стойка информации (модель) и вывеска «i» над ней; от нажатия звенит колокольчик
  const info = new THREE.Group()
  info.add(prop('infodesk.glb', 2.2, 'max', 0, 0, 0, 0, 'infodesk'))
  const iTex = canvasTex(128, 128, (c) => {
    c.fillStyle = '#3a6aff'
    c.beginPath()
    c.arc(64, 64, 60, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#ffffff'
    c.font = 'italic 700 84px serif'
    c.textAlign = 'center'
    c.fillText('i', 64, 94)
  })
  const iSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: iTex }))
  iSign.scale.set(0.45, 0.45, 1)
  iSign.position.y = 2.2
  info.add(iSign, block(0.02, 1.0, 0.02, gold, 0, 1.6, 0))
  info.position.set(17.5, 0, 2.6)
  info.rotation.y = Math.PI
  add(tag(info, 'info'))
  fx.info = () => sfx.blip(1568, 0.5, 'sine', 0.06)
  // пакеты с покупками у лавочек
  for (const [x, z, r] of [[1.2, 4.6, 0.3], [1.5, 4.5, -0.4], [13.0, 4.55, 0.2], [21.4, 4.6, -0.2]]) add(prop('bag.glb', 0.45, 'h', x, 0, z, r, 'bag'))
  return {
    tick: (t: number, dt: number) => ticks.forEach((f) => f(t, dt)),
    tap: (hit: THREE.Object3D | null) => {
      const id = hit?.userData.fx as string | undefined
      if (!id || !fx[id]) return false
      fx[id]()
      return true
    },
  }
}


/** Отражения: окружение-куб из нарисованных граней (небо сверху, тёплые витрины по сторонам) — глянцевый пол,
 *  металл и стекло начинают отражать, комната перестаёт быть плоской. */
function mallEnv() {
  const face = (top: string, mid: string, bottom: string, lights: boolean) => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const gr = g.createLinearGradient(0, 0, 0, 128)
    gr.addColorStop(0, top)
    gr.addColorStop(0.5, mid)
    gr.addColorStop(1, bottom)
    g.fillStyle = gr
    g.fillRect(0, 0, 128, 128)
    if (lights)
      for (let i = 0; i < 6; i++) {
        g.fillStyle = ['#ff6ab0', '#3fe0ff', '#ffd86a'][i % 3]
        g.fillRect(8 + i * 20, 56, 12, 10)
      }
    return c
  }
  const side = () => face('#cfe0ff', '#f4ece0', '#8a7a70', true)
  const cube = new THREE.CubeTexture([side(), side(), face('#ffffff', '#dfeaff', '#cfe0ff', false), face('#6a5a50', '#5a4a40', '#4a3a30', false), side(), side()])
  cube.colorSpace = THREE.SRGBColorSpace
  cube.needsUpdate = true
  return cube
}

/** Ещё слой деталей атриума: плитка по низу стен, розетка из плитки вокруг фонтана, флажки над коридором, фонари
 *  с тремя шарами, витрины второго этажа над балконом, автоматы со снеками и газировкой, банкомат, топиарии. */
function atriumExtra(add: (...o: THREE.Object3D[]) => void) {
  const gold = std({ color: 0xd8b060, roughness: 0.25, metalness: 0.8 })
  const chrome = std({ color: 0xe8ecf4, roughness: 0.15, metalness: 0.9 })
  // плитка по низу стен (до бирюзовой полосы): мелкая глазурованная, швы
  const tiles = canvasTex(256, 128, (c) => {
    c.fillStyle = '#d8e8e4'
    c.fillRect(0, 0, 256, 128)
    c.strokeStyle = 'rgba(80,110,110,0.45)'
    c.lineWidth = 2
    for (let x = 0; x <= 256; x += 32) (c.beginPath(), c.moveTo(x, 0), c.lineTo(x, 128), c.stroke())
    for (let y = 0; y <= 128; y += 32) (c.beginPath(), c.moveTo(0, y), c.lineTo(256, y), c.stroke())
  }, [20, 1])
  const tileMat = std({ map: tiles, roughness: 0.15 })
  void tileMat
  for (const [x0, x1] of [[-9, -2.6], [2.6, 7.4], [12.6, 16], [24, 33]]) add(block(x1 - x0, 0.78, 0.02, pbr('tiles040', [(x1 - x0) / 1.2, 0.65]), (x0 + x1) / 2, 0.39, -3.985))
  add(block(42, 0.78, 0.02, pbr('tiles040', [35, 0.65]), 12, 0.39, 5.985))
  // розетка-компас из плитки вокруг фонтана
  const rose = canvasTex(512, 512, (c) => {
    c.translate(256, 256)
    for (let r = 250; r > 150; r -= 34) {
      c.fillStyle = r % 68 ? '#2aa898' : '#f4ece0'
      c.beginPath()
      c.arc(0, 0, r, 0, Math.PI * 2)
      c.fill()
    }
    for (let i = 0; i < 16; i++) {
      c.rotate(Math.PI / 8)
      c.fillStyle = i % 2 ? '#ff6ab0' : '#d8b060'
      c.beginPath()
      c.moveTo(0, 150)
      c.lineTo(22, 236)
      c.lineTo(-22, 236)
      c.closePath()
      c.fill()
    }
  })
  const roseMesh = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), std({ map: rose, roughness: 0.2, transparent: true }))
  roseMesh.rotation.x = -Math.PI / 2
  roseMesh.position.set(5.5, 0.006, 1.6)
  add(roseMesh)
  // флажки-гирлянда поперёк коридора, слегка колышутся
  const flags: THREE.Mesh[] = []
  const flagCols = [0xff4e8a, 0x3fe0ff, 0xffd86a, 0xc8ff3f, 0x8a6aff]
  for (let row = 0; row < 3; row++) {
    const x = 1 + row * 9
    for (let i = 0; i <= 14; i++) {
      const u = i / 14
      const z = -2.4 + u * 8
      const y = 5.4 - Math.sin(u * Math.PI) * 0.8
      const f = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.16), new THREE.Vector3(0, 0, 0.16), new THREE.Vector3(0, -0.36, 0)]), std({ color: flagCols[i % 5], side: THREE.DoubleSide, roughness: 0.7 }))
      f.geometry.computeVertexNormals()
      f.position.set(x, y, z)
      add(f)
      f.userData.anim = true // качается — не сшивать (mergeStatic)
      flags.push(f)
    }
  }
  // фонари с тёплым светом
  for (const [x, z] of [[-1.5, 3.4], [10.5, 3.6], [18.8, 0.6], [26, 3.4]]) {
    add(prop('lamppost.glb', 3.2, 'h', x, 0, z, 0, 'lamppost'))
  }
  // витрины второго этажа над балконом: окна с вывесками
  const up: [number, string, string][] = [[-5.5, 'SHOES', '#ff8a3a'], [0, 'GAMES', '#3fe0ff'], [5.5, 'BOOKS', '#c8ff3f'], [11, 'JEANS', '#3a6aff'], [16.5, 'PETS', '#ff6ab0'], [22, 'GIFTS', '#ffd86a'], [27.5, 'PHOTO', '#c27aff']]
  for (const [x, text, col] of up) {
    const win = canvasTex(256, 128, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, 128)
      gr.addColorStop(0, '#fff4e0')
      gr.addColorStop(1, '#d8c8b0')
      c.fillStyle = gr
      c.fillRect(0, 0, 256, 128)
      for (let i = 0; i < 8; i++) {
        c.fillStyle = ['#ff6ab0', '#3fe0ff', '#ffd86a', '#8a6aff'][i % 4]
        c.fillRect(12 + i * 30, 60 + (i % 2) * 14, 22, 40)
      }
    })
    const w = plane(3.6, 1.2, new THREE.MeshBasicMaterial({ map: win, toneMapped: false, color: 0xd0c8c0 }))
    w.position.set(x, 4.95, -3.98)
    const sign = neon(text, col, 1.6)
    sign.position.set(x, 5.75, -3.97)
    add(w, sign, block(3.7, 0.08, 0.06, gold, x, 5.55, -3.96))
  }
  // автоматы: снеки (витрина с рядами пачек) и газировка (светящаяся передняя панель с бутылками)
  const snackFront = canvasTex(256, 512, (c) => {
    c.fillStyle = '#1a1a24'
    c.fillRect(0, 0, 256, 512)
    for (let row = 0; row < 5; row++) {
      c.fillStyle = '#c8ccd8'
      c.fillRect(14, 70 + row * 76, 160, 4)
      for (let i = 0; i < 4; i++) {
        c.fillStyle = ['#ff3a4a', '#ffd86a', '#3fb8ff', '#ff8a3a', '#c8ff3f', '#8a6aff'][(row + i) % 6]
        c.fillRect(20 + i * 38, 22 + row * 76, 30, 48)
      }
    }
    c.fillStyle = '#2a2a3a'
    c.fillRect(186, 40, 56, 200)
    for (let i = 0; i < 12; i++) {
      c.fillStyle = '#c8ccd8'
      c.fillRect(194 + (i % 3) * 15, 60 + Math.floor(i / 3) * 18, 11, 12)
    }
    c.fillStyle = '#0a0a10'
    c.fillRect(20, 450, 150, 40)
  })
  const sodaFront = canvasTex(256, 512, (c) => {
    const gr = c.createLinearGradient(0, 0, 256, 512)
    gr.addColorStop(0, '#3a8aff')
    gr.addColorStop(1, '#0a2a8a')
    c.fillStyle = gr
    c.fillRect(0, 0, 256, 512)
    c.fillStyle = '#ffffff'
    c.font = 'italic 700 58px "Comfortaa", sans-serif'
    c.textAlign = 'center'
    c.fillText('COLA', 110, 120)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = ['#ff3a4a', '#ffd86a', '#c8ff3f'][i % 3]
      c.fillRect(30 + (i % 3) * 56, 200 + Math.floor(i / 3) * 110, 40, 90)
    }
    c.fillStyle = '#c8ccd8'
    c.fillRect(200, 180, 36, 160)
  })
  const vend = (front: THREE.Texture, body: number, x: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.75), [std({ color: body }), std({ color: body }), std({ color: body }), std({ color: body }), new THREE.MeshBasicMaterial({ map: front, toneMapped: false }), std({ color: body })])
    m.position.set(x, 0.93, z)
    m.rotation.y = ry
    const glow = new THREE.PointLight(0x8ab8ff, 0.8, 2.5, 1.6)
    glow.position.set(x + Math.sin(ry) * 0.6, 1.2, z + Math.cos(ry) * 0.6)
    add(m, glow)
  }
  // у стены напротив, в простенках между витринами
  void vend, snackFront, sodaFront // самодельные автоматы заменены моделью
  add(prop('vending.glb', 1.9, 'h', -0.6, 0, 5.35, Math.PI, 'vending'), prop('vending.glb', 1.9, 'h', 0.6, 0, 5.35, Math.PI, 'vending'))
  // банкомат в стене
  const atmTex = canvasTex(128, 192, (c) => {
    c.fillStyle = '#c8ccd8'
    c.fillRect(0, 0, 128, 192)
    c.fillStyle = '#1a4a8a'
    c.fillRect(0, 0, 128, 34)
    c.fillStyle = '#ffffff'
    c.font = '700 22px sans-serif'
    c.textAlign = 'center'
    c.fillText('ATM', 64, 25)
    c.fillStyle = '#2a8a6a'
    c.fillRect(18, 46, 92, 60)
    c.fillStyle = '#2a2a3a'
    for (let i = 0; i < 12; i++) c.fillRect(30 + (i % 3) * 24, 116 + Math.floor(i / 3) * 16, 18, 11)
  })
  const atm = plane(0.6, 0.9, std({ map: atmTex, roughness: 0.4 }))
  atm.rotation.y = Math.PI
  atm.position.set(8, 1.35, 5.96)
  add(atm, block(0.7, 1.0, 0.04, chrome, 8, 1.35, 5.98))
  // топиарии-шары в кадках у лавочек
  const leaf = std({ color: 0x2f7a3a, roughness: 0.8 })
  for (const [x, z] of [[0.8, 5.3], [3.2, 5.3], [12.3, 5.3], [14.7, 5.3], [20.8, 5.3], [23.2, 5.3]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 16), std({ color: 0xf4ece0, roughness: 0.4 }))
    pot.position.set(x, 0.2, z)
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 2), leaf)
    ball.position.set(x, 0.75, z)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 20), gold)
    ring.rotation.x = Math.PI / 2
    ring.position.set(x, 0.39, z)
    add(pot, ball, ring, block(0.03, 0.3, 0.03, std({ color: 0x6a4a2a }), x, 0.45, z))
  }
  return { tick: (t: number) => flags.forEach((f, i) => (f.rotation.z = Math.sin(t * 1.5 + i * 0.7) * 0.15)) }
}


/** Третий слой деталей атриума: подвесной указатель, дирижабль SALE, стеклянный лифт, табло рекордов у аркады,
 *  картонные фигуры и попкорн у кино, тележка уборщика, стойка с очками, кашпо, шарик под крышей, EXIT и камеры. */
function atriumMore2(add: (...o: THREE.Object3D[]) => void) {
  const ticks: ((t: number) => void)[] = []
  const chrome = std({ color: 0xe8ecf4, roughness: 0.15, metalness: 0.9 })
  const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => (o.position.set(x, y, z), o)
  const label = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, glow = false) =>
    plane(w, h, glow ? new THREE.MeshBasicMaterial({ map: canvasTex(Math.round(w * 256), Math.round(h * 256), draw), toneMapped: false }) : std({ map: canvasTex(Math.round(w * 256), Math.round(h * 256), draw), roughness: 0.5 }))
  // подвесной указатель над коридором: две стороны, на тросах
  const dir = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#1a3a8a'
    c.fillRect(0, 0, 768, 128)
    c.fillStyle = '#ffffff'
    c.font = '700 48px "Comfortaa", sans-serif'
    c.textAlign = 'left'
    c.fillText(`← ${tr('АРКАДА')}`, 24, 82)
    c.textAlign = 'right'
    c.fillText(`${tr('ФУДКОРТ')} →`, 744, 82)
  }
  const sign = new THREE.Group()
  const a = label(3, 0.5, dir, true)
  const b = label(3, 0.5, dir, true)
  b.rotation.y = Math.PI
  b.position.z = -0.02
  sign.add(a, b, block(0.015, 1.2, 0.015, chrome, -1.3, 0.85, 0), block(0.015, 1.2, 0.015, chrome, 1.3, 0.85, 0))
  sign.position.set(12, 4.3, 2.6)
  add(sign)
  // рекламный дирижабль (модель) под стеклянной крышей — медленно плывёт вдоль коридора
  const blimp = new THREE.Group()
  const blimpModel = prop('blimp.glb', 3.2, 'max', 0, 0, 0, 0, 'blimp')
  blimpModel.rotation.set(0, 0, Math.PI / 2) // в файле дирижабль стоит носом вверх — кладём вдоль коридора
  blimp.add(blimpModel)
  add(blimp)
  ticks.push((t) => {
    const u = (Math.sin(t * 0.05) + 1) / 2
    blimp.position.set(-2 + u * 26, 5.1 + Math.sin(t * 0.6) * 0.08, 0.4)
    blimp.rotation.y = Math.cos(t * 0.05) > 0 ? 0 : Math.PI
  })
  // табло рекордов у входа в аркаду
  add(
    at(label(1.2, 0.9, (c) => {
        c.fillStyle = '#05060f'
        c.fillRect(0, 0, 307, 230)
        c.fillStyle = '#ff4ec8'
        c.font = '700 26px "Courier New", monospace'
        c.fillText('HIGH SCORES', 60, 34)
        const rows = [['1', 'ACE', '98500'], ['2', 'ZOE', '87200'], ['3', 'MAX', '75000'], ['4', 'KAT', '64100'], ['5', 'YOU', '?????']]
        rows.forEach(([n, name, sc], i) => {
          c.fillStyle = ['#ffd86a', '#3fe0ff', '#c8ff3f', '#ffffff', '#ff8a3a'][i]
          c.fillText(`${n}. ${name}  ${sc}`, 30, 74 + i * 32)
        })
      }, true), -4.2, 2.65, -3.93),
    block(1.3, 1.0, 0.05, std({ color: 0x23232c }), -4.2, 2.65, -3.97),
  )
  // картонные фигуры из фильмов и тележка с попкорном у кинотеатра
  // постеры на стойках у кинотеатра (модели) вместо картонных фигур
  add(prop('poster_alien.glb', 1.9, 'h', 26.6, 0, 4.9, Math.PI - 0.3, 'poster'), prop('poster_incredibles.glb', 1.9, 'h', 29.6, 0, 4.9, Math.PI + 0.3, 'poster'))
  add(prop('popcorn.glb', 1.7, 'h', 25.2, 0, 4.4, Math.PI + 0.2, 'popcorn'))
  // стойка с кассетами посреди коридора
  add(prop('vhsrack.glb', 1.1, 'h', 12.8, 0, 2.4, Math.PI, 'vhsrack'))
  // плющ в подвесных горшках под балконом
  for (let x = -3; x <= 27; x += 6) add(prop('pothos.glb', 0.9, 'h', x, 2.75, -2.75, x * 0.7, 'pothos'))
  // мелочи: таблички EXIT над торцами, камеры наблюдения на колоннах, датчики дыма на балконе
  const exitTex = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#0a8a3a'
    c.fillRect(0, 0, 154, 64)
    c.fillStyle = '#ffffff'
    c.font = '700 40px sans-serif'
    c.textAlign = 'center'
    c.fillText('EXIT', 77, 47)
  }
  const ex1 = label(0.6, 0.25, exitTex, true)
  ex1.rotation.y = Math.PI / 2
  ex1.position.set(-8.97, 3.2, 1)
  const ex2 = label(0.6, 0.25, exitTex, true)
  ex2.rotation.y = -Math.PI / 2
  ex2.position.set(32.97, 3.6, 1)
  add(ex1, ex2)
  const camMat = std({ color: 0xf0f0f4, roughness: 0.4 })
  for (const x of [-2.9, 15.7]) {
    const cam = new THREE.Group()
    const bodyC = block(0.12, 0.1, 0.26, camMat, 0, 0, 0.13)
    const lensC = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), new THREE.MeshBasicMaterial({ color: 0x111111 }))
    lensC.position.set(0, 0, 0.265)
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false }))
    led.position.set(0.04, 0.03, 0.26)
    cam.add(bodyC, lensC, led)
    cam.position.set(x, 3.4, -3.65)
    cam.rotation.set(0.35, x < 0 ? 0.5 : -0.5, 0)
    add(cam)
    ticks.push((t) => (led.visible = Math.floor(t * 1.5) % 2 === 0))
  }
  for (let x = -4; x <= 28; x += 8) {
    const det = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 14), camMat)
    det.position.set(x, 4.0, -3.2)
    add(det)
  }
  return { tick: (t: number) => ticks.forEach((f) => f(t)) }
}

/** Наполнение атриума: киоск с шарами, автоматы с жвачкой, фотобудка, стенд «Вы здесь», баннеры, часы, таксофон.
 *  Всё живёт само и отвечает на нажатие (userData.fx): шары подпрыгивают, жвачка выкатывается, фотобудка вспыхивает. */
function atrium(add: (...o: THREE.Object3D[]) => void) {
  const ticks: ((t: number, dt: number) => void)[] = []
  const fx: Record<string, () => void> = {}
  const tag = (o: THREE.Object3D, id: string) => (o.traverse((x) => (x.userData.fx = id)), o)
  const chrome = std({ color: 0xd8dce8, roughness: 0.3, metalness: 0.4 })

  // тележка с хот-догами и связка воздушных шаров над ней; от нажатия шары подпрыгивают
  const cart = new THREE.Group()
  cart.add(prop('hotdog.glb', 2.3, 'h', 0, 0, 0, 0, 'hotdog'))
  const balloons = prop('balloons.glb', 1.5, 'max', -0.4, 2.0, 0, 0, 'balloons') // в модели шары разложены рядом — собираем в связку по размеру
  balloons.rotation.x = -Math.PI / 2 // в файле шары разложены плашмя — ставим связку стоймя
  cart.add(balloons)
  cart.position.set(0.6, 0, 1.2)
  cart.rotation.y = 0.5
  add(tag(cart, 'cart'))
  let hop = 0
  fx.cart = () => ((hop = 1), sfx.blip(880, 0.15, 'sine', 0.06))
  ticks.push((t, dt) => {
    hop = Math.max(0, hop - dt * 0.8)
    balloons.position.y = 2.0 + Math.sin(t * 1.1) * 0.05 + Math.sin(hop * 9) * hop * 0.25
    balloons.rotation.y = Math.sin(t * 0.4) * 0.15
  })

  // автоматы с жвачкой: стеклянные шары с цветными шариками на красных ножках; от нажатия выкатывается шарик
  const gum = new THREE.Group()
  const gumballs: THREE.Mesh[] = [0xff4ec8, 0xffd86a, 0x3fe0ff, 0xc8ff3f, 0xff8a3a].map((c) => new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), std({ color: c, roughness: 0.3 })))
  const rolling: { m: THREE.Mesh; v: THREE.Vector3; life: number }[] = []
  for (let k = 0; k < 3; k++) gum.add(prop('gumball.glb', 1.3, 'h', (k - 1) * 0.45, 0, 0, 0, 'gumball'))
  gum.position.set(6.3, 0, -3.35)
  add(tag(gum, 'gum'))
  fx.gum = () => {
    sfx.blip(520, 0.08, 'square', 0.04)
    setTimeout(() => sfx.blip(760, 0.1, 'triangle', 0.06), 250)
    const src = gumballs[Math.floor(Math.random() * gumballs.length)]
    const m = src.clone()
    m.position.set(gum.position.x + (Math.floor(Math.random() * 3) - 1) * 0.45, 0.9, gum.position.z + 0.18)
    add(m)
    rolling.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.6, 0.9), life: 3 })
  }
  ticks.push((_t, dt) => {
    for (const r of rolling) {
      r.life -= dt
      r.v.y -= 4 * dt
      r.m.position.addScaledVector(r.v, dt)
      if (r.m.position.y < 0.035) {
        r.m.position.y = 0.035
        r.v.y = Math.abs(r.v.y) * 0.45
        r.v.x *= 0.9
        r.v.z *= 0.9
      }
      if (r.life <= 0) r.m.removeFromParent()
    }
    for (let i = rolling.length - 1; i >= 0; i--) if (rolling[i].life <= 0) rolling.splice(i, 1)
  })

  // фотобудка; от нажатия — вспышка
  const booth = new THREE.Group()
  booth.add(prop('photobooth.glb', 2.2, 'h', 0, 0, 0, 0, 'photobooth'))
  const flash = new THREE.PointLight(0xffffff, 0, 4, 1.5)
  flash.position.set(0, 1.4, 0.9)
  booth.add(flash)
  booth.position.set(14.3, 0, -3.4)
  add(tag(booth, 'booth'))
  let flashT = 0
  fx.booth = () => ((flashT = 0.35), sfx.blip(1400, 0.06, 'square', 0.05))
  ticks.push((_t, dt) => {
    flashT = Math.max(0, flashT - dt)
    flash.intensity = flashT > 0 ? 6 : 0 // лампу не прячем: от числа ламп все шейдеры собираются заново — кадр замирал
  })

  // стенд «Вы здесь»: указатель торгового центра (модель)
  add(prop('directory.glb', 2.0, 'h', 2.6, 0, 3.0, 0.9, 'directory'))

  // висячие баннеры под стеклянной крышей
  const banners: [number, string, string][] = [[1.5, 'SALE', '#ff4e8a'], [8.5, '1999', '#3fe0ff'], [15.5, 'COOL!', '#c8ff3f'], [22.5, 'SALE', '#ffb04e']]
  const banGroup: THREE.Mesh[] = []
  for (const [x, text, col] of banners) {
    const tex = canvasTex(128, 320, (c) => {
      c.fillStyle = col
      c.fillRect(0, 0, 128, 320)
      c.fillStyle = '#ffffff'
      c.font = '700 44px "Comfortaa", sans-serif'
      c.textAlign = 'center'
      ;[...text].forEach((ch, i) => c.fillText(ch, 64, 60 + i * 56))
    })
    const b = plane(0.6, 1.5, std({ map: tex, side: THREE.DoubleSide, roughness: 0.7 }))
    b.geometry.translate(0, -0.75, 0)
    b.position.set(x, 5.8, 0.6)
    b.rotation.y = -0.35
    add(b, block(0.02, 0.2, 0.02, chrome, x, 5.9, 0.6))
    b.userData.anim = true
    banGroup.push(b)
  }
  ticks.push((t) => banGroup.forEach((b, i) => (b.rotation.z = Math.sin(t * 0.6 + i) * 0.03)))

  // большие часы над фонтаном на штанге под крышей; если у модели есть стрелки — показывают настоящее время
  const clock = new THREE.Group()
  clock.add(prop('clock.glb', 1.0, 'max', 0, 0, 0, 0, 'clock'), block(0.03, 1.2, 0.03, chrome, 0, 0.5, 0))
  clock.position.set(5.5, 4.0, 1.6)
  clock.rotation.y = 0.55
  add(clock)
  // циферблат свой: стекло модели в старом формате материала рисовалось сплошным белым диском и прятало стрелки —
  // стекло и стрелки модели убираем, поверх — ретро-циферблат с неоновым ободком и стрелки, идущие по настоящему времени
  const dial = canvasTex(256, 256, (c) => {
    c.fillStyle = '#0d1030'
    c.beginPath()
    c.arc(128, 128, 124, 0, Math.PI * 2)
    c.fill()
    c.shadowColor = '#ff4ec8'
    c.shadowBlur = 16
    c.strokeStyle = '#ff7ad8'
    c.lineWidth = 7
    c.beginPath()
    c.arc(128, 128, 112, 0, Math.PI * 2)
    c.stroke()
    c.shadowColor = '#3fe0ff'
    c.fillStyle = '#e8f4ff'
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      const big = i % 5 === 0
      c.save()
      c.translate(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96)
      c.rotate(a)
      c.fillRect(big ? -3 : -1, big ? -9 : -3, big ? 6 : 2, big ? 18 : 6)
      c.restore()
    }
    c.font = '700 30px "Comfortaa", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const [n, x, y] of [['12', 128, 58], ['3', 198, 130], ['6', 128, 200], ['9', 58, 130]] as const) c.fillText(n, x, y)
    c.shadowBlur = 0
    c.font = '700 13px "Comfortaa", sans-serif'
    c.fillStyle = '#ff9ae0'
    c.fillText('MALL TIME', 128, 165)
  })
  const face = new THREE.Group()
  face.position.set(0, 0.5, 0.045) // вплотную к лицу модели (она — плоский диск толщиной 8 см; отступ в 0,36 м сдвигал циферблат в сторону при взгляде сбоку)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), new THREE.MeshBasicMaterial({ map: dial, toneMapped: false }))
  const hand = (len: number, w: number, color: number, z: number) => {
    const g = new THREE.PlaneGeometry(w, len)
    g.translate(0, len / 2 - len * 0.12, 0) // ось — у основания, хвостик назад
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, toneMapped: false }))
    m.position.z = z
    face.add(m)
    return m
  }
  face.add(disc)
  const hH = hand(0.2, 0.03, 0xe8f4ff, 0.004)
  const hM = hand(0.3, 0.02, 0xe8f4ff, 0.006)
  const hS = hand(0.33, 0.008, 0xff4e8a, 0.008)
  const pin = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), new THREE.MeshBasicMaterial({ color: 0xff4e8a, toneMapped: false }))
  pin.position.z = 0.01
  face.add(pin)
  clock.add(face)
  ticks.push(() => {
    const d = new Date()
    const sec = d.getSeconds() + d.getMilliseconds() / 1000
    const min = d.getMinutes() + sec / 60
    hS.rotation.z = -(sec / 60) * Math.PI * 2 // секундная — плавно
    hM.rotation.z = -(min / 60) * Math.PI * 2
    hH.rotation.z = -(((d.getHours() % 12) + min / 60) / 12) * Math.PI * 2
    clock.traverse((o) => void (/Glass|Pointer/.test(o.name) && (o.visible = false)))
  })

  // таксофон на стене у зала автоматов
  add(prop('payphone.glb', 1.9, 'h', -4.5, 0, -3.55, 0, 'payphone'))

  return {
    tick: (t: number, dt: number) => ticks.forEach((f) => f(t, dt)),
    tap: (hit: THREE.Object3D | null) => {
      const id = hit?.userData.fx as string | undefined
      if (!id || !fx[id]) return false
      fx[id]()
      return true
    },
  }
}

export const play: RoomDef = {
  lean: true,
  w: 540,
  h: 960,
  vfov: 66,
  cam: VIEWS.atrium.pos,
  look: VIEWS.atrium.look,
  bg: 0x0a0a1c,
  tint: [0.98, 0.9, 1.08],
  bloom: 0.2, // слабое свечение: светлые стены и плафоны не выгорают
  flight: 0.9, // перелёт к автомату; между зонами — кривой через проходы витрин, дольше по длине пути (Room3D)
  parallax: 0.1,
  ao: 0, // без тёмных углов: торговый центр большой, проход AO рисовал бы его второй раз — на телефоне лагало
  build(scene, ctx) {
    NEONS.length = 0 // вывески этой сборки (комната пересобирается при каждом заходе)
    const add = (...o: THREE.Object3D[]) => scene.add(...o)
    const wallMat = plasterOf(42, 6)
    // ---------- коридор-атриум ----------
    const floor = plane(42, 10, pbr('terrazzo018', [42 / 2, 10 / 2], { roughness: 0.6 })) // цветной терраццо, как в торговых центрах 90-х
    floor.rotation.x = -Math.PI / 2
    floor.position.set(12, 0, 1)
    floor.receiveShadow = true
    // стена с витринами: сегменты между проходами
    const backSeg = (x0: number, x1: number) => {
      const p = plane(x1 - x0, 6, plasterOf(x1 - x0, 6))
      p.position.set((x0 + x1) / 2, 3, -4)
      add(p)
    }
    backSeg(-9, -2.6)
    backSeg(2.6, 7.4)
    backSeg(12.6, 16)
    backSeg(24, 33)
    // над проходами в магазины — стена до потолка (иначе видна пустота)
    for (const [x, w] of [[0, 5.2], [10, 5.2], [20, 8]] as const) {
      const p = plane(w, 2.4, plasterOf(w, 2.4))
      p.position.set(x, 4.8, -4)
      add(p)
    }
    const front = plane(42, 6, wallMat)
    front.rotation.y = Math.PI
    front.position.set(12, 3, 6)
    const endL = plane(10, 6, plasterOf(10, 6))
    endL.rotation.y = Math.PI / 2
    endL.position.set(-9, 3, 1)
    const endR = plane(10, 6, plasterOf(10, 6))
    endR.rotation.y = -Math.PI / 2
    endR.position.set(33, 3, 1)
    add(floor, front, endL, endR)
    // цветные полосы по стенам, как в торговых центрах 90-х: бирюзовая внизу, розовая под карнизом
    const teal = std({ color: 0x2ab0a0, roughness: 0.5 })
    const pink = std({ color: 0xff6ab0, roughness: 0.5 })
    for (const [y, m, hgt] of [[0.9, teal, 0.25], [4.4, pink, 0.18]] as const) {
      // у витрин — только между проходами, иначе полоса висела бы поперёк входа
      for (const [x0, x1] of [[-9, -2.6], [2.6, 7.4], [12.6, 16], [24, 33]]) if (y < 3.6) add(block(x1 - x0, hgt, 0.03, m, (x0 + x1) / 2, y, -3.97))
      if (y > 3.6) add(block(42, hgt, 0.03, m, 12, y, -3.97))
      add(block(42, hgt, 0.03, m, 12, y, 5.97))
    }
    // стеклянный потолок: рамы и светлые панели неба
    const sky = new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }) // стекло — сквозь него видно небо
    const beam = metal()
    for (let x = -8; x <= 32; x += 2.5) {
      const panel = plane(2.3, 9.4, sky)
      panel.rotation.x = Math.PI / 2
      panel.position.set(x, 6, 1)
      add(panel, block(0.12, 0.12, 10, beam, x + 1.25, 5.95, 1))
    }
    // напротив витрин — закрытые магазины с неоновыми вывесками
    const shops: [number, string, string][] = [
      [-4, 'ВИДЕО', '#ff4ec8'],
      [4, 'МУЗЫКА', '#3fe0ff'],
      [12, 'ИГРУШКИ', '#c8ff3f'],
      [20, 'ПИЦЦА', '#ffb04e'],
      [28, 'КИНО', '#8a6aff'],
    ]
    for (const [x, text, color] of shops) {
      const s = neon(tr(text), color, 2.6)
      s.rotation.y = Math.PI
      s.position.set(x, 3.4, 5.95)
      const win = shopWindow(text, color)
      win.rotation.y = Math.PI
      win.position.set(x, 0, 5.9)
      add(s, win)
    }
    // фонтан, пальмы, лавочки
    const f = fountain()
    f.g.position.set(6.5, 0, 0.95) // правее и ближе к камере атриума: не закрывает вывеску «АРКАДА»
    add(f.g)
    const fill = atrium(add)
    const more = atriumMore(add)
    const extra = atriumExtra(add)
    const more2 = atriumMore2(add)
    scene.environment = mallEnv() // отражения в глянцевом полу, металле и стекле
    scene.environmentIntensity = 0.28 // слабые: только блики, без пересвета (свет комнаты и так есть)
    for (const [x, z] of [[4.3, -2.9], [-3.6, -2.9], [7.3, -2.9], [16.5, 1.5], [25, 4.5]]) {
      add(prop('palm.glb', 2.9, 'h', x, 0, z, Math.random() * Math.PI * 2, 'palm'))
    }
    atriumDetails(add)
    // новые детали (модели): карусель, витрина-распродажа с манекенами и вешалкой, тележка для покупок, деревья,
    // тележка со сладкой ватой, газетный автомат, детская горка
    add(
      prop('carousel.glb', 3.4, 'h', 21.5, 0, 1.9, 0, 'carousel'),
      prop('mannequin.glb', 1.7, 'h', -4.6, 0, 5.15, Math.PI, 'mannequin'),
      prop('mannequin.glb', 1.7, 'h', -3.4, 0, 5.15, Math.PI - 0.3, 'mannequin'),
      prop('clothesrack.glb', 1.6, 'h', -6.4, 0, 4.9, Math.PI, 'clothesrack'),
      prop('trolley.glb', 1.0, 'h', 2.9, 0, 4.1, 0.4, 'trolley'),
      prop('ficus.glb', 2.6, 'h', 6.4, 0, 5.0, 0.5, 'ficus'),
      prop('ficus.glb', 2.6, 'h', 18.2, 0, 5.0, 2.1, 'ficus'),
      prop('cottoncandy.glb', 1.7, 'h', 15.2, 0, 4.4, Math.PI, 'cottoncandy'),
      prop('newsbox.glb', 1.1, 'h', -3.6, 0, -3.3, 0, 'newsbox'),
      prop('playground.glb', 3.5, 'max', 31, 0, 3.6, -Math.PI / 2, 'playground'),
    )
    // свет атриума: дневной сверху, тёплые пятна
    add(new THREE.HemisphereLight(0xcfd8ff, 0x3a2a4a, 0.6))
    const sun = new THREE.DirectionalLight(0xfff0e0, 0.6)
    sun.position.set(8, 12, 6)
    add(sun)

    // ---------- зал автоматов (x −2,6…2,6) ----------
    add(storefront(0, 5.2, tr('АРКАДА'), '#ff4ec8'))
    // внутри — готовый интерьер (лазертаг, ниже)
    // тумбочка под лава-лампу у входа
    const tbl = new THREE.Group()
    tbl.add(block(0.42, 0.04, 0.34, std({ color: 0x1c1a2a, roughness: 0.3 }), 0, 0.53, 0))
    for (const [x, z] of [[-0.18, -0.14], [0.18, -0.14], [-0.18, 0.14], [0.18, 0.14]]) tbl.add(block(0.025, 0.52, 0.025, beam, x, 0.26, z))
    tbl.position.set(-1.044, 0, -7.594) // под лампой; повёрнута и чуть крупнее — как поставила хозяйка
    tbl.rotation.y = -0.48
    tbl.scale.setScalar(1.094)
    add(tbl)

    // ---------- лаунж (x 7,4…12,6) ----------
    add(storefront(10, 5.2, tr('ЛАУНЖ'), '#c27aff'))
    // стены, пол и потолок лаунжа — готовый интерьер «Neon Bedroom» (dylanheyes, CC BY), без кровати: комната
    // 4,7 × 8 м, задняя стена с окном на ночной город — на z −12, открыта к атриуму; вещи и неон лаунжа — внутри неё
    void realModel('decor/neonbedroom.glb', 5).then((m) => {
      m.position.set(10, -0.85, -9.25) // пол модели — на 0,17 её высоты: опускаем на уровень пола торгового центра
      m.name = 'iLounge'
      m.getObjectByName('Neon_Bedroom_Mirrors_0')?.traverse((o) => (o.visible = false)) // зеркала убраны
      // волнистые панели с тумбой на левой стене перенесены в текстуре в угол у окна (на 3 м) — безделушки с тумбы туда же
      const tr = m.getObjectByName('Neon_Bedroom_Trinkets_0')
      if (tr) {
        m.updateMatrixWorld(true)
        const w = tr.getWorldPosition(new THREE.Vector3())
        w.z -= 2.99
        tr.position.copy(tr.parent!.worldToLocal(w))
      }
      add(m)
    })
    const chill = neon('chill', '#ff6ad0', 2.6, 'italic 700 200px "Comfortaa", sans-serif')
    chill.name = 'neon-chill'
    chill.scale.setScalar(0.83)
    chill.position.set(7.7, 3.0, -10.2) // на левой стене, не на окне
    chill.rotation.y = Math.PI / 2
    const loungeL = new THREE.PointLight(0xc27aff, 2.2, 6, 1.6)
    loungeL.position.set(10, 2.8, -8)
    add(chill, loungeL)
    // круглый ковёр и низкий столик
    const lounge = loungeDetails(add)
    const neonDecor = mallNeon(add, ctx)
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), mat({ map: lounge.rugTex, transparent: true }))
    rug.rotation.x = -Math.PI / 2
    rug.position.set(10.166, 0.07, -9.435) // над ковролином интерьера
    // столик-гриб (orange mushroom coffee table — Banstra, CC BY)
    const coffee = prop('mushtable.glb', 0.83, 'h', 10.131, 0, -8.572, 0, 'mushtable')
    add(rug, coffee)

    // ---------- фудкорт: внутри — готовый интерьер (кафе-мороженое, ниже) ----------
    add(storefront(20, 8, tr('ФУДКОРТ'), '#ffb04e'))
    // люди в кафе — те же герои Rocketbox, что и мини-ты, в рост взрослого: продавщица за стойкой (нажать — игра
    // «Торт по заказу»), посетительница в очереди у витрины, парень в наушниках у столиков. Живые: движения меняются
    // сами (loadHero). Места — до расстановки хозяйкой в превью
    const PEOPLE: [string, string, Place][] = [
      ['foodVendor', 'Female_Adult_15', [20.7, 0, -9.9, 0.15]], // левее стойки: у камеры фудкорта (23,4; −10,7) закрывала кадр
      ['foodGuest1', 'Sports_Female_02', [21.35, 0, -7.2, Math.PI - 0.2]],
      ['foodGuest2', 'Male_Adult_16', [18.6, 0, -7.0, Math.PI * 0.6]],
    ]
    const people: { update(dt: number): void }[] = []
    let peopleT = 0
    for (const [name, id, p] of PEOPLE) {
      const g = new THREE.Group()
      g.name = name // имя — для расстановки в превью (редактор)
      g.position.set(p[0], p[1], p[2])
      g.rotation.y = p[3]
      add(g)
      void loadHero(id, 1.68).then((h) => (g.add(h.group), people.push(h)))
    }

    // ---------- эскалатор на второй этаж ----------
    add(prop('escalator.glb', 5.0, 'h', 28.5, 0, -3.2, 0, 'escalator'))
    const upSign = neon(tr('2 ЭТАЖ'), '#3fe0ff', 2)
    upSign.position.set(28.5, 4.6, -3.98)
    add(upSign)

    // ---------- готовые интерьеры (Sketchfab, CC BY): лазертаг — в зале автоматов, кафе-мороженое — на фудкорте ----------
    const interiors: Promise<unknown>[] = []
    const interior = (file: string, h: number, x: number, z: number, ry: number, name: string) =>
      interiors.push(
        realModel(`decor/${file}`, h).then((m) => {
          // у интерьеров пол и стены помечены полупрозрачными (альфа в текстуре) — рисовались серыми: делаем
          // непрозрачными, а прозрачность текстуры оставляем вырезом
          m.traverse((o) => {
            const mesh = o as THREE.Mesh
            if (!mesh.isMesh) return
            for (const mt of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
              if (mt.transparent && mt.opacity >= 0.99) Object.assign(mt, { transparent: false, alphaTest: 0.5, depthWrite: true })
            }
          })
          m.position.set(x, 0, z)
          m.rotation.y = ry
          m.name = name
          add(m)
          if (name === 'iIce') openFront(m, -6.15) // стена с внутренней стороной (~−6,0)
        }),
      )
    /** Передняя стена кафе (со стороны атриума) — сплошная, без двери: камера при перелёте на фудкорт проходила сквозь
     *  неё. Срезаем треугольники перед плоскостью z = front — кафе открыто к атриуму, как витрина. */
    const openFront = (m: THREE.Object3D, front: number) => {
      m.updateMatrixWorld(true)
      const v = new THREE.Vector3()
      m.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const g = mesh.geometry
        const pa = g.attributes.position
        const idx = g.index ? Array.from(g.index.array) : [...Array(pa.count).keys()]
        const zOf = (i: number) => v.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld).z
        const keep: number[] = []
        for (let i = 0; i < idx.length; i += 3) {
          if (zOf(idx[i]) > front && zOf(idx[i + 1]) > front && zOf(idx[i + 2]) > front) continue
          keep.push(idx[i], idx[i + 1], idx[i + 2])
        }
        if (keep.length !== idx.length) g.setIndex(keep)
      })
    }
    // лазертаг — изогнутый коридор шириной ~5 м: вход совмещён с проходом витрины «АРКАДА» (x 0, z −4),
    // повёрнут так, чтобы изгиб уходил вглубь и не залезал в лаунж (x < 6)
    interior('lasertag.glb', 3.6, 1.01, -15.02, 0.2, 'iLaser')
    void interiors[interiors.length - 1].then(() =>
      scene.getObjectByName('iLaser')?.traverse((o) => {
        const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (mt?.emissiveMap) blinkWalls(mt)
      }),
    )
    // свет лазертага: неон по коридору — розовый и голубой вперемешку, мягкий общий фиолетовый
    for (const [x, z, c] of [[-1.9, -6.5, 0xff4ec8], [0.6, -9.5, 0x3fe0ff], [-1.9, -12.5, 0xff4ec8], [1.2, -16.5, 0x3fe0ff]]) {
      const l = new THREE.PointLight(c, 3, 9, 1.4)
      l.position.set(x, 2.8, z)
      add(l)
    }
    const hallFill = new THREE.PointLight(0xb08aff, 2.5, 12, 1.2)
    hallFill.position.set(-0.7, 3, -9)
    add(hallFill)
    interior('icecream.glb', 2.9, 20, -9.2, 0, 'iIce')
    // светлое пастельное кафе: ровный дневной свет и розовый отсвет
    const iceA = new THREE.PointLight(0xfff4ec, 3.5, 12, 1.2)
    iceA.position.set(20, 2.6, -7.5)
    const iceB = new THREE.PointLight(0xffb0d8, 2, 9, 1.4)
    iceB.position.set(17, 2.4, -10)
    const iceC = new THREE.PointLight(0xb0e8ff, 2, 9, 1.4)
    iceC.position.set(23, 2.4, -10)
    add(iceA, iceB, iceC)
    // у кафе в модели нет потолка: розовый, с круглыми плафонами
    const iceCeil = plane(11.4, 6.4, mat({ color: 0xf8d8e8 }))
    iceCeil.rotation.x = Math.PI / 2
    iceCeil.position.set(20, 2.88, -9.2)
    add(iceCeil)
    for (const [x, z] of [[17, -7.6], [20, -7.6], [23, -7.6], [17, -10.6], [20, -10.6], [23, -10.6]]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), new THREE.MeshBasicMaterial({ color: 0xfff8f0, toneMapped: false }))
      lamp.rotation.x = Math.PI / 2
      lamp.position.set(x, 2.87, z)
      add(lamp)
    }

    // ---------- вещи из магазина, места под них, рольставни закрытых зон ----------
    const decor = decorIn(scene, { at: AT, only: (id) => BIG.includes(id), ceil: 3.6, spin: ctx.spin, unspin: ctx.unspin })
    const zoneOpen = (id: string) => (PLAY_ZONES.find((z) => z.id === id)?.lvl ?? 1) <= decorNow.lvl
    const dyn = new THREE.Group()
    add(dyn)
    let slots: ReturnType<typeof slot>[] = []
    const shut = new THREE.Group()
    add(shut)
    // места пересобираются только изменившиеся: купленное уходит, остальные силуэты остаются (заново — подвисание и
    // на миг настоящие вещи, пока модели не перекрашены в силуэт)
    const refresh = () => {
      const prev = new Map(slots.map((s) => [s.g.userData.slot as string, s]))
      slots = BIG.filter((id) => !decorNow.ids.includes(id) && zoneOpen(ZONE_OF[id])).map((id) => {
        const open = (decorOf(id)?.lvl ?? 1) <= decorNow.lvl
        const old = prev.get(id)
        if (old && old.open === open) return prev.delete(id), old
        const s = slot(id, open)
        const p = AT[id]
        s.g.position.set(p[0], id === 'lava' ? p[1] : 0, p[2])
        dyn.add(s.g)
        if (s.ghost && SPIN_LAMPS.has(id)) ctx.spin(s.ghost.root, LAMP_SPIN) // лампа и до покупки крутится пальцем
        return s
      })
      for (const s of prev.values()) {
        if (s.ghost) ctx.unspin(s.ghost.root)
        dyn.remove(s.g)
      }
      // закрытые зоны — за рольставнями
      shut.clear()
      for (const [z, x] of [['hall', 0], ['lounge', 10], ['food', 20], ['up', 28.5]] as [string, number][]) {
        if (zoneOpen(z)) continue
        const sh = shutter(z === 'food' ? 8 : 5.2, PLAY_ZONES.find((q) => q.id === z)!.lvl)
        sh.position.set(x, 0, z === 'up' ? -1.2 : -3.98)
        shut.add(sh)
      }
    }
    refresh()
    window.addEventListener('decor-change', refresh)
    // ---------- анимация покупки: «?» прыгает, вспышка и искры — вещь куплена (decor-buy-commit), встаёт настоящей ----------
    const SHAKE = 0.9 // три прыжка «?» до вспышки
    let now = 0
    let buying: { s: (typeof slots)[number]; at: number; tick: number } | null = null
    const sparks: { p: THREE.Points; v: Float32Array; at: number }[] = []
    const burst = (pos: THREE.Vector3, color: number) => {
      const n = 60
      const xyz = new Float32Array(n * 3)
      const v = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2
        const up = Math.random() * 0.9 + 0.2
        const sp = 1.2 + Math.random() * 1.8
        v.set([Math.cos(a) * sp, up * sp, Math.sin(a) * sp], i * 3)
        xyz.set([pos.x, pos.y, pos.z], i * 3)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3))
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.07, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
      add(p)
      sparks.push({ p, v, at: now })
    }
    const onBuy = (e: Event) => {
      const s = slots.find((x) => x.g.userData.slot === (e as CustomEvent<string>).detail)
      if (s && !buying) buying = { s, at: now, tick: 0 }
    }
    window.addEventListener('decor-buy', onBuy)
    const buyTick = (t: number) => {
      now = t
      for (let i = sparks.length - 1; i >= 0; i--) {
        const k = sparks[i]
        const age = t - k.at
        const a = k.p.geometry.attributes.position as THREE.BufferAttribute
        for (let j = 0; j < a.count; j++) {
          k.v[j * 3 + 1] -= 3.2 / 60 // искры падают
          a.setXYZ(j, a.getX(j) + k.v[j * 3] / 60, a.getY(j) + k.v[j * 3 + 1] / 60, a.getZ(j) + k.v[j * 3 + 2] / 60)
        }
        a.needsUpdate = true
        ;(k.p.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - age / 1.1)
        if (age > 1.1) (scene.remove(k.p), k.p.geometry.dispose(), sparks.splice(i, 1))
      }
      if (!buying) return
      const { s } = buying
      // как блок «?» в старых играх: табличка подпрыгивает три раза (снизу будто стукнули), с приплюснутым приземлением
      const p = Math.min(1, (t - buying.at) / SHAKE)
      const hop = p * 3
      const f = hop % 1
      const n = Math.floor(hop)
      s.sign.position.y += Math.sin(Math.PI * f) * (0.1 + 0.05 * n)
      const squash = f < 0.18 ? (1 - f / 0.18) * 0.22 : 0 // только что приземлилась — сплющена
      s.sign.scale.x *= 1 + squash + 0.12 * n
      s.sign.scale.y *= 1 - squash + 0.12 * n
      ;(s.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.5 * p
      if (n + 1 > buying.tick && n < 3) (buying.tick = n + 1), sfx.move()
      if (p < 1) return
      const id = s.g.userData.slot as string
      burst(new THREE.Vector3().setFromMatrixPosition(s.sign.matrixWorld), 0xffe08a)
      burst(s.g.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 0x8ec0ff)
      sfx.sticker()
      buying = null
      window.dispatchEvent(new CustomEvent('decor-buy-commit', { detail: id }))
    }

    // ---------- указатели на полу: светящиеся стрелки к входам в зоны, с названием; нажал — идёшь туда ----------
    const arrows: { g: THREE.Group; i: number; mat: THREE.MeshBasicMaterial }[] = []
    const arrowAt: [string, number, number][] = [['hall', 0, -2.4], ['lounge', 10, -2.4], ['food', 20, -2.4], ['up', 27, 0.2]]
    for (const [id, x, z] of arrowAt) {
      const i = PLAY_ZONES.findIndex((q) => q.id === id)
      const g = new THREE.Group()
      const shape = new THREE.Shape()
      shape.moveTo(0, 0.45)
      shape.lineTo(0.38, 0)
      shape.lineTo(0.16, 0)
      shape.lineTo(0.16, -0.4)
      shape.lineTo(-0.16, -0.4)
      shape.lineTo(-0.16, 0)
      shape.lineTo(-0.38, 0)
      shape.closePath()
      const mat = new THREE.MeshBasicMaterial({ color: 0x8ec0ff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false })
      const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat)
      arrow.rotation.x = -Math.PI / 2
      arrow.position.y = 0.02
      const label = canvasTex(320, 96, (c) => {
        c.fillStyle = 'rgba(10,14,34,0.8)'
        c.beginPath()
        c.roundRect(4, 4, 312, 88, 20)
        c.fill()
        c.strokeStyle = '#8ec0ff'
        c.lineWidth = 4
        c.stroke()
        c.fillStyle = '#e8ecff'
        c.font = '700 36px "Comfortaa", sans-serif'
        c.textAlign = 'center'
        c.fillText(tr(PLAY_ZONES[i].title), 160, 60)
      })
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: label, transparent: true, depthWrite: false, toneMapped: false }))
      tag.scale.set(1.7, 0.51, 1)
      tag.position.y = 0.9
      // большая невидимая площадка — чтобы попасть пальцем
      const hit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 1.2), new THREE.MeshBasicMaterial({ visible: false }))
      hit.position.y = 0.4
      g.add(arrow, tag, hit)
      g.scale.setScalar(1.4)
      g.position.set(x, 0, z)
      g.traverse((o) => (o.userData.goZone = i))
      add(g)
      arrows.push({ g, i, mat })
    }

    // ---------- точки обзора ----------
    let yaw = 0 // осмотр свайпом: поворот взгляда в точке
    let at = PLAY_ZONES[playNow.i]?.id ?? 'atrium'
    let focus = false // камера у автомата (перелетела к нему по нажатию)
    // проходы витрин (со стороны атриума): из зала в зал камера выходит через свой проход, идёт вдоль витрин и входит
    // в следующий через его проход — прямой дугой она пролетала сквозь стены коридора и потолок кафе
    const DOOR: Record<string, [number, number, number]> = { hall: [0.2, 1.75, -2.3], arc: [0.2, 1.75, -2.3], lounge: [10, 1.75, -2.3], food: [20, 1.75, -2.3] }
    const go = (from: string | null) => {
      focus = false
      const v = VIEWS[at]
      const pos = V(v.pos)
      const dir = V(v.look).sub(pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      const look = pos.clone().add(dir)
      // путь: свой проход → дуга вдоль витрин → проход следующего зала → вид; одной плавной кривой (Room3D)
      const path: THREE.Vector3[] = []
      const near = from && wing(from) === wing(at) // внутри одного коридора — прямо, без выхода в атриум
      const out = from && !near && DOOR[from] ? V(DOOR[from]) : null
      const into = DOOR[at] && from && !near ? V(DOOR[at]) : null
      if (out) path.push(out)
      if (out && into) path.push(new THREE.Vector3((out.x + into.x) / 2, 1.9, -0.9)) // подальше от пальм и кадок у витрин
      if (into) path.push(into)
      if (at === 'up' && from !== 'atrium') path.push(new THREE.Vector3(24, 1.9, -1.4)) // к эскалатору — в обход карусели
      ctx.view(pos, look, v.fov, path.length ? path : undefined, true)
    }
    // нажатие по вещи: камера перелетает к ней и смотрит в лицо, игра автомата открывается по прилёту
    const flyTo = (o: THREE.Object3D) => {
      const fromView = !focus // летим из вида зоны (а не от другого автомата)
      focus = true
      const ry = o.rotation.y + (o.name === 'claw' ? -Math.PI / 2 : 0) // у крана перед (джойстик) — сторона −x модели
      const face = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry))
      const look = o.position.clone().setY(EYE[o.name] ?? Math.max(1.05, o.position.y + 0.3))
      // точка перед вещью: как можно дальше (до 1,5 м), но не внутри соседних вещей — автоматы стоят тесно
      const others = (o.parent?.children ?? []).filter((c) => c !== o).map((c) => new THREE.Box3().setFromObject(c).expandByScalar(0.2))
      let pos = look.clone().addScaledVector(face, 0.7).setY(1.55)
      for (let d = 1.5; d >= 0.7; d -= 0.1) {
        const p = look.clone().addScaledVector(face, d).setY(1.55)
        if (!others.some((b) => b.containsPoint(p.clone().setY(1)))) {
          pos = p
          break
        }
      }
      // в зале — через середину прохода, чтобы не задеть автоматы у стены
      const from = V(VIEWS[at].pos)
      const via = at === 'hall' && fromView ? new THREE.Vector3(0.3, 1.6, (from.z + pos.z) / 2) : undefined
      ctx.view(pos, look, undefined, via, true)
      near = o
    }
    let near: THREE.Object3D | null = null
    const camNear = (o: THREE.Object3D) => near === o
    // вид с дивана на телевизор (выставила хозяйка): из вида лаунжа — непрерывный низкий пролёт, как киношная камера,
    // по её траектории: камера опускается, долго смотрит налево (вывески, бирюзовый диван), у дивана плавно
    // разворачивается к телевизору; опоры — камеры и взгляда одной гладкой кривой; оттуда — танцевальная игра
    const SOFA_VIEW = { pos: V([8.788, 1.32, -8.356]), look: V([11.173, 0.732, -10.079]), fov: 69.3 } // редактор 70° → по рамке
    const SOFA_PATH: [[number, number, number], [number, number, number]][] = [
      [[11.05, 1.42, -4.9], [9.6, 0.5, -7.6]],
      [[9.85, 1.38, -7.4], [8.2, 0.9, -11.0]],
    ]
    const flySofa = () => {
      const fromView = !focus
      focus = true
      const snake = at === 'lounge' && fromView
      ctx.view(SOFA_VIEW.pos, SOFA_VIEW.look, SOFA_VIEW.fov, snake ? SOFA_PATH.map(([c]) => V(c)) : undefined, true, snake ? SOFA_PATH.map(([, l]) => V(l)) : undefined)
      near = scene.getObjectByName('tvStand') ?? null
    }
    // рисуется только зона, где стоим (и её свет): объект относится к зоне по месту; переход идёт под затемнением —
    // подмена не видна, а торговый центр не считает разом сотни вещей и два десятка ламп
    const zoneAt = (p: THREE.Vector3) => (p.z > -4.05 ? 'atrium' : p.x < 6.5 ? 'hall' : p.x < 13.5 ? 'lounge' : p.x < 26 ? 'food' : 'up')
    // с фудкорта видно в атриум (у кафе срезана передняя стена) — торговый центр, а не чёрная пустота
    const SHOW: Record<string, string[]> = { atrium: ['atrium', 'hall'], hall: ['hall'], arc: ['hall'], lounge: ['lounge'], food: ['food', 'atrium'], up: ['atrium', 'up'] }
    let pass: string[] = [] // на время перелёта видна и зона, откуда летим
    let passT = 0
    // число ламп в кадре — одно на все зоны: three.js при смене числа ламп пересобирает шейдеры всех материалов, и первый
    // перелёт в каждый зал дёргался; недостающие добираются пустыми лампами (без света, вдали)
    const pads: Record<'p' | 's', THREE.Light[]> = { p: [], s: [] }
    const want = { p: 0, s: 0 }
    const countLights = () => {
      const n = { p: 0, s: 0 }
      scene.traverseVisible((o) => {
        if (o.userData.pad) return
        if ((o as THREE.PointLight).isPointLight) n.p++
        else if ((o as THREE.SpotLight).isSpotLight) n.s++
      })
      return n
    }
    const RESERVE = 1 // запас: первая покупка со светом (лампа, автомат) загорается сразу
    let locked = false // комната показана: число ламп в шейдерах больше не меняется
    const pad = () => {
      const lights: THREE.Light[] = [] // лампы купленных вещей
      scene.getObjectByName('decor')?.traverse((o) => void ((o as THREE.PointLight).isPointLight && ((o.visible = true), lights.push(o as THREE.Light))))
      const n = countLights()
      // покупка в комнате добавляет лампу; больше планки нельзя — все шейдеры торгового центра собирались бы заново прямо
      // в кадре (зависало на много секунд, 24.12.2026). Лишние не светят до следующего входа, сами вещи видны как есть
      if (locked) for (const l of lights) {
        if (n.p <= want.p) break
        let seen = true
        for (let o: THREE.Object3D | null = l; o; o = o.parent) if (!o.visible) seen = false
        if (seen) (l.visible = false), n.p--
      }
      for (const k of ['p', 's'] as const) {
        want[k] = Math.max(want[k], n[k]) // догрузилась вещь со своей лампой — планка поднимается (один раз)
        while (pads[k].length < want[k] - n[k]) {
          const l = k === 'p' ? new THREE.PointLight(0, 0, 0.01) : new THREE.SpotLight(0, 0, 0.01)
          l.position.set(0, -50, 0)
          l.userData.pad = true
          scene.add(l)
          pads[k].push(l)
        }
        pads[k].forEach((l, i) => (l.visible = i < want[k] - n[k]))
      }
    }
    /** Сколько ламп нужно: наибольшее по всем зонам и перелётам между ними (отсев прогоняется без отрисовки). */
    const measure = () => {
      const was = at
      const wasPass = pass
      for (const z of Object.keys(SHOW)) {
        for (const f of [null, ...Object.keys(SHOW)]) {
          at = z
          pass = f && f !== z ? [wing(f), 'atrium'] : []
          cullZones()
          const n = countLights()
          want.p = Math.max(want.p, n.p)
          want.s = Math.max(want.s, n.s)
        }
      }
      at = was
      pass = wasPass
    }
    const cull = () => {
      cullZones()
      pad()
    }
    const cullZones = () => {
      const show = [...(SHOW[at] ?? ['atrium']), ...pass]
      for (const o of scene.children) {
        if (o === dyn || o === shut || o.userData.pad || o instanceof THREE.HemisphereLight || o instanceof THREE.DirectionalLight) continue
        if (o.name === 'decor') {
          o.children.forEach((c) => (c.visible = show.includes(zoneAt(c.position))))
          continue
        }
        // свет — только своей зоны (вещи соседней зоны видны в проёме, но её лампы не считаются)
        // пока летим, горит и свет зала, откуда летим: иначе он гас сразу и комната на полсекунды темнела
        const lit = (z: string) => z === wing(at) || (at === 'up' && z === 'atrium') || pass.includes(z)
        o.visible = o instanceof THREE.Light ? lit(zoneAt(o.position)) : show.includes(zoneAt(o.position))
      }
    }
    go(null)
    // до показа комнаты видны все зоны: шейдеры и текстуры всех залов попадают на видеокарту при загрузке (Room3D
    // компилирует видимое), а не рывком при первом перелёте в зал; отсев включается через пару кадров после показа
    let warm = 0
    const onShown = () => (warm ||= 1) // после prepare — уже 5
    window.addEventListener('room-shown', onShown)
    const onDecor = () => cull() // купили вещь с лампой: пустая лампа уступает место в том же кадре
    window.addEventListener('decor-change', onDecor)
    let cullT = 0 // модели догружаются позже — отсев повторяется
    let merged = false
    const onGo = () => {
      const next = PLAY_ZONES[playNow.i]?.id
      if (!next || next === at) return
      const from = at
      at = next
      yaw = 0
      go(from)
      pass = [wing(from), 'atrium']
      cull()
      clearTimeout(passT)
      passT = setTimeout(() => ((pass = []), cull()), 2300) // перелёт через проходы — до ~2 с
    }
    window.addEventListener('play-go', onGo)

    /** До показа (Room3D): окончательный вид сцены — тогда шейдеры собираются один раз. Раньше лампы пересчитывались
     *  после показа, и почти весь набор собирался второй раз уже в кадре: замирало на 5–10 с (24.12.2026). */
    const prepare = async () => {
      await shrinkDetailMaps(scene)
      if (!merged) merged = mergeStatic(scene, zoneAt)
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.deleteAttribute('tangent') // касательные рельефа считает сам шейдер — вдвое меньше вариантов
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) if (x.transparent && x.side === THREE.DoubleSide) x.forceSinglePass = true // один вариант вместо трёх
      })
      measure()
      want.p += RESERVE
      cull()
      locked = true
      warm = 5
    }
    /** Соседние открытые залы — заранее, по порядку: иначе вся их мебель уходила на видеокарту в первом перелёте (2,5 с рывков). */
    const later = () =>
      ['hall', 'lounge', 'food'].filter(zoneOpen).flatMap((z) => {
        const out: THREE.Object3D[] = []
        for (const o of scene.children) {
          if (o === dyn || o === shut || o.userData.pad || o instanceof THREE.Light) continue
          for (const c of o.name === 'decor' ? o.children : [o]) if (!c.visible && zoneAt(c.position) === z) out.push(c)
        }
        return out
      })
    return {
      prepare,
      later,
      tick: (t) => {
        const pdt = Math.min(0.05, peopleT ? t - peopleT : 0)
        peopleT = t
        if (at === 'food' || pass.includes('food')) for (const h of people) h.update(pdt) // анимация — только когда кафе в кадре
        if (warm > 0 && warm < 4) warm++ // показ: ещё пара кадров со всеми зонами — текстуры уходят на видеокарту
        if (warm === 4) (warm = 5), measure() // после показа: сколько ламп держать во всех зонах
        if (warm >= 4 && t - cullT > 0.5) {
          cullT = t
          if (!merged) merged = mergeStatic(scene, zoneAt) // как только неподвижные модели догрузились
          cull()
        }
        decor.tick(t)
        // неон: горит ровно с лёгким гулом, у каждой вывески раз в ~18 с короткий мягкий провал
        neonTime.value = t
        NEONS.forEach((m, i) => m.color.setScalar((t * 0.5 + i * 0.37) % 9 < 0.1 ? 0.6 : 0.92 + 0.08 * Math.sin(t * 1.5 + i)))
        // стрелки видны из атриума, к открытым зонам; пульсируют
        for (const a of arrows) {
          a.g.visible = at === 'atrium' && zoneOpen(PLAY_ZONES[a.i].id)
          a.mat.opacity = 0.45 + 0.35 * Math.abs(Math.sin(t * 2.2 + a.i))
        }
        f.tick(1 / 60)
        fill.tick(t, 1 / 60)
        more.tick(t, 1 / 60)
        extra.tick(t)
        more2.tick(t)
        neonDecor.tick(t)
        lounge.tick(t)
        slots.forEach((s, i) => {
          ;(s.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(t * 2 + i)
          if (s.ghost) {
            s.ghost.tick(t)
            // табличка — над макушкой силуэта (модель догружается — высота уточняется)
            // раз в полсекунды при любой частоте кадров (по границе секунды при редких кадрах табличка застревала в вещи)
            if (t - (s.g.userData.topAt ?? -1) > 0.5) (s.g.userData.topAt = t), (s.top = Math.max(0.75, (new THREE.Box3().setFromObject(s.ghost.root).max.y - s.g.position.y + 0.25) / s.g.scale.y)) // в своих единицах места: увеличенное место не уносит табличку вверх
          }
          s.sign.position.y = s.top + Math.sin(t * 1.4 + i) * 0.03
          s.sign.scale.set(0.42 / s.g.scale.x, 0.26 / s.g.scale.y, 1) // табличка одного размера при любом размере места
        })
        buyTick(t) // после табличек: дребезг поверх их обычного покачивания
      },
      swipe: (dx) => {
        const lim = wing(at) === 'hall' ? 0.35 : 1.2 // в зале камера у стены коридора — дальше поворота в кадр лезет стена вплотную
        yaw = focus ? 0 : Math.max(-lim, Math.min(lim, yaw + (dx > 0 ? 0.35 : -0.35)))
        go(null)
        return true
      },
      tap: (hit) => {
        let o: THREE.Object3D | null = hit
        while (o?.parent && o.parent.name !== 'decor') o = o.parent
        if (o?.parent?.name === 'decor' && BIG.includes(o.name)) {
          // к автомату — сначала перелёт, потом его огни и игра; уже стоим перед ним — сразу
          const near = focus && camNear(o)
          if (!near) flyTo(o) // уже стоим перед ним — камера не трогается
          if (near) decor.tapObject(hit)
          else setTimeout(() => decor.tapObject(hit), 1100)
          return true
        }
        // уголок с приставкой в лаунже: телевизор, PS2 или танцевальный коврик — подлёт к телевизору и танцевальная игра
        let pc: THREE.Object3D | null = hit
        while (pc && !['tvStand', 'ps2'].includes(pc.name)) pc = pc.parent
        if (pc) {
          const there = focus && camNear(scene.getObjectByName('tvStand')!)
          if (!there) flySofa()
          setTimeout(() => window.dispatchEvent(new CustomEvent('open-game', { detail: 'dance' })), there ? 0 : 1800)
          return true
        }
        // по дивану — на диван: тот же вид на телевизор, без игры
        let so: THREE.Object3D | null = hit
        while (so && so.name !== 'sofa' && so.name !== 'sofa2') so = so.parent
        if (so && at === 'lounge') return flySofa(), true
        if (fill.tap(hit) || more.tap(hit)) return true
        // продавщица кафе — игра «Торт по заказу»
        for (let o: THREE.Object3D | null = hit; o; o = o.parent)
          if (o.name === 'foodVendor') return window.dispatchEvent(new CustomEvent('open-game', { detail: 'cake' })), true
        // стрелка на полу — переход к зоне (его запускает PlayScene)
        if (hit?.userData.goZone !== undefined && at === 'atrium') return window.dispatchEvent(new CustomEvent('play-want', { detail: hit.userData.goZone as number })), true
        let x: THREE.Object3D | null = hit
        while (x && !x.userData.slot) x = x.parent
        if (!x) return focus ? (go(null), true) : false // нажатие мимо у автомата — назад к виду зоны
        // открытое место — «купить?» и анимация покупки на месте; закрытое по уюту — список вещей
        const id = x.userData.slot as string
        if ((decorOf(id)?.lvl ?? 1) <= decorNow.lvl) window.dispatchEvent(new CustomEvent('buy-ask', { detail: id }))
        else window.dispatchEvent(new Event('open-shop'))
        return true
      },
      dispose: () => {
        decor.dispose()
        window.removeEventListener('decor-change', refresh)
        window.removeEventListener('decor-change', onDecor)
        window.removeEventListener('play-go', onGo)
        window.removeEventListener('decor-buy', onBuy)
        window.removeEventListener('room-shown', onShown)
        clearTimeout(passT)
      },
    }
  },
}
