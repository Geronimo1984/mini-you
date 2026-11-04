// Связь кухни (rooms/kitchen.ts) с экраном холодильника (EatScene): какие продукты лежат в холодильнике —
// на полках парят их мини-версии; нажатие на мини-версию выбирает продукт.

export const fridgeNow = { names: [] as string[] }

export function setFridge(names: string[]) {
  fridgeNow.names = names
  window.dispatchEvent(new Event('fridge-items'))
}

export const pickFridge = (i: number) => window.dispatchEvent(new CustomEvent('fridge-pick', { detail: i }))
