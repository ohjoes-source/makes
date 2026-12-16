// 동 설명 (2026-12-08 사용자): 발표 투어에서 동에 멈추면 ① 예전처럼 실제 장소 사진을 같은 각도로 겹쳐 보여 줌(tour.js PH) → ② 동을 가운데 두고 천천히 도는 동안
//   오른쪽 공중에 그 동의 모형(온전한 모습)을 띄우고, 모형을 누르면(또는 Enter) 층이 벌어짐 — 다시 누르면 합쳐짐 → ③ 빨간 단추(V) = 그 동의 핵심 시설 내부 영상을 화면 가득(끝나면 저절로 돌아옴 · Esc).
//   · 모형 = 메인 세션의 보기 화면(print/도면/내부계획/보기/index.html)을 바탕 없는 iframe 으로 (서버 /viewer/ · viewer_bridge.js). 주소의 localhost ↔ 127.0.0.1 을 바꿔 다른 프로세스에서 돌게 — 읽는 동안 세계가 안 멈춤.
//   · 설명하는 동안 저절로 넘어가지 않음: Space · → = 사진 건너뛰기 → 다음 동. 영상이 화면을 덮은 동안은 세계를 안 그림. 발표.json "split": false(또는 stops[].split: false) · 주소 ?split=0 이면 끔.
const CSS = `
#split{position:fixed;inset:0;z-index:32;pointer-events:none;font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif;color:#fff;--red:#d9433f}
#split .md{position:absolute;right:0;top:5vh;width:min(36vw,80vh);height:73vh;opacity:0;transform:translateY(5vh);transition:opacity .5s,transform .5s}
#split.on .md{opacity:1;transform:none;pointer-events:auto;transition:opacity 1.1s,transform 1.5s cubic-bezier(.16,.8,.2,1)}
#split .bg{position:absolute;inset:-9vh -7vw -9vh -7vw;background:radial-gradient(closest-side,rgba(226,233,239,.40),rgba(226,233,239,.30) 45%,rgba(226,233,239,.10) 76%,transparent);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);-webkit-mask-image:radial-gradient(closest-side,#000 52%,transparent);mask-image:radial-gradient(closest-side,#000 52%,transparent);pointer-events:none}
#split.full .bg{display:none}
#split iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;opacity:0;transition:opacity .8s;background:transparent;color-scheme:normal}
#split iframe.ok{opacity:1}
#split .wait{position:absolute;inset:0;display:grid;place-items:center;font-size:1.8vh;text-shadow:0 1px 6px rgba(0,0,0,.7)}
#split button{font:inherit;cursor:pointer;border:0}
#split .bar{position:absolute;left:2.4vh;top:2.4vh;z-index:4;display:none;gap:1vh}
#split .bar button{padding:1.1vh 1.9vh;border-radius:99vh;background:rgba(16,18,22,.62);color:#fff;font-size:1.7vh;font-weight:600}
#split .bar button:hover{background:rgba(16,18,22,.82)}
#split.full .bar{display:flex}
#split.full .md{inset:0;width:100%;height:100%;background:#000;transition:none}
#split.inplace .bg,#split.inplace:not(.full) .wait{display:none}
#split.inplace:not(.full) iframe{visibility:hidden}
#split.inplace.on:not(.full) .md{pointer-events:none}
#split video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;display:none}
#split.full video{display:block}
#split.full{pointer-events:auto;cursor:none}#split.full.mv{cursor:default}
#split.full .bar{opacity:0;transition:opacity .25s}#split.full.mv .bar{opacity:1}
body.vid-on>*:not(#split):not(canvas){visibility:hidden!important}
#plan{position:fixed;left:1.8vw;top:15vh;width:24.8vw;height:56vh;z-index:34;background:#fafaf8;border-radius:3px;box-shadow:0 8px 30px rgba(0,0,0,.28);overflow:hidden;opacity:0;transform:translateX(-14px);pointer-events:none;transition:opacity .3s,transform .4s,width .35s;font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif;color:#1d2226}
body.plan-on #card{opacity:0!important}#plan.sec{width:38.5vw}#plan:not(.sec) nav.many span{padding:.5vh .24vw;font-size:1.2vh;letter-spacing:-.03em}#plan.on{opacity:1;transform:none;pointer-events:auto}#plan iframe{position:absolute;left:0;top:7.2vh;width:100%;height:43.6vh;border:0;background:transparent;color-scheme:normal;opacity:0;transition:opacity .35s}#plan iframe.ok{opacity:1}#plan.pic iframe{display:none}#plan .pic{position:absolute;left:.8vw;right:.8vw;top:7.2vh;height:43.8vh}#plan .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity .25s}#plan .pic img.on{opacity:1}#plan .pic img.fl{transition:none;z-index:2}
#plan h3{position:absolute;left:1.2vw;right:7.5vw;top:1.9vh;margin:0;font-size:2.2vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:800;letter-spacing:-.01em}#plan h3 small{display:block;margin:.5vh 0 0;font-size:1.5vh;overflow:hidden;text-overflow:ellipsis;font-weight:500;color:#5c656c}
#plan nav{position:absolute;left:.6vw;right:.6vw;bottom:.9vh;display:flex;flex-wrap:wrap;justify-content:center;gap:0 .1vw}#plan nav span{padding:.5vh .5vw;font-size:1.45vh;white-space:nowrap;font-weight:600;color:#7b858b;border-bottom:3px solid transparent;cursor:pointer}#plan nav span.on{color:#d9433f;border-color:#d9433f}
#plan .wt{position:absolute;inset:0;display:grid;place-items:center;font-size:2vh;color:#5c656c;pointer-events:none}#plan .kk{position:absolute;right:1.1vw;top:2.2vh;font-size:1.3vh;color:#8a9399}#plan .nmtog{position:absolute;right:1.1vw;top:4.8vh;padding:.35vh .8vw;font:600 1.4vh "Pretendard","Malgun Gothic",sans-serif;color:#5c656c;background:transparent;border:1px solid #c3c9cc;border-radius:20px;cursor:pointer}#plan .nmtog.on{color:#fff;background:#d9433f;border-color:#d9433f}#plan .nmtog::before{content:"끔 · ";font-weight:500}#plan .nmtog.on::before{content:"켬 · "}
#split .fade{position:absolute;inset:0;z-index:5;background:#000;opacity:0;pointer-events:none;transition:opacity .16s}
#split .fade.on{opacity:1}
`;

