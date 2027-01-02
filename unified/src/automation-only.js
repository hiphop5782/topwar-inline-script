import {servicePanel} from './features/auto-service/panel.js';
import {createRewardsPage} from './features/rewards/index.js';
import {sceneNodes} from './features/gather-facility/runtime.js';

const host=document.createElement('aside');
host.id='topwar-unified-control-panel-v26';
host.style.cssText='position:fixed;right:10px;top:10px;z-index:2147483646;width:min(350px,94vw);box-sizing:border-box;padding:8px;background:#111d2bf5;color:white;font:13px/1.5 sans-serif;border-radius:10px;max-height:95vh;overflow:auto';
const head=document.createElement('button');
head.id='tw26-header';
head.style.cssText='width:100%;border:none;background:#24374d;color:white;padding:6px;border-radius:6px;cursor:pointer;margin-bottom:5px';
head.textContent='TW Automation · 접기';
host.append(head);
document.body.append(host);
try{
  const rewards=createRewardsPage();
  rewards.hidden=true;
  rewards.querySelector('[data-channel]').value='공유 안 함';
  const panel=servicePanel(rewards.rewardTask);
  panel.hidden=false;
  host.append(panel,rewards);
  let timer;
  const update=()=>{
    const heap=performance.memory;
    const pct=heap?.jsHeapSizeLimit?Math.round(100*heap.usedJSHeapSize/heap.jsHeapSizeLimit)+'% ':'';
    head.textContent=panel.hidden?pct+'▾':'TW Automation · 접기';
    head.title=panel.hidden?(pct?'JS 힙 '+pct+'· ':'')+'펼치기':'접기';
    head.setAttribute('aria-expanded',String(!panel.hidden));
    head.setAttribute('aria-label',head.title);
  };
  head.onclick=()=>{
    panel.hidden=!panel.hidden;
    host.style.right=panel.hidden?'58px':'10px';
    host.style.width=panel.hidden?'max-content':'min(350px,94vw)';
    host.style.padding=panel.hidden?'0':'8px';
    head.style.marginBottom=panel.hidden?'0':'5px';
    head.style.padding=panel.hidden?'4px 8px':'6px';
    head.style.fontSize=panel.hidden?'11px':'13px';
    clearInterval(timer);
    update();
    if(panel.hidden)timer=setInterval(()=>host.isConnected?update():clearInterval(timer),3000);
  };
  update();
}catch(e){head.textContent='자동화 초기화 실패 · '+e.message;throw e;}
function findNewChatListPanel(){
  return sceneNodes(window).flatMap(n=>n._components||[]).find(c=>c._chatShareLinkData||window.cc.js.getClassName(c)==='NewChatListPanel');
}
window.TOPWAR.findNewChatListPanel=findNewChatListPanel;
