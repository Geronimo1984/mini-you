import { useEffect, useRef, useState } from 'react'
import { sfx } from '../hud/sfx'
import { t } from '../lib/i18n'
import type { Look } from '../lib/types'
import { HEROES, heroIdOf } from '../scenes/rooms/heroes'
import type { Grade, PhotoNote } from './judge'
import { baseOf, dropMine, isMine, saveMine, useMine } from './saved'

// Создание себя по фото (окно в экране выбора героя): фото → замечания к нему → тело, одежда и причёска → герой сам
// встаёт в комнату за окном. Всё считается на устройстве, движок (engine.js) грузится здесь же.

const engine = () => import('./engine')

const NOTES: Record<PhotoNote, string> = {
  small: 'Лицо слишком мелкое — подойди ближе',
  blur: 'Фото размыто — держи камеру ровно',
  dark: 'Слишком темно — встань к окну',
  turn: 'Поверни лицо прямо к камере',
  tilt: 'Не наклоняй голову вверх и вниз',
  glasses: 'Сними очки',
  hair: 'Половина лица закрыта волосами или в тени',
  shadow: 'Резкие тени — уйди с солнца',
  eyes: 'Открой глаза пошире',
  mouth: 'Закрой рот',
  people: 'Лучше фото, где ты без других людей',
}
const GRADES: Record<Grade, { label: string; mark: string; color: string }> = {
  good: { label: 'Отлично', mark: '✓', color: '#8ef0b0' },
  fair: { label: 'Можно, но будет хуже', mark: '!', color: '#ffcf6a' },
  bad: { label: 'Не подойдёт', mark: '✕', color: '#ff9a9a' },
}
// кому подходит готовая длинная причёска: проверены все героини, у остальных из-под неё видны свои светлые волосы
const LONG_FITS = ['Female_Adult_08', 'Female_Adult_05', 'Business_Female_04', 'Sports_Female_02']
// лицо с фото плохо встаёт: маска на лице или светлые волосы при бровях с фото — только обычные герои
const NO_FACE = ['Police_Male_02', 'Female_Adult_01', 'Female_Adult_04', 'Male_Adult_16']
const BODIES = Object.keys(HEROES).filter((id) => !NO_FACE.includes(id))
/** Тело для фото: какой герой стоит, а если он не подходит — первый подходящий его пола. */
const bodyOf = (id: string) => (BODIES.includes(id) ? id : BODIES.find((b) => HEROES[b].sex === HEROES[id].sex)!)
const STEPS = ['Леплю лицо…', 'Рисую кожу и волосы…', 'Примеряю причёску…']

type Job = { crop: HTMLCanvasElement; url: string; grade: Grade; notes: PhotoNote[] }

