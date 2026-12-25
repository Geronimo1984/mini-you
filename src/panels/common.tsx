import { useState, type ReactNode } from 'react'
import { sfx } from '../hud/sfx'
import { t } from '../lib/i18n'
import { append, MicButton } from '../ui/Dictate'

export function PsTabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="s2-tabs">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          className={`s2-tab ${value === id ? 'on' : ''}`}
          onClick={() => {
            sfx.move()
            onChange(id)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Поле + кнопка «＋» одной строкой. */
export function AddLine({ placeholder, onAdd, extra }: { placeholder: string; onAdd: (v: string) => void; extra?: ReactNode }) {
  const [v, setV] = useState('')
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!v.trim()) return
        sfx.select()
        onAdd(v.trim())
        setV('')
      }}
    >
      <input className="ps-input min-w-0 flex-1" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} />
      <MicButton onText={(s, was) => setV(append(s, was))} />
      {extra}
      <button type="submit" className="ps-btn !px-3 text-[18px]" aria-label={t('Добавить')}>
        ＋
      </button>
    </form>
  )
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-snug text-[#b8c8ff]">{children}</p>
}
