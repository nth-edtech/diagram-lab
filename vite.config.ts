import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function offline(): Plugin {
  return {
    name: 'diagram-lab-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, output) {
      const files = Object.keys(output).filter((path) => !path.endsWith('.map')).sort()
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: `
const prefix = 'diagram-lab:' + self.registration.scope + ':';
const files = ${JSON.stringify(files)};
const key = prefix + files.join('|');
const root = new URL('index.html', self.registration.scope).href;
const assets = new Set(files.map((file) => new URL(file, self.registration.scope).href));
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(key).then((cache) =>
    cache.addAll([...assets].map((url) => new Request(url, { cache: 'reload' })))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((name) => name.startsWith(prefix) && name !== key).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  if (request.mode === 'navigate' && (path === root || path === self.registration.scope)) {
    event.respondWith(caches.open(key).then((cache) => cache.match(root, { ignoreVary: true })).then((saved) => saved || fetch(request)));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(key).then((cache) => cache.match(url.href, { ignoreVary: true })).then((saved) => saved || fetch(request)));
  }
});`,
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), offline()],
  server: { port: 5180, strictPort: true },
})
