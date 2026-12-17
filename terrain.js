// 발표 화면 — 실제 지형.
//   사이트 지형은 2m 단차(등고선 모형)라 그대로는 계단으로 보임 → 위에서 내려다본 높이 그림을 GPU 로 '단차 풀기':
//   흐림(큰 반경 → 작은 반경) 뒤 칸마다 원래 단 높이 ± 1m 안으로 묶기를 되풀이 → 매끈한 면이 원래 단 높이 띠 안을 지나감.
//   건물 · 기둥 · 동 모델이 땅에 닿는 칸(아래에서 올려다본 밑면 높이로 앎)은 원래 높이 그대로(뜨거나 묻히지 않게),
//   바다 칸은 해안에서 멀수록 깊어지는 바다 밑(5%) → 해변이 물속으로 이어지고, 물 셰이더가 깊이로 얕은 물 색 · 거품을 냄.
//   결과 = 높이 배열(걷기 · 나무 · 카메라) + R32F 텍스처(물 · 풀) + 지형 메시(1024² 격자) — 원래 대지 · 도로 · 보도 메시는 숨김.
//   재질 = Poly Haven 사진 질감 배열(풀 · 숲 바닥 · 모래 · 바위 · 아스팔트 · 보도블록) + 위에서 구운 종류 그림(도로 · 보도 · 호수).
import { gradePaving } from "./paving.js";
import * as THREE from "three";
import { shareUniforms, noEdge } from "./env.js";
import { NOISE_GLSL } from "./materials.js";

const FSQ = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

// 위(또는 아래)에서 정사영으로 굽기. kind: 'height' (r = 월드 y) | 'class' (메시마다 color) — 반환 Float32 RGBA (행 0 = 남쪽 z1)
function bake(renderer, items, R, size, { below = false, kind = "height" } = {}) {
  const W = R.x1 - R.x0, H = R.z1 - R.z0, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 6000);
  if (below) { cam.up.set(0, 0, 1); cam.position.set(cx, -3000, cz); } else { cam.up.set(0, 0, -1); cam.position.set(cx, 3000, cz); }
  cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const scene = new THREE.Scene();
  const hMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: "varying float vH; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: "varying float vH; void main(){ gl_FragColor = vec4( vH, 0.0, 0.0, 1.0 ); }" });
  const tmp = [];
  for (const it of items) {
    const m = it.mesh;
    let mat = hMat;
    if (kind === "class") mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -(it.prio || 0), polygonOffsetUnits: -(it.prio || 0) * 4,
      uniforms: { uC: { value: new THREE.Vector4(...it.color) } },
      vertexShader: "void main(){ gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4( position, 1.0 ); }",
      fragmentShader: "uniform vec4 uC; void main(){ gl_FragColor = uC; }" });
    const proxy = new THREE.Mesh(m.geometry, mat); proxy.matrixAutoUpdate = false; proxy.matrix.copy(m.matrixWorld); proxy.matrixWorld.copy(m.matrixWorld);
    scene.add(proxy); tmp.push(mat);
  }
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  if (kind === "height") renderer.setClearColor(new THREE.Color(below ? 5000 : -5000, 0, 0), 1); else renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  renderer.setClearColor(cc, ca);
  const buf = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  rt.dispose(); for (const m of tmp) if (m !== hMat) m.dispose(); hMat.dispose();
  if (below) {   // 아래에서 본 그림은 위아래가 반대 → 행을 뒤집어 '행 0 = z1' 로 맞춤
    const row = size * 4, t = new Float32Array(row);
    for (let j = 0; j < size / 2; j++) { const a = j * row, b = (size - 1 - j) * row; t.set(buf.subarray(a, a + row)); buf.copyWithin(a, b, b + row); buf.set(t, b); }
  }
  return buf;
}

// 정사각 격자 제곱 거리 변환 (Felzenszwalb) — 땅에서 바다 칸까지 거리
function edt(mask, n) {
  const INF = 1e20, f = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) f[i] = mask[i] ? 0 : INF;
  const d1 = (src, off, stride, out) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      for (;;) { const p = v[k]; s = ((src[off + q * stride] + q * q) - (src[off + p * stride] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[0] = q; z[0] = -INF; z[1] = INF; k = 0; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; out[q] = (q - p) * (q - p) + src[off + p * stride]; }
  };
  const tmp = new Float64Array(n);
  for (let x = 0; x < n; x++) { d1(f, x, n, tmp); for (let y = 0; y < n; y++) f[x + y * n] = tmp[y]; }
  for (let y = 0; y < n; y++) { d1(f, y * n, 1, tmp); f.set(tmp, y * n); }
  return f;
}

