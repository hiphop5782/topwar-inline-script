import { installGatherFacility } from './runtime.js';

export function createGatherFacilitySettings() {
  const api = installGatherFacility();
  const root = document.createElement('section');
  root.innerHTML = `<p>기지에 들어갔다 월드로 나와 내 기지를 중심에 놓습니다. 주변 최신 901에서 레벨과 관계없이 가장 가까운 미점유 석유·식량·오딘 자원지를 골라 각 시설에 빠른 출정으로 한 번씩 파견합니다.</p>
    <button type="button" data-run>채집 시설 3종 파견</button>
    <div data-status role="status"></div>`;
  const button = root.querySelector('[data-run]'), status = root.querySelector('[data-status]');
  button.addEventListener('click', () => {
    if (api.state().running) { api.stop(); return; }
    void api.start();
    refresh();
  });
  function refresh() {
    const s = api.state();
    button.textContent = s.running ? '중지' : '채집 시설 3종 파견';
    button.style.background = s.running ? '#a53030' : '#285b49';
    button.style.color = '#fff';
    status.textContent = s.message;
  }
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 300);
  refresh(); return root;
}
