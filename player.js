// 발표 화면 — 걸어서 둘러보기 (1인칭).
//   마우스 = 둘러보기(화면을 누르면 포인터 잠금, Esc 풀기) · WASD 걷기 · Shift 뛰기 · Space 뛰어오르기 · V 날기(드론, Q/E 내리고 오름)
//   부딪힘 = 캡슐(반지름 0.35 · 키 1.75) ↔ 건물 · 동 모델 · 브릿지 · 도킹 (three-mesh-bvh, gkjohnson, MIT — shapecast 로 삼각형 최근점,
//            three-mesh-bvh 예제 characterMovement 와 같은 방법) + 지형 높이(매끈하게 푼 높이 배열 — 빠름).
//   깊은 물(0.8m 넘게)로는 못 들어감. 브릿지 데크 · 계단 · 광장도 밟고 다님.
import * as THREE from "three";
import { MeshBVH, CENTER } from "three-mesh-bvh";

export function buildColliders(meshes, onProgress) {
  const out = [];
  let i = 0;
  for (const m of meshes) {
    const g = m.geometry;
    if (!g.boundsTree) g.boundsTree = new MeshBVH(g, { strategy: CENTER, maxLeafTris: 12 });
    if (!g.boundingBox) g.computeBoundingBox();
    m.userData.__colG = g; out.push(m); onProgress?.(++i, meshes.length);
  }
  return out;
}

