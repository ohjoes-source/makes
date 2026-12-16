// 발표 화면 — 브릿지 코어 엘리베이터: **브릿지의 둥근 코어(원통) 안**이 승강로 — 따로 옆에 세우지 않음.
// 코어 원통에는 모델에서 이미 문 자리가 뚫려 있음 (link_bridge/geom.py: 폭 = 둘레의 6/32 ≈ 1.3m · 높이 2.1m,
//   걷는 면에서는 틈(브릿지 가운데) 쪽 · 땅에서는 바깥쪽). 그 두 문 자리에 스테인리스 미닫이 문 · 문틀 · 층 표시등 · 호출 버튼을 달고,
//   원통 안에 둥근 승강기(바닥 · 불 켜진 천장 · 안벽 · 손잡이)를 넣음. 걷기에서 문 앞 E = 땅 ↔ 브릿지 걷는 길 (앞문으로 타서 맞은편 문으로 내림).
// 바다 위 코어(땅이 해수면 아래) · 걷는 면이 땅에서 2.6m 안 되는 낮은 자리는 엘리베이터 없음.
// 코어 자리 = 브릿지 화면 캐시의 columns [x, y(북), 밑, 위, 반지름] (발표 서버 manifest 의 bridges[].cores).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const DOOR_A = Math.PI * 6 / 32;          // 문 자리 반각 (33.75°)
const DOOR_H = 2.1;

