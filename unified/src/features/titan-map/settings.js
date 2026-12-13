import { installTitanMapAutomation } from './runtime.js';

export function createTitanMapSettings() {
  const api = installTitanMapAutomation();
  const root = document.createElement('section');
  root.innerHTML = `<button type="button" data-toggle>자동 지도먹기 OFF</button>
    <p>타이탄 선물의 보물 지도 아이콘 → 지도 선택 → 수령. 새로고침하면 OFF로 시작합니다.</p>
    <div data-status aria-live="polite"></div>`;
  const button = root.querySelector('[data-toggle]'), status = root.querySelector('[data-status]');
  const refresh = () => {
    const s = api.state();
    button.textContent = `자동 지도먹기 ${s.enabled ? 'ON' : 'OFF'}`;
    button.setAttribute('aria-pressed', String(s.enabled));
    button.style.background = s.enabled ? '#a53030' : '#285b49';
    button.style.color = '#fff';
    status.textContent = `${s.message} · 확인된 수령 ${s.count}개`;
  };
  button.addEventListener('click', () => { api.state().enabled ? api.off() : api.on(); refresh(); });
  refresh();
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 500);
  return root;
}
