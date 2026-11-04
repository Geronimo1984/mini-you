import { useEffect, useRef, useState } from 'react'
import { dayKey } from '../lib/date'
import { DISCS, playCap, playReward } from '../lib/game'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { Hints, Pad, type PadKey } from './Pad'
import { sfx } from './sfx'
import { TOYS } from '../scenes/rooms/decorBus'

// Мини-игры на PolyStation: ритм ✕○△□, ловец перекусов, сонный барашек, память дисков, кран с игрушками. Свои, простые, на пару минут.
// За партию — немного монет (дневной потолок playCap в lib/game) и рекорд. Автомат в комнате открывает сразу свою игру.

export type GameId = 'rhythm' | 'catch' | 'sheep' | 'memory' | 'claw' | 'dance' | 'cake'
const GAMES: { id: GameId; title: string; hint: string }[] = [
  { id: 'rhythm', title: 'Ритм ✕○△□', hint: 'Жми кнопку, когда значок дойдёт до линии' },
  { id: 'catch', title: 'Ловец перекусов', hint: 'Лови перекусы, уворачивайся от сигарет и пива' },
  { id: 'sheep', title: 'Сонный барашек', hint: 'Нажимай — барашек прыгает через забор' },
  { id: 'memory', title: 'Память дисков', hint: 'Найди пары одинаковых дисков' },
  { id: 'claw', title: 'Кран с игрушками', hint: 'Подведи клешню, хватай игрушку и донеси до лотка' },
  { id: 'dance', title: 'Танцевальный коврик', hint: 'Наступай на стрелку, когда она дойдёт до своей метки' },
  { id: 'cake', title: 'Торт по заказу', hint: 'Собери на ленте торт, как в заказе: корж, мороженое, украшение' },
]

type End = (score: number, coins: number) => void

const PAD_C: Record<PadKey, string> = { x: '#9aa6ff', o: '#ff5a5a', tri: '#3fd08a', sq: '#ff7ac8' }

/** Холст во весь родитель с учётом плотности пикселей; кадр рисует draw(ctx, w, h, dt). */
function useLoop(ref: React.RefObject<HTMLCanvasElement | null>, frame: (c: CanvasRenderingContext2D, w: number, h: number, dt: number) => boolean | void) {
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

function glyph(c: CanvasRenderingContext2D, k: PadKey, x: number, y: number, r: number, fill: boolean) {
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = fill ? '#2c2c34' : 'rgba(255,255,255,0.04)'
  c.fill()
  c.lineWidth = fill ? 2 : 1.5
  c.strokeStyle = fill ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.18)'
  c.stroke()
  c.strokeStyle = PAD_C[k]
  c.lineWidth = r * 0.16
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const s = r * 0.42
  c.beginPath()
  if (k === 'x') {
    c.moveTo(x - s, y - s)
    c.lineTo(x + s, y + s)
    c.moveTo(x + s, y - s)
    c.lineTo(x - s, y + s)
  } else if (k === 'o') c.arc(x, y, s, 0, Math.PI * 2)
  else if (k === 'tri') {
    c.moveTo(x, y - s * 1.1)
    c.lineTo(x + s * 1.05, y + s * 0.8)
    c.lineTo(x - s * 1.05, y + s * 0.8)
    c.closePath()
  } else c.rect(x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7)
  if (fill) c.shadowColor = PAD_C[k]
  if (fill) c.shadowBlur = 10
  c.stroke()
  c.restore()
}

/* ---------- ритм ✕○△□ ---------- */

const LANES: PadKey[] = ['tri', 'o', 'x', 'sq']
const LANE_NOTE = [523, 659, 784, 880]

