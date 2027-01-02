/* 보행 진찰 엔진 (Canvas 2D, 외부 라이브러리 없음)
 * 환자 몸을 간단한 3D 뼈대(x 앞, y 위, z 좌우: 환자 왼쪽 +)로 계산하고, '옆에서 보기'(환자 오른쪽이 보임)와
 * '앞에서 보기'(환자가 다가옴, 환자 오른쪽 = 화면 왼쪽)로 그린다.
 * 걸음: 정상 보행의 엉덩·무릎·발목 각도 곡선(보행 주기 10% 간격)에 질환별 파라미터를 입힘. 디딘 발을 바닥에 고정해 몸을 앞으로 옮김(미끄러짐 없음)
 * 검사: walk 걸음걸이 / heel 발뒤꿈치 보행 / toe 발끝 보행 / romberg (발 모으고 눈 뜨고 → 눈 감고) / tandem 일자 보행
 *       앉아서 하는 협조운동(가까이 비스듬히 봄): fnt finger to nose / hts heel to shin / ram 빠른 교대운동 / drift pronator drift
 *       앉아서 하는 반사: dtr_arm 이두근·상완요골근 / dtr_leg 무릎·발목 반사 / clonus 발목 간대 (반사망치·검사자 손)
 *       babinski 바빈스키(족저반사): 누운 환자의 발 확대 그림 — 옆 = 발 안쪽 옆모습(엄지 위·아래), 앞 = 발바닥(긁는 길·발가락 벌어짐)
 * 파라미터는 tools/gait_presets.py 의 프리셋(g). 모든 값 0이면 정상.
 */
