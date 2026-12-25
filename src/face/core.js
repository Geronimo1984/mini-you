// @ts-nocheck
// Общее для «героя по фото»: разметка лица (MediaPipe Face Landmarker, Apache 2.0 — файлы лежат в игре, фото никуда не
// уходит) и свой рисовальщик для снимков модели. Всё тяжёлое живёт только пока открыто создание (release).
import * as THREE from 'three'
import { FaceLandmarker } from './vendor/vision_bundle.mjs'

const DIR = new URL(`${import.meta.env.BASE_URL}models/face/`, document.baseURI).href

let lm = null
/** Разметчик лица: 468 точек и поворот головы; первый вызов грузит ~18 МБ, дальше они в кэше. */
export function marker() {
  lm ??= FaceLandmarker.createFromOptions(
    { wasmLoaderPath: `${DIR}wasm/vision_wasm_internal.js`, wasmBinaryPath: `${DIR}wasm/vision_wasm_internal.wasm` },
    {
      baseOptions: { modelAssetPath: `${DIR}face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 4, // на фото может быть не один человек: берём самого крупного и предупреждаем
      outputFaceBlendshapes: true, // закрытые глаза, открытый рот
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.3,
    },
  ).catch((e) => {
    lm = null // не загрузилось (нет сети) — следующая попытка начнёт заново
    throw e
  })
  return lm
}

let R = null
export const renderer = () => {
  if (!R) {
    R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false })
    R.setPixelRatio(1)
  }
  return R
}

/** Снимок сцены в обычный холст. */
export function shot(scene, cam, w, h) {
  const r = renderer()
  r.setSize(w, h, false)
  r.render(scene, cam)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d').drawImage(r.domElement, 0, 0)
  return c
}

/** Отпустить видеокарту: свой рисовальщик нужен только на время лепки. */
export function releaseRenderer() {
  R?.dispose()
  R?.forceContextLoss()
  R = null
}

/** Убрать разметчик (~300 МБ): нужен только при поиске лица и лепке головы; понадобится снова — поднимется за секунду. */
export function releaseMarker() {
  const was = lm
  lm = null
  void was?.then((x) => x.close()).catch(() => undefined)
}

/** Экран создания закрыт — убрать всё. */
export function release() {
  releaseRenderer()
  releaseMarker()
}

/** Размытие без ctx.filter (в Safari его нет): три прохода средним по квадрату. */
export function blurred(cv, radius) {
  const w = cv.width
  const h = cv.height
  const src = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h)
  const r = Math.max(1, Math.round(radius))
  const n = 2 * r + 1
  let a = src.data
  let b = new Uint8ClampedArray(a.length)
  const pass = (len, lines, step, jump) => {
    for (let l = 0; l < lines; l++)
      for (let c = 0; c < 4; c++) {
        const at = (i) => (l * jump + Math.min(len - 1, Math.max(0, i)) * step) * 4 + c
        let s = 0
        for (let i = -r; i <= r; i++) s += a[at(i)]
        for (let i = 0; i < len; i++) {
          b[at(i)] = s / n
          s += a[at(i + r + 1)] - a[at(i - r)]
        }
      }
    ;[a, b] = [b, a]
  }
  for (let k = 0; k < 3; k++) {
    pass(w, h, 1, w)
    pass(h, w, w, 1)
  }
  return new ImageData(new Uint8ClampedArray(a), w, h)
}