function Rhythm({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const g = useRef<{ notes: { t: number; lane: number; hit: boolean; gone: boolean }[]; start: number; score: number; combo: number; beat: number; fb: [string, string, number] | null; flash: number[]; lastB: number } | null>(null)
  const [hud, setHud] = useState({ score: 0, combo: 0 })
  if (!g.current) {
    // мелодия на 48 долей: полудоли, к концу гуще; две ноты на одно время не ставятся
    const bpm = 104
    const beat = 60 / bpm
    const notes = []
    for (let i = 4; i < 96; i++) {
      const p = 0.32 + (i / 96) * 0.3
      if (i % 2 === 1 && Math.random() > p * 0.7) continue
      if (Math.random() > p + 0.25) continue
      notes.push({ t: (i * beat) / 2, lane: Math.floor(Math.random() * 4), hit: false, gone: false })
    }
    g.current = { notes, start: performance.now() / 1000 + 1.2, score: 0, combo: 0, beat, fb: null, flash: [0, 0, 0, 0], lastB: -1 }
  }
  const FALL = 1.6
  const press = (lane: number) => {
    const s = g.current!
    const now = performance.now() / 1000 - s.start
    s.flash[lane] = 0.15
    let best: (typeof s.notes)[number] | null = null
    for (const n of s.notes) if (!n.hit && !n.gone && n.lane === lane && Math.abs(n.t - now) < 0.2 && (!best || Math.abs(n.t - now) < Math.abs(best.t - now))) best = n
    if (!best) {
      s.combo = 0
      s.fb = [t('МИМО'), '#ff6a6a', 0.5]
      sfx.blip(180, 0.08, 'square', 0.04)
      return
    }
    best.hit = true
    const d = Math.abs(best.t - now)
    s.combo++
    const mul = Math.min(4, 1 + Math.floor(s.combo / 8))
    s.score += (d < 0.08 ? 100 : 50) * mul
    s.fb = d < 0.08 ? [t('ОТЛИЧНО'), '#8ec0ff', 0.5] : [t('ХОРОШО'), '#3fd08a', 0.5]
    sfx.blip(LANE_NOTE[lane], 0.16)
    setHud({ score: s.score, combo: s.combo })
  }
  useEffect(() => {
    const keys: Record<string, number> = { ArrowLeft: 0, ArrowUp: 1, ArrowDown: 2, ArrowRight: 3, d: 0, f: 1, j: 2, k: 3, '1': 0, '2': 1, '3': 2, '4': 3 }
    const on = (e: KeyboardEvent) => {
      if (e.repeat || keys[e.key] === undefined) return
      e.preventDefault()
      press(keys[e.key])
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  useLoop(cv, (c, w, h, dt) => {
    const s = g.current!
    const now = performance.now() / 1000 - s.start
    // бас на каждую долю
    const b = Math.floor(now / s.beat)
    if (now >= 0 && b !== s.lastB) {
      s.lastB = b
      if (b <= 48) sfx.blip(b % 4 === 0 ? 110 : 82, 0.14, 'sine', 0.07)
    }
    c.clearRect(0, 0, w, h)
    const lw = Math.min(90, w / 4.4)
    const x0 = w / 2 - lw * 2
    const hitY = h * 0.82
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? 'rgba(106,168,255,0.05)' : 'rgba(106,168,255,0.09)'
      c.fillRect(x0 + i * lw, 0, lw, h)
      if (s.flash[i] > 0) {
        c.fillStyle = `rgba(142,192,255,${s.flash[i] * 2})`
        c.fillRect(x0 + i * lw, 0, lw, h)
        s.flash[i] -= dt
      }
      glyph(c, LANES[i], x0 + i * lw + lw / 2, hitY, lw * 0.36, false)
    }
    c.strokeStyle = 'rgba(191,212,255,0.5)'
    c.beginPath()
    c.moveTo(x0, hitY)
    c.lineTo(x0 + lw * 4, hitY)
    c.stroke()
    for (const n of s.notes) {
      if (n.hit || n.gone) continue
      const dtn = n.t - now
      if (dtn < -0.2) {
        n.gone = true
        s.combo = 0
        s.fb = [t('МИМО'), '#ff6a6a', 0.5]
        setHud({ score: s.score, combo: 0 })
        continue
      }
      if (dtn > FALL) continue
      const y = hitY - (dtn / FALL) * hitY
      glyph(c, LANES[n.lane], x0 + n.lane * lw + lw / 2, y, lw * 0.34, true)
    }
    if (s.fb && s.fb[2] > 0) {
      c.globalAlpha = Math.min(1, s.fb[2] * 3)
      c.fillStyle = s.fb[1]
      c.font = '700 22px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(s.fb[0], w / 2, hitY - 70 - (0.5 - s.fb[2]) * 30)
      c.globalAlpha = 1
      s.fb[2] -= dt
    }
    if (now < 0) {
      c.fillStyle = '#bfd4ff'
      c.font = '700 40px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(String(Math.ceil(-now)), w / 2, h * 0.4)
    }
    const last = s.notes[s.notes.length - 1]?.t ?? 0
    if (now > last + 1.2) {
      onEnd(s.score, s.score / 250)
      return false
    }
  })
  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Очки')}: {hud.score}</span>
        <span className="text-[#9aa6c8]">{hud.combo > 1 ? t('Серия ×{0}', hud.combo) : ''}</span>
      </div>
      <canvas ref={cv} className="w-full flex-1 touch-none" />
      <div className="flex justify-center gap-2 px-2 pb-1">
        {LANES.map((k, i) => (
          <button
            key={k}
            className="flex h-[68px] max-w-[90px] flex-1 items-center justify-center rounded-xl border border-[#6aa8ff]/25 bg-[#10162a] active:bg-[#22305a]"
            onPointerDown={(e) => (e.preventDefault(), press(i))}
            aria-label={k}
          >
            <Pad k={k} size={40} />
          </button>
        ))}
      </div>
    </>
  )
}

/* ---------- танцевальный коврик ---------- */

// как на танцевальных автоматах 2000-х: цветные стрелки ← ↓ ↑ → поднимаются снизу к меткам наверху, под бит;
// внизу — сам коврик 3×3, наступаешь (жмёшь) на стрелку, когда она совпала с меткой. Стрелки клавиатуры тоже работают.
const ARROWS = [
  { rot: -Math.PI / 2, col: '#ff5ab4', key: 'ArrowLeft' }, // ←
  { rot: Math.PI, col: '#3fd0ff', key: 'ArrowDown' }, // ↓
  { rot: 0, col: '#5aff9a', key: 'ArrowUp' }, // ↑
  { rot: Math.PI / 2, col: '#ffd84a', key: 'ArrowRight' }, // →
]
const DANCE_NOTE = [392, 523, 659, 784]

function arrow(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, col: string, fill: boolean) {
  c.save()
  c.translate(x, y)
  c.rotate(rot)
  c.beginPath()
  c.moveTo(0, -r)
  c.lineTo(r * 0.95, 0)
  c.lineTo(r * 0.38, 0)
  c.lineTo(r * 0.38, r)
  c.lineTo(-r * 0.38, r)
  c.lineTo(-r * 0.38, 0)
  c.lineTo(-r * 0.95, 0)
  c.closePath()
  c.lineJoin = 'round'
  if (fill) {
    const g = c.createLinearGradient(0, -r, 0, r)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.35, col)
    g.addColorStop(1, col)
    c.fillStyle = g
    c.shadowColor = col
    c.shadowBlur = 14
    c.fill()
    c.shadowBlur = 0
    c.lineWidth = 3
    c.strokeStyle = 'rgba(255,255,255,0.85)'
    c.stroke()
  } else {
    c.lineWidth = 4
    c.strokeStyle = 'rgba(191,212,255,0.55)'
    c.stroke()
  }
  c.restore()
}

function Dance({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const g = useRef<{ notes: { t: number; lane: number; hit: boolean; gone: boolean }[]; start: number; score: number; combo: number; beat: number; fb: [string, string, number] | null; flash: number[]; lastB: number; bounce: number } | null>(null)
  const [hud, setHud] = useState({ score: 0, combo: 0 })
  const [lit, setLit] = useState(-1)
  if (!g.current) {
    // танец на 64 доли: сначала по долям, к середине — полудоли и «прыжки» (две стрелки сразу)
    const bpm = 112
    const beat = 60 / bpm
    const notes: { t: number; lane: number; hit: boolean; gone: boolean }[] = []
    let prev = 0
    for (let i = 8; i < 128; i++) {
      const dense = i > 48
      if (i % 2 === 1 && (!dense || Math.random() > 0.35)) continue
      if (Math.random() > (dense ? 0.85 : 0.7)) continue
      let lane = Math.floor(Math.random() * 4)
      if (lane === prev && Math.random() > 0.4) lane = (lane + 1 + Math.floor(Math.random() * 3)) % 4 // реже одна и та же нога подряд
      prev = lane
      notes.push({ t: (i * beat) / 2, lane, hit: false, gone: false })
      if (dense && i % 8 === 0) notes.push({ t: (i * beat) / 2, lane: (lane + 2) % 4, hit: false, gone: false }) // прыжок
    }
    g.current = { notes, start: performance.now() / 1000 + 1.6, score: 0, combo: 0, beat, fb: null, flash: [0, 0, 0, 0], lastB: -1, bounce: 0 }
  }
  const RISE = 1.7
  const press = (lane: number) => {
    const s = g.current!
    const now = performance.now() / 1000 - s.start
    s.flash[lane] = 0.18
    setLit(lane)
    setTimeout(() => setLit((l) => (l === lane ? -1 : l)), 120)
    let best: (typeof s.notes)[number] | null = null
    for (const n of s.notes) if (!n.hit && !n.gone && n.lane === lane && Math.abs(n.t - now) < 0.2 && (!best || Math.abs(n.t - now) < Math.abs(best.t - now))) best = n
    if (!best) {
      s.combo = 0
      s.fb = [t('МИМО'), '#ff6a6a', 0.5]
      sfx.blip(180, 0.08, 'square', 0.04)
      return
    }
    best.hit = true
    const d = Math.abs(best.t - now)
    s.combo++
    const mul = Math.min(4, 1 + Math.floor(s.combo / 10))
    s.score += (d < 0.06 ? 120 : d < 0.12 ? 80 : 40) * mul
    s.fb = d < 0.06 ? [t('ИДЕАЛЬНО'), '#ffd84a', 0.5] : d < 0.12 ? [t('ОТЛИЧНО'), '#8ec0ff', 0.5] : [t('ХОРОШО'), '#3fd08a', 0.5]
    sfx.blip(DANCE_NOTE[lane], 0.14)
    setHud({ score: s.score, combo: s.combo })
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const lane = ARROWS.findIndex((a) => a.key === e.key)
      if (e.repeat || lane < 0) return
      e.preventDefault()
      press(lane)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  useLoop(cv, (c, w, h, dt) => {
    const s = g.current!
    const now = performance.now() / 1000 - s.start
    // бит: бочка на долю, хэт между
    const b = Math.floor(now / (s.beat / 2))
    if (now >= 0 && b !== s.lastB) {
      s.lastB = b
      if (b <= 128) {
        if (b % 2 === 0) sfx.blip(b % 8 === 0 ? 98 : 73, 0.12, 'sine', 0.08)
        else sfx.blip(2400, 0.02, 'square', 0.015)
        if (b % 2 === 0) s.bounce = 1
      }
    }
    s.bounce = Math.max(0, s.bounce - dt * 4)
    c.clearRect(0, 0, w, h)
    // фон: сцена с прожекторами, пульсирует в такт
    const bg = c.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#1a0a3a')
    bg.addColorStop(1, '#3a0a4a')
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = `rgba(${i % 2 ? '255,90,180' : '63,208,255'},${0.05 + s.bounce * 0.06})`
      c.beginPath()
      const x = (i + 0.5) * (w / 6)
      c.moveTo(x, 0)
      c.lineTo(x - 60 + Math.sin(now + i) * 40, h)
      c.lineTo(x + 60 + Math.sin(now + i) * 40, h)
      c.fill()
    }
    const lw = Math.min(84, w / 4.6)
    const x0 = w / 2 - lw * 2
    const hitY = h * 0.16
    for (let i = 0; i < 4; i++) {
      const x = x0 + i * lw + lw / 2
      if (s.flash[i] > 0) {
        c.fillStyle = ARROWS[i].col + '55'
        c.fillRect(x0 + i * lw, 0, lw, h)
        s.flash[i] -= dt
      }
      arrow(c, x, hitY, lw * 0.36 * (1 + s.bounce * 0.08), ARROWS[i].rot, ARROWS[i].col, false)
    }
    for (const n of s.notes) {
      if (n.hit || n.gone) continue
      const dtn = n.t - now
      if (dtn < -0.2) {
        n.gone = true
        s.combo = 0
        s.fb = [t('МИМО'), '#ff6a6a', 0.5]
        setHud({ score: s.score, combo: 0 })
        continue
      }
      if (dtn > RISE) continue
      const y = hitY + (dtn / RISE) * (h - hitY + 40)
      const a = ARROWS[n.lane]
      arrow(c, x0 + n.lane * lw + lw / 2, y, lw * 0.36, a.rot, a.col, true)
    }
    if (s.fb && s.fb[2] > 0) {
      c.globalAlpha = Math.min(1, s.fb[2] * 3)
      c.fillStyle = s.fb[1]
      c.font = '700 26px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(s.fb[0], w / 2, h * 0.42 - (0.5 - s.fb[2]) * 30)
      c.globalAlpha = 1
      s.fb[2] -= dt
    }
    if (now < 0) {
      c.fillStyle = '#ffd84a'
      c.font = '700 44px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(String(Math.ceil(-now)), w / 2, h * 0.5)
    }
    const last = s.notes[s.notes.length - 1]?.t ?? 0
    if (now > last + 1.2) {
      onEnd(s.score, s.score / 300)
      return false
    }
  })
  // коврик 3×3: стрелки — крестом, углы пустые, середина — звезда, как на настоящем
  const cell = (lane: number | null, key: string) =>
    lane === null ? (
      <div key={key} className="aspect-square rounded-lg bg-[#1a1030]" />
    ) : (
      <button
        key={key}
        className="flex aspect-square items-center justify-center rounded-lg border-2 transition-transform"
        style={{ borderColor: ARROWS[lane].col, background: lit === lane ? ARROWS[lane].col + '66' : '#140c2a', transform: lit === lane ? 'scale(0.94)' : undefined }}
        onPointerDown={(e) => (e.preventDefault(), press(lane))}
        aria-label={ARROWS[lane].key}
      >
        <svg viewBox="-12 -12 24 24" width="62%" height="62%" style={{ transform: `rotate(${ARROWS[lane].rot}rad)` }}>
          <path d="M0 -11 L10.5 0 L4.2 0 L4.2 11 L-4.2 11 L-4.2 0 L-10.5 0 Z" fill={ARROWS[lane].col} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </button>
    )
  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Очки')}: {hud.score}</span>
        <span className="text-[#ffd84a]">{hud.combo > 1 ? t('Серия ×{0}', hud.combo) : ''}</span>
      </div>
      <canvas ref={cv} className="w-full flex-1 touch-none" />
      <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-1.5 px-3 pb-2 pt-2">
        {[cell(null, 'a'), cell(2, 'up'), cell(null, 'b'), cell(0, 'l'), <div key="c" className="flex aspect-square items-center justify-center rounded-lg bg-[#1a1030] text-[26px] text-[#ffd84a]">★</div>, cell(3, 'r'), cell(null, 'd'), cell(1, 'dn'), cell(null, 'e')]}
      </div>
    </>
  )
}

/* ---------- ловец перекусов ---------- */

// падают наши же 3D-перекусы с полок магазина (снимки моделей, отрисованные один раз), уворачиваться — от сигарет
// и пива из комнаты вредных привычек
const GOOD = ['food/doritos.glb', 'food/cheetos.glb', 'food/pringles.glb', 'food/oreo.glb', 'food/poptarts.glb', 'food/cupnoodles.glb', 'food/surge.glb', 'store2/snickers.glb', 'store2/icecream.glb', 'food/twinkies.glb']
const BAD = ['cigarettes.glb', 'beer_cans.glb']
const shots = new Map<string, Promise<Record<string, HTMLCanvasElement>>>()
const snackShots = () => modelShots([...GOOD, ...BAD])

/** Снимки моделей: каждая модель — один раз в картинку 160×160 (свет сбоку, поворот в три четверти). */
function modelShots(files: string[]) {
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
    return out
  })())
  return shots.get(key)!
}

