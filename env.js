// 발표 화면 — 하늘 · 해 · 구름 · 안개(공기 원근) · 환경광.
//
// 좌표: three.js 기본(Y 위). 사이트 좌표 (x 동, y 북, z 위) → 화면 (x, z, −y).
// 하늘 = Preetham 모델 (three.js examples/jsm/objects/Sky.js — MIT, Simon Wallner · Martin Upitis · zz85) 을 함수로 옮기고
//        절차 구름 층(높이 1.6km, fbm 값 잡음)과 지평선 아래 색을 더함. 같은 함수가 하늘 돔 · 환경 맵(PMREM)에 쓰여
//        물 반사 · 건물 환경광이 하늘과 같은 색이 됨.
// 안개 = 지수 높이 안개(높을수록 옅음) + 해 쪽 산란 — three 의 fog 조각을 바꿔 모든 재질에 같은 식 (tidewater 의 aerial perspective · sea haze 생각).
// 그림자 = 계단식 그림자 (CSM — three.js r170 examples/jsm/csm, MIT, vtHawk · StrandedKitty): 발밑은 촘촘히, 먼 마을 · 언덕까지.
//   모든 빛 받는 재질에 같은 셰이더 조각(USE_CSM)을 넣고, 칸 경계 값(CSM_cascades · cameraNear · shadowFar)은 공용 U 로 넘김.
import * as THREE from "three";
import { CSM } from "three/addons/csm/CSM.js";
import { CSMShader } from "three/addons/csm/CSMShader.js";

export const CSM_N = 3;
// 시간 프리셋 — 해 고도(°) · 방위(° 북에서 시계 방향, 해가 있는 쪽)
export const PRESETS = {
  golden: { name: "늦은 오후", el: 20, az: 238, turbidity: 3.2, rayleigh: 1.6, mie: 0.006, cover: 0.45, exposure: 1.32, fog: 0.00022 },
  day: { name: "한낮", el: 48, az: 190, turbidity: 2.2, rayleigh: 1.0, mie: 0.004, cover: 0.5, exposure: 0.9, fog: 0.00016 },
  morning: { name: "아침", el: 18, az: 110, turbidity: 2.8, rayleigh: 1.3, mie: 0.005, cover: 0.55, exposure: 1.0, fog: 0.00028 },
  dusk: { name: "해 질 녘", el: 4, az: 252, turbidity: 4.5, rayleigh: 2.4, mie: 0.008, cover: 0.48, exposure: 1.15, fog: 0.00026 },
  night: { name: "밤", el: 34, az: 150, turbidity: 2.0, rayleigh: 1.0, mie: 0.004, cover: 0.62, exposure: 1.7, fog: 0.00016, night: 1 },   // 해 대신 달 (빛 방향 = 달)
};

// 모든 재질이 같이 쓰는 값 (같은 객체를 넘겨서 하나만 바꾸면 다 바뀜)
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uFogColor: { value: new THREE.Color(0.6, 0.65, 0.7) },
  uFogSun: { value: new THREE.Color(1, 0.8, 0.6) },
  uFogDensity: { value: 0.0005 },
  uFogFall: { value: 0.0045 },       // 높이 1/스케일 (m⁻¹) — 220m 마다 e 배 옅어짐
  uFogH0: { value: -2.0 },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uBounce: { value: new THREE.Color(0, 0, 0) },   // 땅에서 튄 햇빛 (아래 · 옆을 보는 면의 간접광 — tidewater GroundBounce 생각: 브릿지 상판 밑 · 처마 · 기둥이 검푸르게 죽지 않게)
  // 하늘 보임 칸 (2026-12-09 — sky.js · present/tools/bake_sky): 칸마다 사방에서 오는 하늘빛 (R 평균 · GBA 기울기) → 다리 밑 · 처마 밑 · 움푹한 벽의 큰 그늘
  tSkyV: { value: Object.assign(new THREE.Data3DTexture(new Uint8Array([166, 128, 172, 128]), 1, 1, 1), { needsUpdate: true }) }, uSkyA: { value: new THREE.Vector4(0, 0, 0, 0) }, uSkyB: { value: new THREE.Vector4(1, 1, 1, 1) }, uSkyIn: { value: 1 },
  uCutFill: { value: 0 },           // 근평면으로 자른 단면(이야기 설명 장면): 건축 재질의 뒷면 = 잘린 속 → 짙게 채움 (0 = 끔)
  uCutCol: { value: new THREE.Color(0.028, 0.03, 0.034) },
  uCutAt: { value: new THREE.Vector4(0, 0, 0, 0) },   // 채울 범위 (가운데 xyz · 반지름 m) — 멀리 있는 열린 메시의 뒷면까지 칠하지 않게
  uInterior: { value: 0 },          // 주거동 실내 시점일 때 따뜻한 반사광 (주거동 재질만)
  uLamp: { value: 0 },              // 창 · 유리 불빛 = max(밤, 비 오는 날 켜 둔 불)
  uCaustic: { value: 1 },
  uWindK: { value: 1 },             // 나무 · 풀 흔들림 세기 (설정 바람)           // 얕은 바다 바닥 빛 무늬 세기 (설정)             // 밤 (하늘 = 별 · 은하수, 빛 = 달)
  uWet: { value: 0 },
  uNoVeg0: { value: new THREE.Vector4(0, 0, 1, 0) }, uNoVeg1: { value: new THREE.Vector4(1, 1, -1, -1) }, uNoTerrY: { value: 1e9 }, uLawn: { value: 0 }, tNoM: { value: Object.assign(new THREE.DataTexture(new Float32Array([0, 0]), 1, 1, THREE.RGFormat, THREE.FloatType), { needsUpdate: true }) },   /* 실 둘레 그림: R = 얼마나 낮출지 0~1 · G = 그 실 바닥 높이 (interior.js floorMask) */   // (그 건물 안에서 이 높이 위로 솟은 땅은 안 그림 — 단 풀기로 부드러워진 땅이 1층 바닥 위로 올라온 곳)   // 동 내부 체험 중인 건물 자리 (건물 축 원점 x · z · cos · sin / u0 v0 u1 v1) — 그 안에는 풀이 안 남 (interior.js)               // 비에 젖음 (땅 · 건물 · 동이 어둡고 반들거림)
  // 계단식 그림자 칸 (env.follow 가 매 프레임 채움)
  CSM_cascades: { value: Array.from({ length: CSM_N }, () => new THREE.Vector2()) },
  cameraNear: { value: 0.25 },
  shadowFar: { value: 800 },
};

