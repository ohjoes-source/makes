// 발표 화면 — 바다 · 호수 · 하천 (tidewater 방식).
//
// tidewater(MIT, Daniel Greenheck — github.com/dgreenheck/tidewater)의 바다를 WebGL2 로 옮긴 것:
//  · 4겹 FFT 바다 (Tessendorf, Horvath/JONSWAP + TMA 스펙트럼, 바람 파도 + 너울 두 체계, 타일 733 · 157 · 33.3 · 7.1m — 서로 나누어떨어지지 않아 반복이 안 보임)
//    tidewater 는 컴퓨트 셰이더 두 번(행 · 열)으로 풀지만 여기서는 조각 셰이더 Stockham 패스 8 + 8 번 (256 × 1024 에 네 겹을 쌓음).
//    결과 = 겹마다 변위(Dx, Dy, Dz, 거품) · 미분(dDy/dx, dDy/dz, dDx/dx, dDz/dz) 그림 + 밉맵 (멀리서는 기울기 평균이 저절로 — 반짝임이 덜함).
//  · 거품 = 자코비안(J < 기준)으로 생기고 천천히 사라지는 지속 거품 + 지금 눌린 곳 + 거품 무늬(워리 · fbm) 임계값 → 거품이 자라고 찢어지고 녹음.
//  · 물결 메시 = 카메라를 따라가는 극좌표 격자 (가까이 0.3m), 꼭짓점마다 격자 간격에 맞춘 밉으로 변위 (겹침 · 출렁임 없음), 얕은 물은 긴 파도부터 줄임.
//  · 셰이딩 = 정확한 유전체 프레넬 · 하늘 반사(수평선 아래 반사는 어둡게) + 평면 반사 · GGX 해 반짝임
//    (거칠기 = 기본 + 화면에 못 그린 기울기 분산 — Cox-Munk mss = 0.003 + 0.00512 U, 화소 넓이로 · 법선 변화로 반짝임 억제)
//    · 물 몸 = 굴절된 시선(스넬)이 바닥까지 가는 길에서 흡수 · 산란(해 단일 산란 HG 0.86 + 다중 산란 후방 산란 + 하늘빛) — tidewater 와 같은 식,
//    · 파도 마루 투과(초록빛) · 거품(흩어지는 흰빛). 바닥이 비치는 것은 미리 곱한 혼합으로 (뒤 장면 × 투과율).
//  · 물속에서 보면 = 스넬의 창(하늘) · 전반사(물 몸 색).
// 해안의 부서지는 파도(Breakers · ShoreWaves · ShoreSim)는 옮기지 않음 — 얕은 물 거품 줄은 우리 방식(깊이 띠)으로.
import * as THREE from "three";
import { U } from "./env.js";

const N = window.__MOBILE ? 128 : 256, C = 4, G = 9.81, LOG2N = window.__MOBILE ? 7 : 8;
export const CASCADE_SIZES = [733, 157, 33.3, 7.1];
const FSQ = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

// 바다 상태 (tidewater 의 Calm · Breezy · Choppy · Storm — 득량만은 닫힌 만이라 바람 거리(fetch)를 줄임)
export const SEA_PRESETS = {
  calm: { name: "잔잔", wind: 3.0, fetch: 15, chop: 0.75, swell: 0.12, whitecaps: 0.15, surf: 0.16, period: 11 },
  breezy: { name: "산들", wind: 5.5, fetch: 35, chop: 0.9, swell: 0.25, whitecaps: 0.45, surf: 0.32, period: 9 },
  choppy: { name: "거침", wind: 10, fetch: 90, chop: 1.05, swell: 0.45, whitecaps: 0.75, surf: 0.55, period: 8.5 },
  storm: { name: "폭풍", wind: 17, fetch: 250, chop: 1.2, swell: 0.8, whitecaps: 1.0, surf: 0.9, period: 12 },
};

// ── 스펙트럼 (tidewater OceanFFT.js 의 WGSL 을 그대로 JS 로) ──
function dispersion(k, d) { return Math.sqrt(k * G * Math.tanh(Math.min(k * d, 20))); }
function dispersionDerivative(k, d) { const kd = Math.min(k * d, 20), th = Math.tanh(kd), ch = Math.cosh(kd); return G * (d * k / (ch * ch) + th) / dispersion(k, d) * 0.5; }
function tma(omega, d) { const oh = omega * Math.sqrt(d / G); if (oh <= 1) return oh * oh * 0.5; if (oh < 2) return 1 - (2 - oh) ** 2 * 0.5; return 1; }
function jonswap(omega, A, B, d) {
  const alpha = B[0], peak = B[1], gamma = B[2];
  const sigma = omega <= peak ? 0.07 : 0.09, dd = omega - peak;
  const r = Math.exp(-dd * dd / (sigma * sigma * peak * peak * 2));
  return A[0] * tma(omega, d) * alpha * G * G * Math.pow(1 / omega, 5) * Math.exp(Math.pow(peak / omega, 4) * -1.25) * Math.pow(Math.abs(gamma), r);
}
function normFactor(s) {
  const s2 = s * s, s3 = s2 * s, s4 = s3 * s;
  return s < 5 ? s4 * -0.000564 + s3 * 0.00776 - s2 * 0.044 + s * 0.192 + 0.163 : s4 * -4.80e-08 + s3 * 1.07e-05 - s2 * 9.53e-04 + s * 5.90e-02 + 3.93e-01;
}
function dirSpectrum(theta, omega, A, B) {
  const ratio = omega / B[1];
  const sp = omega > B[1] ? Math.pow(Math.abs(ratio), -2.5) * 9.77 : Math.pow(Math.abs(ratio), 5) * 6.97;
  const s = sp + Math.tanh(Math.min(ratio, 20)) * 16 * A[3] * A[3];
  const dT = theta - A[1];
  const cos2s = normFactor(s) * Math.pow(Math.abs(Math.cos(dT * 0.5)), s * 2);
  const cT = Math.cos(dT);
  const base = cT > 0 ? cT * cT * (2 / Math.PI) : 0;
  return base + (cos2s - base) * A[2];
}
function system(o) {
  const fetchM = Math.max(1, o.fetch) * 1000, Uw = Math.max(0.1, o.windSpeed);
  const alpha = 0.076 * Math.pow(G * fetchM / (Uw * Uw), -0.22);
  const peak = 22 * Math.pow(Uw * fetchM / (G * G), -0.33);
  return { A: [o.scale, o.dir, o.spread, o.swell], B: [alpha, peak, o.peak ?? 3.3, o.short ?? 0.01] };
}
// h0 (+ conj(h0(−k)) 를 zw 에) · 파수 (kx, kz, 1/k, ω) — 256 × (256·4)
function buildSpectrum(p, depth = 30, seed = 1337) {
  const dirRad = THREE.MathUtils.degToRad(p.windDir ?? -40);
  const local = system({ scale: 1, windSpeed: p.wind, dir: dirRad, fetch: p.fetch, spread: 0.85, swell: 0.05 });
  const swell = system({ scale: p.swell, windSpeed: Math.max(4, p.wind * 0.85), dir: dirRad + 0.35, fetch: p.fetch * 6, spread: 1.0, swell: 0.9, short: 0.1 });
  const h0 = new Float32Array(N * N * C * 2), wave = new Float32Array(N * N * C * 4);
  let st = seed >>> 0;
  const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return (st >>> 8) / 16777216 + 0.5 / 16777216; };
  for (let c = 0; c < C; c++) {
    const L = CASCADE_SIZES[c], dk = 2 * Math.PI / L;
    const lo = c === 0 ? 0.0001 : (2 * Math.PI / CASCADE_SIZES[c]) * 6, hi = c === C - 1 ? 9999 : (2 * Math.PI / CASCADE_SIZES[c + 1]) * 6;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const idx = c * N * N + y * N + x;
      const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk, k = Math.hypot(kx, kz);
      const u1 = rnd(), u2 = rnd();
      wave[idx * 4] = kx; wave[idx * 4 + 1] = kz;
      if (k < lo || k > hi) continue;
      const om = dispersion(k, depth), dom = dispersionDerivative(k, depth), th = Math.atan2(kz, kx);
      const S0 = jonswap(om, local.A, local.B, depth) * dirSpectrum(th, om, local.A, local.B) * Math.exp(-(local.B[3] ** 2) * k * k);
      const S1 = jonswap(om, swell.A, swell.B, depth) * dirSpectrum(th, om, swell.A, swell.B) * Math.exp(-(swell.B[3] ** 2) * k * k);
      const S = Math.max(S0 + S1, 0);
      const amp = Math.sqrt(S * Math.abs(dom) / k * dk * dk) * 0.5;
      const r = Math.sqrt(-2 * Math.log(u1));
      h0[idx * 2] = r * Math.cos(u2 * 2 * Math.PI) * amp; h0[idx * 2 + 1] = r * Math.sin(u2 * 2 * Math.PI) * amp;
      wave[idx * 4 + 2] = 1 / k; wave[idx * 4 + 3] = om;
    }
  }
  const h0c = new Float32Array(N * N * C * 4);
  for (let c = 0; c < C; c++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const b = c * N * N, i = b + y * N + x, m = b + ((N - y) % N) * N + ((N - x) % N);
    h0c[i * 4] = h0[i * 2]; h0c[i * 4 + 1] = h0[i * 2 + 1]; h0c[i * 4 + 2] = h0[m * 2]; h0c[i * 4 + 3] = -h0[m * 2 + 1];
  }
  return { h0: h0c, wave };
}

