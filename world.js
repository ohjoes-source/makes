// 발표 화면 — 사이트 · 동 · 브릿지 · 도킹 · 주거동을 불러와 그리기 좋게 정리.
//   · glb 는 Y 위 (사이트 x, z, −y) 그대로. 사이트 좌표로 된 자료(중심선 · 셸 · 주거동 모양)는 s2w 로 바꿈.
//   · 우리 모델(동 · 브릿지 · 도킹)은 재질 종류(칠 · 금속 · 유리)마다 한 메시로 합침 — G동 2,799 개 메시 → 3 개 (그리기 호출이 렉의 큰 원인).
//   · 사이트 레이어는 이름으로 나눠 절차 재질 (대지 · 도로 · 보도 · 건물 · 나무), 바다 판은 숨기고 바다 셰이더로, 호수 · 하천은 윗면만 물로.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { procMaterial, paintMaterial, metalMaterial, glassMaterial, archMaterial } from "./materials.js";

export const s2w = (x, y, z) => new THREE.Vector3(x, z, -y);

const loader = new GLTFLoader();
export async function loadGLB(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const total = +res.headers.get("Content-Length") || 0;
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes?.(value.length, total); }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  const g = await loader.parseAsync(buf.buffer, "");
  g.scene.updateMatrixWorld(true);
  return g.scene;
}

// ── 사이트 레이어 → 종류 ──
export function siteKind(name) {
  if (/바다/.test(name)) return "sea";
  if (/호수|하천/.test(name)) return "lake";
  if (/나무|식재/.test(name)) return "tree";
  if (/건물/.test(name)) return "bldg";
  if (/인도|보도/.test(name)) return "walk";
  if (/도로/.test(name)) return "road";
  return "ground";
}

