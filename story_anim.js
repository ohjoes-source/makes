// 이야기의 설명 애니메이션 (2026-12-06 사용자: 플랫폼 · 브릿지 단면은 영상으로 · 애니메이션처럼 · 스킬 · 오픈소스 활용)
//   실사 3D 대신 벡터 도해가 시간에 따라 조립되고 움직임 — 치수는 실제 모델(link_bridge/compact.py · house.json)대로.
//   움직임 규칙 = HyperFrames(Apache-2.0) motion craft 를 참고 (코드는 안 가져옴): 도착은 긴 꼬리(expo.out) · 카메라 · 색은 양쪽 ease ·
//   겹쳐 시작(30 ~ 50%) · 위치만 스프링 · 내려앉은 글은 가만히. 한 장면 = render(t) 닫힌 식 (어느 시각이든 그대로 그림).
const NS = "http://www.w3.org/2000/svg";
const cl = (x) => Math.max(0, Math.min(1, x));
const seg = (t, a, b) => cl((t - a) / (b - a));
const expoOut = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
const inOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const spring = (k, z = 0.72, w = 9) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-z * w * k * 1.6) * Math.cos(w * Math.sqrt(1 - z * z) * k * 1.6));
const INK = "#22252a", G1 = "#d9dadb", G2 = "#b9bbbe", G3 = "#8d9095", RED = "#c8202f", SEA = "#dfe7ea", WOOD = "#e9dcc6", TINT_UP = "#f6d9a8", TINT_DN = "#c9dcea";
function el(p, tag, at = {}, txt) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; p.append(e); return e; }
function person(p, s = 1, col = INK) { const g = el(p, "g"); el(g, "circle", { cx: 0, cy: -15.5 * s, r: 2.6 * s, fill: col }); el(g, "path", { d: `M0 ${-12.5 * s} L0 ${-5 * s} M0 ${-5 * s} L${-2.4 * s} 0 M0 ${-5 * s} L${2.4 * s} 0 M${-2.6 * s} ${-9 * s} L${2.6 * s} ${-9 * s}`, stroke: col, "stroke-width": 1.8 * s, "stroke-linecap": "round", fill: "none" }); return g; }
function label(p, x, y, txt, side = 1, len = 70) {                              // 붉은 점 + 가는 줄 + 글
  const g = el(p, "g", { opacity: 0 }); el(g, "circle", { cx: x, cy: y, r: 3.5, fill: RED }); el(g, "path", { d: `M${x} ${y} L${x + side * len} ${y}`, stroke: RED, "stroke-width": 1.2 });
  el(g, "text", { x: x + side * (len + 8), y: y + 5, "text-anchor": side > 0 ? "start" : "end", fill: RED, "font-size": 22, "font-weight": 700 }, txt); return g; }
const show = (g, t, a, d = 0.35) => { const k = seg(t, a, a + d); g.setAttribute("opacity", k.toFixed(3)); g.style.filter = k < 1 ? `blur(${((1 - k) * 5).toFixed(1)}px)` : ""; };

