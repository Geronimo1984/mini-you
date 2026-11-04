import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { sfx } from '../hud/sfx'

const BASE = `${import.meta.env.BASE_URL}models/food/`
const PIXEL = 2 // один пиксель PS1 = 2 пикселя экрана, как у пачек в холодильнике

const cache = new Map<string, Promise<THREE.Object3D>>()
function load(id: string) {
  if (!cache.has(id)) {
    cache.set(
      id,
      new GLTFLoader().loadAsync(`${BASE}${id}.glb`).then((g) => {
        g.scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals() // у моделей генератора нет нормалей
          const map = (mesh.material as THREE.MeshStandardMaterial).map
          if (map) {
            map.magFilter = THREE.NearestFilter
            map.minFilter = THREE.NearestFilter
            map.generateMipmaps = false
            map.colorSpace = THREE.SRGBColorSpace
          }
          mesh.material = psx(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }))
        })
        return g.scene
      }),
    )
  }
  return cache.get(id)!
}

/** Дрожание вершин, как на PS1: позиция на экране округляется до сетки низкого разрешения. */
const snap = { value: new THREE.Vector2(160, 240) }
function psx(m: THREE.Material) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = snap
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform vec2 uSnap;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap) / uSnap * gl_Position.w;')
  }
  return m
}

/**
 * Барабан перекусов, как в холодильнике: при смене упаковка улетает в сторону листания и прилетает новая.
 * Пальцем упаковку можно крутить в любую сторону (по горизонтали и вертикали) с инерцией; тап — полный оборот,
 * потом она плавно возвращается лицом к нам. Холст прозрачный: под ним комната.
 */
export default function Food3D({ id, dir }: { id: string; dir: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const swap = useRef<(id: string, dir: number) => void>(() => {})

  useEffect(() => {
    const canvas = ref.current!
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true })
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20)
    camera.position.set(0, 0, 2.7)
    scene.add(new THREE.HemisphereLight(0xd8d0ff, 0x302040, 1.6))
    const warm = new THREE.DirectionalLight(0xffc890, 2.2) // тёплый свет лампы справа, как в комнате
    warm.position.set(1.6, 1.2, 2)
    scene.add(warm)

    const holder = new THREE.Group()
    scene.add(holder)
    let item: THREE.Object3D | null = null
    let leaving: { obj: THREE.Object3D; t0: number; dir: number } | null = null
    let born = 0
    let from = 1 // с какой стороны прилетает новая
    let alive = true

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      renderer.setSize(Math.round(w / PIXEL), Math.round(h / PIXEL), false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      snap.value.set(w / PIXEL / 2, h / PIXEL / 2)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    // вращение пальцем: по горизонтали — вокруг вертикали, по вертикали — кувырком; отпустил — крутится по инерции
    let spinY = 0
    let spinX = 0
    let vy = 0
    let vx = 0
    let drag: { x: number; y: number; x0: number; y0: number; t0: number } | null = null
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() }
      vx = vy = 0
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      vy = (e.clientX - drag.x) * 0.012
      vx = (e.clientY - drag.y) * 0.012
      spinY += vy
      spinX += vx
      drag.x = e.clientX
      drag.y = e.clientY
    }
    const up = () => {
      if (!drag) return
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6 && performance.now() - drag.t0 < 300) {
        vy = 0.32 // тап — полный оборот
        sfx.move()
      }
      drag = null
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)

    swap.current = (next, d) => {
      void load(next).then((src) => {
        if (!alive) return
        if (item) leaving = { obj: item, t0: performance.now(), dir: d }
        item = src.clone()
        holder.add(item)
        born = performance.now()
        from = d || 1
        spinX = spinY = vx = vy = 0
      })
    }

    const ease = (t: number) => 1 - Math.pow(1 - Math.min(t, 1), 3)
    const home = (a: number) => Math.round(a / (2 * Math.PI)) * 2 * Math.PI // ближайшее «лицом к нам»
    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const t = now / 1000
      if (!drag) {
        spinY += vy
        spinX += vx
        vy *= 0.95
        vx *= 0.95
        if (Math.abs(vy) < 0.02) spinY += (home(spinY) - spinY) * 0.06
        if (Math.abs(vx) < 0.02) spinX += (home(spinX) - spinX) * 0.06
      }
      if (item) {
        const k = ease((now - born) / 450)
        item.position.set((1 - k) * 1.8 * from, Math.sin(t * 1.9) * 0.015, 0)
        item.rotation.set(spinX + 0.1, (1 - k) * -1.4 * from + Math.sin(t * 1.25) * 0.35 + spinY, Math.sin(t * 0.9) * 0.04)
      }
      if (leaving) {
        const k = ease((now - leaving.t0) / 350)
        leaving.obj.position.x = k * -1.9 * (leaving.dir || 1)
        leaving.obj.rotation.y += 0.12 * (leaving.dir || 1)
        if (k >= 1) {
          holder.remove(leaving.obj)
          leaving = null
        }
      }
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      renderer.dispose()
    }
  }, [])

  useEffect(() => {
    swap.current(id, dir)
  }, [id, dir])

  return <canvas ref={ref} className="pixelated h-full w-full touch-none" />
}
