// 발표 화면 — 화면 글: 동 설명 카드 · 제목 카드 · 경로 진행 띠 · FPS 계기 · 알림.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function createHud({ man, factsOf }) {
  const card = $("card"), title = $("title"), route = $("route"), toastEl = $("toast");
  let ticks = [], unit = null, done = route.querySelector(".done"), builtFor = null;
  $("brand").innerHTML = `<b>Makes</b>${esc(man.name)}`;
  $("keys").innerHTML = ["<kbd>Space</kbd> 다음", "<kbd>←</kbd> 이전", "<kbd>P</kbd> 멈춤", "<kbd>1</kbd>–<kbd>9</kbd> 동으로",
    "<kbd>A</kbd> 자동/수동", "<kbd>T</kbd> 시간", "<kbd>Q</kbd> 품질", "<kbd>H</kbd> 글 숨김", "<kbd>F</kbd> 전체 화면", "<kbd>R</kbd> 녹화", "<kbd>`</kbd> FPS 자세히"].join(" · ");

  function showCard(sp) {
    if (!sp) { card.classList.remove("on"); return; }
    // 설명 양식 (2026-12-09 사용자: G동 밤바다 글 양식으로 모든 동을) — 금색 'STATION · 이름' / 큰 명조 한 문장 / 작은 부제, 화면 아래 가운데
    // (2026-12-09 사용자: 위의 큰 한 문장과 아래 글이 겹치지 않게) — sp.lead 가 있으면 그것이 큰 글, 없으면 글의 첫 문장을 큰 글로 쓰고 아래 글에서 뺌
    const raw = String(sp.text || ""), first = sp.lead || raw.split(/(?<=[.。?!])\s+/)[0] || "", st = sp.station;
    const rest = sp.lead ? raw : raw.slice(first.length).trim();
    const paras = rest.split(/\n+/).map((x) => x.trim()).filter(Boolean);
    //   a = 짧은 글(사진이 겹치는 동안) → b = 자세한 글 · 면적(사진이 걷힌 뒤 — 2026-12-09 사용자), 층이 열리면 다시 a
    const f = factsOf(sp), facts = f.length ? `<div class="f">${f.map(([k, v]) => `<span><b>${esc(v)}</b>${esc(k)}</span>`).join("")}</div>` : "";
    card.innerHTML = `<div class="k">${st ? "Station · " + esc(st) : esc(sp.title)}</div><div class="g"><div class="a"><div class="t">${esc(st ? first || sp.title : sp.subtitle || first)}</div>${st ? `<div class="s">${esc(sp.subtitle)}</div>` : ""}</div>
      <div class="b">${st ? `<div class="s">${esc(sp.subtitle)}</div>` : ""}${paras.map((x) => `<p>${esc(x)}</p>`).join("")}${facts}</div></div>`;
    if (!st) card.classList.add("more");
    card.classList.remove("on"); void card.offsetWidth; card.classList.add("on");
  }
  function showTitle(t) {
    if (!t) { title.classList.remove("on"); return; }
    title.querySelector("h1").textContent = t.title || "";
    title.querySelector("h2").textContent = t.subtitle || "";
    title.querySelector("p").textContent = t.text || "";
    title.classList.add("on");
  }
  function progress(u, stops, L, at, leg) {
    if (builtFor !== stops) {
      builtFor = stops;
      for (const t of ticks) t.remove();
      ticks = stops.map((sp) => { const e = document.createElement("div"); e.className = "tick"; e.style.left = `${(sp.s / L) * 100}%`;
        e.textContent = man.dongs[sp.dong]?.depot ? "J" : sp.dong; route.append(e); return e; });
      unit = document.createElement("div"); unit.className = "unit"; route.append(unit);
    }
    unit.style.left = `${u * 100}%`; done.style.width = `${u * 100}%`;
    ticks.forEach((t, i) => { t.classList.toggle("now", i === at); t.classList.toggle("past", stops[i].s / L <= u + 1e-4 && i !== at); });
  }
  let tt = 0;
  function toast(msg, ms = 1800) { toastEl.textContent = msg; toastEl.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove("on"), ms); }
  return { card: showCard, more(v) { card.classList.toggle("more", !!v); }, title: showTitle, progress, toast };
}

