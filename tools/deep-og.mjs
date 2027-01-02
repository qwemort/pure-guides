#!/usr/bin/env node
// Картинка для ссылок (1200×630) к глубокой странице: заголовок из data/deep/<slug>/en.html (@og) и настоящая карта выдачи из test.json.
//   python3 site/build.py && node tools/deep-og.mjs harry-potter-hbo-series   → img/deep/<slug>.png (сборка сама подставит её в og:image)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const slug = process.argv[2];
let pw; try { pw = await import('playwright'); } catch { pw = createRequire('/opt/npm-tools/node_modules/')('playwright'); }
const raw = fs.readFileSync(path.join(R, 'data/deep', slug, 'en.html'), 'utf8'); const T = JSON.parse(fs.readFileSync(path.join(R, 'data/deep', slug, 'test.json'), 'utf8'));
const og = (raw.match(/^<!-- @og -->\n(.+)$/m) || [])[1]; if (!og) throw new Error('нет строки @og');
const font = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(R, 'fonts', f)).toString('base64')}`;
const C = { t: ' t', b: ' b', o: ' o', '.': '' };
const rows = Object.entries(T.map).map(([q, m]) => `<p>${q}</p><div class="r">${m.split(' ').map((x) => `<i class="${x[0]}${C[x[1]]}"></i>`).join('')}</div>`).join('');
const day = new Date(T.checked + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const html = `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Anton;src:url(${font('anton-latin-400-normal.woff2')})}@font-face{font-family:JB;src:url(${font('jetbrains-mono-latin-400-normal.woff2')})}
@font-face{font-family:Inter;font-weight:600;src:url(${font('inter-latin-600-normal.woff2')})}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#0D1117;color:#F0F0F0;padding:48px 56px;display:flex;flex-direction:column;justify-content:space-between}
h1{font:400 82px/1.04 Anton;text-transform:uppercase}h1 em{font-style:normal;color:#6FB8FF}p{font:20px/1 JB;color:#8B949E;margin:0 0 9px}.r{display:flex;gap:5px;margin:0 0 20px}.r:last-child{margin:0}
i{display:block;height:34px;width:38px;border-radius:3px;background:#30363D}i.s{width:13px}i.t{background:#F5C518}i.b{background:none;border:3px solid #F5C518}i.o{background:#6FB8FF}
footer{display:flex;align-items:center;justify-content:space-between;font:600 22px/1 Inter;color:#F0F0F0}footer b{font:400 34px/1 Anton;background:#F5C518;color:#0D1117;padding:5px 12px 4px;border-radius:3px;margin-right:12px}footer span{display:flex;align-items:center}footer small{font:20px/1 JB;color:#8B949E}</style>
<h1>${og}</h1><div>${rows}</div><footer><span><b>MUTE</b>mutespoilers.com</span><small>${T.results.n} search results, ${day}. Yellow = spoiler</small></footer>`;
const b = await pw.chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } }); await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
const over = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]); fs.mkdirSync(path.join(R, 'img/deep'), { recursive: true });
const out = path.join(R, 'img/deep', slug + '.png'); await p.screenshot({ path: out }); await b.close(); console.log(out, over, Math.round(fs.statSync(out).size / 1024) + ' КБ');
