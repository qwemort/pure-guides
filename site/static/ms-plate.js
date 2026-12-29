/*!
 * Pure Spoiler Blocker — the plate over a hidden block (1.6): MUTE keeps watch. Prototype and its checks:
 * design-kit/mockups/veil-1.6.0. Used by the page script (shield.js) and by the extension's own window (faces).
 * - Drawn on top of the opaque ::after cover from shield.css: if a site throws our element away, the spoiler is still covered.
 * - Lives in its own shadow root: the site's styles cannot break it, and its words are never read as the page's text.
 * - Sizes are chosen by container queries, nothing is measured here. Built with createElement only: no markup strings, no pictures, no network.
 */
(function (g) {
  'use strict';
  const FACE_CSS = `
.pm-body { fill: var(--rim, #B81C08); stroke: var(--dark, #1C0502); stroke-width: 2.5; stroke-linejoin: round; }
.pm-face { fill: var(--red, #FF3B1F); } .pm-shine { fill: #FF6A4D; }
.pm-w { fill: #fff; stroke: #1C0502; stroke-width: 2; } .pm-pup { fill: #0B0506; } .pm-gl { fill: #fff; }
.pm-lid { fill: #E02B12; stroke: #1C0502; stroke-width: 2; clip-path: inset(-2px -2px 68% -2px); transition: clip-path .16s ease-out; }
.pm-eye { transform-box: fill-box; transform-origin: 50% 50%; transition: transform .2s cubic-bezier(.3,1.6,.5,1); }
.pm-p { transform: translate(calc(var(--px, 0) * 4.6px), calc(var(--py, .1) * 6px)); transition: transform .12s ease-out; }
.pm-br { fill: none; stroke: #1C0502; stroke-width: 7; stroke-linecap: round; transform-box: fill-box; transform-origin: 50% 50%; transition: transform .2s cubic-bezier(.3,1.6,.5,1); }
.pm-bl { transform: translate(0, 1px) rotate(11deg); } .pm-brr { transform: translate(0, 1px) rotate(-11deg); }
.pm-mo > * { opacity: 0; transition: opacity .08s; fill: none; stroke: #1C0502; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
.pm-mo > .f { fill: #3A0503; stroke-width: 4; }
.pm-shut { fill: none; stroke: #1C0502; stroke-width: 5; stroke-linecap: round; opacity: 0; }
.pm-h { fill: #A3180A; stroke: #1C0502; stroke-width: 2.5; stroke-linejoin: round; opacity: 0; transition: transform .2s cubic-bezier(.3,1.3,.5,1), opacity .08s; }
.pm-hl { transform: translate(18px, 150px); } .pm-hr { transform: translate(102px, 150px); }
.pm-kn { fill: none; stroke: #1C0502; stroke-width: 2; stroke-linecap: round; opacity: .75; }
.pm-z { fill: none; stroke: currentColor; stroke-width: 3.5; stroke-linejoin: round; stroke-linecap: round; opacity: 0; }
[data-mood=guard] .m-flat { opacity: 1; }
[data-mood=look] .pm-lid { clip-path: inset(-2px -2px 82% -2px); }
[data-mood=look] .pm-bl { transform: translate(0, 2px) rotate(12deg); } [data-mood=look] .pm-brr { transform: translate(1px, -9px) rotate(9deg); }
[data-mood=look] .m-skew { opacity: 1; }
[data-mood=worry] .pm-lid { clip-path: inset(-2px -2px 110% -2px); }
[data-mood=worry] .pm-eye { transform: scale(1.16); } [data-mood=worry] .pm-pup, [data-mood=worry] .pm-gl { transform: scale(.68); transform-box: view-box; transform-origin: var(--ex) 51px; }
[data-mood=worry] .pm-bl { transform: translate(0, -9px) rotate(-17deg); } [data-mood=worry] .pm-brr { transform: translate(0, -9px) rotate(17deg); }
[data-mood=worry] .m-o { opacity: 1; }
[data-mood=worry] .pm-hr { opacity: 1; transform: translate(110px, 78px) rotate(8deg) scale(1.3); }
[data-mood=worry] .pm-all { animation: pm-jolt .34s ease-out; transform-box: fill-box; transform-origin: 50% 100%; }
@keyframes pm-jolt { 0% { transform: none; } 25% { transform: scale(1.05,.93); } 55% { transform: translateY(-5px) scale(.97,1.05); } 100% { transform: none; } }
[data-mood=cover] .pm-lid { clip-path: inset(-2px -2px -2px -2px); }
[data-mood=cover] .m-wave { opacity: 1; }
[data-mood=cover] .pm-h { opacity: 1; } [data-mood=cover] .pm-hl { transform: translate(39px, 53px) rotate(10deg) scale(-1.36, 1.36); } [data-mood=cover] .pm-hr { transform: translate(81px, 53px) rotate(-10deg) scale(1.36); }
[data-mood=cover] .pm-bl { transform: translate(0, -8px) rotate(-13deg); } [data-mood=cover] .pm-brr { transform: translate(0, -8px) rotate(13deg); }
[data-mood=happy] .pm-lid { clip-path: inset(-2px -2px 84% -2px); }
[data-mood=happy] .m-smile { opacity: 1; } [data-mood=happy] .pm-bl { transform: translate(0, -7px) rotate(-7deg); } [data-mood=happy] .pm-brr { transform: translate(0, -7px) rotate(7deg); }
[data-mood=wink] .m-smile { opacity: 1; } [data-mood=wink] .pm-er :is(.pm-w,.pm-p,.pm-lid) { opacity: 0; } [data-mood=wink] .pm-er .pm-shut { opacity: 1; } [data-mood=wink] .pm-bl { transform: translate(0,-8px) rotate(-6deg); }
[data-mood=sleep] :is(.pm-w,.pm-p,.pm-lid) { opacity: 0; } [data-mood=sleep] .pm-shut { opacity: 1; transform: scaleY(-1); transform-box: fill-box; transform-origin: 50% 50%; }
[data-mood=sleep] .m-sm { opacity: 1; } [data-mood=sleep] .pm-bl { transform: translate(0, 1px) rotate(-7deg); } [data-mood=sleep] .pm-brr { transform: translate(0, 1px) rotate(7deg); }
[data-mood=sleep] .pm-all { animation: pm-breathe 3.6s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
[data-mood=sleep] .pm-z { animation: pm-z 3.6s ease-out infinite; } [data-mood=sleep] .pm-z + .pm-z { animation-delay: 1.2s; }
@keyframes pm-breathe { 50% { transform: scale(1.02, .97); } }
@keyframes pm-z { 0% { opacity: 0; transform: translate(0, 8px); } 30%, 60% { opacity: 1; } 100% { opacity: 0; transform: translate(7px, -10px); } }
[data-mood=pause] :is(.pm-w,.pm-p,.pm-lid) { opacity: 0; } [data-mood=pause] .pm-shut { opacity: 1; transform: scaleY(-1); transform-box: fill-box; transform-origin: 50% 50%; } [data-mood=pause] .m-flat { opacity: 1; }
[data-mood=pause] .pm-bl { transform: translate(0,-2px); } [data-mood=pause] .pm-brr { transform: translate(0,-2px); }
[data-mood=salute] .m-smile { opacity: 1; } [data-mood=salute] .pm-lid { clip-path: inset(-2px -2px 84% -2px); } [data-mood=salute] .pm-hr { opacity: 1; transform: translate(103px, 23px) rotate(-42deg) scale(1.2); } [data-mood=salute] .pm-bl { transform: translate(0,-7px) rotate(-7deg); } [data-mood=salute] .pm-brr { transform: translate(0,-5px) rotate(5deg); }
[data-mood=look] .pm-lid { animation: pm-blink .2s .5s; }
@keyframes pm-blink { 50% { clip-path: inset(-2px -2px -2px -2px); } }
`;
  const PLATE_CSS = `
.in, .undo { --bg:#151A21; --ink:#FFFFFF; --sub:#B4BBC5; --line:#323A46; --red:#FF3B1F; --rim:#B81C08; --dark:#1C0502; --sig:#F5C518; --on:#0D1117; }
.light { --bg:#F3F4F1; --ink:#0D1117; --sub:#50565E; --line:#CBD0C9; }
.in *, .undo * { box-sizing: border-box; }
.in { position: absolute; inset: 0; display: flex; background: var(--bg); color: var(--ink); overflow: hidden; }
.in::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px var(--line); pointer-events: none; }
:host(:hover) .in::after { box-shadow: inset 0 0 0 2px var(--sig); }
.txt { display: flex; flex-direction: column; min-width: 0; gap: 4px; }
.t { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; font-weight: 800; letter-spacing: -.015em; line-height: 1.14; overflow-wrap: break-word; text-wrap: balance; }
.s { color: var(--sub); line-height: 1.35; text-wrap: balance; } .short { display: none; }
.b { display: inline-flex; align-items: center; align-self: flex-start; min-height: 34px; margin-top: 8px; padding: 6px 14px; border-radius: 7px; background: var(--sig); color: var(--on); font-size: 14px; font-weight: 700; line-height: 1.2; cursor: pointer; transition: transform .12s; }
.b:hover { background: #FFD84A; } .b:active { transform: scale(.96); }
.m { display: block; flex: none; pointer-events: none; } .m svg { display: block; width: 100%; height: 100%; overflow: visible; }
.in[data-face=big] { align-items: center; padding: 14px 18px 14px min(40cqw, 78cqh, 300px); }
[data-face=big] .m { position: absolute; left: min(-1.5cqw, -4px); bottom: calc(min(42cqw, 82cqh, 312px) * -.2); width: min(41cqw, 80cqh, 304px); height: min(41cqw, 80cqh, 304px); transform: rotate(-6deg); transition: transform .28s cubic-bezier(.3,1.5,.5,1); }
[data-face=big] .t { font-size: clamp(17px, min(7cqw, 12cqh), 30px); }
[data-face=big] .s { font-size: clamp(13px, 3.4cqw, 16px); }
:host(:hover) [data-face=big] .m { transform: translateY(-5%) rotate(-3deg); }
.in[data-face=small] { align-items: center; justify-content: center; gap: 16px; padding: 14px 18px; }
[data-face=small] .m { width: clamp(44px, 15cqw, 64px); height: clamp(44px, 15cqw, 64px); }
[data-face=small] .t { font-size: clamp(15px, min(5.6cqw, 10cqh), 22px); }
[data-face=small] .s { font-size: 13px; }
@container (max-aspect-ratio: 4/5) and (min-height: 190px) and (max-width: 460px) and (max-height: 900px) {
  .in[data-face=big] { align-items: flex-start; padding: 18px 16px; }
  .in[data-face=big] > .m { left: 6cqw; bottom: -14cqw; width: 88cqw; height: 88cqw; }
  .in > .txt > .t { font-size: clamp(16px, 10cqw, 26px) !important; }
}
@container (min-height: 901px) {
  .in.in { flex-direction: row; align-items: flex-start; justify-content: center; gap: 18px; padding: 110px 18px 0; }
  .in.in > .m { position: static; width: 96px; height: 96px; transform: none; }
}
@container (max-width: 279px) and (min-height: 130px) { .in[data-face=small] { flex-direction: column; align-items: flex-start; gap: 10px; } }
@container (max-width: 279px) and (min-height: 130px) and (max-height: 179px) { .in[data-face=small] { gap: 6px; padding: 10px 14px; } .in[data-face=small] > .m { width: 30px; height: 30px; } .in[data-face=small] > .txt > .t { font-size: 15px; -webkit-line-clamp: 2; } .in[data-face=small]:has(.b) > .m { display: none; } }
@container (max-height: 129px) {
  .in { flex-direction: row !important; align-items: center !important; justify-content: flex-start !important; gap: 12px; padding: 6px 14px !important; }
  .in > .m { position: static !important; width: min(52px, 62cqh) !important; height: min(52px, 62cqh) !important; transform: none !important; }
  .in > .txt > .t { font-size: 16px !important; -webkit-line-clamp: 1; }
  .in > .txt > .s { font-size: 13px !important; }
  .in > .txt { flex: 1; gap: 1px; }
  .in > .txt > .b { display: none; }
}
@container (max-height: 63px) {
  .in { gap: 9px !important; padding: 0 12px !important; }
  .in > .m { width: min(26px, 78cqh) !important; height: min(26px, 78cqh) !important; }
  .in > .txt { flex-direction: row !important; align-items: center; gap: 12px !important; }
  .in > .txt > .t { font-size: min(14px, 62cqh) !important; font-weight: 700; flex: 0 1 auto; }
  .in > .txt > .s { margin-left: auto; flex: none; font-size: min(13px, 56cqh) !important; white-space: nowrap; }
}
@container (max-height: 63px) and (max-width: 339px) { .in > .txt > .s { display: none; } }
@container (max-width: 119px) { .in.in > .txt { display: none; } .in.in { justify-content: center !important; align-items: center !important; padding: 0 !important; } .in.in > .m { position: static !important; transform: none !important; width: min(70cqw, 70cqh, 44px) !important; height: min(70cqw, 70cqh, 44px) !important; } }
@container (max-height: 63px) { .pm-gl, .pm-shine { display: none; } .pm-br { stroke-width: 9; } .pm-pup { stroke: #0B0506; stroke-width: 3; } }
.in[data-state=armed] { --bg: var(--sig); --ink: #0D1117; --sub: #3A3108; --line: transparent; }
:host .in[data-state=armed]::after { box-shadow: none; }
.fuse { display: none; position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #0D1117; transform-origin: 0 50%; }
.in[data-state=armed] .fuse { display: block; animation: pss-fuse 4s linear forwards; }
@keyframes pss-fuse { to { transform: scaleX(0); } }
.in[data-state=open] { animation: pss-clear .2s ease-out .06s both; }
.in[data-state=open] :is(.txt, .fuse) { visibility: hidden; }
.in[data-state=open]::after { display: none; }
.in[data-state=open] .m { animation: pss-duck .3s cubic-bezier(.5,0,.9,.4) .5s both; }
@keyframes pss-clear { from { background: var(--sig); } to { background: transparent; } }
@keyframes pss-duck { to { translate: 0 130%; opacity: 0; } }
.undo { position: absolute; inset: 0; display: flex; align-items: center; gap: 8px; padding: 0 14px 0 7px; border-radius: 9px; background: var(--bg); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; }
.undo .m { width: 27px; height: 27px; } .undo:hover { box-shadow: inset 0 0 0 2px var(--sig); }
.undo::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--red); transform-origin: 0 50%; animation: pss-fuse 5s linear forwards; }
.undo:hover::after { animation-play-state: paused; } .undo.said::after { display: none; }
.un { align-self: stretch; display: flex; align-items: center; margin: 0 -14px 0 4px; padding: 0 14px 0 12px; border-left: 1px solid var(--line); color: var(--sub); font-weight: 600; cursor: pointer; } .un:hover { color: var(--ink); background: var(--line); }
.undo.two { display: grid; grid-template-columns: 27px 1fr; grid-template-rows: 40px 40px; gap: 0 8px; padding-right: 14px; } .undo.two .un { grid-column: 1 / 3; margin: 0 -14px 0 -7px; padding: 0 14px 0 42px; border-left: 0; border-top: 1px solid var(--line); }
.in[data-face=none] { align-items: center; justify-content: center; text-align: center; padding: 14px 18px; } .in[data-face=none] .m { display: none; } .in[data-face=none] .b { align-self: center; }
.in[data-face=none] .t { font-size: clamp(15px, min(5.6cqw, 10cqh), 22px); } .in[data-face=none] .s { font-size: 13px; }
@container (max-height: 63px) { .in .txt .full { display: none; } .in .txt .short { display: block; } .in[data-face=none] .txt { justify-content: space-between; } }
@container (max-height: 63px) and (max-width: 339px) { .in .txt .short { display: none; } }
@container (max-width: 119px) { .in[data-face=none] .m { display: block; } }
@media (prefers-reduced-motion: reduce) { *, *::before { transition: none !important; } .pm-all, .pm-z, .pm-lid, .m { animation: none !important; } [data-mood=sleep] .pm-z { opacity: 1; } }
`;
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids); return e; };
  const EYES = [['pm-el', 41], ['pm-er', 79]];
  const hand = (cls) => s('g', { class: 'pm-h ' + cls }, s('path', { d: 'M14 4C16-8 12-18 3-19-4-20-10-15-11-7c-3-3-9-1-9 4 0 6 6 8 7 13C-11 18-5 21 2 20 10 19 13 12 14 4z' }), s('path', { class: 'pm-kn', d: 'M-2-17l0 9M6-17l0 9' }));

  /** The face of MUTE, drawn once and cloned. Moods: guard look worry cover happy wink sleep pause salute */
  let proto = null;
  function mute(mood) { proto = proto || draw(); const v = proto.cloneNode(true); v.dataset.mood = mood || 'guard'; return v; }
  function draw() {
    const eye = ([cls, x]) => s('g', { class: 'pm-eye ' + cls, style: '--ex:' + x + 'px' },
      s('ellipse', { class: 'pm-w', cx: x, cy: 51, rx: 14, ry: 16 }),
      s('g', { class: 'pm-p' }, s('ellipse', { class: 'pm-pup', cx: x, cy: 51, rx: 7.2, ry: 8.4 }), s('circle', { class: 'pm-gl', cx: x + 2.4, cy: 47.6, r: 2.1 })),
      s('ellipse', { class: 'pm-lid', cx: x, cy: 51, rx: 14, ry: 16 }),
      s('path', { class: 'pm-shut', d: `M${x - 11} 54q11 -11 22 0` }));
    const svg = s('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true', focusable: 'false', 'data-mood': 'guard' },
      s('g', { class: 'pm-all' },
        s('path', { class: 'pm-body', d: 'M36 4h48l32 32v48l-32 32H36L4 84V36z' }),
        s('path', { class: 'pm-face', d: 'M40 13h40l27 27v40l-27 27H40L13 80V40z' }),
        s('path', { class: 'pm-shine', d: 'M40 13h40l3.4 3.4H41.400L16.400 41.400V83.400L13 80V40z' }),
        ...EYES.map(eye),
        s('path', { class: 'pm-br pm-bl', d: 'M29 29h23' }), s('path', { class: 'pm-br pm-brr', d: 'M68 29h23' }),
        s('g', { class: 'pm-mo' },
          s('path', { class: 'm-flat', d: 'M44 85h32' }), s('path', { class: 'm-skew', d: 'M45 87q17 2 31 -6' }),
          s('ellipse', { class: 'm-o f', cx: 60, cy: 87, rx: 8, ry: 9.5 }), s('path', { class: 'm-wave', d: 'M42 87q6 -7 12 0t12 0t12 0' }),
          s('path', { class: 'm-smile f', d: 'M41 79q19 5 38 0q-3 20 -19 20t-19 -20z' }), s('path', { class: 'm-sm', d: 'M52 86q8 5 16 0' })),
        hand('pm-hl'), hand('pm-hr')),
      s('path', { class: 'pm-z', d: 'M98 8h10l-9 11h10' }), s('path', { class: 'pm-z', d: 'M110 -8h8l-7 9h8' }));
    return svg;
  }
  const h = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text != null) e.textContent = text; return e; };
  const sheets = new Map();
  /** One shared stylesheet; where the browser does not let a page script share one (Firefox), a <style> per root. */
  function dress(root, css) {
    try {
      let s = sheets.get(css);
      if (!s) { s = new CSSStyleSheet(); s.replaceSync(css); sheets.set(css, s); }
      root.adoptedStyleSheets = [s];
      if (root.adoptedStyleSheets.length === 1) return;
    } catch (e) { /* not allowed here: the <style> below */ }
    const st = document.createElement('style'); st.textContent = css; root.prepend(st);
  }
  const BASE = ':host { all: initial !important; box-sizing: border-box !important; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif !important; -webkit-font-smoothing: antialiased; ';
  const HOST = BASE + 'position: absolute !important; inset: var(--i) !important; height: var(--h) !important; display: var(--pss-live, none) !important; z-index: 2147483001 !important; container-type: size !important; overflow: hidden !important; cursor: pointer !important; pointer-events: auto !important; user-select: none !important; -webkit-user-select: none !important; }\n:host([data-open]) { pointer-events: none !important; overflow: visible !important; }\n';
  const PILL = BASE + 'position: absolute !important; right: 10px !important; top: var(--t) !important; bottom: var(--b) !important; display: var(--pss-live, none) !important; z-index: 2147483001 !important; height: var(--ph, 40px) !important; cursor: pointer !important; border-radius: 9px !important; box-shadow: 0 4px 14px rgba(0,0,0,.3) !important; animation: pss-up .22s cubic-bezier(.3,1.4,.5,1) both !important; }\n:host .undo { position: relative; height: 100%; }\n@keyframes pss-up { from { translate: 0 12px; opacity: 0; } }\n@media (prefers-reduced-motion: reduce) { :host { animation: none !important; } }\n';

  // --pss-live comes from shield.css, only inside a covered block: the extension is removed and its styles go — the plates go with them.
  const NO_KIDS = /^(IMG|VIDEO|AUDIO|CANVAS|IFRAME|INPUT|TEXTAREA|SELECT|OBJECT|EMBED|BR|HR)$/;
  const plates = new Map();        // covered element → { host, inn, svg, ... }; blocks the site removed are dropped in mount()
  let batch = new Set();           // blocks being covered right now (their plates are not in the map yet)
  const bigs = new Map();          // element with a big face → its place on the page: one big face per screen, the rest are quiet

  /** Light or dark place: the first solid background upwards, else the page's color-scheme. */
  function themeOf(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const c = getComputedStyle(p).backgroundColor.match(/[\d.]+/g);
      if (!c || c.length < 3 || (c.length > 3 && +c[3] < .5)) continue;
      return (.299 * c[0] + .587 * c[1] + .114 * c[2]) > 140 ? 'light' : 'dark';
    }
    return /^dark/.test(getComputedStyle(document.documentElement).colorScheme) ? 'dark' : 'light';
  }
  function faceSize(el, r) {
    const y = r.top + scrollY;
    if (r.height < 130 || r.width < 150) return 'small';
    for (const [b, top] of bigs) {
      if (!b.isConnected || !(plates.has(b) || batch.has(b))) bigs.delete(b);
      else if (b !== el && Math.abs(top - y) < innerHeight * .9) return 'small';
    }
    bigs.set(el, y); return 'big';
  }
  const can = (el) => el.nodeType === 1 && el.namespaceURI === 'http://www.w3.org/1999/xhtml' && !NO_KIDS.test(el.tagName);
  /** Where a child is really drawn: a component with its own shadow root shows only what is inside that root. */
  const nest = (el) => el.shadowRoot || el;

  /** Our element with its own shadow root; null if the page has taken the name for itself (the plain cover stays then). */
  function make(name) {
    try { const e = document.createElement(name); e.className = 'pss-ui'; e.attachShadow({ mode: 'open' }); return e; } catch (e) { return null; }
  }
  /** Plates left on the page by a copy of the extension that is gone (an update): nobody answers their clicks any more. */
  function sweep() {
    const own = new Set(Array.from(plates.values(), (P) => P.host)); const roots = [document];
    for (const e of document.querySelectorAll('.pss-veil, .pss-fold, .pss-leaving')) if (e.shadowRoot) roots.push(e.shadowRoot);
    for (const r of roots) for (const e of r.querySelectorAll('pss-plate, pss-undo')) if (!own.has(e)) e.remove();
  }
  /** The block no longer holds a plate or a button. A tile the site places itself (pss-pos) keeps its place until this moment. */
  const left = (el) => { el.classList.remove('pss-leaving'); if (!el.classList.contains('pss-veil')) el.classList.remove('pss-pos'); };

  /** Covers many blocks at once: all reading first, then all drawing, then one check that every plate is really visible.
   *  jobs: [{ el, rect, o }], o: { title, full, short, seen, sure, sureS, again, face } — ready texts. */
  function mount(jobs) {
    for (const el of Array.from(plates.keys())) if (!el.isConnected) drop(el);      // the site took the block away; if it brings it back, a new plate is drawn
    const todo = jobs.filter((j) => can(j.el) && !plates.has(j.el));
    batch = new Set(todo.map((j) => j.el));
    for (const j of todo) {
      const st = getComputedStyle(j.el);
      j.theme = themeOf(j.el); j.top = j.el.clientTop; j.left = j.el.clientLeft;
      j.radius = Math.min(20, Math.max(8, parseFloat(st.borderTopLeftRadius) || 0));
      j.face = j.o.face === false ? 'none' : faceSize(j.el, j.rect);
    }
    for (const j of todo) {
      const { el, o } = j;
      const host = make('pss-plate'); if (!host) continue; const root = host.shadowRoot;
      const inn = h('in' + (j.theme === 'light' ? ' light' : '')); inn.dataset.face = j.face; inn.dataset.state = 'closed'; inn.style.borderRadius = j.radius + 'px';
      const m = h('m'); const svg = mute('guard'); m.append(svg);
      const tx = h('txt'); const ti = h('t', o.title); const full = h('s full', o.full); const short = h('s short', o.short); tx.append(ti, full, short);
      const btn = o.seen ? h('b', o.seen) : null; if (btn) tx.append(btn);
      inn.append(m, tx, h('fuse')); root.append(inn); dress(root, HOST + FACE_CSS + PLATE_CSS);
      host.style.setProperty('--i', `${-j.top}px ${-j.left}px`); host.style.setProperty('--h', 'auto');   // variables: the !important rules inside win over inline styles
      const P = { el, host, inn, svg, ti, full, short, btn, o };
      host.addEventListener('pointerenter', () => { P.over = true; if (inn.dataset.state === 'closed') svg.dataset.mood = 'look'; });
      host.addEventListener('pointerleave', () => { P.over = false; if (inn.dataset.state === 'closed') svg.dataset.mood = 'guard'; svg.style.removeProperty('--px'); svg.style.removeProperty('--py'); });
      host.addEventListener('pointermove', (e) => {        // the eyes follow the pointer: only on the plate under it
        if (inn.dataset.state === 'open') return;
        const r = svg.getBoundingClientRect(); const x = e.clientX - (r.left + r.width / 2); const y = e.clientY - (r.top + r.height * .43); const d = Math.hypot(x, y) || 1; const k = Math.min(1, d / 60);
        svg.style.setProperty('--px', (x / d * k).toFixed(2)); svg.style.setProperty('--py', (y / d * k).toFixed(2));
      });
      plates.set(el, P); nest(el).append(host);
    }
    batch = new Set();
    for (const j of todo) { const P = plates.get(j.el); if (P && j.rect.width > 0 && !P.host.getBoundingClientRect().width) drop(j.el); }   // not drawn there: the plain cover stays
  }
  /** The site switched between light and dark (or its styles arrived late): the plates follow. */
  function retheme() {
    const list = Array.from(plates.values()).filter((P) => P.host.isConnected); const th = list.map((P) => themeOf(P.el));
    list.forEach((P, i) => P.inn.classList.toggle('light', th[i] === 'light'));
  }
  function drop(el) { const P = plates.get(el); if (!P) return; plates.delete(el); bigs.delete(el); P.host.remove(); }
  function state(el, armed) {
    const P = plates.get(el); if (!P || P.inn.dataset.state === 'open') return;
    P.inn.dataset.state = armed ? 'armed' : 'closed'; P.svg.dataset.mood = armed ? 'worry' : (P.over ? 'look' : 'guard');
    P.ti.textContent = armed ? P.o.sure : P.o.title; P.full.textContent = armed ? P.o.sureS : P.o.full; P.short.textContent = armed ? P.o.again : P.o.short;
    if (P.btn) P.btn.style.display = armed ? 'none' : '';
  }
  /** The block is already shown; MUTE covers his own eyes and leaves. The class keeps the block a place for the plate. */
  function open(el, mood) {
    const P = plates.get(el); if (!P) return false;
    const box = P.host.getBoundingClientRect();
    plates.delete(el); bigs.delete(el);
    P.host.style.setProperty('--i', P.host.style.getPropertyValue('--i').split(' ').slice(0, 2).join(' ') + ' auto'); P.host.style.setProperty('--h', box.height + 'px');   // folded comments grow when opened
    P.host.setAttribute('data-open', ''); P.inn.dataset.state = 'open'; P.svg.dataset.mood = mood || 'cover';
    el.classList.add('pss-leaving');
    setTimeout(() => { P.host.remove(); if (!pills.has(el)) left(el); }, 820);
    return true;
  }
  /** "Hide again" for five seconds after opening. */
  const pills = new WeakMap();
  function undo(el, text, top, onBack, notText, onNot) {
    if (!can(el)) return;
    noUndo(el);
    const r = el.getBoundingClientRect(); if (r.width < 150 || r.height < 44) return;
    const host = make('pss-undo'); if (!host) return; const root = host.shadowRoot;
    const b = h('undo' + (themeOf(el) === 'light' ? ' light' : '')); const m = h('m'); m.append(mute('pause')); b.append(m, h('ut', text)); if (notText) b.append(h('un', notText)); root.append(b);
    dress(root, PILL + FACE_CSS + PLATE_CSS);
    const up = top || r.height < 64;
    host.style.setProperty('--t', up ? (r.height < 64 ? Math.round(r.height / 2 - 20) : 10) + 'px' : 'auto'); host.style.setProperty('--b', up ? 'auto' : '10px');
    const p = { host, b, onBack, onNot, timer: setTimeout(() => {
      if (!el.isConnected) { pills.delete(el); return; }
      nest(el).append(host);
      if (notText && b.scrollWidth > r.width - 20) { if (r.height >= 110) { host.style.setProperty('--ph', '80px'); b.classList.add('two'); } else b.querySelector('.un').remove(); }   // a narrow card: one under the other
    }, 700) };
    b.addEventListener('animationend', (e) => { if (e.animationName === 'pss-fuse') noUndo(el); });
    el.classList.add('pss-leaving'); pills.set(el, p);
  }
  function noUndo(el) { const p = pills.get(el); if (!p) return; clearTimeout(p.timer); pills.delete(el); p.host.remove(); left(el); }
  function back(el) { const p = pills.get(el); if (!p || p.said) return; noUndo(el); p.onBack(); }
  /** "Not a spoiler": MUTE says he got it, then the button leaves. */
  function notSpoiler(el, said) {
    const p = pills.get(el); if (!p || p.said) return;
    p.said = true; p.onNot(); p.b.querySelector('svg').dataset.mood = 'happy'; p.b.querySelector('.ut').textContent = said; p.b.querySelector('.un').remove();
    p.b.classList.remove('two'); p.b.classList.add('said'); p.host.style.setProperty('--ph', '40px'); setTimeout(() => noUndo(el), 1800);
  }
  g.SS_PLATE = { themeOf, retheme, mount, drop, sweep, pillOf: (el) => (pills.get(el) || {}).host || null, state, open, undo, noUndo, back, notSpoiler, mute, dress, FACE_CSS, has: (el) => plates.has(el), hostOf: (el) => (plates.get(el) || {}).host || null };
})(typeof globalThis !== 'undefined' ? globalThis : this);
