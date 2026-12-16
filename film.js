// 세계관 도입부 — 흑백 기록 영화.
//   2026-11-26 사용자: leap-for-mankind 의 '도입부 영상 송출 방식'이 좋음 (소리는 필요 없음) → 영상을 옛 브라운관 텔레비전으로 내보냄 (film.crt 기본 켬):
//   검은 바탕 위 둥근 모서리 · 가운데가 불룩한 화면, 가로 주사선 · 형광체 세로 줄(RGB) · 밝은 띠가 천천히 내려감 · 유리 반사 · 가장자리 어두움 · 은은한 번짐,
//   네 귀퉁이 금색 고리 단추(오른쪽 위 = 건너뛰기, 왼쪽 아래 = 다음). 소리는 film.sound 가 true 일 때만 (기본 없음 — 들어가기 단추 하나).
//   참고: leap-for-mankind.com 의 처음 (날짜 · 장소 자막 → '소리와 함께 들어가기' → 흑백 기록 영상 + 육성 + 자막).
//   우리 것 = 발표.json story.film: 날짜 · 장소 판 → 숏마다 그림(발표/카드/ — 흑백 · 천천히 미는 카메라) 또는 실시간 3D(주거동이 달리는 장면을 흑백으로) + 타자기 자막
//   + 필름 입자 · 세로 긁힘 · 깜박임 · 화면 흔들림 · 가장자리 어두움 · 릴 번호 / 시간.
//   소리(모두 Web Audio 로 만듦 — 받은 파일 없음): 영사기 모터 + 초당 24번 딸깍 · 낮은 지속음 · 파도 같은 잡음 · 자막 타자 소리, 그리고 브라우저 음성(ko-KR)이 있으면 내레이션.
//   클릭 · Space = 다음 숏, Esc = 영화 건너뛰기. 끝나면 이야기(점 · 선 · 면 지도)로 이어짐.
const CSS = `
#film{position:fixed;inset:0;z-index:60;background:#0b0c0e;color:#e9e6dc;font-family:"D2Coding","Consolas","Noto Sans Mono","Malgun Gothic",monospace;overflow:hidden;user-select:none;cursor:pointer}
#film.live{background:transparent}
#film .fm-shot{position:absolute;inset:0;opacity:0;transition:opacity .9s}
#film .fm-shot.on{opacity:1}
#film .fm-shot img{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;filter:grayscale(1) contrast(1.28) brightness(.82);transform-origin:var(--ox,50%) var(--oy,45%);animation:fmkb var(--kb,18s) linear both}
@keyframes fmkb{from{transform:scale(1) translate(0,0)}to{transform:scale(var(--kbs,1.14)) translate(var(--tx,-1.5%),var(--ty,-1%))}}
#film .fm-shot video{position:absolute;inset:-3%;width:106%;height:106%;object-fit:cover;filter:grayscale(1) contrast(1.22) brightness(.86)}
#film .fm-shots::after{content:"";position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(to bottom,rgba(0,0,0,0),rgba(0,0,0,.62));pointer-events:none;z-index:2}
#film .fm-cap{text-shadow:0 0 6px rgba(0,0,0,.95),0 1px 2px rgba(0,0,0,.9)}
#film .fm-weave{position:absolute;inset:0;animation:fmweave .33s steps(2) infinite}
@keyframes fmweave{0%{transform:translate(0,0)}50%{transform:translate(.6px,-.8px)}100%{transform:translate(-.5px,.5px)}}
#film .fm-grain{position:absolute;inset:0;width:100%;height:100%;mix-blend-mode:overlay;opacity:.36;pointer-events:none;image-rendering:pixelated}
#film .fm-scr{position:absolute;inset:0;pointer-events:none}
#film .fm-scr i{position:absolute;top:0;bottom:0;width:1px;background:rgba(255,255,255,.22)}
#film .fm-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 46%,rgba(0,0,0,.62) 100%)}
#film .fm-flick{position:absolute;inset:0;pointer-events:none;background:#000;opacity:0}
#film .fm-bar{position:absolute;left:0;right:0;height:9.5vh;background:#060607;pointer-events:none}
#film .fm-bar.t{top:0}#film .fm-bar.b{bottom:0}
#film .fm-tc{position:absolute;top:calc(9.5vh + 18px);right:34px;font-size:13px;letter-spacing:.18em;color:rgba(233,230,220,.72);text-shadow:0 0 6px #000}
#film .fm-rec{position:absolute;top:calc(9.5vh + 18px);left:34px;font-size:13px;letter-spacing:.18em;color:rgba(233,230,220,.72);text-shadow:0 0 6px #000}
#film .fm-cap{position:absolute;left:8vw;right:8vw;bottom:calc(9.5vh + 5vh);text-align:center;font-size:clamp(17px,2.05vw,30px);line-height:1.6;letter-spacing:.02em;text-shadow:0 0 12px #000,0 2px 3px #000;word-break:keep-all}
#film .fm-cap small{display:block;margin-top:.25em;font-size:1em;color:inherit}   /* 2026-12-13 사용자: 두 줄 모두 큰 글 */
#film .fm-cap .cur{display:inline-block;width:.55em;height:1em;background:#e9e6dc;vertical-align:-.12em;margin-left:.1em;margin-right:-.65em;animation:fmcur .7s steps(1) infinite}
#film .fm-cap .gh{color:transparent;text-shadow:none}
@keyframes fmcur{50%{opacity:0}}
#film .fm-slate{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#23272f;gap:14px;transition:opacity .9s}
#film .fm-slate .yr{font-size:clamp(40px,7vw,104px);letter-spacing:.08em;font-weight:700;color:#3a404b}
#film .fm-slate .yr.set{color:#e9e6dc}
#film .fm-slate .pl{font-size:clamp(13px,1.3vw,19px);letter-spacing:.32em;color:rgba(233,230,220,.8);min-height:1.4em}
#film .fm-slate .go{margin-top:5vh;display:flex;flex-direction:column;align-items:center;gap:12px;opacity:0;transition:opacity .8s}
#film .fm-slate .go.on{opacity:1}
#film .fm-slate button{font:inherit;font-size:14px;letter-spacing:.24em;color:#23272f;background:#f1c84c;border:0;padding:13px 26px;cursor:pointer}
#film .fm-slate a{font-size:12px;letter-spacing:.2em;color:rgba(233,230,220,.6);text-decoration:underline;cursor:pointer}
#film .fm-load{position:absolute;left:34px;bottom:22px;font-size:11px;letter-spacing:.16em;color:rgba(233,230,220,.45)}
#film .fm-hint{position:absolute;right:34px;bottom:22px;font-size:11px;letter-spacing:.16em;color:rgba(233,230,220,.45)}
#film.out{opacity:0;transition:opacity 1.1s}
/* ── 브라운관 송출 (film.crt) ── */
#film.crt{background:#030304}
#film.crt.live{background:transparent}
#film.crt .fm-bar{display:none}
#film.crt .fm-tv{position:absolute;left:6.5vw;right:6.5vw;top:6vh;bottom:6vh;border-radius:4.2vw / 7.5vh;overflow:hidden;background:#000}
#film.crt.live .fm-tv{background:transparent}
#film.crt .fm-tv .fm-shot img,#film.crt .fm-tv .fm-shot video{filter:grayscale(1) contrast(1.32) brightness(1.02) blur(.35px)}
#film.crt .fm-hole{position:absolute;left:6.5vw;right:6.5vw;top:6vh;bottom:6vh;border-radius:4.2vw / 7.5vh;box-shadow:0 0 0 120vmax #030304,inset 0 0 5vw 1.2vw rgba(0,0,0,.9),inset 0 0 1.2vw rgba(0,0,0,.8);pointer-events:none;z-index:4}
#film.crt .fm-scan{position:absolute;left:6.5vw;right:6.5vw;top:6vh;bottom:6vh;border-radius:4.2vw / 7.5vh;pointer-events:none;z-index:3;
  background:repeating-linear-gradient(to bottom,rgba(0,0,0,.34) 0,rgba(0,0,0,.34) 1px,rgba(0,0,0,0) 1px,rgba(0,0,0,0) 3px),
    repeating-linear-gradient(to right,rgba(255,40,40,.07) 0,rgba(255,40,40,.07) 1px,rgba(40,255,90,.07) 1px,rgba(40,255,90,.07) 2px,rgba(60,90,255,.07) 2px,rgba(60,90,255,.07) 3px)}
#film.crt .fm-roll{position:absolute;left:6.5vw;right:6.5vw;top:6vh;bottom:6vh;border-radius:4.2vw / 7.5vh;overflow:hidden;pointer-events:none;z-index:3}
#film.crt .fm-roll::before{content:"";position:absolute;left:0;right:0;height:22%;top:-25%;background:linear-gradient(to bottom,rgba(255,255,255,0),rgba(210,225,255,.07),rgba(255,255,255,0));animation:fmroll 7.5s linear infinite}
@keyframes fmroll{to{top:105%}}
#film.crt .fm-glass{position:absolute;left:6.5vw;right:6.5vw;top:6vh;bottom:6vh;border-radius:4.2vw / 7.5vh;pointer-events:none;z-index:3;
  background:radial-gradient(ellipse 70% 55% at 30% 18%,rgba(255,255,255,.075),rgba(255,255,255,0) 60%),radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%)}
#film.crt .fm-vig,#film.crt .fm-scr{display:none}
#film.crt .fm-grain{opacity:.2;mix-blend-mode:screen}
#film.crt .fm-weave{animation:fmjit 4.3s steps(1) infinite}
@keyframes fmjit{0%,93%,100%{transform:none}94%{transform:translate(0,-2px) skewX(.4deg)}95%{transform:translate(1px,1px)}96%{transform:none}}
#film.crt .fm-cap{bottom:calc(6vh + 5.5vh);color:#f2efe6;text-shadow:0 0 8px rgba(160,200,255,.35),0 0 2px #000,0 2px 3px #000}
#film.crt .fm-rec{top:calc(6vh + 3.2vh);left:calc(6.5vw + 2.6vw);z-index:5}
#film.crt .fm-tc{top:calc(6vh + 3.2vh);right:calc(6.5vw + 2.6vw);z-index:5}
#film.crt .fm-dot{position:absolute;width:24px;height:24px;border-radius:50%;border:1.5px solid rgba(214,174,82,.85);box-shadow:0 0 10px rgba(214,174,82,.25);z-index:6;display:grid;place-items:center;color:rgba(214,174,82,.95);font-size:11px;cursor:pointer}
#film.crt .fm-dot.tl{left:2.4vw;top:2.6vh}#film.crt .fm-dot.tr{right:2.4vw;top:2.6vh}#film.crt .fm-dot.bl{left:2.4vw;bottom:2.6vh}#film.crt .fm-dot.br{right:2.4vw;bottom:2.6vh}
#film.crt .fm-dot:hover{background:rgba(214,174,82,.15)}
#film.crt .fm-hint,#film.crt .fm-load{bottom:2.9vh;z-index:6}#film.crt .fm-hint{right:calc(2.4vw + 38px)}#film.crt .fm-load{left:calc(2.4vw + 38px)}
#film.crt .fm-slate{background:#23272f;z-index:8}
#film.crt .fm-slate button{width:150px;height:150px;border-radius:50%;background:transparent;border:2px solid rgba(214,174,82,.9);color:rgba(240,206,120,.95);letter-spacing:.3em;font-size:13px;padding:0;box-shadow:0 0 24px rgba(214,174,82,.18),inset 0 0 18px rgba(214,174,82,.12);transition:background .3s}
#film.crt .fm-slate button:hover{background:rgba(214,174,82,.12)}
#film.crt .fm-slate a{display:none}
#film .fm-dot,#film .fm-hint{display:none!important}   /* 모서리 금색 고리 · 오른쪽 아래 키 안내 숨김 (2026-12-13 사용자) — 클릭 · Space · Esc 는 그대로 */
`;
const plain = (s) => String(s || "").replace(/<[^>]+>/g, "");
import { startOpening } from "./opening.js";

