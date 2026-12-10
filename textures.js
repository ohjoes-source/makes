// 발표 화면 — 사진 질감 (Poly Haven CC0, assets/textures/CREDITS.md). 같은 크기(1k) 그림 여러 장을 텍스처 배열 하나로 묶어
// 셰이더에서 샘플러 3개(색 · 법선 · AO/거칠기/금속)로 여러 재질을 씀.
import * as THREE from "three";

async function pixels(url, size) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { resizeWidth: size, resizeHeight: size, resizeQuality: "high" });
  const cv = new OffscreenCanvas(size, size), ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0); bmp.close?.();
  return ctx.getImageData(0, 0, size, size).data;
}
// ids → { diff, nor, arm } (DataArrayTexture 각 하나, 층 차례 = ids 차례)
export async function textureArrays(ids, size = (window.__MOBILE ? 512 : 1024), base = "./assets/textures") {
  const n = ids.length, out = {};
  for (const [key, srgb] of [["diff", true], ["nor", false], ["arm", false]]) {
    const data = new Uint8Array(size * size * 4 * n);
    await Promise.all(ids.map(async (id, i) => { data.set(await pixels(`${base}/${id}/${key}.jpg`, size), i * size * size * 4); }));
    const t = new THREE.DataArrayTexture(data, size, size, n);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };      // 그래픽 카드로 올린 뒤에는 원본을 놓아줌 (한 묶음 25 ~ 30MB)
    out[key] = t;
  }
  return out;
}
