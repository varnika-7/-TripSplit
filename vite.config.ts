import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'tripsplit-offline-shell',
      apply: 'build',
      configResolved(config) {
        for (const [name, value] of Object.entries(config.env)) {
          if (!name.startsWith('VITE_') || typeof value !== 'string') continue;
          if (/^sb_secret_/i.test(value.trim())) throw new Error(name + ' contains a private Supabase key. Use a publishable key.');
          const jwt = value.trim().split('.');
          if (jwt.length !== 3 || !jwt[0].startsWith('eyJ')) continue;
          const decode = (globalThis as typeof globalThis & { atob: (input: string) => string }).atob;
          let role: string | undefined;
          try { role = JSON.parse(decode(jwt[1].replace(/-/g, '+').replace(/_/g, '/'))).role; }
          catch { continue; }
          if (role === 'service_role') throw new Error(name + ' contains a legacy service-role key. Use a publishable key.');
        }
      },
      enforce: 'post',
      generateBundle(_options, bundle) {
        const files = ['/index.html', '/manifest.webmanifest', '/trip-icon.svg',
          ...Object.keys(bundle).filter((file) => /\.(js|css)$/.test(file)).map((file) => '/' + file)];
        const template = `
const CACHE = '__CACHE_NAME__';
const SHELL = __SHELL_FILES__;
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((path) => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith('tripsplit-shell-') && key !== CACHE)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then((cache) => cache.match('/index.html'))));
    return;
  }
  if (SHELL.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then((cache) => cache.match(url.pathname)).then((match) => match ?? fetch(event.request)));
  }
});`;
        const signature = JSON.stringify(files) + template;
        let version = 0;
        for (const character of signature) version = (Math.imul(31, version) + character.charCodeAt(0)) >>> 0;
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template.replace('__CACHE_NAME__', 'tripsplit-shell-' + version.toString(16))
            .replace('__SHELL_FILES__', JSON.stringify(files)),
        });
      },
    },
  ],
});
