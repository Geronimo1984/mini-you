import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '../hud/Hud'
import { sfx } from '../hud/sfx'
import { dayKey, humanDay } from '../lib/date'
import { uid, useStore } from '../lib/store'
import { AddLine, Muted } from './common'
import { t } from '../lib/i18n'

const COLORS = ['#fff38a', '#ffd0dc', '#d8f5c0', '#cfe6ff']
// доска не растёт с каждой запиской: записки мельчают и встают в больше колонок; только когда мельчать некуда,
// доска вырастает, а комната за ней отдаляется (room-squeeze) — кадр виден целиком
const BOARD_H = 0.26 // высота доски, доля экрана
const MIN_NOTE = 54 // меньше записка нечитаема, px
const MAX_COLS = 4

/** Пробковая доска: каждое дело — записка. Сделал — на записке штамп. */
export function BoardPanel({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { state, update } = useStore()
  const today = dayKey()
  const list = state.tasks.filter((task) => (!task.done && task.day <= today) || (task.done && task.doneDay === today))
  const done = list.filter((task) => task.done).length
  const boardRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  const [open, setOpen] = useState<string | null>(null) // записка, развёрнутая на весь экран
  useLayoutEffect(() => {
    const el = boardRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // колонок столько, чтобы записки уместились в доску; не влезают и в четыре — доска растёт
  const H = Math.round(window.innerHeight * BOARD_H)
  const GAP = 10
  let cols = 2
  while (cols < MAX_COLS && Math.ceil(list.length / cols) * (MIN_NOTE + GAP) > H) cols++
  const rows = Math.max(1, Math.ceil(list.length / cols))
  const noteH = Math.max(MIN_NOTE, Math.min(110, (H - GAP * (rows - 1) - 24) / rows))
  const boardH = Math.max(H, rows * (noteH + GAP) + 24)
  const font = cols >= 4 ? 12 : cols === 3 ? 14 : 16
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('room-squeeze', { detail: boardH / H })) // доска выросла — комната отдаляется
  }, [boardH, H])
  useEffect(() => () => void window.dispatchEvent(new CustomEvent('room-squeeze', { detail: 1 })), [])
  const opened = list.find((x) => x.id === open)

  return (
    <Sheet title={t('Доска дел · {0}/{1}', done, list.length)} onClose={onClose} tall>
      <AddLine placeholder={t('Что сделать сегодня?')} onAdd={(title) => update((d) => void d.tasks.push({ id: uid(), title, day: today, done: false }))} />
      <div
        ref={boardRef}
        className="mt-4 grid rounded-md p-3"
        style={{ background: 'repeating-radial-gradient(circle at 30% 30%, #c08a50 0 2px, #b07a40 2px 5px)', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: `${noteH}px`, gap: GAP, minHeight: boardH }}
      >
        {list.map((task, n) => (
          <div
            key={task.id}
            className="paper relative overflow-hidden px-2 pb-1 pt-2.5"
            style={{ background: COLORS[n % 4], transform: `rotate(${((n * 53) % 9) - 4}deg)` }}
            onClick={() => {
              const was = task.done
              update((d) => {
                const x = d.tasks.find((y) => y.id === task.id)!
                x.done = !x.done
                x.doneDay = x.done ? today : undefined
              })
              if (!was) {
                sfx.sticker()
                onDone()
              } else sfx.back()
            }}
          >
            <span className="absolute left-1/2 top-[-5px] h-3 w-3 -translate-x-1/2 rounded-full bg-[#2050d0] shadow" />
            <div
              className={`font-bold leading-tight ${task.done ? 'line-through opacity-50' : ''}`}
              style={{ fontSize: font, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: Math.max(1, Math.floor((noteH - 18) / (font * 1.2))), overflow: 'hidden' }}
            >
              {task.title}
            </div>
            {task.title.length > (noteH / (font * 1.2)) * ((width / cols) / (font * 0.55)) * 0.8 && (
              // текст не влезает — развернуть записку на весь экран
              <button
                className="absolute bottom-0.5 left-0.5 rounded bg-black/10 px-1.5 text-[15px] leading-tight opacity-80"
                onClick={(e) => {
                  e.stopPropagation()
                  sfx.move()
                  setOpen(task.id)
                }}
                aria-label={t('Развернуть записку')}
              >
                ⤢
              </button>
            )}
            {task.day < today && !task.done && <div className="mt-1 text-[11px] italic opacity-70">{t('с')} {humanDay(task.day)}</div>}
            {task.done && (
              <div className="absolute bottom-2 right-2 rotate-[-12deg] rounded border-2 border-[#c02020] px-1.5 text-[13px] font-black tracking-wider text-[#c02020] opacity-90">
                {t('ГОТОВО')}
              </div>
            )}
            <button
              className="absolute right-1 top-1 px-1 text-[12px] opacity-50"
              onClick={(e) => {
                e.stopPropagation()
                update((d) => void (d.tasks = d.tasks.filter((x) => x.id !== task.id)))
              }}
              aria-label={t('Снять записку')}
            >
              ✕
            </button>
          </div>
        ))}
        {list.length === 0 && <div style={{ gridColumn: `span ${cols}` }} className="py-6 text-center text-[15px] font-bold text-[#3a2410]">{t('Доска пустая. Приколи одно маленькое дело.')}</div>}
      </div>
      {opened &&
        // записка на весь экран (поверх всего, не внутри панели): длинный текст целиком; нажатие мимо или «✕» — закрыть
        createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={() => (sfx.back(), setOpen(null))}>
          <div className="paper relative max-h-[80vh] w-full max-w-[420px] overflow-y-auto px-5 pb-5 pt-6" style={{ background: COLORS[list.indexOf(opened) % 4] }} onClick={(e) => e.stopPropagation()}>
            <span className="absolute left-1/2 top-[-6px] h-4 w-4 -translate-x-1/2 rounded-full bg-[#2050d0] shadow" />
            <button className="absolute right-2 top-2 px-1 text-[14px] opacity-60" onClick={() => (sfx.back(), setOpen(null))} aria-label={t('Свернуть')}>
              ✕
            </button>
            <div className={`whitespace-pre-wrap text-[20px] font-bold leading-snug ${opened.done ? 'line-through opacity-60' : ''}`}>{opened.title}</div>
          </div>
        </div>,
          document.body,
        )}
      <div className="mt-3">
        {/* коротко, в одну-две строки: длинная подсказка уходила под край листа и обрезалась */}
        <Muted>{t('Нажми на записку — дело сделано. Несделанное переедет на завтра.')}</Muted>
      </div>
    </Sheet>
  )
}
