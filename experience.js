// 체험하기 (2026-12-09 사용자): 투어에서 동에 멈췄을 때 단추 → 플랫폼 승강기를 타고 브릿지로 올라가 → 도킹 브릿지를 건너 → 동 문 안까지 (다소 빠르게) → 그 동 안을 직접 걸어 다님.
//   길 = man.dock_walks (발표/도킹길.json: 브릿지 걷는 길 → 도킹 브릿지 → 동 문 안). 도킹이 없는 동은 승강기로 올라온 뒤 화면을 어둡게 하고 그 동 입구 앞으로.
import * as THREE from "three";
const sm = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
export function createExperience({ plat0 = null, man = null, stops, walks, house, plat, tour, dongIn, player, phys, sound, hud, getMode, setMode, camera, life = () => null, onKeys = null }) {
  const fade = Object.assign(document.createElement("div"), { id: "exFade" }), cap = Object.assign(document.createElement("div"), { id: "exCap", className: "hud" });
  const css = document.createElement("style"); css.textContent = `#exFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:38;transition:opacity .28s}
#exCap{position:fixed;left:50%;bottom:9vh;transform:translateX(-50%);z-index:33;color:#fff;font:600 19px/1.4 "Pretendard","Noto Sans KR",system-ui,sans-serif;text-shadow:0 1px 14px rgba(0,0,0,.65);opacity:0;transition:opacity .4s;pointer-events:none}#exCap.on{opacity:1}`; document.head.append(css); document.body.append(fade, cap); let canBack = false;   // 단추 없이 키로만 (2026-12-12 사용자): 투어에서 E = 체험하기 · 체험 중 Enter = 투어로 돌아가기
  const by = {}; for (const w of walks || []) by[w.dong] ||= w.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const S = { on: false, t: 0, d: null, k: -1, from: -1, ready: false, done: false }, P = new THREE.Vector3(), T = new THREE.Vector3(), L = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(house.matrixWorld);
  const avail = () => { if (getMode() !== (window.__MOBILE ? "ride" : "tour") || tour.state.phase !== "hold" || S.on) return null; const sp = stops[tour.state.stop]; return sp && sp.dong && (by[sp.dong] || dongIn.dongs.includes(sp.dong)) ? sp : null; };
  const say = (s) => { cap.textContent = s || ""; cap.classList.toggle("on", !!s); };
  async function start() {
    const sp = avail(); if (!sp || !plat.ready()) return; S.from = tour.state.stop; S.d = sp.dong; S.t = -1; S.ready = S.done = false; S.eye = null; S.side = 0; S.on = true; S.sp = sp; tour.state.paused = true;
    fade.style.opacity = "1"; await new Promise((r) => setTimeout(r, 300)); if (!S.on) return; setMode("exp"); house.visible = true; house.updateMatrixWorld(true);
    S.path = null; const w = by[S.d];
    if (w) { const pts = []; const land = L(-2.25, 1.5, 0), dirs = [1, -1].map((s) => L(-2.4, 1.5, s * 2.6)); const a = dirs[0].distanceTo(w[0]) < dirs[1].distanceTo(w[0]) ? dirs[0] : dirs[1]; pts.push(land, a);
      // 길의 처음이 내린 자리보다 앞에 있으면 앞으로 갔다 되돌아오던 것 (2026-12-09 사용자: 동선이 이상함) — 내린 자리에서 가장 가까운 길 점부터 (앞쪽 15 점 안, 높이 2m 안)
      let i0 = 0; { let best = a.distanceTo(w[0]); for (let i = 1; i < Math.min(w.length - 4, 40); i++) { const dd = Math.hypot(w[i].x - a.x, w[i].z - a.z) + Math.abs(w[i].y - a.y) * 2; if (dd < best) { best = dd; i0 = i; } } }
      for (const p of w.slice(i0)) if (p.distanceTo(pts[pts.length - 1]) > 1.6) pts.push(p.clone()); if (pts[pts.length - 1].distanceTo(w[w.length - 1]) > 0.4) pts.push(w[w.length - 1].clone());
      for (let it = 0; it < 2; it++) for (let i = 2; i < pts.length - 1; i++) { pts[i].x = pts[i].x * 0.5 + (pts[i - 1].x + pts[i + 1].x) * 0.25; pts[i].z = pts[i].z * 0.5 + (pts[i - 1].z + pts[i + 1].z) * 0.25; pts[i].y = pts[i].y * 0.5 + (pts[i - 1].y + pts[i + 1].y) * 0.25; }
      const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); c.arcLengthDivisions = 600; const len = c.getLength(); S.path = { c, len, T: Math.min(8.5, Math.max(4, len / 11)) }; } S.door = !!(window.__MOBILE && S.d === "B" && house.userData.door); if (S.door) S.path = null;
    dongIn.pin?.(S.d); (dongIn.dongs.includes(S.d) ? dongIn.enter(S.d) : Promise.resolve(1)).catch(() => null).then(() => { S.ready = true; });
    S.t = S.door ? 5.6 : 0; if (!S.door) sound?.ding?.(); fade.style.opacity = "0"; say(S.door ? "플랫폼 출입구로 나가 캐노피로" : "플랫폼 승강기로 브릿지에 올라갑니다");
  }
