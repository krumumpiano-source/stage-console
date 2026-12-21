const APP_VERSION = '1.2.24';
const SHELL_CACHE = `stage-console-shell-v${APP_VERSION}`;
const AUDIO_CACHE = 'stage-console-audio-v6';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './style.css',
  './js/analysis.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Cache ONLY the app shell on install so the FIRST launch is fast.
      // Audio is cached persistently in AUDIO_CACHE (survives code updates).
      await Promise.all(
        SHELL_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      );
      try { self.skipWaiting(); } catch (_) {}
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== AUDIO_CACHE)
          .map((key) => caches.delete(key))
      )
    )
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (controller) { try { controller.abort(); } catch (_) {} }
      reject(new Error('timeout'));
    }, timeoutMs);
    fetch(request, controller ? { signal: controller.signal } : undefined)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const reqUrl = new URL(event.request.url);
  const isSameOrigin = reqUrl.origin === self.location.origin;

  // Never serve stale version.json from cache; fail fast (4s) on local Wi-Fi without internet
  if (isSameOrigin && reqUrl.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetchWithTimeout(new Request(event.request.url, { cache: 'no-store' }), 4000)
        .catch(() => Response.error())
    );
    return;
  }

  // Let cross-origin requests (Google Drive / Cloudflare Worker) go directly to network without SW interference
  if (!isSameOrigin) return;

  const isNavigation =
    event.request.mode === 'navigate' ||
    reqUrl.pathname.endsWith('/') ||
    reqUrl.pathname.endsWith('/index.html');

  // SHELL (HTML + app.js + style.css): network-first with a short timeout so every online
  // launch picks up the latest build — updates apply WITHOUT reinstalling the PWA. The cache
  // is only the offline/near-instant fallback. Audio & other static assets stay cache-first.
  // js/analysis.js is listed as shell too: the page and the click-analysis worker must always get
  // the same version of it, otherwise a fresh app.js could pair with a cached old analysis module.
  const isAnalysisJs = reqUrl.pathname.endsWith('/js/analysis.js');
  const isShell =
    isNavigation ||
    reqUrl.pathname.endsWith('/js/app.js') ||
    isAnalysisJs ||
    reqUrl.pathname.endsWith('/style.css');

  if (isShell) {
    const canonicalUrl = reqUrl.origin + reqUrl.pathname;
    const isJsReq = reqUrl.pathname.endsWith('/js/app.js') || isAnalysisJs;
    const isCssReq = reqUrl.pathname.endsWith('/style.css');
    const fetchAndUpdateShell = () =>
      fetchWithTimeout(new Request(event.request.url, { cache: 'no-cache' }), 12000).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const ct = (networkResponse.headers.get('content-type') || '').toLowerCase();
          const badHtmlForAsset = (isJsReq || isCssReq) && ct.includes('text/html');
          if (!badHtmlForAsset) {
            const clone = networkResponse.clone();
            event.waitUntil(
              caches.open(SHELL_CACHE).then((cache) =>
                isNavigation
                  ? Promise.all([cache.put(canonicalUrl, clone.clone()), cache.put('./index.html', clone)])
                  : cache.put(canonicalUrl, clone)
              )
            );
          }
        }
        return networkResponse;
      });

    event.respondWith(
      caches.open(SHELL_CACHE).then((shellCache) =>
        shellCache.match(canonicalUrl, { ignoreSearch: true }).then((cached) => {
          if (cached) {
            event.waitUntil(fetchAndUpdateShell().catch(() => {}));
            return cached;
          }
          return caches.match(event.request, { ignoreSearch: true }).then((legacyCached) => {
            if (legacyCached) {
              event.waitUntil(fetchAndUpdateShell().catch(() => {}));
              return legacyCached;
            }
            return fetchAndUpdateShell().catch(() =>
              isNavigation
                ? caches.match('./index.html').then((idx) => idx || Response.error())
                : Response.error()
            );
          });
        })
      )
    );
    return;
  }

  const isAudioAsset =
    reqUrl.pathname.includes('/audio/') ||
    /\.(wav|mp3|m4a|ogg|flac|aac)$/i.test(reqUrl.pathname);

  if (isAudioAsset) {
    const canonicalAudioUrl = reqUrl.origin + reqUrl.pathname;
    event.respondWith(
      caches.open(AUDIO_CACHE).then((audioCache) =>
        audioCache.match(canonicalAudioUrl, { ignoreSearch: true }).then((cachedAudio) => {
          if (cachedAudio) return cachedAudio;
          return caches.match(event.request, { ignoreSearch: true }).then((legacyCached) => {
            if (legacyCached) {
              event.waitUntil(audioCache.put(canonicalAudioUrl, legacyCached.clone()));
              return legacyCached;
            }
            return fetchWithTimeout(event.request, 3500)
              .then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                  const clone = networkResponse.clone();
                  event.waitUntil(audioCache.put(canonicalAudioUrl, clone));
                }
                return networkResponse;
              })
              .catch(() => Response.error());
          });
        })
      )
    );
    return;
  }

  // Pure Cache-First for all other same-origin static assets (.png, etc.): instant start.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetchWithTimeout(event.request, 3500)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            const canonicalUrl = reqUrl.origin + reqUrl.pathname;
            event.waitUntil(
              caches.open(SHELL_CACHE).then((cache) => cache.put(canonicalUrl, clone))
            );
          }
          return networkResponse;
        })
        .catch(() => Response.error());
    })
  );
});