/** Фон ловли: стена магазина 90-х — стеллажи, плотно заставленные теми же 3D-перекусами, чуть размыты и притушены,
 *  чтобы падающие пачки читались поверх. Рисуется один раз под размер игры. */
function shelfWall(w: number, h: number, pics: Record<string, HTMLCanvasElement>) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const cv = document.createElement('canvas')
  cv.width = Math.round(w * dpr)
  cv.height = Math.round(h * dpr)
  const c = cv.getContext('2d')!
  c.scale(dpr, dpr)
  const wall = c.createLinearGradient(0, 0, 0, h)
  wall.addColorStop(0, '#2a1d4e')
  wall.addColorStop(1, '#140f2a')
  c.fillStyle = wall
  c.fillRect(0, 0, w, h)
  const snacks = GOOD.filter((f) => pics[f])
  const row = 96
  c.filter = 'blur(3px)'
  for (let y = 40, r = 0; y < h + row; y += row, r++) {
    // задняя стенка полки, товары, кромка полки с ценниками
    c.fillStyle = '#1c1636'
    c.fillRect(0, y - row + 18, w, row - 18)
    for (let x = -20 + (r % 2) * 26, i = r * 3; x < w + 40; x += 50, i++) {
      const pic = pics[snacks[i % snacks.length]]
      c.drawImage(pic, x, y - 74, 72, 72)
    }
    c.fillStyle = '#c8ccd8'
    c.fillRect(0, y, w, 6)
    c.fillStyle = '#8a8ea0'
    c.fillRect(0, y + 6, w, 4)
    for (let x = 18; x < w; x += 50) {
      c.fillStyle = r % 2 ? '#ffd86a' : '#ff7ac8'
      c.fillRect(x, y + 1, 16, 4)
    }
  }
  c.filter = 'none'
  // притушить: игра поверх должна читаться, к низу темнее (там поднос)
  const dim = c.createLinearGradient(0, 0, 0, h)
  dim.addColorStop(0, 'rgba(10,8,24,0.66)')
  dim.addColorStop(1, 'rgba(10,8,24,0.84)')
  c.fillStyle = dim
  c.fillRect(0, 0, w, h)
  return cv
}

function Catcher({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const g = useRef({ x: 0.5, tx: 0.5, items: [] as { x: number; y: number; v: number; e: string; good: boolean; rot: number }[], spawn: 0, time: 0, score: 0, lives: 3, keys: 0, pop: [] as { x: number; y: number; s: string; a: number }[] })
  const [hud, setHud] = useState({ score: 0, lives: 3 })
  const pics = useRef<Record<string, HTMLCanvasElement> | null>(null)
  const bg = useRef<HTMLCanvasElement | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void snackShots().then((p) => ((pics.current = p), setReady(true)))
  }, [])
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') g.current.keys = -1
      if (e.key === 'ArrowRight') g.current.keys = 1
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') g.current.keys = 0
    }
    window.addEventListener('keydown', dn)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', dn)
      window.removeEventListener('keyup', up)
    }
  }, [])
  const aim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    g.current.tx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
  }
  useLoop(cv, (c, w, h, dt) => {
    const s = g.current
    if (!pics.current) return // снимки моделей ещё готовятся
    s.time += dt
    if (s.keys) s.tx = Math.min(1, Math.max(0, s.tx + s.keys * dt * 1.2))
    s.x += (s.tx - s.x) * Math.min(1, dt * 14)
    // чем дольше, тем чаще и быстрее
    s.spawn -= dt
    if (s.spawn <= 0) {
      s.spawn = Math.max(0.38, 0.95 - s.time * 0.012)
      const good = Math.random() > Math.min(0.38, 0.18 + s.time * 0.004)
      const pool = (good ? GOOD : BAD).filter((f) => pics.current![f])
      if (!pool.length) return
      s.items.push({ x: 0.1 + Math.random() * 0.8, y: -60, v: 150 + s.time * 3 + Math.random() * 60, e: pool[Math.floor(Math.random() * pool.length)], good, rot: (Math.random() - 0.5) * 2 })
    }
    if (!bg.current || bg.current.dataset.size !== `${w}x${h}`) {
      bg.current = shelfWall(w, h, pics.current)
      bg.current.dataset.size = `${w}x${h}`
    }
    c.drawImage(bg.current, 0, 0, w, h)
    const trayY = h - 56
    const trayW = Math.min(120, w * 0.26)
    const px = s.x * w
    for (const it of s.items) {
      it.y += it.v * dt
      if (it.y > trayY - 30 && it.y < trayY + 14 && Math.abs(it.x * w - px) < trayW / 2 + 14) {
        it.y = h + 99
        if (it.good) {
          s.score++
          sfx.blip(660 + Math.min(12, s.score % 12) * 40, 0.1)
          s.pop.push({ x: it.x * w, y: trayY - 20, s: '+1', a: 0.7 })
        } else {
          s.lives--
          sfx.miss()
          s.pop.push({ x: it.x * w, y: trayY - 20, s: '−❤', a: 0.9 })
        }
        setHud({ score: s.score, lives: s.lives })
      }
    }
    s.items = s.items.filter((it) => it.y < h + 60)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const it of s.items) {
      c.save()
      c.translate(it.x * w, it.y)
      c.rotate(Math.sin(s.time * 2 + it.x * 9) * 0.3 * it.rot)
      const pic = pics.current[it.e]
      if (pic) c.drawImage(pic, -56, -56, 112, 112)
      if (!it.good) {
        // запретное — в красном круге
        c.strokeStyle = 'rgba(255,90,90,0.85)'
        c.lineWidth = 3
        c.beginPath()
        c.arc(0, 0, 50, 0, Math.PI * 2)
        c.stroke()
      }
      c.restore()
    }
    // поднос
    c.fillStyle = '#d9e4ff'
    c.beginPath()
    c.ellipse(px, trayY + 6, trayW / 2, 10, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#6aa8ff'
    c.beginPath()
    c.ellipse(px, trayY + 2, trayW / 2 - 8, 6, 0, 0, Math.PI * 2)
    c.fill()
    for (const p of s.pop) {
      c.globalAlpha = Math.max(0, p.a)
      c.fillStyle = p.s === '+1' ? '#ffd86a' : '#ff6a6a'
      c.font = '700 18px Comfortaa, sans-serif'
      c.fillText(p.s, p.x, p.y - (0.9 - p.a) * 40)
      p.a -= dt
    }
    c.globalAlpha = 1
    s.pop = s.pop.filter((p) => p.a > 0)
    if (s.lives <= 0) {
      onEnd(s.score, s.score / 3)
      return false
    }
  })
  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Поймано')}: {hud.score}</span>
        <span className="text-[#ff6a6a]">{'❤'.repeat(Math.max(0, hud.lives))}</span>
      </div>
      <canvas ref={cv} className="w-full flex-1 touch-none" onPointerDown={aim} onPointerMove={aim} />
      {!ready && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-[#9aa6c8]">{t('Раскладываю перекусы…')}</div>}
    </>
  )
}

