import * as THREE from 'three'
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'

// Один графический движок (WebGLRenderer) на все 3D-комнаты и главную комнату. Раньше каждая комната создавала свой —
// и при каждом входе заново собирались все шейдеры (первый кадр рисовался 3–5 с). Теперь собранные шейдеры остаются
// у общего движка: повторный вход в комнату — без пересборки. Холст движка встаёт на место холста комнаты.
// Если общий движок занят комнатой, которая ещё на экране (две комнаты одновременно), — новая получает свой, как раньше.
// Если прежняя комната уже ушла с экрана, но ещё не выключена (живой слой кухни снимается на следующем такте), —
// движок переходит к новой сразу, а уход прежней его уже не трогает.

/** Сам холст — простой: комнаты рисуются в буферы эффектов (composer), на холст ложится готовая картинка. Сглаживание
 *  и глубина холста на вид не влияли, а память занимали (25.12.2026). */
const PLAIN = { antialias: false, depth: false, stencil: false }

/** Всё, что движок завёл на видеокарте: удаляем сами при выходе. Закрытый движок система держит, пока до него не дойдёт
 *  сборка мусора, — а это сотни МБ. */
function tracker(gl: WebGL2RenderingContext) {
  const undo: (() => void)[] = []
  const watch = <T extends object>(make: () => T, kill: (x: T) => void, name: string, off: string) => {
    const live = new Set<T>()
    const g = gl as unknown as Record<string, unknown>
    g[name] = () => {
      const x = make()
      if (x) live.add(x)
      return x
    }
    g[off] = (x: T) => (live.delete(x), kill(x))
    undo.push(() => (live.forEach(kill), live.clear()))
  }
  watch(gl.createTexture.bind(gl), gl.deleteTexture.bind(gl), 'createTexture', 'deleteTexture')
  watch(gl.createBuffer.bind(gl), gl.deleteBuffer.bind(gl), 'createBuffer', 'deleteBuffer')
  watch(gl.createRenderbuffer.bind(gl), gl.deleteRenderbuffer.bind(gl), 'createRenderbuffer', 'deleteRenderbuffer')
  watch(gl.createFramebuffer.bind(gl), gl.deleteFramebuffer.bind(gl), 'createFramebuffer', 'deleteFramebuffer')
  watch(gl.createVertexArray.bind(gl), gl.deleteVertexArray.bind(gl), 'createVertexArray', 'deleteVertexArray')
  watch(gl.createProgram.bind(gl), gl.deleteProgram.bind(gl), 'createProgram', 'deleteProgram')
  return () => undo.forEach((f) => f())
}

/** Ушедшую комнату — на части: где-то остаётся ссылка на её сцену, и вместе с ней жили все сетки, материалы и картинки
 *  (сотня МБ). После разборки держать нечего. */
function strip(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const all: THREE.Object3D[] = []
  scene.traverse((o) => void all.push(o))
  const geo = new THREE.BufferGeometry()
  const mat = new THREE.MeshBasicMaterial()
  for (const o of all) {
    const m = o as THREE.Mesh
    if (m.geometry) m.geometry = geo
    if (m.material) m.material = mat
    o.userData = {}
    o.children = []
    o.parent = null
  }
  renderer.renderLists.dispose()
}

let shared: THREE.WebGLRenderer | null = null
let owner: { holder: HTMLCanvasElement } | null = null

/** alone — тяжёлая комната (торговый центр): свой движок, при выходе закрывается целиком. На общем после неё до конца
 *  игры оставались её шейдеры и текстуры некупленных вещей — главная комната занимала вдвое больше (25.12.2026). */
export function takeRenderer(holder: HTMLCanvasElement, alone = false) {
  const own = alone || (!!owner && owner.holder.isConnected)
  const renderer = own ? new THREE.WebGLRenderer(PLAIN) : (shared ??= new THREE.WebGLRenderer(PLAIN))
  // видеокарта сбросила движок (сон компьютера): картинок в обычной памяти уже может не быть — игра открывается заново
  const wipe = alone ? tracker(renderer.getContext() as WebGL2RenderingContext) : null
  if (alone) renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())
  const me = { holder }
  if (!own) owner = me
  // настройки прошлой комнаты — к исходным: каждая выставляет свои
  renderer.setRenderTarget(null)
  renderer.setClearColor(0x000000, 1)
  renderer.autoClear = true
  renderer.toneMapping = THREE.NoToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = false
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = true
  renderer.shadowMap.needsUpdate = false
  renderer.setPixelRatio(1)
  renderer.debug.checkShaderErrors = import.meta.env.DEV // проверка ошибок ждёт каждый шейдер по одному — в игре не нужна
  const canvas = renderer.domElement
  canvas.className = holder.className
  canvas.style.cssText = holder.style.cssText
  holder.style.display = 'none'
  holder.after(canvas)

  /** Комната ушла: холст убирается, сетки, текстуры и буферы эффектов освобождаются; материалы не трогаем — с ними
   * у движка остаются собранные шейдеры для следующих комнат. */
  const release = (scene: THREE.Scene, composer?: EffectComposer) => {
    const mine = own || owner === me // движок ещё у этой комнаты (не перешёл к следующей)
    if (mine) canvas.remove()
    holder.style.display = ''
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      ;(o as THREE.PointLight).shadow?.map?.dispose()
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : [])
        for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture) (v as THREE.Texture).dispose()
    })
    if ((scene.background as THREE.Texture | null)?.isTexture) (scene.background as THREE.Texture).dispose()
    if (composer) {
      composer.renderTarget1.dispose()
      composer.renderTarget2.dispose()
      for (const p of composer.passes) p.dispose()
    }
    if (own) {
      wipe?.()
      if (alone) strip(scene, renderer)
      renderer.dispose()
      renderer.forceContextLoss() // память видеокарты — сразу, не дожидаясь сборки мусора
      canvas.width = canvas.height = 1
    } else if (owner === me) {
      renderer.renderLists.dispose()
      owner = null
    }
  }
  return { renderer, release }
}
