/* 증례별 임상추론 평가(12-21) — 책 순서도를 나무로 보고, 학생이 밟은 경로를 채점.
   깊이우선탐색: ① 먼저 배제할 것을 확인하고 ② 정답 가지로 들어가 끝까지 묻고 ③ 다른 가지도 감별하되 ④ 같은 가지로 되돌아오지 않고 ⑤ 진찰로 확인.
   기준 데이터 = tools/case_eval.py(책 지침 + 시나리오에서 자동으로 만든 초안, 교수님 검수 전). 화면(index)과 로그 분석(tools/interview/run_logs.js)이 같이 씀. */
(function (root) {
  'use strict';
  const MAX = { ro: 10, hx: 30, ddx: 15, dfs: 15, pe: 25, link: 5 };
  const NAME = { ro: '먼저 배제할 것 확인', hx: '핵심 병력(정답 가지)', ddx: '다른 원인 감별', dfs: '한 가지를 끝까지(왔다 갔다 안 함)', pe: '필수 신체진찰', link: '병력으로 의심 → 진찰로 확인' };
  const r1 = (x) => Math.round(x * 10) / 10;
  // def: 한 증례의 기준, toks: 학생이 한 순서 ['q:onset', 'pe:item_021', …], only: 'pe' = 신체진찰만
  function run(def, toks, only) {
    const raw = toks; toks = toks.filter((t, i) => toks.indexOf(t) === i);   // raw: 같은 질문을 또 한 것까지(되돌아감을 보려고)
    const at = new Map(toks.map((t, i) => [t, i])), did = (c) => c.ids.some(i => at.has(i));
    const isPe = (c) => c.ids[0].startsWith('pe:');
    const G = (g) => def.crit.filter(c => c.g === g && (only !== 'pe' || isPe(c)));
    const rows = [], miss = [], good = [], tg = new Set(def.tgt), inT = (u) => u.some(i => tg.has(i));
    const put = (k, f, why) => rows.push({ k, n: NAME[k], max: MAX[k], got: r1(MAX[k] * f), why });
    const part = (k, L) => {
      if (!L.length) return;
      const ok = L.filter(did); put(k, ok.length / L.length, `${ok.length} / ${L.length}개`);
      L.filter(c => !did(c)).forEach(c => miss.push(Object.assign({ k }, c))); ok.forEach(c => good.push(Object.assign({ k }, c)));
    };
    part('ro', G('ro')); part('hx', G('hx'));
    // 감별: 다른 가지를 몇 개나 확인했나(3가지면 만점, 모자란 증례는 있는 만큼)
    const key = (c) => c.u.join(','), D = G('ddx'), all = new Set(D.map(key)), hit = new Set(D.filter(did).map(key)), need = Math.min(3, all.size);
    if (need) put('ddx', Math.min(1, hit.size / need), `다른 가지 ${hit.size}개 확인(${need}개면 만점)`);
    // 병력에서 밟은 가지의 차례. 이어지는 질문이 같은 가지를 가리키면 한 걸음, 떠났다가 돌아오면 '되돌아감'
    const walk = [], label = (u) => inT(u) && u.length <= Math.max(2, def.tgt.length) ? def.names[def.tgt[0]] : u.length > 3 ? def.names[u[0]] + ' 등' : u.map(i => def.names[i]).join('·');
    for (const t of raw) {
      if (!t.startsWith('q:')) continue;
      const u = def.tok[t]; if (!u) continue;
      const last = walk[walk.length - 1], x = last && last.u.filter(i => u.includes(i));
      if (x && x.length) { last.u = x; last.t.push(t); } else walk.push({ u: u.slice(), t: [t] });
    }
    // 넓은 가지(감염)를 본 뒤 그 안의 좁은 가지(호흡기)로 들어가는 것은 되돌아감이 아니라 '깊이' 들어간 것
    let back = 0; walk.forEach((w, i) => { if (walk.slice(0, Math.max(0, i - 1)).some(v => v.u.every(j => w.u.includes(j)))) { w.back = true; back++; } w.n = label(w.u); w.hit = inT(w.u); w.star = w.hit && w.u.length <= Math.max(3, def.tgt.length); if (w.u.length > 3) w.n = '넓게(' + w.n + ')'; });
    const can = Object.entries(def.tok).some(([t, u]) => t.startsWith('q:') && inT(u)), reach = walk.some(w => w.hit);   // can: 질문만으로 정답 가지에 닿을 수 있는 증례인가
    if (only !== 'pe' && tg.size) put('dfs', walk.length < 2 ? 0 : Math.max(0, 1 - back / 5) * (can && !reach ? 0.5 : 1), walk.length < 2 ? '가지를 나누는 질문이 거의 없음' : (back ? `떠난 가지로 ${back}번 되돌아감` : `가지 ${walk.length}개를 차례로 확인`) + (can && !reach ? ' · 정답 가지에는 가지 못함(절반만)' : ''));
    part('pe', G('pe'));
    const hxI = toks.findIndex(t => t.startsWith('q:') && def.crit.some(c => c.g === 'hx' && c.ids.includes(t)));
    const peI = toks.findIndex(t => t.startsWith('pe:') && def.crit.some(c => c.g === 'pe' && c.ids.includes(t)));
    if (only !== 'pe') put('link', hxI >= 0 && peI > hxI ? 1 : 0, peI < 0 ? '필수 진찰을 하지 않음' : hxI < 0 ? '핵심 병력 없이 진찰' : peI > hxI ? '병력을 묻고 진찰로 확인' : '진찰을 먼저 함');
    const got = rows.reduce((a, r) => a + r.got, 0), full = rows.reduce((a, r) => a + r.max, 0);
    // 피드백 문장
    const fb = [], cut = (s) => s.split(' / ')[0].slice(0, 70), R = Object.fromEntries(rows.map(r => [r.k, r]));
    const m = (k) => miss.filter(x => x.k === k).sort((a, b) => b.src.includes('◀') - a.src.includes('◀')),   // 책이 정답 가지로 짚은 것부터
      names = (k, n) => m(k).slice(0, n).map(c => `'${cut(c.x)}'(${c.src.split(' · ')[0]})`).join(', ');
    if (R.hx && R.hx.got >= MAX.hx * 0.7) fb.push(['+', '핵심 병력을 고루 물었습니다.']);
    if (R.pe && R.pe.got >= MAX.pe * 0.7) fb.push(['+', '필수 신체진찰을 했습니다.']);
    if (R.dfs && walk.length >= 2 && !back) fb.push(['+', '한 원인을 확인한 뒤 다음 원인으로 넘어가 질문 흐름이 이어졌습니다.']);
    if (m('pe').length) fb.push(['-', `빠뜨린 필수 진찰: ${names('pe', 3)}`]);
    if (m('hx').length) fb.push(['-', `더 물어야 할 핵심 병력: ${names('hx', 3)}`]);
    if (m('ro').length) fb.push(['-', `먼저 배제할 것(${def.ro.join(', ')}): ${names('ro', 2)}`]);
    if (need && hit.size < need) { const L = [...new Map(D.filter(c => !did(c)).map(c => [key(c), c])).values()].slice(0, 3); if (L.length) fb.push(['-', `다른 원인도 감별하세요: ${L.map(c => label(c.u)).join(', ')}`]); }
    if (only !== 'pe' && can && !reach && walk.length) fb.push(['-', `정답 가지(${def.names[def.tgt[0]]})를 확인하는 질문이 없었습니다.`]);
    if (back) fb.push(['-', `이미 확인한 원인으로 되돌아갔습니다: ${[...new Set(walk.filter(w => w.back).map(w => w.n))].join(', ')} — 한 원인은 한 번에 끝까지 확인하세요.`]);
    return { tot: full ? Math.round(got * 100 / full) : 0, got: r1(got), full, rows, miss, good, walk, back, fb };
  }
  // ---------------------------------------------------------------- 갈림길 흐름(12-27, 교수님 방향: 순서도를 위에서 아래로 따라가 갈림길마다 가르는 질문·진찰로 좁혀 진단명에 도착)
  // def.gates = 정답 경로의 칸마다 { n 칸 이름, alt 다른 갈래, by 가르는 질문·진찰, own 이 칸만 가르는 것, bx 책 문장 } (tools/case_eval.py)
  // 통과 = by 중 하나를 함. by 가 없는 칸 = 책에 가르는 질문·진찰이 없는 갈림길 → 매기지 않음(none)
  const opt = { fill: false };
  function gates(def, toks) {
    if (!def || !def.gates || !def.gates.length) return null;
    const at = new Map(); toks.forEach((t, i) => { if (!at.has(t)) at.set(t, i); });
    // 책에 질문이 없는 갈림길(fill, 2027-01-02 tools/gate_fill.py): 병력·진찰로 가를 수 있는 곳(H·B)은 AI 보충 평가 기준을 붙여 둠.
    // opt.fill 이 켜져 있을 때만 그 보충 평가 기준으로 매김(교수님 답 전이라 기본은 끔) — 꺼져 있어도 했는지는 보여 줌(sug)
    const steps = def.gates.map(g => {
      const f = !g.by.length && g.fill && /[HB]/.test(g.fill.k) ? g.fill : null, ai = !!(f && opt.fill);
      const by = ai ? f.sug : g.by, hit = by.filter(t => at.has(t)), first = hit.length ? Math.min(...hit.map(t => at.get(t))) : null;
      return { n: g.n, alt: g.alt, leaf: g.leaf, none: !by.length, ok: hit.length > 0, pe: hit.some(t => t.startsWith('pe:')), q: hit.some(t => t.startsWith('q:')),
        first, by: hit, need: ai ? f.sug : g.own && g.own.length ? g.own : g.by, bx: g.bx || {}, ai, fill: g.fill || null,
        sug: f && !ai ? f.sug.filter(t => at.has(t)) : [] };
    });
    const E = steps.filter(s => !s.none), P = E.filter(s => s.ok), ord = P.map(s => s.first);
    const td = ord.every((x, i) => !i || x >= ord[i - 1]);           // 위 칸을 먼저 가르고 아래 칸으로(첫 질문 기준)
    let stop = null; for (const s of E) if (!s.ok) { stop = s; break; }   // 처음 놓친 갈림길
    const fb = [];
    if (E.length && !stop) fb.push(['+', `순서도의 갈림길 ${E.length}곳의 질문을 모두 하며 ${steps[steps.length - 1].n}까지 내려갔습니다.`]);
    if (E.length && !stop && td && E.length > 1) fb.push(['+', '위 갈림길부터 차례로 좁혀 내려갔습니다.']);
    if (stop) {
      const ex = stop.need.map(t => stop.bx[t]).filter(Boolean)[0];
      fb.push(['-', `'${stop.n}' 갈림길(다른 갈래: ${stop.alt.slice(0, 3).join(', ') || '—'})의 질문(병력 질문·신체진찰)을 하지 않았습니다.` + (ex ? ` 예: ${ex.replace(/\s*\(책.*$/, '').slice(0, 60)}` : stop.ai ? ` 예(AI 보충): ${stop.fill.why}` : '')]);
    }
    if (P.length > 1 && !td) fb.push(['-', '아래 갈림길을 먼저 확인하고 위 갈림길은 나중에 확인했습니다 — 큰 갈래부터 좁혀 가세요.']);
    const end = steps[steps.length - 1];
    if (end && end.ok && !end.pe && E.length) {
      const pe = Object.keys(end.bx).filter(t => t.startsWith('pe:') && def.gates[def.gates.length - 1].by.includes(t));
      if (pe.length) fb.push(['-', `마지막 갈림길(${end.n})은 병력으로 짚었습니다. 진찰로도 확인하세요: ${end.bx[pe[0]].replace(/\s*\(책.*$/, '').slice(0, 50)}`]);
    }
    return { steps, n: E.length, pass: P.length, td, stop: stop && stop.n, full: E.length > 0 && !stop, fb };
  }
  // ---------------------------------------------------------------- 신체진찰 흐름(2027-01-02, 사용자: 신체진찰을 증례에 맞게 순서도 흐름대로 했는지 — 순서도가 단순하니 방안을 더 찾기)
  // ① 가르는 진찰: 갈림길마다 그 칸을 가르는 신체진찰(책 갈림길 질문 중 진찰 + opt.fill 이면 AI 보충 평가 기준 중 진찰)을 했는지
  //    pe ✔ 진찰로 확인 · hx △ 병력으로만 · miss ✘ · none '·' 가르는 진찰이 없는 칸
  // ② 소견 → 추론: 이 환자의 이상 소견(def.finds, tools/case_eval.py add_finds)을 진찰로 보았는지, 본 뒤에 더 아래 갈림길을 확인했거나 진단이 맞았는지(이음)
  // goalSt = 진단 판정(ok·near·ddx·no·none), nm = 토큰 → 이름
  function peFlow(def, toks, goalSt, nm) {
    if (!def || !def.gates || !def.gates.length) return null;
    nm = nm || ((t) => t);
    const at = new Map(); toks.forEach((t, i) => { if (!at.has(t)) at.set(t, i); });
    const crit = (g) => g.by.concat(!g.by.length && g.fill && /[HB]/.test(g.fill.k) && opt.fill ? g.fill.sug : []);
    const steps = def.gates.map((g) => {
      const c = crit(g), disc = c.filter(t => t.startsWith('pe:')), pe = disc.filter(t => at.has(t)), hx = c.filter(t => t.startsWith('q:') && at.has(t));
      const st = !disc.length ? 'none' : pe.length ? 'pe' : hx.length ? 'hx' : 'miss';
      return { n: g.n, leaf: g.leaf, st, disc, pe, ai: !g.by.length && !!disc.length };
    });
    const dxOk = goalSt === 'ok' || goalSt === 'near';
    const finds = (def.finds || []).map((f) => {
      const i = at.has(f.t) ? at.get(f.t) : null;
      let deeper = false;
      if (i != null) for (let j = Math.max(f.g, 0) + (f.g >= 0 ? 1 : 0); j < def.gates.length; j++) if (crit(def.gates[j]).some(t => at.has(t) && at.get(t) > i)) { deeper = true; break; }
      return { t: f.t, x: f.x, g: f.g, seen: i != null, link: i != null && (deeper || dxOk), deeper };
    });
    const E = steps.filter(s => s.st !== 'none'), P = E.filter(s => s.st === 'pe'), S = finds.filter(f => f.seen), L = S.filter(f => f.link);
    const key = finds.filter(f => f.g >= 0), keyMiss = key.filter(f => !f.seen);
    const fb = [];
    if (E.length && P.length === E.length) fb.push(['+', `진찰로 가를 수 있는 갈림길 ${E.length}곳을 모두 진찰로 확인했습니다.`]);
    const h = E.find(s => s.st === 'hx'), m = E.find(s => s.st === 'miss');
    if (h) fb.push(['-', `'${h.n}' 갈림길은 병력으로만 짚었습니다. 진찰로도 확인하세요: ${h.disc.slice(0, 3).map(nm).join(', ')}`]);
    if (m) fb.push(['-', `'${m.n}' 갈림길을 가르는 진찰을 하지 않았습니다: ${m.disc.slice(0, 3).map(nm).join(', ')}`]);
    if (keyMiss.length) fb.push(['-', `순서도 길 위의 이상 소견을 보지 못했습니다: ${[...new Set(keyMiss.map(f => nm(f.t)))].slice(0, 4).join(', ')}`]);
    const ok = L.filter(f => f.deeper)[0];
    if (ok) fb.push(['+', `'${nm(ok.t)}'에서 이상 소견을 보고 더 아래 갈림길로 좁혀 갔습니다.`]);
    else if (L.length) fb.push(['+', `본 이상 소견(${nm(L[0].t)})과 맞는 진단에 도착했습니다.`]);
    const un = S.filter(f => !f.link);
    if (un.length) fb.push(['-', `이상 소견을 보고도(${[...new Set(un.map(f => nm(f.t)))].slice(0, 3).join(', ')}) 그 뒤에 좁혀 가지 않았고 진단도 맞지 않았습니다 — 본 소견이 어느 갈래를 가리키는지 생각해 보세요.`]);
    if (dxOk && finds.length && !S.length) fb.push(['-', '진단은 맞혔지만 이 환자의 이상 소견을 진찰로 하나도 확인하지 않았습니다.']);
    return { steps, n: E.length, pe: P.length, finds, seen: S.length, link: L.length, key: key.length, fb };
  }
  // ---------------------------------------------------------------- 목표(진단) 도달: 학생이 적은 진단명 ↔ 맞음·비슷함 이름(tools/book/dx_accept.txt)
  const nz = (s) => String(s || '').toLowerCase().replace(/불안정/g, '비특이').replace(/갑상샘/g, '갑상선').replace(/급성|만성|의심|[^가-힣a-z0-9]/g, '');
  const abbr = (n) => /^[a-z0-9]{2,4}$/.test(n);
  // 영어 줄임말(MG, RA…)은 낱말 전체가 같을 때만
  const hit = (txt, names) => { const n = nz(txt), w = String(txt).toLowerCase().split(/[^a-z0-9]+/); return (names || []).some(x => { const a = nz(x); return a && (abbr(a) ? w.includes(a) || n === a : n.includes(a)); }); };
  const GOAL = { ok: '진단 맞음', near: '비슷하지만 정확하지 않음', ddx: '감별 진단에만 있음', no: '진단 다름', none: '진단을 적지 않음' };
  // dx: { main, ddx, fix } fix = 교수자가 고친 판정
  function goal(def, dx) {
    if (dx && dx.fix) return { st: dx.fix, n: GOAL[dx.fix], fix: true };
    if (!dx || !(dx.main || dx.ddx)) return { st: 'none', n: GOAL.none };
    const parts = String(dx.main || '').split(/[,;/\n]|또는|혹은/).filter(x => x.trim()), rest = parts.slice(1).concat(dx.ddx || '').join(', ');
    const st = hit(parts[0] || '', def.acc) ? 'ok' : hit(rest, def.acc) ? 'ddx' : hit(parts[0] || '', def.near) ? 'near' : 'no';
    return { st, n: GOAL[st] };
  }
  // 면담 로그: 학생이 말로 설명한 진단 찾기(질문은 빼고, 진단을 말하는 문장에서만)
  function spoken(def, texts) {
    const L = texts.filter(t => /의심|가능성|보입|보여|보이|같습니다|같아요|같은데|진단|생각|때문|판단|추정|입니다|이에요|예요/.test(t) && !/아버지|어머니|가족|동생|언니|오빠|누나|형이/.test(t) && !/(나요|세요|신가요|ㄴ가요|인가요|있을까요|습니까)[?？.\s]*$/.test(t));
    const f = (N) => L.filter(t => hit(t, N)).pop(), a = f(def.acc), b = f(def.near), t = a || b;
    return t ? { st: a ? 'ok' : 'near', n: GOAL[a ? 'ok' : 'near'], text: t } : { st: 'none', n: '진단을 말하지 않음(또는 찾지 못함)' };
  }
  // 목표와 과정을 같이 본 한 문장
  function verdict(g, tot) {
    const good = tot >= 70;
    if (g.st === 'ok') return good ? '진단에 도달했고 과정도 좋습니다.' : '진단은 맞혔지만, 거기까지 간 과정에 빠진 것이 있습니다.';
    if (g.st === 'near' || g.st === 'ddx') return good ? '과정은 좋습니다. 마지막에 진단을 더 정확히 좁혀 보세요.' : '방향은 맞지만, 확인할 것을 더 확인해야 진단을 좁힐 수 있습니다.';
    if (g.st === 'no') return good ? '필요한 것은 대부분 확인했지만 결론이 다릅니다. 모은 정보를 다시 해석해 보세요.' : '진단과 과정 모두 다시 살펴보세요.';
    return '';
  }
  root.CaseEval = { goal, spoken, verdict, GOAL, run, gates, peFlow, NAME, MAX, opt };
})(typeof window !== 'undefined' ? window : globalThis);
