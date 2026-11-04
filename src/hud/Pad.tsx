import type { ReactNode } from 'react'

// Кнопки-подсказки внизу меню, как в системном меню PS2: серый кружок с цветным значком.

export type PadKey = 'x' | 'o' | 'tri' | 'sq'

const COLOR: Record<PadKey, string> = { x: '#9aa6ff', o: '#ff5a5a', tri: '#3fd08a', sq: '#ff7ac8' }

export function Pad({ k, size = 20 }: { k: PadKey; size?: number }) {
  const c = COLOR[k]
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="inline-block shrink-0" aria-hidden>
      <defs>
        <radialGradient id={`pad-${k}`} cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#5a5a62" />
          <stop offset="1" stopColor="#24242a" />
        </radialGradient>
      </defs>
      <circle cx="10" cy="10" r="9.5" fill={`url(#pad-${k})`} />
      {k === 'x' && <path d="M6.4 6.4 L13.6 13.6 M13.6 6.4 L6.4 13.6" stroke={c} strokeWidth="2" strokeLinecap="round" />}
      {k === 'o' && <circle cx="10" cy="10" r="4.4" fill="none" stroke={c} strokeWidth="2" />}
      {k === 'tri' && <path d="M10 5.4 L14.6 13.4 L5.4 13.4 Z" fill="none" stroke={c} strokeWidth="1.9" strokeLinejoin="round" />}
      {k === 'sq' && <rect x="6" y="6" width="8" height="8" fill="none" stroke={c} strokeWidth="1.9" />}
    </svg>
  )
}

/** Строка подсказок «✕ Выбрать  ○ Назад». Каждая подсказка — ещё и кнопка. */
export function Hints({ items }: { items: [PadKey, ReactNode, (() => void)?][] }) {
  return (
    <div className="ps2-hints flex items-center justify-center gap-4 px-2 py-1 text-[15px]">
      {/* кнопки — с запасом под палец (44 px), значок крупнее */}
      {items.map(([k, label, fn], i) => (
        <button key={i} className="flex min-h-[44px] items-center gap-2 px-1.5 active:opacity-60" onClick={fn} disabled={!fn}>
          <Pad k={k} size={22} />
          {label}
        </button>
      ))}
    </div>
  )
}
