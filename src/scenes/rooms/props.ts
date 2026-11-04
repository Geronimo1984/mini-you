import * as THREE from 'three'
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mat, rnd, std } from './kit'

// Детальные предметы для комнат (чек-лист: каждый главный предмет — объёмная модель с мелкими деталями, тенями и
// тёмными углами, а не картинка): ЭЛТ-монитор, клавиатура, мышь с проводом, лава-лампа с живым воском.

const shadowed = <T extends THREE.Object3D>(o: T) => {
  o.traverse((c) => {
    const m = c as THREE.Mesh
    if (m.isMesh) {
      m.castShadow = true
      m.receiveShadow = true
    }
  })
  return o
}

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2)
  s.lineTo(w / 2 - r, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
  s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
  s.lineTo(-w / 2 + r, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  return s
}

/** Прямоугольная «пирамидка»: перед w0×h0 (z = 0), зад w1×h1 на глубине d. */
function taper(w0: number, h0: number, w1: number, h1: number, d: number, m: THREE.Material) {
  const g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1)
  g.rotateY(Math.PI / 4)
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0 // верх цилиндра — перед корпуса
    const x = Math.sign(p.getX(i)) * (top ? w0 : w1) / 2
    const z = Math.sign(p.getZ(i)) * (top ? h0 : h1) / 2
    p.setXYZ(i, x, z, top ? 0 : -d)
  }
  g.computeVertexNormals()
  return new THREE.Mesh(g, m)
}

/**
 * ЭЛТ-монитор конца 90-х: скруглённая рамка с толстым низом, утопленный выпуклый экран со стеклом, глубокий
 * сужающийся корпус с вентиляцией, кнопка и зелёный огонёк, значок, поворотная подставка.
 * Экран w×h (по центру (0, cy), выпуклость вперёд), всё остальное — вокруг и позади.
 */
export function crtMonitor(screenMat: THREE.Material, w = 0.3, h = 0.23, cy = 0.985, plastic = 0xc8c2c4) {
  const g = new THREE.Group()
  const shell = std({ color: plastic, roughness: 0.55, metalness: 0.0 })
  const dark = std({ color: 0x2a2830, roughness: 0.6 })
  // рамка: экструзия с проёмом, фаска
  // рамка по кадру «дела»: по бокам и сверху ~0,05 м, снизу чуть толще
  const bw = w + 0.062
  const bh = h + 0.078
  const face = roundedRect(bw, bh, 0.035)
  face.holes.push(roundedRect(w + 0.006, h + 0.006, 0.012) as unknown as THREE.Path)
  const bezel = new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.006, bevelSegments: 3, curveSegments: 6 }), shell)
  bezel.position.set(0, cy - 0.006, -0.045) // низ рамки чуть толще — экран выше центра
  g.add(bezel)
  // утопленный туннель от рамки к экрану
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.03), std({ color: 0x3a3840, roughness: 0.8, side: THREE.BackSide }))
  tunnel.position.set(0, cy, -0.012)
  g.add(tunnel)
  // выпуклый экран: ролик сцены + стекло с бликом
  const sg = new THREE.PlaneGeometry(w, h, 10, 8)
  const sp = sg.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < sp.count; i++) {
    const u = sp.getX(i) / (w / 2)
    const v = sp.getY(i) / (h / 2)
    sp.setZ(i, 0.012 * (1 - 0.6 * u * u) * (1 - 0.6 * v * v))
  }
  sg.computeVertexNormals()
  const scr = new THREE.Mesh(sg, screenMat)
  scr.position.set(0, cy, -0.022)
  g.add(scr)
  const glass = new THREE.Mesh(sg.clone(), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.05, clearcoat: 1 }))
  glass.position.set(0, cy, -0.02)
  g.add(glass)
  // корпус сзади: сужается к задней стенке, сверху — прорези вентиляции
  const back = taper(bw - 0.02, bh - 0.03, bw * 0.62, bh * 0.6, 0.38, shell)
  back.position.set(0, cy + 0.0, -0.05)
  g.add(back)
  for (let i = 0; i < 6; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.5, 0.004, 0.012), dark)
    slot.position.set(0, cy + bh / 2 - 0.02 - i * 0.004, -0.12 - i * 0.035)
    slot.rotation.x = 0.1
    g.add(slot)
  }
  // кнопка питания, огонёк, значок марки
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 12), std({ color: 0xa8a2a6, roughness: 0.4 }))
  btn.rotation.x = Math.PI / 2
  btn.position.set(bw / 2 - 0.03, cy - h / 2 - 0.024, 0.02)
  g.add(btn)
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), new THREE.MeshBasicMaterial({ color: 0x40ff60 }))
  led.position.set(bw / 2 - 0.05, cy - h / 2 - 0.024, 0.019)
  g.add(led)
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.004), std({ color: 0x4a5ab0, metalness: 0.5, roughness: 0.3 }))
  badge.position.set(0, cy + h / 2 + 0.016, 0.018)
  g.add(badge)
  // поворотная подставка
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.05, 20), shell)
  const base = cy - (h + 0.17) / 2 // стол — там же, где был под прежней рамкой
  neck.position.set(0, base - 0.005, -0.17)
  g.add(neck)
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.02, 24), shell)
  foot.scale.z = 0.8
  foot.position.set(0, base - 0.035, -0.17)
  g.add(foot)
  return shadowed(g)
}

