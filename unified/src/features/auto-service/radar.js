import {sceneNodes} from '../gather-facility/runtime.js';

const radar=/radar|레이더|雷达|雷達|レーダー/i;
const risky=/instant|quickfinish|autoFinish|energy|stamina|currency|price|pay|consume|advert|watchad|buy|purchase|shop|paid|gem|diamond|spend|refresh|reset|speedup|attack|march|dispatch|battle|fight|cost|vip|광고|다이아|보석|구매|즉시|가속|소모|출정|출격|공격|체력|갱신|유료/i;
const compact=s=>String(s||'').replace(/<[^>]+>|\s/g,'');
const parts=n=>n?._components||[];
function identity(env,n){
  return [n.name,...parts(n).map(c=>env.cc.js?.getClassName?.(c))].filter(Boolean).join(' ');
}
function visibleButton(env,n){
  const b=n.getComponent?.(env.cc.Button);
  if(!b || b.enabled===false || b.enabledInHierarchy===false || b.interactable===false)return null;
  const events=b.clickEvents?.filter(e=>e.handler!=='playSound');
  if(events?.length!==1 || !events[0].handler)return null;
  const handler=events[0].handler;
  const children=sceneNodes(env,n);
  const labels=children.flatMap(parts).map(c=>compact(c.string)).filter(Boolean);
  const icons=children.flatMap(parts).map(c=>c.spriteFrame?.name).filter(Boolean);
  const key=[n.name,handler,...labels,...icons].join(' ');
  const info=n.name+'/'+handler+' '+labels.join(' ').slice(0,50);
  return {n,b,handler,labels,key,info};
}
export function inspectRadar(env){
  const nodes=sceneNodes(env);
  const roots=nodes.filter(n=>{
    const name=identity(env,n);
    return radar.test(name) && /panel|popup|dialog|view|window|prefab|layer/i.test(name) &&
      !/btn|button|item|cell|icon/i.test(name);
  });
  const title=nodes.find(n=>parts(n).some(c=>/^(레이더|레이더미션|레이더임무|radar|radarmissions)$/i.test(compact(c.string))));
  if(!roots.length && title){
    for(let n=title.parent;n;n=n.parent){
      if(parts(n).some(c=>c.ownerDialogFrame)){roots.push(n);break;}
    }
  }
  const modal=nodes.filter(n=>parts(n).some(c=>c.ownerDialogFrame) || /^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name));
  const root=roots.find(n=>/detail|info|popup|dialog/i.test(identity(env,n)))||roots[0];
  const scope=root?sceneNodes(env,root):nodes;
  const buttons=scope.map(n=>visibleButton(env,n)).filter(Boolean);
  const hints=buttons.filter(x=>root||radar.test(x.key)||/mission|task|leida/i.test(x.key));
  if(!hints.length)hints.push(...buttons.slice(0,30).map(x=>({info:x.n.name+'/'+x.handler})));
  const diagnostic=[...roots.map(n=>identity(env,n)),...modal.map(n=>identity(env,n)),
    ...hints.map(x=>x.info),...scope.filter(n=>/radar|mission|task/i.test(n.name)).map(n=>identity(env,n))].join('\n').slice(0,1800);
  const blocked=modal.some(n=>!roots.includes(n)) ||
    (root && roots.some(n=>n!==root && !scope.includes(n) && !sceneNodes(env,n).includes(root)));
  const actions=[];
  for(const x of buttons){
    if(risky.test(x.key)||x.labels.some(s=>/^[0-9,]+$/.test(s)))continue;
    if(!root){
      if(radar.test(x.key)&&/click|open|show|enter|radar/i.test(x.handler)&&!/upgrade|level|close|help|reward|claim|detail/i.test(x.key))
        actions.push({...x,kind:'입장'});
      continue;
    }
    if(x.labels.some(s=>/^(일괄수령|모두수령|수령|보상수령|받기|모두받기|claim|claimall|领取|一键领取)$/i.test(s))||
       /(?:claim|receive)(?:all|reward)|getreward/i.test(x.handler))
      actions.push({...x,kind:'수령'});
    else if(x.labels.some(s=>/^(완료|미션완료|임무완료|complete|完成)$/i.test(s)) && /finish|complete|submit/i.test(x.handler))
      actions.push({...x,kind:'완료'});
    else if(/(?:mission|task|radar).*(?:item|point|detail)|(?:point|item).*radar/i.test(x.key) &&
        /click|detail|select/i.test(x.handler))actions.push({...x,kind:'상세'});
  }
  return {root,blocked,diagnostic,actions};
}

