// 새 3D 설명 애니메이션 (2026-12-06 사용자: 기존 씬을 쓰지 말고 새로 — 플랫폼 평면 → 코어를 따라 브릿지로 → 브릿지 단면 → 상가 이용 → 다시 코어로 플랫폼에)
//   발표 세계와 따로: 제 렌더러 · 제 장면 (빈 배경에 플랫폼 하나 + 브릿지 한 토막 40m). 치수는 실제 모델대로 (link_bridge/compact.py · house.json):
//   틈 2.5 · 레일 받침 1.25 ~ 2.85 × 0.9 · 걷는 면 +2.4 · 시장 6.35 ~ 10.0 · 지붕 5.7 ~ 6.0 / 플랫폼 7.1 × 13.7 × 4.2 (날개 밑 −8.4 ~ −4.2) · 코어 2.0 × 3.25 (−7.5 ~ +1.5) · 머리칸 +3.7.
//   좌표: x = 가는 방향 · y = 위 (상판 밑면 0) · z = 폭 (+ = 시장 쪽). 단면 = 브릿지 앞 절반(x > 0)을 밀어 치우고 뒤 절반의 끝 면을 봄 (자르는 면을 안 씀).
import * as THREE from "three";
const cl = (x) => Math.max(0, Math.min(1, x)), seg = (t, a, b) => cl((t - a) / (b - a));
const io = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2), eo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)), ein = (k) => k * k * k;
const C = { bg: 0xf3f3f2, conc: 0xd4d5d6, conc2: 0xb4b6b9, red: 0xc8202f, wood: 0xe7d6b8, floor: 0xd9c49a, white: 0xf7f7f5, glass: 0xbfd9e6, ink: 0x23262b, sea: 0xdbe5e9, cut: 0x3a3d43,
  stalls: [0xe9c9a0, 0xc9d8c2, 0xe6bfb4, 0xcfd6e2, 0xeedb93, 0xd9c7e0] };
const PX = -8.5, RAIL = 0.9;                                                    // 플랫폼이 서는 자리 (대차 가운데) · 레일 윗면

