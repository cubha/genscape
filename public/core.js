// 흐름: GenRank가 AI에게 물은 질문(니즈)이 갈림길의 뼈대, 그 안에서 취향(장르·그림·분위기·길이)으로 한 번 더 가른다.
// G: [appid, 이름, 장르[], 그림, 누구와[], 성격, 꼽은 AI 수, 중앙 시간, 질문, 풍[]]
// D.R: [이름, {질문 번호: 꼽은 AI 수}, appid 또는 0], D.QS: 질문 원문
// D.P: {이름: {질문 번호: [[AI 번호, 주 번호, 몇 번째, 한 말|null]]}}(앞 순서부터), D.A: AI 이름, D.W: 주차, D.SL: 질문 주소, FA: {appid: [스팀 평가 긍정 %, 평가 수, 메타크리틱]}
const has = (...t) => g => t.some(x => g[2].includes(x));
const not = f => g => !f(g);
// 받침이 있으면 a, 없으면(영문 이름 포함) b
export const josa = (w, a, b) => w + (/[가-힣]$/.test(w) && (w.charCodeAt(w.length - 1) - 44032) % 28 ? a : b);
// 결과 화면의 기록용: 선택지의 마지막 문장을 명사형으로 바꾼다. '됐다. 옆 샛길로 돌아간다' → '옆 샛길로 돌아감'. 문장이 아닌 것은 그대로 둔다
const NOUN = { 든다: '듦', 만든다: '만듦', 판다: '팖', 민다: '밀어 줌', 연다: '열어 봄', 지나친다: '지나감', 듣는다: '들음', 걷는다: '걸음' };
export const noun = t => {
  const a = t.split('. ').at(-1).split(' '), w = a.pop(), c = w.charCodeAt(w.length - 2) - 44032, head = w.slice(0, -2);
  return [...a, NOUN[w] || (
    !w.endsWith('다') ? w
      : w.endsWith('는다') ? head + '음'
      : c % 28 === 4 ? head + String.fromCharCode(44032 + c + 12) // 받침 ㄴ → ㅁ
      : c % 28 ? w.slice(0, -1) + '음'
      : head + String.fromCharCode(44032 + c + 16) // 받침 없음 → ㅁ
  )].join(' ');
};
// ['2026년 12월 1주차', …, '2026년 12월 4주차'] → '2026년 12월 1~4주차'
export const span = w => { const [a, b] = [w[0], w.at(-1)], m = a.slice(0, a.lastIndexOf(' ')); return b.startsWith(m + ' ') ? `${a.replace('주차', '')}~${b.slice(m.length + 1)}` : `${a}~${b}`; };

