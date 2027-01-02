#!/usr/bin/env bash
# 결과 화면의 게임 표지를 스팀에서 받는다 → public/c/{스팀 번호}.jpg (저작권은 각 게임사에 있어 저장소에 넣지 않는다)
set -euo pipefail; cd "$(dirname "$0")/.."; mkdir -p public/c
for i in $(python3 -c "import json; print(*[g[0] for g in json.load(open('steam.json', encoding='utf-8'))], *json.load(open('covers.json', encoding='utf-8')).values())"); do
  f="public/c/$i.jpg"; [ -s "$f" ] && continue
  curl -fsL "https://cdn.cloudflare.steamstatic.com/steam/apps/$i/header.jpg" -o "$f" && continue
  # 새 게임은 표지 주소가 달라 상점 API에서 찾는다
  u=$(curl -fsL "https://store.steampowered.com/api/appdetails?appids=$i" | python3 -c "import json,sys; print(json.load(sys.stdin)['$i']['data']['header_image'])") && curl -fsL "$u" -o "$f" || echo "못 받음 $i"
done
