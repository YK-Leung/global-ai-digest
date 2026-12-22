// Shared reading controls. Keep the generated HTML usable without JavaScript.
(() => {
  const header = document.querySelector('body > header');
  const file = location.pathname.split('/').pop() || 'index.html';
  const sections = [
    ['index', '热榜', 'M3 20V9m6 11V4m6 16V12m6 8V7'],
    ['discover', '发现', 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z'],
    ['events', '事件', 'M5 8V4m0 16v-4m5-4H2m11-6h9m-9 6h6m-6 6h9M8 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
    ['reports', '报告', 'M12 6c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14'],
    ['notify', '通知', 'M5 10a7 7 0 1 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7Zm5 10a2.5 2.5 0 0 0 4 0'],
  ];
  const nav = document.createElement('nav');
  nav.className = 'reader-nav';
  nav.setAttribute('aria-label', '主要栏目');
  for (const [name, label, path] of sections) {
    const link = document.createElement('a');
    link.href = name + '.html';
    link.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>${label}`;
    if (file === name + '.html') {
      link.setAttribute('aria-current', 'page');
      link.addEventListener('click', event => {
        if (scrollY > 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
          event.preventDefault();
          window.scrollTo(0, 0);
        }
      });
    } else if (name === 'reports' && /^(daily|weekly|monthly|alert)[.-]/.test(file)) {
      link.setAttribute('aria-current', 'location');
    }
    nav.append(link);
  }
  if (header) header.insertBefore(nav, header.querySelector(':scope > nav'));
  else document.body.prepend(nav);

  // On small screens put the long list of topic links behind one disclosure.
  const tracks = document.querySelectorAll('.live main > .track, .live main > .catalog');
  if (tracks.length) {
    const shortcuts = document.createElement('div');
    shortcuts.className = 'reader-shortcuts';
    for (const [url, title] of [['releases.html', '发布追踪'], ['industry.html', '产业看板']]) {
      if (!document.querySelector(`.track[href="${url}"], .track a[href="${url}"]`)) continue;
      const link = document.createElement('a');
      link.href = url;
      link.textContent = title + ' ↗';
      shortcuts.append(link);
    }
    const toggle = document.createElement('button');
    const directory = document.createElement('div');
    directory.id = 'reader-directory';
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', directory.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = '更多栏目';
    toggle.onclick = () => toggle.setAttribute('aria-expanded', String(directory.classList.toggle('expanded')));
    shortcuts.append(toggle);
    tracks[0].before(shortcuts, directory);
    directory.append(...tracks);
  }

  const filters = document.querySelector('.filters');
  function revealFilter() {
    const active = filters?.querySelector('[aria-current="page"]');
    if (!active || filters.scrollWidth <= filters.clientWidth) return;
    filters.scrollLeft = active.offsetLeft - (filters.clientWidth - active.offsetWidth) / 2;
  }
  revealFilter();
  window.addEventListener('hashchange', revealFilter);

  // The standalone window has no browser back button. Keep it open for image and feed links.
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
    for (const link of document.querySelectorAll('a[href$=".png"], a[href$=".xml"]')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  }

  const status = document.createElement('div');
  status.className = 'reader-offline';
  status.setAttribute('role', 'status');
  document.body.prepend(status);
  function updateNetwork() {
    const cached = document.documentElement.dataset.offline === 'true';
    status.hidden = navigator.onLine && !cached;
    status.textContent = navigator.onLine ? '正在阅读缓存版本' : '当前离线，内容可能已过期';
    if (navigator.onLine && cached) {
      const reload = document.createElement('button');
      reload.textContent = '重新加载';
      reload.onclick = () => location.reload();
      status.append(reload);
    }
  }
  window.addEventListener('online', updateNetwork);
  window.addEventListener('offline', updateNetwork);
  window.addEventListener('pageshow', updateNetwork);
  updateNetwork();
})();