// ── '시냅스 빨강' — B동 캐노피 · 브릿지 레일 · 캐노피 연장 · G동 철골 · 차고지 레일 · 동의 빨간 매스 = 계획 색 sRGB (239, 96, 96) 하나 ──
//   B동 · A ~ I 동 glb 는 이 색을 선형 값으로 바르게 적었는데, 브릿지 · 도킹 · G동 철골 · 차고지 glb 는 sRGB 숫자(0.94, 0.38, 0.38)를 선형 칸에 그대로 넣어
//   화면에서 분홍(247, 165, 165)으로 보였음 (2026-11-26 사용자: 캐노피 빨강과 브릿지 빨강이 다름) → 둘 다 이 색 · 같은 재료(종류 8 반광 도장 강판)로.
export const SYN_RED = new THREE.Color().setRGB(239 / 255, 96 / 255, 96 / 255, THREE.SRGBColorSpace);
export function isSynRed(c) {
  const near = (r, g, b) => Math.abs(c.r - r) < 0.04 && Math.abs(c.g - g) < 0.04 && Math.abs(c.b - b) < 0.04;
  return near(SYN_RED.r, SYN_RED.g, SYN_RED.b) || near(239 / 255, 96 / 255, 96 / 255);
}
// ── 우리 모델 재질 종류 ──
function classOf(mat, meshName) {
  const nm = `${mat?.name || ""} ${meshName || ""}`;
  const c = mat?.color || new THREE.Color(1, 1, 1);
  const op = mat?.opacity ?? 1;
  // 철골 · 프레임은 레이어 경로에 '유리'가 들어 있어도 유리가 아님 (G동 '08_유리유토피아::철골_프레임' 이 유리 재질로 그려지던 것)
  if (/철골|프레임|frame/i.test(nm) && op >= 0.9 && !mat?.transparent) return isSynRed(c) || c.getHSL({}).s > 0.3 ? "paint" : "metal";
  if (/유리|glass|창호|커튼월/i.test(nm) || op < 0.9 || mat?.transparent) return "glass";
  const hsl = {}; c.getHSL(hsl);
  if (c.b > c.r + 0.12 && c.b > 0.25 && hsl.s > 0.2) return "glass";            // 푸른 색 = 유리로 그린 것
  if (/금속|철골|스틸|metal|steel/i.test(nm) && hsl.s < 0.2) return "metal";
  return "paint";
}
// 재료 종류 (materials.js archMaterial 의 aKind): 0 칠한 콘크리트(기본) · 1 노출 콘크리트 · 2 칠한 철판 · 3 강철/알루미늄 · 4 나무 · 5 흰 미장 · 6 천 · 7 매끈한 흰 칠 · 8 광택 도장
//   · 9 짙은 세라믹 타일 · 10 켜 쌓은 석재 · 11 벽돌 · 테라코타 · 12 잔디 · 녹화  (9 ~ 12 = 확정 주거동 대안 32개의 외장 — 주거동타입.3dm 재질 레이어, 2026-11-26)
// 레이어 이름이 먼저, 없으면 색 · 동 (계획 색은 그대로 — 질감 · 거칠기 · 금속성만)
//   · 13 흰 자기 타일 (수산 점포 · 횟집 · 화장실)
// 브릿지 시장: 상가 종류마다 재료 · 색 (레이어 '시장 · <종류>' — 2026-11-26 사용자: 상가마다 특색 있는 인테리어 · 재질).
//   참고 = 노량진 · 자갈치 수산시장(흰 타일 · 스테인리스 · 푸른 수조), 전통시장 건어물전(나무 진열 · 함석), 포장마차(주황 천막), 율포 우암길 횟집 거리(검은 외장 패널 · 큰 간판 — 로드뷰 2025-01),
//   골목 카페(붉은 벽돌 · 나무), 공방(합판 · 노출 콘크리트), 갤러리(흰 벽). [종류, 색 sRGB] — 색을 안 적으면 모델 색 그대로.
const MARKET = [
  [/수산 점포/, 13, [0.9, 0.93, 0.94]], [/초장집|횟집/, 13, [0.74, 0.85, 0.9]], [/서비스|화장실/, 13, [0.82, 0.84, 0.83]],
  [/건어물|잡화/, 4, [0.66, 0.48, 0.32]], [/좌판 노점/, 2, [0.25, 0.43, 0.5]], [/포장마차|분식/, 6, [0.86, 0.4, 0.12]],
  [/카페|식당/, 11, [0.56, 0.3, 0.22]], [/공방/, 4, [0.74, 0.6, 0.42]], [/갤러리|쇼룸/, 7, [0.95, 0.95, 0.93]],
  [/복층 상가 밝게/, 2, [0.72, 0.73, 0.74]], [/복층 상가 어둡게/, 2, [0.1, 0.105, 0.115]], [/복층 상가/, 2, [0.19, 0.2, 0.22]],
  [/소형 상점/, 5, [0.9, 0.83, 0.6]], [/상점/, 5, [0.76, 0.86, 0.8]], [/키오스크/, 2, [0.15, 0.36, 0.3]],
  [/진열대/, 4, [0.78, 0.62, 0.44]], [/평상/, 4, [0.68, 0.52, 0.34]], [/나무 루버/, 4, [0.6, 0.43, 0.27]], [/이벤트 · 나무/, 4, [0.62, 0.45, 0.3]],
  [/셔터/, 3, [0.62, 0.64, 0.66]], [/색 빨강/, 2, [0.72, 0.2, 0.16]], [/흰 판/, 7, null], [/노출콘크리트|골조/, 1, null],
];
export function marketOf(name) { if (!/시장 ·|이벤트 · 나무/.test(name || "")) return null; for (const r of MARKET) if (r[0].test(name)) return r; return null; }
export function kindOf(name, c, dong = "") {
  const nm = name || "";
  { const mk = marketOf(nm); if (mk) return mk[1]; }
  if (/패브릭|fabric|커튼|소파|침구|쿠션/i.test(nm)) return 6;
  // 확정 주거동 대안의 외장 레이어 (이름이 먼저 — '금속 판 (티타늄)' = 아래 금속 3 · '종이관 · 밝은 나무' = 아래 나무 4 로 감)
  if (dong === "house") {
    if (/옥상 정원|잔디|녹화/.test(nm)) return 12;
    if (/벽돌|테라코타/.test(nm)) return 11;
    if (/석재 켜/.test(nm)) return 10;
    if (/타일|석재/.test(nm)) return 9;
    if (/흰 외장|GRC/.test(nm)) return 7;
    if (/색 패널/.test(nm)) return 2;
  }
  if (/목재|나무|wood|데크|마루|루버|가구 \(나무|오크/i.test(nm)) return 4;
  if (/욕실|칸막이|등갓|흰색\)/.test(nm)) return 7;
  if (/스테인리스|알루미늄|창틀|레일|금속|강철|철골|스틸|steel|metal|발판|연결부|회전축|엘리베이터|회전계단|배관|난간|프레임/i.test(nm)) {
    const hsl = {}; c.getHSL(hsl); return hsl.s > 0.35 ? 2 : 3;
  }
  if (/머리칸/.test(nm)) return 2;
  if (/노출|콘크리트|concrete|코어 벽|프리캐스트|슬라브|바닥판|계단실 바닥/i.test(nm)) return 1;
  if (/미장|stucco/i.test(nm)) return 5;
  const hsl = {}; c.getHSL(hsl);
  const red = hsl.s > 0.35 && (hsl.h < 0.06 || hsl.h > 0.93);
  if (red) return dong === "B" ? 8 : 2;                       // B동 캐노피 = 광택 도장, 나머지 빨강 = 칠한 철판 (D 개인적 건물 · F 외골격 · G 철골)
  if (hsl.s > 0.3) return 2;                                   // 그 밖의 진한 색 = 칠한 패널
  if (dong === "H" && hsl.l > 0.6) return 5;                   // H 산토리니 = 흰 미장
  if (dong === "I" && hsl.l > 0.45) return 1;                  // I 규격 유닛 = 프리캐스트 콘크리트
  return 0;
}
const COLOR_GAIN = 0.8;    // 흰 칠(250) → 실제 흰 페인트 반사율쯤 (너무 하얗게 날아가지 않게)

