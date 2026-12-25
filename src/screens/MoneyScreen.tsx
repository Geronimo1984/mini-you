import { useState } from 'react'
import { dayKey, humanDay } from '../lib/date'
import { gx } from '../lib/gender'
import { budgetScore, savedOn, spentOn, spentWeek } from '../lib/pet'
import { uid, useStore } from '../lib/store'
import type { Tx } from '../lib/types'
import { Icon } from '../ui/icons'
import { Empty, Group, Progress, Tabs, Window } from '../ui/win95'
import { locale, t } from '../lib/i18n'
import { append, MicButton } from '../ui/Dictate'

type Tab = 'today' | 'wish' | 'log'

const rub = (n: number) => `${Math.round(n).toLocaleString(locale)} ₽`
const toNum = (s: string) => Number(s.replace(',', '.').replace(/[^\d.]/g, '')) || 0

export function MoneyScreen({ onClose }: { onClose?: () => void }) {
  const { state, update } = useStore()
  const [tab, setTab] = useState<Tab>('today')
  const today = dayKey()
  const { budgetDay, budgetWeek } = state.settings
  const spent = spentOn(state, today)
  const week = spentWeek(state, today)
  const score = budgetScore(state, today)

  let reaction = t('Задай бюджет — и мини-ты будет следить за ним вместе с тобой.')
  if (score !== null) {
    if (savedOn(state, today) > 0) reaction = t('Ты отложил{|а} деньги! Мини-ты прыгает от радости.')
    else if (score >= 90) reaction = t('Всё в рамках бюджета. Мини-ты споко{ен|йна}.')
    else reaction = t('Сегодня вышло больше плана. Мини-ты переживает, но верит в завтра.')
  }

  return (
    <Window icon="coin" title={t('Деньги.exe')} status={t('Сегодня потрачено {0}', rub(spent))} onClose={onClose}>
      <Tabs<Tab>
        tabs={[
          ['today', t('Сегодня')],
          ['wish', t('Желания')],
          ['log', t('История')],
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="out p-2">
        {tab === 'today' && (
          <>
            <TxForm onAdd={(tx) => update((d) => void d.money.push(tx))} />
            <Group title={t('Бюджет')}>
              {budgetDay > 0 && (
                <>
                  <div className="flex justify-between text-[14px]">
                    <span>{t('На день')}</span>
                    <span>
                      {rub(spent)} / {rub(budgetDay)}
                    </span>
                  </div>
                  <Progress value={spent} max={budgetDay} color={spent > budgetDay ? '#c02020' : '#008000'} />
                </>
              )}
              {budgetWeek > 0 && (
                <>
                  <div className="mt-1 flex justify-between text-[14px]">
                    <span>{t('На неделю')}</span>
                    <span>
                      {rub(week)} / {rub(budgetWeek)}
                    </span>
                  </div>
                  <Progress value={week} max={budgetWeek} color={week > budgetWeek ? '#c02020' : '#008000'} />
                </>
              )}
              <div className="mt-2 grid grid-cols-2 gap-1 text-[13px]">
                <label>
                  {t('В день, ₽')}
                  <input
                    className="field"
                    inputMode="numeric"
                    value={budgetDay || ''}
                    onChange={(e) => update((d) => void (d.settings.budgetDay = toNum(e.target.value)))}
                  />
                </label>
                <label>
                  {t('В неделю, ₽')}
                  <input
                    className="field"
                    inputMode="numeric"
                    value={budgetWeek || ''}
                    onChange={(e) => update((d) => void (d.settings.budgetWeek = toNum(e.target.value)))}
                  />
                </label>
              </div>
            </Group>
            <div className="in-gray mt-2 flex items-center gap-2 p-2 text-[14px]">
              <Icon name="face" size={24} />
              {gx(reaction, state.look?.gender)}
            </div>
          </>
        )}

        {tab === 'wish' && <Wishes />}

        {tab === 'log' && (
          <div className="in px-2 py-1">
            {state.money.length === 0 ? (
              <div className="py-3 text-center text-[#404040]">{t('Записей пока нет')}</div>
            ) : (
              [...state.money]
                .sort((a, b) => b.ts - a.ts)
                .slice(0, 60)
                .map((tx) => (
                  <div key={tx.id} className="flex items-center gap-2 border-b border-dotted border-lo py-1 text-[14px]">
                    <span className="w-12 text-[12px] text-[#404040]">{humanDay(tx.day)}</span>
                    <span className="min-w-0 flex-1 truncate">{tx.note || (tx.kind === 'in' ? t('Доход') : tx.kind === 'save' ? t('Отложено') : t('Расход'))}</span>
                    <span className={tx.kind === 'out' ? 'text-[#a00000]' : 'text-[#006000]'}>
                      {tx.kind === 'out' ? '−' : '+'}
                      {rub(tx.amount)}
                    </span>
                    <button
                      className="btn !min-h-[24px] w-7 !px-0"
                      onClick={() =>
                        update((d) => {
                          d.money = d.money.filter((x) => x.id !== tx.id)
                          const w = tx.wishId && d.wishes.find((x) => x.id === tx.wishId)
                          if (w) w.saved = Math.max(0, w.saved - tx.amount)
                        })
                      }
                      aria-label={t('Удалить')}
                    >
                      ×
                    </button>
                  </div>
                ))
            )}
          </div>
        )}
      </div>
    </Window>
  )
}

function TxForm({ onAdd }: { onAdd: (tx: Tx) => void }) {
  const [kind, setKind] = useState<'out' | 'in'>('out')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const n = toNum(amount)
        if (!n) return
        onAdd({ id: uid(), kind, amount: n, note: note.trim(), day: dayKey(), ts: Date.now() })
        setAmount('')
        setNote('')
      }}
    >
      <div className="flex gap-1">
        <button type="button" className={`btn flex-1 ${kind === 'out' ? 'pressed' : ''}`} onClick={() => setKind('out')}>
          {t('− Расход')}
        </button>
        <button type="button" className={`btn flex-1 ${kind === 'in' ? 'pressed' : ''}`} onClick={() => setKind('in')}>
          {t('+ Доход')}
        </button>
      </div>
      <div className="mt-1 flex gap-1">
        <input className="field w-24" inputMode="decimal" placeholder={t('Сумма')} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className="field min-w-0 flex-1" placeholder={t('На что')} value={note} onChange={(e) => setNote(e.target.value)} />
        <MicButton kind="win95" onText={(s, was) => setNote(append(s, was))} />
        <button type="submit" className="btn shrink-0">
          <Icon name="plus" size={18} />
        </button>
      </div>
    </form>
  )
}

