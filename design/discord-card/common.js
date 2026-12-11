// Покадровая анимация: render.py вызывает window.render(t). Резкая подача: никакой плавности, только ступени и удары.
const FPS = 15;
const $ = (id) => document.getElementById(id);
const frame = (t) => Math.round(t * FPS);
const show = (el, on) => { el.style.visibility = on ? 'visible' : 'hidden'; };
// "удар": элемент прилетает сбоку за 2 кадра, потом стоит
function slam(el, t, t0, dx = -70) {
  const d = frame(t - t0);
  if (t < t0) { show(el, false); return; }
  show(el, true);
  el.style.transform = d === 0 ? `translateX(${dx}px) skewX(-12deg)` : d === 1 ? `translateX(${dx / 4}px) skewX(-4deg)` : 'none';
  el.style.display = el.tagName === 'SPAN' ? 'inline-block' : '';
}
// ступенчатая «заливка» слева направо: steps из n шагов за dur
function wipe(el, t, t0, dur, n = 4) {
  if (t < t0) { show(el, false); return; }
  show(el, true);
  const p = Math.min(1, Math.ceil(((t - t0) / dur) * n) / n);
  el.style.clipPath = `inset(0 ${100 - p * 100}% 0 0)`;
}
// тряска всей карточки на dur секунд от t0
function shake(t, t0, dur = 0.2, amp = 10) {
  const card = document.querySelector('.card');
  const f = frame(t - t0);
  if (t >= t0 && t < t0 + dur) { const s = f % 2 ? 1 : -1; card.style.transform = `translate(${s * amp}px, ${-s * amp / 2}px)`; }
  else card.style.transform = 'none';
}
// один белый кадр-вспышка
function flash(t, t0) {
  document.body.style.background = frame(t - t0) === 0 && t >= t0 ? '#2b3340' : '';
}
function typed(el, full, t, t0, cps = 38) {
  if (t < t0) { el.textContent = ''; return; }
  el.textContent = full.slice(0, Math.min(full.length, Math.floor((t - t0) * cps)));
}
