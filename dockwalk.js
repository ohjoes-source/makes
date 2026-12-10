// 도킹 브릿지를 오가는 사람들 (2026-12-09 사용자: 각 동에서 선회할 때 브릿지에서 도킹 브릿지로 사람들이 건너오고 건너가는 연출이 몇 명씩) —
//   발표 투어에서 동에 멈추면 그 동의 길(man.dock_walks — 발표/도킹길.json: 브릿지 걷는 길 → 도킹 브릿지 → 동 문 안)에 사람을 세우고, 떠나면 거둠. 길 끝(문 안 · 브릿지 위)에서 되돌아 걸음.
import * as THREE from "three";
export function createDockWalk({ walks, life, phys, count = 7 }) {
  const by = {}; for (const w of walks || []) (by[w.dong] ||= []).push({ pts: w.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), kind: "dock", hw: 0.4 });
  let cur = null, ps = [];
  const len = (w) => { let L = 0; for (let i = 1; i < w.pts.length; i++) L += w.pts[i].distanceTo(w.pts[i - 1]); return L; };
  function clear() { const L = life(); for (const p of ps) { p.pin = null; L?.removePerson?.(p); } ps = []; }
  return {
    state: () => ({ cur, n: ps.length }),
    update(d) {
      if (d === cur) return; const L = life(); if (d && !L?.avatarsReady?.()) return;
      clear(); cur = d; const W = d && by[d]; if (!W) return;
      for (const w of W) if (!w.seen) { w.seen = true; for (const p of w.pts) { const y = phys?.floorBelow?.(p.x, p.y + 0.9, p.z, 1.6); if (y != null && Math.abs(y - p.y) < 0.6) p.y = y; } }
      if (L.cleanPath && !W.done) { const C = W.flatMap((w) => L.cleanPath(w)).filter((w) => len(w) > 5); if (C.length) { W.length = 0; W.push(...C); } W.done = true; }                 // 난간 · 기둥을 비켜 가게 (crowdfix.js)   // 지금 모형의 바닥에 맞춤
      const n = Math.max(3, Math.round(count / W.length));
      for (const w of W) { const l = len(w), m = Math.max(3, Math.min(n, Math.round(l / 5))); for (let k = 0; k < m; k++) { const p = L.addPerson(0, 0, 0, 0, "walker", { path: w, s: l * ((k + 0.25 + Math.random() * 0.5) / m), dir: k % 2 ? 1 : -1, speed: 1.1 }); if (!p) continue; p.side = 0.22 + Math.random() * 0.25; p.pin = true; ps.push(p); } }
    },
  };
}
