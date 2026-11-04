import { useEffect, useRef } from 'react'

const FPS = 15

/**
 * Покадровая сцена на canvas. Сама идёт вперёд-назад (без скачка в конце цикла),
 * а если scrub — предмет можно крутить пальцем: ведёшь — кадры следуют, отпускаешь —
 * движение по инерции затухает, и сцена снова идёт сама.
 */
export function FramePlayer({ dir, count, scrub }: { dir: string; count: number; scrub?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const st = useRef({ pos: 0, vel: 0, drag: false, lastX: 0, lastT: 0, idleAt: 0 })

  useEffect(() => {
    const c = canvas.current!
    const ctx = c.getContext('2d')!
    const frames: HTMLImageElement[] = []
    for (let i = 0; i < count; i++) {
      const img = new Image()
      img.decoding = 'async'
      img.src = `${dir}/${String(i).padStart(3, '0')}.webp`
      frames.push(img)
    }
    const cycle = Math.max(1, count * 2 - 2)
    let raf = 0
    let prev = performance.now()
    let shown = -1
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - prev) / 1000)
      prev = now
      const s = st.current
      if (!s.drag) {
        if (Math.abs(s.vel) > 0.3) {
          s.pos += s.vel * dt
          s.vel *= Math.pow(0.04, dt) // инерция затухает
          s.idleAt = now
        } else if (now - s.idleAt > 600) {
          s.pos += FPS * dt
        }
      }
      const p = ((Math.floor(s.pos) % cycle) + cycle) % cycle
      const idx = p < count ? p : cycle - p
      const img = frames[idx]
      if (idx !== shown && img.complete && img.naturalWidth) {
        if (c.width !== img.naturalWidth) {
          c.width = img.naturalWidth
          c.height = img.naturalHeight
        }
        ctx.drawImage(img, 0, 0)
        shown = idx
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [dir, count])

  const onDown = (e: React.PointerEvent) => {
    if (!scrub) return
    const s = st.current
    s.drag = true
    s.vel = 0
    s.lastX = e.clientX
    s.lastT = performance.now()
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const s = st.current
    if (!s.drag) return
    const now = performance.now()
    const dx = e.clientX - s.lastX
    const df = dx / 7 // 7 пикселей пальца — один кадр
    s.pos += df
    s.vel = (df / Math.max(1, now - s.lastT)) * 1000
    s.lastX = e.clientX
    s.lastT = now
  }
  const onUp = () => {
    const s = st.current
    s.drag = false
    s.idleAt = performance.now()
  }

  return (
    <canvas
      ref={canvas}
      className={`block h-full w-full ${scrub ? 'touch-none' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  )
}
