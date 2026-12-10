// 발표 화면 — 나의 Space 지도 (N 키 · 메뉴): 방문자가 걷고 탄 길과 머문 Station 을 이야기의 연필 지도 위에 점 · 선 · 면으로 그려 보여 줌.
// "어떤 순서로 움직이고 어디에 머무는지에 따라, 같은 마을도 저마다 다른 공간으로 기억된다 — Space" (발표 대본)를 그 사람의 기록으로.
//   점 = 머문 Station (오래 머물수록 크게), 선 = 지나온 길 (손그림 · 그려지는 연출), 면 = 지나온 길이 감싼 곳 + 머문 곳 둘레 (색연필 빗금).
import rough from "./vendor/roughjs/rough.esm.js";

const CSS = `
#space{position:fixed;inset:0;z-index:60;display:none;background:#efe9dc;align-items:center;justify-content:center;gap:42px;padding:3vh 4vw;box-sizing:border-box}
#space.on{display:flex}
#space .sheet{position:relative;height:92vh;aspect-ratio:1/1;box-shadow:0 18px 60px rgba(60,40,20,.25);background:#f4efe3}
#space .sheet canvas,#space .sheet svg{position:absolute;inset:0;width:100%;height:100%}
#space .side{max-width:340px;color:#2b2622;font:400 15px/1.7 "Noto Serif KR","Batang",serif}
#space .side .k{font:600 12px/1 "Pretendard","Malgun Gothic",sans-serif;letter-spacing:.3em;color:#a3262e;margin-bottom:14px}
#space .side h1{font:600 40px/1.15 "Noto Serif KR","Batang",serif;margin:0 0 18px}
#space .side .st{margin:18px 0;padding:14px 0;border-top:1px solid #cdbfa5;border-bottom:1px solid #cdbfa5;font-size:14px}
#space .side .st b{font-size:22px;font-weight:600;margin-right:4px}
#space .side .q{color:#6b5f52;font-size:14px}
#space .side .x{margin-top:22px;font:500 12px/1 "Pretendard","Malgun Gothic",sans-serif;color:#8a7d6e}
#space path.dr{stroke-dasharray:var(--L);stroke-dashoffset:var(--L);animation:spDraw var(--d,4s) ease forwards}
#space .pop{opacity:0;animation:spPop .6s ease forwards}
@keyframes spDraw{to{stroke-dashoffset:0}}
@keyframes spPop{to{opacity:1}}
@media (max-width:900px){#space{flex-direction:column;gap:16px}#space .sheet{height:auto;width:92vw}}`;

