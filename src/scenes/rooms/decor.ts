import * as THREE from 'three'
import { sfx } from '../../hud/sfx'
import { decorNow, TOYS, type Place } from './decorBus'
import { warmed } from './kit'
import { realModel, realModelAnim } from './models'

// Вещи из магазина в комнате мини-себя. Каждая живёт сама (мерцает, плавает, светится) и отвечает на нажатие;
// автоматы открывают свою мини-игру (событие 'decor-tap' → App).
// Своё (собрано в коде): надувное кресло, неон с именем, лампа с медузами, звёзды на потолке, стеклянная полка.
// Модели Sketchfab (CC BY), временные — окончательный набор ещё утверждается: laval lamp — Callum.Lloyd;
// Arcade Game - Space Invaders — sinnik; Final Fight Arcade — brysew; Claw Machine — hamdanbasri;
// Sweet cake — adsky_pes; Halloween Pumpkin Keychain — sanjaysinghfazilka. Текстуры ужаты до 512 px (glb_shrink.py).

/** Где вещь стоит в главной комнате, пока хозяйка не переставила её сама: x, y, z, поворот (пол y = −1,15, задняя стена z = −3). */
const AT: Record<string, Place> = {
  neonName: [-0.12, 0.86, -2.985, 0], // на задней стене слева от постера RHCP
  shelf: [-0.12, 0.46, -3, 0], // под неоном, над телевизором
}

type Live = { root: THREE.Object3D; tick?: (t: number, dt: number) => void; tap?: () => void }

/** Окружение только для винила: тёмная комната с яркими лампами-кольцами под потолком и высокими окнами —
 *  в глянцевой плёнке от них резкие белые блики, по которым и узнаёшь надувную мебель (сцена такие не даёт: её
 *  окружение приглушено и светлое без пятен). */
let vinylEnvTex: THREE.CubeTexture | null = null
const vinylEnv = () => {
  if (vinylEnvTex) return vinylEnvTex
  const face = (kind: 'side' | 'top' | 'bottom') => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    const gr = g.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, kind === 'bottom' ? '#1a1018' : '#3a2440')
    gr.addColorStop(1, kind === 'top' ? '#3a2440' : '#120a14')
    g.fillStyle = gr
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = '#ffffff'
    if (kind === 'side') {
      g.fillRect(40, 30, 34, 150) // высокие окна
      g.fillRect(92, 30, 34, 150)
      g.fillStyle = '#ff9ad8'
      g.fillRect(170, 60, 60, 10) // неоновая полоска
    }
    if (kind === 'top') {
      g.strokeStyle = '#ffffff' // лампы-кольца
      g.lineWidth = 14
      g.beginPath()
      g.arc(128, 128, 80, 0, Math.PI * 2)
      g.stroke()
      g.lineWidth = 8
      g.beginPath()
      g.arc(128, 128, 36, 0, Math.PI * 2)
      g.stroke()
    }
    return c
  }
  vinylEnvTex = new THREE.CubeTexture([face('side'), face('side'), face('top'), face('bottom'), face('side'), face('side')])
  vinylEnvTex.colorSpace = THREE.SRGBColorSpace
  vinylEnvTex.needsUpdate = true
  return vinylEnvTex
}

/** Глянцевый прозрачный винил надувной мебели — как тонкая плёнка: где смотришь прямо, она почти прозрачная и сквозь
 *  неё видны внутренние стенки; на краях и сгибах (вскользь) — густой насыщенный цвет; блики резкие, белые и
 *  непрозрачные (у полупрозрачного материала они гасли вместе с ним — винил выглядел мутным желе). */
export const vinylGloss = (color: number, clear = 0.3, edge = 0.96, side: THREE.Side = THREE.FrontSide) => {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    transparent: true,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.01,
    specularIntensity: 1,
    side,
    depthWrite: false,
    envMap: vinylEnv(),
    envMapIntensity: 1.6,
  })
  // свой ключ шейдера: иначе three.js берёт уже собранный по тексту onBeforeCompile, и новые значения не применялись
  m.customProgramCacheKey = () => `vinyl4-${clear}-${edge}`
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float vEdge = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.0);
      // к краю цвет плёнки густеет (смотришь сквозь неё вскользь — винила по пути больше)
      outgoingLight = mix(outgoingLight * 0.85 + diffuseColor.rgb * 0.18, outgoingLight * 0.5 + diffuseColor.rgb * 0.8, vEdge); // сочный цвет плёнки, к краю — гуще
      float hl = smoothstep(0.6, 1.3, max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b)); // блик — непрозрачный
      diffuseColor.a = max(mix(${clear.toFixed(2)}, ${edge.toFixed(2)}, vEdge), hl);
      #include <opaque_fragment>`,
    )
  }
  return m
}

/** Надувная мебель (кресло, диван): форма вылеплена полем расстояний по фото-референсам (ps1_models/source/inflatable.py)
 *  — пухлые объёмы, валики-подлокотники, стёжка-желобки; материал — глянцевый прозрачный винил. */
function inflatable(file: string, h: number, color: number, onReady?: (meshes: THREE.Mesh[]) => void, clear = 0.3) {
  const g = new THREE.Group()
  void realModel(`decor/${file}`, h).then((m) => {
    // сначала собрать сетки модели, потом добавлять слой плёнки: иначе обход заходил в только что добавленный слой
    // и добавлял к нему новый — без конца (комната не загружалась)
    const meshes: THREE.Mesh[] = []
    m.traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh)))
    meshes.forEach((mesh) => {
      mesh.geometry.computeVertexNormals() // гладкий винил без граней
      const pillow = /pillow/i.test(mesh.name)
      const col = pillow ? new THREE.Color(color).offsetHSL(0, 0, 0.06).getHex() : color
      mesh.material = vinylGloss(col, pillow ? clear + 0.08 : clear)
      mesh.castShadow = false
      mesh.renderOrder = 3
      // внутренние стенки — отдельным проходом раньше лицевых: сквозь плёнку видна дальняя сторона с бликами
      const back = new THREE.Mesh(mesh.geometry, vinylGloss(col, 0.22, 0.85, THREE.BackSide))
      back.renderOrder = 2
      back.raycast = () => {}
      mesh.add(back)
      // цветная плёнка: всё, что видно сквозь неё, окрашивается (умножение), как свет сквозь розовый винил;
      // с двух сторон — окрашивает дважды, густо, как на фото
      const tint = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: tintOf(color), blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      tint.renderOrder = 1
      tint.raycast = () => {}
      mesh.add(tint)
    })
    onReady?.(meshes)
    g.add(m)
  })
  return g
}

/** Наклейка, напечатанная на виниле: кусок самой поверхности сетки (треугольники, повёрнутые к нам, в пределах
 *  картинки и неглубоко от точки попадания) с картинкой, спроецированной прямо (from — откуда смотрим на неё).
 *  Место — доли габаритов сетки (at); size — доля высоты сетки; roll — наклон. Встроенная DecalGeometry на круглом
 *  кресле обрезала картинки (клипует по коробке вдоль нормали). */
