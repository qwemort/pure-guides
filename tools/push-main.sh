#!/usr/bin/env bash
# Закоммитить и отправить в main с повтором (роботов много, они пишут одновременно).
#   bash tools/push-main.sh "сообщение" путь1 [путь2 ...]
set -u
msg="$1"; shift
git config user.name 'mutespoilers-bot'; git config user.email 'bot@mutespoilers.com'
git add -- "$@" 2>/dev/null || true
git diff --cached --quiet && { echo "нечего записывать"; exit 0; }
git commit -qm "$msg"
for i in 1 2 3 4 5; do
  git push -q origin HEAD:main && { echo "записано"; exit 0; }
  git pull -q --rebase origin main || { git rebase --abort 2>/dev/null; sleep 3; }
  sleep $((i * 2))
done
echo "::warning::не смог записать: $msg"; exit 0