// 여러 메시 → 종류마다 하나 (위치 · 법선 · 색). 월드 변환을 구워 넣음.
export function mergeByClass(root, { colorGain = COLOR_GAIN, keep, dong = "" } = {}) {
  const buckets = { paint: [], metal: [], glass: [] };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (keep && !keep(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = o.geometry.groups?.length && Array.isArray(o.material) ? o.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const g of groups) {
      const m = mats[g.materialIndex ?? 0] || mats[0];
      buckets[classOf(m, o.name)].push({ o, m, g });
    }
  });
  const out = {};
  for (const [k, list] of Object.entries(buckets)) if (list.length) out[k] = bake(list, colorGain, dong);
  return out;
}
const _n = new THREE.Vector3(), _p = new THREE.Vector3(), _nm = new THREE.Matrix3();
function bake(list, gain, dong = "") {
  let nv = 0, ni = 0;
  for (const { o, g } of list) {
    const geo = o.geometry, idx = geo.index, cnt = idx ? Math.min(g.count, idx.count - g.start) : Math.min(g.count, geo.attributes.position.count - g.start);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    nv += idx ? geo.attributes.position.count : cnt; ni += cnt;
  }
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), C = new Uint8Array(nv * 3), I = new Uint32Array(ni), Kd = new Uint8Array(nv);
  let vo = 0, io = 0;
  for (const { o, m, g } of list) {
    const geo = o.geometry, idx = geo.index, pos = geo.attributes.position, nor = geo.attributes.normal;
    _nm.getNormalMatrix(o.matrixWorld);
    const col = (m?.color || new THREE.Color(1, 1, 1)).clone();
    { const mk = marketOf(`${m?.name || ""} ${o.name || ""}`); if (mk && mk[2]) col.setRGB(mk[2][0], mk[2][1], mk[2][2], THREE.SRGBColorSpace); }
    const syn = isSynRed(col); if (syn) col.copy(SYN_RED);                     // 시냅스 빨강 — 어느 모델이든 같은 색 · 같은 재료
    col.multiplyScalar(gain);
    const cr = Math.round(Math.min(1, col.r) * 255), cg = Math.round(Math.min(1, col.g) * 255), cb = Math.round(Math.min(1, col.b) * 255);
    const kd = syn ? (dong === "dock" ? 14 : 8) : kindOf(`${m?.name || ""} ${o.name || ""}`, m?.color || new THREE.Color(1, 1, 1), dong), v0 = vo;
    const vc = geo.attributes.color;
    if (idx) {
      const n = pos.count, base = vo;
      for (let i = 0; i < n; i++) {
        const q = (vo + i) * 3;
        _p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); P[q] = _p.x; P[q + 1] = _p.y; P[q + 2] = _p.z;
        _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize(); Nn[q] = _n.x; Nn[q + 1] = _n.y; Nn[q + 2] = _n.z;
        if (vc) { C[(vo + i) * 3] = Math.round(vc.getX(i) * cr); C[(vo + i) * 3 + 1] = Math.round(vc.getY(i) * cg); C[(vo + i) * 3 + 2] = Math.round(vc.getZ(i) * cb); }
        else { C[(vo + i) * 3] = cr; C[(vo + i) * 3 + 1] = cg; C[(vo + i) * 3 + 2] = cb; }
      }
      const end = Math.min(g.start + g.count, idx.count);
      for (let i = g.start; i < end; i++) I[io++] = base + idx.getX(i);
      vo += n;
    } else {
      const end = Math.min(g.start + g.count, pos.count);
      for (let i = g.start; i < end; i++) {
        const q = vo * 3;
        _p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); P[q] = _p.x; P[q + 1] = _p.y; P[q + 2] = _p.z;
        _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize(); Nn[q] = _n.x; Nn[q + 1] = _n.y; Nn[q + 2] = _n.z;
        C[vo * 3] = cr; C[vo * 3 + 1] = cg; C[vo * 3 + 2] = cb;
        I[io++] = vo++;
      }
    }
    Kd.fill(kd, v0, vo);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("aKind", new THREE.BufferAttribute(Kd.subarray(0, vo), 1));
  geo.setAttribute("position", new THREE.BufferAttribute(P.subarray(0, vo * 3), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(Nn.subarray(0, vo * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(C.subarray(0, vo * 3), 3, true));
  geo.setIndex(new THREE.BufferAttribute(I.subarray(0, io), 1));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

// 공용 재질 (같은 재질을 여러 메시가 같이 씀 — 셰이더 하나)
export const MATS = {};
export function mats() {
  if (!MATS.paint) {
    Object.assign(MATS, {
      paint: paintMaterial(), metal: metalMaterial(), glass: glassMaterial(), paintBridge: archMaterial("bridge"), paintHouse: archMaterial("house"),
      ground: procMaterial("ground"), road: procMaterial("road"), walk: procMaterial("walk"), bldg: procMaterial("bldg"), tree: procMaterial("tree"),
    });
  }
  return MATS;
}

// 넓게 퍼진 합친 메시(2km 브릿지 등)를 땅 칸(cell m)마다 나눔 — 하나로 두면 화면 · 그림자 칸마다 통째로 그려짐(잘라 내기가 안 먹음).
//   2026-11-26 FPS 점검: 그림자 패스 삼각형 1,770만 중 '모델' 800만 — 대부분 화면 밖 · 그림자 칸 밖의 브릿지였음.
export function splitByCell(geo, cell = 140) {
  const bb = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
  if (Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) < cell * 1.4 || !geo.index) return [geo];
  const pos = geo.attributes.position.array, idx = geo.index.array, groups = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const cx = Math.floor((pos[a] + pos[b] + pos[c]) / 3 / cell), cz = Math.floor((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 / cell);
    const k = cx * 100003 + cz; let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(t);
  }
  if (groups.size < 2) return [geo];
  const out = [], names = Object.keys(geo.attributes);
  for (const tris of groups.values()) {
    const remap = new Map(), I = new Uint32Array(tris.length * 3); let nv = 0;
    for (let q = 0; q < tris.length; q++) for (let e = 0; e < 3; e++) { const v = idx[tris[q] + e]; let r = remap.get(v); if (r === undefined) { r = nv++; remap.set(v, r); } I[q * 3 + e] = r; }
    const g = new THREE.BufferGeometry();
    for (const nm of names) {
      const src = geo.attributes[nm], s = src.itemSize, arr = new src.array.constructor(nv * s);
      for (const [v, r] of remap) for (let k = 0; k < s; k++) arr[r * s + k] = src.array[v * s + k];
      g.setAttribute(nm, new THREE.BufferAttribute(arr, s, src.normalized));
    }
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingBox(); g.computeBoundingSphere();
    out.push(g);
  }
  geo.dispose();
  return out;
}

// 그림자용 성긴 모양: 점을 q m 격자로 묶음 (점 묶기 — 면이 없어진 세모는 버림). 중간 · 먼 그림자 칸(한 화소 0.36 ~ 1.5m)에는 이것으로 충분.
export function clusterGeometry(geo, q = 0.4) {
  const P = geo.attributes.position.array, I = geo.index ? geo.index.array : null, nv = P.length / 3;
  const map = new Map(), rep = new Int32Array(nv), out = []; let n = 0;
  for (let v = 0; v < nv; v++) {
    const ix = Math.round(P[v * 3] / q) + 16384, iy = Math.round(P[v * 3 + 1] / q) + 2048, iz = Math.round(P[v * 3 + 2] / q) + 16384;
    const key = (ix * 4096 + iy) * 32768 + iz;
    let r = map.get(key); if (r === undefined) { r = n++; map.set(key, r); out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
    rep[v] = r;
  }
  const tri = [], nt = I ? I.length : nv;
  for (let t = 0; t < nt; t += 3) {
    const a = rep[I ? I[t] : t], b = rep[I ? I[t + 1] : t + 1], c = rep[I ? I[t + 2] : t + 2];
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(out), 3));
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(tri) : new Uint16Array(tri), 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// 브릿지 꼭짓점마다 다리를 따라간 거리 s · 중심선에서 옆으로 u (m) — 보행로 포장 · 판 이음이 다리 방향을 따라 놓이게 (2026-12-09)
// 굽은 띠(둥지 캐노피 → 브릿지)의 면마다 꺾인 빛을 매끈하게: 같은 자리 꼭짓점의 면 법선을 넓이로 모음, 60° 넘게 꺾인 모서리는 그대로 (2026-12-13)
export function smoothNormals(geo, cos = 0.5, eps = 0.004) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count, F = new Float32Array(n), U = new Float32Array(n), N = new Float32Array(n * 3), map = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); c.fromBufferAttribute(P, i + 2).sub(a); b.cross(c); const l = b.length() || 1; F[i] = b.x; F[i + 1] = b.y; F[i + 2] = b.z; U[i] = b.x / l; U[i + 1] = b.y / l; U[i + 2] = b.z / l; }
  const K = (i) => Math.round(P.getX(i) / eps) + "," + Math.round(P.getY(i) / eps) + "," + Math.round(P.getZ(i) / eps); const ks = new Array(n); for (let i = 0; i < n; i++) { const k = ks[i] = K(i), q = map.get(k); q ? q.push(i) : map.set(k, [i]); }
  for (let i = 0; i < n; i++) { const t = i - (i % 3); let x = 0, y = 0, z = 0; for (const j of map.get(ks[i])) { const o = j - (j % 3); if (U[o] * U[t] + U[o + 1] * U[t + 1] + U[o + 2] * U[t + 2] > cos) { x += F[o]; y += F[o + 1]; z += F[o + 2]; } } const l = Math.hypot(x, y, z); if (l > 1e-12) { N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; } else { N[i * 3] = U[t]; N[i * 3 + 1] = U[t + 1]; N[i * 3 + 2] = U[t + 2]; } }
  g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); return g;
}
export function bridgeSU(geo, line) {
  const n = line.length, X = new Float64Array(n), Z = new Float64Array(n), S = new Float64Array(n), G = new Map(), key = (a, b) => a * 10007 + b;
  for (let i = 0; i < n; i++) { X[i] = line[i][0]; Z[i] = -line[i][1]; S[i] = i ? S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]) : 0; const a = Math.floor(X[i] / 12), b = Math.floor(Z[i] / 12); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const k = key(a + p, b + q); let g = G.get(k); if (!g) G.set(k, (g = [])); g.push(i); } }
  const P = geo.attributes.position, A = new Float32Array(P.count * 3); let last = 1e9, lz = 1e9, o = 0;
  for (let v = 0; v < P.count; v++) { const x = P.getX(v), z = P.getZ(v);
    if (Math.abs(x - last) < 1e-4 && Math.abs(z - lz) < 1e-4) { A[v * 3] = A[o * 3]; A[v * 3 + 1] = A[o * 3 + 1]; A[v * 3 + 2] = A[o * 3 + 2]; continue; }
    last = x; lz = z; o = v; const g = G.get(key(Math.floor(x / 12), Math.floor(z / 12))); if (!g) continue; let b = -1, bd = 1e9; for (const i of g) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
    let rs = 0, ru = 0, rd = 1e9; for (const i of [b - 1, b]) { if (i < 0 || i + 1 >= n) continue; const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l2 = dx * dx + dz * dz || 1e-9, t0 = ((x - X[i]) * dx + (z - Z[i]) * dz) / l2, t = i === 0 && b === 0 ? Math.min(1, t0) : i === n - 2 && b === n - 1 ? Math.max(0, t0) : Math.max(0, Math.min(1, t0)), px = X[i] + dx * t - x, pz = Z[i] + dz * t - z, d = px * px + pz * pz; if (d < rd) { rd = d; rs = S[i] + t * Math.sqrt(l2); ru = Math.sign(dx * -pz - dz * -px) * Math.sqrt(d); } }
    A[v * 3] = rs; A[v * 3 + 1] = ru; A[v * 3 + 2] = 1; }
  geo.setAttribute("aSU", new THREE.BufferAttribute(A, 3)); return geo;
}
export function meshesFromBuckets(b, name) {
  const M = mats(), out = [];
  for (const [k, geo0] of Object.entries(b)) {
    const isBridge = /^[LD]\d/.test(name || "");                          // 브릿지 · 도킹 = 프리캐스트 콘크리트 + 데크 블록
    const parts = splitByCell(geo0);
    parts.forEach((geo, i) => {
      const m = new THREE.Mesh(geo, k === "paint" && isBridge ? M.paintBridge : M[k]);
      m.name = parts.length > 1 ? `${name} ${k} ${i}` : `${name} ${k}`; m.castShadow = k !== "glass"; m.receiveShadow = true;
      if (k === "glass") m.renderOrder = 10;
      out.push(m);
    });
  }
  return out;
}

