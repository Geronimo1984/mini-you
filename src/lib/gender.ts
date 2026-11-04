// Род в текстах: «{м|ж}» внутри строки заменяется по полу мини-тебя.
// Пример: gx('Ты вернул{ся|ась}!', 'f') → 'Ты вернулась!'

export type Gender = 'm' | 'f'

export function gx(text: string, gender: Gender | undefined): string {
  return text.replace(/\{([^|}]*)\|([^}]*)\}/g, (_, m: string, f: string) => (gender === 'f' ? f : m))
}
