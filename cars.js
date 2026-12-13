// 발표 화면 — 차: 차체를 단면 로프트로 만든 다섯 차종(세단 · SUV · 경차(박스형) · 승합 · 1톤 트럭) + 길 연결망을 따라 달리는 운전.
//
// 모양 (쓸 만한 공개(CC0) 실사 차 모델이 없어 직접 만듦 — Poly Haven 에는 덮개 씌운 차뿐, 사용자 아카이브에는 없음):
//   차체 = 앞뒤로 34개 단면(둥근 네모 = 초타원)을 이은 매끈한 로프트 (보닛 · 트렁크 · 벨트라인 윤곽, 앞뒤 끝은 평면에서도 둥글게),
//   유리실 = 벨트라인 위 따로 로프트 — 앞 · 뒤 유리 · 옆 유리는 검은 유리, A · C 기둥과 지붕은 차체 색, B 기둥은 검정,
//   바퀴 = 타이어 + 휠 + 휠 아치 그늘, 전조등 · 후미등(밤에 켜짐) · 그릴 · 번호판 · 사이드미러, 트럭 = 캡오버 운전석 + 짐칸(옆판 · 뒷문) + 차대.
// 운전 (예전: 길 하나를 혼자 오가다 끝에서 순간 이동 · 좌측통행 · 4m 마디마다 뚝뚝 꺾임 · 주차 차를 뚫고 지나감):
//   · 우측통행, 차로 가운데(길 폭에서 계산)로 — 길가에 댄 차 · 걷는 사람 자리와 안 겹침
//   · 길 중심선을 Catmull-Rom 으로 따라가 매끈하게 돌고, 굽은 곳 · 교차로에서 줄이고 앞차와 거리를 둠, 비탈에서는 차체가 기욺
//   · 길 끝 = 이어진 길로 꺾어 들어감(베지어 회전) · 지나가다 갈림길에서 꺾기도 함 · 막다른 길이면 돌려 나옴 · 사이트 가장자리로 나가는 길이면 그대로 나갔다가 다른 길로 들어옴
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { noEdge } from "./env.js";

const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
// 윤곽선: [[x, 값]...] 사이를 부드럽게 — 단조 3차 에르미트 (Fritsch–Carlson). (25차 — 예전 구간마다 smoothstep 은 조절점마다 기울기가 0 이라
//   단면을 촘촘히 하자 보닛 · 지붕이 물결쳐 보였음)
const prof = (pts) => {
  const n = pts.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b; if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  return (x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < n; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i - 1] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i]; } return pts[n - 1][1]; };
};

// 치수 (m) — 한국 길에서 흔한 차급: 중형 세단 · 중형 SUV · 박스형 경차 · 승합 · 1톤 캡오버 트럭
const SPEC = {
  sedan: { L: 4.7, W: 1.83, clr: 0.19, top: [[-2.35, 0.95], [-2.2, 1.0], [-1.5, 1.02], [0.8, 0.99], [1.45, 0.93], [2.12, 0.85], [2.35, 0.78]], roofH: 1.45, gh: { r0: -1.72, r1: -1.02, b: -0.12, f1: 0.22, f0: 0.98 }, tum: 0.17, wf: 1.42, wr: -1.38, rw: 0.33, hy: 0.66, ty: 0.84 },
  suv: { L: 4.65, W: 1.9, clr: 0.22, top: [[-2.32, 1.06], [-2.2, 1.11], [-1.5, 1.12], [0.9, 1.1], [1.45, 1.06], [2.1, 0.99], [2.32, 0.92]], roofH: 1.69, gh: { r0: -2.24, r1: -1.86, b: -0.1, f1: 0.42, f0: 1.02, d: -1.12 }, tum: 0.11, wf: 1.4, wr: -1.36, rw: 0.37, hy: 0.8, ty: 0.96 },
  kei: { L: 3.6, W: 1.6, clr: 0.17, top: [[-1.8, 0.97], [-1.7, 1.01], [-1.2, 1.02], [0.9, 1.0], [1.25, 0.96], [1.62, 0.9], [1.8, 0.84]], roofH: 1.68, gh: { r0: -1.74, r1: -1.52, b: -0.05, f1: 0.62, f0: 1.18 }, tum: 0.07, wf: 1.2, wr: -1.2, rw: 0.29, hy: 0.72, ty: 0.88 },
  van: { L: 5.15, W: 1.92, clr: 0.2, top: [[-2.57, 1.08], [-2.45, 1.13], [-1.5, 1.14], [1.6, 1.12], [2.0, 1.08], [2.38, 0.98], [2.57, 0.9]], roofH: 1.93, gh: { r0: -2.5, r1: -2.3, b: 0.55, f1: 1.25, f0: 1.95, d: -0.95 }, tum: 0.09, wf: 1.75, wr: -1.5, rw: 0.34, hy: 0.78, ty: 0.98 },
  truck: { L: 5.1, W: 1.74, clr: 0.3, x0: 0.98, top: [[0.98, 1.1], [1.1, 1.14], [2.2, 1.12], [2.42, 1.0], [2.55, 0.82]], roofH: 1.97, gh: { r0: 1.04, r1: 1.1, f1: 2.02, f0: 2.42 }, tum: 0.07, wf: 1.72, wr: -1.42, rw: 0.31, hy: 0.7, ty: 0.72 },
};
const ALL_KINDS = ["sedan", "suv", "kei", "van", "truck"], ALL_KIND_W = [30, 28, 16, 9, 17];   // (25차 — 1톤 트럭이 39% 라 너무 많아 보였음)
const CAR_COLORS = [[0.9, 0.9, 0.88, 30], [0.45, 0.47, 0.49, 17], [0.022, 0.023, 0.026, 15], [0.12, 0.13, 0.14, 11], [0.025, 0.045, 0.1, 9], [0.28, 0.02, 0.025, 4], [0.42, 0.39, 0.33, 6], [0.06, 0.085, 0.12, 4], [0.82, 0.84, 0.86, 4]];
const TRUCK_COLORS = [[0.06, 0.16, 0.34, 55], [0.9, 0.9, 0.88, 38], [0.5, 0.52, 0.54, 7]];
const pickColor = (r, list) => { let t = r() * 100; for (const c of list) { if ((t -= c[3]) <= 0) return new THREE.Color(c[0], c[1], c[2]); } return new THREE.Color(0.9, 0.9, 0.88); };

