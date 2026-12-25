import { useEffect, useRef } from 'react'

// Общее для мини-игр: холст с кадрами и снимки 3D-моделей в картинки.

/** Холст во весь родитель с учётом плотности пикселей; кадр рисует draw(ctx, w, h, dt). */
export function useLoop(ref: React.RefObject<HTMLCanvasElement | null>, frame: (c: CanvasRenderingContext2D, w: number, h: number, dt: number) => boolean | void) {
  const fr = useRef(frame)
  fr.current = frame
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const c = cv.getContext('2d')!
    let w = 0
    let h = 0
    const fit = () => {
      const r = cv.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = r.width
      h = r.height
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(cv)
    let last = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (fr.current(c, w, h, dt) === false) return
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [ref])
}

const shots = new Map<string, Promise<Record<string, HTMLCanvasElement>>>()

/** Снимки моделей: каждая модель — один раз в картинку 160×160 (свет сбоку, поворот в три четверти). */
export function modelShots(files: string[]) {
  const key = files.join('|')
  if (!shots.has(key)) shots.set(key, (async () => {
    const THREE = await import('three')
    const { realModel } = await import('../scenes/rooms/models')
    const size = 160
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    r.setSize(size, size)
    r.outputColorSpace = THREE.SRGBColorSpace
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50)
    const out: Record<string, HTMLCanvasElement> = {}
    for (const file of files) {
      try {
        const m = await realModel(file, 1, 'max')
        const scene = new THREE.Scene()
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8888aa, 2.2))
        const sun = new THREE.DirectionalLight(0xffffff, 1.6)
        sun.position.set(2, 3, 4)
        scene.add(sun, m)
        m.rotation.set(0.15, -0.6, 0)
        const box = new THREE.Box3().setFromObject(m)
        const c = box.getCenter(new THREE.Vector3())
        const rad = box.getSize(new THREE.Vector3()).length() / 2
        cam.position.set(c.x, c.y, c.z + rad / Math.tan((15 * Math.PI) / 180) * 0.9)
        cam.lookAt(c)
        r.render(scene, cam)
        const cv = document.createElement('canvas')
        cv.width = cv.height = size
        cv.getContext('2d')!.drawImage(r.domElement, 0, 0)
        out[file] = cv
      } catch {
        // модель не загрузилась — без неё
      }
    }
    r.dispose()
    r.forceContextLoss()
    return out
  })())
  return shots.get(key)!
}
