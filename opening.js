// 발표 첫 화면 (film.js 의 날짜 판 자리) — 화살표 리본이 섞여 돌다가 트리거(클릭 · SPACE)에 MAKES → 회색 길 → 영화. 장면은 opening_scene.js.
//   일꾼(Worker) + OffscreenCanvas 로 그림: 첫 화면이 도는 동안 화면 쓰레드는 세계(지형 · 물리 · 마을 …)를 지으며 자주 멈추기 때문.
//   일꾼이 안 되면 화면 쓰레드에서, 그것도 안 되면 onFail (예전 날짜 판).
const CSS = `
#film .op-cv{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:9;background:#030304;clip-path:inset(0 0 0 0 round 0px / 0px);transition:clip-path 1.45s cubic-bezier(.62,0,.22,1),opacity 1.1s}
#film.crt .op-cv.tv{clip-path:inset(6vh 6.5vw 6vh 6.5vw round 4.2vw / 7.5vh)}
#film .op-cv.out{opacity:0}
#film .op-hint{position:absolute;left:0;right:0;bottom:6.5vh;text-align:center;z-index:10;font-size:13px;letter-spacing:.34em;color:rgba(38,40,44,.66);opacity:0;transition:opacity 1.2s;pointer-events:none}
#film .op-hint.on{opacity:1}
#film .op-hint.on span{animation:ophint 2.8s ease-in-out infinite}
@keyframes ophint{50%{opacity:.4}}
#film.op .fm-load{opacity:0}
`;
const DEF = {
  hint: "클릭 · SPACE 시작",
};
export function startOpening({ host, cfg = {}, onCut, onFail, isReady = () => true }) {
  if (!document.getElementById("op-css")) { const st = document.createElement("style"); st.id = "op-css"; st.textContent = CSS; document.head.append(st); }
  const conf = { ...DEF, ...cfg };
  const mk = () => { const c = document.createElement("canvas"); c.className = "op-cv"; return c; };
  let cv = mk(), worker = null, ctl = null, transferred = false, pendingGo = false;
  host.append(cv); host.classList.add("op");
  const hint = document.createElement("div"); hint.className = "op-hint"; hint.innerHTML = `<span>${conf.hint}</span>`; host.append(hint);
  // buildP: 첫 화면이 뜨고 조금 뒤 풀림 — main.js 가 그때까지 GPU 를 쓰는 세계 짓기를 미룸 (같은 GPU 쓰레드라 첫 화면이 멈칫함 — 기다리는 화면에서 짓고, 트리거 뒤 글자 · 길은 다 지은 뒤에)
  let buildRes; const buildP = new Promise((r) => { buildRes = r; });
  const st = window.__opening = { mode: "", ready: false, formed: false, cut: false, gone: false, stats: [], buildP };
  // 안내: 세계가 아직이면 '세계를 짓는 중', 다 되면 '클릭 · SPACE 시작', 그 전에 눌렀으면 '준비되면 바로 시작'
  let waiting = false;
  const hintTick = setInterval(() => { if (st.gone) return clearInterval(hintTick); if (!st.ready) return;
    const show = !st.go && !st.cut; hint.classList.toggle("on", show);
    if (show) hint.firstChild.textContent = waiting ? "준비되면 바로 시작합니다 …" : isReady() ? conf.hint : "세계를 짓는 중 …"; }, 300);
  const size = () => ({ w: innerWidth, h: innerHeight, dpr: Math.min(devicePixelRatio || 1, 2) });
  const onResize = () => { const s = size(); if (worker) worker.postMessage({ type: "resize", ...s }); else ctl?.resize(s.w, s.h, s.dpr); };
  addEventListener("resize", onResize);
  function emit(type, p = {}) {
    if (st.gone) return;
    if (type === "ready") { st.ready = true; console.log("[발표] 첫 화면 —", st.mode, JSON.stringify(p)); setTimeout(buildRes, 1500); if (pendingGo) send("go"); }
    else if (type === "formed") st.formed = true;
    else if (type === "cut") { if (st.cut) return; st.cut = true; hint.classList.remove("on"); host.classList.remove("op"); cv.classList.add("tv"); onCut?.();
      setTimeout(() => cv.classList.add("out"), 1150); setTimeout(() => dispose(), 2500); }
    else if (type === "stats") { st.stats.push(p); if (st.stats.length > 90) st.stats.shift(); }
    else if (type === "fail") fallback(p.msg);
  }
  const send = (type) => { if (worker) worker.postMessage({ type }); else if (type === "go") ctl?.go(); };
  async function runMain(data, why) {
    if (worker) { try { worker.terminate(); } catch { /* */ } worker = null; }
    if (why) console.warn("[발표] 첫 화면을 일꾼에서 못 그림 — 화면 쓰레드에서", why);
    if (transferred) { const nc = mk(); cv.replaceWith(nc); cv = nc; transferred = false; }
    st.mode = "main";
    try { const m = await import("./opening_scene.js"); if (st.gone) return; const s = size(); ctl = await m.createOpening(cv, { ...s, ...data }, emit); if (pendingGo) ctl.go(); }
    catch (e) { console.warn("[발표] 첫 화면을 못 그림 — 예전 날짜 판으로", e); fail(); }
  }
  let dataP = null, triedMain = false;
  async function fallback(why) { if (triedMain || st.gone) return; triedMain = true; runMain(await dataP, why); }
  function fail() { dispose(); onFail?.(); }
  dataP = Promise.resolve({ cfg: { seed: conf.seed } });
  (async () => {
    let data; try { data = await dataP; } catch (e) { console.warn("[발표] 첫 화면 자료 실패", e); return fail(); }
    if (st.gone) return;
    if (conf.worker !== false && !/[?&]opw=0/.test((window.__MQ ?? location.search)) && cv.transferControlToOffscreen && window.Worker) {   // 주소 ?opw=0 = 일꾼 없이 (시험용)
      try {
        const off = cv.transferControlToOffscreen(); transferred = true;
        worker = new Worker(new URL("./opening_worker.js", import.meta.url), { type: "module" });
        worker.onmessage = (e) => { const m = e.data; if (m.type === "fail" && st.ready) return; emit(m.type, m); };
        worker.onerror = (e) => { if (!st.ready) fallback(e.message || "worker error"); };
        st.mode = "worker"; worker.postMessage({ type: "init", canvas: off, ...size(), ...data }, [off]);
        return;
      } catch (e) { return fallback(String(e)); }
    }
    triedMain = true; runMain(data);
  })();
  function dispose() {
    if (st.gone) return; st.gone = true; buildRes(); clearInterval(hintTick); removeEventListener("resize", onResize);
    if (worker) { const w = worker; worker = null; try { w.postMessage({ type: "stop" }); } catch { /* */ } setTimeout(() => { try { w.terminate(); } catch { /* */ } }, 400); }
    ctl?.stop(); ctl = null; cv.remove(); hint.remove(); host.classList.remove("op");
  }
  return {
    go() { if (st.gone || st.go) return; st.go = pendingGo = true; waiting = false; hint.classList.remove("on"); if (st.ready) send("go"); },
    wait(on) { waiting = !!on; },
    dispose,
    get formed() { return st.formed; }, get ready() { return st.ready; }, get cut() { return st.cut; },
  };
}
