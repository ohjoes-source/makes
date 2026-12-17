// 발표 화면 — 밭의 비닐하우스 (2026-11-29 로드뷰 대조: 율포 둘레 밭에는 반원 비닐하우스가 줄지어 섬 — 마을골목 로드뷰)
//   지형 셰이더의 밭 필지(이랑 방향 g · 46 × 22m 필지 · parcelH 해시 0.6 ~ 0.88 = 밭)와 같은 식으로 자리를 정함 → 그 필지의 일부(해시)에 폭 6m · 높이 2.9m 터널 두 동을
//   이랑 방향으로 (10m 마디를 이어 붙임 — 마디마다 양 끝 막음 · 셰이더 1.25m 마다 아치 살 · 우윳빛 비닐 · 밑 0.8m 는 걷어 올린 옆창 그늘)
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const fract = (x) => x - Math.floor(x);
function parcelH(cx, cy) {                                     // (terrain.js parcelH · vegetation 벼와 같은 식 — Dave Hoskins hash12)
  let p0 = fract(cx * 0.1031), p1 = fract(cy * 0.1031), p2 = fract(cx * 0.1031);
  const d = p0 * (p1 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33); p0 += d; p1 += d; p2 += d;
  return fract((p0 + p1) * p2);
}

export function createGreenhouses({ field, sea = 0, blocked = null, log = () => {} }) {
  if (!field?.fieldRaw) return null;
  const R = field.rect, cs = [46, 22], seen = new Set(), spots = [];
  const farm = (x, z) => { const f = field.fieldRaw(x, z); return f && f[0] > 127 && f[2] < 100 && f[4] < 90 && f[5] < 90; };
  for (let x = R.x0 + 10; x < R.x1 - 10; x += 9) for (let z = R.z0 + 10; z < R.z1 - 10; z += 9) {
    const f = field.fieldRaw(x, z); if (!f || f[0] < 200 || f[2] > 100) continue;
    const ang = f[1] / 255 * Math.PI, dA = [Math.cos(ang), Math.sin(ang)], dB = [-dA[1], dA[0]];
    const q = [x * dA[0] + z * dA[1], x * dB[0] + z * dB[1]], cid = [Math.floor(q[0] / cs[0]), Math.floor(q[1] / cs[1])];
    const key = `${f[1]}|${cid[0]}|${cid[1]}`; if (seen.has(key)) continue; seen.add(key);
    const h = parcelH(cid[0], cid[1]); if (h < 0.6 || h >= 0.88) continue;        // 밭 필지만
    if (fract(h * 53.7) > 0.42) continue;                                          // 그중 일부
    const qc = [(cid[0] + 0.5) * cs[0], (cid[1] + 0.5) * cs[1]];
    for (const off of [-4.2, 4.2]) {
      const cy = qc[1] + off, mods = [];
      for (let m = -2; m < 2; m++) { const cx = qc[0] + (m + 0.5) * 10, wx = cx * dA[0] + cy * dB[0], wz = cx * dA[1] + cy * dB[1];
        const ok = [[0, 0], [4.8, 3.4], [-4.8, 3.4], [4.8, -3.4], [-4.8, -3.4]].every(([a, b]) => farm(wx + dA[0] * a + dB[0] * b, wz + dA[1] * a + dB[1] * b));
        const g = field.at(wx, wz); if (!ok || g == null || g < sea + 0.6 || (blocked && blocked(wx, wz, g))) { mods.length = 0; continue; } /* blocked = 브릿지 코어 둘레 · 브릿지 밑 (2026-12-03 사용자: 코어와 겹쳐 보임) */ mods.push({ x: wx, z: wz, y: g, yaw: -ang }); }
      if (mods.length >= 2) spots.push(...mods);
    }
  }
  if (!spots.length) { log("비닐하우스 0"); return null; }
  // 10m 마디 (x = 길이 방향 −5 ~ 5, 아치 폭 6 · 높이 2.9 — 위가 조금 납작한 반타원), 양 끝 막음
  const arch = new THREE.Shape(); const N = 18;
  arch.moveTo(-3, 0); for (let i = 0; i <= N; i++) { const t = Math.PI - Math.PI * i / N; arch.lineTo(Math.cos(t) * 3, Math.pow(Math.sin(t), 0.85) * 2.9); } arch.lineTo(3, 0); arch.lineTo(-3, 0);
  const tube = new THREE.ExtrudeGeometry(arch, { depth: 10, bevelEnabled: false, steps: 1, curveSegments: 1 }); tube.translate(0, 0, -5); tube.rotateY(Math.PI / 2);   // (밀어낸 방향 → x)
  const geo = mergeGeometries([tube.index ? tube.toNonIndexed() : tube]);
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8ebe6, roughness: 0.32, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => { window.__shareU?.(sh);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGL = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGL;").replace("#include <color_fragment>", `#include <color_fragment>
      { float fw = fwidth( vGL.x ) + 1e-4, rib = 1.0 - smoothstep( 0.02, 0.02 + fw * 1.5, abs( fract( vGL.x / 1.25 + 0.5 ) - 0.5 ) * 1.25 );   // 아치 살 (1.25m)
        float side = 1.0 - smoothstep( 0.75, 0.85, vGL.y );                                                                          // 밑 0.8m 걷어 올린 옆창 (안 그늘)
        float crease = 0.92 + 0.08 * sin( vGL.x * 3.1 + vGL.y * 1.7 );                                                               // 비닐 주름
        diffuseColor.rgb = mix( diffuseColor.rgb * crease, vec3( 0.28, 0.3, 0.3 ), rib * 0.8 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.2, 0.15 ), side * 0.55 ); }`);
  };
  mat.customProgramCacheKey = () => "greenhouse1";
  const m = new THREE.InstancedMesh(geo, mat, spots.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1, 1, 1);
  spots.forEach((p, i) => { M.compose(new THREE.Vector3(p.x, p.y - 0.05, p.z), Q.setFromAxisAngle(Y, p.yaw), S); m.setMatrixAt(i, M); });
  m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.name = "비닐하우스";
  log(`비닐하우스 ${spots.length}마디 (${(spots.length * 10 / 1000).toFixed(2)}km)`);
  return m;
}