// 사이트 · 동 조각 glb → 종류별 메시 (절차 재질). 바다는 버리고, 호수 · 하천은 윗면만 (물 재질은 바깥에서 줌)
export function siteMeshes(scene, lakeMat) {
  const M = mats(), out = [], lakes = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const nm = `${o.name} ${o.parent?.name || ""} ${o.material?.name || ""}`;
    const kind = siteKind(nm);
    if (kind === "sea") return;
    const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!["position", "normal"].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (kind === "lake") {
      const top = upFaces(geo, 0.8);
      if (top) { const m = new THREE.Mesh(top, lakeMat); m.name = "호수 · 하천"; m.userData.stream = /하천/.test(nm); m.userData.src = o.name; lakes.push(m); }   // 하천 = 지형이 땅 아래로 파서 새 물 판으로 (terrain.js)
      return;
    }
    const m = new THREE.Mesh(geo, M[kind]); m.name = `${kind}:${o.name}`; m.userData.kind = kind;
    m.castShadow = kind !== "walk" && kind !== "road"; m.receiveShadow = true;
    if (kind === "road" || kind === "walk") { m.material = M[kind]; }
    out.push(m);
  });
  return { meshes: out, lakes };
}
function upFaces(geo, minY) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    if (n.y > minY || n.y < -minY) for (const v of [a, b, c]) keep.push(v.x, v.y + 0.02, v.z);
  }
  if (!keep.length) return null;
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3)); out.computeVertexNormals();
  return out;
}

