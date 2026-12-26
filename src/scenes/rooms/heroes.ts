import * as THREE from 'three'
import { baseOf, isMine, lowMaterial, wearMine } from '../../face/saved'
import { tracked } from './kit'

// Герои мини-себя — люди из Microsoft Rocketbox (MIT, github.com/microsoft/Microsoft-Rocketbox): FBX со скелетом Bip01
// и цветовые текстуры (ps1_models/source/rb_game.py → models/rocketbox/<id>/); обычные стоят в стиле PS2 (ps2.glb). Движения — из общей библиотеки
// (scripts/rb_anim.mjs → models/rocketbox/anim/<имя>.json), скелет общий — клип подходит любому. Герой всё время живой:
// раз в 10 секунд плавно переходит к новому движению из подборки своего пола; своё особое (anim: телефон, наушники,
// сумка…) выпадает чаще остальных.
export interface Hero {
  sex: 'f' | 'm'
  anim: string
}
const LIVING: Record<Hero['sex'], string[]> = {
  f: ['f_idle_neutral_01', 'f_idle_neutral_02', 'f_idle_breathe_01', 'f_idle_look_around_01', 'f_idle_roll_head_01', 'f_idle_shake_leg_01', 'f_idle_touch_hair_01', 'f_idle_waiting_01', 'f_idle_stretch_arms_01'],
  m: ['m_idle_neutral_01', 'm_idle_neutral_02', 'm_idle_breathe_01', 'm_idle_look_around_01', 'm_idle_look_around_02', 'm_idle_roll_head_01', 'm_idle_scratch_head_01', 'm_idle_waiting_01', 'm_idle_stretch_arms_01', 'm_gestic_thoughtful_01'],
}
const NEXT_EVERY = 10 // с на одно движение
// подборка героя: общие движения своего пола и своё особое — трижды (выпадает чаще)
const poolOf = (id: string) => [...new Set(LIVING[HEROES[id].sex])].concat(Array(3).fill(HEROES[id].anim))

export const HEROES: Record<string, Hero> = {
  Female_Adult_08: { sex: 'f', anim: 'f_idle_touch_hair_01' },
  Female_Adult_01: { sex: 'f', anim: 'f_idle_roll_head_01' },
  Female_Adult_04: { sex: 'f', anim: 'f_idle_look_around_01' },
  Female_Adult_05: { sex: 'f', anim: 'f_idle_shake_leg_01' },
  Female_Adult_15: { sex: 'f', anim: 'f_idle_waiting_01' },
  Business_Female_04: { sex: 'f', anim: 'f_cell_phone_textmessage' },
  Sports_Female_02: { sex: 'f', anim: 'f_idle_stretch_arms_01' },
  Male_Adult_06: { sex: 'm', anim: 'm_idle_look_around_01' },
  Male_Adult_01: { sex: 'm', anim: 'm_idle_scratch_head_01' },
  Male_Adult_08: { sex: 'm', anim: 'm_idle_roll_head_01' },
  Male_Adult_12: { sex: 'm', anim: 'm_idle_waiting_01' },
  Male_Adult_16: { sex: 'm', anim: 'm_headphones_idle' },
  Business_Male_01: { sex: 'm', anim: 'm_cell_phone_talk_01' },
  Business_Male_03: { sex: 'm', anim: 'm_gestic_thoughtful_01' },
  Business_Male_05: { sex: 'm', anim: 'm_cell_phone_textmessage' },
  Delivery_Male_01: { sex: 'm', anim: 'm_hold_bag_idle' },
  Police_Male_02: { sex: 'm', anim: 'm_idle_look_around_02' },
  Sports_Male_03: { sex: 'm', anim: 'm_idle_stretch_arms_01' },
}

// герои пола по порядку: первый стоит по умолчанию
const heroesOf = (sex: 'f' | 'm') => Object.keys(HEROES).filter((id) => HEROES[id].sex === sex)

/** Сохранённый герой как есть (и свой, по фото — face/saved.ts); из старых данных «girl» и пусто — первая девушка, «boy», «leon», «jesse» — первый парень. */
export const heroIdOf = (hero: string | undefined) => (hero && HEROES[baseOf(hero)] ? hero : heroesOf(!hero || hero === 'girl' ? 'f' : 'm')[0])

const DIR = `${import.meta.env.BASE_URL}models/rocketbox/`
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

const clips = new Map<string, Promise<THREE.AnimationClip>>()
const clipOf = (name: string) => {
  if (!clips.has(name)) clips.set(name, fetch(`${DIR}anim/${name}.json`).then((r) => r.json()).then((j) => THREE.AnimationClip.parse(j)))
  return clips.get(name)!
}

/** Пока открыт выбор героя — скачать в кэш браузера файлы всех героев по одному (модель, текстуры, движение):
 *  при переключении остаётся только разобрать модель, без ожидания сети. */
