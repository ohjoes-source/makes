// 발표 화면 — 실제 지도 자료: 사이트 좌표 ↔ 위경도, 타일을 한 장으로 잇기(위성 · 고도), 위성사진을 덮은 바깥 지형 재질.
//   위성 = 브이월드 WMTS Satellite (서버 /api/tile/sat 가 그때그때 받아 넘김 — 저장 안 함, 화면 오른쪽 아래 출처 표기)
//   고도 = AWS Terrain Tiles terrarium (Mapzen 외 — SRTM 등, 공개 · 출처 표기)  → 높이 = (R·256 + G + B/256) − 32768 m
//   사이트 좌표: x = 동, y = 북 (화면 z = −y). 원점 위경도 = 발표.json 의 geo.
import * as THREE from "three";
import { shareUniforms, U, noEdge } from "./env.js";
import { NOISE_GLSL } from "./materials.js";

const D2R = Math.PI / 180;
export function makeGeo(lat0, lon0) {
  const mLat = 111132.92 - 559.82 * Math.cos(2 * lat0 * D2R) + 1.175 * Math.cos(4 * lat0 * D2R);
  const mLon = 111412.84 * Math.cos(lat0 * D2R) - 93.5 * Math.cos(3 * lat0 * D2R);
  return { lat0, lon0, toLL: (x, y) => [lat0 + y / mLat, lon0 + x / mLon], toXY: (lat, lon) => [(lon - lon0) * mLon, (lat - lat0) * mLat] };
}
const tileF = (lat, lon, z) => { const n = 2 ** z; return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(lat * D2R)) / Math.PI) / 2) * n]; };
const tileLL = (tx, ty, z) => { const n = 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) / D2R, (tx / n) * 360 - 180]; };

