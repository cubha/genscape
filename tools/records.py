# 받아 둔 GenRank 답(tools/fetch.py)에서 질문·게임마다 "어느 주에 어느 AI가 몇 번째로 추천했고 뭐라고 했나"를 모은다 → genrank.json
# 쓰기: python3 tools/records.py 2026-12-27  (가장 새 주). 게임 목록과 추천 기록 모두 최근 4주
import collections, datetime, glob, html, json, os, re, sys
G = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); QD = f'{G}/data/weeks'
last = datetime.date.fromisoformat(sys.argv[1]); weeks = [str(last - datetime.timedelta(7 * k)) for k in range(3, -1, -1)]  # 옛 주부터
label = lambda w: '{}년 {}월 {}주차'.format(*map(int, w.split('-')[:2]), (int(w[8:]) - 1) // 7 + 1)  # 그 달의 몇 번째 일요일에 시작한 주인가
AI = [('claude', 'Claude'), ('gpt', 'GPT'), ('gemini', 'Gemini'), ('google ai overviews', '구글 AI 개요'), ('naver ai tab', '네이버 AI 탭'), ('naver ai briefing', '네이버 AI 브리핑')]
def ai(n):
    k = [i for i, (p, _) in enumerate(AI) if n.lower().startswith(p)]; assert len(k) == 1, n; return k[0]
WD = json.load(open(f'{G}/names.json', encoding='utf-8')); STEAM = {g[0]: g[1] for g in json.load(open(f'{G}/steam.json', encoding='utf-8'))}
AID = json.load(open(f'{G}/steam-ids.json', encoding='utf-8'))  # 이름 → 스팀 번호(손으로 확인한 표)
def alts(n):  # GenRank 이름 + 괄호 안팎 + 위키데이터 한글·영어 이름 + 스팀 이름
    a = [n, re.sub(r'\s*\([^)]*\)|시리즈', '', n).strip(), *re.findall(r'\(([^)]*)\)', n), *(WD.get(n) or [])[:2], STEAM.get(AID.get(n))]
    return [x for x in dict.fromkeys(a) if x and not re.fullmatch(r'게임|콘텐츠( \d)?|리메이크|리부트|\d+', x)]  # 괄호 속 분류 낱말은 이름이 아니다
def clean(s):
    s = html.unescape(s)
    s = re.sub(r'\(\[[^\]]*\]\([^)]*\)\)', '', s); s = re.sub(r'\[([^\]]*)\]\(([^)]*)\)', r'\1', s); s = re.sub(r'https?://\S+', '', s)
    s = re.sub(r'\[\d+(?:,\s*\d+)*\]', '', s); s = re.sub(r'[*_`#]|<br\s*/?>', '', s)
    return re.sub(r'\s+', ' ', s).strip()
def pat(name):  # 이름 글자 사이의 띄어쓰기·기호 차이를 허용
    ps = []
    for a in alts(name):
        cs = [re.escape(c) for c in re.sub(r'[^0-9A-Za-z가-힣]', '', a)]
        if len(cs) >= 3 or (len(cs) == 2 and re.search('[가-힣]', a)): ps.append(r'[\s:\-!\'’.]*'.join(cs))
    return re.compile('(?:' + '|'.join(ps) + r')[.!?]*', re.I) if ps else None
LEAD = re.compile(r'^(?:\s*\([^)]*\)|\s*《[^》]*》)*[\s:：\-–—|·,)]*(?:(?:은|는|이|가)\s)?[\s:：\-–—|]*')
LABEL = re.compile(r'^(?:특징|추천 이유|장점|설명|이유|매력|핵심|포인트)\s*[:：]\s*')
def first(s):
    ps = re.split(r'(?<=[.!?])\s+', s); t = ps[0]
    if len(t) < 14 and len(ps) > 1 and len(t) + len(ps[1]) < 64: t += ' ' + ps[1]
    return t.strip()
BAD = re.compile(r'[A-Za-z]{3,}(?:[ ,\'’-]+[A-Za-z]{2,}){3,}|확인|다만|출처|검색|공식 정보|라고 되어|\?$|추천 대상|과금 방식|언급량|할인|정액제|<')
def ok(t): return 12 <= len(t) <= 90 and not BAD.search(t) and re.search(r'[가-힣]', t) and t.count('(') == t.count(')') and t.count('《') == t.count('》') and not re.match(r'[>》]', t) and not re.search(r'장 이상$|[|\[\]]|\]\(|^시리즈|^[+(]|%', t)
def line(lines, name, p, ents):  # 그 답에서 이 게임을 두고 한 말 한 줄(이름이 나온 자리마다 차례로 본다). 온전히 떼어 낼 수 없으면 None
    for i, l in enumerate(lines):
        m = p.search(l)
        if not m: continue
        head = re.sub(r'^[\s\-•*·\d.)|]+', '', l[:m.start()])
        if len(head) > 14 or any(n2 != name and p2.search(l) for n2, p2 in ents): continue  # 줄 머리에 이름이 오고, 그 줄이 이 게임만 말할 때만
        tail = l[m.end():]
        if re.match(r'\s*(?:\([^)]*\))?\s*[》《]*\s*[,/]|[가-힣]', tail) and not re.match(r'(?:은|는|이|가)\s', tail): continue  # 여러 게임을 묶은 줄, 이름에 조사가 붙은 문장 속 언급은 버린다
        rest = LEAD.sub('', tail)
        if '|' in rest: rest = max((c.strip() for c in rest.split('|')), key=lambda c: len(c) if len(c) <= 60 else 0)
        nxt = [x for x in lines[i + 1:i + 4]]
        if len(rest) < 8:  # 이름만 있는 줄: 바로 아래 줄(장르 줄은 건너뛴다)
            for x in nxt:
                if any(p2.search(x) for _, p2 in ents): break
                x = re.sub(r'^[\s\-•*·》]+', '', x)
                if META.match(x): continue
                rest = x; break
        rest = re.sub(r'^[\s\-•*·》]+', '', rest)
        if META.match(rest): continue
        t = first(re.sub(r'^[가-힣 ]{2,8}[:：]\s*', '', LABEL.sub('', rest)))
        t = re.sub(r'^[^가-힣A-Za-z0-9"“‘(]+|^\'[은는]\s', '', t); t = re.sub(r'"([^"]*)"', r'‘\1’', t)
        t = re.sub(r'^[은는]\s+', '', t)
        if ok(t) and re.search(r'[.!?]["”’\')\]]*$', t) and not re.match(r'(?:입니다|습니다|\d+위)', t): return t
    return None
META = re.compile(r'(?:장르|플랫폼|가격|개발사?|출시일?|기종|지원)\s*[:：]')
# 답에 나왔지만 비디오 게임이 아닌 것(GenRank 분류: 기기·플랫폼·개발자·구독·영화·보드게임). 새 주를 받으면 새로 들어온 이름을 여기서 확인한다
HELD = set()  # 표에 없어 이번에 빼 둔 이름
SKIP = set('''플레이스테이션2|게임보이|슈퍼 패미컴|PS1|PS4|GBA|닌텐도 64|플레이스테이션 5|메타 퀘스트3|Quest 3S|PS VR2|Meta Quest series|PS VR|Meta Quest 2|Nintendo Switch|Xbox|Xbox 360|Wii|Steam|퀘스트|Edmund McMillen|Tyler Glaiel|Xbox Game Pass|PlayStation (콘솔 시리즈)|닌텐도 DS|탱글 버블검|PadConsole|프로젝트 문|원격 플레이 투게더|The Matrix|꼬치의 달인|햄버거 타이쿤|그랩 더 마이크|스플렌더|다빈치 코드|흑백 해로|벽바둑'''.split('|'))
# 이름만 다른 같은 게임(지금 이름=남길 이름). 스팀 번호나 names.json 정보가 있는 쪽을 남긴다. AI 추천이 둘로 나뉘지 않게 하나로 모은다. 새 주를 받으면 새로 갈라진 이름을 여기서 확인한다
SAME = dict(l.split('=') for l in '''갓 오브 워 (2018)=갓 오브 워
라스트 오브 어스=더 라스트 오브 어스 파트 1
고스트 오브 쓰시마=Ghost of Tsushima
고스트 오브 쓰시마: 디렉터스 컷=Ghost of Tsushima
젤다의 전설 시리즈=젤다의 전설
Minecraft(마인크래프트)=마인크래프트
GTA6=Grand Theft Auto VI
Disco Elysium: The Final Cut=Disco Elysium
007 퍼스트 라이트=007 First Light
빅 워크=Big Walk
Nioh 3=인왕 3
Cairn=케언
프라그마타=프래그마타
클레르 옵스퀠: 33 원정대=클레어 옵스큐어: 익스페디션 33
Silksong=할로우 나이트: 실크송
Apex Legends=에이펙스 레전드
Hades 2=Hades II
포켓몬 카드 게임 포켓=Pokémon TCG Pocket
가십하버: 합성 & 스토리 게임=Gossip Harbor
팔월드=팰월드
위쳐 3: 와일드 헌트 리마스터=The Witcher 3: Wild Hunt
플레이스테이션 VR 월드=PlayStation VR Worlds
이가 걸스=Fall Guys
아크레이더스=Arc Raiders
봄바나나=봄바나나 (BOMBANANA!)
Saros (사로스)=사로스
파이어 엠블렘: 만자천홍=Fire Emblem: Fortune’s Weave
도깨비의세계 (MMORPG)=도깨비의 세계
배틀그라운드 (모바일 게임)=배틀그라운드 모바일
Lineage 2: Revolution=리니지2 레볼루션
카타나 제로 (Katana ZERO)=카타나 제로
가레나 프리 파이어=Free Fire
마블 스파이더맨 (게임)=마블 스파이더맨
모여봐요 동물의 숲 Nintendo Switch 2 Edition=Animal Crossing: New Horizons
포코피아 (포켓몬 게임)=Pokopia
Final Fantasy VII Remake=파이널 판타지 VII 리메이크
Final Fantasy VII Remake Intergrade=파이널 판타지 VII 리메이크
피크 (게임)=PEAK (협동 등반 게임)
언차티드 4: 해적왕과 최후의 보물=언차티드 4
Uncharted 4: A Thief's End=언차티드 4
바이오하자드 4 (리메이크)=바이오하자드 RE:4
스텔라 나이츠=스텔라 나이츠: 픽셀 수집형 RPG
스타듀 밸리 모바일=Stardew Valley
월드 오브 워크래프트: 포에버=World of Warcraft: Forever
The Elder Scrolls Online=엘더 스크롤 온라인
갱비스트=Gang Beasts
그란투리스모7=Gran Turismo 7
스카이: 빛의 아이들=스카이 (게임)
L4D2=레프트 4 데드 2
위쳐 3=The Witcher 3: Wild Hunt
롤=리그 오브 레전드
Old School RuneScape=올드 스쿨 RuneScape
EVE Echoes=EVE 에코스
길드 워즈 2=길드워 2
몬유먼트 밸리 3=Monument Valley 3
모뉴먼트 밸리 2=Monument Valley 2
Phasmophobia=파스모포비아
헬라: 오브 마이스 앤 매직=Hela: of Mice & Magic
데드 애즈 디스코=Dead as Disco (콘텐츠)
쉔무=셴무
드래곤 퀘스트 XI S ( 지나간 시간을 찾아서 )=Dragon Quest XI S
더 블러드 오브 돈워커 (The Blood of Dawnwalker)=더 블러드 오브 던워커
미나 더 할로워=Mina the Hollower
캐슬바니아: 벨몬드의 저주=Castlevania: Belmont's Curse
캔디 크러시=Candy Crush Saga
슈퍼 오토 펫츠=Super Auto Pets
Ragnarok M: Classic=라그나로크M: 클래식
젤다 시간의 오카리나 리메이크=The Legend of Zelda: Ocarina of Time 리메이크
사이버펑크=사이버펑크 2077
Kingdom Come: Deliverance II=킹덤 컴: 딜리버런스 2
아크나이츠: 엔드필드=명일방주: 엔드필드'''.split('\n'))
# 질문과 맞지 않는 추천: 그 답이 스스로 "VR 지원 여부를 확인할 수 없다"고 적은 것
DROP = {('할로우 나이트: 실크송', 'gaming-vr-best-general'), ('할로우 나이트: 실크송', 'vr-games-available-ko')}
# 무과금 질문에 나온 스팀 게임은 모바일이 무료라고 확인한 것만 둔다(스타듀 밸리는 모바일도 유료). 확인하면 여기와 core.js PHONE_FREE, 시험에 더한다
FREE_Q, FREE_OK, CUT = 'gaming-mobile-best-general', {'어몽어스', 'Vampire Survivors'}, set()
TAGS = json.load(open(f'{G}/tags.json', encoding='utf-8'))
for a, b in SAME.items(): assert (a not in AID or b in AID) and (not WD.get(a) or WD.get(b)), f'{a} → {b}: 합치면 스팀 번호나 공식 사이트를 잃는다'
names, SL, QS, rec, eslug = {}, [], [], collections.defaultdict(dict), {}
for f in sorted(glob.glob(f'{QD}/*__{weeks[-1]}.json')):
    d = json.load(open(f, encoding='utf-8')); QS.append(d['question']['text']); SL.append(d['question']['slug'])
# 게임 목록: 최근 4주의 답에 나온 게임, 새 주부터(한 주 사이에 이름이 절반 가까이 바뀌어, 새 주만 쓰면 갱신마다 목록이 크게 출렁인다)
for w in reversed(weeks):
    for s in SL:
        for r in json.load(open(f'{QD}/{s}__{w}.json', encoding='utf-8'))['responses']:
            for e in r.get('entities') or []:
                if e['role'] != 'answer' or e['name'] in SKIP: continue
                n = SAME.get(e['name'], e['name'])
                if n not in AID and n not in TAGS:  # 분류하지 않은 새 이름(게임이 아닐 수도, 이름만 다른 같은 게임일 수도 있다)
                    if w == weeks[-1]: HELD.add(n)
                    continue
                names.setdefault(n, 0); eslug[n] = e['slug'] if n == e['name'] else eslug.get(n, e['slug'])
for q, s in enumerate(SL):
    for k, w in enumerate(weeks):
        d = json.load(open(f'{QD}/{s}__{w}.json', encoding='utf-8')); assert d['week_start'] == w, (s, w)
        mn = {m['model_id']: ai(m['name']) for m in d['models']}
        for r in d['responses']:
            lines = [clean(l) for l in (r.get('response_text') or '').split('\n')]; lines = [l for l in lines if l and not re.fullmatch(r'[-|: ]+', l)]
            es = [e for e in r.get('entities') or [] if e['role'] == 'answer']; ents = [(e['name'], p) for e in es if (p := pat(e['name']))]; ps = dict(ents)
            for e in es:
                own = e['name']; n = SAME.get(own, own)
                if n not in names or not e.get('rank'): continue
                if (n, s) in DROP or (s == FREE_Q and AID.get(n) and n not in FREE_OK): CUT.add(n); continue
                t = line(lines, own, ps[own], ents) if own in ps else None; a = mn[r['model_id']]
                new = [a, k, e['rank'], t]; old = rec[n].setdefault(q, {}).get(a)
                # AI마다 하나: 가장 앞 순서로 추천한 주. 순서가 같으면 한 말이 있는 주, 그다음 최근 주
                if not old or (new[2], not new[3], -k) < (old[2], not old[3], -old[1]): rec[n][q][a] = new
# 기록보다 넓게 언급된 게임: 답 글에는 이름이 나오는데 기록에는 없는 AI나 질문이 있으면(다른 이름으로 적혔거나 지나가며 말한 것) '…뿐'이라고 말하지 않도록 Z에 넣는다
ALIAS = collections.defaultdict(list)
for a, b in SAME.items(): ALIAS[b].append(a)
ptn = {n: [p for x in [n, *ALIAS[n]] if (p := pat(x))] for n in names if rec[n]}
for q, s in enumerate(SL):
    for w in weeks:
        d = json.load(open(f'{QD}/{s}__{w}.json', encoding='utf-8')); mn = {m['model_id']: ai(m['name']) for m in d['models']}
        for r in d['responses']:
            t, a = clean(r.get('response_text') or ''), mn[r['model_id']]
            CUT |= {n for n, ps in ptn.items() if a not in rec[n].get(q, {}) and any(p.search(t) for p in ps)}
R = [[n, {str(q): len(v) for q, v in sorted(rec[n].items())}, AID.get(n, 0), eslug[n]] for n in names if rec[n]]
P = {n: {str(q): sorted(v.values(), key=lambda x: (x[2], -x[1], x[0])) for q, v in sorted(rec[n].items())} for n in names if rec[n]}
allr = [x for v in P.values() for y in v.values() for x in y]
print('질문', len(QS), '게임', len(R), '스팀 번호', sum(1 for r in R if r[2]), '추천 기록', len(allr), '한 말 있음', sum(1 for x in allr if x[3]), '모르던 이름', sum(1 for r in R if r[0] not in AID), file=sys.stderr)
if HELD: print('표에 없어 빼 둔 새 이름(게임이면 tags.json이나 steam-ids.json, 같은 게임이면 SAME, 게임이 아니면 SKIP에 더한다):', *sorted(HELD), sep='\n  ', file=sys.stderr)
json.dump({'QS': QS, 'SL': SL, 'W': [label(w) for w in weeks], 'A': [n for _, n in AI], 'R': R, 'P': P, 'Z': sorted(CUT & {r[0] for r in R})}, open(f'{G}/genrank.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
