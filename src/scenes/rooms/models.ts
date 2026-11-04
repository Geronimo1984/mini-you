import * as THREE from 'three'
import { tracked } from './kit'

// Готовые модели со своими материалами (стекло, глянец, прозрачность) — в отличие от glb из kit, который всё
// переводит в матовый Lambert. Файл грузится один раз, дальше — копии.
// баночки с таблетками (Simple Pain Pills — Blender3D; Pill Bottle — stfuaahil; Prescription Pill Bottle — 3Dexter3D;
// все CC BY) — в аптечке и на барабане выбора лекарств. Simple Pill Bottle не взяли: сетка со скелетом в комнате
// сжималась в точку
export const PILL_BOTTLES = ['kitchen/pill_rx.glb', 'kitchen/pill_bottle.glb', 'kitchen/pill_pain.glb']

const cache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()

/**
 * Модель из public/models, вписанная в размер: по высоте h (или, если задано fit, — по самой длинной стороне),
 * низ — в нуле, центр по x/z — в нуле. Модель внутри обёртки: обёртку можно двигать и крутить как угодно.
 */
export async function realModel(path: string, h: number, fit: 'h' | 'max' = 'h') {
  return (await realModelAnim(path, h, fit)).holder
}

/** То же, плюс анимации модели (дверца, крышка): их проигрывает AnimationMixer по самой модели — holder.children[0]. */
export async function realModelAnim(path: string, h: number, fit: 'h' | 'max' = 'h') {
  if (!cache.has(path))
    cache.set(
      path,
      tracked(
        Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]).then(([{ GLTFLoader }, { MeshoptDecoder }]) =>
          new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/${path}`), // сжатые сетки (герой) — meshopt
        ),
      ),
    )
  const src = await cache.get(path)!
  // у части моделей сетка со скелетом — обычная копия теряет кости, и модель пропадает
  const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js')
  const g = clone(src.scene) as THREE.Group
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
    // в комнатах нет карты окружения — металл без неё выходит чёрным: металличность приглушаем
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      const st = x as THREE.MeshStandardMaterial
      if (st.metalness > 0.3) st.metalness = 0.3
    }
    m.castShadow = true
    m.receiveShadow = true
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false // рамка видимости сетки со скелетом считается без костей — модель отсекалась
  })
  const b = new THREE.Box3().setFromObject(g)
  const size = b.getSize(new THREE.Vector3())
  const k = h / (fit === 'h' ? size.y : Math.max(size.x, size.y, size.z))
  g.scale.multiplyScalar(k)
  const c = b.getCenter(new THREE.Vector3()).multiplyScalar(k)
  g.position.set(-c.x, -b.min.y * k, -c.z)
  const holder = new THREE.Group()
  holder.add(g)
  return { holder, clips: src.animations }
}
