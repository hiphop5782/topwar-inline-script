import { installTitanMapAutomation } from './runtime.js';

export function createTitanMapSettings() {
  const api = installTitanMapAutomation();
  const root = document.createElement('section');
  root.innerHTML = `<button type="button" data-toggle data-titan-map-toggle>자동 지도먹기 OFF</button>
    <p>ON 시 월드맵으로 이동해 지도 찾기 → 선택 → 수령을 빠르게 반복합니다. 직접 클릭·스크롤·키보드 조작 시 OFF됩니다. 새로고침하면 OFF로 시작합니다.</p>
    <div data-status aria-live="polite"></div>`;
  const button = root.querySelector('[data-toggle]'), status = root.querySelector('[data-status]');
  const refresh = () => {
    const s = api.state();
    button.textContent = `자동 지도먹기 ${s.enabled ? 'ON' : 'OFF'}`;
    button.setAttribute('aria-pressed', String(s.enabled));
    button.style.background = s.enabled ? '#a53030' : '#285b49';
    button.style.color = '#fff';
    status.textContent = `${s.message} · 수령 확인 ${s.count}개 · 확인 중 ${s.waiting || 0}개 · 미확인 ${s.unconfirmed || 0}개`;
  };
  button.addEventListener('click', () => { api.state().enabled ? api.off() : api.on(); refresh(); });
  refresh();
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 500);
  return root;
}
