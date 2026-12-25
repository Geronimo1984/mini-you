import { useEffect, useRef, useState } from 'react'
import type * as THREE from 'three'
import { canPut, emptyCake, makeOrder, nextStep, onBelt, patience, put, same, STATIONS, type CakeSpec } from '../lib/cakes'
import { t } from '../lib/i18n'
import type { Shop } from './cakeScene'
import type { End } from './MiniGames'
import { sfx } from './sfx'

// «Торт по заказу»: ленту двигаешь сам — вперёд и назад, под каждым аппаратом выбираешь одну из трёх кнопок. Собрал точно
// как на экране — торт уезжает в коробке; ошибся или не успел — минус сердечко. Сцена — cakeScene, правила — lib/cakes.

type Live = { pos: number; x: number; k: CakeSpec; want: CakeSpec; tv: number; left: number; max: number; view: THREE.Group; fresh: number; out: number; ok: boolean }

export function CakeShop({ onEnd }: { onEnd: End }) {
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState<'' | 'ok' | 'bad'>('')
  const [hud, setHud] = useState({ score: 0, lives: 3, done: 0 })
  const [tip, setTip] = useState('')
  const tapRef = useRef<(e: { clientX: number; clientY: number }) => void>(() => {})
  const endRef = useRef(onEnd)
  endRef.current = onEnd

  useEffect(() => {
    if (!host.current) return
    const canvas = document.createElement('canvas') // новый на каждый запуск: после dispose старый уже не оживить
    canvas.className = 'absolute inset-0 h-full w-full touch-none'
    canvas.style.filter = 'saturate(1.2)'
    host.current.append(canvas)
    let dead = false
    let raf = 0
    let shop: Shop | null = null
    let onKey: ((e: KeyboardEvent) => void) | null = null
    void (async () => {
      const lib = await import('./cakeScene')
      if (dead) return
      const S = (shop = lib.makeCakeShop(canvas))
      const { stX, TRAYS, BATTER, CREAM, ICING } = lib
      const colors = [['#ffa3c4', '#ffa3c4', '#ffa3c4'], BATTER, CREAM, ICING, ['#e3062c', '#ffd21e', '#ff1f4b']]
      const s = { cakes: [] as Live[], time: 0, roll: 0, score: 0, combo: 0, lives: 3, done: 0, over: 0, tip: 0 }
      const say = (x: string, sec: number) => (setTip(x), (s.tip = sec))
      const show = () => setHud({ score: s.score, lives: s.lives, done: s.done })
      const redraw = (c: Live, drop = false) => {
        S.scene.remove(c.view)
        c.view = S.buildCake(c.k, TRAYS[c.tv])
        c.view.position.x = c.x
        c.fresh = drop ? 0 : 1
        S.scene.add(c.view)
      }
      const spawn = () => {
        const tv = [0, 1].find((n) => !s.cakes.some((c) => c.tv === n && !c.out))
        if (tv === undefined) return
        const want = makeOrder(s.done)
        const max = patience(want, s.done) * (onBelt(s.done) > 1 ? 1.45 : 1)
        const c: Live = { pos: 0, x: stX(-1.4), k: emptyCake(), want, tv, left: max, max, view: S.buildCake(emptyCake(), TRAYS[tv]), fresh: 1, out: 0, ok: false }
        c.view.position.x = c.x
        S.scene.add(c.view)
        s.cakes.push(c)
        S.setOrder(tv, want)
        S.setBar(tv, 1)
      }
      const live = () => s.cakes.filter((c) => !c.out)
      const fail = (c: Live, why: string) => {
        c.out = 0.001
        c.ok = false
        s.combo = 0
        s.lives--
        S.setMood(-1.2)
        S.burst(c.x, 0.7, 0, ['#8a7f95', '#d8cfe0', TRAYS[c.tv]], 26, 3)
        S.scene.remove(c.view)
        S.setOrder(c.tv, null)
        sfx.miss()
        say(why, 1.8)
        show()
        if (s.lives <= 0) s.over = 1.7
      }
      const deliver = (c: Live) => {
        if (!same(c.k, c.want)) return fail(c, t('Не тот торт!'))
        c.out = 0.001
        c.ok = true
        s.combo++
        s.done++
        const quick = c.left > c.max * 0.5
        const got = 10 * Math.min(5, s.combo) + (quick ? 5 : 0)
        s.score += got
        S.setMood(1.3)
        S.pack(stX(5))
        S.setOrder(c.tv, null)
        S.burst(stX(5), 1.3, 0.3, ['#ff7ac8', '#ffd86a', '#ffffff', '#5ad0ff'], 34, 4)
        ;[659, 784, 988, 1319].forEach((f, i) => setTimeout(() => !dead && sfx.blip(f, 0.16, 'triangle', 0.08), i * 75))
        say(quick ? t('Быстро и точно! +{0}', got) : `+${got}`, 1.5)
        show()
      }
      const go = (d: number) => {
        if (s.over) return
        S.domes[d < 0 ? 0 : 1].press = 1
        const on = live()
        if (!on.length || on.some((c) => c.pos >= STATIONS)) return
        if (d < 0 && Math.min(...on.map((c) => c.pos)) <= 0) return void sfx.blip(170, 0.1, 'square', 0.04)
        for (const c of on) c.pos += d
        sfx.blip(d > 0 ? 330 : 262, 0.09, 'triangle', 0.06)
      }
      const press = (st: number, v: number) => {
        if (s.over) return
        S.keys[st][v].press = 1
        const c = live().find((q) => q.pos === st && Math.abs(q.x - stX(st)) < 0.35)
        if (!c) return void sfx.blip(170, 0.08, 'square', 0.03)
        if (!canPut(c.k, st)) {
          sfx.blip(170, 0.1, 'square', 0.04)
          if (st && c.k.shape < 0) say(t('Сначала поставь форму'), 1.5)
          else if (st > 1 && !c.k.layers.length) say(t('Сначала залей тесто'), 1.5)
          return
        }
        S.pour(st, colors[st][v], c.view.userData.high)
        put(c.k, st, v)
        redraw(c, true)
        S.burst(c.x, c.view.userData.high + 0.2, 0.2, [colors[st][v], '#ffffff'], 9, 1.8)
        sfx.blip(440 + st * 110, 0.12, 'sine', 0.08)
        sfx.blip(660 + st * 110, 0.1, 'triangle', 0.04)
      }
      const toss = () => {
        const c = live().sort((a, b) => b.pos - a.pos)[0]
        if (!c || s.over || c.k.shape < 0) return
        c.k = emptyCake()
        S.burst(c.x, 0.6, 0.2, ['#8a7f95', '#ffffff'], 16, 2.4)
        redraw(c)
        sfx.blip(220, 0.18, 'sawtooth', 0.04)
        say(t('В ведро! Начни этот торт заново'), 1.8)
      }
      tapRef.current = (e) => {
        const h = S.aim(e)
        if (h.key) press(...h.key)
        else if (h.go) go(h.go)
        else if (h.bin) toss()
      }
      onKey = (e) => {
        if (e.repeat) return
        if (e.key === 'ArrowRight') go(1)
        else if (e.key === 'ArrowLeft') go(-1)
      }
      window.addEventListener('keydown', onKey)

      const step = (dt: number) => {
        s.time += dt
        if (s.tip > 0 && (s.tip -= dt) <= 0) setTip('')
        // лента: все торты едут вместе, рисунок резины — с ними
        const was = s.cakes[0]?.x
        for (const c of s.cakes) {
          if (c.out) {
            c.out += dt
            if (c.ok && c.out > 0.34) S.scene.remove(c.view) // коробка накрыла
            continue
          }
          c.x += (stX(c.pos) - c.x) * Math.min(1, dt * 9)
          if (Math.abs(stX(c.pos) - c.x) < 0.004) c.x = stX(c.pos)
          c.view.position.x = c.x
          c.fresh = Math.min(1, c.fresh + dt * 2.6)
          const f = c.view.userData.fresh as THREE.Object3D | null
          if (f) {
            // новая часть падает и пружинит
            const k = c.fresh
            const fall = Math.min(1, k / 0.45)
            const sq = k > 0.45 ? Math.sin(((k - 0.45) / 0.55) * Math.PI * 2) * (1 - k) * 0.55 : 0
            f.position.y = c.view.userData.freshY + (1 - fall * fall) * 0.75
            f.scale.set(1 + sq, 1 - sq, 1 + sq)
          }
          if (!s.over) {
            c.left -= dt
            S.setBar(c.tv, Math.max(0, c.left / c.max))
            if (c.pos >= STATIONS && Math.abs(c.x - stX(STATIONS)) < 0.02) deliver(c)
            else if (c.left <= 0) fail(c, t('Не дождались!'))
          }
        }
        const lead = s.cakes[0]
        if (lead && !lead.out && was !== undefined) s.roll += lead.x - was
        s.cakes = s.cakes.filter((c) => c.out < 0.6)
        // следующий поднос — когда предыдущий отъехал
        if (!s.over && live().length < onBelt(s.done) && !live().some((c) => c.pos < 2)) spawn()
        // подсказка первым тортам: нужная кнопка горит ярче
        const hint = s.done < 2 && live()[0] ? nextStep(live()[0].k, live()[0].want) : null
        for (const n of [0, 1]) {
          const c = s.cakes.find((q) => q.tv === n && !q.out)
          S.shadeTray(n, c?.x ?? 0, !!c)
        }
        const ahead = live().sort((a, b) => b.pos - a.pos)[0] // на него смотрит шеф
        S.frame(dt, s.time, s.roll, (st, v) => {
          const c = live().find((q) => q.pos === st)
          if (!c || !canPut(c.k, st)) return 0
          return hint ? (hint[0] === st && hint[1] === v ? 2.4 : 0) : 1
        }, { x: ahead?.x ?? 0, hurry: ahead ? Math.max(0, 1 - ahead.left / ahead.max / 0.35) : 0 })
        if (s.over && (s.over -= dt) <= 0) {
          endRef.current(s.score, s.score / 12)
          return false
        }
        return true
      }
      spawn()
      say(t('Собери торт как на экране. Лента — большими кнопками'), 6)
      setReady('ok')
      let last = performance.now()
      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000)
        last = now
        if (step(dt)) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      if (import.meta.env.DEV) (window as unknown as { __cake: unknown }).__cake = { s, S, go, press, toss, nextStep }
    })().catch((e) => {
      console.error(e)
      if (!dead) setReady('bad')
    })
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      if (onKey) window.removeEventListener('keydown', onKey)
      shop?.dispose()
      canvas.remove()
    }
  }, [])

  return (
    <>
      <div className="flex justify-between px-4 pt-2 text-[15px]">
        <span>{t('Очки: {0}', hud.score)}</span>
        <span>{t('Тортов: {0}', hud.done)}</span>
        <span className="text-[#ff7ab0]">{'♥'.repeat(Math.max(0, hud.lives))}</span>
      </div>
      <div className="relative mt-1 min-h-0 w-full flex-1">
        <div ref={host} className="absolute inset-0" onPointerDown={(e) => (e.preventDefault(), tapRef.current(e))} />
        {tip && <div className="pointer-events-none absolute inset-x-0 top-1 flex justify-center px-6"><span className="rounded-full bg-[#4a1f6ee0] px-4 py-1.5 text-center text-[15px] text-[#ffe9b0]">{tip}</span></div>}
        {ready !== 'ok' && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-[#e8dcff]">{ready ? t('Не получилось открыть кондитерскую') : t('Разогреваю печь…')}</div>}
      </div>
    </>
  )
}
