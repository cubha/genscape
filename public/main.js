import { G, D, N, F as FA } from './data.js';
import { makeFlow, turnOf, mapPoints, josa, span } from './core.js';
import { createScene } from './scene.js';

const $ = id => document.getElementById(id);
// 외부 값(게임 이름·질문)은 textContent로만 넣는다
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const quick = new URLSearchParams(location.search).has('fast') ? 12 : matchMedia('(prefers-reduced-motion:reduce)').matches ? 4 : 1; // 시험·움직임 줄이기
const sleep = ms => new Promise(r => setTimeout(r, ms / quick));
const F = makeFlow(G, D, N, Math.random, FA), scene = createScene($('cv'), quick);
const chosen = [[], []]; // 들어가기 전에 고른 것: 어디서, 어떤 게임
let s, turns, busy = false, skipType = null;

scene.idle(0);

$('go').onclick = () => ask(0);

// 들어가기 전에 두 가지를 차례로 고른다. 여러 개 골라도 되고, 안 고르면 거르지 않는다
function ask(step) {
  const list = step ? F.what(chosen[0]) : F.where.map((o, i) => ({ ...o, i }));
  chosen[step] = chosen[step].filter(i => list.some(o => o.i === i)); // 기기를 바꿔 없어진 종류는 뺀다
  $('title').hidden = true; $('exit').hidden = true; $('ask').hidden = false;
  $('step').textContent = `${step + 1} / 2`; $('askq').textContent = step ? '어떤 게임을 찾으십니까?' : '어디서 할 게임을 찾으십니까?';
  $('picks').replaceChildren(...list.map(o => {
    const b = el('button', 'opt'), box = el('i'), mark = () => { const on = chosen[step].includes(o.i); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); box.dataset.n = on ? '✓' : ''; };
    box.ariaHidden = 'true'; b.type = 'button'; b.setAttribute('role', 'checkbox'); b.append(box, el('span', '', o.label)); mark();
    b.onclick = () => { chosen[step] = chosen[step].includes(o.i) ? chosen[step].filter(i => i !== o.i) : [...chosen[step], o.i].sort((x, y) => x - y); mark(); };
    return b;
  }));
  $('back').hidden = !step; $('back').onclick = () => ask(0);
  $('next').textContent = step ? '이대로 들어간다' : '다음'; $('next').onclick = step ? start : () => ask(1);
  $('askq').focus();
}

function start() {
  s = F.start(...chosen); turns = [];
  $('ask').hidden = true; $('picks').replaceChildren(); $('exit').replaceChildren(); $('game').classList.remove('done'); $('game').classList.add('play'); $('leftlab').textContent = '남은 출구';
  $('talk').hidden = false; $('bar').hidden = false; $('left').textContent = s.left.length;
  scene.stop(); scene.S.flash = 1; scene.S.lift = matchMedia('(max-width:640px)').matches ? .3 : .26; drawBar(); turn(); // 아래를 대사가 덮는 만큼 장면을 올려 잡는다
}

async function type(text) {
  const say = $('say'); say.textContent = ''; say.classList.add('typing');
  let skip = false; skipType = () => skip = true;
  for (const ch of text) { say.textContent += ch; if (!skip) await sleep(26); }
  say.classList.remove('typing'); skipType = null;
}
$('talk').addEventListener('pointerdown', () => skipType?.());

// 선택지가 칸 수보다 많으면 아래 가운데 단추가 뜬다. 끝까지 내리면 사라진다
const more = () => { const o = $('opts'); $('more').hidden = o.scrollHeight - o.scrollTop - o.clientHeight < 4; };
$('opts').addEventListener('scroll', more); $('more').onclick = () => $('opts').scrollBy({ top: $('opts').clientHeight * .7, behavior: 'smooth' });