// ── FFT 패스 (조각 셰이더) ──
const EVOLVE_FS = /* glsl */`
  precision highp float; uniform sampler2D tH0, tWave; uniform float uTime;
  layout(location = 0) out highp vec4 oA; layout(location = 1) out highp vec4 oB;
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy );
    vec4 hv = texelFetch( tH0, p, 0 ), w = texelFetch( tWave, p, 0 );
    float ph = mod( w.w * uTime, 6.28318530718 ); float cs = cos( ph ), sn = sin( ph );
    float hr = hv.x * cs - hv.y * sn + hv.z * cs + hv.w * sn;
    float hi = hv.x * sn + hv.y * cs - hv.z * sn + hv.w * cs;
    float kx = w.x, kz = w.y, ik = w.z; float fx = kx * ik, fz = kz * ik;
    vec2 c0 = vec2( -( fx * hi + fz * hr ), fx * hr - fz * hi );
    float q = -( kx * kz * ik );
    vec2 c1 = vec2( hr - q * hi, hi + q * hr );
    vec2 c2 = vec2( -( kx * hi + kz * hr ), kx * hr - kz * hi );
    float a = -( kx * kx * ik ), b = -( kz * kz * ik );
    vec2 c3 = vec2( a * hr - b * hi, a * hi + b * hr );
    oA = vec4( c0, c1 ); oB = vec4( c2, c3 );
  }`;
const PASS_FS = /* glsl */`
  precision highp float; uniform sampler2D tA, tB; uniform float uSub; uniform int uVert;
  layout(location = 0) out highp vec4 oA; layout(location = 1) out highp vec4 oB;
  vec4 cm2( vec4 v, vec2 w ) { return vec4( v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x, v.z * w.x - v.w * w.y, v.z * w.y + v.w * w.x ); }
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy );
    int idx = uVert == 1 ? p.y % ${N} : p.x;
    float index = float( idx ), half_ = uSub * 0.5;
    int ev = int( floor( index / uSub ) * half_ + mod( index, half_ ) );
    ivec2 pe, po;
    if ( uVert == 1 ) { int base = p.y - p.y % ${N}; pe = ivec2( p.x, base + ev ); po = ivec2( p.x, base + ev + ${N / 2} ); }
    else { pe = ivec2( ev, p.y ); po = ivec2( ev + ${N / 2}, p.y ); }
    float ang = 6.28318530718 * index / uSub; vec2 w = vec2( cos( ang ), sin( ang ) );
    oA = texelFetch( tA, pe, 0 ) + cm2( texelFetch( tA, po, 0 ), w );
    oB = texelFetch( tB, pe, 0 ) + cm2( texelFetch( tB, po, 0 ), w );
  }`;
const FINAL_FS = /* glsl */`
  precision highp float; uniform sampler2D tA, tB, tPrev; uniform int uC; uniform float uLambda, uFoamBias, uFoamGain, uFoamDecay, uFoamAdd, uDt;
  layout(location = 0) out highp vec4 oDisp; layout(location = 1) out highp vec4 oDeriv;
  void main() {
    ivec2 p = ivec2( gl_FragCoord.xy ), q = ivec2( p.x, p.y + uC * ${N} );
    float sgn = ( ( p.x + p.y ) & 1 ) == 0 ? 1.0 : -1.0;
    vec4 A = texelFetch( tA, q, 0 ) * sgn, B = texelFetch( tB, q, 0 ) * sgn;
    float Dx = A.x, Dz = A.y, Dy = A.z, Dxz = A.w, Dyx = B.x, Dyz = B.y, Dxx = B.z, Dzz = B.w;
    float jxx = uLambda * Dxx + 1.0, jzz = uLambda * Dzz + 1.0, jxz = uLambda * Dxz;
    float J = jxx * jzz - jxz * jxz;
    float prev = texelFetch( tPrev, p, 0 ).w;
    float gen = clamp( ( uFoamBias - J ) * uFoamGain, 0.0, 1.0 );
    float f = prev * exp( -uFoamDecay * uDt ) + gen * uFoamAdd * uDt;
    float fNew = clamp( max( f, gen * 0.5 ), 0.0, 1.5 );
    oDisp = vec4( uLambda * Dx, Dy, uLambda * Dz, fNew );
    oDeriv = vec4( Dyx, Dyz, uLambda * Dxx, uLambda * Dzz );
  }`;
// 거품 무늬 (tidewater FoamTexture.js 의 WGSL 을 GLSL 로): r = 거품 밀도, g = 거품방울, b = 얼룩, a = 줄
const FOAM_FS = /* glsl */`
  precision highp float; varying vec2 vUv;
  vec2 hash2( vec2 p ) { return fract( sin( vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }
  vec2 fmod2( vec2 x, float y ) { return x - y * floor( x / y ); }
  float worley( vec2 uv, float cells ) { vec2 p = uv * cells, ip = floor( p ), fp = fract( p ); float f1 = 8.0;
    for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) { vec2 o = vec2( float( i ), float( j ) ); vec2 h = hash2( fmod2( ip + o, cells ) ); f1 = min( f1, length( o + h - fp ) ); }
    return f1; }
  float vnoise( vec2 uv, float cells ) { vec2 p = uv * cells, i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - f * 2.0 );
    float a = hash2( fmod2( i, cells ) ).x, b = hash2( fmod2( i + vec2( 1, 0 ), cells ) ).x, c = hash2( fmod2( i + vec2( 0, 1 ), cells ) ).x, d = hash2( fmod2( i + vec2( 1, 1 ), cells ) ).x;
    return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ); }
  float fbm( vec2 uv, float base, int oct ) { float s = 0.0, a = 0.5, n = 0.0, f = base; for ( int o = 0; o < 6; o++ ) { if ( o >= oct ) break; s += vnoise( uv, f ) * a; n += a; a *= 0.5; f *= 2.0; } return s / n; }
  void main() {
    vec2 uv = vUv;
    vec2 w1 = ( vec2( fbm( uv, 3.0, 4 ), fbm( uv + 0.43, 3.0, 4 ) ) - 0.5 ) * 0.14; vec2 wuv = uv + w1;
    float dens = fbm( wuv, 4.0, 6 );
    float holeA = smoothstep( 0.28, 0.12, worley( wuv, 7.0 ) + ( fbm( uv, 16.0, 3 ) - 0.5 ) * 0.25 );
    float holeB = smoothstep( 0.30, 0.16, worley( wuv + 0.17, 19.0 ) + ( fbm( uv, 32.0, 2 ) - 0.5 ) * 0.3 );
    float holeC = smoothstep( 0.32, 0.18, worley( wuv + 0.61, 47.0 ) );
    float holes = clamp( holeA * 0.9 + holeB * 0.7 + holeC * 0.45, 0.0, 1.0 );
    float bub = smoothstep( 0.24, 0.08, worley( uv + 0.33, 140.0 ) ) * 0.8 + smoothstep( 0.2, 0.05, worley( uv + 0.71, 260.0 ) ) * 0.5;
    float streak = fbm( uv + w1 * 2.0, 12.0, 4 );
    float foam = clamp( dens * 1.35 - holes * 0.55 + bub * 0.08, 0.0, 1.0 );
    gl_FragColor = vec4( foam, clamp( bub, 0.0, 1.0 ), fbm( uv, 2.0, 3 ), streak );
  }`;

