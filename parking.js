// 발표 화면 — 큰 주차장 찾기 (2026-11-28 사용자: 로드뷰의 해수녹차센터 앞 · 해변 뒤 큰 주차장이 우리 화면에서는 풀밭 — OSM · 사이트 자료에 주차장이 없음).
//   실제 위성사진(브이월드 z17, 지형 색에 쓰는 것)에서 '고른 회색 · 평평 · 건물 없음 · 길 · 보도 · 모래 · 밭 · 동 영역 아님'인 칸 → 차 구멍을 메우고(닫기) 잔 조각을 지운 뒤(열기)
//   이어진 덩어리 중 넓이 380㎡ 넘고 길쭉하지 않은 것(긴 축 : 짧은 축 < 4.5, 바깥 상자의 45% 넘게 참) = 주차장. 줄 방향 = 덩어리의 긴 축 (지형 셰이더가 2.5 × 5m 칸 줄을 그림),
//   칸마다 세운 차 자리(stalls)도 돌려줌 (cars.js 가 절반쯤 채움).
const G = 1024;

function morph(m, n, r, dil) {     // 정사각 r 칸 최댓값(dil) · 최솟값 — 가로 · 세로 따로
  const t = new Uint8Array(n * n), o = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) { const b = j * n; let run = 0;
    for (let i = 0; i < n; i++) { let v = dil ? 0 : 1; for (let k = -r; k <= r; k++) { const ii = i + k; const q = ii < 0 || ii >= n ? (dil ? 0 : 1) : m[b + ii]; if (dil ? q : !q) { v = dil ? 1 : 0; break; } } t[b + i] = v; } }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let v = dil ? 0 : 1; for (let k = -r; k <= r; k++) { const jj = j + k; const q = jj < 0 || jj >= n ? (dil ? 0 : 1) : t[jj * n + i]; if (dil ? q : !q) { v = dil ? 1 : 0; break; } } o[j * n + i] = v; }
  return o;
}

export function findLots({ cs, field, hm, sea, log = () => {}, LMIN = 0.5, SMAX = 0.16, CLOSE = 2, OPEN = 2, MINA = 380, debug = false }) {
  const R = field.rect, W = R.x1 - R.x0, H = R.z1 - R.z0, cw = W / G, ch = H / G, t0 = performance.now();
  const at = (i, j) => [R.x0 + (i + 0.5) * cw, R.z1 - (j + 0.5) * ch];
  let cand = new Uint8Array(G * G), nC = 0;
  const gam = (v) => Math.pow(Math.max(0, v), 1 / 2.2);
  for (let j = 2; j < G - 2; j++) for (let i = 2; i < G - 2; i++) {
    const [x, z] = at(i, j), g = field.at(x, z); if (g == null || g < sea + 0.6) continue;
    const c = cs(x, -z, 1); if (!c) continue;
    const r = gam(c[0]), gg = gam(c[1]), b = gam(c[2]), mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (r + gg + b) / 3;
    if (l < LMIN || l > 0.86 || (mx - mn) / mx > SMAX || b > gg + 0.02) continue;        // 밝고 고른 포장 (이 위성사진은 청록 기가 있어 회색도 g 가 조금 높음) — 짙은 초목 · 흙 · 모래 · 물빛 빼고
    const cl = field.clsAt(x, z); if (cl[0] > 90 || cl[1] > 90 || cl[2] > 90) continue;
    if (field.fieldAt(x, z) > 0.4 || field.plazaAt(x, z) || field.trenchAt(x, z) || field.noVegAt(x, z)) continue;
    if (hm.at(x, z) > g + 0.9) continue;                                                // 건물 · 지붕 · 브릿지 밑
    const g2 = field.at(x + 2.4, z), g3 = field.at(x, z + 2.4); if (g2 == null || g3 == null || Math.abs(g2 - g) > 0.3 || Math.abs(g3 - g) > 0.3) continue;
    cand[j * G + i] = 1; nC++;
  }
  const raw = debug ? cand.slice() : null;
  // 닫기 (서 있는 차 · 차선 구멍 메움) → 열기 (가는 길 · 잔 조각 지움)
  cand = morph(morph(cand, G, CLOSE, true), G, CLOSE, false);
  if (OPEN) cand = morph(morph(cand, G, OPEN, false), G, OPEN, true);
  const lab = new Int32Array(G * G), lots = [];
  for (let k0 = 0; k0 < G * G; k0++) {
    if (!cand[k0] || lab[k0]) continue;
    const st = [k0], cells = []; lab[k0] = 1; let sx = 0, sz = 0;
    while (st.length) { const k = st.pop(); cells.push(k); const i = k % G, j = (k - i) / G; sx += i; sz += j;
      for (const m of [k - 1, k + 1, k - G, k + G]) if (m >= 0 && m < G * G && cand[m] && !lab[m]) { lab[m] = 1; st.push(m); } }
    const area = cells.length * cw * ch; if (area < MINA) continue;
    const mi = sx / cells.length, mj = sz / cells.length; let cxx = 0, czz = 0, cxz = 0;
    for (const k of cells) { const i = k % G, j = (k - i) / G, dx = (i - mi) * cw, dz = -(j - mj) * ch; cxx += dx * dx; czz += dz * dz; cxz += dx * dz; }
    const tr = cxx + czz, det = cxx * czz - cxz * cxz, sq = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + sq, l2 = Math.max(1e-6, tr / 2 - sq);
    if (l1 / l2 > 20) continue;                                                          // 길쭉한 것 = 길 · 둑
    let ang = 0.5 * Math.atan2(2 * cxz, cxx - czz); ang = ((ang % Math.PI) + Math.PI) % Math.PI;
    const gq = Math.round(ang / Math.PI * 255); ang = gq / 255 * Math.PI;                // 셰이더와 같은 각 (줄 = 세운 차 자리)
    const A = [Math.cos(ang), Math.sin(ang)], B = [-A[1], A[0]];
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const k of cells) { const i = k % G, j = (k - i) / G, [x, z] = at(i, j), qa = x * A[0] + z * A[1], qb = x * B[0] + z * B[1]; a0 = Math.min(a0, qa); a1 = Math.max(a1, qa); b0 = Math.min(b0, qb); b1 = Math.max(b1, qb); }
    if (area / ((a1 - a0) * (b1 - b0)) < 0.45) continue;                                 // 덩어리가 상자의 절반도 안 참 = 길 · 마당이 이어진 것
    const inLot = (x, z) => { const i = Math.floor((x - R.x0) / cw), j = Math.floor((R.z1 - z) / ch); return i >= 0 && j >= 0 && i < G && j < G && inSet.has(j * G + i); };
    const inSet = new Set(cells);
    // 세운 차 자리: 셰이더 줄과 같은 칸 (긴 축 따라 2.5m · 가로 16m 주기의 두 줄 — 가운데 2.5 · 13.5)
    const stalls = [];
    for (let qa = Math.ceil(a0 / 2.5) * 2.5 + 1.25; qa < a1; qa += 2.5) for (let base = Math.floor(b0 / 16) * 16; base < b1; base += 16) for (const off of [2.5, 13.5]) {
      const qb = base + off, x = A[0] * qa + B[0] * qb, z = A[1] * qa + B[1] * qb;
      let ok = true; for (const [da, db] of [[0, 0], [-1.1, -2.3], [1.1, -2.3], [-1.1, 2.3], [1.1, 2.3]]) { const px = x + A[0] * da + B[0] * db, pz = z + A[1] * da + B[1] * db; if (!inLot(px, pz)) { ok = false; break; } }
      if (ok) stalls.push({ x, z, hx: B[0] * (off < 8 ? 1 : -1), hz: B[1] * (off < 8 ? 1 : -1) });   // 차 앞 = 통로 쪽
    }
    lots.push({ cells, g: gq, ang, area: Math.round(area), x: R.x0 + (mi + 0.5) * cw, z: R.z1 - (mj + 0.5) * ch, stalls });
  }
  log(`주차장 (위성사진) ${lots.length}곳 · ${lots.reduce((a, l) => a + l.area, 0)}㎡ · 칸 ${lots.reduce((a, l) => a + l.stalls.length, 0)} · 후보 ${nC} · ${Math.round(performance.now() - t0)}ms`);
  return { lots, grid: G, raw };
}

