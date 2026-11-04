import { useEffect, useState } from 'react'
import { BoardPanel } from '../panels/BoardPanel'
import { CalendarPanel } from '../panels/CalendarPanel'
import { PcPanel } from '../panels/PcPanel'
import { t } from '../lib/i18n'
import { Bar } from './GameScenes'
import { habitsBack } from './rooms/habits'
import type { SceneProps } from './GameScenes'
import { Stage } from './Stage'

// Сцены со списками: сам ролик сверху, под ним — привычная панель редактирования.

export function TasksScene({ back, onDone }: SceneProps & { onDone: () => void }) {
  return <Stage id="tasks" ui={<div className="list-scene"><BoardPanel onClose={back} onDone={onDone} /></div>} />
}

export function HabitsScene({ back, kind }: SceneProps & { kind: 'good' | 'bad' }) {
  // комната привычек одна, обе стороны в кадре: в общем виде лист с вкладками, подлетели к стороне — её привычки
  const [side, setSide] = useState<string | null>(null) // good / bad — сторона привычек; tank, music — подлёт к вещи
  useEffect(() => {
    const on = (e: Event) => setSide((e as CustomEvent<string | null>).detail)
    window.addEventListener('habits-side', on)
    return () => window.removeEventListener('habits-side', on)
  }, [])
  // у окна листа нет — улица видна целиком, внизу только «Назад»
  if (side === 'window') return <Stage id={kind === 'good' ? 'habits' : 'bad'} ui={<Bar items={[['o', t('Назад'), habitsBack]]} />} />
  // в общем виде — узкая панель слева, у сторон и вещей — как обычно, снизу
  const narrow = !side ? ' narrow' : ''
  return <Stage id={kind === 'good' ? 'habits' : 'bad'} ui={<div className={`list-scene${narrow}`}><CalendarPanel key={side ?? kind} onClose={side ? habitsBack : back} only={side === 'good' || side === 'bad' ? side : undefined} /></div>} />
}

export function MoneyScene({ back }: SceneProps) {
  // комната видна целиком; окно компьютера — только по нажатию на монитор (или кнопкой внизу)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const on = () => setOpen(true)
    window.addEventListener('pc-open', on)
    return () => window.removeEventListener('pc-open', on)
  }, [])
  return (
    <Stage
      id="money"
      ui={
        open ? (
          <div className="list-scene tall"><PcPanel onClose={() => setOpen(false)} /></div>
        ) : (
          <Bar items={[['x', t('Компьютер'), () => setOpen(true)], ['o', t('Назад'), back]]} />
        )
      }
    />
  )
}
