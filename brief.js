// The question panel, the pink section tabs, and the mockup details that fill in from the answers.
import { GROUPS, ALL } from './questions.js?v=2';
import { store } from './store.js?v=2';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
const panel = $('#brief'), opener = $('#open-brief');
const answered = q => !!((store.answers[q.id] || '').trim() || (store.answers[q.id + '_note'] || '').trim());
const count = qs => qs.filter(answered).length;
const STATUS = {
  loading: 'Opening your answers', ready: 'Your answers save as you go', saving: 'Saving', saved: 'Saved',
  offline: 'Not saved yet. Keep this page open and we will keep trying.', nolink: '',
};
let current = GROUPS[0].id, from = null;

function field(q, id, label, type, input) {
  const long = type === 'text';
  const box = el(long ? 'textarea' : 'input', { id: 'q-' + id, value: store.answers[id] || '', maxLength: 4000 });
  if (long) box.rows = 3; else box.type = input || 'text';
  if (label) return [el('label', { htmlFor: box.id, className: 'note-label', textContent: label }), bind(box, id)];
  box.setAttribute('aria-labelledby', 'l-' + q.id);
  return [bind(box, id)];
}
function bind(box, id) {
  box.addEventListener('input', () => store.set(id, box.value, 700));
  box.addEventListener('change', () => store.flush());
  return box;
}
function choices(q) {
  const many = q.type === 'many', now = (store.answers[q.id] || '').split(' | ');
  return el('div', { className: 'choices' }, ...q.options.map(o => {
    const input = el('input', { type: many ? 'checkbox' : 'radio', name: q.id, value: o, checked: now.includes(o) });
    input.addEventListener('change', () => {
      const picked = $$(`input[name="${q.id}"]:checked`, panel).map(i => i.value);
      store.set(q.id, picked.join(' | '));
    });
    return el('label', {}, input, el('span', { textContent: o }));
  }));
}
function question(q) {
  const pick = q.type === 'one' || q.type === 'many';
  const box = el(pick ? 'fieldset' : 'div', { className: 'q', id: 'ask-' + q.id });
  box.append(el(pick ? 'legend' : 'p', { className: 'q-title', id: 'l-' + q.id, textContent: q.q }));
  if (q.help) box.append(el('p', { className: 'q-help', textContent: q.help }));
  if (q.type === 'many') box.append(el('p', { className: 'q-help', textContent: 'Pick as many as you like.' }));
  if (pick) box.append(choices(q)); else box.append(...field(q, q.id, '', q.type, q.input));
  if (q.note) box.append(...field(q, q.id + '_note', q.note, 'line'));
  return box;
}

function render() {
  const g = GROUPS.find(x => x.id === current), at = GROUPS.indexOf(g), next = GROUPS[at + 1];
  const close = el('button', { type: 'button', className: 'close', textContent: 'Close' });
  close.addEventListener('click', shut);
  if (store.status === 'nolink') {
    panel.replaceChildren(el('div', { className: 'brief-head' }, el('h2', { textContent: 'Questions for you', tabIndex: -1 }), close),
      el('div', { className: 'brief-body' }, el('h3', { textContent: 'This link cannot save answers' }), el('p', { textContent: 'Please open the full private link we sent you. It has a code after the web address, and that code is what keeps your answers private.' })));
    return;
  }
  const chooser = el('select', { id: 'chapter' }, ...GROUPS.map(x => el('option', { value: x.id, selected: x.id === current })));
  chooser.addEventListener('change', () => go(chooser.value));
  const forward = el('button', { type: 'button', className: 'btn', textContent: next ? `Next: ${next.title}` : 'I have finished' });
  forward.addEventListener('click', async () => {
    if (next) return go(next.id);
    forward.disabled = true;
    const ok = await store.finish();
    forward.disabled = false;
    $('.done', panel).textContent = ok ? 'Thank you. We have your answers. You can still change them with the same link.' : 'We could not save that. Check your connection and try again.';
  });
  const back = at > 0 ? el('button', { type: 'button', className: 'link', textContent: 'Back' }) : null;
  back?.addEventListener('click', () => go(GROUPS[at - 1].id));
  panel.replaceChildren(
    el('div', { className: 'brief-head' }, el('h2', { textContent: 'Questions for you', tabIndex: -1 }), close,
      el('label', { htmlFor: 'chapter', className: 'sr', textContent: 'Go to a group of questions' }), chooser),
    el('div', { className: 'brief-body' }, el('h3', { textContent: g.title, tabIndex: -1 }), el('p', { className: 'q-intro', textContent: g.intro }),
      ...g.questions.map(question),
      el('div', { className: 'brief-nav' }, forward, back), el('p', { className: 'done', role: 'status' })),
    el('p', { className: 'brief-status', role: 'status' }));
  refresh();
}
function go(id, focus = true) {
  current = id; render();
  if (focus) $('.brief-body h3', panel).focus({ preventScroll: true });
}

