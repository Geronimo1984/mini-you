// Обычные герои в стиле PS2 — готовыми файлами (игра это не загружает). Запуск — в странице dev-сервера:
//   const { build } = await import('/scripts/heroes_ps2.js'); await build('Female_Adult_08')  → { glb: ArrayBuffer, thumb: dataURL }
// Дальше glb ужимает scripts/heroes_ps2_pack.py и кладёт в models/rocketbox/<id>/. Исходник — подробная модель (FBX) того же героя.
import * as THREE from '/node_modules/.vite/deps/three.js'
import { GLTFExporter } from '/node_modules/three/examples/jsm/exporters/GLTFExporter.js'
import { make, rig } from '/src/face/ps2.js'
import { headOf } from '/src/face/fit.js'
import { shot } from '/src/face/core.js'
import { wearLow } from '/src/face/saved.ts'
import { loadRaw } from '/src/scenes/rooms/heroes.ts'

// картинку головы сглаживаем меньше, чем у героев по фото: она уже чистая
const LOOK = { kuw: 1, pal: 200, con: 1.1, big: 1.5 }
const OWN = { Sports_Female_02: { body: 3200 }, Female_Adult_15: { locks: 2000 } } // майка без дыр, пряди у пробора

export async function build(id) {
  const m = await loadRaw(id)
  m.updateMatrixWorld(true)
  const mesh = headOf(m)
  const mi = new Uint8Array(mesh.geometry.attributes.position.count)
  for (const g of mesh.geometry.groups) mi.fill(g.materialIndex, g.start, g.start + g.count)
  const hd = new THREE.Vector3().setFromMatrixPosition(m.getObjectByName('Bip01_Head').matrixWorld)
  const eye = { x: 0, y: hd.y + 9, z: hd.z + 9 }
  const f = { m, mesh, mi, A: { 33: eye, 263: eye }, wig: null }
  const G = await make(f, { ...LOOK, ...OWN[id] })
  const low = rig(f, G)
  wearLow(mesh, low)

  const sc = new THREE.Scene()
  sc.background = new THREE.Color(0x1a2a5a)
  sc.add(new THREE.HemisphereLight(0xffffff, 0x777788, 1.7), m)
  const key = new THREE.DirectionalLight(0xfff1e0, 1.7)
  key.position.set(-60, 220, 160)
  sc.add(key)
  const cam = new THREE.PerspectiveCamera(18, 1, 1, 2000)
  cam.position.set(-50, hd.y + 4, 110)
  cam.lookAt(0, hd.y + 4, 0)
  m.updateMatrixWorld(true)
  const thumb = shot(sc, cam, 192, 192).toDataURL('image/jpeg', 0.85)
  sc.remove(m)
  // выгрузчик переворачивает как надо только холсты, а не сырые точки
  m.traverse((o) => {
    if (!o.isMesh) return
    const { data, width, height } = o.material.map.image
    const c = Object.assign(document.createElement('canvas'), { width, height })
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.flipY = o.material.map.flipY
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.generateMipmaps = false
    t.minFilter = THREE.LinearFilter
    o.material.map = t
  })
  const glb = await new GLTFExporter().parseAsync(m, { binary: true, onlyVisible: false })
  return { glb, thumb, tris: low.reduce((s, p) => s + p.geo.index.length / 3, 0) }
}
