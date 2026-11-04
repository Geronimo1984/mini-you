// Фоновая подгрузка комнат: пока сидим в главной комнате, код комнат и их 3D-модели тихо скачиваются по одной —
// в кэш браузера (а в собранном приложении — в офлайн-кэш sw.js), и переход в комнату не ждёт сети.
// На экономии трафика и медленной связи не качаем.
import models from 'virtual:room-models'

let started = false

export function prefetchRooms() {
  if (started) return
  started = true
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (net?.saveData || /2g/.test(net?.effectiveType ?? '')) return
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 300))
  const queue = [...models]
  const next = () => {
    const path = queue.shift()
    if (!path) return
    // по одной и в простое: не мешает текущей комнате грузиться и рисоваться
    idle(() => {
      fetch(`${import.meta.env.BASE_URL}models/${path}`, { priority: 'low' } as RequestInit)
        .then((r) => r.arrayBuffer())
        .catch(() => {})
        .finally(next)
    })
  }
  // сначала код комнат, потом модели
  void import('../scenes/rooms/RoomHost').catch(() => {}).finally(next)
}
