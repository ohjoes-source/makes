// 사람 · 차 동선 고치기 (2026-12-09 사용자: 사람들이 건물이나 개체에 겹치지 않게 · 사람 · 자동차 동선 점검) — 세계를 다 지은 뒤 한 번.
//   ① 부딪히는 것 = 물리(건물 · 동 · 브릿지 · 도킹) + 물리에 없는 것(시장 물건 · 길가 시설 · 엘리베이터 문틀 · 관목 …, 보이는 면을 점으로 뽑아 0.25m 칸에) + 나무 줄기 + 주차한 차 + 서 있는 사람.
//   ② 서 있는 사람: 겹치면 1.5m 안 빈자리로 옮기고, 없으면 뺌.   ③ 걷는 길: 0.8m 마다 옆으로 비켜 가며(비터비) 안 겹치는 길을 다시 잡고, 못 지나가는 곳에서 끊음.
//      길가 사람은 찻길 밖(인도 → 길 가장자리 바깥)으로, 차가 안 다니는 골목은 가장자리로.   ④ 주차한 차: 건물 · 다른 차 · 찻길 차로와 겹치면 뺌.
import * as THREE from "three";
const SKIP = /땅 그림자|모델 그림자|바깥 지형|바다|개울|^벼|^비$|갈매기|물고기|상괭이|그늘|빛$|물빛|빛줄기|간판|가격표|글씨|횡단|노면|차선|중앙선|인도$|^차 |지형|배 자국|부표|^bldg|^ground|^road|^tree|^walk|구름|하늘|김$|겉면|주거동|나무|모델|방파제 벽|실제 건물 유리|마을 실제 건물/;
export function fixCrowd({ scene, life, phys, field, sea, trees = [], bldTop = null, log = () => {} }) {
  const t0 = performance.now(), L = life, people = L.people, cars = L.cars, st = { moved: 0, removed: 0, paths: 0, cut: 0, bent: 0, parked: 0 };
  if (!phys?.overlap) return st;
  // ── 물리에 없는 것들의 면 → 0.25m 칸 (키 → 높이 구간들) : 사람 · 길 둘레만 ──
  const near = new Map(), ck = (x, z, g) => Math.floor(x / g) * 100003 + Math.floor(z / g);
  const mark = (x, y, z) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = ck(x + a * 2, z + b * 2, 2), q = near.get(k); if (!q) near.set(k, [y + 0.3, y + 1.8]); else { q[0] = Math.min(q[0], y + 0.3); q[1] = Math.max(q[1], y + 1.8); } } };
  const stat = people.filter((p) => !p.anchor && p.role !== "walker" && p.role !== "agent" && p.act !== "swim"), paths = [...new Set(people.filter((p) => p.path).map((p) => p.path))];
  for (const p of stat) mark(p.root.position.x, p.root.position.y, p.root.position.z);
  for (const w of paths) for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i], n = Math.max(1, Math.ceil(a.distanceTo(b) / 2)); for (let k = 0; k < n; k++) mark(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, a.z + (b.z - a.z) * k / n); }
  for (const c of cars?.parked || []) mark(c.x, c.y, c.z);
  const near16 = new Set(); for (const k of near.keys()) { const x = Math.floor(k / 100003), z = k - x * 100003; near16.add(ck(x * 2, z * 2, 16)); }
  const anyNear = (x0, x1, y0, y1, z0, z1) => { if (Math.max(x1 - x0, z1 - z0) > 8) { for (let x = x0; x < x1 + 16; x += 16) for (let z = z0; z < z1 + 16; z += 16) if (near16.has(ck(Math.min(x, x1), Math.min(z, z1), 16))) return true; return false; }
    for (let x = x0; x < x1 + 2; x += 2) for (let z = z0; z < z1 + 2; z += 2) { const q = near.get(ck(Math.min(x, x1), Math.min(z, z1), 2)); if (q && q[1] > y0 && q[0] < y1) return true; } return false; };
  const G = 0.2, OCC = new Map(); let npt = 0;
  const add = (x, y, z) => { const q = near.get(ck(x, z, 2)); if (!q || y < q[0] || y > q[1]) return; const k = ck(x, z, G), a = OCC.get(k); npt++; if (!a) OCC.set(k, [y, y]); else { let i = 0; for (; i < a.length; i += 2) if (y > a[i] - 0.4 && y < a[i + 1] + 0.4) { a[i] = Math.min(a[i], y); a[i + 1] = Math.max(a[i + 1], y); return; } a.push(y, y); } };
  const tri = (a, b, c, d) => { const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]), z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]); if (!anyNear(x0, x1, y0, y1, z0, z1)) return;
    const l0 = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), l1 = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), l2 = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), e = Math.max(l0, l1, l2);
    if (e < 0.2 || d > 14) { add((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3); return; }
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    if (l0 === e) { const m = mid(a, b); tri(a, m, c, d + 1); tri(m, b, c, d + 1); } else if (l1 === e) { const m = mid(b, c); tri(a, b, m, d + 1); tri(a, m, c, d + 1); } else { const m = mid(a, c); tri(a, b, m, d + 1); tri(m, b, c, d + 1); } };
  { const M = new THREE.Matrix4(), bs = new THREE.Sphere(), A = new THREE.Vector3(); scene.updateMatrixWorld(true);
    const skipRoot = new Set(people.map((p) => p.root));
    const visit = (o, vis, force) => { if (skipRoot.has(o)) return; const n = o.name || "", fo = force || /시장 물건|가까이/.test(n), v = (vis && o.visible) || fo; if (/사이트\(원본\)|^주거동|^나무|겉면$/.test(n)) return;
      if (o.isMesh && !o.isSkinnedMesh && v && !o.userData.colHandles?.length && o.geometry?.attributes?.position) { const nm = n || o.parent?.name || "", m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!SKIP.test(nm) && !(m?.transparent && m.depthWrite === false) && !(m?.isMeshBasicMaterial && m.transparent) && !m?.isShaderMaterial && !(m?.alphaTest > 0.1 && !/관목/.test(nm)) && !o.userData.noCrowd) {
          const g = o.geometry, P = g.attributes.position, I = g.index; if (!g.boundingSphere) g.computeBoundingSphere();
          const run = (mt) => { bs.copy(g.boundingSphere).applyMatrix4(mt); const r = bs.radius, c = bs.center; if (!anyNear(c.x - r, c.x + r, c.y - r, c.y + r, c.z - r, c.z + r)) return; const n3 = Math.min(I ? I.count : P.count, (g.drawRange?.count ?? Infinity));
            for (let i = 0; i + 2 < n3; i += 3) { const t = []; for (let k = 0; k < 3; k++) { A.fromBufferAttribute(P, I ? I.getX(i + k) : i + k).applyMatrix4(mt); t.push([A.x, A.y, A.z]); } tri(t[0], t[1], t[2], 0); } };
          if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); run(M.clone()); } else if ((I ? I.count : P.count) < 900000) run(o.matrixWorld); } }
      for (const q of o.children) visit(q, v, fo); };
    visit(scene, true, false); }
  const tOcc = performance.now() - t0;
  const occHit = (x, y, z, r) => { const n = Math.ceil(r / G); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const px = (Math.floor(x / G) + a + 0.5) * G, pz = (Math.floor(z / G) + b + 0.5) * G; if (Math.hypot(px - x, pz - z) > r) continue; const q = OCC.get(ck(px, pz, G)); if (q) for (let i = 0; i < q.length; i += 2) if (q[i + 1] > y + 0.35 && q[i] < y + 1.62) return true; } return false; };
  // 나무 줄기 · 주차한 차 · 서 있는 사람
  const TR = new Map(); for (const t of trees) { const k = ck(t[0], t[2], 8); if (!TR.has(k)) TR.set(k, []); TR.get(k).push(t); }
  const treeHit = (x, y, z, r) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of TR.get(ck(x + a * 8, z + b * 8, 8)) || []) if (Math.abs(t[1] - y) < 3 && Math.hypot(t[0] - x, t[2] - z) < r + 0.14 + t[3] * 0.018) return true; return false; };
  const carHit = (x, z, r, me) => { for (const c of cars?.parked || []) { if (c === me || c.off) continue; const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue; if (Math.abs(dx * c.hx + dz * c.hz) < 2.35 + r && Math.abs(-dx * c.hz + dz * c.hx) < 0.92 + r) return true; } return false; };
  const PG = new Map(); const pk = (x, z) => ck(x, z, 2);
  const addP = (p) => { const k = pk(p.root.position.x, p.root.position.z); if (!PG.has(k)) PG.set(k, []); PG.get(k).push(p); };
  const manHit = (x, y, z, d, me) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of PG.get(pk(x + a * 2, z + b * 2)) || []) { if (q === me) continue; const o = q.root.position; if (Math.abs(o.y - y) < 1.2 && Math.hypot(o.x - x, o.z - z) < d) return true; } return false; };
  const inBld = (x, y, z) => { const t = bldTop ? bldTop(x, z) : null; return t != null && t > y + 2.2 && phys.rayHit(x, y + 1.0, z, 0, 1, 0, 30) != null; };
  const solid = (x, y, z, r) => phys.overlap(x, y, z, r) || occHit(x, y, z, r) || treeHit(x, y, z, r);

  // ── ② 서 있는 사람 ──
  const order = { vendor: 0, diner: 1, plaza: 2, angler: 3, shopper: 4 }; stat.sort((a, b) => (order[a.role] ?? 5) - (order[b.role] ?? 5));
  const gone = [];
  for (const p of stat) { const o = p.root.position, sit = p.role === "diner" || p.act === "sit", d = p.act === "dance" ? 0.9 : sit ? 0.5 : 0.62, r = p.role === "vendor" ? 0.2 : 0.26;
    const bad = (x, y, z) => manHit(x, y, z, d, p) || (!sit && (solid(x, y, z, r) || inBld(x, y, z)));
    if (!bad(o.x, o.y, o.z)) { addP(p); continue; }
    let ok = false;
    if (!sit) for (let q = 1; q <= 5 && !ok; q++) for (let k = 0; k < 12 && !ok; k++) { const a = k / 12 * 6.283 + q * 0.4, x = o.x + Math.cos(a) * q * 0.3, z = o.z + Math.sin(a) * q * 0.3, y = phys.floorBelow(x, o.y + 0.5, z, 1.2); if (y == null || Math.abs(y - o.y) > 0.18) continue; if (bad(x, y, z)) continue; o.set(x, y, z); ok = true; }
    if (ok) { st.moved++; addP(p); } else gone.push(p); }
  for (const p of gone) { L.removePerson(p); st.removed++; }

  // ── ④ 주차한 차 ──
  if (cars?.parked) { const lanes = cars.laneSamples ? cars.laneSamples(1.5) : [], LG = new Map(); for (const s of lanes) { const k = ck(s.x, s.z, 8); if (!LG.has(k)) LG.set(k, []); LG.get(k).push(s); }
    const why = {};
    for (const c of cars.parked) { let bad = null; const rx = -c.hz, rz = c.hx;
      for (const u of [-1.9, -0.95, 0, 0.95, 1.9]) for (const w of [-0.6, 0, 0.6]) { const x = c.x + c.hx * u + rx * w, z = c.z + c.hz * u + rz * w; if (!bad && (phys.overlap(x, c.y + 0.25, z, 0.25, 0.35, 1.1) || occHit(x, c.y + 0.15, z, 0.2) || treeHit(x, c.y, z, 0.2))) bad = "물체"; if (!bad && inBld(x, c.y, z)) bad = "건물"; }
      if (!bad) for (const q of cars.parked) if (q !== c && !q.off && Math.hypot(q.x - c.x, q.z - c.z) < 5.2 && sat(c, q, 2.25, 0.95)) { bad = "차"; break; }
      if (!bad) for (let a = -1; a <= 1 && !bad; a++) for (let b = -1; b <= 1 && !bad; b++) for (const s of LG.get(ck(c.x + a * 8, c.z + b * 8, 8)) || []) if (Math.hypot(s.x - c.x, s.z - c.z) < 4.4 && sat(c, s, c.lot ? 2.1 : 2.25, c.lot ? 0.85 : 0.95)) { bad = "차로"; break; }
      if (!bad && manHit(c.x, c.y, c.z, 1.2)) bad = "사람";
      if (bad) { c.off = true; why[bad] = (why[bad] || 0) + 1; st.parked++; } }
    st.parkedWhy = why; cars.dropOff?.(); }

  // ── ③ 걷는 길 ──
  const DS = 0.8, extra = [];
  const laneGrid = new Map(); if (cars?.laneSamples) for (const s of cars.laneSamples(2)) { const k = ck(s.x, s.z, 4); if (!laneGrid.has(k)) laneGrid.set(k, []); laneGrid.get(k).push(s); }
  // 깔아 놓은 인도(벽돌) 윗면 → 0.25m 칸의 높이 — 길가 사람은 여기가 먼저
  const WALK = new Map(); scene.traverse((o) => { if (!o.isMesh || !/^인도$|^포장 brick$/.test(o.name)) return; const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, v = (i) => { const k = I ? I.getX(i) : i; return [P.getX(k), P.getY(k), P.getZ(k)]; };
    for (let i = 0; i + 2 < n; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2), ux = b[0] - a[0], uz = b[2] - a[2], wx = c[0] - a[0], wz = c[2] - a[2]; if (Math.abs(ux * wz - uz * wx) < 0.01) continue; const m = Math.ceil(Math.max(Math.hypot(ux, uz), Math.hypot(wx, wz)) / 0.12); for (let p = 0; p <= m; p++) for (let q = 0; q + p <= m; q++) { const s = p / m, t = q / m; WALK.set(ck(a[0] + ux * s + wx * t, a[2] + uz * s + wz * t, 0.25), a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t); } } });
  const walkY = (x, z) => { const y = WALK.get(ck(x, z, 0.25)); if (y == null) return null; for (const [a, b] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) if (!WALK.has(ck(x + a, z + b, 0.25))) return null; return y; };
  const soft = (x, z) => { const cl = field.clsAt(x, z); if (cl[0] > 90 || cl[1] > 90) return false; const f = field.fieldRaw?.(x, z); return !!(f && f[0] > 90) || !!field.yardAt?.(x, z); };                 // 논밭 · 남의 공간 마당
  const laneD = (x, z) => { let d = 9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of laneGrid.get(ck(x + a * 4, z + b * 4, 4)) || []) { const dx = x - s.x, dz = z - s.z, l = Math.abs(dx * s.hx + dz * s.hz), w = Math.abs(-dx * s.hz + dz * s.hx); if (l < 1.6) d = Math.min(d, w); } return d; };
  const clean = (w) => {
    const len = []; let T = 0; for (let i = 0; i < w.pts.length; i++) { if (i) T += w.pts[i].distanceTo(w.pts[i - 1]); len.push(T); }
    const n = Math.max(2, Math.round(T / DS)), S = []; let k = 0;
    for (let i = 0; i <= n; i++) { const s = T * i / n; while (k < len.length - 2 && len[k + 1] < s) k++; const a = w.pts[k], b = w.pts[k + 1], t = (s - len[k]) / Math.max(1e-6, len[k + 1] - len[k]); S.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }); }
    S.forEach((q, i) => { const a = S[Math.max(0, i - 2)], b = S[Math.min(n, i + 2)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; q.nx = -(b.z - a.z) / l; q.nz = (b.x - a.x) / l; });
    const road = w.kind === "road", OFF = road ? [-1.8, -1.2, -0.6, 0, 0.5, 1.0, 1.5, 2.0, 2.6] : w.kind === "plaza" ? [-0.6, -0.3, 0, 0.3, 0.6] : [-1.5, -1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2, 1.5];
    // 길가: 길 가운데의 반대쪽 = 법선 쪽 (life.js 가 법선 + 쪽으로 내놓음)
    const cost = S.map((q) => OFF.map((o) => { const x = q.x + q.nx * o, z = q.z + q.nz * o; let y, c = Math.abs(o) * 0.25;
      const wy = road ? walkY(x, z) : null;
      if (wy != null && Math.abs(wy - q.y) < 1) { y = wy; c = Math.abs(o) * 0.05; }
      else if (road) { y = field.at(x, z); if (y == null || y < sea + 0.35 || Math.abs(y - q.y) > 0.22 + Math.abs(o) * 0.22) return null; const cl = field.clsAt(x, z); if (soft(x, z)) return null; c = Math.abs(o) * 0.35 + (cl[1] > 120 ? 0 : cl[0] > 90 ? 0.5 : 0.9 + Math.max(0, o) * 0.5); const ld = laneD(x, z); if (ld < 1.2) c += 5 + (1.2 - ld) * 6; if (inBld(x, y, z)) return null; }
      else { y = o === 0 && w.kind !== "dock" ? q.y : phys.floorBelow(x, q.y + 0.5, z, 1.1); if (y == null || Math.abs(y - q.y) > 0.28) return null; }
      if (solid(x, y, z, 0.27)) return null; if (carHit(x, z, 0.3)) return null; if (manHit(x, y, z, 0.55)) c += 5;
      if (!road && solid(x, y, z, 0.5)) c += 1.2;
      return [c, y]; }));
    const segs = []; let i = 0;
    while (i <= n) { while (i <= n && !cost[i].some(Boolean)) i++; if (i > n) break; let D = cost[i].map((c) => (c ? c[0] : 1e9)), B = [], j = i; 
      while (j + 1 <= n) { const N = [], bk = []; let any = false; for (let a = 0; a < OFF.length; a++) { const c = cost[j + 1][a]; if (!c) { N.push(1e9); bk.push(-1); continue; } let best = 1e9, bi = -1; for (let b = 0; b < OFF.length; b++) { if (D[b] >= 1e9) continue; const dO = Math.abs(OFF[a] - OFF[b]); if (dO > 0.65) continue; const v = D[b] + dO * dO * 1.6 + dO * 0.15; if (v < best) { best = v; bi = b; } } N.push(bi < 0 ? 1e9 : best + c[0]); bk.push(bi); if (bi >= 0) any = true; } if (!any) break; D = N; B.push(bk); j++; }
      let a = D.indexOf(Math.min(...D)); const pick = [a]; for (let q = B.length - 1; q >= 0; q--) { a = B[q][a]; pick.unshift(a); }
      segs.push(pick.map((o, q) => { const s = S[i + q], oo = OFF[o]; return new THREE.Vector3(s.x + s.nx * oo, cost[i + q][o][1], s.z + s.nz * oo); })); if (pick.some((o) => OFF[o] !== 0)) st.bent++; i = j + 1; }
    const room = (P) => { P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; let m = 0; for (const o of [0.12, 0.24, 0.36]) { let ok = true; for (const sg of [1, -1]) { const x = p.x + nx * o * sg, z = p.z + nz * o * sg; if (solid(x, p.y, z, 0.25) || (road ? (field.at(x, z) ?? -99) < p.y - 0.3 : Math.abs((phys.floorBelow(x, p.y + 0.4, z, 0.9) ?? -99) - p.y) > 0.25)) ok = false; } if (!ok) break; m = o; } p.room = m; }); return P; };
    return segs.map((P) => { for (let it = 0; it < 2; it++) { const Q = P.map((p) => p.clone()); for (let q = 1; q < P.length - 1; q++) { const x = Q[q].x * 0.5 + (Q[q - 1].x + Q[q + 1].x) * 0.25, z = Q[q].z * 0.5 + (Q[q - 1].z + Q[q + 1].z) * 0.25; if (!solid(x, P[q].y, z, 0.24)) { P[q].x = x; P[q].z = z; } } } return P; }).filter((P) => P.length > (w.kind === "dock" ? 4 : 9)).map(room);
  };
  const by = new Map(); for (const p of people) if (p.path) { if (!by.has(p.path)) by.set(p.path, []); by.get(p.path).push(p); }
  for (const [w, ps] of by) { st.paths++; const segs = clean(w); if (segs.length !== 1) st.cut++;
    if (!segs.length) { for (const p of ps) { L.removePerson(p); st.removed++; } continue; }
    const W = segs.map((pts) => ({ pts, kind: w.kind, clean: true, hw: 0.3 })), Ln = W.map((q) => { let s = 0; for (let i = 1; i < q.pts.length; i++) s += q.pts[i].distanceTo(q.pts[i - 1]); return s; }), tot = Ln.reduce((a, b) => a + b, 0);
    let acc = 0; ps.forEach((p, i) => { let u = (i + 0.5) / ps.length * tot, k = 0; while (k < W.length - 1 && u > Ln[k]) u -= Ln[k++]; p.path = W[k]; p.s = Math.min(Ln[k] - 0.7, Math.max(0.7, u)); p.side = 0.16 + (i % 3) * 0.05; p.lat = p.side; acc++; }); extra.push(...W); }
  if (L.walkPaths) { L.walkPaths.length = 0; L.walkPaths.push(...extra); }
  L.cleanPath = (w) => { const s = clean(w); return s.map((pts) => ({ pts, kind: w.kind, clean: true, hw: 0.3 })); };
  st.ms = Math.round(performance.now() - t0); st.occMs = Math.round(tOcc); st.pts = npt;
  log(`동선 고침 — 서 있는 사람 옮김 ${st.moved} · 뺌 ${st.removed} / 걷는 길 ${st.paths}개 (비켜 감 ${st.bent} · 끊음 ${st.cut}) / 주차 차 뺌 ${st.parked} ${JSON.stringify(st.parkedWhy || {})} · ${st.ms}ms (면 ${st.occMs}ms)`);
  return st;
}
// 두 차 상자가 겹치나 (가운데 x · z, 앞 방향 hx · hz, 반 길이 L, 반 폭 W)
function sat(a, b, L, W) { const dx = b.x - a.x, dz = b.z - a.z; for (const [ux, uz] of [[a.hx, a.hz], [-a.hz, a.hx], [b.hx, b.hz], [-b.hz, b.hx]]) { const d = Math.abs(dx * ux + dz * uz), r = (c) => L * Math.abs(c.hx * ux + c.hz * uz) + W * Math.abs(-c.hz * ux + c.hx * uz); if (d > r(a) + r(b)) return false; } return true; }