// ── 안개 조각 (three ShaderChunk 를 바꿈 — 재질을 만들기 전에 한 번) ──────────
export function installFogChunks() {
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vec4 fogW = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    fogW = batchingMatrix * fogW;
  #endif
  #ifdef USE_INSTANCING
    fogW = instanceMatrix * fogW;
  #endif
  vFogWorld = ( modelMatrix * fogW ).xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWorld;
  uniform vec3 uFogColor; uniform vec3 uFogSun; uniform vec3 uSunDir;
  uniform float uFogDensity; uniform float uFogFall; uniform float uFogH0;
  vec3 applyHaze( vec3 col, vec3 wp ) {
    vec3 rd = wp - cameraPosition; float dist = length( rd ); rd /= max( dist, 1e-4 );
    float k = uFogFall * rd.y;
    float amt = uFogDensity * exp( -uFogFall * ( cameraPosition.y - uFogH0 ) ) * ( abs( k ) > 1e-5 ? ( 1.0 - exp( -k * dist ) ) / k : dist );
    float f = 1.0 - exp( -amt );
    float s = pow( max( dot( rd, uSunDir ), 0.0 ), 6.0 );
    return mix( col, mix( uFogColor, uFogSun, s ), f );
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = applyHaze( gl_FragColor.rgb, vFogWorld );
#endif`;
}
// 재질에 공용 값(해 · 안개)을 붙임 — onBeforeCompile 를 이미 쓰는 재질은 그 안에서 shareUniforms(shader) 를 부를 것
if (typeof window !== 'undefined') window.__shareU = (s) => shareUniforms(s);
export function shareUniforms(shader) { for (const k in U) shader.uniforms[k] = U[k]; }
// 모서리 빛 끔 (post.js 의 화면 공간 곡률 — 2026-11-28): 장면 판의 알파에 0 을 써서 '여기는 모서리 빛 없음' 으로 표시.
//   땅(삼각형 주름) · 나무 잎 · 풀(자잘하게 반짝임) · 유리 · 물(뒤 구조의 모서리가 비쳐 보임) · 차선 칠.
//   불투명 = 셰이더 끝에서 알파 0 (섞기가 없어 색은 그대로) · 투명 = 알파 섞기만 0 으로 (색 섞기는 그대로)
export function noEdge(m) {
  if (m.transparent) {
    if (m.blending !== THREE.CustomBlending) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendEquation = THREE.AddEquation; }
    m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.ZeroFactor; m.blendEquationAlpha = THREE.AddEquation; m.needsUpdate = true; return m; }
  if (m.alphaToCoverage) m.alphaToCoverage = false;   // (알파 투 커버리지는 알파를 덮개로 써서 0 이면 안 보임 — 잎 가장자리는 TAA 가 고름)
  const prev = m.onBeforeCompile, base = m.customProgramCacheKey, P = THREE.Material.prototype;
  m.onBeforeCompile = function (sh, r) { shareUniforms(sh); if (prev && prev !== P.onBeforeCompile) prev.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularF90 = mix( 0.1, 1.0, smoothstep( 0.45, 0.2, roughnessFactor ) );").replace(/\}\s*$/, "gl_FragColor.a = 0.0;\n}"); };
  m.customProgramCacheKey = function () { return (base === P.customProgramCacheKey ? String(prev) : base.call(this)) + "|noEdge2"; };
  m.needsUpdate = true; return m;
}
THREE.Material.prototype.onBeforeCompile = function (shader) { if (shader?.uniforms) shareUniforms(shader); };      // 따로 손대지 않은 재질도 공용 값을 (3차원 질감 자리가 비면 그리기 오류)
export function fogify(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => { shareUniforms(shader); if (prev) prev(shader, r); };
  return mat;
}
export const HAZE_GLSL = THREE.ShaderChunk; // (참조용)

// ── 하늘 함수 (GLSL) ─────────────────────────────────────────────────
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uTime;
uniform vec3 uBetaR; uniform vec3 uBetaM; uniform float uSunE; uniform float uSunFade; uniform float uMieG;
uniform float uSkyScale; uniform float uCover; uniform vec3 uGround; uniform float uNight;
const float PI_ = 3.141592653589793;
float rayleighPhase( float c ) { return 0.05968310365946075 * ( 1.0 + c * c ); }
float hgPhase( float c, float g ) { float g2 = g * g; return 0.07957747154594767 * ( 1.0 - g2 ) / pow( 1.0 - 2.0 * g * c + g2, 1.5 ); }
vec3 preetham( vec3 dir, bool disk ) {
  float zen = acos( max( 0.0, dir.y ) );
  float inv = 1.0 / ( cos( zen ) + 0.15 * pow( 93.885 - zen * 180.0 / PI_, -1.253 ) );
  vec3 Fex = exp( -( uBetaR * 8.4E3 * inv + uBetaM * 1.25E3 * inv ) );
  float ct = dot( dir, uSunDir );
  vec3 bRT = uBetaR * rayleighPhase( ct * 0.5 + 0.5 ), bMT = uBetaM * hgPhase( ct, uMieG );
  vec3 Lin = pow( uSunE * ( ( bRT + bMT ) / ( uBetaR + uBetaM ) ) * ( 1.0 - Fex ), vec3( 1.5 ) );
  Lin *= mix( vec3( 1.0 ), pow( uSunE * ( ( bRT + bMT ) / ( uBetaR + uBetaM ) ) * Fex, vec3( 0.5 ) ), clamp( pow( 1.0 - uSunDir.y, 5.0 ), 0.0, 1.0 ) );
  vec3 L0 = vec3( 0.1 ) * Fex;
  if ( disk ) L0 += uSunE * 19000.0 * Fex * smoothstep( 0.99995, 0.999975, ct );
  vec3 c = ( Lin + L0 ) * 0.04 + vec3( 0.0, 0.0003, 0.00075 );
  return pow( c, vec3( 1.0 / ( 1.2 + 1.2 * uSunFade ) ) );
}
float h12( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h12( i ), h12( i + vec2( 1, 0 ) ), u.x ), mix( h12( i + vec2( 0, 1 ) ), h12( i + vec2( 1, 1 ) ), u.x ), u.y ); }
float fbm5( vec2 p ) { float a = 0.5, s = 0.0; mat2 m = mat2( 1.6, 1.2, -1.2, 1.6 );
  for ( int i = 0; i < 5; i++ ) { s += a * vnoise( p ); p = m * p; a *= 0.5; } return s; }
