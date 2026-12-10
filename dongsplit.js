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
#vid-btn{position:fixed;right:180px;top:132px;z-index:33;height:38px;padding:0 13px 0 11px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(16,22,28,.62);color:#dfe7ec;font:600 13px/38px "Pretendard","Malgun Gothic",sans-serif;letter-spacing:.04em;cursor:pointer;user-select:none;backdrop-filter:blur(6px);display:none}
#vid-btn.on{display:block}#vid-btn:hover{background:rgba(30,40,48,.8)}#vid-btn::before{content:"";display:inline-block;margin-right:8px;border-left:9px solid #ff7b72;border-top:5.5px solid transparent;border-bottom:5.5px solid transparent;vertical-align:-.5px}
body.clean #vid-btn,body.st-on #vid-btn{display:none}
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
#split .fade{position:absolute;inset:0;z-index:5;background:#000;opacity:0;pointer-events:none;transition:opacity .16s}
#split .fade.on{opacity:1}
`;

export function createDongSplit({ videos = {}, stops, tour, dongOpen = null, canvas = null, inplace = false, enabled = true, isTour, night = () => 0, onReverse = null }) {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  const el = document.createElement("div"); el.id = "split"; el.setAttribute("aria-label", "동 모형"); el.classList.toggle("inplace", inplace);
  el.innerHTML = `<section class="md"><div class="bg"></div><div class="wait">모형을 불러오는 중…</div><iframe title="동 모형 — 누르면 층이 벌어집니다" allowtransparency="true"></iframe><video muted playsinline preload="auto"></video>
      <div class="bar"><button type="button" data-a="back">← 설명으로 (Esc)</button><button type="button" data-a="pause">멈춤 (Space)</button></div></section><div class="fade"></div>`;
  document.body.append(el);
  const vidB = document.createElement("div"); vidB.id = "vid-btn"; vidB.setAttribute("role", "button"); vidB.textContent = "내부 영상"; document.body.append(vidB);   // 내부 영상 = 오른쪽 위 따로 단추 (2026-12-09 사용자)
  const q = (s) => el.querySelector(s), ifr = q("iframe"), fade = q(".fade"), wait = q(".wait"), vid = q("video"); vid.muted = true;
  const host = location.hostname === "localhost" ? "127.0.0.1" : location.hostname === "127.0.0.1" ? "localhost" : location.hostname, base = `${location.protocol}//${host}${location.port ? ":" + location.port : ""}`;
  const S = { dong: null, info: null, idx: -1, on: false, video: false, paused: false, busy: false };
  const post = (cmd) => ifr.contentWindow?.postMessage({ iv: 1, cmd }, "*");
  const has = (sp) => !!(enabled && sp && sp.split !== false && sp.photo && sp.dong && sp.dong !== "J");
  const setOpen = (v) => { S.opened = v; }, vidShow = () => { vidB.classList.toggle("on", S.on && !S.video && !!videos[S.dong]); vidB.title = "내부 영상 (V)"; };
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
  // X = 보기 방식 바꾸기 (실제 건물이 떠올라 열림 ↔ 오른쪽에 모형)
  function setStyle(v) { if (v === inplace) return; inplace = v; el.classList.toggle("inplace", v); if (v) post("hide"); else { dongOpen.update(null, 0); if (S.idx >= 0) prepare(stops[S.idx]); if (S.on) post("show"); } setOpen(false); }
  if (canvas) {                                      // 건물을 누르면 열림 (끌기는 아님)
    let dn = null; canvas.addEventListener("pointerdown", (e) => { dn = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", (e) => { if (inplace && S.on && !S.video && dn && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) < 6 && dongOpen.hit(e)) toggle(); dn = null; });
    canvas.addEventListener("pointermove", (e) => { if (isTour()) canvas.style.cursor = inplace && S.on && dongOpen.hit(e) ? "pointer" : ""; });
  }
  vidB.addEventListener("click", (e) => { e.stopPropagation(); video(true); });
  q(".bar").addEventListener("click", (e) => { const a = e.target.closest?.("[data-a]")?.dataset.a; if (a === "back") video(false); else if (a === "pause") pause(); });

  return {
    enabled, has, state: S,
    // 매 장: 띄우고 거두기를 정하고, 내부 영상이 화면을 다 덮었으면 true (세계를 안 그림)
    update(dt) {
      if (!enabled) return false;
      const ts = tour.state;
      if (!isTour()) { hide(); S.idx = -1; if (inplace) dongOpen.update(null, dt); return false; }
      if (inplace) { const h = ts.phase === "hold" && has(stops[ts.stop]) && stops[ts.stop].dong !== "G"; const nx = stops[ts.stop + 1], cov = !stops[ts.stop]?.photo || ts.t > 3.4; if (ts.phase === "hold" && cov && (!h || dongOpen.state.ready) && nx && has(nx) && nx.dong !== "G") dongOpen.load(nx.dong); dongOpen.update(h ? stops[ts.stop].dong : null, S.video ? 0 : dt, cov);   // 다음 동 모형은 사진이 화면을 덮은 동안 미리 (이동 중 · 막 도착했을 때 끊기지 않게)
      }
      if (ts.phase === "travel" && ts.t > 0.8) prepare(stops[ts.leg]);
      const i = ts.phase === "hold" ? ts.stop : -1;
      if (S.want && S.on && !S.opened) toggle();
      if (S.rev && dongOpen.state.p <= 0.001) { S.rev = false; onReverse(stops[S.idx]?.dong); }
      if (i !== S.idx) { hide(); S.want = false; S.lit = false; S.closed = false; S.idx = i; if (i >= 0) prepare(stops[i]); }
      if (i < 0 || !has(stops[i])) return false;
      ts.t = Math.min(ts.t, 17);                                 // 저절로 다음 동으로 넘어가지 않음 (Space · → 로)
      if (ts.photoOut && !ts.photoPin && !ts.editing) { if (ts.t > 8.3) show(stops[i]); } else hide();
      const dim = S.video ? 1 : Math.round((0.92 - 0.3 * Math.min(1, night())) * 20) / 20; if (dim !== S.dim) { S.dim = dim; ifr.style.filter = dim < 1 ? `brightness(${dim})` : ""; }   // 세계의 밝기에 맞춰 (저녁 · 밤)
      return S.video && !S.busy;
    },
    // 투어 단축키보다 먼저: 처리했으면 true
    key(e) {
      if (!enabled || !isTour() || S.idx < 0 || !has(stops[S.idx]) || tour.state.editing) return false;
      const k = e.key.toLowerCase(), nx = e.key === " " || e.key === "ArrowRight" || e.key === "PageDown";
      if (S.video) { if (e.key === " ") { pause(); return true; } if (nx || ["escape", "enter", "v", "arrowleft", "pageup"].includes(k)) { video(false); return true; } return false; }
      if (S.busy) return nx;
      if (nx && !tour.state.photoOut && !tour.state.photoPin) { tour.state.t = Math.max(tour.state.t, 6.91); return true; }   // 사진을 보는 동안 Space = 사진 걷고 동 둘러보기로
      // 다음 트리거 차례 (2026-12-09 사용자): ① 층이 열림 → ② 아래층부터 2초씩 한 층씩 하이라이트 → ③ 거꾸로 닫혀 원래 자리 → ④ 다음 동
      if (nx && inplace && S.opened && !S.lit) { if (dongOpen.highlight() != null) S.lit = true; return true; }      // (열리는 중이면 기다림)
      if (nx && inplace && S.opened) { toggle(); S.closed = true; if (onReverse && stops[S.idx]?.dong === "B") S.rev = true; return true; }   // 둥지만: 다시 조립되면 1층 로비부터 거꾸로 걸어 플랫폼으로 (2026-12-10)
      if (nx && !S.opened && !S.want && !S.closed && (inplace ? stops[S.idx].dong !== "G" : S.canOpen && S.info)) { if (!S.on) show(stops[S.idx]); toggle(); return true; }
      if (S.on && k === "x") { setStyle(!inplace); return true; }
      if (S.on && k === "v") { video(true); return true; }
      if (S.on && e.key === "Enter") { toggle(); return true; }
      return false;
    },
  };
}
