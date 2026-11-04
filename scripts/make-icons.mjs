// Иконки приложения: пиксельное лицо мини-ты на фоне в стиле Win95. Без зависимостей.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const FACE = [
  '................',
  '....kkkkkkkk....',
  '...kyyyyyyyyk...',
  '..kyykyykyyyyk..',
  '..kyyyyyyyyyyk..',
  '..kssssssssssk..',
  '..kssssssssssk..',
  '..ksskssssksk...',
  '..ksskssssksk...',
  '..kssssssssssk..',
  '..kspssssssspk..',
  '..ksskkkkkkssk..',
  '...kssssssssk...',
  '....kkkkkkkk....',
  '...kooooooook...',
  '..koooooooooook.',
]
const PAL = { k: [0, 0, 0], y: [224, 192, 96], s: [242, 200, 160], p: [255, 140, 160], o: [232, 192, 32] }

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size)
  const cell = Math.floor(size / 20)
  const off = Math.floor((size - cell * 16) / 2)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      let c = [0, 128, 128]
      // выпуклая серая плашка
      const b = Math.floor(size * 0.06)
      if (x >= b && y >= b && x < size - b && y < size - b) {
        c = [192, 192, 192]
        const e = Math.max(2, Math.floor(size / 64))
        if (x < b + e || y < b + e) c = [255, 255, 255]
        if (x >= size - b - e || y >= size - b - e) c = [64, 64, 64]
      }
      const fx = Math.floor((x - off) / cell)
      const fy = Math.floor((y - off) / cell)
      const ch = FACE[fy]?.[fx]
      if (ch && PAL[ch]) c = PAL[ch]
      raw.set(c, y * (size * 3 + 1) + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
for (const s of [180, 192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s))
console.log('icons ok')
