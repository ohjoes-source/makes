// 휴대폰판 — 선명하게 · 안 끊기게 (2026-12-16).
//   ① 그림판을 폰 화면 화소(최대 2배)로: 세계는 작은 크기로 그리고(가장 무거움) 마지막에 모서리를 살려 키움. 예전엔 그림판이 CSS 크기(844 × 390)라 무엇을 골라도 흐렸음.
//      키우기 = Catmull-Rom (다섯 번 읽기) + 이웃 밝기로 세기를 정하는 선명하게 + 이웃 범위 안으로 자르기(테두리 번짐 없음).
//   ② 해상도 스스로 맞추기: 한 장에 걸린 시간의 가운데값으로 — 느리면 바로 낮추고, 넉넉하면 천천히 올림. 올렸다가 느려진 크기는 기억해 한동안 다시 안 감.
//      해상도를 낮춰도 빨라지지 않으면(절전 모드 30프레임 · CPU 가 느린 때) 해상도는 되돌리고 대신 그리는 거리를 줄임 (window.__mFar).
import * as THREE from "three";

const CSS_PX = { low: 1.5, mid: 2, high: 2.5 };
window.__mDpr = (q) => Math.min(window.devicePixelRatio || 1, CSS_PX[q] || 2);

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

// main.js adapt 대신 (build.py PATCH): get() → { scale, max, quality }, set(scale), down() = 화질 한 단계 내림
window.__mAdaptMake = ({ get, set, down }) => {
  const N = 40, buf = []; let last = 0, skip = 20, good = 0, bad = 0, ceil = 9, ceilT = 0, ceilHold = 30000, trial = null, hold = 0, capped = 0;
  const med = () => { const a = buf.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
  const go = (s, why) => { set(s); skip = 24; buf.length = 0; window.__mLog?.(`해상도 ${s.toFixed(2)} ${why}`); };
  window.__mAdapt = { get state() { return { ceil: +ceil.toFixed(2), capped, far: window.__mFar || 1, ms: buf.length ? +med().toFixed(1) : 0 }; } };
  let t0 = 0;
  return (now) => {
    if (!document.body.classList.contains("mready")) { last = now; return; }                                     // 세계를 짓는 동안 · 막 들어온 4초는 안 셈 (준비 작업으로 잠깐 느린 것)
    t0 ||= now; if (now - t0 < 4000) { last = now; return; }
    const dt = now - last; last = now; if (dt > 400 || dt <= 0) { skip = Math.max(skip, 10); return; }       // (멈칫 · 화면 숨김은 안 셈)
    if (skip > 0) { skip--; return; }
    buf.push(dt); if (buf.length < N) return;
    const ms = med(); const { scale, max, quality, cpu } = get(); buf.length = 0;
    if (now > ceilT) ceil = 9;
    const top = Math.min(max, ceil), low = quality === "low" ? 0.8 : 1.0;
    if (scale > max + 1e-3) { go(max, "한도"); return; }
    if (trial) {                                                              // 방금 낮춘 것이 효과가 있었나
      if (ms > 19 && ms > trial.ms * 0.93) { if (++trial.n >= 2) { const s0 = trial.s0; trial = null; hold = now + 25000; capped++; window.__mFar = Math.max(0.5, (window.__mFar || 1) * 0.8); go(s0, "해상도 탓이 아님 → 그리는 거리 줄임"); return; } }
      else trial = null;
    }
    if (ms > 19.5 && cpu > 0.7 * ms) {                                        // 폰의 계산(CPU)이 느린 것 — 해상도는 두고 그리는 거리를 줄임
      good = 0; if (now > hold) { hold = now + 6000; window.__mFar = Math.max(0.45, (window.__mFar || 1) * 0.82); window.__mLog?.(`거리 ${window.__mFar.toFixed(2)} (계산 ${cpu.toFixed(1)}ms)`); } return; }
    if (ms > 19.5) {
      good = 0; if (now < hold) return; if (++bad < 2 && ms < 26) return; bad = 0;
      if (scale > low + 0.02) { ceil = scale * 0.97; ceilT = now + ceilHold; ceilHold = Math.min(240000, ceilHold * 1.8); trial ??= { ms, s0: scale, n: 0 }; go(Math.max(low, scale * (ms > 30 ? 0.72 : 0.86)), "느림 " + ms.toFixed(1)); }
      else if (quality !== "low" && !capped) { down(); skip = 60; }
    } else { bad = 0; if (++good >= 7 && scale < top - 0.02) { good = 0; go(Math.min(top, scale * 1.1), "넉넉 " + ms.toFixed(1)); } }
  };
};

// 잔 것을 그리는 거리: 폰이 느리면(__mFar) · 동 안이면 줄임
window.__mR = (d) => d * (window.__mFar || 1) * (window.__p?.dongIn?.isInside?.() ? 0.45 : 1);
// 안 움직이는 것들은 자리 계산을 멈춤 (세계를 다 지은 뒤 한 번)
window.__mFreeze = (scene) => { let n = 0; for (const c of scene.children) { if (!/^(모델|마을|지형|동 둘레|포장|동 겉면|차고지|에어컨|비닐하우스|바깥|바다 놀이)/.test(c.name || "")) continue; c.traverse((o) => { if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; n++; } }); } return n; };