let prefetched = false
export function prefetchHeroes() {
  if (prefetched) return
  prefetched = true
  void fetch(`${DIR}files.json`)
    .then((r) => r.json() as Promise<Record<string, string[]>>)
    .then(async (files) => {
      for (const [id, list] of Object.entries(files)) {
        if (!HEROES[id]) continue
        for (const f of [...list.map((f) => `${DIR}${id}/${f}`), ...[...new Set(poolOf(id))].map((a) => `${DIR}anim/${a}.json`)]) await fetch(f).catch(() => undefined)
      }
    })
    .catch(() => undefined)
}

/** Обычный герой в стиле PS2 — готовый файл со скелетом (scripts/heroes_ps2.js + heroes_ps2_pack.py), сантиметры автора. */
async function loadReady(id: string) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  const m = (await new GLTFLoader().loadAsync(`${DIR}${id}/ps2.glb`)).scene
  m.traverse((o) => {
    const mm = o as THREE.SkinnedMesh
    if (!mm.isMesh) return
    mm.castShadow = true
    mm.frustumCulled = false
    const old = mm.material as THREE.MeshStandardMaterial
    mm.material = lowMaterial(old.map!, old.alphaTest > 0)
    old.dispose()
  })
  return m
}

/** Подробная модель героя (FBX): на неё лепится лицо с фото и встают свои герои; материалы — уже наши. */
export async function loadRaw(id: string) {
  const mgr = new THREE.LoadingManager()
  // FBX ссылается на .tga с диска автора — берём webp рядом с моделью; нормали и блики не нужны (матовый PBR) — вместо
  // них пиксель, их файлов в игре нет
  mgr.setURLModifier((url) => {
    if (url.endsWith('.fbx')) return url
    const file = decodeURIComponent(url.split(/[\\/]/).pop() ?? '')
    return /_(normal|specular)\.tga$/i.test(file) ? PIXEL : DIR + id + '/' + file.replace(/\.tga$/i, '.webp')
  })
  mgr.addHandler(/\.tga$/i, new THREE.TextureLoader(mgr)) // без обработчика .tga FBXLoader ставит пустую заглушку
  // FBXLoader отдаёт модель раньше её текстур — ждём и их (onLoad менеджера), иначе герой на миг чёрный
  const texDone = new Promise<void>((res) => (mgr.onLoad = res))
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js')
  const [m] = await Promise.all([new FBXLoader(mgr).loadAsync(`${DIR}${id}/${id}.fbx`), texDone])
  m.traverse((o) => {
    const mm = o as THREE.Mesh
    if (!mm.isMesh) return
    mm.castShadow = true
    mm.frustumCulled = false // кожа (skinned) двигается за пределы исходной рамки
    // Phong из FBX даёт NaN в свечении (bloom) — те же текстуры на PBR; волосы и ресницы — карточки с мягкой альфой:
    // низкий порог, иначе пряди рваные полосами
    const toStd = (old: THREE.Material) => {
      const p = old as THREE.MeshPhongMaterial
      const cut = /opacity/i.test(p.name)
      return new THREE.MeshStandardMaterial({ name: p.name, map: p.map ?? null, color: p.map ? 0xffffff : p.color, roughness: 0.8, metalness: 0, transparent: cut, alphaTest: cut ? 0.12 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide })
    }
    mm.material = Array.isArray(mm.material) ? mm.material.map(toStd) : toStd(mm.material)
  })
  return m
}

/** Модель героя: группа (рост h, низ в нуле, центр по x/z в нуле); update(dt) — каждый кадр. */
export async function loadHero(hero: string, h: number) {
  const id = baseOf(hero)
  const pool = poolOf(id)
  const model = isMine(hero) ? loadRaw(id).then(async (raw) => (await wearMine(raw, hero), raw)) : loadReady(id)
  const [m, firstClip] = await tracked(Promise.all([model, clipOf(HEROES[id].anim)]))
  // рост — по позе покоя (A-поза), до анимации: в движении рамка другая
  m.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(m, true)
  const k = h / b.getSize(new THREE.Vector3()).y
  m.scale.multiplyScalar(k)
  const c = b.getCenter(new THREE.Vector3())
  m.position.set(-c.x * k, -b.min.y * k, -c.z * k)
  const mixer = new THREE.AnimationMixer(m)
  // каждое движение крутится по кругу, пока не придёт время следующего; переход — плавный (crossFade), без позы куклы
  let cur = mixer.clipAction(firstClip).play()
  mixer.update(Math.random() * 2) // не все с первого кадра
  let wait = NEXT_EVERY
  let name = HEROES[id].anim
  const g = new THREE.Group()
  g.add(m)
  return {
    group: g,
    update(dt: number) {
      mixer.update(dt)
      if ((wait -= dt) > 0) return
      wait = NEXT_EVERY
      const others = pool.filter((n) => n !== name)
      name = others[Math.floor(Math.random() * others.length)]
      void clipOf(name).then((clip) => {
        const next = mixer.clipAction(clip)
        if (next === cur) return
        next.reset().play() // reset — снова включено: угасшее раньше движение three.js выключает
        next.crossFadeFrom(cur, 0.8, false)
        cur = next
      })
    },
  }
}
