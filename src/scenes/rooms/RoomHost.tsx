import { useLayoutEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import Room3D from './Room3D'
import { bad } from './bad'
import { create } from './create'
import { money, tasks } from './computer'
import { desk } from './desk'
import { habitsBad, habitsGood } from './habits'
import { kitchen, kitchenMicro, kitchenPills, kitchenWater } from './kitchen'
import { micro } from './micro'
import { mood } from './mood'
import { play } from './play'
import { pills } from './pills'
import { sleep } from './sleep'
import { store } from './store'
import { trophy } from './trophy'
import { water } from './water'
import type { RoomDef } from './kit'
import { roomBus } from './roomBus'

/** Комнаты, пересобранные в 3D, по имени из catalog (SceneDef.room). */
export const ROOMS: Record<string, RoomDef> = { create, habitsGood, habitsBad, kitchen, kitchenWater, kitchenMicro, kitchenPills, desk, micro, water, store, trophy, sleep, tasks, money, bad, pills, mood, play }
for (const [name, def] of Object.entries(ROOMS)) if (def.group) roomBus.groups[name] = def.group

// живые сцены групп видов (зоны кухни): сцена переходит из экрана в экран, а не строится заново — камера летит по комнате
const layers = new Map<string, { el: HTMLDivElement; root: Root; drop?: number }>()

export default function RoomHost({ name }: { name: string }) {
  const room = ROOMS[name]
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const group = room.group
    if (!group) return
    let l = layers.get(group)
    const again = !!l
    if (!l) {
      const el = document.createElement('div')
      el.className = 'absolute inset-0'
      l = { el, root: createRoot(el) }
      layers.set(group, l)
    }
    clearTimeout(l.drop)
    ref.current!.appendChild(l.el)
    // соседний вид той же комнаты: без проявления экрана из темноты — сцена уже на месте
    if (again) (ref.current!.closest('.scene-in') as HTMLElement | null)?.style.setProperty('animation', 'none')
    l.root.render(<Room3D room={room} showKey={group} />)
    const layer = l
    return () => {
      layer.el.remove()
      // ушли совсем (не в соседний вид) — сцену выключаем
      layer.drop = window.setTimeout(() => {
        layer.root.unmount()
        layers.delete(group)
      }, 0)
    }
  }, [room])
  if (!room.group) return <Room3D room={room} showKey={name} />
  return <div ref={ref} className="absolute inset-0" />
}