// 손으로 딴 주차장 (발표.json lots.list — 위성사진 · 로드뷰를 보고 그린 다각형, 화면 좌표 x · z): 칸 · 세운 차 자리. 차 자리는 다각형 안 · 사이트 길이 아님 · 위에 건물 · 다리 없음일 때만
export function lotsFromPolys(list, field, hm) {
  const R = field.rect, W = R.x1 - R.x0, H = R.z1 - R.z0, cw = W / G, ch = H / G, lots = [];
  const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (const L of list || []) {
    const P = L.poly; if (!P || P.length < 3) continue;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const cells = [];
    for (let j = Math.max(0, Math.floor((R.z1 - z1) / ch)); j <= Math.min(G - 1, Math.ceil((R.z1 - z0) / ch)); j++)
      for (let i = Math.max(0, Math.floor((x0 - R.x0) / cw)); i <= Math.min(G - 1, Math.ceil((x1 - R.x0) / cw)); i++) {
        const x = R.x0 + (i + 0.5) * cw, z = R.z1 - (j + 0.5) * ch; if (inPoly(P, x, z) && field.at(x, z) != null) cells.push(j * G + i); }
    if (!cells.length) continue;
    const gq = Math.round(((((L.ang || 0) % Math.PI) + Math.PI) % Math.PI) / Math.PI * 255), ang = gq / 255 * Math.PI, A = [Math.cos(ang), Math.sin(ang)], B = [-A[1], A[0]];
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const [x, z] of P) { const qa = x * A[0] + z * A[1], qb = x * B[0] + z * B[1]; a0 = Math.min(a0, qa); a1 = Math.max(a1, qa); b0 = Math.min(b0, qb); b1 = Math.max(b1, qb); }
    const okAt = (x, z) => { if (!inPoly(P, x, z)) return false; const g = field.at(x, z); if (g == null) return false; if (field.clsAt(x, z)[0] > 90) return false; return !(hm && hm.at(x, z) > g + 0.9); };
    const stalls = [];
    for (let qa = Math.ceil(a0 / 2.5) * 2.5 + 1.25; qa < a1; qa += 2.5) for (let base = Math.floor(b0 / 16) * 16; base < b1; base += 16) for (const off of [2.5, 13.5]) {
      const qb = base + off, x = A[0] * qa + B[0] * qb, z = A[1] * qa + B[1] * qb;
      if (![[0, 0], [-1.1, -2.3], [1.1, -2.3], [-1.1, 2.3], [1.1, 2.3]].every(([da, db]) => okAt(x + A[0] * da + B[0] * db, z + A[1] * da + B[1] * db))) continue;
      stalls.push({ x, z, hx: B[0] * (off < 8 ? 1 : -1), hz: B[1] * (off < 8 ? 1 : -1) });
    }
    lots.push({ name: L.name, cells, g: gq, ang, surface: L.surface || "asphalt", fill: L.fill ?? 0.55, area: Math.round(cells.length * cw * ch), stalls, x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
  }
  return { lots, grid: G };
}
