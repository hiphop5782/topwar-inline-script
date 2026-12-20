import { installGiftBoxAutomation } from './runtime.js';

export function createGiftBoxSettings() {
  const api = installGiftBoxAutomation(), root = document.createElement('section');
  root.innerHTML = `<button type="button" data-gift-box-toggle>자동 상자먹기 OFF</button>
    <p>현재 맵에 로딩된 로봇 선물 상자를 차례로 수령합니다. 직접 클릭·스크롤·키보드 조작 시 OFF됩니다. 일일 횟수 소진 시 중지하며 새로고침하면 OFF로 시작합니다.</p>
    <div data-status aria-live="polite"></div>`;
  const button = root.querySelector('button'), status = root.querySelector('[data-status]');
  const refresh = () => {
    const s = api.state();
    button.textContent = `자동 상자먹기 ${s.enabled ? 'ON' : 'OFF'}`;
    button.setAttribute('aria-pressed', String(s.enabled));
    button.style.background = s.enabled ? '#a53030' : '#285b49'; button.style.color = '#fff';
    status.textContent = `${s.message} · 수령 확인 ${s.count}개 · 확인 중 ${s.waiting}개 · 미확인 ${s.unconfirmed}개`;
  };
  button.addEventListener('click', () => { api.state().enabled ? api.off() : api.on(); refresh(); });
  refresh();
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 500);
  return root;
}
