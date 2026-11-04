import * as THREE from 'three'
import { canvasTex } from './kit'

// Коллекция дисков для башни на столе: рок и панк 90-х — 2000-х и игры той же поры. Обложки — из статей
// Википедии (textures/desk/cds/*.jpg, 256×256, у игр — середина коробки); корешок рисуется в цвет обложки.

export interface Album {
  artist: string
  title: string
  cover: THREE.Texture
  spine: THREE.Texture
}

// файл, группа или игра, альбом или платформа, фон корешка, цвет надписи
const LIST: [string, string, string, string, string][] = [
  ['nevermind', 'Nirvana', 'Nevermind', '#1a5aa8', '#ffffff'],
  ['dookie', 'Green Day', 'Dookie', '#e8c048', '#2a1a10'],
  ['enema', 'Blink-182', 'Enema of the State', '#e8e0d8', '#c8202a'],
  ['smash', 'The Offspring', 'Smash', '#101010', '#f0d040'],
  ['aknf', 'Sum 41', 'All Killer No Filler', '#d82a2a', '#ffffff'],
  ['wolves', 'Rancid', '...And Out Come the Wolves', '#101010', '#e8e8e8'],
  ['colour', 'Foo Fighters', 'The Colour and the Shape', '#f0e8d8', '#c82a20'],
  ['ten', 'Pearl Jam', 'Ten', '#3a1a3a', '#f0c8e0'],
  ['californication', 'Red Hot Chili Peppers', 'Californication', '#4a8ac8', '#ffffff'],
  ['hybrid', 'Linkin Park', 'Hybrid Theory', '#e8e0c8', '#3a3a3a'],
  ['isthisit', 'The Strokes', 'Is This It', '#d8c8a8', '#1a1a1a'],
  ['weezer', 'Weezer', 'Blue Album', '#3a8ad8', '#ffffff'],
  ['thps2', "Tony Hawk's Pro Skater 2", 'PlayStation', '#d82a1a', '#ffffff'],
  ['thug', "Tony Hawk's Underground", 'PlayStation 2', '#101010', '#e8c040'],
  ['vicecity', 'GTA: Vice City', 'PlayStation 2', '#f05aa0', '#ffffff'],
  ['ssx', 'SSX Tricky', 'PlayStation 2', '#2a8ad8', '#f8f040'],
  ['jsr', 'Jet Set Radio', 'Dreamcast', '#f08a1a', '#1a1a1a'],
]

function drawSpine(g: CanvasRenderingContext2D, [, artist, title, bg, fg]: (typeof LIST)[number]) {
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 24)
  g.fillStyle = fg
  g.fillRect(0, 0, 512, 2)
  g.fillRect(0, 22, 512, 2)
  g.font = 'bold 15px Arial, sans-serif'
  g.fillText(artist.toUpperCase(), 14, 17)
  g.font = '13px Arial, sans-serif'
  g.globalAlpha = 0.8
  g.fillText(title, 300, 17)
  g.globalAlpha = 1
}

export function albums(loader: THREE.TextureLoader): Album[] {
  return LIST.map((a) => {
    const cover = loader.load(`${import.meta.env.BASE_URL}textures/desk/cds/${a[0]}.jpg`)
    cover.colorSpace = THREE.SRGBColorSpace
    return { artist: a[1], title: a[2], cover, spine: canvasTex(512, 24, (g) => drawSpine(g, a)) }
  })
}