(function () {
  'use strict';
  const W = 1200, H = 600;
  const D2R = Math.PI / 180;
  // 보행 주기(오른발 뒤꿈치 닿음 = 0) 10% 간격 관절 각도(도). 엉덩: 앞으로 +, 무릎: 굽힘 +, 발목: 발등 굽힘 +. 입박 0~0.6, 흔듦 0.6~1
  const HIP = [20, 17, 8, -2, -10, -17, -14, 0, 15, 22, 20];      // 허벅지-수직 각도(골반 앞기울기를 뺀 값)
  const KNEE = [4, 16, 14, 8, 4, 8, 38, 62, 52, 22, 4];
  const ANK = [0, -6, 4, 8, 10, 6, -16, -8, 0, 2, 0];
  function curve(K, p) {           // 주기 곡선을 부드럽게(Catmull-Rom) 읽기
    p = ((p % 1) + 1) % 1; const f = p * 10, i = Math.floor(f), t = f - i;
    const a = K[(i + 9) % 10], b = K[i], c = K[i + 1], d = K[(i + 2) % 10 === 0 ? 10 : (i + 2) % 10];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // 3차원 벡터
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const ease = (u) => u * u * (3 - 2 * u);
  const hr = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // 정수 → 0~1 (매번 같은 값)
  // 팔: 어깨 S 에서 손끝 T 로. 위팔 a, 아래팔+손 b, 팔꿈치는 pole 쪽으로 굽힘
  function ik3(S, T, a, b, pole) {
    let d = sub(T, S), dl = Math.hypot(d[0], d[1], d[2]);
    const mx = (a + b) * 0.998, mn = Math.abs(a - b) + 1e-3;
    if (dl > mx) { T = add(S, mul(d, mx / dl)); d = sub(T, S); dl = mx; }
    if (dl < mn) { T = add(S, mul(d, mn / (dl || 1))); d = sub(T, S); dl = mn; }
    const u = mul(d, 1 / dl), v = norm(sub(pole, mul(u, dot(pole, u))));
    const ca = clamp((a * a + dl * dl - b * b) / (2 * a * dl), -1, 1), sa = Math.sqrt(1 - ca * ca);
    return { E: add(S, add(mul(u, a * ca), mul(v, a * sa))), T };
  }
  // 다리(옆면): 엉덩관절 기준 발목 목표(x 앞, y 위) → [엉덩 각도, 무릎 굽힘] 도
  function ik2(th, sh, tx, ty) {
    const d = clamp(Math.hypot(tx, ty), Math.abs(th - sh) + 1e-3, (th + sh) * 0.998);
    const phi = Math.atan2(tx, -ty), al = Math.acos(clamp((th * th + d * d - sh * sh) / (2 * th * d), -1, 1));
    const gm = Math.acos(clamp((th * th + sh * sh - d * d) / (2 * th * sh), -1, 1));
    return [(phi + al) / D2R, 180 - gm / D2R];
  }
  // 관절 각도 → 무릎·발목·뒤꿈치·발끝 (엉덩관절 기준)
  function chainOf(L, l) {
    const th = l.hip * D2R, a = (l.hip - l.knee) * D2R, b = a + l.ank * D2R;
    const knee = [L.th * Math.sin(th), -L.th * Math.cos(th)], ankle = [knee[0] + L.sh * Math.sin(a), knee[1] - L.sh * Math.cos(a)];
    const dn = [Math.sin(b) * L.ank, -Math.cos(b) * L.ank], fw = [Math.cos(b), Math.sin(b)];
    return { knee, ankle, heel: [ankle[0] + dn[0] - fw[0] * L.heel, ankle[1] + dn[1] - fw[1] * L.heel], toe: [ankle[0] + dn[0] + fw[0] * L.toe, ankle[1] + dn[1] + fw[1] * L.toe] };
  }
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // 외형(눈·피부와 같은 id): 키(m), 머리색, 피부색, 아이 비율, 노인 구부정
  const AV = {
    nb: { h: 0.5, hair: '#2a211c', skin: [241, 205, 179], child: 1 },
    c_m: { h: 1.28, hair: '#1d1714', skin: [238, 201, 173], child: 1 }, c_f: { h: 1.27, hair: '#1d1714', skin: [241, 205, 179], child: 1, long: 1 },
    t_m: { h: 1.70, hair: '#1d1714', skin: [232, 189, 159] }, t_f: { h: 1.60, hair: '#1d1714', skin: [237, 196, 168], long: 1 },
    y_m: { h: 1.74, hair: '#1d1714', skin: [226, 181, 151] }, y_f: { h: 1.61, hair: '#1d1714', skin: [234, 193, 166], long: 1 },
    m_m: { h: 1.72, hair: '#2b2622', skin: [222, 176, 146] }, m_f: { h: 1.58, hair: '#3a332e', skin: [230, 188, 160] },
    s_m: { h: 1.68, hair: '#77716b', skin: [220, 174, 144], old: 0.4 }, s_f: { h: 1.55, hair: '#8a847e', skin: [228, 184, 156], old: 0.4 },
    e_m: { h: 1.64, hair: '#d8d5d0', skin: [216, 173, 146], old: 1 }, e_f: { h: 1.50, hair: '#dedad5', skin: [222, 180, 155], old: 1 },
  };
  const GOWN = '#93b6e2', GOWN_D = '#6f93c4', SHORTS = '#7fa3d6';

  // 걸음 파라미터 기본값(정상). 프리셋 g 가 덮어씀. R/L 은 그쪽 다리만
  const DEF = {
    speed: 1, stride: 1, cadence: 1, base: 0.07, trunkFwd: 0, armSwing: 1, elbow: 12, headDown: 0,
    var: 0, sway: 0, waddle: 0, shuffle: 0, festinate: 0, stamp: 0, chorea: 0, scissor: 0, lordosis: 0, unable: null, assist: 0,
    tandem: 0, pTrem: 0,      // tandem 일자 보행 때 헛디딤(1이면 몇 걸음 못 감), pTrem 팔 뻗은 자세 떨림(본태떨림)
    lean: 0,                  // 걸을 때 몸이 한쪽으로 기울고 쏠림 (음수 = 환자 오른쪽)
    // 반사(강도로 섞지 않음): dtr 등급 0~4 {R:{bi,br,kn,an}, L:{…}, all:{…}}, clonus 발목 간대 박동 수 {R, L}(8 이상 = 지속), relax 이완 지연(갑상선기능저하)
    dtr: null, clonus: null, relax: 0, plantar: null,   // plantar 족저반사 {R, L}: -1 굽힘(정상) / 0 무반응 / +1 신전(바빈스키 양성)
    R: {}, L: {},
    rom: { open: 0.4, closed: 0.6, dir: 0, fall: 0, wide: 0 },
  };
  // 다리별: stanceShort 아픈 쪽 디딤 짧게(절뚝임), kneeStiff 흔들 때 무릎 덜 굽힘, footDrop 발처짐, steppage 발 높이 들기,
  // circum 휘돌림, hipDrop 반대쪽 골반 처짐(트렌델렌버그), noPush 발끝 밀기 없음, outToe 발끝 바깥, heelWeak/toeWeak 발뒤꿈치·발끝 보행 못 함, armHeld 팔 굽혀 붙임
  // 협조운동(그쪽 팔다리): dysm 겨냥이상(지나치거나 못 미침), inten 의도 떨림(목표에 가까울수록 커짐), legDysm 다리만 실조(heel to shin),
  // kTrem 움직일 때 규칙적 떨림(본태떨림), ddk 교대운동 불규칙(소뇌), brady 느리고 점점 작아짐(파킨슨), drift 눈 감으면 팔 처지며 엎침(상위운동신경)
  const SIDE = { stanceShort: 0, kneeStiff: 0, footDrop: 0, steppage: 0, circum: 0, hipDrop: 0, noPush: 0, outToe: 0, heelWeak: 0, toeWeak: 0, armHeld: 0, stride: 1, equinus: 0,
    dysm: 0, inten: 0, legDysm: 0, kTrem: 0, ddk: 0, brady: 0, drift: 0 };
  const CLOSE = { fnt: 1, hts: 1, ram: 1, drift: 1, dtr_arm: 1, dtr_leg: 1, clonus: 1 };   // 앉아서, 가까이 비스듬히 보는 검사
  const HANG = { dtr_leg: 1, clonus: 1 };                // 다리가 바닥에서 떠 있어야 하는 검사(진찰대를 높임)
  // 반사 반응(0~1.2): 등급 g, 친 뒤 시간 tau. 4+ 는 여러 번 튐, relax 면 천천히 돌아옴
  function reflex(g, tau, relax) {
    const lat = 0.04, rise = 0.08, fall = 0.22 * (1 + 3 * (relax || 0));
    const A = [0, 0.25, 0.6, 1.0, 1.15][clamp(Math.round(g), 0, 4)];
    const one = (u) => u < 0 ? 0 : u < rise ? Math.sin(Math.PI / 2 * u / rise) : Math.exp(-(u - rise) / fall);
    let r = A * one(tau - lat);
    if (g >= 4) r += 0.6 * A * one(tau - lat - 0.32) + 0.35 * A * one(tau - lat - 0.62);
    return r;
  }

  function GaitEngine(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.view = 'side'; this.task = 'walk'; this.av = 'm_m'; this.sev = 1;
    this.setGait({});
    this.reset();
  }
  GaitEngine.VIEWS = { side: '옆에서', front: '앞에서' };
  GaitEngine.TASKS = { walk: '걸음걸이', heel: '발뒤꿈치 보행', toe: '발끝 보행', romberg: 'Romberg', tandem: '일자 보행',
    fnt: 'Finger to nose', hts: 'Heel to shin', ram: '빠른 교대운동', drift: 'Pronator drift',
    dtr_arm: '상지 심부건반사', dtr_leg: '하지 심부건반사', clonus: 'Ankle clonus', babinski: '바빈스키' };
  GaitEngine.CLOSE = CLOSE;
  const SIT_LEGS = { hts: 1, dtr_leg: 1, clonus: 1 };   // 앉아서 하는 검사 중 다리만 쓰는 것 → 실사 다리
  const G3_CLOSE = { fnt: 1, hts: 1, ram: 1, drift: 1, dtr_arm: 1, dtr_leg: 1, clonus: 1 };   // 앉아서 하는 검사도 3D 환자로(바빈스키는 발 확대 그림이라 2D)
  const P = GaitEngine.prototype;

  P.setAvatar = function (a) { this.av = AV[a] ? a : 'm_m'; this.reset(); };
  P.setView = function (v) { this.view = v; this.reset(); };
  P.setTask = function (t) { this.task = t; this.reset(); };
  P.setSev = function (s) { this.sev = s; this.setGait(this.raw || {}); this.reset(); };
  // 프리셋 파라미터(g)에 강도(sev: 0.6 경증 / 1 / 1.3 중증)를 곱해 정상 쪽으로 섞음
  P.setGait = function (g) {
    this.raw = g || {};
    const k = this.sev, mix = (d, v) => typeof v === 'number' && typeof d === 'number' ? d + (v - d) * k : v;
    const o = {};
    for (const key of Object.keys(DEF)) {
      if (key === 'R' || key === 'L') {
        const s = Object.assign({}, SIDE, this.raw[key] || {});
        o[key] = {}; for (const kk of Object.keys(SIDE)) o[key][kk] = clamp(mix(SIDE[kk], s[kk]), kk === 'stride' ? 0.2 : 0, kk === 'stride' ? 1.5 : 1.3);
      } else if (key === 'rom') {
        const r = Object.assign({}, DEF.rom, this.raw.rom || {});
        o.rom = { open: mix(DEF.rom.open, r.open), closed: mix(DEF.rom.closed, r.closed), dir: r.dir, fall: r.fall && k >= 0.9 ? 1 : 0, wide: r.wide };
      } else o[key] = key in this.raw ? mix(DEF[key], this.raw[key]) : DEF[key];
    }
    o.unable = this.raw.unable || null; o.assist = this.raw.assist || 0;
    const rd = this.raw.dtr || {}, base = Object.assign({ bi: 2, br: 2, kn: 2, an: 2 }, rd.all || {});
    o.dtr = { R: Object.assign({}, base, rd.R || {}), L: Object.assign({}, base, rd.L || {}) };
    o.clonus = Object.assign({ R: 0, L: 0 }, this.raw.clonus || {}); o.relax = this.raw.relax || 0;
    o.plantar = Object.assign({ R: -1, L: -1 }, this.raw.plantar || {});
    this.p = o;
  };

  P.reset = function () {
    this.t = 0; this.phase = 0; this.dist = 0; this.prints = []; this.prevPh = { R: 0, L: 0.5 };
    this.anchor = null; this.rnd = rng(7 + (this.av.charCodeAt(0) || 0)); this.hsPh = {};
    this.vr = { R: { lat: 0, str: 1 }, L: { lat: 0, str: 1 } };
    this.fade = 0; this.sayQ = []; this.saidT = {}; this.hud = '';
    this.stepTimes = []; this.lastPose = null; this.chor = [0, 1, 2, 3, 4, 5].map(() => this.rnd() * 6.28);
    this.fallen = 0; this.tStep = -9;
    this.ram = {}; for (const s of ['R', 'L']) this.ram[s] = { ph: 0, k: 0, per: 0.4, amp: 1, r0: 0, r1: Math.PI, off: [0, 0] };
    this.pose = this.pose0 = this.solve(0);
  };
  P.say = function (line) { this.sayQ.push(line); };
  P.takeSay = function () { return this.sayQ.shift() || null; };

  // ------------------------------------------------------------------ 한 프레임 진행
  P.advance = function (dt) {
    this.t += dt;
    const p = this.p;
    if (this.task === 'babinski') return;                // 발 확대 그림: 시간만 흐름
    if (this.task === 'romberg' || CLOSE[this.task] || p.unable) { this.pose = this.solve(dt); return; }
    // 주기 속도: 기본 1.05초/주기. 아픈 쪽 디딤(입박)이 짧으면 그동안 빨리 지나감(절뚝임)
    let T = 1.05 / p.cadence * (AV[this.av].child ? 0.85 : 1) * (this.task === 'walk' ? 1 : this.task === 'tandem' ? 1.6 : 1.15);
    if (p.festinate) T /= 1 + p.festinate * 0.5 * clamp((this.t - 1.5) / 4, 0, 1);
    let rate = 1 / T;
    for (const s of ['R', 'L']) {
      const ph = this.legPhase(s), k = p[s].stanceShort;
      if (k > 0) rate *= ph < 0.6 ? 1 + k * 0.9 : 1 - k * 0.25;
    }
    if (p.chorea) rate *= 1 + 0.35 * p.chorea * Math.sin(this.t * 2.3 + this.chor[0]);
    if (p.festinate && this.t < 1.2) rate *= 0.45;                       // 출발 머뭇거림
    this.phase += dt * rate;
    this.pose = this.solve(dt);
    if (this.pose.pelvis.x > (this.legSet() ? 8.8 : 4.4)) { this.dist = 0; this.anchor = null; this.prints = []; this.fade = 1; }
    this.fade = Math.max(0, this.fade - dt * 2.5);
  };
  P.legPhase = function (s) { return ((this.phase + (s === 'L' ? 0.5 : 0)) % 1 + 1) % 1; };

  // ------------------------------------------------------------------ 자세 계산 (미터, 몸 기준)
  P.solve = function (dt) {
    if (this.task === 'babinski') return null;
    const p = this.p, A = AV[this.av], Hh = A.h, ch = A.child ? 1 : 0;
    const L = { th: 0.245 * Hh, sh: 0.246 * Hh, ank: 0.039 * Hh, heel: 0.045 * Hh, toe: 0.11 * Hh, hipW: 0.085 * Hh * (ch ? 0.9 : 1) };
    const out = { legs: {}, H: Hh, L };
    const task = this.task, rom = task === 'romberg';
    const t = this.t;
    // 무도병: 몸통·팔·머리에 불규칙한 움직임
    const cn = (i, f) => p.chorea ? p.chorea * (Math.sin(t * f + this.chor[i]) * 0.6 + Math.sin(t * f * 2.7 + this.chor[i + 1 > 5 ? 0 : i + 1]) * 0.4) : 0;

    if (CLOSE[task]) return this.solveSeated(dt, L);
    if (rom || p.unable) return this.solveStand(dt, L);
    const tan = task === 'tandem';

    for (const s of ['R', 'L']) {
      const q = p[s], ph = this.legPhase(s), sg = s === 'R' ? -1 : 1;
      const sw = ph > 0.6 ? Math.sin(Math.PI * (ph - 0.6) / 0.4) : 0;            // 흔듦 정도 0~1
      // 한 걸음마다 바뀌는 흔들림(실조): 발이 공중에 있을 때(흔듦 중간) 새로 뽑음 — 닿는 순간 바꾸면 발이 튐
      if (this.prevPh[s] < 0.72 && ph >= 0.72) {
        this.vr[s] = { lat: (this.rnd() * 2 - 1) * p.var, str: 1 + (this.rnd() * 2 - 1) * p.var * 0.45, out: 0 };
        // 일자 보행: 좁은 발 간격에서 흔들림이 드러남. tandem 이 크면 가끔 옆으로 발을 내디뎌 버팀
        if (tan && p.tandem && this.rnd() < p.tandem * 0.55) {
          const dir = p.rom.dir || (this.rnd() < 0.5 ? -1 : 1);
          this.vr[s].out = dir * (0.1 + 0.08 * p.tandem); this.tStep = this.t;
          if (!this.saidT.tan || this.t - this.saidT.tan > 6) { this.saidT.tan = this.t; this.say('어어… 선 위로 걷기가 힘들어요.'); }
        }
      }
      this.prevPh[s] = ph;
      const strideK = p.stride * q.stride * this.vr[s].str * (1 - p.shuffle * 0.6) * (task === 'walk' ? 1 : tan ? 0.42 : 0.75);
      let hip = curve(HIP, ph) * strideK + 3 * p.trunkFwd;
      let knee = curve(KNEE, ph);
      knee = ph > 0.55 ? knee * (1 - q.kneeStiff * 0.75) * (1 - p.shuffle * 0.45) : knee * (1 - p.shuffle * 0.2);
      knee += p.trunkFwd * 12 + (A.old || 0) * 5;                            // 구부정하면 무릎도 굽힘
      let ank = curve(ANK, ph) * (1 - p.shuffle * 0.5);
      // 발 높이 들기(발처짐 보상·감각 실조 쿵쿵 걸음)
      const lift = Math.max(q.steppage, p.stamp * 0.8);
      hip += lift * sw * 26; knee += lift * sw * 42;
      // 발처짐: 흔드는 동안 발끝이 처지고 발끝부터 닿음
      ank = lerp(ank, -28, q.footDrop * (ph > 0.55 ? 1 : ph < 0.08 ? 1 - ph / 0.08 : 0));
      if (q.noPush && ph > 0.4 && ph < 0.65) ank = Math.max(ank, 4);           // 발끝으로 밀지 못함(아킬레스건)
      if (q.equinus) ank = Math.min(ank, -14 * q.equinus);                    // 까치발(구축)
      // 검사: 발뒤꿈치 보행(발등 굽혀 발끝 듦) / 발끝 보행(뒤꿈치 듦). 약한 쪽은 못 함
      if (task === 'heel') ank = lerp(24, -4, q.heelWeak) + (ph > 0.6 ? 4 : 0);
      if (task === 'toe') { ank = lerp(-30, -2, q.toeWeak); knee += q.toeWeak * 10; }
      // 좌우: 발 간격 + 휘돌림 + 실조 흔들림 + 가위 걸음(다리가 안으로 모임)
      let lat = sg * (p.base / 2 + 0.02) + sg * q.circum * sw * 0.16 * Hh / 1.7 + sg * this.vr[s].lat * 0.11 - sg * p.scissor * 0.07;
      if (tan) lat = this.vr[s].lat * 0.07 + (this.vr[s].out || 0);          // 일자 보행: 발을 가운데 선 위에
      const hipZ = sg * L.hipW;
      out.legs[s] = { hip, knee, ank, lat, hipZ, ph, sw, outToe: q.outToe };
    }
    // 앞뒤(시상면) 다리 사슬
    const chains = {};
    let minY = Infinity, stanceLeg = null;
    for (const s of ['R', 'L']) {
      const l = out.legs[s], th = l.hip * D2R, a = (l.hip - l.knee) * D2R, b = a + l.ank * D2R;
      const knee = [L.th * Math.sin(th), -L.th * Math.cos(th)];
      const ankle = [knee[0] + L.sh * Math.sin(a), knee[1] - L.sh * Math.cos(a)];
      const dn = [Math.sin(b) * L.ank, -Math.cos(b) * L.ank], fw = [Math.cos(b), Math.sin(b)];
      const heel = [ankle[0] + dn[0] - fw[0] * L.heel, ankle[1] + dn[1] - fw[1] * L.heel];
      const toe = [ankle[0] + dn[0] + fw[0] * L.toe, ankle[1] + dn[1] + fw[1] * L.toe];
      chains[s] = { knee, ankle, heel, toe };
      chains[s].low = Math.min(heel[1], toe[1]);
    }
    // 디딘 다리: 보행 주기상 디딤 구간(뒤꿈치 닿기 직전~발끝 떼기)인 다리 중 더 낮은 쪽. 흔드는 발이 잠깐 스쳐도 디딘 발로 보지 않음
    const inStance = (s) => { const ph = out.legs[s].ph; return ph < 0.62 || ph > 0.95; };
    for (const s of ['R', 'L']) if (inStance(s) && chains[s].low < minY) { minY = chains[s].low; stanceLeg = s; }
    if (!stanceLeg) for (const s of ['R', 'L']) if (chains[s].low < minY) { minY = chains[s].low; stanceLeg = s; }
    // 골반 높이: 가장 낮은 발이 바닥(y=0)에 닿게
    const pelY = -Math.min(minY, chains.R.low, chains.L.low);      // 어느 발도 바닥 아래로 내려가지 않게
    // 디딘 발 고정: 디딘 다리·닿은 점(뒤꿈치/발끝)이 바뀔 때만 기준점을 새로 잡음 → 미끄러지지 않음
    const st = chains[stanceLeg], cpt = st.heel[1] <= st.toe[1] ? 'heel' : 'toe', relX = st[cpt][0];
    if (!this.anchor || this.anchor.leg !== stanceLeg || this.anchor.pt !== cpt) this.anchor = { leg: stanceLeg, pt: cpt, x: this.dist + relX };
    const newDist = Math.max(this.dist, this.anchor.x - relX);              // 뒤로 가지 않음
    this.dist = newDist;
    // 발자국: 보행 주기상 그 다리의 뒤꿈치 닿기(주기가 0을 지날 때)에 기록 → 한 주기에 정확히 두 걸음
    for (const s of ['R', 'L']) {
      const l = out.legs[s], c = chains[s], prev = this.hsPh[s];
      if (prev !== undefined && prev > 0.8 && l.ph < 0.2 && this.t > 0.05) {
        this.prints.push({ x: this.dist + (c.heel[0] + c.toe[0]) / 2, z: l.lat, s, len: L.heel + L.toe, out: l.outToe, t: this.t });
        if (this.prints.length > 16) this.prints.shift();
        this.stepTimes.push(this.t); if (this.stepTimes.length > 8) this.stepTimes.shift();
        if (p.stamp > 0.3) this.lastStamp = { s, t: this.t };
      }
      this.hsPh[s] = l.ph;
    }
    // 골반·몸통: 디딘 쪽으로 무게 이동, 뒤뚱(양쪽 골반 처짐), 트렌델렌버그(한쪽), 실조 흔들림
    const wR = out.legs.R.ph < 0.6 ? 1 : 0, wL = out.legs.L.ph < 0.6 ? 1 : 0, side = (wL - wR);      // +면 왼다리로 섬
    const swayZ = side * (tan ? 0.008 : 0.018 + p.waddle * 0.05 + p.sway * 0.03) * Hh / 1.7 + (p.var ? Math.sin(t * 1.7) * p.var * (tan ? 0.08 : 0.05) : 0) + cn(0, 1.9) * 0.05;
    let drop = side * p.waddle * 7 + cn(1, 2.2) * 6;                     // 골반 기울기(도): 흔드는 쪽이 처짐
    if (wR && !wL) drop += -p.R.hipDrop * 9; if (wL && !wR) drop += p.L.hipDrop * 9;
    const hike = -(out.legs.R.sw * p.R.circum - out.legs.L.sw * p.L.circum) * 5;     // 휘돌리는 쪽 골반을 들어 올림
    const trunkLat = side * (p.waddle * 10 + (p.R.hipDrop + p.L.hipDrop) * 7) + cn(2, 1.6) * 9 + (p.var ? Math.sin(t * 1.3 + 1) * p.var * (tan ? 10 : 6) : 0)
      + (tan ? Math.sin(t * 2.6) * p.tandem * 4 * clamp(1 - (this.t - this.tStep) / 1.5, 0.3, 1) : 0);
    const trunkFwd = p.trunkFwd * 32 + (A.old || 0) * 6 - p.lordosis * 9 + cn(3, 1.4) * 6 + (p.var ? Math.sin(t * 2.1) * p.var * 4 : 0);
    out.pelvis = { x: this.dist, y: pelY, z: swayZ + p.lean * 0.04 * Hh / 1.7, tilt: drop + hike };
    out.trunk = { fwd: trunkFwd, lat: trunkLat + p.lean * 8, head: p.headDown * 25 + (A.old || 0) * 6 + cn(4, 2.5) * 10, headLat: cn(5, 1.8) * 12 };
    out.chains = chains;
    // 팔: 반대쪽 다리와 함께 흔듦
    for (const s of ['R', 'L']) {
      const o = s === 'R' ? 'L' : 'R', q = p[s];
      const swing = (out.legs[o].hip + 2) * 0.75 * p.armSwing * (1 - q.armHeld);      // 반대쪽 다리와 같은 방향
      out.legs[s].arm = { sh: swing * (tan ? 0.4 : 1) + cn(s === 'R' ? 1 : 3, 2) * 25, el: p.elbow + q.armHeld * 80 + (p.armSwing < 0.5 ? 15 : 0), abd: q.armHeld * 10 + p.var * 14 + p.stamp * 8 + Math.abs(cn(s === 'R' ? 2 : 4, 2.4)) * 25 + (tan ? 14 + p.tandem * 16 : 0) };
    }
    out.eyes = 1;
    return out;
  };

  // 서 있기: Romberg(발 모으고 눈 뜨고 → 감고) / 걸을 수 없음(한 다리로 버팀)
  P.solveStand = function (dt, L) {
    const p = this.p, A = AV[this.av], Hh = A.h, t = this.t, r = p.rom, out = { legs: {}, H: Hh, L };
    let eyes = 1, feet = 0.04 + (r.wide ? 0.12 : 0), sw = 0, dir = 0;
    if (p.unable) {
      this.hud = '';
      if (!this.saidT.unable && t > 0.6) { this.saidT.unable = 1; this.say(p.unable.line || '아파서 다리를 디딜 수가 없어요.'); }
    } else {
      // 0~2초: 발 모으기, 2~7초 눈 뜸, 7~17초 눈 감음 → 다시 처음
      const tt = t % 18;
      if (tt < 2) { this.hud = '발을 모으고 서세요'; feet = lerp(0.18, feet, tt / 2); }
      else if (tt < 7) this.hud = '눈 뜨고 ' + Math.floor(tt - 2) + '초';
      else { eyes = 0; this.hud = '눈 감고 ' + Math.floor(tt - 7) + '초'; }
      if (tt >= 7 && !this.saidT['c' + Math.floor(t / 18)]) { this.saidT['c' + Math.floor(t / 18)] = 1; }
      const amp = (eyes ? r.open : r.closed + (r.fall ? clamp((tt - 8) / 4, 0, 1) * 3 : 0)) * (A.old ? 1.2 : 1);
      sw = amp; dir = r.dir;
      if (r.fall && !eyes && tt > 11 && !this.saidT['f' + Math.floor(t / 18)]) { this.saidT['f' + Math.floor(t / 18)] = 1; this.say('어어… 넘어질 것 같아요!'); }
    }
    // 몸 전체 흔들림(발목 기준 거꾸로 선 진자). 도 단위
    const n1 = Math.sin(t * 2.2 + 0.3) * 0.6 + Math.sin(t * 5.1 + 1.1) * 0.4, n2 = Math.sin(t * 1.7 + 2) * 0.6 + Math.sin(t * 4.3) * 0.4;
    let latA = sw * n1 + dir * sw * 0.55, apA = sw * 0.7 * n2;
    const catching = r.fall && !eyes && Math.abs(latA) > 3.2;
    if (catching) latA = Math.sign(latA) * 3.2;
    for (const s of ['R', 'L']) {
      const sg = s === 'R' ? -1 : 1, hurt = p.unable && p.unable.side === s;
      const stepOut = catching && Math.sign(latA) === sg ? 0.12 : 0;
      out.legs[s] = { hip: hurt ? 22 : 2, knee: hurt ? 40 : 3, ank: hurt ? -10 : 0, lat: sg * (feet / 2 + stepOut), hipZ: sg * L.hipW, ph: 0, sw: 0, outToe: hurt ? 1 : 0 };
    }
    const chains = {};
    let minY = Infinity;
    for (const s of ['R', 'L']) {
      const l = out.legs[s], th = l.hip * D2R, a = (l.hip - l.knee) * D2R, b = a + l.ank * D2R;
      const knee = [L.th * Math.sin(th), -L.th * Math.cos(th)], ankle = [knee[0] + L.sh * Math.sin(a), knee[1] - L.sh * Math.cos(a)];
      const dn = [Math.sin(b) * L.ank, -Math.cos(b) * L.ank], fw = [Math.cos(b), Math.sin(b)];
      chains[s] = { knee, ankle, heel: [ankle[0] + dn[0] - fw[0] * L.heel, ankle[1] + dn[1] - fw[1] * L.heel], toe: [ankle[0] + dn[0] + fw[0] * L.toe, ankle[1] + dn[1] + fw[1] * L.toe] };
      minY = Math.min(minY, chains[s].heel[1], chains[s].toe[1]);
    }
    const pelY = -minY, hgt = pelY;
    // 서 있는 자리
    this.dist = this.view === 'side' ? 1.9 * Hh / 1.7 : 3.7;
    const tiltZ = Math.sin(latA * D2R) * hgt, tiltX = Math.sin(apA * D2R) * hgt;
    out.pelvis = { x: this.dist + tiltX, y: pelY, z: tiltZ + (p.unable ? (p.unable.side === 'R' ? 0.05 : -0.05) : 0), tilt: p.unable ? (p.unable.side === 'R' ? 6 : -6) : 0 };
    out.trunk = { fwd: apA * 1.3 + (A.old || 0) * 6 + (p.trunkFwd || 0) * 30, lat: latA * 1.6 + (p.unable ? (p.unable.side === 'R' ? 8 : -8) : 0), head: (A.old || 0) * 6, headLat: 0 };
    out.chains = chains; out.footShift = { R: -tiltX, L: -tiltX };
    for (const s of ['R', 'L']) {
      const hold = p.unable && p.unable.side === s;
      out.legs[s].arm = { sh: hold ? -10 : 2, el: hold ? 70 : 10, abd: catching ? 45 : hold ? 25 : 6 + Math.abs(latA) * 3 };
    }
    out.eyes = eyes; out.standing = true;
    return out;
  };

  // 앉아서 하는 협조운동: 진찰대 끝에 앉음(골반 x = 0). 팔은 손끝 목표(tgt)로 IK, 다리는 발목 목표로 IK
  P.solveSeated = function (dt, L) {
    const p = this.p, A = AV[this.av], Hh = A.h, t = this.t, task = this.task, U = Hh / 1.7;
    const out = { legs: {}, H: Hh, L, standing: true, eyes: 1 };
    const seat = this.seatH(), sgOf = (s) => s === 'R' ? -1 : 1, nm = (s) => s === 'R' ? '오른' : '왼';
    const oth = (s) => s === 'R' ? 'L' : 'R';
    for (const s of ['R', 'L']) out.legs[s] = { hip: 90, knee: 90, ank: 0, lat: sgOf(s) * (L.hipW + 0.01 * U), hipZ: sgOf(s) * L.hipW, ph: 0, sw: 0, outToe: 0 };
    const pole = (s) => [-0.6, -1, sgOf(s) * 0.7];                                   // 팔꿈치: 뒤·아래·바깥
    const onThigh = (s) => [L.th * 0.6, seat + 0.06 * Hh, sgOf(s) * (L.hipW + 0.005)];
    const onBed = (s) => [0.01 * Hh, seat - 0.03 * Hh, sgOf(s) * 0.19 * Hh];
    // 본태떨림: 6~7 Hz 규칙적 떨림
    const trem = (q, ph) => q.kTrem ? mul([0, Math.sin(t * 41 + ph), Math.cos(t * 43 + ph * 1.7) * 0.7], q.kTrem * 0.011 * U) : [0, 0, 0];
    this.hud = '';
    let head = (A.old || 0) * 4, fwd = (A.old || 0) * 5;

    if (task === 'fnt') {
      // 검사자 손가락 ↔ 자기 코. 한쪽 손으로 3번 → 반대 손
      const brady = Math.max(p.R.brady, p.L.brady), per = 1.8 * (1 + 0.7 * brady);
      const s = Math.floor(t / (per * 3)) % 2 ? 'L' : 'R', q = p[s], k = Math.floor(t / per), u = (t % per) / per;
      this.hud = nm(s) + '손 검지로 제 손가락 → 코';
      const fp = [0.32 * Hh, seat + 0.31 * Hh + (hr(k) - 0.5) * 0.08 * Hh, sgOf(s) * 0.03 * Hh + (hr(k + 7) - 0.5) * 0.12 * Hh];
      let w, appr, atF = 0, atN = 0;           // w: 코 쪽 비중(1 = 코), appr: 목표에 가까운 정도
      if (u < 0.4) { const e = ease(u / 0.4); w = 1 - e; appr = e * e; atF = clamp((u - 0.28) / 0.12, 0, 1); }
      else if (u < 0.55) { w = 0; appr = 1; atF = 1 - (u - 0.4) / 0.15; }
      else if (u < 0.92) { const e = ease((u - 0.55) / 0.37); w = e; appr = e * e; atN = clamp((u - 0.8) / 0.12, 0, 1); }
      else { w = 1; appr = 1; atN = 1 - (u - 0.92) / 0.08; }
      // 의도 떨림(3~4 Hz, 목표에 가까울수록) + 겨냥이상(목표를 지나치거나 빗나갔다 고침) + 본태떨림
      const iA = q.inten * 0.032 * U * appr, sgn = hr(k + 3) < 0.5 ? -1 : 1, sgn2 = hr(k + 5) < 0.5 ? -1 : 1;
      let err = [0, Math.sin(t * 22) * iA, Math.cos(t * 22 + 0.6) * iA];
      const dF = q.dysm * 0.07 * U * Math.sin(Math.PI * atF * 0.999), dN = q.dysm * 0.035 * U * Math.sin(Math.PI * atN * 0.999);
      err = add(err, [dF * 0.4, dF * 0.5 * sgn2, dF * 0.8 * sgn]);
      err = add(err, [dN * 0.3, dN * 0.6 * sgn2, dN * 0.9 * sgn]);
      err = add(err, trem(q, 0));
      out.legs[s].arm = { tgt: fp, nose: w, err, pole: pole(s) };
      out.legs[oth(s)].arm = { tgt: onThigh(oth(s)), pole: pole(oth(s)), rot: 0 };
      out.exam = { fp };
      out.armPh = { s, nose: w, err };                                  // 팔 실사(drawArmPhoto): 코 쪽 비중·빗나감
    } else if (task === 'hts') {
      // 한쪽 발뒤꿈치를 반대쪽 무릎에 올리고 정강이를 따라 내림. 2번씩 번갈아
      const q0 = Math.max(p.R.brady, p.L.brady), per = 3.4 * (1 + 0.5 * q0);
      const s = Math.floor(t / (per * 2)) % 2 ? 'L' : 'R', o = oth(s), q = p[s], k = Math.floor(t / per), u = (t % per) / per;
      this.hud = `${nm(s)}쪽 발뒤꿈치 → ${nm(o)}쪽 무릎·정강이`;
      const atx = Math.max(q.dysm, q.legDysm), zo = out.legs[o].lat, z0 = out.legs[s].lat;
      const rest = [L.th, -L.sh - L.ank], knee = [L.th + 0.035 * Hh, 0.035 * Hh], low = [L.th + 0.035 * Hh, -L.sh + 0.07 * Hh];
      let hp, z, on = 0;                         // hp: 발뒤꿈치 목표(엉덩관절 기준)
      const sgn = hr(k + 1) < 0.5 ? -1 : 1;
      if (u < 0.25) { const e = ease(u / 0.25); hp = [lerp(rest[0], knee[0], e) + Math.sin(Math.PI * e) * 0.04 * Hh, lerp(rest[1], knee[1], e) + Math.sin(Math.PI * e) * 0.1 * Hh]; z = lerp(z0, zo, e); }
      else if (u < 0.78) {
        const e = (u - 0.25) / 0.53; on = 1;
        hp = [knee[0], lerp(knee[1], low[1], ease(e))];
        // 실조: 놓을 때 빗나갔다 고침 + 내려가는 동안 좌우로 흔들림, 심하면 정강이에서 미끄러짐
        const miss = atx * 0.07 * U * Math.max(0, 1 - e * 4) * sgn;
        const wob = (atx * 0.6 + q.inten) * 0.03 * U * (Math.sin(t * 15) * 0.7 + Math.sin(t * 6.3 + k) * 0.5);
        const slip = atx > 0.55 && hr(k + 9) < atx * 0.8 ? atx * 0.08 * U * clamp((e - 0.45) * 4, 0, 1) * sgn : 0;
        z = zo + miss + wob + slip; hp[0] += Math.abs(miss) * 0.5 + Math.abs(slip) * 0.3;
      } else { const e = ease((u - 0.78) / 0.22); hp = [lerp(low[0], rest[0], e) + Math.sin(Math.PI * e) * 0.05 * Hh, lerp(low[1], rest[1], e) + Math.sin(Math.PI * e) * 0.06 * Hh]; z = lerp(zo, z0, e); }
      const tr = trem(q, 1); z += tr[2]; hp[1] += tr[1];
      // 실사(drawHtsPhoto, 01-02): 단계(up 올리기 / slide 정강이 따라 / down 내리기)·진행·옆으로 벗어난 거리(m)
      out.htsPh = { s, st: u < 0.25 ? 'up' : u < 0.78 ? 'slide' : 'down', e: u < 0.25 ? u / 0.25 : u < 0.78 ? (u - 0.25) / 0.53 : (u - 0.78) / 0.22, dz: z - (u < 0.25 || u >= 0.78 ? z : zo) + tr[2], dy: tr[1] };
      if (u >= 0.25 && u < 0.78) out.htsPh.dz = z - zo;
      // 발뒤꿈치 → 발목 목표, 발은 발등을 약간 굽힌 채
      const [hip, kn] = ik2(L.th, L.sh, hp[0] - 0.012 * Hh, hp[1] + L.ank + 0.01 * Hh);
      const lift = u < 0.25 ? ease(u / 0.25) : u < 0.78 ? 1 : 1 - ease((u - 0.78) / 0.22);     // 다리를 든 정도 → 바깥돌림(무릎이 바깥·아래로)
      out.legs[s] = Object.assign(out.legs[s], { hip, knee: kn, ank: clamp(-(hip - kn) + (on ? 12 : 4), -30, 30), lat: z, roll: 0.7 * lift });
      for (const a of ['R', 'L']) out.legs[a].arm = { tgt: onBed(a), pole: [-0.3, -0.4, sgOf(a)] };
      head = 18; fwd = 4;
    } else if (task === 'ram') {
      // 양손으로 허벅지를 손바닥 → 손등 → 손바닥… 번갈아 치기
      this.hud = '손바닥·손등으로 허벅지를 번갈아 빠르게';
      for (const s of ['R', 'L']) {
        const q = p[s], st = this.ram[s];
        st.ph += dt / st.per;
        while (st.ph >= 1) {
          st.ph -= 1; st.k++;
          const r = () => this.rnd() - 0.5;
          st.per = 0.4 * (1 + q.brady * 0.8 + q.ddk * r() * 1.1) * (1 + q.brady * Math.min(st.k, 20) / 40);
          st.amp = Math.max(0.15, (1 + q.ddk * r() * 1.2) * (1 - q.brady * Math.min(st.k, 24) / 32));    // 파킨슨: 점점 작아짐
          st.r0 = st.r1; st.r1 = (st.k % 2 ? 0 : Math.PI) + q.ddk * r() * 1.4;                            // 소뇌: 덜·더 뒤집힘
          st.off = [q.ddk * r() * 0.06 * U, q.ddk * r() * 0.05 * U];
        }
        const u = st.ph, e = ease(u);
        const tg = add(onThigh(s), [st.off[0], Math.sin(Math.PI * u) * 0.055 * Hh * st.amp, st.off[1]]);
        const rot = lerp(st.r0, st.r1, e);
        out.legs[s].arm = { tgt: add(tg, trem(q, s === 'R' ? 0 : 2)), pole: pole(s), rot };
        (out.armPh = out.armPh || {})[s] = { flip: (1 - Math.cos(rot)) / 2, lift: Math.sin(Math.PI * u) * st.amp, off: st.off, tr: trem(q, s === 'R' ? 0 : 2) };   // 팔 실사: 손바닥 → 손등 비중·튀어 오름
      }
    } else if (task === 'dtr_leg' || task === 'dtr_arm') {
      // 반사망치로 힘줄을 침: 다리 = 오른 무릎 → 왼 무릎 → 오른 발목 → 왼 발목 / 팔 = 이두근 R·L → 상완요골근 R·L
      const per = 1.9, k = Math.floor(t / per) % 4, s = k % 2 ? 'L' : 'R', u = t % per, at = task === 'dtr_leg' ? (k < 2 ? 'kn' : 'an') : (k < 2 ? 'bi' : 'br');
      const NM = { kn: '무릎반사', an: '발목반사', bi: '이두근반사', br: '상완요골근반사' };
      this.hud = `${nm(s)}쪽 ${NM[at]}`;
      const sw = u < 0.15 ? 0.2 : u < 0.45 ? lerp(0.2, 0, ease((u - 0.15) / 0.3)) : u < 0.55 ? ease((u - 0.45) / 0.1) : u < 0.7 ? lerp(1, 0.85, (u - 0.55) / 0.15) : lerp(0.85, 0.45, (u - 0.7) / (per - 0.7));
      const r = reflex(p.dtr[s][at], u - 0.55, p.relax);
      for (const a of ['R', 'L']) {
        if (task === 'dtr_leg') { out.legs[a].arm = { tgt: onBed(a), pole: [-0.3, -0.4, sgOf(a)] }; continue; }
        // 팔: 아래팔을 무릎 위에 반쯤 굽혀 올림(엄지가 위). 반사 = 팔꿈치 굽힘(+상완요골근은 약간 뒤침)
        const me = a === s ? r : 0;
        out.legs[a].arm = { sh: 12, el: 70 + 26 * me, abd: 8, rot: Math.PI / 2 + (at === 'br' ? 0.35 * me : 0) };
      }
      if (task === 'dtr_leg') {
        if (at === 'kn') out.legs[s].knee = 90 - 30 * r;                         // 무릎이 펴짐
        else { out.legs[s].ank = 8 - 24 * r; out.exam = { foot: s }; }           // 검사자가 발을 살짝 발등 쪽으로, 반사 = 발바닥 굽힘
      }
      out.hammer = { at, side: s, s: sw };
      if (task === 'dtr_arm') out.armPh = { s, at, sw, r };                // 팔 실사: 망치 위치·반사 크기
      head = 10;
    } else if (task === 'clonus') {
      // 무릎을 살짝 굽힌 채 발을 빠르게 발등 쪽으로 굽혀 누르고 있음 → 박동(5~7 Hz) 수를 봄. 오른쪽 → 왼쪽
      const per = 4.2, s = Math.floor(t / per) % 2 ? 'L' : 'R', u = t % per, n = p.clonus[s];
      this.hud = `${nm(s)}쪽 발목을 빠르게 발등 쪽으로 굽혀 누르기`;
      let ank = 0;
      if (u > 0.6 && u < 3.4) {
        const v = u - 0.6; ank = 20 * ease(clamp(v / 0.15, 0, 1));
        const beats = n >= 8 ? 99 : n, f = 6, b = v - 0.15;
        if (b > 0 && b * f < beats) ank -= 7 * Math.max(0, Math.sin(Math.PI * 2 * f * b)) * (n >= 8 ? 1 : 1 - b * f / (beats + 1));
      } else if (u >= 3.4) ank = 20 * (1 - ease(clamp((u - 3.4) / 0.3, 0, 1)));
      out.legs[s].ank = ank; out.legs[s].knee = 82;
      out.exam = { foot: s, push: 1 };
      for (const a of ['R', 'L']) out.legs[a].arm = { tgt: onBed(a), pole: [-0.3, -0.4, sgOf(a)] };
      head = 12;
    } else {
      // pronator drift: 양팔을 앞으로 뻗고 손바닥 위로 → 눈 감고 10초
      const tt = t % 15;
      out.eyes = tt < 2.5 ? 1 : 0;
      this.hud = tt < 2.5 ? '양팔을 앞으로 뻗고 손바닥을 위로' : '눈 감고 ' + Math.floor(tt - 2.5) + '초';
      for (const s of ['R', 'L']) {
        const q = p[s], d = q.drift * ease(clamp((tt - 3) / 6, 0, 1)), ph = s === 'R' ? 0 : 1.3;
        const tw = p.pTrem * Math.sin(t * 40 + ph) + 0.25 * Math.sin(t * 1.3 + ph * 3);     // 자세 떨림 + 미세한 흔들림
        out.legs[s].arm = { sh: 88 - 30 * d + tw * 2.2, el: 3 + 22 * d, abd: 6 - 5 * d, rot: Math.PI - 1.3 * d + tw * 0.12 };
        (out.armPh = out.armPh || { tt })[s] = { d, tw };   // 팔 실사: 처짐 정도·떨림
      }
    }
    const chains = {};
    for (const s of ['R', 'L']) chains[s] = chainOf(L, out.legs[s]);
    out.chains = chains;
    out.pelvis = { x: 0, y: seat, z: 0, tilt: 0 };
    out.trunk = { fwd, lat: 0, head, headLat: 0 };
    this.dist = 0;
    return out;
  };

  // ------------------------------------------------------------------ 그리기
  // ------------------------------------------------------------------ 바빈스키(족저반사): 누운 환자의 발 확대
  // 오른발 → 왼발 4.5초씩. 0.6~2.2초 긁기(뒤꿈치 → 발바닥 바깥쪽 → 앞꿈치를 가로질러 엄지 쪽), 1.3초부터 반응
  // 반응 plantar: -1 발가락이 아래로 굽음 / 0 무반응 / +1 엄지가 위로 젖혀지고(신전) 나머지 발가락이 부채꼴로 벌어짐
  P.drawFoot = function (g) {
    const t = this.t, per = 4.5, s = Math.floor(t / per) % 2 ? 'L' : 'R', u = t % per, pv = this.p.plantar[s];
    const A = AV[this.av], sk = (k) => `rgb(${A.skin[0] * k | 0},${A.skin[1] * k | 0},${A.skin[2] * k | 0})`, sole = (k) => `rgb(${Math.min(255, A.skin[0] * k * 1.04) | 0},${A.skin[1] * k * 0.97 | 0},${A.skin[2] * k * 0.9 | 0})`;
    const sv = clamp((u - 0.6) / 1.6, 0, 1), resp = ease(clamp((u - 1.3) / 0.6, 0, 1)) * (1 - ease(clamp((u - 2.9) / 0.7, 0, 1)));
    const big = resp * (pv > 0 ? 38 * pv : 20 * pv), small = resp * (pv > 0 ? 6 : 16 * pv), fan = resp * Math.max(0, pv) * 9;   // 도
    this.hud = `${s === 'R' ? '오른' : '왼'}발 바닥 바깥쪽을 뒤꿈치 → 새끼발가락 쪽 → 엄지 쪽으로 긁기`;
    // 침대 시트
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#e9eef0'); bg.addColorStop(1, '#d4dde0'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const cap = (x1, y1, x2, y2, w, col) => { g.lineCap = 'round'; g.strokeStyle = 'rgba(40,28,22,0.35)'; g.lineWidth = w + 2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    const toe = (bx, by, ang, len, w, col) => { const a = ang * D2R, ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len; cap(bx, by, ex, ey, w, col); return [ex, ey]; };
    let tip;
    if (this.drawFootPhoto(g, s, u, sv, resp, big)) { /* 실사 사진(tools/genai_babinski.py) */ }
    else if (this.view === 'side') {
      // 옆모습(발 안쪽): 다리는 왼쪽(머리 쪽)으로 누워 있고 발은 세워져 발바닥이 오른쪽(검사자 쪽). 엄지가 위
      g.fillStyle = 'rgba(60,50,40,0.12)'; g.beginPath(); g.ellipse(560, 500, 380, 26, 0, 0, 7); g.fill();
      g.fillStyle = sk(0.98); g.strokeStyle = 'rgba(40,28,22,0.4)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, 318); g.bezierCurveTo(300, 322, 560, 318, 655, 300);            // 정강이 위
      g.bezierCurveTo(700, 285, 735, 252, 772, 228);                                                  // 발등
      g.lineTo(800, 246); g.bezierCurveTo(806, 300, 796, 380, 784, 430);                               // 앞꿈치·발바닥
      g.bezierCurveTo(776, 470, 748, 486, 712, 480); g.bezierCurveTo(690, 476, 660, 452, 600, 440);    // 뒤꿈치
      g.bezierCurveTo(420, 430, 200, 420, 0, 418); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(150,110,90,0.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(790, 262); g.bezierCurveTo(797, 320, 790, 390, 778, 440); g.stroke();   // 발바닥 쪽 그늘
      // 나머지 발가락(뒤쪽, 흐리게) → 엄지(앞)
      // 화면 각도: -90 = 위. 신전(+) = 발등(왼쪽·정강이) 쪽으로 젖혀짐 → 각도를 빼고, 굽힘(-) = 발바닥(오른쪽) 쪽
      for (let i = 0; i < 3; i++) toe(770 - i * 10, 238 + i * 7, -80 - small - fan * (i + 1) * 0.3, 32 - i * 4, 16 - i * 2, sk(0.84));
      tip = toe(786, 238, -84 - big, 62, 32, sk(1));
      g.fillStyle = 'rgba(255,240,235,0.85)'; g.beginPath(); const na = (-84 - big) * D2R;          // 발톱(엄지 등쪽 = 왼쪽)
      g.ellipse(tip[0] - Math.cos(na) * 14 + Math.sin(na) * 7, tip[1] - Math.sin(na) * 14 - Math.cos(na) * 7, 9, 5, na, 0, 7); g.fill();
      // 긁는 도구(반사망치 손잡이 끝): 뒤꿈치 → 발바닥 바깥쪽 → 앞꿈치
      const P3 = [[776, 462], [793, 380], [800, 300], [797, 256]], q = sv * 3, i0 = Math.min(2, Math.floor(q)), f = q - i0;
      const hx = lerp(P3[i0][0], P3[i0 + 1][0], f) + 6, hy = lerp(P3[i0][1], P3[i0 + 1][1], f);
      if (u > 0.4 && u < 2.6) { cap(hx + 150, hy + 70, hx + 4, hy, 7, '#9aa3a8'); cap(hx + 150, hy + 70, hx + 210, hy + 98, 26, '#e2b996'); }
      if (sv > 0) { g.strokeStyle = 'rgba(200,60,60,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(P3[0][0] + 3, P3[0][1]); for (let k = 1; k <= i0; k++) g.lineTo(P3[k][0] + 3, P3[k][1]); g.lineTo(hx - 3, hy); g.stroke(); }
    } else {
      // 발바닥(검사자 쪽에서): 발가락이 위. 오른발은 엄지가 화면 오른쪽(몸 가운데 쪽)
      const m = s === 'R' ? 1 : -1, cx = 600, X = (x) => cx + m * x;
      g.fillStyle = sole(1); g.strokeStyle = 'rgba(40,28,22,0.4)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(X(-10), 545);
      g.bezierCurveTo(X(-95), 545, X(-105), 420, X(-90), 330); g.bezierCurveTo(X(-80), 260, X(-110), 200, X(-95), 160);   // 바깥쪽 가장자리
      g.bezierCurveTo(X(-60), 120, X(80), 100, X(105), 150); g.bezierCurveTo(X(120), 220, X(60), 290, X(55), 360);        // 앞꿈치 → 안쪽(아치)
      g.bezierCurveTo(X(50), 440, X(85), 545, X(-10), 545); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(190,140,110,0.25)'; g.beginPath(); g.ellipse(X(-15), 470, 70, 60, 0, 0, 7); g.fill();          // 뒤꿈치·앞꿈치 굳은살
      g.beginPath(); g.ellipse(X(5), 175, 95, 40, 0, 0, 7); g.fill();
      // 발가락: 새끼(바깥) → 엄지(안쪽). 굽으면 짧아 보이고, 엄지 신전은 위로 젖혀져 짧아 보이며, 부채꼴로 벌어짐
      const TO = [[-82, 150, 16, 26], [-50, 128, 18, 30], [-15, 116, 19, 33], [22, 110, 21, 36], [72, 112, 34, 46]];
      TO.forEach(([x, y, w, len], i) => {
        const isBig = i === 4, a = isBig ? big : small, spread = (i - 2) * fan * 0.9 * m, foreshort = 1 - Math.abs(a) / 70;
        const ang = -90 + (x * 0.12) * m + spread;
        const e = toe(X(x), y, ang, len * foreshort, w, isBig && a > 0 ? sole(0.97) : sole(1 - Math.max(0, -a) / 120));
        if (a < -3) { g.fillStyle = 'rgba(150,100,80,0.25)'; g.beginPath(); g.arc(e[0], e[1], w * 0.35, 0, 7); g.fill(); }   // 굽어 발가락 끝 그늘
      });
      // 긁는 길: 뒤꿈치 → 바깥쪽 가장자리 → 앞꿈치를 가로질러 엄지 밑까지
      const PS = [[-20, 500], [-70, 400], [-70, 290], [-60, 205], [0, 182], [50, 180]], q = sv * (PS.length - 1), i0 = Math.min(PS.length - 2, Math.floor(q)), f = q - i0;
      const hx = X(lerp(PS[i0][0], PS[i0 + 1][0], f)), hy = lerp(PS[i0][1], PS[i0 + 1][1], f);
      if (sv > 0) { g.strokeStyle = 'rgba(200,60,60,0.45)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(PS[0][0]), PS[0][1]); for (let k = 1; k <= i0; k++) g.lineTo(X(PS[k][0]), PS[k][1]); g.lineTo(hx, hy); g.stroke(); }
      if (u > 0.4 && u < 2.6) { cap(hx - m * 120, hy + 160, hx, hy, 7, '#9aa3a8'); cap(hx - m * 120, hy + 160, hx - m * 160, hy + 215, 26, '#e2b996'); }
    }
    // 글자
    g.font = '600 15px "IBM Plex Sans KR", sans-serif'; const w = g.measureText(this.hud).width + 24;
    g.fillStyle = 'rgba(15,20,22,0.78)'; g.beginPath(); g.roundRect(14, 14, w, 32, 8); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(this.hud, 26, 30);
    g.font = '12px "IBM Plex Sans KR", sans-serif'; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(40,50,55,0.75)'; g.textAlign = 'right';
    g.fillText(this.view === 'side' ? '누운 환자의 발 · 안쪽 옆에서 (발바닥이 오른쪽)' : '누운 환자의 발바닥 · 발치에서', W - 14, 22);
  };

  // 바빈스키 실사(ChatGPT, tools/genai_babinski.py, 오른발 1200×800 → 화면 900×600 가운데). 없거나 '실사 배경'을 끄면 false → 코드 그림
  // 옆 = 가만히 있는 발 사진에서 엄지만 뿌리 관절을 축으로 돌림(AI가 엄지만 꺾은 사진을 못 만듦), 발바닥 = 세 사진(가만히·굽힘·부채꼴)을 반응만큼 겹침
  // 좌표는 사진 1200×800 기준(눈금 사진 _snaps/_bab_grid_side.png 를 보고 적음)
  const BAB = {
    toe: [[903, 176], [900, 120], [904, 80], [918, 52], [940, 38], [970, 38], [995, 72], [1003, 130], [1003, 176]], pivot: [955, 188],
    side: [[945, 688], [985, 560], [990, 400], [985, 250]],                       // 뒤꿈치 → 발바닥 바깥쪽 → 앞꿈치
    sole: [[600, 700], [440, 560], [430, 420], [440, 300], [470, 230], [560, 215], [650, 215]],   // 뒤꿈치 → 바깥쪽 가장자리 → 앞꿈치를 가로질러 엄지 밑
  };
  P.drawFootPhoto = function (g, s, u, sv, resp, big) {
    if (this.useBg === false || !this.bgImg) return false;
    const suf = { y_m: '', m_m: '', t_m: '', t_f: '_yf', s_m: '_om', e_m: '_om', y_f: '_yf', m_f: '_yf', s_f: '_of', e_f: '_of' }[this.av]; if (suf === undefined) return false;   // 외형에 맞는 발 사진(청소년은 20대 발 — 다리 사진과 같은 규칙, 소아는 코드 그림)
    const side = this.view === 'side', I = (k) => { const im = this.bgImg['bab_' + (side ? 'side' : 'sole') + '_' + k + suf]; return im && im.complete && im.naturalWidth ? im : null; };
    const base = I('neutral'); if (!base) return false;
    const mir = !side && s === 'L', X0 = 150, K = 0.75, C = (q) => [mir ? 1200 - (X0 + q[0] * K) : X0 + q[0] * K, q[1] * K];
    const img = (im, a) => { g.save(); g.globalAlpha = a; if (mir) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(im, X0, 0, 900, 600); g.restore(); };
    g.save(); g.filter = 'blur(24px)'; if (mir) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(base, -60, -100, 1320, 880); g.restore();   // 양옆 빈 곳: 같은 사진을 흐리게 늘려서
    img(base, 1);
    if (side) {
      // 엄지: 원래 자리를 벽 색으로 지우고, 뿌리 관절을 축으로 돌린 엄지를 다시 그림(+ = 정강이 쪽으로 젖힘, − = 발바닥 쪽으로 굽힘)
      if (Math.abs(big) > 0.3) {
        const poly = (pts, dy) => { g.beginPath(); pts.forEach((q, i) => { const c = C([q[0], q[1] + (i === 0 || i === pts.length - 1 ? dy : 0)]); i ? g.lineTo(c[0], c[1]) : g.moveTo(c[0], c[1]); }); g.closePath(); };
        // 지울 색 = 엄지 오른쪽 벽의 실제 색(사진에서 읽음), 위·아래 두 점으로 세로 그라데이션
        const px = (q) => { const c = C(q), dpr = this.c.width / W, d = g.getImageData(c[0] * dpr | 0, c[1] * dpr | 0, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
        const c0 = C([1060, 40]), c1 = C([1060, 180]), wall = g.createLinearGradient(0, c0[1], 0, c1[1]); wall.addColorStop(0, px([1060, 40])); wall.addColorStop(1, px([1060, 180]));
        g.save(); poly(BAB.toe.map((q) => [q[0] + (q[0] > 950 ? 5 : 1), q[1] - 3]), 0); g.fillStyle = wall; g.fill(); g.restore();
        const pv = C(BAB.pivot);
        g.save(); g.translate(pv[0], pv[1]); g.rotate(-big * Math.PI / 180); g.translate(-pv[0], -pv[1]);
        poly(BAB.toe, 14); g.clip(); img(base, 1); g.restore();
      }
    } else {
      const key = resp > 0.01 ? (this.p.plantar[s] > 0 ? 'ext' : this.p.plantar[s] < 0 ? 'flex' : null) : null, im = key && I(key);
      if (im) img(im, resp);
    }
    // 긁는 길(빨간 선)과 도구(반사망치 손잡이 끝)
    const PS = (side ? BAB.side : BAB.sole).map(C), q = sv * (PS.length - 1), i0 = Math.min(PS.length - 2, Math.floor(q)), f = q - i0;
    const hx = lerp(PS[i0][0], PS[i0 + 1][0], f), hy = lerp(PS[i0][1], PS[i0 + 1][1], f);
    const cap = (x1, y1, x2, y2, w, col) => { g.lineCap = 'round'; g.strokeStyle = 'rgba(40,28,22,0.35)'; g.lineWidth = w + 2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    if (sv > 0) { g.strokeStyle = 'rgba(210,50,50,0.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(PS[0][0], PS[0][1]); for (let k = 1; k <= i0; k++) g.lineTo(PS[k][0], PS[k][1]); g.lineTo(hx, hy); g.stroke(); }
    if (u > 0.4 && u < 2.6) {
      const m = side ? 1 : mir ? 1 : -1, dx = side ? 150 : m * 120, dy = side ? 70 : 160;
      cap(hx + dx, hy + dy, hx, hy, 7, '#9aa3a8'); cap(hx + dx, hy + dy, hx + dx * 1.35, hy + dy * 1.35, 26, '#e2b996');
    }
    g.font = '11px "IBM Plex Sans KR", sans-serif'; g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.9)'; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3;
    g.strokeText('AI 생성 이미지', 12, H - 10); g.fillText('AI 생성 이미지', 12, H - 10);
    return true;
  };

  P.seatH = function () { return (0.285 + (HANG[this.task] ? 0.07 : 0)) * AV[this.av].h; };   // 진찰대 높이(엉덩관절)
  // 가까이 보는 검사의 카메라: 옆에서 = 오른쪽 앞 비스듬히(38°), 앞에서 = 정면
  P.camPhi = function () { return (this.view === 'side' ? 38 : 90) * D2R; };
  P.depth = function (q) { const f = this.camPhi(); return -q[0] * Math.sin(f) + q[2] * Math.cos(f); };   // 클수록 멂
  // 가까이 앞에서 볼 때는 원근 카메라(어깨 높이, 환자 앞 약 4 m): 앞으로 뻗은 팔이 아래로 처져 보이지 않게
  P.frontCam = function () { const Hh = AV[this.av].h; return { X: 2.4 * Hh, Y: 0.6 * Hh, F: 620 }; };
  // 3D 환자용: 2D project() 와 같은 투영 값. 옆 = 비스듬한 평행 투영(깊이만큼 위로 밀림), 앞 = 원근
  P.closeCam = function () {
    const Hh = AV[this.av].h;
    if (this.view !== 'side') { const c = this.frontCam(); return { kind: 'persp', X: c.X, Y: c.Y, f: c.F / Hh * c.X, cy: 230 }; }
    const hg = HANG[this.task], f = this.camPhi();
    return { kind: 'obl', S: (hg ? 620 : 700) / Hh, c: Math.cos(f), s: Math.sin(f), k: 0.12 * Hh * Math.cos(f), Y0: hg ? 530 : 578 };
  };
  P.camDir = function (q) {                      // 점 q 에서 보는 사람 쪽 방향
    if (CLOSE[this.task]) {
      if (this.view !== 'side') { const c = this.frontCam(); return norm([c.X - q[0], c.Y - q[1], -q[2]]); }
      const f = this.camPhi(); return norm([Math.sin(f), 0.3, -Math.cos(f)]);
    }
    return this.view === 'side' ? [0, 0.2, -1] : [1, 0.2, 0];
  };
  // ------------------------------------------------------------------ 걷기·서기 검사의 '다리만' 실사(tools/genai_scenes.py layers gait)
  // 허리 아래 사진을 관절별 조각으로 나눠 두고, 엔진이 계산한 관절 위치대로 조각을 돌려 그림 → 질환별 걸음이 그대로. 카메라는 환자를 따라감
  P.setLegPhotos = function (m) { this.legPh = m || {}; this.legIm = {}; };
  P.legSet = function () {
    if (this.useLegs === false || !this.legPh || !this.pose || (CLOSE[this.task] && !SIT_LEGS[this.task])) return null;
    if (this.task === 'hts') return null;   // heel to shin 은 다리를 허리 위까지 들어 조각 사진이 깨짐 → 단계별 전신 사진(htsSet), 없으면 3D(01-02)
    const av = { t_m: 'y_m', t_f: 'y_f' }[this.av] || this.av;   // 청소년은 미성년자 사진을 만들지 않으므로 20대 다리 사진을 씀(다리만 보여 얼굴·나이 차이가 드러나지 않음). 소아는 코드 그림
    const v = (CLOSE[this.task] ? 'sit_' : '') + (this.view === 'side' ? 'side' : 'front'), d = this.legPh[av]; if (!d || !d[v]) return null;
    const key = av + v;      // 외형·시점별 조각 사진
    if (!this.legIm[key]) { const I = this.legIm[key] = {}; for (const n in d[v].img) { const im = new Image(); im.onload = () => this.draw(); im.src = d[v].img[n]; I[n] = im; } }
    const I = this.legIm[key]; for (const n in I) if (!I[n].complete || !I[n].naturalWidth) return null;
    return { m: d[v].marks, I };
  };
  // 다리 카메라: 사진 윗변이 화면 위로 나가게 배율을 정함. 옆 = 환자를 따라 평행 이동, 앞 = 환자 앞에서 같은 거리로 뒷걸음
  P.legCam = function (v) {
    if (CLOSE[this.task]) return this.sitCam(v);
    const m = v.m, L = this.pose.L, top = 18, FLOOR = this.view === 'side' ? 530 : 556;
    const si = (FLOOR + top) / (m.floor - m.top), camX = this.task === 'romberg' || this.p.unable ? (this.pose0 || this.pose).pelvis.x : this.pose.pelvis.x;   // 서서 흔들리는 검사는 카메라 고정(흔들림이 보이게)
    if (this.view === 'side') {
      const sh = Math.hypot(m.knee[0] - m.ankle[0], m.knee[1] - m.ankle[1]), S = si * sh / L.sh;
      return { side: true, si, S, camX, floor: FLOOR + (m.floor - m.ankle[1]) * si * 0 , base: FLOOR - ((m.floor - m.ankle[1]) * si - L.ank * S) };
    }
    const sh = m.ankle.R[1] - m.knee.R[1], sc0 = si * sh / L.sh, k = 1.5, camH = 0.45, D = k * 1.07 * 760 / (camH * sc0), F = sc0 * D;
    const zk = 1.5, hipK = (m.ankle.L[0] - m.ankle.R[0]) * si / (2 * L.hipW * sc0 * zk);   // 발 간격은 좀 넓혀(zk) 두 발이 겹치지 않게, 엉덩이 쪽은 사진의 다리 간격에 맞춤(hipK)
    return { side: false, si, sc0, F, D, camX, camH, cy: FLOOR - camH * sc0 - ((m.floor - m.ankle.R[1]) * si - L.ank * sc0), k, zk, hipK };
  };
  // 앉은 다리 카메라: 사진이 화면에 그대로 오도록(가까운 다리의 무릎이 사진 자리에) 투영 값을 정함. t = 0 자세(pose0)를 기준으로
  P.sitCam = function (v) {
    const m = v.m, side = this.view === 'side', L = this.pose.L, Hh = AV[this.av].h, hts = this.task === 'hts', si = hts ? (side ? 0.74 : 0.62) : (side ? 1.1 : 0.72);   // heel to shin 은 무릎이 올라가므로 더 멀리서
    const shp = Math.hypot(m.knee.R[0] - m.ankle.R[0], m.knee.R[1] - m.ankle.R[1]);
    const ox0 = (W - m.W * si) / 2, oy0 = hts ? (side ? 272 : 170) - m.knee.R[1] * si : (side ? 6 : -2) - m.pad * si;   // 사진 → 화면
    const S = si * shp / L.sh, J0 = this.drawBody(this.g, this.pose0, true), kR = J0.legs.R.knee, kL = J0.legs.L.knee;
    const scrK = (s) => [m.knee[s][0] * si + ox0, m.knee[s][1] * si + oy0];
    let lg;
    if (side) {
      const f = this.camPhi(), c = Math.cos(f), sn = Math.sin(f), h = (q) => q[0] * c + q[2] * sn, dep = (q) => -q[0] * sn + q[2] * c, tk = scrK('R');
      lg = { close: 1, obl: 1, S, c, s: sn, si, ox: tk[0] - h(kR) * S, oy: tk[1] + (kR[1] + dep(kR) * 0.3) * S };
    } else {
      const fc = this.frontCam(), X = fc.X, tk = scrK('R'), tl = scrK('L'), zk = (tl[0] - tk[0]) / ((kL[2] - kR[2]) * S);
      lg = { close: 1, obl: 0, S, X, Y: fc.Y, xk: kR[0], minD: 0.15 * Hh, zk, si, ox: tk[0] - kR[2] * S * zk, oy: tk[1] + (kR[1] - fc.Y) * S };
    }
    lg.j0 = J0;
    return lg;
  };
  // 앉은 다리 조각 그리기: 정지 자세(j0)일 때 사진 그대로, 움직이면 그만큼 돌리고 늘림
  P.drawSitLegs = function (g, v, J) {
    const lg = this._lg, m = v.m, I = v.I, si = lg.si, W3 = (q) => this.project(q[0], q[1], q[2]), ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    // 조각 변환: an0(사진) → an(화면). 정지 자세(r0→r1)에서는 사진 그대로, 움직이면 그만큼 돌리고 늘림. 정지 때 짧게 보이던 뼈(앞에서 본 허벅지)는 값이 튀므로 제한
    const xf = (an0, b0, an, b, r0, r1, lim) => {
      const t0 = ang(an0, b0), dl = clamp(Math.atan2(Math.sin(ang(an, b) - ang(r0, r1)), Math.cos(ang(an, b) - ang(r0, r1))), -lim[2], lim[2]), t = t0 + dl, sa = si * clamp(dist(an, b) / Math.max(1, dist(r0, r1)), lim[0], lim[1]);
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t), s1 = Math.sin(t);
      return { an, an0, t, t0, sa, map: (p) => { const dx = p[0] - an0[0], dy = p[1] - an0[1], u = (dx * c0 + dy * s0) * sa, v = (-dx * s0 + dy * c0) * si; return [an[0] + u * c1 - v * s1, an[1] + u * s1 + v * c1]; } };
    };
    // clip = [점, 방향, 쪽]: 사진 좌표에서 점을 지나고 방향에 수직인 선의 한쪽(쪽 > 0 = 방향 쪽)만 그림
    const put = (im, x, dim, clip) => {
      g.save(); if (dim) g.filter = 'brightness(0.84)'; g.translate(x.an[0], x.an[1]); g.rotate(x.t); g.scale(x.sa, si); g.rotate(-x.t0); g.translate(-x.an0[0], -x.an0[1]);
      if (clip) { const [q, d, sd] = clip, l = Math.hypot(d[0], d[1]) || 1, u = [d[0] / l, d[1] / l], n = [-u[1], u[0]], B = 4000;
        g.beginPath(); g.moveTo(q[0] + n[0] * B, q[1] + n[1] * B); g.lineTo(q[0] - n[0] * B, q[1] - n[1] * B); g.lineTo(q[0] - n[0] * B + u[0] * B * sd, q[1] - n[1] * B + u[1] * B * sd); g.lineTo(q[0] + n[0] * B + u[0] * B * sd, q[1] + n[1] * B + u[1] * B * sd); g.closePath(); g.clip(); }
      g.drawImage(im, 0, 0, m.W, m.H); g.restore();
    };
    const leg = (s, dim) => {
      const l = J.legs[s], l0 = lg.j0.legs[s], H = W3(l.hip), K = W3(l.knee), A = W3(l.ankle), T = W3(l.toe), H0 = W3(l0.hip), K0 = W3(l0.knee), A0 = W3(l0.ankle), T0 = W3(l0.toe);
      const pk = m.knee[s], pa = m.ankle[s], pt = m.toe[s], ph = [pk[0] + (H0[0] - K0[0]) / si, pk[1] + (H0[1] - K0[1]) / si];
      // 앞에서 볼 때는 허벅지가 짧게 보여 각도가 튀므로 무릎 기준·각도 제한. 비스듬히 볼 때는 아래 thighObl(엉덩관절 고정, 무릎은 엔진 위치 그대로)
      const Kd = K, xs = xf(pk, pa, Kd, A, K0, A0, [0.6, 1.2, 1.4]), Ad = xs.map(pa);   // 발은 종아리 조각의 발목 자리에 붙임(사진과 엔진의 비율 차이로 틈이 안 생기게)
      put(I['foot' + s], xf(pa, pt, Ad, [Ad[0] + T[0] - A[0], Ad[1] + T[1] - A[1]], A0, T0, [0.75, 1.25, 1.2]), dim);
      put(I['shank' + s], xs, dim);
      if (lg.obl) thighObl(I['thigh' + s], ph, pk, H, K, H0, K0, dim);
      else put(I['thigh' + s], xf(pk, ph, K, H, K0, H0, [0.75, 1.25, 0.55]), dim);
    };
    // 비스듬히 본 허벅지: 엉덩관절은 제자리, 무릎은 엔진의 무릎 자리로 가게 기울여 늘림(아핀). 사진의 '위' 방향은 허벅지가 돈 각도의 일부(TW)만 돌려
    // 반바지 윗부분·엉덩이가 통째로 돌아가지 않게 함(조각을 통째로 돌리면 다리를 들 때 반바지 끝단이 비틀려 보였음)
    const TW = 0.35;
    const thighObl = (im, ph, pk, H, K, H0, K0, dim) => {
      const u0 = [pk[0] - ph[0], pk[1] - ph[1]], L0 = Math.hypot(u0[0], u0[1]), v0 = [0, -L0];
      const u1 = [K[0] - H[0], K[1] - H[1]], dth = Math.atan2(Math.sin(ang(H, K) - ang(H0, K0)), Math.cos(ang(H, K) - ang(H0, K0))) * TW, c = Math.cos(dth), sn = Math.sin(dth);
      const v1 = [(v0[0] * c - v0[1] * sn) * si, (v0[0] * sn + v0[1] * c) * si];
      const det = u0[0] * v0[1] - u0[1] * v0[0];                                          // [u1 v1]·[u0 v0]⁻¹
      const iA = v0[1] / det, iB = -u0[1] / det, iC = -v0[0] / det, iD = u0[0] / det;     // 역행렬 (열 우선: [iA iC; iB iD])
      const a = u1[0] * iA + v1[0] * iB, b = u1[1] * iA + v1[1] * iB, cc = u1[0] * iC + v1[0] * iD, d = u1[1] * iC + v1[1] * iD;
      g.save(); if (dim) g.filter = 'brightness(0.84)';
      g.transform(a, b, cc, d, H[0] - (a * ph[0] + cc * ph[1]), H[1] - (b * ph[0] + d * ph[1]));
      g.drawImage(im, 0, 0, m.W, m.H); g.restore();
    };
    if (lg.obl) { leg('L', true); leg('R', false); }                         // 환자 오른쪽 앞에서 봄: 오른다리가 가까움
    else { const up = J.legs.R.knee[1] > J.legs.L.knee[1] + 0.005 ? 'R' : J.legs.L.knee[1] > J.legs.R.knee[1] + 0.005 ? 'L' : null; if (up) { leg(up === 'R' ? 'L' : 'R'); leg(up); } else { leg('L'); leg('R'); } }
  };
  // 실사 조각 그리기. 조각마다 사진의 두 점(a0→b0)이 화면의 두 점(a→b)에 오게 돌리고 길이만 맞춤(폭은 sw)
  P.drawLegs = function (g, v, J) {
    const lg = this._lg, m = v.m, I = v.I, pv = J.pv, W3 = (q) => this.project(pv.x + q[0], q[1], q[2]);
    const seg = (im, a0, b0, a, b, sw, dim) => {
      const t0 = Math.atan2(b0[1] - a0[1], b0[0] - a0[0]), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const sa = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, Math.hypot(b0[0] - a0[0], b0[1] - a0[1]));
      g.save(); if (dim) g.filter = 'brightness(0.8)';
      g.translate(a[0], a[1]); g.rotate(t); g.scale(sa, sw); g.rotate(-t0); g.translate(-a0[0], -a0[1]);
      g.drawImage(im, 0, 0, m.W, m.H); g.restore();
    };
    if (lg.side) {
      const leg = (s, dim) => {
        const l = J.legs[s], H = W3(l.hip), K = W3(l.knee), A = W3(l.ankle), T = W3(l.toe), He = W3(l.heel);
        const fw0 = [m.toe[0] - m.heel[0], m.toe[1] - m.heel[1]], fl0 = Math.hypot(...fw0), fw = [T[0] - He[0], T[1] - He[1]];     // 발: 뒤꿈치→발끝 방향만 돌림(크기 고정)
        const ang = Math.atan2(fw[1], fw[0]) - Math.atan2(fw0[1], fw0[0]);
        g.save(); if (dim) g.filter = 'brightness(0.8)'; g.translate(A[0], A[1]); g.rotate(ang); g.scale(lg.si, lg.si); g.translate(-m.ankle[0], -m.ankle[1]); g.drawImage(I.foot, 0, 0, m.W, m.H); g.restore(); void fl0;
        seg(I.shank, m.knee, m.ankle, K, A, lg.si, dim);
        seg(I.thigh, m.hip, m.knee, H, K, lg.si, dim);
      };
      leg('L', true); leg('R', false);                                      // 환자 오른쪽에서 봄: 오른다리가 앞
      return;
    }
    // 앞에서: 먼 다리부터(발이 뒤에 있는 쪽). 반바지 윗부분은 깔개
    const hc = W3([0, pv.y, pv.z]), cx0 = hc[0]; hc[0] = 600 + (hc[0] - 600) / lg.zk;   // 몸 좌우 흔들림은 실제 크기로
    const hipM0 = [(m.hip.R[0] + m.hip.L[0]) / 2, m.hip.R[1]], tilt = pv.tilt * D2R, sw = (sc) => lg.si * sc / lg.sc0;
    g.save(); g.translate(hc[0], hc[1]); g.rotate(tilt); g.scale(sw(hc[2]), sw(hc[2])); g.translate(-hipM0[0], -hipM0[1]); g.drawImage(I.pelvis, 0, 0, m.W, m.H); g.restore();
    const leg = (s) => {
      const l = J.legs[s], H = W3(l.hip), K = W3(l.knee), A = W3(l.ankle), T = W3(l.toe), He = W3(l.heel), k = sw(A[2]);
      H[0] = hc[0] + (H[0] - cx0) * lg.hipK; K[0] = (H[0] + A[0]) / 2;
      const pitch = Math.atan2(l.toe[1] - l.heel[1], Math.max(0.01, Math.hypot(l.toe[0] - l.heel[0], l.toe[2] - l.heel[2])));   // 발 앞뒤 기울기
      const rot = clamp((T[0] - A[0]) / 90, -0.5, 0.5);                       // 발끝이 바깥을 향하면 살짝 돌림
      g.save(); g.translate(A[0], A[1]); g.rotate(-rot); g.scale(k, k * (1 + 0.55 * Math.abs(Math.sin(pitch)))); g.translate(-m.ankle[s][0], -m.ankle[s][1]); g.drawImage(I['foot' + s], 0, 0, m.W, m.H); g.restore(); void He;
      seg(I['shank' + s], m.knee[s], m.ankle[s], K, A, sw((K[2] + A[2]) / 2));
      seg(I['thigh' + s], m.hip[s], m.knee[s], H, K, sw((H[2] + K[2]) / 2));
    };
    const near = J.legs.R.ankle[0] > J.legs.L.ankle[0] ? 'R' : 'L';
    leg(near === 'R' ? 'L' : 'R'); leg(near);
  };


  // ------------------------------------------------------------------ 팔 검사 4개의 실사(tools/genai_scenes.py arm, 12-01)
  // 같은 구도(환자 오른쪽 앞 비스듬히)에서 팔만 바꾼 사진들을 섞어 그리고, 떨림·빗나감·반사는 손 둘레만 그물(메시)로 밀어 움직임.
  // 왼쪽 검사는 사진을 좌우로 뒤집음(왼쪽 앞에서 본 모습). 사진이 없는 외형(미성년자)은 3D 그대로
  const ARM_T = { fnt: 1, ram: 1, drift: 1, dtr_arm: 1 };
  P.setArmPhotos = function (m) { this.armPhotos = m || {}; this.armIm = {}; };
  P.armSet = function () {
    if (this.useLegs === false || !ARM_T[this.task] || !this.armPhotos || !this.pose || !this.pose.armPh) return null;
    const d = this.armPhotos[this.av]; if (!d) return null;
    if (!this.armIm[this.av]) { const I = this.armIm[this.av] = {}; for (const n in d.img) { const im = new Image(); im.onload = () => this.draw(); im.src = d.img[n]; I[n] = im; } }
    const I = this.armIm[this.av]; for (const n in I) if (!I[n].complete || !I[n].naturalWidth) return null;
    const ph = this.pose.armPh, t = this.task;
    const mir = t === 'fnt' || t === 'dtr_arm' ? ph.s === 'L' : t === 'drift' ? (ph.L && ph.R && ph.L.d > ph.R.d + 0.01) : false;
    return { m: d.marks, I, mir };
  };
  // 삼각형 하나: 사진의 (sx, sy) → 화면의 (dx, dy). 이음매가 안 보이게 1 px 넓혀 자름
  function warpTri(g, im, a, b, c) {
    const [x0, y0, u0, v0] = a, [x1, y1, u1, v1] = b, [x2, y2, u2, v2] = c;
    const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(den) < 1e-6) return;
    const A = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / den, C = ((u2 - u0) * (x1 - x0) - (u1 - u0) * (x2 - x0)) / den;
    const B = ((v1 - v0) * (y2 - y0) - (v2 - v0) * (y1 - y0)) / den, D = ((v2 - v0) * (x1 - x0) - (v1 - v0) * (x2 - x0)) / den;
    const mx = (u0 + u1 + u2) / 3, my = (v0 + v1 + v2) / 3, gr = (u, v) => { const l = Math.hypot(u - mx, v - my) || 1; return [u + (u - mx) / l, v + (v - my) / l]; };
    g.save(); g.beginPath(); g.moveTo(...gr(u0, v0)); g.lineTo(...gr(u1, v1)); g.lineTo(...gr(u2, v2)); g.closePath(); g.clip();
    g.transform(A, B, C, D, u0 - A * x0 - C * y0, v0 - B * x0 - D * y0); g.drawImage(im, 0, 0); g.restore();
  }
  // 점 c 둘레(반지름 R) 를 d 만큼 밀기: 가운데는 다 밀리고 가장자리는 그대로(사진 좌표)
  let wpC = null;
  function warpPatch(g, im, c, R, d) {
    if (Math.hypot(d[0], d[1]) < 0.4) return;
    // 둘레(밀리는 거리만큼 여유)만 작은 캔버스로 잘라 그 조각에서 삼각형을 그림 → 삼각형마다 큰 사진 전체를 그리지 않아 빠름
    const pad = Math.ceil(R + Math.hypot(d[0], d[1]) + 4), x0 = Math.floor(c[0] - pad), y0 = Math.floor(c[1] - pad), sz = 2 * pad;
    wpC = wpC || document.createElement('canvas'); if (wpC.width < sz || wpC.height < sz) { wpC.width = sz; wpC.height = sz; }
    const wx = wpC.getContext('2d'); wx.clearRect(0, 0, sz, sz); wx.drawImage(im, -x0, -y0);
    g.save(); g.translate(x0, y0); c = [c[0] - x0, c[1] - y0]; im = wpC;
    const N = 10, st = 2 * R / N, V = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = c[0] - R + i * st, y = c[1] - R + j * st, r = Math.hypot(x - c[0], y - c[1]) / R, f = r >= 1 ? 0 : (1 - r * r) ** 2;
      V.push([x, y, x + d[0] * f, y + d[1] * f]);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = j * (N + 1) + i, a = V[p], b = V[p + 1], c2 = V[p + N + 1], e = V[p + N + 2];
      if (a[2] === a[0] && a[3] === a[1] && b[2] === b[0] && b[3] === b[1] && c2[2] === c2[0] && c2[3] === c2[1] && e[2] === e[0] && e[3] === e[1]) continue;
      warpTri(g, im, a, b, c2); warpTri(g, im, b, e, c2);
    }
    g.restore();
  }
  P.drawArmPhoto = function (g, v) {
    const m = v.m, I = v.I, ph = this.pose.armPh, t = this.task, Wp = m.W, Hp = m.H;
    let cv = this._armCv; if (!cv || cv.width !== Wp || cv.height !== Hp) { cv = this._armCv = document.createElement('canvas'); cv.width = Wp; cv.height = Hp; }
    const c = cv.getContext('2d'), sm = (a, b, x) => ease(clamp((x - a) / (b - a), 0, 1));
    const lay = (n, a) => { if (a <= 0.003) return; c.globalAlpha = Math.min(1, a); c.drawImage(I[n], 0, 0, Wp, Hp); c.globalAlpha = 1; };
    const K = m.ppm;                                   // 사진에서 1 m = 몇 px(손 근처)
    const warps = [];                                  // [중심, 반지름, 밀기]
    c.clearRect(0, 0, Wp, Hp);
    if (t === 'fnt') {
      const w = ph.nose, e = ph.err;                     // 0 = 검사자 손가락, 1 = 코. 반쯤 뻗은 사진(fnt_mid)이 있으면 세 장을 차례로
      let tip;
      if (I.fnt_mid) {
        const a1 = sm(0.22, 0.38, w), a2 = sm(0.62, 0.78, w);
        lay('fnt_out', 1); lay('fnt_mid', a1); lay('fnt_nose', a2);
        const p1 = w < 0.5 ? [m.tip_out, m.tip_mid, sm(0.1, 0.5, w)] : [m.tip_mid, m.tip_nose, sm(0.5, 0.9, w)];
        tip = [lerp(p1[0][0], p1[1][0], p1[2]), lerp(p1[0][1], p1[1][1], p1[2])];
      } else {
        const a = sm(0.35, 0.65, w); lay('fnt_out', 1); lay('fnt_nose', a);
        tip = [lerp(m.tip_out[0], m.tip_nose[0], a), lerp(m.tip_out[1], m.tip_nose[1], a)];
      }
      warps.push([tip, m.R, [(e[2] * 0.8 + e[0] * 0.5) * K, -e[1] * K]]);
    } else if (t === 'ram') {
      // 01-02 모핑: 손등 사진(ram_up)은 팔·손 자리가 손바닥 사진과 달라(오른손 20~50 px) 손 둘레만 섞으면 손이 둘로 보이고 아래팔과 따로 놀았음
      // → drift 와 같이 손바닥 사진의 손은 손등 자리 쪽으로 a 만큼, 손등 사진의 손은 손바닥 자리 쪽으로 (1-a) 만큼 밀어 맞춘 뒤 그 손 둘레만 섞음.
      //   뒤집는 순간은 짧게(a 가 0.38~0.62 에서만 바뀜) → 두 장이 겹쳐 보이는 시간을 줄임
      lay('rest', 1);
      const up = m.hand_up || m.hand, Rw = m.Rh * 3.4, Rm = m.Rh * 2.5;
      const t2 = this._armTmp2 || (this._armTmp2 = document.createElement('canvas')); if (t2.width !== Wp || t2.height !== Hp) { t2.width = Wp; t2.height = Hp; }
      const x = t2.getContext('2d');
      const HS = ['R', 'L'].filter((s) => ph[s]).map((s) => { const q = ph[s], h0 = m.hand[s], h1 = up[s], dv = [h1[0] - h0[0], h1[1] - h0[1]], a = sm(0.44, 0.56, q.flip); return { q, h0, h1, dv, a, hc: [h0[0] + dv[0] * a, h0[1] + dv[1] * a] }; });
      // 두 손의 손바닥 사진 밀기를 먼저 모두(밀기 범위가 넓어 나중 손의 밀기가 먼저 얹은 손등 사진을 덮었음) → 그다음 손등 사진을 손마다 얹음
      for (const o of HS) if (o.a > 0.003) warpPatch(c, I.rest, o.h0, Rw, [o.dv[0] * o.a, o.dv[1] * o.a]);
      for (const { q, h0, h1, dv, a, hc } of HS) {
        if (a > 0.003) {
          x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, Wp, Hp); x.drawImage(I.ram_up, 0, 0, Wp, Hp);
          warpPatch(x, I.ram_up, h1, Rw, [-dv[0] * (1 - a), -dv[1] * (1 - a)]);          // 손등 사진의 손을 같은 자리로
          // 섞는 곳 = 손바닥 손 자리 ∪ 지금 손 자리 ∪ 손등 손 자리 (손바닥 사진의 손끝이 남아 보이지 않게)
          const mk = this._armMk || (this._armMk = document.createElement('canvas')); if (mk.width !== Wp || mk.height !== Hp) { mk.width = Wp; mk.height = Hp; }
          const y = mk.getContext('2d'); y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, Wp, Hp); y.globalCompositeOperation = 'lighten';
          for (const q2 of [h0, hc, h1]) { const gr = y.createRadialGradient(q2[0], q2[1], Rm * 0.55, q2[0], q2[1], Rm); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = gr; y.fillRect(q2[0] - Rm, q2[1] - Rm, 2 * Rm, 2 * Rm); }
          y.globalCompositeOperation = 'source-over';
          x.globalCompositeOperation = 'destination-in'; x.drawImage(mk, 0, 0); x.globalCompositeOperation = 'source-over';
          c.globalAlpha = a; c.drawImage(t2, 0, 0); c.globalAlpha = 1;
        }
        warps.push([hc, m.Rh * 1.6, [(q.off[0] + q.tr[2]) * K * 0.6, -(q.lift * 0.05 + q.off[1] * 0.3 + q.tr[1]) * K]]);
      }
    } else if (t === 'drift') {
      const tt = ph.tt, sd = v.mir ? 'L' : 'R', os = v.mir ? 'R' : 'L';
      // 처짐 d: 뻗은 팔 사진의 손을 처진 사진의 손 자리로 d 만큼 밀고, 처진 사진은 반대로 (1-d) 만큼 밀어 섞음(모핑) → 팔이 둘로 안 보임
      const d = ph[sd].d, h0 = m.dhand.R, h1 = m.dhand1.R, dv = [h1[0] - h0[0], h1[1] - h0[1]], up = sm(0.9, 1.3, tt);
      lay('rest', 1);
      if (d < 0.02 || !I.drift_one) lay('drift', up);
      else {
        const t2 = this._armTmp2 || (this._armTmp2 = document.createElement('canvas')); t2.width = Wp; t2.height = Hp;
        const x = t2.getContext('2d'), arm = m.R * 1.6;   // 얼굴까지 닿지 않게
        x.drawImage(I.drift, 0, 0, Wp, Hp); warpPatch(x, I.drift, h0, arm, [dv[0] * d, dv[1] * d]);
        const t3 = this._armTmp3 || (this._armTmp3 = document.createElement('canvas')); t3.width = Wp; t3.height = Hp;
        const y = t3.getContext('2d'); y.drawImage(I.drift_one, 0, 0, Wp, Hp); warpPatch(y, I.drift_one, h1, arm, [-dv[0] * (1 - d), -dv[1] * (1 - d)]);
        x.globalAlpha = sm(0.72, 0.9, d); x.drawImage(t3, 0, 0); x.globalAlpha = 1;   // 손바닥 엎침(처진 사진)은 끝 무렵에만 빨리 → 팔이 둘로 겹쳐 보이는 시간을 줄임
        c.globalAlpha = up; c.drawImage(t2, 0, 0); c.globalAlpha = 1;
      }
      warps.push([[h0[0] + dv[0] * d, h0[1] + dv[1] * d], m.R, [0, -ph[sd].tw * 4]]); warps.push([m.dhand.L, m.R, [0, -ph[os].tw * 4]]);
    } else {
      const br = ph.at === 'br' && I.dtr_br_up && I.dtr_br_hit, up = br ? 'dtr_br_up' : 'dtr_up', hit = br ? 'dtr_br_hit' : 'dtr_hit';
      lay(up, 1); lay(hit, sm(0.55, 0.95, ph.sw));
      const h = m.dhit;                                // 반사: 아래팔이 굽혀지며 손이 올라감
      warps.push([h, m.Rh * 2.2, [-ph.r * 0.03 * K, -ph.r * 0.08 * K]]);
    }
    // 화면에: 가로를 꽉 채우고(사진 3:2 → 2:1) 머리 위를 조금 남겨 세로 위치를 정함
    // 화면에: 사진 전체가 보이게(세로 맞춤, 3:2 → 가운데 900 px), 양옆은 같은 사진을 크게 흐리게 깔아 채움
    const k = H / Hp, ox = (W - Wp * k) / 2;
    g.save(); g.fillStyle = '#d9dcdc'; g.fillRect(0, 0, W, H);
    const kb = W / Wp, bk = this.av + t + (v.mir ? 'm' : '');
    if (this._armBgKey !== bk) {   // 양옆 흐린 배경은 외형·검사마다 한 번만 만들어 둠(매 화면 흐리게 하면 한 장에 0.2초 걸려 동작이 멈칫했음)
      const bc = this._armBg || (this._armBg = document.createElement('canvas')); bc.width = W; bc.height = H;
      const y = bc.getContext('2d'); y.fillStyle = '#d9dcdc'; y.fillRect(0, 0, W, H); y.filter = 'blur(14px) brightness(0.96)'; y.drawImage(cv, 0, (H - Hp * kb) / 2, W, Hp * kb); y.filter = 'none';
      this._armBgKey = bk;
    }
    g.drawImage(this._armBg, 0, 0, W, H);
    g.translate(ox, 0); g.scale(k, k); if (v.mir) { g.translate(Wp, 0); g.scale(-1, 1); }
    g.drawImage(cv, 0, 0);
    for (const [cc, R, d] of warps) warpPatch(g, cv, cc, R, d);
    g.restore();
  };

  // ------------------------------------------------------------------ heel to shin 실사(tools/genai_scenes.py hts, 01-02)
  // 같은 구도(오른쪽 앞 비스듬히, 머리~발)에서 오른다리만 바꾼 5장: rest → lift → knee → mid → ankle. 단계마다 앞뒤 두 장을 고르고
  // 발뒤꿈치를 서로의 자리로 밀어 섞음(모핑). 실조 = 발뒤꿈치 둘레를 옆으로 밂. 왼쪽 검사는 좌우 반전. 사진이 없는 외형(미성년자)은 3D·코드 그대로
  P.setHtsPhotos = function (m) { this.htsPhotos = m || {}; this.htsIm = {}; };
  P.htsSet = function () {
    if (this.useLegs === false || this.task !== 'hts' || !this.htsPhotos || !this.pose || !this.pose.htsPh) return null;
    const d = this.htsPhotos[this.av]; if (!d || !d.marks || !d.marks.heel || !['rest', 'lift', 'knee', 'mid', 'ankle'].every(n => d.img[n])) return null;
    if (!this.htsIm[this.av]) { const I = this.htsIm[this.av] = {}; for (const n in d.img) { const im = new Image(); im.onload = () => this.draw(); im.src = d.img[n]; I[n] = im; } }
    const I = this.htsIm[this.av]; for (const n in I) if (!I[n].complete || !I[n].naturalWidth) return null;
    return { m: d.marks, I, mir: this.pose.htsPh.s === 'L' };
  };
  P.drawHtsPhoto = function (g, v) {
    const m = v.m, I = v.I, ph = this.pose.htsPh, Wp = m.W, Hp = m.H, K = m.ppm, R = 0.24 * K;   // 미는 범위: 발 둘레만(넓으면 진찰대 모서리가 휨)
    let cv = this._htsCv; if (!cv || cv.width !== Wp || cv.height !== Hp) { cv = this._htsCv = document.createElement('canvas'); cv.width = Wp; cv.height = Hp; }
    const c = cv.getContext('2d'), e = clamp(ph.e, 0, 1);
    let A, B, f;
    if (ph.st === 'up') [A, B, f] = e < 0.5 ? ['rest', 'lift', e * 2] : ['lift', 'knee', e * 2 - 1];
    else if (ph.st === 'slide') [A, B, f] = e < 0.5 ? ['knee', 'mid', e * 2] : ['mid', 'ankle', e * 2 - 1];
    else [A, B, f] = ['ankle', 'rest', e];                                   // 내릴 때는 정강이에서 떼어 바로 내려놓음
    f = ease(f);
    const hA = m.heel[A], hB = m.heel[B];
    const big = A === 'lift' || B === 'lift' || B === 'rest';                  // 다리를 크게 드는·내리는 구간: 밀지 않고 빨리 바꿈(밀면 발 조각이 남고, 오래 섞으면 다리가 둘로 보임)
    let dv = big ? [0, 0] : [hB[0] - hA[0], hB[1] - hA[1]]; const dl = Math.hypot(dv[0], dv[1]), lim = 0.7 * R; if (dl > lim) dv = [dv[0] * lim / dl, dv[1] * lim / dl];   // 너무 멀면 미는 양을 줄이고 섞기로
    c.clearRect(0, 0, Wp, Hp); c.drawImage(I[A], 0, 0, Wp, Hp); warpPatch(c, I[A], hA, R, [dv[0] * f, dv[1] * f]);
    const t2 = this._htsTmp || (this._htsTmp = document.createElement('canvas')); if (t2.width !== Wp || t2.height !== Hp) { t2.width = Wp; t2.height = Hp; }
    const x = t2.getContext('2d'); x.clearRect(0, 0, Wp, Hp); x.drawImage(I[B], 0, 0, Wp, Hp); warpPatch(x, I[B], hB, R, [-dv[0] * (1 - f), -dv[1] * (1 - f)]);
    // 다리를 크게 드는 구간(lift)은 빨리 바꿈 — 두 장이 겹쳐 보이는 시간을 줄임
    const a = big ? clamp((f - 0.46) / 0.08, 0, 1) : clamp((f - 0.3) / 0.4, 0, 1); if (a > 0) { c.globalAlpha = a; c.drawImage(t2, 0, 0); c.globalAlpha = 1; }
    const hc = [lerp(hA[0], hB[0], f), lerp(hA[1], hB[1], f)];
    // 화면: 사진 전체 세로 맞춤(가운데 900 px), 양옆은 흐린 같은 사진(팔 검사와 같음)
    const k = H / Hp, ox = (W - Wp * k) / 2, kb = W / Wp, bk = this.av + 'hts' + (v.mir ? 'm' : '');
    g.save(); g.fillStyle = '#d9dcdc'; g.fillRect(0, 0, W, H);
    if (this._htsBgKey !== bk) {
      const bc = this._htsBg || (this._htsBg = document.createElement('canvas')); bc.width = W; bc.height = H;
      const y = bc.getContext('2d'); y.fillStyle = '#d9dcdc'; y.fillRect(0, 0, W, H); y.filter = 'blur(14px) brightness(0.96)'; y.drawImage(I.rest, 0, (H - Hp * kb) / 2, W, Hp * kb); y.filter = 'none';
      this._htsBgKey = bk;
    }
    g.drawImage(this._htsBg, 0, 0, W, H);
    g.translate(ox, 0); g.scale(k, k); if (v.mir) { g.translate(Wp, 0); g.scale(-1, 1); }
    g.drawImage(cv, 0, 0);
    // 실조·떨림: 정강이 위에서 옆으로 벗어남(사진에서 오른쪽 = 환자 왼쪽 바깥). 비스듬히 본 만큼 줄임
    const dz = ph.st === 'slide' ? ph.dz : 0, dy = ph.dy || 0;
    warpPatch(g, cv, hc, 0.16 * K, [dz * K * 0.8, -dy * K]);
    g.restore();
  };

  P.project = function (x, y, z) {               // 세계 좌표(m) → 화면
    const Hh = AV[this.av].h, lg = this._lg;
    if (lg && lg.close) {
      if (lg.obl) { const h = x * lg.c + z * lg.s, dep = -x * lg.s + z * lg.c; return [lg.ox + h * lg.S, lg.oy - (y + dep * 0.3) * lg.S, lg.S]; }
      const sc = lg.S * (lg.X - lg.xk) / Math.max(lg.minD, lg.X - x); return [lg.ox + z * sc * lg.zk, lg.oy - (y - lg.Y) * sc, sc];
    }
    if (lg && !CLOSE[this.task]) {
      if (lg.side) return [600 + (x - lg.camX) * lg.S, lg.base - y * lg.S - z * lg.S * 0.08, lg.S];
      const sc = lg.F / Math.max(1.2, lg.D - (x - lg.camX));
      return [600 + z * sc * lg.zk, lg.cy + (lg.camH - y) * sc, sc];
    }
    if (CLOSE[this.task] && this.view !== 'side') {
      const c = this.frontCam(), sc = c.F / Hh * c.X / Math.max(0.15 * Hh, c.X - x);
      return [600 + z * sc, 230 - (y - c.Y) * sc, sc];
    }
    if (CLOSE[this.task]) {
      const hg = HANG[this.task], S = (hg ? 620 : 700) / Hh, f = this.camPhi(), c = Math.cos(f), s = Math.sin(f);   // 다리를 늘어뜨린 검사는 발밑까지 보이게
      const h = x * c + z * s, dep = -x * s + z * c;
      return [600 + (h - 0.12 * Hh * c) * S, (hg ? 530 : 578) - (y + dep * 0.3) * S, S];
    }
    if (this.view === 'side') {
      const S = 225;                                   // 1 m = 225 px (아이는 실제 키대로 작게)
      return [70 + x * S, 505 - y * S - z * S * 0.2, S];
    }
    const F = 760, d = Math.max(1.2, 7.0 - x), CAMH = 1.07; void Hh;       // 7 m 앞에서 출발해 다가옴. 카메라 높이 고정(실사 배경 원근과 맞춤)
    const sc = F / d;
    return [600 + z * sc, 225 + (CAMH - y) * sc, sc];
  };

  P.draw = function () {
    const g = this.g, dpr = this.c.width / W;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.task === 'babinski') { this.drawFoot(g); return; }
    const hts = this.htsSet();
    const arms = hts ? null : this.armSet();
    const legs = arms || hts ? null : this.legSet();
    this._lg = legs ? this.legCam(legs) : null;
    if (hts) this.drawHtsPhoto(g, hts); else if (arms) this.drawArmPhoto(g, arms); else {
    this.drawRoom(g);
    this.drawPrints(g);
    // 3D 환자(실사 모델): 걷기·서기 검사에서 켜져 있으면 2D 마네킹 대신. 그림자는 2D 로
    const close = CLOSE[this.task];
    const g3m = /_f$/.test(this.av) && this.g3f && this.g3f.ready ? this.g3f : this.g3;        // 여성 케이스는 여성 3D
    const g3 = !AV[this.av].child && this.use3D !== false && g3m && g3m.ready && (!close || G3_CLOSE[this.task]) && this.pose;
    if (legs && close) {
      const J = this.drawBody(g, this.pose, true);
      this.drawBody(g, this.pose, false, 'pre');
      this.drawSitLegs(g, legs, J);
      this.drawBody(g, this.pose, false, 'post');
    } else if (legs) {
      const J = this.drawBody(g, this.pose, true), pv = this.pose.pelvis, W3 = (q) => this.project(pv.x + q[0], 0, q[2]);
      g.fillStyle = 'rgba(60,50,40,0.22)';
      for (const s of ['L', 'R']) { const a = W3(J.legs[s].ankle), t = W3(J.legs[s].toe), lift = clamp(1 - Math.min(J.legs[s].heel[1], J.legs[s].toe[1]) * 5, 0.25, 1); g.globalAlpha = lift; g.beginPath(); g.ellipse((a[0] + t[0]) / 2, Math.max(a[1], t[1]) + 2, this.view === 'side' ? 118 : 62 * a[2] / this._lg.sc0, 10, 0, 0, 7); g.fill(); }
      g.globalAlpha = 1;
      this.drawLegs(g, legs, J);
    } else if (g3) {
      const J = this.drawBody(g, this.pose, true), pv = this.pose.pelvis, sh = this.project(pv.x, 0, pv.z), Hh = this.pose.H;
      if (!close) { g.fillStyle = 'rgba(60,50,40,0.2)'; g.beginPath(); g.ellipse(sh[0], this.view === 'side' ? 507 : sh[1] + 2, 0.22 * Hh * sh[2], 0.03 * Hh * sh[2] + 3, 0, 0, 7); g.fill(); }
      if (close) this.drawBody(g, this.pose, false, 'pre');    // 발목반사 망치는 다리 뒤(아킬레스건) → 3D 환자보다 먼저
      const cv = g3m.render(J, this.view, Hh, AV[this.av].hair, close ? this.closeCam() : null);
      if (cv) g.drawImage(cv, 0, 0, W, H);
      if (close) this.drawBody(g, this.pose, false, 'post');   // 검사자 손가락·손·망치는 3D 환자 위에 2D 로
    } else this.drawBody(g, this.pose);
    }
    if (this.hud) {
      g.font = '600 15px "IBM Plex Sans KR", sans-serif'; const w = g.measureText(this.hud).width + 24;
      g.fillStyle = 'rgba(15,20,22,0.78)'; g.beginPath(); g.roundRect(14, 14, w, 32, 8); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(this.hud, 26, 30);
    }
    g.font = '12px "IBM Plex Sans KR", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = 'rgba(40,50,55,0.75)'; g.textAlign = 'right'; g.fillText(arms || hts ? ((arms || hts).mir ? '왼쪽 앞에서 비스듬히 봄' : '오른쪽 앞에서 비스듬히 봄') : this.view === 'side' ? (CLOSE[this.task] ? '오른쪽 앞에서 비스듬히 봄' : '옆에서 봄 · 환자 오른쪽이 보임') : '앞에서 봄 · 환자 오른쪽 = 화면 왼쪽', W - 14, 22);
    if (arms || legs || hts || (this.useBg !== false && this.bgImg && this.bgImg[this.bgKey()])) {
      const tag = arms || legs || hts ? 'AI 생성 이미지' : 'AI 생성 배경';
      g.font = '11px "IBM Plex Sans KR", sans-serif'; g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.85)';
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3; g.strokeText(tag, 12, H - 10); g.fillText(tag, 12, H - 10);
    }
    if (this.fade > 0) { g.fillStyle = `rgba(233,238,236,${this.fade})`; g.fillRect(0, 0, W, H); }
  };

  // 실사 배경(ChatGPT, tools/genai_gait.py): 시점별 Image. 있으면 방은 사진, 진찰대·줄자·노란 선·발자국은 코드로 위에 그림
  P.setBackgrounds = function (m) { this.bgImg = m || {}; };
  P.bgKey = function () { return (CLOSE[this.task] ? 'close_' : 'hall_') + (this.view === 'side' ? 'side' : 'front'); };
  P.drawBg = function (g) {
    const im = this.useBg !== false && this.bgImg && this.bgImg[this.bgKey()];
    if (!im || !im.complete || !im.naturalWidth) return false;
    const lg = this._lg;
    if (lg && !CLOSE[this.task]) {
      if (lg.side) {               // 옆: 사진을 다리 배율로 키워 바닥 높이를 맞추고, 환자를 따라 흘러감(좌우 반전으로 이어 붙임)
        const k = lg.S / 225, w = W * k, h = H * k, y0 = lg.base - 16 - 505 * k, ofs = lg.camX * lg.S;
        let i = Math.floor((ofs - 600) / w), x = i * w - ofs + 600;
        for (; x < W; i++, x += w) { g.save(); if (i % 2) { g.translate(x + w, y0); g.scale(-1, 1); g.drawImage(im, 0, 0, w, h); } else g.drawImage(im, x, y0, w, h); g.restore(); }
      } else {                     // 앞: 소실점이 다리 카메라의 눈높이에 오게
        const k = lg.k, kk = k * (1 + 0.03 * Math.sin(lg.camX * 1.5));
        g.drawImage(im, 600 - 600 * kk, lg.cy - 225 * kk, W * kk, H * kk);
      }
      return true;
    }
    g.drawImage(im, 0, 0, W, H);
    return true;
  };
  P.drawRoom = function (g) {
    const photo = this.drawBg(g);
    if (CLOSE[this.task]) {
      const Hh = AV[this.av].h, seat = this.seatH(), top = seat - 0.045 * Hh;
      const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((q, i) => { const r = this.project(q[0], q[1], q[2]); i ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1]); }); g.closePath(); g.fill(); };
      if (!photo) {
        const gw = g.createLinearGradient(0, 0, 0, H); gw.addColorStop(0, '#e6ebe9'); gw.addColorStop(1, '#d3dad8');
        g.fillStyle = gw; g.fillRect(0, 0, W, H);
        const fx = this.view === 'side' ? 3 : 0.75 * Hh;                                                 // 원근(앞)일 때 카메라 뒤는 그리지 않음
        poly([[-3, 0, -3], [fx, 0, -3], [fx, 0, 3], [-3, 0, 3]], '#cbc2b4');                                 // 바닥
      }
      if (this.noBed || (this._lg && this._lg.close && this.bedPhoto)) return;                          // 실사 배경 기준 그림용 / 앉은 다리: 진찰대까지 사진
      // 진찰대: 그림자 · 다리 · 몸체 · 매트리스(흰 시트)
      const x0 = -0.3 * Hh, x1 = 0.16 * Hh, z0 = -0.24 * Hh, z1 = 0.24 * Hh, mt = 0.05 * Hh, bt = top - mt;
      poly([[x0 - 0.03 * Hh, 0, z0 - 0.03 * Hh], [x1 + 0.06 * Hh, 0, z0 - 0.03 * Hh], [x1 + 0.06 * Hh, 0, z1 + 0.03 * Hh], [x0 - 0.03 * Hh, 0, z1 + 0.03 * Hh]], 'rgba(40,35,30,0.18)');
      poly([[x1, 0.04 * Hh, z0], [x1, bt, z0], [x1, bt, z1], [x1, 0.04 * Hh, z1]], '#7d8f95');
      if (this.view === 'side') poly([[x0, 0.04 * Hh, z0], [x1, 0.04 * Hh, z0], [x1, bt, z0], [x0, bt, z0]], '#98aaaf');
      for (const z of [z0 + 0.02 * Hh, z1 - 0.02 * Hh]) poly([[x1 - 0.03 * Hh, 0, z], [x1 - 0.01 * Hh, 0, z], [x1 - 0.01 * Hh, 0.04 * Hh, z], [x1 - 0.03 * Hh, 0.04 * Hh, z]], '#5d6b70');
      poly([[x1, bt, z0], [x1, top, z0], [x1, top, z1], [x1, bt, z1]], '#dfe6e8');                         // 매트리스 앞면
      if (this.view === 'side') poly([[x0, bt, z0], [x1, bt, z0], [x1, top, z0], [x0, top, z0]], '#d3dcdf');
      poly([[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1]], '#f4f7f7');                      // 윗면(시트)
      return;
    }
    if (this.view === 'side') {
      if (!photo) {
        const fy = this._lg ? this._lg.base - 16 : 505;                                     // 바닥 높이(다리 카메라는 더 아래)
        const gw = g.createLinearGradient(0, 0, 0, fy); gw.addColorStop(0, '#e6ebe9'); gw.addColorStop(1, '#d5dcda');
        g.fillStyle = gw; g.fillRect(0, 0, W, fy);
        if (!this._lg) { g.fillStyle = '#c3ccc9'; g.fillRect(0, 300, W, 8); }               // 손잡이
        g.fillStyle = '#b7c1be'; g.fillRect(0, fy - 17, W, 17);                             // 걸레받이
        const gf = g.createLinearGradient(0, fy, 0, H); gf.addColorStop(0, '#cfc6b8'); gf.addColorStop(1, '#bdb3a4');
        g.fillStyle = gf; g.fillRect(0, fy, W, H - fy);
      }
      if (this.noBed) return;
      // 바닥 줄자(0.5 m 눈금)
      g.strokeStyle = 'rgba(70,60,50,0.45)'; g.lineWidth = 1; g.fillStyle = 'rgba(70,60,50,0.6)'; g.font = '11px "IBM Plex Mono", monospace'; g.textAlign = 'center';
      g.beginPath(); g.moveTo(0, 560.5); g.lineTo(W, 560.5); g.stroke();
      for (let m = 0; m <= (this._lg ? 10 : 5.5); m += 0.5) { const [x] = this.project(m, 0, 0); g.beginPath(); g.moveTo(x + 0.5, 553); g.lineTo(x + 0.5, m % 1 ? 560 : 567); g.stroke(); if (!(m % 1)) g.fillText(m + ' m', x, 580); }
      return;
    }
    // 복도: 뒷벽(16 m 앞) · 양쪽 벽 · 바닥 타일 · 가운데 테이프. x = 7 - 거리
    const X = (d) => 7 - d, WZ = 1.7, CH = 2.7, FAR = 16, NEAR = 1.25;
    const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((q, i) => { const r = this.project(q[0], q[1], q[2]); i ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1]); }); g.closePath(); g.fill(); };
    const line = (a, b) => { const r1 = this.project(...a), r2 = this.project(...b); g.beginPath(); g.moveTo(r1[0], r1[1]); g.lineTo(r2[0], r2[1]); g.stroke(); };
    if (photo) {      // 사진 위에는 가운데 노란 선만
      if (!this.noBed) { g.strokeStyle = 'rgba(235,195,60,0.9)'; g.lineWidth = 3; line([X(FAR), 0, 0], [X(NEAR), 0, 0]); }
      return;
    }
    g.fillStyle = '#dfe5e3'; g.fillRect(0, 0, W, H);
    poly([[X(FAR), 0, -WZ], [X(FAR), 0, WZ], [X(NEAR), 0, WZ], [X(NEAR), 0, -WZ]], '#cbc2b4');               // 바닥
    poly([[X(FAR), 0, -WZ], [X(NEAR), 0, -WZ], [X(NEAR), CH, -WZ], [X(FAR), CH, -WZ]], '#d3dad8');          // 오른쪽 벽(화면 왼쪽)
    poly([[X(FAR), 0, WZ], [X(NEAR), 0, WZ], [X(NEAR), CH, WZ], [X(FAR), CH, WZ]], '#d3dad8');
    poly([[X(FAR), CH, -WZ], [X(FAR), CH, WZ], [X(NEAR), CH, WZ], [X(NEAR), CH, -WZ]], '#eef1f0');          // 천장
    poly([[X(FAR), 0, -WZ], [X(FAR), 0, WZ], [X(FAR), CH, WZ], [X(FAR), CH, -WZ]], '#e7ecea');              // 뒷벽
    g.strokeStyle = 'rgba(90,80,70,0.18)'; g.lineWidth = 1;
    for (let z = -WZ; z <= WZ + 1e-6; z += WZ / 3) line([X(FAR), 0, z], [X(NEAR), 0, z]);
    for (let d = 2; d <= FAR; d += 1) line([X(d), 0, -WZ], [X(d), 0, WZ]);
    for (const z of [-WZ, WZ]) { g.strokeStyle = 'rgba(150,160,158,0.8)'; g.lineWidth = 3; line([X(FAR), 0.9, z], [X(NEAR), 0.9, z]); g.lineWidth = 1; }   // 손잡이
    if (!this.noBed) { g.strokeStyle = 'rgba(225,190,80,0.85)'; g.lineWidth = 2; line([X(FAR), 0, 0], [X(NEAR), 0, 0]); }
  };

  P.drawPrints = function (g) {
    if (CLOSE[this.task] || (this._lg && !this._lg.side)) return;              // 다리 카메라 앞모습: 발자국은 안 그림
    for (const f of this.prints) {
      const age = clamp((this.t - f.t) / 9, 0, 1), al = 0.42 * (1 - age);
      if (al <= 0.01) continue;
      const a = this.project(f.x - f.len / 2, 0, f.z), b = this.project(f.x + f.len / 2, 0, f.z + (f.out ? (f.s === 'R' ? -0.05 : 0.05) : 0));
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      g.save(); g.translate(cx, cy);
      g.fillStyle = `rgba(80,62,48,${al})`;
      if (this.view === 'side') { g.beginPath(); g.ellipse(0, 3, Math.abs(b[0] - a[0]) / 2, 3, 0, 0, 7); g.fill(); }
      else { const sc = a[2] / 760; g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2 + Math.PI / 2); g.beginPath(); g.ellipse(0, 0, 0.045 * a[2], Math.max(2, Math.abs(b[1] - a[1]) / 2), 0, 0, 7); g.fill(); void sc; }
      g.restore();
    }
  };

  // 몸 그리기: 관절 위치를 세계 좌표로 바꿔 투영하고, 먼 쪽부터
  // jointsOnly: 그리지 않고 관절 위치만 돌려줌(3D 환자 gait-3d.js 가 씀). x 는 골반 기준(+pv.x 해야 세계 좌표)
  P.drawBody = function (g, o, jointsOnly, overlay) {     // overlay = 3D 환자 위에 검사자 손·망치만
    if (!o) return;
    const A = AV[this.av], Hh = o.H, L = o.L, pv = o.pelvis, side = this.view === 'side';
    const skin = A.skin, sk = (k) => `rgb(${skin[0] * k | 0},${skin[1] * k | 0},${skin[2] * k | 0})`;
    const W3 = (x, y, z) => this.project(pv.x + x, y, z);
    const tilt = pv.tilt * D2R;
    // 골반 좌우 기울기: 엉덩관절 높이가 좌우로 다름
    // 골반 좌우 기울기(tilt +: 오른쪽 엉덩이가 내려감)
    const hipP = (s) => { const z = o.legs[s].hipZ; return [0, pv.y + (s === 'R' ? -1 : 1) * Math.sin(tilt) * Math.abs(z), pv.z + z]; };
    const leg = (s) => {
      const c = o.chains[s], l = o.legs[s], h = hipP(s), fs = (o.footShift && o.footShift[s]) || 0;
      const fz = l.lat + (o.standing ? 0 : pv.z * 0.15);
      const kz = lerp(h[2], fz, 0.5);
      let knee = [c.knee[0], h[1] + c.knee[1], kz];
      if (l.roll) {   // 다리 바깥돌림(엉덩관절 → 발목 축으로 무릎을 바깥쪽으로 돌림, 뼈 길이 그대로): heel to shin 에서 '4'자로 다리를 꼬는 모양
        const an = [c.ankle[0] + fs, h[1] + c.ankle[1], fz], ax = norm([an[0] - h[0], an[1] - h[1], an[2] - h[2]]), v = [knee[0] - h[0], knee[1] - h[1], knee[2] - h[2]];
        const rot = (th) => { const cs = Math.cos(th), sn = Math.sin(th), d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2], cr = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]];
          return [0, 1, 2].map(i => h[i] + v[i] * cs + cr[i] * sn + ax[i] * d * (1 - cs)); };
        const a = rot(l.roll), b = rot(-l.roll), out = s === 'R' ? -1 : 1;
        knee = (a[2] - b[2]) * out > 0 ? a : b;
      }
      return { hip: h, knee, ankle: [c.ankle[0] + fs, h[1] + c.ankle[1], fz], heel: [c.heel[0] + fs, h[1] + c.heel[1], fz], toe: [c.toe[0] + fs, h[1] + c.toe[1], fz + (l.outToe ? (s === 'R' ? -1 : 1) * 0.04 : 0)] };
    };
    const legs = { R: leg('R'), L: leg('L') };
    // 몸통: 골반 위로 앞·옆 기울기
    const tf = o.trunk.fwd * D2R, tl = o.trunk.lat * D2R, TL = 0.29 * Hh, NK = 0.045 * Hh, HR = (A.child ? 0.078 : 0.064) * Hh;
    const up = [Math.sin(tf), Math.cos(tf) * Math.cos(tl), Math.sin(tl)];
    const hipC = [0, pv.y, pv.z];
    const shC = [hipC[0] + up[0] * TL, hipC[1] + up[1] * TL, hipC[2] + up[2] * TL];
    const SHW = (A.child ? 0.11 : 0.125) * Hh;
    const shoulder = (s) => [shC[0], shC[1] - (s === 'R' ? 1 : -1) * Math.sin(tl) * SHW * 0.3, shC[2] + (s === 'R' ? -1 : 1) * SHW];
    const hd = (o.trunk.head) * D2R + tf * 0.4, hl = o.trunk.headLat * D2R + tl;
    const neckTop = [shC[0] + up[0] * NK, shC[1] + up[1] * NK, shC[2] + up[2] * NK];
    const headC = [neckTop[0] + Math.sin(hd) * HR * 0.9, neckTop[1] + Math.cos(hd) * HR * 1.05, neckTop[2] + Math.sin(hl) * HR * 0.8];
    const nose = [headC[0] + HR * 1.05, headC[1] - HR * 0.12, headC[2]];
    const arm = (s) => {
      const a = o.legs[s].arm, S0 = shoulder(s), sg = s === 'R' ? -1 : 1, UA = 0.186 * Hh, FA = 0.146 * Hh, HD = 0.07 * Hh;
      if (a.tgt) {                // 손끝을 목표로(코 비중 a.nose 만큼 코 쪽으로)
        let T = a.tgt.slice();
        if (a.nose) T = [lerp(T[0], nose[0] + 0.012 * Hh, a.nose), lerp(T[1], nose[1], a.nose), lerp(T[2], nose[2], a.nose)];
        if (a.nose != null) { const m = Math.sin(Math.PI * clamp(a.nose, 0, 1)); T[0] += m * 0.05 * Hh; T[1] -= m * 0.03 * Hh; }   // 가운데에서 조금 앞으로 돌아감
        if (a.err) T = add(T, a.err);
        const r = ik3(S0, [T[0], T[1], T[2]], UA, FA + HD, a.pole || [-0.5, -1, sg * 0.6]);
        return { S: S0, E: r.E, Wr: add(r.E, mul(sub(r.T, r.E), FA / (FA + HD))), Hn: r.T };
      }
      const sh = a.sh * D2R, ab = a.abd * D2R, el = a.el * D2R;
      const ud = [Math.sin(sh) * Math.cos(ab), -Math.cos(sh) * Math.cos(ab), sg * Math.sin(ab)];
      const E = [S0[0] + ud[0] * UA, S0[1] + ud[1] * UA, S0[2] + ud[2] * UA];
      const fa = sh + el, fd = [Math.sin(fa) * Math.cos(ab * 0.6), -Math.cos(fa) * Math.cos(ab * 0.6), sg * Math.sin(ab * 0.6) - (o.legs[s].arm.el > 60 ? sg * 0.5 : 0)];
      const n = Math.hypot(...fd); const Wr = [E[0] + fd[0] / n * FA, E[1] + fd[1] / n * FA, E[2] + fd[2] / n * FA];
      return { S: S0, E, Wr, Hn: [Wr[0] + fd[0] / n * HD, Wr[1] + fd[1] / n * HD, Wr[2] + fd[2] / n * HD] };
    };
    const arms = { R: arm('R'), L: arm('L') };
    if (jointsOnly) {
      let floor = Infinity; for (const s of ['R', 'L']) floor = Math.min(floor, legs[s].heel[1], legs[s].toe[1]);
      return { legs, arms, shC, neckTop, headC, pv, L, floor, arm: { R: o.legs.R.arm, L: o.legs.L.arm }, nose };
    }
    const PJ = (p3) => W3(p3[0], p3[1], p3[2]);
    const cap = (a, b, w, col, outline) => {   // 둥근 막대(팔다리)
      const A2 = PJ(a), B2 = PJ(b), sc = (A2[2] + B2[2]) / 2;
      g.lineCap = 'round';
      if (outline !== false) { g.strokeStyle = 'rgba(40,28,22,0.35)'; g.lineWidth = w * sc + 2; g.beginPath(); g.moveTo(A2[0], A2[1]); g.lineTo(B2[0], B2[1]); g.stroke(); }
      g.strokeStyle = col; g.lineWidth = w * sc; g.beginPath(); g.moveTo(A2[0], A2[1]); g.lineTo(B2[0], B2[1]); g.stroke();
      if (outline !== false && w * sc > 5) {      // 위쪽 하이라이트: 납작해 보이지 않게(실사 배경 위에서)
        const o = w * sc * 0.2; g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = w * sc * 0.3;
        g.beginPath(); g.moveTo(A2[0] - o * 0.4, A2[1] - o); g.lineTo(B2[0] - o * 0.4, B2[1] - o); g.stroke();
      }
    };
    const drawLeg = (s, dim) => {
      const l = legs[s], k = dim ? 0.86 : 1;
      cap(l.knee, l.ankle, 0.062 * Hh, sk(k));
      // 발: 뒤꿈치~발끝 다각형
      const he = PJ(l.heel), to = PJ(l.toe), an = PJ(l.ankle), sc = an[2];
      g.fillStyle = sk(k * 0.97); g.strokeStyle = 'rgba(40,28,22,0.4)'; g.lineWidth = 1;
      g.beginPath();
      if (side) { g.moveTo(he[0], he[1]); g.lineTo(to[0], to[1]); g.lineTo(to[0] - (to[0] - an[0]) * 0.35, to[1] - 0.035 * Hh * sc); g.lineTo(an[0] - 0.02 * Hh * sc, an[1]); }
      else { const w = 0.042 * Hh * sc, cy = Math.max(he[1], to[1]) - w * 0.3; g.ellipse((he[0] + to[0]) / 2, cy, w, w * 0.42 + Math.abs(to[1] - he[1]) * 0.35, 0, 0, 7); }   // 앞에서 본 발: 납작하게
      g.closePath(); g.fill(); g.stroke();
      cap(l.hip, l.knee, 0.085 * Hh, sk(k));
      // 반바지(넓적다리 윗부분)
      const mid = [lerp(l.hip[0], l.knee[0], 0.34), lerp(l.hip[1], l.knee[1], 0.34), lerp(l.hip[2], l.knee[2], 0.34)];
      cap(l.hip, mid, 0.094 * Hh, dim ? '#6d90c2' : SHORTS, false);
      // 쿵쿵 걸음: 발이 닿을 때 먼지 표시
      if (this.lastStamp && this.lastStamp.s === s && this.t - this.lastStamp.t < 0.25) {
        g.strokeStyle = `rgba(120,100,80,${0.6 - (this.t - this.lastStamp.t) * 2})`; g.lineWidth = 1.5;
        for (const d of [-1, 1]) { g.beginPath(); g.moveTo(he[0] + d * 8, he[1] + 2); g.lineTo(he[0] + d * 18, he[1] - 4); g.stroke(); }
      }
    };
    const drawHand = (Wr, Hn, rot, k) => {
      const f = norm(sub(Hn, Wr));
      let w0 = cross(f, [0, 1, 0]); if (Math.hypot(...w0) < 0.2) w0 = [0, 0, 1]; w0 = norm(w0);
      const fw = cross(f, w0), w = add(mul(w0, Math.cos(rot)), mul(fw, Math.sin(rot)));
      const palm = dot(cross(f, w), this.camDir(lerp3(Wr, Hn, 0.5))) > 0, hw = 0.027 * Hh, tip = add(Hn, mul(f, 0.012 * Hh));
      cap(Wr, tip, 0.024 * Hh, sk(k * 0.95));                                  // 옆으로 서도 손이 사라지지 않게
      const q = [add(Wr, mul(w, hw * 0.75)), add(tip, mul(w, hw)), add(tip, mul(w, -hw)), add(Wr, mul(w, -hw * 0.75))].map(PJ);
      g.fillStyle = palm ? `rgb(${Math.min(255, skin[0] * k * 1.04 + 8) | 0},${skin[1] * k * 0.93 | 0},${skin[2] * k * 0.95 | 0})` : sk(k);
      g.strokeStyle = 'rgba(40,28,22,0.45)'; g.lineWidth = 1; g.lineJoin = 'round';
      g.beginPath(); q.forEach((r, i) => i ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1])); g.closePath(); g.fill(); g.stroke();
      if (palm) {                                                              // 손바닥 주름
        const c1 = PJ(add(lerp3(Wr, tip, 0.45), mul(w, hw * 0.5))), c2 = PJ(add(lerp3(Wr, tip, 0.6), mul(w, -hw * 0.5)));
        g.strokeStyle = 'rgba(150,80,70,0.35)'; g.beginPath(); g.moveTo(c1[0], c1[1]); g.lineTo(c2[0], c2[1]); g.stroke();
      }
    };
    const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
    const drawArm = (s, dim) => {
      const a = arms[s], k = dim ? 0.86 : 1, rot = o.legs[s].arm.rot;
      cap(a.E, a.Wr, 0.042 * Hh, sk(k));
      if (rot != null) drawHand(a.Wr, a.Hn, rot, k); else cap(a.Wr, a.Hn, 0.046 * Hh, sk(k * 0.98));
      cap(a.S, a.E, 0.052 * Hh, sk(k));
      const mid = [lerp(a.S[0], a.E[0], 0.5), lerp(a.S[1], a.E[1], 0.5), lerp(a.S[2], a.E[2], 0.5)];
      cap(a.S, mid, 0.064 * Hh, dim ? GOWN_D : GOWN, false);   // 소매
    };
    const drawTrunk = () => {
      const hw = (A.child ? 0.1 : 0.115) * Hh, dp = 0.075 * Hh;
      const pts = side
        ? [[-dp * 0.9, 0, 0], [dp * 0.95, 0, 0], [shC[0] + dp * 0.8, shC[1], 0], [shC[0] - dp * 0.9, shC[1] - 0.01 * Hh, 0]]
        : [[0, 0, -hw], [0, 0, hw], [shC[0], shC[1], shC[2] + SHW * 1.05], [shC[0], shC[1], shC[2] - SHW * 1.05]];
      const P2 = pts.map((q, i) => side ? PJ([q[0] + (i < 2 ? 0 : 0), i < 2 ? pv.y + q[1] - 0.02 * Hh : q[1], pv.z]) : PJ([q[0], i < 2 ? pv.y - 0.03 * Hh : q[1], i < 2 ? pv.z + q[2] : q[2]]));
      g.fillStyle = GOWN; g.strokeStyle = 'rgba(40,60,90,0.45)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(P2[0][0], P2[0][1]);
      for (let i = 1; i < 4; i++) g.lineTo(P2[i][0], P2[i][1]);
      g.closePath(); g.fill(); g.stroke();
      // 반바지 허리
      const w1 = PJ(side ? [-dp, pv.y - 0.03 * Hh, pv.z] : [0, pv.y - 0.03 * Hh, pv.z - hw]), w2 = PJ(side ? [dp, pv.y - 0.03 * Hh, pv.z] : [0, pv.y - 0.03 * Hh, pv.z + hw]);
      const w3 = PJ(side ? [dp, pv.y - 0.09 * Hh, pv.z] : [0, pv.y - 0.1 * Hh, pv.z + hw]), w4 = PJ(side ? [-dp, pv.y - 0.09 * Hh, pv.z] : [0, pv.y - 0.1 * Hh, pv.z - hw]);
      g.fillStyle = SHORTS; g.beginPath(); g.moveTo(w1[0], w1[1]); g.lineTo(w2[0], w2[1]); g.lineTo(w3[0], w3[1]); g.lineTo(w4[0], w4[1]); g.closePath(); g.fill();
      cap(shC, neckTop, 0.05 * Hh, sk(0.97), false);
    };
    const drawHead = () => {
      const c = PJ(headC), r = HR * c[2];
      g.fillStyle = sk(1); g.strokeStyle = 'rgba(40,28,22,0.4)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(c[0], c[1], r * 0.92, r * 1.08, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = A.hair;
      if (side) {           // 옆얼굴: 오른쪽을 봄
        const hd2 = o.trunk.head * D2R;
        g.beginPath(); g.ellipse(c[0] - r * 0.12, c[1] - r * 0.3, r * 0.95, r * 0.82, 0, Math.PI * 0.95, Math.PI * 2.08); g.fill();
        if (A.long) { g.beginPath(); g.ellipse(c[0] - r * 0.75, c[1] + r * 0.05, r * 0.35, r * 0.55, 0, 0, 7); g.fill(); }
        g.fillStyle = sk(0.93); g.beginPath(); g.moveTo(c[0] + r * 0.86, c[1] - r * 0.05 + hd2 * r * 0.4); g.lineTo(c[0] + r * 1.08, c[1] + r * 0.18 + hd2 * r * 0.4); g.lineTo(c[0] + r * 0.86, c[1] + r * 0.28 + hd2 * r * 0.4); g.fill();
        g.fillStyle = '#2a1e18';
        if (o.eyes) { g.beginPath(); g.arc(c[0] + r * 0.6, c[1] - r * 0.08 + hd2 * r * 0.4, Math.max(1.2, r * 0.07), 0, 7); g.fill(); }
        else { g.strokeStyle = '#2a1e18'; g.lineWidth = Math.max(1, r * 0.05); g.beginPath(); g.moveTo(c[0] + r * 0.5, c[1] - r * 0.06 + hd2 * r * 0.4); g.lineTo(c[0] + r * 0.7, c[1] - r * 0.04 + hd2 * r * 0.4); g.stroke(); }
        g.fillStyle = sk(0.88); g.beginPath(); g.ellipse(c[0] - r * 0.1, c[1] + r * 0.05, r * 0.14, r * 0.2, 0, 0, 7); g.fill();
      } else {
        g.beginPath(); g.ellipse(c[0], c[1] - r * 0.42, r * 0.97, r * 0.7, 0, Math.PI * 1.02, Math.PI * 1.98); g.fill();
        g.beginPath(); g.ellipse(c[0], c[1] - r * 0.55, r * 0.9, r * 0.5, 0, 0, Math.PI, true); g.fill();
        if (A.long) { g.beginPath(); g.ellipse(c[0] - r * 0.9, c[1] + r * 0.1, r * 0.22, r * 0.6, 0, 0, 7); g.ellipse(c[0] + r * 0.9, c[1] + r * 0.1, r * 0.22, r * 0.6, 0, 0, 7); g.fill(); }
        g.fillStyle = '#2a1e18'; g.strokeStyle = '#2a1e18'; g.lineWidth = Math.max(1, r * 0.05);
        for (const d of [-1, 1]) {
          if (o.eyes) { g.beginPath(); g.arc(c[0] + d * r * 0.36, c[1] - r * 0.02 + o.trunk.head * 0.01 * r, Math.max(1.2, r * 0.075), 0, 7); g.fill(); }
          else { g.beginPath(); g.moveTo(c[0] + d * r * 0.24, c[1]); g.lineTo(c[0] + d * r * 0.48, c[1]); g.stroke(); }
        }
        g.beginPath(); g.moveTo(c[0] - r * 0.18, c[1] + r * 0.48); g.lineTo(c[0] + r * 0.18, c[1] + r * 0.48); g.stroke();
      }
    };
    // 그림자
    if (CLOSE[this.task]) {
      if (o.exam && o.exam.fp && overlay !== 'pre') {  // 검사자 손(흰 가운 소매)
        const f = o.exam.fp, fr = !side;          // 앞에서 볼 때는 검사자 팔이 화면 오른쪽 옆에서 들어옴
        const el = add(f, fr ? [0.05 * Hh, -0.1 * Hh, 0.22 * Hh] : [0.2 * Hh, -0.1 * Hh, 0.04 * Hh]), sl = add(el, fr ? [0.03 * Hh, -0.05 * Hh, 0.12 * Hh] : [0.12 * Hh, -0.05 * Hh, 0.02 * Hh]);
        cap(sl, el, 0.07 * Hh, '#f3f5f6'); cap(el, add(f, [0.03 * Hh, -0.01 * Hh, 0]), 0.045 * Hh, '#e2b996');
        cap(add(f, [0.03 * Hh, -0.01 * Hh, 0]), f, 0.016 * Hh, '#e2b996');
      }
      const UP = [0, 1, 0];
      const drawHammer = () => {          // 반사망치(Taylor): 손잡이 + 삼각 고무 머리. s: 0 = 들어 올림, 1 = 힘줄에 닿음
        const hm = o.hammer; if (!hm) return;
        const a = arms[hm.side], l = legs[hm.side];
        const T = { kn: add(l.knee, [0.03 * Hh, -0.045 * Hh, 0]), an: add(l.ankle, [-0.03 * Hh, 0.035 * Hh, 0]),
          bi: add(lerp3(a.E, a.Wr, 0.12), [0, 0.03 * Hh, 0]), br: add(lerp3(a.E, a.Wr, 0.72), [0, 0.03 * Hh, 0]) }[hm.at];
        const d = norm({ kn: [1, 0.25, 0], an: [-1, 0.3, 0], bi: [0.8, 1, 0], br: [0.8, 1, 0] }[hm.at]);
        if (hm.at === 'bi') cap(add(T, [0.07 * Hh, 0.01 * Hh, 0.02 * Hh]), T, 0.03 * Hh, '#e2b996');   // 검사자 엄지를 힘줄 위에 대고 그 위를 침
        const head = add(add(T, mul(d, 0.02 * Hh + 0.13 * Hh * (1 - hm.s))), mul(UP, 0.06 * Hh * (1 - hm.s)));
        const hd = norm(add(d, mul(UP, 0.6))), end = add(head, mul(hd, 0.2 * Hh)), cr = norm(cross(hd, [0, 0, 1]));
        cap(head, end, 0.012 * Hh, '#9aa3a8'); cap(end, add(end, mul(hd, 0.06 * Hh)), 0.04 * Hh, '#e2b996');
        cap(add(head, mul(cr, -0.025 * Hh)), add(head, mul(cr, 0.025 * Hh)), 0.03 * Hh, '#b23a32');
      };
      const drawExamHand = () => {        // 검사자 손: 발바닥 앞쪽을 받쳐 발등 쪽으로 밂
        if (!o.exam || !o.exam.foot) return;
        const l = legs[o.exam.foot], ball = lerp3(l.heel, l.toe, 0.75), under = add(ball, [0.01 * Hh, -0.025 * Hh, 0]);
        cap(add(under, [0.16 * Hh, -0.06 * Hh, 0.02 * Hh]), under, 0.05 * Hh, '#e2b996');
        cap(add(under, [0.3 * Hh, -0.1 * Hh, 0.03 * Hh]), add(under, [0.16 * Hh, -0.06 * Hh, 0.02 * Hh]), 0.07 * Hh, '#f3f5f6');
      };
      const behind0 = o.hammer && o.hammer.at === 'an';
      if (overlay === 'pre') { if (behind0) drawHammer(); return; }
      if (overlay) { drawExamHand(); if (!behind0) drawHammer(); return; }
      const byDepth = (a, b) => this.depth(legs[b].ankle) - this.depth(legs[a].ankle);
      const lo = ['R', 'L'].sort(byDepth);
      const behind = o.hammer && o.hammer.at === 'an';      // 발목반사는 아킬레스건(뒤)을 치므로 망치를 다리보다 먼저
      if (side) { drawArm('L', true); drawTrunk(); drawHead(); if (behind) drawHammer(); lo.forEach((s) => drawLeg(s, s === 'L')); drawArm('R', false); }
      else { if (behind) drawHammer(); lo.forEach((s) => drawLeg(s, false)); drawTrunk(); drawHead(); drawArm('R', false); drawArm('L', false); }
      drawExamHand(); if (!behind) drawHammer();
      return;
    }
    const sh0 = PJ([0, 0, pv.z]);
    g.fillStyle = 'rgba(60,50,40,0.18)'; g.beginPath(); g.ellipse(sh0[0], side ? 507 : sh0[1] + 2, 0.22 * Hh * sh0[2], 0.03 * Hh * sh0[2] + 3, 0, 0, 7); g.fill();
    if (side) {              // 왼쪽(먼 쪽) → 몸통 → 오른쪽(가까운 쪽)
      drawArm('L', true); drawLeg('L', true); drawTrunk(); drawHead(); drawLeg('R', false); drawArm('R', false);
    } else {                 // 앞: 다리(더 앞에 있는 다리를 나중에) → 몸통 → 머리 → 팔
      const order = legs.R.ankle[0] > legs.L.ankle[0] ? ['L', 'R'] : ['R', 'L'];
      drawLeg(order[0], false); drawLeg(order[1], false); drawTrunk(); drawArm('R', false); drawArm('L', false); drawHead();
    }
  };

  // 화면에 적을 관찰값(학생에게도 보이는 객관적 측정): 분당 걸음 수, 평균 보폭, 발 간격
  P.measure = function () {
    if (this.task === 'romberg' || this.task === 'babinski' || CLOSE[this.task] || this.p.unable) return null;
    const pr = this.prints, st = this.stepTimes;
    if (pr.length < 4 || st.length < 4) return null;
    const cad = 60 * (st.length - 1) / (st[st.length - 1] - st[0]);
    let len = 0, n = 0, wid = 0;
    for (let i = 1; i < pr.length; i++) if (pr[i].s !== pr[i - 1].s) { len += Math.abs(pr[i].x - pr[i - 1].x); wid += Math.abs(pr[i].z - pr[i - 1].z); n++; }
    return n ? { cadence: Math.round(cad), step: len / n, width: wid / n } : null;
  };
  // 정해진 시간만큼 진행(스냅샷·일괄 생성용)
  P.run = function (sec) { for (let t = 0; t < sec; t += 1 / 60) this.advance(1 / 60); };
  P.snap = function () { this.draw(); return this.c.toDataURL('image/jpeg', 0.9); };
  GaitEngine.AV = AV;
  window.GaitEngine = GaitEngine;
})();
