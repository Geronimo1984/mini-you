import * as THREE from 'three'
import { t as tr } from '../../lib/i18n'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { canvasTex, glb, mat, plane, rnd, softPoint, std, woodTex, type RoomDef } from './kit'

// «Как я себя чувствую» из ролика (mood/*.webp, 540×960): ночная улица, продавец кукурузы (элотеро) за тележкой —
// в кепке, клетчатой рубашке, с початком и бутылкой соуса; слева фургон-маршрутка, на стене вывески, справа колонна,
// сверху звёзды и провода. Пол y = 0, камера на уровне груди продавца. Продавец — модель TripoSR по кадру ролика
// (объёмный силуэт с кадра 000 → models/elotero_relief.glb, vendor_relief.py), слегка покачивается. Фон, фургон, колонна и товары на
// тележке — кадр ролика на настоящей геометрии из точки камеры кадра; продавец стоит там же, где на кадре.

const FRAME = `${import.meta.env.BASE_URL}scenes/mood/clean.png` // кадр без продавца (ps1_models/source/mood_bg.py)
const K = 3.0 / 1319 // метров на пиксель кадра на глубине продавца

/** Тележка элотеро: столешница, миски с лаймами и для початков, жёлтая рама,
 *  колесо велосипеда, пиксельное меню ELOTES спереди. Край стола — лучами кадра на высоте 0,89 м. */
// прилавок продавцу по пояс, как на видео: продавец 1,92 м — столешница выше обычной на LIFT
const LIFT = 0.2

function cart() {
  const g = new THREE.Group()
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.05, 0.6, 2, 0.01), mat({ map: woodTex('#7a6a5a', [2, 1]) }))
  top.position.set(-0.3, 0.865 + LIFT, 0.6)
  g.add(top)
  const rail = std({ color: 0xd8b020, metalness: 0.4, roughness: 0.4 })
  const tube = (a: THREE.Vector3, b: THREE.Vector3) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, a.distanceTo(b), 8), rail)
    t.position.copy(a).lerp(b, 0.5)
    t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    g.add(t)
  }
  for (const [x, z] of [[-0.93, 0.32], [0.33, 0.32], [-0.93, 0.88], [0.33, 0.88]]) tube(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 0.84 + LIFT, z))
  tube(new THREE.Vector3(-0.93, 0.45 + LIFT, 0.88), new THREE.Vector3(0.33, 0.45 + LIFT, 0.88))
  tube(new THREE.Vector3(-0.93, 0.2, 0.88), new THREE.Vector3(0.33, 0.2, 0.88))
  // миски: лаймы и початки
  const bowl = (x: number, z: number, fill: number, n: number, r: number) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std({ color: 0x3a6ab0, roughness: 0.4, side: THREE.DoubleSide }))
    b.scale.y = 0.55
    b.position.set(x, 0.95 + LIFT, z)
    g.add(b)
    for (let i = 0; i < n; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), std({ color: fill, roughness: 0.5 }))
      f.position.set(x + (rnd() - 0.5) * 0.12, 0.93 + LIFT + rnd() * 0.02, z + (rnd() - 0.5) * 0.1)
      g.add(f)
    }
  }
  bowl(-0.45, 0.62, 0x7ab028, 7, 0.022)
  bowl(-0.12, 0.6, 0xe8d070, 0, 0.03) // в миске — настоящие початки (food)
  // вывеска-меню ELOTES — пиксельная табличка с ценами (была плоская вырезка кадра), чуть светится под фонарём
  const menuTex = cornMenu()
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.49, 0.015), [
    mat({ color: 0x5a3418 }), mat({ color: 0x5a3418 }), mat({ color: 0x5a3418 }), mat({ color: 0x5a3418 }),
    mat({ map: menuTex, emissive: 0xffffff, emissiveMap: menuTex, emissiveIntensity: 0.15 }), mat({ color: 0x5a3418 }),
  ])
  sign.position.set(-0.428, 0.55 + LIFT * 0.6, 0.932) // место и размер выставлены хозяйкой в превью
  sign.scale.setScalar(1.489)
  g.add(sign)
  // рядом — своя табличка в том же стиле: ESQUITES
  const esq = esquitesMenu()
  const wood = mat({ color: 0x5a3418 })
  const sign2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.015), [wood, wood, wood, wood, mat({ map: esq, emissive: 0xffffff, emissiveMap: esq, emissiveIntensity: 0.15 }), wood])
  sign2.position.set(0.048, 0.67, 1.269) // место и размер выставлены хозяйкой в превью
  sign2.scale.setScalar(1.335)
  g.add(sign2)
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) {
      m.castShadow = true
      m.receiveShadow = true
    }
  })
  return g
}

