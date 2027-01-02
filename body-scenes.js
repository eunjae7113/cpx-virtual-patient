/* 전신 진찰 장면 그림 (Canvas 2D) — 소리가 없는 진찰 항목(시진·촉진·신경·인지)을 파라미터대로 그리고 반응시킨다
 * BodyEngine.SCENES[장면] = { pts() 진찰 지점, draw(g) 그림, exam(q) 지점을 눌렀을 때 {say 환자 대사, felt 손끝·눈으로 확인한 것},
 *                            auto() '진찰하기' 단추, tick() 매 프레임, hint 첫 안내 }   (this = 엔진)
 * felt 에는 진단 이름을 쓰지 않는다(학생 모드에서도 보임). 숫자·등급처럼 학생이 판단할 것은 되도록 모양으로만 보여 줌.
 * 좌표: 앞에서 본 그림은 환자 오른쪽(R) = 화면 왼쪽. 뒤에서 본 그림(등·아킬레스건)은 반대이고 그림에 글자로 표시.
 * 파라미터 뜻은 tools/body_presets.py 의 프로필 참고. 모든 그림은 교육용 도식(실제 사진 아님).
 */
(function () {
  'use strict';
  const BE = window.BodyEngine, S = BE.SCENES, W = 1200, H = 600, CX = 600, mix = BE.mix;
  const FONT = '"IBM Plex Sans KR", sans-serif', LINE = 'rgba(0,0,0,.35)';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (k) => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const sideName = (d) => d < 0 ? '오른쪽' : '왼쪽';
  const SIDES = [['R', -1], ['L', 1]];

  function ell(g, x, y, rx, ry, fill, stroke, lw) {
    g.beginPath(); g.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, 7);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.lineWidth = lw || 2; g.strokeStyle = stroke; g.stroke(); }
  }
  function txt(g, s, x, y, o = {}) { g.font = `${o.w || 400} ${o.size || 15}px ${FONT}`; g.fillStyle = o.c || '#cfe0dc'; g.textAlign = o.al || 'left'; g.fillText(s, x, y); }
  function limb(g, pts, w, col) {
    g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = w + 4; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke();
  }
  function rrect(g, x, y, w, h, r, fill, stroke) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } }
  function floor(g, y) { g.fillStyle = '#18242a'; g.fillRect(0, y, W, H - y); }
  function note(g, s, x, y) { txt(g, s, x, y, { size: 13, c: '#7f918d', al: 'center' }); }
  function inset(g, x, y, r, title) { ell(g, x, y, r, r, '#1a2529', 'rgba(150,200,190,.35)', 2); if (title) note(g, title, x, y + r + 18); }
  function dots(g, rnd, n, x, y, rx, ry, r, col) { g.fillStyle = col; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()); g.beginPath(); g.arc(x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry, r * (0.6 + rnd() * 0.6), 0, 7); g.fill(); } }
  // 검사자 손가락(장갑) / 소리굽쇠 / 솜 — 진찰 동작 표시
  function finger(g, x, y, k) { g.save(); g.translate(x, y); g.rotate(-0.6); rrect(g, -9, -4 - 60 * (1 - k), 18, 60, 9, '#a9cbe6', 'rgba(0,0,0,.3)'); g.restore(); }
  function fork(g, x, y, t) { g.save(); g.translate(x, y); g.strokeStyle = '#c9ced3'; g.lineWidth = 4; const v = Math.sin(t * 60) * 2; g.beginPath(); g.moveTo(-6 + v, -50); g.lineTo(-6, -10); g.moveTo(6 - v, -50); g.lineTo(6, -10); g.moveTo(-6, -10); g.quadraticCurveTo(0, 0, 6, -10); g.moveTo(0, -4); g.lineTo(0, 30); g.stroke(); g.strokeStyle = 'rgba(232,215,166,.6)'; g.lineWidth = 1.5; for (const r of [14, 22]) { g.beginPath(); g.arc(0, -40, r + (t * 20 % 8), -0.6, 0.6); g.stroke(); g.beginPath(); g.arc(0, -40, r + (t * 20 % 8), Math.PI - 0.6, Math.PI + 0.6); g.stroke(); } g.restore(); }
  function ring(g, x, y, k, col) { if (k > 1.5) return; g.strokeStyle = col || `rgba(232,215,166,${clamp(1 - k / 1.5, 0, 1)})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 16 + k * 30, 0, 7); g.stroke(); }

  // ---- 얼굴(앞모습). o: eR/eL 눈 뜬 정도 0~1, bR/bL 눈썹 올림, mR/mL 입꼬리(+위), open 입 벌림, teeth, pursed, gx/gy 시선,
  //      wide 얼굴 폭, cyan 입술 청색, puffy 눈 부기, parR/parL 이하선 부기, flatR/flatL 코입술 주름 없음, flare 콧볼 벌렁임
  function face(e, g, cx, cy, s, o = {}) {
    // 실사 얼굴이 있으면 사진. 입 모양을 바꾸는 표정(입 벌리기·오므리기·한쪽 처짐 등)은 사진으로 못 그려 코드 그림
    const P = !o.code && !(o.open > 0.05 || o.teeth || o.pursed || o.flatR || o.flatL || o.bR > 0.4 || o.bL > 0.4 || o.parR || o.parL || o.puffy || o.drool) && facePhoto(e);
    if (P) { photoFace(e, g, cx, cy, s, o, P); return; }
    const sk = o.skin || e.skin(), wide = o.wide || 1, L = e.look(), hairC = o.hairC || L.hair;
    // 긴 머리(여성)는 얼굴 뒤에 먼저
    if (L.long && o.hair !== false) { g.fillStyle = hairC; g.beginPath(); g.ellipse(cx, cy + 0.15 * s, 0.98 * s * wide, 1.12 * s, 0, 0, 7); g.fill(); g.fillRect(cx - 0.98 * s * wide, cy + 0.15 * s, 1.96 * s * wide, 0.75 * s); }
    for (const d of [-1, 1]) ell(g, cx + d * 0.79 * s * wide, cy + 0.02 * s, 0.12 * s, 0.21 * s, sk, LINE);
    for (const d of [-1, 1]) { const v = d < 0 ? o.parR : o.parL; if (v) ell(g, cx + d * 0.7 * s * wide, cy + 0.34 * s, 0.22 * s * v, 0.27 * s * v, mix(sk, '#c98a7a', 0.15), LINE); }
    ell(g, cx, cy, 0.78 * s * wide, s, sk, LINE);
    if (o.hair !== false) {
      g.save(); g.beginPath(); g.ellipse(cx, cy, 0.78 * s * wide, s, 0, 0, 7); g.clip();
      g.fillStyle = hairC; g.beginPath(); g.ellipse(cx, cy - 0.86 * s, 0.95 * s * wide, L.long ? 0.5 * s : 0.44 * s, 0, 0, 7); g.fill();
      if (L.long) for (const d of [-1, 1]) { g.beginPath(); g.ellipse(cx + d * 0.72 * s * wide, cy - 0.2 * s, 0.16 * s, 0.6 * s, d * 0.15, 0, 7); g.fill(); }
      g.restore();
    }
    // 나이 든 얼굴: 이마·눈가 주름
    if (L.age === 's' || L.age === 'e') {
      g.strokeStyle = `rgba(90,50,30,${L.age === 'e' ? 0.3 : 0.18})`; g.lineWidth = 1.5;
      for (let i = 0; i < (L.age === 'e' ? 3 : 2); i++) { g.beginPath(); g.moveTo(cx - 0.3 * s, cy - (0.5 + i * 0.07) * s); g.quadraticCurveTo(cx, cy - (0.54 + i * 0.07) * s, cx + 0.3 * s, cy - (0.5 + i * 0.07) * s); g.stroke(); }
      for (const d of [-1, 1]) for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(cx + d * 0.5 * s, cy - (0.1 - i * 0.06) * s); g.lineTo(cx + d * 0.58 * s, cy - (0.13 - i * 0.1) * s); g.stroke(); }
    }
    for (const d of [-1, 1]) {
      const r = d < 0 ? (o.bR || 0) : (o.bL || 0);
      if (r > 0.4) { g.strokeStyle = `rgba(90,50,30,${0.4 * r})`; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(cx + d * 0.04 * s, cy - (0.38 + i * 0.05) * s); g.quadraticCurveTo(cx + d * 0.25 * s, cy - (0.41 + i * 0.05) * s, cx + d * 0.46 * s, cy - (0.37 + i * 0.05) * s); g.stroke(); } }
    }
    for (const d of [-1, 1]) {
      const op = clamp(d < 0 ? (o.eR == null ? 1 : o.eR) : (o.eL == null ? 1 : o.eL), 0, 1), ex = cx + d * 0.31 * s * wide, ey = cy - 0.08 * s, rx = 0.16 * s, ry = 0.075 * s * op;
      if (o.puffy) ell(g, ex, ey + 0.085 * s, 0.17 * s, 0.05 * s * o.puffy, mix(sk, '#c98a7a', 0.3), null);
      if (op < 0.08) { g.strokeStyle = '#3a2a22'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ex - rx, ey); g.quadraticCurveTo(ex, ey + 0.03 * s, ex + rx, ey); g.stroke(); }
      else {
        g.save(); g.beginPath(); g.ellipse(ex, ey, rx, ry, 0, 0, 7); g.fillStyle = o.sclera || '#f3efe8'; g.fill(); g.clip();
        const gx = ex + (o.gx || 0) * 0.07 * s, gy = ey + (d < 0 ? (o.gyR == null ? o.gy || 0 : o.gyR) : (o.gyL == null ? o.gy || 0 : o.gyL)) * 0.09 * s;
        ell(g, gx, gy, 0.065 * s, 0.065 * s, '#4a3326'); ell(g, gx, gy, 0.03 * s, 0.03 * s, '#111'); ell(g, gx - 0.02 * s, gy - 0.02 * s, 0.012 * s, 0.012 * s, '#fff');
        g.restore(); g.strokeStyle = '#3a2a22'; g.lineWidth = 2; g.beginPath(); g.ellipse(ex, ey, rx, ry, 0, Math.PI, 2 * Math.PI); g.stroke();
      }
      const br = d < 0 ? (o.bR || 0) : (o.bL || 0), by = ey - 0.17 * s - br * 0.07 * s;
      g.strokeStyle = hairC; g.lineWidth = 0.035 * s; g.lineCap = 'round';
      g.beginPath(); g.moveTo(ex - d * 0.15 * s, by + 0.02 * s); g.quadraticCurveTo(ex, by - 0.04 * s, ex + d * 0.17 * s, by + 0.01 * s); g.stroke();
    }
    g.strokeStyle = 'rgba(90,50,30,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 0.02 * s, cy - 0.02 * s); g.quadraticCurveTo(cx - 0.1 * s, cy + 0.2 * s, cx - 0.06 * s, cy + 0.24 * s); g.quadraticCurveTo(cx, cy + 0.27 * s, cx + 0.07 * s, cy + 0.24 * s); g.stroke();
    for (const d of [-1, 1]) ell(g, cx + d * 0.055 * s, cy + 0.235 * s, 0.025 * s * (1 + (o.flare || 0)), 0.014 * s, 'rgba(60,30,20,.55)');
    const my = cy + 0.47 * s, mw = 0.24 * s * (o.pursed ? 0.45 : 1) * (1 + 0.12 * Math.max(o.mR || 0, o.mL || 0, 0));
    const yR = my - (o.mR || 0) * 0.07 * s, yL = my - (o.mL || 0) * 0.07 * s, op = o.open || 0;
    const lip = o.lip || (o.cyan ? '#7a6f9a' : mix(sk, '#b24a4a', 0.45));
    for (const d of [-1, 1]) {
      if (d < 0 ? o.flatR : o.flatL) continue;
      const m = d < 0 ? (o.mR || 0) : (o.mL || 0);
      g.strokeStyle = `rgba(90,50,30,${(0.2 + 0.35 * Math.max(0, m))})`; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + d * 0.12 * s, cy + 0.22 * s); g.quadraticCurveTo(cx + d * 0.27 * s, cy + 0.32 * s, cx + d * (mw / s + 0.05) * s, (d < 0 ? yR : yL) + 0.02 * s); g.stroke();
    }
    g.beginPath(); g.moveTo(cx - mw, yR); g.quadraticCurveTo(cx, my - 0.05 * s, cx + mw, yL); g.quadraticCurveTo(cx, my + 0.07 * s + op * 0.3 * s, cx - mw, yR); g.closePath(); g.fillStyle = lip; g.fill();
    if (op > 0.05 || o.teeth) {
      g.save(); g.beginPath(); g.moveTo(cx - mw * 0.85, yR + 0.01 * s); g.quadraticCurveTo(cx, my - 0.02 * s, cx + mw * 0.85, yL + 0.01 * s); g.quadraticCurveTo(cx, my + 0.035 * s + op * 0.26 * s, cx - mw * 0.85, yR + 0.01 * s); g.fillStyle = '#3a1414'; g.fill();
      if (o.teeth) { g.clip(); g.fillStyle = '#f2ede2'; g.fillRect(cx - mw, my - 0.05 * s, 2 * mw, 0.06 * s); }
      g.restore();
    }
    g.strokeStyle = 'rgba(80,30,30,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - mw, yR); g.quadraticCurveTo(cx, my + 0.01 * s, cx + mw, yL); g.stroke();
    if (o.drool) { g.fillStyle = 'rgba(220,235,245,.7)'; g.beginPath(); g.moveTo(cx + 0.1 * s, my + 0.04 * s); g.quadraticCurveTo(cx + 0.14 * s, my + 0.25 * s, cx + 0.1 * s, my + 0.3 * s); g.quadraticCurveTo(cx + 0.06 * s, my + 0.22 * s, cx + 0.08 * s, my + 0.04 * s); g.fill(); }
  }

  // ---- 실사 얼굴(BodyEngine.FACES, 피부 진찰실 정상 얼굴 사진). 없거나 아직 안 읽혔으면 null → 코드 얼굴
  function facePhoto(e) {
    const d = !e.noPhoto && (BE.FACES || {})[e.av];
    if (!d) return null;
    if (!d.img) { d.img = new Image(); d.img.onload = () => e.draw(); d.img.src = d.src; }
    return d.img.complete && d.img.naturalWidth ? d : null;
  }
  // 사진 피부색(뺨 둘레 평균) — 눈 감기(눈꺼풀 칠하기)에 씀
  function faceSkin(d) {
    if (d.skinC) return d.skinC;
    const c = document.createElement('canvas'); c.width = c.height = 64; const t = c.getContext('2d');
    t.drawImage(d.img, 0, 0, 64, 64); let r = 0, gg = 0, b = 0, n = 0;
    for (const [u, v] of [[d.eyes[0][0], d.eyes[0][1] + 0.1], [d.eyes[1][0], d.eyes[1][1] + 0.1], [(d.eyes[0][0] + d.eyes[1][0]) / 2, d.eyes[0][1] - 0.1]]) {
      const px = t.getImageData(Math.round(u * 64) - 2, Math.round(v * 64) - 2, 4, 4).data;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
    }
    return (d.skinC = n ? `rgb(${r / n | 0},${gg / n | 0},${b / n | 0})` : '#d9b49a');
  }
  // 두 눈 가운데 → 코드 얼굴의 눈 높이(cy − 0.08 s), 눈 사이 → 0.62 s 가 되게 사진을 놓음.
  // 눈 감기(eR/eL)는 눈 위를 피부색으로 덮고 속눈썹 선, 입술 청색증(cyan)은 입술에 보라색을 곱함. 시선(gx)은 사진이라 그리지 않음
  function photoFace(e, g, cx, cy, s, o, d) {
    const img = d.img, iw = img.naturalWidth, ih = img.naturalHeight, [R, L] = d.eyes;
    const k = 0.62 * s * (o.wide || 1) / ((L[0] - R[0]) * iw), x0 = cx - (R[0] + L[0]) / 2 * iw * k, y0 = cy - 0.08 * s - (R[1] + L[1]) / 2 * ih * k;
    const P = (u, v) => [x0 + u * iw * k, y0 + v * ih * k];
    {   // 사진 아래 끝(어깨·가운)이 일자로 잘려 보이지 않게 아래 18% 를 흐리게
      const c = BE.scratch(3), t = c.getContext('2d'), yb = y0 + ih * k;
      t.clearRect(0, 0, W, H); t.drawImage(img, x0, y0, iw * k, ih * k); t.globalCompositeOperation = 'destination-in';
      const gr = t.createLinearGradient(0, yb - 0.18 * ih * k, 0, yb); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      t.fillStyle = gr; t.fillRect(0, 0, W, H); t.globalCompositeOperation = 'source-over'; g.drawImage(c, 0, 0);
    }
    if (e.tint) {   // 황달 등: 사진 위에 곱하기(머리카락에도 조금 묻음)
      g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = Math.min(1, e.tint[1] * 1.6);
      const c = BE.scratch(2), t = c.getContext('2d'); t.clearRect(0, 0, c.width, c.height); t.drawImage(img, x0, y0, iw * k, ih * k);
      t.globalCompositeOperation = 'source-in'; t.fillStyle = e.tint[0]; t.fillRect(0, 0, c.width, c.height); t.globalCompositeOperation = 'source-over';
      g.drawImage(c, 0, 0); g.restore();
    }
    const sk = faceSkin(d);
    [R, L].forEach((m, i) => {
      const op = clamp(i === 0 ? (o.eR == null ? 1 : o.eR) : (o.eL == null ? 1 : o.eL), 0, 1);
      if (op > 0.92) return;
      const [ex, ey] = P(m[0], m[1]), rx = m[2] * iw * k * 1.35, ry = Math.max(m[3] * ih * k * 1.6, rx * 0.42), lid = ey - ry + (1 - op) * 2 * ry;
      g.save(); g.beginPath(); g.ellipse(ex, ey, rx, ry, 0, 0, 7); g.clip();
      g.fillStyle = sk; g.fillRect(ex - rx, ey - ry - 2, 2 * rx, lid - (ey - ry) + 2); g.restore();
      g.strokeStyle = 'rgba(40,25,20,.85)'; g.lineWidth = Math.max(1.5, s * 0.012); g.beginPath();
      g.moveTo(ex - rx * 0.95, Math.min(lid, ey + ry * 0.2)); g.quadraticCurveTo(ex, lid + ry * 0.25, ex + rx * 0.95, Math.min(lid, ey + ry * 0.2)); g.stroke();
    });
    if (o.cyan && d.mouth) {
      const [mx, my] = P(d.mouth[0], d.mouth[1]), rx = d.mouth[2] * iw * k * 1.1, ry = d.mouth[3] * ih * k * 1.4;
      g.save(); g.globalCompositeOperation = 'multiply'; g.translate(mx, my); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, rx * 0.5, 0, 0, rx); gr.addColorStop(0, 'rgba(120,110,190,.85)'); gr.addColorStop(1, 'rgba(120,110,190,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
    }
    g.fillStyle = 'rgba(232,215,166,.75)'; g.font = '13px "IBM Plex Sans KR", sans-serif'; g.textAlign = 'right'; g.fillText('AI 생성 이미지', W - 16, H - 12);
  }
  // 안면 운동 실사(tools/genai_expr.py): 정상 얼굴 위에 표정 사진(st)을 얼굴 반쪽마다 다른 세기로 겹침.
  // aR·aL = 환자 오른쪽(화면 왼쪽)·왼쪽 반의 표정 세기 0~1 → 마비 쪽은 0 에 가까워 '가만히' 얼굴이 남음. 가운데 선은 부드럽게 이음.
  // o 는 정상 얼굴에 넘기는 값(눈 깜빡임·마비 쪽 덜 감긴 눈). 표정 사진이 없거나 아직 안 읽혔으면 false → 코드 얼굴
  function exprFace(e, g, cx, cy, s, st, aR, aL, o) {
    const d = facePhoto(e); if (!d || !d.expr) return false;
    let X = null;
    if (st !== 'rest') {
      d.eimg = d.eimg || {};
      if (!d.expr[st]) return false;
      if (!d.eimg[st]) { d.eimg[st] = new Image(); d.eimg[st].onload = () => e.draw(); d.eimg[st].src = d.expr[st]; }
      X = d.eimg[st]; if (!(X.complete && X.naturalWidth)) return false;
    }
    photoFace(e, g, cx, cy, s, o || {}, d);
    if (!X || (aR <= 0.01 && aL <= 0.01)) return true;
    const img = d.img, iw = img.naturalWidth, ih = img.naturalHeight, [R, L] = d.eyes;
    const k = 0.62 * s / ((L[0] - R[0]) * iw), x0 = cx - (R[0] + L[0]) / 2 * iw * k, y0 = cy - 0.08 * s - (R[1] + L[1]) / 2 * ih * k, w = iw * k, h = ih * k;
    const c = BE.scratch(3), t = c.getContext('2d'), mid = x0 + (R[0] + L[0]) / 2 * w, f = 0.035 * w;
    t.clearRect(0, 0, W, H); t.drawImage(X, x0, y0, w, h); t.globalCompositeOperation = 'destination-in';
    const gx = t.createLinearGradient(mid - f, 0, mid + f, 0);
    gx.addColorStop(0, `rgba(0,0,0,${clamp(aR, 0, 1)})`); gx.addColorStop(1, `rgba(0,0,0,${clamp(aL, 0, 1)})`);
    t.fillStyle = gx; t.fillRect(0, 0, W, H);
    t.globalCompositeOperation = 'destination-out';   // 아래 끝 흐리게(정상 얼굴과 같게). destination-in 은 사각형 밖을 지워서 out 으로
    const gy = t.createLinearGradient(0, y0 + h * 0.82, 0, y0 + h); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(1, 'rgba(0,0,0,1)');
    t.fillStyle = gy; t.fillRect(0, y0 + h * 0.82, W, h * 0.18 + 1); t.globalCompositeOperation = 'source-over';
    g.drawImage(c, 0, 0);
    return true;
  }

  // ---- 실사 손·다리(BodyEngine.LIMBS, tools/body_limbs.py — 피부 진찰실 정상 사진을 환자 오른손 방향으로 맞춘 것)
  //      kind: 'palm' 오른손 손바닥 · 'dorsum' 오른손 손등 · 'legs' 앉은 정강이·발. 왼손은 좌우 뒤집어 그림
  function limbPhoto(e, kind) {
    const L = !e.noPhoto && (BE.LIMBS || {})[e.av], d = L && L[kind];
    if (!d) return null;
    if (!d.img) { d.img = new Image(); d.img.onload = () => e.draw(); d.img.src = d.src; }
    return d.img.complete && d.img.naturalWidth ? Object.assign({ m: L.marks || {} }, d) : null;
  }
  // 사진의 (u, v) 부분(c = [u0, v0, u1, v1], 기본 전체)을 상자(x, y, w, h)에 그림. flip 이면 좌우 뒤집음. 사진 좌표 → 화면 좌표 함수 at 을 돌려줌
  function limbBox(g, d, x, y, w, h, o = {}) {
    const c = o.crop || [0, 0, 1, 1], iw = d.img.naturalWidth, ih = d.img.naturalHeight, flip = !!o.flip;
    const at = (u, v) => [x + (flip ? 1 - (u - c[0]) / (c[2] - c[0]) : (u - c[0]) / (c[2] - c[0])) * w, y + (v - c[1]) / (c[3] - c[1]) * h];
    g.save(); if (flip) { g.translate(2 * x + w, 0); g.scale(-1, 1); }
    g.drawImage(d.img, c[0] * iw, c[1] * ih, (c[2] - c[0]) * iw, (c[3] - c[1]) * ih, x, y, w, h); g.restore();
    return at;
  }
  // 화면 (x, y) 둘레 반지름 r 을 k 배로 부풀림(지금 그려진 화면을 잘라 확대해 가장자리를 흐리게 겹침) — 관절 부기·부종
  function swell(g, x, y, rx, ry, k) {
    if (k <= 0) return;
    const c = BE.scratch(4), t = c.getContext('2d'), s = 1 + k;
    t.clearRect(0, 0, W, H); t.save(); t.translate(x, y); t.scale(s, s); t.translate(-x, -y); t.drawImage(g.canvas, 0, 0, W, H); t.restore();
    t.globalCompositeOperation = 'destination-in'; t.save(); t.translate(x, y); t.scale(1, ry / rx);
    const gr = t.createRadialGradient(0, 0, rx * 0.55, 0, 0, rx); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    t.fillStyle = gr; t.fillRect(-rx, -rx, 2 * rx, 2 * rx); t.restore(); t.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
  }
  // 붉은 기·멍 등 색을 흐린 얼룩으로 곱함(사진 결이 살아 있게)
  function tintSpot(g, x, y, rx, ry, rgb, a) {
    if (a <= 0) return;
    g.save(); g.globalCompositeOperation = 'multiply'; g.translate(x, y); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
  }

  // 굵기가 점점 바뀌는 팔다리(마디마다 굵기 ws[i]). 관절은 둥글게 이어 붙임
  function taper(g, pts, ws, col) {
    // 마디 사다리꼴·관절 원을 하나씩 칠함(한 경로로 그리면 겹친 곳이 지워짐). 먼저 조금 크게 어둡게 → 테두리
    const draw = (add, fill) => {
      g.fillStyle = fill;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, a = ws[i] / 2 + add, b = ws[i + 1] / 2 + add;
        g.beginPath(); g.moveTo(x0 + nx * a, y0 + ny * a); g.lineTo(x1 + nx * b, y1 + ny * b); g.lineTo(x1 - nx * b, y1 - ny * b); g.lineTo(x0 - nx * a, y0 - ny * a); g.closePath(); g.fill();
      }
      pts.forEach(([x, y], i) => { g.beginPath(); g.arc(x, y, ws[i] / 2 + add, 0, 7); g.fill(); });
    };
    draw(2, 'rgba(0,0,0,.35)'); draw(0, col);
  }
  // 발 모양(발바닥 또는 위에서 본 발). m = 엄지발가락 쪽(화면 -1 왼쪽 / +1 오른쪽). 발가락은 엄지부터 점점 작게
  function footShape(g, x, y, rx, ry, m, sk, o = {}) {
    const P = [[0, 1], [-m * 0.62, 0.72], [-m * 0.82, 0.05], [-m * 0.92, -0.55], [-m * 0.72, -0.93], [m * 0.1, -1.0], [m * 0.8, -0.92], [m * 0.98, -0.5], [m * 0.42, 0.12], [m * 0.6, 0.72]].map(([a, b]) => [x + a * rx, y + b * ry]);
    const mid = (i) => [(P[i][0] + P[(i + 1) % P.length][0]) / 2, (P[i][1] + P[(i + 1) % P.length][1]) / 2];
    const toes = [];
    for (let i = 0; i < 5; i++) {
      const tx = x + m * (0.55 - i * 0.27) * rx, ty = y - ry * (1.0 - (i === 0 ? 0 : 0.04 + i * 0.05)) - (i === 0 ? 0.08 : 0.04) * ry, tr = [0.27, 0.19, 0.17, 0.155, 0.14][i] * rx;
      ell(g, tx, ty, tr, tr * 1.2, sk, LINE); toes.push([tx, ty, tr]);
    }
    g.beginPath(); let q = mid(P.length - 1); g.moveTo(q[0], q[1]);
    for (let i = 0; i < P.length; i++) { const n = mid(i); g.quadraticCurveTo(P[i][0], P[i][1], n[0], n[1]); }
    g.closePath(); g.fillStyle = sk; g.fill(); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
    if (o.sole) { const gr = g.createRadialGradient(x - m * 0.2 * rx, y + 0.1 * ry, 5, x, y, rx); gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(0,0,0,.05)'); g.fillStyle = gr; g.fill(); }
    else for (const [tx, ty, tr] of toes) { g.fillStyle = 'rgba(255,240,230,.55)'; g.beginPath(); g.ellipse(tx, ty - tr * 0.45, tr * 0.55, tr * 0.45, 0, 0, 7); g.fill(); }   // 발톱
    return toes;
  }
  // ---- 서 있는 몸 전체(앞모습). 관절 위치를 돌려줌. o: legR 다리 짧음, varus 무릎 휨, footOutR 발 바깥돌림, armOut 팔 벌림
  //      외형(성별·나이)에 따라 어깨·엉덩이 폭, 머리 크기, 머리 모양이 바뀜(관절 위치는 같게 — 진찰 지점 좌표가 그대로 맞도록)
  function figure(e, g, cx, top, h, o = {}) {
    const sk = e.skin(), u = h / 100, J = {}, L = e.look(), f = L.sex === 'f', kid = L.age === 'c' || L.age === 'nb';
    for (const [k, d] of SIDES) {
      const sx = cx + d * 13 * u, sy = top + 18 * u, ao = o.armOut || 0;
      J['shoulder_' + k] = [sx, sy]; J['elbow_' + k] = [cx + d * (16 + ao * 5) * u, top + 34 * u]; J['wrist_' + k] = [cx + d * (18 + ao * 9) * u, top + 48 * u]; J['hand_' + k] = [cx + d * (19 + ao * 10) * u, top + 53 * u];
      const short = k === 'R' && o.legR ? o.legR * u : 0, vr = o.varus ? 2.2 * u : 0;
      J['hip_' + k] = [cx + d * 7 * u, top + 52 * u]; J['knee_' + k] = [cx + d * (7.5 * u + vr), top + 73 * u - short * 0.5]; J['ankle_' + k] = [cx + d * 7 * u, top + 94 * u - short]; J['foot_' + k] = [cx + d * (7 + (k === 'R' && o.footOutR ? 4 : 1.5)) * u, top + 98 * u - short];
    }
    // 다리: 허벅지 → 무릎 → 종아리(볼록) → 발목 → 발(앞에서 본 모양)
    for (const [k, d] of SIDES) {
      const hp = J['hip_' + k], kn = J['knee_' + k], an = J['ankle_' + k], calf = [kn[0] + (an[0] - kn[0]) * 0.3 + d * 0.6 * u, kn[1] + (an[1] - kn[1]) * 0.3];
      taper(g, [[hp[0] - d * 1 * u, hp[1]], kn, calf, an], [(f ? 11.5 : 10.5) * u, 6.6 * u, 7 * u, 4.2 * u], sk);
      g.strokeStyle = 'rgba(90,50,30,.22)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(kn[0], kn[1] - 0.5 * u, 2.4 * u, 2.8 * u, 0, 0, 7); g.stroke();   // 무릎뼈
      const ft = J['foot_' + k];
      g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath();
      g.moveTo(an[0] - 2.1 * u, an[1]); g.quadraticCurveTo(an[0] - 2.6 * u, ft[1] + 1.2 * u, ft[0] - 3 * u, ft[1] + 1.4 * u); g.lineTo(ft[0] + 3 * u, ft[1] + 1.4 * u); g.quadraticCurveTo(an[0] + 2.8 * u, ft[1], an[0] + 2.1 * u, an[1]); g.closePath(); g.fill(); g.stroke();
    }
    // 반바지
    const hw = f ? 13.5 : 12.5;
    g.fillStyle = '#5f7f9a'; g.beginPath(); g.moveTo(cx - (hw - 0.5) * u, top + 46 * u); g.lineTo(cx + (hw - 0.5) * u, top + 46 * u); g.lineTo(cx + (hw + 0.8) * u, top + 60 * u); g.lineTo(cx + 1.5 * u, top + 60 * u); g.lineTo(cx, top + 56 * u); g.lineTo(cx - 1.5 * u, top + 60 * u); g.lineTo(cx - (hw + 0.8) * u, top + 60 * u); g.closePath(); g.fill();
    // 몸통: 목 → 어깨(경사) → 가슴 → 허리 → 골반
    const sw = kid ? 12 : f ? 12.2 : 14, ww = f ? 9.2 : kid ? 10.5 : 10.8;
    g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath();
    g.moveTo(cx - 3 * u, top + 14.5 * u); g.quadraticCurveTo(cx - 8 * u, top + 16 * u, cx - sw * u, top + 18 * u);
    g.quadraticCurveTo(cx - (sw + 0.8) * u, top + 24 * u, cx - (sw - 2) * u, top + 30 * u); g.quadraticCurveTo(cx - ww * u, top + 38 * u, cx - ww * u, top + 41 * u); g.quadraticCurveTo(cx - (hw - 0.3) * u, top + 44 * u, cx - (hw - 0.5) * u, top + 47 * u);
    g.lineTo(cx + (hw - 0.5) * u, top + 47 * u); g.quadraticCurveTo(cx + (hw - 0.3) * u, top + 44 * u, cx + ww * u, top + 41 * u); g.quadraticCurveTo(cx + ww * u, top + 38 * u, cx + (sw - 2) * u, top + 30 * u);
    g.quadraticCurveTo(cx + (sw + 0.8) * u, top + 24 * u, cx + sw * u, top + 18 * u); g.quadraticCurveTo(cx + 8 * u, top + 16 * u, cx + 3 * u, top + 14.5 * u); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#5f7f9a'; g.fillRect(cx - (hw - 0.4) * u, top + 46 * u, 2 * (hw - 0.4) * u, 2 * u);
    // 쇄골·가슴·배꼽(희미하게)
    g.strokeStyle = 'rgba(90,50,30,.22)'; g.lineWidth = 1.5;
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(cx + d * 1.5 * u, top + 17.5 * u); g.quadraticCurveTo(cx + d * 6 * u, top + 17 * u, cx + d * (sw - 2.5) * u, top + 18.5 * u); g.stroke(); }
    if (f && !kid) {
      g.fillStyle = '#7d9bb4'; g.beginPath(); g.moveTo(cx - (sw - 2.2) * u, top + 20 * u); g.quadraticCurveTo(cx, top + 18.5 * u, cx + (sw - 2.2) * u, top + 20 * u); g.lineTo(cx + (ww + 0.2) * u, top + 36 * u); g.lineTo(cx - (ww + 0.2) * u, top + 36 * u); g.closePath(); g.fill();   // 환자복 상의
      g.strokeStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.moveTo(cx, top + 21 * u); g.lineTo(cx, top + 35 * u); g.stroke();
    } else if (!kid) { for (const d of [-1, 1]) { g.beginPath(); g.moveTo(cx + d * 1 * u, top + 27 * u); g.quadraticCurveTo(cx + d * 5 * u, top + 28.5 * u, cx + d * 9 * u, top + 26 * u); g.stroke(); } }
    g.fillStyle = 'rgba(120,60,40,.35)'; g.beginPath(); g.arc(cx, top + 41 * u, 0.6 * u, 0, 7); g.fill();
    // 팔: 어깨(둥근 삼각근) → 팔꿈치 → 아래팔(볼록) → 손목, 엄지는 몸 쪽
    for (const [k, d] of SIDES) {
      const s0 = J['shoulder_' + k], el = J['elbow_' + k], wr = J['wrist_' + k], hd = J['hand_' + k];
      const fa = [el[0] + (wr[0] - el[0]) * 0.3, el[1] + (wr[1] - el[1]) * 0.3];
      taper(g, [[s0[0] - d * 0.5 * u, s0[1] + 1 * u], el, fa, wr], [(f || kid ? 5.6 : 6.6) * u, 4.4 * u, 4.8 * u, 3.2 * u], sk);
      ell(g, hd[0] - d * 2 * u, hd[1] - 0.8 * u, 0.9 * u, 1.8 * u, sk, LINE);   // 엄지
      ell(g, hd[0], hd[1], 2.4 * u, 3.4 * u, sk, LINE);
      g.strokeStyle = 'rgba(90,50,30,.25)'; g.lineWidth = 1; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(hd[0] + (i - 1) * 0.8 * u + d * 0.4 * u, hd[1] + 1.2 * u); g.lineTo(hd[0] + (i - 1) * 0.8 * u + d * 0.4 * u, hd[1] + 3.2 * u); g.stroke(); }
    }
    // 목·머리(얼굴은 face 를 작게)
    const hs = kid ? 1.12 : 1;
    g.fillStyle = sk; g.fillRect(cx - 2.6 * u, top + 11 * u, 5.2 * u, 5 * u); g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 2.6 * u, top + 12 * u); g.lineTo(cx - 2.6 * u, top + 15 * u); g.moveTo(cx + 2.6 * u, top + 12 * u); g.lineTo(cx + 2.6 * u, top + 15 * u); g.stroke();
    face(e, g, cx, top + 6.5 * u, 6.9 * u * hs, { wide: 0.88, code: true });
    J.top = top; J.u = u; J.cx = cx;
    return J;
  }
  // 손(손등 또는 손바닥). side -1 = 환자 오른손(화면 왼쪽). 관절 부기 sw 0~1, red, ulnar 척측 편위, palm 손바닥
  function hand(e, g, x, y, s, side, o = {}) {
    const sk = e.skin(), pos = {};
    ell(g, x, y + 0.15 * s, 0.42 * s, 0.5 * s, sk, LINE);
    g.fillStyle = sk; g.fillRect(x - 0.3 * s, y + 0.5 * s, 0.6 * s, 0.45 * s);
    const fingers = [[-0.27, 0.55], [-0.09, 0.62], [0.09, 0.6], [0.26, 0.5]];
    const thumbSide = o.palm ? -side : side; // 손등에서 엄지는 몸 가운데 쪽(오른손이면 화면 오른쪽)
    fingers.forEach(([fx, len], i) => {
      const bx = x - thumbSide * fx * s, by = y - 0.3 * s, ang = (o.ulnar ? -thumbSide * 0.28 : 0) - thumbSide * (i - 1.5) * 0.04;
      const tip = [bx + Math.sin(ang) * len * s, by - Math.cos(ang) * len * s], mid = [bx + Math.sin(ang) * len * 0.5 * s, by - Math.cos(ang) * len * 0.5 * s];
      limb(g, [[bx, by], tip], 0.15 * s, sk);
      const n = ['index', 'middle', 'ring', 'little'][i]; pos['mcp_' + n] = [bx, by]; pos['pip_' + n] = mid; pos['tip_' + n] = tip;
    });
    const tb = [x + thumbSide * 0.36 * s, y + 0.1 * s], tt = [x + thumbSide * 0.7 * s, y - 0.32 * s];
    limb(g, [tb, tt], 0.17 * s, sk); pos.tip_thumb = tt; pos.web = [x + thumbSide * 0.3 * s, y - 0.1 * s]; pos.palm = [x, y + 0.15 * s];
    for (const key of ['mcp', 'pip']) {
      const v = o[key]; if (!v || !v.sw) continue;
      for (const n of ['index', 'middle', 'ring', 'little']) { const p = pos[key + '_' + n]; ell(g, p[0], p[1], 0.1 * s * (0.8 + v.sw), 0.1 * s * (0.8 + v.sw), mix(sk, '#c0504a', clamp((v.red || 0) * 0.8, 0, 0.6)), LINE); }
    }
    if (!o.palm) for (const n of ['index', 'middle', 'ring', 'little']) { const p = pos['mcp_' + n]; g.strokeStyle = 'rgba(90,50,30,.3)'; g.lineWidth = 1.5; g.beginPath(); g.arc(p[0], p[1], 0.05 * s, 0, 7); g.stroke(); }
    return pos;
  }
  // 누운 몸 옆모습(머리 왼쪽). a: neck 목 굽힘(도), hipN/kneeN 가까운 다리 고관절·무릎 굽힘, hipF/kneeF 먼 다리
  // 실사 누운 옆모습(tools/genai_scenes.py layers lying): 배경판 위에 머리·허벅지·종아리 조각을 관절 둘레로 돌려 그림.
  // 엉덩이를 코드 그림과 같은 (600, 355)에 놓아 각도기·지점 좌표가 그대로 맞음. 먼 쪽 다리는 같은 조각을 어둡게 뒤에 그림
  function lyingPhoto(e, g, a) {
    const P = {};
    for (const n of ['plate', 'head', 'thigh', 'shank']) { P[n] = BE.draw.scenePhoto(e, 'lying', n); if (!P[n]) return null; }
    const m = P.plate.marks; if (!m || !m.hip) return null;
    const bw = 940, bh = bw * P.plate.img.naturalHeight / P.plate.img.naturalWidth, x0 = 600 - m.hip[0] * bw, y0 = 355 - m.hip[1] * bh;
    const at = (u, v) => [x0 + u * bw, y0 + v * bh], hip = at(...m.hip), kn0 = at(...m.knee), an0 = at(...m.ankle), nk = at(...m.neck);
    const rot = (p, c, deg) => { const t = deg * Math.PI / 180, dx = p[0] - c[0], dy = p[1] - c[1]; return [c[0] + dx * Math.cos(t) - dy * Math.sin(t), c[1] + dx * Math.sin(t) + dy * Math.cos(t)]; };
    const img = (n) => g.drawImage(P[n].img, x0, y0, bw, bh);
    const leg = (hf, kf, far) => {
      g.save(); if (far) { g.filter = 'brightness(0.86)'; g.translate(2, -3); }
      g.translate(hip[0], hip[1]); g.rotate(-hf * Math.PI / 180); g.translate(-hip[0], -hip[1]); img('thigh');
      g.translate(kn0[0], kn0[1]); g.rotate(kf * Math.PI / 180); g.translate(-kn0[0], -kn0[1]); img('shank'); g.restore();
      const kn = rot(kn0, hip, -hf); return { kn, an: rot(rot(an0, kn0, kf), hip, -hf) };
    };
    img('plate');
    leg(a.hipF || 0, a.kneeF || 0, true);
    const nd = a.neck || 0;
    g.save(); g.translate(nk[0], nk[1]); g.rotate(nd * Math.PI / 180); g.translate(-nk[0], -nk[1]); img('head'); g.restore();
    const near = leg(a.hipN || 0, a.kneeN || 0, false);
    txt(g, 'AI 생성 이미지', x0 + bw - 8, y0 + bh - 8, { size: 13, c: 'rgba(60,60,60,.7)', al: 'right' });
    return { hip, hc: rot(at(0.09, 0.56), nk, nd), ...near, photo: true };
  }
  function lying(e, g, a) {
    const PH = lyingPhoto(e, g, a); if (PH) return PH;
    const sk = e.skin(), by = 400, hip = [600, by - 45];
    rrect(g, 120, by, 960, 26, 6, '#3b4a52'); g.fillStyle = '#2f3c43'; g.fillRect(150, by + 26, 20, 120); g.fillRect(1030, by + 26, 20, 120);
    const leg = (hf, kf, far) => {
      const th = hf * Math.PI / 180, kn = [hip[0] + Math.cos(th) * 200, hip[1] - Math.sin(th) * 200];
      const t2 = th - kf * Math.PI / 180, an = [kn[0] + Math.cos(t2) * 190, kn[1] - Math.sin(t2) * 190];
      const ft = [an[0] + Math.cos(t2 + Math.PI / 2) * 40, an[1] - Math.sin(t2 + Math.PI / 2) * 40];
      limb(g, [hip, kn, an], far ? 40 : 44, far ? mix(sk, '#1a2529', 0.35) : sk); limb(g, [an, ft], 18, far ? mix(sk, '#1a2529', 0.35) : sk);
      return { kn, an };
    };
    leg(a.hipF || 0, a.kneeF || 0, true);
    g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2; rrect(g, 300, by - 95, 320, 90, 40, sk, LINE);
    g.fillStyle = '#5f7f9a'; rrect(g, 520, by - 95, 120, 90, 30, '#5f7f9a');
    const nk = (a.neck || 0) * Math.PI / 180, nb = [305, by - 55], hc = [nb[0] - Math.cos(nk) * 70, nb[1] - Math.sin(nk) * 70];
    limb(g, [nb, [nb[0] - Math.cos(nk) * 30, nb[1] - Math.sin(nk) * 30]], 34, sk);
    ell(g, hc[0], hc[1], 52, 46, sk, LINE); g.fillStyle = e.look().hair; g.beginPath(); g.arc(hc[0] - 8, hc[1] + 4, 46, Math.PI * 0.45 + nk, Math.PI * 1.3 + nk); g.fill();
    ell(g, hc[0] + Math.cos(nk) * 14 - Math.sin(nk) * 22, hc[1] - 22 + Math.sin(nk) * 14, 5, 3, '#3a2a22');
    const near = leg(a.hipN || 0, a.kneeN || 0, false);
    return { hip, hc, ...near };
  }
  // 각도기
  function protractor(g, x, y, r, deg, from, col) {
    g.strokeStyle = 'rgba(150,200,190,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, -Math.PI / 2 - (from || 0), 0 - (from || 0), false); g.stroke();
    g.strokeStyle = col || '#e8d7a6'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, -deg * Math.PI / 180 - (from || 0), -(from || 0)); g.stroke();
    txt(g, Math.round(deg) + '°', x + r + 10, y - r * 0.4, { size: 18, w: 600, c: col || '#e8d7a6' });
  }

  // 공용으로 다른 장면에서도 씀
  // 남은 장면 실사 사진(BodyEngine.SCENEPH, tools/genai_scenes.py): 묶음·이름 → {img, marks}. 없거나 아직 안 읽혔으면 null → 코드 그림
  function scenePhoto(e, set, name) {
    const d = !e.noPhoto && (((BE.SCENEPH || {})[set] || {})[e.av] || {})[name];
    if (!d) return null;
    if (!d.img) { d.img = new Image(); d.img.onload = () => e.draw(); d.img.src = d.src; }
    return d.img.complete && d.img.naturalWidth ? d : null;
  }
  BE.draw = { scenePhoto, exprFace, ell, txt, limb, rrect, face, figure, hand, lying, inset, note, dots, finger, fork, ring, protractor, floor, footShape, taper };
  BE.draw.limbPhoto = limbPhoto; BE.draw.limbBox = limbBox; BE.draw.swell = swell; BE.draw.tintSpot = tintSpot;

  // ================================================================ 의식
  const BODY_X = 880;
  const EYE0 = { alert: 1, confused: 1, drowsy: 0.3, stupor: 0, coma: 0 };
  // 실사(tools/genai_scenes.py 'bed', 성인 8외형): 누운 환자를 위에서 본 상체. 자세 사진(rest 와 같은 구도, 오른팔만 다름)을 반응 정도만큼 겹침
  const BED = { S: 420, y0: 95, ster: 0.25 };   // 사진 크기·위치, 흉골(문지르는 곳) 높이 비율
  function bodyTopPhoto(e, g, cx, motor, k) {
    const R = BE.draw.scenePhoto(e, 'bed', 'rest'); if (!R) return null;
    const M = { obey: 'obey', localize: 'localize', withdraw: 'withdraw' }[motor], P = M && BE.draw.scenePhoto(e, 'bed', M);
    const S = BED.S, x0 = cx - S / 2, y0 = BED.y0;
    if (g) {
      g.save(); g.beginPath(); g.roundRect(x0, y0, S, S, 20); g.clip();
      g.drawImage(R.img, x0, y0, S, S);
      const pr = clamp(k < 4 ? (k - 0.3) / 0.5 : (5 - k), 0, 1);   // 문지른 뒤 잠깐 있다가 팔이 움직이고, 4초 뒤 원래대로
      if (P && pr > 0) { g.globalAlpha = ease(pr); g.drawImage(P.img, x0, y0, S, S); }
      g.restore();
      txt(g, '누운 환자를 위에서 본 모습', cx, y0 + S + 22, { size: 13, c: '#7f918d', al: 'center' });
    }
    return { x: cx, y: y0 + S * BED.ster };
  }
  function bodyTop(e, g, cx, motor, k) {
    if (bodyTopPhoto(e, g, cx, motor, k)) return;
    const sk = e.skin();
    rrect(g, cx - 80, 230, 160, 230, 30, '#5f7f9a', LINE); txt(g, '몸(위에서 본 모습)', cx, 490, { size: 13, c: '#7f918d', al: 'center' });
    const rest = (d) => ({ e: [cx + d * 100, 340], h: [cx + d * 104, 430] });
    const tg = {
      localize: (d) => d < 0 ? { e: [cx - 110, 300], h: [cx - 15, 290] } : rest(d),
      withdraw: (d) => d < 0 ? { e: [cx - 150, 300], h: [cx - 165, 230] } : rest(d),
      extension: (d) => ({ e: [cx + d * 95, 365], h: [cx + d * 70, 460] }),
      obey: (d) => d < 0 ? { e: [cx - 130, 205], h: [cx - 130, 125] } : rest(d),
    }[motor] || rest;
    const pr = ease(k < 4 ? k / 0.8 : (5 - k));
    for (const d of [-1, 1]) {
      const r = rest(d), t = tg(d), E = lerp(r.e, t.e, clamp(pr, 0, 1)), Hh = lerp(r.h, t.h, clamp(pr, 0, 1));
      limb(g, [[cx + d * 78, 255], E, Hh], 30, sk); ell(g, Hh[0], Hh[1], 17, 15, sk, LINE);
    }
  }
  function locDraw(pain) {
    return function (g) {
      const p = this.p, lvl = p.lvl || 'alert', k = this.since();
      floor(g, 420); if (!facePhoto(this)) ell(g, 330, 300, 230, 110, '#cfd7da');   // 베개(코드 얼굴일 때만 — 사진 얼굴 뒤에서는 회색 타원으로만 보였음)
      let op = EYE0[lvl] == null ? 1 : EYE0[lvl];
      if (k < 5) {
        if (!pain && lvl === 'drowsy') op = 0.3 + 0.7 * clamp((k - 0.6) / 0.5, 0, 1);   // 부르는 말을 듣고 나서 눈을 뜸
        if (pain && (lvl === 'drowsy' || lvl === 'confused' || lvl === 'alert')) op = 1;
        if (pain && lvl === 'stupor') op = k < 3.5 ? 0.5 : 0;
      }
      if (op > 0.5 && k >= 5 && this.t % 7 < 0.12) op = 0.05;   // 부르고 반응을 보는 5초 동안은 깜빡이지 않음(교수님 피드백)
      face(this, g, 330, 250, 140, { eR: op, eL: op, gx: lvl === 'confused' || lvl === 'drowsy' ? Math.sin(this.t * 0.8) * 0.8 : 0 });
      bodyTop(this, g, BODY_X, pain ? p.motor : 'rest', pain ? k : 99);
      const st = bodyTopPhoto(this, null, BODY_X) || { x: BODY_X, y: 300 };   // 흉골 문지르는 곳
      if (!pain && k < 3) { rrect(g, 470, 90, 250, 54, 14, 'rgba(232,215,166,.92)'); txt(g, EYE0[lvl] < 1 ? '○○ 씨! 눈 떠 보세요!' : '○○ 씨! 제 말 들리세요?', 595, 124, { size: 18, w: 600, c: '#1a2529', al: 'center' }); }
      if (pain && k < 3) { const x = st.x + Math.sin(k * 14) * 10; finger(g, x, st.y, 1); note(g, '흉골 문지르기', st.x, st.y > 250 ? st.y - 85 : BED.y0 - 18); }
    };
  }
  const LOC_SAY = { confused: '아! 왜 그래요… 여기가 어디예요?', drowsy: '으… 아파요…', stupor: '으으…', coma: '' };
  S.loc_call = { pts() { return [{ k: 'call', x: 330, y: 120, n: '이름을 크게 불러 보기' }]; }, draw: locDraw(false), exam() { this.act = { k: 'act', t0: this.t }; return {}; }, auto() { return {}; }, hint: '이마 위 동그라미를 누르거나 진찰하기 — 이름을 불러 봅니다' };
  S.loc_pain = {
    pts() { const st = bodyTopPhoto(this, null, BODY_X) || { x: BODY_X, y: 300 }; return [{ k: 'rub', x: st.x, y: st.y, n: '흉골 문지르기(통증 자극)' }]; }, draw: locDraw(true),
    exam() { this.act = { k: 'act', t0: this.t }; return { say: LOC_SAY[this.p.lvl] || '' }; },
    auto() { return { say: LOC_SAY[this.p.lvl] || '' }; }, hint: '가슴 동그라미를 누르면 통증 자극을 줍니다',
  };

  // ================================================================ 피부: 황색종(아킬레스건)·흑색극세포증
  // 실사 사진(tools/genai_ent.py)을 상자 안에 비율대로 넣음. 돌려주는 함수 = 사진 속 비율 위치(fx, fy) → 화면 좌표(반전 반영)
  // g 가 없으면 그리지 않고 위치 변환만(누르는 지점 계산용)
  function fitPhoto(g, im, cx, cy, maxW, maxH, flip) {
    const s = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s, x0 = cx - w / 2, y0 = cy - h / 2;
    if (g) { g.save(); g.beginPath(); g.roundRect(x0, y0, w, h, 20); g.clip(); if (flip) { g.translate(2 * cx, 0); g.scale(-1, 1); } g.drawImage(im, x0, y0, w, h); g.restore(); }
    return (fx, fy) => ({ x: x0 + (flip ? 1 - fx : fx) * w, y: y0 + fy * h });
  }
  // 귀·다리 사진은 40대 남성으로 만들어서 성인 남성 외형에만(여성·소아는 코드 그림)
  const photoOf = (e, k) => (BE.entImg && e.look().male && !/^c_/.test(e.av) ? BE.entImg(e, k) : null);
  const aiMark = (g) => txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
  // 아킬레스건 사진: 뒤에서 본 두 다리(환자 오른쪽 = 사진 오른쪽). 힘줄 위치는 사진을 보고 적음(비율)
  const XAN_MARK = { xan_normal: { R: [0.70, 0.55], L: [0.31, 0.55] }, xan_xanthoma: { R: [0.64, 0.55], L: [0.33, 0.55] } };
  function xanPhoto(e) {
    const p = e.p, k = p.R && p.L ? 'xan_xanthoma' : !p.R && !p.L ? 'xan_normal' : null;   // 한쪽만이면 사진이 없어 코드 그림
    const im = k && photoOf(e, k); if (!im) return null;
    return { im, k, at: (g) => fitPhoto(g, im, CX, 305, 760, 470, false) };
  }
  S.xan = {
    pts() {
      const P = xanPhoto(this);
      if (P) { const f = P.at(null), M = XAN_MARK[P.k]; return [Object.assign({ k: 'R', n: '오른쪽 아킬레스건 만지기' }, f(...M.R)), Object.assign({ k: 'L', n: '왼쪽 아킬레스건 만지기' }, f(...M.L))]; }
      return [{ k: 'R', x: 780, y: 360, n: '오른쪽 아킬레스건 만지기' }, { k: 'L', x: 420, y: 360, n: '왼쪽 아킬레스건 만지기' }];
    },
    draw(g) {
      const P = xanPhoto(this);
      if (P) { floor(g, 560); P.at(g); note(g, '환자 왼쪽', 330, 560); note(g, '환자 오른쪽', 870, 560); note(g, '뒤에서 본 모습(서서)', 600, 588); aiMark(g); return; }
      floor(g, 500); const sk = this.skin();
      for (const [k, x] of [['L', 420], ['R', 780]]) {
        g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x - 85, 60); g.quadraticCurveTo(x - 105, 200, x - 45, 330); g.lineTo(x - 45, 470); g.quadraticCurveTo(x, 520, x + 45, 470); g.lineTo(x + 45, 330); g.quadraticCurveTo(x + 105, 200, x + 85, 60); g.closePath(); g.fill(); g.stroke();
        const v = this.p[k] || 0;
        g.fillStyle = mix(sk, '#b98a5a', 0.25); rrect(g, x - 12 - v * 14, 280, 24 + v * 28, 180, 12, mix(sk, '#c99a6a', 0.2 + v * 0.3));
        if (v) { const rnd = BE.mulberry(k === 'R' ? 3 : 5); for (let i = 0; i < 5; i++) ell(g, x + (rnd() - 0.5) * 30, 300 + i * 32, 14, 12, mix(sk, '#e0c070', 0.5), 'rgba(0,0,0,.15)'); }
        note(g, k === 'R' ? '환자 오른쪽' : '환자 왼쪽', x, 560);
      }
      note(g, '뒤에서 본 모습(엎드리거나 서서)', 600, 40);
    },
    exam(q) { return { felt: (this.p[q.k] ? '힘줄이 두껍고, 울퉁불퉁한 단단한 결절이 만져짐. 누르면 아프지 않음.' : '힘줄이 가늘고 고르며 결절이 없음.') }; },
  };
  // 뒷모습 실사 사진(성인)이 있으면 목 뒤를 확대: 목덜미 높이 = 머리 꼭대기(10)~엉덩뼈 능선(crest) 사이 36%(뒷모습 사진을 보고 잡음)
  function aknZoom(e) {
    const ph = e.photo('back'); if (!ph) return null;
    const cr = (ph.marks || {}).crest || 430, nape = 10 + 0.36 * (cr - 10), Z = 2.1, cy = nape + 12;
    return { ph, nape, Z, cy, to: (x, y) => ({ x: CX + (x - CX) * Z, y: 300 + (y - cy) * Z }) };
  }
  S.akn = {
    pts() {
      const z = aknZoom(this);
      return [Object.assign({ k: 'neck', n: '목 뒤 피부 만지기' }, z ? z.to(CX, z.nape - 12) : { x: 600, y: 255 }), { k: 'ax', x: 960, y: 330, n: '겨드랑이 피부 보기' }];
    },
    draw(g) {
      const sk = this.skin(), a = this.p.g || 0, z = aknZoom(this);
      if (z) {
        const { ph, nape } = z;
        g.save(); g.translate(CX, 300); g.scale(z.Z, z.Z); g.translate(-CX, -z.cy);
        g.drawImage(ph.img, 0, 0, W, H);
        if (a) {   // 목덜미 피부에만 갈색을 곱함(머리카락·배경 제외 — 피부 마스크), 가로로 넓은 띠
          const m = BodyEngine.skinMask(ph), c = BodyEngine.scratch(0), t = c.getContext('2d'), y = nape - 13;
          t.clearRect(0, 0, W, H); t.drawImage(m, 0, 0); t.globalCompositeOperation = 'source-in';
          const gr = t.createRadialGradient(CX, y, 4, CX, y, 56);
          gr.addColorStop(0, `rgba(95,62,45,${0.8 * a})`); gr.addColorStop(0.6, `rgba(110,75,55,${0.55 * a})`); gr.addColorStop(1, 'rgba(110,75,55,0)');
          t.save(); t.translate(CX, y); t.scale(1, 0.32); t.translate(-CX, -y); t.fillStyle = gr; t.fillRect(0, 0, W, H); t.restore();
          t.globalCompositeOperation = 'source-over';
          g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(c, 0, 0); g.restore();
        }
        g.restore();
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
      } else {
      floor(g, 520); g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2;
      g.beginPath(); g.moveTo(300, 600); g.quadraticCurveTo(320, 330, 520, 300); g.lineTo(680, 300); g.quadraticCurveTo(880, 330, 900, 600); g.closePath(); g.fill(); g.stroke();
      g.fillRect(530, 200, 140, 120); ell(g, 600, 150, 110, 120, this.look().hair, LINE);
      if (a) { const grd = g.createLinearGradient(0, 220, 0, 320); grd.addColorStop(0, 'rgba(60,40,30,0)'); grd.addColorStop(0.4, `rgba(60,40,30,${0.6 * a})`); grd.addColorStop(1, `rgba(60,40,30,${0.3 * a})`); g.fillStyle = grd; g.fillRect(530, 220, 140, 100); g.strokeStyle = `rgba(40,25,20,${0.4 * a})`; g.lineWidth = 1; for (let y = 240; y < 315; y += 7) { g.beginPath(); g.moveTo(535, y); g.quadraticCurveTo(600, y + 3, 665, y); g.stroke(); } }
      }
      inset(g, 960, 330, 110, '겨드랑이 확대');
      g.save(); g.beginPath(); g.arc(960, 330, 108, 0, 7); g.clip(); g.fillStyle = sk; g.fillRect(850, 220, 220, 220); g.strokeStyle = LINE; g.beginPath(); g.moveTo(880, 260); g.quadraticCurveTo(960, 360, 1040, 260); g.stroke();
      if (a) { ell(g, 960, 320, 70, 45, `rgba(60,40,30,${0.55 * a})`); g.strokeStyle = `rgba(40,25,20,${0.35 * a})`; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(905, 295 + i * 6); g.lineTo(1015, 300 + i * 6); g.stroke(); } }
      g.restore(); note(g, '뒤에서 본 목', 600, 580);
    },
    exam(q) { const a = this.p.g || 0; return { felt: a ? (q.k === 'neck' ? '목 뒤 피부가 검게 변하고 벨벳처럼 도톰하며 약간 거침.' : '겨드랑이 피부가 검고 두꺼워 주름이 깊음.') : '피부가 매끈하고 색 변화가 없음.' }; },
  };

  // ================================================================ 머리
  // 멍: 가장자리가 흐린 얼룩을 '곱하기'로(사진 결이 살아 있게)
  function bruise(g, x, y, rx, ry, c) {
    g.save(); g.globalCompositeOperation = 'multiply'; g.translate(x, y); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx); gr.addColorStop(0, `rgba(${c},.75)`); gr.addColorStop(0.6, `rgba(${c},.45)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
  }
  function headBase(e, g, extra) {
    const p = e.p, big = p.big ? 1.12 : 1;
    floor(g, 520); face(e, g, 430, 290, 190 * big, Object.assign({ wide: p.big ? 1.08 : 1 }, extra || {}));
    const rnd = BE.mulberry(11);
    for (const [k, d] of SIDES) {
      if (p.bruise === k) { bruise(g, 430 + d * 112 * big, 222, 40, 30, [90, 50, 110]); if (p.old) bruise(g, 430 + d * 105 * big, 350, 34, 26, [150, 150, 60]); }
      if (p.lac === k) { g.strokeStyle = '#9b2a2a'; g.lineWidth = 4; g.beginPath(); g.moveTo(430 + d * 40, 170); g.lineTo(430 + d * 110, 155); g.stroke(); }
    }
    inset(g, 930, 190, 120, '머리카락·두피 확대');
    g.save(); g.beginPath(); g.arc(930, 190, 118, 0, 7); g.clip();
    const sc = scenePhoto(e, 'scalp', 'top');               // 실사 두피(ChatGPT, 성인 8외형). 없으면 코드 그림
    if (sc) g.drawImage(sc.img, 810, 70, 240, 240);
    else { g.fillStyle = mix(e.skin(), '#f0e0d0', 0.3); g.fillRect(800, 60, 260, 260); g.strokeStyle = e.look().hair; g.lineWidth = 3; for (let i = 0; i < 14; i++) { const x = 820 + i * 17; g.beginPath(); g.moveTo(x, 320); g.quadraticCurveTo(x + 20, 190, x - 5, 60); g.stroke(); } }
    if (p.lice) { for (let i = 0; i < 16; i++) { const x = 825 + rnd() * 230, y = 90 + rnd() * 200; ell(g, x, y, 5, 3, '#ece6d6', 'rgba(0,0,0,.3)', 1); } }
    if (p.scratch) { g.strokeStyle = 'rgba(170,40,40,.7)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { const x = 850 + rnd() * 150, y = 120 + rnd() * 150; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30, y + 22); g.stroke(); } }
    g.restore();
    inset(g, 930, 450, 80, '위에서 본 머리 모양');
    const crown = scenePhoto(e, 'scalp', 'crown');           // 실사(위에서 본 머리). 머리가 큰 소견·납작한 소견은 크기를 바꿔 표현
    if (crown) { const sw = 152 * big * (p.flat ? 1.08 : 1), sh = 152 * big * (p.flat ? 0.84 : 1); g.save(); g.beginPath(); g.arc(930, 450, 78, 0, 7); g.clip(); g.fillStyle = '#c9cfd0'; g.fillRect(850, 370, 160, 160); g.drawImage(crown.img, 930 - sw / 2, 450 - sh / 2, sw, sh); g.restore(); note(g, '앞', 930, 380); return; }
    g.fillStyle = e.look().hair; g.beginPath(); if (p.flat) { g.moveTo(870, 420); g.quadraticCurveTo(930, 340, 990, 420); g.lineTo(985, 490); g.lineTo(875, 490); g.closePath(); } else g.ellipse(930, 452, 52 * big, 64 * big, 0, 0, 7); g.fill();
    note(g, '앞', 930, 380);
  }
  S.head = { pts() { return []; }, draw(g) { headBase(this, g); }, hint: '머리·얼굴·두피를 살펴보세요' };
  // tender: 'R' | 'L' | 'top' | 'occ' 하나 또는 배열(긴장성 두통처럼 여러 곳)
  const tenderAt = (p, k) => Array.isArray(p.tender) ? p.tender.includes(k) : p.tender === k;
  S.headp = {
    pts() { return [{ k: 'R', x: 280, y: 230, n: '오른쪽 옆머리 누르기' }, { k: 'L', x: 580, y: 230, n: '왼쪽 옆머리 누르기' }, { k: 'top', x: 430, y: 110, n: '정수리 누르기' }, { k: 'occ', x: 130, y: 345, n: '뒷머리(목덜미 위) 누르기' }]; },
    draw(g) {
      headBase(this, g); const p = this.p;
      for (const [k, d] of SIDES) if (p.swell === k) ell(g, 430 + d * 140, 215, 38, 30, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.25)');
      // 뒤에서 본 머리(작은 그림): 뒷머리·목덜미
      inset(g, 130, 300, 105, '뒤에서 본 머리');
      const sk = this.skin(); rrect(g, 105, 330, 50, 62, 12, sk, LINE); ell(g, 130, 290, 64, 76, sk, LINE);
      g.save(); g.beginPath(); g.ellipse(130, 290, 64, 76, 0, 0, 7); g.clip(); ell(g, 130, 262, 80, 80, this.look().hair); g.restore();
      for (const d of [-1, 1]) ell(g, 130 + d * 66, 300, 9, 17, sk, LINE);
      if (this.sel) { finger(g, this.sel.x, this.sel.y, ease(this.since() / 0.4)); }
    },
    exam(q) { const p = this.p, hit = tenderAt(p, q.k); return { say: hit ? (Array.isArray(p.tender) ? '아… 거기 누르면 뻐근하게 아파요.' : '아야! 거기 누르면 아파요.') : '', felt: [p.swell === q.k ? '말랑하게 부어 있음' : '', p.warm ? '두피가 따뜻하게 느껴짐' : '', hit ? (Array.isArray(p.tender) ? '깊이 누르면 근육이 뭉친 듯하고 아파함' : '누르면 아파함') : ''].filter(Boolean).join(', ') || '누를 때 아파하지 않고 종물·함몰이 없음.' }; },
  };

  // ================================================================ 귀·이경·코
  function auricle(e, g, x, y, s, d, o) {
    const sk = mix(e.skin(), '#c0504a', clamp((o.red || 0) * 0.6, 0, 0.6)), sc = 1 + (o.swell || 0) * 0.15;
    g.save(); g.translate(x, y); g.scale(d * sc, sc);
    if (o.bruise) ell(g, 95, 60, 60, 80, 'rgba(90,50,110,.5)');
    if (o.parotid) ell(g, -70, 120, 90, 80, mix(e.skin(), '#c98a7a', 0.2), LINE);
    g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-30, -150); g.bezierCurveTo(60, -190, 110, -90, 80, 0); g.bezierCurveTo(60, 60, 40, 90, 30, 140); g.bezierCurveTo(20, 190, -40, 190, -40, 140); g.bezierCurveTo(-40, 100, -60, 60, -55, 0); g.bezierCurveTo(-60, -80, -70, -130, -30, -150); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(90,50,30,.4)'; g.lineWidth = 6; g.beginPath(); g.moveTo(-20, -120); g.bezierCurveTo(40, -150, 75, -80, 55, -10); g.stroke();
    ell(g, 0, 20, 34, 46, mix(sk, '#7a4a3a', 0.25)); ell(g, -16, 26, 13, 15, '#2a1612');
    ell(g, -50, 20, 14, 20, sk, LINE);
    if (o.disch) { g.fillStyle = 'rgba(220,200,90,.85)'; g.beginPath(); g.moveTo(-20, 30); g.quadraticCurveTo(-10, 80, -18, 120); g.quadraticCurveTo(-28, 80, -22, 30); g.fill(); }
    g.restore();
  }
  // 바깥귀 사진: 얼굴이 사진 왼쪽 = 해부학적으로 왼쪽 귀로 나옴 → 왼쪽 칸은 그대로, 오른쪽 칸은 반전
  // t = 이주, m = 꼭지돌기(귀 뒤): 격자를 겹친 사진을 보고 적은 비율 위치(반전 전 기준)
  const EAR_MARK = { ear_normal: { t: [0.42, 0.52], m: [0.70, 0.66] }, ear_battle: { t: [0.40, 0.45], m: [0.60, 0.62] },
    ear_externa: { t: [0.38, 0.50], m: [0.74, 0.64] }, ear_parotid: { t: [0.47, 0.40], m: [0.66, 0.56] } };
  const earKey = (o) => o.bruise ? 'ear_battle' : o.parotid ? 'ear_parotid' : o.tragus || o.disch || o.red || o.swell ? 'ear_externa' : 'ear_normal';
  function earPhoto(e) {
    const kR = earKey(e.p.R || {}), kL = earKey(e.p.L || {}), R = photoOf(e, kR), L = photoOf(e, kL);
    if (!R || !L) {   // 성인 여성: 공개 사진(오른쪽 귀, 정상)만 있음 → 양쪽 정상일 때만, 왼쪽 칸은 반전
      const F = !/^c_/.test(e.av) && !e.look().male && kR === 'ear_normal' && kL === 'ear_normal' && clinImg(e, 'ear_female');
      if (!F) return null;
      return { credit: F.d.credit, R: { k: 'ear_female', m: F.d.mark, at: (g) => fitPhoto(g, F.im, 300, 290, 540, 440, false) }, L: { k: 'ear_female', m: F.d.mark, at: (g) => fitPhoto(g, F.im, 900, 290, 540, 440, true) } };
    }
    return { R: { k: kR, at: (g) => fitPhoto(g, R, 300, 290, 540, 440, true) }, L: { k: kL, at: (g) => fitPhoto(g, L, 900, 290, 540, 440, false) } };
  }
  S.ear = {
    pts() {
      const P = earPhoto(this);
      if (P) {
        const out = [];
        for (const sd of ['R', 'L']) { const f = P[sd].at(null), M = P[sd].m || EAR_MARK[P[sd].k], nm = sd === 'R' ? '오른쪽' : '왼쪽';
          out.push(Object.assign({ k: sd, n: nm + ' 이주(귀 앞 돌기) 누르기' }, f(...M.t)), Object.assign({ k: sd + 'm', n: nm + ' 귀 뒤(꼭지돌기) 누르기' }, f(...M.m))); }
        return out;
      }
      return [{ k: 'R', x: 330, y: 300, n: '오른쪽 이주(귀 앞 돌기) 누르기' }, { k: 'L', x: 870, y: 300, n: '왼쪽 이주 누르기' }, { k: 'Rm', x: 470, y: 340, n: '오른쪽 귀 뒤(꼭지돌기) 누르기' }, { k: 'Lm', x: 730, y: 340, n: '왼쪽 귀 뒤 누르기' }];
    },
    draw(g) {
      const P = earPhoto(this);
      if (P) { floor(g, 540); P.R.at(g); P.L.at(g); note(g, '오른쪽 귀', 300, 530); note(g, '왼쪽 귀', 900, 530); if (P.credit) txt(g, '공개 사진: ' + P.credit + ' (왼쪽은 좌우 반전)', W - 16, H - 12, { size: 12, c: 'rgba(232,215,166,.75)', al: 'right' }); else aiMark(g); return; }
      floor(g, 520); auricle(this, g, 400, 280, 1, -1, this.p.R || {}); auricle(this, g, 800, 280, 1, 1, this.p.L || {}); note(g, '오른쪽 귀', 400, 500); note(g, '왼쪽 귀', 800, 500);
    },
    exam(q) {
      const s = this.p[q.k[0]] || {}, back = q.k.length > 1;
      if (!back && s.tragus) return { say: '아악! 귀 앞을 누르니까 너무 아파요.', felt: '이주를 누르자 심하게 아파함.' };
      if (s.parotid && !back) return { say: '거기 부어서 아파요.', felt: '귀 앞·아래가 부어 단단하고 누르면 아파함.' };
      return { felt: back && s.bruise ? '귀 뒤에 멍이 있고 누르면 아파함.' : '누를 때 아파하지 않음.', say: back && s.bruise ? '아, 거기 아파요.' : '' };
    },
  };
  function tm(g, x, y, r, d, o) {
    ell(g, x, y, r + 16, r + 16, '#0b0f10'); const sw = o.canal === 'swollen';
    ell(g, x, y, r, r, sw ? '#c4605a' : '#d9a090');
    const tr = sw ? r * 0.45 : r * 0.75, st = o.tm || 'normal';
    const col = { normal: '#b8b2aa', red_bulge: '#c8504a', effusion: '#c9a25a' }[st] || '#b8b2aa';
    const gr = g.createRadialGradient(x - tr * 0.3, y - tr * 0.3, 2, x, y, tr); gr.addColorStop(0, st === 'red_bulge' ? '#e88a80' : '#e4e0da'); gr.addColorStop(1, col);
    ell(g, x, y, tr, tr * 0.92, gr, 'rgba(0,0,0,.25)');
    if (st !== 'red_bulge') { g.strokeStyle = 'rgba(240,235,225,.9)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - d * tr * 0.1, y - tr * 0.55); g.lineTo(x, y); g.stroke(); }
    if (st === 'normal' && !sw) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.moveTo(x + d * 6, y + 6); g.lineTo(x + d * tr * 0.75, y + tr * 0.5); g.lineTo(x + d * tr * 0.45, y + tr * 0.72); g.closePath(); g.fill(); }
    if (st === 'effusion') { g.strokeStyle = 'rgba(120,80,30,.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - tr * 0.8, y + tr * 0.1); g.quadraticCurveTo(x, y + tr * 0.18, x + tr * 0.8, y + tr * 0.1); g.stroke(); for (const [bx, by] of [[-0.3, 0.35], [0.1, 0.45], [0.35, 0.3]]) ell(g, x + bx * tr, y + by * tr, 9, 9, null, 'rgba(255,255,255,.6)', 1.5); }
    if (st === 'red_bulge') { ell(g, x - tr * 0.25, y - tr * 0.3, tr * 0.25, tr * 0.15, 'rgba(255,255,255,.35)'); }
    if (o.canal === 'wax') { const gw = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 4, x, y, r * 0.8); gw.addColorStop(0, '#c8913a'); gw.addColorStop(1, '#6e4416'); ell(g, x, y, r * 0.78, r * 0.72, gw, 'rgba(0,0,0,.3)'); }   // 귀지가 꽉 차 고막이 안 보임
  }
  // 고막 공개 임상 사진(BodyEngine.CLIN, tools/clinical_photos.py, 위키미디어 공용 CC BY-SA): 파라미터 → 사진 키
  // 사진의 해부학적 쪽(side)이 칸과 다르면 좌우 반전(오른쪽 고막: 추골병이 1시 방향, 왼쪽: 11시). 외이도염(부음)은 사진이 없어 정상 사진 위에 덧그림
  const CLINIMG = {};
  function clinImg(e, k) {
    const d = !e.noPhoto && k && (BE.CLIN || {})[k]; if (!d) return null;
    const im = CLINIMG[k] || (CLINIMG[k] = Object.assign(new Image(), { src: d.src }));
    return im.complete && im.naturalWidth ? { im, d } : null;
  }
  const tmKey = (o, sd) => o.canal === 'wax' ? 'oto_wax' : o.tm === 'red_bulge' ? 'oto_aom' : o.tm === 'effusion' ? 'oto_effusion' : 'oto_normal_' + sd;
  function tmPhoto(g, x, y, r, sd, o, P) {
    ell(g, x, y, r + 12, r + 12, '#0b0f10');
    g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
    g.save(); g.translate(x, y); if (P.d.side ? P.d.side !== sd : sd === 'L') g.scale(-1, 1);   // 쪽이 없는 사진은 왼쪽 칸만 반전(양쪽이 똑같아 보이지 않게)
    g.drawImage(P.im, -r, -r, 2 * r, 2 * r); g.restore();
    if (o.canal === 'swollen') {   // 외이도염: 붉게 부은 벽이 안쪽으로 좁아져 고막은 작은 구멍으로만, 그 위를 하얀 찌꺼기가 덮음
      const hr = r * 0.38;
      g.save(); ell(g, x, y, r, r, '#1a0806'); g.beginPath(); g.arc(x, y, hr * 1.05, 0, Math.PI * 2); g.clip();   // 좁아진 구멍 안쪽 = 멀리 보이는 작은 고막
      g.translate(x, y); if (P.d.side ? P.d.side !== sd : sd === 'L') g.scale(-1, 1);
      g.drawImage(P.im, -hr * 1.25, -hr * 1.25, 2.5 * hr, 2.5 * hr); g.restore();
      g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.arc(x, y, hr, 0, Math.PI * 2, true); g.clip();
      g.drawImage(P.im, x - r * 1.9, y - r * 1.9, 3.8 * r, 3.8 * r);          // 사진의 외이도 피부를 크게 → 부은 벽의 결
      g.globalCompositeOperation = 'multiply'; ell(g, x, y, r, r, 'rgba(225,95,80,.8)'); g.globalCompositeOperation = 'source-over';
      const sh = g.createRadialGradient(x, y, hr, x, y, r);
      sh.addColorStop(0, 'rgba(60,10,8,.75)'); sh.addColorStop(0.12, 'rgba(255,200,190,.12)'); sh.addColorStop(0.6, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(40,5,5,.45)');
      ell(g, x, y, r, r, sh); g.restore();
      const rim = g.createRadialGradient(x, y, hr * 0.6, x, y, hr * 1.35);   // 구멍 가장자리를 부은 벽 그늘로 흐리게
      rim.addColorStop(0, 'rgba(90,20,15,0)'); rim.addColorStop(0.55, 'rgba(90,20,15,.55)'); rim.addColorStop(0.8, 'rgba(150,50,40,.35)'); rim.addColorStop(1, 'rgba(150,50,40,0)');
      ell(g, x, y, hr * 1.35, hr * 1.35, rim);
      g.save(); g.filter = 'blur(4px)';   // 하얀 찌꺼기·분비물(불규칙하게, 흐리게)
      for (const [bx, by, rx, ry, a] of [[-0.12, 0.22, 0.32, 0.12, 0.75], [0.18, 0.1, 0.2, 0.09, 0.6], [-0.3, -0.05, 0.12, 0.2, 0.55], [0.05, -0.28, 0.18, 0.07, 0.45]]) {
        g.fillStyle = `rgba(240,234,214,${a})`; g.beginPath(); g.ellipse(x + bx * r, y + by * r, rx * r, ry * r, bx * 2, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    g.restore();
  }
  S.oto = { pts() { return []; }, hint: '이경으로 본 양쪽 고막',
    draw(g) {
      const R = this.p.R || {}, L = this.p.L || {}, PR = clinImg(this, tmKey(R, 'R')), PL = clinImg(this, tmKey(L, 'L'));
      if (PR && PL) {
        floor(g, 520); tmPhoto(g, 330, 270, 205, 'R', R, PR); tmPhoto(g, 870, 270, 205, 'L', L, PL);
        note(g, '오른쪽 고막', 330, 505); note(g, '왼쪽 고막', 870, 505);
        const cr = [...new Set([PR.d.credit, PL.d.credit])].join('  /  ');
        txt(g, '공개 임상 사진: ' + cr + (PR.d.side === 'L' || PL.d.side !== 'L' ? ' (좌우 반전·자름)' : ' (자름)'), W - 16, H - 12, { size: 12, c: 'rgba(232,215,166,.75)', al: 'right' });
        return;
      }
      floor(g, 520); tm(g, 380, 280, 170, -1, R); tm(g, 820, 280, 170, 1, L); note(g, '오른쪽 고막', 380, 490); note(g, '왼쪽 고막', 820, 490);
    } };
  function nostril(g, x, y, r, d, o, perf) {
    ell(g, x, y, r + 14, r + 14, '#0b0f10'); ell(g, x, y, r, r, '#3a1a18');
    const muc = { red: '#d0504a', bleed: '#c9605a', crust: '#d08a80', polyp: '#d08a80' }[o.muc] || '#d89a92';
    g.fillStyle = mix(muc, '#ffffff', 0.08); g.beginPath(); g.moveTo(x - d * r * 0.3, y - r); g.lineTo(x - d * r, y - r * 0.2); g.lineTo(x - d * r, y + r * 0.6); g.lineTo(x - d * r * 0.3, y + r); g.closePath(); g.fill();
    const tb = o.muc === 'red' ? 1.3 : 1; ell(g, x + d * r * 0.55, y + r * 0.2, r * 0.42 * tb, r * 0.6 * tb, muc, 'rgba(0,0,0,.2)');
    if (o.muc === 'polyp') for (const [px, py] of [[0.05, -0.1], [0.2, 0.25]]) { const gr = g.createRadialGradient(x + px * r - 8, y + py * r - 8, 2, x + px * r, y + py * r, r * 0.25); gr.addColorStop(0, '#f0ece4'); gr.addColorStop(1, '#a8a49a'); ell(g, x + px * r, y + py * r, r * 0.22, r * 0.26, gr, 'rgba(0,0,0,.2)'); }
    if (o.muc === 'crust') ell(g, x - d * r * 0.65, y - r * 0.1, r * 0.18, r * 0.12, '#a87a3a', 'rgba(0,0,0,.3)');
    if (o.muc === 'bleed') ell(g, x - d * r * 0.7, y + r * 0.1, r * 0.12, r * 0.12, '#a01818');
    if (perf) ell(g, x - d * r * 0.7, y - r * 0.15, r * 0.1, r * 0.13, '#1a0a08');
    if (o.disch === 'clear') { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - r * 0.2, y + r * 0.3); g.quadraticCurveTo(x, y + r * 0.6, x + r * 0.15, y + r * 0.9); g.stroke(); }
    if (o.disch === 'blood') ell(g, x, y + r * 0.75, r * 0.45, r * 0.18, '#8a1010');
  }
  S.nose = { pts() { return []; }, draw(g) { floor(g, 520); nostril(g, 380, 280, 160, -1, this.p.R || {}, this.p.perf); nostril(g, 820, 280, 160, 1, this.p.L || {}, this.p.perf); note(g, '오른쪽 콧속(비경)', 380, 490); note(g, '왼쪽 콧속', 820, 490); note(g, '안쪽 벽 = 비중격, 바깥 볼록한 것 = 하비갑개', 600, 540); }, hint: '비경으로 본 양쪽 콧속' };
})();

/* ---- 2부: 입·인후·림프절·갑상선·흉부·유방·맥박·부종 */
(function () {
  'use strict';
  const BE = window.BodyEngine, S = BE.SCENES, W = 1200, H = 600, CX = 600, mix = BE.mix;
  const { ell, txt, limb, rrect, face, note, dots, finger, floor } = BE.draw;
  const LINE = 'rgba(0,0,0,.35)', SIDES = [['R', -1], ['L', 1]];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (k) => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);

  // ================================================================ 구강
  // 입안·인후 실사 사진(BodyEngine.ENT, tools/genai_ent.py, 성인 사진): 파라미터 → 사진 이름(mouthKey·throatKey), 없으면 코드 그림
  const ENTIMG = {};
  function entImg(e, k) {
    const d = !e.noPhoto && k && (BE.ENT || {})[k]; if (!d) return null;
    const im = ENTIMG[k] || (ENTIMG[k] = Object.assign(new Image(), { src: d }));
    return im.complete && im.naturalWidth ? im : null;
  }
  BE.entImg = entImg;   // 첫 묶음(귀·아킬레스건)에서도 씀
  function entDraw(g, im, flip, label) {     // 위쪽 안내 글과 겹치지 않게 아래로, 모서리 둥글게. 사진 자리 [x0, y0, w, h] 를 돌려줌
    const h = 482, w = h * im.naturalWidth / im.naturalHeight, x0 = 600 - w / 2, y0 = 52;
    g.save(); g.beginPath(); g.roundRect(x0, y0, w, h, 26); g.clip();
    if (flip) { g.translate(1200, 0); g.scale(-1, 1); }
    g.drawImage(im, x0, y0, w, h); g.restore();
    txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
    note(g, label, 600, 575);
    return [x0, y0, w, h];
  }
  // 혀 떨림(움직임)·Koplik·Stensen·침 고임은 사진이 없어 코드 그림. 8세 소아는 성인 입 사진이 어색해서 코드 그림
  // Koplik·Stensen 은 '볼 안쪽 점막 보기' 확대(공개 임상 사진)로 보여 주므로 입안 전체는 정상 사진을 씀
  function mouthKey(e, p) {
    if (/^c_/.test(e.av) || p.tongue_fasc || p.saliva) return null;
    return p.straw ? 'mouth_strawberry' : p.bigtongue ? 'mouth_bigtongue' : p.gum ? 'mouth_gum' : p.blood ? 'mouth_blood' : p.erosion ? 'mouth_erosion'
      : p.ulcer ? 'mouth_ulcer' : p.glossitis ? 'mouth_glossitis' : p.pigment ? 'mouth_pigment' : (p.dry || 0) >= 0.4 ? 'mouth_dry'
      : (p.pale || 0) >= 0.4 ? 'mouth_pale' : 'mouth_normal';
  }
  // 볼 안쪽 점막 확대: 모든 케이스에서 같은 지점·같은 틀로 뜸(정상도 사진) → 사진이 뜨는 것 자체로는 정답이 새지 않음
  // 사진 = BodyEngine.CLIN(tools/clinical_photos.py): 정상 cheek_normal, Koplik cheek_koplik, Stensen관 입구 발적은 정상 사진의 입구(mark)를 붉게 칠함
  const CLINIMG2 = {};
  function clinImg2(e, k) {
    const d = !e.noPhoto && (BE.CLIN || {})[k]; if (!d) return null;
    const im = CLINIMG2[k] || (CLINIMG2[k] = Object.assign(new Image(), { src: d.src }));
    return im.complete && im.naturalWidth ? { im, d } : null;
  }
  function cheekZoom(e, g) {
    const p = e.p, P = clinImg2(e, p.koplik ? 'cheek_koplik' : 'cheek_normal'); if (!P) return;
    const k = ease((e.t - e.cheek.t0) / 0.35), bw = 640 * (0.85 + 0.15 * k), bh = 430 * (0.85 + 0.15 * k), x0 = 600 - bw / 2, y0 = 290 - bh / 2;
    g.save(); g.globalAlpha = k; g.fillStyle = 'rgba(6,10,12,.6)'; g.fillRect(0, 0, W, H);
    g.beginPath(); g.roundRect(x0, y0, bw, bh, 22); g.clip();
    const im = P.im, s = Math.max(bw / im.naturalWidth, bh / im.naturalHeight), dw = im.naturalWidth * s, dh = im.naturalHeight * s, dx = 600 - dw / 2, dy = 290 - dh / 2;
    g.drawImage(im, dx, dy, dw, dh);
    if (p.stensen && P.d.mark) {   // 이하선관 입구가 붉게 부음(볼거리)
      const mx = dx + P.d.mark[0] * dw, my = dy + P.d.mark[1] * dh, r = 0.09 * dw;
      g.globalCompositeOperation = 'multiply';
      const gr = g.createRadialGradient(mx, my, 2, mx, my, r); gr.addColorStop(0, 'rgba(200,40,40,.95)'); gr.addColorStop(0.5, 'rgba(215,70,70,.7)'); gr.addColorStop(1, 'rgba(230,120,120,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(mx, my, r, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
    }
    g.restore();
    g.save(); g.globalAlpha = k;
    g.strokeStyle = 'rgba(232,215,166,.6)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x0, y0, bw, bh, 22); g.stroke();
    note(g, '볼 안쪽 점막(어금니 맞은편) — 동그라미를 다시 누르면 닫힘', 600, y0 + bh + 26);
    const cr = '공개 임상 사진: ' + P.d.credit + ' (자름' + (p.stensen ? '·입구 발적은 덧칠' : '') + ')';
    g.fillStyle = 'rgba(6,10,12,.65)'; g.beginPath(); g.roundRect(x0 + bw - 12 - cr.length * 6.4, y0 + bh - 30, cr.length * 6.4 + 4, 22, 6); g.fill();
    txt(g, cr, x0 + bw - 14, y0 + bh - 14, { size: 12, c: 'rgba(232,215,166,.85)', al: 'right' });
    g.restore();
  }
  S.mouth = {
    pts() { return [{ k: 'cheek', x: 330, y: 330, n: '볼 안쪽 점막 보기(볼을 젖혀서)' }]; }, hint: '입을 크게 벌리게 하고 혀·점막·잇몸을 살펴보세요. 왼쪽 동그라미 = 볼 안쪽 점막 확대',
    exam(q) {
      const on = !(this.cheek && this.cheek.p === this.p && this.cheek.on);
      this.cheek = { p: this.p, on, t0: this.t };
      if (!on) return {};
      const p = this.p;
      return { felt: p.koplik ? '어금니 맞은편 볼 점막에 붉은 바탕 위로 모래알 같은 작은 흰 점들이 보임.' : p.stensen ? '어금니 맞은편 이하선관 입구가 붉게 부어 있음.' : '볼 점막 분홍빛, 이하선관 입구 정상.', say: '' };
    },
    draw(g) {
      S.mouth.mouthBase.call(this, g);
      if (this.cheek && this.cheek.p === this.p && this.cheek.on) cheekZoom(this, g);
    },
    mouthBase(g) {
      const p = this.p, sk = this.skin(), rnd = BE.mulberry(21);
      floor(g, 540);
      const im = entImg(this, mouthKey(this, p));
      if (im) { entDraw(g, im, false, '입안(앞에서)'); return; }
      ell(g, 600, 300, 330, 250, sk, LINE);
      const lip = p.lips ? '#c0302a' : mix(sk, '#b24a4a', 0.5);
      ell(g, 600, 300, 290, 200, lip);
      if (p.lips || p.dry) { g.strokeStyle = 'rgba(80,20,20,.6)'; g.lineWidth = 1.5; for (let i = 0; i < 14; i++) { const a = rnd() * 6.28; g.beginPath(); g.moveTo(600 + Math.cos(a) * 285, 300 + Math.sin(a) * 196); g.lineTo(600 + Math.cos(a) * 265, 300 + Math.sin(a) * 178); g.stroke(); } }
      const muc = mix(p.erosion ? '#d05a5a' : '#d9737a', '#efd8d4', clamp(p.pale || 0, 0, 1) * 0.8);
      ell(g, 600, 300, 262, 172, muc);
      ell(g, 600, 205, 170, 70, mix(muc, '#ffffff', 0.12));
      if (p.petech) dots(g, rnd, 22, 600, 200, 140, 50, 3, '#a01818');
      ell(g, 600, 345, 120, 70, '#5a1c1e');
      for (let i = -5; i <= 5; i++) { const x = 600 + i * 34, y = 140 + Math.abs(i) * Math.abs(i) * 2.2; rrect(g, x - 15, y - 10, 30, 30, 6, '#f2ede2', 'rgba(0,0,0,.15)'); }
      if (p.gum) { g.strokeStyle = '#b02020'; g.lineWidth = 6; g.beginPath(); for (let i = -5; i <= 5; i++) { const x = 600 + i * 34, y = 132 + Math.abs(i) * Math.abs(i) * 2.2; i === -5 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
      if (p.pigment) { for (const [x, y] of [[400, 300], [800, 290], [560, 128]]) ell(g, x, y, 30, 16, 'rgba(90,60,50,.55)'); }
      const big = p.bigtongue ? 1 + 0.25 * p.bigtongue : 1, tc = p.glossitis ? mix('#d06a6a', '#e03a3a', p.glossitis) : p.straw ? '#d8343a' : mix('#d98585', '#efd2cc', clamp(p.pale || 0, 0, 1) * 0.6);
      g.save(); g.beginPath(); g.ellipse(600, 400, 150 * big, 95 * big, 0, Math.PI, 2 * Math.PI); g.lineTo(600 + 150 * big, 460); g.lineTo(600 - 150 * big, 460); g.closePath(); g.fillStyle = tc; g.fill(); g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; g.stroke(); g.clip();
      if (!p.glossitis) dots(g, rnd, p.straw ? 60 : 140, 600, 400, 140 * big, 80 * big, p.straw ? 4 : 1.6, p.straw ? '#a8101a' : 'rgba(255,255,255,.35)');
      if (p.tongue_fasc) { g.strokeStyle = 'rgba(120,40,40,.45)'; g.lineWidth = 2; for (let i = 0; i < 12; i++) { const x = 480 + rnd() * 240, y = 330 + rnd() * 100, ph = Math.sin(this.t * 9 + i * 1.7); if (ph > 0.3) { g.beginPath(); g.arc(x, y, 6 + ph * 4, 0, 3.1); g.stroke(); } } }
      if (!p.dry) { g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(560, 340, 40, 12, -0.2, 0, 7); g.fill(); }
      g.restore();
      g.strokeStyle = 'rgba(90,20,30,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(600, 320 - 10 * big); g.lineTo(600, 420); g.stroke();
      if (p.bigtongue) { g.strokeStyle = 'rgba(90,20,30,.4)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(600 - 140 * big + 6, 365 + i * 10, 6, -1.2, 1.2); g.stroke(); g.beginPath(); g.arc(600 + 140 * big - 6, 365 + i * 10, 6, 1.9, 4.4); g.stroke(); } }
      if (p.ulcer) for (const [x, y] of [[430, 360], [770, 330], [520, 465]]) { ell(g, x, y, 20, 15, '#b8303a'); ell(g, x, y, 13, 9, '#efe3b8'); }
      if (p.erosion) for (const [x, y] of [[420, 270], [790, 260]]) ell(g, x, y, 34, 22, 'rgba(200,30,40,.5)');
      if (p.koplik) for (const cx of [395, 805]) dots(g, rnd, 14, cx, 300, 22, 18, 2.6, '#f4f4ee');
      if (p.stensen) for (const cx of [395, 805]) { ell(g, cx, 230, 10, 8, '#c02a30'); ell(g, cx, 230, 3, 3, '#f0d0c0'); }
      if (p.blood) ell(g, 680, 470, 50, 16, 'rgba(140,10,10,.8)');
      if (p.saliva) ell(g, 600, 480, 160, 20, 'rgba(220,235,245,.5)');
      if (!p.dry) { g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(430, 250, 30, 10, -0.5, 0, 7); g.fill(); }
      note(g, '입안(앞에서)', 600, 575);
    },
  };

  // ================================================================ 인후
  function throatKey(p) {
    const red = p.red || 0;
    return p.blood ? 'throat_blood' : p.bulge ? 'throat_pta' : p.exud ? 'throat_exudate' : p.crowded ? 'throat_crowded'
      : red >= 0.55 ? 'throat_red2' : red >= 0.25 || (p.tons || 1) >= 2 ? 'throat_red1' : 'throat_normal';
  }
  // 설압자로 혀 누르기: 누르기 전엔 혀가 올라와 목 안쪽(편도·인두 뒷벽)을 가림 → 설압자가 들어와 혀를 눌러 내리면 보임.
  // clip = 입안 자리(사진 사각형 또는 코드 그림 타원). 혀·설압자는 코드 그림(사진 위에 겹침)
  function tongueHint(e, g, k) { void e;
    if (k < 0) { g.save(); g.fillStyle = 'rgba(8,14,16,.72)'; g.beginPath(); g.roundRect(380, 440, 440, 40, 10); g.fill(); txt(g, '혀가 올라와 목 안쪽이 가려져 있습니다 — 설압자로 눌러 보세요', 600, 466, { size: 15, c: '#e8d7a6', al: 'center' }); g.restore(); }
  }
  function tongueCover(e, g, clip, box) {
    // 처음 누른 때부터(진찰하기를 다시 눌러도 처음부터 다시 하지 않음). 다 누르면 혀는 아래에 눌린 채로 남음
    const k = e.tdep && e.tdep.p === e.p ? e.t - e.tdep.t0 : -1, press = k < 0 ? 0 : ease(k / 1.1);
    const tg = box && entImg(e, 'throat_tongue');         // 실사 혀(ChatGPT): 첫 화면은 혀가 목 안쪽을 가리고, 설압자로 누르면 내려감
    if (tg) { g.save(); clip(); g.clip(); g.drawImage(tg, box[0], box[1] + press * box[3] * 0.72, box[2], box[3]); g.restore(); tongueHint(e, g, k); return; }
    g.save(); clip(); g.clip();
    const top = 215 + press * 255, cx = 600;
    const gr = g.createLinearGradient(0, top, 0, top + 260); gr.addColorStop(0, '#d98886'); gr.addColorStop(1, '#b4605e');
    g.fillStyle = gr; g.beginPath(); g.moveTo(cx - 420, 620); g.lineTo(cx - 420, top + 170);
    g.bezierCurveTo(cx - 300, top - 10, cx - 120, top - 30, cx, top - 30); g.bezierCurveTo(cx + 120, top - 30, cx + 300, top - 10, cx + 420, top + 170);
    g.lineTo(cx + 420, 620); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(110,40,40,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, top - 10); g.quadraticCurveTo(cx - 4, top + 120, cx, top + 260); g.stroke();
    const rnd = BE.mulberry(77); g.fillStyle = 'rgba(255,235,235,.25)';
    for (let i = 0; i < 120; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()); g.beginPath(); g.arc(cx + Math.cos(a) * r * 300, top + 120 + Math.sin(a) * r * 110, 1.8, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(cx - 90, top + 30, 70, 14, -0.15, 0, 7); g.fill();
    // 설압자(나무): 아래에서 들어와 혀 가운데를 누름
    if (k >= 0) {
      const tip = top + 60, len = Math.min(1, k / 0.35);
      g.save(); g.translate(cx, 640 - (640 - tip) * len);
      g.fillStyle = '#e4d1a4'; g.strokeStyle = 'rgba(90,70,40,.55)'; g.lineWidth = 2;
      g.beginPath(); g.roundRect(-46, 0, 92, 640, 46); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(150,120,70,.35)'; g.lineWidth = 1.5; for (const d of [-22, 4, 26]) { g.beginPath(); g.moveTo(d, 30); g.lineTo(d + 3, 600); g.stroke(); }
      g.restore();
    }
    g.restore();
    tongueHint(e, g, k);
  }
  // 설압자로 본 목 안 — 그림 파라미터를 그대로 말로(질환 이름 없이, 그림에 그린 것만)
  function throatFelt(p) {
    const red = p.red || 0, tons = clamp(p.tons || 1, 1, 4), side = (s) => s === 'R' ? '오른쪽' : '왼쪽', f = [];
    if (p.trismus) f.push('입이 잘 벌어지지 않음.');
    if (p.bulge) f.push(`${side(p.bulge)} 편도 위 입천장(연구개)이 부어 불룩함.`);
    if (p.uvula || p.bulge) f.push(`목젖이 ${side(p.uvula || (p.bulge === 'R' ? 'L' : 'R'))}으로 밀려 있음.`);
    f.push(red >= 0.55 ? '편도와 목 뒷벽이 진하게 붉음.' : red >= 0.25 ? '편도와 목 뒷벽이 약간 붉음.' : '목 안 점막은 분홍빛.');
    f.push(tons >= 4 ? '양쪽 편도가 매우 커서 가운데서 거의 맞닿음.' : tons === 3 ? '양쪽 편도가 커서 목구멍을 절반 넘게 가림.' : tons === 2 ? '편도가 앞기둥 밖으로 조금 나와 있음.' : '편도는 앞기둥 안쪽에 있어 작음.');
    if (p.exud) f.push('편도 위에 흰 삼출물이 덮여 있음.');
    if (p.palate_pet) f.push('입천장에 작은 붉은 점들이 있음.');
    if (p.blood) f.push('목 뒷벽으로 피가 흘러내림.');
    if (p.crowded) f.push('목젖과 연구개가 낮아 목 안이 좁아 보임.');
    if (p.drool) f.push('침을 삼키지 못해 흘림.');
    return f.join(' ');
  }
  function tdep(e) { if (!e.tdep || e.tdep.p !== e.p) e.tdep = { p: e.p, t0: e.t }; return { say: '아—', felt: throatFelt(e.p) }; }
  S.throat = {
    pts() { return this.p.noexam ? [] : [{ k: 'tdep', x: 600, y: 512, n: '설압자로 혀를 누르고 “아—” 해 보세요' }]; },
    hint: '아래 동그라미(설압자)를 누르면 혀를 누르고 "아—" 하게 합니다',
    exam() { return tdep(this); }, auto() { return tdep(this); },
    draw(g) {
      const p = this.p, sk = this.skin(), rnd = BE.mulberry(31);
      floor(g, 540);
      if (p.noexam) { face(this, g, 600, 280, 190, { drool: 1, open: 0.12, gy: 0.2 }); note(g, '앞으로 몸을 숙이고 앉아 있음 · 입을 벌려 보라고만 하고 설압자는 대지 않음', 600, 560); return; }
      const im = entImg(this, throatKey(p));
      if (im) { const b = entDraw(g, im, p.bulge === 'R', '입안 뒤쪽(인두) · 아래 = 설압자'); tongueCover(this, g, () => { g.beginPath(); g.roundRect(b[0], b[1], b[2], b[3], 26); }, b); return; }   // 농양 사진은 환자 왼쪽 → 오른쪽이면 반전
      const open = p.trismus ? 0.35 : 1;
      ell(g, 600, 300, 330, 250 * Math.max(open, 0.55), sk, LINE);
      ell(g, 600, 300, 290, 205 * open, mix(sk, '#b24a4a', 0.5));
      g.save(); g.beginPath(); g.ellipse(600, 300, 262, 178 * open, 0, 0, 7); g.clip();
      const red = clamp(p.red || 0, 0, 1), wall = mix('#d88a86', '#d0302a', red);
      g.fillStyle = mix('#c86a6a', '#c02a26', red * 0.8); g.fillRect(300, 100, 600, 420);
      g.fillStyle = '#3a1012'; g.beginPath(); g.moveTo(420, 420); g.quadraticCurveTo(420, 230, 600, 225); g.quadraticCurveTo(780, 230, 780, 420); g.closePath(); g.fill();
      ell(g, 600, 340, 120, 90, wall);
      if (p.blood) { g.strokeStyle = 'rgba(120,10,10,.8)'; g.lineWidth = 8; g.beginPath(); g.moveTo(560, 270); g.quadraticCurveTo(570, 340, 550, 420); g.stroke(); }
      g.fillStyle = mix('#e0989a', '#d8403a', red * 0.6); g.beginPath(); g.moveTo(300, 100); g.lineTo(900, 100); g.lineTo(900, 200); g.quadraticCurveTo(780, 200, 700, 250); g.quadraticCurveTo(600, 215, 500, 250); g.quadraticCurveTo(420, 200, 300, 200); g.closePath(); g.fill();
      if (p.palate_pet) dots(g, rnd, 26, 600, 175, 200, 30, 3, '#9a1010');
      const bulge = p.bulge === 'L' ? 1 : p.bulge === 'R' ? -1 : 0;
      if (bulge) ell(g, 600 + bulge * 120, 215, 110, 60, mix('#e0989a', '#d8403a', 0.7));
      const ux = 600 + (p.uvula === 'R' ? -40 : p.uvula === 'L' ? 40 : 0) - (p.uvula ? 0 : bulge * 35);
      g.fillStyle = mix('#e0989a', '#d8403a', red * 0.6); g.beginPath(); g.moveTo(ux - 22, 210); g.quadraticCurveTo(ux - 22, 285, ux, 290); g.quadraticCurveTo(ux + 22, 285, ux + 22, 210); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 2; g.stroke();
      const tons = clamp(p.tons || 1, 1, 4);
      for (const [, d] of SIDES) {
        const w = [0, 30, 60, 95, 125][tons], x = 600 + d * (190 - w * 0.55);
        g.strokeStyle = 'rgba(120,30,30,.5)'; g.lineWidth = 8; g.beginPath(); g.moveTo(600 + d * 230, 210); g.quadraticCurveTo(600 + d * 210, 330, 600 + d * 230, 430); g.stroke();
        if (tons > 1) {
          ell(g, x, 330, w * 0.75, 70, mix('#d27a76', '#c8302a', red), 'rgba(0,0,0,.2)');
          g.fillStyle = 'rgba(80,10,10,.35)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * w * 0.8, 300 + rnd() * 60, 3, 0, 7); g.fill(); }
          if (p.exud) for (let i = 0; i < 4; i++) ell(g, x + (rnd() - 0.5) * w * 0.8, 300 + rnd() * 60, 12 + rnd() * 8, 8, '#efe6c6');
        }
      }
      rrect(g, 470, 430, 260, 40, 10, '#d8cba8');
      g.restore();
      if (p.drool) { g.fillStyle = 'rgba(220,235,245,.6)'; g.beginPath(); g.ellipse(700, 520, 22, 40, 0, 0, 7); g.fill(); }
      tongueCover(this, g, () => { g.beginPath(); g.ellipse(600, 300, 262, 178 * open, 0, 0, 7); });
      note(g, '입안 뒤쪽(인두) · 아래 = 설압자', 600, 575);
    },
  };

  // ================================================================ 림프절·갑상선 — 목·윗몸 그림
  const NODE = { occ: [520, 150, '뒤통수·귀 뒤'], cerv_R: [552, 215, '오른쪽 앞목'], cerv_L: [648, 215, '왼쪽 앞목'], post_R: [528, 245, '오른쪽 뒷목'], post_L: [672, 245, '왼쪽 뒷목'], supra_R: [505, 292, '오른쪽 쇄골 위'], supra_L: [695, 292, '왼쪽 쇄골 위'], ax_R: [395, 370, '오른쪽 겨드랑이'], ax_L: [805, 370, '왼쪽 겨드랑이'], ing_R: [530, 520, '오른쪽 서혜부'], ing_L: [670, 520, '왼쪽 서혜부'] };
  function upper(e, g, o = {}) {
    const sk = e.skin();
    floor(g, 590); g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2;
    g.beginPath(); g.moveTo(370, 600); g.lineTo(360, 330); g.quadraticCurveTo(370, 280, 470, 272); g.lineTo(730, 272); g.quadraticCurveTo(830, 280, 840, 330); g.lineTo(830, 600); g.closePath(); g.fill(); g.stroke();
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(600 + d * 240, 320); g.quadraticCurveTo(600 + d * 300, 420, 600 + d * 305, 600); g.lineTo(600 + d * 245, 600); g.lineTo(600 + d * 225, 390); g.closePath(); g.fill(); g.stroke(); }
    g.fillRect(548, 170, 104, 105); g.beginPath(); g.moveTo(548, 175); g.lineTo(548, 274); g.moveTo(652, 175); g.lineTo(652, 274); g.stroke();
    g.strokeStyle = 'rgba(90,50,30,.25)'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(600 + d * 48, 190); g.lineTo(600 + d * 12, 274); g.stroke(); g.beginPath(); g.moveTo(600 + d * 20, 286); g.quadraticCurveTo(600 + d * 90, 276, 600 + d * 150, 292); g.stroke(); }
    face(e, g, 600, 100, 92, Object.assign({ code: true }, o.face));
    g.fillStyle = '#5f7f9a'; g.fillRect(360, 500, 480, 100);
    g.fillStyle = sk; g.strokeStyle = LINE; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(600 + d * 4, 600); g.lineTo(600 + d * 4, 540); g.lineTo(600 + d * 110, 500); g.lineTo(600 + d * 160, 600); g.closePath(); g.fill(); }
    g.fillStyle = '#5f7f9a'; g.beginPath(); g.moveTo(360, 500); g.lineTo(840, 500); g.lineTo(840, 520); g.lineTo(600, 545); g.lineTo(360, 520); g.closePath(); g.fill();
  }
  // 앞모습 실사 사진(성인)이 있으면 그 위에: 림프절 자리는 사진의 턱·쇄골·젖꼭지 높이(marks)와 머리 길이로 옮김(눈금 사진을 보고 비율을 잡음)
  function nodeAt(e) {
    const ph = e.photo(); if (!ph || !ph.marks || !ph.marks.chin) return NODE;
    const m = ph.marks, hh = m.chin - 10, nk = m.clav - m.chin, at = (dx, y) => [CX + dx * hh, y];
    const out = {};
    for (const [k, v] of Object.entries(NODE)) {
      const d = k.endsWith('_R') ? -1 : 1, xy = {
        occ: at(-0.40, 10 + 0.66 * hh), cerv: at(d * 0.19, m.chin + 0.4 * nk), post: at(d * 0.42, m.chin + 0.6 * nk),
        supra: at(d * 0.32, m.clav + 0.1 * hh), ax: at(d * 0.74, m.nip + 0.03 * hh), ing: at(d * 0.42, m.nip + 1.35 * hh) }[k.split('_')[0]];
      out[k] = [xy[0], xy[1], v[2]];
    }
    return out;
  }
  S.lymph = {
    pts() { return Object.entries(nodeAt(this)).map(([k, v]) => ({ k, x: v[0], y: v[1], n: v[2] + ' 림프절 만지기' })); },
    draw(g) {
      const ph = this.photo(), N = nodeAt(this);
      if (ph) this.photoBody(g, ph); else upper(this, g);
      // 1.5 cm 이상은 눈으로도 볼록. 사진이면 그 자리를 살짝 부풀림
      for (const n of this.p.nodes || []) { const v = N[n.site]; if (!v || n.cm < 1.5) continue; if (ph) this.photoBulge(g, v[0], v[1], 5 * n.cm, 4.5 * n.cm, 0.18); else ell(g, v[0], v[1], 7 * n.cm, 6 * n.cm, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.25)'); }
    },
    exam(q) {
      const n = (this.p.nodes || []).find(x => x.site === q.k);
      if (!n) return { felt: '만져지는 림프절이 없음(또는 콩알보다 작고 말랑함).' };
      const feel = n.hard ? '돌처럼 단단하고' : n.rubbery ? '고무처럼 탄력 있고' : '말랑하고';
      return { felt: `약 ${n.cm} cm 크기, ${feel} ${n.fixed ? '주변 조직에 붙어 잘 움직이지 않음' : '손가락 아래에서 잘 움직임'}${n.tender ? ', 누르면 아파함' : ', 누를 때 아프지 않음'}.`, say: n.tender ? '아, 거기 누르니까 아파요.' : '' };
    },
  };
  // 갑상선: 실사 앞모습에서 목이 작아 2.4배 확대(목 가운데 → 화면 가운데)
  function thyZoom(e) {
    const ph = e.photo(), m = ph && ph.marks; if (!m || !m.chin) return null;
    const hh = m.chin - 10, nk = m.clav - m.chin, Z = 2.4, cy = m.chin + 0.5 * nk;
    return { ph, m, hh, nk, Z, cy, to: (x, y) => ({ x: CX + (x - CX) * Z, y: 300 + (y - cy) * Z }) };
  }
  S.thyroid = {
    pts() {
      const z = thyZoom(this);
      if (z) { const { m, hh, nk } = z;   // 실사 사진: 목(턱~쇄골) 아래쪽, 확대한 화면 좌표로
        return [['R', -0.13, 0.95, '갑상선 오른쪽 엽 (침을 삼키게 하며)'], ['I', 0, 1.12, '갑상선 협부'], ['L', 0.13, 0.95, '갑상선 왼쪽 엽']]
          .map(([k, dx, f, n]) => Object.assign({ k, n }, z.to(CX + dx * hh, m.chin + f * nk))); }
      return [{ k: 'R', x: 568, y: 245, n: '갑상선 오른쪽 엽 (침을 삼키게 하며)' }, { k: 'I', x: 600, y: 258, n: '갑상선 협부' }, { k: 'L', x: 632, y: 245, n: '갑상선 왼쪽 엽' }];
    },
    hint: '동그라미를 누르면 침을 삼키게 하며 만집니다',
    draw(g) {
      const k = this.since(), up = k < 2 ? Math.sin(Math.PI * k / 2) * 14 : 0, sz = this.p.size || 0;
      const z = thyZoom(this);
      if (z) {   // 실사: 목을 확대. 커진 갑상선은 목 아래쪽을 부풀림(삼키면 살짝 올라감)
        const { ph, m, hh, nk } = z;
        g.save(); g.translate(CX, 300); g.scale(z.Z, z.Z); g.translate(-CX, -z.cy);
        this.photoBody(g, ph, true);
        if (sz >= 0.3) {
          const y = m.chin + 1.0 * nk - up * 0.15, rx = (0.17 + sz * 0.12) * hh, ry = (0.09 + sz * 0.05) * hh;
          this.photoBulge(g, CX, y, rx, ry, 0.15 + sz * 0.45);
          // 부푼 곳 그늘(위는 밝게, 아래 가장자리는 어둡게) — 사진 확대만으로는 평평해 보여서
          const gr = g.createRadialGradient(CX, y - ry * 0.4, ry * 0.2, CX, y, rx);
          gr.addColorStop(0, `rgba(255,240,225,${0.10 + sz * 0.1})`); gr.addColorStop(0.75, 'rgba(255,240,225,0)'); gr.addColorStop(0.9, `rgba(80,40,25,${0.05 + sz * 0.06})`); gr.addColorStop(1, 'rgba(80,40,25,0)');
          g.save(); g.translate(CX, y); g.scale(1, ry / rx); g.translate(-CX, -y); g.fillStyle = gr; g.beginPath(); g.arc(CX, y, rx, 0, 7); g.fill(); g.restore();
        }
        g.restore();
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
        if (k < 2) note(g, '꿀꺽 — 침 삼키기', 600, 560);
        return;
      }
      upper(this, g);
      g.save(); g.translate(0, -up);
      if (this.look().male && this.look().age !== 'c') ell(g, 600, 212, 12, 9, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.2)');
      if (sz >= 0.3) for (const d of [-1, 1]) ell(g, 600 + d * (20 + sz * 14), 248, 15 + sz * 20, 20 + sz * 20, 'rgba(255,255,255,.1)', 'rgba(0,0,0,.22)');
      g.restore();
      if (k < 2) note(g, '꿀꺽 — 침 삼키기', 600, 330);
    },
    exam() {
      const p = this.p, sz = p.size || 0;
      if (!sz && !p.nodule) return { felt: '작고 부드러우며 삼킬 때 부드럽게 올라감. 결절·압통 없음.', say: '(꿀꺽)' };
      const s = sz >= 0.7 ? '눈에 띄게 커져 있고' : sz >= 0.5 ? '양쪽 엽이 커져 만져지고' : '약간 커진 느낌이고';
      return { felt: `${s} ${p.nodule === 'multi' ? '울퉁불퉁한 결절이 여러 개 만져짐' : '표면은 고름'}${p.firm ? ', 단단함' : ', 부드러움'}. 삼킬 때 함께 올라감.`, say: '(꿀꺽)' };
    },
  };

  // ================================================================ 흉부 시진·촉진 — 숨쉬기 애니메이션
  function breath(e) {
    const p = e.p, rr = p.rr || 14, ph = (e.t * rr / 60) % 1, a = ph < 0.4 ? ease(ph / 0.4) : 1 - ease((ph - 0.4) / 0.6);
    const A = p.pattern === 'kussmaul' ? 1.9 : p.pattern === 'shallow' ? 0.45 : p.exp || 1;
    return { a, ph, R: a * A * (p.lag === 'R' ? 0.35 : 1), L: a * A * (p.lag === 'L' ? 0.35 : 1) };
  }
  function chestBody(e, g, b) {
    floor(g, 470);
    for (const [k, d] of SIDES) {
      g.save(); g.beginPath(); d < 0 ? g.rect(0, 0, CX, H) : g.rect(CX, 0, W - CX, H); g.clip();
      g.translate(CX, 470); g.scale(1 + b[k] * 0.035, 1 + b[k] * 0.012); g.translate(-CX, -470); e.body(g); g.restore();
    }
    const p = e.p;
    const pm = (e.photo() || {}).marks;   // 실사 사진이면 목(턱~쇄골) 위에 그림
    if (p.access) { g.strokeStyle = `rgba(90,50,30,${0.15 + 0.55 * b.a})`; g.lineWidth = 3; for (const d of [-1, 1]) { g.beginPath(); if (pm) { g.moveTo(CX + d * 30, pm.chin + 2); g.lineTo(CX + d * 12, pm.clav + 2); } else { g.moveTo(CX + d * 22, 132); g.lineTo(CX + d * 6, 172); } g.stroke(); } }
    if (p.retract && b.a > 0.2) {
      g.strokeStyle = `rgba(70,30,20,${0.5 * b.a})`; g.lineWidth = 2.5;
      for (const d of [-1, 1]) { for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(CX + d * 30, 225 + i * 28); g.quadraticCurveTo(CX + d * 75, 235 + i * 28, CX + d * 115, 228 + i * 28); g.stroke(); } g.beginPath(); g.moveTo(CX + d * 15, 352); g.quadraticCurveTo(CX + d * 70, 395, CX + d * 118, 372); g.stroke(); }
      ell(g, CX, 176, 14, 7 * b.a, `rgba(70,30,20,${0.45 * b.a})`);
    }
    const tx = CX + (p.trachea === 'L' ? 9 : p.trachea === 'R' ? -9 : 0), ph = e.photo();
    if (ph) {   // 실사 사진: 얼굴은 사진 그대로, 기관 위치만 목에 표시(치우쳤을 때)
      if (p.cyan) {   // 입술 청색증: 입 위치 = 턱에서 머리 길이(10~턱)의 13% 위(사진을 보고 잼), 보라색을 곱함
        const m = ph.marks, my = m.chin - 0.13 * (m.chin - 10), rx = 0.09 * (m.chin - 10);
        g.save(); g.globalCompositeOperation = 'multiply'; g.translate(CX, my); g.scale(1, 0.4);
        const gr = g.createRadialGradient(0, 0, rx * 0.4, 0, 0, rx); gr.addColorStop(0, 'rgba(120,110,190,.9)'); gr.addColorStop(1, 'rgba(120,110,190,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
      }
      if (p.trachea) { const m = ph.marks; g.strokeStyle = 'rgba(90,50,30,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(tx - 9, m.chin + 10); g.lineTo(tx - 9, m.clav); g.moveTo(tx + 9, m.chin + 10); g.lineTo(tx + 9, m.clav); g.stroke(); }
      return;
    }
    g.strokeStyle = 'rgba(90,50,30,.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(tx - 9, 140); g.lineTo(tx - 9, 172); g.moveTo(tx + 9, 140); g.lineTo(tx + 9, 172); g.stroke();
    face(e, g, CX, 80, 60, { code: true, cyan: p.cyan, pursed: p.pursed && b.ph > 0.4, flare: p.nasal ? b.a * 1.2 : 0, open: p.pattern === 'kussmaul' ? b.a * 0.3 : 0 });
  }
  function stopwatch(g, t) { const s = Math.floor(t % 60); ell(g, 1110, 70, 34, 34, '#1a2529', 'rgba(150,200,190,.5)'); g.strokeStyle = '#e8d7a6'; g.lineWidth = 3; g.beginPath(); g.moveTo(1110, 70); g.lineTo(1110 + Math.sin(s / 60 * 6.283) * 26, 70 - Math.cos(s / 60 * 6.283) * 26); g.stroke(); txt(g, s + '초', 1110, 125, { al: 'center', size: 14, c: '#93a8a3' }); }
  BE.draw.stopwatch = stopwatch;
  S.chest = {
    pts() { return []; }, hint: '숨 쉬는 모양과 횟수를 보세요(초시계로 30초 세기)',
    draw(g) {
      const p = this.p, b = breath(this); chestBody(this, g, b);
      stopwatch(g, this.t);
      ell(g, 1050, 320, 70, 70, '#1a2529', 'rgba(150,200,190,.35)'); note(g, '옆에서 본 가슴(앞뒤 두께)', 1050, 412);
      const ap = (p.barrel ? 46 : 30) * (1 + 0.04 * b.a);
      ell(g, 1050, 320, ap, 52, this.skin(), LINE);
      if (p.orthopnea) note(g, '침대를 세워 앉아 있음', 1050, 440);
    },
  };
  S.cpalp = {
    pts() { return Object.entries(BE.LUNG).map(([k, v]) => ({ k, x: v[0], y: v[1], n: { RU: '오른쪽 위', LU: '왼쪽 위', RM: '오른쪽 가운데', LM: '왼쪽 가운데', RL: '오른쪽 아래', LL: '왼쪽 아래' }[k] + ' — 촉각 진탕음("일, 이, 삼" 하게 하며)' })); },
    hint: '아래 가슴에 댄 양손 엄지가 숨쉴 때 벌어집니다 · 동그라미 = 촉각 진탕음',
    draw(g) {
      const b = breath(this); chestBody(this, g, b);
      for (const [k, d] of SIDES) { const x = CX + d * (8 + b[k] * 14); g.save(); g.translate(x, 395); g.scale(d, 1); rrect(g, 0, -30, 110, 60, 26, '#a9cbe6', 'rgba(0,0,0,.3)'); rrect(g, -6, -10, 46, 18, 9, '#b8d6ee', 'rgba(0,0,0,.3)'); g.restore(); }
      g.strokeStyle = 'rgba(232,215,166,.6)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(CX, 360); g.lineTo(CX, 430); g.stroke(); g.setLineDash([]);
    },
    exam(q) { const z = (this.p.zones || {})[q.k]; return { say: '일, 이, 삼…', felt: z === 'up' ? '손바닥에 울리는 진동이 반대쪽보다 크게 느껴짐.' : z === 'down' ? '손바닥에 울리는 진동이 약하게 느껴짐.' : '진동이 반대쪽과 같게 느껴짐.' }; },
  };

  // ================================================================ 유방(도식)
  function breastDiagram(e, g) {
    const p = e.p, sk = e.skin(); floor(g, 540);
    for (const [k, d] of SIDES) {
      const x = CX + d * 190, y = 290, s = p[k] || {}, male = p.gyneco || e.look().male;
      ell(g, x, y, 140, 140, mix(sk, '#c0504a', s.skin === 'red' ? 0.35 : 0), LINE);
      g.strokeStyle = 'rgba(150,200,190,.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 140, y); g.lineTo(x + 140, y); g.moveTo(x, y - 140); g.lineTo(x, y + 140); g.stroke();
      if (s.skin === 'peau') { const rnd = BE.mulberry(41); g.save(); g.beginPath(); g.arc(x, y, 138, 0, 7); g.clip(); dots(g, rnd, 160, x + d * 40, y + 30, 90, 80, 2, 'rgba(90,50,30,.4)'); g.restore(); }
      if (p.gyneco) ell(g, x, y, 50, 46, 'rgba(255,255,255,.1)', 'rgba(0,0,0,.18)');
      ell(g, x, y, male ? 18 : 26, male ? 18 : 26, mix(sk, '#7a4a3a', 0.5));
      if (s.nipple === 'retract') { g.strokeStyle = '#3a1a12'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.stroke(); } else ell(g, x, y, 7, 7, mix(sk, '#5a3020', 0.6));
      note(g, k === 'R' ? '오른쪽' : '왼쪽', x, 460); note(g, '12시', x, y - 150); note(g, d < 0 ? '9시(바깥)' : '3시(바깥)', x + d * 175, y + 4);
    }
    note(g, '도식(실제 사진 아님) · 시계 방향 = 검사자가 보는 방향', CX, 520);
  }
  const Q = [['uo', '위 바깥'], ['ui', '위 안쪽'], ['lo', '아래 바깥'], ['li', '아래 안쪽'], ['c', '젖꼭지 아래']];
  S.breast = { pts() { return []; }, draw(g) { breastDiagram(this, g); }, hint: '팔을 내리고 → 머리 위로 → 허리에 손을 짚게 하며 좌우를 비교합니다' };
  S.breastp = {
    pts() {
      const out = [];
      for (const [k, d] of SIDES) {
        const x = CX + d * 190;
        for (const [q, n] of Q) { const ox = q === 'c' ? 0 : (q[1] === 'o' ? d : -d) * 70, oy = q === 'c' ? 0 : (q[0] === 'u' ? -70 : 70); out.push({ k: k + '.' + q, x: x + ox, y: 290 + oy, n: `${k === 'R' ? '오른쪽' : '왼쪽'} 유방 ${n}` }); }
        out.push({ k: k + '.ax', x: CX + d * 380, y: 200, n: `${k === 'R' ? '오른쪽' : '왼쪽'} 겨드랑이` });
      }
      return out;
    },
    draw(g) { breastDiagram(this, g); },
    exam(q) {
      const [k, part] = q.k.split('.'), s = this.p[k] || {}, d = k === 'R' ? -1 : 1;
      if (part === 'ax') return { felt: k === 'R' && this.p.axR ? '단단한 림프절(약 1.5 cm)이 만져짐.' : '만져지는 림프절 없음.' };
      let hit = '';
      if (s.mass) {
        const a = s.mass.clock / 12 * 6.283, mx = Math.sin(a), my = -Math.cos(a), qq = (my < 0 ? 'u' : 'l') + (mx * d > 0 ? 'o' : 'i');
        if (qq === part) hit = `약 ${s.mass.cm} cm 덩어리가 만져짐 — ${{ hard: '돌처럼 단단하고 경계가 불분명하며 잘 움직이지 않음', cystic: '말랑하고 경계가 뚜렷하며 잘 움직임', rubbery: '고무처럼 탄력 있고 경계가 뚜렷하며 잘 움직임' }[s.mass.kind] || '단단함'}.`;
      }
      if (this.p.gyneco && part === 'c') hit = '젖꼭지 아래에 단추 같은 말랑한 조직이 만져짐.';
      if (this.p.galact && part === 'c') hit = (hit ? hit + ' ' : '') + '유륜 바깥쪽을 누르자 젖꼭지 여러 구멍에서 젖 같은 흰 분비물이 나옴.';   // 01-02 책 관련증례(뇌하수체샘종 젖분비)
      return { felt: (hit || '덩어리가 만져지지 않음.') + (s.warm ? ' 피부가 따뜻함.' : ''), say: s.tender ? '아, 거기 아파요.' : '' };
    },
  };

  // ================================================================ 맥박 — 누른 곳이 맥박에 맞춰 뛰고, 둥 소리
  function beats(p) {
    if (p._beats) return p._beats;
    const rnd = BE.mulberry(9), hr = p.hr || 72, arr = []; let t = 0;
    while (t < 60) { arr.push(t); t += 60 / hr * (p.irr ? 0.6 + rnd() * 0.8 : 1); }
    Object.defineProperty(p, '_beats', { value: arr, enumerable: false, configurable: true });
    return arr;
  }
  function sinceBeat(e) { const arr = beats(e.p), tt = e.t % 60; let last = arr[0]; for (const b of arr) { if (b > tt) break; last = b; } return tt - last; }
  const PULSE = { 'R.rad': [440, 215, '오른쪽 요골동맥(손목)'], 'L.rad': [760, 215, '왼쪽 요골동맥(손목)'], 'R.dp': [430, 455, '오른쪽 족배동맥(발등)'], 'L.dp': [770, 455, '왼쪽 족배동맥(발등)'] };
  // 실사 손·다리가 있으면: 왼쪽에 양 손바닥(손목 맥박), 오른쪽에 양 발(발등 맥박, 다리 사진이 없는 외형은 코드 발). 지점은 사진의 손목·발등
  function pulseLay(e) {
    const D = BE.draw, palm = D.limbPhoto(e, 'palm'), pm = palm && palm.m.palm;
    if (!pm || !pm.rad) return null;
    const legs = D.limbPhoto(e, 'legs'), lm = legs && legs.m.legs;
    const PB = { R: [80, 30, 245, 490], L: [345, 30, 245, 490] }, FB = [650, 165, 520, 377], FC = [0.12, 0.42, 0.88, 0.97];
    const pts = {}, foot = (k) => [800 + (k === 'L' ? 220 : 0), 390];
    for (const [k] of SIDES) {
      const b = PB[k]; pts[k + '.rad'] = [b[0] + (k === 'L' ? 1 - pm.rad[0] : pm.rad[0]) * b[2], b[1] + pm.rad[1] * b[3]];
      if (lm) { const f = lm[k].foot; pts[k + '.dp'] = [FB[0] + (f[0] - FC[0]) / (FC[2] - FC[0]) * FB[2], FB[1] + (f[1] - FC[1]) / (FC[3] - FC[1]) * FB[3]]; }
      else { const [x, y] = foot(k); pts[k + '.dp'] = [x, y - 20]; }
    }
    return {
      pts, draw(g) {
        for (const [k] of SIDES) { const b = PB[k]; D.limbBox(g, palm, b[0], b[1], b[2], b[3], { flip: k === 'L' }); }
        if (legs) D.limbBox(g, legs, FB[0], FB[1], FB[2], FB[3], { crop: FC });
        else for (const [k, d] of SIDES) { const [x, y] = foot(k); D.footShape(g, x, y, 55, 92, -d, e.skin()); }
        note(g, '오른손', 202, 545); note(g, '왼손', 467, 545); note(g, '손바닥을 위로 한 양 손목(엄지 쪽)', 335, 585);
        note(g, '양 발등', FB[0] + FB[2] / 2, 585);
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
      },
    };
  }
  BE.prototype.strength = function (k) { const [side, w] = k.split('.'), p = this.p; return ((p[side] || {})[w] == null ? 1 : p[side][w]) * (p.amp || 1); };
  S.pulse = {
    pts() { const L = pulseLay(this); return Object.entries(PULSE).map(([k, v]) => { const q = L ? L.pts[k] : v; return { k, x: q[0], y: q[1], n: v[2] + ' — 맥박 세기' }; }); },
    hint: '손목·발등 동그라미를 누르고 초시계로 맥박을 세어 보세요',
    draw(g) {
      const sk = this.skin(), L = pulseLay(this); floor(g, 560);
      if (L) L.draw(g);
      else for (const d of [-1, 1]) {
        limb(g, [[CX + d * 560, 200], [CX + d * 130, 200]], 70, sk); ell(g, CX + d * 95, 200, 48, 40, sk, LINE);
        g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath(); g.moveTo(CX + d * 130, 330); g.quadraticCurveTo(CX + d * 230, 330, CX + d * 230, 420); g.lineTo(CX + d * 215, 540); g.quadraticCurveTo(CX + d * 170, 560, CX + d * 125, 540); g.lineTo(CX + d * 115, 420); g.closePath(); g.fill(); g.stroke();
      }
      if (!L) { note(g, '손바닥을 위로 한 양 손목(엄지 쪽 = 안쪽)', CX, 290); note(g, '양 발등', CX, 590); }
      stopwatch(g, this.t);
      if (this.sel && PULSE[this.sel.k]) {
        const v = L ? L.pts[this.sel.k] : PULSE[this.sel.k], s = this.strength(this.sel.k), kb = sinceBeat(this);
        if (s > 0.05) { const sz = kb < 0.25 ? Math.sin(kb / 0.25 * Math.PI) : 0, m = Math.min(s, 1.6); ell(g, v[0], v[1], 14 + sz * 16 * m, 14 + sz * 16 * m, `rgba(232,120,110,${0.2 + 0.5 * sz})`); }
        finger(g, v[0], v[1], 1);
      }
    },
    exam(q) {
      const s = this.strength(q.k), p = this.p;
      if (s <= 0.05) return { felt: '맥박이 만져지지 않음.' };
      const kind = p.kind === 'bounding' ? '세게 튀어 올랐다가 빨리 꺼짐' : p.kind === 'slow_rising' ? '천천히 약하게 올라옴' : '';
      return { felt: `맥박이 ${s < 0.55 ? '약하게' : s > 1.3 ? '세게' : '보통 세기로'} 만져짐${kind ? ' — ' + kind : ''}. 리듬과 횟수는 초시계로 직접 세어 보세요.` };
    },
    tick() {
      if (!this.sel || !PULSE[this.sel.k] || this.strength(this.sel.k) <= 0.05 || !this.raf) return;
      const kb = sinceBeat(this);
      if (kb < 0.034 && this._lastBeat !== Math.round((this.t - kb) * 100)) {
        this._lastBeat = Math.round((this.t - kb) * 100);
        try { const ac = this.ctx(), o = ac.createOscillator(), gn = ac.createGain(); o.frequency.value = 70; gn.gain.setValueAtTime(0.3, ac.currentTime); gn.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.12); o.connect(gn).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.13); } catch (er) { /* 소리 못 내도 그림은 계속 */ }
      }
    },
  };

  // ================================================================ 부종 — 누르면 자국(함요)이 남았다가 회복
  const EDEMA = { 'R.shin': [430, 330, '오른쪽 정강이'], 'L.shin': [770, 330, '왼쪽 정강이'], 'R.foot': [440, 500, '오른쪽 발등'], 'L.foot': [760, 500, '왼쪽 발등'] };
  const REC = { 0: 0, 1: 4, 2: 15, 3: 40, 4: 90 };
  // 실사 다리(앉은 정강이·발, 다리 사진이 있는 외형만). 지점은 사진의 정강이 아래 1/3·발등
  function edemaLay(e) {
    const D = BE.draw, legs = D.limbPhoto(e, 'legs'), lm = legs && legs.m.legs;
    if (!lm) return null;
    const bx = 330, by = 10, bw = 560, at = (u, v) => [bx + u * bw, by + v * bw], pts = {};
    for (const [k] of SIDES) { pts[k + '.shin'] = at(...lm[k].shin); pts[k + '.foot'] = at(...lm[k].foot); }
    return { legs, lm, at, pts, box: [bx, by, bw, bw] };
  }
  // 다리 사진 한쪽(x0~x1)을 cx 둘레로 가로 s 배 넓혀 y0(0) → y1~y2(1) → y3(0) 높이에만 겹침 — 부종으로 부은 다리
  function legWiden(g, L, x0, x1, cx, ys, s) {
    if (s <= 1.001) return;
    const c = BE.scratch(5), t = c.getContext('2d'), [y0, y1, y2, y3] = ys, b = L.box;
    t.clearRect(0, 0, W, H); t.save(); t.beginPath(); t.rect(x0, 0, x1 - x0, H); t.clip();
    t.translate(cx, 0); t.scale(s, 1); t.translate(-cx, 0); BE.draw.limbBox(t, L.legs, b[0], b[1], b[2], b[3]); t.restore();
    t.globalCompositeOperation = 'destination-in';
    const gr = t.createLinearGradient(0, y0, 0, y3), f = (y) => clamp((y - y0) / (y3 - y0), 0, 1);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(f(y1), 'rgba(0,0,0,1)'); gr.addColorStop(f(y2), 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    t.fillStyle = gr; t.fillRect(x0, y0, x1 - x0, y3 - y0); t.globalCompositeOperation = 'source-over';
    g.drawImage(c, 0, 0);
  }
  // 다리 사진의 피부(불투명한 곳)에만 색을 곱함: 정체성 피부염(갈색)·긴장된 다리(붉은색). ys = [0 → 1 → 1 → 0 높이]
  function legTint(g, L, x0, x1, ys, rgb, a) {
    const c = BE.scratch(5), t = c.getContext('2d'), b = L.box, [y0, y1, y2, y3] = ys, f = (y) => clamp((y - y0) / (y3 - y0), 0, 1);
    t.clearRect(0, 0, W, H); BE.draw.limbBox(t, L.legs, b[0], b[1], b[2], b[3]); t.globalCompositeOperation = 'source-in';
    const gr = t.createLinearGradient(0, y0, 0, y3);
    gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(f(y1), `rgba(${rgb},${a})`); gr.addColorStop(f(y2), `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    t.fillStyle = gr; t.fillRect(x0, y0, x1 - x0, y3 - y0);
    t.globalCompositeOperation = 'destination-in'; t.fillStyle = '#000'; t.fillRect(x0, y0, x1 - x0, y3 - y0); t.globalCompositeOperation = 'source-over';
    g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(c, 0, 0); g.restore();
  }
  function edemaPhoto(e, g, L) {
    const p = e.p, b = L.box, mid = L.at((L.lm.R.cx + L.lm.L.cx) / 2, 0)[0];
    BE.draw.limbBox(g, L.legs, b[0], b[1], b[2], b[3]);
    for (const [k] of SIDES) {
      const m = L.lm[k], gr = p[k] || 0, x0 = k === 'R' ? b[0] : mid, x1 = k === 'R' ? mid : b[0] + b[2], cx = L.at(m.cx, 0)[0];
      const yk = L.at(0, m.knee)[1], ya = L.at(0, m.ankle)[1], yb = b[1] + b[3];
      legWiden(g, L, x0, x1, cx, [yk + (ya - yk) * 0.25, ya - 10, yb - 40, yb], 1 + gr * 0.045);   // 오목부종: 발목·발등 쪽
      if (p.calf === k) legWiden(g, L, x0, x1, cx, [yk, yk + (ya - yk) * 0.3, yk + (ya - yk) * 0.6, ya], 1.09);   // 종아리만 굵어짐
      if (p.stasis) legTint(g, L, x0, x1, [yk + (ya - yk) * 0.55, yk + (ya - yk) * 0.85, ya + 5, ya + 40], '150,95,60', 0.42);   // 발목 위 1/3 갈색
      if (p.tense === k) {   // 종아리가 팽팽하게 부음: 굵게 + 붉게 + 번들거림
        legWiden(g, L, x0, x1, cx, [yk, yk + (ya - yk) * 0.25, yk + (ya - yk) * 0.7, ya], 1.1);
        legTint(g, L, x0, x1, [yk, yk + (ya - yk) * 0.25, yk + (ya - yk) * 0.65, ya + 10], '235,150,135', 0.32);
        const gl = g.createRadialGradient(cx - 14, (yk + ya) / 2 - 20, 2, cx - 14, (yk + ya) / 2 - 20, 60); gl.addColorStop(0, 'rgba(255,255,255,.1)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gl; g.beginPath(); g.ellipse(cx - 14, (yk + ya) / 2 - 20, 18, 60, 0, 0, 7); g.fill();
      }
      note(g, k === 'R' ? '오른쪽 다리' : '왼쪽 다리', cx, 585);
    }
    txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
  }
  S.edema = {
    pts() { const L = edemaLay(this); return Object.entries(EDEMA).map(([k, v]) => { const q = L ? L.pts[k] : v; return { k, x: q[0], y: q[1], n: v[2] + ' — 5초 눌렀다 떼기' }; }); },
    hint: '정강이·발등 동그라미를 눌러 자국이 남는지 보세요',
    draw(g) {
      const p = this.p, sk = this.skin(), L = edemaLay(this); floor(g, 560);
      if (L) edemaPhoto(this, g, L);
      else for (const [k, d] of SIDES) {
        const x = CX + d * 170, gr = p[k] || 0, sw = gr * 7, calf = p.calf === k ? 18 : 0;
        g.fillStyle = p.tense === k ? mix(sk, '#d04a40', 0.4) : sk; g.strokeStyle = LINE; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x - 60 - sw, 40); g.quadraticCurveTo(x - 85 - sw - calf, 180, x - 40 - sw, 420); g.lineTo(x - 45 - sw, 470); g.quadraticCurveTo(x - 60 - sw, 540, x + d * 10, 545); g.quadraticCurveTo(x + 80 + sw, 540, x + 50 + sw, 470); g.lineTo(x + 40 + sw, 420); g.quadraticCurveTo(x + 85 + sw + calf, 180, x + 60 + sw, 40); g.closePath(); g.fill(); g.stroke();
        // 정강이뼈 선·복사뼈·발가락. 부종이 심할수록 복사뼈·힘줄 윤곽이 묻혀 안 보임
        const vis = clamp(1 - gr / 2.5, 0, 1);
        g.strokeStyle = `rgba(90,50,30,${0.08 + 0.12 * vis})`; g.lineWidth = 2; g.beginPath(); g.moveTo(x - d * 8, 70); g.quadraticCurveTo(x - d * 14, 250, x - d * 6, 430); g.stroke();
        if (vis > 0.05) for (const m of [-1, 1]) { g.strokeStyle = `rgba(90,50,30,${0.3 * vis})`; g.lineWidth = 2; g.beginPath(); g.arc(x + m * (44 + sw * 0.6), 462, 11, m < 0 ? 1.9 : -1.2, m < 0 ? 4.4 : 1.25); g.stroke(); }
        for (let i = 0; i < 5; i++) { const tx = x - d * (34 - i * 17) * -1 + d * 4, tr = [13, 10, 9.5, 9, 8][i]; ell(g, tx, 540 - (i === 0 ? 2 : i * 1.5), tr + sw * 0.15, tr * 0.8, g.fillStyle = p.tense === k ? mix(sk, '#d04a40', 0.4) : sk, LINE); }
        if (p.stasis) { const gg = g.createLinearGradient(0, 320, 0, 470); gg.addColorStop(0, 'rgba(120,70,40,0)'); gg.addColorStop(1, 'rgba(120,70,40,.5)'); g.fillStyle = gg; g.fillRect(x - 90 - sw, 320, 180 + sw * 2, 150); }
        if (p.tense === k) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(x - 20, 220, 18, 90, 0, 0, 7); g.fill(); }
        note(g, k === 'R' ? '오른쪽 다리' : '왼쪽 다리', x, 585);
      }
      if (this.act && EDEMA[this.act.k]) {
        const side = this.act.k.split('.')[0], v = L ? L.pts[this.act.k] : EDEMA[this.act.k], kk = this.since(), gr = p.nonpit || p.tense === side ? 0 : p[side] || 0;
        const py = v[1] + 34; // 동그라미 바로 아래를 누름(자국이 동그라미에 가리지 않게)
        if (kk < 2) finger(g, v[0], py, ease(kk / 0.5));
        else if (gr) {
          const fade = clamp(1 - (kk - 2) / REC[Math.min(4, gr)], 0, 1);
          if (fade > 0 && L) {   // 사진: 움푹한 그늘(곱하기) + 아래 가장자리 밝은 테
            BE.draw.tintSpot(g, v[0], py, 12 + gr * 4, 8 + gr * 3, '110,60,45', 0.6 * fade);
            g.strokeStyle = `rgba(255,235,220,${0.25 * fade})`; g.lineWidth = 2; g.beginPath(); g.ellipse(v[0], py + 2, 10 + gr * 4, 6 + gr * 3, 0, 0.2, Math.PI - 0.2); g.stroke();
          } else if (fade > 0) ell(g, v[0], py, 10 + gr * 4, 7 + gr * 3, `rgba(70,30,20,${0.55 * fade})`, `rgba(40,15,10,${0.5 * fade})`, 1.5);
        }
      }
      if (p.face) { ell(g, 1080, 120, 80, 80, '#1a2529', 'rgba(150,200,190,.35)'); face(this, g, 1080, 125, 55, { puffy: 1.2 }); note(g, '얼굴', 1080, 222); }
    },
    exam(q) {
      const p = this.p, side = q.k.split('.')[0], gr = p[side] || 0;
      if (p.tense === side) return { felt: '다리가 팽팽하고 단단하며 뜨거움, 누르면 아파함.', say: '아, 다리가 터질 것처럼 아파요.' };
      if (!gr) return { felt: '5초 눌렀다 떼어도 자국이 남지 않음.' };
      if (p.nonpit) return { felt: '단단하게 부어 있고 눌러도 자국이 남지 않음.' };
      return { felt: `누른 자리가 움푹 들어감(깊이 약 ${gr * 2} mm) — 자국이 ${REC[Math.min(4, gr)]}초쯤 남았다가 서서히 사라짐.` };
    },
  };
})();

/* ---- 3부: 복부·간·비장·항문·직장·부인과·관절·허리·SLR */
(function () {
  'use strict';
  const BE = window.BodyEngine, S = BE.SCENES, W = 1200, H = 600, CX = 600, mix = BE.mix;
  const { ell, txt, limb, rrect, figure, hand, lying, note, dots, finger, protractor, floor, footShape } = BE.draw;
  const LINE = 'rgba(0,0,0,.35)', SIDES = [['R', -1], ['L', 1]], ABD = BE.ABD;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (k) => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);

  // ================================================================ 복부 시진
  function abdBody(e, g, p) {
    floor(g, 470);
    e.tint = p.jaundice ? ['#e8c84a', 0.35] : null;
    e.body(g);
    const sk = e.skin();
    const d = p.dist || 0, pr = p.preg || 0;
    const ph = e.photo();   // 실사 사진이면 납작한 타원 대신 사진의 배를 볼록하게 부풀림
    if (ph && (d || p.flank || pr)) e.photoBulge(g, CX, 440, 175 + d * 30 + (p.flank || 0) * 20 + pr * 20, 110 + d * 25 + pr * 30, 0.12 + d * 0.18 + (p.flank || 0) * 0.08 + pr * 0.3);
    if (ph && (d || p.flank)) { const gr = g.createRadialGradient(CX - 30, 410, 10, CX, 450, 150); gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(CX, 450, 135 + d * 30, 95 + d * 25, 0, 0, 7); g.fill(); }
    else if (d || p.flank) { ell(g, CX, 450, 135 + d * 30 + (p.flank || 0) * 20, 95 + d * 25, sk, LINE); const gr = g.createRadialGradient(CX - 30, 410, 10, CX, 450, 150); gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(CX, 450, 135 + d * 30, 95 + d * 25, 0, 0, 7); g.fill(); }
    if (pr && !ph) { ell(g, CX, 440, 110 * pr + 20, 100 * pr + 10, sk, LINE); ell(g, CX - 30, 405, 40, 26, 'rgba(255,255,255,.15)'); g.strokeStyle = 'rgba(90,50,30,.25)'; g.beginPath(); g.moveTo(CX, 380); g.lineTo(CX, 520); g.stroke(); }
    if (p.scaphoid) { const gr = g.createRadialGradient(CX, 440, 10, CX, 440, 110); gr.addColorStop(0, `rgba(40,20,10,${0.3 * p.scaphoid})`); gr.addColorStop(1, 'rgba(40,20,10,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(CX, 440, 120, 80, 0, 0, 7); g.fill(); }
    if (p.mass && ABD[p.mass]) { const [x, y] = ABD[p.mass]; ell(g, x, y + (p.mass === 'Supra' ? 10 : 0), 46, 38, 'rgba(255,255,255,.14)', 'rgba(0,0,0,.2)'); }
    if (p.bladder) ell(g, CX, 500, 70, 45, 'rgba(255,255,255,.14)', 'rgba(0,0,0,.2)');
    if (p.ing) { const x = CX + (p.ing === 'R' ? -70 : 70); ell(g, x, 528, 26, 16, 'rgba(255,255,255,.18)', 'rgba(0,0,0,.25)'); }
    if (p.caput) { g.strokeStyle = ph ? 'rgba(60,80,140,.4)' : 'rgba(60,80,140,.55)'; g.lineWidth = ph ? 2 : 3; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; g.beginPath(); g.moveTo(CX + Math.cos(a) * 14, 450 + Math.sin(a) * 14); g.bezierCurveTo(CX + Math.cos(a + 0.4) * 40, 450 + Math.sin(a + 0.4) * 40, CX + Math.cos(a - 0.3) * 60, 450 + Math.sin(a - 0.3) * 60, CX + Math.cos(a) * 85, 450 + Math.sin(a) * 75); g.stroke(); } }
    if (p.umb) ell(g, CX, 448, 11, 10, mix(sk, '#ffffff', 0.15), 'rgba(0,0,0,.35)');
    if (p.scar === 'pfann') { g.strokeStyle = 'rgba(160,90,80,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(CX - 70, 515); g.quadraticCurveTo(CX, 528, CX + 70, 515); g.stroke(); }
    if (p.wound) rrect(g, CX + 40, 470, 60, 40, 5, '#efefe8', 'rgba(0,0,0,.25)');
    if (p.pulsatile) { const k = (e.t * 72 / 60) % 1, s = k < 0.2 ? Math.sin(k / 0.2 * Math.PI) : 0; ell(g, CX, 405, 30 + s * 6, 22 + s * 5, `rgba(255,255,255,${0.08 + 0.12 * s})`, 'rgba(0,0,0,.15)'); }
    if (p.peri) { const k = (e.t / 4) % 1, x = CX - 130 + k * 260; const gr = g.createRadialGradient(x, 420, 5, x, 420, 60); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, 420, 60, 40, 0, 0, 7); g.fill(); }
    e.tint = null;
  }
  S.abd = {
    pts() { return []; }, hint: '누운 환자의 배 모양·대칭·피부·움직임을 보세요(옆에서도)',
    draw(g) {
      const p = this.p; abdBody(this, g, p);
      ell(g, 1050, 330, 110, 70, '#1a2529', 'rgba(150,200,190,.35)'); note(g, '옆에서 본 배 높이', 1050, 420);
      const h = 18 + (p.dist || 0) * 28 + (p.preg || 0) * 38 - (p.scaphoid || 0) * 16;
      const lp = BE.draw.scenePhoto(this, 'lying', 'plate'), lm = lp && lp.marks;
      if (lm && lm.hip) {                                      // 실사: 누운 옆모습 사진의 몸통 부분을 잘라 넣고, 배 높이는 세로로 늘려 표현
        const iw = lp.img.naturalWidth, ih = lp.img.naturalHeight, k = (h + 40) / 58, sw = 0.36 * iw, sh = 0.24 * ih, sx = (lm.hip[0] - 0.34) * iw, sy = (lm.hip[1] - 0.18) * ih, dh = 118 * k;
        g.save(); g.beginPath(); g.ellipse(1050, 330, 108, 68, 0, 0, 7); g.clip(); g.drawImage(lp.img, sx, sy, sw, sh, 945, 380 - dh, 212, dh); g.restore();
        return;
      }
      g.fillStyle = this.skin(); g.beginPath(); g.moveTo(960, 350); g.quadraticCurveTo(1050, 350 - h * 2, 1140, 350); g.closePath(); g.fill(); g.strokeStyle = LINE; g.stroke();
      g.strokeStyle = 'rgba(150,200,190,.4)'; g.beginPath(); g.moveTo(950, 350); g.lineTo(1150, 350); g.stroke();
    },
  };
  // ================================================================ 복부 촉진 — 누른 곳에 따라 아파하고, 덩어리가 느껴짐
  const APTS = Object.assign({}, ...Object.entries(ABD).map(([k, v]) => ({ [k]: v })), { CVA_R: [455, 400, '오른쪽 늑척추각(등 쪽, 주먹으로 두드림)'], CVA_L: [745, 400, '왼쪽 늑척추각(등 쪽)'], ing_R: [535, 535, '오른쪽 서혜부(기침하게 하며)'], ing_L: [665, 535, '왼쪽 서혜부'] });
  S.apalp = {
    pts() { return Object.entries(APTS).map(([k, v]) => ({ k, x: v[0], y: v[1], n: v[2] })); },
    draw(g) { abdBody(this, g, {}); if (this.sel && !this.sel.k.startsWith('CVA')) { const kk = this.since(); finger(g, this.sel.x, this.sel.y, ease(kk / 0.4)); } },
    exam(q) {
      const p = this.p, k = q.k;
      if (k.startsWith('CVA')) { const hit = p.cva === k.slice(4); return { say: hit ? '아야! 등이 울려요!' : '', felt: hit ? '주먹으로 두드리자 움찔하며 아파함.' : '두드려도 아파하지 않음.' }; }
      const v = (p.tender || {})[k] || 0, m = p.mass && p.mass.at === k ? p.mass.desc + '.' : '';
      let say = v >= 0.9 ? '아야! 거기 너무 아파요!' : v >= 0.5 ? '아, 거기 좀 아파요.' : v >= 0.3 ? '음… 거기 조금 불편해요.' : '';
      if (k === 'RUQ' && p.murphy) say = '아! (숨을 들이쉬다가 멈춤)';
      if (k === 'LLQ' && p.rovsing) say = '왼쪽을 누르는데 오른쪽 아래가 아파요!';
      if (v >= 0.5 && p.rebound) say += ' 손을 뗄 때 더 아파요!';
      const felt = [m, p.rigid ? '배 전체가 판자처럼 단단함.' : p.guard && v >= 0.5 ? '누를 때 배에 힘이 들어가 단단해짐.' : '',
        k === 'Supra' && p.hard_uterus ? '치골 위로 자궁이 단단하게 만져짐.' : '', k === 'Supra' && p.soft_uterus ? '치골 위로 자궁이 말랑하게 만져짐.' : '',
        k === 'RLQ' && p.psoas && v >= 0.5 ? '오른쪽 다리를 뒤로 펴게 하면 아파함.' : '', v >= 0.3 ? '' : !m ? '부드럽고 아파하지 않음.' : ''].filter(Boolean).join(' ');
      return { say, felt };
    },
  };
  // ================================================================ 간·비장 — 눌러 보면 끝이 만져지는 위치를 선으로
  function organ(e, g, side) {
    abdBody(e, g, {});
    g.strokeStyle = 'rgba(232,215,166,.5)'; g.lineWidth = 2; g.setLineDash([6, 5]);
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(CX + d * 12, 345); g.quadraticCurveTo(CX + d * 80, 380, CX + d * 125, 360); g.stroke(); }
    g.setLineDash([]); note(g, '갈비뼈 아래 끝', CX + side * 165, 352);
    const p = e.p;
    if (e.act && p.below) {
      const y = 365 + p.below * 11, x0 = side < 0 ? 470 : 620, x1 = side < 0 ? 610 : 730;
      g.strokeStyle = '#e8a87a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y + (side < 0 ? 0 : 6)); g.quadraticCurveTo((x0 + x1) / 2, y + 20, x1, y + (side < 0 ? -30 : 0)); g.stroke();
      if (p.edge === 'hard_nodular') for (let i = 0; i < 5; i++) ell(g, x0 + (x1 - x0) * i / 4, y + 8, 5, 5, '#e8a87a');
      note(g, '손끝에 닿은 끝', (x0 + x1) / 2, y + 40);
    }
  }
  S.liver = {
    pts() { return [{ k: 'RUQ', x: 535, y: 420, n: '오른쪽 갈비뼈 아래 — 숨을 들이쉬게 하며 손끝으로' }, { k: 'span', x: 535, y: 300, n: '오른쪽 쇄골중앙선 — 위아래로 타진해 간 크기 재기' }]; },
    draw(g) { organ(this, g, -1); },
    exam(q) {
      const p = this.p;
      if (q.k === 'span') return { felt: `타진상 간 탁음 범위 약 ${p.span || 10} cm.` };
      const e = { firm: '단단하고', hard_nodular: '돌처럼 단단하고 울퉁불퉁하며', smooth: '부드럽고 매끈하며' }[p.edge] || '부드럽고';
      return { felt: p.below ? `숨을 들이쉴 때 갈비뼈 아래 약 ${p.below} cm에서 간 끝이 만져짐 — ${e} ${p.tender ? '누르면 아파함' : '아파하지 않음'}.` : '숨을 들이쉬어도 간 끝이 만져지지 않음.', say: p.tender ? '아, 거기 누르니까 아파요.' : '' };
    },
  };
  S.spleen = {
    pts() { return [{ k: 'LUQ', x: 665, y: 420, n: '왼쪽 갈비뼈 아래 — 오른쪽으로 비스듬히 눕혀 숨을 들이쉬게 하며' }]; },
    draw(g) { organ(this, g, 1); },
    exam() { const p = this.p; return { felt: p.below ? `갈비뼈 아래 약 ${p.below} cm까지 비장 끝(가장자리에 패인 홈)이 만져짐${p.tender ? ', 누르면 아파함' : ''}.` : '오른쪽으로 비스듬히 눕혀도 비장이 만져지지 않음.', say: p.tender ? '아, 왼쪽 갈비 밑이 아파요.' : '' }; },
  };

  // ================================================================ 항문·직장·부인과(도식)
  function clockFace(g, cx, cy, r, lab) {
    floor(g, 560); ell(g, cx, cy, r, r, '#c99a86', LINE);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; note(g, String(i || 12), cx + Math.sin(a) * (r + 22), cy - Math.cos(a) * (r + 22) + 5); }
    note(g, lab || '12시 = 앞(회음 쪽) · 6시 = 뒤(꼬리뼈 쪽) · 똑바로 누운 자세 기준 도식', cx, 585);
  }
  const at = (cx, cy, c, r) => { const a = c / 12 * 6.283; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; };
  S.anal = {
    pts() { return []; }, hint: '항문 주위를 벌려 살펴봅니다(도식)',
    draw(g) {
      const cx = 600, cy = 290; clockFace(g, cx, cy, 200);
      g.strokeStyle = 'rgba(90,40,30,.4)'; g.lineWidth = 2; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; g.beginPath(); g.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26); g.lineTo(cx + Math.cos(a) * 70, cy + Math.sin(a) * 70); g.stroke(); }
      ell(g, cx, cy, 22, 22, '#3a1612');
      const rnd = BE.mulberry(51);
      for (const m of this.p.marks || []) {
        const [x, y] = at(cx, cy, m.clock, m.kind === 'fistula' || m.kind === 'abscess' ? 130 : 55);
        if (m.kind === 'hemorrhoid') ell(g, x, y, 34, 28, '#7a3a6a', 'rgba(0,0,0,.3)');
        if (m.kind === 'fissure') { const [x2, y2] = at(cx, cy, m.clock, 95); g.strokeStyle = '#b01818'; g.lineWidth = 7; g.beginPath(); g.moveTo(...at(cx, cy, m.clock, 24)); g.lineTo(x2, y2); g.stroke(); }
        if (m.kind === 'fistula') { ell(g, x, y, 10, 10, '#b03030'); ell(g, x, y, 4, 4, '#3a1010'); }
        if (m.kind === 'abscess') { const gr = g.createRadialGradient(x, y, 4, x, y, 55); gr.addColorStop(0, '#e05040'); gr.addColorStop(1, 'rgba(200,60,50,0)'); ell(g, x, y, 55, 50, gr); }
        if (m.kind === 'wart') dots(g, rnd, 18, x, y, 30, 26, 7, '#c8b0a0');
        if (m.kind === 'prolapse') { for (let r = 70; r > 20; r -= 12) ell(g, cx, cy, r, r, r % 24 ? '#d04a4a' : '#b83838', 'rgba(0,0,0,.2)'); ell(g, cx, cy, 10, 10, '#3a1010'); }
      }
    },
  };
  S.dre = {
    pts() { return [{ k: 'in', x: 600, y: 290, n: '장갑 낀 검지에 윤활제를 바르고 천천히 넣기' }]; }, hint: '가운데 동그라미 = 손가락 넣기(도식)',
    draw(g) {
      const cx = 600, cy = 290, p = this.p; clockFace(g, cx, cy, 200);
      ell(g, cx, cy, 22, 22, '#3a1612');
      if (this.act) {
        if (p.prostate || this.look().male) { const big = p.prostate === 'enlarged' ? 1.4 : p.prostate === 'boggy' ? 1.2 : 1; ell(g, cx, cy - 110, 60 * big, 40 * big, p.prostate === 'boggy' ? 'rgba(220,90,80,.35)' : 'rgba(255,255,255,.12)', 'rgba(232,215,166,.6)'); if (p.prostate === 'hard') dots(g, BE.mulberry(3), 6, cx, cy - 110, 40, 25, 6, 'rgba(232,215,166,.6)'); note(g, '전립선(남성)', cx, cy - 165); }
        if (p.mass) { const [x, y] = at(cx, cy, p.mass, 90); ell(g, x, y, 30, 24, 'rgba(255,255,255,.18)', 'rgba(232,215,166,.7)'); }
        const gc = { fresh: '#b01818', melena: '#1a1410', jelly: '#a02a3a' }[p.blood];
        g.save(); g.translate(1000, 300); g.rotate(-0.4); rrect(g, -30, -120, 60, 200, 30, '#a9cbe6', 'rgba(0,0,0,.3)'); if (gc) { g.beginPath(); g.arc(0, -90, 30, Math.PI, 0); g.lineTo(30, -60); g.lineTo(-30, -60); g.closePath(); g.fillStyle = gc; g.fill(); } if (p.stool) ell(g, 0, -95, 22, 14, '#5a3a20'); g.restore();
        note(g, '뺀 장갑 끝', 1000, 440);
      }
    },
    exam() {
      const p = this.p, f = [];
      f.push(p.tone === 'lax' ? '괄약근 조임이 약함.' : '괄약근 조임 정상.');
      if (p.stool === 'impacted') f.push('딱딱한 대변 덩어리가 꽉 차 있음.');
      if (p.prostate) f.push({ enlarged: '전립선이 고르게 커지고 고무처럼 탄력 있음, 가운데 고랑이 얕아짐.', hard: '전립선이 돌처럼 단단하고 울퉁불퉁하며 고랑이 만져지지 않음.', boggy: '전립선이 물렁하고 뜨거우며 누르면 몹시 아파함.' }[p.prostate]);
      else if (this.look().male) f.push('전립선 크기·단단함 정상, 가운데 고랑 만져짐.');
      if (p.mass) f.push(`${p.mass}시 방향에 단단한 덩어리가 만져짐.`);
      if (p.tender) f.push(p.tender === 'R' ? '직장 오른쪽 벽을 누르면 아파함.' : '직장 벽을 누르면 양쪽 모두 아파함.');   // 01-02 책 관련증례(직장손가락검사 압통)
      f.push({ fresh: '장갑에 선홍색 피가 묻어 나옴.', melena: '장갑에 검고 끈적한 변이 묻어 나옴.', jelly: '장갑에 피 섞인 젤리 같은 점액이 묻어 나옴.' }[p.blood] || '장갑에 피가 묻어 나오지 않음.');
      const say = p.prostate === 'boggy' ? '아악! 너무 아파요!' : p.tender === 'R' ? '아! 오른쪽이 아파요.' : p.tender || p.pain ? '아파요…' : '';
      return { felt: f.join(' '), say };
    },
  };
  const PELVIC_F = {
    pts() { return [{ k: 'spec', x: 600, y: 290, n: '질경으로 자궁경부 보기' }, { k: 'cmt', x: 600, y: 470, n: '양손 진찰 — 자궁경부 흔들기' }, { k: 'adR', x: 420, y: 470, n: '양손 진찰 — 오른쪽 부속기' }, { k: 'adL', x: 780, y: 470, n: '양손 진찰 — 왼쪽 부속기' }, { k: 'ut', x: 600, y: 130, n: '양손 진찰 — 자궁 크기·모양' }]; },
    hint: '동그라미를 눌러 질경 진찰·양손 진찰을 합니다(도식)',
    draw(g) {
      const p = this.p, cx = 600, cy = 290; floor(g, 560);
      if (p.noexam && !this.act) { note(g, '진찰 전에 환자 상태를 먼저 확인하세요', cx, cy); return; }
      ell(g, cx, cy, 190, 150, '#0b0f10'); ell(g, cx, cy, 170, 130, p.atrophy ? '#e0b0a8' : '#d48a86');
      const big = p.prolapse ? 1.5 : 1; ell(g, cx, cy, 70 * big, 60 * big, p.atrophy ? '#e8c0b8' : '#e0a09a', 'rgba(0,0,0,.2)');
      if (p.ectropion) ell(g, cx, cy, 34 * big, 26 * big, '#c0403a');
      if (p.strawberry) dots(g, BE.mulberry(6), 40, cx, cy, 60, 50, 3, '#b01818');
      if (p.lesion) ell(g, cx + 30, cy - 20, 18, 12, '#9a3030', '#efe3b8');
      if (p.os === 'open') ell(g, cx, cy, 16, 9, '#3a1010'); else ell(g, cx, cy, 6, 4, '#5a2020');
      if (p.blood) { g.fillStyle = '#9a1010'; g.beginPath(); g.moveTo(cx - 6, cy + 4); g.quadraticCurveTo(cx - 10, cy + 80, cx, cy + 110); g.quadraticCurveTo(cx + 10, cy + 80, cx + 6, cy + 4); g.fill(); }
      if (p.wallBlood) { ell(g, cx - 20, cy + 118, 46, 9, 'rgba(150,16,16,.85)'); ell(g, cx + 40, cy + 122, 20, 6, 'rgba(150,16,16,.7)'); }   // 01-02 질벽 소량 출혈(절박유산, 자궁경부에서 나오는 피 없음)
      const dc = { curd: '#f4f0e0', frothy: '#c8c860', grey: '#b8b8b0', pus: '#d8c060', foul: '#a89060' }[p.disch];
      if (dc) { ell(g, cx, cy + 105, 110, 24, dc); if (p.disch === 'curd') dots(g, BE.mulberry(8), 14, cx, cy + 100, 100, 18, 7, '#ffffff'); if (p.disch === 'frothy') for (let i = 0; i < 12; i++) ell(g, cx - 90 + i * 16, cy + 100 + (i % 3) * 5, 5, 5, null, 'rgba(255,255,255,.7)', 1.5); }
      note(g, '질경으로 본 자궁경부(도식, 실제 사진 아님)', cx, 585);
    },
    exam(q) {
      const p = this.p, k = q.k;
      if (p.noexam) return { felt: '이 환자는 지금 질 내진을 하지 않습니다(먼저 다른 검사로 확인).' };
      if (k === 'spec') return { felt: '자궁경부와 분비물을 위 그림처럼 확인함.' };
      if (k === 'cmt') return p.cmt ? { say: p.cmt >= 1 ? '아악! 너무 아파요!' : '아, 아파요.', felt: '자궁경부를 움직이자 몹시 아파함.' } : { felt: '자궁경부를 움직여도 아파하지 않음.' };
      if (k === 'ut') return { felt: p.uterus === 'bulky' ? '자궁이 커지고 울퉁불퉁하게 만져짐.' : p.uterus === 'tender' ? '자궁을 누르면 아파함.' : p.fixed_uterus ? '자궁이 잘 움직이지 않고 고정되어 있음.' : '자궁 크기·모양 정상, 잘 움직임.', say: p.uterus === 'tender' ? '아, 거기 아파요.' : '' };
      const side = k === 'adR' ? 'R' : 'L', hit = p.adnexa === side || p.adnexa === 'both', mass = p.mass === side;
      return { felt: [mass ? `덩어리가 만져짐${p.fixed ? '(잘 움직이지 않음)' : ''}.` : '', hit ? '누르면 아파함.' : '', !hit && !mass ? '덩어리·압통 없음.' : ''].join(' ').trim(), say: hit ? '아, 그쪽이 아파요.' : '' };
    },
  };

  // ---- 남성 생식기 진찰(도식, 11-28): 남성 환자는 78항목 '부인과 진찰' 자리에 이 장면(index.src.html sexName).
  //      파라미터(tools/body_presets.py mg_*): tor 고환 염전 쪽, epi 부고환염 쪽, orch 고환염 쪽, tmass 고환 덩어리 쪽, red 음낭 발적 쪽,
  //      swell 음낭 부기 쪽, ud 요도 분비물, les 'wart'|'herpes' 음경 병변(n 개수). 진찰 지점은 모든 남성 케이스가 같음(정답이 새지 않게)
  const MSIDE = { R: -1, L: 1 };
  const PELVIC_M = {
    pts() {
      const o = [{ k: 'pen', x: 600, y: 215, n: '음경·요도구 보기' }, { k: 'trans', x: 600, y: 515, n: '음낭에 빛 비추기(투광)' }];
      for (const [k, d] of SIDES) {
        const sn = k === 'R' ? '오른쪽' : '왼쪽';
        o.push({ k: 't' + k, x: 600 + d * 62, y: 410, n: `${sn} 고환 촉진(들어 올려 보기)` }, { k: 'e' + k, x: 600 + d * 112, y: 362, n: `${sn} 부고환 촉진` },
          { k: 'c' + k, x: 600 + d * 250, y: 470, n: `${sn} 거고근 반사(허벅지 안쪽 긋기)` }, { k: 'i' + k, x: 600 + d * 200, y: 150, n: `${sn} 서혜부(기침해 보기)` });
      }
      return o;
    },
    hint: '동그라미를 눌러 음경·음낭·고환·부고환을 진찰합니다(도식). 양쪽을 비교하세요',
    draw(g) {
      const p = this.p, sk = this.skin(), red = '#c0504a'; floor(g, 560);
      // 아랫배·허벅지
      g.fillStyle = mix(sk, '#000000', 0.08); g.beginPath(); g.moveTo(300, 30); g.lineTo(900, 30); g.quadraticCurveTo(930, 300, 880, 555); g.lineTo(700, 555); g.quadraticCurveTo(660, 330, 600, 290); g.quadraticCurveTo(540, 330, 500, 555); g.lineTo(320, 555); g.quadraticCurveTo(270, 300, 300, 30); g.fill();
      g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
      g.setLineDash([6, 6]); g.strokeStyle = 'rgba(0,0,0,.25)';
      for (const d of [-1, 1]) { g.beginPath(); g.moveTo(600 + d * 290, 70); g.quadraticCurveTo(600 + d * 200, 150, 600 + d * 70, 190); g.stroke(); }
      g.setLineDash([]);
      // 음낭(양쪽) — 부기·발적
      for (const [k, d] of SIDES) {
        const sw = p.swell === k ? 1.3 : 1, x = 600 + d * 62, y = 400 + (sw - 1) * 30;
        ell(g, x, y, 78 * sw, 92 * sw, mix(mix(sk, '#8a5a48', 0.25), red, p.red === k ? 0.45 : 0), LINE);
      }
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(600, 330); g.lineTo(600, 490); g.stroke();   // 음낭 가운데 솔기
      // 고환·부고환(피부 아래, 점선 윤곽)
      for (const [k, d] of SIDES) {
        const tor = p.tor === k, big = p.orch === k ? 1.35 : tor ? 1.15 : 1, x = 600 + d * 62, y = tor ? 365 : 410;
        g.save(); g.translate(x, y); if (tor) g.rotate(d * 1.25); g.setLineDash([5, 4]);
        ell(g, 0, 0, 30 * big, 42 * big, 'rgba(255,255,255,.10)', 'rgba(60,30,20,.55)', 2);
        const ep = p.epi === k ? 1.6 : 1;                                   // 부고환 = 고환 뒤 위쪽 바깥
        ell(g, d * 26 * big, -26 * big, 13 * ep, 24 * ep, p.epi === k ? 'rgba(200,70,60,.35)' : 'rgba(255,255,255,.06)', 'rgba(60,30,20,.45)', 2);
        g.setLineDash([]); g.restore();
        if (p.tmass === k) {                                               // 바깥쪽 울퉁불퉁한 덩어리
          g.fillStyle = 'rgba(120,80,60,.55)'; g.beginPath();
          for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283, r = 16 + (i % 2) * 5; g.lineTo(x + d * 24 + Math.cos(a) * r, y + 8 + Math.sin(a) * r); }
          g.fill();
        }
      }
      // 음경 + 귀두 + 요도구
      rrect(g, 566, 170, 68, 200, 30, mix(sk, '#7a4a3a', 0.18), LINE);
      ell(g, 600, 372, 38, 30, mix(sk, '#c06060', 0.3), LINE); g.strokeStyle = '#5a2a20'; g.lineWidth = 3; g.beginPath(); g.moveTo(600, 386); g.lineTo(600, 398); g.stroke();
      if (p.ud) { g.fillStyle = '#d8c060'; g.beginPath(); g.moveTo(594, 398); g.quadraticCurveTo(600, 425, 606, 398); g.fill(); }
      if (p.les === 'wart') for (let i = 0; i < (p.n || 3); i++) { const y = 200 + i * 42, x = 588 + (i % 2) * 18; dots(g, BE.mulberry(20 + i), 6, x, y, 6, 6, 3.2, mix(sk, '#fff0e0', 0.35)); }
      if (p.les === 'herpes') { ell(g, 600, 265, 26, 38, 'rgba(200,70,60,.35)'); const r = BE.mulberry(12); for (let i = 0; i < (p.n || 6); i++) { const x = 586 + r() * 26, y = 240 + r() * 50; if (i % 3 === 2) ell(g, x, y, 6, 4, '#b03a30', '#f0e0b0', 1.5); else ell(g, x, y, 4.5, 4.5, 'rgba(255,250,235,.85)', 'rgba(150,60,50,.6)', 1.2); } }
      note(g, '환자 오른쪽', 180, 300); note(g, '환자 왼쪽', 1020, 300); note(g, '남성 생식기(도식, 실제 사진 아님) · 점선 = 피부 아래 고환·부고환', CX, 585);
    },
    exam(q) {
      const p = this.p, k = q.k, kid = /^c_|^nb/.test(this.av || ''), cry = '(아이가 울면서 몸을 비튼다)';
      if (k === 'pen') {
        const f = [p.les === 'wart' ? `음경 줄기에 작은 살색 돌기(사마귀) ${p.n || ''}개.` : p.les === 'herpes' ? '음경 몸통에 무리 지은 작은 물집, 일부는 터져 얕은 궤양.' : '음경 피부 병변 없음.',
          p.ud ? '요도구에 노란빛 분비물이 조금 묻어 나옴.' : '요도구 정상, 분비물 없음.'];
        return { felt: f.join(' '), say: p.les === 'herpes' ? '아, 따가워요.' : '' };
      }
      if (k === 'trans') return { felt: p.tmass ? `${p.tmass === 'R' ? '오른쪽' : '왼쪽'} 덩어리는 빛이 투과하지 않음(액체가 아님).` : '빛을 비춰도 음낭 안에 비치는 액체 고임 없음.' };
      const side = k.slice(1), sn = side === 'R' ? '오른쪽' : '왼쪽';
      if (k[0] === 't') {
        if (p.tor === side) return { felt: `${sn} 고환이 위로 올라가 가로로 누워 있고 단단하며 몹시 아파함. 들어 올려도 통증이 줄지 않음.`, say: kid ? cry : '아악! 만지지 마세요!' };
        if (p.orch === side) return { felt: `${sn} 고환 전체가 커지고 누르면 아파함.`, say: kid ? cry : '아, 아파요.' };
        if (p.epi === side) return { felt: `${sn} 고환 위치는 정상, 뒤쪽을 누르면 몹시 아파함. 받쳐 들자 통증이 줄어든다고 함.`, say: '아… 받쳐 주니까 좀 나아요.' };
        if (p.tmass === side) return { felt: `${sn} 고환 바깥쪽에 단단하고 울퉁불퉁한 덩어리가 고환에 붙어 만져짐. 압통 없음.` };
        return { felt: `${sn} 고환 크기·단단함 정상, 압통·덩어리 없음.` };
      }
      if (k[0] === 'e') {
        if (p.epi === side) return { felt: `${sn} 부고환이 붓고 단단하며 몹시 아파함.`, say: '아, 거기요!' };
        if (p.tor === side) return { felt: '고환과 부고환의 경계가 잘 구분되지 않고 몹시 아파함.', say: kid ? cry : '아파요!' };
        return { felt: `${sn} 부고환 압통·부기 없음.` };
      }
      if (k[0] === 'c') return { felt: p.tor === side ? `${sn} 허벅지 안쪽을 그어도 고환이 올라가지 않음(거고근 반사 소실).` : `${sn} 허벅지 안쪽을 긋자 같은 쪽 고환이 위로 올라감(거고근 반사 있음).` };
      if (k[0] === 'i') return { felt: `기침해도 ${sn} 사타구니에 밀려 나오는 덩어리 없음.`, say: '(콜록)' };
      return {};
    },
  };
  // 부인과 진찰 자리: 여성 = 질경·양손 진찰, 남성 = 남성 생식기 진찰
  const pelvicOf = (e) => (e.look().male ? PELVIC_M : PELVIC_F);
  S.pelvic = {
    pts() { return pelvicOf(this).pts.call(this); },
    hint: PELVIC_F.hint, hintOf(e) { return pelvicOf(e).hint; },
    draw(g) { return pelvicOf(this).draw.call(this, g); },
    exam(q) { return pelvicOf(this).exam.call(this, q); },
  };

  // ---- 실사 몸(감각·근력·관절 장면 왼쪽의 몸 그림 대신): 앞모습 사진(머리~엉덩이) + 앉은 다리 사진(무릎~발)을 나란히.
  //      앞모습 관절 위치 = tools/body_limbs.py FRONT(캔버스 좌표), 다리 = LEG(사진 0~1). 사진·위치가 없는 외형(미성년자)은 null → 코드 몸
  const PFA = { sx: 355, sw: 490, x: 6, y: 62, s: 0.8 };   // 앞모습 사진의 x 355~845 를 화면 (6, 62)에 0.8배로
  function photoFig(e) {
    const ph = e.photo(), D = BE.draw, legs = D.limbPhoto(e, 'legs'), lm = legs && legs.m.legs, fm = legs && legs.m.front;
    if (!ph || !lm || !fm) return null;
    const s = PFA.s, h = H * s, fa = (x, y) => [PFA.x + (x - PFA.sx) * s, PFA.y + y * s];
    const c = [Math.max(0, lm.R.cx - 0.17), 0.02, Math.min(1, lm.L.cx + 0.17), 0.97];
    const LB = [PFA.x + PFA.sw * s + 6, PFA.y, h * (c[2] - c[0]) / (c[3] - c[1]), h];
    const la = (u, v) => [LB[0] + (u - c[0]) / (c[2] - c[0]) * LB[2], LB[1] + (v - c[1]) / (c[3] - c[1]) * LB[3]];
    const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const J = { navel: fa(600, 450), above: fa(600, 395), below: fa(600, 487), saddle: fa(600, 588) };
    for (const [k, d] of SIDES) {
      const f = fm[k], m = lm[k];
      for (const j of ['shoulder', 'elbow', 'wrist', 'hip']) J[j + '_' + k] = fa(...f[j]);
      J['uarm_' + k] = mid(J['shoulder_' + k], J['elbow_' + k]); J['farm_' + k] = mid(J['elbow_' + k], J['wrist_' + k]);
      J['hand_' + k] = mid(J['elbow_' + k], J['wrist_' + k], 1.12);
      const kv = m.knee, av = m.ankle;
      J['thigh_' + k] = la(m.cx, Math.max(c[1] + 0.04, kv - 0.09)); J['knee_' + k] = la(m.cx, kv);
      J['quad_' + k] = la(m.cx, Math.max(c[1] + 0.03, kv - 0.05));
      J['shin_' + k] = la(...m.shin); J['shinM_' + k] = la(m.shin[0] - d * 0.035, (kv + av) / 2 + 0.06);
      J['calfL_' + k] = la(m.cx + d * 0.06, kv + (av - kv) * 0.3); J['calfP_' + k] = la(m.cx + d * 0.055, kv + (av - kv) * 0.7);
      J['ankle_' + k] = la((m.cx + m.foot[0]) / 2, av); J['foot_' + k] = la(...m.foot); J['mtp_' + k] = la(...m.mtp);
      J['footL_' + k] = la(m.foot[0] + d * 0.06, m.foot[1] + 0.03);
    }
    return {
      J, la, legsBox: LB,
      draw(g) {
        const iw = ph.img.naturalWidth / W;
        g.drawImage(ph.img, PFA.sx * iw, 0, PFA.sw * iw, ph.img.naturalHeight, PFA.x, PFA.y, PFA.sw * s, h);
        D.limbBox(g, legs, LB[0], LB[1], LB[2], LB[3], { crop: c });
        note(g, '환자 오른쪽', PFA.x + 70, PFA.y + h + 22); note(g, '환자 왼쪽', PFA.x + PFA.sw * s - 70, PFA.y + h + 22);
        note(g, '앉은 다리(무릎 아래)', LB[0] + LB[2] / 2, PFA.y + h + 22);
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
      },
    };
  }

  BE.draw.photoFig = photoFig;   // 감각·근력 장면(다음 묶음)도 씀

  // ================================================================ 관절 — 서 있는 몸 + 손·발 확대
  const NORM = { shoulder: [180, '어깨 벌리기'], elbow: [150, '팔꿈치 굽히기'], wrist: [70, '손목 젖히기'], hip: [120, '고관절 굽히기'], knee: [135, '무릎 굽히기'], ankle: [50, '발목 움직이기'], mcp: [90, '손가락 마디 굽히기'], pip: [100, '손가락 가운데 마디 굽히기'], mtp1: [70, '엄지발가락 젖히기'] };
  const JN = { shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', hip: '엉덩이(고관절)', knee: '무릎', ankle: '발목', mcp: '손가락 첫마디(MCP)', pip: '손가락 가운데 마디(PIP)', mtp1: '엄지발가락 뿌리' };
  function jointsOf(e) { return e.p.joints || {}; }
  // 실사 손등·발(관절 확대): 손등은 오른손 사진, 왼손은 뒤집음. 발은 다리 사진의 발 부분(없는 외형은 코드 발)
  const HB = { R: [730, 6, 175, 350], L: [970, 6, 175, 350] }, FTB = [745, 374, 390, 188], FTC = [0.2, 0.68, 0.8, 0.97];
  function jointLay(e) {
    const D = BE.draw, dor = D.limbPhoto(e, 'dorsum'), dm = dor && dor.m.dorsum;
    if (!dm || !dm.mcp) return null;
    const legs = D.limbPhoto(e, 'legs'), lm = legs && legs.m.legs, pts = {}, rows = {};
    const hat = (k, u, v) => { const b = HB[k]; return [b[0] + (k === 'L' ? 1 - u : u) * b[2], b[1] + v * b[3]]; };
    const fat = (u, v) => [FTB[0] + (u - FTC[0]) / (FTC[2] - FTC[0]) * FTB[2], FTB[1] + (v - FTC[1]) / (FTC[3] - FTC[1]) * FTB[3]];
    for (const [k, d] of SIDES) {
      for (const j of ['mcp', 'pip']) {
        const r = dm[j], q = [0, 1, 2, 3].map(i => hat(k, r[0] + (r[2] - r[0]) * i / 3, r[1] + (r[3] - r[1]) * i / 3));
        rows[j + '_' + k] = q; pts[j + '_' + k] = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2];
      }
      pts['mtp1_' + k] = lm ? fat(...lm[k].mtp) : [820 + (d < 0 ? 0 : 240) - d * 30, 390];
    }
    return { dor, legs, lm, pts, rows, fat };
  }
  function jointPhoto(e, g, L, J) {
    const D = BE.draw, sk = e.skin();
    for (const [k] of SIDES) { const b = HB[k]; D.limbBox(g, L.dor, b[0], b[1], b[2], b[3], { flip: k === 'L' }); }
    for (const [k] of SIDES) for (const j of ['mcp', 'pip']) {   // 마디 부기(부풀림)·붉은 기
      const v = J[j + '_' + k] || {}; if (!(v.sw || v.red)) continue;
      for (const [x, y] of L.rows[j + '_' + k]) { D.swell(g, x, y, 20, 16, 0.15 + (v.sw || 0) * 0.2); D.tintSpot(g, x, y, 16, 14, '215,90,80', clamp(0.1 + (v.red || 0) * 0.6, 0, 0.55)); }
    }
    note(g, '오른손(손등)', 818, 364); note(g, '왼손(손등)', 1058, 364);
    if (L.legs) D.limbBox(g, L.legs, FTB[0], FTB[1], FTB[2], FTB[3], { crop: FTC });
    for (const [k, d] of SIDES) {
      const v = J['mtp1_' + k] || {}, x = 820 + (d < 0 ? 0 : 240);
      if (!L.legs) { footShape(g, x, 460, 55, 92, -d, sk); if (v.sw || v.red) ell(g, x - d * 30, 390, 20 * (0.8 + (v.sw || 0) * 0.5), 18, mix(sk, '#c8483e', clamp((v.red || 0) * 0.8, 0, 0.7)), LINE); }
      else if (v.sw || v.red) { const [px, py] = L.pts['mtp1_' + k]; D.swell(g, px, py, 20, 16, 0.12 + (v.sw || 0) * 0.15); D.tintSpot(g, px, py, 22, 18, '215,80,70', clamp((v.red || 0) * 0.7, 0, 0.65)); }
    }
    note(g, '양발(앞에서)', 940, 572);
    txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
  }
  function jointScene(e, g) {
    const p = e.p, J = jointsOf(e), sk = e.skin(); floor(g, 575);
    const PF = jointFig(e);
    if (PF) {   // 실사 몸: 관절 부기는 사진을 부풀리고 붉은 기는 색을 겹침
      PF.draw(g);
      for (const [jk, v] of Object.entries(J)) {
        const pos = PF.J[jk]; if (!pos || !(v.sw || v.red || v.bursa)) continue;
        const r = (jk.startsWith('knee') ? 26 : jk.startsWith('shoulder') || jk.startsWith('hip') ? 22 : 15) * (0.8 + (v.sw || 0) * 0.4);
        if (v.sw) BE.draw.swell(g, pos[0], pos[1], r * 1.3, r * 1.2, 0.08 + v.sw * 0.12);
        if (v.red || v.sw) BE.draw.tintSpot(g, pos[0], pos[1], r, r * 0.9, '215,90,80', clamp(0.08 + (v.red || 0) * 0.55, 0, 0.6));
        if (v.bursa) { const bx = pos[0] + (jk.endsWith('R') ? 4 : -4), by = pos[1] + 6; BE.draw.swell(g, bx, by, 18, 16, 0.25); BE.draw.tintSpot(g, bx, by, 14, 12, '215,90,80', 0.35); }
        if (v.deform === 'fork') { g.strokeStyle = 'rgba(90,50,30,.5)'; g.lineWidth = 3; g.beginPath(); g.arc(pos[0], pos[1] - 4, 12, 3.6, 5.8); g.stroke(); }
      }
    }
    const F = PF ? PF.J : figure(e, g, 300, 40, 520, { legR: p.leg === 'short_ext_R' ? 5 : 0, footOutR: p.leg === 'short_ext_R', varus: (J.knee_R || {}).deform === 'varus' || (J.knee_L || {}).deform === 'varus' });
    if (!PF) for (const [jk, v] of Object.entries(J)) {
      const pos = F[jk]; if (!pos || !(v.sw || v.red || v.bursa)) continue;
      const r = (jk.startsWith('knee') ? 28 : jk.startsWith('shoulder') || jk.startsWith('hip') ? 26 : 18) * (0.8 + (v.sw || 0) * 0.5);
      ell(g, pos[0], pos[1], r, r * 0.9, mix(sk, '#c8483e', clamp((v.red || 0) * 0.8, 0, 0.65)), LINE);
      if (v.bursa) ell(g, pos[0] + (jk.endsWith('R') ? -14 : 14), pos[1] + 6, 16, 14, mix(sk, '#c8483e', 0.4), LINE);
      if (v.deform === 'fork') { g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.arc(pos[0], pos[1] - 4, 16, 3.6, 5.8); g.stroke(); }
    }
    const hp = {}, PL = jointLay(e);
    if (PL) { jointPhoto(e, g, PL, J); return { F, hp }; }
    for (const [k, d] of SIDES) hp[k] = hand(e, g, 820 + (d < 0 ? 0 : 240), 200, 110, d, { mcp: J['mcp_' + k], pip: J['pip_' + k], ulnar: (J['mcp_' + k] || {}).deform === 'ulnar' });
    note(g, '오른손(손등)', 820, 300); note(g, '왼손(손등)', 1060, 300);
    for (const [k, d] of SIDES) {
      const x = 820 + (d < 0 ? 0 : 240), y = 450, v = J['mtp1_' + k] || {};
      footShape(g, x, y + 10, 55, 92, -d, sk);
      if (v.sw || v.red) ell(g, x - d * 30, y - 60, 20 * (0.8 + (v.sw || 0) * 0.5), 18, mix(sk, '#c8483e', clamp((v.red || 0) * 0.8, 0, 0.7)), LINE);
      note(g, k === 'R' ? '오른발(위에서)' : '왼발(위에서)', x, 562);
    }
    return { F, hp };
  }
  // 관절 장면의 실사 몸. 다리 길이 차이·무릎 휨(내반)은 사진으로 못 그려서 코드 몸
  function jointFig(e) {
    const J = jointsOf(e);
    if (e.p.leg || (J.knee_R || {}).deform === 'varus' || (J.knee_L || {}).deform === 'varus') return null;
    return photoFig(e);
  }
  function jointPts(e) {
    const out = [], PF = jointFig(e);
    if (PF) for (const j of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) SIDES.forEach(([k]) => { const q = PF.J[j + '_' + k]; out.push({ k: j + '_' + k, x: q[0], y: q[1], n: `${k === 'R' ? '오른쪽' : '왼쪽'} ${JN[j]}` }); });
    const pos = PF ? {} : { shoulder: [[300 - 67.6, 133.6], [300 + 67.6, 133.6]], elbow: [[300 - 83.2, 216.8], [300 + 83.2, 216.8]], wrist: [[300 - 93.6, 289.6], [300 + 93.6, 289.6]], hip: [[300 - 36.4, 310.4], [300 + 36.4, 310.4]], knee: [[300 - 39, 419.6], [300 + 39, 419.6]], ankle: [[300 - 36.4, 528.8], [300 + 36.4, 528.8]] };
    for (const [j, xy] of Object.entries(pos)) SIDES.forEach(([k], i) => out.push({ k: j + '_' + k, x: xy[i][0], y: xy[i][1], n: `${k === 'R' ? '오른쪽' : '왼쪽'} ${JN[j]}` }));
    const PL = jointLay(e);
    if (PL) { SIDES.forEach(([k]) => ['mcp', 'pip', 'mtp1'].forEach(j => out.push({ k: j + '_' + k, x: PL.pts[j + '_' + k][0], y: PL.pts[j + '_' + k][1], n: `${k === 'R' ? (j === 'mtp1' ? '오른발' : '오른손') : (j === 'mtp1' ? '왼발' : '왼손')} ${JN[j]}` }))); return out; }
    SIDES.forEach(([k, d]) => { const x = 820 + (d < 0 ? 0 : 240); out.push({ k: 'mcp_' + k, x: x + d * 5, y: 168, n: `${k === 'R' ? '오른손' : '왼손'} ${JN.mcp}` }, { k: 'pip_' + k, x: x + d * 5, y: 134, n: `${k === 'R' ? '오른손' : '왼손'} ${JN.pip}` }, { k: 'mtp1_' + k, x: x - d * 30, y: 390, n: `${k === 'R' ? '오른발' : '왼발'} ${JN.mtp1}` }); });
    return out;
  }
  const jname = (k) => k.split('_')[0];
  S.joint = { pts() { return []; }, draw(g) { jointScene(this, g); }, hint: '관절의 부기·붉은 기·변형을 좌우 비교하세요' };
  S.jpalp = {
    pts() { const o = jointPts(this); if (this.p.heel || this.p.achilles_gap) SIDES.forEach(([k, d]) => o.push({ k: 'heel_' + k, x: 820 + (d < 0 ? 0 : 240), y: 530, n: `${k === 'R' ? '오른쪽' : '왼쪽'} 발뒤꿈치·아킬레스건` })); return o; },
    draw(g) { jointScene(this, g); if (this.sel) finger(g, this.sel.x, this.sel.y, ease(this.since() / 0.4)); },
    exam(q) {
      const p = this.p, v = jointsOf(this)[q.k] || {}, j = jname(q.k), side = q.k.slice(-1);
      if (j === 'heel') return { felt: p.achilles_gap === side ? '아킬레스건 중간에 움푹 꺼진 틈이 만져짐.' : p.heel === side ? '발뒤꿈치 바닥 안쪽을 누르면 아파함.' : '압통 없음.', say: p.heel === side || p.achilles_gap === side ? '아, 거기 아파요.' : '' };
      const tp = p.tender_points && ['shoulder', 'elbow', 'hip', 'knee'].includes(j), sh = p.sh_tender && j === 'shoulder';
      const tender = v.tender || tp || sh || (p.bone_tender && j === 'wrist');
      const f = [v.sw ? '부어 있고' : '', v.warm ? '따뜻하며' : '', v.eff ? '관절 안에 물이 차 출렁임(무릎뼈를 누르면 톡 부딪힘)' : '', v.crep ? '움직일 때 뽀득거림' : '', tender ? '누르면 아파함' : ''].filter(Boolean).join(', ');
      return { felt: f ? f + '.' : '부기·열감·압통 없음.', say: tender ? '아야, 거기 아파요.' : '' };
    },
  };
  S.jrom = {
    pts() { return jointPts(this); },
    draw(g) {
      jointScene(this, g);
      if (this.sel && this.act) {
        const v = jointsOf(this)[this.sel.k] || {}, n = NORM[jname(this.sel.k)] || [90], kk = this.since(), deg = n[0] * (v.rom == null ? 1 : v.rom) * ease(kk / 2.2);
        rrect(g, 470, 70, 230, 170, 14, 'rgba(8,14,16,.85)', 'rgba(150,200,190,.3)');
        g.strokeStyle = 'rgba(150,200,190,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(500, 210, 110, -Math.PI / 2, 0); g.stroke();
        g.strokeStyle = '#e8d7a6'; g.lineWidth = 6; g.beginPath(); g.arc(500, 210, 110, -Math.PI / 2 * Math.min(1, deg / n[0]), 0); g.stroke();
        txt(g, Math.round(deg) + '°', 520, 200, { size: 26, w: 700, c: '#e8d7a6' }); txt(g, '움직인 범위', 520, 228, { size: 13, c: '#93a8a3' });
      }
    },
    exam(q) {
      const v = jointsOf(this)[q.k] || {}, n = NORM[jname(q.k)] || [90, '움직이기'], deg = Math.round(n[0] * (v.rom == null ? 1 : v.rom));
      const say = v.lock ? '무릎이 걸려서 끝까지 안 펴져요!' : v.tender && v.rom < 1 ? '아, 더 움직이면 아파요.' : '';
      return { felt: `${n[1]}: 약 ${deg}°까지 움직임 (보통 약 ${n[0]}°).${v.tender && v.rom < 1 ? ' 끝에서 아파함.' : ''}`, say };
    },
  };

  // ================================================================ 허리 — 뒤에서 본 몸(환자 오른쪽 = 화면 오른쪽)
  const LV0 = { T8: 250, T12: 325, L2: 360, L3: 385, 'L4-5': 415, 'L5-S1': 440 };
  // 척추 높이. 실사 뒷모습이면 사진의 견갑골 아래끝(≈T8)·엉덩뼈 능선(≈L4-5) 사이를 코드 그림과 같은 비율로 나눔
  function levels(e) {
    const m = ((e.photo('back') || {}).marks) || {};
    if (!m.scap || !m.crest) return { lv: LV0, y: (v) => v };
    const k = (m.crest - m.scap) / (415 - 250), y = (v) => m.scap + (v - 250) * k;
    return { lv: Object.fromEntries(Object.entries(LV0).map(([n, v]) => [n, y(v)])), y };
  }
  function backView(e, g, tilt, rot) {
    const sk = e.skin(); floor(g, 560);
    g.save(); g.translate(CX, 470); g.rotate((tilt || 0) * Math.PI / 180); g.translate(-CX, -470);
    const sw = 150 * Math.cos((rot || 0) * Math.PI / 180), ph = e.photo('back');
    if (ph) {   // 실사 뒷모습(tools/genai_body.py --back): 엉덩뼈 능선 위만 옆으로 굽히고(돌림) 몸통 돌리기는 가로로 좁힘. 다리는 그대로
      g.restore();
      const py = ph.marks.crest || 470, sx = Math.max(0.55, Math.cos((rot || 0) * Math.PI / 180));
      g.save(); g.beginPath(); g.rect(0, py, W, H - py); g.clip(); e.photoBody(g, ph, true); g.restore();
      // 위로 갈수록 조금씩 더 돌린 가로 띠 30개(척추가 휘듯이) — 능선 근처는 거의 안 돌아 틈이 안 생김
      const n = 30, hh = py / n;
      for (let i = 0; i < n; i++) {
        const y0 = i * hh, a = (tilt || 0) * Math.PI / 180 * (1 - (y0 + hh / 2) / py);
        g.save(); g.translate(CX, py); g.rotate(a); g.scale(sx, 1); g.translate(-CX, -py);
        g.beginPath(); g.rect(0, y0 - 4, W, hh + (i === n - 1 ? 5 : 4)); g.clip(); e.photoBody(g, ph, true); g.restore();
      }
      note(g, '환자 왼쪽', CX - 260, 590); note(g, '환자 오른쪽', CX + 260, 590); note(g, '뒤에서 본 모습', CX, 30);
      return;
    }
    g.fillStyle = sk; g.strokeStyle = LINE; g.lineWidth = 2;
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(CX + d * sw, 185); g.quadraticCurveTo(CX + d * (sw + 50), 300, CX + d * (sw + 50), 460); g.lineTo(CX + d * (sw + 18), 465); g.quadraticCurveTo(CX + d * (sw + 15), 320, CX + d * (sw - 20), 250); g.closePath(); g.fill(); g.stroke(); }
    g.beginPath(); g.moveTo(CX - sw, 180); g.quadraticCurveTo(CX, 155, CX + sw, 180); g.lineTo(CX + 120, 360); g.quadraticCurveTo(CX + 115, 440, CX + 130, 480); g.lineTo(CX - 130, 480); g.quadraticCurveTo(CX - 115, 440, CX - 120, 360); g.closePath(); g.fill(); g.stroke();
    const L = e.look(); g.fillRect(CX - 26, 125, 52, 50); if (L.long) { g.fillStyle = L.hair; g.beginPath(); g.ellipse(CX, 120, 62, 95, 0, 0, 7); g.fill(); } ell(g, CX, 85, 54, 62, L.hair, LINE);
    g.strokeStyle = 'rgba(80,40,20,.25)'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(CX + d * 30, 205); g.lineTo(CX + d * 90, 215); g.lineTo(CX + d * 70, 290); g.stroke(); }
    g.strokeStyle = 'rgba(80,40,20,.35)'; g.setLineDash([3, 7]); g.lineWidth = 3; g.beginPath(); g.moveTo(CX, 180); g.lineTo(CX, 455); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#5f7f9a'; g.fillRect(CX - 131, 460, 262, 100);
    g.restore();
    note(g, '환자 왼쪽', CX - 260, 590); note(g, '환자 오른쪽', CX + 260, 590); note(g, '뒤에서 본 모습', CX, 30);
  }
  BE.draw.backView = backView;
  S.back = {
    pts() { return []; }, hint: '뒤에서 척추 정렬과 피부를 보세요(옆모습 작은 그림 포함)',
    draw(g) {
      const p = this.p; backView(this, g, p.curve === 'list_R' ? 4 : 0);
      if (p.ulcer) { const uy = levels(this).y(455); ell(g, CX, uy, 34, 24, '#8a2a3a', 'rgba(0,0,0,.3)'); ell(g, CX, uy, 16, 10, '#d8c8a0'); }
      ell(g, 1040, 300, 100, 140, '#1a2529', 'rgba(150,200,190,.35)'); note(g, '옆에서 본 등', 1040, 460);
      const su = BE.draw.scenePhoto(this, 'stand', 'upper'), spm = BE.draw.scenePhoto(this, 'stand', 'plate');
      if (su && spm && spm.marks.hip) {                         // 실사: 서 있는 옆모습 상체. 등이 굽은 소견은 상체를 앞으로 기울여 표현
        const m = spm.marks, iw = su.img.naturalWidth, ih = su.img.naturalHeight, bh = 360, bw = bh * iw / ih / m.hip[1] * 0.86, ang = (p.curve === 'kyphosis' ? 13 : p.curve === 'flat' ? -3 : 0) * Math.PI / 180, ox = 1040 - m.hip[0] * bw, oy = 425 - m.hip[1] * bh;
        g.save(); g.beginPath(); g.ellipse(1040, 300, 98, 138, 0, 0, 7); g.clip(); g.fillStyle = '#c9cfd0'; g.fillRect(930, 150, 220, 300);
        g.translate(1040, 425); g.rotate(ang); g.translate(-1040, -425); g.drawImage(su.img, ox, oy, bw, bh); g.restore();
        return;
      }
      const k = p.curve === 'kyphosis' ? 40 : 15, l = p.curve === 'flat' ? 0 : 18;
      g.strokeStyle = this.skin(); g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(1045, 180); g.bezierCurveTo(1045 + k, 250, 1045 + k * 0.4, 330, 1040 - l, 370); g.quadraticCurveTo(1035 - l * 0.6, 400, 1045, 425); g.stroke();
      ell(g, 1030 - (p.curve === 'kyphosis' ? 10 : 0), 168, 22, 22, this.look().hair);
    },
  };
  S.backp = {
    pts() { const { lv, y } = levels(this), o = Object.entries(lv).map(([k, v]) => ({ k, x: CX, y: v, n: `${k} 극돌기 누르기` })); o.push({ k: 'SI_L', x: CX - 45, y: y(455), n: '왼쪽 엉치엉덩관절' }, { k: 'SI_R', x: CX + 45, y: y(455), n: '오른쪽 엉치엉덩관절' }, { k: 'cva_L', x: CX - 75, y: y(335), n: '왼쪽 늑척추각(주먹으로 두드림)' }, { k: 'cva_R', x: CX + 75, y: y(335), n: '오른쪽 늑척추각' }, { k: 'para_L', x: CX - 45, y: y(400), n: '왼쪽 허리 근육' }, { k: 'para_R', x: CX + 45, y: y(400), n: '오른쪽 허리 근육' }); return o; },
    draw(g) { backView(this, g, this.p.curve === 'list_R' ? 4 : 0); },
    exam(q) {
      const p = this.p, k = q.k, hit = (p.tender || []).includes(k) || (k.startsWith('cva') && p.cva === k.slice(-1)) || (k.startsWith('para') && p.para === k.slice(-1));
      return { say: hit ? (k.startsWith('cva') ? '아야! 옆구리가 울려요!' : '아야! 거기요, 거기 아파요.') : '', felt: hit ? '누르거나 두드리면 움찔하며 아파함.' : '아파하지 않음.' };
    },
  };
  const MOV = { flex: [80, '앞으로 굽히기'], ext: [25, '뒤로 젖히기'], latR: [30, '오른쪽으로 옆 굽히기'], latL: [30, '왼쪽으로 옆 굽히기'], rotR: [40, '오른쪽으로 돌리기'], rotL: [40, '왼쪽으로 돌리기'] };
  // 실사 서 있는 옆모습(tools/genai_scenes.py layers stand): 배경판 위에 상체 조각을 고관절 둘레로 기울임. bend > 0 = 앞으로 굽힘(앞 = 화면 오른쪽)
  function standPhoto(e, g, bend) {
    const P = BE.draw.scenePhoto(e, 'stand', 'plate'), U = BE.draw.scenePhoto(e, 'stand', 'upper'), LW = BE.draw.scenePhoto(e, 'stand', 'lower');
    if (!P || !U || !P.marks.hip) return false;
    const m = P.marks, iw = P.img.naturalWidth, ih = P.img.naturalHeight, bh = 440 / (m.feet - m.top), bw = bh * iw / ih;
    const x0 = 250 - m.hip[0] * bw, y0 = 515 - m.feet * bh, hip = [x0 + m.hip[0] * bw, y0 + m.hip[1] * bh], uMax = Math.min(1, (560 - x0) / bw);
    if (LW) g.drawImage(LW.img, x0, y0, bw, bh);                // 아랫몸(오려 낸 조각) — 네모 배경판 없이 어두운 진찰 화면 위에
    else {
      g.save(); g.beginPath(); g.rect(0, 0, 560, H); g.clip();
      g.drawImage(P.img, 0, 0, iw * uMax, ih, x0, y0, bw * uMax, bh);
      const fx = Math.min(560, x0 + bw * uMax), gr = g.createLinearGradient(fx - 90, 0, fx, 0);   // 오른쪽 끝을 배경색으로 녹임
      gr.addColorStop(0, 'rgba(16,22,25,0)'); gr.addColorStop(1, 'rgba(16,22,25,1)'); g.fillStyle = gr; g.fillRect(fx - 90, y0, 92, bh);
      g.restore();
    }
    g.save(); g.translate(hip[0], hip[1]); g.rotate(bend * Math.PI / 180); g.translate(-hip[0], -hip[1]); g.drawImage(U.img, x0, y0, bw, bh); g.restore();
    return true;
  }
  S.backrom = {
    pts() { return Object.keys(MOV).map((k, i) => ({ k, x: 560 + i * 110, y: 95, n: MOV[k][1] })); },
    hint: '아래 동그라미를 눌러 허리 움직임을 시켜 보세요',
    draw(g) {
      const p = this.p, m = this.act && MOV[this.act.k] ? this.act.k : null, kk = this.since();
      const deg = m ? MOV[m][0] * ((p.rom || {})[m] == null ? 1 : p.rom[m]) * ease(kk / 1.8) * (kk > 5 ? Math.max(0, 1 - (kk - 5)) : 1) : 0;
      floor(g, 520);
      const sk = this.skin(), hip = [330, 330], sgn = m === 'ext' ? 1 : -1, a = (m === 'flex' || m === 'ext' ? sgn * deg : 0) * Math.PI / 180;
      const photo = standPhoto(this, g, m === 'flex' ? deg : m === 'ext' ? -deg : 0);
      if (!photo) {
      limb(g, [hip, [330, 420], [330, 510]], 34, sk);
      const top = [hip[0] + Math.sin(-a) * 190, hip[1] - Math.cos(a) * 190];
      limb(g, [hip, top], 60, sk); ell(g, top[0] + Math.sin(-a) * 45, top[1] - Math.cos(a) * 45, 36, 36, sk, LINE);
      limb(g, [[top[0] + Math.sin(-a) * -10, top[1] + 10], [top[0] + Math.sin(-a) * -10, top[1] + 150]], 20, sk);
      g.fillStyle = '#5f7f9a'; g.fillRect(300, 300, 62, 70);
      }
      note(g, '옆에서(앞 = 오른쪽)', photo ? 250 : 330, 30);
      g.save(); g.translate(500, 0); g.scale(0.62, 0.62); g.translate(0, 150);
      backView(this, g, m === 'latR' ? deg : m === 'latL' ? -deg : 0, m === 'rotR' || m === 'rotL' ? deg : 0);
      g.restore();
      Object.keys(MOV).forEach((k, i) => note(g, MOV[k][1].replace('으로 ', ' ').replace('오른쪽', '오른').replace('왼쪽', '왼'), 560 + i * 110, 130));
      if (m) { txt(g, `${MOV[m][1]} 약 ${Math.round(deg)}°`, 880, 500, { size: 18, w: 600, c: '#e8d7a6', al: 'center' }); }
    },
    exam(q) {
      const p = this.p, r = (p.rom || {})[q.k] == null ? 1 : p.rom[q.k], deg = Math.round(MOV[q.k][0] * r), pain = (p.pain || []).includes(q.k);
      return { felt: `${MOV[q.k][1]}: 약 ${deg}° (보통 약 ${MOV[q.k][0]}°)${pain ? ', 움직일 때 아파함' : ''}.`, say: pain ? '아, 허리가 아파서 더는 못 하겠어요.' : r < 1 ? '이 이상은 안 돼요.' : '' };
    },
  };

  // ================================================================ SLR — 누운 다리를 올리다 아파하는 각도에서 멈춤
  S.slr = {
    pts() { return [{ k: 'R', x: 780, y: 358, n: '오른쪽 다리 곧게 들어 올리기' }, { k: 'L', x: 915, y: 358, n: '왼쪽 다리 곧게 들어 올리기' }]; },
    hint: '동그라미를 누르면 무릎을 편 채 다리를 천천히 올립니다',
    draw(g) {
      floor(g, 560);
      const k = this.act ? this.act.k : null, v = k ? this.p[k] || 0 : 0, tgt = v > 0 ? v : 80, kk = this.since();
      const ang = k ? tgt * ease(kk / 2.6) * (kk > 6 ? Math.max(0, 1 - (kk - 6) / 1.5) : 1) : 0;
      g.save(); g.translate(60, 88); g.scale(0.9, 0.9);   // 80° 든 다리 끝까지 화면 안에 들어오는 가장 큰 배율
      const L = lying(this, g, { hipN: k === 'R' ? ang : 0, hipF: k === 'L' ? ang : 0 });
      if (k) { protractor(g, L.hip[0], L.hip[1], 120, ang, 0); if (k === 'R') finger(g, L.an[0], L.an[1] + 20, 1); }
      g.restore();
      note(g, '옆에서 본 누운 환자(가까운 다리 = 오른쪽)', 600, 590);
    },
    exam(q) {
      const v = this.p[q.k] || 0;
      return v > 0 ? { felt: `다리를 약 ${v}°쯤 올리자 엉덩이에서 다리 뒤쪽으로 뻗치는 통증을 호소함.`, say: '아악! 엉덩이에서 다리 뒤로 찌릿해요!' } : { felt: '80°까지 올려도 다리 뒤로 뻗치는 통증이 없음(허벅지 뒤가 당기는 정도).', say: '허벅지 뒤가 좀 당기기만 해요.' };
    },
  };
})();

/* ---- 4부: 신경(안면 감각·운동, 청력, 감각, 근력, 뇌막 자극) · 인지(기억·계산·지남력·명령·그리기) */
(function () {
  'use strict';
  const BE = window.BodyEngine, S = BE.SCENES, W = 1200, H = 600, CX = 600, mix = BE.mix;
  const { ell, txt, limb, rrect, face, figure, hand, lying, note, fork, finger, ring, protractor, floor, footShape, photoFig } = BE.draw;
  const LINE = 'rgba(0,0,0,.35)', SIDES = [['R', -1], ['L', 1]];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (k) => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const SN = (s) => s === 'R' ? '오른쪽' : '왼쪽';

  // ================================================================ 안면 감각 — 솜으로 V1·V2·V3 를 좌우 비교
  const FS = { V1: [-0.3, -0.36, '이마'], V2: [-0.42, 0.12, '뺨'], V3: [-0.32, 0.62, '턱'] };
  S.fsens = {
    pts() { const o = []; for (const [k, d] of SIDES) for (const [v, [x, y, n]] of Object.entries(FS)) o.push({ k: k + '.' + v, x: 600 + d * Math.abs(x) * 200, y: 290 + y * 200, n: `${SN(k)} ${n}(${v}) 솜으로 건드리기` }); return o; },
    hint: '이마·뺨·턱 동그라미를 좌우 번갈아 눌러 "똑같이 느껴지세요?" 물어봅니다',
    draw(g) { floor(g, 560); face(this, g, 600, 290, 200, { eR: 0.05, eL: 0.05 }); note(g, '눈을 감게 하고 검사', 600, 585); if (this.sel) { ring(g, this.sel.x, this.sel.y, this.since() * 1.5); } },
    exam(q) {
      const [s, v] = q.k.split('.'), val = (this.p[s] || {})[v];
      if (val === 'trigger') return { say: '아악! 거기 건드리면 전기 오듯이 찌릿해요!', felt: '살짝 건드리자 얼굴을 찡그리며 몹시 아파함.' };
      if (this.p.midline && val) return { say: '여기부터 딱 안 느껴져요. 가운데 선에서요.', felt: '' };
      if (val) return { say: val <= 0.5 ? '이쪽은 덜 느껴져요. 반대쪽의 반 정도요.' : '이쪽이 조금 덜 느껴지는 것 같아요.', felt: '' };
      return { say: '네, 느껴져요. 양쪽 똑같아요.', felt: '' };
    },
  };

  // ================================================================ 안면 운동 — 이마 주름 → 눈 꼭 감기 → 웃기 를 반복
  const STEPS = [['rest', '가만히 계세요'], ['brow', '눈썹을 올려 보세요(이마 주름)'], ['close', '눈을 꼭 감아 보세요'], ['smile', '이를 보이며 웃어 보세요'], ['puff', '볼을 부풀려 보세요']];
  function fexpr(e) {
    const p = e.p, k = e.since('act') < 1e8 ? e.since('act') : e.t, step = Math.floor(k / 2.2) % STEPS.length, ph = ease(((k / 2.2) % 1) / 0.35);
    const amp = p.masked ? 0.3 : 1, o = { eR: 1, eL: 1 }, st = STEPS[step][0];
    const weak = (s) => p[s] === 'lmn' || p[s] === 'weak' ? 'lmn' : p[s] === 'umn' ? 'umn' : '';
    for (const [s] of SIDES) {
      const w = weak(s), b = 'b' + s, m = 'm' + s, ey = 'e' + s;
      o[b] = st === 'brow' ? ph * amp * (w === 'lmn' ? 0.05 : 1) : 0;
      o[ey] = st === 'close' ? 1 - ph * (w === 'lmn' ? 0.7 : w === 'umn' ? 0.92 : 1) : 1;
      if (st === 'close' && w === 'lmn') o['gy' + s] = -1.2 * ph;
      o[m] = st === 'smile' ? ph * amp * (w ? 0.08 : 1) : w === 'lmn' ? -0.35 : w === 'umn' ? -0.15 : 0;
      if (w) o['flat' + s] = 1;
    }
    o.teeth = st === 'smile' && ph > 0.3; o.open = o.teeth ? 0.1 : 0;
    o.puff = st === 'puff' ? ph * amp : 0;
    if (st === 'rest' && (e.t % (p.masked ? 9 : 4)) < 0.15) { o.eR = 0.05; o.eL = 0.05; }
    return { o, step, ph, amp };
  }
  // 실사 표정의 얼굴 반쪽별 세기. 말초성(lmn) 마비 = 그쪽 이마·눈·입 모두 약함(눈은 덜 감김), 중추성(umn) = 이마는 정상, 입만 약함
  function exprW(e, F) {
    const p = e.p, st = STEPS[F.step][0], ph = F.ph, amp = F.amp, o = { eR: F.o.eR, eL: F.o.eL }, a = {};
    const weak = (s) => p[s] === 'lmn' || p[s] === 'weak' ? 'lmn' : p[s] === 'umn' ? 'umn' : '';
    for (const [s] of SIDES) {
      const w = weak(s);
      a[s] = st === 'brow' ? ph * amp * (w === 'lmn' ? 0 : 1)
        : st === 'close' ? ph * (w === 'lmn' ? 0 : w === 'umn' ? 0.85 : 1)
        : st === 'smile' ? ph * amp * (w === 'lmn' ? 0 : w === 'umn' ? 0.15 : 1)
        : st === 'puff' ? ph * amp * (w ? 0.25 : 1) : 0;
      if (st === 'close' && w === 'lmn') o['e' + s] = 1 - 0.25 * ph;   // 거의 안 감기는 눈(정상 얼굴에 눈꺼풀을 칠함)
    }
    return { st, aR: a.R, aL: a.L, o };
  }
  S.fmotor = {
    pts() { return [{ k: 'chv_R', x: 430, y: 300, n: '오른쪽 귀 앞 볼 두드리기(Chvostek)' }, { k: 'chv_L', x: 770, y: 300, n: '왼쪽 귀 앞 볼 두드리기' }]; },
    hint: '진찰하기를 누르면 표정 짓기를 차례로 시킵니다',
    draw(g) {
      floor(g, 560); const F = fexpr(this), { o, step } = F, p = this.p;
      if (this.act && this.act.k.startsWith('chv') && p.chvostek && this.since() < 0.6) { const s = this.act.k.slice(-1); o['m' + s] = 0.5 * Math.sin(this.since() * 40); }
      const X = exprW(this, F);
      if (this.act && this.act.k.startsWith('chv') && p.chvostek && this.since() < 0.6 && X.st === 'rest') {   // 입꼬리 씰룩: 그쪽 반만 웃는 사진을 잠깐씩
        X.st = 'smile'; X['a' + this.act.k.slice(-1)] = Math.max(0, Math.sin(this.since() * 40)) * 0.45;
      }
      const photo = BE.draw.exprFace(this, g, 600, 280, 210, X.st, X.aR, X.aL, X.o);
      if (!photo && o.puff) for (const [s, d] of SIDES) { const w = p[s] === 'lmn' || p[s] === 'weak'; ell(g, 600 + d * 125, 380, 50 * o.puff * (w ? 0.4 : 1), 46 * o.puff * (w ? 0.4 : 1), this.skin()); }
      if (!photo) face(this, g, 600, 280, 210, Object.assign({ code: true }, o));
      if (!photo && o.puff) for (const [s, d] of SIDES) { const w = p[s] === 'lmn' || p[s] === 'weak'; ell(g, 600 + d * 110, 360, 55 * o.puff * (w ? 0.35 : 1), 45 * o.puff * (w ? 0.35 : 1), this.skin()); }
      rrect(g, 830, 40, 340, 46, 12, 'rgba(232,215,166,.92)'); txt(g, STEPS[step][1], 1000, 70, { size: 17, w: 600, c: '#1a2529', al: 'center' });
      if (this.act && this.act.k.startsWith('chv') && this.since() < 1) finger(g, this.act.k === 'chv_R' ? 430 : 770, 300, 1);
    },
    auto() { return {}; },
    exam(q) { this.act = { k: q.k, t0: this.t }; return { felt: this.p.chvostek ? '두드리자 같은 쪽 입꼬리가 씰룩 움직임.' : '두드려도 얼굴 근육이 움직이지 않음.' }; },
  };

  // ================================================================ 청력 — 속삭임·Weber·Rinne
  S.hear = {
    pts() { return [{ k: 'wR', x: 430, y: 290, n: '오른쪽 귀에 속삭이기(반대쪽 귀는 막고)' }, { k: 'wL', x: 770, y: 290, n: '왼쪽 귀에 속삭이기' }, { k: 'weber', x: 600, y: 215, n: 'Weber — 이마 가운데에 소리굽쇠' }, { k: 'rR', x: 430, y: 380, n: '오른쪽 Rinne — 귀 뒤 뼈 → 귀 앞' }, { k: 'rL', x: 770, y: 380, n: '왼쪽 Rinne' }]; },
    hint: '귀 옆(속삭임)·이마(Weber)·귀 뒤(Rinne) 동그라미를 눌러 보세요',
    draw(g) { floor(g, 560); face(this, g, 600, 290, 200, {}); if (this.sel) { const k = this.since(); if (this.sel.k === 'wR' || this.sel.k === 'wL') { rrect(g, this.sel.x + (this.sel.k === 'wR' ? -190 : 40), 220, 150, 44, 12, 'rgba(232,215,166,.9)'); txt(g, '"사과…"', this.sel.x + (this.sel.k === 'wR' ? -115 : 115), 249, { size: 17, c: '#1a2529', al: 'center' }); } else fork(g, this.sel.x, this.sel.y, k); } },
    exam(q) {
      const p = this.p, R = p.R == null ? 1 : p.R, L = p.L == null ? 1 : p.L, type = p.type || 'sn', k = q.k;
      if (k === 'wR' || k === 'wL') { const v = k === 'wR' ? R : L; return { say: v >= 0.9 ? '사과요.' : v >= 0.55 ? '네? …사과요?' : '뭐라고요? 잘 안 들려요.' }; }
      if (k === 'weber') {
        if (Math.abs(R - L) < 0.15) return { say: '가운데서 똑같이 들려요.' };
        const worse = R < L ? 'R' : 'L', better = worse === 'R' ? 'L' : 'R', side = type === 'sn' ? better : worse;
        return { say: `${SN(side)}에서 더 크게 들려요.` };
      }
      const s = k === 'rR' ? 'R' : 'L', v = s === 'R' ? R : L, bcBetter = v < 0.9 && (type === 'cond' || type === 'mixed');
      return { say: bcBetter ? '뼈에 댔을 때가 더 크게 들렸어요. 귀 앞에서는 잘 안 들려요.' : '귀 앞에 댔을 때가 더 오래 들려요.' };
    },
  };

  // ================================================================ 감각 — 몸 그림 + 손·발 확대, 누른 곳마다 환자가 대답
  // 실사 손바닥(피부 진찰실 정상 손, tools/body_limbs.py — 손끝 위치는 손 모양에서 자동으로 찾음). 오른손 = 화면 왼쪽(엄지 바깥), 왼손은 뒤집음
  const PB2 = { R: [748, 40, 205, 410], L: [978, 40, 205, 410] };
  function palmLay(e) {
    const D = BE.draw, palm = D.limbPhoto(e, 'palm'), pm = palm && palm.m.palm;
    if (!pm || !pm.index) return null;
    const at = (k, uv) => { const b = PB2[k]; return [b[0] + (k === 'L' ? 1 - uv[0] : uv[0]) * b[2], b[1] + uv[1] * b[3]]; };
    return {
      pm, at,
      draw(g) {
        for (const [k] of SIDES) { const b = PB2[k]; D.limbBox(g, palm, b[0], b[1], b[2], b[3], { flip: k === 'L' }); note(g, k === 'R' ? '오른손(손바닥)' : '왼손(손바닥)', b[0] + b[2] / 2, b[1] + b[3] + 22); }
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
      },
    };
  }
  function sensFig(e, g, legs) {
    floor(g, 575);
    const PF = photoFig(e);
    const F = PF ? (PF.draw(g), PF.J) : figure(e, g, 300, 40, 520, { armOut: legs ? 0 : 0.4 });
    const hp = {};
    const PL = !legs && palmLay(e);
    if (PL) PL.draw(g);
    else if (!legs) for (const [k, d] of SIDES) { hp[k] = hand(e, g, 820 + (d < 0 ? 0 : 240), 270, 120, d, { palm: true }); note(g, k === 'R' ? '오른손(손바닥)' : '왼손(손바닥)', 820 + (d < 0 ? 0 : 240), 410); }
    else if (soleLay(e)) soleLay(e).draw(g);
    else for (const [k, d] of SIDES) { const x = 820 + (d < 0 ? 0 : 240), sk = e.skin(); footShape(g, x, 305, 60, 122, -d, sk, { sole: true }); note(g, k === 'R' ? '오른발 바닥' : '왼발 바닥', x, 450); }
    return { F, hp };
  }
  // 실사 발바닥(누운 환자의 양 발바닥, 발끝 쪽에서 봄 — 오른발 = 화면 왼쪽). 지점은 tools/genai_scenes.py MARKS
  const SB = [735, 60, 450, 450];
  function soleLay(e) {
    const ph = BE.draw.scenePhoto(e, 'sole', 'soles'), m = ph && ph.marks;
    if (!m || !m.R) return null;
    const at = (uv) => [SB[0] + uv[0] * SB[2], SB[1] + uv[1] * SB[3]];
    return {
      m, at,
      draw(g) {
        g.save(); g.beginPath(); g.roundRect ? g.roundRect(SB[0], SB[1], SB[2], SB[3], 14) : g.rect(SB[0], SB[1], SB[2], SB[3]); g.clip();
        g.drawImage(ph.img, SB[0], SB[1], SB[2], SB[3]); g.restore();
        note(g, '오른발 바닥', SB[0] + SB[2] * 0.3, SB[1] + SB[3] + 22); note(g, '왼발 바닥', SB[0] + SB[2] * 0.7, SB[1] + SB[3] + 22);
        txt(g, 'AI 생성 이미지', W - 16, H - 12, { size: 13, c: 'rgba(232,215,166,.75)', al: 'right' });
      },
    };
  }
  function sensPts(e, legs) {
    const u = 5.2, cx = 300, top = 40, o = [], PF = photoFig(e), P = PF && PF.J;
    const at = (key, fx, fy) => P ? { x: P[key][0], y: P[key][1] } : { x: fx, y: fy };   // 실사 몸이면 사진 위 지점
    if (!legs) {
      for (const [k, d] of SIDES) {
        const ao = 0.4;
        o.push({ k: k + '.uarm', ...at('uarm_' + k, cx + d * (14.5 + ao * 2.5) * u, top + 26 * u), n: `${SN(k)} 위팔` }, { k: k + '.farm', ...at('farm_' + k, cx + d * (17 + ao * 7) * u, top + 41 * u), n: `${SN(k)} 아래팔` });
        const x = 820 + (d < 0 ? 0 : 240), ts = -d, PL = palmLay(e); // 손바닥에서 엄지는 바깥쪽
        if (PL) { const q = (j) => { const [hx, hy] = PL.at(k, PL.pm[j]); return { x: hx, y: hy }; }; o.push({ k: k + '.thumb', ...q('thumb'), n: `${SN(k)} 엄지 끝` }, { k: k + '.index', ...q('index'), n: `${SN(k)} 검지 끝` }, { k: k + '.little', ...q('little'), n: `${SN(k)} 새끼손가락 끝` }, { k: k + '.web', ...q('web'), n: `${SN(k)} 엄지-검지 사이` }); continue; }
        o.push({ k: k + '.thumb', x: x + ts * 0.7 * 120, y: 270 - 0.32 * 120, n: `${SN(k)} 엄지 끝` }, { k: k + '.index', x: x + ts * 0.27 * 120, y: 270 - 0.3 * 120 - 0.55 * 120, n: `${SN(k)} 검지 끝` }, { k: k + '.little', x: x - ts * 0.26 * 120, y: 270 - 0.3 * 120 - 0.5 * 120, n: `${SN(k)} 새끼손가락 끝` }, { k: k + '.web', x: x + ts * 0.3 * 120, y: 270 - 0.1 * 120, n: `${SN(k)} 손등 엄지-검지 사이` });
      }
    } else {
      for (const [k, d] of SIDES) {
        o.push({ k: k + '.thigh', ...at('thigh_' + k, cx + d * 7.2 * u, top + 62 * u), n: `${SN(k)} 허벅지 앞` }, { k: k + '.shinM', ...at('shinM_' + k, cx + d * 5 * u, top + 84 * u), n: `${SN(k)} 정강이 안쪽` }, { k: k + '.calfL', ...at('calfL_' + k, cx + d * 10 * u, top + 82 * u), n: `${SN(k)} 종아리 바깥쪽` }, { k: k + '.dorsum', ...at('foot_' + k, cx + d * 8.5 * u, top + 97 * u), n: `${SN(k)} 발등` });
        const x = 820 + (d < 0 ? 0 : 240);
        const SL = soleLay(e);
        if (SL) { const q = (j) => { const [px, py] = SL.at(SL.m[k][j]); return { x: px, y: py }; }; o.push({ k: k + '.sole', ...q('sole'), n: `${SN(k)} 발바닥 바깥쪽·새끼발가락` }, { k: k + '.vib', ...q('vib'), n: `${SN(k)} 안쪽 복사뼈 — 소리굽쇠 진동` }, { k: k + '.propr', ...q('propr'), n: `${SN(k)} 엄지발가락 위치감각(위/아래)` }); continue; }
        o.push({ k: k + '.sole', x: x + d * 40, y: 330, n: `${SN(k)} 발바닥 바깥쪽·새끼발가락` }, { k: k + '.vib', x: x, y: 520, n: `${SN(k)} 안쪽 복사뼈 — 소리굽쇠 진동` }, { k: k + '.propr', x: x - d * 34, y: 175, n: `${SN(k)} 엄지발가락 위치감각(위/아래)` });
      }
      o.push({ k: 'C.above', ...at('above', cx, top + 37 * u), n: '배꼽 위' }, { k: 'C.below', ...at('below', cx, top + 45 * u), n: '배꼽 아래' }, { k: 'C.saddle', ...at('saddle', cx, top + 57.5 * u), n: '엉덩이 안쪽·회음부(안장 부위)' });
    }
    return o;
  }
  function sensHit(p, key) {
    const [s, part] = key.split('.'), pat = p.pat;
    const handP = ['thumb', 'index', 'little', 'web'].includes(part), arm = handP || ['farm', 'uarm'].includes(part), leg = ['thigh', 'shinM', 'calfL', 'dorsum', 'sole'].includes(part);
    switch (pat) {
      case 'glove': return handP;
      case 'median_R': return s === 'R' && ['thumb', 'index'].includes(part);
      case 'radial_R': return s === 'R' && part === 'web';
      case 'radial_L': return s === 'L' && part === 'web';
      case 'hemi_R': return s === 'R' && (arm || leg);
      case 'stocking': return ['dorsum', 'sole'].includes(part);
      case 'L5_L': return s === 'L' && ['calfL', 'dorsum'].includes(part);
      case 'S1_L': return s === 'L' && part === 'sole';
      case 'S1_B': return part === 'sole';
      case 'foot_R': return s === 'R' && ['dorsum', 'sole'].includes(part);
      case 'peroneal_R': return s === 'R' && ['calfL', 'dorsum'].includes(part);
      case 'level_T10': return leg || part === 'below' || part === 'saddle';
      case 'saddle': return part === 'saddle';
      case 'nonanatomic': return s === 'L' && leg;
      default: return false;
    }
  }
  function sensExam(q) {
    const p = this.p, part = q.k.split('.')[1];
    if (part === 'vib') return { say: p.vib || p.pat === 'proprio' ? '울리는 것 같기도 하고… 잘 모르겠어요.' : '윙윙 울려요… 이제 멈췄어요.' };
    if (part === 'propr') return { say: p.propr || p.pat === 'proprio' ? '음… 아래요? (틀림)' : '위로요.' };
    if (!sensHit(p, q.k)) return { say: '네, 잘 느껴져요. 반대쪽이랑 똑같아요.' };
    return { say: p.kind === 'absent' ? '거기는 전혀 안 느껴져요.' : p.kind === 'tingle' ? '저릿저릿하고 좀 둔해요.' : '여기는 덜 느껴져요. 반대쪽의 반 정도요.' };
  }
  S.sarm = { pts() { return sensPts(this, false); }, draw(g) { sensFig(this, g, false); if (this.sel) ring(g, this.sel.x, this.sel.y, this.since() * 1.5); }, exam: sensExam, hint: '눈을 감게 하고 동그라미를 눌러 좌우를 비교합니다(솜·핀)' };
  S.sleg = { pts() { return sensPts(this, true); }, draw(g) { sensFig(this, g, true); if (this.sel) { if (this.sel.k.endsWith('vib')) fork(g, this.sel.x, this.sel.y, this.since()); else ring(g, this.sel.x, this.sel.y, this.since() * 1.5); } }, exam: sensExam, hint: '눈을 감게 하고 동그라미를 눌러 좌우를 비교합니다(솜·핀·소리굽쇠)' };

  // ================================================================ 근력 — 버티게 하고 힘 막대로 보여 줌(등급은 학생이 판단)
  const MUS_A = { sh_abd: '어깨 벌리기', el_flex: '팔꿈치 굽히기', wr_ext: '손목 펴기', grip: '손 쥐기', fing_ext: '손가락 펴기', fing: '손가락 벌리기', thumb: '엄지 벌리기' };
  const MUS_L = { hip_flex: '고관절 굽히기(허벅지 들기)', knee_ext: '무릎 펴기', ankle_df: '발목 위로 젖히기', ankle_pf: '발목 아래로 누르기', ehl: '엄지발가락 위로 젖히기', evert: '발 바깥으로 돌리기' };
  const DESC = { 5: '검사자가 세게 눌러도 끝까지 버팀', 4: '저항을 어느 정도 이기지만 세게 누르면 밀림', 3: '중력을 이기고 들어 올리지만 조금만 눌러도 밀림', 2: '중력이 없는 옆 방향으로만 움직임', 1: '근육이 움찔하는 것만 보이고 관절은 움직이지 않음', 0: '움직임도 근육 수축도 없음' };
  function grade(p, s, m) { const v = p[s] || {}; return v.all != null ? v.all : v[m] != null ? v[m] : 5; }
  const HOOV = { x: 775, y: 172, s: 0.3 };   // 누운 사진(1200 폭 좌표)을 오른쪽 작은 칸에 넣는 위치·배율
  function powPts(e, legs) {
    const u = 5.2, cx = 300, top = 40, o = [], PF = photoFig(e), P = PF && PF.J;
    const at = (key, fx, fy, dx = 0, dy = 0) => P ? { x: P[key][0] + dx, y: P[key][1] + dy } : { x: fx, y: fy };   // 실사 몸이면 사진 위 지점
    for (const [k, d] of SIDES) {
      if (!legs) {
        o.push({ k: k + '.sh_abd', ...at('shoulder_' + k, cx + d * 13 * u, top + 15 * u, 0, -8) }, { k: k + '.el_flex', ...at('uarm_' + k, cx + d * 14.5 * u, top + 26 * u) }, { k: k + '.wr_ext', ...at('farm_' + k, cx + d * 17 * u, top + 41 * u) }, { k: k + '.grip', ...at('hand_' + k, cx + d * 19 * u, top + 53 * u) });
        const x = 820 + (d < 0 ? 0 : 240);
        const PL = palmLay(e), q = (j, fx, fy) => { if (!PL) return { x: fx, y: fy }; const [hx, hy] = PL.at(k, PL.pm[j]); return { x: hx, y: hy }; };
        o.push({ k: k + '.fing_ext', ...q('fing_ext', x, 120) }, { k: k + '.fing', ...q('fing', x - d * 40, 180) }, { k: k + '.thumb', ...q('thumb_abd', x + d * 80, 230) });
      } else {
        o.push({ k: k + '.hip_flex', ...at('hip_' + k, cx + d * 7 * u, top + 57 * u) }, { k: k + '.knee_ext', ...at('quad_' + k, cx + d * 7.3 * u, top + 67 * u) }, { k: k + '.ankle_df', ...at('shin_' + k, cx + d * 7.3 * u, top + 82 * u) }, { k: k + '.ankle_pf', ...at('calfP_' + k, cx + d * 11 * u, top + 86 * u) }, { k: k + '.ehl', ...at('mtp_' + k, cx + d * 9 * u, top + 99 * u) }, { k: k + '.evert', ...at('footL_' + k, cx + d * 12.5 * u, top + 96 * u) });
      }
    }
    for (const q of o) { const [s, m] = q.k.split('.'); q.n = `${SN(s)} ${(legs ? MUS_L : MUS_A)[m]} — 버티게 하기`; }
    if (legs) o.push({ k: 'hoover', x: P ? HOOV.x + 990 * HOOV.s : 600, y: P ? HOOV.y + 310 * HOOV.s : 520, n: 'Hoover 검사 — 누워서 한쪽 다리를 들 때 반대쪽 발뒤꿈치 힘' });
    return o;
  }
  function powDraw(g, legs) {
    floor(g, 575); const PF = photoFig(this);
    if (PF) PF.draw(g); else figure(this, g, 300, 40, 520, {});
    const PL = !legs && palmLay(this);
    if (PL) PL.draw(g);
    else if (!legs) for (const [k, d] of SIDES) { hand(this, g, 820 + (d < 0 ? 0 : 240), 200, 110, d, {}); note(g, k === 'R' ? '오른손' : '왼손', 820 + (d < 0 ? 0 : 240), 300); }
    else if (PF) {   // Hoover 검사 자리: 빈 네모 대신 누운 환자 실사(뇌막 자극·SLR 과 같은 사진)를 작게
      g.save(); g.beginPath(); g.roundRect(800, 205, 300, 125, 12); g.clip(); g.fillStyle = '#1a2529'; g.fillRect(800, 205, 300, 125);
      g.translate(HOOV.x, HOOV.y); g.scale(HOOV.s, HOOV.s); lying(this, g, {}); g.restore();
      g.strokeStyle = 'rgba(150,200,190,.3)'; g.lineWidth = 1; g.beginPath(); g.roundRect(800, 205, 300, 125, 12); g.stroke();
      note(g, 'Hoover 검사(누운 자세)', 950, 350);
    }
    else rrect(g, 470, 480, 260, 80, 12, 'rgba(26,37,41,.9)', 'rgba(150,200,190,.3)');
    if (this.sel && this.sel.k !== 'hoover') {
      const [s, m] = this.sel.k.split('.'), gr = grade(this.p, s, m), kk = this.since(), x = clamp(this.sel.x + (s === 'R' ? -150 : 30), 8, W - 130), y = this.sel.y - 30;
      rrect(g, x, y, 120, 18, 9, '#1a2529', 'rgba(150,200,190,.4)');
      rrect(g, x, y, 120 * gr / 5 * ease(kk / 1.2), 18, 9, gr >= 5 ? '#7ec8a8' : gr >= 4 ? '#e8d7a6' : '#e88a70');
      txt(g, '버티는 힘', x + 60, y - 6, { size: 12, c: '#93a8a3', al: 'center' });
    }
  }
  function powExam(q) {
    const p = this.p;
    if (q.k === 'hoover') return { felt: p.hoover ? '약하다던 다리를 들게 하면 거의 들지 못하지만, 반대쪽 다리를 들 때는 약한 쪽 발뒤꿈치가 침대를 세게 누름.' : '한쪽 다리를 들 때 반대쪽 발뒤꿈치가 침대를 누르는 힘이 좌우 같음.' };
    const [s, m] = q.k.split('.'), gr = grade(p, s, m);
    let felt = DESC[gr] + '.';
    if (m === 'el_flex' && p.rigid === s) felt += ' 팔꿈치를 굽혔다 펴면 톱니바퀴처럼 툭툭 걸리는 뻣뻣함.';
    if (m === 'sh_abd' && p.fatigue) felt = '처음에는 잘 버티다가 여러 번 반복하면 점점 힘이 빠짐.';
    const say = m === 'sh_abd' && p.fatigue ? '자꾸 하니까 팔이 점점 무거워져요.' : gr <= 2 ? '…힘이 안 들어가요.' : gr === 3 ? '으… 이게 다예요.' : gr === 4 ? '이게 최선이에요.' : '';
    return { felt, say };
  }
  S.parm = { pts() { return powPts(this, false); }, draw(g) { powDraw.call(this, g, false); }, exam: powExam, hint: '동그라미를 누르면 그 근육으로 버티게 하고, 힘 막대로 보여 줍니다' };
  S.pleg = { pts() { return powPts(this, true); }, draw(g) { powDraw.call(this, g, true); }, exam: powExam, hint: '동그라미를 누르면 그 근육으로 버티게 하고, 힘 막대로 보여 줍니다' };

  // ================================================================ 뇌막 자극 — 목 굽히기(Brudzinski)·Kernig
  S.mening = {
    pts() {
      if (BE.draw.scenePhoto(this, 'lying', 'plate')) return [{ k: 'neck', x: 251, y: 386, n: '머리를 들어 턱을 가슴 쪽으로 굽히기' }, { k: 'kernig', x: 727, y: 397, n: 'Kernig — 고관절 90°로 굽힌 채 무릎 펴기' }];   // 실사: 0.9배(아래 draw)
      return [{ k: 'neck', x: 235, y: 290, n: '머리를 들어 턱을 가슴 쪽으로 굽히기' }, { k: 'kernig', x: 820, y: 300, n: 'Kernig — 고관절 90°로 굽힌 채 무릎 펴기' }];
    },
    hint: '머리 동그라미 = 목 굽히기, 다리 동그라미 = Kernig 검사',
    draw(g) {
      floor(g, 560); const p = this.p, k = this.act ? this.act.k : null, kk = this.since(), back = kk > 5 ? Math.max(0, 1 - (kk - 5) / 1.2) : 1;
      const PH = !!BE.draw.scenePhoto(this, 'lying', 'plate');
      g.save(); if (PH) { g.translate(60, 88); g.scale(0.9, 0.9); }   // 실사: Kernig 정상(무릎 끝까지 폄)이면 다리가 수직으로 서므로 SLR 과 같은 0.9배(전엔 0.8배라 사진이 작았음)
      if (k === 'neck') {
        const max = 45 * (1 - 0.8 * (p.stiff || 0)), pr = ease(kk / 2) * back, br = p.brudz ? pr : 0;
        lying(this, g, { neck: max * pr, hipN: 55 * br, kneeN: 100 * br, hipF: 55 * br, kneeF: 100 * br });
        protractor(g, 305, 345, 70, max * pr, Math.PI / 2);
      } else if (k === 'kernig') {
        const hp = ease(kk / 1.2) * back, ex = ease((kk - 1.4) / 2) * back, stop = p.kernig ? 50 : 0;
        lying(this, g, { hipN: 90 * hp, kneeN: 90 * hp - (90 - stop) * ex });
      } else lying(this, g, {});
      g.restore();
      note(g, '옆에서 본 누운 환자', 600, 590);
    },
    exam(q) {
      const p = this.p;
      if (q.k === 'neck') return p.stiff ? { say: '아악, 목이 뻣뻣해서 안 숙여져요!', felt: `목을 굽히려 하면 뻣뻣하게 버팀${p.brudz ? ', 그때 양쪽 엉덩이·무릎이 저절로 굽음' : ''}.` } : { felt: '턱이 가슴에 닿을 만큼 부드럽게 굽혀짐, 다리는 움직이지 않음.' };
      return p.kernig ? { say: '아, 허벅지 뒤랑 허리가 당겨서 못 펴겠어요!', felt: '무릎을 펴려 하면 아파하며 135°쯤에서 더 펴지지 않음.' } : { felt: '고관절을 굽힌 채 무릎이 끝까지 펴짐, 통증 없음.' };
    },
  };

  // ================================================================ 인지 — 환자 얼굴 + 오른쪽 판에 대답·그림
  const today = () => { const d = new Date(); return [d.getMonth() + 1, d.getDate(), '일월화수목금토'[d.getDay()]]; };
  function cogFace(e, g) {
    const c = e.p.cog || 'normal';
    const o = { normal: { mR: 0.15, mL: 0.15 }, mci: { mR: 0.1, mL: 0.1 }, mild: {}, moderate: { gx: Math.sin(e.t * 0.5) * 0.5 }, severe: { eR: 0.55, eL: 0.55 }, delirium: { gx: Math.sin(e.t * 1.3) * 0.9 }, depress: { mR: -0.4, mL: -0.4, gy: 0.6 }, wernicke: { gx: Math.sin(e.t * 0.7) * 0.4 }, aphasia: { mR: -0.2 } }[c] || {};
    if (e.t % 4 < 0.12) { o.eR = 0.05; o.eL = 0.05; }
    floor(g, 560); face(e, g, 260, 290, 150, o);
    rrect(g, 520, 70, 650, 470, 16, '#eef2ef', null);
    return c;
  }
  const board = (g, s, y, o = {}) => txt(g, s, o.x || 545, y, Object.assign({ c: '#1a2529', size: 19 }, o));
  const WORDS = '사과 · 기차 · 소나무';
  S.recall = {
    pts() { return []; }, hint: '진찰하기 = 세 단어를 들려주고 5분 뒤 다시 물어봅니다',
    draw(g) { cogFace(this, g); board(g, '① 세 단어를 따라 말하게 하기', 120, { w: 700 }); board(g, WORDS, 175, { size: 30, w: 700, x: 845, al: 'center' }); board(g, '② 다른 검사를 하고 5분 뒤', 260, { w: 700 }); board(g, '"아까 말씀드린 세 단어를 말해 보세요."', 305); if (this.act) board(g, '→ 환자 대답은 말풍선으로', 380, { c: '#5a6a66', size: 16 }); },
    auto() { return this.p.cog === 'normal' || !this.p.cog ? { say: '사과, 기차, 소나무요.' } : {}; },
  };
  const SEQ = { normal: [93, 86, 79, 72, 65], mci: [93, 86, 79, 72, 66], mild: [93, 86, 80, 75, '…'], moderate: [93, '…'], severe: ['(시작하지 못함)'], delirium: [93, '…'], depress: [93, 86, 79, 72, 64], wernicke: [93, 86, 80, 70, '…'], aphasia: ['(말로 답하지 못함)'] };
  S.calc = {
    pts() { return []; }, hint: '진찰하기 = "100에서 7씩 빼 보세요"',
    draw(g) {
      const c = cogFace(this, g); board(g, '"100에서 7을 빼면? 거기서 또 7을 빼면?"', 120, { w: 700 });
      if (this.act) { const s = SEQ[c] || SEQ.normal, n = Math.min(s.length, Math.floor(this.since() / 1.3) + 1); s.slice(0, n).forEach((v, i) => board(g, String(v), 220 + i * 52, { size: 30, w: 700, x: 600 + (typeof v === 'number' ? 0 : 0) })); board(g, '(맞았는지는 직접 확인하세요)', 500, { c: '#5a6a66', size: 15 }); }
    },
    auto() { const s = SEQ[this.p.cog || 'normal'] || SEQ.normal; return this.p.cog === 'normal' || !this.p.cog ? { say: s.join(', ') + '.' } : {}; },
  };
  function orientAns(c) {
    const [m, d, w] = today();
    return ({ normal: [`${m}월 ${d}일이요.`, `${w}요일이요.`, '병원이요. 진료실이요.', '같이 온 우리 가족이요.'], mild: [`${m}월… 날짜는 잘 모르겠어요.`, '수요일인가?', '병원이요.', '우리 가족이요.'], moderate: ['…봄인가?', '모르겠어요.', '우리 동네 복지관 아니에요?', '가족이요.'], severe: ['…', '…', '…집이요.', '(쳐다보기만 함)'], delirium: ['지금 밤이에요? 몇 시예요?', '몰라요…', '여기 집 아니에요?', '엄마? …아니, 누구지?'], wernicke: ['아직 9월 아닌가요?', '월요일이요.', '회사 근처 병원이죠? 출근해야 하는데.', '직장 동료요.'], aphasia: ['어… 그… (말이 안 나옴)', '(고개를 젓는다)', '(병원 간판을 가리킨다)', '(가족을 보고 고개를 끄덕인다)'] })[c] || null;
  }
  S.orient = {
    pts() { return []; }, hint: '진찰하기 = 날짜·요일·장소·사람을 물어봅니다',
    draw(g) {
      const c = cogFace(this, g), Qs = ['오늘이 몇 월 며칠이에요?', '오늘 무슨 요일이에요?', '여기가 어디예요?', '(같이 온 분을 가리키며) 이분은 누구세요?'];
      const A = orientAns(c) || orientAns('normal'), n = this.act ? Math.floor(this.since() / 1.4) + 1 : 0;
      Qs.forEach((q, i) => { board(g, 'Q. ' + q, 125 + i * 100, { size: 17, c: '#3a4a46' }); if (i < n) board(g, 'A. ' + A[i], 160 + i * 100, { size: 19, w: 600 }); });
    },
    auto() { const c = this.p.cog || 'normal'; const A = orientAns(c); return c === 'normal' || c === 'mci' || c === 'depress' ? { say: (orientAns('normal')).slice(0, 3).join(' ') } : A ? {} : {}; },
  };
  const STEP_N = { normal: 3, mci: 3, mild: 2, moderate: 1, severe: 0, delirium: 1, depress: 3, wernicke: 2, aphasia: 1 };
  S.cmd = {
    pts() { return []; }, hint: '진찰하기 = "이 종이를 오른손으로 받아 → 반으로 접어 → 바닥에 놓으세요"',
    draw(g) {
      const c = cogFace(this, g), n = STEP_N[c] == null ? 3 : STEP_N[c], prog = this.act ? this.since() / 1.6 : -1;
      board(g, '"이 종이를 오른손으로 받아 반으로 접어서 바닥에 놓으세요."', 120, { size: 17, w: 700 });
      ['① 오른손으로 받기', '② 반으로 접기', '③ 바닥에 놓기'].forEach((s, i) => {
        const x = 560 + i * 205, done = prog > i + 1 && i < n, tried = prog > i + 1 && i >= n;
        rrect(g, x, 180, 180, 220, 14, done ? '#dfeee6' : '#f6f7f5', 'rgba(26,37,41,.2)'); board(g, s, 425, { x: x + 90, al: 'center', size: 16 });
        if (done) { if (i === 0) rrect(g, x + 50, 230, 80, 110, 4, '#ffffff', '#99a'); if (i === 1) rrect(g, x + 50, 260, 80, 55, 4, '#ffffff', '#99a'); if (i === 2) { rrect(g, x + 30, 360, 120, 14, 3, '#ffffff', '#99a'); } }
        if (tried) board(g, '(하지 않음)', 300, { x: x + 90, al: 'center', size: 15, c: '#8a5a50' });
        if (i === 0 && done && c === 'aphasia') board(g, '왼손으로 받음', 370, { x: x + 90, al: 'center', size: 14, c: '#8a5a50' });
      });
    },
    auto() { return this.p.cog === 'normal' || !this.p.cog ? { say: '(종이를 받아 반으로 접고 바닥에 내려놓는다) 이렇게요?' } : {}; },
  };

  // 따라 그리기: 겹친 오각형 + 시계(11시 10분). 인지 수준에 따라 흐트러짐. 진찰하기를 누르면 한 획씩 그려짐
  const DQ = {
    normal: { jit: 0.03, wob: 0.6, off: 46, sides: 5, nums: 'even', hands: 'ok' }, mci: { jit: 0.07, wob: 1, off: 50, sides: 5, nums: 'uneven', hands: 'ok' },
    depress: { jit: 0.04, wob: 0.8, off: 46, sides: 5, nums: 'even', hands: 'ok' }, mild: { jit: 0.14, wob: 2, off: 125, sides: 5, nums: 'uneven', hands: 'wrong' },
    moderate: { jit: 0.3, wob: 3, off: 150, sides: 4, nums: 'crowd', hands: 'none' }, severe: { scribble: 1 },
    delirium: { jit: 0.3, wob: 7, off: 95, sides: 5, nums: 'few', hands: 'none' }, wernicke: { jit: 0.12, wob: 1.5, off: 60, sides: 5, nums: 'disorder', hands: 'wrong' },
    aphasia: { jit: 0.12, wob: 4, off: 52, sides: 5, nums: 'even', hands: 'ok' },
  };
  function wline(g, pts, wob, rnd) { g.beginPath(); pts.forEach((p, i) => { if (!i) { g.moveTo(p[0], p[1]); return; } const a = pts[i - 1]; for (let s = 1; s <= 6; s++) { const k = s / 6; g.lineTo(a[0] + (p[0] - a[0]) * k + (rnd() - 0.5) * wob, a[1] + (p[1] - a[1]) * k + (rnd() - 0.5) * wob); } }); g.stroke(); }
  function poly(cx, cy, r, n, rot, jit, rnd) { const o = []; for (let i = 0; i <= n; i++) { const a = rot + (i % n) / n * 6.283 - Math.PI / 2, rr = r * (1 + (rnd() - 0.5) * jit * 2); o.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } o[n] = o[0]; return o; }
  function drawParts(q, x0, y0) {
    const rnd = BE.mulberry(77), parts = [];
    if (q.scribble) { parts.push((g) => { g.beginPath(); g.moveTo(x0 + 60, y0 + 80); for (let i = 0; i < 14; i++) g.lineTo(x0 + 40 + rnd() * 120, y0 + 40 + rnd() * 90); g.stroke(); }); return parts; }
    const p1 = poly(x0 + 70, y0 + 85, 56, q.sides, 0, q.jit, rnd), p2 = poly(x0 + 70 + q.off * 0.9, y0 + 85, 56, q.sides, Math.PI / 5, q.jit, rnd);
    parts.push((g) => wline(g, p1, q.wob, BE.mulberry(1)), (g) => wline(g, p2, q.wob, BE.mulberry(2)));
    const cx = x0 + 120, cy = y0 + 300, R = 85, circ = poly(cx, cy, R, 28, 0, q.jit * 0.3, rnd);
    parts.push((g) => wline(g, circ, q.wob, BE.mulberry(3)));
    const nums = q.nums === 'few' ? [12, 3, 5, 9, 1] : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    nums.forEach((n, i) => {
      let a = (n % 12) / 12 * 6.283;
      if (q.nums === 'uneven') a += (rnd() - 0.5) * 0.35;
      if (q.nums === 'crowd') a = (i / 12) * Math.PI * 0.95;
      if (q.nums === 'disorder') a = ([12, 1, 2, 4, 3, 6, 5, 8, 7, 11, 9, 10].indexOf(n) / 12) * 6.283;
      const r = R * (q.nums === 'uneven' ? 0.72 + rnd() * 0.15 : 0.78);
      parts.push((g) => { g.font = `600 ${18 + (rnd() - 0.5) * q.jit * 20}px ${'"IBM Plex Sans KR", sans-serif'}`; g.fillStyle = '#1a2529'; g.textAlign = 'center'; g.fillText(String(n), cx + Math.sin(a) * r, cy - Math.cos(a) * r + 6); });
    });
    if (q.hands !== 'none') {
      const hA = q.hands === 'ok' ? (11 + 10 / 60) / 12 * 6.283 : 11 / 12 * 6.283, mA = q.hands === 'ok' ? 2 / 12 * 6.283 : 10 / 12 * 6.283;
      parts.push((g) => wline(g, [[cx, cy], [cx + Math.sin(hA) * 45, cy - Math.cos(hA) * 45]], q.wob, BE.mulberry(4)), (g) => wline(g, [[cx, cy], [cx + Math.sin(mA) * 68, cy - Math.cos(mA) * 68]], q.wob, BE.mulberry(5)));
    }
    return parts;
  }
  S.draw = {
    pts() { return []; }, hint: '진찰하기 = 겹친 오각형을 따라 그리고, 11시 10분 시계를 그리게 합니다',
    draw(g) {
      const c = cogFace(this, g);
      board(g, '보고 따라 그리기', 105, { size: 15, c: '#3a4a46' }); board(g, '환자가 그린 것', 105, { x: 870, size: 15, c: '#3a4a46' });
      g.strokeStyle = '#1a2529'; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const f of drawParts(DQ.normal, 550, 110).slice(0, 2)) f(g);
      board(g, '"11시 10분을 가리키는 시계를 그려 보세요"', 340, { size: 15, c: '#3a4a46', x: 545 });
      g.strokeStyle = 'rgba(26,37,41,.15)'; g.beginPath(); g.moveTo(855, 90); g.lineTo(855, 520); g.stroke();
      if (!this.act) { board(g, '진찰하기를 누르면', 300, { x: 1010, al: 'center', size: 16, c: '#5a6a66' }); board(g, '환자가 그립니다', 325, { x: 1010, al: 'center', size: 16, c: '#5a6a66' }); return; }
      const parts = drawParts(DQ[c] || DQ.normal, 870, 110), n = Math.floor(this.since() / 0.45) + 1;
      g.strokeStyle = '#2a3a8a'; g.lineWidth = 3; parts.slice(0, n).forEach(f => f(g));
    },
    auto() { return this.p.cog === 'normal' || !this.p.cog ? { say: '다 그렸어요.' } : {}; },
  };
})();
