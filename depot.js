// 발표 화면 — 차고지 지하 진입 길 (출발 · 회수 날개에서 땅속 차고지로 주거동이 들어갔다 나오는 판 길).
//   2026-11-28 사용자: 그 안쪽은 주거동이 드나드는 곳이라 자연 영역이 아님 (예전엔 땅을 매끈하게 풀면서 판 벽이 바위 · 풀 비탈로 보였음).
//   → 판 길 둘레 = 콘크리트 옹벽(바닥 ~ 둘레 땅) + 옹벽 위 둘레 판 2.6m(땅 높이, 바깥 끝 턱) + 안전 난간, 바닥 = 지형이 시멘트 포장으로 (terrain.js),
//     터널과 맞닿은 변 = 터널 입구 (머리벽 · 천장까지 열린 입 · 안쪽 1.2m 에 검은 막 — 그 뒤 땅은 낮추지 않음).
//   자료 = man.depot_trench (present/server.py _depot_trench — 평탄화 계획의 열린 길 합집합 고리 · 레일 높이 선).
import * as THREE from "three";
import { shareUniforms } from "./env.js";
import { NOISE_GLSL } from "./materials.js";

const DECK = 2.6, PIECE = 1.5, NEED = 0.45, RECESS = 1.2;

function concreteMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPd; varying vec3 vWNd;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n vWPd = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWNd = normalize( mat3( modelMatrix ) * objectNormal );");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vWPd; varying vec3 vWNd; uniform float uWet; ${NOISE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        { vec3 N = normalize( vWNd ); float vert = 1.0 - smoothstep( 0.6, 0.85, abs( N.y ) );
          vec2 tg = normalize( vec2( -N.z, N.x ) + 1e-5 ); float u = dot( vWPd.xz, tg ), v = vWPd.y;
          float fw = max( fwidth( u ), fwidth( v ) ), fa = 1.0 - smoothstep( 0.03, 0.12, fw );
          // 거푸집 판 줄눈 (2.4 × 1.2m) · 폼타이 구멍 · 판마다 옅은 색 차 · 흘러내린 물때 · 아래쪽 흙때
          vec2 g = vec2( u / 2.4, v / 1.2 ), id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * vec2( 2.4, 1.2 );
          float joint = mix( 1.0, smoothstep( 0.0, 0.012 + fw, min( e.x, e.y ) ), fa * vert );
          vec2 th = abs( fract( vec2( u / 0.6, v / 0.6 ) ) - 0.5 ) * 0.6; float tie = ( 1.0 - smoothstep( 0.012, 0.02 + fw, length( th ) ) ) * fa * vert;
          float tone = 0.93 + 0.1 * fract( sin( dot( id, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
          float streak = smoothstep( 0.55, 0.9, pnoise( vec2( u * 1.7, v * 0.08 ) ) ) * vert;
          float grime = pnoise( vWPd.xz * 0.35 + v * 0.05 ) * 0.5 + 0.5;
          diffuseColor.rgb *= tone * mix( 0.72, 1.0, joint ) * ( 1.0 - 0.35 * tie ) * ( 1.0 - 0.16 * streak ) * ( 0.92 + 0.1 * grime );
          diffuseColor.rgb *= mix( 1.0, 0.88, ( 1.0 - vert ) * smoothstep( 0.4, 0.8, pnoise( vWPd.xz * 0.9 ) ) );
          diffuseColor.rgb *= mix( 1.0, 0.8, uWet ); }`);
  };
  m.customProgramCacheKey = () => "depot-concrete";
  return m;
}

export function createDepotTrench(dt, field, { log = () => {} } = {}) {
  if (!dt?.outline?.length || !field.trenchFloor) return null;
  const P = { wall: [], deck: [], dark: [], rail: [] };
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  const at = (x, z) => field.at(x, z);
  const beam = (arr, ax, az, bx, bz, y0, y1, w) => {     // 두 점 사이 가는 상자 (난간 살 · 기둥)
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = -dz / L * w / 2, nz = dx / L * w / 2;
    const c = [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]];
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; quad(arr, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]); }
    quad(arr, [c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]]);
  };
  let nWall = 0, nPortal = 0, len = 0;
  for (const ring of dt.outline) {
    const V = ring.map((e) => ({ a: [e[0], -e[1]], b: [e[2], -e[3]], top: e[4] }));
    // 변마다 바깥 법선 (안쪽 0.3m 가 판 길이면 그 반대쪽이 바깥)
    for (const e of V) {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], L = Math.hypot(dx, dz) || 1; let n = [dz / L, -dx / L];
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      if (field.trenchAt(mx - n[0] * 0.3, mz - n[1] * 0.3) !== 1 && field.trenchAt(mx + n[0] * 0.3, mz + n[1] * 0.3) === 1) n = [-n[0], -n[1]];
      e.n = n; e.L = L;
    }
    // 꼭짓점 맞춤 법선 (둘레 판 바깥 끝이 모서리에서 벌어지지 않게)
    const M = V.map((e, k) => { const p = V[(k - 1 + V.length) % V.length].n, q = e.n; let mx = p[0] + q[0], mz = p[1] + q[1]; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
      const c = Math.max(0.45, mx * q[0] + mz * q[1]); return [mx / c, mz / c]; });
    V.forEach((e, k) => {
      const ma = M[k], mb = M[(k + 1) % V.length], n = e.n, cnt = Math.max(1, Math.ceil(e.L / PIECE));
      const S = [];
      for (let s = 0; s <= cnt; s++) {
        const t = s / cnt, x = e.a[0] + (e.b[0] - e.a[0]) * t, z = e.a[1] + (e.b[1] - e.a[1]) * t;
        const ox = x + (ma[0] + (mb[0] - ma[0]) * t) * DECK, oz = z + (ma[1] + (mb[1] - ma[1]) * t) * DECK;
        const fl = field.trenchFloor(x - n[0] * 0.4, z - n[1] * 0.4)[0];
        const gs = [2.0, 2.7, 3.3].map((d) => at(x + n[0] * d, z + n[1] * d)).filter((v) => v != null);
        if (fl == null || !gs.length) { S.push(null); continue; }
        const top = Math.max(...gs) + 0.07;
        S.push({ x, z, ox, oz, fl, top, ok: top - fl > NEED });
      }
      for (let s = 0; s < cnt; s++) {
        const A = S[s], B = S[s + 1]; if (!A || !B || !A.ok || !B.ok) continue;
        len += Math.hypot(B.x - A.x, B.z - A.z);
        if (e.top > 0) {
          // 터널 입구: 머리벽(천장 ~ 둘레 판) + 열린 입 (천장 밑 · 안쪽 1.2m 에 검은 막) + 천장 밑면 · 옆 벽
          const ceil = Math.min(e.top, Math.min(A.top, B.top) - 0.5);
          quad(P.wall, [A.x, ceil, A.z], [B.x, ceil, B.z], [B.x, B.top, B.z], [A.x, A.top, A.z]);
          const rx = n[0] * RECESS, rz = n[1] * RECESS;
          quad(P.wall, [A.x, ceil, A.z], [B.x, ceil, B.z], [B.x + rx, ceil, B.z + rz], [A.x + rx, ceil, A.z + rz]);
          quad(P.dark, [A.x + rx, A.fl - 0.5, A.z + rz], [B.x + rx, B.fl - 0.5, B.z + rz], [B.x + rx, ceil + 0.05, B.z + rz], [A.x + rx, ceil + 0.05, A.z + rz]);
          if (s === 0) quad(P.wall, [A.x, A.fl - 0.3, A.z], [A.x + rx, A.fl - 0.3, A.z + rz], [A.x + rx, ceil, A.z + rz], [A.x, ceil, A.z]);
          if (s === cnt - 1) quad(P.wall, [B.x, B.fl - 0.3, B.z], [B.x + rx, B.fl - 0.3, B.z + rz], [B.x + rx, ceil, B.z + rz], [B.x, ceil, B.z]);
          nPortal++;
        } else {
          quad(P.wall, [A.x, A.fl - 0.3, A.z], [B.x, B.fl - 0.3, B.z], [B.x, B.top, B.z], [A.x, A.top, A.z]);       // 옹벽 안쪽 면
          nWall++;
        }
        quad(P.deck, [A.x, A.top, A.z], [B.x, B.top, B.z], [B.ox, B.top, B.oz], [A.ox, A.top, A.oz]);               // 둘레 판 윗면
        quad(P.deck, [A.ox, A.top, A.oz], [B.ox, B.top, B.oz], [B.ox, B.top - 1.2, B.oz], [A.ox, A.top - 1.2, A.oz]); // 바깥 끝 턱 (땅으로 내려감)
        // 안전 난간 (안쪽 끝 0.15m — 기둥 1.5m 마다 · 손잡이 1.1m · 가운데 살 0.55m)
        const ix = n[0] * 0.15, iz = n[1] * 0.15;
        beam(P.rail, A.x + ix, A.z + iz, B.x + ix, B.z + iz, A.top + 1.06, A.top + 1.12, 0.05);
        beam(P.rail, A.x + ix, A.z + iz, B.x + ix, B.z + iz, A.top + 0.53, A.top + 0.57, 0.04);
        beam(P.rail, A.x + ix - 0.03, A.z + iz, A.x + ix + 0.03, A.z + iz, A.top, A.top + 1.12, 0.06);
        if (s === cnt - 1) beam(P.rail, B.x + ix - 0.03, B.z + iz, B.x + ix + 0.03, B.z + iz, B.top, B.top + 1.12, 0.06);
      }
    });
  }
  const grp = new THREE.Group(); grp.name = "차고지 진입 길";
  const mk = (arr, mat, name, shadow = true) => { if (!arr.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; grp.add(m); return m; };
  const conc = concreteMaterial();
  const wall = mk(P.wall, conc, "옹벽"), deck = mk(P.deck, conc, "둘레 판");
  mk(P.dark, new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.DoubleSide }), "터널 안", false);
  mk(P.rail, new THREE.MeshStandardMaterial({ color: 0x8d9096, roughness: 0.45, metalness: 0.6 }), "난간");
  log(`차고지 진입 길 — 옹벽 ${nWall} · 터널 입구 ${nPortal} 조각 · 둘레 ${len.toFixed(0)}m`);
  return {
    group: grp, colliders: [wall, deck].filter(Boolean),
    near(x, z, r) { if (field.trenchAt(x, z)) return true; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; if (field.trenchAt(x + Math.cos(a) * (r + DECK), z + Math.sin(a) * (r + DECK))) return true; } return false; },
  };
}
