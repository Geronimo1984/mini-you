import { useEffect, useRef, useState, type ReactNode } from 'react'
import { hhmm } from '../lib/date'
import { needRows, weakest, type NeedKey, type Stats } from '../lib/pet'
import type { Track } from '../lib/types'
import { Hints, Pad } from './Pad'
import { sfx } from './sfx'
import { lang, t } from '../lib/i18n'

/** Цвет ромба настроения: зелёный — всё хорошо, к красному — плохо. */
export const MOOD_COLOR: Record<Stats['mood'], string> = {
  happy: '#30ff40',
  good: '#8af020',
  ok: '#e8e020',
  meh: '#f08020',
  missing: '#e02828',
}

const WD = [t('Вс'), t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб')]

// заливка шкал: зелёная, при нехватке — жёлтая, потом красная; со свечением, как полосы в меню PS2
export function barColor(v: number): string {
  if (v >= 66) return '#5fe0a0'
  if (v >= 40) return '#e6e04a'
  return '#ff5a5a'
}

/** Ромб настроения (как над головой персонажа) — для HUD. */
export function Gem({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size * 1.6} viewBox="0 0 20 32" className="gem-spin inline-block" aria-hidden>
      <path d="M10 0 L20 16 L10 32 L0 16 Z" fill={color} />
      <path d="M10 0 L20 16 L10 16 Z" fill="#ffffff" opacity="0.35" />
      <path d="M10 32 L0 16 L10 16 Z" fill="#000000" opacity="0.25" />
      <path d="M10 0 L20 16 L10 32 L0 16 Z" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="0.8" />
    </svg>
  )
}

