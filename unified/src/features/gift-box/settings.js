import { installGiftBoxAutomation } from './runtime.js';

export function createGiftBoxSettings() {
  const api = installGiftBoxAutomation();
  const root = document.createElement('section');
  root.className = 'tw-gift-box-card';
  root.innerHTML = `<style>
    .tw-gift-box-card{padding:10px;border:1px solid #3b4d64;border-radius:10px;background:#182331;color:#e4edf8}
    .tw-gift-box-card .tw-map-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .tw-gift-box-card .tw-map-title{font-size:13px;font-weight:700}
    .tw-gift-box-card [data-toggle]{display:flex;align-items:center;gap:8px;min-width:76px;justify-content:center;padding:8px 12px;border:1px solid #536174;border-radius:20px;background:#2b3646;color:#b6c2d1;font-size:12px;font-weight:700;cursor:pointer}
    .tw-gift-box-card [data-toggle]::before{content:'';width:10px;height:10px;border-radius:50%;background:currentColor}
    .tw-gift-box-card [data-toggle][aria-pressed=true]{background:#174e3f;border-color:#49c69a;color:#8ce7bd}
    .tw-gift-box-card [data-toggle]:focus-visible{outline:2px solid #8ce7bd;outline-offset:3px}
    .tw-gift-box-card [data-status]{margin-top:10px;color:#b5c5d9;font-size:11px;line-height:1.5;overflow-wrap:anywhere}
    .tw-gift-box-card .tw-map-counts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:11px;color:#b5c5d9}
    .tw-gift-box-card .tw-map-counts span{padding:4px 8px;background:#233248;border-radius:5px}
    .tw-gift-box-card .tw-map-counts b{color:#edf6ff;font-variant-numeric:tabular-nums}
    .tw-gift-box-card [hidden]{display:none!important}
  </style><div class="tw-map-top"><span class="tw-map-title">자동 상자먹기</span><button type="button" data-toggle data-gift-box-toggle aria-label="자동 상자먹기" aria-pressed="false">OFF</button></div>
    <div data-status aria-live="polite"></div>
    <div class="tw-map-counts"><span>수령 <b data-count>0</b></span><span data-waiting-wrap hidden>확인 중 <b data-waiting>0</b></span><span data-unknown-wrap hidden>미확인 <b data-unknown>0</b></span></div>`;
  const button = root.querySelector('[data-toggle]'), status = root.querySelector('[data-status]');
  const refresh = () => {
    const s = api.state();
    button.textContent = s.enabled ? 'ON' : 'OFF';
    button.setAttribute('aria-pressed', String(s.enabled));
    button.title = s.enabled ? '자동 상자먹기 중지' : '자동 상자먹기 시작';
    status.textContent = s.message === '꺼짐' ? '대기' : s.message;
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
