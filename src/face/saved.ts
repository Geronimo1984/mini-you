import { useSyncExternalStore } from 'react'
import * as THREE from 'three'

// Свои герои — созданные по фото. Лежат на устройстве (IndexedDB): список с портретами — отдельно от моделей, модель
// читается, только когда герой встаёт в комнату. Само фото не хранится. Id: «me:<чьё тело>:<когда создан>» — если
// запись пропала (почистили браузер, другое устройство), по id видно, какого обычного героя показать.

interface Geo {
  attributes: Record<string, { array: THREE.TypedArray; size: number; norm: boolean }>
  index: Uint16Array | Uint32Array | number[] | null
  groups: { start: number; count: number; materialIndex?: number }[]
}
export interface MineModel {
  // герои, созданные до 26.12.2026: подробная сетка, картинки кожи и причёска
  mesh?: Geo
  maps?: Record<string, Blob> // имя материала → картинка
  wig?: { parts: Geo[]; map: { data: Uint8Array; size: number; flipY: boolean } } | null
  /** Герой в стиле PS2 (face/ps2.js): готовые части — голова, тело, волосы. */
  low?: { geo: Geo; map: { data: Uint8Array; w: number; h: number; flipY: boolean }; cut: boolean }[]
}
export interface Mine {
  id: string
  thumb: string // data:image/jpeg
}

export const isMine = (id: string | undefined) => !!id?.startsWith('me:')
/** Чьё тело у героя: у обычного — он сам. */
export const baseOf = (id: string) => (isMine(id) ? id.split(':')[1] : id)

let db: Promise<IDBDatabase> | null = null
const open = () =>
  (db ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('mini-ty-heroes', 1)
    r.onupgradeneeded = () => (r.result.createObjectStore('list', { keyPath: 'id' }), r.result.createObjectStore('models'))
    r.onsuccess = () => res(r.result)
    r.onerror = () => ((db = null), rej(r.error))
  }))
const asked = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))))
/** Запись закончена — только когда закрылась вся транзакция. */
async function write(work: (list: IDBObjectStore, models: IDBObjectStore) => void) {
  const tx = (await open()).transaction(['list', 'models'], 'readwrite')
  work(tx.objectStore('list'), tx.objectStore('models'))
  await new Promise<void>((res, rej) => ((tx.oncomplete = () => res()), (tx.onabort = tx.onerror = () => rej(tx.error))))
}

let mine: Mine[] = []
const subs = new Set<() => void>()
const publish = (next: Mine[]) => {
  mine = next
  subs.forEach((f) => f())
}
let read = false
function subscribe(f: () => void) {
  subs.add(f)
  if (!read) {
    read = true
    void open()
      .then((d) => asked(d.transaction('list').objectStore('list').getAll() as IDBRequest<Mine[]>))
      .then((all) => publish(all.sort((a, b) => stamp(b.id) - stamp(a.id))))
      .catch(() => undefined) // хранилище закрыто (приватное окно) — просто нет своих героев
  }
  return () => void subs.delete(f)
}
const stamp = (id: string) => Number(id.split(':')[2])

/** Свои герои, новые впереди. */
export const useMine = () => useSyncExternalStore(subscribe, () => mine)

/** Портрет любого героя: своего — из памяти устройства, обычного — файл игры. */
export function useHeroThumb(id: string) {
  const own = useMine().find((m) => m.id === id)
  return own?.thumb ?? `${import.meta.env.BASE_URL}models/rocketbox/${baseOf(id)}/thumb.jpg`
}

export async function saveMine(base: string, model: MineModel, thumb: string) {
  const id = `me:${base}:${Date.now()}`
  await write((list, models) => (list.put({ id, thumb }), models.put(model, id)))
  publish([{ id, thumb }, ...mine])
  return id
}

export async function dropMine(ids: string[]) {
  if (!ids.length) return
  await write((list, models) => ids.forEach((id) => (list.delete(id), models.delete(id))))
  publish(mine.filter((m) => !ids.includes(m.id)))
}

