// 플랫폼 고르기의 3D 미리보기 (2026-12-15 사용자: 평면만 보이는데 3D 도) — 고른 모양 d/plat/p<n>.json 을 작은 화면에.
// 세계(env.js)가 three 의 빛 셰이더 조각을 바꿔 놓으므로 제 ShaderMaterial 만 씀. 해 그림자 1장 + 하늘 16방향 깊이(4 × 4 한 장)로 구석 그늘.
import * as THREE from "three";

const YAW = -.62, PIT = .27;      // 처음 = 평면과 같은 쪽(왼쪽 = 거실 끝 · 앞 = 현관 쪽)에서 비스듬히
const N = 4, SKY = 16, SUN = new THREE.Vector3(-0.55, 0.78, 0.62).normalize(), BG = new THREE.Color().setRGB(.955, .95, .935, THREE.LinearSRGBColorSpace);
const VS = `attribute vec4 col; varying vec3 vP, vN; varying vec4 vC;
void main(){ vP = position; vN = normal; vC = col; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `precision highp float; precision highp sampler2D;
varying vec3 vP, vN; varying vec4 vC; uniform sampler2D uSun, uSky; uniform mat4 uSunM, uSkyM[${SKY}]; uniform vec3 uSkyD[${SKY}], uL, uBg; uniform float uFloor, uR;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float sun(vec3 p){ vec3 q = (uSunM * vec4(p, 1.0)).xyz * .5 + .5; float s = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += step(q.z - .0012, textureLod(uSun, q.xy + vec2(x, y) * .0007, 0.).r); return s / 9.; }
float sky(vec3 p, vec3 n, float k){ float a = 0., w = 0.; for (int i = 0; i < ${SKY}; i++) { float d = dot(n, uSkyD[i]); if (d <= .02) continue; vec3 q = (uSkyM[i] * vec4(p, 1.0)).xyz * .5 + .5;
  vec2 t = (vec2(mod(float(i), ${N}.), floor(float(i) / ${N}.)) + clamp(q.xy, .003, .997)) / ${N}.; d = pow(d, k); a += d * smoothstep(-.012, -.003, textureLod(uSky, t, 0.).r - q.z); w += d; } return w > 0. ? a / w : 1.; }
