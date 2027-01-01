// 브라우저 시험: 제목 → 갈림길을 끝까지 → 출구. 데스크톱·폰. 인자: 주소, 화면 사진 폴더
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core'); // playwright-core가 다른 곳에 있으면 PLAYWRIGHT에 그 경로
import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:8942/', out = process.argv[3];
const b = await chromium.launch(), errs = [];
// [폭, 높이, 이름, 첫 갈림길에서 고를 번호, 그 뒤 고를 번호(-1 = 마지막)]
for (const [w, h, n, first, rest] of [[1280, 800, 'd', 0, 0], [390, 640, 'm', 3, 0], [390, 640, 'n', 0, -1], [1280, 800, 'e', 5, -1]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(String(e)));
  const bad = []; p.on('response', r => r.status() >= 400 && bad.push(r.url()));
  await p.goto(base + '?fast'); await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => document.getElementById('view').getBoundingClientRect().height > innerHeight * .9), '제목 화면에서 복도가 화면 전체에 깔리지 않음');
  if (out) await p.screenshot({ path: `${out}/${n}-0-title.png` });
  const total = await p.textContent('#left'); await p.click('#go');
  let steps = 0;
  for (; ; steps++) {
    await p.waitForSelector('.opt:not(:disabled), #exit:not([hidden])', { timeout: 40000 }).catch(async e => { console.log('멈춘 화면:', n, steps, JSON.stringify(await p.evaluate(() => ({ say: document.getElementById('say').textContent, talk: document.getElementById('talk').hidden, exit: document.getElementById('exit').hidden, opts: [...document.querySelectorAll('.opt')].map(b => [b.textContent, b.disabled, Math.round(b.getBoundingClientRect().height), getComputedStyle(b).visibility]), box: Math.round(document.getElementById('opts').getBoundingClientRect().height) })))); if (out) await p.screenshot({ path: `${out}/stuck-${n}-${steps}.png` }); throw e; });
    if (await p.isVisible('#exit')) break;
    await p.waitForTimeout(500); // 선택지가 떠오르는 움직임이 끝난 뒤 잰다
    const bs = p.locator('.opt'), cnt = await bs.count(), k = steps === 0 ? Math.min(first, cnt - 1) : rest < 0 ? cnt - 1 : 0; // 첫 장면이 둘로 가르는 장면이면 마지막 것
    assert.ok(await p.evaluate(() => document.getElementById('bar').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollHeight <= innerHeight), '상태 띠가 화면 밖으로 밀림');
    // 선택 판(명세 변경 2026-12-31): 여섯 개까지는 굴리지 않고 한 화면에 다 보인다. 그보다 많을 때만 안에서 굴리고 더 보기 단추가 뜬다. 판은 화면 밖으로 나가지 않는다
    assert.ok(await p.evaluate(() => { const o = document.getElementById('opts'), r = o.getBoundingClientRect(), rows = 6, over = o.children.length > rows; return r.bottom <= innerHeight && over === (o.scrollHeight > o.clientHeight + 1) && over === !document.getElementById('more').hidden && [...o.children].slice(0, rows).every(x => { const q = x.getBoundingClientRect(); return q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && x.scrollHeight <= x.clientHeight + 1; }); }), '선택 판: 여섯 개까지 다 보이고 글이 칸 밖으로 넘치지 않는다');
    assert.ok(await p.evaluate(() => document.getElementById('bar').getBoundingClientRect().height > 0 && document.querySelectorAll('#prog .pg').length <= 2), '상태 띠의 살피는 항목은 둘까지');
    const say = await p.textContent('#say'), m = say.match(/길동무 (둘|셋)이/);
    if (m) assert.equal(cnt, { 둘: 2, 셋: 3 }[m[1]], '길동무 수와 선택지 수');
    if (out) await p.screenshot({ path: `${out}/${n}-${steps + 1}.png` });
    console.log(n, say, '→', await bs.nth(k).textContent(), `(${cnt}개)`, '| 남은 출구', await p.textContent('#left'));
    await bs.nth(k).click();
  }
  await p.waitForTimeout(600);
  const name = await p.textContent('#top'), asks = await p.locator('.slide').first().locator('.ai li').count(), text = await p.innerText('#exit');
  const go = await p.$('.btn.go'), href = go && await go.getAttribute('href');
  console.log(n, '출구:', name, '| 추천한 AI', asks, '|', (await p.innerText('#read')).replace(/\n/g, ', '), '|', go ? await go.textContent() : '버튼 없음', href || '');
  assert.ok(steps >= 4 && steps <= 32, '갈림길 수'); assert.ok((await p.locator('#read li').count()) >= 1 && (await p.locator('#read li').evaluateAll(a => a.every(li => li.querySelectorAll('.pick span').length >= 1 && li.querySelector('.tag')))), '항목마다 읽은 뜻과 그렇게 읽힌 답'); assert.doesNotMatch(await p.innerText('#read'), / 또는 /, '갈린 답을 또는으로 잇지 않는다'); // 마지막 '출구로 나간다' 포함, 순서는 판마다 다름
  // 결과창(명세 변경 2026-12-31 밤): 질문이 제목, 그 아래 AI 몇 곳의 대답인지, 오른쪽에 주차·AI·순서. 추천한 AI 수가 제목과 같다
  assert.ok(name.length > 0); assert.ok(asks >= 1 && asks <= 6);
  const head = await p.locator('.slide').first().locator('header').innerText(); assert.match(head, /“.+”/); assert.match(head, asks === 6 ? /AI 6곳 모두 이렇게 대답했습니다/ : new RegExp(`AI 6곳 중 ${asks}곳이 이렇게 대답했습니다`));
  assert.ok((await p.locator('.slide').first().locator('.who').allInnerTexts()).every(t => /^20\d\d년 \d+월 \d주차\s+\S.*[이가] (첫 번째|\d+번째)로 추천$/.test(t)), '언제·어느 AI가·몇 번째로');
  assert.match(await p.locator('.slide .aih a').first().getAttribute('href'), /^https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+$/);
  assert.match(text, /출처: GenRank\.com/); assert.match(text, /순위가 아닙니다/); assert.doesNotMatch(text, /(^|\s)0시간/);
  if (go) { assert.match(href, /^https:\/\//); assert.ok(await go.evaluate(e => e.getBoundingClientRect().bottom <= innerHeight), '나가는 버튼이 첫 화면 밖'); }
  assert.equal(await p.locator('#path li.now').count(), 0, '출구에서도 걸어온 길 끝이 빈 채'); assert.equal(await p.locator('#path li.out').count(), 1);
  assert.equal(await p.$$eval('img', x => x.filter(i => i.complete && !i.naturalWidth).length), 0, '깨진 그림'); // 아직 안 불러온 뒤쪽 카드 그림(lazy)은 깨진 것이 아니다
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '가로 넘침');
  assert.deepEqual(bad, [], '실패한 요청');
  if (out) await p.screenshot({ path: `${out}/${n}-exit.png` });
  await p.click('#again'); await p.waitForSelector('.opt:not(:disabled)'); assert.equal(await p.textContent('#left'), total); assert.equal(await p.textContent('#leftlab'), '남은 출구');
  await p.close();
}
// 질문 페이지: 목록에서 질문을 고르고 들어가면 그 질문의 미로가 열리고, 결과 제목이 그 질문이다. 다시 하면 같은 질문에서 시작한다
for (const [w, h] of [[1280, 800], [390, 640]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), bad = []; p.on('pageerror', e => errs.push(String(e))); p.on('response', r => r.status() >= 400 && bad.push(r.url()));
  await p.goto(base + 'q/'); const links = await p.locator('#list .opt').evaluateAll(a => a.map(x => [x.getAttribute('href'), x.textContent, x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 1]));
  assert.ok(links.length > 20 && links.every(l => /^\/q\/[a-z0-9-]+\/$/.test(l[0]) && l[2]), '질문 목록'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight > innerHeight), '목록은 세로로만 넘긴다');
  for (const [href, q] of links) { // 모든 질문 페이지: 제목·주소·입구가 한 화면에
    await p.goto(new URL(href, base).href + '?fast'); assert.equal(await p.textContent('#title h1'), `“${q}”`); assert.ok((await p.title()).startsWith(q)); assert.ok((await p.getAttribute('link[rel=canonical]', 'href')).endsWith(href));
    assert.ok(await p.evaluate(() => { const t = document.getElementById('title'), r = document.getElementById('go').getBoundingClientRect(); return t.scrollHeight <= t.clientHeight + 1 && [...t.children].every(c => { const x = c.getBoundingClientRect(); return x.top >= 0 && x.bottom <= innerHeight && x.left >= 0 && x.right <= innerWidth; }) && r.height >= 44; }), `${w} ${q}: 제목 화면 넘침`);
  }
  const [href, q] = links.find(l => /친구랑/.test(l[1])); await p.goto(new URL(href, base).href + '?fast'); await p.click('#go'); let first;
  for (let i = 0; i < 40; i++) { await p.waitForSelector('.opt:not(:disabled), #exit:not([hidden])', { timeout: 40000 }); if (await p.isVisible('#exit')) break; first ??= await p.textContent('#left'); await p.locator('.opt').first().click(); await p.waitForTimeout(120); }
  await p.waitForTimeout(600); assert.ok((await p.locator('.slide header h2').allInnerTexts()).every(t => t === `“${q}”`), '결과 제목은 들어온 질문'); assert.ok((await p.locator('.slide .rare').first().innerText()).length > 10, '사실 한 줄');
  await p.click('#again'); await p.waitForSelector('.opt:not(:disabled)'); assert.equal(await p.textContent('#left'), first, '다시 해도 같은 질문'); assert.deepEqual(bad, []); console.log('질문 페이지', w, links.length, q, first); await p.close();
}
const p = await b.newPage(); // 없는 주소: 정적 서버에 따라 404 처리는 다르므로 파일만 확인
assert.equal((await p.goto(base + 'robots.txt')).status(), 200); assert.equal((await p.goto(base + 'og.png')).status(), 200);
assert.match(await (await p.goto(base + '404.html')).text(), /미로 입구로 가기/);
assert.deepEqual(errs, [], '콘솔 오류'); await b.close(); console.log('브라우저 시험 통과');
