/* Egypt Odoo monitor — cache layer.
   Goals: repeat visits open from cache instantly, the dataset is revalidated in the
   background, and a page is never left on stale numbers without saying so.
   Every handler falls through to the network on any error. */
var CACHE = 'eom-2026-12-26-1';

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function stampOf(buf) {
  var head = new Uint8Array(buf.slice(0, 260));
  var txt = '';
  for (var i = 0; i < head.length; i++) txt += String.fromCharCode(head[i]);
  var m = /"checkedAt"\s*:\s*"([^"]+)"/.exec(txt);
  return m ? m[1] : null;
}

function jsonResponse(buf) {
  return new Response(buf, {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=600' }
  });
}

function notifyClients() {
  return self.clients.matchAll({ type: 'window' }).then(function (cs) {
    cs.forEach(function (c) { try { c.postMessage({ type: 'eom-data-updated' }); } catch (e) {} });
  });
}

/* dataset: serve cache immediately, revalidate in the background, tell open pages
   when a newer scan has landed. */
function dataStrategy(req, event) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(req.url, { ignoreSearch: true }).then(function (cached) {
      var net = fetch(req).then(function (res) {
        if (!res || !res.ok) return res;
        return res.clone().arrayBuffer().then(function (buf) {
          var fresh = stampOf(buf);
          var readOld = cached
            ? cached.clone().arrayBuffer().then(function (b) { return stampOf(b); }).catch(function () { return null; })
            : Promise.resolve(null);
          return readOld.then(function (old) {
            if (fresh && fresh !== old) {
              return cache.put(req.url, jsonResponse(buf)).then(function () {
                return old ? notifyClients() : null;
              });
            }
          });
        }).catch(function () {}).then(function () { return res; });
      }).catch(function () { return null; });

      if (event && event.waitUntil) event.waitUntil(net);
      if (cached) return cached;
      return net.then(function (r) {
        return r || new Response('{}', { status: 503, headers: { 'content-type': 'application/json' } });
      });
    });
  }).catch(function () { return fetch(req); });
}

/* HTML: network first so a new build is picked up at once, cache as offline fallback. */
function navStrategy(req, event) {
  return caches.open(CACHE).then(function (cache) {
    var net = fetch(req).then(function (res) {
      if (res && res.ok) cache.put(req.url, res.clone()).catch(function () {});
      return res;
    });
    return net.catch(function () {
      return cache.match(req.url).then(function (c) {
        return c || cache.match('./index.html').then(function (c2) { return c2 || Response.error(); });
      });
    });
  }).catch(function () { return fetch(req); });
}

/* static assets: cache first (their URLs carry a version query), refresh in background. */
function assetStrategy(req, event) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(req.url).then(function (cached) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req.url, res.clone()).catch(function () {});
        return res;
      });
      if (cached) {
        if (event && event.waitUntil) event.waitUntil(net.catch(function () {}));
        return cached;
      }
      return net;
    });
  }).catch(function () { return fetch(req); });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (/\/data\.json$/.test(url.pathname)) { event.respondWith(dataStrategy(req, event)); return; }
  if (req.mode === 'navigate') { event.respondWith(navStrategy(req, event)); return; }
  if (/\.(js|css|json|svg|png|ico|webp|woff2)$/.test(url.pathname)) { event.respondWith(assetStrategy(req, event)); return; }
});
