/* 교수님 면담 프로그램(글 대화창) 기록 읽기 — 12-11 교수님 회의: '면담실 기록(JSON·엑셀, 서버 저장)을 가져와 진찰실 기록과 모아 평가'
   JSON · 엑셀(xlsx) · CSV 를 한 가지 꼴로 바꿈:
     { hid, file, sid, student, caseRef, start(ms|null), turns: [{ at(ms|null), who: 'doc'|'pt'|'sys', text }] }
   서버 형식을 아직 받지 못해 열 이름·키 이름을 넓게 짐작합니다(KEYS). 실제 형식이 오면 KEYS·ROLE 만 고치면 됩니다.
   외부 라이브러리 없음: xlsx 는 브라우저 내장 DecompressionStream 으로 풉니다. */
(function () {
  'use strict';
  const norm = (k) => String(k).toLowerCase().replace(/[\s_\-.()/·]/g, '');
  // 키 이름(소문자, 띄어쓰기·_·- 뺀 꼴) — 앞에 있을수록 먼저
  const KEYS = {
    text: ['content', 'text', 'message', 'msg', 'utterance', 'body', 'chat', '내용', '발화', '발화내용', '대화', '대화내용', '메시지', '문장', '채팅'],
    role: ['role', 'speaker', 'sender', 'who', 'from', 'author', 'type', 'side', '화자', '역할', '발화자', '구분', '보낸사람', '작성자'],
    time: ['timestamp', 'time', 'createdat', 'created', 'datetime', 'date', 'at', 'ts', 'sentat', '시간', '시각', '일시', '날짜', '작성시간', '보낸시간'],
    sid: ['sessionid', 'sid', 'session', 'conversationid', 'chatid', 'threadid', 'roomid', '세션', '세션id', '세션번호', '대화id', '대화번호'],
    student: ['studentid', 'student', 'studentname', 'studentno', 'userid', 'username', 'user', 'name', 'learner', '학번', '학생', '학생명', '학생이름', '이름', '사용자', '수험번호', '응시자'],
    case: ['caseid', 'case', 'caseno', 'casenumber', 'casename', 'scenarioid', 'scenario', 'scenarioname', 'patientid', 'patient', 'patientname', 'disease', 'diagnosis',
      '증례', '증례번호', '증례명', '케이스', '케이스번호', '시나리오', '시나리오번호', '시나리오명', '환자', '환자명', '환자이름', '질환', '질환명', '진단', '진단명'],
    start: ['startedat', 'starttime', 'start', 'begin', 'createdat', '시작', '시작시간', '시작시각', '면담시작'],
    q: ['question', 'studentquestion', 'doctorquestion', 'input', 'prompt', 'ask', '질문', '학생질문', '의사질문', '학생발화', '의사발화'],
    a: ['answer', 'response', 'reply', 'output', 'patientanswer', '답변', '답', '환자답변', '환자답', '응답', '환자발화'],
  };
  const KN = Object.fromEntries(Object.entries(KEYS).map(([g, L]) => [g, L.map(norm)]));
  const ROLE = {
    doc: ['user', 'human', 'student', 'doctor', 'me', 'examiner', 'learner', 'question', 'q', '학생', '의사', '학생의사', '수험생', '응시자', '질문'],
    pt: ['assistant', 'ai', 'bot', 'patient', 'sp', 'model', 'gpt', 'claude', 'answer', 'a', 'virtualpatient', '환자', '보호자', '표준화환자', '가상환자', '답변', '응답'],
    sys: ['system', 'sys', 'developer', 'tool', '시스템', '안내'],
  };
  function roleOf(v) {
    const r = norm(v == null ? '' : v);
    if (!r) return null;
    for (const [w, L] of Object.entries(ROLE)) if (L.includes(r)) return w;
    for (const [w, L] of Object.entries(ROLE)) if (L.some(x => x.length > 2 && r.includes(x))) return w;
    return null;
  }
  // 객체에서 그 묶음의 값(키 이름이 맞는 것 중 앞선 것)
  function pick(o, g) {
    if (!o || typeof o !== 'object') return undefined;
    const ks = Object.keys(o), nk = ks.map(norm);
    for (const want of KN[g]) { const i = nk.indexOf(want); if (i >= 0 && o[ks[i]] != null && o[ks[i]] !== '') return o[ks[i]]; }
    return undefined;
  }
  // 글(OpenAI 꼴 content: [{type:'text', text}] 도)
  function textOf(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number') return String(v);
    if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join(' ');
    if (typeof v === 'object') return textOf(v.text != null ? v.text : v.content != null ? v.content : v.value);
    return '';
  }
  // 시간 → ms. 숫자: ms / 초 / 엑셀 날짜 일련번호. 글: ISO·'2026-12-11 14:03:22'·'2026. 12. 11. 오후 2:03:22'
  function timeOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v).trim())) {
      const n = +v;
      if (n > 1e12) return n; if (n > 1e9) return n * 1000;
      if (n > 20000 && n < 80000) return Math.round((n - 25569) * 86400000 + new Date().getTimezoneOffset() * 60000);   // 엑셀 날짜(현지 시각)
      return null;
    }
    let s = String(v).trim();
    const k = s.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (k) { let h = +k[5]; if (k[4] === '오후' && h < 12) h += 12; if (k[4] === '오전' && h === 12) h = 0; return new Date(+k[1], +k[2] - 1, +k[3], h, +k[6], +(k[7] || 0)).getTime(); }
    if (/^\d{4}-\d{2}-\d{2} \d/.test(s)) s = s.replace(' ', 'T');
    const t = Date.parse(s);
    return isNaN(t) ? null : t;
  }
  const scalar = (v) => v != null && typeof v !== 'object';
  function metaOf(o) {
    const m = {};
    for (const g of ['sid', 'student', 'case', 'start']) { const v = pick(o, g); if (scalar(v) && String(v).trim()) m[g] = String(v).trim(); }
    // 학생·환자가 객체로 들어 있는 꼴({student: {id, name}}, {patient: {name}})
    for (const [g, keys] of [['student', ['student', 'user', '학생']], ['case', ['case', 'scenario', 'patient', '증례', '시나리오', '환자']]]) {
      if (m[g]) continue;
      for (const k of Object.keys(o)) if (keys.includes(norm(k)) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) {
        const x = o[k], v = x.id != null ? x.id : x.no != null ? x.no : x.name != null ? x.name : x.title;
        if (scalar(v)) m[g] = String(v).trim();
      }
    }
    return m;
  }
  // 대화 한 줄(객체) → turn 여러 개(질문·답변이 한 줄에 있는 꼴이면 둘)
  function turnsOf(o, prevWho) {
    const q = pick(o, 'q'), a = pick(o, 'a'), at = timeOf(pick(o, 'time'));
    if ((q != null || a != null) && pick(o, 'text') == null) {
      const out = [];
      if (textOf(q)) out.push({ at, who: 'doc', text: textOf(q) });
      if (textOf(a)) out.push({ at, who: 'pt', text: textOf(a) });
      return out;
    }
    const text = textOf(pick(o, 'text'));
    if (!text) return [];
    let who = roleOf(pick(o, 'role'));
    if (!who) for (const k of Object.keys(o)) if (/^is(user|student|doctor)$/i.test(k)) who = o[k] ? 'doc' : 'pt';
    return [{ at, who: who || (prevWho === 'doc' ? 'pt' : 'doc'), text, guess: !who }];
  }
  const nested = (v) => Array.isArray(v) && v.some(x => x && typeof x === 'object' && (pick(x, 'role') != null || Array.isArray(pick(x, 'text'))));   // {chat: [대화…]} 처럼 대화 배열을 품은 객체는 한 줄이 아님
  const isTurnObj = (o) => o && typeof o === 'object' && !Array.isArray(o) && !nested(pick(o, 'text')) && (textOf(pick(o, 'text')) || pick(o, 'q') != null || pick(o, 'a') != null);
  const isTurnArray = (a) => Array.isArray(a) && a.length > 0 && a.filter(isTurnObj).length >= Math.max(1, a.length * 0.6);
  let seq = 0;
  function mkLog(meta, rows, file) {
    const turns = []; let prev = null;
    for (const o of rows) for (const t of turnsOf(o, prev)) { turns.push(t); prev = t.who; }
    if (!turns.length) return null;
    // 시간이 한 줄에만 빠졌으면 앞 줄 시간으로
    let last = null; for (const t of turns) { if (t.at == null) t.at = last; else last = t.at; }
    const st = timeOf(meta.start) || turns.find(t => t.at != null)?.at || null;
    return { hid: 'h' + (++seq).toString(36) + Math.random().toString(36).slice(2, 5), file, sid: meta.sid || null, student: meta.student || null, caseRef: meta.case || null, start: st, turns };
  }
  // JSON 안을 훑어 대화 배열을 찾음(배열 하나 = 면담 하나). 위쪽 객체의 세션·학생·증례 값을 물려받음
  function walk(node, meta, out, file, depth) {
    if (depth > 6 || node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      if (isTurnArray(node)) {
        // 줄마다 세션 값이 다르면(한 파일에 여러 면담이 한 줄씩) 세션별로 나눔
        const by = new Map();
        for (const o of node) { const m = Object.assign({}, meta, metaOf(o)), key = [m.sid, m.student, m.case].join('|'); if (!by.has(key)) by.set(key, { m, rows: [] }); by.get(key).rows.push(o); }
        for (const { m, rows } of by.values()) { const L = mkLog(m, rows, file); if (L) out.push(L); }
        return;
      }
      node.forEach(x => walk(x, meta, out, file, depth + 1));
      return;
    }
    const m = Object.assign({}, meta, metaOf(node));
    for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, m, out, file, depth + 1);
  }
  function fromJson(j, file) { const out = []; walk(j, {}, out, file, 0); return out; }
  // 표(엑셀·CSV): 머리줄을 찾고, 그 위 '학생: 홍길동' 같은 줄은 정보로
  function fromRows(rows, file) {
    const hit = (c) => { const n = norm(c); return n && Object.values(KN).some(L => L.includes(n)); };
    let hi = -1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) if ((rows[i] || []).filter(hit).length >= 2) { hi = i; break; }
    if (hi < 0) return [];
    const meta = {};
    for (let i = 0; i < hi; i++) {
      const r = (rows[i] || []).filter(c => c !== '' && c != null);
      const kv = r.length >= 2 ? [r[0], r[1]] : r.length === 1 && /[:：]/.test(r[0]) ? String(r[0]).split(/[:：]/) : null;
      if (kv) { const o = { [String(kv[0]).replace(/[:：]\s*$/, '')]: String(kv[1]).trim() }; Object.assign(meta, metaOf(o)); }
    }
    const head = rows[hi].map(c => String(c == null ? '' : c));
    const objs = rows.slice(hi + 1).filter(r => r && r.some(c => c !== '' && c != null)).map(r => Object.fromEntries(head.map((h, i) => [h || 'col' + i, r[i] == null ? '' : r[i]])));
    const out = []; walk(objs, meta, out, file, 0); return out;
  }
  function parseCsv(t) {
    t = t.replace(/^﻿/, '');
    const sep = (t.split('\n')[0].match(/\t/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  // ---------------------------------------------------------------- xlsx(zip) 읽기
  async function unzip(buf) {
    const dv = new DataView(buf);
    let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip 아님');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
    const td = new TextDecoder();
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      files[td.decode(new Uint8Array(buf, p + 46, nl))] = { method, csize, lo }; p += 46 + nl + xl + cl;
    }
    return async (name) => {
      const f = files[name]; if (!f) return null;
      const off = f.lo + 30 + dv.getUint16(f.lo + 26, true) + dv.getUint16(f.lo + 28, true), data = new Uint8Array(buf, off, f.csize);
      if (f.method === 0) return td.decode(data);
      return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
  }
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const colNo = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  async function xlsxSheets(buf) {
    const get = await unzip(buf);
    const ss = await get('xl/sharedStrings.xml'), strs = ss ? [...xml(ss).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].filter(t => t.parentNode.nodeName !== 'rPh').map(t => t.textContent).join('')) : [];
    const wb = xml(await get('xl/workbook.xml')), rels = xml(await get('xl/_rels/workbook.xml.rels') || '<x/>');
    const rel = Object.fromEntries([...rels.getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const out = [];
    for (const sh of wb.getElementsByTagName('sheet')) {
      const rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let tg = rel[rid] || ''; tg = tg.startsWith('/') ? tg.slice(1) : 'xl/' + tg.replace(/^\.\//, '');
      const sx = await get(tg); if (!sx) continue;
      const rows = [];
      for (const r of xml(sx).getElementsByTagName('row')) {
        const ri = +r.getAttribute('r') - 1, row = [];
        for (const c of r.getElementsByTagName('c')) {
          const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], ci = colNo(c.getAttribute('r') || 'A');
          row[ci] = t === 's' ? strs[+v.textContent] : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v ? (t === 'str' || t === 'e' ? v.textContent : t === 'b' ? v.textContent === '1' : +v.textContent) : '';
        }
        rows[ri >= 0 ? ri : rows.length] = Array.from(row, x => x == null ? '' : x);
      }
      out.push({ name: sh.getAttribute('name'), rows: Array.from(rows, x => x || []) });
    }
    return out;
  }
  // ---------------------------------------------------------------- 파일 하나 읽기 → { logs: 면담 기록[], recs: 진찰실 기록[] }
  const isPeRec = (o) => o && typeof o === 'object' && o.rid && o.case && Array.isArray(o.ev);
  function fromAny(j, file) {
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length && arr.every(isPeRec)) return { logs: [], recs: arr };
    if (j && j.type === 'cpx-pe-record' && isPeRec(j.record)) return { logs: [], recs: [j.record] };
    return { logs: fromJson(j, file), recs: [] };
  }
  async function readFile(name, data) {
    const low = name.toLowerCase();
    if (/\.xlsx$/.test(low) || (data instanceof ArrayBuffer && new Uint8Array(data, 0, 2).join() === '80,75')) {
      const buf = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
      const logs = []; for (const s of await xlsxSheets(buf)) logs.push(...fromRows(s.rows, name + (s.name ? ' · ' + s.name : '')));
      return { logs, recs: [] };
    }
    const text = typeof data === 'string' ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data) : await data.text();
    if (/\.(csv|tsv|txt)$/.test(low)) return { logs: fromRows(parseCsv(text), name), recs: [] };
    try { return fromAny(JSON.parse(text.replace(/^﻿/, '')), name); }
    catch (e) {   // 한 줄에 JSON 하나(JSONL)
      const L = text.split(/\r?\n/).filter(x => x.trim()).map(x => { try { return JSON.parse(x); } catch (er) { return null; } }).filter(Boolean);
      if (L.length) return fromAny(L, name);
      return { logs: fromRows(parseCsv(text), name), recs: [] };
    }
  }
  // ---------------------------------------------------------------- 학생 문장 → 질문 id / 말하기(case_flow.py BOOK_Q·SAY_RE, Claude 초안)
  let RX = null;
  function classify(text, F) {
    if (!RX) RX = { q: (F.qre || []).map(([p, ids]) => [new RegExp(p), ids]), s: (F.sre || []).map(([id, p]) => [id, new RegExp(p)]), form: new RegExp(F.qform || '\\?') };
    const t = String(text).replace(/\s+/g, ' ').trim();
    const say = () => { for (const [id, re] of RX.s) if (re.test(t)) return id; return null; };
    const isQ = RX.form.test(t);
    // 요약·진찰 설명·마무리는 물음 꼴이어도 말하기('정리해 보면 …맞죠?', '궁금하신 점 있으세요?'). 진단·계획은 물음이 아닐 때만('검사 받은 적 있나요?'는 병력)
    for (const [id, re] of RX.s) if ((id === 'summary' || id === 'pe_intro' || id === 'close') && re.test(t)) return { k: 's', ids: [id] };
    if (!isQ) { const s = say(); if (s) return { k: 's', ids: [s] }; }
    const ids = [];
    for (const [re, L] of RX.q) {
      if (!re.test(t)) continue;
      if (!L.length) { const s = say(); return s ? { k: 's', ids: [s] } : /요약|정리|그러니까/.test(t) ? { k: 's', ids: ['summary'] } : { k: 'h', ids: [] }; }
      for (const i of L) if (!ids.includes(i)) ids.push(i);
    }
    if (ids.includes('cc') && /오셨|왔|불편해서/.test(t)) return { k: 'q', ids: ['cc'] };
    // 낱말이 겹치는 것 정리: '춥고 떨리지'는 오한(떨림 아님), '가족 중 앓는 병'은 가족력(본인 과거력 아님)
    const drop = (a, b) => { if (ids.includes(a) && ids.includes(b)) ids.splice(ids.indexOf(b), 1); };
    if (/춥|오한/.test(t)) drop('fever', 'neuro');
    if (/가족|부모|아버지|어머니|형제/.test(t)) drop('family', 'pmh');   // '어디가 불편해서 오셨어요?'는 주호소만(부위 질문 아님)
    if (ids.length) return { k: 'q', ids };
    const s = say(); if (s) return { k: 's', ids: [s] };
    return { k: 'h', ids: [] };
  }
  window.InterviewLink = { readFile, classify, timeOf, parseCsv, fromJson, fromRows, _xlsx: xlsxSheets };
})();
