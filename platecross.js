// F → G (2026-12-16 사용자): 플랫폼이 실제 이동 속도(에스컬레이터 수준 0.5 m/s)로 지나가는 동안, 브릿지 위를 걷던 사람들이 코어 위쪽 바닥판(건넘 발판)을 밟고 반대편 보행로로 건너감.
//   자리 · 시간 = tour.js 의 SLOW.G (구간 비율 a ~ b 동안 s0 에서 V 로). 사람은 다리에 붙은 좌표로 걷고, 발판 위에서는 발판과 같이 움직임 → 발이 안 미끄러짐.
import * as THREE from "three";
const TOP = 1.5, PX = 2.12, EDGE = 3.1, VW = 1.12, VC = 0.98;      // 걷는 면 높이 · 발판 가운데 x · 보행로에서 걷던 줄(틈 가운데에서) · 걷는 속도 · 건너는 속도
// [아바타, 건너기 시작하는 때 s, 처음 쪽(z), 발판(−1 뒤 · 1 앞), 오는 방향, 간 뒤 방향, 줄 비킴]
const WHO = [[1, 0.6, -1, -1, 1, 1, 0], [4, 2.0, 1, 1, -1, -1, 0.85], [2, 4.1, -1, -1, 1, 1, 0.25], [6, 5.3, -1, -1, 1, 1, -0.1], [3, 6.2, 1, 1, -1, 1, -0.15], [7, 8.6, -1, 1, 1, 1, 0.1]];
export function createPlateCross({ life, tour, stops, path, isTour, warm = null }) {
  const S = { P: null, tried: 0, leg: -1, M: null }, _a = new THREE.Vector3(), _d = new THREE.Vector3();
  const ensure = () => { const L = life(); if (S.P) return true; if (!L?.addPerson || !L.avatarsReady?.()) return false; const A = []; for (const w of WHO) { const p = L.addPerson(0, 0, 0, 0, "agent", { av: w[0] }); if (p) { p.pin = "hide"; p.root.visible = false; A.push({ p, w, yaw: null }); } } if (!A.length) return false; S.P = A; for (const q of A) warm?.(q.p.root); return true; };
  const hide = () => { if (S.shown) { S.shown = false; for (const [p, v] of S.off || []) p.pin = v; S.off = null; for (const q of S.P) { q.p.pin = "hide"; q.p.root.visible = false; q.yaw = null; } } };
  function update(dt) {
    const st = tour.state; if (!isTour()) { if (S.P) hide(); return; }
    const L = st.phase === "travel" ? tour.legs[st.leg] : null, sl = L?.slow;
    if (!sl) { if (S.P) hide(); else if (st.phase === "hold") ensure(); return; }
    const u = st.t / L.T; if (u < sl.a - 0.2 || u > sl.b + 0.2 || !ensure()) { if (S.P) hide(); return; }
    S.shown = true;
    const tau = (u - sl.a) * L.T, Tm = (sl.b - sl.a) * L.T; path.at(sl.s0, _a); path.dir(sl.s0, _d); const yw = Math.atan2(_d.x, _d.z);
    if (!S.off) { S.off = []; const mine = new Set(S.P.map((q) => q.p)); for (const p of life().people) { if (mine.has(p) || p.pin) continue; const X = p.root.position.x - _a.x, Z = p.root.position.z - _a.z, Y = p.root.position.y - _a.y, x = X * _d.x + Z * _d.z, z = -X * _d.z + Z * _d.x; if (x > -14 && x < 20 && Math.abs(z) < 7 && Math.abs(Y - TOP) < 2) { S.off.push([p, p.pin]); p.pin = "hide"; } } }   // 원래 그 자리에 서서 이야기하던 무리는 잠깐 비킴 (발판 앞을 가리고 건너는 사람과 겹쳤음)
    const at = (t) => sl.v * Math.max(0, Math.min(Tm, t));                        // 그때 플랫폼이 간 거리
    for (const q of S.P) { const [, t0, sd, pl, d1, d2, off] = q.w, E = EDGE + off, t1 = t0 + 2 * E / VC, X = pl * PX; let x, z, f, v;
      if (tau < t0) { x = X + at(t0) + d1 * VW * (tau - t0); z = sd * E; f = d1 > 0 ? 0 : Math.PI; v = VW; }
      else if (tau < t1) { x = X + at(tau); z = sd * (E - VC * (tau - t0)); f = sd > 0 ? Math.PI / 2 : -Math.PI / 2; v = VC; }   // 몸은 가로질러, 발판이 실어 나름
      else { x = X + at(t1) + d2 * VW * (tau - t1); z = -sd * E; f = d2 > 0 ? 0 : Math.PI; v = VW; }
      const R = q.p.root; q.p.pin = true; R.visible = true; R.position.set(_a.x + _d.x * x - _d.z * z, _a.y + TOP + 0.02, _a.z + _d.z * x + _d.x * z);
      const y = yw + f; q.yaw ??= y; q.yaw += Math.atan2(Math.sin(y - q.yaw), Math.cos(y - q.yaw)) * Math.min(1, dt * 5.5); R.rotation.y = q.yaw; q.p.setGait?.(st.paused ? 0 : v); }
  }
  return { update, state: S };
}
