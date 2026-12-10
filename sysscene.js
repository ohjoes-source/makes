// 설명 애니메이션을 발표 세계 안에서 (2026-12-07 사용자: 따로 만든 스튜디오 장면 말고, 기획된 것을 우리가 만든 3D 환경에서 동일하게).
//   기획서 = projects/율포리/발표/설명애니메이션_기획서.md — 다섯 숏:
//     01 플랫폼(레일에 매달려 들어옴) → 02 평면(가운데에 코어) → 03 코어(승강기 한 번에 브릿지) → 04 브릿지 단면(걷는 길 · 그 옆 시장) → 05 육지(땅에서도 승강기 한 번)
//   세계의 약속을 지킴: 자르는 면(clipping plane) · 빛 추가 없음 (모든 재질 셰이더가 다시 만들어짐).
//     · 단면 = 카메라 근평면으로 자름 + 건축 재질의 뒷면(잘린 속)을 짙게 채움 (env.U.uCutFill — materials.js archMaterial 끝)
//     · 숏 전환 = 앞 숏의 마지막 화면을 2D 판에 찍어 두고 그 위에서 사라지게 (겹쳐 넘김 — 두 번 그리지 않음, main.js 가 그린 직후 afterRender 를 부름)
//     · 육지 단면의 땅 속 · 코어 벽 두께 = 자르는 면 바로 뒤에 세운 판 (이 장면에서만 보임)
//   글(자막)은 이야기 카드의 beats (발표.json) — 여기서는 화면 위 이름표 · 영역 표시만.
import * as THREE from "three";

const T2 = 5.2, T3 = 12.4, T4 = 20.6, T5 = 27.2, DUR = 42;
const FL = -7.48, WALK = 1.5;                       // 플랫폼 원점(대차 가운데 · 날개 밑면) 기준: 아래 주거층 바닥 · 브릿지 걷는 면
const CUT4 = 10.5;                                  // 브릿지 단면 = 플랫폼 가운데에서 앞으로 10.5m
const cl01 = (x) => Math.max(0, Math.min(1, x)), seg = (t, a, b) => cl01((t - a) / (b - a)), io = (k) => k * k * (3 - 2 * k), out3 = (k) => 1 - Math.pow(1 - k, 3);