// physics(있으면) = physics.js 의 Rapier 캐릭터 컨트롤러 — 계단 · 턱 자동으로 오르기 · 비탈에 붙기 · 벽 따라 미끄러지기. 없으면 아래 BVH 방식.
export function createPlayer({ camera, dom, colliders, groundAt, sea, onLock, physics = null }) {
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: false, fly: false, r: 0.35, h: 1.75, eye: 1.62, active: false, locked: false };
  const keys = new Set();
  const seg = new THREE.Line3(), box = new THREE.Box3(), tp = new THREE.Vector3(), cp = new THREE.Vector3(), dlt = new THREE.Vector3();
  window.addEventListener("keydown", (e) => { if (!P.active) return; keys.add(e.code); if (e.code === "Space" && P.onGround && !P.fly) { P.vel.y = 5.2; P.onGround = false; } if (e.code === "KeyV") P.fly = !P.fly; });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());
  dom.addEventListener("click", () => { if (P.active && !P.locked) { try { dom.requestPointerLock?.()?.catch?.(() => {}); } catch { /* 헤드리스 */ } } });
  document.addEventListener("pointerlockchange", () => { P.locked = document.pointerLockElement === dom; onLock?.(P.locked); });
  document.addEventListener("mousemove", (e) => {
    if (!P.active || !P.locked) return;
    P.yaw -= e.movementX * 0.0022; P.pitch = THREE.MathUtils.clamp(P.pitch - e.movementY * 0.0022, -1.45, 1.45);
  });
  // 끌기로도 둘러보기 (포인터 잠금이 안 되는 화면 · 원격)
  let drag = null;
  dom.addEventListener("pointerdown", (e) => { if (P.active && !P.locked && e.button === 2) drag = [e.clientX, e.clientY]; });
  window.addEventListener("pointermove", (e) => { if (!drag) return; P.yaw -= (e.clientX - drag[0]) * 0.004; P.pitch = THREE.MathUtils.clamp(P.pitch - (e.clientY - drag[1]) * 0.004, -1.45, 1.45); drag = [e.clientX, e.clientY]; });
  window.addEventListener("pointerup", () => { drag = null; });
  dom.addEventListener("contextmenu", (e) => e.preventDefault());

  function collide() {
    seg.start.set(P.pos.x, P.pos.y + P.r, P.pos.z); seg.end.set(P.pos.x, P.pos.y + P.h - P.r, P.pos.z);
    const s0 = seg.start.clone();
    box.makeEmpty(); box.expandByPoint(seg.start); box.expandByPoint(seg.end); box.min.addScalar(-P.r); box.max.addScalar(P.r);
    for (const m of colliders) {
      if (m.userData.__off || (!m.visible && !m.userData.collideHidden)) continue;
      if (!m.geometry.boundingBox.intersectsBox(box)) continue;
      (m.userData.__colG || m.geometry).boundsTree.shapecast({
        intersectsBounds: (b) => b.intersectsBox(box),
        intersectsTriangle: (tri) => {
          const d = tri.closestPointToSegment(seg, tp, cp);
          if (d < P.r) {
            const depth = P.r - d; const dir = cp.sub(tp); const l = dir.length();
            if (l < 1e-6) return;
            dir.multiplyScalar(1 / l);
            seg.start.addScaledVector(dir, depth); seg.end.addScaledVector(dir, depth);
            box.makeEmpty(); box.expandByPoint(seg.start); box.expandByPoint(seg.end); box.min.addScalar(-P.r); box.max.addScalar(P.r);
          }
        },
      });
    }
    dlt.subVectors(seg.start, s0);
    P.pos.add(dlt);
    return dlt;
  }
  // 발밑 높이: 지형 + (브릿지 데크 등 — 아래로 광선)
  const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
  function floorBelow(x, y, z, maxDrop = 60) {
    if (physics) { const f = physics.floorBelow(x, y, z, maxDrop); const g = groundAt(x, z) ?? -1e6; return Math.max(f ?? -1e6, g <= y + 0.6 ? g : -1e6); }
    let best = groundAt(x, z) ?? -1e6;
    ray.set(new THREE.Vector3(x, y + 0.6, z), new THREE.Vector3(0, -1, 0)); ray.far = maxDrop;
    for (const m of colliders) {
      if (m.userData.__off) continue; const bb = m.geometry.boundingBox;
      if (x < bb.min.x - 1 || x > bb.max.x + 1 || z < bb.min.z - 1 || z > bb.max.z + 1 || y + 0.6 < bb.min.y) continue;
      const hit = (m.userData.__colG || m.geometry).boundsTree.raycastFirst(ray.ray, THREE.DoubleSide);
      if (hit && hit.distance <= ray.far && hit.point.y > best) best = hit.point.y;
    }
    return best;
  }
  // 몸이 끼었으면 2.4m 안에서 바닥이 같고 비어 있으며, 벽 너머가 아닌 자리로 옮김 (placeAt · 걷다가 끼었을 때 — 2026-12-09 F동 · 12-10 D동 7층 문간)
  function unstick(x, z, f0, pad = 0.02) {
    const r = (physics.P?.r ?? 0.3) + pad, hb = (physics.P?.h ?? 1.75) - 0.03, hit = (qx, fy, qz) => physics.overlap(qx, fy, qz, r, 0.06, hb);
    if (!hit(x, f0, z)) return false;
    for (let d = 0.2; d <= 3.0; d += 0.2) for (let a = 0; a < 16; a++) { const qx = x + Math.cos(a * 0.3927) * d, qz = z + Math.sin(a * 0.3927) * d, fy = floorBelow(qx, f0 + 0.9, qz, 2.5); if (fy == null || Math.abs(fy - (f0 - 0.05)) > 0.6) continue;
      { const dx = qx - x, dz = qz - z, L = Math.hypot(dx, dz) || 1, blk = (yy) => { const h = physics.rayHit?.(x + dx / L * 0.3, yy, z + dz / L * 0.3, dx / L, 0, dz / L, Math.max(0.01, L - 0.3)); return h != null && h < L - 0.35; };   /* (끼인 벽 속에서 쏘면 바로 맞아 모든 자리를 버렸음 — 0.3m 앞에서 쏨, H동 도킹 로비 2026-12-10) */ if (blk(f0 + 0.5) || blk(f0 + 1.2)) continue; }   /* 벽 너머 자리는 안 고름 */
      if (!hit(qx, fy + 0.05, qz)) { P.pos.set(qx, fy + 0.05, qz); physics.place(P.pos.x, P.pos.y, P.pos.z); return true; } }
    return false;
  }
  function placeAt(x, z, yHint = null, yaw = P.yaw) {
    const y = yHint ?? 400;
    P.pos.set(x, floorBelow(x, y, z, 800) + 0.05, z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = -0.05; P.onGround = true; P.swim = false;
    // (2026-12-09: F동 도킹 문 앞에 놓으면 몸이 난간 · 문틀에 끼어 못 움직였음) — 끼었으면 2m 안에서 바닥이 같고 빈 자리로 옮김
    if (physics?.overlap) unstick(x, z, P.pos.y, 0.02);
    physics?.place(P.pos.x, P.pos.y, P.pos.z);
  }
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3();
  function update(dt) {
    if (!P.active) return;
    dt = Math.min(dt, 0.05);
    fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); right.set(-fwd.z, 0, fwd.x);
    wish.set(0, 0, 0);
    if (keys.has("KeyW") || keys.has("ArrowUp")) wish.add(fwd);
    if (keys.has("KeyS") || keys.has("ArrowDown")) wish.sub(fwd);
    if (keys.has("KeyD")) wish.add(right);
    if (keys.has("KeyA")) wish.sub(right);
    if (wish.lengthSq() > 0) wish.normalize();
    const run = keys.has("ShiftLeft") || keys.has("ShiftRight");
    if (P.fly) {
      const sp = (run ? 70 : 22) * (window.__MOBILE ? (window.__mspd ?? 0.5) : 1);
      const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, "YXZ"));
      const mv = new THREE.Vector3();
      if (keys.has("KeyW")) mv.add(look); if (keys.has("KeyS")) mv.sub(look);
      if (keys.has("KeyD")) mv.add(right); if (keys.has("KeyA")) mv.sub(right);
      if (keys.has("KeyE")) mv.y += 1; if (keys.has("KeyQ")) mv.y -= 1;
      P.pos.addScaledVector(mv, sp * dt);
      const g = groundAt(P.pos.x, P.pos.z) ?? -1e6; if (P.pos.y < g + 0.5) P.pos.y = g + 0.5;
      P.vel.set(0, 0, 0);
      physics?.place(P.pos.x, P.pos.y, P.pos.z);
    } else if (P.swim) {
      // 헤엄 (tidewater 처럼): 수면에 떠서 나아감 · C = 잠수 · Space = 떠오름, 물속에서는 보는 방향으로. 얕아지면 다시 걷기
      const sp = (run ? 3.4 : 1.7) * (window.__MOBILE ? (window.__mspd ?? 0.5) : 1), deepNow = P.pos.y < sea - 2.0;
      const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, "YXZ"));
      const mv = new THREE.Vector3();
      if (keys.has("KeyW") || keys.has("ArrowUp")) mv.add(deepNow ? look : fwd);
      if (keys.has("KeyS") || keys.has("ArrowDown")) mv.sub(deepNow ? look : fwd);
      if (keys.has("KeyD")) mv.add(right); if (keys.has("KeyA")) mv.sub(right);
      if (keys.has("Space")) mv.y += 1; if (keys.has("KeyC")) mv.y -= 1;
      if (mv.lengthSq() > 1) mv.normalize();
      P.vel.lerp(mv.multiplyScalar(sp), Math.min(1, 2.5 * dt));
      if (!keys.has("KeyC") && P.pos.y > sea - 3.0) P.vel.y += ((sea - 1.45) - P.pos.y) * 4.0 * dt;      // 부력: 수면으로
      const ox = P.pos.x, oz = P.pos.z;
      P.pos.addScaledVector(P.vel, dt);
      const g = groundAt(P.pos.x, P.pos.z);
      if (g == null) { P.pos.x = ox; P.pos.z = oz; }
      const gg = groundAt(P.pos.x, P.pos.z) ?? sea - 40;
      P.pos.y = Math.min(Math.max(P.pos.y, gg + 0.15), sea - 1.3);
      P.onGround = false;
      if (gg > sea - 0.9 && P.pos.y <= gg + 0.6) { P.swim = false; P.pos.y = Math.max(gg, P.pos.y); P.vel.set(0, 0, 0); P.onGround = true; }   // 물가에 닿으면 다시 걷기
      physics?.place(P.pos.x, P.pos.y, P.pos.z);
    } else if (physics) {
      // Rapier: 이번 프레임 이동(중력 포함)을 넘기면 컨트롤러가 계단 · 비탈 · 벽을 처리해 고친 이동을 돌려줌
      const sp = (run ? 9 : 4.3) * (window.__MOBILE ? (window.__mspd ?? 0.5) : 1), acc = P.onGround ? 14 : 3;
      P.vel.x += (wish.x * sp - P.vel.x) * Math.min(1, acc * dt);
      P.vel.z += (wish.z * sp - P.vel.z) * Math.min(1, acc * dt);
      P.vel.y = P.onGround && P.vel.y <= 0 ? -1.5 : P.vel.y - 22 * dt;
      let dx = P.vel.x * dt, dz = P.vel.z * dt;
      const g = groundAt(P.pos.x + dx, P.pos.z + dz);
      if (g == null) { dx = 0; dz = 0; P.vel.x = 0; P.vel.z = 0; }                          // 사이트 밖은 못 감
      else if (g < sea - 1.1 && P.pos.y < sea + 0.6) { P.swim = true; P.vel.set(dx / Math.max(dt, 1e-3), 0, dz / Math.max(dt, 1e-3)); }   // 깊은 물 = 헤엄
      if (P.onGround && (dx || dz) && physics.rayHit) { const L = Math.hypot(dx, dz), ax = P.pos.x + dx / L * 0.35 + dx, az = P.pos.z + dz / L * 0.35 + dz, h = physics.rayHit(ax, P.pos.y + 0.45, az, 0, -1, 0, 3.05);
        if (h == null) { const g2 = groundAt(ax, az); if (g2 == null || P.pos.y - g2 > 2.6) { dx = 0; dz = 0; P.vel.x = 0; P.vel.z = 0; } } }   // 옥상 · 데크 가장자리에서 떨어지지 않게 — 발 앞 2.6m 안에 바닥이 없으면 멈춤 (I동 옥상 길 끝에서 15m 떨어졌음, 2026-12-10)
      const dy = P.vel.y * dt;
      const r = physics.move(dx, dy, dz);
      P.pos.copy(physics.foot);
      if (wish.lengthSq() > 0 && Math.hypot(r.dx, r.dz) < 0.002) { P.stuckT = (P.stuckT || 0) + dt; if (P.stuckT > 0.6) { P.stuckT = 0; if (physics.overlap && unstick(P.pos.x, P.pos.z, P.pos.y, -0.03)) P.vel.set(0, 0, 0); } } else P.stuckT = 0;   // 걷는데 0.6초 넘게 그 자리 = 끼었는지 보고 빼냄
      P.onGround = r.grounded;
      if (r.grounded && P.vel.y < 0) P.vel.y = 0;
      if (dy > 0 && r.dy < dy * 0.5) P.vel.y = 0;                                   // 머리 위가 막힘
      const climbing = r.grounded && r.dy > 0.12 * Math.hypot(r.dx, r.dz) && Math.hypot(r.dx, r.dz) > 1e-4;   // 비탈 · 계단을 오르는 중 = 벽에 막힌 것이 아님 (35° 안팎에서 수평 이동이 절반 밑이라 속도가 0 으로 죽어 계단을 못 올랐음 — 2026-12-08)
      if (!climbing && dt > 0 && Math.abs(dx) + Math.abs(dz) > 1e-5) {                            // 벽에 막힌 만큼 속도도 줄임 (미끄러짐은 남김)
        const kx = r.dx / dx, kz = r.dz / dz;
        if (Number.isFinite(kx) && kx < 0.5) P.vel.x *= Math.max(0, kx);
        if (Number.isFinite(kz) && kz < 0.5) P.vel.z *= Math.max(0, kz);
      }
    } else {
      const sp = (run ? 9 : 4.3) * (window.__MOBILE ? (window.__mspd ?? 0.5) : 1), acc = P.onGround ? 14 : 3;
      P.vel.x += (wish.x * sp - P.vel.x) * Math.min(1, acc * dt);
      P.vel.z += (wish.z * sp - P.vel.z) * Math.min(1, acc * dt);
      P.vel.y -= 22 * dt;
      const steps = Math.max(1, Math.ceil(P.vel.length() * dt / 0.18));
      const h = dt / steps;
      P.onGround = false;
      for (let i = 0; i < steps; i++) {
        const ox = P.pos.x, oz = P.pos.z;
        P.pos.addScaledVector(P.vel, h);
        // 깊은 물은 못 들어감
        const g = groundAt(P.pos.x, P.pos.z);
        if (g == null || g < sea - 0.8) { P.pos.x = ox; P.pos.z = oz; }
        const gg = groundAt(P.pos.x, P.pos.z) ?? P.pos.y;
        if (P.pos.y < gg) { P.pos.y = gg; if (P.vel.y < 0) P.vel.y = 0; P.onGround = true; }
        const d = collide();
        if (d.y > Math.abs(d.length()) * 0.4) { P.onGround = true; if (P.vel.y < 0) P.vel.y = 0; }
        else if (d.lengthSq() > 1e-8) { const n = d.clone().normalize(); const vn = P.vel.dot(n); if (vn < 0) P.vel.addScaledVector(n, -vn); }
      }
      // 내려가는 계단 · 비탈: 발밑 0.45m 안이면 붙음
      if (!physics && !P.onGround && P.vel.y <= 0) {
        const f = floorBelow(P.pos.x, P.pos.y, P.pos.z, 0.6);
        if (P.pos.y - f < 0.45 && P.pos.y - f > -0.05) { P.pos.y = f; P.vel.y = 0; P.onGround = true; }
      }
    }
    camera.position.set(P.pos.x, P.pos.y + P.eye + (P.onGround && wish.lengthSq() > 0 ? Math.sin(performance.now() * 0.011) * 0.025 : 0) + (P.swim ? Math.sin(performance.now() * 0.0022) * 0.06 : 0), P.pos.z);
    camera.rotation.set(P.pitch, P.yaw, 0, "YXZ");
  }
  // 카메라 자리 그대로 걷기 시작 (시작 투시도에서)
  function fromCamera(cam) {
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, "YXZ");
    placeAt(cam.position.x, cam.position.z, cam.position.y + 0.5, e.y);
    P.pitch = THREE.MathUtils.clamp(e.x, -1.2, 1.2);
  }
  return { state: P, update, placeAt, floorBelow, fromCamera, physics, setActive(v) { P.active = v; keys.clear(); if (!v && document.pointerLockElement === dom) document.exitPointerLock(); },
    keys, look: () => ({ yaw: P.yaw, pitch: P.pitch }) };
}