float cloudAt( vec2 p ) {
  vec2 q = p * 0.00042 + vec2( uTime * 0.0035, uTime * 0.0012 );
  float n = fbm5( q ) * 0.75 + fbm5( q * 3.1 + 7.3 ) * 0.25;
  return smoothstep( uCover, uCover + 0.28, n );
}
// ── 부피 구름 (2026-11-29 26차): 높이 1.4 ~ 3.6km 껍질(지구 곡률) 안을 광선 행진 — Schneider(Horizon Zero Dawn, 2015) · Hillaire(2016) 방식.
//   날씨 그림(2D, 비율로 펴 둠 — uCover 가 곧 덮인 비율) × 높이 모양(뭉게구름: 둥근 밑 · 덮일수록 높이 솟음) × 펄린-워리 3D 잡음 → 가장자리를 워리로 깎음.
//   빛 = 해 쪽 5 걸음 광학 깊이 + 여러 번 산란 근사(3 겹) + 하늘빛(위) · 땅빛(밑), 멀수록 지평선 하늘색으로. 걸음 시작은 화소 · 프레임마다 흔들고 TAA 가 고름.
uniform sampler3D tCloud3; uniform sampler2D tWeather; uniform float uCloudQ, uCloudJit, uCloudSunK; uniform vec2 uCloudOff;
const float C_B = 1400.0, C_T = 3600.0, C_R = 6371000.0;
float cRemap( float x, float a, float b ) { return clamp( ( x - a ) / max( b - a, 1e-4 ), 0.0, 1.0 ); }
float cIgn( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float cShellFar( vec3 ro, vec3 rd, float r ) { vec3 o = ro + vec3( 0.0, C_R, 0.0 ); float b = dot( o, rd ), c = dot( o, o ) - r * r, h = b * b - c; return h < 0.0 ? -1.0 : -b + sqrt( h ); }
float cloudCov( vec2 xz ) { return smoothstep( 1.0 - uCover, 1.0 - uCover + 0.24, texture2D( tWeather, ( xz + uCloudOff ) * ( 1.0 / 26000.0 ) ).r ); }
float cloudDen( vec3 p, float hf, bool fine ) {
  if ( hf < 0.0 || hf > 1.0 ) return 0.0;
  float cov = cloudCov( p.xz );
  if ( cov <= 0.001 ) return 0.0;
  vec3 q = vec3( p.x + uCloudOff.x, p.y, p.z + uCloudOff.y ) * ( 1.0 / 4600.0 );
  float s = texture( tCloud3, q ).r;
  float top = mix( 0.2, 1.0, cov * cov ) * ( 0.5 + 0.65 * s );                    // 덮일수록 높이 솟음 · 덩어리마다 꼭대기가 달라 둥글게 (수직 벽처럼 보이지 않게)
  float g = smoothstep( 0.0, 0.06, hf ) * ( 1.0 - smoothstep( top * 0.35, top, hf ) );
  if ( g <= 0.001 ) return 0.0;
  float d = cRemap( s * g, 1.0 - cov * 0.92, 1.0 ) * cov;
  if ( !fine || d <= 0.0 ) return d;
  float e = texture( tCloud3, q * 4.7 + vec3( 0.0, uTime * 0.0009, 0.0 ) ).g;     // 가장자리: 밑은 실처럼, 위는 뭉게뭉게
  e = mix( e, 1.0 - e, smoothstep( 0.05, 0.35, hf ) );
  return cRemap( d, e * 0.32, 1.0 );
}
float cHG( float c, float g ) { float g2 = g * g; return ( 1.0 - g2 ) / pow( 1.0 + g2 - 2.0 * g * c, 1.5 ); }   // (4π 를 곱한 꼴 — 고른 산란 = 1)
vec4 volClouds( vec3 ro, vec3 rd, vec3 skyCol, vec3 ambTop ) {
  if ( uCloudQ <= 0.0 || uCover < 0.02 || rd.y < 0.004 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  float t0 = cShellFar( ro, rd, C_R + C_B ), t1 = cShellFar( ro, rd, C_R + C_T );
  if ( t0 <= 0.0 || t0 > 70000.0 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  t1 = min( t1, t0 + 11000.0 );
  float hor = 1.0 - clamp( rd.y * 3.0, 0.0, 1.0 );
  int N = int( mix( 22.0, 54.0, hor ) * uCloudQ ) + 4;
  float dt = ( t1 - t0 ) / float( N );
  float t = t0 + dt * cIgn( gl_FragCoord.xy + 5.588238 * mod( floor( uTime * 60.0 ), 64.0 ) * uCloudJit );
  float mu = dot( rd, uSunDir ), T = 1.0; vec3 S = vec3( 0.0 );
  vec3 ambB = skyCol * 0.28 + uSunColor * 0.06 * max( uSunDir.y, 0.0 );
  float sunUp = smoothstep( -0.04, 0.06, uSunDir.y );
  for ( int i = 0; i < 64; i++ ) {
    if ( i >= N || T < 0.02 ) break;
    vec3 p = ro + rd * t;
    float hf = ( length( p + vec3( 0.0, C_R, 0.0 ) ) - C_R - C_B ) / ( C_T - C_B );
    float d = cloudDen( p, hf, true );
    if ( d > 0.002 ) {
      float sig = d * 0.032, od = 0.0, ls = 70.0; vec3 lp = p;
      for ( int k = 0; k < 5; k++ ) { lp += uSunDir * ls; float lh = ( length( lp + vec3( 0.0, C_R, 0.0 ) ) - C_R - C_B ) / ( C_T - C_B ); od += cloudDen( lp, lh, false ) * ls; ls *= 1.85; }
      od *= 0.032;
      vec3 L = vec3( 0.0 ); float a = 1.0, b = 1.0, c = 1.0;                    // 여러 번 산란 근사 (Hillaire 2016): 겹마다 덜 막히고 · 덜 앞으로
      for ( int o = 0; o < 3; o++ ) { L += vec3( b * mix( cHG( mu, 0.78 * c ), cHG( mu, -0.25 * c ), 0.22 ) * exp( -od * a ) ); a *= 0.42; b *= 0.55; c *= 0.5; }
      float pw = 1.0 - exp( -d * 9.0 );                                          // 얇은 가장자리는 빛을 덜 모음 (powder)
      vec3 Sc = ( uSunColor * uCloudSunK * L * ( 0.35 + 0.65 * pw ) * sunUp + mix( ambB, ambTop, clamp( hf * 1.15, 0.0, 1.0 ) ) ) * sig;
      float Ts = exp( -sig * dt );
      S += T * ( Sc - Sc * Ts ) / max( sig, 1e-7 );
      T *= Ts;
    }
    t += dt;
  }
  float ap = 1.0 - exp( -t0 * 0.000034 );                                         // 먼 구름은 지평선 하늘빛으로 (공기 원근)
  S = mix( S, skyCol * ( 1.0 - T ), ap * 0.85 );
  return vec4( S, T );
}
// 밤하늘: 짙은 남색 + 별(방향 격자 해시, 반짝임) + 은하수 띠 + 달 + 구름(달빛을 받은 회색)
float h31( vec3 p ) { p = fract( p * vec3( 443.897, 441.423, 437.195 ) ); p += dot( p, p.yzx + 19.19 ); return fract( ( p.x + p.y ) * p.z ); }
vec3 nightSky( vec3 ro, vec3 dir ) {
  float up = max( dir.y, 0.0 );
  vec3 col = mix( vec3( 0.0035, 0.006, 0.014 ), vec3( 0.0006, 0.0011, 0.0035 ), pow( up, 0.45 ) );
  vec3 g = dir * 420.0; vec3 ci = floor( g ); vec3 f = fract( g ) - 0.5;
  float h = h31( ci ), st = 0.0;
  if ( h > 0.9965 ) { float b = ( h - 0.9965 ) / 0.0035; st = 2.8 * pow( b, 2.0 ) * smoothstep( 0.5, 0.05, length( f ) ) * ( 0.7 + 0.3 * sin( uTime * ( 2.0 + h * 9.0 ) + h * 40.0 ) ); }
  vec3 tint = mix( vec3( 1.0, 0.85, 0.7 ), vec3( 0.75, 0.85, 1.0 ), fract( h * 77.0 ) );
  vec3 mwN = normalize( vec3( 0.35, 0.45, -0.82 ) );
  float band = exp( -pow( dot( dir, mwN ) * 5.5, 2.0 ) );
  float mw = band * ( 0.55 + 0.45 * fbm5( vec2( atan( dir.z, dir.x ) * 6.0, dir.y * 9.0 ) ) );
  col += vec3( 0.006, 0.0065, 0.009 ) * mw * smoothstep( 0.0, 0.25, up );
  col += tint * st * 0.9 * smoothstep( 0.0, 0.12, up ) * ( 1.0 + mw * 2.0 );
  float md = dot( dir, uSunDir );
  col += vec3( 0.75, 0.78, 0.85 ) * ( smoothstep( 0.99965, 0.9998, md ) * 3.0 + pow( max( md, 0.0 ), 110.0 ) * 0.02 );
  if ( dir.y > 0.003 ) { float t = ( 1600.0 - ro.y ) / dir.y; float c = cloudAt( ro.xz + dir.xz * t ); col = mix( col, vec3( 0.012, 0.014, 0.02 ) + vec3( 0.03, 0.033, 0.04 ) * pow( max( md, 0.0 ), 6.0 ), c * smoothstep( 0.0, 0.12, dir.y ) * 0.85 ); }
  return col;
}
// 하늘 빛 (HDR 선형) — ro = 보는 자리(월드), dir = 방향
vec3 skyRadiance( vec3 ro, vec3 dir, bool disk ) {
  vec3 d = dir; d.y = max( d.y, 0.0 ); d = normalize( d + vec3( 0.0, 1e-4, 0.0 ) );
  vec3 col = preetham( d, disk && uCover < 0.8 ) * uSkyScale;            // 흐리면 해 원반이 안 보임
  if ( dir.y > 0.003 && uCloudQ > 0.0 ) {                                          // 부피 구름 (위 volClouds)
    vec3 amb = preetham( vec3( 0.0, 1.0, 0.0 ), false ) * uSkyScale;
    vec4 vc = volClouds( ro, dir, col, amb );
    col = col * vc.a + vc.rgb;
  } else if ( dir.y > 0.003 ) {                                                    // (부피 구름을 끈 곳 — 예전 한 장 구름)
    float t = ( 1600.0 - ro.y ) / dir.y; vec2 p = ro.xz + dir.xz * t;
    float c = cloudAt( p );
    if ( c > 0.001 ) {
      vec2 toSun = uSunDir.xz / max( uSunDir.y, 0.12 );
      float c2 = cloudAt( p + toSun * 140.0 );
      float lit = exp( -c2 * 2.2 );
      float ct = max( dot( dir, uSunDir ), 0.0 );
      vec3 amb = preetham( vec3( 0.0, 1.0, 0.0 ), false ) * uSkyScale * 0.9;
      vec3 sunc = uSunColor * ( 0.55 + 1.6 * pow( ct, 8.0 ) * ( 1.0 - c ) );
      vec3 cc = amb * 0.85 + sunc * lit * 0.55;
      float fade = smoothstep( 0.0, 0.12, dir.y ) * exp( -t * 0.00002 );
      col = mix( col, cc, c * fade * 0.92 );
    }
  }
  { float oc = smoothstep( 0.72, 0.97, uCover ); float l = dot( col, vec3( 0.3, 0.59, 0.11 ) ); col = mix( col, vec3( l ) * vec3( 0.95, 0.98, 1.04 ) * 0.42, oc ); }   // 흐림 · 비: 잿빛으로 어둡게
  if ( uNight > 0.001 ) col = mix( col, nightSky( ro, dir ), uNight );
  if ( dir.y < 0.0 ) col = mix( col, uGround, smoothstep( 0.0, 0.08, -dir.y ) );
  return col;
}`;

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position = p.xyww; }`;
const SKY_FS = /* glsl */`
${SKY_GLSL}
varying vec3 vDir;
uniform vec3 uOrigin; uniform float uDesat;
void main() { vec3 c = skyRadiance( uOrigin, normalize( vDir ), true );
  c = mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), uDesat );   // (환경광 큐브에만 — 하늘빛을 덜 파랗게: 카메라 화이트밸런스처럼, 2026-11-29)
  gl_FragColor = vec4( c, 1.0 ); }`;

// 해 방향에서 Preetham 값 (Sky.js 꼭짓점 셰이더를 CPU 로)
function skyParams(sunDir, p) {
  const e = Math.E, cutoff = 1.6110731556870734, steep = 1.5, EE = 1000;
  const zc = Math.max(-1, Math.min(1, sunDir.y));
  const sunE = EE * Math.max(0, 1 - Math.pow(e, -((cutoff - Math.acos(zc)) / steep)));
  const sunfade = 1 - Math.max(0, Math.min(1, 1 - Math.exp(sunDir.y * 450000 / 450000)));
  const rc = p.rayleigh - (1 - sunfade);
  const tr = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
  const mc = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
  const c = 0.2 * p.turbidity * 10e-18;
  return { sunE, sunfade, betaR: new THREE.Vector3(...tr.map((v) => v * rc)), betaM: new THREE.Vector3(...mc.map((v) => 0.434 * c * v * p.mie)) };
}

// ── 부피 구름 잡음 (2026-11-29 26차) — 불러올 때 CPU 로 한 번 (≈ 0.3초): 이어 붙는(타일) 3D 64³ R = 펄린-워리(덩어리) · G = 워리 fbm(가장자리 깎기),
//   2D 256² 날씨(덮개) = 펄린 fbm × 워리. 셋 다 크기 순서로 0 ~ 1 에 고르게 펴서(순위) 셰이더의 uCover 가 곧 '덮인 비율'.
function rankNormalize(a) {
  const n = a.length, idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((x, y) => a[x] - a[y]);
  const out = new Uint8Array(n); for (let r = 0; r < n; r++) out[idx[r]] = Math.round((r / (n - 1)) * 255);
  return out;
}
function makePerm(seed) { const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i; let s = seed >>> 0;
  for (let i = 255; i > 0; i--) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const j = s % (i + 1); const t = p[i]; p[i] = p[j]; p[j] = t; } return p; }
const pFade = (t) => t * t * t * (t * (t * 6 - 15) + 10), pLerp = (a, b, t) => a + (b - a) * t;
const pWrap = (a, per) => ((a % per) + per) % per;
function pGrad(h, x, y, z) { h &= 15; const a = h < 8 ? x : y, b = h < 4 ? y : (h === 12 || h === 14 ? x : z); return ((h & 1) ? -a : a) + ((h & 2) ? -b : b); }
function pHash(P, a, b, c, per) { return P[(P[(P[pWrap(a, per)] + pWrap(b, per)) & 255] + pWrap(c, per)) & 255]; }
function perlinT(P, x, y, z, per) {                     // 주기 per 로 이어 붙는 개량 펄린 (Perlin 2002)
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = pFade(xf), v = pFade(yf), w = pFade(zf);
  return pLerp(
    pLerp(pLerp(pGrad(pHash(P, xi, yi, zi, per), xf, yf, zf), pGrad(pHash(P, xi + 1, yi, zi, per), xf - 1, yf, zf), u),
          pLerp(pGrad(pHash(P, xi, yi + 1, zi, per), xf, yf - 1, zf), pGrad(pHash(P, xi + 1, yi + 1, zi, per), xf - 1, yf - 1, zf), u), v),
    pLerp(pLerp(pGrad(pHash(P, xi, yi, zi + 1, per), xf, yf, zf - 1), pGrad(pHash(P, xi + 1, yi, zi + 1, per), xf - 1, yf, zf - 1), u),
          pLerp(pGrad(pHash(P, xi, yi + 1, zi + 1, per), xf, yf - 1, zf - 1), pGrad(pHash(P, xi + 1, yi + 1, zi + 1, per), xf - 1, yf - 1, zf - 1), u), v), w);
}
function worleyPts(F, seed, dims = 3) { const n = F ** dims, a = new Float32Array(n * 3); let s = seed >>> 0;
  for (let i = 0; i < n * 3; i++) { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) >>> 0; a[i] = (s >>> 8) / 16777216; } return a; }
function worleyT(pts, F, x, y, z, dims = 3) {           // 1 = 점 위, 0 = 한 칸 떨어짐 (x · y · z = 0 ~ 1 한 바퀴)
  const X = x * F, Y = y * F, Z = dims === 3 ? z * F : 0, cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z);
  let best = 9;
  for (let dz = dims === 3 ? -1 : 0; dz <= (dims === 3 ? 1 : 0); dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const ix = cx + dx, iy = cy + dy, iz = cz + dz, wx = ((ix % F) + F) % F, wy = ((iy % F) + F) % F, wz = dims === 3 ? ((iz % F) + F) % F : 0;
    const k = ((wz * F + wy) * F + wx) * 3, ex = ix + pts[k] - X, ey = iy + pts[k + 1] - Y, ez = dims === 3 ? iz + pts[k + 2] - Z : 0;
    const d = ex * ex + ey * ey + ez * ez; if (d < best) best = d;
  }
  return Math.max(0, 1 - Math.sqrt(best));
}
export function bakeCloudNoise() {
  const t0 = performance.now(), N = 64, P = makePerm(7);
  const W4 = worleyPts(4, 11), W8 = worleyPts(8, 12), W16 = worleyPts(16, 13), W32 = worleyPts(32, 14);
  const R = new Float32Array(N * N * N), Gd = new Float32Array(N * N * N);
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, w = (z + 0.5) / N;
    const pf = 0.5 + 0.5 * (perlinT(P, u * 4, v * 4, w * 4, 4) + 0.5 * perlinT(P, u * 8, v * 8, w * 8, 8) + 0.25 * perlinT(P, u * 16, v * 16, w * 16, 16)) / 1.75 * 1.6;
    const wf = worleyT(W4, 4, u, v, w) * 0.625 + worleyT(W8, 8, u, v, w) * 0.25 + worleyT(W16, 16, u, v, w) * 0.125;
    R[i] = (pf - wf + 1) / (2 - wf + 1e-4) * 0.5 + wf * 0.5;                   // 펄린-워리 (Schneider): 펄린을 워리로 뭉게뭉게
    Gd[i] = worleyT(W8, 8, u, v, w) * 0.625 + worleyT(W16, 16, u, v, w) * 0.25 + worleyT(W32, 32, u, v, w) * 0.125;
  }
  const r8 = rankNormalize(R), g8 = rankNormalize(Gd), rg = new Uint8Array(N * N * N * 2);
  for (let i = 0; i < N * N * N; i++) { rg[i * 2] = r8[i]; rg[i * 2 + 1] = g8[i]; }
  const tex3 = new THREE.Data3DTexture(rg, N, N, N);
  tex3.format = THREE.RGFormat; tex3.type = THREE.UnsignedByteType; tex3.wrapS = tex3.wrapT = tex3.wrapR = THREE.RepeatWrapping;
  tex3.minFilter = THREE.LinearMipmapLinearFilter; tex3.magFilter = THREE.LinearFilter; tex3.generateMipmaps = true; tex3.unpackAlignment = 1; tex3.needsUpdate = true;
  const M = 256, P2 = makePerm(23), WW = worleyPts(6, 31, 2), WS = new Float32Array(M * M);
  for (let y = 0, i = 0; y < M; y++) for (let x = 0; x < M; x++, i++) {
    const u = (x + 0.5) / M, v = (y + 0.5) / M;
    let f = 0, a = 1, s = 0; for (let o = 0, F = 4; o < 5; o++, F *= 2) { f += a * perlinT(P2, u * F, v * F, 0.37, F); s += a; a *= 0.5; }
    WS[i] = f / s * 0.75 + worleyT(WW, 6, u, v, 0, 2) * 0.35;                    // 뭉쳐 다니는 구름 떼
  }
  const weather = new THREE.DataTexture(rankNormalize(WS), M, M, THREE.RedFormat, THREE.UnsignedByteType);
  weather.wrapS = weather.wrapT = THREE.RepeatWrapping; weather.minFilter = THREE.LinearMipmapLinearFilter; weather.magFilter = THREE.LinearFilter; weather.generateMipmaps = true; weather.unpackAlignment = 1; weather.needsUpdate = true;
  console.log(`[구름] 잡음 ${N}³ + 날씨 ${M}² ${(performance.now() - t0).toFixed(0)}ms`);
  return { tex3, weather };
}

