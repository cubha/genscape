import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { G, D, N, F as FA } from '../public/data.js';
import { makeFlow, turnOf, mapPoints, label, link, josa, noun, span, tagOf } from '../public/core.js';

import { QUESTS } from '../public/quest.js';

const F = makeFlow(G, D, {}, undefined, FA);
// 그 항목에서 Q의 그 선택지에 손을 들어 주는 답을 고른다(장면마다 선택지가 달라도 뜻으로 고른다)
const pick = (s, q, label) => { const k = F.Q[q].opts.findIndex(o => o.label === label); assert.ok(k >= 0, label); const o = F.live(s, q).filter(o => o.for.includes(k)).sort((a, b) => a.for.length - b.for.length)[0]; assert.ok(o, `${label} @ ${F.scene(s, q)}`); return F.choose(s, q, o.i); };
const say = (s, q, label) => { const o = F.live(s, q).find(o => o.label === label); assert.ok(o, `${label} @ ${F.scene(s, q)}`); return F.choose(s, q, o.i); }; // 화면에 보이는 글로 고른다
const twice = (s, q, label) => pick(pick(s, q, label), q, label); // 같은 답 두 번이면 그 길로 정해진다
const lcg = k => { let x = k * 7 + 1; return () => (x = x * 16807 % 2147483647) / 2147483647; };
// 난수로 끝까지 걷는다(길 전부를 세기에는 한 항목을 두세 번 묻는 흐름이 너무 넓다)
const roam = (k, each) => { const r = lcg(k), R = makeFlow(G, D, {}, r, FA); let s = R.start(), n = 0; for (let q; (q = R.next(s)); n++) { assert.ok(n < 40, '끝나지 않음'); const live = R.live(s, q); assert.ok(live.length > 1, q); each?.(R, s, q, live); s = R.choose(s, q, live[Math.floor(r() * live.length)].i); } return [R, s, n]; };

test('첫 갈림길은 짐(기기)이다', () => assert.equal(F.next(F.start()), 'bag'));

test('어느 길로 걸어도 빈 출구는 없다: 난수 2000판, 갈림길 4~40개', () => {
  let min = 99, max = 0;
  for (let k = 0; k < 2000; k++) { const [R, s, n] = roam(k); assert.ok(s.left.length > 0); assert.ok(R.result(s).name); assert.equal(s.log[0].q, 'bag'); min = Math.min(min, n); max = Math.max(max, n); }
  assert.ok(min >= 4 && max <= 40, `${min}~${max}`);
});

test('한 번 고른 것으로는 정하지 않는다: 두 번째는 묻는 방식이 다른 장면으로 묻고, 같은 쪽에 두 번 손을 들면 출구가 준다', () => {
  const a = F.start(), b = pick(a, 'bag', '책상 위 컴퓨터를 챙긴다');
  assert.equal(b.left.length, a.left.length); assert.equal(b.asked.length, 0); assert.equal(b.dec.length, 0);
  assert.equal(F.scene(a, 'bag'), 'bag'); assert.equal(F.scene(b, 'bag'), 'bag3'); assert.notEqual(F.say(a, 'bag'), F.say(b, 'bag')); assert.equal(F.live(b, 'bag').length, 2); // 하나 고르기 다음은 둘로 가르는 장면
  assert.notEqual(F.next(b), 'bag'); // 다른 항목을 사이에 두고 다시 묻는다
  const c = say(b, 'bag', '쉼터에 닿아 자리를 잡은 뒤에 꺼낸다');
  assert.ok(c.left.length < a.left.length); assert.deepEqual(c.asked, ['bag']);
  assert.deepEqual(c.dec[0].picks, ['책상 위 컴퓨터를 챙긴다', '쉼터에 닿아 자리를 잡은 뒤에 꺼낸다']); assert.deepEqual(c.dec[0].against, []); assert.equal(c.dec[0].t, 'PC 게임'); assert.equal(c.dec[0].split, false);
  const d = say(b, 'bag', '걸으면서 꺼내 든다'); // 컴퓨터를 골랐지만 걸으면서도 한다: 아직 못 정한다
  assert.equal(d.left.length, a.left.length); assert.equal(d.dec.length, 0); assert.equal(F.scene(d, 'bag'), 'bag2');
  const e = pick(d, 'bag', '주머니 속 휴대폰만 챙긴다'); assert.equal(e.dec[0].t, '모바일 게임'); assert.equal(e.dec[0].split, true); assert.deepEqual(e.dec[0].picks, ['걸으면서 꺼내 든다', '앉지 않는다. 선 채로 손에 든 것을 본다']); assert.deepEqual(e.dec[0].against, ['책상 위 컴퓨터를 챙긴다']);
});

test('둘 중 하나짜리 항목이 갈리면 세 번째 장면으로 한 번 더 묻고, 두 번 나온 쪽으로 정한다', () => {
  let s = twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'); const n = s.left.length;
  s = pick(s, 'who', '같이 가자고 부른다'); s = pick(s, 'who', '들키기 전에 먼저 간다');
  assert.equal(s.left.length, n); assert.ok(!s.asked.includes('who')); assert.equal(F.scene(s, 'who'), 'who3');
  s = pick(s, 'who', '같이 가자고 부른다');
  assert.ok(s.asked.includes('who')); assert.equal(s.dec.at(-1).t, '여럿이 하는 게임'); assert.equal(s.dec.at(-1).picks.length, 2); assert.equal(s.dec.at(-1).against.length, 1); assert.equal(s.dec.at(-1).split, true); assert.ok(s.left.length < n);
});

