// 휴대폰판 — 선명하게 · 안 끊기게 (2026-12-16).
//   ① 그림판을 폰 화면 화소(최대 2배)로: 세계는 작은 크기로 그리고(가장 무거움) 마지막에 모서리를 살려 키움. 예전엔 그림판이 CSS 크기(844 × 390)라 무엇을 골라도 흐렸음.
//      키우기 = Catmull-Rom (다섯 번 읽기) + 이웃 밝기로 세기를 정하는 선명하게 + 이웃 범위 안으로 자르기(테두리 번짐 없음).
//   ② 해상도 스스로 맞추기: 한 장에 걸린 시간의 가운데값으로 — 느리면 바로 낮추고, 넉넉하면 천천히 올림. 올렸다가 느려진 크기는 기억해 한동안 다시 안 감.
//      해상도를 낮춰도 빨라지지 않으면(절전 모드 30프레임 · CPU 가 느린 때) 해상도는 되돌리고 대신 그리는 거리를 줄임 (window.__mFar).
import * as THREE from "three";

const CSS_PX = { low: 1.5, mid: 2, high: 2.5 }; let hiPx = false;   // 선명하게: 세계를 작게 그리는 동안(1.4 아래)은 그림판도 2배로 — 키우는 값이 헛되지 않게
window.__mDpr = (q, s = 2) => { if (q === 'high') { hiPx = s > (hiPx ? 1.25 : 1.45); return Math.min(window.devicePixelRatio || 1, hiPx ? CSS_PX.high : 2); } return Math.min(window.devicePixelRatio || 1, CSS_PX[q] || 2); };