// A동처럼 매스 프로세스 외피 셸 (면 = 고리 목록, 사이트 좌표) → 메시
export function shellGeometry(pieces) {
  const pos = [], idx = [];
  for (const faces of pieces) for (const f of faces) {
    const rings = f.rings; if (!rings?.length) continue;
    const P = rings[0]; let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const n = new THREE.Vector3(nx, ny, nz).normalize();
    const u = Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1).cross(n).normalize() : new THREE.Vector3(1, 0, 0).cross(n).normalize();
    const w = new THREE.Vector3().crossVectors(n, u);
    const to2 = (q) => new THREE.Vector2(q[0] * u.x + q[1] * u.y + q[2] * u.z, q[0] * w.x + q[1] * w.y + q[2] * w.z);
    const base = pos.length / 3;
    for (const q of rings.flat()) pos.push(q[0], q[2], -q[1]);
    const tris = THREE.ShapeUtils.triangulateShape(rings[0].map(to2), rings.slice(1).map((r) => r.map(to2)));
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  const n = ng.attributes.position.count, C = new Uint8Array(n * 3).fill(0);
  for (let i = 0; i < n; i++) { C[i * 3] = 200; C[i * 3 + 1] = 200; C[i * 3 + 2] = 196; }   // 우리 모델 = 흰색 (palette 규칙)
  ng.setAttribute("color", new THREE.BufferAttribute(C, 3, true));
  return ng;
}

