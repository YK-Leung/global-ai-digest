'use strict';

const scope = self.registration.scope;
const prefix = 'global-ai-digest:' + scope + ':';
const cacheName = prefix + 'v1';
const shell = [
  'index.html', 'reports.html', 'notify.html', 'offline.html',
  'mobile.css', 'reader.js', 'app.js', 'icon-192.png',
];
const pages = new Set([...shell, 'daily.html', 'weekly.html', 'monthly.html',
  'events.html', 'releases.html', 'industry.html', 'discover.html']);
const issue = /^(?:(?:daily|weekly|monthly)-\d{4}-\d{2}-\d{2}|alert-[a-f0-9]{16})\.html$/;

async function save(name, response) {
  if (response.status !== 200 || response.redirected) return;
  const cache = await caches.open(cacheName);
  await cache.put(scope + name, response);
  if (issue.test(name)) {
    const issues = (await cache.keys()).filter(key => issue.test(key.url.slice(scope.length)));
    await Promise.all(issues.slice(0, -30).map(key => cache.delete(key)));
  }
}

self.addEventListener('install', event => {
  // A single unavailable page or a full cache must not disable notifications.
  event.waitUntil(Promise.allSettled(shell.map(async name => {
    const response = await fetch(scope + name, {cache: 'reload', signal: AbortSignal.timeout(10000)});
    await save(name, response);
  })).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys().catch(() => []);
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
  })());
});

async function read(event, name) {
  // Stop waiting for headers on a stalled connection without truncating a slow article.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  const response = await fetch(event.request, {cache: 'no-cache', signal: controller.signal})
    .catch(() => null).finally(() => clearTimeout(timer));
  if (response && response.status < 500) {
    // Let the page load even if storage is unavailable.
    event.waitUntil(save(name, response.clone()).catch(() => {}));
    return response;
  }
  const cache = await caches.open(cacheName).catch(() => null);
  const saved = await cache?.match(scope + name);
  if (!name.endsWith('.html')) return saved || response || Response.error();
  const page = saved || await cache?.match(scope + 'offline.html');
  if (!page) return response || Response.error();
  const html = (await page.text()).replace(/<html\b/i, '<html data-offline="true"');
  return new Response(html, {headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.headers.has('Range')) return;
  // Static Pages content is independent of ?days= and cache-busting ?v=.
  const name = request.url.slice(scope.length).split(/[?#]/, 1)[0] || 'index.html';
  if (pages.has(name) || issue.test(name)) event.respondWith(read(event, name));
});

function destination(url) {
  if (typeof url === 'string' && (issue.test(url) || url === 'notify.html'
      || /^events\.html#event-[a-z0-9-]+$/.test(url))) return url;
  return 'index.html';
}

self.addEventListener('push', event => {
  let item;
  try {
    item = event.data?.json();
  } catch { /* Even malformed pushes must show a visible notification. */ }
  const url = destination(item?.url);
  const valid = url !== 'index.html' && typeof item.title === 'string' && item.title.trim();
  event.waitUntil(self.registration.showNotification(valid ? item.title : '全球 AI 热榜', {
    body: valid && typeof item.body === 'string' ? item.body : '轻点查看最新内容',
    icon: scope + 'icon-192.png',
    tag: 'global-ai-digest:' + (valid && typeof item.id === 'string' ? item.id : url),
    data: {url: valid ? url : 'index.html'},
  }));
});

async function openDigest(url) {
  const target = scope + destination(url);
  const windows = (await self.clients.matchAll({type: 'window'}))
    .filter(client => client.url.startsWith(scope) && client.frameType !== 'nested');
  const current = windows.find(client => client.url === target) || windows[0];
  if (current) {
    try {
      await current.focus();
      if (current.url === target || await current.navigate(target)) return;
    } catch { /* The window may have closed since matchAll. */ }
  }
  await self.clients.openWindow(target);
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openDigest(event.notification.data?.url));
});
