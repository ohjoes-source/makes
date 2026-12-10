// 발표 첫 화면 일꾼 — opening_scene.js 를 OffscreenCanvas 에 그림 (세계를 짓는 동안 화면 쓰레드가 바빠도 끊기지 않게).
let ctl = null, q = [];
const emit = (type, p = {}) => self.postMessage({ ...p, type });
function handle(m) {
  if (m.type === "resize") ctl.resize(m.w, m.h, m.dpr);
  else if (m.type === "go") ctl.go();
  else if (m.type === "stop") { ctl.stop(); setTimeout(() => self.close(), 50); }
}
self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "init") {
    try { const { createOpening } = await import("./opening_scene.js"); ctl = await createOpening(m.canvas, m, emit); for (const x of q) handle(x); q = []; }
    catch (err) { emit("fail", { msg: String((err && (err.stack || err.message)) || err) }); }
    return;
  }
  if (!ctl) { q.push(m); return; }
  handle(m);
};
