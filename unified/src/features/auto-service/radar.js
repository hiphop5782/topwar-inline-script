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
const words=n=>parts(n).map(c=>compact(c.string)).filter(Boolean);
const unique=list=>list.length===1?list[0]:null;
function parentOf(node,test){
  for(let n=node;n;n=n.parent)if(test(n))return n;
}
function radarEntrances(env,nodes,buttons){
  const byNode=new Map(buttons.map(x=>[x.n,x]));
  const found=new Map(), hints=[];
  const marker=/radar|leida|레이더|雷达|雷達|レーダー/i;
  const excluded=/upgrade|levelup|close|help|reward|claim|detail|guild|alliance|infoClick|skill|shop|unlock|buildingitem/i;
  for(const n of nodes){
    const components=parts(n);
    const raw=n.getComponent?.(env.cc.Button);
    const tokens=[identity(env,n),...words(n),...(raw?.clickEvents||[]).flatMap(e=>[e.handler,e.component]),
      ...components.flatMap(c=>[c.spriteFrame?.name||c.spriteFrame?._name,c._data?.icon,c.icon?.spriteFrame?.name])].filter(Boolean).join(' ');
    if(!marker.test(tokens))continue;
    hints.push(tokens.slice(0,120));
    if(excluded.test(tokens)||risky.test(tokens))continue;
    // A child sprite can identify an otherwise anonymous HUD button.
    let target=n;
    for(let depth=0;target&&depth<4;depth++,target=target.parent){
      const b=target.getComponent?.(env.cc.Button);
      const activity=parts(target).find(c=>typeof c.onBtnClick==='function'&&
        (c._data?.icon||env.cc.js?.getClassName?.(c)==='NWorldUIActBtn'));
      const touch=target.hasEventListener?.('touchend')||target._touchListener;
      if(!b&&!activity&&!touch)continue;
      const x=byNode.get(target);
      const key=[tokens,target.name,...(b?.clickEvents||[]).map(e=>e.handler),activity?._data?.icon].join(' ');
      if(excluded.test(key)||risky.test(key)||target.opacity===0||b?.interactable===false||
        b?.enabled===false||b?.enabledInHierarchy===false)break;
      const entry={n:target,kind:'입장',info:key.slice(0,120)};
      if(x&&/click|open|show|enter|radar|leida|jump|touch/i.test(x.handler)){
        found.set(target,{...x,...entry});
      }else if(activity && !b?.clickEvents?.length){
        found.set(target,{...entry,activate:()=>activity.onBtnClick()});
      }else if(!b?.clickEvents?.length && (touch||b) && env.TOPWAR?.clickCanvasRatio){
        found.set(target,{...entry,activate:()=>tapRadar(env,target)});
      }
      break;
    }
  }
  return {entries:[...found.values()],hints};
}
function tapRadar(env,n){
  const box=n.getBoundingBoxToWorld?.(),size=env.cc.view?.getVisibleSize?.();
  const origin=env.cc.view?.getVisibleOrigin?.()||{x:0,y:0};
  if(!n.activeInHierarchy||!box||!size||!(box.width>0&&box.height>0)||
      box.width>size.width*.35||box.height>size.height*.35)throw Error('레이더 아이콘 범위 미확인');
  const x=(box.x+box.width/2-origin.x)/size.width,y=1-(box.y+box.height/2-origin.y)/size.height;
  if(!(x>0&&x<1&&y>0&&y<1))throw Error('레이더 아이콘 화면 밖');
  const canvas=env.document?.querySelector?.('canvas'), rect=canvas?.getBoundingClientRect?.();
  const top=rect&&env.document.elementFromPoint?.(rect.left+rect.width*x,rect.top+rect.height*y);
  if(top&&top!==canvas)throw Error('레이더 아이콘이 다른 창에 가려짐');
  if(!env.TOPWAR.clickCanvasRatio(x,y))throw Error('레이더 아이콘 클릭 미확인');
}
export function inspectRadar(env){
  const nodes=sceneNodes(env);
  const textNodes=nodes.filter(n=>words(n).length);
  const label=re=>textNodes.find(n=>words(n).some(s=>re.test(s)));
  const energyNode=nodes.find(n=>n.getComponent?.('BuyEnergyPanel')?.ItemList);
  const energy=energyNode?.getComponent('BuyEnergyPanel');
  const dialogs=nodes.filter(n=>parts(n).some(c=>c.ownerDialogFrame) ||
    /^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name));
  const title=label(/^(레이더|레이더미션|레이더임무|radar|radarmissions)$/i);
  const named=n=>/radar|leida/i.test(identity(env,n)) && /panel|view|window|prefab|layer/i.test(identity(env,n)) && !/item|button|btn|cell/i.test(n.name);
  const root=nodes.find(n=>/^RadarMainPrefab/i.test(n.name)) || parentOf(title,n=>named(n)||dialogs.includes(n)) || nodes.find(named) ||
    (title && parentOf(title,n=>n.children?.length>1 && sceneNodes(env,n).some(c=>words(c).includes('신호증강'))));
  const scope=root?sceneNodes(env,root):nodes;
  const buttons=scope.map(n=>visibleButton(env,n)).filter(Boolean);
  const entrance=root?{entries:[],hints:[]}:radarEntrances(env,nodes,buttons);
  const hints=buttons.filter(x=>root||radar.test(x.key)||/mission|task|leida/i.test(x.key));
  const diagnostic=[...entrance.hints,...dialogs.map(n=>identity(env,n)),root&&identity(env,root),
    ...(hints.length?hints:buttons.slice(0,30)).map(x=>hints.length?x.info:x.n.name+'/'+x.handler),
    ...scope.flatMap(words).filter(t=>/임무|신호증강|일괄|레이더|체력|무료/.test(t))].filter(Boolean).join('\n').slice(0,1800);
  const notice=label(/클릭하여계속진행|터치하여계속진행/);
  // The game opens RewardOutPanel before rendering the continue prompt.
  const rewardPanel=nodes.find(n=>/^rewardOutPanel$/i.test(n.name)||parts(n).some(c=>env.cc.js?.getClassName?.(c)==='RewardOutPanel'));
  const popup=rewardPanel || (notice && label(/축하드립니다/) &&
    parentOf(notice,n=>dialogs.includes(n)||/reward|getitem|congratulat/i.test(identity(env,n))));
  const reward=!!(rewardPanel || (notice && label(/축하드립니다/)));
  const blocked=dialogs.some(n=>n!==root&&n!==popup&&n!==energyNode);
  const actions=entrance.entries;
  for(const x of root?buttons:[]){
    if(/buy|purchase|attack|dispatch|march|battle|speedup|광고|구매|출정|출격|즉시|유료/i.test(x.key))continue;
    const text=x.labels.join('');
    if(text==='일괄수령'||(!text&&x.handler==='onClickGetAllReward'&&x.n.name==='btnreward'))actions.push({...x,kind:'일괄 수령'});
    if(text==='일괄지원')actions.push({...x,kind:'일괄 지원'});
    if(/^(신호증강무료|무료신호증강)$/.test(text) && !/paid|pay|watchad|advert/i.test(x.handler))
      actions.push({...x,kind:'무료 신호 증강'});
  }
  const labels=scope.flatMap(words);
  const cost=Number(labels.join('').match(/체력(\d+)소모/)?.[1]);
  const empty=labels.some(t=>/^임무0개완료가능/.test(t));
  const claimCount=labels.join('').match(/임무보상(\d+)개수령가능/)?.[1];
  return {root,claimCount,energy,energyPrompt:!!label(/^체력회복$/),blocked,reward,notice,popup,diagnostic,actions,cost,empty};
}

