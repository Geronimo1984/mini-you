import { useEffect, useMemo, useRef, useState } from 'react'
import { Pad } from './Pad'
import { sfx, unlockAudio } from './sfx'
import { t } from '../lib/i18n'

// Заставка в духе консоли начала 2000-х: тёмная комната, светящиеся башни
// из кубов, частицы, затем проверка карты памяти. Нажатие пропускает.

type Step = 'press' | 'towers' | 'logo' | 'card'

export function Boot({ onDone, hasSave }: { onDone: () => void; hasSave: boolean }) {
  const [step, setStep] = useState<Step>('press')
  const [card, setCard] = useState(0)
  const done = useRef(onDone)
  done.current = onDone

  const towers = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        x: (i % 9) * 11 + ((i * 7) % 5),
        z: Math.floor(i / 9) * 22 + ((i * 3) % 7),
        h: 18 + ((i * 37) % 60),
        d: ((i * 13) % 20) / 10,
      })),
    [],
  )

  useEffect(() => {
    if (step === 'towers') {
      const t = setTimeout(() => setStep('logo'), 3200)
      return () => clearTimeout(t)
    }
    if (step === 'logo') {
      const t = setTimeout(() => setStep('card'), 2600)
      return () => clearTimeout(t)
    }
    if (step === 'card') {
      const id = setInterval(() => setCard((c) => Math.min(30, c + 1)), 60)
      const end = setTimeout(() => {
        sfx.save()
        done.current()
      }, 2300)
      return () => {
        clearInterval(id)
        clearTimeout(end)
      }
    }
  }, [step])

  const tap = () => {
    if (step === 'press') {
      unlockAudio()
      sfx.boot()
      setStep('towers')
    } else if (step !== 'card') {
      setStep('card')
    }
  }

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden bg-black" onClick={tap}>
      {step === 'press' && (
        <div className="ps2-hints flex h-full flex-col items-center justify-center gap-4">
          <div className="text-[13px] tracking-[0.3em] text-[#9aa6c8]">{t('ДЛЯ ЗАПУСКА')}</div>
          <div className="flex items-center gap-2 text-[17px] text-[#3fc6ff]">
            <Pad k="x" /> {t('коснитесь экрана')}
          </div>
        </div>
      )}

      {(step === 'towers' || step === 'logo') && (
        <div className="absolute inset-0" style={{ perspective: '420px', background: 'radial-gradient(ellipse at 50% 70%, #0c1a4a 0%, #000 70%)' }}>
          <div className="absolute inset-x-[-40%] bottom-[-10%] h-[90%]" style={{ transform: 'rotateX(62deg)', transformStyle: 'preserve-3d' }}>
            {towers.map((t, i) => (
              <div
                key={i}
                className="boot-tower absolute"
                style={{
                  left: `${t.x}%`,
                  bottom: `${t.z}%`,
                  height: `${t.h}%`,
                  animationDelay: `${t.d}s`,
                }}
              />
            ))}
          </div>
          {Array.from({ length: 26 }, (_, i) => (
            <span
              key={i}
              className="boot-spark absolute rounded-full"
              style={{ left: `${(i * 37) % 100}%`, top: `${30 + ((i * 53) % 60)}%`, animationDelay: `${(i % 9) * 0.35}s` }}
            />
          ))}
          <div className={`absolute inset-0 flex flex-col items-center justify-center transition-opacity duration-1000 ${step === 'logo' ? 'opacity-100' : 'opacity-0'}`}>
            <div className="boot-logo text-[54px] font-black italic tracking-tight text-white">mini-you</div>
            <div className="mt-1 text-[12px] tracking-[0.5em] text-[#9ab8ff]">{t('ЦИФРОВОЙ ДВОЙНИК')}</div>
          </div>
        </div>
      )}

      {step === 'card' && (
        <div className="ps2-studio relative h-full">
          <div className="ps2-top absolute inset-x-0 top-0 flex items-start justify-between px-4 pb-4 text-[16px]" style={{ paddingTop: 'calc(48px + env(safe-area-inset-top))' }}>
            <span className="ps2-tag">PS2</span>
            <span className="text-[#e6e04a]">
              {t('Карта памяти')} <span className="text-[0.72em]">(PS2)</span>/1
            </span>
          </div>
          <div className="flex h-full flex-col items-center justify-center px-8">
            <div className="ps2-card on" />
            <div className="ps2-hints mt-10 text-center text-[17px]">{hasSave ? t('Загрузка данных…') : t('Проверка карты памяти…')}</div>
            <div className="need-bar mt-4 w-full max-w-[240px]">
              <span style={{ width: `${Math.min(100, (card / 30) * 100)}%`, background: '#3fc6ff', boxShadow: '0 0 6px #3fc6ff' }} />
            </div>
            <div className="ps2-hints mt-4 text-center text-[12px] text-[#ccc]">{t('Не вынимайте карту памяти и не выключайте устройство.')}</div>
          </div>
        </div>
      )}
    </div>
  )
}
