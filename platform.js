// 플랫폼(주거동) — 빛을 구운 실내 · 승강기 문 · 안에서 걷기 · 타입 바꾸기 (2026-12-09 사용자). 모형 = 발표/구운빛/P_<타입>.glb (present/tools/bake_platform.py).
//   좌표 = 주거동 지역 좌표 (x 가는 방향 · y 위, 레일 윗면 0 · z 오른쪽). 거실 바닥 −7.48 · 걷는 면(브릿지 · 건넘 발판) 1.5 · 승강기 = 코어의 −x 끝.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";
import { archMaterial, glassMaterial } from "./materials.js";
import { loadGLB, kindOf, mats } from "./world.js";
import { U, shareUniforms } from "./env.js";

const GIU = { uGiSky: { value: new THREE.Color() }, uGiLamp: { value: new THREE.Color() } };
const LOW = -7.48, TOP = 1.5, RISE = 9.0;                                   // 승강기: 아래 −7.5 ↔ 위 1.5
export function createPlatform({ house, urls, sound, log = () => {} }) {
  const types = Object.keys(urls || {}), cache = {}; let cur = null, gi = null;
  // 근평면 단면(E → F 투어)에서 잘린 속이 반짝이던 것 (2026-12-13 사용자): 바닥판 속의 겹친 면끼리 깊이가 같아 깜빡임 → 잘린 속(뒷면)을 4 cm 앞으로 당겨 그림 (플랫폼 재질에만 — 다른 건물은 그대로)
  const CUT_DEPTH = `{ float fd = gl_FragCoord.z;
      if ( uCutFill > 0.0 && ! gl_FrontFacing && distance( vWP, uCutAt.xyz ) < uCutAt.w ) { float nd = fd * 2.0 - 1.0, z = - projectionMatrix[3][2] / ( nd + projectionMatrix[2][2] ) + 0.04; fd = ( ( projectionMatrix[2][2] * z + projectionMatrix[3][2] ) / ( - z ) ) * 0.5 + 0.5; }
      gl_FragDepth = fd; }`;
  // 코어 속(계단실 · 승강로)은 구운 빛이 거의 0 이라 단면에서 새까맸음 (2026-12-16) → 단면을 보여 줄 때만 벽등이 있는 것처럼 밝힘 (빛은 안 더함): 2.6 m 마다 벽등 · 구석은 어둡게 · 위를 보는 면은 조금 밝게
  const uShaft = { value: 0 }, SHAFT = `if ( uShaft > 0.0 && abs( vLP.x ) < 1.478 && abs( vLP.z ) < 0.86 && vLP.y > -7.49 && vLP.y < 3.64 ) { vec3 sn = normalize( vLN ); float ly = abs( mod( vLP.y + 6.78, 2.6 ) - 1.3 ), e = min( 0.86 - abs( vLP.z ) , min( 1.478 - abs( vLP.x ), abs( vLP.x ) > 0.09 ? abs( vLP.x ) - 0.08 : 0.0 ) ), sl = ( 0.34 + 0.95 * exp( - ly * ly * 1.9 ) ) * mix( 0.55, 1.0, smoothstep( 0.0, 0.3, e + 0.04 ) ) * ( 0.82 + 0.3 * sn.y );
        gl_FragColor.rgb += vColor.rgb * vec3( 1.0, 0.9, 0.76 ) * sl * 0.62 * uShaft; }
      else if ( vLP.y > 0.2 ) { vec3 sn = normalize( vLN ); gl_FragColor.rgb += vColor.rgb * uGiSky * ( 0.42 + 0.3 * sn.y ); }`;   // 레일 위(머리칸 · 발판)는 바깥 — 구울 때 브릿지 상판이 덮은 것으로 계산돼 발판 막이벽이 새까맸음 (2026-12-16)
  const giArch = () => { if (gi) return gi; gi = archMaterial("house", GIU); const ob = gi.onBeforeCompile, ok = gi.customProgramCacheKey;
    gi.onBeforeCompile = (sh, r) => { ob.call(gi, sh, r); sh.uniforms.uShaft = uShaft; sh.fragmentShader = "uniform mat4 projectionMatrix; uniform float uShaft;\n" + sh.fragmentShader.replace(/\}\s*$/, SHAFT + (window.__MOBILE ? "" : CUT_DEPTH) + "\n}"); };
    gi.customProgramCacheKey = () => ok() + "-cd4"; return gi; };
  const CUT_FILL = "if ( uCutFill > 0.0 && ! gl_FrontFacing ) gl_FragColor.rgb = mix( gl_FragColor.rgb, uCutCol, uCutFill );";   // 가구 · 승강기 칸도 잘린 속을 칠함
  const giStd = (o) => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = (sh) => { shareUniforms(sh); Object.assign(sh.uniforms, GIU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 _gi0; attribute vec4 _gi1; varying vec4 vGi0; varying vec4 vGi1;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGi0 = _gi0 * _gi0 * 2.0; vGi1 = _gi1 * _gi1 * 2.0;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vGi0; varying vec4 vGi1; uniform vec3 uGiSky, uGiLamp;").replace("#include <aomap_fragment>", "#include <aomap_fragment>\n" + GI_FRAG)
        .replace("#include <common>", "#include <common>\nuniform float uCutFill; uniform vec3 uCutCol;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\n" + CUT_FILL); };
    m.customProgramCacheKey = () => "plat-std2" + (o.map ? 1 : 0); return m; };
  const steel = new THREE.MeshStandardMaterial({ color: 0x9a9da1, roughness: 0.34, metalness: 0.85 }), dark = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.4 }), led = new THREE.MeshBasicMaterial({ color: 0xff9a5c }), white = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.42, 1.28) }), dglass = new THREE.MeshStandardMaterial({ color: 0x0d1316, roughness: 0.08, metalness: 0.2 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.5, metalness: 0.25, emissive: 0x6f675a, emissiveIntensity: 0.55 });
  cabMat.onBeforeCompile = (sh) => { shareUniforms(sh); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uCutFill; uniform vec3 uCutCol;").replace("#include <dithering_fragment>", "#include <dithering_fragment>\n" + CUT_FILL); }; cabMat.customProgramCacheKey = () => "plat-cab";
  // 플랫폼 유리 (2026-12-15 사용자: 내부를 더 리얼하게): 공용 유리(짙은 불투명 0.42)는 안에서 보면 바깥이 잿빛으로 죽어 보임 → 카메라가 안에 있으면 맑게(0.07), 밖에서는 하늘이 비치는 유리로
  const uSeen = { value: 0 }; let paneM = null; const clearPane = () => { if (paneM) return paneM; paneM = glassMaterial({ interior: false, seen: uSeen }); paneM.color.setRGB(0.1, 0.14, 0.15); return paneM; };
  const _cl = new THREE.Vector3(), paneFit = function (r, s, cam) { _cl.setFromMatrixPosition(cam.matrixWorld); this.worldToLocal(_cl); const d = Math.max(Math.abs(_cl.x) - 6.6, Math.abs(_cl.z) - 3.3, Math.abs(_cl.y + 6.2) - 1.7, 0), k = Math.min(1, d / 1.6); paneM.opacity = 0.07 + 0.27 * k; paneM.envMapIntensity = 0.7 + 1.0 * k; uSeen.value = 1 - 0.75 * k; paneM.uniformsNeedUpdate = true; };
  const box = (w, h, d, x, y, z, m, par) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  // ── 문 (승강장 문 두 층 · 승강기 칸 문 · 계단실 문) ──
  const doors = new THREE.Group(); doors.name = "플랫폼 문"; const leaf = { low: [], top: [], cab: [] };
  for (const [k, y] of [["low", LOW], ["top", TOP]]) {
    for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(-1.5, y, s * 0.225); box(0.045, 2.1, 0.45, 0, 1.05, 0, steel, g); box(0.05, 1.5, 0.05, 0, 1.1, s * 0.12, dglass, g); box(0.052, 2.1, 0.008, 0, 1.05, -s * 0.222, dark, g); g.userData.z = s; doors.add(g); leaf[k].push(g); }
    for (const s of [-1, 1]) box(0.16, 2.16, 0.06, -1.62, y + 1.08, s * 0.475, steel, doors); box(0.16, 0.08, 1.02, -1.62, y + 2.15, 0, steel, doors); box(0.2, 0.02, 0.96, -1.56, y + 0.0, 0, dark, doors);
    box(0.03, 0.22, 0.09, -1.645, y + 1.15, 0.68, dark, doors); for (const dy of [0.05, -0.05]) box(0.012, 0.03, 0.03, -1.664, y + 1.15 + dy, 0.68, led, doors); box(0.02, 0.1, 0.26, -1.64, y + 2.28, 0, dark, doors); box(0.01, 0.04, 0.1, -1.652, y + 2.28, 0, led, doors);
    { const g = new THREE.Group(); g.position.set(1.56, y, 0); box(0.05, 2.1, 0.9, 0, 1.05, 0, dark, g); box(0.056, 1.5, 0.16, 0, 1.2, 0.2, dglass, g); box(0.09, 0.03, 0.14, 0.03, 1.0, -0.33, steel, g); doors.add(g); for (const s of [-1, 1]) box(0.16, 2.14, 0.05, 1.6, y + 1.07, s * 0.47, dark, doors); }
  }
  const cab = new THREE.Group(); cab.name = "주거동 승강기 칸";
  const cabFit = new THREE.Group(); for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(-1.425, -7.5, s * 0.225); box(0.03, 2.1, 0.45, 0, 1.05, 0, steel, g); cabFit.add(g); leaf.cab.push(g); g.userData.z = s; }
  box(0.7, 0.015, 0.16, -0.85, -5.31, 0, white, cabFit); for (const s of [-1, 1]) box(0.9, 0.035, 0.03, -0.86, -6.55, s * 0.6, steel, cabFit); box(0.02, 0.5, 0.18, -0.36, -6.2, 0.25, dark, cabFit); for (const sx of [-1.3, -0.4]) for (const s of [-1, 1]) box(0.03, 1.9, 0.02, sx, -6.4, s * 0.64, white, cabFit); for (const dy of [0.12, 0, -0.12]) box(0.01, 0.04, 0.04, -0.374, -6.2 + dy, 0.25, led, cabFit);
  const lift = { y: 0, low: 0, top: 0 };
  function setLift(o) { Object.assign(lift, o); const open = (g, k) => { g.position.z = g.userData.z * (0.225 + 0.42 * k); }; leaf.low.forEach((g) => open(g, lift.low)); leaf.top.forEach((g) => open(g, lift.top)); leaf.cab.forEach((g) => open(g, lift.y < 0.5 ? lift.low : lift.y > RISE - 0.5 ? lift.top : 0)); cab.position.y = lift.y; }

  // ── 모형 ──
  function build(root, name) {
    const by = { arch: [], glass: [], cab: [], light: [] }, solo = [], M = mats(), solid = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!o.isMesh) return; const ex = { ...(o.parent?.userData || {}), ...o.userData }, lay = ex.layer || "", c = ex.color || [230, 230, 230, 255], g = o.geometry, n = g.attributes.position.count;
      if (!/밑면 목재 살|목재 루버|레일연결부|회전축|회전계단|엘리베이터|등$/.test(lay) && !ex.decor && !/plant|lamp|picture|clock/.test(ex.asset || "")) { const q = g.index ? g.toNonIndexed() : g; solid.push(q.attributes.position.array); }
      if (ex.asset) { const m = giStd({ color: o.material.color, map: o.material.map || null, roughness: ex.rough ?? 0.6, metalness: ex.metal ?? 0, side: THREE.DoubleSide }); if (!g.attributes._gi0) return; const s = new THREE.Mesh(g, m); s.castShadow = s.receiveShadow = true; s.name = "주거동 가구 " + ex.asset; solo.push(s); return; }
      if (!g.attributes.normal) g.computeVertexNormals(); if (lay === "등") { g.computeVertexNormals(); by.light.push(clean(g, ["position", "normal"])); return; }
      const col = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace), kk = kindOf(lay, col, "house"), C = new Uint8Array(n * 3), K = new Uint8Array(n).fill(kk); for (let i = 0; i < n; i++) { C[i * 3] = Math.round(col.r * 204); C[i * 3 + 1] = Math.round(col.g * 204); C[i * 3 + 2] = Math.round(col.b * 204); }
      const q = g.clone(); q.setAttribute("color", new THREE.BufferAttribute(C, 3, true)); q.setAttribute("aKind", new THREE.BufferAttribute(K, 1));
      if (name === "원형" && lay === "가구 (나무)" && q.index) { const I = q.index.array, pp = q.attributes.position, J = []; for (let i = 0; i < I.length; i += 3) { const m = (f) => (pp[f](I[i]) + pp[f](I[i + 1]) + pp[f](I[i + 2])) / 3, x = m("getX"), y = m("getY"), z = m("getZ"); if (x > -4.15 && x < -3.6 && z > 1.2 && z < 1.53 && y > -7.5 && y < -6.78) continue; J.push(I[i], I[i + 1], I[i + 2]); } q.setIndex(J); }   // 경사로 턱의 처음이 접혀 꼬인 조각
      // (문짝 · 문간 = 색 247 인 덩어리 — 콘크리트 판 이음을 안 넣고 칠 그대로, 2026-12-15 사용자) 흰 외장의 바깥 면 = 흰 콘크리트 판(종류 15, materials.js) · 안쪽 면은 실내 칠 그대로 (2026-12-15 사용자: 바깥이 덜 사실적) — 두 종류가 한 삼각형에 섞이지 않게 걸친 점은 둘로
      if (name === "자하A" && /GRC/.test(lay) && c[0] !== 247 && q.index) { const P = q.attributes.position, I = q.index.array, out = new Uint8Array(I.length / 3), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(); for (let t = 0; t < out.length; t++) { A.fromBufferAttribute(P, I[t * 3]); B.fromBufferAttribute(P, I[t * 3 + 1]).sub(A); D.fromBufferAttribute(P, I[t * 3 + 2]).sub(A); B.cross(D).normalize(); const ax = A.x - Math.max(-3.2, Math.min(3.2, A.x)), l = Math.hypot(ax, A.z) || 1, r = (B.x * ax + B.z * A.z) / l; out[t] = r > -0.25 || (B.y > 0.6 && A.y > -4.35) ? 1 : 0; }
        const use = new Uint8Array(n); for (let t = 0; t < out.length; t++) for (let k = 0; k < 3; k++) use[I[t * 3 + k]] |= out[t] ? 2 : 1; const dup = new Map(), src = []; for (let i = 0; i < n; i++) if (use[i] === 3) { dup.set(i, n + src.length); src.push(i); }
        for (const k of Object.keys(q.attributes)) { const a = q.attributes[k], s = a.itemSize, X = new a.array.constructor((n + src.length) * s); X.set(a.isInterleavedBufferAttribute ? a.clone().array : a.array); src.forEach((i, m) => { for (let c = 0; c < s; c++) X[(n + m) * s + c] = X[i * s + c]; }); q.setAttribute(k, new THREE.BufferAttribute(X, s, a.normalized)); }
        const J = new Uint32Array(I.length), K2 = q.attributes.aKind.array; for (let t = 0; t < out.length; t++) for (let k = 0; k < 3; k++) { const i = I[t * 3 + k], v = out[t] && dup.has(i) ? dup.get(i) : i; J[t * 3 + k] = v; if (out[t]) K2[v] = 15; } q.setIndex(new THREE.BufferAttribute(J, 1)); }
      const glass = /유리/.test(lay); if (!q.attributes._gi0 && !glass) { const z = new Uint8Array(n * 4).fill(150); q.setAttribute("_gi0", new THREE.BufferAttribute(z, 4, true)); q.setAttribute("_gi1", new THREE.BufferAttribute(z.slice().fill(90), 4, true)); }
      by[glass ? "glass" : ex.cab ? "cab" : "arch"].push(clean(q, glass ? ["position", "normal", "color", "aKind"] : ["position", "normal", "color", "aKind", "_gi0", "_gi1"]));  if (lay === "오크 마루") by.arch[by.arch.length - 1].userData.oak = true; });
    function clean(g, keep) { const q = new THREE.BufferGeometry(); for (const k of keep) { const a = g.attributes[k]; q.setAttribute(k, a.isInterleavedBufferAttribute ? a.clone() : a); } if (g.index) q.setIndex(Array.from(g.index.array)); else { q.setIndex([...Array(g.attributes.position.count).keys()]); } return q; }
    // 세 번째 플랫폼: 현관 단과 경사로가 4cm 어긋나 이음매 안이 들여다보이던 것 — 그 자리를 마루로 이어 막음 (2026-12-13)
    if (name === "원형") { const src = by.arch.find((g) => g.userData.oak); if (src) { const pa = src.attributes.position; let bi = 0, bd = 1e9; for (let i = 0; i < pa.count; i++) { const d = (pa.getX(i) + 4.3) ** 2 + (pa.getZ(i) - 1.9) ** 2 + (pa.getY(i) + 6.9) ** 2 * 4; if (d < bd) { bd = d; bi = i; } }
      const L = [[-3.60, 1.46, -6.8435], [-3.74, 1.40, -6.8435], [-3.886, 1.313, -6.8435], [-4.036, 1.250, -6.856], [-4.20, 1.186, -6.883], [-4.45, 1.13, -6.966]], R = [[-3.60, 2.45, -6.8435], [-3.74, 2.45, -6.8435], [-3.886, 2.43, -6.8435], [-4.036, 2.38, -6.854], [-4.20, 2.31, -6.866], [-4.45, 2.17, -6.911]], pos = [], nor = [], quad = (a, b, c, d) => { const u = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize(); for (const q of [a, b, c, a, c, d]) { pos.push(q.x, q.y, q.z); nor.push(u.x, u.y, u.z); } }, V = (q, y = q[2]) => new THREE.Vector3(q[0], y, q[1]);
      for (let i = 0; i < L.length - 1; i++) { quad(V(L[i]), V(L[i + 1]), V(R[i + 1]), V(R[i])); quad(V(L[i], -7.48), V(L[i + 1], -7.48), V(L[i + 1]), V(L[i])); } quad(V(L[0]), V([-3.60, 1.5, -6.8435]), V([-3.60, 1.5, -7.48]), V(L[0], -7.48));
      const g = new THREE.BufferGeometry(), n = pos.length / 3; g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3)); for (const k of ["color", "aKind", "_gi0", "_gi1"]) { const A = src.attributes[k], c = A.itemSize, B = new A.array.constructor(n * c); for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) B[i * c + j] = A.array[bi * c + j]; g.setAttribute(k, new THREE.BufferAttribute(B, c, A.normalized)); } g.setIndex([...Array(n).keys()]); by.arch.push(g); } }
    const P = { name, main: [], cab: null }, pane = clearPane(), mk = (list, m, nm, cast) => { if (!list.length) return null; const g = mergeGeometries(list); if (!g) { console.warn("[플랫폼] 합치지 못함", nm); return null; } const o = new THREE.Mesh(g, m); o.name = nm; o.castShadow = cast; o.receiveShadow = true; return o; };
    const a = mk(by.arch, giArch(), "주거동 paint", true), gl = mk(by.glass, pane, "주거동 glass", false), lt = mk(by.light, white, "주거동 등", false); if (gl) gl.onBeforeRender = paneFit; P.main = [a, gl, lt, ...solo].filter(Boolean); P.cab = mk(by.cab, cabMat, "주거동 칸", true);
    let N = 0; for (const s of solid) N += s.length; const A = new Float32Array(N); let o = 0; for (const s of solid) { A.set(s, o); o += s.length; } const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.BufferAttribute(A, 3)); P.bvhGeo = cg; return P;
  }
  function load(name) { if (!urls[name]) return Promise.resolve(null); return (cache[name] ||= loadGLB(urls[name]).then((r) => { const t0 = performance.now(), P = build(r.scene || r, name); log(`플랫폼 ${name} ${Math.round(performance.now() - t0)}ms`); return P; }).catch((e) => { console.warn("[발표] 플랫폼 모형을 못 읽음", name, e); cache[name] = null; return null; })); }
  async function swap(name) { if (cur?.name === name) return true; want = name; const P = await load(name); if (!P || want !== name) return false; if (!window.__KEEP_HOUSE) { for (const c of [...house.children]) house.remove(c); for (const m of P.main) house.add(m); } cab.clear(); if (P.cab) cab.add(P.cab); cab.add(cabFit); house.add(cab, doors); cur = window.__KEEP_HOUSE && window.__mcol ? (P.__kh ||= (() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(window.__mcol(), 3)); return { ...P, bvhGeo: g, bvh: null }; })()) : P; api.onSwap?.(name); return true; }
  let want = null;
  function sky() { const dn = 1 - Math.min(1, U.uNight?.value || 0); GIU.uGiSky.value.copy(U.uFogColor.value).lerp(_w.setRGB(0.55, 0.62, 0.72).multiplyScalar(0.9 * dn), 0.5).multiplyScalar(1.05); GIU.uGiLamp.value.setRGB(1, 0.93, 0.83).multiplyScalar(0.75 + 0.75 * (U.uLamp?.value || 0)); }
  const _w = new THREE.Color();

  // ── 안에서 걷기 (지역 좌표) ──
  const keys = new Set(), W = { on: false, pos: new THREE.Vector3(-3, LOW, 0), yaw: Math.PI, pitch: -0.04, vy: 0, bob: 0, anim: null };
  addEventListener("keydown", (e) => { if (W.on) keys.add(e.code); }); addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
  const ray = new THREE.Ray(), hit = (ox, oy, oz, dx, dy, dz, far) => { if (!cur) return null; cur.bvh ||= new MeshBVH(cur.bvhGeo, { maxLeafTris: 12 }); ray.origin.set(ox, oy, oz); ray.direction.set(dx, dy, dz); const h = cur.bvh.raycastFirst(ray, THREE.DoubleSide); return h && h.distance < far ? h.distance : null; };
  const floor = (x, y, z, up = 0.45, dn = 1.2) => { if (cabIn(x, z) && Math.abs(y - (LOW + lift.y)) < 0.6) return LOW + lift.y; const d = hit(x, y + up, z, 0, -1, 0, up + dn); return d == null ? null : y + up - d; };
  const cabIn = (x, z) => x > -1.62 && x < -0.3 && Math.abs(z) < 0.5;
  const R = 0.24;
  function blocked(x, z, dx, dz) { for (const h of [0.35, 0.95, 1.5]) for (const a of [0, 0.7, -0.7]) { const c = Math.cos(a), s = Math.sin(a), ux = dx * c - dz * s, uz = dx * s + dz * c, d = hit(x, W.pos.y + h, z, ux, 0, uz, R + 0.12); if (d != null) return true; }
    const nx = x + dx * 0.3, nz = z + dz * 0.3; if (nx > -1.75 && x <= -1.6 && Math.abs(nz) < 0.6) { const k = W.pos.y < -3 ? lift.low : lift.top; if (k < 0.8) return true; } if (nx < 1.75 && x >= 1.7 && Math.abs(nz) < 0.6) return true; return false; }
  function moveTo(x, z) { const f = floor(x, W.pos.y, z); if (f == null || f - W.pos.y > 0.42 || f - W.pos.y < -0.75) return false; W.pos.x = x; W.pos.z = z; W.fy = f; return true; }
  // 승강기 타기: 문 열림 → 들어감 → 닫힘 → 오르내림 → 열림 → 나옴
  function ride() { if (W.anim) return; const up = W.pos.y < -3, x0 = W.pos.x, z0 = W.pos.z; sound?.ding?.(); W.anim = { t: 0, up, x0, z0, yaw0: W.yaw, dinged: false }; }
  const sm = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  function animStep(dt) { const a = W.anim; a.t += dt; const t = a.t, up = a.up, o1 = sm(0, 0.8, t), c1 = sm(1.9, 2.6, t), r = sm(2.7, 6.0, t), o2 = sm(6.1, 6.9, t), c2 = sm(8.2, 9, t), y = up ? r * RISE : (1 - r) * RISE, here = o1 * (1 - c1), there = o2 * (1 - c2);
    const call = sm(-0.5, 0.2, t); setLift({ y: t < 0.1 ? (up ? 0 : RISE) : y, low: up ? here : there, top: up ? there : here }); void call;
    const inn = sm(0.7, 1.8, t), out = sm(6.8, 8.0, t); W.pos.x = a.x0 + (-0.85 - a.x0) * inn + (-2.3 + 0.85) * out; W.pos.z = a.z0 * (1 - inn); W.pos.y = (up ? LOW : TOP) * (1 - (t > 2.65 ? 1 : 0)) + (t > 2.65 ? LOW + y : 0); if (t > 6.05) W.pos.y = up ? TOP : LOW;
    const turn = sm(2.4, 4.2, t), y0 = norm(a.yaw0); W.yaw = y0 + norm(-Math.PI / 2 - y0) * sm(0.2, 1.4, t) * (1 - turn) + norm(Math.PI / 2 - y0) * turn; if (t > 6.0 && !a.dinged) { a.dinged = true; sound?.ding?.(); } if (t > 9) { W.anim = null; W.yaw = norm(W.yaw); } }
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function step(dt) {                                                          // yaw: 0 = −z 쪽(왼쪽)을 봄 · −π/2 = +x(가는 쪽)
    if (W.anim) { animStep(dt); return; }
    let f = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0), s = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    if (f || s) { const l = Math.hypot(f, s), v = (keys.has("ShiftLeft") ? 3 : 1.7) * dt, dx = (-Math.sin(W.yaw) * f + Math.cos(W.yaw) * s) / l, dz = (-Math.cos(W.yaw) * f - Math.sin(W.yaw) * s) / l; const go = (ux, uz, k) => { const m = Math.hypot(ux, uz); if (m < 0.05 || blocked(W.pos.x, W.pos.z, ux / m, uz / m)) return false; return moveTo(W.pos.x + ux * v * k, W.pos.z + uz * v * k); };
      if (go(dx, dz, 1) || go(dx, 0, 1) || go(0, dz, 1)) W.bob += v * 6.5; }
    const fl = floor(W.pos.x, W.pos.y, W.pos.z); if (fl != null) W.pos.y += (fl - W.pos.y) * Math.min(1, dt * 12);
    if (W.pos.y > 0 && cabIn(W.pos.x, W.pos.z)) ride();
  }
  const nearLift = () => W.on && !W.anim && Math.hypot(W.pos.x + 2.1, W.pos.z) < 1.15 && (W.pos.y < -5 || W.pos.y > 0);
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();
  function camera(cam) { house.updateMatrixWorld(); cam.position.set(W.pos.x, W.pos.y + 1.58 + Math.sin(W.bob) * 0.012, W.pos.z).applyMatrix4(house.matrixWorld); _e.set(W.pitch, W.yaw, 0, "YXZ"); cam.quaternion.setFromEuler(_e).premultiply(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), house.rotation.y)); }
  const api = { types, floorAt: (x, z) => { const d = hit(x, -5.7, z, 0, -1, 0, 3); return d == null ? null : -5.7 - d; }, load, swap, setLift, lift, doors, cab, sky, walk: W, step, ride, nearLift, camera, atTop: () => W.pos.y > 0, look(dx, dy) { W.yaw -= dx; W.pitch = THREE.MathUtils.clamp(W.pitch - dy, -1.25, 1.25); }, start(x = -3.1, z = 0.6) { W.on = true; W.anim = null; W.pos.set(x, LOW, z); const f = floor(x, LOW, z, 0.9, 1.2); if (f != null) W.pos.y = f; W.yaw = Math.PI / 2; W.pitch = -0.05; }, stop() { W.on = false; keys.clear(); }, current: () => cur?.name || null, ready: () => !!cur };
  // 길이 방향 단면의 잘린 면 (발표/구운빛/플랫폼단면.json ← present/tools/platform_section.py) — side = 카메라가 있는 쪽(±1), 0 이면 감춤
  const SEC = { G: new THREE.Group(), data: undefined, key: "", m: {} }; SEC.G.name = "플랫폼 단면"; const secCol = { rc: 0x16181b, metal: 0x7d8388, floor: 0x8a5d33, wood: 0xb58752, soft: 0x8d8073 };
  const secLoad = () => { if (SEC.data === undefined) { SEC.data = null; fetch("/data/발표/구운빛/플랫폼단면.json").then((r) => (r.ok ? r.json() : null)).then((j) => { SEC.data = j; }).catch(() => 0); } };
  api.sectionReady = () => { secLoad(); return !!SEC.data?.[cur?.name]; }; api.sectionZ = () => SEC.data?.zc || 0.34;
  api.section = (side) => { const k = side ? cur?.name + side : ""; if (k === SEC.key) return; SEC.key = k; for (const o of SEC.G.children) o.geometry.dispose(); SEC.G.clear(); const L = side && SEC.data?.[cur?.name]?.[side]; uShaft.value = L ? 1 : 0; if (!L) { house.remove(SEC.G); return; }
    for (const [c, V, I] of L) { const n = V.length / 2, P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = V[i * 2]; P[i * 3 + 1] = V[i * 2 + 1]; P[i * 3 + 2] = SEC.data.zc * side; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setIndex(I); SEC.G.add(new THREE.Mesh(g, (SEC.m[c] ||= new THREE.MeshBasicMaterial({ color: secCol[c] || 0x202326, side: THREE.DoubleSide })))); }
    house.add(SEC.G); };
  setLift(lift); return api;
}
export const GI_FRAG = `{ vec3 gE = uGiSky * vGi0.rgb + uGiLamp * vGi1.rgb; gE = mix( vec3( dot( gE, vec3( 0.3, 0.59, 0.11 ) ) ), gE, 0.5 ); gE *= mix( 1.8, 1.0, smoothstep( 0.04, 0.34, vGi1.a ) ); reflectedLight.indirectDiffuse = material.diffuseColor * gE; reflectedLight.indirectSpecular *= clamp( 0.14 + 1.5 * vGi1.a + 0.25 * dot( vGi1.rgb, vec3( 0.33 ) ), 0.0, 1.0 ); }`;
