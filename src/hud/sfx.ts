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

let noise: AudioBuffer | null = null
/** Короткий шумовой удар через фильтр: щелчок защёлки, хлопок дверцы. */
function knock(freq: number, dur: number, vol: number, delay = 0, type: BiquadFilterType = 'lowpass'): void {
  if (!ctx || muted) return
  const t = ctx.currentTime + delay
  const s = ctx.createBufferSource()
  s.buffer = noiseOf(ctx)
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(ctx.destination)
  s.start(t, Math.random())
  s.stop(t + dur + 0.02)
}
function noiseOf(c: AudioContext): AudioBuffer {
  if (noise) return noise
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return noise
}

/** Гудение микроволновки: трансформатор (100 Гц с обертонами) и вентилятор (шум). */
let hum: { gain: GainNode; stop: () => void; level: number } | null = null
let humOff = 0
function stopHum(): void {
  hum?.stop()
  hum = null
}
function startHum(c: AudioContext) {
  const gain = c.createGain()
  gain.gain.value = 0
  gain.connect(c.destination)
  const nodes: AudioScheduledSourceNode[] = []
  for (const [f, v] of [[100, 0.5], [200, 0.35], [300, 0.16], [400, 0.1], [601, 0.04]] as const) {
    const o = c.createOscillator()
    const g = c.createGain()
    o.frequency.value = f
    g.gain.value = v
    o.connect(g).connect(gain)
    nodes.push(o)
  }
  const fan = c.createBufferSource()
  fan.buffer = noiseOf(c)
  fan.loop = true
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 520
  band.Q.value = 0.6
  const fg = c.createGain()
  fg.gain.value = 0.5
  fan.connect(band).connect(fg).connect(gain)
  nodes.push(fan)
  nodes.forEach((n) => n.start())
  const stop = () => {
    gain.gain.setTargetAtTime(0, c.currentTime, 0.05)
    nodes.forEach((n) => n.stop(c.currentTime + 0.4))
    setTimeout(() => gain.disconnect(), 600)
  }
  return { gain, stop, level: 0 }
}

/** Микроволновка: дверца, кнопки, гудение, сигнал готовности. */
export const microSfx = {
  /** Дверца закрылась (через delay с): глухой хлопок и щелчок защёлки. */
  shut: (delay = 0) => {
    knock(320, 0.16, 0.8, delay)
    tone(95, 0.14, 'sine', 0.22, delay, 0.6)
    knock(2600, 0.035, 0.14, delay + 0.03, 'bandpass')
  },
  /** Дверца открывается: щелчок защёлки и лёгкий отзвук корпуса. */
  open: () => {
    knock(2200, 0.04, 0.2, 0, 'bandpass')
    knock(500, 0.12, 0.3, 0.05)
    tone(150, 0.12, 'sine', 0.12, 0.05, 0.7)
  },
  /** Набор времени: три цифры и «Старт». */
  keys: (delay = 0) => {
    for (const d of [0, 0.2, 0.42]) tone(1980, 0.09, 'square', 0.05, delay + d)
    tone(1980, 0.22, 'square', 0.05, delay + 0.75)
  },
  /** Гудит, пока зовут (каждый кадр); перестали — ушли из кухни, спрятали окно — само стихает. */
  hum: (level: number) => {
    if (!ctx || muted) return stopHum()
    hum ??= startHum(ctx)
    if (hum.level !== level) hum.gain.gain.setTargetAtTime((hum.level = level), ctx.currentTime, 0.12)
    clearTimeout(humOff)
    humOff = window.setTimeout(stopHum, 600)
  },
  /** Готово: гудение обрывается, три длинных сигнала. */
  done: () => {
    clearTimeout(humOff)
    stopHum()
    for (const d of [0.1, 0.45, 0.8]) tone(1980, 0.26, 'square', 0.04, d)
  },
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
