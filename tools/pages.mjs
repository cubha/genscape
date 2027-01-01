// 질문마다 열리는 주소를 만든다 → public/q/{질문}/index.html, 질문 목록 public/q/index.html, sitemap.xml. build.py가 끝에 부른다
// 질문 페이지는 index.html과 같은 게임이다. 머리말과 제목 화면만 그 질문의 것으로 바꾸고, body의 data-q로 어느 질문인지 알린다
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { G, D, N } from '../public/data.js';
import { makeFlow, span } from '../public/core.js';
const P = new URL('../public/', import.meta.url), SITE = 'https://hanpan-maze.vercel.app/', F = makeFlow(G, D, N);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const put = (h, a, b) => { if (h.split(a).length !== 2) throw Error(`한 번만 나와야 한다: ${a}`); return h.replace(a, () => b); };
const between = (h, a, b, x) => { const i = h.indexOf(a), j = h.indexOf(b, i); if (i < 0 || j < 0) throw Error(`없음: ${a}`); return h.slice(0, i) + x + h.slice(j + b.length); };
const home = readFileSync(new URL('index.html', P), 'utf8');
const week = span(D.W);

// 머리말: 제목·설명·주소
const head = (h, path, title, desc) => {
  h = between(h, '<title>', '</title>', `<base href="/">\n<title>${esc(title)}</title>`);
  h = between(h, '<meta name="description"', '">', `<meta name="description" content="${esc(desc)}">`);
  h = between(h, '<meta property="og:title"', '">', `<meta property="og:title" content="${esc(title)}">`);
  h = between(h, '<meta property="og:description"', '">', `<meta property="og:description" content="${esc(desc)}">`);
  h = between(h, '<meta property="og:url"', '">', `<meta property="og:url" content="${SITE}${path}">`);
  return between(h, '<link rel="canonical"', '">', `<link rel="canonical" href="${SITE}${path}">`);
};

// 그 질문의 답에서 뽑은 두 마디: 가장 많은 AI가 추천한 게임, 한 곳만 추천한 게임
export function facts(i) {
  const r = F.result(F.start(i)), all = [r, ...r.others].map(x => ({ sure: !D.Z.includes(x.key), name: x.name.replace(/^(.*[가-힣].*?) \([^)]*\)$/, '$1'), n: x.ask.n, ai: x.recs[0].ai, rank: x.recs[0].rank })), of = D.A.length;
  const max = Math.max(...all.map(x => x.n)), top = all.filter(x => x.n === max), solo = all.filter(x => x.n === 1 && x.sure).sort((a, b) => a.rank - b.rank)[0];
  const names = top.slice(0, 3).map(x => x.name).join(', ') + (top.length > 3 ? ' 등' : '');
  return [max < 2 ? 'AI마다 추천이 달라 두 곳 이상이 함께 추천한 게임이 없습니다.' : `AI ${of}곳${max === of ? '이 모두' : ` 중 ${max}곳이`} 추천한 게임은 ${names}입니다.`, max > 1 && solo ? `${solo.ai}만 추천한 게임에는 ${solo.name}도 있습니다.` : ''].filter(Boolean);
}

const title = (q, i) => `<section id="title">
      <p class="tag">GenRank가 AI에게 물었습니다</p>
      <h1 class="q">“${esc(q)}”</h1>
      <div class="orn"></div>
      <p>${facts(i).map(esc).join('<br>')}</p>
      <p>이 질문에 AI가 추천한 게임 중 내 취향에 맞는 게임을 찾아 보세요.</p>
      <button id="go">미로에 들어간다</button>
      <p class="links"><a href="https://www.genrank.com/ko-kr/q/${esc(D.SL[i])}" target="_blank" rel="noopener">GenRank에서 이 질문 보기</a><a href="/q/">다른 질문 보기</a></p>
      <p class="src">출처: GenRank.com (${esc(week)}). 추천한 AI의 수는 품질이나 판매 순위가 아닙니다.</p>
    </section>`;

rmSync(new URL('q/', P), { recursive: true, force: true });
D.QS.forEach((q, i) => {
  const slug = D.SL[i]; if (!/^[a-z0-9-]+$/.test(slug)) throw Error('주소로 쓸 수 없음 ' + slug);
  let h = head(home, `q/${slug}/`, `${q} | 젠스케이프`, `${facts(i).join(' ')} 이 질문에 AI가 추천한 게임 중 나에게 맞는 게임을 미로에서 찾아 보세요. 출처: GenRank.com`);
  h = put(between(h, '<section id="title">', '</section>', title(q, i)), '<body>', `<body data-q="${slug}">`);
  const dir = new URL(`q/${slug}/`, P); mkdirSync(dir, { recursive: true }); writeFileSync(new URL('index.html', dir), h);
});

// 질문 목록
const KIND = [['PC', /PC|노트북/], ['콘솔', /콘솔/], ['모바일', /모바일/], ['VR', /VR/], ['인디', /인디/], ['그 밖의 게임', /./]], used = new Set();
const list = KIND.map(([name, re]) => { const a = D.QS.map((q, i) => i).filter(i => !used.has(i) && re.test(D.QS[i])); a.forEach(i => used.add(i));
  return `<section><h2>${name}</h2><ul>${a.map(i => `<li><a class="opt" href="/q/${D.SL[i]}/"><span>${esc(D.QS[i])}</span></a></li>`).join('')}</ul></section>`; }).join('\n');
let h = head(home, 'q/', 'GenRank가 AI에게 물은 게임 질문 | 젠스케이프', 'GenRank가 AI에게 물은 게임 질문을 고르면, AI가 그 질문에 추천한 게임 중 나에게 맞는 게임을 미로에서 찾습니다. 출처: GenRank.com');
h = between(h, '<body>', '</body>', `<body id="list">
<main>
<h1>궁금한 질문을 고르세요</h1>
<p>GenRank가 AI에게 물은 게임 질문입니다. 고른 질문에 AI가 추천한 게임 중에서 나에게 맞는 게임을 찾습니다.</p>
${list}
<p class="links"><a href="/">질문을 고르지 않고 미로에 들어가기</a></p>
<p class="src">출처: GenRank.com (${esc(week)})</p>
</main>
</body>`);
writeFileSync(new URL('q/index.html', P), h);
writeFileSync(new URL('sitemap.xml', P), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'q/', ...D.SL.map(s => `q/${s}/`)].map(u => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
