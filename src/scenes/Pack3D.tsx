import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { sfx } from '../hud/sfx'
import { modelFor } from './packModels'

const BASE = `${import.meta.env.BASE_URL}models/`


const PIXEL = 2 // один пиксель PS1 = 2 пикселя экрана
const FOV = 30
const DIST = 3

// где пачка стоит на кадре fridge-empty.jpg: центр и высота в долях кадра
const REST = { x: 0.42, y: 0.43, h: 0.44, tilt: 0.22 }

const cache = new Map<string, Promise<THREE.Object3D>>()
function load(file: string) {
  if (!cache.has(file)) {
    cache.set(
      file,
      new GLTFLoader().loadAsync(BASE + file).then((g) => {
        g.scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals() // у моделей генератора нет нормалей
          const map = (mesh.material as THREE.MeshStandardMaterial).map
          if (map) {
            map.magFilter = THREE.NearestFilter
            map.minFilter = THREE.NearestFilter
            map.generateMipmaps = false
          }
          mesh.material = psx(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }))
        })
        return g.scene
      }),
    )
  }
  return cache.get(file)!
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
 * 3D-пачка в холодильнике поверх кадра: рендер в низком разрешении без сглаживания.
 * Смена itemKey — пачка улетает влево и прилетает новая, как в оригинальном ролике.
 */
export default function Pack3D({ itemKey, name }: { itemKey: string; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const swap = useRef<(name: string) => void>(() => {})

  useEffect(() => {
    const canvas = ref.current!
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true })
    renderer.setPixelRatio(1)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20)
    camera.position.z = DIST
    scene.add(new THREE.AmbientLight(0xd8d0ff, 1.5))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(1.5, 1.2, 2)
    scene.add(sun)

    const holder = new THREE.Group()
    scene.add(holder)
    let pack: THREE.Object3D | null = null
    let born = 0 // когда прилетела текущая пачка
    let leaving: { obj: THREE.Object3D; t0: number } | null = null
    let alive = true

    // размер видимой области на глубине пачки
    const viewH = 2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const place = () => {
      const viewW = viewH * camera.aspect
      holder.position.set((REST.x - 0.5) * viewW, (0.5 - REST.y) * viewH, 0)
      holder.scale.setScalar(REST.h * viewH)
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      renderer.setSize(Math.round(w / PIXEL), Math.round(h / PIXEL), false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      snap.value.set(w / PIXEL / 2, h / PIXEL / 2)
      place()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    // вращение пальцем: тянуть — крутится с инерцией, тап — полный оборот, потом снова лицом к нам
    let spin = 0
    let vel = 0
    let drag: { x: number; x0: number; t0: number } | null = null
    const ray = new THREE.Raycaster()
    const hitsPack = (e: PointerEvent) => {
      if (!pack) return false
      const r = canvas.getBoundingClientRect()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
      return ray.intersectObject(pack, true).length > 0
    }
    const down = (e: PointerEvent) => {
      if (!hitsPack(e)) return
      canvas.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, x0: e.clientX, t0: performance.now() }
      vel = 0
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      vel = (e.clientX - drag.x) * 0.012
      spin += vel
      drag.x = e.clientX
    }
    const up = () => {
      if (!drag) return
      if (Math.abs(drag.x - drag.x0) < 6 && performance.now() - drag.t0 < 300) {
        vel = 0.32
        sfx.move()
      }
      drag = null
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)

    swap.current = (n) => {
      void load(modelFor(n)).then((src) => {
        if (!alive) return
        if (pack) leaving = { obj: pack, t0: performance.now() }
        pack = src.clone()
        holder.add(pack)
        born = performance.now()
      })
    }

    const ease = (t: number) => 1 - Math.pow(1 - Math.min(t, 1), 3)
    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const t = now / 1000
      if (!drag) {
        spin += vel
        vel *= 0.95
        // докрутить до ближайшего «лицом к нам»
        if (Math.abs(vel) < 0.02) spin += (Math.round(spin / (2 * Math.PI)) * 2 * Math.PI - spin) * 0.06
      }
      if (pack) {
        const k = ease((now - born) / 450)
        pack.position.set((1 - k) * -1.6, Math.sin(t * 1.9) * 0.012, 0)
        pack.rotation.set(0, (1 - k) * -1.4 + Math.sin(t * 1.25) * 0.38 + spin, REST.tilt + Math.sin(t * 0.9) * 0.04)
      }
      if (leaving) {
        const k = ease((now - leaving.t0) / 350)
        leaving.obj.position.x = k * -1.8
        leaving.obj.rotation.y += 0.12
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
    swap.current(name)
  }, [itemKey, name])

  return <canvas ref={ref} className="pixelated still absolute inset-0 h-full w-full touch-none" />
}
