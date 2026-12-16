// 발표 첫 화면 장면 — opening.js 가 일꾼(Worker · OffscreenCanvas) 또는 화면 쓰레드에서 부름.
//   2026-11-30 사용자: acko.net 처럼 — 화살표 여러 개가 계속 섞여 움직이다가, 트리거(클릭 · SPACE)를 누르면 이어진 화살표 하나가 MAKES 를 쓰고,
//   (처음 판의 글자 밭 · 영단어(Plain Sight) · 길바닥 글씨는 뺌 — 사용자)
//   → ① 기다림: 화살표 리본 18개가 저마다 고리를 그리며 끝없이 돎
//     ② 트리거: 흰 면 · 빨간 테두리 화살표 하나가 고리에서 빠져나와 M A K E S 를 한 붓으로 씀 (A 가로획 · K 팔 · E 가로획은 앞 획 뒤로 접혀 숨은 길로 되돌아감),
//        다른 화살표들은 acko 처음처럼 지나온 길이 남는 경로를 그리며 자리 잡음, 카메라는 쓰는 머리를 따라가다 물러나 단어 전체
//     ③ (2026-12-01 사용자: 경로를 보여 주는 연출(s 를 타고 길로)은 빼고 영상과 자연스럽게만) MAKES 그대로 아주 천천히 다가가며 흑백 · 잡티가 되고
//        둘레가 어두워져 영화와 똑같은 브라운관 화면 틀(.fm-tv · .fm-hole · .fm-glass · .fm-scan 평균 · .fm-grain 을 흉내)이 생김 → 'cut' →
//        같은 틀 안에서 영화 첫 장면이 겹쳐 떠오름 (방금 본 장면이 그대로 옛 텔레비전 화면이 됨).
//   2026-12-01 사용자: 이 흐름 그대로, 스타일만 살짝 — 색을 프로젝트 색(시냅스 빨강 · 흑연 · 웜그레이 · 종이 흰색)으로, 바닥의 회색 띠 대신 옅은 도면 모눈, 덜 반짝이게.
//     (도면지 · 바느질 판은 사용자가 별로라 해서 접음 — 사본 scratchpad present/opening_scene_v4_paper_rejected.js)
//   참고 사이트의 코드는 가져오지 않고 새로 씀. 리본은 길 전체를 한 번 샘플링해 텍스처에 담고, 정점 셰이더가 [꼬리, 머리] 구간을 따라 휘어 그림
//   (모양 하나를 여러 리본이 같이 씀 — 움직여도 CPU 일 없음). 고리는 한 바퀴 뒤 틀이 처음과 같게 맞춰(홀로노미 보정) 머리가 한 바퀴 건너뛰어도 모양이 같음.
import * as THREE from "./vendor/three/build/three.module.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sat = (x) => clamp(x, 0, 1);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const eIO = (x) => { x = sat(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
// 처음 속도 a(= v · 시간) 로 출발해 D 만큼 가서 멈추는 3차 곡선 (u ∈ 0 ~ 1)
const herm = (u, a, D) => { u = sat(u); return a * (u - 2 * u * u + u * u * u) + D * (3 * u * u - 2 * u * u * u); };
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (h) => new THREE.Color(h);

const PAL = { bg: 0xebe8e2, ground: 0xe7e4dd, grid: 0x8c877d, face: 0xf4f1ea, red: 0xef6060, crimson: 0xb93c46, graphite: 0x34383e,
  slate: 0x4a4e55, charcoal: 0x2b2e33, teal: 0x8d877c, sky: 0xb7b0a4, ochre: 0xc9705d, steel: 0x6c7076, navy: 0x3c4047 };

