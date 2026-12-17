// 발표 화면 — 동 내부 체험 (2026-11-29 26차): 걸어서 동에 다가가면 그 동의 상세 내부 모형(tools/interior_glb.py → print/도면/내부계획/보기/<X>.glb)을
//   바깥 덩어리 대신 끼워 넣고(그림 · 부딪힘 모두), 안을 걸어 다니게 한다. 모형이 새로 만들어지면(동 모델링 · 계획서를 고친 뒤 interior_glb 다시) 그대로 새 것을 씀.
//   · 자리 = 서버 manifest 의 interior.place (건물 축 원점 · 각 · 1층 FL) — interior_rhino.Sink.world 와 같은 식
//   · 부딪힘 = 문짝 빼고 모든 조각 (Rapier 삼각형) · 바깥 덩어리 부딪힘은 끔 · 지하층이 있는 동은 건물 안에서 지형 높이장도 끔
//   · 문 = 가까이 가면(1.6m) 문짝이 흐려지며 지나감 (조각이 층 · 재질마다 합쳐져 있어 하나씩 돌려 열 수 없음)
//   · 승강기 = 계획서 lifts — 승강기 문 앞에 서면 숫자 키로 그 층 문 앞으로 (짧게 어두워졌다 밝아짐)
//   · 화면 왼쪽 아래 = 동 · 층 · 실 이름 · 면적 · 천장고 (계획서 실 윤곽 안인지)
//   · I = 동 고르기 (그 동 출입구 앞으로) · 주소 ?inside=A (&e=출입구 번호)
//   재질 = 모형의 이름 있는 PBR 재질 + 보기 화면과 같은 상자 투영 무늬(설명 json materials — UV 가 없어 모형 좌표로) + 안개 · 밤 실내등(uLamp).
import * as THREE from "three";
import { fogify, noEdge, U } from "./env.js";
import { loadGLB, mats as worldMats, SYN_RED, weldNormals } from "./world.js";
import { ARCH_U } from "./materials.js";
import { createAquarium } from "./aquarium.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const ENTER_PAD = 20, LEAVE_PAD = 40, KEEP = 2;   // (2026-12-09 사용자: 가까이 가야 가구 · 사람이 툭 나타남 → 20m 에서 미리 끼워 창 너머로 자연스럽게)
let WIN_K = 1.3, WIN_AMB = 0.3;                                               // 창 빛 세기 (지평선 하늘빛 ×) · 반사 구 확산 빛에서 덜 몫
const SLIVER = new Set(["objects", "skin", "shell", "finish"]);
const NOCUT = new Set(["floor", "slab", "stair", "deck", "furniture", "lift", "rail"]);   // 문 자리에서도 부딪힘을 남기는 것 (바닥 · 계단 · 가구)

