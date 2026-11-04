import { dayKey } from '../lib/date'
import { CHAPTERS, COINS_DEBUG, DISCS, newGame, QUEST_BONUS, QUESTS, questsFor, questTitle, streakOf } from '../lib/game'
import { gx } from '../lib/gender'
import { t } from '../lib/i18n'
import type { State } from '../lib/types'
import { Sheet } from './Hud'
import { sfx } from './sfx'

// Окна игрового слоя: квесты дня с монетами и серией, полка с дисками, глава сюжета.

export function QuestsSheet({ state, onClose }: { state: State; onClose: () => void }) {
  const today = dayKey()
  const g = state.game ?? newGame()
  const ids = g.quests.day === today ? g.quests.ids : questsFor(state, today)
  const done = g.quests.day === today ? g.quests.done : []
  const streak = streakOf(state, today)
  return (
    <Sheet title={t('Квесты дня')} onClose={onClose} collapsible={false}>
      <div className="flex flex-col gap-1">
        {ids.map((id) => {
          const ok = done.includes(id)
          const q = QUESTS.find((x) => x.id === id)
          return (
            <div key={id} className={`ps-item !cursor-default ${ok ? 'on' : ''}`}>
              <span className="w-5 text-center text-[16px]">{ok ? '✔' : '○'}</span>
              <span className={`flex-1 ${ok ? 'opacity-70' : ''}`}>{questTitle(id)}</span>
              <span className="text-[13px] text-[#ffd86a]">+{q?.coins ?? 0} 🪙</span>
            </div>
          )
        })}
        <div className="px-3 pt-1 text-[13px] text-[#9aa6c8]">
          {g.quests.bonus && g.quests.day === today ? t('Все три — готово! Бонус и диск получены.') : t('Все три за день — ещё +{0} 🪙 и диск в коллекцию.', QUEST_BONUS)}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="ps-panel py-2">
          <div className="text-[20px]">🪙 {COINS_DEBUG ? '∞' : g.coins}</div>
          <div className="text-[11px] text-[#9aa6c8]">{t('монеты')}</div>
        </div>
        <div className="ps-panel py-2">
          <div className="text-[20px]">🔥 {streak}</div>
          <div className="text-[11px] text-[#9aa6c8]">{t('дней подряд')}</div>
        </div>
        <div className="ps-panel py-2">
          <div className="text-[20px]">❄ {g.freezes}</div>
          <div className="text-[11px] text-[#9aa6c8]">{t('заморозки')}</div>
        </div>
      </div>
      <p className="mt-2 px-1 text-[12px] leading-snug text-[#9aa6c8]">{t('Заморозка спасает серию, если пропустить один день. Новые — за 7, 14 и 30 дней подряд.')}</p>
    </Sheet>
  )
}

export function DiscsSheet({ state, onClose }: { state: State; onClose: () => void }) {
  const have = state.game?.discs ?? []
  return (
    <Sheet title={t('Коллекция дисков · {0}/{1}', have.length, DISCS.length)} onClose={onClose} collapsible={false}>
      <div className="grid grid-cols-4 gap-3 py-1">
        {DISCS.map((d) => {
          const ok = have.includes(d.id)
          return (
            <div key={d.id} className="flex flex-col items-center gap-1 text-center">
              <img
                src={`${import.meta.env.BASE_URL}textures/discs/${d.id}.png`}
                alt=""
                className="aspect-square w-full rounded-full"
                style={ok ? { boxShadow: '0 0 10px rgba(120,170,255,.5)' } : { filter: 'grayscale(1) brightness(0.15)', opacity: 0.7 }}
              />
              <span className="text-[10px] leading-tight text-[#9aa6c8]">{ok ? d.title : '???'}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-2 px-1 text-[12px] text-[#9aa6c8]">{t('Новый диск — за день, когда выполнены все три квеста.')}</p>
    </Sheet>
  )
}

export function ChapterCard({ n, gender, onClose }: { n: number; gender?: 'm' | 'f'; onClose: () => void }) {
  const c = CHAPTERS[n - 1]
  if (!c) return null
  return (
    <div className="fixed inset-0 z-[69] flex items-center justify-center bg-black/70 px-6" onClick={onClose}>
      <div className="ps-panel sheet-in w-full max-w-[360px]" onClick={(e) => e.stopPropagation()}>
        <div className="ps2-bar px-4 py-2">{t(c.title)}</div>
        <p className="px-4 py-4 text-[15px] leading-relaxed">{gx(t(c.text), gender)}</p>
        <button className="ps-item justify-center border-t border-[#6aa8ff]/20 !py-2" onClick={() => (sfx.select(), onClose())}>
          {t('Дальше')}
        </button>
      </div>
    </div>
  )
}
