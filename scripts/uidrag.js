// Расстановка окон интерфейса в превью (только разработка): элементы с data-ui тянутся пальцем или мышью,
// кнопки «шире / уже» меняют ширину выбранного. Сдвиг держит таблица стилей по data-ui — переживает перерисовку React.
// Итог — window.__uiOut: { имя: { dx, dy, width, left, top } } (px; left/top/width — рамка на экране).
// Вставить в страницу с открытым экраном; убрать — window.__uiDrag.stop().
;(() => {
  window.__uiDrag?.stop()
  const st = {} // имя → { dx, dy, w }
  let sel = null
  const css = document.createElement('style')
  document.head.appendChild(css)
  const paint = () => {
    css.textContent =
      '[data-ui]{outline:2px dashed #ffe040!important;outline-offset:2px}' +
      Object.entries(st)
        .map(([n, s]) => `[data-ui="${n}"]{translate:${s.dx}px ${s.dy}px!important;${s.w ? `width:${s.w}px!important;max-width:none!important;` : ''}${n === sel ? 'outline-color:#40ff80!important;' : ''}}`)
        .join('')
    const out = {}
    for (const el of document.querySelectorAll('[data-ui]')) {
      const r = el.getBoundingClientRect(), s = st[el.dataset.ui] ?? { dx: 0, dy: 0 }
      out[el.dataset.ui] = { dx: s.dx, dy: s.dy, width: Math.round(r.width), left: Math.round(r.left), top: Math.round(r.top) }
    }
    window.__uiOut = { view: [innerWidth, innerHeight], ...out }
  }
  const box = document.createElement('div')
  Object.assign(box.style, { position: 'fixed', right: '8px', top: '45%', zIndex: 100000, display: 'flex', flexDirection: 'column', gap: '6px', font: '13px sans-serif' })
  const btn = (label, fn) => {
    const b = document.createElement('button')
    b.textContent = label
    Object.assign(b.style, { padding: '8px 10px', background: '#ffe040', color: '#000', border: '0', borderRadius: '6px', fontWeight: 'bold' })
    b.onclick = fn
    box.appendChild(b)
  }
  const widen = (k) => {
    if (!sel) return
    const el = document.querySelector(`[data-ui="${sel}"]`)
    st[sel].w = Math.round((st[sel].w ?? el.getBoundingClientRect().width) + k)
    paint()
  }
  btn('шире', () => widen(12))
  btn('уже', () => widen(-12))
  document.body.appendChild(box)
  let drag = null
  const down = (e) => {
    const el = e.target.closest?.('[data-ui]')
    if (!el || e.target.closest('input, textarea')) return
    sel = el.dataset.ui
    st[sel] ??= { dx: 0, dy: 0 }
    drag = { x: e.clientX, y: e.clientY, dx: st[sel].dx, dy: st[sel].dy }
    e.preventDefault()
    e.stopPropagation()
    paint()
  }
  const move = (e) => {
    if (!drag) return
    st[sel].dx = Math.round(drag.dx + e.clientX - drag.x)
    st[sel].dy = Math.round(drag.dy + e.clientY - drag.y)
    paint()
    e.stopPropagation()
  }
  const up = (e) => {
    if (drag) e.stopPropagation()
    drag = null
  }
  // нажатия внутри окон (портреты, кнопки) на время расстановки не срабатывают
  const click = (e) => {
    if (e.target.closest?.('[data-ui]') && !e.target.closest('input, textarea')) (e.stopPropagation(), e.preventDefault())
  }
  window.addEventListener('pointerdown', down, true)
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('click', click, true)
  paint()
  window.__uiDrag = {
    stop: () => (window.removeEventListener('pointerdown', down, true), window.removeEventListener('pointermove', move, true), window.removeEventListener('pointerup', up, true), window.removeEventListener('click', click, true), box.remove(), css.remove()),
  }
})()
