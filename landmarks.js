// 발표 화면 — 사이트 모델에 없는 실제 건물 일부 (2026-11-28 로드뷰 대조): 발표.json 의 "landmarks.list" 로 자리 · 크기를 정함 (고치면 F5).
//   lobby = 곡면 유리 로비 (다비치콘도 — 카카오 로드뷰 2025-01: 노란 탑 밑 두 층 높이 곡면 커튼월 + 짙은 갈색 띠 + 차 대는 곳 평지붕 캐노피 · 네모 기둥)
//     arc = 로비 앞 유리 곡선 (화면 x · z, 탑 쪽 → 바깥으로 불룩), back = 탑 벽 쪽 z (로비 지붕이 거기까지), h = 유리 높이,
//     canopy = 차 대는 곳 {c: [x, z], w, d, ang(°), h} — 기둥 둘은 바깥 모서리에. skip = 그 자리에 사이트 모델이 놓은 작은 공간 상자 [x0, z0, x1, z1] (main 이 마을에서 뺌)
//     pave = 앞마당 · 차 대는 길 다각형 [[x, z]…] (판석 포장 — 동 바닥과 같은 무늬, 그 자리 나무 · 풀 없음)
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { glassMaterial } from "./materials.js";
import { shareUniforms } from "./env.js";