function refresh() {
  $$('#chapter option', panel).forEach(o => { const g = GROUPS.find(x => x.id === o.value); o.textContent = `${g.title} (${count(g.questions)} of ${g.questions.length})`; });
  const s = $('.brief-status', panel);
  if (s) { s.textContent = STATUS[store.status]; s.dataset.state = store.status; }
  const first = GROUPS[0].questions, opening = count(first) < first.length;
  opener.firstChild.textContent = store.finished ? 'Review your answers ' : opening ? `Answer the first ${first.length} questions ` : 'Answer the rest ';
  $('.count', opener).textContent = store.status === 'nolink' ? '' : opening ? `${count(first)} of ${first.length}` : `${count(ALL)} of ${ALL.length}`;
  $$('.ask').forEach(b => {
    const qs = GROUPS.find(g => g.id === b.dataset.group).questions, left = qs.length - count(qs);
    b.textContent = left === 0 ? 'All answered' : `${left} question${left === 1 ? '' : 's'}`;
    b.setAttribute('aria-label', `${b.textContent} about this section`);
    b.classList.toggle('is-done', left === 0);
  });
  $$('[data-answer]').forEach(b => {
    b.dataset.empty ||= b.textContent;
    const v = (store.answers[b.dataset.answer] || '').trim();
    b.textContent = v || b.dataset.empty; b.classList.toggle('is-filled', !!v);
  });
  const action = store.answers.main_action;
  $$('[data-action]').forEach(b => { b.dataset.was ||= b.textContent; b.textContent = action && action !== 'Not sure yet' ? action : b.dataset.was; });
}

export function open(group, id) {
  from = document.activeElement;
  current = group; render();
  panel.hidden = false;
  opener.setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('brief-open');
  void panel.offsetWidth;   // lets the slide-in start from the closed position
  panel.classList.add('is-in');
  const box = id && $('#ask-' + id, panel);
  if (box) {
    const body = $('.brief-body', panel);
    body.scrollTop = box.offsetTop - body.offsetTop - 40;
    box.classList.add('is-target');
    $('input, textarea', box)?.focus({ preventScroll: true });
  } else $('.brief-head h2', panel).focus({ preventScroll: true });
}
function shut() {
  store.flush();
  panel.classList.remove('is-in');
  opener.setAttribute('aria-expanded', 'false');
  document.documentElement.classList.remove('brief-open');
  setTimeout(() => { if (!panel.classList.contains('is-in')) panel.hidden = true; }, 320);
  from?.focus?.({ preventScroll: true });
}

export function startBrief() {
  opener.addEventListener('click', () => (panel.hidden ? open(GROUPS.find(g => count(g.questions) < g.questions.length)?.id || 'start') : shut()));
  $$('.ask').forEach(b => b.addEventListener('click', () => open(b.dataset.group)));
  $$('.slot').forEach(b => b.addEventListener('click', () => { const id = b.dataset.ask || b.dataset.answer; open(ALL.find(q => q.id === id).group, id); }));
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) shut(); });
  let first = true;
  store.on(() => {
    // fill the open panel once the saved answers arrive, without disturbing someone who is typing
    if (first && store.status !== 'loading') { first = false; if (!panel.hidden && !panel.contains(document.activeElement?.closest?.('.q'))) render(); }
    refresh();
  });
  refresh();
  store.load();
}
