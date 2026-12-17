// 발표 화면 — 재질. 사이트 glb 는 레이어마다 한 색뿐이라 월드 좌표 절차 무늬로 실사 느낌을 냄 (그림 파일 없이).
//   ground 대지(풀 · 마른 풀 · 숲 · 모래 · 단차 벽) · road 아스팔트 · walk 보도블록 · bldg 주변 건물(외벽 색 · 창 줄 · 지붕) · tree 나무
//   paint · metal · glass = 우리가 만든 모델 (glb 의 색을 꼭짓점 색으로 받음)
import * as THREE from "three";
import { shareUniforms, noEdge } from "./env.js";

export const NOISE_GLSL = /* glsl */`
float ph12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float pnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( ph12( i ), ph12( i + vec2( 1, 0 ) ), u.x ), mix( ph12( i + vec2( 0, 1 ) ), ph12( i + vec2( 1, 1 ) ), u.x ), u.y ); }
float pfbm( vec2 p ) { float a = 0.5, s = 0.0; mat2 m = mat2( 1.6, 1.2, -1.2, 1.6 ); for ( int i = 0; i < 4; i++ ) { s += a * pnoise( p ); p = m * p; a *= 0.5; } return s; }`;

const ALBEDO = {
  ground: /* glsl */`
    float slope = 1.0 - clamp( N.y, 0.0, 1.0 );
    float n1 = pfbm( P.xz * 0.011 ), n2 = pnoise( P.xz * 0.075 ), n3 = pnoise( P.xz * 0.55 ), n4 = pnoise( P.xz * 2.3 );
    vec3 grass = mix( vec3( 0.07, 0.11, 0.036 ), vec3( 0.15, 0.155, 0.06 ), n1 );
    grass = mix( grass, vec3( 0.17, 0.15, 0.075 ), smoothstep( 0.56, 0.82, n2 ) * 0.55 );
    grass *= 0.78 + 0.3 * n3 + 0.12 * n4;
    float fm = smoothstep( 0.5, 0.62, pfbm( P.xz * 0.0035 + 3.1 ) ) * smoothstep( 10.0, 28.0, P.y );
    vec3 forest = vec3( 0.022, 0.04, 0.018 ) * ( 0.65 + 0.7 * n3 * n4 + 0.25 * n2 );
    vec3 col = mix( grass, forest, fm );
    float sandT = 1.0 - smoothstep( -1.6, 0.6, P.y );
    col = mix( col, vec3( 0.40, 0.355, 0.265 ) * ( 0.85 + 0.25 * n3 ), sandT * ( 1.0 - slope ) );
    vec3 wall = mix( vec3( 0.19, 0.175, 0.15 ), vec3( 0.31, 0.285, 0.245 ), n4 ) * ( 0.85 + 0.15 * step( 0.5, fract( P.y * 2.5 ) ) );
    col = mix( col, wall, smoothstep( 0.5, 0.8, slope ) );
    alb = col; rough = 0.96;`,
  road: /* glsl */`
    float n3 = pnoise( P.xz * 0.6 ), n4 = pnoise( P.xz * 3.1 ), n1 = pfbm( P.xz * 0.03 );
    alb = vec3( 0.042, 0.043, 0.047 ) * ( 0.8 + 0.25 * n3 + 0.15 * n4 + 0.2 * n1 );
    if ( N.y < 0.6 ) alb = vec3( 0.2, 0.19, 0.17 ) * ( 0.8 + 0.3 * n4 );
    rough = 0.88;`,
  walk: /* glsl */`
    float n3 = pnoise( P.xz * 0.5 ), n4 = pnoise( P.xz * 4.0 );
    vec2 g = abs( fract( P.xz / vec2( 0.6, 0.3 ) ) - 0.5 );
    float joint = 1.0 - smoothstep( 0.42, 0.48, max( g.x * 1.0, g.y ) );
    alb = vec3( 0.28, 0.27, 0.25 ) * ( 0.85 + 0.2 * n3 + 0.1 * n4 ) * mix( 0.8, 1.0, joint );
    rough = 0.85;`,
  bldg: /* glsl */`
    vec2 cell = floor( P.xz / 11.0 );
    float id = ph12( cell * 1.7 + 0.3 ), id2 = ph12( cell * 3.1 + 9.1 );
    vec3 base = id < 0.4 ? vec3( 0.37, 0.37, 0.37 ) : id < 0.65 ? vec3( 0.35, 0.345, 0.335 ) : id < 0.85 ? vec3( 0.31, 0.315, 0.32 ) : vec3( 0.36, 0.33, 0.31 );
    base *= 0.88 + 0.16 * id2;
    float n4 = pnoise( P.xz * 1.7 + P.y ), n5 = pnoise( vec2( P.y * 0.9, P.x + P.z ) * 0.6 );
    rough = 0.85;
    if ( N.y > 0.7 ) { alb = vec3( 0.36, 0.355, 0.345 ) * ( 0.8 + 0.3 * pnoise( P.xz * 0.9 ) ); rough = 0.92; }
    else if ( N.y < -0.5 ) { alb = base * 0.6; }
    else {
      vec2 t2 = normalize( vec2( -N.z, N.x ) + 1e-5 );
      float u = dot( P.xz, t2 );
      float fh = 2.9 + 0.3 * id2;
      float fy = fract( ( P.y + 0.4 ) / fh ), fx = fract( u / ( 3.0 + 1.6 * id2 ) );
      float on = step( 1.6, P.y ) * step( 0.18, id2 + 0.25 );
      float win = smoothstep( 0.40, 0.43, fy ) * ( 1.0 - smoothstep( 0.74, 0.77, fy ) ) * smoothstep( 0.27, 0.3, fx ) * ( 1.0 - smoothstep( 0.7, 0.73, fx ) ) * on;
      float slab = ( 1.0 - smoothstep( 0.0, 0.045, fy ) ) * 0.12;
      vec3 glassC = vec3( 0.13, 0.145, 0.16 ) * ( 0.8 + 0.4 * ph12( floor( vec2( u / 3.0, P.y / fh ) ) ) );
      alb = mix( base * ( 0.93 + 0.07 * n4 - slab - 0.04 * n5 ), glassC, win * 0.85 );
      rough = mix( 0.85, 0.18, win ); metal = 0.0;
    }`,
  tree: /* glsl */`
    float c = ph12( floor( P.xz / 3.5 ) ), n4 = pnoise( P.xz * 1.9 + P.y * 1.3 );
    alb = mix( vec3( 0.03, 0.062, 0.022 ), vec3( 0.075, 0.1, 0.03 ), c ) * ( 0.7 + 0.5 * n4 );
    rough = 0.9;`,
  paint: /* glsl */`
    float n4 = pnoise( P.xz * 1.3 + P.y * 0.7 ), n5 = pnoise( vec2( P.y * 3.0, P.x * 0.2 + P.z * 0.2 ) );
    alb = vColor.rgb * ( 0.94 + 0.05 * n4 - 0.03 * n5 );
    rough = 0.6 + 0.12 * n4;`,
};

// 절차 재질 (MeshStandardMaterial + onBeforeCompile). kind 마다 셰이더 하나 (customProgramCacheKey)
export function procMaterial(kind, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...opts });
  m.userData.kind = kind;
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * objectNormal );");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN;\n${NOISE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 P = vWP, N = normalize( vWN ); vec3 alb = vec3( 0.5 ); float rough = 0.9; float metal = 0.0;
        ${ALBEDO[kind]}
        diffuseColor.rgb = alb;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;");
  };
  m.customProgramCacheKey = () => `proc-${kind}`;
  return m;
}

