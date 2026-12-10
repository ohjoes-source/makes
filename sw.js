// 휴대폰판 서비스 워커 — 한 번 받은 자료 · 모형 · 질감 · 코드는 폰에 저장해 두고 바로 씀 (판 번호가 바뀌면 새로)
const V = "e3bb48da2985", C = "makes-" + V;
const FRESH = /(\/|index\.html|dmap\.js|sw\.js)$/;             // 이것만 늘 새로 (그 밖은 저장한 것 먼저)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("makes-") && k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || r.headers.has("range")) return;
  if (r.mode === "navigate" || FRESH.test(u.pathname)) {
    e.respondWith(fetch(r, { cache: "no-cache" }).then((res) => { if (res.ok) { const c = res.clone(); caches.open(C).then((ca) => ca.put(r, c)); } return res; }).catch(() => caches.match(r)));
    return;
  }
  e.respondWith(caches.open(C).then(async (ca) => {
    const hit = await ca.match(r, { ignoreSearch: !u.searchParams.has("v") });   // ?v= 판 번호가 붙은 코드는 그 판 것만
    if (hit) return hit;
    const res = await fetch(r, { cache: "no-cache" });         // 새 판의 첫 받기는 폰의 옛 HTTP 저장본 말고 서버에 확인
    if (res.ok && res.status === 200) ca.put(r, res.clone()).catch(() => {});
    return res;
  }));
});