function Wishes() {
  const { state, update } = useStore()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [put, setPut] = useState<Record<string, string>>({})

  return (
    <>
      <form
        className="flex gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          const t = toNum(target)
          if (!name.trim() || !t) return
          update((d) => void d.wishes.push({ id: uid(), name: name.trim(), target: t, saved: 0 }))
          setName('')
          setTarget('')
        }}
      >
        <input className="field min-w-0 flex-1" placeholder={t('Хочу…')} value={name} onChange={(e) => setName(e.target.value)} />
        <MicButton kind="win95" onText={(s, was) => setName(append(s, was))} />
        <input className="field w-24" inputMode="numeric" placeholder={t('Цель ₽')} value={target} onChange={(e) => setTarget(e.target.value)} />
        <button type="submit" className="btn shrink-0">
          <Icon name="plus" size={18} />
        </button>
      </form>
      <div className="mt-2 flex flex-col gap-2">
        {state.wishes.length === 0 && <Empty>{t('Добавь мечту — и откладывай на неё понемногу.')}</Empty>}
        {state.wishes.map((w) => (
          <Group
            key={w.id}
            title={
              <span className="flex items-center gap-1">
                <Icon name={w.doneDay ? 'gift' : 'piggy'} size={16} />
                {w.name}
              </span>
            }
          >
            <div className="flex justify-between text-[14px]">
              <span>
                {rub(w.saved)} / {rub(w.target)}
              </span>
              <span>{Math.min(100, Math.round((w.saved / w.target) * 100))}%</span>
            </div>
            <Progress value={w.saved} max={w.target} color={w.doneDay ? '#008000' : '#000080'} />
            {w.doneDay ? (
              <div className="mt-1 flex items-center justify-between text-[14px]">
                <span>{gx(t('Накоплено! Мини-ты горд{|а} тобой.'), state.look?.gender)}</span>
                <button className="btn !min-h-[24px] w-7 !px-0" onClick={() => update((d) => void (d.wishes = d.wishes.filter((x) => x.id !== w.id)))}>
                  ×
                </button>
              </div>
            ) : (
              <form
                className="mt-1 flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  const n = toNum(put[w.id] ?? '')
                  if (!n) return
                  update((d) => {
                    const x = d.wishes.find((y) => y.id === w.id)!
                    x.saved += n
                    if (x.saved >= x.target) x.doneDay = dayKey()
                    d.money.push({ id: uid(), kind: 'save', amount: n, note: t('Отложено: {0}', w.name), day: dayKey(), ts: Date.now(), wishId: w.id })
                  })
                  setPut({ ...put, [w.id]: '' })
                }}
              >
                <input
                  className="field min-w-0 flex-1"
                  inputMode="numeric"
                  placeholder={t('Сколько отложить')}
                  value={put[w.id] ?? ''}
                  onChange={(e) => setPut({ ...put, [w.id]: e.target.value })}
                />
                <button type="submit" className="btn shrink-0">
                  {t('Отложить')}
                </button>
                <button type="button" className="btn w-8 shrink-0 !px-0" onClick={() => update((d) => void (d.wishes = d.wishes.filter((x) => x.id !== w.id)))}>
                  ×
                </button>
              </form>
            )}
          </Group>
        ))}
      </div>
    </>
  )
}
