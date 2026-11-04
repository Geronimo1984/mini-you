import { useEffect, useRef } from 'react'
import { dayKey } from './date'
import { giftLeft } from './gifts'
import { t } from './i18n'
import { dayLog } from './pet'
import type { State } from './types'

// Напоминания: мягкие уведомления браузера, пока игра открыта или свёрнута в фоне (без своего сервера push-уведомлений
// после закрытия вкладки не бывает). Каждое — не чаще своего интервала; когда игра на экране, не мешают.

const SENT = 'mini-ty:remind'

/** Разрешение на уведомления: спрашивается по нажатию (браузер иначе не покажет вопрос). */
export async function askNotify(): Promise<boolean> {
  if (!('Notification' in window)) return false
  if (Notification.permission === 'granted') return true
  return (await Notification.requestPermission()) === 'granted'
}

async function show(title: string, body: string, tag: string) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(title, { body, tag, icon: './icons/icon-192.png' })
    else new Notification(title, { body, tag })
  } catch {
    // уведомления недоступны — молча
  }
}

function sent(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

export function useReminders(state: State, name: string) {
  const ref = useRef(state)
  ref.current = state
  useEffect(() => {
    const check = () => {
      const s = ref.current
      if (!s.settings.notify || !s.look || !('Notification' in window) || Notification.permission !== 'granted') return
      if (!document.hidden) return // на экране — мини-ты и так видна
      const now = new Date()
      const h = now.getHours()
      const today = dayKey(now)
      const log = dayLog(s, today)
      const last = sent()
      const due = (key: string, everyH: number) => Date.now() - (last[key] ?? 0) > everyH * 3600000
      const mark = (key: string) => {
        last[key] = Date.now()
        try {
          localStorage.setItem(SENT, JSON.stringify(last))
        } catch {
          // не запомнится — может повториться
        }
      }
      const on = (k: keyof State['settings']['track']) => s.settings.track?.[k] !== false
      const title = t('мини-{0}', name)
      // вода: днём, если отстаём от плана больше чем на 2 стакана — раз в 2 часа
      const expected = (s.settings.waterGoal * Math.min(1, Math.max(0, h - 8))) / 13
      if (on('water') && h >= 10 && h < 22 && log.water < expected - 2 && due('water', 2)) {
        mark('water')
        return void show(title, t('Стаканчик воды? 💧'), 'water')
      }
      // таблетки: после полудня, если что-то не принято — раз в день
      if (on('pills') && s.settings.pills.length && h >= 12 && log.pills.length < s.settings.pills.length && due('pills', 20)) {
        mark('pills')
        return void show(title, t('Не забудь таблетки 💊'), 'pills')
      }
      // сон: в 23 — раз в день
      if (on('sleep') && h >= 23 && s.sleepSince === undefined && due('sleep', 20)) {
        mark('sleep')
        return void show(title, t('Уже поздно. Пора спать 🌙'), 'sleep')
      }
      // подарок готов — раз в день
      if (giftLeft() === 0 && due('gift', 20)) {
        mark('gift')
        return void show(title, t('Тебя ждёт подарок 🎁'), 'gift')
      }
    }
    const id = setInterval(check, 10 * 60 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [name])
}
