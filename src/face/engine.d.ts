import type { Grade, PhotoNote, PhotoQ } from './judge'
import type { MineModel } from './saved'
export function preparePhoto(file: Blob): Promise<{ crop: HTMLCanvasElement; grade: Grade; notes: PhotoNote[]; q: PhotoQ } | null>
/** onStep: 0 — форма лица, 1 — кожа, 2 — причёска. */
export function buildHero(crop: HTMLCanvasElement, base: string, long: boolean, onStep: (n: 0 | 1 | 2) => void): Promise<{ model: MineModel; thumb: string }>
export function release(): void