/* ---------- кран с игрушками ---------- */

// Настоящий автомат из игровой (Claw Machine — hamdanbasri, CC BY) в 3D: смотрим сквозь стекло спереди, клешня —
// детали самой модели (каретка на рельсе, поперечная балка, трос, держатель и три лапы), игрушки — те же 3D-модели,
// что в автомате в зале, лежат по дну вразброс и чуть подпрыгивают. Тянешь пальцем (или стрелки) — клешня ездит
// над ямой, «Хватай!» — опускается, сжимает лапы и несёт к лотку; держит неточно — может сорваться.
// Координаты — в единицах модели (автомат 1,65 в высоту): перед автомата — сторона −x, дно ямы — y 0,5.
const CLAW_TOYS = TOYS.map(([f]) => `decor/toys/${f}.glb`)
const TRIES = 6
// горка, как в настоящем автомате: плотный нижний слой по всему дну, второй — в промежутках, сверху ещё пара;
// x, z, слой; угол спереди-слева (−x −z) — лоток выдачи, там пусто
const SPOTS: [number, number, number][] = [
  [0.25, -0.25, 0], [0.25, 0, 0], [0.25, 0.25, 0], [0.02, -0.25, 0], [0.02, 0, 0], [0.02, 0.25, 0], [-0.22, 0.03, 0], [-0.22, 0.26, 0],
  [0.14, -0.13, 1], [0.14, 0.13, 1], [-0.1, 0.15, 1], [0.12, 0.01, 2],
]
const CHUTE = { x: -0.23, z: -0.23 }
const FLOOR = 0.5
const TOY = 0.25 // размер игрушки (по наибольшей стороне)
type Three = typeof import('three')
type O3 = import('three').Object3D

/** Сетки со скелетом (Ферби, мишки, кот, пингвинёнок) запекаются в обычные: поза нужна одна, а масштаб костей
 *  у этих моделей огромный — вне комнаты такая сетка не рисуется. После — заново вписать в куб 1×1×1, низом на 0. */
function bakeSkins(T: Three, m: O3) {
  m.updateMatrixWorld(true) // у сетки со скелетом это пересчитывает и bindMatrixInverse
  const skins: import('three').SkinnedMesh[] = []
  m.traverse((o) => void ((o as import('three').SkinnedMesh).isSkinnedMesh && skins.push(o as import('three').SkinnedMesh)))
  for (const sk of skins) {
    sk.skeleton.update()
    const src = sk.geometry
    const n = src.attributes.position.count
    const pos = new Float32Array(n * 3)
    const v = new T.Vector3()
    for (let i = 0; i < n; i++) sk.getVertexPosition(i, v).toArray(pos, i * 3)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(pos, 3))
    if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv)
    if (src.index) geo.setIndex(src.index)
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, sk.material)
    mesh.position.copy(sk.position)
    mesh.quaternion.copy(sk.quaternion)
    mesh.scale.copy(sk.scale)
    sk.parent?.add(mesh)
    sk.removeFromParent()
  }
  if (!skins.length) return
  const inner = m.children[0]
  const b = new T.Box3().setFromObject(inner)
  const sz = b.getSize(new T.Vector3())
  const k = 1 / Math.max(sz.x, sz.y, sz.z)
  inner.scale.multiplyScalar(k)
  const c = b.getCenter(new T.Vector3())
  inner.position.set((inner.position.x - c.x) * k, (inner.position.y - b.min.y) * k, (inner.position.z - c.z) * k)
}

type ClawToy = { o: O3; x: number; z: number; y: number; h: number; ph: number; vy: number; gone: boolean; fall: boolean; prize?: boolean; rx: number; rz: number; ry: number }

