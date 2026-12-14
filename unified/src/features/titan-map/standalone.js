import { createTitanMapSettings } from './settings.js';
import { installTitanMapAutomation } from './runtime.js';

const id = 'topwar-titan-map-panel';
const existing = document.getElementById(id);
if (existing) {
  existing.hidden = false;
} else {
  const panel = document.createElement('section');
  panel.id = id;
  panel.style.cssText = 'position:fixed;left:12px;top:100px;width:280px;max-width:calc(100vw - 24px);z-index:2147483647;background:#182331;color:#e4edf8;border:1px solid #526783;border-radius:10px;padding:10px;font:12px/1.6 sans-serif;box-shadow:0 6px 24px #0008';
  panel.innerHTML = `<style>
    #${id} button{cursor:pointer;border:0;border-radius:5px;padding:6px 10px;color:#fff;background:#344860}
    #${id} [data-toggle]{width:100%;margin-top:8px;font-weight:bold}
    #${id} p{font-size:11px;color:#aebed2;margin:8px 0}
    #${id} [data-status]{font-size:11px;overflow-wrap:anywhere}
  </style><header style="display:flex;align-items:center;gap:6px"><strong style="flex:1">타이탄 지도먹기</strong><button data-titan-map-fold type="button">접기</button><button data-close type="button">닫기</button></header><div data-body></div>`;
  const body = panel.querySelector('[data-body]');
  // Older integrated runtimes already exempt this marker from manual interruption.
  panel.querySelector('[data-titan-map-fold]').setAttribute('data-titan-map-toggle', '');
  body.append(createTitanMapSettings());
  const note = document.createElement('p');
  note.textContent = '기존 조사기의 이동 기능을 사용합니다. 기존 조사기를 켜 둔 상태에서 사용하세요.';
  body.append(note);
  panel.querySelector('[data-titan-map-fold]').addEventListener('click', event => {
    body.hidden = !body.hidden;
    event.currentTarget.textContent = body.hidden ? '펼치기' : '접기';
  });
  panel.querySelector('[data-close]').addEventListener('click', () => {
    installTitanMapAutomation().off('독립 지도 UI 닫음');
    panel.remove();
  });
  document.body.append(panel);
}
