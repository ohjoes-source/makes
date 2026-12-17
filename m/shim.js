// 휴대폰판 — 발표 화면(present/web)을 서버 없이 정적 파일(claude.ai 아티팩트)에서 돌리기 위한 바탕 (main.js 보다 먼저, 보통 script).
//   ① fetch 바꿔 끼우기: /api/manifest · /api/text · /api/houses → 미리 만든 json, /data/<자료> → d/<이름>.json (모형 = gzip + base64),
//      assets/… 의 .glb · .bin 처럼 아티팩트가 못 내주는 파일 → <파일>.b64.json
//   ② 저장소(sessionStorage · localStorage)가 막힌 틀에서도 죽지 않게
//   ③ 포인터 잠금 흉내 (휴대폰에는 마우스 잠금이 없음 — 터치로 둘러보기를 마우스 움직임으로 넘김, touch.js)
// 표(window.__DMAP)는 build.py 가 m/dmap.js 에 써 둠.
(() => {
  "use strict";
  const BASE = new URL(".", document.baseURI).href;                 // 이 페이지가 놓인 폴더 (아티팩트 파일들의 뿌리)
  window.__MOBILE = true;
  // 홈 화면에 추가 — 크롬 · 삼성 인터넷이 주는 설치 신호를 일찍 잡아 둠 (m/app.js 의 showA2HS 가 씀)
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__bip = e; window.dispatchEvent(new Event("__bip")); });
  window.__MQ = window.__MQ || "";

  // ── 저장소 ──
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  for (const k of ["sessionStorage", "localStorage"]) {
    let ok = false;
    try { const s = window[k]; s.setItem("__t", "1"); s.removeItem("__t"); ok = true; } catch { /* 막힘 */ }
    if (!ok) { try { Object.defineProperty(window, k, { value: mem(), configurable: true }); } catch { /* */ } }
  }

  // ── 자료 표 ──
  const DMAP = window.__DMAP || {};                                  // "발표/osm.json" → { f: "d/xx.json", e: 0|1|2 }  (e: 0 = 그대로 · 1 = base64 · 2 = gzip + base64)
  const API = window.__API || {};                                    // "/api/manifest" → "d/api_manifest.json"
  const ENC = /\.(glb|bin|gz|hdr|gltf|ogg|woff2?|ktx2|exr)$/i;       // build.py 의 ENCODE 와 같게
  const origFetch = window.fetch.bind(window);
  const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const gunzip = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  // 폰 통신이 잠깐 끊겨 한 파일만 실패해도 다시 (세 번까지) — 예전엔 세계가 통째로 안 열렸음 (2026-12-12)
  const getFile = async (u) => { for (let k = 0; ; k++) { try { const r = await origFetch(u); if (r.ok || r.status === 404 || k >= 3) return r; } catch (e) { if (k >= 3) throw e; } await new Promise((s) => setTimeout(s, 500 * 2 ** k)); } };
  const cache = new Map();
  async function decoded(file) {                                     // { gz, b64, more: [다음 조각 파일…] }
    if (cache.has(file)) return cache.get(file);
    const job = (async () => {
      const r = await getFile(new URL(file, BASE).href);
      if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
      const j = await r.json();
      let s = j.b64 || "";
      for (const m of j.more || []) { const r2 = await getFile(new URL(m, new URL(file, BASE)).href); s += (await r2.json()).b64 || ""; }
      let u = b64(s);
      if (j.gz) u = await gunzip(u);
      return u;
    })();
    cache.set(file, job);
    job.then(() => setTimeout(() => cache.delete(file), 4000), () => cache.delete(file));   // 다 읽은 원본은 놓아 줌 (2026-12-17: 모형 원본 110MB 를 끝까지 쥐고 있었음 — 다시 필요하면 브라우저 저장분에서)
    return job;
  }
  const typeOf = (p) => (/\.json$/i.test(p) ? "application/json" : /\.png$/i.test(p) ? "image/png" : /\.jpe?g$/i.test(p) ? "image/jpeg" : "application/octet-stream");
  const bytesResponse = (u, p) => new Response(u, { status: 200, headers: { "Content-Type": typeOf(p), "Content-Length": String(u.length) } });
  const notHere = (what) => new Response(JSON.stringify({ error: `휴대폰판에서는 ${what} 을(를) 쓸 수 없습니다` }), { status: 404, headers: { "Content-Type": "application/json" } });
  window.__missing = [];
  window.__decoded = decoded;                                        // m/app.js 가 플랫폼 모양(d/plat/…)을 읽을 때

  window.fetch = async function (input, init) {
    let url;
    try { url = new URL(typeof input === "string" ? input : input.url, document.baseURI); } catch { return origFetch(input, init); }
    const method = (init?.method || (typeof input === "object" && input.method) || "GET").toUpperCase();
    const path = decodeURIComponent(url.pathname);
    if (url.origin === location.origin || url.protocol === location.protocol) {
      // 서버 응답 (/api/…)
      const ai = path.indexOf("/api/");
      if (ai >= 0 && (ai === 0 || !url.href.startsWith(BASE))) {
        const key = path.slice(ai);
        if (method !== "GET") return notHere(key);
        if (API[key]) {
          if (key === "/api/manifest" && window.__manifestHook) {                // 고른 플랫폼 모양을 끼워 넣음 (m/app.js)
            const j = await (await origFetch(new URL(API[key], BASE).href)).json();
            try { window.__manifestHook(j); } catch (e) { console.warn("[휴대폰] 플랫폼 끼우기 실패", e); }
            return new Response(JSON.stringify(j), { status: 200, headers: { "Content-Type": "application/json" } });
          }
          return origFetch(new URL(API[key], BASE).href);
        }
        if (key.startsWith("/api/tile/")) return new Response("", { status: 404 });
        window.__missing.push(key); return notHere(key);
      }
      // 프로젝트 자료 (/data/…)
      const di = path.indexOf("/data/");
      if (di >= 0 && (di === 0 || !url.href.startsWith(BASE))) {
        const rel = path.slice(di + 6), m = DMAP[rel];
        if (!m) { window.__missing.push(rel); return new Response("", { status: 404 }); }
        if (!m.e) return origFetch(new URL(m.f, BASE).href);
        return bytesResponse(await decoded(m.f), rel);
      }
      // 아티팩트가 못 내주는 파일 (모형 .glb 등) → .b64.json
      if (url.href.startsWith(BASE) && ENC.test(path)) {
        const rel = url.href.slice(BASE.length).split(/[?#]/)[0];
        return bytesResponse(await decoded(decodeURIComponent(rel) + ".b64.json"), rel);
      }
    }
    return origFetch(input, init);
  };

  // ── 포인터 잠금 흉내 ──
  // 휴대폰에는 마우스 잠금이 없음. main.js · player.js 는 잠겼을 때 mousemove 의 movementX/Y 로 둘러보므로, 잠금을 흉내 내고 touch.js 가 끌기를 mousemove 로 보냄.
  let locked = null;
  const fire = () => document.dispatchEvent(new Event("pointerlockchange"));
  try {
    Object.defineProperty(Document.prototype, "pointerLockElement", { configurable: true, get() { return locked; } });
    Element.prototype.requestPointerLock = function () { if (locked !== this) { locked = this; queueMicrotask(fire); } return Promise.resolve(); };
    Document.prototype.exitPointerLock = function () { if (locked) { locked = null; queueMicrotask(fire); } };
  } catch (e) { console.warn("[휴대폰] 포인터 잠금 흉내 실패", e); }
  window.__fakeLook = (dx, dy) => {                                  // touch.js 가 부름
    const ev = new MouseEvent("mousemove", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "movementX", { value: dx }); Object.defineProperty(ev, "movementY", { value: dy });
    document.dispatchEvent(ev);
  };
  window.__key = (code, key, type = "both") => {                     // 키 누름 흉내 (player.js 는 e.code, main.js 는 e.key 를 봄)
    const opt = { code, key, bubbles: true, cancelable: true };
    if (type !== "up") window.dispatchEvent(new KeyboardEvent("keydown", opt));
    if (type !== "down") window.dispatchEvent(new KeyboardEvent("keyup", opt));
  };
})();
