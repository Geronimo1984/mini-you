import { useEffect, useRef, useState } from 'react'
import { clearWay, BELT, DROP, FLOCK, gate, LAP, makeLevel, STEP, type Bag } from '../lib/bags'
import { t } from '../lib/i18n'
import type { BagView, Shop } from './bagScene'
import type { End } from './MiniGames'
import { sfx } from './sfx'

// Пакеты на кассе (механика Color Bus Jam). На столе — затор из пакетов на колёсиках: нажал — пакет выезжает по своей
// стрелке, если путь свободен, и встаёт на место у кассы. Продукты стоят в очереди на ленте и сами бегут в пакет
// своего цвета. Полный пакет закрывается и уезжает. Все места заняты, а первому в очереди некуда — проиграл;
// время вышло — тоже. Изредка пробегает супер-еда: поймал в пакет — секунды и монеты. Раскладка — lib/bags, сцена — bagScene.

type P = [number, number]
type Live = Bag & {
  st: 'grid' | 'drive' | 'slot' | 'leave'
  slot: number
  path: P[] // куда ехать (x, z в сцене)
  x3: number
  z3: number
  got: number // уже внутри
  way: number // бегут к нему
  bump: number // упёрся или подпрыгнул, 1 → 0
  bad: number // путь закрыт — краснеет
  open: number // крышка, 0–1
  grow: number // 0 — размер на столе, 1 — у кассы
  t: number // время с начала отъезда
  free: boolean
  view: BagView | null
}
type Runner = { kind: number; bag: Live; from: P; t: number; dur: number; turn: number }
type Item = { kind: number; hidden: boolean; turn: number; fall: number } // на ленте: поворот вокруг себя, падение на ленту 0–1
const FOOD_SIZE = 0.46
const SPIN = 1.9 // с какой скоростью продукты крутятся (рад/с)
const CONFETTI = ['#ff7ac8', '#ffd86a', '#5ad0ff', '#8af08a', '#c9a0ff', '#ffffff']
const SUPER_TIME = 8 // секунд за супер-еду
const SUPER_COINS = 3
const ease = (k: number) => k * k * (3 - 2 * k)

