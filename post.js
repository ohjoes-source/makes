// 발표 화면 — 화면 처리: HDR 장면(멀티샘플 4) → 그늘(N8AO, 반 해상도) → 해 빛줄기(깊이로 하늘만 → 해 쪽 방사 흐림) → 번짐(bloom)
//   → 합성(그늘 · 번짐 · 빛줄기 · 렌즈 반짝임 · 노출 · 톤 곡선 · 색 · 비네트 · 목탄 스케치 · 입자 · 디더) → 화면.
// 그늘 = N8AO (N8python, CC0 — dashboard/vendor/n8ao) 의 N8AOPass 를 '그늘만(renderMode 1)'으로 돌려 aoOut 에 받음. 못 쓰면 예전 SAO.
// 목탄 스케치(uSketch 0~1) = 스토리 카드 · 시작 장면용: 깊이 · 밝기 경계선 + 밝기 단계 빗금 + 종이 결, 빨강만 남김. 잉크가 번지듯 드러남(노이즈 문턱).
// 해상도 배율(scale)은 FPS 를 보고 main.js 가 바꿈 (동적 해상도).
import * as THREE from "three";

const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
let N8AOPass = null;
try { ({ N8AOPass } = await import("./vendor/n8ao/N8AO.js")); } catch (e) { console.warn("[발표] N8AO 를 못 불러와 예전 그늘(SAO)로", e); }

