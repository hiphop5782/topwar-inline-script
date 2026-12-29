import {sceneNodes} from '../gather-facility/runtime.js';
import {readClaims} from './events.js';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const labels=n=>sceneNodes({},n).flatMap(x=>(x._components||[]).map(c=>c.string).filter(v=>typeof v==='string'));
const unique=list=>list.length===1?list[0]:null;

async function move(env,state,signal){
  signal.throwIfAborted();
  const nav=env.TOPWAR_NAV;
  if(nav.detect?.()?.state!==state){
    const result=await nav.goto(state,{timeout:15000});
    signal.throwIfAborted();
    if(!result?.ok)throw Error(state+' 이동 실패');
  }
}

async function close(env,node,signal){
  signal.throwIfAborted();
  const live=()=>sceneNodes(env).filter(n=>n.name===node.name);
  if(!live().includes(node))return;
  if(unique(live())!==node)throw Error('창 식별 실패');
  await env.TOPWAR_NAV.closeSalePanelByName(node.name,{timeout:3000});
  if(live().includes(node))throw Error(node.name+' 닫기 실패');
}

export async function mothership(env,signal,pause=sleep){
  await move(env,'BASE',signal);
  const find=()=>unique(sceneNodes(env).filter(n=>n.name==='MechaMainPanel'));
  if(find())throw Error('기존 메카 창 열림');
  const opened=await env.TOPWAR_NAV.inspectBuildingFeature('mecha');
  signal.throwIfAborted();
  const panel=find();
  if(!panel)return opened?.reason||'메카 모함 화면 미확인';
  const main=panel.getComponent('MechaMainPanel'), initial=main?._curSelectMecha;
  try{
    if(initial==null||!main.cellSelectCall)return '메카 선택 상태 미확인';
    main.cellSelectCall(1008);
    await pause(350);
    signal.throwIfAborted();
    const r=env.TOPWAR_HT_CHIP_COLLECTION.readMothership(main);
    return r.ok?'부품 '+r.currentParts+'/'+r.totalParts+' · 해제 '+r.unlockedStage+'/'+r.totalStages:r.reason;
  }finally{
    if(!signal.aborted && find()===panel){
      try{
        if(initial!=null && main.cellSelectCall && main._curSelectMecha!==initial){
          main.cellSelectCall(initial);
          await pause(250);
        }
      }finally{await close(env,panel,signal);}
    }
  }
}

export async function shop(env,signal,report,pause=sleep){
  await move(env,'BASE',signal);
  const cc=env.cc;
  const panels=()=>sceneNodes(env).filter(n=>/^(?:Mall|Store|Shop|ShopMain|MallMain|StoreMain|MainShop|MainMall|MainStore)(?:Panel|View|UI)$/i.test(n.name)&&/shop|mall|store/i.test(n.name));
  if(panels().length)throw Error('기존 상점 창 열림');
  const allowedShop=sceneNodes(env).filter(n=>{
    const control=n.getComponent?.(cc.Button);
    if(!control?.clickEvents?.length||control.interactable===false||control.enabled===false||control.enabledInHierarchy===false)return false;
    return !/guild|alliance|buy|pay|charge|gift|purchase|vip|quest/i.test([n.name,...control.clickEvents.map(e=>e.handler)].join(' '));
  });
  const shopIds=allowedShop.filter(n=>/^(?:btn|icon)?(?:shop|store|mall)(?:btn|icon)?$/i.test(n.name));
  const entry=unique(shopIds.length?shopIds:allowedShop.filter(n=>labels(n).some(v=>/^상점$/.test(v.trim()))));
  if(!entry)return '상점 입구 미확인';
  const b=entry.getComponent(cc.Button);
  signal.throwIfAborted();
  cc.Component.EventHandler.emitEvents(b.clickEvents,b);
  for(let i=0;i<30&&!panels().length;i++){await pause(150);signal.throwIfAborted();}
  const root=unique(panels());
  if(!root)throw Error('상점 화면 미확인');
  try{
    await pause(450);
    signal.throwIfAborted();
    const groups=new Map();
    for(const n of sceneNodes(env,root).reverse()){
      const t=n.getComponent?.(cc.Toggle);
      if(!t||t.interactable===false||t.enabled===false||!/tab|toggle|category|menu/i.test(n.name+' '+n.parent?.name))continue;
      const group=t.toggleGroup||n.parent;
      if(!groups.has(group))groups.set(group,[]);
      groups.get(group).push(t);
    }
    const tabs=unique([...groups.values()].filter(g=>g.length>1&&g.some(t=>t.isChecked)));
    if(!tabs)return '탭 미확인 · 현재 화면 수령 버튼 '+readClaims(env,root).length+'개';
    const excluded=new Set(tabs.flatMap(t=>sceneNodes(env,t.node)));
    const results=[];
    for(const [i,t] of tabs.entries()){
      signal.throwIfAborted();
      if(unique(panels())!==root||!sceneNodes(env,root).includes(t.node))throw Error('상점 화면 변경');
      const name=labels(t.node).find(v=>v.trim()&&v.length<30)||'탭 '+(i+1);
      report(name+' 확인 중');
      if(!t.isChecked){if(t.check)t.check();else t.isChecked=true;}
      await pause(650);
      signal.throwIfAborted();
      if(unique(panels())!==root)throw Error('상점 화면 변경');
      const items=t.isChecked?readClaims(env,root,excluded):null;
      results.push(name+' '+(!items?'탭 미확인':items.length?items.length+'건 '+items.join(', '):'수령 버튼 없음'));
    }
    return results.join(' · ');
  }finally{if(!signal.aborted)await close(env,root,signal);}
}

export function checkTask(name,run){
  let controller, state={enabled:false,count:0,unconfirmed:0,message:'대기'};
  return {name,inspection:true,state:()=>({...state}),off(){controller?.abort();state.enabled=false;},
    on(){
      controller=new AbortController();
      const {signal}=controller;
      state={...state,enabled:true,idle:false,message:'확인 중'};
      const report=text=>{if(!signal.aborted)state.message=text;};
      Promise.resolve().then(()=>{signal.throwIfAborted();return run(signal,report);}).then(text=>{
        if(signal.aborted)return;
        report(text);state.idle=true;
      }).catch(e=>{if(!signal.aborted){report(e.message);state.enabled=false;}});
    }};
}

export async function gathering(env,monitor,signal,pause=sleep){
  await move(env,'WORLD',signal);
  for(let i=0;i<10;i++){
    signal.throwIfAborted();
    const march=monitor.read(true).rows.get('부대 현황');
    if(march?.startsWith('출정')&&!march.includes('마지막 확인')){
      const lines=march.split('\n');
      const active=lines.slice(1).filter(v=>/채집|gather/i.test(v));
      return lines[0]+' · 채집 '+active.length+'개 확인 · '+lines.slice(1).join(' · ');
    }
    await pause(300);
  }
  return '현재 채집 대열 미확인';
}
