// 실사 사진 각도 잡기 (2026-11-26 사용자: 동마다 각도를 직접 잡을 수 있게 별도 단추)
//   발표 투어에서 사진이 있는 동을 설명할 때 '📷 각도 잡기' (또는 J) → 투어가 멈추고 사진이 반투명으로 겹친 채 카메라를 손으로 움직임
//   → 저장(Enter) = 발표.json stops[동].photo 의 eye · target · fov (처음 자동으로 찾은 값은 photo.auto 에 남음 — '처음 자동값으로')
//   조작: 왼쪽 끌기 = 둘러보기 · 오른쪽 끌기 = 옆 · 위아래로 옮기기 · 휠 = 화각 · Shift+휠 = 앞뒤
//         WASD = 앞뒤 · 옆 · R/F = 위아래 · 화살표 = 조금씩 돌리기 · Shift = 빠르게 · Alt = 천천히 · [ ] = 사진 비침
import * as THREE from "three";

export function createPhotoEdit({ camera, dom, tour, hud, field, isTour }) {
  const css = document.createElement("style");
  css.textContent = `#phBtn{position:fixed;right:18px;bottom:96px;z-index:12;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(10,13,18,.62);color:#f4f1ea;
      font:600 13px "Pretendard","Malgun Gothic",sans-serif;cursor:pointer;display:none;backdrop-filter:blur(8px)}
    #phBtn:hover{background:rgba(30,38,48,.8)} #phBtn.on{display:block} body.clean #phBtn{display:none}
    #phPanel{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:13;display:none;padding:12px 16px 10px;border-radius:14px;background:rgba(10,13,18,.74);
      border:1px solid rgba(255,255,255,.18);color:#f4f1ea;font:13px/1.5 "Pretendard","Malgun Gothic",sans-serif;backdrop-filter:blur(10px);min-width:560px}
    #phPanel.on{display:block} #phPanel h4{margin:0 0 6px;font-size:15px} #phPanel .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    #phPanel button{font:600 13px inherit;padding:5px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#f4f1ea;cursor:pointer}
    #phPanel button.save{background:#ef6060;border-color:#ef6060;color:#fff} #phPanel .info{font:12px ui-monospace,Consolas,monospace;color:rgba(244,241,234,.8)}
    #phPanel .hint{margin-top:6px;font-size:11.5px;color:rgba(244,241,234,.66)} #phPanel input[type=range]{width:120px}
    body.phedit #card,body.phedit #route,body.phedit #keys,body.phedit #title,body.phedit #prompt{opacity:0!important}
    body.phedit #view canvas{cursor:grab}`;
  document.head.appendChild(css);
  const btn = document.createElement("button"); btn.id = "phBtn"; btn.textContent = "📷 사진 각도 잡기 (J)"; document.body.appendChild(btn);
  const pan = document.createElement("div"); pan.id = "phPanel";
  pan.innerHTML = `<h4></h4><div class="row"><span class="info"></span><label>사진 비침 <input type="range" min="0" max="100" value="50"></label>
    <button class="save">저장 (Enter)</button><button class="cancel">취소 (Esc)</button><button class="auto">처음 자동값으로</button></div>
    <div class="hint">왼쪽 끌기 둘러보기 · 오른쪽 끌기 옆·위아래 · 휠 화각 · Shift+휠 앞뒤 · WASD 앞뒤·옆 · R/F 위아래 · 화살표 조금씩 · Shift 빠르게 · Alt 천천히 · [ ] 사진 비침</div>`;
  document.body.appendChild(pan);
  const h4 = pan.querySelector("h4"), info = pan.querySelector(".info"), rng = pan.querySelector("input");
  let active = false, sp = null, yaw = 0, pitch = 0, op = 0.5, drag = null, keep = null, btnOn = false;
  const keys = new Set();
  const e3 = new THREE.Euler(0, 0, 0, "YXZ"), f = new THREE.Vector3(), r = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  function showInfo() {
    const g = field?.at(camera.position.x, camera.position.z);
    info.textContent = `화각 ${camera.fov.toFixed(1)}° · 땅 위 ${g == null ? "-" : (camera.position.y - g).toFixed(1)} m · 위아래 ${THREE.MathUtils.radToDeg(pitch).toFixed(1)}°`;
  }
  function enter() {
    sp = tour.photoStop(); if (!sp || active) return;
    active = true; keep = { eye: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
    e3.setFromQuaternion(camera.quaternion, "YXZ"); yaw = e3.y; pitch = e3.x;
    tour.editPhoto(true, op); document.body.classList.add("phedit");
    h4.textContent = `사진 각도 잡기 — ${sp.title || sp.dong + "동"}${sp.photo.when ? " · " + sp.photo.when : ""}${sp.photo.by ? " (저장한 각도)" : " (자동으로 찾은 각도)"}`;
    rng.value = Math.round(op * 100); pan.classList.add("on"); btn.classList.remove("on"); showInfo();
  }
  function leave() { active = false; keys.clear(); drag = null; pan.classList.remove("on"); document.body.classList.remove("phedit"); tour.editPhoto(false); }
  function cancel() {
    if (!active) return;
    if (keep) { camera.position.copy(keep.eye); camera.quaternion.copy(keep.q); camera.fov = keep.fov; camera.updateProjectionMatrix(); }
    leave();
  }
  async function save() {
    if (!active || !sp) return;
    const p = sp.photo, d0 = Math.max(20, Math.hypot(p.target[0] - p.eye[0], p.target[1] - p.eye[1], p.target[2] - p.eye[2]));
    camera.getWorldDirection(f);
    const eye = camera.position.toArray().map((v) => +v.toFixed(3)), target = camera.position.clone().addScaledVector(f, d0).toArray().map((v) => +v.toFixed(3)), fov = +camera.fov.toFixed(2);
    const res = await fetch("/api/photo_cam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dong: sp.dong, eye, target, fov }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (!res.ok) { hud.toast(`저장하지 못했습니다: ${res.error}`, 4000); return; }
    Object.assign(p, { eye, target, fov, by: res.photo?.by, auto: res.photo?.auto });
    hud.toast(`${sp.dong}동 사진 각도를 저장했습니다 (발표.json)`, 3000); leave();
  }
  async function toAuto() {
    if (!active || !sp) return;
    const res = await fetch("/api/photo_cam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dong: sp.dong, reset: true }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (!res.ok) { hud.toast(`되돌리지 못했습니다: ${res.error}`, 4000); return; }
    const p = res.photo; Object.assign(sp.photo, { eye: p.eye, target: p.target, fov: p.fov }); delete sp.photo.by; delete sp.photo.auto;
    camera.position.fromArray(p.eye); camera.lookAt(p.target[0], p.target[1], p.target[2]); camera.fov = p.fov; camera.updateProjectionMatrix();
    e3.setFromQuaternion(camera.quaternion, "YXZ"); yaw = e3.y; pitch = e3.x;
    hud.toast(res.note || "처음 자동으로 찾은 각도로 되돌렸습니다", 3000); showInfo();
  }
  btn.onclick = () => enter();
  pan.querySelector(".save").onclick = save; pan.querySelector(".cancel").onclick = cancel; pan.querySelector(".auto").onclick = toAuto;
  rng.oninput = () => { op = rng.value / 100; tour.photoSet(op, 1, "both"); };
  // 키: 각도 잡는 동안에는 다른 단축키보다 먼저 (capture) 받고 막음
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (!active) { if (k === "j" && isTour() && tour.photoStop() && !e.repeat) { enter(); e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (e.key === "Enter") save(); else if (e.key === "Escape") cancel();
    else if (k === "[" || k === "]") { op = THREE.MathUtils.clamp(op + (k === "]" ? 0.1 : -0.1), 0, 1); rng.value = Math.round(op * 100); tour.photoSet(op, 1, "both"); }
    else keys.add(e.code);
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  window.addEventListener("keyup", (e) => { keys.delete(e.code); if (active) e.stopImmediatePropagation(); }, true);
  dom.addEventListener("pointerdown", (e) => { if (!active) return; drag = { b: e.button, x: e.clientX, y: e.clientY }; dom.setPointerCapture?.(e.pointerId); e.preventDefault(); });
  dom.addEventListener("pointermove", (e) => {
    if (!active || !drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    const fine = e.altKey ? 0.25 : 1, k = THREE.MathUtils.degToRad(camera.fov) / dom.clientHeight;   // 화면의 한 화소 = 화각 비례 (사진 위 같은 거리)
    if (drag.b === 0) { yaw += dx * k * fine; pitch = THREE.MathUtils.clamp(pitch + dy * k * fine, -1.4, 1.4); }
    else { camera.getWorldDirection(f); r.crossVectors(f, up).normalize(); const s = 0.03 * fine * (e.shiftKey ? 4 : 1); camera.position.addScaledVector(r, -dx * s).addScaledVector(up, dy * s); }
    showInfo();
  });
  dom.addEventListener("pointerup", () => { drag = null; });
  dom.addEventListener("contextmenu", (e) => { if (active) e.preventDefault(); });
  dom.addEventListener("wheel", (e) => {
    if (!active) return; e.preventDefault();
    const fine = e.altKey ? 0.25 : 1;
    if (e.shiftKey) { camera.getWorldDirection(f); camera.position.addScaledVector(f, -Math.sign(e.deltaY) * 0.6 * fine); }
    else { camera.fov = THREE.MathUtils.clamp(camera.fov * Math.exp(Math.sign(e.deltaY) * 0.03 * fine), 12, 100); camera.updateProjectionMatrix(); }
    showInfo();
  }, { passive: false });
  return {
    active: () => active,
    cancel,
    update(dt) {
      // 단추: 투어에서 사진이 있는 동을 설명하는 동안만
      const show = !active && isTour() && !!tour.photoStop();
      if (show !== btnOn) { btnOn = show; btn.classList.toggle("on", show); }
      if (!active) return;
      const sp2 = (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 4 : 1) * (keys.has("AltLeft") || keys.has("AltRight") ? 0.25 : 1);
      const v = 4 * sp2 * dt, a = 0.25 * sp2 * dt;
      camera.getWorldDirection(f); f.y = 0; f.normalize(); r.crossVectors(f, up).normalize();
      if (keys.has("KeyW")) camera.position.addScaledVector(f, v); if (keys.has("KeyS")) camera.position.addScaledVector(f, -v);
      if (keys.has("KeyD")) camera.position.addScaledVector(r, v); if (keys.has("KeyA")) camera.position.addScaledVector(r, -v);
      if (keys.has("KeyR")) camera.position.y += v; if (keys.has("KeyF")) camera.position.y -= v;
      if (keys.has("ArrowLeft")) yaw += a; if (keys.has("ArrowRight")) yaw -= a; if (keys.has("ArrowUp")) pitch = Math.min(1.4, pitch + a); if (keys.has("ArrowDown")) pitch = Math.max(-1.4, pitch - a);
      e3.set(pitch, yaw, 0, "YXZ"); camera.quaternion.setFromEuler(e3);
      if (keys.size) showInfo();
    },
  };
}
