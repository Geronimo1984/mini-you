// Анимации Rocketbox (FBX 2–7 МБ) → лёгкий JSON для игры (rooms/heroes.ts): только повороты костей и ход таза,
// каждый второй кадр (15 к/с), числа до 4 знаков. Скелет у всех персонажей общий (Bip01), клип подходит любому.
// usage: node scripts/rb_anim.mjs <папка с fbx> <public/models/rocketbox/anim> [имя ...]
import fs from 'fs'
import path from 'path'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'

const [src, dst, ...only] = process.argv.slice(2)
fs.mkdirSync(dst, { recursive: true })
const names = only.length ? only : fs.readdirSync(src).filter((f) => f.endsWith('.fbx')).map((f) => f.slice(0, -4))
const r4 = (v) => Math.round(v * 1e4) / 1e4
for (const n of names) {
  const buf = fs.readFileSync(path.join(src, n + '.fbx'))
  const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')
  const clip = obj.animations[0]
  // повороты всех костей; положение — только у таза (иначе разная длина костей у персонажей тянет руки и ноги)
  clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion') || /Pelvis\.position$/.test(t.name))
  for (const t of clip.tracks) {
    const k = t.getValueSize()
    const times = [], values = []
    for (let i = 0; i < t.times.length; i += 2) {
      times.push(r4(t.times[i]))
      for (let j = 0; j < k; j++) values.push(r4(t.values[i * k + j]))
    }
    t.times = new Float32Array(times)
    t.values = new Float32Array(values)
  }
  clip.optimize()
  const json = THREE.AnimationClip.toJSON(clip)
  json.name = n
  const out = path.join(dst, n + '.json')
  fs.writeFileSync(out, JSON.stringify(json, (key, v) => (typeof v === 'number' ? r4(v) : v)))
  console.log(n, clip.duration.toFixed(1) + 's', clip.tracks.length, 'tracks', Math.round(fs.statSync(out).size / 1024) + ' KB')
}
