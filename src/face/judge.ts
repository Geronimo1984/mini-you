// Оценка фото для героя: измерения (engine.js, measure) → «отлично», «можно, но будет хуже», «не подойдёт».
// Пороги сняты с двенадцати настоящих фото и их испорченных копий (размыты, затемнены, с жёсткой тенью).

export interface PhotoQ {
  yaw: number // поворот головы вбок, градусы
  pitch: number // наклон вверх-вниз, градусы
  light: number // яркость кожи, 0…1
  bridge: number // переносица к коже: темнее — оправа очков
  sides: number // разница половин лица: волосы или тень
  face: number // высота лица на фото, точки
  people: number // сколько людей в кадре
  sharp: number // резкость у глаз
  cast: number // тень от носа рядом со светлой щекой
  edge: number // резкая граница света на щеке
  blink: number // глаз закрыт, 0…1
  jaw: number // рот открыт, 0…1
}
export type PhotoNote = 'blur' | 'small' | 'dark' | 'turn' | 'tilt' | 'shadow' | 'glasses' | 'hair' | 'eyes' | 'mouth' | 'people'
export type Grade = 'good' | 'fair' | 'bad'

export function judge(q: PhotoQ): { grade: Grade; notes: PhotoNote[] } {
  // [что не так, заметно хуже, совсем нельзя] — по порядку важности: игроку показываются первые
  const hair = q.sides > 2
  const glasses = q.bridge < 0.5
  const rules: [PhotoNote, boolean, boolean][] = [
    ['small', q.face < 160, q.face < 90],
    ['blur', q.sharp < 0.15, q.sharp < 0.06],
    ['dark', q.light < 0.16, q.light < 0.05],
    ['turn', Math.abs(q.yaw) > 20, Math.abs(q.yaw) > 38],
    ['tilt', Math.abs(q.pitch) > 19, Math.abs(q.pitch) > 32],
    ['glasses', glasses, false],
    ['hair', hair, false],
    // граница на щеке бывает и от прядей или оправы — тогда о тени не говорим
    ['shadow', q.cast > 0.7 || (q.edge > 0.4 && !hair && !glasses), false],
    ['eyes', q.blink > 0.55, false],
    ['mouth', q.jaw > 0.35, false],
    ['people', q.people > 1, false],
  ]
  const notes = rules.filter(([, fair, bad]) => fair || bad).map(([n]) => n)
  // чужой человек в кадре сам герою не вредит; три других недостатка вместе — уже не выйдет похоже
  const harm = notes.filter((n) => n !== 'people').length
  const bad = rules.some(([, , b]) => b) || harm > 2
  return { grade: bad ? 'bad' : notes.length ? 'fair' : 'good', notes }
}
