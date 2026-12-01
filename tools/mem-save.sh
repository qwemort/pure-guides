#!/usr/bin/env bash
# Записать файл памяти в ветку intel-memory (не сайт). Несколько роботов пишут туда одновременно —
# поэтому каждый раз берём свежую ветку и повторяем до 5 раз (28.11: роботы столкнулись, память не записалась).
#   bash tools/mem-save.sh data/intel-radar.json "Радар: память"
set -u
src="$1"; msg="${2:-Память}"; name=$(basename "$src")
[ -s "$src" ] || { echo "память: $src пустой, пропуск"; exit 0; }
git config user.name 'mutespoilers-bot'; git config user.email 'bot@mutespoilers.com'
for i in 1 2 3 4 5; do
  dir=$(mktemp -d)
  if git fetch -q origin intel-memory 2>/dev/null; then git worktree add -q --detach "$dir" FETCH_HEAD
  else git worktree add -q --detach "$dir" && (cd "$dir" && git checkout -q --orphan intel-memory && git rm -rqf . >/dev/null); fi
  cp "$src" "$dir/$name"
  ok=0
  (cd "$dir" && git add "$name" && { git diff --cached --quiet || git commit -qm "$msg $(date -u +%F)"; } && git push -q origin HEAD:intel-memory) && ok=1
  git worktree remove --force "$dir" >/dev/null 2>&1
  [ "$ok" = 1 ] && { echo "память: $name записана"; exit 0; }
  echo "память: попытка $i не удалась, повторяю"; sleep $((i * 3))
done
echo "::warning::память $name не записалась"; [ "${MEM_STRICT:-0}" = 1 ] && exit 1; exit 0
