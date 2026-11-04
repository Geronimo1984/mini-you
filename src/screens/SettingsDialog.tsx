import { useRef, useState } from 'react'
import { dayKey } from '../lib/date'
import { defaultState, migrate, useStore } from '../lib/store'
import { AddRow, Check, Dialog, Group } from '../ui/win95'
import { askNotify } from '../lib/remind'
import type { Track } from '../lib/types'
import { t } from '../lib/i18n'

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { state, update, replace } = useStore()
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const s = state.settings

  const num = (label: string, value: number, set: (n: number) => void) => (
    <label className="flex items-center justify-between gap-2 py-0.5 text-[14px]">
      {label}
      <input className="field !w-20 text-right" inputMode="numeric" value={value || ''} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)} />
    </label>
  )

  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `mini-you-${dayKey()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importData = async (f: File) => {
    try {
      const data = migrate(JSON.parse(await f.text()))
      if (!Array.isArray(data.activeDays)) throw new Error()
      replace(data)
      setMsg(t('Копия восстановлена.'))
    } catch {
      setMsg(t('Не получилось прочитать файл.'))
    }
  }

  return (
    <Dialog icon="disk" title={t('Настройки')} onClose={onClose}>
      <Group title={t('Цели на день')}>
        {num(t('Вода, стаканов'), s.waterGoal, (n) => update((d) => void (d.settings.waterGoal = Math.max(1, n))))}
        {num(t('Калории, ккал'), s.kcalGoal, (n) => update((d) => void (d.settings.kcalGoal = n)))}
      </Group>
      <Group title={t('Таблетки и витамины')}>
        {s.pills.map((p) => (
          <div key={p} className="flex items-center justify-between py-0.5">
            {p}
            <button className="btn !min-h-[24px] w-7 !px-0" onClick={() => update((d) => void (d.settings.pills = d.settings.pills.filter((x) => x !== p)))}>
              ×
            </button>
          </div>
        ))}
        <div className="mt-1">
          <AddRow placeholder={t('Витамин D, …')} onAdd={(p) => update((d) => void (d.settings.pills = [...new Set([...d.settings.pills, p])]))} />
        </div>
      </Group>
      <Group title={t('Что отслеживать')}>
        {/* выключенное не влияет на настроение мини-тебя и пропадает из полосок внизу */}
        <div className="grid grid-cols-2">
          {(
            [
              ['food', t('Еда')],
              ['water', t('Вода')],
              ['sleep', t('Сон')],
              ['tasks', t('Дела')],
              ['money', t('Деньги')],
              ['habits', t('Привычки')],
              ['pills', t('Таблетки')],
              ['mood', t('Настроение')],
            ] as [Track, string][]
          ).map(([k, label]) => (
            <Check key={k} label={label} checked={s.track?.[k] !== false} onChange={() => update((d) => void (d.settings.track = { ...d.settings.track, [k]: d.settings.track?.[k] === false }))} />
          ))}
        </div>
      </Group>
      <Group title={t('Напоминания')}>
        <Check
          label={t('Вода, таблетки, сон и подарок')}
          checked={s.notify}
          onChange={async () => {
            if (s.notify) return update((d) => void (d.settings.notify = false))
            const ok = await askNotify()
            update((d) => void (d.settings.notify = ok))
            if (!ok) setMsg(t('Браузер не разрешил уведомления.'))
          }}
        />
        <p className="text-[12px]">{t('Приходят, пока игра открыта или свёрнута.')}</p>
      </Group>
      <Group title={t('Резервная копия')}>
        <p className="text-[13px]">{t('Данные живут только на этом устройстве. Сохраняй копию время от времени.')}</p>
        <div className="mt-1 flex gap-1">
          <button className="btn flex-1" onClick={exportData}>
            {t('Сохранить')}
          </button>
          <button className="btn flex-1" onClick={() => file.current?.click()}>
            {t('Восстановить')}
          </button>
        </div>
        <input ref={file} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
        {msg && <p className="mt-1 text-[13px]">{msg}</p>}
      </Group>
      <Group title={t('Начать заново')}>
        <button
          className="btn w-full"
          onClick={() => {
            if (confirm(t('Стереть все данные мини-тебя? Это нельзя отменить.'))) {
              replace(defaultState())
              onClose()
            }
          }}
        >
          {t('Стереть всё')}
        </button>
      </Group>
    </Dialog>
  )
}
