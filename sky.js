// 하늘 보임 칸 (큰 그늘) — present/tools/bake_sky.mjs → bake_sky.py 가 만든 발표/빛/sky.bin.gz 를 읽어 env.js 의 공용 값에 넣음.
//   모든 빛 받는 재질이 그 자리에서 하늘이 보이는 만큼만 하늘빛을 받음 (해 높이 · 날씨와 상관없이 씀). 모형이 바뀌면 다시 구울 것.
import * as THREE from "three";
import { U } from "./env.js";
export async function loadSky(sky, log = () => {}) {
  if (!sky?.bin) return false;
  try {
    const t0 = performance.now(), [h, r] = await Promise.all([fetch(sky.json).then((x) => x.json()), fetch(sky.bin)]);
    const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    if (b.length !== h.nx * h.ny * h.nz * 4) throw new Error("크기가 다름 " + b.length);
    const t = new THREE.Data3DTexture(b, h.nx, h.ny, h.nz); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
    t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };
    U.tSkyV.value = t; U.uSkyA.value.set(h.x0, h.y0, h.z0, 1); U.uSkyB.value.set(1 / (h.nx * h.sx), 1 / (h.ny * h.sy), 1 / (h.nz * h.sz), 1);
    log(`하늘 보임 ${h.nx}×${h.ny}×${h.nz} (${h.made}) ${Math.round(performance.now() - t0)}ms`); return true;
  } catch (e) { console.warn("[발표] 하늘 보임", e.message); return false; }
}