/** Клавиатура: скошенный корпус, отдельные клавиши рядами, цифровой блок, пробел, три огонька. */
export function keyboard(len = 0.46) {
  const g = new THREE.Group()
  const k = len / 0.46
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.46 * k, 0.03, 0.17, 3, 0.008), std({ color: 0xc4bec2, roughness: 0.6 }))
  body.position.y = 0.015
  body.rotation.x = 0.06
  g.add(body)
  const keyGeo = new THREE.BoxGeometry(0.0165 * k, 0.008, 0.0165)
  keyGeo.translate(0, 0.004, 0)
  const light = std({ color: 0xe6e2e0, roughness: 0.5 })
  const grey = std({ color: 0x9a96a0, roughness: 0.5 })
  // раскладка по центру корпуса с ровными полями: основной блок 15×5, промежуток в полклавиши, цифровой блок 4×5;
  // в нижнем ряду основного блока вместо семи средних клавиш — пробел
  const P = 0.0205 // шаг клавиш по x (до k)
  const Z = 0.021 // шаг рядов
  const x0 = (-19.5 * P) / 2 + P / 2
  const rowZ = (r: number) => -2 * Z + r * Z // ряды −0,042…0,042: поля спереди и сзади одинаковые
  const onSlope = (z: number) => 0.03 - z * 0.06 // верх корпуса: rotation.x 0,06 опускает перед (+z)
  const slots: [number, number, THREE.Material][] = []
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 15; c++) if (r !== 4 || c < 4 || c > 10) slots.push([x0 + c * P, rowZ(r), c === 0 || c === 14 || r === 4 ? grey : light])
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) slots.push([x0 + (15.5 + c) * P, rowZ(r), light])
  const pick = (m: THREE.Material) => slots.filter((s) => s[2] === m)
  for (const m of [light, grey]) {
    const list = pick(m)
    const inst = new THREE.InstancedMesh(keyGeo, m, list.length)
    const o = new THREE.Object3D()
    o.rotation.x = 0.06
    list.forEach(([x, z], i) => {
      o.position.set(x * k, onSlope(z), z)
      o.updateMatrix()
      inst.setMatrixAt(i, o.matrix)
    })
    inst.castShadow = true
    inst.receiveShadow = true
    g.add(inst)
  }
  const space = new THREE.Mesh(new THREE.BoxGeometry((7 * P - 0.004) * k, 0.008, 0.0165), light)
  space.position.set((x0 + 7 * P) * k, onSlope(rowZ(4)) + 0.004, rowZ(4))
  space.rotation.x = 0.06
  g.add(space)
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.002, 0.003), new THREE.MeshBasicMaterial({ color: i === 1 ? 0x40ff60 : 0x204020 }))
    l.position.set((x0 + (16 + i) * P) * k, onSlope(-0.065) + 0.001, -0.065) // огоньки — над цифровым блоком
    g.add(l)
  }
  return shadowed(g)
}