// ── 리본: 길 샘플(위치 · 폭 방향 N · 두께 방향 B)을 텍스처로 → 정점 셰이더가 [꼬리, 머리] 구간을 따라 휨 ──
const TW = 1024;
const RB_COMMON = `
attribute vec4 aProf; attribute float aU; attribute float aCap;
uniform sampler2D uPath; uniform float uN, uDs, uHead, uTail, uW, uT, uArrow;
varying float vFace;
vec3 rbF( int i, int k ) { int id = i * 3 + k; return texelFetch( uPath, ivec2( id % ${TW}, id / ${TW} ), 0 ).xyz; }
void rbEval( out vec3 pos, out vec3 nrm ) {
  float s = mix( uTail, uHead, aU );
  float fi = clamp( s / uDs, 0.0, uN - 1.001 );
  int i0 = int( floor( fi ) ); float f = fi - float( i0 );
  vec3 P = mix( rbF( i0, 0 ), rbF( i0 + 1, 0 ), f );
  vec3 N = normalize( mix( rbF( i0, 1 ), rbF( i0 + 1, 1 ), f ) );
  vec3 B = normalize( mix( rbF( i0, 2 ), rbF( i0 + 1, 2 ), f ) );
  vec3 T = normalize( cross( N, B ) );
  float w = uW;
  if ( uArrow > 0.0 ) { float dh = uHead - s; if ( dh < uArrow ) w = uW * 2.1 * max( dh / uArrow, 0.0 ); }
  float r = uT * 0.5, rr = min( r, w * 0.5 + 1e-4 ), hw = max( w * 0.5 - rr, 0.0 );
  vec2 pr = vec2( aProf.x * hw + aProf.y * rr, aProf.z * rr );
  pos = P + N * pr.x + B * pr.y;
  nrm = aCap != 0.0 ? T * aCap : normalize( N * aProf.y + B * aProf.z + vec3( 1e-6 ) );
  vFace = aProf.w;
}`;
function ribbonTemplate(M, RS = 6) {
  const ring = [[1, 0, 1, 1], [-1, 0, 1, 1]], parts = [[0, 2]];
  let s0 = ring.length; for (let k = 0; k <= RS; k++) { const p = Math.PI / 2 + Math.PI * k / RS; ring.push([-1, Math.cos(p), Math.sin(p), 0]); } parts.push([s0, ring.length]);
  s0 = ring.length; ring.push([-1, 0, -1, 0], [1, 0, -1, 0]); parts.push([s0, ring.length]);
  s0 = ring.length; for (let k = 0; k <= RS; k++) { const p = -Math.PI / 2 + Math.PI * k / RS; ring.push([1, Math.cos(p), Math.sin(p), 0]); } parts.push([s0, ring.length]);
  const R = ring.length, rows = M + 1, nv = rows * R + 2 * (R + 1);
  const prof = new Float32Array(nv * 4), au = new Float32Array(nv), cap = new Float32Array(nv);
  let v = 0;
  for (let j = 0; j < rows; j++) for (let k = 0; k < R; k++, v++) { prof.set(ring[k], v * 4); au[v] = j / M; }
  const cb = [];
  for (const [u, cs] of [[0, -1], [1, 1]]) { cb.push(v); au[v] = u; cap[v] = cs; v++; for (let k = 0; k < R; k++, v++) { prof.set(ring[k], v * 4); prof[v * 4 + 3] = 0; au[v] = u; cap[v] = cs; } }
  const idx = [];
  for (let j = 0; j < M; j++) for (const [a, b] of parts) for (let k = a; k < b - 1; k++) {
    const v00 = j * R + k, v01 = v00 + 1, v10 = v00 + R, v11 = v10 + 1; idx.push(v00, v01, v10, v01, v11, v10); }
  for (let k = 0; k < R; k++) { idx.push(cb[0], cb[0] + 1 + (k + 1) % R, cb[0] + 1 + k); idx.push(cb[1], cb[1] + 1 + k, cb[1] + 1 + (k + 1) % R); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute("aProf", new THREE.BufferAttribute(prof, 4)); g.setAttribute("aU", new THREE.BufferAttribute(au, 1)); g.setAttribute("aCap", new THREE.BufferAttribute(cap, 1));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  return g;
}
function packTex(P, N, B, n) {
  const rows = Math.ceil((n * 3) / TW), data = new Float32Array(TW * rows * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = (i * 3 + k) * 4, src = k === 0 ? P : k === 1 ? N : B; data[o] = src[i * 3]; data[o + 1] = src[i * 3 + 1]; data[o + 2] = src[i * 3 + 2]; data[o + 3] = 1; }
  const tex = new THREE.DataTexture(data, TW, rows, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  return tex;
}
function resampleAt(pts, ds) {                                          // 같은 간격 ds 로 (마지막 점은 끝 그대로)
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = cum[cum.length - 1], n = Math.max(2, Math.ceil(L / ds) + 1), out = []; let j = 0;
  for (let i = 0; i < n; i++) { const s = Math.min(L, i * ds); while (j < pts.length - 2 && cum[j + 1] < s) j++; const u = sat((s - cum[j]) / ((cum[j + 1] - cum[j]) || 1e-9)); out.push(pts[j].clone().lerp(pts[j + 1], u)); }
  return { pts: out, L };
}
const tangents = (P, n) => { const T = new Float32Array(n * 3), t = V(0, 0, 0);
  for (let i = 0; i < n; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1); t.set(P[i1 * 3] - P[i0 * 3], P[i1 * 3 + 1] - P[i0 * 3 + 1], P[i1 * 3 + 2] - P[i0 * 3 + 2]).normalize(); T[i * 3] = t.x; T[i * 3 + 1] = t.y; T[i * 3 + 2] = t.z; }
  return T; };
// 평행 이동 틀: i0 에서 B0 로 시작해 i0 → i1 방향으로 (i1 포함)
function transport(T, N, B, i0, i1, B0) {
  const g = (i, v) => v.set(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]), Bc = B0.clone(), Tc = g(i0, V(0, 0, 0)), Nc = V(0, 0, 0), q = new THREE.Quaternion(), Tp = V(0, 0, 0), Tn = V(0, 0, 0);
  Bc.addScaledVector(Tc, -Bc.dot(Tc)); if (Bc.lengthSq() < 1e-6) Bc.set(0, 1, 0).addScaledVector(Tc, -Tc.y); Bc.normalize(); Nc.crossVectors(Bc, Tc).normalize();
  const put = (i) => { N[i * 3] = Nc.x; N[i * 3 + 1] = Nc.y; N[i * 3 + 2] = Nc.z; B[i * 3] = Bc.x; B[i * 3 + 1] = Bc.y; B[i * 3 + 2] = Bc.z; };
  put(i0); const st = i1 >= i0 ? 1 : -1;
  for (let i = i0 + st; st > 0 ? i <= i1 : i >= i1; i += st) { g(i - st, Tp); g(i, Tn); q.setFromUnitVectors(Tp, Tn); Bc.applyQuaternion(q); Bc.addScaledVector(Tn, -Bc.dot(Tn)).normalize(); Nc.crossVectors(Bc, Tn).normalize(); put(i); }
}
// 한 번 지나가는 길 (S 끝 → 땅 → 멀리)
function makePath(pts, { ds = 0.02, Bref = V(0, 0, 1), twist = null } = {}) {
  const { pts: R, L } = resampleAt(pts, ds), n = R.length, d = L / (n - 1), P = new Float32Array(n * 3);
  R.forEach((p, i) => { P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; });
  const T = tangents(P, n), N = new Float32Array(n * 3), B = new Float32Array(n * 3); transport(T, N, B, 0, n - 1, Bref);
  if (twist) {                                                          // 정한 자리에서 두께 방향이 twist.B 가 되게 (앞뒤로 서서히 비틂)
    const k = clamp(Math.round(twist.s / d), 0, n - 1), i0 = clamp(Math.round(twist.s0 / d), 0, n - 1), tk = V(T[k * 3], T[k * 3 + 1], T[k * 3 + 2]), bk = V(B[k * 3], B[k * 3 + 1], B[k * 3 + 2]);
    const bt = twist.B.clone().addScaledVector(tk, -twist.B.dot(tk)).normalize(), th = Math.atan2(bk.clone().cross(bt).dot(tk), bk.dot(bt)), q = new THREE.Quaternion(), a = V(0, 0, 0), b = V(0, 0, 0), t = V(0, 0, 0);
    for (let i = i0; i < n; i++) { const w = i >= k ? 1 : ss(0, 1, (i - i0) / Math.max(1, k - i0)); t.set(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); q.setFromAxisAngle(t, th * w);
      a.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(q); b.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]).applyQuaternion(q);
      N[i * 3] = a.x; N[i * 3 + 1] = a.y; N[i * 3 + 2] = a.z; B[i * 3] = b.x; B[i * 3 + 1] = b.y; B[i * 3 + 2] = b.z; }
  }
  const at = (s) => { const i = clamp(Math.round(s / d), 0, n - 1); return V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); };
  return { n, L, ds: d, tex: packTex(P, N, B, n), at };
}
// 고리를 laps 번 도는 길 + (있으면) 빠져나가는 길 tail (첫 점 = 고리 시작점). 끝(Bend)에서 거꾸로 틀을 정하고, 고리는 그 틀에서 시작해 한 바퀴 뒤 같아지게 비틂.
function loopPath(curve, laps, tailPts, Bend) {
  const Lp = curve.getLength(), nL = Math.max(80, Math.round(Lp / 0.02)), ds = Lp / nL, loop = [];
  for (let k = 0; k < nL; k++) loop.push(curve.getPointAt(k / nL));
  const tl = tailPts && tailPts.length > 1 ? resampleAt(tailPts, ds) : { pts: [loop[0].clone(), loop[0].clone().add(curve.getTangentAt(0).multiplyScalar(ds))], L: ds };
  const n = laps * nL + tl.pts.length, P = new Float32Array(n * 3);
  for (let l = 0; l < laps; l++) for (let k = 0; k < nL; k++) { const p = loop[k], i = l * nL + k; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; }
  tl.pts.forEach((p, j) => { const i = laps * nL + j; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; });
  const T = tangents(P, n), N = new Float32Array(n * 3), B = new Float32Array(n * 3), ts = laps * nL;
  transport(T, N, B, n - 1, ts, Bend);                                  // 빠져나가는 길 · 글자 획: 끝에서 거꾸로
  // 고리 한 바퀴 (laps-1 번째 바퀴 자리에 계산해 두고 모든 바퀴에 복사): 시작 틀 = 빠져나가는 길의 첫 틀
  const B0 = V(B[ts * 3], B[ts * 3 + 1], B[ts * 3 + 2]), Ln = new Float32Array((nL + 1) * 3), LB = new Float32Array((nL + 1) * 3), LT = new Float32Array((nL + 1) * 3);
  for (let k = 0; k <= nL; k++) { const i = (laps - 1) * nL + k; LT[k * 3] = T[i * 3]; LT[k * 3 + 1] = T[i * 3 + 1]; LT[k * 3 + 2] = T[i * 3 + 2]; }
  transport(LT, Ln, LB, 0, nL, B0);
  const t0 = V(LT[0], LT[1], LT[2]), be = V(LB[nL * 3], LB[nL * 3 + 1], LB[nL * 3 + 2]), al = Math.atan2(be.clone().cross(B0).dot(t0), be.dot(B0));
  const q = new THREE.Quaternion(), tv = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0);
  for (let k = 0; k < nL; k++) { tv.set(LT[k * 3], LT[k * 3 + 1], LT[k * 3 + 2]); q.setFromAxisAngle(tv, al * k / nL);
    a.set(Ln[k * 3], Ln[k * 3 + 1], Ln[k * 3 + 2]).applyQuaternion(q); b.set(LB[k * 3], LB[k * 3 + 1], LB[k * 3 + 2]).applyQuaternion(q);
    for (let l = 0; l < laps; l++) { const i = l * nL + k; N[i * 3] = a.x; N[i * 3 + 1] = a.y; N[i * 3 + 2] = a.z; B[i * 3] = b.x; B[i * 3 + 1] = b.y; B[i * 3 + 2] = b.z; } }
  return { n, L: laps * Lp + tl.L, ds, tex: packTex(P, N, B, n), Lp, tailStart: laps * Lp };
}
class Ribbon {
  constructor(tpl, path, { w, t, face, rim, arrow = 0 }) {
    this.path = path; this.L = path.L;
    const u = this.u = { uPath: { value: path.tex }, uN: { value: path.n }, uDs: { value: path.ds }, uHead: { value: 0 }, uTail: { value: 0 },
      uW: { value: w }, uT: { value: t }, uArrow: { value: arrow }, uFace: { value: C(face) }, uRim: { value: C(rim) } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0, envMapIntensity: 0.6 });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + RB_COMMON)
        .replace("#include <beginnormal_vertex>", "vec3 rbP, rbN; rbEval( rbP, rbN ); vec3 objectNormal = rbN;").replace("#include <begin_vertex>", "vec3 transformed = rbP;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uFace; uniform vec3 uRim; varying float vFace;")
        .replace("#include <color_fragment>", "diffuseColor.rgb = mix( uRim, uFace, step( 0.5, vFace ) );"); };
    m.customProgramCacheKey = () => "op-rb1";
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + RB_COMMON).replace("#include <begin_vertex>", "vec3 rbP, rbN; rbEval( rbP, rbN ); vec3 transformed = rbP;"); };
    dm.customProgramCacheKey = () => "op-rbd1";
    this.mesh = new THREE.Mesh(tpl, m); this.mesh.customDepthMaterial = dm; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  set(tail, head) { head = clamp(head, 0, this.L); tail = clamp(Math.min(tail, head), 0, this.L); this.u.uTail.value = tail; this.u.uHead.value = head; this.mesh.visible = head - tail > 0.03; }
}
function fillet(poly, r, seg = 12) {                                    // 꺾인 선의 모서리를 둥글게
  if (poly.length < 3 || r <= 0) return poly.map((p) => p.clone());
  const out = [poly[0].clone()];
  for (let i = 1; i < poly.length - 1; i++) {
    const p1 = poly[i], a = poly[i - 1].clone().sub(p1), b = poly[i + 1].clone().sub(p1), la = a.length(), lb = b.length(); a.normalize(); b.normalize();
    const ang = Math.acos(clamp(a.dot(b), -1, 1)); if (ang > Math.PI - 1e-3 || ang < 1e-3) { out.push(p1.clone()); continue; }
    const tt = Math.min(r / Math.tan(ang / 2), la * 0.46, lb * 0.46), rr = tt * Math.tan(ang / 2);
    const q0 = p1.clone().addScaledVector(a, tt), bis = a.clone().add(b).normalize(), c = p1.clone().addScaledVector(bis, rr / Math.sin(ang / 2));
    const v0 = q0.clone().sub(c), v1 = p1.clone().addScaledVector(b, tt).sub(c), ax = v0.clone().cross(v1).normalize(), th = v0.angleTo(v1);
    for (let k = 0; k <= seg; k++) out.push(v0.clone().applyAxisAngle(ax, th * k / seg).add(c));
  }
  out.push(poly[poly.length - 1].clone()); return out;
}
const smooth = (pts, k = 30) => new THREE.CatmullRomCurve3(pts, false, "centripetal").getPoints(pts.length * k);
const plen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += pts[i].distanceTo(pts[i - 1]); return s; };