window.__mUpscaler = (renderer, draw) => {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tSrc: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uK: { value: 0.55 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uRes; uniform float uK; varying vec2 vUv;
      void main() {
        vec2 P = vUv * uRes, c = floor( P - 0.5 ) + 0.5, f = P - c, px = 1.0 / uRes;
        vec2 w0 = f * ( -0.5 + f * ( 1.0 - 0.5 * f ) ), w1 = 1.0 + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) ), w3 = f * f * ( -0.5 + 0.5 * f );
        vec2 w12 = w1 + w2, t0 = ( c - 1.0 ) * px, t3 = ( c + 2.0 ) * px, t12 = ( c + w2 / w12 ) * px;
        vec3 n = texture2D( tSrc, vec2( t12.x, t0.y ) ).rgb, w = texture2D( tSrc, vec2( t0.x, t12.y ) ).rgb, m = texture2D( tSrc, t12 ).rgb, e = texture2D( tSrc, vec2( t3.x, t12.y ) ).rgb, s = texture2D( tSrc, vec2( t12.x, t3.y ) ).rgb;
        float a = w12.x * w0.y, b = w0.x * w12.y, d = w12.x * w12.y, g = w3.x * w12.y, h = w12.x * w3.y;
        vec3 col = ( n * a + w * b + m * d + e * g + s * h ) / ( a + b + d + g + h );
        vec3 mn = min( m, min( min( n, s ), min( w, e ) ) ), mx = max( m, max( max( n, s ), max( w, e ) ) );
        vec3 amp = sqrt( clamp( min( mn, 1.0 - mx ) / max( mx, vec3( 1e-3 ) ), 0.0, 1.0 ) );      // 대비가 이미 큰 곳은 덜
        col += ( col - ( n + s + w + e ) * 0.25 ) * amp * uK;
        gl_FragColor = vec4( clamp( col, mn - 0.03, mx + 0.03 ), 1.0 );
      }` });
  const sz = new THREE.Vector2();
  return (comp, W, H) => {
    renderer.getDrawingBufferSize(sz);
    if (sz.x <= W * 1.04) { draw(comp, null); return; }                        // 이미 화면 화소만큼 그렸으면 그대로
    if (rt.width !== W || rt.height !== H) { rt.setSize(W, H); mat.uniforms.uRes.value.set(W, H); }
    draw(comp, rt); draw(mat, null);
  };
};

// 맑은 날 짧은 합성: 비에 젖은 길 · 낮은 안개 · 물속 · 물방울 · 앞 흐림 · 단면 흐림 계산을 들어낸 셰이더. 필요한 때(비 · 물속 …)만 원래 것
const LITE = [["if ( uNearB > 0.001 )", "if ( false )"], ["if ( uWet > 0.001 &&", "if ( false &&"], ["float ssrK = max( uSSR, wetK );", "float ssrK = 0.0;"], ["if ( ssrK > 0.001 &&", "if ( false &&"], ["if ( uMist > 0.001 )", "if ( false )"], ["if ( uCutHaze.x > 0.001 )", "if ( false )"],
  ["float under = max( uUnder, step( np.y, wl ) );", "float under = 0.0;"], ["float meniscus = 1.0 - smoothstep( 0.0, 0.035, abs( np.y - wl ) );", "float meniscus = 0.0;"], ["if ( uDrops < 0.01 ) return vec2( 0.0 );", "return vec2( 0.0 );"]];
let lite = null;
window.__mLite = (comp, o, cam) => {
  if (o.wet > 0.002 || o.mist > 0.002 || o.under > 0.001 || o.drops > 0.005 || o.nearBlur > 0.001 || o.cutHaze || cam.position.y < (o.seaY ?? -2.25) + 1.2) return comp;
  if (!lite) { let f = comp.fragmentShader; const miss = LITE.filter(([a]) => !f.includes(a)); for (const [a, b] of LITE) f = f.replace(a, b); if (miss.length) console.warn("[휴대폰] 짧은 합성: 못 찾은 자리", miss.map((m) => m[0])); lite = new THREE.ShaderMaterial({ vertexShader: comp.vertexShader, fragmentShader: f, depthTest: false, depthWrite: false }); lite.uniforms = comp.uniforms; }
  return lite;
};

// main.js adapt 대신 (build.py PATCH): get() → { scale, max, quality }, set(scale), down() = 화질 한 단계 내림
window.__mAdaptMake = ({ get, set, down }) => {
  const N = 40, buf = []; let idle = 0, last = 0, skip = 20, good = 0, bad = 0, ceil = 9, ceilT = 0, ceilHold = 60000, trial = null, hold = 0, capped = 0;
  const med = () => { const a = buf.slice().sort((x, y) => x - y); const n = Math.ceil(a.length * 0.9); let t = 0; for (let i = 0; i < n; i++) t += a[i]; return t / n; };   // (느린 10% 를 뺀 평균 — 가운데값은 화면 주사율 단위로만 나와 13.9ms 도 20ms 로 보였음)
  const go = (s, why) => { set(s); skip = 24; buf.length = 0; window.__mLog?.(`해상도 ${s.toFixed(2)} ${why}`); };
  window.__mAdapt = { get state() { return { ceil: +ceil.toFixed(2), capped, far: window.__mFar || 1, ms: buf.length ? +med().toFixed(1) : 0 }; } };
  let t0 = 0;
  return (now) => {
    if (window.__mHold || !document.body.classList.contains("mready")) { last = now; return; }                                     // 세계를 짓는 동안 · 막 들어온 4초는 안 셈 (준비 작업으로 잠깐 느린 것)
    t0 ||= now; if (now - t0 < 4000) { last = now; return; }
    const dt = now - last; last = now; if (dt > 400 || dt <= 0) { skip = Math.max(skip, 10); return; }       // (멈칫 · 화면 숨김은 안 셈)
    if (skip > 0) { skip--; return; }
    buf.push(dt); if (buf.length < N) return;
    const ms = med(); const { scale, max, quality, cpu } = get(); buf.length = 0;
    if (now > ceilT) ceil = 9;
    const top = Math.min(max, ceil, (window.__mCal?.s || 9) * 1.25), low = quality === "low" ? 0.8 : quality === "high" ? 0.9 : 1.0;
    if (scale > max + 1e-3) { go(max, "한도"); return; }
    if (trial) {                                                              // 방금 낮춘 것이 효과가 있었나
      if (ms > 18 && ms > trial.ms * 0.95) { if (++trial.n >= 2) { const s0 = trial.s0; trial = null; hold = now + 25000; capped++; window.__mFar = Math.max(0.5, (window.__mFar || 1) * 0.8); go(s0, "해상도 탓이 아님 → 그리는 거리 줄임"); return; } }
      else trial = null;
    }
    if (ms > 17.7 && cpu > 0.7 * ms) {                                        // 폰의 계산(CPU)이 느린 것 — 해상도는 두고 그리는 거리를 줄임
      good = 0; if (now > hold) { hold = now + 6000; window.__mFar = Math.max(0.45, (window.__mFar || 1) * 0.82); window.__mLog?.(`거리 ${window.__mFar.toFixed(2)} (계산 ${cpu.toFixed(1)}ms)`); } return; }
    if (ms > 17.7) {
      good = 0; if (now < hold) return; if (++bad < 2 && ms < 26) return; bad = 0;
      if (scale > low + 0.02) { ceil = scale * 0.9; ceilT = now + ceilHold; ceilHold = Math.min(240000, ceilHold * 1.8); trial ??= { ms, s0: scale, n: 0 }; go(Math.max(low, scale * (ms > 30 ? 0.72 : 0.86)), "느림 " + ms.toFixed(1)); }
      else if (quality === "mid" && !capped) { trial = null; down(); window.__mLog?.("화질 내림 " + ms.toFixed(1)); skip = 40; }
    } else { bad = 0; if ((ms < 14.6 || Math.abs(ms - 16.67) < 0.4) && ++good >= 7 && scale < top - 0.02) { good = 0; go(Math.min(top, scale * 1.1), "넉넉 " + ms.toFixed(1)); } else if (good >= 14 || (ms < 17.7 && ++idle >= 30 && !(idle = 0))) { good = 0; if ((window.__mFar || 1) < 0.99 && now > hold && cpu < 9) window.__mFar = Math.min(1, window.__mFar * 1.15); } }
  };
};

// 잔 것을 그리는 거리: 폰이 느리면(__mFar) · 동 안이면 줄임
window.__mR = (d) => d * (window.__mFar || 1) * (window.__p?.dongIn?.isInside?.() ? 0.45 : 1);
// 안 움직이는 것들은 자리 계산을 멈춤 (세계를 다 지은 뒤 한 번)
window.__mFreeze = (scene) => { let n = 0; for (const c of scene.children) { if (!/^(모델|마을|지형|동 둘레|포장|동 겉면|차고지|에어컨|비닐하우스|바깥|바다 놀이)/.test(c.name || "")) continue; c.traverse((o) => { if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; n++; } }); } return n; };

// 가까운 것부터 그리기 (2026-12-17): three.js 는 불투명한 것을 재질 차례로 그려, 가려질 먼 건물 · 땅을 먼저 다 칠하고 방 벽으로 덮었음 (동 안에서 장면 시간의 40%).
//   지금 서 있는 플랫폼 · 동 안 → 가까운 거리 칸 → 같은 칸 안에서는 재질 차례 (재질 바꾸기도 적게)
window.__mSort = (renderer, cam) => {
  const c = new THREE.Vector3(); let fr = -1, n = 0; const key = (o) => {
    if (o.__kf === n) return o.__k; o.__kf = n; const s = o.boundingSphere !== undefined && o.boundingSphere ? o.boundingSphere : o.geometry.boundingSphere; let k = 20;
    if (s && s.radius >= 0) { c.copy(s.center).applyMatrix4(o.matrixWorld); const e = o.matrixWorld.elements, r = s.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6])), d = Math.max(0, c.distanceTo(cam.position) - r * 0.6); k = Math.floor(Math.log2(d + 2) * 2); }
    return (o.__k = (o.userData.mFirst || 0) + k); };
  renderer.setOpaqueSort((a, b) => { if (renderer.info.render.frame !== fr) { fr = renderer.info.render.frame; n++; }
    return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || key(a.object) - key(b.object) || a.material.id - b.material.id || a.z - b.z || a.id - b.id; });
};

// 안에 서 있는 플랫폼 · 동의 깊이를 먼저 (색 없이) 그려 두면, 겹겹이 놓인 벽 · 가구 중 맨 앞 것만 칠함 (동 안 12.5 → 8.5ms). 애플 GPU 는 스스로 하므로 안 함
const PRE = {}; const preMat = (side) => (PRE[side] ||= Object.assign(new THREE.MeshBasicMaterial({ colorWrite: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), { name: "깊이 먼저" }));
const noPre = /apple/i.test((() => { try { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); const r = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension("WEBGL_lose_context")?.loseContext(); return r; } catch { return ""; } })()) || /iPhone|iPad/.test(navigator.userAgent);
window.__mPre = (g, inside) => {
  if (noPre) return; const L = [];
  if (inside) g.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.mPre || o.userData.mNoPre) return; const m = o.material; if (Array.isArray(m) || m.transparent || m.alphaTest > 0 || m.alphaHash || m.visible === false || m.depthWrite === false || o.userData.kind === "door" || m.userData?.ghost) { o.userData.mNoPre = 1; return; } if (!o.children.some((c) => c.userData.mPre)) L.push(o); });
  for (const o of L) { const p = new THREE.Mesh(o.geometry, preMat(o.material.side)); p.name = "깊이 먼저"; p.renderOrder = -99; p.userData.mPre = 1; p.layers.mask = o.layers.mask; p.frustumCulled = o.frustumCulled; p.raycast = () => {}; p.matrixAutoUpdate = false; o.add(p); p.updateMatrixWorld(true); }
  if (g.userData.mPreOn !== inside) { g.userData.mPreOn = inside; g.traverse((o) => { if (o.userData.mPre) o.visible = inside; }); }
};

// 하늘 = 미리 그려 두는 여섯 면 그림 (2026-12-17): 입체 구름을 화소마다 매번 계산하던 것(한 장의 7ms)을, 면을 얇은 띠로 나눠 몇 초에 걸쳐 그려 두고 두 장을 겹쳐 넘김.
//   한 번 그린 것을 오래 쓰므로 걸음 수는 오히려 늘려 구름이 더 고움. 시간 · 날씨를 바꾸면 새로 다 그릴 때까지만 예전 방식. 별이 뜬 밤은 구름 계산이 없어 예전 그대로(별이 또렷하게)
window.__mSky = (P, q) => {
  const R = P.renderer, E = P.env, SU = E.U, NS = { low: 448, mid: 640, high: 768 }, ROWS = 16, wait = 5.5, fadeT = 1.6;
    const mk = (n) => { const rt = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, format: THREE.RGBFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.texture.internalFormat = "R11F_G11F_B10F"; return rt; };
  const n0 = NS[q] || 640, rts = [mk(n0), mk(n0)], cams = rts.map((r) => { const c = new THREE.CubeCamera(1, 10000, r); c.coordinateSystem = R.coordinateSystem; c.updateCoordinateSystem(); c.updateMatrixWorld(true); return c; });
  const sc = new THREE.Scene(), dome = new THREE.Mesh(E.sky.geometry, E.skyMat); dome.scale.setScalar(4000); dome.frustumCulled = false; sc.add(dome);
  const mat = new THREE.ShaderMaterial({ uniforms: { tA: { value: rts[0].texture }, tB: { value: rts[1].texture }, uK: { value: 0 }, uTx: { value: 2 / n0 } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position = p.xyww; }",
    fragmentShader: "uniform samplerCube tA, tB; uniform float uK; uniform float uTx; varying vec3 vDir; vec3 rd( samplerCube c, vec3 d, vec3 a, vec3 b ) { return ( textureCube( c, d + a * 0.9 + b * 0.35 ).rgb + textureCube( c, d - a * 0.35 + b * 0.9 ).rgb + textureCube( c, d - a * 0.9 - b * 0.35 ).rgb + textureCube( c, d + a * 0.35 - b * 0.9 ).rgb ) * 0.25; } void main() { vec3 d = normalize( vDir ), a = normalize( cross( d, abs( d.y ) > 0.9 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ) ) ) * uTx, b = cross( d, a ); gl_FragColor = vec4( uK <= 0.0 ? rd( tA, d, a, b ) : uK >= 1.0 ? rd( tB, d, a, b ) : mix( rd( tA, d, a, b ), rd( tB, d, a, b ), uK ), 1.0 ); }" });
  const steps = []; for (const f of [0, 1, 2, 4, 5]) for (let r = 0; r < ROWS; r++) steps.push([f, r, ROWS]); steps.push([3, 0, 1]);
  const S = { front: -1, job: null, next: 0, fade: -1, sig: "", t: 0, n: 0, fr: 0 }, off = new THREE.Vector2();
  const sig = () => { const s = E.state, d = SU.uSunDir.value; return [s.preset, s.hour?.toFixed(2), d.x.toFixed(3), d.y.toFixed(3), d.z.toFixed(3), SU.uCover.value.toFixed(2), SU.uNight.value.toFixed(2), s.clouds, SU.uSkyScale.value.toFixed(2)].join(); };
  const step = (k) => { const [f, r, n] = steps[k], J = S.job, rt = rts[J.i], w = rt.width, h = w / n; const keep = { o: SU.uOrigin.value.clone(), c: SU.uCloudOff.value.clone(), q: SU.uCloudQ.value, j: SU.uCloudJit.value, d: SU.uDesat.value };
    SU.uOrigin.value.set(0, 40, 0); SU.uCloudOff.value.copy(J.off); SU.uCloudQ.value = E.state.clouds === false ? 0 : 1.5; SU.uCloudJit.value = 0; SU.uDesat.value = 0;
    const prt = R.getRenderTarget(), pf = R.getActiveCubeFace(), ac = R.autoClear; R.autoClear = false; rt.scissorTest = true; rt.scissor.set(0, r * h, w, h); rt.viewport.set(0, 0, w, w);
    R.setRenderTarget(rt, f); R.render(sc, cams[J.i].children[f]); R.setRenderTarget(prt, pf); R.autoClear = ac;
    SU.uOrigin.value.copy(keep.o); SU.uCloudOff.value.copy(keep.c); SU.uCloudQ.value = keep.q; SU.uCloudJit.value = keep.j; SU.uDesat.value = keep.d; };
  const use = (m) => { if (E.sky.material !== m) E.sky.material = m; };
  const tick = (now) => { requestAnimationFrame(tick); if (document.hidden || window.__mSkyOff) { if (window.__mSkyOff) use(E.skyMat); return; } const t = now / 1000, dt = Math.min(0.1, t - S.t); S.t = t;
    if (SU.uNight.value > 0.6) { use(E.skyMat); S.front = -1; S.job = null; S.sig = ""; return; }
    const g = sig(); if (g !== S.sig) { S.sig = g; S.front = -1; S.job = null; S.fade = -1; S.next = t + 0.35; use(E.skyMat); return; }
    if (S.front >= 0) use(mat);
    if (S.fade >= 0) { S.fade += dt / fadeT; const k = Math.min(1, S.fade), to = 1 - S.front; mat.uniforms.uK.value = to === 1 ? k * k * (3 - 2 * k) : 1 - k * k * (3 - 2 * k); if (k >= 1) { S.front = to; S.fade = -1; S.next = t + wait; } return; }
    if (!S.job) { if (t < S.next) return; const T = SU.uTime.value; off.set(T * 7.0 + (E.state.cloudBase?.x || 0), T * 2.4 + (E.state.cloudBase?.y || 0)); S.job = { i: S.front < 0 ? 0 : 1 - S.front, k: 0, off: off.clone() }; }
    const first = S.front < 0; if (!first && (S.fr++ & 1)) return; for (let i = 0; i < (first ? 4 : 1) && S.job.k < steps.length; i++) step(S.job.k++);
    if (S.job.k >= steps.length) { S.n++; if (first) { S.front = S.job.i; mat.uniforms.uK.value = S.front; use(mat); S.next = t + wait; } else S.fade = 0; S.job = null; } };
  requestAnimationFrame(tick); window.__mSkyS = S; return S;
};

// 사이트 밖 산의 나무 자리 (위성사진 없이): 높이 · 잡음 얼룩으로 — 가까운 산부터 13m 격자
window.__mForest = (at, rect, sea, out, max = 6500) => {
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w; };
  const L = [], S = 13, R = 1000; for (let x = rect.x0 - R; x < rect.x1 + R; x += S) for (let z = rect.z0 - R; z < rect.z1 + R; z += S) {
    const jx = x + (h(x, z) - 0.5) * S * 0.8, jz = z + (h(z, x) - 0.5) * S * 0.8, d = Math.max(rect.x0 - jx, jx - rect.x1, rect.z0 - jz, jz - rect.z1); if (d < 3 || d > R) continue;
    const y = at(jx, jz); if (!(y > sea + 7) || y < -500) continue; const n = vn(jx * 0.008, jz * 0.008) * 0.65 + vn(jx * 0.03, jz * 0.03) * 0.35 + (y - 20) * 0.01; if (n < 0.46 || h(jx, jz * 1.7) > Math.min(0.97, (n - 0.4) * 3)) continue;
    L.push([d + h(jz, jx) * 160, jx, y, jz]); }
  L.sort((a, b) => a[0] - b[0]); for (const q of L.slice(0, max)) out.push([q[1], q[2], q[3]]);
};

// 햇빛 그림자 한 장 (2026-12-17): 매 장 그리는 발표의 계단식 그림자 대신, 내 둘레 ±110m 를 해 쪽에서 본 깊이를 한 장 그려 두고 25m 쯤 움직이거나 해 · 동이 바뀔 때만 다시 그림.
//   모든 빛 받는 재질이 해 빛에 곱함 (env.js 의 빛 조각 — build.py PATCH 가 __mShadowGL 을 부름). 움직이는 플랫폼은 그림자를 안 드리우고 받기만 함 (브릿지 상판 그늘)
window.__mShadowGL = (C, U) => {
  U.tMSh = { value: null }; U.uMShM = { value: new THREE.Matrix4() }; U.uMShK = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uMShP = { value: new THREE.Matrix4() }; U.uMShQ = { value: new THREE.Vector4(0, 0, 0, 0) };
  C.lights_pars_begin = `uniform highp sampler2DShadow tMSh; uniform mat4 uMShM, uMShP; uniform vec4 uMShK, uMShQ;
