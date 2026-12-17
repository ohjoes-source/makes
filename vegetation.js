// 발표 화면 — 나무 · 풀.
//   나무 = ez-tree (Daniel Greenheck, MIT — dashboard/vendor/ez-tree) 로 해송 · 활엽수 · 덤불 몇 가지를 만들고 인스턴스로 심음:
//     ① 사이트의 '3D_mesh_나무'(줄기 · 머리 덩어리 794 → 나무 자리 ~400) 자리 · 높이 그대로
//     ② 지형의 풀밭 · 숲 얼룩(높고 기울기 작은 곳)에 숲을 채움 (도로 · 보도 · 물 · 건물 둘레 빼고)
//   잎 = 알파 테스트 카드 (MSAA 알파 투 커버리지), 법선 = 나무 머리 가운데에서 바깥으로(부드러운 덩어리 빛), 바람에 흔들림.
//   풀 = ez-tree 데모의 grass.glb(교차 카드 6삼각형, MIT)를 카메라 둘레 70m 에만 — 걷거나 탈 때. 지형 높이 텍스처로 올려 놓음.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Tree } from "./vendor/ez-tree/ez-tree.es.js";
import { U, shareUniforms, noEdge } from "./env.js";

// 흔들림 세기 — 0 = 나무 · 풀이 가만히 (2026-11-26 사용자: 조경이 계속 움직이지 않게). 다시 켜려면 1.
const SWAY = 0;
const WIND_GLSL = /* glsl */`
uniform float uTime; uniform float uWindK;
vec3 windOf( vec3 wp, float h ) {                         // uWindK = 설정의 바람 세기 (잔잔 ≈ 1 · 폭풍 ≈ 2.2)
  float ph = dot( wp.xz, vec2( 0.11, 0.07 ) ), tt = uTime * ( 0.8 + 0.2 * uWindK );
  return vec3( sin( tt * 1.3 + ph ) * 0.6 + sin( tt * 2.7 + ph * 1.7 ) * 0.25 * uWindK, 0.0, cos( tt * 1.1 + ph * 1.3 ) * 0.45 ) * h * uWindK * float( ${SWAY} );
}`;

// 나무 모양 ↔ 그림 카드가 바뀌는 거리 (모양은 uTreeFade.x 부터 14m 에 걸쳐 흩뿌려 사라지고, 카드는 그만큼 나타남) · uTreeCam = 보는 카메라 자리 (그림자 · 반사 패스에서도 같은 값)
//   (2026-12-12 사용자: 자세한 나무가 보이는 거리를 두 배로) 자세한 모양 → uTreeMid 부터 10m 에 걸쳐 → 중간 모양(잎 1/3 을 크게 · 큰 가지만) → uTreeFade 부터 14m 에 걸쳐 → 그림 카드
const TU = { uTreeFade: { value: 110 }, uTreeMid: { value: 44 }, uTreeCam: { value: new THREE.Vector3() } }, CARD_SH = { uTreeFade: { value: 42 }, uTreeMid: TU.uTreeMid, uTreeCam: TU.uTreeCam };   // CARD_SH = 그림 카드가 그림자를 드리우기 시작하는 거리 (그 안은 자세한 모양이 드리움)
const FADE_VS = `uniform vec3 uTreeCam; varying float vTD;`;
const FADE_FS = `uniform float uTreeFade; uniform float uTreeMid; varying float vTD;
  float treeIGN() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ); }`;
