import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Pad, type PadKey } from '../hud/Pad'
import { sfx } from '../hud/sfx'
import { plural } from '../lib/date'
import { gx } from '../lib/gender'
import type { Look, Macro } from '../lib/types'
import { SNACKS } from '../lib/snacks'
import { HOME_SPOTS, sceneOn, type Hotspot, type SceneId } from './catalog'
import { Bar } from './GameScenes'
import { Stage, Text, useBeside } from './Stage'
import { t } from '../lib/i18n'
import { prefetchRooms } from '../lib/prefetch'
import { MicButton } from '../ui/Dictate'
import { HEROES, heroIdOf } from './rooms/heroes'
import { baseOf, dropMine, isMine, useHeroThumb, useMine } from '../face/saved'
import { barColor } from '../hud/Hud'
import { needRows, type Stats } from '../lib/pet'
import { placeOpen } from '../lib/game'
import { useStore } from '../lib/store'

// комната кадра в 3D (three.js) грузится отдельным чанком; пока грузится — виден сам кадр
const RoomScene = lazy(() => import('./RoomScene'))
const PhotoHero = lazy(() => import('../face/PhotoHero'))
const Food3D = lazy(() => import('./Food3D'))

// стартовый вид 3D-комнаты шире кадра расстановки (как на референсе): зоны нажатия, заданные по кадру,
// пересчитываются в него — на 8% мельче к центру, центр вида — строка 47% кадра (камера смотрит чуть вверх)
const VIEW_ZOOM = 0.918
const toView = ([x, y]: [number, number]) => [50 + (x - 50) * VIEW_ZOOM, 50 + (y - 47.02) * VIEW_ZOOM]

/** Пылинки в свете телевизора: позиция, размер, задержка — фиксированы, чтобы не прыгали при перерисовке. */
const DUST = Array.from({ length: 16 }, (_, i) => ({ x: 30 + ((i * 37) % 45), y: 30 + ((i * 53) % 35), s: 1 + (i % 3), d: (i * 0.7) % 6, t: 7 + (i % 5) }))

/**
 * Главная: комната из кадра в 3D — стены и кровать из самого кадра, предметы — модели на своих местах.
 * Нажатие на предмет: камера плавно подлетает к нему по комнате, затем меню действий; «Назад» — обратно.
 */
