// 튜토리얼 — 게임처럼 한 곳만 밝히고 나머지는 어둡게, 짧은 말풍선으로 알려 줌 (2026-12-16 사용자). 휴대폰판 · Station 이 같이 씀 (보통 script, 받는 것 없음).
//   __coach.ask({ title, text, yes, no }) → 묻는 창 (true · false)
//   __coach.run([{ el: "#곳" | () => 사각형 | null(가운데), title, text, act: () => 했는가, pad, before }], { onEnd }) — act 가 있으면 그 자리를 실제로 만져야 다음으로 (못 하겠으면 '넘기기')
(() => {
  "use strict";
  const CSS = `
  .ck, .ck * { box-sizing: border-box; }
  .ck { position: fixed; inset: 0; z-index: 2147483000; font-family: "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif; word-break: keep-all; -webkit-user-select: none; user-select: none; pointer-events: none; opacity: 0; transition: opacity .18s; }
  .ck.on { opacity: 1; }
  .ck .d { position: absolute; background: rgba(7, 13, 17, .8); pointer-events: auto; }
  .ck .r { position: absolute; border: 2px solid #ef6060; border-radius: 12px; box-shadow: 0 0 0 4px rgba(239, 96, 96, .22); pointer-events: none; }
  .ck .r.act { animation: ckp 1.5s ease-in-out infinite; }
  @keyframes ckp { 50% { box-shadow: 0 0 0 12px rgba(239, 96, 96, .08); } }
  .ck .h { position: absolute; pointer-events: auto; }
  .ck .b { position: absolute; width: clamp(228px, 30vw, 300px); background: #f5f4f0; color: #16242b; border-radius: 12px; padding: 13px 15px 11px; pointer-events: auto; box-shadow: 0 10px 34px rgba(0, 0, 0, .4); }
  .ck .b b { display: block; font-size: 16px; font-weight: 700; line-height: 1.3; }
  .ck .b p { margin: 5px 0 0; font-size: 13.5px; line-height: 1.5; color: #3c4a50; }
  .ck .b .f { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 9px; font-size: 12px; color: #7b878b; }
  .ck button { font: 600 14px/1 inherit; font-family: inherit; min-height: 38px; padding: 0 16px; border-radius: 19px; border: 0; background: #16242b; color: #fff; cursor: pointer; touch-action: manipulation; }
  .ck button.t { background: transparent; color: #5c696e; padding: 0 6px; font-weight: 500; font-size: 13px; }
  .ck button.p { background: #ef6060; }
  .ck .q { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(380px, 78vw); background: #f5f4f0; color: #16242b; border-radius: 14px; padding: 20px 20px 16px; pointer-events: auto; text-align: left; }
  .ck .q b { font-size: 19px; font-weight: 700; } .ck .q p { margin: 7px 0 0; font-size: 14px; line-height: 1.55; color: #3c4a50; }
  .ck .q .f { display: flex; justify-content: flex-end; gap: 8px; margin-top: 15px; }
  @media (orientation: portrait) and (pointer: coarse) { .ck { display: none; } }   /* 세로 = '가로로 돌려 주세요' 안내가 먼저 */
  @media (prefers-reduced-motion: reduce) { .ck .r.act { animation: none; } .ck { transition: none; } }`;
  const root = () => { if (!document.getElementById("ckcss")) { const s = document.createElement("style"); s.id = "ckcss"; s.textContent = CSS; document.head.append(s); } const d = document.createElement("div"); d.className = "ck"; document.body.append(d); requestAnimationFrame(() => d.classList.add("on")); return d; };
  for (const ev of ["pointerdown", "pointerup", "touchstart", "touchend", "touchmove", "wheel", "click"]) window.addEventListener(ev, (e) => { if (e.target?.closest?.(".ck")) e.stopPropagation(); }, false);
  let live = null;
  const ask = ({ title, text, yes = "볼게요", no = "괜찮아요" }) => new Promise((ok) => {
    const d = root(); d.setAttribute("role", "dialog"); d.setAttribute("aria-label", title);
    d.innerHTML = `<div class="d" style="inset:0"></div><div class="q"><b>${title}</b><p>${text}</p><div class="f"><button class="t" data-v="0">${no}</button><button class="p" data-v="1">${yes}</button></div></div>`;
    d.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; d.remove(); ok(b.dataset.v === "1"); });
  });
  function run(steps, { onEnd } = {}) {
    live?.stop(); const d = root(); let i = -1, raf = 0, st = null, key = "", t0 = 0, ok = false;
    d.innerHTML = '<div class="d"></div><div class="d"></div><div class="d"></div><div class="d"></div><div class="h"></div><div class="r"></div><div class="b" role="dialog"><b></b><p></p><div class="f"><span></span><span><button class="t" data-a="end">그만 보기</button><button data-a="next"></button></span></div></div>';
    const D = [...d.querySelectorAll(".d")], ring = d.querySelector(".r"), hole = d.querySelector(".h"), bub = d.querySelector(".b"), [cnt] = bub.querySelectorAll(".f > span"), nx = bub.querySelector("[data-a=next]");
    const stop = (why) => { cancelAnimationFrame(raf); d.remove(); if (live === me) live = null; onEnd?.(why || "done"); };
    const rectOf = () => { const e = typeof st.el === "function" ? st.el() : st.el ? document.querySelector(st.el) : null; if (!e) return null; const r = e.getBoundingClientRect ? e.getBoundingClientRect() : e; return r.width > 1 && r.height > 1 ? r : null; };
    const place = () => {
      const W = innerWidth, H = innerHeight, r = rectOf(), p = st.pad ?? 6, x0 = r ? Math.max(0, r.left - p) : W / 2, y0 = r ? Math.max(0, r.top - p) : H / 2, x1 = r ? Math.min(W, r.right + p) : W / 2, y1 = r ? Math.min(H, r.bottom + p) : H / 2, k = [x0, y0, x1, y1, W, H].map(Math.round).join();
      if (k === key) return; key = k;
      const S = (e, l, t, w, h) => Object.assign(e.style, { left: l + "px", top: t + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" });
      S(D[0], 0, 0, W, y0); S(D[1], 0, y1, W, H - y1); S(D[2], 0, y0, x0, y1 - y0); S(D[3], x1, y0, W - x1, y1 - y0); S(hole, x0, y0, x1 - x0, y1 - y0); S(ring, x0, y0, x1 - x0, y1 - y0); ring.style.display = r ? "" : "none"; ring.style.borderRadius = (st.round ?? 12) + "px";
      // 말풍선: 빈 쪽 중 가장 넓은 곳
      bub.style.left = "0px"; bub.style.top = "0px"; const bw = bub.offsetWidth, bh = bub.offsetHeight, g = 14, cl = (v, a, b) => Math.max(a, Math.min(b, v)); let bx = (W - bw) / 2, by = (H - bh) / 2;
      if (r) { const c = [["r", W - x1 - bw - g], ["l", x0 - bw - g], ["b", H - y1 - bh - g], ["t", y0 - bh - g]].sort((a, b) => b[1] - a[1])[0], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        if (c[1] >= 4) { if (c[0] === "r" || c[0] === "l") { bx = c[0] === "r" ? x1 + g : x0 - g - bw; by = cl(cy - bh / 2, 10, H - bh - 10); } else { by = c[0] === "b" ? y1 + g : y0 - g - bh; bx = cl(cx - bw / 2, 10, W - bw - 10); } }
        else { bx = cl(cx - bw / 2, 10, W - bw - 10); by = st.at === "top" ? 12 : H - bh - 12; } }      // 밝힌 곳이 화면 대부분이면 그 안에
      bub.style.left = bx + "px"; bub.style.top = by + "px";
    };
    const go = (n) => { i = n; if (i >= steps.length) { stop("done"); return; } st = steps[i]; key = ""; ok = false; t0 = performance.now(); try { st.before?.(); } catch { /* */ }
      bub.querySelector("b").textContent = st.title; bub.querySelector("p").textContent = st.text || ""; cnt.textContent = `${i + 1} / ${steps.length}`; nx.textContent = st.act ? "넘기기" : i === steps.length - 1 ? "시작하기" : "다음"; nx.className = st.act ? "t" : "p"; hole.style.display = st.act ? "none" : ""; ring.classList.toggle("act", !!st.act); place(); };
    const tick = () => { raf = requestAnimationFrame(tick); if (!st) return; place(); if (st.act && !ok) { let v = false; try { v = st.act(); } catch { /* */ } if (v && performance.now() - t0 > 250) { ok = true; nx.textContent = "좋아요"; nx.className = "p"; const n = i; setTimeout(() => { if (live === me && i === n) go(n + 1); }, st.wait ?? 700); } } };
    d.addEventListener("click", (e) => { const a = e.target.closest("button")?.dataset.a; if (a === "end") { stop("end"); return; } if (a === "next" || (!st.act && performance.now() - t0 > 250)) go(i + 1); });
    const me = live = { stop }; go(0); tick(); return me;
  }
  window.__coach = { ask, run, live: () => !!live, stop: () => live?.stop("end") };
})();
