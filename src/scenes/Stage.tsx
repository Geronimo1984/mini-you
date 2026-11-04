import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SCENES, type Rect, type SceneId } from './catalog'
import { FramePlayer } from './FramePlayer'
import type { RoomAction } from './rooms/kit'
import { Pad } from '../hud/Pad'
import { roomBus, roomKey } from './rooms/roomBus'
import { sfx } from '../hud/sfx'
import { t } from '../lib/i18n'

const BASE = `${import.meta.env.BASE_URL}scenes/`
const RoomHost = lazy(() => import('./rooms/RoomHost'))

// сколько кадров в каждой покадровой сцене — файл собирается вместе с кадрами
let counts: Record<string, number> | null = null
const countsReady = fetch(`${BASE}frames.json`)
  .then((r) => r.json())
  .then((j: Record<string, number>) => (counts = j))
  .catch(() => (counts = {}))

function useCounts() {
  const [c, setC] = useState(counts)
  useEffect(() => {
    if (!c) void countsReady.then(setC)
  }, [c])
  return c
}

/** Размер кадра на экране: с обрезкой краёв (cover) или целиком (contain). */
function useBox(w: number, h: number, contain = false) {
  const [vp, setVp] = useState({ W: window.innerWidth, H: window.innerHeight })
  useEffect(() => {
    const on = () => setVp({ W: window.innerWidth, H: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const s = contain ? Math.min(vp.W / w, vp.H / h) : Math.max(vp.W / w, vp.H / h)
  return { width: w * s, height: h * s, left: (vp.W - w * s) / 2, top: (vp.H - h * s) / 2 }
}

export const at = (r: Rect): CSSProperties => ({ position: 'absolute', left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` })

/**
 * Сцена на весь экран: покадровый ролик или кадр, надписи в координатах кадра (children),
 * интерфейс поверх экрана (ui) и лёгкий эффект телевизора.
 */
export function Stage({ id, children, ui }: { id: SceneId; children?: ReactNode; ui?: ReactNode }) {
  const def = SCENES[id]
  const box = useBox(def.w, def.h, def.contain || !!def.room) // 3D-комнаты, как главная: кадр целиком, комната продолжается за ним
  const c = useCounts()
  // название предмета, к которому подлетела камера в 3D-комнате
  const [focused, setFocused] = useState<{ title: string; actions: RoomAction[]; menu?: string } | null>(null)
  useEffect(() => {
    const on = (e: Event) => setFocused((e as CustomEvent<{ title: string; actions: RoomAction[]; menu?: string } | null>).detail)
    window.addEventListener('room-focus', on)
    return () => window.removeEventListener('room-focus', on)
  }, [])
  const poster = def.seq ? `${BASE}${id}/000.webp` : BASE + def.image
  // 3D-комната ещё не показана — на экране ничего от неё (подписи, кнопки, меню), только значок загрузки. Виды одной
  // группы (зоны кухни) — уже показанная сцена: экран не прячется и не мигает при переходе между ними
  const [shown, setShownKey] = useState(roomBus.shown)
  useEffect(() => {
    const on = () => setShownKey(roomBus.shown)
    window.addEventListener('room-shown', on)
    return () => window.removeEventListener('room-shown', on)
  }, [])
  const ready = !def.room || shown === roomKey(def.room)
  // идёт реплика мини-ты (DialogBox) — подписи сцены на это время уходят, чтобы текст не налезал друг на друга
  const [saying, setSaying] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setSaying(!!(e as CustomEvent<boolean>).detail)
    window.addEventListener('say-shown', on)
    return () => window.removeEventListener('say-shown', on)
  }, [])
  return (
    <div className="scene-in fixed inset-0 overflow-clip bg-black">
      {def.contain && !def.room && <img className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" src={poster} alt="" />}
      <div className={`absolute ${saying ? 'saying' : ''}`} style={{ ...box, ['--bh' as string]: `${box.height}px` }}>
        {def.room ? (
          // пока комната грузится — тёмный экран (не старый кадр локации); комната проявляется целиком, когда готова
          <Suspense fallback={<div className="h-full w-full bg-black" />}>
            <RoomHost name={def.room} />
          </Suspense>
        ) : def.seq && c?.[id] ? (
          <FramePlayer key={id} dir={BASE + id} count={c[id]} scrub={def.scrub} />
        ) : (
          <img key={id} className={`h-full w-full object-cover ${def.seq ? '' : 'still'}`} src={poster} alt="" />
        )}
        {ready && def.covers?.map((cv, i) => (
          <div key={i} className="cover" style={{ ...at(cv), background: cv.tone }} />
        ))}
        {ready && def.clock && <Clock r={def.clock} />}
        {ready && children}
      </div>
      <div className="crt pointer-events-none absolute inset-0" />
      {/* предмет «без меню» (герой, стакан лапши) — подлёт без окна; обратно — нажатием мимо */}
      {def.room && ready && focused && focused.menu !== 'hidden' && <FocusMenu focused={focused} />}
      {ready && ui}
    </div>
  )
}

/**
 * Меню предмета, к которому подлетела камера: маленькое окно сбоку от самого предмета (со стороны, где больше места),
 * чтобы сразу было видно, к чему оно относится; едет за предметом, пока камера подлетает.
 */
function FocusMenu({ focused }: { focused: { title: string; actions: RoomAction[] } }) {
  const ref = useRef<HTMLDivElement>(null)
  useBeside(ref)
  return (
    <div ref={ref} className="ps-panel absolute left-0 top-0 z-30 w-max max-w-[min(62vw,240px)]" style={{ visibility: 'hidden' }}>
      {focused.title && <div className="ps2-bar px-3 py-1 text-[12px]">{focused.title}</div>}
      <div className="flex flex-col py-0.5">
        {focused.actions.map((a) => (
          <button
            key={a.label}
            className="ps-item !gap-2 !py-1.5 !text-[13px]"
            onClick={() => {
              sfx.select()
              window.dispatchEvent(new CustomEvent('room-action', { detail: a }))
              window.dispatchEvent(new Event('room-unfocus'))
            }}
          >
            <Pad k="x" size={14} /> {a.label}
          </button>
        ))}
        <button className="ps-item !gap-2 !py-1.5 !text-[13px]" onClick={() => (sfx.back(), window.dispatchEvent(new Event('room-unfocus')))}>
          <Pad k="o" size={14} /> {t('Назад')}
        </button>
      </div>
    </div>
  )
}

/** Держит окно (position: fixed/absolute от левого верхнего угла) сбоку от выбранного предмета — roomBus.focusRect. */
export function useBeside(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let raf = 0
    // пока камера подлетает, предмет на экране едет — окно ждёт, когда он встанет, и появляется сразу на месте;
    // дальше догоняет плавно (раньше ехало следом за подлётом и в конце перескакивало на другую сторону)
    let cur: { x: number; y: number } | null = null
    let last = { x: 0, y: 0 }
    let still = 0
    const born = performance.now()
    const place = () => {
      raf = requestAnimationFrame(place)
      const el = ref.current
      const o = roomBus.focusRect
      if (!el || !o) return
      const W = window.innerWidth
      const H = window.innerHeight
      const w = el.offsetWidth
      const h = el.offsetHeight
      const gap = 12
      const top0 = 56 // под верхней строкой (дата, время)
      const bot0 = H - 96 // над подсказками кнопок внизу
      const cy = (o.t + o.b) / 2
      let x: number
      let y = Math.min(Math.max(cy - h / 2, top0), bot0 - h)
      const right = W - o.r - gap
      const left = o.l - gap
      if (right >= w + 8 || left >= w + 8) x = right >= left ? o.r + gap : o.l - gap - w
      else {
        // предмет во всю ширину — окно над ним или под ним
        x = (o.l + o.r) / 2 - w / 2
        y = o.t - gap - h >= top0 ? o.t - gap - h : Math.min(o.b + gap, bot0 - h)
      }
      x = Math.min(Math.max(x, 8), W - w - 8)
      still = Math.abs(x - last.x) + Math.abs(y - last.y) < 1.5 ? still + 1 : 0
      last = { x, y }
      if (!cur) {
        el.style.visibility = 'hidden'
        if (still < 18 || performance.now() - born < 700) return // стоит ~0,3 с подряд и подлёт уже не в начале
        cur = { x, y }
      }
      cur.x += (x - cur.x) * 0.2
      cur.y += (y - cur.y) * 0.2
      el.style.transform = `translate(${Math.round(cur.x)}px, ${Math.round(cur.y)}px)`
      el.style.visibility = 'visible'
    }
    raf = requestAnimationFrame(place)
    return () => cancelAnimationFrame(raf)
  }, [ref])
}

/** Время в том же виде, что «3:00 a.m.» на оригинальных кадрах. */
function Clock({ r }: { r: Rect }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(id)
  }, [])
  const h = now.getHours()
  const text = `${h % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`
  return (
    <div className="ps-clock absolute flex items-center" style={at(r)}>
      {text}
    </div>
  )
}

/** Надпись в координатах кадра. size — высота шрифта в процентах высоты кадра. */
export function Text({ x, y, w, size = 3.3, children, center }: { x: number; y: number; w?: number; size?: number; children: ReactNode; center?: boolean }) {
  return (
    <div
      className="ps absolute"
      style={{ left: `${x}%`, top: `${y}%`, width: w ? `${w}%` : undefined, fontSize: `calc(var(--bh) * ${size / 100})`, textAlign: center ? 'center' : undefined }}
    >
      {children}
    </div>
  )
}

/** Невидимая зона нажатия в координатах кадра. */
export function Hit({ r, onClick, label }: { r: Rect; onClick: (e: React.MouseEvent) => void; label: string }) {
  return <button className="absolute" style={at(r)} onClick={onClick} aria-label={label} />
}