// ── 물 셰이더 공통 ──
const COMMON = /* glsl */`
  uniform sampler2D uShore; uniform vec4 uShoreB; uniform float uHasShore; uniform float uSea; uniform vec4 uSizes; uniform float uAmp;
  float seaDepthAt( vec2 xz ) {
    if ( uHasShore > 0.5 ) { vec2 su = vec2( ( xz.x - uShoreB.x ) * uShoreB.z, ( uShoreB.y - xz.y ) * uShoreB.w );
      if ( su.x > 0.0 && su.x < 1.0 && su.y > 0.0 && su.y < 1.0 ) return uSea - textureLod( uShore, su, 0.0 ).r; }
    return 30.0;
  }
  // 얕은 물: 긴 파도부터 바닥을 느껴 줄어듦 (tidewater WaterSurface.cascadeAttenuation)
  float cascadeAtt( int c, float depth ) {
    float d0 = c == 0 ? 40.0 : c == 1 ? 12.56 : c == 2 ? 2.664 : 0.568;
    float fl = c == 0 ? 0.0 : c == 1 ? 0.05 : c == 2 ? 0.25 : 0.5;
    return mix( fl * smoothstep( 0.0, 0.6, depth ), 1.0, smoothstep( 0.0, d0, depth ) );
  }`;

const OCEAN_VS = /* glsl */`
  ${COMMON}
  uniform sampler2D tD0, tD1, tD2, tD3; uniform vec3 uCam; uniform float uTime, uShoreAmp, uShorePeriod;
  varying vec3 vW; varying vec2 vLag; varying float vDepth; varying float vFoam; varying float vH; varying float vSF;
  void main() {
    vec2 local = position.xz; float r = length( local );
    vec2 wxz = uCam.xz + local;
    float spacing = max( 0.3, r * 0.034 );
    float depth = seaDepthAt( wxz );
    vec3 disp = vec3( 0.0 ); float foam = 0.0;
    ${[0, 1, 2, 3].map((c) => `{
      float att = cascadeAtt( ${c}, depth );
      float level = max( log2( spacing / ( uSizes[${c}] / ${N}.0 ) ) + 0.7, 0.0 );
      vec2 uv = wxz / uSizes[${c}];
      vec4 s = textureLod( tD${c}, uv, level ); disp += s.xyz * att;
      float fv = level < 1.5 ? textureLod( tD${c}, uv, 1.5 ).w : s.w;
      foam += fv * ${[0.35, 0.45, 0.5, 0.25][c].toFixed(2)} * att;
    }`).join("\n")}
    disp *= uAmp * ( 1.0 - smoothstep( 6000.0, 20000.0, r ) );
    // ── 해변으로 밀려와 부서지는 파도 (tidewater ShoreWaves 생각을 가볍게): 얕은 물 속도 c = √(g h) 로 위상 ∝ √h —
    //    마루는 등심선을 따라 물가로 밀려오고, 얕아질수록 높아지다(shoaling h^-1/4) 높이가 깊이의 0.78 배를 넘으면 부서져 거품 띠가 됨
    float sf = 0.0;
    if ( depth > -0.6 && depth < 14.0 && uShoreAmp > 0.0 ) {
      float hd = max( depth, 0.06 );
      float om = 6.2831853 / uShorePeriod;
      float along = sin( wxz.x * 0.011 + wxz.y * 0.007 ) * 1.3 + sin( wxz.x * 0.027 - wxz.y * 0.019 ) * 0.6;
      float th = 21.0 * om * sqrt( hd ) + om * uTime + along;
      float grp = 0.62 + 0.38 * sin( uTime * 0.11 + wxz.x * 0.0015 - wxz.y * 0.001 );
      float Hd = uShoreAmp * grp * clamp( pow( 6.0 / hd, 0.25 ), 0.6, 1.9 );
      float br = smoothstep( 0.62, 0.86, Hd / hd );
      float Hb = mix( Hd, 0.5 * hd + 0.05, br );
      float c = 0.5 + 0.5 * cos( th );
      float crest = pow( c, mix( 2.0, 5.0, br ) );
      float fade = smoothstep( 14.0, 7.0, depth ) * smoothstep( -0.6, 0.15, depth ) * ( 1.0 - smoothstep( 1.5, 5.0, spacing ) );   // 먼 물가(격자가 성김)는 줄임
      disp.y += Hb * ( crest - 0.22 ) * fade;
      // 부서진 뒤 거품: 마루 바로 앞 + 지나간 뒤 남는 흰 물 (위상 뒤쪽으로 사라짐)
      float front = pow( 0.5 + 0.5 * cos( th - 0.35 ), 7.0 );
      float behind = exp( -mod( th + 3.14159, 6.2831853 ) * 0.55 );
      sf = clamp( ( front * 1.4 + behind * 0.8 ) * br * fade * grp + smoothstep( 0.35, 0.0, depth ) * 0.5 * fade, 0.0, 1.5 );
    }
    float y = uSea + disp.y;
    vW = vec3( wxz.x + disp.x, y, wxz.y + disp.z );
    vLag = wxz; vDepth = depth; vFoam = foam; vH = disp.y; vSF = sf;
    gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
  }`;
const LAKE_VS = /* glsl */`
  ${COMMON}
  varying vec3 vW; varying vec2 vLag; varying float vDepth; varying float vFoam; varying float vH; varying float vSF;
  void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vLag = w.xz; vDepth = 1.2; vFoam = 0.0; vH = 0.0; vSF = 0.0;
    gl_Position = projectionMatrix * viewMatrix * w; }`;