function carGeometries(kind) {
  const K = SPEC[kind], h = K.L / 2, x0 = K.x0 ?? -h, x1 = h, W = K.W, topP = prof(K.top);
  const B = { paint: [], paintF: [], glass: [], dark: [], rim: [], head: [], tail: [] };
  const quad = (bk, a, b, c, d) => { B[bk].push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z); };
  const tri = (bk, a, b, c) => { B[bk].push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const box = (bk, w, hh, d, x, y, z) => { const g = new THREE.BoxGeometry(w, hh, d).translate(x, y, z).toNonIndexed(), p = g.attributes.position.array; for (let i = 0; i < p.length; i++) B[bk].push(p[i]); };
  const cyl = (bk, r, wd, x, y, z, seg = 18) => { const g = new THREE.CylinderGeometry(r, r, wd, seg).rotateX(Math.PI / 2).translate(x, y, z).toNonIndexed(), p = g.attributes.position.array; for (let i = 0; i < p.length; i++) B[bk].push(p[i]); };
  const pushG = (bk, g) => { const p = (g.index ? g.toNonIndexed() : g).attributes.position.array; for (let i = 0; i < p.length; i++) B[bk].push(p[i]); };
  // ── 차체 로프트 (25차: 단면을 바퀴 둘레에 촘촘히 · 세로 12 — 휠하우스를 25cm 파서 타이어 · 휠을 드러냄, 파인 곳은 꼭짓점 색으로 어둡게) ──
  const MJ = 10, WHEELS = [K.wf, K.wr], archR = K.rw + 0.075;
  const halfW = (x) => { const e = 0.42, df = Math.max(0, 1 - (x1 - x) / e), dr = Math.max(0, 1 - (x - x0) / e); return W / 2 * (1 - 0.13 * df * df - (K.x0 != null ? 0.03 : 0.11) * dr * dr); };
  const botY = (x) => { const df = Math.max(0, 1 - (x1 - x) / 0.3), dr = Math.max(0, 1 - (x - x0) / 0.3); return K.clr + 0.05 * df * df + (K.x0 != null ? 0 : 0.07 * dr * dr); };
  const archF = (x, y) => { let f = 0; for (const wx of WHEELS) { const d = Math.hypot(x - wx, y - K.rw); f = Math.max(f, 1 - clamp((d - (archR - 0.03)) / 0.04, 0, 1)); } return f * f * (3 - 2 * f); };
  const ring = (x) => { const hw = halfW(x), yb = botY(x), yt = topP(x), yc = (yb + yt) / 2, hh = (yt - yb) / 2, R = [];
    for (let j = 0; j <= MJ; j++) { const th = -Math.PI / 2 + Math.PI * j / MJ, y = yc + hh * spow(Math.sin(th), 0.6); let z = hw * spow(Math.cos(th), 0.42);
      if (z > hw * 0.45 && y < yt - 0.12) z -= 0.25 * archF(x, y) * clamp((yt - 0.12 - y) / 0.08, 0, 1);   // 위 보닛 쪽 곡면은 덜 팜 (주름)
      R.push(V(x, y, z)); }
    for (let j = MJ - 1; j >= 1; j--) R.push(V(x, R[j].y, -R[j].z)); return R; };
  const sideZ = (x, y) => { const hw = halfW(x), yb = botY(x), yt = topP(x), yc = (yb + yt) / 2, hh = (yt - yb) / 2, sn = spow(clamp((y - yc) / hh, -1, 1), 1 / 0.6); return hw * spow(Math.sqrt(Math.max(0, 1 - sn * sn)), 0.42); };
  const XS = []; for (let i = 0; i <= 30; i++) { const u = i / 30; XS.push(x0 + (x1 - x0) * (0.5 - 0.5 * Math.cos(u * Math.PI))); }
  for (const wx of WHEELS) for (let x = wx - archR - 0.06; x <= wx + archR + 0.06; x += 0.06) if (x > x0 + 0.02 && x < x1 - 0.02) XS.push(x);
  XS.sort((p, q) => p - q); for (let i = XS.length - 1; i > 0; i--) if (XS[i] - XS[i - 1] < 0.012) XS.splice(i, 1);
  const rings = XS.map(ring), NX = rings.length - 1;
  const RN = rings[0].length;
  for (let i = 0; i < NX; i++) for (let j = 0; j < RN; j++) { const a = rings[i][j], b = rings[i + 1][j], c = rings[i + 1][(j + 1) % RN], d = rings[i][(j + 1) % RN]; quad("paint", a, b, c, d); }
  for (const [R0, flip] of [[rings[0], false], [rings[NX], true]]) { const c = V(R0[0].x, (R0[0].y + R0[MJ].y) / 2, 0); for (let j = 0; j < RN; j++) { const a = R0[j], b = R0[(j + 1) % RN]; if (flip) tri("paint", c, b, a); else tri("paint", c, a, b); } }
  // ── 유리실 (벨트라인 위 — 25차: 단면 8점 · 앞뒤 유리를 세 칸으로 나눠 조금 둥글게) ──
  const G = K.gh, hwB = (x) => halfW(x) * 0.955;
  const st = [];                                              // [x, 지붕 높이 비율 0~1, 다음 칸의 종류]
  const slope = (xa, ka, xb, kb, kind2, n) => { for (let i = 0; i < n; i++) { const t = i / n, e = 1 - Math.pow(1 - t, 1.35); st.push([lerp(xa, xb, t), lerp(ka, kb, e), kind2]); } };
  slope(G.r0, 0, G.r1, 1, "rear", 3); st.push([G.r1, 1, "pil"], [G.r1 + 0.13, 1, "win"]);
  if (G.d != null) st.push([G.d - 0.05, 1, "pilk"], [G.d + 0.05, 1, "win"]);
  if (G.b != null) st.push([G.b - 0.05, 1, "pilk"], [G.b + 0.05, 1, "win"]);
  slope(G.f1, 1, G.f0, 0, "front", 3); st.push([G.f0, 0, null]);
  const sec = (x, k) => { const yb = topP(x) - 0.06, hg = Math.max(0.001, (K.roofH - yb - 0.06) * k), hb = hwB(x), hr = hb - K.tum * k - 0.02;
    return [V(x, yb - 0.17, hb + 0.012), V(x, yb + hg * 0.28, lerp(hb, hr, 0.3)), V(x, yb + hg * 0.6, lerp(hb, hr, 0.66)), V(x, yb + hg * 0.94, hr), V(x, yb + hg + 0.03 * k, hr - 0.045),
      V(x, yb + hg + 0.05 * k, hr - 0.13), V(x, yb + hg + 0.06 * k, hr * 0.5), V(x, yb + hg + 0.064 * k, 0)]; };
  const S = st.map(([x, k]) => sec(x, k)), NS = S[0].length - 1;
  for (let i = 0; i < st.length - 1; i++) {
    const kind2 = st[i][2], A = S[i], Bq = S[i + 1];
    for (let j = 0; j < NS; j++) {
      let bk = "paint";
      if (kind2 === "win" || kind2 === "pilk") bk = j < 3 ? "glass" : "paint";        // 옆 유리 · B 기둥 = 검정 (유리와 같은 재질)
      else if (kind2 === "front") bk = j === 3 ? "paint" : "glass";                    // 앞 유리 + 앞 쪽창, A 기둥만 차체 색
      else if (kind2 === "rear") bk = j >= 4 ? "glass" : (K.x0 != null ? "paint" : j < 2 && kind !== "sedan" ? "glass" : "paint");   // 뒤 유리 (세단은 C 기둥이 차체 색)
      for (const sg of [1, -1]) { const a = A[j].clone(), b = Bq[j].clone(), c = Bq[j + 1].clone(), d = A[j + 1].clone(); for (const p of [a, b, c, d]) p.z *= sg; if (sg > 0) quad(bk, a, b, c, d); else quad(bk, a, d, c, b); }
    }
  }
  // ── 사이드미러 (25차: 문에 붙은 받침 + 앞이 좁은 하우징 + 뒤를 보는 거울 면 — 예전엔 떠 있는 상자) ──
  for (const sg of [1, -1]) {
    const mx = G.f0 - 0.15, my = topP(mx) + 0.07, hw0 = halfW(mx), big = kind === "truck" || kind === "van";
    box("paintF", 0.06, 0.05, 0.1, mx, my - 0.01, sg * (hw0 + 0.035));
    const hl = big ? 0.26 : 0.21, hh2 = big ? 0.2 : 0.12, hs = new THREE.BoxGeometry(0.11, hh2, hl, 2, 1, 1), pp = hs.attributes.position;
    for (let i = 0; i < pp.count; i++) { if (pp.getX(i) > 0.01) { pp.setY(i, pp.getY(i) * 0.82); pp.setZ(i, pp.getZ(i) * 0.86); } }
    hs.translate(mx + 0.005, my + 0.04 + (big ? 0.05 : 0), sg * (hw0 + 0.05 + hl / 2)); pushG("paintF", hs);
    box("glass", 0.012, hh2 - 0.025, hl - 0.03, mx - 0.052, my + 0.04 + (big ? 0.05 : 0), sg * (hw0 + 0.05 + hl / 2));
  }
  // ── 문 틈 · 손잡이 (25차) — 앞문 앞 · B 기둥 · 뒷문 뒤에 세로 틈 (휠하우스와 겹치는 곳은 뺌) ──
  const seams = [], handles = [];
  if (K.x0 != null) { seams.push(G.r1 + 0.02, G.f1 - 0.02); handles.push(G.r1 + 0.16); }
  else {
    const fe = G.f0 - 0.06, rb = G.b ?? (G.f0 + G.r1) / 2, re = kind === "van" ? rb - 1.05 : G.d != null ? G.d + 0.06 : G.r1 + 0.16;
    seams.push(fe, rb, re); handles.push(rb + 0.13, re + 0.13);
  }
  for (const sx of seams) for (const sg of [1, -1]) {
    const yA = botY(sx) + 0.1, yB = topP(sx) - 0.075, n = Math.max(2, Math.ceil((yB - yA) / 0.05));
    for (let i = 0; i < n; i++) { const ya = lerp(yA, yB, i / n), yb2 = lerp(yA, yB, (i + 1) / n); if (archF(sx, ya) > 0.02 || archF(sx, yb2) > 0.02) continue;
      const za = (sideZ(sx, ya) + 0.003) * sg, zb = (sideZ(sx, yb2) + 0.003) * sg, w = 0.0045;
      const a = V(sx - w, ya, za), b = V(sx + w, ya, za), c = V(sx + w, yb2, zb), d = V(sx - w, yb2, zb);
      if (sg > 0) quad("dark", a, b, c, d); else quad("dark", a, d, c, b); }
  }
  for (const hx of handles) for (const sg of [1, -1]) { const hy = topP(hx) - 0.13; box("rim", 0.16, 0.028, 0.022, hx, hy, sg * (sideZ(hx, hy) + 0.01)); }
  // ── 바퀴 (25차: 둥근 어깨 타이어(회전체) + 5 스포크 휠 · 휠 테 · 허브 — 트럭 · 승합은 철 휠) ──
  const tw = 0.21, tr = K.rw;
  const tireProf = [[0.63, -0.5], [0.8, -0.52], [0.97, -0.47], [1.0, -0.3], [1.0, 0.3], [0.97, 0.47], [0.8, 0.52], [0.63, 0.5]].map(([r, y]) => new THREE.Vector2(r * tr, y * tw));
  for (const wx of WHEELS) for (const sg of [1, -1]) {
    const zc = sg * (W / 2 - 0.115), zf = zc + sg * tw / 2;
    const ti = new THREE.LatheGeometry(tireProf, 16).rotateX(Math.PI / 2).translate(wx, tr, zc); pushG("dark", ti);
    cyl("dark", tr * 0.64, tw - 0.03, wx, tr, zc, 12);                                              // 휠 안쪽 (그늘)
    const lip = new THREE.RingGeometry(tr * 0.55, tr * 0.645, 16); if (sg < 0) lip.rotateY(Math.PI); lip.translate(wx, tr, zf - sg * 0.004); pushG("rim", lip);
    if (kind === "truck" || kind === "van") {                                                         // 철 휠: 접시 + 구멍 (어두운 점)
      const disc = new THREE.CircleGeometry(tr * 0.55, 20); if (sg < 0) disc.rotateY(Math.PI); disc.translate(wx, tr, zf - sg * 0.018); pushG("rim", disc);
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, h2 = new THREE.CircleGeometry(tr * 0.07, 8); if (sg < 0) h2.rotateY(Math.PI); h2.translate(wx + Math.cos(a) * tr * 0.36, tr + Math.sin(a) * tr * 0.36, zf - sg * 0.014); pushG("dark", h2); }
    } else {
      cyl("dark", tr * 0.55, 0.012, wx, tr, zf - sg * 0.045, 12);                                    // 스포크 사이로 보이는 어둠
      for (let k = 0; k < 5; k++) { const sp = new THREE.BoxGeometry(tr * 0.44, 0.075, 0.028).translate(tr * 0.32, 0, 0).rotateZ(k * Math.PI * 2 / 5 + 0.3).translate(wx, tr, zf - sg * 0.022); pushG("rim", sp); }
    }
    cyl("rim", tr * 0.15, 0.03, wx, tr, zf - sg * 0.02, 12);                                          // 허브
  }
  // ── 등 · 그릴 · 번호판 · 범퍼 아래 ──
  const fz = halfW(x1 - 0.1) - 0.24, rz = halfW(x0 + 0.1) - 0.22;
  for (const sg of [1, -1]) { box("head", 0.14, 0.11, 0.36, x1 - 0.056, K.hy, sg * fz); }
  box("dark", 0.1, 0.13, W * 0.44, x1 - 0.04, K.hy - 0.01, 0);                   // 그릴
  box("dark", 0.14, 0.12, W * 0.66, x1 - 0.062, K.clr + 0.2, 0);                  // 앞 범퍼 아래 흡기구
  box("rim", 0.02, 0.11, 0.5, x1 + 0.004, K.hy - 0.24, 0);                        // 앞 번호판
  if (K.x0 == null) {
    for (const sg of [1, -1]) box("tail", 0.12, 0.12, 0.34, x0 + 0.054, K.ty, sg * rz);
    box("rim", 0.02, 0.11, 0.5, x0 - 0.004, K.ty - (kind === "sedan" ? 0.16 : 0.3), 0);
    box("dark", 0.12, 0.1, W * 0.6, x0 + 0.052, K.clr + 0.2, 0);
  } else {
    // ── 1톤 트럭 짐칸: 바닥 · 옆판 · 뒷문 · 앞 가림판 · 차대 ──
    const bx0 = -h, bx1 = x0 - 0.06, bl = bx1 - bx0, bc = (bx0 + bx1) / 2, fy = 0.86, sh = 0.38;
    box("paintF", bl, 0.07, W - 0.04, bc, fy, 0);
    for (const sg of [1, -1]) box("paintF", bl, sh, 0.045, bc, fy + sh / 2, sg * (W / 2 - 0.04));
    box("paintF", 0.045, sh, W - 0.04, bx0 + 0.022, fy + sh / 2, 0);
    box("paintF", 0.05, 0.62, W - 0.1, bx1 - 0.025, fy + 0.31, 0);
    for (const sg of [1, -1]) for (let k = 0; k < 4; k++) box("dark", 0.04, sh - 0.04, 0.02, bx0 + bl * (k + 0.5) / 4, fy + sh / 2, sg * (W / 2 - 0.012));   // 옆판 걸쇠 띠
    box("dark", bl + 0.3, 0.2, 0.86, bc + 0.15, 0.58, 0);                         // 차대
    box("dark", 0.5, 0.26, 0.5, bc + 0.6, 0.52, -0.5);                            // 연료통
    for (const sg of [1, -1]) box("tail", 0.05, 0.12, 0.28, bx0 + 0.01, K.ty, sg * (W / 2 - 0.2));
    box("rim", 0.02, 0.11, 0.5, bx0 - 0.004, K.ty - 0.02, 0);
    box("dark", 0.06, 0.1, W - 0.1, bx0 + 0.03, 0.5, 0);                          // 뒤 범퍼
  }
  const out = {};
  for (const k of Object.keys(B)) {
    let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(B[k].length ? B[k] : [0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    if (k === "paint" || k === "glass") { g = mergeVertices(g, 1e-4); g.computeVertexNormals(); g = g.toNonIndexed(); } else g.computeVertexNormals();   // 로프트는 매끈하게 · 상자는 각지게
    out[k] = g;
  }
  // 차체 꼭짓점 색: 휠하우스 안 · 차 밑면은 어둡게 (차 색 인스턴스 색에 곱해짐)
  { const g = out.paint, p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = Math.abs(p.getZ(i)); let v = 1;
      const f = archF(x, y); if (f > 0 && z < halfW(x) - 0.02) v = 1 - 0.93 * f;
      if (y < botY(x) + 0.05 && z < halfW(x) * 0.8) v = Math.min(v, 0.3);
      c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const f2 = out.paintF; f2.setAttribute("color", new THREE.BufferAttribute(new Float32Array(f2.attributes.position.count * 3).fill(1), 3)); }
  out.paint = mergeGeometries([out.paint, out.paintF]); delete out.paintF;
  out.L = K.L; out.W = K.W;
  return out;
}

// 실사 차 셋 (2026-12-08): Google Flow 로 만든 차 사진(흰 세단 · 짙은 SUV · 1톤 트럭) → Tripo3D → 여기서 쓰는 꼴 (앞 = +x · m · 바닥 0).
//   assets/cars/<이름>.glb = 가까이 hi(1.4만 삼각형) · 멀리 lo, _map.jpg = 그림(차체 칠한 곳은 밝기 0.8 기준 회색 — 차마다 색을 곱함), _mask.png = 빨강 칠 · 초록 유리 · 파랑 등.
//   못 읽으면 예전 절차 모형 다섯 차종. (Tripo 무료 = 비상업 — 학교 발표용)
export async function loadCarModels() {
  try {
    const gl = new GLTFLoader(), tl = new THREE.TextureLoader(), out = {};
    await Promise.all(["sedan", "suv", "truck"].map(async (n) => {
      const [g, map, mask] = await Promise.all([gl.loadAsync(`assets/cars/${n}.glb`), tl.loadAsync(`assets/cars/${n}_map.jpg`), tl.loadAsync(`assets/cars/${n}_mask.png`)]);
      for (const t of [map, mask]) { t.flipY = false; t.anisotropy = 8; } map.colorSpace = THREE.SRGBColorSpace;
      const geo = {}; g.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
      out[n] = { hi: geo.hi, lo: geo.lo, map, mask };
    }));
    return out;
  } catch (e) { console.log("실사 차 모델을 못 읽음 — 예전 모형으로", e.message); return null; }
}
const carNight = { value: 0 };
function carMaterial({ map, mask }) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.74, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <uv_pars_vertex>", `#include <uv_pars_vertex>
      attribute float aOn; varying float vOn;`).replace("#include <uv_vertex>", `#include <uv_vertex>
      vOn = aOn;`);
    sh.uniforms.uMask = { value: mask }; sh.uniforms.uCarNight = carNight;
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\nuniform sampler2D uMask; uniform float uCarNight; varying float vOn; vec3 cMask;")
      .replace("#include <color_fragment>", `cMask = texture2D( uMask, vMapUv ).rgb; vec3 lampCol = diffuseColor.rgb;
        #ifdef USE_COLOR
          diffuseColor.rgb = mix( diffuseColor.rgb, vColor * min( diffuseColor.r / 0.604, 1.5 ), cMask.r );
        #endif`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( roughnessFactor, 0.36, cMask.r ), 0.04, cMask.g );")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = 0.15 * cMask.r;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += smoothstep( 0.45, 0.8, cMask.b ) * vOn * ( lampCol.r > lampCol.g * 1.8 ? vec3( 1.0, 0.05, 0.03 ) * ( 0.06 + uCarNight * 2.4 ) : vec3( 1.0, 0.93, 0.8 ) * uCarNight * 3.0 );")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= max( cMask.r, cMask.g * 0.7 );");
  };
  m.customProgramCacheKey = () => "real-car"; m.name = "차"; return noEdge(m);
}