void main(){
  vec3 V = normalize(cameraPosition - vP), f = normalize(cross(dFdx(vP), dFdy(vP))), n = normalize(vN); if (dot(f, V) < 0.) f = -f; if (dot(n, f) < 0.) n = -n; if (dot(n, f) < .82) n = f;
  if (uFloor > .5) { vec3 p = vP + vec3(0., .02, 0.); float k = mix(.60, 1., sky(p, vec3(0., 1., 0.), 4.)) * mix(.84, 1., sun(p)); gl_FragColor = vec4(uBg * mix(1., k, 1. - smoothstep(.22, .42, length(vP.xz) / uR)), 1.); return; }
  if (vC.a < .9) { float fr = pow(1. - max(dot(n, V), 0.), 4.); vec3 r = reflect(-V, n); vec3 e = mix(vec3(.62, .66, .68), vec3(.82, .9, .96), smoothstep(-.2, .7, r.y)); float g = pow(max(dot(r, uL), 0.), 220.);
    gl_FragColor = vec4(mix(vec3(.34, .46, .52), e, .25 + .75 * fr) + g, .24 + .6 * fr + g); return; }
  vec3 p = vP + f * .035, c = lin(vC.rgb); float d = max(dot(n, uL), 0.), s = d > 0. ? sun(p) : 0., a = sky(p, n, 1.), h = n.y * .5 + .5;
  vec3 L = vec3(1.18, 1.08, .94) * d * s + mix(vec3(.34, .31, .28), vec3(.62, .68, .76), h) * mix(.30, 1., a);
  vec3 o = c * L; o = o / (1. + max(max(o.r, o.g), o.b) * .16); gl_FragColor = vec4(pow(o * 1.12, vec3(1. / 2.2)), 1.); }`;
const DV = "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", DF = "void main(){ gl_FragColor = vec4(1.0); }";

function geoOf(list) {                                                        // Rhino (x, y, z) → 화면 (x, z, −y) — colOf 와 같음
  let nv = 0, nf = 0; for (const m of list) { nv += m.v.length / 3; nf += m.f.length; }
  const P = new Float32Array(nv * 3), C = new Uint8Array(nv * 4), F = new Uint32Array(nf); let a = 0, b = 0;
  for (const m of list) {
    const c = m.color || [220, 220, 216, 255], n = m.v.length / 3;
    for (let i = 0; i < n; i++) { const o = a + i; P[o * 3] = m.v[i * 3]; P[o * 3 + 1] = m.v[i * 3 + 2]; P[o * 3 + 2] = -m.v[i * 3 + 1]; C[o * 4] = c[0]; C[o * 4 + 1] = c[1]; C[o * 4 + 2] = c[2]; C[o * 4 + 3] = c[3] ?? 255; }
    for (const f of m.f) F[b++] = f + a; a += n;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("col", new THREE.BufferAttribute(C, 4, true));
  g.setIndex(new THREE.BufferAttribute(F, 1)); g.computeVertexNormals(); g.computeBoundingBox(); return g;
}

export function createPlatView(host) {
  const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" }), el = R.domElement; host.append(el);
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setClearColor(BG, 1); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 1, 200), dep = new THREE.ShaderMaterial({ vertexShader: DV, fragmentShader: DF, side: THREE.DoubleSide });
  const depthRT = (s) => { const t = new THREE.WebGLRenderTarget(s, s, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.depthTexture = new THREE.DepthTexture(s, s, THREE.UnsignedIntType); return t; };
  const sunT = depthRT(1536), skyT = depthRT(2048), skyD = [];
  for (let i = 0; i < SKY; i++) { const y = 1 - (i + .5) / SKY * .94, r = Math.sqrt(1 - y * y), t = i * 2.39996 + .4; skyD.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r)); }
  const U = { uSun: { value: sunT.depthTexture }, uSky: { value: skyT.depthTexture }, uSunM: { value: new THREE.Matrix4() }, uSkyM: { value: skyD.map(() => new THREE.Matrix4()) }, uSkyD: { value: skyD }, uL: { value: SUN }, uBg: { value: BG }, uR: { value: 30 } };
  const mk = (o, fl = 0) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...U, uFloor: { value: fl } }, side: THREE.DoubleSide, ...o });
  const mS = mk({}), mG = mk({ transparent: true, depthWrite: false }), mF = mk({}, 1);
  const fg = new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2); fg.setAttribute("col", new THREE.BufferAttribute(new Float32Array(fg.attributes.position.count * 4).fill(1), 4));
  const floor = new THREE.Mesh(fg, mF); floor.visible = false; scene.add(floor);
  const ctr = new THREE.Vector3(), box = new THREE.Box3(), tmp = new THREE.Vector3(), tgt = new THREE.Vector3(); let solid = null, glass = null, rad = 9, yaw = YAW, pitch = PIT, zoom = 1, dirty = true, dead = false, auto = !matchMedia("(prefers-reduced-motion: reduce)").matches, last = 0;

  const lightCam = (d) => { const c = new THREE.OrthographicCamera(-rad, rad, rad, -rad, 1, rad * 4); c.up.set(Math.abs(d.y) > .95 ? 1 : 0, Math.abs(d.y) > .95 ? 0 : 1, 0); c.position.copy(ctr).addScaledVector(d, rad * 2); c.lookAt(ctr); c.updateMatrixWorld(); return c; };
  const bake = () => {                                                         // 모양이 바뀔 때 한 번만
    const vis = glass?.visible; if (glass) glass.visible = false; floor.visible = false; scene.overrideMaterial = dep;
    let c = lightCam(SUN); U.uSunM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); R.setRenderTarget(sunT); R.clear(); R.render(scene, c);
    R.setRenderTarget(skyT); R.clear(); const q = 2048 / N; skyT.scissorTest = true;
    skyD.forEach((d, i) => { c = lightCam(d); U.uSkyM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); const x = (i % N) * q, y = Math.floor(i / N) * q; skyT.viewport.set(x, y, q, q); skyT.scissor.set(x, y, q, q); R.setRenderTarget(skyT); R.render(scene, c); });
    R.setRenderTarget(null); scene.overrideMaterial = null; if (glass) glass.visible = vis; floor.visible = true;
  };
  const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; dirty = true; };
  const ro = new ResizeObserver(size); ro.observe(host);
  const frame = (now) => {
    if (dead) return; requestAnimationFrame(frame); if (!solid || document.hidden || now - last < 30) return;
    const dt = Math.min(.1, (now - last) / 1000); last = now; if (auto && !pts.size) { yaw += dt * .22; dirty = true; } if (!dirty) return; dirty = false;
    const t = Math.tan(cam.fov * Math.PI / 360), s = box.getSize(tmp), half = Math.hypot(s.x, s.z) / 2, sy = s.y, cp = Math.cos(pitch), sp = Math.sin(pitch);
    const d = (Math.max(half / (t * cam.aspect), (sy / 2 * cp + half * Math.abs(sp)) / t) + half * .5) / zoom, k = Math.min(1, Math.max(0, zoom - 1)), room = Math.min(0, box.min.y + 2.1 - ctr.y);
    tgt.copy(ctr); tgt.y += room * k * k * (3 - 2 * k);                         // 키우면 기둥이 아니라 방 쪽으로 다가감
    cam.position.set(tgt.x + Math.sin(yaw) * cp * d, tgt.y + sp * d, tgt.z + Math.cos(yaw) * cp * d); cam.lookAt(tgt); cam.updateProjectionMatrix();
    floor.visible = cam.position.y > box.min.y + .3; R.clear(); R.render(scene, cam);
  };
  // 한 손가락 = 돌리기 · 두 손가락 / 휠 = 크기
  const pts = new Map(); let pin = 0;
  el.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); try { el.setPointerCapture(e.pointerId); } catch { /* */ } auto = false; pin = 0; });
  el.addEventListener("pointermove", (e) => { const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { yaw -= (e.clientX - p[0]) * .008; pitch = Math.min(1.45, Math.max(-.35, pitch + (e.clientY - p[1]) * .006)); }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pin) zoom = Math.min(3.2, Math.max(.8, zoom * l / pin)); pin = l; } dirty = true; });
  const up = (e) => { pts.delete(e.pointerId); pin = 0; }; for (const k of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(k, up);
  el.addEventListener("wheel", (e) => { e.preventDefault(); auto = false; zoom = Math.min(3.2, Math.max(.8, zoom * Math.exp(-e.deltaY * .0012))); dirty = true; }, { passive: false });
  const drop = () => { for (const m of [solid, glass]) if (m) { scene.remove(m); m.geometry.dispose(); } solid = glass = null; };
  requestAnimationFrame(frame);
  return { el,
    set(mesh) {
      drop(); const op = mesh.filter((m) => (m.color?.[3] ?? 255) >= 230), tr = mesh.filter((m) => (m.color?.[3] ?? 255) < 230);
      solid = new THREE.Mesh(geoOf(op), mS); scene.add(solid); box.copy(solid.geometry.boundingBox); if (tr.length) { glass = new THREE.Mesh(geoOf(tr), mG); glass.renderOrder = 2; scene.add(glass); box.union(glass.geometry.boundingBox); }
      box.getCenter(ctr); rad = box.getSize(tmp).length() / 2 + .3; fg.translate(0, box.min.y - .05 - fg.attributes.position.getY(0), 0); fg.boundingSphere = null; zoom = 1; size(); bake(); dirty = true;
    },
    clear() { drop(); floor.visible = false; R.setRenderTarget(null); R.clear(); },
    dispose() { if (dead) return; dead = true; ro.disconnect(); drop(); fg.dispose(); for (const x of [mS, mG, mF, dep, sunT, skyT]) x.dispose(); sunT.depthTexture.dispose(); skyT.depthTexture.dispose(); R.dispose(); R.forceContextLoss(); el.remove(); },
    state: () => ({ yaw, pitch, zoom, calls: R.info.render.calls, tris: R.info.render.triangles }) };
}
