// 휴대폰판에서 끈 기능 자리에 놓는 '아무것도 안 하는' 물건 (build.py 가 m/inert.js 로 복사).
//   모르는 속성 = 아무것도 안 하는 함수 (부르면 undefined — 거짓), for…of 로 돌면 빈 목록, 숫자로 쓰면 0, isObject3D 같은 is… = false.
const NOOP = new Proxy(function () {}, {
  get(t, k) {
    if (k === Symbol.iterator) return function* () {};
    if (k === Symbol.toPrimitive) return () => 0;
    if (typeof k === "symbol" || k === "then") return undefined;
    if (k === "length") return 0;
    if (/^is[A-Z]/.test(k)) return false;
    return NOOP;
  },
  apply() { return undefined; },
  construct() { return NOOP; },
  set() { return true; },
});
export function inert(base = {}) {
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === "symbol" || k === "then") return undefined;
      if (/^is[A-Z]/.test(k)) return false;
      return NOOP;
    },
  });
}
export { NOOP };