// 고른 높이 (빈 칸은 둘레 유효 칸의 평균으로 메움) — 반경 r 칸 상자 흐림을 가로 · 세로로 (유효 칸 수로 나눔). 둘레에 유효 칸이 없으면 NaN
function blurValid(h, valid, n, r) {
  const s = new Float32Array(n * n), c = new Float32Array(n * n), out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) { let as = 0, ac = 0; const o = j * n;
    for (let i = -r; i < n; i++) { const ia = i + r, ir = i - r - 1;
      if (ia < n && valid[o + ia]) { as += h[o + ia]; ac++; } if (ir >= 0 && valid[o + ir]) { as -= h[o + ir]; ac--; }
      if (i >= 0) { s[o + i] = as; c[o + i] = ac; } } }
  for (let i = 0; i < n; i++) { let as = 0, ac = 0;
    for (let j = -r; j < n; j++) { const ja = j + r, jr = j - r - 1;
      if (ja < n) { as += s[ja * n + i]; ac += c[ja * n + i]; } if (jr >= 0) { as -= s[jr * n + i]; ac -= c[jr * n + i]; }
      if (j >= 0) out[j * n + i] = ac > 0.5 ? as / ac : NaN; } }
  return out;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildTerrain(renderer, { ground, contacts, rect, sea, size = 2048, gridN = 1024, streams = [], trench = null, pillars = [], paving = null, pads = [] }) {
  const R = rect, W = R.x1 - R.x0, Hh = R.z1 - R.z0, px = W / size;
  const top = bake(renderer, ground.map((m) => ({ mesh: m })), R, size);
  const cls = bake(renderer, ground.map((m) => ({ mesh: m, color: m.userData.kind === "road" ? [1, 0, 0, 1] : m.userData.kind === "walk" ? [0, 1, 0, 1] : [0, 0, 0, 1], prio: m.userData.kind === "road" ? 2 : m.userData.kind === "walk" ? 1 : 0 })), R, size, { kind: "class" });
  const bot = contacts.length ? bake(renderer, contacts.map((m) => ({ mesh: m })), R, size, { below: true }) : null;
  const N = size * size;
  const h0 = new Float32Array(N), land = new Uint8Array(N);
  for (let i = 0; i < N; i++) { h0[i] = top[i * 4]; land[i] = h0[i] > -1000 ? 1 : 0; }
  // ── 개울 (사이트 '하천' 판 — 2026-11-28 사용자: 물이 땅 높이에 떠 있었음, 실제는 땅보다 3m 쯤 아래 흐르는 개울) ──
  //   둑 높이 기준 = 개울 칸을 뺀 땅을 12m 반경으로 고른 높이(ref). 물 = ref − 3.0 (바다 + 0.15 밑으로는 안 감), 바닥 = 가장자리 ref − 1.4 → 2m 안쪽부터 ref − 3.7 (물 깊이 0.7),
  //   둑 바깥 1.8m 는 가장자리 높이로 부드럽게 내려감. 길(도로 · 보도)이 지나는 칸은 안 팜 (다리 · 암거). 사이트 판이 없던 개울 칸(바다로 보이던 곳)도 땅으로.
  const sTgt = new Float32Array(N).fill(NaN), sWat = new Float32Array(N).fill(NaN), noVeg = new Uint8Array(N); let moved0 = [];
  if (streams.length) {
    const sb = bake(renderer, streams.map((m) => ({ mesh: m, color: [1, 0, 0, 1] })), R, size, { kind: "class" });
    const sm = new Uint8Array(N), nsm = new Uint8Array(N); let ns = 0;
    for (let i = 0; i < N; i++) if (sb[i * 4] > 0.5) sm[i] = 1;
    // 브릿지 코어가 개울 안 · 바로 옆(반지름 + 2m)에 서 있으면 그 둘레에서만 개울을 옆으로 비킴 (2026-12-03 사용자: 코어가 개울에 들어가 승강기로 못 들어감):
    //   코어 → 개울 가운데 쪽으로 개울 그림을 밀어 읽음 (코어 8m 안 = 다 · 32m 에서 0 — 물길은 이어짐). 비켜 난 자리는 둑 높이의 땅.
    const sm0 = sm.slice(), moved = [];
    for (const [qx, qz, qr] of pillars) {
      const ci = Math.round((qx - R.x0) / W * size - 0.5), cj = Math.round((R.z1 - qz) / Hh * size - 0.5), need = qr + 2.0, nr = Math.ceil(12 / px); if (ci < nr || cj < nr || ci >= size - nr || cj >= size - nr) continue;
      let near = false, sx = 0, sz = 0, sn = 0; const cells = [];
      for (let b = -nr; b <= nr; b++) for (let a = -nr; a <= nr; a++) { if (!sm[(cj + b) * size + ci + a]) continue; const dx = a * px, dz = -b * px, d = Math.hypot(dx, dz); if (d > 12) continue; if (d < need) near = true; sx += dx; sz += dz; sn++; cells.push([dx, dz]); }
      if (!near) continue;
      let ux = -sx / sn, uz = -sz / sn, ul = Math.hypot(ux, uz); if (ul < 0.4) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;                // 개울 가운데 → 코어 방향
      let m = 0; for (const [dx, dz] of cells) { if (Math.abs(-dx * uz + dz * ux) > qr + 3) continue; m = Math.max(m, dx * ux + dz * uz + need); } m = Math.min(m, 9); if (m < 0.3) continue;
      const src = sm.slice(), wr = Math.ceil(32 / px);
      for (let b = -wr; b <= wr; b++) for (let a = -wr; a <= wr; a++) { const i = ci + a, j = cj + b; if (i < 0 || j < 0 || i >= size || j >= size) continue; const d = Math.hypot(a, b) * px; if (d > 32) continue;
        const w = d <= 8 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (d - 8) / 24), si = Math.round(i + ux * m * w / px), sj = Math.round(j - uz * m * w / px);
        sm[j * size + i] = si >= 0 && sj >= 0 && si < size && sj < size ? src[sj * size + si] : 0; }
      moved.push([+qx.toFixed(1), +qz.toFixed(1), +m.toFixed(1)]);
    }
    moved0 = moved; for (let i = 0; i < N; i++) { if (sm[i]) ns++; else nsm[i] = 1; }
    if (ns) {
      const valid = new Uint8Array(N); for (let i = 0; i < N; i++) valid[i] = land[i] && !sm[i] && !sm0[i] ? 1 : 0;
      const ref = blurValid(h0, valid, size, Math.round(12 / px));
      const dIn = edt(nsm, size), dOut = edt(sm, size);
      for (let k = 0; k < N; k++) {
        const r = ref[k]; if (!(r === r)) continue;
        const road = cls[k * 4] > 0.5 || cls[k * 4 + 1] > 0.5, wl = Math.max(r - 3.0, sea + 0.15);
        if (sm[k]) {
          noVeg[k] = 1; sWat[k] = wl; if (road) continue;
          const d = Math.sqrt(dIn[k]) * px;
          sTgt[k] = Math.min(r - (1.4 + 2.3 * sstep(0, 2.0, d)), wl + 0.6 - 1.3 * sstep(0.3, 2.0, d)); land[k] = 1;
        } else if (sm0[k] && !road) { const d = Math.sqrt(dOut[k]) * px; noVeg[k] = d < 2.0 ? 1 : 0; sTgt[k] = r - 1.4 * (1 - sstep(0, 1.8, d)); land[k] = 1;   // 개울이 비켜 난 자리 = 둑 높이의 땅
        } else if (land[k] && !road) {
          const d = Math.sqrt(dOut[k]) * px; if (d > 2.0) continue;
          noVeg[k] = 1; sTgt[k] = Math.min(h0[k], r - 1.4 * (1 - sstep(0, 1.8, d)));
        }
      }
    }
  }
  // ── 차고지 지하 진입 길 (2026-11-28 사용자: 주거동이 들어갔다 나오는 곳 — 자연 영역이 아님) ──
  //   판 길 칸 = 바닥(레일 윗면 − depth 를 앞뒤 7.5m 의 가장 낮은 레일로 — 평탄화 계획과 같은 생각, 매끈하게), 둘레 1.3m 도 바닥으로 낮춤 (콘크리트 옹벽 · 둘레 판이 덮음 — depot.js).
  //   흐림 동안은 판 길 칸을 둘레 땅 높이로 두어 둘레 땅이 끌려 내려가지 않게 하고, 끝나고 바닥으로 바꿈. 바닥은 시멘트 포장(줄눈 = 길 방향)으로 칠함.
  const tM = new Uint8Array(N); let tRef = null, tFloorAt = null;
  if (trench?.polys?.length && trench.tracks?.length) {
    for (const poly of trench.polys) scanPoly(poly, (k) => { tM[k] = 1; });
    const T = trench.tracks.map((t) => { const p = t.xy.map(([x, y]) => [x, -y]), s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      const fl = p.map((_, i) => { let m = 1e9; for (let j = 0; j < p.length; j++) if (Math.abs(s[j] - s[i]) <= 7.5) m = Math.min(m, t.z[j]); return m - (trench.depth || 8.56); });
      return { p, fl }; });
    tFloorAt = (x, z) => { let best = 1e18, f = null, ang = 0;
      for (const t of T) for (let i = 0; i < t.p.length; i++) { const d = (t.p[i][0] - x) ** 2 + (t.p[i][1] - z) ** 2; if (d < best) { best = d; f = t.fl[i]; const a = t.p[Math.max(0, i - 1)], b = t.p[Math.min(t.p.length - 1, i + 1)]; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
      return [f, ang]; };
    const valid = new Uint8Array(N); for (let i = 0; i < N; i++) valid[i] = land[i] && !tM[i] ? 1 : 0;
    tRef = blurValid(h0, valid, size, Math.round(8 / px));
  }
  const d2 = edt(land, size);
  // 칸마다 [아래, 위] 묶음 + 처음 값
  const lohi = new Float32Array(N * 4);
  let fixed = 0;
  for (let i = 0; i < N; i++) {
    let lo, hi, init;
    if (land[i]) {
      const h = h0[i];
      const touch = bot && bot[i * 4] < h + 0.9;
      if (touch) { lo = hi = h; fixed++; } else { lo = h - 1.0; hi = h + 1.0; }
      init = h;
      if (!touch && sTgt[i] === sTgt[i]) { const t = sTgt[i]; lo = t - 0.12; hi = t + 0.12; init = t; }                  // 개울 · 둑
      else if (tM[i] && tRef && tRef[i] === tRef[i]) { const t = tRef[i]; lo = t - 1.0; hi = t + 1.0; init = t; }      // 차고지 판 길: 흐림 동안은 둘레 땅 높이로
    } else {
      const d = Math.sqrt(d2[i]) * px, t = Math.max(-30, -3.0 - 0.14 * d);   // 해안에서 14% 로 깊어짐 (물가 몇 m 만 얕음)
      lo = t - 1.5; hi = Math.min(sea - 0.35, t + 1.0); init = t;
    }
    lohi[i * 4] = lo; lohi[i * 4 + 1] = hi; lohi[i * 4 + 2] = init; lohi[i * 4 + 3] = 1;
  }
  const bTex = new THREE.DataTexture(lohi, size, size, THREE.RGBAFormat, THREE.FloatType); bTex.needsUpdate = true;
  const mk = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const A = mk(), Bt = mk();
  const init = new THREE.ShaderMaterial({ uniforms: { tB: { value: bTex } }, vertexShader: FSQ, depthTest: false, depthWrite: false,
    fragmentShader: "varying vec2 vUv; uniform sampler2D tB; void main(){ gl_FragColor = vec4( texture2D( tB, vUv ).z, 0.0, 0.0, 1.0 ); }" });
  const blur = new THREE.ShaderMaterial({ uniforms: { tH: { value: null }, tB: { value: bTex }, uDir: { value: new THREE.Vector2() }, uClamp: { value: 0 } }, vertexShader: FSQ, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tH, tB; uniform vec2 uDir; uniform float uClamp;
      void main(){ float s = 0.0, w = 0.0;
        for ( int i = -8; i <= 8; i++ ) { float k = 1.0 - abs( float( i ) ) / 9.0; s += texture2D( tH, vUv + uDir * float( i ) ).r * k; w += k; }
        float h = s / w;
        if ( uClamp > 0.5 ) { vec4 b = texture2D( tB, vUv ); h = clamp( h, b.x, b.y ); }
        gl_FragColor = vec4( h, 0.0, 0.0, 1.0 ); }` });
  const fs = new THREE.Scene(), fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), init); q.frustumCulled = false; fs.add(q);
  const draw = (mat, rt) => { q.material = mat; renderer.setRenderTarget(rt); renderer.render(fs, fc); };
  draw(init, A);
  const sched = [96, 64, 48, 32, 24, 16, 12, 8, 6, 4, 3, 2, 1.5, 1, 1, 1];
  for (const r of sched) for (let rep = 0; rep < (r >= 16 ? 2 : 3); rep++) {
    const step = r / 8 / size;
    blur.uniforms.tH.value = A.texture; blur.uniforms.uDir.value.set(step, 0); blur.uniforms.uClamp.value = 0; draw(blur, Bt);
    blur.uniforms.tH.value = Bt.texture; blur.uniforms.uDir.value.set(0, step); blur.uniforms.uClamp.value = 1; draw(blur, A);
  }
  renderer.setRenderTarget(null);
  const out = new Float32Array(N * 4);
  renderer.readRenderTargetPixels(A, 0, 0, size, size, out);
  A.dispose(); Bt.dispose(); bTex.dispose(); bTex.image = { data: null, width: 1, height: 1 }; init.dispose(); blur.dispose();
  const Hf = new Float32Array(N); for (let i = 0; i < N; i++) Hf[i] = out[i * 4];
  // 찻길 구덩이 메우기 (2026-12-03 — 사이트 남서 끝 길 한가운데 2m 구덩이: 암거 · 다리 자리에서 도로 판이 끊겨 아래 땅이 구워짐):
  //   도로 칸끼리만 높이를 닫기 연산(10m 넓힌 최대 → 10m 좁힌 최소) — 폭 20m 안 되는 구덩이만 메움 (0.5 ~ 5m 깊이), 올리기만 · 차고지 판 길 제외
  let roadPits = 0; const pitMap = {};
  if (typeof cls !== "undefined") { const rd = new Uint8Array(N); for (let k = 0; k < N; k++) rd[k] = cls[k * 4] > 0.9 && !tM[k] ? 1 : 0;   // (0.9 = 찻길 안쪽만 — 가장자리 칸까지 올리면 둑 위에 혹이 생김)
    const r = Math.max(2, Math.round(10 / px)), tmp = new Float32Array(N), A1 = new Float32Array(N), B1 = new Float32Array(N);
    const pass = (src, dst, dx, dy, mx) => { const n1 = dx ? size : size, n2 = size; for (let a = 0; a < n2; a++) for (let b = 0; b < n1; b++) { const k = dx ? a * size + b : b * size + a; if (!rd[k]) { dst[k] = src[k]; continue; }
          let m = src[k]; for (const sg of [-1, 1]) for (let d = 1; d <= r; d++) { const c = b + sg * d; if (c < 0 || c >= size) break; const q = dx ? a * size + c : c * size + a; if (!rd[q]) break; const v = src[q]; if (mx ? v > m : v < m) m = v; } dst[k] = m; } };   // (찻길이 끊기면 거기서 멈춤 — 나란한 옆길 높이는 안 봄)
    pass(Hf, tmp, 1, 0, true); pass(tmp, A1, 0, 1, true); pass(A1, tmp, 1, 0, false); pass(tmp, B1, 0, 1, false);
    const ch = new Float32Array(N);
    // 메울 칸을 이어진 덩어리로 묶어, 가장 깊은 곳이 2.5m 넘는 덩어리만 메움 (얕은 굴곡은 원래 길 모양일 수 있어 그대로 둠)
    { const cand = new Uint8Array(N); for (let k = 0; k < N; k++) { if (!rd[k]) continue; const d = B1[k] - Hf[k]; if (d > 0.5 && d < 5) cand[k] = 1; }
      const seen = new Uint8Array(N);
      for (let k0 = 0; k0 < N; k0++) { if (!cand[k0] || seen[k0]) continue; const comp = [k0]; seen[k0] = 1; let mx = 0;
        for (let h = 0; h < comp.length; h++) { const k = comp[h], d = B1[k] - Hf[k]; if (d > mx) mx = d; const i = k % size;
          for (const m of [k - 1, k + 1, k - size, k + size, k - size - 1, k - size + 1, k + size - 1, k + size + 1]) { if (m < 0 || m >= N || seen[m] || !cand[m] || Math.abs((m % size) - i) > 1) continue; seen[m] = 1; comp.push(m); } }
        if (mx < 2.5) continue;
        for (const k of comp) { Hf[k] = B1[k]; ch[k] = 1; roadPits++; }
        const k = comp[0], i = k % size, jj = (k - i) / size; pitMap[Math.round(R.x0 + (i + 0.5) / size * W) + "," + Math.round(R.z1 - (jj + 0.5) / size * Hh)] = [comp.length, +mx.toFixed(1)]; } }
    // 메운 자리 둘레(8m)의 찻길은 찻길끼리 5m 평균으로 고름 (메운 턱 · 암거 위 혹이 남지 않게) — 그 밖의 찻길은 그대로
    if (roadPits) { const wv = blurValid(ch, rd, size, Math.round(8 / px)), sm2 = blurValid(Hf, rd, size, Math.round(5 / px));
      for (let k = 0; k < N; k++) { if (!rd[k]) continue; const w = Math.min(1, (wv[k] || 0) * 6); if (w > 0 && sm2[k] === sm2[k]) Hf[k] += (sm2[k] - Hf[k]) * w; } }
  }
  // 방파제 · 물양장 (2026-12-05 로드뷰 대조 — 율포항 방파제 다섯 곳: 실제는 폭 8 ~ 12m 콘크리트 판 + 곧은 옆벽인데, 좁은 아스팔트 길 + 바다로 흘러내리는 모래 · 풀 둑이었음):
  //   찻길 칸 중 맞은편 두 방향(16m 안)이 모두 바다인 칸 = 방파제 길 → 그 둘레 5.5m 안의 땅(둘레 8방향 중 3 넘게 바다)을 길 높이의 콘크리트 판으로 (종류 = 찻길 · 시멘트 포장, 풀 없음)
  const pierM = new Uint8Array(N); let pierN = 0;
  if (typeof cls !== "undefined" && sea != null) { const isSea = (k) => Hf[k] < sea - 0.25, R16 = Math.round(16 / px), dirs = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071]];
    const hit = (i, j, dx, dz, r) => { for (let d = 2; d <= r; d += 2) { const a = Math.round(i + dx * d), b = Math.round(j + dz * d); if (a < 0 || b < 0 || a >= size || b >= size) return false; if (isSea(b * size + a)) return true; } return false; };
    const core = new Uint8Array(N), st = 2;
    for (let j = 0; j < size; j += st) for (let i = 0; i < size; i += st) { const k = j * size + i; if (cls[k * 4] < 0.9 || tM[k] || isSea(k) || Hf[k] > sea + 6) continue;
      if (dirs.some(([dx, dz]) => hit(i, j, dx, dz, R16) && hit(i, j, -dx, -dz, R16))) core[k] = 1; }
    // 길 높이 (방파제 길 칸끼리 평균) → 둘레 5.5m 로 번짐
    const hv = blurValid(Hf, core, size, Math.round(7 / px)), rr = Math.round(5.5 / px), R9 = Math.round(9 / px), all8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
    for (let j = 0; j < size; j += st) for (let i = 0; i < size; i += st) { if (!core[j * size + i]) continue;
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) { if (di * di + dj * dj > rr * rr) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= size || b >= size) continue; const m = b * size + a; if (pierM[m] || tM[m]) continue;
        const h = hv[m]; if (!(h === h) || Hf[m] > h + 1.2 || Hf[m] < sea - 1.6) continue;
        if (cls[m * 4] < 0.9) { let ns = 0; for (const [dx, dz] of all8) if (hit(a, b, dx, dz, R9)) ns++; if (ns < 3) continue; }
        pierM[m] = 1; } }
    // 판 가운데 남은 모래 줄 메우기: 3.6m 넓혔다 좁힘 (닫기) — 새로 든 칸도 길 높이로
    { const rc = Math.round(3.6 / px), d1 = edt(pierM, size), big = new Uint8Array(N), inv = new Uint8Array(N); for (let k = 0; k < N; k++) { big[k] = pierM[k] || d1[k] <= rc * rc ? 1 : 0; inv[k] = big[k] ? 0 : 1; }
      const d2 = edt(inv, size), hv2 = blurValid(Hf, core, size, Math.round(12 / px));
      for (let k = 0; k < N; k++) { if (pierM[k] || !big[k] || d2[k] <= rc * rc || tM[k]) continue; const h = hv2[k]; if (!(h === h) || Hf[k] > h + 1.2 || Hf[k] < sea - 1.6) continue; pierM[k] = 1; hv[k] = h; } }
    for (let k = 0; k < N; k++) { if (!pierM[k]) continue; Hf[k] = hv[k]; cls[k * 4] = 1; cls[k * 4 + 1] = 0; cls[k * 4 + 2] = 0; noVeg[k] = 1; land[k] = 1; pierN++; }
  }
  // 입구 앞 땅 (pads — G동 입구 · 도킹이 땅에 닿는 자리): 문턱 높이까지 돋우고 둘레로 완만하게 (이미 뭍인 칸만 · 깎지는 않음)
  for (const P of pads.filter((p) => !p.dig)) { const q = P.poly, fl = P.flat ?? 1.5, fa = P.fall ?? 10, y0 = P.y - 0.04; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const m = fl + fa, iA = Math.max(0, Math.floor((x0 - m - R.x0) / W * size)), iB = Math.min(size - 1, Math.ceil((x1 + m - R.x0) / W * size)), jA = Math.max(0, Math.floor((R.z1 - z1 - m) / Hh * size)), jB = Math.min(size - 1, Math.ceil((R.z1 - z0 + m) / Hh * size));
    for (let j = jA; j <= jB; j++) for (let i = iA; i <= iB; i++) { const k = j * size + i; if (!land[k] || tM[k] || Hf[k] < sea + 0.5 || Hf[k] >= y0) continue; const x = R.x0 + (i + 0.5) / size * W, z = R.z1 - (j + 0.5) / size * Hh; let d = 1e9, inn = false;
      for (let a = P.line ? 1 : 0, b = P.line ? 0 : q.length - 1; a < q.length; b = a++) { const [ax, az] = q[a], [bx, bz] = q[b], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); if (!P.line && (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inn = !inn; }
      if (inn) d = 0; if (d >= m) continue; const t = Math.max(0, d - fl) / fa, s = 1 - t * t * (3 - 2 * t); Hf[k] += (y0 - Hf[k]) * s; } }
  // 파는 줄 (pads 의 dig — G동 캡슐 · 레일이 지나는 줄): 점마다 [x, z, 바닥 높이] — 그 높이까지 파고 둘레로 완만하게 (올리지는 않음)
  for (const P of pads.filter((p) => p.dig)) { const q = P.poly, fl = P.flat ?? 1, fa = P.fall ?? 1.5, m = fl + fa;
    for (let n = 1; n < q.length; n++) { const [ax, az, ay] = q[n - 1], [bx, bz, by] = q[n], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const iA = Math.max(0, Math.floor((Math.min(ax, bx) - m - R.x0) / W * size)), iB = Math.min(size - 1, Math.ceil((Math.max(ax, bx) + m - R.x0) / W * size)), jA = Math.max(0, Math.floor((R.z1 - Math.max(az, bz) - m) / Hh * size)), jB = Math.min(size - 1, Math.ceil((R.z1 - Math.min(az, bz) + m) / Hh * size));
      for (let j = jA; j <= jB; j++) for (let i = iA; i <= iB; i++) { const k = j * size + i; if (!land[k] || tM[k]) continue; const x = R.x0 + (i + 0.5) / size * W, z = R.z1 - (j + 0.5) / size * Hh, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d >= m) continue; const y = ay + (by - ay) * t; if (Hf[k] <= y) continue; const u = Math.max(0, d - fl) / fa, s = 1 - u * u * (3 - 2 * u); Hf[k] += (y - Hf[k]) * s; } } }
  // 차고지 판 길: 판 칸 = 바닥, 둘레 1.3m 띠 = 바닥 (옹벽 바깥 둘레 판이 덮는 곳 — 땅이 비탈로 내려와 보이지 않게). 둘레 땅이 바닥보다 0.4m 안 높으면 안 낮춤 (옹벽 없음)
  const tBand = new Uint8Array(N), tDir = new Float32Array(N);
  if (tFloorAt) {
    const dO = edt(tM, size), lim = (1.3 / px) ** 2, limV = (3.4 / px) ** 2;
    for (let k = 0; k < N; k++) {
      if (!tM[k] && dO[k] > lim && dO[k] <= limV) { noVeg[k] = 1; continue; }            // 둘레 판(2.6m) 밑 · 바로 바깥: 풀 포기가 판을 뚫고 올라오지 않게
      if (!tM[k] && !(dO[k] > 0 && dO[k] <= lim)) continue;
      const i = k % size, j = (k - i) / size, [f, ang] = tFloorAt(R.x0 + (i + 0.5) / size * W, R.z1 - (j + 0.5) / size * Hh);
      if (f == null) continue;
      if (tM[k]) { Hf[k] = f; tDir[k] = ang; noVeg[k] = 1; }
      else if (Hf[k] > f + 0.4) { Hf[k] = f; tBand[k] = 1; noVeg[k] = 1; }
    }
  }
  const paveM = new Uint8Array(N); gradePaving(paving, { R, size, H: Hf, cls, noVeg, land, mask: paveM });                                      // 사이트 자료에 없는 실제 포장 길 · 주차장 (발표.json paving)
  // 개울 물 (물 높이 칸 → 1.2m 격자 판, 꼭짓점 = 둘레 2칸 안 물 높이의 평균) — 둑이 물보다 높은 곳은 땅이 가림
  let streamWater = null;
  { const st = 2, n = Math.floor(size / st), pos = [], idx = [], vid = new Int32Array((n + 1) * (n + 1)).fill(-1);
    const wAt = (gi, gj) => { let a = 0, c = 0; for (let dj = -2; dj <= 1; dj++) for (let di = -2; di <= 1; di++) { const i = gi * st + di, j = gj * st + dj; if (i < 0 || j < 0 || i >= size || j >= size) continue; const v = sWat[j * size + i]; if (v === v) { a += v; c++; } } return c ? a / c : NaN; };
    for (let gj = 0; gj < n; gj++) for (let gi = 0; gi < n; gi++) {
      let any = false; for (let dj = 0; dj < st && !any; dj++) for (let di = 0; di < st && !any; di++) { const v = sWat[(gj * st + dj) * size + gi * st + di]; if (v === v) any = true; }
      if (!any) continue;
      const q = [[gi, gj], [gi + 1, gj], [gi + 1, gj + 1], [gi, gj + 1]].map(([a, b]) => { const key = b * (n + 1) + a; if (vid[key] < 0) { const w = wAt(a, b); if (!(w === w)) return -1; vid[key] = pos.length / 3; pos.push(R.x0 + a * st / size * W, w, R.z1 - b * st / size * Hh); } return vid[key]; });
      if (q.some((v) => v < 0)) continue;
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
    if (idx.length) { streamWater = new THREE.BufferGeometry(); streamWater.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); streamWater.setIndex(idx); streamWater.computeVertexNormals(); streamWater.computeBoundingSphere(); }
  }

  // 높이 · 종류 텍스처 (셰이더용)
  const hTex = new THREE.DataTexture(Hf, size, size, THREE.RedFormat, THREE.FloatType);
  const lin = renderer.extensions.has("OES_texture_float_linear");
  hTex.minFilter = hTex.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; hTex.needsUpdate = true;
  let road0 = null;
  const c8 = new Uint8Array(N * 4); for (let i = 0; i < N * 4; i++) c8[i] = Math.round(Math.min(1, Math.max(0, cls[i])) * 255);
  // 도로 · 보도 칸의 계단 테두리 고르기 (2026-11-27 점검: 0.6m 칸이라 아스팔트가 모래 · 풀과 만나는 곳이 톱니처럼 꺾였음) — 도로 · 보도 두 채널만 [1 4 6 4 1] 가로 · 세로 한 번씩
  { const S = size, tmp = new Float32Array(N), W5 = [1, 4, 6, 4, 1];
    for (const ch of [0, 1]) {
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let a = 0, w = 0; for (let k = -2; k <= 2; k++) { const ii = i + k; if (ii < 0 || ii >= S) continue; a += c8[(j * S + ii) * 4 + ch] * W5[k + 2]; w += W5[k + 2]; } tmp[j * S + i] = a / w; }
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let a = 0, w = 0; for (let k = -2; k <= 2; k++) { const jj = j + k; if (jj < 0 || jj >= S) continue; a += tmp[jj * S + i] * W5[k + 2]; w += W5[k + 2]; } c8[(j * S + i) * 4 + ch] = Math.round(a / w); }
    } }
  const cTex = new THREE.DataTexture(c8, size, size, THREE.RGBAFormat); cTex.minFilter = cTex.magFilter = THREE.LinearFilter; cTex.needsUpdate = true;
  // 밭 · 논 · 흙 운동장 그림 (OSM landuse=farmland · leisure=pitch): r = 있음, g = 두둑 방향 (0 ~ π), b = 0 밭 / 1 흙 운동장 — 지형 셰이더가 논둑 · 그루터기 줄 · 이랑을 그림
  const f8 = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) if (pierM[k]) f8[k * 4 + 3] = 128;                          // 방파제 = 시멘트 포장
  // 개울 · 둑 · 차고지 길 칸: 풀 포기 · 덤불 없음 (종류 그림 a 0.39) / 차고지 판 길 바닥 = 시멘트 포장 (종류 r = 길 → fTex a 0.5 · g = 길 방향 — 4.5m 줄눈이 길을 가로지름)
  for (let k = 0; k < N; k++) {
    if (noVeg[k] && c8[k * 4 + 3] > 127) c8[k * 4 + 3] = 100;
    if (tM[k] && tFloorAt) { c8[k * 4] = 255; c8[k * 4 + 1] = 0; c8[k * 4 + 2] = 0; f8[k * 4 + 3] = 128; f8[k * 4 + 1] = Math.round((((tDir[k] % Math.PI) + Math.PI) % Math.PI) / Math.PI * 255); }
  }
  const fTex = new THREE.DataTexture(f8, size, size, THREE.RGBAFormat); fTex.minFilter = fTex.magFilter = THREE.LinearFilter; fTex.needsUpdate = true;
  // 사이트 다각형 (x, y 북) 안의 칸마다 fn(칸 번호) — 줄마다 변과의 교점 (짝홀)
  function scanPoly(poly, fn) {
    const P = poly.map(([x, y]) => [x, -y]);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const i0 = Math.max(0, Math.floor((x0 - R.x0) / W * size)), i1 = Math.min(size - 1, Math.ceil((x1 - R.x0) / W * size));
    const j0 = Math.max(0, Math.floor((R.z1 - z1) / Hh * size)), j1 = Math.min(size - 1, Math.ceil((R.z1 - z0) / Hh * size));
    let n = 0;
    for (let j = j0; j <= j1; j++) {
      const z = R.z1 - (j + 0.5) / size * Hh;
      const xs = []; for (let k = 0, m = P.length - 1; k < P.length; m = k++) { const [ax, az] = P[m], [bx, bz] = P[k]; if ((az > z) !== (bz > z)) xs.push(ax + (z - az) / (bz - az) * (bx - ax)); }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const ia = Math.max(i0, Math.ceil((xs[q] - R.x0) / W * size - 0.5)), ib = Math.min(i1, Math.floor((xs[q + 1] - R.x0) / W * size - 0.5));
        for (let i = ia; i <= ib; i++) { fn(j * size + i); n++; }
      }
    }
    return n;
  }

  const field = {
    size, rect: R, H: Hf, hTex, cTex, fTex, land, fixed, streamWater, streamMoved: moved0, roadPits, pitMap, pierN, pierEdge(step = 5) { const out = [], isSea = (k) => Hf[k] < sea - 0.25;      // 방파제 판 가장자리 점 (step m 마다 · 바다 쪽 법선) — 노랑 · 검정 턱 자리
      for (let j = 2; j < size - 2; j++) for (let i = 2; i < size - 2; i++) { const k = j * size + i; if (!pierM[k]) continue; let nx = 0, nz = 0, n = 0;
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const m = k + dj * size + di; if (!pierM[m] && isSea(m)) { nx += di; nz -= dj; n++; } }
        if (n < 4) continue; const x = R.x0 + (i + 0.5) / size * W, z = R.z1 - (j + 0.5) / size * Hh, l = Math.hypot(nx, nz) || 1;
        if (out.some((o) => (o[0] - x) ** 2 + (o[1] - z) ** 2 < step * step)) continue; out.push([x, z, Hf[k], nx / l, nz / l]); }
      return out; },
    // 방파제 · 물양장의 이어진 안벽: 판 그림을 부드럽게 한 등치선을 따라 (안쪽 inn ~ 바깥 out 의 윗면 + 물속까지 내려가는 곧은 벽) — 바다에 면한 곳만
    pierWall(out = 2.2, inn = 2.6) {
      const rb = 3, F = new Map(), px = W / size, f = (i, j) => { const k = j * size + i; let v = F.get(k); if (v == null) { let n = 0; for (let b = -rb; b <= rb; b++) for (let a = -rb; a <= rb; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < size && y < size && pierM[y * size + x]) n++; } v = n / ((2 * rb + 1) * (2 * rb + 1)); F.set(k, v); } return v; };
      const pt = (i, j, a, b) => { const v0 = f(i, j), v1 = f(a, b), t = (0.5 - v0) / (v1 - v0), gx = i + (a - i) * t, gy = j + (b - j) * t; let ox = -((f(i + 2, j) - f(i - 2, j)) * (1 - t) + (f(a + 2, b) - f(a - 2, b)) * t), oz = (f(i, j + 2) - f(i, j - 2)) * (1 - t) + (f(a, b + 2) - f(a, b - 2)) * t; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
        const x = R.x0 + (gx + 0.5) / size * W, z = R.z1 - (gy + 0.5) / size * Hh; let y = 0, n = 0; const ci = Math.round(gx), cj = Math.round(gy); for (let q = -5; q <= 5; q++) for (let p = -5; p <= 5; p++) { const k = (cj + q) * size + ci + p; if (pierM[k]) { y += Hf[k]; n++; } }
        let wet = false; for (const d of [4, 6, 8, 11]) { const k = Math.round(gy - oz * d / px) * size + Math.round(gx + ox * d / px); if (Hf[k] < sea - 0.1) { wet = true; break; } }
        return { x, z, y: n ? y / n : 0, ox, oz, wet, n }; };
      const seg = [];
      for (let j = 8; j < size - 8; j++) for (let i = 8; i < size - 8; i++) { const k = j * size + i; if (!pierM[k] && !pierM[k + 3] && !pierM[k - 3] && !pierM[k + 3 * size] && !pierM[k - 3 * size]) continue;
        const C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], on = C.map((c) => f(c[0], c[1]) >= 0.5); if (on[0] === on[1] && on[1] === on[2] && on[2] === on[3]) continue;
        const P = []; for (let e = 0; e < 4; e++) { const n = (e + 1) % 4; if (on[e] !== on[n]) { let A = C[e], B = C[n]; if (A[0] > B[0] || A[1] > B[1]) [A, B] = [B, A]; P.push(pt(A[0], A[1], B[0], B[1])); } }
        for (let e = 0; e + 1 < P.length; e += 2) if (P[e].wet && P[e + 1].wet && P[e].n > 6 && P[e + 1].n > 6) seg.push([P[e], P[e + 1]]); }
      const V = []; for (let [a, b] of seg) { if ((b.x - a.x) * a.oz - (b.z - a.z) * a.ox > 0) [a, b] = [b, a]; const at = (p, d, y) => [p.x + p.ox * d, y, p.z + p.oz * d], q = (A, B, C, D) => V.push(...A, ...B, ...C, ...A, ...C, ...D), ya = a.y + 0.03, yb = b.y + 0.03; q(at(a, -inn, ya), at(b, -inn, yb), at(b, out, yb), at(a, out, ya)); q(at(a, out, ya), at(b, out, yb), at(b, out, sea - 2.5), at(a, out, sea - 2.5)); }
      return { tri: new Float32Array(V), seg, out };
    }, pierAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); return i >= 0 && j >= 0 && i < size && j < size && pierM[j * size + i] === 1; },
    // 개울 · 둑 · 차고지 길 · 그 둘레 (나무를 안 심는 곳)
    noVegAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return false; return noVeg[j * size + i] === 1; },
    trenchAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return 0; const k = j * size + i; return tM[k] ? 1 : tBand[k] ? 2 : 0; },
    trenchFloor: tFloorAt,
    // 월드 (x, z) → 지형 높이 (사이트 밖은 null)
    at(x, z) {
      const u = (x - R.x0) / W * size - 0.5, v = (R.z1 - z) / Hh * size - 0.5;
      if (u < 0 || v < 0 || u > size - 1.001 || v > size - 1.001) return null;
      const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * size + i;
      return (Hf[k] * (1 - fu) + Hf[k + 1] * fu) * (1 - fv) + (Hf[k + size] * (1 - fu) + Hf[k + size + 1] * fu) * fv;
    },
    clsAt(x, z) {
      const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5);
      if (i < 0 || j < 0 || i >= size || j >= size) return [0, 0, 0, 0];
      const k = (j * size + i) * 4; return [c8[k], c8[k + 1], c8[k + 2], c8[k + 3]];
    },
    bounds: new THREE.Vector4(R.x0, R.z1, 1 / W, 1 / Hh),     // 셰이더: uv = ((x − x0)/W, (z1 − z)/H)
    // 모래 해변 칠하기 (종류 그림 b 채널 — OSM natural=beach, 예: 율포솔밭해변): 지형 재질이 모래로 · 풀은 안 자람 · 발소리 모래
    paintSand(polys) {
      let n = 0;
      for (const poly of polys) n += scanPoly(poly, (k) => { if (c8[k * 4] > 90 || c8[k * 4 + 1] > 90) return; c8[k * 4 + 2] = 255; });   // 찻길 · 보도 칸은 모래로 안 덮음 (OSM 해변 다각형이 해안 도로를 덮어 길이 모래 언덕처럼 보였음 — 2026-12-03)
      cTex.needsUpdate = true; return n;
    },
    // 모래사장 찾기 (지형으로): 물가(해수면 바로 위 칸)에서 시작해 완만하게(칸 사이 높이 차 0.2m 안 = 경사 33% 안) 이어지는 낮은 땅(해수면 + maxUp 까지)으로 reach 칸만큼 번져 나감 → 종류 그림 b.
    //   안벽 · 방파제처럼 물에서 바로 솟는 곳은 시작점이 못 됨. 도로 · 보도 · 밭 칸은 건너뜀. (위성사진은 밀물 때 찍혀 해변이 물빛이라 색으로는 못 찾음 — 2026-11-26 확인)
    paintSandBy(test, seaY, maxUp = 2.3, reach = 130) {
      const cand = new Uint8Array(N), dist = new Uint16Array(N); let q = [];
      for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
        const k = j * size + i, h = Hf[k]; if (h < seaY - 0.2 || h > seaY + maxUp || c8[k * 4] > 90 || c8[k * 4 + 1] > 90 || f8[k * 4] > 90 || f8[k * 4 + 2] > 90) continue;
        cand[k] = 1; if (h < seaY + 0.45 && (Hf[k - 1] < seaY || Hf[k + 1] < seaY || Hf[k - size] < seaY || Hf[k + size] < seaY)) { q.push(k); dist[k] = 1; }
      }
      let n = 0;
      while (q.length) {
        const nq = [];
        for (const k of q) {
          const i = k % size, j = (k - i) / size, x = R.x0 + (i + 0.5) / size * W, z = R.z1 - (j + 0.5) / size * Hh;
          if (test && !test(x, z, Hf[k])) continue;
          if (c8[k * 4 + 2] < 200) { c8[k * 4 + 2] = 255; n++; }
          if (dist[k] >= reach) continue;
          for (const m of [k - 1, k + 1, k - size, k + size]) if (cand[m] && !dist[m] && Math.abs(Hf[m] - Hf[k]) < 0.2) { dist[m] = dist[k] + 1; nq.push(m); }
        }
        q = nq;
      }
      cTex.needsUpdate = true; return n;
    },
    // 주차장 찾기: 도로 칸에서 '도로 아닌 칸까지의 거리'(챔퍼)가 half(m) 넘는 속 칸 = 폭이 2 × half 넘는 포장 → 그 둘레 half 안의 도로 칸까지 넓혀 한 덩어리씩, 넓이 minArea 넘는 것만.
    //   줄 방향 = 덩어리의 긴 축 (공분산). fTex a = 255 · g = 방향 → 지형 셰이더가 주차 칸 줄(2.5 × 5m · 통로 6m)을 그림. 돌려주는 값 = [{ x, z, ang, area }] (차 세우기용)
    paintParking(half = 7.5, minArea = 500, skip = null) {                 // skip(x, z) = 그 자리는 찻길 (넓은 교차로를 주차장으로 잘못 잡지 않게)
      const cell = W / size, INF = 65535, D = new Uint16Array(N);
      for (let k = 0; k < N; k++) D[k] = c8[k * 4] > 127 && !paveM[k] ? INF : 0;
      const a1 = Math.round(10 * cell), a2 = Math.round(14 * cell);                      // 거리 × 10 (dm)
      for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) { const k = j * size + i; if (!D[k]) continue; D[k] = Math.min(D[k], D[k - 1] + a1, D[k - size] + a1, D[k - size - 1] + a2, D[k - size + 1] + a2); }
      for (let j = size - 2; j > 0; j--) for (let i = size - 2; i > 0; i--) { const k = j * size + i; if (!D[k]) continue; D[k] = Math.min(D[k], D[k + 1] + a1, D[k + size] + a1, D[k + size + 1] + a2, D[k + size - 1] + a2); }
      const lim = half * 10, core = new Uint8Array(N), lab = new Int32Array(N); let q = [];
      for (let k = 0; k < N; k++) if (D[k] > lim && D[k] < INF) { if (skip) { const i = k % size, j = (k - i) / size; if (skip(R.x0 + (i + 0.5) / size * W, R.z1 - (j + 0.5) / size * Hh)) continue; } core[k] = 1; q.push(k); }
      // 속 칸에서 half 만큼 다시 넓힘 (도로 칸 안에서만)
      const G = new Uint16Array(N).fill(INF); for (const k of q) G[k] = 0;
      const steps = Math.ceil(half / cell);
      for (let s = 0; s < steps && q.length; s++) { const nq = []; for (const k of q) for (const m of [k - 1, k + 1, k - size, k + size]) if (D[m] && G[m] === INF) { G[m] = s + 1; nq.push(m); } q = nq; }
      const lots = []; let id = 0;
      for (let k0 = 0; k0 < N; k0++) {
        if (G[k0] === INF || lab[k0]) continue;
        id++; const st = [k0]; lab[k0] = id; const cells = []; let sx = 0, sz = 0;
        while (st.length) { const k = st.pop(); cells.push(k); const i = k % size, j = (k - i) / size; sx += i; sz += j; for (const m of [k - 1, k + 1, k - size, k + size]) if (G[m] !== INF && !lab[m]) { lab[m] = id; st.push(m); } }
        const area = cells.length * cell * cell; if (area < minArea) continue;
        const mx = sx / cells.length, mz = sz / cells.length; let cxx = 0, czz = 0, cxz = 0;
        for (const k of cells) { const i = k % size, j = (k - i) / size, dx = i - mx, dz = -(j - mz); cxx += dx * dx; czz += dz * dz; cxz += dx * dz; }
        { const tr = cxx + czz, det = cxx * czz - cxz * cxz, sq = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + sq, l2 = Math.max(1e-6, tr / 2 - sq);
          if (l1 / l2 > 5) continue; }                                                  // 길쭉한 덩어리(긴 축 : 짧은 축 > 2.2) = 넓은 찻길 — 주차장 아님
        let ang = 0.5 * Math.atan2(2 * cxz, cxx - czz); ang = ((ang % Math.PI) + Math.PI) % Math.PI;
        const g = Math.round(ang / Math.PI * 255);
        for (const k of cells) { f8[k * 4 + 3] = 255; f8[k * 4 + 1] = g; }
        lots.push({ x: R.x0 + (mx + 0.5) / size * W, z: R.z1 - (mz + 0.5) / size * Hh, ang, area: Math.round(area) });
      }
      fTex.needsUpdate = true; return lots;
    },
    // 시멘트 포장 마을길 (2026-11-26 로드뷰: 율포 마을 안 좁은 길 · 골목은 대부분 시멘트 — 큰 길만 아스팔트): lanes 의 도로 칸에 fTex a = 128 · g = 길 방향
    //   → 지형 셰이더가 밝은 회색 시멘트 + 4.5m 마다 가로 줄눈 + 빗자루 결. asph(아스팔트 길)의 폭 안 칸은 건드리지 않음 (교차로에서 큰 길이 시멘트로 덮이지 않게)
    paintLanes(lanes, asph = []) {
      const cw = W / size, ch = Hh / size, keep = new Uint8Array(N);
      const each = (list, pad, fn) => { for (const r of list) for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], b = r.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; if (L2 < 1e-4) continue;
        const hw = Math.max(a.w, b.w) / 2 + pad, g = Math.round((((Math.atan2(dz, dx) % Math.PI) + Math.PI) % Math.PI) / Math.PI * 255);
        const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - hw - R.x0) / cw)), i1 = Math.min(size - 1, Math.ceil((Math.max(a.x, b.x) + hw - R.x0) / cw));
        const j0 = Math.max(0, Math.floor((R.z1 - Math.max(a.z, b.z) - hw) / ch)), j1 = Math.min(size - 1, Math.ceil((R.z1 - Math.min(a.z, b.z) + hw) / ch));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = R.x0 + (i + 0.5) * cw, z = R.z1 - (j + 0.5) * ch, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
          if ((a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2 <= hw * hw) fn(j * size + i, g);
        } } };
      each(asph, 0.8, (k) => { keep[k] = 1; });
      let n = 0;
      each(lanes, 0.6, (k, g) => { if (keep[k] || paveM[k] || c8[k * 4] < 100 || f8[k * 4 + 3] > 200) return; f8[k * 4 + 3] = 128; f8[k * 4 + 1] = g; n++; });
      fTex.needsUpdate = true; return n;
    },
    // 붉은 미끄럼방지 포장 (어린이보호구역 — life.js 가 학교 앞 차도 가운데 선 · 반폭을 넘김): 그 안의 아스팔트 칸만 fTex b = 64 (r = 0)
    //   → 지형 셰이더가 아스팔트 대신 붉은 골재 포장으로 (예전엔 차도 위에 붉은 판을 얹어 판 가장자리와 아스팔트 경계가 보였음)
    paintRed(segs) {
      const cw = W / size, ch = Hh / size; let n = 0;
      for (let q = 0; q < segs.length; q++) { const [ax, az, bx, bz, hw] = segs[q];
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 < 1e-4) continue;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - R.x0) / cw)), i1 = Math.min(size - 1, Math.ceil((Math.max(ax, bx) + hw - R.x0) / cw));
        const j0 = Math.max(0, Math.floor((R.z1 - Math.max(az, bz) - hw) / ch)), j1 = Math.min(size - 1, Math.ceil((R.z1 - Math.min(az, bz) + hw) / ch));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = R.x0 + (i + 0.5) * cw, z = R.z1 - (j + 0.5) * ch, t0 = ((x - ax) * dx + (z - az) * dz) / L2, t = Math.max(0, Math.min(1, t0)); if ((q === 0 && t0 < 0) || (q === segs.length - 1 && t0 > 1)) continue;      // 양 끝은 곧게 (둥근 얼룩이 안 생기게)
          
          if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 > hw * hw) continue;
          const k = (j * size + i) * 4; if (c8[k] < 100 || f8[k + 3] > 100 || f8[k + 2] > 127) continue;
          f8[k] = 0; f8[k + 2] = 64; n++;
        }
      }
      fTex.needsUpdate = true; return n;
    },
    // 위성사진으로 찾은 주차장 (parking.js — grid 칸 → 지형 칸): 아스팔트 + 주차 칸 줄 (fTex a = 255 · g = 줄 방향), 풀 포기 없음
    paintLots(lots, grid) {
      const f = size / grid; let n = 0; if (!road0) { road0 = new Uint8Array(N); for (let k = 0; k < N; k++) road0[k] = c8[k * 4] > 100 && f8[k * 4 + 3] < 200 ? 1 : 0; }
      for (const L of lots) for (const c of L.cells) { const i = c % grid, j = (c - i) / grid;
        for (let dj = 0; dj < f; dj++) for (let di = 0; di < f; di++) { const k = (j * f + dj) * size + i * f + di, gr = L.surface === "gravel";
          if (road0 && road0[k]) continue;                                                   // 원래 찻길 칸은 그대로 (주차장 다각형이 찻길을 덮어 중앙선이 주차 칸 위를 지나갔음 — 2026-12-03)
          c8[k * 4] = gr ? 0 : 255; c8[k * 4 + 1] = 0; c8[k * 4 + 2] = gr ? 255 : 0; if (c8[k * 4 + 3] > 127) c8[k * 4 + 3] = 100;     // 자갈 = 모래 종류 (주차 칸 줄 없음)
          f8[k * 4] = 0; f8[k * 4 + 2] = 0; f8[k * 4 + 3] = 255; f8[k * 4 + 1] = L.g; n++; } }
      cTex.needsUpdate = true; fTex.needsUpdate = true; return n;
    },
    parkAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return null; const k = (j * size + i) * 4; return f8[k + 3] > 200 ? f8[k + 1] / 255 * Math.PI : null; },   // (128 = 시멘트 마을길 — 주차장 아님)
    // 밭 · 논 (kind 0) · 흙 운동장 (kind 1): 두둑 방향 = 다각형의 가장 긴 변 (논은 변을 따라 나뉨). 그 자리에는 들풀 포기를 안 심음 (종류 그림 a 를 0.39 로)
    paintFields(list) {
      let n = 0;
      for (const { pts, kind } of list) {
        if (!pts || pts.length < 3) continue;
        let best = 0, ang = 0;
        for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; const dx = b[0] - a[0], dz = -(b[1] - a[1]), L = Math.hypot(dx, dz); if (L > best) { best = L; ang = Math.atan2(dz, dx); } }
        ang = ((ang % Math.PI) + Math.PI) % Math.PI;
        const g = Math.round(ang / Math.PI * 255), b8 = kind ? 255 : 0;
        n += scanPoly(pts, (k) => { if (c8[k * 4] > 90 || c8[k * 4 + 1] > 90 || c8[k * 4 + 2] > 90 || noVeg[k]) return; f8[k * 4] = 255;   /* (개울 · 둑 · 차고지 판 길은 논밭 아님 — 개울 속에 벼가 자랐음, 24차) */ f8[k * 4 + 1] = g; f8[k * 4 + 2] = b8; if (c8[k * 4 + 3] > 127) c8[k * 4 + 3] = 100; });
      }
      fTex.needsUpdate = true; cTex.needsUpdate = true; return n;
    },
    // 동 영역(계획한 대지) = 광장 포장: 도로 칸 빼고 영역 전체. 줄 방향 = 영역의 가장 긴 변
    // (2026-11-26 사용자: 바닥이 아닌 부분 — 비탈 · 언덕 · 둑 — 까지 포장하면 안 됨) → **평평한 칸만**: 둘레 ±1.8m 안 높이 차가 0.22m(경사 6%) 안인 곳.
    //   영역 밖으로는 그 평평한 바닥이 같은 높이로 이어지는 곳만(칸 사이 5cm 안 · 처음 높이에서 0.35m 안) grow(m) 까지. 비탈은 풀 그대로.
    // 공간 둘레 마당 · 공간 사이 골목 = 시멘트 포장 (2026-11-29 마을 실사화 — 예전엔 공간 벽까지 풀밭이라 마을이 풀밭에 상자를 놓은 것처럼 보였음):
    //   bh = 마을 건물만 위에서 구운 높이(같은 칸 · 같은 범위). 건물 칸 = 땅보다 1.5m 높음 → 둘레 near(m) 띠 + 두 공간 사이 gap(m) 보다 좁은 틈(닫기 연산).
    //   길 · 보도 · 논밭 · 광장 · 주차장 · 모래 · 물가 · 비탈(2칸 사이 0.6m 넘게)은 뺌. fTex a = 128(시멘트) · g = 줄눈 방향(가까운 건물 벽), cTex a → 100 (풀 · 덤불 없음)
    paintYards(bh, { near = 2.2, gap = 7.0, seaY = -1e9, bright = null, far = 17, skip = null } = {}) {
      if (!bh || bh.length !== N) return 0;
      const B = new Uint8Array(N); for (let k = 0; k < N; k++) if (bh[k] > Hf[k] + 1.5) B[k] = 1;
      const boxAny = (src, r) => {                                            // 정사각 r 칸 안에 하나라도 있으면 1 (가로 · 세로 누적 개수)
        const t = new Uint16Array(N), o = new Uint8Array(N);
        for (let j = 0; j < size; j++) { let c = 0; const row = j * size;
          for (let i = 0; i < Math.min(r, size); i++) c += src[row + i];
          for (let i = 0; i < size; i++) { if (i + r < size) c += src[row + i + r]; if (i - r - 1 >= 0) c -= src[row + i - r - 1]; t[row + i] = c; } }
        for (let i = 0; i < size; i++) { let c = 0;
          for (let j = 0; j < Math.min(r, size); j++) c += t[j * size + i] > 0 ? 1 : 0;
          for (let j = 0; j < size; j++) { if (j + r < size) c += t[(j + r) * size + i] > 0 ? 1 : 0; if (j - r - 1 >= 0) c -= t[(j - r - 1) * size + i] > 0 ? 1 : 0; o[j * size + i] = c > 0 ? 1 : 0; } }
        return o; };
      const px = W / size, r1 = Math.max(1, Math.round(near / px)), rc = Math.max(1, Math.round(gap / 2 / px));
      // (2026-12-09 사용자: 잔디 위 작은 상자 둘레에 이상한 바닥) — 폭 3m 안 되는 작은 상자(굴뚝 · 창고)는 마당을 안 깖: 열기 연산으로 큰 건물만
      const Bi = new Uint8Array(N); for (let k = 0; k < N; k++) Bi[k] = B[k] ? 0 : 1; const Ebig = boxAny(Bi, 2); for (let k = 0; k < N; k++) Ebig[k] = Ebig[k] ? 0 : 1; const BB = boxAny(Ebig, 2);
      const D1 = boxAny(BB, r1), dil = boxAny(BB, rc), inv = new Uint8Array(N); for (let k = 0; k < N; k++) inv[k] = dil[k] ? 0 : 1;
      const D2 = bright ? boxAny(BB, Math.round(far / px)) : null;                   // 위성사진에서 밝은 바닥(시멘트 · 마당 흙)인 곳은 공간에서 far(m) 까지 (2026-12-09 로드뷰: 공간 사이는 거의 다 시멘트)
      const er = boxAny(inv, rc);                                             // 닫기 = 넓힌 뒤 좁힘 → 공간 사이 좁은 틈이 메워짐
      // 줄눈 방향: 가까운 건물 덩어리의 가장자리 기울기 (건물 칸 경계에서 가장 가까운 축 방향 — 거칠게 0 / 90°)
      let n = 0;
      for (let k = 0; k < N; k++) if (B[k] && c8[k * 4 + 3] > 127 && c8[k * 4] < 90) c8[k * 4 + 3] = 100;   // 건물 자리(지붕 처마 밑 포함)에도 풀 없음 — 벽 밑으로 풀 포기가 삐져나왔음
      for (let j = 2; j < size - 2; j++) for (let i = 2; i < size - 2; i++) {
        const k = j * size + i; if (B[k] || !(D1[k] || !er[k] || (D2 && D2[k] && bright(R.x0 + (i + 0.5) * px, R.z0 + (j + 0.5) * px)))) continue;
        if (c8[k * 4] > 90 || c8[k * 4 + 1] > 90 || c8[k * 4 + 2] > 90) continue;           // 길 · 보도 · 모래
        if (f8[k * 4] > 127 || f8[k * 4 + 2] > 127 || f8[k * 4 + 3] > 200) continue;         // 논밭 · 광장 · 주차장
        if (Hf[k] < seaY + 0.6) continue;
        if (skip && skip(R.x0 + (i + 0.5) * px, R.z0 + (j + 0.5) * px)) continue;             // (2026-12-09 사용자: 차고지 둘레 잔디에 이상한 바닥 — 그 자리는 잔디)
        const h = Hf[k]; if (Math.abs(Hf[k + 2] - h) > 0.6 || Math.abs(Hf[k - 2] - h) > 0.6 || Math.abs(Hf[k + 2 * size] - h) > 0.6 || Math.abs(Hf[k - 2 * size] - h) > 0.6) continue;   // 비탈
        if (!D1[k] && i > 7 && j > 7 && i < size - 8 && j < size - 8 && Math.max(Math.abs(Hf[k + 7] - Hf[k - 7]), Math.abs(Hf[k + 7 * size] - Hf[k - 7 * size]), Math.abs(Hf[k + 5 * size + 5] - Hf[k - 5 * size - 5]), Math.abs(Hf[k + 5 * size - 5] - Hf[k - 5 * size + 5])) > 0.75) continue;   // 공간에서 떨어진 비탈 (계단식 땅의 평평한 줄만 칠해져 줄무늬가 됐음)
        f8[k * 4 + 3] = 128; f8[k * 4 + 1] = 0; if (c8[k * 4 + 3] > 127) c8[k * 4 + 3] = 100; n++;
      }
      fTex.needsUpdate = true; cTex.needsUpdate = true; return n;
    },
    // 옹벽 · 석축 (2026-11-29 24차 — 로드뷰: 율포 마을은 길 · 마당 · 논 옆 비탈이 돌 쌓기 · 보강토 블록 · 콘크리트 옹벽): 지형 높이에서 가파른 칸(42° 넘음 · 둘레 2칸 안 높이 차 1m 넘음) 중
    //   길 · 보도 · 마당 · 건물 · 논밭(cTex a < 128 포함) 에서 near(m) 안인 곳만 cTex a = 40 → 지형 셰이더가 옹벽 무늬 (풀 · 나무 없음). 모래 · 물가 · 광장은 뺌.
    paintWalls({ near = 3.6, seaY = -1e9 } = {}) {
      const dev = new Uint8Array(N);
      for (let k = 0; k < N; k++) { const a = c8[k * 4 + 3]; dev[k] = c8[k * 4] > 127 || c8[k * 4 + 1] > 127 || (a > 90 && a < 110) || f8[k * 4] > 127 || (f8[k * 4 + 3] > 100 && f8[k * 4 + 3] < 160) ? 1 : 0; }   // (a 100 = 마당 · 건물 자리로 칠한 칸 — 원래 a 0 인 땅 밖 구역은 아님)
      const r = Math.max(1, Math.round(near / (W / size))), t = new Uint16Array(N), D = new Uint8Array(N);
      for (let j = 0; j < size; j++) { let c = 0; const row = j * size;
        for (let i = 0; i < Math.min(r, size); i++) c += dev[row + i];
        for (let i = 0; i < size; i++) { if (i + r < size) c += dev[row + i + r]; if (i - r - 1 >= 0) c -= dev[row + i - r - 1]; t[row + i] = c; } }
      for (let i = 0; i < size; i++) { let c = 0;
        for (let j = 0; j < Math.min(r, size); j++) c += t[j * size + i] > 0 ? 1 : 0;
        for (let j = 0; j < size; j++) { if (j + r < size) c += t[(j + r) * size + i] > 0 ? 1 : 0; if (j - r - 1 >= 0) c -= t[(j - r - 1) * size + i] > 0 ? 1 : 0; D[j * size + i] = c > 0 ? 1 : 0; } }
      // (25차) 찻길 · 보도 바로 옆(2.6m) 둑은 기준을 낮춤 — 지형 단 풀기가 비탈을 흐려 둑이 30 ~ 40° 로 남아 42° 기준에 거의 안 걸렸음 (로드뷰: 길가 둑은 대개 석축 · 옹벽)
      const rr = Math.max(1, Math.round(2.6 / (W / size))), road = new Uint8Array(N), tr = new Uint16Array(N), DR = new Uint8Array(N);
      for (let k = 0; k < N; k++) road[k] = c8[k * 4] > 127 || c8[k * 4 + 1] > 127 ? 1 : 0;
      for (let j = 0; j < size; j++) { let c = 0; const row = j * size;
        for (let i = 0; i < Math.min(rr, size); i++) c += road[row + i];
        for (let i = 0; i < size; i++) { if (i + rr < size) c += road[row + i + rr]; if (i - rr - 1 >= 0) c -= road[row + i - rr - 1]; tr[row + i] = c; } }
      for (let i = 0; i < size; i++) { let c = 0;
        for (let j = 0; j < Math.min(rr, size); j++) c += tr[j * size + i] > 0 ? 1 : 0;
        for (let j = 0; j < size; j++) { if (j + rr < size) c += tr[(j + rr) * size + i] > 0 ? 1 : 0; if (j - rr - 1 >= 0) c -= tr[(j - rr - 1) * size + i] > 0 ? 1 : 0; DR[j * size + i] = c > 0 ? 1 : 0; } }
      const px = W / size, g0 = Math.tan(42 * Math.PI / 180), g1 = Math.tan(30 * Math.PI / 180); let n = 0, nRoad = 0; const smp = [];
      for (let j = 3; j < size - 3; j++) for (let i = 3; i < size - 3; i++) {
        const k = j * size + i; if (!D[k] || (c8[k * 4] > 127 || c8[k * 4 + 1] > 127)) continue;
        if (c8[k * 4 + 2] > 90 || f8[k * 4 + 2] > 127 || Hf[k] < seaY + 0.5) continue;
        const gx = (Hf[k + 1] - Hf[k - 1]) / (2 * px), gz = (Hf[k + size] - Hf[k - size]) / (2 * px), gg = Math.hypot(gx, gz), rd = DR[k] && gg < g0; if (gg < (DR[k] ? g1 : g0)) continue;
        let lo = 1e9, hi = -1e9; for (const o of [-2, 2, -2 * size, 2 * size, -2 - 2 * size, 2 + 2 * size, 2 - 2 * size, -2 + 2 * size, 0]) { const h = Hf[k + o]; if (h < lo) lo = h; if (h > hi) hi = h; }
        if (hi - lo < (rd ? 0.8 : 1.0) || c8[k * 4 + 3] < 30) continue;
        c8[k * 4 + 3] = 40; n++; if (rd) { nRoad++; if (nRoad % 60 === 1 && smp.length < 40) smp.push([R.x0 + (i + 0.5) / size * W, Hf[k], R.z1 - (j + 0.5) / size * Hh, gx, gz]); }
      }
      // 옹벽 속에 남은 풀 · 시멘트 얼룩 메우기 (2026-12-16 시작 장면 — 둥지 옆 옹벽에 청록 · 갈색 얼룩): 옹벽 칸에 이어진 가파른 칸(38° 넘음)으로 2m 쯤 번짐
      { let fill = 0, F = []; const g2 = Math.tan(38 * Math.PI / 180); for (let k = 0; k < N; k++) if (c8[k * 4 + 3] === 40) F.push(k);
        for (let it = 0, m = Math.max(2, Math.round(2.4 / px)); it < m && F.length; it++) { const G = []; for (const k of F) for (const o of [1, -1, size, -size]) { const q = k + o, i = q % size; if (q < 3 * size || q >= N - 3 * size || i < 3 || i > size - 4) continue; const a = c8[q * 4 + 3]; if (a === 40 || a < 30 || c8[q * 4] > 90 || c8[q * 4 + 1] > 90 || c8[q * 4 + 2] > 90 || f8[q * 4 + 2] > 127) continue;
            if (Math.hypot(Hf[q + 1] - Hf[q - 1], Hf[q + size] - Hf[q - size]) / (2 * px) < g2) continue; c8[q * 4 + 3] = 40; fill++; G.push(q); } F = G; }
        for (let it = 0; it < 5; it++) { const G = []; for (let j = 3; j < size - 3; j++) for (let i = 3; i < size - 3; i++) { const q = j * size + i; if (c8[q * 4 + 3] === 40 || c8[q * 4] > 90 || c8[q * 4 + 1] > 90 || f8[q * 4 + 2] > 127) continue;   // 옹벽에 둘러싸인 구멍
            let m = 0; for (const o of [1, -1, size, -size, size + 1, size - 1, -size + 1, -size - 1]) if (c8[(q + o) * 4 + 3] === 40) m++; if (m >= 5) G.push(q); } for (const q of G) { c8[q * 4 + 3] = 40; fill++; } if (!G.length) break; }
        this.wallFill = fill; }
      cTex.needsUpdate = true; this.wallStats = { n, road: nRoad, smp }; return n;
    },
    fieldRaw(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return null; const k = (j * size + i) * 4; return [f8[k], f8[k + 1], f8[k + 2], f8[k + 3], c8[k], c8[k + 1], c8[k + 2], c8[k + 3]]; },   // (밭 그림 r g b a · 종류 r g — 비닐하우스 자리)
    yardAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return false; const k = (j * size + i) * 4; return f8[k + 3] > 100 && f8[k + 3] < 160 && c8[k] < 90; },
    //   force = 비탈이어도 다각형 안은 포장 (실제로 지은 앞마당 — 랜드마크, 2026-11-29)
    paintPlaza(polys, grow = 14, seaY = -1e9, force = false) {
      let n = 0; const seeds = [], gOf = new Uint8Array(N), lv = new Float32Array(N);
      const flat = (k) => { const i = k % size, j = (k - i) / size; if (i < 3 || j < 3 || i >= size - 3 || j >= size - 3) return false; let a = 1e9, b = -1e9;
        for (let dj = -3; dj <= 3; dj += 3) for (let di = -3; di <= 3; di += 3) { const h = Hf[k + dj * size + di]; if (h < a) a = h; if (h > b) b = h; } return b - a < 0.22 && Hf[k] > seaY + 0.4; };
      const mark = new Uint8Array(N), keepA = new Uint8Array(N);
      const put = (k, g) => { if (c8[k * 4] > 90) return; mark[k] = 1; keepA[k] = c8[k * 4 + 3]; f8[k * 4] = 0; f8[k * 4 + 1] = g; f8[k * 4 + 2] = 255; f8[k * 4 + 3] = 0; c8[k * 4 + 1] = 0; c8[k * 4 + 2] = 0; if (c8[k * 4 + 3] > 127) c8[k * 4 + 3] = 100; n++; };
      for (const pts of polys) {
        if (!pts || pts.length < 3) continue;
        let best = 0, ang = 0;
        for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; const dx = b[0] - a[0], dz = -(b[1] - a[1]), L = Math.hypot(dx, dz); if (L > best) { best = L; ang = Math.atan2(dz, dx); } }
        ang = ((ang % Math.PI) + Math.PI) % Math.PI; const g = Math.round(ang / Math.PI * 255);
        scanPoly(pts, (k) => { if (force ? Hf[k] <= seaY + 0.4 : !flat(k)) return; seeds.push(k); gOf[k] = g; lv[k] = Hf[k]; put(k, g); });
      }
      { const steps = Math.round(grow / (W / size)), seen = new Uint8Array(N); let q = seeds; for (const k of q) seen[k] = 1;
        for (let s = 0; s < steps && q.length; s++) { const nq = [];
          for (const k of q) for (const m of [k - 1, k + 1, k - size, k + size]) {
            if (m < 0 || m >= N || seen[m]) continue; seen[m] = 1;
            if (!flat(m) || Math.abs(Hf[m] - Hf[k]) > 0.05 || Math.abs(Hf[m] - lv[k]) > 0.35 || c8[m * 4 + 2] > 90) continue;   // 비탈 · 턱 · 다른 높이 · 모래사장에서 멈춤
            gOf[m] = gOf[k]; lv[m] = lv[k]; nq.push(m); put(m, gOf[k]); }
          q = nq; } }
      // 조각난 자투리(이어진 넓이 80㎡ 미만 — 비탈 사이 좁은 단)는 포장하지 않음: 마당으로 쓸 만한 평평한 바닥만
      { const lab = new Uint8Array(N), minCells = Math.round(80 / ((W / size) * (W / size)));
        for (let k0 = 0; k0 < N; k0++) { if (!mark[k0] || lab[k0]) continue; const st = [k0], cells = []; lab[k0] = 1;
          while (st.length) { const k = st.pop(); cells.push(k); for (const m of [k - 1, k + 1, k - size, k + size]) if (mark[m] && !lab[m]) { lab[m] = 1; st.push(m); } }
          if (cells.length < minCells) for (const k of cells) { f8[k * 4 + 2] = 0; f8[k * 4 + 1] = 0; c8[k * 4 + 3] = keepA[k]; n--; } } }
      fTex.needsUpdate = true; cTex.needsUpdate = true; return n;
    },
    plazaAt(x, z) { const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5); if (i < 0 || j < 0 || i >= size || j >= size) return false; const k = (j * size + i) * 4; return f8[k + 2] > 127 && f8[k] < 60; },
    fieldAt(x, z) {
      const i = Math.round((x - R.x0) / W * size - 0.5), j = Math.round((R.z1 - z) / Hh * size - 0.5);
      if (i < 0 || j < 0 || i >= size || j >= size) return 0;
      return f8[(j * size + i) * 4] / 255;
    },
  };
  field.tiles = terrainMesh(field, gridN);
  return field;
}

// 땅에 닿는 가는 기둥 찾기 (2026-11-28 사용자: 차선이 기둥 속으로 지나감 — 브릿지 코어 목록에 없는 도킹 기둥 · 광장 기둥 · 동 기둥도):
//   모델을 아래에서 굽고(가장 낮은 밑면) 땅에서 1.5m 안까지 내려온 칸 덩어리 중 넓이 maxArea ㎡ 안인 것 → [x, z, 반지름(넓이로)]
export function findPillars(renderer, meshes, field, maxArea = 50) {
  const R = field.rect, size = field.size, W = R.x1 - R.x0, Hh = R.z1 - R.z0, px = W / size, N = size * size;
  const bot = bake(renderer, meshes.map((m) => ({ mesh: m })), R, size, { below: true });
  const low = new Uint8Array(N);
  for (let k = 0; k < N; k++) { const h = bot[k * 4]; if (h > 4000) continue; if (h < field.H[k] + 1.5) low[k] = 1; }
  const lab = new Uint8Array(N), out = [];
  for (let k0 = 0; k0 < N; k0++) {
    if (!low[k0] || lab[k0]) continue;
    const st = [k0]; lab[k0] = 1; let n = 0, sx = 0, sz = 0;
    while (st.length) { const k = st.pop(); n++; const i = k % size, j = (k - i) / size; sx += i; sz += j;
      for (const m of [k - 1, k + 1, k - size, k + size]) if (m >= 0 && m < N && low[m] && !lab[m]) { lab[m] = 1; st.push(m); } }
    const a = n * px * px; if (a > maxArea) continue;
    out.push([R.x0 + (sx / n + 0.5) / size * W, R.z1 - (sz / n + 0.5) / size * Hh, Math.max(0.3, Math.sqrt(a / Math.PI))]);
  }
  return out;
}

// 그림자만 그리는 성긴 땅 (2026-11-26 FPS 점검: 1024² 땅이 그림자 칸마다 400만 삼각형) — 256² · 칸마다 둘레 ±1칸의 가장 낮은 높이 − 0.2m
//   (늘 실제 땅보다 낮아 제 그림자를 잘못 드리우지 않고, 언덕 · 둑처럼 큰 모양의 그림자만 남음)
export function terrainShadowProxy(F, n = 256, T = 4) {
  const R = F.rect, W = R.x1 - R.x0, Hh = R.z1 - R.z0, hx = W / n, hz = Hh / n;
  const at = (x, z) => F.at(Math.min(R.x1 - 0.01, Math.max(R.x0 + 0.01, x)), Math.min(R.z1 - 0.01, Math.max(R.z0 + 0.01, z))) ?? -10;
  const hs = new Float32Array((n + 1) * (n + 1)), O = [-1, -0.5, 0, 0.5, 1];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = R.x0 + i * hx, z = R.z0 + j * hz; let h = 1e9;
    for (const a of O) for (const b of O) h = Math.min(h, at(x + a * hx, z + b * hz));
    hs[j * (n + 1) + i] = h - 0.2;
  }
  const tiles = [], m = n / T;
  for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
    const pos = new Float32Array((m + 1) * (m + 1) * 3);
    for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const gi = ti * m + i, gj = tj * m + j, k = (j * (m + 1) + i) * 3; pos[k] = R.x0 + gi * hx; pos[k + 1] = hs[gj * (n + 1) + gi]; pos[k + 2] = R.z0 + gj * hz; }
    const idx = new Uint32Array(m * m * 6); let o = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = j * (m + 1) + i, b = a + 1, c = a + m + 1, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere(); tiles.push(g);
  }
  return tiles;
}

function terrainMesh(F, n, T = 8) {
  // n×n 칸 격자를 T×T 조각으로 (조각마다 화면 · 그림자 시야 밖이면 안 그림)
  const R = F.rect, W = R.x1 - R.x0, Hh = R.z1 - R.z0, hx = W / n, hz = Hh / n;
  const hs = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = Math.min(R.x1 - 0.01, Math.max(R.x0 + 0.01, R.x0 + i * hx)), z = Math.min(R.z1 - 0.01, Math.max(R.z0 + 0.01, R.z0 + j * hz));
    hs[j * (n + 1) + i] = F.at(x, z) ?? -10;
  }
  const H = (i, j) => hs[Math.min(n, Math.max(0, j)) * (n + 1) + Math.min(n, Math.max(0, i))];
  const tiles = [], m = n / T;
  for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
    const nv = (m + 1) * (m + 1), pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
    for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) {
      const gi = ti * m + i, gj = tj * m + j, k = j * (m + 1) + i;
      pos[k * 3] = R.x0 + gi * hx; pos[k * 3 + 1] = H(gi, gj); pos[k * 3 + 2] = R.z0 + gj * hz;
      const gx = (H(gi + 1, gj) - H(gi - 1, gj)) / (2 * hx), gz = (H(gi, gj + 1) - H(gi, gj - 1)) / (2 * hz), L = Math.hypot(gx, 1, gz);
      nor[k * 3] = -gx / L; nor[k * 3 + 1] = 1 / L; nor[k * 3 + 2] = -gz / L;
    }
    const idx = new Uint32Array(m * m * 6); let o = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const a = j * (m + 1) + i, b = a + 1, c = a + m + 1, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere(); g.userData.full = g.index; g.userData.coarse = coarseIdx || (coarseIdx = coarse(m));
    tiles.push(g);
  }
  return tiles;
}
// 먼 땅 조각의 성긴 삼각형 (2 × 2 칸을 하나로 — 조각 둘레는 그대로 촘촘해 이웃 조각과 틈이 안 생김, 2026-12-09 최적화)
let coarseIdx = null;
function coarse(m) {
  const V = (i, j) => j * (m + 1) + i, out = [];
  for (let j = 0; j < m; j += 2) for (let i = 0; i < m; i += 2) {
    const L = i === 0, R = i + 2 === m, T = j === 0, B = j + 2 === m, A = V(i, j), C = V(i, j + 2), D = V(i + 2, j + 2), E = V(i + 2, j), ring = [A];
    if (L) ring.push(V(i, j + 1)); ring.push(C); if (B) ring.push(V(i + 1, j + 2)); ring.push(D); if (R) ring.push(V(i + 2, j + 1)); ring.push(E); if (T) ring.push(V(i + 1, j));
    const o = L && T ? D : L && B ? E : R && T ? C : R && B ? A : L ? D : T ? D : A, k = ring.indexOf(o), n = ring.length;
    for (let q = 1; q + 1 < n; q++) out.push(o, ring[(k + q) % n], ring[(k + q + 1) % n]);
  }
  return new THREE.BufferAttribute(new Uint32Array(out), 1);
}
export function terrainLOD(tiles, cam, far = window.__MOBILE ? 150 : 260) { for (const m of tiles) { const g = m.geometry, b = g.boundingBox, u = g.userData; if (!u.coarse) continue; const dx = Math.max(b.min.x - cam.position.x, 0, cam.position.x - b.max.x), dz = Math.max(b.min.z - cam.position.z, 0, cam.position.z - b.max.z), dy = Math.max(0, cam.position.y - b.max.y), d = Math.hypot(dx, dy, dz) * Math.tan((cam.fov || 55) * Math.PI / 360) / 0.52, w = g.index === u.coarse ? d > far - 25 : d > far, ix = w ? u.coarse : u.full; if (g.index !== ix) g.setIndex(ix); } }

// 지형 재질 — 종류 그림(도로 · 보도 · 호수) + 높이 · 기울기 · 잡음으로 풀 · 숲 바닥 · 모래 · 바위를 섞음. 질감 배열 층:
//   0 풀 · 1 숲 바닥 · 2 모래 · 3 바위 · 4 아스팔트 · 5 보도블록  (textures.js 차례 = TERRAIN_IDS)
export const TERRAIN_IDS = ["sparse_grass", "forest_ground_04", "coast_sand_01", "aerial_rocks_02", "asphalt_02", "concrete_pavers"];
// 위성사진(있으면): main 이 받으면 값을 채움 — 모든 지형 재질이 같이 씀
export const TERR_ORTHO = { tOrtho: { value: null }, uOB: { value: new THREE.Vector4() }, uOrthoOn: { value: 0 } };
export function terrainMaterial(tex, field, sea) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    shareUniforms(sh);
    Object.assign(sh.uniforms, { tTD: { value: tex.diff }, tTN: { value: tex.nor }, tTA: { value: tex.arm }, tCls: { value: field?.cTex || null }, tFld: { value: field?.fTex || null },
      uClsB: { value: field?.bounds || new THREE.Vector4(0, 0, 0, 0) }, uHasCls: { value: field ? 1 : 0 }, uSea: { value: sea } }, TERR_ORTHO);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform vec4 uNoVeg0, uNoVeg1; uniform sampler2D tNoM;
        vec2 noM( vec2 w ) { vec2 dd = w - uNoVeg0.xy, u = ( vec2( uNoVeg0.z * dd.x - uNoVeg0.w * dd.y, uNoVeg0.w * dd.x + uNoVeg0.z * dd.y ) - uNoVeg1.xy ) / max( uNoVeg1.zw - uNoVeg1.xy, vec2( 0.001 ) ); if ( uNoVeg1.z < uNoVeg1.x || min( u.x, u.y ) < 0.0 || max( u.x, u.y ) > 1.0 ) return vec2( 0.0 ); return texture2D( tNoM, u ).rg; }`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n { vec2 nm = noM( ( modelMatrix * vec4( transformed, 1.0 ) ).xz ); if ( nm.x > 0.0 ) transformed.y = min( transformed.y, mix( transformed.y, nm.y, nm.x ) ); }")      /* 동 안에 있을 때 그 건물 실 둘레의 땅 (2026-12-12 — 예전엔 건물 상자 안 땅을 통째로 지워 캐노피 밑 · 마당이 꺼져 보였음) */
      .replace("#include <project_vertex>", "#include <project_vertex>\n vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * objectNormal );");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vWP; varying vec3 vWN;
        uniform highp sampler2DArray tTD, tTN, tTA; uniform sampler2D tCls, tFld; uniform vec4 uClsB; uniform float uHasCls, uSea;
        uniform float uTime; uniform vec3 uSunColor; uniform float uWet; uniform float uNight; uniform float uCaustic;
        uniform float uLawn; uniform vec4 uNoVeg0, uNoVeg1; uniform sampler2D tNoM;
        vec2 noM( vec2 w ) { vec2 dd = w - uNoVeg0.xy, u = ( vec2( uNoVeg0.z * dd.x - uNoVeg0.w * dd.y, uNoVeg0.w * dd.x + uNoVeg0.z * dd.y ) - uNoVeg1.xy ) / max( uNoVeg1.zw - uNoVeg1.xy, vec2( 0.001 ) ); if ( uNoVeg1.z < uNoVeg1.x || min( u.x, u.y ) < 0.0 || max( u.x, u.y ) > 1.0 ) return vec2( 0.0 ); return texture2D( tNoM, u ).rg; }
        float parcelH( vec2 c ) { vec3 p3 = fract( vec3( c.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
        vec2 tcH( vec2 p ) { p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ); return fract( sin( p ) * 43758.5453 ); }
        float tcCell( vec2 p, float t ) { vec2 ip = floor( p ), fp = fract( p ); float d1 = 8.0, d2 = 8.0;
          for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) { vec2 o = vec2( float( i ), float( j ) ); vec2 r = tcH( ip + o ); r = 0.5 + 0.45 * sin( t * 0.8 + 6.2831 * r );
            float d = length( o + r - fp ); if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d; }
          return d2 - d1; }
        uniform sampler2D tOrtho; uniform vec4 uOB; uniform float uOrthoOn;
        ${NOISE_GLSL}
        struct Smp { vec3 c; vec3 n; vec3 a; };
        // 옹벽 무늬 (q = 가로 · 높이 m, fq = 화소 크기, st = 구역 종류) → 색 · 법선 기울기 bp(가로, 세로) · 거칠기
        vec3 wallPat( vec2 q, vec2 fq, float st, out vec2 bp, out float wr ) {
          vec3 wc; bp = vec2( 0.0 ); wr = 0.85;
          if ( st < 0.45 ) {                                                     // 석축: 줄 지은 막돌 (줄 0.38m · 길이 0.55 ~ 0.85) + 짙은 줄눈
            float row = floor( q.y / 0.38 ), ry = fract( q.y / 0.38 ); float sh = parcelH( vec2( row, 3.0 ) ) * 0.7;
            float sx = q.x / ( 0.55 + 0.3 * parcelH( vec2( row, 7.0 ) ) ) + sh; float id = floor( sx ), fx = fract( sx );
            float wob = 0.06 * ( pnoise( vec2( q.x * 3.0, row ) ) - 0.5 );
            float ex = min( fx, 1.0 - fx ) * 0.6, ey = min( ry + wob, 1.0 - ry - wob ) * 0.38;
            float gap = 1.0 - smoothstep( 0.012, 0.03 + fq.x, ex ) * smoothstep( 0.012, 0.03 + fq.y, ey );
            float tn = parcelH( vec2( id, row ) + 5.0 );
            wc = mix( vec3( 0.26, 0.25, 0.22 ), vec3( 0.4, 0.37, 0.32 ), tn ) * ( 0.84 + 0.24 * pnoise( q * 6.0 + tn * 9.0 ) );
            wc = mix( wc, vec3( 0.08, 0.08, 0.07 ), gap );
            bp = vec2( ( fx < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.1, ex ) ), ( ry < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.08, ey ) ) ) * 0.6 * ( 1.0 - gap * 0.5 );
            bp += ( vec2( pnoise( q * 9.0 ), pnoise( q * 9.0 + 4.3 ) ) - 0.5 ) * 0.35;
          } else if ( st < 0.75 ) {                                              // 보강토 블록: 0.4 × 0.2 엇갈려 쌓기 · 깬 면
            float row = floor( q.y / 0.2 ); vec2 g = vec2( q.x / 0.4 + 0.5 * mod( row, 2.0 ), q.y / 0.2 ); vec2 f = fract( g ), id = floor( g );
            float ex = min( f.x, 1.0 - f.x ) * 0.4, ey = min( f.y, 1.0 - f.y ) * 0.2;
            float gap = 1.0 - smoothstep( 0.004, 0.012 + fq.x, ex ) * smoothstep( 0.004, 0.012 + fq.y, ey );
            float tn = parcelH( id + 11.0 ), sp = pnoise( q * 22.0 ) * 0.6 + pnoise( q * 61.0 ) * 0.4;
            wc = mix( vec3( 0.36, 0.35, 0.32 ), vec3( 0.44, 0.41, 0.36 ), tn ) * ( 0.84 + 0.24 * sp );
            wc = mix( wc, vec3( 0.13, 0.13, 0.12 ), gap );
            bp = vec2( pnoise( q * 18.0 ) - 0.5, ( f.y < 0.5 ? -1.0 : 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.03, ey ) ) * 1.5 ) * 0.5; wr = 0.9;
          } else {                                                               // 콘크리트 옹벽: 1.8 × 0.9 거푸집 줄 · 흘러내린 물때 · 2 × 1.5m 마다 물빼기 구멍
            vec2 g = q / vec2( 1.8, 0.9 ); vec2 f = fract( g ); float ex = min( f.x, 1.0 - f.x ) * 1.8, ey = min( f.y, 1.0 - f.y ) * 0.9;
            float jn = 1.0 - smoothstep( 0.004, 0.01 + fq.x, ex ) * smoothstep( 0.004, 0.01 + fq.y, ey );
            vec2 hf = ( fract( vec2( q.x / 2.0 + 0.5, q.y / 1.5 ) ) - 0.5 ) * vec2( 2.0, 1.5 ); float hole = 1.0 - smoothstep( 0.04, 0.05 + fq.x, length( hf ) );
            float drip = smoothstep( 0.55, 0.85, pnoise( vec2( q.x * 1.3, 0.5 ) ) ) * ( 0.5 + 0.5 * pnoise( vec2( q.x * 9.0, q.y * 0.4 ) ) );
            float under = step( abs( hf.x ), 0.06 ) * step( hf.y, 0.0 ) * ( 1.0 - smoothstep( 0.0, 0.9, -hf.y ) );
            wc = vec3( 0.3, 0.297, 0.285 ) * ( 0.9 + 0.14 * pnoise( q * 2.0 ) ) * ( 1.0 - 0.28 * drip ) * ( 1.0 - 0.35 * under );
            wc = mix( wc, vec3( 0.27, 0.265, 0.25 ), jn * 0.6 ); wc = mix( wc, vec3( 0.04 ), hole );
            bp = vec2( 0.0, ( f.y < 0.5 ? -1.0 : 1.0 ) * jn * 0.4 ) + ( vec2( pnoise( q * 14.0 ), pnoise( q * 14.0 + 2.7 ) ) - 0.5 ) * 0.12; wr = 0.92;
          }
          return wc;
        }
        // 평면(xz) 매핑 + 타일 반복을 줄이려고 두 크기 · 각도를 잡음으로 섞음
        //   (2026-11-26 FPS: 예전엔 7 재질 × 6번 = 화소마다 질감 42번을 늘 읽었음 → 섞이는 재질만, 미분은 가지 밖에서 구해 textureGrad)
        Smp smp( float layer, vec2 p, vec2 dx, vec2 dy, float scale ) {
          mat2 R = mat2( 0.8, 0.6, -0.6, 0.8 );
          vec2 u1 = p / scale, u2 = R * p / ( scale * 1.37 ) + 0.31, dx1 = dx / scale, dy1 = dy / scale, dx2 = R * dx / ( scale * 1.37 ), dy2 = R * dy / ( scale * 1.37 );
          float b = smoothstep( 0.35, 0.65, pnoise( p * 0.045 ) );
          vec3 c1 = vec3( 0.0 ), n1 = vec3( 0.0, 0.0, 1.0 ), a1 = vec3( 0.0 ), c2 = c1, n2 = n1, a2 = a1;
          if ( b < 0.999 ) { c1 = textureGrad( tTD, vec3( u1, layer ), dx1, dy1 ).rgb; n1 = textureGrad( tTN, vec3( u1, layer ), dx1, dy1 ).rgb * 2.0 - 1.0; a1 = textureGrad( tTA, vec3( u1, layer ), dx1, dy1 ).rgb; }
          if ( b > 0.001 ) { c2 = textureGrad( tTD, vec3( u2, layer ), dx2, dy2 ).rgb; n2 = textureGrad( tTN, vec3( u2, layer ), dx2, dy2 ).rgb * 2.0 - 1.0; a2 = textureGrad( tTA, vec3( u2, layer ), dx2, dy2 ).rgb;
            n2.xy = mat2( 0.8, -0.6, 0.6, 0.8 ) * n2.xy; }
          Smp s; s.c = mix( c1, c2, b ); s.n = normalize( mix( n1, n2, b ) ); s.a = mix( a1, a2, b );
          return s;
        }
        Smp smp0() { Smp s; s.c = vec3( 0.3 ); s.n = vec3( 0.0, 0.0, 1.0 ); s.a = vec3( 1.0, 1.0, 0.0 ); return s; }
        Smp mixS( Smp a, Smp b, float t ) { Smp s; s.c = mix( a.c, b.c, t ); s.n = normalize( mix( a.n, b.n, t ) ); s.a = mix( a.a, b.a, t ); return s; }
        vec3 gTN; float gRough; float gAO; vec3 gWallN = vec3( 0.0, 1.0, 0.0 ); float gWallK = 0.0;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 P = vWP, NW = normalize( vWN );
        { vec2 nm = noM( P.xz ); if ( nm.x > 0.97 && P.y > nm.y + 0.03 ) discard; }   // 실 안에 남은 땅 (격자가 성겨 덜 낮아진 곳)
        float slope = 1.0 - clamp( NW.y, 0.0, 1.0 );
        vec4 cl = vec4( 0.0 ), fl = vec4( 0.0 );
        if ( uHasCls > 0.5 ) { vec2 cu = vec2( ( P.x - uClsB.x ) * uClsB.z, ( uClsB.y - P.z ) * uClsB.w ); if ( cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0 ) { cl = texture2D( tCls, cu ); fl = texture2D( tFld, cu ); } }
        float n1 = pfbm( P.xz * 0.012 ), n2 = pnoise( P.xz * 0.06 ), n3 = pnoise( P.xz * 0.21 );
        vec2 dPx = dFdx( P.xz ), dPy = dFdy( P.xz );
        vec2 rkP = vec2( P.x + P.z * 0.5, P.y * 1.6 + ( P.x - P.z ) * 0.3 ), rkX = dFdx( rkP ), rkY = dFdy( rkP );
        float fa = 1.0 - smoothstep( 0.02, 0.12, max( fwidth( P.x ), fwidth( P.z ) ) );
        float wFo = smoothstep( 0.52, 0.66, n1 + 0.15 * n2 ) * 0.85;
        Smp fo = smp0(); if ( wFo > 0.001 || fl.r > 0.25 ) fo = smp( 1.0, P.xz, dPx, dPy, 3.15 );
        Smp nat = fo; if ( wFo < 0.999 ) { Smp gr = smp( 0.0, P.xz, dPx, dPy, 2.0 ); nat = mixS( gr, fo, wFo ); }
        nat.c *= mix( vec3( 0.84, 1.0, 0.6 ), vec3( 1.0, 1.0, 0.74 ), n2 );             // 큰 얼룩 (짙은 풀 · 마른 풀) — 여름 남해안 초록
        if ( uOrthoOn < 0.5 ) { float nl = dot( nat.c, vec3( 0.3, 0.59, 0.11 ) ), dC = distance( cameraPosition, P ), hillK = smoothstep( uSea + 14.0, uSea + 34.0, P.y ), farK = smoothstep( 60.0, 260.0, dC );
          vec3 gr = mix( mix( vec3( 0.92, 1.16, 0.40 ), vec3( 1.12, 1.14, 0.52 ), n2 ), vec3( 0.66, 0.98, 0.40 ), max( wFo, hillK * 0.8 ) );
          float can = pnoise( P.xz * 0.17 ) * 0.6 + pnoise( P.xz * 0.43 + 7.0 ) * 0.4; vec3 woods = vec3( 0.052, 0.088, 0.028 ) * ( 0.45 + 1.1 * can ) * ( 0.8 + 0.4 * n1 );
          nat.c = mix( mix( nat.c, nl * gr, 0.85 ), woods, hillK * farK * 0.9 * smoothstep( 0.18, 0.34, n1 + 0.2 * hillK ) ); }
        float sandT = max( 1.0 - smoothstep( uSea + 0.6, uSea + 2.6 + 1.2 * n3, P.y ), smoothstep( 0.35, 0.75, cl.b + ( n3 - 0.5 ) * 0.35 ) ) * ( 1.0 - cl.r ) * ( 1.0 - cl.g );   // 물가 + OSM 해변
        if ( sandT > 0.001 ) nat = mixS( nat, smp( 2.0, P.xz, dPx, dPy, 15.0 ), sandT );
        float wRk = smoothstep( 0.42, 0.7, slope + 0.1 * n2 );
        if ( wRk > 0.001 ) nat = mixS( nat, smp( 3.0, rkP, rkX, rkY, 50.0 ), wRk );
        float wAs = smoothstep( 0.35, 0.65, cl.r ), wPv = smoothstep( 0.35, 0.65, cl.g );
        Smp as = smp0(); if ( wAs > 0.001 ) as = smp( 4.0, P.xz, dPx, dPy, 3.0 );
        // 새로 깐 아스팔트: 사진 질감의 금 · 얼룩은 안 쓰고(색 · 법선) 잔 골재 결과 옅은 얼룩만 — 율포 우암길 · 남부관광로 로드뷰(2025-01)의 밝은 회색 포장
        if ( wAs > 0.001 ) { float ag = pnoise( P.xz * 9.0 ) * 0.5 + pnoise( P.xz * 31.0 ) * 0.5, pt = pnoise( P.xz * 0.35 );
          as.c = vec3( 0.14, 0.142, 0.146 ) * ( 0.93 + 0.1 * ag * fa + 0.07 * pt );             // 볕에 바랜 2차로 아스팔트 (로드뷰: 짙은 검정이 아니라 중간 회색 — 예전 0.105 는 너무 검었음)
          // 오래된 포장: 실링한 금 (검은 줄 — 로드뷰 남부관광로 · 충의로는 금을 메운 자국이 그물처럼 많음) — 흔들린 보로노이 경계, 일부 구역에만 · 멀리서는 사라짐
          { vec2 cp = P.xz * 0.34 + ( vec2( pnoise( P.xz * 1.7 ), pnoise( P.xz * 1.7 + 9.2 ) ) - 0.5 ) * 0.22;
            vec2 ip = floor( cp ), fp = fract( cp ); float d1 = 8.0, d2 = 8.0;
            for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) { vec2 o = vec2( float( i ), float( j ) ); float d = length( o + tcH( ip + o ) - fp ); if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d; }
            float px = max( length( dPx ), length( dPy ) ) * 0.34, fc = 1.0 - smoothstep( 0.02, 0.08, px );
            float zone = smoothstep( 0.5, 0.72, pnoise( P.xz * 0.06 + 3.1 ) ) * smoothstep( 0.25, 0.6, pnoise( P.xz * 0.9 + 1.7 ) ), wid = 0.004 + 0.007 * pnoise( P.xz * 1.3 );
            float crack = ( 1.0 - smoothstep( wid, wid + 0.006 + px, d2 - d1 ) ) * zone * fc;
            as.c = mix( as.c, vec3( 0.075, 0.076, 0.08 ), crack * 0.3 ); }
          // 붉은 미끄럼방지 포장 (fTex b ≈ 0.25, r = 0 — 어린이보호구역): 붉은 골재 (sRGB 132, 58, 52 둘레) · 거친 알갱이 · 바퀴 자리 조금 닳음
          { float rK = smoothstep( 0.1, 0.2, fl.b ) * ( 1.0 - smoothstep( 0.33, 0.43, fl.b ) ) * ( 1.0 - smoothstep( 0.1, 0.3, fl.r ) );
            if ( rK > 0.01 ) {
              float gr = pnoise( P.xz * 38.0 ) * 0.6 + pnoise( P.xz * 113.0 ) * 0.4, wr = smoothstep( 0.45, 0.8, pnoise( P.xz * 0.6 + 4.1 ) );
              vec3 rc = vec3( 0.235, 0.043, 0.034 ) * ( 0.84 + 0.3 * gr * fa ) * ( 1.0 + 0.12 * ( pt - 0.5 ) ) * mix( 1.0, 0.86, wr * 0.5 );
              as.c = mix( as.c, rc, rK ); as.a = mix( as.a, vec3( 1.0, 0.95, 0.0 ), rK );
            } }
          // 시멘트 포장 마을길 (fTex a ≈ 0.5): 밝은 회색 + 4.5m 마다 가로 줄눈(자른 금) + 진행 방향에 직각인 빗자루 결 + 기름 · 흙 얼룩
          { float cK = smoothstep( 0.18, 0.4, fl.a ) * ( 1.0 - smoothstep( 0.68, 0.88, fl.a ) );
            if ( cK > 0.01 ) {
              float ca = fl.g * 3.14159265; vec2 cA = vec2( cos( ca ), sin( ca ) ), cB = vec2( -cA.y, cA.x ); vec2 cq = vec2( dot( P.xz, cA ), dot( P.xz, cB ) );
              float fwq = max( abs( dot( dPx, cA ) ) + abs( dot( dPy, cA ) ), 1e-4 ), jx = abs( fract( cq.x / 4.5 + 0.5 ) - 0.5 ) * 4.5;
              float joint = mix( smoothstep( 0.004, 0.012 + fwq, jx ), 1.0, smoothstep( 0.05, 0.2, fwq ) );
              float brm = pnoise( vec2( cq.x * 55.0, cq.y * 1.5 ) ), stn = smoothstep( 0.5, 0.85, pnoise( P.xz * 0.45 + 2.3 ) ) * 0.14 + smoothstep( 0.6, 0.9, pnoise( P.xz * 2.1 + 7.7 ) ) * 0.08;
              vec3 cc = vec3( 0.34, 0.335, 0.315 ) * ( 0.95 + 0.07 * brm * fa ) * ( 1.0 - stn ) * mix( 0.6, 1.0, joint ) * ( 0.96 + 0.08 * pt );
              as.c = mix( as.c, cc, cK ); as.a = mix( as.a, vec3( 1.0, 0.93, 0.0 ), cK );
            } }
          as.n = normalize( vec3( as.n.xy * 0.12, 1.0 ) ); as.a = vec3( 1.0, 0.88, 0.0 );
          // 주차장: 주차 칸 줄 (칸 2.5 × 5m 두 줄이 등을 맞대고 통로 6m — 주기 16m), 멀리서는 사라짐
          if ( fl.a > 0.97 ) { float pa = fl.g / fl.a * 3.14159265;   /* (g / a: 주차장 가장자리에서 방향 값이 이웃 칸(0)과 섞여 줄이 구불구불 휘던 것) */ vec2 pA = vec2( cos( pa ), sin( pa ) ), pB = vec2( -pA.y, pA.x ); vec2 pq = vec2( dot( P.xz, pA ), dot( P.xz, pB ) );
            float yy = mod( pq.y, 16.0 ), inSt = step( yy, 5.0 ) + step( 11.0, yy ), fwq = max( abs( dot( dPx, pA ) ) + abs( dot( dPy, pA ) ), abs( dot( dPx, pB ) ) + abs( dot( dPy, pB ) ) );
            float dx = abs( fract( pq.x / 2.5 + 0.5 ) - 0.5 ) * 2.5, dy = min( yy, 16.0 - yy );
            float ln = max( ( 1.0 - smoothstep( 0.06, 0.06 + fwq, dx ) ) * inSt, 1.0 - smoothstep( 0.06, 0.06 + fwq, dy ) ) * ( 1.0 - smoothstep( 0.12, 0.45, fwq ) );
            as.c = mix( as.c * 1.06, vec3( 0.6, 0.6, 0.58 ), ln * 0.85 ); } }
        float pzW = smoothstep( 0.45, 0.75, fl.b ) * ( 1.0 - smoothstep( 0.1, 0.3, fl.r ) ) * ( 1.0 - wAs );
        Smp pv = smp0(); if ( wPv > 0.001 || pzW > 0.01 ) pv = smp( 5.0, P.xz, dPx, dPy, 1.92 );
        Smp S = mixS( mixS( nat, pv, wPv ), as, wAs );
        // 찻길 가장자리 콘크리트 측구 · 경계 띠 (로드뷰: 아스팔트가 풀밭에 바로 닿지 않고 밝은 콘크리트 띠로 끝남) — 종류 그림의 도로 경계 쪽 0.3 ~ 0.5m
        float ebK = 0.0;
        { float eb = smoothstep( 0.3, 0.42, cl.r ) * ( 1.0 - smoothstep( 0.52, 0.64, cl.r ) ) * ( 1.0 - wPv ) * ( 1.0 - smoothstep( 0.18, 0.4, fl.a ) ) * ( 1.0 - smoothstep( 0.1, 0.2, fl.b ) );
          S.c = mix( S.c, vec3( 0.27, 0.265, 0.25 ) * ( 0.9 + 0.2 * n3 ), eb * 0.75 ); S.a = mix( S.a, vec3( 1.0, 0.85, 0.0 ), eb * 0.75 ); ebK = eb; }
        // 밭 · 논 (OSM farmland): 두둑 방향으로 돌린 좌표에서 46 × 22m 필지 — 논둑(풀) · 논(벼 줄 0.3m · 사이 물 비친 진흙) · 밭 이랑(1.1m 두둑 초록 · 고랑 흙, 법선도) · 묵은 밭.
        // 잔 줄무늬는 화면에서 한 화소보다 촘촘해지면 평균 색으로 (fwidth — 멀리서 물결 무늬가 생기지 않게), 가까이서는 이 색을 위성사진 색보다 살림 / 흙 운동장(OSM pitch) = 마사토
        float fmK = 0.0, pzK = 0.0;
        { float fm = smoothstep( 0.3, 0.7, fl.r ) * ( 1.0 - cl.r ) * ( 1.0 - cl.g ) * ( 1.0 - sandT ) * ( 1.0 - smoothstep( 0.4, 0.6, slope ) );
          float ang = fl.g * 3.14159265; vec2 dA = vec2( cos( ang ), sin( ang ) ), dB = vec2( -dA.y, dA.x );
          vec2 q = vec2( dot( P.xz, dA ), dot( P.xz, dB ) ); float wq = max( fwidth( q.y ), 0.5 * fwidth( q.x ) ), wx = fwidth( q.x );
          // 줄무늬는 한 주기에 화소가 넉넉할 때만 (주기의 1/6 ↔ 1/2.5 사이에서 사라짐) — 멀리 · 비스듬히 보면 평균 색. 포기(0.15m)는 더 일찍.
          float aaR = 1.0 - smoothstep( 0.05, 0.12, wq ), aaH = 1.0 - smoothstep( 0.025, 0.06, max( wx, wq ) ), aaF = 1.0 - smoothstep( 0.16, 0.42, wq );
          if ( fm > 0.01 ) {
            vec3 fc, fn = vec3( 0.0, 0.0, 1.0 ); float fr = 0.95, fao = 1.0;
            if ( fl.b < 0.5 ) {
              vec2 cs = vec2( 46.0, 22.0 ), cid = floor( q / cs ), cf = fract( q / cs ) * cs;
              float ed = min( min( cf.x, cs.x - cf.x ), min( cf.y, cs.y - cf.y ) );
              float lev = 1.0 - smoothstep( 0.3, 0.55, ed + 0.12 * ( n3 - 0.5 ) );
              float h = parcelH( cid );                            // (벼 포기 꼭짓점 셰이더와 같은 값 — sin 해시는 꼭짓점 · 화소 셰이더에서 달라져 진흙만 보이는 논이 생겼음)
              if ( h < 0.6 ) {                                    // 논 (여름 벼, 2026-11-29): 멀리서는 고른 벼 초록 — 필지마다 조금 다른 빛 · 바람 결 얼룩, 줄은 아주 옅게
                //   가까이(3D 벼 포기가 서는 18m 안 — vegetation.js '벼')는 포기 사이로 보이는 물 비친 진흙. (예전: 0.3m 줄마다 진흙 ↔ 초록이 번갈아 골덴 천처럼 보였음)
                float row = 0.5 + 0.5 * sin( q.y * 20.944 );
                float dC = distance( cameraPosition.xz, P.xz ), nearR = 1.0 - smoothstep( 12.0, 19.0, dC );
                float tone = 0.86 + 0.28 * fract( h * 37.1 ), patchy = pnoise( P.xz * 0.07 ) * 0.6 + pnoise( P.xz * 0.45 ) * 0.4;
                vec3 canopy = vec3( 0.12, 0.235, 0.032 ) * tone * ( 0.84 + 0.3 * patchy ) * mix( 1.0, 0.88 + 0.12 * row, aaR * 0.5 );
                fc = mix( canopy, vec3( 0.045, 0.06, 0.035 ), nearR );
                fr = mix( 0.78, 0.3, nearR ); fao = mix( 0.9, 0.7, nearR );
              } else if ( h < 0.88 ) {                            // 밭 이랑 (두둑 · 고랑 — 대비를 낮춤: 예전엔 줄무늬 카펫처럼 보였음)
                float ph = q.y * 5.712, rid = mix( 0.5, 0.5 + 0.5 * sin( ph ), aaF );
                float leaf = smoothstep( 0.45, 0.8, rid ) * smoothstep( 0.3, 0.7, pnoise( P.xz * 2.3 ) + 0.25 );
                fc = mix( mix( vec3( 0.25, 0.2, 0.145 ), vec3( 0.3, 0.24, 0.17 ), rid ), vec3( 0.16, 0.27, 0.07 ), leaf * 0.75 );
                vec2 tw = -dB * cos( ph ) * 0.1 * aaF; fn = normalize( vec3( tw.x, -tw.y, 1.0 ) );
                fao = 0.88 + 0.12 * rid;
              } else {                                            // 묵은 밭 (마른 풀)
                fc = mix( vec3( 0.44, 0.39, 0.26 ), vec3( 0.3, 0.33, 0.2 ), n3 );
              }
              fc = mix( fc, vec3( 0.13, 0.19, 0.07 ) * ( 0.8 + 0.4 * n3 ), lev ); fn = normalize( mix( fn, vec3( 0.0, 0.0, 1.0 ), lev ) ); fr = mix( fr, 0.95, lev );   // 논둑 = 풀 (2026-11-29: 예전 옅은 올리브는 흙길처럼 허옇게 보였음 — 그 위에 풀 포기도 심음)
            } else { fc = vec3( 0.6, 0.52, 0.4 ) * ( 0.9 + 0.15 * n3 ); fr = 0.92; }
            fc *= mix( 1.0, clamp( dot( fo.c, vec3( 0.3, 0.59, 0.11 ) ) / 0.3, 0.55, 1.5 ), 0.55 );   // 흙 · 풀 결 (숲 바닥 질감의 밝기)
            fn = normalize( fn + vec3( fo.n.xy * 0.7, 0.0 ) );
            S.c = mix( S.c, fc, fm ); S.n = normalize( mix( S.n, fn, fm ) ); S.a = mix( S.a, vec3( fao, fr, 0.0 ), fm ); fmK = fm;
          } }
        // 마당 · 골목 시멘트 (fTex a ≈ 0.5 · 길 아님 — paintYards, 2026-11-29 마을 실사화): 3m 줄눈 · 기름 · 물 얼룩 · 잔 결, 가장자리는 흙 · 이끼로 풀림
        float ydK = 0.0;
        { float yd = smoothstep( 0.3, 0.45, fl.a ) * ( 1.0 - smoothstep( 0.6, 0.72, fl.a ) ) * ( 1.0 - smoothstep( 0.25, 0.4, cl.r ) ) * ( 1.0 - smoothstep( 0.25, 0.4, cl.g ) ) * ( 1.0 - fmK );
          if ( yd > 0.01 ) {
            float px2 = max( length( dPx ), length( dPy ) );
            vec2 jd = abs( fract( P.xz / 3.0 + 0.5 ) - 0.5 ) * 3.0;
            float joint = mix( smoothstep( 0.005, 0.012 + px2, min( jd.x, jd.y ) ), 1.0, smoothstep( 0.05, 0.2, px2 ) );
            float stn = smoothstep( 0.5, 0.85, pnoise( P.xz * 0.35 + 5.1 ) ) * 0.16 + smoothstep( 0.62, 0.9, pnoise( P.xz * 1.9 + 2.2 ) ) * 0.08;
            float edge = 1.0 - smoothstep( 0.4, 0.49, fl.a );                     // 마당이 끝나는 띠 (흙 · 이끼)
            vec3 yc = vec3( 0.3, 0.295, 0.28 ) * ( 0.94 + 0.1 * pnoise( P.xz * 3.1 ) * fa ) * ( 1.0 - stn ) * mix( 0.62, 1.0, joint ) * ( 0.96 + 0.08 * n2 );
            yc = mix( yc, vec3( 0.2, 0.195, 0.14 ) * ( 0.85 + 0.3 * n3 ), edge * smoothstep( 0.4, 0.75, pnoise( P.xz * 1.7 + 1.3 ) ) * 0.5 );
            S.c = mix( S.c, yc, yd ); S.n = normalize( mix( S.n, vec3( 0.0, 0.0, 1.0 ), yd * 0.85 ) ); S.a = mix( S.a, vec3( 1.0, 0.88, 0.0 ), yd ); ydK = yd;
          } }
        // 동 영역 = 계획된 광장 포장: 밝은 화강석 판석 1.2 × 0.6 (엇갈려 깔기 · 판마다 옅은 색 차) + 6m 마다 짙은 현무암 띠 (두 방향 — 계획한 줄눈 격자) + 영역 가장자리 테
        { float pz = smoothstep( 0.45, 0.75, fl.b ) * ( 1.0 - smoothstep( 0.1, 0.3, fl.r ) ) * ( 1.0 - smoothstep( 0.35, 0.65, cl.r ) );
          if ( pz > 0.01 ) {
            float pa = fl.g * 3.14159265; vec2 pA = vec2( cos( pa ), sin( pa ) ), pB = vec2( -pA.y, pA.x ); vec2 q = vec2( dot( P.xz, pA ), dot( P.xz, pB ) );
            vec2 fwq = max( vec2( abs( dot( dPx, pA ) ) + abs( dot( dPy, pA ) ), abs( dot( dPx, pB ) ) + abs( dot( dPy, pB ) ) ), vec2( 1e-4 ) ); float px = max( fwq.x, fwq.y );
            vec2 cs = vec2( 1.2, 0.6 ); float row = floor( q.y / cs.y );
            vec2 g = vec2( q.x / cs.x + 0.5 * mod( row, 2.0 ), q.y / cs.y ), id = floor( g ), f = fract( g ), e = min( f, 1.0 - f ) * cs;
            float joint = smoothstep( 0.0, 0.006 + fwq.x, e.x ) * smoothstep( 0.0, 0.006 + fwq.y, e.y );
            float far = smoothstep( 0.12, 0.45, px );
            float hsh = fract( sin( dot( id, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
            float tone = mix( ( 0.9 + 0.16 * hsh ) * mix( 0.62, 1.0, joint ), 0.96, far );
            vec2 bd = abs( fract( q / 6.0 + 0.5 ) - 0.5 ) * 6.0; float band = 1.0 - smoothstep( 0.15, 0.15 + px, min( bd.x, bd.y ) );
            float edge = 1.0 - smoothstep( 0.55, 0.9, fl.b );                                   // 영역 가장자리 (밭 그림이 흐려지는 띠) = 짙은 경계석
            float det = clamp( dot( pv.c, vec3( 0.3, 0.59, 0.11 ) ) / 0.3, 0.75, 1.25 );
            vec3 pc = mix( vec3( 0.5, 0.49, 0.465 ) * tone, vec3( 0.17, 0.172, 0.18 ), max( band * 0.85, edge * 0.7 ) ) * mix( 1.0, det, 0.35 * ( 1.0 - far ) ) * ( 0.96 + 0.08 * n2 );
            float steep = smoothstep( 0.3, 0.55, slope );                                        // 가파른 곳 = 옹벽 · 계단 대신 콘크리트 면
            pc = mix( pc, vec3( 0.42, 0.415, 0.4 ) * ( 0.92 + 0.12 * n3 ), steep );
            S.c = mix( S.c, pc, pz ); S.n = normalize( mix( S.n, vec3( pv.n.xy * 0.25, 1.0 ), pz ) ); S.a = mix( S.a, vec3( 1.0, mix( 0.5, 0.7, hsh ), 0.0 ), pz ); pzK = pz;
          } }
        // 옹벽 · 석축 (cTex a ≈ 40 — paintWalls, 2026-11-29 24차): 가파른 면에만. 80m 구역마다 석축(줄 지은 화강석 막돌) · 보강토 블록 · 콘크리트 옹벽(거푸집 줄 · 물빼기 구멍)
        //   무늬는 x · z 두 축 투영을 면 방향으로 섞음 (트라이플래너 — 면 법선에서 가로 방향을 바로 잡으면 지형 삼각형마다 방향이 달라 줄눈이 비스듬히 갈라졌음)
        float wlK = 0.0;
        { float wm = max( ( 1.0 - smoothstep( 0.17, 0.3, cl.a ) ) * smoothstep( 0.08, 0.2, slope ), max( smoothstep( 0.2, 0.34, slope ) * ( 1.0 - smoothstep( 0.45, 0.6, cl.a ) ) * ( 1.0 - fmK ), smoothstep( 0.34, 0.52, slope ) * max( cl.r, cl.g ) ) ) * uHasCls;   // (25차 — 길가 둑 30° 까지)
          if ( wm > 0.01 ) {
            vec3 N0 = NW; float st = parcelH( floor( P.xz / 80.0 ) + 17.0 );
            float ax = pow( abs( N0.x ), 4.0 ), az = pow( abs( N0.z ), 4.0 ), sw = max( ax + az, 1e-4 ); ax /= sw; az /= sw;
            vec3 wc = vec3( 0.0 ), nb = vec3( 0.0 ); float wr = 0.0;
            if ( ax > 0.02 ) { vec2 q = vec2( P.z * sign( N0.x ), P.y ), bp; float r; vec3 c = wallPat( q, vec2( max( fwidth( q.x ), 1e-4 ), max( fwidth( q.y ), 1e-4 ) ), st, bp, r );
              wc += c * ax; wr += r * ax; nb += ( vec3( 0.0, 0.0, sign( N0.x ) ) * bp.x + vec3( 0.0, 1.0, 0.0 ) * bp.y ) * ax; }
            if ( az > 0.02 ) { vec2 q = vec2( -P.x * sign( N0.z ), P.y ), bp; float r; vec3 c = wallPat( q, vec2( max( fwidth( q.x ), 1e-4 ), max( fwidth( q.y ), 1e-4 ) ), st, bp, r );
              wc += c * az; wr += r * az; nb += ( vec3( -sign( N0.z ), 0.0, 0.0 ) * bp.x + vec3( 0.0, 1.0, 0.0 ) * bp.y ) * az; }
            // 때 · 이끼 (얼룩 · 위에서 흘러내린 물자국 · 물에 가까운 아래쪽은 짙게)
            float mo = smoothstep( 0.45, 0.8, pnoise( P.xz * 0.35 + P.y * 0.2 ) ) * 0.55 + smoothstep( 0.55, 0.85, pnoise( vec2( P.x + P.z, P.y * 0.25 ) * 1.1 ) ) * 0.35;
            wc = mix( wc, wc * vec3( 0.62, 0.7, 0.5 ), mo ) * ( 0.88 + 0.16 * n2 );
            wc *= mix( 0.72, 1.0, smoothstep( uSea + 0.2, uSea + 2.5, P.y ) );
            S.c = mix( S.c, wc, wm ); S.a = mix( S.a, vec3( 0.8, wr, 0.0 ), wm );
            gWallN = normalize( N0 + nb ); wlK = wm;
          } }
        // 물에 젖은 모래 (물가 0.5m)
        S.c *= mix( 1.0, 0.62, ( 1.0 - smoothstep( uSea - 0.2, uSea + 0.5, P.y ) ) );
        diffuseColor.rgb = S.c;
        if ( uOrthoOn > 0.5 ) {                                                    // 실제 위성사진 색
          vec2 ou = vec2( ( P.x - uOB.x ) * uOB.z, ( P.z - uOB.y ) * uOB.w );
          if ( ou.x > 0.0 && ou.x < 1.0 && ou.y > 0.0 && ou.y < 1.0 ) {
            vec3 oc = texture2D( tOrtho, ou ).rgb * 0.82;
            float seaTint = smoothstep( 0.02, 0.07, oc.b - oc.r ) * smoothstep( -0.03, 0.03, oc.b - oc.g * 0.92 );   // (색 보정 전에 재 둠 — 바닷물로 찍힌 땅)
            { float vg = smoothstep( 0.0, 0.1, oc.g - oc.r ) * smoothstep( -0.04, 0.03, oc.g - oc.b * 0.92 );   // 위성사진의 청록빛 초목(평균 63 · 113 · 99) → 풀 · 숲 녹색: 파랑을 빨강 아래로, 빨강 조금 올림
          oc.b = mix( oc.b, min( oc.b, oc.r * 0.78 + 0.015 ), vg * 0.88 ); oc.r *= 1.0 + 0.14 * vg; oc.g *= 1.0 - 0.04 * vg; }
            float lS = dot( S.c, vec3( 0.299, 0.587, 0.114 ) ), lO = dot( oc, vec3( 0.299, 0.587, 0.114 ) );
            vec3 near = mix( S.c, oc * ( lS / max( lO, 0.02 ) ), 0.6 );              // 가까이: 사진 질감의 밝기 + 위성의 색조
            float wFar = smoothstep( 50.0, 320.0, distance( cameraPosition.xz, P.xz ) );
            vec3 o = mix( near, mix( oc, oc * ( 0.8 + 0.4 * lS / max( lO, 0.02 ) ), 0.25 ), wFar );
            float keep = max( cl.r, cl.g ) * ( 1.0 - wFar * 0.6 );                  // 도로 · 보도는 가까이에서 아스팔트 · 블록 그대로
            // 위성사진에 바닷물로 찍힌 곳(물때 · 파도)이 땅 위면 그 색은 안 씀 → 모래 · 풀 그대로 (청록 땅이 되지 않게)
            float sea = seaTint * smoothstep( uSea + 0.2, uSea + 0.8, P.y );
            keep = max( keep, sea ); keep = max( keep, smoothstep( 0.4, 0.8, cl.b ) * 0.95 ); keep = max( keep, sandT * 0.65 * ( 1.0 - wFar ) );   // 물가 모래: 가까이서는 모래 질감 색 (위성 초록 물때가 비치지 않게)
            keep = max( keep, pzK ); keep = max( keep, ebK * ( 1.0 - wFar ) );          // 찻길 가장자리 측구 띠에 위성사진 풀빛이 번져 연두 테가 지던 것                                                // 동 광장 포장은 멀리서도 포장 색 그대로 (위성사진의 풀빛을 안 입힘)
            keep = max( keep, ydK * ( 1.0 - 0.45 * wFar ) ); keep = max( keep, wlK * ( 1.0 - 0.4 * wFar ) );          // 옹벽 (위성사진의 풀빛 · 지붕 그림자를 안 입힘)                         // 마당 시멘트 (위성사진의 지붕 그림자 · 풀빛이 번지지 않게)
            keep = max( keep, fmK * mix( 0.8, 0.55, wFar ) );                       // 밭 · 논: 줄 · 논둑 · 여름 벼 색 (위성사진은 모내기 철 물 댄 논이라 청록 — 멀리서도 벼 색을 더 살림)
            keep = max( keep, 1.0 - smoothstep( uSea - 1.4, uSea + 0.2, P.y ) );   // 물속 바닥: 위성사진(배 · 양식장 · 물빛)을 칠하지 않고 모래 · 펄 그대로   // 해변: 모래 질감을 더 살림
            diffuseColor.rgb = mix( o, S.c, keep * 0.9 );
          }
        }
        { // 초록이 빨강 · 파랑보다 튀는 만큼을 덜어 올리브 쪽으로 (도로 · 보도는 그대로) — 위성 색조를 입힌 뒤에도 풀이 형광색이 되지 않게
          float gx = max( diffuseColor.g - max( diffuseColor.r, diffuseColor.b ), 0.0 ) * ( 1.0 - max( cl.r, cl.g ) ) * ( 1.0 - 0.65 * fmK );   // (논 벼는 연두를 살림)
          gx *= uOrthoOn < 0.5 ? 0.45 : 1.0; diffuseColor.r += 0.52 * gx; diffuseColor.g -= 0.24 * gx; diffuseColor.b += 0.12 * gx; }
        if ( uOrthoOn < 0.5 || uLawn > 0.001 ) {                                                    // 짧은 잔디가 깔린 땅 (시작 장면 — 풀 포기 사이로 흙이 비치지 않게): 잔 잎 결 · 얼룩
          float lw = max( uLawn, uOrthoOn < 0.5 ? 0.62 * ( 1.0 - smoothstep( 30.0, 130.0, distance( cameraPosition, P ) ) ) * ( 1.0 - smoothstep( 0.2, 0.7, wFo ) * 0.5 ) : 0.0 ) * ( 1.0 - smoothstep( 0.08, 0.3, max( cl.r, cl.g ) ) ) * ( 1.0 - fmK ) * ( 1.0 - ydK ) * ( 1.0 - pzK ) * ( 1.0 - wlK ) * ( 1.0 - sandT ) * ( 1.0 - smoothstep( 0.2, 0.4, slope ) ) * smoothstep( 0.45, 0.6, cl.a );
          float bl = pnoise( P.xz * vec2( 31.0, 47.0 ) ) * 0.6 + pnoise( P.xz * vec2( 83.0, 61.0 ) + 3.0 ) * 0.4;
          diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.026, 0.043, 0.010 ), vec3( 0.085, 0.115, 0.032 ), bl * bl ) * ( 0.75 + 0.5 * n2 ), lw * 0.94 ); }
        gTN = S.n; gRough = clamp( S.a.g, 0.35, 1.0 ); gAO = S.a.r; gWallK = wlK;
        { float wetB = ( 1.0 - smoothstep( uSea - 0.1, uSea + 0.75, P.y ) ) * smoothstep( uSea - 1.2, uSea - 0.3, P.y );   // 파도가 쓸고 간 젖은 모래: 반들거려 하늘이 비침
          gRough = mix( gRough, 0.1, wetB * 0.85 ); gTN = normalize( mix( gTN, vec3( 0.0, 0.0, 1.0 ), wetB * 0.6 ) ); }
        if ( uWet > 0.0 ) { float pud = smoothstep( 0.55, 0.75, n3 ) * max( cl.r, 0.35 ); diffuseColor.rgb *= mix( 1.0, 0.62, uWet ); gRough = mix( gRough, mix( 0.45, 0.2, pud ), uWet ); }   // 비: 젖은 땅 · 길 웅덩이`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gRough;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { // 평면 매핑 법선 (탄젠트 = +x, 비탄젠트 = −z)
          vec3 nW = normalize( vec3( 0.0, 0.0, 0.0 ) + gTN.x * vec3( 1.0, 0.0, 0.0 ) + gTN.y * vec3( 0.0, 0.0, -1.0 ) + gTN.z * normalize( vWN ) );
          nW = normalize( mix( normalize( vWN ), nW, 0.85 ) );
          nW = normalize( mix( nW, gWallN, gWallK ) );                             // 옹벽 줄눈 · 돌 (세로 면 — 평면 매핑으로는 가로 줄눈을 못 그림)
          normal = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz );
        }`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= mix( 1.0, gAO, 0.7 );
        // 얕은 바다 바닥의 빛 무늬 (코스틱 — 움직이는 셀 경계 두 겹, 깊을수록 흐리고 약하게; tidewater Caustics 생각)
        { float dw = uSea - vWP.y;
          if ( dw > 0.0 && dw < 14.0 ) {
            float t = uTime;
            vec2 wq = vWP.xz + vec2( sin( vWP.z * 0.9 + t * 0.7 ), cos( vWP.x * 0.8 - t * 0.6 ) ) * 0.35;   // 좌표를 흔들어 셀 경계를 굽은 선으로 (마른 진흙 금처럼 보이던 것)
            float a = tcCell( wq * 0.85, t ), b = tcCell( wq * 1.3 + 7.3, t * 1.27 );
            float cs = pow( 1.0 - smoothstep( 0.0, 0.24 + dw * 0.02, a ), 2.0 ) * 0.42 + pow( 1.0 - smoothstep( 0.0, 0.2 + dw * 0.02, b ), 2.0 ) * 0.3;
            float k = smoothstep( 0.0, 0.25, dw ) * exp( -dw * 0.32 ) * max( uSunDir.y, 0.0 ) * ( 1.0 - uNight * 0.94 ) * ( 1.0 - uWet * 0.7 );   // 밤 (달빛) · 비 (흐림) 에는 거의 없음
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * cs * k * 2.6 * uCaustic;
          } }`);
  };
  m.customProgramCacheKey = () => "terrain-photo8";
  return noEdge(m);
}