const HAN = /[가-힣]/, LAT = /[A-Za-z]{2}/, clean = s => s.replace(/[™®]/g, '').replace(/\s+/g, ' ').trim();
// 표시 이름: 한글명 (영어명). 한쪽만 확인되면 가진 이름만. steam = 스팀 상점 이름, w = [한글 라벨, 영어 라벨, 공식 사이트]
export function label(name, steam, w = []) {
  const n = clean(name.replace(/ \([^)]*(?:게임|콘텐츠(?: \d)?)\)$/, '')), st = steam ? clean(steam) : '', stLat = clean(st.replace(/[가-힣]+/g, ' ').replace(/^[\s/]+|[\s/]+$/g, ''));
  const ko = HAN.test(n) ? n : w[0] && HAN.test(w[0]) ? clean(w[0]) : HAN.test(st) && !LAT.test(st) ? st : '';
  const en = !HAN.test(n) ? n : LAT.test(stLat) ? stLat : w[1] && !HAN.test(w[1]) ? clean(w[1]) : '';
  return ko && en && !ko.toLowerCase().includes(en.toLowerCase()) ? `${ko} (${en})` : ko || en;
}
// 나가는 곳: 공식 사이트(https만) → 스팀 상점 → 없음
export function link(appid, w = [], pc = true) { // pc: 기기 조건에 PC가 들어 있는가(없으면 스팀은 PC판이라고 적는다)
  if (/^https:\/\//.test(w[2] || '')) return { href: w[2], text: '공식 사이트로 가기' };
  return appid ? { href: `https://store.steampowered.com/app/${appid}`, text: pc ? '스팀에서 보기' : '스팀에서 보기 (PC판)' } : null;
}

// 읽은 취향 한 줄(결과 화면의 선택 기록, 미로의 퀘스트 완료)
const short = t => t.replace(/(?<![는은]) (게임|그래픽|분위기|배경)$/, '');
export const tagOf = x => x.kind === 'any' ? `${x.tags.map(short).join(' · ')} 중 하나 이상`
  : x.kind === 'free' ? `${x.name} ${x.mixed ? '다양' : '무관'}`
  : x.kind === 'not' ? `${x.tags.join(' · ')} 제외` : x.tags.join(' · ');

// 한 취향을 물은 질문이 여럿이면 그 취향만 물은 질문을 먼저 보인다
const LEAD = ['명작', '요즘 재밌는', '역대 최고의 인디', '역대 최고의 PC', '역대 최고의 콘솔', '가장 할 만한 모바일', '가장 좋은 VR', '친구랑'];

// rnd(0~1 난수)를 주면 갈림길 순서가 판마다 달라진다. 없으면 늘 같은 순서(시험용)
export function makeFlow(G, D, N = {}, rnd, FA = {}) {
  const CV = D.C || {}; // 취향 자료는 없지만 스팀에 있는 게임의 번호: 표지와 상점 링크에만 쓴다
  const R = D.R, QS = D.QS, SM = Object.fromEntries(G.map(g => [g[0], g]));
  const qi = re => { const a = QS.map((q, i) => re.test(q) ? i : -1).filter(i => i >= 0); if (!a.length) throw Error('질문 없음 ' + re); return a; };
  const need = (label, reads, re) => { const idx = qi(re); return { label, reads, idx, f: g => idx.some(i => i in g[1]) }; };
  const rest = (label, reads) => ({ label, reads, rest: true });
  // 취향 갈림길은 스팀 기록을, 없으면 게임 설명으로 정리한 표(D.X)를 읽는다. col = 읽는 칸.
  // 그 칸을 모르는 게임은 어느 쪽을 골라도 빼지 않고 남기되(f), 출구에서는 맞는 것이 확인된 게임(hit) 뒤에 세운다.
  const XM = Object.fromEntries(Object.entries(D.X || {}).map(([n, [genre, art, len, mood]]) => [n, { 2: genre, 3: art, 5: len, 9: mood }]));
  const cell = (g, col) => (SM[g[2]] || XM[g[0]])?.[col], blank = (g, col) => cell(g, col) == null || cell(g, col) === '';
  const st = (label, reads, col, f) => { const hit = g => !blank(g, col) && f(SM[g[2]] || XM[g[0]]); return { label, reads, st: true, col, hit, f: g => blank(g, col) || hit(g) }; };
  const any = (left, o) => left.some(o.hit || o.f); // 이 길에 맞는 것이 확인된 게임이 하나라도 있는가
  const PHONE_FREE = [945360, 1794680]; // 어몽어스·뱀파이어 서바이버즈: 모바일은 무료, 스팀은 유료(2027-01-01 확인)
  const free = o => ({ ...o, hit: g => o.f(g) && !PHONE_FREE.includes(g[2]) }); // 어디서나 무료인 게임이 남아 있을 때만 이 길을 내놓는다
  const Q = {
    bag: { name: '기기', say: '미로에는 하나만 들고 들어갈 수 있습니다.', opts: [
      need('책상 위 컴퓨터를 챙긴다', 'PC 게임', /PC/),
      need('오래 쓴 노트북을 챙긴다', '저사양 게임', /저사양/),
      need('거실 게임기와 패드를 챙긴다', '콘솔 게임', /콘솔/),
      need('주머니 속 휴대폰만 챙긴다', '모바일 게임', /모바일/),
      need('머리에 쓰는 고글을 챙긴다', 'VR 게임', /VR/),
      { label: '손에 잡히는 대로 아무거나 든다', reads: '가리지 않음', f: () => true }] },
    who: { name: '인원', say: '발소리가 들립니다. 저 앞에 다른 사람이 서 있습니다.', opts: [
      need('같이 가자고 부른다', '여럿이 하는 게임', /친구랑|여럿이|MMORPG|커뮤니티/),
      rest('들키기 전에 먼저 간다', '여럿이 하는 게임 제외')] },
    first: { name: '난이도', say: '길이 둘로 갈립니다.', opts: [
      need('난간이 있는 완만한 길로 간다', '입문자용 게임', /입문자|초보자|캐주얼|가볍게/),
      rest('표지 하나 없는 험한 길로 간다', '입문자용 게임 제외')] },
    want: { name: '관심사', say: '길 끝에 갈 곳이 여럿 보입니다. 어디로 가시겠습니까?', opts: [
      need('긴 이야기책이 펼쳐진 곳으로 간다', '스토리 좋은 게임', /스토리/),
      need('모두가 다녀갔다는 이름난 문으로 간다', '명작 게임', /역대 최고|명작|꼭 해봐야/),
      need('지금 사람들이 몰려 있는 곳으로 간다', '요즘 인기 게임', /요즘|올해|순위|인기 있는/),
      need('지도에 없는 작은 가게로 간다', '인디 게임', /인디/),
      { label: '무엇이든 좋다', reads: '가리지 않음', f: () => true }] },
    toll: { name: '가격', say: '문지기가 통행료를 내라고 합니다.', opts: [
      free(need('돈 안 드는 길로 돌아간다', '무과금으로 할 만한 게임', /무과금|무료/)),
      rest('내고 지나간다', '무과금으로 할 만한 게임 제외')] },
    body: { name: '운동', say: '길이 끊기고 흔들리는 줄다리 하나만 걸려 있습니다.', opts: [
      need('줄을 붙잡고 온몸으로 버티며 건넌다', '운동되는 게임', /운동/),
      rest('힘 안 드는 길로 돌아간다', '운동되는 게임 제외')] },
    art: { name: '그래픽', say: n => `길동무 ${['', '', '둘', '셋'][n]}이 기다리고 있습니다. 누구와 가시겠습니까?`, pics: ['pixel', 'flat', 'solid'], opts: [
      st('네모난 점으로 찍은 길동무', '도트 그래픽', 3, g => g[3] === '도트'),
      st('종이처럼 납작한 길동무', '2D 그래픽', 3, g => g[3] === '2D'),
      st('공처럼 둥근 길동무', '3D 그래픽', 3, g => g[3] === '3D')] },
    mood: { name: '분위기', say: '안으로 들어서자 하늘이 열립니다. 어느 하늘 아래로 가시겠습니까?', opts: [
      st('솜사탕 같은 구름과 무지개 아래로 간다', '밝고 아기자기한 분위기', 9, g => g[9].includes('밝음')),
      st('핏빛 달과 까마귀 떼 아래로 간다', '어둡고 무거운 분위기', 9, g => g[9].includes('어둠')),
      st('빌딩 사이를 나는 차와 네온 간판 아래로 간다', 'SF 배경', 9, g => g[9].includes('미래')),
      st('떠 있는 성과 날아가는 용 아래로 간다', '판타지 배경', 9, g => g[9].includes('마법')),
      st('늘 보던 그냥 하늘 아래로 간다', '현실 배경', 9, g => !g[9].length)] },
    fight: { name: '전투', say: '앞에 적이 나타났습니다. 무엇을 집어 드시겠습니까?', opts: [
      st('총을 집어 든다', '슈팅', 2, has('슈팅')),
      st('칼을 뽑아 든다', '액션·RPG', 2, g => !has('슈팅')(g) && has('액션', 'RPG')(g)),
      { ...st('아무것도 들지 않는다. 돌아갈 길을 찾는다', '전투 없는 게임', 2, not(has('슈팅', '액션', 'RPG'))), no: /전투|싸움|처치|사격/ }] },
    dark: { name: '공포', say: '불이 꺼졌습니다. 안쪽에서 무언가 긁는 소리가 납니다.', opts: [
      st('소리 나는 쪽으로 간다', '공포', 2, has('공포')),
      { ...st('불 켜진 길로 돌아 나온다', '공포 제외', 2, not(has('공포'))), no: /공포|호러|무서/ }] },
    camp: { name: '정착', say: '빈 터가 나왔습니다. 물이 흐르고 나무가 있습니다.', opts: [
      st('집을 짓고 눌러앉는다', '생존·제작·경영', 2, has('생존·제작', '시뮬·경영')),
      st('물만 마시고 계속 간다', '생존·제작·경영 제외', 2, not(has('생존·제작', '시뮬·경영')))] },
    riddle: { name: '두뇌', say: '문에 자물쇠 대신 수수께끼가 적혀 있습니다.', opts: [
      st('앉아서 끝까지 풀어 본다', '퍼즐·전략', 2, has('퍼즐', '전략')),
      st('수수께끼는 됐다. 옆 샛길로 돌아간다', '퍼즐·전략 제외', 2, not(has('퍼즐', '전략')))] },
    fall: { name: '재도전', say: '함정을 밟았습니다. 가진 것을 다 잃고 입구에서 눈을 뜹니다.', opts: [
      st('좋다. 이번엔 다른 길로 간다', '로그라이크', 2, has('로그라이크')),
      st('잃은 것이 아깝다. 아까 그 자리로 돌아가고 싶다', '로그라이크 제외', 2, not(has('로그라이크')))] },
    play: { name: '플레이 길이', say: '쉼터 탁자에 누군가 두고 간 물건이 있습니다. 무엇을 집어 드시겠습니까?', opts: [
      st('주사위를 집어 한 판 굴리고 간다', '한 판씩 하는 게임', 5, g => g[5] === '판'),
      st('두꺼운 책을 집어 마지막 장까지 읽는다', '엔딩이 있는 게임', 5, g => g[5] === '편'),
      st('씨앗을 집어 심어 두고 날마다 들여다본다', '끝없이 오래 하는 게임', 5, g => g[5] === '해')] },
    // 취향을 묻는 길이 아니다: 여기서 나갈지, 갈림길을 더 지나며 출구를 더 좁힐지
    sign: { say: '멀리 출구 표지가 보입니다.', opts: [
      { label: '출구로 나간다', reads: '여기서 나감', exit: true, f: () => true },
      { label: '아직이다. 더 돌아다닌다', reads: '갈림길 더 지나기', more: true, f: () => true }] },
  };

  // 같은 것을 캐묻는 다른 장면: 항목마다 소품·상황·대사·선택지가 전혀 다른 장면을 네 벌 더 둔다(판마다 섞어 뽑는다).
  // [대사, 선택지 글, 장면 이름, 뜻]. 뜻이 없으면 선택지 순서와 읽는 뜻이 Q와 같다(하나 고르기).
  // 뜻이 있으면 묻는 방식이 다르다: 선택지마다 그 답이 손을 들어 주는 Q의 선택지 번호들(하나를 받아들일지 · 하나를 버릴지 · 둘로만 가르기).
  const two = n => ['', '', '둘', '셋'][n];
  const ALT = {
    bag: [['쉬어 갈 자리가 여럿 있습니다. 어디에 자리를 잡으시겠습니까?', ['책상 앞 의자에 바로 앉는다', '낡은 걸상에 걸터앉는다. 오래된 것이 편하다', '긴 의자에 기대 멀찍이 본다', '앉지 않는다. 선 채로 손에 든 것을 본다', '누워서 눈을 가린다', '어디든 상관없다'], 'bag2'],
      ['다음 쉼터까지는 한참 걸어야 합니다. 주머니 속 놀잇감은 언제 꺼내시겠습니까?', ['걸으면서 꺼내 든다', '쉼터에 닿아 자리를 잡은 뒤에 꺼낸다'], 'bag3', [[3], [0, 1, 2, 4]]],
      ['장비 장수가 좌판을 폈습니다. "새것으로 갖추고 가시오."', ['값을 치르고 좋은 것으로 새로 갖춘다', '됐다. 지금 것이 돌아가는 만큼만 한다'], 'bag4', [[0, 2, 3, 4], [1]]],
      ['눈을 다 가리는 투구가 받침대에 놓여 있습니다. 쓰면 다른 세상 한가운데에 서게 된다고 합니다.', ['머리에 써 본다', '눈은 뜨고 다니겠다. 두고 간다'], 'bag5', [[4], [0, 1, 2, 3]]]],
    who: [['모닥불가에 두 사람이 둘러앉아 있습니다. 걸상 하나가 비어 있습니다.', ['빈 걸상에 끼어 앉는다', '불빛 밖으로 돌아서 지나간다'], 'who2'],
      ['짐수레가 길을 막고 있습니다. 한 사람이 혼자 밀고 있습니다.', ['옆에 붙어 같이 민다', '수레 옆 틈으로 혼자 빠져나간다'], 'who3'],
      ['쉼터 벽에 먼저 지나간 사람들이 남긴 쪽지가 빼곡합니다.', ['나도 한 줄 적어 붙이고 답을 기다린다', '읽지 않고 지나간다'], 'who4'],
      ['한 사람이 놀이판을 펴 놓고 맞상대를 기다립니다.', ['맞은편에 앉아 한 판 겨룬다', '혼자 갈 길을 간다'], 'who5']],
    first: [['받침대에 안내서가 펼쳐져 있습니다. "처음 온 사람은 읽고 가시오."', ['첫 장부터 차근차근 읽고 간다', '덮어 두고 몸으로 부딪쳐 본다'], 'first2'],
      ['길목에서 길잡이가 묻습니다. "이런 곳은 처음이오?"', ['그렇다. 쉬운 길부터 알려 달라고 한다', '아니다. 알아서 가겠다고 한다'], 'first3'],
      ['길 떠날 채비를 하는 곳입니다. 연습용 나무칼과 날 선 진짜 칼이 놓여 있습니다.', ['나무칼을 들고 허수아비부터 쳐 본다', '진짜 칼을 차고 바로 나선다'], 'first4'],
      ['나무 궤짝이 층층이 쌓여 있습니다. 팻말에 "익히고 가시오"라고 적혀 있습니다.', ['몇 번 넘어 보며 익히고 간다', '건너뛰고 본 길로 바로 간다'], 'first5']],
    want: [['벽에 이름이 빼곡히 새겨져 있습니다. 다녀간 사람마다 "이 방은 꼭 들르시오"라고 새기고 갔습니다.', ['나도 그 방에 들른다', '남들이 다 간 곳은 건너뛴다'], 'want2', [[1], [3]]],
      ['소원을 비는 샘이 있습니다. 동전을 던지며 무엇을 비시겠습니까?', ['한번 들으면 못 잊을 이야기', '누구나 엄지를 드는 걸작', '지금 가장 떠들썩한 소문', '나만 아는 숨은 보석', '뭐든 좋다. 재미만 있으면 된다'], 'want3'],
      ['이야기꾼이 책을 펴고 긴 이야기를 막 시작합니다. 끝나려면 밤이 깊어야 합니다.', ['앉아서 끝까지 듣는다', '첫머리만 듣고 일어난다'], 'want4', [[0], [1, 2, 3]]],
      ['좌판이 둘입니다. 한쪽에는 사람들이 줄을 섰고, 한쪽에는 아무도 없습니다.', ['무엇을 파는지 몰라도 줄 끝에 선다', '아무도 없는 좌판으로 간다'], 'want5', [[2], [3]]]],
    toll: [['상자가 둘 있습니다. 하나는 열려 있고, 하나는 열쇠를 사야 열립니다.', ['열린 상자 것만 챙긴다', '값을 치르고 잠긴 상자를 연다'], 'toll2'],
      ['장수가 말합니다. "맛보기 당근은 공짜, 차린 한 상은 은화 한 닢이오."', ['공짜 당근만 집어 먹고 간다', '은화를 내고 한 상 받는다'], 'toll3'],
      ['쉼터입니다. 짚더미는 그냥 누워도 되고, 침대는 은화 한 닢입니다.', ['짚더미에 누워 쉰다', '은화를 내고 침대에서 잔다'], 'toll4'],
      ['앞길이 어둡습니다. 바닥에 누가 버린 몽당 횃불이 있고, 좌판에서는 새 등을 팝니다.', ['버려진 횃불을 주워 든다', '값을 치르고 새 등을 산다'], 'toll5']],
    body: [['가파른 돌계단입니다. 옆에는 줄에 매달린 승강 궤짝이 있습니다.', ['숨이 차도록 뛰어 올라간다', '궤짝에 앉아 편히 올라간다'], 'body2'],
      ['돌무더기가 길을 막았습니다. 곡괭이 한 자루가 꽂혀 있습니다.', ['곡괭이를 뽑아 땀나게 깨부순다', '옆 틈으로 몸을 비집고 지나간다'], 'body3'],
      ['쇠창살이 내려와 길을 막았습니다. 옆에 감아 올리는 손잡이가 있습니다.', ['손잡이를 힘껏 돌려 창살을 올린다', '힘쓰기 싫다. 창살 없는 먼 길로 돌아간다'], 'body4'],
      ['빈터에서 두 사람이 박자에 맞춰 몸을 흔들고 있습니다.', ['끼어들어 땀나게 같이 춘다', '서서 구경하다 간다'], 'body5']],
    art: [['벽 한쪽이 네모난 색 돌로만 찍혀 있습니다. 그 문 너머는 풀도 구름도 온통 네모난 점이라고 합니다.', ['들어가서 걸어 본다', '눈이 아프다. 지나친다'], 'art2', [[0], [1, 2]]],
      [n => `창이 ${two(n)} 나 있습니다. 같은 바깥이 창마다 다르게 보입니다. 하나는 덧문을 닫아야 합니다.`, ['네모난 점으로 보이는 창을 닫는다', '종이 그림처럼 납작하게 보이는 창을 닫는다', '손에 잡힐 듯 입체로 보이는 창을 닫는다'], 'art3', [[1, 2], [0, 2], [0, 1]]],
      ['긴 벽에 붓으로 그린 납작한 그림이 이어집니다. 그림 속 길이 이쪽 바닥까지 칠해져 있습니다.', ['칠해진 길을 따라 그림 속으로 들어가 본다', '힐끗 보고 지나간다'], 'art4', [[1], [0, 2]]],
      ['사람 모양 조각상이 둘 서 있습니다. 그림과 달리 옆모습도 뒷모습도 볼 수 있습니다.', ['그림보다 입체가 좋다. 한 바퀴 돌며 본다', '입체보다 그림이 좋다. 그냥 지나간다'], 'art5', [[2], [0, 1]]]],
    mood: [['쉴 자리가 둘 있습니다. 등불이 환하게 켜진 자리, 촛불 하나 남은 컴컴한 자리.', ['환한 자리에 앉아 쉰다', '컴컴한 자리에 앉아 쉰다'], 'mood2', [[0], [1]]],
      [n => `책 ${n}권이 펼쳐 달라는 듯 세워져 있습니다. 어느 책을 펴시겠습니까?`, ['꽃밭이 그려진 알록달록한 그림책', '검은 표지에 손자국이 찍힌 괴담집', '별과 기계 도면이 가득한 책', '용과 마법사가 싸우는 옛이야기', '옆집 사람이 쓴 평범한 일기'], 'mood3'],
      ['좌판에 낯선 물건이 둘 놓여 있습니다. 불빛 단추가 달린 쇠 장치와 별 무늬가 새겨진 지팡이입니다.', ['쇠 장치를 집어 단추를 눌러 본다', '지팡이를 집어 휘둘러 본다', '둘 다 두고 지나간다'], 'mood4', [[2], [3], [0, 1, 4]]],
      ['바닥에 빛나는 마법진이 그려져 있습니다. 가운데 서면 용과 성이 있는 곳으로 간다고 합니다.', ['그런 곳이라면 가 보고 싶다. 한가운데에 선다', '마법 이야기는 됐다. 밟지 않고 돌아간다'], 'mood5', [[3], [0, 1, 2, 4]]]],
    fight: [['훈련장에 허수아비 과녁이 서 있습니다. 솜씨를 보이라고 합니다.', ['멀찍이서 겨눠 맞힌다', '달려들어 베어 넘긴다', '건드리지 않고 지나간다'], 'fight2'],
      ['장터 놀이판입니다. 통 위에 사과 하나가 놓여 있습니다.', ['멀리서 쏘아 떨어뜨린다', '다가가 단칼에 가른다', '놀이는 됐다. 사과나 하나 얻어먹는다'], 'fight3'],
      ['무기고입니다. 걸이와 궤짝에 무기가 가득합니다.', ['쓸 만한 것을 골라 든다', '빈손으로 지나간다'], 'fight4', [[0, 1], [2]]],
      ['방패 하나가 세워져 있습니다. "드는 자가 맨 앞에 선다."', ['방패를 들고 맨 앞에 선다', '무겁다. 두고 간다'], 'fight5', [[1], [0, 2]]]],
    dark: [['어둠 속에서 사슬 감긴 궤짝이 덜컹거립니다. 안에서 누가 두드립니다.', ['사슬을 풀고 열어 본다', '못 들은 척 불빛 쪽으로 간다'], 'dark2'],
      ['불이 꺼지고 솥 하나만 혼자 끓습니다. 김 속에서 얼굴이 어른거립니다.', ['다가가 얼굴을 들여다본다', '눈을 돌리고 밝은 길로 나온다'], 'dark3'],
      ['복도 끝 문이 저절로 조금 열립니다. 틈으로 눈빛이 보였다가 사라집니다.', ['문을 밀고 들어가 본다', '문을 닫고 다른 길로 돌아간다'], 'dark4'],
      ['받침대 위 책에 "혼자서는 읽지 말 것"이라고 적혀 있습니다. 촛불이 흔들립니다.', ['촛불 아래서 끝까지 읽는다', '책을 덮고 지나간다'], 'dark5']],
    camp: [['불 꺼진 대장간입니다. 모루와 연장이 그대로 놓여 있습니다.', ['불을 피우고 쓸 것을 직접 만든다', '구경만 하고 지나간다'], 'camp2'],
      ['주인 없는 밭과 빈 좌판이 있습니다.', ['밭을 일구고 거둔 것을 좌판에 내다 판다', '당근 하나만 뽑아 먹고 간다'], 'camp3'],
      ['짐수레 한 대가 주저앉은 채 버려져 있습니다. 옆에 연장과 널빤지가 있습니다.', ['연장을 들고 고쳐서 끌고 간다', '수레는 두고 맨몸으로 간다'], 'camp4'],
      ['주인 없는 주막입니다. 솥과 잔은 그대로 있습니다.', ['솥에 불을 올리고 손님을 받는다', '물 한 잔만 마시고 간다'], 'camp5']],
    riddle: [['탁자에 두다 만 판이 놓여 있습니다. "한 수면 끝난다"고 적혀 있습니다.', ['앉아서 그 한 수를 찾는다', '판을 엎고 지나간다', '판은 그대로 두고 지나간다'], 'riddle2', [[0], [1], [1]]],
      ['책장이 길을 막고 있습니다. 책등에 숫자가 적혀 있습니다.', ['순서를 따져 책을 하나씩 뽑는다', '책장을 통째로 밀어 넘어뜨린다', '책장 옆 틈으로 비집고 지나간다'], 'riddle3', [[0], [1], [1]]],
      ['바닥에 무늬가 새겨진 발판이 깔려 있습니다. 잘못 밟으면 꺼진다고 합니다.', ['무늬를 살펴 밟을 순서를 알아낸다', '눈 딱 감고 내달린다'], 'riddle4'],
      ['탁자에 이 미로의 지도와 말 몇 개가 놓여 있습니다.', ['말을 놓아 가며 갈 길을 미리 짠다', '지도는 덮고 일단 걷는다'], 'riddle5']],
    fall: [['공들여 빚은 항아리가 눈앞에서 산산이 깨졌습니다.', ['잘됐다. 새 흙으로 다르게 빚는다', '아깝다. 조각을 주워 원래대로 붙이고 싶다'], 'fall2'],
      ['눈을 뜨니 침대 위입니다. 지나온 길도 얻은 것도 꿈처럼 사라졌습니다.', ['잘됐다. 새 길이 궁금하다', '아쉽다. 눈을 감고 아까 그 꿈으로 돌아가고 싶다'], 'fall3'],
      ['방금 지나온 방을 돌아보니 안이 통째로 바뀌어 있습니다. 들어갈 때마다 달라지는 방입니다.', ['재미있다. 몇 번 더 드나들어 본다', '어지럽다. 바뀌지 않는 길로 돌아간다'], 'fall4'],
      ['지렛대가 셋 있습니다. 문 위에 "틀리면 처음부터"라고 적혀 있습니다.', ['틀리면 다시 오면 된다. 하나 당겨 본다', '처음부터는 싫다. 다른 길로 돌아간다'], 'fall5']],
    play: [['주막 상이 차려져 있습니다. 어떻게 드시겠습니까?', ['한 잔 쭉 들이켜고 바로 일어난다', '차례로 나오는 한 상을 마지막 접시까지 비운다', '퍼도 퍼도 줄지 않는 솥 앞에 눌러앉는다'], 'play2'],
      ['놀이판 주인이 부릅니다. "한 판은 금방 끝나오."', ['딱 한 판만 하고 일어난다', '금방 끝나는 놀이는 됐다. 먼 길을 마저 간다'], 'play3', [[0], [1, 2]]],
      ['밭에 누가 심어 둔 싹이 있습니다. 팻말에 "날마다 물을 주시오"라고 적혀 있습니다.', ['날마다 들러 물을 주기로 한다', '한 번 주고 제 갈 길을 간다'], 'play4', [[2], [0, 1]]],
      ['긴 계단 꼭대기에 "끝"이라고 적힌 문이 보입니다. 한참 올라가야 합니다.', ['끝을 볼 때까지 올라간다', '중간에서 놀다 내려온다'], 'play5', [[1], [0, 2]]]],
    sign: [['출구 표지가 보입니다. 길은 아직 더 이어집니다.', ['이쯤에서 나간다', '더 걸어 본다']],
      ['저 앞이 출구입니다. 옆으로 샛길도 하나 있습니다.', ['출구로 곧장 간다', '샛길로 더 돌아본다']]],
  };
  // 한 항목은 서로 다른 장면으로 두 번, 답이 한쪽으로 모이지 않으면 세 번 묻는다. 벌 번호: 0 = Q의 글, k = ALT[k-1]
  const vmap = (q, v) => (v && ALT[q][v - 1][3]) || Q[q].opts.map((_, i) => [i]); // 그 벌의 선택지마다 손을 들어 주는 Q의 선택지들
  const liveAt = (s, q, v) => vmap(q, v).map((_, i) => i).filter(i => vmap(q, v)[i].some(k => any(s.left, Q[q].opts[k])));
  const tally = (vs, s, q) => { const c = {}; for (const v of vs) for (const k of v.for) if (any(s.left, Q[q].opts[k])) c[k] = (c[k] || 0) + 1; // 이미 길이 끊긴 쪽은 세지 않는다
    const max = Math.max(0, ...Object.values(c)); return [Object.keys(c).filter(k => c[k] === max).map(Number), max]; }; // [가장 많이 손 든 선택지들, 그 수]
  // 아직 안 쓴 벌 가운데 지금 물을 수 있는 것. 앞서 기운 쪽을 바로 되묻는 벌이 먼저, 하나 고르기를 잇달아 묻는 것은 맨 뒤
  const cands = (s, q) => { const vs = s.votes?.[q] || [], [W] = tally(vs, s, q), lead = W.length === 1 ? W[0] : -1, m = v => v && ALT[q][v - 1][3], pp = vs.length && !m(vs.at(-1).v);
    const rank = v => !vs.length ? 0 : m(v) ? (m(v).some(ks => ks.length === 1 && ks[0] === lead) ? 0 : 1) : pp ? 2 : 0;
    return (s.ord?.[q] || [0, ...ALT[q].map((_, k) => k + 1)])
      .filter(v => !vs.some(x => x.v === v) && liveAt(s, q, v).length > 1)
      .map((v, i) => [rank(v), i, v]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); };
  const nth = (s, q) => q === 'sign' ? s.v?.sign || 0 : cands(s, q)[0] ?? 0;
  const alt = (s, q) => ALT[q]?.[nth(s, q) - 1]; // 이번에 물을 벌(0이면 Q의 글)
  for (const s of Object.values(Q)) for (const o of s.opts) if (o.rest) { const all = s.opts.flatMap(x => x.idx || []); o.f = g => !all.some(i => i in g[1]); }

  // 들어가기 전에 고르는 것: 어디서(기기), 어떤 게임(니즈 갈림길의 것과 GenRank 질문에 있는 장르). q·k = 그 답에 해당하는 갈림길과 선택지
  const WHERE = ['PC', '저사양 노트북', '콘솔', '모바일', 'VR'].map((label, k) => ({ label, reads: Q.bag.opts[k].reads, idx: Q.bag.opts[k].idx }));
  const WHAT = [
    ...[['who', 0], ['first', 0], ['want', 0], ['want', 1], ['want', 2], ['want', 3], ['toll', 0], ['body', 0]]
      .map(([q, k]) => ({ q, k, reads: Q[q].opts[k].reads, idx: Q[q].opts[k].idx })),
    { q: 'who', k: 0, reads: 'MMORPG', idx: qi(/MMORPG/) }, { reads: '수집형 RPG', idx: qi(/수집형/) }].map((o, i) => ({ ...o, i, label: o.reads }));
  const on = (g, o) => o.idx.some(i => i in g[1]);
  const enter = (g, where, os) => (!where.length || where.some(k => on(g, WHERE[k])))
    && (!os.length || os.some(o => on(g, o) && !(o.q === 'toll' && !where.includes(3) && PHONE_FREE.includes(g[2]))));

  const NEED = ['who', 'first', 'want', 'toll', 'body'], TASTE = ['art', 'mood', 'fight', 'play'], TAG = ['dark', 'camp', 'riddle', 'fall'];
  const sizes = (q, left) => Q[q].opts.filter(o => any(left, o)).map(o => left.filter(o.f).length);
  // 순서: 짐(기기) → 니즈(셋까지)와 취향 → 그 밖. 출구가 다섯 이하로 줄거나 항목 다섯이 정해지면 출구 표지가 한 번 나온다.
  // more: 출구 표지에서 고른 것(없음 = 아직 안 나옴, false = 나간다, true = 더 돌아다닌다 → 가를 길이 남아 있는 동안 계속)
  const askable = (s, q) => !s.asked.includes(q) && sizes(q, s.left).length > 1 && sizes(q, s.left).some(n => n < s.left.length) && cands(s, q).length > 0; // 실제로 갈리는 길이 있어야 묻는다
  function nextQ(s) {
    const { left, asked, more, last } = s, V = s.votes || {};
    const ok = q => askable(s, q);
    if (!s.log.length && ok('bag')) return 'bag';
    if (more === false) return null;
    const pend = Object.keys(V).filter(ok), wait = pend.filter(q => q !== last); // 한 번 물은 항목: 다른 항목을 하나 사이에 두고 다른 장면으로 다시 묻는다
    if (wait.length) return wait[0];
    // 가장 큰 덩어리가 가장 작게 남는 상황을 고른다     // (거르지 않는 길은 덩어리로 세지 않는다)
    const big = q => Math.max(...sizes(q, left).filter(n => n < left.length), 0) || left.length;
    const best = a => a.sort((x, y) => big(x) - big(y))[0], fresh = q => ok(q) && !V[q];
    const n = [...asked, ...pend].filter(q => NEED.includes(q)).length < 3 ? NEED.filter(fresh) : [], taste = TASTE.filter(fresh), tag = TAG.filter(fresh);
    const stop = more == null && (left.length <= 5 || s.dec.length >= 5); // 출구가 다섯 이하로 줄거나 항목 다섯이 정해지면 새 항목은 그만 꺼낸다
    if (stop || (!n.length && !taste.length && !tag.length)) return pend[0] || (stop && (n.length || taste.length || tag.length) ? 'sign' : null); // 묻던 항목을 마저 정한 뒤 출구 표지
    if (rnd) { const pl = [...n, ...taste], a = pl.length ? pl : tag; return a[Math.floor(rnd() * a.length)]; } // 니즈와 취향을 섞어 뽑고, 다 쓰면 그 밖
    return n.length ? best(n) : taste[0] || best(tag);
  }

  const top1 = (g, i) => D.P[g[0]][i].reduce((t, x) => t + x[2], 0) / D.P[g[0]][i].length; // 추천한 AI들의 순서 평균(줄 세우기에만 쓴다)
  const byAI = g => (x, y) => g[1][y] - g[1][x] || top1(g, x) - top1(g, y);
  // 정한 기기와 다른 기기를 물은 질문(PC를 골랐는데 "모바일 게임 추천해 줘")은 제목으로 쓰지 않는다. 컴퓨터와 노트북은 같은 기기로 본다
  const kin = k => k < 2 ? [0, 1] : [k], devs = k => Q.bag.opts[k].idx || [];
  const alien = s => {
    const w = s.dec.find(d => d.q === 'bag' && d.kind !== 'free')?.w; if (!w) return () => false;
    const mine = w.flatMap(kin);
    return i => !mine.some(k => devs(k).includes(i)) && [0, 1, 2, 3, 4].some(k => devs(k).includes(i));
  };
  // 이 게임의 제목 질문: 고른 길에 묶인 질문(없으면 전부) 중 가장 많은 AI가, 같으면 순서가 더 앞인 질문
  const onPath = (g, s) => { const no = alien(s); return [...new Set(s.mine.flat())].filter(i => i in g[1] && !no(i)).sort(byAI(g)); };
  const askOf = (g, s) => { const no = alien(s), a = Object.keys(g[1]).map(Number).sort(byAI(g)); return onPath(g, s)[0] ?? a.find(i => !no(i)) ?? a[0]; };
  // 출구 순서: 정한 취향에 맞는지 모르는 칸이 적은 게임부터, 그다음 그 질문의 AI 추천(몇 곳, 몇 번째)으로 세운다
  const colsOf = s => s.dec.filter(d => d.kind !== 'free').map(d => Q[d.q]?.opts[d.w[0]]?.col).filter(Boolean); // 정한 취향들이 읽은 칸
  const sorted = s => {
    const cols = colsOf(s);
    return s.left.map(g => { const i = askOf(g, s); return { g, path: onPath(g, s).length > 0, ais: g[1][i], rank: top1(g, i), gaps: cols.filter(c => blank(g, c)).length }; })
      .sort((a, b) => a.gaps - b.gaps || b.path - a.path || b.ais - a.ais || a.rank - b.rank || !!b.g[2] - !!a.g[2]).map(x => x.g);
  };

  // i: 그 장면의 선택지 번호, for: 그 답이 손을 들어 주는 Q의 선택지들
  const live = (s, q) => {
    const v = nth(s, q), a = ALT[q]?.[v - 1];
    return (q === 'sign' ? [0, 1] : liveAt(s, q, v)).map(i => ({
      i, label: a ? a[1][i] : Q[q].opts[i].label, pic: a ? undefined : Q[q].pics?.[i], for: q === 'sign' ? [i] : vmap(q, v)[i] }));
  };
  // 대사는 지금 남은 길 수를 말한다(길동무)
  const say = (s, q) => { const t = alt(s, q)?.[0] || Q[q].say; const l = live(s, q); return typeof t === 'function' ? t(l.length, l.map(o => o.i)) : t; }; // 대사는 지금 남은 길만 말한다
  // 이 게임의 기록에서 다른 데서는 보기 어려운 사실 한 줄. i = 지금 보여 주는 질문. D.Z(일부 질문에서 뺀 게임)에는 '뿐'이라고 말하지 않는다
  const fact = (g, i) => {
    const ais = new Set(Object.values(D.P[g[0]]).flat().map(x => x[0])), sure = !D.Z?.includes(g[0]), name = k => D.A[k];
    if (sure && ais.size === 1) return `최근 ${D.W.length}주 미로에 쓰인 질문 전체에서 추천한 AI: ${name([...ais][0])} 한 곳`;
    if (sure && ais.size === D.A.length - 1) return `최근 ${D.W.length}주 미로에 쓰인 질문 전체에서 추천하지 않은 AI: ${D.A.find((_, k) => !ais.has(k))} 한 곳`;
    const o = Object.keys(g[1]).map(Number).filter(x => x !== i).sort(byAI(g))[0];
    if (o != null) { const a = [...new Set(D.P[g[0]][o].map(x => name(x[0])))]; return `다른 질문 “${QS[o]}”에 추천한 AI ${a.length}곳: ${a.join(', ')}`; }
    return sure ? `최근 ${D.W.length}주 미로에 쓰인 질문 중 이 질문에서만 추천` : '';
  };
  const shown = x => label(x[0], SM[x[2]]?.[1], N[x[0]]);
  return {
    Q, ALT, QS, total: R.length, say, fact,
    // 지금 살피는 항목: 한 번 답했지만 아직 정해지지 않은 것(점 n개 중 of개가 차면 정해진다)
    prog: s => Object.keys(s.votes).filter(q => askable(s, q)).map(q => ({ q, name: Q[q].name, n: s.votes[q].length, of: s.votes[q].length < 2 ? 2 : 3 })),
    // 퀘스트: a에서 답 하나를 골라 b가 됐을 때 알릴 것. 처음 살피기 시작하면 { q }, 정해지면 { q, got: 읽은 취향, ai }, 그 밖에는 null
    // ai: 그 취향을 직접 물은 GenRank 질문 하나와, 그 질문에 이런 게임을 추천한 AI 수. 그런 질문이 없는 취향(그래픽·분위기 등)과 하나로 정해지지 않았거나 제외한 취향은 null. 게임 이름은 출구에서만 보인다
    answer(b) {
      const d = b.dec.at(-1); if (d.kind !== 'has') return null;
      const os = d.w.map(k => Q[d.q].opts[k]), gs = R.filter(g => os.some(o => (o.hit || o.f)(g))), no = alien(b);
      const lead = i => (LEAD.findIndex(t => QS[i].includes(t)) + 1) || 99, n = i => new Set(gs.flatMap(g => i in g[1] ? D.P[g[0]][i].map(x => x[0]) : [])).size;
      const x = os.flatMap(o => o.idx || []).filter(i => !no(i)).map(i => [i, n(i)]).filter(x => x[1]).sort((x, y) => lead(x[0]) - lead(y[0]) || y[1] - x[1])[0];
      return x ? { q: QS[x[0]], n: x[1], of: D.A.length } : null;
    },
    quest(a, b) {
      const e = b.log.at(-1); if (e.meta) return null;
      if (b.asked.length === a.asked.length) return b.votes[e.q].length === 1 && askable(b, e.q) ? { q: e.q } : null;
      return { q: e.q, got: tagOf(b.dec.at(-1)), ai: this.answer(b) };
    },
    scene: (s, q) => alt(s, q)?.[2] || q, // 이 판에서 세울 장면(소품) 이름
    where: WHERE, what: where => WHAT.filter(o => R.filter(g => enter(g, where, [o])).length > 5), // 출구가 다섯 이하면 미로가 바로 끝나므로 내놓지 않는다
    // where, what: 들어가기 전에 고른 번호들(비어 있으면 모두). 고른 것 중 하나에라도 맞는 게임만 남는다. 어떤 게임인지 골랐으면 그 목록에 있던 항목은 고르지 않은 것까지 다시 묻지 않는다
    start(where = [], what = []) {
      const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
      const os = WHAT.filter(o => what.includes(o.i)), a = where.flatMap(k => WHERE[k].idx), b = os.flatMap(o => o.idx), both = a.filter(i => b.includes(i));
      const qs = [...new Set(os.map(o => o.q).filter(Boolean))], one = qs.length === 1 && os.every(o => o.q); // 고른 종류가 모두 한 항목의 것이면 그 항목의 답이다
      const inn = where.length ? R.filter(g => enter(g, where, [])).length : R.length, end = where.length || os.length ? R.filter(g => enter(g, where, os)).length : R.length;
      const said = (q, name, w, list, before, after) => ({
        before, after, q, name, kind: list.length > 1 ? 'any' : 'has', tags: list.map(o => o.reads), w, picks: ['초기 선택'], against: [], n: 1, of: 1,
        t: list.map(o => o.reads).join(' · '), split: false, soft: false, src: 'ai' });
      return {
        left: where.length || os.length ? R.filter(g => enter(g, where, os)) : R,
        asked: [...(where.length ? ['bag'] : []), ...(os.length ? NEED : [])], log: [], votes: {},
        mine: both.length ? [both] : [a, b].filter(x => x.length),
        dec: [
          ...(where.length ? [said('bag', Q.bag.name, where, where.map(k => WHERE[k]), R.length, inn)] : []),
          ...(os.length ? [said(one ? qs[0] : 'what', '찾는 게임', one ? [...new Set(os.map(o => o.k))] : [], os, inn, end)] : [])],
        v: rnd ? { sign: Math.floor(rnd() * 3) } : {}, ord: rnd ? Object.fromEntries(Object.keys(Q).map(q => [q, mix([0, ...ALT[q].map((_, k) => k + 1)])])) : {} };
    },
    next: nextQ,
    // 지금 고를 수 있는 길(남은 게임이 하나라도 있는 길)
    live,
    // 한 번 고른 것으로는 정하지 않는다. 답마다 손을 들어 준 쪽을 세어, 한쪽이 두 번 꼽히면 그 길로 정한다.
    // 세 번 물어도 모이지 않으면 가장 많이 꼽힌 쪽들을 다 남긴다(그것이 남은 길 전부면 거르지 않는다).
    choose(s, q, i) {
      const v = nth(s, q), a = ALT[q]?.[v - 1], lab = a ? a[1][i] : Q[q].opts[i].label, e = { q, i, meta: q === 'sign', say: say(s, q), label: lab, before: s.left.length, after: s.left.length };
      if (q === 'sign') return { ...s, last: q, more: !Q[q].opts[i].exit, log: [...s.log, e] };
      const vs = [...(s.votes[q] || []), { v, i, for: vmap(q, v)[i], label: lab }], votes = { ...s.votes, [q]: vs }, [W, max] = tally(vs, s, q);
      if (!(max >= 2 && W.length === 1) && vs.length < 3 && cands({ ...s, votes }, q).length) return { ...s, votes, last: q, log: [...s.log, e] };
      // 돈 안 드는 길로 정했으면, 기기가 휴대폰이나 '아무거나'로 정해진 때만 모바일만 무료인 게임을 남긴다
      const won = k => k === q ? W : s.dec.find(d => d.q === k)?.w || [], buy = won('toll').join() === '0' && !won('bag').some(k => k === 3 || k === 5);
      const os = W.map(k => Q[q].opts[k]), pass = (W.length ? s.left.filter(g => os.some(x => x.f(g))) : s.left).filter(g => !(buy && PHONE_FREE.includes(g[2])));
      // 정한 취향 가운데 두 칸 넘게 모르는 게임은, 전부 확인된 게임이 남아 있을 때만 뺀다(모르는 게임만 끝까지 남는 것을 막는다)
      const cols = [...colsOf(s), ...(os[0]?.col ? [os[0].col] : [])], gaps = g => cols.filter(c => blank(g, c)).length, left = pass.some(g => !gaps(g)) ? pass.filter(g => gaps(g) < 2) : pass;
      const free = os.find(x => !x.idx && !x.rest && !x.st) || (os.length !== 1 && left.length === s.left.length && { reads: '가리지 않음', mixed: true }); // mixed: 답이 여러 갈래라 거르지 않았다
      const real = Q[q].opts.map((_, k) => k).filter(k => { const o = Q[q].opts[k]; return o.idx || o.rest || o.st; }), out = real.filter(k => !W.includes(k));
      const one = os.length === 1, no = one && (!!os[0].rest || /제외$/.test(os[0].reads));
      const kind = free ? 'free' : one ? (no ? 'not' : 'has') : out.length && vs.every(x => x.for.length > 1) ? 'not' : 'any'; // 답이 전부 "이것만 아니면" 꼴일 때만 뺀 것으로 읽는다. 하나씩 다르게 고른 것은 어느 쪽이든
      const tags = free ? [free.reads] : kind === 'not' ? (one ? [os[0].reads.replace(/ 제외$/, '')] : out.map(k => Q[q].opts[k].reads)) : os.map(x => x.reads);
      const yes = x => kind === 'has' || one ? x.for.includes(W[0]) : kind === 'not' ? !x.for.some(k => out.includes(k)) : true; // 그렇게 읽히는 쪽으로 고른 답인가
      const d = { q, name: Q[q].name, kind, mixed: !!free.mixed, tags, w: W,
        picks: vs.filter(yes).map(x => x.label), against: vs.filter(x => !yes(x)).map(x => x.label), n: vs.filter(yes).length, of: vs.length,
        t: free ? free.reads : kind === 'not' ? tags.map(t => t + ' 제외').join(' · ') : os.map(x => x.reads).join(' 또는 '), split: vs.some(x => !W.every(k => x.for.includes(k))),
        soft: kind === 'not', src: free ? '' : os[0].idx || os[0].rest ? 'ai' : os[0].st ? 'st' : '', before: s.left.length, after: free ? s.left.length : left.length };
      return { ...s, votes, left: free ? s.left : left, last: q, asked: [...s.asked, q], dec: [...s.dec, d],
        mine: free ? s.mine : [...s.mine, ...os.filter(x => x.idx).map(x => x.idx)], log: [...s.log, { ...e, after: d.after }] };
    },
    // 공유 주소로 열었을 때: 그 게임과 질문의 기록 한 장. 매주 갱신으로 게임이 빠졌으면 null
    shared(name, slug) {
      const g = R.find(x => x[0] === name), i = D.SL.indexOf(slug);
      return g ? { ...this.result({ ...this.start(), left: [g] }, g[1][i] ? i : undefined), others: [] } : null;
    },
    result(s, q) { // q: 보여 줄 질문을 정해 두었을 때(공유)
      const m = sorted(s), bag = s.dec.find(d => d.q === 'bag'), pc = !bag || bag.kind === 'free' || bag.w.some(k => k !== 2 && k !== 3); // 콘솔·모바일로만 정해졌으면 스팀은 PC판
      const ban = s.dec.filter(d => d.w.length === 1).map(d => Q[d.q].opts[d.w[0]].no).filter(Boolean); // 정해진 조건과 부딪치는 낱말
      // 출구 하나: GenRank가 AI에게 물은 질문, 그 질문에 이 게임을 추천한 AI들의 기록, 스팀 평가
      const card = a => {
        const i = q ?? askOf(a, s), f = FA[a[2]], rs = D.P[a[0]][i];
        return { key: a[0], name: shown(a), link: link(a[2] || CV[a[0]], N[a[0]], pc), appid: SM[a[2]] ? a[2] : CV[a[0]] || 0, cover: SM[a[2]] ? a[2] : CV[a[0]] || (D.I || {})[a[0]] || 0, // 표지 파일 이름: 스팀 번호 또는 art.json에서 붙인 이름
          share: `?g=${encodeURIComponent(a[0])}&q=${D.SL[i]}`,
          ask: { q: QS[i], n: rs.length, of: D.A.length, on: onPath(a, s).length > 0, href: `https://www.genrank.com/ko-kr/q/${D.SL[i]}` },
          fact: fact(a, i), none: D.A.filter((_, k) => !rs.some(x => x[0] === k)),
          recs: rs.map(([k, w, rank, t]) => ({ ai: D.A[k], when: D.W[w], rank, t: t && !ban.some(re => re.test(t)) ? t : '' })),
          facts: f && (f[0] != null || f[2] != null) ? { pos: f[0], cnt: f[1], mc: f[2] } : null };
      };
      return { ...card(m[0]), others: m.slice(1).map(card),
        // 풀이: 항목마다 고른 행동들(picks)과 그것을 읽은 뜻. type: 뚜렷이 정해진 성향을 이은 한 줄
        type: s.dec.filter(d => d.kind === 'has').map(d => d.t.replace(/ (게임|그래픽|분위기|배경)(?= 또는|$)/g, '').replace(/ 좋은(?= 또는|$)/g, '')).slice(0, 4).join(' · '),
        reads: s.dec.map(({ w, ...d }) => d),
        loose: Object.entries(s.votes).filter(([q]) => !s.asked.includes(q)).flatMap(([, vs]) => vs.map(x => x.label)) }; // 정해지기 전에 끝나 출구를 줄이지 못한 답
    },
  };
}

// 길 번호(n개 중 i번째)를 지도에서 왼쪽(-1)·앞(0)·오른쪽(1)으로
export const turnOf = (i, n) => n < 2 ? 0 : Math.round(i / (n - 1) * 2 - 1);

// 지도: 한 칸 앞으로(위로) 가면서 고른 쪽으로 한 칸 옮긴다. 같은 자리로 돌아오지 않는다.
export function mapPoints(turns) {
  let x = 0, y = 0; const p = [[0, 0]];
  for (const t of turns) p.push([x += t, --y]);
  return p;
}
