import { startBrief, open } from './brief.js?v=2';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduced = !root.classList.contains('motion');

startBrief();

/* Menu */
const menuBtn = $('.menu-btn');
const setMenu = on => { root.classList.toggle('menu-open', on); menuBtn.setAttribute('aria-expanded', on); menuBtn.textContent = on ? 'Close' : 'Menu'; };
menuBtn.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
$$('nav a').forEach(a => a.addEventListener('click', () => { setMenu(false); a.blur(); }));
addEventListener('keydown', e => { if (e.key === 'Escape') { setMenu(false); if ($('.has-sub').contains(document.activeElement)) document.activeElement.blur(); } });

/* Services: one open at a time, each with its own weave */
let cloth = null, chosen = 0, intent;
const rows = $$('#serv li');
function choose(i) {
  chosen = i;
  rows.forEach((li, n) => { li.classList.toggle('is-open', n === i); $('button', li).setAttribute('aria-expanded', n === i); });
  cloth?.show(i);
}
choose(0);
rows.forEach((li, i) => {
  const b = $('button', li);
  b.addEventListener('click', () => choose(i));
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(intent); intent = setTimeout(() => cloth?.show(i), 110); } });
  b.addEventListener('pointerleave', () => { clearTimeout(intent); intent = setTimeout(() => cloth?.show(chosen), 200); });
});
$$('[data-service]').forEach(a => a.addEventListener('click', () => choose(+a.dataset.service)));

/* The enquiry form is only a picture of a form until we know where enquiries go */
$('#enquiry').addEventListener('submit', e => {
  e.preventDefault();
  const note = $('.form-note');
  note.textContent = 'This is a mockup, so nothing was sent. ';
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'slot'; b.textContent = 'Tell us where enquiries should go';
  b.addEventListener('click', () => open('contact', 'enquiries_email'));
  note.append(b);
});

/* 3D: loaded after the words are on screen */
const { gsap, ScrollTrigger } = window;
gsap?.registerPlugin(ScrollTrigger);

function riseWords(h) {
  const words = h.textContent.trim().split(/\s+/);
  h.replaceChildren(...words.flatMap((w, i) => {
    const mask = document.createElement('span'), inner = document.createElement('span');
    mask.className = 'rise'; inner.textContent = w; mask.append(inner);
    return i ? [' ', mask] : [mask];
  }));
  return $$('.rise > span', h);
}

async function scenes() {
  let wood;
  try {
    const { startWood } = await import('./wood.js?v=2');
    wood = startWood($('#wood'), { reduced });
    root.classList.add('webgl');
  } catch (err) { console.info('3D is not available here, so the page shows still lines.', err.message); $('#wood').remove(); }

  if (wood && !reduced && gsap) {
    const { state, draw } = wood;
    const atTop = scrollY < 80;
    gsap.set('.origin', { autoAlpha: 0 });
    if (atTop) {
      const words = riseWords($('[data-rise]'));
      gsap.timeline({ defaults: { ease: 'expo.out' } })
        .to(state, { open: 1, duration: 2.3, ease: 'power2.inOut', onUpdate: draw }, 0.1)
        .from(words, { yPercent: 112, duration: 1.15, stagger: 0.045 }, 0.95)
        .from('[data-in]', { autoAlpha: 0, y: 14, duration: 1, stagger: 0.1 }, 1.45);
    } else { state.open = 1; draw(); }

    gsap.timeline({ scrollTrigger: { trigger: '.wood', start: () => `top ${$('.top').offsetHeight}px`, end: 'bottom bottom', scrub: 0.6, invalidateOnRefresh: true }, defaults: { ease: 'none' } })
      .to(state, { walk: 1, duration: 1, ease: 'sine.inOut', onUpdate: draw }, 0)
      .fromTo('.hero', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -40, duration: 0.2, immediateRender: false }, 0.06)
      .fromTo('.origin', { autoAlpha: 0, y: 36 }, { autoAlpha: 1, y: 0, duration: 0.24, ease: 'power2.out' }, 0.52)
      .to({}, { duration: 0.16 });
  }

  if (!reduced && gsap) {
    gsap.fromTo('#seam', { strokeDashoffset: 1 }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: '.draft', start: 'top 70%', end: 'bottom 75%', scrub: 0.6 } });
    ScrollTrigger.refresh();
  }

  // the swatch waits until the services section is close
  new IntersectionObserver(async ([e], io) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    try {
      const { startCloth } = await import('./cloth.js?v=2');
      cloth = startCloth($('#cloth'), { reduced });
      cloth.show(chosen);
    } catch (err) { console.info('No 3D swatch here.', err.message); $('.swatch').remove(); $('.serv-grid').style.gridTemplateColumns = '1fr'; }
  }, { rootMargin: '700px' }).observe($('.swatch'));
}
scenes();
