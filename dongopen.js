// 실제 건물이 그 자리에서 층층이 열림 (2026-12-08 사용자: 동 모형을 더 효과적으로 보여 줄 방법) — 발표 투어에서 동을 돌아보는 동안 건물을 누르면(Enter · 단추)
//   지붕 · 윗벽이 내려오듯 걷히고(층마다 바닥 + 1.35 m) 층이 위에서부터 떠오름, 건물이 둘레 건물 위 하늘로 떠오르고 층 이름이 옆에 뜸. 다시 누르면 합쳐짐.
//   모형 = 동 내부 모형(interior.js buildOpen — 층 × 재질마다 합친 것, 세계의 재질 · 빛 · 그림자 그대로). 자르는 면 · 빛을 더하지 않음 (재질이 스스로 잘라 버림 — uOpenK).
import * as THREE from "three";
const DUR = 3.8, ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, eo = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - (1 - x) ** 3; };
const CSS = `#dopen{position:fixed;inset:0;z-index:31;pointer-events:none;overflow:hidden;font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif;color:#fff}
#dopen svg{position:absolute;inset:0;width:100%;height:100%}#dopen line{stroke:#fff;stroke-width:1.4;stroke-opacity:.8;filter:drop-shadow(0 0 2px rgba(0,0,0,.6))}
#dopen div{position:absolute;left:0;top:0;white-space:nowrap;padding:.3vh 0;font-size:1.55vh;line-height:1.3;text-shadow:0 1px 7px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.8);will-change:transform;transition:color .5s,text-shadow .5s}
#dopen b{font-size:2.1vh;font-weight:800;margin-right:.45em}
#dopen div.hl{color:#ffe1b8;text-shadow:0 1px 7px rgba(0,0,0,.85),0 0 10px rgba(255,120,80,.55)}#dopen div.hl b{color:#ff8a7e}`;   /* 글자 크기는 그대로 — 커지면 이름표 자리가 밀렸음 (2026-12-10) */

