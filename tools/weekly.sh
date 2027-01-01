#!/usr/bin/env bash
# 새 주의 GenRank 자료로 갱신: 받기 → 정리 → 시험 → 배포 → 배포본 대조 → 커밋·푸시. 어디서든 막히면 만든 파일을 되돌리고 그대로 둔다(다음 날 다시 시도).
# 예약(월~토 하루 한 번. 일요일은 API 한도가 낮다): 이미 최신 주면 API를 부르지 않고 끝난다
# 쓰기: bash tools/weekly.sh [주 시작 일요일]   DRY=1 이면 시험까지만 하고 되돌린다
set -euo pipefail; cd "$(dirname "$0")/.."
export TZ=Asia/Seoul; exec 9>data/weekly.lock; flock -n 9 || exit 0
[ -n "${1:-}" ] || [ "$(date +%w)" != 0 ] || exit 0
W=${1:-$(date -d "$(date +%w) days ago" +%F)}; SITE=https://hanpan-maze.vercel.app
OUT=(genrank.json public/data.js public/index.html public/sitemap.xml public/q)
say() { echo "$(date '+%F %T') $*"; }
# 지난번에 배포·커밋까지 됐는데 푸시만 못 했으면 그것부터 올린다
if git log -1 --format=%s | grep -q '^GenRank 자료 갱신: ' && git fetch -q && [ "$(git rev-parse HEAD~1)" = "$(git rev-parse origin/main)" ]; then git push -q origin HEAD:main && say '못 올린 커밋을 올렸다'; fi
python3 - "$W" <<'P' && exit 0
import json, re, sys
y, m, d = map(int, sys.argv[1].split('-')); a = list(map(int, re.findall(r'\d+', json.load(open('genrank.json', encoding='utf-8'))['W'][-1])))
sys.exit(0 if a >= [y, m, (d - 1) // 7 + 1] else 1)
P
say "새 주 $W"
[ "$(git branch --show-current)" = main ] && [ -z "$(git status --porcelain)" ] || { say "멈춤: 작업 중인 변경이 있다"; exit 1; }
git fetch -q && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { say "멈춤: 저장소와 어긋나 있다"; exit 1; }
undo() { git checkout -q HEAD -- "${OUT[@]}"; git clean -fdq public/q; }
trap 'say "실패: 되돌렸다"; undo' ERR
python3 tools/fetch.py "$W"
n() { python3 -c "import json; print(len(json.load(open('genrank.json', encoding='utf-8'))['R']))"; }; OLD=$(n)
python3 tools/records.py "$W"; NEW=$(n)
[ $((NEW * 10)) -ge $((OLD * 8)) ] || { say "게임이 $OLD → $NEW 로 크게 줄었다. 새 이름을 먼저 분류해야 한다"; false; }
python3 build.py
bash verify.sh > data/weekly-verify.log 2>&1 || { tail -15 data/weekly-verify.log; false; }
if [ -n "${DRY:-}" ]; then say "시험 통과(DRY): 되돌린다"; undo; exit 0; fi
same() { local f; for f in index.html data.js core.js main.js sitemap.xml $(cd public && find q -name index.html); do curl -fsSL "$SITE/$f" | cmp -s - "public/$f" || return 1; done; }
ok=; for _ in 1 2 3; do (cd public && vercel deploy --prod --yes >/dev/null 2>&1) || true; sleep 20; if same; then ok=1; break; fi; done
[ -n "$ok" ] || { say "배포본이 다르다"; false; }
trap 'say "배포는 됐지만 커밋이나 푸시를 못 했다"' ERR
git add -A -- "${OUT[@]}"; git commit -qm "GenRank 자료 갱신: $W 주"; git push -q origin main
say "끝: $(git log -1 --format=%h)"