test('여럿 중 하나짜리 항목: 기운 쪽을 되묻는 장면이 먼저 나오고, 갈리면 세 번째 답으로 정한다. 끝까지 안 모이면 거르지 않는다', () => {
  const a = twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'), b = pick(a, 'want', '긴 이야기책이 펼쳐진 곳으로 간다');
  assert.equal(F.scene(b, 'want'), 'want4'); // 긴 이야기를 골랐으니, 긴 이야기를 끝까지 듣는지 되묻는다
  const yes = say(b, 'want', '앉아서 끝까지 듣는다'); assert.equal(yes.dec.at(-1).t, '스토리 좋은 게임'); assert.equal(yes.dec.at(-1).split, false);
  const no = say(b, 'want', '첫머리만 듣고 일어난다'); assert.equal(no.dec.length, a.dec.length); assert.equal(no.left.length, a.left.length);
  const c = pick(no, 'want', '지도에 없는 작은 가게로 간다'); assert.equal(c.dec.at(-1).t, '인디 게임'); assert.equal(c.dec.at(-1).split, true); assert.deepEqual(c.dec.at(-1).picks, ['첫머리만 듣고 일어난다', '나만 아는 숨은 보석']); assert.equal(c.dec.at(-1).against.length, 1);
  assert.equal(c.left.length, a.left.filter(F.Q.want.opts[3].f).length);
  const t = pick(no, 'want', '무엇이든 좋다'); assert.equal(t.left.length, a.left.length); assert.equal(t.dec.at(-1).t, '가리지 않음'); // 세 번 다 다른 쪽이면 거르지 않는다
});

test('컴퓨터 · 긴 이야기 · 완만한 길 · 같이 가자를 두 번씩: 출구는 Baldur\'s Gate 3, 근거는 걸어온 길의 질문, 풀이는 항목마다 한 줄', () => {
  let s = F.start();
  const want = { bag: '책상 위 컴퓨터를 챙긴다', want: '긴 이야기책이 펼쳐진 곳으로 간다', first: '난간이 있는 완만한 길로 간다', who: '같이 가자고 부른다' };
  for (let q; (q = F.next(s));) s = q === 'sign' ? F.choose(s, q, 0) : pick(s, q, want[q]);
  const r = F.result(s);
  assert.equal(r.name, "Baldur's Gate 3");
  assert.equal(r.ask.on, true); assert.equal(r.ask.q, '스토리가 좋은 PC 게임 추천해 줘'); assert.equal(r.ask.n, 6); assert.equal(r.ask.of, 6);
  assert.equal(r.appid, 1086940);
  assert.equal(r.reads.length, s.dec.length); assert.ok(r.reads.every(x => x.picks.length === 2 && !x.split));
  assert.ok(r.reads.every(x => typeof x.t === 'string' && !/위 |넷/.test(x.t)));
  assert.equal(r.type, 'PC · 스토리 · 입문자용 · 여럿이 하는');
});

test('제목 질문: 고른 길에 걸린 질문 중 이 게임을 추천한 AI가 가장 많은 질문. 걸린 질문이 없으면 on이 false다. 정한 기기와 다른 기기를 물은 질문은 쓰지 않는다', () => {
  let on = 0, off = 0, one = 0; const dev = { 'PC 게임': /PC|노트북/, '저사양 게임': /PC|노트북/, '콘솔 게임': /콘솔/, '모바일 게임': /모바일/, 'VR 게임': /VR/ };
  for (let k = 0; k < 600; k++) { const [R, e] = roam(k), r = R.result(e), mine = e.mine.flat(), bag = e.dec.find(d => d.q === 'bag' && d.kind === 'has'), g = e.left.find(x => R.result({ ...e, left: [x] }).name === r.name), i = D.QS.indexOf(r.ask.q);
    assert.equal(r.ask.n, g[1][i]); assert.equal(r.ask.href, 'https://www.genrank.com/ko-kr/q/' + D.SL[i]); r.ask.on ? on++ : off++;
    if (r.ask.on) assert.ok(mine.includes(i));
    if (!bag) { const pool = Object.keys(g[1]).map(Number).filter(x => !r.ask.on || mine.includes(x)); if (!e.dec.some(d => d.q === 'bag' && d.kind !== 'free')) assert.equal(r.ask.n, Math.max(...pool.map(x => g[1][x]))); continue; }
    one++; const other = Object.values(dev).filter(re => String(re) !== String(dev[bag.tags[0]])); if (other.some(re => re.test(r.ask.q))) assert.match(r.ask.q, dev[bag.tags[0]], `${bag.tags[0]} → ${r.ask.q}`); }
  assert.ok(on > 100 && off > 5 && one > 100, `${on} ${off} ${one}`);
});