function sticker(mesh: THREE.Mesh, file: string, from: THREE.Vector3, at: [number, number, number], size: number, aspect: number, roll = 0) {
  const geo = mesh.geometry
  geo.computeBoundingBox()
  const bb = geo.boundingBox!
  const dim = bb.getSize(new THREE.Vector3())
  const target = new THREE.Vector3(...at).multiply(dim).add(bb.min)
  const dir = from.clone().normalize()
  // считаем в пространстве самой сетки: на время — без её положения в комнате
  const saved = mesh.matrixWorld.clone()
  mesh.matrixWorld.identity()
  const hit = new THREE.Raycaster(target.clone().addScaledVector(dir, dim.length()), dir.clone().negate()).intersectObject(mesh, false)[0]
  mesh.matrixWorld.copy(saved)
  if (!hit) return
  // оси картинки: z — к нам (dir), y — вверх, x — вправо; плюс наклон
  const zA = dir
  const xA = new THREE.Vector3(0, 1, 0).cross(zA).normalize()
  const yA = zA.clone().cross(xA)
  xA.applyAxisAngle(zA, roll)
  yA.applyAxisAngle(zA, roll)
  const h = dim.y * size
  const w = h * aspect
  const deep = dim.y * 0.25 // не дальше этого от точки попадания: внутренние стенки чаши не берём
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const idx = geo.index
  const P: number[] = []
  const N: number[] = []
  const U: number[] = []
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const d = new THREE.Vector3()
  const tri = idx ? idx.count : pos.count
  for (let t = 0; t < tri; t += 3) {
    const ids = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k))
    let inside = false
    let ok = true
    const pts = ids.map((i) => {
      v.fromBufferAttribute(pos, i)
      n.fromBufferAttribute(nor, i).normalize()
      d.copy(v).sub(hit.point)
      const u = d.dot(xA) / w + 0.5
      const vv = d.dot(yA) / h + 0.5
      if (Math.abs(d.dot(zA)) > deep || n.dot(zA) < 0.15) ok = false
      if (u >= 0 && u <= 1 && vv >= 0 && vv <= 1) inside = true
      return { p: v.clone().addScaledVector(n, dim.y * 0.002), n: n.clone(), u, v: vv }
    })
    if (!ok || !inside) continue
    for (const q of pts) P.push(q.p.x, q.p.y, q.p.z), N.push(q.n.x, q.n.y, q.n.z), U.push(q.u, q.v)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2))
  const map = tex(`/models/decor/sims2/${file}`)
  const decal = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.15, metalness: 0, alphaTest: 0.02 }))
  decal.renderOrder = 4 // после винила: напечатано на плёнке снаружи
  decal.raycast = () => {}
  mesh.add(decal)
}

const texCache = new Map<string, THREE.Texture>()
const tex = (url: string) => {
  let t = texCache.get(url)
  if (!t) {
    t = new THREE.TextureLoader().load(url)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping // за краем картинки — её прозрачная кайма
    texCache.set(url, t)
  }
  return t
}

/** Цвет, которым плёнка окрашивает то, что за ней: насыщенный, но светлее самой плёнки (иначе за ней всё чёрное). */
const tintOf = (color: number) => new THREE.Color(color).offsetHSL(0, 0.15, 0.02) // гуще: сквозь плёнку всё в её цвете

/** Надувной диван в комплект к креслу (тот же винил). */
export const inflatableSofa = (color = 0xff4fb4) => inflatable('inflsofa.glb', 1.0, color)

/** Надувное прозрачное кресло 2000-х — копия круглого зелёного промо-кресла The Sims 2 с фото хозяйки: пухлый шар
 *  с чашей, подушка-спинка с логотипом, спереди — наклейки с симами (вырезаны с того же фото). От нажатия пружинит. */
function chair(): Live {
  const root = new THREE.Group()
  const body = inflatable('inflround.glb', 0.8, 0x1cc236, (meshes) => {
    const m = meshes[0]
    if (!m) return
    sticker(m, 'logo.png', new THREE.Vector3(0, 0.6, 1), [0.5, 0.7, 0.36], 0.26, 256 / 204)
    sticker(m, 'girl.png', new THREE.Vector3(-0.5, 0, 1), [0.25, 0.3, 0.9], 0.4, 99 / 256)
    sticker(m, 'boy.png', new THREE.Vector3(0.5, 0, 1), [0.75, 0.33, 0.9], 0.36, 195 / 256) // на фото он уже наклонён
  }, 0.3) // плёнка гуще, чем у диванов: на фото кресло густо-зелёное
  root.add(body)
  let boing = 0
  return {
    root,
    tick: (t, dt) => {
      boing = Math.max(0, boing - dt)
      const s = Math.sin(boing * 26) * boing * 0.35
      body.scale.set(1 + s, 1 - s, 1 + s)
      body.rotation.z = Math.sin(t * 0.7) * 0.01
    },
    tap: () => {
      boing = 0.9
      sfx.blip(220, 0.25, 'sine', 0.08)
    },
  }
}

/** Розовый неон с именем героя на стене: трубка-надпись светится, при включении и от нажатия мигает. */
function neonName(name: string): Live {
  const text = (name || 'мини-я').slice(0, 12)
  const W = 1024
  const H = 256
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d')!
  const draw = (on: number) => {
    g.clearRect(0, 0, W, H)
    g.font = `italic 700 ${Math.min(150, 1500 / Math.max(4, text.length))}px "Comfortaa", "Brush Script MT", cursive`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.shadowColor = `rgba(255,70,200,${0.9 * on})`
    g.shadowBlur = 40
    g.lineWidth = 16
    g.strokeStyle = `rgba(255,90,210,${0.25 + 0.75 * on})`
    g.strokeText(text, W / 2, H / 2)
    g.shadowBlur = 0
    g.lineWidth = 6
    g.strokeStyle = `rgba(255,${200 + 55 * on},255,${0.3 + 0.7 * on})`
    g.strokeText(text, W / 2, H / 2)
  }
  draw(1)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.105), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }))
  const light = new THREE.PointLight(0xff4ec8, 0.9, 1.6, 1.6)
  light.position.z = 0.2
  const root = new THREE.Group()
  root.add(sign, light)
  let flick = 1.2 // включается с миганием
  let last = 1
  return {
    root,
    tick: (_t, dt) => {
      flick = Math.max(0, flick - dt)
      const on = flick > 0 ? (Math.random() < 0.55 ? 1 : 0.15) : 1
      if (on !== last) {
        draw(on)
        tex.needsUpdate = true
        last = on
      }
      light.intensity = 0.9 * on
    },
    tap: () => {
      flick = 0.6
      sfx.blip(120, 0.3, 'sawtooth', 0.03)
    },
  }
}

/** Звёзды на потолке: светятся и мерцают каждая в своём ритме. */
function stars(ceil: number): Live {
  const root = new THREE.Group()
  const n = 70
  const pos = new Float32Array(n * 3)
  const ph: number[] = []
  for (let i = 0; i < n; i++) {
    pos[i * 3] = -1.6 + Math.random() * 3.6
    pos[i * 3 + 1] = ceil - 0.01
    pos[i * 3 + 2] = -3 + Math.random() * 2.2
    ph.push(Math.random() * 6)
  }
  const star = document.createElement('canvas')
  star.width = star.height = 64
  const sg = star.getContext('2d')!
  sg.fillStyle = '#d8ffb0'
  sg.shadowColor = '#c8ff90'
  sg.shadowBlur = 10
  sg.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 26
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    sg.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r)
  }
  sg.fill()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const col = new Float32Array(n * 3).fill(1)
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: new THREE.CanvasTexture(star), transparent: true, depthWrite: false, vertexColors: true, toneMapped: false }))
  pts.raycast = () => {} // звёзды не ловят нажатия
  root.add(pts)
  let boost = 0
  return {
    root,
    tick: (t, dt) => {
      boost = Math.max(0, boost - dt * 0.5)
      for (let i = 0; i < n; i++) {
        const v = 0.45 + 0.4 * Math.sin(t * (0.8 + (i % 5) * 0.23) + ph[i]) ** 2 + boost
        col[i * 3] = v
        col[i * 3 + 1] = v
        col[i * 3 + 2] = v * 0.8
      }
      geo.attributes.color.needsUpdate = true
    },
    tap: () => (boost = 0.8),
  }
}

