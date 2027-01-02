import {installDaily} from './daily.js';
import {createWorldQueue,createAutomationLog} from './world-queue.js';
import {createRecallAll} from './recall-all.js';
import {sceneNodes} from '../gather-facility/runtime.js';
import {createRadarTask} from './radar.js';
import {createGuildHelp} from './guild-help.js';
import {facilityLog} from '../gather-facility/odin.js';
import {installGatherFacility} from '../gather-facility/runtime.js';
import {checkTask,shop} from './checks.js';
import {createVeinTask,learnVeinIcon} from './vein.js';
import { diagnosticText, marchSummaryParts } from './march-diagnostic.js';
import { createMonitor } from './monitor.js';
import { createService } from './service.js';
import { installGiftBoxAutomation } from '../gift-box/runtime.js';
import { installTitanMapAutomation } from '../titan-map/runtime.js';
import { rewardAutomationBusy } from '../rewards/collect.js';
import { installUserInterruption } from '../rewards/user-interruption.js';

export function servicePanel(rewardTask) {
  const log=globalThis.TOPWAR_FACILITY_901??=facilityLog();
  const facilities=installGatherFacility();
  const busy=()=>rewardAutomationBusy() || (facilities.state().running&&!facilities.state().managed) || globalThis.TOPWAR_MARCH_LIVE_TEST?.running;
  const vein=globalThis.TOPWAR_VEIN_AUTO ??= createVeinTask(globalThis,()=>busy()||
    globalThis.TOPWAR_GIFT_BOX_AUTO?.state().enabled || globalThis.TOPWAR_TITAN_MAP_AUTO?.state().enabled);
  const unlearn=learnVeinIcon(globalThis);
  let sessionRole=null;
  const tasks = [
    { name: '지도먹기', ...installTitanMapAutomation(globalThis, true) },
    { name: '상자먹기', ...installGiftBoxAutomation(), timeout:150000 },
    vein,
    {...checkTask('채집',(signal,report)=>{
      signal.throwIfAborted();
      return facilities.runManaged(signal,report,sessionRole ?? {role:'UNKNOWN',label:'직업 미확인 · 오딘 채집 적용'});
    }),timeout:360000},
    checkTask('상점 미수령',async (signal,report)=>{
      const result=await shop(globalThis,signal,report);
      signal.throwIfAborted();
      const moved=await globalThis.TOPWAR_NAV.goto('WORLD',{timeout:15000});
      if(!moved?.ok)throw Error('상점 확인 후 월드 복귀 실패');
      return result;
    }),
    rewardTask
  ];
  const monitor = globalThis.TOPWAR_CHARACTER_STATUS ??= createMonitor(globalThis, tasks.slice(0,2));
  monitor.register('초능력 광맥',()=>{
    const v=vein.state();
    return [v.message, ...Object.entries(v.controlIds||{}).map(([role,id])=>role+' · '+id),'영역 보물찾기 '+(v.used??'?')+'/6 · 파견 '+v.count+' · 시간 부족 '+v.skipped+' · 미확인 '+v.unconfirmed,
      v.message.includes('아이콘 확인 대기')?'아이콘을 직접 한 번 눌러 목록을 열면 기억합니다.':''].filter(Boolean).join('\n');
  });
  monitor.register('직업',()=>sessionRole?.label||'미확인');
  monitor.register('채집시설 901 진단',()=>log.summary());
  const api = globalThis.TOPWAR_AUTO_SERVICE ??= createService(tasks,
    busy, globalThis, async (signal, report) => {
      sessionRole=null;
      signal.addEventListener('abort',()=>{sessionRole=null;},{once:true});
      const role=await facilities.beginSession(signal,report);
      signal.throwIfAborted();
      sessionRole=role;
      try { await monitor.survey(signal, report, true); await daily.identify(signal,report); }
      finally { if (root.isConnected) showSnapshot(); }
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
  const progress=document.createElement('details'), heading=document.createElement('summary');
  progress.dataset.automationProgress='';
  progress.style.cssText='margin-top:7px;padding:0 10px;border:1px solid #38465b;border-radius:7px;background:#182331;color:#e2e8f0';
  heading.textContent='자동화 진행 상황';
  heading.style.cssText='cursor:pointer;padding:10px 0;font-weight:700;text-align:left';
  const individual=document.createElement('details'), label=document.createElement('summary');
  individual.dataset.automationProgress='';
  individual.style.cssText=progress.style.cssText;
  label.style.cssText=heading.style.cssText;
  label.textContent='개별 자동화';
  const grid=document.createElement('div');
  grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(55px,1fr));gap:4px;padding-bottom:10px';
  const mapStatus = document.createElement('div');
    mapStatus.style.cssText='font-size:12px;color:#cbd5e1;padding-bottom:8px;overflow-wrap:anywhere';
    const refill=document.createElement('input');
  refill.type='checkbox';refill.checked=false;refill.dataset.radarRefill='';
  const refillLabel=document.createElement('label');
  refillLabel.style.cssText='display:flex;align-items:center;gap:6px;color:#fff;font-size:12px;padding-bottom:8px;cursor:pointer';
  const refillText=document.createElement('span');refillText.textContent='레이더 체력 자동보충';
  refillLabel.append(refill,refillText);
  individual.append(label, grid); const extraSettings=document.createElement('details'), extraTitle=document.createElement('summary'); extraTitle.textContent='자동화 설정 및 대열 관리'; extraSettings.append(extraTitle);
    const arkBar=document.createElement('div');
  arkBar.style.cssText='display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:6px 0';
  const arkStatus=document.createElement('div');
  arkStatus.setAttribute('role','status');
  arkStatus.style.cssText='text-align:center;font-size:12px';
  let arkMoving=false;
  const arkBusy=()=>busy()||api.state().enabled||recall.state().running||world.enabled()||
    controls.some(c=>c.task.state().enabled)||rewardTask?.state?.().enabled;
  const arkButtons=[[160,320],[606,316],[606,1220],[150,1220]].map(([x,y],i)=>{
    const el=document.createElement('button');
    const label='아크'+(i+1)+' ('+x+', '+y+')';
    el.type='button';
    el.textContent='아크'+(i+1);
    el.title=label;
    el.style.cssText='width:100%;padding:7px 0;border:0;border-radius:6px;background:#355b83;color:white;font-size:12px;cursor:pointer';
    el.onclick=async()=>{
      if(arkMoving||arkBusy())return;
      arkMoving=true;
      arkStatus.textContent=label+' 이동 중';
      try{
        refresh();
        const ready=await globalThis.TOPWAR_NAV.goto('WORLD',{timeout:15000});
        if(!ready?.ok)throw Error('월드 진입 실패');
        if(!root.isConnected||arkBusy())throw Error('이동 취소');
        const result=await globalThis.TOPWAR.moveMapToStableUnified(x,y,{scale:1,collectCache:false});
        arkStatus.textContent=label+(result?.ok?' 이동 완료':' 이동 미확인');
      }catch(e){arkStatus.textContent=label+' · '+e.message;}
      finally{arkMoving=false;refresh();}
    };
    arkBar.append(el);
    return el;
  });
  root.append(arkBar,arkStatus);
root.append(button,individual,progress);
  const world = createWorldQueue(tasks.slice(0,3),()=>busy() || api.state().enabled || !!rewardTask?.state?.().enabled);
  const historyLog = createAutomationLog();
  function paint(el,name,on){
    el.textContent=name;
    el.title=el===button?name:name+' '+(on?'ON':'OFF');
    el.setAttribute('aria-label',name);
    el.setAttribute('aria-pressed',String(on));
    el.style.background=on?'#167344':'#60646b';
    el.style.color='white';
  }
  function smallButton(key){
    const el=document.createElement('button');
    el.type='button';
    el.dataset[key]='';
    el.style.cssText=button.style.cssText+';padding:7px 2px;font-size:12px;white-space:nowrap';
    grid.append(el);
    return el;
  }
  const radarTask=createRadarTask(globalThis,()=>busy() || (api.state().enabled && api.state().active!==radarTask.name) ||
    world.enabled() || tasks.slice(0,3).some(t=>t.state().enabled) || rewardTask?.state?.().enabled,undefined,()=>refill.checked);
  const masterLabel='올인원 자동화 ('+facilities.state().version+')';
  const daily=installDaily(globalThis,sceneNodes,tasks,radarTask,rewardTask,extraSettings);
  let manualMode='gather';
  const manualTask=mode=>({
    state(){
      const {running,message}=facilities.state();
      return {enabled:running&&manualMode===mode,message:manualMode===mode?message:''};
    },
    on(){manualMode=mode;return facilities.start(mode);},
    off(){facilities.stop();}
  });
  const controls=[
    ['지도',tasks[0].name,world.controls[0],'titanMapToggle'],
    ['상자',tasks[1].name,world.controls[1],'giftBoxToggle'],
    ['광맥',vein.name,world.controls[2],'veinToggle'],
    ['채집','채집',manualTask('gather'),'run'],
    ['시설 건설','시설 건설',manualTask('build'),'buildFacility'],
    ['레이더',radarTask.name,radarTask,'radarToggle'],...daily.rows
  ].map(([name,serviceName,task,key])=>{
    const toggle=smallButton(key);
    toggle.onclick=()=>{
      if(api.state().enabled)return;
      const shared=world.controls.includes(task);
      if(recall.state().running)return;
      if(task.state().enabled)task.off();
      else if(!controls.some(c=>!world.controls.includes(c.task)&&c.task.state().enabled)){
        if(!shared){
          const reason=name+' 시작으로 중지';
          world.stop(reason);
          standaloneHelp=false;
          guildHelp.scan(false);
        }
        task.on();
      }
      refresh();
    };

    return {name,serviceName,task,toggle};
  });
  const recall = createRecallAll(globalThis, sceneNodes, () => busy() || api.state().enabled ||
      controls.some(c => {const v=c.task.state();return v.enabled&&(!world.controls.includes(c.task)||!v.idle||v.waiting);}) || !!rewardTask?.state?.().enabled);
    const recallButton = document.createElement('button');
    recallButton.type = 'button';
    recallButton.dataset.recallAll = '';
    recallButton.style.cssText = button.style.cssText + ';margin-bottom:6px';
    const recallStatus = document.createElement('div');
    recallStatus.style.cssText = mapStatus.style.cssText;
    recallStatus.setAttribute('role','status');
  const troopMenu=document.createElement('div');
  troopMenu.dataset.radarTroops='';
  const caption=document.createElement('div');
  caption.style.cssText='font-size:12px;color:#cbd5e1;padding:2px 0 6px';
  const choices=document.createElement('div');
  choices.style.cssText='display:grid;grid-template-columns:repeat(8,minmax(0,1fr)) minmax(36px,1.6fr);gap:3px;padding-bottom:8px';
  choices.setAttribute('role','group');
  choices.setAttribute('aria-label','레이더 부대 설정');
  const troopButtons=[1,2,3,4,5,6,7,8,'quick'].map(value=>{
    const el=document.createElement('button');
    el.type='button';
    el.style.cssText='min-width:0;padding:7px 0;font-size:12px;font-weight:600;border:0;border-radius:5px;cursor:pointer;white-space:nowrap';
    el.onclick=()=>{radarTask.selectTroop(value);renderTroop();};
    choices.append(el);
    return {el,value};
  });
  function renderTroop(){
    const selected=radarTask.state().troop;
    caption.textContent='레이더 부대 설정 · '+(selected==='quick'?'빠른 출전':selected+'번');
    for(const {el,value} of troopButtons){
      const name=value==='quick'?'빠른 출전':value+'번 부대';
      paint(el,value==='quick'?'빠른':String(value),value===selected);
      el.title=name;
      el.setAttribute('aria-label',name);
    }
  }
  renderTroop();
  troopMenu.append(caption,choices);
  extraSettings.append(recallButton, recallStatus, refillLabel, troopMenu); individual.append(...daily.errorControl(()=>historyLog.text(),facilities.state().version));
    recallButton.onclick = () => {
      if (recall.state().running) recall.stop();
      else {world.pauseIdle();recall.start();}
      refresh();
    };
    const helpToggle =smallButton('guildHelpToggle');
  let standaloneHelp=false, managedHelp=true;
  const helpEnabled=()=>api.state().enabled?managedHelp:standaloneHelp;
  helpToggle.onclick=()=>{
    if(api.state().enabled)managedHelp=!managedHelp;
    else standaloneHelp=!standaloneHelp;
    if(!helpEnabled())guildHelp.scan(false);
    refresh();
  };
  individual.ontoggle=refresh;
  const status=document.createElement('div');
  status.setAttribute('role','log');
  status.style.cssText='max-height:250px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;color:#dbeafe;font-size:12px;line-height:1.65;user-select:text';
  const title = document.createElement('h4'), list = document.createElement('div');
  title.style.cssText = 'margin:12px 0 5px;color:#eee;font-size:12px';
  const details = document.createElement('details'), summary = document.createElement('summary');
  const data = document.createElement('pre');
  summary.textContent = '대열 내부 진단 · ON 시점';
  summary.style.cssText = 'cursor:pointer;color:#a5d9ff;padding:8px 0';
  data.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;font-size:11px;line-height:1.5;color:#e2e8f0';
  const copy=document.createElement('button'), select=document.createElement('select');
  const note=document.createElement('div'), fallback=document.createElement('textarea');
  copy.type='button';
  copy.textContent='대열 진단 요약 복사';
  copy.style.cssText='display:block!important;width:100%;margin:6px 0;background:#2563eb;color:white;padding:8px;border:0;border-radius:6px;cursor:pointer;font-weight:bold';
  copy.disabled=true;
  select.hidden=true;
  select.style.cssText='width:100%;padding:4px;color:white;background:#263445';
  select.setAttribute('aria-label','복사할 진단 구간');
  note.setAttribute('role','status');
  note.style.cssText='color:#b9cadd;font-size:11px;margin:5px 0';
  fallback.readOnly=true;
  fallback.hidden=true;
  fallback.setAttribute('aria-label','직접 복사할 대열 진단 요약');
  fallback.style.cssText='width:100%;height:90px;user-select:text';
  let parts=[], stamp;
  select.onchange=()=>{fallback.hidden=true;note.textContent='선택한 구간을 복사하세요';};
  copy.onclick=async()=>{
    showSnapshot();
    const index=select.selectedIndex, value=parts[index], captured=stamp;
    if(!value)return;
    fallback.hidden=true;
    try{
      await navigator.clipboard.writeText(value);
      if(captured===stamp)note.textContent=(index+1)+'/'+parts.length+' 복사 완료 · 채팅에 붙여넣으세요';
    }catch{
      if(captured!==stamp)return;
      fallback.value=value;
      fallback.hidden=false;
      fallback.focus();fallback.select();
      note.textContent='자동 복사 차단 · 아래 선택된 내용을 Ctrl+C로 복사하세요';
    }
  };
  details.append(summary,data);
  const character=document.createElement('details'), characterTitle=document.createElement('summary');
  characterTitle.textContent='캐릭터 상태 및 대열 진단';
  characterTitle.style.cssText='cursor:pointer;padding:10px 0;border-top:1px solid #38465b;color:#a5d9ff;text-align:left';
  const facilityCopy=document.createElement('button');
  facilityCopy.type='button';
  facilityCopy.textContent='채집시설 901 진단 복사';
  facilityCopy.style.cssText=copy.style.cssText;
  facilityCopy.onclick=async()=>{
    const value=log.summary();
    try{await navigator.clipboard.writeText(value);note.textContent='채집시설 진단 복사 완료';}
    catch{fallback.value=value;fallback.hidden=false;fallback.focus();fallback.select();}
  };
  const slotCopy=document.createElement('button');
  slotCopy.type='button';
  slotCopy.textContent='병력 슬롯 진단 복사';
  slotCopy.style.cssText=copy.style.cssText;
  slotCopy.onclick=async()=>{
    const value=facilities.state().slotReport;
    if(!value)return;
    try{await navigator.clipboard.writeText(value);note.textContent='병력 슬롯 진단 복사 완료';}
    catch{fallback.value=value;fallback.hidden=false;fallback.focus();fallback.select();}
  };
  character.append(characterTitle,facilityCopy,slotCopy,title,list,select,copy,note,fallback,details);
  const guildHelp=createGuildHelp(globalThis);
  
  const radarCopy=document.createElement('button');
  
  radarCopy.type='button';
  radarCopy.style.cssText=copy.style.cssText;
  radarCopy.textContent='레이더 진단 복사';
  radarCopy.onclick=async()=>{
    const r=radarTask.state(), value=(r.message+'\n'+radarTask.diagnostic()).slice(0,2000);
    try{await navigator.clipboard.writeText(value);radarCopy.textContent='복사 완료';}
    catch{character.open=true;fallback.value=value;fallback.hidden=false;fallback.focus();fallback.select();}
  };
  progress.append(heading,status,mapStatus,extraSettings,radarCopy,character);
  progress.ontoggle=()=>{if(progress.open){refresh();if(character.open)updateMonitor();}};
  character.ontoggle=()=>{if(character.open)updateMonitor();};
  function showSnapshot(){

    const snapshot=monitor.marchSnapshot();
    if(stamp!==snapshot?.at || !snapshot){
      stamp=snapshot?.at;
      parts=marchSummaryParts(snapshot);
      select.replaceChildren(...parts.map((_,i)=>new Option('복사 구간 '+(i+1)+' / '+parts.length,i)));
      select.hidden=parts.length<2;
      copy.disabled=!parts.length;
      fallback.hidden=true;
      note.textContent=!parts.length?'ON으로 대열을 먼저 조사하세요':parts.length>1?'구간별로 복사해서 전달하세요':'행군 ID와 프로필 정보 제외';
    }
    if (!details.open) return;
    const value = diagnosticText(snapshot);
    if(data.textContent!==value)data.textContent=value;
  }
  details.ontoggle = showSnapshot;
  let previous;
  function updateMonitor() {
    const {time,rows} = monitor.read();
    if (root.hidden || !progress.open || !character.open) return;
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
  function refresh(helpClicked=false) {
    if(!recall.state().running)world.tick();
    const s = api.state();
    paint(button,masterLabel,s.enabled);
    if(!s.enabled && rewardTask.state().enabled && rewardTask.state().idle)rewardTask.off();
    const states=controls.map(c=>c.task.state());
    const selected=states.findIndex(state=>state.enabled);
    const current=s.enabled ? controls.findIndex(c=>c.serviceName===s.active)
      : selected>=0 && (!states[selected].idle || states[selected].waiting) ? selected : -1;
    const recallState = recall.state();
      paint(recallButton, recallState.running ? '복귀 중지' : '일반 행군 전체 복귀', recallState.running);
      recallButton.disabled = arkMoving || !recallState.running && (s.enabled || states.some((v,i)=>v.enabled&&(i>=3||!v.idle||v.waiting)));
      recallStatus.hidden = !recallState.message;
      if (recallStatus.textContent !== recallState.message) recallStatus.textContent = recallState.message;
      const watching = helpEnabled();
    const helping=watching && (!s.enabled || (!s.active && helpClicked===true));
    paint(helpToggle,'길드지원',helping);
    helpToggle.setAttribute('aria-pressed',String(watching));
    if(watching && !helping)helpToggle.title='길드지원 감시 중 · 클릭하여 중지';
    const lockArk=arkMoving||arkBusy();
    for(const el of arkButtons){el.disabled=!!lockArk;el.style.opacity=lockArk?'0.5':'1';}
    button.disabled=arkMoving || recallState.running || !s.enabled && selected>=3;
    controls.forEach(({name,toggle},i)=>{
      toggle.disabled=arkMoving || recallState.running || s.enabled || (selected>=3 && selected!==i);
      paint(toggle,name,s.enabled ? current===i : states[i].enabled);
      if(!s.enabled && states[i].enabled && states[i].idle)toggle.title=name+' 대기 중 · 클릭하여 중지';
      toggle.style.opacity='1';
    });
    const mapState = states[0];
      mapStatus.hidden = s.enabled || (!mapState.enabled && (!mapState.message || mapState.message === '꺼짐'));
      const mapText = '지도 ' + (mapState.enabled ? 'ON' : 'OFF') + ' · ' + (mapState.message || '대기');
      if (mapStatus.textContent !== mapText) mapStatus.textContent = mapText;
      slotCopy.hidden=!facilities.state().slotReport;
    const radarState=radarTask.state();
    radarCopy.hidden=false;
    if(radarState.enabled)radarCopy.textContent='레이더 진단 복사';
    historyLog.add('올인원', (s.enabled?'ON':'OFF')+' · '+s.message);
    if(s.enabled&&s.active)historyLog.add('실행',s.active);
    for(const [name,result] of Object.entries(s.results||{})){
      historyLog.add(name,result.status+' · 확인 '+result.confirmed+'건 · 미확인 '+result.unconfirmed+'건');
    }
    controls.forEach(({name},i)=>{
      const v=states[i];
      if(!s.enabled)historyLog.add(name,(v.enabled?'ON':'OFF')+(v.message?' · '+v.message:'')+
        (v.count?' · 처리 '+v.count+'건':'')+(v.potions?' · 포션 '+v.potions+'개':''));
    });
    historyLog.add('길드지원',watching?guildHelp.status():'OFF');
    historyLog.add('대열 복귀',recallState.message);
    if(progress.open){
      const logText=historyLog.text();
      if(status.textContent!==logText){
        const follow=!status.textContent||status.scrollHeight-status.scrollTop-status.clientHeight<24;
        status.textContent=logText;
        if(follow)status.scrollTop=status.scrollHeight;
      }
    }
  }
  button.onclick = () => {
    if (api.state().enabled) api.stop();
    else {
      standaloneHelp=false;
      managedHelp=daily.selected('길드지원');
        world.stop('전체 자동화 시작');
        api.start(tasks.filter(t=>daily.selected(t.name)).map(t=>t.name));
    }
    refresh();
  };
  // Capture game input before the canvas can consume it.
  const remove = installUserInterruption(document.defaultView || document, {
    active: () => recall.state().running || standaloneHelp || api.state().enabled || world.enabled() ||
      controls.some(c=>c.task.state().enabled) || vein.state().enabled,
    stop: event => {
      if(button.contains(event.target) || event.target?.closest?.('#topwar-unified-control-panel-v26'))return;
        const standaloneMap = !api.state().enabled && world.enabled();
        if (standaloneMap || recall.state().running) {
          const canvas = globalThis.cc?.game?.canvas || document.querySelector?.('#GameCanvas');
          const hit = canvas ? event.target === canvas || event.composedPath?.().includes(canvas)
            : event.target?.tagName === 'CANVAS';
          if (!hit) return;
        }
      const reason = standaloneMap ? (event.type === 'wheel' ? '게임 화면 휠로 중지' : '게임 화면 클릭으로 중지') : '게임 직접 조작 · 자동화 중지';
      standaloneHelp=false;
      managedHelp=false;
      recall.stop();
        guildHelp.scan(false);
      if(radarTask.state().enabled)radarTask.off(reason);
      if(facilities.state().running)facilities.stop(reason);
      if(api.state().enabled)api.stop(reason);
      world.stop(reason); daily.stop(reason);
        for(const task of tasks.slice(0,3)){
        if(task.state().enabled)task.off(reason);
      }
      refresh();
    }
  });
  refresh();
  const id = setInterval(() => {
    if (root.isConnected) { refresh(guildHelp.scan(!recall.state().running && helpEnabled() && (api.state().enabled ? api.state().canHelp : !controls.slice(3).some(c=>c.task.state().enabled)))); if (!root.hidden && progress.open && character.open && copy.disabled) showSnapshot(); }
    else { clearInterval(id); clearInterval(watch); recall.stop(); unlearn();daily.stop('패널 종료'); remove(); radarTask.off('패널 종료'); world.stop('패널 종료'); api.stop('패널 종료'); }
  }, 500);
  return root;
}