export function createPost(renderer) {
  const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; fsScene.add(quad);
  const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); };

  const opts = { samples: 4, bloom: 0.055, exposure: 1.0, vignette: 0.28, grain: 0.022, saturation: 1.0, contrast: 1.0, flash: 0, cloudShadow: 0, cloudDir: new THREE.Vector3(0.5, 0.8, 0.3), cloudWind: new THREE.Vector2(6, 2), ao: 0.85, aoRadius: 2.2, rays: 0.26, flare: 0.3, sketch: 0, n8ao: !!N8AOPass, taa: true, taaJitter: 0.9, taaBlend: 0.1, tone: 1, look: 1, halation: 0.6, split: 0.5, wet: 0, mist: 0, mistCol: new THREE.Color(0.6, 0.64, 0.68), mistWind: new THREE.Vector2(1.2, 0.5),
    under: 0, uwAbs: new THREE.Vector3(0.5, 0.11, 0.08), uwCol: new THREE.Color(0.01, 0.05, 0.05) };
  let W = 2, H = 2;
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const sceneRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: opts.samples, depthBuffer: true, stencilBuffer: false });
  sceneRT.texture.minFilter = THREE.LinearFilter; sceneRT.texture.generateMipmaps = false;
  sceneRT.depthTexture = new THREE.DepthTexture(2, 2, THREE.FloatType);

  // ── 시간 누적 안티앨리어싱 (TAA): 매 프레임 카메라를 화소 안에서 흔들고(Halton 2·3, 8 위상) 지난 화면을 깊이로 되짚어 섞음.
  //    tidewater(TemporalUpscale · three TAAUNode)와 같은 생각 — 3×3 이웃 YCoCg 분산으로 지난 색을 잘라 잔상을 막고, 톤 압축한 색으로 섞음(Karis).
  const hist = [rt(2, 2), rt(2, 2)]; let hping = 0, hvalid = false, jidx = 0;
  const prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4(), invVP = new THREE.Matrix4(), lastPos = new THREE.Vector3(), lastQ = new THREE.Quaternion();
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const taaMat = new THREE.ShaderMaterial({
    uniforms: { tCur: { value: null }, tHist: { value: null }, tDepth: { value: null }, uInvVP: { value: invVP }, uPrevVP: { value: prevVP }, uRes: { value: new THREE.Vector2() },
      uReset: { value: 1 }, uBlend: { value: 0.1 }, uNoClip: { value: 0 }, tGI: { value: null }, uGI: { value: 0 }, tEdge: { value: null }, uEdge: { value: new THREE.Vector3() }, uEdgeCol: { value: new THREE.Color() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tCur, tHist, tDepth, tGI, tEdge; uniform mat4 uInvVP, uPrevVP; uniform vec2 uRes; uniform float uReset, uBlend, uNoClip, uGI; uniform vec3 uEdge, uEdgeCol;
      vec3 cur3( vec2 uv ) { vec3 c = texture2D( tCur, uv ).rgb; if ( uGI > 0.0 ) c += texture2D( tGI, uv ).rgb;   // 빛 튐(SSGI)을 더한 지금 색 — TAA 가 그 잡티도 같이 고름
        if ( uEdge.x + uEdge.y > 0.0 ) { vec2 ed = texture2D( tEdge, uv ).rg;   // 모서리 빛 · 안쪽 모서리 그늘 — 장면 판 알파 0 = 끈 재질 (땅 · 나무 · 풀 · 유리 · 물 · 차선 칠 — env.js noEdge)
          ed *= smoothstep( 0.35, 0.9, texture2D( tCur, uv ).a );
          c = c * ( 1.0 + uEdge.x * ed.r ) * ( 1.0 - uEdge.y * ed.g ) + ed.r * uEdge.z * uEdgeCol; }
        return c; }
      vec3 yc( vec3 c ) { return vec3( c.r * 0.25 + c.g * 0.5 + c.b * 0.25, c.r * 0.5 - c.b * 0.5, -c.r * 0.25 + c.g * 0.5 - c.b * 0.25 ); }
      vec3 rgb( vec3 c ) { return vec3( c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z ); }
      float mx( vec3 c ) { return max( c.r, max( c.g, c.b ) ); }
      vec3 tm( vec3 c ) { return c / ( 1.0 + mx( c ) ); }
      vec3 itm( vec3 c ) { return c / max( 1.0 - mx( c ), 1e-4 ); }
      // 이력 표본: Catmull-Rom 5탭 (흐려지지 않게)
      vec3 histCR( vec2 uv ) {
        vec2 sp = uv * uRes, tp = floor( sp - 0.5 ) + 0.5, f = sp - tp;
        vec2 w0 = f * ( -0.5 + f * ( 1.0 - 0.5 * f ) ), w1 = 1.0 + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) ), w3 = f * f * ( -0.5 + 0.5 * f );
        vec2 w12 = w1 + w2, t0 = ( tp - 1.0 ) / uRes, t3 = ( tp + 2.0 ) / uRes, t12 = ( tp + w2 / w12 ) / uRes;
        vec3 r = texture2D( tHist, vec2( t12.x, t0.y ) ).rgb * w12.x * w0.y + texture2D( tHist, vec2( t0.x, t12.y ) ).rgb * w0.x * w12.y
               + texture2D( tHist, t12 ).rgb * w12.x * w12.y + texture2D( tHist, vec2( t3.x, t12.y ) ).rgb * w3.x * w12.y + texture2D( tHist, vec2( t12.x, t3.y ) ).rgb * w12.x * w3.y;
        float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
        return max( r / ws, vec3( 0.0 ) );
      }
      void main() {
        vec2 px = 1.0 / uRes;
        vec3 cur = cur3( vUv );
        vec3 m1 = vec3( 0.0 ), m2 = vec3( 0.0 ); float dMin = 1.0;
        for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {
          vec2 o = vec2( float( i ), float( j ) ) * px;
          vec3 y = yc( tm( cur3( vUv + o ) ) ); m1 += y; m2 += y * y;
          dMin = min( dMin, texture2D( tDepth, vUv + o ).x );
        }
        m1 /= 9.0; vec3 sig = sqrt( max( m2 / 9.0 - m1 * m1, 0.0 ) );
        vec4 wp = uInvVP * vec4( vUv * 2.0 - 1.0, dMin * 2.0 - 1.0, 1.0 ); wp /= wp.w;
        vec4 pc = uPrevVP * wp; vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
        if ( uReset > 0.5 || pc.w <= 0.0 || puv.x < 0.0 || puv.y < 0.0 || puv.x > 1.0 || puv.y > 1.0 ) { gl_FragColor = vec4( cur, 1.0 ); return; }
        vec3 h = yc( tm( histCR( puv ) ) );
        float vel = length( ( puv - vUv ) * uRes );
        float g = mix( 1.25, 0.85, clamp( vel / 6.0, 0.0, 1.0 ) );
        if ( uNoClip < 0.5 ) h = clamp( h, m1 - g * sig, m1 + g * sig );        // 사진 렌더(멈춘 장면을 여러 번 더함)에서는 자르지 않음
        float b = mix( uBlend, 0.25, clamp( vel / 24.0, 0.0, 1.0 ) );
        vec3 r = mix( rgb( h ), tm( cur ), b );
        gl_FragColor = vec4( itm( r ), 1.0 );
      }`,
  });
  // ── 빛 튐 (화면 공간 간접광 SSGI · 2026-11-27): 화소마다 반구로 6 줄기 × 5 걸음 깊이를 따라가 가까운 면에 맞으면 그 면의 밝기(지금 장면 색)를 모음
  //    → 이 화소 색에서 짐작한 반사율을 곱해 TAA 앞에서 더함 (TAA · 사진 누적이 잡티를 고름). 화면에 보이는 것만 빛을 줌 · 하늘 · 바다 · 260m 밖 빼고.
  //    참고 (코드는 안 가져옴): three.js SSGINode(WebGPU) · realism-effects SSGI · luma.gl SSGI · ReShade RTGI 의 '화면 색 = 반사율 짐작' 생각.
  const giRT = rt(2, 2);
  const giMat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null }, tDepth: { value: null }, uInvVP: { value: invVP }, uVP: { value: curVP }, uCam: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() },
      uFrame: { value: 0 }, uSeaY: { value: -2.25 }, uK: { value: 0.6 }, uHot: { value: 3.0 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tScene, tDepth; uniform mat4 uInvVP, uVP; uniform vec3 uCam; uniform vec2 uRes; uniform float uFrame, uSeaY, uK, uHot;
      vec3 wp( vec2 uv, float d ) { vec4 p = uInvVP * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
      float hh( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float lm( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
      void main() {
        float d = texture2D( tDepth, vUv ).x; if ( d >= 0.99999 ) { gl_FragColor = vec4( 0.0 ); return; }
        vec3 P = wp( vUv, d ); float dist = length( P - uCam );
        if ( P.y < uSeaY + 0.25 || dist > 260.0 ) { gl_FragColor = vec4( 0.0 ); return; }
        vec2 px = 2.0 / uRes;
        vec2 ux = vec2( px.x, 0.0 ), uy = vec2( 0.0, px.y );
        vec3 a1 = wp( vUv + ux, texture2D( tDepth, vUv + ux ).x ) - P, a0 = P - wp( vUv - ux, texture2D( tDepth, vUv - ux ).x );
        vec3 b1 = wp( vUv + uy, texture2D( tDepth, vUv + uy ).x ) - P, b0 = P - wp( vUv - uy, texture2D( tDepth, vUv - uy ).x );
        vec3 N = normalize( cross( length( a1 ) < length( a0 ) ? a1 : a0, length( b1 ) < length( b0 ) ? b1 : b0 ) );
        if ( dot( N, uCam - P ) < 0.0 ) N = -N;
        float R = clamp( dist * 0.22, 3.0, 18.0 );                                 // 줄기 길이 (멀수록 길게)
        vec3 T = normalize( abs( N.y ) < 0.95 ? cross( N, vec3( 0.0, 1.0, 0.0 ) ) : cross( N, vec3( 1.0, 0.0, 0.0 ) ) ), B = cross( N, T );
        float r1 = hh( gl_FragCoord.xy + uFrame * 1.37 ), r2 = hh( gl_FragCoord.yx + 17.0 + uFrame * 2.11 );
        vec3 acc = vec3( 0.0 );
        for ( int i = 0; i < 6; i++ ) {
          float u1 = fract( r1 + float( i ) * 0.618034 ), u2 = fract( r2 + float( i ) * 0.381966 ), rr = sqrt( u1 ), ph = 6.2831853 * u2;
          vec3 dir = T * ( rr * cos( ph ) ) + B * ( rr * sin( ph ) ) + N * sqrt( max( 0.0, 1.0 - u1 ) );       // 코사인 무게 반구
          for ( int j = 1; j <= 7; j++ ) {
            float f = ( float( j ) - fract( r1 * 7.13 + float( i ) * 0.31 ) ) / 7.0, tt = R * f * f + 0.12;
            vec3 Q = P + dir * tt + N * 0.06; vec4 c = uVP * vec4( Q, 1.0 ); if ( c.w <= 0.0 ) break;
            vec2 uv = c.xy / c.w * 0.5 + 0.5; if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) break;
            float sd = texture2D( tDepth, uv ).x; if ( sd >= 0.99999 ) continue;
            float gap = length( Q - uCam ) - length( wp( uv, sd ) - uCam );
            if ( gap > 0.04 ) { if ( gap < max( 1.0, tt * 0.6 ) ) acc += min( texture2D( tScene, uv ).rgb, vec3( uHot ) ); break; }
          }
        }
        vec3 self = texture2D( tScene, vUv ).rgb; float L = lm( self );
        vec3 alb = mix( vec3( L ), self, 0.65 ) / max( L, 1e-3 ) * clamp( 0.18 + 1.6 * L, 0.18, 0.75 );   // 반사율 짐작: 이 화소 색의 빛깔 × 밝기에 따라 0.18 ~ 0.75
        gl_FragColor = vec4( acc / 6.0 * alb * uK * smoothstep( 260.0, 180.0, dist ), 1.0 );
      }`,
  });
  let giFrame = 0;
  // ── 모서리 빛 (2026-11-28 사용자 참고 릴스 — 모서리마다 빛이 맺히고 안쪽 모서리가 그늘진 '렌더 같은' 건물):
  //    깊이만으로 화면 공간 곡률 — 1/z 는 평면 위에서 화면 좌표에 정확히 선형이라, 가운데 1/z 가 양옆 평균보다 크면 볼록 모서리(카메라 쪽으로 튀어나옴) · 작으면 오목.
  //    살펴보는 거리 = 모서리 둥글기 5cm 를 화소로 (1 ~ 5 화소, 가까울수록 넓고 부드럽게) · 깊이가 크게 끊기는 곳(실루엣)은 빼고 · 하늘 · 바다 · 700m 밖 빼고.
  //    결과(R = 볼록 · G = 오목)를 TAA 앞 색에 곱하고 더함 → TAA 가 흔들림까지 고름. Blender Cavity · 화면 공간 곡률(curvature) 셰이더와 같은 생각 (코드는 새로 씀).
  const edgeRT = rt(2, 2, { type: THREE.UnsignedByteType });
  const dbgMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; void main(){ vec2 e = texture2D( tSrc, vUv ).rg; gl_FragColor = vec4( e.r, e.g, 0.0, 1.0 ); }` });
  const edgeMat = new THREE.ShaderMaterial({
    uniforms: { tDepth: { value: null }, uInvVP: { value: invVP }, uCam: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uPx: { value: 0.001 }, uSeaY: { value: -2.25 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform vec2 uRes, uNF; uniform float uPx, uSeaY;
      float iz( vec2 uv ) { float d = texture2D( tDepth, uv ).x; return ( uNF.y - d * ( uNF.y - uNF.x ) ) / ( uNF.x * uNF.y ); }   // 1/z (보는 축 거리)
      void main() {
        float d = texture2D( tDepth, vUv ).x; if ( d >= 0.99999 ) { gl_FragColor = vec4( 0.0 ); return; }
        vec4 w = uInvVP * vec4( vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); vec3 P = w.xyz / w.w; float dist = distance( P, uCam );
        if ( dist > 700.0 || P.y < uSeaY + 0.35 ) { gl_FragColor = vec4( 0.0 ); return; }
        float zc = 1.0 / iz( vUv ), foot = zc * uPx, rp = clamp( 0.07 / foot, 1.0, 6.0 ), rel = rp * uPx;   // rel = 살펴보는 폭 ÷ 거리
        vec2 bd = min( vUv, 1.0 - vUv ) * uRes; if ( min( bd.x, bd.y ) < rp + 1.0 ) { gl_FragColor = vec4( 0.0 ); return; }   // 화면 가장자리 (이웃이 화면 밖)
        vec2 ox = vec2( rp / uRes.x, 0.0 ), oy = vec2( 0.0, rp / uRes.y );
        float a = zc * iz( vUv + ox ), b = zc * iz( vUv - ox ), c = zc * iz( vUv + oy ), e = zc * iz( vUv - oy );   // 1 이면 같은 거리
        float jx = max( abs( 1.0 - a ), abs( 1.0 - b ) ), jy = max( abs( 1.0 - c ), abs( 1.0 - e ) );
        float kx = ( 1.0 - 0.5 * ( a + b ) ) / rel * ( 1.0 - step( rel * 7.0, jx ) ), ky = ( 1.0 - 0.5 * ( c + e ) ) / rel * ( 1.0 - step( rel * 7.0, jy ) );
        float k = kx + ky;                                            // + 볼록 · − 오목 (≈ 양옆이 가운데보다 뒤로 물러난 거리 ÷ 살펴보는 폭)
        float fade = 1.0 - smoothstep( 260.0, 700.0, dist );
        gl_FragColor = vec4( smoothstep( 0.2, 0.75, k ) * fade, smoothstep( 0.2, 0.75, -k ) * fade, 0.0, 1.0 );   // (0.2 아래 = 땅 격자 주름 · 곡면 조각)
      }`,
  });
  // ── 그늘: N8AO (그늘만 → aoOut) ──
  const aoOut = rt(2, 2, { type: THREE.UnsignedByteType });
  let n8 = null, n8cam = null;
  function n8ao(scene, camera) {
    if (!n8 || n8cam !== camera) {
      try {
        n8?.dispose?.();
        n8 = new N8AOPass(scene, camera, W, H); n8cam = camera;
        n8.beautyRenderTarget.dispose(); n8.beautyRenderTarget = sceneRT;
        n8.autoDetectTransparency = false;
        Object.assign(n8.configuration, { autoRenderBeauty: false, transparencyAware: false, halfRes: true, screenSpaceRadius: false, aoRadius: opts.aoRadius, distanceFalloff: 1.0,
          intensity: 2.4, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 12, renderMode: 1, gammaCorrection: false, accumulate: false, color: new THREE.Color(0, 0, 0) });
        n8.setSize(W, H);
      } catch (e) { console.warn("[발표] N8AO 시작 실패 — 예전 그늘(SAO)로", e); n8 = null; opts.n8ao = false; return false; }
    }
    n8.configuration.aoRadius = opts.aoRadius * 1.15 * (1 - 0.6 * (opts.aoIn || 0));   // (동 안: 짧게 — 방 모서리 · 가구 밑 맞닿는 그늘)
    n8.render(renderer, aoOut, null);
    return true;
  }
  // ── 예전 그늘 (SAO 생각 — 깊이만으로, 반 해상도 · 12점 · 깊이 따라 흐림) — N8AO 를 못 쓸 때 ──
  const aoA = rt(2, 2), aoB = aoA.clone();
  const aoMat = new THREE.ShaderMaterial({
    uniforms: { tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() },
      uRadius: { value: 2.2 }, uStrength: { value: 1.0 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uPInv, uP; uniform vec2 uRes; uniform float uRadius, uStrength;
      vec3 vpos( vec2 uv ){ float d = texture2D( tDepth, uv ).x; vec4 v = uPInv * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }
      float ign( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
      void main(){
        float d = texture2D( tDepth, vUv ).x;
        if ( d >= 0.999999 ) { gl_FragColor = vec4( 1.0, 1e4, 0.0, 1.0 ); return; }
        vec3 P = vpos( vUv );
        vec2 px = 1.0 / uRes;
        vec3 pr = vpos( vUv + vec2( px.x, 0.0 ) ), pl = vpos( vUv - vec2( px.x, 0.0 ) ), pu = vpos( vUv + vec2( 0.0, px.y ) ), pd = vpos( vUv - vec2( 0.0, px.y ) );
        vec3 dx = abs( pr.z - P.z ) < abs( P.z - pl.z ) ? pr - P : P - pl;
        vec3 dy = abs( pu.z - P.z ) < abs( P.z - pd.z ) ? pu - P : P - pd;
        vec3 N = normalize( cross( dx, dy ) );
        float rad = uRadius * ( 1.0 + 0.006 * -P.z );
        float rPix = min( rad * uP[1][1] / -P.z * 0.5 * uRes.y, 80.0 );
        float a0 = ign( gl_FragCoord.xy ) * 6.2831853, occ = 0.0;
        for ( int i = 0; i < 12; i++ ) {
          float t = ( float( i ) + 0.6 ) / 12.0, ang = a0 + float( i ) * 2.3999632;
          vec3 S = vpos( vUv + vec2( cos( ang ), sin( ang ) ) * t * rPix * px );
          vec3 v = S - P; float vv = dot( v, v ), vn = dot( v, N );
          occ += max( 0.0, vn - 0.015 * -P.z * 0.05 - 0.02 ) / ( vv + 0.05 * rad * rad ) * max( 0.0, 1.0 - vv / ( rad * rad * 1.6 ) );
        }
        float ao = clamp( 1.0 - occ * uStrength * rad * 0.42, 0.0, 1.0 );
        ao = mix( ao, 1.0, smoothstep( 200.0, 480.0, -P.z ) );
        gl_FragColor = vec4( ao, -P.z, 0.0, 1.0 );
      }`,
  });
  const aoBlur = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
      void main(){ vec2 c = texture2D( tSrc, vUv ).xy; float s = c.x, w = 1.0;
        for ( int i = -4; i <= 4; i++ ) { if ( i == 0 ) continue; vec2 q = texture2D( tSrc, vUv + uDir * float( i ) ).xy;
          float k = exp( -float( i * i ) / 10.0 ) * ( 1.0 / ( 1.0 + abs( q.y - c.y ) / ( 0.02 * c.y + 0.05 ) * 4.0 ) ); s += q.x * k; w += k; }
        gl_FragColor = vec4( s / w, c.y, 0.0, 1.0 ); }`,
  });

  // ── 해 빛줄기: 하늘(깊이 = 끝)만 해 둘레 밝기 → 해 쪽으로 방사 흐림 두 번 (¼ 해상도) ──
  const grA = rt(2, 2), grB = rt(2, 2);
  const grMask = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: sceneRT.texture }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tScene, tDepth; uniform vec2 uSun; uniform float uAspect;
      void main(){
        if ( texture2D( tDepth, vUv ).x < 0.99999 ) { gl_FragColor = vec4( 0.0 ); return; }
        float l = min( dot( texture2D( tScene, vUv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 30.0 );
        vec2 q = vUv - uSun; q.x *= uAspect; float r = length( q );
        gl_FragColor = vec4( vec3( l * ( exp( -r * r * 40.0 ) + 0.05 * exp( -r * 7.0 ) ) ), 1.0 );
      }`,
  });
  const grBlur = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uLen: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uSun; uniform float uLen;
      float ign( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
      void main(){
        vec2 d = ( uSun - vUv ) * uLen / 28.0, uv = vUv + d * ign( gl_FragCoord.xy );
        vec3 acc = vec3( 0.0 ); float w = 1.0, s = 0.0;
        for ( int i = 0; i < 28; i++ ) { acc += texture2D( tSrc, uv ).rgb * w; s += w; w *= 0.955; uv += d; }
        gl_FragColor = vec4( acc / s, 1.0 );
      }`,
  });

  // ── 번짐 ──
  const LV = 6, down = [];
  for (let i = 0; i < LV; i++) down.push(rt(2, 2));
  const pre = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
      vec3 s( vec2 o ){ return texture2D( tSrc, vUv + o * uTexel ).rgb; }
      void main(){
        // 13탭 내림 (Jimenez 2014) + 아주 밝은 점 누름 (반딧불 깜빡임 방지)
        vec3 a = s( vec2( -2, -2 ) ), b = s( vec2( 0, -2 ) ), c = s( vec2( 2, -2 ) ), d = s( vec2( -1, -1 ) ), e = s( vec2( 1, -1 ) ), f = s( vec2( -2, 0 ) ),
             g = s( vec2( 0, 0 ) ), h = s( vec2( 2, 0 ) ), i = s( vec2( -1, 1 ) ), j = s( vec2( 1, 1 ) ), k = s( vec2( -2, 2 ) ), l = s( vec2( 0, 2 ) ), m = s( vec2( 2, 2 ) );
        vec3 col = ( d + e + i + j ) * 0.125 + ( a + b + f + g ) * 0.03125 + ( b + c + g + h ) * 0.03125 + ( f + g + k + l ) * 0.03125 + ( g + h + l + m ) * 0.03125;
        float lum = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
        col *= 1.0 / ( 1.0 + lum * 0.08 );
        gl_FragColor = vec4( min( col, vec3( 60.0 ) ), 1.0 );
      }`,
  });
  const up = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uR: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    blending: THREE.AdditiveBlending, transparent: true,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uR;
      void main(){ vec2 t = uTexel * uR; vec3 c = texture2D( tSrc, vUv ).rgb * 4.0;
        c += ( texture2D( tSrc, vUv + vec2( -t.x, 0 ) ).rgb + texture2D( tSrc, vUv + vec2( t.x, 0 ) ).rgb + texture2D( tSrc, vUv + vec2( 0, -t.y ) ).rgb + texture2D( tSrc, vUv + vec2( 0, t.y ) ).rgb ) * 2.0;
        c += texture2D( tSrc, vUv + vec2( -t.x, -t.y ) ).rgb + texture2D( tSrc, vUv + vec2( t.x, -t.y ) ).rgb + texture2D( tSrc, vUv + vec2( -t.x, t.y ) ).rgb + texture2D( tSrc, vUv + t ).rgb;
        gl_FragColor = vec4( c / 16.0, 1.0 ); }`,
  });

  // ── 눈 적응 (자동 노출, 2026-11-29 26차 — 동 내부 체험): 장면 밝기(로그 평균, 가운데를 더 무겁게)를 32×18 → 1 칸으로 모아
  //   1×1 두 장을 오가며 천천히 따라감 (어두워질 때 ≈ 2초 · 밝아질 때 ≈ 0.5초). 밖(맑은 날)에서 맞춘 노출이 기준 — 밝게만 올림(최대 uAEMax, 기본 +1.6 EV),
  //   그래서 바깥 장면은 그대로이고 어두운 실내 · 처마 밑 · 브릿지 밑에 들어가면 눈이 적응하듯 밝아짐. opts.ae = 0 이면 끔.
  const aeLum = rt(32, 18), aeAvg = rt(1, 1), aeAdapt = [rt(1, 1), rt(1, 1)], aeRef = [rt(1, 1), rt(1, 1)]; let aeP = 0, aeT = null, aeValid = false;
  const aeLumMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc;
      void main(){ float s = 0.0; for ( int j = 0; j < 3; j++ ) for ( int i = 0; i < 3; i++ ) {
          vec3 c = texture2D( tSrc, vUv + ( vec2( float( i ), float( j ) ) - 1.0 ) * vec2( 1.0 / 96.0, 1.0 / 54.0 ) ).rgb;
          s += log( max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ) ); }
        vec2 q = ( vUv - 0.5 ) * vec2( 1.6, 1.0 ); float w = exp( -dot( q, q ) * 3.0 ) + 0.15;   // 가운데 무겁게 (보는 곳)
        gl_FragColor = vec4( s / 9.0 * w, w, 0.0, 1.0 ); }` });
  const aeAvgMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: aeLum.texture } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tSrc;
      void main(){ vec2 a = vec2( 0.0 ); for ( int j = 0; j < 18; j++ ) for ( int i = 0; i < 32; i++ ) a += texture2D( tSrc, ( vec2( float( i ), float( j ) ) + 0.5 ) / vec2( 32.0, 18.0 ) ).rg;
        gl_FragColor = vec4( exp( a.x / max( a.y, 1e-4 ) ), 0.0, 0.0, 1.0 ); }` });
  // 1×1 따라가기: 눈(지금 밝기를 따라감 — 밝아질 때 빨리 · 어두워질 때 천천히) · 기준(밖에 있을 때만 따라가고 안에 들어가면 멈춤)
  const aeAdaptMat = new THREE.ShaderMaterial({ uniforms: { tCur: { value: null }, tPrev: { value: null }, uDt: { value: 0.016 }, uReset: { value: 1 }, uUp: { value: 2.2 }, uDown: { value: 0.55 }, uHold: { value: 0 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tCur, tPrev; uniform float uDt, uReset, uUp, uDown, uHold;
      void main(){ float c = texture2D( tCur, vec2( 0.5 ) ).r, p = texture2D( tPrev, vec2( 0.5 ) ).r;
        float k = uReset > 0.5 ? 1.0 : uHold > 0.5 ? 0.0 : 1.0 - exp( -uDt * ( c > p ? uUp : uDown ) );
        gl_FragColor = vec4( mix( p, c, k ), 0.0, 0.0, 1.0 ); }` });
  function autoExposure(src, t, hold) {
    const dt = aeT == null ? 0.016 : Math.min(0.25, Math.max(0, t - aeT)); aeT = t;
    aeLumMat.uniforms.tSrc.value = src; draw(aeLumMat, aeLum); draw(aeAvgMat, aeAvg);
    const u = aeAdaptMat.uniforms; u.uDt.value = dt; u.uReset.value = aeValid ? 0 : 1;
    u.tCur.value = aeAvg.texture; u.tPrev.value = aeAdapt[aeP ^ 1].texture; u.uUp.value = 2.2; u.uDown.value = 0.55; u.uHold.value = 0; draw(aeAdaptMat, aeAdapt[aeP]);
    u.tCur.value = aeAdapt[aeP].texture; u.tPrev.value = aeRef[aeP ^ 1].texture; u.uUp.value = 0.8; u.uDown.value = 0.8; u.uHold.value = hold ? 1 : 0; draw(aeAdaptMat, aeRef[aeP]);
    comp.uniforms.tAE.value = aeAdapt[aeP].texture; comp.uniforms.tAERef.value = aeRef[aeP].texture; aeP ^= 1; aeValid = true;
  }
  // ── 화이트 밸런스 (2026-11-30 30차 — 동 안): 사진기의 자동 화이트 밸런스처럼, 장면 평균 빛깔(회색 세계 — 검정 · 날아간 밝은 곳은 덜 셈)을
  //   32×18 → 1 칸으로 모아 천천히 따라가고, 합성에서 그 빛깔을 회색 쪽으로 일부(opts.awb) 되돌림 — 실내가 세피아 · 주황으로 뜨던 것 (밖 = 0)
  const awbCol = rt(32, 18), awbAvg = rt(1, 1), awbAd = [rt(1, 1), rt(1, 1)]; let awbP = 0, awbValid = false;
  const awbColMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tSrc;
      void main(){ vec4 a = vec4( 0.0 ); for ( int j = 0; j < 3; j++ ) for ( int i = 0; i < 3; i++ ) {
          vec3 c = texture2D( tSrc, vUv + ( vec2( float( i ), float( j ) ) - 1.0 ) * vec2( 1.0 / 96.0, 1.0 / 54.0 ) ).rgb;
          float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), mx = max( c.r, max( c.g, c.b ) ), sat = ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-4 );
          float w = smoothstep( 0.003, 0.03, l ) * ( 1.0 - smoothstep( 1.2, 4.0, l ) ) * ( 1.0 - smoothstep( 0.12, 0.38, sat ) );
          a += vec4( c / max( l, 1e-4 ) * w, w ); }                                        // (회색에 가까운 곳(흰 벽 · 천장 · 콘크리트)만 — 마루 · 벽돌처럼 제 빛깔이 있는 면은 안 셈 · 밝기로 나눈 빛깔만)
        vec2 q = ( vUv - 0.5 ) * vec2( 1.6, 1.0 ); float w = exp( -dot( q, q ) * 2.0 ) + 0.3;
        gl_FragColor = a * w; }` });
  const awbAvgMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: awbCol.texture } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tSrc;
      void main(){ vec4 a = vec4( 0.0 ); for ( int j = 0; j < 18; j++ ) for ( int i = 0; i < 32; i++ ) a += texture2D( tSrc, ( vec2( float( i ), float( j ) ) + 0.5 ) / vec2( 32.0, 18.0 ) );
        vec3 c = a.a > 1e-3 ? a.rgb / a.a : vec3( 1.0 ); c /= max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 );
        gl_FragColor = vec4( c, 1.0 ); }` });
  const awbAdMat = new THREE.ShaderMaterial({ uniforms: { tCur: { value: null }, tPrev: { value: null }, uK: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`uniform sampler2D tCur, tPrev; uniform float uK;
      void main(){ gl_FragColor = vec4( mix( texture2D( tPrev, vec2( 0.5 ) ).rgb, texture2D( tCur, vec2( 0.5 ) ).rgb, uK ), 1.0 ); }` });
  function whiteBalance(src, dt) {
    awbColMat.uniforms.tSrc.value = src; draw(awbColMat, awbCol); draw(awbAvgMat, awbAvg);
    const u = awbAdMat.uniforms; u.tCur.value = awbAvg.texture; u.tPrev.value = awbAd[awbP ^ 1].texture; u.uK.value = awbValid ? 1 - Math.exp(-dt * 1.3) : 1; draw(awbAdMat, awbAd[awbP]);
    comp.uniforms.tAWB.value = awbAd[awbP].texture; awbP ^= 1; awbValid = true;
  }
  // ── 합성 ──
  const comp = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: sceneRT.texture }, tBloom: { value: down[0].texture }, uBloom: { value: opts.bloom }, uExposure: { value: opts.exposure }, tAE: { value: null }, tAERef: { value: null }, uAE: { value: 0 }, uAEMin: { value: 1 }, uAEOut: { value: 0 }, tAWB: { value: null }, uAWB: { value: 0 }, uAEMax: { value: 3.0 }, uAEPow: { value: 0.75 },
      uVignette: { value: opts.vignette }, uGrain: { value: opts.grain }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uSat: { value: 1 }, uCon: { value: 1 }, uTone: { value: 1 }, uLook: { value: 1 }, uHal: { value: 0.6 }, uSplit: { value: 0.5 }, uWet: { value: 0 }, uMist: { value: 0 }, uMistCol: { value: new THREE.Color() }, uMistW: { value: new THREE.Vector2() }, uSharp: { value: 0 }, uSSR: { value: 0 }, uVPm: { value: new THREE.Matrix4() }, uFlash: { value: 0 }, uCloudK: { value: 0 }, uCloudSun: { value: new THREE.Vector3(0, 1, 0) }, uCloudW: { value: new THREE.Vector2() }, uCamPos: { value: new THREE.Vector3() },
      tAO: { value: aoA.texture }, uAO: { value: opts.ao }, tDepth: { value: null }, tRays: { value: grA.texture }, uRays: { value: 0 }, uFlare: { value: 0 },
      uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunCol: { value: new THREE.Color(1, 0.8, 0.6) }, uNF: { value: new THREE.Vector2(1, 1000) },
      uSketch: { value: 0 }, uSketchT: { value: 0 }, uUnder: { value: 0 }, uUWAbs: { value: opts.uwAbs }, uUWCol: { value: opts.uwCol }, uInvVP: { value: new THREE.Matrix4() }, uSeaY: { value: -2.25 }, uDrops: { value: 0 }, uBW: { value: 0 }, uToon: { value: 0 }, uCutHaze: { value: new THREE.Vector4(0, 0, 2, 16) }, uCutDir: { value: new THREE.Vector3(0, 0, -1) }, uCutHazeCol: { value: new THREE.Color(0.7, 0.75, 0.8) } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tScene, tBloom, tAO, tDepth, tRays;
      uniform sampler2D tAE, tAERef; uniform float uAE, uAEMax, uAEPow, uAEMin, uAEOut; uniform sampler2D tAWB; uniform float uAWB;
      uniform float uToon;
      uniform float uSat, uCon, uFlash, uCloudK, uSharp, uTone, uLook, uHal, uSplit, uWet, uMist; uniform vec4 uCutHaze; uniform vec3 uCutDir, uCutHazeCol; uniform vec3 uMistCol; uniform vec2 uMistW; uniform vec3 uCloudSun, uCamPos; uniform vec2 uCloudW; uniform float uBloom, uExposure, uVignette, uGrain, uTime, uAO, uRays, uFlare, uSketch, uSketchT, uUnder, uSeaY, uDrops; uniform vec2 uRes, uSun, uNF; uniform vec3 uSunCol, uUWAbs, uUWCol; uniform mat4 uInvVP, uVPm; uniform float uSSR, uBW;
      vec3 wpos( vec2 uv ) { float dz = texture2D( tDepth, uv ).x; vec4 w = uInvVP * vec4( uv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0 ); return w.xyz / w.w; }
      vec3 acesFit( vec3 v ) {   // Narkowicz ACES 근사 + 살짝 넓은 어깨
        v *= 0.6; return clamp( ( v * ( 2.51 * v + 0.03 ) ) / ( v * ( 2.43 * v + 0.59 ) + 0.14 ), 0.0, 1.0 ); }
      // AgX (three.js r170 tonemapping_pars_fragment — MIT) + 가벼운 'punchy' 모양(Blender AgX Look 생각: 로그 공간에서 거듭제곱 · 채도) — 밝은 곳이 사진처럼 하얗게 날아가고 색이 비틀리지 않음
      vec3 agxContrast( vec3 x ) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
      vec3 agx( vec3 color ) {
        const mat3 S2R = mat3( vec3( 0.6274, 0.0691, 0.0164 ), vec3( 0.3293, 0.9195, 0.0880 ), vec3( 0.0433, 0.0113, 0.8956 ) );
        const mat3 R2S = mat3( vec3( 1.6605, -0.1246, -0.0182 ), vec3( -0.5876, 1.1329, -0.1006 ), vec3( -0.0728, -0.0083, 1.1187 ) );
        const mat3 INS = mat3( vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ), vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ), vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 ) );
        const mat3 OUTS = mat3( vec3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826 ), vec3( -0.11060664309660323, 1.157823702216272, -0.11060664309660294 ), vec3( -0.016493938717834573, -0.016493938717834257, 1.2519364065950405 ) );
        color = INS * ( S2R * color ); color = max( color, 1e-10 );
        color = clamp( ( log2( color ) + 12.47393 ) / ( 4.026069 + 12.47393 ), 0.0, 1.0 );
        color = agxContrast( color );
        { float lw = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); vec3 v = pow( max( color, 0.0 ), vec3( mix( 1.0, 1.32, uLook ) ) ); float lv = dot( v, vec3( 0.2126, 0.7152, 0.0722 ) ); color = lv + mix( 1.0, 1.3, uLook ) * ( v - lv ); }
        color = OUTS * color; color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) ); color = R2S * color;
        return clamp( color, 0.0, 1.0 ); }
      vec3 tonemap( vec3 c ) { return uTone > 0.5 ? agx( c * 1.45 ) : acesFit( c ); }
      vec3 toSRGB( vec3 c ) { return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 4; i++ ) { s += a * vnoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
      float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
      float ldep( vec2 uv ) { float d = texture2D( tDepth, uv ).x; return log( uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ) ); }
      float hatch( float u, float period, float width ) { float f = abs( fract( u / period ) - 0.5 ) * period; return 1.0 - smoothstep( width * 0.5, width * 0.5 + 0.9, f ); }
      vec3 grade( vec2 uv ) {                                         // 빛줄기 · 번짐 없이 톤만 (스케치 경계선용)
        vec3 c = texture2D( tScene, uv ).rgb * uExposure; return tonemap( c ); }
      // 물 밖으로 나온 뒤 렌즈의 물방울 (tidewater LensDroplets 생각): 칸마다 방울 하나 — 볼록 렌즈처럼 뒤집어 비추고 천천히 흘러내림
      vec2 drops( vec2 uv, out float rim ) {
        rim = 0.0; if ( uDrops < 0.01 ) return vec2( 0.0 );
        vec2 asp = vec2( uRes.x / uRes.y, 1.0 ), p = uv * asp * 11.0; vec2 off = vec2( 0.0 );
        for ( int k = 0; k < 2; k++ ) {
          vec2 q = p + float( k ) * vec2( 0.37, 0.61 ); vec2 id = floor( q );
          float h = hash( id + float( k ) * 7.1 ); if ( h < 0.7 ) continue;
          float sl = uTime * ( 0.04 + 0.12 * hash( id + 3.3 ) ) * step( 0.75, h );
          vec2 ctr = id + vec2( 0.25 + 0.5 * hash( id + 1.7 ), 0.25 + 0.5 * hash( id + 9.2 ) + sl ); vec2 d = q - ctr;
          float r = ( 0.08 + 0.17 * hash( id + 5.5 ) ) * ( 0.6 + 0.4 * uDrops );
          float m = 1.0 - smoothstep( r * 0.85, r, length( d ) );
          off += -d / asp / 11.0 * 1.4 * m; rim += smoothstep( r * 0.6, r, length( d ) ) * m;
        }
        return off * uDrops;
      }
      void main(){
        vec2 asp = vec2( uRes.x / uRes.y, 1.0 );
        float rim; vec2 duv = vUv + drops( vUv, rim );
        vec3 c = texture2D( tScene, duv ).rgb;
        if ( uSharp > 0.001 ) {                                         // 선명도: 밝기만 (이웃 넷 평균과의 차를 되돌려 줌 — 색은 그대로 · 넘치지 않게 묶음)
          vec2 sp = 1.0 / uRes;
          vec3 nb = texture2D( tScene, duv + vec2( sp.x, 0.0 ) ).rgb + texture2D( tScene, duv - vec2( sp.x, 0.0 ) ).rgb + texture2D( tScene, duv + vec2( 0.0, sp.y ) ).rgb + texture2D( tScene, duv - vec2( 0.0, sp.y ) ).rgb;
          float lc = dot( c, vec3( 0.299, 0.587, 0.114 ) ), lb = dot( nb, vec3( 0.299, 0.587, 0.114 ) ) * 0.25;
          c *= clamp( ( lc + uSharp * ( lc - lb ) ) / max( lc, 1e-4 ), 0.6, 1.6 ); }
        // 바닥 화면 공간 반사 (실내 시점): 위를 보는 가까운 면에서 반사 광선을 월드에서 28걸음 — 화면 안에서 맞으면 그 색을 프레넬만큼 더함 (걸음 흩뿌림은 TAA 가 고르게)
        //   + 비 오는 날 젖은 길 (rainyworlds 생각): 색이 옅은(회색 — 아스팔트 · 콘크리트 · 판석) 평평한 면 · 물웅덩이 얼룩만, 70m 까지
        float wetK = 0.0;
        if ( uWet > 0.001 && texture2D( tDepth, duv ).x < 0.9999 ) {
          float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ); float sat = ( mx - mn ) / max( mx, 1e-3 );
          vec3 Pq = wpos( duv ); float pud = smoothstep( 0.42, 0.66, fbm( Pq.xz * 0.32 ) );
          wetK = uWet * ( 1.0 - smoothstep( 0.1, 0.26, sat ) ) * ( 0.3 + 0.7 * pud ) * ( 1.0 - smoothstep( 45.0, 70.0, distance( Pq, uCamPos ) ) ); }
        float ssrK = max( uSSR, wetK );
        if ( ssrK > 0.001 && texture2D( tDepth, duv ).x < 0.9999 ) {
          vec3 Pw = wpos( duv ); float cd = distance( Pw, uCamPos );
          if ( cd < ( uSSR > 0.001 ? 14.0 : 70.0 ) ) {
            vec3 Nw = normalize( cross( dFdx( Pw ), dFdy( Pw ) ) ); if ( dot( Nw, uCamPos - Pw ) < 0.0 ) Nw = -Nw;
            if ( Nw.y > 0.92 ) {
              vec3 Vw = normalize( Pw - uCamPos ), Rw = reflect( Vw, normalize( vec3( ( fbm( Pw.xz * 6.0 + uTime * 3.0 ) - 0.5 ) * 0.04 * wetK, 1.0, ( fbm( Pw.xz * 6.0 - uTime * 2.7 + 5.0 ) - 0.5 ) * 0.04 * wetK ) ) );   // (비: 빗방울 잔물결로 조금 흔들림)
              float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + uTime * 7.0 );
              float tStep = uSSR > 0.001 ? 0.07 : 0.25 + cd * 0.01, tt = tStep * ( 0.4 + jit ); vec3 hit = vec3( 0.0 ); float got = 0.0;
              for ( int i = 0; i < 28; i++ ) {
                vec3 Q = Pw + Rw * tt; vec4 cq = uVPm * vec4( Q, 1.0 ); if ( cq.w <= 0.0 ) break; vec2 quv = cq.xy / cq.w * 0.5 + 0.5;
                if ( quv.x < 0.0 || quv.x > 1.0 || quv.y < 0.0 || quv.y > 1.0 ) break;
                vec3 Sw = wpos( quv ); float dq = distance( Q, uCamPos ), ds = distance( Sw, uCamPos );
                if ( dq > ds + 0.03 ) {                                  // 면 뒤로 넘어감 → 앞 걸음과의 사이를 반씩 좁혀 맞은 자리를 찾음 (걸음마다 맞고 안 맞아 줄무늬가 지던 것)
                  float lo = tt - tStep, hi = tt; vec2 huv = quv; float gap = dq - ds;
                  for ( int j = 0; j < 5; j++ ) { float md = 0.5 * ( lo + hi ); vec3 Qm = Pw + Rw * md; vec4 cm = uVPm * vec4( Qm, 1.0 ); vec2 muv = cm.xy / cm.w * 0.5 + 0.5;
                    float dm = distance( Qm, uCamPos ) - distance( wpos( muv ), uCamPos ); if ( dm > 0.0 ) { hi = md; huv = muv; gap = dm; } else lo = md; }
                  if ( gap < 0.3 ) { hit = texture2D( tScene, huv ).rgb; got = 1.0 - smoothstep( 0.8, 1.0, max( abs( huv.x - 0.5 ), abs( huv.y - 0.5 ) ) * 2.0 ); }
                  break; }
                tStep *= 1.18; tt += tStep;
              }
              float fr = 0.06 + 0.94 * pow( 1.0 - max( dot( -Vw, vec3( 0.0, 1.0, 0.0 ) ), 0.0 ), 5.0 );
              c += min( hit, vec3( 6.0 ) ) * got * fr * ( uSSR > 0.001 ? uSSR * ( 1.0 - smoothstep( 9.0, 14.0, cd ) ) : wetK * 0.85 );
              c *= 1.0 - wetK * 0.25 * ( 1.0 - got );                     // 젖은 면은 조금 어둡게 (반사가 없는 곳)
            } } }
        c *= mix( 1.0, texture2D( tAO, duv ).r, uAO );
        c *= 1.0 - rim * 0.25 * uDrops;
        // 구름 그림자: 화소의 땅 자리(깊이 → 월드)에서 해 쪽으로 구름 높이(900m)까지 올라간 점의 구름 잡음 — 바람 따라 흘러감, 하늘 · 아주 먼 곳은 뺌
        if ( uCloudK > 0.001 ) {
          float dz = texture2D( tDepth, duv ).x;
          if ( dz < 0.9999 ) {
            vec4 wp = uInvVP * vec4( duv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0 ); wp /= wp.w;
            vec3 s = normalize( uCloudSun ); vec2 q = ( wp.xz + s.xz / max( s.y, 0.12 ) * ( 900.0 - wp.y ) + uCloudW ) * 0.0016;
            float n = 0.0, a = 0.55; vec2 qq = q; for ( int i = 0; i < 4; i++ ) { n += a * ( 0.5 + 0.5 * sin( qq.x * 3.1 + sin( qq.y * 2.3 ) * 1.7 ) * sin( qq.y * 2.7 + sin( qq.x * 1.9 ) * 1.3 ) ); qq = mat2( 1.6, 1.2, -1.2, 1.6 ) * qq + 3.7; a *= 0.5; }
            float sh = smoothstep( 0.52, 0.66, n ) * uCloudK * ( 1.0 - smoothstep( 1800.0, 4000.0, distance( wp.xyz, uCamPos ) ) );
            c *= 1.0 - sh * 0.42;
          }
        }
        // 낮게 깔린 안개 덩어리 (rainyworlds 의 숲 안개 생각): 카메라 → 면(하늘이면 400m) 사이 6점에서 땅 가까이(해수면 + 0 ~ 30m) 얇은 안개 잡음을 모음 — 바람 따라 흐름, 먼 곳일수록 겹겹이
        if ( uMist > 0.001 ) {
          float dz = texture2D( tDepth, duv ).x; vec4 wp = uInvVP * vec4( duv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0 ); wp /= wp.w;
          vec3 rd = wp.xyz - uCamPos; float L = min( length( rd ), 600.0 ); rd = normalize( rd );
          float acc = 0.0, jit = hash( gl_FragCoord.xy + fract( uTime ) * 17.0 );
          for ( int i = 0; i < 6; i++ ) { float t = L * ( float( i ) + jit ) / 6.0; vec3 q = uCamPos + rd * t;
            float hk = exp( -max( q.y - uSeaY, 0.0 ) / 9.0 ) * step( uSeaY - 2.0, q.y );
            float n = fbm( q.xz * 0.012 + uMistW * uTime * 0.01 + vec2( 0.0, q.y * 0.03 ) );
            acc += smoothstep( 0.38, 0.72, n ) * hk * ( L / 6.0 ); }
          float f = 1.0 - exp( -acc * 0.012 * uMist );
          c = mix( c, uMistCol * ( 0.9 + 0.2 * jit ), f );
        }
        // 단면 뒤 배경을 옅게 (이야기 설명 장면 — sysscene.js): 근평면으로 자른 면보다 뒤에 있는 것은 단면도의 입면선처럼 가라앉힘 (하늘은 그대로).
        //   uCutHaze = (세기, 카메라 → 자른 면 거리 m, 옅어지기 시작 m, 끝 m) · uCutDir = 보는 방향
        if ( uCutHaze.x > 0.001 ) {
          float dz = texture2D( tDepth, duv ).x;
          if ( dz < 0.999995 ) { vec4 wp = uInvVP * vec4( duv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0 ); wp /= wp.w; float dd = dot( wp.xyz - uCamPos, uCutDir ) - uCutHaze.y;
            float f = uCutHaze.x * smoothstep( uCutHaze.z, uCutHaze.w, dd ) * ( 1.0 - smoothstep( 1500.0, 2600.0, dd ) );   // (하늘 공 · 아주 먼 산은 그대로)
            c = mix( c, mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), uCutHazeCol, 0.45 ), f ); }
        }
        // 물속인 화소: 가까운 면(near plane)의 그 화소 자리가 물결진 수면 아래인가 — 수면에 걸치면 위 · 아래가 나뉨 (tidewater 처럼)
        vec4 np = uInvVP * vec4( vUv * 2.0 - 1.0, -1.0, 1.0 ); np /= np.w;
        float wl = uSeaY + 0.09 * sin( np.x * 1.3 + uTime * 1.7 ) + 0.06 * sin( np.z * 2.1 - uTime * 2.3 ) + 0.04 * sin( ( np.x + np.z ) * 4.0 + uTime * 3.1 );
        float under = max( uUnder, step( np.y, wl ) );
        float meniscus = 1.0 - smoothstep( 0.0, 0.035, abs( np.y - wl ) );
        // 물속: 거리만큼 흡수 · 산란 (tidewater Underwater — 깊이로 거리, 물 몸 색으로 덮음) + 위에서 내려오는 빛 띠
        if ( under > 0.0 ) {
          float dz = texture2D( tDepth, vUv ).x;
          float vz = uNF.x * uNF.y / ( uNF.y - dz * ( uNF.y - uNF.x ) );
          float dist = min( vz * length( vec2( ( vUv.x - 0.5 ) * uRes.x / uRes.y, vUv.y - 0.5 ) * 1.1 + vec2( 0.0, 1.0 ) ), 400.0 );
          vec3 T = exp( -uUWAbs * dist );
          float shaft = pow( fbm( vec2( vUv.x * 9.0 + uTime * 0.12, uTime * 0.05 ) ) * fbm( vec2( vUv.x * 23.0 - uTime * 0.2, 3.0 ) ), 2.0 ) * smoothstep( 0.2, 1.0, vUv.y );
          c = mix( c * T + uUWCol * ( 1.0 - T ) * ( 1.0 + shaft * 2.5 ), c, 1.0 - under );
        }
        c = mix( c, uUWCol * 0.6 + vec3( 0.02, 0.04, 0.045 ), meniscus * 0.85 );           // 수면 경계 띠
        { vec3 bl = texture2D( tBloom, vUv ).rgb;                           // 번짐 + 필름 헐레이션 (밝은 곳 둘레가 따뜻하게 번짐 — lumen 의 해 든 실내처럼)
          c += bl * uBloom * mix( vec3( 1.0 ), vec3( 1.22, 0.92, 0.72 ), uHal ); }
        // 해 빛줄기 + 렌즈 반짝임 (해가 하늘에 보일 때만: 해 둘레 9점 깊이로)
        if ( uRays > 0.0 || uFlare > 0.0 ) {
          float vis = 0.0;
          for ( int i = 0; i < 9; i++ ) { vec2 o = vec2( float( i % 3 ) - 1.0, float( i / 3 ) - 1.0 ) * 0.008 / asp;
            vec2 sp = clamp( uSun + o, 0.001, 0.999 ); vis += step( 0.99999, texture2D( tDepth, sp ).x ); }
          float on = 1.0 - smoothstep( 0.0, 0.25, max( max( -uSun.x, uSun.x - 1.0 ), max( -uSun.y, uSun.y - 1.0 ) ) );
          vis = vis / 9.0 * on;
          c += texture2D( tRays, vUv ).rgb * uSunCol * uRays;
          if ( vis > 0.0 && uFlare > 0.0 ) {
            vec2 ax = vec2( 0.5 ) - uSun; vec3 fl = vec3( 0.0 );
            vec2 q = ( vUv - uSun ) * asp; float r = length( q );
            fl += uSunCol * 0.9 * exp( -r * 9.0 ) * ( 0.6 + 0.4 * pow( abs( cos( atan( q.y, q.x ) * 3.0 ) ), 24.0 ) );   // 해 둘레 번짐 + 살짝 별 모양
            float k[5]; k[0] = 0.42; k[1] = 0.72; k[2] = 1.08; k[3] = 1.42; k[4] = 1.9;
            float sz[5]; sz[0] = 0.035; sz[1] = 0.022; sz[2] = 0.07; sz[3] = 0.03; sz[4] = 0.11;
            vec3 tint[5]; tint[0] = vec3( 1.0, 0.55, 0.3 ); tint[1] = vec3( 0.4, 0.8, 1.0 ); tint[2] = vec3( 0.6, 1.0, 0.6 ); tint[3] = vec3( 1.0, 0.8, 0.4 ); tint[4] = vec3( 0.5, 0.6, 1.0 );
            for ( int i = 0; i < 5; i++ ) { float d = length( ( vUv - ( uSun + ax * 2.0 * k[i] ) ) * asp );
              fl += tint[i] * 0.16 * smoothstep( sz[i], sz[i] * 0.55, d ) * ( 0.5 + 0.5 * smoothstep( sz[i] * 0.3, sz[i], d ) ); }
            float hr = length( ( vUv - 0.5 ) * asp - ( -ax * asp * 0.0 ) );
            fl += vec3( 0.55, 0.7, 1.0 ) * 0.05 * exp( -pow( ( length( ( vUv - uSun ) * asp ) - 0.42 ) * 22.0, 2.0 ) );     // 둥근 무리(halo)
            c += fl * vis * uFlare;
          }
        }
        c *= uExposure * ( uAE > 0.001 ? mix( 1.0, clamp( pow( texture2D( tAERef, vec2( 0.5 ) ).r / max( texture2D( tAE, vec2( 0.5 ) ).r, 1e-4 ), uAEPow ), uAEMin, uAEMax ), uAE ) : 1.0 ) * ( uAEOut > 0.001 ? mix( 1.0, clamp( pow( 0.14 / max( texture2D( tAE, vec2( 0.5 ) ).r, 1e-3 ), 0.55 ), 0.8, 1.45 ), uAEOut * ( 1.0 - uAE ) ) : 1.0 );   // 눈 적응: 밖에서 본 밝기(기준) ÷ 지금 눈이 맞춘 밝기 — 밝게 (동 안 창 빛이 센 실은 조금 어둡게도 — uAEMin)
        if ( uAWB > 0.001 ) { vec3 wb = texture2D( tAWB, vec2( 0.5 ) ).rgb; c *= mix( vec3( 1.0 ), clamp( vec3( 1.0 ) / max( wb, vec3( 1e-3 ) ), vec3( 0.82 ), vec3( 1.25 ) ), uAWB ); }   // 화이트 밸런스 (동 안)
        if ( uFlash > 0.0 ) c = c * ( 1.0 + uFlash * 2.2 ) + vec3( 0.05, 0.058, 0.075 ) * uFlash;   // 번개: 온 세상이 푸르스름하게 번쩍
        c = tonemap( c );
        float l = lum( c );
        c = mix( vec3( l ), c, uTone > 0.5 ? 1.0 : 1.06 );              // 채도 살짝 (ACES 일 때)
        c = c * vec3( 1.02, 1.0, 0.97 );                                // 따뜻하게
        // 나눠 물들이기 (split toning): 밝은 곳은 살짝 따뜻하게 · 그늘은 살짝 푸르게 — 사진 · 영화 같은 결 (lumen 의 복숭아빛 밝은 면)
        { float L2 = lum( c ), hi = smoothstep( 0.45, 0.95, L2 ), lo = 1.0 - smoothstep( 0.02, 0.32, L2 );
          c *= mix( vec3( 1.0 ), vec3( 1.035, 1.0, 0.95 ), hi * uSplit ) * mix( vec3( 1.0 ), vec3( 0.95, 0.985, 1.05 ), lo * uSplit ); }
        // ── 목탄 스케치 (스토리 카드 · 시작 장면) ──
        if ( uSketch > 0.001 ) {
          vec2 px = 1.5 / uRes, fp = gl_FragCoord.xy;
          float d0 = ldep( vUv );
          float dl = ldep( vUv - vec2( px.x, 0 ) ), dr = ldep( vUv + vec2( px.x, 0 ) ), dd = ldep( vUv - vec2( 0, px.y ) ), du = ldep( vUv + vec2( 0, px.y ) );
          float ed = abs( dl + dr - 2.0 * d0 ) + abs( dd + du - 2.0 * d0 ) + 0.35 * ( abs( dr - dl ) + abs( du - dd ) );
          float ll = lum( grade( vUv - vec2( px.x, 0 ) ) ), lr = lum( grade( vUv + vec2( px.x, 0 ) ) ), ld = lum( grade( vUv - vec2( 0, px.y ) ) ), lu = lum( grade( vUv + vec2( 0, px.y ) ) );
          float el = length( vec2( lr - ll, lu - ld ) );
          bool sky = texture2D( tDepth, vUv ).x >= 0.99999;
          float boil = floor( uSketchT * 8.0 );                         // 선이 초당 8번 '다시 그려짐' (손그림처럼)
          vec2 jit = vec2( hash( vec2( boil, 1.3 ) ), hash( vec2( boil, 7.9 ) ) ) * 40.0;
          float wob = ( fbm( ( fp + jit ) * 0.012 ) - 0.5 ) * 9.0;
          float e = sky ? 0.0 : clamp( smoothstep( 0.05, 0.22, ed ) + smoothstep( 0.08, 0.3, el ) * 0.7, 0.0, 1.0 );
          e *= 0.55 + 0.45 * fbm( ( fp + jit ) * 0.3 );                  // 목탄 끊김
          float L = sky ? mix( 0.9, l, 0.35 ) : l;
          float h1 = smoothstep( 0.5, 0.24, L ) * hatch( fp.x + fp.y + wob, 6.0, 1.1 );
          float h2 = smoothstep( 0.32, 0.1, L ) * hatch( fp.x - fp.y + wob * 0.7, 5.0, 1.0 );
          float h3 = smoothstep( 0.16, 0.02, L ) * hatch( fp.x * 0.35 + fp.y + wob, 4.0, 1.2 );
          float grain = fbm( ( fp + jit ) * 0.45 );
          float ink = max( e, max( h1, max( h2 * 0.9, h3 * 0.85 ) ) * ( 0.45 + 0.55 * grain ) );
          float smudge = ( 1.0 - L ) * 0.28 * fbm( fp * 0.006 + 3.0 );
          vec3 paper = vec3( 0.945, 0.945, 0.94 ) * ( 0.965 + 0.05 * fbm( fp * 0.6 ) );
          vec3 sk = paper * ( 1.0 - clamp( ink * 0.88 + smudge, 0.0, 0.94 ) );
          float red = clamp( ( c.r - max( c.g, c.b ) ) * 3.2 - 0.25, 0.0, 1.0 );
          sk = mix( sk, vec3( 0.74, 0.12, 0.15 ) * ( 0.75 + 0.25 * grain ), red * 0.8 * ( 1.0 - e * 0.4 ) );
          float n = fbm( vUv * asp * 2.6 + 4.2 ) * 0.8 + length( ( vUv - 0.5 ) * asp ) * 0.35;   // 잉크가 번지듯 드러나는 순서
          float m = smoothstep( n - 0.1, n + 0.1, uSketch * 1.3 - 0.12 );
          c = mix( c, sk, m );
        }
        // ── 애니메이션 화풍 (이야기의 설명 영상): 밝기를 몇 단으로 끊은 평면 색 + 깨끗한 잉크 윤곽선 + 조금 진한 채도 ──
        if ( uToon > 0.001 ) {
          vec2 px = 1.25 / uRes;
          float d0 = ldep( vUv ), dl = ldep( vUv - vec2( px.x, 0 ) ), dr = ldep( vUv + vec2( px.x, 0 ) ), dd = ldep( vUv - vec2( 0, px.y ) ), du = ldep( vUv + vec2( 0, px.y ) );
          float ed = abs( dl + dr - 2.0 * d0 ) + abs( dd + du - 2.0 * d0 ) + 0.3 * ( abs( dr - dl ) + abs( du - dd ) );
          float ll = lum( grade( vUv - vec2( px.x, 0 ) ) ), lr = lum( grade( vUv + vec2( px.x, 0 ) ) ), ld = lum( grade( vUv - vec2( 0, px.y ) ) ), lu = lum( grade( vUv + vec2( 0, px.y ) ) );
          float el = length( vec2( lr - ll, lu - ld ) );
          bool sky = texture2D( tDepth, vUv ).x >= 0.99999;
          float line = sky ? 0.0 : clamp( smoothstep( 0.05, 0.16, ed ) + smoothstep( 0.14, 0.36, el ) * 0.5, 0.0, 1.0 ) * ( 1.0 - smoothstep( 250.0, 700.0, exp( d0 ) ) );
          float L0 = max( lum( c ), 1e-3 ), st = 5.0, qL = L0 * st, fl = floor( qL ), band = ( fl + smoothstep( 0.42, 0.58, qL - fl ) ) / st + 0.06;
          band = 0.1 + 0.9 * band;                                    // 그늘을 들어 올림 (셀 그림은 그늘도 색이 보임)
          vec3 fc = c / L0 * band; float g2 = lum( fc ); fc = mix( vec3( g2 ), fc, 1.4 );
          if ( sky ) fc = mix( fc, vec3( g2 ) * vec3( 0.86, 0.93, 1.0 ) + vec3( 0.04, 0.06, 0.09 ), 0.35 );
          fc = mix( fc, vec3( 0.06, 0.07, 0.10 ), line * 0.9 );
          c = mix( c, clamp( fc, 0.0, 1.0 ), uToon );
        }
        vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
        c *= 1.0 - uVignette * smoothstep( 0.35, 1.05, length( q ) );
        c = toSRGB( clamp( c, 0.0, 1.0 ) );
        { float lu = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = mix( vec3( lu ), c, uSat ); c = clamp( ( c - 0.5 ) * uCon + 0.5, 0.0, 1.0 ); }   // 채도 · 대비 (설정)
        if ( uBW > 0.001 ) {                                                // 흑백 화면 (흑백 단추 · 영화 실시간 숏): CSS grayscale(1) contrast(1.2) brightness(1.12) 와 같은 차례
          float g = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
          c = mix( c, vec3( clamp( ( ( g - 0.5 ) * 1.2 + 0.5 ) * 1.12, 0.0, 1.0 ) ), uBW ); }
        float n = hash( vUv * uRes + fract( uTime ) * 91.7 ) - 0.5;
        c += n * uGrain + ( hash( vUv * uRes.yx + 3.1 ) - 0.5 ) / 255.0;
        gl_FragColor = vec4( c, 1.0 );
      }`,
  });

  function setSize(w, h) {
    W = Math.max(2, Math.round(w)); H = Math.max(2, Math.round(h));
    sceneRT.setSize(W, H);
    let dw = W, dh = H;
    for (let i = 0; i < LV; i++) { dw = Math.max(2, dw >> 1); dh = Math.max(2, dh >> 1); down[i].setSize(dw, dh); }
    aoA.setSize(Math.max(2, W >> 1), Math.max(2, H >> 1)); aoB.setSize(Math.max(2, W >> 1), Math.max(2, H >> 1));
    aoOut.setSize(W, H); edgeRT.setSize(W, H); grA.setSize(Math.max(2, W >> 2), Math.max(2, H >> 2)); grB.setSize(Math.max(2, W >> 2), Math.max(2, H >> 2));
    if (n8) { n8.setSize(W, H); }
    for (const h of hist) h.setSize(W, H); hvalid = false;
    giRT.setSize(Math.max(2, W >> 1), Math.max(2, H >> 1));
    comp.uniforms.uRes.value.set(W, H);
  }
  function bloom(src) {
    pre.uniforms.tSrc.value = src; pre.uniforms.uTexel.value.set(1 / W, 1 / H);
    draw(pre, down[0]);
    for (let i = 1; i < LV; i++) { pre.uniforms.tSrc.value = down[i - 1].texture; pre.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); draw(pre, down[i]); }
    for (let i = LV - 1; i > 0; i--) { up.uniforms.tSrc.value = down[i].texture; up.uniforms.uTexel.value.set(1 / down[i].width, 1 / down[i].height); draw(up, down[i - 1]); }
  }
  function sao(camera) {
    const w = aoA.width, h = aoA.height;
    aoMat.uniforms.tDepth.value = sceneRT.depthTexture; aoMat.uniforms.uPInv.value.copy(camera.projectionMatrixInverse); aoMat.uniforms.uP.value.copy(camera.projectionMatrix);
    aoMat.uniforms.uRes.value.set(w, h); aoMat.uniforms.uRadius.value = opts.aoRadius;
    draw(aoMat, aoA);
    aoBlur.uniforms.tSrc.value = aoA.texture; aoBlur.uniforms.uDir.value.set(1 / w, 0); draw(aoBlur, aoB);
    aoBlur.uniforms.tSrc.value = aoB.texture; aoBlur.uniforms.uDir.value.set(0, 1 / h); draw(aoBlur, aoA);
  }
  // 해 화면 자리 (카메라 앞쪽일 때만)
  const _s = new THREE.Vector3(), _f = new THREE.Vector3();
  const sun = { dir: new THREE.Vector3(0, 1, 0), color: new THREE.Color(1, 0.8, 0.6) };
  function sunScreen(camera) {
    _f.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const facing = _f.dot(sun.dir);
    _s.copy(camera.position).addScaledVector(sun.dir, 5000).project(camera);
    return { x: _s.x * 0.5 + 0.5, y: _s.y * 0.5 + 0.5, k: THREE.MathUtils.smoothstep(facing, 0.05, 0.35) * (_s.z < 1 ? 1 : 0) };
  }
  function rays(camera, sp) {
    grMask.uniforms.tDepth.value = sceneRT.depthTexture; grMask.uniforms.uSun.value.set(sp.x, sp.y); grMask.uniforms.uAspect.value = W / H;
    draw(grMask, grB);
    grBlur.uniforms.uSun.value.set(sp.x, sp.y);
    grBlur.uniforms.tSrc.value = grB.texture; grBlur.uniforms.uLen.value = 0.9; draw(grBlur, grA);
    grBlur.uniforms.tSrc.value = grA.texture; grBlur.uniforms.uLen.value = 0.25; draw(grBlur, grB);
    comp.uniforms.tRays.value = grB.texture;
  }
  function render(scene, camera, t) {
    // opts.accum = k (1, 2, 3 …) = 사진 렌더: 멈춘 장면을 화소 안 k 번째 자리(Halton)로 흔들어 그려 1/k 로 평균 (자르지 않음) — 0 = 보통 TAA
    const acc = opts.accum || 0;
    if (opts.taa) { const k = acc > 0 ? acc : (jidx++ % 8) + 1, J = acc > 0 ? 1.0 : opts.taaJitter; camera.setViewOffset(W, H, (halton(k, 2) - 0.5) * J, (halton(k, 3) - 0.5) * J, W, H); }
    renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
    let src = sceneRT.texture;
    if (opts.taa) {
      camera.updateMatrixWorld();
      curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); invVP.copy(curVP).invert();
      const moved = camera.position.distanceTo(lastPos) > 25 || camera.quaternion.angleTo(lastQ) > 0.35;
      const tu = taaMat.uniforms;
      tu.uReset.value = (!hvalid || moved || acc === 1) ? 1 : 0; tu.uBlend.value = acc > 0 ? 1 / acc : opts.taaBlend; tu.uNoClip.value = acc > 1 ? 1 : 0;
      tu.tCur.value = sceneRT.texture; tu.tHist.value = hist[hping ^ 1].texture; tu.tDepth.value = sceneRT.depthTexture; tu.uRes.value.set(W, H);
      const giK = opts.under > 0.5 || opts.sketch > 0.01 ? 0 : (acc > 0 ? (opts.giPhoto ?? 0.8) : Math.max(opts.gi || 0, opts.giIn || 0));   // 사진 렌더는 늘 켬 · 화면은 설정 (물속 · 스케치 끔)
      if (giK > 0) { const g = giMat.uniforms; g.tScene.value = sceneRT.texture; g.tDepth.value = sceneRT.depthTexture; g.uCam.value.copy(camera.position); g.uRes.value.set(W, H);
        g.uFrame.value = (giFrame++ % 64) + (acc > 0 ? acc * 3.1 : 0); g.uSeaY.value = opts.seaY ?? -2.25; g.uK.value = giK; g.uHot.value = acc > 0 || (opts.gi || 0) >= (opts.giIn || 0) ? 3.0 : 0.7; draw(giMat, giRT); }   // (동 안: 밝은 등 원판이 천장에 얼룩으로 번지지 않게 낮게)
      tu.tGI.value = giRT.texture; tu.uGI.value = giK > 0 ? 1 : 0;
      const eK = opts.under > 0.5 || opts.sketch > 0.01 ? 0 : (opts.edge ?? 0);                // 모서리 빛 — 2026-12-03 사용자: 사람 옷 · 머리에 펜 선 같은 줄이 생겨 그림처럼 보임 → 기본 끔 (패스도 안 그림, opts.edge 를 주면 다시 켜짐)
      if (eK > 0) { const e = edgeMat.uniforms; e.tDepth.value = sceneRT.depthTexture; e.uCam.value.copy(camera.position); e.uRes.value.set(W, H); e.uNF.value.set(camera.near, camera.far);
        e.uPx.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / H / Math.max(camera.zoom || 1, 1e-3); e.uSeaY.value = opts.seaY ?? -2.25; draw(edgeMat, edgeRT); }
      tu.tEdge.value = edgeRT.texture; tu.uEdge.value.set(eK * (opts.edgeRidge ?? 0.8), eK * (opts.edgeCav ?? 0.3), eK);
      tu.uEdgeCol.value.copy(sun.color).multiplyScalar(opts.edgeLight ?? 0.08);
      draw(taaMat, hist[hping]); src = hist[hping].texture; hping ^= 1; hvalid = true;
    } else hvalid = false;
    comp.uniforms.tScene.value = src; grMask.uniforms.tScene.value = src;
    const aeRun = !(opts.accum > 0) && !(opts.sketch > 0.01) && opts.aeRun !== false;     // 밝기는 늘 잼 (기준 = 밖에 있을 때 눈이 맞춘 밝기) · 쓰는 것은 opts.ae (동 안)
    if (aeRun) autoExposure(src, t, (opts.ae || 0) > 0.001); else aeValid = false;
    comp.uniforms.uAE.value = aeRun && aeValid ? (opts.ae || 0) : 0; comp.uniforms.uAEMax.value = opts.aeMax ?? 3.0; comp.uniforms.uAEMin.value = opts.aeMin ?? 1.0; comp.uniforms.uAEOut.value = aeRun && aeValid ? (opts.aeOut || 0) : 0;      // 바깥에서도 사진기처럼 조금 (그늘진 동은 밝게 · 해를 마주 본 자리는 덜 하얗게)
    if (aeRun && (opts.awb || 0) > 0.001) { whiteBalance(src, Math.min(0.25, Math.max(0, t - (aeT ?? t)) || 0.016)); comp.uniforms.uAWB.value = opts.awb; } else { comp.uniforms.uAWB.value = 0; awbValid = false; }
    let aoTex = aoA.texture;
    if (opts.ao > 0) {
      if (opts.n8ao && N8AOPass && n8ao(scene, camera)) aoTex = aoOut.texture;
      else sao(camera);
    }
    comp.uniforms.tAO.value = aoTex; comp.uniforms.uAO.value = opts.ao > 0 ? Math.min(1.4, opts.ao + 0.3 * (opts.aoIn || 0)) : 0;
    const sp = sunScreen(camera);
    const raysOn = (opts.rays > 0 || opts.flare > 0) && sp.k > 0.001;
    if (raysOn) rays(camera, sp);
    comp.uniforms.uRays.value = raysOn ? opts.rays * sp.k : 0; comp.uniforms.uFlare.value = raysOn ? opts.flare * sp.k : 0;
    comp.uniforms.uSun.value.set(sp.x, sp.y); comp.uniforms.uSunCol.value.copy(sun.color);
    if (opts.bloom > 0) bloom(src);
    comp.uniforms.tDepth.value = sceneRT.depthTexture; comp.uniforms.uNF.value.set(camera.near, camera.far);
    comp.uniforms.uTime.value = t; comp.uniforms.uBloom.value = opts.bloom; comp.uniforms.uExposure.value = opts.exposure; comp.uniforms.uTone.value = opts.tone; comp.uniforms.uLook.value = opts.look; comp.uniforms.uHal.value = opts.halation; comp.uniforms.uSplit.value = opts.split;
    comp.uniforms.uVignette.value = opts.vignette; comp.uniforms.uGrain.value = opts.grain; comp.uniforms.uSharp.value = ( opts.sharp ?? 0.45 ) * ( opts.taa ? 1 : 0.4 ) * ( opts.sketch > 0.01 ? 0 : 1 ); comp.uniforms.uSat.value = opts.saturation; comp.uniforms.uCon.value = opts.contrast; comp.uniforms.uFlash.value = opts.flash; comp.uniforms.uCloudK.value = opts.cloudShadow; comp.uniforms.uCloudSun.value.copy(opts.cloudDir); comp.uniforms.uCloudW.value.copy(opts.cloudWind).multiplyScalar(t); comp.uniforms.uCamPos.value.copy(camera.position);
    { const ch = opts.cutHaze; if (ch) { comp.uniforms.uCutHaze.value.set(ch[0], ch[1], ch[2], ch[3]); if (opts.cutDir) comp.uniforms.uCutDir.value.copy(opts.cutDir); if (opts.cutHazeCol) comp.uniforms.uCutHazeCol.value.copy(opts.cutHazeCol); } else comp.uniforms.uCutHaze.value.x = 0; }
    comp.uniforms.uSketch.value = opts.sketch; comp.uniforms.uSketchT.value = t; comp.uniforms.uUnder.value = opts.under; comp.uniforms.uSeaY.value = opts.seaY ?? -2.25; comp.uniforms.uDrops.value = opts.drops || 0; comp.uniforms.uBW.value = opts.bw || 0; comp.uniforms.uToon.value = opts.toon || 0;
    camera.updateMatrixWorld(); comp.uniforms.uInvVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    comp.uniforms.uVPm.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); comp.uniforms.uSSR.value = opts.ssr || 0; comp.uniforms.uWet.value = opts.wet || 0; comp.uniforms.uMist.value = opts.mist || 0; comp.uniforms.uMistCol.value.copy(opts.mistCol); comp.uniforms.uMistW.value.copy(opts.mistWind);
    draw(comp, null);
    if (opts.edgeDebug) { dbgMat.uniforms.tSrc.value = edgeRT.texture; draw(dbgMat, null); }      // (점검: 모서리 빛 버퍼 — R 볼록 · G 오목)
    if (opts.taa) { camera.clearViewOffset(); camera.updateMatrixWorld(); prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); lastPos.copy(camera.position); lastQ.copy(camera.quaternion); }
  }
  return { setSize, render, opts, sceneRT, sun, giRT, aeTex: () => aeAdapt[aeP ^ 1].texture, aeRead: () => { const r = (t) => { const b = new Uint16Array(4); renderer.readRenderTargetPixels(t, 0, 0, 1, 1, b); return +THREE.DataUtils.fromHalfFloat(b[0]).toFixed(4); }; return { eye: r(aeAdapt[aeP ^ 1]), ref: r(aeRef[aeP ^ 1]) }; }, size: () => [W, H], usingN8AO: () => !!n8, resetTAA: () => { hvalid = false; } };
}