export function createInterior({ scene, man, phys, player, dongMeshes, field, hud, sound, renderer = null, camera = null, env = null, log = () => {} }) {
  const dongs = Object.entries(man.dongs || {}).filter(([, e]) => e.interior).map(([d]) => d);
  const st = { cache: new Map(), loading: new Map(), active: null, last: null, panel: null, lift: null, fade: null, t: 0 };
  if (!dongs.length) return { dongs, update() {}, goto: async () => false, toggle() {}, active: () => null, leaveAll() {} };

  // 바깥 덩어리 상자 (다가갔는지 보는 데)
  const outer = {};
  for (const d of dongs) { const b = new THREE.Box3(); for (const m of dongMeshes[d] || []) b.expandByObject(m); if (!b.isEmpty()) outer[d] = b; }

  // 건물 축 (u, h, v) → 화면 (x, y, z):  x = ox + c·u + s·v,  y = z0 + h,  z = −(oy + s·u − c·v)
  const placeM = (pl) => { const a = THREE.MathUtils.degToRad(pl.deg), c = Math.cos(a), s = Math.sin(a);
    return new THREE.Matrix4().set(c, 0, s, pl.ox, 0, 1, 0, pl.z0, -s, 0, c, -pl.oy, 0, 0, 0, 1); };

  // 실사 재질 (2026-11-29 28차 → 30 29차 — 실내 실사 재질 연구: 실마다 반사 구 · 반사율 0.8 상한 · 유약 타일 줄눈 · 에그셸 칠 · 마루 코팅 · 천 광택)
  //   이름이 맞는 재질은 동 · 브릿지와 같은 Poly Haven(CC0) 사진 질감 배열(materials.js ARCH — 1024²)로 모형 좌표 삼면 투영
  //   — 색은 모형 색(평균색) 그대로, 질감에서는 밝기 변화 · 노멀 · 거칠기 · 구멍 그늘만 (보기 화면 json 의 256² 무늬 대신)
  //   [층, 타일 m, 밝기 아래 · 위, 밝기 섞기, 거칠기 아래 · 위, 노멀 세기]  층 = ARCH_IDS 차례 (0 노출 콘크리트 · 1 송판 · 2 흰 스터코 · 3 화강석 · 4 합판 · 5 오크 마루 · 6 린넨)
  const PBR = {};
  const pbr = (names, v) => { for (const n of names) PBR[n] = v; };
  pbr(["floor_wood"], [5, 1.7, 0.62, 1.34, 1, 0.2, 0.55, 0.5]);
  pbr(["wood", "wood_dark", "door_wood", "walnut", "wood_cedar"], [4, 0.5, 0.74, 1.26, 1, 0.38, 0.76, 0.4]);
  pbr(["plaster_white", "paint_white"], [2, 0.8, 0.95, 1.05, 0.5, 0.45, 0.7, 0.2]);                 // 실내 칠 = 에그셸 (고운 롤러 결 · 거칠기 0.45 ~ 0.7)
  pbr(["stucco_white", "lime_white", "lime_ochre", "lime_blue", "grc_white", "precast_white", "membrane_white"], [2, 2.0, 0.88, 1.12, 0.7, 0.62, 0.92, 0.4]);
  pbr(["concrete_slab", "concrete_core", "concrete_exposed", "concrete_rose"], [0, 2.71, 0.82, 1.18, 1, 0.55, 0.92, 0.55]);
  pbr(["floor_concrete"], [0, 2.71, 0.86, 1.14, 1, 0.3, 0.62, 0.35]);
  pbr(["floor_stone", "floor_granite"], [3, 1.8, 0.86, 1.14, 0.75, 0.28, 0.6, 0.45]);
  pbr(["fabric_white", "fabric_grey", "canvas"], [6, 0.27, 0.72, 1.25, 1, 0.9, 1.0, 0.6]);
  pbr(["floor_carpet"], [6, 0.5, 0.75, 1.2, 1, 0.92, 1.0, 0.5]);
  // 타일 (절차 — 타일마다 색 · 기울기, 3mm 줄눈 · 4mm 모따기, 유약 면은 매끈 · 줄눈은 거칠고 어둡게): [종류 0 유약 타일 · 1 테라조 · 2 소성(무광) 타일, 거칠기 타일 · 줄눈, 크기 m(설명 json 에 없을 때)]
  const TILE = { floor_tile_white: [0, 0.12, 0.8], tile_bath_white: [0, 0.06, 0.75], tile_jade: [0, 0.06, 0.75], floor_tile_shop: [0, 0.18, 0.8], pool_tile: [0, 0.05, 0.7, 0.25],
    floor_tile_terracotta: [2, 0.55, 0.85], floor_terrazzo: [1, 0.14, 0.14] };
  const FABRIC = new Set(["fabric_white", "fabric_grey", "canvas", "floor_carpet"]);      // 천 = 결 광택(sheen)
  const COAT = new Set(["floor_wood"]);                                                     // 마루 = 우레탄 코팅 (클리어코트 — 위에 맺히는 또렷한 반사)

  const CEIL = new Set(["concrete_slab", "concrete_core"]);                   // 아래를 보는 면(천장) = 흰 칠 (노출 콘크리트로 계획한 concrete_exposed 는 그대로)
  // 실내등 (빛을 장면에 더하지 않고 — 재질 셰이더가 다시 만들어지지 않게): 모형의 등(재질 light) 자리마다 가까운 12개를 균일 변수로 → 실내 재질이 직접 더함
  //   등이 있는 실의 윤곽 상자 밖(벽 너머 옆 실) · 등 위 · 아래층은 안 비춤
  const NL = window.__MOBILE ? 4 : 12;
  const LU = { uLp: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -1e6, 0, 0.01)) }, uLb: { value: Array.from({ length: NL }, () => new THREE.Vector4(1, 1, -1, -1)) },
    uLn: { value: 0 }, uLc: { value: new THREE.Color(1.0, 0.83, 0.66) }, uLi: { value: 2.5 }, uLe: { value: 1.0 }, uInK: { value: 0 }, uAq: { value: new THREE.Vector4(0, 0, 1, 0) } };      // uAq = 수조가 둘레를 비추는 물빛 (축 u · v, 반지름, 세기)
  // 창 빛 (2026-11-30 30차): 지금 실의 바깥 창(유리 — 한쪽은 실 · 다른 쪽은 실 밖)마다 사각 면광원 — 창 가까이는 밝고 안쪽으로 갈수록 어두워지는 낮빛
  //   (사각형의 벡터 폼 팩터 — Lambert · Heitz LTC 의 가장자리 적분, 수평선 아래는 구 근사로 자름 · 가리는 것은 안 봄). 그 실 윤곽 상자 안만 · 밤에는 꺼짐
  const NW = 8;
  const WU = { uWp: { value: Array.from({ length: NW }, () => new THREE.Vector3()) }, uWs: { value: Array.from({ length: NW }, () => new THREE.Vector3()) }, uWt: { value: Array.from({ length: NW }, () => new THREE.Vector3()) },
    uWn: { value: 0 }, uWl: { value: new THREE.Color(0, 0, 0) }, uWbox: { value: new THREE.Vector4(1, 1, -1, -1) }, uWy: { value: new THREE.Vector2(1, -1) }, uWamb: { value: 0.3 } };
  const LAMP_GLSL = `
    uniform vec4 uLp[ ${NL} ]; uniform vec4 uLb[ ${NL} ]; uniform int uLn; uniform vec3 uLc; uniform float uLi, uLe, uInK; uniform vec4 uAq; uniform mat4 uMInv;
    uniform vec3 uWp[ ${NW} ]; uniform vec3 uWs[ ${NW} ]; uniform vec3 uWt[ ${NW} ]; uniform int uWn; uniform vec3 uWl; uniform vec4 uWbox; uniform vec2 uWy; uniform float uWamb;
    vec3 wEdge( vec3 v1, vec3 v2 ) { float x = dot( v1, v2 ), y = abs( x ); float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y, b = 3.4175940 + ( 4.1616724 + y ) * y, v = a / b;
      return cross( v1, v2 ) * ( x > 0.0 ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v ); }`;
  // 실마다 반사 구 (Lagarde 상자 투영 · parallax-corrected cubemap — Unity 반사 프로브 · Cruciform 과 같은 생각): 지금 실 가운데 눈높이에서 동 내부 모형 · 하늘 · 빛만 128² 정육면체로 찍어
  //   PMREM → 실내 재질의 환경맵 (반사 + 확산 = 그 방의 빛), 반사 방향은 그 실의 윤곽 상자(건물 축)에 맞혀 고침 — 바닥 · 타일 · 금속 · 유리에 그 방의 벽 · 창 · 등이 비침
  const GI_W = new THREE.Color(), GI = { uGiSky: { value: new THREE.Color() }, uGiSun: { value: new THREE.Color() }, uGiLamp: { value: new THREE.Color() } };   // 구운 빛에 곱하는 지금의 하늘 · 해 · 등
  const GIK = { sky: 1.9, sun: 2.2, lamp: 1.0 };
  const PU = { uPbOn: { value: 0 }, uPbMin: { value: new THREE.Vector3() }, uPbMax: { value: new THREE.Vector3() }, uPbPos: { value: new THREE.Vector3() }, uPbRot: { value: new THREE.Matrix3() } };
  const PROBE_GLSL = `
    uniform float uPbOn; uniform vec3 uPbMin, uPbMax, uPbPos; uniform mat3 uPbRot;
    vec3 pbBox( vec3 R ) {                                                       // R = 세계 반사 방향 → 상자에 맞힌 방향 (상자 = 건물 축 모형 좌표)
      if ( uPbOn < 0.5 ) return R;
      vec3 P = vMP;
      if ( any( lessThan( P, uPbMin - 0.35 ) ) || any( greaterThan( P, uPbMax + 0.35 ) ) ) return R;   // (그 실 밖 = 고치지 않음)
      vec3 Rm = transpose( uPbRot ) * R; Rm += vec3( 1e-5 );
      vec3 t1 = ( uPbMax - P ) / Rm, t2 = ( uPbMin - P ) / Rm, tf = max( t1, t2 );
      float t = min( min( tf.x, tf.y ), tf.z );
      if ( t <= 0.0 ) return R;
      return uPbRot * normalize( P + Rm * t - uPbPos );
    }`;
  const MODEL_GLSL = `
    varying vec3 vMX; varying vec3 vMY; varying vec3 vMZ;
    vec3 gDX, gDY; vec3 gPN; float gPR, gPO, gOv;
    float tHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }`;
  const TILE_GLSL = `
    uniform float uTk; uniform vec2 uTr, uTs;`;

  const TEX = new Map();
  function triplanar(m, md) {                                                  // (보기 화면 applyTex 와 같은 상자 투영 — 모형 좌표 m) — 사진 질감 · 절차 타일이 없는 재질만
    const p = PBR[m.name] || PBR[md?.like];                                    // 이름을 모르면 설명 json 의 like (interior_materials.classify — 가장 가까운 아는 재질)
    if (p) { m.userData.pbr = p; return; }
    const tl = TILE[m.name] || TILE[md?.like];
    if (tl) { const s = md?.tile_proc || md?.tile || [tl[3] || 0.3, tl[3] || 0.3]; m.userData.tile = { k: tl[0], r: new THREE.Vector2(tl[1], tl[2]), s: new THREE.Vector2(s[0], s[1]) }; return; }
    if (!md?.tex) return;
    let t = TEX.get(md.tex);
    if (!t) { t = new THREE.TextureLoader().load(md.tex); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; TEX.set(md.tex, t); }
    m.color.set(0xffffff); m.userData.tri = { t, s: new THREE.Vector2(1 / md.tile[0], 1 / md.tile[1]) };
  }
  const PBR_GLSL = `
    uniform highp sampler2DArray tAD, tAN, tAA; uniform float uArchOn; uniform float uArchAvg[8];
    uniform float uPL, uPS, uPK, uPN; uniform vec2 uPB, uPR;
    struct TS { vec3 c; vec3 n; vec3 a; float d; };
    TS triP( float L, vec3 P, vec3 N, float sc ) {                              // 삼면 투영 (materials.js tri 와 같음 — 모형 좌표)
      vec3 w = pow( abs( N ), vec3( 4.0 ) ); w /= ( w.x + w.y + w.z );
      w = max( w - 0.03, 0.0 ); w /= ( w.x + w.y + w.z );
      TS s; s.c = vec3( 0.0 ); s.a = vec3( 0.0 ); vec3 n = vec3( 0.0 );
      if ( w.x > 0.0 ) { vec2 u = P.zy / sc, gx = gDX.zy / sc, gy = gDY.zy / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.x; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.x;
        if ( dot( gDX, gDX ) + dot( gDY, gDY ) < 0.0016 ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.zy, abs( t.z ) * N.x ); n += t.zyx * w.x; } else n += N * w.x; }
      if ( w.y > 0.0 ) { vec2 u = P.xz / sc, gx = gDX.xz / sc, gy = gDY.xz / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.y; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.y;
        if ( dot( gDX, gDX ) + dot( gDY, gDY ) < 0.0016 ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.xz, abs( t.z ) * N.y ); n += t.xzy * w.y; } else n += N * w.y; }
      if ( w.z > 0.0 ) { vec2 u = P.xy / sc, gx = gDX.xy / sc, gy = gDY.xy / sc; s.c += textureGrad( tAD, vec3( u, L ), gx, gy ).rgb * w.z; s.a += textureGrad( tAA, vec3( u, L ), gx, gy ).rgb * w.z;
        if ( dot( gDX, gDX ) + dot( gDY, gDY ) < 0.0016 ) { vec3 t = textureGrad( tAN, vec3( u, L ), gx, gy ).rgb * 2.0 - 1.0; t = vec3( t.xy + N.xy, abs( t.z ) * N.z ); n += t * w.z; } else n += N * w.z; }
      s.n = normalize( n + 1e-5 );
      float al = uArchAvg[ int( L + 0.5 ) ];
      s.d = dot( s.c, vec3( 0.299, 0.587, 0.114 ) ) / max( al, 0.03 );
      return s;
    }`;
  // 유약 타일 · 테라조 (모형 좌표 — 벽은 가로 · 세로, 바닥은 u · v)
  const TILE_MAP = `
    if ( uTk < 0.5 || uTk > 1.5 ) {
      vec3 ax = abs( Nm.y ) > 0.7 ? vec3( 1.0, 0.0, 0.0 ) : normalize( cross( vec3( 0.0, 1.0, 0.0 ), Nm ) ), ay = abs( Nm.y ) > 0.7 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
      vec2 q = vec2( dot( vTriP, ax ), dot( vTriP, ay ) ), fw = max( fwidth( q ), vec2( 1e-4 ) );
      vec2 g = q / uTs, id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * uTs;
      float px = max( fw.x, fw.y ), far = smoothstep( 0.2, 0.55, max( fw.x / uTs.x, fw.y / uTs.y ) ), ed = min( e.x, e.y );
      float grout = 1.0 - smoothstep( 0.0015, 0.0015 + px + 0.0004, ed ), bev = smoothstep( 0.0015, 0.0055, ed );
      float h = tHash( id ), h2 = tHash( id + 7.13 ), h3 = tHash( id + 3.71 );
      vec3 base = diffuseColor.rgb;
      vec3 tileC = base * ( 0.95 + 0.1 * h ) * ( uTk > 1.5 ? ( 0.88 + 0.24 * h3 ) : 1.0 );
      vec3 groutC = mix( vec3( 0.36, 0.35, 0.33 ), base * 0.7, 0.35 );
      diffuseColor.rgb = mix( mix( tileC, groutC, grout ), mix( base, groutC, 0.06 ), far );
      gPR = mix( mix( uTr.x + 0.05 * h2, uTr.y, grout ), mix( uTr.x, uTr.y, 0.12 ), far );
      vec2 toE = e.x < e.y ? vec2( f.x < 0.5 ? -1.0 : 1.0, 0.0 ) : vec2( 0.0, f.y < 0.5 ? -1.0 : 1.0 );     // 가까운 줄눈 쪽
      vec2 tq = ( toE * ( 1.0 - bev ) * ( 1.0 - grout ) * 0.55 + ( vec2( h, h2 ) - 0.5 ) * 0.014 ) * ( 1.0 - far );   // 모따기 + 타일마다 아주 조금 기욺 (반사가 타일마다 갈라짐)
      gPN = normalize( Nm + ax * tq.x + ay * tq.y ); gPO = mix( 1.0, 0.5, grout * ( 1.0 - far ) ); gOv = 1.0;
    } else {                                                                     // 테라조: 시멘트 바탕에 크고 작은 돌 조각 (검정 · 흰 · 회색 · 황토) · 갈아낸 광택
      vec3 ax = abs( Nm.y ) > 0.7 ? vec3( 1.0, 0.0, 0.0 ) : normalize( cross( vec3( 0.0, 1.0, 0.0 ), Nm ) ), ay = abs( Nm.y ) > 0.7 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
      vec2 q = vec2( dot( vTriP, ax ), dot( vTriP, ay ) ); float px = max( fwidth( q ).x, fwidth( q ).y );
      vec3 c = diffuseColor.rgb * 0.97; float chipAll = 0.0;
      for ( int k = 0; k < 2; k ++ ) {
        float cs = k == 0 ? 0.026 : 0.011; vec2 g = q / cs, id = floor( g ), f = fract( g );
        for ( int j = 0; j < 4; j ++ ) {
          vec2 cid = id + step( 0.5, f ) - 1.0 + vec2( float( j / 2 ), float( j - ( j / 2 ) * 2 ) ); vec2 cp = vec2( tHash( cid + float( k ) * 9.1 ), tHash( cid + 4.7 + float( k ) ) ) * 0.8 + 0.1;
          float r = ( 0.18 + 0.27 * tHash( cid + 2.3 ) ) * cs, d = length( ( g - cid - cp ) * cs );
          float on = 1.0 - smoothstep( r - px, r + px, d );
          float pick = tHash( cid + 11.0 + float( k ) );
          vec3 cc = pick < 0.3 ? vec3( 0.06, 0.06, 0.065 ) : pick < 0.55 ? vec3( 0.86, 0.85, 0.82 ) : pick < 0.8 ? vec3( 0.42, 0.41, 0.4 ) : vec3( 0.62, 0.44, 0.27 );
          c = mix( c, cc, on * ( 1.0 - smoothstep( 0.002, 0.006, px ) * 0.7 ) ); chipAll = max( chipAll, on );
        }
      }
      diffuseColor.rgb = c; gPR = uTr.x + 0.05 * chipAll; gPN = Nm; gOv = 1.0;
    }`;
  // 바깥 겉면 (2026-12-09): 노출 콘크리트 = 거푸집 판 줄눈 2.4 × 1.2 · 폼타이 구멍 / 프리캐스트 = 판 2.4 × 2.62 (I동 유닛 높이) 홈 · 판마다 옅은 색 차 / 모든 바깥 벽 = 빗물 자국 · 구석 먼지 (하늘이 보이는 자리만 — 실내는 그대로)
  const FACADE = { concrete_exposed: 1, concrete_rose: 1, precast_white: 2, stucco_white: 3, lime_white: 3, lime_ochre: 3, lime_blue: 3, grc_white: 3, membrane_white: 3 };
  const FAC_GLSL = `
    float fvn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( tHash( i ), tHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( tHash( i + vec2( 0.0, 1.0 ) ), tHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }`;
  const facCode = (k) => `{
      vec3 fx = abs( Nm.y ) > 0.7 || abs( Nm.z ) > abs( Nm.x ) ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 0.0, 1.0 ), fy = abs( Nm.y ) > 0.7 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
      vec2 q = vec2( dot( vTriP, fx ), dot( vTriP, fy ) ), fw = max( fwidth( q ), vec2( 1e-4 ) ); float px = max( fw.x, fw.y ), sd = 1.0 - smoothstep( 0.5, 0.8, abs( Nm.y ) );
      float ext = 1.0;
      #ifdef USE_FOG
        { vec4 sw = skyAt( vFogWorld, vec3( 0.0 ) ); ext = smoothstep( 0.16, 0.42, sw.r ); }
      #endif
      ${k < 3 ? `vec2 cs = ${k === 1 ? "vec2( 2.4, 1.2 )" : "vec2( 2.4, 2.62 )"}, o = ${k === 1 ? "vec2( 0.0 )" : "vec2( 0.0, 2.55 )"}; vec2 g = ( q - o ) / cs, id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * cs; float far2 = smoothstep( 0.1, 0.45, px ), gw = ${k === 1 ? "0.004" : "0.009"};
      float jt = mix( smoothstep( gw * 0.5, gw + fw.x, e.x ) * smoothstep( gw * 0.5, gw + fw.y, e.y ), 0.99, far2 ), kk = mix( 0.35, 1.0, ext ) * sd;
      diffuseColor.rgb *= mix( 1.0, mix( ${k === 1 ? "0.74" : "0.5"}, 1.0, jt ) * ( 0.955 + 0.085 * tHash( id ) ), kk );
      vec2 bv = vec2( f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( vec2( gw ), vec2( gw + ${k === 1 ? "0.01" : "0.02"} ), e ) ) * ${k === 1 ? "0.18" : "0.4"} * ( 1.0 - far2 ) * kk; gPN = normalize( gPN + fx * bv.x + fy * bv.y );
      ${k === 1 ? "{ vec2 h = ( fract( g * vec2( 4.0, 2.0 ) ) - 0.5 ) * 0.6; diffuseColor.rgb *= mix( 1.0, mix( 0.62, 1.0, smoothstep( 0.014, 0.024 + px, length( h ) ) ), ( 1.0 - smoothstep( 0.015, 0.06, px ) ) * kk ); }" : ""}` : ""}
      float run = fvn( vec2( q.x * 2.6, q.y * 0.1 ) ) * 0.6 + fvn( vec2( q.x * 7.3 + 5.0, q.y * 0.23 ) ) * 0.4, big = fvn( vec2( q.x * 0.31, q.y * 0.05 + 2.0 ) ), cl = fvn( q * 0.45 ) * 0.6 + fvn( q * 1.9 ) * 0.4;
      diffuseColor.rgb *= 1.0 + ( vec3( 0.95, 0.94, 0.92 ) - 1.0 ) * ( 0.35 + cl ) * ext;
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.83, 0.815, 0.785 ), smoothstep( 0.48, 0.78, run ) * smoothstep( 0.35, 0.7, big ) * sd * ext * 0.75 );
      gPR = min( 0.97, gPR + 0.06 * run * ext ); gOv = 1.0;
    }`;
  const PU0 = Object.fromEntries(Object.entries(PU).map(([k, v]) => [k, { value: v.value?.clone ? v.value.clone() : 0 }]));   // 반사 구 끔 (멀리서 보는 겉면)
  // 켜로 쌓은 외피의 계단 무늬 (2026-12-09 사용자: 벽 · 슬래브 · 보가 한 덩어리가 아니라 층층이 쌓인 것처럼 보임) — 속 빈 외피(shell)와 그 위 실내 마감(finish)은
  //   높이 0.1m 켜로 잘라 쌓아 만든 것이라 기운 · 굽은 면이 계단이 됨. 꼭짓점마다 둘레 0.45m 안의 같은 쪽 면(반대쪽 = 벽 반대 면은 뺌) 방향을 넓이로 평균해 매끈한 면 방향으로
  const KIND_PO = { finish: -3, skin: -2, wall: -1, objects: 1, shell: 2 };   // 겹친 면 앞뒤: 실내 마감 → 원본 겉면 → 벽 → (가구 · 판 0) → 원본 객체 → 속 빈 외피
  const SMOOTH_KINDS = new Set(new URLSearchParams((window.__MQ ?? location.search)).get("deter") === "1" ? ["shell", "finish"] : []);
  const SMOOTH_DONGS = new Set(new URLSearchParams((window.__MQ ?? location.search)).get("deter") === "0" ? [] : ["B"]);   /* 둥지(B)만 켬 — 0.1m 켜 외피가 가까이서 가로 줄 · 톱니 가장자리로 보였음 (2026-12-10). 주소 ?deter=0 = 끔 */
  const smoothK = (d, k) => SMOOTH_KINDS.has(k) || (SMOOTH_DONGS.has(d) && (k === "shell" || k === "finish"));   /* 기본 끔 — C동 둥근 벽에 얼룩이 생겨서. 모형(interior_glb)을 고치는 것이 맞음. 주소 ?deter=1 = 화면에서 펴 보기 (2026-12-09) */
  // 켜 계단 펴기: 켜 하나(0.1m) 높이의 세로 면(챌판) 위 · 아래 끝 점을 그 가운데 높이로 모음 → 디딤판이 비스듬한 면으로 이어짐 (챌판은 납작해짐)
  //   위나 아래로만 짧은 세로 면이 붙은 점만 (긴 벽 · 위아래로 이어지는 벽 · 수평 판 가운데는 그대로) — 많이 옮겨도 켜 높이의 절반(5cm)
  function deterrace(geo, H = 0.13) {
    const P = geo.attributes.position, I = geo.index ? geo.index.array : null, nf = I ? I.length / 3 : P.count / 3; if (!nf) return 0;
    const vi = (t, k) => (I ? I[t * 3 + k] : t * 3 + k), pk = new Map(), uid = new Int32Array(P.count); let nu = 0;
    for (let v = 0; v < P.count; v++) { const k = Math.round(P.getX(v) * 500) + "," + Math.round(P.getY(v) * 500) + "," + Math.round(P.getZ(v) * 500); let u = pk.get(k); if (u === undefined) { u = nu++; pk.set(k, u); } uid[v] = u; }
    const up = new Float32Array(nu), dn = new Float32Array(nu); const Y = new Float32Array(nu); for (let v = 0; v < P.count; v++) Y[uid[v]] = P.getY(v);
    for (let t = 0; t < nf; t++) {
      const i0 = vi(t, 0), i1 = vi(t, 1), i2 = vi(t, 2), ax = P.getX(i0), ay = P.getY(i0), az = P.getZ(i0), ux = P.getX(i1) - ax, uy = P.getY(i1) - ay, uz = P.getZ(i1) - az, wx = P.getX(i2) - ax, wy = P.getY(i2) - ay, wz = P.getZ(i2) - az;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz); if (nl < 1e-9 || Math.abs(ny / nl) > 0.2) continue;   // 세로 면만
      const y0 = Math.min(ay, ay + uy, ay + wy), y1 = Math.max(ay, ay + uy, ay + wy);
      for (const i of [i0, i1, i2]) { const u = uid[i], y = Y[u]; if (y1 - y > 0.01) up[u] = Math.max(up[u], y1 - y); if (y - y0 > 0.01) dn[u] = Math.max(dn[u], y - y0); }
    }
    const dy = new Float32Array(nu); let n = 0;
    for (let u = 0; u < nu; u++) { if (dn[u] > 0 && up[u] === 0 && dn[u] <= H) { dy[u] = -dn[u] / 2; n++; } else if (up[u] > 0 && dn[u] === 0 && up[u] <= H) { dy[u] = up[u] / 2; n++; } }
    if (n) { for (let v = 0; v < P.count; v++) P.setY(v, P.getY(v) + dy[uid[v]]); P.needsUpdate = true; geo.computeBoundingBox(); geo.computeBoundingSphere(); }
    // 두께 없는 판(같은 세 점 · 반대 방향 삼각형 둘 — 켜를 합칠 때 남은 안쪽 막): 둘 다 지움 (앞뒤가 다른 빛으로 번갈아 보여 점선 · 얼룩이 됐음)
    if (I) { const seen = new Map(), drop = new Uint8Array(nf); let nd = 0;
      for (let t = 0; t < nf; t++) { const a = uid[I[t * 3]], b = uid[I[t * 3 + 1]], c = uid[I[t * 3 + 2]]; if (a === b || b === c || a === c) { drop[t] = 1; nd++; continue; } const k = [a, b, c].sort((x, y) => x - y).join(","), o = seen.get(k); if (o === undefined) seen.set(k, t); else if (!drop[o]) { drop[o] = drop[t] = 1; nd += 2; } }
      if (nd) { const J = new (I.constructor)((nf - nd) * 3); let j = 0; for (let t = 0; t < nf; t++) if (!drop[t]) { J[j++] = I[t * 3]; J[j++] = I[t * 3 + 1]; J[j++] = I[t * 3 + 2]; } geo.setIndex(new THREE.BufferAttribute(J, 1)); }
      geo.userData.deterrace = [n, nd]; }
    return n;
  }
  // 꺾인 모서리를 건너 섞지 않는 법선 (2026-12-12 사용자: H동 외벽이 이상하게 보임) — 모형에 법선이 없어 모서리 꼭짓점의 법선이 45° 기울고, 셰이더가 면과 32° 넘게 어긋난 곳만 면 법선으로 바꿔
  //   벽마다 모서리를 따라 물결 같은 경계가 생겼음. 꼭짓점마다 37° 안으로 같은 쪽을 보는 면만 넓이로 더함 (평평한 벽 = 고른 벽, 둥근 지붕 = 매끈). 면이 많은 조각(곡면)은 예전대로
  const CREASE_KINDS = new Set(["skin", "objects", "shell", "deck", "stair"]), CREASE_MAX = 40000;
  function creaseNormals(geo, cos = 0.8) {
    const P = geo.attributes.position, I = geo.index ? geo.index.array : null, nf = I ? I.length / 3 : P.count / 3; if (!nf || nf > (geo.attributes._gi0 ? 400000 : CREASE_MAX)) return false;          // (빛을 구운 모형은 면을 잘게 나눠 조각마다 면이 많음)
    const ng = I ? geo.toNonIndexed() : geo, Q = ng.attributes.position, n3 = nf * 3, ids = new Int32Array(n3), head = [], next = new Int32Array(n3).fill(-1), map = new Map(), FN = new Float32Array(n3), FU = new Float32Array(n3), N = new Float32Array(n3 * 3);
    for (let v = 0; v < n3; v++) { const k = Math.round(Q.getX(v) * 1000) + "," + Math.round(Q.getY(v) * 1000) + "," + Math.round(Q.getZ(v) * 1000); let u = map.get(k); if (u === undefined) { u = head.length; map.set(k, u); head.push(-1); } ids[v] = u; next[v] = head[u]; head[u] = v; }
    for (let t = 0; t < nf; t++) { const i = t * 3, ax = Q.getX(i), ay = Q.getY(i), az = Q.getZ(i), ux = Q.getX(i + 1) - ax, uy = Q.getY(i + 1) - ay, uz = Q.getZ(i + 1) - az, wx = Q.getX(i + 2) - ax, wy = Q.getY(i + 2) - ay, wz = Q.getZ(i + 2) - az;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1; FN[i] = nx; FN[i + 1] = ny; FN[i + 2] = nz; FU[i] = nx / l; FU[i + 1] = ny / l; FU[i + 2] = nz / l; }
    for (let v = 0; v < n3; v++) { const t = Math.floor(v / 3) * 3, fx = FU[t], fy = FU[t + 1], fz = FU[t + 2]; let x = 0, y = 0, z = 0;
      for (let q = head[ids[v]]; q >= 0; q = next[q]) { const o = Math.floor(q / 3) * 3; if (FU[o] * fx + FU[o + 1] * fy + FU[o + 2] * fz > cos) { x += FN[o]; y += FN[o + 1]; z += FN[o + 2]; } }
      const l = Math.hypot(x, y, z); if (l > 1e-12) { N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l; } else { N[v * 3] = fx; N[v * 3 + 1] = fy; N[v * 3 + 2] = fz; } }
    if (ng !== geo) { for (const k of Object.keys(ng.attributes)) geo.setAttribute(k, ng.attributes[k]); geo.setIndex(null); }
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); return true;
  }
  // 화면에서 빼는 조각 [층, 종류, u0, u1, 높이0, 높이1, v0, v1] (모형 좌표 m — 세 꼭짓점이 모두 든 삼각형): H동 지붕 테라스 가장자리 유리난간 (2026-12-12 사용자: 삭제)
  const STRIP = { H: [["L2", /^(rail|glass)$/, -5.2, -4.95, 3.2, 4.7, -5.4, 0.8]], B: [["*", /^objects$/, -0.17, -0.02, -0.12, 13.7, 4.28, 4.54]] };   // B: 둥지 계단실 한가운데 1층 ~ 지붕까지 혼자 선 강철 막대 (2026-12-13 사용자: 삭제)
  function prepGeo(d, o, kind) {
    // 맨 위 지붕 윗면에 붙은 실내 마감(흰 칠)은 뺌 — 가까이 가면 H동 파란 지붕이 흰색으로 바뀌었음 (2026-12-12)
    if (kind === "finish") { const top = Math.max(...(man.dongs[d].interior.levels || []).map((l) => l.fl ?? l[1] ?? -1e9), -1e9), P = o.geometry.attributes.position, I = o.geometry.index?.array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      if (I && top > -1e8) { const J = []; for (let t = 0; t < I.length; t += 3) { a.fromBufferAttribute(P, I[t]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, I[t + 1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, I[t + 2]).applyMatrix4(o.matrixWorld); const y = Math.min(a.y, b.y, c.y); b.sub(a); c.sub(a); b.cross(c); if (y > top + 2.4 && b.y > 0.7 * b.length()) continue; J.push(I[t], I[t + 1], I[t + 2]); }
        if (J.length < I.length) o.geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(J), 1)); } }
    const L = STRIP[d]?.filter((q) => (q[0] === "*" || o.name.startsWith(q[0] + "__")) && q[1].test(kind)), g = o.geometry;
    if (L?.length) { const P = g.attributes.position, I = g.index ? g.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), J = [], v = new THREE.Vector3(), inn = (i, q) => { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); return v.x > q[2] && v.x < q[3] && v.y > q[4] && v.y < q[5] && v.z > q[6] && v.z < q[7]; };
      for (let t = 0; t < I.length; t += 3) if (!L.some((q) => inn(I[t], q) && inn(I[t + 1], q) && inn(I[t + 2], q))) J.push(I[t], I[t + 1], I[t + 2]);
      if (J.length < I.length) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(J), 1)); }
    if (!g.attributes.normal && !(CREASE_KINDS.has(kind) && !smoothK(d, kind) && creaseNormals(g))) g.computeVertexNormals();
  }
  const QS = new URLSearchParams((window.__MQ ?? location.search)), DET_H = QS.has("dh") ? +QS.get("dh") : 0, CREASE = QS.has("crease") ? (+QS.get("crease") < -1 ? null : +QS.get("crease")) : 0.7;   /* 2026-12-11: 켜 펴기(deterrace)는 끔 — 둥지 3층 천장 띠 위 끝의 0.1m 세로 조각을 접어 톱니를 만들었음. 법선은 꺾인 모서리(약 45° 넘음)를 건너 섞지 않음 — 세로 띠 ↔ 천장 아랫면 빛 번짐. 예전 방식 = ?dh=0.13&crease=-2 */
  function smoothNormals(geo, R = 0.3) {
    if (DET_H > 0) deterrace(geo, DET_H);
    const P = geo.attributes.position, I = geo.index ? geo.index.array : null, nf = I ? I.length / 3 : P.count / 3; if (!nf) return;
    const vi = (t, k) => (I ? I[t * 3 + k] : t * 3 + k), FN = new Float32Array(nf * 3), FU = new Float32Array(nf * 3), FC = new Float32Array(nf * 3), cells = new Map(), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const pk = new Map(), uid = new Int32Array(P.count); let nu = 0; for (let v = 0; v < P.count; v++) { const k = Math.round(P.getX(v) * 500) + "," + Math.round(P.getY(v) * 500) + "," + Math.round(P.getZ(v) * 500); let u = pk.get(k); if (u === undefined) { u = nu++; pk.set(k, u); } uid[v] = u; }
    const UP = new Float32Array(nu * 3), own = new Float32Array(nu * 3); for (let v = 0; v < P.count; v++) { const u = uid[v]; UP[u * 3] = P.getX(v); UP[u * 3 + 1] = P.getY(v); UP[u * 3 + 2] = P.getZ(v); }
    for (let t = 0; t < nf; t++) { a.fromBufferAttribute(P, vi(t, 0)); b.fromBufferAttribute(P, vi(t, 1)); c.fromBufferAttribute(P, vi(t, 2));
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz) || 1;
      FN[t * 3] = nx; FN[t * 3 + 1] = ny; FN[t * 3 + 2] = nz; FU[t * 3] = nx / nl; FU[t * 3 + 1] = ny / nl; FU[t * 3 + 2] = nz / nl;
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3; FC[t * 3] = cx; FC[t * 3 + 1] = cy; FC[t * 3 + 2] = cz;
      for (let k = 0; k < 3; k++) { const u = uid[vi(t, k)]; own[u * 3] += nx; own[u * 3 + 1] += ny; own[u * 3 + 2] += nz; }
      const kk = key(Math.floor(cx / R), Math.floor(cy / R), Math.floor(cz / R)); let L = cells.get(kk); if (!L) cells.set(kk, (L = [])); L.push(t); }
    const N = new Float32Array(P.count * 3), R2 = (R * 1.5) ** 2;
    for (let u = 0; u < nu; u++) {
      const x = UP[u * 3], y = UP[u * 3 + 1], z = UP[u * 3 + 2], ox = own[u * 3], oy = own[u * 3 + 1], oz = own[u * 3 + 2], ol = Math.hypot(ox, oy, oz) || 1, ix = Math.floor(x / R), iy = Math.floor(y / R), iz = Math.floor(z / R); let sx = 0, sy = 0, sz = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const L = cells.get(key(ix + dx, iy + dy, iz + dz)); if (!L) continue;
        for (const t of L) { const qx = FC[t * 3] - x, qy = FC[t * 3 + 1] - y, qz = FC[t * 3 + 2] - z; if (qx * qx + qy * qy + qz * qz > R2) continue;
          if ((FU[t * 3] * ox + FU[t * 3 + 1] * oy + FU[t * 3 + 2] * oz) / ol < -0.2) continue; sx += FN[t * 3]; sy += FN[t * 3 + 1]; sz += FN[t * 3 + 2]; } }
      const l = Math.hypot(sx, sy, sz), nx = l > 1e-9 ? sx / l : ox / ol, ny = l > 1e-9 ? sy / l : oy / ol, nz = l > 1e-9 ? sz / l : oz / ol;
      for (const k of [0, 1, 2]) own[u * 3 + k] = [nx, ny, nz][k];
    }
    if (CREASE === null) {
      for (let v = 0; v < P.count; v++) { const u = uid[v]; N[v * 3] = own[u * 3]; N[v * 3 + 1] = own[u * 3 + 1]; N[v * 3 + 2] = own[u * 3 + 2]; }
      geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); return;
    }
    // 꺾인 모서리 살리기: 삼각형 귀퉁이마다 그 삼각형과 CREASE 안으로 같은 쪽을 보는 이웃 면만 더함 (세로 띠 ↔ 천장 아랫면처럼 꺾인 곳의 빛이 서로 번지지 않게)
    const CN = new Float32Array(nf * 9);
    for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) { const u = uid[vi(t, k)], x = UP[u * 3], y = UP[u * 3 + 1], z = UP[u * 3 + 2], fx = FU[t * 3], fy = FU[t * 3 + 1], fz = FU[t * 3 + 2], ix = Math.floor(x / R), iy = Math.floor(y / R), iz = Math.floor(z / R); let sx = 0, sy = 0, sz = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const L = cells.get(key(ix + dx, iy + dy, iz + dz)); if (!L) continue;
        for (const q of L) { const qx = FC[q * 3] - x, qy = FC[q * 3 + 1] - y, qz = FC[q * 3 + 2] - z; if (qx * qx + qy * qy + qz * qz > R2) continue;
          if (FU[q * 3] * fx + FU[q * 3 + 1] * fy + FU[q * 3 + 2] * fz < CREASE) continue; sx += FN[q * 3]; sy += FN[q * 3 + 1]; sz += FN[q * 3 + 2]; } }
      const l = Math.hypot(sx, sy, sz) || 1; CN[t * 9 + k * 3] = l > 1e-9 ? sx / l : fx; CN[t * 9 + k * 3 + 1] = l > 1e-9 ? sy / l : fy; CN[t * 9 + k * 3 + 2] = l > 1e-9 ? sz / l : fz; }
    const ng = geo.index ? geo.toNonIndexed() : geo; for (const nm of Object.keys(ng.attributes)) if (nm !== "normal") geo.setAttribute(nm, ng.attributes[nm]); geo.setIndex(null);
    geo.setAttribute("normal", new THREE.BufferAttribute(CN, 3)); geo.computeBoundingBox(); geo.computeBoundingSphere();
  }
  function shade(m, kind, inv, far = false) {
    const tri = m.userData.tri, P = m.userData.pbr, T = m.userData.tile, lamp = kind !== "glass" ? 1 : 0, ghost = kind === "door", fixture = m.name === "light" ? 1 : 0, ceil = CEIL.has(m.name) ? 1 : 0;
    const asset = m.name?.startsWith("ph_") ? 1 : 0;                           // Poly Haven 가구 (법선 · UV 가 있음)
    const smooth = m.userData.smooth ? 1 : 0;                                  // 켜로 쌓은 외피 · 마감 = 매끈한 꼭짓점 법선 그대로 (smoothNormals)
    const pend = /ceiling_lamp|industrial_lamp/.test(m.name || "") ? 1 : 0;   // 매단 등 (그 위 천장 등이 그림자 없이 비춰 주황으로 타던 것 → 실내등은 안 받고, 밤에 흰 갓이 빛남)
    const mod = !!(P || T), fac = P && kind !== "furniture" ? FACADE[m.name] || 0 : 0, gi = m.userData.gi ? 1 : 0;                        // gi = 구운 빛 (present/tools/bake_light.py — 꼭짓점마다 하늘 · 해 · 등)
    const prev = m.onBeforeCompile;
    if (!far) m.defines = { ...(m.defines || {}), SKY_IN: "" };                  // 동 안에 있으면 하늘 보임 칸을 안 씀 (실내 빛은 따로)
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r);
      Object.assign(sh.uniforms, far ? PU0 : PU);
      if (tri) { sh.uniforms.uTri = { value: tri.t }; sh.uniforms.uTriS = { value: tri.s }; }
      if (lamp) Object.assign(sh.uniforms, LU, WU);
      if (gi) Object.assign(sh.uniforms, GI);
      if (P) {
        Object.assign(sh.uniforms, ARCH_U);
        Object.assign(sh.uniforms, { uPL: { value: P[0] }, uPS: { value: P[1] }, uPB: { value: new THREE.Vector2(P[2], P[3]) }, uPK: { value: P[4] }, uPR: { value: new THREE.Vector2(P[5], P[6]) }, uPN: { value: P[7] } });
      }
      if (T) Object.assign(sh.uniforms, { uTk: { value: T.k }, uTr: { value: T.r }, uTs: { value: T.s } });
      sh.uniforms.uMInv = { value: inv || new THREE.Matrix4() };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTriP;\nvarying vec3 vTriN;\nvarying vec3 vInW;\nvarying vec3 vMP;\nuniform mat4 uMInv;" + (gi ? "\nattribute vec4 _gi0; attribute vec4 _gi1; varying vec4 vGi0; varying vec4 vGi1;" : "") + (mod ? "\nvarying vec3 vMX; varying vec3 vMY; varying vec3 vMZ;" : ""))
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTriP = position;\nvTriN = normal;" + (gi ? "\nvGi0 = _gi0 * _gi0 * 2.0; vGi1 = _gi1 * _gi1 * 2.0;" : "") + (mod ? "\nvMX = normalMatrix * vec3( 1.0, 0.0, 0.0 ); vMY = normalMatrix * vec3( 0.0, 1.0, 0.0 ); vMZ = normalMatrix * vec3( 0.0, 0.0, 1.0 );" : ""))
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvInW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvMP = ( uMInv * vec4( vInW, 1.0 ) ).xyz;");
      let fs = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uTri;\nuniform vec2 uTriS;\nuniform float uLamp;\nvarying vec3 vTriP;\nvarying vec3 vTriN;\nvarying vec3 vInW;\nvarying vec3 vMP;"
        + PROBE_GLSL + (mod ? MODEL_GLSL : "") + (P ? PBR_GLSL : "") + (fac ? FAC_GLSL : "") + (T ? TILE_GLSL : "") + (lamp ? LAMP_GLSL : "") + (gi ? "\nvarying vec4 vGi0; varying vec4 vGi1; uniform vec3 uGiSky, uGiSun, uGiLamp;" : ""));
      // 반사 구: 환경맵 반사 방향을 지금 실 상자에 맞힘
      fs = fs.replace("#include <envmap_physical_pars_fragment>", THREE.ShaderChunk.envmap_physical_pars_fragment.replace("reflectVec = inverseTransformDirection( reflectVec, viewMatrix );", "reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\treflectVec = pbBox( reflectVec );"));
      // 법선: 모형에 법선이 없어 computeVertexNormals 로 만든 부드러운 법선 — 판 · 상자 모서리에서 면 전체가 비스듬히 칠해지던 것 → 면과 32° 넘게 어긋나면 면 법선
      if (pend) fs = fs.replace("#include <common>", "#include <common>\nfloat gMet = 0.0;").replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n{ vec3 dc = diffuseColor.rgb; float mx = max( dc.r, max( dc.g, dc.b ) ), sa = ( mx - min( dc.r, min( dc.g, dc.b ) ) ) / max( mx, 1e-4 ); gMet = smoothstep( 0.22, 0.45, sa ); metalnessFactor = max( metalnessFactor, gMet * 0.9 ); roughnessFactor = mix( roughnessFactor, 0.28, gMet ); }");
      if (!asset && !smooth) fs = fs.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n{ vec3 nc = cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ); float nl0 = dot( nc, nc ), vl0 = dot( vTriN, vTriN ); vec3 nf = nl0 > 1e-24 ? nc * inversesqrt( nl0 ) : vec3( 0.0, 0.0, 1.0 ); if ( vl0 < 1e-8 || dot( normal, nf ) < 0.85 ) normal = nf; nonPerturbedNormal = normal; }");
      if (tri) fs = fs.replace("#include <map_fragment>", "#include <map_fragment>\n{ vec3 an = abs( vTriN ); vec2 tuv = an.y > 0.62 ? vTriP.xz : ( an.x > an.z ? vec2( vTriP.z, vTriP.y ) : vTriP.xy );\n  diffuseColor.rgb *= texture2D( uTri, tuv * uTriS ).rgb; }");
      if (mod) {
        fs = fs.replace("#include <map_fragment>", `#include <map_fragment>
          gDX = dFdx( vTriP ); gDY = dFdy( vTriP ); gPR = roughness; gPO = 1.0; gOv = 0.0;
          vec3 nfm = normalize( cross( gDX, gDY ) ), smN = normalize( vTriN ); smN *= dot( smN, nfm ) < 0.0 ? -1.0 : 1.0;
          vec3 Nm = dot( smN, nfm ) > ${smooth ? "-2.0" : "0.85"} ? smN : nfm; gPN = Nm;                 // (면 법선 — 카메라 쪽)
          ${P ? `if ( uArchOn > 0.5 ) {
            float L = uPL, sc = uPS, K = uPK; vec2 B = uPB, R = uPR;
            ${ceil ? "if ( Nm.y < -0.6 ) { L = 2.0; sc = 1.6; K = 0.7; B = vec2( 0.9, 1.1 ); R = vec2( 0.7, 0.92 ); diffuseColor.rgb = vec3( 0.8, 0.795, 0.78 ); }" : ""}
            TS T = triP( L, vTriP, Nm, sc );
            diffuseColor.rgb *= mix( 1.0, clamp( T.d, B.x, B.y ), K );
            gPR = mix( R.x, R.y, T.a.g ); gPN = normalize( mix( Nm, T.n, uPN ) ); gPO = mix( 1.0, T.a.r, 0.45 ); gOv = 1.0;
            ${fac ? facCode(fac) : ""}
          }` : TILE_MAP}`)
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif ( gOv > 0.5 ) roughnessFactor = gPR;")
          .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif ( gOv > 0.5 ) normal = normalize( vMX * gPN.x + vMY * gPN.y + vMZ * gPN.z );")
          .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gPO; reflectedLight.indirectSpecular *= mix( 1.0, gPO, 0.5 );");
      }
      // 반사율 상한 0.8 (실측 흰 칠 ≈ 0.8 — 모형의 흰색 0.92 ~ 0.96 이 너무 밝아 실내가 하얗게 뜨던 것)
      if (!fixture) fs = fs.replace("#include <color_fragment>", "#include <color_fragment>\n{ float alb = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ); if ( alb > 0.8 ) diffuseColor.rgb *= 0.8 / alb; }");
      if (lamp) fs = fs.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        {
          const float gLit = ${gi ? "0.0" : "1.0"};                                 // 구운 빛이 있으면 등 · 창의 확산 빛은 그 안에 들어 있음
          vec3 nW = inverseTransformDirection( normal, viewMatrix ), Vw = normalize( cameraPosition - vInW );
          float sh = mix( 8.0, 400.0, pow( 1.0 - clamp( roughnessFactor, 0.0, 1.0 ), 2.0 ) ), sk = ( 1.0 - roughnessFactor ) * ( 1.0 - roughnessFactor );
          for ( int i = 0; i < ${NL}; i ++ ) {
            if ( i >= uLn || ${pend ? "true" : "false"} ) break;
            vec4 lp = uLp[ i ], lb = uLb[ i ];
            if ( vMP.x < lb.x || vMP.x > lb.z || vMP.z < lb.y || vMP.z > lb.w || vInW.y > lp.y + 0.15 || vInW.y < lp.y - 4.2 ) continue;
            vec3 d = lp.xyz - vInW; float r2 = dot( d, d ), q = r2 / ( lp.w * lp.w );
            if ( q > 1.0 ) continue;
            vec3 l = d * inversesqrt( r2 ); float nl = max( dot( nW, l ), 0.0 ), win = ( 1.0 - q ) * ( 1.0 - q );
            float a = uLi * nl * win / ( r2 + 1.0 ) * mix( 0.3, 1.0, smoothstep( 0.3, 0.9, l.y ) ) * smoothstep( -0.05, 0.25, l.y );   // (등보다 위 · 같은 높이 = 천장은 안 비춤)
            reflectedLight.directDiffuse += diffuseColor.rgb * uLc * a * gLit;
            reflectedLight.directSpecular += uLc * a * pow( max( dot( nW, normalize( l + Vw ) ), 0.0 ), sh ) * sk * 0.5;
          }
          if ( uAq.w > 0.0 ) { vec2 ao = vMP.xz - uAq.xy; float ar = length( ao ); if ( ar > 1.5 && ar < 3.4 ) { vec3 nM = ( uMInv * vec4( nW, 0.0 ) ).xyz; float nl = max( 0.0, 0.35 - 0.65 * dot( nM.xz, ao ) / ar ); reflectedLight.directDiffuse += diffuseColor.rgb * mix( vec3( 0.07, 0.30, 0.46 ), vec3( 0.28, 0.62, 0.70 ), smoothstep( 4.0, 24.0, vMP.y ) ) * uAq.w * nl * uAq.z / ar; } }
          // 창 빛 (그 실 상자 안)
          if ( gLit > 0.5 && uWn > 0 && vMP.x > uWbox.x && vMP.x < uWbox.z && vMP.z > uWbox.y && vMP.z < uWbox.w && vMP.y > uWy.x && vMP.y < uWy.y ) {
            float E = 0.0;
            for ( int i = 0; i < ${NW}; i ++ ) {
              if ( i >= uWn ) break;
              vec3 c = uWp[ i ] - vInW, s = uWs[ i ], t = uWt[ i ];
              vec3 r0 = normalize( c - s - t ), r1 = normalize( c + s - t ), r2 = normalize( c + s + t ), r3 = normalize( c - s + t );
              vec3 F = wEdge( r0, r1 ) + wEdge( r1, r2 ) + wEdge( r2, r3 ) + wEdge( r3, r0 );
              if ( dot( F, c ) < 0.0 ) F = -F;
              float l = length( F );
              E += max( ( l * l + dot( F, nW ) ) / ( l + 1.0 ), 0.0 );
            }
            reflectedLight.directDiffuse += diffuseColor.rgb * uWl * E;
            reflectedLight.indirectDiffuse *= 1.0 - uWamb;                       // (반사 구가 찍은 창 빛과 겹치지 않게 — 그 몫을 덜고 자리마다 다시 더함)
          }
          ${gi ? `{ vec3 gE = uGiSky * vGi0.rgb + uGiSun * vGi0.a + uGiLamp * vGi1.rgb; gE = max( gE, uGiSky * 0.22 + uGiLamp * 0.06 );   gE = mix( vec3( dot( gE, vec3( 0.3, 0.59, 0.11 ) ) ), gE, 0.55 );   /* 구운 빛의 빛깔은 절반만 (C동 4층 천장의 보라 · 파랑 얼룩 — 2026-12-12) */ /* (2026-12-09: 넓은 벽의 들쭉날쭉한 검은 얼룩 — 꼭짓점 빛이 벽 속에서 구워진 곳) 바닥값 */ reflectedLight.indirectDiffuse = material.diffuseColor * gE; float gl = dot( gE, vec3( 0.3, 0.59, 0.11 ) ) / max( dot( uGiSky, vec3( 0.3, 0.59, 0.11 ) ), 0.02 ); reflectedLight.indirectSpecular *= clamp( 0.12 + gl * 1.6, 0.0, 1.0 ); }` : ""}
          // 실내: 반사 구가 있으면 그 방의 빛 그대로 (없으면 하늘 반사를 줄이고 바깥 하늘 · 땅 빛깔(파랑 · 갈색)을 덜고 천장에 바닥 튐)
          reflectedLight.indirectSpecular *= mix( 1.0, mix( 0.45, 1.0, uPbOn ), uInK );
          { vec3 idf = reflectedLight.indirectDiffuse; float il = dot( idf, vec3( 0.299, 0.587, 0.114 ) );
            reflectedLight.indirectDiffuse = mix( idf, vec3( il ) * vec3( 1.02, 1.0, 0.97 ), ${gi ? "0.15 *" : "1.0 *"} mix( 0.65, 0.55, uPbOn ) * uInK ) * ( 1.0 + uInK * mix( 0.6, 0.2, uPbOn ) * max( -nW.y, 0.0 ) ); }   // (반사 구가 찍을 때마다 베이지 벽 빛이 다시 튀어 세피아로 짙어지던 것 → 빛깔을 반 넘게 덜어 끊음)
        }`);
      if (fixture) fs = fs.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLe;");
      if (ghost) fs = fs.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n{ float dc = distance( vInW, cameraPosition ); if ( dc < 1.7 && fract( dot( gl_FragCoord.xy, vec2( 0.7548, 0.5698 ) ) ) > smoothstep( 0.9, 1.7, dc ) ) discard; }");
      if (lamp) fs = fs.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLamp * 0.07;"
        + (pend ? "\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.86, 0.7 ) * smoothstep( 0.3, 0.6, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * ( 1.0 - gMet ) * ( 0.1 + 2.4 * uLamp );" : ""));   // 밤 · 비 오는 날 실내등 (빛을 더하지 않고 — 재질 셰이더가 다시 만들어지지 않게)
      // 계산이 안 되는 점(방향 0 인 실 같은 조각)이 번짐 · 그늘을 거쳐 검은 네모로 커지던 것 (2026-12-12 — 층 연 B동 화장실 벽 타일) → 여기서 막음
      fs = fs.replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = vec3( gl_FragColor.r > 0.0 ? min( gl_FragColor.r, 200.0 ) : 0.0, gl_FragColor.g > 0.0 ? min( gl_FragColor.g, 200.0 ) : 0.0, gl_FragColor.b > 0.0 ? min( gl_FragColor.b, 200.0 ) : 0.0 );");
      sh.fragmentShader = fs;
    };
    m.customProgramCacheKey = () => `interior12|${fac}|${far ? 1 : 0}|${gi}|${tri ? 1 : 0}|${P ? 1 : 0}|${T ? 1 : 0}|${lamp}|${ghost ? 1 : 0}|${fixture}|${ceil}|${asset}|${pend}|${smooth}`;
    fogify(m);
  }
  // 천 = 결 광택(sheen) · 마루 = 클리어코트 → MeshPhysicalMaterial 로 바꿔 만듦 (그 밖은 glTF 재질 복제)
  //   설명 json 의 재질 분류(md — tools/interior_materials.py classify: class · like · coat · sheen)가 있으면 이름을 몰라도 같은 처리:
  //   도기(변기 · 세면대 · 옹기) · 광택 도장(배관 · 칠한 철골 · 캡슐) = 클리어코트, like 가 천 · 마루인 재질 = 천 · 마루처럼. 사진 질감 · 절차 타일로 그리는 재질에는 코팅을 더 얹지 않음
  //   [거칠기, 금속, 클리어코트, 결 광택(sheen), 요철]  — 가죽 소파 = 얇은 코팅 · 칠한 나무 · 바니시 탁자 = 코팅 · 철제 선반 = 반금속 · 잎 = 결 광택
  const ASSET = { sofa_02: [0.45, 0, 0.22, 0, 1.0], modern_arm_chair_01_0: [0.5, 0, 0.3, 0, 0.6], modern_arm_chair_01_1: [0.85, 0, 0, 1, 1.2],
    round_wooden_table_02: [0.48, 0, 0.4, 0, 0.6], wooden_table_02: [0.55, 0, 0.3, 0, 0.8], modern_coffee_table_01: [0.45, 0, 0.4, 0, 0.6], side_table_01: [0.5, 0, 0.35, 0, 0.6], dining_table: [0.55, 0, 0.3, 0, 0.8],
    painted_wooden_chair_01: [0.62, 0, 0.12, 0, 0.8], wooden_display_shelves_01: [0.62, 0, 0.1, 0, 0.8], steel_frame_shelves_01: [0.5, 0.35, 0, 0, 0.5],
    modern_ceiling_lamp_01: [0.38, 0, 0.35, 0, 0.3], hanging_industrial_lamp: [0.42, 0.45, 0, 0, 0.5], hanging_picture_frame_02: [0.5, 0, 0.2, 0, 0.4], CashRegister_01: [0.5, 0.1, 0.25, 0, 0.4], potted_plant_04: [0.7, 0, 0, 0.7, 0.8] };
  function assetMat(src, md) {
    const id = md?.model || src.name.replace(/^ph_/, "").replace(/_\d+$/, ""), a = ASSET[src.name.replace(/^ph_/, "")] || ASSET[id] || [0.55, 0, 0.15, 0, 0.6];
    const m = new THREE.MeshPhysicalMaterial({ name: src.name, color: src.color.clone(), map: src.map, roughness: a[0], metalness: a[1], transparent: src.transparent, opacity: src.opacity, alphaTest: src.alphaTest || 0 });
    if (a[2] > 0) { m.clearcoat = a[2]; m.clearcoatRoughness = 0.18; }
    if (a[3] > 0) { m.sheen = a[3]; m.sheenRoughness = 0.5; m.sheenColor = new THREE.Color(1, 1, 1).lerp(src.color, 0.5); }
    if (src.map && a[4] > 0) { m.bumpMap = src.map; m.bumpScale = a[4]; }
    m.userData.asset = id;
    return m;
  }
  function makeMat(src, md) {
    if (src.name?.startsWith("ph_")) return assetMat(src, md);
    const known = PBR[src.name] || TILE[src.name] || PBR[md?.like] || TILE[md?.like];
    const fab = FABRIC.has(src.name) || FABRIC.has(md?.like) || (!known && md?.sheen > 0);
    const coat = COAT.has(src.name) || COAT.has(md?.like) ? 0.45 : (!known && md?.coat > 0 ? Math.min(1, md.coat) : 0);
    if (!fab && !coat) return src.clone();
    const m = new THREE.MeshPhysicalMaterial({ name: src.name, color: src.color.clone(), roughness: src.roughness, metalness: src.metalness, map: src.map, transparent: src.transparent, opacity: src.opacity });
    if (fab) { m.sheen = md?.sheen ?? 1.0; m.sheenRoughness = md?.sheen_rough ?? 0.55; m.sheenColor = src.color.clone().lerp(new THREE.Color(1, 1, 1), 0.3); }
    else { m.clearcoat = coat; m.clearcoatRoughness = md?.coat_rough ?? 0.12; }
    return m;
  }
  // 반사 구 찍기
  const PB = { rt: null, cam: null, gen: null, tex: null, key: "", t: -1e9, on: null, ready: false, ms: 0 };
  const PROBE_LAYER = 5;
  function probeInit() {
    if (PB.rt) return true;
    if (!renderer) return false;
    PB.rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    PB.cam = new THREE.CubeCamera(0.05, 600, PB.rt);
    for (const c of PB.cam.children) c.layers.set(PROBE_LAYER);
    PB.gen = new THREE.PMREMGenerator(renderer);
    return true;
  }
  function probeCapture(D, w) {
    if (!probeInit() || !w.room?.ring || !w.lv) return false;
    const t0 = performance.now();
    scene.traverse((o) => { if (o.isLight) o.layers.enable(PROBE_LAYER); });     // (빛 차림이 화면과 같아야 재질 셰이더가 다시 안 만들어짐)
    env?.sky?.layers.enable(PROBE_LAYER);
    const r = w.room, L = w.lv, xs = r.ring.map((p) => p[0]), ys = r.ring.map((p) => p[1]);
    const y0 = L.fl, y1 = L.fl + Math.max(2.1, r.ch || (L.top - L.fl) - 0.25);
    PU.uPbMin.value.set(Math.min(...xs), y0, Math.min(...ys)); PU.uPbMax.value.set(Math.max(...xs), y1, Math.max(...ys));
    const pm = new THREE.Vector3(r.c?.[0] ?? (PU.uPbMin.value.x + PU.uPbMax.value.x) / 2, Math.min(y0 + 1.45, y1 - 0.3), r.c?.[1] ?? (PU.uPbMin.value.z + PU.uPbMax.value.z) / 2);
    PU.uPbPos.value.copy(pm); PU.uPbRot.value.setFromMatrix4(D.M);
    const sm = renderer.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate;
    sm.autoUpdate = false; sm.needsUpdate = false;
    try { PB.cam.position.copy(pm).applyMatrix4(D.M); PB.cam.updateMatrixWorld(true); PB.cam.update(renderer, scene); PB.tex = PB.gen.fromCubemap(PB.rt.texture, PB.tex); }
    catch (e) { console.warn("[발표] 실 반사 구를 못 찍음", e); return false; }
    finally { sm.autoUpdate = au; sm.needsUpdate = nu; }
    PB.ms = performance.now() - t0; PB.ready = true;
    return true;
  }
  function probeSet(D, on) {
    if (!D || (PB.on === D && on) || (!on && PB.on !== D)) { PU.uPbOn.value = on && PB.ready ? 1 : 0; return; }
    for (const m of D.mats || []) { m.envMap = on ? PB.tex.texture : null; m.envMapIntensity = 1.0; }
    PB.on = on ? D : null; PU.uPbOn.value = on ? 1 : 0;
  }
  function probeStep(D, w) {
    if (!D || PB.off) { if (PB.on) probeSet(PB.on, false); PB.key = ""; return; }
    const key = st.inside && w?.room?.ring ? `${D.d}|${w.lv?.i}|${w.room.name}` : "";
    if (!key) { if (PB.on) probeSet(PB.on, false); PB.key = ""; return; }
    const night = Math.round((U.uLamp?.value || 0) * 10);
    if ((key !== PB.key && st.t - PB.t > 0.35) || st.t - PB.t > 40 || night !== PB.night) {   // (실이 바뀔 때 · 밤낮이 바뀔 때 · 40초마다 — 한 번 10 ~ 30ms)
      if (probeCapture(D, w)) { PB.key = key; PB.t = st.t; PB.night = night; probeSet(D, true); if (!PB.logged) { PB.logged = true; log(`실 반사 구 ${PB.ms.toFixed(1)}ms (첫 번)`); } }
      else PB.t = st.t;
    }
  }

  // B동 캐노피의 흰 얼룩 (2026-12-12 사용자): 모형의 '속 빈 외피'(흰 미장)가 빨간 캐노피 겉면과 같은 자리에 있어 겉면이 빠진 곳마다 흰색이 비침
  //   → 빨간 겉면에서 1.4m 안이고 흰 겉면보다 빨간 겉면에 가까운 외피 면은 캐노피 재질로 (꼭짓점 · 구운 빛은 그대로, 실 안쪽은 실내 마감이 따로 덮음)
  function canopyShell(d, root) {
    if (d !== "B") return; const L = []; root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh) L.push(o); }); const C = 0.35, key = (x, y, z) => (Math.round(x / C) + 512) * 1048576 + (Math.round(y / C) + 512) * 1024 + Math.round(z / C) + 512, v = new THREE.Vector3(), w = new THREE.Vector3(), G = { red: new Map(), white: new Map() };
    const tri = (o, f) => { const P = o.geometry.attributes.position, I = o.geometry.index, n = (I ? I.count : P.count) / 3; for (let t = 0; t < n; t++) { v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(w.fromBufferAttribute(P, I ? I.getX(t * 3 + k) : t * 3 + k)); f(v.multiplyScalar(1 / 3).applyMatrix4(o.matrixWorld), t, I); } };
    const skin = (re) => L.filter((o) => o.name.split("__")[1] === "skin" && re.test(o.material.name)), red = skin(/^steel_red/), white = skin(/^grc_white/); if (!red.length) return;
    for (const [k, A] of [["red", red], ["white", white]]) for (const o of A) { const P = o.geometry.attributes.position, I = o.geometry.index, n = (I ? I.count : P.count) / 3, A3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];   // 겉면 위에 0.2m 마다 점 (큰 평면은 가운데 점 하나로는 멀게 재짐)
      for (let t = 0; t < n; t++) { for (let j = 0; j < 3; j++) A3[j].fromBufferAttribute(P, I ? I.getX(t * 3 + j) : t * 3 + j).applyMatrix4(o.matrixWorld); if (A3[0].z > 3.4 && A3[1].z > 3.4 && A3[2].z > 3.4) continue; const m = Math.min(40, Math.max(1, Math.ceil(Math.max(A3[0].distanceTo(A3[1]), A3[1].distanceTo(A3[2]), A3[2].distanceTo(A3[0])) / 0.2)));
        for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const a0 = i / m, b0 = j / m, c0 = 1 - a0 - b0, x = A3[0].x * a0 + A3[1].x * b0 + A3[2].x * c0, y = A3[0].y * a0 + A3[1].y * b0 + A3[2].y * c0, z = A3[0].z * a0 + A3[1].z * b0 + A3[2].z * c0, q = key(x, y, z), a = G[k].get(q); a ? a.push(x, y, z) : G[k].set(q, [x, y, z]); } } }
    // 가장 가까운 겉면까지 (칸을 바깥으로 넓혀 가며 1.4m 까지)
    const near = (g, p) => { let b = 1.96; for (let R = 0; R <= 4; R++) { if (b < ((R - 1) * C) ** 2 && R > 1) break; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== R) continue; const a = g.get(key(p.x + i * C, p.y + j * C, p.z + k * C)); if (a) for (let n = 0; n < a.length; n += 3) { const d = (a[n] - p.x) ** 2 + (a[n + 1] - p.y) ** 2 + (a[n + 2] - p.z) ** 2; if (d < b) b = d; } } } return b; };
    let moved = 0, cut = 0; for (const o of L) { const fin = /__finish__/.test(o.name); if (!(fin || /__shell__/.test(o.name)) || !/white/.test(o.material.name)) continue; const a = [], b = [];   /* (2026-12-13 새 모형: 겉면이 다 붙어 나와 한 뼘 안의 틈만 — 1.4m 로 두면 옆 흰 바닥까지 톱니로 물들었음, 속 마감은 겉으로 뚫고 나온 조각만) */ tri(o, (p, t, I) => { const r = p.z < 3.0 ? near(G.red, p) : 9 /* 캐노피 · 사무실 상자 쪽만 — 로비(v 3 넘는 곳)까지 하면 유리 너머가 톱니로 물듦 */, T = r < (fin ? 0.004 : p.x < -7.6 && p.y > 2.2 && p.y < 3 && p.z > -1.4 && p.z < 1.8 ? 1.0 /* 사무실 상자 지붕 서쪽 끝 (겉면이 빠진 0.3㎡) */ : 0.04) && r < near(G.white, p) ? b : a; for (let k = 0; k < 3; k++) T.push(I ? I.getX(t * 3 + k) : t * 3 + k); }); if (!b.length) continue; if (fin) { const q = new THREE.BufferGeometry(); for (const k in o.geometry.attributes) q.setAttribute(k, o.geometry.attributes[k]); q.setIndex(a); o.geometry = q; cut += b.length / 3; continue; }
      const g = new THREE.BufferGeometry(); for (const k in o.geometry.attributes) g.setAttribute(k, o.geometry.attributes[k]); g.setIndex(b); const g0 = g.clone(); g0.setIndex(a); const m = new THREE.Mesh(g, red[0].material.clone()); m.name = o.name.replace(/__shell__.*/, "__shell__steel_red"); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); o.parent.add(m); o.geometry = g0; moved += b.length / 3; }
    root.updateMatrixWorld(true); log(`${d}동 캐노피 속 외피 ${moved}면을 캐노피 재질로 · 뚫고 나온 속 마감 ${cut}면 뺌`);
  }
  async function load(d) {
    if (st.cache.has(d)) return st.cache.get(d);
    if (st.loading.has(d)) return st.loading.get(d);
    const e = man.dongs[d].interior;
    const job = (async () => {
      const t0 = performance.now();
      const [meta, root] = await Promise.all([fetch(e.json).then((r) => r.json()), loadGLB(bakedOK(e) ? e.baked : e.glb)]); if (!root.userData.cooked) canopyShell(d, root);
      const M = placeM(e.place), inv = M.clone().invert();
      const group = new THREE.Group(); group.name = `${d}동 내부`; group.matrixAutoUpdate = false; group.matrix.copy(M);
      const col = [], kinds = {}, mats = [];
      const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      for (const o of meshes) {
        const kind = (o.name.split("__")[1] || "objects").replace(/_\d+$/, "");
        if (kind === "cap" || (meta.ride && o.material.name === "ground")) continue;                                          // 층 사이 덮개 = 보기 화면의 층 분해에서만 쓰는 것 — 여기서 그리면 계단 구멍 · 트인 곳을 막음 (2026-12-08 A동 4 → 5층 계단)
        kinds[kind] = (kinds[kind] || 0) + 1;
        if (!root.userData.cooked) prepGeo(d, o, kind);
        const sm = smoothK(d, kind); if (sm && !root.userData.cooked) smoothNormals(o.geometry);
        if (d === "B" && /^steel_red/.test(o.material.name) && (kind === "skin" || kind === "shell")) {   // 둥지 캐노피 = 브릿지 캐노피 띠와 같은 재질 (2026-12-13 사용자: 이음매가 티 남 — 내부 모형 쪽 반광 재질이 브릿지 칠과 달랐음)
          const g = o.geometry, n = g.attributes.position.count, C = new Uint8Array(n * 3), cr = Math.round(SYN_RED.r * 0.8 * 255), cg = Math.round(SYN_RED.g * 0.8 * 255), cb = Math.round(SYN_RED.b * 0.8 * 255); for (let i = 0; i < n; i++) { C[i * 3] = cr; C[i * 3 + 1] = cg; C[i * 3 + 2] = cb; }
          g.setAttribute("color", new THREE.BufferAttribute(C, 3, true)); g.setAttribute("aKind", new THREE.BufferAttribute(new Uint8Array(n).fill(8), 1)); if (!g.attributes.normal) g.computeVertexNormals();
          o.material = worldMats().paint; o.castShadow = o.receiveShadow = true; o.userData.kind = kind; o.userData.src = "steel_red"; o.parent.remove(o); o.position.set(0, 0, 0); o.matrixAutoUpdate = false; o.matrix.copy(o.matrixWorld); group.add(o); col.push(o); continue; }
        const m = makeMat(o.material, meta.materials?.[o.material.name]); m.side = THREE.DoubleSide; mats.push(m); o.layers.enable(PROBE_LAYER); m.userData.smooth = sm;
        triplanar(m, meta.materials?.[m.name]);
        if (m.opacity < 1 || m.transparent || kind === "glass") { m.transparent = true; m.depthWrite = false; noEdge(m); }
        if (kind === "floor") { m.polygonOffset = true; m.polygonOffsetFactor = -1; }
        else if (KIND_PO[kind]) { m.polygonOffset = true; m.polygonOffsetFactor = Math.sign(KIND_PO[kind]) * 0.5; m.polygonOffsetUnits = KIND_PO[kind] * 2; }   // 같은 자리 겹친 면은 이 순서로 앞 (D동 8층 타일 벽 ↔ 보가 계단 얼룩으로 번갈아 보였음 — 2026-12-10)
        m.userData.gi = !!o.geometry.attributes._gi0; shade(m, kind, inv);
        o.material = m; o.castShadow = kind !== "glass"; o.receiveShadow = true;
        o.userData.kind = kind; o.userData.src = o.material.name;
        o.parent.remove(o); o.position.set(0, 0, 0); o.matrixAutoUpdate = false;
        o.matrix.copy(o.matrixWorld); group.add(o);                           // (glb 노드 변환을 펴서 그룹 아래로)
        if (kind !== "door" && kind !== "frame") col.push(o);                  // (문틀 · 창틀에는 안 부딪힘 — 폭 0.86m 문에서 어깨가 걸렸음, 유리 · 벽이 막아 줌)
      }
      group.updateMatrixWorld(true);
      if (d === "B" && !root.userData.cooked) { const A = group.children.filter((o) => o.userData.src === "steel_red"), Bm = []; scene.traverse((o) => { if (o.isMesh && /^L8 paint/.test(o.name)) Bm.push(o); }); const n = weldNormals(A, Bm); if (n) log(`B동 내부 캐노피 ↔ L8 이음매 법선 ${n}점`); }
      window.__cookHook?.(d, 'in', group.children);
      const merged = mergeFurniture(group);
      const lamps = findLamps(meta, meshes.filter((o) => o.material.name === "light"), e.place.z0);
      const wins = findWindows(meta, meshes.filter((o) => o.material.name === "glass"));
      // 지하층: 1층 FL 아래 층이 지형보다 낮으면 건물 안에서는 지형 높이장을 끔
      const b = meta.bounds || [[-10, 0, -10], [10, 10, 10]], corners = [];
      for (const x of [b[0][0], b[1][0]]) for (const z of [b[0][2], b[1][2]]) corners.push(new THREE.Vector3(x, 0, z).applyMatrix4(M));
      const box = new THREE.Box3().setFromPoints(corners); box.min.y = e.place.z0 + b[0][1]; box.max.y = e.place.z0 + b[1][1];
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, gAt = field?.at?.(cx, cz) ?? e.place.z0;
      const basement = (meta.levels || []).some((l) => e.place.z0 + l.fl < gAt - 1.2);
      const D = { d, e, meta, M, inv, group, col, box, basement, kinds, lamps, wins, mats, added: false, on: false, loose: merged[2] };
      if (e.spirals?.some((q) => q.tank)) D.aq = createAquarium({ parent: group, M4: M });      // D동 원통 탑 = 수직 아쿠아리움
      log(`${d}동 내부 모형 — 조각 ${meshes.length} · 가구 ${merged[0]} → ${merged[1]} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(" · ")})${basement ? " · 지하층" : ""} · 등 ${lamps.length} · 창 ${wins.length} ${JSON.stringify(st.wst)} · ${Math.round(performance.now() - t0)}ms`);
      st.cache.set(d, D); st.loading.delete(d);
      // 오래된 것 정리 (켜져 있지 않은 것만)
      const old = [...st.cache.keys()].filter((k) => k !== d && !st.cache.get(k).on);
      while (st.cache.size > KEEP && old.length) dispose(old.shift());
      return D;
    })().catch((err) => { st.loading.delete(d); console.warn(`[발표] ${d}동 내부 모형을 못 읽음`, err); hud?.toast?.(`${d}동 내부 모형을 못 읽었습니다`); return null; });
    st.loading.set(d, job);
    return job;
  }
  // 등 자리: 재질 light 꼭짓점을 0.45m 안끼리 묶어 가운데 (등 밑 5cm), 그 등이 든 실의 윤곽 상자 (모형 = 건물 축 좌표)
  function findLamps(meta, ms, z0) {
    const W = new THREE.Vector3(), Lc = new THREE.Vector3(), cl = [], grid = new Map(), key = (x, y, z) => `${Math.floor(x / 0.5)},${Math.floor(y / 0.5)},${Math.floor(z / 0.5)}`;
    for (const o of ms) {
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        Lc.fromBufferAttribute(pos, i).applyMatrix4(o.matrix);             // 모형 좌표 (u, h, v)
        const kx = Math.floor(Lc.x / 0.5), ky = Math.floor(Lc.y / 0.5), kz = Math.floor(Lc.z / 0.5);
        let hit = null;
        for (let a = -1; a <= 1 && !hit; a++) for (let b = -1; b <= 1 && !hit; b++) for (let c = -1; c <= 1 && !hit; c++)
          for (const k of grid.get(`${kx + a},${ky + b},${kz + c}`) || []) { if (Math.hypot(k.x - Lc.x, k.y - Lc.y, k.z - Lc.z) < 0.45) { hit = k; break; } }
        if (!hit) { hit = { x: Lc.x, y: Lc.y, z: Lc.z, sx: 0, sz: 0, n: 0, lo: 1e9 }; cl.push(hit); const kk = key(Lc.x, Lc.y, Lc.z); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(hit); }
        hit.sx += Lc.x; hit.sz += Lc.z; hit.n++; hit.lo = Math.min(hit.lo, Lc.y);
      }
    }
    const inRing = (r, u, v) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > v) !== (yj > v) && u < (xj - xi) * (v - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
    const lv = meta.levels || [];
    return cl.map((k) => {
      const u = k.sx / k.n, v = k.sz / k.n, h = k.lo - 0.05;
      const L = [...lv].reverse().find((l) => h > l.fl + 0.3) || lv[0];
      const room = (meta.rooms || []).find((r) => r.level === L?.i && r.ring && inRing(r.ring, u, v));
      let box = [u - 3, v - 3, u + 3, v + 3];
      if (room) { const xs = room.ring.map((p) => p[0]), ys = room.ring.map((p) => p[1]); box = [Math.min(...xs) - 0.18, Math.min(...ys) - 0.18, Math.max(...xs) + 0.18, Math.max(...ys) + 0.18]; }
      return { m: new THREE.Vector3(u, h, v), box, room: room?.name || null, w: new THREE.Vector3() };
    });
  }
  // 창: 재질 glass 조각을 같은 평면(세로 = 방향 5° 칸 · 수평 = 천창, 평면 거리 0.2m 칸)끼리, 서로 0.12m 안으로 붙은 것끼리 묶어 사각형 (모형 좌표 — 창틀 · 멀리언으로 나뉜 유리도 한 창)
  //   바깥 창만 — 한쪽 0.6m 는 실 안 · 다른 쪽은 실 밖 (실 사이 유리문 · 샤워 칸막이 = 빼기), 바닥에서 1.3m 안 되는 유리(난간) 빼기
  function findWindows(meta, ms) {
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    const groups = new Map(); st.wst = { tri: 0, slant: 0, comp: 0, small: 0, rail: 0, both: 0, none: 0, hNo: 0 };
    for (const o of ms) {
      const pos = o.geometry.attributes.position, idx = o.geometry.index, nt = Math.floor((idx ? idx.count : pos.count) / 3), vi = (k) => (idx ? idx.getX(k) : k);
      for (let t = 0; t < nt; t++) {
        A.fromBufferAttribute(pos, vi(3 * t)).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, vi(3 * t + 1)).applyMatrix4(o.matrix); C.fromBufferAttribute(pos, vi(3 * t + 2)).applyMatrix4(o.matrix);
        n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A)); const ar = n.length() / 2; if (ar < 2e-4) continue; n.normalize();
        let key;
        if (Math.abs(n.y) > 0.85) { key = "h"; n.set(0, 1, 0); }
        else if (Math.abs(n.y) < 0.3) { n.y = 0; n.normalize(); let a = Math.atan2(n.z, n.x); if (a < 0) { a += Math.PI; n.negate(); } key = "v" + (Math.round(a / (Math.PI / 36)) % 36); }
        else { st.wst.slant++; continue; }
        st.wst.tri++;
        const kd = key + "|" + Math.round(n.dot(A) / 0.2);
        let G = groups.get(kd); if (!G) groups.set(kd, (G = { n: n.clone(), h: key === "h", tri: [] }));
        G.tri.push(A.clone(), B.clone(), C.clone(), ar);
      }
    }
    const lv = meta.levels || [], rooms = meta.rooms || [];
    const levelAt = (h) => [...lv].reverse().find((l) => l.fl <= h + 0.05) || null;
    const OUTDOOR = /테라스|마당|발코니|옥상|데크|외부|노천/;                     // (밖에 면한 실 — 그쪽은 바깥으로 봄)
    const roomAt = (u, h, v) => { const L = levelAt(h); const r = L ? rooms.find((q) => q.level === L.i && q.ring && inRing(u, v, q.ring)) || null : null; return r && (r.use === "테라스" || OUTDOOR.test(r.name)) ? null : r; };
    const out = [];
    for (const G of groups.values()) {
      const nn = G.n, sx = G.h ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(UP, nn).normalize(), tx = G.h ? new THREE.Vector3(0, 0, 1) : UP.clone();
      const T = [];
      for (let i = 0; i < G.tri.length; i += 4) {
        let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9, d = 0;
        for (let k = 0; k < 3; k++) { const p = G.tri[i + k], a = p.dot(sx), b = p.dot(tx); s0 = Math.min(s0, a); s1 = Math.max(s1, a); t0 = Math.min(t0, b); t1 = Math.max(t1, b); d += p.dot(nn) / 3; }
        T.push({ s0, s1, t0, t1, d, ar: G.tri[i + 3] });
      }
      const par = T.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
      const cell = new Map(), M_ = 0.12;
      T.forEach((q, i) => { for (let a = Math.floor(q.s0 - M_); a <= Math.floor(q.s1 + M_); a++) for (let b = Math.floor(q.t0 - M_); b <= Math.floor(q.t1 + M_); b++) {
        const k = a + "," + b, L = cell.get(k); if (!L) { cell.set(k, [i]); continue; }
        for (const j of L) { const r = T[j]; if (q.s0 - M_ <= r.s1 && r.s0 - M_ <= q.s1 && q.t0 - M_ <= r.t1 && r.t0 - M_ <= q.t1) par[find(i)] = find(j); }
        L.push(i); } });
      const comp = new Map();
      T.forEach((q, i) => { const r = find(i); let c = comp.get(r); if (!c) comp.set(r, (c = { s0: 1e9, s1: -1e9, t0: 1e9, t1: -1e9, d: 0, ar: 0 })); c.s0 = Math.min(c.s0, q.s0); c.s1 = Math.max(c.s1, q.s1); c.t0 = Math.min(c.t0, q.t0); c.t1 = Math.max(c.t1, q.t1); c.d += q.d * q.ar; c.ar += q.ar; });
      for (const c of comp.values()) {
        const w = c.s1 - c.s0, h = c.t1 - c.t0; st.wst.comp++; if (w * h < 0.09 || w < 0.2 || h < 0.2) { st.wst.small++; continue; }
        const d = c.d / c.ar, ctr = new THREE.Vector3().addScaledVector(sx, (c.s0 + c.s1) / 2).addScaledVector(tx, (c.t0 + c.t1) / 2).addScaledVector(nn, d);
        let inN = null, room = null;
        if (G.h) { const below = roomAt(ctr.x, ctr.y - 0.9, ctr.z), Lb = levelAt(ctr.y - 0.9), La = levelAt(ctr.y + 0.4), above = La && La !== Lb ? roomAt(ctr.x, ctr.y + 0.4, ctr.z) : null;
          if (below && !above) { inN = new THREE.Vector3(0, -1, 0); room = below; } else st.wst.hNo++; }
        else {                                                                   // 세로 유리: 층마다 잘라 (여러 층을 지나는 유리 벽 — 그 층 바닥 ~ 천장만)
          for (let li = 0; li < lv.length; li++) {
            const L = lv[li], top = L.top ?? (lv[li + 1]?.fl ?? L.fl + 3), a0 = Math.max(c.t0, L.fl), a1 = Math.min(c.t1, top);
            if (a1 - a0 < 0.3) continue;
            if (a1 - a0 < 1.3 && a0 - L.fl < 0.35) { st.wst.rail++; continue; }   // (난간 유리)
            const hh = Math.max(a0 + 0.1, Math.min(a1 - 0.1, Math.max(L.fl + 0.9, Math.min((a0 + a1) / 2, L.fl + 1.6))));
            const ra = roomAt(ctr.x + nn.x * 0.6, hh, ctr.z + nn.z * 0.6), rb = roomAt(ctr.x - nn.x * 0.6, hh, ctr.z - nn.z * 0.6);
            let n2 = null, r2 = null;
            if (ra && !rb) { n2 = nn.clone(); r2 = ra; } else if (rb && !ra) { n2 = nn.clone().negate(); r2 = rb; } else { st.wst[ra ? "both" : "none"]++; continue; }
            const cc = ctr.clone().addScaledVector(tx, (a0 + a1) / 2 - (c.t0 + c.t1) / 2);
            out.push({ c: cc, s: sx.clone().multiplyScalar(w / 2), t: tx.clone().multiplyScalar((a1 - a0) / 2), n: n2, area: w * (a1 - a0), room: r2.name, level: r2.level });
          }
          continue;
        }
        if (!inN) continue;
        out.push({ c: ctr, s: sx.clone().multiplyScalar(w / 2), t: tx.clone().multiplyScalar(h / 2), n: inN, area: w * h, room: room.name, level: room.level });
      }
    }
    return out;
  }
  // 지금 실의 창 → 균일 변수 (세계 좌표) · 창 빛 세기 = 지평선 하늘빛 (낮 · 해 질 녘) — 밤 · 실 밖이면 끔
  const _m3 = new THREE.Matrix3();
  function windowStep(D, w) {
    const day = 1 - Math.min(1, (U.uNight?.value || 0) * 1.15);
    WU.uWl.value.copy(U.uFogColor?.value || new THREE.Color(0.6, 0.65, 0.7)).multiplyScalar(WIN_K * day * (1 - 0.35 * (env?.state?.gloom || 0)));
    const key = st.inside && D && w?.room ? `${D.d}|${w.lv?.i}|${w.room.name}` : "";
    if (key === st.winKey) return;
    st.winKey = key;
    if (!key || WIN_K <= 0) { WU.uWn.value = 0; return; }
    const r = w.room, xs = r.ring.map((p) => p[0]), ys = r.ring.map((p) => p[1]);
    const L = w.lv, y0 = L.fl - 0.1, y1 = L.fl + Math.max(2.2, r.ch || (L.top - L.fl)) + 0.3;
    const list = (D.wins || []).filter((q) => q.room === r.name && q.level === r.level).sort((a, b) => b.area - a.area).slice(0, NW);
    _m3.setFromMatrix4(D.M);
    list.forEach((q, i) => { WU.uWp.value[i].copy(q.c).applyMatrix4(D.M); WU.uWs.value[i].copy(q.s).applyMatrix3(_m3); WU.uWt.value[i].copy(q.t).applyMatrix3(_m3); });
    WU.uWn.value = list.length; WU.uWamb.value = list.length ? WIN_AMB : 0;
    WU.uWbox.value.set(Math.min(...xs) - 0.25, Math.min(...ys) - 0.25, Math.max(...xs) + 0.25, Math.max(...ys) + 0.25); WU.uWy.value.set(y0, y1);
  }
  // 가구 묶기 (2026-12-09 — D동 탑 안이 느렸던 까닭): 가구는 하나하나가 따로 그리는 조각(D동 641개)이라 그리기 호출 · 재질 바꾸기가 많았음.
  //   모양은 그대로 두고 같은 층 · 같은 원래 재질 · 같은 속성끼리 한 덩어리로 (모형 좌표에 펴서). 비치는 것 · 등(light)은 따로 둠.
  //   부딪힘 · 등 · 창 찾기는 원래 조각(meshes · col)을 그대로 씀 — 그림만 바뀜.
  const MERGE_KINDS = new Set(["furniture", "wall", "deck", "rail", "frame", "stair", "objects", "finish", "floor", "slab", "skin", "shell"]);   // (문 · 승강기 칸 · 유리는 따로 — 움직이거나 흐려지거나 비침)
  function mergeFurniture(group) {
    const G = new Map(), loose = []; let n0 = 0;
    for (const o of [...group.children]) {
      if (!o.isMesh || !MERGE_KINDS.has(o.userData.kind) || o.material.transparent || o.material.name === "light") continue;
      const g = o.geometry, key = `${o.userData.kind === 'furniture' ? o.name.split('__')[0] : ''}|${o.userData.kind}|${o.userData.src}|${Object.keys(g.attributes).sort().join()}|${g.index ? 1 : 0}`;      // (층을 가리지 않음 — 탑 · 트인 곳에서는 모든 층이 보임)
      let L = G.get(key); if (!L) G.set(key, (L = [])); L.push(o); n0++;
    }
    let n1 = 0;
    for (const L of G.values()) {
      if (L.length < 2) { n1++; continue; }
      let geo = null; try { geo = mergeGeometries(L.map((o) => o.geometry.clone().applyMatrix4(o.matrix))); } catch { geo = null; }
      if (!geo) { n1 += L.length; continue; }
      const m = new THREE.Mesh(geo, L[0].material); m.name = "L0__" + L[0].name.split("__").slice(1, 3).join("__") + "__묶음"; m.userData.kind = L[0].userData.kind; m.userData.parts = L.length; if (L[0].userData.kind === 'furniture') m.userData.mlv = L[0].name.split('__')[0];
      m.castShadow = L[0].castShadow; m.receiveShadow = true; m.layers.mask = L[0].layers.mask; m.matrixAutoUpdate = false; group.add(m); n1++;
      for (const o of L) { group.remove(o); loose.push(o); if (o.material !== m.material) o.material.dispose(); }
    }
    group.updateMatrixWorld(true);
    return [n0, n1, loose];
  }
  function dispose(d) {
    const D = st.cache.get(d); if (!D || D.on) return;
    if (D.added) phys?.removeStatic?.(D.proxy || []);
    const keep = new Set(TEX.values()), drop = new Set();      // 모형이 들고 온 그림도 같이 지움 (TEX = 동끼리 같이 쓰는 무늬 · envMap = 세계의 것은 남김) — 안 지우면 동을 드나들 때마다 쌓였음
    D.group.traverse((o) => { if (!o.isMesh && !o.isPoints) return; o.geometry.dispose(); if (o.isInstancedMesh) o.dispose();
      for (const m of [].concat(o.material)) { for (const k in m) if (k !== "envMap" && m[k]?.isTexture) drop.add(m[k]); for (const u of m.isShaderMaterial ? [m.uniforms.map, m.uniforms.nmap] : []) if (u?.value?.isTexture) drop.add(u.value); m.dispose(); } });
    for (const t of drop) if (!keep.has(t)) t.dispose();
    for (const o of D.loose || []) o.geometry.dispose();
    st.cache.delete(d);
  }
  // 문 자리 (계획서 출입구 · 외피 문 자리 holes): 부딪힘용 대리 메시에서 그 자리(바닥 ~ 2.3m) 삼각형을 뺌 — 유리 문 · 유리벽에 낸 출입구를 지나가게 (그림은 그대로)
  // 그 층 바닥이 아닌 높이에 난 문 (계획서 holes 의 z = 세계 높이 — D동 원통 탑의 램프 문): 문 · 그 앞 출입구의 바닥 높이 (모형 m)
  function holeFl(D, h) { return Array.isArray(h.z) ? h.z[0] - D.e.place.z0 : (D.meta.levels || []).find((l) => l.i === h.level)?.fl ?? 0; }
  function entryFl(D, en) { const h = (D.e.holes || []).find((q) => Array.isArray(q.z) && q.level === en.level && q.rect && Math.hypot((q.rect[0] + q.rect[2]) / 2 - en.pt[0], (q.rect[1] + q.rect[3]) / 2 - en.pt[1]) < 2.8); return h ? holeFl(D, h) : holeFl(D, { level: en.level }); }
  // 구운 빛 모형은 원본(동 내부 모형)보다 새것일 때만 (원본을 다시 만들면 옛 형상의 구운 모형이 남지 않게 — 2026-12-09) · 주소 ?baked=0 = 원본
  function bakedOK(e) { if (!e.baked || new URLSearchParams((window.__MQ ?? location.search)).get("baked") === "0") return false; const v = (u) => +(/[?&]v=(\d+)/.exec(u || "")?.[1] || 0); return v(e.baked) >= v(e.glb); }
  function doorZones(D) {
    const lv = (i) => (D.meta.levels || []).find((l) => l.i === i)?.fl ?? 0, Z = [];
    for (const h of D.e.holes || []) {
      if (h.rect) { const [a, b, c, e] = h.rect; Z.push({ u: (a + c) / 2, v: (b + e) / 2, r: Math.hypot(c - a, e - b) / 2 + 0.35, fl: holeFl(D, h), jamb: jambOf(D, h) }); }
      else if (h.pt) Z.push({ u: h.pt[0], v: h.pt[1], r: (h.w || 1) / 2 + 0.35, fl: holeFl(D, h) });
    }
    for (const en of D.e.entries || []) Z.push({ u: en.pt[0], v: en.pt[1], r: 0.95, fl: entryFl(D, en) });
    return Z;
  }
  // 문 자리의 벽 (2026-12-10: 문 자리 안에서는 벽 부딪힘을 끄는데, 문 옆으로 걸으면 벽 두께 속으로 미끄러져 들어갔음 — D동 6층 테라스 문)
  //   지나가는 방향 = 문 자리 양쪽 바깥이 서로 다른 실 · 데크인 축, 벽 두께 = 그 축을 따라 실 · 데크가 아닌 구간, 문 폭 = 문 자리의 다른 축
  const JAMB = new URLSearchParams((window.__MQ ?? location.search)).get("jamb") !== "0";      // ?jamb=0 = 끔 (점검용). 문틀은 메인이 넣은 door_jambs — 계획서 문 자리로 짐작하던 첫 판은 실제 문틀과 몇 cm씩 어긋나 다른 문을 막았음 (2026-12-10)
  // 몸 중심(바닥 위 1m)이 정말 벽 덩어리 속인가 — 문 쪽(du, dv, 건물 축)으로 쏜 광선이 먼저 벽의 안쪽 면(법선이 광선과 같은 쪽)을 맞히면 속 (2026-12-10)
  const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3(), _nm = new THREE.Matrix3(), SOLID = /shell|wall|skin|objects|finish/;
  function inSolid(D, w0, du, dv, far = 1.2) {
    if (!D.solidMeshes) { D.solidMeshes = []; D.group.traverse((o) => { if (o.isMesh && SOLID.test(o.userData.kind || o.name)) D.solidMeshes.push(o); }); }
    _ro.set(w0.u, (w0.lv?.fl ?? w0.h) + 1.0, w0.v).applyMatrix4(D.group.matrixWorld); _rd.set(du, 0, dv).transformDirection(D.group.matrixWorld);
    _rc.set(_ro, _rd); _rc.far = far; const h = _rc.intersectObjects(D.solidMeshes.filter((m) => m.visible), false)[0];
    if (!h?.face) return false; _nm.getNormalMatrix(h.object.matrixWorld); const n = h.face.normal.clone().applyMatrix3(_nm).normalize();
    return n.dot(_rd) > 0.2;
  }
  function jambOf(D, h) {
    const [a, b, c, e] = h.rect, L = h.level, rooms = (D.meta.rooms || []).filter((r) => r.level === L && r.ring), decks = (D.e.decks || []).filter((x) => x.level === L && x.rect);
    const spaceAt = (u, v) => { for (const r of rooms) if (inRing(u, v, r.ring)) return "r" + r.name; for (const x of decks) { const q = x.rect; if (u > Math.min(q[0], q[2]) && u < Math.max(q[0], q[2]) && v > Math.min(q[1], q[3]) && v < Math.max(q[1], q[3])) return "d" + x.name; } return null; };
    const uc = (a + c) / 2, vc = (b + e) / 2, pick = [];
    for (const ax of ["u", "v"]) {
      const lo = ax === "u" ? a : b, hi = ax === "u" ? c : e, P = (t) => (ax === "u" ? [t, vc] : [uc, t]);
      const s0 = spaceAt(...P(lo - 0.5)), s1 = spaceAt(...P(hi + 0.5));
      if (!s0 && !s1) continue;
      let d0 = null, d1 = null; for (let t = lo; t <= hi + 1e-6; t += 0.02) { /* 문 자리 안에서만 — 바깥이 땅이면 문 앞 땅까지 벽으로 세어 비스듬히 다가가면 막혔음 */ if (!spaceAt(...P(t))) { if (d0 == null) d0 = t; d1 = t; } }
      pick.push({ ax, score: (s0 && s1 && s0 !== s1 ? 2 : 1) + (d0 != null ? 1 : 0), d0: d0 ?? lo, d1: d1 ?? hi, w0: ax === "u" ? b : a, w1: ax === "u" ? e : c });
    }
    pick.sort((x, y) => y.score - x.score);
    const j = pick[0]; if (!j || j.score < 2 || j.d1 - j.d0 > 1.2) return null;
    return j;
  }
  function colliderProxies(D) {
    const Z = doorZones(D), out = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    const flOf = (i) => (D.meta.levels || []).find((l) => l.i === i)?.fl, SR = (D.e.stairs || []).filter((q) => q.rect && flOf(q.level) != null && flOf(q.level + 1) != null);
    for (const o of D.col) {
      const g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count;
      const keep = [], flat = [], soft = !NOCUT.has(o.userData.kind); let tz = null;          // flat = 바닥처럼 누운 면 (지붕 테라스 · 띠 윗면): 문 자리에서 벽을 끌 때도 남겨야 발밑으로 안 빠짐 (2026-12-08)
      for (let t = 0; t < n; t += 3) {
        const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
        if (Z.length && !NOCUT.has(o.userData.kind)) {
          A.fromBufferAttribute(pos, i0).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, i1).applyMatrix4(o.matrix); C.fromBufferAttribute(pos, i2).applyMatrix4(o.matrix);
          const cu = (A.x + B.x + C.x) / 3, ch = (A.y + B.y + C.y) / 3, cv = (A.z + B.z + C.z) / 3;
          let cut = false;
          for (const z of Z) if (ch > z.fl + 0.05 && ch < z.fl + 2.3 && Math.hypot(cu - z.u, cv - z.v) < z.r) { cut = true; break; }
          if (cut) continue;
        }
        if (SR.length && SLIVER.has(o.userData.kind)) {                        // 계단 자리 안에 통째로 떠 있는 외피 · 객체 조각 (머리 위를 뚫은 상자 사이에 남은 얇은 판) — 부딪히지 않게
          A.fromBufferAttribute(pos, i0).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, i1).applyMatrix4(o.matrix); C.fromBufferAttribute(pos, i2).applyMatrix4(o.matrix);
          const inR = (q, t) => t.x > q.rect[0] - 0.02 && t.x < q.rect[2] + 0.02 && t.z > q.rect[1] - 0.02 && t.z < q.rect[3] + 0.02 && t.y > flOf(q.level) + 0.3 && t.y < flOf(q.level + 1) + 2.0;
          if (SR.some((q) => inR(q, A) && inR(q, B) && inR(q, C))) continue;
        }
        if ((SR.length || D.e.spirals?.length) && o.userData.kind === "stair") {                        // 계획서 계단의 단은 부딪힘에서 빼고 아래 경사판으로 (2026-12-08: 물리의 턱 오르기가 단마다 걸려 걸어서는 계단을 못 올랐음)
          A.fromBufferAttribute(pos, i0).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, i1).applyMatrix4(o.matrix); C.fromBufferAttribute(pos, i2).applyMatrix4(o.matrix);
          const cu = (A.x + B.x + C.x) / 3, ch = (A.y + B.y + C.y) / 3, cv = (A.z + B.z + C.z) / 3;
          if (SR.some((q) => cu > q.rect[0] - 0.12 && cu < q.rect[2] + 0.12 && cv > q.rect[1] - 0.12 && cv < q.rect[3] + 0.12 && ch > flOf(q.level) - 0.4 && ch < flOf(q.level + 1) + 0.06)) continue;
          if ((D.e.spirals || []).some((q) => { const r = Math.hypot(cu - q.c[0], cv - q.c[1]); return r > q.r0 - 0.12 && r < q.r1 + 0.12; })) continue;
        }
        if (soft) { A.fromBufferAttribute(pos, i0).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, i1).applyMatrix4(o.matrix).sub(A); C.fromBufferAttribute(pos, i2).applyMatrix4(o.matrix).sub(A); B.cross(C); if (Math.abs(B.y) > 0.6 * B.length()) { flat.push(i0, i1, i2); continue; } }
        keep.push(i0, i1, i2);
        if (Z.length && soft) {                                                // 이 삼각형이 걸치는 문 자리 (그 문 앞에 섰을 때 이 조각만 부딪힘을 끔 — 예전엔 건물 전체 벽을 꺼 벽을 지나갈 수 있었음)
          A.fromBufferAttribute(pos, i0).applyMatrix4(o.matrix); B.fromBufferAttribute(pos, i1).applyMatrix4(o.matrix); C.fromBufferAttribute(pos, i2).applyMatrix4(o.matrix);
          const x0 = Math.min(A.x, B.x, C.x), x1 = Math.max(A.x, B.x, C.x), z0 = Math.min(A.z, B.z, C.z), z1 = Math.max(A.z, B.z, C.z), y0 = Math.min(A.y, B.y, C.y), y1 = Math.max(A.y, B.y, C.y);
          for (let zi = 0; zi < Z.length; zi++) { const z = Z[zi]; if (y1 < z.fl + 0.05 || y0 > z.fl + 2.3) continue; const dx = Math.max(x0 - z.u, 0, z.u - x1), dz = Math.max(z0 - z.v, 0, z.v - z1); if (Math.hypot(dx, dz) < z.r + 0.2) (tz ||= new Set()).add(zi); }
        }
      }
      if (flat.length) { const fg = new THREE.BufferGeometry(); fg.setAttribute("position", pos); fg.setIndex(flat); const fm = new THREE.Mesh(fg); fm.matrixAutoUpdate = false; fm.matrix.copy(o.matrixWorld); fm.matrixWorld.copy(o.matrixWorld); fm.updateMatrixWorld = () => {}; fm.name = o.name; fm.userData.cut = false; out.push(fm); }
      if (!keep.length) continue;
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", pos); pg.setIndex(keep);
      const pm = new THREE.Mesh(pg); pm.matrixAutoUpdate = false; pm.matrix.copy(o.matrixWorld); pm.matrixWorld.copy(o.matrixWorld);
      pm.updateMatrixWorld = () => {};                                         // (그룹 밖 — 이미 세계 변환)
      pm.name = o.name; pm.userData.cut = !NOCUT.has(o.userData.kind) && !!tz; pm.userData.zones = tz; out.push(pm);
    }
    // 땅 출입구마다 보이지 않는 경사판 (바깥 땅 → 그 층 바닥): 1층 바닥이 땅보다 0.1 ~ 1.2m 높은 출입구 턱을 걸어 오르게
    const lvOf = (i) => (D.meta.levels || []).find((l) => l.i === i), rp = [], ri = [];
    const floorAt = (u, v, top) => { let best = null; for (const o of D.col) { if (o.userData.kind === "furniture" || o.userData.kind === "rail" || o.userData.kind === "glass") continue; const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count, id = o.matrix.elements[0] === 1 && o.matrix.elements[12] === 0 && o.matrix.elements[14] === 0;
      for (let t = 0; t < n; t += 3) { A.fromBufferAttribute(p, ix ? ix.getX(t) : t); B.fromBufferAttribute(p, ix ? ix.getX(t + 1) : t + 1); C.fromBufferAttribute(p, ix ? ix.getX(t + 2) : t + 2); if (!id) { A.applyMatrix4(o.matrix); B.applyMatrix4(o.matrix); C.applyMatrix4(o.matrix); }
        if ((A.x < u && B.x < u && C.x < u) || (A.x > u && B.x > u && C.x > u) || (A.z < v && B.z < v && C.z < v) || (A.z > v && B.z > v && C.z > v)) continue; const det = (B.x - A.x) * (C.z - A.z) - (C.x - A.x) * (B.z - A.z); if (Math.abs(det) < 1e-7) continue;
        const k1 = ((u - A.x) * (C.z - A.z) - (C.x - A.x) * (v - A.z)) / det, k2 = ((B.x - A.x) * (v - A.z) - (u - A.x) * (B.z - A.z)) / det; if (k1 < -1e-5 || k2 < -1e-5 || k1 + k2 > 1.00001) continue; const y = A.y + k1 * (B.y - A.y) + k2 * (C.y - A.y); if (y <= top && (best == null || y > best)) best = y; } } return best; };
    for (const en of D.e.entries || []) {
      const L0 = lvOf(en.level); if (!L0) continue; const L = { ...L0, fl: entryFl(D, en) };
      const up = en.level > 1 || en.kind === "dock"; if (en.kind === "dock" && en.level <= 1) continue;
      const hz = Z.filter((z) => Math.abs(z.fl - L.fl) < 0.5 && Math.hypot(z.u - en.pt[0], z.v - en.pt[1]) > 0.2 && Math.hypot(z.u - en.pt[0], z.v - en.pt[1]) < 2.6)
        .sort((a, b) => Math.hypot(a.u - en.pt[0], a.v - en.pt[1]) - Math.hypot(b.u - en.pt[0], b.v - en.pt[1]))[0];
      let nr = null; if (!hz && !en.dir) for (const r of D.meta.rooms || []) if (r.level === en.level && r.ring) for (let i = 0; i < r.ring.length; i++) { const [ax, ay] = r.ring[i], [bx, by] = r.ring[(i + 1) % r.ring.length], l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9, k = Math.max(0, Math.min(1, ((en.pt[0] - ax) * (bx - ax) + (en.pt[1] - ay) * (by - ay)) / l2)), x = ax + (bx - ax) * k, y = ay + (by - ay) * k, q = Math.hypot(x - en.pt[0], y - en.pt[1]); if (q > 0.15 && q < 2.5 && (!nr || q < nr.q)) nr = { q, x, y }; }   // (외벽 문 — A동 길 쪽: 가장 가까운 실 윤곽 쪽이 안)
      let iu, iv; if (nr) { iu = nr.x - en.pt[0]; iv = nr.y - en.pt[1]; } else if (hz) { iu = hz.u - en.pt[0]; iv = hz.v - en.pt[1]; } else if (en.dir) { iu = en.dir[0]; iv = en.dir[1]; } else continue;
      const n = Math.hypot(iu, iv) || 1; iu /= n; iv /= n;
      const o0 = up && (hz || nr) ? (hz ? [hz.u, hz.v] : [nr.x, nr.y]) : null, e1 = nr ? [nr.x + iu * 0.3, nr.y + iv * 0.3] : hz ? [hz.u + iu * 0.35, hz.v + iv * 0.35] : null, e0 = nr ? [nr.x - iu * 0.36, nr.y - iv * 0.36] : hz ? [hz.u - iu * 0.3, hz.v - iv * 0.3] : [en.pt[0] + iu * 1.2, en.pt[1] + iv * 1.2];
      // 경사판이 시작할 바깥 자리: 1층 = 땅 / 위층 문 = 모형의 바깥 바닥(테라스 · 띠 · 바깥 계단 — 폭이 좁으면 더 가까이), 없으면 땅(비탈에 선 동의 2층 — F동 유리 홀)
      const lim = up ? 0.8 : 1.25; let s0 = null, hs = 0;
      for (const q of o0 ? [1.6, 1.2, 0.95] : [0]) { const c0 = o0 ? [o0[0] - iu * q, o0[1] - iv * q] : [en.pt[0] - iu * 0.9, en.pt[1] - iv * 0.9], ws = new THREE.Vector3(c0[0], 0, c0[1]).applyMatrix4(D.M), g = field?.at?.(ws.x, ws.z), gr = g == null ? null : g - D.e.place.z0;
        for (const h of up ? [floorAt(c0[0], c0[1], L.fl + 0.3), gr] : [gr]) { if (h == null || L.fl - h < 0.08 || L.fl - h > lim) continue; s0 = c0; hs = h; break; } if (s0) break; }
      (D.rampDbg || (D.rampDbg = [])).push([en.name, en.level, +L.fl.toFixed(2), s0 && s0.map((x) => +x.toFixed(2)), +hs.toFixed(2), o0 && [1.6, 1.2, 0.95].map((q) => { const c = [o0[0] - iu * q, o0[1] - iv * q]; const f = floorAt(c[0], c[1], L.fl + 0.3); return [c.map((x) => +x.toFixed(2)), f == null ? null : +f.toFixed(2)]; }), o0 && [-0.3, 0, 0.3, 0.6].map((q) => { const c = [o0[0] + iu * q, o0[1] + iv * q], f = floorAt(c[0], c[1], L.fl + 0.6); return [c.map((x) => +x.toFixed(2)), f == null ? null : +f.toFixed(2)]; })]);
      if (!s0) continue;
      const pu = -iv * 0.85, pv = iu * 0.85, b = rp.length / 3;
      rp.push(s0[0] + pu, hs - 0.04, s0[1] + pv, s0[0] - pu, hs - 0.04, s0[1] - pv, e0[0] - pu, L.fl + 0.005, e0[1] - pv, e0[0] + pu, L.fl + 0.005, e0[1] + pv);
      ri.push(b, b + 1, b + 2, b, b + 2, b + 3);
      if (e1) { const q = rp.length / 3; rp.push(e0[0] + pu * 0.6, L.fl + 0.005, e0[1] + pv * 0.6, e0[0] - pu * 0.6, L.fl + 0.005, e0[1] - pv * 0.6, e1[0] - pu * 0.6, L.fl + 0.005, e1[1] - pv * 0.6, e1[0] + pu * 0.6, L.fl + 0.005, e1[1] + pv * 0.6); ri.push(q, q + 1, q + 2, q, q + 2, q + 3); }   // 벽 바깥 면에서 이미 바닥 높이 (문 높이 2.1m 에서는 턱 오르기가 머리에 걸려 안 됨)
    }
    // 계단마다 보이지 않는 경사판 (단 코를 잇는 면 — crowdsim 길 그물과 같은 배치)
    { let ns = 0;
      for (const q of SR) { const h0 = flOf(q.level), H = flOf(q.level + 1) - h0, [u0, v0, u1, v1] = q.rect, dr = String(q.dir || "u+"), ax = dr[0] === "u" ? 0 : 1, sg = dr.endsWith("-") ? -1 : 1;
        const lo = ax ? v0 : u0, hi = ax ? v1 : u1, wlo = ax ? u0 : v0, whi = ax ? u1 : v1, Ln = hi - lo, Wd = whi - wlo, s0 = sg > 0 ? lo : hi, X = 0.12;
        const at = (sl, wl, h) => (ax ? [wl, h0 + 0.02 + h, sl] : [sl, h0 + 0.02 + h, wl]);
        const ramp = (sa, sb, wa, wb, ha, hb) => { const b = rp.length / 3; rp.push(...at(sa, wa, ha), ...at(sb, wa, hb), ...at(sb, wb, hb), ...at(sa, wb, ha)); ri.push(b, b + 1, b + 2, b, b + 2, b + 3); };
        if (q.type === "U") { const wf = (Wd - 0.1) / 2, land = Math.max(0.9, wf), n = q.n || Math.max(2, Math.ceil(H / 0.18 - 1e-9)), n1 = Math.ceil(n / 2), n2 = n - n1, hm = H * n1 / n, sa = q.side !== "b", b1 = sa ? [wlo, wlo + wf] : [whi - wf, whi], b2 = sa ? [whi - wf, whi] : [wlo, wlo + wf], se = s0 + sg * (Ln - land);
          ramp(s0, se, b1[0] - X, b1[1], 0, hm); ramp(se, s0 + sg * (Ln + X), wlo - X, whi + X, hm, hm); { const e2 = se - sg * Math.max(1, n2 - 1) * (Ln - land) / Math.max(1, Math.max(n1, n2) - 1); ramp(se, e2, b2[0], b2[1] + X, hm, H); ramp(e2, s0 - sg * 0.25, b2[0], b2[1], H, H); } }   // (둘째 날개의 단이 적으면 위층 바닥이 그만큼 앞에서 시작)
        else { ramp(s0, s0 + sg * Ln, wlo, whi, 0, H); ramp(s0 + sg * Ln, s0 + sg * (Ln + 0.25), wlo, whi, H, H); }
        ns++; }
      // 나선 계단 (D동 원통 탑): 한 바퀴 turn m 오르는 나선 판. 계획서 z0 · z1 은 EL → 모형 높이 = EL − 1층 FL. 처음 25°는 바닥(−0.35)에서 첫 단까지
      for (const q of D.e.spirals || []) { const dir = q.ccw === false ? -1 : 1, a0 = (q.a0 || 0) * Math.PI / 180, z0 = q.z0 - D.e.place.z0, turns = (q.z1 - q.z0) / (q.turn || 2.8), N = Math.ceil(turns * 48), pr = (k) => { const a = a0 + dir * k * Math.PI * 2 / 48; return [a, z0 + 0.02 + (q.turn || 2.8) * Math.max(0, k) / 48]; };
        for (let k = -4; k < N; k++) { const [a, h] = pr(k), [b, g] = pr(k + 1), ha = k < 0 ? h - 0.35 * (-k / 4) : h, hb = k + 1 < 0 ? g - 0.35 * (-(k + 1) / 4) : g, i = rp.length / 3, r0 = q.r0 - 0.05, r1 = q.r1 + 0.05, P = (t, r, y) => [q.c[0] + r * Math.cos(t), y, q.c[1] + r * Math.sin(t)];
          rp.push(...P(a, r0, ha), ...P(b, r0, hb), ...P(b, r1, hb), ...P(a, r1, ha)); ri.push(i, i + 1, i + 2, i, i + 2, i + 3); } ns++; }
      if (ns) log(`${D.d}동 계단 경사판 ${ns}곳`); }
    if (rp.length) {
      const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri); rg.applyMatrix4(D.M);
      const rm = new THREE.Mesh(rg); rm.updateMatrixWorld = () => {}; rm.name = `${D.d}동 경사판 (출입구 · 계단)`; rm.userData.cut = false; out.push(rm);
    }
    return out;
  }
  // 내부 모형 셰이더는 뒤에서 미리 만듦 (2026-12-03 FPS 점검): 동에 다가가 모형을 끼우는 순간 재질 19 ~ 30종의 셰이더를 한꺼번에 동기로 컴파일해 화면이 4 ~ 5초 멈췄음
  //   (getProgramInfoLog 4.5초) → compileAsync(KHR_parallel_shader_compile)로 GPU 쪽에서 만들게 하고, 다 될 때까지는 바깥 덩어리를 그대로 보여 줌.
  //   화면은 선형 색 판(렌더 타깃)에 그리므로 그 변형으로 만들어야 함 — compile 을 부르는 동안만 작은 판을 걸어 둠.
  let warmRT = null; const warmCam = new THREE.PerspectiveCamera();
  async function precompile(D) {
    if (D.compiled || !renderer?.compileAsync) { D.compiled = true; return; }
    if (D.compiling) return D.compiling;
    return (D.compiling = precompile1(D).finally(() => { D.compiling = null; }));
  }
  async function precompile1(D) {
    const t0 = performance.now();
    if (D.aq) await D.aq.ready;
    try {
      warmRT ||= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
      const prev = renderer.getRenderTarget(); renderer.setRenderTarget(warmRT);
      let pr; try { pr = renderer.compileAsync(D.group, warmCam, scene); } finally { renderer.setRenderTarget(prev); }
      await pr;
    } catch (e) { log(`${D.d}동 내부 셰이더 미리 만들기 실패: ${e.message}`); }
    D.compiled = true; log(`${D.d}동 내부 셰이더 준비 ${Math.round(performance.now() - t0)}ms`);
  }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  // 걸어가기 전에 미리: 모형을 읽고 셰이더까지 만들어 둠 (끼우지는 않음)
  async function prewarm(d) { try { const D = await load(d); if (D && !D.on) await precompile(D); return !!D; } catch { return false; } }
  // ── 멀리서 보는 겉면 = 내부 모형의 겉 조각 (2026-12-08) ──
  //   멀리서는 원본 모형 색(개인적 건물 = 빨강)인데 9m 안으로 다가가면 동 컨셉 재질(E 거울 구 · D 테라코타 · C 커튼월)로 갑자기 바뀌던 것 → 같은 모형의 겉 조각을 재질마다 합쳐 처음부터 씀.
  //   부딪힘 · 높이 지도 · 그림자 판은 원본 그대로 (원본 메시는 안 그리기만 — userData.farOn 이면 그림자 판은 그림). B동은 원본(매끈한 캐노피)이 더 곱고 색도 같아 그대로, G동은 탑승 체험이라 그대로.
  const FAR = new Map(), FAR_KINDS = new Set(["skin", "objects", "shell", "glass", "frame", "deck", "rail", "slab", "door", "wall"]), FAR_SKIP = new Set(["B", "G"]);
  function showFar(d, on) {
    const g = FAR.get(d); if (g) g.visible = on;
    for (const m of dongMeshes[d] || []) { m.visible = on && !g; m.userData.farOn = on && !!g; }
  }
  async function buildFar(glass, onStep = null) {
    const t0 = performance.now(); let tris = 0;
    const pre = new Map(dongs.filter((d) => !FAR_SKIP.has(d)).map((d) => { const e = man.dongs[d].interior, p = Promise.all([fetch(e.json).then((r) => r.json()), loadGLB(e.far || e.glb)]); p.catch(() => {}); return [d, p]; }));      // 일곱 동을 한꺼번에 받음 (예전엔 하나씩)
    const root = new THREE.Group(); root.name = "동 겉면"; scene.add(root);
    for (const d of dongs) {
      if (FAR_SKIP.has(d)) continue;
      try {
        const e = man.dongs[d].interior, [meta, glb] = await pre.get(d);
        const M = placeM(e.place), inv = M.clone().invert(), by = new Map(); glb.updateMatrixWorld(true);
        glb.traverse((o) => { if (!o.isMesh) return; const kind = (o.name.split("__")[1] || "objects").replace(/_\d+$/, ""); if (!FAR_KINDS.has(kind) || o.material.name?.startsWith("ph_") || o.material.name === "light") return;
          const k = kind === "glass" || o.material.name === "glass" ? "glass" : o.material.name; if (!glb.userData.cooked) prepGeo(d, o, kind); (by.get(k) || by.set(k, []).get(k)).push(o); });
        window.__cookHook?.(d, 'far', [...by.values()].flat()); const G = new THREE.Group(); G.name = `${d}동 겉면`; G.matrixAutoUpdate = false; G.matrix.copy(M);
        const v = new THREE.Vector3(), nm = new THREE.Matrix3();
        for (const [k, list] of by) {
          let nv = 0, ni = 0; for (const o of list) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
          const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), I = new Uint32Array(ni); let a = 0, b = 0;
          for (const o of list) { const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, ix = o.geometry.index; nm.getNormalMatrix(o.matrixWorld);
            for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P, (a + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(N, (a + i) * 3); }
            if (ix) for (let i = 0; i < ix.count; i++) I[b + i] = a + ix.getX(i); else for (let i = 0; i < p.count; i++) I[b + i] = a + i;
            a += p.count; b += ix ? ix.count : p.count; }
          const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1));
          let m; if (k === "glass" && glass) m = glass;
          else { const src = list[0].material; m = makeMat(src, meta.materials?.[src.name]); m.side = THREE.DoubleSide; triplanar(m, meta.materials?.[m.name]); if (m.opacity < 1 || m.transparent) { m.transparent = true; m.depthWrite = false; noEdge(m); } shade(m, "glass", inv, true); }
          const mesh = new THREE.Mesh(geo, m); mesh.name = `${d}동 겉면 ${k}`; mesh.castShadow = !m.transparent; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; G.add(mesh); tris += ni / 3;
        }
        glb.traverse((o) => o.geometry?.dispose());
        root.add(G); G.updateMatrixWorld(true); FAR.set(d, G); showFar(d, !st.cache.get(d)?.on); onStep?.();
      } catch (x) { log(`${d}동 겉면을 못 만듦 — 원본 그대로: ${x.message}`); }
    }
    log(`동 겉면 (내부 모형의 겉 조각) ${[...FAR.keys()].join(" · ")} · 삼각형 ${Math.round(tris / 1e3)}천 · ${Math.round(performance.now() - t0)}ms`);
  }
  // ── 층층이 여는 모형 (dongopen.js): 층 × 재질마다 합친 메시 · 층마다 묶음 하나, 재질이 uOpenK 만큼 층 바닥 + 1.35 m 위를 버림 (세계의 빛 · 그림자 그대로) ──
  async function buildOpen(d) {
    const e = man.dongs[d]?.interior; if (!e) return null;
    const t0 = performance.now(), [meta, glb] = await Promise.all([fetch(e.json).then((r) => r.json()), loadGLB(e.glb)]); canopyShell(d, glb);
    const LV = meta.levels || []; if (LV.length < 2 || meta.ride) { glb.traverse((o) => o.geometry?.dispose()); return null; }
    const CUT0 = 1.35, low = LV.some((l, i) => i && l.fl - LV[i - 1].fl < CUT0 + 0.33) ? await fetch(`/data/발표/구운빛/${d}_열기.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null, cutH = (i) => low?.cut?.[i] ?? CUT0;   // 층이 낮은 동(E)은 더 낮게 자르고 잘린 면도 따로 계산한 것 (present/tools/explode_caps.py)
    const K = { value: 0 }, M = placeM(e.place), inv = M.clone().invert(), G = new THREE.Group(); G.name = `${d}동 층 열기`; G.matrixAutoUpdate = false; G.matrix.copy(M); glb.updateMatrixWorld(true);
    const mats = new Map(), by = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), B = new THREE.Box3();
    const cutIt = (m, frag, lit = false) => { const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uOpenK = K;
        sh.vertexShader = "attribute float aCut; uniform float uOpenK; varying float vOpen;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvOpen = aCut + ( 1.0 - uOpenK ) * 16.0 - position.y;");
        sh.fragmentShader = "varying float vOpen;\n" + sh.fragmentShader.replace(frag, "if ( vOpen < 0.0 ) discard;\n" + frag); if (lit) { sh.uniforms.uOpenLamp = U.uLamp; sh.fragmentShader = "uniform float uOpenLamp; uniform float uOpenK;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * ( vec3( 0.84, 0.93, 1.06 ) * ( 0.17 + 0.15 * max( 0.0, dot( normal, normalize( vec3( 0.35, 0.8, 0.45 ) ) ) ) ) * uOpenLamp + 0.16 * ( 1.0 - uOpenLamp ) ) * uOpenK;\n#include <opaque_fragment>"); } }; m.customProgramCacheKey = () => (key ? key.call(m) : "") + "|open"; return m; };
    const depth = cutIt(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), "#include <clipping_planes_fragment>");
    glb.traverse((o) => { if (!o.isMesh) return; const q = o.name.split("__"), kind = (q[1] || "objects").replace(/_\d+$/, ""), n = /^L(\d+)$/.exec(q[0]); if (kind === "cap" || o.material.name === "light") return;
      const lv = n && LV.some((l) => l.i === +n[1]) ? +n[1] : LV[LV.length - 1].i, k = lv + "|" + o.material.name + (kind === "glass" ? "|g" : "") + (smoothK(d, kind) ? "|s" : ""); prepGeo(d, o, kind); if (smoothK(d, kind)) smoothNormals(o.geometry); (by.get(k) || by.set(k, []).get(k)).push(o); });
    const levels = LV.map((l) => { const g = new THREE.Group(); g.name = `L${l.i}`; G.add(g); return { i: l.i, fl: l.fl, name: l.name, g }; });
    let cnt = 0, tris = 0, tf = performance.now();
    for (const [k, list] of by) {
      const lv = levels.find((l) => l.i === +k.split("|")[0]), src = list[0].material, uv = !!src.map && list.every((o) => o.geometry.attributes.uv); let nv = 0, ni = 0;
      for (const o of list) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = uv ? new Float32Array(nv * 2) : null, I = new Uint32Array(ni), C = new Float32Array(nv).fill(lv.fl + cutH(lv.i)); let a = 0, b = 0;
      for (const o of list) { const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, ix = o.geometry.index, t = o.geometry.attributes.uv; nm.getNormalMatrix(o.matrixWorld);
        for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld).toArray(P, (a + j) * 3); B.expandByPoint(v); v.fromBufferAttribute(n, j).applyMatrix3(nm).normalize().toArray(N, (a + j) * 3); if (T) { T[(a + j) * 2] = t.getX(j); T[(a + j) * 2 + 1] = t.getY(j); } }
        if (ix) for (let j = 0; j < ix.count; j++) I[b + j] = a + ix.getX(j); else for (let j = 0; j < p.count; j++) I[b + j] = a + j;
        a += p.count; b += ix ? ix.count : p.count; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); if (T) geo.setAttribute("uv", new THREE.BufferAttribute(T, 2)); geo.setAttribute("aCut", new THREE.BufferAttribute(C, 1)); geo.setIndex(new THREE.BufferAttribute(I, 1));
      const mk = k.slice(k.indexOf("|")) + (T ? "u" : ""); let m = mats.get(mk);
      if (!m) { const md = meta.materials?.[src.name]; m = makeMat(src, md); m.side = THREE.DoubleSide; m.userData.smooth = k.endsWith("|s"); triplanar(m, md); if (m.opacity < 1 || m.transparent || k.endsWith("|g")) { m.transparent = true; m.depthWrite = false; noEdge(m); } shade(m, "glass", inv, true); cutIt(m, "#include <clipping_planes_fragment>", !!U.uLamp); mats.set(mk, m); }
      const mesh = new THREE.Mesh(geo, m); mesh.castShadow = !m.transparent && !/^(ph|sh)_/.test(src.name) && !list.every((o) => /__(furniture|frame|floor|finish|door)/.test(o.name)); mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.name = `${d}동 ${k}`; lv.g.add(mesh); tris += ni / 3; cnt++; if (performance.now() - tf > 5) { await nextFrame(); tf = performance.now(); }
    }
    glb.traverse((o) => o.geometry?.dispose());
    // 잘린 면 덮개 (미리 계산한 것 — 설명 json caps expl<층>)
    const caps = new THREE.Group(); caps.visible = false; const capM = new THREE.MeshLambertMaterial({ color: 0x0b0d0f, side: THREE.DoubleSide }), capF = new THREE.MeshLambertMaterial({ color: 0x8b837a, side: THREE.DoubleSide }), b64 = (s, A) => { const x = atob(s), u = new Uint8Array(x.length); for (let j = 0; j < x.length; j++) u[j] = x.charCodeAt(j); return new A(u.buffer); }, capList = [];
    for (const l of levels) for (const q of (low || meta.caps)?.planes?.["expl" + l.i] || []) {
      const uv = b64(q[1], Float32Array), ix = b64(q[2], Uint32Array), n = uv.length / 2, P = new Float32Array(n * 3), N = new Float32Array(n * 3); for (let j = 0; j < n; j++) { P[j * 3] = uv[j * 2 + 1]; P[j * 3 + 1] = l.fl + cutH(l.i) + 0.004; P[j * 3 + 2] = -uv[j * 2]; N[j * 3 + 1] = 1; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); const m = new THREE.Mesh(g, /furn|wood|fabric/.test(q[0]) ? capF : capM); m.receiveShadow = true; l.g.add(m); capList.push(m); }
    const capSet = { get visible() { return capList[0]?.visible; }, set visible(x) { for (const m of capList) m.visible = x; } }; capSet.visible = true;
    G.updateMatrixWorld(true); await precompile1({ d, group: G }); capSet.visible = false;
    const cs = [], lo = B.min, hi = B.max, rb = new THREE.Box3(); for (const r of meta.rooms || []) for (const p of r.ring || []) rb.expandByPoint(v.set(p[0], 0, p[1])); const q = rb.isEmpty() ? B : rb;
    for (const x of [q.min.x - 0.5, q.max.x + 0.5]) for (const z of [q.min.z - 0.5, q.max.z + 0.5]) cs.push([x, z]);
    const box = new THREE.Box3(); for (const x of [lo.x, hi.x]) for (const y of [lo.y, hi.y]) for (const z of [lo.z, hi.z]) box.expandByPoint(v.set(x, y, z).applyMatrix4(M));
    const center = new THREE.Vector3((q.min.x + q.max.x) / 2, (lo.y + hi.y) / 2, (q.min.z + q.max.z) / 2).applyMatrix4(M);
    log(`${d}동 층 열기 모형 — 메시 ${cnt} · 재질 ${mats.size} · 삼각형 ${Math.round(tris / 1e3)}천 · ${Math.round(performance.now() - t0)}ms`);
    return { group: G, levels, K, caps: capSet, corners: cs, box, center, top: box.max.y, base: e.place.z0 + LV[0].fl, lvH: LV[LV.length - 1].fl - LV[0].fl, radius: Math.hypot(q.max.x - q.min.x, q.max.z - q.min.z) / 2,
      shell(on) { if (on && st.cache.get(d)?.on) return; if (!st.cache.get(d)?.on) showFar(d, on); if (on) { U.uNoVeg1.value.set(1, 1, -1, -1); U.uNoTerrY.value = 1e9; } else { floorMask(d, e, meta); } },
      dispose() { scene.remove(G); G.traverse((o) => o.geometry?.dispose()); /* 재질은 안 지움 — 지우면 셰이더까지 사라져 다음 동에서 다시 만드느라 끊김 */ (st.keepM ||= []).push(...mats.values(), depth); } };
  }
  async function enter(d) {
    const D = await load(d); if (!D || D.on) return D;
    if (D.entering) return D.entering;
    D.entering = enter1(d, D).finally(() => { D.entering = null; });
    return D.entering;
  }
  async function enter1(d, D) {
    await precompile(D);
    if (phys && !D.added) { D.proxy = colliderProxies(D); await nextFrame(); await phys.addStatic(D.proxy); phys.setStaticEnabled?.(D.proxy, false); D.added = true; await nextFrame(); }   // (부딪힘 만들기 0.3초쯤 — 끼우는 장과 다른 장에)
    if (D.aq?.loaded && !D.aq.swapped) { D.aq.swapped = true; D.aq.cut = D.aq.hideOld(D.group); }      // (부딪힘은 원래 수조 유리로 만든 뒤)
    scene.add(D.group);
    showFar(d, false);
    phys?.setStaticEnabled?.(dongMeshes[d] || [], false);
    phys?.setStaticEnabled?.(D.proxy || [], true);
    D.doorOpen = -1; D.on = true; const __pp = player.state.pos, __cur = st.active && st.cache.get(st.active); const __pin = st.pin && st.pin !== d && st.cache.get(st.pin); const __take = st.pin === d || (!__pin && (!__cur?.on || !__cur.box || (D.box && D.box.distanceToPoint(__pp) <= __cur.box.distanceToPoint(__pp)))); if (__take) activate(d, D);
    return D;
  }
  // 실 둘레 그림 (2026-12-12 사용자: B동 캐노피 밑 · 옆 마당의 땅이 없어짐 — 예전엔 건물 상자 안에서 1층 바닥보다 높은 땅을 통째로 안 그렸음):
  //   실 윤곽 + 0.7m 까지는 그 층 바닥 바로 아래로, 3.4m 밖에서 원래 땅으로 — 지형 셰이더가 꼭짓점을 낮추므로 구멍이 안 생김
  const MK = new Map();
  function floorMask(d, e, meta) {
    if (meta.ride || !(meta.rooms || []).length) { U.uNoVeg1.value.set(1, 1, -1, -1); U.uNoTerrY.value = 1e9; return; }
    let k = MK.get(d); if (!k) {
      const LV = (meta.levels || []).slice().sort((a, b) => a.fl - b.fl), rooms = (meta.rooms || []).filter((r) => r.ring?.length > 2 && !r.outdoor), b = new THREE.Box2(); for (const r of rooms) for (const p of r.ring) b.expandByPoint(new THREE.Vector2(p[0], p[1])); b.expandByScalar(3.6);
      const sc = Math.min(8, 640 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y)), w = Math.ceil((b.max.x - b.min.x) * sc), h = Math.ceil((b.max.y - b.min.y) * sc), F = new Float32Array(w * h * 2), c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true });
      for (const l of LV) { const L = rooms.filter((r) => r.level === l.i); if (!L.length) continue; g.globalCompositeOperation = "source-over"; g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.lineJoin = "round"; const path = (r) => { g.beginPath(); r.ring.forEach((p, i) => g[i ? "lineTo" : "moveTo"]((p[0] - b.min.x) * sc, (p[1] - b.min.y) * sc)); g.closePath(); };
        for (let i = 0; i <= 14; i++) { const m = 3.4 - (3.4 - 0.7) * i / 14, q = i / 14, v = Math.round(255 * q * q * (3 - 2 * q)); g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})`; g.lineWidth = m * 2 * sc; for (const r of L) { path(r); g.stroke(); } } g.fillStyle = "#fff"; for (const r of L) { path(r); g.fill(); }
        const px = g.getImageData(0, 0, w, h).data, y = e.place.z0 + l.fl - 0.06; for (let i = 0; i < w * h; i++) { const v = px[i * 4] / 255; if (v > F[i * 2] + 0.004) { F[i * 2] = v; F[i * 2 + 1] = y; } } }
      const t = new THREE.DataTexture(F, w, h, THREE.RGFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; k = { t, b }; MK.set(d, k); }
    const a = THREE.MathUtils.degToRad(e.place.deg); U.tNoM.value = k.t; U.uNoVeg0.value.set(e.place.ox, -e.place.oy, Math.cos(a), Math.sin(a)); U.uNoVeg1.value.set(k.b.min.x, k.b.min.y, k.b.max.x, k.b.max.y); U.uNoTerrY.value = e.place.z0;
  }
  function activate(d, D) {
    st.active = d;
    floorMask(d, D.e, D.meta);
  }
  function leave(d) {
    const D = st.cache.get(d); if (!D || !D.on) return;
    scene.remove(D.group);
    showFar(d, true);
    phys?.setStaticEnabled?.(dongMeshes[d] || [], true);
    phys?.setStaticEnabled?.(D.proxy || [], false);
    phys?.setTerrainEnabled?.(true);
    if (PB.on === D) { probeSet(D, false); PB.key = ""; }
    D.on = false; if (st.active === d) { st.active = null; U.uNoVeg1.value.set(1, 1, -1, -1); U.uNoTerrY.value = 1e9;
      const o = [...st.cache.entries()].find(([, X]) => X.on); if (o) activate(o[0], o[1]); }   // 지나오며 켠 다른 동이 꺼질 때 지금 있는 동까지 빠지던 것 (C동 입구에서 '밖'으로 나왔음 — 2026-12-10)
  }
  function leaveAll() { for (const d of [...st.cache.keys()]) leave(d); hudSet(null); liftSet(null); }

  // ── 어디 있나 (층 · 실) ──
  const _l = new THREE.Vector3();
  function where(D, p) {
    _l.copy(p).applyMatrix4(D.inv);                                           // (u, h, v)
    const h = _l.y, lv = (D.meta.levels || []).filter((l) => l.fl <= h + 0.6).pop() || null;
    let room = null;
    if (lv) for (const r of D.meta.rooms || []) if (r.level === lv.i && inRing(_l.x, _l.z, r.ring)) { room = r; break; }
    return { u: _l.x, h, v: _l.z, lv, room };
  }
  // 동 안 키맵 (2026-12-09 사용자: 체험하기로 들어가면 왼쪽 위 지도 대신 그 건물 · 그 층의 평면과 내 자리) — 건물 축 (u 오른쪽, v 아래 = 도면 방향)
  const _kd = new THREE.Vector3();
  function keymap(cam) {
    const D = st.active && st.cache.get(st.active); if (!D || !(st.inside || st.near)) return null;   // (건물 상자 안이면 데크 · 도킹 로비 · 복도에서도 — 2026-12-10)
    const w = where(D, cam.position); if (!w.lv) return null;
    _kd.set(0, 0, -1).applyQuaternion(cam.quaternion).transformDirection(D.inv);
    if (!D.kb) { const B = [1e9, 1e9, -1e9, -1e9]; for (const r of D.meta.rooms || []) for (const q of r.ring || []) { B[0] = Math.min(B[0], q[0]); B[1] = Math.min(B[1], q[1]); B[2] = Math.max(B[2], q[0]); B[3] = Math.max(B[3], q[1]); } D.kb = B; }
    const e = D.e || {}, lv = w.lv.i;
    if (!(D.meta.rooms || []).some((r) => r.level === lv && !r.hide)) return null;   // 실이 없는 층(G동 탑승 체험 등)은 동네 지도 그대로 (까만 빈 칸이 나왔음)
    return { d: D.d, lv: w.lv, room: w.room, u: w.u, v: w.v, du: _kd.x, dv: _kd.z, box: D.kb, rooms: (D.meta.rooms || []).filter((r) => r.level === lv && !r.hide),
      stairs: (e.stairs || []).filter((x) => x.level === lv || x.level + 1 === lv), lifts: (e.lifts || []).filter((x) => !x.levels || x.levels.includes(lv)) };
  }
  function inRing(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (((yi > y) !== (yj > y)) && x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi) c = !c; } return c; }

  // ── 화면 글 ──
  const css = document.createElement("style");
  css.textContent = `#inHud{position:fixed;left:18px;bottom:18px;z-index:30;padding:10px 14px;border-radius:10px;background:rgba(12,14,18,.62);color:#f2efe8;font:13px/1.45 system-ui,sans-serif;max-width:380px;pointer-events:none;opacity:0;transition:opacity .4s}
