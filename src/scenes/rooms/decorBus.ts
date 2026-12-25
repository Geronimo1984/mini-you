// Какие вещи из магазина стоят в комнате мини-себя (lib/game DECOR): App пишет сюда, RoomScene расставляет (rooms/decor.ts).

export type Place = [number, number, number, number, number?] // x, y, z, поворот, размер (по умолчанию 1)

export const decorNow = { ids: [] as string[], name: '', place: {} as Record<string, Place>, glow: false, lvl: 1 }

export function setDecor(ids: string[], name: string, place: Record<string, Place> = {}, glow = false, lvl = 1) {
  const key = (o: typeof decorNow) => `${o.ids.join('|')}#${o.name}#${JSON.stringify(o.place)}#${o.glow}#${o.lvl}`
  const next = { ids, name, place, glow, lvl }
  if (key(next) === key(decorNow)) return
  Object.assign(decorNow, next)
  window.dispatchEvent(new Event('decor-change'))
}

/** Зоны игровой (торговый центр, rooms/play.ts): точки обзора по порядку; зона открывается на своём уровне уюта. */
export const PLAY_ZONES: { id: string; title: string; lvl: number }[] = [
  { id: 'atrium', title: 'Атриум', lvl: 1 },
  { id: 'hall', title: 'Зал автоматов', lvl: 1 },
  { id: 'arc', title: 'Дальний зал', lvl: 1 }, // глубина того же коридора
  { id: 'lounge', title: 'Лаунж', lvl: 2 },
  { id: 'food', title: 'Фудкорт', lvl: 3 },
  { id: 'up', title: 'Второй этаж', lvl: 99 }, // скоро
]
/** В какой точке обзора игровой сейчас стоим (каждый заход — с атриума, PlayScene). */
export const playNow = { i: 0 }
export function playGo(i: number) {
  playNow.i = i
  window.dispatchEvent(new Event('play-go'))
}

/** Игрушки в кране (Sketchfab, CC BY): Duck, Penguin, Sharkbee, Dinosaur Plush — SunnyBuns; Teddy bears — hectopod;
 *  Stuffed animal of Shark — horse_water; CARE BEARS — liebherr996litronic; Furby Boom! — fog_; Patti the Platypus —
 *  papadoomsday; Rabbit plush — afzmtm; Kitten Plush — LiliumLetifer; Cheshire Doll — Jared64; Triceratops — fairvals;
 *  Penguin Christmas and Winter — misspiss. Здесь — чтобы и мини-игра крана (hud/MiniGames) брала тот же список без three.js. Ужаты до ~3 тыс. треугольников (gltfpack), у мишек убраны стена и постамент,
 *  у Ферби — коробка и пол. Файл и размер по наибольшей стороне, в единицах крана (корпус 1,65). */
export const TOYS: [string, number][] = [
  ['duck', 0.3], ['furbyboom', 0.28], ['teddies', 0.36], ['penguin', 0.3], ['carebears', 0.36], ['rabbit', 0.34], ['sharkbee', 0.27],
  ['kitten', 0.32], ['dino', 0.32], ['platypus', 0.32], ['shark', 0.36], ['cheshire', 0.32], ['triceratops', 0.3], ['penguin2', 0.3],
]
