// Редактор сцены для превью (только разработка): ракурс камеры и расстановка предметов в одном окне. Вставить в
// страницу с открытой 3D-сценой (нужен window.__room = { scene, camera, THREE }).
// Камера: тянуть пустое место — повернуть взгляд, колесо — ближе/дальше, кнопки «кам …» и WASD/QE — сдвиг,
// «угол ±» — обзор, «качание» — кадр с покачиванием, как в игре. Ракурс — в window.__fc = { cam, look, fov, aspect }.
// Предметы: нажать — выбран (рамка); тянуть его — едет по полу (вывеска — по своей стене); кнопки — высота, поворот,
// размер, «отменить». Изменения — в window.__moves (итог — window.__movesOut). Стартовый кадр — window.__fcStart.
;(() => {
  document.getElementById('fc')?.remove()
  const { scene, THREE } = window.__room
  const WALL_Z = window.__wallZ ?? -2.75
  const wrap = document.createElement('div')
  wrap.id = 'fc'
  Object.assign(wrap.style, { position: 'fixed', inset: '0', zIndex: 99999, touchAction: 'none', background: '#000' })
  // окна интерфейса этого экрана (панели, меню, подписи) — пунктиром поверх сцены: расставлять с их учётом
  const uiBoxes = [...document.querySelectorAll('.ps-panel, .ps2-hints, .ps2-bar, .inv-desc, .ps, .sheet-in, [class*="Sheet"], .list-scene')]
    .filter((el) => !el.closest('#fc'))
    .map((el) => [el, el.getBoundingClientRect()])
    .filter(([, r]) => r.width > 20 && r.height > 12 && r.bottom > 0 && r.top < innerHeight)
  document.body.appendChild(wrap)
  const ui = document.createElement('div')
  Object.assign(ui.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: 1 })
  for (const [el, r] of uiBoxes) {
    const d = document.createElement('div')
    Object.assign(d.style, { position: 'absolute', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, border: '2px dashed rgba(255,224,64,.8)', background: 'rgba(255,224,64,.08)', borderRadius: '4px', color: '#ffe040', font: '11px sans-serif', padding: '2px 4px', overflow: 'hidden' })
    d.textContent = (el.textContent || '').trim().slice(0, 24)
    ui.appendChild(d)
  }
  wrap.appendChild(ui)
  const c = document.createElement('canvas')
  Object.assign(c.style, { width: '100%', height: '100%', display: 'block' })
  wrap.appendChild(c)
  const r = new THREE.WebGLRenderer({ canvas: c, antialias: true })
  r.setPixelRatio(Math.min(1.25, devicePixelRatio)) // полная чёткость ретины вдвое тяжелее, а под редактором игра рисует сцену ещё раз — перетаскивание подтормаживало
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFShadowMap // мягкие VSM-тени — заметная часть кадра; для расстановки хватает обычных
  const cam = new THREE.PerspectiveCamera(55, 1, 0.03, 60)
  const start = window.__fcStart ?? { cam: [1.27, 2.66, 2.13], look: [0.9, 1.37, -0.55], fov: 55.5 }
  const S = { pos: new THREE.Vector3(...start.cam), fov: start.fov, yaw: 0, pitch: 0 }
  const d0 = new THREE.Vector3(...start.look).sub(S.pos).normalize()
  S.yaw = Math.atan2(d0.x, -d0.z)
  S.pitch = Math.asin(d0.y)
  const dir = () => new THREE.Vector3(Math.sin(S.yaw) * Math.cos(S.pitch), Math.sin(S.pitch), -Math.cos(S.yaw) * Math.cos(S.pitch))
  const flat = () => new THREE.Vector3(Math.sin(S.yaw), 0, -Math.cos(S.yaw))
  const right = () => new THREE.Vector3(Math.cos(S.yaw), 0, Math.sin(S.yaw))

  // что двигаем: верхний предмет под пальцем (бильярд — целиком, с вещами на нём); повторное нажатие по выбранному —
  // на уровень глубже (банка на столе); большие группы (стороны комнаты), стены, пол и потолок не выбираются
  const size = new THREE.Vector3()
  // целая комната (модель-комната, сторона, пол со всем) не выбирается — её не утащить случайно вместе со всем
  const big = (o) => new THREE.Box3().setFromObject(o).getSize(size) && (size.x > 2.5 || size.z > 2.5 || size.y > 2.2)
  const chainOf = (hit) => {
    const chain = []
    for (let o = hit; o && o !== scene; o = o.parent) chain.unshift(o)
    // только «предметные» уровни: не огромные и не пустые обёртки с одним ребёнком того же размера
    // у обёртки с одним ребёнком остаётся тот уровень, у которого есть имя (диван 'sofa' → безымянная группа → сетки)
    const wrap1 = (o, i) => o && !o.isMesh && o.children.length === 1 && chain[i + 1] === o.children[0]
    return chain.filter((o, i) => !big(o) && !(wrap1(o, i) && (!o.name || chain[i + 1].name)) && !(wrap1(chain[i - 1], i - 1) && chain[i - 1].name && !o.name && !o.isMesh))
  }
  const moves = (window.__moves = window.__moves ?? new Map())
  // понятное имя выбранного: по словам в имени модели
  const NICE = [[/[\u4e00-\u9fff]|hips|armature|girl|hero/i, 'Девочка'], [/beanbag/i, 'Кресло-мешок'], [/chair|стул/i, 'Стул'], [/carpet|rug/i, 'Ковёр'], [/radiator/i, 'Батарея'], [/lava/i, 'Лава-лампа'], [/lamp|light/i, 'Лампа'], [/tv|television|crt/i, 'Телевизор'], [/playstation|ps1|console/i, 'Приставка'], [/desk|table/i, 'Стол'], [/poster|picture|frame/i, 'Плакат'], [/curtain/i, 'Штора'], [/bed/i, 'Кровать'], [/shelf/i, 'Полка'], [/book/i, 'Книги'], [/window/i, 'Окно'], [/case|game|disc/i, 'Игры'], [/plant|flower/i, 'Растение'], [/rootnode|sketchfab|scene/i, 'Модель целиком']]
  const labelOf = (o) => {
    let l = o.name
    o.traverse((x) => (l ||= x.name || ''))
    return l
  }
  const nice = (label) => (NICE.find(([re]) => re.test(label)) ?? [0, label.replace(/(_low)?(_[A-Za-z]+)?_\d+$/, '').replace(/_/g, ' ') || 'Предмет'])[1]
  // отмена: снимок предмета до каждого перетаскивания или нажатия кнопки
  const history = []
  const snap = (o) => {
    const top = history[history.length - 1]
    if (top && top.o === o && performance.now() - top.t < 600) return (top.t = performance.now())
    history.push({ o, p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone(), t: performance.now() })
  }
  const remember = (o) => {
    if (!moves.has(o)) {
      const wp = o.getWorldPosition(new THREE.Vector3())
      let label = o.name
      o.traverse((m) => (label ||= m.name || (m.material && m.material.name) || ''))
      moves.set(o, { label: label || o.type, from: wp.toArray().map((v) => +v.toFixed(3)), rotY0: +o.rotation.y.toFixed(3), scale0: +o.scale.x.toFixed(3) })
    }
  }
  let sel = null
  ;[...scene.children].filter((o) => o.userData.moverBox).forEach((o) => scene.remove(o)) // рамки от прошлого запуска
  const box = new THREE.Box3Helper(new THREE.Box3(), 0xffe040)
  box.userData.moverBox = true
  box.raycast = () => {} // рамка не ловит нажатий — иначе выбранный не двигается
  box.visible = false
  scene.add(box)
  const ray = new THREE.Raycaster()
  const ndc = (e) => new THREE.Vector2((e.clientX / c.clientWidth) * 2 - 1, -(e.clientY / c.clientHeight) * 2 + 1)
  const hitAt = (e) => {
    ray.setFromCamera(ndc(e), cam)
    // силуэты некупленных (заблокированных) вещей у игры не ловят нажатий (raycast выключен) — здесь включаем на время
    const off = []
    scene.traverse((o) => o.isMesh && o.userData.ghost && o.raycast !== THREE.Mesh.prototype.raycast && (off.push([o, o.raycast]), (o.raycast = THREE.Mesh.prototype.raycast)))
    const hits = ray.intersectObjects(scene.children, true)
    for (const [o, f] of off) o.raycast = f
    for (const h of hits) {
      if (!h.object.visible || h.object === box) continue
      let shown = true
      for (let o = h.object; o; o = o.parent) if (!o.visible) shown = false
      if (!shown) continue
      return chainOf(h.object)
    }
    return []
  }
  // плоскость, по которой едет выбранный: висящий на стене — по стене, остальное — по полу на своей высоте
  const onWall = (o) => Math.abs(o.getWorldPosition(new THREE.Vector3()).z - WALL_Z) < 0.15
  let drag = null
  c.addEventListener('pointerdown', (e) => {
    c.setPointerCapture(e.pointerId)
    const chain = hitAt(e)
    const o = chain.includes(sel) ? sel : chain[0] ?? null
    if (o && o === sel) {
      const wp = o.getWorldPosition(new THREE.Vector3())
      // вывеска/картина (плоская, висит на стене) — едет по плоскости своей стены, повёрнутой как она сама;
      // остальное — по горизонтали на уровне своего основания (на полу — по полу, на столе — по столешнице)
      const flat = /^neon-|poster|sign/i.test(o.name) || (o.isMesh && o.geometry?.type === 'PlaneGeometry')
      const normal = flat ? new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())) : null
      const plane = flat ? new THREE.Plane().setFromNormalAndCoplanarPoint(normal, wp) : onWall(o) ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -wp.z) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -wp.y)
      ray.setFromCamera(ndc(e), cam)
      const p = ray.ray.intersectPlane(plane, new THREE.Vector3())
      drag = { kind: 'obj', plane, last: p, x: e.clientX, y: e.clientY, moved: 0, chain }
      remember(o)
      snap(o)
    } else {
      drag = { kind: 'look', x: e.clientX, y: e.clientY, moved: 0, o, chain }
    }
  })
  c.addEventListener('pointermove', (e) => {
    if (!drag) return
    if (drag.kind === 'look') {
      drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y)
      S.yaw += (e.clientX - drag.x) * 0.004
      S.pitch = Math.max(-1.4, Math.min(1.4, S.pitch - (e.clientY - drag.y) * 0.004))
      drag.x = e.clientX
      drag.y = e.clientY
      return
    }
    drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y)
    drag.x = e.clientX
    drag.y = e.clientY
    if (drag.moved < 6) return // короткое нажатие — не сдвиг
    ray.setFromCamera(ndc(e), cam)
    const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3())
    // луч почти вдоль плоскости — точка уходит в бесконечность: такие точки пропускаем, а шаг ограничиваем
    if (!p || !drag.last || p.distanceTo(cam.position) > 20) return
    const delta = p.clone().sub(drag.last)
    drag.last = p
    delta.clampLength(0, 0.6)
    // сдвиг мира → сдвиг в системе родителя (у сторон комнаты свой масштаб)
    const parentInv = new THREE.Matrix4().copy(sel.parent.matrixWorld).invert()
    const a = sel.getWorldPosition(new THREE.Vector3())
    sel.position.copy(a.add(delta).applyMatrix4(parentInv))
    sel.updateMatrixWorld(true)
  })
  c.addEventListener('pointerup', () => {
    if (drag?.kind === 'look' && drag.moved < 6) sel = drag.o // короткое нажатие — выбрать (или снять выбор)
    if (drag?.kind === 'obj' && drag.moved < 6) sel = drag.chain[drag.chain.indexOf(sel) + 1] ?? drag.chain[0] // по выбранному — глубже, с самого низа — снова целиком
    drag = null
  })
  c.addEventListener('wheel', (e) => {
    e.preventDefault()
    S.pos.addScaledVector(dir(), -e.deltaY * 0.002)
  }, { passive: false })

  const panel = document.createElement('div')
  Object.assign(panel.style, { position: 'absolute', left: '8px', right: '8px', bottom: '8px', background: 'rgba(10,10,30,.88)', color: '#cfe', font: '13px monospace', padding: '8px', borderRadius: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' })
  wrap.appendChild(panel)
  const info = document.createElement('div')
  info.style.width = '100%'
  panel.appendChild(info)
  const btn = (text, f, color = '#2a3a8a') => {
    const b = document.createElement('button')
    b.textContent = text
    Object.assign(b.style, { background: color, color: '#fff', border: '0', borderRadius: '8px', padding: '8px 10px', font: '14px sans-serif' })
    let iv = 0
    const stop = () => clearInterval(iv)
    b.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      e.preventDefault()
      f()
      iv = setInterval(f, 50)
    })
    b.addEventListener('pointerup', stop)
    b.addEventListener('pointerleave', stop)
    panel.appendChild(b)
  }
  const edit = (f) => () => {
    if (!sel) return
    remember(sel)
    snap(sel)
    f(sel)
    sel.updateMatrixWorld(true)
  }
  btn('↶ отменить', () => {
    const h = history.pop()
    if (!h) return
    h.o.position.copy(h.p)
    h.o.rotation.copy(h.r)
    h.o.scale.copy(h.s)
    h.o.updateMatrixWorld(true)
    sel = h.o
  }, '#8a3a3a')
  // выше/ниже — строго по вертикали экрана мира (у вложенных деталей своя ось «вверх» бывает повёрнута набок)
  const lift = (o, d) => {
    const w = o.getWorldPosition(new THREE.Vector3())
    const a = o.parent.worldToLocal(w.clone())
    const b = o.parent.worldToLocal(w.clone().add(new THREE.Vector3(0, d, 0)))
    o.position.add(b.sub(a))
  }
  btn('выше', edit((o) => lift(o, 0.01)), '#7a3a8a')
  btn('ниже', edit((o) => lift(o, -0.01)), '#7a3a8a')
  btn('⟲', edit((o) => (o.rotation.y += 0.03)), '#7a3a8a')
  btn('⟳', edit((o) => (o.rotation.y -= 0.03)), '#7a3a8a')
  btn('больше', edit((o) => o.scale.multiplyScalar(1.01)), '#7a3a8a')
  btn('меньше', edit((o) => o.scale.multiplyScalar(1 / 1.01)), '#7a3a8a')
  const st = 0.03
  btn('кам ↑', () => S.pos.addScaledVector(flat(), st))
  btn('кам ↓', () => S.pos.addScaledVector(flat(), -st))
  btn('кам ←', () => S.pos.addScaledVector(right(), -st))
  btn('кам →', () => S.pos.addScaledVector(right(), st))
  btn('кам выше', () => (S.pos.y += st))
  btn('кам ниже', () => (S.pos.y -= st))
  btn('угол +', () => (S.fov = Math.min(90, S.fov + 0.5))) // шире обзор
  btn('угол −', () => (S.fov = Math.max(15, S.fov - 0.5))) // уже обзор
  // качание, как в игре (то же, что в freecam.js): «дыхание» и наклон за курсором / телефоном; в __fc — ровный кадр
  const sway = { on: false, tx: 0, ty: 0, x: 0, y: 0 }
  const swayBtn = document.createElement('button')
  Object.assign(swayBtn.style, { background: '#5a2a8a', color: '#fff', border: '0', borderRadius: '8px', padding: '8px 10px', font: '14px sans-serif' })
  const swayText = () => (swayBtn.textContent = sway.on ? 'качание: вкл' : 'качание: выкл')
  swayText()
  swayBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    e.preventDefault()
    sway.on = !sway.on
    swayText()
  })
  panel.appendChild(swayBtn)
  wrap.addEventListener('pointermove', (e) => {
    sway.tx = (e.clientX / innerWidth) * 2 - 1
    sway.ty = (e.clientY / innerHeight) * 2 - 1
  })
  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || e.beta == null) return
    sway.tx = Math.max(-1, Math.min(1, e.gamma / 25))
    sway.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25))
  })
  // путь пролёта: «＋ точка» запоминает текущий кадр (камера и взгляд), «▶ пролёт» пролетает одной гладкой кривой
  // (Безье, как киношная камера) с ровной скоростью, как в игре. Точки — примерная траектория: их сглаживает smoothPath. Точки — в
  // window.__fcPath; начало и конец (готовые виды) — window.__fcPathFrom/To; сглаженные опорные точки для игры —
  // window.__fcPathSmooth ({ cam, look } без начала и конца: в игре это via и lookVia)
  const path = (window.__fcPath = window.__fcPath ?? [])
  // кривая Безье любой степени по опорам (в игре — так же)
  const bezier = (P) => {
    const c = new THREE.Curve()
    c.getPoint = (t, out = new THREE.Vector3()) => {
      const n = P.length - 1
      out.set(0, 0, 0)
      let k = 1
      for (let i = 0; i <= n; i++) {
        out.addScaledVector(P[i], k * Math.pow(1 - t, n - i) * Math.pow(t, i))
        k = (k * (n - i)) / (i + 1)
      }
      return out
    }
    return c
  }
  const smoothPath = (pts) => {
    const V3 = (a) => new THREE.Vector3(...a)
    // на одном месте дважды (поворот на месте) — одна точка, взгляд посередине: иначе камера встаёт
    const d = []
    for (const p of pts) {
      const top = d[d.length - 1]
      if (top && top.cam.distanceTo(V3(p.cam)) < 0.05) top.look.lerp(V3(p.look), 0.5)
      else d.push({ cam: V3(p.cam), look: V3(p.look), fov: p.fov })
    }
    // три прохода сглаживания (1-2-1), начало и конец на месте: дрожь руки уходит
    for (let k = 0; k < 3; k++) {
      const o = d.map((p) => ({ cam: p.cam.clone(), look: p.look.clone() }))
      for (let i = 1; i < d.length - 1; i++)
        for (const key of ['cam', 'look']) d[i][key].copy(o[i - 1][key]).addScaledVector(o[i][key], 2).add(o[i + 1][key]).multiplyScalar(0.25)
    }
    // редко: опорные точки не ближе 1,1 м друг к другу и 0,6 м к концу
    const keep = [d[0]]
    for (const p of d.slice(1, -1)) if (p.cam.distanceTo(keep[keep.length - 1].cam) >= 1.1 && p.cam.distanceTo(d[d.length - 1].cam) >= 0.6) keep.push(p)
    if (d.length > 1) keep.push(d[d.length - 1])
    return keep
  }
  let play = null
  btn('＋ точка', () => {
    const f = window.__fc
    const prev = path[path.length - 1]
    if (prev && prev.cam.join() === f.cam.join() && prev.look.join() === f.look.join()) return // зажатая кнопка не плодит точки
    path.push({ cam: f.cam, look: f.look, fov: f.fov })
  }, '#1f7a4a')
  btn('− точка', () => {
    if (!play) path.pop()
  }, '#1f7a4a')
  btn('▶ пролёт', () => {
    if (play) return
    const pts = smoothPath([window.__fcPathFrom, ...path, window.__fcPathTo].filter(Boolean))
    if (pts.length < 2) return
    const r3 = (v) => v.toArray().map((x) => +x.toFixed(3))
    window.__fcPathSmooth = pts.slice(1, -1).map((p) => ({ cam: r3(p.cam), look: r3(p.look) }))
    // одна гладкая кривая (Безье), как ход киношной камеры: точки её только тянут, излома нигде нет
    const pos = bezier(pts.map((p) => p.cam))
    const look = bezier(pts.map((p) => p.look))
    play = { t0: performance.now(), dur: Math.max(1300, (pos.getLength() / 4) * 1000), pos, look, fov: pts.map((p) => p.fov ?? S.fov), back: { pos: S.pos.clone(), yaw: S.yaw, pitch: S.pitch, fov: S.fov } }
  }, '#1f7a4a')
  let last = performance.now()
  const keys = {}
  window.addEventListener('keydown', (e) => (keys[e.key.toLowerCase()] = 1))
  window.addEventListener('keyup', (e) => (keys[e.key.toLowerCase()] = 0))
  const f2 = (v) => v.toFixed(2)
  const loop = () => {
    if (!document.getElementById('fc')) {
      scene.remove(box)
      return
    }
    requestAnimationFrame(loop)
    if (keys.w) S.pos.addScaledVector(flat(), 0.02)
    if (keys.s) S.pos.addScaledVector(flat(), -0.02)
    if (keys.a) S.pos.addScaledVector(right(), -0.02)
    if (keys.d) S.pos.addScaledVector(right(), 0.02)
    if (keys.q) S.pos.y -= 0.02
    if (keys.e) S.pos.y += 0.02
    const w = c.clientWidth
    const h = c.clientHeight
    if (c.width !== Math.round(w * r.getPixelRatio())) r.setSize(w, h, false)
    cam.aspect = w / h
    cam.fov = S.fov
    cam.updateProjectionMatrix()
    cam.position.copy(S.pos)
    cam.lookAt(S.pos.clone().addScaledVector(dir(), 3))
    if (play) {
      // разгон и торможение — как у перелётов игры
      const p = Math.min(1, (performance.now() - play.t0) / play.dur)
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
      const u = play.pos.getUtoTmapping(e, 0) // ровная скорость по длине пути; взгляд — в том же месте пути
      cam.position.copy(play.pos.getPoint(u))
      cam.lookAt(play.look.getPoint(u))
      const i = u * (play.fov.length - 1)
      cam.fov = play.fov[Math.floor(i)] + (play.fov[Math.ceil(i)] - play.fov[Math.floor(i)]) * (i % 1)
      cam.updateProjectionMatrix()
      if (p >= 1) play = null // после пролёта — снова свой кадр
    }
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (sway.on && !play) {
      const t = now / 1000
      const k = 1 - Math.exp(-dt * 3)
      sway.x += (sway.tx - sway.x) * k
      sway.y += (sway.ty - sway.y) * k
      const par = window.__parallax ?? 0.12
      cam.position.x += Math.sin(t * 0.25) * 0.012
      cam.position.y += Math.sin(t * 0.33 + 1) * 0.008
      const fw = new THREE.Vector3()
      cam.getWorldDirection(fw)
      const rt = new THREE.Vector3().crossVectors(fw, cam.up).normalize()
      cam.position.addScaledVector(rt, sway.x * par).addScaledVector(cam.up, -sway.y * par * 0.6)
      cam.lookAt(S.pos.clone().addScaledVector(dir(), 3))
    }
    // ракурс — наружу, чтобы его можно было перенести в код (cam, look — в мировых координатах, fov — вертикальный угол)
    window.__fc = { cam: S.pos.toArray().map((v) => +v.toFixed(3)), look: S.pos.clone().addScaledVector(dir(), 3).toArray().map((v) => +v.toFixed(3)), fov: +S.fov.toFixed(1), aspect: +(w / h).toFixed(3) }
    box.visible = !!sel
    if (sel) box.box.setFromObject(sel)
    r.render(scene, cam)
    if (sel) {
      const wp = sel.getWorldPosition(new THREE.Vector3())
      const m = moves.get(sel)
      info.innerHTML = `<b style="font:16px sans-serif;color:#ffe040">Выбрано: ${nice(m?.label ?? labelOf(sel))}</b> · ${f2(wp.x)} ${f2(wp.y)} ${f2(wp.z)} — тяните, чтобы передвинуть; кнопки — высота, поворот, размер; «↶ отменить» — вернуть последнее`
    } else if (path.length || window.__fcPathTo) info.textContent = `путь пролёта: точек ${path.length} — встаньте в кадр и «＋ точка», «▶ пролёт» — посмотреть · камера ${f2(S.pos.x)} ${f2(S.pos.y)} ${f2(S.pos.z)}`
    else info.textContent = `нажмите на предмет, чтобы выбрать; тяните пустое место — смотреть вокруг, колесо — ближе/дальше, «угол ±» — обзор · камера ${f2(S.pos.x)} ${f2(S.pos.y)} ${f2(S.pos.z)}, угол ${S.fov.toFixed(1)}° · изменено: ${moves.size}`
    window.__movesOut = [...moves].map(([o, m]) => ({ ...m, to: o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)), local: o.position.toArray().map((v) => +v.toFixed(3)), rotY: +o.rotation.y.toFixed(3), scale: +o.scale.x.toFixed(3), uuid: o.uuid }))
  }
  loop()
})()
