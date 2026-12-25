// The subscription never travels to the public site. The owner transfers an encrypted envelope locally.
(() => {
  const get = id => document.getElementById(id);
  const panel = get('subscription');
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const site = new URL('./', location.href).href;
  const status = message => { if (panel) get('status').textContent = message; };
  if (!installed) status('先安装到主屏幕，再开启通知。');
  else if (panel) get('install').hidden = true;
  if (!isSecureContext || !('serviceWorker' in navigator)) {
    if (installed) status('当前环境不支持通知，请使用 HTTPS 并更新 iOS。');
    return;
  }

  let active, envelope, file, timer;
  const bytes = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const text = value => new TextEncoder().encode(value);
  const isOffline = () => !navigator.onLine || document.documentElement.dataset.offline === 'true';

  // The registration scope is always site. Read local records even if registration fails offline.
  function watchHistory() {
    const section = get('notification-history');
    if (!section || !installed) return;
    const list = get('history-list');
    const notice = get('history-status');
    const erase = get('clear-history');
    const labels = {daily: '每日精选', alert: '重要快讯', weekly: '深度周报', monthly: '深度月报',
      event: '事件解读', test: '测试通知', other: '其他通知'};
    const validTime = value => Number.isSafeInteger(value) && value > 0 && value <= 8.64e15;
    const stamp = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'medium', hour12: false});
    let revision = 0;
    section.hidden = false;

    function row(entry) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = Object.hasOwn(labels, entry.kind) ? labels[entry.kind] : labels.other;
      item.append(title);
      for (const [field, label] of [['receivedAt', '收到推送'], ['shownAt', '系统展示请求完成'],
        ['failedAt', '展示失败'], ['clickedAt', '已点击通知']]) {
        if (!validTime(entry[field])) continue;
        const line = document.createElement('div');
        const time = document.createElement('time');
        if (field === 'failedAt') line.className = 'failed';
        time.dateTime = new Date(entry[field]).toISOString();
        time.textContent = stamp.format(entry[field]);
        line.append(label, time);
        item.append(line);
      }
      return item;
    }

    async function refresh(remove = false) {
      const current = ++revision;
      try {
        const cache = await caches.open('ai-daily-notification-history:' + site);
        const keys = (await cache.keys()).filter(key => key.url.startsWith(site + '__notification__/'));
        if (remove === true) {
          await Promise.all(keys.map(key => cache.delete(key)));
          return refresh();
        }
        const records = await Promise.all(keys.map(async key => {
          const response = await cache.match(key);
          return response?.json().catch(() => null);
        }));
        if (revision !== current) return;
        const latest = records.filter(record => validTime(record?.receivedAt))
          .sort((a, b) => b.receivedAt - a.receivedAt).slice(0, 20);
        list.replaceChildren(...latest.map(row));
        list.hidden = !latest.length;
        erase.hidden = !keys.length;
        notice.textContent = latest.length ? '' : '暂无本机通知记录。';
      } catch {
        if (revision !== current) return;
        notice.textContent = remove ? '清除失败，请重试。' : '暂时无法读取本机记录。';
      }
    }
    erase.onclick = async () => {
      if (!window.confirm('清除本机通知记录？配对和订阅将保留。')) return;
      erase.disabled = true;
      await refresh(true);
      erase.disabled = false;
    };
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type === 'ai-daily-history') refresh();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    window.addEventListener('pageshow', () => refresh());
    refresh();
  }

  function clear() {
    clearTimeout(timer);
    envelope = file = null;
    get('pin').textContent = get('transfer-status').textContent = '';
    get('transfer').hidden = true;
  }

  async function prepare(subscription) {
    const {vapid, pair} = panel.dataset;
    if (subscription.options?.applicationServerKey &&
        String(new Uint8Array(subscription.options.applicationServerKey)) !== String(bytes(vapid))) {
      status('配对密钥已变更，请先退订再开启通知。');
      return;
    }
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const events = get('events').checked;
    const data = JSON.stringify({pin, events, vapid, subscription, at: Date.now() / 1000});
    const pub = await crypto.subtle.importKey('spki', bytes(pair),
      {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['encrypt']);
    const key = crypto.getRandomValues(new Uint8Array(32));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    const wrapped = await crypto.subtle.encrypt('RSA-OAEP', pub, key);
    const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: text(site)}, aes, text(data));
    const packet = new Uint8Array(await new Blob([wrapped, iv, encrypted]).arrayBuffer());
    envelope = 'AI1.' + btoa(String.fromCharCode(...packet)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    file = new File([envelope], 'ai-daily-pair.txt', {type: 'text/plain'});
    get('share').hidden = !navigator.canShare?.({files: [file]});
    get('pin').textContent = pin;
    get('transfer').hidden = false;
    try { localStorage.setItem('ai-daily.events', String(events)); } catch { /* optional preference */ }
    status('已生成加密包，请在 Mac 上确认。');
    get('transfer').scrollIntoView({block: 'center'});
    timer = setTimeout(() => {
      clear();
      status('配对包已过期。如尚未配对，请重新生成。');
    }, 600000);
  }

  function render() {
    const blocked = Notification.permission === 'denied';
    get('disable').hidden = !active;
    get('controls').hidden = blocked || !panel.dataset.vapid || isOffline();
    get('enable').textContent = active ? '重新生成配对包' : '允许通知并生成配对包';
    if (blocked) status('通知已关闭，请在 iPhone 设置 → 通知中允许「AI 热榜」。');
    else if (!panel.dataset.vapid) status('本站尚未配置私人推送。');
    else if (isOffline()) status('联网并重新载入后可配对。');
    else if (envelope) status('已生成加密包，请在 Mac 上确认。');
    else status(active ? '手机已订阅。Mac 配对状态以测试通知为准。' : '尚未开启通知');
  }

  async function configure(registration) {
    if (!panel || !installed) return;
    if (!('Notification' in window) || !registration.pushManager || !crypto.subtle) {
      status('此环境不支持推送，请在 iOS 16.4 或更高版本从主屏幕打开。');
      return;
    }
    const manager = registration.pushManager;
    active = await manager.getSubscription();
    try { get('events').checked = localStorage.getItem('ai-daily.events') === 'true'; } catch { /* optional */ }
    render();
    const busy = value => {
      for (const id of ['enable', 'disable', 'events']) get(id).disabled = value;
    };
    get('events').onchange = () => {
      clear();
      if (active) status('偏好尚未生效，请重新生成配对包并在 Mac 上确认。');
    };
    get('enable').onclick = async () => {
      clear();
      if (isOffline()) return render();
      busy(true);
      try {
        // Safari requires subscribe() in the original tap, without waiting for SW readiness here.
        active = active || await manager.subscribe({
          userVisibleOnly: true, applicationServerKey: bytes(panel.dataset.vapid),
        });
        render();
        await prepare(active);
      } catch {
        render();
        if (Notification.permission !== 'denied') status('未能生成配对包，请检查网络和通知权限后重试。');
      } finally { busy(false); }
    };
    get('disable').onclick = async () => {
      clear();
      busy(true);
      try {
        if (!await active.unsubscribe() && await manager.getSubscription()) throw new Error();
        active = null;
        render();
        status('本机已退订。可在 Mac 上清除配对记录。');
      } catch { status('尚未确认退订，请联网后重试。也可在 iPhone 设置中关闭通知。'); }
      finally { busy(false); }
    };
    get('copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(envelope);
        get('transfer-status').textContent = '已复制。请在自己的 Mac 上完成配对，勿粘贴到聊天中。';
      } catch { get('transfer-status').textContent = '复制失败，请使用隔空投送。'; }
    };
    get('share').onclick = async () => {
      try { await navigator.share({files: [file]}); }
      catch { get('transfer-status').textContent = '传输未确认，可重试或使用复制。'; }
    };
    window.addEventListener('online', render);
    window.addEventListener('offline', render);
    // Returning from Settings can change permission without navigating or going online.
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden || get('enable').disabled) return;
      try {
        const current = await manager.getSubscription();
        if (get('enable').disabled) return;
        if (active?.endpoint !== current?.endpoint || Notification.permission === 'denied') clear();
        active = current;
        render();
      } catch { status('无法确认订阅状态，请重新打开通知页。'); }
    });
  }

  navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'})
    .then(() => navigator.serviceWorker.ready)
    .then(registration => {
      if (registration.scope !== site) throw new Error();
      return configure(registration);
    })
    .catch(() => { if (installed) status('通知服务暂不可用，请联网后重新载入。'); });
  if (panel) watchHistory();
})();
