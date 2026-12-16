// 세계관 보기 — 발표의 흑백 영화(발표.json story.film) 여덟 장면만 휴대폰용으로 (2026-12-16 사용자). 화면을 누르면 다음, 왼쪽 가장자리를 누르면 이전, 장면이 끝나면 저절로 다음.
const CSS = `
#mfilm { position: fixed; inset: 0; z-index: 95; background: #050607; color: #f2efe6; display: none; font-family: "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif; word-break: keep-all; touch-action: manipulation; overflow: hidden; }
#mfilm.on { display: block; }
#mfilm video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .7s; filter: contrast(1.12) brightness(.94); }
#mfilm video.on { opacity: 1; }
#mfilm .sc { position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(to bottom, rgba(0,0,0,.2) 0 1px, transparent 1px 3px), radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,.62) 100%), linear-gradient(to top, rgba(0,0,0,.82), rgba(0,0,0,.3) 34%, transparent 56%); }
#mfilm .pg { position: absolute; left: max(18px, env(safe-area-inset-left)); right: calc(max(18px, env(safe-area-inset-right)) + 84px); top: calc(max(12px, env(safe-area-inset-top)) + 18px); display: flex; gap: 5px; }
#mfilm .pg i { flex: 1; height: 3px; background: rgba(242,239,230,.26); overflow: hidden; } #mfilm .pg i b { display: block; height: 100%; width: 0; background: #f2efe6; } #mfilm .pg i.done b { width: 100%; }
#mfilm .x { position: absolute; right: max(18px, env(safe-area-inset-right)); top: max(12px, env(safe-area-inset-top)); min-height: 40px; padding: 0 16px; border-radius: 20px; border: 1px solid rgba(242,239,230,.4); background: rgba(5,6,7,.5); color: inherit; font: 600 14px inherit; font-family: inherit; }
#mfilm .tx { position: absolute; left: max(28px, env(safe-area-inset-left)); right: max(28px, env(safe-area-inset-right)); bottom: max(22px, env(safe-area-inset-bottom)); text-align: center; pointer-events: none; }
#mfilm .tx h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; opacity: .7; }
#mfilm .tx p { margin: 0 auto; max-width: 34em; font-size: clamp(16px, 4.6vh, 21px); line-height: 1.55; font-weight: 600; text-shadow: 0 1px 8px rgba(0,0,0,.8); text-wrap: balance; } #mfilm .tx p + p { margin-top: 4px; }
#mfilm .tx span { opacity: 0; } #mfilm .tx span.v { opacity: 1; }
@media (max-height: 340px) { #mfilm .tx p { font-size: 15px; } }`;
export function playFilm(list, onDone) {
  if (!document.getElementById("mfilmcss")) { const s = document.createElement("style"); s.id = "mfilmcss"; s.textContent = CSS; document.head.append(s); }
  let el = document.getElementById("mfilm"); if (!el) { el = document.createElement("div"); el.id = "mfilm"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "세계관"); document.body.append(el); }
  el.innerHTML = `<video muted playsinline preload="auto"></video><video muted playsinline preload="auto"></video><div class="sc"></div><div class="pg">${list.map(() => "<i><b></b></i>").join("")}</div><button class="x">닫기</button><div class="tx"></div>`;
  const V = [...el.querySelectorAll("video")], bars = [...el.querySelectorAll(".pg i")], tx = el.querySelector(".tx"); let i = -1, cur = 0, raf = 0, t0 = 0, last = 0, el0 = 0, sp = [], alive = true;
  const load = (v, s) => { if (v.dataset.s !== s.vid) { v.dataset.s = s.vid; v.poster = s.img; v.src = s.vid; v.load(); } v.defaultPlaybackRate = v.playbackRate = s.rate || 1; };
  const go = (n) => { if (n >= list.length) { close(true); return; } i = Math.max(0, n); const s = list[i]; cur ^= 1; const v = V[cur], o = V[cur ^ 1]; load(v, s); try { v.currentTime = 0; } catch { /* */ } v.play().catch(() => {}); v.classList.add("on"); o.classList.remove("on"); setTimeout(() => { if (alive && i === n) { o.pause(); if (list[n + 1]) load(o, list[n + 1]); } }, 800);
    bars.forEach((b, k) => { b.className = k < i ? "done" : ""; b.firstChild.style.width = ""; });
    tx.innerHTML = `<h3></h3>${[s.text, s.sub].filter(Boolean).map(() => "<p></p>").join("")}`; tx.querySelector("h3").textContent = s.place || ""; sp = []; [s.text, s.sub].filter(Boolean).forEach((t, k) => { const p = tx.querySelectorAll("p")[k]; for (const c of t) { const e = document.createElement("span"); e.textContent = c; p.append(e); sp.push(e); } });
    el0 = 0; last = 0; t0 = 0; };
  const tick = (now) => { raf = requestAnimationFrame(tick); if (i < 0) return; const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; if (document.hidden) return; el0 += dt; const s = list[i], n = Math.floor((el0 - 0.5) * 22); for (; t0 < n && t0 < sp.length; t0++) sp[t0].classList.add("v"); const T = Math.max(s.sec || 10, sp.length / 22 + 3.2); bars[i].firstChild.style.width = Math.min(100, el0 / T * 100) + "%"; if (el0 > T) go(i + 1); };
  const close = (end) => { if (!alive) return; alive = false; cancelAnimationFrame(raf); V.forEach((v) => { v.pause(); v.removeAttribute("src"); v.load(); }); el.classList.remove("on"); el.innerHTML = ""; onDone?.(!!end); };
  el.onclick = (e) => { e.stopPropagation(); if (e.target.closest(".x")) { close(false); return; } if (t0 < sp.length) { for (; t0 < sp.length; t0++) sp[t0].classList.add("v"); el0 = Math.max(el0, sp.length / 22 + 0.6); return; } go(e.clientX < innerWidth * 0.22 ? i - 1 : i + 1); };
  el.classList.add("on"); go(0); raf = requestAnimationFrame(tick); return { close, state: () => ({ i, n: list.length, shown: t0, total: sp.length, playing: !V[cur].paused, t: V[cur].currentTime }) };
}
