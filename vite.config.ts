import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Dateien aus public/, die offline verfügbar sein sollen */
const PUBLIC_FILES = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']

/**
 * Erzeugt beim Bauen einen Service Worker (sw.js), der alle Dateien der App
 * zwischenspeichert. So startet die App auf dem iPad auch ohne Internet –
 * die Turnierdaten hält Firebase ohnehin lokal vor.
 */
function serviceWorker(): Plugin {
  return {
    name: 'davedarts-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Schriften nur in den Varianten, die für deutsche Texte geladen werden (der Rest bei Bedarf)
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.woff') && !/(cyrillic|greek|vietnamese)/.test(f))
      const files = [...new Set(['index.html', ...built, ...PUBLIC_FILES])].filter((f) => f !== 'sw.js')
      const version = `${Date.now().toString(36)}-${files.length}`
      const source = `// automatisch erzeugt – siehe vite.config.ts
const CACHE = 'davedarts-${version}'
const FILES = ${JSON.stringify(['./', ...files.map((f) => './' + f)])}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('davedarts-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting()
})

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // Firebase & Co. nicht anfassen – die haben ihren eigenen Offline-Speicher
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    // Seite: neueste Version aus dem Netz, bei schlechtem oder keinem Netz aus dem Speicher
    event.respondWith(
      Promise.race([fetch(req), timeout(4000)])
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put('./', copy))
          }
          return res
        })
        .catch(() => caches.match('./', { ignoreSearch: true }).then((hit) => hit || fetch(req))),
    )
    return
  }

  // Dateien der App (mit Versionsnummer im Namen): zuerst aus dem Speicher
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && url.pathname.startsWith(new URL('./', self.location).pathname)) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(req, copy))
          }
          return res
        }),
    ),
  )
})
`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// base './' damit die App auch unter github.io/<repo>/ läuft
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
})
