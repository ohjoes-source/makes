// 발표 화면 — 여정: 주거동이 경로 브릿지(L8) 중심선을 따라 가고, 동마다 멈춰 카메라가 그 동을 보여 준다.
//   거리 s = 중심선의 평면 길이 (연결 브릿지 편집기 · 도킹 브릿지의 s 와 같음 — 도킹 자리가 곧 멈출 자리).
//   이동 = 사다리꼴 속도(부드러운 가속 · 감속), 구간 길이에 따라 6 ~ 22초, 최고 속도 제한.
//   카메라 = 따라가기(옆 · 뒤 · 위, 구간마다 좌우 번갈아) ↔ 동 보기(동과 주거동이 함께 들어오는 3/4 각, 천천히 돎), 바꿀 때 2.5초 섞음.
import * as THREE from "three";
import { s2w } from "./world.js";

const lerp = THREE.MathUtils.lerp, sstep = (x) => x * x * (3 - 2 * x);

export function makePath(centerline, railTop = 0.9) {
  const P = centerline.map((q) => s2w(q[0], q[1], q[2] + railTop));
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const L = S[S.length - 1];
  function at(s, out = new THREE.Vector3()) {
    s = Math.max(0, Math.min(L, s));
    let lo = 1, hi = S.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (S[m] < s) lo = m + 1; else hi = m; }
    const t = (s - S[lo - 1]) / (S[lo] - S[lo - 1] || 1e-9);
    return out.copy(P[lo - 1]).lerp(P[lo], t);
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function dir(s, out = new THREE.Vector3(), h = 2.5) {
    at(Math.max(0, s - h), _a); at(Math.min(L, s + h), _b);
    return out.set(_b.x - _a.x, 0, _b.z - _a.z).normalize();
  }
  function nearest(x, z, sMin = 0) {        // 월드 (x, z) 에서 가장 가까운 s (sMin 뒤에서만 — 고리라 처음 · 끝이 같은 동 옆을 지남)
    let best = { s: sMin, d: Infinity };
    for (let i = 1; i < P.length; i++) {
      if (S[i] < sMin) continue;
      const a = P[i - 1], ex = P[i].x - a.x, ez = P[i].z - a.z, l2 = ex * ex + ez * ez || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
      const d = Math.hypot(a.x + ex * t - x, a.z + ez * t - z);
      if (d < best.d) best = { s: S[i - 1] + t * (S[i] - S[i - 1]), d };
    }
    return best;
  }
  return { P, S, L, at, dir, nearest };
}

// 사다리꼴 속도 (가속 · 감속 구간 a 는 smoothstep 속도) → 0..1 위치
function trap(u, a = 0.22) {
  u = Math.max(0, Math.min(1, u));
  const vm = 1 / (1 - a);
  const acc = (x) => vm * a * (x * x * x - 0.5 * x * x * x * x);
  if (u < a) return acc(u / a);
  if (u > 1 - a) return 1 - acc((1 - u) / a);
  return vm * (0.5 * a + (u - a));
}

//   at "door" = 주거동 오른쪽 진입문이 route.door_s (경로 길이 m — Makes L8 = 3.2: B동 캐노피가 가장 평평하게 문턱 높이(마루 + 0.635)와 맞는 자리)에 오게 서는 자리
//   (주거동 가운데 = door_s − 문 가운데 doorX; 모양에 진입문이 없으면 auto 처럼)
export function resolveStops(text, man, path, routeId, doorX = null) {
  const warn = [];
  const docks = man.docks || [];
  let sMin = -25;
  const hasEnd = (text.stops || []).some((x) => x.at === "end");
  const stops = (text.stops || []).map((st, i) => {
    const d = man.dongs[st.dong];
    let s = st.at;
    if (s === "door" && doorX != null && text.route?.door_s != null) s = +text.route.door_s - doorX;
    if (s === "start") s = 0;
    else if (s === "end") s = path.L;
    else if (typeof s !== "number") {
      const dk = docks.find((k) => k.host === routeId && k.end?.on === st.dong);
      if (dk && dk.s != null) s = +dk.s;
      else if (dk && dk.end?.p) s = path.nearest(dk.end.p[0], -dk.end.p[1], sMin + 25).s;
      else if (d) { const c = d.center; s = path.nearest(c[0], -c[1], sMin + 25).s; }
      else { warn.push(`${st.dong}: 동 자료가 없어 건너뜀`); return null; }
    }
    if (hasEnd && st.at !== "end") s = Math.min(s, path.L - 30);
    s = Math.max(0, Math.min(path.L, s)); sMin = Math.max(sMin, s);
    return { ...st, idx: i, s };
  }).filter(Boolean);
  for (let i = 1; i < stops.length; i++) if (stops[i].s < stops[i - 1].s - 1) warn.push(`멈출 자리 순서가 경로와 다릅니다: ${stops[i - 1].dong} → ${stops[i].dong} (경로 순서로 다시 놓음)`);
  stops.sort((a, b) => a.s - b.s);
  return { stops, warn };
}

