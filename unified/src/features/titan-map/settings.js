import { installTitanMapAutomation } from './runtime.js';

export function createTitanMapSettings() {
  const api = installTitanMapAutomation();
  const root = document.createElement('section');
  root.className = 'tw-titan-map-card';
  root.innerHTML = `<style>
    .tw-titan-map-card{padding:10px;border:1px solid #3b4d64;border-radius:10px;background:#182331;color:#e4edf8}
    .tw-titan-map-card .tw-map-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .tw-titan-map-card .tw-map-title{font-size:13px;font-weight:700}
    .tw-titan-map-card [data-toggle]{display:flex;align-items:center;gap:8px;min-width:76px;justify-content:center;padding:8px 12px;border:1px solid #536174;border-radius:20px;background:#2b3646;color:#b6c2d1;font-size:12px;font-weight:700;cursor:pointer}
    .tw-titan-map-card [data-toggle]::before{content:'';width:10px;height:10px;border-radius:50%;background:currentColor}
    .tw-titan-map-card [data-toggle][aria-pressed=true]{background:#174e3f;border-color:#49c69a;color:#8ce7bd}
    .tw-titan-map-card [data-toggle]:focus-visible{outline:2px solid #8ce7bd;outline-offset:3px}
    .tw-titan-map-card [data-status]{margin-top:10px;color:#b5c5d9;font-size:11px;line-height:1.5;overflow-wrap:anywhere}
    .tw-titan-map-card .tw-map-counts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:11px;color:#b5c5d9}
    .tw-titan-map-card .tw-map-counts span{padding:4px 8px;background:#233248;border-radius:5px}
    .tw-titan-map-card .tw-map-counts b{color:#edf6ff;font-variant-numeric:tabular-nums}
    .tw-titan-map-card [hidden]{display:none!important}
  </style><div class="tw-map-top"><span class="tw-map-title">자동 지도먹기</span><button type="button" data-toggle data-titan-map-toggle aria-label="자동 지도먹기" aria-pressed="false">OFF</button></div>
    <div data-status aria-live="polite"></div>
    <div class="tw-map-counts"><span>수령 <b data-count>0</b></span><span data-waiting-wrap hidden>확인 중 <b data-waiting>0</b></span><span data-unknown-wrap hidden>미확인 <b data-unknown>0</b></span></div>`;
  const button = root.querySelector('[data-toggle]'), status = root.querySelector('[data-status]');
  const refresh = () => {
    const s = api.state();
    const service=globalThis.TOPWAR_AUTO_SERVICE?.state?.();
    const managed=service?.enabled && service.selected?.includes('지도먹기');
    button.disabled=!!managed;
    button.textContent = managed ? (s.enabled?'통합 실행':'통합 대기') : (s.enabled ? 'ON' : 'OFF');
    button.setAttribute('aria-pressed', String(Boolean(managed || s.enabled)));
    button.title = managed ? '자동화 탭에서 중지' : s.enabled ? '자동 지도먹기 중지' : '자동 지도먹기 시작';
    status.textContent = managed && !s.enabled
      ? '자동화 ON · '+(service.active ? service.active+' 진행 중' : service.message)+' · 자동화 탭에서 중지'
      : s.message === '꺼짐' ? '대기' : s.message;
    root.querySelector('[data-count]').textContent = String(s.count);
    root.querySelector('[data-waiting]').textContent = String(s.waiting || 0);
    root.querySelector('[data-unknown]').textContent = String(s.unconfirmed || 0);
    root.querySelector('[data-waiting-wrap]').hidden = !s.waiting;
    root.querySelector('[data-unknown-wrap]').hidden = !s.unconfirmed;
  };
  button.addEventListener('click', () => { api.state().enabled ? api.off() : api.on(); refresh(); });
  refresh();
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 500);
  return root;
}
