// 브라우저 시험: 제목 → 갈림길을 끝까지 → 출구. 데스크톱·폰. 인자: 주소, 화면 사진 폴더
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core'); // playwright-core가 다른 곳에 있으면 PLAYWRIGHT에 그 경로
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:8942/', out = process.argv[3];
const b = await chromium.launch(), errs = [], banners = new Set();
// [폭, 높이, 이름, 첫 갈림길에서 고를 번호, 그 뒤 고를 번호(-1 = 마지막)]
for (const [w, h, n, first, rest] of [[1280, 800, 'd', 0, 0], [390, 640, 'm', 3, 0], [390, 640, 'n', 0, -1], [1280, 800, 'e', 5, -1]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e)));
  const bad = []; p.on('response', r => r.status() >= 400 && bad.push(r.url()));
  await p.goto(base + '?fast'); await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => document.getElementById('view').getBoundingClientRect().height > innerHeight * .9), '제목 화면에서 복도가 화면 전체에 깔리지 않음');
  if (out) await p.screenshot({ path: `${out}/${n}-0-title.png` });
  // 퀘스트 배너: 빠른 시험에서는 금세 지나가므로 뜨는 순간을 기록한다
  await p.evaluate(() => { const b = document.getElementById('ban'); window.seen = []; new MutationObserver(() => { const k = b.querySelector('.k'); if (k) { const r = b.getBoundingClientRect(); seen.push([k.textContent, k.textContent !== '퀘스트 완료' || (!b.querySelector('.ans') || /^AI \d+곳 (모두|중 \d+곳이) 이런 게임을 추천$/.test(b.querySelector('.ans b').textContent)) && !/\d+개/.test(b.textContent), getComputedStyle(b).pointerEvents === 'none' && r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth]); } }).observe(b, { childList: true }); });
  const total = await p.textContent('#left'); await p.click('#go'); await p.click('#next'); await p.click('#next'); // 아무것도 고르지 않으면 원래 미로
  let steps = 0;
  for (; ; steps++) {
    await p.waitForSelector('.opt:not(:disabled), #exit:not([hidden])', { timeout: 40000 }).catch(async e => { console.log('멈춘 화면:', n, steps, JSON.stringify(await p.evaluate(() => ({ say: document.getElementById('say').textContent, talk: document.getElementById('talk').hidden, exit: document.getElementById('exit').hidden, opts: [...document.querySelectorAll('.opt')].map(b => [b.textContent, b.disabled, Math.round(b.getBoundingClientRect().height), getComputedStyle(b).visibility]), box: Math.round(document.getElementById('opts').getBoundingClientRect().height) })))); if (out) await p.screenshot({ path: `${out}/stuck-${n}-${steps}.png` }); throw e; });
    if (await p.isVisible('#exit')) break;
    await p.waitForTimeout(500); // 선택지가 떠오르는 움직임이 끝난 뒤 잰다
    const bs = p.locator('.opt'), cnt = await bs.count(), k = steps === 0 ? Math.min(first, cnt - 1) : rest < 0 ? cnt - 1 : 0; // 첫 장면이 둘로 가르는 장면이면 마지막 것
    assert.ok(await p.evaluate(() => document.getElementById('bar').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollHeight <= innerHeight), '상태 띠가 화면 밖으로 밀림');
    if (!steps) assert.ok(await p.evaluate(() => { const o = document.getElementById('path'), add = Array.from({ length: 40 }, () => { const e = o.lastElementChild.cloneNode(true); o.append(e); return e; }), ok = document.getElementById('bar').getBoundingClientRect().bottom <= innerHeight; add.forEach(e => e.remove()); return ok; }), '오래 걸으면 걸어온 길이 화면 밖으로 밀림');
    // 선택 판(명세 변경 2026-12-31): 여섯 개까지는 굴리지 않고 한 화면에 다 보인다. 그보다 많을 때만 안에서 굴리고 더 보기 단추가 뜬다. 판은 화면 밖으로 나가지 않는다
    assert.ok(await p.evaluate(() => { const o = document.getElementById('opts'), r = o.getBoundingClientRect(), rows = 6, over = o.children.length > rows; return r.bottom <= innerHeight && over === (o.scrollHeight > o.clientHeight + 1) && over === !document.getElementById('more').hidden && [...o.children].slice(0, rows).every(x => { const q = x.getBoundingClientRect(); return q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && x.scrollHeight <= x.clientHeight + 1; }); }), '선택 판: 여섯 개까지 다 보이고 글이 칸 밖으로 넘치지 않는다');
    assert.ok(await p.evaluate(() => document.getElementById('bar').getBoundingClientRect().height > 0 && document.querySelectorAll('#prog .pg').length <= 2), '상태 띠의 살피는 항목은 둘까지');
    assert.ok(await p.evaluate(() => { const R = e => e.getBoundingClientRect(), a = [...document.querySelectorAll('#prog p, #prog small')].map(R).filter(x => x.width), b = [...document.querySelectorAll('#path li')].map(R).filter(x => x.width); return a.every(x => x.right <= innerWidth * .6 && b.every(y => x.right <= y.left || x.left >= y.right || x.bottom <= y.top || x.top >= y.bottom)); }), '퀘스트 목록의 글이 걸어온 길과 겹침');
    const say = await p.textContent('#say'), m = say.match(/길동무 (둘|셋)이/);
    if (m) assert.equal(cnt, { 둘: 2, 셋: 3 }[m[1]], '길동무 수와 선택지 수');
    if (out) await p.screenshot({ path: `${out}/${n}-${steps + 1}.png` });
    console.log(n, say, '→', await bs.nth(k).textContent(), `(${cnt}개)`, '| 남은 출구', await p.textContent('#left'));
    await bs.nth(k).click();
  }
  await p.waitForTimeout(600);
  const seen = await p.evaluate(() => window.seen); assert.ok(seen.every(x => x[1]), '완료 배너의 AI 답 형식이 다르거나 게임 수가 나옴'); assert.ok(seen.every(x => x[2]), '배너가 선택을 막거나 화면을 넘침'); for (const x of seen) banners.add(x[0]); assert.equal(await p.locator('#ban > *').count(), 0, '출구에서 배너가 남음');
  const name = await p.textContent('#top'), asks = await p.locator('.slide').first().locator('.ai li').count(), text = await p.innerText('#exit');
  const go = await p.$('.btn.go'), href = go && await go.getAttribute('href');
  console.log(n, '출구:', name, '| 추천한 AI', asks, '|', (await p.innerText('#read')).replace(/\n/g, ', '), '|', go ? await go.textContent() : '버튼 없음', href || '');
  assert.ok(steps >= 4 && steps <= 32, '갈림길 수'); assert.ok((await p.locator('#read li').count()) >= 1 && (await p.locator('#read li').evaluateAll(a => a.every(li => li.querySelectorAll('.pick span').length >= 1 && li.querySelector('.tag') && (li.id === 'loose' || /\d개/.test(li.querySelector('.cnt').textContent))))), '항목마다 읽은 뜻과 그렇게 읽힌 답'); assert.doesNotMatch(await p.innerText('#read'), / 또는 /, '갈린 답을 또는으로 잇지 않는다'); assert.doesNotMatch(await p.innerText('#read') + '\n' + await p.innerText('#path'), /다$/m, '선택 기록은 구어체로 적지 않는다'); // 마지막 '출구로 나간다' 포함, 순서는 판마다 다름
  // 결과창(명세 변경 2026-12-31 밤): 질문이 제목, 그 아래 AI 몇 곳의 대답인지, 오른쪽에 주차·AI·순서. 추천한 AI 수가 제목과 같다
  assert.ok(name.length > 0); assert.ok(asks >= 1 && asks <= 6);
  const head = await p.locator('.slide').first().locator('header').innerText(); assert.match(head, /“.+”/); assert.match(head, asks === 6 ? /AI 6곳 모두 추천/ : new RegExp(`AI 6곳 중 ${asks}곳 추천`));
  assert.ok((await p.locator('.slide').first().locator('.who').allInnerTexts()).every(t => /^20\d\d년 \d+월 \d주차\s+\S.* (첫 번째|\d+번째) 추천$/.test(t)), '언제·어느 AI가·몇 번째로');
  assert.match(await p.locator('.slide .aih a').first().getAttribute('href'), /^https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+$/);
  assert.match(text, /출처: GenRank\.com/); assert.match(text, /순위가 아닙니다/); assert.doesNotMatch(text, /(^|\s)0시간/);
  if (go) { assert.match(href, /^https:\/\//); assert.ok(await go.evaluate(e => e.getBoundingClientRect().bottom <= innerHeight), '나가는 버튼이 첫 화면 밖'); }
  assert.equal(await p.locator('#path li.now').count(), 0, '출구에서도 걸어온 길 끝이 빈 채'); assert.equal(await p.locator('#path li.out').count(), 1);
  assert.ok(await p.$$eval('.slide', a => a.every(x => x.querySelector('.hero img')?.getAttribute('src'))), '표지 자리가 빔');
  assert.equal(await p.$$eval('img', x => x.filter(i => i.complete && !i.naturalWidth).length), 0, '깨진 그림'); // 아직 안 불러온 뒤쪽 카드 그림(lazy)은 깨진 것이 아니다
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '가로 넘침');
  assert.deepEqual(bad, [], '실패한 요청');
  if (out) await p.screenshot({ path: `${out}/${n}-exit.png` });
  // 결과 공유: 받은 사람은 같은 게임을 보고, '나도 해 보기'는 같은 타이틀로 간다
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }); });
  const sh = p.locator('.share').first(); await sh.click(); assert.equal(await sh.textContent(), '링크 복사됨'); const url = (await p.evaluate(() => window.copied)).split('\n').at(-1);
  const r = await b.newPage({ viewport: { width: w, height: h } }); r.on('pageerror', e => errs.push(String(e))); await r.goto(url); await r.waitForSelector('#top'); await r.waitForTimeout(600);
  assert.equal(await r.textContent('#top'), name); assert.equal(await r.locator('.slide').count(), 1); assert.equal(await r.locator('#read, .share').count(), 0); assert.ok(await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('again').getBoundingClientRect().bottom <= innerHeight), '공유 화면 넘침');
  if (out) await r.screenshot({ path: `${out}/${n}-shared.png` });
  await r.click('#again'); assert.ok(await r.isVisible('#title')); assert.equal(new URL(r.url()).search, ''); await r.close();
  await p.click('#again'); await p.click('#next'); await p.click('#next'); await p.waitForSelector('.opt:not(:disabled)'); assert.equal(await p.textContent('#left'), total); assert.equal(await p.textContent('#leftlab'), '남은 AI 추천 게임');
  await p.close();
}
// 들어가기 전에 고르기(명세 변경 2027-01-02, 질문 페이지 대신): 제목 → 어디서 → 어떤 게임 → 미로. 여러 개 고르고 되돌아가도 고른 것이 남는다
for (const [w, h] of [[1280, 800], [390, 640]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), bad = []; p.on('pageerror', e => errs.push(String(e))); p.on('response', r => r.status() >= 400 && bad.push(r.url()));
  const box = t => p.getByRole('checkbox', { name: t, exact: true }), on = async () => p.locator('#picks .on').allInnerTexts();
  const fits = async m => { await p.waitForTimeout(400); assert.ok(await p.evaluate(() => { const a = document.getElementById('ask'); return a.scrollHeight <= a.clientHeight + 1 && [...a.querySelectorAll('button:not([hidden])')].every(x => { const r = x.getBoundingClientRect(); return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 1; }); }), `${w} ${m}: 넘침`); if (out) await p.screenshot({ path: `${out}/ask-${w}-${m}.png` }); };
  await p.goto(base + '?fast'); const total = +await p.textContent('#left'); assert.equal(await p.textContent('#title h1'), '젠스케이프'); await p.click('#go');
  assert.equal(await p.textContent('#askq'), '어디서 할 게임을 찾으십니까?'); await p.click('#next'); await fits('all'); await p.click('#back'); // 안 고르면 모든 종류
  await box('PC').click(); await box('콘솔').click(); await box('VR').click(); await box('VR').click(); assert.deepEqual(await on(), ['PC', '콘솔']); assert.ok(await p.locator('#picks .on').last().evaluate(e => { e.focus(); return getComputedStyle(e).getPropertyValue('--f1').trim() === '#f6d27c'; }), '고른 칸은 마우스가 올라가도 밝은 판'); await fits('where'); await p.click('#next');
  assert.equal(await p.textContent('#askq'), '어떤 게임을 찾으십니까?'); await box('여럿이 하는 게임').click(); await box('스토리 좋은 게임').focus(); await p.keyboard.press('Space'); await fits('what');
  await p.click('#back'); assert.deepEqual(await on(), ['PC', '콘솔']); await p.click('#next'); assert.deepEqual(await on(), ['여럿이 하는 게임', '스토리 좋은 게임']); await p.click('#next'); let first;
  for (let i = 0; i < 40; i++) { await p.waitForSelector('.opt:not(:disabled), #exit:not([hidden])', { timeout: 40000 }); if (await p.isVisible('#exit')) break; first ??= +await p.textContent('#left'); if (w > 640) await p.keyboard.press('1'); else await p.locator('.opt').first().click(); // 번호로도 고른다
    await p.waitForTimeout(120); }
  assert.ok(first > 5 && first < total, '고른 만큼 줄어든 채로 시작'); await p.waitForTimeout(600);
  assert.deepEqual((await p.locator('#read li .tag').allInnerTexts()).slice(0, 2), ['PC · 콘솔 중 하나 이상', '여럿이 하는 게임 · 스토리 좋은 게임 중 하나 이상']); if (out) await p.screenshot({ path: `${out}/ask-${w}-exit.png`, fullPage: true });
  await p.click('#again'); assert.deepEqual(await on(), [], '다시 하기는 처음 선택을 비운다'); await p.click('#next'); assert.deepEqual(await on(), []); await box('여럿이 하는 게임').click(); await box('스토리 좋은 게임').click(); await p.click('#back'); await box('VR').click(); await p.click('#next'); // 기기를 바꾸면 없는 종류는 빠진다
  assert.deepEqual(await on(), []); await p.click('#next'); await p.waitForSelector('.opt:not(:disabled)'); assert.ok(+await p.textContent('#left') < total); assert.deepEqual(bad, []); console.log('고르고 들어가기', w, first); await p.close();
}
{ // 3D를 못 켜는 브라우저: 시작 버튼 대신 안내가 나온다
  const p = await b.newPage(); p.on('pageerror', e => errs.push(String(e)));
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  await p.goto(base); await p.waitForSelector('#no3d:not([hidden])'); assert.ok(!await p.isVisible('#go')); if (out) await p.screenshot({ path: `${out}/no3d.png` }); await p.close();
}
const p = await b.newPage(); // 없는 주소: 정적 서버에 따라 404 처리는 다르므로 파일만 확인
assert.equal((await p.goto(base + 'robots.txt')).status(), 200); assert.equal((await p.goto(base + 'og.png')).status(), 200);
assert.match(await (await p.goto(base + '404.html')).text(), /미로 입구로 가기/);
assert.deepEqual([...banners].sort(), ['새 퀘스트', '퀘스트 완료'], '퀘스트 시작·완료 배너'); assert.deepEqual(errs, [], '콘솔 오류'); await b.close(); console.log('브라우저 시험 통과');