export function createCars({ group, roads, field, ground, occupied, railNear, R, rect, lots = [], models = null }) {
  const KINDS = models ? ["sedan", "suv", "truck"] : ALL_KINDS, KIND_W = models ? [46, 43, 11] : ALL_KIND_W;
  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.34, metalness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.15 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x141a20, roughness: 0.03, metalness: 0, ior: 1.52, specularIntensity: 1, envMapIntensity: 2.4, clearcoat: 0.6, clearcoatRoughness: 0.02 });   // (24차 — 예전 '어두운 색 + 금속성 0.75' 는 반사가 거의 0 이라 유리가 새까맣게 보였음: 금속성 없는 유리 = 비스듬히 볼수록 하늘이 비침)
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x101112, roughness: 0.82, metalness: 0.0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.85, envMapIntensity: 1.1 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xe8eaec, roughness: 0.15, metalness: 0.3, emissive: new THREE.Color(1, 0.95, 0.85), emissiveIntensity: 0 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a0d0d, roughness: 0.25, emissive: new THREE.Color(1, 0.05, 0.03), emissiveIntensity: 0.25 });
  const MATS = [["paint", paintMat], ["glass", glassMat], ["dark", darkMat], ["rim", rimMat], ["head", headMat], ["tail", tailMat]];
  for (const [, m] of MATS) noEdge(m);                                         // (25차 — 모서리 빛이 유리실 · 거울 테두리를 만화 외곽선처럼 그렸음)
  const geo = {}; if (!models) for (const k of KINDS) geo[k] = carGeometries(k);
  const pickKind = () => { let t = R() * 100; for (let i = 0; i < KINDS.length; i++) { if ((t -= KIND_W[i]) <= 0) return KINDS[i]; } return "sedan"; };
  const gAt = (x, z) => field.at(x, z) ?? (ground ? ground(x, z) : null);

  // ── 길 ──
  const meanW = (r) => r.pts.reduce((a, p) => a + p.w, 0) / r.pts.length;
  const drv = roads.filter((r) => ["primary", "secondary", "tertiary", "residential", "unclassified"].includes(r.t) && r.pts.length > 8 && meanW(r) >= 5.2);
  drv.forEach((r, i) => { r._ci = i; r._n = r.pts.length; r._L = (r.pts.length - 1) * 4; });
  const laneOff = (w) => (w >= 5.6 ? clamp(w / 2 - 1.7, 1.1, 1.75) : Math.max(0, w / 2 - 1.75));
  // 길 위 자리 s (m, 끝 너머는 곧게 늘림) → 가운데 점 · 가는 쪽 단위 방향(늘어나는 s 쪽) · 폭
  const _o = { x: 0, z: 0, tx: 1, tz: 0, w: 6 };
  function roadAt(r, s, o = _o) {
    const P = r.pts, n = P.length, L = r._L;
    if (s < 0 || s > L) { const a = s < 0 ? P[0] : P[n - 1], b = s < 0 ? P[1] : P[n - 2], sg = s < 0 ? 1 : -1; let tx = (b.x - a.x) * sg, tz = (b.z - a.z) * sg; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const e = s < 0 ? s : s - L; o.x = a.x + tx * e; o.z = a.z + tz * e; o.tx = tx; o.tz = tz; o.w = a.w; return o; }
    const f = Math.min(n - 1.0001, s / 4), i = Math.floor(f), t = f - i, p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n - 1, i + 2)];
    const t2 = t * t, t3 = t2 * t;
    const c = (a, b, cc, d) => 0.5 * ((2 * b) + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
    const dc = (a, b, cc, d) => 0.5 * ((-a + cc) + 2 * (2 * a - 5 * b + 4 * cc - d) * t + 3 * (-a + 3 * b - 3 * cc + d) * t2);
    o.x = c(p0.x, p1.x, p2.x, p3.x); o.z = c(p0.z, p1.z, p2.z, p3.z);
    let tx = dc(p0.x, p1.x, p2.x, p3.x), tz = dc(p0.z, p1.z, p2.z, p3.z); const l = Math.hypot(tx, tz) || 1; o.tx = tx / l; o.tz = tz / l; o.w = lerp(p1.w, p2.w, t);
    return o;
  }
  // 차의 자리 · 방향 (길 r · 자리 s · 가는 쪽 dir) — 우측통행: 가는 방향의 오른쪽 = (−tz, tx)
  function lanePose(r, s, dir, o) {
    roadAt(r, s, _o); const hx = _o.tx * dir, hz = _o.tz * dir, off = laneOff(_o.w);
    o.x = _o.x - hz * off; o.z = _o.z + hx * off; o.hx = hx; o.hz = hz; return o;
  }
  // 연결: 길 끝 ↔ 다른 길(끝이든 가운데든) 7m 안
  const nearIdx = (q, x, z) => { let bi = -1, bd = 49; for (let j = 0; j < q.pts.length; j++) { const d = (q.pts[j].x - x) ** 2 + (q.pts[j].z - z) ** 2; if (d < bd) { bd = d; bi = j; } } return bi; };
  const atEdge = (p) => Math.min(p.x - rect.x0, rect.x1 - p.x, p.z - rect.z0, rect.z1 - p.z) < 30;
  for (const r of drv) { r._end = [[], []]; r._branch = []; r._edge = [atEdge(r.pts[0]), atEdge(r.pts[r._n - 1])]; }
  for (const r of drv) for (const e of [0, 1]) {
    const E = r.pts[e ? r._n - 1 : 0];
    for (const q of drv) {
      if (q === r) continue; const j = nearIdx(q, E.x, E.z); if (j < 0) continue;
      const opts = []; if (j <= q._n - 5) opts.push(1); if (j >= 4) opts.push(-1);
      for (const d of opts) r._end[e].push({ q, j, dir: d });
      if (j >= 4 && j <= q._n - 5) q._branch.push({ j, q: r, dir: e ? -1 : 1, s: e ? r._L : 0 });      // q 를 지나다 r 로 꺾어 들어갈 수 있는 갈림길
    }
  }
  // 막다른 길 끝에서 제자리로 돌아 나오거나, 117° 넘게 꺾어 되돌아가는 차가 이상하게 보임 (2026-12-12 사용자) → 되돌아 꺾는 갈림은 빼고,
  //   막다른 끝에서는 길가에 대듯 멈춰 섰다가 카메라가 안 볼 때 다른 길에서 다시 출발 (아래 rehome)
  const Ea = { x: 0, z: 0, hx: 1, hz: 0 }, Eb = { x: 0, z: 0, hx: 1, hz: 0 };
  const okTurn = (r, s, d, q, sq, dq) => { lanePose(r, clamp(s - d * 3, 0, r._L), d, Ea); lanePose(q, clamp(sq, 2, q._L - 2), dq, Eb); return Ea.hx * Eb.hx + Ea.hz * Eb.hz > -0.45; };
  const edge0 = new Set(); for (const r of drv) for (const e of [0, 1]) { if (r._edge[e] && !r._end[e].length) edge0.add(r._ci * 2 + e); r._end[e] = r._end[e].filter((o) => okTurn(r, e ? r._L : 0, e ? 1 : -1, o.q, o.j * 4 + o.dir * 11, o.dir)); }
  const edgeEnds = []; for (const r of drv) for (const e of [0, 1]) if (edge0.has(r._ci * 2 + e)) edgeEnds.push({ r, e });

  // ── 길가에 댄 차: 전봇대 맞은편 길가(늘어나는 s 의 왼쪽)에 반쯤 걸쳐 — 그쪽 차로의 차와 같은 방향(−s)을 봄 ──
  const parked = [];
  for (const r of roads) {
    if (r.t === "track") continue;
    const res = ["residential", "unclassified", "service", "living_street"].includes(r.t);
    for (let i = 2; i < r.pts.length - 2; i += 2) {
      if (R() > (res ? 0.17 : 0.06)) continue;                 // (25차 — 차가 너무 많다: 0.36 · 0.12 → 0.17 · 0.06)
      const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.5) continue;
      const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, lx = tz, lz = -tx;               // 왼쪽 = −(−tz, tx)
      // 차도 안 길가에만: 차가 다니는 넓은 길(8.6m↑)은 길가선 안쪽, 차가 안 다니는 골목(4.6 ~ 5.2m)은 한쪽 가장자리 — 그 사이 폭(2차로 길)은 안 댐 (차로를 막음)
      if (!(a.w >= 8.6 || (a.w >= 4.6 && a.w < 5.2))) continue;
      const off = a.w / 2 - 1.05, x = a.x + lx * off, z = a.z + lz * off;
      if (field.clsAt(x + lx * 0.8, z + lz * 0.8)[0] < 127) continue;                          // 바깥 바퀴도 차도 위
      const y = field.at(x, z), yo = field.at(x + lx * 0.95, z + lz * 0.95), yr = field.at(a.x, a.z);
      if (y == null || yo == null || yr == null || Math.abs(yo - yr) > 0.45) continue;        // 길가가 턱 · 비탈이면 안 댐
      if (occupied(x + lx * 0.95, z + lz * 0.95) || occupied(x, z)) continue;
      if (railNear(x, z)) continue;
      if (parked.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 36)) continue;
      const k = pickKind();
      parked.push({ k, x, y: Math.max(y, (y + yo) / 2), z, hx: -tx, hz: -tz, c: pickColor(R, k === "truck" ? TRUCK_COLORS : CAR_COLORS), roll: 0 });
    }
  }
  // 주차장 (위성사진에서 찾은 곳 — parking.js 의 칸 자리): 칸의 55% 쯤, 앞 = 통로 쪽 (가끔 뒤로 댐)
  let nLot = 0;
  for (const L of lots) for (const st of L.stalls) {
    if (R() > (L.fill ?? 0.18)) continue; const y = field.at(st.x, st.z); if (y == null) continue;
    const k = R() < 0.05 ? "truck" : pickKind(), back = R() < 0.3 ? -1 : 1;
    parked.push({ k, x: st.x, y, z: st.z, hx: st.hx * back, hz: st.hz * back, c: pickColor(R, k === "truck" ? TRUCK_COLORS : CAR_COLORS), roll: 0, lot: true }); nLot++;
  }
  // ── 달리는 차 ──
  const moving = [];
  for (const r of drv) {
    const big = ["primary", "secondary"].includes(r.t), n = Math.max(r._L > 260 || big ? 1 : 0, Math.round(r._L / (big ? 170 : 330)));   // (25차 — 110 · 190m 마다 한 대 → 170 · 330, 짧은 마을길은 없을 수도)
    for (let j = 0; j < n; j++) moving.push({ road: r, s: 6 + R() * (r._L - 12), dir: R() < 0.5 ? 1 : -1, v: 0, v0: (big ? 10.5 : r.t === "tertiary" ? 8.5 : 6.2) * (0.85 + R() * 0.3), k: pickKind(), man: null, y: null, pitch: 0 });
  }
  for (const c of moving) c.c = pickColor(R, c.k === "truck" ? TRUCK_COLORS : CAR_COLORS);
  // ── 인스턴스 ──
  const meshes = {};
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), Yax = new THREE.Vector3(0, 1, 0), Zax = new THREE.Vector3(0, 0, 1), Xax = new THREE.Vector3(1, 0, 0);
  const place = (o, x, y, z, hx, hz, pitch, roll = 0) => {       // 차 앞 = +x → (hx, 0, hz)
    Q.setFromAxisAngle(Yax, Math.atan2(-hz, hx)); if (pitch) Q.multiply(Q2.setFromAxisAngle(Zax, pitch)); if (roll) Q.multiply(Q2.setFromAxisAngle(Xax, roll));
    (o.m ||= new THREE.Matrix4()).compose(P.set(x, y, z), Q, S1); (o.p3 ||= new THREE.Vector3()).set(x, y, z);
  };
  // 차종마다 가까이(near) · 멀리(far) 두 벌 — 화면에 보이는 차만 담고(뒤쪽은 그림자 때문에 가까운 것만) 50m 안은 자세한 모양
  const all = {};
  for (const k of KINDS) {
    const list = parked.filter((p) => p.k === k), mv = moving.filter((p) => p.k === k), n = Math.max(1, list.length + mv.length);
    for (const p of list) place(p, p.x, p.y, p.z, p.hx, p.hz, 0, p.roll);
    all[k] = [...list, ...mv];
    const inst = (g, mat, cast) => { const m = new THREE.InstancedMesh(g, mat, n); m.count = 0; m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.name = "차 " + k; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); return m; };
    if (models) { const mat = carMaterial(models[k]), gi = (g) => { const q = new THREE.BufferGeometry(); for (const a in g.attributes) q.setAttribute(a, g.attributes[a]); q.setIndex(g.index); q.setAttribute("aOn", new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); return q; };
      const far = inst(gi(models[k].lo), mat, false), near = inst(gi(models[k].hi), mat, true);   // aOn = 달리는 차만 등을 켬
      for (const m of [near, far]) m.setColorAt(0, new THREE.Color(1, 1, 1)); meshes[k] = { near: [near], far: [far] }; }
    else { const ms = MATS.map(([bk, mat]) => inst(geo[k][bk], mat, bk === "paint" || bk === "glass")); ms[0].setColorAt(0, new THREE.Color(1, 1, 1)); meshes[k] = { near: ms, far: ms }; }
  }
  // 차 밑 그늘 (땅에 닿은 느낌 — 먼 칸에는 차 그림자가 없음)
  let blob = null;
  { const cv = document.createElement("canvas"); cv.width = 128; cv.height = 64; const g = cv.getContext("2d"), im = g.createImageData(128, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) { const dx = Math.max(0, Math.abs(x - 63.5) / 63.5 - 0.72) / 0.28, dy = Math.max(0, Math.abs(y - 31.5) / 31.5 - 0.58) / 0.42, d = clamp(1 - Math.hypot(dx, dy), 0, 1); im.data[(y * 128 + x) * 4 + 3] = 255 * d * d * (3 - 2 * d); }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace;
    const m = noEdge(new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: null, map: t, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.3, 2.35).rotateX(-Math.PI / 2).translate(0, 0.035, 0), m, Math.max(1, parked.length + moving.length)); blob.count = 0; blob.frustumCulled = false; blob.castShadow = false; blob.name = "차 그늘"; blob.renderOrder = 3; group.add(blob); }
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere(new THREE.Vector3(), 3.4);
  function refresh(cam) {
    if (cam) _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let nb = 0;
    for (const k of KINDS) {
      const { near, far } = meshes[k], one = near === far; let a = 0, b = 0;
      for (const c of all[k]) {
        if (!c.m) continue; const d2 = cam ? c.p3.distanceToSquared(cam.position) : 1e4;
        if (cam) { if (d2 > 810000) continue; if (d2 > 3600) { _sp.center.copy(c.p3); _sp.center.y += 0.8; if (!_fr.intersectsSphere(_sp)) continue; } }
        const nr = one || d2 < 2500, ms = nr ? near : far, i = nr ? a++ : b++;
        for (const m of ms) m.setMatrixAt(i, c.m); ms[0].setColorAt(i, c.c); if (models) ms[0].geometry.attributes.aOn.array[i] = c.road ? 1 : 0; if (d2 < 62500) blob.setMatrixAt(nb++, c.m);
      }
      for (const m of near) { m.count = a; m.instanceMatrix.needsUpdate = true; } near[0].instanceColor.needsUpdate = true;
      if (!one) { for (const m of far) { m.count = b; m.instanceMatrix.needsUpdate = true; } far[0].instanceColor.needsUpdate = true; }
    }
    if (models) for (const k of KINDS) for (const m of [meshes[k].near[0], meshes[k].far[0]]) m.geometry.attributes.aOn.needsUpdate = true;
    blob.count = nb; blob.instanceMatrix.needsUpdate = true;
  }
  // ── 운전 ──
  const A = { x: 0, z: 0, hx: 1, hz: 0 }, Bp = { x: 0, z: 0, hx: 1, hz: 0 };
  function startMan(c, q, sT, dirT, uturn = false) {
    lanePose(c.road, c.s, c.dir, A); lanePose(q, sT, dirT, Bp);
    const d = Math.hypot(Bp.x - A.x, Bp.z - A.z), k = uturn ? 2.8 : clamp(d * 0.42, 2, 10);       // (되돌아갈 때는 차도 폭 안에서 좁게 돎 — 길 밖 풀밭으로 안 나가게)
    c.man = { p0: [A.x, A.z], p1: [A.x + A.hx * k, A.z + A.hz * k], p2: [Bp.x - Bp.hx * k, Bp.z - Bp.hz * k], p3: [Bp.x, Bp.z], len: Math.max(4, uturn ? 9.5 : d * 1.12), t: 0, q, s: sT, dir: dirT };
  }
  // 꺾어 들어갈 자리가 비었나 (2026-11-28): 들어갈 차로 자리 둘레 8m · 지금 자리 둘레 5m 에 다른 차가 없을 때만 — 아니면 서서 기다림
  const clearFor = (c, q, sT, dirT) => { lanePose(q, sT, dirT, Bp);
    for (const o of moving) { if (o === c || o.x == null || o.leaving || o.entering) continue;
      if ((o.x - Bp.x) ** 2 + (o.z - Bp.z) ** 2 < 64 || (o.man && (o.x - c.x) ** 2 + (o.z - c.z) ** 2 < 25)) return false; }
    return true; };
  const nextOf = (c) => { const opts = c.road._end[c.dir > 0 ? 1 : 0]; if (!c.pick || !opts.includes(c.pick)) c.pick = opts[Math.floor(R() * opts.length)]; return c.pick; };
  // 꺾어 나갈 길이 비었나 (2026-11-28 — 교차로 합류에서 빨리 오는 차 앞으로 끼어들어 겹치던 것): 나갈 길(베지어 5점) 3.5m 안으로
  //   앞으로 2.5초 동안 들어올 차(지금 속도 · 방향 그대로)가 있으면 길 끝에서 기다림. 서로 기다리지 않게 기다리는 차는 안 셈 · 6초 넘게 기다리면 그냥 감.
  const PS = [0, 0.25, 0.5, 0.75, 1].map(() => [0, 0]);
  const pathBusy = (c, uturn) => { if ((c.holdT = c.hold ? (c.holdT || 0) + 0.05 : 0) > 6) return false;
    const d = Math.hypot(Bp.x - A.x, Bp.z - A.z), k = uturn ? 2.8 : clamp(d * 0.42, 2, 10), m = { p0: [A.x, A.z], p1: [A.x + A.hx * k, A.z + A.hz * k], p2: [Bp.x - Bp.hx * k, Bp.z - Bp.hz * k], p3: [Bp.x, Bp.z] }, T = { x: 0, z: 0 };
    [0, 0.25, 0.5, 0.75, 1].forEach((t, i) => { bez(m, t, T); PS[i][0] = T.x; PS[i][1] = T.z; });
    for (const o of moving) { if (o === c || o.x == null || o.leaving || o.entering || o.hold) continue;
      if ((o.x - A.x) ** 2 + (o.z - A.z) ** 2 > 900) continue;
      for (let t = 0; t <= 2.5; t += 0.5) { const px = o.x + o.hx * o.v * t, pz = o.z + o.hz * o.v * t;
        for (const q of PS) if ((px - q[0]) ** 2 + (pz - q[1]) ** 2 < 12.25) return true; } }
    return false; };
  function endOfRoad(c) {
    const e = c.dir > 0 ? 1 : 0, opts = c.road._end[e];
    if (opts.length) { const o = nextOf(c), sT = clamp(o.j * 4 + o.dir * 11, 2, o.q._L - 2);
      lanePose(c.road, c.s, c.dir, A); lanePose(o.q, sT, o.dir, Bp); if (pathBusy(c, false)) { c.hold = true; return; }
      c.hold = false; c.pick = null; startMan(c, o.q, sT, o.dir); return; }
    if (edge0.has(c.road._ci * 2 + e) && edgeEnds.length > 1) { c.leaving = true; return; }                   // 사이트 밖으로 이어지는 길: 그대로 나감
    c.done = (c.done || 0) + 0.001; c.hold = true;                                              // 막다른 길: 멈춰 섬 (돌지 않음)
  }
  // 막다른 끝에 선 차 · 오래 막힌 차를 안 보이는 곳에서 다른 길로: 지금 자리도 새 자리도 카메라에 안 보일 때만
  const WL = drv.reduce((a, r) => a + r._L, 0), hid = (cam, x, z, far) => { if (!cam) return true; const e = cam.matrixWorld.elements, dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz); return d > far || (d > 14 && -(dx * e[8] + dz * e[10]) < d * 0.25); }, Rh = { x: 0, z: 0, hx: 1, hz: 0 };
  function rehome(c, cam) {
    if (c.x != null && !hid(cam, c.x, c.z, 170)) return false;
    for (let k = 0; k < 12; k++) { let t = R() * WL, r = drv[0]; for (const q of drv) { r = q; if ((t -= q._L) <= 0) break; } const d = R() < 0.5 ? 1 : -1, s = 4 + R() * Math.max(1, r._L * 0.6 - 4), sd = d > 0 ? s : r._L - s; lanePose(r, sd, d, Rh); if (!hid(cam, Rh.x, Rh.z, 170)) continue;
      if (moving.some((o) => o !== c && o.x != null && (o.x - Rh.x) ** 2 + (o.z - Rh.z) ** 2 < 400)) continue; c.road = r; c.s = sd; c.dir = d; c.v = 0; c.y = null; c.man = null; c.hold = false; c.holdT = 0; c.pick = null; c.jam = 0; c.done = 0; c.leaving = c.entering = false; c.side = 0; return true; }
    return false;
  }
  const bez = (m, t, o) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, cc = 3 * u * t * t, d = t * t * t; o.x = a * m.p0[0] + b * m.p1[0] + cc * m.p2[0] + d * m.p3[0]; o.z = a * m.p0[1] + b * m.p1[1] + cc * m.p2[1] + d * m.p3[1];
    let hx = 3 * u * u * (m.p1[0] - m.p0[0]) + 6 * u * t * (m.p2[0] - m.p1[0]) + 3 * t * t * (m.p3[0] - m.p2[0]), hz = 3 * u * u * (m.p1[1] - m.p0[1]) + 6 * u * t * (m.p2[1] - m.p1[1]) + 3 * t * t * (m.p3[1] - m.p2[1]); const l = Math.hypot(hx, hz) || 1; o.hx = hx / l; o.hz = hz / l; return o; };
  const T1 = { tx: 0, tz: 0 }, T2 = { tx: 0, tz: 0 };
  // 앞을 막는 차 (2026-11-28 · 2026-11-29 다시): 지난 장의 실제 자리로 둘레 50m 안 차마다 —
  //   ① 같은 쪽 바로 앞차(12m · 옆 2m) = 그 속도로 · 6.5m 안이면 섬
  //   ② 앞으로 2.8초 동안 갈 자리를 서로 예측해(나 = 가려는 속도 · 그 차 = 지금 속도, 길 · 꺾는 길 그대로) 차체(4.4 × 1.8 + 앞뒤 0.5 · 옆 0.06m)가 겹치면
  //      누가 먼저 갈지 둘이 같은 답을 내는 규칙(prioOf)으로 — 비키는 차는 부딪힐 자리 3m 앞에서 섬, 먼저 가는 차도 0.8초 안에 닿으면 섬
  //      (예전엔 12m 앞만 봐서 시속 35km 로 가로지르는 차 · 합류 · 좁은 길에서 마주 오는 차와 겹쳤음)
  //   ③ 마주 오는 차가 30m 안 · 옆 3.4m 안이면 둘 다 오른쪽 가장자리로 (예전엔 옆 2m 를 넘으면 바로 돌아와 다시 붙었음)
  for (let i = 0; i < moving.length; i++) moving[i].id = i;
  const RANK = { primary: 3, secondary: 3, tertiary: 2, residential: 1, unclassified: 1 };
  const PA = { x: 0, z: 0, hx: 1, hz: 0 }, PB = { x: 0, z: 0, hx: 1, hz: 0 };
  function predict(c, t, v, out) {
    if (c.man) { const m = c.man, tt = m.t + v * t / m.len; if (tt <= 1) return bez(m, tt, out); return lanePose(m.q, m.s + m.dir * (tt - 1) * m.len, m.dir, out); }
    lanePose(c.road, c.s + c.dir * v * t, c.dir, out);
    if (c.side > 0.01) { const w = _o.w || 4, ex = c.side * Math.max(0, Math.max(w / 2 - 0.9, 1.05) - laneOff(w)); out.x -= out.hz * ex; out.z += out.hx * ex; }
    return out;
  }
  const satOv = (a, b, ml, mw) => { const dx = b.x - a.x, dz = b.z - a.z, L = 2.2 + ml, W = 0.9 + mw;
    for (const [ux, uz] of [[a.hx, a.hz], [-a.hz, a.hx], [b.hx, b.hz], [-b.hz, b.hx]]) {
      const d = Math.abs(dx * ux + dz * uz), ra = L * Math.abs(a.hx * ux + a.hz * uz) + W * Math.abs(-a.hz * ux + a.hx * uz), rb = L * Math.abs(b.hx * ux + b.hz * uz) + W * Math.abs(-b.hz * ux + b.hx * uz);
      if (d > ra + rb) return false; } return true; };
  const prioOf = (c, o) => {                                                    // true = c 가 먼저 (c · o 를 바꿔 물어도 반대 답 — 둘 다 서거나 둘 다 가지 않게)
    const dx = o.x - c.x, dz = o.z - c.z, same = c.hx * o.hx + c.hz * o.hz, cr = c.hx * o.hz - c.hz * o.hx;
    if (same < -0.7) return c.id < o.id;                                           // 마주 옴: 번호가 작은 차가 (천천히) 먼저
    if (Math.abs(cr) < 0.35) { const fc = dx * c.hx + dz * c.hz, fo = -dx * o.hx - dz * o.hz;   // 나란히: 앞선 차가 먼저
      if (fc > 0.8 && fo < -0.8) return false; if (fo > 0.8 && fc < -0.8) return true; }
    else { const a = (dx * o.hz - dz * o.hx) / cr, b = (dx * c.hz - dz * c.hx) / cr;  // 가로지름: 두 진행선이 만나는 점까지 — 이미 지난 차 · 더 가까운 차가 먼저
      if (a < -2.5 && b > -2.5) return true; if (b < -2.5 && a > -2.5) return false; if (Math.abs(a - b) > 2) return a < b; }
    const rc = RANK[c.road.t] || 1, ro = RANK[o.road.t] || 1; if (rc !== ro) return rc > ro;   // 비슷하면 큰 길 차가 먼저 → 번호
    return c.id < o.id; };
  let peds = null;                                                              // 길가를 걷는 사람들 (life.js) — 앞에 있으면 서서 기다림
  const pedV = (c) => { let v = Infinity; if (!peds) return v; const L = peds(); for (const p of L) { const q = p.root.position, dx = q.x - c.x, dz = q.z - c.z; if (dx * dx + dz * dz > 500 || Math.abs(q.y - (c.y ?? q.y)) > 3) continue; const fwd = dx * c.hx + dz * c.hz, lat = Math.abs(dz * c.hx - dx * c.hz); if (fwd < 0.5 || fwd > 14 || lat > 1.1) continue; v = Math.min(v, fwd < 5 ? 0 : Math.sqrt(5 * (fwd - 4.5))); } return v; };
  const blockV = (c) => { if (c.x == null) return Infinity; let v = (c.jam || 0) > 10 ? Infinity : pedV(c), head = false;
    const vi = Math.max(c.v, c.man ? 3.4 : Math.min(c.v0, 5));
    for (const o of moving) { if (o === c || o.x == null || o.leaving || o.entering) continue;
      const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 2500) continue;
      const fwd = dx * c.hx + dz * c.hz, lat = Math.abs(dz * c.hx - dx * c.hz), same = o.hx * c.hx + o.hz * c.hz;
      if (same > 0.3 && fwd > 0 && fwd < 12 && lat < 2.0) v = Math.min(v, fwd < 6.5 ? 0 : Math.max(0, o.v - 0.5));   // ① 앞차
      if (same < -0.5 && fwd > 0 && fwd < 30 && lat < 3.4) head = true;                                       // ③
      let tHit = -1;                                                                                         // ②
      for (let k = 1; k <= 7; k++) { const t = k * 0.4; predict(c, t, vi, PA); predict(o, t, o.v, PB); if (satOv(PA, PB, 0.5, 0.06)) { tHit = t; break; } }
      if (tHit < 0) continue;
      if (prioOf(c, o) || (c.push > 0 && same > -0.5)) {                         // 먼저 감 (오래 기다린 차도 — 아래 0.8초 검사는 그대로)
        if (same < -0.5) { head = true; if ((c.side || 0) < 0.92) v = Math.min(v, tHit < 1.6 ? 1.2 : 3); }     // 마주 오는 좁은 길: 내가 비킬 때까지 천천히
        if (!satOv(c, o, 0, 0)) for (let k = 1; k <= 4; k++) { const t = k * 0.2; predict(c, t, Math.max(c.v, 1), PA); if (satOv(PA, o, 0.3, 0.02)) { v = 0; break; } }   // (내가 움직여 지금 그 차 자리에 닿으면 섬 — 이미 닿아 있으면 비켜 나감 · 뒤에서 오는 차 때문에 서지 않음)
        continue; }
      const dd = vi * tHit - 3; v = Math.min(v, dd < 0.8 ? 0 : Math.sqrt(8 * dd));
    }
    c.sideT = head ? 1 : 0; return v; };
  function update(dt, night, cam = null) {
    dt = Math.min(dt, 0.1);
    for (const c of moving) {
      let vt = c.v0; if (c.done && rehome(c, cam)) { /* 새 길에서 출발 */ }
      // 서로 막혀 14초 넘게 못 움직이면 (안 보이는 곳에서) 다른 가장자리 길로 다시 들어옴
      c.jam = c.v < 0.1 && !c.leaving && !c.entering ? (c.jam || 0) + dt : 0;
      if (c.jam > 14 && edgeEnds.length && cam && c.x != null) { const dx = c.x - cam.position.x, dz = c.z - cam.position.z, e = cam.matrixWorld.elements, d = Math.hypot(dx, dz); if (d > 140 || (d > 12 && -(dx * e[8] + dz * e[10]) < d * 0.2)) { const en = edgeEnds[Math.floor(R() * edgeEnds.length)]; c.road = en.r; c.dir = en.e ? -1 : 1; c.s = en.e ? en.r._L + 88 : -88; c.entering = true; c.leaving = false; c.man = null; c.hold = null; c.y = null; c.jam = 0; } }
      if (c.man) {
        vt = Math.min(3.4, blockV(c)); c.v += clamp(vt - c.v, -4.5 * dt, 2 * dt); c.man.t += c.v * dt / c.man.len;
        c.wait = c.v < 0.2 ? (c.wait || 0) + dt : 0; if (c.wait > 6) { c.push = 2.5; c.wait = 0; } if (c.push > 0) c.push -= dt;
        if (c.man.t >= 1) { c.road = c.man.q; c.s = c.man.s; c.dir = c.man.dir; c.man = null; lanePose(c.road, c.s, c.dir, A); } else bez(c.man, c.man.t, A);
      } else {
        const r = c.road, L = r._L;
        if (!c.leaving) {
          // 굽은 곳: 14m 앞의 방향이 얼마나 다른가 → 옆 가속 2 m/s² 안으로
          roadAt(r, c.s, _o); T1.tx = _o.tx; T1.tz = _o.tz; roadAt(r, clamp(c.s + c.dir * 14, 0, L), _o);
          const turn = Math.acos(clamp(T1.tx * _o.tx + T1.tz * _o.tz, -1, 1)); if (turn > 0.02) vt = Math.min(vt, Math.sqrt(2.0 * 14 / turn));
          const toEnd = c.dir > 0 ? L - c.s : c.s; if (toEnd < 22 && !(r._edge[c.dir > 0 ? 1 : 0] && !r._end[c.dir > 0 ? 1 : 0].length)) vt = Math.min(vt, 2.6 + toEnd * 0.35);   // 길 끝(교차로) 앞에서 줄임
          // 앞차
          for (const o of moving) { if (o === c || o.road !== r || o.dir !== c.dir || o.man) continue; const gap = (o.s - c.s) * c.dir; if (gap > 0 && gap < 9 + c.v * 1.4) vt = Math.min(vt, gap < 7.5 ? 0 : o.v); }
          vt = Math.min(vt, blockV(c));                                                            // 다른 길 · 꺾어 들어오는 차
          c.wait = c.v < 0.2 ? (c.wait || 0) + dt : 0; if (c.wait > 8) { c.push = 2.5; c.wait = 0; } if (c.push > 0) c.push -= dt;
        }
        else for (const o of moving) { if (o === c || o.road !== r || o.dir !== c.dir || o.man) continue; const gap = (o.s - c.s) * c.dir; if (gap > 0 && gap < 9 + c.v * 1.4) vt = Math.min(vt, gap < 7.5 ? 0 : o.v); }                     // 사이트 밖으로 나가는 차도 앞차를 따라감
        c.v += clamp(vt - c.v, -4.5 * dt, 1.6 * dt);
        const s0 = c.s; c.s += c.v * dt * c.dir;
        if (c.leaving) {
          if (c.s > L + 90 || c.s < -90) {                                                      // 멀리 나간 뒤: 다른 가장자리 길로 들어옴
            const en = edgeEnds[Math.floor(R() * edgeEnds.length)]; if (moving.some((o) => o !== c && o.entering && o.road === en.r && o.dir === (en.e ? -1 : 1) && (en.e ? o.s > en.r._L + 70 : o.s < -70))) { c.s = s0; continue; } c.road = en.r; c.dir = en.e ? -1 : 1; c.s = en.e ? en.r._L + 88 : -88; c.entering = true; c.leaving = false; c.y = null;
          }
        } else if (c.entering) { if (c.s >= 0 && c.s <= c.road._L) c.entering = false; }
        else if ((c.dir > 0 && c.s >= L - 2.5) || (c.dir < 0 && c.s <= 2.5)) { endOfRoad(c); if (c.hold) { c.s = c.dir > 0 ? L - 2.5 : 2.5; c.v = 0; } }
        else if (r._branch.length) { for (const b of r._branch) { const sb = b.j * 4; if ((s0 - sb) * (c.s - sb) <= 0 && s0 !== c.s && R() < 0.3 && okTurn(r, sb, c.dir, b.q, b.s + b.dir * 12, b.dir) && clearFor(c, b.q, b.s + b.dir * 12, b.dir)) { startMan(c, b.q, b.s + b.dir * 12, b.dir); break; } } }
        if (!c.man) { lanePose(c.road, c.s, c.dir, A);
          c.side = (c.side || 0) + ((c.sideT || 0) - (c.side || 0)) * Math.min(1, dt * (c.sideT ? 3.0 : 0.8));             // 마주 오는 차를 비켜 오른쪽 가장자리로 (좁은 길)
          if (c.side > 0.01) { const w = _o.w || 4, ex = c.side * Math.max(0, Math.max(w / 2 - 0.9, 1.05) - laneOff(w)); A.x -= A.hz * ex; A.z += A.hx * ex; } }
      }
      // 높이 · 기울기 (앞뒤 1.3m 의 땅)
      const yf = gAt(A.x + A.hx * 1.3, A.z + A.hz * 1.3), yb = gAt(A.x - A.hx * 1.3, A.z - A.hz * 1.3), y0 = gAt(A.x, A.z);
      const y = y0 ?? c.y ?? 0, pt = yf != null && yb != null ? Math.atan2(yf - yb, 2.6) : 0;
      c.y = c.y == null ? y : c.y + (y - c.y) * Math.min(1, dt * 10); c.pitch += (pt - c.pitch) * Math.min(1, dt * 6);
      c.x = A.x; c.z = A.z; c.hx = A.hx; c.hz = A.hz;
      place(c, A.x, c.y, A.z, A.hx, A.hz, c.pitch);
    }
    refresh(cam); carNight.value = night;
    headMat.emissiveIntensity = night * 3.0; tailMat.emissiveIntensity = 0.25 + night * 2.2;
  }
  // 차로 표본 (두 방향 · step m 마다) — 주차한 차 · 사람 길이 차로에 걸리는지 볼 때
  function laneSamples(step = 2) { const out = []; for (const r of drv) for (const dir of [1, -1]) { const o = lanePose(r, dir > 0 ? r._L - 1 : 1, dir, {}); for (const e of [1.5, 3.5, 5.5]) out.push({ x: o.x + o.hx * e, z: o.z + o.hz * e, hx: o.hx, hz: o.hz, y: gAt(o.x, o.z) ?? 0, end: true }); } for (const r of drv) for (const dir of [1, -1]) for (let s = 2; s < r._L - 2; s += step) { const o = lanePose(r, s, dir, {}); out.push({ x: o.x, z: o.z, hx: o.hx, hz: o.hz, y: gAt(o.x, o.z) ?? 0, r: r._ci, s, dir }); } return out; }
  function dropOff() { for (const k of KINDS) all[k] = all[k].filter((c) => !c.off); for (let i = parked.length - 1; i >= 0; i--) if (parked[i].off) parked.splice(i, 1); }
  update(0.016, 0);
  return { laneSamples, dropOff, setPeds: (f) => { peds = f; }, update, parked, moving, drivable: drv.length, edgeEnds: edgeEnds.length, meshes, stats: { cars: parked.length, moving: moving.length, roads: drv.length, edges: edgeEnds.length } };
}
