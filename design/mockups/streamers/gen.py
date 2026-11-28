# Макеты /streamers/ (п. 5 SITE-PLAN, 28.11.2026). 4 варианта на реальных данных GTA 6 (12 имён в списке, отбой 10.12 по прогнозу).
# python3 design/mockups/streamers/gen.py  -> dist/_mock/streamers/{a,b,c,d}.html (для скринов, рядом с style.css)
import re
from pathlib import Path
R = Path(__file__).resolve().parents[3]
idx = (R / 'dist/index.html').read_text()
HEAD = re.search(r'<header[\s\S]*?</header>', idx).group(0)
FOOT = re.search(r'<footer[\s\S]*?</footer>', idx).group(0)
OUT = R / 'dist/_mock/streamers'
OUT.mkdir(parents=True, exist_ok=True)

CSS = r'''
.st{--font-display:Archivo,"Arial Narrow",sans-serif;max-width:1180px;margin:0 auto;padding:24px 24px 64px}
.st h1{font:700 clamp(30px,4vw,46px)/1.05 var(--font-display);margin:8px 0 10px;letter-spacing:-.01em}
.st .lede{font-size:18px;color:var(--muted);margin:0 0 24px;max-width:640px}
.mono{font:600 12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:10px;border:0;background:var(--signal);color:var(--on-signal);font:700 15px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.btn.ghost{background:transparent;border:1px solid var(--line);color:var(--text)}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip2{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);font:600 14px/40px system-ui,sans-serif;color:var(--text);white-space:nowrap}
.chip2.on{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
.chip2 i{font-style:normal;display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--signal);margin-right:6px}
.seg{display:inline-flex;background:var(--code);border-radius:10px;padding:3px}
.seg b{padding:9px 14px;border-radius:8px;font:600 14px/1 system-ui,sans-serif;color:var(--muted)}
.seg b.on{background:var(--card);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.bar{display:inline-block;height:.9em;border-radius:4px;background:var(--accent);vertical-align:-1px}
.plat{display:grid;grid-template-columns:repeat(5,1fr);gap:12px}
.pl{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:10px}
.pl .h3{margin:0;font:700 18px/1.1 var(--font-display)}
.pl p{margin:0;font-size:14px;color:var(--muted)}
.pl .btn{margin-top:auto}
.badge{white-space:nowrap;display:inline-flex;align-items:center;gap:10px;background:rgba(20,22,25,.86);color:#F4F5F3;border-radius:10px;padding:9px 14px;font:600 14px/1 system-ui,sans-serif}
.badge .bar{background:#F6D860;width:22px}
.badge small{font:600 11px/1 ui-monospace,monospace;opacity:.75}
.peak{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border-radius:12px;overflow:hidden;border:1px solid var(--line)}
.peak div{padding:12px 14px;background:var(--card);border-right:1px solid var(--line)}
.peak div:last-child{border-right:0}
.peak div.now{background:var(--signal);color:var(--on-signal)}
.peak b{display:block;font:700 16px/1.2 var(--font-display)}
.peak span{font-size:13px}
.pin{background:var(--code);border-radius:10px;padding:12px 14px;font:14px/1.5 ui-monospace,monospace}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.split{display:grid;grid-template-columns:1.35fr 1fr;gap:20px;align-items:start}
.lbl{font:700 14px/1 system-ui,sans-serif;margin:0 0 10px}
.muted{color:var(--muted)}
.btn:focus-visible,.chip2:focus-visible,.cp:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(max-width:760px){.plat{grid-template-columns:1fr 1fr}.split{grid-template-columns:1fr!important}.sthero>div:first-child{order:2}.peak{grid-template-columns:1fr 1fr}.peak div:nth-child(2){border-right:0}.peak div:nth-child(-n+2){border-bottom:1px solid var(--line)}.st{padding:16px 16px 48px}}
'''

