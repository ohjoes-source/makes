// 멀리 있는 동 · 브릿지 · 도킹은 점을 18cm 칸으로 묶은 가벼운 모양으로 (2026-12-09 최적화) — 170m 밖에서는 한 화소보다 작은 차이.
//   다 뜬 뒤 조금씩 만들어(한 장에 8ms) 거리에 따라 바꿔 끼움. 부딪힘(물리)은 원래 모양으로 이미 만들어 둠.
import * as THREE from "three";
const CELL = 0.18, MIN_TRI = 6000, FAR = 170, BACK = 150;
function* cluster(geo) {
  const P = geo.attributes.position.array, N = geo.attributes.normal?.array, I = geo.index?.array, nv = P.length / 3; if (!N || !I) return null;
  const map = new Map(), rep = new Uint32Array(nv), src = []; 
  for (let v = 0; v < nv; v++) {
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), d = ay > 0.6 ? (ny > 0 ? 0 : 1) : ax > az ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const key = ((Math.round(P[v * 3] / CELL) + 8192) * 4096 + Math.round(P[v * 3 + 1] / CELL) + 1024) * 98304 + (Math.round(P[v * 3 + 2] / CELL) + 8192) * 6 + d;
    let r = map.get(key); if (r === undefined) { r = src.length; map.set(key, r); src.push(v); } rep[v] = r; if ((v & 4095) === 4095) yield;
  }
  const tri = []; for (let t = 0; t < I.length; t += 3) { const a = rep[I[t]], b = rep[I[t + 1]], c = rep[I[t + 2]]; if (a !== b && b !== c && a !== c) tri.push(a, b, c); if (t % 12288 === 0) yield; }
  const g = new THREE.BufferGeometry();
  for (const [nm, at] of Object.entries(geo.attributes)) { if (nm.startsWith("_")) continue; const s = at.itemSize, A = new at.array.constructor(src.length * s); for (let i = 0; i < src.length; i++) for (let k = 0; k < s; k++) A[i * s + k] = at.array[src[i] * s + k]; g.setAttribute(nm, new THREE.BufferAttribute(A, s, at.normalized)); yield; }
  g.setIndex(new THREE.BufferAttribute(src.length > 65535 ? new Uint32Array(tri) : new Uint16Array(tri), 1)); g.boundingSphere = geo.boundingSphere?.clone() || null; g.boundingBox = geo.boundingBox?.clone() || null; if (!g.boundingSphere) g.computeBoundingSphere();
  return g;
}
export function createLOD({ meshes, log = () => {} }) {
  const list = [...new Set(meshes)].filter((m) => m?.isMesh && !m.isInstancedMesh && m.geometry?.index && m.geometry.index.count / 3 > MIN_TRI).map((m) => { m.geometry.computeBoundingSphere(); return { m, full: m.geometry, lod: null, on: false, c: m.geometry.boundingSphere.center.clone().applyMatrix4(m.matrixWorld), r: m.geometry.boundingSphere.radius }; }).sort((a, b) => b.full.index.count - a.full.index.count);
  let k = 0, gen = null, t = 0, a = 0, b = 0, done = false;
  const work = (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!gen) { if (k >= list.length) { if (!done) { done = true; log(`멀리서 볼 가벼운 모양 ${list.filter((q) => q.lod).length}개 · 삼각형 ${Math.round(a / 1e3)}천 → ${Math.round(b / 1e3)}천`); } return; } gen = cluster(list[k].full); }
    const r = gen.next(); if (r.done) { const q = list[k++]; gen = null; if (r.value && r.value.index.count < q.full.index.count * 0.8) { q.lod = r.value; a += q.full.index.count / 3; b += r.value.index.count / 3; } } } };
  return { list, update(dt, cam, busy = false) {
    if (!done && !busy) work(4);
    if ((t += dt) < 0.25) return; t = 0;
    const zoom = Math.tan((cam.fov || 55) * Math.PI / 360) / 0.52;                         // 망원이면 더 멀리서 바꿈
    for (const q of list) { if (!q.lod) continue; const d = (q.c.distanceTo(cam.position) - q.r) * zoom, on = q.on ? d > BACK : d > FAR; if (on !== q.on && (q.m.geometry === q.full || q.m.geometry === q.lod)) { q.on = on; q.m.geometry = on ? q.lod : q.full; } } } };
}