// 우리만 아는 부호(도킹 D2 · (D6))는 빼고 보여 줌 (2026-12-10 사용자)
const noCode = (t) => String(t).replace(/\s*\(\s*D\d+\s*\)/g, "").replace(/(도킹(?: 브릿지)?)\s*D\d+/g, "$1").replace(/D\d+\s*/g, "").replace(/\s{2,}/g, " ").trim();
export function createDongOpen({ scene, camera, dongIn, tour, post, fog, hm }) {
  { const s = document.createElement("style"); s.textContent = CSS; document.head.append(s); }
  const el = document.createElement("div"); el.id = "dopen"; el.innerHTML = "<svg></svg>"; document.body.append(el);
  const svg = el.querySelector("svg"); let tags = [];
  // 층을 한 층씩 밝히는 동안 왼쪽에 그 동의 단면 A · B (내부 모형 보기에서 자른 단면 그림 — 발표/단면/<동>_A.jpg, 2026-12-10 사용자)
  { const s2 = document.createElement("style"); s2.textContent = `#dsec{position:fixed;left:2.2vw;top:11vh;width:27vw;z-index:30;pointer-events:none;display:flex;flex-direction:column;gap:1.6vh;opacity:0;transition:opacity .7s;font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif}
#dsec.on{opacity:1}#dsec figure{margin:0;background:rgba(236,236,233,.94);border-radius:4px;box-shadow:0 6px 24px rgba(0,0,0,.35);overflow:hidden}
#dsec img{display:block;width:100%;height:27vh;object-fit:contain;background:#e8e8e6}#dsec figcaption{font-size:1.35vh;letter-spacing:.06em;color:#333;padding:.7vh 1vw;border-top:1px solid rgba(0,0,0,.08)}#dsec figcaption b{color:#d8463a;margin-right:.5em}`; document.head.append(s2); }
  const sec = document.createElement("div"); sec.id = "dsec"; document.body.append(sec); let secD = null, secOK = 0;
  function secFor(d) { return; if (d === secD) return; secD = d; secOK = 0; sec.innerHTML = ""; if (!d) return;
    for (const c of ["A", "B"]) { const f = document.createElement("figure"), im = new Image(); im.onload = () => { secOK++; }; im.onerror = () => { if (/\.png$/.test(im.src)) im.src = `./dsec/${d}_${c}.jpg`; else f.remove(); }; im.src = `./dsec/${d}_${c}.png`;   /* 메인세션이 뽑은 바탕 투명 단면(보기 화면 '도면처럼'), 없으면 화면 캡처 jpg */ const cap = document.createElement("figcaption"); cap.innerHTML = `<b>단면 ${c}-${c}'</b>`; f.append(im, cap); sec.append(f); } }
  const S = { d: null, open: false, p: 0, on: false, ready: false, active: false, hl: null }, cache = new Map(), busy = new Map(), v = new THREE.Vector3(), dir = new THREE.Vector3(), hz = [0, 0, 0, 0], view = { k: 0, c: new THREE.Vector3(), d: 60, pitch: 28, yaw: 0 }, ray = new THREE.Ray(), m2 = new THREE.Vector2();
  const load = (d) => { if (cache.has(d)) return Promise.resolve(cache.get(d)); if (busy.has(d)) return busy.get(d); const j = dongIn().buildOpen(d).then((M) => { busy.delete(d); if (M) { cache.set(d, M); for (const k of [...cache.keys()]) if (cache.size > 2 && k !== d && k !== S.d && k !== S.lin?.d) { cache.get(k).dispose(); cache.delete(k); } } return M; }).catch((e) => { busy.delete(d); console.warn("[발표] 층 열기 모형", d, e); return null; }); busy.set(d, j); return j; };
  const gapOf = (M) => Math.min(4.2, 30 / Math.max(1, M.levels.length - 1));
  function labels(M) {
    for (const t of tags) { t.e.remove(); t.l.remove(); }
    const ord = M ? [...M.levels].sort((a, b) => a.fl - b.fl) : [], nB = ord.findIndex((L) => !/지하/.test(L.name || "")), base = nB < 0 ? 0 : nB;   // 지하층이 있으면 지하 1층부터 (F동 — 2026-12-10 사용자)
    tags = M ? M.levels.map((L) => { const e = document.createElement("div"); const b = document.createElement("b"); const k = ord.indexOf(L); b.textContent = k < base ? `지하 ${base - k}층` : `${k - base + 1}층`; e.append(b, noCode((L.name || "").split(" — ").pop()).replace(/^지하\s*/, "")); el.append(e); const l = document.createElementNS("http://www.w3.org/2000/svg", "line"); svg.append(l); return { e, l, L }; }) : [];
  }
  // 층 하이라이트 (2026-12-09 사용자: 열린 뒤 다음을 누르면 아래층부터 2초씩 한 층씩 → 빨간 테 말고 그 층 바닥면이 연하게 한 번 반짝이게) — 이름표도 같이 밝아짐
  const HL_STEP = 2.0, FLASH = 1.7;   // (2026-12-10 사용자: 바닥 반짝임이 잘 안 보임 → 진한 주황 · 0.78 · 1.7초)
  function flashOf(L) {
    if (L.flash) return L.flash;
    const m = new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), g = new THREE.Group();
    for (const o of [...L.g.children]) if (o.isMesh && /\|floor/.test(o.name)) { const f = new THREE.Mesh(o.geometry, m); f.matrixAutoUpdate = false; f.matrix.copy(o.matrix); f.renderOrder = 5; f.frustumCulled = false; g.add(f); }
    g.visible = false; L.g.add(g); return (L.flash = { g, m });
  }
  // 사진이 화면을 덮은 동안 안쪽까지 만든 모형으로 바꿔 둠 (2026-12-15 사용자: 사진이 걷힌 직후부터 내부 렌더링이 보이게 — 예전엔 층을 열 때에야 바뀌어 유리 너머가 비어 있었음). 떠난 뒤에는 멀어질 때까지 그대로(S.lin)
  function unlin() { const L = S.lin; if (!L) return; S.lin = null; scene.remove(L.M.group); L.M.shell(true); }
  function mount(on) { const M = cache.get(S.d); if (!M || on === S.on) return; S.on = on; if (on) { if (S.lin?.M === M) S.lin = null; else { unlin(); scene.add(M.group); M.shell(false); } place(M); view.k = 0; view.M = null; } else { scene.remove(M.group); M.shell(true); } labels(on ? M : null); }
  // 둘레 45 m 의 건물 · 브릿지 열에 아홉보다 높이 (8 ~ 24 m 떠오름)
  function skyOf(M) { if (M.sky != null) return M.sky; const h = []; for (let r = M.radius + 3; r < M.radius + 45; r += 5) for (let a = 0; a < 24; a++) h.push(hm.at(M.center.x + Math.sin(a * 0.2618) * r, M.center.z + Math.cos(a * 0.2618) * r)); h.sort((x, y) => x - y); return (M.sky = Math.min(24, Math.max(8, h[Math.floor(h.length * 0.88)] - M.base + 1.5))); }
  function place(M) {                                           // p 0 → 1 : 건물이 통째로 떠오름 → 윗벽이 걷힘 → 위층부터 벌어짐
    const n = M.levels.length, G = gapOf(M), p = S.p, sky = skyOf(M), up = ss(p / 0.5) * sky; M.K.value = eo((p - 0.3) / 0.25); M.caps.visible = p > 0.54;
    const hl = S.hl, hi = hl ? Math.min(n - 1, Math.floor(hl.t / HL_STEP)) : -1;
    M.levels.forEach((L, k) => { const e = eo((p - 0.36 - 0.14 * (1 - k / Math.max(1, n - 1))) / 0.5); L.hk = (L.hk || 0) + ((k === hi ? 1 : 0) - (L.hk || 0)) * Math.min(1, (S.dt || 0.016) * 4); if (L.hk < 0.002) L.hk = 0;
      L.g.position.y = up + G * k * e;
      const lt = hl ? hl.t - k * HL_STEP : -1, fk = lt > 0 && lt < FLASH ? Math.sin(Math.PI * lt / FLASH) : 0;
      if (fk > 0 || L.flash) { const f = flashOf(L); f.m.opacity = 0.78 * fk; f.g.visible = fk > 0.004; }
      L.g.updateMatrixWorld(true); });
    const H = G * (n - 1) + (M.lvH || 0) + 2.5, tn = Math.tan(21 * Math.PI / 180), asp = innerWidth / innerHeight;
    view.k = ss(p / 0.8); view.c.set(M.center.x, M.base + sky + H * 0.39, M.center.z); view.d = Math.max(H / 2 / (tn * 0.66), M.radius / (tn * asp * 0.4)) + M.radius * 0.6; tour.state.openView = view;
    if (view.M !== M) { view.M = M; const w = tour.viewOf(tour.stopNow()), now = THREE.MathUtils.degToRad((w?.yaw || 0) + (tour.state.orbit || 0)), to = w?.ph == null ? now - THREE.MathUtils.degToRad(tour.state.orbit || 0) : THREE.MathUtils.degToRad(w.ph); view.yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(to - now), Math.cos(to - now)), -1.8, 1.8); }   // 사진을 겹쳤던 쪽으로 돌아가며 열림 (2026-12-09 사용자)
  }
  const api = {
    state: S, load,
    // 매 장: 지금 설명하는 동(d) 또는 null
    update(d, dt, ok = true) {
      if (S.lin && (dongIn().cache.get(S.lin.d)?.on || camera.position.distanceTo(S.lin.M.center) > 170)) unlin();
      S.dt = dt; if (S.hl) { S.hl.t += dt; if (!S.open) S.hl = null; }
      if (d !== S.d) { S.hl = null; document.body.classList.remove("fl-open"); if (S.on) { const M0 = cache.get(S.d); if (S.p <= 0 && M0 && S.keep !== false) { labels(null); S.on = false; S.lin = { M: M0, d: S.d }; } else { S.p = 0; S.open = false; mount(false); } } S.keep = true; S.pre = false; S.d = d; S.open = false; S.p = 0; tour.state.lift = 0; view.k = 0; view.M = null; if (post.opts.cutHaze === hz) post.opts.cutHaze = null; S.ready = !!(d && cache.has(d)); S.ask = !!d && !S.ready; }
      if (S.ask && ok) { S.ask = false; load(d).then(() => { if (S.d === d) S.ready = cache.has(d); }); }
      const M = d && cache.get(d), W = innerWidth, H = innerHeight; S.active = !!M; el.style.display = d ? "" : "none"; secFor(d); sec.classList.toggle("on", false);   /* 단면 칸은 뺌 (2026-12-10 사용자: 전체 동에서 단면 빼기) */ if (!M) return;
      if (S.hl && S.hl.t > M.levels.length * HL_STEP + 0.3) S.hl = null;
      const t = S.open ? 1 : 0; if (S.p !== t) { S.p += Math.sign(t - S.p) * dt / DUR; if (Math.abs(S.p - t) < dt / DUR) S.p = t; }
      const ind = !!dongIn().cache.get(d)?.on; if (ok && !ind) S.pre = true; if (ind) S.pre = false;
      if ((S.p > 0 || S.pre) && !S.on) mount(true); else if (S.p <= 0 && S.on) { if (S.flat !== true) place(M); S.flat = true; view.k = 0; view.M = null; if (!S.pre) mount(false); }
      if (S.on && S.p > 0) { S.flat = false; place(M); } document.body.classList.toggle("fl-open", S.p > 0.3);
      // 뒤 배경을 살짝 옅게 — 열린 건물이 또렷하게
      if (S.p > 0.02) { camera.getWorldDirection(dir); hz[0] = 0.5 * ss(S.p); hz[1] = v.copy(M.center).sub(camera.position).dot(dir) + M.radius; hz[2] = 2; hz[3] = 90; post.opts.cutHaze = hz; post.opts.cutDir = dir; post.opts.cutHazeCol = fog; } else if (post.opts.cutHaze === hz) post.opts.cutHaze = null;
      // 층 이름 = 그 층 네 모서리 중 화면에서 가장 오른쪽
      const a = ss((S.p - 0.55) / 0.35);
      // 빠르게 도는 동(발표.json open_spin — D동): 이름표는 도는 반지름 바깥의 정해진 자리 (모서리를 따라가면 건물 위로 들어왔다 나갔다 함)
      const spin = !!tour.stopNow()?.open_spin, rgt = spin ? new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0) : null;
      const pos = tags.map((q) => { if (spin) { v.copy(M.center); v.y = M.base - M.levels[0].fl + q.L.fl + 0.9 + q.L.g.position.y; v.addScaledVector(rgt, M.radius * 0.98).project(camera); return { bx: (v.x * 0.5 + 0.5) * W, by: (0.5 - v.y * 0.5) * H, vis: v.z <= 1 }; } let bx = -1e9, by = 0, vis = true; for (const c of M.corners) { v.set(c[0], q.L.fl + 0.9 + q.L.g.position.y, c[1]).applyMatrix4(M.group.matrix).project(camera); if (v.z > 1) vis = false; const x = (v.x * 0.5 + 0.5) * W; if (x > bx) { bx = x; by = (0.5 - v.y * 0.5) * H; } } return { bx, by, vis }; });
      // 아래층 이름표가 늘 아래 — 화면 아래 한도(0.635H)에 눌려도 층 순서대로 한 줄씩 띄움 (2층 강조 때 1층 이름표가 2층 위로 올라가던 것)
      const ord = tags.map((q, i) => i).sort((i, j) => tags[i].L.fl - tags[j].L.fl), gap = Math.max(22, H * 0.034); let lim = H * 0.635;
      for (const i of ord) { pos[i].by = Math.min(pos[i].by, lim); lim = pos[i].by - gap; }
      // 이름표 자리를 부드럽게 따라감 (2026-12-10 사용자: 한 층씩 밝힐 때 글 자리가 바뀜 — 카메라가 돌며 '가장 오른쪽 모서리'가 바뀌면 이름표가 튀었음)
      const kq = 1 - Math.exp(-(S.dt || 0.016) * 5);
      for (const [ti, q] of tags.entries()) { const P = pos[ti]; if (q.sx == null || !(S.p > 0.5)) { q.sx = P.bx; q.sy = P.by; } else if (!S.hl) { q.sx += (P.bx - q.sx) * kq; q.sy += (P.by - q.sy) * kq; } P.bx = q.sx; P.by = q.sy; }   /* 한 층씩 밝히는 동안은 자리 고정 (2026-12-10 사용자) */
      for (const [ti, q] of tags.entries()) { const { bx, vis } = pos[ti]; let by = pos[ti].by;
        const x2 = Math.max(bx + 16, Math.min(W * 0.66, bx + W * 0.03)), hiK = S.hl ? (q.L.hk > 0.5 ? 1 : 0.42) : 1, o = (vis ? a : 0) * hiK; q.e.classList.toggle("hl", !!S.hl && q.L.hk > 0.5); q.e.style.opacity = o; q.e.style.maxWidth = Math.max(160, Math.min(W * 0.3, W - x2 - 40)).toFixed(0) + "px"; q.e.style.transform = `translate(${(x2 + 10).toFixed(1)}px,${by.toFixed(1)}px) translateY(-50%)`; q.l.style.opacity = o; q.l.setAttribute("x1", bx + 4); q.l.setAttribute("x2", x2); q.l.setAttribute("y1", by); q.l.setAttribute("y2", by); }
    },
    toggle() { if (!cache.has(S.d)) return null; S.open = !S.open; if (!S.open) S.hl = null; return S.open; },
    // 층을 아래부터 차례로 밝힘 — 끝나는 데 걸리는 초를 돌려줌 (열려 있지 않으면 null)
    highlight() { const M = cache.get(S.d); if (!M || !S.open || S.p < 0.95) return null; S.hl = { t: 0 }; return M.levels.length * HL_STEP; },
    get highlighting() { return !!S.hl; },
    flash() { const M = cache.get(S.d), t = S.hl ? S.hl.t % HL_STEP : 9; return M && S.hl && S.hl.t < M.levels.length * HL_STEP && t < FLASH ? 0.78 * Math.sin(Math.PI * t / FLASH) : 0; },     // 바닥 반짝임 세기 (왼쪽 도면의 같은 바닥도 같이)
    release() { if (S.on && S.p <= 0) { S.pre = false; mount(false); } unlin(); },
    hlIndex() { const M = cache.get(S.d); return S.hl && M ? Math.min(M.levels.length - 1, Math.floor(S.hl.t / HL_STEP)) : -1; },     // 지금 밝히는 층 (왼쪽 도면이 같은 층을 보임)
    hit(e) { const M = cache.get(S.d); if (!M) return false; m2.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); v.set(m2.x, m2.y, 0.5).unproject(camera).sub(camera.position).normalize(); ray.set(camera.position, v); const b = M.box.clone(); b.max.y += tour.state.lift || 0; return ray.intersectsBox(b); },
  };
  return api;
}
