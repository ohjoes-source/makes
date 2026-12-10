// G동 '불빛' — 밤의 유리 탑 · 유리 통로 (2026-12-09 사용자: 색칠한 종이 등처럼 보임 → 실사로)
//   유리를 통째로 칠하지 않고, 안에 실제 빛줄기(탑승 레일을 따라 놓인 선 조명)를 두고 유리 · 철골이 그 빛을 받게:
//   ① 빛줄기 메시(레일 선 조명) ② 유리 = 맑은 유리 + 빛줄기 둘레 공기의 번짐(시선과 빛줄기 사이 거리로 셈) + 빛에 가까운 판은 먼지 · 모서리가 밝아짐 + 판마다 조금 다른 반사
//   ③ 붉은 철골 = 안쪽 빛을 받는 면이 밝고 바깥은 실루엣. 낮에는 빛줄기가 꺼진 그냥 유리 · 철골.
import * as THREE from "three";
import { glassMaterial, archMaterial } from "./materials.js";
const N = 20;
export function createGGlow(pts, U) {
  if (!pts || pts.length < 6) return null;
  const P = pts.map((p) => new THREE.Vector3(...p)), L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
  // 빛줄기를 N 점으로 (탑은 곧아서 두 점이면 됨)
  const iT = P.findIndex((p, i) => i > 4 && P[Math.min(P.length - 1, i + 3)].y - p.y > 0.85 * P[Math.min(P.length - 1, i + 3)].distanceTo(p)), it = iT > 0 ? iT : P.length - 1, line = [];
  for (let k = 0; k < N - 2; k++) { const s = L[it] * k / (N - 3); let i = 0; while (i < it && L[i + 1] < s) i++; const a = P[i], b = P[Math.min(P.length - 1, i + 1)]; line.push(a.clone().lerp(b, Math.min(1, Math.max(0, (s - L[i]) / (L[i + 1] - L[i] || 1))))); }
  const top = P[P.length - 1]; line.push(top.clone(), new THREE.Vector3(top.x, 94, top.z));
  const uLine = { value: line };
  const glsl = `uniform vec3 uGL[${N}];
    float ggRay( vec3 ro, vec3 rd, float tm ) { float best = 1e9; for ( int i = 0; i < ${N - 1}; i++ ) { vec3 a = uGL[i], u = uGL[i+1] - a, w = ro - a; float B = dot( rd, u ), C = dot( u, u ), D = dot( rd, w ), E = dot( u, w ), s = clamp( ( E - B * D ) / max( C - B * B, 1e-3 ), 0.0, 1.0 ); vec3 p = a + u * s; float t = max( dot( p - ro, rd ), 0.0 ); vec3 q = ro + rd * t - p; best = min( best, dot( q, q ) ); } return sqrt( best ); }
    vec4 ggNear( vec3 x ) { float best = 1e9; vec3 bp = vec3( 0.0 ); for ( int i = 0; i < ${N - 1}; i++ ) { vec3 a = uGL[i], u = uGL[i+1] - a; vec3 p = a + u * clamp( dot( x - a, u ) / max( dot( u, u ), 1e-4 ), 0.0, 1.0 ), q = p - x; float d = dot( q, q ); if ( d < best ) { best = d; bp = q; } } return vec4( bp, best ); }`;
  const glass = glassMaterial({ glow: { glsl, uLine } }), frame = archMaterial("dong"), prev = frame.onBeforeCompile, key = frame.customProgramCacheKey;
  frame.onBeforeCompile = (sh, r) => { prev.call(frame, sh, r); sh.uniforms.uGL = uLine; sh.uniforms.uGLamp = U.uLamp;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uGLamp;\n" + glsl).replace("#include <opaque_fragment>", `if ( uGLamp > 0.001 ) { vec4 g = ggNear( vWP ); float f = dot( normalize( vWN ), normalize( g.xyz ) ); outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.74, 0.46 ) * uGLamp * ( 0.10 + 0.9 * max( f, 0.0 ) + 0.22 * pow( 1.0 - abs( f ), 2.0 ) ) * 1.4 / ( 1.0 + g.w * 0.55 ); }
      #include <opaque_fragment>`); };
  frame.customProgramCacheKey = () => (key ? key.call(frame) : "arch") + "|gglow";
  // 레일을 따라 놓인 선 조명
  const g = new THREE.Group(); g.name = "G동 빛줄기"; const c = new THREE.CatmullRomCurve3([...P.filter((_, i) => i % 5 === 0 || i === P.length - 1), new THREE.Vector3(top.x, 90, top.z)]), mat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(c, 420, 0.055, 6, false), mat); tube.frustumCulled = false; g.add(tube);
  return { glass, frame, group: g, line, update() { const k = U.uLamp.value; tube.visible = k > 0.02; mat.color.setRGB(5.5 * k, 4.1 * k, 2.6 * k); } };
}
