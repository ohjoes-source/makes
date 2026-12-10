// 발표 화면 — 동 둘레의 실제 건물 (2026-12-09 사용자: F동 둘레 건물이 로드뷰와 전혀 안 맞음). 카카오 로드뷰를 보고 손으로 적은 겉모습을 사이트 모델의 건물 자리에 새로 지음.
//   발표.json realsite.list[] = { name, poly: [[x, z]…] (화면 좌표), y?: 1층 바닥(없으면 둘레 땅), wall: "#색", side?: "#색"(앞면이 아닌 벽), front: "e"|"s"|"w"|"n"(여러 글자 = 여러 면),
//     floors: [{ h, e|s|w|n|f(앞면)|*: 창 꼴 또는 [창 꼴, "#벽색"] }…], roof?: { type: flat|gable, col, para, axis: x|z, rise },
//     signs?: [{ face, y, w, h, text, bg, fg, at(−1 ~ 1), vert }], awn?: [{ face, y, col }] }
//   창 꼴: none · std(작은 창) · wide(넓은 창) · strip(띠창) · shop(1층 통유리) · curtain(커튼월) · balc(발코니)
//   skip 에 든 점이 그 건물 자리 안이면 예전 마을 건물은 안 지음. paint[] = { at: [x, z], r?, mat, tint } — 마을 건물의 벽 재료 · 색만 바꿈 (mat 0 벽돌 · 1 미장 · 2 베이지 · 3 타일)
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { U } from "./env.js";
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