function doorPath() { const dr = house.userData.door, cr = (dongIn.climbRoute?.(S.d) || []).map((p) => p.clone()); if (!dr || cr.length < 3) return null; const pts = [L(dr.x, dr.y, dr.zo + 0.3), L(dr.x, dr.y, dr.zo + 1.4), L(dr.x, dr.y, dr.zo + 2.6)], o = pts[2], a = cr[cr.length - 1], n = Math.max(1, Math.round(a.distanceTo(o) / 1.5)); for (let i = 1; i < n; i++) { const q = o.clone().lerp(a, i / n), f = player.floorBelow?.(q.x, Math.max(a.y, o.y) + 2.5, q.z, 6); if (f != null && Number.isFinite(f)) q.y = f; pts.push(q); } pts.push(a, cr[cr.length - 2], cr[cr.length - 3]); const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); c.arcLengthDivisions = 800; const len = c.getLength(); return { c, len, T: Math.min(16, Math.max(5, len / 1.8)) }; }
    function finish() {
    if (S.done) return; S.done = true; say(""); const d = S.d, last = S.path?.c.getPointAt(1), dir = S.path?.c.getTangentAt(1);
    const end = () => { S.on = false; plat.setLift({ y: 0, low: 0, top: 0 }); setMode("walk"); if (last) { let yaw = Math.atan2(-dir.x, -dir.z); const c = man?.dongs?.[d]?.center; if (c) { const dx = c[0] - last.x, dz = -c[1] - last.z; if (Math.hypot(dx, dz) > 2) { const a = Math.atan2(-dx, -dz), df = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)); yaw += THREE.MathUtils.clamp(df, -1.2, 1.2); } }   /* 도착하면 벽 말고 건물 안쪽을 보게 */
        player.placeAt(last.x, last.z, last.y + 1.1, yaw);
        /* 도킹 다리 끝(문 바깥)에서 시작하면 옆 빈 곳으로 떨어졌음 (A동 3층 캡슐 문 옆 = 아뜰리에 위 — 2026-12-10) → 문을 지나 같은 높이 바닥이 있는 실 안으로 1 ~ 3m */
        { const hl = Math.hypot(dir.x, dir.z) || 1, ux = dir.x / hl, uz = dir.z / hl, f0 = player.floorBelow(last.x, last.y + 0.9, last.z, 3);
          if (f0 != null && Number.isFinite(f0)) for (const s of [1.2, 1.7, 2.3, 3.0]) { const x = last.x + ux * s, z = last.z + uz * s, f = player.floorBelow(x, f0 + 1.2, z, 1.8); if (!(f > f0 - 0.45 && f < f0 + 0.45)) continue;
            const w = dongIn.where?.(new THREE.Vector3(x, f + 1.4, z)); if (!w?.room) continue; const h = (phys?.rayHit || window.__mray)?.(last.x, f0 + 1.0, last.z, ux, 0, uz, s); if (h != null && h < s - 0.35) continue;
            player.placeAt(x, z, f + 1.1 + (last.y - f0), yaw); break; } }
        { const q0 = player.state.pos; let best = -1e9, by = yaw; for (let i = 0; i < 24; i++) { const a = yaw + (i / 24) * Math.PI * 2, fx = -Math.sin(a), fz = -Math.cos(a), h = (phys?.rayHit || window.__mray)?.(q0.x, q0.y + 1.5, q0.z, fx, 0, fz, 14), dd = h == null ? 14 : h, sc = Math.min(dd, 9) + 2.2 * Math.cos(a - yaw); if (sc > best) { best = sc; by = a; } } player.state.yaw = by; }   /* 트인 쪽을 보게 (벽을 보고 서지 않게) */ const fl = player.floorBelow(last.x, last.y + 0.9, last.z, 3), dk = dongIn.dockEntry?.(d) ?? -1; const inRoom = !!dongIn.where?.(new THREE.Vector3(player.state.pos.x, player.state.pos.y + 1.4, player.state.pos.z))?.room;   /* 실 안이 아니면(다리 끝 · 빈 곳 가장자리) 도킹 문 안으로 */
        if (dk >= 0 && (d === "B" || !(fl > last.y - 0.7) || !inRoom)) dongIn.goto(d, dk); } else dongIn.goto(d, 0); canBack = true; onKeys?.(); setTimeout(() => dongIn.pin?.(null), 2500); hud.toast(dongIn.dongs.includes(d) ? `${d}동 안 — 화면을 눌러 둘러보고 WASD 로 걷기 · 승강기 문 앞에서 숫자 키` : "화면을 눌러 둘러보고 WASD 로 걷기", 5200); };
    if (last) end(); else { fade.style.opacity = "1"; setTimeout(() => { end(); setTimeout(() => { fade.style.opacity = "0"; }, 500); }, 320); }
  }
  function toTour() { canBack = false; const k = S.from; S.on = false; dongIn.leaveAll?.(); tour.state.paused = false; setMode(window.__MOBILE ? "ride" : "tour"); if (k >= 0) tour.jump(k); }
  const cl = new THREE.Vector3(), q = new THREE.Vector3(), side = new THREE.Vector3();
  // ── 체험하기의 역순 (2026-12-10 사용자: 둥지만) — 층 분해 설명이 끝나 층이 다시 조립되면: 1층 로비 → 계단으로 3층 → 캐노피로 나가 도킹 브릿지 → 플랫폼 발판
  //    → 승강기로 플랫폼 안 → 플랫폼이 떠나는 동안 안에서 (tour.departInside). Space = 건너뛰기
  const R = { on: false, t: 0, path: null, eye: null, side: 0, ph: "" }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function reverse(d) {
    const w = by[d]; if (R.on || S.on || !w || !plat.ready()) return false;
    R.on = true; R.d = d; R.from = tour.state.stop; R.t = -1; R.ph = "walk"; R.eye = null; R.side = 0; tour.state.paused = true;
    fade.style.opacity = "1"; await wait(320); setMode("exp"); house.visible = true; house.updateMatrixWorld(true);
    dongIn.pin?.(d); if (dongIn.dongs.includes(d)) await Promise.race([dongIn.enter(d).catch(() => null), wait(6000)]);   /* (못 들어가도 6초 뒤 그대로 걸음) */
    const pts = (dongIn.climbRoute?.(d) || []).map((p) => p.clone());
    if (!pts.length) pts.push(w[w.length - 1].clone());
    // (2026-12-10 사용자: 플랫폼 옆 문으로 들어가게) 3층 문 밖 캐노피 → 플랫폼 오른쪽 문(문턱 = 캐노피 높이) → 문턱 → 공간 안. 문이 없는 플랫폼이면 예전처럼 도킹 길 · 승강기
    const dr = house.userData.door; R.door = !!dr;
    if (dr) { const out = L(dr.x, dr.y, dr.zo + 2.4), a = pts[pts.length - 1], n = Math.max(1, Math.round(a.distanceTo(out) / 1.5));
      for (let i = 1; i < n; i++) { const p = a.clone().lerp(out, i / n), f = player.floorBelow?.(p.x, Math.max(a.y, out.y) + 2.5, p.z, 6); if (f != null && Number.isFinite(f)) p.y = f; pts.push(p); }
      pts.push(out, L(dr.x, dr.y, dr.zo + 1.1)); R.inPt = L(dr.x - 0.4, dr.y - 0.35, dr.zi - 2.0); R.inLook = null; if (plat0 === "자하A" && plat.current?.() === "자하A") { R.inPt = L(-3.45, -7.48, 0.85); R.inLook = L(-6.5, -6.4, -1.0); } }   // 플랫폼 10: 문 = 거실 끝 · 경사로 → 거실 바닥에 서서 거실 · 뒤 유리를 봄 (tour.js 자하A 길의 처음)   // 문 앞에서 멈춤 → 문을 지나는 순간은 어둡게 넘김 (닫힌 문짝을 뚫고 지나가지 않게)
    else { const a = pts[pts.length - 1]; let j0 = w.length - 1, best = 1e9; for (let i = w.length - 1; i >= 0; i--) { const dd = Math.hypot(w[i].x - a.x, w[i].z - a.z) + Math.abs(w[i].y - a.y) * 2; if (dd < best) { best = dd; j0 = i; } }
      for (let i = j0; i >= 0; i--) if (w[i].distanceTo(pts[pts.length - 1]) > 1.6) pts.push(w[i].clone());
      const land = L(-2.25, 1.5, 0), dirs = [1, -1].map((s) => L(-2.4, 1.5, s * 2.6)); pts.push(dirs[0].distanceTo(pts[pts.length - 1]) < dirs[1].distanceTo(pts[pts.length - 1]) ? dirs[0] : dirs[1], land); }
    const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); c.arcLengthDivisions = 1200; const len = c.getLength(); R.path = { c, len, T: Math.min(34, Math.max(10, len / 2.4)) };
    R.t = 0; fade.style.opacity = "0"; say(`${d === "B" ? "둥지" : d + "동"} 1층 로비에서 — 계단을 올라 캐노피로`); return true;
  }
  function revStep(dt) {
    if (!R.on || R.t < 0) return; const t1 = R.t; R.t += dt; const t = R.t, P0 = R.path; house.updateMatrixWorld();
    if (R.ph === "walk") { const k = Math.min(1, t / P0.T), u = Math.min(1, Math.max(0, sm(0, 1, k) * 0.3 + k * 0.7)); P0.c.getPointAt(u, q); P.copy(q);
      const up = (phys?.rayHit || window.__mray)?.(q.x, q.y + 0.35, q.z, 0, 1, 0, 2.4), room = up == null ? 9 : up + 0.35, want = Math.max(0.95, Math.min(1.62, room - 0.32)); R.eye = R.eye == null ? want : R.eye + (want - R.eye) * Math.min(1, dt * (want < R.eye ? 7 : 2.5));
      P0.c.getTangentAt(u, side); side.set(-side.z, 0, side.x).normalize(); let push = 0; for (const sg of [1, -1]) { const h = (phys?.rayHit || window.__mray)?.(q.x, q.y + R.eye, q.z, side.x * sg, 0, side.z * sg, 0.6); if (h != null && h < 0.45) push -= sg * (0.45 - h); }
      R.side += (push - R.side) * Math.min(1, dt * 6); P.addScaledVector(side, R.side); P.y += R.eye + Math.sin(t * 9) * 0.02;
      P0.c.getPointAt(Math.min(1, u + 4.5 / P0.len), cl); if (u > 1 - 4.5 / P0.len) { P0.c.getTangentAt(1, T).multiplyScalar(4.5 - (1 - u) * P0.len); cl.add(T); } cl.y += 1.45 - (1.62 - R.eye) * 0.85; T.copy(cl);
      if (Math.floor(t / 0.34) !== Math.floor(t1 / 0.34)) sound?.play?.("step_rock", 0.35);
      if (k > 0.55 && k < 0.6) say(R.door ? "캐노피로 나가 플랫폼 문으로" : "캐노피로 나가 도킹 브릿지를 건너 플랫폼으로"); if (k > 0.88) say("");
      if (k >= 1) { if (R.door) { R.ph = "door"; R.t = 0; R.p0 = P.clone(); R.t0 = T.clone(); fade.style.opacity = "1"; sound?.play?.("step_wood", 0.5); } else { R.ph = "down"; R.t = 0; plat.setLift({ y: 9, low: 0, top: 1 }); } } }
    else if (R.ph === "door") { P.copy(R.p0); T.copy(R.t0); if (t > 0.36) { R.p0 = R.inPt.clone(); R.p0.y += R.eye ?? 1.6; { const p = R.p0.clone().applyMatrix4(_inv.copy(house.matrixWorld).invert()); R.t0 = R.inLook ? R.inLook.clone() : L(p.x + 1.5, p.y - 0.55, p.z - 4.6); }   /* 문에서 걸어 들어온 방향 그대로 — 맞은편 창과 침실 (예전엔 옆 수납장을 봤음) */
      R.ph = "inside"; R.t = 0; fade.style.opacity = "0"; } }
    else if (R.ph === "inside") {   // 공간 안: 숨 한 번 고르고 그 자리에서 걸어 둘러봄 → 거실에서 떠남 (tour.departInside(pose) 의 길)
      P.copy(R.p0); T.copy(R.t0);
      if (t >= 0.7) { R.ph = "go"; camera.position.copy(P); camera.lookAt(T); departPose(); } }
    else if (R.ph === "down") { const tf = Math.max(0, 5.6 - t), rise = sm(2.5, 4.5, tf); if (tf < 4.45 && 5.6 - t1 >= 4.45) sound?.ding?.();   // 체험하기의 승강기 구간을 거꾸로 (발판 → 승강기 → 내려감 → 공간 안으로)
      plat.setLift({ y: rise * 9, low: sm(0.2, 1.0, tf) * (1 - sm(2.05, 2.6, tf)), top: sm(4.4, 5.0, tf) });
      const inn = sm(0.15, 2.1, tf), out = sm(4.7, 5.6, tf), x = -4.6 + 3.8 * inn - 1.4 * out, y = -5.9 + 9 * rise; P.copy(L(x, y, 0)); const an = Math.PI * sm(2.1, 3.5, tf); T.copy(L(x + Math.cos(an) * 4, y - 0.05, Math.sin(an) * 4));
      if (t > 1.2 && t < 1.3) say("승강기로 플랫폼 안으로"); if (tf <= 0) { R.ph = "go"; R.t = 0; say(""); depart(); } }
    if (R.ph !== "go") { camera.position.copy(P); camera.lookAt(T); }
    // 걷는 길 앞 사람은 비켜 섬 (카메라가 사람을 뚫고 지나가지 않게 — 2026-12-10 사용자): 1.4m 안이면 숨기고 3m 밖에서 다시
    { const Lf = life?.(); for (const q of Lf?.people || []) { if (q.pin === true || !q.root) continue; const d = Math.hypot(q.root.position.x - P.x, q.root.position.z - P.z), dy = Math.abs(q.root.position.y + 1.0 - P.y);
        if (d < 1.4 && dy < 2) { if (q.pin !== "hide") { q.revHid = true; q.pin = "hide"; } } else if (q.revHid && d > 3) { q.revHid = false; q.pin = null; } } }
  }
  const _inv = new THREE.Matrix4();
  function unhidePeople() { for (const q of life?.()?.people || []) if (q.revHid) { q.revHid = false; q.pin = null; } }
  function departPose() { say(""); unhidePeople(); const inv = _inv.copy(house.matrixWorld).invert(), p = P.clone().applyMatrix4(inv), tg = T.clone().applyMatrix4(inv), f = camera.fov; R.on = false;   /* (화각은 투어로 바꾸기 전 값 — 바꾼 뒤 값을 쓰면 68 → 42 → 64도로 출렁였음) */
    dongIn.leaveAll?.(); dongIn.pin?.(null); setMode(window.__MOBILE ? "ride" : "tour"); tour.departInside?.({ P: p.toArray(), T: tg.toArray(), f }); }
  async function depart() { fade.style.opacity = "1"; await wait(340); R.on = false; dongIn.leaveAll?.(); dongIn.pin?.(null); plat.setLift({ y: 0, low: 0, top: 0 }); setMode(window.__MOBILE ? "ride" : "tour"); tour.departInside?.(); await wait(120); fade.style.opacity = "0"; }
  function update(dt) {
    if (getMode() !== "walk" && getMode() !== "exp" && canBack) { canBack = false; tour.state.paused = false; }
    if (R.on) { revStep(dt); return; }
    if (!S.on || S.t < 0) return; const t1 = S.t; S.t += dt; if (t1 < 4.45 && S.t >= 4.45) sound?.ding?.(); if (S.path && S.t > 5.7 && S.t < 5.6 + S.path.T && Math.floor(S.t / 0.3) !== Math.floor(t1 / 0.3)) sound?.play?.("step_rock", 0.4); const t = S.t, rise = sm(2.5, 4.5, t); house.updateMatrixWorld();
    if (S.door) { plat.setLift({ y: 0, low: 0, top: 0 }); if (!S.path && S.ready) { S.path = doorPath(); S.t = 5.6 + 1e-3; } if (!S.path) { const dr = house.userData.door; P.copy(L(dr.x, dr.y + 1.6, dr.zo + 0.3)); T.copy(L(dr.x, dr.y + 1.4, dr.zo + 7)); } } else
    plat.setLift({ y: rise * 9, low: sm(0.2, 1.0, t) * (1 - sm(2.05, 2.6, t)), top: sm(4.4, 5.0, t) });
    const TL = 5.6;                                                            // 승강기 구간 끝 (발판 위)
    if (t < TL + 0.01 && !S.door) { const inn = sm(0.15, 2.1, t), out = sm(4.7, TL, t), x = -4.6 + (4.6 - 0.8) * inn + (-2.2 + 0.8) * out, y = -5.9 + 9 * rise; P.copy(L(x, y, 0)); const turn = sm(2.1, 3.5, t), an = Math.PI * turn; T.copy(L(x + Math.cos(an) * 4, y - 0.05, Math.sin(an) * 4)); if (t > 5.0) say(""); }
    if (S.path && t >= TL) { const k = Math.min(1, (t - TL) / S.path.T), e = k < 0.12 ? k * k / 0.24 : k > 0.86 ? 1 - ((1 - k) ** 2) / 0.28 : k - 0.06, kk = Math.min(1, Math.max(0, k < 0.12 ? e : k > 0.86 ? 1 - ((1 - k) ** 2) / 0.28 * (0.07 / 0.07) : e)); const u = Math.min(1, Math.max(0, sm(0, 1, k) * 0.35 + k * 0.65)); void kk;
      S.path.c.getPointAt(u, q); P.copy(q);
      // (2026-12-09 사용자: 낮은 도킹 브릿지는 숙여서 들어가듯 · 도킹 브릿지에 닿지 않게) — 머리 위 틈만큼 눈높이를 낮추고(최소 0.95m), 옆벽에서 0.45m 띄움
      { const up = (phys?.rayHit || window.__mray)?.(q.x, q.y + 0.35, q.z, 0, 1, 0, 2.4), room = up == null ? 9 : up + 0.35, want = Math.max(0.95, Math.min(1.62, room - 0.32));
        S.eye = S.eye == null ? want : S.eye + (want - S.eye) * Math.min(1, dt * (want < S.eye ? 7 : 2.5));
        S.path.c.getTangentAt(u, side); side.set(-side.z, 0, side.x).normalize(); let push = 0;
        for (const sg of [1, -1]) { const h = (phys?.rayHit || window.__mray)?.(q.x, q.y + S.eye, q.z, side.x * sg, 0, side.z * sg, 0.6); if (h != null && h < 0.45) push -= sg * (0.45 - h); }
        S.side = (S.side || 0) + (push - (S.side || 0)) * Math.min(1, dt * 6); P.addScaledVector(side, S.side); }
      P.y += S.eye + Math.sin(t * 9) * 0.02 * (S.eye / 1.62); S.path.c.getPointAt(Math.min(1, u + 6 / S.path.len), cl); if (u > 1 - 6 / S.path.len) { S.path.c.getTangentAt(1, T).multiplyScalar(6 - (1 - u) * S.path.len); cl.add(T); } cl.y += 1.45 - (1.62 - (S.eye ?? 1.62)) * 0.85; const tb = sm(TL - 0.4, TL + 0.8, t); T.copy(cl); if (tb < 1 && !S.door) { const b0 = L(-7, 3.0, 0); T.lerpVectors(b0, cl, tb); }
      if (k > 0.12 && k < 0.8) say(S.door ? "캐노피를 건너 둥지 3층으로" : `도킹 브릿지를 건너 ${S.d}동으로`); else say(""); if (k >= 1 && S.ready) finish(); }
    else if (!S.path && t > TL + 0.2 && S.ready && !S.door) finish(); else if (S.door && !S.path && t > 14) finish();
    if (!S.done) { camera.position.copy(P); camera.lookAt(T); if (t > 30) finish(); }
  }
  let skipAt = -1e9;
  addEventListener("keydown", (e) => { if (e.code === "Enter" && canBack && getMode() === "walk") { e.preventDefault(); e.stopImmediatePropagation(); toTour(); return; }
    if (getMode() === "exp" && e.code === "Space" && e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (getMode() === "exp" && R.on && (e.code === "Space" || e.code === "ArrowRight" || e.code === "PageDown") && performance.now() - skipAt > 2200) { skipAt = performance.now(); e.preventDefault(); e.stopImmediatePropagation(); hud.toast("둘러보는 중입니다. 한 번 더 누르면 건너뜁니다", 2000); return; }   // (무심코 한 번 눌러 통째로 빠지지 않게)
    if (e.code === "KeyE" && getMode() === "tour" && avail()) { e.stopImmediatePropagation(); start(); } if (getMode() === "exp" && R.on && (e.code === "Escape" || e.code === "Space" || e.code === "ArrowRight" || e.code === "PageDown")) { e.preventDefault(); e.stopImmediatePropagation(); skipAt = -1e9; if (R.ph === "walk" && R.t > 0.5) R.t = Math.max(R.t, R.path.T); else if (R.ph === "down") R.t = 5.6; return; }
    if (getMode() === "exp" && (e.code === "Escape" || e.code === "Space")) { e.preventDefault(); if (S.t > 0.5) { S.t = Math.max(S.t, 5.6 + (S.path?.T || 0)); } } }, true);
  return { update, start, reverse, rev: R, state: S, available: avail, toTour, canBack: () => canBack };
}