export function createTour({ path, stops, text, camera, house, hm, dongInfo, sea, hud, onStop, depotLine = null, depotMouth = null, rayHit = () => null, soft = () => false, sunDir = () => new THREE.Vector3(0, 1, 0), onFly = null }) {
  const route = text.route || {};
  const v = route.speed || 18, vmax = route.max_speed || 34;
  const legs = [];
  let prev = stops.length && stops[0].s < 30 ? stops[0].s : 0;
  for (let i = 0; i < stops.length; i++) {
    const D = Math.max(0, stops[i].s - prev);
    let T = Math.min(22, Math.max(i === 0 ? 6 : D > 60 ? 11.5 : 9, D / v));
    if (D / T > vmax) T = D / vmax;
    legs.push({ from: prev, to: stops[i].s, T: D < 1 ? 0 : T, D });
    prev = stops[i].s;
  }
  const st = {
    phase: "intro", t: 0, leg: -1, stop: -1, s: stops[0]?.s ?? 0, paused: false, manual: text.advance === "manual",
    cam: { pos: camera.position.clone(), tgt: new THREE.Vector3() }, blend: null, orbit: 0, side: 1, introYaw: 0,
  };
  // 사이트 가운데 · 크기 (처음 · 끝 하늘에서 보기)
  const box = new THREE.Box3(); for (const p of path.P) box.expandByPoint(p);
  const mid = box.getCenter(new THREE.Vector3()), span = box.getSize(new THREE.Vector3()).length();

  const H = new THREE.Vector3(), F = new THREE.Vector3(), R = new THREE.Vector3(), tmp = new THREE.Vector3();
  function placeHouse(s) {
    path.at(s, H); path.dir(s, F);
    house.position.copy(H);
    house.rotation.set(0, Math.atan2(-F.z, F.x), 0);
  }
  // 카메라가 땅 · 건물 · 물 속으로 들어가지 않게
  function lift(p, pad = 5) {
    const g = Math.max(hm ? hm.max(p.x, p.z, 8) : -1000, sea);
    if (p.y < g + pad) p.y = g + pad;
    return p;
  }
  // 따라가기: 짝수 구간 = 레일 높이 옆에서 낮게 (매달린 주거동이 데크 밑으로 보이게), 홀수 구간 = 높은 3/4 (풍경)
  //   좌우 · 높이는 0.4초마다 시선(카메라 → 주거동)이 건물 · 땅에 막히는지 높이 그림으로 보고 고름 (바꿀 때는 조금 더 좋아야 — 흔들리지 않게)
  const chase = { side: 1, lift: 0, next: 0 };
  function blocked(P, Tg) {
    let pen = 0;
    const L = P.distanceTo(Tg);
    for (let i = 1; i < 24; i++) {
      const u = i / 24, q = P.clone().lerp(Tg, u);
      if (L * (1 - u) < 13) break;                                   // 주거동 둘레 13m = 브릿지 자신
      const h = hm ? hm.at(q.x, q.z) : -1000;
      if (h > q.y - 1.0) pen += 1 + (h - q.y + 1.0) * 0.3;
    }
    return pen;
  }
  function chasePose(out, side, liftUp, low) {
    const k = 0.5 + 0.5 * Math.sin(st.t * 0.09);
    const back = low ? 24 + 10 * k : 42 + 16 * k, sd = (low ? 26 + 6 * (1 - k) : 32 + 10 * (1 - k)) * side, up = (low ? -1.0 + 2.5 * k : 24 + 12 * k) + liftUp;
    out.pos.copy(H).addScaledVector(F, -back).addScaledVector(R, sd); out.pos.y += up;
    out.tgt.copy(H).addScaledVector(F, low ? 6 : 16); out.tgt.y -= low ? 4.0 : 6.0;
    return out;
  }
  const _c = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  function chaseRig(out, dt) {
    R.set(-F.z, 0, F.x);
    const low = st.leg % 2 === 0;
    if (st.t >= chase.next) {
      chase.next = st.t + 0.4;
      const eye = H.clone(); eye.y -= 4;
      let best = null;
      for (const side of [chase.side, -chase.side]) for (const lf of low ? [0, 7, 15, 26] : [0, 12]) {
        chasePose(_c, side, lf, low);
        const g = hm ? hm.max(_c.pos.x, _c.pos.z, 6) : -1000;
        const sc = blocked(_c.pos, eye) * 3 + lf * 0.12 + (side !== chase.side ? 1.5 : 0) + (g > _c.pos.y - 5 ? 6 : 0) + Math.abs(lf - chase.lift) * 0.04;
        if (!best || sc < best.sc) best = { sc, side, lf };
      }
      chase.side = best.side; chase.lift += (best.lf - chase.lift) * 0.6;
    }
    chasePose(out, chase.side, chase.lift, low);
    lift(out.pos, 6);
    return out;
  }
  // ── 이동 카메라 (2026-12-09 사용자: 시점 전환이 어색함 → 한 번에 이어지는 카메라) ──
  //   컷으로 바꾸지 않고 드론 한 대처럼: 뒤 위에서 따라가다 → (짧은 구간) 발판에 내려앉거나 앞으로 돌아가 다가오는 플랫폼을 봄 / (긴 구간) 앞으로 돌아가 창으로 들어가 거실을 둘러보고 → 앞 풍경 → 창으로 나와 옆에서.
  //   자리 = 플랫폼 기준 [레일을 따라 앞 m, 레일 위 m, 오른쪽 m]. 창으로 드나드는 길은 플랫폼이 지나가는 틈 속이라 부재에 안 걸림.
  //   바깥을 도는 길은 좌우 · 시간 · 높이를 바꿔 본 것 중 브릿지 · 건물 · 땅을 덜 뚫고 플랫폼이 덜 가리는 것 (물리 광선으로 미리 훑음).
  const FL = { P: new THREE.Vector3(), T: new THREE.Vector3(), f: 42, in: false }, _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _fd = new THREE.Vector3();
  function railAt(s, out, d) { const q = Math.max(0, Math.min(path.L, s)); path.at(q, out); path.dir(q, d, 14); if (q !== s) out.addScaledVector(d, s - q); return out; }
  // 플랫폼의 유리 끝 · 유리 옆 (모양을 바꿔 골라도 맞게 광선으로) — e: 앞(+1) · 뒤(−1) · 0 없음, sd: 밖이 보이는 옆
  let ends = null; const ENDS = { 라움플란: { e: -1, z: 0.4, sd: 1 }, 사각: { e: 0, z: 0, sd: 1 }, 원형: { e: -1, z: 0.4, sd: -1 } };   // 발전형 셋은 미리 잰 값 (광선으로 재면 0.3초 멈칫)
  function houseEnds() {
    if (ends && (ends.e || performance.now() - ends.t < 1000)) return ends; house.updateMatrixWorld(true);   // (유리 끝을 못 찾은 결과는 1초만 — 플랫폼 모형이 바뀌는 중에 구한 빈 값이 남아 D → I 가 바깥 대본으로 갔음)
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), glass = (x0, y, z0, dx, dz, far) => { o.set(x0, y, z0).applyMatrix4(house.matrixWorld); d.set(dx, 0, dz).transformDirection(house.matrixWorld); rc.set(o, d); rc.far = far; const h = rc.intersectObject(house, true); const gl = (x) => !!x.object.material?.transparent || /glass|유리/i.test(x.object.name || "") || /glass|유리/i.test(x.object.material?.name || ""), solid = h.find((x) => !gl(x)); return h.some((x) => gl(x) && (!solid || x.distance < solid.distance - 0.3)) && (!solid || solid.distance > 3.2); };   // (빛을 구운 플랫폼 = 유리 재질이 transparent 가 아님 → 이름으로도 — D → I 안에서 창밖이 안 나오던 것, 2026-12-10)
    let e = 0, best = 0; for (const k of [-1, 1]) { let n = 0; for (const y of [-6.5, -6.1]) for (const z of [-1.4, -0.5, 0.4, 1.3]) if (glass(k * 10, y, z, -k, 0, 12)) n++; if (n > best && n >= 3) { best = n; e = k; } }
    let zz = 0, bz = 9; if (e) for (const z of [0.4, -0.5, 1.3, -1.4]) if (glass(e * 10, -6.3, z, -e, 0, 12) && Math.abs(z) < bz) { bz = Math.abs(z); zz = z; }
    let sd = 1, bs = -1; for (const k of [1, -1]) { let n = 0; for (const x of [2, 3.5, 5]) if (glass(e * x, -6.2, 0, 0, k, 8)) n++; if (n > bs) { bs = n; sd = k; } }
    return (ends = { e, z: zz, sd, t: performance.now() });
  }
  const SCRIPT = {
    A(k, { s, h, dt }) {                                                         // 바깥을 한 바퀴 — 레일에 매달린 공간
      k(0, [-34, 13 + h, 18 * s], [6, -3, 0]); k(0.3 + dt, [-12, -1 + h, 25 * s], [0, -5, 0], 40); k(0.58 + dt, [15, -5 + h, 18 * s], [0, -5.4, 0], 42); k(0.8, [27, -2 + h, 4 * s], [0, -4.6, 0], 40); k(1, [30, 4 + h, -15 * s], [2, -3, 0], 42); return true; },
    F(k, { s, h, e, z, dt }) { if (e >= 0) return false;                          // 유리 끝 → 거실 → 승강기를 타고 → 브릿지 위
      k(0, [-30, 10 + h, 18 * s], [0, -4, 0]); k(0.19 + dt, [-17, -4.8, 2 * s], [0, -6, 0], 50); k(0.31 + dt, [-8.4, -6.0, z], [0, -6.3, 0], 60); k(0.41, [-4.6, -5.95, 0.1], [1, -6.15, 0], 66); k(0.5, [-2.9, -5.95, 0], [2, -6.0, 0], 66); k(0.58, [-0.9, -5.95, 0], [2.4, -6.0, 0], 66); k(0.65, [-0.9, -4.6, 0], [0.4, -4.7, -3], 66); k(0.77, [-0.9, 2.2, 0], [-3.5, 2.3, -2.2], 66); k(0.83, [-0.9, 3.08, 0], [-7, 3.0, -0.2], 64); k(0.91, [-2.25, 3.1, 0], [-14, 2.4, 0.6 * s], 62); k(1, [-2.4, 3.15, 0.1 * s], [-20, 2.0, 5 * s], 60); return true; },
    G(k, { s, h }) {                                                            // 발판에 서서 브릿지 위를 보며 → 하늘로
      k(0, [-36, 16 + h, 16 * s], [14, -2, 0]); k(0.14, [-19, 10, 4 * s], [22, 0, 0], 46); k(0.22, [-4.5, 5.8, 0.2], [30, 1.2, 0], 55); k(0.3, [3.0, 3.35, 0], [34, 1.4, 0], 60); k(0.46, [3.4, 3.2, 0], [34, 1.8, 6 * s], 62); k(0.6, [0, 12, 3 * s], [24, -2, 4 * s], 54); k(0.77, [-6, 46 + h, 10 * s], [10, -6, 0], 44); k(1, [14, 20 + h, 38 * s], [4, -4, 0], 42); return true; },
    D(k, { s, h, e, dt }) {                                                      // 두 번째 타입: 물 위를 낮게 → 로지아로 들어가 거실 · 부엌 · 침실 → 반대편 창으로
      k(0, [-28, 8 + h, 26 * s], [4, -4, 0]); k(0.12, [-14, -6, 24 * s], [2, -5, 0], 40); k(0.23 + dt, [9, -9 + h * 0.5, 16 * s], [0, -6, 0], 46); if (e > 0) return false;
      k(0.34, [-21, -6.2, -1.5], [0, -6, 0], 50); k(0.42, [-9.5, -6.0, -0.2], [0, -6.3, -0.4], 60); k(0.475, [-6.2, -5.9, -0.7], [-1, -6.4, -1.4], 64); k(0.52, [-5.0, -5.85, -1.9], [-1, -6.4, -1.6], 66); k(0.56, [-3.9, -5.9, -2.3], [-2.2, -6.7, 0.4], 66); k(0.61, [-1.5, -6.0, -2.2], [2, -6.2, -2.2], 66); k(0.67, [0.8, -6.0, -2.2], [1.8, -6.4, -1.4], 66); k(0.715, [1.9, -6.0, -2.65], [4.4, -6.4, -2.2], 66); k(0.77, [3.0, -6.0, -2.2], [4.8, -6.9, 0.2], 66); k(0.83, [4.6, -5.95, -1.75], [7, -6.2, -0.2], 66); k(0.875, [6.2, -5.95, -0.35], [12, -6.0, 0], 62); k(0.92, [12, -5.4, 1], [0, -5.4, 0], 52); k(1, [21, 3 + h, 20 * s], [2, -4, 0], 42); return true; },
    I(k, { s, h, e, z, sd, dt }) { if (!e) return false;                        // (2026-12-10 사용자: D → I 는 플랫폼 안을 돌아다니며 안에서 밖을) — 유리 끝으로 들어가 옆 창 · 앞 유리로 지나가는 마을 → 나와서 위로
      k(0, [e * 32, 12 + h, 22 * s], [e < 0 ? 4 : 0, -3, 0]); k(0.17 + dt, [e * 20, -4.6, 2 * s], [0, -5.8, 0], 50); k(0.27 + dt, [e * 9, -6.1, z], [-e * 2, -6.4, 0], 60); k(0.35, [e * 5.4, -6.15, z], [-e * 5, -6.8, 0], 66);
      k(0.46, [e * 4.9, -6.15, z], [e * 2.5, -6.3, -30 * sd], 66); k(0.57, [e * 3.4, -6.15, z], [-e * 1.5, -6.1, -40 * sd], 64);   /* 유리 벽은 sd 반대쪽 */ k(0.67, [e * 5.2, -6.1, z], [e * 40, -6.0, 8 * sd], 62); k(0.78, [e * 7.2, -6.0, z], [e * 60, -4.5, 0], 58);
      k(0.88, [e * 19, -4.6, 3 * s], [0, -5.6, 0], 50); k(1, [e * 20, 6 + h, 30 * s], [0, -4, 0], 42); return true; },
    H(k, { s, h, dt }) {                                                         // 세 번째 타입: 둥근 공간을 감아 돎
      k(0, [-24, 7 + h, 20 * s], [0, -4, 0]); k(0.3 + dt, [2, -1 + h, 22 * s], [0, -5, 0], 42); k(0.56 + dt, [19, -2 + h, 11 * s], [0, -5.4, 0], 42); k(0.78, [27, 8 + h, 5 * s], [0, -4, 0], 42); k(1, [30, 17 + h, 8 * s], [0, -2, 0], 42); return true; },
    C(k, { s, h, e, z, sd, dt }) { if (!e) return false;                          // 둥근 공간 안: 휘어진 벽을 따라
      k(0, [e * 32, 12 + h, 22 * s], [e < 0 ? 4 : 0, -3, 0]); k(0.32 + dt, [e * 20, -4.6, 2 * s], [0, -5.8, 0], 50); k(0.44 + dt, [e * 9, -6.0, z], [-e * 2, -6.3, 0], 60); k(0.53, [e * 5.2, -5.95, z], [-e * 3, -6.5, -1.5 * sd], 66); k(0.66, [e * 4.4, -5.95, z], [e * 2.2, -6.3, 8 * sd], 66); k(0.8, [e * 5.8, -5.95, z], [e * 14, -6.2, 5 * sd], 63); k(1, [e * 21, -3, 4 * s], [0, -5.4, 0], 48); return true; },
  };
  const CAPS = {
    A: [[0.1, 0.48, "플랫폼", "레일에 매달려 마을을 오가는 공간"], [0.54, 0.94, "폭 7.1 m, 길이 13.7 m", "한 대가 한 공간입니다"]],
    E: [[0.4, 0.62, "거실", "유리 끝으로 풍경이 계속 들어옵니다"], [0.64, 0.86, "한 단 낮은 자리", "둘러앉아 이야기하는 곳"]],
    F: [[0.34, 0.52, "가운데에는 코어", "승강기와 계단"], [0.56, 0.78, "공간에서 브릿지까지 9 m", "승강기 한 번"], [0.84, 0.98, "문을 나서면 브릿지", ""]],
    G: [[0.24, 0.48, "건넘 발판", "멈추면 양쪽 시장으로 건너갑니다"], [0.6, 0.94, "위는 사람의 길, 아래는 공간의 길", ""]],
    D: [[0.06, 0.34, "두 번째 플랫폼", "로지아를 품은 네모난 공간"], [0.5, 0.6, "거실", ""], [0.62, 0.72, "부엌과 바", "창을 보며 요리합니다"], [0.75, 0.88, "침실", "수납 벽 뒤의 조용한 자리"]],
    I: [[0.3, 0.44, "플랫폼 안에서", "공간이 움직이는 동안"], [0.46, 0.64, "창밖으로 지나가는 마을", "공간이 움직이면 풍경을 고릅니다"], [0.66, 0.84, "어느 Station 앞에든 멈춥니다", ""]],
    H: [[0.1, 0.5, "세 번째 플랫폼", "타원으로 휜 벽을 두른 공간"]],
    C: [[0.44, 0.8, "휘어진 거실", "벽을 따라 바다가 돌아갑니다"]],
  };
  const LIFT = { F: (u, y) => ({ y: Math.max(0, Math.min(9, (y ?? -5.95) + 5.95)), low: sstep(Math.max(0, Math.min(1, (u - 0.43) / 0.07))) * (1 - sstep(Math.max(0, Math.min(1, (u - 0.6) / 0.04)))), top: sstep(Math.max(0, Math.min(1, (u - 0.79) / 0.05))) }) };
  function flightKeys(L, i, v) {
    const s = v.side, h = v.up, K = [], { e, z, sd } = houseEnds(); L.planE = e;
    const k = (u, p, tg, f = 42) => K.push([u, ...p, ...tg, f]);
    // 구간 대본 (2026-12-09 사용자: 시점 전환이 다 같음 → 구간마다 다르게, 플랫폼을 하나씩 알아가게) — 그 동으로 가는 길마다 하나
    // 둥지에서 거꾸로 걸어 플랫폼 안으로 들어온 뒤 떠날 때 (2026-12-10 사용자): 안에서 창밖 → 유리 끝으로 나와 그 동의 보기로
    if (L.inside && L.pose) { const P = L.pose.P, T = L.pose.T; k(0, P, T, L.pose.f || 64); k(0.09, [P[0] * 0.7, P[1], P[2] * 0.6], [P[0] * 0.7 + (T[0] - P[0]), T[1], P[2] * 0.6 + (T[2] - P[2])], 64);   // 둥지에서 옆 문으로 들어온 그 자리에서 이어짐
      if (e) { k(0.2, [e * 1.6, -6.15, z], [e * 9, -6.25, -10 * sd], 64); k(0.33, [e * 3.2, -6.15, z], [-e * 1.5, -6.1, -40 * sd], 64); k(0.44, [e * 5.2, -6.1, z], [e * 40, -6.0, 8 * sd], 62); k(0.53, [e * 7.2, -6.0, z], [e * 60, -4.5, 0], 58); k(0.62, [e * 19, -4.6, 3 * s], [0, -5.6, 0], 50); }
      k(0.8, [(e || 1) * 26, 6 + h, 18 * s], [0, -4, 0], 44); k(1, [30, 4 + h, -15 * s], [2, -3, 0], 42); return K; }
    if (L.inside && e) { k(0, [e * 1.6, -6.15, z], [e * 9, -6.25, -10 * sd], 64); k(0.13, [e * 3.2, -6.15, z], [-e * 1.5, -6.1, -40 * sd], 64); k(0.26, [e * 5.2, -6.1, z], [e * 40, -6.0, 8 * sd], 62); k(0.36, [e * 7.2, -6.0, z], [e * 60, -4.5, 0], 58);
      k(0.48, [e * 19, -4.6, 3 * s], [0, -5.6, 0], 50); k(0.72, [e * 26, 6 + h, 18 * s], [0, -4, 0], 44); k(1, [30, 4 + h, -15 * s], [2, -3, 0], 42); return K; }
    const sc = SCRIPT[stops[i]?.dong]; if (sc && L.D >= 60 && sc(k, { s, s2: v.side2, h, e, z, sd, dt: v.dt })) return K;
    K.length = 0;
    if (L.D < 60) { k(0, [-30, 12 + h, 24 * s], [6, -3, 0]); k(1, [-8, 6 + h, 28 * s], [2, -4, 0]); }
    else if (L.D < 220 && (v.deck || !e)) {                                      // 발판에 내려앉아 앞을 보며 감
      k(0, [-34, 15 + h, 15 * s], [14, -2, 0]); k(0.36 + v.dt, [-19, 10, 4 * s], [22, 0, 0], 46); k(0.5 + v.dt, [-4.5, 5.8, 0.2], [30, 1.2, 0], 55); k(0.62 + v.dt, [3.0, 3.35, 0], [34, 1.4, 0], 60); k(1, [3.5, 3.2, 0], [34, 1.8, 4 * s], 62);
    } else if (L.D < 220) {                                                      // 유리 끝으로 들어가 실내 · 옆 창 → 다시 나와서
      k(0, [e * 32, 12 + h, 22 * s], [e < 0 ? 4 : 0, -3, 0]); k(0.34 + v.dt, [e * 20, -4.6, 2 * s], [0, -5.8, 0], 50); k(0.48 + v.dt, [e * 9, -6.1, z], [-e * 2, -6.4, 0], 60); k(0.57 + v.dt, [e * 5.4, -6.15, z], [-e * 5, -6.8, 0], 66); k(0.7 + v.dt, [e * 4.9, -6.15, z], [e * 2.5, -6.6, 9 * sd], 66); k(0.82 + v.dt, [e * 6, -6.1, z], [-e * 2, -6.4, 2 * sd], 63); k(1, [e * 21, -3.5, 4 * s], [0, -5.4, 0], 48);
    } else {                                                                     // 발판 → 떠올라 → 유리 끝으로 들어가 실내 · 옆 창 → 나와서 옆에서
      k(0, [-36, 16 + h, 16 * s], [14, -2, 0]); k(0.13 + v.dt, [-19, 10, 4 * s], [22, 0, 0], 46); k(0.2 + v.dt, [-4.5, 5.8, 0.2], [30, 1.2, 0], 55); k(0.26 + v.dt, [3.0, 3.35, 0], [34, 1.4, 0], 60); k(0.38 + v.dt, [3.5, 3.2, 0], [34, 1.8, 5 * s], 62);
      k(0.45 + v.dt, [e < 0 ? -2 : 5, 8.5, 5 * s], [26, 0, 2 * s], 54); k(0.53 + v.dt2, [(e || -1) * 18, 5 + h, 24 * s], [0, -4, 0], 46);
      if (e) { k(0.61 + v.dt2, [e * 22, -4.6, 3 * s], [0, -5.8, 0], 50); k(0.67 + v.dt2, [e * 9, -6.1, z], [-e * 2, -6.4, 0], 60); k(0.715 + v.dt2, [e * 5.4, -6.15, z], [-e * 5, -6.8, 0], 66); k(0.79 + v.dt2, [e * 4.9, -6.15, z], [e * 2.5, -6.6, 9 * sd], 66); k(0.85 + v.dt2, [e * 6, -6.1, z], [-e * 2, -6.4, 2 * sd], 63); k(0.91 + v.dt2, [e * 19, -4.6, 3 * v.side2], [0, -5.6, 0], 50); }
      k(1, [(e || 1) * 16, 4 + h, 29 * v.side2], [2, -4, 0], 42);
    }
    return K;
  }
  function flightAt(K, u, s, out) {
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], z = K[i - 1] || a, c = K[i + 2] || b, w = b[0] - a[0] || 1, q = Math.max(0, Math.min(1, (u - a[0]) / w)), q2 = q * q, q3 = q2 * q;
    const g = (n) => { const m0 = i ? (b[n] - z[n]) / (b[0] - z[0]) * w : 0, m1 = c !== b ? (c[n] - a[n]) / (c[0] - a[0]) * w : 0; return (2 * q3 - 3 * q2 + 1) * a[n] + (q3 - 2 * q2 + q) * m0 + (3 * q2 - 2 * q3) * b[n] + (q3 - q2) * m1; };
    const put = (n, V) => { const A = g(n), Y = g(n + 1), Z = g(n + 2), near = (1 - sstep(Math.max(0, Math.min(1, (Math.abs(A) - 7) / 8)))) * (1 - sstep(Math.max(0, Math.min(1, (Math.abs(Z) - 3.4) / 4))));   // 플랫폼 안 · 바로 앞은 몸체에 딱 붙어서
      railAt(s + A, V, _fd); V.x += -_fd.z * Z; V.z += _fd.x * Z; V.y += Y;
      if (near > 0) { path.at(s, _fa); path.dir(s, _fd); _fb.set(_fa.x + _fd.x * A - _fd.z * Z, _fa.y + Y, _fa.z + _fd.z * A + _fd.x * Z); V.lerp(_fb, near); } };
    put(1, out.P); put(4, out.T); out.f = g(7); out.y = g(2); out.in = Math.abs(g(1)) < 7.5 && Math.abs(g(3)) < 3 && g(2) < -4; out.near = Math.abs(g(1)) < 24 && Math.abs(g(3)) < 7;
    return out;
  }
  // 다음 이동 길 고르기 = 한 번에 하면 0.3초 멈칫 → 조금씩 (ms 안에서만 돌고 다음 장에 이어서, ms 가 없으면 끝까지)
  function planFlight(L, i, ms) {
    if (L.keys || !L.T) return;
    L.job ||= planJob(L, i); const t0 = performance.now(); while (!L.job.next().done) if (ms && performance.now() - t0 > ms) return;
    L.job = null;
  }
  function* planJob(L, i) {
    const N = Math.round(L.T * 12), q0 = new THREE.Vector3(), e = new THREE.Vector3(), o = { P: new THREE.Vector3(), T: new THREE.Vector3() }; let best = null;
    const sc0 = !!SCRIPT[stops[i]?.dong] && L.D >= 60, long = !sc0 && L.D >= 220, pref = i % 2 ? 1 : -1;
    for (const deck of long || sc0 ? [0] : [i % 2, 1 - i % 2]) for (const side of [pref, -pref]) for (const side2 of long || sc0 ? [pref, -pref] : [pref]) for (const dt of [0, 0.015, -0.015, 0.03, -0.03]) for (const up of [0, 6]) for (const dt2 of long ? [0, 0.02, -0.02, 0.035] : [0]) {
      const K = flightKeys(L, i, { side, side2, dt, dt2, up, deck }); let sc = dt2 * dt2 * 100 + (side !== pref ? 0.4 : 0) + (side2 !== pref ? 0.4 : 0) + Math.abs(dt) * 8 + up * 0.12 + (long || sc0 || deck === i % 2 ? 0 : 1.5);
      for (let n = 0; n <= N && (!best || sc < best.sc); n++) {
        const u = n / N, s = lerp(L.from, L.to, trap(u)); flightAt(K, u, s, o);
        if (n && u * L.T > 2.0) { e.copy(o.P).sub(q0); const d = e.length(); if (d > 0.01 && rayHit(q0.x, q0.y, q0.z, e.x / d, e.y / d, e.z / d, d + 0.4) != null) sc += 3; }
        if (u * L.T > 1.5 && soft(o.P)) sc += 2;
        q0.copy(o.P); if (n % 8 === 7) yield;
        if (n % 3 === 0 && u * L.T > 2.4 && !o.near) { path.at(s, e); e.y -= 4; e.sub(o.P); const d = e.length() || 1; if (rayHit(o.P.x, o.P.y, o.P.z, e.x / d, e.y / d, e.z / d, Math.max(0.1, d - 8)) != null) sc += 0.7; }
      }
      if (!best || sc < best.sc) best = { sc, K, v: { side, side2, dt, dt2, up, deck } };
    }
    L.keys = best.K; L.plan = { score: +best.sc.toFixed(1), ...best.v };
  }
  // 동 보기: 멈출 때마다 둘레 24 방향에서 가장 좋은 자리를 고름 — 시선이 건물 · 땅에 막히지 않고, 해를 등지고(옆빛),
  //          동 뒤로 바다가 보이고, 멈춘 주거동이 화면 안에 들어오는 쪽. 발표.json 의 camera {yaw, pitch, dist} 가 있으면 그것.
  const views = new Map();
  const VY = new THREE.Vector3(0, 1, 0);
  function viewOf(sp) {
    if (views.has(sp)) return views.get(sp);
    const info = dongInfo[sp.dong] || {};
    const S = path.at(sp.s, new THREE.Vector3());
    let T, Rr, hgt;
    if (info.depot || !info.box) { T = S.clone(); T.y -= 3; Rr = 30; hgt = 12; }
    else { hgt = Math.max(8, info.top - info.ground); Rr = Math.max(info.radius, hgt * 0.55, 14); T = new THREE.Vector3(info.center.x, info.ground + hgt * 0.42, info.center.z); }
    const fov = THREE.MathUtils.degToRad(camera.fov) * 0.5;
    const dist = THREE.MathUtils.clamp(Rr * 1.15 / Math.tan(fov * 0.78), 45, 330);
    const cam = sp.camera;
    let best = null;
    const sun = sunDir();
    const ph = sp.photo?.eye && sp.photo?.target ? THREE.MathUtils.radToDeg(Math.atan2(sp.photo.eye[0] - sp.photo.target[0], sp.photo.target[2] - sp.photo.eye[2])) : null;   // 사진과 같은 쪽 (2026-12-09 사용자: 층이 열리는 시점이 사진 겹친 방향과 비슷한 조감이면 자연스러움)
    const cands = cam && cam.yaw != null ? [cam.yaw] : ph != null ? [0, 10, -10, 20, -20, 32, -32, 45, -45, 60, -60, 80, -80, 105, -105].map((x) => ph + x) : Array.from({ length: 24 }, (_, i) => i * 15);
    for (const yawD of cands) {
      for (const pitchD of cam && cam.pitch != null ? [cam.pitch] : ph != null ? [19, 25, 32, 40, 50] : [16, 24, 33, 42]) {
        const d = cam?.dist ?? dist;
        const yaw = THREE.MathUtils.degToRad(yawD), pitch = THREE.MathUtils.degToRad(pitchD);
        const P = new THREE.Vector3(T.x + Math.sin(yaw) * Math.cos(pitch) * d, T.y + Math.sin(pitch) * d, T.z - Math.cos(yaw) * Math.cos(pitch) * d);
        let score = 0;
        // 시선 막힘 (그 동 자신의 범위 안은 뺌)
        const own = info.box ? info.box.clone().expandByScalar(3) : null;
        for (let i = 1; i < 30; i++) { const u = i / 30; if (u > 0.9) break; const q = P.clone().lerp(T, u);
          if (own && q.x > own.min.x && q.x < own.max.x && q.z > own.min.z && q.z < own.max.z) continue;
          const h = hm ? hm.at(q.x, q.z) : -1000; if (h > q.y - 1.5) score -= (h - q.y + 1.5) * 1.5 + 6; }
        // 카메라 자리가 땅 · 건물 속
        const g = hm ? hm.max(P.x, P.z, 10) : -1000; if (g > P.y - 6) score -= 40 + (g - P.y) * 2;
        // 빛: 해를 등지거나 옆빛 (정면 역광은 덜 좋게)
        const vd = T.clone().sub(P).setY(0).normalize(), sh = new THREE.Vector3(sun.x, 0, sun.z).normalize();
        score += -vd.dot(sh) * 6;
        // 뒤가 바다면 좋게
        const far = T.clone().addScaledVector(vd, 260); const hf = hm ? hm.at(far.x, far.z) : -1000; if (hf < sea + 0.5) score += 5;
        // 주거동이 화면 안 (멈춘 자리 S 가 시야 가운데 쪽)
        const toS = S.clone().sub(P), toT = T.clone().sub(P); const ang = toS.angleTo(toT);
        score += ang < fov * 0.75 ? 6 - ang * 6 : -4;
        // 주거동 쪽에서 볼 때 조금 좋게 (동 → 주거동 방향 ± 60°)
        const hs = S.clone().sub(T).setY(0); if (hs.length() > 3) { hs.normalize(); score += Math.max(0, -vd.dot(hs)) * 3; }
        score -= Math.abs(pitchD - 24) * 0.08 + (ph != null ? Math.abs(yawD - ph) * 0.1 : 0);
        if (ph != null && info.box) { const rt = new THREE.Vector3(-vd.z, 0, vd.x), tp = new THREE.Vector3();       // 동의 좌우 · 위쪽도 가리지 않는 쪽 (A동 앞의 브릿지처럼)
          for (const [a, b] of [[-0.5, 0.3], [0.5, 0.3], [0, 0.85], [0, -0.35], [-0.5, -0.5], [0.5, -0.5]]) { tp.copy(T).addScaledVector(rt, a * Rr); tp.y += b * hgt * 0.5; for (let i = 2; i < 27; i++) { const q = P.clone().lerp(tp, i / 30); if (own && q.x > own.min.x - 1 && q.x < own.max.x + 1 && q.z > own.min.z - 1 && q.z < own.max.z + 1) break; if (hm && hm.at(q.x, q.z) > q.y - 0.5) { score -= 5; break; } } } }
        if (cam && cam.yaw != null) score = 0;
        if (!best || score > best.score) best = { score, yaw: yawD, pitch: pitchD, dist: d, T, S, ph };
      }
    }
    views.set(sp, best);
    return best;
  }
  function stopRig(out, sp, dt) {
    const v = viewOf(sp);
    const yaw = THREE.MathUtils.degToRad(v.yaw + st.orbit), pitch = THREE.MathUtils.degToRad(v.pitch);
    const d = v.dist * (st.photoOut ? 1.28 : 1) * (1 - 0.06 * Math.min(1, st.t / 12));            // 아주 천천히 다가감
    out.pos.set(v.T.x + Math.sin(yaw) * Math.cos(pitch) * d, v.T.y + Math.sin(pitch) * d, v.T.z - Math.cos(yaw) * Math.cos(pitch) * d);
    out.tgt.copy(v.T); if (st.photoOut) out.tgt.y -= d * 0.07 * Math.min(1, Math.max(0, (st.t - PHOTO_T) / 3));            // 아래 설명 글에 안 가리게 동을 조금 위로
    const o = st.openView; if (o && o.k > 0) {                              // 하늘로 떠올라 층층이 열린 동 (dongopen.js) — 같은 쪽에서 낮은 각도로 가까이
      const p2 = THREE.MathUtils.degToRad(o.pitch), y2 = yaw + o.yaw * o.k, q = tmp.set(o.c.x + Math.sin(y2) * Math.cos(p2) * o.d, o.c.y + Math.sin(p2) * o.d, o.c.z - Math.cos(y2) * Math.cos(p2) * o.d); out.pos.lerp(q, o.k); out.tgt.lerp(o.c, o.k); out.tgt.y -= o.d * 0.075 * o.k; }
    lift(out.pos, 8);
    return out;
  }
  function aerialRig(out) {
    const a = st.introYaw;
    out.pos.set(mid.x + Math.sin(a) * span * 0.42, mid.y + span * 0.28, mid.z + Math.cos(a) * span * 0.42);
    out.tgt.set(mid.x, mid.y - 10, mid.z);
    return out;
  }
  // 차고지로 들어가는 길 (man.depot_in — depot_route.json 회수 길): 레일 선 · 입구 · 입구를 보는 자리
  const depotIn = depotLine?.length > 8 ? (() => { const p = makePath(depotLine, 0), D = p.L, sm = depotMouth ? p.nearest(depotMouth[0], -depotMouth[1]).s : Math.min(54, D * 0.62), m = p.at(sm), w = p.at(sm - 14), f = p.dir(sm - 14), r = new THREE.Vector3(-f.z, 0, f.x);
    let best = null; for (const sd of [1, -1]) for (const bk of [-6, 8, 20]) for (const out of [16, 24, 34]) for (const up of [6, 11, 18]) { const pos = w.clone().addScaledVector(f, -bk).addScaledVector(r, sd * out); pos.y += up; const g = hm ? hm.max(pos.x, pos.z, 4) : -1000; let sc = (g > pos.y - 3 ? 12 : 0) + Math.abs(up - 11) * 0.12 + Math.abs(out - 24) * 0.1; for (const k of [-24, -14, -6, 0]) { const q = p.at(sm + k); q.y -= 3; for (let i = 1; i < 18; i++) { const z = pos.clone().lerp(q, i / 20); if (hm && hm.at(z.x, z.z) > z.y) { sc += 3; break; } } } if (!best || sc < best.sc) best = { sc, pos }; } return { ...p, L: D, sm, mouth: m, back: best }; })() : null;
  // 브릿지 전체가 들어오는 먼 자리 (바다 쪽에서 · 긴 축이 화면 가로로)
  const _w = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  function wideRig(out, tm) {
    const tn = Math.tan(THREE.MathUtils.degToRad(21)), asp = camera.aspect || 1.78, sz = box.getSize(new THREE.Vector3()), alongZ = sz.z > sz.x, half = Math.max(sz.x, sz.z) / 2, wd = Math.min(sz.x, sz.z), a = (wideSide > 0 ? 1 : -1) * (Math.PI / 2) + 0.2 * Math.sin(tm * 0.1) + 0.1, el = 0.46, d = Math.max(half / (tn * asp) * 0.98 + wd * 0.35, wd * 0.6 / tn);
    const ax = alongZ ? Math.sin(a) : Math.cos(a), az = alongZ ? Math.cos(a) : Math.sin(a); out.tgt.set(mid.x, sea + 6, mid.z); out.pos.set(mid.x + ax * Math.cos(el) * d, sea + 6 + Math.sin(el) * d, mid.z + az * Math.cos(el) * d); return out;
  }
  const wideSide = (() => { let n = 0; for (const s of [1, -1]) for (let r = 150; r < 600; r += 50) { const alongZ = box.max.z - box.min.z > box.max.x - box.min.x, h = hm ? hm.at(mid.x + (alongZ ? s * r : 0), mid.z + (alongZ ? 0 : s * r)) : 0; n += s * (h < sea + 1 ? 1 : 0); } return n >= 0 ? 1 : -1; })();
  const rig = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  function startBlend(T = 2.6) { st.blend = { from: { pos: st.cam.pos.clone(), tgt: st.cam.tgt.clone() }, t: 0, T }; }

  // ── 원래 장소 사진 겹쳐 보기 (2026-11-26 사용자: 동을 설명할 때 중간마감 PDF 의 실사 사진을 겹쳐 보여 주고 같은 각도로 동을 보여 줌) ──
  //   발표.json stops[].photo { src, mask, eye, target, fov, aspect, when } — eye · target · fov = 사진 속 오린 원래 건물 자리와 동 실루엣이 가장 잘 겹치는 길 위 카메라 (자동으로 찾음).
  //   멈추면: 그 카메라로 옮김(화각도) → 사진이 떠오름 '그때' → 반투명으로 겹치며 원래 건물 윤곽(흰 빛 선, PDF 처럼) → 사진이 걷히고 '지금' 같은 자리 · 같은 각도의 동 → 아주 천천히 다가감.
  //   사진 틀 = 화면 높이 × 사진 비율 (3D 카메라의 세로 화각 = 사진 화각이라 틀 안이 사진과 겹침). I = 다시 겹쳐 보기.
  const PH = (() => {
    const css = document.createElement("style");
    css.textContent = `#photoOv{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .5s}
      #photoOv .fr{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);height:100%;-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 6%,#000 94%,transparent 100%);mask-image:linear-gradient(90deg,transparent 0,#000 6%,#000 94%,transparent 100%)}
      #photoOv img,#photoOv canvas{position:absolute;inset:0;width:100%;height:100%}
      #photoOv img{transform-origin:50% 55%;will-change:transform,-webkit-mask-image}
      #photoOv canvas{mix-blend-mode:screen}`;
    document.head.appendChild(css);
    const el = document.createElement("div"); el.id = "photoOv"; el.innerHTML = `<div class="fr"><img alt=""><canvas></canvas></div>`;
    { const h = document.querySelector(".hud"); if (h) h.parentNode.insertBefore(el, h); else document.body.appendChild(el); }   // 설명 카드 · 경로 띠보다 아래 (카드가 사진 위에)
    const fr = el.querySelector(".fr"), img = el.querySelector("img"), cv = el.querySelector("canvas");
    let cur = null;
    const outline = (src) => new Promise((res) => {        // 마스크 가장자리 → 흰 빛 선 (PDF 의 오린 건물 테두리처럼)
      const m = new Image(); m.onload = () => {
        const W = m.width, H = m.height, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.drawImage(m, 0, 0);
        const d = x.getImageData(0, 0, W, H), a = d.data, on = (i, j) => i >= 0 && j >= 0 && i < W && j < H && a[(j * W + i) * 4] > 127, o = x.createImageData(W, H);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (on(i, j) && !(on(i - 2, j) && on(i + 2, j) && on(i, j - 2) && on(i, j + 2))) { const k = (j * W + i) * 4; o.data[k] = o.data[k + 1] = o.data[k + 2] = 255; o.data[k + 3] = 255; }
        cv.width = W; cv.height = H; const y = cv.getContext("2d"); y.clearRect(0, 0, W, H);
        const t = document.createElement("canvas"); t.width = W; t.height = H; t.getContext("2d").putImageData(o, 0, 0);
        y.filter = "blur(6px)"; y.globalAlpha = 0.9; y.drawImage(t, 0, 0); y.filter = "blur(1.5px)"; y.globalAlpha = 1; y.drawImage(t, 0, 0); y.filter = "none"; res(); };
      m.onerror = () => res(); m.src = src; });
    return {
      async load(p) { cur = p; img.src = `/data/발표/${p.src}`; fr.style.aspectRatio = String(p.aspect || 1.41); fr.style.width = `calc(100vh * ${p.aspect || 1.41})`;
        cv.style.opacity = 0;
        if (p.mask) await outline(`/data/발표/${p.mask}`); },
      // op = 사진 전체 · line = 윤곽 빛 · w = 걷힘(0 → 1: 부드러운 경계가 왼쪽에서 오른쪽으로 지나가며 사진이 걷히고 지금 모습이 드러남) · z = 사진 살짝 다가감
      set(op, line, w = 0, z = 0) { el.style.transition = "none"; el.style.opacity = op; cv.style.opacity = line;
        const m = w > 0 ? (() => { const x = -18 + w * 136; return `linear-gradient(100deg,transparent ${(x - 16).toFixed(1)}%,#000 ${(x + 16).toFixed(1)}%)`; })() : "none";
        for (const e of [img, cv]) { e.style.webkitMaskImage = m; e.style.maskImage = m; }
        img.style.transform = z ? `scale(${(1 + 0.025 * z).toFixed(4)})` : ""; },
      hide() { el.style.transition = "opacity .5s"; el.style.opacity = 0; cur = null; },
      get cur() { return cur; },
    };
  })();
  const PHOTO_T = 6.9, FOV_TOUR = 42;                                                     // (main.js setMode 의 투어 화각)
  let fovFrom = FOV_TOUR, fovTo = FOV_TOUR, fovT = 1;
  function setFov(f, T = 2.6) { fovFrom = camera.fov; fovTo = f; fovT = T > 0 ? 0 : 1; st.fovDur = T; }

  let silent = false;
  const H0 = hud; hud = { card: (x) => !silent && H0.card(x), title: (x) => !silent && H0.title(x), progress: (...a) => !silent && H0.progress(...a), toast: (...a) => H0.toast?.(...a) };
  // 사진 겹침 · 사진 카메라 · 화각은 '발표 투어'에서 그 동을 설명할 때만 (걷기 · 주거동 타기 · 메뉴 중에도 뒤에서 투어가 돌며 멈추므로 — 2026-11-26 사용자: 설명하지 않을 때도 사진이 자꾸 보임)
  let photoOK = false;
  const usePhoto = (sp) => !!(photoOK && !silent && sp?.photo);
  function go(phase) {
    st.phase = phase; st.t = 0; st.view = "c"; if (phase !== "travel") st.fly = null;
    if (phase !== "hold" && st.photoOn) { PH.hide(); st.photoOn = false; if (photoOK && !silent) setFov(FOV_TOUR, 2.0); }
    if (phase === "travel") { chase.next = 0; startBlend(2.8); hud.card(null); }
    if (phase === "hold") { st.orbit = 0; startBlend(3.0); const sp = stops[st.stop]; hud.card(sp); onStop?.(sp, st.stop);
      st.photoOn = usePhoto(sp); st.photoPin = false; st.photoOut = false;
      if (st.photoOn) { setFov(sp.photo.fov, 3.0); PH.load(sp.photo, sp.title); PH.set(0, 0); } else { PH.hide(); if (photoOK && !silent && Math.abs(camera.fov - FOV_TOUR) > 0.1) setFov(FOV_TOUR, 2.0); } }
    if (phase === "intro") { hud.title(text.intro || { title: text.title, subtitle: text.subtitle }); }
    if (phase === "outro") { hud.card(null); startBlend(depotIn ? 2.6 : 5); if (!depotIn) hud.title(text.outro || { title: text.title, subtitle: "" }); }
  }
  function next() {
    if (st.phase === "hold" && depotIn && st.stop === stops.length - 1) { go("outro"); return; }
    if (st.phase === "intro") { hud.title(null); st.leg = 0; st.stop = -1; beginLeg(); return; }
    if (st.phase === "travel") { st.t = legs[st.leg].T; return; }      // 바로 도착
    if (st.phase === "hold") { if (st.stop + 1 < stops.length) { st.leg = st.stop + 1; beginLeg(); } else go("outro"); return; }
    if (st.phase === "outro") { hud.title(null); jump(0); }
  }
  function beginLeg() {
    const L = legs[st.leg];
    if (!L || L.T === 0) { st.stop = st.leg; st.s = L ? L.to : st.s; placeHouse(st.s); go("hold"); return; }
    go("travel");
  }
  function jump(i) {            // i 번째 멈춤으로 바로
    house.visible = true; st.thanks = false;
    i = Math.max(0, Math.min(stops.length - 1, i));
    hud.title(null);
    st.leg = i; st.stop = i; st.s = stops[i].s; placeHouse(st.s); go("hold");
  }
  function prevStop() { if (st.phase === "intro") return; jump(Math.max(0, (st.phase === "travel" ? st.leg : st.stop) - 1)); }

  function update(dt) {
    if (st.paused) dt = 0;
    st.t += dt;
    if (st.phase === "intro") {
      st.introYaw += dt * 0.045; placeHouse(st.s); aerialRig(rig);
      const hold = (text.intro?.hold ?? 9);
      if (!st.manual && st.t > hold) next();
    } else if (st.phase === "travel") {
      const L = legs[st.leg], u = Math.min(1, st.t / L.T);
      st.s = lerp(L.from, L.to, trap(u));
      if (L.keys && L.planE === 0 && st.t < 0.25 && houseEnds().e) { L.keys = null; L.job = null; }   // (유리 끝을 모를 때 미리 짠 길이면 떠나는 순간 다시 — 플랫폼 안 대본이 빠지던 것)
      placeHouse(st.s); planFlight(L, st.leg); flightAt(L.keys, u, st.s, FL); rig.pos.copy(FL.P); rig.tgt.copy(FL.T); st.view = FL.in ? 2 : "c"; st.fly = FL; { const d = stops[st.leg]?.dong; L.caps ??= L.D >= 60 ? CAPS[d] || [] : []; L.lift = L.scripted !== false && LIFT[d] && houseEnds().e < 0 ? (q) => LIFT[d](q, FL.y) : null; onFly?.(st.leg, u, L); }
      if (u >= 1 && L.inside) { L.inside = false; L.pose = null; if (L.T0) L.T = L.T0; L.keys = null; L.job = null; L.caps = undefined; }   // (한 번만 — 다음 투어는 원래 대본)
      if (u >= 1) { st.stop = st.leg; go(depotIn && st.stop === stops.length - 1 ? "outro" : "hold"); }
    } else if (st.phase === "hold") {
      placeHouse(st.s);
      const sp = stops[st.stop];
      // (2026-12-06: 사진이 걷힌 뒤에는 사진 자리(건물 바로 앞 — A · E 동은 벽만 보였음)에서 물러나 동 전체를 도는 보기로)
      if (usePhoto(sp) && !st.photoPin && st.t > PHOTO_T && !st.photoOut) { st.photoOut = true; st.orbit = 0; PH.hide(); startBlend(3.6); st.blend.arc = 0.32; setFov(FOV_TOUR, 3.4); }   // (사진 자리에서 물러날 때 건물 속을 지나가지 않게 높이 돌아 나감)
      if (usePhoto(sp) && !st.photoOut) {
        // 사진 카메라 (그 자리 · 그 화각) — 사진이 걷힌 뒤에는 아주 천천히 다가감
        const p = sp.photo, k = Math.max(0, st.t - PHOTO_T) / 40;
        rig.pos.set(p.eye[0], p.eye[1], p.eye[2]).lerp(tmp.set(p.target[0], p.target[1], p.target[2]), 0 * k); rig.tgt.set(p.target[0], p.target[1], p.target[2]);
        // 사진 차례 (2026-12-09 사용자: 겹쳐졌다 사라지는 순간이 어색함 → 반투명 두 겹 대신 '그때 → 지금' 걷힘): 2.2 ~ 3.0s 사진이 떠오름 → 3.2 ~ 3.8s 옛 건물 윤곽이 빛남
        //   → 4.1 ~ 6.1s 부드러운 경계가 왼쪽에서 오른쪽으로 지나가며 사진이 걷히고 같은 자리의 지금 모습이 드러남 → 6.9s 까지 머묾
        if (st.photoOn) {
          const t = st.t, sm = (a, b) => sstep(Math.min(1, Math.max(0, (t - a) / (b - a))));
          if (st.photoPin) PH.set(0.55, 1);
          else PH.set(sm(2.2, 3.0), sm(3.2, 3.8) * (1 - sm(5.4, 6.1)), sm(4.1, 6.1), sm(2.2, 6.1));
        }
      } else { st.orbit += dt * 1.1 * (sp.orbit || 1) * Math.min(1, (st.photoOut ? st.t - PHOTO_T : st.t) / 3); stopRig(rig, sp, dt); }
      if (st.t > 3.5 && st.stop + 1 < legs.length) planFlight(legs[st.stop + 1], st.stop + 1, 2);      // 다음 이동 길을 미리 골라 둠 (떠날 때 멈칫하지 않게)
      const hold = (sp.hold ?? 10) + (usePhoto(sp) ? 6 : 0);
      if (!st.manual && st.t > hold) next();
    } else if (st.phase === "outro") {
if (!depotIn) { placeHouse(st.s); st.introYaw += dt * 0.04; aerialRig(rig); }
      else {                                                      // (2026-12-09 사용자: 마지막에 차고지에 닿으면 바로 들어가고 감사합니다 — 더 멀리서 전체 브릿지가 보이게)
        const TE = 9, D = Math.min(depotIn.L, depotIn.sm + 12), q = Math.min(1, st.t / TE), d = D * sstep(q) * 0.5 + D * q * 0.5; depotIn.at(d, H); depotIn.dir(d, F); house.position.copy(H); house.rotation.set(0, Math.atan2(-F.z, F.x), 0); house.visible = q < 1;
        const k = sstep(Math.min(1, Math.max(0, (st.t - TE + 0.6) / 7)));
        rig.pos.copy(depotIn.back.pos); rig.tgt.copy(H); rig.tgt.y -= 3; wideRig(_w, Math.max(0, st.t - TE)); rig.pos.lerp(_w.pos, k); rig.tgt.lerp(_w.tgt, k); if (k > 0) { st.blend = null; if (k < 1) rig.pos.y += Math.sin(k * Math.PI) * 120; }
        if (st.t > 12.5 && !st.thanks) { st.thanks = true; hud.title(text.outro || { title: text.title, subtitle: "" }); }
        if (k > 0) { st.cam.pos.copy(rig.pos); st.cam.tgt.copy(rig.tgt); }
      }
    }
    // 섞기 + 부드럽게 따라가기 (프레임 수와 무관한 지수 감쇠)
    let tp = rig.pos, tt = rig.tgt;
    if (st.blend) {
      st.blend.t += dt; const k = sstep(Math.min(1, st.blend.t / st.blend.T));
      tp = tmp.copy(st.blend.from.pos).lerp(rig.pos, k).clone(); tt = st.blend.from.tgt.clone().lerp(rig.tgt, k); if (st.phase === "hold" || st.phase === "travel") tp.y += Math.sin(Math.PI * k) * Math.min(st.blend.arc ? 30 : 16, st.blend.from.pos.distanceTo(rig.pos) * (st.blend.arc || 0.13));
      if (k >= 1) st.blend = null;
      st.cam.pos.copy(tp); st.cam.tgt.copy(tt);
    } else if (st.phase === "travel") { st.cam.pos.copy(tp); st.cam.tgt.copy(tt);            // (이미 매끈한 길이라 늦게 따라가지 않음 — 창 안에서 흔들리지 않게)
    } else {
      const a = 1 - Math.exp(-dt * (st.phase === "travel" ? 2.2 : 3.0)), b = 1 - Math.exp(-dt * 4.0);
      st.cam.pos.lerp(tp, a); st.cam.tgt.lerp(tt, b);
    }
    if (!(st.phase === "hold" && usePhoto(stops[st.stop])) && st.phase !== "travel") lift(st.cam.pos, 4);      // (사진 카메라는 길 위 눈높이 그대로)
    if (st.phase === "travel" && photoOK && !silent && st.fly) { const k = st.blend ? sstep(Math.min(1, st.blend.t / st.blend.T)) : 1; st.fov0 ??= camera.fov; fovT = 1; camera.fov = lerp(st.fov0, st.fly.f, k); camera.updateProjectionMatrix(); } else st.fov0 = null;
    if (fovT < 1 && photoOK && !silent) { fovT = Math.min(1, fovT + dt / (st.fovDur || 2.6)); camera.fov = lerp(fovFrom, fovTo, sstep(fovT)); camera.updateProjectionMatrix(); }
    camera.position.copy(st.cam.pos); camera.lookAt(st.cam.tgt);
    hud.progress(st.s / path.L, stops, path.L, st.phase === "hold" ? st.stop : -1, st.phase === "travel" ? st.leg : -1);
  }
  function start(i = null) {
    placeHouse(st.s); aerialRig(rig); st.cam.pos.copy(rig.pos); st.cam.tgt.copy(rig.tgt);
    if (i != null) jump(i); else go("intro");
  }
  return { departInside(pose) { const L = legs[st.stop + 1]; if (!L) { st.paused = false; return; } L.T0 ??= L.T; L.inside = true; L.pose = pose || null; if (pose) L.T = Math.max(L.T, 20); L.keys = null; L.job = null; L.caps = [[0.03, 0.34, "플랫폼 안에서", "브릿지를 따라 다음 Station 으로"]]; st.paused = false; next(); st.blend = null; }, setSilent(v) {   /* 안에서 바로 (예전 보기에서 섞어 오지 않게) */ silent = v; if (v) { H0.card(null); H0.title(null); } }, update, next, prev: prevStop, jump, start, state: st, legs, viewOf, houseEnds, resetEnds(name) { ends = ENDS[name] || null; for (const l of legs) if (l !== legs[st.leg] || st.phase !== "travel") { l.keys = null; l.job = null; } }, planFlight, stopNow: () => stops[st.stop], resetView: (sp) => views.delete(sp), toggleManual() { st.manual = !st.manual; return st.manual; }, togglePause() { st.paused = !st.paused; return st.paused; },
    togglePhoto() { const sp = stops[st.stop]; if (st.phase !== "hold" || !usePhoto(sp)) return null; if (!st.photoOn) { st.photoOn = true; PH.load(sp.photo, sp.title); } st.photoPin = !st.photoPin; if (st.photoPin && st.photoOut) { st.photoOut = false; setFov(sp.photo.fov, 1.6); startBlend(1.6); } if (!st.photoPin && st.t > PHOTO_T) PH.set(0, 0, "now"); return st.photoPin; },
    hidePhoto() { PH.hide(); st.photoOn = false; st.photoPin = false; },
    // 투어(그 동 설명)일 때만 켬 — main.js setMode
    setPhoto(v) {
      v = !!v; if (photoOK === v) return; photoOK = v;
      if (!v) { PH.hide(); st.photoOn = false; st.photoPin = false; fovT = 1; return; }
      const sp = stops[st.stop];
      if (st.phase === "hold" && usePhoto(sp)) { st.photoOn = true; PH.load(sp.photo, sp.title); setFov(sp.photo.fov, 1.2); }
    },
    // 지금 사진을 겹쳐 보는 멈춤 (각도 잡기 단추가 씀)
    photoStop: () => (st.phase === "hold" && usePhoto(stops[st.stop]) ? stops[st.stop] : null),
    // 각도 잡기: 그동안 투어는 카메라를 안 건드림(main 이 update 를 건너뜀) · 사진은 반투명 + 윤곽으로 고정
    editPhoto(on, op = 0.5) {
      const sp = stops[st.stop];
      if (on) { st.editing = true; if (!st.photoOn && sp?.photo) { st.photoOn = true; PH.load(sp.photo, sp.title); } PH.set(op, 1, "both"); return; }
      st.editing = false;
      // 돌아올 때 튀지 않게: 지금 카메라에서 저장한 사진 카메라로 이어짐
      const f = tmp.set(0, 0, -1).applyQuaternion(camera.quaternion);
      st.cam.pos.copy(camera.position); st.cam.tgt.copy(camera.position).addScaledVector(f, 40); st.blend = null;
      fovFrom = fovTo = camera.fov; fovT = 1;
      if (sp?.photo) { st.t = Math.min(st.t, 4.8); setFov(sp.photo.fov, 0.8); }
    },
    photoSet: (op, line, ph) => PH.set(op, line, ph),
    focus: () => st.cam.tgt, camDist: () => st.cam.pos.distanceTo(st.cam.tgt) };
}
