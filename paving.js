// 사이트 자료에 없는 실제 포장 (발표.json "paving" — 위성사진 · 로드뷰를 보고 손으로 딴 것, 고치면 F5):
//   pads  [{poly: [[x, z]…], y}]                 평평한 포장 마당(주차장) — 땅을 그 높이로 고르고 가장자리 3.2m 는 비탈(옹벽 무늬는 terrain.paintWalls 가)
//   roads [{pts: [[x, z, y]…], w, line, fence}]  포장 길 (점마다 높이) — line = 노란 중앙선, fence = "left"|"right" 쪽 난간
//   stalls [{a: [x, z], b: [x, z], n, car: [hx, hz], fill}]  주차 칸 줄 (a → b 로 n 칸 · 칸 가운데)
//   lamps [[x, z, dir]]  ·  skip [[x0, z0, x1, z1]] 그 자리에 사이트 모델이 놓은 공간 상자
// 처음 = I동(보성더헤븐 아파트) 앞 언덕길 · 주차장 (2026-12-09 사용자: 산지처럼 보임 — 스트리트뷰 확인).
import * as THREE from "three";

const ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return [Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z), t]; };
// 길 점을 1m 마다 매끈하게 (Catmull-Rom)
function smooth(pts) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[2], p[1])), false, "centripetal"), n = Math.max(2, Math.round(c.getLength()));
  return c.getSpacedPoints(n).map((v) => [v.x, v.z, v.y]);
}
// 지형 높이 · 종류를 고침 (terrain.js buildTerrain 이 부름)
export function gradePaving(pv, { R, size, H, cls, noVeg, land, mask }) {
  if (!pv) return 0;
  const W = R.x1 - R.x0, Hh = R.z1 - R.z0; let n = 0;
  const each = (x0, x1, z0, z1, fn) => { for (let j = Math.max(0, Math.floor((R.z1 - z1) / Hh * size)); j <= Math.min(size - 1, Math.ceil((R.z1 - z0) / Hh * size)); j++) for (let i = Math.max(0, Math.floor((x0 - R.x0) / W * size)); i <= Math.min(size - 1, Math.ceil((x1 - R.x0) / W * size)); i++) fn(j * size + i, R.x0 + (i + 0.5) / size * W, R.z1 - (j + 0.5) / size * Hh); };
  const put = (k, y, w, pave) => { if (!land[k]) return; H[k] += (y - H[k]) * w; if (w > 0.3) noVeg[k] = 1; if (pave) { cls[k * 4] = 1; cls[k * 4 + 1] = 0; cls[k * 4 + 2] = 0; if (mask) mask[k] = 1; n++; } };
  for (const p of pv.pads || []) { const P = p.poly, xs = P.map((q) => q[0]), zs = P.map((q) => q[1]), m = p.edge ?? 3.2;
    each(Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m, (k, x, z) => { if (inPoly(P, x, z)) return put(k, p.y, 1, true); let d = 1e9; for (let i = 0; i < P.length; i++) d = Math.min(d, segD(x, z, P[i], P[(i + 1) % P.length])[0]); if (d < m) put(k, p.y, d < 0.7 ? 1 : 1 - ss((d - 0.7) / (m - 0.7)), false); }); }
  for (const r of pv.roads || []) { const Q = smooth(r.pts), hw = r.w / 2, fl = r.walk ? 2.1 : 0.6, m = fl + 2.2, best = new Map();
    for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; each(Math.min(a[0], b[0]) - hw - m, Math.max(a[0], b[0]) + hw + m, Math.min(a[1], b[1]) - hw - m, Math.max(a[1], b[1]) + hw + m, (k, x, z) => { const [d, t] = segD(x, z, a, b); if (d > hw + m) return; const o = best.get(k); if (!o || d < o[0]) best.set(k, [d, a[2] + (b[2] - a[2]) * t]); }); }
    for (const [k, [d, y]] of best) put(k, y, d < hw + fl ? 1 : 1 - ss((d - hw - fl) / (m - fl)), d <= hw); }
  return n;
}
// 중앙선 · 주차 칸 줄 · 경계석 · 난간 (장면에 놓음)
export function createPaving(pv, field) {
  const g = new THREE.Group(); g.name = "포장 길 · 주차장"; const lots = [];
  if (!pv) return { group: g, lots, skip: () => false, lamps: [] };
  const buf = { yellow: [], white: [], kerb: [], fence: [], brick: [] }, gy = (x, z, dy) => (field.at(x, z) ?? 0) + dy;
  const quad = (o, a, b, c, d) => o.push(...a, ...b, ...c, ...a, ...c, ...d);
  // 길을 따라 옆으로 o0 ~ o1 (오른쪽 +) 띠, 높이 dy (바깥 옆면은 dn 까지 내림)
  const strip = (out, Q, o0, o1, dy, dn = null, skip = null) => { let run = [], cnt = 0; const flush = () => { if (cnt >= (skip ? 5 : 1)) out.push(...run); run = []; cnt = 0; }; for (let i = 0; i + 1 < Q.length; i++) { const e = (j) => { const a = Q[Math.max(0, j - 1)], b = Q[Math.min(Q.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, p = Q[j]; return [o0, o1].map((o) => [p[0] + nx * o, 0, p[1] + nz * o]); };
      const [a, b] = e(i), [d, c] = e(i + 1); if (skip && [a, b, c, d].some((q) => skip(q[0], q[2]))) { flush(); continue; } cnt++; for (const q of [a, b, c, d]) q[1] = gy(q[0], q[2], dy); quad(run, a, b, c, d); if (dn != null) { quad(run, a, d, [d[0], d[1] - dn, d[2]], [a[0], a[1] - dn, a[2]]); quad(run, b, c, [c[0], c[1] - dn, c[2]], [b[0], b[1] - dn, b[2]]); } } flush(); };
  const roads = (pv.roads || []).map((r) => ({ ...r, Q: smooth(r.pts) })), onPave = (x, z, me) => (pv.pads || []).some((p) => inPoly(p.poly, x, z)) || roads.some((r) => r !== me && r.Q.some((q) => Math.hypot(q[0] - x, q[1] - z) < r.w / 2 + 0.2)) || (!me && false);
  for (const r of roads) { const hw = r.w / 2, sk = (x, z) => onPave(x, z, r);
    const out = (x, z) => { let d = 1e9, b = null; for (const q of r.Q) { const e = Math.hypot(q[0] - x, q[1] - z); if (e < d) { d = e; b = q; } } const k = (hw + 1.3) / Math.max(0.1, d); return field.clsAt ? field.clsAt(b[0] + (x - b[0]) * k, b[1] + (z - b[1]) * k)[0] > 128 : false; }, sk2 = (x, z) => sk(x, z) || out(x, z);      // 원래 찻길과 만나는 어귀에는 경계석 · 보도 · 난간 없음 (2026-12-09: 찻길을 가로질렀음)
    if (r.line) strip(buf.yellow, r.Q.slice(6), -0.075, 0.075, 0.035, null, (x, z) => (pv.pads || []).some((p) => inPoly(p.poly, x, z)));
    if (r.kerb !== false) for (const s of [-1, 1]) strip(buf.kerb, r.Q, s * hw, s * (hw + 0.18), 0.12, 0.2, sk2);
    if (r.walk) strip(buf.brick, r.Q, r.walk * (hw + 0.18), r.walk * (hw + 1.7), 0.11, 0.3, (x, z) => sk2(x, z) || (pv.pads || []).some((q) => q.poly.some((a, i) => segD(x, z, a, q.poly[(i + 1) % q.poly.length])[0] < 5)));
    if (r.fence) { const o = r.fence * (hw + (r.walk === r.fence ? 1.85 : 0.5)); for (const h of [0.35, 1.05]) strip(buf.fence, r.Q, o - 0.03, o + 0.03, h, 0.06, sk2);
      for (let i = 0; i < r.Q.length; i++) { const a = r.Q[Math.max(0, i - 1)], b = r.Q[Math.min(r.Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const f of [0, 0.33, 0.66]) { const n = r.Q[Math.min(r.Q.length - 1, i + 1)], x = r.Q[i][0] + (n[0] - r.Q[i][0]) * f + nx * o, z = r.Q[i][1] + (n[1] - r.Q[i][1]) * f + nz * o; if (sk2(x, z)) continue; const y = gy(x, z, 0), w = f ? 0.012 : 0.03; for (const [dx, dz] of [[w, 0], [0, w]]) quad(buf.fence, [x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx, y + 1.05, z + dz], [x - dx, y + 1.05, z - dz]); } } } }
  for (const p of pv.pads || []) for (let i = 0; i < p.poly.length; i++) { const a = p.poly[i], b = p.poly[(i + 1) % p.poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), Q = []; for (let t = 0; t <= L; t += 1) Q.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); Q.push(b); const sk = (x, z) => roads.some((r) => r.Q.some((q) => Math.hypot(q[0] - x, q[1] - z) < r.w / 2 + 0.3)); strip(buf.kerb, Q, -0.09, 0.09, 0.12, 0.2, sk); }
  for (const s of pv.stalls || []) { const dx = (s.b[0] - s.a[0]) / Math.max(1, s.n - 1), dz = (s.b[1] - s.a[1]) / Math.max(1, s.n - 1), l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, [hx, hz] = s.car, st = [];
    for (let i = 0; i < s.n; i++) st.push({ x: s.a[0] + dx * i, z: s.a[1] + dz * i, hx, hz });
    lots.push({ name: s.name || "주차장", cells: [], stalls: st, fill: s.fill ?? 0.35, area: 0, x: s.a[0], z: s.a[1], ang: 0 });
    for (let i = 0; i <= s.n; i++) { const x = s.a[0] + dx * (i - 0.5), z = s.a[1] + dz * (i - 0.5), Q = []; for (let t = -2.5; t <= 2.5; t += 0.5) Q.push([x + hx * t, z + hz * t]); strip(buf.white, Q, -0.06, 0.06, 0.035); }
    { const x0 = s.a[0] - dx * 0.5 - hx * 2.5, z0 = s.a[1] - dz * 0.5 - hz * 2.5, Q = []; for (let t = 0; t <= l * s.n; t += 1) Q.push([x0 + ux * t, z0 + uz * t]); strip(buf.white, Q, -0.06, 0.06, 0.035); } }
  const M = { yellow: [0xd9a521, 0.75], white: [0xdcdad2, 0.75], kerb: [0xb4b1a9, 0.9], fence: [0x26282b, 0.55], brick: [0x9a5a48, 0.9] };
  for (const [k, p] of Object.entries(buf)) { if (!p.length) continue; if (k !== "fence") for (let i = 0; i < p.length; i += 9) { const ny = (p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]); if (ny < 0) for (let c = 0; c < 3; c++) { const t = p[i + 3 + c]; p[i + 3 + c] = p[i + 6 + c]; p[i + 6 + c] = t; } } const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals(); const nr = geo.attributes.normal; if (k !== "fence") for (let i = 0; i < nr.count; i++) if (nr.getY(i) < -0.5) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: M[k][0], roughness: M[k][1], side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.name = `포장 ${k}`; m.receiveShadow = true; m.castShadow = k === "fence"; g.add(m); }
  const sb = pv.skip || [];
  return { group: g, lots, lamps: pv.lamps || [], skip: (x, z) => sb.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1) };
}
