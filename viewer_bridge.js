// 발표 화면 안에 끼운 '내부 모형 보기'(보기/index.html)와 발표 화면 사이의 다리 — 서버(present/server.py /viewer/)가 보기 화면 끝에 붙임. 보기 화면 파일은 안 고침.
//   발표 → 보기: postMessage {iv: 1, cmd: show(온전한 모형이 천천히 돎) | hide | toggle(층 분해 ↔ 합치기) | play(내부 영상) | stop | pause}
//   보기 → 발표: {iv: 1, d, ready, name, dur, levels} · {open} · {play: "tour" | "ride" | "", done} · {key}(눌린 키) · {error}
(() => {
  const D = (window.__DONGS || [""])[0], send = (m) => parent.postMessage({ iv: 1, d: D, ...m }, "*"), $ = (id) => document.getElementById(id), iv = () => window.__iv;
  let ready = 0, drawing = new URLSearchParams((window.__MQ ?? location.search)).get("v") === "draw", shown = false, was = null, touch = -1e9, err = false;
  const playing = () => { const s = iv()?.state; return s?.tour ? "tour" : s?.ride ? "ride" : ""; };
  const setGap = (g) => { const e = $("gap"); if (!e) return; e.step = "any"; e.value = g; e.dispatchEvent(new Event("input")); };
  // 온전한 모습 = 천천히 한 바퀴씩 돎 · 층 분해 = 정해 둔 각도에서 조금씩 흔들림 (층 이름이 늘 오른쪽). 어느 각도에서도 화면에 가득 차게 거리를 미리 잼
  const EL = 0.34, A0 = -0.55, SW = 0.35, PX = 0.56;
  let opened = false, cur = null, want = null, from = null, k0 = 0, ang = A0 - 0.5, prev = 0;
  const gapOf = () => { const n = iv().meta.levels.length; return n <= 1 || iv().meta.ride ? 0 : Math.min(4, 26 / (n - 1)); };
  function fitTo(B, px, full) {
    const v = iv(), V = v.THREE.Vector3, m = B.getCenter(new V()), tn = Math.tan(38 * Math.PI / 360), asp = innerWidth / Math.max(1, innerHeight), P = []; let d = 0;
    for (const x of [B.min.x, B.max.x]) for (const y of [B.min.y, B.max.y]) for (const z of [B.min.z, B.max.z]) P.push(new V(x, y, z).sub(m));
    for (let i = 0; i <= 8; i++) { const a = full ? i / 8 * Math.PI : A0 + SW * (i / 4 - 1), f = new V(Math.sin(a) * Math.cos(EL), Math.sin(EL), Math.cos(a) * Math.cos(EL)), r = new V(Math.cos(a), 0, -Math.sin(a)), u = new V().crossVectors(f, r);
      for (const p of P) { const w = p.dot(f); d = Math.max(d, w + Math.abs(p.dot(u)) / (tn * 0.94), w + Math.abs(p.dot(r)) / (tn * asp * px)); } }
    return { m, d, off: (1 - px) / 2 * 0.8 };
  }
  let whole = null;                                             // 온전한 모습의 상자 (벌어진 동안 재면 커지므로 처음 한 번)
  function boxOf(open) {
    if (!open && whole) return whole;
    const v = iv(), B = new v.THREE.Box3(), b = new v.THREE.Box3(), L = v.meta.levels; v.model.updateMatrixWorld(true);
    if (open) { const R = new v.THREE.Box3(); v.model.traverse((o) => { if (o.isMesh && /__(floor|slab|wall|stair)(__|$)/.test(o.name)) { b.setFromObject(o); R.union(b); } }); v.model.traverse((o) => { if (D === "I" && o.isMesh && /__shell__/.test(o.name)) { b.setFromObject(o); R.union(b); } }); if (!R.isEmpty()) { R.min.x -= 0.6; R.min.z -= 0.6; R.max.x += 0.6; R.max.z += 0.6; R.min.y = L[0].fl - 0.6; R.max.y = L[L.length - 1].fl + 1.6 + gapOf() * (L.length - 1); return R; } }
    v.model.traverse((o) => { if (!o.isMesh || /__cap/.test(o.name)) return; b.setFromObject(o); B.union(b); }); return (whole = B);
  }
  const aim = (o) => { const f = fitTo(boxOf(o), o ? PX : 0.84, !o); from = cur || f; want = f; k0 = performance.now(); };
  function setOpened(o) {
    if (playing() || (o && !gapOf())) return; opened = o; const G = gapOf();
    if (o) { $("cut-explode").click(); setGap(0); aim(true); const s0 = performance.now(), step = () => { if (!shown || playing() || !opened) return; const k = Math.min(1, (performance.now() - s0) / 2000), e = 1 - (1 - k) ** 3; setGap(Math.max(0.02, G * e)); if (k < 1) requestAnimationFrame(step); }; step(); send({ open: true }); }
    else { aim(false); const s0 = performance.now(), g0 = iv().state.gap, step = () => { if (!shown || playing() || opened) return; const k = Math.min(1, (performance.now() - s0) / 1100), e = k * k * (3 - 2 * k); setGap(g0 * (1 - e)); if (k < 1) requestAnimationFrame(step); else { $("cut-none").click(); draw(performance.now()); } }; step(); send({ open: false }); }
  }
  function draw(now) {
    const v = iv(), c = v.cam, t = v.controls.target, dt = Math.min(0.05, Math.max(0, (now - prev) / 1000)); prev = now; if (!want) return;
    const k = Math.min(1, (now - k0) / 1900), e = k * k * (3 - 2 * k); cur = { m: from.m.clone().lerp(want.m, e), d: from.d + (want.d - from.d) * e, off: from.off + (want.off - from.off) * e };
    if (opened) { const g = A0 + SW * Math.sin(now * 0.0003), df = Math.atan2(Math.sin(g - ang), Math.cos(g - ang)); ang += df * Math.min(1, dt * 1.6); } else ang += dt * 0.16;
    t.copy(cur.m); c.position.set(t.x + Math.sin(ang) * Math.cos(EL) * cur.d, t.y + Math.sin(EL) * cur.d, t.z + Math.cos(ang) * Math.cos(EL) * cur.d); c.near = Math.max(0.5, cur.d * 0.2); const w = innerWidth, h = innerHeight; c.setViewOffset(w, h, w * cur.off, 0, w, h); v.controls.update();
  }
  function spin(now) { if (!shown) return; requestAnimationFrame(spin); const v = iv(); if (playing() || !v.controls?.enabled) return; if (now - touch < 5000) { prev = now; return; } draw(now); }
  addEventListener("resize", () => { if (shown && ready === 2 && !playing()) setTimeout(() => { cur = null; aim(opened); }, 60); });
  setInterval(() => {
    const v = iv(), ms = $("msg");
    if (!err && ms && /못했습니다/.test(ms.textContent)) { err = true; send({ error: ms.textContent }); }
    if (!v || ms || !v.model || !v.meta || !v.controls) return;
    if (ready < 2) { ready++; if (ready === 2) { const T = v.TR; send({ ready: true, name: T?.T?.name || (v.meta.ride ? "유리 통로와 탑을 타고 오르기" : ""), dur: T ? Math.round(T.dur) : v.meta.ride ? 177 : 0, levels: v.meta.levels.length, ride: !!v.meta.ride, cuts: [...v.meta.levels.map((l) => ({ id: "L" + l.i, t: l.fl < -0.5 ? `지하층` : `${l.i}층`, n: l.name || "" })), ...(v.meta.sections || []).map((s) => ({ id: "S" + s.id, t: `단면 ${s.id}`, n: "세로로 자른 모습" }))] }); if (shown) go(); } return; }
    const p = playing(), st = v.state.tour || v.state.ride, key = p + (st?.done ? "!" : ""); if (key !== was) { was = key; send({ play: p, done: !!st?.done }); }
  }, 150);
  // 평면의 긴 쪽을 창의 긴 쪽에 맞춤 (왼쪽 세로 창에서는 가로로 긴 평면을 세움 — 2026-12-12)
  function lay() { const v = iv(), c = v.cam, t = v.controls?.target; if (!c?.isOrthographicCamera || !t) return; const B = new v.THREE.Box3(); if (window.__planFix && v.box) B.copy(v.box); else v.model.traverse((o) => { if (o.isMesh && o.visible && !/__cap/.test(o.name)) { const b = new v.THREE.Box3().setFromObject(o); B.union(b); } }); if (B.isEmpty()) return;
    const s = B.getSize(new v.THREE.Vector3()), m = B.getCenter(new v.THREE.Vector3()); const asp = innerWidth / Math.max(1, innerHeight); if ((s.z > s.x) === (asp < 1) || Math.max(s.x, s.z) < Math.min(s.x, s.z) * 1.15) return; let w = s.z / 2 + 1.5, h = s.x / 2 + 1.5; { const p = v.labelPad?.() || 0; if (p) w *= innerWidth / Math.max(60, innerWidth - 2 * p); } if (w / h > asp) h = w / asp; else w = h * asp;
    t.set(m.x, t.y, m.z); c.position.set(m.x, c.position.y, m.z); c.up.set(-1, 0, 0); c.lookAt(t); c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.updateProjectionMatrix(); v.controls.update(); v.controls.dispatchEvent({ type: "change" }); }
  function go() { opened = false; if (iv().state.cut !== null) $("cut-none").click(); cur = null; ang = A0 - 0.5; aim(false); requestAnimationFrame(spin); }
  addEventListener("message", (e) => {
    const m = e.data; if (!m || m.iv !== 1 || !m.cmd || e.source !== parent) return;
    if (m.cmd === "show") { const s0 = shown; shown = true; if (ready === 2 && !s0) go(); }
    else if (m.cmd === "hide") { shown = false; if (playing()) $("rExit").click(); }
    else if (ready < 2) return;
    else if (m.cmd === "draw") { drawing = true; shown = false; iv().cam.clearViewOffset?.(); $("cut-" + m.cut)?.click(); $("vdraw").click(); if (/^L/.test(m.cut)) lay(); }   // 도면처럼 보기 (층 평면 · 단면)
    else if (m.cmd === "play") { if (!playing()) { iv().cam.near = 0.1; iv().cam.clearViewOffset(); $("rideBtn").click(); } }
    else if (m.cmd === "stop") { if (playing()) { $("rExit").click(); shown = true; setTimeout(() => { if (!playing()) { cur = null; touch = -1e9; aim(opened); } }, 140); } }
    else if (m.cmd === "toggle") { if (shown) { touch = -1e9; setOpened(!opened); } }
    else if (m.cmd === "pause") { if (playing()) $("rPlay").click(); }
  });
  // 끌기 = 돌려 보기(5초 뒤 다시 저절로 돎) · 그냥 누르기 = 층 분해 ↔ 합치기 (보기 화면의 실 고르기 · 실 위 강조는 안 씀)
  let down = null;
  addEventListener("wheel", (e) => { if (!playing() && !drawing) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
  addEventListener("pointerdown", (e) => { down = drawing || playing() ? null : [e.clientX, e.clientY]; }, true);
  addEventListener("pointermove", (e) => { if (playing()) return; if (!e.buttons) { e.stopImmediatePropagation(); return; } if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) touch = performance.now(); }, true);
  addEventListener("pointerup", (e) => {
    if (!down || playing()) return; const d = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null; if (d > 5 || e.button !== 0) return;
    e.stopImmediatePropagation(); e.target.dispatchEvent(new PointerEvent("pointercancel", { pointerId: e.pointerId, pointerType: e.pointerType, bubbles: true })); touch = -1e9; if (shown && ready === 2) setOpened(!opened);
  }, true);
  // 모형을 눌러 초점이 이쪽에 와도 발표 조작(Space · → · Esc · V …)이 되게 넘김
  addEventListener("keydown", (e) => { if (e.ctrlKey || e.altKey || e.metaKey || /^F\d+$/.test(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) send({ key: e.key }); }, true);
})();