// 주거동 (link_bridge/house.json 의 라이노 모양: 지역 좌표 x = 가는 방향, y = 왼쪽, z = 위 · 기준점 = 코어 가운데 날개 밑면)
//   진입문 (주거동타입.3dm 의 'entry' 부재 — 오른쪽 면 양문 1,050 · 문턱 = 마루 + 0.635): 문턱 강철 판(레이어 '금속 레일 · 띠' 의 상자 하나 1.17 × 벽 두께 × 0.1)으로 문 자리를 찾음.
//   g.userData.door { x (문 가운데 — 가는 방향 m) } → 발표 투어가 문을 B동 캐노피 앞에 세움 (tour.js resolveStops). 건넘판은 그리지 않음 (2026-11-26 사용자: 필요 없음).
// 강철 문턱이 없는 문 (2026-12-14 — 플랫폼 10 자하A = '혀처럼 흘러나온 흰 문턱 · 틀 없는 흰 문'): 오른쪽 벽의 흰 문간 덩어리 (폭 0.9 ~ 1.8 · 두께 < 0.7 · 높이 1.8 ~ 2.6) — 문턱 윗면 = 밑 + 0.075 (문간 혀 두께)
function portalOf(it) {
  if (!/외장/.test(it.layer || "")) return null;
  const v = it.v, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < v.length; i++) { const a = i % 3, q = v[i]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; }
  const ex = hi[0] - lo[0], ey = hi[1] - lo[1], ez = hi[2] - lo[2];
  return ex >= 0.9 && ex <= 1.8 && ey < 0.7 && hi[1] < -2.5 && ez >= 1.8 && ez <= 2.6 ? { x: (lo[0] + hi[0]) / 2, y: lo[2] + 0.075, zi: -hi[1], zo: -lo[1], w: ex } : null;
}
function sillOf(it) {
  if (!/금속 레일/.test(it.layer || "")) return null;
  const v = it.v, n = v.length / 3;
  for (let k = 0; k + 24 <= n; k++) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = k; i < k + 24; i++) for (let a = 0; a < 3; a++) { const q = v[i * 3 + a]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; }
    const ex = hi[0] - lo[0], ey = hi[1] - lo[1], ez = hi[2] - lo[2];
    if (!(ex >= 1.0 && ex <= 1.35 && ez >= 0.08 && ez <= 0.12 && ey < 1.5 && hi[1] < -1.5)) continue;
    let box = true;                                         // 상자 = 모든 점이 x · z 의 양 끝에
    for (let i = k; i < k + 24 && box; i++) { const x = v[i * 3], z = v[i * 3 + 2]; if (Math.min(x - lo[0], hi[0] - x) > 2e-3 || Math.min(z - lo[2], hi[2] - z) > 2e-3) box = false; }
    if (box) return { lo, hi };
  }
  return null;
}
export function houseObject(house) {
  const g = new THREE.Group(); g.name = "주거동"; if (window.__MOBILE && house.door) g.userData.door = house.door;
  const byClass = {};
  for (const it of house.mesh || []) {
    const c = it.color || [250, 250, 250];
    const col = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
    const alpha = c.length > 3 ? c[3] / 255 : 1;
    // 기본형(기본 사각 · 원형)은 Rhino 레이어 색 그대로(바닥 · 천장 = 파랑, 외벽 = 초록)라 파란 바닥이 유리로 읽혀 사라지고 벽이 초록으로 나왔음 (2026-11-26)
    //   → 원색 자리표시 색이면 재료로 읽음: 바닥 · 천장 = 오크 마루 / 합판, 외벽 = 노출 콘크리트, 그 밖 = 흰 칠
    let lay = it.layer || "";
    { const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
      if (mx > 100 && mn < 25 && (mx - mn) / mx > 0.9) {
        if (/바닥|천장/.test(lay)) { col.setRGB(0.66, 0.5, 0.33, THREE.SRGBColorSpace); lay += " 마루 (오크)"; }
        else if (/외벽/.test(lay)) { col.setRGB(0.76, 0.76, 0.74, THREE.SRGBColorSpace); lay += " 노출 콘크리트"; }
        else { col.setRGB(0.9, 0.9, 0.88, THREE.SRGBColorSpace); lay += " 흰색)"; } } }
    const fake = { color: col, opacity: alpha, name: lay };
    const k = classOf(fake, lay);
    (byClass[/엘리베이터/.test(it.layer || "") ? k + "|cab" : k] ||= []).push({ it: lay === it.layer ? it : { ...it, layer: lay }, col });
  }
  const M = mats(); let cabG = null, portal = null;
  for (const [k0, list] of Object.entries(byClass)) { const [k, isCab] = k0.split("|");
    const pos = [], col = [], idx = [], kd = []; let n = 0;
    for (const { it, col: c } of list) {
      const kk = kindOf(it.layer, c, "house");
      const v = it.v; for (let i = 0; i < v.length; i += 3) { pos.push(v[i], v[i + 2], -v[i + 1]); col.push(c.r * COLOR_GAIN * 255, c.g * COLOR_GAIN * 255, c.b * COLOR_GAIN * 255); kd.push(kk); }
      for (const f of it.f) idx.push(f + n);
      if (!g.userData.door) { const sg = sillOf(it); if (sg) g.userData.door = { x: (sg.lo[0] + sg.hi[0]) / 2, y: sg.hi[2], zi: -sg.hi[1], zo: -sg.lo[1], w: sg.hi[0] - sg.lo[0] }; else { const pg = portalOf(it); if (pg) portal ??= pg; } }   // (y = 문턱 윗면 · zi 안쪽 · zo 바깥 — 둥지 역순 걷기가 이 문으로 들어감)
      n += v.length / 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(col.map(Math.round)), 3, true));
    geo.setAttribute("aKind", new THREE.BufferAttribute(new Uint8Array(kd), 1));
    geo.setIndex(idx);
    const ng = geo.toNonIndexed(); ng.computeVertexNormals();
    const m = new THREE.Mesh(ng, k === "paint" ? M.paintHouse : M[k]); m.castShadow = k !== "glass"; m.receiveShadow = true; m.name = `주거동 ${k}`;
    if (isCab) { if (!cabG) { cabG = new THREE.Group(); cabG.name = "주거동 승강기 칸"; g.add(cabG); } cabG.add(m); } else g.add(m);
  }
  if (!g.userData.door && portal) g.userData.door = portal;   // (강철 문턱이 없으면 흰 문간으로)
  if (!g.children.length) {                 // 모양이 없으면 부위 상자
    const P = house.parts || {};
    for (const [nm, b] of Object.entries(P)) {
      const [hx, hy, z0, z1] = b; const m = new THREE.Mesh(new THREE.BoxGeometry(2 * hx, z1 - z0, 2 * hy), M.paint);
      m.geometry.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(m.geometry.attributes.position.count * 3).fill(210), 3, true));
      m.position.y = (z0 + z1) / 2; m.castShadow = true; g.add(m);
    }
  }
  return g;
}