export function createDongSplit({ videos = {}, stops, tour, dongOpen = null, canvas = null, inplace = false, enabled = true, isTour, night = () => 0, onReverse = null }) {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  const el = document.createElement("div"); el.id = "split"; el.setAttribute("aria-label", "동 모형"); el.classList.toggle("inplace", inplace);
  el.innerHTML = `<section class="md"><div class="bg"></div><div class="wait">모형을 불러오는 중…</div><iframe title="동 모형 — 누르면 층이 벌어집니다" allowtransparency="true"></iframe><video muted playsinline preload="auto"></video>
      <div class="bar"><button type="button" data-a="back">← 설명으로 (Esc)</button><button type="button" data-a="pause">멈춤 (Space)</button></div></section><div class="fade"></div>`;
  document.body.append(el);
  const q = (s) => el.querySelector(s), ifr = q("iframe"), fade = q(".fade"), wait = q(".wait"), vid = q("video"); vid.muted = true;
  const host = location.hostname === "localhost" ? "127.0.0.1" : location.hostname === "127.0.0.1" ? "localhost" : location.hostname, base = `${location.protocol}//${host}${location.port ? ":" + location.port : ""}`;
  const S = { dong: null, info: null, idx: -1, on: false, video: false, paused: false, busy: false };
  const post = (cmd) => ifr.contentWindow?.postMessage({ iv: 1, cmd }, "*");
  const has = (sp) => !!(enabled && sp && sp.split !== false && sp.photo && sp.dong && sp.dong !== "J");
  const setOpen = (v) => { S.opened = v; }, vidShow = () => {};   // (내부 영상 단추는 뺌 — V 키만, 2026-12-12 사용자)
  function prepare(sp) {                                        // 그 동의 영상(· 모형)을 미리 (이동하는 동안)
    if (!has(sp)) return;
    if (S.dong !== sp.dong) { S.dong = sp.dong; S.info = null; setOpen(false); const u = videos[sp.dong]; if (u) { vid.src = u; vid.load(); } else vid.removeAttribute("src"); }
    if (inplace || S.frame === sp.dong) return;                 // 실제 건물이 열리는 방식이면 모형 화면(iframe)은 안 띄움 (그래픽카드를 같이 써서 끊겼음)
    S.frame = sp.dong; ifr.classList.remove("ok"); wait.textContent = "모형을 불러오는 중…"; wait.style.display = ""; ifr.src = `${base}/viewer/index.html?d=${sp.dong}&c=all`;
  }
  function show(sp) { prepare(sp); if (S.on) return; S.on = true; el.classList.add("on"); setOpen(false); vidShow(); if (!inplace) post("show"); }
  function hide() { if (!S.on) return; S.on = false; S.video = false; S.busy = false; vid.pause(); document.body.classList.remove("vid-on"); fade.classList.remove("on"); el.classList.remove("on", "full"); post("hide"); vidShow(); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 내부 영상 = 미리 뽑아 둔 mp4 (2026-12-09 사용자: 느림 → 바로바로 · UI 는 모두 숨김). 실 이름 · 설명은 영상 안에 있음
  async function video(on) {
    if (S.busy || !S.on || on === S.video || (on && !videos[S.dong])) return;
    S.busy = true; fade.classList.add("on");
    if (on) { try { vid.currentTime = 0; await vid.play(); } catch { /* 아직 못 틀면 화면만 먼저 */ } } else vid.pause();
    await sleep(170); if (!S.on) { S.busy = false; return; }
    el.classList.toggle("full", on); document.body.classList.toggle("vid-on", on); el.classList.remove("mv"); S.video = on; vidShow(); S.paused = false; q('[data-a="pause"]').textContent = "멈춤 (Space)";
    fade.classList.remove("on"); S.busy = false; window.focus();
  }
  function pause() { if (!S.video) return; S.paused = !S.paused; q('[data-a="pause"]').textContent = S.paused ? "계속 (Space)" : "멈춤 (Space)"; if (S.paused) vid.pause(); else vid.play().catch(() => 0); }
  vid.addEventListener("ended", () => { if (S.video) video(false); });
  let mvT = 0; el.addEventListener("pointermove", () => { if (!S.video) return; el.classList.add("mv"); clearTimeout(mvT); mvT = setTimeout(() => el.classList.remove("mv"), 1600); });

  window.addEventListener("message", (e) => {
    const m = e.data; if (!m || m.iv !== 1 || e.source !== ifr.contentWindow) return;
    if (m.key) { window.dispatchEvent(new KeyboardEvent("keydown", { key: m.key, bubbles: true, cancelable: true })); return; }
    if (m.d !== S.dong) return;
    if (m.error) wait.textContent = m.error;
    if (m.ready) { S.info = m; wait.style.display = "none"; ifr.classList.add("ok"); S.canOpen = m.levels >= 2 && !m.ride; vidShow(); if (S.on && !inplace) post("show"); }
    if ("open" in m) setOpen(m.open);
  });
  const toggle = () => { if (!inplace) return post("toggle"); const o = dongOpen.toggle(); if (o != null) { S.want = false; setOpen(o); } else S.want = true; };   // (아직 모형을 읽는 중이면 다 읽는 대로 열림)
  // X = 도면처럼 보기 (2026-12-12 사용자: 보기 방식 바꾸기 대신 내부 모형 보기의 '도면처럼' → 화면 가득 말고 왼쪽에 그림으로 표시한 크기만큼) — 흰 창에 층마다 평면 → 단면 A · B …, ← → 로 넘기고 X · Esc 로 닫음. 동은 오른쪽에서 그대로 보이고 Space 는 투어 차례대로, 층을 하나씩 밝히는 동안에는 도면도 그 층으로.
  //   그리는 것은 내부 모형 보기(/viewer/)라 실 이름 · 면적 · 잘린 벽이 그대로
  //   그림은 미리 뽑아 둔 것(present/tools/plan_shots.py → 발표/단면/plan_*.jpg) — 누르면 바로 뜨고 세계가 안 느려짐. 그림이 없는 동만 내부 모형 보기를 띄움
  const PL = { el: null, ifr: null, d: null, list: [], i: 0, on: false, ready: false, pics: null };
  fetch("/data/발표/구운빛/도면보기.json").then((r) => (r.ok ? r.json() : null)).then((j) => { PL.pics = j; }).catch(() => 0);
  const picOf = (c) => { const b = PL.el.querySelector(".pic"), W = b.clientWidth || 1, H = b.clientHeight || 1; let best = null; const im = c.im || {}, nx = PL.lbl === false && (im.px || im.lx); for (const [kk, q] of Object.entries(im)) { if (kk === "fl" || (kk.length > 1) !== !!nx) continue; const k = Math.min(W / q[1], H / q[2]); if (!best || k > best.k) best = { k, kk, u: "/data/발표/" + q[0] }; } return best; };
  function planGo(i) { PL.i = Math.max(0, Math.min(PL.list.length - 1, i)); const it = PL.list[PL.i]; if (!it) return; PL.el.classList.toggle("sec", it.id?.[0] === "S" && !!it.im);      // 단면은 실 이름이 읽히게 창을 넓힘 (층 평면으로 돌아오면 원래 폭)
   
    if (it.im) { const b = PL.el.querySelector(".pic"), bb = picOf(it), u = bb?.u, fu = it.im.fl?.[bb?.kk[0]]?.[0], im = new Image(), tk = (PL.tk = (PL.tk || 0) + 1); im.alt = `${PL.d}동 ${it.t} 도면`; im.onload = () => { if (tk !== PL.tk) return; const old = [...b.children]; b.append(im); PL.fl = null; if (fu) { const f = new Image(); f.className = "fl"; f.alt = ""; f.src = "/data/발표/" + fu; f.style.opacity = 0; b.append(f); PL.fl = f; } im.getBoundingClientRect(); im.classList.add("on"); for (const o of old) { o.classList.remove("on"); setTimeout(() => o.remove(), 260); } PL.el.querySelector(".wt").textContent = ""; }; im.src = u; for (const q of [PL.list[PL.i + 1], PL.list[PL.i - 1]]) if (q?.im) { new Image().src = picOf(q)?.u; const f = q.im.fl?.[picOf(q)?.kk[0]]; if (f) new Image().src = "/data/발표/" + f[0]; } }
    else PL.ifr.contentWindow?.postMessage({ iv: 1, cmd: "draw", cut: it.id }, "*");
    const sm = document.createElement("small"); sm.textContent = String(it.n || "").replace(/\s*\(?\bD\d+\)?/g, ""); PL.el.querySelector("h3").replaceChildren(`${PL.d}동 ${it.t}`, sm); [...PL.el.querySelectorAll("nav span")].forEach((x, k) => x.classList.toggle("on", k === PL.i)); }
  function planLbl() { PL.lbl = !PL.lbl; PL.el.querySelector(".nmtog").classList.toggle("on", PL.lbl); if (PL.list[PL.i]?.im) planGo(PL.i); else { const d = PL.ifr.contentDocument?.getElementById("tLbl"); if (d && d.checked !== PL.lbl) d.click(); } }   // 실 이름표 켜고 끄기 (2026-12-13 사용자)
  function planList(cuts) { PL.ready = true; PL.list = cuts; PL.hl = -1; const nav = PL.el.querySelector("nav"); nav.innerHTML = ""; nav.classList.toggle("many", cuts.length > 8); cuts.forEach((c, k) => { const b = document.createElement("span"); b.textContent = c.t; b.onclick = (ev) => { ev.stopPropagation(); planGo(k); }; nav.append(b); }); planGo(0); }
  function plan(on, d = S.dong) {
    if (!on) { PL.on = false; PL.el?.classList.remove("on"); document.body.classList.remove("plan-on"); window.focus(); return; }
    if (d === "G") return;
    if (!PL.el) { const e = document.createElement("div"); e.id = "plan"; e.innerHTML = `<iframe title="도면처럼 보기"></iframe><div class="pic"></div><h3></h3><div class="kk">← → 넘기기 · N 실명 · X 닫기</div><button class="nmtog on" type="button">실명</button><div class="wt"></div><nav></nav>`; document.body.append(e); PL.el = e; PL.ifr = e.querySelector("iframe"); PL.lbl = true; e.querySelector(".nmtog").onclick = (ev) => { ev.stopPropagation(); planLbl(); }; }
    if (PL.lbl !== true) { PL.lbl = true; PL.el.querySelector(".nmtog").classList.add("on"); if (PL.d === d && PL.list[PL.i]?.im) planGo(PL.i); }   // 실명은 늘 켜진 채로 열림 (2026-12-15)
    PL.on = true; PL.el.classList.add("on"); document.body.classList.add("plan-on");
    if (PL.d !== d) { PL.d = d; PL.ready = false; PL.list = []; PL.i = 0; PL.ifr.classList.remove("ok"); PL.el.querySelector(".pic").innerHTML = ""; PL.el.querySelector(".wt").textContent = "도면을 불러오는 중…"; PL.el.querySelector("nav").innerHTML = ""; PL.el.querySelector("h3").textContent = `${d}동`; const c = PL.pics?.[d]; PL.el.classList.toggle("pic", !!c); if (c) planList(c); else PL.ifr.src = `${base}/viewer/index.html?d=${d}&c=1&v=draw`; }
  }
  window.addEventListener("message", (e) => { const m = e.data; if (!m || m.iv !== 1 || !PL.ifr || e.source !== PL.ifr.contentWindow) return;
    if (m.key) { window.dispatchEvent(new KeyboardEvent("keydown", { key: m.key, bubbles: true, cancelable: true })); return; }
    if (m.error) PL.el.querySelector(".wt").textContent = m.error;
    if (m.ready && m.cuts && !PL.ready) { PL.el.querySelector(".wt").textContent = ""; planList(m.cuts); setTimeout(() => PL.ifr.classList.add("ok"), 260); } });
  if (canvas) {                                      // 건물을 누르면 열림 (끌기는 아님)
    let dn = null; canvas.addEventListener("pointerdown", (e) => { dn = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", (e) => { if (inplace && S.on && !S.video && dn && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) < 6 && dongOpen.hit(e)) toggle(); dn = null; });
    canvas.addEventListener("pointermove", (e) => { if (isTour()) canvas.style.cursor = inplace && S.on && dongOpen.hit(e) ? "pointer" : ""; });
  }
  q(".bar").addEventListener("click", (e) => { const a = e.target.closest?.("[data-a]")?.dataset.a; if (a === "back") video(false); else if (a === "pause") pause(); });

  // 둥지를 떠날 때는 늘 걸어 나가 플랫폼에 탐 (2026-12-12: 다시 조립되는 4초 사이에 Space 를 한 번 더 누르면 그대로 이동 구간으로 넘어가 플랫폼 안 둘러보기가 통째로 빠졌음)
  function walkOut() { const d = stops[S.idx]?.dong; S.gone = true; dongOpen.release?.(); Promise.resolve(onReverse(d)).then((ok) => { if (!ok) tour.next(); }); }
  return {
    enabled, has, state: S, plan: PL, openPlan: plan,
    // 매 장: 띄우고 거두기를 정하고, 내부 영상이 화면을 다 덮었으면 true (세계를 안 그림)
    update(dt) {
      if (!enabled) return false;
      const ts = tour.state;
      if (PL.on && isTour()) { if (ts.phase !== "hold" || stops[ts.stop]?.dong !== PL.d) plan(false); else if (PL.ready && inplace) { const k = dongOpen.hlIndex?.() ?? -1; if (k >= 0 && k !== PL.hl && k < PL.list.length) planGo(k); PL.hl = k; if (PL.fl) { const a = k >= 0 && k === PL.i ? dongOpen.flash() : 0; if (a !== PL.fa) { PL.fa = a; PL.fl.style.opacity = a.toFixed(3); } } } }
      // 층이 벌어지면 왼쪽에 도면이 저절로 뜨고, 다시 합쳐지면 저절로 닫힘 (X 로 닫았으면 그 동에서는 다시 안 띄움) — 2026-12-15 사용자
      if (inplace && isTour() && S.on && !S.video) { const o = dongOpen.state; if (o.open && o.p > 0.5 && !PL.on && !S.planOff && S.dong !== "G") { plan(true, o.d); S.auto = true; } else if (!o.open && S.auto) { if (PL.on) plan(false); S.auto = false; } }
      if (!isTour()) { if (PL.on) plan(false); hide(); S.idx = -1; if (inplace) dongOpen.update(null, dt); return false; }
      if (inplace) { const h = ts.phase === "hold" && has(stops[ts.stop]) && stops[ts.stop].dong !== "G"; const nx = stops[ts.stop + 1], cov = !stops[ts.stop]?.photo || ts.t > 3.4; if (ts.phase === "hold" && cov && (!h || dongOpen.state.ready) && nx && has(nx) && nx.dong !== "G") dongOpen.load(nx.dong); dongOpen.update(h ? stops[ts.stop].dong : null, S.video ? 0 : dt, cov);   // 다음 동 모형은 사진이 화면을 덮은 동안 미리 (이동 중 · 막 도착했을 때 끊기지 않게)
      }
      if (ts.phase === "travel" && ts.t > 0.8) prepare(stops[ts.leg]);
      const i = ts.phase === "hold" ? ts.stop : -1;
      if (S.want && S.on && !S.opened) toggle();
      if (S.rev && dongOpen.state.p <= 0.001) { S.rev = false; walkOut(); }
      if (i !== S.idx) { hide(); S.want = false; S.lit = false; S.closed = false; S.gone = false; S.planOff = false; S.auto = false; S.idx = i; if (i >= 0) prepare(stops[i]); }
      if (i < 0 || !has(stops[i])) return false;
      ts.t = Math.min(ts.t, 17);                                 // 저절로 다음 동으로 넘어가지 않음 (Space · → 로)
      if (ts.photoOut && !ts.photoPin && !ts.editing) { if (ts.t > 8.3) show(stops[i]); } else hide();
      const dim = S.video ? 1 : Math.round((0.92 - 0.3 * Math.min(1, night())) * 20) / 20; if (dim !== S.dim) { S.dim = dim; ifr.style.filter = dim < 1 ? `brightness(${dim})` : ""; }   // 세계의 밝기에 맞춰 (저녁 · 밤)
      return S.video && !S.busy;
    },
    // 투어 단축키보다 먼저: 처리했으면 true
    key(e) {
      if (PL.on && isTour()) { const q = e.key.toLowerCase(); if (q === "x" || q === "escape") { S.planOff = true; plan(false); } else if (q === "n") planLbl(); else if (e.key === "ArrowRight") planGo(PL.i + 1); else if (e.key === "ArrowLeft") planGo(PL.i - 1); else if (q !== " " && q !== "enter" && q !== "pagedown" && q !== "v") return /^[1-9]$/.test(e.key) ? (planGo(+e.key - 1), true) : false; else { if (q === "v") plan(false); return this.step(e); } return true; }
      return this.step(e);
    },
    step(e) {
      if (enabled && isTour() && S.idx >= 0 && e.key.toLowerCase() === "x" && stops[S.idx]?.dong && !S.video) { const d = stops[S.idx].dong; if (d !== "G" && d !== "J") plan(true, d); return true; }
      if (!enabled || !isTour() || S.idx < 0 || !has(stops[S.idx]) || tour.state.editing) return false;
      const k = e.key.toLowerCase(), nx = e.key === " " || e.key === "ArrowRight" || e.key === "PageDown";
      if (S.video) { if (e.key === " ") { pause(); return true; } if (nx || ["escape", "enter", "v", "arrowleft", "pageup"].includes(k)) { video(false); return true; } return false; }
      if (S.busy || (nx && S.rev)) return nx;                    // (다시 조립되는 동안 누른 Space 는 삼킴)
      if (nx && !tour.state.photoOut && !tour.state.photoPin) { tour.state.t = Math.max(tour.state.t, 6.91); return true; }   // 사진을 보는 동안 Space = 사진 걷고 동 둘러보기로
      // 다음 트리거 차례 (2026-12-09 사용자): ① 층이 열림 → ② 아래층부터 2초씩 한 층씩 하이라이트 → ③ 거꾸로 닫혀 원래 자리 → ④ 다음 동
      if (nx && inplace && S.opened && !S.lit) { if (dongOpen.highlight() != null) S.lit = true; return true; }      // (열리는 중이면 기다림)
      if (nx && inplace && S.opened) { toggle(); S.closed = true; if (onReverse && stops[S.idx]?.dong === "B") S.rev = true; return true; }   // 둥지만: 다시 조립되면 1층 로비부터 거꾸로 걸어 플랫폼으로 (2026-12-10)
      if (nx && !S.opened && !S.want && !S.closed && (inplace ? stops[S.idx].dong !== "G" : S.canOpen && S.info)) { if (!S.on) show(stops[S.idx]); toggle(); return true; }
      if (nx && onReverse && stops[S.idx]?.dong === "B" && !S.gone) { walkOut(); return true; }
      if (S.on && k === "v") { video(true); return true; }
      if (S.on && e.key === "Enter") { toggle(); return true; }
      if (e.key === "Enter" && inplace && stops[S.idx].dong !== "G") { if (!tour.state.photoOut && !tour.state.photoPin) tour.state.t = Math.max(tour.state.t, 6.91); else { show(stops[S.idx]); toggle(); } return true; }   // 설명 글이 뜨기 전에 눌러도
      return false;
    },
  };
}