// 꺾인 선(꼭짓점마다 둥글리기 반지름 r · 그 꼭짓점으로 들어오는 선의 표시 f)을 둥글게 — 표시는 그대로 따라감
function filletTagged(W) {
  const out = [{ p: W[0].p.clone(), f: W[0].f }];
  for (let i = 1; i < W.length - 1; i++) {
    const p1 = W[i].p, r = W[i].r || 0, fin = W[i].f, farc = W[i].f && W[i + 1].f;
    const a = W[i - 1].p.clone().sub(p1), b = W[i + 1].p.clone().sub(p1), la = a.length(), lb = b.length();
    if (r <= 0 || la < 1e-6 || lb < 1e-6) { out.push({ p: p1.clone(), f: fin }); continue; }
    a.normalize(); b.normalize(); const ang = Math.acos(clamp(a.dot(b), -1, 1));
    if (ang > Math.PI - 0.02 || ang < 1e-3) { out.push({ p: p1.clone(), f: fin }); continue; }
    const tt = Math.min(r / Math.tan(ang / 2), la * 0.46, lb * 0.46), rr = tt * Math.tan(ang / 2);
    const q0 = p1.clone().addScaledVector(a, tt), bis = a.clone().add(b).normalize(), c = p1.clone().addScaledVector(bis, rr / Math.sin(ang / 2));
    const v0 = q0.clone().sub(c), v1 = p1.clone().addScaledVector(b, tt).sub(c), ax = v0.clone().cross(v1).normalize(), th = v0.angleTo(v1);
    out.push({ p: q0, f: fin });
    for (let k = 1; k <= 12; k++) out.push({ p: v0.clone().applyAxisAngle(ax, th * k / 12).add(c), f: farc });
  }
  const e = W[W.length - 1]; out.push({ p: e.p.clone(), f: e.f }); return out;
}
function resampleTagged(pts, tags, ds) {                               // 같은 간격 · 각 점의 표시 = 그 점이 놓인 선의 표시
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = cum[cum.length - 1], n = Math.max(2, Math.ceil(L / ds) + 1), out = [], tg = []; let j = 0;
  for (let i = 0; i < n; i++) { const s = Math.min(L, i * ds); while (j < pts.length - 2 && cum[j + 1] < s) j++; const u = sat((s - cum[j]) / ((cum[j + 1] - cum[j]) || 1e-9));
    out.push(pts[j].clone().lerp(pts[j + 1], u)); tg.push(!!tags[j + 1]); }
  return { pts: out, tags: tg, L };
}
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
// 글씨를 쓰는 한 화살표의 길: 고리 laps 바퀴 → 들어오는 길 → MAKES 한 붓(앞 획 · 숨은 뒷길 표시) → S 끝에서 땅 → 회색 길.
//   틀: S 끝에서 거꾸로 평행 이동한 뒤, 보이는 앞 획은 늘 얼굴(흰 면)이 앞(+Z)을 보게 비틂 — 비트는 일은 앞 획 뒤에 숨은 길에서 (사람 눈에 안 보이게).
//   S 끝 → 땅: 앞으로 평행 이동 후 길 위에서는 얼굴이 위(+Y)가 되게 서서히 비틂. 고리는 한 바퀴 뒤 같아지게 (홀로노미 보정).
function writerPath(curve, laps, parts) {
  const Lp = curve.getLength(), nL = Math.max(80, Math.round(Lp / 0.02)), ds = Lp / nL, loop = [];
  for (let k = 0; k < nL; k++) loop.push(curve.getPointAt(k / nL));
  const tp = [], tf = [];
  parts.approach.forEach((p) => { tp.push(p); tf.push(false); });
  parts.word.slice(1).forEach((w) => { tp.push(w.p); tf.push(w.f); });
  parts.exit.slice(1).forEach((p) => { tp.push(p); tf.push(false); });
  parts.road.slice(1).forEach((p) => { tp.push(p); tf.push(false); });
  const sW0 = plen(parts.approach), sWE = sW0 + plen(parts.word.map((w) => w.p)), sR = sWE + plen(parts.exit), sS0 = sW0 + parts.sS0;
  const tl = resampleTagged(tp, tf, ds), n = laps * nL + tl.pts.length, ts = laps * nL, P = new Float32Array(n * 3), FR = new Uint8Array(n);
  for (let l = 0; l < laps; l++) for (let k = 0; k < nL; k++) { const p = loop[k], i = l * nL + k; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; }
  tl.pts.forEach((p, j) => { const i = ts + j; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; FR[i] = tl.tags[j] ? 1 : 0; });
  const T = tangents(P, n), N = new Float32Array(n * 3), B = new Float32Array(n * 3);
  const iW0 = ts + Math.round(sW0 / ds), iE = Math.min(n - 1, ts + Math.round(sWE / ds)), iR = Math.min(n - 1, ts + Math.round(sR / ds));
  transport(T, N, B, iE, ts, V(0, 0, 1));
  // 앞 획: 얼굴이 +Z 를 보게 돌릴 각 th
  const th = new Float32Array(n), front = new Uint8Array(n), t = V(0, 0, 0), b = V(0, 0, 0), z = V(0, 0, 0);
  for (let i = iW0; i <= iE; i++) { if (!FR[i] || Math.abs(T[i * 3 + 2]) > 0.3) continue; front[i] = 1;
    t.set(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); b.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]); z.set(0, 0, 1).addScaledVector(t, -t.z).normalize();
    th[i] = Math.atan2(b.clone().cross(z).dot(t), b.dot(z)); }
  // 앞 획 사이(숨은 뒷길 · 이음)와 들어오는 길: 서서히 (숨은 곳에 무게)
  let prev = -1;
  for (let i = ts; i <= iE; i++) { if (!front[i]) continue;
    const a0 = prev < 0 ? ts : prev, thA = prev < 0 ? 0 : th[prev], d = wrapA(th[i] - thA);
    let tot = 0; const wts = [];
    for (let k = a0 + 1; k < i; k++) { const w = prev < 0 ? 1 : P[k * 3 + 2] < -0.15 ? 1 : 0.04; wts.push(w); tot += w; }
    let acc = 0; for (let k = a0 + 1, m = 0; k < i; k++, m++) { acc += wts[m]; th[k] = thA + d * ss(0, 1, acc / Math.max(tot, 1e-9)); }
    if (prev < 0) th[ts] = 0;
    th[i] = thA + d + wrapA(th[i] - (thA + d));                                          // 이어지게 (2π 건너뛰기 없이)
    prev = i; }
  for (let i = prev + 1; i <= iE; i++) th[i] = th[prev];
  const q = new THREE.Quaternion(), na = V(0, 0, 0), nb = V(0, 0, 0);
  const rot = (i, ang) => { if (!ang) return; t.set(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); q.setFromAxisAngle(t, ang);
    na.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(q); nb.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]).applyQuaternion(q);
    N[i * 3] = na.x; N[i * 3 + 1] = na.y; N[i * 3 + 2] = na.z; B[i * 3] = nb.x; B[i * 3 + 1] = nb.y; B[i * 3 + 2] = nb.z; };
  for (let i = ts; i <= iE; i++) rot(i, th[i]);
  // S 끝 → 땅 → 길
  transport(T, N, B, iE, n - 1, V(B[iE * 3], B[iE * 3 + 1], B[iE * 3 + 2]));
  { const k = iR, i0 = Math.min(k - 1, iE + Math.round(1.2 / ds)), tk = V(T[k * 3], T[k * 3 + 1], T[k * 3 + 2]), bk = V(B[k * 3], B[k * 3 + 1], B[k * 3 + 2]);
    const bt = V(0, 1, 0).addScaledVector(tk, -tk.y).normalize(), ang = Math.atan2(bk.clone().cross(bt).dot(tk), bk.dot(bt));
    for (let i = i0; i < n; i++) rot(i, ang * (i >= k ? 1 : ss(0, 1, (i - i0) / Math.max(1, k - i0)))); }
  // 고리 (홀로노미 보정)
  const B0 = V(B[ts * 3], B[ts * 3 + 1], B[ts * 3 + 2]), Ln = new Float32Array((nL + 1) * 3), LB = new Float32Array((nL + 1) * 3), LT = new Float32Array((nL + 1) * 3);
  for (let k = 0; k <= nL; k++) { const i = (laps - 1) * nL + k; LT[k * 3] = T[i * 3]; LT[k * 3 + 1] = T[i * 3 + 1]; LT[k * 3 + 2] = T[i * 3 + 2]; }
  transport(LT, Ln, LB, 0, nL, B0);
  const t0 = V(LT[0], LT[1], LT[2]), be = V(LB[nL * 3], LB[nL * 3 + 1], LB[nL * 3 + 2]), al = Math.atan2(be.clone().cross(B0).dot(t0), be.dot(B0));
  for (let k = 0; k < nL; k++) { t.set(LT[k * 3], LT[k * 3 + 1], LT[k * 3 + 2]); q.setFromAxisAngle(t, al * k / nL);
    na.set(Ln[k * 3], Ln[k * 3 + 1], Ln[k * 3 + 2]).applyQuaternion(q); nb.set(LB[k * 3], LB[k * 3 + 1], LB[k * 3 + 2]).applyQuaternion(q);
    for (let l = 0; l < laps; l++) { const i = l * nL + k; N[i * 3] = na.x; N[i * 3 + 1] = na.y; N[i * 3 + 2] = na.z; B[i * 3] = nb.x; B[i * 3 + 1] = nb.y; B[i * 3 + 2] = nb.z; } }
  const base = laps * Lp, L = base + tl.L;
  const fr = (s, out) => { const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f), u = f - i, g = (A, o) => o.set(A[i * 3] + (A[i * 3 + 3] - A[i * 3]) * u, A[i * 3 + 1] + (A[i * 3 + 4] - A[i * 3 + 1]) * u, A[i * 3 + 2] + (A[i * 3 + 5] - A[i * 3 + 2]) * u);
    g(P, out.p); g(T, out.t).normalize(); g(B, out.b).normalize(); return out; };
  return { n, L, ds, tex: packTex(P, N, B, n), Lp, tailStart: base, sWord0: base + sW0, sWordEnd: base + sWE, sRoad: base + sR, sS0: base + sS0,
    at: (s) => fr(s, { p: V(0, 0, 0), t: V(0, 0, 0), b: V(0, 0, 0) }).p, frame: fr };
}
// 한 길을 여러 조각(조각마다 칸 수가 다른 모양)으로 — 긴 길에서도 글자 부분은 촘촘하게
class Strand {
  constructor(tpls, path, opts, breaks) {
    this.path = path; this.L = path.L; this.breaks = breaks;
    this.pieces = tpls.map((tp) => new Ribbon(tp, path, opts));
  }
  set(tail, head, arrow) {
    this.pieces.forEach((r, i) => { const a = this.breaks[i], b = this.breaks[i + 1]; r.set(Math.max(tail, a), Math.min(head, b));
      r.u.uArrow.value = head > a && head <= b + 1e-6 ? arrow : 0; });
  }
}

