# steam.json + genrank.json(tools/records.py) → public/data.js, index.html의 남은 출구 첫 값·주차
import json, os, re, sys
D = os.path.dirname(os.path.abspath(__file__))
G = json.load(open(f'{D}/steam.json', encoding='utf-8'))
# 태그가 비었거나 임시 규칙이 틀린 것만 손으로 바로잡음 (칸 번호: 3=그림, 5=성격)
FIX = {1086940: {3: '3D'}, 646570: {3: '2D'}, 1145360: {3: '2D'}, 1426210: {3: '3D'}, 2651280: {2: ['액션']}, 1817070: {2: ['액션']}, 2001120: {2: ['액션']}, 892970: {2: ['생존·제작', '액션']}, 105600: {2: ['생존·제작', '액션']}, 632470: {3: '2D'}, 1245620: {5: '편'}}
for g in G:
    for k, v in FIX.get(g[0], {}).items(): g[k] = v
    del g[10:]  # 칸 10은 쓰지 않는다
R = json.load(open(f'{D}/genrank.json', encoding='utf-8'))
# 스팀 기록이 없는 게임의 [장르, 그림, 길이, 분위기]: GenRank 게임 설명을 읽고 하나씩 정리한 표. null·빈 글자 = 모름, [] = 해당 없음(분위기라면 현실 배경). 새 게임은 여기에 더한다
X = json.load(open(f'{D}/tags.json', encoding='utf-8')); R['X'] = {r[0]: X[r[0]] for r in R['R'] if not r[2] and r[0] in X}
print('장르를 아직 모르는 게임:', *[r[0] for r in R['R'] if not r[2] and X[r[0]][0] is None], sep='\n  ', file=sys.stderr)
# 스팀에 있지만 취향 자료(steam.json)가 없는 게임의 스팀 번호: 이름이 정확히 같은 것을 상점에서 확인해 적는다. 표지와 상점 링크에만 쓴다
C = json.load(open(f'{D}/covers.json', encoding='utf-8')); R['C'] = {r[0]: C[r[0]] for r in R['R'] if not r[2] and r[0] in C}
# 스팀에 없는 게임의 표지 파일 이름(tools/art.py가 받는다)
I = json.load(open(f'{D}/art.json', encoding='utf-8')); R['I'] = {r[0]: I[r[0]][0] for r in R['R'] if r[0] in I}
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
for pat, new, cnt in ((r'<b id="left">\d+</b>', f'<b id="left">{n}</b>', 1), (r'GenRank\.com \(20[^)]*\)', f'GenRank.com ({WK})', 1)):
    h, k = re.subn(pat, new, h); assert k == cnt, (pat, k)
open(H, 'w', encoding='utf-8').write(h)