/** Стеклянная полка с подсветкой: две стеклянные доски на стене, снизу светится лента; на ней — фигурки. */
function shelf(figs: string[]): Live {
  const root = new THREE.Group()
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.28, roughness: 0.05, clearcoat: 1, depthWrite: false })
  const metal = new THREE.MeshStandardMaterial({ color: 0xc8ccd8, roughness: 0.35, metalness: 0.3 })
  const led = new THREE.MeshBasicMaterial({ color: 0x8ec0ff, toneMapped: false })
  for (let i = 0; i < 2; i++) {
    const y = i * 0.17
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.16), glass)
    board.position.set(0, y, 0.08)
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.006, 0.01), led)
    strip.position.set(0, y - 0.01, 0.155)
    root.add(board, strip)
    for (const x of [-0.17, 0.17]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.14), metal)
      b.position.set(x, y - 0.018, 0.07)
      root.add(b)
    }
  }
  const light = new THREE.PointLight(0x8ec0ff, 0.6, 1, 1.5)
  light.position.set(0, 0.1, 0.25)
  root.add(light)
  const spin: THREE.Object3D[] = []
  const slots: [number, number][] = [[-0.1, 0], [0.1, 0], [-0.1, 0.17], [0.1, 0.17]]
  figs.slice(0, 4).forEach((id, i) => {
    const file = FIGS[id]
    if (!file) return
    void realModel(file, 0.1, 'max').then((m) => {
      m.position.set(slots[i][0], slots[i][1] + 0.007, 0.08)
      root.add(m)
      spin.push(m)
    })
  })
  let whirl = 0
  return {
    root,
    tick: (t, dt) => {
      whirl = Math.max(0, whirl - dt)
      spin.forEach((m, i) => (m.rotation.y = Math.sin(t * 0.6 + i) * 0.5 + whirl * 12))
      light.intensity = 0.6 + Math.sin(t * 1.3) * 0.08
    },
    tap: () => {
      whirl = 0.5
      sfx.sticker()
    },
  }
}
const FIGS: Record<string, string> = { figCake: 'decor/fig_cake.glb', figPumpkin: 'decor/fig_pumpkin.glb' }

/** Колба — слегка закруглённый цилиндр: прямые стенки, мягко скруглённые плечи сверху и снизу (вращение профиля). */
function roundedTube(r: number, h: number, cr: number) {
  const pts: THREE.Vector2[] = []
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8
      pts.push(new THREE.Vector2(cx + Math.cos(a) * cr, cy + Math.sin(a) * cr))
    }
  }
  pts.push(new THREE.Vector2(r - cr * 1.6, -h / 2))
  arc(r - cr, -h / 2 + cr, -Math.PI / 2, 0) // нижнее плечо
  arc(r - cr, h / 2 - cr, 0, Math.PI / 2) // верхнее плечо
  pts.push(new THREE.Vector2(r - cr * 1.6, h / 2))
  return new THREE.LatheGeometry(pts, 40)
}

/** Лампа с медузами: в колбе с переливающейся водой (цветные волны поднимаются, как в лава-лампе, и бегут блики)
 *  плавают объёмные светящиеся медузы, вверх тянутся пузырьки. От нажатия меняет цвет. */
