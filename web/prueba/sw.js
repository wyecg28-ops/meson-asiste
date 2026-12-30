/*
 * Mesón Asiste — Copyright 2026 31YC0ND3. Creado por 31YC0ND3.
 * Licencia Apache 2.0: ver los archivos LICENSE y NOTICE en la raíz del proyecto.
 *
 * Guarda la app en el teléfono para que abra rápido y sin internet. Las llamadas al servidor no se guardan.
 * Al publicar cambios, sube el número de VERSION para que los teléfonos descarguen la nueva versión.
 */
const NOMBRE = 'meson-nueva-';
const VERSION = NOMBRE + 'v5';
const ARCHIVOS = [
  './', 'index.html', 'privacidad.html', 'estilos.css', 'config.js', 'sesion.js', 'admin.js', 'app.js', 'vendor/jsQR.js', 'vendor/qrcode.js',
  'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'manifest.webmanifest',
  'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/apple-touch-icon.png', 'iconos/logo.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

// Solo borra versiones anteriores de esta misma web.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(claves => Promise.all(claves.filter(k => k.startsWith(NOMBRE) && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Abre al instante con lo guardado en el teléfono y, a la vez, descarga la versión nueva para la próxima vez.
// Sin nada guardado (primera vez), espera a la red. Sin internet, usa lo guardado.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // La página es la misma con cualquier parámetro. Al volver de Google la dirección trae un código: no se guarda.
  const clave = e.request.mode === 'navigate' && !url.pathname.endsWith('/privacidad.html') ? new Request('index.html') : e.request;
  e.respondWith(caches.open(VERSION).then(cache => cache.match(clave).then(guardado => {
    const red = fetch(clave)
      .then(r => { if (r.ok) cache.put(clave, r.clone()); return r; })
      .catch(() => guardado || Response.error());
    if (guardado) e.waitUntil(red.catch(() => {}));
    return guardado || red;
  })));
});
