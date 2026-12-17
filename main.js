// 발표 화면 — 시작: 자료 받기 → 세계 만들기(실제 지형 · 마을 · 나무 · 바다) → 메뉴 → 걷기 · 주거동 타기 · 발표 투어.
// 주소 뒤에: ?mode=walk|ride|tour (메뉴 건너뜀) · ?stop=3 · ?time=day|golden|morning|dusk · ?q=high|mid|low · ?hud=0 · ?bench=1 · ?hold=5 · ?speed=1.3 · ?capture=1
import * as THREE from "three";
import { installFogChunks, createEnv, U, PRESETS } from "./env.js";
import { createWater, bakeHeight, bakeUnder } from "./water.js";
import { createSettings } from "./settings.js";
import { createRain } from "./weather.js";
import { createLife } from "./life.js";
import { createElevators } from "./elevators.js";
import { createSeaFun } from "./seafun.js";
import { createMemory } from "./memory.js";
import { createSpaceMap } from "./spacemap.js";
import { createSound } from "./sound.js";
import { createBoats } from "./boats.js";
import { createSigns } from "./signs.js";
import { createAirMotes } from "./airmotes.js";
import { createLightning } from "./weather.js";
import { createSpray } from "./spray.js";
import { createUnderwater } from "./underwater.js";
import { loadGLB, siteMeshes, mergeByClass, meshesFromBuckets, clusterGeometry, shellGeometry, smoothNormals, houseObject, buildSkirt, mats, s2w, bridgeSU, weldNormals } from "./world.js";
import { createPost } from "./post.js";
import { makePath, resolveStops, createTour } from "./tour.js";
import { createDongSplit } from "./dongsplit.js";
import { createDongOpen } from "./dongopen.js";
import { createDockWalk } from "./dockwalk.js";
import { createResident } from "./resident.js";
import { createPlateCross } from "./platecross.js";
import { createPlanCard } from "./plancard.js";
import { createNationwide } from "./nationwide.js";
import { fixCrowd } from "./crowdfix.js";
import { loadSky } from "./sky.js";
import { createLOD } from "./m/lod2.js";
import { createHud, createFps } from "./hud.js";
import { MeshBVH, CENTER } from "three-mesh-bvh";
import { textureArrays } from "./textures.js";
import { buildTerrain, terrainMaterial, terrainShadowProxy, findPillars, TERRAIN_IDS, TERR_ORTHO, terrainLOD } from "./terrain.js";
import { makeGeo, mosaic, demSampler, colorSampler, orthoTexture, orthoGroundMaterial, GROUND_HI } from "./geo.js";
import { buildVillage, villageMaterial, acUnits, houseDetails, BUILDING_IDS } from "./buildings.js";
import { createDebris } from "./debris.js";
import { createDepotTrench } from "./depot.js";
import { createPlatform } from "./platform.js";
import { createExperience } from "./experience.js";
import { createRealSite } from "./realsite.js";
import { createLandmarks } from "./landmarks.js";
import { createGreenhouses } from "./greenhouse.js";
import { findLots, lotsFromPolys } from "./parking.js";
import { createVegetation, treeSpots } from "./vegetation.js";
import { buildColliders, createPlayer } from "./player.js";
import { createStory } from "./story.js";
import { createPhysics } from "./physics.js";
import { createBirds } from "./birds.js";
import { createShrubs } from "./shrubs.js";
import { drawSketchMap } from "./sketchmap.js";
import { createPaving } from "./paving.js";
import { createGGlow } from "./gglow.js";
import { ARCH_IDS, setArchTextures, ARCH_U } from "./materials.js";
import { createInterior } from "./interior.js";
import { createCrowdSim } from "./crowdsim.js";
import { createSystemScene } from "./sysscene.js";

installFogChunks();
const Q = new URLSearchParams((window.__MQ ?? location.search));
const BENCH = Q.get("bench") === "1", CAPTURE = Q.get("capture") === "1";
const loadEl = document.getElementById("load"), loadBar = loadEl.querySelector(".bar i"), loadMsg = loadEl.querySelector(".msg");
const setLoad = (frac, msg) => { loadBar.style.width = `${Math.round(frac * 100)}%`; if (msg) loadMsg.textContent = msg; story?.setLoad(frac, msg); };
const log = (...a) => console.log("[발표]", ...a);

const view = document.getElementById("view");
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", stencil: false, alpha: false });
// 그래픽 카드가 끊기면(드라이버 다시 켜짐 · 메모리 부족) 까만 화면으로 멈춰 있지 않고 스스로 다시 불러옴 — 1분 안에 되풀이되면 그만
renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); const n = Date.now(), last = +sessionStorage.getItem("gl-lost") || 0; sessionStorage.setItem("gl-lost", n); console.warn("[발표] 그래픽 연결이 끊김"); if (n - last > 60000) setTimeout(() => location.reload(), 800); });
  renderer.debug.checkShaderErrors = Q.get("chk") === "1";            // 셰이더 오류 글을 묻지 않음 (물을 때마다 GPU 를 기다림) — 점검할 때만 ?chk=1
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = !window.__MOBILE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
view.append(renderer.domElement);
const gl = renderer.getContext();
const dbg = gl.getExtension("WEBGL_debug_renderer_info");
const GPU = (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "GPU").replace(/ANGLE \((.*)\)/, "$1").replace(/, *Direct3D.*$/, "").slice(0, 60);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0.0001);           // USE_FOG 표시 — 값은 env.js U
const camera = new THREE.PerspectiveCamera(42, 1, 1.5, 20000);
camera.position.set(400, 400, 400);
const post = createPost(renderer);
// 한 장의 GPU 시간 (EXT_disjoint_timer_query_webgl2 — 없으면 0): 네 장에 한 번 재서 고르게 섞음
const gpuT = (() => { const gl = renderer.getContext(), ext = gl.getExtension?.("EXT_disjoint_timer_query_webgl2"); let cur = null, n = 0, ema = 0; const pend = [];
  return { begin() { if (!ext || cur || (n++ & 3) || pend.length > 6) return; cur = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, cur); },
    end() { if (cur) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(cur); cur = null; }
      while (pend.length && gl.getQueryParameter(pend[0], gl.QUERY_RESULT_AVAILABLE)) { const q = pend.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; ema = ema ? ema + (v - ema) * 0.15 : v; } gl.deleteQuery(q); } },
    ms: () => ema }; })();
if (["msaa", "none"].includes(new URLSearchParams((window.__MQ ?? location.search)).get("aa"))) post.opts.taa = false;   // aa=taa(기본) · msaa · none

const QUALITY = {
  // MSAA 는 TAA 와 함께라 2 로 (4 → 2: 1080p 에서 GPU 1ms 덜, 2026-11-26 FPS 점검)
  high: { name: "높음", maxScale: Math.min(window.__MOBILE ? 2.6 : 1.25, devicePixelRatio || 1), shadow: 4096, samples: window.__MOBILE ? 0 : 2, bloom: 0.055, ao: 0.85 },
  mid: { name: "보통", maxScale: window.__MOBILE ? 2.0 : 0.9, shadow: 2048, samples: window.__MOBILE ? 0 : 2, bloom: 0.05, ao: 0.8 },
  low: { name: "낮음", maxScale: window.__MOBILE ? 1.25 : 0.7, shadow: 2048, samples: 0, bloom: 0.045, ao: 0, refl: false },
};
let quality = QUALITY[Q.get("q")] ? Q.get("q") : "high";
const M_START = { low: 0.95, mid: 1.25, high: 1.6 }; let scale = window.__MOBILE ? M_START[quality] : QUALITY[quality].maxScale;
let fps = null, cpuMs = 0;
// 화소 예산 (2026-12-03 FPS 점검 — 3440×1440 모니터에서 한 장 15ms): 안쪽 렌더 화소 수를 PX_BUDGET 까지만 (그 위는 TAA · 선명도로 키워 보여 줌).
//   1920×1080 · 2560×1440 은 거의 그대로(100% · 95%), 3440×1440 = 82%, 4K = 63%. 주소 ?px=<백만 화소> (0 = 제한 없음).
const PX_BUDGET0 = Q.get("px") != null ? +Q.get("px") * 1e6 : 2.9e6;
const pxCap = () => { const a = view.clientWidth * view.clientHeight, PX_BUDGET = window.__MOBILE ? ({ low: 0.6, mid: 1.4, high: 2.4 }[quality] || 0.6) * 1e6 : PX_BUDGET0; return PX_BUDGET > 0 && a > 0 ? Math.sqrt(PX_BUDGET / a) : 9; };
let resizeHook = null;
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  scale = Math.min(scale, pxCap());
  { const d = window.__MOBILE ? window.__mDpr(quality, scale) : 1, k = w + 'x' + h + '@' + d; if (!window.__MOBILE || k !== window.__mCanvas) { window.__mCanvas = k; renderer.setPixelRatio(d); renderer.setSize(w, h, false); } }
  post.setSize(w * scale, h * scale);
  resizeHook?.(w * scale * h * scale);
  camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  fps?.setInfo({ scale, w: Math.round(w * scale), h: Math.round(h * scale), quality: QUALITY[quality].name });
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ── 시작 이야기 (발표.json 의 story — 그림 카드) : 세계를 짓는 동안 먼저 보여 줌 ──
//    같은 탭에서 이미 봤으면(새로 고침 · 주거동 바꾸기) 건너뜀. ?intro=1 이면 늘, ?intro=0 이면 안 봄.
const SH = {};                                   // boot 가 채움: live · unlive · toStart · colorIn · done
let story = null, storyMap = null;
SH.map = () => storyMap;                          // 이야기 지도 자료 (자료 목록을 받으면 점 · 선, 지형이 지어지면 바탕 지도)
const storyWanted = !BENCH && !CAPTURE && Q.get("intro") !== "0" && !Q.get("mode") && !Q.get("inside") && Q.get("stop") == null
  && (Q.get("intro") === "1" || !sessionStorage.getItem("makes-story-seen"));
const storyReady = storyWanted ? fetch("/api/text").then((r) => r.json()).then((r) => {
  const data = r?.text?.story;
  if (!data || !(data.cards || []).length) return null;
  story = createStory({ data, base: "/data/발표/", hooks: {
    map: () => SH.map?.() ?? null,
    live: (c) => SH.live?.(c) ?? false, unlive: () => SH.unlive?.(), film: (on) => SH.film?.(on), toStart: (sp) => SH.toStart?.(sp) ?? false,
    colorIn: (ms) => SH.colorIn?.(ms), done: () => SH.done?.() } });
  return story;
}).catch((e) => { console.warn("[발표] 이야기를 못 열었습니다", e); return null; }) : Promise.resolve(null);

