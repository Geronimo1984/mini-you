import { useState } from 'react'
import { Sheet } from '../hud/Hud'
import { sfx } from '../hud/sfx'
import { addDays, dayKey, parseDay, plural } from '../lib/date'
import { gx } from '../lib/gender'
import { habitRun } from '../lib/stickers'
import { uid, useStore } from '../lib/store'
import type { Habit } from '../lib/types'
import { AddLine, Muted } from './common'
import { t } from '../lib/i18n'

const WD = [t('пн'), t('вт'), t('ср'), t('чт'), t('пт'), t('сб'), t('вс')]

/** Календарь на стене: каждая привычка — листок, дни зачёркнуты красным маркером. */
export function CalendarPanel({ onClose, only }: { onClose: () => void; only?: Habit['kind'] }) {
  const { state, update } = useStore()
  const [kind, setKind] = useState<Habit['kind']>(only ?? 'good')
  const g = (t: string) => gx(t, state.look?.gender)
  const today = dayKey()
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13))

  const toggle = (h: Habit) => {
    const marked = h.marks.includes(today)
    if (h.kind === 'good' && !marked) sfx.sticker()
    else sfx.move()
    update((d) => {
      const x = d.habits.find((y) => y.id === h.id)!
      x.marks = marked ? x.marks.filter((m) => m !== today) : [...x.marks, today]
    })
  }

  return (
    <Sheet title={only === 'bad' ? t('Вредные привычки') : only === 'good' ? t('Полезные привычки') : t('Календарь привычек')} onClose={onClose} tall>
      <div className={`s2-tabs !mb-2 ${only ? 'hidden' : ''}`}>
        {(['good', 'bad'] as const).map((k) => (
          <button key={k} className={`s2-tab ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
            {k === 'good' ? t('Полезная') : t('Бросаю')}
          </button>
        ))}
      </div>
      <AddLine
        placeholder={kind === 'good' ? t('Зарядка, чтение, прогулка…') : t('Сигареты, сладкое, думскроллинг…')}
        onAdd={(name) => update((d) => void d.habits.push({ id: uid(), name, kind, since: today, marks: [] }))}
      />
      <div className="mt-3 flex flex-col gap-3">
        {state.habits.filter((h) => !only || h.kind === only).map((h) => {
          const run = habitRun(h, today)
          const marked = h.marks.includes(today)
          return (
            <div key={h.id} className="paper overflow-hidden rounded-sm">
              <div className={`flex items-center justify-between px-3 py-1.5 text-white ${h.kind === 'good' ? 'bg-[#c03028]' : 'bg-[#2a4a9a]'}`}>
                <span className="truncate text-[16px] font-bold">{h.name}</span>
                <span className="shrink-0 text-[13px]">
                  {h.kind === 'good' ? t('серия') : t('без срывов')} {run} {plural(run, t('день'), t('дня'), t('дней'))}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 px-3 py-2">
                {days.map((dk) => {
                  const on = h.marks.includes(dk)
                  const before = dk < h.since
                  const good = h.kind === 'good' ? on : !on && !before
                  return (
                    <div key={dk} className={`relative flex h-8 flex-col items-center justify-center rounded-sm text-[11px] ${dk === today ? 'ring-2 ring-[#2a2418]' : 'bg-black/5'} ${before ? 'opacity-30' : ''}`}>
                      <span className="leading-none">{parseDay(dk).getDate()}</span>
                      <span className="text-[9px] leading-none opacity-60">{WD[(parseDay(dk).getDay() + 6) % 7]}</span>
                      {good && !before && <span className="absolute inset-0 flex items-center justify-center text-[22px] font-black leading-none text-[#d02020]/80">✕</span>}
                      {h.kind === 'bad' && on && <span className="absolute inset-0 flex items-center justify-center text-[20px] leading-none text-[#806020]">○</span>}
                    </div>
                  )
                })}
              </div>
              <div className="flex gap-2 px-3 pb-2">
                <button className="flex-1 rounded bg-[#2a2418] py-1.5 text-[14px] font-bold text-white active:opacity-70" onClick={() => toggle(h)}>
                  {h.kind === 'good' ? (marked ? g(t('✓ Сделано сегодня')) : g(t('Сделал{|а} сегодня'))) : marked ? g(t('Отменить срыв')) : g(t('Сорвал{ся|ась}'))}
                </button>
                <button className="rounded bg-black/10 px-3 text-[13px]" onClick={() => update((d) => void (d.habits = d.habits.filter((x) => x.id !== h.id)))}>
                  ✕
                </button>
              </div>
            </div>
          )
        })}
        {state.habits.length === 0 && <Muted>{t('Листков пока нет. Добавь полезную привычку или ту, от которой отказываешься.')}</Muted>}
        <Muted>{t('Срыв — не провал. Мини-ты не ругается: серия просто начнётся заново.')}</Muted>
      </div>
    </Sheet>
  )
}
