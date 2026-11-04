import type { Macro } from './types'

/** Перекус у кровати: ретро-упаковки 90-х, модели — public/models/food/<id>.glb. Пищевая ценность — на одну упаковку/порцию. */
export interface Snack extends Macro {
  id: string
  name: string
  portion: string // что именно съедается: пакетик, банка, две штуки…
}

export const SNACKS: Snack[] = [
  { id: 'doritos', name: 'Doritos Cooler Ranch', portion: '28 g', kcal: 150, p: 2, f: 8, c: 18 },
  { id: 'cheetos', name: 'Cheetos Crunchy', portion: '28 g', kcal: 160, p: 2, f: 10, c: 15 },
  { id: 'lays', name: "Lay's Classic", portion: '28 g', kcal: 160, p: 2, f: 10, c: 15 },
  { id: 'fritos', name: 'Fritos Original', portion: '28 g', kcal: 160, p: 2, f: 10, c: 15 },
  { id: 'funyuns', name: 'Funyuns', portion: '28 g', kcal: 140, p: 2, f: 7, c: 18 },
  { id: 'ruffles', name: 'Ruffles', portion: '28 g', kcal: 160, p: 2, f: 10, c: 14 },
  { id: 'sunchips', name: 'SunChips Harvest Cheddar', portion: '28 g', kcal: 140, p: 2, f: 6, c: 19 },
  { id: 'pringles', name: 'Pringles Original', portion: '28 g', kcal: 150, p: 1, f: 9, c: 15 },
  { id: 'cheezit', name: 'Cheez-It', portion: '30 g', kcal: 150, p: 4, f: 8, c: 17 },
  { id: 'poptarts', name: 'Pop-Tarts Strawberry', portion: '2 × 48 g', kcal: 370, p: 4, f: 9, c: 69 },
  { id: 'twinkies', name: 'Twinkies', portion: '2 × 38 g', kcal: 270, p: 2, f: 8, c: 46 },
  { id: 'oreo', name: 'Oreo', portion: '3 × 11 g', kcal: 160, p: 1, f: 7, c: 25 },
  { id: 'snickers', name: 'Snickers', portion: '52 g', kcal: 250, p: 4, f: 12, c: 33 },
  { id: 'cupnoodles', name: 'Cup Noodles Chicken', portion: '64 g', kcal: 290, p: 7, f: 12, c: 38 },
  { id: 'surge', name: 'Surge', portion: '355 ml', kcal: 170, p: 0, f: 0, c: 46 },
]