// ── 사이트 바깥 지형 (사이트 정사각형 가장자리 높이를 이어 밖으로 — 땅 쪽은 언덕, 바다 쪽은 바다 밑) ──
// demAt(x, z) = 실제 고도(m, 화면 좌표 — geo.js) 가 있으면: 가장자리 300m 안은 사이트 지형에 이어 붙이고 바깥은 실제 해안선 · 산 (고도 기준 차이는 가장자리 땅에서 재서 맞춤)
export function buildSkirt(hm, rect, seaLevel, R = 7000, demAt = null) {
  const { x0, x1, z0, z1 } = rect;            // 사이트 사각형 (화면 x · z)
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const lines = (a, b, c) => {               // 안쪽 몇 줄 + 경계 + 바깥으로 점점 넓게
    const L = [a, b];
    for (let t = 1; t < 4; t++) L.push(a + (b - a) * t / 4);
    const cap = demAt ? 110 : 260;
    let s = 3, x = b; while (x < c + R) { x += s; L.push(x); s = Math.min(s * 1.13, cap); }
    s = 3; x = a; while (x > c - R) { x -= s; L.push(x); s = Math.min(s * 1.13, cap); }
    return L.sort((p, q) => p - q);
  };
  const XS = lines(x0, x1, cx), ZS = lines(z0, z1, cz);
  // 가장자리 높이 (안쪽으로 2m, ±30m 평균 — 건물 · 다리 없이 지형만)
  const edgeH = (x, z) => {
    let s = 0, n = 0, land = 0;
    const ex = Math.min(Math.max(x, x0 + 2), x1 - 2), ez = Math.min(Math.max(z, z0 + 2), z1 - 2);
    const along = (Math.abs(ex - x) > Math.abs(ez - z)) ? [0, 1] : [1, 0];
    for (let k = -6; k <= 6; k++) {
      const h = hm.at(ex + along[0] * k * 5, ez + along[1] * k * 5);
      if (h > -500) { s += h; n++; if (h > seaLevel + 0.2) land++; }
    }
    return { h: n ? s / n : seaLevel - 8, land: land / 13 };
  };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
  const fbm = (x, y) => { let a = 0.5, s = 0; for (let o = 0; o < 5; o++) { s += a * vn(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.4; a *= 0.5; } return s; };
  // 실제 고도의 기준 맞춤: 가장자리 땅에서 (사이트 지형 − 실제 고도) 의 가운데 값
  let demOff = 0;
  if (demAt) {
    const diffs = [];
    for (let k = 0; k <= 80; k++) for (const [ex, ez] of [[x0 + (x1 - x0) * k / 80, z0 + 3], [x0 + (x1 - x0) * k / 80, z1 - 3], [x0 + 3, z0 + (z1 - z0) * k / 80], [x1 - 3, z0 + (z1 - z0) * k / 80]]) {
      const hs = hm.at(ex, ez), hd = demAt(ex, ez); if (hs > seaLevel + 3 && hd != null && hd > 2) diffs.push(hs - hd);
    }
    diffs.sort((a, b) => a - b); demOff = diffs.length > 8 ? Math.max(-15, Math.min(15, diffs[Math.floor(diffs.length / 2)])) : 0;
  }
  const nx = XS.length, nz = ZS.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = XS[i], z = ZS[j];
    let h;
    const inside = x > x0 + 0.01 && x < x1 - 0.01 && z > z0 + 0.01 && z < z1 - 0.01;
    if (inside) h = seaLevel - 40;
    else {
      const qx = Math.min(Math.max(x, x0), x1), qz = Math.min(Math.max(z, z0), z1);
      const d = Math.hypot(x - qx, z - qz);
      const e = edgeH(qx, qz);
      const coast = e.land + (fbm(x / 420, z / 420) - 0.5) * 1.6 * Math.min(1, d / 700);
      const landness = THREE.MathUtils.smoothstep(coast, 0.35, 0.65);
      const hills = (fbm(x / 1100 + 3.3, z / 1100 - 1.7) - 0.3) * (40 + 230 * THREE.MathUtils.smoothstep(d, 300, 4500));
      const hLand = Math.max(e.h, seaLevel + 0.6) + Math.max(0, hills) * THREE.MathUtils.smoothstep(d, 0, 900) + 3 * THREE.MathUtils.smoothstep(d, 0, 200);
      const hSea = seaLevel - 6 - 22 * THREE.MathUtils.smoothstep(d, 0, 1500);
      h = d < 0.01 ? (e.land > 0.5 ? e.h - 0.12 : hSea) : hLand * landness + hSea * (1 - landness);
      if (demAt && d > 0.01) {
        const hd = demAt(x, z);
        if (hd != null) {
          const real = hd > 0.8 ? hd + demOff : seaLevel - 3 - Math.min(30, Math.max(0, -hd) * 0.6 + 4 * THREE.MathUtils.smoothstep(d, 0, 1200));
          h = THREE.MathUtils.lerp(h, real, THREE.MathUtils.smoothstep(d, 25, 320));
        }
      }
    }
    pos.set([x, h, z], (j * nx + i) * 3);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mats().ground); m.name = "바깥 지형"; m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false;
  // 바깥 지형 높이 (격자 두 줄 사이 겹선형) — 배 항로 · 바다 지도가 사이트 밖 땅을 알게
  const find = (A, v) => { let lo = 0, hi = A.length - 1; if (v <= A[0]) return [0, 0]; if (v >= A[hi]) return [hi - 1, 1]; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (A[md] <= v) lo = md; else hi = md; } return [lo, (v - A[lo]) / Math.max(1e-9, A[hi] - A[lo])]; };
  m.userData.at = (x, z) => { const [i, u] = find(XS, x), [j, v] = find(ZS, z); const H = (a, b2) => pos[(b2 * nx + a) * 3 + 1];
    return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; };
  return m;
}