async function turn() {
  const q = F.next(s);
  if (!q) return finish(s.more === false);
  const live = F.live(s, q), opts = $('opts');
  busy = true; opts.replaceChildren(); more(); $('say').textContent = '';
  $('optw').style.setProperty('--n', Math.max(matchMedia('(max-width:640px)').matches ? 3 : 5, Math.min(live.length, 6))); $('optw').classList.toggle('many', live.length > 3); // 여섯 개까지는 한 화면에 다 보인다
  $('hud').textContent = `갈림길 ${s.log.length + 1}`;
  document.documentElement.style.setProperty('--tint', scene.tint(s.log.length));
  scene.S.lift = Math.min(.5, Math.max(.26, ($('box').offsetHeight + 56) / innerHeight)); // 대사 창이 덮는 만큼 장면을 올려 잡는다
  await scene.enter(F.scene(s, q), live.length, s.log.length, live.map(o => o.i));
  await type(F.say(s, q));
  live.forEach((o, d) => {
    const b = el('button', 'opt'), no = el('i'); no.dataset.n = d + 1; b.append(no, el('span', '', o.label)); b.style.animationDelay = d * 60 + 'ms';
    b.onpointerenter = b.onfocus = () => busy || scene.hot(d);
    b.onpointerleave = b.onblur = () => busy || scene.hot(-1);
    b.onclick = () => pick(q, o.i, d, live.length, b);
    opts.append(b);
  });
  opts.scrollTop = 0; more(); busy = false;
}

async function pick(q, i, door, n, btn) {
  if (busy) return; busy = true;
  for (const b of $('opts').children) b.disabled = true; btn.classList.add('on');
  const before = s.left.length; s = F.choose(s, q, i); turns.push(turnOf(door, n));
  await scene.leave(door, i);
  count(before, s.left.length); drawBar(true);
  turn();
}

function count(from, to) { // 남은 출구가 줄어드는 것을 보여 준다
  const e = $('left'), t0 = performance.now(), ms = 700 / quick;
  e.classList.remove('tick'); void e.offsetWidth; e.classList.add('tick');
  (function step(now) { const k = Math.min(1, (now - t0) / ms); e.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); })(t0);
}

function drawBar(grow, done) {
  // 걸어온 길: 고른 글이 그대로 남는다. 끝은 지금 자리(걷는 중) 또는 출구
  const li = (cls, text) => { const e = el('li', cls); e.append(el('i'), el('span', '', text)); e.title = text; return e; };
  $('path').replaceChildren(...s.log.map(l => li('', l.label)), done ? li('out', '출구') : li('now', '지금'));
  // 살피는 항목: 한 번 답하면 점 하나가 차고, 다 차면 남은 출구가 준다
  $('prog').replaceChildren(...(done ? [] : F.prog(s).slice(-2)).map(x => { const e = el('span', 'pg'); e.append(el('span', '', x.name)); for (let k = 0; k < x.of; k++) e.append(el('i', k < x.n ? 'f' : '')); e.setAttribute('aria-label', `${x.name}: ${x.of}번 중 ${x.n}번 답함`); return e; }));
  // 지도: 입구는 늘 아래 가운데, 한 걸음의 길이는 고정(걸음마다 다시 맞추지 않는다)
  const cv = $('map'), c = cv.getContext('2d'), pts = mapPoints(turns), dy = (cv.height - 48) / Math.max(9, pts.length - 1), dx = Math.min(dy * 1.5, (cv.width / 2 - 24) / Math.max(1, ...pts.map(p => Math.abs(p[0]))));
  const X = p => cv.width / 2 + p[0] * dx, Y = p => cv.height - 24 + p[1] * dy, t0 = performance.now();
  (function step(now) { // 고른 길이 지도에 이어진다
    const g = grow ? Math.min(1, Math.max(0, now - t0) / (600 / quick)) : 1, last = pts.length - 1;
    c.clearRect(0, 0, cv.width, cv.height); c.lineWidth = 5; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#e2c275'; c.beginPath();
    let tip = pts[0];
    pts.forEach((p, i) => { if (!i) return c.moveTo(X(p), Y(p)); const a = pts[i - 1]; tip = i === last ? [a[0] + (p[0] - a[0]) * g, a[1] + (p[1] - a[1]) * g] : p; c.lineTo(X(tip), Y(tip)); });
    c.stroke(); c.fillStyle = '#fff3c8'; pts.slice(1, last).forEach(p => { c.beginPath(); c.arc(X(p), Y(p), 4, 0, 7); c.fill(); }); // 마디 = 지나온 갈림길
    c.fillStyle = '#5fe0a8'; c.fillRect(X(pts[0]) - 7, Y(pts[0]) - 7, 14, 14); c.fillStyle = done ? '#5fe0a8' : '#fff'; c.shadowColor = c.fillStyle; c.shadowBlur = 12; c.beginPath(); c.arc(X(tip), Y(tip), 7, 0, 7); c.fill(); c.shadowBlur = 0;
    if (g < 1) requestAnimationFrame(step);
  })(t0);
}

