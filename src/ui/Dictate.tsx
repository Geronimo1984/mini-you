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
  onvoice?: (() => void) | null // приложение для Mac: слышен голос (в браузере такого нет)
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecCtor = new () => Rec
const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition

/** Текст приходит по ходу речи: s — всё, что услышано к этой минуте, was — что уже вставлено этой же записью. */
type OnText = (s: string, was: string) => void

function useDictation(onText: OnText) {
  const [on, setOn] = useState(false)
  const rec = useRef<Rec | null>(null)
  const stop = useRef(() => {})
  const cb = useRef(onText)
  cb.current = onText
  useEffect(
    () => () => {
      const r = rec.current
      if (r) (r.onresult = r.onend = r.onerror = r.onvoice = null), r.abort() // поле закрыли — текст уже некуда вставлять
    },
    [],
  )
  const toggle = () => {
    if (!Speech) return
    if (on) return stop.current()
    const r = new Speech()
    // говорят обычно на своём языке, даже если интерфейс игры английский: у кого система русская — распознаём русский
    r.lang = /^ru/i.test(navigator.language) ? 'ru-RU' : locale
    r.interimResults = true
    r.continuous = false
    // Safari и приложение для Mac сами конец фразы не ловят и «окончательный» текст могут не прислать: берём последний
    // услышанный вариант; 3,5 с без голоса и нового текста — фраза закончена (1,6 с обрывали на полуслове); если молчат
    // с самого начала — выключаем через 8 с
    let shown = ''
    let over = false
    let timer = window.setTimeout(() => halt(), 8000)
    r.onresult = (e) => {
      if (over) return
      const text = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim()
      if (text && text !== shown) cb.current(text, shown), (shown = text)
      wait()
    }
    let halting = false
    const wait = () => {
      if (halting || over) return
      clearTimeout(timer)
      timer = window.setTimeout(halt, shown ? 3500 : 8000)
    }
    r.onvoice = wait
    const finish = () => {
      clearTimeout(timer)
      if (over) return // onerror и onend приходят оба
      over = true
      setOn(false)
    }
    // о конце записи браузер может и не сообщить — тогда кнопка осталась бы нажатой, и второй раз не включить
    const halt = () => {
      halting = true
      r.stop()
      clearTimeout(timer)
      timer = window.setTimeout(finish, 2000)
    }
    stop.current = halt
    r.onend = r.onerror = finish
    rec.current = r
    sfx.select()
    r.start()
    setOn(true)
  }
  return { on, toggle }
}

/** Дописать надиктованное к тексту поля через пробел; следующий вариант фразы заменяет прежний (was). Поле за это
 *  время поправили руками или уже отправили — не трогаем. */
export const append = (s: string, was = '') => (v: string) => {
  if (was && !v.endsWith(was)) return v
  const before = (was ? v.slice(0, -was.length) : v).trimEnd()
  return before ? `${before} ${s}` : s
}

export function MicButton({ onText, kind = 'ps2' }: { onText: OnText; kind?: 'ps2' | 'win95' }) {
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
    <button type="button" className={`relative shrink-0 self-center rounded-full after:absolute after:-inset-[6px] after:content-[''] active:opacity-60 ${on ? 'mic-rec' : ''}`} onClick={toggle} aria-label={label} title={label}>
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
