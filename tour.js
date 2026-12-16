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

// 이동 중 플랫폼이 멈춰 서는 때 (구간 비율): E → F 는 코어 승강기로 사람이 브릿지에 오르는 동안 멈춤 (2026-12-13 사용자: 설명할 시간이 모자라면 플랫폼을 늦춰도 됨 — '멈추면 승강기로 9 m')
//   멈추는 자리 = 그 구간에서 브릿지가 가장 곧고 평평한 곳 (2026-12-13 사용자: 곡면 말고 평평한 곳에 멈춰서) — 구간을 만들 때 길을 1 m 마다 훑어 고름 (holdSpot)
const HOLD = { F: [0.33, 0.74] };                                                // [멈춤 시작 · 끝] (구간 시간 비율)
const smt = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const SLOW = { G: { a: 0.3, b: 0.68, v: 0.5, s0: 450 } };                         // F → G (2026-12-16 사용자): 플랫폼이 실제 이동 속도(에스컬레이터 수준 0.5 m/s)로 가는 동안 보행로의 사람들이 발판을 건너감 (platecross.js) — s0 = 그때 서는 본선 자리 m (곧고 평평하고 양쪽이 다 걷는 길인 곳, 발표.json route.cross_s 로 바꿈)
function holdProg(H, f, u, g = 0) { const [a, b] = H; return u < a ? f * smt(u / a) : u < b ? f + g * (u - a) / (b - a) : f + g + (1 - f - g) * smt((u - b) / (1 - b)); }   // 간 거리 비율: 0 → f (멈춤) → 1, 처음 · 끝은 천천히
export function createTour({ path, stops, text, camera, house, plat0 = "라움플란", plats = [plat0, "사각", "원형"], hm, dongInfo, sea, hud, onStop, depotLine = null, depotMouth = null, rayHit = () => null, soft = () => false, sunDir = () => new THREE.Vector3(0, 1, 0), onFly = null }) {
  const route = text.route || {};
  const v = route.speed || 18, vmax = route.max_speed || 34;
  function holdSpot(s0, s1) {                                                    // 구간 안에서 브릿지가 가장 곧고 평평한 자리 (거리 비율) — 앞뒤 9 m 방향 차 + 경사
    const D = s1 - s0, d0 = new THREE.Vector3(), d1 = new THREE.Vector3(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(); let best = 0.5, bs = Infinity;
    for (let s = s0 + D * 0.3; s <= s1 - D * 0.15; s += 1) { path.dir(Math.max(0, s - 9), d0, 3); path.dir(Math.min(path.L, s + 9), d1, 3); path.at(Math.max(0, s - 7), p0); path.at(Math.min(path.L, s + 7), p1);
      const turn = Math.abs(Math.atan2(d0.x * d1.z - d0.z * d1.x, d0.x * d1.x + d0.z * d1.z)), slope = Math.abs(p1.y - p0.y) / 14, sc = turn + 3 * slope + 0.02 * Math.abs((s - s0) / D - 0.55);
      if (sc < bs) { bs = sc; best = (s - s0) / D; } }
    return best; }
  const legs = [], LEG_T = { A: 18, E: 14, F: 30, G: 36, D: 30, I: 30, H: 14, C: 27 };                       // 이동 구간의 최소 초 (보여 줄 것이 다 들어가게)
  let prev = stops.length && stops[0].s < 30 ? stops[0].s : 0;
  for (let i = 0; i < stops.length; i++) {
    const D = Math.max(0, stops[i].s - prev);
    let T = Math.min(22, Math.max(i === 0 ? 6 : D > 60 ? 11.5 : 9, D / v));
    T = Math.max(T, LEG_T[stops[i].dong] || 0);
    if (D / T > vmax) T = D / vmax;
    if (depotLine && i && i === stops.length - 1) T = Math.max(3.4, Math.min(T, 4.5));                         // 마지막 차고지까지는 짧게 (2026-12-12 사용자: 감사합니다가 나오기까지 너무 김)
    const hold = !window.__MOBILE && HOLD[stops[i].dong] && D > 40 ? HOLD[stops[i].dong] : null;
    legs.push({ from: prev, to: stops[i].s, T: D < 1 ? 0 : T, D, last: !!(depotLine && i && i === stops.length - 1), hold, holdF: hold ? holdSpot(prev, stops[i].s) : 0, holdG: 0 }); { const sl = SLOW[stops[i].dong], L = legs[legs.length - 1], s0 = route.cross_s || sl?.s0; if (sl && s0 > prev + 20 && s0 < stops[i].s - 40) { L.slow = { ...sl, s0 }; L.hold = [sl.a, sl.b]; L.holdF = (s0 - prev) / D; L.holdG = sl.v * (sl.b - sl.a) * L.T / D; } }   // last = 차고지까지는 멈추지 않고 그대로 들어감 (2026-12-13 사용자: 도착과 들어가는 사이 텀)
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
  let ends = null; const ENDS = { 자하A: { known: 1, e: 1, z: 0.4, sd: -1 }, 라움플란: { known: 1, e: -1, z: 0.4, sd: 1 }, 사각: { known: 1, e: 0, z: 0, sd: 1 }, 이토B: { known: 1, e: -1, z: 0.2, sd: 1 }, 원형: { known: 1, e: -1, z: 0.4, sd: -1 } };   // 발전형 셋은 미리 잰 값 (광선으로 재면 0.3초 멈칫)
  function houseEnds() {
    if (ends && (ends.e || ends.known || performance.now() - ends.t < 1000)) return ends; house.updateMatrixWorld(true);   // (유리 끝을 못 찾은 결과는 1초만 — 플랫폼 모형이 바뀌는 중에 구한 빈 값이 남아 D → I 가 바깥 대본으로 갔음)
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), glass = (x0, y, z0, dx, dz, far) => { o.set(x0, y, z0).applyMatrix4(house.matrixWorld); d.set(dx, 0, dz).transformDirection(house.matrixWorld); rc.set(o, d); rc.far = far; const h = rc.intersectObject(house, true); const gl = (x) => !!x.object.material?.transparent || /glass|유리/i.test(x.object.name || "") || /glass|유리/i.test(x.object.material?.name || ""), solid = h.find((x) => !gl(x)); return h.some((x) => gl(x) && (!solid || x.distance < solid.distance - 0.3)) && (!solid || solid.distance > 3.2); };   // (빛을 구운 플랫폼 = 유리 재질이 transparent 가 아님 → 이름으로도 — D → I 안에서 창밖이 안 나오던 것, 2026-12-10)
    let e = 0, best = 0; for (const k of [-1, 1]) { let n = 0; for (const y of [-6.5, -6.1]) for (const z of [-1.4, -0.5, 0.4, 1.3]) if (glass(k * 10, y, z, -k, 0, 12)) n++; if (n > best && n >= 3) { best = n; e = k; } }
    let zz = 0, bz = 9; if (e) for (const z of [0.4, -0.5, 1.3, -1.4]) if (glass(e * 10, -6.3, z, -e, 0, 12) && Math.abs(z) < bz) { bz = Math.abs(z); zz = z; }
    let sd = 1, bs = -1; for (const k of [1, -1]) { let n = 0; for (const x of [2, 3.5, 5]) if (glass(e * x, -6.2, 0, 0, k, 8)) n++; if (n > bs) { bs = n; sd = k; } }
    return (ends = { e, z: zz, sd, t: performance.now() });
  }
  // 구간마다 보여 주는 것 하나 (2026-12-12 사용자: 이동 구간마다 무엇을 보여 줄지 · 겹치지 않는지) — 예전엔 유리 끝으로 거실에 들어가는 장면이 다섯 구간(A · E · F · I · C)에서 되풀이됐음.
  //   A 첫 공간 안을 둘러보고 떠남(둥지가 뒤로 멀어짐) · E 첫 공간이 앞을 지나감(크기) · F 코어를 따라 위로(공간 ↔ 브릿지) · G 브릿지 위 길과 시장 → 바다 위 고리 · D 둘째 공간 안(평면 설명) · I 둘째 공간 안에서 움직이는 풍경(창가 → 앞 창) · H 마주 오는 셋째 공간(겉) · C 셋째 공간 안(휘어진 벽)
  //   arr() = 마지막 자리: 플랫폼을 사이에 두고 다음 Station 쪽을 봄 (그 동의 반대편 위). 앞 8칸 = [u, 자리 3, 보는 점 3, 화각], 9번째 1 = 보는 점이 그 동
  const SCRIPT = {
    A(k, { s, h, D, dt }) {                                                        // 첫 공간 안 (둥지에서 걸어 들어오지 않고 바로 떠날 때 — 걸어 들어오면 flightKeys 의 L.pose 길)
      k(0, [-34, 6 + h, 24 * s], [0, -4, 0]); k(0.17, [-20, -4.8, 3 * s], [0, -6, 0], 50); k(0.27, [-9, -6.1, 0.1], [0, -6.3, -0.2], 60); k(0.36, [-5.0, -6.1, -0.1], [1, -6.3, -1.2], 66);
      k(0.5, [-3.9, -6.1, -0.5], [-2.6, -6.3, -6], 66); k(0.62, [-4.1, -6.1, -0.2], [-12, -6.1, -5], 64); k(0.76, [-5.0, -6.15, 0], [-1, -6.3, -2.6], 64); k(0.85, [-10.5, -5.9, 0.2], [0, -6.1, 0], 54); k(0.93, [-18.5 + dt * 120, -5.2, 2.2 * s], [0, -5.8, 0], 50); k(1, [-26, -3 + h * 0.3, 13 * s], D, 44, 1); return true; },
    E(k, { s, h, dt }) {                                                        // 첫 공간의 겉: 카메라는 앞에서 기다리고 공간이 앞을 지나감
      k(0, [32, 5 + h, 21 * s], [0, -4, 0], 40); k(0.3, [17, -3 + h * 0.4, 20 * s], [0, -5, 0], 40); k(0.5, [3, -5.2 + h * 0.2, 14.5 * s], [0.6, -5.5, 0], 42); k(0.74, [-5.5 + dt * 200, -5.4 + h * 0.2, 13 * s], [-1.6, -5.7, 0], 42);   /* 바짝 — 큰 창 안을 걷는 사람이 보이게 */ k(1, [-21 + dt * 200, -3.5 + h * 0.5, 15 * s], [2, -4.6, 0], 44); return true; },
    F(k, { s, h }) {                                                             // 공간 높이 → 코어를 따라 → 브릿지 걷는 길
      // (2026-12-13 사용자: 플랫폼에 있던 사람이 승강기를 타고 보행 영역까지 가는 것이 투시로 보이게 — resident.js 가 그 사람을 움직이고, 플랫폼은 0.34 ~ 0.74 동안 멈춤)
      k(0, [-24, 2 + h, 22 * s], [0, -4, 0]); k(0.22, [-7, -6, 16 * s], [0, -6, 0], 44); k(0.36, [-2.2, -5.2, 15.5 * s], [-1.2, -5.6, 0], 46); k(0.45, [-1.4, -4.8, 15.5 * s], [-0.9, -5.2, 0], 46);
      k(0.6, [-0.6, 2.4, 15.5 * s], [-0.9, 1.4, 0], 46); k(0.72, [0.4, 4.4, 15.2 * s], [-0.6, 2.4, -1.6 * s], 48); k(0.86, [4.5, 8.6 + h * 0.2, 14 * s], [0, 2.4, 0], 46); k(1, [1, 9.6 + h * 0.3, 15.5 * s], [0, 2.2, 0], 44); return true; },
    G(k, { s, h, arr }) {                                                        // 발판에 서서 브릿지 위를 보며 → 하늘로 올라 바다 위 고리와 탑
      k(0, [-36, 16 + h, 16 * s], [14, -2, 0]); k(0.07, [-19, 10, 4 * s], [22, 0, 0], 46); k(0.12, [-4.5, 5.8, 0.2], [30, 1.2, 0], 55); k(0.17, [3.0, 3.35, 0], [34, 1.4, 0], 60); k(0.27, [3.4, 3.4, 0], [34, 1.8, 3 * s], 60);
      // 걷는 속도로 느려지면 발판 쪽을 돌아봄: 사람들이 발판을 밟고 건너편으로
      k(0.335, [-3.5, 7.2, 5.5 * s], [0, 1.4, 0], 50); k(0.39, [-8.6, 5.4, 7.2 * s], [-0.6, 1.7, 0], 44); k(0.54, [-9.4, 4.6, 5.6 * s], [-0.8, 1.9, 0], 42); k(0.66, [-9.8, 5.2, 4.2 * s], [0, 1.9, 0], 42); k(0.75, [-16, 15, 7 * s], [14, 0, 0], 46); k(0.87, [-26, 40 + h, 16 * s], [40, -4, 0], 44); arr(40, 26); return true; },
    D(k, { s, h, arr }) {                                                        // 둘째 공간 안 (2026-12-12 사용자: G → D 에서 두 번째 플랫폼 내부를 설명 · 평면을 첫 공간과 나란히): 바깥 마루 → 거실 → 부엌 · 창밖 바다 → 침실 → 앞 창으로 나가 D동 (부엌 쪽 통로 z −2.4 를 지남 — 눈높이에서 벽 · 수납과 0.35m 넘게)
      k(0, [-32, 9 + h, 24 * s], [0, -4, 0]); k(0.12, [-22, -5.4, 5 * s], [0, -6, -0.4], 48); k(0.195, [-10.5, -5.85, -0.1], [0, -6.2, -0.8], 58); k(0.24, [-7.0, -5.85, -0.2], [0, -6.2, -1.2], 62); k(0.275, [-5.4, -5.9, -1.1], [0, -6.2, -1.0], 64); k(0.325, [-4.5, -5.9, -2.0], [-0.5, -6.5, 1.0], 66);
      k(0.4, [-3.4, -5.9, -2.1], [0.4, -6.3, 0.2], 66); k(0.46, [-2.0, -5.9, -2.05], [2.4, -6.2, -2.9], 66); k(0.52, [-0.4, -5.9, -2.35], [1.6, -6.15, -5.2], 66); k(0.58, [1.4, -5.9, -2.55], [4.4, -6.3, -2.6], 66); k(0.63, [2.9, -5.9, -2.35], [5.2, -6.8, -0.4], 66); k(0.68, [4.3, -5.9, -1.6], [8, -6.3, -0.6], 66); k(0.725, [5.7, -5.9, -0.5], [14, -6.0, 0], 62); k(0.8, [12.5, -5.4, 0.4 * s], [24, -4.5, 0], 54); k(0.89, [20, 3 + h, 5 * s], [36, -3, 0], 46); arr(34, 15); return true; },
    I(k, { s, h, arr }) {                                                        // 셋째 공간(바닥이 세 단) 안 (2026-12-15 사용자: D → I 가 앞 구간과 같은 플랫폼이라 설명이 겹침 → 라움플란으로): 뒤 유리로 들어가 가라앉은 거실 → 지나온 길이 멀어짐 → 부엌의 가로로 긴 창 → 한 단 올라간 침실 → 모서리 창으로 나와 다음 Station
      k(0, [-30, 8 + h, 22 * s], [0, -4, 0]); k(0.11, [-22, -5.4, 5 * s], [0, -6, -0.4], 48); k(0.17, [-10.5, -5.9, 0.2], [0, -6.3, 0], 58);
      if (plats[2] === "이토B") {                                                // 플랫폼 21 (2026-12-15 사용자): 뒤 유리 → 소파 → 유리 쪽에서 거실을 돌아봄 → 지나온 길 → 부엌 · 격자 창 → 침실 → 앞 유리
        k(0.215, [-6.7, -5.9, -0.2], [0, -6.35, -0.3], 62); k(0.265, [-5.5, -5.95, -0.3], [-2.2, -6.7, 0.9], 66); k(0.325, [-3.5, -5.95, -1.75], [-4.0, -6.75, 1.6], 66); k(0.385, [-2.7, -5.95, -1.6], [-13, -6.15, -0.6], 66); k(0.43, [-2.5, -5.95, -1.8], [-6.5, -6.15, -8], 66);
        k(0.475, [-2.3, -5.95, -2.0], [1.0, -6.2, -5.5], 66); k(0.52, [-1.9, -5.95, -2.1], [0.9, -6.45, -1.15], 66); k(0.575, [-0.6, -5.9, -2.15], [2.6, -6.2, -3.2], 66); k(0.62, [1.0, -5.9, -2.2], [4.6, -6.4, -1.7], 66); k(0.665, [2.5, -5.9, -2.1], [4.7, -6.75, 0.2], 66); k(0.715, [3.5, -5.85, -1.35], [5.4, -6.75, 0.9], 66); k(0.77, [5.2, -5.85, -0.8], [14, -5.9, -0.2], 62); k(0.82, [8.6, -5.5, -0.6], [22, -5.0, -0.4], 56);
      } else if (plats[2] === "라움플란") {
        k(0.215, [-6.6, -6.05, 0.3], [0, -6.7, -0.2], 62); k(0.27, [-5.2, -6.15, -0.9], [-3.6, -6.9, 3.2], 66); k(0.33, [-4.1, -6.2, -1.0], [-12, -6.4, 3.0], 66); k(0.4, [-3.5, -6.15, -0.9], [-14, -6.1, -0.4], 66);
        k(0.47, [-2.3, -5.95, -1.8], [0.6, -6.2, -5.5], 66); k(0.54, [-0.8, -5.9, -2.0], [2.2, -6.05, -12], 66); k(0.6, [0.7, -5.85, -2.4], [5, -6.2, -2.6], 66); k(0.65, [2.0, -5.7, -2.65], [6.4, -6.2, -1.4], 66); k(0.71, [3.2, -5.5, -2.1], [6.2, -6.5, 0.6], 66); k(0.765, [4.5, -5.45, -2.2], [14, -5.7, -2.8], 62); k(0.82, [8.6, -5.5, -2.5], [22, -5.0, -1.6], 56);
      } else {
        k(0.215, [-6.8, -5.85, 0.1], [0, -6.2, 0], 62); k(0.255, [-4.2, -5.9, 0.5], [-3, -6.1, 8], 66); k(0.3, [-2.9, -5.95, 0.5], [-12, -6.0, 4], 66); k(0.34, [-2.6, -5.95, 0.5], [-14, -6.0, 0.2], 66); k(0.405, [-2.8, -5.95, 0.3], [-14, -6.0, -1.6], 66);
        k(0.465, [-1.8, -5.9, -1.5], [-1, -6.1, -8], 66); k(0.55, [-0.8, -5.9, -1.95], [1.6, -6.05, -12], 66); k(0.605, [0.6, -5.9, -2.2], [4.5, -6.2, -2.6], 66); k(0.66, [2.9, -5.9, -2.35], [5.2, -6.4, -0.4], 66); k(0.71, [4.5, -5.9, -1.2], [12, -6.0, 0.4], 64); k(0.775, [5.6, -5.9, -0.5], [16, -5.8, 0], 60); }
      k(0.85, [12.5, -5.2, 3 * s], [24, -4.5, 0], 54); k(0.915, [17, 2 + h, 24 * s], [34, -3, 0], 46); arr(34, 13); return true; },   /* (나올 때 옆으로 비켜 올라감 — 걷는 판을 뚫지 않게) */
    H(k, { s, h, dt, w = 1 }) {                                                         // 셋째 공간의 겉: 바짝 다가가 한 바퀴 — 유리 옆면 → 앞머리 밑을 낮게 지나 올려다봄 → 반대쪽 나무 살 → 뒤로 솟아 다음 Station (2026-12-12 사용자: 소극적이라 어색함)
      k(0, [-18, 7 + h, 25 * s], [0, -4, 0], 42); k(0.15 + dt, [-3, -4.4, 15.5 * s], [0, -5.5, 0], 46); k(0.3 + dt, [8 * w, -7.6, 11.5 * s * w], [0.5, -5.5, 0], 50); k(0.43 + dt, [13.2 * w, -9.4, 2.5 * s], [0.5, -5.2, 0], 54); k(0.56 + dt, [10 * w, -8.4, -8.5 * s * w], [0.5, -5.3, 0], 52);
      k(0.7 + dt, [-1, -5.8, -13.5 * s], [0, -5.5, 0], 48); k(0.84, [-12.5, 0.5 + h, -13.5 * s], [1, -4.8, 0], 46); k(1, [-21, 8 + h, -10 * s], [4, -4, 0], 44); return true; },
    C(k, { s, h, D }) {                                                        // 셋째 공간 안을 다 둘러봄: 거실(휘어진 벽 · 둥근 창) → 부엌 → 침실 → 앞 유리로 나와 다음 Station. 플랫폼은 천천히 (75m 를 32초)
      k(0, [-30, 9 + h, 22 * s], [0, -4, 0]); k(0.085, [-19, -5, 3 * s], [0, -6, 0], 50); k(0.14, [-9, -5.95, 0.2], [0, -6.2, 0], 60); k(0.19, [-5.1, -5.95, 0], [-0.5, -6.2, -1.4], 66); k(0.25, [-4.5, -5.95, 0], [-2.2, -6.05, 2.9], 66); k(0.315, [-4.4, -5.95, -0.2], [-4.2, -6.0, 4], 66);
      k(0.42, [-3.8, -5.95, -1.4], [0.4, -6.2, -1.6], 66); k(0.48, [-2.4, -5.95, -2.0], [0.6, -6.3, -0.6], 66); k(0.56, [-0.6, -5.95, -2.1], [2.6, -6.2, -2.6], 66); k(0.63, [1.0, -5.95, -2.1], [4.6, -6.3, -1.4], 66); k(0.7, [2.6, -5.95, -1.9], [5.0, -6.5, 0.6], 66); k(0.77, [3.0, -5.95, -1.2], [4.6, -6.3, 2.6], 66);
      k(0.83, [4.0, -5.95, -0.3], [12, -6.0, 0], 62); k(0.885, [7.8, -5.8, -0.2], [20, -5.8, 2.5], 56); k(0.94, [13.5, -6.2, -1.2], D, 50, 1); k(1, [20.5, -7.0, -2.8], D, 46, 1); return true; },   /* 앞 창으로 나가면서 바로 C동 쪽을 봄 → 멈추면 이어지는 사진 자리(앞 28 · 왼쪽 4 m)로 곧장 (2026-12-15 사용자: 예전엔 차고지 쪽 레일을 보다가 C동으로 돌아섰음) */
  };
  const ARR = new Set(["G", "D", "I"]);                                // 마지막에 다음 Station 을 보는 구간 = 도는 쪽이 그 동의 반대편으로 정해짐
  const NO = ["", "첫", "두", "세", "네"][plats.length] || "마지막";               // 마지막 플랫폼(원형)의 차례
  const CAPS = {
    A: [[0.22, 0.4, "플랫폼 안", "가운데에는 코어, 앞에는 거실", "거실"], [0.46, 0.68, "창밖이 움직입니다", "둥지가 뒤로 멀어집니다", "거실"]],
    E: [[0.1, 0.42, "플랫폼", "레일에 매달려 마을을 오갑니다"], [0.46, 0.9, "폭 7.1 m, 길이 13.7 m", "한 대 안에 거실, 부엌, 욕실, 침실이 다 있습니다"]],
    F: [[0.04, 0.31, "움직이는 공간", "브릿지 밑에 매달려 다닙니다"], [0.33, 0.555, "멈추면 코어로", "승강기를 타고 9 m 올라갑니다"], [0.575, 0.97, "위는 걷는 길", "문을 나서면 바로 브릿지의 보행 영역"]],
    G: [[0.1, 0.3, "브릿지 위", "가운데로 플랫폼이 지나고, 양옆은 걷는 길과 시장입니다"], [0.34, 0.5, "에스컬레이터만큼 천천히", "플랫폼은 사람이 걷는 것보다 느리게 움직입니다"], [0.51, 0.7, "건너가는 바닥판", "코어 위 바닥판이 양쪽 길을 이어, 걷다가 그대로 반대편으로 건너갑니다"], [0.76, 0.95, "바다 위로 이어진 길", "한 바퀴 2 km"]],
    D: [[0.04, 0.19, "두 번째 플랫폼", "코어는 첫 번째와 같은 자리, 방은 다르게 놓았습니다"], [0.2, 0.28, "바깥 마루", "거실 끝 1.2 m, 지붕이 덮인 마당입니다", "바깥 마루"], [0.29, 0.43, "거실", plat0 === "라움플란" ? "첫 번째와 달리 바닥이 한 높이로 이어집니다" : "첫 번째의 둥근 유리 띠와 달리 곧은 벽이 방을 감쌉니다", "거실"], [0.45, 0.57, "부엌", "코어 벽에 싱크를, 바다 쪽 창에 바를 두었습니다", "부엌"], [0.59, 0.74, "침실", "수납 벽이 거실과 나누고, 앞 창으로 바다가 보입니다", "침실"]],
    I: plats[2] === "이토B" ? [[0.04, 0.19, "세 번째 플랫폼", "흰 격자가 벽이 되고, 유리가 그 안을 한 바퀴 감쌉니다"], [0.23, 0.42, "거실", "격자 사이로 마을이 지나갑니다", "거실"], [0.46, 0.6, "부엌", "싱크는 코어 벽에, 바는 창 앞에 있습니다", "부엌"], [0.64, 0.78, "침실", "휘어진 유리 끝에 침대가 놓입니다", "침실"]]
      : plats[2] === "라움플란" ? [[0.04, 0.19, "세 번째 플랫폼", "코어는 그대로 두고 바닥을 세 높이로 나눴습니다"], [0.22, 0.42, "가라앉은 거실", "한 단 내려가 둘러앉으면, 지나온 길이 뒤 창으로 멀어집니다", "거실"], [0.46, 0.6, "부엌", "가로로 긴 창이 풍경을 끊지 않고 이어 줍니다", "부엌"], [0.65, 0.79, "높인 침실", "한 단 올라간 자리에서 모서리 창이 열립니다", "침실"]]
      : [[0.25, 0.42, "플랫폼 안에서", "뒤 창으로 지나온 길이 멀어집니다", "거실"], [0.45, 0.6, "움직이는 거실", "부엌 창밖으로 마을과 바다가 지나갑니다", "부엌"], [0.66, 0.8, "앞 창", "다음 Station 이 다가옵니다", "침실"]],
    H: [[0.25, 0.44, `${NO} 번째 플랫폼`, "모서리가 없는 타원입니다"], [0.46, 0.82, "휘어진 벽과 유리", "곡면 벽 세 장이 방을 감싸고, 그 사이는 유리와 나무 살입니다"]],
    C: [[0.17, 0.36, `${NO} 번째 플랫폼의 거실`, "모서리가 없어 창밖 풍경이 끊기지 않습니다", "거실"], [0.44, 0.6, "부엌", "플랫폼마다 모양은 달라도 싱크는 늘 코어 벽에 붙습니다", "부엌"], [0.66, 0.81, "침실", "휜 벽이 침대를 감쌉니다", "침실"]],
  };
  // 평면 카드 (plancard.js): 공간 안을 보는 구간 — 위에서 아래로, 맨 끝이 지금 공간
  const PLANS = { D: plats.slice(0, 2), I: plats.length > 3 ? plats.slice(0, 3) : null, C: plats };   // plat0 = 첫 플랫폼 (main.js PLATS[0] — 2026-12-14 부터 자하A)
  // 둥지에서 옆문으로 걸어 들어온 뒤 (2026-12-12 사용자: 한번 둘러보고 출발): 서 있는 공간 안을 걸어 거실까지 → 그때 떠나 뒤 창으로 둥지가 멀어짐 → 거실을 돌아보며 물러나 나옴
  // (2026-12-14 사용자: 실내 둘러보기를 10초면 6초 정도로) 대본은 예전 비율(떠나는 때 0.56 · 전체 36초)로 적고 inU 로 바꿔 씀 — 둘러보기(떠나기 전)만 0.6배, 떠난 뒤는 그대로
  const IN_GO0 = 0.56, IN_LOOK = plat0 === "자하A" ? 0.44 : 0.6, IN_T = 36 * IN_GO0 * IN_LOOK + 36 * (1 - IN_GO0), IN_GO = 36 * IN_GO0 * IN_LOOK / IN_T;   // 전체 초 · 플랫폼이 떠나는 때
  const inU = (u) => (u <= IN_GO0 ? u / IN_GO0 * IN_GO : IN_GO + (u - IN_GO0) / (1 - IN_GO0) * (1 - IN_GO));
  const IN_CAPS_R = [[0.02, 0.14, "플랫폼 안", "옆문으로 들어온 안쪽은 침실입니다", "침실"], [0.17, 0.29, "부엌을 지나 거실로", "가운데 코어를 돌아갑니다", "부엌"], [0.34, 0.53, "거실", "한 단 낮은 자리에 둘러앉습니다", "거실"], [0.58, 0.74, "출발합니다", "둥지가 뒤로 멀어집니다", "거실"]];
  // 플랫폼 10 (자하A — 2026-12-14 사용자: 첫 플랫폼): 옆문이 거실 끝에 있음 → 현관에서 거실을 보고, 코어 옆 긴 통로로 부엌 → 침실까지 갔다가 되돌아와 거실에서 뒤 유리를 보며 떠남
  const IN_CAPS_Z = [[0.02, 0.2, "플랫폼 안", "옆문으로 들어오면 바로 거실입니다", "거실"], [0.25, 0.5, "유리 띠", "모서리 없는 창이 플랫폼을 한 바퀴 감쌉니다", "거실"], [0.58, 0.74, "출발합니다", "둥지가 뒤로 멀어집니다", "거실"]];
  const IN_CAPS = (plat0 === "자하A" ? IN_CAPS_Z : IN_CAPS_R).map(([a, b, ...r]) => [inU(a), inU(b), ...r]);
  // 구간 안에서 플랫폼이 간 비율: 굽은 길에서는 느려짐 (2026-12-12 — 반지름 20m 굽이를 28m/s 로 돌면 공간이 초당 80도 넘게 돌아 창밖 · 따라가는 카메라가 휙 돌았음)
  function speedTable(L, T) {
    const n = Math.max(4, Math.ceil(L.D / 2)), ds = L.D / n, kap = [], d0 = new THREE.Vector3(), d1 = new THREE.Vector3();
    for (let i = 0; i <= n; i++) { const s = L.from + i * ds; path.dir(Math.max(0, s - 3), d0); path.dir(Math.min(path.L, s + 3), d1); kap.push(Math.abs(Math.atan2(d0.x * d1.z - d0.z * d1.x, d0.x * d1.x + d0.z * d1.z)) / 6); }
    const run = (V, w, A = 8) => { const v = kap.map((k) => Math.min(V, w / Math.max(k, 1e-4))); v[0] = 0.6; v[n] = L.last ? V : 0.6; for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * A * ds)); for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * A * ds)); const t = [0]; for (let i = 1; i <= n; i++) t.push(t[i - 1] + 2 * ds / (v[i] + v[i - 1])); return t; };
    let w = 0.75; while (run(vmax * 1.25, w)[n] > T && w < 3) w *= 1.08;
    let a = 1, b = vmax * 1.25; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (run(m, w)[n] > T) a = m; else b = m; }
    const t = run(b, w), e = t[n]; return { T, n, t: t.map((x) => x / e), w };
  }
  const prog = (L, u) => { if (L.hold && !(L.inside && L.pose)) return holdProg(L.hold, L.holdF, u, L.holdG); const ins = L.inside && L.pose, q = ins ? Math.max(0, (u - IN_GO) / (1 - IN_GO)) : u, T = ins ? L.T * (1 - IN_GO) : L.T; if (q <= 0) return 0; if (q >= 1) return 1; if (L.D < 60) return L.last ? (q < 0.4 ? q * q / (0.8 * 0.8) : (q - 0.2) / 0.8) : trap(q);
    if (!L.tab || Math.abs(L.tab.T - T) > 0.01) L.tab = speedTable(L, T); const t = L.tab.t; let i = 0, j = L.tab.n; while (j - i > 1) { const m = (i + j) >> 1; if (t[m] <= q) i = m; else j = m; } return (i + (q - t[i]) / (t[j] - t[i] || 1)) / L.tab.n; };
  function destOf(L, i) { const I = dongInfo[stops[i]?.dong]; if (L.dest) return L.dest; if (!I?.center) return (L.dest = [30, -8, 0]); path.at(L.to, _fa); path.dir(L.to, _fd, 14); const y = Math.min(I.ground + 9, I.ground + (I.top - I.ground) * 0.45), x = I.center.x - _fa.x, q = I.center.z - _fa.z; L.destW = new THREE.Vector3(I.center.x, y, I.center.z); return (L.dest = [x * _fd.x + q * _fd.z, y - _fa.y, -x * _fd.z + q * _fd.x]); }
  function flightKeys(L, i, v) {
    const s = v.side, h = v.up, K = [], { e, z, sd } = houseEnds(), D = destOf(L, i); L.planE = e;
    const k = (u, p, tg, f = 42, d = 0) => K.push([L.inside && L.pose ? inU(u) : u, ...p, ...tg, f, d]), arr = (R = 27, up = 13) => { const l = Math.hypot(D[0], D[2]) || 1; k(1, [-D[0] / l * R, up + h * 0.5, -D[2] / l * R], D, 42, 1); };
    if (L.inside && L.pose && plat0 === "자하A") { const P = L.pose.P, T = L.pose.T;                       // 플랫폼 10: 현관 → 거실을 천천히 가로지르며 유리 띠를 따라 봄 → 뒤 유리를 보며 떠남 (2026-12-15 사용자: 부엌까지 갔다 오는 움직임은 굳이 — 뺌, 부엌 · 침실은 다음 플랫폼들에서)
      k(0, P, T, L.pose.f || 66); k(0.07, [-3.2, -5.95, 1.35], [-6.8, -6.45, -0.9], 66); k(0.17, [-2.35, -5.95, 1.15], [-6.4, -6.4, -2.2], 66); k(0.29, [-2.0, -5.95, 0.1], [-6.2, -6.4, -2.4], 66); k(0.41, [-2.05, -5.95, -1.2], [-6.6, -6.5, 0.3], 66); k(0.5, [-2.7, -6.0, -1.5], [-9, -6.3, 0.2], 65); k(0.56, [-3.1, -6.05, -1.45], [-14, -6.1, -0.2], 64);
      k(0.68, [-3.4, -6.1, -1.3], [-14, -6.0, 1.2], 62); k(0.755, [-3.6, -6.1, -1.1], [-3.8, -6.2, 7], 64); k(0.82, [-4.0, -6.1, -0.6], [2, -6.3, 0.2], 64); k(0.885, [-10.5, -5.9, 0.2], [0, -6.1, 0], 54); k(0.945, [-18.5 + v.dt * 120, -5.2, 2.2 * s], [0, -5.8, 0], 50); k(1, [-26, -3 + h * 0.3, 13 * s], D, 44, 1); return K; }
    if (L.inside && L.pose) { const P = L.pose.P, T = L.pose.T;
      k(0, P, T, L.pose.f || 66); k(0.045, [3.5, -5.6, 0.1], [4.4, -6.2, -3.4], 66); k(0.095, [3.05, -5.75, -1.6], [1.9, -6.1, -4.4], 66); k(0.15, [1.9, -5.9, -2.55], [-2, -6.15, -2.6], 66); k(0.21, [0.1, -5.9, -2.4], [-3.6, -6.2, -2.0], 66); k(0.27, [-1.7, -5.9, -2.1], [-5.2, -6.4, -0.6], 66);
      // 거실에 서서 한 바퀴 (아직 안 떠남) → 뒤 창을 보고 서면 출발 → 둥지가 멀어짐 → 거실을 돌아보며 물러나 나옴
      k(0.33, [-2.9, -6.0, -1.4], [-7, -6.5, 1.6], 66); k(0.39, [-3.3, -6.1, -0.9], [-4.6, -6.4, 5], 66); k(0.45, [-3.5, -6.1, -0.7], [-1.5, -6.3, 5], 66); k(0.51, [-3.6, -6.1, -0.7], [-9, -6.3, 4], 66); k(0.56, [-3.7, -6.1, -0.6], [-14, -6.1, -0.4], 64);
      k(0.68, [-4.2, -6.15, -0.2], [-14, -6.0, 1.2], 62); k(0.755, [-4.5, -6.15, 0], [-3.6, -6.2, 7], 64); k(0.82, [-5.2, -6.15, 0], [2, -6.3, 0.2], 64); k(0.885, [-10.5, -5.9, 0.2], [0, -6.1, 0], 54); k(0.945, [-18.5 + v.dt * 120, -5.2, 2.2 * s], [0, -5.8, 0], 50); k(1, [-26, -3 + h * 0.3, 13 * s], D, 44, 1); return K; }
    const sc = SCRIPT[stops[i]?.dong]; if (sc && L.D >= 60 && sc(k, { s, h, e, z, sd, dt: v.dt, arr, D, w: v.w })) return K;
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
  // 열쇠 장면 사이: 자리 · 화각 = 매끈한 곡선, 시선 = 멀리 볼 때는 보는 점을, 가까이(공간 안 · 보는 점이 카메라 옆을 지날 때)는 방향각을 이어 돌림
  //   (2026-12-12: 보는 점만 이으면 그 점이 카메라를 지나가는 순간 0.2초 만에 뒤로 휙 돌았음 — 초당 700 ~ 1,200도)
  const _kp = new THREE.Vector3(), _kt = new THREE.Vector3(), _da = new THREE.Vector3(), _dq = [0, 0, 0, 0].map(() => ({ y: 0, p: 0, d: 1 })), wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function flightAt(K, u, s, out, dw = null) {
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], z = K[i - 1] || a, c = K[i + 2] || b, w = b[0] - a[0] || 1, q = Math.max(0, Math.min(1, (u - a[0]) / w)), q2 = q * q, q3 = q2 * q, hm3 = (A, B, m0, m1) => (2 * q3 - 3 * q2 + 1) * A + (q3 - 2 * q2 + q) * m0 + (3 * q2 - 2 * q3) * B + (q3 - q2) * m1;
    const slope = (A, B, Z, C, m0, m1) => hm3(A, B, i ? m0 ?? (B - Z) / (b[0] - z[0]) * w : 0, c !== b ? m1 ?? (C - A) / (c[0] - a[0]) * w : 0), g = (n) => slope(a[n], b[n], z[n], c[n]);
    const put = (A, Y, Z, V) => { const near = (1 - sstep(Math.max(0, Math.min(1, (Math.abs(A) - 7) / 8)))) * (1 - sstep(Math.max(0, Math.min(1, (Math.abs(Z) - 3.4) / 4))));   // 플랫폼 안 · 바로 앞은 몸체에 딱 붙어서
      railAt(s + A, V, _fd); V.x += -_fd.z * Z; V.z += _fd.x * Z; V.y += Y;
      if (near > 0) { path.at(s, _fa); path.dir(s, _fd); _fb.set(_fa.x + _fd.x * A - _fd.z * Z, _fa.y + Y, _fa.z + _fd.z * A + _fd.x * Z); V.lerp(_fb, near); } return V; };
    const tgt = (k, V) => (k[8] && dw ? V.copy(dw) : put(k[4], k[5], k[6], V));
    put(g(1), g(2), g(3), out.P);
    // 방향각 (네 열쇠 장면을 지금 자리의 세계 좌표로) — 가까운 쪽으로 돌고, 지나치지 않게 기울기를 묶음
    const ks = [z, a, b, c]; for (let n = 0; n < 4; n++) { put(ks[n][1], ks[n][2], ks[n][3], _kp); tgt(ks[n], _kt).sub(_kp); const o = _dq[n]; o.d = Math.max(0.5, _kt.length()); o.y = Math.atan2(_kt.x, _kt.z); o.p = Math.asin(_kt.y / o.d); }
    _dq[1].y = _dq[2].y - wrapA(_dq[2].y - _dq[1].y); _dq[0].y = _dq[1].y - wrapA(_dq[1].y - _dq[0].y); _dq[3].y = _dq[2].y + wrapA(_dq[3].y - _dq[2].y);
    const mono = (A, B, Z, C) => { const d = B - A, f = (m, o) => (m * d <= 0 || o * d <= 0 ? 0 : Math.sign(d) * Math.min(Math.abs(m), 2.2 * Math.abs(d))); return slope(A, B, Z, C, f((B - Z) / ((b[0] - z[0]) || 1) * w, A - Z), f((C - A) / ((c[0] - a[0]) || 1) * w, C - B)); };
    const yw = mono(_dq[1].y, _dq[2].y, _dq[0].y, _dq[3].y), pt = mono(_dq[1].p, _dq[2].p, _dq[0].p, _dq[3].p), ds = lerp(_dq[1].d, _dq[2].d, q);
    _da.set(Math.sin(yw) * Math.cos(pt), Math.sin(pt), Math.cos(yw) * Math.cos(pt));
    if (a[8] === b[8]) { if (a[8] && dw) _kt.copy(dw); else put(g(4), g(5), g(6), _kt); _kt.sub(out.P); const d = _kt.length(), far = sstep(Math.max(0, Math.min(1, (d - 7) / 7))); if (far > 0) { _kt.divideScalar(d || 1); if (_kt.dot(_da) > 0.5) _da.lerp(_kt, far).normalize(); } }
    out.T.copy(out.P).addScaledVector(_da, ds); out.f = g(7); out.y = g(2); out.in = Math.abs(g(1)) < 7.5 && Math.abs(g(3)) < 3 && g(2) < -4; out.near = Math.abs(g(1)) < 24 && Math.abs(g(3)) < 7;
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
    for (const deck of long || sc0 ? [0] : [i % 2, 1 - i % 2]) for (const side of sc0 && ARR.has(stops[i].dong) ? [destOf(L, i)[2] > 0 ? -1 : 1] : [pref, -pref]) for (const side2 of long ? [pref, -pref] : [pref]) for (const dt of [0, 0.015, -0.015, 0.03, -0.03]) for (const up of sc0 ? [0, 4, 8] : [0, 6]) for (const dt2 of long ? [0, 0.02, -0.02, 0.035] : [0]) for (const w of sc0 && stops[i].dong === "H" ? [1, 0.8, 0.9, 1.2, 1.4] : [1]) {
      const K = flightKeys(L, i, { side, side2, dt, dt2, up, deck, w }); let sc = dt2 * dt2 * 100 + (side !== pref ? 0.4 : 0) + (side2 !== pref ? 0.4 : 0) + Math.abs(dt) * 8 + up * 0.12 + (long || sc0 || deck === i % 2 ? 0 : 1.5);
      // 지금 보고 있는 쪽에서 덜 도는 쪽으로 (2026-12-12: I → H 로 떠날 때 3초에 216도를 돌았음)
      if (sc0 && st.phase === "hold" && !(L.inside && L.pose)) { const u = Math.min(0.3, 3 / L.T); flightAt(K, u, lerp(L.from, L.to, prog(L, u)), o, L.destW); const y0 = Math.atan2(st.cam.tgt.x - st.cam.pos.x, st.cam.tgt.z - st.cam.pos.z), y1 = Math.atan2(o.T.x - o.P.x, o.T.z - o.P.z); sc += Math.max(0, Math.abs(wrapA(y1 - y0)) - 1.2) * 1.2; }
      for (let n = 0; n <= N && (!best || sc < best.sc); n++) {
        const u = n / N, s = lerp(L.from, L.to, prog(L, u)); flightAt(K, u, s, o, L.destW);
        if (n && u * L.T > 2.0) { e.copy(o.P).sub(q0); const d = e.length(); if (d > 0.01 && rayHit(q0.x, q0.y, q0.z, e.x / d, e.y / d, e.z / d, d + 0.4) != null) sc += 3; }
        if (u * L.T > 1.5 && soft(o.P)) sc += 2;
        q0.copy(o.P); if (n % 8 === 7) yield;
        if (n % 3 === 0 && u * L.T > 2.4 && (!o.near || stops[i].dong === "H")) { path.at(s, e); e.y -= 4; e.sub(o.P); const d = e.length() || 1; if (rayHit(o.P.x, o.P.y, o.P.z, e.x / d, e.y / d, e.z / d, Math.max(0.1, d - 8)) != null) sc += stops[i].dong === "H" ? 2.5 : 0.7; }
      }
      if (!best || sc < best.sc) best = { sc, K, v: { side, side2, dt, dt2, up, deck, w } };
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
  // 사진 자리 → 동 전체를 보는 자리로 물러나는 길 (2026-12-16: 정해진 포물선은 E동 옆집 속 · 브릿지를 뚫고, 시선이 먼저 솟아 동이 화면 밖으로 빠졌다 돌아왔음)
  //   길 = 곧은 선 + 처음에 비키는 방향 A + 가운데서 솟는 높이 U. 광선 다섯 줄로 재서 막히지 않는 가장 짧은 길, 시선은 처음 보던 곳(동까지 거리)에서 동 가운데로 — 늘 동을 봄
  const outWays = new Map(), _o1 = new THREE.Vector3(), _o2 = new THREE.Vector3(), _o3 = new THREE.Vector3();
  let outJob = null;
  function outWay(sp, ms = 0) {                                                 // ms = 이번 장에 쓸 시간 (한 번에 하면 0.4초 멈칫) — 없으면 끝까지
    if (outWays.has(sp)) return outWays.get(sp);
    if (outJob?.sp !== sp) outJob = { sp, g: outFind(sp) }; const t0 = performance.now(); while (!outJob.g.next().done) if (ms && performance.now() - t0 > ms) return null;
    outJob = null; return outWays.get(sp);
  }
  function* outFind(sp) {
    const p = sp.photo, P0 = new THREE.Vector3(...p.eye), T0 = new THREE.Vector3(...p.target), v = viewOf(sp), yaw = THREE.MathUtils.degToRad(v.yaw), pit = THREE.MathUtils.degToRad(v.pitch), d = v.dist * 1.28 * 0.95;
    const P1 = new THREE.Vector3(v.T.x + Math.sin(yaw) * Math.cos(pit) * d, v.T.y + Math.sin(pit) * d, v.T.z - Math.cos(yaw) * Math.cos(pit) * d), aim = T0.clone().sub(P0).normalize().multiplyScalar(Math.max(8, P0.distanceTo(v.T))).add(P0);
    const at = (c, k, o) => { const a = 6.75 * k * (1 - k) * (1 - k); o.copy(P0).lerp(P1, k).addScaledVector(c.A, a); o.y += c.U * 4 * k * (1 - k); return o; };
    const L = []; for (const U of [0, 6, 14, 24]) for (const up of [0, 7, 15, 26]) for (const r of [0, 7, 14, 24]) for (let i = 0; i < (r ? 12 : 1); i++) { const w = i * Math.PI / 6; L.push({ A: new THREE.Vector3(Math.sin(w) * r, up, Math.cos(w) * r), U, c: r + up * 0.6 + U * 0.8 }); }
    L.sort((a, b) => a.c - b.c); const N = 26; let best = null;
    const hits = (c, lim) => { let n = 0; at(c, 0, _o1); for (let i = 1; i <= N; i++) { at(c, sstep(i / N), _o2); _o3.copy(_o2).sub(_o1); const l = _o3.length(); if (l > 0.02) { _o3.divideScalar(l); const sx = -_o3.z, sz = _o3.x;
      const w = i < 7 ? 1.3 : 3.6; for (const [s, y] of [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]]) if ((i > 2 || (!s && !y)) && rayHit(_o1.x + sx * s, _o1.y + y, _o1.z + sz * s, _o3.x, _o3.y, _o3.z, l + 0.5) != null) { if (++n >= lim) return n; } } _o1.copy(_o2); } return n; };
    for (const c of L) { yield; const n = hits(c, best ? best.n : 99); if (!best || n < best.n) best = { ...c, n }; if (!best.n) break; }
    const W = { A: best.A, U: best.U, n: best.n, aim }; outWays.set(sp, W);
  }
  function stopRig(out, sp, dt) {
    const v = viewOf(sp), fr = sp.camera?.front && sp.photo?.eye ? sp.photo : null;
    const yaw = THREE.MathUtils.degToRad(v.yaw + st.orbit), pitch = THREE.MathUtils.degToRad(v.pitch);
    const d = v.dist * (st.photoOut ? 1.28 : 1) * (1 - 0.06 * Math.min(1, st.t / 12));            // 아주 천천히 다가감
    out.pos.set(v.T.x + Math.sin(yaw) * Math.cos(pitch) * d, v.T.y + Math.sin(pitch) * d, v.T.z - Math.cos(yaw) * Math.cos(pitch) * d);
    out.tgt.copy(v.T); if (st.photoOut) out.tgt.y -= d * 0.07 * Math.min(1, Math.max(0, (st.t - PHOTO_T) / 3));            // 아래 설명 글에 안 가리게 동을 조금 위로
    const o = st.openView;
    if (fr) {                                                  // A · B: 사진이 걷힌 뒤에는 다른 동처럼 오버뷰 (2026-12-13 사용자), 층이 열리는 자리로는 앞 화면을 겹쳐 넘김 (사이에 브릿지 · 나선 계단 · 다른 동이 있어 지나가지 않음 — main.js 가 cutReq 를 보고 찍음)
      if (o && o.k > 0) { const a = THREE.MathUtils.degToRad(3.2) * Math.sin(st.orbit * 0.14), p2 = THREE.MathUtils.degToRad(o.pitch), y2 = THREE.MathUtils.degToRad(v.ph ?? v.yaw) + a; tmp.set(o.c.x + Math.sin(y2) * Math.cos(p2) * o.d, o.c.y + Math.sin(p2) * o.d, o.c.z - Math.cos(y2) * Math.cos(p2) * o.d); const up = o.k > 0.16; if (up !== !!st.cutNow) st.cutReq = up ? 1 : -1; if (st.cutNow) { const e = sstep(Math.min(1, Math.max(0, (o.k - 0.16) / 0.84))), f = 1 + 0.35 * (1 - e); out.pos.set(o.c.x + (tmp.x - o.c.x) * f, o.c.y + (tmp.y - o.c.y) * f, o.c.z + (tmp.z - o.c.z) * f); out.tgt.copy(o.c); out.tgt.y -= o.d * 0.075; return out; } } else st.cutNow = false;
      lift(out.pos, 8); return out; }
    if (o && o.k > 0) {                              // 하늘로 떠올라 층층이 열린 동 (dongopen.js) — 같은 쪽에서 낮은 각도로 가까이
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
    const pick = () => { let best = null; for (const sd of [1, -1]) for (const bk of [-6, 8, 20]) for (const out of [16, 24, 34]) for (const up of [6, 11, 18, 27]) { const pos = w.clone().addScaledVector(f, -bk).addScaledVector(r, sd * out); pos.y += up; const g = hm ? hm.max(pos.x, pos.z, 4) : -1000; let sc = (g > pos.y - 3 ? 12 : 0) + Math.abs(up - 11) * 0.12 + Math.abs(out - 24) * 0.1; for (const k of [-24, -14, -6, 0]) { const q = p.at(sm + k); q.y -= 3; for (let i = 1; i < 18; i++) { const z = pos.clone().lerp(q, i / 20); if ((hm && hm.at(z.x, z.z) > z.y) || soft(z)) { sc += 3; break; } } } if (!best || sc < best.sc) best = { sc, pos }; } return best; }; let bk = null; return { ...p, L: D, sm, mouth: m, get back() { return (bk ||= pick()); } }; })() : null;
  // 브릿지 전체가 들어오는 먼 자리 (바다 쪽에서 · 긴 축이 화면 가로로)
  const _w = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  function wideRig(out, tm) {
    const tn = Math.tan(THREE.MathUtils.degToRad(21)), asp = camera.aspect || 1.78, sz = box.getSize(new THREE.Vector3()), alongZ = sz.z > sz.x, half = Math.max(sz.x, sz.z) / 2, wd = Math.min(sz.x, sz.z), a = (wideSide > 0 ? 1 : -1) * (Math.PI / 2) + 0.34 * Math.sin(tm * 0.16) + 0.1, el = 0.46, d = Math.max(half / (tn * asp) * 0.98 + wd * 0.35, wd * 0.6 / tn);
    const ax = alongZ ? Math.sin(a) : Math.cos(a), az = alongZ ? Math.cos(a) : Math.sin(a); out.tgt.set(mid.x, sea + 6, mid.z); out.pos.set(mid.x + ax * Math.cos(el) * d, sea + 6 + Math.sin(el) * d, mid.z + az * Math.cos(el) * d); return out;
  }
  const wideSide = (() => { let n = 0; for (const s of [1, -1]) for (let r = 150; r < 600; r += 50) { const alongZ = box.max.z - box.min.z > box.max.x - box.min.x, h = hm ? hm.at(mid.x + (alongZ ? s * r : 0), mid.z + (alongZ ? 0 : s * r)) : 0; n += s * (h < sea + 1 ? 1 : 0); } return n >= 0 ? 1 : -1; })();
  const rig = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  const _ar = {}, aimOf = (P, T, o) => { const x = T.x - P.x, y = T.y - P.y, z = T.z - P.z; o.d = Math.max(0.5, Math.hypot(x, y, z)); o.y = Math.atan2(x, z); o.p = Math.asin(y / o.d); return o; };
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
    let lastMask = null, imgSrc = null;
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
      async load(p) { cur = p; if (imgSrc !== p.src) { imgSrc = p.src; img.src = `/data/발표/${p.src}`; } fr.style.aspectRatio = String(p.aspect || 1.41); fr.style.width = `calc(100vh * ${p.aspect || 1.41})`;
        cv.style.opacity = 0;
        if (p.mask && lastMask !== p.mask) { lastMask = p.mask; await outline(`/data/발표/${p.mask}`); } },
      async prep(p) { if (!p) return; imgSrc = p.src; img.src = `/data/발표/${p.src}`; try { await img.decode(); } catch { /* */ } if (p.mask && lastMask !== p.mask) { lastMask = p.mask; await outline(`/data/발표/${p.mask}`); } },      // (시작 장면이 가려져 있을 때 미리 — 윤곽 계산 0.2초)
      // op = 사진 전체 · line = 윤곽 빛 · w = 걷힘(0 → 1: 부드러운 경계가 왼쪽에서 오른쪽으로 지나가며 사진이 걷히고 지금 모습이 드러남) · z = 사진 살짝 다가감
      set(op, line, w = 0, z = 0) { el.style.transition = "none"; el.style.opacity = op; cv.style.opacity = line;
        const m = w > 0 ? (() => { const x = -18 + w * 136; return `linear-gradient(100deg,transparent ${(x - 16).toFixed(1)}%,#000 ${(x + 16).toFixed(1)}%)`; })() : "none";
        for (const e of [img, cv]) { e.style.webkitMaskImage = m; e.style.maskImage = m; }
        img.style.transform = z ? `scale(${(1 + 0.025 * z).toFixed(4)})` : ""; },
      ghost(on) { el.style.transition = "none"; el.style.opacity = on ? 0.004 : 0; cv.style.opacity = on ? 1 : 0; },      // 거의 안 보이게 한 번 올려 둠 (처음 합성할 때 멈칫하지 않게)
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
    st.glide = null; st.phase = phase; st.t = 0; st.view = "c"; if (phase !== "travel") st.fly = null;
    if (phase !== "hold" && st.photoOn) { PH.hide(); st.photoOn = false; if (photoOK && !silent) setFov(FOV_TOUR, 2.0); }
    if (phase === "travel") { chase.next = 0; startBlend(2.8); hud.card(null); }
    if (phase === "hold") { const sp = stops[st.stop], lead = +sp?.quick || 0; const soft = st.soft || 0; st.soft = 0; st.orbit = 0; startBlend(3.0 - lead + soft); st.blend.soft = soft > 0; st.t = lead - soft;   /* lead = 도착한 뒤 사진이 떠오를 때까지 쉬는 시간을 그만큼 줄임 (발표.json stops[].quick — C동 1.2초, 2026-12-15 사용자) */ hud.card(sp); onStop?.(sp, st.stop);
      st.photoOn = usePhoto(sp); st.photoPin = false; st.photoOut = false;
      if (st.photoOn) { setFov(sp.photo.fov, 3.0 - lead + soft); PH.load(sp.photo, sp.title); PH.set(0, 0); } else { PH.hide(); if (photoOK && !silent && Math.abs(camera.fov - FOV_TOUR) > 0.1) setFov(FOV_TOUR, 2.0); } }
    if (phase === "intro") { hud.title(text.intro || { title: text.title, subtitle: text.subtitle }); }
    if (phase === "outro") { hud.card(null); st.out = null; if (!depotIn) startBlend(5); if (!depotIn) hud.title(text.outro || { title: text.title, subtitle: "" }); }
  }
  function next() {
    if (st.phase === "hold" && depotIn && st.stop === stops.length - 1) { go("outro"); return; }
    if (st.phase === "intro") { hud.title(null); st.leg = 0; st.stop = -1; beginLeg(); return; }
    if (st.phase === "travel") { st.t = legs[st.leg].T; return; }      // 바로 도착
    if (st.phase === "hold") { if (st.stop + 1 < stops.length) { st.leg = st.stop + 1; beginLeg(); } else go("outro"); return; }
    if (st.phase === "outro") return;                                  // 마지막 화면 그대로 (무심코 누른 Space 로 처음으로 돌아가지 않게 — 1 ~ 9 · ← 로 이동)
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
      st.s = lerp(L.from, L.to, prog(L, u));
      if (L.keys && L.planE === 0 && st.t < 0.25 && houseEnds().e) { L.keys = null; L.job = null; }   // (유리 끝을 모를 때 미리 짠 길이면 떠나는 순간 다시 — 플랫폼 안 대본이 빠지던 것)
      placeHouse(st.s); planFlight(L, st.leg); flightAt(L.keys, u, st.s, FL, L.destW); rig.pos.copy(FL.P); rig.tgt.copy(FL.T); st.view = FL.in ? 2 : "c"; st.fly = FL; { const d = stops[st.leg]?.dong; L.caps ??= L.D >= 60 ? CAPS[d] || [] : []; L.plans = L.inside && L.pose ? [plat0] : L.D >= 60 ? PLANS[d] : null; onFly?.(st.leg, u, L); }
      if (u >= 1 && L.inside) { L.inside = false; L.pose = null; if (L.T0) L.T = L.T0; L.keys = null; L.job = null; L.caps = undefined; }   // (한 번만 — 다음 투어는 원래 대본)
      if (u >= 1) { st.stop = st.leg; go(depotIn && st.stop === stops.length - 1 ? "outro" : "hold"); }
    } else if (st.phase === "hold") {
      if (st.glide) { const G = st.glide; G.t += dt; const q = Math.min(1, G.t / G.T); st.s = lerp(G.a, G.b, sstep(q)); if (q >= 1) { st.s = G.b; st.glide = null; } }   // 시작 장면 → 정차 자리로 미끄러져 들어와 섬 (순간이동하던 것 — 2026-12-16)
      placeHouse(st.s);
      const sp = stops[st.stop];
      // (2026-12-06: 사진이 걷힌 뒤에는 사진 자리(건물 바로 앞 — A · E 동은 벽만 보였음)에서 물러나 동 전체를 도는 보기로)
      if (usePhoto(sp) && !st.photoPin && st.t > PHOTO_T && !st.photoOut) { st.photoOut = true; st.orbit = 0; PH.hide(); startBlend(3.6); st.blend.arc = 0.32; st.blend.out = st.way = outWay(sp); setFov(FOV_TOUR, 3.4); }   // (사진 자리에서 물러날 때 건물 속을 지나가지 않게 높이 돌아 나감)
      if (usePhoto(sp) && st.t > 1) outWay(sp, 1.5);               // (사진이 화면을 덮은 동안 미리 골라 둠)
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
      } else { const op = st.openView?.k || 0; st.orbit += dt * lerp(1.1 * (sp.orbit || 1), sp.open_spin || 1.1 * (sp.orbit || 1), op) * Math.min(1, (st.photoOut ? st.t - PHOTO_T : st.t) / 3); stopRig(rig, sp, dt); }
      if (st.t > 3.5 && st.stop + 1 < legs.length) planFlight(legs[st.stop + 1], st.stop + 1, 2);      // 다음 이동 길을 미리 골라 둠 (떠날 때 멈칫하지 않게)
      const hold = (sp.hold ?? 10) + (usePhoto(sp) ? 6 : 0);
      if (!st.manual && st.t > hold) next();
    } else if (st.phase === "outro") {
if (!depotIn) { placeHouse(st.s); st.introYaw += dt * 0.04; aerialRig(rig); }
      else {                                                      // 차고지: 플랫폼이 도착한 속도 그대로 입구로 들어가고, 카메라는 끊기지 않는 한 번의 움직임으로 입구를 거쳐 브릿지 전체가 보이는 자리로 (2026-12-13 사용자: 도착 → 들어감 사이 텀 없이 감사합니다까지)
        const O = st.out ||= (() => { const L = legs[legs.length - 1], v1 = L?.D > 0 && L.T > 0 ? Math.max(4, Math.min(30, L.D < 60 ? L.D / (L.T * 0.8) : L.tab ? L.D / L.tab.n / ((L.tab.t[L.tab.n] - L.tab.t[L.tab.n - 1]) * L.T) : L.D / L.T)) : 8, D = Math.min(depotIn.L, depotIn.sm + 12), TE = Math.max(2.4, Math.min(4.2, D / v1)), acc = 2 * (D - v1 * TE) / (TE * TE);
          const p0 = st.cam.pos.clone(), g0 = st.cam.tgt.clone(), cv = st.camV ? st.camV.clone() : new THREE.Vector3(), p1 = depotIn.back.pos.clone(); wideRig(_w, 0); const p2 = _w.pos.clone(), g2 = _w.tgt.clone(); wideRig(_w, 0.5); const v2 = _w.pos.clone().sub(p2).multiplyScalar(2);
          const TA = TE + 0.4, TB = 4.8;
          return { v1, D, TE, acc, p0, g0, cv: cv.clampLength(0, 30).multiplyScalar(1 / 0.65), p2, g2, v2, TA, TB }; })();
        const herm = (a, va, b, vb, T, u, out) => { const u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2; return out.set(a.x * h0 + va.x * T * h1 + b.x * h2 + vb.x * T * h3, a.y * h0 + va.y * T * h1 + b.y * h2 + vb.y * T * h3, a.z * h0 + va.z * T * h1 + b.z * h2 + vb.z * T * h3); };
        const t = st.t, te = Math.min(t, O.TE), d = Math.min(O.D, O.v1 * te + 0.5 * O.acc * te * te); depotIn.at(d, H); depotIn.dir(d, F); house.position.copy(H); house.rotation.set(0, Math.atan2(-F.z, F.x), 0); house.visible = t < O.TE;
        if (t < O.TA + O.TB) { const T = O.TA + O.TB, u = t / T; herm(O.p0, O.cv, O.p2, O.v2, T, sstep(u) * 0.35 + u * 0.65, rig.pos);   /* 한 번의 곡선 — 처음 속도 = 이동 끝의 카메라 속도, 끝 = 브릿지 전체 */
          const k = sstep(Math.min(1, t / 1.4)); rig.tgt.copy(O.g0).lerp(tmp.copy(t < O.TE ? H : depotIn.mouth).setY((t < O.TE ? H.y : depotIn.mouth.y) - 2), k); if (t >= O.TE) { const u2 = sstep(Math.min(1, (t - O.TE) / (T - O.TE) * 1.1)); rig.tgt.lerp(O.g2, u2); } }
        else { wideRig(_w, t - O.TA - O.TB); rig.pos.copy(_w.pos); rig.tgt.copy(_w.tgt); }
        if (t > O.TA + O.TB * 0.5 && !st.thanks) { st.thanks = true; hud.title(text.outro || { title: text.title, subtitle: "" }); }
        st.blend = null; st.cam.pos.copy(rig.pos); st.cam.tgt.copy(rig.tgt);
      }
    }
    // 섞기 + 부드럽게 따라가기 (프레임 수와 무관한 지수 감쇠)
    let tp = rig.pos, tt = rig.tgt;
    if (st.blend) {
      const B = st.blend; aimOf(rig.pos, rig.tgt, _ar);
      if (!B.a) { B.a = aimOf(B.from.pos, B.from.tgt, {}); B.dy = wrapA(_ar.y - B.a.y); if (!(st.phase === "hold" && usePhoto(stops[st.stop]))) { let dy = Math.abs(B.dy), mx = 4.6;
          if (st.phase === "travel" && legs[st.leg]?.keys) { const L = legs[st.leg], u = Math.min(0.3, 4.5 / L.T), o = { P: new THREE.Vector3(), T: new THREE.Vector3() }; flightAt(L.keys, u, lerp(L.from, L.to, prog(L, u)), o, L.destW); const y1 = Math.atan2(o.T.x - o.P.x, o.T.z - o.P.z); dy = Math.abs(B.dy + wrapA(y1 - _ar.y)); mx = 5.6; }   // 섞는 동안 길 자체도 도는 몫까지
          B.T = Math.max(B.T, Math.min(mx, dy * 57.3 / 40)); } }   // 많이 돌수록 천천히 (사진 겹침은 시간이 정해져 있어 그대로)
      B.dy += wrapA(_ar.y - B.a.y - B.dy); B.t += dt; const k1 = Math.min(1, B.t / B.T), k = B.soft ? k1 * k1 * k1 * (k1 * (k1 * 6 - 15) + 10) : sstep(k1);
      tp = tmp.copy(st.blend.from.pos).lerp(rig.pos, k).clone(); if (!st.blend.soft && (st.phase === "hold" || st.phase === "travel")) tp.y += Math.sin(Math.PI * k) * Math.min(st.blend.arc ? 30 : 16, st.blend.from.pos.distanceTo(rig.pos) * (st.blend.arc || 0.13));
      { const y = B.a.y + B.dy * k, p = lerp(B.a.p, _ar.p, k); tt = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(lerp(B.a.d, _ar.d, k)).add(tp); }   // 시선 = 방향각으로 이음 (보는 점을 이으면 카메라 옆을 지날 때 휙 돌았음 — 2026-12-12)
      if (B.out) { const W = B.out, a = 6.75 * k * (1 - k) * (1 - k), b = 4 * k * (1 - k); tp = tmp.copy(B.from.pos).lerp(rig.pos, k).clone().addScaledVector(W.A, a); tp.y += W.U * b; tt = W.aim.clone().lerp(rig.tgt, sstep(Math.min(1, k * 1.5))); }
      if (k >= 1) st.blend = null;
      st.cam.pos.copy(tp); st.cam.tgt.copy(tt);
    } else if (st.phase === "travel") { st.cam.pos.copy(tp); st.cam.tgt.copy(tt);            // (이미 매끈한 길이라 늦게 따라가지 않음 — 창 안에서 흔들리지 않게)
    } else {
      const a = 1 - Math.exp(-dt * (st.phase === "travel" ? 2.2 : 3.0)), b = 1 - Math.exp(-dt * 4.0);
      st.cam.pos.lerp(tp, a); st.cam.tgt.lerp(tt, b);
    }
    if (!(st.phase === "hold" && (usePhoto(stops[st.stop]) || stops[st.stop].camera?.front)) && st.phase !== "travel" && !(st.phase === "outro" && depotIn)) lift(st.cam.pos, 4);      // (사진 카메라는 길 위 눈높이 그대로)
    if (st.phase === "travel" && photoOK && !silent && st.fly) { const k = st.blend ? sstep(Math.min(1, st.blend.t / st.blend.T)) : 1; st.fov0 ??= camera.fov; fovT = 1; camera.fov = lerp(st.fov0, st.fly.f, k); camera.updateProjectionMatrix(); } else st.fov0 = null;
    if (fovT < 1 && photoOK && !silent) { fovT = Math.min(1, fovT + dt / (st.fovDur || 2.6)); camera.fov = lerp(fovFrom, fovTo, sstep(fovT)); camera.updateProjectionMatrix(); }
    if (dt > 1e-4 && st._pp) (st.camV ||= new THREE.Vector3()).copy(st.cam.pos).sub(st._pp).divideScalar(dt); (st._pp ||= new THREE.Vector3()).copy(st.cam.pos);   // 카메라 속도 (차고지 마지막 움직임이 이어받음)
    camera.position.copy(st.cam.pos); camera.lookAt(st.cam.tgt);
    hud.progress(st.s / path.L, stops, path.L, st.phase === "hold" ? st.stop : -1, st.phase === "travel" ? st.leg : -1);
  }
  function start(i = null) {
    placeHouse(st.s); aerialRig(rig); st.cam.pos.copy(rig.pos); st.cam.tgt.copy(rig.tgt);
    if (i != null) jump(i); else go("intro");
  }
  return { departInside(pose) { const L = legs[st.stop + 1]; if (!L) { st.paused = false; return; } L.T0 ??= L.T; L.inside = true; L.pose = pose || null; if (pose) L.T = IN_T; L.keys = null; L.job = null; L.caps = pose ? IN_CAPS : undefined; st.paused = false; next(); st.blend = null; }, setSilent(v) {   /* 안에서 바로 (예전 보기에서 섞어 오지 않게) */ silent = v; if (v) { H0.card(null); H0.title(null); } }, update, next, prev: prevStop, jump, start, state: st, legs, viewOf, houseEnds, resetEnds(name) { ends = ENDS[name] || null; for (const l of legs) if (l !== legs[st.leg] || st.phase !== "travel") { l.keys = null; l.job = null; } }, planFlight, stopNow: () => stops[st.stop], resetView: (sp) => views.delete(sp), toggleManual() { st.manual = !st.manual; return st.manual; }, togglePause() { st.paused = !st.paused; return st.paused; },
    photoGhost: (on) => PH.ghost(on), prepPhoto: (i) => PH.prep(stops[i]?.photo), softNext(T) { st.soft = T; }, glideFrom(a, T = 5.2) { const b = st.s; if (Math.abs(a - b) > 0.05) { st.glide = { a, b, t: 0, T }; st.s = a; placeHouse(a); } },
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
