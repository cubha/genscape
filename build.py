# steam.json + genrank.json(tools/records.py) → public/data.js, 첫 화면의 게임 수·주차
import json, os, re, sys
D = os.path.dirname(os.path.abspath(__file__))
G = json.load(open(f'{D}/steam.json', encoding='utf-8'))
# 태그가 비었거나 임시 규칙이 틀린 것만 손으로 바로잡음 (칸 번호: 3=그림, 5=성격)
FIX = {1086940: {3: '3D'}, 646570: {3: '2D'}, 1145360: {3: '2D'}, 1426210: {3: '3D'}, 632470: {3: '2D'}, 1245620: {5: '편'}}
for g in G:
    for k, v in FIX.get(g[0], {}).items(): g[k] = v
    del g[10:]  # 칸 10은 쓰지 않는다
R = json.load(open(f'{D}/genrank.json', encoding='utf-8'))
# 이름·공식 사이트: 위키데이터 조회 결과(이름이 정확히 일치한 게임 항목만). 인자로 wd.jsonl을 주면 names.json을 새로 만든다.
NP = f'{D}/names.json'
if len(sys.argv) > 1:
    N = {}
    for l in open(sys.argv[1], encoding='utf-8'):
        w = json.loads(l)
        if w.get('exact') and {'Q7889', 'Q7058673'} & set(w.get('p31') or []):
            site = w.get('site') if (w.get('site') or '').startswith('https://') else None
            if w.get('ko') or w.get('en') or site: N[w['name']] = [w.get('ko'), w.get('en'), site]
    json.dump(N, open(NP, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
N = json.load(open(NP, encoding='utf-8')) if os.path.exists(NP) else {}
j = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
WK = R['W'][-1]; n = len(R['R'])
open(f'{D}/public/data.js', 'w', encoding='utf-8').write(f'// 출처: GenRank.com {R["W"][0]}~{WK} (AI 추천 기록), Steam (장르·그림·시간·상점 이름)\nexport const G={j(G)};\nexport const D={j(R)};\n// 한글·영어 이름, 공식 사이트: Wikidata(CC0)\nexport const N={j(N)};\n// 스팀 평가 수·메타크리틱: SteamSpy, Steam\nexport const F={j(json.load(open(f'{D}/facts.json', encoding='utf-8')))};\n')
H = f'{D}/public/index.html'; h = open(H, encoding='utf-8').read()
for pat, new, cnt in ((r'게임 \d+개', f'게임 {n}개', 2), (r'<b id="left">\d+</b>', f'<b id="left">{n}</b>', 1), (r'GenRank\.com \(20[^)]*\)', f'GenRank.com ({WK})', 1)):
    h, k = re.subn(pat, new, h); assert k == cnt, (pat, k)
open(H, 'w', encoding='utf-8').write(h)