// 두 묶음의 메시가 맞닿는 이음매를 하나로 (2026-12-13 사용자: 둥지 캐노피 ↔ 브릿지 캐노피 띠 연결부가 줄로 보였음):
//   ① A 의 점 중 B 의 면 가장자리(모서리 선분)에서 tol 안인 것은 그 위로 옮김 — 머리카락 틈으로 뒤가 비쳐 점선처럼 보였음
//   ② 맞닿은 점끼리(법선이 60° 안으로 같은 쪽) 세계 법선을 평균해 양쪽에 씀 — 같은 재질이어도 빛이 꺾여 줄로 보였음
export function weldNormals(A, B, tol = 0.05) {
  const box = (o) => new THREE.Box3().setFromObject(o), pairs = [];
  for (const a of A) { const ba = box(a).expandByScalar(tol); for (const b of B) if (ba.intersectsBox(box(b))) pairs.push([a, b, ba.intersect(box(b).expandByScalar(tol * 2))]); }
  if (!pairs.length) return 0;
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), e0 = new THREE.Vector3(), e1 = new THREE.Vector3(), cp = new THREE.Vector3(), seg = new THREE.Line3(); let w = 0;
  const pts = (o, bx) => { const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, out = []; o.updateMatrixWorld(); nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (!bx.containsPoint(p)) continue; n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); out.push({ i, x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z }); } return out; };
  for (const [a, b, bx] of pairs) {
    const pa = pts(a, bx), pb = pts(b, bx); if (!pa.length || !pb.length) continue; const C = Math.max(tol, 0.05), key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`, grid = new Map();
    for (const q of pb) { const k = key(q.x, q.y, q.z); (grid.get(k) || grid.set(k, []).get(k)).push(q); }
    // ① B 의 모서리 선분 (상자 안 삼각형의 세 변) 을 칸에 — A 점을 가장 가까운 선분 위로
    { const PB = b.geometry.attributes.position, IB = b.geometry.index ? b.geometry.index.array : null, nt = (IB ? IB.length : PB.count) / 3, segs = new Map(), SC = 0.5, vb = (k) => e0.fromBufferAttribute(PB, k).applyMatrix4(b.matrixWorld).clone();
      for (let t = 0; t < nt; t++) { const ia = IB ? IB[t * 3] : t * 3, ib = IB ? IB[t * 3 + 1] : t * 3 + 1, ic = IB ? IB[t * 3 + 2] : t * 3 + 2, V = [vb(ia), vb(ib), vb(ic)]; if (!V.some((v) => bx.containsPoint(v))) continue;
        for (let k = 0; k < 3; k++) { const s0 = V[k], s1 = V[(k + 1) % 3], L = s0.distanceTo(s1); if (L > 25) continue; const ns = Math.max(1, Math.ceil(L / 0.25)), done = new Set(), sg = [s0, s1];
          for (let u = 0; u <= ns; u++) { const x = s0.x + (s1.x - s0.x) * u / ns, y = s0.y + (s1.y - s0.y) * u / ns, z = s0.z + (s1.z - s0.z) * u / ns, kq = `${Math.floor(x / SC)},${Math.floor(y / SC)},${Math.floor(z / SC)}`; if (done.has(kq)) continue; done.add(kq); (segs.get(kq) || segs.set(kq, []).get(kq)).push(sg); } } }
      const PA = a.geometry.attributes.position, invA = new THREE.Matrix4().copy(a.matrixWorld).invert(); let moved = 0;
      for (const q of pa) { const L = []; { const cx = Math.floor(q.x / SC), cy = Math.floor(q.y / SC), cz = Math.floor(q.z / SC); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let kk = -1; kk <= 1; kk++) { const g = segs.get(`${cx + i},${cy + j},${cz + kk}`); if (g) L.push(...g); } } if (!L.length) continue; p.set(q.x, q.y, q.z); let bd = tol * tol, best = null; for (const [s0, s1] of L) { seg.set(s0, s1); seg.closestPointToPoint(p, true, cp); const d2 = cp.distanceToSquared(p); if (d2 < bd) { bd = d2; best = cp.clone(); } }
        if (best && bd > 1e-10) { q.x = best.x; q.y = best.y; q.z = best.z; e1.copy(best).applyMatrix4(invA); PA.setXYZ(q.i, e1.x, e1.y, e1.z); moved++; } }
      if (moved) { PA.needsUpdate = true; a.geometry.computeBoundingSphere(); w += moved; } }
    const sumA = new Map(), sumB = new Map(), add = (M, q, x, y, z) => { const s = M.get(q) || M.set(q, [q.nx, q.ny, q.nz]).get(q); s[0] += x; s[1] += y; s[2] += z; };
    for (const q of pa) { const cx = Math.floor(q.x / C), cy = Math.floor(q.y / C), cz = Math.floor(q.z / C);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const r of grid.get(`${cx + i},${cy + j},${cz + k}`) || []) {
        if ((q.x - r.x) ** 2 + (q.y - r.y) ** 2 + (q.z - r.z) ** 2 > tol * tol || q.nx * r.nx + q.ny * r.ny + q.nz * r.nz < 0.5) continue; add(sumA, q, r.nx, r.ny, r.nz); add(sumB, r, q.nx, q.ny, q.nz); } }
    for (const [o, M] of [[a, sumA], [b, sumB]]) { if (!M.size) continue; const N = o.geometry.attributes.normal, inv = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().copy(o.matrixWorld).invert());
      for (const [q, s] of M) { n.set(s[0], s[1], s[2]).normalize().applyMatrix3(inv).normalize(); N.setXYZ(q.i, n.x, n.y, n.z); w++; } N.needsUpdate = true; } }
  return w;
}
