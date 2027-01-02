# 젠스케이프

**AI가 추천하는 게임 중 나에게 맞는 게임을 찾는 미로**

[GenRank.com](https://www.genrank.com) 개발 공모전 참가작입니다.

▶ **바로 하기: https://hanpan-maze.vercel.app** (설치·가입 없음, PC·휴대폰)

![첫 화면](public/og.png)

## 어떤 게임인가

무슨 게임을 할지 모르겠을 때 들어가는 1인칭 3D 미로입니다. 갈림길마다 하고 싶은 행동을 고르면, 그 행동에서 취향을 읽어 맞는 게임이 놓인 출구로 나옵니다.

![갈림길](readme/fork.jpg)

- "어떤 장르를 좋아하세요?"라고 묻지 않습니다. 쉴 자리, 집어 들 물건, 함께 갈 사람을 고릅니다.
- 취향 하나를 살피는 일이 퀘스트 하나입니다. 완료하면 정해진 취향이 나오고, 그 취향을 직접 물은 GenRank 질문이 있으면 그 질문과 추천한 AI가 몇 곳인지 함께 나옵니다. 게임 이름은 출구에서만 나옵니다.
- 한 번의 선택으로 정하지 않습니다. 같은 취향을 다른 장면에서 두세 번 살핀 뒤 정합니다.
- 출구 맨 아래에는 반영된 취향, 그렇게 고른 행동, 그래서 남은 AI 추천 게임 수가 한 줄씩 나옵니다.

## GenRank를 어떻게 썼나

갈림길과 결과의 바탕이 GenRank가 AI에게 물은 질문과 그 답입니다.

| 쓴 것 | 쓰인 곳 |
|---|---|
| 게임 질문 | 갈림길에서 읽은 취향을 "친구랑 같이 하기 좋은 PC 게임 추천해 줘" 같은 질문에 잇습니다 |
| AI 6곳이 답한 게임 | 미로의 출구가 됩니다 |
| 그 질문에 추천한 AI 수와 순서 | 취향에 맞는 게임이 여럿일 때 출구의 순서를 정합니다 |
| 최근 4주의 답 | "2026년 12월 3주차, Claude가 3번째로 추천"처럼 언제 어느 AI가 몇 번째로 추천했는지와, 답에서 뽑은 한 문장을 보여 줍니다 |

AI 6곳은 Claude, GPT, Gemini, 구글 AI 개요, 네이버 AI 탭, 네이버 AI 브리핑입니다. 자료 기간은 2026년 12월 1~4주차이고, GenRank API v2로 받았습니다. 순서는 AI의 답에 나온 차례이며 품질이나 판매 순위가 아닙니다.

들어가기 전에 어디서 할 게임인지, 어떤 게임인지 여러 개 고를 수 있습니다. 고르면 AI가 그런 질문에 추천한 게임만 남은 채로 시작하고 고른 것은 다시 묻지 않습니다. 고르지 않으면 모든 게임으로 시작합니다. 결과 화면의 기록 위에는 "이 질문에서만 추천한 게임"처럼 GenRank의 여러 질문을 견주어야 보이는 사실을 한 줄로 적습니다. "결과 공유"로 보낸 링크를 열면 같은 게임과 추천 기록이 나오고, 거기서 미로를 시작할 수 있습니다.

## 실행

빌드 도구 없이 정적 파일로 돌아갑니다.

```bash
bash tools/covers.sh                     # 게임 표지 받기(저장소에는 넣지 않았습니다)
python3 tools/art.py                     # 스팀에 없는 게임의 표지 받기(Pillow 필요)
python3 -m http.server 8948 --bind 127.0.0.1 -d public    # http://127.0.0.1:8948
```

시험(Node.js, Playwright 필요):

```bash
npm i --no-save playwright-core && npx playwright-core install chromium
bash verify.sh
```

새 주의 자료로 바꾸기(`~/.config/genrank/key`에 본인의 GenRank API 키 필요):

```bash
python3 tools/fetch.py 2026-12-27      # 그 주가 시작한 일요일. 최근 4주 답을 data/에 받는다
python3 tools/records.py 2026-12-27    # 추천 기록 정리 → genrank.json
python3 build.py                       # → public/data.js
```

손으로 관리하는 자료도 있습니다. 새 게임을 분류할 때 이 파일들을 고칩니다.

| 파일 | 내용 |
|---|---|
| `steam.json` | 스팀 게임의 장르·그래픽·분위기·길이. Steam과 SteamSpy에서 받은 뒤 손으로 바로잡아 저장한 것이며, 받는 스크립트는 저장소에 없습니다 |
| `facts.json` | 스팀 평가 비율·평가 수·메타크리틱 점수. `steam.json`과 함께 받아 저장한 것입니다 |
| `steam-ids.json` | `steam.json`에 있는 게임의 이름과 스팀 번호 |
| `covers.json` | 취향 분류는 없지만 스팀에 있는 게임의 번호. 이름이 정확히 같은 것만 넣고 표지와 상점 링크에만 씁니다 |
| `art.json` | 스팀에 없는 게임의 표지 주소. 표지를 못 구한 게임은 미로 출구 그림(`public/exit.jpg`, 이 게임의 화면)을 보여 줍니다 |
| `tags.json` | 스팀 자료가 없는 게임의 장르·그래픽·길이·분위기 |

이 과정을 시험·배포까지 묶은 것이 `tools/weekly.sh`이고, 매주 새 자료가 나오면 예약 작업이 돌립니다. 분류하지 않은 새 게임은 빼 두고 이름을 알려 줍니다. 시험이 하나라도 실패하면 배포하지 않습니다.

## 구조

| 파일 | 하는 일 |
|---|---|
| `public/core.js` | 갈림길 진행, 취향 판단, 출구 순서 |
| `public/quest.js` | 미로 퀘스트의 이름·그림, 시작·완료 배너와 목록 |
| `public/scene.js` | 3D 복도와 장면, 고른 뒤의 움직임 |
| `public/main.js` | 화면과 결과창 |
| `public/data.js` | 게임에 쓰는 자료(`build.py`가 만듦) |
| `test/` | 단위 시험과 브라우저 시험 |

## 출처

| 무엇 | 출처 | 이용 조건 |
|---|---|---|
| AI 추천 자료 | [GenRank.com](https://www.genrank.com) | GenRank API |
| 인물·동작·마을·소품 모델 | [Quaternius](https://quaternius.com) | CC0 |
| 기사 투구·마법사 지팡이 등 | [KayKit Adventurers](https://www.kaylousberg.com), Kay Lousberg | CC0 |
| 용 | [Cethiel's Dragon 3D](https://opengameart.org/content/cethiels-dragon-3d), kooow | CC0 |
| 3D 라이브러리 | [three.js](https://threejs.org) r188 | MIT |
| 글꼴 | 고운바탕 | SIL OFL 1.1 |
| 한글·영어 이름, 공식 사이트 | [Wikidata](https://www.wikidata.org). 다른 나라 주소이거나 닫힌 것은 직접 확인해 고침 | CC0 |
| 장르·평가 | Steam, SteamSpy. 스팀에 없는 게임의 장르는 GenRank의 게임 설명과 AI 답을 읽고 직접 정리(`tags.json`) | 각 서비스 |
| 게임 표지 | Steam, App Store, 각 공식 사이트, 위키백과 | 저작권은 각 게임사에 있습니다 |

이용 조건 원문은 `public/m`, `public/f`, `public/v`의 `LICENSE`·`OFL` 파일에 있습니다.

**AI 도구**: 기획 보조, 코드와 문구 작성에 Claude Code를 썼습니다. AI로 만든 그림이나 3D 모델은 쓰지 않았습니다.