/** Мышь: обтекаемая, две кнопки с разрезом, колесо, провод уходит назад. */
/**
 * Мышь как на кадре стола: скруглённый «кирпичик» — ровные боковины, глянцевый купол, выше к ладони;
 * спереди серебристые кнопки с прорезью и колёсиком, провод уходит вперёд. Перед — к -z.
 */
export function mouse(color = 0x15151c, buttons = 0x9a9cae, cable = true) {
  const g = new THREE.Group()
  const L = 0.055 // полудлина
  const side = 0.016
  const dome = 0.016
  const half = (zn: number) => 0.023 + 0.005 * (zn + 1) / 2 // спереди уже
  const S = 64
  const R = 14
  const at = (j: number, r: number) => {
    const th = (j / S) * Math.PI * 2
    const c = Math.cos(th)
    const sn = Math.sin(th)
    const zn = Math.sign(sn) * Math.pow(Math.abs(sn), 0.5)
    const x = Math.sign(c) * Math.pow(Math.abs(c), 0.5) * half(zn) * r
    return { x, z: zn * L * r, zn: zn * r }
  }
  const height = (x: number, zn: number, r: number) => side + dome * Math.sqrt(Math.max(0, 1 - r * r)) * (0.55 + 0.45 * (1 - (zn - 0.25) ** 2)) - 0.002 * (x / 0.03) ** 2
  const black = new THREE.Color(color)
  const silver = new THREE.Color(buttons)
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const push = (x: number, y: number, z: number, front: boolean) => {
    pos.push(x, y, z)
    const c = front ? silver : black
    col.push(c.r, c.g, c.b)
    return pos.length / 3 - 1
  }
  // купол: кольца от центра к краю, дальше боковина вниз со скруглением
  const rings: number[][] = []
  for (let i = 0; i <= R; i++) {
    const r = i / R
    const ring: number[] = []
    for (let j = 0; j < S; j++) {
      const p = at(j, r)
      ring.push(push(p.x, height(p.x, p.zn, r), p.z, p.zn < -0.42 && r < 0.97))
    }
    rings.push(ring)
  }
  for (const [k, y] of [[1.02, side * 0.8], [1.03, side * 0.4], [1.0, 0.0]] as const) {
    const ring: number[] = []
    for (let j = 0; j < S; j++) {
      const p = at(j, 1)
      ring.push(push(p.x * k, y, p.z * k, false))
    }
    rings.push(ring)
  }
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < S; j++) {
      const a0 = rings[i][j]
      const a1 = rings[i][(j + 1) % S]
      const b0 = rings[i + 1][j]
      const b1 = rings[i + 1][(j + 1) % S]
      idx.push(a0, b0, a1, a1, b0, b1)
    }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const body = new THREE.Mesh(geo, std({ vertexColors: true, roughness: 0.28, metalness: 0.15, side: THREE.DoubleSide }))
  g.add(body)
  // прорезь между кнопками и колёсико — по поверхности купола
  const slit: THREE.Vector3[] = []
  for (let zn = -0.98; zn <= -0.3; zn += 0.04) slit.push(new THREE.Vector3(0, height(0, zn, Math.abs(zn)) + 0.0004, zn * L))
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(slit), 16, 0.0006, 4), std({ color: 0x08080c })))
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0035, 16), std({ color: 0x2a2a34, roughness: 0.6 }))
  wheel.rotation.z = Math.PI / 2
  wheel.position.set(0, height(0, -0.55, 0.55) + 0.001, -0.55 * L)
  g.add(wheel)
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.008, -L), new THREE.Vector3(0.004, 0.004, -L - 0.03), new THREE.Vector3(0.02, 0.003, -0.13), new THREE.Vector3(-0.03, 0.003, -0.22), new THREE.Vector3(0.01, 0.003, -0.35)]), 32, 0.0022, 8),
    std({ color: 0x9a96a6, roughness: 0.6 }),
  )
  if (cable) g.add(wire) // без провода — комната проводит свой, до компьютера
  return shadowed(g)
}