/** Верхняя строка, как в системном меню PS2: дата и время, справа — «Меню». Монеты, серия и квесты — в меню «Игра». */
export function TopBar({ onMenu }: { onMenu: () => void }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(id)
  }, [])
  const date = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`
  return (
    <div className="ps2-top pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-4 pb-6 text-[14px]" style={{ paddingTop: 'calc(10px + env(safe-area-inset-top))' }}>
      <div className="leading-tight">
        <div className="text-white">
          {date} <span className="ml-1 text-[#9aa6c8]">{WD[now.getDay()]}</span>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <span className="text-white">☀ {hhmm(now.getTime())}</span>
        <button
          className="pointer-events-auto flex items-center gap-1.5 text-[#ddd] active:opacity-60"
          onClick={() => {
            sfx.select()
            onMenu()
          }}
        >
          <Pad k="tri" size={18} /> {t('Меню')}
        </button>
      </div>
    </div>
  )
}

/** Вертикальная шкала общего самочувствия: от середины вверх зелёная, вниз красная. */
function MoodMeter({ value }: { value: number }) {
  const up = value >= 50
  const h = Math.abs(value - 50)
  return (
    <div className="relative w-[6px] shrink-0 self-stretch overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,.1)', boxShadow: 'inset 0 1px 2px rgba(0,0,0,.6)' }}>
      <div className="absolute inset-x-0 top-1/2 h-px bg-[#9aa6c8]" />
      <div
        className="absolute inset-x-0"
        style={{
          [up ? 'bottom' : 'top']: '50%',
          height: `${h}%`,
          background: up ? '#5fe0a0' : '#ff5a5a',
          boxShadow: `0 0 6px ${up ? '#5fe0a0' : '#ff5a5a'}`,
          transition: 'height .6s',
        }}
      />
    </div>
  )
}

/** Чего не хватает — короткой фразой мини-тебя (подсказка над полосками). */
const WANT: Record<NeedKey | 'pills', string> = {
  food: 'Хочу есть →',
  water: 'Хочу пить →',
  sleep: 'Не выспались →',
  tasks: 'Дела ждут →',
  money: 'Траты кусаются →',
  habits: 'Привычки скучают →',
  pills: 'Таблетки! →',
}

export function Needs({ stats, name, stage, days, track, face, onPick }: { stats: Stats; name: string; stage: string; days: number; track?: Partial<Record<Track, boolean>>; face?: string; onPick?: (k: NeedKey | 'pills') => void }) {
  const rows = needRows(stats, track)
  const want = weakest(stats, track)
  // нажатие по полоске — сразу отметка (вода +1) или переход туда, где её поднять; по остальной карточке — профиль
  const pick = (k: NeedKey | 'pills') => (e: React.MouseEvent) => {
    if (!onPick) return
    e.stopPropagation()
    onPick(k)
  }
  const known = rows.map(([, , v]) => v).filter((v): v is number => v !== null)
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 50
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 flex items-end gap-1.5 px-2" style={{ paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}>
      <div className="flex w-[78px] shrink-0 flex-col items-center gap-1 pb-0.5">
        {/* в круге — лицо героя, ромб настроения парит над ним, как над головой персонажа */}
        <div className="s2-puck relative flex h-[70px] w-[70px] items-center justify-center">
          {face ? <img src={face} alt="" className="h-[64px] w-[64px] rounded-full object-cover" /> : <Gem color={MOOD_COLOR[stats.mood]} size={24} />}
          {face && (
            <div className="gem-float pointer-events-none absolute -top-[30px] left-1/2 -translate-x-1/2">
              <Gem color={MOOD_COLOR[stats.mood]} size={14} />
            </div>
          )}
        </div>
        <div className="ps2-hints w-full text-center text-[11px] leading-tight">{days} {lang === 'en' && days === 1 ? 'day' : t('дн.')}</div>
      </div>
      <div className="ps-panel flex min-w-0 flex-1 items-stretch gap-2 px-2.5 pb-2 pt-1.5">
        <MoodMeter value={avg} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="ps-title truncate text-[15px]">{name}</span>
            {want && onPick ? (
              <button className="shrink-0 text-[12px] text-[#ffd86a] active:opacity-60" onClick={pick(want.key)}>
                {t(WANT[want.key])}
              </button>
            ) : (
              <span className="shrink-0 text-[11px] text-[#9aa6c8]">{stage}</span>
            )}
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1.5">
            {rows.map(([key, label, v]) => (
              <div key={key} className={onPick ? 'active:opacity-60' : ''} onClick={pick(key)}>
                <div className="text-[11.5px] leading-none text-[#9aa6c8]">{label}</div>
                <div className="need-bar mt-[4px]">
                  <span style={{ width: `${v ?? 0}%`, background: v === null ? 'transparent' : barColor(v), boxShadow: v === null ? 'none' : `0 0 6px ${barColor(v)}` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Нижний лист с крупным планом предмета: заголовок, содержимое, подсказки кнопок. */
export function Sheet({
  title,
  children,
  onClose,
  hints = [],
  tall = false,
  collapsible = true,
}: {
  title: ReactNode
  children: ReactNode
  onClose: () => void
  hints?: [Parameters<typeof Pad>[0]['k'], ReactNode, (() => void)?][]
  tall?: boolean
  collapsible?: boolean // false — заголовок закрывает лист, а не сворачивает его в полоску (меню паузы)
}) {
  const [min, setMin] = useState(false) // свёрнута до заголовка — видна комната
  const minRef = useRef(min)
  minRef.current = min
  const auto = useRef(false) // свернулась сама при подлёте
  // подлетели к предмету в 3D-комнате — лист сворачивается, чтобы был виден предмет и его меню; «Назад» — раскрывается
  // снова (если свернулся сам, а не пальцем)
  useEffect(() => {
    if (!collapsible) return
    const on = (e: Event) => {
      const f = !!(e as CustomEvent).detail
      if (f && !minRef.current) (auto.current = true), setMin(true)
      else if (!f && auto.current) (auto.current = false), setMin(false)
    }
    window.addEventListener('room-focus', on)
    return () => window.removeEventListener('room-focus', on)
  }, [collapsible])
  const close = () => {
    sfx.back()
    onClose()
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-2" style={{ paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}>
      {/* room-sheet: по ней 3D-комната поднимает кадр над листом (Room3D, RoomScene) */}
      <div className={`room-sheet ps-panel sheet-in flex flex-col ${min ? '!h-auto' : tall ? 'h-[72vh]' : 'max-h-[62vh]'}`}>
        <button
          className="ps2-bar flex items-center px-4 py-1.5 text-left text-[16px]"
          onClick={() => {
            if (!collapsible) return close()
            sfx.move()
            setMin(!min)
          }}
          aria-label={min ? t('Развернуть') : t('Свернуть')}
        >
          <span className="flex-1">{title}</span>
          {collapsible && <span className="text-[12px] opacity-80">{min ? '▲' : '▼'}</span>}
        </button>
        {!min && <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">{children}</div>}
        <div className="border-t border-[#6aa8ff]/20">
          <Hints items={[...hints, ['o', t('Назад'), close]]} />
        </div>
      </div>
    </div>
  )
}

/** Игровое диалоговое окно: имя говорящего и текст с «печатью». */
export function DialogBox({ name, text, onDone }: { name: string; text: string; onDone: () => void }) {
  const [n, setN] = useState(0)
  // пока говорит мини-ты — подписи сцены прячутся (Stage): реплика не ложится поверх «Это …», а сменяет её
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('say-shown', { detail: true }))
    return () => void window.dispatchEvent(new CustomEvent('say-shown', { detail: false }))
  }, [])
  useEffect(() => {
    setN(0)
    const id = setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), 28)
    const t = setTimeout(onDone, 3500 + text.length * 45)
    return () => {
      clearInterval(id)
      clearTimeout(t)
    }
  }, [text, onDone])
  return (
    <div className="fixed inset-x-0 z-30 px-3" style={{ bottom: 'calc(168px + env(safe-area-inset-bottom))' }} onClick={onDone}>
      <div className="ps-panel relative px-4 pb-3 pt-2">
        <div className="ps-title mb-1 text-[13px]">{name}</div>
        <div className="min-h-[44px] text-[17px] leading-snug">{text.slice(0, n)}</div>
        <div className="absolute bottom-1 right-2">
          <Pad k="x" size={16} />
        </div>
      </div>
    </div>
  )
}