// ── 소리: 영사기 · 지속음 · 파도 · 타자 ──
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ac = new AC(), master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  const noiseBuf = (sec, brown) => { const b = ac.createBuffer(1, Math.floor(ac.sampleRate * sec), ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; };
  const loop = (buf) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  // 영사기: 모터 웅웅(띠 통과 잡음) + 초당 24번 필름 걸림 소리
  const mot = loop(noiseBuf(2, false)), mf = ac.createBiquadFilter(); mf.type = "bandpass"; mf.frequency.value = 520; mf.Q.value = 0.9; const mg = ac.createGain(); mg.gain.value = 0.05; mot.connect(mf).connect(mg).connect(master);
  const tick = ac.createBuffer(1, Math.floor(ac.sampleRate / 24), ac.sampleRate); { const d = tick.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = i < 90 ? (Math.random() * 2 - 1) * (1 - i / 90) : 0; }
  const tk = loop(tick), tf = ac.createBiquadFilter(); tf.type = "highpass"; tf.frequency.value = 1400; const tg = ac.createGain(); tg.gain.value = 0.09; tk.connect(tf).connect(tg).connect(master);
  // 낮은 지속음 (두 음 + 느린 떨림)
  const pad = ac.createGain(); pad.gain.value = 0.0; const pf = ac.createBiquadFilter(); pf.type = "lowpass"; pf.frequency.value = 420; pad.connect(pf).connect(master);
  for (const [f, g] of [[55, 0.5], [82.41, 0.32], [110.3, 0.2], [164.8, 0.1]]) { const o = ac.createOscillator(); o.type = "triangle"; o.frequency.value = f; const og = ac.createGain(); og.gain.value = g; o.connect(og).connect(pad); o.start();
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.08; const lg = ac.createGain(); lg.gain.value = g * 0.4; lfo.connect(lg).connect(og.gain); lfo.start(); }
  // 파도 같은 잡음 (갈색 잡음 + 9초 주기 밀려옴)
  const sea = loop(noiseBuf(6, true)), sf = ac.createBiquadFilter(); sf.type = "lowpass"; sf.frequency.value = 900; const sg = ac.createGain(); sg.gain.value = 0.0; sea.connect(sf).connect(sg).connect(master);
  const sl = ac.createOscillator(); sl.frequency.value = 0.11; const slg = ac.createGain(); slg.gain.value = 0.05; sl.connect(slg).connect(sg.gain); sl.start();
  const key = () => { const s = ac.createBufferSource(); s.buffer = tick; const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2300 + Math.random() * 900; f.Q.value = 2; const g = ac.createGain(); g.gain.value = 0.16; s.connect(f).connect(g).connect(master); s.start(); };
  const t = () => ac.currentTime;
  return { ac, key,
    start() { ac.resume?.(); master.gain.linearRampToValueAtTime(0.9, t() + 1.2); pad.gain.linearRampToValueAtTime(0.16, t() + 4); },
    sea(on) { sg.gain.cancelScheduledValues(t()); sg.gain.linearRampToValueAtTime(on ? 0.11 : 0.0, t() + 1.5); },
    stop() { master.gain.cancelScheduledValues(t()); master.gain.linearRampToValueAtTime(0, t() + 1.0); setTimeout(() => ac.close().catch(() => {}), 1400); } };
}

