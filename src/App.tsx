import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Boot } from './hud/Boot'
import { DialogBox, Needs, Sheet, TopBar } from './hud/Hud'
import { fortuneOf } from './lib/fortune'
import { isMuted, setMuted, sfx } from './hud/sfx'
import { addDays, dayKey } from './lib/date'
import { gx } from './lib/gender'
import { computeStats, dayLog, daysTogether, MOOD_TEXT, speech, stageFor, STAGE_NAME, type Mood, type NeedKey } from './lib/pet'
import { useReminders } from './lib/remind'
import { buyDecor, canPay, COINS_DEBUG, cozyLvl, decorOf, placeOpen, questsFor, seasonOf, SEASON_TITLE, SETS, setDone, streakOf, UNLOCK_DAY, type GameEvent } from './lib/game'
import { ChapterCard, DiscsSheet, QuestsSheet } from './hud/GamePanels'
import { MiniGames, type GameId } from './hud/MiniGames'
import { ShopSheet } from './hud/Shop'
import { setDecor } from './scenes/rooms/decorBus'
import { SleepAsk, Summary } from './hud/DailyPrompts'
import { applyUpdate, dayOf, loadState, missedDays, saveState, StoreContext, type StoreApi } from './lib/store'
import { STICKERS, type StickerDef } from './lib/stickers'
import type { Look, Macro, State } from './lib/types'
import type { SceneId } from './scenes/catalog'
import { EatScene, MicroScene, MoodScene, PillsScene, PlayScene, StoreScene, TrophyScene, WaterScene } from './scenes/GameScenes'
import { CreateScene, HomeScene, MissingScene, ProfileScene, SleepScene, TalkScene } from './scenes/HomeScenes'
import { HabitsScene, MoneyScene, TasksScene } from './scenes/ListScenes'
import { Icon } from './ui/icons'
import { lang, setLang, t } from './lib/i18n'
import { setEditing as setHeroEditing, setGear, setHero } from './scenes/rooms/heroBus'
import { heroIdOf } from './scenes/rooms/heroes'
import { useHeroThumb } from './face/saved'
import { roomBus, roomKey } from './scenes/rooms/roomBus'
import { SCENES, sceneOn } from './scenes/catalog'

const NEW_LOOK: Look = { name: '', gender: 'm', hair: 0, hairColor: 0, skin: 0, shirt: 0 }

const PLACES: [SceneId, string][] = [
  ['eat', t('Кухня — еда, вода, аптечка')], // одна зона: холодильник, микроволновка, вода и аптечка
  ['store', t('Магазин — список покупок')],
  ['tasks', t('Дела на сегодня')],
  ['habits', t('Привычки')], // одна комната: полезные и вредные
  ['money', t('Компьютер — деньги')],
  ['trophy', t('Трофеи')],
  ['play', t('Игровая — вещи и автоматы')],
  ['mood', t('Как я себя чувствую')],
]

