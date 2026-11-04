import { sfx } from './sfx'

export interface PieAction {
  label: string
  run: () => void
}

/**
 * Круговое меню действий вокруг пальца: синие светящиеся «капсулы» PS2
 * вокруг названия предмета.
 */
export function PieMenu({ x, y, title, actions, onClose }: { x: number; y: number; title: string; actions: PieAction[]; onClose: () => void }) {
  const R = 88
  const cx = Math.min(window.innerWidth - 170, Math.max(170, x))
  const cy = Math.min(window.innerHeight - 220, Math.max(140, y))
  const placed: { l: number; r: number; t: number }[] = [{ l: cx - 50, r: cx + 50, t: cy }] // центр с названием
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className="s2-pill pie-title pie-item absolute whitespace-nowrap rounded-full px-3 py-1 text-[13px]" style={{ left: cx, top: cy, transform: 'translate(-50%, -50%)' }}>
        {title}
      </div>
      {actions.map((a, i) => {
        // пункты веером над пальцем: шаг ~50°, не шире 225°
        const step = Math.min(1.25, (Math.PI * 1.6) / Math.max(1, actions.length - 1))
        // два пункта — по диагонали вверх, чтобы длинные подписи не уходили за край
        const ang = actions.length === 2 ? (i ? -Math.PI / 6 : (-Math.PI * 5) / 6) : -Math.PI / 2 + (i - (actions.length - 1) / 2) * step
        let ax = cx + Math.cos(ang) * R
        let ay = cy + Math.sin(ang) * R * 1.1
        const side = Math.cos(ang) > 0.25 ? 'r' : Math.cos(ang) < -0.25 ? 'l' : 'c'
        const tx = side === 'r' ? '0%' : side === 'l' ? '-100%' : '-50%'
        // примерная ширина пункта: не даём подписи уйти за край экрана
        const W = window.innerWidth
        const est = a.label.length * 8.6 + 46
        if (side === 'r') ax = Math.min(ax, W - 8 - est)
        else if (side === 'l') ax = Math.max(ax, 8 + est)
        else ax = Math.min(Math.max(ax, 8 + est / 2), W - 8 - est / 2)
        // на узком экране пузыри могут налезть друг на друга — раздвигаем по вертикали от центра
        const l = side === 'r' ? ax : side === 'l' ? ax - est : ax - est / 2
        const dir = Math.sin(ang) <= 0 ? -1 : 1
        while (placed.some((p) => l < p.r && l + est > p.l && Math.abs(ay - p.t) < 38)) ay += dir * 40
        placed.push({ l, r: l + est, t: ay })
        // шарик — на конце таблетки, обращённом к центру (у верхних по центру — снизу, у нижних — сверху)
        const knob = side === 'r' ? { left: -9 } : side === 'l' ? { right: -9 } : dir < 0 ? { left: '50%', top: '100%', marginLeft: -11, marginTop: -6 } : { left: '50%', top: 0, marginLeft: -11, marginTop: -16 }
        const pad = side === 'r' ? 'pl-5 pr-3.5' : side === 'l' ? 'pl-3.5 pr-5' : 'px-3.5'
        return (
          <button
            key={a.label}
            className={`s2-pill pie-item absolute whitespace-nowrap rounded-full py-1.5 text-[14px] ${pad}`}
            style={{ left: ax, top: ay, transform: `translate(${tx}, -50%)`, animationDelay: `${i * 40}ms` }}
            onClick={(e) => {
              e.stopPropagation()
              sfx.select()
              onClose()
              a.run()
            }}
          >
            <span className="s2-knob" style={knob} />
            {a.label}
          </button>
        )
      })}
    </div>
  )
}
