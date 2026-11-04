import type { Track } from '../lib/types'
import { t } from '../lib/i18n'
// Сцены приложения — ролики и кадры @vicestrella.psd (использованы с разрешения автора).
// Вшитый испанский текст стёрт из кадров заранее; координаты надписей — в процентах кадра.

export type SceneId =
  | 'home'
  | 'sleep'
  | 'eat'
  | 'micro'
  | 'store'
  | 'water'
  | 'pills'
  | 'tasks'
  | 'habits'
  | 'bad'
  | 'money'
  | 'trophy'
  | 'play'
  | 'mood'
  | 'talk'
  | 'create'
  | 'missing'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Заплатка: размытие + тон окружающего фона (только там, где текст не стёрт из кадра). */
export interface Cover extends Rect {
  tone: string
}

export interface SceneDef {
  w: number // размер кадра — для пропорций
  h: number
  seq?: boolean // покадровая сцена: public/scenes/<id>/000.webp…
  scrub?: boolean // предмет можно крутить пальцем
  image?: string // неподвижная сцена
  covers?: Cover[]
  clock?: Rect // где на кадре было «3:00 a.m.» — туда пишем настоящее время
  contain?: boolean // показать кадр целиком, а вокруг — размытая копия
  room?: string // комната пересобрана в 3D (scenes/rooms) — вместо кадра
}

const SEQ = { w: 540, h: 960, seq: true }

export const SCENES: Record<SceneId, SceneDef> = {
  home: { w: 736, h: 1308, image: 'home-hi.jpg', contain: true }, // кадр целиком по ширине; выше и ниже 3D-комната продолжается сама (RoomScene)
  sleep: { ...SEQ, room: 'sleep' },
  eat: { w: 561, h: 900, image: 'fridge-empty.jpg', room: 'kitchen' }, // кухня в 3D, пачка — поверх (Pack3D)
  micro: { ...SEQ, clock: { x: 9, y: 80.6, w: 34, h: 5 }, room: 'kitchenMicro' }, // одна кухня — камера на микроволновке
  store: { ...SEQ, scrub: true, room: 'store' },
  water: { ...SEQ, scrub: true, room: 'kitchenWater' },
  pills: { ...SEQ, scrub: true, room: 'kitchenPills' },
  tasks: { ...SEQ, room: 'tasks' }, // без часов на стене: в 3D-комнате они висели поверх постеров
  habits: { w: 599, h: 900, image: 'habits.jpg', room: 'habitsGood' }, // одна комната привычек; habits.jpg — снимок самой 3D-комнаты (заставка, пока грузятся модели)
  bad: { ...SEQ, room: 'habitsBad' }, // правая сторона; без часов — висели поверх постеров
  money: { ...SEQ, room: 'money' },
  trophy: { ...SEQ, scrub: true, room: 'trophy' },
  play: { w: 540, h: 960, room: 'play' }, // игровая: заполняется вещами из магазина (rooms/play.ts)
  mood: { ...SEQ, room: 'mood' },
  talk: { w: 736, h: 981, image: 'talk.jpg' },
  create: {
    w: 736,
    h: 1308, // кадр референса угла (create_ref/corner.jpg) — по нему подобрана камера
    image: 'create.jpg',
    contain: true,
    room: 'create', // объёмная комната скейтера вместо кадра
  },
  missing: { w: 736, h: 736, image: 'missing.jpg', contain: true },
}

/** Предметы на главной: контур на кадре, как он живёт и что с ним можно сделать. */
export interface Hotspot {
  id: string
  title: string
  poly: [number, number][] // зона нажатия в процентах кадра
  box: [number, number, number, number] // где лежит вырезка scenes/home/<id>.png: x, y, w, h в процентах
  anim?: 'sway' | 'breathe' | 'flicker' | 'glow'
  actions: [string, SceneId | 'sleep-now'][]
}

export const HOME_SPOTS: Hotspot[] = [
  { id: 'chips', title: t('Чипсы'), box: [45.92, 76.61, 54.08, 23.39], anim: 'breathe', poly: [[44, 77.5], [88, 76], [100, 78.5], [100, 100], [55, 100], [47, 88]], actions: [[t('Холодильник'), 'eat'], [t('Разогреть своё'), 'micro'], [t('Выпить воды'), 'water'], [t('Аптечка'), 'pills'], [t('В магазин'), 'store']] }, // над ними — список перекусов (HomeScene); к комоду камера больше не подлетает — вода и аптечка здесь
  { id: 'tv', title: t('Телевизор'), box: [38.72, 38.07, 37.23, 18.2], anim: 'flicker', poly: [[39.5, 39.5], [74, 39.5], [74.5, 55.5], [39.5, 56.5]], actions: [[t('Дела на сегодня'), 'tasks'], [t('Компьютер: деньги'), 'money']] },
  { id: 'bed', title: t('Кровать'), box: [0.0, 64.37, 54.76, 35.63], poly: [[0, 64], [22, 70.5], [44, 76], [52, 100], [0, 100]], actions: [[t('Лечь спать'), 'sleep-now']] },
  { id: 'believe', title: t('Постер'), box: [8.97, 26.61, 25.27, 24.39], anim: 'sway', poly: [[11.5, 28], [33.5, 30.5], [31.5, 50.5], [10.5, 49.5]], actions: [[t('Полезные привычки'), 'habits'], [t('Вредные привычки'), 'bad']] },
  { id: 'nirvana', title: t('Постер'), box: [78.53, 24.62, 21.47, 22.32], anim: 'sway', poly: [[79.5, 26.5], [100, 25.5], [100, 49], [80.5, 48.5]], actions: [[t('Трофеи'), 'trophy']] },
  { id: 'rhcp', title: t('Постер'), box: [52.45, 20.34, 20.11, 19.34], anim: 'sway', poly: [[53, 21.5], [71.5, 22.5], [70.5, 38.5], [53, 38]], actions: [[t('Как я себя чувствую?'), 'mood']] },
  { id: 'lamp', title: t('Лампа'), box: [83.97, 46.64, 15.62, 10.7], anim: 'glow', poly: [[84, 46.5], [99, 46.5], [97.5, 52], [95, 56], [86, 56], [85.5, 52]], actions: [[t('Как я себя чувствую?'), 'mood']] },
]

/** Габариты контура — для огонька и центра движения. */
export function bbox(poly: [number, number][]) {
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Какая тема у места: выключенная в настройках («Что отслеживать») — место прячется из меню (кухня — общая, остаётся). */
export const SCENE_TRACK: Partial<Record<SceneId | 'sleep-now', Track>> = { micro: 'food', store: 'food', water: 'water', pills: 'pills', 'sleep-now': 'sleep', tasks: 'tasks', money: 'money', habits: 'habits', bad: 'habits', mood: 'mood' }
export const sceneOn = (to: SceneId | 'sleep-now', track: Partial<Record<Track, boolean>> | undefined) => {
  const k = SCENE_TRACK[to]
  return !k || track?.[k] !== false
}
