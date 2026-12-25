import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { t } from '../lib/i18n'
import { append, MicButton } from './Dictate'

export function TitleBar({ icon, title, onClose }: { icon?: string; title: string; onClose?: () => void }) {
  return (
    <div className="titlebar flex h-7 items-center gap-1.5 px-1 text-white">
      {icon && <Icon name={icon} size={18} />}
      <span className="flex-1 truncate font-bold tracking-wide">{title}</span>
      <span className="out flex h-[18px] w-5 items-end justify-center pb-[3px] text-black">
        <span className="block h-[2px] w-2 bg-black" />
      </span>
      <span className="out flex h-[18px] w-5 items-center justify-center text-black">
        <span className="block h-2 w-2.5 border border-t-2 border-black" />
      </span>
      <button
        className="out flex h-[18px] w-5 items-center justify-center text-[13px] font-bold leading-none text-black active:translate-x-px active:translate-y-px"
        onClick={onClose}
        aria-label={t('Закрыть')}
      >
        ×
      </button>
    </div>
  )
}

/** Развёрнутое окно экрана: заголовок, строка меню и содержимое с прокруткой. */
export function Window({ icon, title, children, status, onClose }: { icon: string; title: string; children: ReactNode; status?: ReactNode; onClose?: () => void }) {
  return (
    <div className="out flex min-h-0 flex-1 flex-col p-[3px]">
      <TitleBar icon={icon} title={title} onClose={onClose} />
      <div className="scroll-95 min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1">{children}</div>
      {status && <div className="in-gray mx-0.5 mb-0.5 truncate px-2 py-0.5 text-[13px]">{status}</div>}
    </div>
  )
}

export function Dialog({ icon, title, children, onClose }: { icon?: string; title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="out w-full max-w-sm p-[3px]" onClick={(e) => e.stopPropagation()}>
        <TitleBar icon={icon} title={title} onClose={onClose} />
        <div className="scroll-95 max-h-[40vh] overflow-y-auto p-3">{children}</div>
      </div>
    </div>
  )
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: () => void; label?: ReactNode }) {
  return (
    <button className="flex min-h-[30px] items-center gap-2 text-left" onClick={onChange} role="checkbox" aria-checked={checked}>
      <span className="in flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        {checked && (
          <svg width="11" height="9" viewBox="0 0 7 7" shapeRendering="crispEdges">
            <path d="M6 0h1v2h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-2h1v1h1v1h1v-1h1v-1h1v-1h1z" fill="#000" />
          </svg>
        )}
      </span>
      {label}
    </button>
  )
}

/** Прогресс-бар Win95: синие блоки. */
export function Progress({ value, max = 100, color = '#000080' }: { value: number; max?: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0))
  return (
    <div className="in h-[18px] w-full p-[3px]">
      <div
        className="h-full"
        style={{
          width: `${pct * 100}%`,
          backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 8px, transparent 8px 10px)`,
        }}
      />
    </div>
  )
}

export function Group({ title, children, className = '' }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <fieldset className={`groupbox ${className}`}>
      <legend>{title}</legend>
      {children}
    </fieldset>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex items-end gap-0.5 pl-1 pt-1">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`out relative px-3 ${value === id ? 'z-10 -mb-[2px] pb-2 pt-1.5' : 'pb-1 pt-1'}`}
          style={value === id ? { boxShadow: 'inset 1px 1px #fff, inset -1px 0 #0a0a0a, inset -2px 0 #808080' } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Поле ввода + кнопка «Добавить» одной строкой. */
export function AddRow({ placeholder, onAdd, extra }: { placeholder: string; onAdd: (text: string) => void; extra?: ReactNode }) {
  const [text, setText] = useState('')
  const submit = () => {
    const v = text.trim()
    if (!v) return
    onAdd(v)
    setText('')
  }
  return (
    <form
      className="flex gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input className="field min-w-0 flex-1" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
      <MicButton kind="win95" onText={(s, was) => setText(append(s, was))} />
      {extra}
      <button type="submit" className="btn shrink-0">
        <Icon name="plus" size={18} />
      </button>
    </form>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="in-gray px-3 py-4 text-center text-[#404040]">{children}</div>
}
