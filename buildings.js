// 발표 화면 — 주변 건물을 실제 마을 공간처럼 다시 짓기.
//   사이트의 '3D_ps_건물'은 대부분 바닥 사각형을 올린 상자(701개, 높이 중간값 4m — 바닷가 낮은 마을).
//   상자마다: 벽(기초 1.6m 땅속까지) + 층 · 창 · 문(도로 · 보도 쪽 긴 벽) + 지붕
//     작은 공간 = 박공 · 모임 골강판 지붕(파랑 · 청록 · 빨강 · 초록 · 회색) · 처마 0.35m
//     큰 공간 · 3층 이상 = 평지붕 + 난간벽 · 초록 방수 칠 · 옥상 물탱크 · 계단실
//   상자가 아닌 것(꺾인 · 층진 건물)은 모양 그대로 두고 같은 외벽 재질(월드 좌표 창 줄)로.
//   재질 = Poly Haven 사진 질감 배열(벽돌 · 흰 미장 · 베이지 미장 · 타일 · 골강판 · 콘크리트) + 창 · 문 · 창틀은 셰이더로.
import * as THREE from "three";
import { shareUniforms } from "./env.js";
import { NOISE_GLSL } from "./materials.js";

export const BUILDING_IDS = ["red_brick_03", "white_plaster_02", "beige_wall_001", "concrete_tile_facade", "corrugated_iron_02", "brushed_concrete"];
// 지붕: 파란 골강판이 가장 흔함 (남부관광로 창고 · 주택 — 카카오 로드뷰 2025-01) + 청록 · 주황 · 초록 · 회색
const ROOF_COLORS = [[0.6, 0.2, 0.11], [0.52, 0.19, 0.13], [0.66, 0.3, 0.14], [0.19, 0.2, 0.22], [0.09, 0.36, 0.38], /* (주황 · 붉은 기와 · 짙은 회색 · 청록 — 로드뷰) */ [0.13, 0.3, 0.56], [0.15, 0.34, 0.6], [0.1, 0.38, 0.4], [0.62, 0.3, 0.12], [0.16, 0.34, 0.18], [0.4, 0.41, 0.42], [0.13, 0.28, 0.52]];
const TINTS = { 1: [[1, 1, 0.98], [1, 1, 1], [1, 0.95, 0.8], [0.78, 0.9, 1], [0.8, 0.95, 0.84], [1, 0.8, 0.78], [1, 0.9, 0.68], [0.97, 0.94, 0.88], [1, 0.97, 0.92], [0.9, 0.9, 0.87]], /* 흰 · 미색 · 하늘 · 민트 · 분홍 · 노랑 칠 — 2026-12-09 로드뷰대로 더 또렷하게 */ 2: [[1, 1, 1], [1, 0.95, 0.84], [1, 0.9, 0.78]], 0: [[1, 0.86, 0.78], [0.95, 0.78, 0.7], [1.05, 0.82, 0.7]], 3: [[1, 1, 1], [0.94, 0.96, 1.0]] };
// 아파트 (5층 이상 · 넓은 상자): 크림 · 살구 · 미색 칠 (2026-11-28 카카오 로드뷰 — 남부관광로 보성더헤븐 아파트)
const APT_TINTS = [[1.0, 0.88, 0.72], [1.0, 0.86, 0.74], [1.0, 0.91, 0.8], [1.0, 0.85, 0.68]];
const TANK_COLORS = [[0.25, 0.5, 0.72], [0.3, 0.55, 0.38], [0.88, 0.88, 0.86], [0.85, 0.7, 0.25]];

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 삼각형들 → 이어진 덩어리 (꼭짓점 1cm 로 묶어 합집합)
function components(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, nt = p.count / 3;
  const key = new Map(), vid = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 100)},${Math.round(p.getY(i) * 100)},${Math.round(p.getZ(i) * 100)}`;
    let v = key.get(k); if (v === undefined) { v = key.size; key.set(k, v); } vid[i] = v;
  }
  const par = new Int32Array(key.size).map((_, i) => i);
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < nt; t++) { const a = f(vid[t * 3]), b = f(vid[t * 3 + 1]), c = f(vid[t * 3 + 2]); par[b] = a; par[f(c)] = a; }
  const groups = new Map();
  for (let t = 0; t < nt; t++) { const r = f(vid[t * 3]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
  return { p, groups: [...groups.values()] };
}

// 다각형 안이거나 변에서 d m 안 (OSM 건물 윤곽은 사이트 건물과 10m 쯤 어긋나기도 함 — 다비치콘도)
const nearPoly2 = (P, x, y, d) => { if (inPoly2(P, x, y)) return true; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
  let t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; if ((a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2 < d * d) return true; } return false; };
const inPoly2 = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export function buildVillage(meshes, { clsAt, groundAt, roofAt, schools = [], named = [], streetAt = null, skip = null, under = null, overTop = null, underRay = null, bldTop = null, paint = null, posts = [] } = {}) {
  let nSide = 0, nLift = 0, nBlank = 0, nMoved = 0, nPostSkip = 0;
  // 기둥(브릿지 코어 · 동 기둥 — [x, z, 반지름])에 걸린 공간은 기둥 밖으로 옮김 (2026-12-10 사용자: 공간이 기둥에 걸림 — 옮겨서 안 걸리게). 상자 공간만 옮기고 꺾인 건물은 뺌
  const PAD = 0.5, segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, k = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)); return Math.hypot(px - ax - dx * k, pz - az - dz * k); };
  const hullOf = (pts) => { const P = [...new Map(pts.map((q) => [`${q[0].toFixed(2)},${q[2].toFixed(2)}`, [q[0], q[2]]])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (P.length < 3) return P; const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = []; for (const q of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); } for (const q of [...P].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); } return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const clash = (H, ox, oz) => { for (const [px, pz, pr] of posts) { const x = px - ox, z = pz - oz; let ins = false, d = 1e9; for (let i = 0, j = H.length - 1; i < H.length; j = i++) { const [xi, zi] = H[i], [xj, zj] = H[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; d = Math.min(d, segD(x, z, xi, zi, xj, zj)); } if (ins || d < pr + PAD) return [px, pz]; } return null; };
  const out = { pos: [], nor: [], uv: [], info: [], extra: [], col: [] }, ac = [], det = { win: [], canopy: [], balc: [], pipe: [], rail: [], fence: [], sign: [], prop: [], roofFix: [], wall: [], nbox: [] };
  const floorsOK = (H) => H >= 5 && H < 14;                            // 꺾인 가게 건물 간판 = 2 ~ 4층
  const foots = [], fenceCand = [];                                    // 담장 후보는 모든 공간 자리를 안 뒤에 이웃 공간 · 길과 겹치는지 보고 놓음
  // 지붕 색 (2026-12-06): 위성사진 색은 대부분 잿빛 · 청록 기라 그대로 쓰면 온 마을이 회색 평지붕으로 보였음 → 사진에서 빛깔이 뚜렷할 때만 그 색, 아니면 고른 색을 사진 밝기로 조금만 물들임
  const roofPick = (oc, fb) => { if (!oc) return fb; const mx = Math.max(oc[0], oc[1], oc[2]), mn = Math.min(oc[0], oc[1], oc[2]), sat = mx > 1e-4 ? (mx - mn) / mx : 0;
    if (sat > 0.3 && !(oc[1] > oc[0] && oc[2] > oc[0] * 1.05)) return oc; const l = (oc[0] + oc[1] + oc[2]) / 3, k = 0.85 + 0.3 * Math.min(1, Math.max(0, (l - 0.15) / 0.5)); return fb.map((v) => Math.min(1, v * k)); };
  const roofStat = {}, roofArea = {}; let nParaN = 0; let nBox = 0, nOther = 0, nTank = 0, nOrtho = 0, nUnder = 0, nSkipRoof = 0;
  const push = (P, N, U, I, E, C) => { out.pos.push(...P); out.nor.push(...N); out.uv.push(...U); out.info.push(...I); out.extra.push(...E); out.col.push(...C); };
  // 사각형 하나 (a b c d 반시계, 바깥 법선 n) — uv · info 는 꼭짓점마다
  const quad = (a, b, c, d, n, ua, ub, uc, ud, info, extra, col) => {
    for (const [v, u] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) push([v.x, v.y, v.z], [n.x, n.y, n.z], u, info, extra, col);
  };
  const tri = (a, b, c, n, ua, ub, uc, info, extra, col) => { for (const [v, u] of [[a, ua], [b, ub], [c, uc]]) push([v.x, v.y, v.z], [n.x, n.y, n.z], u, info, extra, col); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  for (const mesh of meshes) {
    const { p, groups } = components(mesh.geometry);
    for (const tris of groups) {
      // 덩어리의 꼭짓점 · 높이 단
      const pts = []; let y0 = Infinity, y1 = -Infinity;
      const seen = new Set();
      for (const t of tris) for (let k = 0; k < 3; k++) { const i = t * 3 + k, x = p.getX(i), y = p.getY(i), z = p.getZ(i); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        const kk = `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`; if (!seen.has(kk)) { seen.add(kk); pts.push([x, y, z]); } }
      let Hgt = y1 - y0;
      if (skip && skip(pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[2], 0) / pts.length)) continue;   // (그 자리에 실제 건물을 따로 지음 — landmarks.js)
      if (posts.length) { const H = hullOf(pts), hit = clash(H, 0, 0); if (hit) {
          const cx = H.reduce((a, q) => a + q[0], 0) / H.length, cz = H.reduce((a, q) => a + q[1], 0) / H.length; let dx = cx - hit[0], dz = cz - hit[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          const box = pts.length === 8 && new Set(pts.map((q) => Math.round(q[1] * 20))).size === 2; let mv = null;
          if (box) for (let k = 0.25; k <= 8; k += 0.25) for (const a of [0, 0.5, -0.5, 1, -1]) { const ux = dx * Math.cos(a) - dz * Math.sin(a), uz = dx * Math.sin(a) + dz * Math.cos(a); if (!clash(H, ux * k, uz * k)) { mv = [ux * k, uz * k]; break; } if (mv) break; }
          if (!mv) { nPostSkip++; continue; }
          for (const q of pts) { q[0] += mv[0]; q[2] += mv[1]; } nMoved++; } }
      const lv = new Set(pts.map((q) => Math.round(q[1] * 20)));
      const seed = Math.floor(Math.abs(Math.sin(pts[0][0] * 12.9898 + pts[0][2] * 78.233) * 43758.5453) * 1e6);
      const R = rng(seed); let nAc = 0;
      const isBox = pts.length === 8 && lv.size === 2 && Hgt > 1.5;
      if (isBox) {
        nBox++;
        const bot = pts.filter((q) => Math.abs(q[1] - y0) < 0.05);
        const cx = bot.reduce((s, q) => s + q[0], 0) / 4, cz = bot.reduce((s, q) => s + q[2], 0) / 4;
        bot.sort((A, B) => Math.atan2(A[2] - cz, A[0] - cx) - Math.atan2(B[2] - cz, B[0] - cx));
        // 바닥 모서리 (x, z) — 위에서 볼 때 시계/반시계 맞추기: 넓이 부호로 반시계(화면 x · z 에서 +)로
        let area = 0; for (let i = 0; i < 4; i++) { const a = bot[i], b = bot[(i + 1) % 4]; area += a[0] * b[2] - b[0] * a[2]; }
        if (area < 0) bot.reverse();
        // 1층 바닥 = 둘레 땅의 가장 높은 곳 (2026-12-03 사용자: 건물 1층이 바닥 아래로 들어가 있음 — 사이트 건물 상자는 비탈의 낮은 쪽 땅까지 내려와 있어 그 밑면을 1층으로 쓰면
        //   높은 쪽 길에서는 진열창 · 문이 땅에 묻혔음). 낮은 쪽은 기초 벽으로 드러남. 한 층(2.6m)은 남기고 3m 까지만.
        let lift = 0;
        if (groundAt) { let gHi = -1e9; for (let i = 0; i < 4; i++) { const a = bot[i], b = bot[(i + 1) % 4], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
            for (const t of [0.1, 0.5, 0.9]) for (const o of [0.8, 2.5]) { const g = groundAt(a[0] + dx * t + nx * o, a[2] + dz * t + nz * o); if (g != null && g > gHi && !(bldTop && bldTop(a[0] + dx * t + nx * o, a[2] + dz * t + nz * o) > g + 1.5)) gHi = g; } }   // (벽 바로 앞 0.8m + 길 쪽 2.5m — 건물 밑 땅은 원래 높이로 묶여 있어 바로 앞만 보면 낮게 나옴 · 옆 건물 자리는 뺌)
          const need = Math.max(0, Math.min(gHi - y0, 3)); lift = Math.min(need, Math.max(0, Hgt - 2.6));
          // 낮은 공간(한 층)은 줄일 높이가 없음 → 모자란 만큼은 지붕째 올림 (2026-12-03 재검사: 벽 30면이 땅보다 0.4 ~ 1.8m 낮은 바닥 그대로였음). 위에 구조물이 있으면 안 올림
          let up = need - lift; if (up > 0.15 && under) { let u = 1000; for (const q of bot) u = Math.min(u, under(q[0], q[2])); u = Math.min(u, under((bot[0][0] + bot[2][0]) / 2, (bot[0][2] + bot[2][2]) / 2)); if (u < y1 + up + 1.2) up = 0; }
          if (up > 0.15) { y1 += up; Hgt += up; lift += up; } 
          if (lift < 0.15) lift = 0; else { y0 += lift; Hgt -= lift; nLift++; } }
        const nF = paint ? paint((bot[0][0] + bot[2][0]) / 2, (bot[0][2] + bot[2][2]) / 2)?.floors : 0; if (nF) { y1 = Math.min(y1, y0 + 3.2 * nF); Hgt = y1 - y0; }   // 층 수를 정해 둔 공간 (발표.json realsite.paint[].floors — 2026-12-15 사용자: E동 골목 회색 3층 건물을 1층으로)
        const corners = bot.map((q) => V(q[0], y0, q[2]));
        const L = [0, 1, 2, 3].map((i) => corners[i].distanceTo(corners[(i + 1) % 4]));
        // 옆 건물에 막힌 벽 = 창 없음 (2026-12-03 사용자 · 로드뷰: 붙어 선 건물의 옆벽은 맨벽 — 창은 길 · 마당 쪽에만): 벽 바깥 0.8 · 1.8m 에 다른 건물이 2.2m 넘게 서 있으면
        const blank = [0, 1, 2, 3].map((i) => { if (!bldTop) return false; const a = corners[i], b = corners[(i + 1) % 4], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l; let hit = 0;
          for (let t = 0.1; t <= 0.9001; t += 0.1) if (bldTop(a.x + dx * t + nx * 0.8, a.z + dz * t + nz * 0.8) > y0 + 2.2 || bldTop(a.x + dx * t + nx * 1.6, a.z + dz * t + nz * 1.6) > y0 + 2.2) hit++; return hit >= 3; });   // (9곳 중 4곳 넘게 — 2026-12-03 재검사: 세 곳만 볼 때 반쯤 가린 벽 60여 면에 창이 남았음)
        nBlank += blank.filter(Boolean).length;
        const longI = L[0] + L[2] >= L[1] + L[3] ? 0 : 1;
        // 브릿지 · 도킹 밑 (2026-11-29 사용자: 도킹 계단이 마을 공간 옥상을 뚫음 — 그 건물 옥상을 고침): under = 위에 걸친 구조물 밑면 높이 (bakeUnder).
        //   지붕 위 0.45m 안까지 내려온 밑면이 있으면 지붕을 그 아래로 낮춤(한 층 2.6m 는 남김 — 땅까지 내려온 기둥은 셈에서 뺌), 난간 · 물탱크 · 옥탑 · 박공은 밑면과 0.3m 넘게 띄울 때만
        const uAt = (x, z) => { if (!under) return 1000; const u = under(x, z); return u > y0 + 2.6 ? u : 1000; };
        // 그 칸에서 위 구조물이 [lo, hi] 높이를 차지하는가 (밑면 ~ 윗면) — 계단이 옥상 옆을 지붕 높이로 스쳐 내려가는 것도 잡음
        const occ = (x, z, lo, hi) => { if (!under) return false; const u = under(x, z); if (u > 999) return false; const t = overTop ? overTop(x, z) : u + 0.5; return u < hi && t > lo; };
        const quadPt = (a, b) => V((1 - a) * (1 - b) * corners[0].x + a * (1 - b) * corners[1].x + a * b * corners[2].x + (1 - a) * b * corners[3].x, 0, (1 - a) * (1 - b) * corners[0].z + a * (1 - b) * corners[1].z + a * b * corners[2].z + (1 - a) * b * corners[3].z);
        let uRoof = 1000; if (under) for (let a = 0.0; a <= 1.0001; a += 0.1) for (let b = 0.0; b <= 1.0001; b += 0.1) { const q = quadPt(a, b); uRoof = Math.min(uRoof, uAt(q.x, q.z)); }
        // 둘레 0.8m 까지 넓혀 거칠게 봐서 위 구조물이 지붕 4m 안에 있으면 → 광선으로 정밀히 (지붕 판 0.4m 격자, 바닥 + 2.6m 에서 위로 첫 면)
        //   (2026-11-29: D6 도킹 계단이 A동 옆 5층 공간 모서리 1 × 2m 를 지붕보다 0.7m 낮게 지나갔는데 밑면 지도 칸(0.63m)으로는 안 잡혔음)
        if (underRay && under) { let near = 1000; const cx_ = (corners[0].x + corners[2].x) / 2, cz_ = (corners[0].z + corners[2].z) / 2;
          for (let a = -0.08; a <= 1.0801; a += 0.04) for (const b of [-0.08, 0.5, 1.08]) for (const sw of [0, 1]) { const q = sw ? quadPt(b, a) : quadPt(a, b); near = Math.min(near, uAt(q.x, q.z)); }
          if (near < y1 + 4 || uRoof < y1 + 4) { const nA = Math.max(2, Math.ceil(L[0] / 0.4)), nB = Math.max(2, Math.ceil(L[1] / 0.4));
            for (let i = 0; i <= nA; i++) for (let j = 0; j <= nB; j++) { const q = quadPt(i / nA, j / nB), u = underRay(q.x, q.z, y0 + 0.3); if (u > y0 + 0.3 && u < uRoof) uRoof = u; } } }
        if (uRoof < y1 + 4) det.roofFix.push([+((corners[0].x + corners[2].x) / 2).toFixed(1), +((corners[0].z + corners[2].z) / 2).toFixed(1), +(uRoof - y1).toFixed(2), +y1.toFixed(2), +y0.toFixed(2), seed % 997]);   // (확인용 — 위 구조물이 지붕 4m 안)
        if (uRoof < y1 + 0.45 && uRoof - 0.45 - y0 >= 2.6) { y1 = uRoof - 0.45; Hgt = y1 - y0; nUnder++; }
        // 네 모서리가 직사각형이 아닌 땅 (모서리 각이 90° 에서 7° 넘게 벗어남): 박공 · 모임 지붕은 안 얹고, 옥상 판 · 난간은 실제 모서리대로 (아래 평지붕)
        let skew = 0; for (let i = 0; i < 4; i++) { const p0 = corners[(i + 3) % 4], p1 = corners[i], p2 = corners[(i + 1) % 4], ax = p0.x - p1.x, az = p0.z - p1.z, bx = p2.x - p1.x, bz = p2.z - p1.z;
          skew = Math.max(skew, Math.abs(ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1)); }
        const floors = Math.max(1, Math.round(Hgt / 2.85)), fh = Hgt / floors;
        const footA = (L[0] + L[2]) / 2 * (L[1] + L[3]) / 2;
        // 벽: 밝은 미장 칠이 대부분 (흰 · 미색 · 연분홍 2층 건물), 붉은 벽돌 조금, 타일은 큰 건물만 조금
        const pnt = paint ? paint((bot[0][0] + bot[2][0]) / 2, (bot[0][2] + bot[2][2]) / 2) : null;   // 로드뷰로 본 그 공간의 벽 (realsite paint)
        const mat = pnt?.mat != null ? pnt.mat : floors >= 3 ? [1, 2, 1, 1, 3, 1, 2, 1][Math.floor(R() * 8)] : [1, 1, 0, 2, 1, 0, 2, 1, 0, 1, 0, 1][Math.floor(R() * 12)];   // (붉은 벽돌 1/12 → 4/12, 2026-12-05 로드뷰 대조: 마을 공간 셋 중 하나는 붉은 벽돌)
        const tintL = TINTS[mat] || [[1, 1, 1]];
        let tint = tintL[Math.floor(R() * tintL.length)]; if (pnt?.tint) tint = pnt.tint;
        const cxz = [bot.reduce((a, q) => a + q[0], 0) / 4, bot.reduce((a, q) => a + q[2], 0) / 4];
        const nm = (named.find((n) => inPoly2(n.pts, cxz[0], -cxz[1])) || named.find((n) => nearPoly2(n.pts, cxz[0], -cxz[1], n.style === "davichi" ? 25 : 12)))?.style;   // 이름 있는 건물 (OSM — 로드뷰로 본 겉모습)
        // 아파트: 5층 이상 · 바닥 110㎡ 넘는 상자 = 크림 칠 · 넓은 3분할 창 · 층마다 난간 (예전엔 작은 네모 창이 박힌 흰 상자) · 다비치콘도 = 황토 노랑 + 발코니
        const apt = (floors >= 5 && footA >= 110) || (nm === "davichi" && floors >= 3);
        if (apt) tint = APT_TINTS[seed % APT_TINTS.length];
        if (nm === "davichi") tint = [1.0, 0.76, 0.36];
        const school = schools.some((P) => inPoly2(P, cxz[0], -cxz[1]));     // 회천초 · 회천중 (로드뷰: 크림 · 노랑 칠 3층 교사)
        if (school) tint = [1.0, 0.9, 0.6];
        let roofType = floors >= 3 || footA > 230 ? "flat" : R() < 0.6 ? "gable" : R() < 0.8 ? "hip" : "flat";   // (2026-12-05 로드뷰 대조: 1 ~ 2층 공간은 거의 다 색 있는 박공 · 모임 지붕 — 넓이 한도 170 → 230㎡ · 평지붕 19% → 8%)
        const rt0 = roofType, rwhy = floors >= 3 ? "f3" : footA > 230 ? "big" : rt0 === "flat" ? "rnd" : uRoof - y1 < 4.0 ? "under" : skew > 0.12 ? "skew" : rt0; roofStat[rwhy] = (roofStat[rwhy] || 0) + 1; roofArea[rwhy] = (roofArea[rwhy] || 0) + footA;
        if (roofType !== "flat" && (uRoof - y1 < 4.0 || skew > 0.12)) roofType = "flat";                                 // (박공 · 모임 지붕 마루가 위 구조물에 닿지 않게)
        const roofC = ROOF_COLORS[Math.floor(R() * ROOF_COLORS.length)];
        const flatC = R() < 0.55 ? [0.33, 0.52, 0.36] : [0.62, 0.62, 0.6];
        // 문: 바깥 1.5m 가 도로 · 보도인 긴 벽 (없으면 남쪽에 가까운 긴 벽)
        let door = -1, best = -1, doorC = null;
        for (const i of [longI, longI + 2]) {
          const a = corners[i % 4], b = corners[(i + 1) % 4], m = a.clone().add(b).multiplyScalar(0.5);
          const dir = b.clone().sub(a).normalize(), n = V(dir.z, 0, -dir.x);
          const c = clsAt ? clsAt(m.x + n.x * 2.5, m.z + n.z * 2.5) : [0, 0, 0, 0];
          const sc = (c[0] + c[1]) / 255 + 0.3 * n.z;
          if (sc > best) { best = sc; door = i % 4; doorC = c; }
        }
        // 1층 가게 (2026-11-26 로드뷰: 남부관광로 · 우암길 길가 2 ~ 4층 공간은 1층이 통유리 가게 + 위 간판 띠) — 문 벽 바로 앞이 찻길 · 인도인 2층 이상 공간의 4분의 3
        const shop = !!doorC && (doorC[0] > 127 || doorC[1] > 127) && floors >= 2 && L[door] >= 5 && R() < 0.92 && !apt;
        // 길가 가게 건물 겉면 (2026-11-28 로드뷰 우암길: 짙은 회색 판 · 화강석 붙임 · 붉은 벽돌 · 흰 칠이 섞임 — 파스텔 칠만이 아님)
        let matW = mat;
        // 통유리 창 (길가 가게 건물 위층 · 해수녹차센터): 넓은 2분할 창 · 푸른 유리 (로드뷰 우암길 · 녹차센터)
        // 길가 2 ~ 4층 상자: 네 벽 중 하나라도 2.5 · 5m 밖이 찻길 · 보도면 가게 건물 겉면 · 통유리 (1층 진열창은 문 벽이 길에 바로 닿을 때만 — shop)
        const roadI = !clsAt ? -1 : [0, 1, 2, 3].sort((p, q) => L[q] - L[p]).find((i) => { const a = corners[i], b = corners[(i + 1) % 4], m = a.clone().add(b).multiplyScalar(0.5), dr = b.clone().sub(a).normalize();
          return [2.5, 5].some((d) => { const c = clsAt(m.x + dr.z * d, m.z - dr.x * d); return c[0] > 127 || c[1] > 127; }) || (streetAt && streetAt(m.x + dr.z * 4, m.z - dr.x * 4, 9)); }) ?? -1;   // 길에 닿은 벽 (긴 것부터)
        const byRoadB = roadI >= 0;
        const shopB = shop || (byRoadB && floors >= 2 && floors <= 4 && !apt && !school && (seed % 10) < 9);   // (2026-12-06: 가게 거리 간판이 실제보다 적어 70 → 90%)
        const glassy = (shopB && !apt) || nm === "greentea";
        if (nm === "greentea") { matW = 1; tint = [0.97, 0.97, 0.96]; }
        // 길에 닿은 가게 건물 벽의 1층 = 진열창 + 간판 띠 (2026-11-28 로드뷰 우암길: 길가 2 ~ 4층 건물은 1층이 거의 다 가게) — 문 벽이 길에 닿은 공간(shop)은 그 벽
        const shopWall = shop ? door : (shopB && !school && floors >= 2 && roadI >= 0 && L[roadI] >= 5 ? roadI : -1);
        // 건물 옆면 = 창 없음 (2026-12-03 사용자: 건물의 측면에 창호가 들어가면 안 됨): 앞(가게 벽 → 길 쪽 벽 → 문 벽 → 긴 벽)과 그 맞은편(뒤)에만 창
        { const f0 = shopWall >= 0 ? shopWall : roadI >= 0 ? roadI : door >= 0 ? door : longI; for (const i of [(f0 + 1) % 4, (f0 + 3) % 4]) if (!blank[i]) { blank[i] = true; nSide++; } }
        if (shopB && !school) { const h = ((seed * 0.6180339) % 1 + 1) % 1;
          if (h < 0.3) { matW = 3; tint = [0.8, 0.8, 0.79]; } else if (h < 0.5) { matW = 1; tint = [0.46, 0.48, 0.52]; } else if (h < 0.7) { matW = 0; tint = [1, 0.93, 0.88]; } }
        const base = y0 - lift - 1.6, top = y1;
        // 난간벽: 둘레 0.5m 마다 — 위 구조물이 지붕 ~ 지붕 + 1.25m 를 차지하면 그 밑면과 0.35m 띄운 높이로 낮추고, 지붕 높이로 옆을 스치면 뺌
        let para = roofType === "flat" ? 0.9 : 0;
        if (para > 0 && under) for (let i = 0; i < 4 && para > 0; i++) { const a = corners[i], b = corners[(i + 1) % 4], len = a.distanceTo(b);
          for (let t = 0; t <= len + 1e-6; t += 0.5) { const x = a.x + (b.x - a.x) * t / len, z = a.z + (b.z - a.z) * t / len;
            for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (occ(x + dx, z + dz, top - 0.2, top + 1.25)) { const u = under(x + dx, z + dz); para = Math.min(para, u > top + 0.6 ? u - top - 0.35 : 0); } } }
        if (para < 0.25) para = 0;
        const clearAt = (x, z, r, h) => { const R = r + 1.0;   // (밑면 지도 한 칸 0.63m — 가장자리가 0.3m 옆을 스쳐도 잡히게)
          for (let dx = -R; dx <= R + 1e-6; dx += R / 2) for (let dz = -R; dz <= R + 1e-6; dz += R / 2) if (dx * dx + dz * dz <= R * R + 1e-6 && occ(x + dx, z + dz, top - 0.2, top + h + 0.35)) return false; return true; };
        // 세부 부재 (2026-11-27 사용자: 상자 공간 → 처마 · 창틀 · 배관이 있는 공간): 셰이더가 칠하는 창과 같은 자리에 창턱 · 창 머리 · 옆 테 (+ 1층 방범창),
        //   현관 캐노피, 3층 이상 평지붕 공간의 남쪽 발코니, 홈통 — 인스턴스 (houseDetails). 난수는 따로(R2) — 예전 공간 모양 · 실외기 자리는 그대로
        const R2 = rng(seed + 7919), trimC0 = [[0.88, 0.88, 0.86], [0.88, 0.88, 0.86], [0.88, 0.88, 0.86], [0.26, 0.27, 0.28], [0.62, 0.6, 0.56]][Math.floor(R2() * 5)], trimC = apt ? [0.92, 0.92, 0.9] : trimC0;
        let southI = 0, southZ = -2; for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4], d2 = b.clone().sub(a).normalize(); if (-d2.x > southZ) { southZ = -d2.x; southI = i; } }   // 바깥 법선 z(= −d.x, 남쪽 = +z) 가 가장 큰 벽
        const balc = floors >= 3 && roofType === "flat" && R2() < 0.5;
        // 벽
        for (let i = 0; i < 4; i++) {
          const a = corners[i], b = corners[(i + 1) % 4], len = a.distanceTo(b);
          const dir = b.clone().sub(a).normalize(), n = V(dir.z, 0, -dir.x);
          const dU0 = i === door ? len * (0.3 + 0.4 * R()) : -1, dU = i === shopWall && i !== door ? len * 0.5 : dU0;
          const info = [0, matW, len, seed % 997], ex = [fh + 100 * (blank[i] ? 1 : floors + 1) + (apt ? (nm === "davichi" ? 30000 : 10000) : glassy ? 20000 : 0), dU >= 0 ? dU + (i === shopWall ? 1000 : 0) : -1], col = tint;   // 문 자리 (+1000 = 1층 가게 벽) · +10000 = 아파트 창
          det.wall.push([a.x, a.z, b.x, b.z, n.x, n.z, y0, fh, floors, i === shopWall ? 1 : 0, blank[i] ? 1 : 0, apt ? 1 : glassy ? 2 : 0, top + para, i !== shopWall ? dU : -1]);   /* 간판(signs.js)이 층 사이 띠 · 가게 띠에 맞추는 벽 기록 */
          const A = V(a.x, base, a.z), B = V(b.x, base, b.z), C = V(b.x, top + para, b.z), D = V(a.x, top + para, a.z);
          quad(A, B, C, D, n, [0, -1.6 - lift], [len, -1.6 - lift], [len, Hgt + para], [0, Hgt + para], info, ex, col);
          {
            const yaw = Math.atan2(n.x, n.z), sdd = seed % 997, EDG = 0.6, Lw2 = Math.max(len - 2 * EDG, 0.1), nW2 = Math.max(1, Math.floor((Lw2 - 0.3) / 2.7)), pitch2 = Lw2 / nW2;
            const hw2 = apt ? Math.min(1.3, pitch2 * 0.42) : glassy ? Math.min(1.3, pitch2 * 0.44) : Math.min(0.72, pitch2 * 0.33) * (0.85 + 0.3 * ((sdd * 0.37) % 1)),
              wb = apt ? 0.55 : glassy ? 0.75 : 0.9, wt = apt ? Math.min(fh - 0.35, 2.4) : glassy ? Math.min(fh - 0.4, 2.5) : Math.min(fh - 0.45, 2.15);
            const at = (u, y, out = 0) => [a.x + dir.x * u + n.x * out, y, a.z + dir.z * u + n.z * out];
            if (len < 199 && !blank[i] && Lw2 >= 1.6) for (let f = 0; f < floors; f++) for (let k = 0; k < nW2; k++) {
              const uc = EDG + (k + 0.5) * pitch2;
              if (f === 0 && i === shopWall) continue;
              if (f === 0 && dU >= 0 && Math.abs(uc - dU) < hw2 + 0.65) continue;
              const [x, y, z] = at(uc, y0 + f * fh + wb);
              det.win.push({ x, y, z, yaw, w: 2 * hw2, h: wt - wb, c: trimC, grille: f === 0 && R2() < 0.55 && !apt });
              if (apt && f >= 1) { const [rx, ry, rz] = at(uc, y0 + f * fh, 0.02); det.rail.push({ x: rx, y: ry, z: rz, yaw, w: 2 * hw2 + 0.1, d: 0.14 }); }   // 아파트 창 난간 (흰 철 살)
            }
            if (dU >= 0 && i !== shopWall && len > 2.4) { const [x, y, z] = at(dU, y0 + 2.32); det.canopy.push({ x, y, z, yaw, w: 1.6, d: 0.9 }); }
            // 공간 앞 살림 (2026-11-29 마을 실사화): 문 옆 화분 · 고무 대야 · 벽 끝 LPG 가스통 두 개 · 마당 모서리 장독대 — 마당(길 아님) · 공간 바닥과 0.7m 안 높이에만. 난수는 따로(R3)
            if (i === door && dU0 >= 0 && i !== shopWall && len > 2.4 && !apt && !school) {
              const R3 = rng(seed + 104729), okP = (x, z) => { if (!clsAt) return true; const c = clsAt(x, z); return c[0] < 90 && c[1] < 120; };
              const put = (k, u, out, ex = {}) => { if (u < 0.3 || u > len - 0.3) return; const [x, , z] = at(u, 0, out); if (!okP(x, z)) return; const gy = groundAt ? groundAt(x, z) ?? y0 : y0; if (Math.abs(gy - y0) > 0.7) return;
                det.prop.push({ k, x, y: Math.max(gy, y0 - 0.05), z, yaw: yaw + (R3() - 0.5) * 0.8, s: 1, ...ex }); };
              const POT = [[0.42, 0.2, 0.12], [0.3, 0.3, 0.3], [0.62, 0.6, 0.55], [0.18, 0.2, 0.22]];
              const nP = 1 + Math.floor(R3() * 4);
              for (let p = 0; p < nP; p++) put("pot", dU + (p % 2 ? 1 : -1) * (0.85 + 0.42 * Math.floor(p / 2)) + (R3() - 0.5) * 0.15, 0.3 + R3() * 0.18, { s: 0.7 + R3() * 0.7, c: POT[Math.floor(R3() * POT.length)] });
              if (R3() < 0.35) put("basin", dU + (R3() < 0.5 ? -1 : 1) * (2.0 + R3() * 0.8), 0.6, { c: R3() < 0.6 ? [0.5, 0.07, 0.05] : [0.1, 0.25, 0.55], s: 0.85 + R3() * 0.4 });
              if (R3() < 0.45) { const uL = R3() < 0.5 ? 0.5 : len - 0.5, sg = uL < len / 2 ? 1 : -1; put("lpg", uL, 0.27, { c: [0.6, 0.62, 0.64] }); put("lpg", uL + sg * 0.38, 0.27, { c: [0.6, 0.62, 0.64] }); }
              if (R3() < 0.28 && floors <= 2 && len > 5) {                     // 장독대: 낮은 시멘트 단 + 크고 작은 독 3 ~ 6
                const uJ = dU < len / 2 ? len - 1.5 : 1.5, outJ = 1.3; put("jarbase", uJ, outJ, { c: [0.5, 0.49, 0.46] });
                const nJ = 3 + Math.floor(R3() * 4);
                for (let q = 0; q < nJ; q++) { const big = q < 2; put("jar", uJ + (q % 3 - 1) * 0.62 + (R3() - 0.5) * 0.08, outJ + (q < 3 ? -0.28 : 0.3), { s: big ? 1.0 + R3() * 0.25 : 0.6 + R3() * 0.25, c: [0.075 + R3() * 0.03, 0.045, 0.028], lift: 0.22 }); } }
            }
            if (balc && i === southI && len > 4) { const ks = nW2 >= 3 ? [1, nW2 - 2] : [Math.floor(nW2 / 2)];
              for (const k of [...new Set(ks)]) for (let f = 1; f < floors; f++) { const uc = EDG + (k + 0.5) * pitch2, [x, y, z] = at(uc, y0 + f * fh); det.balc.push({ x, y, z, yaw, w: Math.min(2 * hw2 + 1.2, pitch2 - 0.3), d: 1.05, c: trimC }); } }
            if (i === door && len > 3) { const [x, , z] = at(0.16, 0, 0.07); det.pipe.push({ x, y: y0 - 0.05, z, h: Hgt + para * 0.85 + 0.05 }); }
          }
          // 에어컨 실외기 (한국 마을 공간: 창 옆 · 밑 벽 걸이 받침 위, 1층은 땅에) — 셰이더의 창 자리(같은 식)를 피해 창 사이 벽이 넓으면 옆에, 좁으면 창턱 밑에. 집마다 많아야 3대
          const sd = seed % 997, nW = Math.max(1, Math.floor((Math.max(len - 1.2, 0.1) - 0.3) / 2.7)), pitch = Math.max(len - 1.2, 0.1) / nW, hwW = Math.min(0.72, pitch * 0.33) * (0.85 + 0.3 * ((sd * 0.37) % 1));
          for (let f = 0; f < (apt ? 1 : floors) && len > 2.2 && nAc < 3 && !blank[i]; f++) for (let k = 0; k < nW && nAc < 3; k++) {
            if (R() > (f === 0 ? 0.12 : 0.22) || (i === door && f === 0) || (i === shopWall && (f === 0 || (f === 1 && fh < 3.2)))) continue;
            const beside = pitch - 2 * hwW > 1.4, uc = 0.6 + (k + 0.5) * pitch + (beside ? (R() < 0.5 ? -1 : 1) * (hwW + 0.6) : 0);
            if (uc < 0.6 || uc > len - 0.6) continue;
            const yy = y0 + f * fh + (f === 0 ? 0.04 : beside ? 0.75 + 0.5 * R() : 0.12), off = f === 0 ? 0.42 : 0.34;
            ac.push({ x: a.x + dir.x * uc + n.x * off, y: yy, z: a.z + dir.z * uc + n.z * off, yaw: Math.atan2(n.x, n.z), hang: f > 0 }); nAc++;
          }
        }
        foots.push(corners.map((c) => [c.x, c.z]));
        // 담장 · 대문 (2026-11-28 로드뷰: 마을 골목 집마다 회색 블록 담 1.5m + 철 대문) — 2층 이하 작은 공간, 문 벽 앞 마당 2.2 · 1.6m
        if (!apt && shopWall < 0 && !school && floors <= 2 && footA < 200 && door >= 0 && L[door] > 3) {
          const a = corners[door], b = corners[(door + 1) % 4], dr = b.clone().sub(a).normalize(), n = V(dr.z, 0, -dr.x), dUf = L[door] * (0.3 + 0.4 * ((seed * 0.7548777) % 1));
          fenceCand.push({ a, b, dr, n, len: L[door], dU: dUf, y0, seed, gateC: [[0.42, 0.45, 0.47], [0.85, 0.86, 0.85], [0.25, 0.42, 0.33], [0.24, 0.33, 0.5], [0.55, 0.3, 0.2]][seed % 5], paint: (seed % 7) < 2 ? 1 : (seed % 7) < 5 ? 2 : 0 });   // (1 흰 칠 · 2 붉은 벽돌 담 · 0 회색 블록 — 로드뷰: 벽돌 담이 가장 흔함)
        }
        const u0 = corners[longI].clone(), u1 = corners[(longI + 1) % 4].clone(), v1 = corners[(longI + 2) % 4].clone();
        const U = u1.clone().sub(u0), Vv = v1.clone().sub(u1);
        const la = U.length(), lb = Vv.length(); U.normalize(); Vv.normalize();
        const ctr = u0.clone().addScaledVector(U, la / 2).addScaledVector(Vv, lb / 2); ctr.y = top;
        const oc = roofAt ? roofAt(ctr.x, ctr.z) : null;                     // 위성사진의 실제 지붕 색 (있으면)
        if (oc) nOrtho++;
        // 지붕 자리 = 벽의 실제 네 모서리 위 (2026-12-15 사용자: 파란 슬레이트 지붕이 건물보다 튀어나옴 — 예전엔 긴 변 · 옆 변 길이로 만든 평행사변형이라 비뚤어진 땅에서 한쪽 끝이 벽 밖으로 나갔음)
        const w1 = corners[(longI + 3) % 4], P = (su, sv, y) => { const p = su / la + 0.5, q = sv / lb + 0.5, A = (1 - p) * (1 - q), B = p * (1 - q), C = p * q, D = (1 - p) * q; return V(A * u0.x + B * u1.x + C * v1.x + D * w1.x, y, A * u0.z + B * u1.z + C * v1.z + D * w1.z); };
        if (roofType === "gable" || roofType === "hip") {
          const o = 0.35, th = THREE.MathUtils.degToRad(19 + R() * 9), a = la / 2 + (roofType === "gable" ? 0.16 : o), b = lb / 2 + o, rise = (lb / 2) * Math.tan(th), ey = top - o * Math.tan(th);
          const ridgeA = roofType === "hip" ? Math.max(0.3, la / 2 - lb / 2) : a;
          const rinfo = [2, 4, 1, seed % 997], rex = [fh, -1], rc = roofPick(oc, roofC);
          // 두 긴 경사면 (+v, −v)
          for (const s of [1, -1]) {
            const e1 = P(-a, s * b, ey), e2 = P(a, s * b, ey), r2 = P(ridgeA, 0, top + rise), r1 = P(-ridgeA, 0, top + rise);
            const n = new THREE.Vector3().subVectors(e2, e1).cross(new THREE.Vector3().subVectors(r1, e1)).normalize(); if (n.y < 0) n.negate();
            const sl = Math.hypot(b, rise + o * Math.tan(th));
            if (s > 0) quad(e1, e2, r2, r1, n, [0, 0], [2 * a, 0], [a + ridgeA, sl], [a - ridgeA, sl], rinfo, rex, rc);
            else quad(e2, e1, r1, r2, n, [0, 0], [2 * a, 0], [a + ridgeA, sl], [a - ridgeA, sl], rinfo, rex, rc);
          }
          if (roofType === "hip") {
            for (const s of [1, -1]) {   // 짧은 쪽 경사 삼각형
              const e1 = P(s * a, -b, ey), e2 = P(s * a, b, ey), r = P(s * ridgeA, 0, top + rise);
              const n = new THREE.Vector3().subVectors(e2, e1).cross(new THREE.Vector3().subVectors(r, e1)).normalize(); if (n.y < 0) n.negate();
              tri(e1, e2, r, n, [0, 0], [2 * b, 0], [b, Math.hypot(a - ridgeA, rise)], rinfo, rex, rc);
            }
          } else {
            for (const s of [1, -1]) {   // 박공 벽 삼각형 (벽 재질, 창 없음)
              const e1 = P(s * la / 2, -lb / 2, top), e2 = P(s * la / 2, lb / 2, top), r = P(s * la / 2, 0, top + rise);
              const n = U.clone().multiplyScalar(s);
              tri(e1, e2, r, n, [0, Hgt], [lb, Hgt], [lb / 2, Hgt + rise], [0, mat, lb, seed % 997], [fh + 100 * (floors + 1), -1], tint);
            }
          }
        } else {
          // 평지붕 처마 띠 (2026-11-27): 옥상 바닥판 끝이 벽 밖으로 7cm 나온 띠 (앞 · 밑면) — 상자 위가 그냥 잘린 듯 보이던 것
          for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4], len = a.distanceTo(b), dr = b.clone().sub(a).normalize(), n = V(dr.z, 0, -dr.x), o = 0.07, y0b = top - 0.1, y1b = top + 0.12;
            const A0 = V(a.x - dr.x * o + n.x * o, y0b, a.z - dr.z * o + n.z * o), B0 = V(b.x + dr.x * o + n.x * o, y0b, b.z + dr.z * o + n.z * o);
            const A1 = A0.clone().setY(y1b), B1 = B0.clone().setY(y1b), cc = tint.map((t) => Math.min(1, t * 0.97 + 0.04)), ci = [3, 5, len, seed % 997], ce = [fh, -1];
            quad(A0, B0, B1, A1, n, [0, 0], [len, 0], [len, 0.22], [0, 0.22], ci, ce, cc);
            quad(V(a.x, y0b, a.z), V(b.x, y0b, b.z), B0, A0, V(0, -1, 0), [0, 0], [len, 0], [len, o], [0, o], ci, ce, cc.map((t) => t * 0.8)); }
          // 평지붕: 옥상 판 + 난간벽 안쪽 면 · 두겁 + 물탱크 · 계단실
          // 옥상 판 · 난간벽: 실제 네 모서리에서 ins 만큼 안쪽 고리 (2026-11-29 — 예전엔 긴 변으로 만든 직사각형이라 직사각형이 아닌 땅에서는 지붕이 벽 밖으로 2 ~ 3m 삐져나왔음:
          //   A동 옆 5층 공간 지붕이 그렇게 D6 도킹 계단을 뚫었음)
          const ins = 0.22, ha = la / 2, hb = lb / 2, up = V(0, 1, 0);
          const offs = corners.map((a, i) => { const b = corners[(i + 1) % 4], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { px: a.x - dz / l * ins, pz: a.z + dx / l * ins, dx, dz }; });   // (반시계 → 안쪽 법선 = (−dz, dx))
          const innerC = corners.map((_, i) => { const A = offs[(i + 3) % 4], B = offs[i], det = A.dx * B.dz - A.dz * B.dx; if (Math.abs(det) < 1e-9) return V(B.px, top, B.pz);
            const t = ((B.px - A.px) * B.dz - (B.pz - A.pz) * B.dx) / det; return V(A.px + A.dx * t, top, A.pz + A.dz * t); });
          const at2 = (v, y) => V(v.x, y, v.z);
          quad(innerC[0], innerC[1], innerC[2], innerC[3], up, [0, 0], [la, 0], [la, lb], [0, lb], [1, 5, la, seed % 997], [fh, -1], roofPick(oc, flatC));
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            const a = at2(innerC[i], top), b = at2(innerC[j], top), c = at2(innerC[j], top + para), d = at2(innerC[i], top + para);
            const ed = b.clone().sub(a), len = ed.length(); ed.normalize();
            const n = V(-ed.z, 0, ed.x);   // 안쪽을 봄
            if (para > 0) { quad(b, a, d, c, n, [len, 0], [0, 0], [0, para], [len, para], [3, 5, len, seed % 997], [fh, -1], tint.map((t) => t * 0.86));   // 난간벽 안쪽 = 바깥 벽 칠 (조금 그늘)
              quad(at2(corners[i], top + para), at2(corners[j], top + para), at2(innerC[j], top + para), at2(innerC[i], top + para), up,
                [0, 0], [len, 0], [len, ins], [0, ins], [3, 5, len, seed % 997], [fh, -1], [0.8, 0.8, 0.78]); }
          }
          const inQuad = (x, z, m) => innerC.every((a, i) => { const b = innerC[(i + 1) % 4], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return ((x - a.x) * -dz + (z - a.z) * dx) / l >= m; });   // 안쪽 고리 안 (변에서 m 이상)
          // 옥상 물탱크 (원기둥) — 모서리 쪽
          if (la > 4 && lb > 3.5) {
            nTank++;
            const r = 0.6 + R() * 0.35, h = 1.1 + R() * 0.6, su = (ha - ins - r - 0.4) * (R() < 0.5 ? 1 : -1), sv = (hb - ins - r - 0.4) * (R() < 0.5 ? 1 : -1);
            const c0 = P(su, sv, top), tc = TANK_COLORS[Math.floor(R() * TANK_COLORS.length)], seg = 14;
            const tankOK = inQuad(c0.x, c0.z, r + 0.15) && clearAt(c0.x, c0.z, r, h + 0.12);
            if (!tankOK) nSkipRoof++; else for (let k = 0; k < seg; k++) {
              const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
              const p0 = V(c0.x + Math.cos(a0) * r, top, c0.z + Math.sin(a0) * r), p1 = V(c0.x + Math.cos(a1) * r, top, c0.z + Math.sin(a1) * r);
              const n = V(Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2));
              quad(p1, p0, V(p0.x, top + h, p0.z), V(p1.x, top + h, p1.z), n, [0, 0], [0, 0], [0, h], [0, h], [4, 5, 1, 0], [fh, -1], tc);
              tri(V(c0.x, top + h + 0.12, c0.z), V(p1.x, top + h, p1.z), V(p0.x, top + h, p0.z), up, [0, 0], [0, 0], [0, 0], [4, 5, 1, 0], [fh, -1], tc);
            }
            if (floors >= 3 && la > 7) {   // 계단실 (벽 재질 작은 상자)
              const w = 2.4, d = 2.6, ph = 2.4, su2 = -su * 0.4, sv2 = -sv * 0.3;
              const c1 = P(su2, sv2, top);
              if (!inQuad(c1.x, c1.z, 1.8) || !clearAt(c1.x, c1.z, 1.75, ph + 0.05)) { nSkipRoof++; } else {
              const cs = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => V(c1.x + U.x * x + Vv.x * z, top, c1.z + U.z * x + Vv.z * z));
              for (let i = 0; i < 4; i++) {
                const a = cs[i], b = cs[(i + 1) % 4], len = a.distanceTo(b), dir = b.clone().sub(a).normalize();
                const nn = V(dir.z, 0, -dir.x), cc = c1.clone().sub(a); if (nn.dot(cc) > 0) nn.negate();
                quad(a, b, V(b.x, top + ph, b.z), V(a.x, top + ph, a.z), nn, [0, Hgt], [len, Hgt], [len, Hgt + ph], [0, Hgt + ph], [0, mat, len, seed % 997], [fh + 100 * (floors + 2), i === 0 ? len / 2 : -1], tint);
              }
              quad(V(cs[0].x, top + ph, cs[0].z), V(cs[1].x, top + ph, cs[1].z), V(cs[2].x, top + ph, cs[2].z), V(cs[3].x, top + ph, cs[3].z), up, [0, 0], [w, 0], [w, d], [0, d], [1, 5, w, 0], [fh, -1], flatC);
              }
            }
          }
        }
      } else {
        // 상자가 아닌 건물: 모양 그대로, 면 방향으로 벽 · 지붕 · 창 줄
        nOther++;
        let cx0 = 0, cz0 = 0; for (const q of pts) { cx0 += q[0]; cz0 += q[2]; } cx0 /= pts.length; cz0 /= pts.length;
        const nmN = (named.find((n) => inPoly2(n.pts, cx0, -cz0)) || named.find((n) => nearPoly2(n.pts, cx0, -cz0, n.style === "davichi" ? 25 : 12)))?.style;   // (사이트 모델의 다비치 탑은 OSM 윤곽보다 17m 남쪽)
        const pntN = paint ? paint(cx0, cz0) : null;
        const aptN = !pntN && Hgt >= 14 || (nmN === "davichi" && Hgt >= 8);                               // 5층 넘는 꺾인 건물 = 아파트 (크림 칠 · 넓은 창 · 난간)
        // 길가 가게 줄 (2026-11-28 로드뷰 우암길: 2 ~ 4층 가게 건물 = 푸른 통유리 · 화강석 · 짙은 회색 판 · 벽돌) — 바깥 상자 둘레 3m 밖이 찻길 · 보도인 꺾인 건물
        let xl = 1e9, xh = -1e9, zl = 1e9, zh = -1e9; for (const q of pts) { xl = Math.min(xl, q[0]); xh = Math.max(xh, q[0]); zl = Math.min(zl, q[2]); zh = Math.max(zh, q[2]); }
        const byRoad = !!clsAt && [[(xl + xh) / 2, zl - 3], [(xl + xh) / 2, zh + 3], [xl - 3, (zl + zh) / 2], [xh + 3, (zl + zh) / 2]].some(([x, z]) => { const c = clsAt(x, z); return c[0] > 127 || c[1] > 127 || (streetAt && streetAt(x, z, 9)); });
        const shopN = !aptN && byRoad && Hgt >= 5 && Hgt < 14 && (seed % 10) < 9;
        const glsN = nmN === "greentea" || shopN;
        const mat = pntN?.mat != null ? pntN.mat : aptN || glsN ? (shopN ? [3, 1, 0, 1][seed % 4] : 1) : [1, 0, 1, 2, 1][seed % 5];
        const shopT = [[0.8, 0.8, 0.79], [0.46, 0.48, 0.52], [1, 0.93, 0.88], [0.95, 0.95, 0.94]][seed % 4];
        const tint = pntN?.tint ? pntN.tint : nmN === "davichi" ? [1.0, 0.76, 0.36] : nmN === "greentea" ? [0.97, 0.97, 0.96] : shopN ? shopT : aptN ? APT_TINTS[seed % APT_TINTS.length] : schools.some((P) => inPoly2(P, cx0, -cz0)) ? [1.0, 0.86, 0.5] : (TINTS[mat] || [[1, 1, 1]])[seed % (TINTS[mat] || [1]).length] || [1, 1, 1];
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
        // 1층 바닥 = 둘레 땅의 가장 높은 곳 (상자 건물과 같은 생각 — 창 · 진열창 높이만 올림, 모양은 그대로)
        let liftN = 0; const yB = y0;
        if (groundAt) { let gHi = -1e9; for (const [x, z] of [0.8, 2.5].flatMap((o) => [0.15, 0.5, 0.85].flatMap((t) => [[xl + (xh - xl) * t, zl - o], [xl + (xh - xl) * t, zh + o], [xl - o, zl + (zh - zl) * t], [xh + o, zl + (zh - zl) * t]]))) { const g = groundAt(x, z); if (g != null && g > gHi) gHi = g; }
          liftN = Math.max(0, Math.min(gHi - y0, Hgt - 2.6, 3)); if (liftN < 0.15) liftN = 0; else { y0 += liftN; Hgt -= liftN; nLift++; } }
        det.nbox.push([xl, xh, zl, zh, y0, 2.9, Math.max(0, Math.floor((Hgt - 2.45) / 2.9) + 1), aptN ? 1 : glsN ? 2 : 0, y0 + Hgt]);
        const PW = new Map(), keyOf = (n, v) => { const ka = Math.round(Math.atan2(n.x, n.z) / 0.03); return ka + "," + Math.round((n.x * v.x + n.z * v.z) / 0.25); };   // 같은 평면 벽 (2026-12-03: 창을 벽 양 끝 안쪽에만 — 예전엔 월드 좌표 3m 줄이라 모서리에 창이 걸렸음)
        for (const t of tris) { a.fromBufferAttribute(p, t * 3); b.fromBufferAttribute(p, t * 3 + 1); c.fromBufferAttribute(p, t * 3 + 2); n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize(); if (Math.abs(n.y) >= 0.5) continue;
          const k = keyOf(n, a); let w = PW.get(k); if (!w) PW.set(k, (w = { tx: -n.z / (Math.hypot(n.x, n.z) || 1), tz: n.x / (Math.hypot(n.x, n.z) || 1), u0: 1e9, u1: -1e9 }));
          for (const v of [a, b, c]) { const u = v.x * w.tx + v.z * w.tz; if (u < w.u0) w.u0 = u; if (u > w.u1) w.u1 = u; } }
        let LmaxP = 0; for (const w of PW.values()) LmaxP = Math.max(LmaxP, w.u1 - w.u0);
        // 꺾인 건물 옥상 (2026-12-06): 회색 한 판이던 것 → 초록 방수 칠 · 회색 + 둘레 난간벽 (실제 마을 평지붕)
        const rcN = roofPick(roofAt ? roofAt(cx0, cz0) : null, aptN ? [0.6, 0.6, 0.58] : (seed % 20) < 11 ? [0.33, 0.52, 0.36] : (seed % 20) < 14 ? [0.5, 0.56, 0.5] : [0.62, 0.62, 0.6]);
        const rEdge = new Map(), rk = (v) => Math.round(v.x / 0.05) + "," + Math.round(v.y / 0.05) + "," + Math.round(v.z / 0.05);
        for (const t of tris) {
          a.fromBufferAttribute(p, t * 3); b.fromBufferAttribute(p, t * 3 + 1); c.fromBufferAttribute(p, t * 3 + 2);
          n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
          const wall = Math.abs(n.y) < 0.5, pw = wall ? PW.get(keyOf(n, a)) : null, Lp = pw ? Math.min(198, pw.u1 - pw.u0) : 200;
          const tg = wall ? V(-n.z, 0, n.x).normalize() : V(1, 0, 0);
          const uvOf = (v) => wall ? [pw ? v.x * pw.tx + v.z * pw.tz - pw.u0 : v.x * tg.x + v.z * tg.z, v.y - y0] : [v.x, v.z];
          // 옆 건물에 막힌 벽 = 창 없음 (벽 가운데에서 바깥 1.0 · 2.0m 둘 다 건물)
          let blk = false; if (wall && bldTop) { const mx = (a.x + b.x + c.x) / 3, mz = (a.z + b.z + c.z) / 3; blk = bldTop(mx + n.x * 1.0, mz + n.z * 1.0) > y0 + 2.2 && bldTop(mx + n.x * 2.0, mz + n.z * 2.0) > y0 + 2.2; if (blk) nBlank++; }
          if (wall && !blk && pw && pw.u1 - pw.u0 < 0.45 * LmaxP) { blk = true; nSide++; }   // 꺾인 건물의 옆면(가장 긴 벽의 45% 안 되는 벽) = 창 없음 (2026-12-03 사용자)
          if (!wall && n.y > 0.98) for (const [p0, p1, p2] of [[a, b, c], [b, c, a], [c, a, b]]) { const k0 = rk(p0), k1 = rk(p1), k = k0 < k1 ? k0 + "|" + k1 : k1 + "|" + k0; const e = rEdge.get(k); if (e) e.n++; else rEdge.set(k, { n: 1, p: p0.clone(), q: p1.clone(), o: p2.clone() }); }
          const ys = [a, b, c].map((v) => (wall && Math.abs(v.y - yB) < 0.05 ? v.clone().setY(yB - 1.6) : v));
          tri(ys[0], ys[1], ys[2], n, uvOf(ys[0]), uvOf(ys[1]), uvOf(ys[2]), wall ? [0, mat, Lp, seed % 997] : [1, 5, 10, seed % 997], [2.9 + 100 * (blk ? 1 : Math.max(0, Math.floor((Hgt - 2.45) / 2.9) + 1) + 1) + (wall ? (aptN ? (nmN === "davichi" ? 30000 : 10000) : glsN ? 20000 : 0) : 0), -1], wall ? tint : n.y > 0.5 ? rcN : [0.6, 0.6, 0.58]);
        }
        { const ph = 0.55, pt = 0.16, upN = V(0, 1, 0), pc = tint.map((t) => Math.min(1, t * 0.92)), pi = [3, 5, 4, seed % 997], pe = [2.9, -1];
          for (const e of rEdge.values()) { if (e.n !== 1) continue; const dx = e.q.x - e.p.x, dz = e.q.z - e.p.z, len = Math.hypot(dx, dz); if (len < 0.8 || Math.abs(e.q.y - e.p.y) > 0.03) continue;
            let ix = -dz / len, iz = dx / len; if ((e.o.x - e.p.x) * ix + (e.o.z - e.p.z) * iz < 0) { ix = -ix; iz = -iz; }
            const mx = (e.p.x + e.q.x) / 2, mz = (e.p.z + e.q.z) / 2, y = e.p.y;
            if (bldTop && bldTop(mx - ix * 0.45, mz - iz * 0.45) > y + 0.3) continue;                     // 더 높은 덩어리 · 옆 건물에 붙은 변
            if (under && [under(mx, mz), under(mx + ix, mz + iz)].some((u) => u > y - 0.5 && u < y + 1.3)) continue;             // 위로 브릿지 · 도킹이 지나가면 안 올림
            const A = e.p, B = e.q, Ai = V(A.x + ix * pt, y, A.z + iz * pt), Bi = V(B.x + ix * pt, y, B.z + iz * pt), h = (v) => V(v.x, y + ph, v.z), on = V(-ix, 0, -iz), inn = V(ix, 0, iz);
            quad(A, B, h(B), h(A), on, [0, 0], [len, 0], [len, ph], [0, ph], pi, pe, pc);
            quad(Bi, Ai, h(Ai), h(Bi), inn, [0, 0], [len, 0], [len, ph], [0, ph], pi, pe, pc.map((t) => t * 0.86));
            quad(h(A), h(B), h(Bi), h(Ai), upN, [0, 0], [len, 0], [len, pt], [0, pt], pi, pe, [0.8, 0.8, 0.78]); nParaN++; } }
        // 꺾인 가게 건물의 간판 (2026-11-29): 같은 평면 벽(방향 0.1rad · 평면 거리 0.4m 로 묶음) 중 땅에서 2층 위까지 이어지고 4.5m 넘게 긴 벽, 바깥 3.5m 가 찻길 · 보도면
        //   1층 통유리 위(2.5m) ~ 2층 창턱(3.65m) 사이에 간판 판 (houseDetails 가 판 + 글자) — 길에 닿은 긴 벽부터 두 면까지 (모퉁이 가게)
        if (shopN && floorsOK(Hgt)) {
          const W = new Map(), e1 = new THREE.Vector3();
          for (const t of tris) {
            a.fromBufferAttribute(p, t * 3); b.fromBufferAttribute(p, t * 3 + 1); c.fromBufferAttribute(p, t * 3 + 2);
            n.subVectors(c, b).cross(e1.subVectors(a, b)); const ar = n.length() / 2; if (ar < 0.05) continue; n.divideScalar(ar * 2);
            if (Math.abs(n.y) > 0.2) continue;
            const ka = Math.round(Math.atan2(n.x, n.z) / 0.1), A = ka * 0.1, nx = Math.sin(A), nz = Math.cos(A), off = nx * a.x + nz * a.z, k = `${ka},${Math.round(off / 0.4)}`;
            let w = W.get(k); if (!w) W.set(k, (w = { nx, nz, area: 0, off: 0, u0: 1e9, u1: -1e9, ylo: 1e9, yhi: -1e9, snx: 0, snz: 0, sx: 0, sz: 0, p0: null, p1: null }));
            w.area += ar; w.off += off * ar; w.snx += n.x * ar; w.snz += n.z * ar; w.sx += (a.x + b.x + c.x) / 3 * ar; w.sz += (a.z + b.z + c.z) / 3 * ar;   // (실제 벽 방향 · 가운데 — 묶음 방향은 0.1rad 어림이라 판이 벽과 비틀렸음)
            for (const v of [a, b, c]) { const u = -nz * v.x + nx * v.z; if (u < w.u0) { w.u0 = u; w.p0 = [v.x, v.z]; } if (u > w.u1) { w.u1 = u; w.p1 = [v.x, v.z]; } w.ylo = Math.min(w.ylo, v.y); w.yhi = Math.max(w.yhi, v.y); }
          }
          const cand = [];
          for (const w of W.values()) {
            const Lw = w.u1 - w.u0; if (Lw < 4.5 || w.ylo > y0 + 0.6 || w.yhi < y0 + 4.2 || w.area < Lw * (w.yhi - w.ylo) * 0.55) continue;   // 이어진 벽 (흩어진 같은 평면 조각 아님)
            const nl = Math.hypot(w.snx, w.snz) || 1; let nx = w.snx / nl, nz = w.snz / nl;
            const off = nx * w.sx / w.area + nz * w.sz / w.area, ua = -nz * w.p0[0] + nx * w.p0[1], ub = -nz * w.p1[0] + nx * w.p1[1], um = (ua + ub) / 2;
            let px = nx * off - nz * um, pz = nz * off + nx * um;
            if (nx * (px - cx0) + nz * (pz - cz0) < 0) { nx = -nx; nz = -nz; }                              // 바깥 쪽으로
            const qx = px + nx * 3.5, qz = pz + nz * 3.5, cq = clsAt ? clsAt(qx, qz) : [0, 0];
            if (!(cq[0] > 127 || cq[1] > 127 || (streetAt && streetAt(qx, qz, 9)))) continue;
            const gq = groundAt ? groundAt(qx, qz) : y0; if (gq == null || Math.abs(gq - y0) > 1.2) continue;               // 앞이 같은 높이의 길 (언덕 · 둑을 보는 벽은 아님)
            cand.push({ nx, nz, px, pz, Lw });
          }
          cand.sort((p1, p2) => p2.Lw - p1.Lw);
          const took = [];
          for (const q of cand) { if (took.length >= 2 || took.some((t) => Math.abs(t.nx * q.nx + t.nz * q.nz) > 0.5)) continue; took.push(q);
            det.sign.push({ x: q.px + q.nx * 0.02, y: y0 + 2.55, z: q.pz + q.nz * 0.02, yaw: Math.atan2(q.nx, q.nz), w: Math.min(q.Lw - 0.8, 11), h: 0.9, seed: seed + took.length * 31 }); }
        }
      }
    }
  }
  // 담장 놓기: 담 줄의 점(1m 마다)이 길 · 보도 · 다른 공간 안이면 그 깊이는 안 됨 (2.2 → 1.6m 차례로), 땅이 공간 바닥과 0.8m 넘게 다르면 안 됨
  { const G = new Map(), key = (x, z) => `${Math.floor(x / 25)},${Math.floor(z / 25)}`;
    foots.forEach((f, i) => { const cx = (f[0][0] + f[2][0]) / 2, cz = (f[0][1] + f[2][1]) / 2; const k = key(cx, cz); if (!G.has(k)) G.set(k, []); G.get(k).push(i); });
    const inFoot = (x, z, self) => { const i0 = Math.floor(x / 25), j0 = Math.floor(z / 25);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of G.get(`${i0 + a},${j0 + b}`) || []) { if (i === self) continue; const f = foots[i]; let pos = 0, neg = 0;
        for (let k = 0; k < 4; k++) { const p = f[k], q = f[(k + 1) % 4], c = (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]); if (c > -0.3) pos++; if (c < 0.3) neg++; } if (pos === 4 || neg === 4) return true; } return false; };
    const okAt = (x, z, y0, self) => { const c = clsAt ? clsAt(x, z) : [0, 0, 0, 0]; if (c[0] > 90 || c[1] > 90) return false; const g = groundAt ? groundAt(x, z) : y0; if (g == null || Math.abs(g - y0) > 0.8) return false; return !inFoot(x, z, self); };
    let nF = 0;
    for (const f of fenceCand) {
      const self = foots.findIndex((q) => Math.abs(q[0][0] - f.a.x) + Math.abs(q[0][1] - f.a.z) < 1e-6 || Math.abs(q[1][0] - f.a.x) + Math.abs(q[1][1] - f.a.z) < 1e-6 || Math.abs(q[2][0] - f.a.x) + Math.abs(q[2][1] - f.a.z) < 1e-6 || Math.abs(q[3][0] - f.a.x) + Math.abs(q[3][1] - f.a.z) < 1e-6);
      for (const dY of [2.2, 1.6]) {
        const ext = 0.6, A = f.a.clone().addScaledVector(f.dr, -ext).addScaledVector(f.n, dY), B = f.b.clone().addScaledVector(f.dr, ext).addScaledVector(f.n, dY), Lw = f.len + 2 * ext;
        const pts = []; for (let t = 0; t <= Lw; t += 1.0) pts.push(A.clone().addScaledVector(f.dr, t)); pts.push(B.clone());
        for (let t = 0.5; t < dY; t += 0.8) { pts.push(A.clone().addScaledVector(f.n, -t)); pts.push(B.clone().addScaledVector(f.n, -t)); }
        if (!pts.every((p) => okAt(p.x, p.z, f.y0, self))) continue;
        const yaw = Math.atan2(f.n.x, f.n.z), gc = f.dU + ext, gw = 1.5;              // 대문 가운데 (A 에서) · 폭
        const seg = (t0, t1) => { if (t1 - t0 < 0.2) return; const m = A.clone().addScaledVector(f.dr, (t0 + t1) / 2); det.fence.push({ k: "wall", x: m.x, y: f.y0, z: m.z, yaw, w: t1 - t0, h: 1.5, d: 0.19, paint: f.paint }); };
        seg(0, gc - gw / 2); seg(gc + gw / 2, Lw);
        for (const s of [-1, 1]) { const m = A.clone().addScaledVector(f.dr, gc + s * (gw / 2 + 0.17)); det.fence.push({ k: "pillar", x: m.x, y: f.y0, z: m.z, yaw, w: 0.34, h: 1.75, d: 0.34, paint: f.paint }); }
        { const m = A.clone().addScaledVector(f.dr, gc); det.fence.push({ k: "gate", x: m.x, y: f.y0, z: m.z, yaw, w: gw, h: 1.45, d: 0.05, c: f.gateC }); }
        for (const E of [A, B]) { const m = E.clone().addScaledVector(f.n, -dY / 2); det.fence.push({ k: "wall", x: m.x, y: f.y0, z: m.z, yaw: yaw + Math.PI / 2, w: dY, h: 1.5, d: 0.19, paint: f.paint }); }
        nF++; break;
      }
    }
    det.fenceN = nF;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(out.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute("aInfo", new THREE.Float32BufferAttribute(out.info, 4));
  g.setAttribute("aExtra", new THREE.Float32BufferAttribute(out.extra, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(out.col, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { geometry: g, ac, det, stats: { movedOffPost: nMoved, postSkip: nPostSkip, roofStat, paraN: nParaN, sideWalls: nSide, lifted: nLift, blankWalls: nBlank, box: nBox, other: nOther, tanks: nTank, roofFromPhoto: nOrtho, underCap: nUnder, roofItemsSkipped: nSkipRoof, ac: ac.length, tris: out.pos.length / 9, win: det.win.length, canopy: det.canopy.length, balc: det.balc.length, fences: det.fenceN || 0, signs: det.sign.length, props: det.prop.length } };
}

// 시멘트 블록 담 (190 × 390 블록 · 줄눈 10mm — 월드 좌표로, 인스턴스 크기와 상관없이 블록 크기가 같게) · 칠한 담은 인스턴스 색
function blockWallMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  m.onBeforeCompile = (sh) => { window.__shareU?.(sh);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPb; varying vec3 vWNb;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        { vec4 wp = vec4( transformed, 1.0 ); vec3 nn = objectNormal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; nn = mat3( instanceMatrix ) * nn;
          #endif
          vWPb = ( modelMatrix * wp ).xyz; vWNb = normalize( mat3( modelMatrix ) * nn ); }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vWPb; varying vec3 vWNb; ${NOISE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        { vec3 N = normalize( vWNb ); float vert = 1.0 - step( 0.5, abs( N.y ) );
          vec2 tg = normalize( vec2( -N.z, N.x ) + 1e-5 ); float u = dot( vWPb.xz, tg ), v = vWPb.y, row = floor( v / 0.2 );
          float fw = max( fwidth( u ), fwidth( v ) ), fa = 1.0 - smoothstep( 0.02, 0.08, fw );
          float ex = abs( fract( u / 0.4 + 0.5 * mod( row, 2.0 ) ) - 0.5 ) * 0.4, ey = abs( fract( v / 0.2 ) - 0.5 ) * 0.2;
          float joint = 1.0 - smoothstep( 0.004, 0.009 + fw, min( 0.2 - ex, 0.1 - ey ) );
          float blk = fract( sin( dot( vec2( floor( u / 0.4 + 0.5 * mod( row, 2.0 ) ), row ), vec2( 12.9, 78.2 ) ) ) * 43758.5 );
          diffuseColor.rgb *= ( 0.92 + 0.12 * blk * fa ) * mix( 1.0, 0.72, joint * fa * vert );
          diffuseColor.rgb *= 0.9 + 0.12 * pnoise( vWPb.xz * 0.7 + v * 0.3 ); }`);
  };
  m.customProgramCacheKey = () => "village-block-wall";
  return m;
}

