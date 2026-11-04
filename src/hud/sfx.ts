// Звуки синтезируются на лету через WebAudio — никаких файлов.

let ctx: AudioContext | null = null
let muted = false

try {
  muted = localStorage.getItem('mini-ty:mute') === '1'
} catch {
  // хранилище недоступно — звук включён
}

export function unlockAudio(): void {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(v: boolean): void {
  muted = v
  try {
    localStorage.setItem('mini-ty:mute', v ? '1' : '0')
  } catch {
    // не страшно
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0, slide = 0): void {
  if (!ctx || muted) return
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(ctx.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

/** Лёгкий отклик вибрацией на нажатие (где телефон умеет; со звуком выключенным — тоже нет). */
function buzz(ms: number): void {
  if (muted) return
  try {
    navigator.vibrate?.(ms)
  } catch {
    // не поддерживается — без вибрации
  }
}

export const sfx = {
  move: () => tone(880, 0.06, 'triangle', 0.08),
  select: () => {
    buzz(12)
    tone(660, 0.08, 'triangle', 0.1)
    tone(990, 0.12, 'triangle', 0.1, 0.06)
  },
  back: () => (buzz(8), tone(440, 0.12, 'triangle', 0.08, 0, 0.6)),
  pie: () => (buzz(10), tone(520, 0.1, 'sine', 0.1, 0, 1.6)),
  sticker: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.09, i * 0.09)),
  save: () => {
    tone(392, 0.2, 'sine', 0.06)
    tone(587, 0.3, 'sine', 0.06, 0.12)
  },
  /** Тарабарский «голос» мини-тебя: случайные слоги-писки. */
  babble: (n = 6, high = false) => {
    for (let i = 0; i < n; i++) tone((high ? 380 : 260) + Math.random() * 220, 0.07, 'square', 0.035, i * 0.09, 0.85 + Math.random() * 0.4)
  },
  /** Нота для мини-игр: попадание, прыжок, промах. */
  blip: (freq: number, dur = 0.12, type: OscillatorType = 'triangle', vol = 0.09) => tone(freq, dur, type, vol),
  miss: () => (buzz(30), tone(160, 0.18, 'square', 0.05, 0, 0.7)),
  boot: () => {
    if (!ctx || muted) return
    // мягкий нарастающий аккорд заставки
    for (const [f, d] of [[110, 0], [164.8, 0.2], [220, 0.4], [329.6, 0.9], [440, 1.4]] as const) tone(f, 3.2 - d, 'sine', 0.07, d)
  },
}
