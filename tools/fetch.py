# GenRank 질문별 답을 최근 4주치 받는다 → data/weeks/{slug}__{주 시작일}.json
# 쓰기: python3 tools/fetch.py 2027-01-03  (가장 새 주의 일요일. 이미 받은 파일은 건너뛴다. 그다음 records.py, build.py)
import datetime, json, os, sys, time, urllib.error, urllib.request
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../data/weeks'); os.makedirs(OUT, exist_ok=True)
KEY = open(os.path.expanduser('~/.config/genrank/key')).read().strip()
last = datetime.date.fromisoformat(sys.argv[1]); weeks = [str(last - datetime.timedelta(7 * k)) for k in range(4)]
slugs = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../genrank.json'), encoding='utf-8'))['SL']
bad = 0
for s in slugs:
    for w in weeks:
        p = f'{OUT}/{s}__{w}.json'
        if os.path.exists(p): continue
        r = urllib.request.Request(f'https://www.genrank.com/api/v2/questions/{s}/results?language=ko&week={w}', headers={'Authorization': 'Bearer ' + KEY, 'User-Agent': 'maze-game/1.0'})
        try:
            b = urllib.request.urlopen(r, timeout=40).read(); d = json.loads(b); assert d['week_start'] == w and len(d['responses']) == 6 and all(x['status'] == 'ok' for x in d['responses']), '덜 찬 주'; open(p, 'wb').write(b)
        except (urllib.error.URLError, AssertionError, TimeoutError, ValueError, KeyError) as e: bad += 1; print('못 받음', s, w, e)
        time.sleep(2.6)  # 분당 30건 한도
sys.exit(1 if bad else 0)
