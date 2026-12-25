import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { takeRenderer } from './gl'
import { dropModels, releaseUploaded } from './models'
import { sfx } from '../../hud/sfx'
import { t } from '../../lib/i18n'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { QUALITY, qualityWatch, SCALE } from './quality'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { loadsIdle, type RoomAction, type RoomCtx, type RoomDef, warmBus } from './kit'

// кривая Безье любой степени: гладкая от начала до конца, опорные точки только тянут её к себе
class Bezier3 extends THREE.Curve<THREE.Vector3> {
  constructor(private pts: THREE.Vector3[]) {
    super()
  }
  getPoint(t: number, out = new THREE.Vector3()) {
    const n = this.pts.length - 1
    out.set(0, 0, 0)
    let c = 1 // биномиальный коэффициент
    for (let i = 0; i <= n; i++) {
      out.addScaledVector(this.pts[i], c * Math.pow(1 - t, n - i) * Math.pow(t, i))
      c = (c * (n - i)) / (i + 1)
    }
    return out
  }
}
import { roomBus, setShown } from './roomBus'

const DPR = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)

/**
 * Комната кадра в настоящем 3D (по чек-листу docs/room-checklist.md): камера кадра, геометрия, мягкий свет с тенями,
 * тёмные углы (AO), свечение и фильтр ролика. Холст ровно по рамке кадра — надписи и зоны нажатия в процентах кадра
 * совпадают с предметами.
 */
// подсказки на экране загрузки — по одной, случайная (переводятся при показе)
const LOAD_TIPS = [
  'Предметы в комнатах можно крутить пальцем.',
  'Новый подарок — каждый день, он ждёт на подушке.',
  'Несделанные дела не сгорают — переезжают на завтра.',
  'Меню → «Все места» — быстрый переход в любую комнату.',
  'В магазине свайп по полке — следующий товар.',
  'Нажми на мини-себя внизу — поговорить.',
]

// диски ретро-игр для значка загрузки (сканы — LaunchBox Games DB): каждый раз — случайный
const LOAD_DISCS = ['crash', 'crash_art', 'vicecity', 're2', 'silenthill', 'sims2', 'tekken3', 'thps2']

