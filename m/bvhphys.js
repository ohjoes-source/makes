// 휴대폰판 — 동 안 체험의 부딪힘을 가벼운 BVH 방식으로 (Rapier 물리는 휴대폰에서 메모리를 0.5GB 넘게 더 써서 끔 — build.py PARAMS phys=0).
//   interior.js 는 phys(Rapier)가 있을 때만 동 안 부딪힘(벽 · 바닥 · 계단 경사판)을 만들므로, 같은 이름의 함수만 가진 작은 대리인을 넘김:
//   addStatic = 세계 좌표로 구운 사본에 BVH (player.js 가 부딪힘 목록으로 씀), setStaticEnabled = 켜고 끔 (userData.__off — player.js 규칙 PATCHES).
import * as THREE from "three";
import { buildColliders } from "../player.js";

export function bvhPhys({ colliders, player }) {
  const map = new Map();                                     // 원래 메시 → 부딪힘 사본
  const bake = (m) => {
    m.updateMatrixWorld(true);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", m.geometry.attributes.position.clone());
    if (m.geometry.index) g.setIndex(m.geometry.index.clone());
    g.applyMatrix4(m.matrixWorld); g.computeBoundingBox();
    const b = new THREE.Mesh(g); b.visible = false; b.name = "부딪힘 " + (m.name || "");
    b.userData.collideHidden = true; b.userData.__off = true; b.updateMatrixWorld(true);
    return b;
  };
  return {
    mobileBVH: true,
    async addStatic(meshes) {
      const nb = [];
      for (const m of meshes || []) { if (map.has(m) || !m.geometry?.attributes?.position) continue; const b = bake(m); map.set(m, b); nb.push(b); }
      buildColliders(nb); colliders.push(...nb);
    },
    removeStatic(meshes) {
      for (const m of meshes || []) { const b = map.get(m); if (!b) continue; map.delete(m); const i = colliders.indexOf(b); if (i >= 0) colliders.splice(i, 1); b.geometry.boundsTree = null; b.geometry.dispose(); }
    },
    setStaticEnabled(meshes, on) { for (const m of meshes || []) { const b = map.get(m); (b || m).userData.__off = !on; } },
    setTerrainEnabled() {}, setAutostep() {},
    setBody(r, h) { const P = player?.state; if (P && r > 0.1 && Math.abs(P.r - r) > 1e-3) { P.r = r; P.h = h; } },
  };
}
window.__bvhPhys = bvhPhys;