/** Пиксельный шрифт 3×5 для меню тележки — только нужные буквы, цифры и знаки. */
const PX: Record<string, string> = {
  A: '010101111101101', C: '011100100100011', D: '110101101101110', E: '111100110100111', G: '011100101101011', H: '101101111101101', I: '111010010010111',
  L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', Y: '101101010010010', Z: '111001010100111',
  '0': '111101101101111', '1': '010110010010111', '2': '110001010100111', '3': '110001010001110', '4': '101101111001001',
  '5': '111100110001110', '6': '011100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001110',
  $: '011110010011110', '+': '000010111010000', '.': '000000000000010', ' ': '000000000000000',
}

/** Строка пиксельным шрифтом 3×5 (k — размер пикселя). */
const pixText = (g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, k = 1) => {
  g.fillStyle = color
  for (const [i, ch] of [...text].entries()) {
    const glyph = PX[ch] ?? PX[' ']
    for (let b = 0; b < 15; b++) if (glyph[b] === '1') g.fillRect(x + (i * 4 + (b % 3)) * k, y + Math.floor(b / 3) * k, k, k)
  }
}

/** Табличка без сглаживания: пиксели квадратами. */
const pixBoard = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const t = canvasTex(w, h, draw)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** Вторая табличка рядом с меню — ESQUITES (кукуруза в стаканчике): зелёная шапка, пиксельный стаканчик с зёрнами,
 *  три размера с ценами и добавки — в том же ретро-стиле, но своя. */
const esquitesMenu = () =>
  pixBoard(64, 96, (g) => {
    g.fillStyle = '#5a3418'
    g.fillRect(0, 0, 64, 96)
    g.fillStyle = '#fff1c4'
    g.fillRect(3, 3, 58, 90)
    g.fillStyle = '#2a8a3a'
    g.fillRect(3, 3, 58, 14)
    pixText(g, 'ESQUITES', 8, 7, '#fff3c0')
    // стаканчик: белые стенки, зёрна горкой, ложечка
    g.fillStyle = '#f4f4f8'
    g.fillRect(24, 30, 16, 16)
    g.fillRect(25, 46, 14, 2)
    g.fillStyle = '#c8c8d4'
    g.fillRect(24, 30, 2, 16)
    g.fillStyle = '#f2c41c'
    g.fillRect(24, 26, 16, 5)
    g.fillRect(27, 23, 10, 3)
    g.fillStyle = '#d82a1a'
    g.fillRect(29, 24, 2, 1)
    g.fillRect(34, 27, 2, 1)
    g.fillStyle = '#9a9aa8'
    g.fillRect(37, 19, 1, 9)
    const row = (name: string, price: string, y: number) => {
      pixText(g, name, 6, y, '#3a2010')
      g.fillStyle = '#3a2010'
      for (let x = 6 + name.length * 4; x < 58 - price.length * 4 - 2; x += 2) g.fillRect(x, y + 4, 1, 1)
      pixText(g, price, 58 - price.length * 4 + 1, y, '#2a7a2a')
    }
    row('CHICO', '$20', 54)
    row('MEDIANO', '$30', 63)
    row('GRANDE', '$40', 72)
    pixText(g, '+LIMON +CHILE', 6, 84, '#c82010')
  })

