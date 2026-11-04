// Связь экрана аптечки (GameScenes) с 3D-барабаном (rooms/pills.ts): какое лекарство сейчас выбрано и сколько их.
// Экран пишет сюда и шлёт событие, барабан поворачивается; свайп по барабану просит экран листать дальше.

export const pillsNow = { i: 0, n: 0, ready: false } // ready — выбранное ещё не принято сегодня: над ним ✕

export function setPills(i: number, n: number, ready = false) {
  pillsNow.i = i
  pillsNow.n = n
  pillsNow.ready = ready
  window.dispatchEvent(new Event('pills-index'))
}

/** Двойной тап по выбранному лекарству на барабане — принять его. */
export const askTake = () => window.dispatchEvent(new Event('pills-take'))

export const askShift = (dir: 1 | -1) => window.dispatchEvent(new CustomEvent('pills-shift', { detail: dir }))
