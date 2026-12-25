import * as THREE from 'three'

// Общее для глянцевых мини-игр: студийный свет, отражения самой комнаты, фактуры, кремовые розочки, мягкие тени-пятна.

function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  draw(cv.getContext('2d')!)
  const tex = new THREE.CanvasTexture(cv)
  if (color) tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

/** Плёночная передача цвета: яркое не выгорает в белое, тёмное остаётся глубоким. Тени — размытые. */
export function film(r: THREE.WebGLRenderer, exposure = 1) {
  r.toneMapping = THREE.NeutralToneMapping
  r.toneMappingExposure = exposure
  r.shadowMap.type = THREE.VSMShadowMap
}

/**
 * Отражения: сама комната, снятая один раз из точки at, плюс световые панели студии (видны только в отражениях) —
 * от них на глазури и хроме длинные мягкие блики, а не точки.
 */
export function roomEnv(r: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3, dim = 0.5) {
  const rig = new THREE.Group()
  rig.position.copy(at)
  const panel = (w: number, h: number, x: number, y: number, z: number, col: string, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false }))
    m.position.set(x, y, z)
    m.lookAt(at)
    rig.add(m)
    m.lookAt(rig.position)
  }
  panel(9, 2.6, 0, 9, 3.5, '#ffffff', 9)
  panel(2.2, 9, -9, 3.5, 4, '#fffaf4', 6)
  panel(1.6, 8, 9, 3, 3, '#d9e4ff', 4)
  panel(12, 1, 0, 2.2, 11, '#ffd9ec', 2.2)
  panel(18, 4.5, 0, 4.6, -4.6, '#eef0ff', 1.25) // задний: хром на столе светлый, а не цвета стены
  const hall = new THREE.Mesh(new THREE.SphereGeometry(26, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#aeb0d6').multiplyScalar(dim), side: THREE.BackSide, toneMapped: false }))
  rig.add(hall)
  const back = scene.background
  scene.background = null
  scene.add(rig)
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false })
  const cc = new THREE.CubeCamera(0.3, 60, rt)
  cc.position.copy(at)
  const tm = r.toneMapping
  r.toneMapping = THREE.NoToneMapping
  r.shadowMap.needsUpdate = true
  cc.update(r, scene)
  const pm = new THREE.PMREMGenerator(r)
  const env = pm.fromCubemap(rt.texture)
  pm.dispose()
  rt.dispose()
  r.toneMapping = tm
  scene.remove(rig)
  rig.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) m.geometry.dispose(), (m.material as THREE.Material).dispose()
  })
  scene.background = back
  scene.environment = env.texture
  return env
}

/** Бисквит: поры разного размера (карта высоты). */
export const crumbTex = () =>
  sheet(256, 256, (c) => {
    c.fillStyle = '#b8b8b8'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 1500; i++) {
      const x = Math.random() * 256
      const y = Math.random() * 256
      const q = 0.8 + Math.random() ** 3 * 5
      const v = Math.random() < 0.65 ? 40 + Math.random() * 70 : 215 + Math.random() * 40
      c.fillStyle = `rgba(${v},${v},${v},0.55)`
      for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
        if (Math.abs(x + dx - 128) > 140 || Math.abs(y + dy - 128) > 140) continue
        c.beginPath()
        c.ellipse(x + dx, y + dy, q, q * (0.6 + Math.random() * 0.4), Math.random() * 3, 0, 7)
        c.fill()
      }
    }
  }, false)

/** Крафт-бумага: волокна и мягкие заломы (карта высоты). */
export const paperTex = () =>
  sheet(256, 256, (c) => {
    c.fillStyle = '#909090'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 900; i++) {
      const v = Math.random() < 0.5 ? 255 : 0
      c.strokeStyle = `rgba(${v},${v},${v},${0.05 + Math.random() * 0.09})`
      c.lineWidth = 0.6 + Math.random()
      const x = Math.random() * 256
      const y = Math.random() * 256
      const a = Math.random() * 6.28
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14)
      c.stroke()
    }
  }, false)

/** Мягкое тёмное пятно под предметом: контактная тень, которой не хватает обычным теням. */
let blobM: THREE.MeshBasicMaterial | null = null
let blobG: THREE.PlaneGeometry | null = null
export function blob(to: THREE.Object3D, w: number, d: number, x: number, y: number, z: number, k = 0.6) {
  blobG ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  blobM ??= new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2,
    map: sheet(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 6, 64, 64, 64)
      g.addColorStop(0, 'rgba(28,8,40,0.95)')
      g.addColorStop(0.55, 'rgba(28,8,40,0.55)')
      g.addColorStop(1, 'rgba(28,8,40,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    }),
  })
  let m = blobM
  if (k !== 1) (m = blobM.clone()), (m.opacity = k)
  const o = new THREE.Mesh(blobG, m)
  o.scale.set(w, 1, d)
  o.position.set(x, y, z)
  to.add(o)
  return o
}

/** Розочка из кондитерского мешка: рёбра звёздочкой, закрученные к носику. */
export function rosette(rad: number, high: number, ribs = 7, twist = 1.5, rows = 12, seg = 42) {
  const pos: number[] = []
  const idx: number[] = []
  const uv: number[] = []
  for (let i = 0; i <= rows; i++) {
    const u = i / rows
    // пузатая у стола, ступенькой кверху, острый носик
    const q = Math.sin(Math.min(1, u * 2.6 + 0.35) * Math.PI * 0.5) * (1 - u) ** 0.72 * (1 + 0.1 * Math.sin(u * 15))
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2
      const rr = rad * q * (1 + 0.17 * Math.cos(a * ribs + u * twist * ribs) * (1 - u * 0.5))
      pos.push(Math.cos(a) * rr, u * high, Math.sin(a) * rr)
      uv.push(k / seg, u)
      if (i < rows && k < seg) {
        const n = i * (seg + 1) + k
        idx.push(n, n + seg + 1, n + 1, n + 1, n + seg + 1, n + seg + 2)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Затемнение по высоте прямо в вершинах: низ и стыки темнее, как от окружающих предметов. */
export function shade(g: THREE.BufferGeometry, y0: number, y1: number, low = 0.55) {
  const p = g.attributes.position
  const a = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)))
    a.fill(low + (1 - low) * k * (2 - k), i * 3, i * 3 + 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

/** Пол: спокойная глянцевая плитка двух близких тонов с прожилками и швом. */
export function floorTex(a: string, b: string, seam: string) {
  return sheet(1024, 1024, (c) => {
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) {
      c.save()
      c.beginPath()
      c.rect(x * 256, y * 256, 256, 256)
      c.clip()
      c.fillStyle = (x + y) % 2 ? b : a
      c.fillRect(x * 256, y * 256, 256, 256)
      for (let i = 0; i < 7; i++) {
        c.strokeStyle = i % 2 ? 'rgba(255,255,255,0.13)' : 'rgba(70,20,80,0.07)'
        c.lineWidth = 1 + Math.random() * 7
        let px = x * 256 + Math.random() * 256
        let py = y * 256 - 10
        c.beginPath()
        c.moveTo(px, py)
        while (py < y * 256 + 266) c.lineTo((px += (Math.random() - 0.4) * 60), (py += 20 + Math.random() * 30))
        c.stroke()
      }
      c.strokeStyle = seam
      c.lineWidth = 5
      c.strokeRect(x * 256, y * 256, 256, 256)
      c.restore()
    }
  })
}
