// 발표 화면 — 시작 이야기의 바탕 지도 (연필 스케치). 사이트 지형 자료(매끈하게 푼 높이 · 도로 칸 · 마을 지붕)로 직접 그림:
//   크림 종이 · 등고선(5m, 25m 마다 진하게) · 해안선 · 바다 가로 빗금 · 도로 · 공간 지붕 · 바다 이름 · 방위표 · 축척.
//   좌표: 화면 (x, z) — 북쪽 = −z 가 위.  toPx(x, z) → 지도 픽셀.
export function drawSketchMap({ field, rect, sea, roofs = [], size = 1400, labels = {} }) {
  const S = size, W = rect.x1 - rect.x0, D = rect.z1 - rect.z0;
  const toPx = (x, z) => [((x - rect.x0) / W) * S, ((z - rect.z0) / D) * S];
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d");
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 종이
  g.fillStyle = "#f8f8f7"; g.fillRect(0, 0, S, S);
  // 높이 격자
  const N = 300, hs = new Float32Array((N + 1) * (N + 1)), rd = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = rect.x0 + (i / N) * W, z = rect.z0 + (j / N) * D;
    const h = field.at(x, z); hs[j * (N + 1) + i] = h == null ? sea - 8 : h;
    const c = field.clsAt(x, z); rd[j * (N + 1) + i] = h != null && h > sea && c && c[0] > 120 ? 1 : 0;
  }
  const cell = S / N;
  // 마칭 스퀘어 (선분만 — 연필로 따로따로 그어도 자연스러움)
  function iso(arr, level, draw) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = arr[j * (N + 1) + i], b = arr[j * (N + 1) + i + 1], c = arr[(j + 1) * (N + 1) + i + 1], d = arr[(j + 1) * (N + 1) + i];
      const k = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
      if (k === 0 || k === 15) continue;
      const x0 = i * cell, y0 = j * cell;
      const lerp = (p, q) => (level - p) / ((q - p) || 1e-6);
      const T = [x0 + lerp(a, b) * cell, y0], R = [x0 + cell, y0 + lerp(b, c) * cell], B = [x0 + lerp(d, c) * cell, y0 + cell], L = [x0, y0 + lerp(a, d) * cell];
      const segs = { 1: [L, B], 2: [B, R], 3: [L, R], 4: [T, R], 5: [L, T, B, R], 6: [T, B], 7: [L, T], 8: [L, T], 9: [T, B], 10: [T, R, L, B], 11: [T, R], 12: [L, R], 13: [B, R], 14: [L, B] }[k];
      for (let s = 0; s < segs.length; s += 2) draw(segs[s], segs[s + 1]);
    }
  }
  const pencil = (style, w, alpha) => { g.strokeStyle = style; g.lineWidth = w; g.globalAlpha = alpha; g.lineCap = "round"; };
  // 바다: 옅은 물빛 + 가로 빗금 (바다 칸만)
  const seaMask = document.createElement("canvas"); seaMask.width = seaMask.height = S;
  { const m = seaMask.getContext("2d"); m.fillStyle = "#000";
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (hs[j * (N + 1) + i] < sea + 0.2) m.fillRect(i * cell - 0.5, j * cell - 0.5, cell + 1, cell + 1); }
  const hatch = document.createElement("canvas"); hatch.width = hatch.height = S;
  { const h = hatch.getContext("2d"); h.fillStyle = "rgba(122,150,160,.16)"; h.fillRect(0, 0, S, S);
    h.strokeStyle = "rgba(70,95,110,.45)"; h.lineWidth = 0.9;
    for (let y = 4; y < S; y += 7) { h.beginPath(); let x = -10; h.moveTo(x, y);
      while (x < S + 10) { x += 26 + rnd() * 30; h.lineTo(x, y + (rnd() - 0.5) * 1.6); if (rnd() < 0.18) { x += 8 + rnd() * 18; h.moveTo(x, y + (rnd() - 0.5)); } } h.stroke(); }
    h.globalCompositeOperation = "destination-in"; h.drawImage(seaMask, 0, 0); }
  g.drawImage(hatch, 0, 0);
  // 등고선
  for (let lv = Math.ceil((sea + 5) / 5) * 5; lv < 160; lv += 5) {
    const major = Math.abs(lv % 25) < 1e-6;
    pencil("#777777", major ? 1.1 : 0.6, major ? 0.55 : 0.32);
    g.beginPath(); iso(hs, lv, (p, q) => { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }); g.stroke();
  }
  // 도로 (칸 → 옅은 회색 + 가장자리 선)
  { const rm = document.createElement("canvas"); rm.width = rm.height = S; const r = rm.getContext("2d"); r.fillStyle = "rgba(140,140,140,.30)";
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (rd[j * (N + 1) + i]) r.fillRect(i * cell - 0.4, j * cell - 0.4, cell + 0.8, cell + 0.8);
    g.globalAlpha = 1; g.drawImage(rm, 0, 0);
    pencil("#5a5a5a", 0.8, 0.55); g.beginPath(); iso(rd, 0.5, (p, q) => { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }); g.stroke(); }
  // 공간 지붕 (위를 보는 세모 — 진한 연필 채움)
  g.globalAlpha = 0.62; g.fillStyle = "#444444";
  for (const t of roofs) { const a = toPx(t[0], t[1]), b = toPx(t[2], t[3]), c = toPx(t[4], t[5]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fill(); }
  // 해안선 (두 번 그어 연필 느낌)
  for (const [w, al, o] of [[2.2, 0.85, 0], [1.0, 0.5, 0.8]]) {
    pencil("#262626", w, al); g.beginPath(); iso(hs, sea + 0.25, (p, q) => { g.moveTo(p[0] + o, p[1] - o * 0.6); g.lineTo(q[0] + o, q[1] - o * 0.6); }); g.stroke();
  }
  g.globalAlpha = 1;
  // 글자 · 방위표 · 축척
  g.fillStyle = "#333333"; g.textAlign = "center";
  g.font = `italic 34px "MakesSerif", "Noto Serif KR", serif`;
  for (const [txt, x, z] of labels.sea || []) { const [u, v] = toPx(x, z); g.globalAlpha = 0.7; g.fillText(txt, u, v); }
  g.font = `26px "MakesSerif", "Noto Serif KR", serif`;
  for (const [txt, x, z] of labels.land || []) { const [u, v] = toPx(x, z); g.globalAlpha = 0.62; g.fillText(txt, u, v); }
  g.globalAlpha = 0.85; g.strokeStyle = "#262626"; g.lineWidth = 1.6;
  { const cx = S - 90, cy = 110; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - 44); g.lineTo(cx - 10, cy + 6); g.lineTo(cx, cy - 2); g.closePath(); g.fillStyle = "#262626"; g.fill();
    g.font = `22px "MakesSerif", serif`; g.fillText("N", cx, cy - 52); }
  { const m100 = (100 / W) * S, x = 70, y = S - 70; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2 * m100, y);
    for (let k = 0; k <= 2; k++) { g.moveTo(x + k * m100, y - 8); g.lineTo(x + k * m100, y + 8); } g.stroke();
    g.font = `18px "MakesSerif", serif`; g.fillStyle = "#262626"; g.fillText("0", x, y + 28); g.fillText("100", x + m100, y + 28); g.fillText("200 m", x + 2 * m100, y + 28); }
  g.globalAlpha = 1;
  return { canvas: cv, toPx, size: S };
}

