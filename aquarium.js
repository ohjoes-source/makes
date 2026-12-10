// D동 원통 탑 = 수직 아쿠아리움 (2026-12-09 메인 세션의 보기/_pub/tour/aquarium.js 를 발표 세계로 옮김 — 같은 물고기 · 산호 · 물속 빛, 좌표는 D동 모형 좌표).
//   자료 = /viewer/aq/ (실물 스캔, CC BY 4.0 · CC0 — present/THIRD_PARTY.md). 장면에 빛을 더하지 않고 셰이더만. 세계 색은 HDR 판에 그대로 (톤은 post.js).
import * as THREE from "three";
export function createAquarium({ parent, M4 }) {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z), YUP = V3(0, 1, 0), culls = []; let eyeY = 3, cullY = -99;
  const CX = 0.8, CZ = -21.85, RW = 1.57, Y0 = 0.02, Y1 = 24.85, H = Y1 - Y0;
  let seed = 20261208; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, RN = () => (R() + R() + R() - 1.5) / 0.87;
  const grp = new THREE.Group(); grp.visible = false; grp.name = "D동 아쿠아리움"; grp.matrixAutoUpdate = false; grp.updateMatrix(); parent.add(grp);
  const U = { uT: { value: 0 }, uY0: { value: Y0 }, uH: { value: H }, uCam: { value: V3(0, 0, 0) }, uK: { value: 0.62 } };
  const WATER = `
    uniform float uT, uY0, uH, uK; uniform vec3 uCam;
    vec3 waterCol(float y) { float h = clamp((y - uY0) / uH, 0.0, 1.0); return mix(mix(vec3(0.003, 0.026, 0.058), vec3(0.006, 0.072, 0.128), smoothstep(0.0, 0.55, h)), vec3(0.022, 0.150, 0.205), smoothstep(0.5, 1.0, h)); }
    float caus(vec2 p) { float a = 0.0; mat2 m = mat2(0.8, -0.6, 0.6, 0.8); for (int i = 0; i < 3; i++) { p = m * p * 1.35 + vec2(uT * 0.22, -uT * 0.17); a += abs(sin(p.x + sin(p.y * 1.3 + uT * 0.35)) * sin(p.y - sin(p.x * 0.9))); } return pow(clamp(1.0 - a / 1.9, 0.0, 1.0), 3.0); }
    float wet(vec3 C, vec3 P) { vec3 d = P - C; float L = length(d); vec2 o = C.xz - vec2(${CX.toFixed(3)}, ${CZ.toFixed(3)}); float c = dot(o, o) - 2.48; if (c < 0.0) return L; vec2 q = d.xz / L; float a = dot(q, q), b = dot(o, q), D = b * b - a * c; if (D <= 0.0) return 0.0; return clamp(L - max(0.0, (-b - sqrt(D)) / a), 0.0, L); }
    vec3 under(vec3 col, vec3 C, vec3 P) { float d = wet(C, P); vec3 k = exp(-vec3(0.26, 0.105, 0.080) * d * 1.25); return col * k + waterCol(mix(P.y, C.y, 0.3)) * 1.35 * (1.0 - k); }`;
  const VERT = `
    ${WATER}
    attribute float aPh;
    varying vec3 vW, vN, vC; varying vec2 vU;
    uniform float uAmp, uFreq; uniform int uMode; uniform mat3 uO;
    void main() {
      vec3 p = position, n = normal; vU = uv; vC = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vC = instanceColor;
      #endif
      float aP = aPh;
      #ifdef FISHM
        aP = instanceMatrix[0].w; vC = vec3(instanceMatrix[1].w);
      #endif
      float ph = aP * 6.2832, fq = uFreq * (0.85 + 0.3 * fract(aP * 7.31));
      if (uMode == 1) { float e = 0.10 + 1.25 * pow(clamp(0.42 - p.x, 0.0, 1.0), 1.7), w = uT * fq + ph + p.x * 6.2; p.z += uAmp * e * sin(w); n.x -= uAmp * e * 6.2 * cos(w) * n.z; p.z += 0.045 * sin(uT * 0.7 + ph * 3.0) * p.x * p.x * 4.0; }
      if (uMode == 2) { float b = max(0.0, abs(p.z) - 0.05), w = uT * fq + ph - abs(p.z) * 5.0 + p.x * 1.5; p.y += uAmp * 14.0 * b * b * sin(w); n.z -= sign(p.z) * uAmp * 28.0 * b * sin(w) * n.y; p.y += 0.02 * sin(w + 2.0); p.z += 0.05 * smoothstep(-0.1, -0.5, p.x) * sin(uT * fq * 0.5 + ph); }
      if (uMode == 4) { float b = smoothstep(0.17, 0.30, abs(p.z)) * (abs(p.z) - 0.17), fr = step(0.02, p.x), w = uT * fq + ph - abs(p.z) * 2.5; p.y += uAmp * (fr > 0.5 ? 5.2 : 1.6) * b * sin(w); p.x -= fr * uAmp * 2.4 * b * cos(w); }
      mat4 im = mat4(1.0);
      #ifdef USE_INSTANCING
        im = instanceMatrix;
        #ifdef FISHM
          im[0].w = 0.0; im[1].w = 0.0;
        #endif
      #endif
      vec4 w4 = im * vec4(p, 1.0);
      if (uMode == 3) { float q = position.y * position.y, s = uAmp * q; w4.x += sin(uT * uFreq + w4.y * 1.1 + ph) * s; w4.z += cos(uT * uFreq * 0.8 + w4.y * 0.9 + ph) * s; }
      mat3 m3 = mat3(im); vW = w4.xyz; { vec3 q3 = m3 * n; vN = q3 / max(length(q3), 1e-6); }
      #ifdef OBJN
        vM0 = m3[0]; vM1 = m3[1]; vM2 = m3[2];
      #endif
      vec4 mvPosition = modelViewMatrix * w4; gl_Position = projectionMatrix * mvPosition;
    }`.replace('varying vec2 vU;', 'varying vec2 vU;\n#ifdef OBJN\n varying vec3 vM0, vM1, vM2;\n#endif');
  const FRAG = `
    ${WATER}
    varying vec3 vW, vN, vC; varying vec2 vU; uniform sampler2D map, nmap; uniform float uShine, uSilver, uBright, uSoft;
    #ifdef OBJN
      varying vec3 vM0, vM1, vM2;
    #endif
    vec3 envw(vec3 r, float y) { vec3 w = waterCol(y); float u = r.y; vec3 c = mix(w * 1.6, vec3(0.50, 0.78, 0.86) * (0.35 + 0.65 * clamp((y - uY0) / uH, 0.0, 1.0)) * 1.25, smoothstep(0.35, 0.95, u)); c = mix(c, w * 0.5, smoothstep(-0.1, -0.8, u)); c += vec3(0.55, 0.75, 0.8) * exp(-pow((fract(y / 2.8 - 0.02) - 0.5) * 2.0, 2.0) * 0.0) * 0.10 * (1.0 - abs(u)); return c; }
    void main() {
      vec3 V = normalize(uCam - vW), N = dot(vN, vN) > 1e-6 ? normalize(vN) : V;
      #ifdef OBJN
        vec3 tn = texture2D(nmap, vU).xyz * 2.0 - 1.0; vec3 tw = mat3(vM0, vM1, vM2) * tn; N = normalize(mix(N, tw / max(length(tw), 1e-4), 0.85) + N * 1e-3);
      #endif
      if (dot(N, V) < 0.0) N = -N;
      vec3 alb = texture2D(map, vU).rgb * vC * uBright; float lum = dot(alb, vec3(0.3, 0.55, 0.15)), h = clamp((vW.y - uY0) / uH, 0.0, 1.0);
      float dc = distance(uCam, vW);
      vec3 topL = vec3(0.80, 1.02, 1.08) * (0.62 + 0.75 * h), amb = vec3(0.16, 0.30, 0.38) * (0.7 + 0.5 * h);
      float up = N.y * 0.5 + 0.5, wrap = clamp((dot(N, normalize(vec3(0.15, 1.0, 0.1))) + uSoft) / (1.0 + uSoft), 0.0, 1.0);
      float cs = caus(vW.xz * 2.6 + vW.y * 0.35); 
      vec3 E = amb * (0.55 + 0.75 * up) + topL * wrap * (0.78 + 1.5 * cs * h + 0.5 * cs);
      E += vec3(0.95, 0.98, 0.94) * 0.62 * clamp(dot(N, V), 0.0, 1.0) * exp(-dc * 0.16);                                   // 보는 쪽 조명 (수조 테 조명이 앞을 비춤)
      vec3 col = alb * E;
      float nv = clamp(dot(N, V), 0.0, 1.0), fr = pow(1.0 - nv, 5.0); vec3 rf = reflect(-V, N);
      float f0 = 0.03 + uSilver * smoothstep(0.10, 0.75, lum); vec3 F = mix(vec3(f0), mix(vec3(f0), alb * 1.25, step(0.02, uSilver)), 0.6) + (1.0 - f0) * fr * 0.45;
      col = mix(col, col * 0.72, uSilver); col += envw(rf, vW.y) * F * uShine;
      vec3 Hv = normalize(V + normalize(vec3(0.15, 1.0, 0.1))); col += topL * pow(max(dot(N, Hv), 0.0), 70.0) * uShine * (0.35 + 1.4 * uSilver);
      col = under(col, uCam, vW);
      gl_FragColor = vec4(col, 1.0);
      gl_FragColor.rgb *= uK; if (!(dot(gl_FragColor.rgb, vec3(1.0)) < 1e4)) gl_FragColor.rgb = waterCol(8.0) * uK; gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.0));
    }`;
  const mat = (o = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: o.nmap ? { OBJN: 1 } : o.list ? { FISHM: 1 } : {},
    uniforms: { ...U, map: { value: o.map }, nmap: { value: o.nmap || null }, uAmp: { value: o.amp || 0 }, uFreq: { value: o.freq || 1 }, uMode: { value: o.mode || 0 }, uShine: { value: o.shine ?? 0.5 }, uSilver: { value: o.silver || 0 }, uBright: { value: o.bright || 1 }, uSoft: { value: o.soft ?? 0.35 }, uO: { value: new THREE.Matrix3() } } });
  const inst = (geo, m, n) => { const q = new THREE.InstancedMesh(geo, m, n); const ph = new Float32Array(n); for (let i = 0; i < n; i++) ph[i] = R(); geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1)); q.frustumCulled = false; q.raycast = () => {}; grp.add(q); return q; };
  const movers = [], M = new THREE.Matrix4(), X = V3(0, 0, 0), Yv = V3(0, 0, 0), Z = V3(0, 0, 0), P = V3(0, 0, 0), P2 = V3(0, 0, 0), P3 = V3(0, 0, 0), XX = V3(0, 0, 0), c = new THREE.Color();
  const addSwim = (geo, m, list, bank = 0.5, pitch = 0.6) => {                                  // list: {f(t, out) 자리, s 길이}
    const q = inst(geo, m, list.length);
    list.forEach((o) => { o.ph = R(); o.br = 0.9 + 0.2 * R(); });
    movers.push(t => {
      let n = 0;
      list.forEach((o) => {
        o.f(t, P); if (Math.abs(P.y - eyeY) > 7.5) return; o.f(t + 0.12, P2); o.f(t + 0.24, P3);
        X.copy(P2).sub(P); const v = X.length() / 0.12; XX.copy(P3).sub(P2); if (X.lengthSq() < 1e-9) X.set(1, 0, 0);
        const turn = (X.x * XX.z - X.z * XX.x) / (X.lengthSq() + 1e-6) / 0.12;
        X.y *= pitch; X.normalize(); Z.crossVectors(X, YUP).normalize(); Yv.crossVectors(Z, X);
        const rl = Math.max(-0.7, Math.min(0.7, turn * bank * Math.min(1, v * 2))); Yv.multiplyScalar(Math.cos(rl)).addScaledVector(Z, -Math.sin(rl)).normalize(); Z.crossVectors(X, Yv);
        M.makeBasis(X, Yv, Z); M.scale(XX.set(o.s, o.s, o.s)); M.setPosition(P); M.elements[3] = o.ph; M.elements[7] = o.br; q.setMatrixAt(n++, M);
      });
      q.count = n; q.instanceMatrix.needsUpdate = true;
    });
    return q;
  };
  const RM = s => 1.40 - s * 0.34;                                       // 몸길이만큼 유리에서 떨어져
  const out = (o, a, r, y) => o.set(CX + r * Math.cos(a), Math.max(0.5, Math.min(24.4, y)), CZ + r * Math.sin(a));
  // 소용돌이 떼
  const vortex = (n, s0, s1, y0, spanY, sweep, w, r0, r1, dirn, ph) => {
    const L = [];
    for (let i = 0; i < n; i++) {
      const a0 = R() * 6.2832, lane = R(), dy = RN() * spanY, wb = R() * 6.28, s = s0 + (s1 - s0) * R(), k1 = 0.5 + 0.5 * R();
      L.push({ s, f(t, o) { const a = a0 + dirn * t * w * (1.06 - 0.12 * lane) + 0.05 * Math.sin(t * 1.3 + wb), r = Math.min(RM(s), r0 + (r1 - r0) * lane + 0.05 * Math.sin(t * k1 + wb)), yc = y0 + sweep * Math.sin(t * 0.11 + ph); out(o, a, r, yc + dy + 0.28 * Math.sin(a * 2 + ph + t * 0.2) + 0.04 * Math.sin(t * 1.1 + wb)); } });
    }
    return L;
  };
  // 작은 무리: 함께 천천히 떠다님
  const shoal = (groups, per, s0, s1, ya, yb, sp, spread) => {
    const L = [];
    for (let g = 0; g < groups; g++) {
      const A = R() * 6.28, y0 = ya + (yb - ya) * (g + 0.2 + 0.6 * R()) / groups, w = sp * (0.8 + 0.4 * R()) * (R() < 0.5 ? -1 : 1), k = R() * 6.28, R0 = 0.72 + 0.35 * R();
      for (let i = 0; i < per; i++) {
        const pair = per === 2 ? i - 0.5 : 0, da = pair ? pair * s1 * 2.3 : RN() * spread, dy = pair ? pair * s1 * 1.1 : RN() * spread * 0.6, dr = RN() * 0.16, s = s0 + (s1 - s0) * R(), q = R() * 6.28, q2 = 0.4 + 0.5 * R();
        L.push({ s, f(t, o) { const a = A + w * t + 0.5 * Math.sin(t * 0.09 + k) + da + 0.05 * Math.sin(t * q2 + q), r = Math.min(RM(s), Math.max(0.28, R0 + dr + 0.10 * Math.sin(t * 0.17 + k) + 0.03 * Math.sin(t * q2 * 1.3 + q))); out(o, a, r, y0 + dy + 0.5 * Math.sin(t * 0.13 + k) + 0.04 * Math.sin(t * q2 + q * 2)); } });
      }
    }
    return L;
  };
  // ── 실물 스캔 모형 · 질감
  const place = (q, i, x, y, z, s, nx, ny, nz, spin, sy = 1) => { const qn = new THREE.Quaternion().setFromUnitVectors(YUP, V3(nx, ny, nz).normalize()); qn.multiply(new THREE.Quaternion().setFromAxisAngle(YUP, spin)); M.compose(V3(x, y, z), qn, V3(s, s * sy, s)); q.setMatrixAt(i, M); };
  const load = async () => {
    const j = await (await fetch('./viewer/aq/AQ.json')).json(), b = await new Response(new Blob([Uint8Array.from(atob(j.gz), ch => ch.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const geo = n => { const e = j.m[n], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(b, e.p, e.n * 3), v => v / 32000 * e.s), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(b, e.m, e.n * 3), v => v / 120), 3)); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(new Uint16Array(b, e.u, e.n * 2), v => v / 65535), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, e.i, e.f * 3), 1)); return g; };
    const tl = new THREE.TextureLoader(), tex = async (n, srgb = true) => { const t = await tl.loadAsync('./viewer/aq/' + n + '.jpg'); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    const FISH = {
      sardine: { amp: 0.055, freq: 17, shine: 0.9, silver: 0.5, bright: 0.70, list: [...vortex(130, 0.13, 0.17, 4.6, 0.8, 1.2, 0.50, 0.35, 1.30, 1, 0.4), ...vortex(150, 0.13, 0.17, 8.6, 0.8, 1.6, 0.52, 0.35, 1.28, -1, 2.1), ...vortex(150, 0.13, 0.17, 13.6, 0.8, 1.6, 0.50, 0.35, 1.30, 1, 4.0), ...vortex(150, 0.13, 0.17, 18.6, 0.8, 1.6, 0.52, 0.35, 1.30, -1, 5.2), ...vortex(110, 0.13, 0.17, 22.6, 0.6, 0.8, 0.5, 0.4, 1.28, 1, 1.0)] },
      mackerel: { amp: 0.05, freq: 11, shine: 0.8, silver: 0.3, bright: 0.78, list: [...vortex(16, 0.25, 0.31, 7.0, 0.5, 1.8, 0.42, 0.7, 1.15, -1, 1.2), ...vortex(18, 0.25, 0.31, 15.0, 0.5, 2.4, 0.42, 0.7, 1.15, 1, 3.3)] },
      stripey: { amp: 0.035, freq: 8, shine: 0.45, list: shoal(10, 8, 0.12, 0.165, 1.2, 23, 0.10, 0.48) },
      clown: { amp: 0.06, freq: 11, shine: 0.35, list: shoal(12, 4, 0.08, 0.115, 1.5, 22, 0.05, 0.26) },
      puffer: { amp: 0.03, freq: 9, shine: 0.4, list: shoal(9, 2, 0.11, 0.145, 1.5, 22.5, 0.10, 0.22) },
      wrasse: { amp: 0.045, freq: 8, shine: 0.5, list: shoal(9, 2, 0.19, 0.25, 1.5, 23, 0.16, 0.5) },
      boarfish: { amp: 0.03, freq: 5.5, shine: 0.45, list: shoal(7, 2, 0.25, 0.34, 3, 22, 0.12, 0.4) },
      knifejaw: { amp: 0.035, freq: 5.5, shine: 0.5, list: shoal(5, 2, 0.32, 0.40, 2.5, 21, 0.15, 0.5) },
      seabream: { amp: 0.04, freq: 5.5, shine: 0.6, silver: 0.12, list: shoal(6, 2, 0.34, 0.45, 2, 22.5, 0.16, 0.5) },
      parrot: { amp: 0.04, freq: 5, shine: 0.5, bright: 1.15, list: shoal(6, 1, 0.38, 0.46, 4, 22, 0.16, 0.2) },
      amberjack: { amp: 0.04, freq: 6, shine: 0.7, silver: 0.22, list: shoal(2, 2, 0.50, 0.60, 8, 21, 0.26, 0.55) },
      lionfish: { amp: 0.018, freq: 3, shine: 0.35, list: shoal(5, 1, 0.26, 0.32, 4, 20, 0.05, 0.1) },
      ray: { mode: 2, amp: 0.10, freq: 2.2, shine: 0.5, bank: 0.55, list: [0, 1, 2].map(i => ({ s: 0.80 + 0.12 * R(), f(t, o) { const k = i * 2.4, a = k + t * 0.24 * (i % 2 ? -1 : 1); out(o, a, 0.74, [4.6, 12.6, 20.4][i] + 1.5 * Math.sin(t * 0.13 + k)); } })) },
      turtle: { mode: 4, amp: 0.26, freq: 1.9, shine: 0.35, bright: 1.1, bank: 0.35, list: [0, 1].map(i => ({ s: 0.60, f(t, o) { const k = i * 2.3 + 0.8, a = k - t * 0.17; out(o, a, 0.78, [8.2, 17.4][i] + 1.1 * Math.sin(t * 0.16 + k)); } })) },
    };
    // 바위 자리: 물기둥 벽을 감아 오르는 넓은 띠 + 맞은편 성긴 띠 + 바닥 — 산호는 모두 이 바위 위에
    const ROCK = [], bandA = y => 3.55 + 0.95 * Math.sin(y * 0.33);
    for (let y = 0.1; y < 24; y += 0.09) ROCK.push({ y, a: bandA(y) + RN() * 0.21, s: 0.40 + 0.26 * R() });
    for (let y = 0.1; y < 24; y += 0.09) if (Math.sin(y * 0.62 + 1) > 0.1) ROCK.push({ y, a: bandA(y) + 2.75 + RN() * 0.13, s: 0.30 + 0.20 * R() });
    for (let i = 0; i < 26; i++) ROCK.push({ floor: 1, a: R() * 6.2832, r: 1.35 * Math.sqrt(R()), y: 0.0, s: 0.42 + 0.3 * R() });
    const CORAL = {                                                       // [수, 작은 · 큰 크기, 색들]
      mound: [0, 0, 0, [0xffffff, 0xe8d8c8, 0xd8e0d0]], head: [0, 0, 0, [0xffffff, 0xf0dcc8]],
      polyp: [120, 0.15, 0.28, [0xffffff, 0xffd8c8, 0xe8e0c0, 0xe0c8ff]], plate: [100, 0.18, 0.33, [0xb0a478, 0xb88a78, 0x96a88a, 0xc0a8b8]], staghorn: [130, 0.20, 0.38, [0xd8b890, 0xb0a4d0, 0xe0c898, 0x9cb4c0]], star: [80, 0.13, 0.22, [0x9aa070, 0xb89a80, 0x88a090]],
      fan: [60, 0.26, 0.46, [0xc8685c, 0xb87090, 0xd89c60, 0x9a70a8]], weed: [44, 0.35, 0.75, [0xffffff, 0xf0d8b0]],
    };
    const jobs = [];
    for (const [n, o] of Object.entries(FISH)) jobs.push(tex(n).then(t => addSwim(geo(n), mat({ map: t, mode: o.mode || 1, ...o }), o.list, o.bank ?? 0.35, o.mode ? 0.5 : 0.6)));
    for (const [n, o] of Object.entries(CORAL)) jobs.push(Promise.all([tex(n), ['fan', 'weed'].includes(n) ? null : tex(n + '_n', false)]).then(([t, nt]) => {
      const rock = n === 'mound' || n === 'head', soft = n === 'fan' || n === 'weed', mine = rock ? ROCK.filter((_, i) => (i % 5 < 3) === (n === 'mound')) : null, cnt = rock ? mine.length : o[0];
      const q = inst(geo(n), mat({ map: t, nmap: nt, shine: 0.16, soft: 0.5, bright: n === 'weed' ? 1 : rock ? 1.3 : 1.05, mode: soft ? 3 : 0, amp: n === 'weed' ? 0.10 : 0.018, freq: n === 'weed' ? 0.8 : 1.1 }), cnt);
      for (let i = 0; i < cnt; i++) {
        const k = rock ? mine[i] : ROCK[Math.floor(R() * ROCK.length)], s = rock ? k.s : o[1] + (o[2] - o[1]) * R(); let x, y, z, nx, ny, nz;
        if (k.floor) { const r = rock ? k.r : Math.min(1.35, k.r + 0.1 * RN()), a = k.a + (rock ? 0 : RN() * 0.1); x = CX + r * Math.cos(a); z = CZ + r * Math.sin(a); y = rock ? -0.02 : k.s * 0.30; nx = 0.25 * RN(); ny = 1; nz = 0.25 * RN(); }
        else { const a = k.a + (rock ? 0 : RN() * 0.09), r = rock ? 1.56 : 1.54 - k.s * 0.34; x = CX + r * Math.cos(a); z = CZ + r * Math.sin(a); y = k.y + (rock ? 0 : RN() * 0.07); nx = -Math.cos(a); nz = -Math.sin(a); ny = rock ? 0.35 * R() : n === 'weed' ? 2.0 : 0.4 + 0.6 * R(); }
        place(q, i, x, y, z, s, nx, ny, nz, R() * 6.2832, rock ? 0.9 + 0.4 * R() : 1);
        if (n === 'weed') q.setColorAt(i, c.setScalar(0.7 + 0.5 * R())); else q.setColorAt(i, c.set(o[3][i % o[3].length]).multiplyScalar(0.8 + 0.35 * R()));
      }
      const A = q.instanceMatrix.array.slice(), C = q.instanceColor.array.slice(), F = q.geometry.attributes.aPh.array.slice();
      culls.push((y) => { let k = 0; for (let i = 0; i < cnt; i++) { if (Math.abs(A[i * 16 + 13] - y) > 6.5) continue; q.instanceMatrix.array.set(A.subarray(i * 16, i * 16 + 16), k * 16); q.instanceColor.array.set(C.subarray(i * 3, i * 3 + 3), k * 3); q.geometry.attributes.aPh.array[k] = F[i]; k++; } q.count = k; q.instanceMatrix.needsUpdate = q.instanceColor.needsUpdate = q.geometry.attributes.aPh.needsUpdate = true; });
    }));
    await Promise.all(jobs); api.loaded = true; cullY = -99;
  };
  { // 해파리 (위쪽): 비치는 갓 + 가는 촉수
    const JV = `${WATER} attribute float aPh; varying vec3 vW, vN, vL; varying float vT;
      void main() { vec3 p = position; vL = position; float w = uT * 2.3 + aPh * 6.2832, k = sin(w); vT = p.y; if (p.y > -0.02) { p.xz *= 1.0 + 0.10 * k * (1.0 - p.y * 1.6); p.y *= 1.0 - 0.10 * k; } else { float d = -p.y; p.x += 0.12 * d * sin(w * 0.5 - d * 3.0 + position.z * 9.0); p.z += 0.12 * d * cos(w * 0.45 - d * 2.6 + position.x * 9.0); }
      vec4 q = instanceMatrix * vec4(p, 1.0); vW = q.xyz; vN = normalize(mat3(instanceMatrix) * normal); vec4 mvPosition = modelViewMatrix * q; gl_Position = projectionMatrix * mvPosition;
      }`;
    const JF = bell => `${WATER} varying vec3 vW, vN, vL; varying float vT;
      void main() {
      vec3 V = normalize(uCam - vW); float nv = abs(dot(normalize(vN), V)), rim = pow(1.0 - nv, 2.0);
      ${bell ? `float r = length(vL.xz), an = atan(vL.z, vL.x); float lob = 0.0; for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + 0.4; vec2 c = 0.17 * vec2(cos(a), sin(a)); float d = abs(length(vL.xz - c) - 0.085); lob += exp(-d * d * 4200.0); } float ray = 0.5 + 0.5 * cos(an * 32.0); float k = 0.045 + 0.40 * rim + 0.05 * ray * smoothstep(0.2, 0.48, r) + 0.30 * lob; vec3 c = mix(vec3(0.55, 0.80, 0.95), vec3(0.95, 0.80, 0.95), min(1.0, lob));` : `float k = 0.22 * smoothstep(-1.5, -0.05, vT); vec3 c = vec3(0.70, 0.86, 0.96);`}
      float d = wet(uCam, vW); c *= exp(-vec3(0.26, 0.105, 0.08) * d); gl_FragColor = vec4(c * 1.05, min(0.9, k * 1.7) * exp(-d * 0.12));
      gl_FragColor.rgb *= uK; if (!(dot(gl_FragColor.rgb, vec3(1.0)) < 1e4)) gl_FragColor.rgb = waterCol(8.0) * uK; gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.0));
      }`;
    const jm = bell => new THREE.ShaderMaterial({ uniforms: U, vertexShader: JV, fragmentShader: JF(bell), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const n = 12, g = new THREE.SphereGeometry(0.5, 40, 14, 0, 6.2832, 0, 1.45); g.scale(1, 0.72, 1); g.translate(0, -0.04, 0);
    const tg = new THREE.BufferGeometry(), tp = []; for (let k = 0; k < 44; k++) { const a = k / 44 * 6.2832, rr = 0.47, ln = 0.35 + 0.5 * R(), w = 0.0035; for (let j2 = 0; j2 < 8; j2++) { const y = -0.03 - ln * j2 / 8, y2 = -0.03 - ln * (j2 + 1) / 8, x = rr * Math.cos(a), z = rr * Math.sin(a), tx = -Math.sin(a) * w, tz = Math.cos(a) * w; tp.push(x - tx, y, z - tz, x + tx, y, z + tz, x - tx, y2, z - tz, x + tx, y, z + tz, x + tx, y2, z + tz, x - tx, y2, z - tz); } }
    for (let k = 0; k < 4; k++) { const a = k * 1.5708 + 0.4; for (let j2 = 0; j2 < 10; j2++) { const y = -0.02 - 0.11 * j2, y2 = y - 0.11, w = 0.05 * (1 - j2 / 11) * (1 + 0.35 * Math.sin(j2 * 2.1)), x = 0.07 * Math.cos(a), z = 0.07 * Math.sin(a), tx = -Math.sin(a) * w, tz = Math.cos(a) * w; tp.push(x - tx, y, z - tz, x + tx, y, z + tz, x - tx, y2, z - tz, x + tx, y, z + tz, x + tx, y2, z + tz, x - tx, y2, z - tz); } }
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.computeVertexNormals();
    const q = inst(g, jm(true), n), q2 = inst(tg, jm(false), n); q2.geometry.attributes.aPh.array.set(q.geometry.attributes.aPh.array); q.renderOrder = q2.renderOrder = 3.5;
    const J = []; for (let i = 0; i < n; i++) J.push({ a: R() * 6.28, r: 0.25 + 0.7 * R(), y: 13 + R() * 10.5, s: 0.16 + 0.16 * R(), k: R() * 6.28, tl: RN() * 0.25 });
    movers.push(t => { J.forEach((o, i) => { const a = o.a + t * 0.025, y = o.y + 0.6 * Math.sin(t * 0.18 + o.k); M.compose(V3(CX + o.r * Math.cos(a), y, CZ + o.r * Math.sin(a)), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tl + 0.1 * Math.sin(t * 0.3 + o.k), 0, o.tl)), V3(o.s, o.s, o.s)); q.setMatrixAt(i, M); q2.setMatrixAt(i, M); }); q.instanceMatrix.needsUpdate = q2.instanceMatrix.needsUpdate = true; });
  }
  { // ── 물방울 줄기 · 떠다니는 알갱이
    const n = 130, q = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0x9fd4e2, transparent: true, opacity: 0.3, depthWrite: false }), n); q.frustumCulled = false; q.raycast = () => {}; grp.add(q);
    const Bb = []; for (let i = 0; i < n; i++) { const a = (i % 3) * 2.1 + 0.5; Bb.push({ x: CX + 0.9 * Math.cos(a), z: CZ + 0.9 * Math.sin(a), y: R() * H, v: 0.32 + 0.22 * R(), s: 0.004 + 0.011 * R() * R(), k: R() * 6.28, w: 0.03 + 0.07 * R() }); }
    movers.push(t => { Bb.forEach((b, i) => { const y = (b.y + t * b.v) % H, s = b.s * (0.8 + 0.6 * y / H); M.makeScale(s, s * 0.85, s); M.setPosition(b.x + b.w * Math.sin(t * 2 + b.k + y), Y0 + y, b.z + b.w * Math.cos(t * 1.7 + b.k + y)); q.setMatrixAt(i, M); }); q.instanceMatrix.needsUpdate = true; });
    const sn = 900, sp = new Float32Array(sn * 3); for (let i = 0; i < sn; i++) { const a = R() * 6.2832, r = 1.5 * Math.sqrt(R()); sp[i * 3] = CX + r * Math.cos(a); sp[i * 3 + 1] = Y0 + R() * H; sp[i * 3 + 2] = CZ + r * Math.sin(a); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const pts = new THREE.Points(sg, new THREE.PointsMaterial({ map: (() => { const k = document.createElement('canvas'); k.width = k.height = 32; const x = k.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(k); })(), color: 0xbfe6ee, size: 0.007, transparent: true, opacity: 0.28, depthWrite: false })); pts.frustumCulled = false; pts.raycast = () => {}; pts.renderOrder = 3.2; grp.add(pts);
  }
  // ── 물: 뒤쪽 깊은 물빛(안쪽 면) + 앞쪽 유리 반짝임(바깥 면) + 수면 + 벽에 어른거리는 물빛
  const CV = `varying vec3 vW, vN;
    void main() { vec4 w = vec4(position, 1.0); vW = w.xyz; vN = normalize(normal); vec4 mvPosition = modelViewMatrix * w; gl_Position = projectionMatrix * mvPosition;
    }`;
  const shell = (geo, frag, o) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: CV, fragmentShader: `${WATER}
      varying vec3 vW, vN;
      void main() {
      vec3 V = normalize(uCam - vW); float h = clamp((vW.y - uY0) / uH, 0.0, 1.0); float an = atan(vW.z - (${CZ.toFixed(3)}), vW.x - ${CX.toFixed(3)});
      ${frag}
      gl_FragColor.rgb *= uK; if (!(dot(gl_FragColor.rgb, vec3(1.0)) < 1e4)) gl_FragColor.rgb = waterCol(8.0) * uK; gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.0));
      }`, transparent: true, depthWrite: false, ...o }));
    m.raycast = () => {}; grp.add(m); return m;
  };
  const cyl = r => { const g = new THREE.CylinderGeometry(r, r, H, 72, 1, true); g.translate(CX, Y0 + H / 2, CZ); return g; };
  shell(cyl(RW), `vec3 c = waterCol(vW.y) * 1.35; float ray = pow(0.5 + 0.5 * sin(an * 5.0 + sin(uT * 0.21) * 1.4 + vW.y * 0.06), 4.0) + 0.6 * pow(0.5 + 0.5 * sin(an * 9.0 - uT * 0.16), 6.0); c += vec3(0.006, 0.030, 0.038) * ray * smoothstep(0.1, 1.0, h); c = under(c, uCam, vW); gl_FragColor = vec4(c, 1.0);`, { side: THREE.BackSide, depthWrite: true }).renderOrder = 1;
  shell(cyl(1.585), `float nv = abs(dot(normalize(vN), V)); float f = pow(1.0 - nv, 3.0); float st = smoothstep(0.985, 1.0, sin(an * 3.0 + 0.9)) * 0.10; vec3 c = mix(vec3(0.02, 0.16, 0.22), vec3(0.55, 0.85, 0.95), f); gl_FragColor = vec4(c + st, 0.05 + 0.24 * f + st);`, { side: THREE.FrontSide }).renderOrder = 4;
  const top = new THREE.CircleGeometry(RW, 48); top.rotateX(-Math.PI / 2); top.translate(CX, Y1, CZ);
  shell(top, `float k = caus(vW.xz * 5.0); gl_FragColor = vec4(mix(vec3(0.12, 0.5, 0.6), vec3(0.8, 1.0, 1.0), k), 0.75);`, { side: THREE.DoubleSide }).renderOrder = 3;
  const wallGlow = shell(cyl(2.8), `float k = caus(vec2(an * 8.5, vW.y * 2.9)) + 0.5 * caus(vec2(an * 5.0 + 3.0, vW.y * 1.8 + 5.0)); gl_FragColor = vec4(vec3(0.008, 0.034, 0.040) * k * (0.5 + 0.4 * h), 1.0);`, { side: THREE.BackSide, blending: THREE.AdditiveBlending }); wallGlow.renderOrder = 2;
  { // 빛줄기 (수면에서 내려옴) · 수조를 두른 금속 테 + 푸른 띠 조명
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128; const g = cv.getContext('2d'), a = g.createLinearGradient(0, 0, 0, 128); a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 32, 128); g.globalCompositeOperation = 'destination-in'; const b = g.createLinearGradient(0, 0, 32, 0); b.addColorStop(0, 'rgba(0,0,0,0)'); b.addColorStop(0.5, 'rgba(0,0,0,1)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(0, 0, 32, 128);
    const tx = new THREE.CanvasTexture(cv), rays = [];
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34 + 0.3 * R(), 15), new THREE.MeshBasicMaterial({ map: tx, color: 0x8fe4ff, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); const an = R() * 6.28, r = 0.75 * R(); m.position.set(CX + r * Math.cos(an), Y1 - 7.5, CZ + r * Math.sin(an)); m.rotation.set(0, R() * 3.14, (R() - 0.5) * 0.07); m.userData = { o: 0.035 + 0.05 * R(), k: R() * 6.28 }; m.renderOrder = 3; m.raycast = () => {}; grp.add(m); rays.push(m); }
    movers.push(t => rays.forEach(m => { m.rotation.y = m.userData.k + t * 0.08; m.material.opacity = m.userData.o * (0.6 + 0.4 * Math.sin(t * 0.6 + m.userData.k)); }));
    const ms = new THREE.MeshStandardMaterial({ color: 0x6c7a80, metalness: 0.2, roughness: 0.5 }), led = new THREE.MeshBasicMaterial({ color: 0x7fe6ff });
    for (let i = 0; i <= 8; i++) { const y = i * 2.8 + 0.05, a1 = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.035, 64, 1, true), ms); a1.position.set(CX, y, CZ); const l = new THREE.Mesh(new THREE.TorusGeometry(1.604, 0.008, 6, 72), led); l.rotation.x = Math.PI / 2; l.position.set(CX, y + 0.02, CZ); a1.raycast = l.raycast = () => {}; grp.add(a1, l); }
  }
  const inv = M4.clone().invert(), api = { group: grp, CX, CZ, loaded: false, ready: null, U,
    // cam = 세계 좌표 카메라 자리. 눈높이 ± 7m 의 물고기 · 산호만 그림 (물이 빛을 먹어 그 너머는 안 보임)
    update(dt, cam) { U.uT.value += dt; U.uCam.value.copy(cam).applyMatrix4(inv); eyeY = Math.max(0.5, Math.min(24.5, U.uCam.value.y)); if (Math.abs(eyeY - cullY) > 1.2) { cullY = eyeY; for (const f of culls) f(eyeY); } for (const f of movers) f(U.uT.value); },
    near(cam) { const p = inv && P3.copy(cam).applyMatrix4(inv); return Math.hypot(p.x - CX, p.z - CZ) < 9 && p.y > -2 && p.y < 28; },
    // 모형에 들어 있는 원래 수조(푸른 물 · 유리)의 삼각형을 뺌
    hideOld(root) { let cut = 0; const a = V3(0, 0, 0); root.updateMatrixWorld(true); root.traverse((o) => { if (!o.isMesh || !(/__glass(__|$)/.test(o.name) || /^(water|glass)$/.test(o.material?.name || ""))) return; const g = o.geometry, p = g.attributes.position, ix = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i), keep = []; let n = 0; const m = inv.clone().multiply(o.matrixWorld);
      for (let i = 0; i < ix.length; i += 3) { let inn = true; for (let j = 0; j < 3 && inn; j++) { a.fromBufferAttribute(p, ix[i + j]).applyMatrix4(m); if (Math.hypot(a.x - CX, a.z - CZ) > 1.66) inn = false; } if (inn) n++; else keep.push(ix[i], ix[i + 1], ix[i + 2]); }
      if (n) { g.setIndex(keep); cut += n; } }); return cut; } };
  api.ready = load().catch((e) => { console.warn("[발표] 수조 자료를 못 읽음", e); });
  return api;
}