// 에어컨 실외기 한 벌 (인스턴스): 흰 철판 몸통 0.8 × 0.6 × 0.3 + 앞면 왼쪽 팬 격자(어두운 원 · 살) + 오른쪽 옆 배관 덮개 + 벽걸이 받침(위층) — 앞 = +z
export function acUnits(list) {
  if (!list.length) return null;
  const parts = [], col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  parts.push(col(new THREE.BoxGeometry(0.8, 0.6, 0.3).translate(0, 0.3, 0), [0.78, 0.79, 0.76]));
  parts.push(col(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 24).rotateX(Math.PI / 2).translate(-0.13, 0.3, 0.155), [0.16, 0.17, 0.17]));
  for (let k = -2; k <= 2; k++) parts.push(col(new THREE.BoxGeometry(0.43, 0.012, 0.012).translate(-0.13, 0.3 + k * 0.08, 0.168), [0.55, 0.56, 0.55]));
  parts.push(col(new THREE.BoxGeometry(0.1, 0.22, 0.08).translate(0.33, 0.24, 0.17), [0.7, 0.71, 0.69]));
  const g = mergeGeometriesSimple(parts);
  const br = col(new THREE.BoxGeometry(0.9, 0.04, 0.4).translate(0, -0.03, -0.03), [0.3, 0.31, 0.32]);
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }), list.length);
  const mb = new THREE.InstancedMesh(br, m.material, list.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  list.forEach((p, i) => { M.compose(new THREE.Vector3(p.x, p.y, p.z), Q.setFromAxisAngle(Y, p.yaw), S); m.setMatrixAt(i, M); mb.setMatrixAt(i, p.hang ? M : M.clone().scale(Z)); });
  for (const x of [m, mb]) { x.castShadow = true; x.receiveShadow = true; x.computeBoundingSphere(); }
  const grp = new THREE.Group(); grp.name = "에어컨 실외기"; grp.add(m, mb); return grp;
}
// 마을 공간 세부 부재 (인스턴스, 160m 구역마다 — 가까운 구역만 그림): 창턱 · 창 머리 · 옆 테 · 1층 방범창 · 현관 캐노피 · 발코니(바닥 + 난간) · 홈통.
//   셰이더가 벽에 칠하는 창(유리 · 창틀 · 커튼)과 같은 자리 — 벽에서 나와 그림자를 드리워 상자 벽이 납작해 보이지 않게 (2026-11-27). 앞 = +z (벽 바깥)
export function houseDetails(det) {
  if (!det || !(det.win.length + det.canopy.length + det.balc.length + (det.sign?.length || 0) + (det.prop?.length || 0))) return null;
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const merge = (list) => { const gs = list.map((g) => (g.index ? g.toNonIndexed() : g)); for (const g of gs) g.deleteAttribute("uv");
    let n = 0; for (const g of gs) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
    for (const g of gs) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); return g; };
  const G = {
    sill: merge([box(1, 0.055, 0.14, 0, -0.0275, 0.07), box(1, 0.03, 0.03, 0, -0.07, 0.125)]),           // 창턱 + 물끊기
    head: merge([box(1, 0.075, 0.06, 0, 0.0375, 0.03)]),                                                  // 창 머리 테
    side: merge([box(0.06, 1, 0.045, 0, 0.5, 0.0225)]),                                                   // 옆 테 (높이 = 창 높이)
    grille: merge([box(1, 0.03, 0.03, 0, 0, 0.09), box(1, 0.03, 0.03, 0, 1, 0.09), box(0.03, 1, 0.03, -0.5, 0.5, 0.09), box(0.03, 1, 0.03, 0.5, 0.5, 0.09),
      ...Array.from({ length: 8 }, (_, k) => box(0.014, 1, 0.014, -0.5 + (k + 1) / 9, 0.5, 0.09)), box(1, 0.016, 0.016, 0, 0.5, 0.09),
      box(0.03, 0.03, 0.09, -0.5, 0, 0.045), box(0.03, 0.03, 0.09, 0.5, 0, 0.045), box(0.03, 0.03, 0.09, -0.5, 1, 0.045), box(0.03, 0.03, 0.09, 0.5, 1, 0.045)]),   // 방범창 (테 · 세로 살 · 벽에 박는 다리)
    canopy: merge([box(1, 0.1, 1, 0, 0.05, 0.5), box(1, 0.04, 0.05, 0, -0.02, 0.975)]),                   // 현관 위 콘크리트 캐노피 + 앞 물끊기
    slab: merge([box(1, 0.16, 1, 0, -0.08, 0.5)]),                                                         // 발코니 바닥
    rail: merge([box(1, 0.05, 0.05, 0, 1.0, 0.975), box(0.05, 0.05, 1, -0.5, 1.0, 0.5), box(0.05, 0.05, 1, 0.5, 1.0, 0.5), box(1, 0.04, 0.04, 0, 0.12, 0.975),
      ...Array.from({ length: 11 }, (_, k) => box(0.018, 0.9, 0.018, -0.5 + k / 10, 0.56, 0.975)),
      ...[0.25, 0.5, 0.75].flatMap((zz) => [box(0.018, 0.9, 0.018, -0.5, 0.56, zz), box(0.018, 0.9, 0.018, 0.5, 0.56, zz)])]),        // 발코니 난간 (철 살)
    pipe: merge([new THREE.CylinderGeometry(0.045, 0.045, 1, 7).translate(0, 0.5, 0)]),
    unit: merge([box(1, 1, 1, 0, 0.5, 0)]),                                                               // 담 (블록 — 크기는 인스턴스로)
    cap: merge([box(1, 0.06, 1, 0, 0.03, 0)]),                                                            // 담 위 갓돌
    gate: merge([box(1, 1, 0.03, 0, 0.5, 0), ...Array.from({ length: 9 }, (_, k) => box(0.022, 1, 0.05, -0.45 + k * 0.1125, 0.5, 0)), box(1, 0.05, 0.06, 0, 0.975, 0), box(1, 0.05, 0.06, 0, 0.025, 0)]),   // 철 대문 (세로 살)
  };
  const M = {
    trim: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 }), sill: new THREE.MeshStandardMaterial({ color: 0xb9b5ab, roughness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.45, metalness: 0.6 }), conc: new THREE.MeshStandardMaterial({ color: 0xc8c5bd, roughness: 0.85 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.5, metalness: 0.1 }),
    gate: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.5 }), block: blockWallMaterial(),
    board: new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 }),                              // 간판 판 (아크릴 · 도장 — 밤에 판도 조금 비침)
  };
  M.board.onBeforeCompile = (sh) => { shareUniforms(sh);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLamp;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLamp * 0.35;"); };
  M.board.customProgramCacheKey = () => "village-sign-board";
  // 구역마다 인스턴스 목록
  const chunks = new Map(), key = (p) => `${Math.floor(p.x / 160)},${Math.floor(p.z / 160)}`;
  const add = (kind, p, mat, geo, col, mtx) => { const k = key(p); if (!chunks.has(k)) chunks.set(k, { c: new THREE.Vector3(), n: 0, L: {} }); const ch = chunks.get(k);
    const L = (ch.L[kind] ||= { geo, mat, m: [], c: [] }); L.m.push(mtx); L.c.push(col); ch.c.x += p.x; ch.c.y += p.y; ch.c.z += p.z; ch.n++; };
  const Y = new THREE.Vector3(0, 1, 0), mk = (x, y, z, yaw, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(sx, sy, sz));
  const WHITE = [1, 1, 1];
  for (const w of det.win) {
    const rx = Math.cos(w.yaw), rz = -Math.sin(w.yaw);                                                   // 벽 따라 (yaw 로 돌린 +x)
    add("sill", w, M.sill, G.sill, WHITE, mk(w.x, w.y, w.z, w.yaw, w.w + 0.18, 1, 1));
    add("head", w, M.trim, G.head, w.c, mk(w.x, w.y + w.h, w.z, w.yaw, w.w + 0.12, 1, 1));
    for (const sd of [-1, 1]) add("side", w, M.trim, G.side, w.c, mk(w.x + rx * sd * (w.w / 2 + 0.03), w.y, w.z + rz * sd * (w.w / 2 + 0.03), w.yaw, 1, w.h, 1));
    if (w.grille) add("grille", w, M.steel, G.grille, WHITE, mk(w.x, w.y, w.z, w.yaw, w.w + 0.06, w.h, 1));
  }
  for (const p of det.canopy) add("canopy", p, M.conc, G.canopy, WHITE, mk(p.x, p.y, p.z, p.yaw, p.w, 1, p.d));
  for (const p of det.balc) { add("slab", p, M.conc, G.slab, WHITE, mk(p.x, p.y, p.z, p.yaw, p.w, 1, p.d)); add("rail", p, M.steel, G.rail, WHITE, mk(p.x, p.y, p.z, p.yaw, p.w, 1, p.d)); }
  for (const p of det.pipe) add("pipe", p, M.pipe, G.pipe, WHITE, mk(p.x, p.y, p.z, 0, 1, p.h, 1));
  for (const p of det.rail || []) add("arail", p, M.trim, G.rail, [0.93, 0.93, 0.91], mk(p.x, p.y, p.z, p.yaw, p.w, 1, p.d));   // 아파트 창 난간
  for (const f of det.fence || []) {                                                                       // 담장 · 대문 기둥 · 대문
    if (f.k === "gate") { add("gate", f, M.gate, G.gate, f.c, mk(f.x, f.y + 0.06, f.z, f.yaw, f.w, f.h, 1)); continue; }
    add("fwall", f, M.block, G.unit, f.paint === 2 ? [0.62, 0.3, 0.23] : f.paint ? [0.93, 0.92, 0.88] : [0.68, 0.68, 0.66], mk(f.x, f.y - 0.3, f.z, f.yaw, f.w, f.h + 0.3, f.d));
    add("fcap", f, M.conc, G.cap, WHITE, mk(f.x, f.y + f.h, f.z, f.yaw, f.w + 0.04, 1, f.d + 0.08));
  }
  // 공간 앞 살림 (화분 · 고무 대야 · LPG 가스통 · 장독대) — 인스턴스 색 = 그 물건 색
  if (det.prop?.length) {
    const cyl = (rt, rb, h, seg, y) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, y, 0);
    G.pot = merge([cyl(0.17, 0.12, 0.3, 12, 0.15), cyl(0.18, 0.18, 0.03, 12, 0.29)]);
    G.potLeaf = merge([new THREE.IcosahedronGeometry(0.2, 1).scale(1, 0.8, 1).translate(0, 0.42, 0), new THREE.IcosahedronGeometry(0.13, 1).translate(0.1, 0.55, 0.05), new THREE.IcosahedronGeometry(0.12, 1).translate(-0.09, 0.5, -0.06)]);
    G.basin = merge([cyl(0.42, 0.34, 0.24, 18, 0.12), cyl(0.44, 0.44, 0.03, 18, 0.235)]);
    G.lpg = merge([cyl(0.155, 0.155, 0.95, 14, 0.5), new THREE.SphereGeometry(0.155, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.975, 0), cyl(0.05, 0.05, 0.12, 8, 1.15), cyl(0.12, 0.12, 0.06, 12, 0.03)]);
    const jp = [[0.0, 0], [0.16, 0], [0.24, 0.06], [0.3, 0.2], [0.31, 0.32], [0.27, 0.48], [0.19, 0.56], [0.17, 0.6], [0.0, 0.6]].map(([r, y]) => new THREE.Vector2(r, y));
    G.jar = merge([new THREE.LatheGeometry(jp, 18), cyl(0.21, 0.23, 0.07, 18, 0.62)]);           // 독 + 뚜껑
    G.jarbase = merge([box(2.3, 0.22, 1.35, 0, 0.11, 0)]);
    M.pot = new THREE.MeshStandardMaterial({ roughness: 0.78 }); M.leaf = new THREE.MeshStandardMaterial({ color: 0x4d7a35, roughness: 0.85 });
    M.rubber = new THREE.MeshStandardMaterial({ roughness: 0.5 }); M.lpg = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.55 });
    M.jar = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.05 });
    for (const p of det.prop) {
      const s = p.s || 1, y = p.y + (p.lift || 0), mx = mk(p.x, y, p.z, p.yaw, s, s, s);
      if (p.k === "pot") { add("pot", p, M.pot, G.pot, p.c, mx); add("potLeaf", p, M.leaf, G.potLeaf, [0.8 + 0.4 * ((p.x * 7.1) % 1 + 1) % 1, 1, 0.8], mx); }
      else if (p.k === "basin") add("basin", p, M.rubber, G.basin, p.c, mx);
      else if (p.k === "lpg") add("lpg", p, M.lpg, G.lpg, p.c, mk(p.x, p.y, p.z, p.yaw, 1, 1, 1));
      else if (p.k === "jar") add("jar", p, M.jar, G.jar, p.c, mx);
      else if (p.k === "jarbase") add("jarbase", p, M.conc, G.jarbase, p.c, mk(p.x, p.y, p.z, p.yaw, 1, 1, 1));
    }
  }
  // 꺾인 가게 건물 간판 (판 = 인스턴스 · 글자 = 업종 낱말 글자 그림을 판 앞 얇은 판에 — 밤에 빛남)
  const signTxt = [];
  if (det.sign?.length) {
    signAtlas(); G.board = merge([box(1, 1, 0.14, 0, 0.5, 0.07), box(1, 0.05, 0.16, 0, 1.0, 0.08), box(1, 0.05, 0.16, 0, 0, 0.08)]);
    const SCHEME = [[[0.96, 0.96, 0.94], [0.72, 0.08, 0.07]], [[0.1, 0.27, 0.6], [1, 1, 1]], [[0.7, 0.1, 0.09], [1, 1, 0.96]], [[0.16, 0.17, 0.18], [1, 0.86, 0.2]], [[0.07, 0.42, 0.26], [1, 1, 1]], [[0.96, 0.96, 0.94], [0.08, 0.2, 0.5]]];
    for (const s of det.sign) {
      const [bc, tc] = SCHEME[s.seed % SCHEME.length];
      add("board", s, M.board, G.board, bc, mk(s.x, s.y, s.z, s.yaw, s.w, s.h, 1));
      const qh = s.h * 0.86, full = qh * 16, qw = Math.min(s.w - 0.3, full);
      let row = s.seed % SIGN_WORDS.length;
      for (let k = 0; k < SIGN_WORDS.length && (signPx[row] / 1024) * full > qw - 0.3; k++) row = (row + 5) % SIGN_WORDS.length;   // 판에 들어가는 낱말
      signTxt.push({ s, row, qh, qw, u0: 0.5 - qw / full / 2, u1: 0.5 + qw / full / 2, tc });
    }
  }
  const grp = new THREE.Group(); grp.name = "마을 세부"; const list = []; let n = 0;
  if (signTxt.length) {
    const P = [], N = [], UV = [], C = [];
    for (const { s, row, qh, qw, u0, u1, tc } of signTxt) {
      const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), cy = s.y + s.h / 2, ox = s.x + fx * 0.145, oz = s.z + fz * 0.145;
      const v0 = 1 - (row + 1) / 16, v1 = 1 - row / 16;
      const cn = [[-qw / 2, -qh / 2, u0, v0], [qw / 2, -qh / 2, u1, v0], [qw / 2, qh / 2, u1, v1], [-qw / 2, qh / 2, u0, v1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { const [du, dv, uu, vv] = cn[i]; P.push(ox + rx * du, cy + dv, oz + rz * du); N.push(fx, 0, fz); UV.push(uu, vv); C.push(...tc); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere();
    const tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, alphaMap: signAtlas(), alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    tm.onBeforeCompile = (sh) => { shareUniforms(sh);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLamp;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLamp * 1.8;"); };
    tm.customProgramCacheKey = () => "village-sign-text";
    const tmesh = new THREE.Mesh(g, tm); tmesh.name = "가게 간판 글자"; tmesh.receiveShadow = true; grp.add(tmesh);
  }
  for (const ch of chunks.values()) {
    const g = new THREE.Group(); ch.c.divideScalar(Math.max(1, ch.n)); g.userData.c = ch.c;
    for (const L of Object.values(ch.L)) { const im = new THREE.InstancedMesh(L.geo, L.mat, L.m.length); const col = new THREE.Color();
      L.m.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, col.setRGB(...L.c[i])); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im); n += L.m.length; }
    grp.add(g); list.push(g);
  }
  let last = -1;
  grp.userData.instances = n;
  grp.userData.update = (cam, t) => { if (t - last < 0.5) return; last = t; for (const g of list) { const c = g.userData.c, d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); g.visible = d < (window.__mR ? window.__mR(160) : 340);
      const sh = d < 175; if (g.userData.sh !== sh) { g.userData.sh = sh; for (const im of g.children) im.castShadow = sh; } } };   // 그림자는 가까운 구역만 (가까운 그림자 칸 26 ~ 60m + 구역 반지름 — 멀리 있는 구역까지 한 장에 100번 넘게 그림자 판에 그렸음)
  return grp;
}
function mergeGeometriesSimple(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); return g;
}

