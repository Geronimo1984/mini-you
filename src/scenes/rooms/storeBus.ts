// Связь 3D-магазина (rooms/store.ts) с экраном магазина (GameScenes): у полки сцена сообщает, какой товар выбран,
// экран рисует меню как в холодильнике (подпись, стрелки, «В список», «Назад») и шлёт нажатия обратно.

export interface Browse {
  name: string
  row: number // полка снизу вверх
  rows: number
  i: number
  n: number // товаров на полке
  held: boolean // товар снят с полки и крутится
}

export const browseNow: { b: Browse | null } = { b: null }

export function setBrowse(b: Browse | null) {
  browseNow.b = b
  window.dispatchEvent(new Event('store-browse'))
}

// камера у витрины смотрит на улицу: экран магазина прячет список и оставляет только «Назад»
export const outsideNow = { on: false }

export function setOutside(on: boolean) {
  outsideNow.on = on
  window.dispatchEvent(new Event('store-browse'))
}

export type Nav = 'left' | 'right' | 'up' | 'down' | 'take' | 'back'
export const storeNav = (n: Nav) => window.dispatchEvent(new CustomEvent('store-nav', { detail: n }))
