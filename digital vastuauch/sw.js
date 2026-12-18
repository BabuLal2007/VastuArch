/**
 * Vastu Arch PWA Service Worker (Safe App-Shell Caching)
 * - Caches only the static application shell (HTML, CSS, core JS, icons)
 * - Never caches private auth/Firebase endpoints or heavy 3D model/texture packs
 */
const CACHE_NAME = 'vastu-arch-shell-v2';

const APP_SHELL_URLS = [
    './',
    './index.html',
    './ar-viewer.html',
    './style.css',
    './manifest.webmanifest',
    './assets/icons/icon.svg',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png',
    './assets/hero-villa.jpg',
    './assets/promo-villa.jpg',
    './js/materialCatalogExtra.js',
    './js/state.js',
    './js/assetLoader.js?v=2',
    './js/assetCatalogExtra.js',
    './js/assetCatalogHomePacks.js',
    './js/assetCatalog.js',
    './js/assetLibraryUI.js',
    './js/materialLibraryUI.js',
    './js/arVrStudio.js',
    './js/vastu.js',
    './js/canvas2d.js?v=2',
    './js/three3d.js?v=2',
    './js/elevation.js',
    './js/elevationStudio.js',
    './js/topoMesh.js',
    './js/topoOps.js',
    './js/modelingAdvanced.js',
    './js/modelingStudio.js',
    './js/exporter.js',
    './js/projects.js',
    './js/auth.js',
    './js/steps/step1_plot.js',
    './js/steps/step2_roads.js',
    './js/steps/step3_walls.js',
    './js/steps/step4_structure.js',
    './js/steps/step5_furniture.js',
    './js/steps/step6_view3d.js',
    './js/app.js',
    './js/mobile.js'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url)));
        })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // Never cache dynamic firebase-env config or large binary model/material packs
    if (
        url.pathname.endsWith('/firebase-env.js') ||
        url.pathname.includes('/assets/models/') ||
        url.pathname.includes('/assets/materials/') ||
        url.pathname.includes('/assets/thumbnails/')
    ) {
        return;
    }

    // Network-first for HTML navigations (with offline shell fallback)
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                })
                .catch(() => caches.match('./index.html'))
        );
        return;
    }

    // Stale-while-revalidate for core app shell JS/CSS/icons
    event.respondWith(
        caches.match(req).then((cached) => {
            const networkFetch = fetch(req).then((res) => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                }
                return res;
            }).catch(() => cached);
            return cached || networkFetch;
        })
    );
});
