// Answer storage. Each answer is kept in this browser first, then sent to the database.
// The private token comes from the link (?brief=...). Without a valid one, nothing can be read or saved.
const DB = 'https://henley-cooke-intake-default-rtdb.asia-southeast1.firebasedatabase.app/briefs/';
const token = new URLSearchParams(location.search).get('brief') || '';
const KEY = 'henley-cooke:' + token;
const url = path => `${DB}${encodeURIComponent(token)}${path}.json`;

export const store = {
  token,
  answers: {},          // id -> text
  pending: new Set(),   // ids changed here but not yet confirmed by the database
  finished: null,
  status: 'loading',    // loading | ready | saving | saved | offline | nolink
  listeners: new Set(),

  on(fn) { this.listeners.add(fn); },
  emit(id) { this.listeners.forEach(fn => fn(id)); },
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit(); } },
  keep() {
    try { localStorage.setItem(KEY, JSON.stringify({ a: this.answers, p: [...this.pending] })); } catch { /* private mode */ }
  },

  async load() {
    if (token.length < 24) return this.setStatus('nolink');
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (kept) { this.answers = kept.a || {}; this.pending = new Set(kept.p || []); }
    } catch { /* nothing kept */ }
    try {
      const res = await fetch(url(''), { signal: AbortSignal.timeout(12000) });
      if (res.status === 401 || res.status === 403) return this.setStatus('nolink');
      if (!res.ok) throw new Error('status ' + res.status);
      const data = await res.json();
      for (const [id, a] of Object.entries(data?.answers || {})) {
        if (!this.pending.has(id)) this.answers[id] = a.v;
      }
      this.finished = data?.finished || null;
      this.status = 'ready';
      this.emit();
      if (this.pending.size) this.flush();
    } catch {
      this.setStatus('offline');
      this.retry();
    }
  },

  set(id, value, wait = 0) {
    if (this.status === 'nolink' || this.answers[id] === value) return;
    this.answers[id] = value;
    this.pending.add(id);
    this.keep();
    this.emit(id);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), wait);
  },

  body(ids) {
    return JSON.stringify(Object.fromEntries(ids.map(id => [id, { v: (this.answers[id] || '').slice(0, 4000), t: { '.sv': 'timestamp' } }])));
  },

  async flush() {
    clearTimeout(this.timer);
    if (this.busy || !this.pending.size || this.status === 'nolink') return;
    this.busy = true;
    const ids = [...this.pending];
    const sent = ids.map(id => this.answers[id]);
    this.setStatus('saving');
    try {
      const res = await fetch(url('/answers'), { method: 'PATCH', body: this.body(ids), signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error('status ' + res.status);
      ids.forEach((id, i) => { if (this.answers[id] === sent[i]) this.pending.delete(id); });
      this.keep();
      this.busy = false;
      this.delay = 0;
      if (this.pending.size) this.flush(); else this.setStatus('saved');
      ids.forEach(id => this.emit(id));
    } catch {
      this.busy = false;
      this.setStatus('offline');
      this.retry();
    }
  },

  retry() {
    this.delay = Math.min((this.delay || 2000) * 2, 60000);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.pending.size ? this.flush() : this.load()), this.delay);
  },

  async finish() {
    await this.flush();
    if (this.pending.size) return false;
    try {
      const res = await fetch(url('/finished'), { method: 'PUT', body: '{".sv":"timestamp"}', signal: AbortSignal.timeout(12000) });
      if (!res.ok) return false;
      this.finished = Date.now();
      this.emit();
      return true;
    } catch { return false; }
  },

  // Team page only: keeps the list up to date while the client is answering.
  live(fn) {
    const es = new EventSource(url(''));
    const apply = e => {
      const m = JSON.parse(e.data); if (!m) return;
      const parts = m.path.split('/').filter(Boolean);
      if (!parts.length) { this.raw = e.type === 'patch' ? { ...this.raw, ...m.data } : m.data || {}; fn(this.raw); return; }
      let node = this.raw ||= {};
      parts.slice(0, -1).forEach(k => { node = node[k] ||= {}; });
      const last = parts.at(-1);
      if (e.type === 'patch') node[last] = { ...(node[last] || {}), ...m.data }; else node[last] = m.data;
      fn(this.raw);
    };
    es.addEventListener('put', apply);
    es.addEventListener('patch', apply);
    es.addEventListener('cancel', () => { es.close(); fn(null); });
    es.onerror = () => { if (!this.raw) fn(null); };
  },
};

// Send anything still waiting when the page is closed or hidden.
const last = () => {
  if (!store.pending.size || store.status === 'nolink') return;
  fetch(url('/answers'), { method: 'PATCH', keepalive: true, body: store.body([...store.pending]) }).catch(() => {});
};
addEventListener('pagehide', last);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') last(); });
addEventListener('online', () => store.flush());