function jelly(): Live {
  const root = new THREE.Group()
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1c1c26, roughness: 0.4, metalness: 0.3 })
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.09, 28), baseMat)
  base.position.y = 0.045
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.03, 28), baseMat) // уже колбы: видно скруглённое плечо стекла
  cap.position.y = 0.6
  // стекло почти не отражает: отражения ламп комнаты ложились на него прямыми полосами-засветами
  const tube = new THREE.Mesh(roundedTube(0.1, 0.5, 0.05), new THREE.MeshPhysicalMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.12, roughness: 0.03, clearcoat: 0.3, envMapIntensity: 0.15, depthWrite: false, side: THREE.DoubleSide }))
  tube.position.y = 0.34
  tube.renderOrder = 6
  // вода: цветные волны медленно поднимаются и перетекают друг в друга, по ним бегут блики-каустики
  const waterU = { uT: { value: 0 }, uA: { value: new THREE.Color(0x00b8ff) }, uB: { value: new THREE.Color(0x3af0ff) } } // неоново-лазурная вода
  const water = new THREE.Mesh(
    roundedTube(0.095, 0.48, 0.047),
    new THREE.ShaderMaterial({
      uniforms: waterU,
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uT; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          float ang = vUv.x * 6.2832;
          vec3 n = vN / max(length(vN), 1e-4); vec3 v = vV / max(length(vV), 1e-4);
          float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 1.5);
          // ровная неоново-лазурная толща: к краям колбы гуще (больше воды по лучу), к верху чуть темнее
          vec3 c = mix(uB, uA, rim) * (0.85 - 0.2 * vUv.y);
          float seam = smoothstep(0.04, 0.0, vUv.y) + smoothstep(0.88, 1.0, vUv.y); // лёгкое свечение у пайки — стыков колбы с дном и крышкой (у дна — узкой полоской: не застилает подводный сад)
          vec3 col = c * (0.75 + 0.9 * seam);
          float low = smoothstep(0.08, 0.3, vUv.y); // у дна вода прозрачнее — сад виден
          gl_FragColor = vec4(col, clamp((0.2 + 0.22 * low) + 0.35 * rim + seam * 0.25, 0.0, 0.9));
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  )
  water.position.y = 0.34
  water.renderOrder = 4
  const light = new THREE.PointLight(0x4ad0ff, 0.8, 1.4, 1.5)
  light.position.y = 0.15 // подсветка — снизу, из основания
  root.add(base, cap, tube, water, light)
  // медузы — модели, выбранные хозяйкой (Sketchfab, CC BY): Jellyfish — paulheynen; jellyfish — yanix (плывёт сама,
  // своя анимация); Jellyfish — chinabazooka; Jellyfish — paletta; Jellyfish — Av0ca2. Свечение — их же цветом.
  const FILES = ['j1', 'j4', 'j10', 'j20', 'j24']
  const fish = FILES.map((file, i) => {
    const g = new THREE.Group()
    root.add(g)
    // плавание как у настоящей медузы: свой неспешный ритм толчков, своё место в колбе
    const f = { g, mixer: null as THREE.AnimationMixer | null, period: 2.6 + i * 0.45, ph: i * 0.73, i, x: Math.cos(i * 1.26) * 0.03, z: Math.sin(i * 1.26) * 0.03, y: 0.18 + i * 0.07, vx: 0, vy: 0, vz: 0, last: 0 }
    void realModelAnim(`decor/jelly/${file}.glb`, 0.1 - (i % 2) * 0.02, 'max').then(({ holder, clips }) => {
      holder.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        for (const mt of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
          mt.transparent = true
          mt.depthWrite = false
          if (mt.map) mt.emissiveMap = mt.map // светятся в воде своим цветом
          mt.emissive = mt.color?.clone().lerp(new THREE.Color(0xffffff), 0.2) ?? new THREE.Color(0xffffff)
          mt.emissiveIntensity = 0.6
        }
        m.renderOrder = 5
        m.castShadow = false
        m.raycast = () => {}
      })
      g.add(holder)
      if (clips.length) {
        f.mixer = new THREE.AnimationMixer(holder.children[0])
        f.mixer.clipAction(clips[0]).play()
      }
    })
    return f
  })
  // дно колбы — неоновый подводный сад (выбрала хозяйка; Sketchfab, CC BY): Octopus's Garden — defnetuncer98 (без
  // рыбок, черепахи и пузырей — в колбе свои медузы и пузырьки), Coral Reef 3 L — stefanorivera, Low-Poly Anemone —
  // ben.lebreux, Plant — vaporclaws. Цвета — неон лаунжа: свечение своей текстурой, оттенок вывесок
  const NEON = [0xff2a9e, 0xb04aff, 0x19e0d0, 0x4ad0ff, 0xff6ad0]
  const FLOOR = 0.1 // дно воды
  const reef = new THREE.Group()
  reef.position.y = FLOOR
  root.add(reef)
  const neonize = (holder: THREE.Object3D, shift: number) => {
    let n = shift
    holder.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      for (const mt of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        const neon = new THREE.Color(mt.name === 'Sand' ? 0x3a1a7a : NEON[n++ % NEON.length])
        mt.color?.lerp(neon, 0.55)
        if (mt.map) mt.emissiveMap = mt.map
        mt.emissive = neon
        mt.emissiveIntensity = mt.name === 'Sand' ? 0.4 : 1.4 // сквозь толщу воды неон тускнеет — светим сильнее
        mt.toneMapped = false
        mt.metalness = 0
      }
      m.castShadow = false
      m.receiveShadow = false
      m.raycast = () => {}
    })
  }
  // вписать в размер по горизонтали (что осталось после отбора), низ — на дно
  const fit = (holder: THREE.Object3D, w: number) => {
    holder.updateMatrixWorld(true)
    const b = new THREE.Box3().setFromObject(holder)
    const sz = b.getSize(new THREE.Vector3())
    const k = w / Math.max(sz.x, sz.z)
    holder.scale.multiplyScalar(k)
    const c = b.getCenter(new THREE.Vector3())
    holder.position.set(-c.x * k, -b.min.y * k, -c.z * k)
    const wrap = new THREE.Group()
    wrap.add(holder)
    return wrap
  }
  const SWIM = new Set(['Clown', 'SeaTurtle', 'YellowTang', 'CardinalTetra', 'Bubble'])
  void realModel('decor/jelly/reef_t9.glb', 1, 'max').then((holder) => {
    const drop: THREE.Object3D[] = []
    holder.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && SWIM.has((m.material as THREE.Material).name)) drop.push(m)
    })
    drop.forEach((o) => o.removeFromParent())
    neonize(holder, 0) // сад неподвижный: анимации у автора — только у рыбок и черепахи
    reef.add(fit(holder, 0.15))
  })
  const extra: [string, number, number, number, number, number][] = [
    // файл, размер (по самой длинной стороне), x, z, поворот, сдвиг цвета
    ['reef_t4', 0.07, -0.05, 0.035, 0.6, 1],
    ['reef_t6', 0.045, 0.052, 0.038, -0.4, 2],
    ['reef_t24', 0.13, 0.012, -0.058, 0, 2],
  ]
  for (const [file, size, x, z, ry, shift] of extra)
    void realModel(`decor/jelly/${file}.glb`, size, 'max').then((h) => {
      neonize(h, shift)
      h.position.set(x, 0, z)
      h.rotation.y = ry
      reef.add(h)
    })
  // пузырьки
  const BUB = 70
  const bub = new Float32Array(BUB * 3)
  const bubSeed = Array.from({ length: BUB }, () => [Math.random() * 6.28, Math.random() * 0.085, Math.random(), 0.035 + Math.random() * 0.07])
  const bg = new THREE.BufferGeometry()
  bg.setAttribute('position', new THREE.BufferAttribute(bub, 3))
  const bubbles = new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xe8fbff, size: 0.011, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  bubbles.renderOrder = 5
  bubbles.raycast = () => {}
  root.add(bubbles)
  const hues = [
    [0x4ad0ff, 0x0a9ad8, 0x46d8ff], // первый — лазурный, как вода по умолчанию
    [0xc27aff, 0x7a2aff, 0xff6ad0],
    [0xff6ad0, 0xff2a9e, 0x6a4aff],
    [0x6affc8, 0x10b0a0, 0x3a8aff],
  ]
  let hue = 0
  return {
    root,
    tick: (t, dt) => {
      waterU.uT.value = t
      for (const f of fish) {
        f.mixer?.update(dt)
        // цикл толчка: быстро сжать купол (толчок вверх) → медленно расслабить → скользить и плавно опускаться
        const c = ((t / f.period + f.ph) % 1 + 1) % 1
        const prev = f.last
        f.last = c
        // у каждой своя цель, медленно гуляет по всей колбе (свои частоты — пути не совпадают): ниже цели медуза
        // толкается вверх, выше — скользит вниз; в стороны неспешно подтягивается к ней
        const want = 0.21 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.05 * (1 + 0.29 * f.i) + (f.i * 2 * Math.PI) / 5)) // фазы — по кругу, частоты врозь: не сходятся на одной высоте
        const ta = t * (0.05 + f.i * 0.011) + f.i * 1.26
        const tr = 0.045 * (0.6 + 0.4 * Math.sin(t * 0.09 + f.i * 2.1))
        if (c < prev && f.y < want) f.vy += 0.08
        f.vy -= 0.012 * dt // лёгкое опускание
        f.vx += (Math.cos(ta) * tr - f.x) * 0.25 * dt
        f.vz += (Math.sin(ta) * tr - f.z) * 0.25 * dt
        // соседки не налезают друг на друга: ближе своего размера (купол ~0,1) — мягко расходятся
        for (const o of fish) {
          if (o === f) continue
          const dx = f.x - o.x
          const dy = f.y - o.y
          const dz = f.z - o.z
          const d = Math.hypot(dx, dy, dz)
          if (d > 0.14 || d < 1e-4) continue
          const k = ((0.14 - d) / d) * 2.5 * dt
          f.vx += dx * k
          f.vy += dy * k
          f.vz += dz * k
        }
        const visc = Math.exp(-dt * 1.4) // вязкость воды
        f.vx *= visc
        f.vy *= visc
        f.vz *= visc
        f.x += f.vx * dt
        f.z += f.vz * dt
        const rad = Math.hypot(f.x, f.z)
        if (rad > 0.05) (f.x *= 0.05 / rad), (f.z *= 0.05 / rad) // купол не выходит за стекло
        f.y = THREE.MathUtils.clamp(f.y + f.vy * dt, 0.19, 0.48) // над подводным садом
        const squeeze = c < 0.18 ? Math.sin((c / 0.18) * Math.PI) : 0 // сжатие — только в начале цикла
        if (!f.mixer) f.g.scale.set(1 - squeeze * 0.14, 1 + squeeze * 0.1, 1 - squeeze * 0.14)
        // по ходу медуза чуть наклоняется
        f.g.position.set(f.x, f.y, f.z)
        f.g.rotation.z = THREE.MathUtils.clamp(-f.vy * 2.5 + f.vx * 3, -0.18, 0.18) + Math.sin(t * 0.3 + f.ph * 4) * 0.04
        f.g.rotation.x = THREE.MathUtils.clamp(f.vz * 3, -0.12, 0.12) + Math.sin(t * 0.25 + f.ph * 3) * 0.05
      }
      for (let i = 0; i < BUB; i++) {
        const [a, rr, off, sp] = bubSeed[i]
        const y = (off + t * sp) % 1
        bub[i * 3] = Math.cos(a + y * 3) * rr
        bub[i * 3 + 1] = 0.11 + y * 0.46
        bub[i * 3 + 2] = Math.sin(a + y * 3) * rr
      }
      bg.attributes.position.needsUpdate = true
      light.intensity = 1 + Math.sin(t * 0.8) * 0.15
    },
    tap: () => {
      hue = (hue + 1) % hues.length
      const [l, a, b] = hues[hue]
      light.color.setHex(l)
      waterU.uA.value.setHex(a)
      waterU.uB.value.setHex(b)
      sfx.blip(660, 0.3, 'sine', 0.06)
    },
  }
}

/** Лава-лампа 2000-х (Animated Lavalamp (PS1 / LOW POLY) — vynncore, ig @vynncore__, Sketchfab CC BY). У автора
 *  анимация — отдельное видео-текстура, в модели только картинка колбы. Жидкость — та же авторская картинка, размытая;
 *  воск — капли, как в настоящей лампе: греются у дна, медленно всплывают, у верха остывают и опускаются, на ходу
 *  вытягиваются, сливаются друг с другом. От нажатия меняет оттенок. */