def page(name, body, extra=''):
    (OUT / f'{name}.html').write_text(f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spoiler filters for streamers and mods | mutespoilers</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/ms.css"><style>{CSS}{extra}</style></head>
<body>{HEAD}<main class="st">{body}</main>{FOOT}</body></html>''')

TITLES = '<span class="chip2 on"><i></i>GTA 6</span><span class="chip2"><i></i>Blade Runner 2099</span><span class="chip2">Professor Layton</span><span class="chip2">Dune: Part Three</span><span class="chip2">Avengers: Doomsday</span><span class="chip2 muted">All titles</span>'
PLATS = [('Twitch', 'Blocked Terms'), ('Kick', 'Banned words'), ('YouTube', 'Blocked words'), ('Discord', 'AutoMod'), ('Reddit', 'AutoModerator')]
PEAK = '''<div class="peak"><div><span class="mono">NOV 5</span><b>Whispers</b><span>early clips, leaks</span></div><div><span class="mono">NOV 19</span><b>Launch</b><span>everyone is playing</span></div><div class="now"><span class="mono">NOW · NOV 27</span><b>Chat is worst</b><span>endings get posted</span></div><div><span class="mono">DEC 10</span><b>All clear</b><span>filter can go off</span></div></div>'''
MODE = '<div class="seg"><b class="on">Spoilers only</b><b>Every mention</b></div>'
PIN = '<div class="pin">No spoilers in chat. Story talk = timeout. Filter by mutespoilers.com</div>'
BADGE = '<span class="badge"><span class="bar"></span>Spoiler-free chat <small>mutespoilers.com</small></span>'

# A. Пульт: выбрал тайтл → площадки с кнопкой → пик → закреп и плашка
page('a', f'''
<p class="mono">FOR STREAMERS AND MODS</p>
<h1>Keep your chat spoiler-free tonight.</h1>
<p class="lede">Pick what you stream, copy one filter, paste it. No sign-up. The list is never shown here, because the list itself is a spoiler.</p>
<p class="lbl">What are you streaming?</p><div class="chips">{TITLES}</div>
<div style="margin:24px 0 12px" class="row"><p class="lbl" style="margin:0">GTA 6 filter</p><span class="mono">12 NAMES + SPOILER WORDS · UPDATED NOV 28</span><span style="margin-left:auto">{MODE}</span></div>
<div class="plat">{''.join(f'<div class="pl"><h2 class="h3">{p}</h2><p>{s}</p><button class="btn">Copy filter</button></div>' for p, s in PLATS)}</div>
<p class="lbl" style="margin:28px 0 10px">When chat gets dangerous</p>{PEAK}
<div class="split" style="margin-top:24px"><div class="card"><p class="lbl">Pin this in chat</p>{PIN}<div class="row" style="margin-top:12px"><button class="btn ghost">Copy</button></div></div>
<div class="card"><p class="lbl">Show it on stream</p><div style="background:#2A2D32;border-radius:10px;padding:28px 18px;display:flex;justify-content:flex-end">{BADGE}</div><p class="muted" style="font-size:14px;margin:10px 0 0">OBS: add Browser Source, paste the link. Optional.</p><button class="btn ghost" style="margin-top:10px">Copy OBS link</button></div></div>
''')

# B. «Отправь модам»: одна ссылка сверху, дальше 3 шага
page('b', f'''
<p class="mono">FOR STREAMERS AND MODS</p>
<h1>Send one link to your mods.<br>They handle the rest.</h1>
<div class="card" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:20px 0 28px;border-color:var(--accent)"><span class="mono">YOUR LINK</span><code style="font:16px ui-monospace,monospace;flex:1;min-width:220px">mutespoilers.com/streamers/gta-6/</code><button class="btn">Copy link for mods</button></div>
<div class="row" style="margin-bottom:14px"><p class="lbl" style="margin:0">Streaming something else?</p></div><div class="chips" style="margin-bottom:32px">{TITLES}</div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px" class="steps">
<div class="card"><p class="mono">STEP 1 · 30 SEC</p><h2 style="font:700 22px/1.1 var(--font-display);margin:8px 0 12px">Paste the filter</h2>{MODE}<div class="chips" style="margin-top:14px">{''.join(f'<button class="chip2">{p}</button>' for p, _ in PLATS)}</div><p class="muted" style="font-size:14px">Each copies the right format. 12 names + spoiler words, updated Nov 28.</p></div>
<div class="card"><p class="mono">STEP 2 · 10 SEC</p><h2 style="font:700 22px/1.1 var(--font-display);margin:8px 0 12px">Pin the rule</h2>{PIN}<button class="btn ghost" style="margin-top:12px">Copy</button></div>
<div class="card"><p class="mono">STEP 3 · OPTIONAL</p><h2 style="font:700 22px/1.1 var(--font-display);margin:8px 0 12px">Show viewers</h2><div style="background:#2A2D32;border-radius:10px;padding:22px 14px">{BADGE}</div><button class="btn ghost" style="margin-top:12px">Copy OBS link</button></div></div>
<p class="lbl" style="margin:32px 0 10px">Keep it on until Dec 10</p>{PEAK}
''', '.steps{}@media(max-width:760px){.steps{grid-template-columns:1fr!important}}')

# C. «Экран стрима»: демо — чат, где спойлеры закрыты графитом, плашка в углу; справа пульт
chat = [('kxng_w', 'W stream bro'), ('dvd2003', None), ('lilmoe', 'which mission is this'), ('zz_top', None), ('rayy', 'LMAOOO the car'), ('n0va', 'first time playing?'), ('spoilr99', None), ('pat', 'chat is so clean today'), ('mika_', None), ('jojo', 'bro drive faster'), ('t1lt', 'what car is that'), ('xenon', None), ('ash', 'W mods')]
lines = ''.join(f'<li><b>{u}</b> ' + (f'{m}' if m else '<span class="bar" style="width:%dpx"></span> <span class="mono" style="color:#9aa">filtered</span>' % (90 + 37 * i % 80)) + '</li>' for i, (u, m) in enumerate(chat))
page('c', f'''
<div class="split sthero" style="grid-template-columns:1.25fr 1fr;gap:28px">
<div><div class="scr"><div class="game"><span class="mono" style="color:#cfd3cd">YOUR STREAM</span><div style="position:absolute;right:14px;bottom:14px">{BADGE}</div></div><ul class="chat">{lines}</ul></div>
<p class="muted" style="font-size:14px;margin:10px 2px 0">What your chat looks like with the filter on. Spoilers never reach the screen.</p></div>
<div><p class="mono">FOR STREAMERS AND MODS</p><h1>Your chat. Zero spoilers.</h1>
<p class="lede" style="font-size:17px">Copy one filter for the game you stream. The list stays hidden here: it is a spoiler itself.</p>
<div class="chips" style="margin-bottom:18px">{TITLES}</div>
<div class="card"><div class="row" style="justify-content:space-between"><b>GTA 6</b><span class="mono">12 NAMES · NOV 28</span></div><div style="margin:14px 0">{MODE}</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">{''.join(f'<button class="btn{" ghost" if i else ""}">{p}</button>' for i, (p, _) in enumerate(PLATS))}<button class="btn ghost">Pin text</button></div>
<p style="margin:16px 0 0;font-size:15px"><span class="bar" style="width:10px;background:var(--signal)"></span> Chat is worst now. Keep it on until <b>Dec 10</b>.</p></div>
<p style="margin:16px 0 0"><a href="#">Add the badge to OBS</a> · <a href="#">Send to my mods</a></p></div></div>
''', '.scr{background:#1E2024;border-radius:16px;overflow:hidden;display:grid;grid-template-columns:1.5fr 1fr;min-height:430px}.game{position:relative;background:linear-gradient(160deg,#3A3E45,#24272b);padding:14px}.chat{list-style:none;margin:0;padding:14px;display:flex;flex-direction:column;gap:11px;font:14px/1.35 system-ui,sans-serif;color:#E8EAE6;background:#17191C}.chat b{color:#F6D860;font-weight:700}.chat .bar{background:#4a4f57}@media(max-width:760px){.scr{grid-template-columns:1fr;min-height:0}.game{min-height:180px}}')


# E. C + A (Антон 28.11: «А и С ахуенные»): первый экран C, ниже из A пик опасности, закреп и плашка
cbody = open(OUT / 'c.html').read().split('<main class="st">')[1].split('</main>')[0]
cbody = cbody.replace('<a href="#">Add the badge to OBS</a> · <a href="#">Send to my mods</a>', '<a href="#">Send this page to my mods</a>')
page('e', cbody + f"""
<p class="lbl" style="margin:40px 0 10px">When chat gets dangerous</p>{PEAK}
<div class="split" style="margin-top:24px;grid-template-columns:1fr 1fr"><div class="card"><p class="lbl">Pin this in chat</p>{PIN}<div class="row" style="margin-top:12px"><button class="btn ghost">Copy</button></div></div>
<div class="card"><p class="lbl">Show it on stream</p><div style="background:#2A2D32;border-radius:10px;padding:28px 18px;display:flex;justify-content:flex-end">{BADGE}</div><p class="muted" style="font-size:14px;margin:10px 0 0">OBS: add Browser Source, paste the link. Optional.</p><button class="btn ghost" style="margin-top:10px">Copy OBS link</button></div></div>
""", open(OUT / 'c.html').read().split('<style>')[1].split('</style>')[0].replace(CSS, ''))


# F. Чистый C без пустот (Антон 28.11: «гибрид не надо, заполнить пустоту»): под экраном стрима — шкала опасности, под пультом — плашка OBS
peak_s = """<div class="pk"><div><span class="mono">NOV 5</span><b>Whispers</b></div><div><span class="mono">NOV 19</span><b>Launch</b></div><div class="now"><span class="mono">NOW</span><b>Chat is worst</b></div><div><span class="mono">DEC 10</span><b>All clear</b></div></div>"""
page('f', f"""
<div class="split sthero" style="grid-template-columns:1.25fr 1fr;gap:28px;align-items:stretch">
<div class="col fcol"><div class="scr"><div class="game"><span class="live">LIVE</span> <span class="mono" style="color:#cfd3cd">YOUR STREAM · GTA 6</span><div style="position:absolute;right:14px;bottom:14px">{BADGE}</div></div><ul class="chat">{lines}</ul></div>
<p class="lbl" style="margin:22px 0 10px">When GTA 6 chat gets dangerous</p>{peak_s}</div>
<div class="col"><p class="mono">FOR STREAMERS AND MODS</p><h1>Your chat. Zero spoilers.</h1>
<p class="lede" style="font-size:17px">Copy one filter for the game you stream. The list stays hidden here: it is a spoiler itself.</p>
<div class="chips" style="margin-bottom:18px">{TITLES}</div>
<div class="card"><div class="row" style="justify-content:space-between"><b>GTA 6</b><span class="mono">12 NAMES · NOV 28</span></div><div style="margin:14px 0">{MODE}</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">{''.join(f'<button class="btn{" ghost" if i else ""}">{p}</button>' for i, (p, _) in enumerate(PLATS))}<button class="btn ghost">Pin text</button></div>
<p style="margin:16px 0 0;font-size:15px"><span class="bar" style="width:10px;background:var(--signal)"></span> Chat is worst now. Keep it on until <b>Dec 10</b>.</p></div>
<div class="card row" style="margin-top:12px;justify-content:space-between;padding:14px 16px"><div><b>Badge for OBS</b><br><span class="muted" style="font-size:14px">Optional. Viewers see the chat is clean.</span></div><button class="btn ghost">Copy link</button></div>
<p style="margin:14px 0 0"><a href="#">Send this page to my mods</a></p></div></div>
""", open(OUT / 'c.html').read().split('<style>')[1].split('</style>')[0].replace(CSS, '') + '.fcol{display:flex;flex-direction:column}.fcol .scr{flex:1}.live{display:inline-block;background:#F6D860;color:#2A2D32;font:700 11px/1 ui-monospace,monospace;padding:4px 7px;border-radius:5px;margin-right:6px}.pk{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)}.pk div{padding:12px 14px;border-right:1px solid var(--line)}.pk div:last-child{border-right:0}.pk .now{background:var(--signal);color:var(--on-signal)}.pk b{display:block;font:700 16px/1.2 var(--font-display);margin-top:4px}@media(max-width:760px){.pk{grid-template-columns:1fr 1fr}.pk div:nth-child(2){border-right:0}.pk div:nth-child(-n+2){border-bottom:1px solid var(--line)}}')

# D. Табло недели: строки = опасные тайтлы, колонки = площадки (для модов многих каналов)
rows = [('GTA 6', 'Game', 'now', 'Chat is worst', 'Dec 10', 12), ('Blade Runner 2099', 'TV', 'now', 'Leaking', 'Dec 16', None), ('Professor Layton', 'Game', 'soon', 'From Dec 7', 'Dec 31', 6), ('Dune: Part Three', 'Movie', 'soon', 'From Dec 15', 'Jan 8', None), ('Avengers: Doomsday', 'Movie', 'soon', 'From Dec 14', 'Jan 8', 11)]
tr = ''.join(f'<tr><th scope="row"><b>{n}</b><span class="mono">{k.upper()}{f" · {c} NAMES" if c else ""}</span></th><td><span class="lvl {s}">{l}</span></td><td>{a}</td>' + ''.join('<td><button class="cp">Copy</button></td>' for _ in PLATS) + '</tr>' for n, k, s, l, a, c in rows)
page('d', f'''
<p class="mono">FOR STREAMERS AND MODS</p>
<h1>Spoiler filters for this week's chats.</h1>
<div class="row" style="margin:0 0 20px"><p class="lede" style="margin:0">One click per platform. Lists stay hidden: they are spoilers.</p><span style="margin-left:auto">{MODE}</span></div>
<div class="card" style="padding:0;overflow-x:auto"><table class="bd"><thead><tr><th>Title</th><th>Chat danger</th><th>All clear</th>{''.join(f'<th>{p}</th>' for p, _ in PLATS)}</tr></thead><tbody>{tr}</tbody></table></div>
<div class="split" style="margin-top:24px;grid-template-columns:1fr 1fr"><div class="card"><p class="lbl">Pin this in chat</p>{PIN}<button class="btn ghost" style="margin-top:12px">Copy</button></div>
<div class="card row" style="justify-content:space-between"><div><p class="lbl">Badge for OBS</p><p class="muted" style="margin:0;font-size:14px">Optional. Shows viewers the chat is clean.</p></div><div style="background:#2A2D32;border-radius:10px;padding:16px">{BADGE}</div></div></div>
''', '.bd{width:100%;border-collapse:collapse;font-size:15px;min-width:900px}.bd th,.bd td{padding:14px 12px;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}.bd thead th{font:600 12px/1 ui-monospace,monospace;color:var(--muted);text-transform:none}.bd tbody th b{display:block;font:700 16px/1.2 var(--font-display)}.bd tbody tr:last-child>*{border-bottom:0}.lvl{font-weight:700}.lvl.now::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--signal);margin-right:8px}.cp{min-height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);font:600 13px system-ui;cursor:pointer}tbody tr:first-child .cp{background:var(--signal);border-color:var(--signal)}')
print('ok', sorted(p.name for p in OUT.iterdir()))
