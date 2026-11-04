import { addDays, dayKey, type DayKey } from '../lib/date'
import { gx } from '../lib/gender'
import { t } from '../lib/i18n'
import { computeStats, dayLog, spentOn } from '../lib/pet'
import type { State } from '../lib/types'
import { barColor } from './Hud'
import { sfx } from './sfx'

// Утренние окна главной комнаты: «как спалось?» (сон без кнопок «лечь/встать») и итоги прошедшего дня с неделей.
// Оба — в стиле PS2-меню, отвечаются одним нажатием, без упрёков.

/** Утром: сколько спала — одной кнопкой. */
export function SleepAsk({ gender, onPick, onSkip }: { gender?: 'm' | 'f'; onPick: (h: number) => void; onSkip: () => void }) {
  return (
    <div className="fixed inset-0 z-[68] flex items-center justify-center bg-black/50 px-6">
      <div className="ps-panel sheet-in w-full max-w-[360px]">
        <div className="ps2-bar px-4 py-2">{new Date().getHours() >= 5 && new Date().getHours() < 14 ? t('Доброе утро') : t('Как спалось?')}</div>
        <div className="px-4 pb-1 pt-3 text-[15px]">{gx(t('Сколько ты спал{|а} этой ночью?'), gender)}</div>
        <div className="grid grid-cols-4 gap-1.5 px-3 py-3">
          {[4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
            <button key={h} className="ps-btn !px-0 text-[15px]" onClick={() => (sfx.select(), onPick(h))}>
              {h === 11 ? '11+' : h} {t('ч')}
            </button>
          ))}
        </div>
        <button className="ps-item justify-center border-t border-[#6aa8ff]/20 !py-2 text-[13px]" onClick={() => (sfx.back(), onSkip())}>
          {t('Не помню')}
        </button>
      </div>
    </div>
  )
}

/** Итоги дня: что получилось — и неделя цветными днями (по настроению мини-тебя к вечеру). Утром в том же окне —
 *  «сколько спала?» (onSleep): одно окно вместо двух. */
export function Summary({ state, day, onClose, onSleep, gender }: { state: State; day: DayKey; onClose: () => void; onSleep?: (h: number) => void; gender?: 'm' | 'f' }) {
  const log = dayLog(state, day)
  const on = (k: keyof State['settings']['track']) => state.settings.track?.[k] !== false
  const tasks = state.tasks.filter((x) => x.day === day || x.doneDay === day)
  const habits = state.habits.filter((h) => h.kind === 'good')
  const lines: [string, string][] = []
  if (on('food')) lines.push([t('Еда'), log.meals.length ? t('{0} раз', log.meals.length) : '—'])
  if (on('water')) lines.push([t('Вода'), `${log.water}/${state.settings.waterGoal}`])
  if (on('sleep')) lines.push([t('Сон'), log.sleepH !== undefined ? t('{0} ч', log.sleepH) : '—'])
  if (on('tasks') && tasks.length) lines.push([t('Дела'), `${tasks.filter((x) => x.done).length}/${tasks.length}`])
  if (on('habits') && habits.length) lines.push([t('Привычки'), `${habits.filter((h) => h.marks.includes(day)).length}/${habits.length}`])
  if (on('pills') && state.settings.pills.length) lines.push([t('Таблетки'), `${log.pills.length}/${state.settings.pills.length}`])
  if (on('money') && spentOn(state, day)) lines.push([t('Траты'), `${spentOn(state, day)} ₽`])
  // неделя: семь дней до выбранного, цвет — общее настроение к 21:00 того дня
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((k) => {
    const [y, m, d] = k.split('-').map(Number)
    const active = state.activeDays.includes(k)
    return { k, d, v: active ? computeStats(state, new Date(y, m - 1, d, 21)).total : null }
  })
  const best = lines.length ? null : t('День без отметок — тоже день.')
  return (
    <div className="fixed inset-0 z-[67] flex items-center justify-center bg-black/50 px-6" onClick={onClose}>
      <div className="ps-panel sheet-in w-full max-w-[360px]" onClick={(e) => e.stopPropagation()}>
        <div className="ps2-bar px-4 py-2">{day === dayKey() ? t('Итоги сегодня') : t('Итоги вчера')}</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 px-4 py-3 text-[14px]">
          {lines.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2">
              <span className="text-[#9aa6c8]">{k}</span>
              <span>{v}</span>
            </div>
          ))}
          {best && <div className="col-span-2 text-[#9aa6c8]">{best}</div>}
        </div>
        <div className="px-4 pb-1 text-[12px] tracking-[0.2em] text-[#bfd4ff]">{t('НЕДЕЛЯ')}</div>
        <div className="flex gap-1.5 px-4 pb-3">
          {week.map(({ k, d, v }) => (
            <div key={k} className="flex flex-1 flex-col items-center gap-1">
              <div className="h-8 w-full rounded-sm" style={{ background: v === null ? 'rgba(255,255,255,0.06)' : barColor(v), boxShadow: v === null ? 'none' : `0 0 6px ${barColor(v)}` }} />
              <span className="text-[11px] text-[#9aa6c8]">{d}</span>
            </div>
          ))}
        </div>
        {onSleep && (
          <>
            <div className="border-t border-[#6aa8ff]/20 px-4 pb-1 pt-2.5 text-[14px]">{gx(t('Сколько ты спал{|а} этой ночью?'), gender)}</div>
            <div className="grid grid-cols-4 gap-1.5 px-3 pb-3 pt-1">
              {[4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
                <button key={h} className="ps-btn !px-0 text-[14px]" onClick={() => (sfx.select(), onSleep(h), onClose())}>
                  {h === 11 ? '11+' : h} {t('ч')}
                </button>
              ))}
            </div>
          </>
        )}
        <button className="ps-item justify-center border-t border-[#6aa8ff]/20 !py-2" onClick={() => (sfx.select(), onClose())}>
          {onSleep ? t('Не помню') : t('Дальше')}
        </button>
      </div>
    </div>
  )
}
