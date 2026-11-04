import { useState } from 'react'
import { Sheet } from '../hud/Hud'
import { sfx } from '../hud/sfx'
import { MoneyScreen } from '../screens/MoneyScreen'
import { SettingsDialog } from '../screens/SettingsDialog'
import { Icon } from '../ui/icons'
import { t } from '../lib/i18n'

/** Компьютер на столе: внутри монитора — рабочий стол Win95 с программами. */
export function PcPanel({ onClose, start = 'money' }: { onClose: () => void; start?: 'money' | 'desktop' | 'settings' }) {
  const [app, setApp] = useState<'money' | 'desktop'>(start === 'money' ? 'money' : 'desktop')
  const [settings, setSettings] = useState(start === 'settings')

  return (
    <Sheet title={t('Компьютер')} onClose={onClose} tall>
      <div className="flex h-full flex-col rounded-xl bg-gradient-to-b from-[#e4dcc4] to-[#b8ae94] p-3 shadow-[inset_0_2px_0_#fff8e0,inset_0_-3px_0_#8a8270]">
        <div className="win95 relative flex min-h-[30vh] flex-1 flex-col overflow-hidden rounded-[10px] bg-[#008080] p-1.5 shadow-[inset_0_0_24px_rgba(0,0,0,.6)] ring-4 ring-[#2a2a2a]">
          {app === 'desktop' && (
            <div className="grid grid-cols-3 gap-3 p-2 text-[13px] text-white">
              {(
                [
                  ['coin', t('Деньги.exe'), () => setApp('money')],
                  ['disk', t('Панель управления'), () => setSettings(true)],
                ] as [string, string, () => void][]
              ).map(([icon, label, fn]) => (
                <button
                  key={label}
                  className="flex flex-col items-center gap-1 text-center active:bg-[#000080]"
                  onClick={() => {
                    sfx.move()
                    fn()
                  }}
                >
                  <Icon name={icon} size={36} />
                  <span style={{ textShadow: '1px 1px 0 #000' }}>{label}</span>
                </button>
              ))}
            </div>
          )}
          {app === 'money' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <MoneyScreen onClose={() => setApp('desktop')} />
            </div>
          )}
          {settings && (
            <div className="win95">
              <SettingsDialog onClose={() => setSettings(false)} />
            </div>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between px-1">
          <span className="text-[11px] font-bold italic tracking-widest text-[#6a6250]">{t('мини-ПК 95')}</span>
          <span className="h-2 w-2 rounded-full bg-[#40ff60] shadow-[0_0_6px_#40ff60]" />
        </div>
      </div>
    </Sheet>
  )
}
