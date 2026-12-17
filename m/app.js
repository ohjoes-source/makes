// 휴대폰판 — 첫 화면 · 플랫폼 고르기 · 발표 세계 띄우기 · 가로형 터치 조작 · 설정.
//   세 갈래 = Station(동 안 보기 → 내부 모형 페이지) · Synapse(플랫폼 타기) · Space(걸어서 체험) — 2026-12-10 사용자 이름.
//   주소(해시): #ride = 플랫폼 고르기 · #ride-p12 = 12번 플랫폼으로 차고지에서 출발 · #walk(-p12) = 차고지 앞에서 걷기 · #inside = 동 고르기(내부 모형 페이지로).
//   플랫폼 타기 = 발표 화면의 '플랫폼 투어'(main.js mode ride — 발표 투어 아님, 2026-12-13 사용자): 플랫폼을 타고 브릿지를 따라가며 안을 걷고(빛을 구운 세 타입),
//     승강기로 브릿지 높이에 올라가 내림. 시점 = 플랫폼 안 · 발판 · 따라가는 카메라 · 창가.
//   세계(main.js)는 한 번만 짓고, 그 뒤 모드 바꾸기는 window.__p 로. 플랫폼 모양은 세계를 지을 때 정해지므로 바꾸면 다시 불러옴.
const H = window.__HOME || { title: "Makes", subtitle: "", dongs: [], mb: 0 };
const PLATS = window.__PLATS || [];
const VIEWER = window.__VIEWER || "";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ssget = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssset = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* */ } };
const sget = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const sset = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* */ } };

// ── 첫 화면 ──
const home = $("#mhome"), platPg = $("#mplat"), pick = $("#mpick");
home.querySelector(".t").textContent = H.title || "Makes";
home.querySelector(".s").textContent = H.subtitle || "";
home.querySelector(".mb").textContent = H.mb ? `처음 한 번 약 ${H.mb}MB를 받아요. 와이파이에서 열면 좋아요.` : "";
pick.querySelector(".list").innerHTML = (H.dongs || []).map((x) =>
  `<a href="${esc(VIEWER)}#${esc(x.d)}" target="_blank" rel="noopener"><b>${esc(x.d)}</b><span>${esc(String(x.label || `${x.d}동`).replace(/^[A-J]동\s*[—-]\s*/, ""))}</span></a>`).join("");
let booted = null, mode = null, platNo = +(sget("m-plat") || 0) || (PLATS[0]?.no ?? 1), origPrewarm = null, warmed = null, quality = "low";