// ── 글자 MAKES: 화살표 하나가 한 붓으로 (글자 단위 = 대문자 높이 1, z 는 세계 m) ──
const HS = 3.0, BASE_Y = 1.6, LW = 0.46, LT = 0.17, A_IDLE = 0.6;
const WORD_W = 4.22, WX0 = -WORD_W / 2 * HS;
const LP = (u, v, z = 0) => V(WX0 + u * HS, BASE_Y + v * HS, z);
function wordStroke() {
  const W = [], R1 = 0.09 * HS, R0 = 0.05 * HS, ZB = 0.12, OB = 0.36, OA = 0.52;
  const add = (u, v, z = 0, f = true, r = R1) => W.push({ p: LP(u, v, z), f, r });
  const addP = (p, f, r) => W.push({ p, f, r });
  const uturn = (t, o) => { const p = W[W.length - 1].p, c = p.clone().addScaledVector(o, 0.5), rr = o.length() / 2, tn = t.clone().normalize();
    for (let k = 1; k <= 12; k++) { const a = Math.PI * k / 12; addP(c.clone().addScaledVector(o, -0.5 * Math.cos(a)).addScaledVector(tn, rr * Math.sin(a)), false, 0); } };
  const dir = (u0, v0, u1, v1) => V((u1 - u0) * HS, (v1 - v0) * HS, 0);
  // M
  add(0, 0, 0, true, 0); add(0, 1); add(0.43, 0.4); add(0.86, 1); add(0.86, 0, 0, true, R0);
  // M → A (밑에서 이어짐) · A
  add(1.08, 0, 0, true, R0); add(1.47, 1); add(1.86, 0, 0, true, R0);
  // A: 오른발에서 접혀 오른다리 뒤로 숨어 가로획 높이까지 올라, 두 다리 뒤를 지나는 가로획(왼쪽으로 — 다리 사이에서만 보임),
  //    왼다리 뒤에서 접혀 가로획 뒤로 더 깊이 숨어 돌아와 오른다리 뒤로 내려간 뒤, 바닥선을 따라 K 기둥 아래로 (예전엔 가로획이 다리 밖으로 삐져나오고 A · K 사이에 비스듬한 이음이 보였음)
  W[W.length - 1].r = 0;
  uturn(dir(1.47, 1, 1.86, 0), V(0, 0, -0.25));
  add(1.72, 0.36, -0.25, false, 0.1); add(1.26, 0.36, -0.25, true, 0);
  uturn(V(-1, 0, 0), V(0, 0, -0.36));
  add(1.74, 0.36, -0.61, false, 0.1); add(1.8, 0.12, -0.61, false, 0.1); add(1.98, 0.08, -0.4, false, 0.1); add(2.06, 0.01, -0.12, false, 0.08);
  // K: 기둥 아래에서 위로, 꼭대기에서 접혀 기둥 뒤로 내려와 위팔
  add(2.1, 0, 0, true, R0); add(2.1, 1, 0, true, 0);
  uturn(V(0, 1, 0), V(0, 0, -OB));
  add(2.1, 0.52, -OB, false, 0.12); add(2.14, 0.45, -0.18, false, 0.12); add(2.2, 0.47, 0, true, 0.1); add(2.74, 1, 0, true, 0);
  uturn(dir(2.2, 0.47, 2.74, 1), V(0, 0, -OB));
  add(2.2, 0.47, -OB, false, 0.12); add(2.21, 0.41, -0.16, false, 0.1); add(2.26, 0.4, 0, true, 0.1); add(2.74, 0, 0, true, R0);
  // K → E · E: 기둥 위로, 윗획, 접혀 뒤로 돌아와 기둥 뒤로 내려와 가운데 획, 다시 접혀 돌아와 아래까지, 앞으로 나와 아랫획
  add(2.96, 0, 0, true, R0); add(2.96, 1); add(3.56, 1, 0, true, 0);
  uturn(V(1, 0, 0), V(0, 0, -OB));
  add(2.96, 1, -OB, false, 0.15); add(2.96, 0.5, -OB, false, 0.12); add(3.04, 0.5, -0.14, false, 0.1); add(3.12, 0.5, 0, true, 0.05); add(3.43, 0.5, 0, true, 0);
  uturn(V(1, 0, 0), V(0, 0, -OB));
  add(2.96, 0.5, -OB, false, 0.15); add(2.96, 0.03, -OB, false, 0.12); add(3.06, 0.0, 0.04, false, 0.1); add(3.5, 0, 0.1, true, 0);
  // E → s: 아랫획이 s 의 왼쪽 끝으로 이어져 s 를 따라 위로 (s 끝 = 오른쪽 위, 화살 머리)
  //   (2026-12-16 사용자: MAKE 가 먼저 · s 는 소문자로 조금 뒤에) s = 소문자 높이(대문자의 SX), 화살표는 E 끝에서 한 번 멈췄다가 이어 씀
  const SX = 0.68, SW = 0.76, low = ([u, v, z], i) => (i < 1 ? [u, v, z] : [3.86 + (u - 3.86) * SW, v * SX, z]);
  const sPts = [[3.5, 0, 0.1], [3.62, 0, 0.07], [3.74, 0, 0.03], [3.86, 0, 0], [4.0, 0, 0], [4.14, 0, 0], [4.33, 0.08, 0], [4.38, 0.26, 0], [4.3, 0.43, 0], [4.08, 0.52, 0],
    [3.86, 0.61, 0], [3.8, 0.78, 0], [3.88, 0.94, 0], [4.06, 1.0, 0], [4.26, 1.0, 0], [4.46, 1.0, 0]].map(low).map(([u, v, zz]) => LP(u, v, zz));
  const sm = smooth(sPts, 22); let sS0 = 0;
  const pre = filletTagged(W), sIdx = pre.length;
  sm.slice(1).forEach((p) => pre.push({ p, f: true }));
  // s 의 왼쪽 끝 = (3.86, 0.06) 자리까지의 길이
  const sE = plen(pre.slice(0, sIdx).map((w) => w.p));                     // E 아랫획 끝까지의 길이 = 여기서 멈추면 MAKE
  { const target = LP(...low([3.86, 0, 0], 1)); let best = 1e9, bi = sIdx; for (let i = sIdx; i < pre.length; i++) { const d = pre[i].p.distanceTo(target); if (d < best) { best = d; bi = i; } }
    sS0 = plen(pre.slice(0, bi + 1).map((w) => w.p)); }
  return { word: pre, sS0, sE, sEnd: sm[sm.length - 1].clone(), sT: sm[sm.length - 1].clone().sub(sm[sm.length - 4]).normalize() };
}

