// 발표 화면 — 물리 (Rapier 0.21, dimforge, Apache-2.0 — dashboard/vendor/rapier3d-compat/rapier.mjs.js, wasm 을 품은 ES 모듈).
//   걷는 사람 = 캡슐 + 캐릭터 컨트롤러: 계단 · 턱을 저절로 오르고(autostep 0.45m), 비탈에 붙어 내려가고(snap 0.5m),
//   45° 넘는 비탈은 미끄러짐, 벽을 따라 미끄러지듯 걸음.
//   부딪힘 = 지형 높이장(heightfield — 매끈하게 푼 땅) + 마을 · 동 · 브릿지 · 도킹 삼각형(trimesh) + 움직이는 주거동(상자, 운동학 몸체).
//   주거동 위에 서면 그 움직임(이동 · 회전)을 따라 함께 움직임.
import * as THREE from "three";

let RAPIER = null;
export async function loadRapier() {
  if (RAPIER) return RAPIER;
  const m = await import("./vendor/rapier3d-compat/rapier.mjs.js");
  RAPIER = m.default || m;
  await RAPIER.init();
  return RAPIER;
}

const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

export async function createPhysics({ field, rect, onLog = () => {} }) {
  const R = await loadRapier();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const stat = { tris: 0, colliders: 0, ms: 0 };
  let hfCol = null;

  // ── 지형 높이장: rect 를 N×N 칸 (보이는 지형 격자와 같은 1024) ──
  {
    const t0 = performance.now();
    const N = 1024, W = rect.x1 - rect.x0, D = rect.z1 - rect.z0;
    // Rapier 높이장: (nrows+1)×(ncols+1) 높이, 열 우선. 행 = z, 열 = x. 가운데가 원점이고 scale 만큼 펼쳐짐
    const nr = N, nc = N, h = new Float32Array((nr + 1) * (nc + 1));
    for (let c = 0; c <= nc; c++) for (let r = 0; r <= nr; r++) {
      const x = rect.x0 + (c / nc) * W, z = rect.z0 + (r / nr) * D;
      const g = field.at(x, z);
      h[c * (nr + 1) + r] = g == null ? -30 : g;
    }
    const desc = R.ColliderDesc.heightfield(nr, nc, h, { x: W, y: 1, z: D }).setTranslation((rect.x0 + rect.x1) / 2, 0, (rect.z0 + rect.z1) / 2);
    hfCol = world.createCollider(desc);
    stat.colliders++;
    onLog(`물리: 지형 높이장 ${N}² · ${Math.round(performance.now() - t0)}ms`);
  }

  // ── 고정 삼각형 (마을 · 동 · 브릿지 · 도킹) — 몇 개씩 만들고 한 프레임 쉼 ──
  const staticHandles = new Set();
  async function addStatic(meshes, { onProgress } = {}) {
    const t0 = performance.now();
    let i = 0, lastYield = performance.now();
    for (const m of meshes) {
      const g = m.geometry, p = g.attributes.position;
      if (!p || p.count < 3) continue;
      m.updateMatrixWorld();
      const v = new Float32Array(p.count * 3);
      const e = m.matrixWorld.elements, ident = m.matrixWorld.equals(new THREE.Matrix4());
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        if (ident) { v[k * 3] = x; v[k * 3 + 1] = y; v[k * 3 + 2] = z; }
        else { v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      }
      let idx;
      if (g.index) idx = g.index.array instanceof Uint32Array ? g.index.array : new Uint32Array(g.index.array);
      else { idx = new Uint32Array(p.count - (p.count % 3)); for (let k = 0; k < idx.length; k++) idx[k] = k; }
      try {
        const col = world.createCollider(R.ColliderDesc.trimesh(v, idx));
        staticHandles.add(col.handle); (m.userData.colHandles ||= []).push(col.handle);
        stat.tris += idx.length / 3; stat.colliders++;
      } catch (err) { console.warn("[발표] 물리 삼각형 실패", m.name, err); }
      onProgress?.(++i, meshes.length);
      if (performance.now() - lastYield > 40) { await frame(); lastYield = performance.now(); }
    }
    world.step();                                                            // 넓은 단계(broad phase)에 넣기
    stat.ms += performance.now() - t0;
    onLog(`물리: 삼각형 ${stat.colliders}개 · ${(stat.tris / 1e6).toFixed(2)}M · ${Math.round(performance.now() - t0)}ms`);
  }

  // ── 움직이는 주거동: 상자(부위) 묶음 = 운동학 몸체 ──
  const platforms = [];
  function addPlatform(obj, boxes) {
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(obj.position.x, obj.position.y, obj.position.z));
    for (const b of boxes) {
      const d = R.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.cx, b.cy, b.cz);
      world.createCollider(d, body);
    }
    const pf = { obj, body, prev: { p: obj.position.clone(), yaw: obj.rotation.y }, handles: new Set() };
    for (let i = 0; i < body.numColliders(); i++) pf.handles.add(body.collider(i).handle);
    platforms.push(pf);
    return pf;
  }
  const _q = new THREE.Quaternion();
  function syncPlatforms() {
    for (const pf of platforms) {
      pf.prev.p.copy(pf.cur?.p || pf.obj.position); pf.prev.yaw = pf.cur?.yaw ?? pf.obj.rotation.y;
      const o = pf.obj; _q.setFromEuler(o.rotation);
      pf.body.setNextKinematicTranslation({ x: o.position.x, y: o.position.y, z: o.position.z });
      pf.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
      pf.cur = { p: o.position.clone(), yaw: o.rotation.y };
    }
    if (platforms.length) world.step();
  }

  // ── 걷는 사람 ──
  const P = { r: 0.35, h: 1.75 };
  let half = (P.h - 2 * P.r) / 2;
  const capsule = world.createCollider(R.ColliderDesc.capsule(half, P.r).setTranslation(0, -1000, 0));
  const ctl = world.createCharacterController(0.03);
  ctl.enableAutostep(0.45, 0.22, false);
  ctl.enableSnapToGround(0.5);
  ctl.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
  ctl.setMinSlopeSlideAngle((40 * Math.PI) / 180);
  ctl.setSlideEnabled(true);
  ctl.setApplyImpulsesToDynamicBodies(false);
  const foot = new THREE.Vector3();
  function place(x, y, z) { foot.set(x, y, z); capsule.setTranslation({ x, y: y + P.r + half + 0.02, z }); }
  // desired = 이번 프레임 이동(중력 포함). 돌려줌: 실제 이동 · 땅에 닿았는지 · 밟은 주거동
  const _d = { x: 0, y: 0, z: 0 }, idle = { n: 0, x: 0, y: 0, z: 0 };
  function move(dx, dy, dz) {
    // 가만히 서 있을 때는 20장에 한 번만 계산 (2026-12-12 — 가구 속에 놓이면 한 번에 50ms 씩 걸려 서 있기만 해도 15fps 로 떨어졌음)
    { const t = capsule.translation(); if (dx * dx + dz * dz < 1e-8 && dy <= 0 && idle.n > 0 && idle.x === t.x && idle.y === t.y && idle.z === t.z) { idle.n--; return { dx: 0, dy: 0, dz: 0, grounded: true, on: null }; } }
    _d.x = dx; _d.y = dy; _d.z = dz;
    ctl.computeColliderMovement(capsule, _d, R.QueryFilterFlags.EXCLUDE_SENSORS);
    const m = ctl.computedMovement();
    const t = capsule.translation();
    capsule.setTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    foot.set(t.x + m.x, t.y + m.y - P.r - half - 0.02, t.z + m.z);
    let on = null;
    for (let i = 0; i < ctl.numComputedCollisions(); i++) {
      const c = ctl.computedCollision(i); if (!c) continue;
      const h = c.collider?.handle; if (h == null || c.normal1.y < 0.5) continue;
      for (const pf of platforms) if (pf.handles.has(h)) on = pf;
    }
    const gr = ctl.computedGrounded(); if (gr && !on && dx * dx + dz * dz < 1e-8 && Math.abs(m.x) + Math.abs(m.y) + Math.abs(m.z) < 0.002) { const q = capsule.translation(); idle.n = 20; idle.x = q.x; idle.y = q.y; idle.z = q.z; } else idle.n = 0;
    return { dx: m.x, dy: m.y, dz: m.z, grounded: gr, on };
  }
  // 주거동에 서 있으면 그 이동 · 회전만큼 사람도 (발 위치 기준)
  const _v = new THREE.Vector3();
  function carry(pf) {
    if (!pf?.cur) return null;
    const dyaw = pf.cur.yaw - pf.prev.yaw;
    _v.copy(foot).sub(pf.prev.p).applyAxisAngle(new THREE.Vector3(0, 1, 0), dyaw).add(pf.cur.p);
    const d = _v.clone().sub(foot);
    place(_v.x, _v.y, _v.z);
    return { d, dyaw };
  }
  const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  function floorBelow(x, y, z, maxDrop = 60) {
    ray.origin = { x, y: y + 0.6, z };
    const hit = world.castRay(ray, maxDrop + 0.6, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, capsule);
    return hit ? y + 0.6 - (hit.timeOfImpact ?? hit.toi) : null;
  }
  // 아무 방향 광선 — 맞은 거리(m) 또는 null (진열대 · 사람을 놓을 자리가 기둥 · 벽에 걸리는지, 차가 브릿지에 걸리는지)
  const hray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  function rayHit(ox, oy, oz, dx, dy, dz, maxD) {
    hray.origin = { x: ox, y: oy, z: oz }; hray.dir = { x: dx, y: dy, z: dz };
    const hit = world.castRay(hray, maxD, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, capsule);
    return hit ? (hit.timeOfImpact ?? hit.toi) : null;
  }
  // 서 있는 몸(원기둥 꼴)이 무엇에 걸리나 — 발 높이 y, 반지름 r, y + a ~ y + b 높이 (사람 · 차 자리 검사)
  const capS = new Map(), q0 = { x: 0, y: 0, z: 0, w: 1 };
  function overlap(x, y, z, r, a = 0.45, b = 1.6) { const h = Math.max(0.01, (b - a) / 2 - r), k = r.toFixed(3) + "," + h.toFixed(3); let s = capS.get(k); if (!s) capS.set(k, (s = new R.Capsule(h, r))); return world.intersectionWithShape({ x, y: y + (a + b) / 2, z }, q0, s, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, capsule) != null; }
  // 높이장이 지형과 같은지 몇 점 확인 (방향 · 순서를 잘못 넣었으면 알 수 있게)
  function selfCheck() {
    let worst = 0;
    for (const [fx, fz] of [[0.31, 0.27], [0.62, 0.41], [0.47, 0.73], [0.18, 0.66]]) {
      const x = rect.x0 + fx * (rect.x1 - rect.x0), z = rect.z0 + fz * (rect.z1 - rect.z0);
      const g = field.at(x, z); if (g == null) continue;
      ray.origin = { x, y: g + 50, z };
      const hit = world.castRay(ray, 200, true, undefined, undefined, capsule);
      if (hit) worst = Math.max(worst, Math.abs(g + 50 - (hit.timeOfImpact ?? hit.toi) - g));
    }
    return worst;
  }
  // 동 내부 체험 (interior.js, 2026-11-29 26차): 그 동 바깥 덩어리의 부딪힘을 끄고 내부 모형으로 · 지하층이 있는 동 안에서는 지형 높이장도 끔
  //   (켜고 끈 것은 world.step() 을 한 번 해야 장면 질의 · 캐릭터 컨트롤러에 반영됨 — 안 하면 꺼진 부딪힘이 계속 막음)
  function setStaticEnabled(meshes, on) { let n = 0; for (const m of meshes) for (const h of m.userData.colHandles || []) { const c = world.getCollider(h); if (c && c.isEnabled() !== on) { c.setEnabled(on); n++; } } if (n) world.step(); }
  function removeStatic(meshes) { let n = 0; for (const m of meshes) { for (const h of m.userData.colHandles || []) { const c = world.getCollider(h); if (c) { world.removeCollider(c, false); staticHandles.delete(h); n++; } } m.userData.colHandles = []; } if (n) world.step(); }
  let stepH = 0.45;
  function setBody(r, h = P.h) { if (Math.abs(r - P.r) < 1e-3 && Math.abs(h - P.h) < 1e-3) return; const f = [foot.x, foot.y, foot.z]; P.r = r; P.h = h; half = (h - 2 * r) / 2; capsule.setRadius(r); capsule.setHalfHeight(half); place(...f); }   // 걷는 몸 (동 안 = 굵기 0.24 · 키 1.6 — 폭 0.8m 계단 난간 사이 · B동 2층 띠 밑처럼 낮은 천장)
  function setAutostep(h) { if (Math.abs(h - stepH) > 1e-3) { stepH = h; ctl.enableAutostep(h, 0.22, false); } }   // 동 안: 1층 바닥이 땅보다 0.5 ~ 0.6m 높은 출입구 턱도 오름
  function setTerrainEnabled(on) { if (hfCol && hfCol.isEnabled() !== on) { hfCol.setEnabled(on); world.step(); } }
  world.step();
  return { R, world, stat, addStatic, setStaticEnabled, removeStatic, setTerrainEnabled, setAutostep, setBody, addPlatform, syncPlatforms, place, move, carry, floorBelow, rayHit, overlap, selfCheck, foot, P, platforms };
}
