import { playFilm } from "./film.js";
// 발표 화면 — 시작 이야기 (게임 오프닝처럼 그림 카드로 세계관을 들려줌).
//   중간마감(Makes — Station / Synapse / Space) 그림을 그대로 씀: 자본 콜라주 → 기억의 골목 → 트레이싱지 지도 → 9개 Station 스케치 → Synapse → 주거동(실시간 3D 목탄)
//   → Space → Makes → 끝에 B동(둥지) 스케치가 실제 장면으로 물들며 시작.
//   글 · 그림 · 순서 = 발표.json 의 "story" (고치면 다음에 열 때 반영). 그림 = projects/<이름>/발표/카드/.
//   조작: 클릭 · Space · → 다음 (글이 나오는 중이면 한 번에 다 보이기) · ← 이전 · Esc 건너뛰기.
//   글이 나타나는 움직임은 CSS 애니메이션(투명도 · 이동)만 써서 세계를 만드는 동안(메인 스레드가 바쁠 때)에도 부드럽게 돎.
//   지도 카드(kind "map", step dots → lines → faces → end): 사이트 지형으로 직접 그린 연필 지도(sketchmap.js) 위에
//   점(Station) → 선(기억의 연결 → 실제 브릿지 = Synapse) → 면(선이 겹친 곳 = Space)을 손그림(rough.js, MIT)으로 그려 나감. 지도는 카드가 넘어가도 남음.
import rough from "./vendor/roughjs/rough.esm.js";
import { delaunay } from "./sketchmap.js";
import { mountAnim } from "./story_anim.js";
const CSS = /* css */`
@font-face { font-family: "MakesSerif"; src: url("./assets/fonts/NotoSerifKR-sub.woff") format("woff"); font-weight: 200 900; font-display: swap; }
#story { position: fixed; inset: 0; z-index: 60; color: #161616; overflow: hidden; cursor: pointer; user-select: none;
  font-family: "MakesSerif", "Noto Serif KR", "HANBatang", "Batang", serif; letter-spacing: -0.01em;
  background: #f3f3f2 var(--paper) repeat; transition: background-color 1.2s ease, opacity 1.4s ease; }
#story::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1; background: radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(0, 0, 0, .06)); }
#story .st-card, #story .st-start { z-index: 2; }
body.st-on .hud { opacity: 0 !important; }
#story.gone { opacity: 0; pointer-events: none; }
#story.live { background: transparent !important; }
#story.live::after { background: linear-gradient(to top, rgba(243, 243, 242, .96) 0, rgba(243, 243, 242, .85) 21%, transparent 42%); }
#story .st-card { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 4.2vw; padding: 6vh 6vw 9vh;
  opacity: 0; transform: translateX(28px); transition: opacity .9s ease, transform 1.1s cubic-bezier(.2, .7, .2, 1); }
#story .st-card.on { opacity: 1; transform: none; }
#story .st-card.out { opacity: 0; transform: translateX(-34px); transition-duration: .6s; }
#story .st-card.flip { flex-direction: row-reverse; }
#story .st-card.full { flex-direction: column; gap: 3vh; }
#story .st-card.live { align-items: flex-end; justify-content: flex-start; padding-bottom: 8vh; }
#story .st-frame { position: relative; flex: 0 1 auto; background: #ffffff; padding: 12px 12px 14px; box-shadow: 0 1px 1px rgba(0,0,0,.08), 0 14px 34px rgba(60, 40, 20, .28);
  transform: rotate(var(--rot, -1deg)); }
#story .st-frame .clip { overflow: hidden; display: block; }
#story .st-frame img { display: block; max-width: min(56vw, 1100px); max-height: 72vh; object-fit: contain; transform-origin: var(--ox, 50%) var(--oy, 50%);
  animation: st-kb var(--kb, 16s) cubic-bezier(.3, .1, .3, 1) forwards; }
#story .st-frame.wide img { max-width: min(62vw, 1250px); }
#story .st-frame .tape { position: absolute; width: 96px; height: 26px; background: rgba(232, 222, 190, .78); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
#story .st-frame .tape.a { top: -10px; left: 22px; transform: rotate(-8deg); }
#story .st-frame .tape.b { bottom: -10px; right: 26px; transform: rotate(-5deg); }
@keyframes st-kb { from { transform: scale(1.0) translate(0, 0); } to { transform: scale(var(--kbs, 1.09)) translate(var(--tx, 0), var(--ty, 0)); } }
#story .st-text { flex: 0 1 34vw; max-width: 620px; }
#story .st-card.full .st-text, #story .st-card.live .st-text { flex: 0 0 auto; max-width: 980px; text-align: center; }
#story .st-card.live .st-text { text-align: left; max-width: 60vw; }
#story .st-chap { font-size: clamp(13px, 1.05vw, 17px); color: #6b6b6b; letter-spacing: .04em; margin-bottom: 1.2em; opacity: 0; animation: st-fade .9s ease .15s forwards; }
#story .st-chap b { color: #c8202f; font-weight: 600; }
#story .st-main { font-size: clamp(24px, 2.35vw, 42px); line-height: 1.5; font-weight: 600; word-break: keep-all; }
#story .st-sub { margin-top: 1.1em; font-size: clamp(15px, 1.2vw, 21px); line-height: 1.75; color: #4a4a4a; word-break: keep-all; font-weight: 400; }
#story .st-w { display: inline-block; opacity: 0; transform: translateY(.22em); animation: st-ink .75s cubic-bezier(.2, .7, .2, 1) forwards; animation-delay: var(--d, 0s); }
@keyframes st-ink { from { opacity: 0; transform: translateY(.22em); } 55% { opacity: 1; } to { opacity: 1; transform: none; } }
@keyframes st-fade { to { opacity: 1; } }
#story mark { color: inherit; background: linear-gradient(transparent 56%, rgba(214, 38, 52, .42) 56%, rgba(214, 38, 52, .42) 92%, transparent 92%) no-repeat 0 0 / 0% 100%;
  animation: st-hl .7s ease forwards; animation-delay: var(--md, .6s); padding: 0 .06em; }
@keyframes st-hl { to { background-size: 100% 100%; } }
#story .done .st-w, #story .done .st-chap { animation: none; opacity: 1; transform: none; }
#story .done mark { animation: none; background-size: 100% 100%; }
/* 9개 Station 보드 */
#story .st-board { display: grid; grid-template-columns: repeat(3, auto); gap: 2.2vh 2.2vw; justify-items: center; align-items: center; }
#story .st-pin { position: relative; background: #ffffff; padding: 8px 8px 30px; box-shadow: 0 8px 18px rgba(60, 40, 20, .22); transform: rotate(var(--rot)); opacity: 0;
  animation: st-drop .8s cubic-bezier(.2, .8, .25, 1.15) forwards; animation-delay: var(--d); }
#story .st-pin img { display: block; height: 17vh; width: auto; max-width: 19vw; object-fit: cover; }
#story .st-pin span { position: absolute; left: 0; right: 0; bottom: 6px; text-align: center; font-size: clamp(12px, .95vw, 16px); color: #222222; }
#story .st-pin span b { color: #c8202f; margin-right: .35em; font-weight: 700; }
@keyframes st-drop { from { opacity: 0; transform: translateY(-26px) rotate(calc(var(--rot) * 3)); } to { opacity: 1; transform: rotate(var(--rot)); } }
#story .done .st-pin { animation: none; opacity: 1; transform: rotate(var(--rot)); }
/* 지도 카드 (점 · 선 · 면) */
#story .st-map { position: absolute; left: 5vw; top: 50%; width: min(84vh, 52vw); aspect-ratio: 1; z-index: 2; background: #f8f8f7;
  box-shadow: 0 1px 1px rgba(0,0,0,.08), 0 18px 44px rgba(60,40,20,.3); transform: translateY(-50%) rotate(-0.7deg); opacity: 0; transition: opacity 1.1s ease, transform 1.6s ease; }
#story .st-map.on { opacity: 1; }
#story .st-map.zoom { transform: translateY(-50%) rotate(0deg) scale(1.035); }
#story .st-map canvas, #story .st-map svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#story .st-map canvas { opacity: 0; transition: opacity 1.8s ease; }
#story .st-map canvas.on { opacity: 1; }
#story .st-map .tape { position: absolute; width: 110px; height: 28px; background: rgba(232, 222, 190, .8); z-index: 3; }
#story .st-map .tape.a { top: -11px; left: 40px; transform: rotate(-6deg); } #story .st-map .tape.b { bottom: -11px; right: 44px; transform: rotate(-4deg); }
#story .st-card.mapcard { justify-content: flex-end; padding-right: 5vw; }
#story .st-card.mapcard .st-text { flex: 0 0 min(32vw, 560px); }
#story .st-card.diag { justify-content: flex-end; padding-right: 5vw; }
#story .st-card.diag .st-text { flex: 0 0 min(30vw, 520px); }
#story .st-diag { position: absolute; left: 4vw; top: 50%; transform: translateY(-50%); width: min(97vh, 58vw); aspect-ratio: 1000 / 860; z-index: 2; }
#story .st-diag svg { width: 100%; height: 100%; display: block; }
#story .st-diag text { font-family: "Pretendard", "SUIT", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }
#story .st-diag text[font-style="italic"] { font-family: "MakesSerif", "Noto Serif KR", serif; }
#story .st-diag .a { opacity: 0; animation: st-dga .7s ease var(--d, 0s) forwards; }
#story .st-diag .dr { stroke-dasharray: 1; stroke-dashoffset: 1; animation: st-dgd var(--t, .8s) ease-in-out var(--d, 0s) forwards; }
#story .st-card.diag.wide { justify-content: flex-start; align-items: flex-end; padding: 0; }
#story .st-card.diag.wide .st-diag { left: 50%; top: 8vh; transform: translateX(-50%); width: min(94vw, 152vh); aspect-ratio: 1600 / 780; }
#story .st-card.diag.wide .st-text { position: absolute; left: 5vw; right: 5vw; bottom: 5.5vh; flex: none; max-width: none; display: flex; align-items: baseline; gap: 2.6vw; }
#story .st-card.diag.wide .st-main { font-size: clamp(20px, 1.9vw, 34px); white-space: nowrap; }
#story .st-card.diag.wide .st-main { flex: none; max-width: none; width: auto; }
#story .st-card.diag.wide .st-sub { font-size: clamp(13px, .95vw, 17px); margin: 0; flex: 1 1 0; min-width: 0; position: relative; padding-top: 10px; }   /* (긴 주장 글이 설명 위로 겹치던 것 — 2026-12-13) */
#story .st-card.diag.done .st-diag .a, #story .st-card.diag.done .st-diag .dr { animation-duration: .01s; animation-delay: 0s; }
#story .st-diag .sg { opacity: 0; transition: opacity .45s ease; }   /* 장 안 단계 (data-s) — Space 한 번에 한 단계, 보이기 전에는 움직임 · 늦춤이 멈춰 있음 (2026-12-13) */
#story .st-diag .sg.show { opacity: 1; }
#story .st-diag .sg:not(.show) *, #story .st-diag .sg:not(.show) { animation-play-state: paused !important; }
@keyframes st-dga { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes st-dgd { to { stroke-dashoffset: 0; } }
#story .st-map .dr path { stroke-dasharray: var(--L, 2000); stroke-dashoffset: var(--L, 2000); animation: st-draw var(--t, .8s) ease-in-out var(--d, 0s) forwards; }
@keyframes st-draw { to { stroke-dashoffset: 0; } }
#story .st-map .pop { transform-box: fill-box; transform-origin: center; animation: st-pop .7s cubic-bezier(.2, 1.5, .4, 1) var(--d, 0s) both; }
@keyframes st-pop { from { transform: scale(0); opacity: 0; } to { transform: scale(1); opacity: 1; } }
#story .st-map .ring { transform-box: fill-box; transform-origin: center; animation: st-ring 1.4s ease-out var(--d, 0s) both; }
@keyframes st-ring { from { transform: scale(.4); opacity: .9; } to { transform: scale(3.2); opacity: 0; } }
#story .st-map g[data-l="sk"] { transition: opacity .8s ease; }
#story .st-map g[data-l="sk"].gone, #story .st-map g.gone { opacity: 0; }
#story .st-map g[data-l] { transition: opacity .6s ease; }
/* (2026-12-10 사용자: 스케치 단계에도 지점 이름 · 알파벳을 띄움 — 예전엔 숨겼음) */
#story .st-map .fade { opacity: 0; animation: st-fade 1s ease var(--d, 0s) forwards; }
#story .st-map text { font-family: "MakesSerif", "Noto Serif KR", serif; }
#story .st-map .face { mix-blend-mode: multiply; }
#story .st-map.instant .dr path { animation: none; stroke-dashoffset: 0; }
#story .st-map.instant .pop, #story .st-map.instant .fade { animation: none; opacity: 1; transform: none; }
#story .st-map.instant .ring { animation: none; opacity: 0; }
/* 첫 화면 · 제목 */
#story .st-title { text-align: center; }
#story .st-title h1 { margin: 0; font-size: clamp(64px, 9vw, 168px); font-weight: 500; letter-spacing: -.03em; line-height: 1; }
#story .st-title h1 em { font-style: normal; color: #c8202f; }
#story .st-title h2 { margin: 2.4vh 0 0; font-size: clamp(16px, 1.5vw, 26px); font-weight: 400; color: #555555; letter-spacing: .08em; }
#story .st-title p { margin: 5vh 0 0; font-size: clamp(13px, 1vw, 16px); color: #7c7c7c; animation: st-blink 2.4s ease-in-out infinite; }
@keyframes st-blink { 50% { opacity: .35; } }
/* 시작 스케치 (B동) */
#story .st-start { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; transition: opacity 1.6s ease; }
#story .st-start img { width: 100%; height: 100%; object-fit: contain; mix-blend-mode: multiply; animation: st-kb 7s ease-out forwards; --kbs: 1.04; }
#story .st-start.fade { opacity: 0; }
#story .st-kicker { position: absolute; left: 6vw; bottom: 9vh; text-align: left; }
#story .st-kicker small { display: block; font-size: clamp(13px, 1.05vw, 17px); color: #6b6b6b; letter-spacing: .06em; margin-bottom: .4em; }
#story .st-kicker div { font-size: clamp(34px, 3.6vw, 64px); font-weight: 600; }
#story .st-kicker p { margin: .5em 0 0; font-size: clamp(15px, 1.25vw, 21px); color: #4a4a4a; }
/* 아래 줄: 진행 · 조작 · 불러오기 */
#story .st-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 5vh; display: flex; align-items: center; justify-content: space-between; padding: 0 2.4vw;
  font-size: 12.5px; color: #7c7c7c; z-index: 3; pointer-events: none; }
#story .st-foot button { pointer-events: auto; cursor: pointer; border: 0; background: none; font: inherit; color: inherit; padding: .4em .6em; border-radius: 6px; }
#story .st-foot button:hover { background: rgba(80, 60, 40, .08); color: #333333; }
#story .st-foot kbd { font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 0 5px; border: 1px solid rgba(80, 60, 40, .3); border-radius: 3px; }
#story .st-bar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: #c8202f; transform-origin: 0 50%; transform: scaleX(0); z-index: 3; }
#story .st-bar.run { animation: st-bar var(--t, 8s) linear forwards; }
@keyframes st-bar { to { transform: scaleX(1); } }
#story .st-page { position: absolute; right: 2.4vw; top: 3vh; font-size: 13px; color: #7c7c7c; letter-spacing: .1em; z-index: 3; }
/* ── 2026-12-06 다시 짠 레이아웃 (발표 디자인 진단: 한 장에 한 주장 + 그 증거 · 색 3가지 · 글꼴 역할 2 · 진행 표시) — 스크랩북 장식(테이프 · 기울임 · 형광펜)을 걷고 건축 패널처럼 ── */
#story .st-main, #story .st-sub, #story .st-rail, #story .st-kicker { font-family: "Pretendard", "SUIT", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }
#story .st-chap { display: none; }
#story .st-main { font-size: clamp(27px, 2.85vw, 52px); line-height: 1.3; font-weight: 700; letter-spacing: -.028em; max-width: 15em; }
#story .st-sub { margin-top: 1.5em; padding-top: 1.2em; font-size: clamp(15px, 1.18vw, 21px); line-height: 1.7; color: #555555; position: relative; max-width: 26em; }
#story .st-sub::before { content: ""; position: absolute; left: 0; top: 0; width: 34px; height: 2px; background: #c8202f; }
#story mark { background: none; animation: none; color: #c8202f; padding: 0; }
#story .st-w { animation-duration: .4s; transform: none; }
#story .st-frame { transform: none; padding: 0; background: none; box-shadow: none; outline: 1px solid rgba(0, 0, 0, .16); }
#story .st-frame .tape, #story .st-map .tape { display: none; }
#story .st-map { transform: translateY(-50%); box-shadow: none; outline: 1px solid rgba(40, 30, 20, .25); }
#story .st-map.zoom { transform: translateY(-50%); }
#story .st-card { align-items: flex-end; padding-bottom: 14vh; }
#story .st-card.mapcard { align-items: flex-end; }
#story .st-card.skcard { padding-top: 5vh; padding-bottom: 7vh; align-items: center; }
#story .st-card.skcard .st-text { flex: 0 0 min(37vw, 740px); max-width: none; }
#story .st-card.long .st-main { font-size: clamp(22px, 2.05vw, 38px); max-width: 17em; }
#story .st-skgrid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.3vh 1vw; margin-bottom: 4vh; }
#story .st-skgrid figure { margin: 0; background: #ffffff; outline: 1px solid rgba(0, 0, 0, .16); padding: .6vh .6vh 0; opacity: 0; transform: translateY(8px); animation: st-skin .8s ease var(--d, 0s) forwards; }
#story .st-skgrid img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
#story .st-skgrid figcaption { font: 500 clamp(11px, 1.45vh, 17px)/1.9 "MakesSerif", "Noto Serif KR", serif; color: #29231c; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#story .st-skgrid figcaption b { color: #c8202f; }
@keyframes st-skin { to { opacity: 1; transform: none; } }
#story .st-card.full { align-items: center; }
#story .st-card.live .st-text { max-width: 46vw; }
/* 둥지 스케치 → 실제 장면: 색이 들면 아래 종이 띠가 걷히고 글자는 흰색으로 (2026-12-16) */
#story.live::after { transition: opacity 1.8s ease 1.3s; }
#story.live.tint::after { opacity: 0; }
#story .st-kicker, #story .st-kicker * { transition: color .9s ease 1.9s, text-shadow .9s ease 1.9s; }
#story.tint .st-kicker, #story.tint .st-kicker * { color: #fff !important; text-shadow: 0 1px 14px rgba(0,0,0,.45); }
#story .st-page { left: 5vw; right: auto; top: 4.2vh; letter-spacing: 0; }
#story .st-rail { display: flex; gap: 2.1em; font-size: clamp(11px, .82vw, 14px); font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: rgba(60, 50, 40, .38); }
#story .st-rail span { position: relative; padding-bottom: .7em; transition: color .5s ease; }
#story .st-rail span.on { color: #161616; }
#story .st-rail span.on::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: #c8202f; }
#story .st-anim { position: absolute; inset: 0; z-index: 0; }
#story .st-card.anim { background: #f3f3f2; }
#story .st-card.anim.real .st-text { background: linear-gradient(to right, rgba(12,14,18,.72) 62%, transparent); color: #fff; border-radius: 2px; }
#story .st-card.anim.real .st-sub { color: rgba(255,255,255,.82); }
#story .st-kick { display: flex; align-items: center; gap: .9em; margin-bottom: 1em; font-family: "Pretendard", "SUIT", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; font-size: clamp(12px, 1.1vw, 19px); font-weight: 700; letter-spacing: .16em; color: rgba(255,255,255,.9); }
#story .st-kick:empty { display: none; }
#story .st-kick b { color: #ff5a66; font-weight: 700; }
#story .st-kick em { display: flex; gap: 5px; margin-left: .4em; }
#story .st-kick em i { width: 22px; height: 2px; background: rgba(255,255,255,.35); }
#story .st-kick em i.on { background: #ff5a66; }
#story .st-card.anim.real mark { color: #ff5a66; }
#story.sys::after { background: none !important; }
#story .st-card.live.sys .st-text { position: relative; z-index: 2; background: linear-gradient(to right, rgba(12,14,18,.72) 62%, transparent); color: #fff; border-radius: 2px; padding: 1.2em 3em 0.4em 1em; margin-left: -1em; }
#story .st-card.live.sys .st-sub { color: rgba(255,255,255,.82); }
#story .st-card.live.sys mark { color: #ff5a66; background: none; }
#story .st-card.anim .st-text { position: relative; z-index: 2; background: linear-gradient(to right, rgba(243,243,242,.94) 70%, transparent); padding: 1.2em 3em 0.4em 0; margin-left: -1em; padding-left: 1em; }
#story .st-rail span.past { color: rgba(60, 50, 40, .7); }
#story .st-load { font-style: italic; }
#story .st-load i { display: inline-block; width: 70px; height: 2px; background: rgba(0, 0, 0, .14); vertical-align: middle; margin: 0 8px; position: relative; }
#story .st-load i::after { content: ""; position: absolute; inset: 0; width: var(--p, 0%); background: #6b6b6b; }
`;
const PAPER = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .3 0 0 0 0 .3 0 0 0 0 .3 0 0 0 .05 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`)}")`;