export function createRealSite(spec, { groundAt, wallMat, log = () => {} }) {
  const list = spec?.list || [], group = new THREE.Group(); group.name = "동 둘레 실제 건물"; const colliders = [];
  const skip = (x, z) => list.some((b) => inPoly(b.poly, x, z)) || (spec?.skip || []).some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r);
  const paint = (x, z) => (spec?.paint || []).find((q) => (q.at[0] - x) ** 2 + (q.at[1] - z) ** 2 < (q.r || 4) ** 2) || null;
  const W = { pos: [], nor: [], uv: [], info: [], extra: [], col: [] }, GL = { pos: [], nor: [], col: [] }, FR = [], SG = [];
  const Q = (a, b, c, d, n, uv, col, mat, seed, len) => { for (const k of [0, 1, 2, 0, 2, 3]) { const p = [a, b, c, d][k]; W.pos.push(...p); W.nor.push(...n); W.uv.push(...uv[k]); W.info.push(mat === "roof" ? 1 : mat === "metal" ? 2 : 0, mat === "roof" ? 5 : mat === "metal" ? 4 : mat, len, seed); W.extra.push(103, -1); W.col.push(...col); } };
  const glassQ = (a, b, c, d, n, col) => { for (const k of [0, 1, 2, 0, 2, 3]) { GL.pos.push(...[a, b, c, d][k]); GL.nor.push(...n); GL.col.push(...col); } };
  const bar = (p, w, h, d, yaw, col) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(yaw); g.translate(...p); const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set(col, i); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.deleteAttribute("uv"); FR.push(g); };
  const WHITE = [0.82, 0.83, 0.83], DARK = [0.05, 0.055, 0.06], ALU = [0.45, 0.46, 0.47];
  let seed = 7;
  for (const b of list) {
    seed = (seed * 137 + 61) % 997; const P = b.poly.map((q) => q.slice()); let A = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; A += a[0] * c[1] - c[0] * a[1]; } if (A < 0) P.reverse();   // 위에서 볼 때 (x 오른쪽 · z 아래) 시계 방향 → 바깥 법선 = (dz, −dx)
    let gHi = -1e9, gLo = 1e9; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; for (const t of [0.1, 0.5, 0.9]) { const g = groundAt(a[0] + (c[0] - a[0]) * t + (c[1] - a[1]) / l * 1.4, a[1] + (c[1] - a[1]) * t - (c[0] - a[0]) / l * 1.4); if (g != null) { gHi = Math.max(gHi, g); gLo = Math.min(gLo, g); } } }
    const y0 = b.y ?? (b.yAt ? groundAt(...b.yAt) + 0.12 : gHi > -1e8 ? Math.min(gHi, gLo + 1.6) + 0.06 : 0), wall = lin(b.wall || "#d9d5cc"), side = lin(b.side || b.wall || "#d9d5cc"), mat = b.mat ?? 1, front = b.front || "e"; b._y0 = y0;
    const H = b.floors.reduce((s, f) => s + f.h, 0), top = y0 + H, rf = b.roof || {}, para = rf.type === "gable" ? 0 : rf.para ?? 0.8;
    const faceOf = (n) => (Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? "e" : "w") : n[1] > 0 ? "s" : "n");
    b._edges = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], c = P[(i + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue; const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, n = [dz, -dx], nn = [n[0], 0, n[1]], yaw = Math.atan2(n[0], n[1]), fc = faceOf(n), isF = front.includes(fc); b._edges.push({ a, c, L, dx, dz, n, yaw, fc });
      const at = (u, y, o = 0) => [a[0] + dx * u + n[0] * o, y, a[1] + dz * u + n[1] * o];   // 바깥에서 볼 때 오른쪽 → 왼쪽
      const wq = (u0, u1, ya, yb, col, o = 0) => { if (u1 - u0 < 0.01 || yb - ya < 0.01) return; Q(at(u1, ya, o), at(u0, ya, o), at(u0, yb, o), at(u1, yb, o), nn, [[u1, ya - y0], [u0, ya - y0], [u0, yb - y0], [u1, yb - y0]], col, mat, seed, 250); };
      const base = isF ? wall : side; wq(0, L, y0 - 2.2, y0, base.map((v) => v * 0.8));
      let y = y0;
      for (let f = 0; f < b.floors.length; f++) {
        const F = b.floors[f], s0 = F[fc] ?? (isF ? F.f : null) ?? F["*"] ?? "none", st = Array.isArray(s0) ? s0[0] : s0, col = Array.isArray(s0) && s0[1] ? lin(s0[1]) : base, y1 = y + F.h;
        const spec_ = { std: [1.5, 1.25, 0.95, 3.1, 0.14], wide: [2.3, 1.5, 0.8, 3.1, 0.14], strip: [0, F.h - 1.25, 0.75, 0, 0.12], shop: [0, F.h - 1.05, 0.15, 0, 0.18], curtain: [0, F.h - 0.16, 0.08, 0, 0.1], balc: [2.9, 2.15, 0.12, 3.6, 0.95] }[st];
        if (!spec_ || L < 1.6) { wq(0, L, y, y1, col); y = y1; continue; }
        let [ww, wh, ws, pitch, dep] = spec_; const m = 0.45; let wins = [];
        if (!ww) wins = [[m, L - m]]; else { const k = Math.max(1, Math.floor((L - 2 * m) / pitch)), p = (L - 2 * m) / k; for (let i2 = 0; i2 < k; i2++) { const uc = m + (i2 + 0.5) * p, hw = Math.min(ww, p - 0.35) / 2; wins.push([uc - hw, uc + hw]); } }
        const ya = y + ws, yb = y + ws + wh, fcol = st === "balc" || st === "std" || st === "wide" ? WHITE : b.frame === "white" ? WHITE : ALU;
        wq(0, L, y, ya, col); wq(0, L, yb, y1, col); let u = 0; for (const [u0, u1] of wins) { wq(u, u0, ya, yb, col); u = u1; } wq(u, L, ya, yb, col);
        for (const [u0, u1] of wins) {
          const rev = col.map((v) => v * 0.86);                              // 창 깊이 (네 안쪽 면)
          Q(at(u0, ya), at(u0, ya, -dep), at(u0, yb, -dep), at(u0, yb), [dx, 0, dz], [[0, 0], [dep, 0], [dep, wh], [0, wh]], rev, mat, seed, 250); Q(at(u1, ya, -dep), at(u1, ya), at(u1, yb), at(u1, yb, -dep), [-dx, 0, -dz], [[0, 0], [dep, 0], [dep, wh], [0, wh]], rev, mat, seed, 250);
          Q(at(u0, yb), at(u0, yb, -dep), at(u1, yb, -dep), at(u1, yb), [0, -1, 0], [[0, 0], [dep, 0], [dep, 1], [0, 1]], rev, mat, seed, 250); Q(at(u1, ya), at(u1, ya, -dep), at(u0, ya, -dep), at(u0, ya), [0, 1, 0], [[0, 0], [dep, 0], [dep, 1], [0, 1]], rev, mat, seed, 250);
          const nP = Math.max(1, Math.round((u1 - u0) / (st === "shop" || st === "strip" || st === "curtain" ? 1.4 : 1.15)));
          for (let k = 0; k < nP; k++) { const p0 = u0 + (u1 - u0) * k / nP, p1 = u0 + (u1 - u0) * (k + 1) / nP, r = Math.abs(Math.sin((p0 * 12.9 + y * 78.2 + seed) * 43.7)) % 1, g = st === "curtain" ? b.glass || [0.012, 0.034, 0.045] : st === "shop" ? [0.03 + 0.05 * r, 0.032 + 0.045 * r, 0.03 + 0.04 * r] : r < 0.35 ? [0.22, 0.3, 0.28] : [0.02, 0.03, 0.035];
            glassQ(at(p1, ya, -dep), at(p0, ya, -dep), at(p0, yb, -dep), at(p1, yb, -dep), nn, g); if (k) { const q = at(p0, (ya + yb) / 2, -dep + 0.03); bar(q, 0.055, wh, 0.07, yaw, fcol); } }
          const mid = at((u0 + u1) / 2, 0, -dep + 0.03); for (const yy of [ya + 0.03, yb - 0.03]) bar([mid[0], yy, mid[2]], u1 - u0, 0.06, 0.08, yaw, fcol); for (const uu of [u0 + 0.03, u1 - 0.03]) bar(at(uu, (ya + yb) / 2, -dep + 0.03), 0.06, wh, 0.08, yaw, fcol);
          if (st === "std" || st === "wide") { const q = at((u0 + u1) / 2, ya - 0.03, 0.05); bar(q, u1 - u0 + 0.16, 0.06, 0.14, yaw, [0.6, 0.6, 0.58]); }
          if (st === "balc") { const q = at((u0 + u1) / 2, ya, 0.0); for (const h of [1.0, 0.5]) bar([q[0], ya + h, q[2]], u1 - u0, 0.04, 0.04, yaw, [0.35, 0.36, 0.36]); const k = Math.round((u1 - u0) / 0.16); for (let i2 = 1; i2 < k; i2++) bar(at(u0 + (u1 - u0) * i2 / k, ya + 0.5, 0), 0.018, 1.0, 0.018, yaw, [0.4, 0.41, 0.41]); }
          if (st === "shop") { const q = at((u0 + u1) / 2, y + 2.15, -dep + 0.03); bar(q, u1 - u0, 0.05, 0.07, yaw, fcol); }
        }
        if (st === "curtain") { const q = at(L / 2, y1 - 0.04, 0.02); bar(q, L - 0.1, 0.14, 0.1, yaw, ALU); }
        y = y1;
      }
      if (para > 0) { wq(0, L, top, top + para, base); Q(at(L, top + para, -0.2), at(L, top + para, 0.04), at(0, top + para, 0.04), at(0, top + para, -0.2), [0, 1, 0], [[0, 0], [0.2, 0], [0.2, L], [0, L]], [0.72, 0.72, 0.7], mat, seed, 250); Q(at(0, top, -0.2), at(L, top, -0.2), at(L, top + para, -0.2), at(0, top + para, -0.2), [-n[0], 0, -n[1]], [[0, 0], [L, 0], [L, para], [0, para]], base.map((v) => v * 0.8), mat, seed, 250); }
    }
    // 지붕
    const rc = lin(rf.col || "#6f8f78"), xs = P.map((q) => q[0]), zs = P.map((q) => q[1]), x0 = Math.min(...xs) - 0.4, x1 = Math.max(...xs) + 0.4, z0 = Math.min(...zs) - 0.4, z1 = Math.max(...zs) + 0.4;
    if (rf.type === "gable") { const rise = rf.rise || 1.8, axX = rf.axis === "x", mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const E = axX ? [[x0, top, z0], [x1, top, z0], [x1, top + rise, mz], [x0, top + rise, mz], [x1, top, z1], [x0, top, z1]] : [[x0, top, z1], [x0, top, z0], [mx, top + rise, z0], [mx, top + rise, z1], [x1, top, z0], [x1, top, z1]], l = axX ? x1 - x0 : z1 - z0, s = axX ? (z1 - z0) / 2 : (x1 - x0) / 2, hy = Math.hypot(s, rise), ny = s / hy, nh = rise / hy;
      Q(E[1], E[0], E[3], E[2], axX ? [0, ny, -nh] : [-nh, ny, 0], [[l, 0], [0, 0], [0, hy], [l, hy]], rc, "metal", seed, 250); Q(E[5], E[4], E[2], E[3], axX ? [0, ny, nh] : [nh, ny, 0], [[l, 0], [0, 0], [0, hy], [l, hy]], rc, "metal", seed, 250);
      for (const e of axX ? [x0 + 0.4, x1 - 0.4] : [z0 + 0.4, z1 - 0.4]) { const t3 = axX ? [[e, top, z0 + 0.4], [e, top, z1 - 0.4], [e, top + rise * 0.93, mz]] : [[x0 + 0.4, top, e], [x1 - 0.4, top, e], [mx, top + rise * 0.93, e]], out = axX ? [e < mx ? -1 : 1, 0, 0] : [0, 0, e < mz ? -1 : 1]; Q(t3[0], t3[1], t3[2], t3[2], out, [[0, 0], [s * 2, 0], [s, rise], [s, rise]], wall, mat, seed, 250); } }
    { const sh = THREE.ShapeUtils.triangulateShape(P.map((q) => new THREE.Vector2(q[0], q[1])), []); for (const t of sh) { const v = t.map((k) => [P[k][0], top - 0.01, P[k][1]]); const c = (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) - (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]); const o = c > 0 ? [0, 2, 1] : [0, 1, 2]; for (const k of o) { W.pos.push(...v[k]); W.nor.push(0, 1, 0); W.uv.push(v[k][0], v[k][2]); W.info.push(1, 5, 10, seed); W.extra.push(103, -1); W.col.push(...rc); } } }
    // 간판 · 차양
    const face = (f) => b._edges.filter((e) => e.fc === f).sort((p, q) => q.L - p.L)[0];
    for (const s of b.signs || []) { const e = face(s.face); if (!e) continue; const u = e.L / 2 - (s.at || 0) * e.L / 2; SG.push({ ...s, p: [e.a[0] + e.dx * u + e.n[0] * 0.14, y0 + s.y, e.a[1] + e.dz * u + e.n[1] * 0.14], yaw: e.yaw, w: Math.min(s.w, s.face && !s.vert ? e.L - 0.2 : s.w) }); }
    for (const s of b.awn || []) { const e = face(s.face); if (!e) continue; const g = new THREE.BoxGeometry(e.L - 0.6, 0.05, 1.3); g.rotateX(0.35); g.rotateY(e.yaw); g.translate(e.a[0] + e.dx * e.L / 2 + e.n[0] * 0.62, y0 + s.y, e.a[1] + e.dz * e.L / 2 + e.n[1] * 0.62); const c = new Float32Array(g.attributes.position.count * 3), k = lin(s.col); for (let i = 0; i < c.length; i += 3) c.set(k, i); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.deleteAttribute("uv"); FR.push(g); }
  }
  // 소품 (발표.json realsite.props — 가로등 · CCTV · 안내판 · 차막이 · 정자 · 전화 부스 · 화분 · 낮은 담)
  const part = (g, col, x, y, z, yaw = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv"); g.rotateY(yaw); g.translate(x, y, z); const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set(col, i); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); FR.push(g); };
  const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  for (const p of spec?.props || []) { const yw = p.yaw || 0, [x, z] = p.at || p.path[0], y = groundAt(x, z); if (y == null) continue; const cs = Math.cos(yw), sn = Math.sin(yw), loc = (a, b) => [x + a * cs + b * sn, z - a * sn + b * cs];
    if (p.k === "lamp") { const D = [0.016, 0.018, 0.017]; part(cyl(0.17, 0.2, 0.9), D, x, y + 0.45, z); part(cyl(0.06, 0.09, 6.4), D, x, y + 4, z); for (const h of [1.0, 2.4, 6.6]) part(cyl(0.13, 0.13, 0.12), D, x, y + h, z); const g = box(1.7, 0.07, 0.07); g.rotateZ(0.2); const [ax, az] = loc(0.8, 0); part(g, D, ax, y + 7.15, az, yw); const [hx, hz] = loc(1.75, 0); part(box(0.55, 0.13, 0.26), [0.1, 0.1, 0.1], hx, y + 7.28, hz, yw); }
    else if (p.k === "cctv") { const D = [0.3, 0.31, 0.32]; part(cyl(0.07, 0.1, 5.6), D, x, y + 2.8, z); part(box(2.6, 0.08, 0.08), D, x, y + 4.6, z, yw); part(box(1.2, 0.07, 0.07), D, ...[loc(0.6, 0)].flatMap(([a, b]) => [a, y + 4.1, b]), yw); part(box(0.8, 0.26, 0.04), [0.75, 0.4, 0.02], ...[loc(-0.6, 0.06)].flatMap(([a, b]) => [a, y + 4.35, b]), yw); for (const q of [-1.2, 1.2]) { const [a, b] = loc(q, 0); part(box(0.34, 0.16, 0.16), [0.6, 0.6, 0.6], a, y + 4.75, b, yw); } part(box(0.42, 0.6, 0.22), [0.55, 0.56, 0.55], ...[loc(0, 0.15)].flatMap(([a, b]) => [a, y + 1.6, b]), yw); }
    else if (p.k === "board") { const w = p.w || 2.4, h = p.h || 1.5, b = p.y ?? 0.9, D = [0.035, 0.03, 0.03]; for (const q of [-w / 2 + 0.15, w / 2 - 0.15]) { const [a, c] = loc(q, 0); part(box(0.1, b + h, 0.1), D, a, y + (b + h) / 2, c, yw); } part(box(w, h, 0.09), D, x, y + b + h / 2, z, yw); const [fx, fz] = loc(0, 0.06); SG.push({ p: [fx, y + b + h / 2, fz], yaw: yw, w: w - 0.2, h: h - 0.2, text: h > 1.2 ? " " : p.text || "안내", bg: p.bg || "#e9ebe8", fg: p.fg || "#1f3a6b" }); if (h > 1.2) { const [qx, qz] = loc(0, 0.075); SG.push({ p: [qx, y + b + h - 0.32, qz], yaw: yw, w: w * 0.62, h: 0.26, text: p.text || "안내", bg: "#1f3a6b", fg: "#f2f4f6" }); for (let i = 0; i < 6; i++) { const [c, d] = loc(i % 2 ? -0.1 : 0, 0.1); part(box(w * (0.7 - 0.06 * (i % 3)), 0.035, 0.02), [0.12, 0.13, 0.15], c, y + b + h - 0.62 - i * 0.15, d, yw); } } }
    else if (p.k === "curb") { let t = 0; for (let i = 0; i + 1 < p.path.length; i++) { const [ax, az] = p.path[i], [bx, bz] = p.path[i + 1], L = Math.hypot(bx - ax, bz - az); for (let u = 0.5; u < L; u += 1) { const cx = ax + (bx - ax) * u / L, cz = az + (bz - az) * u / L, gy = groundAt(cx, cz); part(box(0.98, 0.28, 0.3), t++ % 2 ? [0.03, 0.03, 0.03] : [0.62, 0.42, 0.02], cx, (gy ?? y) + 0.13, cz, Math.atan2(-(bz - az), bx - ax)); } } }
    else if (p.k === "pergola") { const D = [0.035, 0.022, 0.014]; for (const a of [-1.7, 0, 1.7]) for (const b of [-1.7, 1.7]) { const [c, d] = loc(a, b); part(box(0.16, 2.5, 0.16), D, c, y + 1.25, d, yw); } part(box(3.9, 0.18, 3.9), D, x, y + 2.55, z, yw); const g = new THREE.ConeGeometry(3.1, 1.3, 4); g.rotateY(Math.PI / 4); part(g, [0.04, 0.03, 0.025], x, y + 3.25, z, yw); for (const b of [-1.3, 1.3]) { const [c, d] = loc(0, b); part(box(3, 0.08, 0.4), [0.22, 0.14, 0.08], c, y + 0.45, d, yw); part(box(2.6, 0.4, 0.08), D, c, y + 0.2, d, yw); } }
    else if (p.k === "booth") { const D = [0.38, 0.55, 0.58]; for (const a of [-0.48, 0.48]) for (const b of [-0.48, 0.48]) { const [c, d] = loc(a, b); part(box(0.07, 2.3, 0.07), D, c, y + 1.15, d, yw); } part(box(1.1, 0.22, 1.1), D, x, y + 2.35, z, yw); for (const h of [0.15, 0.95]) for (const [a, b, w, d] of [[0, -0.48, 0.96, 0.05], [0, 0.48, 0.96, 0.05], [-0.48, 0, 0.05, 0.96], [0.48, 0, 0.05, 0.96]]) { const [c, e] = loc(a, b); part(box(w, 0.07, d), D, c, y + h, e, yw); } const [c, d] = loc(0, -0.3); part(box(0.4, 0.7, 0.2), [0.12, 0.2, 0.35], c, y + 1.35, d, yw); }
    else if (p.k === "planter") { part(cyl(0.62, 0.4, 0.45, 18), [0.5, 0.48, 0.44], x, y + 0.23, z); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.5 * Math.sqrt((i + 0.5) / 26); part(new THREE.IcosahedronGeometry(0.11, 0), i % 3 ? [0.62, 0.42, 0.03] : [0.05, 0.16, 0.03], x + Math.cos(a) * r, y + 0.5 + 0.06 * (i % 2), z + Math.sin(a) * r); } }
    else if (p.k === "wall") { const col = lin(p.col || "#b9b4aa"), h = p.h || 1.2; for (let i = 0; i + 1 < p.path.length; i++) { const [ax, az] = p.path[i], [bx, bz] = p.path[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.5); for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, cx = ax + (bx - ax) * u, cz = az + (bz - az) * u, gy = groundAt(cx, cz) ?? y, yy = Math.atan2(-(bz - az), bx - ax); part(box(L / n + 0.01, h + 0.6, 0.2), col, cx, gy + h / 2 - 0.3, cz, yy); part(box(L / n + 0.01, 0.08, 0.28), [0.5, 0.49, 0.46], cx, gy + h + 0.03, cz, yy); } } }
  }
  if (!W.pos.length) return { group, colliders, skip, paint };
  const G = new THREE.BufferGeometry(); for (const [k, n, a] of [["position", 3, W.pos], ["normal", 3, W.nor], ["uv", 2, W.uv], ["aInfo", 4, W.info], ["aExtra", 2, W.extra], ["color", 3, W.col]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  const add = (g, m, name, cast = true) => { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; group.add(o); return o; };
  colliders.push(add(G, wallMat, "마을 실제 건물"));
  if (GL.pos.length) { const g = new THREE.BufferGeometry(); for (const [k, a] of [["position", GL.pos], ["normal", GL.nor], ["color", GL.col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); add(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, envMapIntensity: 1.6 }), "실제 건물 유리", false); }
  if (FR.length) add(mergeGeometries(FR.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), "마을 세부 실제 건물 틀");
  if (SG.length) { const cw = 1024, rh = 128, cv = document.createElement("canvas"); cv.width = cw; cv.height = rh * SG.length; const c = cv.getContext("2d"), gs = [];
    SG.forEach((s, i) => { const y = i * rh; c.fillStyle = s.bg || "#f4f2ee"; c.fillRect(0, y, cw, rh); const tw = s.vert ? rh * s.h / s.w : rh * s.w / s.h, sx = Math.min(tw, cw); c.save(); c.fillStyle = s.fg || "#c2272d"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 ${Math.round(rh * 0.62)}px "Noto Sans KR","Malgun Gothic",sans-serif`;
      if (s.vert) { const ch = [...s.text]; ch.forEach((t, k) => { c.save(); c.translate(sx * (k + 0.5) / ch.length, y + rh / 2); c.rotate(-Math.PI / 2); c.fillText(t, 0, 0); c.restore(); }); } else { const mw = c.measureText(s.text).width; c.translate(sx / 2, y + rh / 2); if (mw > sx * 0.92) c.scale(sx * 0.92 / mw, 1); c.fillText(s.text, 0, 4); } c.restore();
      const g = new THREE.BoxGeometry(s.w, s.h, 0.12), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) { let u = uv.getX(k), v = uv.getY(k); const fr = k >= 16 && k < 20; if (!fr) { u = 0.002; v = 0.02; } else if (s.vert) { const t = u; u = 1 - v; v = t; u *= sx / cw; } else u *= sx / cw; uv.setXY(k, u, 1 - (y + (1 - v) * rh) / cv.height); } g.rotateY(s.yaw); g.translate(...s.p); gs.push(g); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 });
    m.onBeforeCompile = (sh) => { sh.uniforms.uLamp = U.uLamp; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLamp;").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = diffuseColor.rgb * uLamp * 1.1;"); }; m.customProgramCacheKey = () => "realsign";
    add(mergeGeometries(gs), m, "실제 건물 간판", false); }
  log(`동 둘레 실제 건물 ${list.length}채 · ${Math.round(W.pos.length / 9)}면`);
  return { group, colliders, skip, paint };
}