const OCEAN_FS = /* glsl */`
  ${COMMON}
  varying vec3 vW; varying vec2 vLag; varying float vDepth; varying float vFoam; varying float vH; varying float vSF;
  uniform sampler2D tN0, tN1, tN2, tN3, tFoamPat;
  uniform samplerCube uSky; uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uHasRefl;
  uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunI; uniform float uTime; uniform float uLake;
  uniform vec3 uAbs; uniform vec3 uScat; uniform float uWind; uniform float uFoamBias; uniform float uFoamCov; uniform float uRough;
  uniform float uSSS; uniform float uBack; uniform float uExpo; uniform float uBio; uniform vec2 uBioR; uniform vec4 uBioHit[4]; uniform float uWet;
  uniform vec3 uFogColor; uniform vec3 uFogSun; uniform float uFogDensity; uniform float uFogFall; uniform float uFogH0;
  #define PI 3.14159265
  float h21( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
  float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), u.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), u.x ), u.y ); }
  vec3 haze( vec3 col, vec3 wp ) {
    vec3 rd = wp - cameraPosition; float dist = length( rd ); rd /= max( dist, 1e-4 );
    float k = uFogFall * rd.y;
    float amt = uFogDensity * exp( -uFogFall * ( cameraPosition.y - uFogH0 ) ) * ( abs( k ) > 1e-5 ? ( 1.0 - exp( -k * dist ) ) / k : dist );
    float f = 1.0 - exp( -amt ); float s = pow( max( dot( rd, uSunDir ), 0.0 ), 6.0 );
    return mix( col, mix( uFogColor, uFogSun, s ), f );
  }
  float fresnelD( float cosI, float eta ) {        // 정확한 비편광 유전체 프레넬
    float c = clamp( cosI, 0.0, 1.0 ); float g2 = eta * eta - 1.0 + c * c;
    if ( g2 < 0.0 ) return 1.0;
    float g = sqrt( g2 ); float a = ( g - c ) / ( g + c ); float b = ( c * ( g + c ) - 1.0 ) / ( c * ( g - c ) + 1.0 );
    return 0.5 * a * a * ( 1.0 + b * b );
  }
  float phaseHG( float ct, float g ) { float g2 = g * g; return ( ( 1.0 - g2 ) / ( 4.0 * PI ) ) / pow( max( 1.0 + g2 - ct * 2.0 * g, 1e-4 ), 1.5 ); }
  float DGGX( float NdH, float a2 ) { float d = NdH * NdH * ( a2 - 1.0 ) + 1.0; return a2 / ( d * d * PI ); }
  float VSmith( float NdL, float NdV, float a2 ) { float gv = NdL * sqrt( NdV * NdV * ( 1.0 - a2 ) + a2 ); float gl = NdV * sqrt( NdL * NdL * ( 1.0 - a2 ) + a2 ); return 0.5 / max( gv + gl, 1e-5 ); }
  vec2 rot( vec2 v, float a ) { float c = cos( a ), s = sin( a ); return vec2( v.x * c - v.y * s, v.x * s + v.y * c ); }
  void main() {
    vec3 toCam = cameraPosition - vW; float dist = length( toCam ); vec3 V = toCam / dist;
    vec2 lag = vLag;
    float footprint = max( length( fwidth( lag ) ), 1e-4 );
    float depth = uLake > 0.5 ? 1.2 : seaDepthAt( vW.xz );
    // 바람 얼룩 (tidewater SeaDetail — 돌풍은 거칠고 밝게, 잔잔한 띠는 거울처럼)
    float gn = vn( lag * 0.006 + uTime * vec2( 0.004, -0.002 ) ) * 0.65 + vn( lag * 0.017 - 3.7 ) * 0.35;
    float rough = mix( 0.45, 1.35, smoothstep( 0.25, 0.75, gn ) );
    float calm = uLake > 0.5 ? 0.18 : 1.0;
    vec4 d = vec4( 0.0 );
    d += texture( tN0, lag / uSizes.x ) * cascadeAtt( 0, depth );
    d += texture( tN1, lag / uSizes.y ) * cascadeAtt( 1, depth ) * mix( 1.0, rough, 0.4 );
    d += texture( tN2, lag / uSizes.z ) * cascadeAtt( 2, depth ) * rough;
    d += texture( tN3, lag / uSizes.w ) * cascadeAtt( 3, depth ) * rough;
    d *= uAmp * calm;
    vec2 slopes = vec2( d.x / max( d.z + 1.0, 0.2 ), d.y / max( d.w + 1.0, 0.2 ) );
    // 아주 가까운 잔물결: 가장 작은 겹을 1m · 2.3m 타일로 다시 (돌려서 겹과 안 맞게)
    float nearF = smoothstep( 0.04, 0.01, footprint ) * rough;
    if ( nearF > 0.002 ) {
      float tx1 = uSizes.w / 7.3 / ${N}.0, tx2 = uSizes.w / 3.1 / ${N}.0;
      vec4 c1 = textureLod( tN3, rot( lag, 0.63 ) * ( 7.3 / uSizes.w ), max( log2( footprint / tx1 ), 0.0 ) );
      vec4 c2 = textureLod( tN3, rot( lag, 2.14 ) * ( 3.1 / uSizes.w ), max( log2( footprint / tx2 ), 0.0 ) );
      slopes += ( rot( c1.xy, -0.63 ) * 0.55 + rot( c2.xy, -2.14 ) * 0.35 ) * nearF * calm;
    }
    float jac = ( d.z + 1.0 ) * ( d.w + 1.0 );
    // 빗방울 동심원 (비 올 때 — 칸마다 다른 때에 떨어진 방울이 퍼지는 고리, 가까이만)
    if ( uWet > 0.01 && footprint < 0.08 ) {
      for ( int k = 0; k < 2; k++ ) {
        vec2 q = lag * 1.6 + float( k ) * 0.5; vec2 id = floor( q ), f = fract( q ) - 0.5;
        float h = h21( id + float( k ) * 13.1 ), tt = fract( uTime * 0.9 + h );
        vec2 cc = vec2( h21( id + 3.7 ), h21( id + 9.1 ) ) - 0.5; float r = length( f - cc * 0.6 );
        float ring = sin( ( r - tt * 0.45 ) * 60.0 ) * smoothstep( 0.0, 0.05, tt * 0.45 - r + 0.05 ) * smoothstep( tt * 0.45 - 0.12, tt * 0.45, r ) * ( 1.0 - tt );
        slopes += normalize( f - cc * 0.6 + 1e-4 ) * ring * 0.09 * uWet * ( 1.0 - smoothstep( 0.03, 0.08, footprint ) );
      }
    }
    vec3 Nup = normalize( vec3( -slopes.x, 1.0, -slopes.y ) );
    bool below = !gl_FrontFacing || cameraPosition.y < uSea - 0.05;

    // ── 거품: 지속 거품(꼭짓점) + 지금 눌린 곳 + 물가 띠 → 무늬 임계값 ──
    float fresh = clamp( ( uFoamBias - 0.15 - jac ) * 2.0, 0.0, 1.0 );
    float whitecaps = ( vFoam + fresh ) * mix( 0.5, 1.5, smoothstep( 0.3, 0.8, gn ) );
    float shoreF = 0.0;
    if ( uLake < 0.5 ) {
      // 부서지는 파도 거품 (꼭짓점에서 온 vSF) + 물가 바로 앞 얇은 거품
      shoreF = vSF * ( 0.75 + 0.5 * vn( lag * 0.35 + uTime * 0.05 ) ) + ( 1.0 - smoothstep( 0.0, 0.15, depth ) ) * 0.35;
      shoreF *= step( -0.05, depth );
    }
    float coverage = clamp( ( whitecaps + shoreF ) * uFoamCov, 0.0, 1.0 ) * ( uLake > 0.5 ? 0.0 : 1.0 );
    vec2 fuv = lag * 0.09;
    vec4 p1 = texture( tFoamPat, fuv );
    vec2 r2 = vec2( fuv.x * 0.8 - fuv.y * 0.6, fuv.x * 0.6 + fuv.y * 0.8 );
    vec4 p2 = texture( tFoamPat, r2 * 2.37 + vec2( 0.31, 0.77 ) );
    float pattern = p1.x * 0.62 + p2.x * 0.38;
    float thresh = 1.05 - coverage * 1.1; float soft = 0.06 + footprint * 0.1;
    float detail = smoothstep( thresh - soft, thresh + soft, pattern ) * ( p1.y * 0.25 + 0.8 );
    float foam = mix( detail, coverage * 0.85, smoothstep( 0.15, 1.2, footprint ) );

    // ── 거칠기: 기본 + 못 그린 기울기 분산 (Cox-Munk) + 거품, 법선이 화소 안에서 바뀌는 만큼 더 (반짝임 억제) ──
    float mss = ( 0.003 + uWind * 0.00512 ) * calm;
    float kpx = PI / footprint;
    float unresolved = clamp( log2( 110.0 / kpx ) / 9.0, 0.0, 1.0 );
    vec3 dnx = dFdx( Nup ), dny = dFdy( Nup );
    float kern = min( 2.0 * ( dot( dnx, dnx ) + dot( dny, dny ) ), 0.25 );
    float alpha2 = uRough * uRough + mss * 2.0 * unresolved * rough * rough + kern * 0.5 + foam * 0.2;
    float sigmaUnres = sqrt( mss * unresolved * rough * rough );

    vec3 sunLight = uSunColor * uSunI * smoothstep( -0.02, 0.06, uSunDir.y );
    vec3 skyIrr = textureLod( uSky, vec3( 0.0, 1.0, 0.0 ), 7.0 ).rgb;
    vec3 col; float alpha;
    if ( !below ) {
      vec3 N = normalize( Nup + V * max( -dot( Nup, V ) + 0.03, 0.0 ) );
      float NdV = max( dot( N, V ), 1e-4 );
      float F = fresnelD( NdV, 1.333 );
      // 반사: 못 그린 잔 기울기는 반사를 더 높고 어두운 하늘로 (돌풍 자리는 어둡게, 잔잔한 띠는 밝게)
      vec3 Rraw = reflect( -V, N );
      float Rup = max( Rraw.y, 0.004 ) + sigmaUnres * 1.3 * ( 1.0 - max( Rraw.y, 0.0 ) );
      vec3 R = normalize( vec3( Rraw.x, Rup, Rraw.z ) );
      float horizonOcc = smoothstep( -0.12, 0.08, Rraw.y );
      vec3 horizonCol = textureLod( uSky, normalize( vec3( V.x, 0.02, V.z ) * -1.0 + vec3( 0.0, 0.04, 0.0 ) ), 5.0 ).rgb;
      vec3 skyRefl = textureLod( uSky, R, clamp( sqrt( sqrt( alpha2 ) ) * 6.0, 0.0, 6.0 ) ).rgb;
      vec3 reflCol = mix( horizonCol * 0.35, skyRefl, horizonOcc );
      if ( uHasRefl > 0.5 ) {      // 평면 반사 (거울 카메라로 그린 장면) — 물결로 흔들고, 거칠수록 흐린 밉
        vec4 rc = uReflMat * vec4( vW.x, uSea, vW.z, 1.0 );
        vec2 ru = rc.xy / rc.w + vec2( -N.x, N.z ) * 0.8 / max( dist, 1.0 ) * 4.0;
        if ( ru.x > 0.0 && ru.x < 1.0 && ru.y > 0.0 && ru.y < 1.0 ) {
          vec4 rs = textureLod( uRefl, ru, clamp( sqrt( alpha2 ) * 9.0, 0.0, 4.0 ) );
          reflCol = mix( reflCol, rs.rgb, rs.a );
        }
      }
      // 해 반짝임 (GGX + Smith + 정확한 프레넬)
      vec3 L = uSunDir; vec3 H = normalize( L + V );
      float NdL = max( dot( N, L ), 0.0 ), NdH = max( dot( N, H ), 0.0 ), VdH = max( dot( V, H ), 0.0 );
      float spec = DGGX( NdH, alpha2 ) * VSmith( NdL, NdV, alpha2 ) * fresnelD( VdH, 1.333 ) * NdL;
      vec3 sunSpec = sunLight * min( spec, 60.0 );
      // 물 몸: 굴절된 시선(스넬)이 바닥까지 가는 길에서 흡수 · 산란
      vec3 Tr = refract( -V, N, 1.0 / 1.333 );
      vec3 Tv = normalize( vec3( Tr.x, min( Tr.y, -0.08 ), Tr.z ) );
      float tDown = max( -Tv.y, 0.04 );
      float pathLen = clamp( max( depth, 0.0 ) / tDown, 0.0, 400.0 );
      vec3 sigA = uAbs, sigS = uScat, sigT = sigA + sigS;
      vec3 Ls = -refract( -L, vec3( 0.0, 1.0, 0.0 ), 1.0 / 1.333 );
      float muS = max( Ls.y, 0.1 ), muV = max( -Tv.y, 0.15 );
      vec3 Tview = exp( -sigT * pathLen );
      vec3 sunIn = sunLight * ( 1.0 - fresnelD( max( L.y, 0.02 ), 1.333 ) );
      vec3 kSun = sigT * ( 1.0 + muV / muS ), kAmb = sigT * ( 1.0 + muV / 0.75 );
      float phase = phaseHG( dot( Tv, Ls ), 0.86 ) * 0.7 + ${(0.3 / (4 * Math.PI)).toFixed(8)};
      vec3 bb = sigS * uBack;
      vec3 albedoMS = bb * ( 0.33 * 4.0 ) / ( sigA + bb );
      vec3 inSun = sunIn * ( sigS * phase + albedoMS * sigT / PI ) * ( 1.0 - exp( -kSun * pathLen ) ) / kSun;
      vec3 inAmb = skyIrr * PI * ( sigS * 0.25 + albedoMS * sigT ) * ( 1.0 - exp( -kAmb * pathLen ) ) / kAmb;
      // 파도 마루 투과 (얇은 마루를 지나 나오는 해 — 옆에서 봐도 초록빛)
      vec2 vHd = normalize( V.xz + 1e-5 ), lHd = normalize( L.xz + 1e-5 );
      float back = pow( clamp( dot( vHd, -lHd ) * 0.6 + 0.4, 0.0, 1.0 ), 2.5 );
      float crest = clamp( vH * 0.9 + 0.1, 0.0, 1.0 ) * ( clamp( ( 1.0 - N.y ) * 4.0, 0.0, 1.0 ) + 0.25 );
      vec3 sss = sunLight * vec3( 0.12, 0.55, 0.45 ) * 0.06 * back * crest * uSSS * smoothstep( 0.0, 0.25, L.y );
      vec3 foamLit = ( sunLight * ( max( dot( N, L ), 0.0 ) * 0.75 + 0.25 ) / PI + skyIrr * 0.95 ) * 0.85;
      // 미리 곱한 혼합: 뒤 장면(바닥)은 투과율 × (1 − F) 만큼 비침
      vec3 tv = Tview * ( 1.0 - F );
      float tvA = dot( tv, vec3( 0.2126, 0.7152, 0.0722 ) );
      vec3 src = ( inSun + inAmb + sss ) * ( 1.0 - F ) + reflCol * F + sunSpec;
      alpha = 1.0 - tvA;
      src = mix( src, foamLit + sunSpec * 0.05, clamp( foam, 0.0, 1.0 ) );
      alpha = mix( alpha, 1.0, clamp( foam, 0.0, 1.0 ) );
      // 생물발광 (G동 기억 장면 — 부서지는 물결 · 거품이 푸르게, 돌이 떨어진 자리에서 빛 고리가 번짐)
      if ( uBio > 0.001 ) {
        // 흔들린 물에서만 빛남 (2026-12-15 사용자: 물결치면서 자연스럽게): 부서지는 물가 파도 + 흰 물결 + 가파른 마루, 플랑크톤이 많은 곳 · 적은 곳, 거품 무늬의 올 + 잔 반짝임
        float sl = length( slopes ), bloomP = smoothstep( 0.3, 0.7, vn( lag * 0.035 + 11.0 ) * 0.62 + vn( lag * 0.12 - 4.0 ) * 0.38 );
        float crestB = smoothstep( 0.04, 0.34, vH ) * smoothstep( 0.07, 0.26, sl ), lace = smoothstep( 0.34, 0.72, pattern );
        float glit = pow( vn( lag * 6.7 + uTime * 0.5 ) * vn( lag * 13.1 - uTime * 0.8 ), 4.0 ) * 9.0 * ( 1.0 - smoothstep( 0.03, 0.2, footprint ) );
        float bio = smoothstep( uBioR.y, uBioR.x, length( vW.xz - vec2( -48.0, 742.0 ) ) ) * ( min( shoreF, 0.8 ) * ( 0.42 + 0.5 * bloomP ) + whitecaps * 0.5 + crestB * ( 0.15 + 0.85 * bloomP ) * 0.8 + 0.012 * bloomP ) * ( 0.07 + 1.15 * lace * ( 0.45 + 0.9 * vn( lag * 1.7 - uTime * 0.25 ) ) + glit );
        for ( int i = 0; i < 4; i++ ) {
          vec4 h = uBioHit[ i ]; float age = uTime - h.z;
          if ( age > 0.0 && age < 7.0 ) { float r = length( vW.xz - h.xy );
            float R = 1.0 + h.w * ( 1.0 - exp( -age * 1.6 ) ); float g = pow( vn( vW.xz * 5.5 + h.xy ) * vn( vW.xz * 11.0 - uTime * 0.6 ), 2.0 );   // 흩뿌려진 자리가 은은하게 (고리 없음 — 2026-12-09)
            float q = vn( vW.xz * 0.45 / max( 1.0, R * 0.12 ) + h.xy * 0.1 ); bio += smoothstep( 0.25, 0.8, q * exp( -r * r / ( R * R ) ) * 1.5 ) * exp( -age * 0.8 ) * ( 0.03 + 1.1 * g ) / max( 1.0, R * 0.16 ); }
        }
        src += mix( vec3( 0.008, 0.17, 0.62 ), vec3( 0.10, 0.80, 1.0 ), smoothstep( 0.05, 0.8, bio ) ) * min( bio, 1.6 ) * uBio * 2.2;
        alpha = max( alpha, clamp( bio * uBio * 0.6, 0.0, 1.0 ) );
      }
      // 물가 바로 앞은 얇게 (모래로 스며듦)
      float edge = smoothstep( -0.02, 0.12, depth );
      col = src * edge; alpha *= edge;
    } else {
      // 물속에서 올려다봄: 스넬의 창으로 하늘, 바깥은 전반사(물 몸 색)
      vec3 N = -Nup;
      float NdV = max( dot( N, V ), 1e-4 );
      float F = fresnelD( NdV, 1.0 / 1.333 );
      vec3 Tt = refract( -V, N, 1.333 );
      vec3 Td = dot( Tt, Tt ) > 0.5 ? normalize( Tt ) : vec3( 0.0, 1.0, 0.0 );
      vec3 skyT = min( textureLod( uSky, Td, 0.0 ).rgb, vec3( 60.0 ) );
      vec3 sigA = uAbs, sigS = uScat, sigT = sigA + sigS;
      vec3 bb = sigS * uBack; vec3 albedoMS = bb * ( 0.33 * 4.0 ) / ( sigA + bb );
      vec3 Ls = -refract( -uSunDir, vec3( 0.0, 1.0, 0.0 ), 1.0 / 1.333 );
      vec3 Rr = reflect( -V, N );
      float muU = max( Ls.y, 0.15 );
      float phR = phaseHG( dot( Rr, Ls ), 0.86 ) * 0.7 + ${(0.3 / (4 * Math.PI)).toFixed(8)};
      vec3 kS = sigT * ( 1.0 - min( Rr.y, 0.0 ) / muU ), kA = sigT * ( 1.0 - min( Rr.y, 0.0 ) / 0.8 );
      vec3 eSun = sunLight * ( 1.0 - fresnelD( max( uSunDir.y, 0.02 ), 1.333 ) );
      vec3 deepCol = eSun * ( sigS * phR + albedoMS * sigT / PI ) / kS + skyIrr * PI * ( sigS / ( 4.0 * PI ) + albedoMS * sigT / PI ) / kA;
      col = mix( skyT * ( 1.0 - F ) + deepCol * F, ( skyIrr + sunLight * 0.5 ) * 0.25, clamp( foam, 0.0, 1.0 ) * 0.7 );
      alpha = 1.0;
    }
    vec3 hz = below ? col : haze( col / max( alpha, 1e-3 ), vW ) * alpha;
    gl_FragColor = vec4( min( hz, vec3( 2000.0 ) ), alpha );
  }`;