// 만든 ez-tree → { branch: geo, leaf: geo, bmat, lmat, h } — 높이 1 로 맞춤
function makeVariant(preset, seed, tweak = (o) => o) {
  const t = new Tree();
  t.loadPreset(preset);
  t.options.seed = seed;
  tweak(t.options);
  t.generate();
  const bg = t.branchesMesh.geometry, lg = t.leavesMesh.geometry;
  bg.computeBoundingBox(); lg.computeBoundingBox();
  const box = bg.boundingBox.clone().union(lg.boundingBox), h = box.max.y - box.min.y;
  const s = 1 / h, m = new THREE.Matrix4().makeScale(s, s, s).premultiply(new THREE.Matrix4().makeTranslation(0, -box.min.y * s, 0));
  bg.applyMatrix4(m); lg.applyMatrix4(m);
  // 잎 법선: 머리 가운데에서 바깥으로 (카드마다 제각각 빛나는 것을 막음)
  lg.computeBoundingBox(); const cc = lg.boundingBox.getCenter(new THREE.Vector3());
  const p = lg.attributes.position, n = lg.attributes.normal || new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(cc); v.y *= 0.6; v.normalize(); n.setXYZ(i, v.x, v.y + 0.25, v.z); }
  lg.setAttribute("normal", n); n.needsUpdate = true;
  const bm = t.branchesMesh.material, lm = t.leavesMesh.material;
  const bmat = new THREE.MeshStandardMaterial({ map: bm.map, normalMap: bm.normalMap, roughness: 0.9, color: 0xb8b0a8 });
  const lmat = new THREE.MeshStandardMaterial({ map: lm.map, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75, color: 0xb8d0a0 });
  const bmid = bmat.clone(), lmid = lmat.clone();
  for (const mt of [bmat, lmat, bmid, lmid]) {
    const mid = mt === bmid || mt === lmid, isLeaf = mt === lmat || mt === lmid;
    mt.onBeforeCompile = (sh) => {
      shareUniforms(sh); Object.assign(sh.uniforms, TU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${WIND_GLSL}\n${FADE_VS}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          { vec4 ip = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); float hh = clamp( position.y, 0.0, 1.0 ); transformed += windOf( ip.xyz, hh * hh * 0.02 ) / max( 0.5, length( instanceMatrix[1].xyz ) ) * 6.0; vTD = distance( ip.xz, uTreeCam.xz ); }`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${FADE_FS}`)
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + (mid ? " float tI = treeIGN(); if ( tI >= smoothstep( uTreeMid, uTreeMid + 10.0, vTD ) || tI < smoothstep( uTreeFade, uTreeFade + 14.0, vTD ) ) discard;" : " if ( treeIGN() < smoothstep( uTreeMid, uTreeMid + 10.0, vTD ) ) discard;"));
      // 잎 뒤에서 해가 비칠 때 살짝 밝게 (얇은 잎 투과)
      if (isLeaf) sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
          { vec3 vd = normalize( vViewPosition ); outgoingLight += diffuseColor.rgb * 0.25 * pow( max( dot( vd, normalize( ( viewMatrix * vec4( uSunDir, 0.0 ) ).xyz ) ), 0.0 ), 3.0 ); }
          #include <opaque_fragment>`);
    };
    mt.customProgramCacheKey = () => `tree3-${isLeaf ? "leaf" : "bark"}${mid ? "-m" : ""}`;
    noEdge(mt);
  }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lm.map, alphaTest: 0.45, side: THREE.DoubleSide });
  // 중간 모양: 잎은 셋 중 하나만 1.65 배로, 가지는 앞쪽(줄기 → 큰 가지 차례로 만들어짐) 절반
  const lgM = lg.clone(), bgM = bg.clone();
  { const q = p.count / 4, dbl = 2, keep = [], P2 = lgM.attributes.position, c = new THREE.Vector3(); let ok = Number.isInteger(q) && lg.index.count === q * 6;
    if (ok) { for (let i = 0; i < q; i++) { if (Math.floor(i / dbl) % 3) continue; c.set(0, 0, 0); for (let k = 0; k < 4; k++) { v.fromBufferAttribute(p, i * 4 + k); c.add(v); } c.multiplyScalar(0.25); for (let k = 0; k < 4; k++) { v.fromBufferAttribute(p, i * 4 + k).sub(c).multiplyScalar(1.65).add(c); P2.setXYZ(i * 4 + k, v.x, v.y, v.z); } for (let k = 0; k < 6; k++) keep.push(lg.index.getX(i * 6 + k)); } lgM.setIndex(keep); }
    const n2 = Math.floor(bg.index.count * 0.5 / 3) * 3, J = []; for (let i = 0; i < n2; i++) J.push(bg.index.getX(i)); bgM.setIndex(J); }
  return { branchM: bgM, leafM: lgM, bmid, lmid, trisM: (bgM.index.count + lgM.index.count) / 3, branch: bg, leaf: lg, bmat, lmat, depth, tris: (bg.index.count + lg.index.count) / 3, preset };
}

// 나무 하나를 옆에서 그린 그림(512², 알파) → 교차 카드 2장. 카드 법선은 위로 기울여(멀리서 덩어리 빛)
function impostor(renderer, v) {
  const S = 512, rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, type: THREE.UnsignedByteType });
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x51493c, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(0.4, 1, 0.8); sc.add(dl);
  // 바탕색만 굽고(빛은 실행 때 한 번) 머리 아래쪽을 조금 어둡게 — 멀리서 덩어리감
  const shade = (m) => { m.onBeforeCompile = (s2) => {
    s2.vertexShader = s2.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY = position.y;");
    s2.fragmentShader = s2.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <opaque_fragment>", "outgoingLight *= 0.62 + 0.38 * smoothstep( 0.15, 0.95, vY );\n#include <opaque_fragment>"); }; return m; };
  const bm = new THREE.Mesh(v.branch, shade(new THREE.MeshBasicMaterial({ map: v.bmat.map, color: 0x9a9088 })));
  const lm = new THREE.Mesh(v.leaf, shade(new THREE.MeshBasicMaterial({ map: v.lmat.map, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xa8c490 })));
  sc.add(bm, lm);
  const box = new THREE.Box3().setFromObject(lm).union(new THREE.Box3().setFromObject(bm));
  const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 0.3) * 1.04, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, 1.02, -0.01, -10, 10); cam.position.set(cx, 0, cz + 3); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
  const pc = renderer.getClearColor(new THREE.Color()), pa = renderer.getClearAlpha(), sh = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false; renderer.setClearColor(0x2c3a22, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null);
  renderer.setClearColor(pc, pa); renderer.shadowMap.enabled = sh;
  const tex = rt.texture; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const hw = w / 2, pos = [], uv = [], nor = [], idx = [];
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const b = pos.length / 3;
    for (const [u, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const t = (u - 0.5) * 2 * hw; pos.push(cx + dx * t, y * 1.02, cz + dz * t); uv.push(u, y); nor.push(dz * 0.3, 0.9, -dx * 0.3); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 });
  const cardFade = (s2, su = TU) => { Object.assign(s2.uniforms, su);
    s2.vertexShader = s2.vertexShader.replace("#include <common>", `#include <common>\n${FADE_VS}`).replace("#include <begin_vertex>", "#include <begin_vertex>\n vTD = distance( ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xz, uTreeCam.xz );");
    s2.fragmentShader = s2.fragmentShader.replace("#include <common>", `#include <common>\n${FADE_FS}`)
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n if ( treeIGN() >= smoothstep( uTreeFade, uTreeFade + 14.0, vTD ) ) discard;"); };
  mat.onBeforeCompile = (s2) => { shareUniforms(s2); cardFade(s2); }; mat.customProgramCacheKey = () => "tree-card2"; noEdge(mat);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s2) => cardFade(s2, CARD_SH); depth.customProgramCacheKey = () => "tree-card-depth3";                    // 가까운 나무는 카드 그림자도 안 짐 (모양이 그림자를 드리움)
  bm.material.dispose(); lm.material.dispose();
  return { geo, mat, depth };
}

