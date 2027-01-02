// 미로 퀘스트: 취향 하나를 살피기 시작하면 "새 퀘스트", 정해지면 "퀘스트 완료". 연출은 걷는 동안 떠 있고 선택을 막지 않는다
// 항목: [이름(무엇을 찾는 퀘스트인지 그대로 적는다), 문장 그림(직접 그린 선, 24×24)]
export const QUESTS = {
  bag: ['할 기기 찾기', 'M7 20V9a5 5 0 0 1 10 0v11zM9.500 20v-5h5v5M10 4V2.500h4V4'],
  who: ['혼자·함께 정하기', 'M8 11a3.400 3.400 0 1 0 0-6.800 3.400 3.400 0 0 0 0 6.800zM2 20c0-4 2.500-6.500 6-6.500s6 2.500 6 6.500M15.500 4.600a3.200 3.200 0 0 1 0 6M17 13.600c3 .5 5 3 5 6.400'],
  first: ['맞는 난이도 찾기', 'M12 3v18M12 4.500h7l2 2.500-2 2.500h-7M12 11.500H6L4 14l2 2.500h6'],
  want: ['끌리는 게임 찾기', 'M12 3l2.600 6 6.400.6-4.800 4.300 1.400 6.300-5.600-3.300-5.600 3.300 1.400-6.300L3 9.600 9.400 9z'],
  toll: ['쓸 비용 정하기', 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 8l4 4-4 4-4-4z'],
  body: ['운동 취향 찾기', 'M2 8c6 7 14 7 20 0M2 16c6 5 14 5 20 0M5 11v7M10 13v6.500M14 13v6.500M19 11v7'],
  art: ['그래픽 취향 찾기', 'M3 4.500h18v15H3zM3 16l5-5 4 4 3-3 6 5M16 8.500v.01'],
  mood: ['분위기 취향 찾기', 'M19.500 14.500A8 8 0 1 1 9.500 4.500a6.500 6.500 0 0 0 10 10z'],
  fight: ['전투 취향 찾기', 'M4 3l13 13M20 3L7 16M14 19l5-5M5 14l5 5M17 17l4 4M7 17l-4 4'],
  dark: ['공포 취향 찾기', 'M2 12c5-7 15-7 20 0-5 7-15 7-20 0zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  camp: ['정착 취향 찾기', 'M12 4L3 20h18zM12 12l-4 8M12 12l4 8'],
  riddle: ['두뇌 취향 찾기', 'M6 11h12v9H6zM8.500 11V7.500a3.500 3.500 0 0 1 7 0V11M12 14.500v2.500'],
  fall: ['재도전 취향 찾기', 'M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500'],
  play: ['플레이 길이 정하기', 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9'],
  what: ['찾는 게임', 'M10.500 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5'],
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function emblem(q, full) {
  const e = el('span', full ? 'em full' : 'em'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', QUESTS[q][1]);
  svg.append(path); e.append(svg); return e;
}

// 왼쪽 목록: 진행 중인 것과 방금 끝난 것 하나. on = core의 prog, done = { q, got }, fresh = 방금 바뀐 항목
export function drawList(box, on, done, fresh) {
  const rows = on.map(x => {
    const row = el('div', fresh === x.q ? 'pg in' : 'pg'), side = el('div'), slots = el('span', 'sl');
    for (let k = 0; k < x.of; k++) slots.append(el('i', k < x.n ? 'f' : ''));
    side.append(el('p', '', QUESTS[x.q][0]), slots);
    if (x.of > 2) side.append(el('small', '', '한 번 더 확인'));
    row.setAttribute('role', 'img'); row.setAttribute('aria-label', `${QUESTS[x.q][0]}: ${x.of}회 중 ${x.n}회 응답`);
    row.append(emblem(x.q), side); return row;
  });
  if (done) {
    const row = el('div', fresh === done.q ? 'qd in' : 'qd'), side = el('div');
    side.append(el('p', '', done.got)); row.append(emblem(done.q, true), side); rows.push(row);
  }
  box.replaceChildren(...rows);
}

// 가운데 배너. ev = { q, got?, ai? }: got이 있으면 완료. ms(시간)를 받아 기다리는 함수를 넘겨받는다
let turn = 0;
export async function banner(box, ev, sleep) {
  const me = ++turn, done = ev.got != null, line = el('div', 'ln'), wash = el('div', 'wash');
  box.className = done ? '' : 's'; line.append(emblem(ev.q, done)); box.replaceChildren(wash);
  if (done) { const ray = el('div', 'ray'); for (let k = 0; k < 12; k++) { const i = el('i'); i.style.setProperty('--i', k); ray.append(i); } box.append(ray); }
  box.append(line, el('div', 'k up', done ? '퀘스트 완료' : '새 퀘스트'), el('div', 't up', done ? ev.got : QUESTS[ev.q][0]));
  if (done && ev.ai) { // 정해진 취향 → GenRank가 물은 질문 → 그렇게 답한 AI 수. 어떤 게임이 남고 빠졌는지는 출구에서만 보인다
    const ai = el('div', 'ans up2'), { q, n, of } = ev.ai;
    ai.append(el('small', '', '내 취향과 이어진 GenRank 질문'), el('p', '', `“${q}”`), el('b', '', `AI ${of}곳 ${n === of ? '모두' : `중 ${n}곳이`} 이런 게임을 추천`)); box.append(ai);
  }
  await sleep(done ? 4200 : 1900); if (me !== turn) return;
  box.classList.add('out'); await sleep(430); if (me === turn) clearBanner(box);
}
export function clearBanner(box) { turn++; box.replaceChildren(); box.className = ''; }