float mTap( vec2 uv, float z, vec2 t ) { return ( texture( tMSh, vec3( uv + vec2( t.x, 0.35 * t.y ), z ) ) + texture( tMSh, vec3( uv + vec2( -0.8 * t.x, 0.7 * t.y ), z ) ) + texture( tMSh, vec3( uv + vec2( -0.2 * t.x, -1.05 * t.y ), z ) ) ) * 0.3333; }
float mSun( vec3 wp, vec3 n ) { if ( uMShK.x <= 0.0 ) return 1.0; float s = 1.0;
  vec3 q = ( uMShM * vec4( wp + n * uMShK.z, 1.0 ) ).xyz; vec2 e2 = min( q.xy, 1.0 - q.xy ); float ed = min( e2.x, e2.y );
  if ( ed > 0.0 && q.z < 1.0 && q.z > 0.0 ) s = mix( 1.0, mTap( vec2( q.x, q.y * 0.66667 ), q.z - uMShK.w, vec2( uMShK.y, uMShK.y * 0.66667 ) ), smoothstep( 0.0, 0.05, ed ) );
  if ( uMShQ.x > 0.0 && s > 0.0 ) { vec3 r = ( uMShP * vec4( wp + n * uMShQ.z, 1.0 ) ).xyz; vec2 g2 = min( r.xy, 1.0 - r.xy );      // 타고 있는 플랫폼의 그림자 (아래 칸 — 2cm 칸)
    if ( min( g2.x, g2.y ) > 0.004 && r.z > 0.0 && r.z < 1.0 ) s *= mTap( vec2( r.x * 0.5, 0.66667 + r.y * 0.33333 ), r.z - uMShQ.w, vec2( uMShQ.y * 0.5, uMShQ.y * 0.33333 ) ); }
  return mix( 1.0, s, uMShK.x ); }\n` + C.lights_pars_begin;
  const a = "getDirectionalLightInfo( directionalLights[0], directLight );"; if (!C.lights_fragment_begin.includes(a)) console.warn("[휴대폰] 그림자: 빛 조각 자리를 못 찾음");
  C.lights_fragment_begin = C.lights_fragment_begin.replace(a, a + "\n#ifdef USE_FOG\n if ( dot( directLight.direction, geometryNormal ) > 0.0 ) directLight.color *= mSun( vFogWorld, inverseTransformDirection( geometryNormal, viewMatrix ) );\n#endif\n");
};
window.__mShadow = (P, quality) => {
  const E = P.env, U = E.U, R = P.renderer; if (!U.tMSh) return null;
  const N = { low: 1024, mid: 2048, high: 2048 }[quality] || 1024, H = { low: 70, mid: 105, high: 105 }[quality] || 70, FAR = 620, BACK = 280;
  const dt = new THREE.DepthTexture(N, N * 1.5, THREE.UnsignedShortType); dt.format = THREE.DepthFormat; dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
  const rt = new THREE.WebGLRenderTarget(N, N * 1.5, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: dt, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.OrthographicCamera(-H, H, H, -H, 1, FAR); cam.layers.set(7); const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), c = new THREE.Vector3(), d = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), S = { n: 0, ms: 0, sig: "", at: new THREE.Vector3(1e9, 0, 0), t: 0, trees: [], off: false };
  const SKIP = /^(하늘|바다|지형|바깥 지형|개울|포장|주거동|마을 세부|에어컨|깊이|나무|들풀|풀|벼|엘리베이터)/;
  const mark = () => { for (const g of P.scene.children) { const inn = /동 내부$/.test(g.name); if (SKIP.test(g.name) || g.isLight) continue; if (g.userData.mSh === g.children.length) continue; g.userData.mSh = g.children.length;
      g.traverse((o) => { if (!o.isMesh || o.isInstancedMesh && !o.castShadow || o.userData.mPre) return; const m = o.material; if (!m || Array.isArray(m) || m.transparent || m.alphaTest > 0 || m.isShaderMaterial || m.visible === false || (!inn && !o.castShadow) || o.userData.kind === "door" || o.userData.kind === "furniture") return; o.layers.enable(7); }); }
    if (!S.trees.length) P.scene.children.find((g) => g.name === "나무")?.traverse((o) => { if (o.isMesh && o.customDepthMaterial) S.trees.push(o); }); };
  const draw = () => { const t0 = performance.now(); mark(); const tx = 2 * H / N; d.copy(U.uSunDir.value).normalize(); x.set(0, 1, 0).cross(d).normalize(); y.copy(d).cross(x); c.copy(P.camera.position); c.y = Math.min(c.y, 12);
    const u = Math.round(c.dot(x) / tx) * tx - c.dot(x), v = Math.round(c.dot(y) / tx) * tx - c.dot(y); S.at.copy(P.camera.position); c.addScaledVector(x, u).addScaledVector(y, v);
    cam.position.copy(c).addScaledVector(d, BACK); cam.up.copy(y); cam.lookAt(c); cam.updateMatrixWorld(true); U.uMShM.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const sc = P.scene, ov = sc.overrideMaterial, prt = R.getRenderTarget(), ac = R.autoClear; U.tMSh.value = null; R.autoClear = true; rt.scissorTest = true; rt.viewport.set(0, 0, N, N); rt.scissor.set(0, 0, N, N); R.setRenderTarget(rt); sc.overrideMaterial = mat; R.render(sc, cam); sc.overrideMaterial = ov;
    if (S.trees.length) { R.autoClear = false; const keep = S.trees.map((o) => [o.material, o.layers.mask]); for (const o of S.trees) { o.material = o.customDepthMaterial; o.layers.set(8); } cam.layers.set(8); R.render(sc, cam); cam.layers.set(7); S.trees.forEach((o, i) => { o.material = keep[i][0]; o.layers.mask = keep[i][1]; }); }
    R.setRenderTarget(prt); R.autoClear = ac; U.tMSh.value = dt; U.uMShK.value.set(0, 1.3 / N, tx * 1.5, 0.35 / FAR); S.n++; S.ms = performance.now() - t0; };
  // 플랫폼 제 그림자: 플랫폼에 붙은 좌표로 한 번 그려 두고, 해 쪽으로 본 각이 0.6° 넘게 달라졌을 때(굽은 길)만 다시 (초당 20번까지)
  const PN = N / 2, HP = 9.5, pc = new THREE.OrthographicCamera(-HP, HP, HP, -HP, 1, 400); pc.layers.set(9); const inv = new THREE.Matrix4(), loc = new THREE.Matrix4(), ctr = new THREE.Vector3(), bx = new THREE.Box3(), ld = new THREE.Vector3(9, 9, 9), l1 = new THREE.Vector3(), l2 = new THREE.Vector3(), qt = new THREE.Quaternion();
  S.pn = 0; let ph = null, pSig = "", pT = 0;
  const plat = (now, on) => { const g = P.scene.children.find((o) => o.name === "주거동" && o.children.length > 2) || null; if (!on || !g || !g.visible) { U.uMShQ.value.x = 0; return; }
    inv.copy(g.matrixWorld).invert(); l1.copy(U.uSunDir.value).normalize(); l2.copy(l1).applyQuaternion(g.getWorldQuaternion(qt).invert()); const sg = g.uuid + g.children.length;
    if ((sg !== pSig || l2.distanceToSquared(ld) > 1.1e-4) && now - pT > 48) { if (sg !== pSig) { pSig = sg; bx.makeEmpty(); g.traverse((o) => { if (!o.isMesh || o.userData.mPre) return; const m = o.material, n = (o.geometry.index?.count || o.geometry.attributes.position?.count || 0) / 3; if (Array.isArray(m) || m.transparent || !o.castShadow || n < 150) return; o.layers.enable(9); o.geometry.boundingBox || o.geometry.computeBoundingBox(); bx.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }); if (bx.isEmpty()) return; bx.getCenter(ctr); ctr.applyMatrix4(inv); }
      ld.copy(l2); pT = now; const w = ctr.clone().applyMatrix4(g.matrixWorld); pc.position.copy(w).addScaledVector(l1, 30); x.set(0, 1, 0).cross(l1).normalize(); pc.up.copy(l1).cross(x); pc.lookAt(w); pc.updateMatrixWorld(true); loc.copy(bias).multiply(pc.projectionMatrix).multiply(pc.matrixWorldInverse).multiply(g.matrixWorld);
      const sc = P.scene, ov = sc.overrideMaterial, prt = R.getRenderTarget(), ac = R.autoClear, tx = U.tMSh.value; U.tMSh.value = null; R.autoClear = true; rt.scissorTest = true; rt.viewport.set(0, N, PN, PN); rt.scissor.set(0, N, PN, PN); R.setRenderTarget(rt); sc.overrideMaterial = mat; R.render(sc, pc); sc.overrideMaterial = ov; R.setRenderTarget(prt); R.autoClear = ac; U.tMSh.value = tx; S.pn++; }
    U.uMShP.value.copy(loc).multiply(inv); U.uMShQ.value.set(pSig ? 1 : 0, 1.3 / PN, 2 * HP / PN * 1.4, 0.05 / 400); };
  let k = 0; const tick = (now) => { requestAnimationFrame(tick); if (document.hidden) return; const t = now / 1000, dd = Math.min(0.1, t - S.t); S.t = t; const sd = U.uSunDir.value, I = P.dongIn, act = I?.active?.() || "", D = act && I.cache?.get(act);
    const want = S.off || U.uNight.value > 0.6 || sd.y < 0.06 ? 0 : 0.96 * (1 - THREE.MathUtils.smoothstep(U.uCover.value, 0.45, 0.8));
    if (want > 0 && now - (S.last || 0) > 400) { const sig = [sd.x.toFixed(2), sd.y.toFixed(2), sd.z.toFixed(2), D?.on ? act : "", P.scene.children.length].join(), dx = P.camera.position.x - S.at.x, dz = P.camera.position.z - S.at.z; if (sig !== S.sig || dx * dx + dz * dz > (H * 0.24) ** 2) { S.sig = sig; S.last = now; draw(); } }
    k += (want - k) * Math.min(1, dd * 3); U.uMShK.value.x = S.n ? k : 0; plat(now, S.n && k > 0.01 && !S.noP); };
  requestAnimationFrame(tick); window.__mShS = S; return S;
};

// 시작 전에 이 폰의 속도를 잼 (2026-12-17 사용자: 선명하게여도 렉이 없어야): 불러오기 화면 뒤에서 두 크기로 몇 장 그려 (고정값 a + 화소값 b) → 초당 60장이 되는 가장 큰 크기로 시작
window.__mCalib = async ({ renderer, post, water, scene, camera, env, path, stops, w, h, cap, quality }) => {
  const gl = renderer.getContext(), px = new Uint8Array(4), keep = camera.clone(), T0 = performance.now(), v = new THREE.Vector3(), wait = () => new Promise((r) => setTimeout(r, 0));
  const one = (s) => { post.setSize(w * s, h * s); const t = performance.now(); water.renderReflection(scene, camera, w * s, h * s); post.render(scene, camera, 0); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
  const avg = async (s) => { one(s); let m = []; for (let i = 0; i < 4; i++) { m.push(one(s)); if (i & 1) await wait(); } m.sort((p, q) => p - q); return (m[0] + m[1] + m[2]) / 3; };
  const R = []; try { for (const sp of [stops[0], stops[5], stops[1]]) { if (!sp || performance.now() - T0 > 5000) break; const p = path.at(sp.s), q = path.at(sp.s + 30); camera.position.set(p.x + 4, p.y - 5, p.z + 4); camera.fov = 64; camera.near = 0.3; camera.updateProjectionMatrix(); camera.lookAt(v.set(q.x, q.y - 5, q.z)); camera.updateMatrixWorld(); env.follow(v, 60);
    const s1 = 0.7, s2 = 1.4, t1 = await avg(s1), t2 = await avg(s2), b = Math.max(0.15, (t2 - t1) / (s2 * s2 - s1 * s1)), a = Math.max(0.5, t1 - b * s1 * s1); R.push([a, b]); } } catch (e) { console.warn("[휴대폰] 속도 재기", e); }
  camera.copy(keep); camera.updateProjectionMatrix(); if (!R.length) return null;
  const want = 22,   /* (한 장씩 끝까지 기다려 재면 실제보다 약 1.5배 길게 나옴 — 내장 그래픽에서 실제 18ms 가 28ms) */
     ss = R.map(([a, b]) => Math.sqrt(Math.max(0.2, (want - a) / b))).sort((x, y) => x - y), s = Math.max(quality === "low" ? 0.8 : 0.95, Math.min(cap, ss[ss.length >> 1]));
  if (Math.max(...R.map((r) => r[0])) > 15) window.__mFar = 0.75;                                              // 화소와 상관없이 느린 폰 → 그리는 거리부터 줄임
  window.__mCal = { s: +s.toFixed(3), R: R.map((r) => r.map((x) => +x.toFixed(1))), ms: Math.round(performance.now() - T0), far: window.__mFar || 1 }; console.log("[휴대폰] 속도", JSON.stringify(window.__mCal)); return s;
};
// 바다 반사: 동 · 브릿지를 가장 가벼운 모양으로 (일렁이는 물이라 안 보임)
window.__mReflLite = (P) => { const W = P.water, f = W.renderReflection; W.renderReflection = (...a) => { const L = window.__lod?.list || [], k = L.map((q) => q.m.geometry); for (const q of L) { const g = q.lod2 || q.lod; if (g) q.m.geometry = g; } try { f(...a); } finally { L.forEach((q, i) => { q.m.geometry = k[i]; }); } }; };
// 둘레에 논 · 땅이 없으면 벼 · 풀을 안 그림 (늘 13만 삼각형을 그리고 있었음)
window.__mNear = (field, cam, sea) => { const S = window.__mNearS ||= { n: 0, rice: true, grass: true }; if (S.n++ % 12) return S; const x = cam.position.x, y = cam.position.y, z = cam.position.z, up = y - (field.at(x, z) ?? -100); let r = false, g = false;
  if (up < 19) for (let i = -3; i <= 3 && !r; i++) for (let j = -3; j <= 3; j++) if (field.fieldAt(x + i * 6, z + j * 6) > 0.3) { r = true; break; }
  if (up < 60) for (let i = -3; i <= 3 && !g; i++) for (let j = -3; j <= 3; j++) { const h = field.at(x + i * 13, z + j * 13); if (h != null && h > sea + 1.5) { g = true; break; } }
  S.rice = r; S.grass = g; return S; };
// 한 덩어리로 합쳐진 잔 부재(실제 건물 창틀)를 90m 칸으로 나눔 → 화면 밖 · 먼 칸은 안 그림
window.__mSplit = (mesh, cell = 90) => { const g = mesh.geometry, pos = g.attributes.position; if (g.index || pos.count < 9000) return [mesh]; const by = new Map(), A = pos.array, n = pos.count / 3;
  for (let t = 0; t < n; t++) { const k = Math.floor(A[t * 9] / cell) + "," + Math.floor(A[t * 9 + 2] / cell); (by.get(k) || by.set(k, []).get(k)).push(t); }
  const out = []; for (const L of by.values()) { const q = new THREE.BufferGeometry(); for (const [nm, at] of Object.entries(g.attributes)) { const s = at.itemSize * 3, B = new at.array.constructor(L.length * s); L.forEach((t, i) => B.set(at.array.subarray(t * s, t * s + s), i * s)); q.setAttribute(nm, new THREE.BufferAttribute(B, at.itemSize, at.normalized)); } q.computeBoundingSphere(); const m = new THREE.Mesh(q, mesh.material); m.name = mesh.name; m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.layers.mask = mesh.layers.mask; m.matrixAutoUpdate = false; mesh.add(m); out.push(m); }
  mesh.geometry = new THREE.BufferGeometry(); mesh.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3)); mesh.geometry.boundingSphere = new THREE.Sphere(); g.dispose(); return out; };

// three 의 compileAsync 는 기다리는 동안 버려진 재질이 있으면 오류를 내고 영영 안 끝남 (모드를 빨리 오갈 때) → 버려진 것은 된 것으로 봄
window.__mCompileSafe = (R) => { R.compileAsync = (scene, camera, target = null) => { const left = new Set(R.compile(scene, camera, target)); return new Promise((res) => { const f = () => { for (const m of left) { let ok = true; try { const p = R.properties.get(m).currentProgram; ok = !p || p.isReady(); } catch { /* */ } if (ok) left.delete(m); } if (left.size) setTimeout(f, 10); else res(scene); }; setTimeout(f, 10); }); }; };