export function BagJam({ level, onEnd }: { level: number; onEnd: End }) {
  const host = useRef<HTMLDivElement>(null)
  const [lv] = useState(() => makeLevel(level))
  const [ready, setReady] = useState<'' | 'ok' | 'bad'>('')
  const [hud, setHud] = useState({ left: lv.time, bags: 0 })
  const [tip, setTip] = useState('')
  const [big, setBig] = useState<null | { s: string; win: boolean }>(null)
  const tapRef = useRef<(e: { clientX: number; clientY: number }) => void>(() => {})
  const endRef = useRef(onEnd)
  endRef.current = onEnd

  useEffect(() => {
    if (!host.current) return
    // холст — новый на каждый запуск: после dispose старый уже не оживить
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 h-full w-full touch-none'
    canvas.style.filter = 'saturate(1.2)'
    host.current.append(canvas)
    let dead = false
    let raf = 0
    let shop: Shop | null = null
    void (async () => {
      const lib = await import('./bagScene')
      const S = await lib.makeShop(canvas, lv.cols, lv.rows, lv.slots, lv.tint)
      if (dead) return S.dispose()
      shop = S
      const { FOOD, BELT_Y, SLOT_Z, GRID_Z } = lib
      const color = (k: number) => FOOD[k][1]
      const s = {
        bags: lv.bags.map((b): Live => ({
          ...b, st: 'grid', slot: -1, path: [], got: 0, way: 0, bump: 0, bad: 0, open: 0, grow: 0, t: 0, free: false, view: S.makeBag(b),
          x3: -S.gw / 2 + (b.x + b.w / 2) * S.cell, z3: GRID_Z + (b.y + b.h / 2) * S.cell,
        })),
        belt: [...Array(BELT)].map((_, i): Item | null => (lv.queue[i] ? { ...lv.queue[i], turn: i * 0.8, fall: -i * 0.12 / FLOCK } : null)), // места на ленте
        queue: lv.queue.slice(BELT), // ждут, пока место освободится
        roll: 0, // сколько лента проехала
        runs: [] as Runner[],
        left: lv.time,
        time: 0,
        next: 0,
        stuck: 0,
        over: null as null | { win: boolean; why: string; t: number },
        done: 0,
        kick: 0,
        tick: 0,
        tip: { s: '', t: 0 },
        // супер-еда: с третьего уровня, примерно в каждом третьем
        hero: { at: lv.n >= 3 && Math.random() < 0.35 ? lv.time * (0.15 + Math.random() * 0.3) : Infinity, st: 'wait' as 'wait' | 'walk' | 'jump' | 'gone', x: 0, t: 0, bag: null as Live | null, from: [0, 0] as P, got: 0 },
      }
      const say = (x: string, sec: number) => {
        s.tip = { s: x, t: sec }
        setTip(x)
      }
      const refree = () => {
        const grid = s.bags.filter((q) => q.st === 'grid')
        for (const b of grid) b.free = clearWay(b, grid, lv.cols, lv.rows)
      }
      refree()
      if (lv.n <= 2) say(t('Нажми на пакет — он выедет по стрелке'), 6)
      else if (lv.n === 8) say(t('Теперь смотри на картинку на пакете'), 6)
      else if (lv.n === 12) say(t('Продукты в фольге видно только вблизи'), 6)

      const HERO_Z = (SLOT_Z + GRID_Z) / 2 + 0.25
      const over = (win: boolean, why = '') => {
        s.over = { win, why, t: win ? 2 : 1.8 }
        setBig({ s: win ? t('Уровень {0} пройден!', lv.n) : why, win })
      }
      const drive = (b: Live) => {
        const no = (x?: string) => {
          b.bump = b.bad = 1
          sfx.blip(170, 0.1, 'square', 0.04)
          if (x) say(x, 1.4)
        }
        if (!b.free) return no()
        const slot = [...Array(lv.slots).keys()].find((i) => !s.bags.some((q) => q.slot === i))
        if (slot === undefined) return no(t('Нет свободного места'))
        // выезд: прямо по стрелке за край стола, вдоль края к проезду и на своё место
        const [dx, dy] = STEP[b.dir]
        const side = S.gw / 2 + 0.75
        const lane = GRID_Z - 0.35
        const down = GRID_Z + S.gd + 0.6
        const to: P = [S.slotX(slot), SLOT_Z]
        if (dx) b.path = [[dx * side, b.z3], [dx * side, lane]]
        else if (dy > 0) {
          const e = b.x3 < 0 ? -side : side
          b.path = [[b.x3, down], [e, down], [e, lane]]
        } else b.path = [[b.x3, lane]]
        b.path.push([to[0], lane], to)
        b.st = 'drive'
        b.slot = slot
        refree()
        sfx.blip(392, 0.1, 'triangle', 0.07)
        sfx.blip(587, 0.14, 'triangle', 0.05)
      }
      tapRef.current = (e) => {
        if (s.over) return
        const ray = S.aim(e)
        const H = s.hero
        if (H.st === 'walk') {
          // по супер-еде попадает и палец рядом
          const p = S.hero.position.clone()
          p.y += 0.7
          if (ray.ray.distanceToPoint(p) < 0.95) {
            const b = s.bags.filter((q) => q.st === 'slot').sort((a, z) => Math.abs(a.x3 - H.x) - Math.abs(z.x3 - H.x))[0]
            if (!b) return say(t('Сначала подгони к кассе пакет'), 1.6)
            Object.assign(H, { st: 'jump', t: 0, bag: b, from: [H.x, HERO_Z] })
            sfx.blip(784, 0.12, 'triangle', 0.08)
            return
          }
        }
        // сначала — чья крышка под пальцем (ручки соседей не мешают), потом — чей бок
        const o = ray.ray.origin
        const d = ray.ray.direction
        const k = (0.08 + S.cell * 1.02 - o.y) / d.y
        const gx = (o.x + d.x * k + S.gw / 2) / S.cell
        const gy = (o.z + d.z * k - GRID_Z) / S.cell
        let hit: Live | null = s.bags.find((b) => b.st === 'grid' && gx >= b.x && gx < b.x + b.w && gy >= b.y && gy < b.y + b.h) ?? null
        let near = Infinity
        if (!hit) for (const b of s.bags) {
          if (b.st !== 'grid') continue
          const x = ray.intersectObjects([b.view!.root], true)[0]
          if (x && x.distance < near) (near = x.distance), (hit = b)
        }
        if (hit) drive(hit)
      }

      const view = (b: Live) => {
        const v = b.view!
        const [dx, dy] = STEP[b.dir]
        const push = b.bad ? Math.sin(b.bump * Math.PI) * 0.12 : 0
        const hop = b.st === 'leave' && b.t < 0.55 ? Math.sin((b.t / 0.55) * Math.PI) * 0.5 : 0
        const rattle = b.st === 'drive' || (b.st === 'leave' && b.t > 0.55) ? Math.abs(Math.sin(s.time * 40)) * 0.03 : 0
        v.root.position.set(b.x3 + dx * push, 0.08 + hop + rattle, b.z3 + dy * push)
        // у кассы все пакеты примерно одного размера
        const k = ease(b.grow)
        const sq = b.bad ? 0 : Math.sin(b.bump * Math.PI) * 0.12
        const w = b.cap > 4 ? 1.42 : 1.22
        const mix = (a: number, z: number) => a + (z - a) * k
        v.root.scale.set(mix(S.cell, w / v.w) * (1 + sq * 0.6), mix(S.cell, 1.02) * (1 - sq), mix(S.cell, 1.05 / v.d) * (1 + sq * 0.6))
        v.root.rotation.z = b.st === 'drive' && b.path.length ? Math.sin(s.time * 22) * 0.03 : 0
        v.lid.rotation.x = -ease(b.open) * 4.2
        v.body.emissive.setRGB(b.bad * 0.7, 0, 0)
        const a = v.arrow.material as unknown as { color: { set: (c: string) => void }; opacity: number; transparent: boolean }
        a.color.set(b.free || b.st !== 'grid' ? '#ffffff' : '#c3b3cf')
        v.arrow.position.y = 0.13 + (b.free && b.st === 'grid' ? 0.05 + Math.sin(s.time * 5 + b.id) * 0.04 : 0)
        for (const p of v.pips) p.visible = b.st === 'slot' || b.st === 'leave'
        S.stir(v, s.time, SPIN, b.open) // и в пакете продолжают крутиться
        v.ok.scale.setScalar(b.st === 'leave' ? Math.min(1, b.t * 5) * (1 + 0.25 * Math.max(0, 1 - b.t * 3)) : 0)
      }

      const step = (dt: number) => {
        s.time += dt
        s.kick = Math.max(0, s.kick - dt * 3)
        if (s.tip.t > 0 && (s.tip.t -= dt) <= 0) setTip('')
        if (!s.over) {
          s.left -= dt
          const sec = Math.ceil(s.left)
          if (sec !== s.tick) {
            s.tick = sec
            setHud({ left: Math.max(0, sec), bags: s.done })
            if (sec <= 10 && sec > 0) sfx.blip(sec % 2 ? 740 : 620, 0.05, 'square', 0.03)
          }
          if (s.left <= 0) over(false, t('Время вышло'))
        }

        // лента едет по кругу. Проезжает мимо пакета своего вида — прыгает в него; освободилось место — сзади падает следующий
        const len = S.beltLen()
        if (!s.over) s.next -= dt
        s.roll += (dt * len) / LAP
        let busy = false // кому-то на ленте есть куда прыгнуть
        S.startFrame()
        for (let j = 0; j < BELT; j++) {
          const [x, z, side] = S.beltAt((j * len) / BELT - s.roll, j % 2 ? 0.19 : -0.19)
          let q = s.belt[j]
          if (!q && side === 'back' && s.next <= 0 && s.queue.length && !s.over) {
            q = s.belt[j] = { ...s.queue.shift()!, turn: j * 0.8, fall: 0 }
            s.next = DROP
          }
          if (!q) continue
          q.fall = Math.min(1, q.fall + dt * 2.6)
          q.turn += dt * SPIN
          const fits = s.bags.filter((b) => b.st === 'slot' && b.kind === q.kind && b.got + b.way < b.cap)
          if (fits.length) busy = true
          const b = side === 'front' && q.fall === 1 && !s.over && fits.find((f) => Math.abs(gate(f.x3, S.beltHalf()) - x) < 0.25 + (dt * len) / LAP)
          if (b) {
            s.belt[j] = null
            b.way++
            s.runs.push({ kind: q.kind, bag: b, from: [x, z], t: 0, dur: 0.72, turn: q.turn })
            if (b.way % FLOCK === 1) sfx.blip(392, 0.06, 'triangle', 0.04)
            continue
          }
          // всё время крутятся вокруг себя и приплясывают; новые падают сверху и пружинят
          const beat = Math.sin(s.time * 5 + j * 0.9)
          const f = Math.max(0, q.fall)
          const land = f > 0.7 ? Math.sin(((f - 0.7) / 0.3) * Math.PI) * 0.22 : 0
          const up = f < 0.7 ? (1 - (f / 0.7) ** 2) * 2.4 : 0
          if (q.fall >= 0) S.drawFood(q.kind, x, BELT_Y + 0.04 + up + Math.abs(Math.sin(s.time * 7 + j * 1.7)) * 0.05, z, FOOD_SIZE, beat * 0.035 + land, q.turn, beat * 0.05, q.hidden && side !== 'front', lv.tint)
        }
        // тупик: все места заняты, лента полная, и никому на ней не нужен ни один из этих пакетов
        if (!s.over && !busy && !s.runs.length && s.belt.every(Boolean) && s.bags.filter((q) => q.st === 'slot').length === lv.slots) {
          s.stuck += dt
          if (s.stuck > 0.9) {
            over(false, t('Места кончились'))
            sfx.blip(150, 0.4, 'sawtooth', 0.05)
          }
        } else s.stuck = 0

        for (const b of s.bags) {
          b.bump = Math.max(0, b.bump - dt * 3.2)
          b.bad = Math.max(0, b.bad - dt * 2)
          if (b.st === 'drive') {
            let go = 12.5 * dt
            while (go > 0 && b.path.length) {
              const [x, z] = b.path[0]
              const d = Math.hypot(x - b.x3, z - b.z3)
              const m = Math.min(d, go)
              if (d > 0) (b.x3 += ((x - b.x3) / d) * m), (b.z3 += ((z - b.z3) / d) * m)
              go -= m
              if (m >= d) b.path.shift()
              else break
            }
            if (b.path.length <= 2) b.grow = Math.min(1, b.grow + dt * 5)
            if (Math.random() < 0.4) S.burst(b.x3, 0.12, b.z3 + 0.2, ['#ffffff', '#ffe9d6'], 1, 0.7)
            if (!b.path.length) {
              b.st = 'slot'
              b.bump = 1
              sfx.blip(659, 0.1, 'triangle', 0.07)
            }
          } else if (b.st === 'slot') {
            b.grow = Math.min(1, b.grow + dt * 5)
            b.open = Math.min(1, b.open + dt * 5)
            if (b.got >= b.cap && !(s.hero.st === 'jump' && s.hero.bag === b)) {
              b.st = 'leave'
              b.t = 0
              s.done++
              s.left += 1
              s.kick = 1
              sfx.sticker()
              S.burst(b.x3, 1.3, b.z3, [color(b.kind), '#ffffff', '#ffd86a'], 26, 3.4, true)
            }
          } else if (b.st === 'leave') {
            b.t += dt
            b.open = Math.max(0, b.open - dt * 6)
            const k = Math.max(0, b.t - 0.55)
            if (k > 0 && b.slot >= 0) {
              b.slot = -1 // место свободно, как только тронулся
              sfx.blip(330, 0.2, 'sawtooth', 0.03)
              sfx.blip(494, 0.25, 'triangle', 0.06)
            }
            if (k > 0) {
              // сначала чуть вперёд к проезду, потом вправо с разгоном
              b.z3 += (GRID_Z - 0.35 - b.z3) * Math.min(1, dt * 9)
              b.x3 += (1 + k * 26) * dt
              if (Math.random() < 0.7) S.burst(b.x3 - 0.6, 0.15, b.z3, [color(b.kind), '#ffffff'], 1, 1)
            }
          }
          view(b)
        }
        s.bags = s.bags.filter((b) => {
          if (b.x3 < 15) return true
          S.drop(b.view!)
          return false
        })

        // забегают вереницей: спрыгнул с ленты на пол, оттолкнулся — и через край в пакет
        for (const r of s.runs) {
          r.t += dt / r.dur
          const k = Math.min(1, r.t)
          const mid: P = [r.bag.x3 + 0.86, SLOT_Z - 0.35]
          const down = k < 0.42
          const q = down ? k / 0.42 : (k - 0.42) / 0.58
          const [ax, az] = down ? r.from : mid
          const [bx, bz] = down ? mid : [r.bag.x3, r.bag.z3]
          const y = down ? BELT_Y + (0.1 - BELT_Y) * q + Math.sin(q * Math.PI) * 0.4 : 0.1 + 0.8 * q + Math.sin(q * Math.PI) * 0.8
          const land = Math.max(0, 1 - Math.abs(k - 0.42) * 9) * 0.32 // присел, коснувшись пола
          S.drawFood(r.kind, ax + (bx - ax) * q, y, az + (bz - az) * q, FOOD_SIZE * (1 - (down ? 0 : q) * 0.15), land - Math.sin(q * Math.PI) * 0.16, (r.turn += dt * SPIN * 3), Math.sin(k * 12) * 0.2, false, false)
          if (r.t >= 1) {
            const b = r.bag
            S.fillBag(b.view!, r.kind, b.got, b.cap)
            b.way--
            b.got++
            b.bump = 0.45
            sfx.blip(520 + (b.got * 70) / FLOCK, 0.05, 'triangle', 0.05)
            S.burst(b.x3, 1.2, b.z3, [color(r.kind), '#ffffff'], 2, 1.7)
          }
        }
        s.runs = s.runs.filter((r) => r.t < 1)

        // супер-еда бежит по проезду между кассой и столом
        const H = s.hero
        if (H.st === 'wait' && s.time > H.at && !s.over) {
          H.st = 'walk'
          H.x = 5.4
          S.hero.visible = true
          say(t('Супер-еда! Нажми, чтобы поймать'), 3.2)
          ;[659, 784, 988, 1319].forEach((f, i) => setTimeout(() => !dead && sfx.blip(f, 0.16, 'triangle', 0.08), i * 80))
        }
        if (H.st === 'walk') {
          H.x -= dt * 1.35
          S.walkHero(s.time)
          S.hero.position.set(H.x, 0.1 + Math.abs(Math.sin(s.time * 13)) * 0.1, HERO_Z)
          S.hero.rotation.y = -0.35
          if (Math.random() < 0.35) S.burst(H.x + (Math.random() - 0.5), 0.6 + Math.random(), HERO_Z, ['#ffe04a', '#ffffff'], 1, 0.6)
          if (H.x < -5.4 || s.over) (H.st = 'gone'), (S.hero.visible = false)
        } else if (H.st === 'jump') {
          H.t += dt / 0.65
          const k = Math.min(1, H.t)
          const b = H.bag!
          S.walkHero(s.time * 2)
          S.hero.position.set(H.from[0] + (b.x3 - H.from[0]) * k, 0.1 + k * 0.8 + Math.sin(k * Math.PI) * 2, H.from[1] + (b.z3 - H.from[1]) * k)
          S.hero.rotation.y = k * 6.283 - 0.35
          S.hero.scale.setScalar(1.35 * (1 - Math.max(0, k - 0.75) * 2.4))
          if (k >= 1) {
            H.st = 'gone'
            H.got = 1
            S.hero.visible = false
            b.bump = 1
            s.left += SUPER_TIME
            s.kick = 1
            say(t('+{0} секунд и +{1} монеты!', SUPER_TIME, SUPER_COINS), 2.4)
            S.burst(b.x3, 1.4, b.z3, ['#ffe04a', '#ffffff', '#ff9ad0'], 46, 4.4, true)
            ;[784, 988, 1175, 1568, 1976].forEach((f, i) => setTimeout(() => !dead && sfx.blip(f, 0.2, 'triangle', 0.09), i * 70))
          }
        }

        if (!s.over && !s.queue.length && !s.belt.some(Boolean) && !s.runs.length && !s.bags.length) {
          over(true)
          setHud({ left: Math.max(0, Math.ceil(s.left)), bags: s.done })
          sfx.sticker()
          for (let i = 0; i < 5; i++) S.burst(-4 + i * 2, 0.6, 1 + (i % 2), CONFETTI, 34, 6, true)
        }
        S.frame(dt, s.time, s.kick, len / LAP)
        if (s.over && (s.over.t -= dt) <= 0) {
          const bonus = s.hero.got * SUPER_COINS
          if (s.over.win) endRef.current(lv.n, 4 + Math.min(8, lv.n * 0.5) + bonus, { title: t('Уровень {0} пройден!', lv.n), next: t('Дальше') })
          else endRef.current(lv.n - 1, bonus, { title: s.over.why, next: t('Ещё попытка') })
          return false
        }
        return true
      }
      for (const b of s.bags) view(b)
      if (import.meta.env.DEV) (window as unknown as { __bags: unknown }).__bags = [s, lv, S]
      setReady('ok')
      let last = performance.now()
      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000)
        last = now
        if (step(dt)) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })().catch((e) => {
      console.error(e)
      if (!dead) setReady('bad')
    })
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      shop?.dispose()
      canvas.remove()
    }
  }, [lv])

  const low = hud.left <= 10
  return (
    <>
      <div className="flex items-center gap-3 px-4 pt-2 text-[15px]">
        <span className="whitespace-nowrap">{t('Уровень {0}', lv.n)}</span>
        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, (hud.left / lv.time) * 100)}%`, background: low ? '#ff5a6a' : '#b9a0ff' }} />
        </span>
        <span className={low ? 'text-[#ff7a8a]' : ''}>{Math.floor(hud.left / 60)}:{String(hud.left % 60).padStart(2, '0')}</span>
        <span className="text-[#ffd86a]">{hud.bags}/{lv.bags.length}</span>
      </div>
      <div className="relative mt-1 min-h-0 w-full flex-1">
        <div ref={host} className="absolute inset-0" onPointerDown={(e) => (e.preventDefault(), tapRef.current(e))} />
        {tip && !big && <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center"><span className="rounded-full bg-[#26123ee0] px-4 py-1.5 text-[15px] text-[#ffe9b0]">{tip}</span></div>}
        {big && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><span className="rounded-3xl bg-[#26123ee6] px-7 py-3 text-[26px] font-bold" style={{ color: big.win ? '#ffe9b0' : '#ff9aa8' }}>{big.s}</span></div>}
        {ready !== 'ok' && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14px] text-[#e8dcff]">{ready ? t('Не получилось открыть магазин') : t('Раскладываю перекусы…')}</div>}
      </div>
    </>
  )
}