// 점들의 들로네 삼각분할 (Bowyer–Watson — 점 몇 개라 단순하게) → { tris: [[i,j,k]…], edges: [[i,j]…] }
export function delaunay(pts) {
  const P = pts.map((p) => [p[0], p[1]]);
  let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
  for (const [x, y] of P) { mx = Math.min(mx, x); my = Math.min(my, y); Mx = Math.max(Mx, x); My = Math.max(My, y); }
  const d = Math.max(Mx - mx, My - my) * 20, cx = (mx + Mx) / 2, cy = (my + My) / 2;
  const n = P.length; P.push([cx - d, cy - d], [cx + d, cy - d], [cx, cy + d]);
  let tris = [[n, n + 1, n + 2]];
  const circ = (t) => { const [a, b, c] = t.map((k) => P[k]); const D2 = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    const ux = ((a[0] ** 2 + a[1] ** 2) * (b[1] - c[1]) + (b[0] ** 2 + b[1] ** 2) * (c[1] - a[1]) + (c[0] ** 2 + c[1] ** 2) * (a[1] - b[1])) / D2;
    const uy = ((a[0] ** 2 + a[1] ** 2) * (c[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (a[0] - c[0]) + (c[0] ** 2 + c[1] ** 2) * (b[0] - a[0])) / D2;
    return [ux, uy, (a[0] - ux) ** 2 + (a[1] - uy) ** 2]; };
  for (let i = 0; i < n; i++) {
    const p = P[i], bad = [], keep = [];
    for (const t of tris) { const [ux, uy, r2] = circ(t); ((p[0] - ux) ** 2 + (p[1] - uy) ** 2 < r2 ? bad : keep).push(t); }
    const edges = [];
    for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
      const k = edges.findIndex((e) => (e[0] === b && e[1] === a) || (e[0] === a && e[1] === b));
      if (k >= 0) edges.splice(k, 1); else edges.push([a, b]);
    }
    tris = keep.concat(edges.map(([a, b]) => [a, b, i]));
  }
  tris = tris.filter((t) => t.every((k) => k < n));
  const es = new Map();
  for (const t of tris) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) es.set(a < b ? `${a},${b}` : `${b},${a}`, [Math.min(a, b), Math.max(a, b)]);
  return { tris, edges: [...es.values()] };
}