async function finish(walked) { // walked: 출구 표지에서 이미 나가기로 했다(다시 묻지 않는다)
  busy = true; $('opts').replaceChildren(); $('hud').textContent = '출구';
  await scene.enter('out', 1, s.log.length, [2]); await scene.openExit(); // 문이 열려 있고 바깥 빛이 쏟아진다
  await type(walked ? '출구입니다.' : '더 갈라지는 길이 없습니다. 출구가 보입니다.');
  if (!walked) {
    const b = el('button', 'opt'), no = el('i'); no.dataset.n = 1; b.append(no, el('span', '', '출구로 나간다')); $('opts').append(b); more(); busy = false; b.focus();
    await new Promise(r => b.onclick = r); busy = true; b.disabled = true; b.classList.add('on');
  } else await sleep(500);
  await scene.leave(0);
  $('talk').hidden = true; scene.S.lift = 0; $('game').classList.add('done'); $('game').classList.remove('play');
  $('leftlab').textContent = '끝까지 남은 출구'; drawBar(false, true);
  scene.idle(s.log.length + 1); scene.S.flash = 1; scene.flashOut(1400);
  showExit(F.result(s)); busy = false;
}

const man = n => n >= 1e4 ? `${Math.round(n / 1e3) / 10}만` : n.toLocaleString('ko-KR');
function showExit(r) {
  // 위: 남은 출구를 한 장씩 옆으로 넘긴다. 한 장 = GenRank가 AI에게 물은 질문과 그 대답(게임, AI마다 언제 몇 번째로 추천했나). 아래: 고른 길과 거기서 읽은 취향
  const add = (to, ...n) => (to.append(...n), n[0]), out = (cls, text, href) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const facts = f => [f.pos != null && `스팀 평가 ${man(f.cnt)}개 중 ${f.pos}% 긍정`, f.mc != null && `메타크리틱 ${f.mc}점`].filter(Boolean).join(' · ');
  const card = el('div', 'card'), deck = el('div', 'deck'), weeks = span(D.W), all = [r, ...r.others];
  const slides = all.map((x, i) => {
    const sl = add(deck, el('section', 'slide')), hd = add(sl, el('header')); sl.setAttribute('aria-label', `출구 ${i + 1} / ${all.length}`);
    hd.append(el('p', '', x.ask.on ? 'GenRank가 AI에게 물었습니다' : 'GenRank가 AI에게 물은 질문 중 하나입니다'), el('h2', '', `“${x.ask.q}”`), el('strong', '', `AI ${x.ask.of}곳 ${x.ask.n === x.ask.of ? '모두' : `중 ${x.ask.n}곳이`} 이렇게 대답했습니다`));
    // 왼쪽 판: 게임
    const hero = add(sl, el('div', 'hero pl'));
    if (x.appid) { const img = add(hero, el('img')); img.src = `c/${x.appid}.jpg`; img.alt = ''; if (i) img.loading = 'lazy'; }
    const [, ko, en] = x.name.match(/^(.*[가-힣].*?) \(([A-Za-z0-9].*)\)$/) || [0, x.name], name = add(hero, el('h3', 'name', ko)); if (en) name.append(' ', el('small', '', en)); if (!i) name.id = 'top';
    if (x.facts) add(hero, el('p', 'fact', facts(x.facts)));
    const row = add(hero, el('div', 'row')), again = el('button', 'btn', '입구에서 다시'); again.type = 'button'; again.onclick = () => ask(0); if (!i) again.id = 'again';
    if (x.link) row.append(out('btn go', x.link.text, x.link.href)); row.append(again);
    // 오른쪽 판: AI가 추천한 기록
    const ai = add(sl, el('div', 'ai pl')), h = add(ai, el('div', 'aih')); h.append(el('h4', '', 'AI가 추천한 기록'), out('', 'GenRank에서 이 질문 보기', x.ask.href));
    if (x.fact) add(ai, el('p', 'rare', x.fact));
    const ul = add(ai, el('ul'));
    for (const c of x.recs) { const li = add(ul, el('li')), who = add(li, el('p', 'who')); who.append(el('small', '', c.when), josa(c.ai, '이', '가') + ' ', el('b', '', c.rank === 1 ? '첫 번째' : `${c.rank}번째`), '로 추천'); if (c.t) add(li, el('p', 'say', `“${c.t}”`)); }
    if (x.none.length) add(ai, el('p', 'none', `${josa(x.none.join(', '), '은', '는')} ${weeks.replace(/^\d+년 /, '')} 답에서 이 게임을 추천하지 않았습니다.`));
    return sl; });
  if (all.length > 1) { // 넘김 띠: 이전 · 몇 번째 · 다음
    const pg = add(card, el('div', 'pager')), mk = (t, d) => { const b = el('button', 'nav', d < 0 ? '‹' : '›'); b.type = 'button'; b.setAttribute('aria-label', t); b.onclick = () => slides[at() + d]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }); return b; };
    const at = () => Math.round(deck.scrollLeft / (slides[1].offsetLeft - slides[0].offsetLeft)) || 0, prev = mk('이전 출구', -1), pos = el('span', 'pos'), next = mk('다음 출구', 1); pos.id = 'pos';
    const upd = () => { const i = at(); pos.textContent = `남은 출구 ${i + 1} / ${all.length}`; prev.disabled = !i; next.disabled = i === all.length - 1; deck.style.height = slides[i].offsetHeight + 'px'; }; // 장마다 길이가 달라 지금 장에 맞춘다
    pg.append(prev, pos, next); deck.addEventListener('scroll', upd); new ResizeObserver(upd).observe(slides[0]);
  }
  card.append(deck);
  // 고른 길: 읽은 취향과 그렇게 읽힌 답. 반대로 고른 답은 흐리게 따로 둔다
  const need = add(card, el('div', 'need')), list = (add(need, el('h4', '', '당신이 고른 길')), add(need, el('ol'))), short = t => t.replace(/(?<![는은]) (게임|그래픽|분위기|배경)$/, ''); list.id = 'read';
  for (const x of r.reads) {
    const li = add(list, el('li', x.kind === 'has' ? '' : 'soft'));
    add(li, el('b', 'tag', x.kind === 'any' ? `${x.tags.map(short).join(' · ')} 어느 쪽이든` : x.kind === 'free' ? `${x.name} 가리지 않음` : x.kind === 'not' ? `${x.tags.join(' · ')} 빼고` : x.tags.join(' · ')));
    const pk = add(li, el('span', 'pick')); x.picks.forEach(t => pk.append(el('span', '', t))); x.against.forEach(t => pk.append(el('span', 'off', `한 번은 반대로: ${t}`)));
  }
  if (r.loose.length) { const li = add(list, el('li', 'soft loose')); li.id = 'loose'; add(li, el('b', 'tag', '결과에 쓰이지 않은 답')); const pk = add(li, el('span', 'pick')); r.loose.forEach(t => pk.append(el('span', '', t))); }
  const src = add(card, el('p', 'src'));
  src.append('여러 주에 추천한 AI는 가장 앞 순서로 추천한 주를 적었습니다. 순서는 AI 답에 나온 차례이며 품질이나 판매 순위가 아닙니다. 따옴표 안은 그 주 AI 답변에서 옮긴 말입니다. 출처: ', out('', 'GenRank.com', 'https://www.genrank.com/ko-kr'), ` (${weeks}). 장르·그림·분위기 분류는 Steam과 GenRank의 게임 설명을 바탕으로 정리했습니다. 표지는 Steam, 평가 수와 메타크리틱 점수는 SteamSpy와 Steam, 한글·영어 이름과 공식 사이트는 Wikidata와 Steam에서 가져왔습니다. 글꼴은 고운바탕(SIL OFL 1.1), 3D는 three.js(MIT)를 썼습니다.`);
  [...card.children].forEach((e, i) => e.style.animationDelay = 300 + i * 120 + 'ms');
  $('exit').replaceChildren(card); $('exit').hidden = false; $('exit').scrollTop = 0;
}