// 카메라를 따라가는 극좌표 격자 (가까이 0.3m → 30km)
function polarGrid(seg = 192, rMax = 30000) {
  const rings = [0];
  let r = 0.3;
  while (r < rMax) { rings.push(r); r += Math.max(0.3, r * 0.034); }
  rings.push(rMax);
  const pos = [0, 0, 0], idx = [];
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; pos.push(Math.cos(a) * rings[i], 0, Math.sin(a) * rings[i]); }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + (j + 1) % seg, 1 + j);
  for (let i = 1; i < rings.length - 1; i++) {
    const a0 = 1 + (i - 1) * seg, b0 = 1 + i * seg;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  return g;
}

export function createWater(renderer, env, { seaLevel = -2.25, preset = "breezy" } = {}) {
  const sea = { ...SEA_PRESETS[preset], preset, windDir: -40, clarity: 0.55 };
  // ── FFT 표적 ──
  const fOpt = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false, count: 2 };
  const fA = new THREE.WebGLRenderTarget(N, N * C, fOpt), fB = new THREE.WebGLRenderTarget(N, N * C, fOpt);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mkOut = () => {
    const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, count: 2 });
    for (const t of rt.textures) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; }
    return rt;
  };
  const outs = [[0, 1, 2, 3].map(mkOut), [0, 1, 2, 3].map(mkOut)];
  let ping = 0;
  const specTex = { h0: null, wave: null };
  function setSpectrum() {
    const s = buildSpectrum(sea, 30);
    for (const k of ["h0", "wave"]) specTex[k]?.dispose();
    specTex.h0 = new THREE.DataTexture(s.h0, N, N * C, THREE.RGBAFormat, THREE.FloatType);
    specTex.wave = new THREE.DataTexture(s.wave instanceof Float32Array ? s.wave : new Float32Array(s.wave), N, N * C, THREE.RGBAFormat, THREE.FloatType);
    for (const k of ["h0", "wave"]) { specTex[k].minFilter = specTex[k].magFilter = THREE.NearestFilter; specTex[k].needsUpdate = true; }
    evolveMat.uniforms.tH0.value = specTex.h0; evolveMat.uniforms.tWave.value = specTex.wave;
  }
  const mk = (fs, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: FSQ, fragmentShader: fs, depthTest: false, depthWrite: false });
  const evolveMat = mk(EVOLVE_FS, { tH0: { value: null }, tWave: { value: null }, uTime: { value: 0 } });
  const passMat = mk(PASS_FS, { tA: { value: null }, tB: { value: null }, uSub: { value: 2 }, uVert: { value: 0 } });
  const FU = { tA: { value: null }, tB: { value: null }, tPrev: { value: null }, uC: { value: 0 }, uLambda: { value: sea.chop }, uFoamBias: { value: 0.58 }, uFoamGain: { value: 3 },
    uFoamDecay: { value: 0.35 }, uFoamAdd: { value: 2.5 }, uDt: { value: 1 / 60 } };
  const finalMat = mk(FINAL_FS, FU);
  const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), evolveMat); fsQuad.frustumCulled = false; fsScene.add(fsQuad);
  const run = (mat, rt) => { fsQuad.material = mat; renderer.setRenderTarget(rt); renderer.render(fsScene, fsCam); };

  // 거품 무늬 (한 번)
  const foamRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  foamRT.texture.anisotropy = aniso;
  { const m = new THREE.ShaderMaterial({ vertexShader: FSQ, fragmentShader: FOAM_FS, depthTest: false, depthWrite: false }); const prev = renderer.getRenderTarget(); run(m, foamRT); renderer.setRenderTarget(prev); m.dispose(); }

  function seaParams() {
    // tidewater AppUI: 바람에 따라 거품 기준 · 지속, 맑기에 따라 흡수 · 산란
    FU.uLambda.value = sea.chop;
    FU.uFoamBias.value = 0.5 + 0.16 * sea.whitecaps + 0.01 * THREE.MathUtils.clamp(sea.wind - 7, -5, 12);
    FU.uFoamDecay.value = 0.6 - 0.35 * sea.whitecaps;
    const k = 1 / Math.max(0.2, sea.clarity);
    // 남해 연안: 열대 기본값(0.42, 0.075, 0.035 / 0.012, 0.018, 0.024)보다 푸른 빛을 더 먹고 부유물이 많음 → 초록 · 청회색
    WU.uAbs.value.set(0.42, 0.085, 0.06).multiplyScalar(0.6 + 0.4 * k);
    WU.uScat.value.set(0.012, 0.02, 0.022).multiplyScalar(k * k);
    WU.uWind.value = sea.wind; WU.uFoamBias.value = FU.uFoamBias.value;
  }
  function setSea(p = {}) {
    if (typeof p === "string") p = { ...SEA_PRESETS[p], preset: p };
    const need = ["wind", "fetch", "swell", "windDir"].some((k) => k in p && p[k] !== sea[k]);
    Object.assign(sea, p);
    if (need) setSpectrum();
    seaParams();
  }

  // ── 해안 (구운 높이 그림) ──
  const shore = { tex: null, bounds: new THREE.Vector4(0, 0, 1, 1) };
  const WU = {
    ...U,
    tD0: { value: outs[0][0].textures[0] }, tD1: { value: outs[0][1].textures[0] }, tD2: { value: outs[0][2].textures[0] }, tD3: { value: outs[0][3].textures[0] },
    tN0: { value: outs[0][0].textures[1] }, tN1: { value: outs[0][1].textures[1] }, tN2: { value: outs[0][2].textures[1] }, tN3: { value: outs[0][3].textures[1] },
    tFoamPat: { value: foamRT.texture }, uSizes: { value: new THREE.Vector4(...CASCADE_SIZES) }, uAmp: { value: 1 }, uCam: { value: new THREE.Vector3() },
    uSky: { value: null }, uShore: { value: null }, uShoreB: { value: shore.bounds },
    uRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uHasRefl: { value: 0 },
    uSea: { value: seaLevel }, uHasShore: { value: 0 }, uSunI: { value: 3 }, uLake: { value: 0 },
    uAbs: { value: new THREE.Vector3() }, uScat: { value: new THREE.Vector3() }, uWind: { value: 6 }, uFoamBias: { value: 0.58 }, uFoamCov: { value: 1 },
    uRough: { value: 0.035 }, uSSS: { value: 1 }, uBack: { value: 0.035 }, uExpo: { value: 1 }, uShoreAmp: { value: 0.32 }, uShorePeriod: { value: 9 }, uBio: { value: 0 }, uBioR: { value: new THREE.Vector2( 60, 95 ) }, uBioHit: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -99, 0)) },
  };
  setSpectrum(); seaParams();
  const blend = { transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor };   // (알파 0 = 모서리 빛 끔 — post.js)
  const mat = new THREE.ShaderMaterial({ uniforms: WU, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS, side: THREE.DoubleSide, ...blend });
  const ocean = new THREE.Mesh(polarGrid(160, 30000), mat);
  ocean.frustumCulled = false; ocean.name = "바다"; ocean.receiveShadow = false; ocean.renderOrder = 5;
  ocean.onBeforeRender = (r, s, cam) => { WU.uCam.value.copy(cam.position); };
  const lakeMat = new THREE.ShaderMaterial({ uniforms: { ...WU, uLake: { value: 1 }, uHasShore: { value: 0 }, uHasRefl: { value: 0 } }, vertexShader: LAKE_VS, fragmentShader: OCEAN_FS, ...blend });

  function setShore(tex, x0, z0, W, H) {
    shore.tex = tex; shore.bounds.set(x0, z0, 1 / W, 1 / H);
    WU.uShore.value = tex; WU.uHasShore.value = tex ? 1 : 0;
  }
  let lastT = null;
  let mN = 0;
  function update(t) {
    if (window.__MOBILE && lastT !== null && (refl.seen < 0.03 || ((mN++) & 1))) { WU.uSky.value = env.cubeTexture(); return; }
    const dt = lastT === null ? 1 / 60 : THREE.MathUtils.clamp(t - lastT, 0, 0.1); lastT = t;
    WU.uSky.value = env.cubeTexture(); lakeMat.uniforms.uSky.value = WU.uSky.value;
    WU.uSunI.value = env.sun.intensity * (env.sun.userData.k ?? 1); lakeMat.uniforms.uSunI.value = WU.uSunI.value;
    const prev = renderer.getRenderTarget();
    evolveMat.uniforms.uTime.value = t;
    run(evolveMat, fA);
    let src = fA, dst = fB;
    for (const vert of [0, 1]) for (let s = 0; s < LOG2N; s++) {
      passMat.uniforms.tA.value = src.textures[0]; passMat.uniforms.tB.value = src.textures[1];
      passMat.uniforms.uSub.value = 2 << s; passMat.uniforms.uVert.value = vert;
      run(passMat, dst); [src, dst] = [dst, src];
    }
    const cur = outs[ping ^ 1], old = outs[ping]; ping ^= 1;
    FU.tA.value = src.textures[0]; FU.tB.value = src.textures[1]; FU.uDt.value = Math.max(dt, 1e-3);
    for (let c = 0; c < C; c++) { FU.uC.value = c; FU.tPrev.value = old[c].textures[0]; run(finalMat, cur[c]); }
    renderer.setRenderTarget(prev);
    for (let c = 0; c < C; c++) { WU["tD" + c].value = cur[c].textures[0]; WU["tN" + c].value = cur[c].textures[1]; lakeMat.uniforms["tN" + c].value = cur[c].textures[1]; }
  }
  // ── 평면 반사: 해수면에 비친 카메라로 반 해상도 장면 (물 · 물 아래는 자름). 그림자 지도는 다시 안 그림 ──
  const reflRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const reflCam = new THREE.PerspectiveCamera();
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -seaLevel - 0.05);
  // 반사는 자르는 면(셰이더 discard) 대신 '기운 근평면'으로 수면 아래를 자름 (2026-12-03 FPS 점검 — Lengyel · three Reflector 와 같은 방식):
  //   자르는 면을 쓰면 본 화면(0장) ↔ 반사(1장)를 오갈 때마다 three 가 재질마다 셰이더 프로그램을 다시 찾아(getProgram · getParameters) 한 장에 300번 넘게 · CPU 2ms 를 썼고,
  //   재질마다 반사용 셰이더를 따로 만들어 프로그램 수가 두 배였음. (본 화면에도 면 한 장을 두는 방법은 discard 때문에 GPU 가 1ms 늘어 버림)
  const _cp = new THREE.Plane(), _cv = new THREE.Vector4(), _cq = new THREE.Vector4();
  function obliqueNear(cam) {
    _cp.copy(clip).applyMatrix4(cam.matrixWorldInverse); _cv.set(_cp.normal.x, _cp.normal.y, _cp.normal.z, _cp.constant);
    const e = cam.projectionMatrix.elements;
    _cq.set((Math.sign(_cv.x) + e[8]) / e[0], (Math.sign(_cv.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _cv.multiplyScalar(2 / _cv.dot(_cq));
    e[2] = _cv.x; e[6] = _cv.y; e[10] = _cv.z + 1; e[14] = _cv.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const refl = { on: true, scale: 0.4, every: window.__MOBILE ? 3 : 2, n: 0, seen: 1, chk: 0, occ: null };
  // 바다가 화면에 실제로 보이는가: 화면 격자 광선 → 해수면과 만나는 점까지 높이 그림(occ.at — 지형 · 건물 · 다리)으로 가림을 봄 (10 프레임마다)
  const _d = new THREE.Vector3(), _o = new THREE.Vector3();
  function seaVisible(camera) {
    if (!refl.occ) return 1;
    let vis = 0, n = 0;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
      n++;
      _d.set((i + 0.5) / 7 * 2 - 1, (j + 0.5) / 5 * 2 - 1, 0.5).unproject(camera).sub(camera.position).normalize();
      if (_d.y > -0.002) continue;
      const t = (seaLevel - camera.position.y) / _d.y; if (t <= 0 || t > 6000) continue;
      let blocked = false;
      for (let k = 1; k <= 14; k++) { const tt = t * k / 14; _o.copy(camera.position).addScaledVector(_d, tt); const hh = refl.occ.at(_o.x, _o.z); if (hh > _o.y + 0.3) { blocked = true; break; } }
      if (!blocked) vis++;
    }
    return vis / n;
  }
  function renderReflection(scene, camera, w, h) {
    if (refl.chk++ % 10 === 0) refl.seen = camera.position.y < seaLevel + 1 ? 1 : seaVisible(camera);
    if (!refl.on || camera.position.y < seaLevel) { WU.uHasRefl.value = 0; return; }
    if (refl.seen < 0.06) { WU.uHasRefl.value = 0; return; }           // 바다가 (거의) 안 보이면 반사를 그리지 않음 (시작 투시도 · 마을 안)
    if (refl.every > 1 && (refl.n++ % refl.every) && WU.uHasRefl.value) return;   // 두 프레임에 한 번 (TAA 가 섞어 줌)
    const rw = Math.max(2, Math.round(w * refl.scale)), rh = Math.max(2, Math.round(h * refl.scale));
    if (reflRT.width !== rw || reflRT.height !== rh) reflRT.setSize(rw, rh);
    reflCam.copy(camera); reflCam.layers.disable(2);            // 층 2 = 반사에 안 그림 (사람 · 차 · 풀 · 작은 물건)
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const P = camera.position, T = P.clone().add(dir);
    reflCam.position.set(P.x, 2 * seaLevel - P.y, P.z);
    reflCam.up.set(up.x, -up.y, up.z);
    reflCam.lookAt(T.x, 2 * seaLevel - T.y, T.z);
    reflCam.updateMatrixWorld(true);
    if (reflCam.view && reflCam.view.enabled) reflCam.updateProjectionMatrix();
    WU.uReflMat.value.copy(bias).multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate;
    ocean.visible = false;
    obliqueNear(reflCam); renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(reflRT); renderer.render(scene, reflCam);
    renderer.shadowMap.autoUpdate = prevShadow; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(prevRT);
    ocean.visible = true;
    WU.uRefl.value = reflRT.texture; WU.uHasRefl.value = 1;
  }
  // CPU 에서 물 높이 (근사 — 해수면 + 큰 너울 없음): 걷기 · 새 · 소리에 씀
  const heightAt = () => seaLevel;
  return { ocean, lakeMat, material: mat, setShore, update, seaLevel, uniforms: WU, renderReflection, refl, sea, setSea, heightAt, presets: SEA_PRESETS };
}

// 높이 그림 (위에서 내려다본 정사영, r = 월드 y — 가장 높은 면) — 해안 거품 · 바깥 지형 잇기 · 카메라 높이에 씀
export function bakeHeight(renderer, objects, x0, x1, z0, z1, size) {
  const W = x1 - x0, H = z1 - z0;
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 4000);
  cam.up.set(0, 0, -1); cam.position.set((x0 + x1) / 2, 2000, (z0 + z1) / 2); cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2); cam.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const mat = new THREE.ShaderMaterial({
    vertexShader: "varying float vH; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: "varying float vH; void main(){ gl_FragColor = vec4( vH, 0.0, 0.0, 1.0 ); }", side: THREE.DoubleSide,
  });
  const scene = new THREE.Scene(); scene.overrideMaterial = mat;
  const parents = objects.map((o) => [o, o.parent]);
  for (const o of objects) scene.add(o);        // 잠시 옮겨 그림 (월드 변환은 그대로 — 부모가 단위 변환이라는 가정)
  const prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  renderer.setClearColor(new THREE.Color(-1000, 0, 0), 1);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  renderer.setClearColor(prevClear, prevA);
  for (const [o, p] of parents) { if (p) p.add(o); else scene.remove(o); }
  const buf = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  let h = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) h[i] = buf[i * 4];
  mat.dispose();
  return {
    rt, h, size, x0, x1, z0, z1,
    free() { h = null; this.h = null; },                      // 불러올 때만 쓰는 지도: 다 쓰면 놓아줌 (4096² = 67MB)
    // 월드 (x, z) → 높이 (없으면 -1000). v = (z1 − z)/H 가 위로 커짐 (북쪽이 위)
    at(x, z) {
      if (!h) return -1000;
      const u = (x - x0) / W * size - 0.5, v = (z1 - z) / H * size - 0.5;
      const i = Math.floor(u), j = Math.floor(v);
      if (i < 0 || j < 0 || i >= size - 1 || j >= size - 1) return -1000;
      const fu = u - i, fv = v - j, k = j * size + i;
      const a = h[k], b = h[k + 1], c = h[k + size], d = h[k + size + 1];
      if (a < -500 || b < -500 || c < -500 || d < -500) return Math.max(a, b, c, d);
      return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
    },
    max(x, z, r) {      // 반지름 r 안 가장 높은 곳 (카메라가 건물 속으로 들어가지 않게)
      let m = -1000; if (!h) return m; const st = Math.max(1, r / 3);
      for (let dx = -r; dx <= r; dx += st) for (let dz = -r; dz <= r; dz += st) { const i = Math.round((x + dx - x0) / W * size), j = Math.round((z1 - z - dz) / H * size);
        if (i >= 0 && j >= 0 && i < size && j < size) m = Math.max(m, h[j * size + i]); }
      return m;
    },
  };
}