export function createSpaceMap({ getMap, names = {} }) {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  const box = document.createElement("div"); box.id = "space"; document.body.append(box);
  const pts = [], visits = {}, bought = []; let lastT = -1, dist = 0, t0 = null;
  function record(t, pos, mode) {
    if (t0 == null) t0 = t;
    if (t - lastT < 0.5) return; lastT = t;
    const p = pts[pts.length - 1];
    const d = p ? Math.hypot(pos.x - p[0], pos.z - p[1]) : 99;
    if (d > 1.2) { if (p && d < 60) dist += d; pts.push([pos.x, pos.z, mode]); }
    const m = getMap(); if (!m?.stations) return;
    for (const [k, [x, z]] of Object.entries(m.stations)) if (Math.hypot(pos.x - x, pos.z - z) < 55) visits[k] = (visits[k] || 0) + 0.5;
  }
  const fmtT = (s) => s >= 60 ? `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초` : `${Math.round(s)}초`;
  function hull(P) {                               // 볼록 껍질 (Andrew)
    const a = P.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); if (a.length < 3) return a;
    const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const lo = [], up = [];
    for (const p of a) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of a.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function show() {
    const m = getMap(); if (!m?.canvas) { box.innerHTML = ""; return false; }
    const S = m.canvas.width, toPx = m.canvasToPx || m.toPx;
    box.innerHTML = `<div class="sheet"><canvas></canvas><svg viewBox="0 0 ${S} ${S}"></svg></div><div class="side"></div>`;
    const cv = box.querySelector("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"); g.drawImage(m.canvas, 0, 0); g.fillStyle = "rgba(244,239,227,.38)"; g.fillRect(0, 0, S, S);
    const svg = box.querySelector("svg"), rc = rough.svg(svg);
    const P = pts.map(([x, z]) => toPx(x, z)).filter(([u, v]) => u > -50 && v > -50 && u < S + 50 && v < S + 50);
    const simp = []; for (const p of P) { const q = simp[simp.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 5) simp.push(p); }
    const add = (node, cls, delay = 0, dur = null) => { node.classList?.add(...cls.split(" ")); node.style.animationDelay = `${delay}s`; if (dur) node.style.setProperty("--d", `${dur}s`); svg.append(node);
      if (cls.includes("dr")) for (const p of node.querySelectorAll("path")) { const L = p.getTotalLength?.() || 2000; p.classList.add("dr"); p.style.setProperty("--L", L); p.style.animationDelay = `${delay}s`; if (dur) p.style.setProperty("--d", `${dur}s`); } return node; };
    // 면: 지나온 길이 감싼 곳 (볼록 껍질) — 옅은 빗금
    if (simp.length > 6) add(rc.polygon(hull(simp), { stroke: "none", fill: "rgba(196,72,64,.22)", fillStyle: "hachure", hachureGap: 9, hachureAngle: -38, fillWeight: 1.2, roughness: 1.6 }), "pop", 3.8);
    // 머문 곳 둘레 — 오래 머문 만큼 크게, 겹칠수록 짙게
    const V = Object.entries(visits).filter(([, s]) => s >= 3).sort((a, b) => b[1] - a[1]);
    V.forEach(([k, s], i) => { const [u, v] = toPx(...m.stations[k]); const r = 18 + Math.sqrt(s) * 6;
      add(rc.circle(u, v, r * 2, { stroke: "rgba(163,38,46,.5)", strokeWidth: 1.2, fill: "rgba(214,96,80,.28)", fillStyle: "cross-hatch", hachureGap: 7, roughness: 1.4 }), "pop", 3.2 + i * 0.25); });
    // 선: 지나온 길
    if (simp.length > 1) add(rc.linearPath(simp, { stroke: "#a3262e", strokeWidth: 2.6, roughness: 1.1, bowing: 1.5 }), "dr", 0.3, Math.min(6, 2 + simp.length / 120));
    // 점: Station (머문 곳 = 채움, 안 들른 곳 = 빈 원)
    for (const [k, xz] of Object.entries(m.stations || {})) {
      const [u, v] = toPx(...xz), on = (visits[k] || 0) >= 3;
      add(rc.circle(u, v, on ? 16 : 11, { stroke: on ? "#a3262e" : "#6b5f52", strokeWidth: 1.6, fill: on ? "#a3262e" : "none", fillStyle: "solid", roughness: 0.8 }), "pop", on ? 2.6 : 0.2);
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text"); t.setAttribute("x", u + 14); t.setAttribute("y", v + 5);
      t.setAttribute("style", `font:${on ? 600 : 400} 17px 'Noto Serif KR',serif;fill:${on ? "#7d1b22" : "#6b5f52"};paint-order:stroke;stroke:#f4efe3;stroke-width:5px`); t.textContent = names[k] || k + "동"; add(t, "pop", on ? 2.7 : 0.3);
    }
    const side = box.querySelector(".side");
    const nV = V.length, best = V[0], secs = pts.length ? (lastT - (t0 ?? lastT)) : 0;
    side.innerHTML = `<div class="k">MY SPACE</div><h1>당신의 Space</h1>
      <div>${pts.length > 3 ? "당신이 지나온 길과 머문 곳으로 그린 Makes입니다." : "아직 걸은 길이 거의 없습니다 — 걷거나 주거동을 타고 Station 을 들러 보세요."}</div>
      <div class="st"><b>${(dist / 1000).toFixed(2)}</b>km 지나옴 &nbsp; <b>${nV}</b>곳 머묾 &nbsp; <b>${fmtT(secs)}</b><br>${best ? `가장 오래 머문 곳 — <b style="font-size:15px">${names[best[0]] || best[0]}</b> (${fmtT(best[1])})` : ""}${bought.length ? `<br>시장에서 산 것 — ${bought.slice(-4).join(" · ")}${bought.length > 4 ? ` 외 ${bought.length - 4}` : ""}` : ""}</div>
      <div class="q">어떤 순서로 움직이고 어디에 머무는지에 따라, 같은 마을도 저마다 다른 공간으로 기억된다.</div>
      <div class="x">N · Esc · 클릭 — 닫기</div>`;
    box.classList.add("on");
    return true;
  }
  const hide = () => box.classList.remove("on");
  box.addEventListener("click", hide);
  return { addBuy: (name) => bought.push(name), record, show, hide, toggle: () => (box.classList.contains("on") ? (hide(), false) : show()), open: () => box.classList.contains("on"), data: () => ({ pts, visits, dist }) };
}
