// 발표 화면 — 설정 창 (G 키 · 오른쪽 위 톱니): 바다 · 날씨 · 화질.
// tidewater 의 설정(바다 상태 Calm · Breezy · Choppy · Storm, 바람 세기 · 방향 · 취송 거리 · 너울 · 날카로움, 흰 물결, 물 맑기, 바닥 빛 무늬, 배 자국 / 구름 · 시간 · 해 방위 · 높이 /
// 안티앨리어싱 · 노출 · 그늘 · 번짐 · 렌즈 · 채도 · 대비 · 비네트 · 화각 · 그림자 · 물 반사 · 지금 상태)을
// 우리 화면에 맞게 옮김. 고른 값은 이 브라우저에만 기억 (localStorage, 없어도 기본값으로 동작).
import * as THREE from "three";
import { PRESETS } from "./env.js";
import { WEATHER } from "./weather.js";

const KEY = "present-settings-v1";
const CSS = `
#set-btn{position:fixed;right:18px;top:132px;z-index:30;width:38px;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(16,22,28,.62);
  color:#e8eef2;font:20px/36px system-ui;text-align:center;cursor:pointer;backdrop-filter:blur(6px)}
#set-btn:hover{background:rgba(30,40,48,.8)}
body.clean #set-btn,body.st-on #set-btn{display:none}
#set{position:fixed;right:18px;top:178px;z-index:31;width:330px;max-height:calc(100vh - 200px);overflow:auto;border-radius:12px;background:rgba(14,19,24,.86);color:#e6edf1;
  font:13px/1.45 "Pretendard","Malgun Gothic",system-ui;border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 40px rgba(0,0,0,.35);backdrop-filter:blur(8px);display:none}
#set.on{display:block}
#set .tabs{display:flex;gap:4px;padding:10px 10px 0}
#set .tabs button{flex:1;padding:7px 0;border:0;border-radius:8px 8px 0 0;background:transparent;color:#9fb0bb;font:inherit;cursor:pointer}
#set .tabs button.on{background:rgba(255,255,255,.08);color:#fff;font-weight:600}
#set .pane{display:none;padding:12px 14px 14px;background:rgba(255,255,255,.04)}
#set .pane.on{display:block}
#set h4{margin:10px 0 6px;font-size:12px;color:#8fa4b0;font-weight:600;letter-spacing:.02em}
#set .chips{display:flex;flex-wrap:wrap;gap:6px}
#set .chips button{padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:transparent;color:#dfe7ec;font:inherit;cursor:pointer}
#set .chips button.on{background:#e8eef2;color:#111;border-color:#e8eef2}
#set label.sl{display:grid;grid-template-columns:96px 1fr 46px;align-items:center;gap:8px;margin:6px 0}
#set label.sl input{width:100%;accent-color:#8fd0ff}
#set label.sl output{text-align:right;color:#aebcc5;font-variant-numeric:tabular-nums}
#set .note{color:#8a9aa4;font-size:12px;margin-top:8px}
#set .tod{margin:4px 0 10px}
#set .tod .hd{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px}
#set .tod .hd span{color:#dfe7ec;font-weight:600}
#set .tod .hd b{color:#f2b866;font:600 15px/1 ui-monospace,Consolas,monospace;letter-spacing:.04em}
#set .tod canvas{width:100%;display:block;border-radius:10px;cursor:pointer}
#set .tod input{width:100%;margin:8px 0 0;height:8px;border-radius:6px;appearance:none;-webkit-appearance:none;outline:none;
  background:linear-gradient(90deg,#0c1220 0%,#141c33 18%,#6d4a52 24%,#c98a5a 27%,#8fb6e8 33%,#7fb0ee 50%,#8fb6e8 67%,#c98a5a 73%,#6d4a52 77%,#141c33 83%,#0c1220 100%)}
#set .tod input::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#f2b866;border:2px solid #1a1f26;cursor:pointer}
#set .tod .tk{display:flex;justify-content:space-between;color:#7d8d98;font:10.5px ui-monospace,Consolas,monospace;margin-top:3px}
#set .tg{display:flex;justify-content:space-between;align-items:center;margin:8px 0}
#set .tg i{width:38px;height:22px;border-radius:12px;background:rgba(255,255,255,.16);position:relative;cursor:pointer;transition:background .15s}
#set .tg i::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#e8eef2;transition:left .15s}
#set .tg.on i{background:#6fcfc0}
#set .tg.on i::after{left:19px}
#set .live{display:grid;grid-template-columns:1fr auto;row-gap:7px;margin:4px 0 6px}
#set .live span{color:#b9c6ce}
#set .live b{font:600 13px ui-monospace,Consolas,monospace;color:#e8eef2;text-align:right}
#set .reset{padding:10px 14px 14px;display:flex;flex-direction:column;gap:6px;border-top:1px solid rgba(255,255,255,.08)}
#set .reset button{padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#e8eef2;font:inherit;cursor:pointer}
#set .reset button:hover{background:rgba(255,255,255,.14)}
#set .reset span{color:#8a9aa4;font-size:11.5px}
`;

