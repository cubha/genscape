#!/usr/bin/env bash
# 단위 시험 + 브라우저 시험. 인자는 받되 늘 전부 돌린다.
set -euo pipefail; cd "$(dirname "$0")"
node --test test/core.test.mjs
! grep -rnE "innerHTML|Bearer|api[_-]?key" public/*.js public/index.html
python3 -m http.server 8942 -d public >/dev/null 2>&1 & S=$!; trap 'kill $S' EXIT; sleep 1
node test/e2e.mjs http://127.0.0.1:8942/ "${SHOTS:-}"
echo VERIFY PASS
