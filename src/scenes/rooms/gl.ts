import * as THREE from 'three'
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'

// Один графический движок (WebGLRenderer) на все 3D-комнаты и главную комнату. Раньше каждая комната создавала свой —
// и при каждом входе заново собирались все шейдеры (первый кадр рисовался 3–5 с). Теперь собранные шейдеры остаются
// у общего движка: повторный вход в комнату — без пересборки. Холст движка встаёт на место холста комнаты.
// Если общий движок занят комнатой, которая ещё на экране (две комнаты одновременно), — новая получает свой, как раньше.
// Если прежняя комната уже ушла с экрана, но ещё не выключена (живой слой кухни снимается на следующем такте), —
// движок переходит к новой сразу, а уход прежней его уже не трогает.

let shared: THREE.WebGLRenderer | null = null
let owner: { holder: HTMLCanvasElement } | null = null

export function takeRenderer(holder: HTMLCanvasElement) {
  const own = !!owner && owner.holder.isConnected
  const renderer = own ? new THREE.WebGLRenderer({ antialias: true }) : (shared ??= new THREE.WebGLRenderer({ antialias: true }))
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
    if (own) renderer.dispose()
    else if (owner === me) {
      renderer.renderLists.dispose()
      owner = null
    }
  }
  return { renderer, release }
}