export default function App() {
  const [state, setState] = useState<State>(loadState)
  const current = useRef(state)
  const [booted, setBooted] = useState(false)
  const [scene, setScene] = useState<SceneId | 'home'>('home')
  const [menu, setMenu] = useState<'main' | 'places' | 'about' | 'game' | 'settings' | null>(null)
  const [say, setSay] = useState<{ text: string; id: number } | null>(null)
  const [toast, setToast] = useState<string[]>([])
  const [undo, setUndo] = useState<{ id: number; text: string; revert: () => void } | null>(null) // только что отмеченное — можно отменить
  const [sleepAsk, setSleepAsk] = useState(false) // «сколько спала?» — утром само или по нажатию на полоску сна
  const [summary, setSummary] = useState<string | null>(null) // день, итоги которого открыты
  const [summaryAsk, setSummaryAsk] = useState(false) // утренние итоги спрашивают и про сон
  const [panel, setPanel] = useState<'quests' | 'discs' | 'games' | 'shop' | null>(null) // окна игры
  const [gameStart, setGameStart] = useState<GameId | undefined>() // мини-игра, открытая автоматом в комнате
  const [chapter, setChapter] = useState<number | null>(null) // новая глава сюжета
  const [buyAsk, setBuyAsk] = useState<string | null>(null) // место под вещь в игровой: «купить?» — потом анимация покупки
  const [fortune, setFortune] = useState(false) // предсказание гадалки из дальнего зала
  useEffect(() => {
    const on = () => (setGameStart(undefined), setPanel('games')) // PolyStation в комнате трофеев
    // автомат в комнате мини-себя — сразу своя игра
    const onDecor = (e: Event) => {
      const g = decorOf((e as CustomEvent<string>).detail)?.game
      if ((e as CustomEvent<string>).detail === 'arcFortune') setTimeout(() => setFortune(true), 1300) // пока звучит её мелодия
      if (g) setTimeout(() => (setGameStart(g), setPanel('games')), 450) // сначала — огни и мелодия автомата
    }
    const onShop = () => setPanel('shop') // место под вещь в игровой, кнопка «Вещи для комнаты»
    // приставка в лаунже: телевизор, PS2 или коврик — сразу танцевальная игра (после подлёта камеры)
    const onGame = (e: Event) => (setGameStart((e as CustomEvent<GameId>).detail), setPanel('games'))
    window.addEventListener('open-game', onGame)
    const onAsk = (e: Event) => setBuyAsk((e as CustomEvent<string>).detail)
    window.addEventListener('buy-ask', onAsk)
    window.addEventListener('open-games', on)
    window.addEventListener('decor-tap', onDecor)
    window.addEventListener('open-shop', onShop)
    return () => {
      window.removeEventListener('open-games', on)
      window.removeEventListener('decor-tap', onDecor)
      window.removeEventListener('open-shop', onShop)
      window.removeEventListener('open-game', onGame)
      window.removeEventListener('buy-ask', onAsk)
    }
  }, [])
  const [placesBack, setPlacesBack] = useState<'main' | null>('main') // «Все места» из комнаты закрываются сразу в комнату
  const [feeling, setFeeling] = useState<string | null>(null)
  const [draft, setDraft] = useState<Look>(state.look ?? NEW_LOOK)
  const [editing, setEditing] = useState(false)
  const [profile, setProfile] = useState(false) // комната мини-себя с карточкой (персонаж уже создан)
  // в комнате мини-себя стоит выбранный герой: при создании — из черновика, иначе — из сохранённого
  const shown = !state.look || editing ? draft : state.look
  const heroId = heroIdOf(shown.hero)
  useEffect(() => setHero(heroId), [heroId])
  const heroFace = useHeroThumb(heroIdOf(state.look?.hero))
  const heroGear = (shown.gear ?? []).join('|')
  useEffect(() => setGear(heroGear ? heroGear.split('|') : []), [heroGear]) // надетые аксессуары (шапка, очки…)
  const creating = !state.look || editing
  // вещи из магазина — в комнате мини-себя (rooms/decor.ts)
  const g0 = state.game
  const decorKey = JSON.stringify([(g0?.owned ?? []).filter((id) => decorOf(id) && !g0?.hidden?.includes(id)), shown.name, g0?.place ?? {}, setDone(g0, 'neon'), cozyLvl(g0)])
  useEffect(() => {
    const [ids, name, place, glow, lvl] = JSON.parse(decorKey)
    setDecor(ids, name, place, glow, lvl)
  }, [decorKey])
  // реплики мини-ты в 3D-комнате — только когда комната уже показана (не поверх загрузки)
  const [shownKey, setShownKey] = useState(roomBus.shown)
  useEffect(() => {
    const on = () => setShownKey(roomBus.shown)
    window.addEventListener('room-shown', on)
    return () => window.removeEventListener('room-shown', on)
  }, [])
  const sceneRoom = scene !== 'home' ? SCENES[scene]?.room : undefined
  const roomReady = !sceneRoom || shownKey === roomKey(sceneRoom)
  useEffect(() => setHeroEditing(creating), [creating]) // в окне создания камера комнаты — ближе к герою
  const [missed, setMissed] = useState(() => missedDays(state))
  const [talkLine, setTalkLine] = useState('')
  const [mute, setMute] = useState(isMuted())
  const [, tick] = useState(0)

  const announce = useCallback((earned: StickerDef[], look: Look | null) => {
    if (!earned.length) return
    setToast((q) => [...q, ...earned.map((s) => gx(t('Новый трофей: {0}', s.title), look?.gender))])
    sfx.sticker()
  }, [])

  // события игры: квесты, бонус, диск, серия, заморозка, новое место — всплывающими строками; глава — карточкой
  const play = useCallback((events: GameEvent[]) => {
    const lines: string[] = []
    for (const e of events) {
      if (e.kind === 'quest') lines.push(t('Квест: {0} · +{1} 🪙', t(e.title), e.coins))
      if (e.kind === 'bonus') lines.push(t('Все квесты дня! +{0} 🪙', e.coins))
      if (e.kind === 'disc') lines.push(t('Новый диск в коллекцию: {0}', e.title))
      if (e.kind === 'streak') lines.push(t('{0} дней подряд! +{1} 🪙', e.days, e.coins) + (e.freezes ? ` · +${e.freezes} ❄` : ''))
      if (e.kind === 'freeze') lines.push(t('Заморозка спасла серию ❄'))
      if (e.kind === 'unlock') lines.push(t('Открылось новое место: {0}', PLACES.find(([id]) => id === e.scene)?.[1] ?? e.scene))
      if (e.kind === 'chapter') setChapter(e.n)
      if (e.kind === 'box') lines.push(t('Коробка-сюрприз! Открой в «Вещах для комнаты» 🎁'))
      if (e.kind === 'figure') lines.push(t('Новая фигурка на полке: {0}', t(decorOf(e.id)?.title ?? '')))
      if (e.kind === 'set') lines.push(t('Набор собран: {0}! +{1} 🪙', t(SETS[e.set].title), e.coins))
    }
    if (!lines.length) return
    // по одной строке: из пачки событий одного действия — самое важное, монеты — суммой
    const coins = events.reduce((n, e) => n + ('coins' in e ? e.coins : 0), 0)
    const main = lines[lines.length - 1]
    setToast((q) => [...q.slice(0, 1), lines.length > 1 && coins && !main.includes('🪙') ? `${main} · +${coins} 🪙` : main])
    sfx.sticker()
  }, [])

  const update = useCallback(
    (fn: (d: State) => void) => {
      const { next, earned, events } = applyUpdate(current.current, fn)
      current.current = next
      saveState(next)
      setState(next)
      announce(earned, next.look)
      play(events)
    },
    [announce, play],
  )

  // анимация покупки в игровой доиграла до вспышки — вещь куплена и встаёт на место
  useEffect(() => {
    const on = (e: Event) => update((d) => void buyDecor(d, (e as CustomEvent<string>).detail))
    window.addEventListener('decor-buy-commit', on)
    return () => window.removeEventListener('decor-buy-commit', on)
  }, [update])

  const replace = useCallback((s: State) => {
    current.current = s
    saveState(s)
    setState(s)
  }, [])

  const api: StoreApi = useMemo(() => ({ state, update, replace }), [state, update, replace])

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (!toast.length) return
    const t = setTimeout(() => setToast((x) => x.slice(1)), 2200)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    if (!feeling) return
    const t = setTimeout(() => setFeeling(null), 4200)
    return () => clearTimeout(t)
  }, [feeling])

  const now = new Date()
  const today = dayKey(now)
  const season = seasonOf(now)
  const look = state.look ?? draft
  const g = (t: string) => gx(t, look.gender)
  const stats = computeStats(state, now)
  const days = daysTogether(state)
  const stage = stageFor(days)
  const name = look.name || t('мини-ты')

  // «Новое чувство», как в симуляторах: когда меняется настроение
  const lastMood = useRef<Mood | null>(null)
  useEffect(() => {
    if (!booted || !state.look) return
    if (lastMood.current && lastMood.current !== stats.mood) setFeeling(g(MOOD_TEXT[stats.mood]))
    lastMood.current = stats.mood
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.mood, booted])

  const talk = useCallback(
    (text: string) => {
      sfx.babble(5 + Math.floor(Math.random() * 4), look.gender === 'f')
      setSay({ text: gx(text, look.gender), id: Date.now() })
    },
    [look.gender],
  )

  const go = (s: SceneId | 'home') => {
    sfx.select()
    setScene(s)
  }
  // «Назад» — по шагам: из воды, микроволновки и аптечки — на кухню (холодильник), с кухни — в комнату
  const back = () => {
    sfx.back()
    setScene(scene === 'water' || scene === 'micro' || scene === 'pills' ? 'eat' : 'home')
  }
  if (import.meta.env.DEV) (window as unknown as { __go: typeof go }).__go = go // проверка сцен в разработке
  if (import.meta.env.DEV) (window as unknown as { __edit: () => void }).__edit = () => setEditing(true) // экран создания

  // действия предметов 3D-комнат (меню подлёта): перейти в место игры или мини-ты что-то скажет
  useEffect(() => {
    const on = (e: Event) => {
      const a = (e as CustomEvent<{ go?: string; say?: string }>).detail
      if (a.say) talk(a.say)
      if (a.go) setScene(a.go as SceneId | 'home')
    }
    window.addEventListener('room-action', on)
    return () => window.removeEventListener('room-action', on)
  }, [talk])

  const eat = (food: string, m: Macro, shopId?: string) => {
    const id = String(Date.now())
    update((d) => {
      dayOf(d, today).meals.push({ id, name: food, ts: Date.now(), kcal: m.kcal, p: m.p, f: m.f, c: m.c })
      if (shopId) d.shop = d.shop.filter((i) => i.id !== shopId)
    })
    // нажала случайно — несколько секунд можно отменить
    setUndo({
      id: Date.now(),
      text: t('Съедено: {0}', food),
      revert: () =>
        update((d) => {
          const day = dayOf(d, today)
          day.meals = day.meals.filter((x) => x.id !== id)
        }),
    })
  }
  // нажатие по полоске внизу: вода — сразу +1 стакан, сон — спросить часы, остальное — туда, где это поднять
  const pickNeed = (k: NeedKey | 'pills') => {
    if (k === 'water') {
      sfx.select()
      update((d) => void (dayOf(d, today).water += 1))
      setUndo({ id: Date.now(), text: t('+1 стакан воды'), revert: () => update((d) => void (dayOf(d, today).water = Math.max(0, dayOf(d, today).water - 1))) })
      return
    }
    if (k === 'sleep') return setSleepAsk(true)
    go(({ food: 'eat', tasks: 'tasks', money: 'money', habits: 'habits', pills: 'pills' } as const)[k])
  }
  const logSleep = (h: number) => {
    update((d) => {
      dayOf(d, today).sleepH = h
      d.settings.sleepAsked = today
    })
    setSleepAsk(false)
    talk(h >= 7 ? t('Выспались! Отличное начало дня.') : t('Маловато… Сегодня ляжем пораньше?'))
  }
  // утро: один раз за день спросить про сон (если не отмечен кнопкой «лечь спать»); новый день — показать итоги вчера
  const yesterday = addDays(today, -1)
  useEffect(() => {
    if (!booted || !state.look || scene !== 'home') return
    const st = state.settings
    const h = new Date().getHours()
    const sleepDue = st.track?.sleep !== false && h >= 5 && h < 14 && st.sleepAsked !== today && dayLog(state, today).sleepH === undefined && state.sleepSince === undefined
    // утро — одно окно: итоги вчера и в нём же «сколько спала?»
    if (st.summarySeen !== yesterday && state.activeDays.includes(yesterday)) {
      update((d) => {
        d.settings.summarySeen = yesterday
        if (sleepDue) d.settings.sleepAsked = today
      })
      setSummaryAsk(sleepDue)
      setSummary(yesterday)
      return
    }
    if (sleepDue) {
      update((d) => void (d.settings.sleepAsked = today))
      setSleepAsk(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booted, scene, today, summary])
  useReminders(state, name)
  useEffect(() => {
    if (!undo) return
    const id = setTimeout(() => setUndo(null), 6000)
    return () => clearTimeout(id)
  }, [undo])

  const sleepNow = () => {
    sfx.select()
    update((d) => void (d.sleepSince = Date.now()))
  }
  const wake = () => {
    const hours = Math.round(((Date.now() - (state.sleepSince ?? Date.now())) / 3600000) * 2) / 2
    update((d) => {
      if (hours >= 1) dayOf(d, today).sleepH = Math.min(14, hours)
      d.sleepSince = undefined
    })
    talk(hours >= 1 ? t('Доброе утро! Мы спали {0} ч.', hours) : t('Уже встаём? Ну ладно!'))
  }

  const p = { back, say: talk }

  let view: React.ReactNode
  if (!state.look || editing) {
    view = (
      <CreateScene
        look={draft}
        onChange={setDraft}
        onCancel={state.look ? () => setEditing(false) : undefined}
        onDone={() => {
          const first = !state.look
          update((d) => {
            if (!d.look) dayOf(d, dayKey()).bonus = 15
            d.look = { ...draft, name: draft.name.trim() }
          })
          setEditing(false)
          setScene('home')
          if (first) setTimeout(() => talk(t('Привет, {0}! Я — это ты, только маленьк{ий|ая}. Нажимай на мерцающие предметы в комнате.', draft.name.trim())), 400)
        }}
      />
    )
  } else if (profile) {
    view = (
      <ProfileScene
        look={look}
        stage={g(STAGE_NAME[stage])}
        days={days}
        mood={g(MOOD_TEXT[stats.mood])}
        stats={stats}
        onEdit={() => {
          setDraft(state.look!)
          setEditing(true)
        }}
        onBack={() => setProfile(false)}
      />
    )
  } else if (missed > 0) {
    view = (
      <MissingScene
        gap={missed}
        name={name}
        gender={look.gender}
        onBack={() => {
          update((d) => {
            dayOf(d, dayKey()).bonus = 15
            d.welcomeBack = { day: dayKey(), gap: missed }
          })
          setMissed(0)
          sfx.select()
        }}
      />
    )
  } else if (stats.sleeping) {
    view = <SleepScene name={name} gender={look.gender} wake={wake} />
  } else {
    switch (scene) {
      case 'eat':
        view = <EatScene {...p} onEat={eat} go={go} />
        break
      case 'micro':
        view = <MicroScene {...p} onEat={eat} />
        break
      case 'store':
        view = <StoreScene {...p} />
        break
      case 'water':
        view = <WaterScene {...p} />
        break
      case 'pills':
        view = <PillsScene {...p} />
        break
      case 'tasks':
        view = <TasksScene {...p} onDone={() => talk(t('Готово! Ещё одна галочка — я горжусь тобой.'))} />
        break
      case 'habits':
        view = <HabitsScene {...p} kind="good" />
        break
      case 'bad':
        view = <HabitsScene {...p} kind="bad" />
        break
      case 'money':
        view = <MoneyScene {...p} />
        break
      case 'trophy':
        view = <TrophyScene {...p} />
        break
      case 'play':
        view = <PlayScene {...p} />
        break
        break
      case 'mood':
        view = <MoodScene {...p} onFeeling={(w) => setFeeling(w)} />
        break
      case 'talk':
        view = (
          <TalkScene
            line={talkLine}
            talk={() => {
              sfx.babble(6, look.gender === 'f')
              setTalkLine(g(speech(stats, name)))
            }}
            mood={() => go('mood')}
            back={back}
          />
        )
        break
      default:
        view = (
          <HomeScene
            go={go}
            sleepNow={sleepNow}
            onEat={eat}
            say={talk}
            ui={
              <>
                <TopBar onMenu={() => setMenu('main')} />
                {feeling && (
                  <div className="moodlet fixed left-3 z-20 flex items-center gap-2 px-2 py-1.5" style={{ top: 'calc(54px + env(safe-area-inset-top))' }}>
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#050c24] text-[15px] ring-1 ring-[#2a4a9a]">{stats.total >= 60 ? '☺' : '☹'}</span>
                    <div>
                      {t('НОВОЕ ЧУВСТВО:')}
                      <br />
                      <span className="text-[11px] text-[#c8242a]">{feeling}</span>
                    </div>
                  </div>
                )}
                {say && <DialogBox key={say.id} name={t('мини-{0}', name)} text={say.text} onDone={() => setSay(null)} />}
                <div
                  onClick={() => {
                    // нажатие по мини-себе — в её комнату: карточка с её данными, оттуда — изменить
                    setProfile(true)
                  }}
                >
                  <Needs stats={stats} name={name} stage={g(STAGE_NAME[stage])} days={days} track={state.settings.track} face={heroFace} onPick={pickNeed} />
                </div>
              </>
            }
          />
        )
    }
  }

  return (
    <StoreContext.Provider value={api}>
      {view}
      {/* реплики мини-ты в комнатах (действия предметов) — та же рамка диалога, что в главной */}
      {scene !== 'home' && say && roomReady && <DialogBox key={say.id} name={t('мини-{0}', name)} text={say.text} onDone={() => setSay(null)} />}

      {/* в комнатах — кнопка быстрого перехода в «Все места» (в главной туда ведёт Меню) */}
      {scene !== 'home' && scene !== 'create' && booted && !menu && (
        <button
          className="ps-btn fixed right-3 z-30 !px-3 !py-1.5 text-[13px]"
          style={{ top: 'calc(10px + env(safe-area-inset-top))' }}
          onClick={() => (sfx.pie(), setPlacesBack(null), setMenu('places'))}
          aria-label={t('Все места')}
        >
          ☰ {t('Места')}
        </button>
      )}
      {/* только что отмеченное (еда, вода): отмена на случай случайного нажатия */}
      {undo && (
        <div key={undo.id} className="fixed inset-x-0 z-[61] flex justify-center px-4" style={{ top: 'calc(56px + env(safe-area-inset-top))' }}>
          <div className="ps-panel sheet-in flex items-center gap-3 py-1.5 pl-4 pr-1.5 text-[14px]">
            <span>{undo.text}</span>
            <button
              className="ps-btn !py-1 text-[13px]"
              onClick={() => {
                sfx.back()
                undo.revert()
                setUndo(null)
              }}
            >
              {t('Отменить')}
            </button>
          </div>
        </div>
      )}
      {panel === 'quests' && <QuestsSheet state={state} onClose={() => setPanel(null)} />}
      {panel === 'discs' && <DiscsSheet state={state} onClose={() => setPanel(null)} />}
      {panel === 'games' && <MiniGames key={gameStart ?? 'menu'} start={gameStart} onClose={() => setPanel(null)} />}
      {buyAsk && (() => {
        const d = decorOf(buyAsk)
        const g = state.game
        const ok = !!d?.price && !!g && canPay(g, d.price)
        return (
          <div className="fixed inset-x-0 z-[61] flex justify-center px-4" style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))' }}>
            <div className="ps-panel sheet-in w-[min(88vw,340px)] px-4 py-3 text-center">
              <div className="text-[15px]">{t(d?.title ?? '')}</div>
              <div className="pt-1 text-[14px] text-[#ffd86a]">
                {d?.price} 🪙 <span className="text-[#9aa6c8]">· {t('у тебя')} {COINS_DEBUG ? '∞' : (g?.coins ?? 0)}</span>
              </div>
              <div className="flex justify-center gap-2 pt-3">
                <button className="ps-btn text-[14px]" onClick={() => (sfx.back(), setBuyAsk(null))}>
                  {t('Отмена')}
                </button>
                <button
                  className="ps-btn text-[14px] disabled:opacity-40"
                  disabled={!ok}
                  onClick={() => {
                    setBuyAsk(null)
                    window.dispatchEvent(new CustomEvent('decor-buy', { detail: buyAsk })) // анимацию играет комната, покупку — decor-buy-commit
                  }}
                >
                  {t('Купить')}
                </button>
              </div>
            </div>
          </div>
        )
      })()}
      {fortune && (
        <div className="fixed inset-x-0 z-[61] flex justify-center px-4" style={{ bottom: 'calc(140px + env(safe-area-inset-bottom))' }}>
          <div className="ps-panel sheet-in w-[min(88vw,340px)] px-5 py-4 text-center">
            <div className="text-[13px] tracking-wide text-[#c8a6ff]">{t('Гадалка говорит')}</div>
            <div className="pt-2 text-[16px] leading-snug">{t(fortuneOf(today))}</div>
            <div className="pt-2 text-[12px] text-[#9aa6c8]">{t('Новое предсказание — завтра')}</div>
            <button className="ps-btn mt-3 text-[14px]" onClick={() => (sfx.back(), setFortune(false))}>
              {t('Спасибо')}
            </button>
          </div>
        </div>
      )}
      {panel === 'shop' && <ShopSheet onClose={() => setPanel(null)} onPlay={scene === 'play' ? undefined : () => (setPanel(null), go('play'))} />}
      {chapter !== null && <ChapterCard n={chapter} gender={look.gender} onClose={() => setChapter(null)} />}
      {sleepAsk && <SleepAsk gender={look.gender} onPick={logSleep} onSkip={() => setSleepAsk(false)} />}
      {summary && !sleepAsk && <Summary state={state} day={summary} gender={look.gender} onSleep={summaryAsk ? logSleep : undefined} onClose={() => (setSummary(null), setSummaryAsk(false))} />}
      {menu === 'main' && (
        <Sheet title={t('Пауза')} onClose={() => setMenu(null)} collapsible={false}>
          <div className="flex flex-col gap-1">
            <button className="ps-item" onClick={() => (setPlacesBack('main'), setMenu('places'))}>
              <Icon name="star" size={24} /> {t('Все места')}
            </button>
            <button className="ps-item" onClick={() => setMenu('game')}>
              <Icon name="trophy" size={24} /> {t('Игра')}
              <span className="ml-auto text-[13px] text-[#ffd86a]">🪙 {COINS_DEBUG ? '∞' : (state.game?.coins ?? 0)}</span>
            </button>
            <button className="ps-item" onClick={() => setMenu('settings')}>
              <Icon name="disk" size={24} /> {t('Настройки')}
            </button>
            <button className="ps-item" onClick={() => setMenu('about')}>
              <Icon name="paper" size={24} /> {t('Об игре')}
            </button>
          </div>
        </Sheet>
      )}
      {menu === 'game' && (
        <Sheet title={t('Игра')} onClose={() => setMenu('main')} collapsible={false}>
          {/* монеты, серия, квесты и сезон — здесь, а не на главном экране */}
          <div className="mb-2 flex items-center justify-around px-1 text-[15px]">
            <span className="text-[#ffd86a]">🪙 {COINS_DEBUG ? '∞' : (state.game?.coins ?? 0)}</span>
            <span className="text-[#ffb070]">🔥 {streakOf(state, today)}</span>
            <span className="text-[#bfd4ff]">★ {state.game?.quests.day === today ? `${state.game.quests.done.length}/${state.game.quests.ids.length}` : `0/${questsFor(state, today).length}`}</span>
          </div>
          {season && <div className="mb-2 text-center text-[12px] text-[#ff9a3a]">{t(SEASON_TITLE[season])}</div>}
          <div className="flex flex-col gap-1">
            <button className="ps-item" onClick={() => (setMenu(null), setPanel('quests'))}>
              <Icon name="star" size={24} /> {t('Квесты дня')}
            </button>
            <button className="ps-item" onClick={() => (setMenu(null), setPanel('shop'))}>
              <Icon name="gift" size={24} /> {t('Вещи для комнаты')}
            </button>
            <button className="ps-item" onClick={() => (setMenu(null), setGameStart(undefined), setPanel('games'))}>
              <Icon name="disk" size={24} /> {t('Мини-игры')}
            </button>
            <button className="ps-item" onClick={() => (setMenu(null), setPanel('discs'))}>
              <Icon name="trophy" size={24} /> {t('Коллекция дисков')}
            </button>
            <button className="ps-item" onClick={() => (setMenu(null), setSummary(today))}>
              <Icon name="check" size={24} /> {t('Итоги дня и недели')}
            </button>
          </div>
        </Sheet>
      )}
      {menu === 'settings' && (
        <Sheet title={t('Настройки')} onClose={() => setMenu('main')} collapsible={false}>
          <div className="flex flex-col gap-1">
            <button
              className="ps-item"
              onClick={() => {
                saveState(current.current)
                sfx.save()
                setToast((q) => [...q, t('Сохранено на карту памяти')])
                setMenu(null)
              }}
            >
              <Icon name="disk" size={24} /> {t('Сохранить на карту памяти')}
            </button>
            <button
              className="ps-item"
              onClick={() => {
                setMuted(!mute)
                setMute(!mute)
              }}
            >
              <span className="w-6 text-center">{mute ? '🔇' : '🔊'}</span> {t('Звук:')} {mute ? t('выключен') : t('включён')}
            </button>
            <button className="ps-item" onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}>
              <span className="w-6 text-center">Aa</span> {lang === 'en' ? 'Language: English · Русский' : 'Язык: Русский · English'}
            </button>
            <button
              className="ps-item"
              onClick={() => {
                setDraft(state.look ?? NEW_LOOK)
                setEditing(true)
                setMenu(null)
              }}
            >
              <Icon name="face" size={24} /> {t('Имя и род')}
            </button>
            <button className="ps-item" onClick={() => (setMenu(null), go('money'))}>
              <Icon name="coin" size={24} /> {t('Настройки и копия (в компьютере)')}
            </button>
          </div>
        </Sheet>
      )}
      {menu === 'places' && (
        <Sheet title={t('Все места')} onClose={() => setMenu(placesBack)}>
          <div className="flex flex-col gap-1">
            {PLACES.filter(([id]) => sceneOn(id, state.settings.track)).map(([id, label]) =>
              placeOpen(state, id) ? (
                <button key={id} className="ps-item" onClick={() => (setMenu(null), go(id))}>
                  {label}
                </button>
              ) : (
                // ещё не открылось — видно, когда откроется (новое место — повод вернуться)
                <div key={id} className="ps-item opacity-45">
                  🔒 {label} <span className="ml-auto text-[12px]">{t('день {0}', UNLOCK_DAY[id])}</span>
                </div>
              ),
            )}
          </div>
        </Sheet>
      )}
      {menu === 'about' && (
        <Sheet title={t('Об игре')} onClose={() => setMenu('main')}>
          <div className="flex flex-col gap-2 text-[15px] leading-snug">
            <p>{g(t('Мини-ты — это ты. Он{|а} чувствует то же, что и ты: еду, воду, сон, дела и деньги. Не умирает и не ругается — самое грустное, заскучает.'))}</p>
            <p>{t('Нажимай на мерцающие огоньки в комнате. Нажми на свою карточку внизу — поговорить.')}</p>
            <p className="text-[13px] text-[#b8c8ff]">
              {t('Трофеев:')} {Object.keys(state.stickers).length}/{STICKERS.length}{t('. Все данные хранятся только на этом устройстве.')}
            </p>
            <p className="text-[12px] text-[#b8c8ff]">{t('Герой по фото: разметка лица — MediaPipe (Google, Apache 2.0), люди — Microsoft Rocketbox (MIT), длинная причёска — «Long reddish hair for game», CarlosTorresVFX (CC BY 4.0, изменена).')}</p>
          </div>
        </Sheet>
      )}

      {toast[0] && (
        <div className="fixed inset-x-0 z-[60] flex justify-center px-4" style={{ top: 'calc(56px + env(safe-area-inset-top))' }}>
          <div key={toast[0]} className="ps-panel sheet-in flex items-center gap-2 px-4 py-2 text-[14px]">
            <Icon name="trophy" size={22} />
            {toast[0]}
          </div>
        </div>
      )}

      {!booted && <Boot hasSave={!!state.look} onDone={() => setBooted(true)} />}
    </StoreContext.Provider>
  )
}