/** Меню на тележке: пиксельная табличка 80×116 без сглаживания — ELOTES, початок, цены и добавки, как на ретро-вывесках. */
const cornMenu = () => {
  const t = canvasTex(80, 116, (g) => {
    const text = (s: string, x: number, y: number, color: string, k = 1) => {
      g.fillStyle = color
      for (const [i, ch] of [...s].entries()) {
        const glyph = PX[ch] ?? PX[' ']
        for (let b = 0; b < 15; b++) if (glyph[b] === '1') g.fillRect(x + (i * 4 + (b % 3)) * k, y + Math.floor(b / 3) * k, k, k)
      }
    }
    g.fillStyle = '#5a3418' // деревянная рамка
    g.fillRect(0, 0, 80, 116)
    g.fillStyle = '#f6e7a8' // кремовый фон
    g.fillRect(3, 3, 74, 110)
    g.fillStyle = '#d42a1a' // красная шапка
    g.fillRect(3, 3, 74, 19)
    text('ELOTES', 16, 7, '#fff3c0', 2)
    // початок: жёлтые зёрна в клетку и зелёные листья
    g.fillStyle = '#3e8a2a'
    g.fillRect(30, 30, 3, 12)
    g.fillRect(47, 30, 3, 12)
    g.fillStyle = '#f2c41c'
    g.fillRect(33, 26, 14, 20)
    g.fillStyle = '#d89a10'
    for (let y = 26; y < 46; y += 3) for (let x = 33 + ((y / 3) % 2); x < 47; x += 3) g.fillRect(x, y, 1, 1)
    g.fillStyle = '#c8a070'
    g.fillRect(39, 46, 2, 6) // палочка
    const row = (name: string, price: string, y: number) => {
      text(name, 6, y, '#3a2010')
      for (let x = 6 + name.length * 4; x < 74 - price.length * 4 - 2; x += 2) g.fillRect(x, y + 4, 1, 1) // точки до цены
      text(price, 74 - price.length * 4 + 1, y, '#c82010')
    }
    row('ELOTE', '$25', 58)
    row('ESQUITE', '$30', 68)
    row('DORILOCOS', '$45', 78)
    g.fillStyle = '#d42a1a'
    g.fillRect(6, 88, 68, 1)
    text('+MAYO +QUESO', 6, 93, '#2a6a20')
    text('+CHILE +LIMON', 6, 101, '#2a6a20')
  })
  t.magFilter = THREE.NearestFilter // пиксели — квадратами, без размытия
  t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/**
 * Продавец кукурузы — «Cop Character PSX Style» (Sketchfab, CC BY), третий из тройки, с усами: в стиле PSX, синяя
 * рубашка с коротким рукавом и фуражка — как у продавца на кадре. Текстура перекрашена (mood/vendor_cop.glb): рубашка —
 * в синюю клетку без нашивок, фуражка — ярко-синяя без кокарды, кожа — смуглая, волосы — тёмные. Позу задаём костями: руки вниз,
 * предплечья вперёд — в правой кукуруза на палочке, в левой красная бутылка соуса. Лицом к +z, низ — y 0, рост h.
 */
async function elotero(h: number) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/mood/vendor_cop.glb`)
  const man = gltf.scene
  man.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = true
    m.frustumCulled = false // кожа (skinned) — рамка из позы покоя
    const old = m.material as THREE.MeshStandardMaterial
    if (old.map) old.map.colorSpace = THREE.SRGBColorSpace
    m.material = new THREE.MeshLambertMaterial({ map: old.map, color: old.map ? 0xffffff : old.color })
  })
  // поза стоя — единственный кадр клипа «pose» (без него кости лица в нулевом масштабе и тело разъезжается)
  if (gltf.animations[0]) {
    const mixer = new THREE.AnimationMixer(man)
    mixer.clipAction(gltf.animations[0]).play()
    mixer.update(0)
  }
  const root = new THREE.Group()
  root.add(man)
  root.updateMatrixWorld(true)
  let b = new THREE.Box3().setFromObject(man, true)
  man.scale.multiplyScalar(h / (b.max.y - b.min.y))
  root.updateMatrixWorld(true)
  b = new THREE.Box3().setFromObject(man, true)
  const c = b.getCenter(new THREE.Vector3())
  man.position.sub(new THREE.Vector3(c.x, b.min.y, c.z))
  root.updateMatrixWorld(true)

  const bone = (re: RegExp) => {
    let f: THREE.Object3D | undefined
    man.traverse((o) => (!f && (o as THREE.Bone).isBone && re.test(o.name) ? (f = o) : null))
    return f
  }
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
  // повернуть кость так, чтобы направление на дочернюю (локоть, кисть) смотрело в dir (в мировых осях)
  const aim = (o: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3) => {
    root.updateMatrixWorld(true)
    const cur = at(child).sub(at(o)).normalize()
    const turn = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize())
    const wq = o.getWorldQuaternion(new THREE.Quaternion())
    const pq = o.parent!.getWorldQuaternion(new THREE.Quaternion())
    o.quaternion.copy(pq.invert().multiply(turn.multiply(wq)))
    root.updateMatrixWorld(true)
  }
  // руки: кости плеча, предплечья, кисти и середины ладони; out — наружу от тела
  type Arm = { arm: THREE.Object3D; fore: THREE.Object3D; hd: THREE.Object3D; palm?: THREE.Object3D; out: number }
  const arms: Partial<Record<'R' | 'L', Arm>> = {}
  for (const [s, side] of [['Right', 'R'], ['Left', 'L']] as const) {
    const arm = bone(new RegExp(`^${s}Arm_`))
    const fore = bone(new RegExp(`^${s}Elbow_`))
    const hd = bone(new RegExp(`^${s}Hand_`))
    if (arm && fore && hd) arms[side] = { arm, fore, hd, palm: bone(new RegExp(`^${s}MiddleFinger1_`)), out: Math.sign(at(arm).x) || (side === 'R' ? -1 : 1) }
  }
  // позы рук как на видео: в танце кукуруза у груди наискосок, бутылка у груди;
  // в поливе — кукуруза горизонтально перед собой, бутылка над ней (направления плеча и предплечья, в мировых осях)
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const POSE = {
    dance: { R: [V(0.25, -1, 0.35), V(-0.22, 0.7, 0.9)], L: [V(0.25, -1, 0.3), V(-0.18, 0.4, 1)] }, // кисти — перед грудью, не у груди
    pour: { R: [V(0.18, -1, 0.5), V(-0.8, 0.05, 0.85)], L: [V(0.08, -0.75, 0.65), V(-0.6, 0.3, 0.9)] },
  }
  const dir = new THREE.Vector3()
  const pose = (k: number, sway: number, swing = 0) => {
    for (const side of ['R', 'L'] as const) {
      const a = arms[side]
      if (!a) continue
      const [u0, f0] = POSE.dance[side]
      const [u1, f1] = POSE.pour[side]
      const o = a.out
      dir.set(u0.x * o, u0.y, u0.z).lerp(V(u1.x * o, u1.y, u1.z), k)
      dir.y += sway * 0.12 * (side === 'R' ? 1 : -1) // руки пружинят в такт
      aim(a.arm, a.fore, dir)
      dir.set(f0.x * o, f0.y, f0.z).lerp(V(f1.x * o, f1.y, f1.z), k)
      // предплечья в танце машут: правое (кукуруза) — вверх-вниз и к середине, левое (бутылка) — навстречу
      const wave = side === 'R' ? swing : -swing
      dir.y += wave * 0.45
      dir.x += wave * 0.12 * -o // поперёк — мало: кукуруза и бутылка не заходят в грудь
      aim(a.fore, a.hd, dir)
    }
  }
  pose(0, 0)

  const body = new THREE.Group()
  body.add(root)
  const headB = bone(/^head_\d/)
  // в руках — в середине ладони: кукуруза на палочке (наискосок вверх) и красная бутылка соуса
  // кукуруза на палочке — настоящий початок (та же модель, что на прилавке), насаженный на деревянную палочку
  const corn = new THREE.Group()
  const cob = await glb('mood/food/corn.glb', 0.17)
  cob.position.y = 0.035
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 6), mat({ color: 0xd8c090 }))
  stick.position.y = 0.0
  corn.add(cob, stick)
  const bottle = new THREE.Group()
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.033, 0.14, 10), mat({ color: 0xd8261c, emissive: 0x300404 }))
  can.position.y = 0.02
  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.045, 8), mat({ color: 0xe84030 }))
  nozzle.position.y = 0.112
  bottle.add(can, nozzle)
  // середина кулака — по самой сетке: среднее вершин, привязанных к кисти и пальцам этой руки (кость кисти — у запястья)
  let skin: THREE.SkinnedMesh | undefined
  man.traverse((o) => (!skin && (o as THREE.SkinnedMesh).isSkinnedMesh ? (skin = o as THREE.SkinnedMesh) : null))
  const fist = (side: 'R' | 'L') => {
    const pre = side === 'R' ? 'Right' : 'Left'
    if (!skin) return null
    const sk = skin
    const ids = new Set(sk.skeleton.bones.flatMap((b, i) => (b.name.startsWith(pre + 'Hand') || b.name.startsWith(pre + 'Middle') || b.name.startsWith(pre + 'Thumb') ? [i] : [])))
    const si = sk.geometry.attributes.skinIndex
    const sw = sk.geometry.attributes.skinWeight
    const v = new THREE.Vector3()
    const sum = new THREE.Vector3()
    let n = 0
    for (let i = 0; i < si.count; i++) {
      let w = 0
      for (let k = 0; k < 4; k++) if (ids.has(si.getComponent(i, k))) w += sw.getComponent(i, k)
      if (w < 0.6) continue
      sk.getVertexPosition(i, v)
      sum.add(v.applyMatrix4(sk.matrixWorld))
      n++
    }
    return n ? sum.divideScalar(n) : null
  }
  const grip = (a: Arm | undefined, side: 'R' | 'L', g: THREE.Group, tilt: number, along = false) => {
    if (!a) return
    g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : null))
    body.add(g)
    body.updateMatrixWorld(true)
    g.position.copy(fist(side) ?? at(a.hd)) // сквозь кулак, а не рядом с ним
    if (along && a.palm) {
      // вдоль кисти — продолжением предплечья: в танце торчит вверх, в поливе ложится поперёк, как на видео
      g.quaternion.setFromUnitVectors(V(0, 1, 0), at(a.palm).sub(at(a.hd)).normalize())
    } else g.rotation.z = tilt
    g.updateMatrixWorld(true)
    a.hd.attach(g)
  }
  grip(arms.R, 'R', corn, 0, true)
  grip(arms.L, 'L', bottle, -0.15)

  // ритм как на видео: ~5,5 с пританцовывает (качается бёдрами и плечами, пружинит, кивает), ~3 с поливает
  // кукурузу соусом — переход плавный; потом снова танец
  const rest = new Map<THREE.Object3D, THREE.Quaternion>()
  const hips = bone(/^hips_/)
  const spine = bone(/^chest_/) ?? bone(/^spine_/)
  for (const b of [hips, spine, headB, arms.L?.hd]) if (b) rest.set(b, b.quaternion.clone())
  const pq = new THREE.Quaternion()
  const turn = (b: THREE.Object3D | undefined, axis: THREE.Vector3, a: number) => {
    if (!b) return
    b.parent!.getWorldQuaternion(pq)
    const w = new THREE.Quaternion().setFromAxisAngle(axis, a)
    b.quaternion.copy(pq.clone().invert().multiply(w).multiply(pq).multiply(rest.get(b)!))
  }
  const X = V(1, 0, 0)
  const Y = V(0, 1, 0)
  const Z = V(0, 0, 1)
  const LOOP = 9
  const smooth = (x: number) => THREE.MathUtils.smoothstep(x, 0, 1)
  // лицо: у модели нет лицевых костей — выражение меняем текстурой (рисованные варианты той же текстуры):
  // моргает, в танце подпевает в такт (рот открыт), когда поливает соусом — улыбается
  let face: THREE.MeshLambertMaterial | undefined
  man.traverse((o) => (!face && (o as THREE.Mesh).isMesh ? (face = (o as THREE.Mesh).material as THREE.MeshLambertMaterial) : null))
  const faces: Record<string, THREE.Texture | null> = { base: face?.map ?? null, blink: null, open: null, smile: null }
  const tl = new THREE.TextureLoader()
  for (const n of ['blink', 'open', 'smile'])
    tl.load(`${import.meta.env.BASE_URL}models/mood/vendor_face_${n}.jpg`, (tx) => {
      tx.flipY = false // как у текстур glTF
      tx.colorSpace = THREE.SRGBColorSpace
      faces[n] = tx
    })
  const setFace = (n: string) => {
    const tx = faces[n] ?? faces.base
    if (face && tx && face.map !== tx) {
      face.map = tx
      face.needsUpdate = true
    }
  }
  const tick = (t: number) => {
    const c = t % LOOP
    const k = c < 5.5 ? 0 : c < 6.1 ? smooth((c - 5.5) / 0.6) : c < 8.4 ? 1 : smooth((LOOP - c) / 0.6) // 0 — танец, 1 — полив
    const beat = Math.sin(t * Math.PI * 1.8) // ~0,9 удара в секунду, как в ролике
    const dance = 1 - k * 0.7
    turn(hips, Y, beat * 0.2 * dance) // бёдра — из стороны в сторону
    turn(spine, Z, -beat * 0.11 * dance) // плечи — навстречу
    pose(k, Math.abs(beat) * dance, Math.sin(t * Math.PI * 1.8 + 0.6) * dance)
    turn(headB, X, (Math.abs(beat) * 0.14 - 0.05) * dance + k * 0.25) // кивает в такт; в поливе смотрит на кукурузу
    if (arms.L) turn(arms.L.hd, X, k * Math.sin(t * 24) * 0.35) // трясёт бутылкой над кукурузой
    bounce = Math.abs(beat) * 0.025 * dance // пружинит
    const blink = (t % 3.3) < 0.13 || (t % 7.9) < 0.12
    const sing = k < 0.3 && t % 4 < 2.4 && beat > 0.35 // подпевает фразами, в такт
    setFace(blink ? 'blink' : k > 0.5 ? 'smile' : sing ? 'open' : 'base')
  }
  let bounce = 0
  return { body, tick, bounce: () => bounce }
}

/** Звёзды кадра (пиксели неба на clean.png, 540×960) — мерцают поверх фона; по небу изредка падают звёзды. Точка кадра
 *  ставится лучом из камеры кадра (cam, vfov 40) прямо перед фоном — ложится ровно на свою звезду. */
const STARS: [number, number][] = [[260, 4], [306, 14], [170, 33], [154, 34], [34, 41], [350, 75], [233, 76], [267, 79], [293, 109], [413, 85], [122, 177]]
function starSky(scene: THREE.Scene) {
  const D = 12.95 // от камеры кадра (z 3) до фона (z −10), чуть ближе
  const tan = Math.tan((40 * Math.PI) / 360)
  const at = (x: number, y: number) => new THREE.Vector3(((x / 540) * 2 - 1) * tan * (540 / 960) * D, 1.2 + (1 - (y / 960) * 2) * tan * D, 3 - D)
  // блик звезды: мягкое ядро и четыре луча
  const glint = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 14)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(1, 'rgba(200,210,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    for (const [w, h] of [[64, 2], [2, 64]]) {
      const l = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      l.addColorStop(0, 'rgba(230,235,255,0.9)')
      l.addColorStop(1, 'rgba(230,235,255,0)')
      g.fillStyle = l
      g.fillRect(32 - w / 2, 32 - h / 2, w, h)
    }
  })
  const twinkle = STARS.map(([x, y], i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }))
    s.position.copy(at(x, y))
    scene.add(s)
    return { s, speed: 1.3 + (i % 4) * 0.45, phase: i * 1.7, size: i % 3 ? 0.22 : 0.32 }
  })
  // падающая звезда: светлая голова и тающий хвост
  const trail = canvasTex(128, 8, (g) => {
    const l = g.createLinearGradient(0, 0, 128, 0)
    l.addColorStop(0, 'rgba(180,200,255,0)')
    l.addColorStop(0.85, 'rgba(230,240,255,0.8)')
    l.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = l
    g.fillRect(0, 2, 128, 4)
  })
  // провода и столб нарисованы на кадре — комета видна только там, где на кадре небо (маска неба sky_mask.png), и
  // уходит за них. Пиксель кадра — лучом из камеры кадра, как и у бликов
  const mask = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}scenes/mood/sky_mask.png`)
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: trail }, mask: { value: mask }, opacity: { value: 0 }, k: { value: new THREE.Vector2(tan * (540 / 960), tan) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader:
      'uniform sampler2D map; uniform sampler2D mask; uniform float opacity; uniform vec2 k; varying vec2 vUv; varying vec3 vW; void main() { float d = 3.0 - vW.z; vec2 f = vec2(vW.x, vW.y - 1.2) / (k * d) * 0.5 + 0.5; vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb, c.a * opacity * texture2D(mask, f).r); }',
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  })
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.035), fallMat)
  fall.visible = false
  scene.add(fall)
  let next = 2.5 // когда следующая
  let from = new THREE.Vector3()
  let dir = new THREE.Vector3()
  let start = -1
  const FLY = 0.9
  return (t: number) => {
    for (const w of twinkle) {
      const k = 0.5 + 0.5 * Math.sin(t * w.speed + w.phase) * Math.sin(t * w.speed * 0.37 + w.phase * 2) // неровно, как в воздухе
      w.s.scale.setScalar(w.size * (0.45 + 0.75 * k))
      w.s.material.opacity = 0.35 + 0.65 * k
    }
    if (start < 0 && t > next) {
      // с верха неба наискосок вниз, то влево, то вправо; гаснет до крыши
      const side = Math.random() < 0.5 ? -1 : 1
      from = at(150 + Math.random() * 240, 10 + Math.random() * 50)
      dir = new THREE.Vector3(side * 1.7, -0.75, 0)
      fall.rotation.z = Math.atan2(dir.y, dir.x)
      start = t
    }
    if (start >= 0) {
      const p = (t - start) / FLY
      if (p >= 1) {
        start = -1
        next = t + 4 + Math.random() * 6
        fall.visible = false
        return
      }
      fall.visible = true
      fall.position.copy(from).addScaledVector(dir, p)
      fallMat.uniforms.opacity.value = Math.sin(p * Math.PI)
    }
  }
}