export function createLandmarks(list = [], { groundAt, log = () => {} } = {}) {
  const group = new THREE.Group(); group.name = "랜드마크";
  const colliders = [], zones = [];
  const fasciaMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.25, 0.18, 0.14), roughness: 0.45, metalness: 0.2 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.62, 0.6, 0.57), roughness: 0.7 });
  const frameMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.2, 0.21, 0.22), roughness: 0.4, metalness: 0.6 });
  const colMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.36, 0.27, 0.21), roughness: 0.55, metalness: 0.1 });
  const floorMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.5, 0.48, 0.45), roughness: 0.35 });
  const glass = glassMaterial({ interior: false });                 // (안을 지었으므로 밤 가짜 층 불빛 없이 — 진짜 등이 비침)
  const box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); return g; };
  const add = (geos, mat, name, col = true) => { if (!geos.length) return null; const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = name; m.castShadow = true; m.receiveShadow = true; group.add(m); if (col) colliders.push(m); return m; };

  // 로비 안 (2026-11-29): 탑 벽 나무 살 벽 · 안내 데스크(석재 상판) · 유리 쪽 소파 무리 + 낮은 탁자 · 깔개 · 화분 · 둥근 펜던트 등 · 천장 매입등 — 밤에는 등이 켜져 유리 너머로 따뜻하게
  //   P = 유리 곡선 점, back = 탑 벽 z. 곡선 안쪽 깊이 = zArc(x) − back
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2dc, emissive: 0xffd49a, emissiveIntensity: 1, roughness: 0.4 });
  lampMat.onBeforeCompile = (sh) => { shareUniforms(sh);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLamp;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.25 + 2.6 * uLamp;"); };
  lampMat.customProgramCacheKey = () => "landmark-lamp";
  // 실내 면이 밤에 등 빛을 받는 것처럼 (장면에 빛을 더하면 모든 재질 셰이더가 다시 만들어지므로 — 재질 쪽에서 색 × uLamp 를 더함, 위쪽 · 위를 보는 면은 조금 더)
  const litInside = (m, k = 0.55, key = "x") => { m.onBeforeCompile = (sh) => { shareUniforms(sh);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLiN;").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n vLiN = normalize( mat3( modelMatrix ) * objectNormal );");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLamp; varying vec3 vLiN;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLamp * ${k.toFixed(3)} * ( 0.75 + 0.45 * max( vLiN.y, 0.0 ) );`); };
    m.customProgramCacheKey = () => "landmark-lit-" + key; return m; };
  const IM = {
    wood: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.42, 0.27, 0.16), roughness: 0.55 }), 0.6, "wood"),
    stone: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.86, 0.84, 0.8), roughness: 0.25 }), 0.45, "stone"),
    fabric: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.55, 0.5, 0.44), roughness: 0.95 }), 0.55, "fab"),
    fabric2: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.18, 0.3, 0.32), roughness: 0.95 }), 0.55, "fab2"),
    rug: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.36, 0.3, 0.26), roughness: 1 }), 0.5, "rug"),
    metal: new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.12, 0.12, 0.12), roughness: 0.35, metalness: 0.8 }),
    pot: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.2, 0.19, 0.18), roughness: 0.6 }), 0.5, "pot"),
    leaf: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.13, 0.3, 0.12), roughness: 0.8 }), 0.45, "leaf"),
    ceil: litInside(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.8, 0.78, 0.74), roughness: 0.8, side: THREE.DoubleSide }), 0.3, "ceil"),
  };
  litInside(floorMat, 0.4, "floor");
  const furnish = (P, back, g0, H, name) => {
    const zArc = (x) => { for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if ((x - a.x) * (x - b.x) <= 0 && a.x !== b.x) return a.z + (b.z - a.z) * (x - a.x) / (b.x - a.x); } return back; };
    const x0 = Math.min(P[0].x, P[P.length - 1].x), x1 = Math.max(P[0].x, P[P.length - 1].x), xm = (x0 + x1) / 2;
    const B = { wood: [], stone: [], fabric: [], fabric2: [], rug: [], metal: [], pot: [], leaf: [], lamp: [] }, fy = g0 + 0.06;
    // 탑 벽 나무 살 (가운데 2/3, 0.08 폭 살 0.16 간격) + 위 · 아래 띠
    const wx0 = x0 + (x1 - x0) * 0.17, wx1 = x1 - (x1 - x0) * 0.17, wh = H - 1.2;
    B.wood.push(box(wx1 - wx0, wh, 0.04, (wx0 + wx1) / 2, fy + wh / 2, back + 0.03));
    for (let x = wx0 + 0.1; x < wx1 - 0.05; x += 0.16) B.wood.push(box(0.08, wh, 0.06, x, fy + wh / 2, back + 0.08));
    // 안내 데스크 (가운데, 탑 벽 앞 1.6m — 나무 앞판 · 석재 상판 · 밑 그림자 홈)
    const dz = back + 1.7, dw = Math.min(7, (x1 - x0) * 0.18);
    B.wood.push(box(dw, 1.0, 0.75, xm, fy + 0.58, dz)); B.metal.push(box(dw - 0.2, 0.08, 0.6, xm, fy + 0.04, dz));
    B.stone.push(box(dw + 0.1, 0.06, 0.9, xm, fy + 1.11, dz + 0.04));
    B.lamp.push(box(dw - 0.4, 0.03, 0.04, xm, fy + 0.9, dz + 0.39));                                 // 앞판 밑 간접등 줄
    // 소파 무리 (데스크 양쪽, 유리에서 1.4m 안쪽) — 소파 둘 마주 + 낮은 탁자 + 깔개
    const sofa = (cx, cz, rot, mat) => { const w = 2.2, d = 0.9, c = Math.cos(rot), s = Math.sin(rot), at = (u, v) => [cx + c * u + s * v, cz - s * u + c * v];
      const [bx, bz] = at(0, 0), [kx, kz] = at(0, -d / 2 + 0.1);
      B[mat].push(box(w, 0.42, d, bx, fy + 0.21, bz, rot)); B[mat].push(box(w, 0.42, 0.2, kx, fy + 0.63, kz, rot));
      for (const sd of [-1, 1]) { const [ax, az] = at(sd * (w / 2 - 0.08), 0); B[mat].push(box(0.16, 0.6, d, ax, fy + 0.3, az, rot)); } };
    let nG = 0;
    for (const fx of [x0 + (x1 - x0) * 0.24, x1 - (x1 - x0) * 0.24, xm]) {
      const zg = zArc(fx), depth = zg - back; if (depth < 6) continue;
      const cz = fx === xm ? (dz + 1.2 + zg - 1.4) / 2 + 0.6 : back + depth * 0.55, mat = nG % 2 ? "fabric2" : "fabric";
      if (fx === xm && zg - 1.4 - (dz + 1.2) < 3.4) continue;
      sofa(fx, cz - 1.25, 0, mat); sofa(fx, cz + 1.25, Math.PI, mat);
      B.stone.push(box(1.4, 0.06, 0.7, fx, fy + 0.42, cz)); B.metal.push(box(1.2, 0.36, 0.5, fx, fy + 0.2, cz));
      B.rug.push(box(3.6, 0.012, 4.0, fx, fy + 0.006, cz));
      nG++;
    }
    // 화분 (유리 곡선 따라 4m 마다 — 유리에서 0.9m 안쪽)
    for (let i = 2; i < P.length - 2; i += 5) {
      const px = P[i].x, pz = P[i].z - 0.9;                                                            // (곡선 안쪽 = 탑 쪽, −z)
      if (pz - back < 1.2 || Math.abs(px - xm) < 5) continue;
      const pg = new THREE.CylinderGeometry(0.3, 0.24, 0.55, 14); pg.translate(px, fy + 0.275, pz); B.pot.push(pg);
      const tg = new THREE.CylinderGeometry(0.035, 0.05, 1.3, 6); tg.translate(px, fy + 1.1, pz); B.wood.push(tg);         // 줄기 (나무 재질 묶음)
      for (const [dx, dy, dz, r] of [[0, 1.95, 0, 0.42], [0.22, 1.6, 0.12, 0.32], [-0.2, 1.7, -0.1, 0.34], [0.05, 1.35, -0.2, 0.26]]) {   // 잎 덩어리 넷 (화분 나무 — 떡갈고무나무 느낌)
        const lg = new THREE.IcosahedronGeometry(r, 2); lg.scale(1, 0.85, 1); lg.translate(px + dx, fy + dy, pz + dz); B.leaf.push(lg); }
    }
    // 둥근 펜던트 등 (가운데 셋 — 고리 + 매단 줄) · 천장 매입등 (2m 격자, 곡선 안)
    const yC = g0 + H - 0.42;
    for (const fx of [xm - (x1 - x0) * 0.2, xm, xm + (x1 - x0) * 0.2]) { const zg = zArc(fx), pz = back + (zg - back) * 0.55;
      const rg = new THREE.TorusGeometry(fx === xm ? 1.1 : 0.8, 0.045, 8, 40); rg.rotateX(Math.PI / 2); rg.translate(fx, yC - 2.2, pz); B.lamp.push(rg);
      for (const k of [0, 1, 2]) { const an = k * Math.PI * 2 / 3, rr = fx === xm ? 1.1 : 0.8, cg = new THREE.CylinderGeometry(0.006, 0.006, 2.2, 4); cg.translate(fx + Math.cos(an) * rr, yC - 1.1, pz + Math.sin(an) * rr); B.metal.push(cg); } }
    for (let x = x0 + 1.5; x < x1 - 1; x += 2.2) { const zg = zArc(x); for (let z = back + 1.2; z < zg - 0.8; z += 2.2) { const dg = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12); dg.translate(x, yC, z); B.lamp.push(dg); } }
    { const sh = new THREE.Shape(); sh.moveTo(P[0].x, -back); for (const p of P) sh.lineTo(p.x, -p.z); sh.lineTo(P[P.length - 1].x, -back); sh.closePath();   // 밝은 천장판 (지붕 판 밑 — 밖에서는 갈색 띠 위라 안 보임)
      const cg = new THREE.ShapeGeometry(sh); cg.rotateX(-Math.PI / 2); cg.translate(0, yC + 0.012, 0); add([cg], IM.ceil, `${name} 천장`, false).castShadow = false; }
    add(B.wood, IM.wood, `${name} 나무 살 · 데스크`); add(B.stone, IM.stone, `${name} 석재 상판`, false); add(B.fabric, IM.fabric, `${name} 소파`); add(B.fabric2, IM.fabric2, `${name} 소파 (청록)`);
    add(B.rug, IM.rug, `${name} 깔개`, false); add(B.metal, IM.metal, `${name} 금속`, false); add(B.pot, IM.pot, `${name} 화분`); add(B.leaf, IM.leaf, `${name} 화분 잎`, false);
    const lm = add(B.lamp, lampMat, `${name} 등`, false); if (lm) lm.castShadow = false;
    log(`${name} 안 — 소파 무리 ${nG} · 펜던트 3 · 데스크`);
  };

  for (const L of list) {
    if (L.kind !== "lobby" || !(L.arc?.length >= 2)) continue;
    // 곡선을 Catmull-Rom 으로 0.8m 마다
    const cur = new THREE.CatmullRomCurve3(L.arc.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
    const n = Math.max(8, Math.ceil(cur.getLength() / 0.8)), P = cur.getSpacedPoints(n);
    const g0 = Math.min(...P.map((p) => groundAt(p.x, p.z) ?? 2)), H = L.h ?? 7.2, back = L.back ?? P[0].z;
    const fascia = [], frames = [], glassG = [], slab = [], cols = [], soff = [], floor = [];
    // 유리 커튼월 (곡선 조각마다 판) + 세로 멀리언 1.6m · 가로 띠(층 3.6m)
    let acc = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], len = a.distanceTo(b), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, ry = Math.atan2(-(b.z - a.z), b.x - a.x);
      glassG.push(box(len + 0.02, H - 0.9, 0.04, mx, g0 + (H - 0.9) / 2, mz, ry));
      fascia.push(box(len + 0.04, 1.15, 0.32, mx, g0 + H - 0.9 + 0.575, mz, ry));                  // 위 짙은 갈색 띠 (지붕 판 끝)
      for (const y of [0.04, 3.6, H - 0.95]) frames.push(box(len + 0.02, 0.1, 0.14, mx, g0 + y, mz, ry));   // 바닥 · 층 · 위 가로 틀
      acc += len; if (acc >= 1.6) { acc -= 1.6; frames.push(box(0.09, H - 0.9, 0.16, b.x, g0 + (H - 0.9) / 2, b.z)); }
    }
    // 로비 지붕 · 바닥 판 (곡선 ~ 탑 벽 back)
    const sh = new THREE.Shape(); sh.moveTo(P[0].x, -back); for (const p of P) sh.lineTo(p.x, -p.z); sh.lineTo(P[P.length - 1].x, -back); sh.closePath();
    const roofG = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false }); roofG.rotateX(-Math.PI / 2); roofG.translate(0, g0 + H - 0.4, 0); slab.push(roofG);
    const flG = new THREE.ShapeGeometry(sh); flG.rotateX(-Math.PI / 2); flG.translate(0, g0 + 0.06, 0); floor.push(flG);
    // 차 대는 곳 캐노피 (평지붕 · 짙은 갈색 띠 · 밑면 밝게) + 바깥 모서리 네모 기둥 둘
    const C = L.canopy;
    if (C) { const ry = THREE.MathUtils.degToRad(C.ang || 0), ch = C.h ?? 5.4, gC = groundAt(C.c[0], C.c[1]) ?? g0;
      fascia.push(box(C.w, 0.75, C.d, C.c[0], gC + ch + 0.375, C.c[1], ry));
      soff.push(box(C.w - 0.3, 0.06, C.d - 0.3, C.c[0], gC + ch - 0.02, C.c[1], ry));
      const ux = Math.cos(ry), uz = -Math.sin(ry), vx = Math.sin(ry), vz = Math.cos(ry);           // (박스 rotateY 와 같은 방향)
      for (const s of [-1, 1]) { const cx = C.c[0] + ux * s * (C.w / 2 - 0.9) + vx * (C.d / 2 - 0.9), cz = C.c[1] + uz * s * (C.w / 2 - 0.9) + vz * (C.d / 2 - 0.9);
        const gg = groundAt(cx, cz) ?? gC; cols.push(box(0.75, ch - (gg - gC) + 0.05, 0.75, cx, (gg + gC + ch) / 2, cz, ry)); }
      zones.push({ x: C.c[0], z: C.c[1], r: Math.hypot(C.w, C.d) / 2 + 5 }); }
    if (L.interior !== false) furnish(P, back, g0, H, L.name || "로비");
    add(glassG, glass, `${L.name || "로비"} 유리`); add(frames, frameMat, `${L.name || "로비"} 틀`, false); add(fascia, fasciaMat, `${L.name || "로비"} 띠`); add(slab, fasciaMat, `${L.name || "로비"} 지붕`);
    add(soff, soffitMat, `${L.name || "로비"} 캐노피 밑면`, false); add(cols, colMat, `${L.name || "로비"} 기둥`); add(floor, floorMat, `${L.name || "로비"} 바닥`, false);
    const mx = P.reduce((s, p) => s + p.x, 0) / P.length, mz = (P.reduce((s, p) => s + p.z, 0) / P.length + back) / 2;
    zones.push({ x: mx, z: mz, r: Math.max(...P.map((p) => Math.hypot(p.x - mx, p.z - mz))) + 4 });
    log(`${L.name || "로비"} — 곡면 유리 ${cur.getLength().toFixed(0)}m · 높이 ${H}m${C ? " · 캐노피" : ""}`);
  }
  // 나무를 안 심을 자리 · 마을에서 뺄 상자
  const near = (x, z, pad = 0) => zones.some((q) => (x - q.x) ** 2 + (z - q.z) ** 2 < (q.r + pad) ** 2);
  const skipBox = list.flatMap((L) => L.skip || []);
  const pave = list.filter((L) => L.pave?.length > 2).map((L) => L.pave.map(([x, z]) => [x, -z]));   // 앞마당 · 차 대는 길 포장 (사이트 좌표 x · y — field.paintPlaza)
  const skip = (x, z) => skipBox.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  return { group, colliders, near, skip, pave };
}