/**
 * Лава-лампа: металлическое основание-конус, стеклянная колба (прозрачная, с бликом), синяя жидкость внутри,
 * розовые капли воска медленно всплывают и тонут, светятся сами и светят на всё вокруг.
 */
/**
 * Светящийся материал лава-лампы. Цвет зависит от трёх вещей, как у настоящей лампы:
 * - взгляд: в середине один оттенок, к краю (под скользящим взглядом) — другой;
 * - высота: внизу, над лампочкой, всё горячее и ярче (plus hot — раскалённая сердцевина), наверху — темнее и холоднее;
 * - блик от комнатного света сверху-слева (spec/shine) — влажный воск и стекло.
 * lamp — общая на лампу пара (низ лампы по y в мире, высота), её обновляет update().
 */
const lampTime = { value: 0 } // общее время для перелива воска во всех лампах

function lavaGlow(center: number, edge: number, lamp: { value: THREE.Vector2 }, o: { opacity?: number; hot?: number; spec?: number; shine?: number; additive?: boolean; clip?: { value: THREE.Matrix4 }; from?: { value: THREE.Matrix4 }; k?: number; shimmer?: number } = {}) {
  const opacity = o.opacity ?? 1
  return new THREE.ShaderMaterial({
    uniforms: {
      uA: { value: new THREE.Color(center) },
      uB: { value: new THREE.Color(edge) },
      uHot: { value: new THREE.Color(o.hot ?? 0x000000) },
      uOp: { value: opacity },
      uSpec: { value: o.spec ?? 0 },
      uShine: { value: o.shine ?? 20 },
      uLamp: lamp,
      uTime: lampTime,
      uShimmer: { value: o.shimmer ?? 0 },
      uInv: o.clip ?? { value: new THREE.Matrix4() },
      uFrom: o.from ?? { value: new THREE.Matrix4() },
      uClip: { value: o.clip ? (o.k ?? 1) : 0 },
    },
    vertexShader: `uniform mat4 uInv;
uniform mat4 uFrom;
uniform float uClip;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vL = w.xyz;
  if (uClip > 0.0) {
    // воск не вылезает за стекло: что дальше стенки, прижимается к ней — капля сплющивается о колбу, без дыр
    vec3 l = (uInv * w).xyz / uClip;
    float rmax = (0.096 - (l.y - 0.246) * 0.0853) * 0.93;
    float r = length(l.xz);
    if (r > rmax) l.xz *= rmax / r;
    vL = l;
    w = uFrom * vec4(l * uClip, 1.0);
  }
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal; // нормализуется во фрагменте, с проверкой на ноль
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: `uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uHot;
uniform float uOp;
uniform float uSpec;
uniform float uShine;
uniform vec2 uLamp;
uniform float uTime;
uniform float uShimmer;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  // нулевая нормаль (там, где капли сливаются) или facing чуть больше 1 дают NaN, а свечение кадра
  // размазывает такой пиксель в мигающий чёрный квадрат — поэтому нормаль и facing с запасом
  vec3 N = dot(vN, vN) > 1e-10 ? normalize(vN) : V;
  if (!gl_FrontFacing) N = -N;
  float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
  float rim = pow(1.0 - facing, 1.4);
  float h = clamp((vW.y - uLamp.x) / uLamp.y, 0.0, 1.0);
  float heat = smoothstep(0.82, 0.33, h);
  vec3 col = mix(uA, uB, rim) * mix(0.45, 1.05, heat);
  col += uHot * heat * pow(facing, 2.0) * 0.4;
  // перелив воска: мягкие пятна тепла медленно плывут по капле (в координатах лампы — крутится вместе с ней),
  // а край светится насквозь, как полупрозрачный воск, — без полос и мерцания
  float warm = sin(vL.y * 14.0 - uTime * 0.35) * sin(vL.x * 11.0 + uTime * 0.23) * sin(vL.z * 12.0 - uTime * 0.29);
  col *= 1.0 + uShimmer * warm * 0.16;
  col += uShimmer * uHot * pow(rim, 2.5) * 0.35;
  float spec = pow(max(dot(reflect(-V, N), normalize(vec3(-0.45, 0.8, 0.55))), 0.0), uShine) * uSpec;
  col += vec3(spec);
  gl_FragColor = vec4(col, mix(uOp, 1.0, rim * (1.0 - uOp) * 0.8));
#include <colorspace_fragment>
}`,
    transparent: opacity < 1 || !!o.additive,
    depthWrite: opacity >= 1 && !o.additive,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
}

export interface LavaColors {
  metal: number // подставка и крышка
  chrome?: boolean // хромированная, а не крашеная
  liquid: [number, number, number] // жидкость: середина, край, жар над лампочкой
  wax: [number, number, number] // воск: середина, край, раскалённая сердцевина
  light: number // чем светит вокруг
}
/** Синяя с розовым воском — стол привычек (desk.jpg). */
export const LAVA_BLUE: LavaColors = { metal: 0x1c2ad8, liquid: [0x2a10f8, 0x0054f0, 0x3c14f8], wax: [0xff78f8, 0xc020c8, 0xffa0f8], light: 0x6a48ff }
/** Зелёный воск в светлой жидкости на хроме — комната создания (create.jpg). */
export const LAVA_GREEN: LavaColors = { metal: 0xc8ccd4, chrome: true, liquid: [0xc8d4dc, 0x7a90a8, 0xfff8d8], wax: [0x5aff2a, 0x0a6a14, 0xe0ffb0], light: 0x9aff7a }

export function lavaLamp(height = 0.78, col: LavaColors = LAVA_BLUE) {
  const k = height / 0.78
  const g = new THREE.Group()
  const lathe = (pts: [number, number][], m: THREE.Material, seg = 32) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * k, y * k)), seg), m)
  // форма — по кадру desk.jpg: подставка-«песочные часы» с широкой ступнёй, колба-ракета шире книзу, конус-крышка
  const metal = col.chrome ? std({ color: col.metal, metalness: 0.9, roughness: 0.18 }) : std({ color: col.metal, metalness: 0.35, roughness: 0.45, emissive: new THREE.Color(col.metal).multiplyScalar(0.2) })
  g.add(lathe([[0, 0], [0.1, 0], [0.102, 0.01], [0.094, 0.035], [0.07, 0.09], [0.058, 0.13], [0.07, 0.19], [0.09, 0.235], [0.098, 0.246], [0, 0.246]], metal))
  const glassProf: [number, number][] = [[0.096, 0.246], [0.094, 0.3], [0.086, 0.4], [0.075, 0.52], [0.064, 0.63], [0.059, 0.68]]
  // жидкость: глубокая задняя стенка непрозрачная, передняя — лёгкая синяя дымка, чтобы воск было видно сквозь неё
  const inner = glassProf.map(([r, y]) => [r * 0.95, y] as [number, number])
  const lamp = { value: new THREE.Vector2(0, height) }
  const [lc, le, lh] = col.liquid
  const deepMat = lavaGlow(lc, le, lamp, { hot: lh })
  deepMat.side = THREE.BackSide
  const deep = lathe(inner, deepMat)
  // стекло: только отражения — светлый край и узкие блики от комнатного света, складываются поверх
  const glass = lathe(glassProf, lavaGlow(0x000000, 0x0a3ab0, lamp, { additive: true, spec: 0.8, shine: 80 }))
  glass.renderOrder = 3
  g.add(deep, glass)
  g.add(lathe([[0.059, 0.68], [0.052, 0.72], [0.04, 0.76], [0.028, 0.777], [0, 0.78]], metal))
  // воск: крупные ярко-розовые капли и лужица на дне, как в кадре
  const clipInv = { value: new THREE.Matrix4() }
  const clipFrom = { value: new THREE.Matrix4() }
  const wax = lavaGlow(col.wax[0], col.wax[1], lamp, { hot: col.wax[2], spec: 0.5, shine: 14, clip: clipInv, from: clipFrom, k, shimmer: 1 })
  // свет лампочки пробивается из-под колбы — светящееся кольцо на подставке
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.094 * k, 0.004 * k, 8, 40), new THREE.MeshBasicMaterial({ color: col.light }))
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.247 * k
  g.add(ring)
  // воск — сливающиеся массы (метаболы) в кубе вокруг колбы; что упирается в стекло, шейдер прижимает к стенке
  const meta = new MarchingCubes(44, wax, false, false, 40000)
  const half = 0.217 * k // полвысоты колбы — куб равносторонний, без искажения капель
  meta.position.y = 0.463 * k
  meta.scale.setScalar(half)
  meta.isolation = 80
  meta.raycast = () => {} // буфер куба больше видимых капель — нажатия ловят колба и подставка
  g.add(meta)
  // капли воска: у каждой своя температура — у лампочки греется и всплывает, наверху остывает и тонет
  const blobs = Array.from({ length: 6 }, (_, i) => ({
    R: (0.03 + rnd() * 0.018) * (i < 2 ? 1.3 : 1),
    y: 0.27 + rnd() * 0.3,
    vy: 0,
    temp: rnd(),
    ang: (i / 6) * Math.PI * 2 + rnd(),
    rad: 0.2 + rnd() * 0.6, // доля свободного радиуса колбы
    wob: rnd() * 6,
  }))
  const radiusAt = (y: number) => {
    for (let i = 0; i < glassProf.length - 1; i++) {
      const [r0, y0] = glassProf[i]
      const [r1, y1] = glassProf[i + 1]
      if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)
    }
    return 0.06
  }
  // воск — в вязкой жидкости: когда лампу крутят, капли отстают от стекла и потом догоняют, при наклоне — сползают
  // поворот лампы — в мире: крутят иногда не её саму, а подставку или держатель с ней (бра в привычках)
  const wq = new THREE.Quaternion()
  const we = new THREE.Euler(0, 0, 0, 'YXZ')
  let lastY = 0
  let rotX = 0
  let started = false
  let lastT = 0
  let swirl = 0
  let lean = 0
  const base = new THREE.Vector3()
  const sc = new THREE.Vector3()
  const update = (t: number) => {
    g.getWorldPosition(base)
    g.getWorldScale(sc)
    lamp.value.set(base.y, height * sc.y) // низ и высота лампы в мире — для жара снизу
    lampTime.value = t
    const dt = Math.min(0.1, Math.max(0, t - lastT))
    lastT = t
    we.setFromQuaternion(g.getWorldQuaternion(wq))
    const dy = Math.atan2(Math.sin(we.y - lastY), Math.cos(we.y - lastY)) // без скачка через ±π
    swirl += started ? dy : 0 // в своей системе лампы капля поворачивается обратно стеклу
    started = true
    lastY = we.y
    rotX = we.x
    swirl *= Math.pow(0.35, dt)
    lean += (rotX - lean) * (1 - Math.pow(0.1, dt))
    clipFrom.value.copy(g.matrixWorld)
    clipInv.value.copy(g.matrixWorld).invert()
    meta.reset()
    const u = (x: number) => 0.5 + x / (2 * 0.217) // метры лампы → доли куба
    const v = (y: number) => (y - 0.246) / (2 * 0.217)
    // лужица воска на дне — плоская россыпь капель внутри колбы (плоскость на весь куб видна квадратом в проходе теней углов)
    const pn = 0.034 / (2 * 0.217)
    meta.addBall(0.5, v(0.244), 0.5, pn * pn * 160, 40)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.sin(t * 0.15 + i) * 0.2
      meta.addBall(u(Math.cos(a) * 0.042), v(0.244), u(Math.sin(a) * 0.042), pn * pn * 110, 40)
    }
    for (const w of blobs) {
      // тепло: греется только у лампочки внизу, остывает только под крышкой, посередине почти держит своё —
      // поэтому капля не зависает в равновесии посередине, а ходит вверх-вниз, как в настоящей лампе
      if (w.y < 0.3) w.temp += (1 - w.temp) * (1 - Math.exp(-dt * 0.5))
      else if (w.y > 0.5) w.temp += (0 - w.temp) * (1 - Math.exp(-dt * 0.5))
      else w.temp -= dt * 0.01
      // горячий легче жидкости — всплывает, холодный тонет; вязкость гасит скорость
      w.vy += (w.temp - 0.5) * 0.2 * dt // путь от низа до верха и обратно — секунд за 17
      w.vy *= Math.exp(-dt * 1.6)
      w.y += w.vy * dt
      if (w.y < 0.262) {
        w.y = 0.262
        w.vy = Math.max(0, w.vy)
      }
      // верх капли (и хвоста) — не выше куба воска (до 0,68): за его краем поверхность обрывается тёмной гранью
      const top = 0.6 - w.R
      if (w.y > top) {
        w.y = top
        w.vy = Math.min(0, w.vy)
      }
      w.ang += dt * 0.04 + Math.sin(t * 0.3 + w.wob) * dt * 0.05
      const free = Math.max(0, radiusAt(w.y) * 0.92 - w.R)
      const r = free * (w.rad + Math.sin(t * 0.2 + w.wob) * 0.15)
      const a = w.ang + swirl * (0.6 + w.R * 8)
      const drift = THREE.MathUtils.clamp((rotX - lean) * 0.4, -0.5, 0.5) * free // отстаёт от наклона
      const x = Math.cos(a) * r
      const z = THREE.MathUtils.clamp(Math.sin(a) * r - drift, -free, free)
      // голова капли и хвост: в движении капля тянется каплевидно, хвост отстаёт; внизу — растёт из лужицы
      const n = w.R / (2 * 0.217)
      const stretch = THREE.MathUtils.clamp(-w.vy * 9, -1.6, 1.6) * w.R
      // поле капли гаснет быстро (subtract 40) — капли сливаются, только когда касаются, а не комом издалека
      meta.addBall(u(x), v(w.y), u(z), n * n * 120, 40)
      meta.addBall(u(x * 0.9), v(Math.min(w.y + stretch, 0.62 - w.R * 0.63)), u(z * 0.9), n * n * 120 * 0.4, 40)
      meta.addBall(u(x * 0.8), v(Math.min(w.y + stretch * 1.8, 0.62 - w.R * 0.39)), u(z * 0.8), n * n * 120 * 0.15, 40)
    }
    meta.update()
  }
  update(0)
  const light = new THREE.PointLight(col.light, 3.2 * k * k, 3.5 * k, 1.3) // маленькая лампа светит слабее и ближе
  light.position.y = 0.45 * k
  // без тени: лампочка внутри колбы закрыта своей же крышкой и подставкой — мягкая тень точечного света
  // давала на стене чёрный квадрат грани, который мигал, пока лампа поворачивается
  light.castShadow = false
  g.add(light)
  shadowed(g)
  for (const m of [deep, glass, ring, meta]) m.castShadow = false
  return { group: g, update }
}

export { mat }
