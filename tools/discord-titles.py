"""Данные для Discord-бота без полной сборки сайта (для tools/discord-sync.mjs): python3 tools/discord-titles.py out.json"""
import json, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'site'))
import exports  # noqa: E402
titles = [json.loads(p.read_text(encoding='utf-8')) for p in sorted((R / 'data/titles').glob('*.json'))]
vocab = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']['en']
out = exports.discord_titles(titles, vocab)
Path(sys.argv[1]).write_text(json.dumps(out, ensure_ascii=False), encoding='utf-8')
print(f'тайтлов для бота: {len(out)}')