async function boot() {
  setLoad(0.02, "자료 목록을 받는 중…");
  const man = await (await fetch("/api/manifest")).json();
  if (man.error) throw new Error(man.error);
  const text = man.text || {};
  if (BENCH) { text.advance = "auto"; if (text.intro) text.intro.hold = 4; for (const s of text.stops || []) s.hold = 5; }
  else if (!Q.get("hold") && text) text.advance = "manual";                  // 늘 수동 — Space 를 눌러야 다음 (2026-12-12 사용자)
  if (Q.get("hold")) { const hsec = +Q.get("hold"); text.advance = "auto"; if (text.intro) text.intro.hold = hsec; for (const s of text.stops || []) s.hold = hsec; }
  if (Q.get("speed")) { const k = +Q.get("speed"); text.route = { ...(text.route || {}), speed: (text.route?.speed || 18) * k, max_speed: (text.route?.max_speed || 34) * k }; }
  for (const w of man.warn || []) console.warn("[발표]", w);
  {  // 시작 이야기 지도: 점(동 자리) · 선(실제 브릿지) — 바탕 연필 지도는 지형이 지어진 뒤 (아래 '마을' 다음)
    const Bd = man.bounds || { min: [-600, -800, 0], max: [600, 400, 100] };
    const r0 = { x0: Bd.min[0], x1: Bd.max[0], z0: -Bd.max[1], z1: -Bd.min[1] }, S0 = 1400;
    const toPx = (x, z) => [((x - r0.x0) / (r0.x1 - r0.x0)) * S0, ((z - r0.z0) / (r0.z1 - r0.z0)) * S0];
    const stations = Object.fromEntries(Object.entries(man.dongs).filter(([, e]) => !e.depot && e.center).map(([d, e]) => [d, [e.center[0], -e.center[1]]]));
    const rid = text.route?.bridge;
    const bridges = man.bridges.filter((b) => b.centerline?.length > 1).sort((a, b) => (b.id === rid) - (a.id === rid)).map((b) => b.centerline.map((q) => [q[0], -q[1]]));
    storyMap = { toPx, size: S0, stations, bridges };
  }
  // ── 실제 지도 자료 (발표.json geo = 사이트 원점 위경도): 위성사진 · 실제 고도 — 모델을 받는 동안 같이 받음. ?geo=0 = 안 씀 ──
  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
  const geoJobs = {};
  if (text.geo?.lat0 && Q.get("geo") !== "0") {
    const G0 = makeGeo(text.geo.lat0, text.geo.lon0), Bd = man.bounds, cx = (Bd.min[0] + Bd.max[0]) / 2, cy = (Bd.min[1] + Bd.max[1]) / 2;
    const wide = { x0: cx - 8000, x1: cx + 8000, y0: cy - 8000, y1: cy + 8000 };
    geoJobs.inner = mosaic(G0, { x0: Bd.min[0] - 60, x1: Bd.max[0] + 60, y0: Bd.min[1] - 60, y1: Bd.max[1] + 60 }, 17, "sat").catch(() => null);
    geoJobs.dem = mosaic(G0, wide, 13, "dem").catch(() => null);
    geoJobs.outer = mosaic(G0, wide, 14, "sat").catch(() => null);
    const cr = document.createElement("div"); cr.className = "hud opt"; cr.id = "credit";
    cr.style.cssText = "right:18px;bottom:8px;font-size:10.5px;color:rgba(244,241,234,.55);text-align:right";
    cr.textContent = "위성사진 © 브이월드(국토교통부) · 고도 © Mapzen · AWS Terrain Tiles (SRTM 외) · D동 수조 3D 스캔 © ffishAsia and floraZia · DigitalLife3D · VapTor · RISD Nature Lab · CaptainObvious · Blaret (CC BY 4.0)"; document.body.append(cr);
  }

  const skyJob = Q.get("sky") === "0" ? null : loadSky(man.sky, (...a) => console.log("[발표]", ...a));      // 하늘 보임 칸 (큰 그늘)
  const env = createEnv(renderer, scene, camera);                          // camera → 계단식 그림자(CSM)
  env.setPreset(Q.get("time") || text.time || "golden");
  const SEA = -2.25;
  const water = createWater(renderer, env, { seaLevel: SEA });
  U.uFogH0.value = SEA;
  scene.add(water.ocean);

  // ── 받기 (모델 · 사진 질감 함께) ──
  const bytes = { got: 0, total: 95e6 };
  const onBytes = (n) => { bytes.got += n; setLoad(0.04 + 0.45 * Math.min(1, bytes.got / bytes.total)); };
  const site = new THREE.Group(); site.name = "사이트(원본)"; scene.add(site);
  const models = new THREE.Group(); models.name = "모델"; scene.add(models);
  const S = { ground: [], bldg: [], tree: [], model: [] }, streamsSrc = [];
  const dongMeshes = {};
  const addSite = (glb) => {
    const { meshes, lakes } = siteMeshes(glb, water.lakeMat);
    for (const m of meshes) { const k = m.userData.kind; (k === "ground" || k === "road" || k === "walk" ? S.ground : k === "bldg" ? S.bldg : S.tree).push(m); site.add(m); }
    for (const l of lakes) { if (l.userData.stream) streamsSrc.push(l); else scene.add(l); }   // 하천은 지형이 파서 새 물 판으로 (2026-11-28)
    return meshes;
  };
  const jobs = [];
  const texJob = Promise.all([textureArrays(TERRAIN_IDS), textureArrays(BUILDING_IDS)]);
  const archJob = textureArrays(ARCH_IDS).then(setArchTextures).catch((e) => console.warn("[발표] 건축 질감을 못 받았습니다", e));   // 동 · 브릿지 · 주거동 실사 재질
  const gGlow = createGGlow(man.g_ride, U); if (gGlow) scene.add(gGlow.group);                  // G동 밤 불빛 (유리 · 철골 · 빛줄기)
  if (man.site) jobs.push(loadGLB(man.site, onBytes).then(addSite));
  for (const [d, e] of Object.entries(man.dongs)) {
    if (e.site) jobs.push(loadGLB(e.site, onBytes).then(async (g) => {
      const ms = addSite(g);
      if (!ms.some((m) => ["ground", "road", "walk"].includes(m.userData.kind)) && e.site_fallback) {
        const { meshes } = siteMeshes(await loadGLB(e.site_fallback, onBytes), water.lakeMat);
        for (const m of meshes) if (["ground", "road", "walk"].includes(m.userData.kind)) { site.add(m); S.ground.push(m); }
      }
    }));
    if (e.model) jobs.push(loadGLB(e.model, onBytes).then((g) => {
      const list = meshesFromBuckets(mergeByClass(g, { dong: d }), `${d}동`);
      for (const m of list) { models.add(m); S.model.push(m); }
      (dongMeshes[d] ||= []).push(...list);
      if (d === "G" && gGlow) for (const m of list) { if (m.material === mats().glass) m.material = gGlow.glass; else if (m.material === mats().paint) m.material = gGlow.frame; }
      g.traverse((o) => o.geometry?.dispose());
    }));
    if (e.shell) {
      const m = new THREE.Mesh(shellGeometry(e.shell), mats().paint); m.name = `${d}동 외피 셸`; m.castShadow = m.receiveShadow = true;
      models.add(m); S.model.push(m); (dongMeshes[d] ||= []).push(m);
    }
  }
  for (const b of man.bridges) if (b.glb) jobs.push(loadGLB(b.glb, onBytes).then((g) => {
    g.traverse((o) => { if (o.isMesh && /캐노피/.test(`${o.name} ${o.parent?.name || ""} ${o.material?.name || ""}`)) { const n0 = o.geometry.attributes.position.count; o.geometry = smoothNormals(o.geometry); log(`${b.id} 캐노피 띠 ${n0}점 매끈하게`); } });
    const bk = mergeByClass(g); if (bk.paint && b.centerline?.length > 2) bridgeSU(bk.paint, b.centerline);
    for (const m of meshesFromBuckets(bk, b.id)) { models.add(m); S.model.push(m); }
    g.traverse((o) => o.geometry?.dispose());
  }));
  for (const k of man.docks) if (k.glb) jobs.push(loadGLB(k.glb, onBytes).then((g) => {
    for (const m of meshesFromBuckets(mergeByClass(g, { dong: "dock" }), k.id)) { models.add(m); S.model.push(m); }
    g.traverse((o) => o.geometry?.dispose());
  }));
  setLoad(0.04, "사이트 · 동 · 브릿지 모델과 사진 질감을 받는 중…");
  let doneN = 0;
  await Promise.all(jobs.map((j) => j.then(() => { doneN++; loadMsg.textContent = `모델 ${doneN} / ${jobs.length}`; })));
  { const t0 = performance.now(), A = S.model.filter((m) => m.name === "B동 paint"), Bm = S.model.filter((m) => /^L8 paint/.test(m.name)), n = weldNormals(A, Bm); if (n) log(`둥지 캐노피 ↔ L8 이음매 ${n}점 · ${Math.round(performance.now() - t0)}ms`); }   // (2026-12-13 사용자: 연결부 티 안 나게)
  const [terrTex, bldgTex] = await texJob;
  // 첫 화면(opening.js)이 뜬 뒤에 GPU 를 쓰는 짓기를 시작 (같은 GPU 쓰레드라 짓는 동안 첫 화면이 가끔 멈칫함 — 기다리는 화면 동안 짓고, 트리거 뒤 글자 · 길은 다 지은 뒤에만 — 2026-11-30)
  if (window.__opening && !window.__opening.gone) { setLoad(0.5, "세계를 지을 준비 …"); await Promise.race([window.__opening.buildP, new Promise((r) => setTimeout(r, 8000))]); }

  // 셰이더는 짓는 동안 나란히 (2026-12-09 — 예전엔 맨 끝에 몰아서 7초쯤 기다림): 지금까지 장면에 든 재질을 GPU 쪽에서 만들게 시켜 두고 기다리지 않음 (맨 끝의 '셰이더 준비'가 나머지만)
  const warmRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const warmUp = () => { if (!renderer.compileAsync || Q.get("early") === "0") return; const rt = renderer.getRenderTarget(); renderer.setRenderTarget(warmRT); try { renderer.compileAsync(scene, camera).catch(() => {}); } catch { /* */ } finally { renderer.setRenderTarget(rt); } };
  warmUp();
  // ── 실제 지형: 2m 단차 → 매끈한 땅 · 해변 · 바다 밑 ──
  setLoad(0.52, "계단 지형을 매끈한 땅으로 푸는 중…"); await frame();
  const B = man.bounds || { min: [-600, -800, 0], max: [600, 400, 100] };
  const rect = { x0: B.min[0], x1: B.max[0], z0: -B.max[1], z1: -B.min[1] };
  const t0 = performance.now();
  const field = buildTerrain(renderer, { ground: S.ground, contacts: [...S.bldg, ...S.model], rect, sea: SEA, size: window.__MOBILE ? 1024 : 2048, gridN: window.__MOBILE ? 512 : 1024, streams: streamsSrc, trench: man.depot_trench, paving: text.paving, pads: man.pads || [], pillars: (man.bridges || []).flatMap((b) => (b.cores || []).map((c) => [c[0], -c[1], c[4] || 1.2])) });
  if (field.streamWater) { const m = new THREE.Mesh(field.streamWater, water.lakeMat); m.name = "개울 물"; m.renderOrder = 2; scene.add(m); }   // 땅 아래 3m 를 흐르는 개울 (2026-11-28 사용자)
  for (const l of streamsSrc) l.geometry.dispose();
  const pav = createPaving(text.paving, field); scene.add(pav.group);                              // I동 앞 언덕길 · 주차장 (2026-12-09 — 로드뷰)
  const depot = createDepotTrench(man.depot_trench, field, { log }); if (depot) scene.add(depot.group);
  const groundPosts = findPillars(renderer, S.model, field); log(`땅에 닿는 기둥 ${groundPosts.length}개 (차선이 비켜 감)`);   // 차고지 진입 길 = 콘크리트 옹벽 · 둘레 판 · 난간 · 터널 입구 (2026-11-28 사용자)
  const osmJob = fetch("/data/발표/osm.json").then((r) => r.json()).catch(() => null);   // 실제 지도(OSM): 밭 · 논 · 흙 운동장 · 해변 · 간판
  log(`지형 ${Math.round(performance.now() - t0)}ms · 고정 칸 ${field.fixed}`);
  const tMat = terrainMaterial(terrTex, field, SEA);
  const terrain = new THREE.Group(); terrain.name = "지형";
  let terrT = 0;
  for (const g of field.tiles) { const m = new THREE.Mesh(g, tMat); m.receiveShadow = true; m.castShadow = false; terrain.add(m); }   // 땅 그림자는 아래 성긴 판이 드리움
  scene.add(terrain);
  const shadowOnly = [];                                                    // 그림자에만 그리는 것 (화면 · 반사에는 안 보임 — 아래 그림자 칸 나누기가 켰다 끔)
  { const pm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
    for (const g of terrainShadowProxy(field)) { const m = new THREE.Mesh(g, pm); m.castShadow = true; m.receiveShadow = false; m.visible = false; m.name = "땅 그림자 판"; scene.add(m); shadowOnly.push(m); } }
  for (const m of S.ground) m.visible = false;
  const demM = geoJobs.dem ? await withTimeout(geoJobs.dem, 9000) : null;
  const demAt = demM && demM.ok > 0 && demM.ok >= demM.bad ? demSampler(demM) : null;
  const skirt = buildSkirt({ at: (x, z) => field.at(x, z) ?? -1000 }, rect, SEA, 7000, demAt ? (x, z) => demAt(x, -z) : null);
  skirt.material = terrainMaterial(terrTex, null, SEA); scene.add(skirt);
  log(`바깥 지형: ${demAt ? `실제 고도 (z13 타일 ${demM.ok}장)` : "지어낸 언덕"}`);
  let outerMosaic = null;                                                  // (바깥 숲 자리 — 나무 심기)
  {  // 바깥 지형 위성사진: 처음부터 넣어 셰이더를 미리 만듦 (늦게 오면 그때 바꿔 끼움)
    const put = (m) => { if (m && m.ok > 20) { skirt.material = orthoGroundMaterial(orthoTexture(m)); log(`바깥 지형 위성사진 z14 ${m.ok}장`); return true; } return false; };
    const outerM = geoJobs.outer ? await withTimeout(geoJobs.outer, 10000) : null;
    if (put(outerM)) outerMosaic = outerM; else geoJobs.outer?.then(put);
  }
  water.setShore(field.hTex, rect.x0, rect.z1, rect.x1 - rect.x0, rect.z1 - rect.z0);

  // ── 마을: 상자 건물 → 공간 ──
  setLoad(0.62, "주변 건물을 공간으로 다시 짓는 중…"); await frame();
  const innerM = geoJobs.inner ? await withTimeout(geoJobs.inner, 7000) : null;
  let roofAt = null, treeAt = null, orthoCS = null;
  const useInner = (m) => { const tex = orthoTexture(m); TERR_ORTHO.tOrtho.value = tex; TERR_ORTHO.uOB.value.copy(tex.userData.bounds); TERR_ORTHO.uOrthoOn.value = 1; };
  if (innerM && innerM.ok > 10) {
    useInner(innerM);
    const cs = colorSampler(innerM); orthoCS = cs;
    roofAt = (x, z) => { const c = cs(x, -z, 1); if (!c) return null;                       // 위성사진 지붕 색 (조금 맑게)
      // 지붕 재질은 질감의 밝기 변화만 곱함 → 사진 색 그대로 (흐린 항공사진 채도만 조금 살림)
      const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], k = 1.12;
      return c.map((v) => Math.min(0.9, Math.max(0.015, (l + (v - l) * 1.3) * k))); };
    // 실제 숲 자리: 위성사진에서 어둡고 초록이 도는 곳 (나무 그늘 · 잎) + 결이 있는 곳 (밭 · 풀밭은 밝고 고름, 그림자는 초록이 아님)
    treeAt = (x, z) => { const a = cs(x, -z, 0), b = cs(x, -z, 2); if (!a || !b) return null;
      const lum = 0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2], gr = b[1] / Math.max(1e-4, (b[0] + b[2]) / 2);
      const la = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2], tex = Math.abs(la - lum) / Math.max(lum, 1e-3);
      return THREE.MathUtils.smoothstep(gr, 1.18, 1.55) * (1 - THREE.MathUtils.smoothstep(lum, 0.085, 0.15))   /* (2026-12-09: 숲이 절반만 심겼음 — 위성사진을 바로 맞추고 문턱을 올림) */ * (0.65 + 0.35 * THREE.MathUtils.smoothstep(tex, 0.05, 0.3)); };
    log(`사이트 위성사진 z17 ${innerM.ok}장`);
  } else geoJobs.inner?.then((m) => { if (m && m.ok > 10) { useInner(m); log(`사이트 위성사진 z17 ${m.ok}장 (늦게)`); } });
  const osmEarly = await withTimeout(osmJob, 4000);                         // (학교 자리 — 교사를 크림 · 노랑 칠로)
  const schools = (osmEarly?.areas || []).filter((a) => a.v === "school").map((a) => a.pts);
  const named = (osmEarly?.buildings || []).filter((b) => b.name && b.pts?.length > 2).map((b) => ({ pts: b.pts, style: /다비치/.test(b.name) ? "davichi" : /녹차센터/.test(b.name) ? "greentea" : null })).filter((n) => n.style);
  // 이름 있는 찻길 (OSM — 우암길 · 남부관광로 …) 가까이 = 길가 가게 건물 (2026-11-28 로드뷰: 우암길 가게 줄은 주차 띠 뒤에 있어 사이트 길 그림으로는 못 찾음)
  const streetSegs = new Map();
  for (const r of osmEarly?.roads || []) { if (!r.name || ["footway", "path", "steps", "track"].includes(r.t)) continue;
    for (let k = 0; k + 1 < r.pts.length; k++) { const a = r.pts[k], b = r.pts[k + 1], key = `${Math.floor(a[0] / 40)},${Math.floor(-a[1] / 40)}`; if (!streetSegs.has(key)) streetSegs.set(key, []); streetSegs.get(key).push([a[0], -a[1], b[0], -b[1]]); } }
  const streetAt = (x, z, d) => { const i = Math.floor(x / 40), j = Math.floor(z / 40);
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const [ax, az, bx, bz] of streetSegs.get(`${i + a},${j + c}`) || []) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < d * d) return true; } return false; };
  const lmk = createLandmarks(text.landmarks?.list || [], { groundAt: (x, z) => field.at(x, z), log }); scene.add(lmk.group);   // 사이트 모델에 없는 실제 건물 일부 (다비치콘도 곡면 유리 로비 — 로드뷰)
  // 브릿지 · 도킹 · 동 밑면 (아래에서 구움) — 그 밑 마을 공간은 옥상을 낮추거나 난간 · 물탱크 · 옥탑을 뺌 (2026-11-29 사용자: 도킹 계단이 공간 옥상을 뚫음)
  const underM = (() => { try { const t0 = performance.now(), FR = field.rect, u = bakeUnder(renderer, S.model, FR.x0, FR.x1, FR.z0, FR.z1, window.__MOBILE ? 2048 / 2 : 2048);
    const tp = bakeHeight(renderer, S.model, FR.x0, FR.x1, FR.z0, FR.z1, window.__MOBILE ? 2048 / 2 : 2048); tp.rt.dispose(); u.top = (x, z) => tp.at(x, z);   // 윗면 (구조물이 차지하는 높이 범위 = 밑면 ~ 윗면)
    log(`위 구조물 밑면 · 윗면 ${Math.round(performance.now() - t0)}ms`); return u; } catch (e) { console.warn('[발표] 밑면을 못 구움', e); return null; } })();
  const rcU = new THREE.Raycaster(), UPV = new THREE.Vector3(0, 1, 0), RO = new THREE.Vector3();   // (위 구조물이 가까운 공간만 — 지붕 판 정밀 밑면)
  // (2026-12-03: 모델 메시 전부를 광선으로 훑어 불러오기 중 4초 멈췄음 → 그 자리(x, z)를 덮는 경계 상자의 메시만)
  const modelBoxes = S.model.map((m) => { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); return new THREE.Box3().copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); });
  //   + 광선은 three-mesh-bvh(MIT · 이미 쓰는 것)의 가속 구조로 — 메시마다 처음 맞을 때 한 번 짓고 마을을 다 지은 뒤 버림 (맨 광선은 삼각형 350만 개를 다 훑음)
  const _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _hp = new THREE.Vector3(); const bvhMade = [];
  const underRay = (x, z, y) => { let best = 1000;
    for (let i = 0; i < S.model.length; i++) { const b = modelBoxes[i]; if (!(x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y > y)) continue;
      const m = S.model[i], g = m.geometry; if (!g.index && !g.attributes.position) continue;
      if (!g.boundsTree) { try { g.boundsTree = new MeshBVH(g, { strategy: CENTER, maxLeafTris: 16 }); bvhMade.push(g); } catch { continue; } }
      _ray.origin.set(x, y, z); _ray.direction.copy(UPV); _ray.applyMatrix4(_inv.copy(m.matrixWorld).invert());
      const h = g.boundsTree.raycastFirst(_ray, THREE.DoubleSide); if (!h) continue;
      const hy = _hp.copy(h.point).applyMatrix4(m.matrixWorld).y; if (hy - y <= 60 && hy < best) best = hy; }
    return best; };
  // 사이트 건물 윗면 높이 (옆 건물에 막힌 벽 찾기 — 그 벽에는 창을 안 냄)
  const bT = bakeHeight(renderer, S.bldg, field.rect.x0, field.rect.x1, field.rect.z0, field.rect.z1, window.__MOBILE ? 4096 / 2 : 4096); bT.rt.dispose();
  const vMat = villageMaterial(bldgTex), real = createRealSite(text.realsite, { groundAt: (x, z) => field.at(x, z), wallMat: vMat, log }); scene.add(real.group);   // 동 둘레 실제 건물 (로드뷰 — 발표.json realsite)
  window.__bldg = S.bldg;                                                  // (점검용 — 사이트 건물 원본)
  const vil = buildVillage(S.bldg, { bldTop: (x, z) => bT.at(x, z) ?? -1e9, clsAt: field.clsAt, groundAt: (x, z) => field.at(x, z), roofAt, schools, named, streetAt, paint: real.paint, skip: (x, z) => lmk.skip(x, z) || pav.skip(x, z) || real.skip(x, z), under: underM ? underM.at : null, overTop: underM ? underM.top : null, underRay,
    posts: [...groundPosts, ...(man.bridges || []).flatMap((b) => (b.cores || []).map(([x, y, , , r]) => [x, -y, r]))] });   // 기둥에 걸린 공간은 옮김 (2026-12-10)
  const village = new THREE.Mesh(vil.geometry, vMat); village.name = "마을"; village.castShadow = village.receiveShadow = true;
  scene.add(village);
  { const acg = acUnits(vil.ac); if (acg) scene.add(acg); }             // 에어컨 실외기 (창 옆 · 밑 벽걸이, 1층은 땅)
  const vilDet = houseDetails(vil.det); if (vilDet) { scene.add(vilDet); log("마을 세부", vilDet.userData.instances); }   // 창턱 · 창 테 · 방범창 · 캐노피 · 발코니 · 홈통 (2026-11-27)
  for (const m of S.bldg) m.visible = false;
  for (const g of bvhMade) g.boundsTree = null;
  log("마을", JSON.stringify(vil.stats)); window.__roofFix = vil.det.roofFix; window.__vilDet = vil.det; window.__bT = bT; window.__under = underM; window.__underRay = underRay;
  try {  // 시작 이야기의 바탕 연필 지도 (등고선 · 해안선 · 도로 · 지붕)
    const t0 = performance.now(), g = vil.geometry, p = g.attributes.position, ix = g.index, roofs = [];
    const nT = (ix ? ix.count : p.count) / 3, A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3();
    for (let t = 0; t < nT; t++) {
      const a = ix ? ix.getX(t * 3) : t * 3, b = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, c = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
      A.fromBufferAttribute(p, a); Bv.fromBufferAttribute(p, b); C.fromBufferAttribute(p, c);
      const n = Bv.clone().sub(A).cross(C.clone().sub(A)); const l = n.length(); if (l < 1e-6 || Math.abs(n.y / l) < 0.75) continue;
      roofs.push([A.x, A.z, Bv.x, Bv.z, C.x, C.z]);
    }
    const lab = text.story?.map?.labels || {}, conv = (arr) => (arr || []).map(([s, x, y]) => [s, x, -y]);
    const sm = drawSketchMap({ field, rect, sea: SEA, roofs, labels: { sea: conv(lab.sea), land: conv(lab.land) } });
    storyMap = { ...storyMap, canvas: sm.canvas, canvasToPx: sm.toPx };
    log(`이야기 지도 ${Math.round(performance.now() - t0)}ms · 지붕 ${roofs.length}`);
  } catch (e) { console.warn("[발표] 이야기 지도를 못 그렸습니다", e); }

  // ── 장애물 높이(카메라 · 숲 피하기) ──
  const pad = 40;
  const hmAll = bakeHeight(renderer, [...terrain.children, village, ...S.model], rect.x0 - pad, rect.x1 + pad, rect.z0 - pad, rect.z1 + pad, window.__MOBILE ? 2048 / 2 : 2048);
  hmAll.rt.dispose();

  // ── 나무 · 풀 ──
  warmUp(); setLoad(0.7, "나무를 심는 중 (ez-tree)…"); await frame();
  const spots = treeSpots(S.tree);
  // 길가 가로수 (2026-11-29 로드뷰 대조: 우암길 · 남부관광로 · 해변 길은 보도 바깥에 곰솔 · 가로수가 줄지어 섬 — 사이트 모델 나무는 길가에 거의 없음):
  //   이름 있는 찻길(OSM)을 13m 마다, 길 칸 끝에서 1.6m 바깥(풀 · 마당 · 땅, 건물 · 물 · 길 아님)에 양쪽 번갈아 — 높이 5 ~ 8m (바닷가는 곰솔이 됨)
  { let nS = 0, side = 1; const H2 = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
    for (const r of osmEarly?.roads || []) { if (!r.name || ["footway", "path", "steps", "track", "service"].includes(r.t)) continue;
      let acc = 6;
      for (let k = 0; k + 1 < r.pts.length; k++) { const ax = r.pts[k][0], az = -r.pts[k][1], bx = r.pts[k + 1][0], bz = -r.pts[k + 1][1], L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        while (acc < L) { const x = ax + (bx - ax) * acc / L, z = az + (bz - az) * acc / L; acc += 13; side = -side;
          let e = 0; while (e < 14 && field.clsAt(x + nx * side * (e + 0.3), z + nz * side * (e + 0.3))[0] > 110) e += 0.3;   // 길 칸 끝
          if (e >= 14) continue;
          const tx = x + nx * side * (e + 3.0), tz = z + nz * side * (e + 3.0), g = field.at(tx, tz);   /* (1.6 → 3.0m · 높이 4 ~ 6m, 2026-12-05 로드뷰 대조: 나무 머리가 찻길 위를 덮었음) */ if (g == null || g < SEA + 0.8) continue;
          const c = field.clsAt(tx, tz); if (c[0] > 90 || c[1] > 120) continue; if (hmAll.at(tx, tz) > g + 1.0 || hmAll.max(tx, tz, 2.5) > g + 3) continue;
          if (H2(tx, tz) < 0.3) continue;
          if ([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([ex, ez]) => field.clsAt(tx + ex, tz + ez)[0] > 90)) continue;
          spots.push({ x: tx, z: tz, y: g - 0.1, h: 4 + H2(tz, tx) * 2, r: 2 }); nS++; } acc -= L; } }
    log(`길가 가로수 ${nS}그루`); }
  for (const m of S.tree) m.visible = false;
  const skirtLand = [];
  if (outerMosaic && skirt.userData.at) {
    // 사이트 밖 숲 (2026-11-29 환경 실사화): 바깥 위성사진(z14)에서 어둡고 초록이 도는 곳 = 숲 → 11m 격자(흔들기)로 빽빽이 — 예전엔 바깥 지형 꼭짓점 몇 곳(590그루)뿐이라
    //   뒷산이 매끈한 풀 언덕에 나무가 드문드문 선 것처럼 보였음. 카드 나무(4삼각형)라 수만 그루도 가벼움. 사이트에서 1.6km 까지.
    const cso = colorSampler(outerMosaic), at = skirt.userData.at, H = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
    const ST = 11, RNG = 1600;
    for (let x = rect.x0 - RNG; x < rect.x1 + RNG; x += ST) for (let z = rect.z0 - RNG; z < rect.z1 + RNG; z += ST) {
      const jx = x + (H(x, z) - 0.5) * ST * 0.8, jz = z + (H(z, x) - 0.5) * ST * 0.8;
      if (jx > rect.x0 - 4 && jx < rect.x1 + 4 && jz > rect.z0 - 4 && jz < rect.z1 + 4) continue;
      const y = at(jx, jz); if (y == null || y < SEA + 3) continue;
      const c = cso(jx, -jz, 1); if (!c) continue;
      const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], gr = c[1] / Math.max(1e-4, (c[0] + c[2]) / 2);
      const want = THREE.MathUtils.smoothstep(gr, 1.1, 1.45) * (1 - THREE.MathUtils.smoothstep(lum, 0.06, 0.13));
      if (H(jx * 1.7, jz * 0.3) > want * 1.1) continue;
      const sl = Math.hypot((at(jx + 4, jz) ?? y) - (at(jx - 4, jz) ?? y), (at(jx, jz + 4) ?? y) - (at(jx, jz - 4) ?? y)) / 8; if (sl > 1.1) continue;
      skirtLand.push([jx, y, jz]);
    }
    log(`바깥 숲 (위성사진) ${skirtLand.length}그루`);
  } else if (window.__MOBILE && window.__mForest && skirt.userData.at) { window.__mForest(skirt.userData.at, rect, SEA, skirtLand); } else { const p = skirt.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const inside = x > rect.x0 && x < rect.x1 && z > rect.z0 && z < rect.z1; if (inside || y < SEA + 6) continue;
      const d = Math.max(rect.x0 - x, x - rect.x1, rect.z0 - z, z - rect.z1); if (d > 1800 || Math.sin(x * 12.9 + z * 78.2) > 0.2) continue; skirtLand.push([x, y, z]); if (skirtLand.length > 2500) break; } }
  water.refl.occ = hmAll;                                                  // 반사: 바다가 가려졌으면 안 그림
  const groundAll = (x, z) => field.at(x, z) ?? skirt.userData.at(x, z);     // 사이트 안 = 지형, 밖 = 바깥 지형 (실제 고도)
  const boats = createBoats({ scene, field, sea: SEA, hm: hmAll, ground: groundAll }); log(`어선 ${boats.count}척 (포구 ${boats.moored}) · 항로 ${boats.routes}`);
  const motes = createAirMotes({ scene, env });
  const spray = createSpray({ scene, field, sea: SEA, water });
  const uwLife = createUnderwater({ scene, sea: SEA });                    // 물속 부유물 · 물고기 떼 (물속일 때만)
  // 밭 · 논 · 흙 운동장 (OSM) — 나무 · 풀을 심기 전에 칠해 둠 (밭에는 숲 나무 · 들풀 포기가 안 섬)
  { const osm = await withTimeout(osmJob, 4000);
    if (osm?.areas) { const n = field.paintFields(osm.areas.filter((a) => a.v === "farmland" || a.v === "pitch").map((a) => ({ pts: a.pts, kind: a.v === "pitch" ? 1 : 0 }))); log(`밭 · 논 · 운동장 (OSM) ${n}칸`); } }
  try { const ghCores = []; for (const b of man.bridges || []) for (const c of b.cores || []) ghCores.push([c[0], -c[1], (c[4] || 1.2) + 7]);
    const ghBlocked = (x, z, g) => { for (const c of ghCores) if (Math.hypot(x - c[0], z - c[1]) < c[2]) return true;
      if (underM) for (const [dx, dz] of [[0, 0], [5, 3], [-5, 3], [5, -3], [-5, -3]]) if (underM.at(x + dx, z + dz) < g + 14) return true; return false; };
    const gh = createGreenhouses({ field, sea: SEA, blocked: ghBlocked, log }); if (gh) scene.add(gh); } catch (e) { console.warn('[발표] 비닐하우스', e); }   // 밭 필지 일부에 비닐하우스 (로드뷰)
  // 각 동 영역(차고지 포함) 바닥 = 계획된 광장 포장 — 풀 · 숲 나무 대신 판석 (동 모델 안의 나무 · 화단은 그대로)
  { const n = field.paintPlaza(Object.entries(man.dongs || {}).filter(([k, dg]) => !dg.depot && !(text.groves || []).some((g) => g.noPlaza === k)).map(([, dg]) => dg.polygon).filter(Boolean), 14, SEA); log(`동 바닥 포장 ${n}칸`); }
  if (lmk.pave.length) { const n = field.paintPlaza(lmk.pave, 0, SEA, true); log(`랜드마크 앞마당 포장 ${n}칸`); }
  // 큰 주차장 (위성사진의 고른 회색 포장 — 해수녹차센터 앞 · 해변 뒤 등, OSM · 사이트 자료에 없음): 아스팔트 + 주차 칸 줄 + 세운 차 (2026-11-28 사용자)
  let lotsFound = [];
  //   자리 = 발표.json lots.list (위성사진 · 로드뷰를 보고 손으로 딴 다각형). 없으면 위성사진의 밝고 고른 포장을 자동으로 찾음 (이 위성사진은 청록 기가 강해 자동은 조각만 잡힘)
  try { const r = text.lots?.list?.length ? lotsFromPolys(text.lots.list, field, hmAll) : orthoCS ? findLots({ cs: orthoCS, field, hm: hmAll, sea: SEA, log }) : null;
    if (r) { field.paintLots(r.lots, r.grid); lotsFound = r.lots; window.__lots2 = r.lots.map((l) => ({ name: l.name, x: Math.round(l.x), z: Math.round(l.z), area: l.area, stalls: l.stalls.length }));
      log(`주차장 ${r.lots.length}곳 · ${r.lots.reduce((a, l) => a + l.area, 0)}㎡ · 칸 ${r.lots.reduce((a, l) => a + l.stalls.length, 0)}`); } } catch (e) { console.warn("[발표] 주차장을 못 칠함", e); }
  try {  // 공간 둘레 마당 · 공간 사이 골목 = 시멘트 (2026-11-29 마을 실사화): 마을 건물만 지형과 같은 칸으로 위에서 구워 건물 자리를 얻음
    const t0 = performance.now(), FR = field.rect, vb = bakeHeight(renderer, [village, ...real.colliders], FR.x0, FR.x1, FR.z0, FR.z1, field.size); vb.rt.dispose();
    const depPoly = Object.values(man.dongs || {}).filter((dg) => dg.depot && dg.polygon).map((dg) => dg.polygon), inPolyXZ = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j], az = -a[1], bz = -b[1]; if ((az > z) !== (bz > z) && x < (b[0] - a[0]) * (z - az) / (bz - az) + a[0]) c = !c; } return c; };
    const n = field.paintYards(vb.h, { seaY: SEA, skip: depPoly.length ? (x, z) => depPoly.some((P) => inPolyXZ(P, x, z)) : null, bright: orthoCS ? (x, z) => { const c = orthoCS(x, -z, 1); return !!c && 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.17 && !(x > 60 && x < 125 && z > 190 && z < 260); } : null }); log(`마당 · 골목 시멘트 ${n}칸 · ${Math.round(performance.now() - t0)}ms`);
  } catch (e) { console.warn("[발표] 마당을 못 칠함", e); }
  try { const t0 = performance.now(), n = field.paintWalls?.({ seaY: SEA }) || 0; log(`옹벽 · 석축 ${n}칸 · ${Math.round(performance.now() - t0)}ms`); } catch (e) { console.warn("[발표] 옹벽을 못 칠함", e); }   // (2026-11-29 24차 — 길 · 마당 · 논 옆 가파른 비탈)
  if (treeAt) { const t0 = treeAt; treeAt = (x, z) => (field.fieldAt(x, z) > 0.5 ? 0 : t0(x, z)); }
  // 주거동이 지나는 길(모든 연결 브릿지 중심선 ± 주거동 반 폭 3.55 + 여유)에는 나무를 안 심음 — 매달려 가는 주거동이 나무를 뚫고 지나갔음
  const laneCells = new Map();
  for (const b of man.bridges) for (const q of b.centerline || []) { const k = `${Math.round(q[0] / 8)},${Math.round(-q[1] / 8)}`; if (!laneCells.has(k)) laneCells.set(k, []); laneCells.get(k).push(q[0], -q[1]); }
  const laneNear = (x, z, r) => { const i = Math.round(x / 8), j = Math.round(z / 8), n = Math.ceil(r / 8) + 1;
    for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) { const L = laneCells.get(`${i + a},${j + c}`); if (!L) continue; for (let k = 0; k < L.length; k += 2) if ((L[k] - x) ** 2 + (L[k + 1] - z) ** 2 < r * r) return true; } return false; };
  // 찻길 가까이(줄기에서 1.6m + 나무 폭의 절반쯤)에는 나무를 안 심음 (2026-12-05 로드뷰 대조: 골목 · 언덕길 한가운데 · 길 위로 나무가 서 있었음)
  const roadNear = (x, z, r) => { for (let a = 0; a < 8; a++) { const c = field.clsAt(x + Math.cos(a * 0.7854) * r, z + Math.sin(a * 0.7854) * r); if (c && c[0] > 90) return true; } const c = field.clsAt(x, z); return !!c && c[0] > 90; };
  // 실제 숲 · 솔밭 (로드뷰 — 발표.json groves): poly 안에 step(m) 마다 나무, sand = 그 자리 땅을 모래 · 솔잎 바닥으로
  const inP = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  for (const g of text.groves || []) { if (g.sand) field.paintSand([g.sand.map((q) => [q[0], -q[1]])]); if (!g.poly) continue; const xs = g.poly.map((q) => q[0]), zs = g.poly.map((q) => q[1]), st = g.step || 5; let n = 0;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += st) for (let z = Math.min(...zs); z < Math.max(...zs); z += st) { const h1 = Math.abs(Math.sin(x * 12.98 + z * 78.23) * 43758.5) % 1, h2 = Math.abs(Math.sin(x * 39.3 + z * 11.1) * 24634.6) % 1, px = x + (h1 - 0.5) * st * 0.8, pz = z + (h2 - 0.5) * st * 0.8;
      if (!inP(g.poly, px, pz)) continue; const y = field.at(px, pz); if (y == null || y < SEA + 0.9 || hmAll.max(px, pz, 2.5) > y + 2.2) continue; spots.push({ x: px, z: pz, y: y - 0.1, h: (g.h || 7) * (0.8 + 0.4 * h2), r: 2, vi: g.vi }); n++; } log(`숲 (${g.name}) ${n}`); }
  window.__treeAt = treeAt; window.__cs = orthoCS;
  const veg = await createVegetation({ renderer, scene, field, spots, sea: SEA, obstacle: hmAll, skirtLand, onLog: log, treeAt, keepOut: (x, z, crown) => roadNear(x, z, 1.6 + Math.min(2.2, crown * 0.45)) || laneNear(x, z, 8 + Math.min(6, crown)) || field.plazaAt(x, z) || field.noVegAt(x, z) || field.parkAt(x, z) != null || depot?.near(x, z, 1.5 + Math.min(4, crown)) || lmk.near(x, z, Math.min(4, crown)) });
  const birds = createBirds({ scene, field, rect, sea: SEA });             // 갈매기 떼
  const rain = createRain(scene);                                          // 비 (날씨가 '비'일 때만)

  // ── 동 카메라 자료 ──
  const dongInfo = {};
  for (const [d, e] of Object.entries(man.dongs)) {
    const box = new THREE.Box3();
    for (const m of dongMeshes[d] || []) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const c = s2w(e.center[0], e.center[1], 0);
    const ground = field.at(c.x, c.z) ?? SEA;
    if (!box.isEmpty()) {
      const bc = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      dongInfo[d] = { center: new THREE.Vector3(bc.x, 0, bc.z), ground: Math.max(Math.min(ground, box.min.y), box.min.y - 2), top: box.max.y, radius: Math.max(12, Math.hypot(sz.x, sz.z) / 2), box, depot: !!e.depot };
    } else dongInfo[d] = { center: c, ground, top: ground + 15, radius: 25, depot: !!e.depot };
  }

  // ── 주거동 · 여정 ──
  const routeId = text.route?.bridge || man.bridges.find((b) => b.centerline)?.id;
  const rb = man.bridges.find((b) => b.id === routeId && b.centerline);
  if (!rb) throw new Error(`경로 브릿지 ${routeId} 의 중심선이 없습니다`);
  const path = makePath(rb.centerline, 0.9);
  const house = houseObject(man.house); scene.add(house);
  const { stops, warn } = resolveStops(text, man, path, routeId, house.userData.door ? house.userData.door.x : null);   // 문 자리 = world.js houseObject (문턱 판)
  for (const w of warn) console.warn("[발표]", w);
  const factsOf = (sp) => {
    if (sp.facts) return Object.entries(sp.facts);
    const f = man.dongs[sp.dong]?.facts || {}, info = dongInfo[sp.dong], out = [];
    if (man.dongs[sp.dong]?.depot) { out.push(["경로 위치", `${sp.s.toFixed(0)} m`], ["L8 전체", `${path.L.toFixed(0)} m`]); return out; }
    if (f.floors) out.push(["층", `${f.floors}`]);
    if (f.gfa) out.push(["바닥 합", `${Math.round(f.gfa).toLocaleString()} ㎡`]);
    if (info?.box) out.push(["높이", `${(info.top - info.ground).toFixed(1)} m`]);
    out.push(["경로 위치", `${sp.s.toFixed(0)} m`]);
    return out;
  };
  const hud = createHud({ man, factsOf });
  // 확정 주거동 34 중 고르기 (link_bridge/house_confirmed.py) — 고르면 서버에 적고 화면을 다시 불러옴
  (async () => {
    const sel = document.getElementById("houseSel"); if (!sel) return;
    const c = await fetch("/api/houses").then((r) => r.json()).catch(() => null);
    if (!c || !(c.models || []).length) { document.getElementById("houseBox").style.display = "none"; return; }
    // 이름 = 번호 (2026-12-09 사용자: 발전 사각 · 원형을 1 · 2번, 나머지도 차례로 번호)
    const rank = (m) => (m.label === "발전 사각" ? 0 : m.label === "발전 원형" ? 1 : m.family === "발전형" ? 2 : m.family === "기본" ? 9 : 3);
    const list = c.models.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m);
    sel.innerHTML = `<option value="">키트 모양</option>` + list.map((m, i) => `<option value="${m.name}">플랫폼 ${i + 1}</option>`).join("");
    sel.value = man.house?.confirmed?.name || "";
    sel.onkeydown = (e) => e.stopPropagation();               // 발표 단축키(Space · 숫자)와 겹치지 않게
    sel.onchange = async () => {
      sel.disabled = true; hud.toast("플랫폼 모양을 바꾸는 중…", 4000);
      const r = await fetch("/api/house/pick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: sel.value || null }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
      if (r.error) { hud.toast(`바꾸지 못했습니다: ${r.error}`, 4000); sel.disabled = false; return; }
      location.reload();
    };
  })();
  const units = [{ h: house, main: true, label: "플랫폼" }];
  for (const [id, k, v0, dir] of [["L9", 0.3, 5.5, 1], ["L10", 0.3, 5.5, 1], ["L2", 0.3, 5.5, 1], ["L8", 0.17, 3.4, 1], ["L8", 0.44, 3.0, -1], ["L8", 0.69, 3.2, 1], ["L10", 0.75, 3.0, -1]]) {   // (2026-12-09 사용자: 마지막 오버뷰에서 움직이는 플랫폼을 조금 더 — L8 셋 · L10 하나)
    const b = man.bridges.find((x) => x.id === id && x.centerline); if (!b) continue;
    const p = makePath(b.centerline, 0.9); if (p.L < 60) continue;
    const h = house.clone(), over = id === "L8"; scene.add(h); if (over) h.visible = false; units.push({ h, p, s: p.L * k, v: v0, dir, label: `플랫폼 (${id})`, over });
  }
  // 빛을 구운 플랫폼 (platform.js): 처음 타입 = 고른 확정 주거동이 구운 것이면 그것, 아니면 첫째. 투어 중 G동 · I동에서 다른 타입으로 바꿈
  const plat = createPlatform({ house, urls: man.platforms || {}, sound: { ding: () => sound?.ding?.() }, log });
  //   (2026-12-14 사용자: 플랫폼 10 = 자하A 로 시작) 첫 플랫폼 = 고른 확정 주거동이 구운 것이면 그것, 아니면 자하A(server.py 차례의 첫째). 나머지는 늘 사각 · 이토B · 원형 (이동 대본이 그 모양에 맞춰져 있음)
  const lab0 = (man.house?.confirmed?.label || "").replace(/[\s_]/g, ""), PLAT0 = plat.types.find((t) => lab0.includes(t)) || plat.types[0] || null,
    PLATS = PLAT0 ? [PLAT0, ...["사각", "이토B", "원형"].filter((t) => t !== PLAT0 && plat.types.includes(t))] : [];   // 2026-12-15 사용자: D → I 가 같은 플랫폼이라 설명이 겹침 → 네 가지 (둘째 사각 G → D · 셋째 이토B(플랫폼 21) D → I · 넷째 원형 I → C)
  const platJob = PLAT0 && Q.get("plat") !== "0" ? plat.swap(PLAT0) : Promise.resolve(false);
  // 이동 카메라가 나무 · 전봇대를 뚫지 않게 (물리에 없는 것들) — 8m 칸
  let softCells = null;
  function softHit(p) {
    if (!softCells) { if (!life) return false; softCells = new Map(); const add = (x, z, r, top) => { const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`; (softCells.get(k) || softCells.set(k, []).get(k)).push([x, z, r, top]); };
      for (const [x, y, z, h, w] of veg.spotsAll || []) add(x, z, w * 0.5 + 0.8, y + h + 0.6); for (const q of [...(life.stats?.poleAt || []), ...(life.stats?.lampAt || [])]) { const x = q.x ?? q[0], z = q.z ?? q[1]; add(x, z, 1.4, (field.at(x, z) ?? 0) + 11); } }
    const i = Math.floor(p.x / 8), j = Math.floor(p.z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of softCells.get(`${i + a},${j + b}`) || []) if (p.y < q[3] && (q[0] - p.x) ** 2 + (q[1] - p.z) ** 2 < q[2] * q[2]) return true; return false;
  }
  const tour = createTour({ path, stops, text, camera, house, plat0: PLAT0, plats: PLATS, hm: hmAll, dongInfo, sea: SEA, hud, sunDir: () => env.state.sunDir , depotLine: man.depot_in, depotMouth: man.depot_mouth, rayHit: (...a) => phys?.rayHit(...a) ?? window.__mray?.(...a) ?? null, soft: (p) => softHit(p), onStop: (sp, k) => SH.onStop?.(sp, k), onFly: (i, u, L) => flyFx(i, u, L)});
  plat.onSwap = (n) => tour.resetEnds?.(n);
  const phEdit = { update() {}, active: () => false, cancel() {} };   // (사진 각도 잡기 J 는 뺌 — 2026-12-12 사용자. 잡아 둔 각도는 발표.json 그대로, 도구는 photoedit.js 에 남음)
  const dongOpen = createDongOpen({ scene, camera, dongIn: () => dongIn, tour, post, fog: env.U.uFogColor.value, hm: hmAll });   // 실제 건물이 그 자리에서 층층이 열림
  // 마지막 화면에서 Enter = 브릿지가 전국으로 이어지는 장면 (nationwide.js). 지도 조각은 세계가 다 뜬 뒤 조용히 받아 두고, 마지막 Station 들에서 짜 둠
  const nation = createNationwide({ renderer, camera, man, main: routeId, text: text.outro || {}, sunDir: () => env.state.sunDir, loadExt: async () => {      // 연장 브릿지 (present/tools/nation_bridge.py) — 우리 브릿지와 같은 재질로 묶고 25m 칸으로 나눔 (한 칸씩 놓이게)
      const [g, J] = await Promise.all([loadGLB("/data/발표/구운빛/연장.glb"), fetch("/data/발표/구운빛/연장.json").then((r) => r.json())]), line = J.centerline, ms = [], D = [0], rest = () => new Promise((r) => setTimeout(r, 25)); g.updateMatrixWorld(true); const all = []; g.traverse((o) => { if (o.isMesh) all.push(o); }); let sub = new THREE.Group(), nt = 0;      // (한꺼번에 묶으면 0.3초 멈칫 → 조금씩)
      for (let k = 0; k <= all.length; k++) { if (k === all.length || (nt > 0 && nt + all[k].geometry.attributes.position.count > 130000)) { const bk = mergeByClass(sub); if (bk.paint) bridgeSU(bk.paint, line); ms.push(...meshesFromBuckets(bk, "L99")); sub = new THREE.Group(); nt = 0; await rest(); } if (k < all.length) { sub.add(all[k]); nt += all[k].geometry.attributes.position.count; } }
      for (let i = 1; i < line.length; i++) D.push(D[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      const C = 25, n = Math.ceil(D[D.length - 1] / C), group = new THREE.Group(), chunks = Array.from({ length: n }, (_, i) => { const q = new THREE.Group(); q.matrixAutoUpdate = false; q.visible = false; group.add(q); return { g: q, s: i * C }; }), cell = new Map(), near = (x, z) => { const k = `${Math.round(x / 8)},${Math.round(z / 8)}`; let v = cell.get(k); if (v === undefined) { let b = 1e9; v = 0; for (let i = 0; i < line.length; i++) { const d = (line[i][0] - x) ** 2 + (-line[i][1] - z) ** 2; if (d < b) { b = d; v = i; } } v = Math.min(n - 1, Math.floor(D[v] / C)); cell.set(k, v); } return v; };
      for (const m of ms) { const P = m.geometry.attributes.position, I = m.geometry.index, nt = (I ? I.count : P.count) / 3, B = Array.from({ length: n }, () => []); for (let t = 0; t < nt; t++) { const a = I ? I.getX(t * 3) : t * 3, b = I ? I.getX(t * 3 + 1) : t * 3 + 1, c = I ? I.getX(t * 3 + 2) : t * 3 + 2; B[near((P.getX(a) + P.getX(b) + P.getX(c)) / 3, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3)].push(a, b, c); }
        B.forEach((ix, i) => { if (!ix.length) return; const q = new THREE.BufferGeometry(); for (const k in m.geometry.attributes) q.setAttribute(k, m.geometry.attributes[k]); q.setIndex(ix); const bb = new THREE.Box3(), v = new THREE.Vector3(); for (const j of ix) bb.expandByPoint(v.fromBufferAttribute(P, j)); q.boundingBox = bb; q.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); const o = new THREE.Mesh(q, m.material); o.castShadow = m.castShadow; o.receiveShadow = true; o.name = "연장 브릿지"; o.matrixAutoUpdate = false; chunks[i].g.add(o); }); await rest(); }
      // 북쪽 골짜기 땅을 또렷하게 (바깥 지형의 위성사진은 z14 — 1화소 8m 라 낮게 날면 뭉개짐 → 이 자리만 z17)
      try { const m = await mosaic(makeGeo(text.geo.lat0, text.geo.lon0), { x0: -800, x1: 1900, y0: 330, y1: 3900 }, 17, "sat", { conc: 6 }); if (m.ok > 60) { const t = orthoTexture(m); renderer.initTexture(t); GROUND_HI.tHi.value = t; GROUND_HI.uHB.value.copy(t.userData.bounds); log(`북쪽 골짜기 위성사진 z17 ${m.ok}장`); } } catch (e) { console.warn("[발표] 북쪽 골짜기 위성사진", e); }
      group.visible = false; scene.add(group); log(`연장 브릿지 ${Math.round(D[D.length - 1])}m · ${n}칸 · 삼각형 ${Math.round(J.tris / 1000)}천`); return { line, D, chunks, group }; }, canStart: () => mode === "tour" && tour.state.phase === "outro" && !!tour.state.thanks, toast: (m, t) => hud.toast(m, t), log });
  setTimeout(() => nation.warm(), 25000);
  const split = createDongSplit({ onReverse: (d) => expr.reverse(d), videos: man.videos || {}, stops, tour, dongOpen, canvas: renderer.domElement, inplace: (Q.get("model") || text.model_show || "inplace") === "inplace", enabled: text.split !== false && !CAPTURE && !BENCH && Q.get("split") !== "0", isTour: () => mode === "tour", night: () => env.U.uNight.value });   // 동 설명: 사진 다음에 동을 돌며 오른쪽 공중에 모형 (누르면 층 분해) · 내부 영상

  // ── 걷기 (부딪힘 = 지형 높이장 + 마을 · 동 · 브릿지 · 도킹 — Rapier 물리, 못 쓰면 three-mesh-bvh) ──  ?phys=0 이면 예전 방식
  warmUp(); setLoad(0.82, "물리(Rapier)를 준비하는 중…"); await frame();
  const tc = performance.now();
  let phys = null;
  if (Q.get("phys") !== "0") {
    try {
      phys = await createPhysics({ field, rect, onLog: log });
      await phys.addStatic([village, ...S.model, ...(depot?.colliders || []), ...lmk.colliders, ...real.colliders], { onProgress: (i, n) => setLoad(0.82 + 0.08 * i / n, `물리 삼각형 ${i} / ${n}`) });
      const err = phys.selfCheck(); log(`물리 높이장 확인 — 지형과 최대 ${err.toFixed(2)}m 차이`);
      if (err > 1.5) { console.warn("[발표] 물리 높이장이 지형과 맞지 않아 예전 부딪힘으로", err); phys = null; }
    } catch (e) { console.warn("[발표] Rapier 를 못 써서 예전 부딪힘(BVH)으로", e); phys = null; }
  }
  let life = null;                                                          // 마을 생활: 실제 도로 · 전봇대 · 차 · 사람 · 시장 상인
  try { setLoad(0.9, "마을 사람 · 차"); life = await createLife({ scene, man, field, phys, sea: SEA, osmUrl: "/data/발표/osm.json", hmAll, camera, ground: groundAll, log, posts: groundPosts, lots: [...lotsFound, ...pav.lots], lamps0: pav.lamps, lane: laneNear, laneFix: text.lanes?.fix || [] }); }
  catch (e) { console.warn("[발표] 마을 생활을 못 만듦", e); }
  let shrubs = null; try { shrubs = await createShrubs({ noTree: (() => { const c = text.story?.start?.cam; if (!c) return null; const dx = c.target[0] - c.eye[0], dz = c.target[2] - c.eye[2], L = Math.hypot(dx, dz); return (x, z) => { const a = ((x - c.eye[0]) * dx + (z - c.eye[2]) * dz) / L, b = Math.abs((x - c.eye[0]) * dz - (z - c.eye[2]) * dx) / L; return a > -6 && a < L + 14 && b < 14; }; })(), /* 시작 투시도 앞을 가리는 향나무 없음 */ edges: life?.shrubEdge || [], bush: veg?.bush, log }); if (shrubs) { scene.add(shrubs); window.__shrubs = shrubs.userData.stats; } } catch (e) { console.warn("[발표] 길가 관목을 못 만듦", e); }   // (24차 — 보도 바깥 회양목 울타리 · 콘크리트 화단)
  const sandJob = osmJob.then((o) => { if (!o) return; const n = field.paintSand((o.areas || []).filter((a) => a.v === "beach").map((a) => a.pts)); log(`해변 모래 (OSM) ${n}칸`); }).catch(() => {});
  if (text.lots?.auto) osmJob.then((o) => {                               // (Makes는 0곳인데 1.2초가 들어 끔 — 발표.json lots.auto 로 켬) 주차장: OSM 찻길(주차장 안 길 service 빼고) 가운데서 폭 절반 + 9m 안은 빼고 찾음 — 넓은 교차로 · 길 어귀
    const segs = []; for (const r of (o?.roads || [])) { if (r.t === "service") continue; const hw = (r.w || 6) / 2 + 9; for (let k = 0; k + 1 < r.pts.length; k++) segs.push([r.pts[k][0], -r.pts[k][1], r.pts[k + 1][0], -r.pts[k + 1][1], hw]); }
    const skip = (x, z) => { for (const [ax, az, bx, bz, hw] of segs) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - ax - dx * t, ez = z - az - dz * t; if (ex * ex + ez * ez < hw * hw) return true; } return false; };
    const lots = field.paintParking(7.5, 500, o ? skip : null); window.__lots = lots; log(`주차장 (길보다 넓은 포장) ${lots.length}곳 · ${lots.reduce((a, l) => a + l.area, 0)}㎡`); }).catch(() => {});
  sandJob.then(() => { const n = field.paintSandBy((x, z, h) => hmAll.at(x, z) < h + 0.8, SEA); log(`모래사장 (물가에서 완만하게 이어지는 낮은 땅) ${n}칸 더함`); })
    .then(() => createDebris({ scene, field, sea: SEA, log }))                  // 해변 표류물 (tidewater · Poly Haven CC0 스캔 — 만조선을 따라)
    .then((d) => { if (d?.group) renderer.compileAsync?.(d.group, camera, scene).catch(() => {}); }).catch((e) => log("표류물 못 만듦", e?.message));
  const signs = createSigns({ scene, osmUrl: "/data/발표/osm.json", phys, field, hmAll, roads: life?.roads || [], det: vil.det, bldTop: (x, z) => bT.at(x, z) ?? -1e9, log });   // 실제 가게 간판 (OSM 이름)
  const sound = createSound();                                             // 소리 (처음 클릭 · 키에서 켜짐, U = 켜기 · 끄기)
  const lightning = createLightning({ post, sound });
  const elev = createElevators({ scene, man, field, phys, sea: SEA, sound });     // 브릿지 코어 엘리베이터 (E 로 타기)
  log(`엘리베이터 ${elev.shafts.length}곳`);
  const seaFun = createSeaFun({ scene, life, man, field, sea: SEA, phys, log });   // 바다 위 코어 · 광장 둘레 물놀이 (수영 · 튜브 · 뗏목 · 카약 · 패들보드 · 돛단배 · 부표)
  const coastAt = (x, z) => { let n = 0, m = 0; for (let a = 0; a < 12; a++) { const r = 25 + (a % 3) * 35, th = a * 0.5236; const g = field.at(x + Math.cos(th) * r, z + Math.sin(th) * r); m++; if (g == null || g < SEA) n++; } return n / m; };
  let sndEnv = { coast: 0, shore: 0, height: 0, under: false, night: false, morning: false, trees: 0, wind: 0, moving: false, speed: 0, surface: null }, sndT = 0;
  const space = createSpaceMap({ getMap: () => storyMap, names: text.story?.map?.names || {} });   // 나의 Space 지도 (N)
  const memory = createMemory({ scene, env, post, water, camera, dongInfo, stops, phys, sea: SEA, hud, field, sound, gPath: man.g_ride });   // Station 기억 장면 (R)
  renderer.domElement.addEventListener("mousedown", (e) => { if (e.button === 0 && document.pointerLockElement && memory.active()?.sc.bio) memory.throwStone(); });
  // 발표 투어: 발표.json stops[].memory 가 참이면 그 동에 멈출 때 기억 장면 (G = 밤바다 · 돌 던지기 저절로), 떠나면 원래대로
  let tourMem = false, tourThrow = 0;
  SH.onStop = (sp) => { if (mode === "tour" && (sp.dong === "H" || sp.dong === "C")) setTimeout(() => nation.prepare(), 5000); if (tourMem) { memory.exit(); tourMem = false; }   // (2026-12-06: 숫자 키로 다음 멈춤에 바로 가면 앞 동의 밤 기억 장면이 그대로 남았음)
    if (mode === "tour" && sp?.memory && memory.scenes[sp.dong]) { memory.enter(sp.dong, true); tourMem = true; tourThrow = 1.2; } };
  // 발표 리모컨: . = 화면을 검게 (다시 누르면 돌아옴)
  const black = document.createElement("div"); black.style.cssText = "position:fixed;inset:0;background:#000;z-index:200;display:none"; document.body.append(black);
  window.addEventListener("keydown", (e) => { if ((e.key === "." || e.code === "Period") && !e.repeat && !(e.target instanceof HTMLInputElement)) { black.style.display = black.style.display === "none" ? "block" : "none"; } }, true);
  // B = QR 코드 배치도 (2026-12-13 사용자 — 포스터 P2 'MAKEs 바다' 841mm 를 3200px 로 줄인 발표/카드/QR_배치도.jpg) — 다시 B 또는 Esc 로 닫음
  const qrBox = document.createElement("div"); qrBox.id = "qrBoard";
  qrBox.style.cssText = "position:fixed;inset:0;z-index:210;background:#f3f3f2;display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .45s ease";
  const qrImg = new Image(); qrImg.alt = "QR 코드 배치도"; qrImg.decoding = "async"; qrImg.style.cssText = "height:96vh;width:96vh;max-width:96vw;max-height:96vw;object-fit:contain;image-rendering:auto";
  qrBox.append(qrImg); document.body.append(qrBox);
  const qrSrc = "/data/" + encodeURI("발표/카드/QR_배치도.jpg"); let qrOn = false;
  if (!window.__MOBILE) setTimeout(() => { qrImg.src = qrSrc; qrImg.decode?.().catch(() => {}); }, 15000);   // 미리 받아 풀어 둠 (처음 누를 때 멈칫하지 않게)
  const qrShow = (on) => { qrOn = on; if (on && !qrImg.src) qrImg.src = qrSrc; qrBox.style.opacity = on ? "1" : "0"; qrBox.style.pointerEvents = on ? "auto" : "none"; };
  window.addEventListener("keydown", (e) => { if (window.__MOBILE || e.target instanceof HTMLInputElement || e.repeat) return;
    if ((e.code === "KeyB" || e.key === "b" || e.key === "B" || e.key === "ㅠ") && !e.ctrlKey && !e.altKey && !e.metaKey) { qrShow(!qrOn); e.preventDefault(); e.stopImmediatePropagation(); }
    else if (qrOn && e.key === "Escape") { qrShow(false); e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  qrBox.addEventListener("click", () => qrShow(false));
  // 반사에서 뺄 것 (층 2): 마을 생활 · 풀 · 갈매기 · 비 — 바다 거울 반사가 가장 비싼 패스라 작은 것은 안 그림
  camera.layers.enable(2);
  const noRefl = (o) => o?.traverse?.((m) => m.layers.set(2));
  noRefl(life?.group); noRefl(scene.getObjectByName("풀")); noRefl(scene.getObjectByName("벼")); noRefl(birds.mesh); noRefl(rain.mesh);
  // 인스턴스 메시가 같은 geometry 를 같이 쓰면 (구역마다 같은 부재 · 나무 …) three 가 그릴 때마다 꼭짓점 설정(VAO)을 다시 함 — instanceMatrix 가 메시마다 달라서
  //   (vertexAttribPointer 가 CPU 한 장의 15%, 2026-12-03 FPS 점검) → 두 번째부터는 버퍼만 같이 쓰는 얕은 사본 geometry 를 줌.
  { const used = new Set(); let n = 0;
    scene.traverse((o) => { if (!o.isInstancedMesh) return; const g = o.geometry; if (!used.has(g)) { used.add(g); return; }
      const c = new THREE.BufferGeometry(); c.index = g.index; for (const k in g.attributes) c.attributes[k] = g.attributes[k]; c.morphAttributes = g.morphAttributes; c.groups = g.groups;
      c.boundingBox = g.boundingBox; c.boundingSphere = g.boundingSphere; c.drawRange = g.drawRange; c.userData = g.userData; o.geometry = c; n++; });
    log(`인스턴스 메시 geometry 얕은 사본 ${n}`); }
  // ── 그림자 칸 나누기 (2026-11-26 FPS 점검: 그림자가 한 장 시간의 절반 · 삼각형 1,770만) ──
  //   계단식 그림자 칸(가까움 · 중간 · 멂)을 하나씩 그리며: 작은 것(사람 · 차 · 소품 · 어선 · 실외기 · 표류물 · 엘리베이터 · 가까운 나무 모양)은 가까운 칸에만,
  //   그림자에만 쓰는 성긴 땅은 그동안만 켬. (three 의 그림자 패스는 층을 본 카메라 층으로 검사해서 층으로는 칸마다 못 나눔 → render 를 감쌈)
  {
    const sm = renderer.shadowMap, orig = sm.render.bind(sm), nearOnly = [];
    // 동 · 브릿지 · 도킹(모델 350만 삼각형): 가까운 칸은 그대로, 중간 · 먼 칸은 0.4m 로 점을 묶은 성긴 모양 (그림자 판 — 화면에는 안 보임)
    const fullM = [], lodM = [];
    { const t0 = performance.now(), lm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); let a = 0, b = 0;
      for (const m of S.model) {
        if (!renderer.shadowMap.enabled || !m.castShadow || !m.geometry?.index) continue;
        const g = clusterGeometry(m.geometry, 0.4), p = new THREE.Mesh(g, lm);
        p.castShadow = true; p.visible = false; p.name = "모델 그림자 판"; p.matrixAutoUpdate = false; p.matrix.copy(m.matrixWorld); p.matrixWorld.copy(m.matrixWorld);
        scene.add(p); fullM.push(m); lodM.push(p); a += m.geometry.index.count / 3; b += g.index.count / 3;
      }
      log(`모델 그림자 판 ${Math.round(a / 1e3)}k → ${Math.round(b / 1e3)}k 삼각형 · ${Math.round(performance.now() - t0)}ms`); }
    const collect = () => {
      nearOnly.length = 0;
      for (const nm of ["해변 표류물", "에어컨 실외기", "어선", "어선 유리", "엘리베이터", "마을 생활", "집어등", "바다 놀이", "마을 세부", "길가 관목 · 화단", "동 겉면"]) scene.children.forEach((c) => { if (c.name === nm) nearOnly.push(c); });
      if (life?.group && !nearOnly.includes(life.group)) nearOnly.push(life.group);
      nearOnly.push(...real.group.children.filter((c) => /틀$/.test(c.name)));              // (실제 건물의 창틀 — 멀리서는 벽 그림자면 됨)
      nearOnly.push(...(veg.nearMeshes || []));
    };
    let lastN = -1;
    sm.render = function (lights, scn, cam) {
      const L = env.csm?.lights;
      if (!L || scn !== scene || !sm.enabled || !(sm.autoUpdate || sm.needsUpdate) || !lights.length) return orig(lights, scn, cam);
      if (scene.children.length !== lastN) { lastN = scene.children.length; collect(); }
      const need = sm.needsUpdate, vis = nearOnly.map((o) => o.visible), fvis = fullM.map((o) => o.visible);
      for (const o of shadowOnly) o.visible = true;
      for (let i = 0; i < L.length; i++) {
        if (!lights.includes(L[i])) continue;
        if (i === 1) { for (const o of nearOnly) o.visible = false; fullM.forEach((o, k) => { o.visible = false; lodM[k].visible = fvis[k] || !!o.userData.farOn; }); }
        const nt = i === 0 ? veg.nearMeshes || [] : [], nc = nt.map((m) => m.count); for (const m of nt) m.count = Math.min(m.count, m.userData.sn ?? m.count);          // 가까운 그림자 칸에는 48m 안 나무만 (가까운 것부터 줄 서 있음)
        sm.needsUpdate = need; orig([L[i]], scn, cam); nt.forEach((m, k) => { m.count = nc[k]; });
      }
      nearOnly.forEach((o, k) => { o.visible = vis[k]; });
      fullM.forEach((o, k) => { o.visible = fvis[k]; lodM[k].visible = false; });
      const rest = lights.filter((l) => !L.includes(l));
      if (rest.length) { sm.needsUpdate = need; orig(rest, scn, cam); }
      for (const o of shadowOnly) o.visible = false;
      sm.needsUpdate = false;
    };
  }
  const colliders = phys ? [] : buildColliders([village, ...S.model, ...(depot?.colliders || []), ...(lmk?.colliders || []), ...(real?.colliders || [])].filter((m) => { m?.updateMatrixWorld?.(true); return m?.isMesh && m.matrixWorld.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-6); }));
  log(`부딪힘 ${phys ? "Rapier" : `BVH ${colliders.length}개`} ${Math.round(performance.now() - tc)}ms`);
  const player = createPlayer({ camera, dom: renderer.domElement, colliders, groundAt: (x, z) => field.at(x, z), sea: SEA, onLock: (v) => document.body.classList.toggle("locked", v), physics: phys });
  // 동 내부 체험 (interior.js, 2026-11-29 26차): 걸어서 다가가면 그 동 상세 내부 모형으로 바꿔 끼움 · I = 동 고르기 · 승강기 문 앞 숫자 키
  const dongIn = createInterior({ scene, man, phys: phys || (window.__MOBILE && window.__bvhPhys ? window.__bvhPhys({ colliders, player }) : null), player, dongMeshes, field, hud, sound, renderer, camera, env, log });
  if (dongIn.dongs.length) log(`동 내부 체험: ${dongIn.dongs.join(" · ")}동`);
  warmUp();
  if (text.dong_look !== "model") await dongIn.buildFar(mats().glass, warmUp);          // 멀리서도 동 컨셉 재질 (발표.json dong_look: "model" 이면 원본 모형 색)
  // 동 안 사람 (crowdsim.js — recast-navigation 길 그물 · 군중, 2026-11-29 27차): 동에 들어가면 실 용도대로 사람이 오감
  const crowdSim = createCrowdSim({ scene, dongIn, life: () => life, field, hud, phys, log });

  fps = createFps(renderer, GPU);
  resize(); new ResizeObserver(resize).observe(view);
  applyQuality();
  if (Q.get("hud") === "0") document.body.classList.add("clean");
  if (Q.get("fps") === "0") document.getElementById("fps").style.display = "none";

  setLoad(0.92, "셰이더를 준비하는 중…"); await withTimeout(archJob, 8000); await withTimeout(Promise.all([signs.ready, sandJob]), 6000);   // 간판 글자 그림 · 해변 모래도 미리 (첫 화면에서 올리며 멈추지 않게)
  if (life?.addPerson && signs.list?.length) {                       // 가게 앞에 서서 이야기하는 사람 (간판 있는 곳 절반쯤, 1 ~ 2명)
    let n = 0;
    signs.list.forEach((sg, i) => { if (i % 2) return; const pair = i % 3 === 0, P = [];
      for (let k = 0; k < (pair ? 2 : 1); k++) { const off = 2.2 + k * 0.6, side = pair ? (k ? -0.55 : 0.55) : 0.3; P.push([sg.x + sg.nx * off + sg.nz * side, sg.z + sg.nz * off - sg.nx * side]); }
      P.forEach(([x, z], k) => { const g = field.at(x, z); if (g == null || g < SEA + 0.3 || hmAll.at(x, z) > g + 0.8) return;
        const o = P[1 - k], yaw = pair && o ? Math.atan2(o[0] - x, o[1] - z) : Math.atan2(sg.nx, sg.nz) + 0.5;   // 둘이면 마주 보고 · 혼자면 길 쪽
        if (life.addPerson(x, g, z, yaw, "shopper")) n++; }); });
    log(`가게 앞 사람 ${n}명`);
  }
  { const tx = [field.cTex]; scene.traverse((o) => { const m = o.material; if (m && !Array.isArray(m) && (o.name === "간판" || o.name === "가격표") && m.map) tx.push(m.map); }); for (const t of tx) try { renderer.initTexture(t); } catch { /* 없으면 처음 쓸 때 */ } }
  await frame();          // 건축 질감도 미리 올려 첫 화면 멈춤 없게
  {
    // 걷기 · 탈 때 쓰는 셰이더 변형(가까운 나무 · 풀 · 그림자 · 반사)까지 미리: 그 자리를 보는 카메라로 한 장씩
    const sp = path.at((stops.find((x) => x.dong === "A")?.s ?? 120) + 30), g = field.at(sp.x, sp.z) ?? sp.y;
    const at = new THREE.Vector3(sp.x + 12, g, sp.z + 12), restore = veg.prewarm(at);
    const keep = camera.clone();
    camera.position.set(at.x - 25, g + 6, at.z - 25); camera.lookAt(at); camera.updateMatrixWorld();
    env.follow(at, 80);
    // 숨겨 둔 것(밤 · 기억 장면에만 보이는 빛 판 · 물빛 · 시장 구역 …)도 셰이더를 미리 — 처음 보일 때 수백 ms 멈추지 않게 (그리지는 않고 만들기만)
    const was = []; scene.traverse((o) => { if (!o.visible) { was.push(o); o.visible = true; } });
    // 화면 · 반사는 모두 판(렌더 타깃, 선형 색)에 그리므로 그 변형으로 만들어야 함 (캔버스 = sRGB 변형은 안 씀).
    // (바다 반사는 2026-12-03 부터 자르는 면 없이 기운 근평면으로 그림 — 반사용 셰이더 변형이 따로 없어 한 번만 만듦)
    //   2026-12-03: compileAsync (KHR_parallel_shader_compile) — GPU 쪽에서 나란히 만들고 화면 쓰레드는 안 묶임 (예전 compile 은 첫 실행 때 20초 넘게 통째로 멈췄음)
    { const empty = new THREE.Scene(), prevRT = renderer.getRenderTarget(), tmp = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), tc0 = performance.now();
      renderer.setRenderTarget(tmp); renderer.render(empty, camera);
      let pr = null; try { pr = renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), null); } finally { renderer.setRenderTarget(prevRT); }
      if (pr) await pr;
      tmp.dispose(); log(`셰이더 미리 만들기 ${Math.round(performance.now() - tc0)}ms · 프로그램 ${renderer.info.programs.length}`); }
    // 사이트 전체를 위에서 한 장 (작은 판에) — 모든 메시 · 질감을 GPU 에 미리 올림 (처음 보이는 곳에서 올리느라 멈추지 않게)
    if (Q.get("topwarm") !== "0") { const top = new THREE.PerspectiveCamera(125, 1, 2, 40000); top.layers.mask = camera.layers.mask;
      top.position.set((rect.x0 + rect.x1) / 2, 1900, (rect.z0 + rect.z1) / 2); top.lookAt(top.position.x, 0, top.position.z - 1); top.updateMatrixWorld();
      const rtS = new THREE.WebGLRenderTarget(256, 256); const prevRT = renderer.getRenderTarget(); renderer.setRenderTarget(rtS); renderer.render(scene, top); renderer.setRenderTarget(prevRT); rtS.dispose(); }
    for (const o of was) o.visible = false;
    const [pw, ph] = post.size(); water.renderReflection(scene, camera, pw, ph); post.render(scene, camera, 0);
    camera.near = 0.25; camera.updateProjectionMatrix(); water.renderReflection(scene, camera, pw, ph); post.render(scene, camera, 0);
    restore(); camera.copy(keep); camera.updateProjectionMatrix();
    water.renderReflection(scene, camera, pw, ph); post.render(scene, camera, 0);
  }

  const mini = makeMinimap(field, man, rect, SEA, vil.geometry);

  // ── 발표.json 다시 읽기 ──
  let textM = man.text_mtime;
  setInterval(async () => {
    const r = await fetch("/api/text").then((x) => x.json()).catch(() => null);
    if (!r || !r.text || r.mtime === textM) return;
    textM = r.mtime; const nt = r.text;
    if (nt.intro) text.intro = nt.intro; if (nt.outro) text.outro = nt.outro;
    let moved = false;
    for (const sp of stops) {
      const src = (nt.stops || [])[sp.idx];
      if (!src || src.dong !== sp.dong) { moved = true; continue; }
      for (const k of ["title", "subtitle", "text", "points", "hold", "facts"]) sp[k] = src[k];
      if (JSON.stringify(src.camera || null) !== JSON.stringify(sp.camera || null)) { sp.camera = src.camera; tour.resetView(sp); }
      if (src.photo && sp.photo && JSON.stringify([src.photo.eye, src.photo.target, src.photo.fov]) !== JSON.stringify([sp.photo.eye, sp.photo.target, sp.photo.fov])) Object.assign(sp.photo, src.photo);   // 실사 사진 각도 (화면에서 잡았거나 손으로 고친 것)
      if (JSON.stringify(src.at) !== JSON.stringify(sp.at)) moved = true;
    }
    if (mode === "tour" && tour.state.phase === "hold") hud.card(stops[tour.state.stop]);
    hud.toast(moved ? "발표 글을 다시 읽었습니다 — 순서 · 자리가 바뀐 것은 새로 고침(F5) 뒤에 반영" : "발표 글을 다시 읽었습니다", 3500);
  }, 3000);

  // ── 모드 ──
  let mode = "menu";
  const ride = { unit: null, view: 3, yaw: 0, pitch: -0.05 };
  const RIDE_VIEWS = ["발판 (브릿지 높이)", "따라가는 카메라", "창가", "플랫폼 안 걷기"];
  // ── 주거동 실내 분위기 (2026-11-26 사용자: lumen-decor-studio.vercel.app 참고 — 낮은 해가 창으로 들어와 벽 · 마루에 햇빛 자국, 따뜻한 반사광, 은은한 번짐 · 떠다니는 먼지):
  //   안에 있는 시점(창가 · 실내)일 때만: 따뜻한 반사광 두 개(거실 · 침실 — 그림자 없는 점광, 햇빛이 마루에 튄 빛 대신) · 번짐 · 노출 · 가장자리 어두움을 올리고, 나오면 원래대로. 마루는 유광(materials.js).
  const interior = { on: false, k: 0, lights: [], base: null };
  // (점광은 쓰지 않음 — 장면에 빛을 더하면 모든 재질 셰이더가 다시 만들어짐: 2026-11-26 영화 실시간 숏 첫 장 8초 멈춤의 원인)
  function interiorStep(dt) {
    const want = (mode === "ride" && ride.unit?.main && ride.view >= 2) || (mode === "tour" && tour.state.phase === "travel" && tour.state.view >= 2) || (mode === "exp" && expr.state.t < 4.7) ? 1 : 0;
    if (want && !interior.on) { interior.on = true; interior.base = { bloom: post.opts.bloom, exposure: post.opts.exposure, vignette: post.opts.vignette, ao: post.opts.ao }; }
    if (!interior.on) return;
    interior.k += (want - interior.k) * (1 - Math.exp(-dt * 2.2));
    const k = interior.k, b = interior.base, day = Math.max(0.15, 1 - (env.U.uNight?.value || 0));
    env.U.uInterior.value = k * (0.55 + 0.45 * day);            // 밤에는 실내등처럼 조금
    post.opts.bloom = b.bloom + 0.075 * k; post.opts.exposure = b.exposure * (1 + 0.14 * k); post.opts.vignette = b.vignette + 0.1 * k; post.opts.ao = Math.min(1.4, b.ao + 0.35 * k); post.opts.ssr = 0.85 * k;
    if (!want && k < 0.01) { interior.on = false; interior.k = 0; post.opts.bloom = b.bloom; post.opts.exposure = b.exposure; post.opts.vignette = b.vignette; post.opts.ao = b.ao; post.opts.ssr = 0; env.U.uInterior.value = 0; }
  }
  const KEYS = {
    walk: ["<kbd>WASD</kbd> 걷기", "<kbd>Shift</kbd> 뛰기", "<kbd>Space</kbd> 뛰어오르기", "<kbd>V</kbd> 날기", "<kbd>E</kbd> 타기 (플랫폼 · 엘리베이터 · 어선)", "<kbd>X</kbd> 시장에서 사기", "<kbd>M</kbd> 메뉴", "<kbd>T</kbd> 시간", "<kbd>F</kbd> 전체 화면"],
    ride: ["<kbd>마우스</kbd> 둘러보기", "<kbd>WASD</kbd> 안에서 걷기", "<kbd>E</kbd> 승강기 · 브릿지로 내리기", "<kbd>C</kbd> 시점", "<kbd>Space</kbd> 다음 동", "<kbd>M</kbd> 메뉴", "<kbd>T</kbd> 시간"],
    tour: ["<kbd>Space</kbd> 다음", "<kbd>←</kbd> 이전", "<kbd>P</kbd> 멈춤", "<kbd>1</kbd>–<kbd>9</kbd> 동으로", "<kbd>Enter</kbd> 층 분해", "<kbd>V</kbd> 내부 영상", "<kbd>X</kbd> 도면처럼 보기", "<kbd>E</kbd> 체험하기", "<kbd>M</kbd> 메뉴", "<kbd>T</kbd> 시간"],
    start: ["<kbd>클릭</kbd> · <kbd>Space</kbd> 걷기 시작", "<kbd>M</kbd> 메뉴", "<kbd>T</kbd> 시간", "<kbd>F</kbd> 전체 화면"],
  };
  { const D = ["<kbd>Y</kbd> 유토피아", "<kbd>O</kbd> 지도", "<kbd>J</kbd> 플랫폼 단면"]; KEYS.tour.push(...D); KEYS.walk.push(...D); }   // 설명 자료 (openDeck)
  KEYS.walk.push("<kbd>I</kbd> 동 안으로", "<kbd>R</kbd> 기억 장면", "<kbd>N</kbd> 나의 Space", "<kbd>K</kbd> 이 화면을 시작 투시도로", "<kbd>G</kbd> 설정", "<kbd>Z</kbd> 흑백");
  const menu = document.getElementById("menu");
  menu.querySelector("h1").textContent = text.title || man.name; menu.querySelector("h2").textContent = text.subtitle || "";
  for (const b of menu.querySelectorAll("button")) b.onclick = () => setMode(b.dataset.mode);
  if (dongIn.dongs.length) {                                              // 동 안으로 들어가 보기 (동 고르기 → 그 동 출입구 앞)
    const b = document.createElement("button");
    b.innerHTML = `<b>동 안으로 들어가 보기</b><span>${dongIn.dongs.join(" · ")}동의 내부 계획을 직접 걸어 봅니다. 층 · 실 이름이 보이고, 승강기 문 앞에서 숫자 키로 층을 옮깁니다. I = 동 고르기</span>`;
    b.onclick = () => { setMode("walk"); dongIn.toggle(true); };
    menu.querySelector(".modes").appendChild(b);
  }
  if (text.story?.cards?.length) {                                          // 이야기 다시 보기 (세계를 다시 지으며 카드부터)
    const b = document.createElement("button");
    b.innerHTML = "<b>이야기 다시 보기</b><span>처음의 그림 카드 — Makes · Station · Synapse · Space — 부터 다시. 끝나면 B동 투시도에서 시작</span>";
    b.onclick = () => { try { sessionStorage.removeItem("makes-story-seen"); } catch { /* */ } const u = new URL(location.href); u.searchParams.set("intro", "1"); u.searchParams.delete("mode"); location.href = u.toString(); };
    menu.querySelector(".modes")?.append(b);
    const b2 = document.createElement("button");
    b2.innerHTML = "<b>나의 Space 지도</b><span>지금까지 걷고 탄 길 · 머문 Station 을 점 · 선 · 면 지도로 (N)</span>";
    b2.onclick = () => space.show();
    menu.querySelector(".modes")?.append(b2);
  }
  function keysBack() { document.getElementById("keys").innerHTML = ["<kbd>Enter</kbd> 투어로 돌아가기", ...KEYS.walk].join(" · "); }
  function setMode(m) {
    const prev = mode; mode = m;
    if (m !== "walk" && elev.riding()) elev.cancel(player);                 // 승강기도 — 도착한 것으로
    if (m !== "walk" && boats.riding()) { const p = boats.endRide(); if (p) player.placeAt(p.x, p.z, null, p.yaw); }   // 어선을 탄 채 메뉴 · 투어 · 주거동으로 가면 내림 (돌아왔을 때 배로 튀지 않게)
    menu.classList.toggle("on", m === "menu");
    document.body.classList.toggle("walk", m === "walk"); document.body.classList.toggle("ride", m === "ride"); document.body.classList.toggle("start", m === "start");
    document.getElementById("keys").innerHTML = (KEYS[m] || []).join(" · "); if (m === "walk" && window.__exp?.canBack?.()) keysBack();
    player.setActive(m === "walk");
    tour.setSilent(m === "walk" || m === "menu" || m === "story" || m === "start" || m === "exp" || (m === "ride" && ride.unit && !ride.unit.main));
    if (m !== "tour") phEdit?.cancel();
    const far = m === "tour" || m === "menu";
    camera.near = far || (m === "start" && startLook.base) ? 1.5 : 0.25; camera.far = far || (m === "start" && startLook.base) ? 20000 : 12000;   /* 시작 장면 = 투어와 같은 거리 · 그림자 나눔 (출발하는 순간 0.2초 멈추고 그림자가 바뀌던 것) */ camera.fov = far ? 42 : m === "start" || m === "story" ? (startCam?.fov || 50) : (m === "walk" && window.__fovWalk) || 68; camera.updateProjectionMatrix(); window.__mode = m;
    tour.setPhoto(m === "tour");                                             // 원래 장소 사진 겹침 · 사진 카메라는 발표 투어(그 동 설명)에서만
    if (m !== "story" && m !== "start" && post.opts.sketch > 0 && !sketchTween) post.opts.sketch = 0;
    if (m !== "start") hideStartPrompt();
    if (m === "walk" && prev !== "walk") { if (prev === "ride" && ride.unit) exitRide(); else if (prev === "start") player.fromCamera(camera); else spawnWalk(); }
    if (m === "ride") { if (!ride.unit) boardUnit(units[0]); lockPtr(); }
    if (m === "ride" && ride.unit?.main && plat.ready()) { plat.start(); } else if (m !== "ride") { plat.stop(); if (m !== "exp" && !plat.walk.anim) plat.setLift({ y: 0, low: 0, top: 0 }); }
    if (m === "tour") { ride.unit = null; if (window.__keepTour) window.__keepTour = false; else if (prev === "walk" || prev === "ride" || (prev === "menu" && t > 1)) tour.jump(0); if (document.pointerLockElement) document.exitPointerLock(); }
    if (m === "menu") { ride.unit = null; if (document.pointerLockElement) document.exitPointerLock(); }
    const msg = { walk: "걸어서 둘러보기 — 화면을 누르면 마우스로 둘러봅니다", ride: `플랫폼 투어 — ${RIDE_VIEWS[ride.view]}`, tour: window.__MOBILE ? "" : "발표 투어" }[m];
    if (msg) hud.toast(msg, 2200);
  }
  function spawnWalk() {
    // 처음 자리: A동을 지난 L8 브릿지 데크 (바다 · 마을이 보이는 곳). 데크를 못 찾으면 옆 땅
    const s0 = (stops.find((x) => x.dong === "A")?.s ?? 120) + 30;
    const P0 = path.at(s0), F0 = path.dir(s0), side = new THREE.Vector3(-F0.z, 0, F0.x);
    for (const off of [5.0, -5.0, 6.5, -6.5, 4.0, -4.0]) {
      const x = P0.x + side.x * off, z = P0.z + side.z * off, y = player.floorBelow(x, P0.y + 6, z, 30);
      if (y > P0.y - 3) { player.placeAt(x, z, P0.y + 6, Math.atan2(-F0.x, -F0.z)); return; }
    }
    player.placeAt(P0.x + side.x * 20, P0.z + side.z * 20, null, Math.atan2(-F0.x, -F0.z));
  }
  // ── 시작 투시도 (이야기 끝 자리 — B동 '둥지'): 발표.json story.start.cam, 없으면 눈높이에서 동이 잘 보이고 햇빛 받는 면 쪽을 고름 ──
  let startCam = null, storyLive = false, sketchTween = null, drawT0 = 0;
  // 시작 장면(둥지)의 빛: 해 = 사용자가 짚은 자리(2026-12-16 — 코어 왼쪽 · 플랫폼 지붕 위), 빛줄기 · 번짐 · 빛 튐을 올리고 이동하면서 원래대로 (해 자리는 그대로 둠 — 이어지는 동 설명과 같은 빛)
  const startLook = { k: 0, to: 0, base: null, cfg: () => ({ sun: [-0.8, 0.336, 0.498], ...(text.story?.start?.look || {}) }),
    begin() {
      const c = this.cfg(), d = new THREE.Vector3(...c.sun).normalize();
      if (!env.state.p.night) { const el = THREE.MathUtils.radToDeg(Math.asin(d.y)), az = (THREE.MathUtils.radToDeg(Math.atan2(d.x, -d.z)) + 360) % 360; env.state.elOff = el - env.state.p.el; env.state.azOff = az - env.state.p.az; env.setPreset(env.state.preset); }
      if (c.cloud) env.state.cloudBase = new THREE.Vector2(c.cloud[0] - t * 7.0, c.cloud[1] - t * 2.4);
      const o = post.opts; this.base = { rays: o.rays, flare: o.flare, gi: o.gi, bloom: o.bloom, halation: o.halation, ao: o.ao, exposure: o.exposure, vignette: o.vignette, look: o.look, split: o.split, saturation: o.saturation, contrast: o.contrast, ghost: o.ghost ?? 1, nearBlur: o.nearBlur || 0, warm: 0, aeOutK: o.aeOutK ?? 1 }; veg.grassRad?.(c.grass); this.k = this.to = 1; this.apply();
    },
    apply() { const b = this.base; if (!b) return; const c = this.cfg(), m = c.post || {}; for (const n of Object.keys(b)) post.opts[n] = b[n] * (1 - this.k) + (m[n] ?? b[n]) * this.k; U.uLawn.value = (c.lawn ?? 0) * this.k; if (c.lamp && !env.state.p.night) U.uLamp.value = Math.max(U.uNight.value, env.state.gloom || 0, c.lamp * this.k); if (c.wet && !(settings?.state?.weather === "rain" || settings?.state?.weather === "storm")) U.uWet.value = c.wet * this.k; if (this.k <= 0) { this.base = null; veg.grassRad?.(0); } },
    step(dt) { if (!this.base) return; if (this.k !== this.to) { this.k = this.to > this.k ? Math.min(this.to, this.k + dt / 2) : Math.max(this.to, this.k - dt / 3.6); this.apply(); } },
  };
  function startView() {
    const sp = text.story?.start || {}, c = sp.cam;
    if (c?.eye && c?.target) return { eye: new THREE.Vector3(...c.eye), target: new THREE.Vector3(...c.target), fov: c.fov || 50 };
    const inf = dongInfo[sp.dong || "B"]; if (!inf) return null;
    const ctr = inf.box ? inf.box.getCenter(new THREE.Vector3()) : inf.center.clone();
    const H = Math.max(6, (inf.top ?? inf.ground + 12) - inf.ground), sd = env.state.sunDir;
    let best = null;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2, dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      for (const k of [1.5, 1.9, 2.4, 3.0]) {
        const dist = Math.max(26, inf.radius * k), x = ctr.x + dir.x * dist, z = ctr.z + dir.z * dist;
        const g = field.at(x, z); if (g == null || g < SEA + 0.4) continue;
        const eyeY = g + 1.62;
        if ((hmAll.at(x, z) ?? -1e9) > eyeY - 0.5) continue;                       // 건물 · 브릿지 속 아님
        const tgt = new THREE.Vector3(ctr.x, inf.ground + Math.min(H * 0.42, 14), ctr.z);
        let block = 0;
        for (let s = 0.06; s < 0.78; s += 0.04) { const px = x + (tgt.x - x) * s, pz = z + (tgt.z - z) * s, py = eyeY + (tgt.y - eyeY) * s; if ((hmAll.at(px, pz) ?? -1e9) > py + 0.4) block++; }
        const lit = dir.x * sd.x + dir.z * sd.z;                                      // 카메라 쪽 면에 해가 드는지
        const fit = -Math.abs(Math.atan2(H * 0.95, dist) - 0.4);                      // 화각 50° 에 높이가 알맞게
        const score = -block * 2.2 + lit * 1.4 + fit * 3 - (k === 3.0 ? 0.3 : 0);
        if (!best || score > best.score) best = { score, eye: new THREE.Vector3(x, eyeY, z), target: tgt };
      }
    }
    return best ? { eye: best.eye, target: best.target, fov: 50 } : null;
  }
  function placeStartCam(tm = 0) {
    if (!startCam) return;
    const sway = Math.sin(tm * 0.21) * 0.12;                                       // 아주 작은 숨 (그림처럼 서 있되 살아 있게)
    camera.position.copy(startCam.eye); camera.position.y += Math.sin(tm * 0.33) * 0.03;
    camera.lookAt(startCam.target.x + sway, startCam.target.y, startCam.target.z);
  }
  const promptEl0 = document.getElementById("prompt");
  function showStartPrompt() { promptEl0.innerHTML = "화면을 누르면 걷기 시작 · <kbd>M</kbd> 메뉴"; promptEl0.classList.add("on"); }
  function hideStartPrompt() { if (mode !== "start") promptEl0.classList.remove("on"); }
  async function saveStartCam() {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), tg = camera.position.clone().addScaledVector(f, 30);
    const cam = { eye: camera.position.toArray().map((v) => +v.toFixed(2)), target: tg.toArray().map((v) => +v.toFixed(2)), fov: Math.round(camera.fov) };
    const r = await fetch("/api/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cam }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (r.ok) { ((text.story ||= {}).start ||= {}).cam = cam; hud.toast("지금 화면을 시작 투시도(이야기 끝 자리)로 저장했습니다", 3500); }
    else hud.toast(`저장하지 못했습니다: ${r.error}`, 4000);
  }
  // 이야기 연결
  SH.live = (c) => { storyLive = true; setMode("story"); post.opts.sketch = c?.scene ? 0 : 1; post.opts.toon = c?.scene === "platform" || c?.scene === "section" ? 1 : 0;   // 설명 장면 = 애니메이션 화풍 (달리는 장면만 목탄)
     liveRun.scene = c?.scene || "run";   // (가까이 보는 코어 · 시장은 목탄이면 회색 덩어리라 색으로)
     liveRun.t = 0; storyLiveStart(); if (liveRun.scene === "system") { post.opts.sketch = 0; post.opts.toon = 0; sysScene.start(); } else sysScene.stop(); return true; };
  SH.unlive = () => { storyLive = false; liveRestore(); };
  // 흑백 기록 영화의 실시간 숏 (film.js): 주거동이 달리는 장면을 그대로 그리되 화면을 흑백 필름처럼 (입자 · 긁힘은 film.js 가 위에 덮음)
  //   흑백은 후처리 합성의 uBW (예전 CSS filter "grayscale(1) contrast(1.2) brightness(1.12)" 와 같은 식) — 녹화(캔버스)에도 들어감.
  //   이야기가 이미 끝났으면 늦게 온 실시간 숏은 받지 않음 (2026-11-27: 끝난 뒤 화면이 흑백 이야기 모드로 묶여 아무 조작도 안 되던 것).
  SH.film = (on) => {
    if (on && !story?.active) return false;
    liveRun.film = !!on; if (on) { liveRun.scene = "run"; liveRun.t = 0; }
    if (on) { storyLive = true; setMode("story"); post.opts.sketch = 0; storyLiveStart(); }
    else storyLive = false;
    applyBW(); return true; };
  // ── 흑백 화면 단추 (2026-11-27 사용자: 영화 실시간 숏의 흑백 느낌이 괜찮으니 따로 켜는 단추로) — 오른쪽 위 '흑백' · Z, 이 브라우저에 기억 ──
  let bwOn = false; try { bwOn = localStorage.getItem("makes-bw") === "1"; } catch { /* 저장소 막힘 */ }
  const bwBtn = document.createElement("div"); bwBtn.id = "bw-btn"; bwBtn.title = "흑백 화면 (Z)"; bwBtn.textContent = "흑백"; document.body.append(bwBtn);
  { const st = document.createElement("style"); st.textContent = `#bw-btn{position:fixed;right:64px;top:132px;z-index:30;height:38px;padding:0 11px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(16,22,28,.62);
      color:#dfe7ec;font:600 13px/38px "Pretendard","Malgun Gothic",sans-serif;letter-spacing:.06em;cursor:pointer;user-select:none;backdrop-filter:blur(6px)}
    #bw-btn:hover{background:rgba(30,40,48,.8)} #bw-btn.on{background:#e9e6dc;color:#14181c;border-color:#e9e6dc}
    body.clean #bw-btn,body.st-on #bw-btn{display:none}`; document.head.append(st); }
  function applyBW() { post.opts.bw = bwOn || liveRun.film ? 1 : 0; bwBtn.classList.toggle("on", bwOn); }
  function toggleBW() { bwOn = !bwOn; try { localStorage.setItem("makes-bw", bwOn ? "1" : "0"); } catch { /* */ } applyBW(); hud.toast(bwOn ? "흑백 화면 — Z 로 끔" : "색 화면"); }
  bwBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleBW(); });
  SH.toStart = async () => {
    startCam = startView(); if (!startCam) return false;
    if (text.story?.start?.cons) post.opts.sketchCons = text.story.start.cons;                         // 처음 잡는 선 (화면 가운데 기준 · 세로 = 1)
    drawT0 = 0; storyLive = true; post.opts.sketch = 1; post.opts.sketchDraw = 0; startLook.begin(); setMode("start"); placeStartCam(0);
    { const i = stops.findIndex((x) => x.dong === (text.story?.start?.dong || "B") && x.station); await tour.prepPhoto(i).catch?.(() => {}); resident?.warmUp?.(); }   // 다음 움직임에서 멈칫하지 않게 지금(화면이 가려진 동안) 미리
    { const ph = stops.find((x) => x.dong === (text.story?.start?.dong || "B") && x.station)?.photo; if (ph?.eye) { const c0 = startCam; startCam = { eye: new THREE.Vector3(...ph.eye), target: new THREE.Vector3(...ph.target), fov: c0.fov }; const sp0 = stops.find((x) => x.photo === ph); const kb = document.getElementById("keys"), k0 = kb.innerHTML; document.body.classList.remove("start"); kb.innerHTML = (KEYS.tour || []).join(" · "); hud.card(sp0); hud.progress?.(sp0.s / path.L, stops, path.L, stops.indexOf(sp0), -1); tour.photoGhost(true); for (let i = 0; i < 24; i++) await frame(); hud.card(null); tour.photoGhost(false); kb.innerHTML = k0; document.body.classList.add("start"); startCam = c0; } }   // (닿을 자리에서 보이는 것 · 그림자를 미리 올려 둠)
    for (let i = 0; i < 4; i++) await frame(); drawT0 = performance.now();
    return true;
  };
  SH.colorIn = (ms) => new Promise((res) => { sketchTween = { t0: performance.now(), ms, res }; });
  SH.done = () => {
    try { sessionStorage.setItem("makes-story-seen", "1"); } catch { /* */ }
    storyLive = false; liveRun.film = false; applyBW();                       // 영화 실시간 숏이 남아 있어도 끝나면 흑백을 풂 (흑백 단추를 켰으면 그대로)
    if (!sketchTween) post.opts.sketch = 0;
    // (2026-12-09 사용자: 이야기가 끝나면 자연스럽게 바로 발표 투어로) — 지금 B동 투시도 자리에서 투어 카메라를 이어받아 그 동(둥지)의 설명부터
    const sbi = stops.findIndex((x) => x.dong === (text.story?.start?.dong || "B") && x.station);
    if (text.story?.toTour !== false && sbi >= 0) {
      tour.state.cam.pos.copy(camera.position); tour.state.cam.tgt.copy(camera.position).add(new THREE.Vector3(0, 0, -30).applyQuaternion(camera.quaternion));
      const f0 = camera.fov; setMode("tour"); camera.fov = f0; camera.updateProjectionMatrix();          // (화각이 68 → 42 로 한 장 만에 튀었다 다시 벌어지던 것 — 2026-12-16)
      const s0 = tour.state.s; tour.softNext(0.1); tour.state.manual = text.advance === "manual"; tour.jump(sbi); tour.glideFrom(s0, 3.4); startLook.to = 0; return;
    }
    startLook.to = 0;
    if (!startCam) { setMode("menu"); return; }
    if (mode !== "start") setMode("start");
    showStartPrompt();
    const sb = stops[sbi] || stops.find((x) => x.dong === (text.story?.start?.dong || "B"));
    if (sb) hud.card(sb);
  };
  function boardUnit(u) {
    ride.unit = u; ride.yaw = 0; ride.pitch = -0.08;
    tour.setSilent(!u.main);
    if (u.main && (tour.state.phase === "intro" || tour.state.phase === "outro")) tour.jump(0);
  }
  function exitRide() {
    const h = (ride.unit || units[0]).h;
    const F0 = new THREE.Vector3(Math.cos(h.rotation.y), 0, -Math.sin(h.rotation.y)), side = new THREE.Vector3(-F0.z, 0, F0.x);
    ride.unit = null;
    for (const off of [4.6, -4.6, 6.0, -6.0, 3.6, -3.6]) {
      const x = h.position.x + side.x * off, z = h.position.z + side.z * off, y = player.floorBelow(x, h.position.y + 6, z, 12);
      if (y > h.position.y - 1.5 && y < h.position.y + 5) { player.placeAt(x, z, h.position.y + 6, Math.atan2(-F0.x, -F0.z)); return; }
    }
    player.placeAt(h.position.x + side.x * 25, h.position.z + side.z * 25, null, Math.atan2(-F0.x, -F0.z));
  }
  // 탈 때 시점 — 주거동 지역 좌표 (화면: x 가는 쪽, y 위). 창가 = 아래 주거층 안 앞쪽, 발판 = 머리칸 앞 건넘 발판 위 눈높이
  const RIDE_LOCAL = [new THREE.Vector3(3.4, 3.15, 0.0), null, new THREE.Vector3(6.2, -6.5, 0.0), new THREE.Vector3(2.1, -5.95, 2.45)];   // 실내 = 거실 뒤쪽 구석(눈높이 1.5m)에서 앞 창 쪽 대각선
  const _e = new THREE.Euler();
  function rideCamera() {
    const h = ride.unit.h;
    if (ride.view === 3 && ride.unit.main && plat.ready()) { plat.camera(camera); return; }
    if (ride.view === 1) {
      if (!ride.unit.main) { const F0 = new THREE.Vector3(Math.cos(h.rotation.y), 0, -Math.sin(h.rotation.y)); camera.position.copy(h.position).addScaledVector(F0, -28).add(new THREE.Vector3(-F0.z * 18, 6, F0.x * 18)); camera.lookAt(h.position.x, h.position.y - 3, h.position.z); }
      return;
    }
    h.updateMatrixWorld();
    camera.position.copy(RIDE_LOCAL[ride.view]).applyMatrix4(h.matrixWorld);
    _e.set(ride.pitch, h.rotation.y - Math.PI / 2 + ride.yaw, 0, "YXZ");
    camera.quaternion.setFromEuler(_e);
  }
  // 발표 투어로 이동하는 동안의 시점 (발판 · 창가 · 실내 — 주거동 타기와 같은 자리, 천천히 둘러봄) · 따라가기는 tour.js
  const dockWalk = createDockWalk({ walks: man.dock_walks, life: () => life, phys });                                  // 도킹 브릿지를 오가는 사람들
  const resident = createResident({ house, plat, plat0: PLAT0, life: () => life, tour, stops, isTour: () => mode === "tour", camera,
    warm: (o) => { if (!renderer.compileAsync) return; const rt = renderer.getRenderTarget(), v = o.visible; o.visible = true; renderer.setRenderTarget(warmRT); try { renderer.compileAsync(o, camera, scene).catch(() => {}); } catch { /* */ } finally { renderer.setRenderTarget(rt); o.visible = v; } } });   // (투어를 시작할 때 미리 만들어 둠 — E → F 에 들어설 때 사람 · 바닥 재기 구조를 처음 만드느라 한 장에 46 + 70 ms 끊겼음)      // 플랫폼 안을 걷는 한 사람 (밖에서 보는 이동 구간)
  const plateCross = createPlateCross({ life: () => life, tour, stops, path, isTour: () => mode === "tour", warm: (o) => { if (!renderer.compileAsync) return; const rt = renderer.getRenderTarget(), v = o.visible; o.visible = true; renderer.setRenderTarget(warmRT); try { renderer.compileAsync(o, camera, scene).catch(() => {}); } catch { /* */ } finally { renderer.setRenderTarget(rt); o.visible = v; } } });   // F → G: 발판을 밟고 반대편 길로 건너가는 사람들
  // 이동 카메라(tour.js flight)가 플랫폼 안 · 바로 옆에 있으면 가까운 것도 그리게
  let tvNear = false;
  function tourViewCam() { const v = !!tour.state.fly?.near || (tour.state.phase === "hold" && tour.state.t < 1.6 && tvNear); if (v !== tvNear) { tvNear = v; camera.near = v ? 0.25 : 1.5; camera.updateProjectionMatrix(); } }
  document.addEventListener("mousemove", (e) => {
    if (mode !== "ride" || document.pointerLockElement !== renderer.domElement) return;
    if (ride.view === 3 && ride.unit?.main && plat.ready()) { plat.look(e.movementX * 0.0022, e.movementY * 0.0022); return; }
    ride.yaw -= e.movementX * 0.0022; ride.pitch = THREE.MathUtils.clamp(ride.pitch - e.movementY * 0.0022, -1.2, 1.2);
  });
  const lockPtr = () => { try { const r = renderer.domElement.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* 헤드리스 · 다른 창 */ } };
  renderer.domElement.addEventListener("click", () => {
    if (mode === "ride" && ride.view !== 1) lockPtr();
    if (mode === "start") { hud.card(null); setMode("walk"); lockPtr(); }
  });
  const nearUnit = () => {
    let best = null;
    for (const u of units) { if (!u.h.visible) continue; const d = Math.hypot(u.h.position.x - camera.position.x, u.h.position.z - camera.position.z), dy = Math.abs(u.h.position.y - camera.position.y); if (d < 14 && dy < 12 && (!best || d < best.d)) best = { u, d }; }
    return best?.u || null;
  };

  const expr = createExperience({ man, stops, walks: man.dock_walks, house, plat, plat0: PLAT0, tour, dongIn, player, phys, sound, hud, getMode: () => mode, setMode: (m) => setMode(m), camera, life: () => life, onKeys: () => keysBack() });   // 체험하기 (도킹 브릿지로 동 안까지)
  window.__exp = expr; window.__plat = plat;
  // 이동 중 '플랫폼 알아가기' 글 · 승강기 문 (tour.js 의 구간 대본)
  const flyCap = Object.assign(document.createElement("div"), { id: "flyCap", className: "hud" }); document.body.append(flyCap); let flyKey = "";
  // E → F 이동 (2026-12-13 사용자): 글에 맞춰 플랫폼 단면 → 코어 단면을 투시로 — 카메라 근평면을 플랫폼 한가운데까지 밀어 자르고 잘린 속을 칠함 (sysscene 과 같은 방식, 빛 · 자르는 면 안 더함), 코어 때 승강기 칸이 9 m 오름
  // (2026-12-16 사용자: 단면을 더 깔끔하게 · 겹친 재질이 반짝임) 근평면을 밀어 넣으며 뒷면을 칠하던 것 → 앞 화면을 겹쳐 넘기며 단면 장면으로: 카메라 = 플랫폼 옆에서 곧게(수평 · 직각) 보는 긴 렌즈, 자르는 면 = z ±0.34 세로 면, 잘린 속 = 미리 계산한 한 장(platform.section)
  const fCut = { on: false, req: false, flip: false, want: false, side: 1 }, FC = [0.135, 0.725], _fcW = new THREE.Vector3(), _fcD = new THREE.Vector3(), _fcHz = [0, 0, 10, 60];
  // [구간 비율, x, 높이(레일 윗면 0), 거리, 화각] — 공간 가까이 → 물러나며 코어 전체(9 m) → 위의 걷는 길
  const FK = [[0.12, 0.3, -5.5, 33, 23], [0.3, 0.1, -5.55, 27, 22], [0.39, -0.1, -5.3, 25, 22], [0.48, -0.2, -2.7, 34, 25], [0.57, -0.7, 0.9, 28, 22], [0.64, -1.2, 1.9, 23, 21], [0.74, -1.4, 2.1, 21, 21]];
  const fcS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function fCutSet(i, u) { fCut.want = mode === "tour" && stops[i]?.dong === "F" && u > FC[0] && u < FC[1] && plat.sectionReady(); fCut.u = u; if (i >= 0) fCut.side = tour.legs[i]?.plan?.side || 1; }
  function fCutApply() {
    if (mode !== "tour" || tour.state.phase !== "travel") fCut.want = false;
    if (fCut.want !== fCut.on) { if (!fCut.flip) { fCut.req = true; if (!fCut.on) return; } else { fCut.flip = false; fCut.on = fCut.want; plat.section(fCut.on ? fCut.side : 0); if (!fCut.on) { post.opts.cutHaze = null; tvNear = null; if (mode === "tour") tourViewCam(); return; } } }
    if (!fCut.on) return;
    const u = fCut.u, sd = fCut.side; let n = 0; while (n < FK.length - 2 && u > FK[n + 1][0]) n++; const a = FK[n], b = FK[n + 1], z = FK[n - 1] || a, c = FK[n + 2] || b, w = b[0] - a[0], q = Math.min(1, Math.max(0, (u - a[0]) / w)), q2 = q * q, q3 = q2 * q;
    const g = (k) => { const m0 = (b[k] - z[k]) / (b[0] - z[0] || 1) * w, m1 = (c[k] - a[k]) / (c[0] - a[0] || 1) * w; return (2 * q3 - 3 * q2 + 1) * a[k] + (q3 - 2 * q2 + q) * m0 + (3 * q2 - 2 * q3) * b[k] + (q3 - q2) * m1; };
    const X = g(1), Y = g(2), D = g(3), F = g(4); house.updateMatrixWorld(); camera.position.set(X, Y, sd * D).applyMatrix4(house.matrixWorld); _fcW.set(X, Y, 0).applyMatrix4(house.matrixWorld); camera.up.set(0, 1, 0); camera.lookAt(_fcW);
    const nr = D - plat.sectionZ() - 0.004; if (Math.abs(camera.near - nr) > 1e-4 || Math.abs(camera.fov - F) > 1e-4) { camera.near = nr; camera.fov = F; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    camera.getWorldDirection(_fcD); _fcHz[0] = 0.34; _fcHz[1] = nr; _fcHz[2] = 9; _fcHz[3] = 70; post.opts.cutHaze = _fcHz; post.opts.cutDir = _fcD; post.opts.cutHazeCol = env.U.uFogColor.value; }
  function flyFx(i, u, L) { fCutSet(i, u); const c = mode === "tour" ? (L?.caps || []).find((q) => u >= q[0] && u < q[1]) : null, key = c ? c[2] : ""; if (key !== flyKey) { flyKey = key; if (c) flyCap.innerHTML = `<b>${c[2]}</b><span>${c[3] || ""}</span>`; flyCap.classList.toggle("on", !!c); } const cs = L?.caps, on = mode === "tour" && L?.plans && cs?.length && u >= cs[0][0] - 0.01 && u < cs[cs.length - 1][1] + 0.01; planCard.set(on ? L.plans : null, c?.[4] || ""); }
  const planCard = createPlanCard({ camera, house, url: "/data/발표/구운빛/플랫폼평면.json", order: PLATS, log });
  // 플랫폼 타입: G동에서 두 번째 · I동에서 세 번째 타입으로 (멈춰서 동을 보는 동안 바뀜), 앞으로 돌아가면 다시
  let platAt = 0;
  // 플랫폼이 바뀌면 몇 번 플랫폼인지 잠깐 알림 (2026-12-10 사용자) — 번호 = 위 고르기 상자의 차례 (발전 사각 1 · 발전 원형 2 · 발전 라움플란 3)
  const PLAT_NO = Object.fromEntries(PLATS.map((t, i) => [t, ["첫", "두", "세", "네"][i]]));   // 여정에서 만나는 차례 (고르기 상자의 번호는 2026-12-09 사용자가 정한 1 사각 · 2 원형 · 3 라움플란)
  function platNote(t) { const n = PLAT_NO[t]; hud.toast(n ? `${n} 번째 플랫폼으로 갈아탑니다` : `플랫폼이 바뀝니다`, 2600); }
  function platType() { if (PLATS.length < 2 || !plat.ready() || mode === "exp" || (mode !== "tour" && mode !== "ride")) return; if (mode === "ride" && ride.view === 3) return; const st = tour.state, k = st.phase === "hold" ? st.stop : st.phase === "travel" ? st.leg - 1 : st.phase === "outro" ? 99 : 0, iG = stops.findIndex((x) => x.dong === "G"), iI = stops.findIndex((x) => x.dong === "I"), iD = stops.findIndex((x) => x.dong === "D"), w = iI >= 0 && k >= iI && PLATS.length > 2 ? PLATS.length - 1 : PLATS.length > 3 && iD >= 0 && k >= iD ? 2 : iG >= 0 && k >= iG ? 1 : 0;
    if (st.phase === "hold" && st.t < 3 && mode === "tour") return; if (w !== platAt) { const first = platAt == null || platAt < 0; platAt = w; plat.swap(PLATS[w]); if (!first) platNote(PLATS[w]); } else if (st.phase === "hold" && st.t > 6) { const n = { F: 1, G: 2, D: 3 }[stops[st.stop]?.dong] || 0; if (n && PLATS[n]) plat.load(PLATS[n]); } }

  let settings = null;
  const presets = Object.keys(PRESETS); let flySkip = -1e9;
  // 설명 자료 단축키 (2026-12-14 사용자: 영화가 끝나면 바로 둥지로 — 그 사이에 있던 설명 자료는 남는 단축키로): 발표.json story.cards 의 deck 이름별로 묶어 그 자리에서 띄움.
  //   Y = 유토피아 다이어그램 · O = 아홉 Station 지도 (점 → 스케치 → 선 → 면) · J = 플랫폼 시스템 단면. 안에서 Space · → 다음, ← 이전, Esc 닫기 — 닫으면 보던 자리 그대로 (투어는 멈춰 둠)
  const DECKS = { KeyY: "utopia", KeyO: "map", KeyJ: "platform" };
  let deckOn = null;
  function openDeck(name) {
    const cards = (text.story?.cards || []).filter((c) => c.deck === name);
    if (!cards.length || deckOn) return false;
    const was = tour.state.paused; tour.state.paused = true; if (document.pointerLockElement) document.exitPointerLock?.();
    deckOn = createStory({ data: { ...text.story, cards: cards.map(({ off, ...c }) => c), film: null, auto: false }, base: "/data/발표/", deck: true,
      hooks: { map: () => SH.map?.() ?? null, done: () => { deckOn = null; tour.state.paused = was; } } });
    return true;
  }
  window.addEventListener("keydown", (e) => {
    if (e.repeat) { if (e.key === " ") e.preventDefault(); return; }          // (꾹 누르고 있으면 이동 구간이 통째로 건너뛰어졌음 — 2026-12-12)
    if (story?.active || mode === "story") return;                            // 이야기 중에는 이야기 쪽 조작만
    const k = e.key.toLowerCase();
    if (DECKS[e.code] && !e.ctrlKey && !e.altKey && !e.metaKey && mode !== "exp" && openDeck(DECKS[e.code])) { e.preventDefault(); return; }
    if (split.key(e)) { e.preventDefault(); return; }
    if (mode === "start" && (e.key === " " || e.key === "Enter")) { hud.card(null); setMode("walk"); lockPtr(); e.preventDefault(); return; }
    if (k === "k" && (mode === "walk" || mode === "start")) { saveStartCam(); return; }
    if (k === "m") { setMode(mode === "menu" ? "walk" : "menu"); return; }
    if (k === "t") { settings?.resetSun?.(); const i = (presets.indexOf(env.state.preset) + 1) % presets.length; env.setPreset(presets[i]); hud.toast(`시간: ${PRESETS[presets[i]].name}`); return; }
    if (k === "q") { const qs = Object.keys(QUALITY); quality = qs[(qs.indexOf(quality) + 1) % qs.length]; scale = QUALITY[quality].maxScale; applyQuality(); resize(); hud.toast(`품질: ${QUALITY[quality].name}`); return; }
    if (k === "f") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
    if (k === "g") { settings?.toggle(); return; }
    if (k === "z") { toggleBW(); return; }
    if (k === "h") { document.body.classList.toggle("clean"); return; }
    if (e.key === "`") { fps.toggleDetail(); return; }
    if (k === "l") { showReport(); return; }
    if (k === "u") { const on = sound.toggle(); hud.toast(on ? "소리 켬" : "소리 끔"); return; }
    if (k === "n" && mode !== "story") { if (document.pointerLockElement) document.exitPointerLock(); space.toggle(); return; }
    if (e.key === "Escape" && space.open()) { space.hide(); return; }
    if ((mode === "walk" || mode === "ride") && k === "r") {
      if (memory.active()) memory.exit(); else { const d = memory.nearDong(mode === "walk" ? player.state.pos : camera.position); if (d) memory.enter(d); else hud.toast("가까운 Station 이 없습니다 — 동 가까이 가서 R"); }
      return;
    }
    if (mode === "walk" && k === "x" && life?.nearVendor) { const v = life.nearVendor(camera.position, 3.6); if (v) { const it = life.buy(v); sound.play("coins", 0.5); hud.toast(`샀어요 — ${it[0]} (${it[1]}원)`); space?.addBuy?.(it[0]); } return; }
    if (mode === "walk" && k === "e" && boats.riding()) { const p = boats.endRide(); if (p) player.placeAt(p.x, p.z, null, p.yaw); hud.toast("어선에서 내렸어요"); return; }
    if (mode === "walk" && k === "e" && !elev.riding() && !nearUnit() && !elev.near(player.state.pos)) { const bt = boats.nearBoat(player.state.pos, 8); if (bt) { boats.startRide(bt); player.state.yaw = -boats.heading() - Math.PI / 2; player.state.pitch = -0.13; hud.toast("어선 타기 — 만을 한 바퀴 돕니다 · 마우스로 둘러보기 · E 내리기"); return; } }
    if (mode === "walk") { if (k === "e" && !elev.riding()) { const u = nearUnit(); if (u) { boardUnit(u); setMode("ride"); } else { const ev = elev.near(player.state.pos); if (ev) { elev.startRide(ev, camera); hud.toast(ev.up ? "엘리베이터 — 브릿지 위로" : "엘리베이터 — 땅으로"); } } } return; }
    if (mode === "ride") {
      const inP = ride.view === 3 && ride.unit?.main && plat.ready();
      if (inP && k === "e") { if (plat.atTop()) { if (tour.state.phase === "travel") hud.toast("움직이는 중에는 내릴 수 없어요 — 멈추면 E"); else setMode("walk"); } else if (plat.nearLift()) { plat.ride(); hud.toast("승강기 — 브릿지 높이로 올라갑니다", 2400); } else hud.toast("승강기 문 앞에서 E — 브릿지로 올라가 내립니다", 2600); return; }
      if (inP && k === "q" && plat.atTop()) { plat.ride(); return; }
      if (inP && /^arrow/.test(k)) return;
      if (k === "e") { setMode("walk"); return; }
      if (k === "c") { ride.view = (ride.view + 1) % RIDE_VIEWS.length; plat.walk.on = ride.view === 3 && !!ride.unit?.main; if (ride.view === 3) { ride.yaw = 0.42; ride.pitch = -0.1; } else if (ride.view === 0) { ride.yaw = 0; ride.pitch = -0.08; } hud.toast(`시점: ${RIDE_VIEWS[ride.view]}`); if (ride.view === 1 && document.pointerLockElement) document.exitPointerLock(); return; }
      if ((e.key === " " || e.key === "ArrowRight") && ride.unit?.main) { tour.next(); e.preventDefault(); }
      return;
    }
    if (mode === "tour" && tour.state.phase === "outro") {
      if (e.key === "Enter" && tour.state.thanks) { if (nation.state.on) nation.stop(); else nation.start(); e.preventDefault(); return; }
      if (nation.state.on && (e.key === "Escape" || [" ", "ArrowRight", "PageDown"].includes(e.key))) { e.preventDefault(); if (e.key === "Escape") nation.stop(); return; }
    }
    if (mode === "tour") {
      if (e.key === " " || e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault();
        if (tour.state.phase === "travel" && performance.now() - flySkip > 2200) { flySkip = performance.now(); hud.toast("이동 중입니다. 한 번 더 누르면 건너뜁니다", 2000); } else { flySkip = -1e9; tour.next(); } }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") tour.prev();
      else if (k === "p") hud.toast(tour.togglePause() ? "멈춤" : "계속");
      else if (/^[0-9]$/.test(e.key)) tour.jump(e.key === "0" ? 9 : +e.key - 1);
    }
  });

  function applyQuality() {
    const qq = QUALITY[quality];
    env.sun.shadow.mapSize.set(qq.shadow, qq.shadow); env.sun.shadow.map?.dispose(); env.sun.shadow.map = null;
    post.opts.bloom = qq.bloom; post.opts.ao = qq.ao; water.refl.on = qq.refl !== false;
    msaaFor(lastPx);
  }
  // 화소가 많으면: MSAA 끔 (TAA 가 가장자리를 맡음 — 3MP 넘으면 −1.2ms) · 입체 구름 걸음 수 줄임 (화소당 비용이 가장 큰 것 — 5MP 에서 3ms)
  var lastPx;                                   // (applyQuality 가 이 줄보다 먼저 한 번 불림 — var)
  function msaaFor(px) { const want = post.opts.taa && (px || 0) > 3.0e6 ? 0 : QUALITY[quality].samples; if (post.sceneRT.samples !== want) { post.sceneRT.samples = want; post.sceneRT.dispose(); } }
  resizeHook = (px) => { lastPx = px; msaaFor(px); env.state.cloudRes = (window.__MOBILE ? 0.5 : 1) * THREE.MathUtils.clamp(Math.sqrt(2.1e6 / Math.max(1, px)), 0.62, 1); };
  resizeHook(post.size()[0] * post.size()[1]);
  settings = createSettings({ water, env, post, rain, hud, quality: () => quality, setQuality: (q) => { quality = q; scale = window.__MOBILE ? M_START[q] : QUALITY[q].maxScale; applyQuality(); resize(); },
    boats, motes, renderer, camera, setScale: () => { scale = capOf(); resize(); },
    live: () => { const s = fps.summary().all, sz = renderer.getDrawingBufferSize(new THREE.Vector2()); return { fps: Math.round(1000 / Math.max(1, s.avg_ms)), ms: s.avg_ms, low: s.low1_fps, cpu: cpuMs, w: sz.x, h: sz.y, scale, gpu: fps.summary().gpu || "" }; } });
  let slow = 0, steady = 0, lastCheck = performance.now();
  const capOf = () => Math.min(QUALITY[quality].maxScale, pxCap()) * (settings?.state?.rscale ?? 1);         // 렌더 배율 (설정 창) × min(품질의 최대 배율, 화소 예산)
  const mAdapt = window.__MOBILE ? window.__mAdaptMake({ get: () => ({ scale, max: capOf(), quality, cpu: cpuMs }), set: (s) => { scale = s; resize(); }, down: () => { quality = quality === "high" ? "mid" : "low"; scale = Math.min(scale, M_START[quality]); applyQuality(); resize(); window.__mqDown?.(quality); } }) : null;
  function adapt(now) {
    if (mAdapt) { mAdapt(now); return; }
    if (now - lastCheck < 1000) return;
    lastCheck = now;
    const max = capOf();
    if (scale > max + 1e-3) { scale = max; resize(); return; }
    // GPU 시간(타이머 쿼리)이 있으면 그것으로 — 프레임 간격은 모니터 주사율에 맞춰 뛰어(100Hz: 10 · 20ms) 배율이 오르내리며 출렁였음. 60fps 를 못 지킬 때만 줄임.
    const g = gpuT.ms(), ms = g > 0 ? g + 2.5 : fps.recentAvg(60);
    if (ms > 18.5) { slow++; steady = 0; } else if (ms < 15.5) { slow = 0; steady++; } else { slow = 0; steady = 0; }
    if (slow >= 2 && scale > 0.55) { scale = Math.max(0.55, scale * 0.88); slow = 0; resize(); }
    else if (steady >= 10 && scale < max - 1e-3) { scale = Math.min(max, scale * 1.06); steady = 0; resize(); }
  }
  let rec = null;
  function toggleRecord() {
    if (rec) { rec.stop(); return; }
    const stream = renderer.domElement.captureStream(60);
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 24e6 }); const chunks = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => { rec = null; const res = await fetch("/api/record", { method: "POST", headers: { "Content-Type": "video/webm" }, body: new Blob(chunks, { type: "video/webm" }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
      hud.toast(res.ok ? `녹화 저장: ${res.path}` : `녹화 저장 실패: ${res.error}`, 5000); };
    r.start(1000); rec = r; hud.toast("● 녹화 중 (R 로 멈춤)", 2500);
  }
  async function savePerf(tag) {
    const sum = { tag, mode, ...fps.summary(), stops: stops.length, path_m: +path.L.toFixed(0), time: env.state.preset };
    const r = await fetch("/api/perf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sum) }).then((x) => x.json()).catch(() => ({}));
    window.__perf = { ...sum, saved: r.path }; return window.__perf;
  }
  function showReport() {
    const el = document.getElementById("report"), s = fps.summary();
    if (el.classList.toggle("on")) {
      const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`, a = s.all || {};
      el.innerHTML = `<h3>FPS 기록 (${s.seconds}초)</h3><table>${row("평균", `${a.avg_fps} fps · ${a.avg_ms} ms`)}${row("1% 낮음", `${a.low1_fps} fps`)}
        ${row("가장 긴 프레임", `${a.max_ms} ms`)}${row("25ms 넘은 프레임", `${a.over25} / ${a.frames}`)}${row("해상도", `${s.w}×${s.h} (×${s.scale.toFixed(2)})`)}${row("GPU", s.gpu)}</table>
        <div class="note">${Object.entries(s.phases).map(([k, v]) => `${k}: ${v.avg_fps} fps (1% ${v.low1_fps})`).join(" · ")} — L 로 닫기</div>`;
    }
  }

  // ── 매 프레임 ──
  let last = performance.now(), t = 0, reported = false, promptOn = false, nearDong = null, miniT = 0;
  let wasUnder = false, dropsT = 0, wasSwim = false;
  const promptEl = document.getElementById("prompt"), fwd = new THREE.Vector3();
  const _F = new THREE.Vector3(), _sd = new THREE.Vector3(), _cp = new THREE.Vector3();
  // 이야기의 실시간 카드: 본선 주거동을 바다 쪽 구간(G동 앞)에 놓고 천천히 달리게, 카메라는 바다 쪽 옆 · 데크보다 조금 아래에서 따라감
  //   (주거동은 레일 아래로 매달려 있음 — 아래 주거층 −8.4 ~ −4.2m. 하늘 · 바다를 배경으로 보이게)
  const liveRun = { s: 0, side: 1 };
  applyBW();                                                                      // 흑백 단추의 지난 상태 (liveRun 이 생긴 뒤에)
  function storyLiveStart() {
    const sg = stops.find((x) => x.dong === "G")?.s ?? path.L * 0.55;
    let best = null;
    for (let s = Math.max(20, sg - 260); s < Math.min(path.L - 40, sg + 40); s += 10) {           // 옆 20m 가 바다인 곳
      const P = path.at(s), F = path.dir(s);
      const sun = env.state.sunDir;
      for (const sd of [1, -1]) {                                                                // 낮은 땅(바다) + 햇빛 드는 쪽
        const g = field.at(P.x - F.z * 22 * sd, P.z + F.x * 22 * sd) ?? SEA - 5;
        const lit = (-F.z * sd) * sun.x + (F.x * sd) * sun.z;
        const sc = -Math.max(g, SEA) + 40 * lit; if (!best || sc > best.sc) best = { sc, s, sd };
      }
    }
    liveRun.s = Math.max(20, (best?.s ?? sg) - 50); liveRun.side = best?.sd ?? 1;
  }
  // 이야기 실시간 장면 (2026-12-06 사용자: 플랫폼이 코어로 브릿지에 올라서는 것 → 브릿지 단면 → 시장 → 도킹 브릿지로 Station) — 발표.json 카드의 scene: core | section | market | dock (없으면 달리는 장면)
  //   단면 = 카메라 근평면으로 자름 (자르는 면을 쓰면 모든 재질 셰이더가 다시 만들어짐). 끝나면 liveRestore 가 근평면 · 화각을 되돌림.
  const liveCam0 = { near: camera.near, fov: camera.fov, set: false };
  function liveRestore() { sysScene.stop(); liveLabels(null); liveArrows(null); post.opts.toon = 0; if (!liveCam0.set) return; liveCam0.set = false; camera.near = liveCam0.near; camera.fov = liveCam0.fov; camera.updateProjectionMatrix(); }
  function liveOptics(fov, near) { if (!liveCam0.set) { liveCam0.near = camera.near; liveCam0.fov = camera.fov; liveCam0.set = true; } if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); } }
  let liveSpot = null;
  function liveSpotFind() {                                                    // 곧은 구간의 시장 칸 옆 (플랫폼이 서는 자리) · 도킹이 닿는 멈춤
    if (liveSpot) return liveSpot;
    const b = (man.bridges || []).find((x) => x.id === (text.route?.bridge || "L8")) || (man.bridges || [])[0], SHOP = { fish: 1, chojang: 1, drygoods: 1, store: 1, shop: 1, cafe: 1, eatery: 1, stall: 1, duplex: 1 };
    let best = null;
    for (const sp of b?.spaces || []) { if (!SHOP[sp.t] || !sp.poly?.length) continue; let cx = 0, cz = 0; for (const q of sp.poly) { cx += q[0]; cz -= q[1]; } cx /= sp.poly.length; cz /= sp.poly.length;
      let bs = 0, bd = 1e9; for (let q = 120; q < path.L - 120; q += 4) { const P = path.at(q), d = Math.hypot(P.x - cx, P.z - cz); if (d < bd) { bd = d; bs = q; } }
      if (bd > 13) continue; const F0 = path.dir(bs - 24), F1 = path.dir(bs + 24), P = path.at(bs), F = path.dir(bs), bend = 1 - (F0.x * F1.x + F0.z * F1.z), slope = Math.abs(path.at(bs + 12).y - path.at(bs - 12).y);
      const side = Math.sign((cx - P.x) * -F.z + (cz - P.z) * F.x) || 1, far = stops.reduce((m, st) => Math.min(m, Math.abs((st.s ?? 0) - bs)), 1e9);
      const sc = bend * 400 + slope * 2 - Math.min(60, far) * 0.02; if (!best || sc < best.sc) best = { sc, s: bs, side }; }
    let dock = null; for (const d of ["D", "H", "F", "A", "I", "E"]) { const st = stops.find((x) => x.dong === d), c = man.dongs?.[d]?.center; if (st && c) { dock = { s: st.s, cx: c[0], cz: -c[1] }; break; } }
    return (liveSpot = { s: best?.s ?? path.L * 0.4, side: best?.side ?? 1, dock });
  }
  // 설명 애니메이션을 세계 안에서 (2026-12-07 — sysscene.js): 발표.json 카드 scene: "system"
  const sysScene = createSystemScene({ scene, camera, renderer, path, field, hm: hmAll, SEA, man, units, life: () => life, elev, env, U, post, sound, routeId: text.route?.bridge || "L8", fallback: () => liveSpotFind(), log });
  const _cq = new THREE.Vector3(), _lp = new THREE.Vector3(); let liveLab = null;
  function liveLabels(list, alpha = 1) {                                       // 실시간 장면 위 이름표 (세계 점 → 화면) — 빨간 점 + 가는 줄 + 글
    if (!list) { if (liveLab) liveLab.style.display = "none"; return; }
    if (!liveLab) { liveLab = document.createElement("div"); liveLab.style.cssText = "position:fixed;inset:0;z-index:61;pointer-events:none;font:600 clamp(13px,1.05vw,18px)/1.2 'Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#c8202f"; document.body.append(liveLab); }
    liveLab.style.display = ""; liveLab.style.opacity = alpha; camera.updateMatrixWorld();
    while (liveLab.children.length < list.length) { const d = document.createElement("div"); d.style.cssText = "position:absolute;white-space:nowrap;display:flex;align-items:center;gap:8px"; d.innerHTML = '<i style="width:7px;height:7px;border-radius:50%;background:#c8202f;flex:none"></i><i style="width:5vw;height:1px;background:#c8202f;flex:none"></i><span style="background:rgba(248,248,247,.9);padding:3px 8px"></span>'; liveLab.append(d); }
    list.forEach((q, i) => { const d = liveLab.children[i]; _lp.set(q[0], q[1], q[2]).project(camera); const x = (_lp.x * 0.5 + 0.5) * innerWidth, y = (-_lp.y * 0.5 + 0.5) * innerHeight;
      d.lastChild.textContent = q[3]; d.style.flexDirection = q[4] < 0 ? "row-reverse" : "row"; d.style.top = (y - 12) + "px"; if (q[4] < 0) { d.style.left = ""; d.style.right = (innerWidth - x - 3.5) + "px"; } else { d.style.right = ""; d.style.left = (x - 3.5) + "px"; } });
    for (let i = list.length; i < liveLab.children.length; i++) liveLab.children[i].style.display = "none";
  }
  let liveArr = null;
  function liveArrows(list) {                                                   // 움직이는 화살표 (세계 꺾은선 → 화면, k 만큼 그려짐 + 흐르는 점선) — [{ pts: [[x, y, z]…], k, a }]
    if (!list) { if (liveArr) liveArr.style.display = "none"; return; }
    if (!liveArr) { liveArr = document.createElementNS("http://www.w3.org/2000/svg", "svg"); liveArr.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:61;pointer-events:none"; document.body.append(liveArr); }
    liveArr.style.display = ""; camera.updateMatrixWorld(); let html = "";
    for (const A of list) { if (!(A.k > 0.001)) continue; const sp2 = [];
      for (const q of A.pts) { _lp.set(q[0], q[1], q[2]).applyMatrix4(camera.matrixWorldInverse); if (_lp.z > -0.6) break; _lp.applyMatrix4(camera.projectionMatrix); sp2.push([(_lp.x * 0.5 + 0.5) * innerWidth, (-_lp.y * 0.5 + 0.5) * innerHeight]); }
      if (sp2.length < 2) continue; let tot = 0; const seg = []; for (let i = 1; i < sp2.length; i++) { const l = Math.hypot(sp2[i][0] - sp2[i - 1][0], sp2[i][1] - sp2[i - 1][1]); seg.push(l); tot += l; }
      let rem = tot * Math.min(1, A.k); const out = [sp2[0]]; let dx = 1, dy = 0;
      for (let i = 0; i < seg.length && rem > 0; i++) { const f = Math.min(1, rem / (seg[i] || 1)); const x = sp2[i][0] + (sp2[i + 1][0] - sp2[i][0]) * f, y = sp2[i][1] + (sp2[i + 1][1] - sp2[i][1]) * f; out.push([x, y]); dx = (sp2[i + 1][0] - sp2[i][0]) / (seg[i] || 1); dy = (sp2[i + 1][1] - sp2[i][1]) / (seg[i] || 1); rem -= seg[i]; }
      const d = out.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(""), T = out[out.length - 1], w = A.w || 5, hs = w * 3.2, op = A.a ?? 1;
      const head = `${(T[0] + dx * hs).toFixed(1)},${(T[1] + dy * hs).toFixed(1)} ${(T[0] - dy * hs * 0.62).toFixed(1)},${(T[1] + dx * hs * 0.62).toFixed(1)} ${(T[0] + dy * hs * 0.62).toFixed(1)},${(T[1] - dx * hs * 0.62).toFixed(1)}`;
      html += `<g opacity="${op.toFixed(2)}"><path d="${d}" fill="none" stroke="#fff" stroke-width="${w + 5}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#c8202f" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${w * 2.6} ${w * 1.9}" stroke-dashoffset="${(-t * 46).toFixed(1)}"/><polygon points="${head}" fill="#c8202f" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></g>`; }
    liveArr.innerHTML = html;
  }
  function storySceneCamera(dt) {
    if (liveRun.scene === "system") { liveLabels(null); liveArrows(null); liveRun.t += dt; sysScene.step(dt); return; }
    const h = units[0].h, L = liveRun, sp = liveSpotFind(), first = L.t === 0; L.t += dt;
    const s0 = L.scene === "dock" && sp.dock ? sp.dock.s : sp.s, P = path.at(s0), F = path.dir(s0);
    h.position.copy(P); h.rotation.set(0, Math.atan2(-F.z, F.x), 0);
    _F.set(F.x, 0, F.z).normalize(); _sd.set(-_F.z, 0, _F.x).multiplyScalar(sp.side);                // _sd = 시장 쪽
    const walk = P.y + 1.5; let lx, ly, lz, fov = 50, near = 0.5;
    const sm = (a, b) => { const k = Math.max(0, Math.min(1, (L.t - a) / (b - a))); return k * k * (3 - 2 * k); };
    liveLabels(null); let arrows = null;
    if (L.scene === "platform") {                                                                   // 영상: ① 레일에 매달려 달려옴 (옆 · 상판 아래에서) → ② 멈춤 · 위에서 코어 머리칸 → ③ 보행로 눈높이에서 발판
      const k0 = Math.min(1, L.t / 7.5), run = 1 - Math.pow(1 - k0, 3), su = Math.max(10, s0 - 75 * (1 - run));
      const Q = path.at(su), G = path.dir(su); h.position.copy(Q); h.rotation.set(0, Math.atan2(-G.z, G.x), 0);
      const a = 0.3 * Math.sin(L.t * 0.12), k1 = sm(7.5, 12), k2 = sm(14.5, 19);
      _cp.copy(Q).addScaledVector(_sd, -27).addScaledVector(_F, 9); _cp.y = Q.y - 2.5; let tx = Q.x, ty = Q.y - 4.2, tz = Q.z, f = 42;
      _cq.copy(P).addScaledVector(_sd, -15 * Math.cos(a)).addScaledVector(_F, 15 * Math.sin(a) + 3); _cq.y = walk + 7.5; _cp.lerp(_cq, k1); ty += (walk + 1.2 - ty) * k1; f += 4 * k1;
      _cq.copy(P).addScaledVector(_F, 9.5).addScaledVector(_sd, -4.4); _cq.y = walk + 1.62; _cp.lerp(_cq, k2); ty += (walk + 1.3 - ty) * k2; f += 14 * k2;
      { const Fx = _F.x, Fz = _F.z, sx = _sd.x, sz = _sd.z;                                             // 화살표: ① 가는 방향 ② 플랫폼 → 코어로 올라 → 발판 → 보행로
        arrows = [{ pts: [[Q.x + Fx * 8, Q.y - 6.3, Q.z + Fz * 8], [Q.x + Fx * 24, Q.y - 6.3, Q.z + Fz * 24]], k: sm(0.8, 2.6), a: 1 - sm(6, 7.5) },
          { pts: [[P.x, P.y - 6.2, P.z], [P.x, walk + 0.25, P.z], [P.x + Fx * 2.7, walk + 0.25, P.z + Fz * 2.7], [P.x + Fx * 2.7 - sx * 4.4, walk + 0.25, P.z + Fz * 2.7 - sz * 4.4], [P.x + Fx * 6.5 - sx * 4.4, walk + 0.25, P.z + Fz * 6.5 - sz * 4.4]], k: sm(9.5, 13.5) * 0.42 + sm(13.5, 15) * 0.58, a: L.t > 9.5 ? 1 - k2 : 0 },
          { pts: [[P.x + Fx * 2.9, walk + 0.2, P.z + Fz * 2.9], [P.x + Fx * 2.9 - sx * 4.4, walk + 0.2, P.z + Fz * 2.9 - sz * 4.4]], k: sm(18.5, 21.5), a: k2 }]; }
      tx += (P.x - tx) * Math.max(k1, k2); tz += (P.z - tz) * Math.max(k1, k2); lx = tx; ly = ty; lz = tz; fov = f; }
    else if (L.scene === "section") {                                                               // 영상: ① 비스듬히 밖에서 → ② 축 위 정면으로 → ③ 근평면이 밀고 들어가 자름 → ④ 플랫폼이 아래 층으로 들어옴 + 이름표
      const k1 = sm(4, 9), k2 = sm(9, 13.5), D = 58 - 5 * sm(13, 24);
      const k3 = sm(11, 18), su = Math.max(10, s0 - 85 * (1 - k3)), Q = path.at(su), G = path.dir(su); h.position.copy(Q); h.rotation.set(0, Math.atan2(-G.z, G.x), 0);
      _cp.copy(P).addScaledVector(_F, 44).addScaledVector(_sd, -34); _cp.y = P.y + 9;
      _cq.copy(P).addScaledVector(_F, D); _cq.y = P.y - 7.5; _cp.lerp(_cq, k1);
      lx = P.x; ly = P.y + 0.6 - 8.1 * k1; lz = P.z; fov = 36 - 6 * k1; near = 0.5 + (D - 9 - 0.5) * k2;
      arrows = [{ pts: [[P.x + _F.x * 9, P.y - 4.4, P.z + _F.z * 9], [P.x + _F.x * 9, walk + 0.4, P.z + _F.z * 9]], k: sm(19, 22.5), a: L.t > 19 ? 1 : 0 }];
      if (L.t > 14) liveLabels([[P.x + _F.x * 9 + _sd.x * 6.5, walk + 2.6, P.z + _F.z * 9 + _sd.z * 6.5, "위 · 보행로와 시장", 1], [P.x + _F.x * 9 - _sd.x * 3.2, P.y - 6.2, P.z + _F.z * 9 - _sd.z * 3.2, "아래 · 플랫폼", -1], [P.x + _F.x * 9 - _sd.x * 2.1, P.y + 0.45, P.z + _F.z * 9 - _sd.z * 2.1, "레일", -1]], Math.min(1, (L.t - 14) / 1.2)); }
    else if (L.scene === "core") { const a = 0.55 * Math.sin(L.t * 0.16 - 0.6);                           // 시장 반대쪽 위에서 코어 머리칸 · 건넘 발판을 봄
      _cp.copy(P).addScaledVector(_sd, -15 * Math.cos(a)).addScaledVector(_F, 15 * Math.sin(a) + 3); _cp.y = walk + 7.5; lx = P.x; ly = walk + 1.2; lz = P.z; fov = 46; }
    else if (L.scene === "section") { const D = 58 - Math.min(6, L.t * 0.35);                         // 브릿지 축 위에서 정면으로 · 플랫폼 9m 앞에서 자른 단면
      _cp.copy(P).addScaledVector(_F, D); _cp.y = P.y + 0.6; lx = P.x; ly = P.y + 0.6; lz = P.z; fov = 25; near = D - 9; }
    else if (L.scene === "market") { const u = -13 + Math.min(34, L.t * 1.15);                         // 보행로 눈높이로 시장 앞을 걸어감
      _cp.copy(P).addScaledVector(_F, u).addScaledVector(_sd, 3.2); _cp.y = path.at(Math.max(0, Math.min(path.L, s0 + u))).y + 1.5 + 1.62;
      lx = _cp.x + _F.x * 10 + _sd.x * 3.4; ly = _cp.y - 0.2; lz = _cp.z + _F.z * 10 + _sd.z * 3.4; fov = 66; }
    else { const d = sp.dock, nx = d ? P.x - d.cx : _sd.x, nz = d ? P.z - d.cz : _sd.z, nl = Math.hypot(nx, nz) || 1, a = 0.35 * Math.sin(L.t * 0.13);   // 브릿지 너머에서 도킹 브릿지와 Station 을 봄
      const ux = nx / nl, uz = nz / nl, tx = -uz, tz = ux; _cp.set(P.x + ux * 30 * Math.cos(a) + tx * 30 * Math.sin(a), P.y + 21, P.z + uz * 30 * Math.cos(a) + tz * 30 * Math.sin(a));
      lx = d ? (P.x + d.cx) / 2 : P.x; ly = P.y - 4; lz = d ? (P.z + d.cz) / 2 : P.z; fov = 50; }
    liveOptics(fov, near);
    if (first || camera.position.distanceTo(_cp) > 40) camera.position.copy(_cp); else camera.position.lerp(_cp, Math.min(1, dt * 3));
    camera.lookAt(lx, ly, lz); liveArrows(arrows);
  }
  function storyCamera(dt) {
    if (liveRun.scene && liveRun.scene !== "run" && !liveRun.film) return storySceneCamera(dt);
    liveRestore();
    const h = units[0].h;
    liveRun.s = Math.min(path.L - 10, liveRun.s + 7 * dt);
    const P = path.at(liveRun.s), F = path.dir(liveRun.s);
    h.position.copy(P); h.rotation.set(0, Math.atan2(-F.z, F.x), 0);
    _F.set(F.x, 0, F.z).normalize(); _sd.set(-_F.z, 0, _F.x).multiplyScalar(liveRun.side);
    const wide = liveRun.film;
    _cp.copy(P).addScaledVector(_F, wide ? 30 : 16).addScaledVector(_sd, wide ? 56 : 24);
    _cp.y = Math.max(P.y + (wide ? 5.5 : -2.5), (field.at(_cp.x, _cp.z) ?? -1e9) + 2.5, SEA + 2.5);
    if (camera.position.distanceTo(_cp) > 60) camera.position.copy(_cp); else camera.position.lerp(_cp, Math.min(1, dt * 2.5));
    camera.lookAt(P.x - _F.x * 2, P.y - 4.2, P.z - _F.z * 2);
  }
  let outKey = false;
  // 지금 화면을 찍어 그 위에서 사라지게 (카메라가 지나갈 수 없는 두 자리 사이 — A동 정면 ↔ 열린 층)
  let snapCv = null; const crossSnap = () => { const c = renderer.domElement, k = Math.min(1, 1920 / c.width); if (!snapCv) { snapCv = document.createElement("canvas"); snapCv.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:3;pointer-events:none"; c.after(snapCv); } snapCv.width = Math.round(c.width * k); snapCv.height = Math.round(c.height * k); snapCv.getContext("2d").drawImage(c, 0, 0, snapCv.width, snapCv.height); snapCv.style.transition = "none"; snapCv.style.opacity = 1; void snapCv.offsetWidth; snapCv.style.transition = "opacity .8s ease"; snapCv.style.opacity = 0; };
  function tick(now, dtFixed) {
    const dt = dtFixed ?? Math.min(0.1, (now - last) / 1000); last = now; t += dt;
    U.uTime.value = t; env.U.uCloudJit.value = post.opts.taa ? 1 : 0;   // 구름 걸음 흔들기는 TAA 가 고를 때만
    if (mode === "story" && !storyLive) return;                               // 종이 카드가 덮고 있을 때는 그리지 않음
    startLook.step(dt); if (storyLive && mode === "start" && post.opts.sketch > 0) post.opts.sketchDraw = drawT0 ? Math.min(1, (performance.now() - drawT0) / 3000) : 0;
    if (sketchTween) {                                                        // 목탄 → 색 (이야기 끝)
      const k = Math.min(1, (performance.now() - sketchTween.t0) / sketchTween.ms);
      post.opts.sketch = 1 - (k * k * (3 - 2 * k));
      if (k >= 0.8 && sketchTween.res) { const r = sketchTween.res; sketchTween.res = null; r(); }      // 색이 거의 다 든 때부터 카메라가 움직이기 시작 (멈춰 기다리는 시간 없이)
      if (k >= 1) { sketchTween = null; post.opts.sketch = 0; }
    }
    { const en = mode === "tour" && tour.state.phase === "outro" && !!tour.state.thanks; if (en !== outKey) { outKey = en; document.getElementById("keys").innerHTML = en ? ["<kbd>Enter</kbd> 브릿지가 전국으로", "<kbd>←</kbd> 이전", "<kbd>1</kbd>–<kbd>9</kbd> 동으로", "<kbd>M</kbd> 메뉴"].join(" · ") : (KEYS[mode] || []).join(" · "); } }
    if (nation.update(dt)) return;                                          // 브릿지가 전국으로 (마지막 화면에서 Enter) — 세계는 안 그림
    if (split.update(dt)) { sound.duck(0.18); return; }                                             // 내부 영상이 화면을 다 덮었으면 세계는 안 그림
    if (!CAPTURE && mode !== "story") fps.frame(now, mode === "tour" ? tour.state.phase : mode);
    // 본선 주거동 = 여정 (투어 · 따라가는 시점은 카메라도), 나머지 = 왕복
    interiorStep(dt);
    plat.sky(); platType(); expr.update(dt); if (!(mode === "tour" && tour.state.phase === "travel")) flyFx(-1, 0, null); if (mode === "ride" && ride.view === 3 && ride.unit?.main && plat.ready()) { if (!plat.walk.on) plat.start(); plat.step(dt); } document.body.classList.toggle("inplat", mode === "exp" || (mode === "ride" && ride.view === 3 && !(tour.state.phase === "hold" && tour.state.t < 7)));
    phEdit.update(dt);                                                        // 실사 사진 각도 잡기 (단추 보이기 · 잡는 중이면 카메라를 손으로)
    if (phEdit.active()) { /* 투어는 멈춤 */ }
    else if (mode === "tour" || (mode === "ride" && ride.unit?.main && ride.view === 1)) { tour.update(dt); if (mode === "tour") tourViewCam(); fCutApply(); }
    else { const cp = camera.position.clone(), cq = camera.quaternion.clone(); tour.update(dt); camera.position.copy(cp); camera.quaternion.copy(cq); }
    if (fCut.on && mode !== "tour") { fCut.want = false; fCut.flip = true; fCutApply(); }
    resident.update(dt); plateCross.update(dt);
    gGlow?.update();
    hud.more(mode === "walk" || mode === "ride" || (mode === "tour" && (tour.state.phase !== "hold" || !stops[tour.state.stop]?.photo || tour.state.photoOut)));
    document.body.classList.toggle("indong", mode === "walk" && !!dongIn?.isNear?.());   // 건물 안을 걸을 때는 동 설명 카드를 숨김 (왼쪽 자세한 글 띠가 화면을 가렸음 — 2026-12-10, 실 이름은 왼쪽 아래 안내)
    dockWalk.update(mode === "tour" && tour.state.phase === "hold" ? stops[tour.state.stop]?.dong || null : null);
    for (const o of units) if (o.p) {
      if (o.over) { const v = mode === "tour" && tour.state.phase === "outro"; if (o.h.visible !== v) o.h.visible = v; if (!v) continue; }       // 본선 위 것은 마지막 오버뷰에서만 (이동 중 우리 플랫폼과 겹치지 않게)
      o.s += o.v * o.dir * dt; if (o.s > o.p.L - 10) o.dir = -1; if (o.s < 10) o.dir = 1;
      const P = o.p.at(o.s), F = o.p.dir(o.s); o.h.position.copy(P); o.h.rotation.set(0, Math.atan2(-F.z, F.x), 0);
    }
    dongIn.update(dt); crowdSim.update(dt);                                                        // 눈 적응 = 동 안에 들어갔을 때 (밖에서 맞춘 밝기 기준으로 밝게만 · 밤에는 덜)
    { const want = (mode === "walk" && dongIn.isNear()) || (interior.on && interior.k > 0.4) ? 1 : 0; post.opts.ae = (post.opts.ae || 0) + (want - (post.opts.ae || 0)) * Math.min(1, dt * 1.2); if (post.opts.ae < 0.002) post.opts.ae = 0; post.opts.aeMax = 1 + 2 * (1 - (U.uNight.value || 0) * 0.8); post.opts.aeMin = 0.72; }
    post.opts.aeOut = 0.9 * THREE.MathUtils.smoothstep(env.state.sunDir.y, 0.06, 0.2) * (1 - Math.min(1, U.uNight.value || 0)) * (post.opts.aeOutK ?? 1);
    if (!interior.on) { post.opts.ssr = 0.25 * (post.opts.ae || 0); post.opts.aoIn = post.opts.ae || 0; } else post.opts.aoIn = 0;   // (실 반사 구가 반사를 맡아 화면 공간 반사는 약하게 · 그늘은 짧고 진하게 — 모서리 · 가구 밑)                                     // 동 안: 바닥 화면 공간 반사 · 빛 튐(SSGI) — 주거동 실내 시점(interiorStep)과 같은 방식
    post.opts.giIn = 0.45 * (post.opts.ae || 0); post.opts.awb = 0.6 * (post.opts.ae || 0) * (post.opts.awbK ?? 1) * (1 - 0.55 * (U.uNight.value || 0));   // (밤은 등 빛의 따뜻함을 조금 남김)   // (동 안: 사진기 자동 화이트 밸런스처럼 빛깔을 회색 쪽으로 — 세피아 · 주황으로 뜨던 실내)
    elev.update(dt, t); seaFun.update(t, dt, camera); vilDet?.userData.update(camera, t); shrubs?.userData.update(camera, t); memory.update(dt, t, mode === "walk" ? player.state.pos : mode === "tour" ? null : camera.position);   // (투어는 멈춤이 정함 — 카메라가 아직 날아오는 중이라 '멀어짐'으로 꺼지던 것)
    if (tourMem) {
      if (mode !== "tour" || tour.state.phase !== "hold") { memory.exit(); tourMem = false; }
      else if (!memory.active()) tourMem = false;   // (멀리서 건너뛰어 와 기억 장면이 바로 꺼졌으면 설명 글을 되살림)
      else if (memory.active()?.sc.bio && (tourThrow -= dt) < 0) { tourThrow = 0.7 + Math.random() * 0.6; memory.throwNear(); }
    }
    // 소리 상태 (0.25초마다)
    sndT += dt;
    if (sndT > 0.25) {
      sndT = 0;
      const cp = camera.position, g = field.at(cp.x, cp.z);
      const P = player.state, walking = mode === "walk" && !elev.riding();
      const spd = walking ? Math.hypot(P.vel.x, P.vel.z) : 0;
      const foot = walking ? P.pos : cp, gf = field.at(foot.x, foot.z);
      const onGround = walking && P.onGround && !P.fly;
      const surf = !onGround ? null : (gf != null && foot.y > gf + 0.6) ? "rock" : (gf != null && gf < SEA + 1.6) || field.clsAt(foot.x, foot.z)[2] > 127 ? "sand" : field.clsAt(foot.x, foot.z)[0] > 127 || field.clsAt(foot.x, foot.z)[1] > 127 ? "rock" : "grass";
      sndEnv = { coast: coastAt(cp.x, cp.z), shore: g != null && g < SEA + 0.4 && cp.y < SEA + 6 ? 1 : (g != null && g < SEA + 2 ? 0.4 : 0), height: Math.max(0, cp.y - (g ?? SEA)),
        under: cp.y < SEA - 0.08, night: env.state.preset === "night", morning: env.state.preset === "morning", trees: g != null && g > SEA + 4 && field.clsAt(cp.x, cp.z)[0] < 40 ? 0.5 : 0,
        wind: settings?.state?.weather === "storm" ? 1 : (settings?.state?.weather === "rain" || settings?.state?.weather === "overcast") ? 0.6 : 0.15, moving: spd > 0.5, speed: spd, surface: surf, market: 0, fish: false, harbor: 0 };
      if (life) { let best = 1e9, bp = null; for (const p of life.people) { if (p.role !== "vendor" || !p.near) continue; const d = p.root.position.distanceTo(cp); if (d < best) { best = d; bp = p; } }
        if (bp && best < 12) { sndEnv.market = 1 - best / 12; sndEnv.fish = bp.stall === "fish" || bp.stall === "chojang"; } }
      { let best = 1e9; const M = new THREE.Matrix4(); for (const m of boats.meshes) for (let i = 0; i < m.count; i += 1) { m.getMatrixAt(i, M); const dx = M.elements[12] - cp.x, dz = M.elements[14] - cp.z; best = Math.min(best, dx * dx + dz * dz); }
        best = Math.sqrt(best); if (best < 35 && cp.y < SEA + 12) sndEnv.harbor = 1 - best / 35; }
    }
    sound.duck(dongIn.isInside() ? 0.35 : plat.walk.on || (mode === "ride" && ride.view === 2) ? 0.5 : 1); sound.update(dt, sndEnv);
    if (player.state.swim !== wasSwim) { if (player.state.swim) sound.play("splash", 0.5); wasSwim = player.state.swim; }
    if (mode === "walk") space.record(t, player.state.pos, "w"); else if (mode === "ride" || mode === "tour") space.record(t, camera.position, mode[0]);
    if (mode === "walk") {
      if (elev.riding()) elev.rideUpdate(dt, camera, player);
      else if (boats.riding()) { player.state.yaw -= boats.rideStep(dt) || 0; /* 배가 꺾는 만큼 보는 방향도 */ const eye = boats.deckEye(); if (eye) { camera.position.copy(eye); player.state.pos.copy(eye).y -= 1.6; player.state.vel.set(0, 0, 0); camera.rotation.set(player.state.pitch, player.state.yaw, 0, "YXZ"); } }
      else player.update(dt);
    }
    else if (mode === "story") storyCamera(dt);
    else if (mode === "start") placeStartCam(t);
    else if (mode === "ride" && ride.unit) rideCamera();
    else if (mode === "menu") { const a = t * 0.03, P0 = path.at(path.L * 0.18); camera.position.set(P0.x + Math.sin(a) * 520, 260, P0.z + Math.cos(a) * 520); camera.lookAt(P0.x, 10, P0.z); }
    nation.drive(camera);                                                   // 전국 장면의 앞부분: 우리 세계 안에서 연장 브릿지를 따라 남
    if (mode === "walk") {
      const u = elev.riding() ? null : nearUnit(), ev = u || elev.riding() ? null : elev.near(player.state.pos);
      const md = u || ev || dongIn.isInside() ? null : memory.active() ? "on" : memory.nearDong(player.state.pos);
      const sw = player.state.swim && !u && !ev;
      const br = boats.riding(), bt = u || ev || br ? null : boats.nearBoat(player.state.pos, 8);
      const vd = u || ev || sw || br || bt ? null : life?.nearVendor?.(camera.position, 3.6);
      const want = br ? "boat-on" : u ? `u:${u.label}` : ev ? `e:${ev.up}` : bt ? "boat" : sw ? "swim" : vd ? "buy" : md ? `m:${md}` : "";
      if (want !== promptOn) { promptOn = want; promptEl.innerHTML = br ? "어선 타는 중 — 마우스로 둘러보기 · <kbd>E</kbd> 가까운 물가에 내리기" : bt ? "<kbd>E</kbd> 어선 타기 — 만을 한 바퀴" : u ? `<kbd>E</kbd>${u.label} 타기` : ev ? `<kbd>E</kbd> 엘리베이터 — ${ev.up ? "브릿지 위로 올라가기" : "땅으로 내려가기"}` : vd ? "<kbd>X</kbd> 이 가게에서 사기" : sw ? "헤엄치는 중 — <kbd>C</kbd> 잠수 · <kbd>Space</kbd> 떠오르기 · 물가로 가면 다시 걷기"
        : md === "on" ? (memory.active().sc.bio ? "클릭 — 돌 던지기 · <kbd>R</kbd> 돌아오기" : "<kbd>R</kbd> 기억에서 돌아오기") : md ? `<kbd>R</kbd> 기억 장면 — ${(stops.find((x) => x.dong === md) || {}).station || md + "동"}` : ""; promptEl.classList.toggle("on", !!want); }
      let nd = null;
      for (const [d, inf] of Object.entries(dongInfo)) { if (inf.depot) continue; const dd = Math.hypot(inf.center.x - camera.position.x, inf.center.z - camera.position.z); if (dd < inf.radius + 28 && (!nd || dd < nd.dd)) nd = { d, dd }; }
      const sp = nd && !dongIn.isInside() && !expr.state.done ? stops.find((x) => x.dong === nd.d) : null;
      if ((sp?.dong || null) !== nearDong) { nearDong = sp?.dong || null; hud.card(sp || null); }
    } else {
      if (promptOn) { promptOn = false; promptEl.classList.remove("on"); }
      if (nearDong) { nearDong = null; if (mode !== "tour" && !(mode === "ride" && ride.unit?.main)) hud.card(null); }
    }
    window.__lod?.update(dt, camera); if ((terrT += dt) > 0.3) { terrT = 0; terrainLOD(terrain.children, camera); } veg.update(camera); life?.update(dt, t, camera, env.state.p.night ? -1 : env.state.sunDir.y);
    birds.update(dt, camera); rain.update(camera); lightning.update(dt, settings?.state?.weather === "storm" && camera.position.y > SEA); spray.update(camera, settings?.state?.spray ?? 1); motes.update(t, camera, { under: camera.position.y < SEA, rain: settings?.state?.weather === "rain" || settings?.state?.weather === "storm", night: !!env.state.p.night }); boats.update(t); { const nn = env.state.p.night ? 1 : THREE.MathUtils.clamp(1 - env.state.sunDir.y * 6, 0, 1); boats.setNight(nn); signs.setNight(nn); } uwLife.update(dt, t, camera, (x, z) => field.at(x, z));
    post.sun.dir.copy(env.state.sunDir); post.sun.color.copy(U.uSunColor.value);
    { // 비 · 흐림 · 이른 아침: 젖은 길 반사 · 낮게 깔린 안개 (rainyworlds 생각) — 물속 · 주거동 실내 · 이야기 스케치 중에는 끔
      const w = settings?.state?.weather, inside = camera.position.y < SEA || interior.k > 0.5 || dongIn.isInside() || post.opts.sketch > 0.01;
      const wetT = !inside && (w === "rain" || w === "storm") ? 1 : startLook.base ? (startLook.cfg().ssr ?? 0) * startLook.k : 0;
      const mistT = inside ? 0 : w === "storm" ? 1 : w === "rain" ? 0.85 : w === "overcast" ? 0.45 : env.state.preset === "morning" ? 0.5 : 0;
      post.opts.wet += (wetT - post.opts.wet) * Math.min(1, dt * 0.6); post.opts.mist += (mistT - post.opts.mist) * Math.min(1, dt * 0.6);
      if (post.opts.wet < 0.003) post.opts.wet = 0; if (post.opts.mist < 0.003) post.opts.mist = 0;
      post.opts.mistCol.copy(U.uFogColor.value).lerp(U.uSunColor.value, 0.12); }
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const stS = mode === "start" && !!startLook.base, focus = nation.focus() || (stS ? camera.position.clone().addScaledVector(fwd, 30) : mode === "tour" ? tour.focus() : camera.position.clone().addScaledVector(fwd, 45));
    const dist = stS ? 30 : mode === "tour" ? camera.position.distanceTo(focus) : 55;
    env.follow(focus, THREE.MathUtils.clamp(dist * 1.25, 70, 520));
    water.update(t);
    // 물속이면 물 안개 (색 = 해 · 하늘빛을 받은 물 몸 — 맑기에 따라)
    { const uw = camera.position.y < SEA - 0.08; post.opts.under = camera.position.y < SEA - 0.5 ? 1 : 0; post.opts.seaY = SEA;   // 수면 ±0.5m 는 화소마다 (위 · 아래가 나뉨)
      if (wasUnder && !uw) dropsT = 1; wasUnder = uw; dropsT = Math.max(0, dropsT - dt / 3.5); post.opts.drops = Math.max(dropsT, uw || interior.k > 0.5 ? 0 : (post.opts.rainDrops || 0));   // 비 오는 날은 렌즈에 빗방울이 맺혀 있음 (물속 · 주거동 실내는 빼고)
      if (camera.position.y < SEA + 1.5) { const a = water.uniforms.uAbs.value, sc = water.uniforms.uScat.value; post.opts.uwAbs.set(a.x + sc.x, a.y + sc.y, a.z + sc.z).multiplyScalar(1.2);
        const I = env.sun.intensity * Math.max(0.1, env.state.sunDir.y) * Math.exp(-(SEA - camera.position.y) * 0.08);
        post.opts.uwCol.setRGB(sc.x / (a.x + sc.x), sc.y / (a.y + sc.y), sc.z / (a.z + sc.z)).multiplyScalar(0.18 * I + 0.02); } }
    const [pw, ph] = post.size();
    const archOn = ARCH_U.uArchOn.value; ARCH_U.uArchOn.value = 0;            // 물에 비친 모습엔 건축 사진 질감 계산 끔 (반 해상도 · 흔들림이라 안 보임)
    // 장면 행렬은 한 장에 한 번만 (2026-12-03 FPS 점검): 반사 · 본 화면이 저마다 scene.updateMatrixWorld 로 객체 5천 개(뼈 포함)를 두 번 돌았음
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false;
    gpuT.begin();
    water.renderReflection(scene, camera, pw, ph); ARCH_U.uArchOn.value = archOn;
    post.render(scene, camera, t);
    gpuT.end();
    nation.afterRender(); if (tour.state.cutReq) { const q = tour.state.cutReq; tour.state.cutReq = 0; if (q > 0 !== !!tour.state.cutNow) { tour.state.cutNow = q > 0; crossSnap(); } }
    if (fCut.req) { fCut.req = false; fCut.flip = true; crossSnap(); }   // (단면 장면으로 · 에서 겹쳐 넘김)
    if (sysScene.on) sysScene.afterRender();
    scene.matrixWorldAutoUpdate = true;
    if (!CAPTURE && Q.get("dyn") !== "0") adapt(now);
    if ((mode === "walk" || mode === "ride") && now - miniT > 100) { miniT = now; const km = mode === "walk" ? dongIn.keymap?.(camera) : null; if (km) mini.drawPlan(km); else mini.draw(camera, units); }
    if (!reported && mode === "tour" && tour.state.phase === "outro" && tour.state.t > 2) { reported = true; if (!CAPTURE) savePerf(BENCH ? "bench" : "run").then((p) => log("FPS", p)); }
  }
  if (life && Q.get("crowd") !== "0") { try { setLoad(0.985, "사람 · 차 동선"); await frame(); window.__crowdFix = fixCrowd({ scene, life, phys, field, sea: SEA, trees: veg.spotsAll || [], bldTop: (x, z) => bT.at(x, z), log }); life.cars?.setPeds?.(() => life.roadPeds()); } catch (e) { console.warn("[발표] 동선 고치기", e); } }
  // 처음 볼 때 만드는 셰이더 · 모형을 불러오기 화면 동안 (층이 열리는 모형 · 플랫폼 세 가지)
  if (!CAPTURE && Q.get("warm") !== "0") { setLoad(0.99, "마무리"); for (const sp of stops) { try { tour.viewOf(sp); } catch { /* */ } } const got = await withTimeout(Promise.all([dongOpen.load("B"), ...PLATS.map((x) => plat.load(x))]).catch(() => null), 7000);
    // 투어가 멈추는 자리마다 한 장씩 미리 그려 둠 — 그래픽카드가 처음 그릴 때 하는 준비(셰이더 변형 · 자료 올리기)를 여기서 끝냄 (2026-12-09 사용자: 처음 한 바퀴에서 끊김)
    { const M0 = got?.[0], keep = camera.clone(), t0 = performance.now(), [pw, ph] = post.size(), v = new THREE.Vector3(); let n = 0; if (M0) { scene.add(M0.group); M0.K.value = 1; M0.caps.visible = true; }
      const see = async (p, t, fov) => { camera.position.copy(p); camera.fov = fov; camera.near = 0.5; camera.updateProjectionMatrix(); camera.lookAt(t); camera.updateMatrixWorld(); env.follow(v.copy(t), 60); try { water.renderReflection(scene, camera, pw, ph); post.render(scene, camera, 0); } catch { /* */ } n++; await frame(); };
      for (const sp of stops) { if (performance.now() - t0 > 9000) break; const w = tour.viewOf(sp); if (sp.photo?.eye) await see(new THREE.Vector3(...sp.photo.eye), new THREE.Vector3(...sp.photo.target), sp.photo.fov || 50);
        if (w?.T) { const y = THREE.MathUtils.degToRad(w.yaw), q = THREE.MathUtils.degToRad(w.pitch), d = w.dist; await see(new THREE.Vector3(w.T.x + Math.sin(y) * Math.cos(q) * d, w.T.y + Math.sin(q) * d, w.T.z - Math.cos(y) * Math.cos(q) * d), w.T, 42); }
        const h = path.at(sp.s); await see(new THREE.Vector3(h.x + 9, h.y + 2.6, h.z + 9), h, 60); }
      if (M0) { scene.remove(M0.group); M0.K.value = 0; M0.caps.visible = false; } camera.copy(keep); camera.updateProjectionMatrix(); log(`투어 자리 미리 그리기 ${n}장 ${Math.round(performance.now() - t0)}ms`); } }
  const lod = Q.get("lod") === "0" ? null : createLOD({ meshes: [...S.model, ...dongIn.farMeshes()], log }); window.__lod = lod;
  if (!Q.get("dbg")) bT.free();                                                // (?dbg=1 이면 남김 — 점검 도구 walls.mjs)
  if (window.__mCalib && lod) { setLoad(0.995, "이 휴대폰에 맞추는 중"); await frame(); for (let i = 0; i < 60 && !lod.done; i++) { lod.warm(30); await frame(); } lod.update(1, camera); const s = await window.__mCalib({ renderer, post, water, scene, camera, env, path, stops, w: view.clientWidth, h: view.clientHeight, cap: capOf(), quality }); if (s) scale = s; resize(); }
  setLoad(1, ""); loadEl.classList.add("gone");
  // 시작 자리 동(B)과 그 옆 A동의 내부 모형 · 셰이더를 뒤에서 미리 (걸어 들어갈 때 기다리지 않게 — 셰이더는 동끼리 대부분 같이 씀)
  setTimeout(async () => { const sd = text.story?.start?.dong || "B"; for (const d of [sd, sd === "A" ? "B" : "A"]) { if (dongIn.dongs?.includes?.(d)) await dongIn.prewarm(d); } await crowdSim.prep(dongIn.cache?.get?.(sd)); }, 2500);
  const startStop = Q.get("stop");
  tour.start(startStop != null ? +startStop : null);
  const qm = Q.get("mode");
  await storyReady;
  if (story?.active) { setMode("story"); story.worldReady(); }              // 이야기가 끝나면 B동 투시도에서 시작 (SH.toStart)
  else setMode(qm && ["walk", "ride", "tour"].includes(qm) ? qm : BENCH || CAPTURE || startStop != null ? "tour" : "menu");
  if (startStop != null && (qm || "tour") === "tour") tour.jump(+startStop);
  if (Q.get("inside") && !story?.active) { setMode("walk"); dongIn.startFromUrl(); }   // ?inside=A (&e=출입구) — 그 동 출입구 앞에서 걷기
  if (!CAPTURE) renderer.setAnimationLoop((now) => { if (window.__MOBILE) { if (now - (window.__mPrev || 0) < 10) return; window.__mPrev = now; } const c0 = performance.now(); tick(now); cpuMs += (performance.now() - c0 - cpuMs) * 0.08; });
  else { document.getElementById("fps").style.display = "none"; tick(performance.now(), 0); const keep = () => requestAnimationFrame(keep); keep(); }
  window.__p = { startFx: { to: () => SH.toStart(), color: (ms) => SH.colorIn(ms), done: () => SH.done() }, gpuT, expr, split, nation, resident, plateCross, fCut, dongOpen, sys: sysScene, dongIn, crowdSim, vilDet, seaFun, boats, signs, motes, spray, settings: () => settings, rain, life: () => life, elev, memory, space, sound, THREE, scene, camera, renderer, tour, fps, post, env, water, stops, path, man, dongInfo, hmAll, field, player, units, setMode, ride, village, veg, colliders, terrain, phys, birds, story: () => story, startView, SH, ARCH_U, TERR_ORTHO, skirt, roofAt,
    step: (dt) => tick(performance.now(), dt), hud, savePerf, mode: () => mode,
    setScale: (s) => { scale = s; resize(); }, setQuality: (q) => { quality = q; scale = window.__MOBILE ? M_START[q] : QUALITY[q].maxScale; applyQuality(); resize(); } };
}

// 미니맵: 지형 높이(음영) · 도로 · 보도 · 물 · 공간 · 브릿지 · 동 + 나 · 주거동 (북쪽이 위)
function makeMinimap(field, man, R, sea, villageGeo) {
  const cv = document.querySelector("#mini canvas"), ctx = cv.getContext("2d"), N = cv.width;
  const base = document.createElement("canvas"); base.width = base.height = N; const bx = base.getContext("2d");
  const img = bx.createImageData(N, N), W = R.x1 - R.x0, H = R.z1 - R.z0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = R.x0 + (i + 0.5) / N * W, z = R.z0 + (j + 0.5) / N * H;
    const h = field.at(x, z) ?? sea - 5, hx = (field.at(x + 3, z) ?? h) - h, c = field.clsAt(x, z);
    let col;
    if (h < sea) { const dd = Math.min(1, (sea - h) / 12); col = [40 - dd * 20, 92 - dd * 40, 120 - dd * 30]; }
    else if (c[0] > 120) col = [70, 70, 74]; else if (c[1] > 120) col = [150, 148, 140];
    else { const g = 0.75 + Math.max(-0.25, Math.min(0.25, -hx * 0.35)); col = [86 * g + h * 0.4, 112 * g + h * 0.2, 64 * g]; }
    const k = (j * N + i) * 4; img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
  }
  bx.putImageData(img, 0, 0);
  const toPx = (x, z) => [(x - R.x0) / W * N, (z - R.z0) / H * N];
  bx.fillStyle = "rgba(225,220,210,.85)";
  const p = villageGeo.attributes.position;
  for (let t = 0; t < p.count; t += 9) { const [a, b] = toPx(p.getX(t), p.getZ(t)); bx.fillRect(a, b, 1.6, 1.6); }
  bx.lineCap = "round";
  for (const b of man.bridges) if (b.centerline) {
    bx.strokeStyle = b.id === "L8" ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.65)"; bx.lineWidth = b.id === "L8" ? 3 : 2; bx.beginPath();
    b.centerline.forEach((q, i) => { const [a, c] = toPx(q[0], -q[1]); i ? bx.lineTo(a, c) : bx.moveTo(a, c); }); bx.stroke();
  }
  bx.font = "bold 15px Malgun Gothic"; bx.textAlign = "center"; bx.textBaseline = "middle";
  for (const [d, e] of Object.entries(man.dongs)) {
    const [a, c] = toPx(e.center[0], -e.center[1]);
    bx.fillStyle = e.depot ? "#ef6060" : "#f4f1ea"; bx.beginPath(); bx.arc(a, c, 10, 0, Math.PI * 2); bx.fill();
    bx.fillStyle = e.depot ? "#fff" : "#11151b"; bx.fillText(e.depot ? "J" : d, a, c + 1);
  }
  const USE_COL = { 침실: "#e7d6c4", 거실: "#efe0c6", 주방: "#f1d8b7", 욕실: "#cfe2ea", 화장실: "#cfe2ea", 복도: "#dcdcd8", 홀: "#dcdcd8", 계단: "#c9c9c4", 승강기: "#bdbdb8", 상점: "#f2d2b3", 카페: "#efd0b0", 식당: "#efd0b0", 테라스: "#d4e3c7", 창고: "#d3cfc7", 설비: "#c9ccd0" };
  const colOf = (r) => { for (const [k, c] of Object.entries(USE_COL)) if ((r.use || "").includes(k) || (r.name || "").includes(k)) return c; return "#e6e1d6"; };
  return {
    // 동 안: 그 층 평면 (실 · 계단 · 승강기) + 내 자리 · 보는 방향
    drawPlan(k) {
      let [u0, v0, u1, v1] = k.box; { const B = [1e9, 1e9, -1e9, -1e9]; for (const r of k.rooms) for (const q of r.ring || []) { B[0] = Math.min(B[0], q[0]); B[1] = Math.min(B[1], q[1]); B[2] = Math.max(B[2], q[0]); B[3] = Math.max(B[3], q[1]); } if (B[2] > B[0]) { [u0, v0, u1, v1] = B; const m = Math.max(u1 - u0, v1 - v0) * 0.06 + 1; u0 -= m; v0 -= m; u1 += m; v1 += m; } }   // 그 층 실들에 맞춤
      const pad = 18, sc = Math.min((N - pad * 2) / Math.max(1, u1 - u0), (N - pad * 2 - 30) / Math.max(1, v1 - v0));
      const ox = (N - (u1 - u0) * sc) / 2, oy = 30 + (N - 30 - (v1 - v0) * sc) / 2, P = (u, v) => [ox + (u - u0) * sc, oy + (v - v0) * sc];
      ctx.fillStyle = "#1b2027"; ctx.fillRect(0, 0, N, N);
      ctx.lineJoin = "round";
      for (const r of k.rooms) { if (!r.ring?.length) continue; ctx.beginPath(); r.ring.forEach((q, i) => { const [a, b] = P(q[0], q[1]); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath();
        ctx.fillStyle = r === k.room ? "#ffcf8f" : colOf(r); ctx.fill(); ctx.strokeStyle = "#11151b"; ctx.lineWidth = 2.2; ctx.stroke(); }
      for (const s of k.stairs) if (s.rect) { const [a, b] = P(s.rect[0], s.rect[1]), [c, d] = P(s.rect[2], s.rect[3]); ctx.save(); ctx.beginPath(); ctx.rect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); ctx.clip(); ctx.strokeStyle = "rgba(40,40,40,.55)"; ctx.lineWidth = 1.2; for (let x = -N; x < N * 2; x += 7) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + N, N); ctx.stroke(); } ctx.restore(); }
      for (const l of k.lifts) if (l.rect) { const [a, b] = P(l.rect[0], l.rect[1]), [c, d] = P(l.rect[2], l.rect[3]); ctx.strokeStyle = "#3a3f46"; ctx.lineWidth = 1.6; ctx.strokeRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.moveTo(c, b); ctx.lineTo(a, d); ctx.stroke(); }
      ctx.font = "13px Malgun Gothic"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const r of k.rooms) { if (!r.ring?.length || !r.name) continue; let cx = 0, cy = 0; for (const q of r.ring) { cx += q[0]; cy += q[1]; } const [a, b] = P(cx / r.ring.length, cy / r.ring.length); const nm = r.name.length > 9 ? r.name.slice(0, 8) + "…" : r.name; ctx.fillStyle = "#2a2520"; ctx.fillText(nm, a, b); }
      const [a, b] = P(k.u, k.v);
      ctx.save(); ctx.translate(a, b); ctx.rotate(Math.atan2(k.dv, k.du)); ctx.fillStyle = "#ef4f45"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, 7); ctx.lineTo(-4, 0); ctx.lineTo(-8, -7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.fillStyle = "rgba(10,12,16,.75)"; ctx.fillRect(0, 0, N, 30); ctx.fillStyle = "#fff"; ctx.font = "bold 16px Malgun Gothic"; ctx.textAlign = "left";
      ctx.fillText(`${k.d}동 ${k.lv.i}층${k.room ? " · " + k.room.name : ""}`.slice(0, 34), 12, 16);
    },
    draw(cam, units) {
      ctx.clearRect(0, 0, N, N); ctx.drawImage(base, 0, 0);
      for (const u of units) { if (!u.h.visible) continue; const [a, c] = toPx(u.h.position.x, u.h.position.z); ctx.fillStyle = "#6ee07a"; ctx.fillRect(a - 4, c - 4, 8, 8); }
      const [a, c] = toPx(cam.position.x, cam.position.z);
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      ctx.save(); ctx.translate(a, c); ctx.rotate(Math.atan2(dir.z, dir.x));
      ctx.fillStyle = "#ef6060"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, 7); ctx.lineTo(-4, 0); ctx.lineTo(-8, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    },
  };
}

boot().catch((e) => { console.error(e); loadMsg.textContent = `시작하지 못했습니다: ${e.message}`; loadMsg.style.color = "#ff8787"; });