// 가게 간판 글자 (2026-11-28 로드뷰 우암길 · 남부관광로: 1층 가게마다 간판 띠에 큰 글자) — 업종 낱말만 (실제 가게 이름 · 전화번호는 안 씀 — 실제 이름은 signs.js 가 OSM 으로)
//   16줄 × (1024 × 64) 글자 그림 한 장: R = 글자 덮개. 셰이더가 간판 띠 색에 맞춰 글자 색을 고름
const SIGN_WORDS = [["횟집", "활어회 · 매운탕"], ["카페", "COFFEE"], ["편의점", "24시"], ["식당", "백반 · 찌개"], ["약국", ""], ["부동산", "공인중개사"], ["치킨", "호프"], ["노래연습장", ""],
  ["민박", "펜션"], ["수산", "건어물"], ["분식", "김밥 · 떡볶이"], ["미용실", "HAIR"], ["슈퍼마켓", ""], ["철물", "건재 · 공구"], ["낚시", "미끼 · 얼음"], ["세탁소", ""]];
let signTex = null; const signPx = new Array(16).fill(1024);           // 줄마다 글자 폭 (그림 화소 — 1024 = 한 줄 전체)
function signAtlas() {
  if (signTex) return signTex;
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 1024; const g = cv.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 1024); g.fillStyle = "#fff"; g.textBaseline = "middle";
  SIGN_WORDS.forEach(([a, b], r) => { const y = r * 64 + 33;
    g.font = "900 46px 'Noto Sans KR', 'Malgun Gothic', sans-serif"; const wa = g.measureText(a).width;
    g.font = "700 26px 'Noto Sans KR', 'Malgun Gothic', sans-serif"; const wb = b ? g.measureText(b).width + 34 : 0;
    const x0 = 512 - (wa + wb) / 2; signPx[r] = wa + wb;
    g.font = "900 46px 'Noto Sans KR', 'Malgun Gothic', sans-serif"; g.fillText(a, x0, y);
    if (b) { g.font = "700 26px 'Noto Sans KR', 'Malgun Gothic', sans-serif"; g.fillText(b, x0 + wa + 34, y + 3); } });
  signTex = new THREE.CanvasTexture(cv); signTex.anisotropy = 4; signTex.colorSpace = THREE.NoColorSpace; return signTex;
}