export function mount3D(host, opt = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement; cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; host.append(cv);
  const lab = document.createElement("div"); lab.style.cssText = "position:absolute;inset:0;pointer-events:none;font:700 clamp(13px,1.1vw,19px)/1.2 'Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#c8202f"; host.append(lab);
  const scene = new THREE.Scene(); renderer.setClearColor(C.bg, 1);   // (scene.background 를 주면 render 마다 지워져 바다 · 그림자 패스가 사라짐)
  
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 600);
  // 재질 = 제 셰이더 (three 의 빛 · 안개 조각은 발표 세계가 통째로 바꿔 놓아(CSM · 높이 안개) 여기서 쓰면 어둡게 나옴): 면 방향으로 세 단 밝기 — 셀 그림처럼
  const SUN = new THREE.Vector3(0.42, 0.78, -0.46).normalize();
  const VS = "varying vec3 vN; void main() { vN = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }";
  const FS = "uniform vec3 uColor, uSun; uniform float uOpacity; varying vec3 vN; void main() { vec3 n = normalize( vN ); if ( ! gl_FrontFacing ) n = -n; float d = dot( n, uSun ); float b = d > 0.45 ? 1.0 : d > -0.15 ? 0.87 : 0.74; gl_FragColor = vec4( uColor * b, uOpacity ); }";

  // ── 만들기 도우미: 묶음마다 제 재질 (묶음째 흐려지게) ──
  function Group(name) { const g = new THREE.Group(); g.name = name; g.userData.mats = new Map(); g.userData.line = new THREE.LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.55, fog: false }); scene.add(g); return g; }
  function mat(g, color, o = 1) { const k = color + "|" + o; let m = g.userData.mats.get(k); if (!m) { m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Vector3((color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255) }, uSun: { value: SUN }, uOpacity: { value: o } } }); m.userData.o = o; g.userData.mats.set(k, m); } return m; }
  function fade(g, k) { for (const m of g.userData.mats.values()) { const op = m.userData.o * k; m.uniforms.uOpacity.value = op; m.depthWrite = op > 0.6; } g.userData.line.opacity = 0.55 * k; g.visible = k > 0.004; g.userData.k = k; }
  function box(g, x0, x1, y0, y1, z0, z1, color, o = 1, p = g) {
    const geo = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), m = new THREE.Mesh(geo, mat(g, color, o));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = o > 0.6; m.receiveShadow = true; p.add(m);
    if (o < 0.6) m.layers.set(3); const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), g.userData.line); e.position.copy(m.position); e.layers.set(1); p.add(e); return m; }
  function cyl(g, x, z, r, y0, y1, color, p = g) { const geo = new THREE.CylinderGeometry(r, r, y1 - y0, 28), m = new THREE.Mesh(geo, mat(g, color)); m.position.set(x, (y0 + y1) / 2, z); m.castShadow = m.receiveShadow = true; p.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), g.userData.line); e.position.copy(m.position); e.layers.set(1); p.add(e); return m; }

  // ── 바닥 (바다) ──
  const sea = Group("sea"); { const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mat(sea, C.sea)); m.rotation.x = -Math.PI / 2; m.position.y = -13; sea.add(m); }
  const SHM = new THREE.Matrix4().set(1, -SUN.x / SUN.y, 0, (SUN.x / SUN.y) * -12.97, 0, 0, 0, -12.97, 0, -SUN.z / SUN.y, 1, (SUN.z / SUN.y) * -12.97, 0, 0, 0, 1), IDM = new THREE.Matrix4();
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0xbfcbd1, fog: false, depthTest: false, depthWrite: false });

  // ── 브릿지 한 토막 (앞 · 뒤 절반) ──
  function bridgeHalf(g, x0, x1, coreX) {
    box(g, x0, x1, 0, 0.9, 2.85, 10.0, C.conc); box(g, x0, x1, 0, 0.9, -4.8, -2.85, C.conc);                    // 상판
    box(g, x0, x1, 0, 0.9, 1.25, 2.85, C.red); box(g, x0, x1, 0, 0.9, -2.85, -1.25, C.red);                     // 레일 받침
    box(g, x0, x1, 2.2, 2.4, 1.25, 6.35, C.conc2); box(g, x0, x1, 2.2, 2.4, -4.8, -1.25, C.conc2);              // 보행 슬래브
    box(g, x0, x1, 0.9, 2.2, 6.1, 6.35, C.conc2); box(g, x0, x1, 0.9, 2.2, -4.8, -4.55, C.conc2);               // 그 받침
    box(g, x0, x1, 2.2, 2.4, 6.35, 10.0, C.floor);                                                              // 시장 바닥
    box(g, x0, x1, 0.9, 5.7, 9.8, 10.0, C.white);                                                               // 시장 뒷벽
    box(g, x0, x1, 5.7, 6.0, 2.9, 10.5, C.conc2);                                                               // 지붕
    let k = 0; for (let x = x0; x < x1 - 0.5; x += 4) { const xe = Math.min(x1, x + 4), col = C.stalls[(Math.abs(Math.round(x)) / 4 | 0) % C.stalls.length];
      box(g, x, x + 0.18, 2.4, 5.7, 6.35, 9.8, col); box(g, x + 0.9, xe - 0.5, 2.4, 3.3, 7.0, 7.6, col); box(g, x + 0.9, xe - 0.5, 3.3, 3.42, 6.9, 7.7, C.wood);   // 칸막이 · 진열대
      for (let q = 0; q < 3; q++) box(g, x + 1.2 + q * 0.75, x + 1.7 + q * 0.75, 3.42, 3.7, 7.05, 7.5, [C.red, 0xe8a23a, 0x6aa36b][(q + k) % 3]); k++; }
    cyl(g, coreX, 5.35, 1.15, -13, 5.7, C.conc2);                                                               // 브릿지 코어 (땅까지)
    box(g, coreX - 0.3, coreX + 0.3, 4.9, 5.3, -3.2, 4.3, C.conc2); box(g, coreX - 0.3, coreX + 0.3, 0.9, 4.9, -3.2, -2.9, C.conc2);   // 틈을 건너는 보 · 매단 판
  }
  const rear = Group("rear"), front = Group("front"), caps = Group("caps");
  bridgeHalf(rear, -24, 0, -18); bridgeHalf(front, 0, 24, 18);
  for (const [y0, y1, z0, z1, c] of [[0, 0.9, 2.85, 10.0, C.cut], [0, 0.9, -4.8, -2.85, C.cut], [0, 0.9, 1.25, 2.85, 0x8f1420], [0, 0.9, -2.85, -1.25, 0x8f1420], [2.2, 2.4, 1.25, 10.0, C.cut], [2.2, 2.4, -4.8, -1.25, C.cut],
    [0.9, 2.2, 6.1, 6.35, C.cut], [0.9, 2.2, -4.8, -4.55, C.cut], [0.9, 5.7, 9.8, 10.0, C.cut], [5.7, 6.0, 2.9, 10.5, C.cut]]) box(caps, 0, 0.07, y0, y1, z0, z1, c);

  // ── 플랫폼 (원점 = 대차 가운데 · 레일 윗면) ──
  const pf = Group("pf"), roof = Group("roof"), top = Group("top"), pfIn = new THREE.Group(), roofIn = new THREE.Group(), topIn = new THREE.Group(); pf.add(pfIn); roof.add(roofIn); top.add(topIn);
  const T = (x0, x1, y0, y1, z0, z1, c, o = 1) => box(top, x0, x1, y0, y1, z0, z1, c, o, topIn);   // 바닥 위 (평면을 볼 때 걷어 냄): 코어 윗부분 · 머리칸 · 발판 · 대차
  const P = (x0, x1, y0, y1, z0, z1, c, o = 1) => box(pf, x0, x1, y0, y1, z0, z1, c, o, pfIn);
  P(-6.85, 6.85, -8.4, -8.1, -3.55, 3.55, C.floor);                                                             // 바닥
  for (const [x0, x1, z0, z1] of [[-6.85, 6.85, -3.55, -3.35], [-6.85, 6.85, 3.35, 3.55], [-6.85, -6.65, -3.35, 3.35], [6.65, 6.85, -3.35, 3.35]]) { P(x0, x1, -8.1, -7.2, z0, z1, C.wood); P(x0, x1, -5.3, -4.5, z0, z1, C.wood); P(x0, x1, -7.2, -5.3, z0, z1, C.glass, 0.45); }   // 벽 = 창대 · 띠창 · 머리
  for (const [F, y0, y1] of [[P, -8.1, -4.5], [T, -4.5, 1.5]]) { F(-1.625, 1.625, y0, y1, -1.0, -0.86, C.white, 0.5); F(-1.625, 1.625, y0, y1, 0.86, 1.0, C.white, 0.5); F(1.48, 1.625, y0, y1, -0.86, 0.86, C.white, 0.5); F(-1.625, -1.48, Math.max(y0, -6.0), y1, -0.86, 0.86, C.white, 0.5); }   // 코어 (비치게 · +x 쪽 아래는 문)
  T(-1.625, 1.625, 1.5, 3.7, -1.0, -0.86, C.white, 0.5); T(-1.625, 1.625, 1.5, 3.7, 0.86, 1.0, C.white, 0.5); T(-1.625, 1.625, 3.6, 3.7, -1.0, 1.0, C.white);       // 머리칸 (양 끝은 문)
  T(1.625, 2.725, 1.3, 1.5, -1.0, 1.0, C.conc2); T(-2.725, -1.625, 1.3, 1.5, -1.0, 1.0, C.conc2);                // 건넘 발판
  T(-2.85, 2.85, 0, 0.65, -2.6, -1.0, C.red); T(-2.85, 2.85, 0, 0.65, 1.0, 2.6, C.red);                          // 대차 (날개)
  // 평면 = 확정 주거동 '발전 사각' (tools/house_confirm/targets.json 의 자리 — 파일 y(가는 방향) → x · 파일 x(옆) → z): −x 끝 바깥 마루 · 거실(소파가 코어를 등지고 바깥 마루를 봄) · 오른쪽 진입 현관
  //   · 코어 옆 부엌 + 창 앞 바 · 코어 반대쪽 욕실 포드 · 수납 벽(창 쪽 통로) 너머 침실(침대 · 책상 · 창가 자리)
  const F0 = -8.1;
  P(-6.85, -5.65, F0, F0 + 0.04, -3.35, 3.35, 0xc9ad84); P(-5.68, -5.62, F0, -4.5, -3.35, 3.35, C.glass, 0.35);                         // 바깥 마루 (바깥 마루) · 유리벽
  P(-3.3, -2.3, F0, F0 + 0.42, -2.3, -0.2, 0x8fa3b5); P(-2.55, -2.3, F0, F0 + 0.85, -2.3, -0.2, 0x7f93a6);                              // 소파 (등 = 코어 쪽)
  P(-4.7, -4.1, F0, F0 + 0.35, -1.8, -0.7, C.wood);                                                                                     // 낮은 탁자
  P(-3.75, -2.65, F0, F0 + 0.3, 2.3, 3.35, C.conc2); P(-2.6, -2.2, F0, F0 + 1.1, 2.3, 3.35, C.wood);                                    // 현관 단 · 신발장
  P(-1.5, 1.5, F0, F0 + 0.9, -1.62, -1.0, C.white); P(-1.2, -0.5, F0 + 0.9, F0 + 0.93, -1.55, -1.08, 0x55585e);                        // 조리대 (코어 벽) · 쿡탑
  P(-2.3, 0.3, F0 + 0.95, F0 + 1.02, -3.3, -2.85, C.wood);                                                                              // 창 앞 바
  P(1.55, 2.25, F0, F0 + 1.9, -1.72, -1.0, 0xe4e6e8);                                                                                   // 냉장고
  P(-1.9, 1.6, F0, F0 + 2.4, 1.02, 3.3, C.white, 0.5); P(0.9, 1.5, F0, F0 + 0.1, 1.2, 2.2, 0xcfe3ee); P(-0.5, 0.0, F0, F0 + 0.45, 2.6, 3.2, C.white); P(-1.6, -1.0, F0, F0 + 0.85, 2.7, 3.2, C.white);   // 욕실 포드 · 샤워 · 변기 · 세면대
  P(2.3, 2.75, F0, F0 + 2.4, -2.2, 3.3, C.wood);                                                                                        // 수납 벽 (창 쪽 1.1m = 거실 ↔ 침실 통로)
  P(3.0, 5.1, F0, F0 + 0.45, -0.85, 0.85, C.white); P(3.0, 3.6, F0 + 0.45, F0 + 0.58, -0.7, 0.7, 0xd9dde2); P(2.8, 3.0, F0, F0 + 1.0, -0.9, 0.9, C.wood);   // 침대 · 베개 · 머리판
  P(3.4, 4.7, F0 + 0.7, F0 + 0.75, -3.3, -2.7, C.wood);                                                                                 // 책상
  P(6.1, 6.62, F0, F0 + 0.45, -2.6, 2.6, C.wood);                                                                                       // 창가 자리
  const car = P(-1.4, -0.2, -8.1, -6.0, -0.7, 0.7, C.red, 0.55);
  box(roof, -6.85, 6.85, -4.5, -4.2, -3.55, -1.0, C.wood, 1, roofIn); box(roof, -6.85, 6.85, -4.5, -4.2, 1.0, 3.55, C.wood, 1, roofIn); box(roof, -6.85, -1.625, -4.5, -4.2, -1.0, 1.0, C.wood, 1, roofIn); box(roof, 1.625, 6.85, -4.5, -4.2, -1.0, 1.0, C.wood, 1, roofIn);
  pfIn.position.y = RAIL; roofIn.position.y = RAIL; topIn.position.y = RAIL;

  // ── 사람 ──
  const ppl = Group("ppl");
  function figure(color, skin = 0xe8c7a8) { const g = new THREE.Group(), m = mat(ppl, color), dk = mat(ppl, 0x33363c), sk = mat(ppl, skin);
    const part = (geo, mt, x, y, z, par = g) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); par.add(o); return o; };
    const legL = new THREE.Group(), legR = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group(); legL.position.set(0, 0.82, 0.1); legR.position.set(0, 0.82, -0.1); armL.position.set(0, 1.38, 0.24); armR.position.set(0, 1.38, -0.24); g.add(legL, legR, armL, armR);
    part(new THREE.CylinderGeometry(0.075, 0.065, 0.82, 10), dk, 0, -0.41, 0, legL); part(new THREE.CylinderGeometry(0.075, 0.065, 0.82, 10), dk, 0, -0.41, 0, legR);
    part(new THREE.CylinderGeometry(0.05, 0.045, 0.6, 8), m, 0, -0.3, 0, armL); part(new THREE.CylinderGeometry(0.05, 0.045, 0.6, 8), m, 0, -0.3, 0, armR);
    part(new THREE.CylinderGeometry(0.17, 0.2, 0.62, 14), m, 0, 1.12, 0); part(new THREE.SphereGeometry(0.135, 16, 12), sk, 0, 1.6, 0); part(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, 1.5), dk, -0.01, 1.63, 0);
    g.userData = { legL, legR, armL, armR, ph: Math.random() * 6 }; ppl.add(g); return g; }
  function pose(g, t, moving, hx, hz) { const u = g.userData, a = moving ? Math.sin(t * 8.5 + u.ph) * 0.55 : 0; u.legL.rotation.z = a; u.legR.rotation.z = -a; u.armL.rotation.z = -a * 0.7; u.armR.rotation.z = a * 0.7;
    if (moving && Math.abs(hx) + Math.abs(hz) > 1e-4) { const yaw = Math.atan2(-hz, hx); let d = yaw - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * 0.25; } }
  const me = figure(C.red), FY = RAIL - 8.1, WY = 2.4;
  const others = [[-20, -11, 4.2, 0.55, 0], [-14, -7, 3.2, 0.5, 2.2], [-22, -3, -3.4, 0.62, 1.1], [-12.6, -12.6, 6.0, 0, 0], [-16.5, -16.5, 6.05, 0, 0]].map(([a, b, z, v, ph], q) => ({ g: figure([0x4f6f8f, 0x7a8f5a, 0x8f6f4f, 0x6b5f8a, 0x8a5f6b][q % 5]), a, b, z, v, ph }));
  // 길: [시각, x (플랫폼 기준이면 PX 더함), y, z]
  const PATH = [[0, PX - 3.9, FY, -1.25], [8.6, PX - 3.9, FY, -1.25], [10.6, PX - 2.3, FY, 0], [11.8, PX - 0.8, FY, 0], [14.6, PX - 0.8, FY, 0], [17.6, PX - 0.8, WY, 0], [18.7, PX - 2.4, WY, 0], [19.6, PX - 2.4, WY, 2.3], [22.6, -3.0, WY, 5.9],
    [30.6, -3.0, WY, 5.9], [33.4, PX - 2.4, WY, 2.3], [34.3, PX - 2.4, WY, 0], [35.3, PX - 0.8, WY, 0], [35.8, PX - 0.8, WY, 0], [38.6, PX - 0.8, FY, 0], [39.8, PX - 2.3, FY, 0], [41.6, PX - 3.9, FY, -1.25], [99, PX - 3.9, FY, -1.25]];
  function along(t) { let i = 0; while (i < PATH.length - 2 && t > PATH[i + 1][0]) i++; const a = PATH[i], b = PATH[i + 1], k = io(seg(t, a[0], b[0])); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k, b[1] - a[1], b[3] - a[3]]; }

  // ── 이름표 (세계 점 → 화면) ──
  const LABELS = [[6.2, 12, PX - 4.4, FY + 0.4, -1.2, "거실", 1, 1.2], [6.45, 12, PX - 6.2, FY + 0.3, 1.2, "바깥 마루", 1, 2.5], [6.7, 12, PX - 3.2, FY + 0.5, 2.8, "현관", 1, 1.2], [6.95, 12, PX + 0.2, FY + 1.0, -2.3, "부엌", -1, 1.2], [7.2, 12, PX + 0.6, FY + 1.2, 0, "코어", -1, 1.0], [7.45, 12, PX - 0.2, FY + 1.2, 2.2, "욕실", 1, 1.2], [7.7, 12, PX + 5.6, FY + 0.6, 0.2, "침실", -1, 1.2],
    [14.8, 22.5, PX, -2.0, -1.0, "코어 · 승강기와 계단", -1], [18.6, 22.5, PX - 2.3, WY, -1.0, "건넘 발판", -1], [20.6, 22.8, -1.0, WY, 4.0, "보행로", 1],
    [24.4, 30.2, 0, 5.85, 10.5, "위 · 사람이 걷고 머무는 층", -1], [24.9, 30.2, 0, 3.4, 10.0, "시장", -1], [25.4, 30.2, 0, 0.45, -2.85, "레일", 1], [25.9, 30.2, 0, -5.4, -3.55, "아래 · 플랫폼이 지나는 층", 1],
    [36.0, 38.6, PX, -2.0, -1.0, "다시 코어로 내려간다", -1]].map(([a, b, x, y, z, txt, side, len = 4.5]) => { const d = document.createElement("div"); d.style.cssText = "position:absolute;white-space:nowrap;display:flex;align-items:center;gap:8px;opacity:0";
      d.innerHTML = `<i style="width:8px;height:8px;border-radius:50%;background:#c8202f;flex:none"></i><i style="width:${len}vw;height:1.5px;background:#c8202f;flex:none"></i><span style="background:rgba(247,247,245,.92);padding:3px 9px"></span>`; d.lastChild.textContent = txt; if (side < 0) d.style.flexDirection = "row-reverse"; lab.append(d); return { a, b, p: new THREE.Vector3(x, y, z), d, side }; });

  // ── 카메라 길: [시각, 자리, 보는 곳, 화각] — 앞 열쇠에서 1.6초 전부터 옮겨 감 ──
  const KEYS = [[0, [34, 17, -50], [-7, -2, 0], 30], [5.6, [PX + 0.5, 25, -8], [PX, -7.4, -0.6], 30], [13.4, [27, 15, -30], [-6, -1.5, 1.5], 30], [24.2, [66, -2.6, 2.7], [0, -2.6, 2.7], 20], [31.6, [27, 15, -30], [-6, -1.5, 1.5], 30], [39.8, [PX + 0.5, 25, -8], [PX, -7.4, -0.6], 30], [43.6, [34, 17, -50], [-7, -2, 0], 30]];
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _v = new THREE.Vector3(); let W = 1, H = 1;
  function cam(t) { let i = 0; while (i < KEYS.length - 1 && t >= KEYS[i + 1][0] - 1.7) i++; const k0 = KEYS[i], k1 = KEYS[Math.min(KEYS.length - 1, i + 1)], k = i < KEYS.length - 1 ? io(seg(t, k1[0] - 1.7, k1[0] + 0.5)) : 0;
    _a.fromArray(k0[1]).lerp(_b.fromArray(k1[1]), k); _t.fromArray(k0[2]).lerp(_v.fromArray(k1[2]), k); const dr = 1 + 0.02 * Math.sin(t * 0.25);      // 아주 느린 흔들림 (멈춘 그림 방지)
    camera.position.set(_a.x * dr, _a.y, _a.z * dr); camera.fov = k0[3] + (k1[3] - k0[3]) * k; camera.updateProjectionMatrix(); camera.lookAt(_t); }
  function resize() { W = host.clientWidth || 1600; H = host.clientHeight || 900; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); }
  const DUR = 48;
  let AC = null, lastT = 0; const CUES = [[0.5, "whoosh"], [6.2, "tick"], [6.7, "tick"], [7.2, "tick"], [7.7, "tick"], [12.6, "slide"], [17.6, "ding"], [24.0, "thud"], [24.4, "tick"], [25.4, "tick"], [25.9, "tick"], [38.6, "ding"], [42.6, "slide"], [44.6, "whoosh"]];
  function cue(kind) { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); if (AC.state !== "running") return; const n = AC.currentTime, g = AC.createGain(); g.connect(AC.destination);
      if (kind === "ding") { for (const [f, d] of [[1318, 0], [1046, 0.22]]) { const o = AC.createOscillator(), e = AC.createGain(); o.type = "sine"; o.frequency.value = f; e.gain.setValueAtTime(0, n + d); e.gain.linearRampToValueAtTime(0.09, n + d + 0.01); e.gain.exponentialRampToValueAtTime(0.0008, n + d + 1.1); o.connect(e).connect(g); o.start(n + d); o.stop(n + d + 1.2); } }
      else if (kind === "tick") { const o = AC.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(880, n); o.frequency.exponentialRampToValueAtTime(520, n + 0.07); g.gain.setValueAtTime(0.05, n); g.gain.exponentialRampToValueAtTime(0.0008, n + 0.12); o.connect(g); o.start(n); o.stop(n + 0.13); }
      else { const len = kind === "thud" ? 0.35 : kind === "slide" ? 1.3 : 2.6, b = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate), d = b.getChannelData(0); for (let q = 0; q < d.length; q++) d[q] = Math.random() * 2 - 1; const src = AC.createBufferSource(); src.buffer = b; const f = AC.createBiquadFilter(); f.type = kind === "thud" ? "lowpass" : "bandpass"; f.Q.value = 0.8;
        if (kind === "thud") { f.frequency.value = 140; g.gain.setValueAtTime(0.22, n); g.gain.exponentialRampToValueAtTime(0.001, n + len); } else { f.frequency.setValueAtTime(kind === "slide" ? 300 : 220, n); f.frequency.exponentialRampToValueAtTime(kind === "slide" ? 900 : 1400, n + len * 0.45); f.frequency.exponentialRampToValueAtTime(260, n + len); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(kind === "slide" ? 0.035 : 0.06, n + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0005, n + len); }
        src.connect(f).connect(g); src.start(n); } } catch (e) {} }
  function render(t) {
    // 플랫폼: 들어옴 (0.4 ~ 4) · 떠남 (44.5 ~ 48)
    const px = PX - 70 * (1 - eo(seg(t, 0.4, 4.2))) - 80 * ein(seg(t, 44.6, 48)); pf.position.x = roof.position.x = top.position.x = px;
    // 평면 보기 동안 브릿지는 흐려지고 지붕이 열림
    const plan = Math.max(io(seg(t, 4.6, 5.6)) * (1 - io(seg(t, 12.2, 13.2))), io(seg(t, 38.9, 39.8)) * (1 - io(seg(t, 42.2, 43.2))));
    const away = io(seg(t, 12.4, 13.6)) * (1 - io(seg(t, 42.4, 43.8)));                                              // 앞 절반 치우기 (단면)
    fade(rear, 1 - 0.97 * plan); front.position.x = 34 * away; fade(front, (1 - 0.97 * plan) * (1 - away));
    roofIn.position.y = RAIL + 3.2 * plan; fade(roof, 1 - plan); fade(top, 1 - plan);
    fade(caps, io(seg(t, 23.6, 24.4)) * (1 - io(seg(t, 30.0, 30.7))));
    // 주인공 · 승강기 칸
    const [x, y, z, dx, dz] = along(t), off = px - PX; const mv = Math.abs(dx) + Math.abs(dz) > 0.01; me.position.set(x + off, y, z); pose(me, t, mv, dx, dz);
    const inCar = (t > 11.8 && t < 18.2) || (t > 35.3 && t < 39.2); car.position.y = (inCar ? y - RAIL : (t >= 18.2 && t < 35.3 ? WY - RAIL : FY - RAIL)) + 1.05;
    if (t > 22.6 && t < 30.6) { me.rotation.y = -Math.PI / 2 + 0.3 * Math.sin(t * 1.4); me.userData.armL.rotation.z = -0.9 - 0.3 * Math.sin(t * 2.2); }   // 진열대를 보고 물건을 고름
    for (const o of others) { const u = 0.5 - 0.5 * Math.cos((t * o.v + o.ph) * 0.9); o.g.position.set(o.a + (o.b - o.a) * u, WY, o.z); const dir = Math.sin((t * o.v + o.ph) * 0.9) * (o.b - o.a); if (o.v) pose(o.g, t, true, dir, 0); else o.g.rotation.y = -Math.PI / 2; }
    fade(ppl, 1); for (const o of others) o.g.visible = plan < 0.5;
    cam(t);
    // ① 바다 ② 그림자 (흐려진 묶음 · 비치는 것 빼고, 해 방향으로 바다에 눌러서) ③ 나머지
    const groups = [rear, front, caps, pf, roof, top, ppl], vis = groups.map((g) => g.visible), solid = groups.map((g) => g.visible && g.userData.k > 0.5 && g !== caps);
    renderer.autoClear = false; renderer.clear(); for (const g of groups) g.visible = false; sea.visible = true; camera.layers.set(0); renderer.render(scene, camera);
    sea.visible = false; groups.forEach((g, q) => { g.visible = solid[q]; }); scene.matrixAutoUpdate = false; scene.matrix.copy(SHM); scene.matrixWorldNeedsUpdate = true; scene.overrideMaterial = shadowMat; renderer.render(scene, camera);
    scene.overrideMaterial = null; scene.matrix.copy(IDM); scene.matrixWorldNeedsUpdate = true; groups.forEach((g, q) => { g.visible = vis[q]; }); camera.layers.enable(1); camera.layers.enable(3); renderer.clearDepth(); renderer.render(scene, camera); sea.visible = true;
    for (const L of LABELS) { const k = seg(t, L.a, L.a + 0.35) * (1 - seg(t, L.b, L.b + 0.3)); L.d.style.opacity = k.toFixed(2); if (k <= 0) continue; _v.copy(L.p); if (L.p.x < PX + 8 && L.p.y < 0 && t < 13 || t > 35.9 && L.a > 35) _v.x += px - PX;
      _v.project(camera); const sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H; L.d.style.top = (sy - 13) + "px"; if (L.side < 0) { L.d.style.left = ""; L.d.style.right = (W - sx - 4) + "px"; } else { L.d.style.right = ""; L.d.style.left = (sx - 4) + "px"; } }
  }
  resize(); const ro = new ResizeObserver(resize); ro.observe(host);
  let t0 = performance.now(), off = false, raf = 0, hold = null; const now = () => hold ?? Math.min(DUR, (performance.now() - t0) / 1000);
  const loop = () => { if (off) return; const t = now(); if (hold == null && opt.sound !== false) { for (const [ct, kd] of CUES) if (ct > lastT && ct <= t && t - ct < 0.5) cue(kd); lastT = t; } render(t); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
  const iv = setInterval(() => { if (!off && document.hidden) render(now()); }, 150);
  const api = { dur: DUR, seek(t) { hold = t; render(t); }, play() { t0 = performance.now() - (hold ?? 0) * 1000; hold = null; },
    stop() { if (off) return; off = true; cancelAnimationFrame(raf); clearInterval(iv); ro.disconnect(); scene.traverse((o) => { o.geometry?.dispose?.(); }); for (const g of [sea, rear, front, caps, pf, roof, top, ppl]) for (const m of g.userData.mats.values()) m.dispose(); shadowMat.dispose(); try { AC?.close(); } catch (e) {} renderer.dispose(); renderer.forceContextLoss?.(); cv.remove(); lab.remove(); } };
  window.__s3d = api; return api;
}
