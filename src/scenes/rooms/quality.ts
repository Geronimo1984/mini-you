// Качество картинки — общее для всех 3D-комнат (главная, Room3D): если кадры не успевают (слабый телефон, Mac без
// свободной памяти), комната сама понижает разрешение и выключает дорогие проходы; уровень помнится до перезапуска.
// 0 — как задумано; 1 — разрешение ×0,75; 2 — без тёмных углов (AO), ×0,6; 3 — ×0,5, тени пересчитываются реже.

export const QUALITY = { level: 0 }
export const SCALE = [1, 0.75, 0.6, 0.5]

/** Следит за длительностью кадров; вернёт true, когда пора понизить качество (средний кадр дольше 45 мс
 *  полторы секунды подряд). Пока сцена не показана или вкладка скрыта — не считает. */
export function qualityWatch() {
  let slow = 0.016
  let since = -1
  return (t: number, dt: number, shown: boolean) => {
    if (!shown || dt <= 0 || document.hidden) {
      since = t
      return false
    }
    if (since < 0) since = t
    slow = slow * 0.95 + Math.min(dt, 0.06) * 0.05 // одна заминка при загрузке — не повод мылить картинку до перезапуска
    if (slow > 0.045 && QUALITY.level < SCALE.length - 1 && t - since > 1.5) {
      QUALITY.level++
      since = t
      slow = 0.03
      return true
    }
    return false
  }
}