export default function PhotoHero({ look, onHero }: { look: Look; onHero: (id: string) => void }) {
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [base, setBase] = useState(() => bodyOf(baseOf(heroIdOf(look.hero))))
  const [long, setLong] = useState(false)
  const [made, setMade] = useState('') // из чего вылеплен показанный герой: то же самое второй раз не лепим
  const [open, setOpen] = useState(true) // выбор тела и причёски; герой готов — сворачивается, иначе на телефоне закрывает ему лицо
  const file = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  const hero = heroIdOf(look.hero)
  const own = useMine().find((m) => m.id === hero)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      void engine().then((e) => !alive.current && e.release())
    }
  }, [])

  /** Долгая работа: надпись, ошибка — словами для игрока. Окно закрыли — итог уже не нужен. */
  const run = async (label: string, work: () => Promise<void>) => {
    if (busy) return
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      console.error(e)
      if (alive.current) setError(e instanceof Error && e.message === 'format' ? t('Это фото не открылось. Подойдёт JPG или PNG.') : t('Не получилось. Попробуй ещё раз или возьми другое фото.'))
    }
    if (alive.current) setBusy('')
  }

  const take = (f: File | undefined) =>
    f &&
    run(t('Ищу лицо…'), async () => {
      const r = await (await engine()).preparePhoto(f)
      if (!alive.current) return
      if (!r) return setError(t('Не вижу лица. Нужно фото, где лицо крупно и целиком.'))
      if (r.grade === 'bad') sfx.back()
      else sfx.select()
      setJob({ ...r, url: r.crop.toDataURL('image/jpeg', 0.85) })
      setMade('')
      setOpen(true)
    })

  const fits = LONG_FITS.includes(base)
  const wig = long && fits
  const recipe = `${base}|${wig}`
  const build = () =>
    job &&
    job.grade !== 'bad' &&
    run(t(STEPS[0]), async () => {
      const { model, thumb } = await (await engine()).buildHero(job.crop, base, wig, (n) => alive.current && setBusy(t(STEPS[n])))
      if (!alive.current) return
      const id = await saveMine(base, model, thumb)
      if (!alive.current) return
      sfx.sticker()
      setMade(recipe)
      setOpen(false)
      onHero(id)
    })

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    void take(e.target.files?.[0])
    e.target.value = '' // то же фото можно выбрать ещё раз
  }

  return (
    <div className="flex flex-col gap-2 p-3 text-[14px] leading-snug" aria-busy={!!busy}>
      <input ref={file} type="file" accept="image/*" hidden data-ui="photo" onChange={pick} />
      <input ref={camera} type="file" accept="image/*" capture="user" hidden onChange={pick} />
      <div className="ps-title text-[17px]">{t('Ты — герой игры')}</div>

      {job ? (
        <div className="flex gap-3">
          <img src={job.url} alt={t('Твоё фото')} className="h-[92px] w-[92px] shrink-0 rounded-lg border-2 border-[#9fb4e0] object-cover" />
          {made && own && <img src={own.thumb} alt={t('Это ты')} className="h-[92px] w-[92px] shrink-0 rounded-lg border-2 border-white object-cover shadow-[0_0_10px_#6ab0ff]" />}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
            {made ? !open && (
              <button className="ps-btn !px-2 !py-1.5 !text-[13px]" onClick={() => (sfx.move(), setOpen(true))}>
                {t('Изменить')}
              </button>
            ) : (
              <div role="status">
                <div className="flex items-center gap-1.5 font-bold" style={{ color: GRADES[job.grade].color }}>
                  <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[12px] leading-none" style={{ borderColor: 'currentColor' }}>
                    {GRADES[job.grade].mark}
                  </span>
                  {t(GRADES[job.grade].label)}
                </div>
                {job.notes.slice(0, job.grade === 'bad' ? 3 : 2).map((n) => (
                  <div key={n} className="text-[13px]">
                    · {t(NOTES[n])}
                  </div>
                ))}
              </div>
            )}
            <button className={`ps-btn !px-2 !py-1.5 !text-[13px] ${made ? '' : 'self-start'} ${job.grade === 'bad' ? 'on' : ''}`} disabled={!!busy} onClick={() => file.current?.click()}>
              {t('Другое фото')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div>
            {['Лицо прямо, крупно и целиком', 'Дневной свет, без резких теней', 'Без очков, волосы убраны с лица'].map((s) => (
              <div key={s}>· {t(s)}</div>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="ps-btn on min-h-[44px] flex-1" disabled={!!busy} onClick={() => file.current?.click()}>
              {t('Выбрать фото')}
            </button>
            {matchMedia('(pointer: coarse)').matches && (
              <button className="ps-btn min-h-[44px] flex-1" disabled={!!busy} onClick={() => camera.current?.click()}>
                {t('Снять себя')}
              </button>
            )}
          </div>
          <div className="text-[12px] text-[#b8c8ff]">{t('Фото не покидает устройство и не сохраняется в игре.')}</div>
        </>
      )}

      {job && job.grade !== 'bad' && open && (
        <>
          <div className="text-[13px] text-[#b8c8ff]">{t('Тело, одежда и причёска')}</div>
          <div className="grid grid-cols-7 gap-[2px] rounded-lg border-2 border-[#c8d4f0] bg-[#101830] p-[3px]">
            {BODIES.map((id) => (
              <button
                key={id}
                aria-pressed={id === base}
                disabled={!!busy}
                className={`aspect-[4/5] overflow-hidden rounded-[3px] border-2 ${id === base ? 'border-white shadow-[0_0_10px_#6ab0ff]' : 'border-[#2a3a6a]'}`}
                onClick={() => (sfx.move(), setBase(id))}
              >
                <img src={`${import.meta.env.BASE_URL}models/rocketbox/${id}/thumb.jpg`} alt={id} className={`h-full w-full object-cover ${id === base ? '' : 'opacity-80'}`} />
              </button>
            ))}
          </div>
          {fits && (
            <div className="flex gap-2">
              {([[false, 'Её причёска'], [true, 'Длинные волосы']] as const).map(([v, label]) => (
                <button key={label} aria-pressed={long === v} disabled={!!busy} className={`ps-btn flex-1 !px-2 !text-[13px] ${long === v ? 'on' : ''}`} onClick={() => (sfx.move(), setLong(v))}>
                  {t(label)}
                </button>
              ))}
            </div>
          )}
          <button className="ps-btn on min-h-[44px]" disabled={!!busy} onClick={() => (made === recipe ? setOpen(false) : void build())}>
            {made === recipe ? t('Оставить так') : made ? t('Переделать') : t('Создать героя')}
          </button>
        </>
      )}

      {busy && (
        <div role="status" className="animate-pulse text-center text-[#8ec0ff]">
          {busy}
        </div>
      )}
      {error && (
        <div role="alert" className="text-[#ff9a9a]">
          {error}
        </div>
      )}
      {!job && own && isMine(hero) && (
        <button
          className="self-start text-[13px] text-[#ff9a9a] underline"
          disabled={!!busy}
          onClick={() => {
            sfx.back()
            onHero(baseOf(hero))
            void dropMine([hero]).catch(() => undefined)
          }}
        >
          {t('Удалить этого героя с устройства')}
        </button>
      )}
    </div>
  )
}