// 밑면 높이 (2026-11-29): objects 를 아래에서 위로 구워 칸마다 가장 낮은 면의 높이 (없으면 +1000) — 브릿지 · 도킹 밑에 선 마을 공간이 옥상(난간 · 물탱크 · 옥탑)으로 뚫고 올라가지 않게
//   min(x0, z0, x1, z1) = 그 범위 안 가장 낮은 밑면 (step m 마다 표본)
export function bakeUnder(renderer, objects, x0, x1, z0, z1, size) {
  const W = x1 - x0, H = z1 - z0;
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 4000);
  cam.up.set(0, 0, 1); cam.position.set((x0 + x1) / 2, -2000, (z0 + z1) / 2); cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2); cam.updateMatrixWorld();   // 오른쪽 = +x · 화면 위 = +z (그림 아래 줄 = z0)
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const mat = new THREE.ShaderMaterial({ vertexShader: "varying float vH; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: "varying float vH; void main(){ gl_FragColor = vec4( vH, 0.0, 0.0, 1.0 ); }", side: THREE.DoubleSide });
  const scene = new THREE.Scene(); scene.overrideMaterial = mat;
  const parents = objects.map((o) => [o, o.parent]);
  for (const o of objects) scene.add(o);
  const prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  renderer.setClearColor(new THREE.Color(1000, 0, 0), 1);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  renderer.setClearColor(prevClear, prevA);
  for (const [o, p] of parents) { if (p) p.add(o); else scene.remove(o); }
  const buf = new Float32Array(size * size * 4); renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf); rt.dispose(); mat.dispose();
  const h = new Float32Array(size * size); for (let i = 0; i < size * size; i++) h[i] = buf[i * 4];
  const at = (x, z) => { const i = Math.floor((x - x0) / W * size), j = Math.floor((z - z0) / H * size); if (i < 0 || j < 0 || i >= size || j >= size) return 1000; return h[j * size + i]; };
  return { h, size, at,
    min(ax, az, bx, bz, step = 0.5) { let m = 1000; const lx = Math.min(ax, bx), hx = Math.max(ax, bx), lz = Math.min(az, bz), hz = Math.max(az, bz);
      for (let x = lx; x <= hx + 1e-6; x += step) for (let z = lz; z <= hz + 1e-6; z += step) m = Math.min(m, at(x, z)); return m; } };
}