// FPS — 화면에 1초 평균 · 프레임 시간 · 최근 10초 1% 낮은 값 + 그래프, 전체 기록(구간별)은 report()
export function createFps(renderer, gpuName) {
  const el = $("fps"), big = el.querySelector(".big"), line = el.querySelector(".line"), more = el.querySelector(".more"), cv = el.querySelector("canvas");
  const ctx = cv.getContext("2d");
  const ring = new Float32Array(600); let n = 0;         // 최근 프레임 시간 (ms)
  const all = []; let last = 0, acc = 0, cnt = 0, shown = 0;
  const session = { start: performance.now(), phases: {} };
  function frame(now, phase) {
    if (last) {
      const dt = now - last;
      ring[n % ring.length] = dt; n++;
      if (dt > 30) (window.__long ||= []).push({ t: Math.round(now), dt: Math.round(dt), phase, ev: window.__lastEv || '' });
      if (all.length < 400000) all.push(dt);
      acc += dt; cnt++;
      const ph = session.phases[phase] || (session.phases[phase] = []);
      if (ph.length < 200000) ph.push(dt);
    }
    last = now;
    if (now - shown > 250) { shown = now; draw(); }
  }
  const pct = (arr, p) => { if (!arr.length) return 0; const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  function recent(k) { const m = Math.min(n, k), out = []; for (let i = 0; i < m; i++) out.push(ring[(n - 1 - i + ring.length) % ring.length]); return out; }
  let info = { scale: 1, w: 0, h: 0, quality: "" };
  function draw() {
    const r1 = recent(60), r10 = recent(600);
    const avg = r1.length ? r1.reduce((a, b) => a + b, 0) / r1.length : 0;
    const fps = avg ? 1000 / avg : 0, low = r10.length ? 1000 / pct(r10, 0.99) : 0;
    big.innerHTML = `${fps.toFixed(0)}<small>fps</small>`;
    el.className = `hud ${fps >= 55 ? "ok" : fps >= 40 ? "warn" : "bad"}${el.classList.contains("detail") ? " detail" : ""}`;
    line.textContent = `${avg.toFixed(1)} ms · 1% 낮음 ${low.toFixed(0)} fps`;
    const ri = renderer.info.render;
    more.innerHTML = `${info.w}×${info.h} (×${info.scale.toFixed(2)}) · ${info.quality}<br>그리기 ${ri.calls} · 삼각형 ${(ri.triangles / 1e6).toFixed(2)}M<br>${gpuName}`;
    // 그래프 (최근 190 프레임, 0 ~ 50ms, 16.7 · 33.3 선)
    const W = cv.width, H = cv.height, k = 190; ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1;
    for (const ms of [16.7, 33.3]) { const y = H - (ms / 50) * H; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const rr = recent(k).reverse();
    ctx.strokeStyle = fps >= 55 ? "#8ce99a" : fps >= 40 ? "#ffd43b" : "#ff8787"; ctx.lineWidth = 2; ctx.beginPath();
    rr.forEach((ms, i) => { const x = (i / (k - 1)) * W, y = H - Math.min(1, ms / 50) * H; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }
  function summary() {
    const s = (arr) => {
      if (!arr.length) return null;
      const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
      return { frames: arr.length, avg_ms: +avg.toFixed(2), avg_fps: +(1000 / avg).toFixed(1), p50_ms: +pct(arr, 0.5).toFixed(2), p99_ms: +pct(arr, 0.99).toFixed(2),
        low1_fps: +(1000 / pct(arr, 0.99)).toFixed(1), max_ms: +Math.max(...arr.slice(0, 200000)).toFixed(1), over25: arr.filter((x) => x > 25).length, over33: arr.filter((x) => x > 33.4).length };
    };
    const ph = {}; for (const [k, v] of Object.entries(session.phases)) ph[k] = s(v);
    return { seconds: +((performance.now() - session.start) / 1000).toFixed(1), all: s(all), phases: ph, gpu: gpuName, ...info, ua: navigator.userAgent,
      screen: `${screen.width}×${screen.height} @${devicePixelRatio}` };
  }
  return { frame, setInfo(o) { info = { ...info, ...o }; }, summary, toggleDetail() { el.classList.toggle("detail"); },
    reset() { all.length = 0; n = 0; acc = 0; cnt = 0; session.start = performance.now(); session.phases = {}; last = 0; },
    recentAvg(k = 60) { const r = recent(k); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 16.7; } };
}