export function createSettings({ water, env, post, rain, hud, quality, setQuality, boats = null, motes = null, renderer = null, camera = null, info = null, live = null, setScale = null }) {
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  const btn = document.createElement("div"); btn.id = "set-btn"; btn.title = "설정 (G)"; btn.textContent = "⚙"; document.body.append(btn);
  const box = document.createElement("div"); box.id = "set"; document.body.append(box);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { saved = {}; }
  const S = {
    sea: saved.sea || water.sea.preset || "breezy", wind: saved.wind ?? water.sea.wind, windDir: saved.windDir ?? water.sea.windDir, amp: saved.amp ?? 1,
    whitecaps: saved.whitecaps ?? water.sea.whitecaps, clarity: saved.clarity ?? water.sea.clarity, sss: saved.sss ?? 1,
    surf: saved.surf ?? (water.presets[saved.sea || water.sea.preset]?.surf ?? 0.32), period: saved.period ?? (water.presets[saved.sea || water.sea.preset]?.period ?? 9),
    weather: saved.weather || "clear", cover: saved.coverV === 2 ? (saved.cover ?? 0.2) : 0.2, coverV: 2, fog: saved.fog ?? 1,   /* 구름 양 기본 20% (2026-12-10 사용자) — 예전에 저장된 값보다 먼저 */
    aa: saved.aa || (post.opts.taa ? "taa" : "msaa"), exposure: saved.exposure ?? post.opts.exposure, ao: saved.ao ?? post.opts.ao, bloom: saved.bloom ?? post.opts.bloom,
    rays: saved.sunV === 2 ? (saved.rays ?? post.opts.rays) : post.opts.rays, flare: saved.sunV === 2 ? (saved.flare ?? post.opts.flare) : post.opts.flare, grain: saved.grain ?? post.opts.grain,
    fetch: saved.fetch ?? water.sea.fetch, chop: saved.chop ?? water.sea.chop, swell: saved.swell ?? water.sea.swell, caustic: saved.caustic ?? 1, wake: saved.wake ?? 1,
    azOff: saved.sunV === 2 ? (saved.azOff ?? -15) : -15, sunV: 2,   /* 해를 화면 왼쪽으로 15° (2026-12-10 사용자: 해가 너무 반짝임 — 살짝 왼쪽, 고정적으로) */ elOff: saved.elOff ?? 0, sat: saved.sat ?? 1, con: saved.con ?? 1, vig: saved.vig ?? post.opts.vignette, fov: saved.fov ?? 0,
    time: saved.time ?? null, advance: false, tspeed: saved.tspeed ?? 0.05, ev: saved.ev ?? Math.log2(Math.max(0.05, saved.exposure ?? post.opts.exposure)), rscale: saved.rscale ?? 1, sharp: saved.sharp ?? 0.45,
    shadows: saved.shadows ?? true, refl: saved.refl ?? true, gi: saved.gi ?? false, motes: saved.motes ?? 1, spray: saved.spray ?? 1, cshadow: saved.cshadow ?? 1,
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* 저장 안 돼도 됨 */ } };
  let setFlowFn = () => {}, getFlowFn = () => 0;                         // 해 흐름 (하늘 칸에서 채움 · Y 키)

  // ── 적용 ──
  let envT = 0;
  const refreshEnvSoon = () => { clearTimeout(envT); envT = setTimeout(() => env.refreshEnv(), 180); };
  function applySea(spectrum = true) {
    const p = { chop: S.chop, whitecaps: S.whitecaps, clarity: S.clarity };
    if (spectrum) Object.assign(p, { wind: S.wind, windDir: S.windDir, fetch: S.fetch, swell: S.swell });
    water.setSea(p);
    water.uniforms.uAmp.value = S.amp; water.uniforms.uSSS.value = S.sss; water.uniforms.uShoreAmp.value = S.surf; water.uniforms.uShorePeriod.value = S.period;
    water.uniforms.uRough.value = S.weather === "rain" || S.weather === "storm" ? 0.07 : 0.035;
    env.U.uCaustic.value = S.caustic; env.U.uWindK.value = THREE.MathUtils.clamp(0.55 + S.wind / 9, 0.6, 2.2) * (S.weather === "storm" ? 1.25 : 1);
    if (boats?.wake) { boats.wake.visible = S.wake > 0.01; boats.wake.material.uniforms.uL.value = S.wake; }
  }
  const base = { sun: env.U.uSunColor.value.clone(), fog: env.U.uFogColor.value.clone(), fogSun: env.U.uFogSun.value.clone(), bounce: env.U.uBounce.value.clone() };
  function applyWeather() {
    const w = WEATHER[S.weather] || WEATHER.clear, p = env.state.p;
    env.U.uSunColor.value.copy(base.sun).multiplyScalar(w.sun); env.U.uBounce.value.copy(base.bounce).multiplyScalar(w.sun);
    env.U.uFogColor.value.copy(base.fog); env.U.uFogSun.value.copy(base.fogSun).lerp(base.fog, 1 - w.sun);
    const cover = S.cover ?? w.cover ?? p.cover;
    env.U.uCover.value = cover;
    const k = w.sun;
    if (env.csm) for (const l of env.csm.lights) l.intensity = env.sun.intensity * k;
    env.sun.userData.k = k;
    env.U.uFogDensity.value = p.fog * w.fog * S.fog;
    if (w.fog > 1.5) env.U.uFogColor.value.lerp(new THREE.Color(0.3, 0.33, 0.36).multiplyScalar((0.7 + 0.6 * w.sun) * (p.night ? 0.12 : 1)), 0.75);   // 밤이면 잿빛 안개도 어둡게
    applyPost();
    rain.set(w.rain); env.U.uWet.value = w.rain ? 1 : S.weather === "overcast" ? 0.25 : 0;
    // 비 · 뇌우: 낮에도 공간 · 가게 창에 불 (어두운 날 켜 둔 불 — uLamp, 밤이면 그대로 1) · 렌즈에 빗방울 · 불빛 번짐 조금
    env.state.gloom = w.rain ? (w.lightning ? 0.5 : 0.38) : 0; env.U.uLamp.value = Math.max(env.U.uNight.value, env.state.gloom);
    post.opts.rainDrops = w.rain ? (w.lightning ? 0.5 : 0.34) : 0; post.opts.bloom = S.bloom * (w.rain ? 1.35 : 1);
    if (w.lightning) env.U.uFogColor.value.multiplyScalar(0.7);                 // 뇌우: 더 어둡게
    refreshEnvSoon();
  }
  // 시간(T 키 · 설정)이 바뀌면 날씨를 그 위에 다시
  const setPreset0 = env.setPreset;
  const rebase = () => { base.sun.copy(env.U.uSunColor.value); base.fog.copy(env.U.uFogColor.value); base.fogSun.copy(env.U.uFogSun.value); base.bounce.copy(env.U.uBounce.value); applyWeather(); applyPost(); };
  env.setPreset = (name) => { setPreset0(name); rebase(); };
  const setTime0 = env.setTime; env.setTime = (h) => { setTime0(h); rebase(); };                  // 하루 시각으로 바꿀 때도 날씨를 그 위에 다시 얹음
  let lastShadows = true;
  function applyPost() {
    S.exposure = Math.pow(2, S.ev); post.opts.sharp = S.sharp;
    post.opts.taa = S.aa === "taa"; post.opts.exposure = S.exposure * (env.state.p.exposure || 1) * (env.state.p.night ? 1 : ({ rain: 1.6, storm: 1.45, overcast: 1.2 })[S.weather] || 1);   // 비 · 흐린 낮: 눈이 어둠에 맞춰진 만큼 노출을 올림 (전에는 낮 비가 해 진 뒤처럼 어두웠음) post.opts.ao = S.ao; post.opts.bloom = S.bloom;
    const ws = (WEATHER[S.weather] || WEATHER.clear).sun;                // 흐림 · 비 = 빛줄기 · 렌즈 반짝임 없음
    post.opts.rays = S.rays * (ws > 0.5 ? 1 : 0); post.opts.flare = S.flare * (ws > 0.5 ? 1 : 0); post.opts.grain = S.grain;
    post.opts.saturation = S.sat; post.opts.contrast = S.con; post.opts.vignette = S.vig;
    { const cover = S.cover ?? ((WEATHER[S.weather] || WEATHER.clear).cover ?? env.state.p.cover);           // 구름 그림자: 구름이 듬성할 때 뚜렷 · 흐리면 하늘 전체라 없음
      post.opts.cloudShadow = S.cshadow * THREE.MathUtils.smoothstep(cover, 0.25, 0.55) * (1 - THREE.MathUtils.smoothstep(cover, 0.85, 0.98)) * (env.state.p.night ? 0 : 1);
      post.opts.cloudDir.copy(env.state.sunDir); const wd = THREE.MathUtils.degToRad(S.windDir); post.opts.cloudWind.set(Math.cos(wd), Math.sin(wd)).multiplyScalar(2 + S.wind * 0.9); }
    water.refl.on = S.refl;
    post.opts.gi = S.gi ? 0.6 : 0;                                         // 빛 튐 (화면 공간 간접광) — 사진 단추는 늘 켬
    if (S.shadows !== lastShadows) {                                       // 바뀔 때만 (그림자 끄고 켜기는 셰이더를 다시 만들게 함)
      lastShadows = S.shadows;
      if (env.csm) for (const l of env.csm.lights) l.castShadow = S.shadows;
      if (renderer) renderer.shadowMap.autoUpdate = S.shadows;
    }
  }

  // ── 화면 ──
  const tabs = [["sea", "바다"], ["sky", "하늘 · 날씨"], ["view", "화질 · 성능"]];
  box.innerHTML = `<div class="tabs">${tabs.map(([k, n], i) => `<button data-t="${k}" class="${i ? "" : "on"}">${n}</button>`).join("")}</div>` +
    tabs.map(([k], i) => `<div class="pane ${i ? "" : "on"}" data-p="${k}"></div>`).join("") +
    `<div class="reset"><button>처음 값으로 되돌리기</button><span>발표 전에 눌러 두면 바꾼 설정이 모두 지워집니다 (화면을 다시 불러옴)</span></div>`;
  box.querySelector(".reset button").onclick = () => { try { localStorage.removeItem(KEY); } catch { /* 없음 */ } location.reload(); };
  for (const b of box.querySelectorAll(".tabs button")) b.onclick = () => {
    for (const x of box.querySelectorAll(".tabs button")) x.classList.toggle("on", x === b);
    for (const x of box.querySelectorAll(".pane")) x.classList.toggle("on", x.dataset.p === b.dataset.t);
  };
  const pane = (k) => box.querySelector(`.pane[data-p="${k}"]`);
  const h4 = (el, t) => { const h = document.createElement("h4"); h.textContent = t; el.append(h); };
  function chips(el, list, cur, on) {
    const d = document.createElement("div"); d.className = "chips";
    for (const [k, n] of list) { const b = document.createElement("button"); b.textContent = n; b.dataset.k = k; b.classList.toggle("on", k === cur());
      b.onclick = () => { on(k); for (const x of d.children) x.classList.toggle("on", x.dataset.k === cur()); }; d.append(b); }
    el.append(d); return d;
  }
  const sliders = [];
  function slider(el, name, key, min, max, step, fmt, on) {
    const l = document.createElement("label"); l.className = "sl";
    l.innerHTML = `<span>${name}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
    const inp = l.querySelector("input"), out = l.querySelector("output");
    const show = () => { inp.value = S[key]; out.textContent = fmt(S[key]); };
    inp.oninput = () => { S[key] = +inp.value; out.textContent = fmt(S[key]); on(); save(); };
    show(); sliders.push(show); el.append(l);
  }
  const f1 = (v) => (+v).toFixed(1), f2 = (v) => (+v).toFixed(2), pc = (v) => `${Math.round(v * 100)}%`;
  // 바다
  {
    const el = pane("sea");
    h4(el, "바다 상태");
    chips(el, Object.entries(water.presets).map(([k, v]) => [k, v.name]), () => S.sea, (k) => {
      const p = water.presets[k]; S.sea = k; S.wind = p.wind; S.whitecaps = p.whitecaps; S.surf = p.surf; S.period = p.period; S.fetch = p.fetch; S.chop = p.chop; S.swell = p.swell; applySea(); for (const f of sliders) f(); save();
    });
    let specT = 0; const spec = () => { clearTimeout(specT); specT = setTimeout(() => applySea(true), 120); };
    slider(el, "바람 세기", "wind", 0.5, 25, 0.1, (v) => `${f1(v)} m/s`, spec);
    slider(el, "바람 방향", "windDir", -180, 180, 1, (v) => `${Math.round(v)}°`, spec);
    slider(el, "파도 높이", "amp", 0, 2, 0.01, pc, () => { water.uniforms.uAmp.value = S.amp; });
    slider(el, "흰 물결", "whitecaps", 0, 1, 0.01, f2, () => applySea(false));
    slider(el, "물 맑기", "clarity", 0.2, 2, 0.01, f2, () => applySea(false));
    slider(el, "마루 투과", "sss", 0, 2, 0.01, f2, () => { water.uniforms.uSSS.value = S.sss; });
    slider(el, "취송 거리", "fetch", 5, 800, 5, (v) => `${Math.round(v)} km`, spec);
    slider(el, "너울", "swell", 0, 2, 0.01, f2, spec);
    slider(el, "날카로움", "chop", 0, 1.6, 0.01, f2, () => applySea(false));
    slider(el, "바닥 빛 무늬", "caustic", 0, 2, 0.01, f2, () => applySea(false));
    slider(el, "배 자국", "wake", 0, 2, 0.01, f2, () => applySea(false));
    h4(el, "해변 파도");
    slider(el, "높이", "surf", 0, 1.4, 0.01, (v) => `${(v * 2).toFixed(2)} m`, () => { water.uniforms.uShoreAmp.value = S.surf; });
    slider(el, "주기", "period", 5, 16, 0.1, (v) => `${f1(v)} 초`, () => { water.uniforms.uShorePeriod.value = S.period; });
    slider(el, "물보라", "spray", 0, 2, 0.01, f2, () => { /* main 이 매 프레임 state.spray 를 읽음 */ });
    const n = document.createElement("div"); n.className = "note";
    n.textContent = "4겹 FFT 파도(Tessendorf · JONSWAP) — tidewater 방식. 바람이 세고 오래 불수록(바다 상태) 긴 파도와 흰 물결이 늘어납니다. 물에 들어가려면 걷기에서 깊은 물로 걸어 들어가면 헤엄 (C 잠수 · Space 떠오름).";
    el.append(n);
  }
  // 하늘 · 날씨
  {
    const el = pane("sky");
    // 해 (tidewater 설정 창 Sky › Sun 처럼): 하루 시각 — 해 궤적 그림(누르면 그 시각) + 0 ~ 24시 슬라이더 · 해 방위 · 시간 흐름
    h4(el, "해");
    const PRE_H = { golden: 17.4, day: 12.5, morning: 7.6, dusk: 18.7, night: 23, time: 12 };
    const tod = document.createElement("div"); tod.className = "tod";
    tod.innerHTML = `<div class="hd"><span>하루 시각</span><b></b></div><canvas width="600" height="300"></canvas><input type="range" min="0" max="24" step="0.01"><div class="tk"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>`;
    el.append(tod);
    const tcv = tod.querySelector("canvas"), tx = tcv.getContext("2d"), tin = tod.querySelector("input"), tlab = tod.querySelector("b");
    const hourNow = () => S.time ?? PRE_H[env.state.preset] ?? 12;
    function drawTod() {
      const h = hourNow(), W = tcv.width, H = tcv.height, hy = H * 0.68, cx = W / 2, rx = W * 0.4, ry = H * 0.5;
      const elv = env.sunAt(h).el, day = THREE.MathUtils.smoothstep(elv, -8, 12), low = Math.exp(-Math.pow((elv - 2) / 7, 2));
      const g = tx.createLinearGradient(0, 0, 0, hy);
      const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)), rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
      const top = mix(mix([10, 14, 28], [58, 104, 196], day), [70, 74, 120], low * 0.5), bot = mix(mix([18, 24, 44], [178, 206, 238], day), [238, 150, 92], low * 0.85);
      g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot)); tx.fillStyle = g; tx.fillRect(0, 0, W, hy);
      const g2 = tx.createLinearGradient(0, hy, 0, H); g2.addColorStop(0, rgb(mix([16, 22, 34], [44, 58, 74], day))); g2.addColorStop(1, "rgb(10,14,20)"); tx.fillStyle = g2; tx.fillRect(0, hy, W, H - hy);
      tx.strokeStyle = "rgba(255,255,255,.55)"; tx.lineWidth = 2; tx.setLineDash([2, 9]); tx.beginPath(); tx.ellipse(cx, hy, rx, ry, 0, 0, Math.PI * 2); tx.stroke(); tx.setLineDash([]);
      tx.fillStyle = "rgba(255,255,255,.9)"; tx.font = "600 17px ui-monospace,Consolas,monospace"; tx.textAlign = "center";
      for (const [hh, lx, ly] of [[6, -1, 0], [12, 0, -1], [18, 1, 0], [0, 0, 1]]) { const a = (hh - 12) / 24 * Math.PI * 2, x = cx + rx * Math.sin(a), y = hy - ry * Math.cos(a);
        tx.beginPath(); tx.arc(x, y, 3.5, 0, 7); tx.fill(); tx.fillText(String(hh).padStart(2, "0"), x + lx * 2, y + (ly < 0 ? -12 : 26)); }
      const a = (h - 12) / 24 * Math.PI * 2, sx = cx + rx * Math.sin(a), sy = hy - ry * Math.cos(a), up = sy < hy;
      const gl = tx.createRadialGradient(sx, sy, 2, sx, sy, up ? 54 : 26); gl.addColorStop(0, up ? "rgba(255,240,205,1)" : "rgba(190,205,235,.9)"); gl.addColorStop(0.25, up ? "rgba(255,214,150,.75)" : "rgba(150,170,210,.4)"); gl.addColorStop(1, "rgba(255,200,120,0)");
      tx.fillStyle = gl; tx.beginPath(); tx.arc(sx, sy, up ? 54 : 26, 0, 7); tx.fill();
      tx.fillStyle = up ? "#fff7e4" : "#cfd8ea"; tx.beginPath(); tx.arc(sx, sy, up ? 15 : 9, 0, 7); tx.fill();
      tx.textAlign = "left"; tx.fillStyle = "#fff"; tx.font = "700 22px 'Pretendard','Malgun Gothic',system-ui"; tx.fillText(S.time == null ? (PRESETS[env.state.preset]?.name || "") : env.timeName(h), 26, 40);
      tlab.textContent = `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`; tin.value = h;
    }
    let todT = 0, todLast = 0;
    const setHour = (h, now = false) => { S.time = ((h % 24) + 24) % 24; S.elOff = 0; env.state.elOff = 0; drawTod();
      const run = () => { todLast = performance.now(); env.setTime(S.time); applyWeather(); for (const f of sliders) f(); for (const x of pchips.children) x.classList.remove("on"); };
      clearTimeout(todT); if (now || performance.now() - todLast > 90) run(); else todT = setTimeout(run, 90); save(); };
    tin.oninput = () => setHour(+tin.value);
    tcv.onclick = (e) => { const r = tcv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.68; setHour((Math.atan2(x / 0.4, -y / 0.5) / (Math.PI * 2) * 24 + 12 + 24) % 24, true); };
    { let sunT2 = 0; slider(el, "해 방위", "azOff", -180, 180, 1, (v) => `${v > 0 ? "+" : ""}${Math.round(v)}°`, () => { env.state.azOff = S.azOff; clearTimeout(sunT2); sunT2 = setTimeout(() => { env.setPreset(env.state.preset); applyWeather(); }, 120); }); }
    const adv = document.createElement("div"); adv.className = "tg"; adv.innerHTML = `<span>시간 흐름</span><i></i>`; el.append(adv);
    const setAdv = (v) => { S.advance = !!v; adv.classList.toggle("on", S.advance); if (S.advance && S.time == null) S.time = hourNow(); };
    adv.querySelector("i").onclick = () => setAdv(!S.advance);
    slider(el, "흐르는 빠르기", "tspeed", 0.005, 1, 0.005, (v) => `${(+v).toFixed(3)} 시간/초`, () => {});
    setInterval(() => { if (S.advance) setHour(hourNow() + S.tspeed * 0.25, true); }, 250);
    h4(el, "빠른 고르기");
    const pchips = chips(el, Object.entries(PRESETS).filter(([k]) => k !== "time").map(([k, v]) => [k, v.name]), () => (S.time == null ? env.state.preset : ""), (k) => { S.time = null; setAdv(false); env.setPreset(k); applyWeather(); drawTod(); save(); });
    h4(el, "날씨");
    chips(el, Object.entries(WEATHER).map(([k, v]) => [k, v.name]), () => S.weather, (k) => { S.weather = k; S.cover = null; applyWeather(); applySea(false); for (const f of sliders) f(); save(); });
    S.cover = S.cover ?? null;
    const coverView = { get cover() { return S.cover ?? (WEATHER[S.weather].cover ?? env.state.p.cover); } };
    const l = document.createElement("label"); l.className = "sl";
    l.innerHTML = `<span>구름 양</span><input type="range" min="0" max="1" step="0.01"><output></output>`;
    const ci = l.querySelector("input"), co = l.querySelector("output");
    const cshow = () => { ci.value = coverView.cover; co.textContent = pc(coverView.cover); };
    ci.oninput = () => { S.cover = +ci.value; co.textContent = pc(S.cover); applyWeather(); save(); };   // (applyWeather → applyPost 가 구름 그림자도)
    cshow(); sliders.push(cshow); el.append(l);
    slider(el, "연무 (안개)", "fog", 0.2, 4, 0.01, f2, applyWeather);
    slider(el, "빛줄기", "rays", 0, 1.5, 0.01, f2, applyPost);
    slider(el, "구름 그림자", "cshadow", 0, 1.5, 0.01, f2, applyPost);
    if (motes) { slider(el, "공기 입자", "motes", 0, 2, 0.01, f2, () => motes.set(S.motes)); motes.set(S.motes); }
    slider(el, "노출", "ev", -3, 3, 0.1, (v) => `${v > 0 ? "+" : ""}${(+v).toFixed(1)} EV`, applyPost);
    h4(el, "해 높이 (빠른 고르기 위에 더함)");
    { let sunT = 0; slider(el, "높이", "elOff", -12, 40, 0.5, (v) => `${v > 0 ? "+" : ""}${f1(v)}°`, () => { if (S.time != null) return; env.state.elOff = S.elOff; clearTimeout(sunT); sunT = setTimeout(() => env.setPreset(env.state.preset), 150); }); }
    env.state.azOff = S.azOff; env.state.elOff = S.elOff;
    // 시간 흐름 (Y 키 · 예전 '해 흐름'): 켜면 하루 시각이 흘러감
    setFlowFn = (k) => setAdv(!!k); getFlowFn = () => (S.advance ? 1 : 0);
    if (S.time != null) { env.state.elOff = 0; env.setTime(S.time); }
    drawTod();
  }
  // 화질
  {
    const el = pane("view");
    if (live) {
      h4(el, "지금");
      const lv = document.createElement("div"); lv.className = "live"; lv.innerHTML = `<span>프레임</span><b></b><span>CPU (한 장)</span><b></b><span>렌더 크기</span><b></b>`; el.append(lv);
      const bs = lv.querySelectorAll("b");
      setInterval(() => { if (!box.classList.contains("on")) return; const v = live(); bs[0].textContent = `${v.fps} fps`; bs[1].textContent = `${v.cpu.toFixed(2)} ms`; bs[2].textContent = `${v.w} × ${v.h}`; }, 500);
    }
    h4(el, "품질");
    slider(el, "렌더 배율", "rscale", 0.5, 1, 0.05, (v) => `${Math.round(v * 100)}%`, () => setScale?.());
    h4(el, "안티앨리어싱");
    chips(el, [["taa", "TAA (시간 누적)"], ["msaa", "MSAA 4x 만"]], () => S.aa, (k) => { S.aa = k; applyPost(); save(); });
    slider(el, "선명도", "sharp", 0, 1, 0.01, f2, applyPost);
    chips(el, [["high", "높음"], ["mid", "보통"], ["low", "낮음"]], quality, (k) => setQuality(k));
    h4(el, "화면 효과");
    slider(el, "그늘(AO)", "ao", 0, 1.2, 0.01, f2, applyPost);
    slider(el, "번짐", "bloom", 0, 0.2, 0.005, (v) => (+v).toFixed(3), applyPost);
    slider(el, "렌즈 반짝임", "flare", 0, 1.5, 0.01, f2, applyPost);
    slider(el, "필름 입자", "grain", 0, 0.06, 0.001, (v) => (+v).toFixed(3), applyPost);
    slider(el, "채도", "sat", 0.5, 1.5, 0.01, f2, applyPost);
    slider(el, "대비", "con", 0.8, 1.3, 0.01, f2, applyPost);
    slider(el, "비네트", "vig", 0, 1, 0.01, f2, applyPost);
    if (camera) slider(el, "화각 (걷기)", "fov", 0, 100, 1, (v) => (v < 30 ? "기본" : `${Math.round(v)}°`), () => { window.__fovWalk = S.fov >= 30 ? S.fov : 0; if (window.__mode === "walk") { camera.fov = window.__fovWalk || 68; camera.updateProjectionMatrix(); } });
    window.__fovWalk = S.fov >= 30 ? S.fov : 0;
    h4(el, "켜고 끄기");
    const tgl = (name, key) => { const t = document.createElement("div"); t.className = "tg" + (S[key] ? " on" : ""); t.innerHTML = `<span>${name}</span><i></i>`; t.querySelector("i").onclick = () => { S[key] = !S[key]; t.classList.toggle("on", S[key]); applyPost(); save(); }; el.append(t); };
    tgl("그림자", "shadows"); tgl("물 반사", "refl"); tgl("빛 튐 (SSGI · 약 1ms)", "gi");
    if (live) { const dn = document.createElement("div"); dn.className = "note"; el.append(dn); setInterval(() => { if (box.classList.contains("on")) { const v = live(); dn.textContent = `한 장 ${v.ms} ms · 1% 낮음 ${v.low} fps · 배율 ${(+v.scale).toFixed(2)} · ${v.gpu}`; } }, 1000); }
  }
  const toggle = (v) => { box.classList.toggle("on", v ?? !box.classList.contains("on")); if (box.classList.contains("on") && document.pointerLockElement) document.exitPointerLock(); };
  btn.onclick = () => toggle();
  box.addEventListener("keydown", (e) => e.stopPropagation());
  box.addEventListener("mousedown", (e) => e.stopPropagation());
  // 처음 적용
  applySea(true); applyPost(); applyWeather();
  return { toggle, state: S, applyWeather, applySea, setFlow: (k) => setFlowFn(k), flow: () => getFlowFn(),
    resetSun: () => { S.elOff = 0; S.azOff = 0; S.time = null; env.state.elOff = 0; env.state.azOff = 0; setFlowFn(0); env.setPreset(env.state.preset); for (const f of sliders) f(); save(); } };
}