export function HomeScene({
  go,
  sleepNow,
  ui,
  onEat,
  say,
}: {
  go: (s: SceneId) => void
  sleepNow: () => void
  ui: React.ReactNode
  onEat: (name: string, m: Macro) => void
  say: (text: string) => void
}) {
  const [focus, setFocus] = useState<Hotspot | null>(null)
  // перекус у кровати — барабан: номер упаковки и куда листали (с той стороны прилетает следующая)
  const [snackAt, setSnackAt] = useState(0)
  const [snackDir, setSnackDir] = useState(1)
  const snack = SNACKS[snackAt]
  const swipe = useRef<number | null>(null)
  const { state: st } = useStore()
  const track = st.settings.track // выключенные темы — без их пунктов в меню предметов
  const open_ = (to: SceneId | 'sleep-now') => sceneOn(to, track) && placeOpen(st, to) // и места, что ещё не открылись по дням
  const besideRef = useRef<HTMLDivElement>(null)
  useBeside(besideRef)
  const turnSnack = (d: number) => {
    sfx.move()
    setSnackDir(d)
    setSnackAt((i) => (i + d + SNACKS.length) % SNACKS.length)
  }
  const [menu, setMenu] = useState(false) // меню появляется, когда камера уже подлетела
  const [hot, setHot] = useState<string | null>(null)
  const [dive, setDive] = useState(false) // «лечь спать»: камера опускается на кровать, комната гаснет
  // подарок на подушке (RoomScene сообщает, где он на экране): нажатие — в комнату трофеев, открыть его
  const [giftAt, setGiftAt] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const on = (e: Event) => setGiftAt((e as CustomEvent<{ x: number; y: number }>).detail)
    window.addEventListener('gift-spot', on)
    return () => window.removeEventListener('gift-spot', on)
  }, [])
  // главная комната загрузилась и стоит — в фоне подгружаются остальные комнаты (один раз за запуск)
  useEffect(() => {
    const id = setTimeout(prefetchRooms, 4000)
    return () => clearTimeout(id)
  }, [])

  const open = (s: Hotspot) => {
    sfx.pie()
    setFocus(s)
    setMenu(false)
    setTimeout(() => setMenu(true), 900)
  }
  const close = () => {
    sfx.back()
    setMenu(false)
    setFocus(null)
    setHot(null)
  }
  const eatSnack = () => {
    sfx.select()
    onEat(snack.name, snack)
    say(t('Ням! {0} — то, что нужно.', snack.name))
    close()
  }
  const run = (to: SceneId | 'sleep-now') => {
    sfx.select()
    setMenu(false)
    if (to === 'sleep-now') {
      setDive(true)
      setTimeout(() => {
        setDive(false)
        setFocus(null)
        sleepNow()
      }, 1600)
      return
    }
    setFocus(null)
    go(to)
  }
  return (
    <Stage
      id="home"
      ui={
        <>
          {!focus && ui}
          {focus && (
            <>
              {/* как экраны системного меню PS2: чёрная полоса с жёлтым заголовком сверху, подсказки снизу */}
              <div className={`ps2-top fixed inset-x-0 top-0 z-40 px-4 pb-6 transition-opacity duration-300 ${menu ? '' : 'opacity-0'}`} style={{ paddingTop: 'calc(12px + env(safe-area-inset-top))' }}>
                <div className="ps-title text-[20px]">{focus.title}</div>
              </div>
              {focus.id === 'chips' ? (
                // барабан перекусов, как в холодильнике: упаковка по центру, ◀ ▶ и свайп листают, пальцем — крутить
                <div className={`fixed inset-x-0 z-40 transition-opacity duration-300 ${menu ? '' : 'pointer-events-none opacity-0'}`} style={{ top: 'calc(56px + env(safe-area-inset-top))', bottom: 'calc(52px + env(safe-area-inset-bottom))' }}>
                  <div className="relative mx-auto h-[62%] w-full max-w-[460px]">
                    {menu && (
                      <Suspense fallback={null}>
                        <Food3D id={SNACKS[snackAt].id} dir={snackDir} />
                      </Suspense>
                    )}
                    <button className="drum-arrow left-1" onClick={() => turnSnack(-1)} aria-label={t('Предыдущий')}>
                      ◀
                    </button>
                    <button className="drum-arrow right-1" onClick={() => turnSnack(1)} aria-label={t('Следующий')}>
                      ▶
                    </button>
                  </div>
                  <div
                    className="mx-3 mt-2 touch-pan-y"
                    onPointerDown={(e) => (swipe.current = e.clientX)}
                    onPointerUp={(e) => {
                      const dx = e.clientX - (swipe.current ?? e.clientX)
                      swipe.current = null
                      if (Math.abs(dx) > 40) turnSnack(dx < 0 ? 1 : -1)
                    }}
                  >
                    <div className="ps-panel px-4 py-3 text-center">
                      <div className="ps-title text-[18px]">{snack.name}</div>
                      <div className="mt-1 text-[12px] text-[#9fb4ff]">
                        {snack.portion} · {snack.kcal} {t('ккал')} · {t('Б')} {snack.p} · {t('Ж')} {snack.f} · {t('У')} {snack.c}
                      </div>
                      <div className="mt-1 text-[11px] text-[#7a8ac8]">
                        {snackAt + 1}/{SNACKS.length}
                      </div>
                    </div>
                    {/* куда ещё отсюда: холодильник, микроволновка, вода, аптечка (магазин — на кнопке △ внизу) */}
                    <div className="ps-panel mt-2 grid grid-cols-2 py-0.5">
                      {focus.actions
                        .filter(([, to]) => to !== 'store' && open_(to))
                        .map(([label, to]) => (
                          <button key={label} className="ps-item !gap-2 !py-1.5 !text-[13px]" onClick={() => run(to)}>
                            <Pad k="x" size={14} /> {label}
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              ) : (
                // меню предмета — маленькое окно рядом с ним самим
                <div
                  ref={besideRef}
                  className={`ps-panel fixed left-0 top-0 z-40 w-max max-w-[min(62vw,240px)] overflow-hidden py-0.5 transition-opacity duration-300 ${menu ? '' : 'pointer-events-none opacity-0'}`}
                  style={{ visibility: 'hidden' }}
                >
                  {focus.actions.filter(([, to]) => open_(to)).map(([label, to]) => (
                    <button key={label} className="ps-item !gap-2 !py-1.5 !text-[13px]" onClick={() => run(to)}>
                      <Pad k="x" size={14} /> {label}
                    </button>
                  ))}
                </div>
              )}
              <Bar
                items={
                  focus.id === 'chips'
                    ? [
                        ['x', t('Съесть'), eatSnack],
                        ...(open_('store') ? [['tri', t('В магазин'), () => run('store')] as [PadKey, string, () => void]] : []),
                        ['o', t('Назад'), close],
                      ]
                    : [['o', t('Назад'), close]]
                }
              />
            </>
          )}
        </>
      }
    >
      <Suspense fallback={null}>
        <RoomScene hot={hot} focus={focus?.id ?? null} dive={dive} />
      </Suspense>

      {/* свет от телевизора и лампы, пылинки в свете экрана */}
      <div className="tv-light pointer-events-none absolute inset-0" />
      {/* плоский ореол лампы — только на общем виде: при подлёте камера уходит, а он остался бы висеть */}
      {!focus && <div className="lamp-glow pointer-events-none absolute" style={{ left: `${toView([76, 40])[0]}%`, top: `${toView([76, 40])[1]}%`, width: '28%', height: '18%' }} />}
      {!focus && (
        <div className="pointer-events-none absolute inset-0">
          {DUST.map((p, i) => (
            <span key={i} className="dust" style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${-p.d}s`, animationDuration: `${p.t}s` }} />
          ))}
        </div>
      )}

      {/* переход ко сну: комната медленно гаснет — на всё окно: комната нарисована шире кадра */}
      <div className={`pointer-events-none fixed inset-0 bg-black transition-opacity duration-[1400ms] ${dive ? 'opacity-100' : 'opacity-0'}`} />

      {/* зоны нажатия по местам предметов в кадре; во время подлёта — одна общая «назад» */}
      {focus ? (
        <div className="absolute inset-0" onClick={close} />
      ) : (
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {giftAt && (
            <rect
              x={giftAt.x - 7}
              y={giftAt.y - 6}
              width={14}
              height={10}
              className="spot"
              vectorEffect="non-scaling-stroke"
              onPointerEnter={() => sfx.move()}
              onClick={() => run('trophy')}
            >
              <title>{t('Подарок')}</title>
            </rect>
          )}
          {HOME_SPOTS.map((s) => (
            <polygon
              key={s.id}
              points={s.poly.map((p) => toView(p as [number, number]).join(',')).join(' ')}
              className="spot"
              vectorEffect="non-scaling-stroke"
              onPointerEnter={() => {
                if (hot !== s.id) sfx.move()
                setHot(s.id)
              }}
              onPointerLeave={() => setHot(null)}
              onPointerDown={() => setHot(s.id)}
              onClick={() => open(s)}
            >
              <title>{s.title}</title>
            </polygon>
          ))}
        </svg>
      )}
    </Stage>
  )
}

export function SleepScene({ name, gender, wake }: { name: string; gender?: Look['gender']; wake: () => void }) {
  return (
    <Stage id="sleep" ui={<Bar items={[['x', t('Проснуться'), wake]]} />}>
      <Text x={13} y={12} size={4.5}>
        Zzz…
      </Text>
      <Text x={13} y={76} w={74} size={3}>
        {gx(t('Спокойной ночи, {0}. Я сплю рядом — нажми, когда проснёшься.', name), gender)}
      </Text>
    </Stage>
  )
}

/** Мини-ты крупным планом: поговорить. */
export function TalkScene({ line, talk, mood, back }: { line: string; talk: () => void; mood: () => void; back: () => void }) {
  return (
    <Stage
      id="talk"
      ui={
        <>
          <div className="fixed inset-x-0 z-20 px-3" style={{ bottom: 'calc(64px + env(safe-area-inset-bottom))' }}>
            <div className="ps-panel px-4 py-3">
              <div className="text-[18px] leading-snug">{line}</div>
            </div>
          </div>
          <Bar
            items={[
              ['x', t('Ещё'), talk],
              ['tri', t('Как я?'), mood],
              ['o', t('Назад'), back],
            ]}
          />
        </>
      }
    />
  )
}

// выбор героя — как экран «SELECT CHARACTER» игр PS2: стена портретов в перспективе, табличка выбранного сверху,
// подсказки кнопок снизу; герои — люди Rocketbox (rooms/heroes.ts), пол мини-себя — по выбранному герою
const HERO_KIND: Record<string, string> = { Female: 'Девушка', Male: 'Парень', Business: 'Офис', Sports: 'Спорт', Delivery: 'Курьер', Police: 'Полиция' }
const heroLabel = (id: string) => isMine(id) ? t('Это ты') : `${t(HERO_KIND[id.split('_')[0]] ?? id)} ${id.slice(-2)}`
const thumb = (id: string) => `${import.meta.env.BASE_URL}models/rocketbox/${id}/thumb.jpg`
/** Портрет в сетке: обычный или свой. */
const cellOf = (on: boolean) => `aspect-[4/5] overflow-hidden rounded-[3px] border-2 ${on ? 'border-white shadow-[0_0_10px_#6ab0ff]' : 'border-[#2a3a6a]'}`

/** Табличка выбранного героя: портрет на зелёной сетке и имя — правый низ экрана (расстановка хозяйки в превью). */
function HeroPlate({ id }: { id: string }) {
  const face = useHeroThumb(id)
  return (
    <div data-ui="plate" className="fixed z-20 flex flex-col gap-1.5" style={{ right: 'max(12px, 5vw)', bottom: 'calc(72px + env(safe-area-inset-bottom))' }}>
      <div className="text-[22px] font-bold italic tracking-wide text-white [text-shadow:0_0_6px_#3a6ad8,2px_2px_0_#0c1430]">{t('ВЫБОР ГЕРОЯ')}</div>
      <div className="flex items-center gap-2 rounded-xl border-2 border-[#9fb4e0] bg-[#0c1a14] p-1.5 pr-4 shadow-[inset_0_0_14px_#000] [background-image:linear-gradient(#1f5a3a_1px,transparent_1px),linear-gradient(90deg,#1f5a3a_1px,transparent_1px)] [background-size:8px_8px]">
        <img src={face} alt="" className="h-12 w-12 rounded object-cover" />
        <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#6ab0ff] text-[12px] text-[#6ab0ff]">1</span>
        <span className="text-[17px] font-bold italic text-white [text-shadow:0_0_4px_#6ab0ff]">{heroLabel(id)}</span>
      </div>
    </div>
  )
}

/** Стена портретов 6 × 3; выбранный — в светящейся рамке. Сверху — создание по фото и свои герои. */
function HeroWall({ look, onChange, onPhoto }: { look: Look; onChange: (l: Look) => void; onPhoto: () => void }) {
  const cur = heroIdOf(look.hero)
  const mine = useMine().slice(0, 3)
  return (
    <div className="py-1">
      <div className="grid grid-cols-6 gap-[3px] rounded-lg border-2 border-[#c8d4f0] bg-[#101830] p-[4px] shadow-[0_6px_18px_#000a]">
        <button className="ps-btn on !rounded-[3px] !px-2 !text-[14px] leading-tight" style={{ gridColumn: `span ${6 - mine.length}` }} onClick={() => (sfx.select(), onPhoto())}>
          {t('Создать себя по фото')}
        </button>
        {mine.map((m) => (
          <button key={m.id} aria-label={heroLabel(m.id)} className={cellOf(m.id === cur)} onClick={() => (sfx.move(), onChange({ ...look, hero: m.id, gender: HEROES[baseOf(m.id)].sex }))}>
            <img src={m.thumb} alt="" className={`h-full w-full object-cover ${m.id === cur ? '' : 'opacity-80'}`} />
          </button>
        ))}
        {Object.keys(HEROES).map((id) => (
          <button
            key={id}
            aria-label={heroLabel(id)}
            className={cellOf(id === cur)}
            onClick={() => (sfx.move(), onChange({ ...look, hero: id, gender: HEROES[id].sex }))}
          >
            <img src={thumb(id)} alt="" className={`h-full w-full object-cover ${id === cur ? '' : 'opacity-80'}`} />
          </button>
        ))}
      </div>
    </div>
  )
}

/** Создание мини-себя: объёмная комната скейтера (rooms/create.ts) и окно в общем стиле приложения. */
export function CreateScene({ look, onChange, onDone, onCancel }: { look: Look; onChange: (l: Look) => void; onDone: () => void; onCancel?: () => void }) {
  const ready = look.name.trim().length > 0
  const [photo, setPhoto] = useState(false) // открыто создание по фото
  const mine = useMine()
  const hero = heroIdOf(look.hero)
  const was = useRef(hero) // кто стоял до правки: при «Назад» он вернётся — его не убираем
  // хранятся три своих героя: лишние пробы убираются, когда выбор закончен
  const tidy = () => void dropMine(mine.map((m) => m.id).filter((id, i) => i > 2 && id !== hero && id !== was.current)).catch(() => undefined)
  return (
    <Stage
      id="create"
      ui={
        <>
          {!photo && <HeroPlate id={hero} />}
          {/* окно выбора — справа вверху, герой стоит под ним в полный рост (расстановка хозяйки в превью); окно целиком
              развёрнуто вглубь, как стена портретов в играх PS2, края скруглены по ней */}
          <div className="fixed z-20 [perspective:620px]" style={{ top: 'calc(30px + env(safe-area-inset-top))', right: 'max(12px, 6vw)' }}>
            <div data-ui="panel" className="ps-panel sheet-in w-[min(88vw,368px)] !rounded-2xl [transform:rotateY(-10deg)_rotateX(4deg)]">
              {photo ? (
                <Suspense fallback={<div className="p-4 text-center text-[14px]">{t('Загрузка…')}</div>}>
                  <PhotoHero look={look} onHero={(id) => onChange({ ...look, hero: id, gender: HEROES[baseOf(id)].sex })} />
                </Suspense>
              ) : (
              <div className="flex flex-col gap-1 p-2">
                <div className="flex gap-2">
                  <input className="ps-input min-w-0 flex-1 rounded-lg px-3 py-2 text-[17px]" placeholder={t('ТВОЁ ИМЯ')} maxLength={14} value={look.name} onChange={(e) => onChange({ ...look, name: e.target.value })} />
                  <MicButton onText={(s) => onChange({ ...look, name: s.slice(0, 14) })} />
                </div>
                <HeroWall look={look} onChange={onChange} onPhoto={() => setPhoto(true)} />
              </div>
              )}
            </div>
          </div>
          {/* кнопки — в нижней полосе, как в комнатах; без имени «Готово» не срабатывает */}
          <Bar
            items={photo ? [['o', t('К героям'), () => (sfx.back(), setPhoto(false))]] : [
              ['x', <span className={ready ? '' : 'opacity-40'}>{t('Готово')}</span>, () => ready && (sfx.sticker(), tidy(), onDone())],
              ...(onCancel ? [['o', t('Назад'), () => (sfx.back(), tidy(), onCancel())] as [PadKey, string, () => void]] : []),
            ]}
          />
        </>
      }
    />
  )
}

/** После пропуска: скелет всё ещё ждёт у приставки. */
export function MissingScene({ gap, name, gender, onBack }: { gap: number; name: string; gender?: Look['gender']; onBack: () => void }) {
  const g = (t: string) => gx(t, gender)
  return (
    <Stage
      id="missing"
      ui={
        <>
          <div className="ps fixed inset-x-0 z-20 px-5 text-[21px] leading-snug" style={{ bottom: 'calc(70px + env(safe-area-inset-bottom))' }}>
            {g(t('{0}, я ждал{|а} тебя {1} {2}…', name, gap, plural(gap, t('день'), t('дня'), t('дней'))))}
            <br />
            <span className="g">{g(t('Рад{|а}, что ты вернул{ся|ась}!'))}</span>
            <br />
            <span className="text-[16px]">{t('Бонус: +15 к настроению на сегодня.')}</span>
          </div>
          <Bar items={[['x', g(t('Я тоже скучал{|а}')), onBack]]} />
        </>
      }
    />
  )
}

/** Комната мини-себя, когда она уже создана: карточка — имя, кто, стадия, сколько дней вместе, настроение и шкалы. */
export function ProfileScene({ look, stage, days, mood, stats, onEdit, onBack }: { look: Look; stage: string; days: number; mood: string; stats: Stats; onEdit: () => void; onBack: () => void }) {
  const { state } = useStore()
  const rows = needRows(stats, state.settings.track).map(([, label, v]): [string, number | null] => [label, v]) // только то, что отслеживается
  return (
    <Stage
      id="create"
      ui={
        // карточка — узкая, у правого края внизу: герой виден рядом в полный рост (расстановка хозяйки в превью)
        <div className="fixed z-20" style={{ right: 'max(12px, 5vw)', bottom: 'calc(26px + env(safe-area-inset-bottom))' }}>
          <div data-ui="card" className="ps-panel sheet-in w-[min(72vw,284px)]">
            <div className="ps2-bar px-3 py-1 text-center text-[14px]">{t('МИНИ-{0}', look.name.toUpperCase())}</div>
            <div className="flex flex-col gap-2 p-3">
              <div className="flex items-baseline justify-between gap-2 text-[14px]">
                <span>{look.gender === 'f' ? t('Она') : t('Он')} · {stage}</span>
                <span className="text-[#9aa6c8]">{t('Вместе {0} {1}', days, plural(days, t('день'), t('дня'), t('дней')))}</span>
              </div>
              <div className="text-[13px] text-[#9aa6c8]">
                {t('Настроение')}: <span className="text-white">{mood}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {rows.map(([label, v]) => (
                  <div key={label}>
                    <div className="text-[11.5px] leading-none text-[#9aa6c8]">{label}</div>
                    <div className="need-bar mt-[4px]">
                      <span style={{ width: `${v ?? 0}%`, background: v === null ? 'transparent' : barColor(v), boxShadow: v === null ? 'none' : `0 0 6px ${barColor(v)}` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col px-2 pb-2">
              <button className="ps-item" onClick={() => (sfx.select(), onEdit())}>
                <Pad k="x" size={18} /> {t('ИЗМЕНИТЬ')}
              </button>
              <button className="ps-item" onClick={() => (sfx.back(), onBack())}>
                <Pad k="o" size={18} /> {t('НАЗАД')}
              </button>
            </div>
          </div>
        </div>
      }
    />
  )
}