export default function Room3D({ room, showKey }: { room: RoomDef; showKey: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // виды одной комнаты (зоны кухни) — одна живая сцена: при смене вида не пересобирается, камера перелетает к новому
  const retarget = useRef<((r: RoomDef) => void) | null>(null)
  const key = room.group ?? room
  useEffect(() => retarget.current?.(room), [room])
  // под каким именем комната объявлена показанной. Имя может смениться и без пересборки сцены (полезные и вредные
  // привычки — одна комната): объявляем заново, иначе экран считал её непоказанной, и все плашки пропадали
  const announced = useRef<string | null>(null)
  const keyNow = useRef(showKey)
  keyNow.current = showKey
  useEffect(() => {
    if (announced.current && announced.current !== showKey) setShown((announced.current = showKey))
  }, [showKey])

  useEffect(() => {
    let cur = room // текущий вид комнаты
    const gl = takeRenderer(ref.current!, room.lean) // общий движок: шейдеры не пересобираются при каждом входе
    const renderer = gl.renderer
    const canvas = renderer.domElement
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.VSMShadowMap // мягкие тени с плавными переходами
    renderer.shadowMap.autoUpdate = false // тени точечных ламп — 6 проходов сцены на лампу: пересчитываем через кадр (tick)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(room.bg ?? 0x05040a)
    const camera = new THREE.PerspectiveCamera(room.vfov ?? 62, room.w / room.h, 0.05, 40)
    const home = new THREE.Vector3(...room.cam)
    const look = new THREE.Vector3(...room.look)
    camera.position.copy(home)
    camera.lookAt(look)
    // камера кадра: из неё на экраны ложится исходный ролик
    const frameCam = camera.clone()
    frameCam.aspect = room.w / room.h
    frameCam.updateProjectionMatrix()
    frameCam.updateMatrixWorld()
    const frameMat = new THREE.Matrix4().multiplyMatrices(frameCam.projectionMatrix, frameCam.matrixWorldInverse)
    // живая камера может смотреть иначе, чем камера кадра (проекция кадра остаётся на месте)
    if (room.eye) {
      home.set(...room.eye) // живая камера может стоять в другом месте, чем камера кадра
      camera.position.copy(home)
    }
    if (room.gaze || room.eye) {
      look.set(...(room.gaze ?? room.look))
      camera.lookAt(look)
    }

    // ролик сцены по кадрам — для экранов
    const videos: { frames: HTMLImageElement[]; tex: THREE.CanvasTexture; ctx2d: CanvasRenderingContext2D; shown: number; rect?: [number, number, number, number] }[] = []
    const video = (dir: string, count: number, glow = 1) => {
      const c = document.createElement('canvas')
      c.width = 540
      c.height = 960
      const tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
      const frames = Array.from({ length: count }, (_, i) => {
        const img = new Image()
        img.src = `${dir}/${String(i).padStart(3, '0')}.webp`
        return img
      })
      videos.push({ frames, tex, ctx2d: c.getContext('2d')!, shown: -1 })
      return new THREE.ShaderMaterial({
        uniforms: { map: { value: tex }, frame: { value: frameMat }, glow: { value: glow } },
        vertexShader: 'uniform mat4 frame; varying vec4 vF; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vF = frame * w; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform sampler2D map; uniform float glow; varying vec4 vF; void main() { vec2 uv = vF.xy / vF.w * 0.5 + 0.5; gl_FragColor = vec4(texture2D(map, uv).rgb * glow, 1.0);\n#include <colorspace_fragment>\n}',
      })
    }

    const loader = new THREE.TextureLoader()
    const projector = (map: THREE.Texture, glow: number) =>
      new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, frame: { value: frameMat }, glow: { value: glow } },
        vertexShader: 'uniform mat4 frame; varying vec4 vF; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vF = frame * w; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D map; uniform float glow; varying vec4 vF; void main() { vec2 uv = vF.xy / vF.w * 0.5 + 0.5; uv = 1.0 - abs(1.0 - mod(uv, 2.0)); /* за краем кадра — зеркально, а не растянутой строкой */ gl_FragColor = vec4(texture2D(map, uv).rgb * glow, 1.0);
#include <colorspace_fragment>
}`,
      })
    const photo = (url: string, glow = 1, crisp = false) => {
      const t = loader.load(url)
      t.colorSpace = THREE.SRGBColorSpace
      if (crisp) {
        // растянутый кадр низкого разрешения — квадратными пикселями (ретро), а не мыльной интерполяцией
        t.magFilter = THREE.NearestFilter
        t.minFilter = THREE.NearestFilter
        t.generateMipmaps = false
      }
      return projector(t, glow)
    }

    const screen: RoomCtx['screen'] = (dir, count, rect, glow = 1) => {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 192
      const tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
      const frames = Array.from({ length: count }, (_, i) => {
        const img = new Image()
        img.src = `${dir}/${String(i).padStart(3, '0')}.webp`
        return img
      })
      videos.push({ frames, tex, ctx2d: c.getContext('2d')!, shown: -1, rect })
      return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(glow, glow, glow) })
    }

    // предметы, которые крутятся пальцем
    type Spin = { obj: THREE.Object3D; base: THREE.Euler; y0: number; idle: number; tilt: number; turn: number; sway: number; float: number; ph: number; a: number; v: number; b: number; r: number }
    const spins: Spin[] = []
    const spin: RoomCtx['spin'] = (obj, o = {}) =>
      spins.push({ obj, base: obj.rotation.clone(), y0: obj.position.y, idle: o.idle ?? 0.35, tilt: o.tilt ?? 0.08, turn: o.turn ?? 0, sway: o.sway ?? 0.5, float: o.float ?? 0, ph: Math.random() * 6.28, a: 0, v: 0, b: 0, r: -1 })
    const inside = (o: THREE.Object3D | null, root: THREE.Object3D) => {
      for (; o; o = o.parent) if (o === root) return true
      return false
    }
    // предметы, к которым можно подлететь, как в главной комнате
    const items: { obj: THREE.Object3D; title: string; actions: RoomAction[]; frame?: THREE.Box3; menu?: string }[] = []
    const item: RoomCtx['item'] = (obj, title, actions = [], frame, menu) => items.push({ obj, title, actions, frame, menu })
    let focus: (typeof items)[number] | null = null
    let hover: (typeof items)[number] | null = null
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    // предмет, который крутится, но не подписан как место подлёта (комикс на кровати), — тоже цель подлёта, без меню;
    // иначе нажатие проходит сквозь него в крупную мебель позади, и камера летит к её середине
    const loose = new Map<THREE.Object3D, (typeof items)[number]>()
    const pick = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = ray.intersectObjects([...items.map((i) => i.obj), ...spins.map((q) => q.obj)], true)[0]
      if (!hit) return null
      const it = items.find((i) => inside(hit.object, i.obj))
      const sp = spins.find((q) => inside(hit.object, q.obj))
      if (sp && (!it || (sp.obj !== it.obj && inside(sp.obj, it.obj)))) {
        if (!loose.has(sp.obj)) loose.set(sp.obj, { obj: sp.obj, title: '', actions: [] })
        return loose.get(sp.obj)!
      }
      return it ?? null
    }
    // точка подлёта считается один раз: предмет целиком в кадре, с запасом, со стороны камеры
    const focusPos = new THREE.Vector3()
    const focusLook = new THREE.Vector3()
    const focusBox = new THREE.Box3()
    const setFocus = (f: typeof focus) => {
      focus = f
      if (!f) roomBus.focusRect = null
      if (f) {
        const b = f.frame ? f.frame.clone() : new THREE.Box3().setFromObject(f.obj)
        focusBox.copy(b)
        b.getCenter(focusLook)
        const r = b.getSize(new THREE.Vector3()).length() / 2
        const fit = r / Math.tan(((cur.vfov ?? 62) * Math.PI) / 360)
        const dist = THREE.MathUtils.clamp(fit * 1.7, home.distanceTo(look) * 0.32, home.distanceTo(focusLook) * 0.8) // мелочь не впритык
        focusPos.copy(focusLook).addScaledVector(home.clone().sub(focusLook).normalize(), dist)
        const view = f.obj.userData.view as { pos: [number, number, number]; look: [number, number, number] } | undefined
        if (view) focusPos.set(...view.pos), focusLook.set(...view.look) // подлёт в ракурс, выставленный хозяйкой
      }
      window.dispatchEvent(new CustomEvent('room-focus', { detail: f ? { title: f.title, actions: f.actions, menu: f.menu } : null }))
    }

    let drag: { x: number; y: number; s: Spin; moved: boolean } | null = null
    let lastTap = { t: 0, obj: null as THREE.Object3D | null }
    let press: { x: number; y: number; t: number } | null = null
    const onUi = (e: PointerEvent) => !!(e.target as HTMLElement).closest('button, input, textarea, .ps-panel, .list-scene')
    const down = (e: PointerEvent) => {
      if (onUi(e) || !(e.target as HTMLElement).closest?.('.scene-in')) return // по всей сцене, не только по рамке кадра
      press = { x: e.clientX, y: e.clientY, t: performance.now() }
      // крутится только тот предмет, за который взялись (или выбранный, если палец мимо)
      const hit = pickAny(e)
      const s = spins.find((q) => inside(hit, q.obj)) ?? (focus ? spins.find((q) => inside(q.obj, focus!.obj) || inside(focus!.obj, q.obj)) : undefined) ?? (spins.length === 1 ? spins[0] : undefined)
      if (!s || live?.grab?.(s.obj) === false) return // комната может отдать жест себе (свайп вдоль полки)
      drag = { x: e.clientX, y: e.clientY, s, moved: false }
      s.v = 0
    }
    const move = (e: PointerEvent) => {
      if (!drag) {
        if (!onUi(e)) hover = pick(e)
        return
      }
      const dx = (e.clientX - drag.x) * 0.012
      const dy = (e.clientY - drag.y) * 0.008
      drag.x = e.clientX
      drag.y = e.clientY
      const s = drag.s
      s.a += dx
      s.v = dx * 60
      s.b = THREE.MathUtils.clamp(s.b + dy, -0.7, 0.7) // наклонить — посмотреть сверху и снизу
      if (Math.abs(e.clientX - (press?.x ?? e.clientX)) + Math.abs(e.clientY - (press?.y ?? e.clientY)) > 8) drag.moved = true
    }
    const pickAny = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      // только видимое: Raycaster сам скрытое не пропускает, и в большой комнате (торговый центр со скрытыми зонами)
      // перебор всех треугольников подвешивал нажатие на секунду
      const shown: THREE.Object3D[] = []
      scene.traverseVisible((o) => void ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite ? shown.push(o) : 0))
      return ray.intersectObjects(shown, false)[0]?.object ?? null
    }
    const up = (e: PointerEvent) => {
      const turned = drag?.moved
      drag = null
      if (!press) return
      const dx = e.clientX - press.x
      const dy = e.clientY - press.y
      const tap = Math.hypot(dx, dy) < 8 && performance.now() - press.t < 450
      press = null
      if (!tap) {
        if (!turned && Math.max(Math.abs(dx), Math.abs(dy)) > 40) live?.swipe?.(dx, dy) // свайп мимо предметов — комнате (полки магазина)
        return
      }
      const obj = pickAny(e)
      // выбран предмет — нажатия по другим предметам позади не срабатывают (случайно улетали к ним); мимо всего — назад
      if (focus && obj && !inside(obj, focus.obj)) {
        const other = pick(e)
        if (other && other !== focus) return
      }
      const now = performance.now()
      const twice = now - lastTap.t < 380 && !!obj && !!lastTap.obj && items.some((i) => inside(obj, i.obj) && inside(lastTap.obj, i.obj))
      lastTap = { t: now, obj }
      if (twice && live?.double?.(obj)) return // двойной тап — особое действие комнаты
      if (live?.tap?.(obj)) return // жест комнаты
      const hit = pick(e)
      setFocus(hit && hit !== focus ? hit : null) // по предмету — к нему; ещё раз или мимо — назад
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    const unfocus = () => {
      if (live?.back?.()) return // «Назад» сначала комнате (выход из прогулки по полкам)
      setFocus(null) // «Назад» в меню предмета
    }
    window.addEventListener('room-unfocus', unfocus)
    // панель экрана выросла и закрыла низ (много записок на доске дел) — общий вид отдаляется, кадр виден целиком
    let squeeze = 1
    const onSqueeze = (e: Event) => (squeeze = Math.max(1, (e as CustomEvent<number>).detail || 1))
    window.addEventListener('room-squeeze', onSqueeze)
    // ответ предмета (продавец) — облачком над ним: висит над головой и едет за ним, пока камера отлетает назад
    let bubble: { el: HTMLDivElement; obj: THREE.Object3D; t0: number } | null = null
    const onAction = (e: Event) => {
      const a = (e as CustomEvent<RoomAction>).detail
      if (!a.reply || !focus) return
      bubble?.el.remove()
      const el = document.createElement('div')
      el.className = 'ps-panel pointer-events-none absolute z-30 px-3 py-2 text-[15px] leading-snug'
      Object.assign(el.style, { maxWidth: '62%', width: 'max-content', transform: 'translate(-50%, -100%)', opacity: '0' })
      el.textContent = a.reply
      canvas.parentElement!.appendChild(el)
      bubble = { el, obj: focus.obj, t0: -1 }
      sfx.babble(6, false)
    }
    window.addEventListener('room-action', onAction)
    const bubbleBox = new THREE.Box3()
    const bubbleAt = new THREE.Vector3()

    let override: { pos: THREE.Vector3; look: THREE.Vector3; fov?: number; lean?: boolean } | null = null
    let arc: THREE.Vector3 | THREE.Vector3[] | null = null // точка дуги (или точки пути) для ближайшего перелёта
    let lookArc: THREE.Vector3 | THREE.Vector3[] | null = null // куда смотреть в середине ближайшего перелёта (или в каждой точке пути)
    const view: RoomCtx['view'] = (pos, lk, fov, via, keepLean, lookVia) => {
      arc = Array.isArray(via) ? via.map((v) => v.clone()) : (via?.clone() ?? null)
      lookArc = Array.isArray(lookVia) ? lookVia.map((v) => v.clone()) : (lookVia?.clone() ?? null)
      override = pos ? { pos: pos.clone(), look: (lk ?? look).clone(), fov, lean: keepLean } : null
    }
    const unspin: RoomCtx['unspin'] = (obj) => {
      const i = spins.findIndex((s) => s.obj === obj)
      if (i >= 0) spins.splice(i, 1)
    }
    const live = room.build(scene, { video, screen, spin, photo, item, view, unspin, loader, camera }) || undefined
    // пока комната грузит модели, холст прозрачен (под ним кадр-заставка сцены); готово — появляется целиком
    canvas.style.opacity = '0'
    // пока грузится — в правом нижнем углу крутится диск, как в играх
    const disc = document.createElement('div')
    disc.className = 'load-disc'
    disc.style.backgroundImage = `url(${import.meta.env.BASE_URL}textures/discs/${LOAD_DISCS[Math.floor(Math.random() * LOAD_DISCS.length)]}.png)`
    canvas.parentElement?.appendChild(disc)
    // и подсказка рядом с диском — пока ждём, что-нибудь полезное
    const tip = document.createElement('div')
    tip.className = 'load-tip'
    tip.textContent = t(LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)])
    canvas.parentElement?.appendChild(tip)
    let shown = false
    let preparing = false
    // подготовка к показу, пока крутится диск: шейдеры собираются в фоне все разом, картинки уходят в видеокарту
    // порциями; без этого первый вход в торговый центр замирал на 5–9 с (24.12.2026)
    const prepare = async () => {
      await live?.prepare?.()
      if (shown) return // из комнаты уже вышли: движок занят следующей
      thinShadows() // от числа теней зависят шейдеры — решаем до их сборки
      // цель — та же, что при отрисовке: для экрана собрался бы другой вариант каждого шейдера, и работа шла дважды
      renderer.setRenderTarget(composer.renderTarget1)
      const compiled = renderer.compileAsync(scene, camera)
      renderer.setRenderTarget(null)
      const maps = new Set<THREE.Texture>()
      scene.traverseVisible((o) => { // скрытое (дальние залы) — когда до него дойдут: всё сразу — под 2 ГБ памяти
        const m = (o as THREE.Mesh).material
        for (const x of Array.isArray(m) ? m : m ? [m] : [])
          for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture && (v as THREE.Texture).image && !(v as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) maps.add(v as THREE.Texture)
      })
      let from = performance.now()
      for (const m of maps) {
        renderer.initTexture(m)
        if (performance.now() - from < 12) continue
        await new Promise((r) => setTimeout(r))
        if (shown) return // из комнаты уже вышли
        from = performance.now()
      }
      await compiled
      if (shown) return
      // первое обращение к шейдеру ещё ждёт его доводки (~0,1 с на каждый) — тоже по одному и до показа
      for (const pr of [...(renderer.info.programs ?? [])] as unknown as { getUniforms: () => void; getAttributes: () => void }[]) {
        from = performance.now()
        pr.getUniforms()
        pr.getAttributes()
        if (performance.now() - from > 4) await new Promise((r) => setTimeout(r))
        if (shown) return
      }
      if (shown) return
      renderer.shadowMap.needsUpdate = true
      composer.render() // самый первый кадр долгий (до 2 с в торговом центре) — рисуем его под диском загрузки
      // и дожидаемся видеокарты: команды уходят ей мгновенно, а рисует она позже — комната замирала уже на экране (до 4 с)
      const g2 = renderer.getContext() as WebGL2RenderingContext
      const sync = g2.fenceSync(g2.SYNC_GPU_COMMANDS_COMPLETE, 0)
      for (let i = 0; sync && i < 300 && !shown; i++) {
        const st = g2.clientWaitSync(sync, g2.SYNC_FLUSH_COMMANDS_BIT, 0)
        if (st === g2.ALREADY_SIGNALED || st === g2.CONDITION_SATISFIED || st === g2.WAIT_FAILED) break
        await new Promise((r) => setTimeout(r, 25))
      }
      if (sync) g2.deleteSync(sync)
    }
    // ---------- подготовка вещей, которых ещё не видно (соседние залы, купленное): за кадр — одна картинка или пара сеток ----------
    const WARM = 5 // слой, который видит только камера подготовки
    const warmCam = new THREE.PerspectiveCamera()
    warmCam.layers.set(WARM)
    const warmQ: { m: THREE.Mesh; done?: () => void }[] = []
    const warmSeen = new Set<THREE.Texture>()
    const enqueue = (o: THREE.Object3D, done?: () => void) => {
      const list: THREE.Mesh[] = []
      o.traverse((x) => void ((x as THREE.Mesh).isMesh && list.push(x as THREE.Mesh)))
      if (!list.length) return done?.()
      list.forEach((m, i) => warmQ.push({ m, done: i === list.length - 1 ? done : undefined }))
    }
    const warmStep = () => {
      if (!warmQ.length) return
      for (const { m } of warmQ.slice(0, 2))
        for (const x of Array.isArray(m.material) ? m.material : [m.material])
          for (const v of Object.values(x)) {
            const tx = v as (THREE.Texture & { isRenderTargetTexture?: boolean }) | null
            if (!tx?.isTexture || !tx.image || tx.isRenderTargetTexture || warmSeen.has(tx)) continue
            warmSeen.add(tx)
            return renderer.initTexture(tx)
          }
      const batch = warmQ.splice(0, 2)
      // свет — ровно тот, что горит сейчас: при другом числе ламп собирались бы другие шейдеры
      const lights: THREE.Object3D[] = []
      scene.traverseVisible((o) => void ((o as THREE.Light).isLight && (o.layers.enable(WARM), lights.push(o))))
      const undo: (() => void)[] = []
      for (const { m } of batch) {
        const culled = m.frustumCulled
        m.frustumCulled = false
        m.layers.enable(WARM)
        undo.push(() => ((m.frustumCulled = culled), m.layers.disable(WARM)))
        let top: THREE.Object3D = m
        for (let o: THREE.Object3D | null = m; o; o = o.parent) {
          top = o
          const p = o
          if (!p.visible) (p.visible = true), undo.push(() => (p.visible = false))
        }
        if (top !== scene) scene.add(top), undo.push(() => scene.remove(top)) // купленное: в комнате его ещё нет
      }
      const { needsUpdate, autoUpdate } = renderer.shadowMap
      renderer.shadowMap.needsUpdate = renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(composer.renderTarget1)
      renderer.render(scene, warmCam)
      renderer.setRenderTarget(null)
      Object.assign(renderer.shadowMap, { needsUpdate, autoUpdate })
      undo.reverse().forEach((f) => f())
      lights.forEach((l) => l.layers.disable(WARM))
      batch.forEach((b) => b.done?.())
    }
    const warmRun = async (o: THREE.Object3D) => {
      renderer.setRenderTarget(composer.renderTarget1) // та же цель, что при отрисовке, — тот же вариант шейдера
      const compiled = renderer.compileAsync(o, camera, scene)
      renderer.setRenderTarget(null)
      await compiled
      await new Promise<void>((r) => enqueue(o, r))
    }
    const show = () => {
      if (shown || preparing) return
      preparing = true
      void Promise.race([prepare().catch(() => {}), new Promise((r) => setTimeout(r, 20000))]).then(reveal)
    }
    const reveal = () => {
      if (shown) return
      shown = true
      disc.remove()
      tip.remove()
      canvas.style.transition = 'opacity 0.35s'
      canvas.style.opacity = '1'
      warmBus.run = warmRun
      live?.later?.().forEach((o) => enqueue(o))
      setShown((announced.current = keyNow.current)) // экран поверх комнаты (подписи, кнопки) — только теперь
    }
    // комната видна, когда догрузилась целиком: своё ready комнаты или — по умолчанию — пока не загрузятся все её
    // модели и текстуры (иначе детали появлялись по одной), а пока — крутится диск; 12 с — только на случай
    // зависшей загрузки
    const showLater = window.setTimeout(show, 12000)
    void Promise.all([live?.ready, loadsIdle()]).then(() => requestAnimationFrame(show))
    // тени — только у двух самых ярких ламп: тень точечной лампы — 6 проходов сцены с размытием, а в сборных комнатах
    // (кухня, привычки) ламп с тенями набирается до восьми — от них и лаги; остальные светят без теней
    const thinShadows = () => {
      const lit: THREE.Light[] = []
      scene.traverse((o) => (o as THREE.Light).isLight && o.castShadow && lit.push(o as THREE.Light))
      lit.sort((a, b) => b.intensity - a.intensity).slice(2).forEach((l) => (l.castShadow = false))
    }
    thinShadows()
    const thinLater = window.setTimeout(thinShadows, 4000) // лампы из моделей, догрузившихся позже
    if (import.meta.env.DEV) (window as unknown as { __room: unknown }).__room = { scene, camera, THREE } // проверка сцен в разработке

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const ao = new GTAOPass(scene, camera, 256, 256)
    ao.updateGtaoMaterial({ radius: room.ao ?? 0.35, distanceExponent: 1, thickness: 0.25, scale: 1.3 }) // thickness: что дальше 25 см впереди, не затеняет — у близкого предмета на стене не было тёмной каймы
    // размытие теней не переходит через край предмета (иначе у близкого предмета на фоне дальнего — светлый ореол, силуэт «просвечивает»)
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 0.3, normalPhi: 8, radius: 4, rings: 2, samples: 8 })
    // спрайты (пар, дымка) в проходе тёмных углов рисовались бы сплошными квадратами — прячем их там, как точки и линии
    const aoHide = ao.overrideVisibility.bind(ao)
    ao.overrideVisibility = () => {
      aoHide()
      scene.traverse((o) => {
        if ((o as THREE.Sprite).isSprite || o.userData.noAO) o.visible = false
      })
    }
    composer.addPass(ao)
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), room.bloom ?? 0.45, 0.5, 0.72))
    const [tr, tg, tb] = room.tint ?? [0.95, 0.78, 1.12]
    const grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
        float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(c, c * vec3(${tr.toFixed(3)}, ${tg.toFixed(3)}, ${tb.toFixed(3)}), 0.6); // тон ночи ролика
          c = mix(vec3(l), c, 1.08);
          float d = distance(vUv, vec2(0.5, 0.48));
          c *= mix(1.0, ${(room.vignette ?? 0.45).toFixed(3)}, smoothstep(0.3, 0.8, d)); // виньетка
          c *= mix(0.8, 1.0, smoothstep(0.0, 0.3, vUv.y));                               // низ кадра темнее
          c += (rnd(vUv * 900.0 + uTime) - 0.5) * 0.018;                                 // зерно видео
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
    composer.addPass(grade)
    composer.addPass(new OutputPass())

    // холст — по рамке кадра (её размер задаёт Stage)
    // как в главной: кадр вписан в экран (Stage, contain), а холст — на весь экран, и комната продолжается
    // за краями кадра сама: обзор расширяется ровно настолько, насколько экран больше рамки кадра
    let baseTan = Math.tan(((room.vfov ?? 62) * Math.PI) / 360)
    let zoom = room.zoom ?? 1 // свой угол обзора вида комнаты (view с fov) относительно кадра
    let frameH = 1
    const applyFov = () => {
      camera.fov = (2 * Math.atan((baseTan * zoom * Math.max(1, window.innerHeight)) / frameH) * 180) / Math.PI
      camera.updateProjectionMatrix()
    }
    let frameLeft = 0
    let frameTop = 0
    const resize = () => {
      // размеры рамки — по раскладке, без учёта анимации входа сцены (она масштабирует рамку)
      // рамка кадра — от холста до сцены (холст может лежать в общем слое вида комнаты внутри рамки)
      let el: HTMLElement | null = canvas.parentElement!
      const box = { left: 0, top: 0, height: el.offsetHeight }
      while (el && !el.classList.contains('scene-in')) {
        box.left += el.offsetLeft
        box.top += el.offsetTop
        el = el.offsetParent as HTMLElement | null
      }
      frameLeft = box.left
      frameTop = box.top
      const W = Math.max(1, window.innerWidth)
      const H = Math.max(1, window.innerHeight)
      Object.assign(canvas.style, { left: `${-box.left}px`, top: `${-box.top}px`, width: `${W}px`, height: `${H}px` })
      const k = DPR * SCALE[QUALITY.level]
      renderer.setSize(Math.round(W * k), Math.round(H * k), false)
      composer.setSize(Math.round(W * k), Math.round(H * k))
      ao.enabled = QUALITY.level < 2 && room.ao !== 0
      camera.aspect = W / H
      frameH = Math.max(1, box.height)
      applyFov()
    }
    window.addEventListener('resize', resize)
    const ro = new ResizeObserver(resize)
    ro.observe(canvas.parentElement!)
    resize()

    // вход в комнату — тот же подлёт камеры, что у главной: издалека плавно к точке кадра; потом лёгкое «дыхание»
    const away = home.clone().sub(look).multiplyScalar(0.22)
    const goPos = home.clone()
    const goLook = look.clone()
    const camPos = home.clone().add(away)
    const camLook = look.clone()
    let near = 0
    const HL = new THREE.Color(0x101018)
    const GLINT_C = new THREE.Color(0x2a3048)
    const GLINT = new THREE.Color()
    let glint = 0
    const nearFill = new THREE.PointLight(0xffe8d0, 0, 3, 1.5)
    scene.add(nearFill)
    let raf = 0
    let t0 = -1
    let retargeted = false // сменился вид той же комнаты — перелёт начнётся с ближайшего кадра
    let FLIGHT = room.flight ?? 1.3 // с; у комнаты может быть свой (у полок магазина — быстрее)
    const lean = { tx: 0, ty: 0, x: 0, y: 0, w: 0 }
    const leanDir = new THREE.Vector3()
    const leanRight = new THREE.Vector3()
    const onLeanMove = (e: PointerEvent) => {
      lean.tx = (e.clientX / window.innerWidth) * 2 - 1
      lean.ty = (e.clientY / window.innerHeight) * 2 - 1
    }
    const onLeanTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      lean.tx = Math.max(-1, Math.min(1, e.gamma / 25))
      lean.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25))
    }
    // по умолчанию — лёгкое покачивание во всех комнатах (объём, как в главной); 0 — у комнаты свой параллакс или не нужен
    let parallax = room.parallax ?? 0.12
    {
      window.addEventListener('pointermove', onLeanMove)
      window.addEventListener('deviceorientation', onLeanTilt)
    }
    const flight: { goal: unknown; t: number; pos: THREE.Vector3; look: THREE.Vector3; via: THREE.Vector3 | null; path: THREE.Curve<THREE.Vector3> | null; end: THREE.Vector3; dur: number; lookVia: THREE.Vector3 | null; lookPath: THREE.Curve<THREE.Vector3> | null } = { goal: null, t: 0, pos: camPos.clone(), look: camLook.clone(), via: null, path: null, end: new THREE.Vector3(), dur: 1, lookVia: null, lookPath: null }
    let prev = 0
    let frames = 0
    // выбранный предмет на экране — прямоугольник по углам его рамки, для меню рядом с ним
    const corner = new THREE.Vector3()
    const projectFocus = () => {
      const c = canvas.getBoundingClientRect()
      let l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? focusBox.max.x : focusBox.min.x, i & 2 ? focusBox.max.y : focusBox.min.y, i & 4 ? focusBox.max.z : focusBox.min.z).project(camera)
        const x = c.left + ((corner.x + 1) / 2) * c.width
        const y = c.top + ((1 - corner.y) / 2) * c.height
        l = Math.min(l, x), r = Math.max(r, x), tp = Math.min(tp, y), b = Math.max(b, y)
      }
      roomBus.focusRect = { l, t: tp, r, b }
    }
    const watch = qualityWatch()
    let lift = 0 // на сколько px поднят кадр над нижним листом (sheetLift)
    let leanAt = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const t = now / 1000
      if (t0 < 0) t0 = t
      const dt = Math.min(0.1, t - (prev || t))
      prev = t
      if (watch(t, dt, shown)) resize() // кадры не успевают — качество на ступень ниже (rooms/quality)
      if (focus) projectFocus()
      glint = Math.pow(Math.max(0, Math.sin(t * 1.2)), 16) // короткая вспышка раз в ~5 с
      const k = 1 - Math.pow(1 - Math.min(1, (t - t0) / 1.6), 3)
      // куда смотреть: общий вид (с подлётом при входе и «дыханием») или подлёт к выбранному предмету
      if (override) {
        goPos.copy(override.pos)
        goLook.copy(override.look)
        if (override.lean) (goPos.x += Math.sin(t * 0.25) * 0.012), (goPos.y += Math.sin(t * 0.33 + 1) * 0.008) // «дыхание», как в общем виде
      } else if (focus) {
        goPos.copy(focusPos)
        goLook.copy(focusLook)
      } else {
        goPos.copy(home).addScaledVector(away, 1 - k)
        if (!cur.still) (goPos.x += Math.sin(t * 0.25) * 0.012), (goPos.y += Math.sin(t * 0.33 + 1) * 0.008) // «дыхание»; still — камера стоит
        goLook.copy(look)
      }
      if (retargeted) {
        retargeted = false
        t0 = Math.min(t0, t - 10) // без «входного» подлёта
        Object.assign(flight, { goal: null, t, pos: camPos.clone(), look: camLook.clone(), via: null })
      }
      // перелёт к новой цели — всегда за одно и то же время, с плавным разгоном и торможением
      const goal = override ? override : focus
      if (goal !== flight.goal) {
        // путь через несколько точек — одна плавная кривая с одним разгоном и торможением; длинный летит дольше
        // точки камеры вместе с точками взгляда — опоры одной гладкой кривой (Безье, как ход киношной камеры): она
        // их не обязана проходить, зато нигде не ломается; одни точки камеры — кривая через каждую
        const bez = Array.isArray(arc) && Array.isArray(lookArc)
        const path = Array.isArray(arc) ? (bez ? new Bezier3([camPos.clone(), ...arc, goPos.clone()]) : new THREE.CatmullRomCurve3([camPos.clone(), ...arc, goPos.clone()], false, 'centripetal')) : null
        Object.assign(flight, { goal, t: t, pos: camPos.clone(), look: camLook.clone(), via: Array.isArray(arc) ? null : arc, path, end: goPos.clone(), dur: path ? Math.max(FLIGHT, path.getLength() / (bez ? 4 : 8)) : FLIGHT, lookVia: Array.isArray(lookArc) ? null : lookArc, lookPath: Array.isArray(lookArc) ? new Bezier3([camLook.clone(), ...lookArc, goLook.clone()]) : null })
        lookArc = null
        arc = null
      }
      if (t - t0 < 1.6 && !goal && !flight.goal) {
        camPos.copy(goPos)
        camLook.copy(goLook)
      } else {
        const p = Math.min(1, (t - flight.t) / flight.dur)
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
        // по кривой — с ровной скоростью по длине пути (точки стоят неравномерно), взгляд — в том же месте пути
        const u = flight.path ? flight.path.getUtoTmapping(e, 0) : e
        if (flight.path) flight.path.getPoint(u, camPos).add(goPos).sub(flight.end) // «дыхание» цели — поверх
        else camPos.lerpVectors(flight.pos, goPos, e)
        if (flight.via) camPos.addScaledVector(flight.via.clone().sub(flight.pos.clone().add(goPos).multiplyScalar(0.5)), 4 * e * (1 - e)) // по дуге через via
        if (flight.lookPath) flight.lookPath.getPoint(u, camLook) // взгляд в каждой точке пути — свой (змейка)
        else if (flight.lookVia) {
          // взгляд — по дуге: от начального через «середину» к цели (кривая Безье второго порядка)
          const a = 1 - e
          camLook.copy(flight.look).multiplyScalar(a * a).addScaledVector(flight.lookVia, 2 * a * e).addScaledVector(goLook, e * e)
        } else camLook.lerpVectors(flight.look, goLook, e)
      }
      camera.position.copy(camPos)
      camera.lookAt(camLook)
      // параллакс общего вида (как в главной комнате): палец, мышь или наклон телефона чуть сдвигает камеру,
      // взгляд — в ту же точку: ближнее едет сильнее дальнего, и сцена читается объёмной; при подлёте гаснет
      if (parallax) {
        lean.x += (lean.tx - lean.x) * (1 - Math.exp(-dt * 3))
        lean.y += (lean.ty - lean.y) * (1 - Math.exp(-dt * 3))
        lean.w += (((override && !override.lean) || focus ? 0 : 1) - lean.w) * (1 - Math.exp(-dt * 3))
        camera.getWorldDirection(leanDir)
        leanRight.crossVectors(leanDir, camera.up).normalize()
        camera.position.addScaledVector(leanRight, lean.x * parallax * lean.w).addScaledVector(camera.up, -lean.y * parallax * 0.6 * lean.w)
        camera.lookAt(camLook)
      }
      if (bubble) {
        if (bubble.t0 < 0) bubble.t0 = t
        const age = t - bubble.t0
        if (age > 4) {
          bubble.el.remove()
          bubble = null
        } else {
          bubbleBox.setFromObject(bubble.obj)
          bubbleAt.set((bubbleBox.min.x + bubbleBox.max.x) / 2, bubbleBox.max.y + 0.05, (bubbleBox.min.z + bubbleBox.max.z) / 2).project(camera)
          const W = window.innerWidth
          const Hh = window.innerHeight
          const x = THREE.MathUtils.clamp(((bubbleAt.x + 1) / 2) * W, 120, W - 120) - frameLeft
          const y = Math.max(70, ((1 - bubbleAt.y) / 2) * Hh) - frameTop
          Object.assign(bubble.el.style, { left: `${x}px`, top: `${y}px`, opacity: String(Math.min(1, age * 6, (4 - age) * 3)) })
        }
      }
      const zGoal = override?.fov ? Math.tan((override.fov * Math.PI) / 360) / baseTan : (cur.zoom ?? 1) * squeeze // zoom — общий вид, выставленный хозяйкой в превью; squeeze — отдаление под выросшую панель
      if (Math.abs(zGoal - zoom) > 1e-4) {
        zoom += (zGoal - zoom) * (1 - Math.exp(-dt * 3))
        applyFov()
      }
      // вблизи свет мягко ярче, как в главной (0,8 от полного усиления)
      near += ((focus || (override && !override.fov) ? 0.45 : 0) - near) * (1 - Math.exp(-dt * 3)) // вблизи чуть светлее, без засвета
      nearFill.position.copy(camPos).lerp(camLook, 0.35)
      nearFill.intensity = near * 1.2 * (cur.nearFill ?? 1) * THREE.MathUtils.clamp(camPos.distanceTo(camLook) / 0.8, 0.25, 1) // впритык — слабее, без пересвета
      // подсветка предмета под пальцем и выбранного: своё свечение материала + добавка
      for (const it of items)
        it.obj.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
          if (!m || !('emissive' in m) || Array.isArray(m)) return
          const base = (m.userData.glow ??= m.emissive.getHex()) as number
          m.emissive.setHex(base)
          if (it === hover && it !== focus) m.emissive.add(HL) // выбранный предмет не подсвечиваем — он и так крупно
          else if (!focus && glint > 0.01) m.emissive.add(GLINT.copy(GLINT_C).multiplyScalar(glint)) // изредка мерцают все, на что можно нажать
        })
      for (const s of import.meta.env.DEV && (window as unknown as { __noSpin?: boolean }).__noSpin ? [] : spins) { // в расстановке предметы стоят
        if (!drag) {
          s.a += (s.v + s.turn) * dt
          s.v *= Math.pow(0.05, dt) // инерция затухает
          // отпустили и докрутилось — предмет сам доворачивается лицом к нам (иначе так и стоял боком или задом)
          if (!s.turn && Math.abs(s.v) < 0.4) s.a += (Math.round(s.a / (Math.PI * 2)) * Math.PI * 2 - s.a) * (1 - Math.pow(0.15, dt))
        }
        if (drag?.s !== s) s.b *= Math.pow(0.2, dt) // наклон сам возвращается
        const rx = s.b + Math.sin(t * 0.9 + s.ph) * s.tilt
        const rz = Math.sin(t * 0.7 + s.ph) * s.tilt * 0.5
        s.obj.rotation.set(s.base.x + rx, s.base.y + s.a + (s.turn ? 0 : Math.sin(t * s.idle + s.ph) * s.sway), s.base.z + rz)
        // наклонённый плоский предмет (коробка на столе) краем уходил под стол — приподнимается на столько, насколько опускается край
        if (s.r < 0 || (s.r === 0 && frames % 30 === 0)) {
          const sz = new THREE.Box3().setFromObject(s.obj).getSize(new THREE.Vector3())
          s.r = Number.isFinite(sz.x) ? Math.max(sz.x, sz.z) / 2 : 0
        }
        const lift = s.r * (Math.abs(Math.sin(rx)) + Math.abs(Math.sin(rz)))
        if (s.float || lift > 1e-4) s.obj.position.y = s.y0 + (s.float ? s.float * (0.6 + Math.sin(t * 1.8 + s.ph)) : 0) + lift // парит, как активный предмет в старых играх
      }
      for (const v of videos) {
        const i = Math.floor(t * 15) % (v.frames.length * 2 - 2)
        const idx = i < v.frames.length ? i : v.frames.length * 2 - 2 - i // туда-обратно, без скачка
        const img = v.frames[idx]
        if (idx !== v.shown && img.complete && img.naturalWidth) {
          if (v.rect) v.ctx2d.drawImage(img, v.rect[0], v.rect[1], v.rect[2], v.rect[3], 0, 0, 256, 192)
          else v.ctx2d.drawImage(img, 0, 0, 540, 960)
          v.tex.needsUpdate = true
          v.shown = idx
        }
      }
      live?.tick?.(t)
      if (room.lean && shown && now - leanAt > 1000) (leanAt = now), releaseUploaded(renderer)
      // кадр над нижним листом: картинка поднимается на половину закрытой им высоты (плавно, вслед за листом)
      if (room.sheetLift) {
        const sheet = document.querySelector('.sheet-in') as HTMLElement | null
        const covered = sheet ? Math.max(0, window.innerHeight - sheet.getBoundingClientRect().top) : 0
        lift += (covered / 2 - lift) * Math.min(1, dt * 6)
        const W = Math.max(1, window.innerWidth)
        const H = Math.max(1, window.innerHeight)
        if (lift > 0.5) camera.setViewOffset(W, H, 0, lift, W, H)
        else if (camera.view?.enabled) camera.clearViewOffset()
      }
      if (!shown) return // комнаты ещё не видно: недогруженную не рисуем — под неё собирались лишние шейдеры
      grade.uniforms.uTime.value = t % 10
      if (++frames % (QUALITY.level >= 3 ? 8 : 3) === 1) renderer.shadowMap.needsUpdate = true // парящие предметы двигаются медленно — тени успевают
      warmStep()
      composer.render()
    }
    // другой вид той же комнаты: новые точка и угол обзора — камера перелетает туда по комнате, сцена та же
    retarget.current = (r) => {
      if (r === cur) return
      cur = r
      home.set(...(r.eye ?? r.cam))
      look.set(...(r.gaze ?? r.look))
      // угол обзора — не скачком: тот же, что сейчас, и плавно к новому (zoom сам тянется к цели вида)
      const was = (baseTan * zoom) / frameH
      baseTan = Math.tan(((r.vfov ?? 62) * Math.PI) / 360)
      parallax = r.parallax ?? 0.12
      FLIGHT = r.flight ?? 1.3
      override = null
      setFocus(null)
      live?.setMode?.(r.mode ?? '')
      retargeted = true // перелёт — с первого кадра нового вида (перестройка экрана не «съедает» его время)
      resize()
      zoom = (was * frameH) / baseTan
      applyFov()
    }
    raf = requestAnimationFrame(tick)
    return () => {
      if (roomBus.shown === announced.current) setShown(null)
      announced.current = null
      window.removeEventListener('room-squeeze', onSqueeze)
      cancelAnimationFrame(raf)
      clearTimeout(thinLater)
      clearTimeout(showLater)
      window.removeEventListener('pointermove', onLeanMove)
      window.removeEventListener('deviceorientation', onLeanTilt)
      shown = true
      ro.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('room-unfocus', unfocus)
      window.removeEventListener('room-action', onAction)
      bubble?.el.remove()
      disc.remove()
      tip.remove()
      retarget.current = null
      if (warmBus.run === warmRun) warmBus.run = null
      warmQ.splice(0).forEach((q) => q.done?.())
      live?.dispose?.()
      window.dispatchEvent(new CustomEvent('room-focus', { detail: null }))
      gl.release(scene, composer)
      if (room.lean) dropModels()
    }
    }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className="pointer-events-none absolute" style={{ filter: 'blur(0.5px)' }} />
}