// Follow the existing BuyEnergyPanel protocol, restricted to owned small potions.
async function recover(p,guard,wait,state,cost){
  const id=c=>Number(c?.ItemId??c?._ItemId);
  const item=()=>p.ItemList.find(c=>id(c)===600001);
  const count=c=>Number(c?.PropItem?._itemCount);
  const owned=c=>id(c)===600001&&c.node?.activeInHierarchy!==false&&c.getShopItemType?.()===0&&count(c)>0;
  const energy=()=>String(p.LabEnergy?.string||'').replace(/,/g,'').match(/(\d+)\s*\/\s*(\d+)/);
  for(let i=0;i<20 && p._energyUpdate===false;i++)await wait(150);
  guard();
  p.SecondUpdate?.();
  const before=energy(),c=item(),qty=count(c);
  if(!before||p._energyUpdate===false||p._useItemLock||!owned(c)||!Number.isInteger(qty)||
     +before[1]>=+before[2]||+before[1]>=cost||typeof p.OnCloseClick!=='function'||
     typeof p.OnUserItemClick!=='function'||typeof p.UseItem!=='function')
    throw Error('체력 또는 보유 소형 포션 확인 필요');
  p.OnUserItemClick(600001);
  guard();
  const selected=p.ItemList[p.CurrItemIndex];
  if(!owned(selected)||count(selected)!==qty||p.BtnUse?.active!==true||p._useItemLock)
    throw Error('체력 포션(소) 선택 미확인');
  p.UseItem();
  state.potions++;
  for(let i=0;i<50;i++){
    await wait(160);
    p.SecondUpdate?.();
    const after=energy();
    if(after&&+after[1]>+before[1]&&count(item())===qty-1){
      guard();
      p.OnCloseClick();
      return;
    }
  }
  throw Error('포션 수량 감소·체력 증가 미확인 · 추가 사용 중지');
}

