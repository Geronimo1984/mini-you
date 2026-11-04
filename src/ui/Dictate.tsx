import { useEffect, useRef, useState } from 'react'
import { sfx } from '../hud/sfx'
import { locale, t } from '../lib/i18n'

// Диктовка в текстовое поле: распознавание речи браузера (Web Speech API), язык — язык приложения.
// Две кнопки под два стиля: серый шарик, как кнопки PS2 (поля на панелях), и серая кнопка окон Windows 95.
// Пока идёт запись, микрофон красный и пульсирует.

interface Rec {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecCtor = new () => Rec
const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition

function useDictation(onText: (s: string) => void) {
  const [on, setOn] = useState(false)
  const rec = useRef<Rec | null>(null)
  const cb = useRef(onText)
  cb.current = onText
  useEffect(() => () => rec.current?.abort(), [])
  const toggle = () => {
    if (!Speech) return
    if (on) return rec.current?.stop()
    const r = new Speech()
    r.lang = locale
    r.interimResults = false
    r.continuous = false
    r.onresult = (e) => {
      let s = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) s += e.results[i][0].transcript
      if (s.trim()) cb.current(s.trim())
    }
    r.onend = r.onerror = () => setOn(false)
    rec.current = r
    sfx.select()
    r.start()
    setOn(true)
  }
  return { on, toggle }
}

/** Дописать надиктованное к тексту поля через пробел. */
export const append = (s: string) => (v: string) => (v.trim() ? `${v.trimEnd()} ${s}` : s)

export function MicButton({ onText, kind = 'ps2' }: { onText: (s: string) => void; kind?: 'ps2' | 'win95' }) {
  const { on, toggle } = useDictation(onText)
  if (!Speech) return null // браузер не умеет распознавать речь — кнопки нет
  const label = on ? t('Остановить диктовку') : t('Диктовать')
  if (kind === 'win95')
    return (
      <button type="button" className={`btn w-8 shrink-0 !px-0 ${on ? 'pressed mic-rec' : ''}`} onClick={toggle} aria-label={label} title={label}>
        <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" className="mx-auto" aria-hidden>
          <g fill={on ? '#c00000' : '#000'}>
            <rect x="6" y="1" width="4" height="8" />
            <rect x="4" y="6" width="1" height="3" />
            <rect x="11" y="6" width="1" height="3" />
            <rect x="5" y="9" width="6" height="1" />
            <rect x="7" y="10" width="2" height="3" />
            <rect x="5" y="13" width="6" height="1" />
          </g>
        </svg>
      </button>
    )
  const c = on ? '#ff5a5a' : '#9aa6ff'
  return (
    <button type="button" className={`shrink-0 self-center rounded-full active:opacity-60 ${on ? 'mic-rec' : ''}`} onClick={toggle} aria-label={label} title={label}>
      <svg width="34" height="34" viewBox="0 0 20 20" className="block" aria-hidden>
        <defs>
          <radialGradient id="mic-pad" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#5a5a62" />
            <stop offset="1" stopColor="#24242a" />
          </radialGradient>
        </defs>
        <circle cx="10" cy="10" r="9.5" fill="url(#mic-pad)" />
        <rect x="8" y="4.2" width="4" height="6.6" rx="2" fill="none" stroke={c} strokeWidth="1.5" />
        <path d="M5.8 9.2 a4.2 4.2 0 0 0 8.4 0 M10 13.4 v2" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  )
}
