// Показана ли уже 3D-комната — для экрана поверх неё (Stage): пока комната грузится, никаких её подписей, кнопок
// и меню, только значок загрузки. Модуль без three — Stage импортирует его, не подтягивая 3D.

export const roomBus = {
  shown: null as string | null, // ключ показанной комнаты: имя или группа видов (зоны кухни — одна сцена)
  groups: {} as Record<string, string>, // имя комнаты → группа видов (заполняет RoomHost)
  // где на экране выбранный предмет (px окна): меню предмета встаёт рядом с ним; обновляется каждый кадр
  focusRect: null as { l: number; t: number; r: number; b: number } | null,
}

/** Ключ комнаты по имени из catalog: у видов одной группы — общий. */
export const roomKey = (name: string) => roomBus.groups[name] ?? name

export function setShown(key: string | null) {
  roomBus.shown = key
  window.dispatchEvent(new Event('room-shown'))
}