export function createEnv(renderer, scene, camera = null) {
  const CN = bakeCloudNoise();
  const SU = {
    ...U,
    uBetaR: { value: new THREE.Vector3() }, uBetaM: { value: new THREE.Vector3() }, uSunE: { value: 0 }, uSunFade: { value: 1 },
    uMieG: { value: 0.8 }, uSkyScale: { value: 0.55 }, uCover: { value: 0.55 }, uGround: { value: new THREE.Color(0.05, 0.07, 0.09) },
    uOrigin: { value: new THREE.Vector3() }, uDesat: { value: 0 },
    tCloud3: { value: CN.tex3 }, tWeather: { value: CN.weather }, uCloudQ: { value: 1 }, uCloudJit: { value: 1 }, uCloudSunK: { value: 2.4 }, uCloudOff: { value: new THREE.Vector2() },
  };
  const skyMat = new THREE.ShaderMaterial({ uniforms: SU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: true });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  // 하늘은 불투명 물체를 다 그린 뒤에 (깊이 = 끝) — 땅 · 건물에 가린 화소는 구름 계산을 건너뜀 (유리 · 바다는 투명이라 그 뒤에 그려짐). 예전 −1000 = 맨 먼저.
  sky.scale.setScalar(9000); sky.frustumCulled = false; sky.renderOrder = 1e7; sky.name = "하늘";
  const cloudWind = (t) => SU.uCloudOff.value.set(t * 7.0 + (state.cloudBase?.x || 0), t * 2.4 + (state.cloudBase?.y || 0));                      // 바람 따라 흐름 (m — 시속 27km 쯤)
  sky.onBeforeRender = (r, s, cam) => { sky.position.copy(cam.position); SU.uOrigin.value.copy(cam.position); cloudWind(U.uTime.value);
    SU.uCloudQ.value = state.clouds === false ? 0 : (cam === camera || !camera ? (state.cloudRes ?? 1) : 0.5) * (U.uNight.value > 0.999 ? 0 : 1); };   // state.cloudRes = 화소가 많으면 걸음 수를 줄임 (main resize)   // 물 반사 카메라는 걸음 절반 · 밤은 별하늘이 덮음
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.06;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 5000;
  scene.add(sun); scene.add(sun.target);
  // 계단식 그림자: 카메라가 있으면 해 하나 대신 칸마다 빛 하나 (칸 셰이더가 한 칸만 비춤)
  let csm = null, csmKey = "", csmFrame = 0;
  if (camera) {
    csm = new CSM({ camera, parent: scene, cascades: CSM_N, maxFar: 800, mode: "custom", shadowMapSize: 2048, lightIntensity: 3,
      lightNear: 1, lightFar: 6000, lightMargin: 500, shadowBias: 0,
      customSplitsCallback: (n, near, far, target) => {
        if (near < 1) { target.push(Math.min(0.5, 26 / far), Math.min(0.8, 130 / far), 1); return; }   // 걷기 · 타기: 26m · 130m · 끝
        for (let i = 1; i < n; i++) { const u = near + (far - near) * i / n, lg = near * (far / near) ** (i / n); target.push(THREE.MathUtils.lerp(u, lg, 0.72) / far); }
        target.push(1);
      } });
    csm.fade = true;
    // CSM 이 바꾼 빛 조각에 USE_CSM 을 모든 재질 공통으로 (setupMaterial 을 재질마다 부르지 않음 — 값은 공용 U)
    THREE.ShaderChunk.lights_pars_begin = `#ifndef USE_CSM\n#define USE_CSM 1\n#endif\n#ifndef CSM_CASCADES\n#define CSM_CASCADES ${CSM_N}\n#endif\n#ifndef CSM_FADE\n#define CSM_FADE\n#endif\n` + CSMShader.lights_pars_begin;
    THREE.ShaderChunk.lights_fragment_begin = CSMShader.lights_fragment_begin; const __mShGL = () => window.__mShadowGL?.(THREE.ShaderChunk, U);
    // 땅에서 튄 햇빛: 모든 빛 받는 재질 공통 (값은 공용 U.uBounce — shareUniforms 를 안 부른 재질은 0). 아래를 보는 면일수록 많이 받음 (아래 반구 보임 비율 (1 − N.y) / 2).
    THREE.ShaderChunk.lights_pars_begin = `uniform vec3 uBounce; uniform highp sampler3D tSkyV; uniform vec4 uSkyA, uSkyB; uniform float uSkyIn;
#ifdef USE_FOG
vec4 skyAt( vec3 wp, vec3 n ) { vec3 q = ( wp + n * 1.1 - uSkyA.xyz ) * uSkyB.xyz; float e = min( min( q.x, 1.0 - q.x ), min( q.z, 1.0 - q.z ) ); float k = uSkyA.w * smoothstep( 0.0, 0.02, e ) * smoothstep( 1.0, 0.94, q.y );
  vec4 s = k > 0.001 ? textureLod( tSkyV, clamp( q, 0.0, 1.0 ), 0.0 ) : vec4( 0.65, 0.5, 0.675, 0.5 ); return mix( vec4( 0.65, 0.0, 0.35, 0.0 ), vec4( s.r, s.gba * 2.0 - 1.0 ), k ); }
float skyOcc( vec4 s, vec3 n ) { return clamp( ( s.r + dot( s.gba, n ) ) / ( 0.65 + 0.35 * n.y ), 0.04, 1.08 ); }
#endif
` + THREE.ShaderChunk.lights_pars_begin;
    THREE.ShaderChunk.lights_fragment_maps += `
#if defined( RE_IndirectDiffuse )
 { vec3 nB = inverseTransformDirection( geometryNormal, viewMatrix ); vec3 bnc = uBounce * ( 0.5 - 0.5 * nB.y );
  #if defined( USE_FOG ) && ! defined( NO_SKY )
   vec4 sv = skyAt( vFogWorld, nB ); float so = skyOcc( sv, nB ); so = so / ( 1.0 - 0.5 * ( 1.0 - so ) );
   #ifdef SKY_IN
    so = mix( 1.0, so, uSkyIn );
   #endif
   irradiance *= so; bnc *= so;
   #if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
    iblIrradiance *= so;
   #endif
   #if defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
    { vec3 rB = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); float sr = skyOcc( sv, normalize( mix( rB, nB, roughnessFactor * 0.6 ) ) );
      #ifdef SKY_IN
       sr = mix( 1.0, sr, uSkyIn );
      #endif
      radiance *= mix( 1.0, sr, 0.9 );
      #ifdef USE_CLEARCOAT
       clearcoatRadiance *= mix( 1.0, sr, 0.9 );
      #endif
    }
   #endif
  #endif
  irradiance += bnc; }
#endif
`;
    __mShGL();
    sun.castShadow = false; scene.remove(sun); scene.remove(sun.target);
    for (const l of csm.lights) { l.shadow.camera.near = 1; l.shadow.camera.far = 6000; }
  }
  function updateCSM() {
    const cam = csm.camera;
    const size = sun.shadow.mapSize.x;                                    // main.js 의 품질 값 (예전 해 그림자 크기)을 그대로 따름
    const want = Math.min(size, 2048 + (size > 2048 ? 1024 : 0));
    if (csm.shadowMapSize !== want) {
      csm.shadowMapSize = want;
      for (const l of csm.lights) { l.shadow.mapSize.set(want, want); l.shadow.map?.dispose(); l.shadow.map = null; }
      csmKey = "";
    }
    const key = `${cam.near}|${cam.far}|${cam.fov.toFixed(2)}|${cam.aspect.toFixed(3)}|${csm.shadowMapSize}`;
    if (key !== csmKey) {
      csmKey = key;
      csm.maxFar = cam.near < 1 ? 800 : 2600;
      csm.updateFrustums();
      csm.getExtendedBreaks(U.CSM_cascades.value);
      U.cameraNear.value = cam.near; U.shadowFar.value = Math.min(cam.far, csm.maxFar);
      for (const l of csm.lights) { const tex = (l.shadow.camera.right - l.shadow.camera.left) / csm.shadowMapSize; l.shadow.normalBias = tex * 1.4; l.shadow.bias = -0.00002; }
    }
    cam.updateMatrixWorld();
    csm.update();
    // 먼 칸은 네 장에 한 번 · 중간 칸은 두 장에 한 번만 다시 그림 (서로 다른 장에 — 한 장에 가까운 칸 + 많아야 하나, 2026-12-03 FPS 점검; 예전엔 먼 칸만 두 장에 한 번)
    //   안 그린 장은 그 칸의 그림자 행렬도 그대로라(three 가 건너뜀) 그림자가 밀리지 않음.
    csmFrame++;
    const far = csm.lights[CSM_N - 1].shadow; far.autoUpdate = false; far.needsUpdate = csmFrame % 4 === 0 || !far.map;
    if (CSM_N >= 3) { const mid = csm.lights[CSM_N - 2].shadow; mid.autoUpdate = false; mid.needsUpdate = csmFrame % 2 === 1 || !mid.map; }
  }
  const hemi = new THREE.HemisphereLight(0xbfd4e6, 0x3a3226, 0.0);
  scene.add(hemi);

  // 환경 맵 = 하늘만 그린 큐브 → PMREM (건물 환경광 · 유리 반사) + 큐브 그대로 (물 반사)
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(sky.geometry, skyMat); envSky.scale.setScalar(4000); envSky.frustumCulled = false;
  envSky.onBeforeRender = (r, s, cam) => { envSky.position.set(0, 0, 0); SU.uOrigin.value.set(0, 40, 0); cloudWind(U.uTime.value); SU.uCloudQ.value = state.clouds === false || U.uNight.value > 0.999 ? 0 : 0.7; SU.uCloudJit.value = 0; };
  envScene.add(envSky);
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam = new THREE.CubeCamera(1, 10000, cubeRT); cubeCam.position.set(0, 40, 0);
  // 환경광(PMREM)용 큐브는 따로 — 하늘빛 채도를 40% 덜어 그늘이 남색으로 뜨지 않게 (물 반사는 위 큐브 그대로 파랗게). 그늘 속 아스팔트 · 풀이 남색이던 것 (2026-11-29 환경 실사화)
  const cubeRT2 = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam2 = new THREE.CubeCamera(1, 10000, cubeRT2); cubeCam2.position.set(0, 40, 0);
  const ENV_DESAT = 0.4;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const state = { preset: "golden", p: PRESETS.golden, sunDir: new THREE.Vector3(), focus: new THREE.Vector3(), radius: 220, azOff: 0, elOff: 0 };   // azOff · elOff = 설정 창의 해 방위 · 높이 조정
  function setPreset(name) {
    const p = PRESETS[name] || PRESETS.golden;
    state.preset = name in PRESETS ? name : "golden"; state.p = p;
    const el = THREE.MathUtils.degToRad(Math.max(1, Math.min(85, p.el + state.elOff))), az = THREE.MathUtils.degToRad(p.az + state.azOff);
    // 사이트 (동 sin az, 북 cos az, 위 sin el) → 화면 (x, y=위, z=−북)
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    state.sunDir.copy(d); U.uSunDir.value.copy(d);
    const sp = skyParams(d, p);
    SU.uBetaR.value.copy(sp.betaR); SU.uBetaM.value.copy(sp.betaM); SU.uSunE.value = sp.sunE; SU.uSunFade.value = sp.sunfade; SU.uCover.value = p.cover;
    // 햇빛 색: 낮으면 붉게 (대기 투과 근사)
    const t = THREE.MathUtils.smoothstep(Math.sin(el), 0.0, 0.55);
    const sc = new THREE.Color(1.0, 0.52 + 0.43 * t, 0.26 + 0.64 * t);
    U.uSunColor.value.copy(sc);
    sun.color.copy(sc); sun.intensity = 2.8 + 2.2 * t;
    const tw = p.tw || 0;                                       // 땅거미 (해가 지평선 아래 0 ~ 6°): 햇빛이 사그라들고 불이 켜짐
    if (tw) { sun.intensity *= 1 - 0.9 * tw; U.uSunColor.value.multiplyScalar(1 - 0.85 * tw); }
    // 땅에서 튄 햇빛 = 햇빛 × sin(해 높이) × 땅 반사율(풀 · 흙 · 포장 평균 ≈ 0.2, 둘레 물체가 가리는 몫 0.6) — 따뜻한 색
    U.uBounce.value.setRGB(0.15, 0.135, 0.1).multiply(sc).multiplyScalar(sun.intensity * Math.max(0, d.y) * (state.bounce ?? 1) * (p.night ? 0 : 1));
    if (csm) { csm.lightDirection.copy(d).negate(); for (const l of csm.lights) { l.color.copy(sc); l.intensity = sun.intensity; } }
    // 안개 색 = 지평선 하늘 (해 반대쪽은 푸르게, 해 쪽은 햇빛 섞임)
    U.uFogColor.value.setRGB(0.42 + 0.25 * (1 - t), 0.5 + 0.12 * (1 - t), 0.6).multiplyScalar(0.9 + 0.3 * t);
    U.uFogSun.value.copy(sc).multiplyScalar(1.3);
    U.uFogDensity.value = p.fog;
    SU.uGround.value.setRGB(0.04, 0.055, 0.07).multiplyScalar(0.6 + 0.8 * t);
    U.uNight.value = p.night ? 1 : Math.max(THREE.MathUtils.smoothstep(-d.y, -0.1, 0.02) * 0.85, 0.9 * tw); U.uLamp.value = Math.max(U.uNight.value, state.gloom || 0);   // gloom = 비 오는 날 낮에도 켜 둔 불 (settings.js)   // 해가 지평선에 닿을수록 창 · 유리에 불이 들어옴 (해 흐름 · 해 질 녘)
    if (p.night) {                                              // 달빛: 푸르고 약하게, 안개 · 땅 어둡게
      const mc = new THREE.Color(0.42, 0.52, 0.82);
      U.uSunColor.value.copy(mc).multiplyScalar(0.55); sun.color.copy(mc); sun.intensity = 0.32;
      if (csm) for (const l of csm.lights) { l.color.copy(mc); l.intensity = sun.intensity; }
      U.uFogColor.value.setRGB(0.012, 0.016, 0.026); U.uFogSun.value.setRGB(0.03, 0.035, 0.05);
      SU.uGround.value.setRGB(0.004, 0.005, 0.008);
    }
    hemi.intensity = p.night ? 0.22 : 0.0; if (p.night) { hemi.color.setRGB(0.34, 0.44, 0.78); hemi.groundColor.setRGB(0.16, 0.15, 0.16); }      // 밤: 마을 불빛이 하늘에 번진 은은한 빛 (건물 · 길의 모양은 보이게)
    refreshEnv();
  }
  // 하루 시각 (0 ~ 24시) → 해 자리 (율포 위도 34.67°N · 적위 +12° = 4월 말 · 8월 중순, 남중 12:30) + 그 높이에 맞는 대기 값. tidewater 'Time of day' 처럼.
  const LAT = THREE.MathUtils.degToRad(34.67), DEC = THREE.MathUtils.degToRad(12);
  function sunAt(hour) {
    const H = THREE.MathUtils.degToRad((hour - 12.5) * 15);
    const el = Math.asin(Math.sin(LAT) * Math.sin(DEC) + Math.cos(LAT) * Math.cos(DEC) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(DEC) * Math.cos(LAT)) + Math.PI;
    return { el: THREE.MathUtils.radToDeg(el), az: (THREE.MathUtils.radToDeg(az) + 360) % 360 };
  }
  function timeName(h) { return h < 5 ? "밤" : h < 7 ? "새벽" : h < 10 ? "아침" : h < 14.5 ? "한낮" : h < 17.3 ? "오후" : h < 19.2 ? "해 질 녘" : h < 20.5 ? "저녁" : "밤"; }
  function setTime(hour) {
    const h = ((hour % 24) + 24) % 24, s = sunAt(h); state.hour = h; state.elOff = 0;
    const sm = THREE.MathUtils.smoothstep, lp = THREE.MathUtils.lerp;
    const l3 = (a, b, c) => (s.el < 14 ? lp(a, b, sm(s.el, 4, 14)) : lp(b, c, sm(s.el, 14, 48)));
    let p;
    if (s.el < -6) p = { ...PRESETS.night, name: timeName(h) };
    else { p = { name: timeName(h), el: s.el, az: s.az, turbidity: l3(4.5, 3.2, 2.2), rayleigh: l3(2.4, 1.6, 1.0), mie: l3(0.008, 0.006, 0.004), cover: 0.5, exposure: l3(1.15, 1.0, 0.9), fog: l3(0.00026, 0.00022, 0.00016) };
      if (s.el < 1.5) p.tw = 1 - sm(s.el, -6, 1.5); }
    PRESETS.time = p; setPreset("time");
  }
  function refreshEnv() {
    const jit = SU.uCloudJit.value;
    SU.uDesat.value = 0; cubeCam.update(renderer, envScene);
    SU.uDesat.value = ENV_DESAT; cubeCam2.update(renderer, envScene); SU.uDesat.value = 0; SU.uCloudJit.value = jit;
    if (envRT) envRT.dispose();
    envRT = pmrem.fromCubemap(cubeRT2.texture);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.0;   // (2026-12-09: 0.7 → 1.0 — 그늘진 벽 · 길이 실제 사진보다 너무 어두웠음)
  }
  // 그림자 = 보는 곳 둘레 정사각형 (텍셀 단위로 맞춰 움직일 때 반짝이지 않게)
  const _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function follow(focus, radius) {
    if (U.uSkyA.value.w > 0) U.uSkyA.value.w = 1 - 0.55 * Math.min(1, U.uNight.value);
    state.focus.copy(focus); state.radius = radius;
    if (csm) { updateCSM(); return; }
    const cam = sun.shadow.camera;
    if (cam.right !== radius) { cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius; cam.updateProjectionMatrix(); }
    // 그림자 카메라 좌표계(z = 해 쪽, x = 위 × z, y = z × x)에서 텍셀 단위로 맞춤
    const z = state.sunDir;
    _x.crossVectors(UP, z).normalize(); _y.crossVectors(z, _x);
    const tex = (2 * radius) / sun.shadow.mapSize.x;
    const a = Math.round(focus.dot(_x) / tex) * tex, b = Math.round(focus.dot(_y) / tex) * tex, c = focus.dot(z);
    _v.copy(_x).multiplyScalar(a).addScaledVector(_y, b).addScaledVector(z, c);
    sun.target.position.copy(_v);
    sun.position.copy(_v).addScaledVector(state.sunDir, 2000);
    sun.target.updateMatrixWorld();
  }
  return { sky, sun, hemi, U: SU, state, clouds: CN, setPreset, setTime, sunAt, timeName, refreshEnv, follow, cubeTexture: () => cubeRT.texture, skyMat, csm };
}
