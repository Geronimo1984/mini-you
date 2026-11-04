import { EN } from './en'

// Язык интерфейса: английский по умолчанию, русский — в настройках. Тексты в коде написаны по-русски
// и служат ключами словаря; t() подставляет перевод и значения {0}, {1}… Смена языка перезагружает страницу.

export type Lang = 'en' | 'ru'
const KEY = 'mini-ty:lang' // ключ хранилища прежний — сохраняется выбор у старых пользователей

function read(): Lang {
  if (import.meta.env.MODE === 'test') return 'ru' // тесты проверяют русские родовые формы
  try {
    return localStorage.getItem(KEY) === 'ru' ? 'ru' : 'en'
  } catch {
    return 'en'
  }
}

export const lang: Lang = read()

export function setLang(l: Lang): void {
  try {
    localStorage.setItem(KEY, l)
  } catch {
    // хранилище недоступно — язык останется до перезагрузки
  }
  location.reload()
}

export function t(ru: string, ...args: (string | number)[]): string {
  const s = lang === 'en' ? (EN[ru] ?? ru) : ru
  return args.length ? s.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? '')) : s
}

/** Числа и деньги в формате языка. */
export const locale = lang === 'en' ? 'en-US' : 'ru-RU'
