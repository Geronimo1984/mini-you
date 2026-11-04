// Какая 3D-модель у продукта: по ключевому слову в названии (общая для пачки в холодильнике и мини-пачек на полках)

/** Модели пачек по ключевому слову в названии; всё остальное — Gansito. Сначала марки, потом общие слова. */
const MODELS: { match: RegExp; file: string }[] = [
  { match: /dalmat|далмат/i, file: 'dalmata.glb' },
  // замены корявых моделей (Sketchfab, CC BY; store2/): Pizza Box Ristorante — byamazaky; Low Poly Donut Box — saltedbatr;
  // ICECREAM — rodrigogelmi; Snickers (FREE) — 8.in.glasses; Hershey's Chocolate Bar — Yanez-Designs; Candy Bars —
  // topazdragon117; Pop corn bucket — grapxly; Twinkie Box — evansmine8
  // продукты из развёрток и рендеров (ps1_models/source/fridge_models.py)
  { match: /goldfish|голдфиш|рыбк/i, file: 'fridge/goldfish.glb' },
  { match: /kool|кул.?эйд/i, file: 'fridge/koolaid.glb' },
  { match: /funyun|фанъюн|лукк?ов.*кольц/i, file: 'fridge/funyuns_hot.glb' },
  { match: /frito|фрито/i, file: 'fridge/fritos_hoops.glb' },
  { match: /sour ?patch|мармелад/i, file: 'fridge/sourpatch.glb' },
  { match: /cheeto|читос/i, file: 'fridge/cheetos_hot.glb' },
  { match: /(dorito|дорито).*(sweet|spicy|chili|остр|фиолет)/i, file: 'fridge/doritos_purple.glb' },
  { match: /dorito|дорито|чипс|chips/i, file: 'fridge/doritos_red.glb' },
  { match: /scooby|скуби/i, file: 'fridge/scooby.glb' },
  { match: /wildlicious|клубничн.*поп/i, file: 'fridge/poptarts_wild.glb' },
  { match: /pop.?tart|поп.?тарт/i, file: 'fridge/poptarts_princess.glb' },
  { match: /shortcake|шорткейк/i, file: 'fridge/shortcake.glb' },
  { match: /cheese ?bits|сырн.*палоч|крекер|cracker/i, file: 'fridge/cheesebits.glb' },
  { match: /kitty|китти/i, file: 'fridge/hellokitty.glb' },
  { match: /nesquik|несквик/i, file: 'fridge/nesquik.glb' },
  { match: /nescau|нескау|какао|cocoa/i, file: 'fridge/nescau.glb' },
  { match: /nestl|нестле|каш|porridge|wheat/i, file: 'fridge/nestle.glb' },
  { match: /frosted|фростед|кукурузн/i, file: 'fridge/frostedflakes.glb' },
  { match: /cheerio|чириос|хлопь|cereal/i, file: 'fridge/cheerios.glb' },
  { match: /oreo|орео|печень|cookie/i, file: 'fridge/oreo.glb' },
  { match: /m&m|m.?ms|эмэмдэмс|драже/i, file: 'fridge/mms.glb' },
  { match: /snicker|сникерс/i, file: 'store2/snickers.glb' },
  { match: /toblerone|тоблерон/i, file: 'fridge/toblerone.glb' },
  { match: /kit.?kat|кит.?кат/i, file: 'fridge/kitkat.glb' },
  { match: /candy ?bars?|шоколадк/i, file: 'store2/candybars.glb' },
  { match: /hershey|херши|шоколад|chocolate/i, file: 'store2/hersheys.glb' },
  { match: /bloxiade|gatorade|изотоник|спортивн/i, file: 'fridge/bloxiade.glb' },
  { match: /capri|капри|сок|juice/i, file: 'fridge/caprisun.glb' },
  { match: /tea|чай|молок|milk/i, file: 'fridge/milktea.glb' },
  { match: /cupcake|кекс|маффин|muffin|пирожн/i, file: 'fridge/cupcake.glb' },
  { match: /popcorn|попкорн/i, file: 'store2/popcorn.glb' },
  { match: /ice.?cream|морожен/i, file: 'store2/icecream.glb' },
  { match: /pizza|пицц/i, file: 'store2/pizza.glb' },
  { match: /donut|doughnut|пончик/i, file: 'store2/donuts.glb' },
  { match: /twinkie|твинки/i, file: 'store2/twinkies.glb' },
  { match: /choco|чоко/i, file: 'chocotorro.glb' },
  { match: /./, file: 'gansito.glb' },
]
export const modelFor = (name: string) => (MODELS.find((m) => m.match.test(name)) ?? MODELS[0]).file