export async function createOpening(canvas, init, emit) {
  const cfg = init.cfg || {}, R = rng(cfg.seed || 20261130);
  let W = init.w, H = init.h, DPR = init.dpr || 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), BG = C(PAL.bg);
  scene.background = BG.clone(); scene.fog = new THREE.Fog(BG.clone(), 34, 95);
  const cam = new THREE.PerspectiveCamera(36, W / H, 0.05, 700);
  const hemi = new THREE.HemisphereLight(0xfff8ee, 0xc9c6bf, 0.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2e2, 1.9); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 150 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const SUN = V(-0.55, 1.0, 0.62).normalize();
  { // 은은한 반사용 환경 (밝은 방 · 소프트박스)
    const s = new THREE.Scene(), g = new THREE.SphereGeometry(50, 32, 16), p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { const c = new THREE.Color().lerpColors(C(0xd6d3cc), C(0xfffbf4), ss(-0.6, 0.9, p.getY(i) / 50)); col.push(c.r, c.g, c.b); }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    for (const [x, y, z, w, h, e] of [[-18, 30, 12, 26, 14, 4.5], [26, 18, -14, 18, 10, 2.2], [0, 10, 32, 30, 8, 1.4]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(e, e, e * 0.96), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.03).texture; pm.dispose();
  }
  // 바닥: 밝은 판 + 옅은 도면 모눈 (1m · 5m — 회색 길이 나타나면 흐려짐)
  const gridU = { uGridC: { value: C(PAL.grid) }, uGridA: { value: 1 } };
  const groundMat = new THREE.MeshStandardMaterial({ color: PAL.ground, roughness: 1 });
  groundMat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, gridU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGp = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vGp; uniform vec3 uGridC; uniform float uGridA;
      float gridL( vec2 p, float s, float w ) { vec2 q = p / s, fw = fwidth( q ), d = abs( fract( q + 0.5 ) - 0.5 ), hw = vec2( 0.5 * w / s );
        vec2 l = ( 1.0 - smoothstep( hw, hw + fw * 1.2, d ) ) * min( vec2( 1.0 ), ( w / s ) / max( fw, 1e-5 ) * 1.6 ); return max( l.x, l.y ); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      float gf = 1.0 - smoothstep( 0.035, 0.11, max( fwidth( vGp ).x, fwidth( vGp ).y ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, uGridC, uGridA * ( gridL( vGp, 1.0, 0.014 ) * 0.13 * gf + gridL( vGp, 5.0, 0.03 ) * 0.2 ) );`); };
  groundMat.customProgramCacheKey = () => "op3-ground-grid";
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), groundMat); ground.receiveShadow = true; scene.add(ground);

  // ── 리본 ──
  const tpl = ribbonTemplate(1500), tplW = ribbonTemplate(3200), col = (k) => PAL[k] ?? k;
  const loopCurve = (cx, cy, cz, rx, ry, rz, tilt) => {                // 한 점 둘레의 닫힌 고리 (점 5 ~ 6개, 기울기 · 들쭉날쭉)
    const k = 5 + Math.floor(R() * 2), pts = [], a0 = R() * Math.PI * 2;
    for (let i = 0; i < k; i++) { const a = a0 + (i / k) * Math.PI * 2 + (R() - 0.5) * 0.5, f = 0.7 + R() * 0.55;
      const x = Math.cos(a) * rx * f, y = Math.sin(a) * ry * f, z = (Math.sin(a * 2 + tilt) * 0.5 + (R() - 0.5)) * rz;
      pts.push(V(cx + x, Math.max(0.75, cy + y), cz + z)); }
    return new THREE.CatmullRomCurve3(pts, true, "centripetal");
  };
  // ① 글씨를 쓰는 화살표 하나: 고리 → MAKES 한 붓 (s 끝에서 멈춤)
  const ws = wordStroke();
  const wCurve = loopCurve(-1.2, 3.5, 2.2, 4.6, 2.2, 2.2, R() * 6), P0 = wCurve.getPointAt(0), D0 = wCurve.getTangentAt(0), M0 = ws.word[0].p;
  const approach = smooth([P0, P0.clone().addScaledVector(D0, 2.4), P0.clone().lerp(M0, 0.5).add(V(-1.5, 1.2, 1.2)), M0.clone().add(V(-1.4, -0.9, 1.6)), M0.clone().add(V(-0.25, -0.7, 0.35)), M0.clone()], 30);
  const exit = [ws.sEnd, ws.sEnd.clone().addScaledVector(ws.sT, 0.6)], road = [exit[1]];
  const wp = writerPath(wCurve, 3, { approach, word: ws.word, exit, road, sS0: ws.sS0 });
  const writer = new Strand([tplW], wp, { w: LW, t: LT, face: PAL.red, rim: PAL.graphite, arrow: A_IDLE }, [0, wp.L]);
  writer.pieces.forEach((r) => scene.add(r.mesh));
  writer.v = 6.5; writer.win = Math.min(wp.Lp * 0.55, 9); writer.off = 37; writer.tailEnd = wp.sWord0 - 0.15;
  // ② 다른 화살표 17개: 섞여 돌다가 트리거 때 경로를 그리며 자리 잡음 (acko 처럼 지나온 길이 남음) — 글자는 비켜서
  const lane = (kind) => {                                               // 남는 경로 (화면 밖 → 화면 밖, 또는 화면 안에서 위로 솟는 화살) — 굽이 · 고리
    const d = R() < 0.5 ? 1 : -1, pts = [], i0 = R() * 6;
    if (kind === "front") { const z = 1.9 + R() * 2.2, y0 = 0.55 + R() * 0.3; for (let k = 0; k <= 11; k++) pts.push(V(-46 * d + k * 8.4 * d + (R() - 0.5) * 4, y0 + (R() - 0.5) * 0.35, z + Math.sin(k * 1.7 + i0) * 1.1));
      if (R() < 0.6) { const k = 5, c = pts[k].clone(), r = 0.7 + R() * 0.5, lp = []; for (let q = 1; q <= 7; q++) { const a = (q / 7) * Math.PI * 2 - Math.PI / 2; lp.push(c.clone().add(V(Math.cos(a) * r * d, 0.15 + Math.sin(a) * 0.12, Math.sin(a) * r + r))); } pts.splice(k + 1, 0, ...lp); } }
    else if (kind === "high") { const z = -4 - R() * 7, y0 = 6.2 + R() * 2.2; for (let k = 0; k <= 11; k++) pts.push(V(-46 * d + k * 8.4 * d + (R() - 0.5) * 4, y0 + Math.sin(k * 1.3 + i0) * 1.1, z + (R() - 0.5) * 2.4));
      if (R() < 0.5) { const k = 6, c = pts[k].clone(), r = 0.9 + R() * 0.6, lp = []; for (let q = 1; q <= 7; q++) { const a = (q / 7) * Math.PI * 2 - Math.PI / 2; lp.push(c.clone().add(V(Math.cos(a) * r * d, Math.sin(a) * r + r, 0.3 * Math.sin(a)))); } pts.splice(k + 1, 0, ...lp); } }
    else if (kind === "left") { const x = -9 - R() * 6, z = -2 - R() * 6; pts.push(V(x, 14, z), V(x + (R() - 0.5), 6, z), V(x + 1.2, 1.4, z + 0.8), V(x - 8, 0.9, z + 1.4), V(x - 30, 0.9, z + 1.0)); }
    else if (kind === "drop") { const x = -5.5 + R() * 3.5, z = -6 - R() * 3; pts.push(V(x, 15, z), V(x + (R() - 0.5) * 1.5, 7, z), V(x - 0.5, 1.6, z + 0.6), V(x - 3, 0.8, z + 1.2), V(x - 12, 0.8, z + 0.2), V(x - 40, 1.0, z - 2)); }
    else { const x = 9.5 + R() * 6, z = -2.5 - R() * 5; pts.push(V(x + 26, 0.9, z), V(x + 6, 0.9, z + 0.6), V(x, 1.3, z), V(x + (R() - 0.5), 4 + R() * 2.5, z)); }
    return pts;
  };
  const KINDS = ["front", "front", "front", "high", "high", "high", "left", "drop", "right", "right", "drop", "front", "high", "left", "right", "front", "high"];
  const COLS = [["slate", 0.56, 0.2], ["charcoal", 0.46, 0.2], ["teal", 0.42, 0.18], ["ochre", 0.36, 0.16], ["red", 0.32, 0.16], ["navy", 0.44, 0.18], ["sky", 0.38, 0.16],
    [["face", "graphite"], 0.5, 0.17], [["red", "crimson"], 0.46, 0.17], ["steel", 0.4, 0.18], [["face", "slate"], 0.44, 0.17], ["teal", 0.34, 0.16], ["charcoal", 0.38, 0.18],
    [["face", "red"], 0.42, 0.17], ["slate", 0.4, 0.18], [["face", "graphite"], 0.4, 0.17], ["ochre", 0.3, 0.14]];
  const bgRb = [];
  KINDS.forEach((kind, i) => {
    const [c, w, t] = COLS[i];
    const curve = loopCurve((R() - 0.5) * 22, 1.6 + R() * 5, -6 + R() * 10, 3 + R() * 4, 1.4 + R() * 2.2, 2.6, R() * 6);
    const P0 = curve.getPointAt(0), D0 = curve.getTangentAt(0), ln = lane(kind), conn = smooth([P0, P0.clone().addScaledVector(D0, 3), P0.clone().lerp(ln[0], 0.5).add(V(0, 1.5, 0)), ln[0]], 26);
    const tail = conn.concat(smooth(ln, 30).slice(1));
    const path = loopPath(curve, 3, tail, V(0, 1, 0.2));
    const [face, rim] = Array.isArray(c) ? c.map(col) : [col(c), col(c)];
    const rb = new Ribbon(tpl, path, { w, t, face, rim, arrow: A_IDLE * (0.7 + 0.5 * w) });
    rb.v = 6 + R() * 3; rb.win = Math.min(path.Lp * 0.55, 6 + R() * 7); rb.off = R() * 100; rb.stagger = 0.15 + R() * 1.6; rb.rest = path.tailStart + plen(conn);
    bgRb.push(rb); scene.add(rb.mesh);
  });

  // 마지막 화면: 톤 · 흑백 · 입자 · 가장자리 + 브라운관 화면 틀(uMask: 화면 밖 어둠 · 화면 안 유리 그늘 — 영화 film.js 의 .fm-tv · .fm-hole · .fm-glass · .fm-shots::after · .fm-scan 평균 · .fm-grain 을 흉내,
  //   화면 자리 = 좌우 6.5vw · 위아래 6vh 안쪽 · 모서리 4.2vw / 7.5vh — film.js CSS 와 같게 고칠 것)
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const pu = { tC: { value: rt.texture }, uBW: { value: 0 }, uGrain: { value: 0.022 }, uTime: { value: 0 }, uFade: { value: 0 }, uVig: { value: 0.3 }, uRes: { value: new THREE.Vector2(4, 4) },
    uCss: { value: new THREE.Vector2(W, H) }, uMask: { value: 0 } };
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: pu, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
    fragmentShader: `uniform sampler2D tC; uniform float uBW, uGrain, uTime, uFade, uVig, uMask; uniform vec2 uRes, uCss; varying vec2 vUv;
      vec3 soft( vec3 x ) { return mix( x, 0.78 + 0.22 * ( 1.0 - exp( -( x - 0.78 ) / 0.22 ) ), step( 0.78, x ) ); }
      vec3 srgb( vec3 c ) { c = clamp( c, 0.0, 1.0 ); return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
      float hash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
      float sdTV( vec2 pc ) { vec2 c = uCss * 0.5, h = vec2( 0.435 * uCss.x, 0.44 * uCss.y ); float rx = 0.042 * uCss.x, ry = 0.075 * uCss.y;
        vec2 q = abs( pc - c ); q.y *= rx / ry; h.y *= rx / ry; vec2 d = q - ( h - rx ); return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ) - rx; }
      float phi( float x ) { return smoothstep( -2.2, 2.2, x ); }
      void main() { vec3 c = srgb( soft( texture2D( tC, vUv ).rgb ) );
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = mix( c, clamp( vec3( ( l - 0.5 ) * 1.32 + 0.5 ) * 1.02, 0.0, 1.0 ), uBW );   // 영화 화면의 CSS 필터 grayscale contrast(1.32) brightness(1.02)
        c += ( hash( vUv * uRes + fract( uTime * 13.7 ) * 517.0 ) - 0.5 ) * uGrain;
        vec2 q = vUv - 0.5; c *= 1.0 - uVig * dot( q, q ) * 1.3;
        if ( uMask > 0.0 ) {
          vec2 pc = vec2( vUv.x, 1.0 - vUv.y ) * uCss, tvL = vec2( 0.065, 0.06 ) * uCss, tvS = vec2( 0.87, 0.88 ) * uCss, tp = ( pc - tvL ) / tvS;
          float sd = sdTV( pc ), vw = uCss.x * 0.01, din = -sd, inI = 1.0 - smoothstep( -1.0, 1.0, sd ); vec3 ci = c;
          ci *= 1.0 - 0.62 * clamp( ( tp.y - 0.66 ) / 0.34, 0.0, 1.0 );
          ci *= 1.0 - 0.55 * clamp( ( length( ( tp - 0.5 ) / 0.7071 ) - 0.55 ) / 0.45, 0.0, 1.0 );
          float a = 0.075 * clamp( 1.0 - length( ( tp - vec2( 0.3, 0.18 ) ) / vec2( 0.7, 0.55 ) ) / 0.6, 0.0, 1.0 ); ci += ( 1.0 - ci ) * a;
          ci *= 1.0 - 0.34 / 3.0;
          ci *= ( 1.0 - 0.9 * ( 1.0 - phi( ( din - 1.2 * vw ) / ( 2.5 * vw ) ) ) ) * ( 1.0 - 0.8 * ( 1.0 - phi( din / ( 0.6 * vw ) ) ) );
          float gn = ( 96.0 + 130.0 * hash( floor( vUv * vec2( 320.0, 180.0 ) ) + floor( uTime * 14.0 ) * 7.31 ) ) / 255.0;
          ci = 1.0 - ( 1.0 - ci ) * ( 1.0 - 0.2 * gn );
          c = mix( c, mix( vec3( 3.0, 3.0, 4.0 ) / 255.0, ci, inI ), uMask );
        }
        gl_FragColor = vec4( c * uFade, 1.0 ); }` }));
  post.frustumCulled = false; const postScene = new THREE.Scene(); postScene.add(post); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const resize = (w, h, dpr) => { W = w; H = h; DPR = dpr || DPR; renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
    const v = new THREE.Vector2(); renderer.getDrawingBufferSize(v); rt.setSize(v.x, v.y); pu.uRes.value.copy(v); pu.uCss.value.set(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); };
  resize(W, H, DPR);

  // ── 시간표: 기다림(고리) → 트리거 → 쓰기(F_DUR) → 머묾(HOLD) → 천천히 다가가며 흑백 · 브라운관 화면 틀(TV_DUR) → 'cut' (영화가 같은 틀 안에서 겹쳐 떠오름) ──
  const F_DUR = 5.4, HOLD = 1.1, TV_DUR = 2.6;
  const PAUSE = 0.95, S_DUR = 1.35, sMake = wp.sWord0 + ws.sE;            // MAKE 로 읽히는 쉼 → 소문자 s 를 쓰는 초
  const camIdle = (T, amp) => [V(1.0 + Math.sin(T * 0.13) * 2.6 * amp, 4.8 + Math.sin(T * 0.09) * 0.7 * amp, 16.8 + Math.sin(T * 0.07) * 1.2 * amp),
    V(0.2 + Math.sin(T * 0.13) * 0.6 * amp, 3.05 + Math.sin(T * 0.11) * 0.3 * amp, 0)];
  const HOLD_E = V(1.0, 4.8, 16.8), HOLD_T = V(0.2, 3.05, 0), MAKE_E = V(-0.5, 4.5, 15.0), MAKE_T = V(-1.05, 3.05, 0), UP = V(0, 1, 0);
  let T = 0, Tt = null, T_FORM = Infinity, Tr = null, formed = false, cut = false, follow = null;
  const idleHT = (o, T) => { const h = o.path.Lp + o.win + ((T * o.v + o.off) % o.path.Lp); return [h - o.win, h]; };
  function update(dt) {
    pu.uFade.value = ss(0.05, 1.0, T); pu.uTime.value = T;
    // 다른 화살표: 고리 → (트리거) 지나온 길이 남는 경로로
    for (const rb of bgRb) {
      const t0 = Tt == null ? null : Tt + rb.stagger;
      if (t0 == null || T < t0) { const [ta, he] = idleHT(rb, T); rb.set(ta, he); continue; }
      if (!rb.from) { const [ta, he] = idleHT(rb, t0); rb.from = { ta, he }; }
      const u = (T - t0) / 4.6, a = rb.v * 4.6; rb.set(rb.from.ta + herm(u, a, rb.rest - rb.from.ta), rb.from.he + herm(u, a, rb.L - rb.from.he));
    }
    // 글씨 화살표
    let head;
    if (Tt == null) { const [ta, he] = idleHT(writer, T); head = he; writer.set(ta, he, A_IDLE); }
    else if (Tr == null) { if (!writer.from) { const [ta, he] = idleHT(writer, Tt); writer.from = { ta, he }; }
      const u = (T - Tt) / F_DUR, a = writer.v * F_DUR; head = writer.from.he + herm(Math.min(1, u), a, sMake - writer.from.he) + (wp.sWordEnd - sMake) * ss(0, 1, (T - Tt - F_DUR - PAUSE) / S_DUR);
      writer.set(writer.from.ta + herm(Math.min(1, u), a, writer.tailEnd - writer.from.ta), head, A_IDLE); }
    else { head = wp.sWordEnd; writer.set(writer.tailEnd, head, A_IDLE); }
    if (Tt != null && !formed && T >= T_FORM) { formed = true; emit("formed"); }
    if (formed && Tr == null && T >= T_FORM + HOLD) Tr = T;
    // 카메라
    let eye, tgt, up = UP, fov = 36;
    if (Tt == null) { [eye, tgt] = camIdle(T, 1); }
    else if (Tr == null) {                                              // 쓰는 화살표 머리를 따라가다 물러나 단어 전체로
      const u = (T - Tt) / F_DUR, hp = wp.at(head);
      if (!follow) follow = camIdle(Tt, 1)[1].clone();
      follow.lerp(hp, 1 - Math.exp(-dt * 2.2));
      const kS = ss(F_DUR + PAUSE - 0.35, F_DUR + PAUSE + S_DUR + 0.15, T - Tt), hE = MAKE_E.clone().lerp(HOLD_E, kS), hT = MAKE_T.clone().lerp(HOLD_T, kS);   // MAKE 가 가운데 → s 가 붙으며 단어 전체로 물러남
      const k0 = ss(0, 1.3, T - Tt), kE = ss(0.62, 1.0, u), [ie, it] = camIdle(T, 1 - k0);
      const ft = follow.clone().lerp(hT, kE), off = V(1.6, 1.9, 8.8).lerp(hE.sub(hT), kE);
      tgt = it.lerp(ft, k0); eye = ie.lerp(ft.clone().add(off), k0);
    } else {                                                            // MAKES 그대로 — 아주 천천히 다가가며 흑백 · 잡티 → 둘레가 어두워져 브라운관 화면 틀 → 'cut'
      const d = T - Tr, k = ss(0, 1, d / (TV_DUR + 3));                  // 'cut' 뒤에도 (겹쳐 사라지는 동안) 같은 빠르기로 계속 다가감
      eye = HOLD_E.clone().lerp(HOLD_T, 0.16 * k); tgt = HOLD_T.clone();
      const bw = ss(0.1, 1.5, d); pu.uBW.value = bw; pu.uGrain.value = 0.022 + 0.04 * bw; pu.uVig.value = 0.3 * (1 - ss(0.4, 2.0, d));
      pu.uMask.value = ss(0.5, 2.3, d);
      if (!cut && d >= TV_DUR) { cut = true; emit("cut"); }
    }
    cam.position.copy(eye); cam.up.copy(up); cam.lookAt(tgt); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    sun.target.position.set(0, 0, -1); sun.position.copy(sun.target.position).addScaledVector(SUN, 70);
  }
  // ── 돌리기 ──
  const raf = globalThis.requestAnimationFrame ? (f) => globalThis.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
  let running = true, last = 0, sent = false, ft = [], lastStat = 0;
  const frame = (now) => {
    if (!running) return; raf(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; if (last) ft.push(now - last); last = now;
    T += dt; update(dt);
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    if (!sent) { sent = true; emit("ready", { ribbons: bgRb.length + 1, word: +(wp.sWordEnd - wp.sWord0).toFixed(1) }); }
    if (now - lastStat > 2000 && ft.length > 10) { lastStat = now; const s = ft.slice().sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length;
      emit("stats", { T: +T.toFixed(1), fps: +(1000 / avg).toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1) }); ft = []; }
  };
  raf(frame);
  return {
    resize,
    go() { if (Tt != null) return; Tt = T; T_FORM = Tt + F_DUR + PAUSE + S_DUR + 0.2; },
    stop() { running = false; try { renderer.dispose(); renderer.forceContextLoss?.(); } catch { /* */ } },
    get state() { return { T, Tt, formed, Tr, cut, sWordEnd: wp.sWordEnd, mask: pu.uMask.value }; },
  };
}
