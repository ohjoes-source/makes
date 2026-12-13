// 실사 3D 설명 애니메이션 (2026-12-06 사용자: 상자 모형은 프리비즈 수준 — 실사처럼. 기존 발표 세계는 안 쓰고 새 장면)
//   s3d.html 안에서만 돎 (제 three — 발표 세계가 바꿔 놓은 셰이더 조각의 영향을 안 받게 이야기 카드는 이 쪽을 iframe 으로 끼움).
//   모델 = 실제 것: 브릿지 = 생성규칙(link_bridge.geom.build)으로 뽑은 곧은 토막 assets/s3d/bridge.glb (시장 · 열린 보행 · 코어) ·
//   플랫폼 = 지금 고른 확정 주거동(/api/manifest house.mesh) · 사람 = Rocketbox(MIT) 아바타 + 모션캡처. 질감 = Poly Haven(CC0, assets/textures).
//   자르기 = 자르는 면 둘(수평 = 지붕을 걷어 평면 · 세로 = 브릿지 단면) + 잘린 속(뒷면)을 짙게. 좌표: x = 가는 방향 · y = 위(상판 밑면 0) · z = 폭(+ = 시장 쪽).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Sky } from "three/addons/objects/Sky.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { Water } from "three/addons/objects/Water.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Tree } from "./vendor/ez-tree/ez-tree.es.js";   // 나무 (Daniel Greenheck · MIT — 발표 세계와 같은 것)

const cl = (x) => Math.max(0, Math.min(1, x)), seg = (t, a, b) => cl((t - a) / (b - a));
const io = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2), eo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)), ein = (k) => k * k * k;
const PX = -14, CX = -3.5, RAIL = 0.9, FY = RAIL - 7.48, WY = 2.4, SEA = -17, LX = 43, CZ = 4.9, G = -13, T5 = 27.2, DUR = 42;   // LX · CZ = 육지 단면에서 자르는 승강기 코어 · G = 육지 땅 높이 · T5 = 육지 단면 숏
const RED = new THREE.Color().setRGB(239 / 255, 96 / 255, 96 / 255, THREE.SRGBColorSpace);