// 사이트 사각형(x0..x1 동, y0..y1 북)을 덮는 타일을 받아 캔버스 한 장 → { canvas, x0, x1, y0, y1 (사이트 좌표), ok, bad }
export async function mosaic(geo, box, z, kind, { conc = 10, onTile } = {}) {
  const [latN, lonW] = geo.toLL(box.x0, box.y1), [latS, lonE] = geo.toLL(box.x1, box.y0);
  const [fx0, fy0] = tileF(latN, lonW, z), [fx1, fy1] = tileF(latS, lonE, z);
  const ix0 = Math.floor(fx0), iy0 = Math.floor(fy0), ix1 = Math.floor(fx1), iy1 = Math.floor(fy1);
  const nx = ix1 - ix0 + 1, ny = iy1 - iy0 + 1;
  const cv = document.createElement("canvas"); cv.width = nx * 256; cv.height = ny * 256;
  const g = cv.getContext("2d", { willReadFrequently: kind === "dem" });
  const jobs = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) jobs.push([i, j]);
  let ok = 0, bad = 0;
  async function worker() {
    for (;;) {
      const jb = jobs.shift(); if (!jb) return;
      const [i, j] = jb, tx = ix0 + i, ty = iy0 + j;
      const url = kind === "sat" ? `/api/tile/sat/${z}/${ty}/${tx}.jpg` : `/api/tile/dem/${z}/${tx}/${ty}.png`;
      try {
        const r = await fetch(url); if (!r.ok) throw new Error(r.status);
        const bmp = await createImageBitmap(await r.blob(), kind === "dem" ? { colorSpaceConversion: "none", premultiplyAlpha: "none" } : {});
        g.drawImage(bmp, i * 256, j * 256); bmp.close?.(); ok++;
      } catch { bad++; if (bad > 6 && ok === 0) { jobs.length = 0; return; } }
      onTile?.(ok + bad, nx * ny);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  const nw = tileLL(ix0, iy0, z), se = tileLL(ix1 + 1, iy1 + 1, z);
  const [x0, y1] = geo.toXY(nw[0], nw[1]), [x1, y0] = geo.toXY(se[0], se[1]);
  return { canvas: cv, x0, x1, y0, y1, ok, bad, z };
}

// 고도 모자이크 → 사이트 좌표 (x, y) 의 높이 (m, 쌍선형) — 바다(ETOPO)는 음수
export function demSampler(m) {
  const { width: W, height: H } = m.canvas, px = m.canvas.getContext("2d").getImageData(0, 0, W, H).data;
  const h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
  return (x, y) => {
    const u = ((x - m.x0) / (m.x1 - m.x0)) * W - 0.5, v = ((m.y1 - y) / (m.y1 - m.y0)) * H - 0.5;
    if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) return null;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * W + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + W] * (1 - a) + h[k + W + 1] * a) * b;
  };
}
// 위성 모자이크 → 사이트 좌표의 색 (선형 RGB, 3×3 평균) — 지붕 색
export function colorSampler(m) {
  const { width: W, height: H } = m.canvas, px = m.canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const lin = (c) => Math.pow(c / 255, 2.2);
  return (x, y, r = 1) => {
    const u = Math.round(((x - m.x0) / (m.x1 - m.x0)) * W), v = Math.round(((m.y1 - y) / (m.y1 - m.y0)) * H);
    if (u < r || v < r || u >= W - r || v >= H - r) return null;
    let s0 = 0, s1 = 0, s2 = 0, n = 0;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const k = ((v + dj) * W + u + di) * 4; s0 += px[k]; s1 += px[k + 1]; s2 += px[k + 2]; n++; }
    return [lin(s0 / n), lin(s1 / n), lin(s2 / n)];
  };
}
export function orthoTexture(m) {
  const t = new THREE.CanvasTexture(m.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;   // 캔버스 위 = 북 = v 0 (2026-12-09 까지 남북이 뒤집혀 있었음)
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  // 화면 좌표 (x, z) → uv: u = (x − x0)/(x1 − x0), v = (z − (−y1))/(y1 − y0)  (캔버스 위 = 북)
  t.userData.bounds = new THREE.Vector4(m.x0, -m.y1, 1 / (m.x1 - m.x0), 1 / (m.y1 - m.y0));
  return t;
}

// 바깥 지형 재질: 위성사진 색 + 잔 무늬 (먼 곳이라 사진이 곧 재질)
// 더 또렷한 위성사진 한 장을 그 자리에만 (전국 장면 — 연장 브릿지가 지나는 북쪽 골짜기). 안 쓰면 uHB.z = 0
export const GROUND_HI = { tHi: { value: null }, uHB: { value: new THREE.Vector4(0, 0, 0, 0) } };
export function orthoGroundMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh); Object.assign(sh.uniforms, { tOrtho: { value: tex }, uOB: { value: tex.userData.bounds } }, GROUND_HI);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP; uniform sampler2D tOrtho, tHi; uniform vec4 uOB, uHB;\n#ifndef USE_FOG\nuniform vec3 uSunDir;\n#endif\n${NOISE_GLSL}
      float crown( vec2 p ) { vec2 ip = floor( p ), fp = fract( p ); float d = 8.0;
        for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) { vec2 o = vec2( float( i ), float( j ) ), c = ip + o;
          vec2 r = fract( sin( vec2( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); d = min( d, length( o + 0.15 + 0.7 * r - fp ) ); }
        return 1.0 - smoothstep( 0.0, 0.78, d ); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 ou = vec2( ( vWP.x - uOB.x ) * uOB.z, ( vWP.z - uOB.y ) * uOB.w );
        vec3 oc = texture2D( tOrtho, clamp( ou, 0.001, 0.999 ) ).rgb;
        if ( uHB.z > 0.0 ) { vec2 hu = vec2( ( vWP.x - uHB.x ) * uHB.z, ( vWP.z - uHB.y ) * uHB.w ), q = min( hu, 1.0 - hu ); float e = smoothstep( 0.0, 0.08, min( q.x, q.y ) ); if ( e > 0.0 ) oc = mix( oc, texture2D( tHi, hu ).rgb, e ); }
        { float vg = smoothstep( 0.0, 0.1, oc.g - oc.r ) * smoothstep( -0.04, 0.03, oc.g - oc.b * 0.92 );   // 위성사진의 청록빛 초목(평균 63 · 113 · 99) → 풀 · 숲 녹색: 파랑을 빨강 아래로, 빨강 조금 올림
          oc.b = mix( oc.b, min( oc.b, oc.r * 0.78 + 0.015 ), vg * 0.88 ); oc.r *= 1.0 + 0.14 * vg; oc.g *= 1.0 - 0.04 * vg; }
        float n = pnoise( vWP.xz * 0.35 ) * 0.5 + pnoise( vWP.xz * 1.7 ) * 0.5;
        // 숲 지붕 결 (2026-11-29 환경 실사화): 위성사진(z14 ≈ 10m/화소)만으로는 산이 매끈한 초록 언덕 → 숲(어둡고 초록이 도는 곳)에 나무 머리 덩어리(지름 ≈ 6.5m):
        //   머리 둥근 면의 해 쪽은 밝게 · 반대쪽과 머리 사이 틈은 어둡게. 덩어리가 화면에서 몇 화소 아래로 작아지면 평균 (반짝임 없음)
        { float l = dot( oc, vec3( 0.2126, 0.7152, 0.0722 ) ), grn = oc.g / max( 1e-3, ( oc.r + oc.b ) * 0.5 );
          float fm = smoothstep( 1.04, 1.3, grn ) * ( 1.0 - smoothstep( 0.06, 0.15, l ) );
          vec2 p = vWP.xz / 6.5; float fw = max( fwidth( p.x ), fwidth( p.y ) ), fa = 1.0 - smoothstep( 0.3, 0.9, fw );
          if ( fm * fa > 0.01 ) {
            float h0 = crown( p ), hx = crown( p + vec2( 0.2, 0.0 ) ), hz = crown( p + vec2( 0.0, 0.2 ) );
            vec3 nn = normalize( vec3( -( hx - h0 ) * 3.0, 1.0, -( hz - h0 ) * 3.0 ) );
            float lit = clamp( dot( nn, uSunDir ), 0.0, 1.0 ) / max( uSunDir.y, 0.18 );
            float sh = ( 0.5 + 0.55 * h0 ) * mix( 0.72, 1.18, clamp( lit, 0.0, 1.6 ) / 1.6 );
            oc *= mix( 1.0, sh, fm * fa ); } }
        { float gx = max( oc.g - max( oc.r, oc.b ), 0.0 ); oc.r += 0.52 * gx; oc.g -= 0.24 * gx; oc.b += 0.12 * gx; }
        diffuseColor.rgb = oc * 0.86 * ( 0.9 + 0.2 * n );`);
  };
  m.customProgramCacheKey = () => "ortho-ground";
  return noEdge(m);
}
