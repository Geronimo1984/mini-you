// Какой герой стоит в комнате мини-себя (rooms/create.ts): экран создания и карточка пишут сюда, комната показывает его.
// Герой — id персонажа Rocketbox (rooms/heroes.ts).

export const heroNow = { id: '' }

/** Открыто редактирование мини-себя (окно создания) — камера комнаты подлетает к герою. */
export const editNow = { on: false }

export function setEditing(on: boolean) {
  if (editNow.on === on) return
  editNow.on = on
  window.dispatchEvent(new Event('hero-edit'))
}

export function setHero(id: string) {
  if (heroNow.id === id) return
  heroNow.id = id
  window.dispatchEvent(new Event('hero-change'))
}

/** Надетые аксессуары (id вещей гардероба): комната вешает их модели на голову героя. */
export const gearNow = { ids: [] as string[] }

export function setGear(ids: string[]) {
  if (ids.join('|') === gearNow.ids.join('|')) return
  gearNow.ids = ids
  window.dispatchEvent(new Event('hero-gear'))
}
