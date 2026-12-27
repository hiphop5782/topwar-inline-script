import { diagnosticText } from './march-diagnostic.js';
import { createMonitor } from './monitor.js';
import { createService } from './service.js';
import { installGiftBoxAutomation } from '../gift-box/runtime.js';
import { installTitanMapAutomation } from '../titan-map/runtime.js';
import { rewardAutomationBusy } from '../rewards/collect.js';
import { installUserInterruption } from '../rewards/user-interruption.js';

export function servicePanel() {
  const tasks = [
    { name: '상자먹기', ...installGiftBoxAutomation() },
    { name: '지도먹기', ...installTitanMapAutomation() }
  ];
  const monitor = globalThis.TOPWAR_CHARACTER_STATUS ??= createMonitor(globalThis, tasks);
  const api = globalThis.TOPWAR_AUTO_SERVICE ??= createService(tasks,
    () => rewardAutomationBusy() || globalThis.TOPWAR_GATHER_FACILITY?.state().running, globalThis, async (signal, report) => {
      await monitor.survey(signal, report);
      signal.throwIfAborted();
      updateMonitor();
    });
  const root = document.createElement('section');
  root.className = 'tw-all-page';
  root.dataset.page = 'automation';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.serviceToggle = '';
  button.style.cssText = 'width:100%;padding:8px;border:0;border-radius:6px;font-weight:bold;cursor:pointer';
  const hint = document.createElement('div');
  hint.textContent = 'ON → 월드 대열 → 이벤트·미수령 확인 → 프로필 → 선택 작업';
  hint.style.cssText = 'margin:6px 0;color:#b9cadd;font-size:11px;line-height:1.5';
  root.append(button, hint);
  const inputs = tasks.map(task => {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox';
    input.value = task.name;
    label.style.cssText = 'display:inline-flex;align-items:center;margin:8px 10px 6px 0;gap:4px';
    label.append(input, task.name);
    root.append(label);
    return input;
  });
  const status = document.createElement('div');
  status.setAttribute('role','status');
  status.style.cssText = 'color:#a5d9ff;line-height:1.6;overflow-wrap:anywhere';
  const title = document.createElement('h4'), list = document.createElement('div');
  title.style.cssText = 'margin:12px 0 5px;color:#eee;font-size:12px';
  const details = document.createElement('details'), summary = document.createElement('summary');
  const data = document.createElement('pre');
  summary.textContent = '대열 내부 진단 · ON 시점';
  summary.style.cssText = 'cursor:pointer;color:#a5d9ff;padding:8px 0';
  data.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;font-size:11px;line-height:1.5;color:#e2e8f0';
  details.append(summary,data);
  root.append(status, title, details, list);
  function showSnapshot(){
    if (!details.open) return;
    const value = diagnosticText(monitor.marchSnapshot());
    if(data.textContent!==value)data.textContent=value;
  }
  details.ontoggle = showSnapshot;
  let previous;
  function updateMonitor() {
    const {time,rows} = monitor.read();
    if (root.hidden) return;
    showSnapshot();
    title.textContent = '캐릭터 상태 · ' + time;
    const key = JSON.stringify([...rows]);
    if (key === previous) return;
    previous = key;
    list.replaceChildren();
    for (const [name,value] of rows) {
      const card = document.createElement('div'), head = document.createElement('strong');
      card.style.cssText = 'background:#202938;border:1px solid #38465b;border-radius:7px;padding:9px;margin:6px 0;color:#e2e8f0;white-space:pre-line;line-height:1.65;overflow-wrap:anywhere;font-size:12px';
      head.style.cssText = 'display:block;color:#91caff;margin-bottom:3px';
      head.textContent = name;
      card.append(head,value);
      list.append(card);
    }
  }
  root.onTabShow = updateMonitor;
  const watch = setInterval(updateMonitor, 3000);
  function refresh() {
    const s = api.state();
    button.textContent = '올인원 자동화 ' + (s.enabled ? 'ON' : 'OFF');
    button.setAttribute('aria-pressed', String(s.enabled));
    button.style.background = s.enabled ? '#a53030' : '#285b49';
    button.style.color = 'white';
    inputs.forEach(i => i.disabled = s.enabled);
    status.textContent = [s.message, ...Object.entries(s.results).map(([name,r]) =>
      name + ' 확인 ' + r.confirmed + '건 / 미확인 ' + r.unconfirmed + '건')].join(' · ');
  }
  button.onclick = () => {
    if (api.state().enabled) api.stop();
    else api.start(inputs.filter(i => i.checked).map(i => i.value));
    refresh();
  };
  const remove = installUserInterruption(document, {
    active: () => api.state().enabled,
    stop: e => { if (!button.contains(e.target)) { api.stop('사용자 조작'); refresh(); } }
  });
  refresh();
  const id = setInterval(() => {
    if (root.isConnected) refresh();
    else { clearInterval(id); clearInterval(watch); remove(); api.stop('패널 종료'); }
  }, 500);
  return root;
}
