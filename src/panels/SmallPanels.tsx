import { useEffect, useState } from 'react'
import { Sheet } from '../hud/Hud'
import { Pad } from '../hud/Pad'
import { isMuted, setMuted, sfx } from '../hud/sfx'
import { dayKey, humanDay } from '../lib/date'
import { gx } from '../lib/gender'
import { dayLog } from '../lib/pet'
import { STICKERS } from '../lib/stickers'
import { dayOf, useStore } from '../lib/store'
import { Icon } from '../ui/icons'
import { AddLine, Muted } from './common'
import { t } from '../lib/i18n'

/** Аптечка: рецепт на бумаге с галочками. */
export function PillsPanel({ onClose, onTake }: { onClose: () => void; onTake: () => void }) {
  const { state, update } = useStore()
  const today = dayKey()
  const taken = dayLog(state, today).pills
  return (
    <Sheet title={t('Аптечка')} onClose={onClose}>
      <div className="paper rounded-sm px-4 py-3">
        <div className="mb-2 border-b border-dashed border-[#2a2418]/40 pb-1 text-[13px] italic">{t('Принять сегодня,')} {humanDay(today)}</div>
        {state.settings.pills.map((p) => {
          const on = taken.includes(p)
          return (
            <div key={p} className="flex items-center gap-3 py-1.5">
              <button
                className="flex flex-1 items-center gap-3 text-left text-[17px]"
                onClick={() => {
                  if (!on) {
                    sfx.select()
                    onTake()
                  }
                  update((d) => {
                    const l = dayOf(d, today)
                    l.pills = on ? l.pills.filter((x) => x !== p) : [...l.pills, p]
                  })
                }}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-sm border-2 border-[#2a2418] text-[18px] font-black text-[#d02020]">{on ? '✓' : ''}</span>
                <span className={on ? 'line-through opacity-60' : ''}>{p}</span>
              </button>
              <button className="text-[13px] opacity-50" onClick={() => update((d) => void (d.settings.pills = d.settings.pills.filter((x) => x !== p)))}>
                ✕
              </button>
            </div>
          )
        })}
        {state.settings.pills.length === 0 && <div className="py-2 text-[15px] italic">{t('Аптечка пуста. Добавь, что принимаешь каждый день.')}</div>}
      </div>
      <div className="mt-3">
        <AddLine placeholder={t('Витамин D, омега-3…')} onAdd={(p) => update((d) => void (d.settings.pills = [...new Set([...d.settings.pills, p])]))} />
      </div>
    </Sheet>
  )
}

const MOODS: [number, string, string][] = [
  [5, t('Отлично'), t('Ура! Я тоже сияю.')],
  [4, t('Хорошо'), t('Как хорошо! Пусть так и будет.')],
  [3, t('Так себе'), t('Бывает. Я рядом.')],
  [2, t('Грустно'), t('Обнимаю. Может, чай и плед?')],
  [1, t('Тяжело'), t('Мне жаль. Ты не од{ин|на}. Давай просто отдохнём.')],
]

export function MoodPanel({ onClose, onPick }: { onClose: () => void; onPick: (reply: string, v: number) => void }) {
  const { state, update } = useStore()
  const cur = dayLog(state, dayKey()).mood
  return (
    <Sheet title={t('Как ты сегодня?')} onClose={onClose}>
      <div className="flex flex-col gap-1">
        {MOODS.map(([v, label, reply]) => (
          <button
            key={v}
            className={`ps-item ${cur === v ? 'on' : ''}`}
            onClick={() => {
              update((d) => void (dayOf(d, dayKey()).mood = v))
              onPick(gx(reply, state.look?.gender), v)
            }}
          >
            <span className="w-24 text-[#ff7a9a]">{'♥'.repeat(v)}</span>
            {label}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

/** Почта: письма от мини-тебя на бумаге. */
export function MailPanel({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore()
  const letters = [...state.letters].reverse()
  const [openId, setOpenId] = useState<string | null>(letters.find((l) => !l.read)?.id ?? null)
  const open = state.letters.find((l) => l.id === openId)

  useEffect(() => {
    if (open && !open.read)
      update((d) => {
        const l = d.letters.find((x) => x.id === open.id)
        if (l) l.read = true
      })
  }, [openId]) // eslint-disable-line

  return (
    <Sheet title={open ? t('Письмо от {0}', humanDay(open.day)) : t('Почта')} onClose={open ? () => setOpenId(null) : onClose} tall>
      {open ? (
        <div className="paper whitespace-pre-line rounded-sm px-5 py-4 text-[17px] leading-snug" style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 25px, rgba(60,90,180,.18) 25px 26px)' }}>
          {open.text}
        </div>
      ) : letters.length === 0 ? (
        <Muted>{t('Писем пока нет. Мини-ты пишет раз в 2–3 дня — ищи конверт под дверью.')}</Muted>
      ) : (
        letters.map((l) => (
          <button key={l.id} className="ps-item" onClick={() => (sfx.select(), setOpenId(l.id))}>
            <Icon name="mail" size={24} />
            <span className={`flex-1 truncate ${l.read ? 'font-normal text-[#b8c8ff]' : ''}`}>{l.text.split('\n')[0]}</span>
            <span className="text-[12px] text-[#b8c8ff]">{humanDay(l.day)}</span>
          </button>
        ))
      )}
    </Sheet>
  )
}

/** Полка трофеев: стикеры и предметы, которые они открывают в комнате. */
export function ShelfPanel({ onClose }: { onClose: () => void }) {
  const { state } = useStore()
  const g = (t: string) => gx(t, state.look?.gender)
  const [sel, setSel] = useState<string | null>(null)
  const s = STICKERS.find((x) => x.id === sel)
  const got = STICKERS.filter((x) => state.stickers[x.id]).length
  return (
    <Sheet title={t('Трофеи · {0}/{1}', got, STICKERS.length)} onClose={onClose} tall>
      {s && (
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[.06] p-3 ring-1 ring-[#2a4a9a]">
          <span className={state.stickers[s.id] ? '' : 'opacity-30 grayscale'}>
            <Icon name={s.icon} size={44} />
          </span>
          <div className="text-[14px]">
            <div className="font-bold">{state.stickers[s.id] ? g(s.title) : t('Ещё закрыт')}</div>
            <div className="text-[#b8c8ff]">{g(s.desc)}</div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-4 gap-2 rounded-lg p-2" style={{ background: 'linear-gradient(180deg, #3a1420, #1a0810)' }}>
        {STICKERS.map((x) => {
          const has = !!state.stickers[x.id]
          return (
            <button key={x.id} className={`flex flex-col items-center gap-1 rounded-md p-1.5 ${sel === x.id ? 'bg-[#1446d0]/40 ring-1 ring-[#6ab0ff]' : ''}`} onClick={() => (sfx.move(), setSel(x.id))}>
              <span className={has ? 'drop-shadow-[0_0_6px_rgba(255,220,120,.7)]' : 'opacity-25 grayscale'}>
                <Icon name={x.icon} size={36} />
              </span>
              <span className="line-clamp-2 text-center text-[10px] font-bold leading-tight">{has ? g(x.title) : '???'}</span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

/** Меню паузы: сохранение на карту памяти, звук, копия, сброс. */
export function MenuPanel({ onClose, onPC, onAbout, onSaved }: { onClose: () => void; onPC: () => void; onAbout: () => void; onSaved: () => void }) {
  const [mute, setMute] = useState(isMuted())
  return (
    <Sheet title={t('Пауза')} onClose={onClose} collapsible={false}>
      <div className="flex flex-col gap-1">
        <button className="ps-item" onClick={onSaved}>
          <Icon name="disk" size={24} /> {t('Сохранить на карту памяти')}
        </button>
        <button
          className="ps-item"
          onClick={() => {
            setMuted(!mute)
            setMute(!mute)
            if (mute) sfx.select()
          }}
        >
          <span className="w-6 text-center text-[18px]">{mute ? '🔇' : '🔊'}</span> {t('Звук:')} {mute ? t('выключен') : t('включён')}
        </button>
        <button className="ps-item" onClick={onPC}>
          <Icon name="coin" size={24} /> {t('Настройки и резервная копия')}
        </button>
        <button className="ps-item" onClick={onAbout}>
          <Icon name="star" size={24} /> {t('Как играть')}
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2 px-2 text-[12px] text-[#b8c8ff]">
        <Pad k="sq" size={16} /> {t('Нажимай на предметы в комнате — у каждого свои действия.')}
      </div>
    </Sheet>
  )
}