export const mood: RoomDef = {
  w: 540,
  h: 960,
  vfov: 40,
  cam: [0, 1.2, 3.0],
  look: [0, 1.2, 0],
  eye: [-0.355, 1.382, 3.449], // ракурс выставлен хозяйкой в свободной камере (камера кадра — для проекции фона — прежняя)
  gaze: [-0.168, 1.123, 0.466],
  zoom: 0.955, // угол 48,2° вместо 50,2°
  bloom: 0.25, // светлые таблички под фонарём не выгорают
  nearFill: 0.3, // подлёт — без засвета табличек
  parallax: 0.14, // палец/наклон чуть сдвигает камеру — улица объёмная, как главная комната
  tint: [0.92, 0.84, 1.12],
  build(scene, ctx) {
    const loads: Promise<unknown>[] = [] // улица показывается, когда загружены продавец и маршрутка
    const frame = ctx.photo(FRAME, 1.0, true) // фон — чёткими пикселями, без размытия при растяжении
    // далёкий фон — стена с вывесками и звёздное небо (кадр без продавца); всё ближнее — объёмные модели
    const back = plane(20, 14, frame)
    back.position.set(0, 2.5, -10)
    scene.add(back)
    const ground = plane(30, 30, mat({ color: 0x2a2630 }))
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)
    // маршрутка — «Microbus Mexico DF» (Sketchfab, CC BY): бело-зелёный «микро», как на кадре; модель в метрах
    const bus = new THREE.Group()
    bus.position.set(-1.33, 0, -7)
    scene.add(bus)
    loads.push(
      glb('mood/microbus.glb', 2.69).then((m) => {
        // ночью под фонарём маршрутка выходила почти чёрной — краска чуть светится сама, как на кадре
        m.traverse((o) => {
          const mesh = o as THREE.Mesh
          const lm = mesh.material as THREE.MeshLambertMaterial
          if (mesh.isMesh && lm.map) {
            lm.emissive = new THREE.Color(0xffffff)
            lm.emissiveMap = lm.map
            lm.emissiveIntensity = 0.45
          }
        })
        bus.add(m)
      }),
    )
    ctx.item(bus, tr('Маршрутка'), [{ label: tr('Домой'), go: 'home' }])
    // колонна справа: бетон, светлее с одной стороны
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 6, 20), std({ color: 0xa8a0b8, roughness: 0.8 }))
    pillar.position.set(0.86, 3, -1.2)
    pillar.castShadow = true
    pillar.receiveShadow = true
    scene.add(pillar)
    const stall = cart()
    scene.add(stall)
    // еда на столе — модели Sketchfab (CC BY): соусы, стаканчики для эскитес, початки, тако, начос; низ — на столешнице
    const TOP = 0.89 + LIFT
    const food = (file: string, h: number, x: number, z: number, ry = 0, lie = false) =>
      glb(`mood/food/${file}.glb`, h).then((m) => {
        if (lie) {
          // початок — лёжа: поворот на бок, низ снова на столе
          m.rotation.z = Math.PI / 2
          m.updateMatrixWorld(true)
          const b = new THREE.Box3().setFromObject(m, true)
          m.position.y -= b.min.y
        }
        const g = new THREE.Group()
        g.add(m)
        g.position.set(x, TOP, z)
        g.rotation.y = ry
        stall.add(g)
      })
    loads.push(
      food('sauces', 0.2, -0.84, 0.44, 0.3),
      food('tapatio', 0.19, -0.7, 0.5, -0.4),
      food('hotsauce', 0.15, -0.63, 0.41, 0.6),
      food('cup', 0.1, -0.5, 0.42),
      food('cup', 0.1, -0.42, 0.44, 0.5),
      food('corn', 0.2, -0.14, 0.58, 0.3, true),
      food('corn', 0.2, -0.1, 0.63, -0.25, true),
      food('corn', 0.2, -0.28, 0.76, 0.6, true),
      food('taco', 0.07, -0.66, 0.74, 0.8),
      food('taco', 0.07, -0.54, 0.79, -0.3),
      food('nachos', 0.06, 0.08, 0.78, 0.2),
    )
    ctx.item(stall, tr('Тележка с кукурузой'), [{ label: tr('В магазин'), go: 'store' }])
    // продавец — настоящая модель (elotero): стоит за тележкой там же, где на кадре, рост чуть выше, чем на кадре (1,92 м), — иначе за тележкой он казался мелким.
    // Прежний «надутый» силуэт с текстурой кадра (elotero_relief.glb) съезжал с фона, когда камера покачивается
    const vendor = new THREE.Group()
    vendor.position.set((370 - 270) * K - 0.115, 0, -0.052) // сдвиг — расстановка хозяйки в превью
    scene.add(vendor)
    let vendorTick: ((t: number) => void) | null = null
    let vendorBounce = () => 0
    loads.push(elotero(1.98).then(({ body: v, tick, bounce }) => {
      vendorTick = tick
      vendorBounce = bounce
      vendor.add(v)
      ctx.item(vendor, tr('Продавец кукурузы'), [{ label: tr('Купить элоте'), reply: tr('¡Órale! С майонезом и чили — держи!') }])
    }))

    // свет: фонарь сверху справа, лиловая ночь, тёплый отсвет от тележки
    scene.add(new THREE.HemisphereLight(0x8a80d0, 0x181020, 1.0))
    const lamp = softPoint(0xe8e0ff, 2.4, 8, 1.1, 12)
    lamp.position.set(1.0, 3.0, 1.6)
    scene.add(lamp)
    const warm = softPoint(0xffc890, 0.8, 3, 1.4, 10)
    warm.position.set(-0.4, 0.9, 1.4)
    scene.add(warm)
    const face = softPoint(0xffd8b0, 1.6, 3.5, 1.3, 10) // продавец в кадре освещён тёпло спереди-справа
    face.position.set(0.8, 1.9, 1.8)
    scene.add(face)
    const sky = starSky(scene)
    return {
      ready: Promise.allSettled(loads),
      tick: (t) => {
        sky(t)
        vendor.rotation.y = Math.sin(t * 0.5) * 0.05 // чуть поворачивается к нам
        vendorTick?.(t)
        vendor.position.y = vendorBounce()
      },
    }
  },
}
