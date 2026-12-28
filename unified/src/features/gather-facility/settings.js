import { installGatherFacility } from './runtime.js';

export function createGatherFacilitySettings() {
  const api = installGatherFacility();
  const root = document.createElement('section');
  root.className = 'tw-gather-facility';
  root.innerHTML = `<style>
    .tw-gather-facility [data-run]{display:block;width:100%;min-height:36px;padding:8px 12px;border:1px solid #398268;border-radius:8px;background:#285b49;color:#effff8;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer}
    .tw-gather-facility [data-run]:hover{background:#32735b}
    .tw-gather-facility [data-run][aria-pressed=true]{background:#922e36;border-color:#c3565e}
    .tw-gather-facility [data-run][aria-pressed=true]:hover{background:#ab3740}
    .tw-gather-facility [data-run]:focus-visible{outline:2px solid #8ce7bd;outline-offset:2px}
    .tw-gather-facility [data-status]{margin-top:7px;color:#b5c5d9;font-size:11px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere}
    .tw-gather-facility [hidden]{display:none!important}
  </style>
    <button type="button" data-run aria-pressed="false">자동채집 준비</button>
    <div data-status role="status" aria-live="polite" hidden></div>`;
  const button = root.querySelector('[data-run]'), status = root.querySelector('[data-status]');
  const copy=document.createElement('button');
  copy.type='button';copy.hidden=true;copy.textContent='병력 슬롯 진단 복사';
  copy.onclick=async()=>{
    const value=api.state().slotReport;
    try{await navigator.clipboard.writeText(value);copy.textContent='복사 완료';}
    catch{const field=document.createElement('textarea');field.value=value;root.append(field);field.select();}
  };
  root.append(copy);
  button.addEventListener('click', () => {
    if (api.state().running) { api.stop(); return; }
    void api.start();
    refresh();
  });
  function refresh() {
    const s = api.state();
    copy.hidden=!s.slotReport;
    button.textContent = (s.running?'중지':'자동채집 시작')+' ('+(s.version||'구버전 중복 실행')+')';
    button.setAttribute('aria-pressed', String(s.running));

    const names = { 5: '석유', 7: '식량', 20: '오딘' };
    const checked = s.facilityList?.checked
      ? '시설 명단 확인 완료 · ' + (s.facilityList.types.length ? s.facilityList.types.map(type => names[type]).join('·') + ' 있음' : '기존 시설 없음') : '';
    status.textContent = checked ? checked + '\n' + s.message : s.message;
    if(!s.version)status.textContent='구버전 채집 기능이 먼저 로드됐습니다. 올인원 UI와 Loader 중 하나만 켜세요.';
    status.hidden = !!s.version && !s.running && s.message === '준비';
  }
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else refresh(); }, 300);
  refresh(); return root;
}