test('추천 기록: 그 질문에 답한 AI마다 언제·몇 번째로 추천했는지 한 줄, 앞 순서부터. 추천하지 않은 AI는 none에. 둘을 합치면 여섯 곳', () => {
  let said = 0;
  for (let k = 0; k < 300; k++) { const [R, e] = roam(k), r = R.result(e), calm = e.dec.some(d => d.q === 'fight' && d.kind === 'has' && d.w[0] === 2);
    for (const c of [r, ...r.others].slice(0, 6)) { assert.equal(c.recs.length, c.ask.n); assert.deepEqual([...c.recs.map(x => x.ai), ...c.none].sort(), [...D.A].sort());
      c.recs.forEach((x, i) => { assert.match(x.when, /^20\d\d년 \d+월 [1-5]주차$/); assert.ok(D.W.includes(x.when) && x.rank >= 1); if (i) assert.ok(x.rank >= c.recs[i - 1].rank);
        if (x.t) { said++; assert.match(x.t, /[.!?]["”’')\]]*$/); if (calm) assert.doesNotMatch(x.t, /전투|싸움|처치|사격/); } }); } }
  assert.ok(said > 300);
});

test('출구 순서: 고른 길의 질문에서 더 많은 AI가 추천한 게임이 먼저, 같으면 순서 평균이 앞선 게임이 먼저', () => {
  const s = twice(F.start(), 'bag', '오래 쓴 노트북을 챙긴다'), r = F.result(s), all = [r, ...r.others];
  assert.match(r.name, /Stardew Valley/); assert.equal(r.ask.n, 6);
  const avg = c => c.recs.reduce((t, x) => t + x.rank, 0) / c.recs.length;
  all.forEach((c, i) => { if (!i) return; const p = all[i - 1]; assert.ok(p.ask.n > c.ask.n || (p.ask.n === c.ask.n && avg(p) <= avg(c)), `${p.name} → ${c.name}`); });
});

test('자료: 질문은 모두 같은 네 주, AI는 여섯 곳, 추천 수는 여섯을 넘지 않는다', () => {
  assert.equal(D.A.length, 6); assert.equal(D.W.length, 4); assert.equal(D.QS.length, D.SL.length); assert.equal(new Set(D.R.map(g => g[0])).size, D.R.length);
  for (const g of D.R) for (const [q, n] of Object.entries(g[1])) { assert.ok(n >= 1 && n <= 6); assert.equal(D.P[g[0]][q].length, n); }
});

test('스팀 기록이 없는 게임: 정리한 표의 값은 정해진 낱말뿐이고, 열에 아홉은 장르를 안다', () => {
  const GENRE = ['RPG', '액션', '슈팅', '퍼즐', '공포', '시뮬·경영', '생존·제작', '전략', '로그라이크', '레이싱·스포츠', 'MMO'], off = D.R.filter(g => !g[2]);
  for (const [n, [genre, art, len, mood]] of Object.entries(D.X)) { assert.ok(off.some(g => g[0] === n), n); assert.ok(!genre || genre.every(x => GENRE.includes(x)), n); assert.ok(['', '도트', '2D', '3D'].includes(art), n); assert.ok(['', '판', '편', '해'].includes(len), n); assert.ok(!mood || mood.every(x => ['밝음', '어둠', '미래', '마법'].includes(x)), n); }
  assert.ok(off.filter(g => D.X[g[0]]?.[0]).length >= off.length * .9);
});

test('취향을 골라도 모른다는 이유로 빠지지 않는다: 한 칸 모르는 게임은 남고, 맞는 것이 확인된 게임 뒤에 선다', () => {
  const g = (n, x) => [[n, { 13: 1 }, 0, n], [n, x]], all = [g('모름', null), g('도트', [[], '도트', '', null]), g('입체', [[], '3D', '', null])];
  const E = { ...D, R: all.map(x => x[0]), P: Object.fromEntries(all.map(x => [x[0][0], { 13: [[0, 0, x[0][0] === '모름' ? 1 : 5, null]] }])), X: Object.fromEntries(all.map(x => x[1]).filter(x => x[1])) }, K = makeFlow([], E, {}), o = K.Q.art.opts;
  assert.deepEqual(E.R.filter(o[0].f).map(x => x[0]), ['모름', '도트']); assert.deepEqual(E.R.filter(o[0].hit).map(x => x[0]), ['도트']);
  let s = K.start(); for (let n = 0; n < 2; n++) s = K.choose(s, 'art', K.live(s, 'art').filter(x => x.for.includes(0)).sort((a, b) => a.for.length - b.for.length)[0].i);
  assert.deepEqual(s.left.map(x => x[0]), ['모름', '도트']); assert.equal(K.result(s).name, '도트'); // 순서는 '모름'이 앞(1번째 추천)이지만 확인된 게임이 먼저
  for (let k = 0; k < 600; k++) { const [R, e] = roam(k); if (e.dec.some(d => d.src === 'st')) { const r = R.result(e); assert.equal([r, ...r.others].length, e.left.length); } }
});

test('스팀에 없는 게임도 1등으로 나온다', () => { let off = 0; for (let k = 0; k < 400; k++) { const [R, e] = roam(k); if (!R.result(e).appid) off++; } assert.ok(off > 80, String(off)); });

test('같은 게임이 두 이름으로 들어 있지 않다', () => {
  const key = n => n.toLowerCase().replace(/[^0-9a-z가-힣]/g, ''), seen = new Map();
  for (const g of D.R) { const k = key(label(g[0], G.find(x => x[0] === g[2])?.[1], N[g[0]])); assert.ok(!seen.has(k), `${g[0]} = ${seen.get(k)}`); seen.set(k, g[0]); }
});

test('말 붙이기: 조사와 주차 범위', () => {
  assert.equal(josa('네이버 AI 탭', '이', '가'), '네이버 AI 탭이'); assert.equal(josa('구글 AI 개요', '이', '가'), '구글 AI 개요가'); assert.equal(josa('GPT', '은', '는'), 'GPT는');
  assert.equal(span(['2026년 12월 1주차', '2026년 12월 4주차']), '2026년 12월 1~4주차'); assert.equal(span(['2026년 12월 2주차', '2027년 1월 1주차']), '2026년 12월 2주차~2027년 1월 1주차');
});

test('choose는 앞 상태를 바꾸지 않는다', () => {
  const a = F.start(), n = a.left.length; pick(a, 'bag', '주머니 속 휴대폰만 챙긴다');
  assert.equal(a.left.length, n); assert.equal(a.asked.length, 0);
});

test('turnOf: 길 번호를 왼쪽(-1)·앞(0)·오른쪽(1)으로', () => {
  assert.deepEqual([turnOf(0, 2), turnOf(1, 2), turnOf(1, 3), turnOf(0, 6), turnOf(5, 6), turnOf(0, 1), turnOf(2, 5)], [-1, 1, 0, -1, 1, 0, 0]);
});

test('mapPoints: 한 칸 앞으로 가면서 고른 쪽으로 옮긴다(왼쪽만 골라도 제자리로 돌아오지 않는다)', () => {
  assert.deepEqual(mapPoints([0, -1, 1]), [[0, 0], [0, -1], [-1, -2], [0, -3]]);
  assert.equal(new Set(mapPoints([-1, -1, -1, -1]).map(String)).size, 5);
  assert.deepEqual(mapPoints([]), [[0, 0]]);
});

test('"무엇이든 좋다"에 두 번 손을 들면 출구를 거르지 않는다', () => {
  let s = twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'); const n = s.left.length;
  s = pick(s, 'want', '무엇이든 좋다'); s = F.choose(s, 'want', F.live(s, 'want').at(-1).i); assert.equal(s.dec.length, 1);
  s = pick(s, 'want', '무엇이든 좋다');
  assert.equal(s.left.length, n); assert.equal(s.dec.at(-1).t, '가리지 않음');
  assert.equal(s.dec.at(-1).soft, false); assert.equal(s.dec.at(-1).src, '');
});

test('길동무 대사는 남은 길동무 수를 말하고, 선택지 글은 차이를 말한다', () => {
  let seen = 0;
  for (let k = 0; k < 300; k++) roam(k, (R, s, q, live) => { if (R.scene(s, q) !== 'art') return;
    seen++; assert.match(R.say(s, q), new RegExp(`길동무 ${['', '', '둘', '셋'][live.length]}이`)); assert.doesNotMatch(R.say(s, q), /입구/); assert.ok(live.every(o => !/첫째|둘째|셋째/.test(o.label))); });
  assert.ok(seen > 0);
});

test('길잡이 말투는 한 가지다(-까요·-나요 없음), 걸러 낸 길의 칩은 soft', () => {
  for (const q of Object.values(F.Q)) assert.doesNotMatch(typeof q.say === 'function' ? q.say(3) : q.say, /까요|나요/);
  const s = twice(twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'), 'who', '들키기 전에 먼저 간다');
  assert.equal(s.dec.at(-1).soft, true);
});

test('label: 한글명 (영어명), 한쪽만 있으면 가진 이름만', () => {
  assert.equal(label('Silent Hill 2 (콘텐츠 2)'), 'Silent Hill 2'); assert.equal(label('붉은사막 (게임)'), '붉은사막'); // AI 답변에서 묻어 온 군말
  assert.equal(label('엘든 링', 'ELDEN RING'), '엘든 링 (ELDEN RING)');
  assert.equal(label('Albion Online', '알비온 온라인'), '알비온 온라인 (Albion Online)');
  assert.equal(label('팰월드', 'Palworld / 팰월드'), '팰월드 (Palworld)');
  assert.equal(label('언패킹', 'Unpacking 언패킹'), '언패킹 (Unpacking)');
  assert.equal(label('길드워 2', 'Guild Wars 2®'), '길드워 2 (Guild Wars 2)');
  assert.equal(label('마녀의샘R', '마녀의샘R'), '마녀의샘R');
  assert.equal(label('Hades', 'Hades'), 'Hades');
  assert.equal(label('산나비', '산나비', ['산나비', 'SANABI']), '산나비 (SANABI)');
  assert.equal(label('MapleStory M', null, [null, 'MapleStory M']), 'MapleStory M');
  assert.equal(label('Skul: The Hero Slayer', null, ['스컬: 더 히어로 슬레이어', 'Skul: The Hero Slayer']), '스컬: 더 히어로 슬레이어 (Skul: The Hero Slayer)');
  assert.equal(label('딥 락 갤럭틱 (Deep Rock Galactic) 시리즈', 'Deep Rock Galactic'), '딥 락 갤럭틱 (Deep Rock Galactic) 시리즈');
  assert.equal(label('이름 없음'), '이름 없음');
});

test('link: 공식 사이트(https만) → 스팀 → 없음', () => {
  assert.deepEqual(link(413150, [null, null, 'https://www.stardewvalley.net/']), { href: 'https://www.stardewvalley.net/', text: '공식 사이트로 가기' });
  assert.deepEqual(link(413150, [null, null, 'http://x.example']), { href: 'https://store.steampowered.com/app/413150', text: '스팀에서 보기' });
  assert.deepEqual(link(413150, [null, null, 'javascript:alert(1)']).text, '스팀에서 보기');
  assert.deepEqual(link(0, [null, null, 'https://a.example/']).text, '공식 사이트로 가기');
  assert.equal(link(0), null);
});

test('결과: 이름은 표시 규칙을 거치고, 링크가 붙고, 0시간은 내세우지 않는다', () => {
  let s = F.start();
  const want = { bag: '책상 위 컴퓨터를 챙긴다', want: '긴 이야기책이 펼쳐진 곳으로 간다', first: '난간이 있는 완만한 길로 간다', who: '같이 가자고 부른다' };
  for (let q; (q = F.next(s));) s = q === 'sign' ? F.choose(s, q, 0) : pick(s, q, want[q]);
  const r = F.result(s);
  assert.match(r.link.href, /^https:\/\//);
  let zero = 0;
  for (let k = 0; k < 500; k++) { const [R, e] = roam(k), x = R.result(e); if (x.facts && (x.facts.pos === 0 || x.facts.cnt === 0)) zero++; }
  assert.equal(zero, 0);
});

test('난수를 주면 갈림길 순서가 달라지고, 어느 순서로도 출구에 닿는다', () => {
  const seen = new Set();
  for (let k = 0; k < 20; k++) { let x = k * 7 + 1; const R = makeFlow(G, D, {}, () => (x = x * 16807 % 2147483647) / 2147483647); let s = R.start(), n = 0; for (let q; (q = R.next(s)); n++) { assert.ok(n < 40); s = R.choose(s, q, R.live(s, q)[0].i); } assert.equal(s.log[0].q, 'bag'); assert.ok(R.result(s).name); seen.add(s.asked.join()); }
  assert.ok(seen.size > 1);
});

test('출구 표지: 나간다를 고르면 바로 끝나고, 더 돌아다닌다를 고르면 갈림길이 이어진다. 취향 조건으로 세지 않는다', () => {
  let s = F.start(); while (F.next(s) !== 'sign') s = F.choose(s, F.next(s), F.live(s, F.next(s))[0].i);
  const n = s.left.length, out = F.choose(s, 'sign', 0), more = F.choose(s, 'sign', 1);
  assert.equal(F.next(out), null); assert.equal(out.left.length, n);
  assert.ok(F.next(more) && F.next(more) !== 'sign'); assert.equal(more.left.length, n);
  assert.equal(F.result(out).reads.length, out.dec.length); assert.ok(!out.asked.includes('sign'));
  assert.ok(!('end' in F.Q) && F.Q.play.opts.length === 3);
});

test('결과: 남은 출구를 전부 주고, 스팀 평가가 붙는다', () => {
  let s = twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'); s = twice(s, 'want', '긴 이야기책이 펼쳐진 곳으로 간다');
  const r = F.result(s);
  assert.equal(r.others.length, s.left.length - 1);
  assert.ok(r.others.every(x => x.recs.length >= 1));
  assert.ok(r.facts.pos > 50 && r.facts.cnt > 1000);
});

test('항목마다 장면이 다섯 벌(소품·대사·선택지가 다르다)이고, 묻는 방식이 다른 벌은 답마다 손을 들어 줄 쪽이 적혀 있다', () => {
  for (const [q, d] of Object.entries(F.Q)) { assert.equal(F.ALT[q]?.length, q === 'sign' ? 2 : 4, q);
    for (const [say, labels, name, map] of F.ALT[q]) { assert.equal(new Set(labels).size, labels.length, q); assert.doesNotMatch(typeof say === 'function' ? say(3, [0, 1, 2]) : say, /까요|나요/, q);
      if (!map) { assert.equal(labels.length, d.opts.length, name); continue; }
      assert.equal(map.length, labels.length, name); assert.ok(labels.length >= 2, name); assert.ok(map.flat().every(k => k >= 0 && k < d.opts.length && (d.opts[k].idx || d.opts[k].rest || d.opts[k].st)), name); // 거르지 않는 답("아무거나")에는 손을 들지 않는다
      assert.ok(map.every(ks => ks.length && ks.length < d.opts.length), name); } }
  for (const [q, a] of Object.entries(F.ALT)) a.forEach((v, k) => assert.equal(v[2], q === 'sign' ? undefined : q + (k + 2), q)); // 취향 항목은 벌마다 다른 장면, 출구 표지는 글만 다르다
  for (const q of ['fight', 'play', 'bag', 'mood']) for (const v of F.ALT[q]) if (!v[3]) assert.doesNotMatch(typeof v[0] === 'function' ? v[0](2, [1, 2]) : v[0], /총|칼|주사위|씨앗/, q); // 하나 고르기 대사는 고를 수 없는 물건을 말하지 않는다
  assert.ok(Object.values(F.ALT).flat().filter(v => v[3]).length >= 15); // 하나 고르기가 아닌 장면
  // 난수를 주면 항목마다 물을 벌의 순서가 섞이고, 장면·대사·선택지·기록에 같은 벌이 쓰인다
  const first = new Set();
  for (let k = 1; k < 40; k++) { const R = makeFlow(G, D, {}, lcg(k), FA); let s = R.start(); const name = R.scene(s, 'bag'), v = name === 'bag' ? 0 : +name.slice(3) - 1; first.add(name);
    const want = v ? R.ALT.bag[v - 1] : [R.Q.bag.say, R.Q.bag.opts.map(o => o.label)]; assert.equal(R.say(s, 'bag'), want[0]); assert.ok(R.live(s, 'bag').every(o => o.label === want[1][o.i]));
    const o = R.live(s, 'bag')[0]; s = R.choose(s, 'bag', o.i); assert.equal(s.log[0].label, o.label); assert.notEqual(R.scene(s, 'bag'), name); }
  assert.ok(first.size >= 4, [...first].join()); // 첫 장면부터 판마다 다르다
});

test('뽑힐 수 있는 장면은 전부 장면 파일에 지어져 있다', () => {
  const src = readFileSync(new URL('../public/scene.js', import.meta.url), 'utf8');
  for (const a of Object.values(F.ALT)) for (const v of a) if (v[2]) assert.match(src, new RegExp(`\\n  ${v[2]}\\(g`), v[2]);
});

// ── 2026-12-31 점검 보완 ──
const only = (q, vs) => ({ ...F.start(), ord: { [q]: vs } }); // 그 항목은 이 벌들로만 묻는다

test('풀이: 근거에는 같은 뜻으로 고른 답만 남고, 반대로 고른 답은 따로, 몇 번 중 몇 번인지 적힌다', () => {
  let s = pick(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'); s = say(s, 'bag', '걸으면서 꺼내 든다'); s = pick(s, 'bag', '주머니 속 휴대폰만 챙긴다');
  const x = F.result(s).reads[0];
  assert.equal(x.kind, 'has'); assert.deepEqual(x.tags, ['모바일 게임']); assert.deepEqual(x.picks, ['걸으면서 꺼내 든다', '앉지 않는다. 선 채로 손에 든 것을 본다']); assert.deepEqual(x.against, ['책상 위 컴퓨터를 챙긴다']); assert.equal(x.n, 2); assert.equal(x.of, 3); assert.equal(x.name, '기기');
});

test('풀이: "안 한다"는 답은 뺀 것 하나로 읽는다(나머지를 전부 원한 것처럼 늘어놓지 않는다)', () => {
  const a = only('bag', [4]); assert.equal(F.scene(a, 'bag'), 'bag5');
  const s = say(a, 'bag', '눈은 뜨고 다니겠다. 두고 간다'), r = F.result(s), x = r.reads[0];
  assert.equal(x.kind, 'not'); assert.deepEqual(x.tags, ['VR 게임']); assert.equal(x.soft, true); assert.deepEqual(x.picks, ['눈은 뜨고 다니겠다. 두고 간다']);
  assert.equal(r.type, ''); assert.ok(s.left.length < a.left.length);
  const t = twice(twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'), 'who', '들키기 전에 먼저 간다'), y = F.result(t).reads.at(-1);
  assert.equal(y.kind, 'not'); assert.deepEqual(y.tags, ['여럿이 하는 게임']);
});

test('풀이: 답이 끝까지 갈리면 "어느 쪽이든"으로 읽고 취향 한 줄에는 넣지 않는다', () => {
  let s = pick(only('bag', [0, 1]), 'bag', '책상 위 컴퓨터를 챙긴다'); s = say(s, 'bag', '앉지 않는다. 선 채로 손에 든 것을 본다');
  const r = F.result(s), x = r.reads[0];
  assert.equal(x.kind, 'any'); assert.deepEqual(x.tags, ['PC 게임', '모바일 게임']); assert.equal(x.picks.length, 2); assert.deepEqual(x.against, []); assert.equal(r.type, '');
});

test('풀이: 출구를 줄이지 못하고 끝난 답도 결과에 남는다(loose)', () => {
  const s = pick(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다');
  assert.deepEqual(F.result(s).loose, ['책상 위 컴퓨터를 챙긴다']); assert.deepEqual(F.result(twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다')).loose, []);
});

test('나가는 버튼: 기기 조건에 PC가 없는데 갈 곳이 스팀뿐이면 PC판이라고 적는다', () => {
  assert.equal(link(10, [], false).text, '스팀에서 보기 (PC판)'); assert.equal(link(10, []).text, '스팀에서 보기'); assert.equal(link(10, ['', '', 'https://a.b'], false).text, '공식 사이트로 가기');
  const cards = s => { const r = F.result(s); return [r, ...r.others].filter(c => c.link && /steampowered/.test(c.link.href)); };
  const m = cards(twice(F.start(), 'bag', '주머니 속 휴대폰만 챙긴다')), p = cards(twice(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다'));
  assert.ok(m.length && m.every(c => c.link.text === '스팀에서 보기 (PC판)')); assert.ok(p.length && p.every(c => c.link.text === '스팀에서 보기'));
});

test('상태 띠: 한 번 답한 항목은 점 하나가 차고, 정해지면 사라진다', () => {
  const a = pick(F.start(), 'bag', '책상 위 컴퓨터를 챙긴다');
  assert.deepEqual(F.prog(F.start()), []); assert.deepEqual(F.prog(a), [{ q: 'bag', name: '기기', n: 1, of: 2 }]);
  assert.deepEqual(F.prog(pick(a, 'bag', '책상 위 컴퓨터를 챙긴다')), []);
  const b = say(a, 'bag', '걸으면서 꺼내 든다'); assert.deepEqual(F.prog(b), [{ q: 'bag', name: '기기', n: 2, of: 3 }]);
});

// 명세 변경 2027-01-02(사용자 지적): 완료 배너에는 게임 이름도 남은 게임 수도 없다. 취향과 이어진 질문, 추천한 AI 수만 알린다
test('퀘스트: 처음 답하면 시작, 정해지면 완료와 이어진 질문, 갈리면 알리지 않는다', () => {
  const o = F.start(), a = pick(o, 'who', '같이 가자고 부른다'), b = pick(a, 'who', '같이 가자고 부른다');
  assert.deepEqual(F.quest(o, a), { q: 'who' }); const { ai, ...done } = F.quest(a, b); assert.deepEqual(done, { q: 'who', got: '여럿이 하는 게임' });
  assert.ok(F.Q.who.opts[0].idx.some(i => F.QS[i] === ai.q)); assert.ok(b.left.length < o.left.length);
  assert.match(ai.q, /친구랑/); const m = pick(o, 'bag', '책상 위 컴퓨터를 챙긴다'); assert.equal(F.quest(m, say(m, 'bag', '걸으면서 꺼내 든다')), null);
  for (let k = 0; k < 300; k++) { let p = null; roam(k, (R, s) => { if (p) { const q = R.quest(p, s); assert.equal(!!q?.got, s.asked.length > p.asked.length); if (q) assert.ok(QUESTS[q.q], q.q); } p = s; }); }
  assert.ok([...Object.keys(F.Q).filter(q => q !== 'sign'), 'what'].every(q => QUESTS[q]?.length === 2));
});

test('선택지와 읽는 뜻: 억지 연결을 뗀다', () => {
  const alt = (q, k) => F.ALT[q][k - 2];
  assert.deepEqual(alt('bag', 4)[3], [[0, 2, 3, 4], [1]]); assert.doesNotMatch(alt('bag', 4)[1][1], /낡은/); // 낡은 것 ≠ 모바일: 사양만 묻는다
  assert.deepEqual(alt('want', 2)[3], [[1], [3]]); // 남들 간 곳을 건너뛴다 ≠ 스토리
  assert.match(alt('first', 4)[0], /나무칼/); assert.match(alt('first', 4)[1][0], /나무칼/); // 짐 무게가 아니라 연습부터 하느냐
  assert.doesNotMatch(alt('play', 3)[1][1], /성에 안 찬다/);
  const s = say(say(only('fight', [4]), 'bag', '책상 위 컴퓨터를 챙긴다'), 'bag', '쉼터에 닿아 자리를 잡은 뒤에 꺼낸다'); // 기기를 먼저 정한다
  const f = F.choose(s, 'fight', 1), x = F.result(f).reads.at(-1); assert.equal(F.scene(s, 'fight'), 'fight5');
  assert.equal(x.kind, 'not'); assert.deepEqual(x.tags, ['액션·RPG']); // 방패를 두고 간다 = 슈팅이 아니라 "액션·RPG 제외"
  for (const [q, a] of Object.entries(F.ALT)) for (const v of a) assert.doesNotMatch(typeof v[0] === 'function' ? v[0](3, [0, 1, 2]) : v[0], /게임|입구|초입/, v[2] || q); // 미로 속 말로 묻는다
  for (const q of ['bag', 'first', 'want', 'mood', 'fight', 'play', 'body', 'riddle']) for (const o of F.Q[q].opts) assert.match(o.label, /다$/, o.label); // 선택지는 행동
  for (const q of ['riddle']) { assert.doesNotMatch(F.Q[q].opts[1].label, /부수/); for (const k of [2, 3]) assert.equal(alt(q, k)[1].length, 3); } // 퍼즐이 싫은 사람이 고를 얌전한 답
  assert.deepEqual(alt('mood', 4)[3], [[2], [3], [0, 1, 4]]); // 호기심이 아니라 어느 쪽 물건을 집느냐
});

test('풀이: 세 번 다 다른 것을 하나씩 고르면 뺀 것이 아니라 "어느 쪽이든"이다', () => {
  const u = { ...F.start(), ord: { bag: [0] }, votes: { bag: [{ v: 1, i: 3, for: [3], label: 'm' }, { v: 2, i: 4, for: [4], label: 'v' }] } }, x = pick(u, 'bag', '책상 위 컴퓨터를 챙긴다').dec[0]; // PC·모바일·VR 하나씩
  assert.equal(x.kind, 'any'); assert.deepEqual(x.tags, ['PC 게임', '모바일 게임', 'VR 게임']); assert.equal(x.soft, false);
});

test('돈 안 드는 길: 스타듀 밸리(어디서나 유료)는 나오지 않고, 모바일만 무료인 게임은 휴대폰을 뺀 기기를 고르면 나오지 않는다', () => {
  const toll = D.QS.findIndex(q => /무과금/.test(q)), paid = ['Stardew Valley', '어몽어스', 'Vampire Survivors']; let pc = 0, phone = 0;
  assert.ok(!(toll in D.P['Stardew Valley']));
  for (let k = 0; k < 2000; k++) {
    const [, e] = roam(k), t = e.dec.find(d => d.q === 'toll'), b = e.dec.find(d => d.q === 'bag'); if (!t || t.w.join() !== '0' || !b) continue;
    const bad = e.left.filter(g => paid.includes(g[0])).map(g => g[0]);
    if (b.kind !== 'free' && !b.w.includes(3)) { pc++; assert.deepEqual(bad, [], `판 ${k}`); } else if (bad.length) phone++;
  }
  assert.ok(pc > 20 && phone > 0, `${pc} ${phone}`);
});

test('결과 화면의 기록: 모든 선택지가 명사형으로 바뀐다', () => {
  for (const [a, b] of [['책상 위 컴퓨터를 챙긴다', '책상 위 컴퓨터를 챙김'], ['빈 걸상에 끼어 앉는다', '빈 걸상에 끼어 앉음'], ['수수께끼는 됐다. 옆 샛길로 돌아간다', '옆 샛길로 돌아감'], ['총을 집어 든다', '총을 집어 듦'], ['어디든 상관없다', '어디든 상관없음'], ['잘됐다. 새 길이 궁금하다', '새 길이 궁금함'], ['앉아서 끝까지 듣는다', '앉아서 끝까지 들음'], ['공처럼 둥근 길동무', '공처럼 둥근 길동무'], ['초기 선택', '초기 선택']]) assert.equal(noun(a), b);
  for (const l of [...Object.values(F.Q).flatMap(q => q.opts.map(o => o.label)), ...Object.values(F.ALT).flat().flatMap(a => a[1])]) assert.ok(noun(l) && !noun(l).endsWith('다'), l);
});

test('표지만 아는 게임: 표지와 상점 링크에만 쓰고 취향 판단은 바꾸지 않는다', () => {
  const r = F.result(F.start()), all = [r, ...r.others], ids = Object.values(D.C); assert.ok(ids.length > 50); assert.equal(new Set(ids).size, ids.length);
  for (const [name, id] of Object.entries(D.C)) { const g = D.R.find(x => x[0] === name), x = all.find(x => x.key === name); assert.equal(g[2], 0); assert.equal(x.appid, id); assert.match(x.link.href, /^https:/); }
  const bare = makeFlow(G, { ...D, C: {} }, {}, undefined, FA), walk = R => { let s = R.start(); for (let q; (q = R.next(s));) s = R.choose(s, q, R.live(s, q)[0].i); return s.left.map(g => g[0]); }; assert.deepEqual(walk(F), walk(bare));
});

test('풀이: 여러 갈래로 골라 거르지 않은 것(mixed)과 무엇이든 좋다를 구분한다', () => {
  let any = 0, mix = 0;
  for (let k = 0; k < 600; k++) for (const x of F.result(roam(k)[1]).reads) if (x.kind === 'free') x.mixed ? mix++ : any++; else assert.equal(x.mixed ?? false, false);
  assert.ok(any > 0 && mix > 0, `${any} ${mix}`);
});

test('결과 공유: 주소에 담긴 게임과 질문이 그대로 다시 열리고, 없는 게임이면 열지 않는다', () => {
  const r = F.result(F.start()), all = [r, ...r.others]; assert.equal(all.length, F.total);
  for (const x of all) { const p = new URLSearchParams(x.share), y = F.shared(p.get('g'), p.get('q')); assert.equal(y.name, x.name); assert.equal(y.ask.q, x.ask.q); assert.deepEqual(y.recs, x.recs); assert.deepEqual([y.others, y.reads, y.loose], [[], [], []]); }
  const z = F.shared(r.key, '없는-질문'); assert.equal(z.key, r.key); assert.ok(z.recs.length); // 질문이 바뀌었으면 그 게임의 대표 질문
  for (const g of ['없는 게임', '', null, '__proto__']) assert.equal(F.shared(g, 'x'), null);
});

// 이 게임을 추천한 AI(모든 질문을 통틀어)
const everAI = n => new Set(Object.values(D.P[n]).flat().map(x => x[0]));
test('사실 한 줄: 모든 게임에 붙고, 그 게임의 기록과 맞는다', () => {
  const kinds = new Set();
  for (const g of D.R) for (const q of Object.keys(g[1]).map(Number)) {
    const t = F.fact(g, q), ais = everAI(g[0]), others = Object.keys(g[1]).map(Number).filter(x => x !== q); if (D.Z.includes(g[0]) && !others.length) { assert.equal(t, ''); continue; } /* 일부 질문에서 뺀 게임은 '뿐'이라고 말하지 않는다 */ assert.ok(t && !/다\.?$/.test(t), `${g[0]}: ${t}`);
    if (/추천한 AI: .+ 한 곳$/.test(t)) { kinds.add('한 곳뿐'); assert.equal(ais.size, 1); assert.ok(t.includes(D.A[[...ais][0]])); assert.ok(!D.Z.includes(g[0])); }
    else if (/이 질문에서만/.test(t)) { kinds.add('이 질문뿐'); assert.equal(others.length, 0); assert.ok(!D.Z.includes(g[0])); }
    else if (/추천하지 않은 AI: .+ 한 곳$/.test(t)) { kinds.add('한 곳만 빠짐'); assert.equal(ais.size, D.A.length - 1); assert.ok(t.includes(D.A.find((_, k) => !ais.has(k)))); assert.ok(!D.Z.includes(g[0])); }
    else { const m = t.match(/^다른 질문 “(.+)”에 추천한 AI (\d)곳: (.+)$/); assert.ok(m, `${g[0]}: ${t}`); kinds.add('다른 질문'); const o = D.QS.indexOf(m[1]); assert.ok(others.includes(o), t); assert.equal(g[1][o], +m[2]); assert.deepEqual(m[3].split(', ').sort(), [...new Set(D.P[g[0]][o].map(x => D.A[x[0]]))].sort()); /* 적은 수만큼 이름을 댄다 */ assert.equal(g[1][o], Math.max(...others.map(x => g[1][x]))); }
  }
  assert.equal(kinds.size, 4, [...kinds].join());
  const r = F.result(F.start()); assert.ok([r, ...r.others].every(x => x.fact || D.Z.includes(x.key)));
});

// 명세 변경 2027-01-02: 질문 페이지 대신, 들어가기 전에 "어디서"와 "어떤 게임"을 차례로 고른다(여러 개, 안 골라도 됨)
const sub = n => [...Array(2 ** n).keys()].map(m => [...Array(n).keys()].filter(i => m >> i & 1)); // 고를 수 있는 모든 묶음
test('들어가기 전에 고르기: 아무것도 고르지 않으면 원래 미로 그대로다', () => {
  assert.deepEqual(F.start([], []), F.start()); assert.equal(F.start().left.length, D.R.length); assert.equal(F.next(F.start()), 'bag');
});

test('들어가기 전에 고르기: 고른 것 중 하나에라도 맞는 게임만 남고, 보여 주는 종류는 무엇을 골라도 미로가 된다', () => {
  for (const where of sub(F.where.length)) {
    const on = (idx, g) => idx.some(i => i in g[1]), inW = g => !where.length || where.some(k => on(F.where[k].idx, g)), show = F.what(where);
    assert.ok(show.length >= 2, where.join());
    for (const k of show) { const l = F.start(where, [k.i]).left; assert.ok(l.length > 5, `${where} ${k.label}`); assert.ok(l.every(g => inW(g) && on(k.idx, g))); }
    const two = show.slice(0, 2).map(x => x.i), ids = a => new Set(a.map(g => g[0]));
    assert.deepEqual(ids(F.start(where, two).left), ids([...F.start(where, [two[0]]).left, ...F.start(where, [two[1]]).left].sort((a, b) => D.R.indexOf(a) - D.R.indexOf(b))));
  }
});

test('들어가기 전에 고르기: 고른 항목은 다시 묻지 않고 끝까지 가며, 결과의 고른 길 맨 앞에 남는다', () => {
  let k = 1;
  for (const where of sub(F.where.length)) for (let t = 0; t < (where.length < 2 ? 6 : 1); t++) for (const what of [[], ...F.what(where).map(x => [x.i]), F.what(where).slice(0, 3).map(x => x.i), F.what(where).map(x => x.i)]) {
    const r = lcg(k++), R = makeFlow(G, D, {}, r, FA), s0 = R.start(where, what); let s = s0, n = 0;
    for (let q; (q = R.next(s)); n++) { assert.ok(n < 40); assert.ok(!s0.asked.includes(q), q); const l = R.live(s, q); assert.ok(l.length > 1); s = R.choose(s, q, l[Math.floor(r() * l.length)].i); }
    if (what.length) assert.ok(s.log.every(x => !['who', 'first', 'want', 'toll', 'body'].includes(x.q)), '초기 선택에서 고르지 않은 종류를 미로에서 물음');
    assert.ok(n >= 1, `${where} / ${what}: 갈림길 없이 끝남`); assert.ok(s.left.length > 0);
    assert.equal(s0.asked.includes('bag'), where.length > 0); const e = R.result(s), pre = e.reads.slice(0, s0.dec.length).flatMap(d => d.tags);
    assert.deepEqual(pre, [...where.map(i => R.where[i].reads), ...R.what(where).filter(x => what.includes(x.i)).map(x => x.reads)]);
  }
});

test('들어가기 전에 고르기: PC와 여럿이를 고르면 결과 제목은 그 둘을 다 물은 질문이 먼저다', () => {
  const s = F.start([0], [F.what([0]).find(x => /여럿/.test(x.label)).i]); assert.deepEqual(s.asked, ['bag', 'who', 'first', 'want', 'toll', 'body']); // 명세 변경 2027-01-02: 초기 선택 목록에 있던 항목은 고르지 않은 것도 다시 묻지 않는다
  const r = F.result(s); assert.ok(['친구랑 같이 하기 좋은 PC 게임 추천해 줘', 'PC MMORPG 중에 지금 할 만한 거 추천해 줘'].includes(r.ask.q)); assert.ok(r.ask.on);
});

test('들어가기 전에 고르기: 휴대폰을 고르지 않았으면 모바일만 무료인 게임을 돈 안 드는 게임으로 내놓지 않는다', () => {
  const toll = F.what([3]).find(x => /무과금/.test(x.label)).i, paid = l => l.filter(g => [945360, 1794680].includes(g[2])).length;
  assert.equal(paid(F.start([0, 2], [toll]).left), 0); assert.equal(paid(F.start([], [toll]).left), 0); assert.ok(paid(F.start([3], [toll]).left) > 0);
});

test('자료: 분류표(steam-ids.json, tags.json)에 없는 이름은 나오지 않고, 돈 안 드는 질문의 스팀 게임은 모바일이 무료라고 확인한 것뿐이다', () => {
  const read = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8')), ids = read('steam-ids.json'), tags = read('tags.json');
  assert.deepEqual(D.R.filter(g => !(g[0] in ids) && !(g[0] in tags)).map(g => g[0]), []);
  const toll = D.QS.findIndex(q => /무과금/.test(q)); assert.deepEqual(D.R.filter(g => toll in g[1] && g[2] && ![945360, 1794680].includes(g[2])).map(g => g[0]), []);
});
test('퀘스트 완료의 AI 답: 실제 기록에서 그 질문에 그 취향의 게임을 추천한 AI 수이고, 게임 이름은 담지 않는다', () => {
  let shown = 0, none = 0;
  for (let k = 0; k < 300; k++) { let p = null; roam(k, (R, s) => {
    const q = p && R.quest(p, s); p = s; if (!q?.got) return; const d = s.dec.at(-1);
    if (d.kind !== 'has') return assert.equal(q.ai, null);
    if (!q.ai) return none++; assert.deepEqual(Object.keys(q.ai), ['q', 'n', 'of']); const i = R.QS.indexOf(q.ai.q), os = d.w.map(w => R.Q[d.q].opts[w]), ais = new Set(); shown++; assert.ok(os.some(o => o.idx?.includes(i)), q.ai.q);
    for (const g of D.R) if (os.some(o => (o.hit || o.f)(g))) for (const [a] of D.P[g[0]][i] || []) ais.add(a);
    assert.equal(q.ai.n, ais.size); assert.ok(q.ai.n >= 1 && q.ai.n <= q.ai.of);
  }); }
  assert.ok(shown > 300, `${shown} ${none}`);
});
test('문을 세우지 않는 선택지: 장면과 선택지가 실제로 있다', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../public/scene.js', import.meta.url), 'utf8'), N = new Function('return ' + src.match(/export const NODOOR = (\{[\s\S]*?\n\});/)[1])();
  for (const [name, o] of Object.entries(N)) { const q = F.Q[name] ? name : name.replace(/\d$/, ''), n = F.Q[name] ? F.Q[name].opts.length : F.ALT[q].find(a => a[2] === name)[1].length; for (const i of Object.keys(o)) assert.ok(+i < n, `${name} ${i}`); }
});