function renderPlats() {
  platPg.querySelector(".list").innerHTML = PLATS.map((p) =>
    `<button class="hang tile${p.no === platNo ? " cur" : ""}" data-p="${p.no}">${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy">` : ""}<b>${p.no}번</b><small>${p.no === platNo ? "지금 고른 플랫폼" : p.baked ? "빛을 구운 실내" : "플랫폼 타입"}</small></button>`).join("");
  const cur = platPg.querySelector(".tile.cur"); if (cur) requestAnimationFrame(() => cur.scrollIntoView({ inline: "center", block: "nearest" }));
}
const pages = [home, platPg, pick];
function show(pg) { for (const p of pages) p.classList.toggle("on", p === pg); }
function showPlat() { renderPlats(); show(platPg); setTimeout(() => tut("plat"), 350); }

// ── 세계관 (발표의 흑백 영화 여덟 장면) ──
async function openFilm() {
  tryLandscape();
  try { const m = await import("./mfilm.js"); window.__film = m.playFilm(window.__FILM || [], () => { window.__film = null; }); } catch (e) { console.warn("[휴대폰] 세계관 영상", e); }
}

// ── 튜토리얼 (src/coach.js) — 보겠다고 한 사람만, 화면마다 처음 한 번씩. Station 페이지와 같은 저장 칸(m-tut · m-tut-done)을 씀 ──
const tutDone = () => new Set((sget("m-tut-done") || "").split(",").filter(Boolean));
let tutMove = 0, tutLook = 0;
const TUT = {
  home: () => [
    { el: "#mhome .world", title: "세계관부터 볼까요?", text: "왜 이 세계를 만들었는지 짧은 흑백 영화로 알려 줘요.", round: 24 },
    { el: '#mhome [data-m="inside"]', title: "Station, 동 안 보기", text: "건물을 층별로 펼치고 도면처럼 잘라 봐요. 방을 골라 안으로 들어갈 수도 있어요." },
    { el: '#mhome [data-m="ride"]', title: "Synapse, 플랫폼 타기", text: "플랫폼을 골라 타고 브릿지를 따라 동과 동 사이를 다녀요." },
    { el: '#mhome [data-m="walk"]', title: "Space, 걸어서 체험", text: "마을과 브릿지를 직접 걸어요. 다닌 길은 나만의 지도가 돼요." }],
  plat: () => [
    { el: "#mplat .strip", title: "플랫폼을 골라 보세요", text: "옆으로 밀면 35개가 있어요. 마음에 드는 것을 눌러 보세요.", act: () => pv.classList.contains("on"), pad: 2, at: "top" },
    { el: "#mpv .pvm", title: "돌려 보세요", text: "3D를 끌면 돌아가고, 두 손가락으로 벌리면 가까워져요." },
    { el: "#mpv .go", title: "마음에 들면 출발", text: "양옆 화살표로 다른 플랫폼도 바로 볼 수 있어요.", round: 24 }],
  ride: () => [stepStick(), stepLook(),
    { el: "#mbtns", title: "출발은 여기서", text: "지금 할 수 있는 일이 여기에 단추로 나와요. 동에 닿으면 체험하기가 나타나요.", round: 24 }, stepMenu("시간과 화질, 다닌 지도, 플랫폼 바꾸기가 들어 있어요.")],
  walk: () => [stepStick(), stepLook(), stepMenu("날아다니기, 걷는 속도, 시간과 화질을 바꿀 수 있어요.")],
  stop: () => [{ el: () => $("#mbtns .big") || $("#mbtns"), title: "동에 도착했어요", text: "체험하기를 누르면 브릿지를 건너 건물 안으로 들어가요. 스토리 보기에는 이 자리의 이야기가 있어요.", round: 27 }],
};
const stepStick = () => ({ el: "#mstick", title: "막대를 밀어 걸어 보세요", text: "미는 쪽으로 걷고, 끝까지 밀면 빨라져요.", round: 70, before: () => { tutMove = 0; }, act: () => tutMove > 0.6 });
const stepLook = () => ({ el: () => ({ left: innerWidth * 0.32, top: innerHeight * 0.16, right: innerWidth * 0.8, bottom: innerHeight * 0.66, width: innerWidth * 0.48, height: innerHeight * 0.5 }), title: "화면을 끌어 둘러보세요", text: "밝은 곳을 손가락으로 끌면 고개가 돌아가요.", before: () => { tutLook = 0; }, act: () => tutLook > 120 });
const stepMenu = (t) => ({ el: "#mtop button", title: "설정은 여기", text: t, round: 30 });
function tut(part, force) {
  if (!window.__coach || window.__coach.live() || $("#ma2hs")?.classList.contains("on") || (!force && (sget("m-tut") !== "yes" || tutDone().has(part)))) return;
  const steps = TUT[part]?.(); if (!steps) return;
  window.__coach.run(steps, { onEnd: (why) => { const d = tutDone(); d.add(part); if (why === "end") for (const k of Object.keys(TUT)) d.add(k); sset("m-tut-done", [...d].join(",")); } });
}
function tutAgain() { sset("m-tut", "yes"); sset("m-tut-done", ""); tut(home.classList.contains("on") ? "home" : platPg.classList.contains("on") ? "plat" : mode === "walk" ? "walk" : "ride", true); }
let tutAsked = false;
async function askTut() {                                                  // 홈 화면 추가 창 다음에
  if (tutAsked || sget("m-tut") || !window.__coach || window.__coach.live() || !(home.classList.contains("on") || document.body.classList.contains("mready"))) return; tutAsked = true;
  const y = await window.__coach.ask({ title: "처음 오셨나요?", text: "어떻게 보고 움직이는지 짧게 알려 드릴게요. 1분이면 끝나요.", yes: "튜토리얼 보기", no: "바로 시작" });
  sset("m-tut", y ? "yes" : "no"); if (y && home.classList.contains("on")) tut("home");
}

function parseHash() {
  const h = (location.hash || "").replace(/^#/, "").toLowerCase();
  let m;
  if (h === "ride") return { m: "ride", pick: true };
  if ((m = h.match(/^(ride|walk)-p(\d+)$/))) return { m: m[1], p: +m[2] };
  if (h === "walk") return { m: "walk" };
  if (h === "inside" || /^inside-[a-j]$/.test(h)) return { m: "inside" };
  return null;
}
function setHash(h) { if (location.hash !== "#" + h) { try { history.replaceState(null, "", "#" + h); } catch { location.hash = h; } } }

home.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-m]"); if (!b) return;
  if (b.dataset.m === "film") { openFilm(); return; }
  if (b.dataset.m === "tut") { tutAgain(); return; }
  if (b.dataset.m === "ride") { setHash("ride"); showPlat(); }
  else if (b.dataset.m === "inside") { setHash("inside"); show(pick); }
  else { tryLandscape(); start("walk"); }
});
platPg.addEventListener("click", (e) => {
  const t = e.target.closest("button[data-p]"); if (t) { openPlanPv(+t.dataset.p); return; }
  if (e.target.closest(".back")) back();
});
pick.addEventListener("click", (e) => { if (e.target.closest(".back")) back(); });
function back() { if (booted && mode) { show(null); setHash(`${mode}-p${platNo}`); } else { setHash(""); show(home); } }

// 가로로 — 전체 화면이 되는 브라우저(안드로이드 크롬)에서만 돌려서 고정 (안 되면 그대로 · 세로면 안내)
function tryLandscape() {
  const de = document.documentElement;
  if (!matchMedia("(pointer: coarse)").matches || document.fullscreenElement || !de.requestFullscreen) return;
  de.requestFullscreen({ navigationUI: "hide" }).then(() => screen.orientation?.lock?.("landscape")).catch(() => { /* 막혀 있으면 그대로 */ });
}

// ── 세계 띄우기 ──
async function start(m, p) {
  const no = p || platNo;
  if (booted) {
    if (no !== platNo) { sset("m-plat", no); setHash(`${m}-p${no}`); location.reload(); return; }   // 플랫폼 모양은 세계를 지을 때 정해짐
    show(null); await booted; enter(m); return;
  }
  platNo = no; sset("m-plat", no); mode = m; setHash(`${m}-p${no}`); show(null);
  boot(m);
}
// 처음 화질 = 이 폰 GPU 로 어림 (애플 · 아드레노 640 이상 · 말리 G76 / G6xx 이상 · 이모탈리스 · 엑스클립스 = 보통, 그 밖 = 가볍게). 느리면 main.js adapt 가 해상도 → 화질을 스스로 내림.
window.__mqDown = (q) => { quality = q; };   // main.js 가 느려서 화질을 내리면 메뉴 표시도 같이
function autoTier() {
  try {
    if (!matchMedia("(pointer: coarse)").matches) return "high";
    if ((navigator.deviceMemory || 8) < 4) return "low";
    const gl = document.createElement("canvas").getContext("webgl2"); if (!gl) return "low";
    const ext = gl.getExtension("WEBGL_debug_renderer_info"), r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    if (/Apple/i.test(r)) return "mid";
    let m = r.match(/Adreno[^0-9]*(\d{3})/i); if (m) return +m[1] >= 640 ? "mid" : "low";
    m = r.match(/Mali-G(\d+)/i); if (m) return (+m[1] >= 76 && +m[1] < 100) || +m[1] >= 600 ? "mid" : "low";
    if (/Immortalis|Xclipse|Maleoon/i.test(r)) return "mid";
  } catch { /* */ }
  return "low";
}
// 플랫폼 타기는 늘 '선명하게'로 시작 (2026-12-17 사용자) — 저장한 화질은 걸어서 체험하기에만. 느리면 스스로 해상도 → 화질을 내림
const startQ = (m) => (m === "ride" ? "high" : ["low", "mid", "high"].includes(sget("m-q")) ? sget("m-q") : autoTier());
function boot(m) {
  try { window.__prefetchStop?.(); } catch { /* */ }                       // 세계를 짓기 시작하면 미리 받기 멈춤 (같은 파일을 두 번 받지 않게 — 받아 둔 것은 저장소에서)
  { const h1 = document.querySelector("#load h1"); if (h1) h1.textContent = m === "ride" ? "Synapse" : "Space"; }
  const q = new URLSearchParams(window.__MQ_BASE || "");
  quality = startQ(m);   // 고른 화질은 기억, 없으면 GPU 로 (2026-12-14 최종 — 쓸 만한 폰은 '보통')
  q.set("q", quality);
  if (m === "ride") { q.set("mode", "ride"); q.set("stop", "0"); } else q.set("mode", "walk");
  window.__MQ = "?" + q.toString();
  document.body.classList.add("mboot");
  booted = (async () => {
    await usePlatform(platNo);
    await import("./mrender.js"); await import("./bvhphys.js"); await import("../main.js");
    await waitFor(() => window.__p && window.__p.player && document.getElementById("load")?.classList.contains("gone"), 900000);
    afterBoot(); return window.__p;
  })();
  booted.catch((e) => { const m2 = $("#load .msg"); if (m2) { m2.textContent = `시작하지 못했어요: ${e?.message || e}`; m2.style.color = "#ff8787"; } });
  return booted;
}
function waitFor(f, ms) { return new Promise((res, rej) => { const t0 = performance.now(); const tk = () => { let v = false; try { v = f(); } catch { /* */ } if (v) res(v); else if (performance.now() - t0 > ms) rej(new Error("시간 초과")); else setTimeout(tk, 120); }; tk(); }); }

// 이동 카메라 길 고르기의 광선 (tour.js rayHit) — 발표는 Rapier, 폰은 부딪힘 목록의 BVH. 없으면 카메라가 마을 건물 벽 앞에 섬 (2026-12-12)
let rayT = null;
window.__mray = (ox, oy, oz, dx, dy, dz, far) => {
  const P = window.__p, T3 = P?.THREE, C = P?.colliders; if (!T3 || !C?.length) return null;
  rayT ??= { r: new T3.Ray(), l: new T3.Ray(), m: new T3.Matrix4(), v: new T3.Vector3() };
  rayT.r.origin.set(ox, oy, oz); rayT.r.direction.set(dx, dy, dz); let best = null;
  for (const m of C) {
    const g = m.userData.__colG || m.geometry, bt = g?.boundsTree; if (!bt || m.userData.__off) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    rayT.l.copy(rayT.r).applyMatrix4(rayT.m.copy(m.matrixWorld).invert());
    if (!g.boundingBox.containsPoint(rayT.l.origin) && (!rayT.l.intersectBox(g.boundingBox, rayT.v) || rayT.v.distanceTo(rayT.l.origin) > far)) continue;
    const h = bt.raycastFirst(rayT.l, 2); if (h && h.distance <= far && (best == null || h.distance < best)) best = h.distance;   // 2 = DoubleSide
  }
  return best;
};
// 고른 모양의 삼각형 (플랫폼 지역 좌표 = world.js houseObject 와 같게 (x, z, −y)) — 승강기 · 회전계단 · 등 · 루버 · 날개는 뺌 (구운 모형의 부딪힘 규칙과 같게)
const COL_SKIP = /밑면 목재 살|목재 루버|레일연결부|회전축|회전계단|엘리베이터|등$/;
function colOf(mesh) {
  let n = 0; for (const it of mesh || []) if (!COL_SKIP.test(it.layer || "")) n += it.f.length;
  const A = new Float32Array(n * 3); let o = 0;
  for (const it of mesh || []) { if (COL_SKIP.test(it.layer || "")) continue; const v = it.v; for (const f of it.f) { A[o++] = v[f * 3]; A[o++] = v[f * 3 + 2]; A[o++] = -v[f * 3 + 1]; } }
  return A;
}
// 고른 플랫폼 모양을 세계 목록(manifest)에 끼워 넣음 — m/shim.js 가 /api/manifest 를 줄 때 부름
async function usePlatform(no) {
  const pl = PLATS.find((x) => x.no === no) || PLATS[0];
  window.__mplat = pl?.baked || null;
  if (!pl || !window.__decoded) return;
  try {
    const dat = JSON.parse(new TextDecoder().decode(await window.__decoded(pl.file)));
    window.__manifestHook = (man) => {
      man.house = { ...(man.house || {}), mesh: dat.mesh, confirmed: dat.confirmed, door: dat.door || null };
      const all = man._plat_all || man.platforms || {};
      if (pl.baked && all[pl.baked]) { man.platforms = { [pl.baked]: all[pl.baked] }; window.__KEEP_HOUSE = false; }   // 빛을 구운 실내가 있는 세 타입
      else { window.__KEEP_HOUSE = true; window.__mcol = () => colOf(dat.mesh); }                           // 나머지: 고른 겉모양 그대로 · 안 걷기 부딪힘도 고른 모양 (platform.js PATCH — 구운 타입 바닥을 밟아 밖으로 걸어 나갔음, 2026-12-13)
    };
  } catch (e) { console.warn("[휴대폰] 플랫폼 모양을 못 읽음", pl.file, e); }
}

function enter(m) {
  const P = window.__p; mode = m; setHash(`${m}-p${platNo}`);
  P.dongIn?.leaveAll?.();
  { const q = startQ(m); if (q !== quality) { quality = q; P.setQuality?.(q); } }
  if (m === "ride") { P.tour.jump(0); if (P.ride) P.ride.view = 3; P.setMode("ride"); }   // 늘 플랫폼 안 (시점 단추 없음 — 2026-12-13 사용자)
  else { P.setMode("walk"); spawnDepot(); }
  lock(); ui();
}

// 걸어서 체험하기: 차고지 앞 — 발표 투어의 '차고지 · 출발' 멈춤이 보는 곳(출발 날개 끝)을 같은 방향에서 눈높이로 바라보는 트인 땅.
//   위가 막히지 않았는지(캐노피 · 브릿지 밑 아님) · 사방이 막히지 않았는지 실제 광선으로 봄.
async function spawnDepot() {
  const P = window.__p, T3 = P.THREE, sp0 = P.stops?.[0]; if (!sp0 || !T3) return;
  const { acceleratedRaycast } = await import("three-mesh-bvh").catch(() => ({}));
  const v = P.tour?.viewOf?.(sp0), T = v?.T || P.path.at(sp0.s);
  const yaw = ((v?.yaw ?? 0) * Math.PI) / 180, ux = Math.sin(yaw), uz = -Math.cos(yaw), sx = -uz, sz = ux;
  const ray = new T3.Raycaster(); ray.firstHitOnly = true;
  const meshes = (P.colliders || []).filter((m) => m?.isMesh);
  if (acceleratedRaycast) for (const m of meshes) if (m.geometry?.boundsTree) m.raycast = acceleratedRaycast;   // (BVH 로 빠르게)
  const hit = (o, d, far) => { ray.set(o, d); ray.far = far; return meshes.length ? ray.intersectObjects(meshes, false)[0] : null; };
  const O = new T3.Vector3(), U = new T3.Vector3(0, 1, 0), Dh = new T3.Vector3();
  const inDong = (x, z) => Object.values(P.dongInfo || {}).some((f) => !f.depot && f.box && x > f.box.min.x - 3 && x < f.box.max.x + 3 && z > f.box.min.z - 3 && z < f.box.max.z + 3);
  let best = null;
  search: for (const d of [16, 20, 25, 31, 38, 46, 56, 68]) for (const w of [0, 7, -7, 14, -14, 22, -22]) {
    const x = T.x + ux * d + sx * w, z = T.z + uz * d + sz * w;
    const g = P.field.at(x, z); if (g == null || g < -1.2) continue;                            // 바다 밖
    const fl = P.player.floorBelow(x, g + 3, z, 6); if (!(fl > g - 1.2 && fl < g + 0.8)) continue;   // 땅 위 (지붕 · 캐노피 위 아님)
    if (inDong(x, z)) continue;                                                                   // 동 자리 밖
    O.set(x, fl + 0.4, z); if (hit(O, U, 30)) continue;                                           // 위가 트임
    let shut = 0; O.y = fl + 1.4;
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; Dh.set(Math.cos(a), 0, Math.sin(a)); if (hit(O, Dh, 3.5)) shut++; }
    if (shut > 2) continue;                                                                       // 사방이 막히지 않음
    best = { x, z, y: fl }; break search;
  }
  window.__spawn = best;
  if (!best) return;
  P.player.placeAt(best.x, best.z, best.y + 1.0, Math.atan2(-(T.x - best.x), -(T.z - best.z)));
  P.player.state.pitch = Math.max(-0.1, Math.min(0.35, Math.atan2((T.y ?? best.y) - (best.y + 1.6), Math.hypot(T.x - best.x, T.z - best.z))));
}

function lock() { try { window.__p?.renderer?.domElement?.requestPointerLock?.(); } catch { /* */ } }

// 발표 화면 안내(#toast)의 데스크톱 말(마우스 · 키)을 터치 말로 — 글이 바뀌어 안 맞으면 그대로 둠
const TOUCH_WORDS = [
  [/화면을 누르면 마우스로 둘러봅니다/g, "화면을 끌어 둘러보고 왼쪽 아래 막대로 걸어요"],
  [/화면을 눌러 둘러보고 WASD 로 걷기/g, "화면을 끌어 둘러보고 왼쪽 아래 막대로 걸어요"],
  [/ · I 다른 동/g, ""],
  [/승강기 문 앞에서 숫자 키/g, "승강기 문 앞에서 층 단추"],
];
{
  const t = document.getElementById("toast");
  if (t) new MutationObserver(() => {
    if (t.children.length) return;
    const s = t.textContent; let s2 = s;
    for (const [a, b] of TOUCH_WORDS) s2 = s2.replace(a, b);
    if (s2 !== s) t.textContent = s2;
  }).observe(t, { childList: true, characterData: true, subtree: true });
}

let PRESETS = null;
function afterBoot() {
  const P = window.__p;
  document.body.classList.add("mready");
  P.post.opts.grain = 0;                                                                          // 필름 알갱이는 작은 화면을 키울 때 모래처럼 보임 (2026-12-16)
  try { const L = []; P.scene.traverse((o) => { if (/^마을 세부 실제 건물 틀/.test(o.name) && o.isMesh) L.push(o); }); window.__mCells = L.flatMap((o) => window.__mSplit(o)); } catch (e) { console.warn('[휴대폰] 나누기', e); }
  setInterval(furnCull, 200); try { window.__mSort(P.renderer, P.camera); window.__mSky(P, quality); window.__mShadow(P, quality); window.__mReflLite(P); window.__mCompileSafe(P.renderer); } catch (e) { console.warn("[휴대폰] 하늘 · 차례", e); }
  try { P.scene.updateMatrixWorld(true); window.__mFreeze?.(P.scene); } catch { /* */ }
  if (mode === "ride" && P.ride) P.ride.view = 3;                                                // 플랫폼 타기 = 늘 플랫폼 안에서 걷기 (시점 단추 없음 — 2026-12-13 사용자)
  // 내부 모형은 미리 받지 않음 — 플랫폼이 그 동에 멈췄을 때만 (체험하기를 빨리)
  if (P.dongIn) { origPrewarm = P.dongIn.prewarm; P.dongIn.prewarm = async () => false; }
  if (mode === "walk") waitFor(() => P.mode?.() === "walk", 15000).then(() => setTimeout(spawnDepot, 80)).catch(() => null);   // (발표가 처음 자리를 정한 뒤에)
  import("../env.js").then((m) => { PRESETS = m.PRESETS; }).catch(() => null);
  lock(); ui();
  setInterval(ui, 300);
  window.addEventListener("hashchange", () => { const h = parseHash(); if (!h) { show(home); return; } if (h.m === "inside") { show(pick); return; } if (h.pick) { showPlat(); return; } if (h.m !== mode || (h.p && h.p !== platNo)) start(h.m, h.p); });
}

// 동 안: 지금 층의 가구만 그림 (층 사이가 트인 동은 위아래 한 층까지, 밖에서 볼 때는 모두)
const OPEN_D = new Set(["C", "D", "E", "I"]);
function drawFirst(g, v) { if (g.userData.mF === v && g.userData.mN === g.children.length) return; g.userData.mF = v; g.userData.mN = g.children.length; g.traverse((o) => { if (o.isMesh) { o.userData.mFirst = v; if (o.layers.mask === 1) o.layers.set(2); } }); }      // 층 2 = 바다 반사에는 안 그림 (방 안 · 잔 것)
function furnCull() {
  const P = window.__p, I = P?.dongIn; if (!I?.cache) return;
  const inP = P.mode?.() === "ride" && P.ride?.view === 3, act0 = I.isInside?.() ? I.active?.() : null;
  for (const g of P.scene.children) { if (g.name === "주거동" && g.children.length) { drawFirst(g, -90); window.__mPre?.(g, inP && g.visible && g.position.distanceTo(P.camera.position) < 14); } else if (/동 내부$/.test(g.name)) { drawFirst(g, -60); window.__mPre?.(g, !!act0 && g.name.startsWith(act0) && g.visible); } else if (/^(마을 세부|에어컨|엘리베이터)/.test(g.name) && !g.userData.mF) { g.userData.mF = 1; g.traverse((o) => { if (o.layers.mask === 1) o.layers.set(2); }); } }     // 안에 서 있는 것부터 그림 (뒤의 마을 · 바다는 가려진 만큼 안 칠함)
  for (const m of window.__mCells || []) { const c = m.geometry.boundingSphere; m.visible = c.center.distanceTo(P.camera.position) - c.radius < window.__mR(170); }
  const inside = I.isInside?.(), act = I.active?.(), far = window.__mFar || 1;
  for (const [d, D] of I.cache) {
    if (!D.on) continue;
    const y = P.camera.position.y - D.e.place.z0, LV = D.meta.levels || [], cut = inside && d === act;
    for (const o of D.group.children) {
      if (o.userData.kind !== "furniture") continue;
      const i = +String(o.userData.mlv || o.name).replace(/^L(\d+).*/, "$1"), k = LV.findIndex((l) => l.i === i);
      if (!cut || k < 0) { o.visible = true; continue; }
      const lo = LV[k].fl, hi = LV[k].top ?? LV[k + 1]?.fl ?? lo + 3.2, m = OPEN_D.has(d) && far > 0.7 ? 3.4 : 0;
      o.visible = y > lo - 0.9 - m && y < hi + 0.9 + m;
    }
  }
}

// ── 터치 조작 ──
const tc = $("#mtouch"), stick = $("#mstick"), knob = stick.querySelector("i");
const btns = $("#mbtns"), top = $("#mtop"), sheet = $("#msheet");
let look = null, mv = null;
const held = new Set();
function press(code, key, on) { if (on && !held.has(code)) { held.add(code); window.__key(code, key, "down"); } else if (!on && held.has(code)) { held.delete(code); window.__key(code, key, "up"); } }
const tap = (code, key) => window.__key(code, key);
window.__lookK = +(sget("m-look") || 1) || 1;
window.__mspd = +(sget("m-spd") || 0.5) || 0.5;
window.__mfov = +(sget("m-fov") || 68) || 68;                             // 걸을 때 화각 (설정)                          // 걷는 속도 배율 (player.js 에 PATCH — 기본 0.5)

tc.addEventListener("pointerdown", (e) => {
  if (look) return;
  look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  tc.setPointerCapture(e.pointerId); e.preventDefault();
});
tc.addEventListener("pointermove", (e) => {
  if (!look || e.pointerId !== look.id) return;
  const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY;
  const k = 2.1 * (window.__lookK || 1);
  if (!document.pointerLockElement) lock();
  window.__fakeLook(dx * k, dy * k); tutLook += Math.abs(dx) + Math.abs(dy); lookT.n++;
  e.preventDefault();
});
const lookEnd = (e) => { if (look && e.pointerId === look.id) look = null; };
tc.addEventListener("pointerup", lookEnd); tc.addEventListener("pointercancel", lookEnd);

stick.addEventListener("pointerdown", (e) => { mv = { id: e.pointerId, ...center() }; stick.setPointerCapture(e.pointerId); moveStick(e); e.preventDefault(); });
stick.addEventListener("pointermove", (e) => { if (mv && e.pointerId === mv.id) { moveStick(e); e.preventDefault(); } });
const stickEnd = (e) => { if (!mv || e.pointerId !== mv.id) return; mv = null; knob.style.transform = ""; for (const [c, k] of [["KeyW", "w"], ["KeyS", "s"], ["KeyA", "a"], ["KeyD", "d"], ["ShiftLeft", "Shift"]]) press(c, k, false); };
stick.addEventListener("pointerup", stickEnd); stick.addEventListener("pointercancel", stickEnd);
function center() { const r = stick.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 }; }
function moveStick(e) {
  let dx = e.clientX - mv.cx, dy = e.clientY - mv.cy; const d = Math.hypot(dx, dy), R = mv.R * 0.72;
  if (d > R) { dx *= R / d; dy *= R / d; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  const nx = dx / R, ny = dy / R, dead = 0.28;
  press("KeyW", "w", ny < -dead); press("KeyS", "s", ny > dead); press("KeyA", "a", nx < -dead); press("KeyD", "d", nx > dead);
  if (Math.hypot(nx, ny) > dead) { const n = performance.now(); tutMove += Math.min(0.1, (n - (mv.t || n)) / 1000) + 0.02; mv.t = n; }
  press("ShiftLeft", "Shift", d >= R * 0.98 && ny < -0.6);          // 끝까지 밀면 뛰기 (날 때는 빨리)
}

const HOLD = { up: ["KeyE", "e"], down: ["KeyQ", "q"] };          // 날기: 누르는 동안 오르내림
btns.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("button"); if (!b) return; e.preventDefault();
  const a = b.dataset.a, P = window.__p;
  if (HOLD[a]) { press(...HOLD[a], true); b.setPointerCapture?.(e.pointerId); return; }
  if (a === "jump") tap("Space", " ");
  else if (a === "e") tap("KeyE", "e");
  else if (a === "q") tap("KeyQ", "q");
  else if (a === "next") { if (P?.tour?.state?.phase === "travel") P.tour.next(); else tap("Space", " "); }   // 이동 중 = 한 번에 도착 (발표 화면 키보드는 두 번 눌러야 건너뜀)
  else if (a === "skip") { tap("Space", " "); if (window.__exp?.rev?.on) tap("Space", " "); }
  else if (a === "restart") { P.tour.jump(0); toRide(); }
  else if (a === "story") openStory(P?.stops?.[P?.tour?.state?.stop]?.dong);
  else if (a === "exp") window.__exp?.start?.();
  else if (a === "back") window.__exp?.toTour?.();
  else if (a === "land") tap("KeyV", "v");
  else if (a.startsWith("f")) { const n = a.slice(1); tap("Digit" + n, n); }
  setTimeout(ui, 60);
});
const holdEnd = (e) => { const b = e.target.closest?.("button"); const a = b?.dataset.a; if (HOLD[a]) press(...HOLD[a], false); };
btns.addEventListener("pointerup", holdEnd); btns.addEventListener("pointercancel", holdEnd);
top.addEventListener("click", (e) => { if (e.target.closest("button[data-a=menu]")) openSheet(); });

// ── 설정 ──
const TIMES = [["morning", "아침"], ["day", "한낮"], ["golden", "늦은 오후"], ["dusk", "해 질 녘"], ["night", "밤"]];
const QUAL = [["low", "가볍게"], ["mid", "보통"], ["high", "선명하게"]];
function openSheet() {
  const P = window.__p; if (!P) return;
  const m = P.mode?.(), fly = !!P.player?.state?.fly, curT = P.env?.state?.preset, bw = !!P.post?.opts?.bw;
  const times = TIMES.filter(([k]) => !PRESETS || PRESETS[k]);
  sheet.querySelector(".pane").innerHTML = `
    <h3><span><b>${mode === "walk" ? "Space" : "Synapse"}</b><small>${mode === "walk" ? (fly ? "날아다니는 중" : "걸어서 체험") : `플랫폼 ${platNo}번${m === "walk" || m === "exp" ? " · 동 안" : ""}`}</small></span><button data-a="close">닫기</button></h3>
    <button class="it" data-a="home">처음 화면으로<small>Station · Synapse · Space</small></button>
    <button class="it" data-a="tut">튜토리얼 다시 보기</button>
    <button class="it" data-a="map">내가 다닌 지도 보기</button>
    ${m === "ride" ? `<button class="it" data-a="plat">플랫폼 바꾸기<small>지금 ${platNo}번</small></button>` : ""}
    ${m === "walk" ? `<button class="it" data-a="fly" aria-pressed="${fly}">날아다니기<i class="sw"></i></button>` : ""}
    <div class="grp"><span>시간</span><div class="chips">${times.map(([k, n]) => `<button data-time="${k}" aria-pressed="${k === curT}">${n}</button>`).join("")}</div></div>
    <div class="grp"><span>화질</span><div class="chips">${QUAL.map(([k, n]) => `<button data-q="${k}" aria-pressed="${k === quality}">${n}</button>`).join("")}</div><p class="sub">${m === "ride" ? "플랫폼 타기는 늘 선명하게로 시작해요." : "처음엔 이 휴대폰에 맞춰 골라요."} 가볍게는 배터리와 열을 아껴요. 느려지면 스스로 한 단계 내려요.</p></div>
    ${m === "walk" ? `<div class="grp"><span>걷는 속도</span><input type="range" data-k="spd" min="0.25" max="1" step="0.05" value="${window.__mspd}" aria-label="걷는 속도"></div>` : ""}
    ${m === "walk" ? `<div class="grp"><span>화각 (눈 시야)</span><input type="range" data-k="fov" min="50" max="100" step="1" value="${window.__mfov}" aria-label="화각"><p class="sub">넓게 할수록 한 번에 많이 보이고, 좁게 하면 멀미가 덜해요.</p></div>` : ""}
    <div class="grp"><span>둘러보기 감도</span><input type="range" data-k="look" min="0.5" max="2" step="0.1" value="${window.__lookK || 1}" aria-label="둘러보기 감도"></div>
    <button class="it" data-a="bw" aria-pressed="${bw}">흑백 화면<i class="sw"></i></button>
    <button class="it" data-a="fs">${canFull() ? (document.fullscreenElement ? "전체 화면 끄기" : "전체 화면으로") : "홈 화면에 추가"}<small>${canFull() ? "주소창 · 탭을 가려요" : "주소창 없이 앱처럼 열려요"}</small></button>
    <p class="ver">판 ${window.__MVER || "-"}</p>`;
  sheet.classList.add("on");
}
const closeSheet = () => sheet.classList.remove("on");
sheet.addEventListener("click", (e) => {
  if (e.target === sheet) { closeSheet(); return; }
  const P = window.__p, b = e.target.closest("button"); if (!b || !P) return;
  const a = b.dataset.a;
  if (a === "close") closeSheet();
  else if (a === "home") { closeSheet(); setHash(""); show(home); }
  else if (a === "tut") { closeSheet(); tutAgain(); }
  else if (a === "map") { closeSheet(); if (P.space?.show?.() === false) P.hud?.toast?.("아직 그릴 지도가 없어요 — 조금 더 다녀 보세요", 2600); }
  else if (a === "plat") { closeSheet(); setHash("ride"); showPlat(); }
  else if (a === "fly") { tap("KeyV", "v"); b.setAttribute("aria-pressed", String(!!P.player?.state?.fly)); P.hud?.toast?.(P.player?.state?.fly ? "날아다니기 — 오른쪽 단추로 오르내려요" : "걷기로 돌아왔어요", 2200); ui(); }
  else if (a === "bw") { tap("KeyZ", "z"); b.setAttribute("aria-pressed", String(!!P.post?.opts?.bw)); }
  else if (b.dataset.time) { P.settings?.()?.resetSun?.(); P.env?.setPreset?.(b.dataset.time); for (const x of sheet.querySelectorAll("[data-time]")) x.setAttribute("aria-pressed", String(x === b)); }
  else if (b.dataset.q) { quality = b.dataset.q; sset("m-q", quality); P.setQuality?.(quality); for (const x of sheet.querySelectorAll("[data-q]")) x.setAttribute("aria-pressed", String(x === b)); }
});
sheet.addEventListener("input", (e) => { if (e.target.type !== "range") return; if (e.target.dataset.k === "spd") { window.__mspd = +e.target.value; sset("m-spd", window.__mspd); } else if (e.target.dataset.k === "fov") { window.__mfov = +e.target.value; sset("m-fov", window.__mfov); applyFov(true); } else { window.__lookK = +e.target.value; sset("m-look", window.__lookK); } });
$("#mspace-x").addEventListener("click", () => window.__p?.space?.hide?.());
$("#mrot .keep").addEventListener("click", () => document.body.classList.add("keep-portrait"));

// 지금 상황에 맞는 단추 (0.3초마다 + 누른 뒤)
let lastSig = "";
const toRide = () => { const P = window.__p; if (P.ride) P.ride.view = 3; P.setMode("ride"); };
let wasMode = ""; const lookT = { n: 0 };
function faceOpen() {                                                     // 동에 도착했는데 바로 앞이 벽이면 트인 쪽으로 돌려 세움
  const P = window.__p, st = P?.player?.state, q = st?.pos; if (!q || !window.__mray || P.mode() !== "walk") return;
  const D = (a) => Math.min(9, window.__mray(q.x, q.y + 1.5, q.z, -Math.sin(a), 0, -Math.cos(a), 12) ?? 12), y0 = st.yaw; if (D(y0) > 2.6) return;
  let b = -1e9, by = y0; for (let i = 0; i < 24; i++) { const a = y0 + i / 24 * Math.PI * 2, s = Math.min(D(a), D(a - 0.12), D(a + 0.12)) + 1.4 * Math.cos(a - y0); if (s > b) { b = s; by = a; } } st.yaw = by;
}
function ui() {
  const P = window.__p; if (!P) return;
  if (P.mode?.() === "ride" && P.tour?.state?.phase === "outro") { window.__keepTour = true; P.setMode("tour"); }        // 마지막 = 발표처럼 브릿지 전체가 보이는 자리로 (플랫폼은 차고지로 들어감)
  else if (document.body.classList.contains("mready") && P.mode?.() === "tour" && P.tour?.state?.phase !== "outro" && !pages.some((p) => p.classList.contains("on"))) toRide();
  { const mm = P.mode?.(); if (wasMode === "exp" && mm === "walk") for (const t of [400, 1500]) setTimeout(() => { if (!lookT.n) faceOpen(); }, t); if (mm === "exp") lookT.n = 0; wasMode = mm; }
  const m = P.mode?.(), ts = P.tour?.state || {}, fly = m === "walk" && !!P.player?.state?.fly;
  document.body.classList.toggle("m-km", m === "walk" && !!P.dongIn?.isInside?.());   // 동 안 = 키맵 (그 층 평면 + 내 자리 — main.js 미니맵이 그림)
  const B = [];
  const rv = P.ride || {}, pl = window.__plat, inP = m === "ride" && rv.view === 3 && !!rv.unit?.main && !!pl?.ready?.();
  if (m === "ride") {
    const sp = P.stops?.[ts.stop];
    if (inP && !pl.walk?.anim) { if (pl.atTop?.()) B.push(["e", ts.phase === "travel" ? "멈추면 내릴 수 있어요" : "브릿지에 내리기", ts.phase === "travel" ? "" : "big"], ["q", "플랫폼으로 내려가기", ""]); else if (pl.nearLift?.()) B.push(["e", "승강기 타기", "big"]); }
    if (ts.phase === "hold") {
      if (window.__exp?.available?.() && sp?.dong) B.push(["exp", `${sp.dong}동 체험하기`, "big"]);       // 동에 멈추면 체험하기 → 승강기 · 도킹 브릿지 → 동 안 (2026-12-13 사용자)
      if (sp?.dong && STORY[sp.dong]) B.push(["story", "스토리 보기", "story"]);
      const last = ts.stop >= (P.stops?.length || 1) - 1;
      B.push(last ? ["next", "전체 모습 보기", ""] : ["next", ts.stop === 0 ? "출발" : "다음 동", ""]);
      if (sp?.dong && !P.dongInfo?.[sp.dong]?.depot && warmed !== sp.dong && origPrewarm) { warmed = sp.dong; origPrewarm(sp.dong).catch?.(() => null); }   // 그 동 내부 모형을 미리 (브릿지에 내려 걸어 들어갈 때)
    } else if (ts.phase === "travel") B.push(["next", "바로 도착", ""]);
  } else if (m === "tour" && ts.phase === "outro") B.push(["restart", "처음부터", "big"]);
  else if (m === "exp") B.push(["skip", "건너뛰기", ""]);
  else if (m === "walk") {
    if (window.__exp?.canBack?.()) B.push(["back", "플랫폼으로 돌아가기", "big"]);
    const pr = $("#prompt"), lift = $("#inLift");
    if (!fly && pr && pr.classList.contains("on") && /<kbd>E<\/kbd>/.test(pr.innerHTML)) B.push(["e", pr.textContent.replace(/^\s*E\s*/, "").split("—")[0].trim() || "타기", "big"]);
    if (lift && lift.style.display === "block") {
      const lv = (lift.textContent.match(/\(([^)]*)층\)/) || [])[1]; const now = +(lift.textContent.match(/지금 (\d+)층/) || [])[1];
      for (const n of (lv || "").split("·").map((s) => +s.trim()).filter(Boolean)) B.push([`f${n}`, `${n}층`, n === now ? "now" : "fl"]);
    }
    if (fly) B.push(["up", "올라가기", ""], ["down", "내려가기", ""], ["land", "날기 끄기", "on"]);
    else B.push(["jump", "점프", ""]);
  }
  const sig = JSON.stringify(B);
  if (sig !== lastSig) {
    lastSig = sig;
    const fl = B.filter((x) => /^f\d/.test(x[0])), rest = B.filter((x) => !/^f\d/.test(x[0]));
    const bt = ([a, t, c]) => `<button data-a="${a}" class="${c}">${esc(t)}</button>`;
    btns.innerHTML = (fl.length ? `<div class="row">${fl.map(bt).join("")}</div>` : "") + rest.map(bt).join("");
  }
  if (m === "walk") applyFov(false);
  const stickOn = m === "walk" || inP;
  stick.style.display = stickOn ? "" : "none";
  document.body.classList.toggle("m-stick", stickOn); document.body.classList.toggle("m-fly", fly);
  document.body.classList.toggle("m-walk", m === "walk"); document.body.classList.toggle("m-tour", m === "ride" || m === "tour");
  if (!pages.some((p) => p.classList.contains("on")) && !sheet.classList.contains("on") && !matchMedia("(orientation: portrait)").matches) {      // 튜토리얼 (보겠다고 한 사람 · 처음 한 번)
    if (m === "ride" && ts.phase === "hold" && ts.stop === 0 && inP) tut("ride");
    else if (m === "ride" && ts.phase === "hold" && ts.stop > 0 && window.__exp?.available?.()) tut("stop");
    else if (m === "walk" && !P.dongIn?.isInside?.() && !window.__exp?.canBack?.()) tut("walk");
  }
}

// ── 시작 ──
const h0 = parseHash();
if (h0?.m === "inside") show(pick);
else if (h0?.pick) showPlat();
else if (h0) start(h0.m, h0.p);
else show(home);


// ── 화각 (걸을 때) ──
function applyFov(force) {
  const c = window.__p?.camera; if (!c || window.__p?.mode?.() !== "walk") return;
  window.__fovWalk = window.__mfov;
  if (force || Math.abs(c.fov - window.__mfov) > 0.5) { c.fov = window.__mfov; c.updateProjectionMatrix(); }
}

// ── 전체 화면 ──
function canFull() { return !!document.documentElement.requestFullscreen && !/iPhone|iPod/.test(navigator.userAgent); }
const standalone = () => matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || navigator.standalone === true;
function toggleFull() {
  if (canFull()) {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(() => screen.orientation?.lock?.("landscape")).catch(() => {});
  } else showA2HS(true);
}
function showA2HS(force) {
  if (standalone()) return;
  if (!force && (window.__a2hsShown || ssget("m-a2hs-later"))) return;
  window.__a2hsShown = true;
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua), kakao = /KAKAOTALK/i.test(ua), inapp = kakao || /NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|everytimeApp|DaumApps|wv\)/i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua), crios = /CriOS/i.test(ua);
  const SHARE = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style="vertical-align:-3px"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  let body = "", act = "";
  if (inapp) {
    body = `<p>지금은 ${kakao ? "카카오톡" : "앱"} 안의 브라우저라서 홈 화면에 추가할 수 없어요. ${ios ? "사파리" : "크롬 · 삼성 인터넷"}으로 열어 주세요.</p>
      ${ios ? `<ol><li>아래(또는 위) 막대의 <b>⋯</b> 또는 ${SHARE}</li><li><b>Safari로 열기</b> (다른 브라우저로 열기)</li></ol>` : ""}`;
    if (kakao) act = `<button data-a="ext" class="go">${ios ? "Safari" : "크롬"}로 열기</button>`;
    else if (android) act = `<button data-a="chrome" class="go">크롬으로 열기</button>`;
  } else if (window.__bip) {
    body = `<p>홈 화면에 추가하면 주소창 없이 앱처럼 가로 전체 화면으로 열려요.</p>`;
    act = `<button data-a="install" class="go">홈 화면에 추가</button>`;
  } else if (ios) {
    body = `<p>홈 화면에 추가하면 주소창 없이 앱처럼 전체 화면으로 열려요.</p>
      <ol><li>${crios ? "오른쪽 위" : "아래(또는 위) 막대"}의 <b>공유</b> ${SHARE}</li><li><b>홈 화면에 추가</b></li><li>홈 화면의 <b>Makes</b> 아이콘으로 열기</li></ol>`;
  } else if (android) {
    body = `<p>홈 화면에 추가하면 주소창 없이 앱처럼 가로 전체 화면으로 열려요.</p>
      <ol>${samsung ? `<li>아래 막대의 <b>≡</b> (메뉴)</li><li><b>현재 페이지 추가</b> → <b>홈 화면</b></li>` : `<li>오른쪽 위 <b>⋮</b> (메뉴)</li><li><b>홈 화면에 추가</b> (또는 <b>앱 설치</b>)</li>`}<li>홈 화면의 <b>Makes</b> 아이콘으로 열기</li></ol>`;
  } else {
    body = `<p>휴대폰으로 열면 홈 화면에 추가해 앱처럼 쓸 수 있어요.</p>`;
  }
  let el = $("#ma2hs");
  if (!el) {
    el = document.createElement("div"); el.id = "ma2hs"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "홈 화면에 추가");
    el.addEventListener("click", async (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (e.target === el || a === "later") { el.classList.remove("on"); ssset("m-a2hs-later", 1); setTimeout(askTut, 250); return; }
      if (a === "install" && window.__bip) {
        const bp = window.__bip; window.__bip = null;
        try { await bp.prompt(); const r = await bp.userChoice; if (r?.outcome === "accepted") { el.classList.remove("on"); setTimeout(askTut, 400); } } catch { /* */ }
      } else if (a === "ext") location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
      else if (a === "chrome") location.href = "intent://" + location.host + location.pathname + location.search + location.hash + "#Intent;scheme=https;package=com.android.chrome;end";
    });
    document.body.append(el);
  }
  el.innerHTML = `<div class="card"><img class="ic" src="m/icon-192.png" alt=""><div><b>Makes 를 홈 화면에</b>${body}
    <div class="row">${act}<button data-a="later">나중에</button></div></div></div>`;
  el.classList.add("on");
}
// 크롬 · 삼성 인터넷의 설치 신호가 늦게 오면 안내를 '홈 화면에 추가' 단추로 바꿈
window.addEventListener("__bip", () => { if ($("#ma2hs")?.classList.contains("on")) showA2HS(true); });
window.addEventListener("appinstalled", () => { $("#ma2hs")?.classList.remove("on"); setTimeout(askTut, 400); });
document.addEventListener("click", (e) => { if (e.target.closest("#msheet [data-a=fs]")) { toggleFull(); setTimeout(() => sheet.classList.remove("on"), 50); } }, true);
if (!standalone()) {
  const hint = document.createElement("button"); hint.className = "a2hs-hint"; hint.textContent = "홈 화면에 추가 (주소창 없이)";
  hint.addEventListener("click", () => showA2HS(true)); home.append(hint);
  setTimeout(() => { showA2HS(false); if (!$("#ma2hs")?.classList.contains("on")) askTut(); }, 900);                                   // QR 로 들어오면 바로 (닫으면 이 탭에서는 다시 안 뜸)
}
else setTimeout(askTut, 900);
// 새 판: 앱을 다시 열거나 돌아올 때마다 확인 → 새 판이 오면 처음 화면이면 바로 새로 고침, 체험 중이면 알림
(() => {
  const SWC = navigator.serviceWorker; if (!SWC) return;
  const had = !!SWC.controller; let done = false;
  const go = (v) => {                                                      // 같은 판으로 두 번은 안 감 (되풀이 방지)
    const k = "m-upd-" + (v || "sw"); if (ssget(k)) return false; ssset(k, 1);
    const q = new URLSearchParams(location.search); q.set("r", v || Date.now().toString(36));
    location.replace(location.pathname + "?" + q + location.hash); return true; };
  const fresh = (v) => { if (done) return; done = true;
    if (!booted) { go(v); return; }
    const t = document.createElement("button"); t.className = "mupd"; t.textContent = "새 판이 있어요 — 눌러서 다시 열기";
    t.addEventListener("click", () => { if (!go(v)) location.reload(); }); document.body.append(t); };
  try { SWC.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    const chk = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") chk(); });
    window.addEventListener("pageshow", chk); setInterval(chk, 5 * 60e3);
  }).catch(() => {}); } catch { /* 아티팩트 틀 등 */ }
  SWC.addEventListener("controllerchange", () => { if (had) fresh(); });
  // 서비스 워커가 생기기 전에 받은 옛 판(홈 화면 아이콘) — 첫 화면의 판 번호를 서버 것과 견줌
  const byIndex = () => fetch("index.html", { cache: "no-store" }).then((r) => r.text()).then((h) => {
    const v = (h.match(/__MVER\s*=\s*"([0-9a-f]+)"/) || [])[1];
    if (v && window.__MVER && v !== window.__MVER) fresh(v);
  }).catch(() => {});
  byIndex(); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") byIndex(); });
})();

// ── 플랫폼 평면 미리보기 → 확정하면 출발 ──
const pv = document.createElement("div"); pv.id = "mpv"; pv.setAttribute("role", "dialog"); platPg.append(pv);
// 3D 미리보기 — 닫으면 그림판을 통째로 버림 (세계를 지을 때 메모리를 비워 둠)
let pv3 = null, pvSeq = 0;
const pvHost = document.createElement("div"); pvHost.className = "pv3";
function closePv() { pvSeq++; pv.classList.remove("on"); pv3?.dispose(); pv3 = null; window.__pv3 = null; }
async function loadPv3(p) {
  const me = ++pvSeq, note = (t) => { const e = pv.querySelector(".pv3s"); if (e) { e.textContent = t; e.hidden = !t; } };
  note("3D 불러오는 중"); pv3?.clear();
  try {
    const [m, buf] = await Promise.all([import("./platview.js"), window.__decoded(p.file)]);
    if (me !== pvSeq) return;
    const dat = JSON.parse(new TextDecoder().decode(buf));
    pv3 ??= m.createPlatView(pvHost); window.__pv3 = pv3; pv3.set(dat.mesh); note("");
  } catch (e) { if (me === pvSeq) { console.warn("[휴대폰] 플랫폼 3D", e); note("3D를 불러오지 못했어요"); } }
}
function openPlanPv(no) {
  const p = PLATS.find((x) => x.no === no); if (!p) return;
  const i = PLATS.indexOf(p);
  pv.innerHTML = `<div class="pvc">
    <div class="pvh"><b>${p.no}번 플랫폼</b><small>${p.no === platNo ? "지금 고른 플랫폼" : p.baked ? "빛을 구운 실내" : "플랫폼 타입"}</small></div>
    <div class="pvs">
      <figure><div class="pvimg">${p.plan ? `<img src="${esc(p.plan)}" alt="${p.no}번 플랫폼 평면">` : p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : ""}</div><figcaption>1층 평면</figcaption></figure>
      <figure><div class="pvimg pvm"><span class="pv3s" role="status"></span></div><figcaption>3D, 끌어서 돌려 보세요</figcaption></figure>
    </div>
    <div class="pvb">
      <button data-a="prev" ${i <= 0 ? "disabled" : ""} aria-label="이전 플랫폼">‹</button>
      <button data-a="close">다른 플랫폼 고르기</button>
      <button data-a="go" class="go">이 플랫폼으로 출발</button>
      <button data-a="next" ${i >= PLATS.length - 1 ? "disabled" : ""} aria-label="다음 플랫폼">›</button>
    </div></div>`;
  pv.dataset.no = no; pv.querySelector(".pvm").prepend(pvHost); pv.classList.add("on"); loadPv3(p);
}
pv.addEventListener("click", (e) => {
  e.stopPropagation();
  const b = e.target.closest("button[data-a]"); if (!b) { if (e.target === pv) closePv(); return; }
  const no = +pv.dataset.no, i = PLATS.findIndex((x) => x.no === no);
  if (b.dataset.a === "close") closePv();
  else if (b.dataset.a === "prev" && i > 0) openPlanPv(PLATS[i - 1].no);
  else if (b.dataset.a === "next" && i < PLATS.length - 1) openPlanPv(PLATS[i + 1].no);
  else if (b.dataset.a === "go") { closePv(); tryLandscape(); start("ride", no); }
});

// ── 동 스토리 (글 · 사진) ──
const STORY = window.__STORY || {};
const st = document.createElement("div"); st.id = "mstory"; st.setAttribute("role", "dialog"); document.body.append(st);
function openStory(d) {
  const s = STORY[d]; if (!s) return;
  const para = (t) => String(t || "").split(/\n+/).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join("");
  st.innerHTML = `<div class="sc">
    <header><div><small>${esc(d)}동${s.station ? " · " + esc(s.station) : ""}</small><h2>${esc(s.title || d + "동")}</h2>${s.subtitle ? `<p class="sub">${esc(s.subtitle)}</p>` : ""}</div><button data-a="close" aria-label="닫기">닫기</button></header>
    <div class="body">
      ${s.lead ? `<p class="lead">${esc(s.lead)}</p>` : ""}
      ${para(s.text)}
      ${(s.imgs || []).length ? `<div class="ph">${s.imgs.map((im) => `<figure><img src="${esc(im.src)}" alt="${esc(im.cap)}" loading="lazy"></figure>`).join("")}</div>` : ""}
      ${s.arch_title || s.arch_text ? `<h3>${esc(s.arch_title || "건축")}</h3>${para(s.arch_text)}` : ""}
      ${(s.points || []).length ? `<ul>${s.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    </div></div>`;
  st.classList.add("on"); st.querySelector(".body").scrollTop = 0;
}
st.addEventListener("click", (e) => { if (e.target === st || e.target.closest("[data-a=close]")) st.classList.remove("on"); });
for (const ev of ["pointerdown", "touchstart", "touchmove", "wheel"]) st.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });

// ── 첫 화면을 보는 동안 출발에 필요한 자료를 미리 받아 둠 (서비스 워커가 폰에 저장 → 출발하면 바로) ──
(() => {
  const L = window.__PREFETCH || []; if (!L.length || !("serviceWorker" in navigator)) return;
  const ac = new AbortController(); let i = 0, done = 0;
  const stop = () => ac.abort();
  window.__prefetchStop = stop;
  const conn = navigator.connection; if (conn?.saveData) return;              // 데이터 절약 모드면 안 함
  const one = async () => {
    while (i < L.length && !ac.signal.aborted) {
      const f = L[i++];
      try { const r = await fetch(new URL(f, document.baseURI).href, { signal: ac.signal, priority: "low" }); await r.arrayBuffer(); done++; } catch { /* 멈춤 · 실패 */ }
    }
  };
  navigator.serviceWorker.ready.then(() => setTimeout(() => { if (!booted) for (let k = 0; k < 3; k++) one(); }, 1200)).catch(() => {});
  window.__prefetchState = () => ({ done, total: L.length, stopped: ac.signal.aborted });
})();
