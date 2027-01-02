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
  head.onclick=()=>{
    panel.hidden=!panel.hidden;
    head.textContent=panel.hidden?'TW Automation · 펼치기':'TW Automation · 접기';
    host.style.width=panel.hidden?'165px':'min(350px,94vw)';
  };
}catch(e){head.textContent='자동화 초기화 실패 · '+e.message;throw e;}
function findNewChatListPanel(){
  return sceneNodes(window).flatMap(n=>n._components||[]).find(c=>c._chatShareLinkData||window.cc.js.getClassName(c)==='NewChatListPanel');
}
window.TOPWAR.findNewChatListPanel=findNewChatListPanel;