function lavaPs1(): Live {
  const root = new THREE.Group()
  const u = { uT: { value: 0 }, uMap: { value: null as THREE.Texture | null }, uLo: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) }, uHue: { value: 0 }, uUvM: { value: new THREE.Matrix3() }, uSwirl: { value: 0 }, uLean: { value: 0 } }
  const glow = new THREE.PointLight(0xc070ff, 0.6, 1.2, 1.6)
  glow.position.y = 0.35
  root.add(glow)
  void realModel('decor/y2k/lavalamp_ps1.glb', 0.6).then((m) => {
    m.traverse((o) => {
      const mesh = o as THREE.Mesh
      const src = mesh.material as THREE.MeshStandardMaterial
      if (!mesh.isMesh || src.name !== 'lavalamp_emission') return
      // пределы колбы в картинке (атлас: колба — её часть); координаты в файле сжаты — их раскрывает матрица текстуры
      const map = (src.emissiveMap ?? src.map)!
      map.updateMatrix()
      u.uUvM.value.copy(map.matrix)
      const uv = mesh.geometry.attributes.uv
      const lo = new THREE.Vector2(Infinity, Infinity)
      const hi = new THREE.Vector2(-Infinity, -Infinity)
      for (let i = 0; i < uv.count; i++) {
        const q = new THREE.Vector2(uv.getX(i), uv.getY(i)).applyMatrix3(map.matrix)
        lo.min(q)
        hi.max(q)
      }
      u.uMap.value = map
      u.uLo.value.copy(lo)
      u.uSize.value.copy(hi.sub(lo))
      mesh.material = new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: `uniform mat3 uUvM; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vUv = (uUvM * vec3(uv, 1.0)).xy;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform float uT; uniform sampler2D uMap; uniform vec2 uLo; uniform vec2 uSize; uniform float uHue; uniform float uSwirl; uniform float uLean; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          vec3 hue(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
          // поле воска: капли греются у дна, медленно всплывают, у верха остывают и опускаются; на ходу вытягиваются
          float r0(float fi) { return 0.045 + 0.035 * fract(fi * 0.618); }
          float field(vec2 p) {
            float f = 0.0;
            for (int i = 0; i < 9; i++) {
              float fi = float(i);
              float sp = 0.07 + 0.075 * fract(fi * 0.37);
              float ph = uT * sp + fi * 2.17;
              float y = 0.5 - 0.44 * cos(ph);
              float v = abs(sin(ph));
              // как у лавы в комнате героя: крутят лампу — капли отстают от стекла и догоняют, наклоняют — сползают
              float x = 0.5 + 0.3 * sin(fi * 1.7 - uSwirl * (0.6 + r0(fi) * 8.0)) + 0.05 * sin(ph * 1.5 + fi) - uLean * 0.35 * y;
              float r = 0.045 + 0.035 * fract(fi * 0.618);
              vec2 d = vec2((p.x - x) * 0.7, p.y - y); // колба выше, чем шире
              d.y /= 1.0 + 0.6 * v;
              f += r * r / max(dot(d, d), 1e-5);
            }
            return f + 1.3 * smoothstep(0.08, 0.0, p.y); // лужица воска на дне
          }
          void main() {
            vec2 p = (vUv - uLo) / uSize; // 0..1 внутри колбы: x поперёк, y — от дна вверх
            vec3 n = normalize(vN);
            vec3 v = normalize(vV);
            float facing = clamp(abs(dot(n, v)), 0.0, 1.0);
            // жидкость: густо-синяя, к середине фиолетовое свечение; стекло к краям темнее — колба круглая
            float mid = 1.0 - abs(p.x - 0.5) * 2.0;
            vec3 liquid = mix(vec3(0.02, 0.02, 0.95), vec3(0.42, 0.13, 0.95), smoothstep(0.45, 1.0, mid) * (0.4 + 0.4 * (1.0 - p.y)));
            liquid *= 0.22 + 0.95 * pow(facing, 1.1); // колба круглая: к краям темнее
            liquid += vec3(0.22, 0.08, 0.32) * pow(facing, 5.0); // свечение лампочки изнутри — ярче посередине
            // воск: ярко-розовый, насыщенный, с фиолетовым ореолом вокруг капли
            float f = field(p);
            float halo = smoothstep(0.55, 0.95, f) * (1.0 - smoothstep(0.95, 1.05, f));
            float wax = smoothstep(0.95, 1.05, f);
            vec3 waxC = mix(vec3(1.0, 0.08, 0.86), vec3(1.0, 0.3, 0.55), smoothstep(2.5, 5.0, f) * 0.35);
            // мягкий объём капли: свет сверху-слева по наклону её поверхности (форма и цвет — прежние)
            vec2 e = vec2(0.008, 0.0);
            vec2 gr = vec2(min(field(p + e.xy), 3.0) - min(field(p - e.xy), 3.0), min(field(p + e.yx), 3.0) - min(field(p - e.yx), 3.0));
            vec3 bn = normalize(vec3(-gr * 0.05, 1.0));
            float lit = dot(bn, normalize(vec3(-0.4, 0.6, 0.7)));
            waxC *= 0.72 + 0.4 * lit;
            waxC *= 0.55 + 0.45 * facing; // и капли у края колбы темнее, как жидкость
            vec3 c = mix(liquid + halo * vec3(0.38, 0.05, 0.3), waxC, wax);
            // блик стекла — вертикальная полоса отражения окна
            vec3 r = reflect(-v, n);
            float spec = pow(clamp(dot(r, normalize(vec3(-0.6, 0.25, 0.75))), 0.0, 1.0), 30.0);
            float spec2 = pow(clamp(dot(r, normalize(vec3(0.7, 0.1, 0.7))), 0.0, 1.0), 60.0);
            c += vec3(0.9, 0.85, 1.0) * (spec * 0.7 + spec2 * 0.35);
            c += vec3(0.55, 0.35, 0.9) * pow(1.0 - facing, 3.0) * 0.6; // светлая кромка по контуру стекла
            gl_FragColor = vec4(hue(c, uHue) * 0.62, 1.0); // яркость — под тон кадра: ярче — цвета выцветают в сиреневый
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide, // тон — как у остальных вещей (у авторской колбы он смягчает цвета)
      })
    })
    root.add(m)
  })
  let k = 0
  const wq = new THREE.Quaternion()
  const we = new THREE.Euler(0, 0, 0, 'YXZ')
  let lastY = 0
  let started = false
  let lean = 0
  return {
    root,
    tick: (t, dt) => {
      u.uT.value = t
      we.setFromQuaternion(root.getWorldQuaternion(wq))
      if (started) u.uSwirl.value += Math.atan2(Math.sin(we.y - lastY), Math.cos(we.y - lastY))
      started = true
      lastY = we.y
      u.uSwirl.value *= Math.pow(0.35, dt)
      lean += (we.x - lean) * (1 - Math.pow(0.1, dt))
      u.uLean.value = THREE.MathUtils.clamp(we.x - lean, -0.5, 0.5)
      glow.intensity = 0.55 + Math.sin(t * 0.7) * 0.1
    },
    tap: () => {
      k = (k + 1) % 3
      u.uHue.value = k * 2.1 // три оттенка по кругу: авторский, бирюзовый, янтарный
      glow.color.setHSL((0.78 + k * 0.33) % 1, 0.8, 0.6)
      sfx.blip(520, 0.25, 'sine', 0.06)
    },
  }
}

/** Модель из файла + живой свет: лава-лампа дышит цветом, у автоматов светится и мерцает экран. */
function model(file: string, h: number, glow: { color: number; y: number; z: number; power: number }, tap: () => void, fx?: 'chase'): Live {
  const root = new THREE.Group()
  const lamps: THREE.MeshStandardMaterial[] = [] // светящиеся плафоны модели (у крана — лампа сверху): переливаются
  root.userData.wait = true // ещё готовится — выпрыгивать рано (decorIn)
  void realModel(file, h).then(async (m) => {
    // у части моделей в файле лежит и пол сцены автора — убираем
    const junk: THREE.Object3D[] = []
    m.traverse((o) => /floor|ground|backdrop/i.test(o.name) && junk.push(o))
    junk.forEach((o) => o.removeFromParent())
    m.traverse((o) => {
      const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (mt?.emissive && /glow/i.test(mt.name) && !lamps.includes(mt)) lamps.push(mt)
      if (/lava/.test(file)) plainGlass(o)
    })
    await warmed(m)
    root.add(m)
  }).finally(() => (root.userData.wait = false))
  const light = new THREE.PointLight(glow.color, glow.power, 1.6, 1.6)
  light.position.set(0, glow.y, glow.z)
  root.add(light)
  let party = 0
  const chase = [0xff4ec8, 0x6aa8ff, 0xffd86a, 0x6affc8]
  return {
    root,
    tick: (t, dt) => {
      party = Math.max(0, party - dt)
      if (fx === 'chase') light.color.setHex(party > 0 ? chase[Math.floor(t * 10) % 4] : glow.color)
      light.intensity = glow.power * (1 + Math.sin(t * 2.3) * 0.08 + (Math.random() < 0.03 ? -0.25 : 0) + party * 0.8)
      // лампа автомата: цвет бежит по радуге, свет мигает как гирлянда (после нажатия — чаще)
      for (const mt of lamps) {
        mt.emissive.setHSL((t * 0.15) % 1, 1, 0.5)
        mt.emissiveIntensity = 1.8 + (party > 0 ? 1.2 * Math.sign(Math.sin(t * 14)) : 0.8 * Math.sin(t * 2)) // плавно; после нажатия — гирлянда
      }
    },
    tap: () => {
      party = 1.2
      tap()
    },
  }
}

/** Стекло лава-лампы: до показа, чтобы шейдер собирался один раз. */
function plainGlass(o: THREE.Object3D) {
  const m = o as THREE.Mesh
  const mt = m.material as THREE.MeshPhysicalMaterial | undefined
  // стекло с преломлением (transmission) заставляет рисовать всю сцену второй раз за кадр — перелёты дёргались;
  // вместо него обычная полупрозрачность
  if (mt?.transmission) {
    // без своей картинки: её прозрачность то прятала колбу целиком (только что купленная — одна спираль), то нет;
    // ровное розовое стекло со свечением, спираль и капли сквозь него видны
    Object.assign(mt, { transmission: 0, map: null, transparent: true, opacity: 0.2, depthWrite: false, emissiveIntensity: 0.25, needsUpdate: true })
    // после неоновых силуэтов некупленных вещей (renderOrder 2–3): силуэт позади иначе ложится поверх стекла — колба блёклая
    m.renderOrder = 4
  }
}

/** Лава-лампа игровой — та же спиральная модель (laval lamp — Callum.Lloyd), но живая: капли воска (pCube*)
 *  медленно всплывают и тонут в колбе, спираль внутри поворачивается, свечение дышит; от нажатия лампа вздрагивает. */
function lava(): Live {
  const base = model('decor/lava_spiral.glb', 0.48, { color: 0xff4ec8, y: 0.3, z: 0.12, power: 0.7 }, () => sfx.blip(330, 0.4, 'sine', 0.05))
  const blobs: { o: THREE.Object3D; y0: number; amp: number; ph: number; sp: number }[] = []
  let helix: THREE.Object3D | null = null
  const coil = { rx: 0, rz: 0, sy: 1 } // покой спирали
  const glow: THREE.MeshStandardMaterial[] = []
  let ready = false
  let jolt = 0
  const box = new THREE.Box3()
  const sc = new THREE.Vector3()
  const setup = () => {
    let glass: THREE.Object3D | null = null
    blobs.length = glow.length = 0 // пока модель не догрузилась — пробуем каждый кадр заново
    base.root.traverse((o) => {
      if (/^pCube/i.test(o.name)) blobs.push({ o, y0: o.position.y, amp: 0, ph: Math.random() * 6, sp: 0.18 + Math.random() * 0.12 })
      // покой спирали — сразу при находке, пока её никто не трогал (у модели свой поворот и масштаб)
      if (/^pHelix/i.test(o.name) && helix !== o) (helix = o), (coil.rx = o.rotation.x), (coil.rz = o.rotation.z), (coil.sy = o.scale.y)
      if (/^pCylinder/i.test(o.name)) glass = o
      const mt = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined
      if (mt?.emissiveMap && mt.name !== 'lambert2' && !glow.includes(mt)) glow.push(mt)
    })
    if (!glass || !blobs.length || !base.root.parent) return false
    // ход капли — доля высоты колбы, в единицах родителя капли (колба и капли — в одной группе модели);
    // считаем по геометрии, а не по миру: у только что загруженной модели мировые матрицы ещё не пересчитаны
    const g = glass as THREE.Object3D
    g.updateWorldMatrix(true, true)
    const h = box.setFromObject(g).getSize(sc).y / (blobs[0].o.parent?.getWorldScale(sc).y || 1)
    for (const b of blobs) b.amp = h * 0.15 // ±7–8 см: верхние капли не выходят за крышку
    return true
  }
  // вздрагивание — внутри обёртки: саму лампу крутят пальцем (наклон вперёд-назад, поворот), её поворот не трогаем
  const root = new THREE.Group()
  root.userData = base.root.userData // «ещё готовится» — общее с моделью внутри
  root.add(base.root)
  // спираль — пружинка: наклонили лампу (или толкнули) — она дребезжит, раскачивается и сжимается, затухая
  const wq = new THREE.Quaternion()
  const we = new THREE.Euler(0, 0, 0, 'YXZ')
  let lastX = 0
  let lastZ = 0
  let started = false
  const spring = { x: 0, vx: 0, z: 0, vz: 0 }
  return {
    root,
    tick: (t, dt) => {
      base.tick?.(t, dt)
      if (!ready) ready = setup()
      jolt = Math.max(0, jolt - dt)
      base.root.rotation.x = Math.sin(t * 30) * jolt * 0.08
      for (const b of blobs) b.o.position.y = b.y0 + Math.sin(t * b.sp + b.ph) * b.amp * 0.5
      we.setFromQuaternion(root.getWorldQuaternion(wq))
      if (started && dt > 0) {
        // толчок — от скорости наклона лампы (шаг не меньше 1/120 с: два кадра подряд давали бесконечный толчок и NaN);
        // пружина: жёсткая, слабо гасится — дребезжит несколько раз
        const step = Math.max(dt, 1 / 120)
        spring.vx -= ((we.x - lastX) / step) * 0.9 + (jolt > 0.55 ? 6 : 0)
        spring.vz -= ((we.z - lastZ) / step) * 0.9
        for (const k of ['x', 'z'] as const) {
          const v = k === 'x' ? 'vx' : 'vz'
          spring[v] = THREE.MathUtils.clamp(spring[v] + (-260 * spring[k] - 5 * spring[v]) * dt, -12, 12)
          spring[k] = THREE.MathUtils.clamp(spring[k] + spring[v] * dt, -0.22, 0.22)
          if (!Number.isFinite(spring[k] + spring[v])) (spring[k] = 0), (spring[v] = 0)
        }
      }
      started = true
      lastX = we.x
      lastZ = we.z
      if (helix && ready) helix.rotation.set(coil.rx + spring.x, t * 0.25, coil.rz + spring.z), (helix.scale.y = coil.sy * (1 - Math.abs(spring.x) * 0.5))
      for (const m of glow) m.emissiveIntensity = 1 + Math.sin(t * 1.3) * 0.25
    },
    tap: () => {
      jolt = 0.6
      base.tap?.()
    },
  }
}

/** Автомат с клешнёй, полный плюшевых игрушек: горка на дне за стеклом (лоток выдачи — в углу −x −z, там пусто).
 *  Перед автомата (джойстик) — сторона −x модели. */
function claw(): Live {
  const live = model('decor/claw.glb', 1.65, { color: 0xff7ac8, y: 1.0, z: 0.6, power: 0.35 }, jingle, 'chase')
  const pile = new THREE.Group()
  let k = 0
  // горка в три слоя: внизу сеткой, выше — в промежутках, верхний слой у задней стенки
  for (const [y, off] of [[0.5, 0], [0.66, 0.13], [0.82, 0.06]] as const) {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const x = -0.27 + i * 0.27 + off
        const z = -0.27 + j * 0.27 + off
        if ((x < -0.05 && z < -0.05) || x > 0.3 || z > 0.3) continue // лоток выдачи и стенки
        const [file, h] = TOYS[k++ % TOYS.length]
        const g = new THREE.Group()
        g.position.set(x + (Math.random() - 0.5) * 0.05, y, z + (Math.random() - 0.5) * 0.05)
        g.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.5)
        void realModel(`decor/toys/${file}.glb`, h, 'max').then(async (m) => (await warmed(m), g.add(m)))
        pile.add(g)
      }
    }
  }
  live.root.add(pile)
  return live
}

/** Автоматы дальнего зала (Sketchfab, CC BY 4.0): Kirby Arcade — Leon Da Kimchi (на экране — наша игра с пакетами);
 *  Stylised Kawaii Arcade Machine — biyen_c; Dance Dance Revolution — Victoria Reinhold; Fortune Teller — Duznot;
 *  Pinball Machine — dgeraci. Картинки ужаты. Своих ламп нет (каждая лампа утяжеляет шейдеры всего торгового центра):
 *  светится сама картинка модели, после нажатия — мигает. */
function cabinet(file: string, h: number, glow: number, tap: () => void): Live {
  const root = new THREE.Group()
  root.userData.wait = true
  const mats: THREE.MeshStandardMaterial[] = []
  void realModel(`decor/${file}.glb`, h).then(async (m) => {
    m.traverse((o) => {
      const mt = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined
      if (!mt?.isMaterial) return
      // стекло с преломлением рисует всю комнату второй раз — обычное прозрачное
      if (mt.transmission || /glass/i.test(mt.name)) return void Object.assign(mt, { transmission: 0, transparent: true, opacity: 0.16, depthWrite: false, emissiveIntensity: 0 })
      if (!mt.map || mats.includes(mt)) return
      mt.emissive.set(0xffffff)
      mt.emissiveMap = mt.map
      mt.emissiveIntensity = glow
      mats.push(mt)
    })
    await warmed(m)
    root.add(m)
  }).finally(() => (root.userData.wait = false))
  let party = 0
  return {
    root,
    tick: (t, dt) => {
      party = Math.max(0, party - dt)
      const k = glow * (1 + Math.sin(t * 2.1) * 0.08) + (party > 0 ? 0.35 + 0.35 * Math.sign(Math.sin(t * 22)) : 0)
      for (const mt of mats) mt.emissiveIntensity = mt.name === 'screen' ? 0.75 + k * 0.3 : k
    },
    tap: () => {
      party = 1.4
      tap()
    },
  }
}

const tune = (notes: number[], gap: number, wave: OscillatorType, vol: number) => () => notes.forEach((f, i) => setTimeout(() => sfx.blip(f, 0.12, wave, vol), i * gap))
/** Пинбол: шарик скачет по бамперам — всё чаще, под конец звонок. */
const pinballRing = tune([1320, 990, 1480, 1180, 1660, 1320, 1760, 1980, 2090, 2090, 2090], 95, 'square', 0.035)
const mystic = tune([392, 466, 554, 659, 784, 932], 190, 'sine', 0.07)

const jingle = () => [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => sfx.blip(f, 0.12, 'square', 0.04), i * 110))

function build(id: string, ceil: number): Live | null {
  switch (id) {
    case 'chair':
      return chair()
    case 'neonName':
      return neonName(decorNow.name)
    case 'stars':
      return stars(ceil)
    case 'jelly':
      return jelly()
    case 'shelf':
      return shelf(decorNow.ids.filter((x) => x in FIGS))
    case 'lava':
      return lava()
    case 'lavaPs1':
      return lavaPs1()
    case 'arcadeA':
      return model('decor/arcade_invaders.glb', 1.75, { color: 0x6affc8, y: 1.25, z: 0.45, power: 0.8 }, jingle)
    case 'arcadeB':
      return model('decor/arcade_fight.glb', 1.75, { color: 0xffb04e, y: 1.25, z: 0.45, power: 0.8 }, jingle)
    case 'claw':
      return claw()
    case 'arcKirby':
      return cabinet('arc_kirby', 1.8, 0.3, jingle)
    case 'arcSheep':
      return cabinet('arc_kawaii', 1.55, 0.3, jingle)
    case 'arcDance':
      return cabinet('arc_ddr', 2.05, 0.35, jingle)
    case 'arcFortune':
      return cabinet('arc_fortune', 2, 0.28, mystic)
    case 'arcPinball':
      return cabinet('arc_pinball', 1.65, 0.3, pinballRing)
  }
  return null
}

/** Силуэт вещи на месте под некупленную — как в старых играх: та же модель, полупрозрачная голубая, без своего
 *  света и анимации. Модели догружаются позже — материал подменяется и на них (раз в полсекунды в tick). */
/** Цвет неонового силуэта вещи — по её настоящему основному цвету. */
const GHOST_C: Record<string, number> = { arcadeA: 0x3fe0b0, arcadeB: 0xffc84a, claw: 0xd8505e, arcKirby: 0xff8ac8, arcSheep: 0xff5a78, arcDance: 0x9a7aff, arcFortune: 0xb06aff, arcPinball: 0xff9a3a, lava: 0xff4ec8, chair: 0x5ee86a, jelly: 0x6ad8ff, lavaPs1: 0xff6ad0 }

export function decorGhost(id: string) {
  const l = build(id, 3.6)
  if (!l) return null
  // силуэт скрывает настоящий облик: вся вещь — один размытый неон её цвета, ярче к краям (как подсветка контура),
  // внутрь не видно — сначала глубина передних граней, потом свечение только по ним
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(GHOST_C[id] ?? 0x9ab4ff) }, uAlpha: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec3 vN; varying vec3 vV;
      void main() {
        // pow от отрицательного (точность: |dot| чуть больше 1) или нормаль нулевой длины давали NaN — свечение (bloom)
        // размазывало его на весь экран, и кадр изредка вспыхивал чёрным
        vec3 n = vN / max(length(vN), 1e-4);
        vec3 v = vV / max(length(vV), 1e-4);
        float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 1.6);
        gl_FragColor = vec4(uColor * (0.45 + 0.9 * rim), (0.16 + 0.5 * rim) * uAlpha);
      }`,
    transparent: true,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
  })
  // только глубина, после всей комнаты (в прозрачной очереди): задние детали не просвечивают, стены за силуэтом целы
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true })
  const apply = () =>
    l.root.traverse((o) => {
      const m = o as THREE.Mesh
      if ((o as THREE.Light).isLight) o.visible = false
      if (!m.isMesh || m.userData.ghost) return
      m.userData.ghost = true
      if ((m as THREE.SkinnedMesh).isSkinnedMesh || !m.geometry.attributes.normal) return void (m.visible = false)
      Object.assign(m, { material: mat, castShadow: false, raycast: () => {}, renderOrder: 3 })
      const d = new THREE.Mesh(m.geometry, depth)
      d.userData.ghost = true
      d.renderOrder = 2
      d.raycast = () => {}
      m.add(d)
    })
  apply()
  let n = 0
  return {
    root: l.root,
    tick: (t: number) => {
      // модели догружаются в любой кадр: первые секунды — каждый кадр (иначе до полсекунды вещь видна настоящей,
      // и при пересборке мест после покупки на миг «открывались» все вещи разом), дальше — раз в 30 кадров
      if (++n < 240 || n % 30 === 0) apply()
      mat.uniforms.uAlpha.value = 0.95 + 0.05 * Math.sin(t * 0.8) // еле дышит: силуэты крупные, заметная пульсация качала весь кадр
    },
  }
}