export function playFilm({ film, url, ready, onLive, loadText, onClosing }) {
  return new Promise((resolve) => {
    const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
    const root = document.createElement("div"); root.id = "film";
    const crt = film.crt !== false, sound = film.sound === true;
    if (crt) root.classList.add("crt");
    root.innerHTML = `<div class="fm-weave">${crt ? '<div class="fm-tv"><div class="fm-shots"></div></div>' : '<div class="fm-shots"></div>'}</div><canvas class="fm-grain" width="320" height="180"></canvas><div class="fm-scr"><i></i><i></i><i></i></div><div class="fm-vig"></div><div class="fm-flick"></div>
      ${crt ? '<div class="fm-scan"></div><div class="fm-roll"></div><div class="fm-glass"></div><div class="fm-hole"></div><div class="fm-dot tl"></div><div class="fm-dot tr" title="건너뛰기 (ESC)">✕</div><div class="fm-dot bl" title="다음 (SPACE)">›</div><div class="fm-dot br"></div>' : ""}
      <div class="fm-bar t"></div><div class="fm-bar b"></div><div class="fm-rec"></div><div class="fm-tc"></div><div class="fm-cap"></div>
      <div class="fm-load"></div><div class="fm-hint"></div>`;
    document.body.append(root);
    const $ = (q) => root.querySelector(q), shotsEl = $(".fm-shots"), cap = $(".fm-cap"), tc = $(".fm-tc"), rec = $(".fm-rec");
    let slate = null;
    // 첫 화면 (opening.js — 화살표 리본 → 트리거 → MAKES · 회색 길 → 영화). film.opening: false 면 예전 날짜 판.
    const opc = film.opening, useOp = opc !== false && !(opc && opc.on === false) && !/[?&]op=0/.test((window.__MQ ?? location.search));   // 주소 ?op=0 = 예전 날짜 판
    let op = null;
    const shots = (film.shots || []).filter((s) => s && !s.off);
    const VO = {};                                                            // 미리 받아 둔 나레이션
    if (film.voice !== false) for (const s of shots) if (s.voice) { const o = new Audio(); o.preload = "auto"; o.src = url(s.voice); VO[s.voice] = o; }
    for (const s of shots) { if (s.img) { const im = new Image(); im.src = url(s.img); } if (s.vid) { const l = document.createElement("link"); l.rel = "preload"; l.as = "video"; l.href = url(s.vid); document.head.append(l); } }
    // closing = finish() 를 부른 뒤 (사라지는 1.1초 동안 포함): 그 뒤로는 어떤 숏도 다시 시작하지 않음.
    //   2026-11-27 고침 — 예전엔 사라지는 동안 누른 클릭 · Space, 또는 늦게 온 내레이션 길이(loadedmetadata)가 go() 를 다시 불러
    //   보이지 않는 영화가 뒤에서 계속 돌다가 마지막 실시간 숏에서 화면을 흑백 · 이야기 모드로 바꾸고, 이미 끝났으니 되돌리지 못해 화면이 멈췄음.
    let audio = null, voice = false, i = -1, timer = 0, typer = 0, done = false, closing = false, live = false, t0 = 0, raf = 0, curEl = null;
    // 입자 · 긁힘 · 깜박임
    const gc = $(".fm-grain"), gx = gc.getContext("2d"), gi = gx.createImageData(gc.width, gc.height), scr = [...root.querySelectorAll(".fm-scr i")], flick = $(".fm-flick");
    let gt = 0;
    const frame = (now) => {
      if (done) return; raf = requestAnimationFrame(frame);
      if (now - gt > 70) { gt = now; const d = gi.data; for (let k = 0; k < d.length; k += 4) { const v = 96 + Math.random() * 130; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255; } gx.putImageData(gi, 0, 0);
        for (const s of scr) { if (Math.random() < 0.35) { s.style.left = (Math.random() * 100).toFixed(2) + "%"; s.style.opacity = Math.random() < 0.5 ? 0 : (0.25 + Math.random() * 0.6).toFixed(2); } }
        flick.style.opacity = (Math.random() < 0.08 ? 0.16 : Math.random() * 0.045).toFixed(3); }
      if (t0) { const s = (now - t0) / 1000, f = Math.floor(s * 24) % 24; tc.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}:${String(f).padStart(2, "0")}`; }
      if (loadText) $(".fm-load").textContent = loadText() || "";
    };
    raf = requestAnimationFrame(frame);
    let vo = null, music = null;
    const hush = (o) => { const v0 = o.volume, t = performance.now(); const f = () => { const u = (performance.now() - t) / 220; if (u >= 1) { o.pause(); return; } o.volume = v0 * (1 - u); requestAnimationFrame(f); }; f(); };   // 넘길 때 말이 뚝 끊기지 않게
    const sayFile = (src, s) => { try { vo?.pause(); vo = VO[src] || new Audio(url(src)); delete VO[src]; vo.volume = film.voice_volume ?? 1; vo.play().catch(() => { vo = null; say(s.text + (s.sub ? ". " + s.sub : "")); });
      const me = vo; vo.addEventListener("loadedmetadata", () => { if (closing || me !== vo || shots[i] !== s || !isFinite(me.duration)) return; const need = vo.duration + 1.3, left = (s.sec || 0) - (performance.now() - shotT) / 1000;
        if (film.auto === true && need > left) { clearTimeout(timer); timer = setTimeout(() => go(i + 1), need * 1000); } }); } catch { /* */ } };   // 말이 끝나기 전에 다음 숏으로 넘어가지 않게
    let shotT = 0;
    const say = (text) => { if (!voice || !window.speechSynthesis) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(plain(text)); u.lang = "ko-KR"; u.rate = film.voice_rate ?? 0.92; u.pitch = film.voice_pitch ?? 0.8; u.volume = 1;
      const v = speechSynthesis.getVoices().find((x) => /ko[-_]KR/i.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } catch { /* 음성이 없는 브라우저 */ } };
    // 두 줄을 차례로 타이핑 (2026-12-13 사용자: 둘째 줄이 효과 없이 한꺼번에 생겨 어색함) — 아직 안 나온 글자는 투명하게 자리만 잡아 줄이 흔들리지 않게
    let typing = null;
    const type = (text, sub, vt) => {                                          // vt = 나레이션이 있을 때 [첫 줄 처음 · 끝(, 둘째 줄 처음 · 끝)] 초 — 말하는 속도로 글이 쳐짐 (2026-12-16)
      clearInterval(typer); const a = plain(text), b = sub ? plain(sub) : "", gap = b ? 8 : 0, total = a.length + gap + b.length; let n = 0;
      const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
      const line = (t, k, cur) => `${esc(t.slice(0, k))}${cur ? '<span class="cur"></span>' : ""}<span class="gh">${esc(t.slice(k))}</span>`;
      const draw = () => { const k1 = Math.min(n, a.length), k2 = Math.max(0, n - a.length - gap), on2 = b && n > a.length + gap;
        cap.innerHTML = line(a, k1, !on2) + (b ? `<small>${line(b, k2, on2)}</small>` : ""); };
      typing = () => { n = total; draw(); clearInterval(typer); typing = null; };
      draw();
      if (vt) { const at = (t) => (t < vt[0] ? 0 : t < vt[1] || !b ? Math.ceil(a.length * Math.min(1, (t - vt[0]) / (vt[1] - vt[0]) * 1.04)) : t < vt[2] - 0.15 ? a.length : a.length + gap + Math.ceil(b.length * Math.min(1, Math.max(0, (t - vt[2] + 0.15) / (vt[3] - vt[2]) * 1.04)))), tS = performance.now();
        typer = setInterval(() => { const wall = (performance.now() - tS) / 1000, t = vo && vo.currentTime > 0 ? (vo.ended ? 999 : vo.currentTime) : wall > 1.5 ? wall - 1.5 : 0; const m = Math.min(total, Math.max(n, at(t))); if (m !== n) { n = m; draw(); } if (n >= total) { clearInterval(typer); typing = null; } }, 40); return; }
      typer = setInterval(() => { n++; draw(); const ch = n <= a.length ? a[n - 1] : b[n - a.length - gap - 1]; if (audio && ch && ch !== " " && n % 2) audio.key();
        if (n >= total) { clearInterval(typer); typing = null; } }, 1000 / (film.cps || 22));
    };
    const setLive = (on) => { if (on === live) return; live = on; root.classList.toggle("live", on); onLive?.(on); audio?.sea(on); };
    function go(k) {
      if (closing || done) return;
      clearTimeout(timer); if (k >= shots.length) return finish(); i = k; const s = shots[k];
      const useLive = s.live && ready?.();
      if (s.live && !useLive && !s.img && !s.vid) return go(k + 1);                      // 세계가 아직 안 지어졌으면 실시간 숏은 건너뜀
      setLive(!!useLive);
      const el = document.createElement("div"); el.className = "fm-shot";
      if (!useLive && s.vid) { const v = document.createElement("video"); v.src = url(s.vid); v.muted = true; v.loop = s.loop === true;   /* 2026-12-13: 손으로 넘기므로 되감기(튀는 컷) 없이 끝 장면에서 멈춤 */ v.playsInline = true; v.autoplay = true; v.playbackRate = s.rate || 0.85; if (s.img) v.poster = url(s.img); el.append(v); v.play().catch(() => {}); }
      else if (!useLive && s.img) { const kb = s.kb || {}; el.innerHTML = `<img src="${url(s.img)}" alt="" style="--ox:${kb.ox ?? 50}%;--oy:${kb.oy ?? 45}%;--kbs:${kb.s ?? 1.14};--tx:${kb.tx ?? "-1.5%"};--ty:${kb.ty ?? "-1%"};--kb:${(s.sec || 12) + 4}s">`; }
      shotsEl.append(el); requestAnimationFrame(() => el.classList.add("on")); const old = curEl; curEl = el; if (old) { old.classList.remove("on"); setTimeout(() => old.remove(), 1000); }
      rec.textContent = `${film.reel || "REEL"} ${String(k + 1).padStart(2, "0")} / ${String(shots.length).padStart(2, "0")}${s.place ? " · " + s.place : ""}`;
      shotT = performance.now(); { const o = vo; vo = null; if (o) hush(o); }
      if (voice && s.voice) sayFile(s.voice, s); type(s.text, s.sub, voice && s.voice ? s.voice_t : null); if (!(voice && s.voice)) say(s.text + (s.sub ? ". " + s.sub : ""));
      const len = plain(s.text).length + plain(s.sub).length * 0.7;
      if (film.auto === true) timer = setTimeout(() => go(k + 1), 1000 * (s.sec || Math.max(7, Math.min(16, 3.5 + len * 0.13))));   // 2026-12-13 사용자: 늘 손으로 넘김 (film.auto: true 면 예전처럼)
    }
    function finish() {
      if (done || closing) return; closing = true; clearTimeout(timer); clearInterval(typer); try { speechSynthesis?.cancel(); } catch { /* */ }
      op?.dispose(); op = null; try { onClosing?.(); } catch { /* */ }   // 사라지기 시작할 때 다음 화면(이야기 첫 카드)을 밑에 깔아 둠 — 예전엔 1.1초 동안 3D 세계가 잠깐 비쳤음 (2026-12-13 사용자: 그 장면 삭제)
      root.classList.add("out"); root.style.pointerEvents = "none"; audio?.stop(); if (vo) hush(vo);
      if (music) { const m = music, v0 = m.volume, tF = performance.now(); const fade = () => { const u = (performance.now() - tF) / 1100; if (u >= 1) { m.pause(); return; } m.volume = v0 * (1 - u); requestAnimationFrame(fade); }; fade(); }
      setTimeout(() => { done = true; cancelAnimationFrame(raf); setLive(false); root.remove(); st.remove(); window.removeEventListener("keydown", onKey, true); resolve(); }, 1150);
    }
    function begin(withSound) {
      if (t0) return; voice = film.voice !== false;                                  // 나레이션은 영사기 효과음(film.sound)과 따로 (2026-12-16: 효과음 없이 나레이션만)
      if (withSound) { audio = makeAudio(); audio?.start(); if (film.music) { try { music = new Audio(url(film.music)); music.loop = true; music.volume = film.music_volume ?? 0.32; music.play().catch(() => { music = null; }); } catch { /* */ } } }
      if (slate) { const s = slate; s.style.opacity = 0; setTimeout(() => s.remove(), 950); }
      t0 = performance.now(); $(".fm-hint").textContent = "클릭 · SPACE 다음   ESC 건너뛰기"; go(0);
    }
    const skipAll = () => { op?.dispose(); op = null; if (!t0) t0 = 1; finish(); };
    // 첫 화면에서 길로 들어가기 — 세계가 다 지어진 뒤에만 (짓는 동안 화면 쓰레드가 멈춰 영화로 넘어가는 순간이 끊겼음). 그 전에 누르면 다 되자마자.
    let opWait = 0;
    const opGo = () => { if (!op || op.cut) return; if (!ready || ready()) { op.go(); return; } op.wait(true); if (!opWait) opWait = setInterval(() => { if (!op) { clearInterval(opWait); return; } if (ready()) { clearInterval(opWait); op.go(); } }, 200); };
    const onKey = (e) => { if (done) return;
      if (!t0) { if (e.key === "Enter" || e.key === " ") { if (op) opGo(); else if (slate) begin(sound); } else if (e.key === "Escape") skipAll(); return; }
      if (e.key === " " || e.key === "ArrowRight" || e.key === "Enter") { if (typing) typing(); else go(i + 1); } else if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", onKey, true);
    root.addEventListener("click", (e) => { e.stopPropagation(); if (!t0) { opGo(); return; } if (typing) typing(); else go(i + 1); });
    root.querySelector(".fm-dot.tr")?.addEventListener("click", (e) => { e.stopPropagation(); skipAll(); });
    root.querySelector(".fm-dot.bl")?.addEventListener("click", (e) => { e.stopPropagation(); if (t0) go(i + 1); else opGo(); });
    // 날짜 판 (예전 첫 화면 — 첫 화면을 못 그리거나 film.opening: false 일 때): 해가 빠르게 넘어가다 멈춤 → 장소 → 들어가기
    function makeSlate() {
      if (slate || t0 || done) return;
      slate = document.createElement("div"); slate.className = "fm-slate";
      slate.innerHTML = `<div class="yr">1972</div><div class="pl"></div><div class="go">${sound ? "<button>소리와 함께 보기</button><a>소리 없이 보기</a>" : "<button>들어가기</button>"}</div>`;
      root.append(slate);
      const yr = slate.querySelector(".yr"), pl = slate.querySelector(".pl"), goEl = slate.querySelector(".go");
      slate.querySelector("button").addEventListener("click", (e) => { e.stopPropagation(); begin(sound); });
      slate.querySelector("a")?.addEventListener("click", (e) => { e.stopPropagation(); begin(false); });
      const y0 = film.year_from ?? 1972, y1 = film.year ?? 2046, tA = performance.now();
      const roll = () => { if (t0 || done) return; const u = Math.min(1, (performance.now() - tA) / 2600), e = 1 - Math.pow(1 - u, 3); yr.textContent = String(Math.round(y0 + (y1 - y0) * e));
        if (u < 1) requestAnimationFrame(roll); else { yr.classList.add("set"); yr.textContent = film.year_text || String(y1); pl.textContent = film.place || ""; setTimeout(() => goEl.classList.add("on"), 500); } };
      roll();
    }
    if (useOp) op = startOpening({ host: root, cfg: opc && typeof opc === "object" ? opc : {},
      isReady: () => !ready || !!ready(), onCut: () => begin(sound), onFail: () => { op = null; makeSlate(); } });
    else makeSlate();
  });
}