export function createElevators({ scene, man, field, phys, sea, sound = null }) {
  const shafts = [];
  for (const b of man.bridges || []) {
    const cl = b.centerline; if (!cl || !b.cores) continue;
    const C = cl.map(([x, y, z]) => new THREE.Vector3(x, z, -y));
    for (const [cx, cy, , top, r] of b.cores) {
      const x = cx, z = -cy;
      let bi = 0, bd = 1e9; for (let i = 0; i < C.length; i++) { const d = (C[i].x - x) ** 2 + (C[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
      const out = new THREE.Vector3(x - C[bi].x, 0, z - C[bi].z); if (out.lengthSq() < 0.01) continue; out.normalize();
      const deck = C[bi].y;
      const g = field.at(x + out.x * (r + 0.4), z + out.z * (r + 0.4));          // 바깥쪽 문 앞 땅
      if (g == null || g < sea + 0.6) continue;
      const walk = phys ? phys.floorBelow(x - out.x * (r + 0.7), deck + 4.2, z - out.z * (r + 0.7), 4.5) : deck + 2.4;   // 안쪽 문 앞 걷는 면
      if (walk == null || walk < deck + 0.5 || walk - g < DOOR_H + 0.5 || walk + DOOR_H > top + 0.4) continue;
      shafts.push({ x, z, g, walk, top, out, r, cab: g, phase: Math.random() * 40, period: 34 + Math.random() * 16, riding: false, doorG: 0, doorW: 0 });
    }
  }
  const N = shafts.length;
  const group = new THREE.Group(); group.name = "엘리베이터"; scene.add(group);
  if (!N) return { group, shafts, near: () => null, update() {}, rideUpdate: () => true, cancel() {}, riding: () => false };

  // ── 재질 ──
  const steel = new THREE.MeshStandardMaterial({ color: 0xb4b8ba, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.2 });       // 헤어라인 스테인리스 (문 · 문틀)
  const steelD = steel.clone(); steelD.side = THREE.DoubleSide;
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.45, metalness: 0.7 });
  const lining = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });      // 승강기 안벽 (밝은 패널)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.8, metalness: 0.1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff6e6, emissive: new THREE.Color(1.0, 0.9, 0.74), emissiveIntensity: 2.6, roughness: 0.6, side: THREE.DoubleSide });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x10202a, emissive: new THREE.Color(0.25, 0.85, 1.0), emissiveIntensity: 2.2 });   // 층 표시등 · 호출 버튼

  // ── 모양 (반지름 1 기준 — 인스턴스 행렬로 x · z 를 코어 반지름만큼 늘림, +z = 바깥쪽 문) ──
  const arc = (a0, a1, y0, y1, rr, seg = 14) => {             // 원통 벽 한 조각 (안쪽을 보는 면 · 양면 재질)
    const pos = [], idx = [];
    for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg, sx = Math.sin(a) * rr, cz = Math.cos(a) * rr; pos.push(sx, y0, cz, sx, y1, cz); }
    for (let i = 0; i < seg; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g2.setIndex(idx); g2.computeVertexNormals(); return g2.toNonIndexed();
  };
  const strip = (g2) => { const o = g2.index ? g2.toNonIndexed() : g2; o.deleteAttribute("uv"); return o; };
  const disc = (rr, y, t) => strip(new THREE.CylinderGeometry(rr, rr, t, 28).translate(0, y, 0));
  const CAB_H = 2.3, RI = 0.93;                                // 승강기 안 높이 · 안벽 반지름 (코어 반지름의 93%)
  // 안벽: 두 문 자리(±z)를 뺀 양옆 두 조각 + 허리 손잡이 + 걸레받이 띠
  const wallG = mergeGeometries([arc(DOOR_A + 0.06, Math.PI - DOOR_A - 0.06, 0.02, CAB_H, RI), arc(Math.PI + DOOR_A + 0.06, Math.PI * 2 - DOOR_A - 0.06, 0.02, CAB_H, RI)]);
  const railG = mergeGeometries([arc(DOOR_A + 0.16, Math.PI - DOOR_A - 0.16, 0.9, 0.96, RI - 0.05, 10), arc(Math.PI + DOOR_A + 0.16, Math.PI * 2 - DOOR_A - 0.16, 0.9, 0.96, RI - 0.05, 10),
    arc(DOOR_A + 0.06, Math.PI - DOOR_A - 0.06, 0.02, 0.14, RI - 0.01, 10), arc(Math.PI + DOOR_A + 0.06, Math.PI * 2 - DOOR_A - 0.06, 0.02, 0.14, RI - 0.01, 10)]);
  // 승강기 문 (안쪽 문 — 승강기와 같이 오르내림, 앞 · 뒤 두 쌍): 닫혀 있으면 코어 맨벽이 안 보임
  const cabLeafG = mergeGeometries([arc(0.004, DOOR_A + 0.075, 0.02, CAB_H, 0.925, 6), arc(0.004, 0.02, 0.02, CAB_H, 0.915, 1)]);
  const cabFloorG = disc(0.97, -0.03, 0.08), cabCeilG = disc(0.97, CAB_H + 0.04, 0.08), cabLightG = disc(0.62, CAB_H - 0.01, 0.02);
  const box = (w, h, d, x, y, z) => strip(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  // 문 (한 짝 = 문 폭의 절반) · 문틀 — 실제 치수 (m), 문 자리의 현(弦) 평면에 놓음
  // 문짝: 원통을 따라 휜 판 (반지름의 97%) — 열리면 코어 축을 돌아 콘크리트 벽 안쪽으로 숨음 (평평한 미닫이는 둥근 벽 밖으로 튀어나옴)
  const leafG = mergeGeometries([arc(0.006, DOOR_A, 0.02, DOOR_H, 0.972, 6), arc(0.006, 0.03, 0.02, DOOR_H, 0.962, 1)]);
  const frameG = (w) => mergeGeometries([box(0.07, DOOR_H + 0.06, 0.16, -w / 2 - 0.02, (DOOR_H + 0.06) / 2, 0.02), box(0.07, DOOR_H + 0.06, 0.16, w / 2 + 0.02, (DOOR_H + 0.06) / 2, 0.02), box(w + 0.11, 0.2, 0.16, 0, DOOR_H + 0.1, 0.02), box(w + 0.04, 0.03, 0.2, 0, 0.012, 0.02)]);
  const lampG = (w) => mergeGeometries([box(0.3, 0.07, 0.02, 0, DOOR_H + 0.1, 0.105), box(0.045, 0.045, 0.02, w / 2 + 0.3, 1.12, 0.0), box(0.045, 0.045, 0.02, w / 2 + 0.3, 1.02, 0.0)]);   // 층 표시등 + 호출 버튼 둘
  const plateG = (w) => box(0.11, 0.3, 0.015, w / 2 + 0.3, 1.07, -0.012);

  // 반지름이 같은 코어끼리 한 인스턴스 메시
  const byR = new Map(); shafts.forEach((s, i) => { const k = s.r.toFixed(2); if (!byR.has(k)) byR.set(k, []); byR.get(k).push(i); });
  const im = (geo, mat, n, cast = false) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m; };
  const M = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), QB = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI);
  const sets = [];
  for (const [k, list] of byR) {
    const r = +k, w = 2 * r * Math.sin(DOOR_A) - 0.06, n = list.length;                 // 문 폭 = 뚫린 자리의 현 길이 (조금 안쪽)
    const set = { r, w, list, cab: [im(wallG, lining, n), im(railG, steel, n), im(cabFloorG, floorMat, n), im(cabCeilG, dark, n), im(cabLightG, lightMat, n)],
      cleaf: im(cabLeafG, steelD, n * 4), leaf: im(leafG, steelD, n * 4, true), frame: im(frameG(w), steel, n * 2, true), lamp: im(lampG(w), lampMat, n * 2), plate: im(plateG(w), dark, n * 2) };
    sets.push(set);
    list.forEach((si, j) => { const s = shafts[si]; s.set = set; s.j = j; });
  }
  const blockers = [];
  shafts.forEach((s) => {
    s.yaw = Math.atan2(s.out.x, s.out.z); s.q = new THREE.Quaternion().setFromAxisAngle(Y, s.yaw);     // 승강기 +z = 바깥쪽
    const chord = s.r * Math.cos(DOOR_A) - 0.02;                                                         // 문 평면까지 (가운데에서)
    // 문 0 = 땅 (바깥쪽) · 문 1 = 걷는 면 (틈 쪽)
    for (const [k, y, sign] of [[0, s.g, 1], [1, s.walk, -1]]) {
      const n = s.out.clone().multiplyScalar(sign), p = new THREE.Vector3(s.x + n.x * chord, y, s.z + n.z * chord);
      const qq = s.q.clone(); if (sign < 0) qq.multiply(QB);
      s["face" + k] = { p, q: qq, n, edge: new THREE.Vector3(s.x + n.x * s.r, y, s.z + n.z * s.r) };
      M.compose(p, qq, S.set(1, 1, 1));
      s.set.frame.setMatrixAt(s.j * 2 + k, M); s.set.lamp.setMatrixAt(s.j * 2 + k, M); s.set.plate.setMatrixAt(s.j * 2 + k, M);
      // 닫힌 문은 지나갈 수 없음 (걷는 면 쪽은 문 너머가 빈 승강로 — 떨어지지 않게)
      const bm = new THREE.Mesh(new THREE.BoxGeometry(s.set.w + 0.2, DOOR_H + 0.2, 0.14)); bm.position.copy(p).y += DOOR_H / 2; bm.quaternion.copy(qq); bm.updateMatrixWorld(true); blockers.push(bm);
    }
  });
  if (phys?.addStatic) { try { phys.addStatic(blockers); } catch { /* 물리 없이도 그림은 그대로 */ } }

  function placeDoors(s) {
    for (const k of [0, 1]) {
      const fc = s["face" + k], open = k === 0 ? s.doorG : s.doorW;
      for (const lr of [-1, 1]) {                                          // 가운데에서 양옆으로, 코어 축을 돌아 열림
        Q.setFromAxisAngle(Y, lr > 0 ? open * DOOR_A * 0.97 : -DOOR_A - open * DOOR_A * 0.97).premultiply(fc.q);
        M.compose(V.set(s.x, fc.p.y, s.z), Q, S.set(s.r, 1, s.r));
        s.set.leaf.setMatrixAt(s.j * 4 + k * 2 + (lr > 0 ? 1 : 0), M);
      }
    }
  }
  function placeCab(s) {
    M.compose(V.set(s.x, s.cab, s.z), s.q, S.set(s.r, 1, s.r)); for (const m of s.set.cab) m.setMatrixAt(s.j, M);
    for (const k of [0, 1]) {                                              // 승강기 문: 앞(바깥쪽 · 땅 층에서 열림) · 뒤(틈 쪽 · 걷는 면에서 열림)
      const open = k === 0 ? s.doorG : s.doorW, A2 = DOOR_A + 0.075;
      for (const lr of [-1, 1]) {
        Q.setFromAxisAngle(Y, (k ? Math.PI : 0) + (lr > 0 ? open * A2 * 0.97 : -A2 - open * A2 * 0.97)).premultiply(s.q);
        M.compose(V.set(s.x, s.cab, s.z), Q, S.set(s.r, 1, s.r));
        s.set.cleaf.setMatrixAt(s.j * 4 + k * 2 + (lr > 0 ? 1 : 0), M);
      }
    }
  }
  const flush = () => { for (const st of sets) { for (const m of st.cab) m.instanceMatrix.needsUpdate = true; st.leaf.instanceMatrix.needsUpdate = true; st.cleaf.instanceMatrix.needsUpdate = true; } };
  for (const s of shafts) { placeDoors(s); placeCab(s); }
  const smooth = (t) => t * t * (3 - 2 * t);
  let mT = 0;
  function update(dt, t) {
    const mC = window.__MOBILE && window.__p?.camera?.position; let mNear = !mC; if (mC) { if ((mT += dt) < 0.03) return; mT = 0; }
    for (const s of shafts) {
      if (s.riding) { mNear = true; continue; }
      if (mC) { const d = Math.hypot(s.x - mC.x, s.z - mC.z); if (d > window.__mR(110)) continue; mNear = true; }
      // 혼자 오르내림: 아래에서 기다림(문 열렸다 닫힘) → 오름 → 위에서 기다림 → 내림
      const u = ((t + s.phase) % s.period) / s.period;
      const k = u < 0.3 ? 0 : u < 0.5 ? smooth((u - 0.3) / 0.2) : u < 0.8 ? 1 : 1 - smooth((u - 0.8) / 0.2);
      s.cab = THREE.MathUtils.lerp(s.g, s.walk, k);
      s.doorG = u < 0.22 ? Math.min(1, Math.sin(u / 0.22 * Math.PI) * 1.6) : 0;
      s.doorW = u > 0.52 && u < 0.74 ? Math.min(1, Math.sin((u - 0.52) / 0.22 * Math.PI) * 1.6) : 0;
      placeCab(s); placeDoors(s);
    }
    if (mC) { group.visible = mNear; if (!mNear) return; }
    flush();
  }
  // 가까운 엘리베이터 문 (걷는 사람 발 위치) — 코어 문 앞 2.6m 안 · 같은 층
  function near(foot) {
    let best = null;
    shafts.forEach((s, i) => {
      for (const k of [0, 1]) {
        const fc = s["face" + k]; const d = Math.hypot(foot.x - fc.edge.x, foot.z - fc.edge.z), dy = Math.abs(foot.y - fc.p.y);
        const front = (foot.x - fc.edge.x) * fc.n.x + (foot.z - fc.edge.z) * fc.n.z;                     // 문 앞쪽(바깥)에 서 있을 때만
        if (d < 2.6 && dy < 1.6 && front > -0.3 && (!best || d < best.d)) best = { i, k, d, s, up: k === 0 };
      }
    });
    return best;
  }
  // 타기: 문이 열림 → 코어 안 승강기로 들어감 → 문 닫힘 → 오르내림 → 맞은편 문이 열림 → 나감
  let ride = null;
  function startRide(n, camera) {
    const s = n.s; s.riding = true;
    ride = { n, s, t: 0, from: camera.position.clone(), T: THREE.MathUtils.clamp((s.walk - s.g) / 1.9, 3.2, 8) };   // 들어가는 방향 = 문 법선의 반대 → 보는 방향 yaw
    return ride;
  }
  function rideUpdate(dt, camera, player) {
    if (!ride) return true;
    const { s, n } = ride; ride.t += dt; const t = ride.t, T = ride.T;
    const y0 = n.up ? s.g : s.walk, y1 = n.up ? s.walk : s.g, fromK = n.k, toK = 1 - n.k, eye = 1.6;
    const fin = s["face" + fromK], fout = s["face" + toK];
    const tA = 1.5, tB = 2.3, tC = tB + T, tD = tC + 1.5;                                                // 들어감 · 문 닫힘 · 오르내림 · 나감
    if (t < tA) {                                              // 문 열림 → 걸어 들어감
      const o = Math.min(1, t / 0.6); if (fromK === 0) s.doorG = o; else s.doorW = o;
      s.cab = y0;
      const k = smooth(THREE.MathUtils.clamp((t - 0.45) / (tA - 0.45), 0, 1));
      // 문 앞 점을 거쳐 가운데로 (문틀을 스치지 않게)
      const mid = V.set(fin.edge.x + fin.n.x * 0.5, y0 + eye, fin.edge.z + fin.n.z * 0.5);
      if (k < 0.5) camera.position.lerpVectors(ride.from, mid, smooth(k * 2)); else camera.position.lerpVectors(mid, S.set(s.x, y0 + eye, s.z), smooth(k * 2 - 1));
    } else if (t < tB) {                                       // 문 닫힘
      s.doorG = s.doorW = Math.max(0, 1 - (t - tA) / 0.6); s.cab = y0;
      camera.position.set(s.x, y0 + eye, s.z);
    } else if (t < tC) {                                       // 오르내림 (천천히 출발 · 도착)
      const k = smooth((t - tB) / T); s.cab = THREE.MathUtils.lerp(y0, y1, k);
      camera.position.set(s.x, s.cab + eye, s.z);
    } else if (t < tD) {                                       // 도착 · 맞은편 문 열림 · 나감
      s.cab = y1; if (!ride.dinged) { ride.dinged = true; sound?.ding(); }
      const o = Math.min(1, (t - tC) / 0.6); if (toK === 0) s.doorG = o; else s.doorW = o;
      const k = smooth(THREE.MathUtils.clamp((t - tC - 0.5) / (tD - tC - 0.5), 0, 1));
      camera.position.lerpVectors(V.set(s.x, y1 + eye, s.z), S.set(fout.edge.x + fout.n.x * 1.3, y1 + eye, fout.edge.z + fout.n.z * 1.3), k);
    } else {
      const p = fout.edge.clone().addScaledVector(fout.n, 1.3);
      s.riding = false; ride = null;
      player.placeAt(p.x, p.z, y1 + 1.0, Math.atan2(-fout.n.x, -fout.n.z));
      return true;
    }
    // 보는 방향: 들어가는 방향 그대로 (앞문으로 타서 맞은편 문으로 내림 — 문이 열리면 바로 바깥이 보임), 오르내리는 동안 조금 위를 봄(층 표시등)
    const yaw = Math.atan2(fin.n.x, fin.n.z);
    camera.rotation.set(t > tB && t < tC ? 0.06 : -0.03, yaw, 0, "YXZ");
    placeCab(s); placeDoors(s); flush();
    return false;
  }
  // 타는 중에 모드를 바꾸면 바로 도착한 것으로 (승강기는 도착 층 · 문 닫힘, 사람은 나가는 문 앞)
  function cancel(player) {
    if (!ride) return;
    const { s, n } = ride, toK = 1 - n.k, y1 = n.up ? s.walk : s.g, fc = s["face" + toK], p = fc.edge.clone().addScaledVector(fc.n, 1.3);
    s.cab = y1; s.doorG = s.doorW = 0; s.riding = false; ride = null;
    placeCab(s); placeDoors(s); flush();
    player?.placeAt(p.x, p.z, y1 + 1.0, Math.atan2(-fc.n.x, -fc.n.z));
  }
  return { group, shafts, near, update, startRide, rideUpdate, cancel, riding: () => !!ride,
    place: (s) => { placeCab(s); placeDoors(s); flush(); } };   // 설명 장면: s.riding = true 로 잡고 s.cab · doorG · doorW 를 준 뒤 부름
}