/** Лампы, которые крутят пальцем (воск или медузы в них отстают и догоняют); настенные — нет. */
export const SPIN_LAMPS = new Set(['lava', 'jelly', 'lavaPs1'])
export const LAMP_SPIN = { idle: 0.2, sway: 0, tilt: 0 }

/** Где что стоит в главной комнате: только то, что помещается в её кадр (потолок, стена над комодом). */
export const HOME_DECOR = new Set(['stars', 'neonName', 'shelf'])

/**
 * Вещи в комнате: собираются по decorNow (только те, что подходят этой комнате) и пересобираются при покупке
 * и перестановке; tick — каждый кадр; нажатие по вещи — её отклик и событие 'decor-tap' с id.
 * В главной комнате нажатия ловит сама (canvas), в комнатах Room3D их передаёт RoomLive.tap → tapObject.
 */
/** Прыжки только что купленной вещи: [длительность с, высота м] — высокий и два затухающих отскока. */
const HOPS: [number, number][] = [[0.5, 0.55], [0.28, 0.14], [0.16, 0.04]]

export function decorIn(scene: THREE.Scene, o: { at: Record<string, Place>; only: (id: string) => boolean; ceil: number; camera?: THREE.Camera; canvas?: HTMLCanvasElement; spin?: (obj: THREE.Object3D, opts: typeof LAMP_SPIN) => void; unspin?: (obj: THREE.Object3D) => void }) {
  const group = new THREE.Group()
  group.name = 'decor'
  scene.add(group)
  let live = new Map<string, Live>()
  let first = true
  const born: { root: THREE.Object3D; base: number; y: number; at: number }[] = [] // только что купленные — выпрыгивают, как в старых играх
  // набор «Неоновая ночь» собран — комната светится по-ночному
  const night = new THREE.HemisphereLight(0xc06aff, 0x2040a0, 0)
  scene.add(night)
  // пересобирается только изменившееся: прежние вещи остаются как есть (иначе каждая покупка заново грузила все модели —
  // кадр подвисал); надпись и полка зависят от данных — их собираем заново
  const placed = new Map<string, string>() // где вещь поставлена — переставили, собираем заново
  const placeKey = (id: string) => JSON.stringify(decorNow.place[id] ?? o.at[id] ?? null)
  const rebuild = () => {
    const had = new Set(live.keys())
    const want = new Set(decorNow.ids.filter((id) => !(id in FIGS) && o.only(id))) // фигурки стоят на полке
    const prev = live
    live = new Map()
    for (const [id, l] of prev) {
      if (want.has(id) && id !== 'neonName' && id !== 'shelf' && placed.get(id) === placeKey(id)) live.set(id, l)
      else group.remove(l.root), o.unspin?.(l.root)
    }
    for (const id of want) {
      if (live.has(id)) continue
      const l = build(id, o.ceil)
      if (!l) continue
      const p = decorNow.place[id] ?? o.at[id]
      if (p) {
        l.root.position.set(p[0], p[1], p[2])
        l.root.rotation.y = p[3]
        l.root.scale.setScalar(p[4] ?? 1)
      }
      l.root.name = id // имя — для расстановки в превью (scripts/mover.js)
      group.add(l.root)
      live.set(id, l)
      placed.set(id, placeKey(id))
      if (!first && !had.has(id)) born.push({ root: l.root, base: l.root.scale.x, y: l.root.position.y, at: -1 }), l.root.scale.setScalar(0.001)
      if (SPIN_LAMPS.has(id)) o.spin?.(l.root, LAMP_SPIN) // лампу можно крутить пальцем
    }
    first = false
    night.intensity = decorNow.glow ? 0.35 : 0
    // night не прячем: новый источник света в кадре заставляет собирать все шейдеры комнаты заново (зависание), а стоит он копейки
  }
  rebuild()
  window.addEventListener('decor-change', rebuild)

  /** Нажали по объекту сцены: если это вещь — её отклик. Вернёт true, если нажатие поймано. */
  const tapObject = (hit: THREE.Object3D | null) => {
    let x: THREE.Object3D | null = hit
    while (x && x.parent !== group) x = x.parent
    const l = x && live.get(x.name)
    if (!l) return false
    l.tap?.()
    window.dispatchEvent(new CustomEvent('decor-tap', { detail: x!.name }))
    return true
  }

  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down: { x: number; y: number; at: number } | null = null
  const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY, at: performance.now() })
  const onUp = (e: PointerEvent) => {
    const d = down
    down = null
    if (!o.canvas || !o.camera || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.at > 500) return
    if ((e.target as HTMLElement | null)?.closest?.('button, .ps-panel, .sheet-in, .ps2-hints, .ps2-bar, input, textarea')) return
    const r = o.canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, o.camera)
    tapObject(ray.intersectObjects(group.children, true)[0]?.object ?? null)
  }
  if (o.canvas) {
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
  }
  let last = 0
  return {
    tapObject,
    tick(t: number) {
      const dt = Math.min(0.05, last ? t - last : 0)
      last = t
      for (const l of live.values()) l.tick?.(t, dt)
      // вещь выпрыгивает из вспышки, как предмет из блока в старых играх: высокий прыжок и два затухающих отскока,
      // на приземлении — приплюснута
      for (let i = born.length - 1; i >= 0; i--) {
        const b = born[i]
        if (b.at < 0 && b.root.userData.wait) continue // модель ещё готовится
        if (b.at < 0) b.at = t
        let e = t - b.at
        let y = 0
        let land = 9 // сколько секунд с последнего приземления
        for (const [d, h] of HOPS) {
          if (e < d) {
            y = 4 * h * (e / d) * (1 - e / d)
            land = e
            break
          }
          e -= d
          land = e
        }
        const grow = Math.min(1, (t - b.at) / 0.18)
        const sq = land < 0.1 ? (1 - land / 0.1) * 0.18 : 0
        b.root.position.y = b.y + y
        b.root.scale.set(b.base * grow * (1 + sq), b.base * grow * (1 - sq), b.base * grow * (1 + sq))
        if (t - b.at > HOPS.reduce((a, [d]) => a + d, 0) + 0.1) b.root.scale.setScalar(b.base), b.root.position.y = b.y, born.splice(i, 1)
      }
    },
    dispose() {
      window.removeEventListener('decor-change', rebuild)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      scene.remove(group, night)
    },
  }
}