const readModel = async (id: string) => asked((await open()).transaction('models').objectStore('models').get(id) as IDBRequest<MineModel | undefined>)

const geometry = (g: Geo) => {
  const out = new THREE.BufferGeometry()
  for (const [n, a] of Object.entries(g.attributes)) out.setAttribute(n, new THREE.BufferAttribute(a.array, a.size, a.norm))
  if (g.index) out.setIndex(new THREE.BufferAttribute(g.index instanceof Uint16Array ? g.index : new Uint32Array(g.index), 1))
  g.groups.forEach((x) => out.addGroup(x.start, x.count, x.materialIndex))
  return out
}

/** Надеть слепок на модель обычного героя (скелет и движения — его). Нет записи — остаётся обычный герой. */
export async function wearMine(model: THREE.Object3D, id: string) {
  const rec = await readModel(id).catch(() => undefined)
  if (!rec) return
  const found: THREE.SkinnedMesh[] = []
  model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && found.push(o as THREE.SkinnedMesh))
  // тело с головой — самая подробная сетка (её же лепил fit.js)
  const mesh = found.reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a))
  if (rec.low) return wearLow(mesh, rec.low)
  if (!rec.mesh) return
  mesh.geometry.dispose()
  mesh.geometry = geometry(rec.mesh)
  for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
    const pic = rec.maps?.[m.name]
    if (!pic || !m.map) continue
    const img = new Image()
    const url = URL.createObjectURL(pic)
    img.src = url
    await img.decode()
    URL.revokeObjectURL(url)
    const t = m.map.clone()
    t.source = new THREE.Source(img)
    t.needsUpdate = true
    m.map = t
  }
  if (!rec.wig) return
  const { data, size, flipY } = rec.wig.map
  const t = new THREE.DataTexture(data, size, size)
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8, flipY, needsUpdate: true })
  const mat = new THREE.MeshStandardMaterial({ name: 'wig', map: t, roughness: 0.75, metalness: 0, alphaTest: 0.35, side: THREE.DoubleSide })
  mesh.updateMatrixWorld(true)
  for (const p of rec.wig.parts) {
    const q = new THREE.SkinnedMesh(geometry(p), mat)
    q.castShadow = true
    q.frustumCulled = false
    q.position.copy(mesh.position)
    q.quaternion.copy(mesh.quaternion)
    q.scale.copy(mesh.scale)
    mesh.parent!.add(q)
    q.updateMatrixWorld(true)
    q.bind(mesh.skeleton, mesh.bindMatrix)
  }
}

/** Материал героя в стиле PS2: свет вершин и свет комнаты перемножаются — без поправки он темнее остальной комнаты. */
export const lowMaterial = (map: THREE.Texture, cut: boolean) =>
  new THREE.MeshLambertMaterial({ color: new THREE.Color().setScalar(1.35), map, vertexColors: true, side: THREE.DoubleSide, alphaTest: cut ? 0.5 : 0 })

/** Части героя в стиле PS2 — на тот же скелет вместо подробной сетки. */
export function wearLow(mesh: THREE.SkinnedMesh, low: NonNullable<MineModel['low']>) {
  mesh.updateMatrixWorld(true)
  for (const p of low) {
    const t = new THREE.DataTexture(p.map.data, p.map.w, p.map.h)
    Object.assign(t, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, flipY: p.map.flipY, needsUpdate: true })
    const mat = lowMaterial(t, p.cut)
    const q = new THREE.SkinnedMesh(geometry(p.geo), mat)
    q.castShadow = true
    q.frustumCulled = false
    q.position.copy(mesh.position)
    q.quaternion.copy(mesh.quaternion)
    q.scale.copy(mesh.scale)
    mesh.parent!.add(q)
    q.updateMatrixWorld(true)
    q.bind(mesh.skeleton, mesh.bindMatrix)
  }
  mesh.removeFromParent()
  mesh.geometry.dispose()
}