function Claw({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [hud, setHud] = useState({ prizes: 0, tries: TRIES })
  const [msg, setMsg] = useState<{ s: string; k: number } | null>(null)
  const st = useRef({
    x: 0.1, z: 0, vx: 0, vz: 0, keys: { x: 0, z: 0 }, drop: 0, close: 0, // клешня: x, z над ямой; drop — насколько опущена
    phase: 'aim' as 'aim' | 'down' | 'shut' | 'up' | 'carry' | 'open' | 'home',
    held: null as ClawToy | null, slipAt: Infinity, holdT: 0, prizes: 0, tries: TRIES, done: false,
  })
  const grabRef = useRef<() => void>(() => {})
  const say = (s: string) => setMsg({ s, k: Math.random() })
  useEffect(() => {
    const canvas = cv.current
    if (!canvas) return
    let dead = false
    let raf = 0
    let cleanup = () => {}
    void (async () => {
      const T = await import('three')
      const { realModel } = await import('../scenes/rooms/models')
      const [machine, ...toyModels] = await Promise.all([
        realModel('decor/claw.glb', 1.65),
        ...[...CLAW_TOYS].sort(() => Math.random() - 0.5).slice(0, SPOTS.length).map((f) => realModel(f, 1, 'max').catch(() => null)),
      ])
      if (dead) return
      const r = new T.WebGLRenderer({ canvas, antialias: true })
      r.outputColorSpace = T.SRGBColorSpace
      r.toneMapping = T.ACESFilmicToneMapping
      const scene = new T.Scene()
      scene.background = new T.Color(0x1a0d26)
      scene.add(new T.HemisphereLight(0xfff0ff, 0x3a2050, 1.6))
      const key = new T.DirectionalLight(0xffffff, 1.4)
      key.position.set(-2, 3, 1)
      scene.add(key)
      const inside = new T.PointLight(0xffd0f0, 2.2, 2.5, 1.5) // лампа под крышей автомата
      inside.position.set(0, 1.38, 0)
      scene.add(inside)
      // автомат: пол комнаты автора убираем, подвижные детали переносим прямо в автомат (их меши запечены в мире)
      machine.traverse((o) => void (/Room|Floor/.test(o.name) && o.parent && (o.visible = false)))
      scene.add(machine)
      machine.updateMatrixWorld(true)
      const part = (name: string) => {
        let f: O3 | undefined
        machine.traverse((o) => void (o.name === name && !f && (f = o)))
        if (f) machine.attach(f)
        return f
      }
      const pivot = (at: import('three').Vector3, kids: (O3 | undefined)[]) => {
        const p = new T.Group()
        p.position.copy(at)
        machine.add(p)
        p.updateMatrixWorld(true)
        for (const k of kids) if (k) p.attach(k)
        return p
      }
      const bar = part('SM_HorizontalBar_Sides') // балка от стекла вглубь: ездит влево-вправо (по z)
      const cart = part('SM_Hand_Holder_Top') // каретка на балке
      const rope = pivot(new T.Vector3(0, 1.422, 0), [part('SM_Rope')]) // трос: тянется вниз от каретки
      const hands = ['SM_Hand_1', 'SM_Hand_2', 'SM_Hand_3'].map((n) => part(n))
      // лапы: каждая — на своём шарнире у держателя, закрывается к центру
      const box = new T.Box3()
      const fingers = hands.map((h) => {
        if (!h) return null
        const c = box.setFromObject(h).getCenter(new T.Vector3())
        const d = new T.Vector3(c.x, 0, c.z).normalize()
        const p = pivot(new T.Vector3(d.x * 0.02, 1.0, d.z * 0.02), [h])
        return { p, axis: new T.Vector3(0, 1, 0).cross(d).normalize() }
      })
      const head = pivot(new T.Vector3(0, 1.0, 0), [part('SM_Hand_Holder'), ...fingers.map((f) => f?.p)])
      const bar0 = bar?.position.clone()
      const cart0 = cart?.position.clone()
      // игрушки по дну
      const toys: ClawToy[] = []
      toyModels.forEach((m, i) => {
        if (!m) return
        bakeSkins(T, m)
        const o = new T.Group()
        o.add(m)
        o.scale.setScalar(TOY)
        const h = new T.Box3().setFromObject(o).getSize(new T.Vector3()).y
        const [x, z, layer] = SPOTS[i]
        // вразвалку: каждая под своим углом, верхние — привалились к нижним
        const tilt = layer ? 0.5 : 0.25
        const t: ClawToy = {
          o, h, x: x + (Math.random() - 0.5) * 0.04, z: z + (Math.random() - 0.5) * 0.04, y: FLOOR + [0, 0.09, 0.17][layer],
          ph: Math.random() * 6, vy: 0, gone: false, fall: false,
          rx: (Math.random() - 0.5) * tilt, rz: (Math.random() - 0.5) * tilt, ry: Math.random() * 6,
        }
        o.position.set(t.x, t.y, t.z)
        machine.add(o)
        toys.push(t)
      })
      // на что ляжет игрушка в точке x, z: на макушку соседей под ней или на дно
      const groundAt = (x: number, z: number, self: ClawToy) =>
        toys.reduce((g, t) => (t === self || t.gone || t.fall || t === s.held || Math.hypot(t.x - x, t.z - z) > TOY * 0.5 ? g : Math.max(g, t.y + t.h * 0.45)), FLOOR)
      // камера спереди, сквозь стекло: отходит так, чтобы ширина автомата влезла в кадр при любом экране
      const cam = new T.PerspectiveCamera(42, 1, 0.05, 20)
      const fit = () => {
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
        r.setSize(w, h, false)
        cam.aspect = w / h
        const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect)
        const dist = Math.max(1.1, 0.44 / Math.tan(half)) // в кадре — стеклянный короб с игрушками, корпус ниже срезан
        cam.position.set(-dist, 1.22, 0)
        cam.lookAt(0, 0.9, 0)
        cam.updateProjectionMatrix()
      }
      fit()
      const ro = new ResizeObserver(fit)
      ro.observe(canvas)

      const s = st.current
      grabRef.current = () => {
        if (s.phase !== 'aim' || s.tries <= 0) return
        s.phase = 'down'
        s.tries--
        setHud({ prizes: s.prizes, tries: s.tries })
        sfx.blip(392, 0.15, 'square', 0.04)
      }
      // под клешнёй — самая верхняя игрушка в пределах захвата
      const under = () =>
        toys.filter((t) => !t.gone && !t.fall && t !== s.held && Math.hypot(t.x - s.x, t.z - s.z) < TOY * 0.45).sort((a, b) => b.y + b.h - (a.y + a.h))[0]
      let last = performance.now()
      let time = 0
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        const dt = Math.min(0.05, (now - last) / 1000)
        last = now
        time += dt
        // ход клешни
        const lim = 0.3
        if (s.phase === 'aim') {
          s.x = Math.min(lim, Math.max(-lim, s.x + (s.keys.x + s.vx) * dt * 0.45))
          s.z = Math.min(lim, Math.max(-lim, s.z + (s.keys.z + s.vz) * dt * 0.45))
          s.vx *= Math.pow(0.02, dt)
          s.vz *= Math.pow(0.02, dt)
        } else if (s.phase === 'down') {
          const u = under()
          const stop = u ? u.y + u.h * 0.75 : FLOOR + 0.02 // низ лап — до макушки игрушки или до дна
          s.drop = Math.min(s.drop + dt * 0.32, 0.908 - stop)
          if (s.drop >= 0.908 - stop - 1e-3) s.phase = 'shut'
        } else if (s.phase === 'shut') {
          s.close = Math.min(1, s.close + dt * 2.2)
          if (s.close >= 1) {
            const u = under()
            if (u) {
              s.held = u
              const off = Math.hypot(u.x - s.x, u.z - s.z) / (TOY * 0.45) // 0 — точно по центру
              s.holdT = 0
              s.slipAt = Math.random() < 0.05 + 0.3 * off ? 0.4 + Math.random() * 1.6 : Infinity
              sfx.blip(523, 0.1)
            } else say(t('Мимо!'))
            s.phase = 'up'
          }
        } else if (s.phase === 'up') {
          s.drop = Math.max(0, s.drop - dt * 0.3)
          if (s.drop <= 0) s.phase = s.held ? 'carry' : 'home'
        } else if (s.phase === 'carry') {
          const dx = CHUTE.x - s.x
          const dz = CHUTE.z - s.z
          const d = Math.hypot(dx, dz)
          const step = Math.min(d, dt * 0.25)
          if (d > 1e-3) (s.x += (dx / d) * step), (s.z += (dz / d) * step)
          else s.phase = 'open'
        } else if (s.phase === 'open') {
          s.close = Math.max(0, s.close - dt * 2.5)
          if (s.held && s.close < 0.6) {
            const h = s.held
            Object.assign(h, { vy: 0, fall: true, prize: true })
            s.held = null
            s.prizes++
            setHud({ prizes: s.prizes, tries: s.tries })
            sfx.sticker()
            say('+1')
          }
          if (s.close <= 0) s.phase = 'home'
        } else if (s.phase === 'home') {
          s.close = 0
          s.phase = 'aim'
        }
        // держит неточно — срывается по дороге
        if (s.held && (s.phase === 'up' || s.phase === 'carry')) {
          s.holdT += dt
          if (s.holdT > s.slipAt) {
            Object.assign(s.held, { vy: 0, fall: true })
            s.held = null
            s.close = 0.5
            sfx.miss()
            say(t('Сорвалась!'))
          }
        }
        // детали клешни
        if (bar && bar0) bar.position.set(bar0.x, bar0.y, bar0.z + s.z)
        if (cart && cart0) cart.position.set(cart0.x + s.x, cart0.y, cart0.z + s.z)
        head.position.set(s.x, 1.0 - s.drop + Math.sin(time * 6) * 0.002, s.z)
        rope.position.set(s.x, 1.422, s.z)
        rope.scale.y = (1.422 - (1.083 - s.drop)) / 0.339
        fingers.forEach((f) => f && f.p.quaternion.setFromAxisAngle(f.axis, s.close * 0.75))
        // игрушки: в клешне — в лапах; падают — до дна или в лоток; лежат — крутятся и чуть подпрыгивают
        for (const tt of toys) {
          if (tt.gone) continue
          if (tt === s.held) {
            tt.x = s.x
            tt.z = s.z
            tt.y = 0.93 - s.drop - tt.h * 0.75
            tt.o.rotation.set(0, tt.ry + time * 0.8, Math.sin(time * 5) * 0.1)
          } else if (tt.fall) {
            tt.vy += 3 * dt
            tt.y -= tt.vy * dt
            tt.o.rotation.x += dt * 4
            const ground = tt.prize ? 0.05 : groundAt(tt.x, tt.z, tt)
            if (tt.y <= ground) {
              tt.y = ground
              Object.assign(tt, { vy: 0, fall: false, rx: (Math.random() - 0.5) * 0.5, rz: (Math.random() - 0.5) * 0.5 })
              if (tt.prize) tt.gone = tt.o.visible = false // упала в лоток — приз
            }
          } else tt.o.rotation.set(tt.rx, tt.ry + Math.sin(time * 0.5 + tt.ph) * 0.6, tt.rz) // поворачивается туда-сюда
          const hop = tt === s.held || tt.fall ? 0 : Math.max(0, Math.sin(time * 1.8 + tt.ph)) ** 6 * 0.015 // изредка подпрыгивает
          tt.o.position.set(tt.x, tt.y + hop, tt.z)
        }
        inside.intensity = 2.2 + Math.sin(time * 3) * 0.2
        r.render(scene, cam)
        if (!s.done && s.tries <= 0 && s.phase === 'aim' && !toys.some((tt) => !tt.gone && tt.fall)) {
          s.done = true
          setTimeout(() => onEnd(s.prizes, s.prizes * 4), 600)
        }
      }
      raf = requestAnimationFrame(tick)
      setReady(true)
      cleanup = () => (ro.disconnect(), r.dispose())
    })()
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      cleanup()
    }
  }, [])
  useEffect(() => {
    const k = st.current.keys
    const dn = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') k.z = -1
      if (e.key === 'ArrowRight') k.z = 1
      if (e.key === 'ArrowUp') k.x = 1
      if (e.key === 'ArrowDown') k.x = -1
      if (e.key === ' ' || e.key === 'Enter') (e.preventDefault(), grabRef.current())
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') k.z = 0
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') k.x = 0
    }
    window.addEventListener('keydown', dn)
    window.addEventListener('keyup', up)
    return () => (window.removeEventListener('keydown', dn), window.removeEventListener('keyup', up))
  }, [])
  // пальцем — как джойстиком: тянешь вбок — клешня вбок, вверх — вглубь автомата
  const drag = useRef<{ x: number; y: number } | null>(null)
  const onDown = (e: React.PointerEvent) => ((drag.current = { x: e.clientX, y: e.clientY }), e.currentTarget.setPointerCapture(e.pointerId))
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const s = st.current
    s.vz = Math.max(-2, Math.min(2, (e.clientX - d.x) / 25))
    s.vx = Math.max(-2, Math.min(2, (d.y - e.clientY) / 25))
  }
  const onUp = () => ((drag.current = null), (st.current.vx = 0), (st.current.vz = 0))
  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Призы')}: {hud.prizes}</span>
        <span className="text-[#9aa6c8]">{t('Попытки')}: {hud.tries}</span>
      </div>
      <div className="relative mx-3 my-2 min-h-0 flex-1">
        <canvas ref={cv} className="h-full w-full touch-none rounded-lg" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        {msg && (
          <div key={msg.k} className="sheet-in pointer-events-none absolute inset-x-0 top-[38%] text-center text-[24px]" style={{ color: msg.s === '+1' ? '#ffd86a' : '#ff8a8a', textShadow: '0 2px 8px #000' }} onAnimationEnd={() => setTimeout(() => setMsg(null), 700)}>
            {msg.s}
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[12px] text-[#c8b8e8] opacity-80">{t('Тяни пальцем — клешня едет')}</div>
      </div>
      <div className="flex justify-center pb-2">
        <button className="ps-btn flex items-center gap-2 !px-6 !py-2 text-[16px]" onClick={() => grabRef.current()} disabled={!ready}>
          <Pad k="x" size={18} /> {t('Хватай!')}
        </button>
      </div>
      {!ready && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-[#9aa6c8]">{t('Насыпаю игрушки…')}</div>}
    </>
  )
}

/* ---------- сонный барашек ---------- */

function Sheep({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const g = useRef({ y: 0, vy: 0, ground: true, fences: [] as { x: number; hgt: number; passed: boolean }[], speed: 210, time: 0, score: 0, dead: 0, stars: Array.from({ length: 40 }, () => [Math.random(), Math.random() * 0.6, Math.random()]) })
  const [score, setScore] = useState(0)
  const jump = () => {
    const s = g.current
    if (s.dead || !s.ground) return
    s.vy = -640
    s.ground = false
    sfx.blip(520, 0.12, 'sine', 0.07)
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault()
        jump()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  useLoop(cv, (c, w, h, dt) => {
    const s = g.current
    const gy = h * 0.78
    const sx = Math.min(w * 0.25, 110)
    if (!s.dead) {
      s.time += dt
      s.speed = Math.min(430, 210 + s.time * 5)
      s.vy += 1900 * dt
      s.y += s.vy * dt
      if (s.y >= 0) {
        s.y = 0
        s.vy = 0
        s.ground = true
      }
      const lastX = s.fences.length ? s.fences[s.fences.length - 1].x : 0
      if (!s.fences.length || lastX < w - (240 + Math.random() * 220)) s.fences.push({ x: w + (s.fences.length || s.score ? 30 : 240), hgt: 34 + Math.random() * 30, passed: false })
      for (const f of s.fences) {
        f.x -= s.speed * dt
        if (!f.passed && f.x + 8 < sx - 20) {
          f.passed = true
          s.score++
          setScore(s.score)
          sfx.blip(880, 0.08, 'triangle', 0.06)
        }
        // столкновение: тело барашка — круг радиусом 20 над землёй
        const cy = gy - 22 + s.y
        if (f.x - 6 < sx + 18 && f.x + 6 > sx - 18 && cy + 16 > gy - f.hgt) {
          s.dead = 1.6
          sfx.miss()
        }
      }
      s.fences = s.fences.filter((f) => f.x > -40)
    } else {
      s.dead -= dt
      if (s.dead <= 0) {
        onEnd(s.score, s.score / 1.5)
        return false
      }
    }
    // ночь: чем больше барашков, тем темнее небо
    const k = Math.min(1, s.score / 30)
    const sky = c.createLinearGradient(0, 0, 0, gy)
    sky.addColorStop(0, `rgb(${18 - k * 10},${24 - k * 12},${64 - k * 30})`)
    sky.addColorStop(1, `rgb(${52 - k * 20},${60 - k * 22},${120 - k * 40})`)
    c.fillStyle = sky
    c.fillRect(0, 0, w, gy)
    for (const [x, y, p] of s.stars) {
      c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(s.time * 1.5 + p * 9))
      c.fillStyle = '#fff'
      c.fillRect(((x * w - s.time * 6) % w + w) % w, y * gy, 2, 2)
    }
    c.globalAlpha = 1
    c.fillStyle = '#f4f0d8'
    c.beginPath()
    c.arc(w * 0.8, gy * 0.22, 26, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = sky
    c.beginPath()
    c.arc(w * 0.8 + 10, gy * 0.22 - 6, 24, 0, Math.PI * 2)
    c.fill()
    // холмы и земля
    c.fillStyle = '#1d3a2c'
    c.beginPath()
    c.moveTo(0, gy)
    for (let x = 0; x <= w; x += 20) c.lineTo(x, gy - 30 - Math.sin((x + s.time * 20) / 90) * 14)
    c.lineTo(w, gy)
    c.fill()
    c.fillStyle = '#2d5a3e'
    c.fillRect(0, gy, w, h - gy)
    // заборы
    for (const f of s.fences) {
      c.fillStyle = '#c99a62'
      c.fillRect(f.x - 6, gy - f.hgt, 4, f.hgt)
      c.fillRect(f.x + 2, gy - f.hgt, 4, f.hgt)
      c.fillRect(f.x - 10, gy - f.hgt * 0.75, 20, 4)
      c.fillRect(f.x - 10, gy - f.hgt * 0.35, 20, 4)
    }
    // барашек: облако шерсти, тёмная мордочка, ножки
    const cy = gy - 22 + s.y
    const bob = s.ground && !s.dead ? Math.sin(s.time * 16) * 1.5 : 0
    c.fillStyle = '#222'
    for (const lx of [-10, -3, 5, 12]) c.fillRect(sx + lx, cy + 10, 3, s.ground ? 12 + (lx % 2 ? bob : -bob) : 9)
    c.fillStyle = '#f5f5f5'
    for (const [dx, dy, r] of [[-12, 0, 12], [0, -6, 13], [12, 0, 12], [0, 6, 12], [-6, 2, 11], [6, 2, 11]]) {
      c.beginPath()
      c.arc(sx + dx, cy + dy + bob, r, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#2a2a2a'
    c.beginPath()
    c.ellipse(sx + 22, cy - 4 + bob, 9, 7, 0.2, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#fff'
    if (s.dead) {
      c.fillRect(sx + 21, cy - 6 + bob, 5, 1.5)
      c.fillStyle = '#bfd4ff'
      c.font = '700 18px Comfortaa, sans-serif'
      c.fillText('z', sx + 34, cy - 24 - (1.6 - s.dead) * 20)
      c.fillText('Z', sx + 46, cy - 40 - (1.6 - s.dead) * 24)
    } else {
      c.beginPath()
      c.arc(sx + 25, cy - 6 + bob, 1.8, 0, Math.PI * 2)
      c.fill()
    }
    if (s.time < 2.5 && !s.dead) {
      c.fillStyle = '#bfd4ff'
      c.font = '15px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(t('Нажми, чтобы прыгнуть'), w / 2, h * 0.18)
      c.textAlign = 'left'
    }
  })
  return (
    <>
      <div className="px-4 pt-2 text-center text-[15px]">{t('Барашков: {0}', score)}</div>
      <canvas ref={cv} className="w-full flex-1 touch-none" onPointerDown={(e) => (e.preventDefault(), jump())} />
    </>
  )
}

/* ---------- память дисков ---------- */

function Memory({ onEnd }: { onEnd: End }) {
  const [cards] = useState(() => {
    const pick = [...DISCS].sort(() => Math.random() - 0.5).slice(0, 6)
    return [...pick, ...pick].map((d, i) => ({ k: i, id: d.id })).sort(() => Math.random() - 0.5)
  })
  const [open, setOpen] = useState<number[]>([])
  const [done, setDone] = useState<string[]>([])
  const [moves, setMoves] = useState(0)
  const flip = (i: number) => {
    if (open.length === 2 || open.includes(i) || done.includes(cards[i].id)) return
    sfx.move()
    const nx = [...open, i]
    setOpen(nx)
    if (nx.length < 2) return
    const m = moves + 1
    setMoves(m)
    if (cards[nx[0]].id === cards[nx[1]].id) {
      const d = [...done, cards[i].id]
      setTimeout(() => {
        sfx.blip(784, 0.18)
        setDone(d)
        setOpen([])
        if (d.length === 6) setTimeout(() => onEnd(Math.max(10, 100 - (m - 6) * 6), Math.max(4, 20 - (m - 6))), 500)
      }, 300)
    } else setTimeout(() => setOpen([]), 750)
  }
  const base = import.meta.env.BASE_URL
  return (
    <>
      <div className="px-4 pt-2 text-center text-[15px]">{t('Ходов: {0}', moves)}</div>
      <div className="mx-auto grid w-full max-w-[420px] flex-1 grid-cols-3 content-center gap-3 px-5">
        {cards.map((c, i) => {
          const up = open.includes(i) || done.includes(c.id)
          return (
            <button key={c.k} className="relative aspect-square [perspective:600px]" onClick={() => flip(i)}>
              <div className="absolute inset-0 transition-transform duration-300 [transform-style:preserve-3d]" style={{ transform: up ? 'rotateY(180deg)' : 'none' }}>
                <div className="ps-panel absolute inset-0 flex items-center justify-center gap-0.5 [backface-visibility:hidden]">
                  <Pad k="tri" size={16} />
                  <Pad k="o" size={16} />
                  <Pad k="x" size={16} />
                  <Pad k="sq" size={16} />
                </div>
                <img
                  src={`${base}textures/discs/${c.id}.png`}
                  alt=""
                  className="absolute inset-0 h-full w-full rounded-full [backface-visibility:hidden] [transform:rotateY(180deg)]"
                  style={{ boxShadow: done.includes(c.id) ? '0 0 12px rgba(120,170,255,.7)' : 'none' }}
                />
              </div>
            </button>
          )
        })}
      </div>
    </>
  )
}

/* ---------- торт по заказу (кафе-мороженое на фудкорте) ---------- */

// По ленте слева направо едут тарелки; над лентой три машины: корж (форма), мороженое (вкус), украшение. Кнопка под
// машиной — капнуть своё на то, что сейчас под ней (мимо — клякса на ленте). В конце ленты торт сверяется с первым
// заказом: верно — очки и серия, нет — минус жизнь; жизней три. Лента со временем ускоряется.
const CAKE_SHAPES = ['●', '■', '♥'] as const
const CAKE_FLAVORS = [
  { c: '#fff3d6', n: 'Ваниль' },
  { c: '#ff9ec4', n: 'Клубника' },
  { c: '#8a5634', n: 'Шоколад' },
  { c: '#a8e0a0', n: 'Фисташка' },
]
const CAKE_TOPS = ['🍒', '✨', '🍓'] as const
type CakeOrder = [number, number, number] // форма, вкус, украшение
type CakeOnBelt = { x: number; got: [number, number, number]; drop: number[] }

const randOrder = (): CakeOrder => [Math.floor(Math.random() * 3), Math.floor(Math.random() * 4), Math.floor(Math.random() * 3)]

/** Торт сбоку-сверху: тарелка, корж своей формы, слой мороженого, украшение. got[i] < 0 — этого ещё нет. */
function drawCake(c: CanvasRenderingContext2D, x: number, y: number, r: number, got: readonly number[]) {
  c.fillStyle = '#e8ecf4'
  c.beginPath()
  c.ellipse(x, y + r * 0.35, r * 1.25, r * 0.42, 0, 0, Math.PI * 2)
  c.fill()
  const [sh, fl, tp] = got
  if (sh < 0) return
  const path = (yy: number, k: number) => {
    c.beginPath()
    if (sh === 0) c.ellipse(x, yy, r * k, r * 0.4 * k, 0, 0, Math.PI * 2)
    else if (sh === 1) c.rect(x - r * k * 0.9, yy - r * 0.36 * k, r * k * 1.8, r * 0.72 * k)
    else {
      const s = r * k
      c.moveTo(x, yy + s * 0.42)
      c.bezierCurveTo(x - s * 1.25, yy - s * 0.05, x - s * 0.55, yy - s * 0.62, x, yy - s * 0.2)
      c.bezierCurveTo(x + s * 0.55, yy - s * 0.62, x + s * 1.25, yy - s * 0.05, x, yy + s * 0.42)
    }
  }
  // корж: бок — тот же контур, сдвинутый вниз, потом верх
  const h = r * 0.55
  c.fillStyle = '#b07840'
  for (let k = 0; k <= h; k += 2) {
    path(y - k + h * 0.2, 1)
    c.fill()
  }
  c.fillStyle = '#d9a35e'
  path(y - h + h * 0.2, 1)
  c.fill()
  if (fl >= 0) {
    c.fillStyle = CAKE_FLAVORS[fl].c
    path(y - h + h * 0.2 - 3, 0.92)
    c.fill()
    // подтёки мороженого по бокам
    c.beginPath()
    for (let i = -2; i <= 2; i++) c.ellipse(x + i * r * 0.35, y - h * 0.55, r * 0.09, r * 0.2, 0, 0, Math.PI * 2)
    c.fill()
  }
  if (tp >= 0) {
    c.font = `${Math.round(r * 0.75)}px sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(CAKE_TOPS[tp], x, y - h - r * 0.15)
    c.textBaseline = 'alphabetic'
    c.textAlign = 'left'
  }
}

function Cake({ onEnd }: { onEnd: End }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const g = useRef({
    cakes: [] as CakeOnBelt[],
    orders: [randOrder(), randOrder(), randOrder()] as CakeOrder[],
    speed: 46, // px/с
    next: 0.4, // до следующей тарелки, с
    time: 0,
    score: 0,
    combo: 0,
    lives: 3,
    over: 0,
    w: 0,
    splats: [] as { x: number; c: string; t: number }[],
    flash: [] as { ok: boolean; t: number }[],
    stamp: [0, 0, 0], // машина только что капнула — поршень вниз
  })
  const [hud, setHud] = useState({ score: 0, lives: 3, order: g.current.orders[0] })
  const STATION = [0.25, 0.5, 0.75] // доли ширины
  const press = (st: number, v: number) => {
    const s = g.current
    if (s.over) return
    s.stamp[st] = 0.18
    const sx = STATION[st] * s.w
    const hit = s.cakes.find((k) => Math.abs(k.x - sx) < 32 && k.got[st] < 0)
    if (hit) {
      hit.got[st] = v
      sfx.blip(520 + st * 160, 0.08, 'sine', 0.07)
    } else {
      s.splats.push({ x: sx, c: st === 1 ? CAKE_FLAVORS[v].c : st === 0 ? '#d9a35e' : '#ff5a7a', t: 1.2 })
      sfx.miss()
    }
  }
  useLoop(cv, (c, w, h, dt) => {
    const s = g.current
    s.w = w
    const belt = h * 0.8
    const r = Math.min(40, w * 0.085)
    if (!s.over) {
      s.time += dt
      s.speed = Math.min(120, 46 + s.score * 0.9)
      s.next -= dt
      // тарелки идут с промежутком не меньше ~2,3 тарелки — две под одной машиной не стоят
      if (s.next <= 0) {
        s.cakes.push({ x: -r * 1.5, got: [-1, -1, -1], drop: [] })
        s.next = (r * 4.2) / s.speed + Math.random() * 0.6
      }
      for (const k of s.cakes) k.x += s.speed * dt
      const out = s.cakes.filter((k) => k.x > w + r)
      s.cakes = s.cakes.filter((k) => k.x <= w + r)
      for (const k of out) {
        // пустую тарелку (ничего не положено) не считаем — просто уехала
        if (k.got.every((v) => v < 0)) continue
        const want = s.orders.shift()!
        s.orders.push(randOrder())
        const ok = want.every((v, i) => v === k.got[i])
        s.flash.push({ ok, t: 0.8 })
        if (ok) {
          s.combo++
          s.score += 10 * Math.min(5, s.combo)
          sfx.blip(880, 0.15, 'triangle', 0.08)
        } else {
          s.combo = 0
          s.lives--
          sfx.miss()
          if (s.lives <= 0) s.over = 1.6
        }
        setHud({ score: s.score, lives: s.lives, order: s.orders[0] })
      }
    } else {
      s.over -= dt
      if (s.over <= 0) {
        onEnd(s.score, s.score / 12)
        return false
      }
    }
    for (let i = 0; i < 3; i++) s.stamp[i] = Math.max(0, s.stamp[i] - dt)
    // кафе: пастельные полосы, прилавок
    c.fillStyle = '#2a2236'
    c.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 36) {
      c.fillStyle = (x / 36) % 2 ? '#3a2e4c' : '#33284a'
      c.fillRect(x, 0, 36, belt - 30)
    }
    // лента: полосы бегут
    c.fillStyle = '#4a4a58'
    c.fillRect(0, belt, w, 22)
    c.fillStyle = '#5c5c6c'
    const off = (s.time * s.speed) % 24
    for (let x = -24 + off; x < w; x += 24) c.fillRect(x, belt + 4, 10, 14)
    c.fillStyle = '#26262e'
    c.fillRect(0, belt + 22, w, h - belt - 22)
    // кляксы мимо торта
    for (const p of s.splats) {
      p.t -= dt
      c.globalAlpha = Math.max(0, Math.min(1, p.t))
      c.fillStyle = p.c
      c.beginPath()
      c.ellipse(p.x + (1.2 - p.t) * s.speed, belt + 2, 14, 5, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
    s.splats = s.splats.filter((p) => p.t > 0)
    // машины: корпус, табличка, поршень с соплом
    const names = [t('Корж'), t('Мороженое'), t('Украшение')]
    const cols = ['#ffb04e', '#ff7ac8', '#3fe0ff']
    for (let i = 0; i < 3; i++) {
      const x = STATION[i] * w
      const down = s.stamp[i] > 0 ? 18 : 0
      c.fillStyle = '#c8c8d4'
      c.fillRect(x - 5, belt - 150, 10, 46 + down * 1.6)
      c.fillStyle = '#9aa0b4'
      c.fillRect(x - 14, belt - 106 + down * 1.6, 28, 12)
      c.fillStyle = '#e8e8f2'
      c.fillRect(x - 36, belt - 196, 72, 48)
      c.fillStyle = cols[i]
      c.fillRect(x - 36, belt - 196, 72, 8)
      c.fillStyle = '#26263a'
      c.font = '11px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(names[i], x, belt - 162)
      // подсветка: под машиной есть торт, которому это нужно
      if (s.cakes.some((k) => Math.abs(k.x - x) < 32 && k.got[i] < 0)) {
        c.strokeStyle = cols[i]
        c.lineWidth = 2
        c.strokeRect(x - r * 1.3, belt - r * 1.5, r * 2.6, r * 1.9)
      }
    }
    c.textAlign = 'left'
    for (const k of s.cakes) drawCake(c, k.x, belt - 6, r, k.got)
    // окошко выдачи справа: зелёная или красная вспышка
    for (const f of s.flash) {
      f.t -= dt
      c.globalAlpha = Math.max(0, f.t)
      c.fillStyle = f.ok ? '#3fd08a' : '#ff5a5a'
      c.fillRect(w - 10, belt - 70, 10, 92)
    }
    c.globalAlpha = 1
    s.flash = s.flash.filter((f) => f.t > 0)
    // заказ — карточка сверху: какой торт сейчас ждут в конце ленты, и два следующих мельче
    const card = (o: CakeOrder, x: number, y: number, k: number) => {
      c.fillStyle = 'rgba(255,255,255,0.92)'
      c.beginPath()
      c.roundRect(x - 44 * k, y - 34 * k, 88 * k, 74 * k, 10 * k)
      c.fill()
      drawCake(c, x, y + 14 * k, 22 * k, o)
    }
    c.fillStyle = '#bfd4ff'
    c.font = '13px Comfortaa, sans-serif'
    c.textAlign = 'center'
    c.fillText(t('Заказ'), w / 2, 18)
    card(s.orders[0], w / 2, 62, 1)
    card(s.orders[1], w / 2 + 92, 62, 0.62)
    card(s.orders[2], w / 2 + 146, 62, 0.62)
    c.textAlign = 'left'
    if (s.time < 3 && !s.over) {
      c.fillStyle = '#ffd86a'
      c.font = '14px Comfortaa, sans-serif'
      c.textAlign = 'center'
      c.fillText(t('Жми, когда тарелка под машиной'), w / 2, belt - 214)
      c.textAlign = 'left'
    }
  })
  const btn = 'ps-btn flex h-11 min-w-0 flex-1 items-center justify-center !px-0 text-[20px]'
  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Очки: {0}', hud.score)}</span>
        <span>{'♥'.repeat(Math.max(0, hud.lives))}</span>
      </div>
      <canvas ref={cv} className="w-full flex-1 touch-none" />
      <div className="grid grid-cols-3 gap-2 px-3 pb-2">
        <div className="flex flex-col gap-1.5">
          {CAKE_SHAPES.map((x, i) => (
            <button key={x} className={btn} onPointerDown={(e) => (e.preventDefault(), press(0, i))}>
              <span className="text-[#d9a35e]">{x}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {CAKE_FLAVORS.map((x, i) => (
            <button key={x.n} className={btn} aria-label={t(x.n)} onPointerDown={(e) => (e.preventDefault(), press(1, i))}>
              <span className="block h-5 w-5 rounded-full" style={{ background: x.c }} />
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {CAKE_TOPS.map((x, i) => (
            <button key={x} className={btn} onPointerDown={(e) => (e.preventDefault(), press(2, i))}>
              {x}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/* ---------- меню и итог ---------- */

export function MiniGames({ onClose, start }: { onClose: () => void; start?: GameId }) {
  const { state, update } = useStore()
  const [play, setPlay] = useState<GameId | null>(start ?? null)
  const [round, setRound] = useState(0) // новая партия — новый ключ
  const [res, setRes] = useState<{ score: number; got: number; best: boolean } | null>(null)
  const today = dayKey()
  const g = state.game
  const earned = g?.play?.day === today ? g.play.coins : 0
  const cap = playCap(g)
  const end = (id: GameId) => (score: number, coins: number) => {
    const got = Math.max(0, Math.min(Math.floor(coins), cap - earned))
    const best = score > (g?.best?.[id] ?? 0)
    update((d) => void playReward(d, today, id, score, coins))
    if (got) sfx.sticker()
    setRes({ score, got, best })
  }
  const again = () => (sfx.select(), setRes(null), setRound(round + 1))
  const menu = () => (sfx.back(), setRes(null), start ? onClose() : setPlay(null)) // с автомата в комнате — обратно в комнату
  const cur = GAMES.find((x) => x.id === play)
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#05070f]" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="ps2-bar flex items-center justify-between px-4 py-2">
        <span>{cur ? t(cur.title) : 'PolyStation'}</span>
        <span className="text-[13px] text-[#ffd86a]">🪙 {g?.coins ?? 0}</span>
      </div>
      {!play && (
        <div className="flex flex-1 flex-col justify-center gap-2 px-6">
          {GAMES.map((x) => (
            <button key={x.id} className="ps-item ps-panel flex-col !items-start !gap-0.5 !py-3" onClick={() => (sfx.select(), setPlay(x.id), setRound(round + 1))}>
              <span className="text-[17px]">{t(x.title)}</span>
              <span className="text-[12px] text-[#9aa6c8]">
                {t(x.hint)}
                {g?.best?.[x.id] ? ` · ${t('рекорд {0}', g.best[x.id])}` : ''}
              </span>
            </button>
          ))}
          <p className="px-1 pt-2 text-center text-[12px] text-[#9aa6c8]">{t('Монеты из игр сегодня: {0}/{1}', earned, cap)}</p>
        </div>
      )}
      {play && !res && (
        <div key={round} className="flex min-h-0 flex-1 flex-col">
          {play === 'rhythm' && <Rhythm onEnd={end('rhythm')} />}
          {play === 'catch' && <Catcher onEnd={end('catch')} />}
          {play === 'sheep' && <Sheep onEnd={end('sheep')} />}
          {play === 'memory' && <Memory onEnd={end('memory')} />}
          {play === 'claw' && <Claw onEnd={end('claw')} />}
          {play === 'dance' && <Dance onEnd={end('dance')} />}
          {play === 'cake' && <Cake onEnd={end('cake')} />}
        </div>
      )}
      {play && res && (
        <div className="flex flex-1 items-center justify-center px-6">
          <div className="ps-panel sheet-in w-full max-w-[340px] text-center">
            <div className="ps2-bar px-4 py-2">{res.best ? t('Новый рекорд!') : t('Конец игры')}</div>
            <div className="py-4 text-[34px]">{res.score}</div>
            <div className="pb-4 text-[15px] text-[#ffd86a]">{res.got ? `+${res.got} 🪙` : earned >= cap ? t('На сегодня монеты из игр кончились') : t('В этот раз без монет')}</div>
          </div>
        </div>
      )}
      <div className="ps2-bottom px-3">
        <Hints items={res ? [['x', t('Ещё раз'), again], ['o', t('В меню'), menu]] : play ? [['o', t('Выйти'), menu]] : [['o', t('Назад'), () => (sfx.back(), onClose())]]} />
      </div>
    </div>
  )
}