export function createRadarTask(env,busy,pause=ms=>new Promise(r=>setTimeout(r,ms))){
  let generation=0;
  const state={enabled:false,message:'대기',count:0,unconfirmed:0,diagnostic:''};
  function off(reason='중지'){
    generation++;
    state.enabled=false;
    state.message=reason;
  }
  async function on(){
    if(state.enabled)return;
    const id=++generation;
    Object.assign(state,{enabled:true,count:0,unconfirmed:0,message:'버튼 확인 중',diagnostic:''});
    const guard=()=>{
      if(id!==generation)throw Error('중지');
      if(busy())throw Error('다른 자동화 실행 중');
    };
    function read(){
      guard();
      const view=inspectRadar(env);
      if(view.diagnostic)state.diagnostic=view.diagnostic;
      else if(!state.diagnostic)state.diagnostic='화면 '+(env.TOPWAR_NAV?.detect?.()?.state||'미확인')+' · 버튼 정보 없음';
      if(view.blocked)throw Error('다른 창 열림 · 중지');
      return view;
    }
    const seen=new Set();
    try{
      let view=read();
      if(!view.root && !view.actions.length && env.TOPWAR_NAV?.detect?.()?.state!=='WORLD'){
        state.message='월드 이동 중';
        const result=await env.TOPWAR_NAV?.goto?.('WORLD',{timeout:15000});
        guard();
        if(!result?.ok)throw Error('월드 이동 미확인');
        await pause(500);
        view=read();
      }
      for(let step=0;step<40;step++){
        guard();
        if(!view.root && (step || view.actions.length!==1))
          throw Error(step?'레이더 화면 닫힘':'레이더 입구 '+view.actions.length+'개 · 직접 열고 다시 실행');
        const action=['입장','수령','완료','상세'].map(kind=>view.actions.find(x=>x.kind===kind&&
          (kind!=='상세'||!seen.has(x.n)))).find(Boolean);
        if(!action)return off(state.count?'추가 처리 대상 미확인':'자동 처리 가능한 미션 미확인');
        if(action.kind==='상세')seen.add(action.n);
        const receipt=['수령','완료'].includes(action.kind);
        state.message=action.kind+' 확인 중';
        guard();
        env.cc.Component.EventHandler.emitEvents(action.b.clickEvents,{target:action.n,currentTarget:action.n});
        let changed=false;
        for(let i=0;i<16;i++){
          await pause(i===0?450:200);
          const next=read();
          if(!next.root)continue;
          if(action.kind==='입장' || (action.kind==='상세'?
            next.root!==view.root || next.actions.some(x=>x.kind==='수령'||x.kind==='완료'):
            !next.actions.some(x=>x.n===action.n&&x.kind===action.kind))){
            await pause(300);
            const stable=read();
            if(!stable.root || (receipt&&stable.actions.some(x=>x.n===action.n&&x.kind===action.kind)))continue;
            view=stable;
            changed=true;
            break;
          }
        }
        if(!changed){
          if(receipt)state.unconfirmed++;
          throw Error(action.kind+' 결과 미확인 · 반복 중지');
        }
        if(receipt)state.count++;
      }
      off('점검 한도 도달');
    }catch(e){if(id===generation)off(e.message);}
  }
  return {name:'레이더',on,off,state:()=>({...state})};
}
