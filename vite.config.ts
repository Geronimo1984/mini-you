import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Список 3D-моделей комнат для фоновой подгрузки (src/lib/prefetch.ts): пути к .glb из исходников комнат, в порядке
// «куда чаще ходят» — кухня, холодильник, привычки… Собирается при сборке/запуске, руками вести не нужно.
const ROOM_SOURCES = ['rooms/kitchen.ts', 'rooms/micro.ts', 'rooms/models.ts', 'packModels.ts', 'rooms/habits.ts', 'rooms/sleep.ts', 'rooms/mood.ts', 'rooms/trophy.ts', 'rooms/store.ts', 'rooms/create.ts']
function roomModels(): Plugin {
  const id = 'virtual:room-models'
  return {
    name: 'room-models',
    resolveId: (s) => (s === id ? '\0' + id : undefined),
    load(s) {
      if (s !== '\0' + id) return
      const seen = new Set<string>()
      for (const f of ROOM_SOURCES) {
        let src = ''
        try {
          src = readFileSync(new URL(`./src/scenes/${f}`, import.meta.url), 'utf8')
        } catch {
          continue
        }
        for (const m of src.matchAll(/['"`]([A-Za-z0-9_/.-]+\.glb)['"`]/g)) seen.add(m[1].replace(/^\.?\/?(models\/)?/, ''))
      }
      return `export default ${JSON.stringify([...seen])}`
    },
  }
}

export default defineConfig({
  plugins: [react(), roomModels()],
  base: './',
  // three и его загрузчик — заранее одним пакетом, иначе в dev два экземпляра three и перезагрузка страницы
  optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js'] },
})
