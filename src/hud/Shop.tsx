import { useState } from 'react'
import { buyDecor, canPay, COINS_DEBUG, cozyLvl, cozyOf, DECOR, decorOf, newGame, openBox, RARITY, SETS, setDone, type BoxPrize } from '../lib/game'
import { t } from '../lib/i18n'
import { useStore } from '../lib/store'
import { Sheet } from './Hud'
import { sfx } from './sfx'

// Магазин вещей для комнаты: монеты → вещи, уровень уюта открывает новые, наборы дают бонус,
// коробки-сюрпризы за полный день квестов, фигурки за серию дней — на стеклянной полке.

export function ShopSheet({ onClose, onPlay }: { onClose: () => void; onPlay?: () => void }) {
  const { state, update } = useStore()
  const g = state.game ?? newGame()
  const cozy = cozyOf(g)
  const [prize, setPrize] = useState<BoxPrize | null>(null)
  const has = (id: string) => g.owned.includes(id)
  const shown = (id: string) => has(id) && !g.hidden?.includes(id)
  const buy = (id: string) => {
    sfx.select()
    update((d) => void buyDecor(d, id))
  }
  const toggle = (id: string) => {
    sfx.move()
    update((d) => {
      const gg = (d.game ??= newGame())
      gg.hidden = shown(id) ? [...(gg.hidden ?? []), id] : (gg.hidden ?? []).filter((x) => x !== id)
    })
  }
  const open = () => {
    let got: BoxPrize | null = null
    update((d) => void (got = openBox(d)))
    sfx.sticker()
    setPrize(got)
  }
  const items = DECOR.filter((d) => !d.figure && (d.price || has(d.id)))
  const figures = DECOR.filter((d) => d.figure)
  return (
    <Sheet title={t('Вещи для комнаты')} onClose={onClose} collapsible={false}>
      {/* уют и монеты */}
      <div className="mb-2 flex items-center gap-3 px-1">
        <div className="flex-1">
          <div className="flex justify-between text-[13px]">
            <span>{t('Уют · уровень {0}', cozy.lvl)}</span>
            <span className="text-[#9aa6c8]">{cozy.next ? `${cozy.pts}/${cozy.next}` : t('максимум')}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-[#ff7ac8] shadow-[0_0_6px_#ff7ac8]" style={{ width: `${cozy.next ? Math.min(100, (cozy.pts / cozy.next) * 100) : 100}%` }} />
          </div>
        </div>
        <span className="text-[17px] text-[#ffd86a]">🪙 {COINS_DEBUG ? '∞' : g.coins}</span>
      </div>
      {/* крупные вещи стоят в игровой */}
      {onPlay && (
        <button className="ps-item ps-panel mb-2 w-full !py-2" onClick={() => (sfx.select(), onPlay())}>
          <span className="text-[18px]">🕹</span>
          <span className="flex-1 text-left text-[14px]">{t('В игровую — автоматы, кресло, лампы')}</span>
        </button>
      )}
      {/* коробки-сюрпризы */}
      {(g.boxes ?? 0) > 0 && (
        <button className="ps-item ps-panel mb-2 w-full !py-2.5" onClick={open}>
          <span className="text-[22px]">🎁</span>
          <span className="flex-1 text-left">{t('Коробка-сюрприз ×{0}', g.boxes ?? 0)}</span>
          <span className="text-[13px] text-[#ffd86a]">{t('Открыть')}</span>
        </button>
      )}
      {prize && (
        <div className="ps-panel sheet-in mb-2 px-3 py-2 text-center text-[15px]" onClick={() => setPrize(null)}>
          {prize.kind === 'coins' && t('В коробке: +{0} 🪙', prize.n)}
          {prize.kind === 'freeze' && t('В коробке: заморозка серии ❄')}
          {prize.kind === 'decor' && t('В коробке: {0}!', t(decorOf(prize.id)?.title ?? ''))}
        </div>
      )}
      {/* наборы */}
      <div className="mb-2 grid grid-cols-2 gap-2">
        {(['neon', 'arcade'] as const).map((s) => {
          const all = DECOR.filter((d) => d.set === s)
          const n = all.filter((d) => has(d.id)).length
          return (
            <div key={s} className={`ps-panel px-2.5 py-2 ${setDone(g, s) ? 'shadow-[0_0_10px_rgba(255,122,200,.45)]' : ''}`}>
              <div className="text-[13px]">
                {setDone(g, s) ? '✔ ' : ''}
                {t(SETS[s].title)} · {n}/{all.length}
              </div>
              <div className="text-[11px] leading-snug text-[#9aa6c8]">{t(SETS[s].bonus)}</div>
            </div>
          )
        })}
      </div>
      {/* вещи */}
      <div className="flex flex-col gap-1">
        {items.map((d) => {
          const r = RARITY[d.rarity]
          const locked = (d.lvl ?? 1) > cozyLvl(g) && !has(d.id)
          return (
            <div key={d.id} className="ps-item !cursor-default !items-start !gap-2.5 !py-2">
              <span className="mt-1 h-3 w-3 shrink-0 rounded-sm" style={{ background: r.color, boxShadow: `0 0 8px ${r.color}` }} />
              <span className="flex-1">
                <span className="block text-[15px]">{t(d.title)}</span>
                <span className="block text-[12px] leading-snug text-[#9aa6c8]">
                  <span style={{ color: r.color }}>{t(r.title)}</span>
                  {d.set ? ` · ${t(SETS[d.set].title)}` : ''} · {t('уют +{0}', d.cozy)}
                  <br />
                  {t(d.desc)}
                </span>
              </span>
              {has(d.id) ? (
                <button className="ps-btn shrink-0 !px-2.5 text-[13px]" onClick={() => toggle(d.id)}>
                  {shown(d.id) ? t('Убрать') : t('Поставить')}
                </button>
              ) : locked ? (
                <span className="shrink-0 pt-1 text-[12px] text-[#9aa6c8]">🔒 {t('уют {0}', d.lvl ?? 1)}</span>
              ) : (
                <button className="ps-btn shrink-0 !px-2.5 text-[13px] disabled:opacity-40" disabled={!canPay(g, d.price)} onClick={() => buy(d.id)}>
                  {d.price} 🪙
                </button>
              )}
            </div>
          )
        })}
      </div>
      {/* фигурки — призы за серию */}
      <div className="px-1 pb-1 pt-3 text-[12px] tracking-[0.2em] text-[#bfd4ff]">{t('ФИГУРКИ')}</div>
      <div className="grid grid-cols-4 gap-2">
        {figures.map((d) => (
          <div key={d.id} className="ps-panel flex flex-col items-center px-1 py-2 text-center">
            <span className="text-[22px]" style={has(d.id) ? undefined : { filter: 'grayscale(1) brightness(0.3)' }}>
              {d.id === 'figCake' ? '🍰' : '🎃'}
            </span>
            <span className="text-[10px] leading-tight text-[#9aa6c8]">{has(d.id) ? t(d.title) : t(d.desc)}</span>
          </div>
        ))}
      </div>
    </Sheet>
  )
}