/** Одно место под вещь в комнате вне игровой (лава-лампа 2000-х на столе у компьютера): купленная — настоящая,
 *  нет — неоновый силуэт (decorGhost); после покупки пересобирается. */
export function decorSpot(scene: THREE.Scene, id: string, p: Place) {
  const g = new THREE.Group()
  g.name = `spot-${id}`
  g.position.set(p[0], p[1], p[2]) // точка вещи — центр вращения, если её крутят пальцем
  g.rotation.y = p[3]
  g.scale.setScalar(p[4] ?? 1)
  scene.add(g)
  let cur: { root: THREE.Object3D; tick?: (t: number, dt: number) => void } | null = null
  let owned: boolean | null = null
  const rebuild = () => {
    // пересобираем, только если эту вещь купили (или вернули): чужая покупка место не трогает — без подвисания и мигания
    if (owned === decorNow.ids.includes(id)) return
    owned = decorNow.ids.includes(id)
    if (cur) g.remove(cur.root)
    cur = owned ? build(id, 3) : decorGhost(id)
    if (!cur) return
    cur.root.name = id // имя — для расстановки в превью (редактор)
    g.add(cur.root)
    // место непокупленной лампы держит пустая лампа: число ламп при покупке не меняется, шейдеры не собираются заново
    if (!owned) cur.root.add(new THREE.PointLight(0, 0, 0.01))
  }
  rebuild()
  window.addEventListener('decor-change', rebuild)
  let last = 0
  return {
    group: g,
    tick(t: number) {
      const dt = Math.min(0.05, last ? t - last : 0)
      last = t
      cur?.tick?.(t, dt)
    },
    dispose() {
      window.removeEventListener('decor-change', rebuild)
      scene.remove(g)
    },
  }
}

/** Главная комната: мелкие вещи на потолке и стене над комодом. */
export const homeDecor = (scene: THREE.Scene, camera: THREE.Camera, canvas: HTMLCanvasElement, ceil: number) =>
  decorIn(scene, { at: AT, only: (id) => HOME_DECOR.has(id), ceil, camera, canvas })