export function createRadarTask(env,busy,pause=ms=>new Promise(r=>setTimeout(r,ms))){
  let generation=0;
  const state={enabled:false,message:'대기',count:0,potions:0,unconfirmed:0,diagnostic:''};
  function off(reason='중지'){
    generation++;
    state.enabled=false;
    state.message=reason;
  }
  async function on(){
    if(state.enabled)return;
    const id=++generation;
    Object.assign(state,{enabled:true,count:0,potions:0,unconfirmed:0,message:'버튼 확인 중',diagnostic:''});
    const guard=()=>{
      if(id!==generation)throw Error('중지');
      if(busy())throw Error('다른 자동화 실행 중');
    };
    async function wait(ms){await pause(ms);guard();}
    function read(){
      guard();
      const view=inspectRadar(env);
      if(view.diagnostic)state.diagnostic=view.diagnostic;
      if(view.blocked)throw Error('다른 창 열림 · 중지');
      return view;
    }
    function press(action){
      guard();
      if(action.activate)return action.activate();
      env.cc.Component.EventHandler.emitEvents(action.b.clickEvents,{target:action.n,currentTarget:action.n});
    }
    async function dismiss(view){
      state.message='보상 창 닫기 확인 중';
      for(let i=0;!view.notice&&i<10;i++){
        await wait(200);
        view=read();
        if(!view.reward)return;
      }
      const popup=view.popup;
      const close=popup && popup!==view.root && parts(popup).find(c=>
        (c.ownerDialogFrame||env.cc.js?.getClassName?.(c)==='RewardOutPanel')&&typeof c.close==='function');
      const button=parentOf(view.notice,n=>n!==view.root && visibleButton(env,n)?.labels.some(t=>/계속진행/.test(t)));
      const tapPrompt=()=>{
        const box=view.notice?.getBoundingBoxToWorld?.(),size=env.cc.view?.getVisibleSize?.();
        const origin=env.cc.view?.getVisibleOrigin?.()||{x:0,y:0};
        if(!box||!size||!view.notice.activeInHierarchy)return false;
        const x=(box.x+box.width/2-origin.x)/size.width;
        const y=1-(box.y+box.height/2-origin.y)/size.height;
        guard();
        return x>0&&x<1&&y>0&&y<1&&env.TOPWAR?.clickCanvasRatio?.(x,y);
      };
      if(close)close.close();
      else if(button&&/close|continue|confirm|mask|okclick/i.test(visibleButton(env,button).handler))
        press(visibleButton(env,button));
      else if(!tapPrompt()){
        if(!popup||popup===view.root||!env.TOPWAR_NAV?.closeSalePanelByName||
          !/reward|getitem|congratulat/i.test(popup.name))throw Error('보상 창 닫기 미확인');
        await env.TOPWAR_NAV.closeSalePanelByName(popup.name,{timeout:2500});
      }
      for(let i=0;i<15;i++){
        await wait(200);
        view=read();
        if(!view.reward)return;
        if(i===6&&popup&&view.popup===popup)tapPrompt();
      }
      throw Error('보상 창 종료 미확인');
    }
    try{
      let view=read(),boosted=false;
      if(view.reward&&!view.root)throw Error('기존 보상 창 확인 필요');
      if(!view.root&&!view.actions.length&&!view.energy&&!view.energyPrompt&&env.TOPWAR_NAV?.detect?.()?.state!=='WORLD'){
        state.message='월드 이동 중';
        const result=await env.TOPWAR_NAV?.goto?.('WORLD',{timeout:15000});
        guard();
        if(!result?.ok)throw Error('월드 이동 미확인');
        await wait(500);
        view=read();
      }
      if(view.energy||view.energyPrompt)throw Error('기존 체력 회복 창 닫기 필요');
      if(!view.root){
        for(let i=0;!view.actions.length&&!view.root&&i<8;i++){
          await wait(200);
          view=read();
        }
      }
      if(!view.root){
        const entry=unique(view.actions);
        if(!entry)throw Error('레이더 입구 '+view.actions.length+'개 · 직접 열고 다시 실행');
        press(entry);
        for(let i=0;i<24;i++){await wait(200);if(read().root)break;}
      }
      for(let step=0;step<40;step++){
        await wait(550);
        view=read();
        if(view.reward){await dismiss(view);continue;}
        if(!view.root)throw Error('레이더 화면 미확인');
        if(view.energy||view.energyPrompt)throw Error('체력 회복 창 확인 필요');
        const kinds=['일괄 수령',...(!view.empty?['일괄 지원']:[]),...(!boosted?['무료 신호 증강']:[])];
        const kind=kinds.find(k=>view.actions.some(x=>x.kind===k));
        if(!kind){
          if(!view.actions.length && !view.empty && !state.count)
            return off('일괄 버튼 미확인 · 진단 확인 필요');
          return off('일괄 처리 대상 없음 · 노란 미션은 직접 진행');
        }
        const action=unique(view.actions.filter(x=>x.kind===kind));
        if(!action)throw Error(kind+' 버튼 중복');
        if(kind==='무료 신호 증강')boosted=true;
        state.message=kind+' 확인 중';
        press(action);
        let confirmed=false;
        for(let i=0;i<24;i++){
          await wait(250);
          const next=read();
          if(next.energy||next.energyPrompt){
            if(kind!=='일괄 지원'||!next.energy||!next.root||next.root!==view.root)
              throw Error('체력 회복 창 연결 미확인');
            if(state.potions>=3)throw Error('소형 포션 3개 사용 · 체력 부족');
            state.message='체력 포션(소) 사용 확인 중';
            await recover(next.energy,guard,wait,state,view.cost);
            for(let j=0;j<15;j++){await wait(200);if(!read().energy)break;}
            confirmed=true;
            break;
          }
          if(next.reward){
            await dismiss(next);
            if(kind==='일괄 수령'){
              // The old claim button can persist under the reward animation.
              let updated=false;
              for(let j=0;j<15;j++){
                await wait(200);
                const after=read();
                if(after.reward)continue;
                if(after.root&&(!after.actions.some(x=>x.kind===kind)||
                   (after.claimCount && after.claimCount!==view.claimCount))){
                  updated=true;
                  if(after.actions.some(x=>x.kind==='일괄 지원'))break;
                }
              }
              if(!updated)throw Error('보상 창 닫힘 · 일괄 버튼 갱신 미확인');
              state.count++;confirmed=true;break;
            }
            continue;
          }
          if(!next.root || next.root!==view.root)continue;
          const changed=kind==='일괄 지원'?next.actions.some(x=>x.kind==='일괄 수령'):
            !next.actions.some(x=>x.kind===kind);
          if(changed){
            await wait(350);
            const stable=read();
            if(stable.reward)await dismiss(stable);
            else if(!stable.root||stable.actions.some(x=>x.kind===kind))continue;
            state.count++;confirmed=true;break;
          }
        }
        if(!confirmed){state.unconfirmed++;throw Error(kind+' 결과 미확인 · 반복 중지');}
      }
      off('점검 한도 도달');
    }catch(e){if(id===generation)off(e.message);}
  }
  return {name:'레이더',on,off,state:()=>({...state})};
}