// 글을 낱말마다 감싸 차례로 번지듯 나타나게 (mark 는 낱말이 다 나온 뒤 형광펜)
function inkText(el, html, t0 = 0, step = 0.045) {
  el.innerHTML = html || "";
  let i = 0;
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const part of ch.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(part); continue; }
          const s = document.createElement("span"); s.className = "st-w"; s.textContent = part; s.style.setProperty("--d", `${(t0 + i++ * step).toFixed(3)}s`); frag.append(s);
        }
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1) {
        const start = i; walk(ch);
        if (ch.tagName === "MARK") ch.style.setProperty("--md", `${(t0 + i * step + 0.25).toFixed(3)}s`);
        void start;
      }
    }
  };
  walk(el);
  return t0 + i * step + 0.8;                                             // 다 나오는 시각(초)
}
const plain = (h) => (h || "").replace(/<[^>]+>/g, "");

export function createStory({ data, base, hooks, deck = false }) {   // deck = 단축키로 여는 설명 자료 묶음 (끝나면 닫힘 — 둥지로 가지 않음)
  if (!document.getElementById("st-css")) { const st = document.createElement("style"); st.id = "st-css"; st.textContent = CSS; document.head.append(st); }
  const root = document.createElement("div"); root.id = "story"; root.style.setProperty("--paper", PAPER); document.body.append(root);
  document.body.classList.add("st-on");                                      // 이야기 동안 FPS · 고르기 등 화면 글은 숨김
  const foot = document.createElement("div"); foot.className = "st-foot";
  foot.innerHTML = `<span class="st-load"></span><span><button type="button" data-a="prev"><kbd>←</kbd> 이전</button> <button type="button" data-a="next"><kbd>Space</kbd> 다음</button> <button type="button" data-a="skip"><kbd>Esc</kbd> ${deck ? "닫기" : "건너뛰기"}</button></span>`;
  foot.addEventListener("click", (e) => { const a = e.target.closest?.("[data-a]")?.dataset.a; if (!a) return; e.stopPropagation(); if (a === "prev") prev(); else if (a === "next") next(); else skip(); });
  const bar = document.createElement("div"); bar.className = "st-bar";
  const page = document.createElement("div"); page.className = "st-page";
  root.append(foot, bar, page);
  const loadEl = foot.querySelector(".st-load");
  // 흑백 기록 영화 도입부 (발표.json story.film — film.js): 켜져 있으면 세계관을 영화가 설명하고, 같은 내용의 그림 카드(kind image)는 건너뜀
  const film = !deck && data?.film && data.film.on !== false && (data.film.shots || []).length ? data.film : null;
  const cards = (data?.cards || []).filter((c) => c && !c.off && !(film && (c.kind || "image") === "image" && !c.keep));
  const url = (p) => (p ? base + p.split("/").map(encodeURIComponent).join("/") : "");
  // 그림 미리 받기
  for (const c of cards) { for (const p of [c.img, c.fallback, ...(c.items || []).map((x) => x.img)]) if (p) { const im = new Image(); im.src = url(p); } }
  if (data?.start?.sketch) { const im = new Image(); im.src = url(data.start.sketch); }

  const S = { i: -1, el: null, timer: 0, until: 0, active: true, ready: deck, live: false, ending: false, waitEnd: null };
  let loadFrac = 0, loadMsg = "";
  function setLoad(frac, msg) {
    if (frac != null) loadFrac = frac; if (msg) loadMsg = msg;
    if (S.ready) { loadEl.textContent = ""; return; }
    loadEl.innerHTML = `세계를 짓는 중<i style="--p:${Math.round(loadFrac * 100)}%"></i>${loadMsg ? loadMsg.replace(/[<>&]/g, "") : ""}`;
  }
  function clearBeats() { for (const t of S.beatT || []) clearTimeout(t); S.beatT = []; S.anim?.stop(); S.anim = null; }
  function clearTimer() { clearTimeout(S.timer); bar.classList.remove("run"); }
  function arm(sec) {
    clearTimer(); if (data?.auto === false) return;
    void bar.offsetWidth; bar.style.setProperty("--t", `${sec}s`); bar.classList.add("run");
    S.timer = setTimeout(() => next(), sec * 1000);
  }
  function show(el) {
    const prev = S.el;
    if (prev) { prev.classList.remove("on"); prev.classList.add("out"); setTimeout(() => prev.remove(), 900); }
    root.append(el); void el.offsetWidth; el.classList.add("on"); S.el = el;
  }

  // ── 지도 (점 · 선 · 면) — hooks.map() = { canvas?(바탕 연필 지도, 세계가 지어지면), toPx(x, z), stations: {동: [x, z]}, bridges: [[[x, z]…]…] } ──
  const NS = "http://www.w3.org/2000/svg", MAPS = ["dots", "sketch", "lines", "faces", "end"];
  const M = { el: null, svg: null, rc: null, drawn: new Set(), canvasOn: false, poll: 0, tris: null };
  const esc = (s) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  function ensureMap() {
    if (!M.el) {
      const el = document.createElement("div"); el.className = "st-map";
      el.innerHTML = `<span class="tape a"></span><span class="tape b"></span>`;
      const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 1400 1400");
      el.append(svg); root.append(el); void el.offsetWidth; el.classList.add("on");
      Object.assign(M, { el, svg, rc: rough.svg(svg), canvasOn: false, tris: null }); M.drawn.clear();
    }
    attachCanvas();
  }
  function attachCanvas() {
    if (M.canvasOn || !M.el) return;
    const info = hooks.map?.();
    if (info?.canvas) { const cv = info.canvas; cv.classList.remove("on"); M.el.insertBefore(cv, M.svg); void cv.offsetWidth; cv.classList.add("on"); M.canvasOn = true; return; }
    if (!M.poll) M.poll = setInterval(() => { attachCanvas(); if (M.canvasOn || !M.el) { clearInterval(M.poll); M.poll = 0; } }, 500);
  }
  function hideMap() {
    if (!M.el) return;
    const old = M.el; old.classList.remove("on"); M.el = null; M.canvasOn = false;
    setTimeout(() => old.remove(), 1200);
  }
  function whenInfo(fn) { const i = hooks.map?.(); if (i?.toPx) fn(i); else setTimeout(() => { if (S.active && M.el) whenInfo(fn); }, 400); }
  function layer(name) {                                                     // 층 순서: 면 < 선 < 브릿지 < 점
    let g = M.svg.querySelector(`g[data-l="${name}"]`);
    if (!g) { g = document.createElementNS(NS, "g"); g.dataset.l = name; const order = ["faces", "lines", "bridges", "dots", "sk"];
      const after = order.slice(order.indexOf(name) + 1).map((n) => M.svg.querySelector(`g[data-l="${n}"]`)).find(Boolean); M.svg.insertBefore(g, after || null); }
    return g;
  }
  const drawIn = (g, d, t) => { g.classList.add("dr"); g.style.setProperty("--d", `${d.toFixed(2)}s`); for (const p of g.querySelectorAll("path")) { p.style.setProperty("--L", Math.ceil(p.getTotalLength?.() || 1500)); if (t) p.style.setProperty("--t", `${t}s`); } };
  function stationPts(info) {
    const order = (data?.map?.order || Object.keys(info.stations)).filter((d) => info.stations[d]);
    const st = order.map((d) => ({ d, name: data?.map?.names?.[d] || d, p: info.toPx(...info.stations[d]) }));
    // 이름표: 마을에 몰린 점들(I H C B A E F)은 왼쪽 빈 자리에 세로 한 줄로 (겹치지 않게 간격 44px) + 지시선, 멀리 떨어진 점(D · G)은 바로 옆
    // (2026-12-13 사용자: 지시선 이름표를 왼쪽으로 — I H C B A E F 만)
    const xs = st.map((s) => s.p[0]).sort((a, b) => a - b), mid = xs[Math.floor(xs.length / 2)];
    const col = st.filter((s) => Math.abs(s.p[0] - mid) < 220 && s.p[1] < 1150).sort((a, b) => a.p[1] - b.p[1]);
    const colX = Math.max(320, Math.min(...col.map((s) => s.p[0])) - 120);
    let y = -1e9; for (const s of col) { y = Math.max(s.p[1], y + 44); s.lab = [colX, y]; s.lead = true; }
    const over = col.length ? col[col.length - 1].lab[1] - 1330 : 0; if (over > 0) for (const s of col) s.lab[1] -= over;
    for (const s of st) if (!s.lab) s.lab = [s.p[0] + (s.p[0] > 1150 ? -22 : 22), s.p[1] + 8];
    return st;
  }
  const thin = (pl, n) => { const k = Math.max(1, Math.ceil(pl.length / n)); const o = pl.filter((_, i) => i % k === 0); if (o[o.length - 1] !== pl[pl.length - 1]) o.push(pl[pl.length - 1]); return o; };
  function drawStep(step, info, quick) {
    if (M.drawn.has(step)) return; M.drawn.add(step);
    const st = stationPts(info), T = (t) => (quick ? 0 : t);
    if (step === "dots") {
      const L = layer("dots");
      st.forEach((s, i) => {
        const d = T(0.5 + i * 0.34);
        const ring = document.createElementNS(NS, "circle");
        for (const [k, v] of [["cx", s.p[0]], ["cy", s.p[1]], ["r", 15], ["fill", "none"], ["stroke", "#c8202f"], ["stroke-width", 2], ["class", "ring"]]) ring.setAttribute(k, v);
        ring.style.setProperty("--d", `${d}s`); L.append(ring);
        const dot = M.rc.circle(s.p[0], s.p[1], 22, { fill: "#c8202f", fillStyle: "solid", stroke: "#6e0f17", strokeWidth: 1.4, roughness: 1.2, seed: 3 + i });
        dot.setAttribute("class", "pop"); dot.style.setProperty("--d", `${d}s`); L.append(dot);
        if (s.lead) { const lf = s.lab[0] < s.p[0] ? -1 : 1; const ld = M.rc.linearPath([[s.p[0] + 12 * lf, s.p[1]], [s.lab[0] - 46 * lf, s.lab[1] - 8], [s.lab[0] - 8 * lf, s.lab[1] - 8]], { stroke: "#333333", strokeWidth: 1, roughness: 0.6, seed: 91 + i });
          L.prepend(ld); drawIn(ld, d + 0.15, 0.5); }
        const tx = document.createElementNS(NS, "text"), right = s.lab[0] < s.p[0];
        for (const [k, v] of [["x", s.lab[0]], ["y", s.lab[1]], ["text-anchor", right ? "end" : "start"], ["font-size", 27], ["fill", "#29231c"], ["class", "fade"],
          ["style", "paint-order: stroke; stroke: #f8f8f7; stroke-width: 8px; stroke-linejoin: round"]]) tx.setAttribute(k, v);
        tx.innerHTML = `<tspan fill="#c8202f" font-weight="700">${esc(s.d)}</tspan> ${esc(s.name)}`; tx.style.setProperty("--d", `${d + 0.3}s`); L.append(tx);
      });
    }
    if (step === "sketch") {                                                   // (2026-12-06 사용자: 점마다 그 동의 스케치를 이어 보여 줌 — 발표.json story.map.sketch {동: 그림})
      M.drawn.delete(step); return;                                            // (2026-12-09 사용자: 스케치는 지도 둘레가 아니라 오른쪽 3 × 3 칸에 — build() 의 .st-skgrid)
      if (quick) { M.drawn.delete(step); return; }
      const SK = data?.map?.sketch || {}, L = layer("sk"), list = st.filter((s) => SK[s.d]);
      const byX = list.slice().sort((a, b) => a.p[0] - b.p[0]), left = byX.slice(0, 4), right = byX.slice(4);
      const place = (col, x0, w, h) => { col.sort((a, b) => a.p[1] - b.p[1]); const gap = (1400 - 30 - col.length * h) / Math.max(1, col.length - 1); col.forEach((s, i) => { s.sk = [x0, 15 + i * (h + gap), w, h]; }); };
      place(left, 14, 322, 250); place(right, 1050, 336, 252);
      list.forEach((s, i) => { const [x, y, w, h] = s.sk, d = 0.4 + i * 0.42, onLeft = x < s.p[0], ex = onLeft ? x + w : x, ey = y + h / 2;
        const ld = M.rc.linearPath([[s.p[0] + (onLeft ? -13 : 13), s.p[1]], [(s.p[0] + ex) / 2, (s.p[1] + ey) / 2 + (i % 2 ? 14 : -14)], [ex, ey]], { stroke: "#c8202f", strokeWidth: 1.5, roughness: 1.1, seed: 211 + i }); L.append(ld); drawIn(ld, d, 0.7);
        const g = document.createElementNS(NS, "g"); g.setAttribute("class", "fade"); g.style.setProperty("--d", `${(d + 0.45).toFixed(2)}s`); g.setAttribute("transform", `rotate(${((i * 37) % 7 - 3) * 0.6} ${x + w / 2} ${y + h / 2})`);
        g.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff" stroke="#333333" stroke-width="1.2"/><image href="${url(SK[s.d])}" x="${x + 8}" y="${y + 8}" width="${w - 16}" height="${h - 46}" preserveAspectRatio="xMidYMid slice"/>`
          + `<text x="${x + 12}" y="${y + h - 12}" font-size="24" fill="#29231c"><tspan fill="#c8202f" font-weight="700">${esc(s.d)}</tspan> ${esc(s.name)}</text>`;
        L.append(g); });
    }
    if (step === "lines") {
      const { edges, tris } = delaunay(st.map((s) => s.p)); M.tris = tris;
      const L = layer("lines");
      edges.forEach(([a, b], k) => { const g = M.rc.line(st[a].p[0], st[a].p[1], st[b].p[0], st[b].p[1], { stroke: "#2b2620", strokeWidth: 1.6, roughness: 1.7, bowing: 3, seed: 11 + k }); L.append(g); drawIn(g, T(0.3 + k * 0.16), 0.75); });
      const B = layer("bridges"), t0 = 0.3 + edges.length * 0.16 + 0.5;
      if (data?.map?.bridges === true) (info.bridges || []).forEach((pl, k) => {   // (2026-12-06 사용자: 지도에는 점 · 선 · 면만 — 브릿지 선은 발표.json story.map.bridges: true 일 때만)
        const g = M.rc.linearPath(thin(pl.map((q) => info.toPx(q[0], q[1])), 120), { stroke: "#c8202f", strokeWidth: k === 0 ? 3.4 : 2.3, roughness: 0.6, seed: 31 + k }); B.append(g); drawIn(g, T(t0 + k * 0.3), k === 0 ? 2.6 : 1.3); });
    }
    if (step === "faces") {
      // (2026-12-13 사용자: 휘어진 연결선은 빼고, 사람(점)이 각 거점에서 출발해 선을 타고 가다 면 안으로 들어가 면을 채우는 것처럼)
      const tris = M.tris || delaunay(st.map((s) => s.p)).tris;
      const pal = ["#d8433f", "#e8833a", "#e09a92", "#c2185b", "#f0ad57", "#b23a5c", "#e46a4f"];
      const L = layer("faces"), n = st.length;
      let seed = 1234567; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
      const lerp = (P, Q, t) => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
      const polys = tris.map((t) => t.map((i) => st[i].p));
      const order = polys.map((_, k) => k).sort((x, y) => polys[x].reduce((a, q) => a + q[1], 0) - polys[y].reduce((a, q) => a + q[1], 0));
      const tk = []; order.forEach((k, j) => { tk[k] = 0.5 + j * 0.42; });
      for (const [a, b, c, d] of [[0, 1, 2, 3], [4, 5, 6, 0], [0, 4, 8, 1], [5, 6, 7, 4]]) if (d < n) { polys.push([st[a].p, st[b].p, st[c].p, st[d].p]); tk.push(0.5 + order.length * 0.42 + (polys.length - tris.length) * 0.5); }
      const FG = document.createElementNS(NS, "g"); L.append(FG);
      polys.forEach((pts, k) => {
        const col = pal[k % pal.length];
        const g = M.rc.polygon(pts, { fill: col, fillStyle: k % 4 === 3 ? "cross-hatch" : "hachure", hachureAngle: -55 + ((k * 41) % 110), hachureGap: 5 + (k % 3) * 2.5,
          fillWeight: 1.7, stroke: col, strokeWidth: 0.9, roughness: 1.4, seed: 51 + k });
        g.classList.add("face"); g.style.opacity = k >= tris.length ? "0.24" : "0.4"; FG.append(g); drawIn(g, T(tk[k] + 1.1), 1.6);
      });
      // 시냅스 신호: 변마다 양쪽 거점에서 출발한 빨간 점이 꼬리를 끌며 건너편 거점까지 가서 사라지고, 닿은 거점에 잔물결이 퍼짐
      // (2026-12-13 사용자: 검정 점은 다 빼고 빨간 점만, 더 세련되게)
      const PG = document.createElementNS(NS, "g"); L.append(PG);
      const circ = (r, attrs) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("r", r); c.setAttribute("cx", -99); c.setAttribute("cy", -99); for (const k in attrs) c.setAttribute(k, attrs[k]); PG.append(c); return c; };
      const TRAIL = [[7, 0.5], [5.8, 0.32], [4.6, 0.2], [3.4, 0.11], [2.4, 0.06]], GAP = 13;
      const sig = [];
      const { edges } = delaunay(st.map((s) => s.p));
      edges.forEach(([a, b]) => { for (let j = 0; j < 2; j++) { const P = j ? st[b].p : st[a].p, Q = j ? st[a].p : st[b].p, len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        const o = { P, Q, len, dur: Math.max(1.4, len / 120), rest: 0.8 + rnd() * 2.2, t0: 0.4 + rnd() * 2.4,
          ring: circ(12, { fill: "none", stroke: "#c8202f", "stroke-width": 2.2, opacity: 0 }),
          glow: circ(17, { fill: "#c8202f", "fill-opacity": 0.14 }),
          tail: TRAIL.map(([r, op]) => circ(r, { fill: "#c8202f", "fill-opacity": op })),
          core: circ(8, { fill: "#c8202f", stroke: "#ffffff", "stroke-width": 2.4 }) };
        sig.push(o); } });
      const t00 = performance.now() - (quick ? 60000 : 0);
      const ease = (x) => x * x * (3 - 2 * x);
      const hide = (c) => { c.setAttribute("cx", -99); c.setAttribute("cy", -99); };
      const tick = () => {
        if (!PG.isConnected) return;
        const now = (performance.now() - t00) / 1000;
        for (const o of sig) {
          const per = o.dur + o.rest, s = now - o.t0;
          if (s < 0) { hide(o.core); hide(o.glow); o.tail.forEach(hide); continue; }
          const k = s % per;
          if (k < o.dur) {
            const f = ease(k / o.dur), fade = Math.min(1, k / 0.25, (o.dur - k) / 0.3), d = f * o.len;
            const at = (dd) => lerp(o.P, o.Q, Math.max(0, dd) / o.len);
            const [x, y] = at(d); for (const c of [o.core, o.glow]) { c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", y.toFixed(1)); c.setAttribute("opacity", fade.toFixed(2)); }
            o.tail.forEach((c, i) => { const dd = d - GAP * (i + 1); if (dd <= 0) { hide(c); return; } const [tx, ty] = at(dd); c.setAttribute("cx", tx.toFixed(1)); c.setAttribute("cy", ty.toFixed(1)); c.setAttribute("opacity", fade.toFixed(2)); });
          } else { hide(o.core); hide(o.glow); o.tail.forEach(hide); }
          const r = k - o.dur + 0.1;                                         // 닿은 거점의 잔물결 (0.9초)
          if (s >= o.dur - 0.1 && r >= 0 && r < 0.9) { const q = r / 0.9; o.ring.setAttribute("cx", o.Q[0]); o.ring.setAttribute("cy", o.Q[1]); o.ring.setAttribute("r", (16 + q * 30).toFixed(1)); o.ring.setAttribute("opacity", (0.6 * (1 - q)).toFixed(2)); }
          else o.ring.setAttribute("opacity", 0);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }
  function mapStep(step) {
    ensureMap(); M.el.classList.remove("instant"); M.el.classList.toggle("zoom", step === "end");
    const upto = MAPS.slice(0, MAPS.indexOf(step) + 1);
    whenInfo((info) => { for (const s of upto) drawStep(s, info, s !== step); M.svg?.querySelector('g[data-l="sk"]')?.classList.toggle("gone", step !== "sketch"); M.el?.classList.toggle("skon", step === "sketch");
      // ← 이전으로 돌아오면 그 뒤 단계(선 · 면)를 숨김 (2026-12-09 사용자: 이전이 안 됨 — 지도에 그려진 것이 그대로라 바뀐 것이 안 보였음)
      const at = MAPS.indexOf(step), past = (n) => at < MAPS.indexOf(n);
      M.svg?.querySelector('g[data-l="lines"]')?.classList.toggle("gone", past("lines")); M.svg?.querySelector('g[data-l="bridges"]')?.classList.toggle("gone", past("lines"));
      M.svg?.querySelector('g[data-l="faces"]')?.classList.toggle("gone", past("faces")); });
  }

  function splash() {
    const el = document.createElement("div"); el.className = "st-card full";
    el.innerHTML = `<div class="st-title"><h1>${data?.title || "Make<em>s</em>"}</h1><h2>${data?.subtitle || ""}</h2><p>누르면 이야기가 시작됩니다</p></div>`;
    show(el); page.textContent = "";
  }
  function build(c, k) {
    const el = document.createElement("div");
    const chap = c.chapter ? `<div class="st-chap">${c.chapter.replace(/^([0-9-.]+)/, "<b>$1</b>")}</div>` : "";
    if (c.kind === "stations") {
      el.className = "st-card full";
      const items = (c.items || []).map((it, j) => `<div class="st-pin" style="--rot:${((j * 37) % 7 - 3) * 0.7}deg;--d:${(0.5 + j * 0.16).toFixed(2)}s"><img src="${url(it.img)}" alt=""><span><b>${it.dong || ""}</b>${it.name || ""}</span></div>`).join("");
      el.innerHTML = `<div class="st-text">${chap}<div class="st-main"></div></div><div class="st-board">${items}</div>`;
      const end = inkText(el.querySelector(".st-main"), c.text, 0.2);
      return { el, end: Math.max(end, 0.5 + (c.items || []).length * 0.16 + 0.8) };
    }
    if (c.kind === "diagram") {                                              // 개념 다이어그램 (발표/다이어그램/*.svg — 선 · 부품이 차례로 나타남, 2026-12-13)
      el.className = `st-card diag${c.wide ? " wide" : ""}`;
      el.innerHTML = `<div class="st-diag"></div><div class="st-text">${chap}<div class="st-main"></div>${c.sub ? '<div class="st-sub"></div>' : ""}</div>`;
      const host = el.querySelector(".st-diag");
      fetch(url(c.svg)).then((r) => (r.ok ? r.text() : "")).then((t) => { if (t.includes("<svg")) host.innerHTML = t.slice(t.indexOf("<svg")); showStep(host); }).catch(() => {});
      let end = inkText(el.querySelector(".st-main"), c.text, 1.2);
      if (c.sub) end = inkText(el.querySelector(".st-sub"), c.sub, end - 0.3, 0.03);
      return { el, end: Math.max(end, c.draw || 4.6) };
    }
    if (c.kind === "map") {
      el.className = "st-card mapcard";
      let grid = "", t0 = 0.4;
      if (c.step === "sketch") {                                              // 3 × 3 스케치 칸 (지도에 점이 찍힌 차례대로 하나씩)
        const SK = data?.map?.sketch || {}, ord = Object.keys(SK).sort();   // (2026-12-13 사용자: 알파벳 차례로)
        grid = `<div class="st-skgrid">${ord.map((d, i) => `<figure style="--d:${(0.3 + i * 0.34).toFixed(2)}s"><img src="${url(SK[d])}" alt=""><figcaption><b>${esc(d)}</b> ${esc(data?.map?.names?.[d] || "")}</figcaption></figure>`).join("")}</div>`;
        t0 = 0.3 + ord.length * 0.34; el.classList.add("skcard");
      }
      el.innerHTML = `<div class="st-text">${chap}${grid}${c.text ? '<div class="st-main"></div>' : ""}${c.sub ? '<div class="st-sub"></div>' : ""}</div>`;
      if (c.long) el.classList.add("long");
      let end = c.text ? inkText(el.querySelector(".st-main"), c.text, t0) : t0 + 0.5;
      if (c.sub) end = inkText(el.querySelector(".st-sub"), c.sub, end - 0.3, 0.03);
      return { el, end: Math.max(end, { dots: 4.2, sketch: 7, lines: 6.5, faces: 6.5, end: 2 }[c.step] || 2) };
    }
    if (c.kind === "anim") {                                                 // 설명 애니메이션 (벡터 도해 — story_anim.js) + 시간마다 바뀌는 글
      el.className = "st-card live anim";
      el.innerHTML = `<div class="st-anim"></div><div class="st-text"><div class="st-kick"></div><div class="st-main"></div><div class="st-sub"></div></div>`;
      S.anim?.stop(); const hostA = el.querySelector(".st-anim"); let startBeats = null;
      if (c.anim === "system") {                                             // 실사 3D 설명 = s3d.html 을 끼움 (제 three — 이 쪽 셰이더 조각 바꿈의 영향을 안 받게). 다 불러오면 알려 옴 → 그때부터 글 시간표
        const fr = document.createElement("iframe"); fr.src = "s3d.html?embed=1&hold=1"; fr.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;background:#cfdde8"; fr.setAttribute("allow", "autoplay"); hostA.append(fr); el.classList.add("real");
        const onMsg = (e) => { if (e.source !== fr.contentWindow || e.data?.s3d !== "ready") return; window.removeEventListener("message", onMsg); try { fr.contentWindow.__s3d.play(0); } catch (x) {} startBeats?.(); };
        window.addEventListener("message", onMsg); S.anim = { dur: c.sec || 50, stop() { window.removeEventListener("message", onMsg); try { fr.contentWindow.__s3d?.stop(); } catch (x) {} fr.remove(); } };
      } else S.anim = mountAnim(hostA, c.anim);
      const mainE = el.querySelector(".st-main"), subE = el.querySelector(".st-sub");
      const beats = c.beats || [{ at: 0, text: c.text, sub: c.sub }], kickE = el.querySelector(".st-kick"), sched = (list) => { for (const b of list) S.beatT.push(setTimeout(() => { if (S.el !== el) return; mainE.innerHTML = ""; subE.innerHTML = ""; subE.style.visibility = b.sub ? "" : "hidden";
        { const bi = beats.indexOf(b), [no, ...nm] = String(b.kick || "").split(" "); kickE.innerHTML = b.kick ? `<b>${esc(no)}</b><span>${esc(nm.join(" "))}</span><em>${beats.map((_, q) => `<i class="${q <= bi ? "on" : ""}"></i>`).join("")}</em>` : ""; }   // 단계 번호 · 이름 · 진행 눈금
        const e = inkText(mainE, b.text, 0.1); if (b.sub) inkText(subE, b.sub, e - 0.2, 0.03); }, (b.at || 0) * 1000)); };
      if (c.anim === "system") { sched(beats.slice(0, 1)); startBeats = () => { clearTimer(); arm(c.sec || 51); sched(beats.slice(1)); }; S.beatT.push(setTimeout(() => startBeats && (startBeats(), startBeats = null), 9000)); const sb = startBeats; startBeats = () => { if (!startBeats) return; startBeats = null; sb(); }; }
      else sched(beats);
      return { el, end: c.sec || S.anim.dur };
    }
    if (c.kind === "live") {
      el.className = "st-card live";
      el.innerHTML = `<div class="st-text">${chap}<div class="st-main"></div>${c.sub ? '<div class="st-sub"></div>' : ""}</div>`;
      if (c.beats?.length) {                                                 // 영상처럼: 시간마다 글이 바뀜 (장면은 main.js 가 같은 시간으로 움직임)
        el.innerHTML = `<div class="st-text"><div class="st-kick"></div><div class="st-main"></div><div class="st-sub"></div></div>`; if (c.scene === "system") el.classList.add("sys");
        const mainE = el.querySelector(".st-main"), subE = el.querySelector(".st-sub"), kickE = el.querySelector(".st-kick");
        for (const b of c.beats) S.beatT.push(setTimeout(() => { if (S.el !== el) return; el.classList.remove("done"); mainE.innerHTML = ""; subE.innerHTML = ""; subE.style.visibility = b.sub ? "" : "hidden";
          { const bi = c.beats.indexOf(b), [no, ...nm] = String(b.kick || "").split(" "); kickE.innerHTML = b.kick ? `<b>${esc(no)}</b><span>${esc(nm.join(" "))}</span><em>${c.beats.map((_, q) => `<i class="${q <= bi ? "on" : ""}"></i>`).join("")}</em>` : ""; }
          const e = inkText(mainE, b.text, 0.1); if (b.sub) inkText(subE, b.sub, e - 0.2, 0.03); }, (b.at || 0) * 1000));
        return { el, end: c.sec || 20 };
      }
      let end = inkText(el.querySelector(".st-main"), c.text, 0.4);
      if (c.sub) end = inkText(el.querySelector(".st-sub"), c.sub, end - 0.3, 0.03);
      return { el, end };
    }
    el.className = `st-card${c.layout === "flip" ? " flip" : ""}${c.layout === "full" ? " full" : ""}`;
    const rot = c.rot ?? (k % 2 ? 1.1 : -1.3), kb = c.kb || {};
    const wide = c.wide ? " wide" : "";
    el.innerHTML = `<div class="st-frame${wide}" style="--rot:${rot}deg"><span class="tape a"></span><span class="tape b"></span><span class="clip"><img src="${url(c.img)}" alt=""
      style="--ox:${kb.ox ?? 50}%;--oy:${kb.oy ?? 45}%;--kbs:${kb.s ?? 1.09};--tx:${kb.tx ?? "0px"};--ty:${kb.ty ?? "-6px"};--kb:${kb.t ?? 16}s"></span></div>
      <div class="st-text">${chap}<div class="st-main"></div>${c.sub ? '<div class="st-sub"></div>' : ""}</div>`;
    let end = inkText(el.querySelector(".st-main"), c.text, 0.45);
    if (c.sub) end = inkText(el.querySelector(".st-sub"), c.sub, end - 0.3, 0.03);
    return { el, end };
  }
  function showStep(host) { const k = S.step || 1; for (const g of host.querySelectorAll(".sg")) g.classList.toggle("show", (+g.dataset.s || 1) <= k); }
  function go(k) {
    if (k < 0) k = 0; S.step = 1;
    clearTimer(); clearBeats();
    if (S.live) { hooks.unlive?.(); S.live = false; root.classList.remove("live", "sys"); }
    if (k >= cards.length) { if (deck) close(); else ending(); return; }
    S.i = k;
    let c = cards[k];
    if (c.kind === "live") {
      if (S.ready && hooks.live?.(c)) { S.live = true; root.classList.add("live"); root.classList.toggle("sys", c.scene === "system"); }
      else if (c.fallback) c = { ...c, kind: "image", img: c.fallback };
      else c = { ...c, kind: "map", step: "faces" };                         // 세계가 아직이면 지도 위에 글만
    }
    if (c.kind === "map") mapStep(c.step || "dots"); else hideMap();
    const { el, end } = build(c, k);
    show(el);
    { const navs = []; for (const x of cards) if (x.nav && !navs.includes(x.nav)) navs.push(x.nav);                    // 진행 표시 = 장 이름 줄 (예전 '02 / 10')
      let cur = ""; for (let q = 0; q <= k; q++) if (cards[q].nav) cur = cards[q].nav; const ci = navs.indexOf(cur);
      page.innerHTML = navs.length ? `<div class="st-rail">${navs.map((n, q) => `<span class="${q === ci ? "on" : q < ci ? "past" : ""}">${n}</span>`).join("")}</div>` : `${String(k + 1).padStart(2, "0")} / ${String(cards.length).padStart(2, "0")}`; }
    S.until = performance.now() + end * 1000;
    const words = plain(c.text).length + plain(c.sub).length * 0.6;
    arm(c.sec || Math.max(7, Math.min(15, end + 2.6 + words * 0.035)));
  }
  function next() {
    if (!S.active || S.ending || S.film) return;
    if (S.i < 0) { go(0); return; }
    { const host = S.el?.querySelector?.(".st-diag"), n = host ? host.querySelectorAll(".sg").length ? Math.max(...[...host.querySelectorAll(".sg")].map((g) => +g.dataset.s || 1)) : 0 : 0;
      if (n && (S.step || 1) < n) { S.step = (S.step || 1) + 1; S.el.classList.remove("done"); showStep(host); return; } }   // 다이어그램 장: 다음 단계 먼저
    if (!cards[S.i]?.beats && performance.now() < S.until && S.el && !S.el.classList.contains("done")) { S.el.classList.add("done"); M.el?.classList.add("instant"); S.until = 0; return; }   // 글 · 그림을 한 번에
    go(S.i + 1);
  }
  function prev() { if (S.active && !S.ending && S.i > 0) go(S.i - 1); }

  // ── 끝: 제목 → (세계가 다 지어지면) B동 스케치 → 실제 장면으로 물듦 ──
  //   fast = 영화가 끝나고 바로 둥지로 (2026-12-14 사용자) — 세계가 다 지어졌으면 제목 장 없이 곧장, 아직이면 제목 장을 띄워 두고 기다림
  async function ending(fast = false) {
    if (S.ending) return; S.ending = true; clearTimer();
    if (S.live) { hooks.unlive?.(); S.live = false; root.classList.remove("live", "sys"); }
    hideMap(); page.textContent = "";
    if (!fast || !S.ready) {
      const el = document.createElement("div"); el.className = "st-card full";
      el.innerHTML = `<div class="st-title"><h1>${data?.title || "Make<em>s</em>"}</h1><h2>${data?.subtitle || ""}</h2></div>`;
      show(el);
      await new Promise((r) => setTimeout(r, fast ? 400 : 2200));
    }
    if (!S.ready) { setLoad(); await new Promise((r) => { S.waitEnd = r; }); }
    const sp = data?.start || {};
    const sk = document.createElement("div"); sk.className = "st-start";
    sk.innerHTML = `<div class="st-kicker"><small>${esc(sp.kicker || "")}</small><div></div><p></p></div>`;
    const ok = await hooks.toStart?.(sp);                                  // 카메라를 B동 투시도에 · 목탄 스케치 필터 1
    root.classList.add("live");                                            // 종이 → 같은 자리의 목탄 3D (그 자리를 손으로 그린 듯)
    show(sk); root.querySelector(".st-foot").style.opacity = "0";
    inkText(sk.querySelector(".st-kicker div"), sp.name || "", 0.6, 0.12);
    inkText(sk.querySelector(".st-kicker p"), sp.line || "", 1.1, 0.04);
    await new Promise((r) => setTimeout(r, 3500));                         // 연필 선으로 그려짐 (3초) → 잠깐 머묾
    root.classList.add("tint");
    if (ok !== false) await hooks.colorIn?.(4800);                         // 물감이 번지며 실제 장면으로
    root.classList.add("gone"); S.active = false; clearTimer(); window.removeEventListener("keydown", onKey, true); document.body.classList.remove("st-on");
    hooks.done?.();                                                        // 글이 사라지는 동안 이미 움직이기 시작 (실사 → 사진 겹침 약 2초 — 2026-12-16 사용자)
    setTimeout(() => root.remove(), 1400);
  }
  function finish() {
    S.active = false; clearTimer(); root.remove(); window.removeEventListener("keydown", onKey, true); document.body.classList.remove("st-on");
    hooks.done?.();
  }
  function skip() { if (!S.active) return; if (deck) { close(); return; } if (!S.ending) ending(); }
  function close() { if (S.ending) return; S.ending = true; clearTimer(); clearBeats(); root.classList.add("gone"); setTimeout(() => { hideMap(); finish(); }, 700); }
  function onKey(e) {
    if (!S.active) return;
    const k = e.key;
    if (S.film) { if (!["F11", "F12", "F5"].includes(k)) e.stopPropagation(); return; }                  // 영화 중에는 영화가 키를 받음
    if (k === " " || k === "ArrowRight" || k === "Enter" || k === "PageDown") { next(); e.preventDefault(); e.stopPropagation(); }
    else if (k === "ArrowLeft" || k === "PageUp") { prev(); e.stopPropagation(); }
    else if (k === "Escape") { skip(); e.stopPropagation(); }
    else if (!["F11", "F12", "F5"].includes(k) && k !== "`") e.stopPropagation();   // 이야기 중에는 다른 단축키 막음
  }
  window.addEventListener("keydown", onKey, true);
  root.addEventListener("click", () => next());
  // 영화가 끝난 뒤: story.after_film = "start" 면 설명 카드 없이 바로 둥지 (카드는 투어 중 단축키 Y · O · J — main.js), 아니면 예전처럼 카드부터
  const afterFilm = () => { if (data?.after_film === "start") { S.film = false; ending(true); } else go(0); };
  if (film) {
    S.film = true; root.style.visibility = "hidden";
    playFilm({ film, url, ready: () => S.ready, loadText: () => (loadFrac < 1 ? loadMsg : ""),
      onLive: (on) => { root.classList.toggle("live", on); hooks.film?.(on); },
      onClosing: () => { if (S.filmShown) return; S.filmShown = true; root.style.visibility = ""; if (S.active) afterFilm(); } })
      .then(() => { S.film = false; root.style.visibility = ""; if (S.active && !S.filmShown) afterFilm(); });
  } else if (deck) go(0); else splash();
  setLoad(0, "");
  return {
    get active() { return S.active; },
    setLoad,
    worldReady() { S.ready = true; setLoad(); if (S.waitEnd) { const r = S.waitEnd; S.waitEnd = null; r(); } },
    skip, next,
  };
}