// 해안 마스크 = 물 위로 나온 것(높이 > 해수면) 을 흐림 → r = 흐린 땅, g = 땅
export function makeShoreTexture(renderer, hm, seaLevel, size = 1024, radius = 12) {
  const tex = new THREE.DataTexture(new Float32Array(hm.size * hm.size * 4), hm.size, hm.size, THREE.RGBAFormat, THREE.FloatType);
  const src = tex.image.data;
  for (let i = 0; i < hm.size * hm.size; i++) { const l = hm.h[i] > seaLevel + 0.05 ? 1 : 0; src[i * 4] = l; src[i * 4 + 1] = l; src[i * 4 + 3] = 1; }
  tex.needsUpdate = true;
  const mk = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const A = mk(), B = mk();
  const blur = new THREE.ShaderMaterial({
    uniforms: { uSrc: { value: tex }, uDir: { value: new THREE.Vector2() }, uKeepG: { value: 1 } },
    vertexShader: FSQ,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uDir;
      void main(){ float s = 0.0, w = 0.0; for ( int i = -${radius}; i <= ${radius}; i++ ) { float x = float( i ) / ${radius.toFixed(1)}; float k = exp( -2.5 * x * x );
        s += texture2D( uSrc, vUv + uDir * float( i ) ).r * k; w += k; }
        gl_FragColor = vec4( s / w, texture2D( uSrc, vUv ).g, 0.0, 1.0 ); }`,
    depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur); q.frustumCulled = false; scene.add(q);
  blur.uniforms.uSrc.value = tex; blur.uniforms.uDir.value.set(1 / size, 0);
  renderer.setRenderTarget(A); renderer.render(scene, cam);
  blur.uniforms.uSrc.value = A.texture; blur.uniforms.uDir.value.set(0, 1 / size);
  renderer.setRenderTarget(B); renderer.render(scene, cam);
  renderer.setRenderTarget(null);
  A.dispose(); tex.dispose();
  return B.texture;
}