// 건물 재질 — 벽: 질감 + 층마다 창(창틀 · 유리 · 창턱) · 1층 문 · 아래 0.5m 걸레받이 / 지붕: 골강판(색) · 옥상(초록 칠 · 콘크리트) / 그 밖: 색
export function villageMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh);
    Object.assign(sh.uniforms, { tBD: { value: tex.diff }, tBN: { value: tex.nor }, tBA: { value: tex.arm }, tSign: { value: signAtlas() } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aInfo; attribute vec2 aExtra; varying vec4 vInfo; varying vec2 vExtra; varying vec2 vUvF; varying vec3 vWP; varying vec3 vWN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n vInfo = aInfo; vExtra = aExtra; vUvF = uv; vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * objectNormal );");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec4 vInfo; varying vec2 vExtra; varying vec2 vUvF; varying vec3 vWP; varying vec3 vWN;
        uniform highp sampler2DArray tBD, tBN, tBA; uniform sampler2D tSign;
        ${NOISE_GLSL}
        vec3 bTN; float bRough; float bMetal; float bAO; vec3 bWin = vec3( 0.0 ); uniform float uNight; uniform float uLamp; uniform float uWet;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        int kind = int( vInfo.x + 0.5 ); float layer = vInfo.y; float L = vInfo.z; float seed = vInfo.w;
        vec3 dPwx = dFdx( vWP ), dPwy = dFdy( vWP ); vec2 dUwx = dFdx( vUvF ), dUwy = dFdy( vUvF );   // (가지 밖에서 — 창 속 방의 벽 방향)
        vec2 uvw = vUvF;
        float sc = layer < 0.5 ? 1.0 : layer < 1.5 ? 1.0 : layer < 2.5 ? 3.0 : layer < 3.5 ? 2.09 : layer < 4.5 ? 2.7 : 2.5;   // 사진 한 장의 실제 크기 m (Poly Haven dimensions — 예전 1.6 · 2.6 · 2.6 · 1.3 · 1.8 · 3.0: 벽돌이 1.6배 크고 골강판 골이 2/3 로 촘촘했음)
        vec2 tu = uvw / sc + vec2( seed * 0.137, seed * 0.071 );
        vec3 tc = texture( tBD, vec3( tu, layer ) ).rgb, tn = texture( tBN, vec3( tu, layer ) ).rgb * 2.0 - 1.0, ta = texture( tBA, vec3( tu, layer ) ).rgb;
        vec3 alb = tc * vColor.rgb * ( layer < 0.5 ? 1.35 : layer < 1.5 ? 1.3 : layer < 2.5 ? 1.12 : layer < 3.5 ? 1.6 : 1.0 ); float rough = ta.g, metal = 0.0; bAO = ta.r; bTN = tn;   // 미장 벽은 밝게 (실제 마을의 흰 · 옅은 칠)
        if ( kind == 0 ) {
          alb = vColor.rgb * mix( vec3( layer < 0.5 ? 0.66 : 0.98 ), alb / max( vColor.rgb, vec3( 0.02 ) ), layer < 0.5 ? 0.55 : layer > 2.5 ? 0.35 : 0.2 );   // 칠 · 미장 벽: 고른 색 + 옅은 결 (벽돌은 조금 더)
          float wk = floor( vExtra.x / 10000.0 ), dav = step( 2.5, wk ), apt = max( step( 0.5, wk ) * step( wk, 1.5 ), dav ), gls = step( 1.5, wk ) * step( wk, 2.5 ), exX = vExtra.x - 10000.0 * wk;   // 1 = 아파트(넓은 3분할 창 · 난간) · 2 = 통유리 (2026-11-28)
          float fh = mod( exX, 100.0 ), nfl = floor( exX / 100.0 ) - 1.0, v = uvw.y, u = uvw.x;      // nfl = 창을 그릴 층 수 (−1 = 제한 없음) — 2026-11-27: 난간벽 · 박공 삼각형 · 덜 찬 맨 위층에 잘린 창이 그려지던 것
          float fl = floor( v / fh ), fy = v - fl * fh, rowOK = nfl < -0.5 ? 1.0 : step( fl, nfl - 0.5 );
          if ( apt > 0.5 && dav < 0.5 ) { float og = fract( seed * 0.173 ); alb *= fl < 1.5 ? mix( vec3( 0.82, 0.66, 0.42 ), vec3( 0.7, 0.6, 0.5 ), step( 0.5, og ) ) / max( vColor.rgb, vec3( 0.05 ) ) : vec3( 0.95, 0.94, 0.9 ) / max( vColor.rgb, vec3( 0.05 ) ); }
          if ( dav > 0.5 && fl < 0.5 ) { vec2 tb = uvw / 1.0 + vec2( seed * 0.137, seed * 0.071 ); alb = texture( tBD, vec3( tb, 0.0 ) ).rgb * vec3( 1.0, 0.88, 0.82 ) * 1.3; }   // 다비치콘도 1층 = 붉은 벽돌 (로드뷰)
          float shop = step( 999.0, vExtra.y ), dpos = vExtra.y - 1000.0 * shop;            // 1층 가게 벽 (문 자리 + 1000)
          float EDG = 0.6, Lw = max( L - 2.0 * EDG, 0.1 ), ue = u - EDG;            // 창은 벽 양 끝 0.6m 안쪽에만 나눠 놓음 (2026-12-03 사용자: 건물 가장자리 · 모서리에 창이 걸림) — JS 창틀 · 실외기와 같은 식
          float n = max( 1.0, floor( ( Lw - 0.3 ) / 2.7 ) ), pitch = Lw / n;
          float lu = mod( ue, pitch ) - pitch * 0.5, edgeOK = step( EDG, u ) * step( u, L - EDG ) * step( 1.6, Lw );
          float hw = apt > 0.5 ? min( 1.3, pitch * 0.42 ) : gls > 0.5 ? min( 1.3, pitch * 0.44 ) : min( 0.72, pitch * 0.33 ) * ( 0.85 + 0.3 * fract( seed * 0.37 ) );
          float wb = apt > 0.5 ? 0.55 : gls > 0.5 ? 0.75 : 0.9, wt = apt > 0.5 ? min( fh - 0.35, 2.4 ) : gls > 0.5 ? min( fh - 0.4, 2.5 ) : min( fh - 0.45, 2.15 );
          float inWin = step( abs( lu ), hw ) * step( wb, fy ) * step( fy, wt ) * step( 0.0, v ) * edgeOK * step( L, 199.0 ) * ( 1.0 - shop * ( 1.0 - step( 0.5, fl ) ) ) * rowOK;
          float frame = inWin * ( 1.0 - step( abs( lu ), hw - 0.06 ) * step( wb + 0.06, fy ) * step( fy, wt - 0.06 ) );
          float mull = inWin * ( 1.0 - step( 0.025, abs( lu ) ) ) * step( 1.4, hw * 2.0 );
          if ( apt > 0.5 ) mull = inWin * max( 1.0 - step( 0.024, abs( abs( lu ) - hw / 3.0 ) ), 1.0 - step( 0.024, abs( fy - ( wb + ( wt - wb ) * 0.74 ) ) ) );   // 세 쪽 + 위 가로 창살
          float sill = step( abs( lu ), hw + 0.06 ) * step( wb - 0.07, fy ) * step( fy, wb ) * step( 0.0, v ) * step( L, 199.0 ) * rowOK * edgeOK;
          // 큰 건물 · 꺾인 건물(창 줄 월드 좌표)
          if ( L > 199.0 ) { ue = u; float fx = fract( u / 3.0 ); lu = ( fx - 0.5 ) * 3.0; hw = apt > 0.5 ? 1.2 : gls > 0.5 ? 1.25 : 0.66; pitch = 3.0;
            inWin = step( abs( lu ), hw ) * step( wb, fy ) * step( fy, wt ) * step( 0.5, v ) * rowOK;   // 꺾인 건물 창도 창틀 · 가운데 살 · 창턱 (2026-11-27 — 예전엔 테 없는 검은 네모)
            frame = inWin * ( 1.0 - step( abs( lu ), hw - 0.06 ) * step( wb + 0.06, fy ) * step( fy, wt - 0.06 ) );
            mull = apt > 0.5 ? inWin * max( 1.0 - step( 0.024, abs( abs( lu ) - hw / 3.0 ) ), 1.0 - step( 0.024, abs( fy - ( wb + ( wt - wb ) * 0.74 ) ) ) ) : inWin * ( 1.0 - step( 0.025, abs( lu ) ) );
            sill = step( abs( lu ), hw + 0.06 ) * step( wb - 0.07, fy ) * step( fy, wb ) * step( 0.5, v ) * rowOK; }
          float door = 0.0;
          if ( vExtra.y >= 0.0 && shop < 0.5 ) door = step( abs( u - dpos ), 0.55 ) * step( 0.0, v ) * step( v, 2.1 );
          float wid = floor( ue / pitch ) + fl * 7.0 + seed;
          float cur = ph12( vec2( wid, seed ) );
          vec3 frameC = mix( vec3( 0.85, 0.86, 0.85 ), vec3( 0.2, 0.21, 0.22 ), step( 0.7, fract( seed * 0.61 ) ) );
          // 창 = 유리 너머 방 (인테리어 매핑 — Joost van Dongen 2008 방식, 2026-11-29 마을 실사화): 창마다 폭 RW · 깊이 Dp · 층고 높이의 방 상자를 시선 광선으로 잘라
          //   뒷벽(가구 · 액자) · 옆벽(장롱) · 바닥(장판 · 마루) · 천장(등) — 낮에는 바깥 빛을 조금 받아 어둑하게, 밤에는 켠 방만 불빛(방 색 × 등 색).
          //   유리 자체는 거의 검게 두고 반사(환경광 — 하늘 · 비스듬히 볼수록 많이)는 재질이 그림. 예전엔 평평한 남색 판 + 위로 갈수록 푸른 가짜 반사였음.
          vec3 Nw = normalize( vWN ); if ( dot( Nw, cameraPosition - vWP ) < 0.0 ) Nw = -Nw;
          vec3 Tw = normalize( cross( vec3( 0.0, 1.0, 0.0 ), Nw ) + vec3( 1e-5, 0.0, 0.0 ) );
          float sgn = dot( dPwx, Tw ) * dUwx.x + dot( dPwy, Tw ) * dUwy.x < 0.0 ? -1.0 : 1.0;      // 벽 u 가 늘어나는 쪽 = Tw 인지
          vec3 Vd = normalize( vWP - cameraPosition ), rd = vec3( dot( Vd, Tw ) * sgn, Vd.y, max( -dot( Vd, Nw ), 0.03 ) );
          float RW = max( pitch, 2.0 * hw + 0.8 ), Dp = 2.4 + 2.4 * fract( cur * 3.3 );
          vec3 ro = vec3( lu, fy, 0.0 );
          float sx_ = rd.x >= 0.0 ? 1.0 : -1.0, sy_ = rd.y >= 0.0 ? 1.0 : -1.0;
          float tX = ( sx_ * 0.5 * RW - ro.x ) / ( sx_ * max( abs( rd.x ), 1e-4 ) );
          float tY = ( ( sy_ > 0.0 ? fh - 0.02 : 0.0 ) - ro.y ) / ( sy_ * max( abs( rd.y ), 1e-4 ) );
          float tZ = Dp / rd.z, th = min( tX, min( tY, tZ ) ); vec3 hp = ro + rd * th;
          float rk = fract( cur * 11.3 );
          vec3 wallC = rk < 0.3 ? vec3( 0.6, 0.58, 0.53 ) : rk < 0.55 ? vec3( 0.64, 0.6, 0.5 ) : rk < 0.75 ? vec3( 0.54, 0.58, 0.54 ) : rk < 0.9 ? vec3( 0.64, 0.55, 0.52 ) : vec3( 0.5, 0.5, 0.52 );
          vec3 rc; float lampS = 0.0;
          if ( th == tZ ) { rc = wallC * 0.92;
            float fu = step( hp.y, 0.85 ) * step( abs( hp.x - RW * 0.24 * ( fract( cur * 5.7 ) - 0.5 ) ), RW * 0.28 ) * step( 0.25, fract( cur * 2.9 ) );   // 소파 · 수납장
            rc = mix( rc, vec3( 0.16, 0.13, 0.11 ), fu );
            float pic = step( abs( hp.x + RW * 0.1 ), 0.35 ) * step( abs( hp.y - 1.55 ), 0.25 ) * step( 0.6, fract( cur * 8.3 ) ) * ( 1.0 - fu );   // 액자 · 달력
            rc = mix( rc, vec3( 0.25, 0.3, 0.33 ), pic ); }
          else if ( th == tX ) { rc = wallC * 0.76;
            float wr = step( 0.5, hp.z ) * step( hp.z, 1.5 ) * step( hp.y, 1.95 ) * step( 0.5, fract( cur * 4.3 ) );   // 장롱
            rc = mix( rc, vec3( 0.36, 0.27, 0.19 ), wr ); }
          else if ( sy_ < 0.0 ) rc = fract( cur * 6.1 ) < 0.6 ? vec3( 0.44, 0.31, 0.13 ) : vec3( 0.3, 0.19, 0.1 );   // 노란 장판 · 마루
          else { rc = vec3( 0.7, 0.69, 0.66 ); lampS = 1.0 - smoothstep( 0.18, 0.32, max( abs( hp.x ), abs( hp.z - Dp * 0.45 ) ) ); }
          rc *= mix( 1.0, 0.5, clamp( hp.z / Dp, 0.0, 1.0 ) );                                   // 창에서 멀수록 어둡게
          // 커튼 · 블라인드 (유리 바로 뒤 — 방보다 앞)
          float ck = fract( cur * 5.3 ), side = step( 0.5, fract( cur * 9.1 ) ) * 2.0 - 1.0;
          float drape = step( 0.45, ck ) * step( ck, 0.8 ) * smoothstep( hw * 0.25, hw * 0.3, lu * side + hw * 0.5 * fract( cur * 2.7 ) );
          float gy01 = clamp( ( fy - wb ) / max( wt - wb, 0.1 ), 0.0, 1.0 );
          float blind = step( 0.8, ck ) * step( 0.35 + 0.5 * fract( cur * 4.1 ), gy01 );
          rc = mix( rc, vec3( 0.62, 0.6, 0.55 ) * ( 0.82 + 0.18 * sin( lu * 46.0 + cur * 20.0 ) ), drape * 0.9 ); lampS *= 1.0 - drape;
          rc = mix( rc, vec3( 0.55, 0.55, 0.52 ) * ( 0.75 + 0.25 * step( 0.5, fract( fy * 22.0 ) ) ), blind * 0.95 ); lampS *= 1.0 - blind;
          // 창 깊이: 벽 두께만큼 들어간 유리 — 위 · 한쪽 문설주 그늘
          float rec = max( smoothstep( wt - 0.16, wt - 0.05, fy ), smoothstep( hw - 0.15, hw - 0.05, lu * ( fract( seed * 0.29 ) < 0.5 ? 1.0 : -1.0 ) ) );
          float lit = step( 0.55, cur ), cool = step( 0.6, fract( cur * 7.31 ) );
          vec3 wc = mix( vec3( 1.0, 0.7, 0.4 ), vec3( 0.82, 0.9, 1.0 ), cool );
          vec3 dayI = rc * vec3( 1.0, 0.97, 0.92 ) * 0.13 * ( 1.0 - 0.6 * clamp( hp.z / Dp, 0.0, 1.0 ) ) * ( 1.0 - uNight ) * ( 1.0 - 0.55 * rec );   // 낮: 방 안은 바깥보다 훨씬 어두움 (사진에서 창이 어둑한 까닭)
          vec3 nightI = ( rc * 1.4 + lampS * 2.5 ) * wc * lit * ( 0.5 + 0.5 * fract( cur * 13.7 ) ) * uLamp;
          vec3 roomI = ( dayI + nightI + rc * 0.012 ) * ( gls > 0.5 ? vec3( 0.55, 0.7, 0.85 ) : vec3( 0.93, 0.96, 1.0 ) );
          bWin = roomI * inWin * ( 1.0 - max( frame, mull ) );
          alb = mix( alb, vec3( 0.012 ), inWin ); rough = mix( rough, 0.05, inWin ); bTN = mix( bTN, vec3( 0.0, 0.0, 1.0 ), max( inWin, door ) );
          { float ar = apt * inWin * step( 0.5, fl ) * step( 199.0, L ) * max( 1.0 - step( 0.03, abs( fy - 1.0 ) ), max( 1.0 - step( 0.018, abs( fy - 0.78 ) ), ( 1.0 - step( 0.012, abs( fract( lu / 0.14 ) - 0.5 ) * 0.14 ) ) * step( fy, 1.0 ) ) );
            alb = mix( alb, vec3( 0.9, 0.9, 0.88 ), ar ); rough = mix( rough, 0.4, ar ); }                // 꺾인 아파트: 창 난간 (상자 아파트는 진짜 난간 부재 — houseDetails)
          alb = mix( alb, frameC, max( frame, mull ) ); rough = mix( rough, 0.4, max( frame, mull ) );
          alb = mix( alb, vec3( 0.55, 0.55, 0.53 ), sill * ( 1.0 - inWin ) );
          alb = mix( alb, mix( vec3( 0.16, 0.1, 0.07 ), vec3( 0.32, 0.33, 0.35 ), step( 0.5, fract( seed * 0.83 ) ) ), door ); rough = mix( rough, 0.45, door ); metal = mix( metal, 0.3, door * step( 0.5, fract( seed * 0.83 ) ) );
          // 낡음: 창턱 밑으로 흘러내린 빗물 자국 · 층 사이 띠(슬래브 줄) · 벽 끝 홈통 · 벽 위쪽 처마 밑 물때
          { float notWD = ( 1.0 - inWin ) * ( 1.0 - door ) * step( L, 199.0 );
            float below = step( fy, wb - 0.07 ) * smoothstep( wb - 1.1, wb - 0.07, fy ) * step( abs( lu ), hw + 0.1 );
            float st = below * smoothstep( 0.35, 0.8, pnoise( vec2( u * 9.0 + seed, fl * 3.1 ) ) ) * ( 0.5 + 0.5 * pnoise( vec2( u * 31.0, fy * 2.0 ) ) );
            alb *= 1.0 - 0.3 * st * notWD;
            float band = ( 1.0 - smoothstep( 0.0, 0.05, fy ) ) * step( 0.5, fl ) * step( fract( seed * 0.47 ), 0.6 );
            alb *= 1.0 - 0.22 * band * notWD; bTN = mix( bTN, normalize( vec3( 0.0, -0.5, 1.0 ) ), band * notWD * 0.6 );
            float pipe = ( 1.0 - smoothstep( 0.03, 0.05, abs( u - ( L - 0.32 ) ) ) ) * step( 0.6, L ) * step( L, 199.0 ) * step( fract( seed * 0.19 ), 0.7 );
            alb = mix( alb, vec3( 0.5, 0.5, 0.48 ) * ( 0.75 + 0.5 * smoothstep( -0.05, 0.05, u - ( L - 0.32 ) ) ), pipe * ( 1.0 - door ) ); rough = mix( rough, 0.5, pipe );
            float soot = pnoise( vec2( u * 0.7 + seed * 3.0, v * 0.18 ) ) * pnoise( vec2( u * 4.0, v * 0.6 + seed ) );
            alb *= 1.0 - 0.1 * smoothstep( 0.18, 0.5, soot ) * notWD;
            // 노란 도시가스 배관 (한국 마을 공간 벽의 그것 — 로드뷰 2025-01): 벽 앞쪽 0.35m 에서 땅 → 지붕 세로 관 + 층마다 천장 밑 가로 관 1.2m + 1층 계량기 함
            if ( fract( seed * 0.53 + L * 0.11 ) < 0.08 && L < 199.0 ) {
              float pu = 0.35 + 0.2 * fract( seed * 0.71 ), pr = 0.025;
              float vP = ( 1.0 - smoothstep( pr - 0.006, pr + 0.006, abs( u - pu ) ) ) * step( 0.25, v );
              float hP = ( 1.0 - smoothstep( pr - 0.006, pr + 0.006, abs( fy - ( fh - 0.28 ) ) ) ) * step( pu, u ) * step( u, pu + 1.2 ) * ( 1.0 - inWin );
              float box = step( pu + 0.08, u ) * step( u, pu + 0.42 ) * step( 1.25, v ) * step( v, 1.62 );
              float gp = max( vP, hP ) * ( 1.0 - door );
              float side = vP > hP ? ( u - pu ) / pr : ( fy - ( fh - 0.28 ) ) / pr;
              alb = mix( alb, vec3( 0.78, 0.56, 0.04 ) * ( 0.85 + 0.3 * ( 1.0 - abs( side ) ) ), gp ); rough = mix( rough, 0.35, gp );
              bTN = mix( bTN, normalize( vP > hP ? vec3( side * 0.8, 0.0, 1.0 ) : vec3( 0.0, side * 0.8, 1.0 ) ), gp );
              alb = mix( alb, vec3( 0.6, 0.61, 0.6 ) * ( 0.9 + 0.1 * step( 0.5, fract( v * 9.0 ) ) ), box * ( 1.0 - door ) * ( 1.0 - inWin ) ); rough = mix( rough, 0.45, box ); } }
          // 1층 가게: 통유리 진열창(알루미늄 틀 1.2m 마다 · 가운데 유리문) + 위 간판 띠(무늬 없는 패널 — 흰 · 짙은 회색 · 남색 · 나무) — 밤에는 가게 불
          if ( shop > 0.5 ) {
            float top = fh - 0.85, gz = step( 0.12, v ) * step( v, top ) * step( 0.3, u ) * step( u, L - 0.3 );
            float mu = abs( mod( u - 0.3, 1.2 ) - 0.6 ), fr2 = gz * max( 1.0 - step( 0.035, 0.6 - mu ), max( 1.0 - step( 0.05, v - 0.12 ), max( 1.0 - step( 0.05, top - v ), step( abs( u - dpos ), 0.05 ) ) ) );
            float hS = fract( seed * 0.43 ), lit2 = step( 0.35, hS );
            vec3 sg = hS < 0.3 ? vec3( 0.82, 0.82, 0.8 ) : hS < 0.55 ? vec3( 0.16, 0.17, 0.19 ) : hS < 0.8 ? vec3( 0.12, 0.17, 0.3 ) : vec3( 0.34, 0.22, 0.13 );
            float band2 = step( top + 0.08, v ) * step( v, fh - 0.12 ) * step( 0.2, u ) * step( u, L - 0.2 );
            vec3 inside = mix( vec3( 0.05, 0.05, 0.05 ), vec3( 0.2, 0.19, 0.17 ), smoothstep( 0.4, 1.6, v ) * 0.6 ) + vec3( 0.14, 0.18, 0.24 ) * smoothstep( 0.6, 2.4, v ) * ( 1.0 - uNight );
            alb = mix( alb, inside, gz ); rough = mix( rough, 0.05, gz ); bTN = mix( bTN, vec3( 0.0, 0.0, 1.0 ), max( gz, band2 ) );
            alb = mix( alb, vec3( 0.55, 0.56, 0.57 ), fr2 ); rough = mix( rough, 0.35, fr2 ); metal = mix( metal, 0.6, fr2 );
            alb = mix( alb, sg, band2 ); rough = mix( rough, 0.3, band2 );
            { float b0 = top + 0.08, bh = max( fh - 0.12 - b0, 0.2 ), cw = min( L - 0.6, bh * 16.0 ), sh2 = cw / ( bh * 16.0 );   // 간판 글자 (가운데 · 띠보다 좁은 벽은 글자를 줄임)
              float sx = 0.5 - ( u - L * 0.5 ) / cw,   /* (벽 u 는 밖에서 볼 때 오른쪽 → 왼쪽 — 글자가 뒤집히지 않게) */ sy = ( ( v - b0 ) / bh - 0.5 ) / sh2 + 0.5, row = floor( fract( seed * 0.731 ) * 16.0 );
              float tm = texture2D( tSign, vec2( clamp( sx, 0.0, 1.0 ), 1.0 - ( row + 1.0 - clamp( sy, 0.02, 0.98 ) ) / 16.0 ) ).r * band2 * step( 0.0, sx ) * step( sx, 1.0 ) * step( 0.0, sy ) * step( sy, 1.0 );
              float lb = dot( sg, vec3( 0.3, 0.59, 0.11 ) ), tk = fract( seed * 0.377 );
              vec3 tcol = lb > 0.5 ? ( tk < 0.5 ? vec3( 0.62, 0.05, 0.05 ) : vec3( 0.06, 0.12, 0.35 ) ) : ( tk < 0.6 ? vec3( 0.95, 0.95, 0.93 ) : vec3( 0.98, 0.78, 0.12 ) );
              alb = mix( alb, tcol, tm ); bWin += tcol * tm * lit2 * uLamp * 2.2; }
            bWin += vec3( 1.0, 0.86, 0.66 ) * gz * ( 1.0 - fr2 ) * lit2 * uLamp * 1.6 * ( 0.6 + 0.4 * smoothstep( 0.2, 2.0, v ) );
          }
          // 벽 세부 (2026-11-29 24차 — 로드뷰의 율포 공간: 칠한 기둥 · 슬래브 끝 띠, 1층 아랫벽 붙임돌 · 타일, 지붕에서 흘러내린 물때 · 덧칠 자국 · 북쪽 벽 밑 습기)
          float wsOn = 0.0;
          if ( apt < 0.5 && gls < 0.5 ) {                                                             // (꺾인 건물도 — 기둥 띠는 벽 끝을 아는 상자 공간만)
            float notWD2 = ( 1.0 - inWin ) * ( 1.0 - door ) * ( 1.0 - sill * ( 1.0 - inWin ) );
            float hs = fract( seed * 0.917 ), age = 0.35 + 0.65 * fract( seed * 0.443 ), fwu = max( fwidth( u ), 1e-4 ), fwv = max( fwidth( v ), 1e-4 );
            float topV = nfl < -0.5 ? 1e4 : max( nfl, 1.0 ) * fh + 0.5;                                                   // 벽 꼭대기 (어림 — 층 수 × 층고 + 난간)
            // ① 기둥 · 슬래브 띠 (라멘조 2 · 3층 공간 절반): 벽 양 끝 0.28m 기둥 · 층 바닥 0.2m 띠를 밝은 칠 · 짙은 칠로, 가장자리는 모서리 빛을 받게 법선을 조금 꺾음
            if ( hs < 0.5 && nfl > 0.5 && L < 199.0 ) {
              float cw = 0.28, colm = max( 1.0 - smoothstep( cw - fwu, cw + fwu, u ), smoothstep( L - cw - fwu, L - cw + fwu, u ) );
              float slabB = step( 0.5, fl ) * ( 1.0 - smoothstep( 0.2 - fwv, 0.2 + fwv, fy ) ) * step( v, topV );
              float topB = smoothstep( topV - 0.55 - fwv, topV - 0.55 + fwv, v );                        // 난간벽 · 지붕 끝 띠
              float tr = max( max( colm, slabB ), topB ) * ( 1.0 - shop * ( 1.0 - step( 0.5, fl ) ) );
              vec3 trC = fract( seed * 0.311 ) < 0.6 ? vec3( 0.88, 0.88, 0.86 ) : vColor.rgb * 0.74;
              alb = mix( alb, trC * ( 0.95 + 0.07 * pnoise( vec2( u * 3.0, v * 3.0 ) + seed ) ), tr * notWD2 );
              float eU = ( 1.0 - smoothstep( 0.0, 0.03, abs( u - cw ) ) ) - ( 1.0 - smoothstep( 0.0, 0.03, abs( u - ( L - cw ) ) ) );
              float eV = ( 1.0 - smoothstep( 0.0, 0.03, abs( fy - 0.2 ) ) ) * step( 0.5, fl ) - ( 1.0 - smoothstep( 0.0, 0.03, abs( fy ) ) ) * step( 0.5, fl );
              bTN = normalize( bTN + vec3( -eU * 0.9, eV * 0.9, 0.0 ) * notWD2 );
            }
            // ② 1층 아랫벽 붙임 (가게 아닌 공간 55%): 화강석 판 600 × 300 · 붉은 벽돌 타일 · 짙은 석재 — 창턱 아래 0.85m, 위에 돌 두겁
            float wsK = fract( seed * 0.653 );
            if ( shop < 0.5 && wsK < 0.55 && v < 0.92 && ( L < 199.0 || layer < 0.5 ) ) {
              float wh = 0.85, inW = step( v, wh ) * step( 0.0, v ) * ( 1.0 - door );
              vec2 tsz = wsK < 0.22 ? vec2( 0.6, 0.3 ) : wsK < 0.42 ? vec2( 0.21, 0.065 ) : vec2( 0.4, 0.2 );
              vec2 g = vec2( u, v ) / tsz; float rw = floor( g.y ); g.x += 0.5 * mod( rw, 2.0 ); vec2 ti = floor( g ), f = fract( g );
              float jw = wsK < 0.22 || wsK >= 0.42 ? 0.006 : 0.009;
              float jx = min( f.x, 1.0 - f.x ) * tsz.x, jy = min( f.y, 1.0 - f.y ) * tsz.y;
              float jnt = 1.0 - smoothstep( jw, jw + fwu * 1.2, jx ) * smoothstep( jw, jw + fwv * 1.2, jy );
              float tn = ph12( ti + seed );
              vec3 stC = wsK < 0.22 ? mix( vec3( 0.6, 0.59, 0.56 ), vec3( 0.7, 0.68, 0.64 ), tn ) * ( 0.9 + 0.12 * pnoise( vec2( u, v ) * 40.0 ) )
                       : wsK < 0.42 ? mix( vec3( 0.42, 0.2, 0.13 ), vec3( 0.56, 0.3, 0.2 ), tn ) * ( 0.88 + 0.14 * pnoise( vec2( u, v ) * 25.0 ) )
                       : mix( vec3( 0.2, 0.2, 0.21 ), vec3( 0.3, 0.29, 0.28 ), tn ) * ( 0.9 + 0.12 * pnoise( vec2( u, v ) * 30.0 ) );
              vec3 jC = wsK < 0.22 || wsK >= 0.42 ? vec3( 0.48, 0.47, 0.45 ) : vec3( 0.66, 0.64, 0.6 );
              vec3 wsC = mix( stC, jC, jnt );
              float capS = step( wh, v ) * step( v, wh + 0.045 ) * ( 1.0 - door );                       // 두겁 (돌 띠 — 위를 보는 면)
              alb = mix( alb, wsC, inW ); alb = mix( alb, vec3( 0.66, 0.65, 0.62 ), capS );
              rough = mix( rough, wsK < 0.22 ? 0.45 : wsK < 0.42 ? 0.8 : 0.35, inW );
              bTN = mix( bTN, normalize( vec3( 0.0, 0.0, 1.0 ) + vec3( 0.0, jnt * ( f.y < 0.5 ? -0.4 : 0.4 ), 0.0 ) ), inW );
              bTN = mix( bTN, normalize( vec3( 0.0, 0.9, 0.5 ) ), capS );
              wsOn = inW;
            }
            // ③ 지붕 · 난간 끝에서 흘러내린 물때 (나이 든 집일수록) · ④ 덧칠 자국 · ⑤ 북쪽 벽 밑 습기 · 이끼
            float sN = smoothstep( 0.42, 0.78, pnoise( vec2( u * 1.7 + seed * 5.0, 0.37 ) ) ) * ( 0.55 + 0.45 * pnoise( vec2( u * 13.0 + seed, v * 0.35 ) ) );
            float rain = smoothstep( topV - 3.2 - 1.5 * fract( seed * 0.71 ), topV - 0.25, v ) * sN * age;
            alb *= 1.0 - 0.15 * rain * notWD2 * ( 1.0 - wsOn );
            float ptc = smoothstep( 0.6, 0.64, pnoise( vec2( u * 0.32, v * 0.45 ) + seed * 1.7 ) ) * step( 0.5, fract( seed * 0.27 ) );
            alb *= mix( 1.0, 1.06 - 0.12 * fract( seed * 0.59 ), ptc * notWD2 * ( 1.0 - wsOn ) );
            vec3 wn = normalize( vWN ); float north = clamp( -wn.z, 0.0, 1.0 );
            float damp = ( 1.0 - smoothstep( 0.0, 0.7 + 0.5 * pnoise( vec2( u * 2.0, seed ) ), v ) ) * ( 0.3 + 0.7 * north ) * age * smoothstep( 0.3, 0.7, pnoise( vec2( u * 3.0, v * 2.0 ) + seed ) );
            alb = mix( alb, alb * vec3( 0.7, 0.76, 0.62 ), damp * 0.6 * ( 1.0 - door ) );
          }
          float plinth = ( 1.0 - step( 0.32, v ) ) * step( -0.25, v ) * ( 1.0 - shop ) * ( 1.0 - wsOn );   /* (2026-12-09 로드뷰: 바닥 아래 기초 벽까지 통째로 짙은 띠였음 — 밑단 한 줄만) */
          alb = mix( alb, alb * 0.72 + vec3( 0.04 ), plinth * ( 1.0 - door ) );
          alb *= 1.0 - 0.18 * ( 1.0 - smoothstep( 0.0, 1.4, v ) ) * ( 1.0 - door );          // 아래쪽 때
          alb *= 0.92 + 0.1 * pnoise( vec2( u * 0.4, v * 0.25 ) + seed );
        } else if ( kind == 2 ) {   // 경사 지붕: 질감은 밝기 변화만 (녹 색이 칠 색을 덮지 않게) — 칠 색 = 꼭짓점 색 (위성사진의 실제 지붕 색 또는 정한 색)
          metal = 0.35; rough = clamp( ta.g * 0.9, 0.3, 0.9 );
          alb = vColor.rgb * clamp( dot( tc, vec3( 0.299, 0.587, 0.114 ) ) / 0.3, 0.55, 1.5 ) * ( 0.9 + 0.2 * pnoise( uvw * 0.5 + seed ) ); }
        else if ( kind == 1 ) { alb = vColor.rgb * clamp( dot( tc, vec3( 0.299, 0.587, 0.114 ) ) / 0.42, 0.6, 1.4 ) * ( 0.85 + 0.25 * pnoise( uvw * 0.35 + seed ) ); }
        else if ( kind == 4 ) { alb = vColor.rgb * ( 0.9 + 0.1 * pnoise( uvw * 3.0 ) ); rough = 0.45; bTN = vec3( 0.0, 0.0, 1.0 ); }
        else if ( kind == 3 ) {   // 난간벽 안쪽 면 · 두겁 · 처마 띠: 칠한 면 — 질감은 밝기 변화만 (2026-11-28 사용자: 옥상 난간이 짙은 갈색 띠로 보였음 — 콘크리트 사진 질감 색을 그대로 썼음)
          alb = vColor.rgb * clamp( dot( tc, vec3( 0.299, 0.587, 0.114 ) ) / 0.42, 0.82, 1.15 ) * ( 0.93 + 0.1 * pnoise( uvw * 0.6 + seed ) ); rough = 0.85; bTN = normalize( mix( bTN, vec3( 0.0, 0.0, 1.0 ), 0.6 ) ); }
        alb *= mix( 1.0, 0.86, uWet ); rough = mix( rough, rough * 0.45, uWet );
        diffuseColor.rgb = alb; bRough = rough; bMetal = metal;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += bWin;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = bRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = bMetal;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec3 N0 = normalize( vWN ); if ( dot( N0, cameraPosition - vWP ) < 0.0 ) N0 = -N0;
          vec3 T = abs( N0.y ) > 0.95 ? vec3( 1.0, 0.0, 0.0 ) : normalize( cross( vec3( 0.0, 1.0, 0.0 ), N0 ) );
          vec3 B = cross( N0, T );
          vec3 nW = normalize( T * bTN.x * 0.9 + B * bTN.y * 0.9 + N0 * max( bTN.z, 0.2 ) );
          normal = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz );
        }`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= mix( 1.0, bAO, 0.6 );`);
  };
  m.customProgramCacheKey = () => "village3";
  return m;
}