// 유리: 보는 각이 낮을수록 불투명 · 밝게 (프레넬) — 투과 패스 없이 가볍게
//   interior: false = 밤 '유리 너머 실내 불빛'(층 띠)을 안 그림 — 안을 실제로 지은 곳(다비치 로비 — landmarks.js, 2026-11-29)은 진짜 등 · 가구가 보이게, 조금 더 맑게
//   glow = G동 '불빛' (gglow.js) — 안에 놓인 빛줄기를 유리가 받음
export function glassMaterial({ interior = true, glow = null, seen = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.16, 0.22, 0.24), roughness: 0.03, metalness: 0.0, transparent: true, opacity: interior ? 0.42 : 0.3,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: interior ? 2.2 : 1.6 });
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh); if (glow) sh.uniforms.uGL = glow.uLine; if (seen) sh.uniforms.uSeen = seen;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGWP;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n vGWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGWP; uniform float uNight; uniform float uLamp;\n" + (seen ? "uniform float uSeen;\n" : "") + (glow ? glow.glsl : ""))
      .replace("#include <opaque_fragment>", `
      float fres = pow( 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 4.0 );
      diffuseColor.a = mix( diffuseColor.a, 0.95, fres );
      // 밤: 유리 너머 실내 불빛 — 층(2.9m)마다 가로 6.6m 방 단위로 켜짐 · 꺼짐 · 따뜻한 / 흰 불, 층 바닥판은 어두운 띠, 천장 쪽이 조금 밝게
      // (예전 3m 정육면체 칸마다 따로 켜서 유리탑이 얼룩덜룩한 조각처럼 보였음 — 층이 읽히게)
      ${glow ? `if ( uLamp > 0.001 ) {
        vec3 rd = normalize( vGWP - cameraPosition ); float d = ggRay( cameraPosition, rd, 0.0 ); vec4 nr = ggNear( vGWP );
        vec3 fn = normalize( cross( dFdx( vGWP ), dFdy( vGWP ) ) ); float pane = fract( sin( dot( floor( fn * 9.0 + 0.5 ), vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.5 );   // 판마다 조금 다르게
        float halo = 0.020 / ( 0.05 + d * d * 0.8 ) + 0.010 / ( 0.5 + d * 0.9 );                                             // 빛줄기 둘레 공기의 번짐
        float dust = ( 0.012 + 0.022 * pane ) / ( 0.35 + nr.w * 0.22 );                                                          // 빛에 가까운 유리 면
        diffuseColor.a = mix( 0.10 + 0.05 * pane, 0.62, fres );
        outgoingLight += vec3( 1.0, 0.75, 0.47 ) * uLamp * ( halo * ( gl_FrontFacing ? 1.0 : 0.5 ) + dust + fres * 0.05 ) / max( diffuseColor.a, 0.1 );
      }` : ""}
      if ( ${interior && !glow ? "uLamp > 0.001" : "false"} ) {
        float fy = fract( vGWP.y / 2.9 );
        vec3 cc = floor( vec3( vGWP.x / 6.6, vGWP.y / 2.9, vGWP.z / 6.6 ) ); float hh = fract( sin( dot( cc, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        float lit = step( 0.42, hh ) * smoothstep( 0.1, 0.16, fy ) * ( 1.0 - smoothstep( 0.93, 0.98, fy ) );
        vec3 wc = mix( vec3( 1.0, 0.72, 0.45 ), vec3( 0.84, 0.91, 1.0 ), step( 0.8, hh ) );
        float k = ( 0.28 + 0.42 * fract( hh * 9.1 ) ) * ( 0.7 + 0.45 * fy );
        outgoingLight += wc * lit * k * uLamp * ( 1.0 - fres );
        diffuseColor.a = max( diffuseColor.a, lit * uLamp * 0.75 );
      }
      ${seen ? `{   // 방 안에서도 유리가 있는 것이 보이게 (2026-12-15 사용자): 엷은 막 + 비스듬히 볼수록 밝아지는 반사 + 보는 쪽을 따라 흐르는 넓은 빛결 (비치는 재질은 반사까지 투명도만큼 옅어져 거의 안 보였음)
        vec3 rdW = normalize( vGWP - cameraPosition ), fnW = normalize( cross( dFdx( vGWP ), dFdy( vGWP ) ) ), rr = reflect( rdW, fnW );
        float c1 = abs( dot( rdW, fnW ) ), fz = 0.04 + 0.96 * pow( 1.0 - c1, 5.0 ), q = dot( rdW, vec3( 0.52, -1.15, 0.34 ) ) * 3.1 + dot( vGWP.xz, vec2( 0.11, 0.07 ) );
        float st = smoothstep( 0.74, 0.80, sin( q ) ) * 0.75 + smoothstep( 0.90, 0.94, sin( q * 1.7 + 1.3 ) ) * 0.5;                 // 큰 빛결 둘
        float day = 1.0 - 0.9 * uNight; vec3 sky = mix( uFogColor, vec3( 0.80, 0.90, 0.94 ), 0.5 ) * day + vec3( 0.95, 0.72, 0.48 ) * 0.22 * uNight;
        float a2 = uSeen * ( 0.022 + 0.062 * st + 0.34 * fz ); outgoingLight = mix( outgoingLight, sky, a2 / max( a2 + diffuseColor.a, 1e-3 ) ); diffuseColor.a = a2 + diffuseColor.a * ( 1.0 - a2 ); }` : ""}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (seen ? "glass-seen" : glow ? "glass-glow" : interior ? "glass" : "glass-clear");
  return noEdge(m);
}

// ── 우리 모델(동 · 브릿지 · 도킹 · 주거동)의 실사 재질 ──
//   UV 가 없으므로 월드 좌표 삼면 투영(triplanar, 법선 = whiteout 섞기 — Ben Golus 방식)으로 Poly Haven(CC0) 사진 질감 · 노멀맵 · 거칠기를 입힘.
//   색으로 나눔: 흰 · 옅은 회색 = 콘크리트(브릿지 = 프리캐스트 패널, 위를 보는 데크 = 콘크리트 블록 / 동 = 칠한 콘크리트 / 주거동 = 칠한 철판 패널),
//   빨강 = 칠한 철판(레일 · 캐노피), 그 밖의 색 = 그 색으로 칠한 면. 비 얼룩(세로 줄) · 바닷물 닿는 기둥 밑 물때 띠를 더함.
//   2026-11-26 다시 고름 (예전 4종은 금 · 얼룩 · 기포가 커서 깨진 벽처럼 보여 뺐었음 → 깨끗한 건축 마감 7종, 모두 Poly Haven CC0 · 1k):
//   0 매끈한 노출 콘크리트(2.7m) · 1 송판 무늬 콘크리트(1.8m — 상판 밑) · 2 흰 스터코(2.0m) · 3 화강석 판석(1.8m — 걷는 면) · 4 자작 합판(0.5m) · 5 오크 마루(1.7m) · 6 린넨(0.27m)
//   색은 계획 색(꼭짓점 색) 그대로 — 질감에서는 밝기 변화(층 평균 대비) · 노멀 · 거칠기 · AO 만 씀. 참고: 안도 다다오 노출 콘크리트(매끈한 면 + 폼타이) · 춤토어 브루더 클라우스(송판 거푸집) ·
//   캔버라 Bowen Place 횡단로(오프폼 콘크리트 + 산 처리한 보행면) · Dot House(자작 합판 천장 · 벽) · Konga cabin(넓은 오크 마루) — 발표/재질_레퍼런스.md
// 타일 크기(m) = Poly Haven 자료의 실제 크기 (api.polyhaven.com/info/<id> dimensions, 2026-12-03 대조): concrete_wall_008 2.71 · wood_textured_concrete 1.8 · white_stucco 2.0 · granite_tile_03 1.8 · plywood 0.5 · laminate_floor_02 1.7 · rough_linen 0.27
export const ARCH_IDS = ["concrete_wall_008", "wood_textured_concrete", "white_stucco", "granite_tile_03", "plywood", "laminate_floor_02", "rough_linen"];
const ARCH = { tAD: { value: null }, tAN: { value: null }, tAA: { value: null }, uArchOn: { value: 0 }, uArchAvg: { value: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] } };
export const ARCH_U = ARCH;                                                     // (재 보기용)
export function setArchTextures(t) {
  ARCH.tAD.value = t.diff; ARCH.tAN.value = t.nor; ARCH.tAA.value = t.arm; ARCH.uArchOn.value = 1;
  const img = t.diff.image, n = img.width * img.height, avg = [];                 // 층마다 평균 밝기 (sRGB → 선형)
  for (let L = 0; L < img.depth; L++) { let s = 0; const o = L * n * 4; for (let i = 0; i < n; i += 7) { const k = o + i * 4; s += 0.299 * (img.data[k] / 255) ** 2.2 + 0.587 * (img.data[k + 1] / 255) ** 2.2 + 0.114 * (img.data[k + 2] / 255) ** 2.2; } avg.push(s / Math.ceil(n / 7)); }
  for (let k = 0; k < 8; k++) ARCH.uArchAvg.value[k] = avg[k] ?? 0.5;
}
export function archMaterial(variant = "dong", gi = null) {                      // gi = 구운 빛 균일 변수 (platform.js — 꼭짓점 _gi0 · _gi1)
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.0 });
  m.defines = { [`ARCH_${variant.toUpperCase()}`]: "" };
  m.userData.kind = `arch-${variant}`;
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh); Object.assign(sh.uniforms, ARCH, gi || {});
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>" + (gi ? "\nattribute vec4 _gi0; attribute vec4 _gi1; varying vec4 vGi0; varying vec4 vGi1;" : "") + "\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vLP; varying vec3 vLN; attribute float aKind; varying float vKind;" + (variant === "bridge" ? "\nattribute vec3 aSU; varying vec3 vSU;" : ""))
      .replace("#include <project_vertex>", "#include <project_vertex>\n vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * objectNormal ); vKind = aKind; vLP = transformed; vLN = objectNormal;" + (variant === "bridge" ? " vSU = aSU;" : "") + (gi ? "\n vGi0 = _gi0 * _gi0 * 2.0; vGi1 = _gi1 * _gi1 * 2.0;" : ""));
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        ${gi ? "varying vec4 vGi0; varying vec4 vGi1; uniform vec3 uGiSky, uGiLamp;" : ""}
        ${variant === "bridge" ? "varying vec3 vSU;" : ""}
        varying vec3 vWP; varying vec3 vWN; varying float vKind; varying vec3 vLP; varying vec3 vLN; uniform float uCutFill; uniform vec3 uCutCol; uniform vec4 uCutAt;   // vLP · vLN = 모델 좌표 (움직이는 주거동의 타일 · 벽돌 줄눈이 벽에 붙어 있게)
        float aHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
        uniform highp sampler2DArray tAD, tAN, tAA; uniform float uArchOn; uniform float uWet; uniform float uInterior;
        ${NOISE_GLSL}
        struct TS { vec3 c; vec3 n; vec3 a; float d; };
        #ifdef ARCH_HOUSE
          #define TNRM false
        #else
          #define TNRM ( dot( gDX, gDX ) + dot( gDY, gDY ) < 0.0016 )
        #endif
        uniform float uArchAvg[8];                                                    // 층마다 질감 평균 밝기 (CPU 에서 미리)
        vec3 gDX, gDY;                                                             // 위치 미분 (분기 밖에서 구해 textureGrad 로 — 분기 안 밉맵이 깨지지 않게)
        TS tri( float L, vec3 P, vec3 N, float sc ) {                              // 삼면 투영 — 무게가 작은 면은 건너뜀 (큰 면은 보통 한 면만 읽음)
          vec3 w = pow( abs( N ), vec3( 4.0 ) ); w /= ( w.x + w.y + w.z );
          w = max( w - 0.03, 0.0 ); w /= ( w.x + w.y + w.z );
          TS s; s.c = vec3( 0.0 ); s.a = vec3( 0.0 ); vec3 n = vec3( 0.0 );
          if ( w.x > 0.0 ) { vec2 u = P.zy / sc, gx = gDX.zy / sc, gy = gDY.zy / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.x; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.x;
            if ( TNRM ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.zy, abs( t.z ) * N.x ); n += t.zyx * w.x; } else n += N * w.x; }
          if ( w.y > 0.0 ) { vec2 u = P.xz / sc, gx = gDX.xz / sc, gy = gDY.xz / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.y; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.y;
            if ( TNRM ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.xz, abs( t.z ) * N.y ); n += t.xzy * w.y; } else n += N * w.y; }
          if ( w.z > 0.0 ) { vec2 u = P.xy / sc, gx = gDX.xy / sc, gy = gDY.xy / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.z; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.z;
            if ( TNRM ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.xy, abs( t.z ) * N.z ); n += t * w.z; } else n += N * w.z; }
          s.n = normalize( n + 1e-5 );
          float al = uArchAvg[ int( L + 0.5 ) ];
          s.d = dot( s.c, vec3( 0.299, 0.587, 0.114 ) ) / max( al, 0.03 );
          return s;
        }
        // 벽 면 좌표 (가로 u · 세로 v, 수평면은 x · z)
        vec2 wallUV( vec3 P, vec3 N ) { return abs( N.y ) > 0.7 ? P.xz : vec2( dot( P, normalize( cross( vec3( 0.0, 1.0, 0.0 ), N ) + 1e-5 ) ), P.y ); }
        // 노출 콘크리트 거푸집 (안도 다다오식 유로폼 2.4 × 1.2 판): 판 줄눈 · 폼타이 구멍 0.6m 격자 · 판마다 옅은 색 차 — 멀리서는 평균
        float formwork( vec3 P, vec3 N ) {
          vec2 q = wallUV( P, N ), cs = vec2( 2.4, 1.2 ), g = q / cs, id = floor( g ), f = fract( g ), fw = max( fwidth( q ), vec2( 1e-4 ) );
          vec2 e = min( f, 1.0 - f ) * cs; float px = max( fw.x, fw.y ), far = smoothstep( 0.12, 0.5, px );
          float joint = smoothstep( 0.0, 0.01 + fw.x, e.x ) * smoothstep( 0.0, 0.01 + fw.y, e.y );
          vec2 h = ( fract( g * vec2( 4.0, 2.0 ) ) - 0.5 ) * 0.6;
          float hole = smoothstep( 0.016, 0.028 + px, length( h ) );
          float tone = 0.975 + 0.05 * aHash( id );
          return mix( mix( 0.8, 1.0, joint ) * mix( mix( 0.7, 1.0, hole ), 1.0, smoothstep( 0.02, 0.07, px ) ) * tone, 0.985, far );
        }
        // 바닥 포장 (화강석 판석 0.6 × 0.3 엇갈림 — 판마다 색 차 · 가는 줄눈)
        float pavers( vec2 q ) {
          vec2 cs = vec2( 0.6, 0.3 ); float row = floor( q.y / cs.y );
          vec2 g = vec2( q.x / cs.x + 0.5 * mod( row, 2.0 ), q.y / cs.y ), id = floor( g ), f = fract( g ), fw = max( fwidth( q ), vec2( 1e-4 ) );
          vec2 e = min( f, 1.0 - f ) * cs; float far = smoothstep( 0.1, 0.35, max( fw.x, fw.y ) );
          float joint = smoothstep( 0.0, 0.005 + fw.x, e.x ) * smoothstep( 0.0, 0.005 + fw.y, e.y );
          return mix( ( 0.92 + 0.14 * aHash( id ) ) * mix( 0.66, 1.0, joint ), 0.975, far );
        }
        TS mixT( TS a, TS b, float t ) { TS s; s.c = mix( a.c, b.c, t ); s.n = normalize( mix( a.n, b.n, t ) ); s.a = mix( a.a, b.a, t ); s.d = mix( a.d, b.d, t ); return s; }
        vec3 gAN; float gAR, gAM, gAO, gNS;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 P = vWP, NW = normalize( vWN ) * ( gl_FrontFacing ? 1.0 : -1.0 ), vc = vColor.rgb;
            #if defined( ARCH_HOUSE )
            vec3 TP = vLP, TN = normalize( vLN ) * ( gl_FrontFacing ? 1.0 : -1.0 ); float tns = 0.0;      // (주거동: 질감 노멀은 모델 좌표라 쓰지 않음 — 밝기 · 거칠기만)
          #else
            vec3 TP = vWP, TN = NW; float tns = 1.0;
          #endif
          gDX = dFdx( TP ); gDY = dFdy( TP );
          float mx = max( max( vc.r, vc.g ), vc.b ), mn = min( min( vc.r, vc.g ), vc.b ), sat = ( mx - mn ) / max( mx, 1e-3 );
          float red = smoothstep( 0.28, 0.45, sat ) * step( max( vc.g, vc.b ) + 0.02, vc.r );
          float white = ( 1.0 - smoothstep( 0.1, 0.22, sat ) ) * smoothstep( 0.3, 0.5, mx );
          gAN = NW; gAR = 0.7; gAM = 0.0; gAO = 1.0; gNS = 0.0;
          vec3 alb = vc;
          if ( uArchOn > 0.5 ) {
            // 기본 재료 — 사진 질감(금 · 얼룩 · 기포)은 쓰지 않고 실제 재료의 줄눈 · 색 차만 (2026-11-26 사용자: 재질이 이상하고 어색함).
            //   브릿지 = 노출 콘크리트(거푸집 줄눈 · 폼타이 구멍) + 걷는 면 = 화강석 판석 / 동 = 매끈한 칠 마감 / 주거동 = 칠한 패널 / 빨강 = 반광 도장 강판
            float cloud = pnoise( P.xz * 0.33 + P.y * 0.19 ) * 0.6 + pnoise( P.xy * 1.7 + P.z * 0.9 ) * 0.4;
            float streak = vKind < 1.5 ? pnoise( vec2( ( P.x + P.z ) * 1.1, P.y * 0.07 + 3.0 ) ) * pnoise( vec2( ( P.x - P.z ) * 0.35, P.y * 0.02 ) ) : 0.0;
            float side = 1.0 - abs( NW.y );
            vec3 tN = NW; float tNS = 0.0, tAO = 1.0;
            #if defined( ARCH_BRIDGE )
              // 브릿지 = 실제 콘크리트 교량처럼 (2026-11-26 사용자: 실제 대교 재질 참고 — 서해대교 · 인천대교 접근교 · 거가대교 접근교의 프리캐스트 세그먼트 PSC 박스 거더):
              //   옆 · 기둥 = 밝은 회색 프리캐스트 콘크리트 (흰 칠이 아님, 폼타이 구멍 없음) — 세그먼트 3.6m 마다 맞춤 이음(가는 줄) · 세그먼트마다 옅은 색 차 · 세로 빗물 자국
              //   상판 밑 = 그늘진 매끈한 콘크리트 (예전 송판 무늬는 건축 마감이라 뺌) / 걷는 면 = 화강석 판석
              float deck = smoothstep( 0.8, 0.93, NW.y ) * white, soff = smoothstep( 0.55, 0.85, -NW.y );
              vec3 cWhite; gAR = 0.84;
              vec2 bq = wallUV( P, NW ), bfw = max( fwidth( bq ), vec2( 1e-4 ) ); float bpx = max( bfw.x, bfw.y );
              float bsg = floor( bq.x / 3.6 ), bse = min( fract( bq.x / 3.6 ), 1.0 - fract( bq.x / 3.6 ) ) * 3.6;
              float segJ = mix( smoothstep( 0.0, 0.008 + bfw.x, bse ), 1.0, smoothstep( 0.05, 0.25, bpx ) );
              float segT = mix( 0.955 + 0.09 * aHash( vec2( bsg, 7.0 ) ), 1.0, smoothstep( 0.2, 0.8, bpx ) );
              // 다리를 따라간 좌표 (s 길이 · u 옆) — 결합부처럼 좌표가 튀는 삼각형은 예전대로
              vec2 su = vSU.xy, sdx = dFdx( su ), sdy = dFdy( su ); float suR = ( length( sdx ) + length( sdy ) ) / max( length( dFdx( P ) ) + length( dFdy( P ) ), 1e-6 ); bool onSU = vSU.z > 0.99 && suR < 1.8;
              if ( onSU && abs( NW.y ) < 0.7 ) { bq.x = su.x; bfw = max( fwidth( bq ), vec2( 1e-4 ) ); bpx = max( bfw.x, bfw.y ); bsg = floor( bq.x / 3.6 ); bse = min( fract( bq.x / 3.6 ), 1.0 - fract( bq.x / 3.6 ) ) * 3.6; segJ = mix( smoothstep( 0.0, 0.008 + bfw.x, bse ), 1.0, smoothstep( 0.05, 0.25, bpx ) ); segT = mix( 0.955 + 0.09 * aHash( vec2( bsg, 7.0 + sign( su.y ) ) ), 1.0, smoothstep( 0.2, 0.8, bpx ) ); }
              if ( vKind > 1.5 ) { cWhite = vc; } else if ( deck > 0.5 && onSU ) {                         // 보행로 = 다리 방향으로 깐 화강석 (0.9 × 0.3 엇갈림) · 10m 마다 짙은 돌 띠 + 신축 이음 · 레일 쪽 배수 홈
                vec2 cs = vec2( 0.9, 0.3 ); float row = floor( su.y / cs.y ); vec2 g = vec2( su.x / cs.x + 0.37 * mod( row, 3.0 ), su.y / cs.y ), id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * cs, fw = max( fwidth( su ), vec2( 1e-4 ) ); float px = max( fw.x, fw.y ), far = smoothstep( 0.06, 0.3, px );
                float jt = mix( smoothstep( 0.001, 0.004 + fw.x, e.x ) * smoothstep( 0.001, 0.004 + fw.y, e.y ), 0.96, far ), h = aHash( id ), h2 = aHash( id + 5.3 );
                vec3 gt = textureGrad( tAD, vec3( su / 1.8 + vec2( h, h2 ), 2.0 ), sdx / 1.8, sdy / 1.8 ).rgb; float gd = clamp( dot( gt, vec3( 0.3, 0.59, 0.11 ) ) / max( uArchAvg[ 2 ], 0.03 ), 0.7, 1.3 ), spk = mix( 0.9 + 0.2 * pnoise( su * 90.0 ) , 1.0, smoothstep( 0.004, 0.02, px ) );
                float bs = abs( fract( su.x / 10.0 + 0.5 ) - 0.5 ) * 10.0, band = 1.0 - smoothstep( 0.15, 0.15 + fw.x, bs ), exj = 1.0 - smoothstep( 0.012, 0.012 + fw.x, bs ), dr = 1.0 - smoothstep( 0.04, 0.04 + fw.y, abs( abs( su.y ) - 3.25 ) ), slot = smoothstep( 0.25, 0.4, abs( fract( su.x / 0.03 ) - 0.5 ) );
                vec3 st = mix( vec3( 0.53, 0.525, 0.515 ), vec3( 0.47, 0.465, 0.455 ), step( 0.72, h ) ) * ( 0.93 + 0.12 * h2 ) * mix( 1.0, gd, 0.5 ) * spk;
                st = mix( st, vec3( 0.2, 0.2, 0.205 ) * ( 0.9 + 0.2 * h2 ) * spk, band ); st *= mix( 0.62, 1.0, jt ); st = mix( st, vec3( 0.03 ), exj * ( 1.0 - far ) );
                float wearP = pnoise( vec2( su.x * 0.12, su.y * 0.6 ) ) * 0.6 + pnoise( su * 1.3 ) * 0.4; st *= 0.94 + 0.1 * wearP;
                st = mix( st, vec3( 0.16 ) * mix( 1.0, 0.25, ( 1.0 - slot ) * ( 1.0 - smoothstep( 0.005, 0.02, px ) ) ), dr );
                cWhite = st; gAR = mix( 0.62 + 0.18 * wearP, 0.4, dr ); float det = sdx.x * sdy.y - sdy.x * sdx.y; vec3 pS = vec3( 0.0 ), pU = vec3( 0.0 ); if ( abs( det ) > 1e-12 ) { vec3 a = dFdx( P ), b = dFdy( P ); pS = normalize( a * sdy.y - b * sdx.y ) * sign( det ); pU = normalize( b * sdx.x - a * sdy.x ) * sign( det ); }
                vec2 bv = vec2( f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( vec2( 0.003 ), vec2( 0.009 ), e ) ) * 0.3 + ( vec2( h, h2 ) - 0.5 ) * 0.02; tN = normalize( NW + ( pS * bv.x + pU * bv.y ) * ( 1.0 - far ) ); tNS = 1.0; tAO = 1.0;
              } else if ( deck > 0.5 ) { TS T = tri( 3.0, TP, TN, 1.8 ); cWhite = vec3( 0.55, 0.545, 0.535 ) * clamp( T.d, 0.62, 1.3 ); gAR = clamp( T.a.g * 0.9, 0.35, 0.9 ); tN = T.n; tNS = 0.8; tAO = mix( 1.0, T.a.r, 0.6 ); }
              else if ( soff > 0.5 ) { TS T = tri( 0.0, TP, TN, 2.71 ); cWhite = vec3( 0.43, 0.428, 0.415 ) * ( 0.85 + 0.2 * mx ) * clamp( T.d, 0.85, 1.15 ); if ( onSU ) { vec2 cs = vec2( 3.6, 1.2 ), e = min( fract( su / cs ), 1.0 - fract( su / cs ) ) * cs, fw = max( fwidth( su ), vec2( 1e-4 ) ); float px = max( fw.x, fw.y ), far = smoothstep( 0.08, 0.35, px );
                cWhite *= mix( mix( 0.72, 1.0, smoothstep( 0.002, 0.008 + fw.x, e.x ) ) * mix( 0.86, 1.0, smoothstep( 0.001, 0.005 + fw.y, e.y ) ) * ( 0.95 + 0.1 * aHash( floor( su / cs ) ) ), 0.98, far );   // 상판 밑 = 거푸집 판 자국 · 물 스민 자국
                cWhite *= 1.0 - 0.2 * smoothstep( 0.5, 0.75, pnoise( vec2( su.x * 0.35, su.y * 0.9 ) ) * 0.65 + pnoise( su * 2.7 ) * 0.35 ); } gAR = clamp( T.a.g, 0.65, 0.95 ); tN = T.n; tNS = 0.4; tAO = mix( 1.0, T.a.r, 0.5 ); }
              else { TS T = tri( 0.0, TP, TN, 2.71 );
                float run = smoothstep( 0.45, 0.75, pnoise( vec2( bq.x * 1.3, bq.y * 0.05 ) ) ) * smoothstep( 0.3, 0.7, pnoise( vec2( bq.x * 0.21 + 4.0, bq.y * 0.4 ) ) );
                cWhite = vec3( 0.5, 0.497, 0.48 ) * ( 0.85 + 0.2 * mx ) * clamp( T.d, 0.85, 1.15 ) * segT * mix( 0.72, 1.0, segJ ) * ( 1.0 - 0.1 * run );
                gAR = clamp( T.a.g, 0.6, 0.92 ); tN = T.n; tNS = 0.45; tAO = mix( 1.0, T.a.r, 0.4 ); }
            #elif defined( ARCH_HOUSE )
              // 주거동 기본(흰 패널 · 흰 실내 벽): 고운 칠 결
              vec3 cWhite = vc; if ( vKind < 0.5 ) { TS Tw = tri( 2.0, TP, TN, 2.0 ); cWhite = vc * 0.93 * mix( 1.0, clamp( Tw.d, 0.85, 1.12 ), 0.45 ); gAR = clamp( 0.3 + 0.35 * Tw.a.g, 0.35, 0.7 ); tAO = mix( 1.0, Tw.a.r, 0.3 ); }
            #else
              // 동 기본(흰 벽): 흰 스터코 — 고운 흙손 결
              vec3 cWhite = vc; if ( vKind < 0.5 ) { TS Tw = tri( 2.0, TP, TN, 2.0 ); cWhite = vc * 0.95 * mix( 1.0, clamp( Tw.d, 0.82, 1.14 ), 0.6 ); gAR = clamp( Tw.a.g, 0.6, 0.92 ); tN = Tw.n; tNS = 0.55 * white; tAO = mix( 1.0, Tw.a.r, 0.4 ); }
            #endif
            vec3 cOther = vc * ( 0.97 + 0.05 * cloud );
            vec3 cRed = vc * vec3( 0.84, 0.6, 0.54 ) * ( 0.98 + 0.03 * cloud );
            alb = mix( mix( cOther, cWhite, white ), cRed, red );
            gAR = mix( gAR, 0.36, red ); gAM = 0.08 * red;
            // 비 얼룩 (세로 줄, 옆면만 · 옅게) · 바닷물 닿는 밑 (물때 띠)
            alb *= 1.0 - smoothstep( 0.36, 0.62, streak ) * side * 0.1 * ( 1.0 - red * 0.6 );
            float tide = 1.0 - smoothstep( -2.6, -0.4, P.y );
            alb = mix( alb, alb * vec3( 0.42, 0.47, 0.4 ), tide * 0.85 );
            gAN = tN; gNS = tNS * tns * white * ( 1.0 - red ); gAO = mix( 1.0, tAO, white );
            #if defined( ARCH_METAL )
              gAM = 0.75; gAR = 0.38;
            #endif
            // ── 재료 종류 (꼭짓점 aKind — world.js kindOf: 레이어 이름 · 색 · 동) — 색은 계획 색 그대로, 질감 · 거칠기 · 금속성만 ──
            float K = floor( vKind + 0.5 );
            if ( K > 0.5 ) {
              if ( K < 1.5 ) {                                  // 1 노출(프리캐스트) 콘크리트
                #if !defined( ARCH_BRIDGE )                     // (브릿지는 위의 교량 콘크리트 그대로 — 레이어 이름에 '슬라브 · 바닥판'이 든 부재가 밝은 흰 거푸집 면으로 튀던 것)
                TS T = tri( 0.0, TP, TN, 2.71 );
                alb = vc * clamp( T.d, 0.8, 1.18 ) * mix( 1.0, formwork( TP, TN ), 0.85 ) * ( 1.0 - smoothstep( 0.36, 0.62, streak ) * side * 0.1 );
                gAN = T.n; gNS = 0.6 * tns; gAR = clamp( T.a.g, 0.5, 0.92 ); gAM = 0.0; gAO = mix( 1.0, T.a.r, 0.5 );
                #endif
              } else if ( K > 7.5 && K < 8.5 ) {                // 8 시냅스 빨강 = 반광 불소수지 도장 강판 (B동 캐노피 · 브릿지 레일 · 캐노피 연장 · G동 철골 — 한 재료)
                //   교량 도장 강재(금문교 · 광안대교 거더)처럼: 줄눈 없이 매끈, 고운 오렌지필 결 · 위를 보는 면은 볕에 아주 조금 바램 · 아래를 보는 면은 먼지로 조금 어두움
                float opl = pnoise( TP.xz * 23.0 + TP.y * 17.0 ) * 0.5 + pnoise( TP.xy * 31.0 + TP.z * 13.0 ) * 0.5;
                float upF = smoothstep( 0.3, 0.9, NW.y ), dnF = smoothstep( 0.2, 0.9, -NW.y );
                alb = vc * ( 0.985 + 0.02 * cloud ) * mix( vec3( 1.0 ), vec3( 1.04, 1.08, 1.08 ), upF * 0.55 ) * ( 1.0 - 0.12 * dnF );
                gAR = 0.3 + 0.05 * opl + 0.07 * upF; gAM = 0.05; gAN = NW; gNS = 0.0; gAO = 1.0;
              } else if ( K > 14.5 ) {                          // 15 흰 콘크리트 외장 판 (플랫폼 10 바깥 — 2026-12-15): 판 이음(유리 이음과 같은 자리) · 판마다 색 차 · 기포와 거푸집 결 · 윗선에서 흘러내린 빗물 자국 · 아래 끝 때
                vec3 q = vLP; float ex = abs( q.x ) - 3.2, pid, jd;
                if ( ex < 0.0 ) { float a = abs( q.x ); jd = min( abs( a - 1.2 ), 3.2 - a ); pid = ( a < 1.2 ? 1.0 : q.x > 0.0 ? 2.0 : 3.0 ) + ( q.z > 0.0 ? 10.0 : 0.0 ); }
                else { vec2 c = vec2( ex, abs( q.z ) ); jd = min( min( c.x, c.y ), abs( c.x - c.y ) * 0.7071 ); pid = ( c.x > c.y ? 4.0 : 5.0 ) + ( q.z > 0.0 ? 10.0 : 0.0 ) + ( q.x > 0.0 ? 20.0 : 0.0 ); }
                float px = length( fwidth( q ) ), dn = min( distance( vWP, cameraPosition ) / 60.0, 1.0 ), joint = mix( smoothstep( 0.004, 0.009 + px * 0.8, jd ), 1.0, smoothstep( 0.04, 0.16, px ) );
                TS T = tri( 0.0, TP, TN, 2.71 ), T2 = tri( 0.0, TP * 1.0 + 7.3, TN, 0.9 );
                float wu = q.x * 0.83 + q.z * 1.31, run = smoothstep( 0.42, 0.78, pnoise( vec2( wu * 3.1, q.y * 0.16 ) ) ) * ( 0.35 + 0.65 * pnoise( vec2( wu * 0.7 + 9.0, q.y * 0.5 ) ) );
                float rain = run * max( exp( -max( -4.2 - q.y, 0.0 ) * 0.8 ), 0.8 * smoothstep( -6.3, -6.9, q.y ) * exp( -max( -6.6 - q.y, 0.0 ) * 0.9 ) ) * side, foot = ( 1.0 - smoothstep( -8.4, -7.9, q.y ) ) * side, blot = pnoise( q.xy * 0.9 + q.z * 1.1 ) * 0.6 + pnoise( q.zy * 2.6 + q.x ) * 0.4;
                alb = vec3( 0.66, 0.65, 0.625 ) * ( 0.955 + 0.07 * aHash( vec2( pid, 3.0 ) ) ) * mix( 1.0, clamp( T.d, 0.72, 1.2 ), 0.85 ) * mix( 1.0, clamp( T2.d, 0.8, 1.15 ), 0.45 * ( 1.0 - dn ) ) * ( 0.94 + 0.12 * blot );
                alb *= mix( vec3( 1.0 ), vec3( 0.74, 0.735, 0.72 ), rain * 0.85 ) * ( 1.0 - 0.16 * foot * ( 0.5 + blot ) ) * mix( 0.42, 1.0, joint );
                vec3 sX = dFdx( P ), sY = dFdy( P ), r1 = cross( sY, NW ), r2 = cross( NW, sX ); float bh = ( T.d + 0.4 * T2.d ) * 0.006 + joint * 0.006, dt = dot( sX, r1 ); vec3 gr = sign( dt ) * ( dFdx( bh ) * r1 + dFdy( bh ) * r2 );   // 기포 · 결 · 이음의 요철 (움직이는 물체라 질감 노멀 대신 높이에서)
                vec3 bn = abs( dt ) * NW - gr * ( 1.0 - smoothstep( 0.01, 0.05, px ) ); float bl = dot( bn, bn ); bool okN = bl > 1e-24 && bl < 1e12; gAN = okN ? bn / sqrt( bl ) : NW; gNS = okN ? 1.0 : 0.0; gAR = clamp( 0.45 + 0.5 * T.a.g, 0.6, 0.93 ); gAM = 0.0; gAO = mix( 1.0, T.a.r, 0.5 );
              } else if ( K > 13.5 ) {                          // 14 도킹 브릿지 = 용접 강판 (2026-12-09): 판 이음 · 볼트 줄 · 판이 살짝 우는 굴곡(반사가 일렁임) · 이음 밑 빗물 자국 / 걷는 윗면 = 미끄럼 막는 거친 도막
                vec3 ax = normalize( cross( vec3( 0.0, 1.0, 0.0 ), TN ) + vec3( 1e-4, 0.0, 0.0 ) ), ay = cross( TN, ax ); float top = smoothstep( 0.75, 0.92, TN.y );
                vec2 q = abs( TN.y ) > 0.75 ? TP.xz : vec2( abs( TN.x ) > abs( TN.z ) ? TP.z : TP.x, TP.y ), cs = vec2( 1.8, 1.2 ), g = q / cs, id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * cs, fw2 = max( fwidth( q ), vec2( 1e-4 ) ); float px = max( fw2.x, fw2.y ), far = smoothstep( 0.03, 0.16, px );
                float h = aHash( id ), seam = mix( smoothstep( 0.002, 0.007 + fw2.x, e.x ) * smoothstep( 0.002, 0.007 + fw2.y, e.y ), 0.985, far );
                vec2 oc = vec2( pnoise( q * 1.7 + h * 9.0 ) - pnoise( q * 1.7 + h * 9.0 + vec2( 0.35, 0.0 ) ), pnoise( q * 1.7 + h * 9.0 ) - pnoise( q * 1.7 + h * 9.0 + vec2( 0.0, 0.35 ) ) ) * 0.11 + ( vec2( h, aHash( id + 3.1 ) ) - 0.5 ) * 0.012;
                vec2 bv = vec2( f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( vec2( 0.0 ), vec2( 0.016 ), e ) ) * 0.3 * ( 1.0 - far );
                vec2 bq = vec2( abs( e.x - 0.055 ), ( fract( q.y / 0.2 ) - 0.5 ) * 0.2 ); float bolt = ( 1.0 - smoothstep( 0.011, 0.014 + px, length( bq ) ) ) * ( 1.0 - smoothstep( 0.006, 0.02, px ) ) * ( 1.0 - top );
                float below = ( 1.0 - f.y ) * cs.y, run = smoothstep( 0.5, 0.8, pnoise( vec2( q.x * 7.0, q.y * 0.5 + id.y * 3.0 ) ) ) * exp( -below * 1.6 ) * ( 1.0 - abs( TN.y ) );
                float opl = pnoise( TP.xz * 23.0 + TP.y * 17.0 ), grit = pnoise( TP.xz * 130.0 ) * 0.5 + pnoise( TP.xz * 47.0 ) * 0.5, wear = smoothstep( 0.45, 0.7, pnoise( TP.xz * 0.8 ) * 0.6 + pnoise( TP.xz * 3.1 ) * 0.4 );
                vec3 side = vc * ( 0.955 + 0.06 * h + 0.025 * cloud ) * mix( 0.66, 1.0, seam ) * ( 1.0 - 0.16 * run ) * ( 1.0 - 0.12 * smoothstep( 0.2, 0.9, -NW.y ) ) * ( 1.0 + 0.25 * bolt );
                vec3 walk = vc * vec3( 0.8, 0.78, 0.78 ) * mix( 1.0, 0.86 + 0.28 * grit, 1.0 - smoothstep( 0.02, 0.1, px ) ) * ( 1.0 - 0.12 * wear ) * mix( 0.75, 1.0, smoothstep( 0.0, 0.01 + fw2.x, min( fract( q.x / 3.6 ), 1.0 - fract( q.x / 3.6 ) ) * 3.6 ) );
                alb = mix( side, walk, top ); gAR = mix( 0.29 + 0.07 * opl + 0.1 * ( 1.0 - seam ) + 0.1 * run, 0.82, top ); gAM = 0.04;
                gAN = normalize( TN + ( ax * ( oc.x + bv.x ) + ay * ( oc.y + bv.y ) ) * ( 1.0 - top ) ); gNS = tns; gAO = 1.0;
              } else if ( K < 2.5 ) {                           // 2 칠한 철판 패널 (그 밖의 색)
                { vec2 q = wallUV( TP, TN ), cs = vec2( 1.2, 2.4 ), f = fract( q / cs ), e = min( f, 1.0 - f ) * cs, fw2 = max( fwidth( q ), vec2( 1e-4 ) );
                  float seam = mix( smoothstep( 0.0, 0.006 + fw2.x, e.x ) * smoothstep( 0.0, 0.006 + fw2.y, e.y ), 1.0, smoothstep( 0.1, 0.4, max( fw2.x, fw2.y ) ) );
                  alb = vc * ( 0.985 + 0.02 * cloud ) * mix( 0.7, 1.0, seam ); gAR = 0.3 + 0.06 * pnoise( TP.xz * 90.0 + TP.y * 70.0 ); }
                gAN = NW; gNS = 0.0; gAM = 0.1; gAO = 1.0;
              } else if ( K < 3.5 ) {                           // 3 강철 · 알루미늄 · 스테인리스
                alb = vc * ( 0.97 + 0.05 * cloud ); gAN = NW; gNS = 0.0; gAR = 0.34; gAM = 0.85;      // (헤어라인 — 얼룩 없이)
              } else if ( K < 4.5 ) {                           // 4 나무 (결 — 벽은 세로, 바닥 · 데크는 가로)
                // 위를 보는 면(마루 · 데크) = 오크 마루 널, 벽 · 천장 · 가구 = 자작 합판 — 색은 계획 색, 결 · 널 줄눈 · 거칠기는 질감에서
                float flr = smoothstep( 0.6, 0.9, TN.y );
                if ( flr > 0.5 ) { TS T = tri( 5.0, TP, TN, 1.7 ); alb = vc * clamp( T.d, 0.6, 1.35 ); gAR = clamp( 0.14 + 0.5 * T.a.g, 0.18, 0.6 ); gAN = T.n; gNS = 0.5 * tns; gAO = mix( 1.0, T.a.r, 0.5 ); }
                else { TS T = tri( 4.0, TP, TN, 0.5 ); alb = vc * clamp( T.d, 0.72, 1.25 ); gAR = clamp( T.a.g, 0.4, 0.8 ); gAN = T.n; gNS = 0.4 * tns; gAO = mix( 1.0, T.a.r, 0.4 ); }
                gAM = 0.0;
                #if !defined( ARCH_HOUSE )
                  gAR = max( gAR, 0.45 );                                               // 바깥 나무 데크 · 진열대는 무광
                #endif
              } else if ( K < 5.5 ) {                           // 5 흰 미장 (산토리니)
                TS T = tri( 2.0, TP, TN, 2.0 ); alb = vc * mix( 1.0, clamp( T.d, 0.8, 1.16 ), 0.6 );
                gAN = T.n; gNS = 0.65 * tns; gAR = clamp( T.a.g, 0.65, 0.95 ); gAM = 0.0; gAO = mix( 1.0, T.a.r, 0.5 );
              } else if ( K < 6.5 ) {                           // 6 천 (소파 · 침구)
                TS T = tri( 6.0, TP, TN, 0.27 ); alb = vc * clamp( T.d, 0.7, 1.25 ); gAR = 0.95; gAM = 0.0; gAN = T.n; gNS = 0.6 * tns; gAO = mix( 1.0, T.a.r, 0.6 );
              } else if ( K < 8.5 ) {                           // 7 매끈한 흰 칠 (욕실 · 칸막이 · 등갓 · 흰 외장 GRC)
                alb = vc * 0.96; gAR = 0.42; gAM = 0.0; gNS = 0.0;
              } else {
                // 9 ~ 12: 줄눈이 있는 외장 — 모델 좌표의 벽 면 좌표 (가로 u · 세로 v, 수평면은 x · z)
                vec3 Nl = normalize( vLN ) * ( gl_FrontFacing ? 1.0 : -1.0 );
                vec2 q = abs( Nl.y ) > 0.7 ? vLP.xz : vec2( dot( vLP, normalize( cross( vec3( 0.0, 1.0, 0.0 ), Nl ) + 1e-5 ) ), vLP.y );
                vec2 fw = max( fwidth( q ), vec2( 1e-4 ) );
                if ( K < 9.5 ) {                                // 9 짙은 세라믹 타일 (0.30 × 0.15 통줄눈, 타일마다 밝기 · 반들거림)
                  vec2 cs = vec2( 0.30, 0.15 ), g = q / cs, id = floor( g ), f = fract( g );
                  vec2 e = min( f, 1.0 - f ) * cs, jw = vec2( 0.006 ) + fw * 0.75;
                  float joint = smoothstep( 0.0, jw.x, e.x ) * smoothstep( 0.0, jw.y, e.y );
                  float far = smoothstep( 0.3, 0.8, max( fw.x / cs.x, fw.y / cs.y ) );      // 멀리서는 평균
                  float h = aHash( id ), tone = mix( 0.86 + 0.28 * h, 1.0, far ) * mix( mix( 0.5, 1.0, joint ), 0.93, far );
                  alb = vc * tone; gAR = mix( mix( 0.8, 0.16 + 0.16 * h, joint ), 0.3, far ); gAM = 0.0; gNS = 0.0;
                } else if ( K < 10.5 ) {                        // 10 켜 쌓은 석재 (높이가 다른 가로 켜 — 얇은 줄눈 · 켜마다 색, 긴 판의 드문 세로 줄눈)
                  float v = q.y / 0.31, row = floor( v ), fv = fract( v );
                  float b1 = 0.26 + 0.12 * aHash( vec2( row, 3.0 ) ), b2 = b1 + 0.3 + 0.1 * aHash( vec2( row, 7.0 ) );   // 한 묶음(0.31m)을 세 켜로
                  float band = fv < b1 ? 0.0 : fv < b2 ? 1.0 : 2.0, bid = row * 3.0 + band;
                  float de = min( min( abs( fv - b1 ), abs( fv - b2 ) ), min( fv, 1.0 - fv ) ) * 0.31;
                  float len = 0.9 + 1.3 * aHash( vec2( bid, 11.0 ) ), gu = q.x / len + aHash( vec2( bid, 5.0 ) );
                  float du = min( fract( gu ), 1.0 - fract( gu ) ) * len;
                  float joint = smoothstep( 0.0, 0.004 + fw.y * 0.75, de ) * smoothstep( 0.0, 0.004 + fw.x * 0.75, du );
                  float far = smoothstep( 0.25, 0.7, fw.y / 0.08 );
                  float h = aHash( vec2( bid, floor( gu ) ) ), grain = pnoise( vec2( q.x * 1.6, q.y * 38.0 ) ) * 0.5 + pnoise( q * 9.0 ) * 0.5;
                  alb = vc * mix( ( 0.84 + 0.26 * h ) * ( 0.93 + 0.14 * grain ) * mix( 0.55, 1.0, joint ), 0.95, far ); gAR = 0.72 + 0.16 * grain; gAM = 0.0; gNS = 0.0;
                } else if ( K < 11.5 ) {                        // 11 벽돌 · 테라코타 (0.20 × 0.067 길이쌓기 — 줄마다 반 장 엇갈림, 밝은 모르타르 줄눈)
                  vec2 cs = vec2( 0.20, 0.067 ); float row = floor( q.y / cs.y );
                  vec2 g = vec2( q.x / cs.x + 0.5 * mod( row, 2.0 ), q.y / cs.y ), id = floor( g ), f = fract( g );
                  vec2 e = min( f, 1.0 - f ) * cs, jw = vec2( 0.005 ) + fw * 0.75;
                  float joint = smoothstep( 0.0, jw.x, e.x ) * smoothstep( 0.0, jw.y, e.y );
                  float far = smoothstep( 0.3, 0.8, max( fw.x / cs.x, fw.y / cs.y ) );
                  float h = aHash( id ), sp = pnoise( q * 60.0 );
                  vec3 brick = vc * ( 0.8 + 0.34 * h ) * ( 0.92 + 0.16 * sp ), mortar = mix( vc, vec3( 0.62, 0.6, 0.56 ), 0.72 );
                  alb = mix( mix( mortar, brick, joint ), vc * 0.95 + vec3( 0.012 ), far ); gAR = mix( 0.96, 0.86, joint ); gAM = 0.0; gNS = 0.0;
                } else if ( K > 12.5 ) {                        // 13 흰 자기 타일 (수산 점포 · 횟집 · 화장실 — 0.15 정사각 통줄눈, 반들거림)
                  vec2 cs = vec2( 0.15 ), g = q / cs, id = floor( g ), f = fract( g );
                  vec2 e = min( f, 1.0 - f ) * cs, jw = vec2( 0.004 ) + fw * 0.75;
                  float joint = smoothstep( 0.0, jw.x, e.x ) * smoothstep( 0.0, jw.y, e.y );
                  float far = smoothstep( 0.3, 0.8, max( fw.x, fw.y ) / cs.x );
                  alb = vc * mix( ( 0.97 + 0.05 * aHash( id ) ) * mix( 0.62, 1.0, joint ), 0.96, far ); gAR = mix( mix( 0.7, 0.12, joint ), 0.2, far ); gAM = 0.0; gNS = 0.0;
                } else {                                        // 12 잔디 · 녹화 (옥상 정원)
                  float n1 = pnoise( vLP.xz * 34.0 ), n2 = pnoise( vLP.xz * 5.0 + 3.7 ), n3 = pnoise( vLP.xz * 1.1 );
                  alb = vc * ( 0.66 + 0.4 * n1 * ( 1.0 - smoothstep( 0.02, 0.08, max( fw.x, fw.y ) ) ) + 0.22 * n2 ) * mix( vec3( 1.06, 1.0, 0.8 ), vec3( 0.9, 1.04, 0.92 ), n3 );
                  gAR = 0.95; gAM = 0.0; gNS = 0.0;
                }
              }
            }
          }
          #ifdef USE_FOG
          { vec4 sw = skyAt( vWP, NW ); float cr = 1.0 - clamp( skyOcc( sw, NW ), 0.0, 1.0 );                     // 하늘이 안 보이는 구석일수록 먼지가 앉음
            alb *= mix( vec3( 1.0 ), vec3( 0.8, 0.765, 0.72 ), cr * cr * 0.6 ); }
          #endif
          alb *= mix( 1.0, 0.72, uWet ); gAR = mix( gAR, gAR * 0.4, uWet );
          diffuseColor.rgb = alb;
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gAR;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = gAM;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if ( uArchOn > 0.5 ) normal = normalize( ( viewMatrix * vec4( normalize( mix( normalize( vWN ) * ( gl_FrontFacing ? 1.0 : -1.0 ), gAN, gNS ) ), 0.0 ) ).xyz );`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= mix( 1.0, gAO, 0.5 );
        ${gi ? "{ vec3 gE = uGiSky * vGi0.rgb + uGiLamp * vGi1.rgb; gE = mix( vec3( dot( gE, vec3( 0.3, 0.59, 0.11 ) ) ), gE, 0.5 ); gE *= vKind > 14.5 ? 1.0 : mix( 1.8, 1.0, smoothstep( 0.04, 0.34, vGi1.a ) ); reflectedLight.indirectDiffuse = material.diffuseColor * gE * mix( 1.0, gAO, 0.6 ); reflectedLight.indirectSpecular *= clamp( 0.14 + 1.5 * vGi1.a + 0.25 * dot( vGi1.rgb, vec3( 0.33 ) ), 0.0, 1.0 ); }" : ""}
        #if defined( ARCH_HOUSE ) && ${gi ? 0 : 1}
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1.0, 0.8, 0.58 ) * 0.2 * uInterior;     // 실내: 마루 · 벽에 튄 햇빛 대신
          reflectedLight.indirectSpecular *= 1.0 - 0.8 * uInterior;                                          // 실내에서는 하늘 반사를 줄임 (천장 밑 마루 · 벽이 하늘을 비추지 않게 — 반사는 화면 공간 반사가 맡음)
        #endif`)
      .replace("#include <dithering_fragment>", `#include <dithering_fragment>
        if ( uCutFill > 0.0 && ! gl_FrontFacing && distance( vWP, uCutAt.xyz ) < uCutAt.w ) gl_FragColor.rgb = mix( gl_FragColor.rgb, uCutCol, uCutFill );   // 잘린 속 (근평면 단면 — 닫힌 덩어리의 뒷면)`);
  };
  m.customProgramCacheKey = () => `arch7-${variant}${gi ? "-gi" : ""}`;
  return m;
}
export function paintMaterial() { return archMaterial("dong"); }
export function metalMaterial() { return archMaterial("metal"); }