#inHud.on{opacity:1}#inHud b{font-size:15px}#inHud small{opacity:.72}
#inLift{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:30;padding:9px 16px;border-radius:999px;background:rgba(12,14,18,.72);color:#fff;font:14px system-ui,sans-serif;display:none}
#inFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:40;transition:opacity .35s}
#inPanel{position:fixed;right:18px;top:64px;z-index:35;width:330px;max-height:78vh;overflow:auto;padding:12px;border-radius:12px;background:rgba(14,16,20,.86);color:#eee;font:13px system-ui,sans-serif;display:none}
#inPanel h3{margin:2px 4px 8px;font-size:15px}#inPanel button{display:block;width:100%;text-align:left;margin:4px 0;padding:8px 10px;border:0;border-radius:8px;background:rgba(255,255,255,.08);color:#fff;cursor:pointer;font:13px system-ui,sans-serif}
#inPanel button:hover{background:rgba(255,255,255,.18)}#inPanel button small{display:block;opacity:.7;margin-top:2px}`;
  document.head.appendChild(css);
  const hudEl = Object.assign(document.createElement("div"), { id: "inHud" }); document.body.appendChild(hudEl);
  const liftEl = Object.assign(document.createElement("div"), { id: "inLift" }); document.body.appendChild(liftEl);
  const fadeEl = Object.assign(document.createElement("div"), { id: "inFade" }); document.body.appendChild(fadeEl);
  let hudKey = "";
  const noCode = (t) => String(t).replace(/\s*\(\s*D\d+\s*\)/g, "").replace(/(도킹(?: 브릿지)?)\s*D\d+/g, "$1").replace(/D\d+\s*/g, "").replace(/\s{2,}/g, " ").trim();   // 우리만 아는 부호(D2 · (D6)) 빼기 (2026-12-10)
  function hudSet(w, D) {
    const key = w ? `${D.d}|${w.lv?.i}|${w.room?.no ?? w.room?.name ?? ""}` : "";
    if (key === hudKey) return; hudKey = key;
    if (!w || !w.lv) { hudEl.classList.remove("on"); return; }
    const r = w.room;
    hudEl.innerHTML = `<small>${D.d}동 · ${w.lv.i}층</small><br><b>${noCode(r ? r.name : (w.lv.name || ""))}</b>` +
      (r ? `<br><small>${r.use || ""}${r.area ? ` · ${r.area.toFixed(1)}㎡` : ""}${r.ch ? ` · 천장 ${r.ch.toFixed(2)}m` : ""}${r.no ? ` · ${r.no}호` : ""}</small>` : "");
    hudEl.classList.add("on");
  }
  // ── 승강기 ──
  const sideOf = (lift, lv) => { const dd = lift.door; if (!dd) return "v+"; if (typeof dd === "string") return dd; return dd[String(lv)] || dd.default || "v+"; };
  function liftDoor(lift, lv) {
    const [u0, v0, u1, v1] = lift.rect, s = sideOf(lift, lv), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, o = 0.9;
    return s === "u+" ? [u1 + o, mv, 1, 0] : s === "u-" ? [u0 - o, mv, -1, 0] : s === "v-" ? [mu, v0 - o, 0, -1] : [mu, v1 + o, 0, 1];
  }
  function liftSet(L) {
    st.lift = L;
    if (!L) { liftEl.style.display = "none"; return; }
    liftEl.textContent = `${L.lift.name || "승강기"} — E 다음 층 · 숫자 키로 층 (${L.lift.levels.join(" · ")}층) · 지금 ${L.lv}층`;
    liftEl.style.display = "block";
  }
  function nearLift(D, w) {
    if (!w.lv) return null;
    for (const lift of D.e.lifts || []) {
      if (!(lift.levels || []).includes(w.lv.i)) continue;
      const [du, dv] = liftDoor(lift, w.lv.i);
      if (Math.hypot(w.u - du, w.v - dv) < 1.5 && Math.abs(w.h - w.lv.fl) < 1.0) return { D, lift, lv: w.lv.i };
    }
    return null;
  }
  function toLocal(D, u, h, v) { return new THREE.Vector3(u, h, v).applyMatrix4(D.M); }
  function yawOf(D, du, dv) { const a = new THREE.Vector3(du, 0, dv).transformDirection(D.M); return Math.atan2(-a.x, -a.z); }
  async function fadeDo(fn) { fadeEl.style.opacity = "1"; await new Promise((r) => setTimeout(r, 380)); try { await fn(); } finally { setTimeout(() => { fadeEl.style.opacity = "0"; }, 120); } }
  function rideLift(L, to) {
    const D = L.D, lvl = (D.meta.levels || []).find((l) => l.i === to); if (!lvl) return;
    const [du, dv, nu, nv] = liftDoor(L.lift, to), p = toLocal(D, du, lvl.fl, dv);
    sound?.ding?.();
    fadeDo(() => { player.placeAt(p.x, p.z, p.y + 0.9, yawOf(D, nu, nv)); hud?.toast?.(`${D.d}동 ${to}층 — ${lvl.name || ""}`, 2200); });
  }
  window.addEventListener("keydown", (e) => {
    if (!player.state.active || e.repeat) return;
    if (st.lift && e.code === "KeyE") { const L = st.lift, ls = [...L.lift.levels].sort((a, b) => a - b), to = ls.find((x) => x > L.lv) ?? ls[0]; if (to !== L.lv) { e.stopImmediatePropagation(); rideLift(L, to); } return; }
    if (st.lift && /^Digit[1-9]$/.test(e.code)) {
      const to = +e.code.slice(5);
      if (st.lift.lift.levels.includes(to) && to !== st.lift.lv) { e.stopImmediatePropagation(); rideLift(st.lift, to); }
      return;
    }
    if (e.code === "KeyI" && !e.ctrlKey && !e.metaKey) { toggle(); }
  }, true);

  // ── 동 고르기 (I) ──
  const panel = Object.assign(document.createElement("div"), { id: "inPanel" }); document.body.appendChild(panel);
  function toggle(show) {
    const on = show ?? panel.style.display !== "block";
    if (!on) { panel.style.display = "none"; return; }
    panel.innerHTML = `<h3>동 안으로 들어가 보기</h3>` + dongs.map((d) => {
      const e = man.dongs[d], ent = (e.interior.entries || []).map((x, i) => `<button data-d="${d}" data-e="${i}">↳ ${x.name}<small>${x.level}층 · ${x.kind === "dock" ? "도킹 출입" : "땅 출입"}</small></button>`).join("");
      return `<button data-d="${d}" data-e="0"><b>${d}동</b> ${e.label && e.label !== `${d}동` ? e.label : ""}<small>${(e.facts?.floors || "") && `${e.facts.floors}층 · `}출입구 ${(e.interior.entries || []).length}곳 · 승강기 ${(e.interior.lifts || []).length}</small></button>${ent}`;
    }).join("");
    panel.querySelectorAll("button").forEach((b) => (b.onclick = () => { toggle(false); goto(b.dataset.d, +b.dataset.e || 0); }));
    panel.style.display = "block";
    if (document.pointerLockElement) document.exitPointerLock();
  }
  // 그 동 출입구 앞으로 (땅 출입 = 바깥 2.2m 에서 문을 봄 · 도킹 = 그 문 안쪽 1m)
  async function goto(d, ei = 0) {
    if (!man.dongs[d]?.interior) return false;
    st.pin = d; try { return await goto0(d, ei); } finally { setTimeout(() => { if (st.pin === d) st.pin = null; }, 1500); }
  }
  async function goto0(d, ei) {
    hud?.toast?.(`${d}동 안으로 — 모형을 불러오는 중…`, 1800);
    const D = await enter(d); if (!D) return false;
    const ents = D.e.entries || [], en = ents[ei] || ents[0];
    const b = D.meta.bounds, cu = (b[0][0] + b[1][0]) / 2, cv = (b[0][2] + b[1][2]) / 2;
    let u, v, h, fu, fv;
    if (en) {
      const lvl0_ = (D.meta.levels || []).find((l) => l.i === en.level) || D.meta.levels[0];
      const lvl = { ...lvl0_, fl: entryFl(D, en) };
      const hz = doorZones(D).filter((z) => Math.abs(z.fl - lvl.fl) < 0.5 && Math.hypot(z.u - en.pt[0], z.v - en.pt[1]) > 0.2 && Math.hypot(z.u - en.pt[0], z.v - en.pt[1]) < 2.6)
        .sort((a, b) => Math.hypot(a.u - en.pt[0], a.v - en.pt[1]) - Math.hypot(b.u - en.pt[0], b.v - en.pt[1]))[0];
      let ou = en.pt[0] - (hz ? hz.u : cu), ov = en.pt[1] - (hz ? hz.v : cv); const n = Math.hypot(ou, ov) || 1; ou /= n; ov /= n;
      if (en.dir) { const m = Math.hypot(en.dir[0], en.dir[1]) || 1; ou = -en.dir[0] / m; ov = -en.dir[1] / m; }
      const k = en.kind === "dock" ? -1.0 : 2.2;
      u = en.pt[0] + ou * k; v = en.pt[1] + ov * k; h = lvl.fl; fu = -ou; fv = -ov;
      if (Math.abs(lvl.fl - lvl0_.fl) > 0.3) {                  // 층 바닥이 아닌 높이의 문(D동 원통 탑 램프 4.15m): 2.2m 밖이 그 아래 층 바닥이면 문 쪽으로 다가가며 문 높이의 바닥(램프)을 찾음 (2026-12-10)
        for (let q = k; q >= -0.6; q -= 0.1) { const t = toLocal(D, en.pt[0] + ou * q, lvl.fl + 1.0, en.pt[1] + ov * q), f = player.floorBelow(t.x, t.y, t.z, 2.0); if (f != null && Math.abs(f - toLocal(D, 0, lvl.fl, 0).y) < 0.3) { u = en.pt[0] + ou * q; v = en.pt[1] + ov * q; break; } } }
      if (en.kind === "dock" && d === "B") {                    // B동 도킹 문은 캐노피 위 바깥이라 그 층의 큰 실 안으로 (벽에서 가장 먼 자리 · 긴 쪽을 봄)
        const r = (D.meta.rooms || []).filter((x) => x.level === en.level && x.ring?.length > 2).sort((a, b) => b.area - a.area)[0];
        if (r) { let best = -1, au = 1e9, bu = -1e9, av = 1e9, bv = -1e9; for (const q of r.ring) { au = Math.min(au, q[0]); bu = Math.max(bu, q[0]); av = Math.min(av, q[1]); bv = Math.max(bv, q[1]); }
          for (let x = au; x <= bu; x += 0.4) for (let y = av; y <= bv; y += 0.4) { let ins = false, m = 1e9; for (let i = 0, j = r.ring.length - 1; i < r.ring.length; j = i++) { const P = r.ring[i], Q = r.ring[j]; if ((P[1] > y) !== (Q[1] > y) && x < (Q[0] - P[0]) * (y - P[1]) / (Q[1] - P[1]) + P[0]) ins = !ins; const L = (Q[0] - P[0]) ** 2 + (Q[1] - P[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - P[0]) * (Q[0] - P[0]) + (y - P[1]) * (Q[1] - P[1])) / L)); m = Math.min(m, Math.hypot(x - P[0] - t * (Q[0] - P[0]), y - P[1] - t * (Q[1] - P[1]))); }
            if (ins && Math.min(m, 0.9) + Math.hypot(x - (au + bu) / 2, y - (av + bv) / 2) * 0.03 > best) { best = Math.min(m, 0.9) + Math.hypot(x - (au + bu) / 2, y - (av + bv) / 2) * 0.03; u = x; v = y; } }
          const cx = (au + bu) / 2 - u, cy = (av + bv) / 2 - v, m = Math.hypot(cx, cy) || 1; fu = cx / m; fv = cy / m; } }
    } else { u = cu; v = b[1][2] + 3; h = 0; fu = 0; fv = -1; }
    const p = toLocal(D, u, h, v);
    await fadeDo(() => { player.placeAt(p.x, p.z, p.y + 1.2, yawOf(D, fu, fv)); });
    hud?.toast?.(`${d}동${en ? ` — ${en.name.replace(/주거동/g, "플랫폼")}` : ""} · I 다른 동 · 승강기 문 앞에서 숫자 키`, 4200);
    return true;
  }

  // ── 매 프레임 (걷기) ──
  const _p = new THREE.Vector3(), _v1 = new THREE.Vector3();
  function update(dt) {
    st.t += dt;
    if (!player.state.active) { const Dp = st.pin && st.cache.get(st.pin); if (Dp?.on) { lampStep(Dp, dt); return; } if (st.active) leaveAll(); return; }   // (걷지 않아도 고정한 동은 켜 둠 — 둥지 역순 걷기, 2026-12-10)
    _p.copy(player.state.pos);
    // 다가가면 불러와 끼움 · 멀어지면 되돌림 (0.25초마다)
    if (st.t - (st.last || 0) > 0.25) {
      st.last = st.t; let best = null, bd = 1e9;
      for (const d of dongs) {
        const B = st.cache.get(d)?.box || outer[d]; if (!B) continue;
        const dx = Math.max(B.min.x - _p.x, 0, _p.x - B.max.x), dz = Math.max(B.min.z - _p.z, 0, _p.z - B.max.z), dy = Math.max(B.min.y - _p.y - 3, 0, _p.y - B.max.y - 3), dist = Math.hypot(dx, dz, dy);
        const D = st.cache.get(d);
        if (dist < ENTER_PAD && !D?.on && !st.loading.has(d)) enter(d);
        else if (dist > LEAVE_PAD && D?.on && st.pin !== d) leave(d);
        if (D?.on && dist < bd) { bd = dist; best = d; }
      }
      if (best && best !== st.active && !st.cache.get(best).entering) activate(best, st.cache.get(best));   // 켜진 동이 여럿이면 가장 가까운 동이 지금 동
    }
    const D = st.active && st.cache.get(st.active);
    lampStep(D, dt);
    if (D?.aq?.loaded && camera) { const on = D.aq.group.visible = D.aq.near(camera.position); if (on) D.aq.update(dt, camera.position); LU.uAq.value.set(D.aq.CX, D.aq.CZ, 1.57, on ? 0.3 : 0); } else LU.uAq.value.w = 0;
    phys?.setAutostep?.(D ? 0.4 : 0.45); phys?.setBody?.(D ? 0.24 : 0.35, D ? 1.6 : 1.75);
    if (!D) { if (st.terrOff) { st.terrOff = false; phys?.setTerrainEnabled?.(true); } st.inside = false; st.near = false; hudSet(null); liftSet(null); probeStep(null); windowStep(null); return; }
    const inside = _p.x > D.box.min.x - 0.5 && _p.x < D.box.max.x + 0.5 && _p.z > D.box.min.z - 0.5 && _p.z < D.box.max.z + 0.5;
    st.near = inside;
    // 문 자리(출입구 · 외피 문 자리) 안이면 벽 · 유리 부딪힘을 잠깐 끔 — 큰 유리 삼각형이 문 자리를 가로질러도 지나가게 (바닥 · 계단 · 가구는 그대로)
    const w0 = where(D, _p), Z = D.zones || (D.zones = doorZones(D));
    const zi = Z.findIndex((z) => Math.abs(w0.h - z.fl) < 1.2 && Math.hypot(w0.u - z.u, w0.v - z.v) < z.r + 0.15), inDoor = zi >= 0 ? zi : -1;
    if (inDoor !== (D.doorOpen ?? -1)) { const old = D.doorOpen ?? -1; D.doorOpen = inDoor;
      if (old >= 0) phys?.setStaticEnabled?.((D.proxy || []).filter((m) => m.userData.cut && m.userData.zones?.has(old)), true);
      if (inDoor >= 0) phys?.setStaticEnabled?.((D.proxy || []).filter((m) => m.userData.cut && m.userData.zones?.has(inDoor)), false); }
    // 문 자리 안: 문 양옆 벽(벽 두께 × 문 폭 바깥)에는 몸이 못 들어가게 — 가까운 쪽(문 안쪽 · 벽 앞)으로 밀어냄
    // 문 자리 안(벽 부딪힘을 끈 동안): 문틀 안쪽으로 들어선 몸이 옆으로 걸어 벽 두께 속으로 들어가지 못하게 — 옆 방향만 문틀 안쪽으로 되돌림.
    //   문틀 = 메인이 보기 설명 json 에 넣은 door_jambs [층, u0, v0, u1, v1, 지나가는 축]. 벽 두께 구간 = 그 사각형 중 실 · 데크가 아닌 곳.
    //   (2026-12-10: D동 6층 테라스 문 옆으로 걸으면 흰 블록 벽 속으로 들어가 끼였음. 비스듬히 다가오는 몸은 막지 않음 — 문틀 사각형이 벽 앞뒤로 여유를 둬서 막으면 다른 문들이 막혔음)
    if (JAMB && inDoor >= 0 && !player.state.fly && w0.lv && D.meta.door_jambs?.length) {
      const HR = (D.e.holes || []).filter((h) => h.rect), onHole = ([lv, a0, b0, a1, b1]) => HR.some((h) => h.level === lv && Math.min(a1, Math.max(h.rect[0], h.rect[2])) - Math.max(a0, Math.min(h.rect[0], h.rect[2])) > 0.1 && Math.min(b1, Math.max(h.rect[1], h.rect[3])) - Math.max(b0, Math.min(h.rect[1], h.rect[3])) > 0.1);
      const J = D.jambs || (D.jambs = D.meta.door_jambs.filter(onHole).map(([lv, a0, b0, a1, b1, ax]) => {   /* 외피 문 자리(벽 부딪힘을 끄는 곳)의 문틀만 — 그린 벽의 문은 벽이 그대로 막음 */ const L = lv, rooms = (D.meta.rooms || []).filter((r) => r.level === L && r.ring), decks = (D.e.decks || []).filter((x) => x.level === L && x.rect);
        const sp = (u, v) => rooms.some((r) => inRing(u, v, r.ring)) || decks.some((x) => { const q = x.rect; return u > Math.min(q[0], q[2]) && u < Math.max(q[0], q[2]) && v > Math.min(q[1], q[3]) && v < Math.max(q[1], q[3]); });
        const d0 = ax === "u" ? a0 : b0, d1 = ax === "u" ? a1 : b1, m0 = ax === "u" ? b0 : a0, m1 = ax === "u" ? b1 : a1, mc = (m0 + m1) / 2; let s0 = null, s1 = null;
        for (let t = d0; t <= d1 + 1e-6; t += 0.02) if (!sp(ax === "u" ? t : mc, ax === "u" ? mc : t)) { if (s0 == null) s0 = t; s1 = t; }
        return { lv, ax, s0: s0 ?? d0, s1: s1 ?? d1, m0, m1 }; }));
      const at = (j) => ({ al: j.ax === "u" ? w0.u : w0.v, la: j.ax === "u" ? w0.v : w0.u });
      let k = st.inOpen != null && J[st.inOpen]?.lv === w0.lv.i ? st.inOpen : -1;
      if (k >= 0) { const j = J[k], { al } = at(j); if (al < j.s0 || al > j.s1) k = -1; }
      if (k < 0) k = J.findIndex((j) => { if (j.lv !== w0.lv.i) return false; const { al, la } = at(j); return al >= j.s0 && al <= j.s1 && la >= j.m0 && la <= j.m1; });
      st.inOpen = k >= 0 ? k : null;
      if (k >= 0) { const j = J[k], { la } = at(j);
        if ((la < j.m0 || la > j.m1) && inSolid(D, w0, j.ax === "u" ? 1 : 0, j.ax === "u" ? 0 : 1, 0.8) && inSolid(D, w0, j.ax === "u" ? -1 : 0, j.ax === "u" ? 0 : -1, 0.8)) {   /* 지나가는 방향 앞뒤 둘 다 벽 안쪽 면 = 벽 두께 속 */ const lt = Math.min(Math.max(la, j.m0), j.m1), nu = j.ax === "u" ? w0.u : lt, nv = j.ax === "u" ? lt : w0.v;
          const w = new THREE.Vector3(nu, w0.h, nv).applyMatrix4(D.group.matrixWorld); st.jambN = (st.jambN || 0) + 1; st.jambLast = [j.lv, +la.toFixed(2), +lt.toFixed(2)];
          if (w.distanceTo(_p) > 0.002 && w.distanceTo(_p) < 1.0) { player.state.pos.copy(w); phys?.place?.(w.x, w.y, w.z); _p.copy(w); } } } }
    else st.inOpen = null;
    // 떨어짐 막기: 지형 · 바닥 아래로 빠지면 마지막으로 서 있던 자리로
    const gNow = field?.at?.(_p.x, _p.z);
    if (player.state.onGround && !player.state.fly) st.safe = _p.clone();
    // 땅이 실 바닥보다 높은 동(F동 지하 · 2층 타워 — 땅이 바닥보다 1.9m 위): 실 · 계단 안에 있고 1.6m 둘레 땅이 발보다 높으면 지형 부딪힘을 끔 (모형 바닥이 받침). 밖으로 나오거나 땅 위로 올라오면 다시 켬
    { const sq = inside ? (D.e.stairs || []).filter((q) => q.rect && w0.u > q.rect[0] - 0.4 && w0.u < q.rect[2] + 0.4 && w0.v > q.rect[1] - 0.4 && w0.v < q.rect[3] + 0.4) : [], inM = inside && (!!w0.room || sq.length > 0);
      // 계단 위(참 포함)에서는 발 대신 그 계단 아래층 바닥과 견줌 — 참 높이에 땅이 있으면 내려가던 사람이 땅 위로 걸어 나가 막혔음 (F동 3 → 2층, 2026-12-10)
      let ref = _p.y; for (const q of sq) { const fl = (D.meta.levels || []).find((l) => l.i === q.level)?.fl; if (fl != null) ref = Math.min(ref, _v1.set(0, fl, 0).applyMatrix4(D.M).y); }
      let hiG = gNow ?? -1e9; if (inside) for (const [ax, az] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) { const g = field?.at?.(_p.x + ax, _p.z + az); if (g != null && g > hiG) hiG = g; }
      const off = !player.state.fly && ((inM && hiG > ref + 0.1) || (!!st.terrOff && inside && gNow != null && gNow > _p.y + 0.1));
      if (off !== !!st.terrOff) { st.terrOff = off; phys?.setTerrainEnabled?.(!off); } }
    if (gNow != null && _p.y < gNow - 6 && !w0.room && !st.terrOff && st.safe) { player.placeAt(st.safe.x, st.safe.z, st.safe.y + 1.0, player.state.yaw); hud?.toast?.("발밑이 비어 있던 자리 — 서 있던 곳으로 되돌림"); }
    const w = w0;
    st.inside = inside && !!w.room && w.room.use !== "테라스";
    hudSet(inside && (w.room || w.lv) ? w : null, D);
    probeStep(D, w);
    windowStep(D, w);
    const L = inside ? nearLift(D, w) : null;
    if ((L && (!st.lift || st.lift.lift !== L.lift || st.lift.lv !== L.lv)) || (!L && st.lift)) liftSet(L);
  }
  // 실내등 균일 변수 (가까운 등 12개 · 같은 층 위아래 4m 안) · 낮에는 약하게 · 밤 · 비 오는 날 밝게
  const _lw = new THREE.Vector3();
  function lampStep(D, dt) {
    const k = 1 - Math.exp(-dt * 3);
    LU.uInK.value += ((st.inside ? 1 : 0) - LU.uInK.value) * k; U.uSkyIn.value = 1 - LU.uInK.value;
    const night = U.uLamp?.value || 0;
    { const dn = 1 - Math.min(1, U.uNight?.value || 0); GI.uGiSky.value.copy(U.uFogColor.value).lerp(GI_W.setRGB(0.55, 0.62, 0.72).multiplyScalar(0.9 * dn), 0.5).multiplyScalar(GIK.sky); GI.uGiSun.value.copy(U.uSunColor.value).multiplyScalar(GIK.sun * dn); GI.uGiLamp.value.setRGB(1, 0.93, 0.82).multiplyScalar(GIK.lamp * (0.45 + 1.2 * night)); }
    LU.uLi.value = 2.2 + 2.6 * night; LU.uLe.value = 1.4 + 1.8 * night;      // (밤: 반사 구가 등 빛을 한 번 더 모으므로 직접 빛은 덜)
    if (!D || !D.lamps?.length) { LU.uLn.value = 0; return; }
    if ((st.lampT = (st.lampT || 0) + dt) < 0.2 && LU.uLn.value) return;
    st.lampT = 0;
    const c = [];
    for (const L of D.lamps) {
      _lw.copy(L.m).applyMatrix4(D.M);
      const dy = _lw.y - _p.y;
      if (dy < -0.5 || dy > 4.5) continue;
      c.push([Math.hypot(_lw.x - _p.x, _lw.z - _p.z), L, _lw.clone()]);
    }
    c.sort((a, b) => a[0] - b[0]);
    const n = Math.min(NL, c.length);
    for (let i = 0; i < n; i++) { const [, L, w] = c[i]; LU.uLp.value[i].set(w.x, w.y, w.z, 4.6); LU.uLb.value[i].set(L.box[0], L.box[1], L.box[2], L.box[3]); }
    LU.uLn.value = n;
  }
  // 주소로 바로: ?inside=A (&e=출입구 번호)
  const q = new URLSearchParams((window.__MQ ?? location.search));
  // 1층 로비 → 계획서 계단(U · 곧은)을 차례로 올라 → 도킹 출입구 밖까지 걷는 길 (세계 좌표, 바닥 높이) — 둥지 '체험하기의 역순' (2026-12-10 사용자)
  //   계단은 crowdsim 길 그물 · 보이지 않는 경사판과 같은 배치. 층 사이 · 마지막 문까지는 곧게 가되 벽(광선)에 막히면 ㄱ자로 돌아감
  function climbRoute(d) {
    const D = st.cache.get(d); if (!D) return null; const flOf = (i) => (D.meta.levels || []).find((l) => l.i === i)?.fl, E = D.e.entries || [];
    const g0 = E.find((e) => e.kind === "ground" && /로비/.test(e.name || "")) || E.find((e) => e.kind === "ground"), k = E.find((e) => e.kind === "dock"); if (!g0 || !k || flOf(g0.level) == null || flOf(k.level) == null) return null;
    const pts = [], W = (u, h, v) => new THREE.Vector3(u, h, v).applyMatrix4(D.M), cur = { u: 0, v: 0, h: 0 };
    const clear = (a, b) => { for (const hh of [0.6, 1.3]) for (const off of [-0.3, 0, 0.3]) { const A = W(a[0], a[2] + hh, a[1]), B = W(b[0], b[2] + hh, b[1]), dv = B.clone().sub(A), L = dv.length(); if (L < 0.05) continue; dv.divideScalar(L); const sx = -dv.z * off, sz = dv.x * off; const h = phys?.rayHit?.(A.x + sx, A.y, A.z + sz, dv.x, dv.y, dv.z, L); if (h != null && h < L - 0.15) return false; } return true; };   // 몸 폭(±0.3) · 무릎 · 가슴 높이로 — 가구 · 기둥을 지나가지 않게
    // 막힌 곧은 길은 0.25m 칸 길찾기로 돌아감 (몸 반지름 0.28 · 0.3 ~ 1.6m 높이가 빈 칸만 — 둥지 3층에서 벽 속을 지나갔음, 2026-12-10)
    const free = (u, v, h) => { const P = W(u, h, v); return !phys?.overlap?.(P.x, P.y, P.z, 0.28, 0.3, 1.6); };
    const grid = (a, b) => { const S = 0.25, u0 = Math.min(a[0], b[0]) - 3, v0 = Math.min(a[1], b[1]) - 3, nu = Math.ceil((Math.abs(a[0] - b[0]) + 6) / S) + 1, nv = Math.ceil((Math.abs(a[1] - b[1]) + 6) / S) + 1; if (nu * nv > 9000) return null;
      const id = (i, j) => j * nu + i, C = new Int8Array(nu * nv), prev = new Int32Array(nu * nv).fill(-1), cell = (u, v) => [Math.round((u - u0) / S), Math.round((v - v0) / S)], ok = (i, j) => { const k = id(i, j); if (!C[k]) C[k] = free(u0 + i * S, v0 + j * S, a[2]) ? 1 : 2; return C[k] === 1; };
      const [si, sj] = cell(a[0], a[1]), [ei, ej] = cell(b[0], b[1]); const q = [id(si, sj)]; prev[q[0]] = q[0]; C[q[0]] = 1; C[id(ei, ej)] = 1;
      for (let h = 0; h < q.length; h++) { const k = q[h], i = k % nu, j = (k - i) / nu; if (i === ei && j === ej) break; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= nu || nj >= nv) continue; const nk = id(ni, nj); if (prev[nk] >= 0 || !ok(ni, nj)) continue; if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue; prev[nk] = k; q.push(nk); } }
      const ek = id(ei, ej); if (prev[ek] < 0) return null; const out = []; for (let k = ek; k !== prev[k]; k = prev[k]) { const i = k % nu, j = (k - i) / nu; out.push([u0 + i * S, v0 + j * S]); } out.reverse();
      const sm = []; let last = [a[0], a[1]]; for (let i = 0; i < out.length - 1; i++) if (!clear([last[0], last[1], a[2]], [out[i + 1][0], out[i + 1][1], a[2]])) { sm.push(out[i]); last = out[i]; } return sm; };
    const go = (u, v, h) => { const a = [cur.u, cur.v, cur.h], b = [u, v, h]; if (pts.length && Math.abs(h - cur.h) < 0.3 && !clear(a, b)) { let done = false; for (const m of [[cur.u, v], [u, cur.v]]) if (clear(a, [m[0], m[1], h]) && clear([m[0], m[1], h], b)) { pts.push(W(m[0], h, m[1])); done = true; break; }
        if (!done) { const g = grid([cur.u, cur.v, h], [u, v, h]); if (g) for (const [gu, gv] of g) pts.push(W(gu, h, gv)); } } pts.push(W(u, h, v)); cur.u = u; cur.v = v; cur.h = h; };
    // 로비: 입구에서 건물 안쪽(가장 가까운 계단 쪽)으로 2.5 m 들어온 자리부터
    const S0 = (D.e.stairs || []).filter((q) => q.rect && q.level >= g0.level && q.level < k.level).sort((a, b) => a.level - b.level);
    const f0 = flOf(g0.level); { const q = S0[0], cu = q ? (q.rect[0] + q.rect[2]) / 2 : g0.pt[0], cv = q ? (q.rect[1] + q.rect[3]) / 2 : g0.pt[1], du = cu - g0.pt[0], dv = cv - g0.pt[1], l = Math.hypot(du, dv) || 1; cur.u = g0.pt[0] + du / l * 2.5; cur.v = g0.pt[1] + dv / l * 2.5; cur.h = f0; pts.push(W(cur.u, cur.h, cur.v)); }
    for (const q of S0) { const h0 = flOf(q.level), h1 = flOf(q.level + 1); if (h0 == null || h1 == null) continue; const H = h1 - h0, [u0, v0, u1, v1] = q.rect, dr = String(q.dir || "u+"), ax = dr[0] === "u" ? 0 : 1, sg = dr.endsWith("-") ? -1 : 1;
      const lo = ax ? v0 : u0, hi = ax ? v1 : u1, wlo = ax ? u0 : v0, whi = ax ? u1 : v1, Ln = hi - lo, Wd = whi - wlo, s0 = sg > 0 ? lo : hi, at = (sl, wl, h) => (ax ? [wl, sl, h] : [sl, wl, h]), G = (sl, wl, h) => { const [u, v, hh] = at(sl, wl, h); go(u, v, hh); };
      if (q.type === "U") { const wf = (Wd - 0.1) / 2, land = Math.max(0.9, wf), n = q.n || Math.max(2, Math.ceil(H / 0.18 - 1e-9)), n1 = Math.ceil(n / 2), hm = H * n1 / n, sa = q.side !== "b", c1 = sa ? wlo + wf / 2 : whi - wf / 2, c2 = sa ? whi - wf / 2 : wlo + wf / 2, se = s0 + sg * (Ln - land), sl = s0 + sg * (Ln - land / 2);
        G(s0 - sg * 0.9, c1, h0); G(s0 + sg * 0.15, c1, h0 + 0.03); G(se, c1, h0 + hm); G(sl, c1, h0 + hm); G(sl, c2, h0 + hm); G(se, c2, h0 + hm); G(s0 - sg * 0.1, c2, h1); G(s0 - sg * 0.9, c2, h1); }
      else { const cw = (wlo + whi) / 2; G(s0 - sg * 0.9, cw, h0); G(s0 + sg * 0.15, cw, h0 + 0.03); G(s0 + sg * Ln, cw, h1); G(s0 + sg * (Ln + 0.8), cw, h1); } }
    const fk = flOf(k.level), dd = k.dir || [0, 0], dl = Math.hypot(dd[0], dd[1]) || 1; go(k.pt[0] - dd[0] / dl * 1.2, k.pt[1] - dd[1] / dl * 1.2, fk); go(k.pt[0], k.pt[1], fk); go(k.pt[0] + dd[0] / dl * 1.5, k.pt[1] + dd[1] / dl * 1.5, fk);
    return pts;
  }
  return { __load: load, climbRoute, liftDoor, liftNow: () => st.lift, jambDbg: () => [st.jambN || 0, st.jambLast || null], rampDbg: (d) => st.cache.get(d)?.rampDbg, keymap, dongs, farMeshes: () => [...FAR.values()].flatMap((g) => g.children.filter((m) => m.isMesh)), cache: st.cache, buildFar, buildOpen, pin: (d) => { st.pin = d; }, dockEntry: (d) => (man.dongs[d]?.interior?.entries || []).findIndex((x) => x.kind === "dock"), update, goto, toggle, enter, prewarm, leave, leaveAll, active: () => st.active, isInside: () => !!st.inside, isNear: () => !!st.near, where: (p) => { const D = st.active && st.cache.get(st.active); return D ? where(D, p) : null; },
    gi: GI, giK: GIK, lamps: LU, probe: PB, probeU: PU, win: WU, winK: (k, a) => { if (k != null) WIN_K = k; if (a != null) WIN_AMB = a; st.winKey = null; return [WIN_K, WIN_AMB]; }, startFromUrl: () => (q.get("inside") ? goto(q.get("inside").toUpperCase(), +q.get("e") || 0) : null) };
}