// 사이트 나무 메시 → 나무 자리 [{x, z, y, h, r}] (가까운 덩어리를 하나로)
export function treeSpots(meshes) {
  const out = [];
  for (const m of meshes) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position;
    // 삼각형 중심을 2.5m 격자로 모음 (줄기 · 머리가 한 칸)
    const cells = new Map();
    for (let t = 0; t < p.count; t += 3) {
      const x = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, z = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      const k = `${Math.round(x / 4.5)},${Math.round(z / 4.5)}`;
      let c = cells.get(k); if (!c) { c = { x: 0, z: 0, n: 0, y0: Infinity, y1: -Infinity, minx: Infinity, maxx: -Infinity }; cells.set(k, c); }
      for (let i = 0; i < 3; i++) { const y = p.getY(t + i), xx = p.getX(t + i); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); c.minx = Math.min(c.minx, xx); c.maxx = Math.max(c.maxx, xx); }
      c.x += x; c.z += z; c.n++;
    }
    for (const c of cells.values()) if (c.n >= 4) out.push({ x: c.x / c.n, z: c.z / c.n, y: c.y0, h: Math.max(3, c.y1 - c.y0), r: Math.max(1.5, (c.maxx - c.minx) / 2) });
  }
  return out;
}

export async function createVegetation({ renderer, scene, field, spots, sea, obstacle, skirtLand, onLog, treeAt = null, keepOut = null }) {
  const t0 = performance.now();
  // 나무 종류: 해송(바닷가) · 활엽수 · 덤불 — 삼각형을 줄여(가지 마디 · 잎 수) 인스턴스로
  const lite = (o) => { for (const k of Object.keys(o.branch.sections)) o.branch.sections[k] = Math.max(3, Math.round(o.branch.sections[k] * 0.4)); for (const k of Object.keys(o.branch.segments)) o.branch.segments[k] = Math.max(3, Math.round(o.branch.segments[k] * 0.6)); o.leaves.count = Math.max(6, Math.round(o.leaves.count * 0.9)); return o; };
  const V = [
    makeVariant("Pine Medium", 11, lite),
    makeVariant("Pine Small", 23, lite),
    makeVariant("Oak Medium", 37, (o) => { lite(o); o.leaves.count = Math.round(o.leaves.count * 0.8); return o; }),
    makeVariant("Ash Small", 41, lite),
    makeVariant("Bush 1", 53, lite),
    // 곰솔 (해송): 율포 솔밭 로드뷰(2025-01)처럼 줄기가 높이 드러나고 위에서 우산처럼 퍼진 머리 — 활엽수 뼈대(Oak)에 솔잎 · 소나무 껍질, 가지는 줄기 절반 위에서만
    makeVariant("Oak Medium", 71, (o) => { lite(o); o.leaves.type = "pine"; o.bark.type = "pine"; if (o.branch.start) o.branch.start[1] = 0.52; o.branch.angle[1] = 64; o.branch.length[0] *= 1.25; o.branch.gnarliness[0] = 0.22; o.leaves.count = Math.round(o.leaves.count * 1.15); return o; }),
    makeVariant("Oak Medium", 83, (o) => { lite(o); o.leaves.type = "pine"; o.bark.type = "pine"; if (o.branch.start) o.branch.start[1] = 0.6; o.branch.angle[1] = 58; o.branch.length[0] *= 1.4; o.branch.gnarliness[0] = 0.3; return o; }),
  ];
  for (const k of [5, 6]) if (V[k]?.lmat) V[k].lmat.color.set(0x8fa58a);            // 솔잎은 짙은 녹색
  onLog?.(`나무 ${V.length}종 (${V.map((v) => `${v.preset} ${Math.round(v.tris)}`).join(" · ")}삼각형) ${Math.round(performance.now() - t0)}ms`);
  const lists = V.map(() => []);
  const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  let cutN = 0;                                          // 주거동이 지나는 길(브릿지 밑 띠)에 걸려 안 심은 나무
  const put = (vi, x, y, z, h, w) => { const yaw = rnd() * Math.PI * 2; if (keepOut && keepOut(x, z, w * 0.5)) { cutN++; return; } lists[vi].push([x, y, z, h, w, yaw]); };
  // ① 사이트 나무 자리
  for (const sp of spots) {
    const g = field.at(sp.x, sp.z); const y = g == null ? sp.y : g - 0.15;
    const near = y < sea + 6, h = THREE.MathUtils.clamp(sp.h * (1.25 + rnd() * 0.5), 4, 14);
    const vi = sp.vi != null ? (Array.isArray(sp.vi) ? sp.vi[Math.floor(rnd() * sp.vi.length)] : sp.vi) : h < 5 ? 4 : near ? (rnd() < 0.5 ? 5 : 6) : rnd() < 0.45 ? (rnd() < 0.5 ? 5 : h > 8 ? 0 : 1) : rnd() < 0.6 ? 2 : 3;
    put(vi, sp.x, y, sp.z, h, h * (vi <= 1 ? 0.55 : 0.85));
  }
  // ② 언덕 숲 (지형 풀밭 · 숲 얼룩) — 4m 격자 + 흔들기, 잡음 얼룩, 도로 · 보도 · 물 · 건물 빼고
  const R = field.rect;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - w) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * w; };
  let forest = 0;
  const step = treeAt ? 5.5 : 7.5;                     // 위성사진이 있으면 실제 숲 자리에 (촘촘히)
  for (let x = R.x0 + 2; x < R.x1 - 2; x += step) for (let z = R.z0 + 2; z < R.z1 - 2; z += step) {
    const jx = x + (hash(x, z) - 0.5) * step * 0.6, jz = z + (hash(z, x) - 0.5) * step * 0.6;
    const y = field.at(jx, jz); if (y == null || y < sea + 3.5) continue;
    const c = field.clsAt(jx, jz); if (c[0] > 40 || c[1] > 40 || c[3] < 128) continue;
    const dn = vn(jx * 0.009, jz * 0.009) * 0.7 + vn(jx * 0.03, jz * 0.03) * 0.3;
    const tp = treeAt ? treeAt(jx, jz) : null;
    const want = tp != null ? tp * 0.97 : THREE.MathUtils.smoothstep(dn + (y - 20) * (window.__MOBILE ? 0.012 : 0.006), window.__MOBILE ? 0.47 : 0.54, window.__MOBILE ? 0.62 : 0.7) * (window.__MOBILE ? 0.95 : 0.85);
    if (hash(jx * 1.3, jz * 0.7) > want) continue;
    const dx = (field.at(jx + 2, jz) ?? y) - (field.at(jx - 2, jz) ?? y), dz = (field.at(jx, jz + 2) ?? y) - (field.at(jx, jz - 2) ?? y);
    if (Math.hypot(dx, dz) / 4 > 0.9) continue;
    if (obstacle && obstacle.max(jx, jz, 4) > y + 2.5) continue;      // 건물 · 다리 · 동 둘레
    const h = 6 + rnd() * 9;
    // 바닷가 낮은 곳 = 해송 (율포 솔밭), 언덕 = 소나무 · 참나무 · 물푸레 섞임
    const ps = rnd(); put(y < sea + 14 ? (ps < 0.45 ? 5 : ps < 0.85 ? 6 : 1) : ps < 0.3 ? 0 : ps < 0.55 ? 5 : rnd() < 0.5 ? 2 : 3, jx, y - 0.2, jz, h, h * 0.6);
    forest++;
  }
  // ③ 사이트 밖 언덕 (바깥 지형의 땅 점들)
  let outside = 0;
  for (const q of skirtLand || []) { const ps = rnd(); put(ps < 0.35 ? 0 : ps < 0.55 ? 5 : ps < 0.8 ? 2 : 3, q[0], q[1] - 0.3, q[2], 9 + rnd() * 8, 6); outside++; }   // 남해안 산 = 소나무 · 곰솔 · 참나무 · 물푸레 섞임
  // 인스턴스 — LOD: 카메라 130m 안 = ez-tree 모양 (최대 420그루), 그 밖 = 그 나무를 미리 그린 그림 카드(교차 2장, 4삼각형)
  const group = new THREE.Group(); group.name = "나무";
  const dummy = new THREE.Object3D();
  const all = [];
  V.forEach((v, vi) => lists[vi].forEach(([x, y, z, h, w, rot], i) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, rot, 0); dummy.scale.set(h * (0.9 + 0.2 * hash(i, vi)), h, h * (0.9 + 0.2 * hash(vi, i))); dummy.updateMatrix();
    all.push({ vi, m: dummy.matrix.clone(), x, z });
  }));
  const imp = V.map((v) => impostor(renderer, v));
  const NEAR = window.__MOBILE ? 45 : 130, NEAR_MAX = window.__MOBILE ? 90 : 900, FADE0 = window.__MOBILE ? 30 : 110, FULL_MAX = window.__MOBILE ? 40 : 260, MID0 = window.__MOBILE ? 14 : 44;        // 중간 모양은 110m 부터 사라져 124m 에서 카드만 (가까운 나무가 NEAR_MAX 를 넘는 빽빽한 숲에서는 그 거리를 당김)
  const near = V.map((v) => {
    const ib = new THREE.InstancedMesh(v.branch, v.bmat, FULL_MAX), il = new THREE.InstancedMesh(v.leaf, v.lmat, FULL_MAX);
    il.customDepthMaterial = v.depth;
    for (const m of [ib, il]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; group.add(m); }
    return [ib, il];
  });
  const midM = V.map((v) => [[v.branchM, v.bmid], [v.leafM, v.lmid]].map(([g, mt]) => { const m = new THREE.InstancedMesh(g, mt, NEAR_MAX); m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; group.add(m); return m; }));
  const far = V.map((v, vi) => {
    const n = lists[vi].length; const m = new THREE.InstancedMesh(imp[vi].geo, imp[vi].mat, Math.max(1, n));
    m.customDepthMaterial = imp[vi].depth; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; group.add(m); return m;
  });
  const total = all.length;
  const lastPos = new THREE.Vector3(1e9, 0, 0);
  { const fc = V.map(() => 0); for (const a of all) far[a.vi].setMatrixAt(fc[a.vi]++, a.m); V.forEach((_, vi) => { far[vi].count = fc[vi]; far[vi].instanceMatrix.needsUpdate = true; }); }
  let fadeWant = FADE0, midWant = MID0;
  function assign(cam) {
    const cx = cam.position.x, cz = cam.position.z;
    const nc = V.map(() => 0), ns = V.map(() => 0);
    const cand = [];
    for (let i = 0; i < all.length; i++) { const a = all[i], d = (a.x - cx) ** 2 + (a.z - cz) ** 2; if (d < NEAR * NEAR) cand.push([d, i]); }
    cand.sort((p, q) => p[0] - q[0]);
    const n = Math.min(NEAR_MAX, cand.length), rF = (MID0 + 16) ** 2; let nf = 0; while (nf < n && nf < FULL_MAX && cand[nf][0] < rF) nf++;
    midWant = nf === FULL_MAX ? Math.max(12, Math.min(MID0, Math.sqrt(cand[nf - 1][0]) - 16)) : MID0;
    const mc = V.map(() => 0), r0 = Math.max(0, Math.min(midWant, TU.uTreeMid.value) - 7) ** 2; for (let k = 0; k < n; k++) { if (cand[k][0] < r0) continue; const a = all[cand[k][1]]; for (const m of midM[a.vi]) m.setMatrixAt(mc[a.vi], a.m); mc[a.vi]++; }
    V.forEach((_, vi) => { for (const m of midM[vi]) { m.count = mc[vi]; m.instanceMatrix.needsUpdate = true; } });
    for (let k = 0; k < nf; k++) { const a = all[cand[k][1]]; near[a.vi][0].setMatrixAt(nc[a.vi], a.m); near[a.vi][1].setMatrixAt(nc[a.vi], a.m); nc[a.vi]++; if (cand[k][0] < 2300) ns[a.vi]++; }
    // 모양이 다 사라지는 거리(fade + 14)가 '모양을 가진 가장 먼 나무 − 6m(다음 배정까지 움직일 거리)' 안에 들게
    fadeWant = cand.length > n ? Math.max(14, Math.min(FADE0, Math.sqrt(cand[n - 1][0]) - 20)) : FADE0;
    V.forEach((_, vi) => { for (const m of near[vi]) { m.count = nc[vi]; m.userData.sn = ns[vi]; m.instanceMatrix.needsUpdate = true; } });
  }
  scene.add(group);
  const nearTris = V.reduce((s, v) => s + v.tris, 0) / V.length;
  onLog?.(`나무 ${total}그루 (사이트 자리 ${spots.length} · 숲 ${forest} · 바깥 ${outside} · 주거동 길에서 뺌 ${cutN}) · ${FADE0}m 안(최대 ${NEAR_MAX}그루) ez-tree(평균 ${Math.round(nearTris)} · 중간 ${Math.round(V.reduce((s, v) => s + v.trisM, 0) / V.length)}삼각형) · 그 밖 그림 카드 (거리에서 흩뿌려 바뀜) · ${Math.round(performance.now() - t0)}ms`);

  // ── 풀 (카메라 둘레) ──
  const grassGlb = await new GLTFLoader().loadAsync("./assets/eztree/grass.glb");
  let gmesh = null; grassGlb.scene.traverse((o) => { if (o.isMesh && !gmesh) gmesh = o; });
  const GN = window.__MOBILE ? 12000 : 50000, gRad = window.__MOBILE ? 26 : 46;                          // (2026-11-29: 36k → 50k — 들풀이 성기면 땅이 비쳐 게임처럼 보임)
  const gGeo = gmesh.geometry.clone();
  const offs = new Float32Array(GN * 4);
  for (let i = 0; i < GN; i++) offs.set([rnd() * 2 * gRad, rnd() * 2 * gRad, 0.18 + rnd() * 0.22, rnd() * Math.PI * 2], i * 4);   // 한 변 2R 타일 안에 고르게 — 포기 자리는 월드에 고정 (타일이 되풀이)
  const ig = new THREE.InstancedBufferGeometry(); ig.index = gGeo.index; ig.attributes = gGeo.attributes; ig.instanceCount = GN;
  ig.setAttribute("aOff", new THREE.InstancedBufferAttribute(offs, 4));
  const gmat = new THREE.MeshStandardMaterial({ map: gmesh.material.map, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9, color: 0xb9cf86 });   // 여름 풀빛 (2026-11-29: 0xd2d6a2 는 노을 햇빛에서 누렇게 마른 풀로 보였음 · 예전 0x8a9a62 는 밝은 땅 위에 검은 포기)
  const GU = { uCam: { value: new THREE.Vector3() }, tHf: { value: field.hTex }, tCls: { value: field.cTex }, tFld: { value: field.fTex }, uB: { value: field.bounds }, uRad: { value: gRad }, uSea: { value: sea } };
  gmat.onBeforeCompile = (sh) => {
    shareUniforms(sh); Object.assign(sh.uniforms, GU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
        attribute vec4 aOff; uniform vec3 uCam; uniform sampler2D tHf, tCls, tFld; uniform vec4 uB; uniform float uRad, uSea; varying float vFade; varying float vGH; varying vec2 vGW;
        uniform vec4 uNoVeg0, uNoVeg1; uniform sampler2D tNoM;
        vec2 noM( vec2 w ) { vec2 dd = w - uNoVeg0.xy, u = ( vec2( uNoVeg0.z * dd.x - uNoVeg0.w * dd.y, uNoVeg0.w * dd.x + uNoVeg0.z * dd.y ) - uNoVeg1.xy ) / max( uNoVeg1.zw - uNoVeg1.xy, vec2( 0.001 ) ); if ( uNoVeg1.z < uNoVeg1.x || min( u.x, u.y ) < 0.0 || max( u.x, u.y ) > 1.0 ) return vec2( 0.0 ); return texture2D( tNoM, u ).rg; }
        ${WIND_GLSL}`)
      .replace("#include <begin_vertex>", `
        vec2 wp = uCam.xz + mod( aOff.xy - uCam.xz + uRad, 2.0 * uRad ) - uRad;      // 월드에 고정된 포기 자리 — 카메라 둘레 한 타일만큼 감아 씀 (걸어도 포기가 안 옮겨짐)
        vec2 tu = vec2( ( wp.x - uB.x ) * uB.z, ( uB.y - wp.y ) * uB.w );
        float gy = texture2D( tHf, tu ).r; vec4 cl = texture2D( tCls, tu );
        // 논밭 칸(종류 그림 a 0.39)에는 풀 없음 — 다만 논 · 밭 필지 사이 논둑(지형 셰이더와 같은 46 × 22m 필지 가장자리 0.45m 안)에는 심음 (2026-11-29)
        float lev = 0.0; { vec4 fl = texture2D( tFld, tu ); if ( fl.r > 0.6 && fl.b < 0.4 ) { float ang = fl.g * 3.14159265; vec2 dA = vec2( cos( ang ), sin( ang ) ), dB = vec2( -dA.y, dA.x );
          vec2 q = vec2( dot( wp, dA ), dot( wp, dB ) ), cs = vec2( 46.0, 22.0 ), cf = fract( q / cs ) * cs; float ed = min( min( cf.x, cs.x - cf.x ), min( cf.y, cs.y - cf.y ) ); lev = step( ed, 0.42 ); } }
        float ok = step( 0.001, tu.x ) * step( tu.x, 0.999 ) * step( 0.001, tu.y ) * step( tu.y, 0.999 ) * step( cl.r + cl.g, 0.3 ) * max( step( 0.5, cl.a ), lev ) * step( cl.b, 0.4 ) * step( uSea + 2.5, gy );   // 물가 모래 띠(지형 셰이더 sandT 와 같은 높이)에는 풀 없음
        { vec2 nm = noM( wp ); ok *= 1.0 - step( 0.25, nm.x ); if ( nm.x > 0.0 ) gy = min( gy, mix( gy, nm.y, nm.x ) ); }   // 동 내부 체험 중인 건물의 실 둘레 (바닥 사이로 풀이 솟지 않게)
        float d = length( wp - uCam.xz ); vFade = 1.0 - smoothstep( uRad * 0.65, uRad, d );
        float s = aOff.z * ok * vFade;
        float ca = cos( aOff.w ), sa = sin( aOff.w );
        vec3 transformed = vec3( ( position.x * ca - position.z * sa ) * s, position.y * s, ( position.x * sa + position.z * ca ) * s );
        transformed += windOf( vec3( wp.x, 0.0, wp.y ), position.y * s ) * 0.08;
        transformed += vec3( wp.x, gy - 0.05, wp.y ); vGH = position.y * 0.5; vGW = wp;`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );");
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif")
      .replace("#include <common>", "#include <common>\nvarying float vGH; varying vec2 vGW;")
      // 뿌리 쪽 그늘(포기 속은 어두움 — 깊이감) · 큰 얼룩으로 싱싱한 풀 ↔ 조금 마른 풀 (여름이라 대부분 초록), 2026-11-29
      .replace("#include <color_fragment>", `#include <color_fragment>
        { float gv = 0.5 + 0.25 * sin( vGW.x * 0.083 + sin( vGW.y * 0.061 ) * 2.3 ) + 0.25 * sin( vGW.y * 0.107 + vGW.x * 0.041 );
          diffuseColor.rgb *= mix( vec3( 0.9, 1.0, 0.86 ), vec3( 1.12, 1.04, 0.8 ), smoothstep( 0.62, 0.95, gv ) * 0.75 ) * mix( 0.42, 1.0, smoothstep( 0.0, 0.6, vGH ) ); }`)
      // 역광: 해를 마주 보면 얇은 잎 끝이 햇빛을 통과시켜 노랗게 빛남 (2026-12-16 시작 장면) — 그늘에서는 빛나지 않게 직접광이 든 만큼만
      .replace("#include <opaque_fragment>", `{ vec3 vd = normalize( vViewPosition ); float bk = pow( max( -dot( vd, normalize( ( viewMatrix * vec4( uSunDir, 0.0 ) ).xyz ) ), 0.0 ), 2.0 );
          float lit = dot( reflectedLight.directDiffuse, vec3( 0.333 ) ) / max( dot( diffuseColor.rgb, vec3( 0.333 ) ), 0.02 );
          outgoingLight += diffuseColor.rgb * vec3( 1.25, 1.1, 0.45 ) * min( lit, 1.5 ) * bk * 1.5 * smoothstep( 0.15, 0.7, vGH ); }
        #include <opaque_fragment>`);
  };
  gmat.customProgramCacheKey = () => "grass6"; noEdge(gmat);
  const grass = new THREE.Mesh(ig, gmat); grass.frustumCulled = false; grass.name = "풀"; grass.receiveShadow = true; grass.castShadow = false;
  scene.add(grass);
  // ── 벼 (논 — 카메라 둘레 3D 포기, 2026-11-29 환경 실사화) ──
  //   지형 셰이더의 논(밭 그림 r = 밭 · 두둑 방향 g, 46 × 22m 필지 해시 < 0.6, 논둑 0.55m 밖)과 같은 식으로 자리를 정함: 월드에 고정된 0.3m 격자 칸을
  //   그 논의 줄 방향 격자(줄 0.3m · 포기 0.3m)에 맞춰 놓음 → 걸어도 포기가 안 옮겨지고 줄이 논 방향을 따름. 여름 벼(0.6 ~ 0.85m) — 잎 8장 · 24삼각형.
  //   18m 밖은 화면 흩뿌림으로 사라지고 지형 색(같은 벼 초록)이 이어받음. 그림자는 안 드리움(받기만).
  const RN = window.__MOBILE ? 64 : 120, RS = 0.3;
  const rice = (() => {
    const P = [], C = [], Nn = [];
    const rr = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    for (let b = 0; b < 8; b++) {
      const a = b / 8 * Math.PI * 2 + rr() * 0.6, ox = Math.cos(a) * 0.025, oz = Math.sin(a) * 0.025, h = 0.6 + rr() * 0.28, lean = 0.08 + rr() * 0.2, w = 0.011 + rr() * 0.005;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;                   // 잎이 기우는 방향 · 잎 폭 방향
      const pt = (t, side) => { const y = h * t, out = lean * t * t * h; return [ox + dx * out + px * w * side * (1 - t), y, oz + dz * out + pz * w * side * (1 - t)]; };
      const v = [pt(0, -1), pt(0, 1), pt(0.55, -1), pt(0.55, 1), pt(1, 0)];
      const col = (t) => [0.03 + 0.15 * t, 0.06 + 0.24 * t, 0.02 + 0.03 * t];          // 밑은 그늘진 짙은 초록 → 끝은 밝은 연두 (선형)
      const tv = [0, 0, 0.55, 0.55, 1];
      for (const [i, j, k] of [[0, 1, 3], [0, 3, 2], [2, 3, 4]]) for (const q of [i, j, k]) { P.push(...v[q]); C.push(...col(tv[q])); Nn.push(0, 1, 0); }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3));
    g.instanceCount = RN * RN; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const RU = { uCam: { value: new THREE.Vector3() }, tHf: { value: field.hTex }, tCls: { value: field.cTex }, tFld: { value: field.fTex }, uB: { value: field.bounds }, uSea: { value: sea } };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.72 });
    mat.onBeforeCompile = (sh) => {
      shareUniforms(sh); Object.assign(sh.uniforms, RU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
          uniform vec3 uCam; uniform sampler2D tHf, tCls, tFld; uniform vec4 uB; uniform float uSea; varying float vRF; varying float vRT;
          ${WIND_GLSL}`)
        .replace("#include <begin_vertex>", `
          int ii = gl_InstanceID % ${RN}, jj = gl_InstanceID / ${RN};
          vec2 base = ( floor( uCam.xz / ${RS.toFixed(2)} ) + vec2( float( ii - ${RN / 2} ), float( jj - ${RN / 2} ) ) ) * ${RS.toFixed(2)};
          vec2 tu0 = vec2( ( base.x - uB.x ) * uB.z, ( uB.y - base.y ) * uB.w );
          vec4 fl = texture2D( tFld, tu0 );
          float ang = fl.g * 3.14159265; vec2 dA = vec2( cos( ang ), sin( ang ) ), dB = vec2( -dA.y, dA.x );
          vec2 q = vec2( dot( base, dA ), dot( base, dB ) );
          q = ( floor( q / ${RS.toFixed(2)} ) + 0.5 ) * ${RS.toFixed(2)};                                     // 논 줄 격자로 맞춤
          vec2 wp = q.x * dA + q.y * dB;
          vec2 cs = vec2( 46.0, 22.0 ), cid = floor( q / cs ), cf = fract( q / cs ) * cs;
          float ed = min( min( cf.x, cs.x - cf.x ), min( cf.y, cs.y - cf.y ) );
          vec3 p3 = fract( vec3( cid.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); float h = fract( ( p3.x + p3.y ) * p3.z );   // (지형 셰이더 parcelH 와 같음)
          vec2 tu = vec2( ( wp.x - uB.x ) * uB.z, ( uB.y - wp.y ) * uB.w );
          vec4 cl = texture2D( tCls, tu ); fl = texture2D( tFld, tu );
          float gy = texture2D( tHf, tu ).r;
          float ok = step( 0.6, fl.r ) * step( fl.b, 0.4 ) * step( cl.r + cl.g, 0.3 ) * step( h, 0.6 ) * step( 0.7, ed ) * step( uSea + 0.5, gy )
            * step( 0.001, tu.x ) * step( tu.x, 0.999 ) * step( 0.001, tu.y ) * step( tu.y, 0.999 );
          float hs = fract( sin( dot( q, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          ok *= step( 0.04, hs );
          { float g1 = texture2D( tHf, tu + vec2( 0.7 * uB.z, 0.0 ) ).r, g2 = texture2D( tHf, tu + vec2( 0.0, 0.7 * uB.w ) ).r;   // 논은 평평 — 둑 · 옹벽 비탈 · 옹벽 칸(cTex a 40)에는 안 심음 (24차)
            ok *= step( max( abs( g1 - gy ), abs( g2 - gy ) ), 0.18 ) * step( 0.25, cl.a ); }                                                                          // 군데군데 빠진 포기
          float d = length( wp - uCam.xz ); vRF = 1.0 - smoothstep( 7.5, 17.8, d );                     // (긴 흩뿌림 — 3D 벼가 끝나는 테가 줄로 안 보이게)
          float s = ok * step( 0.001, vRF ) * ( 0.88 + 0.24 * fract( hs * 7.3 ) ) * ( 0.85 + 0.15 * fl.r );
          float ca = cos( hs * 6.2832 ), sa = sin( hs * 6.2832 );
          vec3 transformed = vec3( position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca ) * s;
          transformed += windOf( vec3( wp.x, 0.0, wp.y ), position.y * s ) * 0.06;
          transformed += vec3( wp.x, gy - 0.04, wp.y );
          vRT = fract( hs * 13.1 );`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vRF; varying float vRT;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n if ( fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) > vRF ) discard;")
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= 0.9 + 0.2 * vRT;")
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif");
    };
    mat.customProgramCacheKey = () => "rice2"; noEdge(mat);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = "벼"; m.receiveShadow = true; m.castShadow = false; m.userData.U = RU;
    return m;
  })();
  scene.add(rice);
  // 처음 쓸 때 셰이더 만들기(그림자 · 반사 변형 포함)로 멈칫하지 않게: 가까운 나무 한 그루씩 · 풀을 보이는 곳에 두고 한 장 그림
  function prewarm(at) {
    const m = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).multiply(new THREE.Matrix4().makeScale(8, 8, 8));
    [...near, ...midM].forEach(([ib, il]) => { for (const x of [ib, il]) { x.setMatrixAt(0, m); x.count = 1; x.instanceMatrix.needsUpdate = true; } });
    const gv = grass.visible, rv = rice.visible; grass.visible = true; rice.visible = true; GU.uCam.value.copy(at); rice.userData.U.uCam.value.copy(at); TU.uTreeCam.value.copy(at);
    return () => { [...near, ...midM].forEach(([ib, il]) => { ib.count = il.count = 0; }); grass.visible = gv; rice.visible = rv; lastPos.set(1e9, 0, 0); };
  }
  return { spotsAll: lists.flat(), grassRad(r) { GU.uRad.value = r || gRad; },      // (좁히면 같은 포기가 카메라 둘레에 촘촘해짐 — 시작 장면)
    group, grass, rice, prewarm, nearMeshes: near.flat(), midMeshes: midM.flat(), bush: V[4] ? { leaf: V[4].leaf, branch: V[4].branch, lmap: V[4].lmat?.map, bmap: V[4].bmat?.map } : null,   // (길가 관목 · 화단이 같은 덤불을 씀 — shrubs.js)
    update(cam) {
      TU.uTreeCam.value.copy(cam.position); TU.uTreeFade.value += (fadeWant - TU.uTreeFade.value) * 0.08; TU.uTreeMid.value += (midWant - TU.uTreeMid.value) * 0.12; CARD_SH.uTreeFade.value = Math.min(42, TU.uTreeMid.value);
      GU.uCam.value.copy(cam.position); grass.visible = cam.position.y - (field.at(cam.position.x, cam.position.z) ?? -100) < 60;
      rice.userData.U.uCam.value.copy(cam.position); rice.visible = grass.visible && cam.position.y - (field.at(cam.position.x, cam.position.z) ?? -100) < 25; { const nr = window.__mNear(field, cam, sea); if (!nr.rice) rice.visible = false; if (!nr.grass) grass.visible = false; }
      if (cam.position.distanceToSquared(lastPos) > 25) { lastPos.copy(cam.position); const a = performance.now(); assign(cam); window.__lastEv = `lod ${Math.round(performance.now() - a)}ms @${Math.round(a)}`; }
    },
  };
}
