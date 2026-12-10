// 발표 화면 — 날씨: 맑음 · 구름 · 흐림 · 비 (+ 비 줄기 입자).
// 흐림 · 비 = 구름 양 ↑ · 햇빛 약하게 · 안개 짙게 · 하늘빛 잿빛, 비 = 카메라 둘레 원기둥 안에서 떨어지는 가는 줄 (꼭짓점 셰이더에서 시간으로 움직임 — CPU 일 없음).
import * as THREE from "three";
import { U } from "./env.js";

export const WEATHER = {
  clear: { name: "맑음", cover: null, sun: 1.0, fog: 1.0, rain: 0 },
  cloudy: { name: "구름", cover: 0.68, sun: 0.85, fog: 1.4, rain: 0 },
  overcast: { name: "흐림", cover: 0.92, sun: 0.35, fog: 2.6, rain: 0 },
  rain: { name: "비", cover: 0.97, sun: 0.22, fog: 3.6, rain: 1 },
  storm: { name: "뇌우", cover: 1.0, sun: 0.15, fog: 4.4, rain: 1.5, lightning: true },
};

// 번개 · 천둥 (뇌우): 6 ~ 16초마다 0.4초 안에 2 ~ 3번 깜빡임(post.opts.flash) → 거리만큼 늦게(1 ~ 4초) 천둥 — 소리는 Web Audio 잡음을 낮은음 필터로 (녹음 파일 없음)
export function createLightning({ post, sound }) {
  let next = 4, pulses = [], thunderAt = -1, thunderK = 0, t = 0;
  function update(dt, on) {
    t += dt;
    if (!on) { post.opts.flash = 0; pulses = []; next = Math.min(next, 3); return; }
    next -= dt;
    if (next < 0) {
      next = 6 + Math.random() * 10;
      const n = 2 + Math.floor(Math.random() * 2), k = 0.5 + Math.random() * 0.8;
      pulses = Array.from({ length: n }, (_, i) => ({ at: t + i * (0.07 + Math.random() * 0.12), k: k * (i === 0 ? 1 : 0.5 + Math.random() * 0.6) }));
      const dist = Math.random(); thunderAt = t + 1 + dist * 3; thunderK = 0.35 + (1 - dist) * 0.5;
    }
    let f = 0; for (const p of pulses) { const a = t - p.at; if (a >= 0 && a < 0.16) f = Math.max(f, p.k * (1 - a / 0.16)); }
    post.opts.flash = f;
    if (thunderAt > 0 && t >= thunderAt) { thunderAt = -1; sound?.thunder?.(thunderK); }
  }
  return { update };
}

export function createRain(scene, count = 9000, R = 38, H = 26) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R; off.set([Math.cos(a) * r, Math.random() * H, Math.sin(a) * r, Math.random()], i * 4); }
  g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uCam: { value: new THREE.Vector3() }, uH: { value: H }, uR: { value: R }, uAmt: { value: 0 }, uWind: { value: new THREE.Vector2(1.5, -0.8) } },
    vertexShader: /* glsl */`attribute vec4 aOff; uniform vec3 uCam; uniform float uH, uR, uTime, uAmt; uniform vec2 uWind; varying float vA; varying float vY;
      void main() {
        float speed = 9.0 + aOff.w * 3.0;
        vec3 base = vec3( aOff.x, mod( aOff.y - uTime * speed, uH ) - uH * 0.35, aOff.z );
        // 카메라 둘레에 감아 둠 (카메라가 움직여도 비가 끊기지 않게)
        vec2 rel = mod( base.xz - uCam.xz + uR, 2.0 * uR ) - uR;
        vec3 w = vec3( uCam.x + rel.x, uCam.y + base.y, uCam.z + rel.y );
        vec3 dir = normalize( vec3( uWind.x * 0.08, -1.0, uWind.y * 0.08 ) );
        vec3 toCam = normalize( cameraPosition - w );
        vec3 side = normalize( cross( dir, toCam ) );
        float len = 0.55 + aOff.w * 0.3;
        w += side * position.x * 0.012 - dir * position.y * len;
        vA = step( aOff.w, uAmt ) * ( 1.0 - smoothstep( uR * 0.5, uR, length( rel ) ) ); vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
      }`,
    fragmentShader: /* glsl */`uniform vec3 uFogColor; varying float vA; varying float vY;
      void main() { if ( vA < 0.01 ) discard; gl_FragColor = vec4( uFogColor * 1.4 + 0.08, vA * 0.28 * sin( vY * 3.14159 ) ); }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.visible = false; mesh.name = "비";
  scene.add(mesh);
  return {
    mesh,
    set(a) { mat.uniforms.uAmt.value = a; mesh.visible = a > 0.001; },
    update(camera) { if (mesh.visible) mat.uniforms.uCam.value.copy(camera.position); },
  };
}