export function createSystemScene({ scene, camera, renderer, path, field, hm, SEA, man, units, life, elev, env, U, post, sound = null, routeId = "L8", fallback = null, log = () => {} }) {
  const bridge = (man.bridges || []).find((b) => b.id === routeId) || (man.bridges || [])[0];
  const zones = (bridge?.zones || []).map((z) => ({ k: z.k, poly: z.poly.map(([x, y]) => [x, -y]) }));
  const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const zoneK = (x, z) => { for (const q of zones) if (inPoly(q.poly, x, z)) return q.k; return null; };
  const allZoneK = (x, z) => { for (const b of man.bridges || []) for (const q of b.zones || []) if (inPoly(q.poly.map(([a, c]) => [a, -c]), x, z)) return q.k; return null; };
  const dirH = (s) => { const F = path.dir(s); const l = Math.hypot(F.x, F.z) || 1; return { x: F.x / l, z: F.z / l }; };
  const groundAt = (x, z) => { const g = field.at(x, z); return g == null ? SEA - 6 : g; };

  // ── 자리 찾기 ──
  let SP = null;
  function findSea() {                                                           // 바다 위 · 곧고 평평한 구간 · 한쪽이 시장 · 카메라가 서는 쪽(시장 반대쪽)은 트인 물 (도킹 · 다른 브릿지 · 광장 구조물이 없는 곳)
    const sun = env.state.sunDir; let best = null; const top = [];
    const open = (x, z) => { const g = groundAt(x, z); if (g > SEA - 0.3) return false; return !hm || hm.at(x, z) < SEA + 1.2; };
    for (let s = 90; s < path.L - 90; s += 3) {
      const P = path.at(s), F = dirH(s), nx = -F.z, nz = F.x;
      let sea = 0; for (const [a, c] of [[0, 0], [0, 16], [0, -16], [22, 0], [-22, 0], [40, 0]]) if (groundAt(P.x + F.x * a + nx * c, P.z + F.z * a + nz * c) < SEA - 0.4) sea++;
      if (sea < 6) continue;
      const Q = path.at(s + CUT4), G = dirH(s + CUT4), mx = -G.z, mz = G.x;
      const kp = zoneK(Q.x + mx * 7, Q.z + mz * 7), kn = zoneK(Q.x - mx * 7, Q.z - mz * 7);
      const hk = [zoneK(P.x + nx * 7, P.z + nz * 7), zoneK(P.x - nx * 7, P.z - nz * 7)]; if (hk.includes("plaza") || kp === "plaza" || kn === "plaza") continue;
      const F0 = dirH(s - 34), F1 = dirH(s + 48), bend = 1 - (F0.x * F1.x + F0.z * F1.z), slope = Math.abs(path.at(s + 22).y - path.at(s - 22).y);
      let corePen = 0; for (const [cx, cy] of bridge.cores || []) { const dx = cx - Q.x, dz = -cy - Q.z, al = dx * G.x + dz * G.z, la = dx * mx + dz * mz; if (Math.abs(la) < 14 && Math.abs(al) < 2.6) corePen = 60; }
      for (const m of [1, -1]) {
        if ((m > 0 ? kp : kn) !== "market") continue; const other = m > 0 ? kn : kp;
        let blocked = 0; for (const c of [13, 18, 24, 30, 36, 42]) for (const a of [-12, 0, 12, 24, 34]) if (!open(P.x + F.x * a - nx * m * c, P.z + F.z * a - nz * m * c)) blocked++;   // 카메라 쪽 물 위
        const lit = (-nx * m) * sun.x + (-nz * m) * sun.z;                                                 // 카메라가 서는 쪽에 볕
        const sc = bend * 700 + slope * 4 + corePen + blocked * 14 + (other === "open" ? 0 : other === "market" ? 6 : 30) - 8 * lit;
        top.push([sc, s, m, blocked]); if (!best || sc < best.sc) best = { sc, s, m, blocked };
      }
    }
    top.sort((a, b) => a[0] - b[0]); log("설명 장면 바다 자리 후보", top.slice(0, 5).map((q) => `s ${q[1]} m ${q[2]} 점수 ${q[0].toFixed(1)} 막힘 ${q[3]}`).join(" / "));
    return best;
  }
  function findLand() {                                                          // 땅에 선 코어 승강기 — 양쪽에 상판(시장 · 열린 보행)이 있는 모듈 · 단면선 위에 집이 없고 땅이 평평한 곳
    let best = null; const top = [];
    for (const s of elev.shafts || []) {
      const rise = s.walk - s.g; if (rise < 7.5 || rise > 24) continue;
      const k1 = allZoneK(s.x, s.z) || allZoneK(s.x - s.out.x * 2.5, s.z - s.out.z * 2.5), k2 = allZoneK(s.x - s.out.x * 10.7, s.z - s.out.z * 10.7) || allZoneK(s.x - s.out.x * 9, s.z - s.out.z * 9);
      const deck = (k) => (k === "market" ? 0 : k === "open" ? 1 : k === "plaza" ? 6 : 14);
      let bad = 0;
      for (let u = -34; u <= 34; u += 2) { const x = s.x + s.out.x * u, z = s.z + s.out.z * u, g = field.at(x, z);
        if (g == null) { bad += 2; continue; } if (g < SEA + 0.3) bad += 1.5; if (Math.abs(g - s.g) > 2.2) bad += 0.6;
        if ((u < -20 || u > 5) && hm && hm.at(x, z) > g + 2.2) bad += 1; }
      for (const d of [8, 20, 40]) for (const sg of [1, -1]) { const x = s.x - s.out.z * d * sg, z = s.z + s.out.x * d * sg, g = field.at(x, z); if (g == null || g < SEA + 0.3) bad += 1; }
      // (2026-12-10 사용자: 단면을 다른 곳에서) — 단면선에 다른 코어가 걸리면 덜 좋게 (잘린 코어 벽이 땅속으로 내려가 보였음), 예전 자리 (101, −112) 둘레는 빼고
      for (const b of man.bridges || []) for (const [qx, qy, , , r] of b.cores || []) { const dx = qx - s.x, dz = -qy - s.z; if (Math.hypot(dx, dz) < 0.5) continue; const fx = -s.out.z, fz = s.out.x; if (Math.abs(dx * fx + dz * fz) < r + 1.5 && Math.abs(dx * s.out.x + dz * s.out.z) < 46) bad += 3; }
      if (Math.hypot(s.x - 101, s.z + 112) < 30) bad += 50;
      const sc = bad * 3 + Math.abs(rise - 14.5) * 0.5 + deck(k1) + deck(k2) + (k1 === "market" || k2 === "market" ? 0 : 5);
      top.push([sc, s, k1, k2, bad]); if (!best || sc < best.sc) best = { sc, s };
    }
    top.sort((a, b) => a[0] - b[0]); log("설명 장면 육지 코어 후보", top.slice(0, 5).map((q) => `(${q[1].x.toFixed(0)}, ${q[1].z.toFixed(0)}) ${q[2]}|${q[3]} 점수 ${q[0].toFixed(1)} 걸림 ${q[4]}`).join(" / "));
    return best?.s || null;
  }
  function spots() {
    if (SP) return SP;
    const a = findSea() || (fallback ? fallback() : { s: path.L * 0.4, m: 1 });
    SP = { s: a.s, m: a.m ?? a.side ?? 1, land: findLand(), ax: 24 };
    { const P = path.at(SP.s), F = dirH(SP.s), nx = -F.z * SP.m, nz = F.x * SP.m; let bc = -1e9;                 // 첫 숏: 플랫폼을 가리는 코어 기둥이 가장 먼 자리 (앞으로 ax m · 옆 36m)
      for (const ax of [24, 18, 30, 13, 36, -16, -24, 8]) { const cx = P.x + F.x * ax - nx * 36, cz = P.z + F.z * ax - nz * 36; let cl = 1e9;
        for (const b of man.bridges || []) for (const [qx, qy, , , r] of b.cores || []) { const px = qx, pz = -qy; if (Math.hypot(px - P.x, pz - P.z) > 70) continue;
          for (const off of [-5, 0, 5]) { const tx = P.x + F.x * off, tz = P.z + F.z * off, dx = tx - cx, dz = tz - cz, L2 = dx * dx + dz * dz, k = Math.max(0, Math.min(1, ((px - cx) * dx + (pz - cz) * dz) / L2)); cl = Math.min(cl, Math.hypot(px - cx - dx * k, pz - cz - dz * k) - r); } }
        const sc = Math.min(cl, 5) - Math.abs(ax - 24) * 0.02; if (sc > bc) { bc = sc; SP.ax = ax; } } }
    log(`설명 장면 자리 — 바다 s ${SP.s.toFixed(0)}m (시장 ${SP.m > 0 ? "오른쪽" : "왼쪽"}) · 육지 코어 ${SP.land ? `(${SP.land.x.toFixed(0)}, ${SP.land.z.toFixed(0)}) 오름 ${(SP.land.walk - SP.land.g).toFixed(1)}m` : "없음"}`);
    return SP;
  }

  // ── 사람 (life 의 'agent' — 자리는 여기서 줌, pin = 멀리서도 보임) ──
  let hero = null, vis = null;
  function people() {
    const L = life?.(); if (!L?.addPerson) return;
    if (!hero) { hero = L.addPerson(0, 0, 0, 0, "agent", { av: 1 }); if (hero) hero.pin = "hide"; }
    if (!vis) { vis = L.addPerson(0, 0, 0, 0, "agent", { av: 4 }); if (vis) vis.pin = "hide"; }
  }
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Vector3();
  function alongPts(pts, k) {                                                    // 꺾은선 위 k(0~1) 자리 + 가는 방향
    let tot = 0; const ls = []; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); ls.push(l); tot += l; }
    let d = cl01(k) * tot; for (let i = 0; i < ls.length; i++) { if (d <= ls[i] || i === ls.length - 1) { const f = ls[i] ? Math.min(1, d / ls[i]) : 0; return { x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, dx: (pts[i + 1][0] - pts[i][0]) / (ls[i] || 1), dz: (pts[i + 1][1] - pts[i][1]) / (ls[i] || 1), len: tot }; } d -= ls[i]; }
    return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0, len: tot };
  }
  const trap = (k) => { const a = 0.18; k = cl01(k); return k < a ? k * k / (2 * a * (1 - a)) : k > 1 - a ? 1 - (1 - k) * (1 - k) / (2 * a * (1 - a)) : (k - a / 2) / (1 - a); };   // 사다리꼴 속도
  function setPerson(p, x, y, z, yaw, v, dt, jump) {
    if (!p) return; p.root.position.set(x, y, z);
    let d = yaw - p.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); p.root.rotation.y += jump ? d : d * Math.min(1, dt * 7);
    p.setGait?.(v);
  }

  // ── 화면 위 이름표 · 영역 표시 · 겹쳐 넘김 판 ──
  let lab = null, zsvg = null, snap = null, snapReq = false, snapT = 0;
  const labEls = new Map();
  function overlay() {
    if (lab) return;
    snap = document.createElement("canvas"); snap.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:59;pointer-events:none;opacity:0;display:none";
    zsvg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); zsvg.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:61;pointer-events:none";
    lab = document.createElement("div"); lab.style.cssText = "position:fixed;inset:0;z-index:61;pointer-events:none;color:#fff;font-family:'Pretendard','SUIT','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
    document.body.append(snap, zsvg, lab);
  }
  const pend = [], rects = [];
  function label(key, pos, txt, side, len, alpha) { pend.push([key, pos.x, pos.y, pos.z, txt, side, len, alpha]); }
  function mk(key, txt, side, len) { let d = labEls.get(key); if (d) return d;
      d = document.createElement("div"); d.style.cssText = "position:absolute;white-space:nowrap;display:flex;align-items:center;gap:8px;opacity:0;font-size:clamp(14px,1.3vw,24px)";
      const num = txt[0] === "#", [t1, t2] = (num ? txt.slice(1) : txt).split("|");
      d.innerHTML = `<i style="width:7px;height:7px;border-radius:50%;background:#ff3b4a;box-shadow:0 0 0 1.5px #fff;flex:none"></i><i style="width:${len}vw;height:1px;background:rgba(255,255,255,.85);flex:none"></i><span style="font-weight:${num ? 800 : 700};font-size:${num ? "1.45em" : "1em"};letter-spacing:${num ? "-.01em" : ".02em"};text-shadow:0 1px 3px rgba(0,0,0,.75),0 0 14px rgba(0,0,0,.55)"></span>`;
      d.lastChild.textContent = t1; if (t2) { const e = document.createElement("small"); e.textContent = t2; e.style.cssText = "margin-left:.6em;font-weight:500;opacity:.85;font-size:.86em"; d.lastChild.append(e); }
      if (side < 0) d.style.flexDirection = "row-reverse"; lab.append(d); labEls.set(key, d); return d; }
  function labelNow(key, pos, txt, side, len, alpha) {
    const d = mk(key, txt, side, len);
    d.__on = true; _v.copy(pos).applyMatrix4(camera.matrixWorldInverse); const back = _v.z > -0.05; _v.applyMatrix4(camera.projectionMatrix);
    const x = (_v.x * 0.5 + 0.5) * innerWidth, y = (-_v.y * 0.5 + 0.5) * innerHeight;
    d.style.opacity = back ? 0 : alpha; d.style.top = (y - 12) + "px"; if (side < 0) { d.style.left = ""; d.style.right = (innerWidth - x - 3.5) + "px"; } else { d.style.right = ""; d.style.left = (x - 3.5) + "px"; }
  }
  const scr = (p) => { _v.copy(p).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); return [(_v.x * 0.5 + 0.5) * innerWidth, (-_v.y * 0.5 + 0.5) * innerHeight]; };
  function afterRender() {                                                       // main.js 가 그린 직후 부름 — 지금 화면을 찍어 두고 다음 장부터 그 위에서 사라지게
    if (!snapReq || !snap) return; snapReq = false;
    const cv = renderer.domElement, k = Math.min(1, 1600 / cv.width), c0 = performance.now(); snap.width = Math.round(cv.width * k); snap.height = Math.round(cv.height * k);
    try { snap.getContext("2d").drawImage(cv, 0, 0, snap.width, snap.height); snap.style.display = ""; snap.style.opacity = 1; snapT = 0.0001; if (!afterRender.said) { afterRender.said = true; log(`설명 장면 화면 찍기 ${(performance.now() - c0).toFixed(1)}ms`); } } catch (e) { snap.style.display = "none"; }
  }

  // ── 육지 단면에만 쓰는 판 (땅 속 · 코어 벽 두께 · 코어 안쪽 면) — 처음 쓸 때 한 번 만듦 ──
  let landG = null, LD = null;
  function landSet() {
    const s = spots().land; if (!s || landG) return;
    // 보는 방향 V (브릿지 축): 볕 드는 쪽을 보게 (잘린 면 뒤로 보이는 것이 밝게)
    const sun = env.state.sunDir, fx = -s.out.z, fz = s.out.x, sg = fx * sun.x + fz * sun.z > 0 ? -1 : 1;
    const V = new THREE.Vector3(fx * sg, 0, fz * sg), R = new THREE.Vector3(-V.z, 0, V.x), a = Math.sign(s.out.x * R.x + s.out.z * R.z) || 1;   // R = 화면 오른쪽 · a = 코어 바깥 문이 화면의 어느 쪽
    LD = { s, V, R, a, rise: s.walk - s.g };
    landG = new THREE.Group(); landG.name = "설명 장면 · 육지 단면 판"; landG.visible = false; scene.add(landG);
    // 땅 속: 단면선을 따라 지형 높이를 재서 그 아래를 채운 판 (자르는 면 12cm 뒤)
    { const pos = [], uv = [], idx = []; let n = 0;
      for (let u = -90; u <= 90; u += 0.75) { const x = s.x + R.x * u + V.x * 0.12, z = s.z + R.z * u + V.z * 0.12; let g = field.at(x, z); if (g == null || g < SEA - 3) g = SEA - 3;
        pos.push(x, g + 0.02, z, x, g - 46, z); uv.push(u / 7, g / 7, u / 7, (g - 46) / 7); if (n) idx.push(n - 2, n - 1, n, n, n - 1, n + 1); n += 2; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      const tex = new THREE.TextureLoader().load("assets/textures/forest_ground_04/diff.jpg", (tx) => { try { renderer.initTexture(tx); } catch (e) { /* */ } }); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.15, 1.02, 0.9), side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; landG.add(m); }
    // 자르는 면에 걸린 코어마다: 벽 두께(자르는 면 2cm 뒤 — 짙은 띠) + 안쪽 면(두께 없는 코어 통의 뒷면이 '잘린 속'으로 칠해지지 않게 — 안을 보는 밝은 콘크리트).
    //   고른 코어(승강기를 타는 곳)만 바깥 문(땅) · 틈 쪽 문(걷는 면) 자리를 비움
    { const cp = [], ci = [], lp = [], li = []; let cn = 0, ln = 0; const DA = Math.PI * 6 / 32 + 0.05;
      const quad = (cx, cz, u0, u1, a0, a1) => { if (a1 - a0 < 0.02) return; for (const [u, y] of [[u0, a0], [u1, a0], [u1, a1], [u0, a1]]) cp.push(cx + R.x * u + V.x * 0.02, y, cz + R.z * u + V.z * 0.02); ci.push(cn, cn + 1, cn + 2, cn, cn + 2, cn + 3); cn += 4; };
      const arc = (cx, cz, rr, b0, b1, y0, y1) => { const sgN = Math.max(4, Math.round(Math.abs(b1 - b0) / 0.14)); for (let i = 0; i <= sgN; i++) { const b = b0 + (b1 - b0) * i / sgN, x = cx + Math.sin(b) * rr, z = cz + Math.cos(b) * rr; lp.push(x, y0, z, x, y1, z); if (i) li.push(ln - 2, ln, ln - 1, ln - 1, ln, ln + 1); ln += 2; } };
      const core = (cx, cz, r, g, top, doors) => { const ri = r * 0.8, y0 = doors ? g - 1.7 : g, rr = r * 0.985;   /* 고른 코어만 땅속 승강로 · 기초 (다른 코어 벽이 땅속으로 내려가 선처럼 보였음 — 2026-12-10) */
        const band = (b0, b1, gapA) => { if (b1 - b0 < 0.02) return; if (gapA == null) arc(cx, cz, rr, 0, Math.PI * 2, b0, b1); else arc(cx, cz, rr, gapA + DA, gapA + Math.PI * 2 - DA, b0, b1); };
        if (doors) { const { a0, sa, walk } = doors;
          quad(cx, cz, sa * ri, sa * r, y0, g); quad(cx, cz, sa * ri, sa * r, g + 2.15, top); quad(cx, cz, -sa * r, -sa * ri, y0, walk); quad(cx, cz, -sa * r, -sa * ri, walk + 2.15, top);
          band(y0, g); band(g, g + 2.15, a0); band(g + 2.15, walk); band(walk, walk + 2.15, a0 + Math.PI); band(walk + 2.15, top); }
        else { quad(cx, cz, ri, r, y0, top); quad(cx, cz, -r, -ri, y0, top); band(y0, top); }
        if (doors) { quad(cx, cz, -r, r, y0, g - 0.12); quad(cx, cz, -r - 0.35, r + 0.35, y0 - 0.9, y0); } };                 // 승강로 바닥 · 기초
      core(s.x, s.z, s.r, s.g, s.top, { a0: Math.atan2(s.out.x, s.out.z), sa: a, walk: s.walk });
      for (const b of man.bridges || []) for (const [qx, qy, , top, r] of b.cores || []) { const px = qx, pz = -qy, dx = px - s.x, dz = pz - s.z; if (Math.hypot(dx, dz) < 0.5) continue;
        if (Math.abs(dx * V.x + dz * V.z) > r * 0.6 || Math.abs(dx * R.x + dz * R.z) > 46) continue; const g = field.at(px, pz); if (g == null) continue; core(px, pz, r, g, top, null); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3)); geo.setIndex(ci);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.032, 0.036), side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; landG.add(m);
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); lg.computeVertexNormals();
      const m2 = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: 0xb3b0a8, roughness: 0.9, metalness: 0, side: THREE.DoubleSide })); m2.receiveShadow = false; m2.castShadow = false; m2.frustumCulled = false; landG.add(m2); }
    // 셰이더를 미리 (화면은 선형 색 판에 그리므로 그 변형으로 — main.js 의 미리 만들기와 같은 방식. 안 하면 육지 숏 첫 장에서 0.15초 멈춤)
    { const prevRT = renderer.getRenderTarget(), tmp = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); landG.visible = true;
      try { renderer.setRenderTarget(tmp); renderer.render(new THREE.Scene(), camera); renderer.compile(landG, camera, scene); } catch (e) { /* */ } finally { renderer.setRenderTarget(prevRT); landG.visible = false; tmp.dispose(); } }
  }

  // ── 상태 ──
  const cam0 = { set: false, near: 0.5, fov: 50, up: new THREE.Vector3(0, 1, 0) };
  let t = 0, on = false, lastShot = -1, cab = null, cabY0 = 0, int0 = 0;
  const _hd = new THREE.Vector3(), hz = [0, 0, 2, 16];
  function haze(k, d0, a, b) { camera.getWorldDirection(_hd); hz[0] = k; hz[1] = d0; hz[2] = a; hz[3] = b; post.opts.cutHaze = hz; post.opts.cutDir = _hd; post.opts.cutHazeCol = U.uFogColor.value; }   // 자른 면 뒤 배경을 옅게 (post.js uCutHaze)
  function optics(fov, near) { if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); } }
  function start() {
    overlay(); spots(); people(); landSet();
    if (!cam0.set) { cam0.set = true; cam0.near = camera.near; cam0.fov = camera.fov; cam0.up.copy(camera.up); int0 = U.uInterior.value; }
    cab = units[0].h.getObjectByName("주거동 승강기 칸"); cabY0 = cab ? cab.position.y : 0;
    if (SP.land) SP.land.riding = true;
    for (const [k, tx, sd, ln] of [["p-core", "코어", -1, 1.0], ["p-liv", "거실", 1, 1.4], ["p-bed", "침실", -1, 1.4], ["p-dim", "#7.1 × 13.7 m", 1, 2.2], ["e-plat", "플랫폼", -1, 3], ["e-walk", "브릿지 걷는 면", -1, 3], ["e-h", "#9.9 m", 1, 3]]) { const d = mk(k, tx, sd, ln); d.style.right = ""; d.style.left = "62vw"; d.style.top = (6 + labEls.size * 3) + "vh"; d.style.opacity = 0.012; }   // (글자 모양을 미리 준비)
    t = 0; on = true; lastShot = -1; snapT = 0; if (snap) { snap.style.display = "none"; snap.style.opacity = 0; }
  }
  function stop() {
    if (!on && !cam0.set) return; on = false;
    if (cam0.set) { cam0.set = false; camera.near = cam0.near; camera.fov = cam0.fov; camera.up.copy(cam0.up); camera.updateProjectionMatrix(); U.uInterior.value = int0; }
    U.uCutFill.value = 0; post.opts.cutHaze = null; if (cab) cab.position.y = cabY0;
    if (hero) hero.pin = "hide"; if (vis) vis.pin = "hide";
    if (landG) landG.visible = false;
    if (SP?.land) { const s = SP.land; s.riding = false; s.doorG = s.doorW = 0; }
    if (lab) { for (const d of labEls.values()) d.style.opacity = 0; zsvg.innerHTML = ""; snap.style.display = "none"; }
  }

  // ── 한 장 ──
  const O = new THREE.Vector3(), Fv = new THREE.Vector3(), Nv = new THREE.Vector3(), P0 = new THREE.Vector3();
  const loc = (x, y, z, out = new THREE.Vector3()) => out.set(O.x + Fv.x * x + Nv.x * z, O.y + y, O.z + Fv.z * x + Nv.z * z);   // 플랫폼 지역 좌표 → 세계 (x 가는 방향 · z 옆(+N) · y 위)
  function step(dt) {
    if (!on) return; const first = t === 0, tp = t; let tn = Math.min(DUR + 3, t + dt);
    for (const T of [T3, T4, T5]) if (tp < T - 0.002 && tn >= T) { tn = T - 0.001; snapReq = true; }
    t = tn; if (tp >= t && !first) t = tp + 0.002;
    for (const T of [19.0, T5 + 8.7]) if (tp < T && t >= T) { try { if (sound?.ready?.()) sound.ding(); } catch (e) { /* */ } }
    const sp = SP, m = sp.m, h = units[0].h, shot = t < T2 ? 0 : t < T3 ? 1 : t < T4 ? 2 : t < T5 ? 3 : 4;
    lastShot = shot;
    if (snapT > 0) { snapT += Math.min(dt, 0.034); const k = 1 - io(seg(snapT, 0.05, 0.95)); snap.style.opacity = k; if (k <= 0) { snap.style.display = "none"; snapT = 0; } }

    // 플랫폼: 레일에 매달려 들어와 멈춤
    const run = out3(seg(t, 0, 4.8)), su = Math.max(10, sp.s - 78 * (1 - run));
    path.at(su, O); const F = dirH(su); Fv.set(F.x, 0, F.z); Nv.set(-F.z, 0, F.x);
    h.position.copy(O); h.rotation.set(0, Math.atan2(-F.z, F.x), 0);
    path.at(sp.s, P0);

    // 주인공 (플랫폼 안 → 승강기 → 걷는 면 → 시장 앞)
    let hy = FL + 0.03, hx = -3.2, hz = -1.3, hyaw = 0, hv = 0;
    const C1 = [[-3.2, -1.3], [-2.85, -0.6], [-2.3, -0.02], [-0.85, m * 0.12]];
    const C2 = [[-0.85, m * 0.12], [-2.2, 0.0], [-2.25, m * 2.35], [-1.0, m * 3.05], [3.8, m * 3.05]];
    const lift = io(seg(t, 15.2, 19.0));
    if (t < 8.0) { hyaw = Math.atan2(1, 0.6); }
    else if (t < 10.4) { const k = trap(seg(t, 8.0, 10.4)), q = alongPts(C1, k); hx = q.x; hz = q.z; hyaw = Math.atan2(q.dx, q.dz); hv = k > 0.02 && k < 0.98 ? q.len / 2.4 : 0; }
    else if (t < 19.5) { hx = -0.85; hz = m * 0.12; hy = FL + 0.03 + (WALK - FL) * lift; hyaw = Math.atan2(-1, 0); }
    else { const k = trap(seg(t, 19.5, T5 - 0.4)), q = alongPts(C2, k); hx = q.x; hz = q.z; hy = WALK + 0.03; hyaw = Math.atan2(q.dx, q.dz); hv = k > 0.01 && k < 0.99 ? q.len / (T5 - 0.4 - 19.5) : 0; }
    if (cab) cab.position.y = cabY0 + (WALK - FL) * lift;
    if (hero) { hero.pin = shot <= 3 ? true : "hide"; loc(hx, hy, hz, _w);
      // 지역 방향(dx, dz) → 세계 방향
      const lx = Math.sin(hyaw), lz = Math.cos(hyaw), wx = Fv.x * lx + Nv.x * lz, wz = Fv.z * lx + Nv.z * lz;
      setPerson(hero, _w.x, _w.y, _w.z, Math.atan2(wx, wz), hv, dt, first); }

    U.uInterior.value = shot === 1 ? 2.4 * io(seg(t, T2 + 1.2, T2 + 2.6)) : shot === 2 ? 0.8 : 0;   // (브릿지 그늘 속 플랫폼 안 — 따뜻한 간접광을 올림)
    post.opts.cutHaze = null;
    let fov = 34, near = 0.5;
    camera.up.set(0, 1, 0);
    for (const d of labEls.values()) d.__on = false; pend.length = 0; rects.length = 0;
    if (landG) landG.visible = shot === 4;

    if (shot <= 1) {
      // 01 낮게 옆에서 → 02 위에서 평면 (호를 그리며 올라가고, 근평면이 지붕 · 브릿지를 걷어 냄)
      const k = io(seg(t, T2, T2 + 2.4));
      const az = (1 - k) * Math.atan2(sp.ax, 36), R0 = Math.hypot(sp.ax, 36, 3.5), el = THREE.MathUtils.degToRad(-4.6 + (80 + 4.6) * k), R = R0 + (27.6 - 1.4 * seg(t, T2 + 1, T3) - R0) * k;
      const tx = 1 * (1 - k), ty = -4.9 + (FL + 4.9) * k, tz = -0.4 * m * k;
      const hx2 = Math.cos(el) * R, cx = Math.sin(az) * hx2, cz = -m * Math.cos(az) * hx2;
      loc(tx + cx, ty + Math.sin(el) * R, tz + cz, camera.position); loc(tx, ty, tz, _c); camera.lookAt(_c);
      fov = 34 - 2 * k;
      const kc = io(seg(t, T2 + 1.4, T2 + 2.6));                                                          // 자름: 바닥 위 2.0m 를 지나는 면까지 (기운 만큼 1.4 ~ 2.6m)
      near = 0.5 + (camera.position.distanceTo(_c) - 2.0 / Math.sin(el) - 0.5) * kc;
      U.uCutFill.value = kc; U.uCutAt.value.set(O.x, O.y - 4, O.z, 60);
      if (shot === 1) { const al = seg(t, 7.9, 8.5) * (1 - seg(t, T3 - 0.9, T3 - 0.3));
        label("p-core", loc(0.3, FL + 1.6, 0, _q), "코어", -1, 1.0, al); label("p-liv", loc(-4.4, FL + 0.4, -1.3, _q), "거실", 1, 1.4, al * seg(t, 8.2, 8.8));
        label("p-bed", loc(4.6, FL + 0.6, 0, _q), "침실", -1, 1.4, al * seg(t, 8.5, 9.1)); label("p-dim", loc(-6.6, FL + 2.0, -3.5, _q), "#7.1 × 13.7 m", 1, 2.2, al * seg(t, 9.0, 9.6)); }
    } else if (shot === 2) {
      // 03 길이 방향 단면: 시장 반대쪽 옆에서 — 틈 가운데(조금 카메라 쪽)에서 자름. 승강기와 같이 올라감
      const D = 27, yc = Math.max(Math.max(FL + 0.28, Math.min(WALK + 0.9, hy + 1.4)) - 1.55, SEA + 0.8 + D * Math.tan(THREE.MathUtils.degToRad(15)) - O.y);   // (바다 위 낮은 브릿지: 근평면이 앞쪽 바다를 잘라 물속이 보이지 않게)
      loc(2.2, yc, -m * D, camera.position); loc(2.2, yc, m * 10, _c); camera.lookAt(_c); fov = 30; near = D - 0.28;
      U.uCutFill.value = 1; U.uCutAt.value.set(O.x, O.y - 2, O.z, 34);
      haze(0.25, near, 14, 70);
      const al = 1 - seg(t, T4 - 0.9, T4 - 0.3);
      label("e-plat", loc(3.2, FL + 1.5, -m * 0.2, _q), "플랫폼", -1, 3, al * seg(t, 15.0, 15.6)); label("e-walk", loc(3.0, WALK + 0.05, -m * 0.2, _q), "브릿지 걷는 면", -1, 3, al * seg(t, 17.6, 18.2));
      label("e-h", loc(-1.75, (FL + WALK) / 2, -m * 0.2, _q), "#9.9 m", 1, 3, al * seg(t, 15.8, 16.4));
    } else if (shot === 3) {
      // 04 폭 방향 단면: 앞에서 뒤를 보며 플랫폼 앞 10.5m 에서 자름 — 걷는 길 · 그 옆 시장
      const D = 64 - 3 * seg(t, T4, T5 + 1), yc = Math.max(-1.5, SEA + 0.8 + D * Math.tan(THREE.MathUtils.degToRad(7.75)) - O.y);
      loc(CUT4 + D, yc, m * 1.6, camera.position); loc(CUT4 - 40, yc, m * 1.6, _c); camera.lookAt(_c); fov = 15.5; near = D;
      U.uCutFill.value = 1; U.uCutAt.value.set(P0.x + Fv.x * CUT4, P0.y, P0.z + Fv.z * CUT4, 30);
      haze(0.42 * io(seg(t, T4 + 0.2, T4 + 1.4)), near, 3, 26);
      const al = 1 - seg(t, T5 - 0.9, T5 - 0.3), zw = 0.2 * io(seg(t, 21.8, 22.8)) * al, zm = 0.2 * io(seg(t, 23.4, 24.4)) * al;
      const rect = (z0, z1, y0, y1, col, op) => { if (op < 0.004) return; rects.push([[[z0, y0], [z1, y0], [z1, y1], [z0, y1]].map(([z, y]) => loc(CUT4 - 0.02, y, m * z, new THREE.Vector3())), col, op]); };
      rect(-4.65, 4.55, WALK, 4.3, "#3aa0ff", zw); rect(4.55, 10.4, 0.05, 4.8, "#ff7a3a", zm);
      label("s-walk", loc(CUT4, WALK + 0.25, -m * 3.4, _q), "보행 영역|약 9 m", m > 0 ? 1 : -1, 3, al * seg(t, 22.0, 22.6)); label("s-mk", loc(CUT4, 4.95, m * 9.6, _q), "시장 영역|약 6 m", m > 0 ? -1 : 1, 3, al * seg(t, 23.6, 24.2));
    } else if (LD) {
      // 05 육지 단면: 브릿지 축 방향으로 보며 코어 가운데에서 자름 — 땅에서 승강기로 걷는 면까지
      const { s, V, R, a, rise } = LD, D = 100 - 4 * seg(t, T5, DUR), yc = (s.g - 4.5 + s.walk + 7) / 2, half = (rise + 11.5) / 2 + 0.8, sh = -7.5;   /* 코어를 화면 가운데 오른쪽에 — 왼쪽 아래 글 상자에 가렸음 (2026-12-10) */
      camera.position.set(s.x + R.x * sh - V.x * D, yc, s.z + R.z * sh - V.z * D); _c.set(s.x + R.x * sh + V.x * 40, yc, s.z + R.z * sh + V.z * 40); camera.lookAt(_c);
      fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / 100)); near = D;
      U.uCutFill.value = 1; U.uCutAt.value.set(s.x, s.walk, s.z, 46);
      haze(0.26 * io(seg(t, T5 + 0.2, T5 + 1.4)), near, 8, 70);
      // 손님: 바깥 땅 → 바깥 문 → 승강기 → 걷는 면 → 걷는 길
      const TV = [T5 - 0.6, T5 + 3.8, T5 + 4.3, T5 + 8.7, T5 + 9.2, T5 + 13.9], bx = V.x * 0.38, bz = V.z * 0.38;
      const Pg = [[s.x + s.out.x * (s.r + 6.8) + bx, s.z + s.out.z * (s.r + 6.8) + bz], [s.x + s.out.x * (s.r + 0.5) + bx, s.z + s.out.z * (s.r + 0.5) + bz], [s.x + bx, s.z + bz]];
      const Pw = [[s.x + bx, s.z + bz], [s.x - s.out.x * (s.r + 1.0) + bx, s.z - s.out.z * (s.r + 1.0) + bz], [s.x - s.out.x * (s.r + 1.6) + V.x * 2.2, s.z - s.out.z * (s.r + 1.6) + V.z * 2.2], [s.x - s.out.x * (s.r + 1.7) + V.x * 6.5, s.z - s.out.z * (s.r + 1.7) + V.z * 6.5]];
      const up = io(seg(t, TV[2], TV[3])); let vx, vz, vy, vyaw, vv = 0;
      if (t < TV[2]) { const k = trap(seg(t, TV[0], TV[1])), q = alongPts(Pg, k); vx = q.x; vz = q.z; const gg = field.at(vx, vz); vy = Math.max(s.g, gg == null ? s.g : Math.min(gg, s.g + 0.6)); if (k > 0.8) vy = s.g; vyaw = Math.atan2(q.dx, q.dz); vv = k > 0.02 && k < 0.98 ? q.len / (TV[1] - TV[0]) : 0; }
      else if (t < TV[4]) { vx = s.x + bx; vz = s.z + bz; vy = s.g + rise * up; vyaw = Math.atan2(-s.out.x, -s.out.z); }
      else { const k = trap(seg(t, TV[4], TV[5])), q = alongPts(Pw, k); vx = q.x; vz = q.z; vy = s.walk; vyaw = Math.atan2(q.dx, q.dz); vv = k > 0.01 && k < 0.99 ? q.len / (TV[5] - TV[4]) : 0; }
      if (vis) { vis.pin = true; setPerson(vis, vx, vy + 0.03, vz, vyaw, vv, dt, t < T5 + 0.1); }
      s.cab = s.g + rise * up; s.doorG = Math.min(seg(t, TV[0] + 1.6, TV[0] + 2.4), 1 - seg(t, TV[1] + 0.2, TV[2])); s.doorW = seg(t, TV[3] + 0.1, TV[3] + 0.6) * (1 - seg(t, TV[5] - 1.2, TV[5] - 0.4)); elev.place(s);
      const al = 1 - seg(t, DUR - 1.4, DUR - 0.6), P = (u, y) => _q.set(s.x + R.x * u, y, s.z + R.z * u);
      label("l-g", P(a * 9.2, s.g + 0.06), "땅", a > 0 ? 1 : -1, 1.6, al * seg(t, T5 + 0.9, T5 + 1.5)); label("l-h", P(a * (s.r + 0.1), s.g + rise * 0.55), `#${rise.toFixed(1)} m`, a > 0 ? 1 : -1, 1.2, al * seg(t, T5 + 4.8, T5 + 5.4));
      label("l-w", P(-a * (s.r + 1.4), s.walk + 0.06), "브릿지 걷는 면", a > 0 ? -1 : 1, 1.6, al * seg(t, T5 + 9.4, T5 + 10.0));
    }
    if (shot !== 4 && vis) vis.pin = "hide";
    optics(fov, Math.max(0.3, near)); camera.updateMatrixWorld();
    for (const q of pend) labelNow(q[0], _q.set(q[1], q[2], q[3]), q[4], q[5], q[6], q[7]);
    for (const d of labEls.values()) if (!d.__on) d.style.opacity = t < 1.2 ? 0.012 : 0;
    let zhtml = ""; for (const [pts, col, op] of rects) zhtml += `<polygon points="${pts.map((q) => scr(q).map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="${col}" fill-opacity="${op.toFixed(3)}" stroke="${col}" stroke-opacity="${(op * 2.2).toFixed(3)}" stroke-width="1.5"/>`;
    if (zsvg && zsvg.__h !== zhtml) { zsvg.innerHTML = zhtml; zsvg.__h = zhtml; }
  }
  return { start, step, stop, afterRender, get t() { return t; }, get on() { return on; }, spots, dur: DUR, seek: (x) => { t = Math.max(0.001, x); } };
}