// ── ① 플랫폼: 옆에서 본 브릿지 (가는 방향이 가로) — 1m = 11px, 상판 밑면 = Y0 ──
function platformScene(svg) {
  const S = 18, X0 = 860, Y0 = 300, X = (m) => X0 + m * S, Y = (m) => Y0 - m * S;
  const bg = el(svg, "g");
  el(bg, "rect", { x: 0, y: Y(-13), width: 1600, height: 900, fill: SEA });
  for (let i = 0; i < 9; i++) el(bg, "path", { d: `M${80 + i * 190} ${Y(-13) + 16 + (i % 3) * 13} h46`, stroke: "#b9c9d0", "stroke-width": 2, "stroke-linecap": "round" });
  const br = el(svg, "g"), clip = el(el(svg, "defs"), "clipPath", { id: "pa-wipe" }), wipe = el(clip, "rect", { x: 0, y: 0, width: 0, height: 900 }); br.setAttribute("clip-path", "url(#pa-wipe)");
  const cores = [-20, 20].map((m) => el(br, "rect", { x: X(m) - 1.15 * S, y: Y(5.7), width: 2.3 * S, height: (5.7 + 13.6) * S, fill: G2, stroke: INK, "stroke-width": 1.5 }));
  for (let m = -52; m < 48; m += 3.65) { if (Math.abs(((m + 80) % 40) - 20) < 2.2) continue; const sh = ["#e6d2b0", "#cfd9c9", "#e3c7bd", "#d6dbe2", "#ecdca0"][Math.abs(Math.round(m * 7)) % 5];   // 시장 칸 (뒤)
    el(br, "rect", { x: X(m), y: Y(5.7), width: 3.45 * S, height: 3.3 * S, fill: sh, stroke: INK, "stroke-width": 1 }); el(br, "rect", { x: X(m) + 5, y: Y(4.6), width: 3.45 * S - 10, height: 1.7 * S, fill: "#ffffff", opacity: 0.55 }); }
  el(br, "rect", { x: 0, y: Y(6.0), width: 1600, height: 0.3 * S, fill: G3, stroke: INK, "stroke-width": 1.2 });                // 시장 지붕
  el(br, "rect", { x: 0, y: Y(2.4), width: 1600, height: 0.2 * S, fill: G2, stroke: INK, "stroke-width": 1 });                  // 보행로
  el(br, "rect", { x: 0, y: Y(0.9), width: 1600, height: 0.9 * S, fill: G1, stroke: INK, "stroke-width": 1.5 });                // 상판
  el(br, "rect", { x: 0, y: Y(0.9) - 2, width: 1600, height: 5, fill: RED });                                                    // 레일
  const walkers = [[-48, 1, 0.9], [-31, -1, 0.7], [33, 1, 0.8], [52, -1, 1.0], [12, 1, 0.75]].map(([m, d, v]) => ({ g: person(br, 1, "#5a5d63"), m, d, v }));
  const pf = el(svg, "g");                                                        // 플랫폼 (원점 = 대차 가운데 · 날개 밑면)
  const body = el(pf, "g");
  el(body, "rect", { x: -6.85 * S, y: 4.2 * S, width: 13.7 * S, height: 4.2 * S, fill: WOOD, stroke: INK, "stroke-width": 2, rx: 3 });
  for (let i = 0; i < 6; i++) el(body, "rect", { x: -6.2 * S + i * 2.15 * S, y: 5.0 * S, width: 1.5 * S, height: 2.3 * S, fill: "#cfe3ee", stroke: INK, "stroke-width": 1.2 });
  const hcore = el(body, "rect", { x: -1.625 * S, y: -1.5 * S, width: 3.25 * S, height: 9.0 * S, fill: "#f4f4f2", stroke: INK, "stroke-width": 2 });
  const car = el(body, "rect", { x: -1.3 * S, y: 0, width: 1.3 * S, height: 2.1 * S, fill: RED, opacity: 0 });
  el(body, "rect", { x: -2.725 * S, y: -3.7 * S, width: 5.45 * S, height: 2.2 * S, fill: "#f4f4f2", stroke: INK, "stroke-width": 2 });   // 머리칸
  el(body, "rect", { x: 1.625 * S, y: -1.7 * S, width: 2.15 * S, height: 0.2 * S, fill: G3, stroke: INK, "stroke-width": 1 });        // 건넘 발판
  el(body, "rect", { x: -3.775 * S, y: -1.7 * S, width: 2.15 * S, height: 0.2 * S, fill: G3, stroke: INK, "stroke-width": 1 });
  el(pf, "rect", { x: -2.85 * S, y: -0.65 * S, width: 5.7 * S, height: 0.65 * S, fill: RED, stroke: INK, "stroke-width": 1.2 });        // 대차 (날개)
  const lines = [0, 1, 2].map((i) => el(svg, "path", { d: "", stroke: G3, "stroke-width": 3, "stroke-linecap": "round", opacity: 0 }));
  const me = person(svg, 1.25, RED); me.setAttribute("opacity", 0);
  const L1 = label(svg, X(-9), Y(0.75), "레일", -1, 60), L2 = label(svg, X(0), Y(-2.5), "코어 · 계단과 승강기", -1, 150), L3 = label(svg, X(3.2), Y(3.3), "건넘 발판", 1, 150), L4 = label(svg, X(16), Y(4.9), "보행로 · 시장", 1, 90);
  const dir = el(svg, "g", { opacity: 0 }); el(dir, "path", { d: "M0 0 h120 m-16 -9 l16 9 l-16 9", stroke: RED, "stroke-width": 3.5, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" });
  return { dur: 25, render(t) {
    wipe.setAttribute("width", (1600 * expoOut(seg(t, 0, 1.6))).toFixed(0));
    cores.forEach((c, i) => { const k = expoOut(seg(t, 0.25 + i * 0.12, 1.3 + i * 0.12)); c.setAttribute("transform", `translate(0 ${((1 - k) * 60).toFixed(1)})`); });
    for (const w of walkers) { const m = ((w.m + w.d * w.v * t + 50) % 100 + 100) % 100 - 50; w.g.setAttribute("transform", `translate(${X(m).toFixed(1)} ${Y(2.4)}) scale(${w.d} 1)`); }
    const k = expoOut(seg(t, 1.4, 7.2)), px = X(-95 * (1 - k)); pf.setAttribute("transform", `translate(${px.toFixed(1)} ${Y(0.9)})`);
    const v = seg(t, 1.6, 5) < 1 ? 1 - seg(t, 3.2, 6) : 0;                                                                         // 속도선
    lines.forEach((ln, i) => { ln.setAttribute("opacity", (v * 0.8).toFixed(2)); const y = Y(0.9) + (5 + i * 1.2) * S, x = px - 7.6 * S - i * 14; ln.setAttribute("d", `M${x} ${y} h${-(50 + i * 28) * v}`); });
    dir.setAttribute("opacity", (seg(t, 1.8, 2.2) * (1 - seg(t, 6, 6.6))).toFixed(2)); dir.setAttribute("transform", `translate(${(px + 7.6 * S).toFixed(1)} ${Y(0.9) + 6.3 * S})`);
    show(L1, t, 3.2);
    const up = inOut(seg(t, 8.6, 11.6)); car.setAttribute("opacity", seg(t, 8.2, 8.6).toFixed(2)); car.setAttribute("y", ((5.4 - 9.0 * up) * S).toFixed(1));      // 승강기: 아래 주거층 → 걷는 면
    hcore.setAttribute("fill", t > 8.2 && t < 12.2 ? "#fbe9e7" : "#f4f4f2"); show(L2, t, 8.8);
    const w1 = seg(t, 12.4, 14.6), w2 = seg(t, 15.2, 21.5); me.setAttribute("opacity", seg(t, 12.2, 12.5).toFixed(2));
    me.setAttribute("transform", `translate(${X(0.6 + 3.0 * w1 + 13 * w2).toFixed(1)} ${Y(2.4)})`); show(L3, t, 12.8); show(L4, t, 16.2);
  } };
}
// ── ② 브릿지 단면: 가로 = 폭 방향 (오른쪽이 시장 쪽) — 1m = 30px ──
function sectionScene(svg) {
  const S = 38, X0 = 930, Y0 = 322, X = (m) => X0 + m * S, Y = (m) => Y0 - m * S;
  const R = (p, x0, y0, x1, y1, fill, sw = 2, extra = {}) => el(p, "rect", { x: X(Math.min(x0, x1)), y: Y(Math.max(y0, y1)), width: Math.abs(x1 - x0) * S, height: Math.abs(y1 - y0) * S, fill, stroke: INK, "stroke-width": sw, ...extra });
  el(svg, "rect", { x: 0, y: Y(-12.4), width: 1600, height: 500, fill: SEA });
  const bandUp = el(svg, "rect", { x: X(-6.2), y: Y(6.4), width: 17.6 * S, height: 4.0 * S, fill: TINT_UP, opacity: 0, rx: 8 }), bandDn = el(svg, "rect", { x: X(-6.2), y: Y(0.2), width: 17.6 * S, height: 9.3 * S, fill: TINT_DN, opacity: 0, rx: 8 });
  const parts = [];                                                                // [묶음, 시작, 어디서 (dx, dy)]
  const P = (t0, dx, dy) => { const g = el(svg, "g"); parts.push([g, t0, dx, dy]); return g; };
  let g = P(0.2, 0, 220); R(g, 4.2, -12.6, 6.5, 5.7, G2); el(g, "path", { d: `M${X(4.2)} ${Y(2.4)} H${X(6.5)} M${X(4.2)} ${Y(0)} H${X(6.5)}`, stroke: INK, "stroke-width": 1, opacity: 0.4 });      // 코어
  g = P(0.9, 160, 0); R(g, 2.85, 0, 10.0, 0.9, G1);                                                                                              // 상판 (시장 쪽)
  g = P(1.2, -160, 0); R(g, -2.85, 0, -4.8, 0.9, G1);                                                                                            // 상판 (열린 쪽)
  g = P(1.9, 0, -70); const railR = R(g, 1.25, 0, 2.85, 0.9, RED), railL = R(g, -1.25, 0, -2.85, 0.9, RED);                                       // 레일 받침
  g = P(2.5, 0, -60); R(g, 3.0, 2.2, 6.35, 2.4, G2, 1.5); R(g, -3.0, 2.2, -4.8, 2.4, G2, 1.5); R(g, 3.0, 0.9, 3.25, 2.2, G2, 1.2); R(g, -4.55, 0.9, -4.8, 2.2, G2, 1.2);   // 보행 슬래브
  g = P(3.1, 120, 0); R(g, 6.35, 0.9, 10.0, 5.7, "#f2e6cf", 2); R(g, 6.35, 3.25, 10.0, 3.4, G2, 1.2); R(g, 6.6, 3.6, 7.6, 5.4, "#cfe3ee", 1.2); R(g, 8.0, 1.2, 9.7, 3.0, "#cfe3ee", 1.2);    // 시장 칸 (복층)
  g = P(3.6, 0, -80); R(g, 2.9, 5.7, 10.5, 6.0, G3, 1.5);                                                                                        // 지붕
  g = P(4.0, 0, -80); R(g, -3.2, 4.9, 4.2, 5.3, G2, 1.5); R(g, -3.2, 0.9, -2.9, 4.9, G2, 1.2);                                                    // 틈을 건너는 보 · 매단 판
  const ppl = [[3.6, 5.9, 0.5, 0.0], [5.6, 3.5, 0.42, 1.3], [-3.3, -4.5, 0.38, 2.1]].map(([a, b, v, ph]) => ({ g: person(svg, 1.55, "#4b4e54"), a, b, v, ph }));
  const pf = el(svg, "g", { opacity: 0 });                                         // 플랫폼 단면 (원점 = 틈 가운데 · 레일 윗면)
  el(pf, "rect", { x: -3.55 * S, y: 4.2 * S, width: 7.1 * S, height: 4.2 * S, fill: WOOD, stroke: INK, "stroke-width": 2.5, rx: 4 });
  el(pf, "rect", { x: -3.1 * S, y: 5.0 * S, width: 1.6 * S, height: 2.2 * S, fill: "#cfe3ee", stroke: INK, "stroke-width": 1.2 }); el(pf, "rect", { x: 1.5 * S, y: 5.0 * S, width: 1.6 * S, height: 2.2 * S, fill: "#cfe3ee", stroke: INK, "stroke-width": 1.2 });
  el(pf, "rect", { x: -1.0 * S, y: -3.7 * S, width: 2.0 * S, height: 11.2 * S, fill: "#f4f4f2", stroke: INK, "stroke-width": 2.5 });                 // 코어 + 머리칸
  el(pf, "path", { d: `M${-1.0 * S} ${-1.5 * S} H${1.0 * S}`, stroke: INK, "stroke-width": 1.5 });
  const wing = el(pf, "rect", { x: -2.6 * S, y: -0.65 * S, width: 5.2 * S, height: 0.65 * S, fill: "#e0596a", stroke: INK, "stroke-width": 2 });
  const car = el(pf, "rect", { x: -0.72 * S, y: 0, width: 1.44 * S, height: 2.0 * S, fill: RED, opacity: 0 });
  const me = person(svg, 1.9, RED); me.setAttribute("opacity", 0);
  const cut = el(svg, "path", { d: `M${X(-7)} ${Y(8.2)} H${X(11.6)}`, stroke: RED, "stroke-width": 2, "stroke-dasharray": "14 9", opacity: 0 });
  const LU = label(svg, X(10.6), Y(4.3), "위 · 사람이 걷는 층", 1, 50), LD = label(svg, X(3.6), Y(-5.2), "아래 · 플랫폼이 지나는 층", 1, 210), LR = label(svg, X(-2.05), Y(0.45), "레일", -1, 120), LC = label(svg, X(0), Y(3.6), "코어 · 승강기와 계단", -1, 190), LM = label(svg, X(8.2), Y(2.1), "시장", 1, 110);
  return { dur: 26, render(t) {
    for (const [gp, t0, dx, dy] of parts) { const k = expoOut(seg(t, t0, t0 + 0.9)), o = seg(t, t0, t0 + 0.25); gp.setAttribute("opacity", o.toFixed(2)); gp.setAttribute("transform", `translate(${(dx * (1 - k)).toFixed(1)} ${(dy * (1 - k)).toFixed(1)})`); }
    cut.setAttribute("opacity", (seg(t, 0, 0.4) * (1 - seg(t, 1.6, 2.2))).toFixed(2)); cut.setAttribute("stroke-dashoffset", (-t * 60).toFixed(0));
    bandUp.setAttribute("opacity", (0.75 * inOut(seg(t, 5.2, 5.9))).toFixed(2)); show(LU, t, 5.8); show(LM, t, 6.6);
    for (const p of ppl) { const u = 0.5 - 0.5 * Math.cos((t * p.v + p.ph) * 1.3), x = p.a + (p.b - p.a) * u, d = Math.sin((t * p.v + p.ph) * 1.3) >= 0 ? 1 : -1; p.g.setAttribute("opacity", seg(t, 4.6, 5.2).toFixed(2)); p.g.setAttribute("transform", `translate(${X(x).toFixed(1)} ${Y(2.4)}) scale(${(p.b > p.a ? d : -d)} 1)`); }
    const k = seg(t, 9.6, 11.4), sc = 0.55 + 0.45 * spring(k, 0.8, 8); pf.setAttribute("opacity", seg(t, 9.6, 10.0).toFixed(2));                    // 플랫폼이 이쪽으로 다가와 레일에 얹힘
    pf.setAttribute("transform", `translate(${X(0)} ${Y(0.9)}) scale(${sc.toFixed(3)})`); pf.style.filter = k < 1 ? `blur(${((1 - k) * 7).toFixed(1)}px)` : "";
    const fl = seg(t, 11.3, 11.5) * (1 - seg(t, 11.9, 12.6)); railR.setAttribute("fill", fl > 0.3 ? "#ff5a66" : RED); railL.setAttribute("fill", fl > 0.3 ? "#ff5a66" : RED); wing.setAttribute("fill", fl > 0.3 ? "#ff8a93" : "#e0596a");
    show(LR, t, 11.6); bandDn.setAttribute("opacity", (0.7 * inOut(seg(t, 12.4, 13.1))).toFixed(2)); show(LD, t, 13.0);
    const up = inOut(seg(t, 16.4, 19.2)); car.setAttribute("opacity", seg(t, 16.0, 16.4).toFixed(2)); car.setAttribute("y", ((5.4 - 9.0 * up) * S).toFixed(1)); show(LC, t, 16.8);
    const w = seg(t, 19.8, 24.5); me.setAttribute("opacity", seg(t, 19.5, 19.8).toFixed(2)); me.setAttribute("transform", `translate(${X(0.2 + 6.6 * w).toFixed(1)} ${Y(2.4)})`);
  } };
}
export function mountAnim(host, name) {
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 1600 900"); svg.setAttribute("preserveAspectRatio", "xMidYMin slice");
  svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif"; host.append(svg);
  const sc = name === "section" ? sectionScene(svg) : platformScene(svg); let t0 = performance.now(), raf = 0, off = false;
  const loop = () => { if (off || !svg.isConnected) return; sc.render(Math.min(sc.dur, (performance.now() - t0) / 1000)); raf = requestAnimationFrame(loop); };
  sc.render(0); raf = requestAnimationFrame(loop); const iv = setInterval(() => { if (off || !svg.isConnected) { clearInterval(iv); return; } sc.render(Math.min(sc.dur, (performance.now() - t0) / 1000)); }, 120);   // 창이 가려져 rAF 가 안 와도
  return { dur: sc.dur, stop() { off = true; cancelAnimationFrame(raf); clearInterval(iv); }, seek(t) { t0 = performance.now() - t * 1000; } };
}
