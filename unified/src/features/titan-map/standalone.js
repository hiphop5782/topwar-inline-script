import { createStandaloneMap } from './standalone-adapter.js';

window.TOPWAR_TITAN_MAP_STANDALONE?.destroy();
document.getElementById('topwar-titan-map-panel')?.remove();
const api = createStandaloneMap();
const frame = document.createElement('iframe');
frame.id = 'topwar-titan-map-panel';
frame.style.cssText = 'position:fixed!important;left:12px!important;top:100px!important;width:290px!important;height:140px!important;border:0!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important;border-radius:10px!important';
document.body.append(frame);
const doc = frame.contentDocument;
doc.open();
doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;padding:10px;background:#182331;color:#e4edf8;font:12px/1.5 sans-serif;border:1px solid #526783;border-radius:10px}header{display:flex;gap:6px;align-items:center;touch-action:none;user-select:none;cursor:move}strong{flex:1}button{border:0;border-radius:5px;padding:6px 10px;background:#344860;color:white;cursor:pointer}main button{width:100%;margin-top:10px}#toggle{height:38px;border:1px solid #657387;background:#344153;color:#d3dbe6;font-size:14px;font-weight:800}#toggle[aria-pressed=true]{background:#087344;border-color:#62e7a5;color:#fff;box-shadow:0 0 0 2px #34d39925}#toggle:focus-visible{outline:2px solid #8ce7bd;outline-offset:2px}#badge{font-size:10px;font-weight:800;padding:2px 7px;border-radius:10px;background:#344153;color:#b7c3d3}#badge[data-on=true]{background:#087344;color:#baffd7}#status{margin-top:8px;font-size:11px;overflow-wrap:anywhere}[hidden]{display:none!important}
</style></head><body><header><strong>지도먹기</strong><span id="badge" data-on="false">OFF</span><button id="fold">−</button><button id="close">×</button></header><main><button id="toggle" aria-pressed="false">▶ 시작 · OFF</button><div id="status"></div></main></body></html>`);
doc.close();
let minimized = false, drag = null;
const header = doc.querySelector('header');
header.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest('button')) return;
  drag = { id:e.pointerId, x:e.screenX, y:e.screenY, left:parseFloat(frame.style.left), top:parseFloat(frame.style.top) };
  header.setPointerCapture(e.pointerId); e.preventDefault();
});
header.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  frame.style.setProperty('left', Math.max(0, Math.min(innerWidth-290, drag.left+e.screenX-drag.x))+'px', 'important');
  frame.style.setProperty('top', Math.max(0, Math.min(innerHeight-50, drag.top+e.screenY-drag.y))+'px', 'important');
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) header.addEventListener(type, () => { drag = null; });
doc.getElementById('fold').onclick = () => {
  minimized = !minimized; doc.querySelector('main').hidden = minimized;
  frame.style.setProperty('height', minimized ? '51px' : '140px', 'important');
  doc.getElementById('fold').textContent = minimized ? '+' : '−';
};
doc.getElementById('toggle').onclick = () => { api.state().enabled ? api.off() : api.on(); refresh(); };
function refresh() {
  const s = api.state();
  const toggle = doc.getElementById('toggle');
  toggle.textContent = s.enabled ? '■ 중지 · ON' : '▶ 시작 · OFF';
  toggle.setAttribute('aria-pressed', String(s.enabled));
  toggle.setAttribute('aria-label', s.enabled ? '자동 지도먹기 실행 중, 누르면 중지' : '자동 지도먹기 꺼짐, 누르면 시작');
  const badge = doc.getElementById('badge');
  badge.textContent = s.enabled ? 'ON' : 'OFF';
  badge.dataset.on = String(s.enabled);
  doc.getElementById('status').textContent = s.message+' · 수령 확인 '+s.count+'개';
}
const interrupt = e => { if(e.isTrusted && api.state().enabled) api.off('사용자 조작으로 OFF'); };
for (const type of ['pointerdown','wheel']) document.addEventListener(type, interrupt, true);
const timer = setInterval(refresh, 300);
function destroy() {
  api.off('독립 UI 종료'); clearInterval(timer); frame.remove();
  for (const type of ['pointerdown','wheel']) document.removeEventListener(type, interrupt, true);
}
doc.getElementById('close').onclick = destroy;
window.TOPWAR_TITAN_MAP_STANDALONE = { api, destroy };
refresh();