export async function mountReal(host, opt = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NoToneMapping;
  const cv = renderer.domElement; cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; host.append(cv);
  const lab = document.createElement("div"); lab.style.cssText = "position:absolute;inset:0;pointer-events:none;font:700 clamp(13px,1.1vw,19px)/1.2 'Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#fff"; host.append(lab);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 4000);
  const SUN = new THREE.Vector3(0.38, 0.52, -0.76).normalize();

  // ── 하늘 · 환경광 · 해 = 실제 하늘 사진 (Poly Haven 'Kloofendal 48d Partly Cloudy (Pure Sky)' CC0 — assets/s3d/sky_2k.hdr · three 예제 RGBELoader) ──
  //   그림에서 가장 밝은 곳 = 해 → 그 높이를 쓰고, 방위는 장면이 잘 보이는 쪽(SUN)으로 하늘을 돌려 맞춤. 못 읽으면 three 예제 Sky.
  let hdrOK = false;
  try { const ht = await new RGBELoader().setDataType(THREE.FloatType).loadAsync("assets/s3d/sky_2k.hdr"); ht.mapping = THREE.EquirectangularReflectionMapping;
    const d = ht.image.data, w = ht.image.width, h = ht.image.height; let best = 0, bu = 0, bv = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const q = (y * w + x) * 4, L = d[q] + d[q + 1] + d[q + 2]; if (L > best) { best = L; bu = (x + 0.5) / w; bv = (y + 0.5) / h; } }
    for (let q = 0; q < d.length; q++) if (!(d[q] < 40)) d[q] = 40;                                // 해 원반의 아주 큰 값(수만)이 반사 · 번짐에서 NaN 이 되어 화면이 검게 번짐 → 자름 (해 빛은 따로 방향광으로)
    ht.needsUpdate = true;
    let el = (bv - 0.5) * Math.PI; if (el < 0) el = -el; const azW = Math.atan2(SUN.z, SUN.x), uW = azW / (2 * Math.PI) + 0.5;      // equirectUv: u = atan(z, x) / 2π + 0.5 · v = asin(y) / π + 0.5
    { const sh = ((Math.round((uW - bu) * w) % w) + w) % w, row = new Float32Array(w * 4); for (let y = 0; y < h; y++) { const o = y * w * 4; row.set(d.subarray(o, o + w * 4)); for (let x = 0; x < w; x++) { const t = ((x + sh) % w) * 4, f = x * 4; d[o + t] = row[f]; d[o + t + 1] = row[f + 1]; d[o + t + 2] = row[f + 2]; d[o + t + 3] = row[f + 3]; } } ht.needsUpdate = true; }   // 그림을 옆으로 밀어 해 방위를 맞춤 (돌림 값을 따로 안 씀 — 하늘 · 반사 · 그림자가 한 방향)
    el = 0.66;                                                                                    // 기획서 8장: 늦은 오후 — 해를 사진보다 낮춰 그림자를 길게 (하늘 사진의 해는 48°)
    SUN.set(Math.cos(el) * Math.cos(azW), Math.sin(el), Math.cos(el) * Math.sin(azW)).normalize();
    scene.environment = ht; scene.environmentIntensity = 1.0; hdrOK = true; scene.userData.sky = { el, bu, bv };
    // 하늘 = 제 공 (scene.background 로 주면 GTAO 의 법선 패스가 배경까지 그려 화면이 검게 덮임)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { tSky: { value: ht }, uK: { value: 0.9 } },
      vertexShader: "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
      fragmentShader: "uniform sampler2D tSky; uniform float uK; varying vec3 vD; void main() { vec3 d = normalize( vD ); vec2 uv = vec2( atan( d.z, d.x ) * 0.15915494 + 0.5, asin( clamp( d.y, -1.0, 1.0 ) ) * 0.31830989 + 0.5 ); gl_FragColor = vec4( texture2D( tSky, uv ).rgb * uK, 1.0 ); }" }));
    dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  } catch (e) { console.warn("하늘 사진을 못 읽음 — 예제 Sky 로", e); }
  if (!hdrOK) { const dimSky = (k) => { k.material.fragmentShader = k.material.fragmentShader.replace("gl_FragColor = vec4( retColor, 1.0 );", "gl_FragColor = vec4( retColor * 0.42, 1.0 );"); k.material.needsUpdate = true; return k; };
    const sky = dimSky(new Sky()); sky.scale.setScalar(3000); { const u = sky.material.uniforms; u.turbidity.value = 1.6; u.rayleigh.value = 2.1; u.mieCoefficient.value = 0.003; u.mieDirectionalG.value = 0.82; u.sunPosition.value.copy(SUN); } scene.add(sky);
    const pm = new THREE.PMREMGenerator(renderer), s2 = new THREE.Scene(), k2 = dimSky(new Sky()); k2.scale.setScalar(3000); Object.assign(k2.material.uniforms.sunPosition.value, SUN); for (const k of ["turbidity", "rayleigh", "mieCoefficient", "mieDirectionalG"]) k2.material.uniforms[k].value = sky.material.uniforms[k].value; s2.add(k2);
    scene.environment = pm.fromScene(s2, 0.02).texture; scene.environmentIntensity = 1.35; pm.dispose(); }
  const sun = new THREE.DirectionalLight(0xffdfb8, 5.2); sun.position.copy(SUN).multiplyScalar(140); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 46, bottom: -46, near: 20, far: 320 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; scene.add(sun, sun.target); sun.target.position.set(PX + 6, 0, 0);
  scene.fog = new THREE.FogExp2(0x8fb3d6, 0.0009);

  // ── 자르는 면 ──
  const hPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 60), vPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 300), zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 100), cPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 300), cutU = { value: 0 }, glowU = { value: new THREE.Vector3() }, plU = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] };   // zPlane = 길이 방향 단면 (틈 가운데에서 열린 쪽 절반을 걷음 — 승강기 속)
  const cuttable = (m, planes) => { m.clippingPlanes = planes; m.clipShadows = true; m.side = THREE.DoubleSide; m.shadowSide = THREE.FrontSide;
    const hooks = m.userData.hooks || (m.userData.hooks = []);
    hooks.push((sh) => { sh.uniforms.uCut = cutU; sh.uniforms.uGlow = glowU; sh.uniforms.uPl = plU;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uCut; uniform vec3 uGlow; uniform vec4 uPl[ 3 ]; varying vec3 vCP;")
        .replace("#include <dithering_fragment>", `if ( ! gl_FrontFacing ) gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( 0.035, 0.038, 0.042 ), uCut );
          { float g = 0.0; for ( int i = 0; i < 3; i ++ ) { float d = dot( uPl[ i ].xyz, vCP ) + uPl[ i ].w; g = max( g, uGlow[ i ] * ( 1.0 - smoothstep( 0.0, 0.09, d ) ) ); } gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( 2.6, 0.32, 0.36 ), g ); }
          #include <dithering_fragment>`); });
    m.onBeforeCompile = (sh) => { for (const h of hooks) h(sh); }; m.customProgramCacheKey = () => "s3d" + hooks.length + (m.userData.conc || ""); return m; };
  // 콘크리트 = 거푸집 판 줄눈(2.4 × 1.2 m) + 위에서 흘러내린 물때 + 큰 얼룩 (세계 좌표 — 사진 질감 위에 얹음)
  const weather = (m, k = 1) => { m.userData.conc = "c" + k; (m.userData.hooks || (m.userData.hooks = [])).push((sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * normal );");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vWP; varying vec3 vWN;
        float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
        float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        float fb( vec2 p ) { return 0.5 * vn( p ) + 0.25 * vn( p * 2.1 + 3.7 ) + 0.125 * vn( p * 4.3 + 9.1 ) + 0.0625 * vn( p * 8.7 ); }`)
        .replace("#include <map_fragment>", `#include <map_fragment>
        { vec3 an = abs( vWN ); float wall = 1.0 - smoothstep( 0.35, 0.7, an.y ); float u = an.x > an.z ? vWP.z : vWP.x;
          float jv = 1.0 - smoothstep( 0.0, 0.022, abs( fract( u / 2.4 + 0.5 ) - 0.5 ) * 2.4 ), jh = 1.0 - smoothstep( 0.0, 0.018, abs( fract( vWP.y / 1.2 + 0.5 ) - 0.5 ) * 1.2 );
          float streak = smoothstep( 0.52, 0.86, fb( vec2( u * 1.7, vWP.y * 0.16 ) ) ) * wall, blot = fb( vWP.xz * 0.11 + vWP.y * 0.07 ), top = smoothstep( 0.55, 1.0, fb( vec2( u * 0.6, 3.1 ) ) ) * ( 1.0 - smoothstep( 0.0, 1.6, fract( vWP.y / 1.2 ) * 1.2 ) ) * wall;
          diffuseColor.rgb *= ( 1.0 - 0.3 * max( jv, jh ) * wall ) * ( 1.0 - ${(0.26 * k).toFixed(2)} * streak ) * ( 0.84 + 0.3 * blot ) * ( 1.0 - 0.14 * top ); }`); }); return m; };

  // ── 질감 · 재질 ──
  const TL = new THREE.TextureLoader(), texCache = new Map();
  const tex = (id, kind, tile, srgb) => { const k = id + kind + tile; if (!texCache.has(k)) { const t = TL.load(`assets/textures/${id}/${kind}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / tile); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; texCache.set(k, t); } return texCache.get(k); };
  const pbr = (id, tile, color = 0xffffff, { nomap, ...o } = {}) => new THREE.MeshStandardMaterial({ map: nomap ? null : tex(id, "diff", tile, true), normalMap: tex(id, "nor", tile), roughnessMap: tex(id, "arm", tile), aoMap: tex(id, "arm", tile), metalnessMap: null, color, roughness: 1, metalness: 0, ...o });
  const lin = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
  const glassMat = () => new THREE.MeshPhysicalMaterial({ color: 0xbcd8e2, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, envMapIntensity: 2.2, depthWrite: false, specularIntensity: 1 });
  function bridgeMat(name, c) {
    if (/유리/.test(name)) return glassMat();
    if (name === "레일") return new THREE.MeshPhysicalMaterial({ color: RED, roughness: 0.38, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    if (name === "보행로") return pbr("granite_tile_03", 1.6, 0xf2f2f2);
    if (name === "본체" || name === "엘리베이터" || name === "원형계단" || /골조|노출콘크리트/.test(name)) return weather(pbr("concrete_wall_008", 2.7, new THREE.Color(0.84, 0.92, 1.26).multiplyScalar(name === "본체" ? 0.9 : 1.02)));   // 사진 질감의 누런 기를 색으로 되돌림 + 줄눈 · 물때
    if (/나무|평상|진열대|상자|공방|건어물/.test(name)) return pbr("plywood", 0.9, lin(c).multiplyScalar(1.25));
    if (/셔터|실외기/.test(name)) return new THREE.MeshStandardMaterial({ color: lin(c), roughness: 0.42, metalness: 0.85 });
    { const k = lin(c), g = k.r * 0.3 + k.g * 0.55 + k.b * 0.15; k.lerp(new THREE.Color(g, g, g), 0.55).lerp(new THREE.Color(0.62, 0.6, 0.56), 0.25).multiplyScalar(0.82); return pbr("white_stucco", 2.0, k, { roughness: 0.92 }); }   // 색 미장 — 채도를 낮춰 바탕으로 (기획서 8장)                                        // 시장 칸 = 색 미장
  }
  function houseMat(name, c) {
    if (/유리/.test(name)) return glassMat();
    if (/오크 마루/.test(name)) return pbr("laminate_floor_02", 1.7, 0xffffff, { roughness: 0.75 });
    if (/마루|루버|목재|가구/.test(name)) return pbr("plywood", 0.7, lin(c).multiplyScalar(1.3));
    if (/패브릭/.test(name)) return pbr("rough_linen", 0.27, lin(c).multiplyScalar(1.6));
    if (/콘크리트|코어 벽|머리칸|계단실/.test(name)) return weather(pbr("concrete_wall_008", 2.7, new THREE.Color(0.9, 0.98, 1.32)), 0.6);
    if (/욕실|칸막이/.test(name)) return new THREE.MeshPhysicalMaterial({ color: 0xf2f1ec, roughness: 0.25, clearcoat: 0.5 });
    if (/레일연결부|회전축/.test(name)) return new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.45, metalness: 0.9 });
    return new THREE.MeshStandardMaterial({ color: lin(c), roughness: 0.38, metalness: 0.9 });          // 창틀 · 금속 판 · 스테인리스 · 승강기 · 계단
  }
  // 상자 투영 UV (m 단위) + 면 법선 (모델에 UV · 법선이 없음)
  function prep(geo) { const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute("normal"); g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay >= ax && ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); } else if (ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); } else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); } }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g; }
  // 삼각형 걸러내기 (prep 을 거친 형상 — 인덱스 없음)
  function dropTris(g, pred) { const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv.array, keep = []; for (let q = 0; q < p.length; q += 9) if (!pred(p, q)) keep.push(q / 9);
    const P = new Float32Array(keep.length * 9), N = new Float32Array(keep.length * 9), U = new Float32Array(keep.length * 6); keep.forEach((t, i) => { P.set(p.subarray(t * 9, t * 9 + 9), i * 9); N.set(n.subarray(t * 9, t * 9 + 9), i * 9); U.set(u.subarray(t * 6, t * 6 + 6), i * 6); });
    const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(P, 3)); r.setAttribute("normal", new THREE.BufferAttribute(N, 3)); r.setAttribute("uv", new THREE.BufferAttribute(U, 2)); return r; }
  // 서비스 칸 레이어에 섞인 가는 자투리 (코어 원통 옆 11 × 20 cm 조각이 바다 −17.5 m 까지 내려옴 — 단면에서 코어를 숨기면 얇은 기둥처럼 혼자 서 보였음, 2026-12-07 사용자: 없앨 것)
  function dropSlivers(g) { const p = g.attributes.position.array, bx = []; for (let q = 0; q < p.length; q += 9) { if (Math.min(p[q + 1], p[q + 4], p[q + 7]) > -1) continue; bx.push([Math.min(p[q], p[q + 3], p[q + 6]) - 0.03, Math.max(p[q], p[q + 3], p[q + 6]) + 0.03, Math.min(p[q + 2], p[q + 5], p[q + 8]) - 0.03, Math.max(p[q + 2], p[q + 5], p[q + 8]) + 0.03]); }
    return bx.length ? dropTris(g, (a, q) => bx.some((b) => [0, 3, 6].every((e) => a[q + e] >= b[0] && a[q + e] <= b[1] && a[q + e + 2] >= b[2] && a[q + e + 2] <= b[3]))) : g; }

  // ── 불러오기 ──
  const GL = new GLTFLoader();
  const [bg, man, info] = await Promise.all([GL.loadAsync("assets/s3d/bridge.glb"), fetch("/api/manifest").then((r) => r.json()), fetch("assets/s3d/bridge.json").then((r) => r.json())]);
  // 그림자에는 폭 방향 자르기를 안 씀 (S6 단면을 카메라 뒤에서 한 번에 자를 때 상가 쪽 그림자가 툭 바뀌지 않게 — 평면 · 길이 방향 자르기만)
  const shadowDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, clippingPlanes: [hPlane, zPlane], clipShadows: true, side: THREE.DoubleSide });
  const bridge = new THREE.Group(); scene.add(bridge); const capG = { bridge: [], cores: [], house: [], lcore: [], land: [] };
  bg.scene.updateMatrixWorld(true);
  bg.scene.traverse((o) => { if (!o.isMesh) return; const name = o.material?.name || o.name, c = info.layers[name]?.color || [220, 220, 220]; let geo = prep(o.geometry.clone().applyMatrix4(o.matrixWorld));
    if (name === "엘리베이터") geo = dropTris(geo, (a, q) => Math.abs((a[q] + a[q + 3] + a[q + 6]) / 3 - LX) < 1.6);   /* 육지 단면에서 자를 코어 둘 (x = LX) — 두께 없는 통 대신 아래에서 벽 두께 있는 코어로 세움 */
    if (/서비스/.test(name)) geo = dropSlivers(geo);
    const isCore = name === "엘리베이터" || name === "원형계단"; if (!/유리/.test(name)) (isCore ? capG.cores : capG.bridge).push(geo);
    const m = new THREE.Mesh(geo, cuttable(bridgeMat(name, c), isCore ? [hPlane, cPlane, zPlane] : [hPlane, vPlane, zPlane])); m.name = name; m.customDepthMaterial = shadowDepth; m.castShadow = !/유리/.test(name); m.receiveShadow = true; if (/유리/.test(name)) m.renderOrder = 5; bridge.add(m); });
  // ── 육지 (2026-12-07 6차 · 7차 — 사용자: 단면을 육지에서도 · 육지에서는 브릿지 코어를 잘라 땅에서 승강기로 올라오는 것까지 · 바다 단면과 좌우 같게 · 실사처럼) ──
  //   두 벌: ① 물가 (해안선 너머 x > 약 16 — 01 ~ 04 숏의 먼 배경) ② 내륙 (05 육지 단면 숏에서만 — 바다 단면과 같은 쪽(−x)을 보되 바다 대신 길 · 마을 · 언덕이 깔림).
  //   땅은 밑 · 옆을 막은 닫힌 덩어리 (잘린 면 덮개를 스텐실로 셈). x = LX 의 승강기 코어 둘은 모델의 두께 없는 통 대신 벽 두께 있는 코어로.
  const sst = (k) => { k = cl(k); return k * k * (3 - 2 * k); }, rng = (a, b, s) => { const o = []; for (let x = a; x < b - 1e-6; x += s) o.push(x); return o; }, grow = (a, b, d0) => { const o = []; for (let x = a, d = d0; x < b; d *= 1.22, x += d) o.push(x); o.push(b); return o; };
  const landH = (x, z) => { const xc = 16 + 5 * Math.sin(z * 0.021 + 0.6) + 3 * Math.sin(z * 0.057) + 0.0006 * z * z, sm = sst((x - xc + 8) / 17), flat = cl((Math.abs(z) - 14) / 26), fs = sst((Math.hypot(x - LX, z) - 110) / 380);
    const und = 0.45 * Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.13 + 0.7) + 0.35 * Math.sin(x * 0.047 + z * 0.031), hill = 26 * fs * (0.55 + 0.45 * Math.sin(x * 0.0061 + 1.0) * Math.cos(z * 0.0052 + 0.5));
    return SEA - 5 + (G - SEA + 5) * sm + sm * (flat * und + hill); };
  const landH2 = (x, z) => { const f2 = sst(Math.max(Math.abs(z) - 105, -x - 270) / 50), hs = sst(Math.max(Math.abs(z) - 125, -x - 300, 0) / 300);   // 내륙: 마을 자리는 평평 · 그 밖은 완만 · 멀리 언덕
    return G + f2 * (0.5 * Math.sin(x * 0.07 + 1.3) * Math.sin(z * 0.09 + 0.7) + 0.4 * Math.sin(x * 0.031 + z * 0.023)) + 36 * hs * (0.6 + 0.4 * Math.sin(x * 0.0071 + 0.4) * Math.cos(z * 0.0063 + 1.1)); };
  const mkLand = (xs, zs, hOf) => { const nx = xs.length, nz = zs.length, YB = -60, P = [], I = [], U = [], v = (x, y, z) => { P.push(x, y, z); U.push(x, z); return P.length / 3 - 1; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) v(xs[i], hOf(xs[i], zs[j]), zs[j]);
    for (let i = 0; i < nx - 1; i++) for (let j = 0; j < nz - 1; j++) { const a = i * nz + j, b = a + 1, c = a + nz, d = c + 1; I.push(a, b, c, b, d, c); }
    const top = (i, j) => [xs[i], hOf(xs[i], zs[j]), zs[j]], quad = (A, B, flip) => { const a = v(...A), b = v(...B), a2 = v(A[0], YB, A[2]), b2 = v(B[0], YB, B[2]); if (flip) I.push(a, b, a2, b, b2, a2); else I.push(a, a2, b, b, a2, b2); };
    for (let j = 0; j < nz - 1; j++) { quad(top(0, j), top(0, j + 1), false); quad(top(nx - 1, j), top(nx - 1, j + 1), true); }
    for (let i = 0; i < nx - 1; i++) { quad(top(i, 0), top(i + 1, 0), true); quad(top(i, nz - 1), top(i + 1, nz - 1), false); }
    { const a = v(xs[0], YB, zs[0]), b = v(xs[nx - 1], YB, zs[0]), c = v(xs[0], YB, zs[nz - 1]), d = v(xs[nx - 1], YB, zs[nz - 1]); I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
  // 땅 재질 = 풀 사진 질감을 두 크기로 섞음(타일 반복 감춤) + 큰 얼룩 · 마른 풀 얼룩 · 언덕은 숲색 · 물가는 모래색
  const ground = (m) => { m.userData.conc = "gnd"; (m.userData.hooks || (m.userData.hooks = [])).push((sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vGP;
        float gh( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
        float gn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( gh( i ), gh( i + vec2( 1, 0 ) ), f.x ), mix( gh( i + vec2( 0, 1 ) ), gh( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        float gf( vec2 p ) { return 0.5 * gn( p ) + 0.25 * gn( p * 2.1 + 3.7 ) + 0.125 * gn( p * 4.3 + 9.1 ) + 0.0625 * gn( p * 8.7 ); }`)
        .replace("#include <map_fragment>", `#include <map_fragment>
        { float b = gf( vGP.xz * 0.05 ), b2 = gf( vGP.xz * 0.45 + 7.0 ), b3 = gf( vGP.xz * 0.013 + 11.0 ); vec3 t2 = texture2D( map, vMapUv * 0.23 + 0.37 ).rgb, t3 = texture2D( map, vMapUv * 0.061 + 0.11 ).rgb;
          float lum = dot( mix( mix( diffuseColor.rgb, t2, 0.45 ), t3, 0.3 ), vec3( 0.3, 0.6, 0.1 ) ) / 0.052;   /* 사진(성긴 풀 — 갈색)은 밝기 결만 */
          vec3 gcol = mix( vec3( 0.082, 0.125, 0.045 ), vec3( 0.165, 0.155, 0.07 ), 0.8 * smoothstep( 0.36, 0.62, b3 ) ); gcol = mix( gcol, vec3( 0.17, 0.14, 0.10 ), 0.7 * smoothstep( 0.52, 0.72, b2 ) ); gcol *= 0.8 + 0.5 * gf( vGP.xz * 0.21 + 5.0 );
          diffuseColor.rgb = gcol * mix( 1.0, clamp( lum, 0.35, 2.1 ), 0.6 ) * ( 0.82 + 0.4 * b );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.11, 0.19, 0.09 ) * ( 0.65 + 0.8 * gf( vGP.xz * 0.11 + 3.0 ) ), 0.88 * smoothstep( ${(G + 2.5).toFixed(1)}, ${(G + 10).toFixed(1)}, vGP.y ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.46, 0.43, 0.37 ) * ( 0.75 + 0.5 * b2 ), 1.0 - smoothstep( ${(SEA + 0.5).toFixed(1)}, ${(SEA + 2.8).toFixed(1)}, vGP.y + 0.8 * b2 ) ); }`); }); return m; };
  const groundMat = cuttable(ground(pbr("sparse_grass", 3.0, 0xffffff)), [vPlane]);
  const coastG = new THREE.Group(), inlandG = new THREE.Group(); coastG.name = "물가"; inlandG.name = "내륙"; inlandG.visible = false; scene.add(coastG, inlandG);
  const flatG = (w, d, cx, y, cz, mat, par) => { const m = new THREE.Mesh(prep(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(cx, y, cz)), mat); m.receiveShadow = true; par.add(m); return m; };
  { const zp = [...rng(0, 45, 1.5), ...grow(45, 1500, 2)], g = mkLand([...rng(4, 76, 1.5), ...grow(76, 1500, 2)], [...zp.slice(1).reverse().map((q) => -q), ...zp], landH), m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; m.name = "육지"; coastG.add(m); }
  const paveMat = cuttable(pbr("concrete_pavers", 1.92, new THREE.Color(1.75, 1.75, 1.72)), [vPlane]), roadMat = cuttable(pbr("asphalt_02", 3.0, new THREE.Color(1.35, 1.35, 1.35)), [vPlane]);
  flatG(122, 24, 89, G + 0.03, 0, paveMat, coastG);
  { const g = mkLand([...rng(-1500, -260, 45), ...rng(-260, LX + 30, 13), LX + 30], [...rng(-1500, -100, 45), ...rng(-100, 100, 20), ...rng(100, 1500, 45), 1500], landH2), m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; m.name = "육지 (내륙)"; inlandG.add(m); capG.land.push(g.toNonIndexed());
    // 브릿지 밑 찻길 (아스팔트 7 m + 가운데 끊긴 선) · 양옆 보도 (보도블록 5 m — 코어가 보도에 섬) · 옆길 셋
    flatG(480, 7, LX + 30 - 240, G + 0.02, 0, roadMat, inlandG); for (const s of [1, -1]) { flatG(480, 5, LX + 30 - 240, G + 0.035, s * 6, paveMat, inlandG); }
    for (const x of [-22, -78, -134]) flatG(5.5, 190, x, G + 0.016, 0, roadMat, inlandG);
    const lineM = cuttable(new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.85 }), [vPlane]), dash = []; for (let x = LX + 20; x > -400; x -= 8) dash.push(new THREE.PlaneGeometry(3, 0.14).rotateX(-Math.PI / 2).translate(x, G + 0.028, 0));
    for (const s of [1, -1]) dash.push(new THREE.PlaneGeometry(480, 0.2).rotateX(-Math.PI / 2).translate(LX + 30 - 240, G + 0.04, s * 3.6)); { const m = new THREE.Mesh(mergeGeometries(dash), lineM); m.receiveShadow = true; inlandG.add(m); } }
  // 육지 코어 둘 (x = LX, z = ±CZ): 바깥 반지름 1.15 · 벽 0.22 — 땅 문 = 바깥쪽 · 걷는 면 문 = 틈 쪽 (모델의 문 구멍과 같은 자리) · 기초 원판. 닫힌 덩어리를 쌓아 만듦 (스텐실 덮개)
  const ringGeo = (R, r, y0, y1, gap) => { const sh = new THREE.Shape(); if (!gap) { sh.absarc(0, 0, R, 0, Math.PI * 2, false); const hp = new THREE.Path(); hp.absarc(0, 0, r, 0, Math.PI * 2, true); sh.holes.push(hp); } else { const a0 = -gap * Math.PI / 2, a = a0 + 0.52, b = a0 + Math.PI * 2 - 0.52; sh.absarc(0, 0, R, a, b, false); sh.absarc(0, 0, r, b, a, true); sh.closePath(); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 48 }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g; };   /* 꼴 좌표 (x, −z) → 세운 뒤 z = −v */
  const discGeo = (R, y0, y1) => new THREE.CylinderGeometry(R, R, y1 - y0, 48).translate(0, (y0 + y1) / 2, 0), CR = 1.15, CRI = 0.93;
  const lcoreGeo = mergeGeometries([CZ, -CZ].map((cz) => { const sgn = Math.sign(cz); return mergeGeometries([discGeo(1.34, G - 1.6, G), ringGeo(CR, CRI, G, G + 2.15, sgn), ringGeo(CR, CRI, G + 2.15, WY, 0), ringGeo(CR, CRI, WY, WY + 2.15, -sgn), ringGeo(CR, CRI, WY + 2.15, 5.5, 0), discGeo(CR, 5.5, 5.7)].map(prep)).translate(LX, 0, cz); }));
  { const m = new THREE.Mesh(lcoreGeo, cuttable(bridgeMat("엘리베이터", info.layers["엘리베이터"]?.color || [220, 220, 220]), [hPlane, vPlane, zPlane])); m.name = "육지 코어"; m.customDepthMaterial = shadowDepth; m.castShadow = m.receiveShadow = true; bridge.add(m); capG.lcore.push(lcoreGeo); }
  // 승강기 칸 (코어 속 둥근 칸 — 단면에서 같이 잘려 속이 보임): 시장 쪽 코어의 칸이 땅 ↔ 걷는 면을 오르내리고, 건너편 칸은 걷는 면에 서 있음
  const carMat = cuttable(new THREE.MeshStandardMaterial({ color: 0x8f959b, roughness: 0.5, metalness: 0.8 }), [vPlane]), carFloor = cuttable(new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6, metalness: 0.3 }), [vPlane]);
  const mkCar = () => { const g = new THREE.Group(), add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m); return m; };
    add(new THREE.CylinderGeometry(0.88, 0.88, 0.08, 40).translate(0, 0.01, 0), carFloor); add(new THREE.CylinderGeometry(0.88, 0.88, 0.07, 40).translate(0, 2.33, 0), carMat);
    for (const th of [0.72, 0.72 + Math.PI]) add(new THREE.CylinderGeometry(0.88, 0.88, 2.26, 18, 1, true, th, Math.PI - 1.44).translate(0, 1.17, 0), carMat);
    add(new THREE.CircleGeometry(0.42, 24).rotateX(Math.PI / 2).translate(0, 2.285, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.36, 1.16), clippingPlanes: [vPlane] })); return g; };
  const lcar = mkCar(); lcar.position.set(LX, G, CZ); scene.add(lcar); { const l = new THREE.PointLight(0xffe2b8, 1.6, 4.5, 2); l.position.set(-0.3, 1.95, 0); lcar.add(l); }
  { const c2 = mkCar(); c2.position.set(LX, WY, -CZ); scene.add(c2); }
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6).translate(0, 0.5, 0), carFloor); cab.position.set(LX - 0.3, G + 2.37, CZ); scene.add(cab);
  // ── 마을: 공간 = 기단 · 벽 · 창틀 · 유리 · 창대 · 문 · 처마 · 지붕(박공 · 모임 · 평지붕 + 난간벽 · 물탱크 · 옥탑) · 실외기 · 담 — 재질마다 한 메시로 합침. 나무 = ez-tree (MIT) 인스턴스 ──
  //   (쓸 만한 CC0 공간 모델을 못 찾아 — Poly Haven 에는 공간이 없고 다른 곳은 로그인 · 라이선스 불명 — 율포 마을의 낮은 공간 꼴을 부품으로 지음)
  const K = (hex, k) => new THREE.Color(hex).multiplyScalar(k);   // (사진 질감의 평균 밝기를 되돌리는 배율 — 흰 미장 사진이 실제로는 중간 회색)
  const WNS = { normalScale: new THREE.Vector2(0.3, 0.3) };
  const TMAT = { plinth: () => pbr("concrete_wall_008", 2.7, K(0xcfcfca, 1.5)), w0: () => pbr("white_stucco", 1.2, K(0xf6f5f1, 1.1), WNS), w1: () => pbr("white_stucco", 1.2, K(0xf1ead9, 1.08), WNS), w2: () => pbr("white_stucco", 1.2, K(0xe9e3d8, 1.02), WNS), w3: () => pbr("red_brick_03", 1.0, new THREE.Color(1.7, 1.5, 1.42)), w4: () => pbr("white_stucco", 1.2, K(0xe2e9ec, 1.06), WNS), w5: () => pbr("white_stucco", 1.2, K(0xf3efe8, 1.1), WNS),
    r0: () => pbr("corrugated_iron_02", 2.7, 0x4b6480, { nomap: true }), r1: () => pbr("corrugated_iron_02", 2.7, 0x8a4a3b, { nomap: true }), r2: () => pbr("corrugated_iron_02", 2.7, 0x565d63, { nomap: true }), r3: () => pbr("corrugated_iron_02", 2.7, 0x4a6f6a, { nomap: true }), rt: () => pbr("concrete_wall_008", 2.7, 0x6f9a7c, { nomap: true }), rg: () => pbr("concrete_wall_008", 2.7, K(0xc8c8c2, 1.4)),
    frameW: () => new THREE.MeshStandardMaterial({ color: 0xf0f0ec, roughness: 0.5, metalness: 0.2 }), frameD: () => new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.45, metalness: 0.6 }), glass: () => new THREE.MeshPhysicalMaterial({ color: 0x1a2632, roughness: 0.05, metalness: 0, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.03 }),
    door: () => pbr("plywood", 0.5, K(0xa0633a, 1.5)), tankY: () => new THREE.MeshStandardMaterial({ color: 0xc9a84a, roughness: 0.6 }), tankB: () => new THREE.MeshStandardMaterial({ color: 0x4d7396, roughness: 0.6 }), ac: () => new THREE.MeshStandardMaterial({ color: 0xd9dcdd, roughness: 0.5, metalness: 0.3 }), fence: () => pbr("concrete_wall_008", 2.7, K(0xd2cfc6, 1.5)) }, TM = {};
  const lite = (o) => { for (const k of Object.keys(o.branch.sections)) o.branch.sections[k] = Math.max(3, Math.round(o.branch.sections[k] * 0.4)); for (const k of Object.keys(o.branch.segments)) o.branch.segments[k] = Math.max(3, Math.round(o.branch.segments[k] * 0.6)); return o; };
  let treeKinds = []; try { treeKinds = [["Oak Medium", 37, 8.5], ["Ash Medium", 41, 9.5], ["Pine Medium", 11, 11], ["Oak Large", 59, 12], ["Bush 1", 53, 1.7], ["Bush 2", 67, 1.3]].map(([pre, seed, hh]) => { const t = new Tree(); t.loadPreset(pre); t.options.seed = seed; lite(t.options); t.generate(); const bg = t.branchesMesh.geometry, lg = t.leavesMesh.geometry; bg.computeBoundingBox(); lg.computeBoundingBox();
      const bb = bg.boundingBox.clone().union(lg.boundingBox), k = hh / (bb.max.y - bb.min.y), m = new THREE.Matrix4().makeScale(k, k, k).premultiply(new THREE.Matrix4().makeTranslation(0, -bb.min.y * k, 0)); bg.applyMatrix4(m); lg.applyMatrix4(m);
      lg.computeBoundingBox(); const cc = lg.boundingBox.getCenter(new THREE.Vector3()), lp = lg.attributes.position, ln = lg.attributes.normal || new THREE.BufferAttribute(new Float32Array(lp.count * 3), 3), q = new THREE.Vector3(); for (let i = 0; i < lp.count; i++) { q.fromBufferAttribute(lp, i).sub(cc); q.y *= 0.6; q.normalize(); ln.setXYZ(i, q.x, q.y + 0.25, q.z); } lg.setAttribute("normal", ln);
      const bm = t.branchesMesh.material, lm = t.leavesMesh.material; return { bg, lg, bush: /Bush/.test(pre), bmat: new THREE.MeshStandardMaterial({ map: bm.map, normalMap: bm.normalMap, roughness: 0.9, color: 0xb8b0a8 }), lmat: new THREE.MeshStandardMaterial({ map: lm.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, color: 0xa9c48c }) }; }); } catch (e) { console.warn("나무 없음", e); }
  function town(hOf, seed) { let s2 = seed; const R = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647, L = new Map(), put = (k, g, M) => { let a = L.get(k); if (!a) L.set(k, a = []); a.push(M ? g.applyMatrix4(M) : g); }, B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), spots = [], trees = treeKinds.map(() => []);
    const free = (x, z, r) => spots.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2] + r);
    function house(x, z, yaw) { const w = 7 + R() * 4, d = 6 + R() * 2.5, fl = R() < 0.42 ? 2 : 1, fh = 2.9, H = 0.4 + fl * fh, wk = "w" + Math.floor(R() * 6), fk = R() < 0.35 ? "frameD" : "frameW", rt = R(), rad = Math.max(w, d) / 2 + 3.4; if (!free(x, z, rad)) return false; spots.push([x, z, rad]);
      const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, hOf(x, z) - 0.05, z); put("plinth", B(w + 0.12, 0.45, d + 0.12, 0, 0.225, 0), M); put(wk, B(w, H - 0.4, d, 0, 0.4 + (H - 0.4) / 2, 0), M);
      const doorBay = Math.floor(R() * Math.max(1, Math.floor(w / 2.5)));
      [[w, 0, d / 2, 0], [w, 0, -d / 2, Math.PI], [d, w / 2, 0, Math.PI / 2], [d, -w / 2, 0, -Math.PI / 2]].forEach(([len, fx, fz, ry], fi) => { const n = Math.max(1, Math.floor(len / 2.5)), F = new THREE.Matrix4().makeRotationY(ry).setPosition(fx, 0, fz).premultiply(M);
        for (let f = 0; f < fl; f++) for (let q = 0; q < n; q++) { const u = (q + 0.5) / n * len - len / 2, y0 = 0.4 + f * fh, skip = R();
          if (fi === 0 && f === 0 && q === doorBay) { put(fk, B(1.14, 2.2, 0.12, u, y0 + 1.1, 0), F); put("door", B(0.96, 2.08, 0.05, u, y0 + 1.05, 0.05), F); put("rg", B(2.0, 0.1, 1.0, u, y0 + 2.42, 0.5), F); put("plinth", B(1.6, 0.2, 0.8, u, y0 - 0.1, 0.4), F); continue; }
          if (fi > 1 && skip < 0.3) continue; const big = fi === 0 && skip > 0.6, W = big ? 1.9 : 1.25, Ht = big ? 1.5 : 1.25, yc = y0 + (big ? 1.3 : 1.55);
          put(fk, B(W + 0.14, Ht + 0.14, 0.14, u, yc, 0), F); put("glass", B(W, Ht, 0.02, u, yc, 0.075), F); put(fk, B(0.05, Ht, 0.03, u, yc, 0.09), F); put("plinth", B(W + 0.3, 0.05, 0.2, u, yc - Ht / 2 - 0.095, 0.1), F); } });
      if (rt < 0.38) { put("rg", B(w + 0.3, 0.14, d + 0.3, 0, H + 0.07, 0), M); put("rt", B(w - 0.3, 0.02, d - 0.3, 0, H + 0.15, 0), M);
        for (const [pw, pd, px, pz] of [[w + 0.3, 0.16, 0, d / 2 + 0.07], [w + 0.3, 0.16, 0, -d / 2 - 0.07], [0.16, d + 0.3, w / 2 + 0.07, 0], [0.16, d + 0.3, -w / 2 - 0.07, 0]]) put(wk, B(pw, 0.55, pd, px, H + 0.415, pz), M);
        if (R() < 0.7) { const tx = (R() - 0.5) * (w - 2.6), tz = (R() - 0.5) * (d - 2.6); put(R() < 0.6 ? "tankY" : "tankB", new THREE.CylinderGeometry(0.62, 0.62, 1.25, 18).translate(tx, H + 1.18, tz), M); put("frameD", B(1.3, 0.4, 1.3, tx, H + 0.35, tz), M); }
        if (fl === 2 || R() < 0.3) { put(wk, B(2.3, 2.3, 2.6, -w / 2 + 1.3, H + 1.29, -d / 2 + 1.45), M); put("rg", B(2.6, 0.12, 2.9, -w / 2 + 1.3, H + 2.5, -d / 2 + 1.45), M); } }
      else { const rk = "r" + Math.floor(R() * 4), ov = 0.5, rh = Math.min(w, d) * 0.28; put("rg", B(w + 2 * ov, 0.12, d + 2 * ov, 0, H + 0.06, 0), M);
        if (rt < 0.72) { const Lr = Math.max(w, d) + 2 * ov, S = Math.min(w, d) / 2 + ov, sh = new THREE.Shape(); sh.moveTo(-S, 0); sh.lineTo(S, 0); sh.lineTo(0, rh); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: Lr, bevelEnabled: false }).translate(0, 0, -Lr / 2); if (w >= d) g.rotateY(Math.PI / 2); put(rk, g.translate(0, H + 0.12, 0), M); }
        else put(rk, new THREE.ConeGeometry(Math.SQRT2, rh, 4, 1).rotateY(Math.PI / 4).scale(w / 2 + ov, 1, d / 2 + ov).translate(0, H + 0.12 + rh / 2, 0), M); }
      if (R() < 0.55) put("ac", B(0.8, 0.55, 0.3, w / 2 - 1.2, 0.4 + 0.45, -d / 2 - 0.16), M);
      if (R() < 0.6) { const yw = w + 4.6, yd = d + 4.6, t = 0.15, hh = 1.25, gw = (yw - 2.4) / 2; put("fence", B(yw, hh, t, 0, hh / 2, -yd / 2), M); for (const s of [1, -1]) { put("fence", B(t, hh, yd, s * yw / 2, hh / 2, 0), M); put("fence", B(gw, hh, t, s * (gw / 2 + 1.2), hh / 2, yd / 2), M); }
        if (trees[4] && R() < 0.7) trees[4 + (R() < 0.5 ? 0 : 1)]?.push([x + Math.cos(yaw) * (yw / 2 - 1) + Math.sin(yaw) * (yd / 2 - 1), z - Math.sin(yaw) * (yw / 2 - 1) + Math.cos(yaw) * (yd / 2 - 1), 0.8 + R() * 0.5, R() * 6.28]); }
      return true; }
    const tree = (x, z, k = Math.floor(R() * 4), r = 2.4) => { if (!trees[k] || !free(x, z, r)) return; spots.push([x, z, r]); trees[k].push([x, z, 0.75 + R() * 0.55, R() * 6.28]); };
    function flush(par) { for (const [k, list] of L) { const m = new THREE.Mesh(mergeGeometries(list.map(prep)), TM[k] || (TM[k] = TMAT[k]())); m.castShadow = k !== "glass"; m.receiveShadow = true; par.add(m); }
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V3 = new THREE.Vector3(), S3 = new THREE.Vector3();
      treeKinds.forEach((k, ki) => { const at = trees[ki]; if (!at.length) return; for (const [geo, mat, leaf] of [[k.bg, k.bmat, 0], [k.lg, k.lmat, 1]]) { const im = new THREE.InstancedMesh(geo, mat, at.length); at.forEach(([x, z, sc, yaw], i) => { M.compose(V3.set(x, hOf(x, z) - 0.12, z), Q.setFromAxisAngle(Y, yaw), S3.setScalar(sc)); im.setMatrixAt(i, M); }); im.castShadow = true; im.receiveShadow = !leaf; im.frustumCulled = false; if (leaf) im.userData.noAO = true; par.add(im); } }); }
    return { R, house, tree, free, spots, flush }; }
  // ① 물가 마을 (승강기 숏의 먼 왼쪽)
  const village = new THREE.Group(); village.name = "마을"; coastG.add(village);
  { const T = town(landH, 77), ok = (x, z) => landH(x, z) > G - 0.5 && landH(x, z) < G + 2.5; for (let i = 0; i < 40; i++) { const x = 26 + T.R() * 40, z = 46 + T.R() * 140; if (ok(x, z)) T.house(x, z, T.R() * 6.28); }
    for (let i = 0; i < 90; i++) { const x = 20 + T.R() * 60, z = (i % 4 ? 1 : -1) * (38 + T.R() * 150); if (ok(x, z)) T.tree(x, z); } T.flush(village); }
  // ② 내륙 마을 (육지 단면 뒤 — 길 양옆으로 줄지어 선 공간 · 가로수 · 뒤쪽 숲)
  { const T = town(landH2, 131); T.spots.push([LX, CZ, 5], [LX, -CZ, 5]);
    for (const sgn of [1, -1]) for (let row = 0; row < 5; row++) for (let x = 27 - T.R() * 7; x > -250; x -= 14 + T.R() * 7) { if (T.R() < 0.1 || [-22, -78, -134].some((q) => Math.abs(x - q) < 9.5)) continue; T.house(x, sgn * (18.5 + row * 19.5) + (T.R() - 0.5) * 4, (sgn > 0 ? Math.PI : 0) + (T.R() - 0.5) * 0.16); }
    for (const sgn of [1, -1]) for (let x = 34; x > -260; x -= 15 + T.R() * 4) { if ([-22, -78, -134].some((q) => Math.abs(x - q) < 5)) continue; T.tree(x, sgn * 9.4, 1, 1.2); }                                                // 가로수
    for (let i = 0; i < 420; i++) T.tree(36 - T.R() * 330, (i % 2 ? 1 : -1) * (13 + T.R() * 150));                                                                                                                      // 공간 사이 · 뒤
    for (let i = 0; i < 260; i++) { const a = T.R(); T.tree(a < 0.5 ? -270 - T.R() * 260 : 30 - T.R() * 560, a < 0.5 ? (T.R() - 0.5) * 520 : (i % 2 ? 1 : -1) * (128 + T.R() * 190), Math.floor(T.R() * 4), 3.2); }   // 언덕 기슭 숲
    { const pole = [], wire = [], B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z); for (let x = 28; x > -330; x -= 30) { pole.push(new THREE.CylinderGeometry(0.11, 0.15, 9.5, 10).translate(x, G + 4.75, 8.9), B(0.1, 0.1, 1.9, x, G + 8.9, 8.9), B(0.1, 0.1, 1.5, x, G + 8.2, 8.9), new THREE.CylinderGeometry(0.22, 0.22, 0.55, 10).translate(x + 0.25, G + 7.3, 8.9));
        for (const dz of [-0.8, 0, 0.8]) { const n = 6; for (let q = 0; q < n; q++) { const a = q / n, b = (q + 1) / n, sag = (u) => -0.9 * 4 * u * (1 - u), g = new THREE.BoxGeometry(30 / n * 1.002, 0.025, 0.025); g.rotateZ(Math.atan2(sag(b) - sag(a), -30 / n) + Math.PI); wire.push(g.translate(x - 30 * (a + b) / 2, G + 8.95 + (sag(a) + sag(b)) / 2, 8.9 + dz)); } } }
      const pm = new THREE.Mesh(mergeGeometries(pole.map(prep)), TM.plinth || (TM.plinth = TMAT.plinth())); pm.castShadow = pm.receiveShadow = true; inlandG.add(pm); const wm = new THREE.Mesh(mergeGeometries(wire), new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.6 })); inlandG.add(wm); }
    T.flush(inlandG); }
  // 플랫폼 (원점 = 대차 가운데 · 날개 밑면 → 레일 윗면)
  const pf = new THREE.Group(), pfBody = new THREE.Group(); pf.add(pfBody); pfBody.position.y = RAIL; scene.add(pf); let car = null; const coreMats = [];
  for (const it of man.house?.mesh || []) { const v = it.v, pos = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { pos[i] = v[i]; pos[i + 1] = v[i + 2]; pos[i + 2] = -v[i + 1]; }
    const g0 = new THREE.BufferGeometry(); g0.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g0.setIndex(it.f);
    const isGlass = /유리/.test(it.layer), mat = cuttable(houseMat(it.layer, it.color || [230, 230, 230]), [hPlane, zPlane]); const pg = prep(g0); if (!isGlass && it.layer !== "엘리베이터") capG.house.push(pg); const m = new THREE.Mesh(pg, mat); m.name = it.layer; m.castShadow = !isGlass; m.receiveShadow = true; if (isGlass) m.renderOrder = 5;
    if (it.layer === "엘리베이터") { car = new THREE.Group(); car.add(m); pfBody.add(car); } else pfBody.add(m);
    }
  // 바다 = three.js 예제의 Water (MIT — 장면이 비치는 평면 거울 + 흐르는 법선, vendor/three/examples/jsm/objects/Water.js · textures/waternormals.jpg)
  const water = new Water(new THREE.PlaneGeometry(6000, 6000), { textureWidth: 1024, textureHeight: 1024, waterNormals: TL.load("./vendor/three/examples/textures/waternormals.jpg", (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; }),
    sunDirection: SUN.clone(), sunColor: 0x8a8f96, waterColor: 0x0a4d5e, distortionScale: 2.2, fog: true });
  water.material.fragmentShader = water.material.fragmentShader.replace("float rf0 = 0.3;", "float rf0 = 0.1;").replace("reflectionSample * 0.9 + reflectionSample * specularLight", "reflectionSample * 0.7 + reflectionSample * specularLight");
  water.rotation.x = -Math.PI / 2; water.position.y = SEA; water.material.uniforms.size.value = 0.55; water.name = "sea"; scene.add(water);
  // 폭 방향 단면(S6) 동안은 물 반사에서 브릿지를 뺌 — 반사 그림에는 잘린 면 덮개가 없어 속이 빈 브릿지가 옅은 쐐기로 비쳤음
  let sectOn = 0; { const obr = water.onBeforeRender; water.onBeforeRender = function (...a) { const v = bridge.visible; if (sectOn) bridge.visible = false; obr.apply(this, a); bridge.visible = v; }; }

  // 구름 (높이 900m 판에 잡음 그림 — 하늘 · 바다 반사가 밋밋하지 않게)
  let cloud = null; if (!hdrOK) { const N = 512, cvs = document.createElement("canvas"); cvs.width = cvs.height = N; const cx = cvs.getContext("2d"), im = cx.createImageData(N, N); let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const G = [4, 8, 16, 32, 64].map((n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return [n, a]; });
    const smp = ([n, a], x, y) => { const fx = x * n, fy = y * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), g = (i, j) => a[((j % n + n) % n) * n + ((i % n + n) % n)]; return (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0, w = 0.5; for (const g of G) { v += w * smp(g, x / N, y / N); w *= 0.5; } const a = Math.max(0, Math.min(1, (v - 0.5) * 4.2)), q = (y * N + x) * 4; im.data[q] = im.data[q + 1] = im.data[q + 2] = 255; im.data[q + 3] = a * 235; }
    cx.putImageData(im, 0, 0); const ct = new THREE.CanvasTexture(cvs); ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.repeat.set(2.2, 2.2); ct.colorSpace = THREE.SRGBColorSpace;
    cloud = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, color: 0xf4f6f8, opacity: 0.9, side: THREE.DoubleSide })); cloud.rotation.x = Math.PI / 2; cloud.position.y = 900; cloud.renderOrder = -1; scene.add(cloud); cloud.userData.t = ct; }

  // ── 사람 (Rocketbox + 모션캡처) ──
  const animCache = new Map();
  async function anims(f) { if (!animCache.has(f)) animCache.set(f, fetch(`assets/people/anim_${f}.json`).then((r) => r.json()).then((j) => { const out = {};
      for (const [name, c] of Object.entries(j.clips)) { const dt = c.duration / c.n, times = new Float32Array(c.n + 1); for (let i = 0; i <= c.n; i++) times[i] = i * dt; const tracks = [];
        for (const [bone, a] of Object.entries(c.q)) { if (a.length === 4) tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, [0], a)); else { const v = new Float32Array((c.n + 1) * 4); v.set(a); v.set(a.slice(0, 4), c.n * 4); tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, v)); } }
        const pv = new Float32Array((c.n + 1) * 3); pv.set(c.p); pv.set(c.p.slice(0, 3), c.n * 3); tracks.push(new THREE.VectorKeyframeTrack(c.q.Bip01 ? "Bip01.position" : "Bip01_Pelvis.position", times, pv));
        out[name] = { clip: new THREE.AnimationClip(name, c.duration, tracks), speed: c.speed }; } return out; })); return animCache.get(f); }
  async function person(file, sex) { const [g, A] = await Promise.all([GL.loadAsync(`assets/people/${file}.glb`), anims(sex)]); const box = new THREE.Box3().setFromObject(g.scene), h = box.max.y - box.min.y, sc = h > 10 ? 1.7 / h * (sex === "f" ? 0.96 : 1) : 1;
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { o.material.side = o.material.alphaTest > 0 ? THREE.DoubleSide : THREE.FrontSide; o.material.envMapIntensity = 0.8; } } });
    g.scene.scale.setScalar(sc); g.scene.position.y = -box.min.y * sc; const root = new THREE.Group(); root.add(g.scene); scene.add(root);
    const mixer = new THREE.AnimationMixer(g.scene), acts = {}; for (const k of ["walk", "slow", "stroll", "idle_breathe_01", "idle_look_around_01", "gestic_talk_relaxed_01", "phone", "wave_01"]) if (A[k]) { acts[k] = mixer.clipAction(A[k].clip); acts[k].play(); acts[k].setEffectiveWeight(0); }
    let head = null, neck = null; g.scene.traverse((o) => { if (o.isBone) { if (/Head$/.test(o.name)) head = o; else if (/Neck$/.test(o.name)) neck = neck || o; } });
    return { root, mixer, acts, A, sc, cur: null, w: {}, head, neck, lk: { yaw: 0, pitch: 0 } }; }
  function setAct(p, name, dt, rate = 1) { for (const k in p.acts) { const want = k === name ? 1 : 0; p.w[k] = (p.w[k] ?? 0) + (want - (p.w[k] ?? 0)) * Math.min(1, dt * 7); p.acts[k].setEffectiveWeight(p.w[k]); } if (p.acts[name]) p.acts[name].timeScale = rate; }
  const [hero, ...others] = await Promise.all([person("m09", "m"), person("f05", "f"), person("m13", "m"), person("f03", "f"), person("m05", "m"), person("f09", "f")]);
  hero.root.scale.setScalar(0.9);   // 주인공을 살짝 작게 (사용자: 승강기 장면에서 사람이 커 보임 — 승강기 칸 1.36 × 1.1 × 2.25 m 안에서 1.7 m 가 꽉 차 보였음 → 약 1.53 m)
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 20), new THREE.MeshBasicMaterial({ color: 0xff3b4a, fog: false })); mark.rotation.x = Math.PI; mark.position.y = 2.15; hero.root.add(mark);
  const vis = await person("f03", "f"); vis.root.scale.setScalar(0.94); vis.root.rotation.y = Math.PI; const vmark = mark.clone(); vis.root.add(vmark);   // 육지에서 승강기로 올라오는 사람
  const peds = await Promise.all([person("m05", "m"), person("f09", "f"), person("m13", "m")]);   // 내륙 길의 행인
  // 상가 앞 진열 (칸 종류마다) + 상인 — 자리 = 생성규칙이 낸 칸(info.spaces), 상인이 서는 바닥은 브릿지 모델을 위에서 쏘아 잼
  const RC = new THREE.Raycaster(), solidB = bridge.children.filter((o) => !/유리/.test(o.name));
  const floorAt = (x, z) => { RC.set(new THREE.Vector3(x, WY + 1.9, z), new THREE.Vector3(0, -1, 0)); RC.far = 4.5; for (const h of RC.intersectObjects(solidB, false)) if (h.face && Math.abs(h.face.normal.y) > 0.7) return h.point.y; return WY; };
  const goods = new THREE.Group(); scene.add(goods); const GM = {}, gm = (c, r = 0.7, mt = 0) => GM[c + "|" + r + mt] || (GM[c + "|" + r + mt] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: mt }));
  const gbox = (x0, x1, y0, y1, z0, z1, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; goods.add(m); return m; };
  const woodT = pbr("plywood", 0.8, 0xd9b98c), sph = new THREE.SphereGeometry(1, 12, 9); let rs = 5; const R = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  const vendorSpots = [];
  for (const sp of info.spaces || []) { const xs = sp.poly.map((p) => p[0]), ys = sp.poly.map((p) => -p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), zf = Math.min(...ys); if (x1 < -40 || x0 > 14 || /rest|service/.test(sp.type) || x1 - x0 < 2.4) continue;
    const a = x0 + 0.45, b = Math.min(x1 - 0.45, a + 3.4), z0 = zf - 1.0, z1 = zf - 0.35, top = WY + 0.78;
    gbox(a, b, WY + 0.7, top, z0, z1, woodT); for (const xx of [a + 0.06, b - 0.12]) for (const zz of [z0 + 0.04, z1 - 0.1]) gbox(xx, xx + 0.06, WY, WY + 0.7, zz, zz + 0.06, gm(0x4a4d52, 0.5, 0.8));
    const fish = /fish|chojang/.test(sp.type), dry = /drygoods|shop|store/.test(sp.type);
    for (let x = a + 0.08; x < b - 0.5; x += 0.62) { const w = 0.54; if (fish) { gbox(x, x + w, top, top + 0.1, z0 + 0.06, z1 - 0.06, gm(0xf3f7fa, 0.35)); for (let q = 0; q < 5; q++) { const f = new THREE.Mesh(sph, gm([0xb9c4cc, 0x9fb0bb, 0xd7a79a, 0x8d99a3][q % 4], 0.3, 0.55)); f.scale.set(0.2, 0.035, 0.06); f.position.set(x + 0.12 + R() * 0.3, top + 0.12, z0 + 0.14 + q * 0.085); f.rotation.y = (R() - 0.5) * 0.7; f.castShadow = true; goods.add(f); } }
      else { gbox(x, x + w, top, top + 0.16, z0 + 0.06, z1 - 0.06, gm(dry ? 0x9a7a52 : 0xb48a58, 0.85)); const col = dry ? [0x8a5a34, 0xa9793f, 0x5f4630] : [0xe8892f, 0xc8342c, 0x7fa64a, 0xf1c84b]; const c = col[Math.floor(R() * col.length)];
        for (let q = 0; q < 9; q++) { const f = new THREE.Mesh(sph, gm(c, 0.55)); const r = dry ? 0.05 : 0.055 + R() * 0.012; f.scale.setScalar(r); f.position.set(x + 0.1 + (q % 3) * 0.17 + R() * 0.02, top + 0.16 + r, z0 + 0.16 + Math.floor(q / 3) * 0.14); f.castShadow = true; goods.add(f); } } }
    vendorSpots.push([b + 0.42, zf - 0.62]); }
  const VFILES = [["m05", "m"], ["f03", "f"], ["m13", "m"], ["f09", "f"], ["f05", "f"]], vsel = vendorSpots.map((v, i) => [v, Math.abs(v[0] + 11.4), i]).sort((p, q) => p[1] - q[1]).slice(0, VFILES.length);
  const vendors = await Promise.all(vsel.map(async ([v], i) => { const p = await person(VFILES[i][0], VFILES[i][1]); p.root.position.set(v[0], WY, v[1]); p.root.rotation.y = -Math.PI * 0.72 + (i % 2 ? 0.25 : -0.15); p.idle = i % 2 ? "idle_look_around_01" : "gestic_talk_relaxed_01"; return p; }));
  // 다른 사람: 보행로를 한 방향으로 걷는 사람(끝에서 반대편으로 넘어감 — 제자리에서 돌아서지 않음) + 점포 앞에 선 사람
  const OTH = [{ z: 3.3, v: 1.28, dir: 1, ph: 12 }, { z: 2.5, v: 1.12, dir: -1, ph: 47 }, { z: -3.3, v: 1.32, dir: 1, ph: 96 }, { a: [-20.2, WY, 4.6], idle: "gestic_talk_relaxed_01", yaw: 0.2 }, { a: [-19.2, WY, 4.5], idle: "phone", yaw: -2.6 }];
  // ── 주인공 (기획서 S1 ~ S8): 굽은 길(Catmull-Rom) + 가감속 — 걸음 속도 = 실제 속도, 서면 숨쉬기로 이어짐 ──
  const crv = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, "centripetal");
  const C1 = crv([[PX - 3.2, -1.3], [PX - 2.85, -0.6], [PX - 2.3, -0.05], [PX - 0.85, 0]]);                                             // 거실 → 승강기
  const C2 = crv([[PX - 0.85, 0], [PX - 2.2, 0], [PX - 2.6, 1.1], [PX - 2.1, 2.5], [-14.4, 3.3], [-12.5, 3.85], [-11.4, 4.0]]);       // 승강기 → 발판 → 보행로 → 수산 점포 앞
  const MOVES = [[8.0, 10.4, C1, 0]];   // (4차: 승강기로 걷는 면에 닿으면 바로 브릿지 단면 — 보행로 · 상가 · 돌아오는 길은 뺌. 긴 판 = 기획서 9장)
  const trap = (k) => { const a = 0.16; k = cl(k); return k < a ? k * k / (2 * a * (1 - a)) : k > 1 - a ? 1 - (1 - k) * (1 - k) / (2 * a * (1 - a)) : (k - a / 2) / (1 - a); };   // 가속 · 등속 · 감속
  const liftY = (t) => FY + (WY - FY) * io(seg(t, 15.2, 19.0));
  const IN_CAR = (t) => t > 10.4, AT_STALL = () => false;
  // 육지 단면 (T5 ~): 땅을 걸어 코어 문으로 → 승강기 칸이 걷는 면까지 → 틈 쪽 문으로 나와 보행로를 따라 시장 쪽으로
  const VX = LX - 0.32, V1 = crv([[VX, 9.9], [VX, 7.5], [VX, CZ + 0.05]]), V2 = crv([[VX, CZ + 0.05], [VX - 0.05, 3.6], [VX - 0.5, 2.75], [VX - 1.8, 2.5], [VX - 4.2, 2.55]]);
  const TV = [T5 - 0.6, T5 + 3.8, T5 + 4.3, T5 + 8.7, T5 + 9.0, T5 + 13.9], _vp = new THREE.Vector3(), _vt = new THREE.Vector3();
  function visAt(t) { const out = t >= TV[4], c = out ? V2 : V1, a = out ? TV[4] : TV[0], b = out ? TV[5] : TV[1], u = (tt) => trap(seg(tt, a, b)), uu = u(t); c.getPointAt(uu, _vp); c.getTangentAt(Math.max(0.001, Math.min(0.999, uu)), _vt);
    return { x: _vp.x, y: G + (WY - G) * trap(seg(t, TV[2], TV[3])), z: _vp.z, dx: _vt.x, dz: _vt.z, v: t > a && t < b ? Math.abs(u(t + 0.03) - u(t - 0.03)) / 0.06 * c.getLength() : 0 }; }
  const _hp = new THREE.Vector3(), _ht = new THREE.Vector3();
  function along(t) { let m = MOVES[0], on = false; for (const q of MOVES) { if (t >= q[0]) m = q; } on = t > m[0] && t < m[1];
    const u = (tt) => { const k = trap(seg(tt, m[0], m[1])); return m[3] ? 1 - k : k; }, uu = t < MOVES[0][0] ? 0 : u(t); m[2].getPointAt(uu, _hp); m[2].getTangentAt(Math.max(0.001, Math.min(0.999, uu)), _ht); const sg = m[3] ? -1 : 1;
    const v = on ? Math.abs(u(t + 0.03) - u(t - 0.03)) / 0.06 * m[2].getLength() : 0; return { x: _hp.x, y: liftY(t), z: _hp.z, dx: _ht.x * sg, dz: _ht.z * sg, v }; }
  // 고개 돌리기 (모션캡처 자세 위에 얹음 — mixer.update 뒤에): 목 35% · 머리 65%, 몸 방향에서 ±60° · 위아래 ±25°
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _ax = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function look(p, tg, dt, w = 1) { const r = p.root, yb = r.rotation.y; let wy = 0, wp = 0;
    if (tg) { let d = Math.atan2(tg.x - r.position.x, tg.z - r.position.z) - yb; d = Math.atan2(Math.sin(d), Math.cos(d)); wy = Math.max(-1.05, Math.min(1.05, d)) * w; wp = Math.max(-0.45, Math.min(0.3, Math.atan2(tg.y - (r.position.y + 1.55), Math.hypot(tg.x - r.position.x, tg.z - r.position.z)))) * w; }
    const k = Math.min(1, dt * 3.5); p.lk.yaw += (wy - p.lk.yaw) * k; p.lk.pitch += (wp - p.lk.pitch) * k; if (Math.abs(p.lk.yaw) + Math.abs(p.lk.pitch) < 0.004) return;
    r.updateMatrixWorld(true); _ax.set(Math.cos(yb), 0, -Math.sin(yb));
    for (const [b, sh] of [[p.neck, 0.35], [p.head, 0.65]]) { if (!b) continue; _q1.setFromAxisAngle(UP, p.lk.yaw * sh); _q2.setFromAxisAngle(_ax, -p.lk.pitch * sh); _q1.multiply(_q2); b.parent.getWorldQuaternion(_pq); b.quaternion.premultiply(_q2.copy(_pq).invert().multiply(_q1).multiply(_pq)); } }
  // 장 본 것 (돌아올 때 손에)
  let hand = null; hero.root.traverse((o) => { if (o.isBone && /R_Hand$/.test(o.name)) hand = o; });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.13), new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.55 })); bag.castShadow = true; bag.visible = false; scene.add(bag);
  const TABLE = new THREE.Vector3(-11.6, WY + 0.86, 4.85), V0 = vendors[0] || null, _vh = new THREE.Vector3(), _hh = new THREE.Vector3();

  // ── 이름표 (숏마다 셋 이하 — 평면만 여섯) ──
  // 이름표 = 상자 없이 글자 · 가는 줄 · 점 (사례: 콜아웃은 그림을 돕는 것 — 상자 · 바탕을 빼고 수를 줄임). 숏마다 셋 안팎, '#' 로 시작하면 숫자(크게).
  const LABELS = [[7.9, 10.4, PX + 0.3, FY + 1.6, 0, "코어", -1, 1.0], [8.2, 10.4, PX - 4.4, FY + 0.4, -1.3, "거실", 1, 1.4], [8.5, 10.4, PX + 4.6, FY + 0.6, 0, "침실", -1, 1.4], [9.0, 10.4, PX - 6.6, FY + 2.6, -3.5, "#7.1 × 13.7 m", 1, 2.2],
    [15.0, 19.7, PX + 3.2, FY + 1.5, 0, "플랫폼", -1, 3], [17.6, 19.7, PX + 3.0, WY + 0.05, 0, "브릿지 걷는 면", -1, 3], [15.8, 19.7, PX - 1.75, -2.6, 0, "#9.9 m", 1, 3],
    [22.0, T5 - 0.9, CX, WY + 0.25, -3.4, "보행 영역|약 9 m", 1, 3], [23.6, T5 - 0.9, CX, 5.85, 9.6, "시장 영역|약 6 m", -1, 3],
    [T5 + 0.9, DUR - 1.4, LX, G + 0.06, -9.2, "땅", 1, 1.6], [T5 + 4.8, DUR - 1.4, LX, -1.6, CZ - 1.15, "#15.4 m", 1, 1.2], [T5 + 9.4, DUR - 1.4, LX, WY + 0.06, -CZ - 1.15, "브릿지 걷는 면", 1, 1.6]]
    .map(([a, b, x, y, z, txt, side, len]) => { const d = document.createElement("div"); d.style.cssText = "position:absolute;white-space:nowrap;display:flex;align-items:center;gap:8px;opacity:0;font-size:clamp(14px,1.3vw,24px)";
      const num = txt[0] === "#", [t1, t2] = (num ? txt.slice(1) : txt).split("|");
      d.innerHTML = `<i style="width:7px;height:7px;border-radius:50%;background:#ff3b4a;box-shadow:0 0 0 1.5px #fff;flex:none"></i><i style="width:${len}vw;height:1px;background:rgba(255,255,255,.85);flex:none"></i><span style="font-weight:${num ? 800 : 700};font-size:${num ? "1.45em" : "1em"};letter-spacing:${num ? "-.01em" : ".02em"};text-shadow:0 1px 3px rgba(0,0,0,.75),0 0 14px rgba(0,0,0,.55)"></span>`; d.lastChild.textContent = t1; if (t2) { const e = document.createElement("small"); e.textContent = t2; e.style.cssText = "margin-left:.6em;font-weight:500;opacity:.85;font-size:.86em"; d.lastChild.append(e); } if (side < 0) d.style.flexDirection = "row-reverse"; lab.append(d); return { a, b, p: new THREE.Vector3(x, y, z), d, side }; });

  // ── 후처리 ──
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, stencilBuffer: true })); composer.addPass(new RenderPass(scene, camera));
  // 잘린 면 덮개 = three.js 예제 webgl_clipping_stencil 방식 (MIT): 자르는 면마다 뒷면 +1 · 앞면 −1 로 스텐실을 세고, 0 이 아닌 곳(= 덩어리 속)에만 그 면 자리의 판을 그림.
  //   따로 둔 장면(capScene)을 본 장면 바로 뒤에 같은 판(깊이 그대로)에 그림 — GTAO · 심도의 덮어쓰기 재질 패스에 스텐실 메시가 섞이지 않게.
  const capScene = new THREE.Scene(), capPf = new THREE.Group(), capPfBody = new THREE.Group(); capPf.add(capPfBody); capPfBody.position.y = RAIL; capScene.add(capPf);
  const posOnly = (list) => (list.length ? mergeGeometries(list.map((g) => { const q = new THREE.BufferGeometry(); q.setAttribute("position", g.attributes.position); return q; })) : null);
  // 스텐실로 세는 형상은 닫힌 껍질만: 한 삼각형만 쓰는 모서리(열린 가장자리)가 있는 삼각형을 되풀이해 벗겨 냄 — 열린 면 · 외톨이 면은 앞 · 뒤 면 수가 안 맞아 덮개가 엉뚱한 곳(가는 검은 세로줄)에 칠해졌음
  function closedOnly(g) { if (!g) return null; const p = g.attributes.position, ix = g.index, n = (ix ? ix.count : p.count) / 3 | 0, key = new Map(), vid = new Int32Array(n * 3); let nv = 0;
    for (let i = 0; i < n * 3; i++) { const j = ix ? ix.getX(i) : i, k = Math.round(p.getX(j) * 500) + "," + Math.round(p.getY(j) * 500) + "," + Math.round(p.getZ(j) * 500); let v = key.get(k); if (v === undefined) { v = nv++; key.set(k, v); } vid[i] = v; }
    const alive = new Uint8Array(n).fill(1), em = new Map(), ek = (a, b) => (a < b ? a * nv + b : b * nv + a);
    for (let t = 0; t < n; t++) { const a = vid[t * 3], b = vid[t * 3 + 1], c = vid[t * 3 + 2]; if (a === b || b === c || a === c) { alive[t] = 0; continue; } for (const k of [ek(a, b), ek(b, c), ek(c, a)]) { const l = em.get(k); if (l) l.push(t); else em.set(k, [t]); } }
    const cnt = new Map(); for (const [k, l] of em) cnt.set(k, l.length); const q = []; for (const [k, c] of cnt) if (c === 1) q.push(k);
    while (q.length) { const k = q.pop(); if (cnt.get(k) !== 1) continue; const t = em.get(k).find((x) => alive[x]); if (t === undefined) continue; alive[t] = 0; const a = vid[t * 3], b = vid[t * 3 + 1], c = vid[t * 3 + 2]; for (const k2 of [ek(a, b), ek(b, c), ek(c, a)]) { const c2 = cnt.get(k2) - 1; cnt.set(k2, c2); if (c2 === 1) q.push(k2); } }
    let m = 0; for (let t = 0; t < n; t++) m += alive[t]; const out = new Float32Array(m * 9); let o = 0;
    for (let t = 0; t < n; t++) { if (!alive[t]) continue; for (let e = 0; e < 3; e++) { const j = ix ? ix.getX(t * 3 + e) : t * 3 + e; out[o++] = p.getX(j); out[o++] = p.getY(j); out[o++] = p.getZ(j); } }
    const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.BufferAttribute(out, 3)); r.userData.dropped = n - m; r.userData.tris = n; return r; }
  const GEO = { bridge: posOnly(capG.bridge), cores: null, house: posOnly(capG.house), lcore: posOnly(capG.lcore), land: posOnly(capG.land) };   // 코어 = 두께 없는 통(열린 면)이라 스텐실로 못 셈 → 덮개 없이 속이 보이게
  function stencilPair(geo, plane, order, parent) { if (!geo) return []; const base = { depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, clippingPlanes: [plane] }, out = [];
    for (const [side, op] of [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]]) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ ...base, side, stencilFail: op, stencilZFail: op, stencilZPass: op })); m.renderOrder = order; m.frustumCulled = false; parent.add(m); out.push(m); } return out; }
  const CUTS = [[hPlane, [[GEO.house, capPfBody], [GEO.cores, capScene]]], [vPlane, [[GEO.bridge, capScene], [GEO.lcore, capScene]]], [zPlane, [[GEO.bridge, capScene], [GEO.cores, capScene], [GEO.house, capPfBody]]], [vPlane, [[GEO.land, capScene]], 0xb79a7c, 2.2]].map(([plane, parts, col, ord], i) => { const o1 = ord ?? i * 2 + 1;   /* 넷째 = 땅의 잘린 면 (흙색 — 콘크리트 덮개보다 먼저 그려 코어 기초가 그 위에 남게) */
    const sten = parts.flatMap(([g, par]) => stencilPair(g, plane, o1, par));
    const cap = new THREE.Mesh(plane === vPlane ? new THREE.PlaneGeometry(1, 1) : new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: col ?? 0x15171a,   /* 폭 방향 덮개는 브릿지 단면 높이(−2.9 ~ 9.5)만 — 바다까지 내려간 가는 배관 기둥에 번지지 않게 */ side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp, fog: false }));
    cap.renderOrder = ord ? ord + 0.4 : i * 2 + 2; if (ord) { const st = TL.load("assets/textures/forest_ground_04/diff.jpg"); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(900 / 7, 60 / 7); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; cap.material.map = st; }   /* 잘린 땅 = 흙 질감 (사례: 잘린 면에 옅은 질감) */ cap.frustumCulled = false; cap.onAfterRender = (r) => r.clearStencil(); capScene.add(cap); return { plane, sten, cap, on(v, sz) { cap.visible = v; for (const m of sten) m.visible = v; if (v) { plane.coplanarPoint(cap.position); if (plane === vPlane) { const q = sz || [34, 12.4, 3.3]; cap.scale.set(q[0], q[1], 1); cap.position.y += q[2]; } if (!ord) cap.position.addScaledVector(plane.normal, -0.004);   /* 콘크리트 덮개는 4 mm 앞으로 (같은 면의 흙 덮개와 깊이가 겹쳐 줄무늬가 졌음) */ cap.lookAt(cap.position.x - plane.normal.x, cap.position.y - plane.normal.y, cap.position.z - plane.normal.z); } } }; });
  { const capPass = new RenderPass(capScene, camera); capPass.clear = false; capPass.clearDepth = false; composer.addPass(capPass); }
  let gtao = null; try { gtao = new GTAOPass(scene, camera, 16, 16); gtao.blendIntensity = 1.0; gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 }); gtao.normalMaterial.side = THREE.DoubleSide;
    { const nm = new Map(), keep = []; const nmOf = (m) => { const pl = m.clippingPlanes || [], k = pl.map((p) => [hPlane, vPlane, zPlane, cPlane].indexOf(p)).join(","); let r = nm.get(k); if (!r) { r = gtao.normalMaterial.clone(); r.clippingPlanes = pl.length ? pl : null; r.side = THREE.DoubleSide; nm.set(k, r); } return r; };
      const ro = gtao.renderOverride.bind(gtao); gtao.renderOverride = (rd, om, rt, cc, ca) => { if (om !== gtao.normalMaterial) return ro(rd, om, rt, cc, ca);
        keep.length = 0; scene.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; keep.push(o, o.material); if (o.material.transparent || o.userData.noAO || o.material.isShaderMaterial && !o.isWater) { o.__nv = o.visible; o.visible = false; } else o.material = nmOf(o.material); });
        const oc = new THREE.Color(); rd.getClearColor(oc); const oa = rd.getClearAlpha(), au = rd.autoClear; rd.setRenderTarget(rt); rd.autoClear = false; rd.setClearColor(0x7777ff); rd.setClearAlpha(1); rd.clear(); rd.render(scene, camera); rd.autoClear = au; rd.setClearColor(oc); rd.setClearAlpha(oa);
        for (let i = 0; i < keep.length; i += 2) { const o = keep[i]; o.material = keep[i + 1]; if (o.__nv !== undefined) { o.visible = o.__nv; delete o.__nv; } } }; } if (opt.ao !== false) composer.addPass(gtao); } catch (e) { console.warn("GTAO 없음", e); }
  let bokeh = null; try { bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0.0006, maxblur: 0.006 }); bokeh.materialDepth.clippingPlanes = [hPlane, vPlane, zPlane]; bokeh.enabled = false; composer.addPass(bokeh); } catch (e) { console.warn("심도 없음", e); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.7; composer.addPass(new UnrealBloomPass(new THREE.Vector2(800, 450), 0.07, 0.6, 0.95)); composer.addPass(new OutputPass());
  // 색 보정 (기획서 8장): 약한 대비 · 밝은 곳 따뜻 / 그늘 푸르게 · 비네트 · 아주 약한 입자 · 시작 끝 페이드 (종이색)
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFade: { value: 1 }, uVig: { value: 0.3 }, uGrain: { value: 0.022 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uFade, uVig, uGrain; varying vec2 vUv;
      float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
      void main() { vec3 c = texture2D( tDiffuse, vUv ).rgb; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.3 ); c = mix( vec3( l ), c, 1.05 );
        c *= mix( vec3( 0.955, 0.995, 1.05 ), vec3( 1.045, 1.0, 0.95 ), smoothstep( 0.18, 0.78, l ) );
        vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.78 ); c *= 1.0 - uVig * smoothstep( 0.32, 0.86, length( q ) );
        c += ( h21( vUv * 911.0 + fract( uTime ) * 37.0 ) - 0.5 ) * uGrain;
        gl_FragColor = vec4( mix( c, vec3( 0.953, 0.953, 0.949 ), uFade ), 1.0 ); }` });
  composer.addPass(grade);
  const smaa = new SMAAPass(16, 16); composer.addPass(smaa);

  // ── 카메라 ──
  const elev = (h) => { const yc = Math.max(-6.3, Math.min(3.3, h.y + 1.4)); return { p: [PX + 2.2, yc - 1.2, -27], q: [PX + 2.2, yc - 1.9, 0], fov: 30 }; };   // (그림을 화면 오른쪽에 — 왼쪽 아래 자막과 안 겹치게)   // 길이 방향 단면을 옆에서 — 승강기와 같이 오르내림 (자막 자리를 비우려고 그림을 화면 위쪽에)
  const SHOTS = [
    [0,    (t, h, px) => ({ p: [px + 24, -7.5, -36], q: [px + 1, -4.0, 0], fov: 34 })],                                              // S1 자리 잡기: 낮게, 플랫폼과 나란히
    [5.2,  (t) => ({ p: [PX + 0.4, 21 - 1.4 * seg(t, 6, 11.5), -6.5], q: [PX, -7.5, -0.4], fov: 32 })],                              // S2 평면: 위에서, 아주 느리게 다가감
    [12.4, (t, h) => elev(h)],                                                                                                      // S3 코어로 오름: 길이 방향 단면을 옆에서
    [20.6, (t) => ({ p: [CX + 64 - 3 * seg(t, 20.6, T5 + 1), 0.2, 1.6], q: [CX, -1.0, 1.6], fov: 15.5 })],
    [T5,   (t) => ({ p: [LX + 100 - 4 * seg(t, T5, DUR), -6.6, 1.6], q: [LX, -6.8, 1.6], fov: 15.5 })]];                                       // S5 육지 단면: 땅 → 코어 승강기 → 걷는 면 (겹쳐 넘김 — 아래 흙 단면 위에 자막)                              // S4 브릿지 단면: 보행 영역 · 시장 영역 (겹쳐 넘김)
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _v = new THREE.Vector3(); let W = 1, H = 1;
  // 숏 전환 두 가지: 이동(카메라가 이어서 움직임) · 겹쳐 넘김(XF — 두 숏을 같이 그려 1.4초에 디졸브). 벽 · 잘린 면 · 덩어리를 지나가야 하는 전환은 날아가지 않고 겹쳐 넘긴다
  //   (S3 → S4 브릿지 옆구리를 뚫음 · S5 → S6 잘린 면을 뚫고 물러남 · S6 → S7 · S7 → 승강기 단면 = 머리칸 벽 옆을 스침).
  const XF = { 3: 1, 4: 1 }, XH = 0.7, NS = SHOTS.length, sectOf = (i) => (i === 3 ? 1 : i === 4 ? 2 : 0), ELEV = 2,   /* 단면: 1 = 바다 (x = CX) · 2 = 육지 (x = LX — 코어를 자름) */ mkPose = () => ({ p: new THREE.Vector3(), q: new THREE.Vector3(), fov: 30 }), _po = mkPose(), _pa = mkPose();
  function pose(j, t, h, px, o) { const A = SHOTS[j][1](t, h, px); o.p.fromArray(A.p); o.q.fromArray(A.q); o.fov = A.fov;
    if (j > 0 && !XF[j] && t < SHOTS[j][0] + 1.5) { const P = SHOTS[j - 1][1](t, h, px), k = io(seg(t, SHOTS[j][0] - 1.3, SHOTS[j][0] + 1.5)); o.p.lerpVectors(_a.fromArray(P.p), _b.fromArray(A.p), k); o.q.lerpVectors(_a.fromArray(P.q), _b.fromArray(A.q), k); o.fov = P.fov + (A.fov - P.fov) * k; }
    return o; }
  function setCam(o) { camera.position.copy(o.p); camera.fov = o.fov; camera.updateProjectionMatrix(); camera.lookAt(o.q); }
  function shotAt(t) { let i = 0; while (i < NS - 1 && t >= SHOTS[i + 1][0] - (XF[i + 1] ? XH : 1.3)) i++; return i; }
  function resize() { W = host.clientWidth || 1600; H = host.clientHeight || 900; renderer.setSize(W, H, false); composer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); }

  // 자막 = 단계마다 [번호 · 이름] + 한 일(굵게, 낱말 몇 개) + 그 까닭 한 줄 — 사례: BIG 다이어그램(여섯 ~ 여덟 장, 장마다 결정 하나와 그 이유, 가장 적은 낱말, 일반 사람이 읽게)
  const CAPS = [[0.9, "01 플랫폼", "<b>플랫폼</b>이 움직인다.", "레일에 매달려 브릿지 아래를 지난다."], [7.8, "02 평면", "가운데에 <b>코어</b>.", "어느 방에서든 몇 걸음이면 승강기다."],
    [14.6, "03 코어", "<b>승강기 한 번</b>에 브릿지.", "플랫폼에서 걷는 면까지 9.9 m."], [21.6, "04 브릿지", "걷는 길, 그 옆이 <b>시장</b>.", "승강기에서 내리면 보행 영역, 한 걸음 옆이 시장 영역."],
    [T5 - 0.2, "05 육지", "땅에서도 <b>승강기 한 번</b>.", "브릿지 코어가 땅과 걷는 길을 잇는다."]];   // (발표.json 의 beats 와 같은 글 — 하나를 고치면 같이)
  let caps = null, capK = null, capM = null, capS = null, capOn = null;
  if (!opt.embed) { caps = document.createElement("div"); caps.style.cssText = "position:absolute;left:4.5vw;bottom:7.5vh;max-width:54vw;color:#fff;font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif;transition:opacity .45s ease;text-shadow:0 1px 14px rgba(0,0,0,.55);pointer-events:none";
    caps.innerHTML = '<div style="display:flex;align-items:center;gap:.9em;font-size:clamp(12px,1.1vw,19px);font-weight:700;letter-spacing:.16em;margin-bottom:1em"></div><div style="font-weight:800;font-size:clamp(22px,2.7vw,46px);line-height:1.25;letter-spacing:-.01em"></div><div style="width:34px;height:2px;background:#ff3b4a;margin:.9em 0 .7em"></div><div style="font-size:clamp(13px,1.15vw,20px);opacity:.88"></div>';
    capK = caps.children[0]; capM = caps.children[1]; capS = caps.children[3]; host.append(caps); const st = document.createElement("style"); st.textContent = "#h b{color:#ff5a66;font-weight:800}"; document.head.append(st); }
  const zoneG = new THREE.Group(); zoneG.visible = false; scene.add(zoneG);
  const zone = (z0, z1, y0, y1, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(z1 - z0), y1 - y0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false })); m.rotation.y = Math.PI / 2; m.position.set(CX + 0.06, (y0 + y1) / 2, (z0 + z1) / 2); m.renderOrder = 50; zoneG.add(m); return m; };
  const zoneW = zone(-4.65, 4.55, WY, 5.2, 0x3aa0ff), zoneM = zone(4.55, 10.5, 0.95, 5.7, 0xff7a3a);   // 보행 영역 (걷는 면 위) · 시장 영역
  let prevT = 0, markOn = true, sunL2 = false; const SUN2 = new THREE.Vector3(0.70, 0.60, -0.38).normalize(); const lin01 = (t, a, b) => seg(t, a, b);
  const applyCut = (P, Z, S) => { hPlane.constant = P ? RAIL - 5.15 : 60; zPlane.constant = Z ? 0 : 100; vPlane.constant = S === 2 ? LX : S ? CX : 300; cPlane.constant = S === 2 ? LX : S ? -95 : 300; sectOn = S ? 1 : 0; CUTS[0].on(!!P); CUTS[1].on(!!S, S === 2 ? [34, 30, -5.5] : null); CUTS[2].on(!!Z); CUTS[3].on(S === 2, [900, 60, -35]); mark.visible = markOn && S !== 2; vmark.visible = S === 2;
    const L2 = S === 2; for (const p of others) p.root.visible = !!p.__on && !P; for (const v of vendors) v.root.visible = !P; goods.visible = !P; water.visible = !L2; coastG.visible = !L2; village.visible = S !== 1; inlandG.visible = L2; vis.root.visible = L2; for (const q of peds) q.root.visible = L2;
    // 육지 단면은 그림자 범위를 마을까지 넓힘 (해 방향은 그대로 — 카메라 뒤 오른쪽 위)
    if (L2 !== sunL2) { sunL2 = L2; Object.assign(sun.shadow.camera, L2 ? { left: -150, right: 150, top: 120, bottom: -120, near: 10, far: 460 } : { left: -62, right: 62, top: 46, bottom: -46, near: 20, far: 320 }); sun.shadow.camera.updateProjectionMatrix();
      if (L2) { sun.target.position.set(-45, G, 0); sun.position.copy(SUN2).multiplyScalar(210).add(sun.target.position); } else { sun.target.position.set(0, 0, 0); sun.position.copy(SUN).multiplyScalar(140); } sun.target.updateMatrixWorld(); scene.fog.color.set(L2 ? 0xa9bccb : 0x8fb3d6); } };   // (평면에서는 브릿지 위 사람 · 물건을 숨김)
  let rtA = null; const mixQ = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tA: { value: null }, tB: { value: null }, k: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "uniform sampler2D tA, tB; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tA, vUv), texture2D(tB, vUv), k); }" }));
  function one(o, P, Z, S) { setCam(o); applyCut(P, Z, S); zoneG.visible = S === 1; scene.fog.density = 0.0009 + (S === 2 ? 0.0004 : S ? 0.003 : 0); composer.render(); }
  function draw(kP, kZ, si, xk, t, h, px) { const P = kP > 0.5, zOn = kZ > 0.5, Z = zOn && si === ELEV, S = sectOf(si), u = mixQ.material.uniforms; let A = null, B = null, k = 0;
    if (xk < 0.999) { pose(si - 1, t, h, px, _pa); A = [_pa, P, zOn && si - 1 === ELEV, sectOf(si - 1)]; B = [_po, P, Z, S]; k = xk; }                      // 숏 ↔ 숏
    else if (kP > 0.001 && kP < 0.999) { A = [_po, false, Z, S]; B = [_po, true, Z, S]; k = kP; }                                      // 평면 자르기
    else if (si === ELEV && kZ > 0.001 && kZ < 0.999) { A = [_po, P, false, S]; B = [_po, P, true, S]; k = kZ; }                                      // 길이 방향 자르기
    if (!A) { composer.renderToScreen = true; one(_po, P, Z, S); return; }
    const rb = composer.readBuffer; if (!rtA || rtA.width !== rb.width || rtA.height !== rb.height) { rtA?.dispose(); rtA = new THREE.WebGLRenderTarget(rb.width, rb.height, { depthBuffer: false }); }
    composer.renderToScreen = false; one(...A); u.tA.value = u.tB.value = composer.readBuffer.texture; u.k.value = 0; renderer.setRenderTarget(rtA); mixQ.render(renderer);
    one(...B); u.tA.value = rtA.texture; u.tB.value = composer.readBuffer.texture; u.k.value = io(k); renderer.setRenderTarget(null); mixQ.render(renderer); composer.renderToScreen = true; }
  function render(t) {
    const dt = Math.max(0, Math.min(0.1, t - prevT)) || 0.016, jump = Math.abs(t - prevT) > 0.3; prevT = t;
    const px = PX - 80 * (1 - eo(seg(t, 0.4, 4.4))); pf.position.x = px; capPf.position.x = px; const off = px - PX;
    // 자르기 — 카메라가 자리를 잡은 뒤에, 면이 일정한 속도로 지나감 (전환 중에 카메라가 덩어리 속을 지나거나 단면이 번쩍이지 않게):
    //   수평 (S2 평면) = 지붕 위 7m → 천장 아래까지 내려옴 · 길이 방향 (S3 · S7 승강기) = 열린 쪽 끝 → 틈 가운데 · 폭 방향 (S6) = S5 끝에 카메라 뒤에서 잘라 두고 물러나며 드러냄
    //   (3차) 면을 쓸어내리지 않는다 — 쓸고 지나가는 동안 잘린 면 덮개가 프레임마다 크게 바뀌어 번쩍였음 (지붕 전체가 두 프레임 동안 검게).
    //   자른 상태 ↔ 안 자른 상태를 같은 카메라로 두 번 그려 겹쳐 넘김(디졸브). 0 ~ 1 사이인 것은 한 번에 하나뿐.
    const kP = lin01(t, 6.4, 7.6) * (1 - lin01(t, 10.6, 11.6));
    const kZ = lin01(t, 13.6, 14.8);                                                                                                  // (승강기 숏 동안 — 단면 숏으로 겹쳐 넘길 때 같이 풀림)
    //   폭 방향 단면은 S6 숏에 묶임 — S5 → S6 · S6 → S7 을 겹쳐 넘길 때 같이 바뀜
    cutU.value = 0; glowU.value.set(0, 0, 0);
    // 주인공 · 승강기 칸
    const h = along(t); h.x += off; hero.root.position.set(h.x, h.y, h.z); const inCar = IN_CAR(t), stall = AT_STALL(t);
    if (car) car.position.y = inCar ? h.y - FY : 0;
    const turn = (yaw, rate) => { let d = yaw - hero.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); hero.root.rotation.y += jump ? d : d * Math.min(1, dt * rate); };
    let act = "idle_look_around_01", rate = 1, tg = null;
    if (h.v > 0.12) { turn(Math.atan2(h.dx, h.dz), 6); const nat = hero.A.walk.speed * hero.sc / 100 || 1.35; act = h.v < 0.75 && hero.acts.slow ? "slow" : "walk"; rate = Math.max(0.55, Math.min(1.25, h.v / (act === "slow" ? (hero.A.slow.speed * hero.sc / 100 || 0.85) : nat))); if (t > 27.5 && t < 31.4) tg = TABLE; }
    else if (stall) { turn(0.12, 3); if (t < 33.4) { tg = TABLE; } else if (t < 44.4) { act = "gestic_talk_relaxed_01"; tg = V0 ? _vh.copy(V0.root.position).setY(WY + 1.6) : TABLE; } else if (t < 46.6) { tg = TABLE; } else { act = hero.acts.wave_01 ? "wave_01" : act; tg = V0 ? _vh.copy(V0.root.position).setY(WY + 1.6) : null; } }
    else if (inCar) { turn(-Math.PI / 2, 3); act = "idle_breathe_01"; }
    setAct(hero, act, jump ? 1 : dt * 0.8, rate); hero.mixer.update(dt); look(hero, tg, jump ? 1 : dt);
    mark.position.y = 2.1 + 0.06 * Math.sin(t * 3); markOn = t < 12.4 || t > 21.3;
    { const w = visAt(t); vis.root.position.set(w.x, w.y, w.z); lcar.position.y = w.y; cab.position.y = w.y + 2.37; cab.scale.y = Math.max(0.01, 5.5 - cab.position.y); vmark.position.y = mark.position.y; let va = "idle_look_around_01", vr = 1;
      const vturn = (yaw, rate) => { let d = yaw - vis.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); vis.root.rotation.y += jump ? d : d * Math.min(1, dt * rate); };
      if (w.v > 0.12) { vturn(Math.atan2(w.dx, w.dz), 6); va = "walk"; vr = Math.max(0.55, Math.min(1.25, w.v / (vis.A.walk.speed * vis.sc / 100 || 1.3))); } else if (t <= TV[4]) { vturn(Math.PI, 3); if (t > TV[1]) va = "idle_breathe_01"; }
      setAct(vis, va, jump ? 1 : dt * 0.8, vr); vis.mixer.update(dt); }
    peds.forEach((q, i) => { if (i === 0) { q.root.position.set(8 + 1.25 * Math.max(0, t - (T5 - 3)), G + 0.035, -6.3); q.root.rotation.y = Math.PI / 2; setAct(q, "walk", 1, 1.25 / (q.A.walk.speed * q.sc / 100 || 1.3)); }
      else if (i === 1) { q.root.position.set(30.5, G + 0.035, 7.6); q.root.rotation.y = -0.7; setAct(q, "phone", 1); } else { q.root.position.set(-6 - 1.2 * Math.max(0, t - (T5 - 3)), G + 0.035, 6.2); q.root.rotation.y = -Math.PI / 2; setAct(q, "walk", 1, 1.2 / (q.A.walk.speed * q.sc / 100 || 1.3)); } q.mixer.update(dt); });
    zoneW.material.opacity = 0.2 * io(seg(t, 21.8, 22.8)) * (1 - seg(t, DUR - 1.2, DUR - 0.4)); zoneM.material.opacity = 0.2 * io(seg(t, 23.4, 24.4)) * (1 - seg(t, DUR - 1.2, DUR - 0.4));
    bag.visible = false; if (bag.visible && hand) { hero.root.updateMatrixWorld(true); hand.getWorldPosition(bag.position); bag.position.y -= 0.2; bag.rotation.y = hero.root.rotation.y; }
    others.forEach((p, q) => { const o = OTH[q]; p.__on = !!o; if (!o) return;
      if (o.idle) { p.root.position.set(...o.a); p.root.rotation.y = o.yaw; setAct(p, o.idle, 1); }
      else { const span = 50, x = ((((t * o.v + o.ph) * o.dir) % span) + span) % span - 76;   /* −76 ~ −26: 주인공 · 가까이 보는 카메라가 있는 구간은 비움 */ p.root.position.set(x, WY, o.z + 0.25 * Math.sin(x * 0.07 + q)); p.root.rotation.y = o.dir > 0 ? Math.PI / 2 : -Math.PI / 2; setAct(p, "walk", 1, o.v / (p.A.walk.speed * p.sc / 100 || 1.3)); if (Math.abs(x - h.x) < 2.2 && Math.abs(o.z - h.z) < 1.0 && h.y > 0) p.root.position.z += o.z < h.z ? -0.7 : 0.7; }
      p.mixer.update(dt); });
    vendors.forEach((v, i) => { let a = v.idle, vt = null; if (i === 0) { _hh.set(h.x, h.y + 1.6, h.z); const near = h.y > 0 && Math.hypot(h.x - v.root.position.x, h.z - v.root.position.z) < 6.5; if (near) { vt = _hh; let d = Math.atan2(h.x - v.root.position.x, h.z - v.root.position.z) - v.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); v.root.rotation.y += d * Math.min(1, dt * 2); }
        a = t > 33.0 && t < 45.0 ? "gestic_talk_relaxed_01" : t > 46.8 && t < 49.0 && v.acts.wave_01 ? "wave_01" : "idle_look_around_01"; }
      setAct(v, a, jump ? 1 : dt * 0.8); v.mixer.update(dt); look(v, vt, jump ? 1 : dt); });
     if (cloud) cloud.userData.t.offset.set(t * 0.0012, t * 0.0005);
    water.material.uniforms.time.value = t * 0.45;
    const si = shotAt(t), xk = XF[si] ? seg(t, SHOTS[si][0] - XH, SHOTS[si][0] + XH) : 1; setCam(pose(si, t, h, px, _po));
    if (bokeh) { const k = 0; bokeh.enabled = k > 0.02 && opt.dof !== false; if (bokeh.enabled) { bokeh.uniforms.focus.value = camera.position.distanceTo(_v.set(h.x, h.y + 1.3, h.z)); bokeh.uniforms.aperture.value = 0.00075 * k; bokeh.uniforms.maxblur.value = 0.0065; } }
    grade.uniforms.uTime.value = t; grade.uniforms.uFade.value = Math.max(1 - seg(t, 0.05, 0.95), seg(t, DUR - 1.0, DUR - 0.05));
    draw(kP, kZ, si, xk, t, h, px);
    if (caps) { let cur = null; for (const c of CAPS) if (t >= c[0]) cur = c; if (cur !== capOn) { capOn = cur; const ci = CAPS.indexOf(cur), [no, nm] = cur ? cur[1].split(" ") : ["", ""]; capK.innerHTML = cur ? `<span style="color:#ff5a66">${no}</span><span style="opacity:.9">${nm}</span><span style="display:flex;gap:5px;margin-left:.4em">${CAPS.map((_, q) => `<i style="width:22px;height:2px;background:${q <= ci ? "#ff5a66" : "rgba(255,255,255,.35)"}"></i>`).join("")}</span>` : ""; capM.innerHTML = cur ? cur[2] : ""; capS.textContent = cur ? cur[3] : ""; capS.style.display = cur && cur[3] ? "" : "none"; caps.style.opacity = 0; requestAnimationFrame(() => { caps.style.opacity = 1; }); } caps.style.visibility = t > DUR - 1 ? "hidden" : ""; }
    for (const L of LABELS) { const k = seg(t, L.a, L.a + 0.35) * (1 - seg(t, L.b, L.b + 0.3)); L.d.style.opacity = k.toFixed(2); if (k <= 0) continue; _v.copy(L.p).project(camera); const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H; L.d.style.top = (sy - 14) + "px"; if (L.side < 0) { L.d.style.left = ""; L.d.style.right = (W - sx - 4.5) + "px"; } else { L.d.style.right = ""; L.d.style.left = (sx - 4.5) + "px"; } }
  }
  resize(); new ResizeObserver(resize).observe(host);
  // 소리 (만든 소리 — 재생 중에만)
  let AC = null, lastT = 0; const CUES = [[0.5, "whoosh"], [13.6, "slide"], [19.0, "ding"], [T5 + 4.3, "slide"], [T5 + 8.7, "ding"]];
  function cue(kind) { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); if (AC.state !== "running") return; const n = AC.currentTime, g = AC.createGain(); g.connect(AC.destination);
      if (kind === "ding") { for (const [f, d] of [[1318, 0], [1046, 0.22]]) { const o = AC.createOscillator(), e = AC.createGain(); o.frequency.value = f; e.gain.setValueAtTime(0, n + d); e.gain.linearRampToValueAtTime(0.08, n + d + 0.01); e.gain.exponentialRampToValueAtTime(0.0008, n + d + 1.1); o.connect(e).connect(g); o.start(n + d); o.stop(n + d + 1.2); } }
      else { const len = kind === "slide" ? 1.6 : 2.8, b = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate), d = b.getChannelData(0); for (let q = 0; q < d.length; q++) d[q] = Math.random() * 2 - 1; const src = AC.createBufferSource(); src.buffer = b; const f = AC.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(220, n); f.frequency.exponentialRampToValueAtTime(kind === "slide" ? 800 : 1300, n + len * 0.45); f.frequency.exponentialRampToValueAtTime(260, n + len); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(0.05, n + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0005, n + len); src.connect(f).connect(g); src.start(n); } } catch (e) {} }
  let t0 = performance.now(), off = false, hold = null; const now = () => hold ?? Math.min(DUR, (performance.now() - t0) / 1000);
  const loop = () => { if (off) return; const t = now(); if (hold == null && opt.sound !== false) { for (const [ct, kd] of CUES) if (ct > lastT && ct <= t && t - ct < 0.5) cue(kd); lastT = t; } render(t); requestAnimationFrame(loop); };
  render(0); renderer.compile(scene, camera); requestAnimationFrame(loop);
  setInterval(() => { if (!off && document.hidden) render(now()); }, 200);
  const api = { dur: DUR, seek(t) { hold = t; render(t); render(t); }, play(t = hold ?? 0) { t0 = performance.now() - t * 1000; hold = null; lastT = t; }, stop() { off = true; try { AC?.close(); } catch (e) {} renderer.dispose(); renderer.forceContextLoss?.(); }, info: () => ({ tris: renderer.info.render.triangles, calls: renderer.info.render.calls }), dbg: () => ({ scene, camera, renderer, composer, GEO }) };
  window.__s3d = api; try { window.parent?.postMessage({ s3d: "ready", dur: DUR }, "*"); } catch (e) {} return api;
}
