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
  const seen=new Set();
  for(let n=node;n&&!seen.has(n);n=n.parent){seen.add(n);if(test(n))return n;}
}
function radarEntrances(env,nodes,buttons){
  const exact=buttons.filter(x=>x.n.name==='btnradar'&&x.handler==='onClick'&&x.n.opacity!==0);
  if(exact.length)return {entries:exact.map(x=>({...x,kind:'입장'})),hints:exact.map(x=>x.info)};
  const byNode=new Map(buttons.map(x=>[x.n,x]));
  const found=new Map(), hints=[];
  const marker=/radar|leida|레이더|雷达|雷達|レーダー/i;
  const excluded=/radarCell|NRadarUIMyMarchCellComponent|WorldRadarNode|radar_ring_task|icon_radar_march|bg_radar_worldmap|upgrade|levelup|close|help|reward|claim|detail|guild|alliance|infoClick|skill|shop|unlock|buildingitem/i;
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
function radarScreenNodes(env){
  const nodes=sceneNodes(env);
  const bosses=nodes.filter(n=>/PrefabBossRadar|WorldRadarEnemyNode|NRadarUIMyMarchCellComponent|WorldRadarNode|^radarCell\b/i.test(identity(env,n)));
  if(!bosses.length)return nodes;
  const excluded=new Set(bosses.flatMap(n=>sceneNodes(env,n)));
  return nodes.filter(n=>!excluded.has(n));
}

async function waitRadarContents(view,read,wait,state){
  let last='';
  for(let i=0;i<=40;i++){
    if(view.reward||view.energy||view.energyPrompt||view.supporting)return view;
    if(view.root){
      const key=[view.seconds!==null,view.empty,view.items.map(x=>x.id).join(','),
        view.actions.map(x=>x.kind).join(',')].join('/');
      if((view.items.length||view.actions.length||view.seconds!==null||view.empty)&&last===key)return view;
      last=key;
    }else last='';
    if(i===40)break;
    state.message='레이더 임무 목록 불러오는 중';
    await wait(250);
    view=read();
  }
  return view;
}

function radarMissionInfo(env,root,buttons,labels) {
  const clock=labels.join('').match(/(?:신규임무|5성임무시작까지)[:：]?(\d{1,3}):([0-5]\d):([0-5]\d)/);
  const seconds=clock ? +clock[1]*3600 + +clock[2]*60 + +clock[3] : null;
  const items=[];
  if(root) for(const x of buttons){
    if(x.handler!=='itemClick'||!/^\d+$/.test(x.n.name))continue;
    const hints=new Set();
    let dot=false;
    for(const n of sceneNodes(env,x.n)){
      const tint=n.color;
      if(n===x.n && tint && tint.r>=235 && tint.g>=175 && tint.b<=60)hints.add('color=yellow');
      for(const c of parts(n)){
        const sprite=c.spriteFrame?.name||c.spriteFrame?._name;
        if(sprite)hints.add(sprite);
        if(sprite==='img_hongdian_firstChargeBenefitPanelNew'&&c.enabled!==false&&c.enabledInHierarchy!==false&&
          n.active!==false&&n.opacity!==0&&!parentOf(n,p=>p!==x.n&&p.name==='RadarPlayerItem'))dot=true;
        for(const d of [c,c._data,c.data,c._cfg,c.cfg,c._config]){
          if(!d)continue;
          for(const k of ['quality','color','rarity','grade','taskType','missionType','state']){
            const v=d[k];
            if(typeof v==='number'||typeof v==='string')hints.add(k+'='+String(v).slice(0,32));
          }
        }
      }
    }
    const evidence=[...hints].join(' ');
    const red=!!(x.n.color?.r>=220&&x.n.color.g<105&&x.n.color.b<105)||[...hints].some(h=>/^(?:(?:color|quality|rarity)=|radar_)(?:red|#?ff0000)$/i.test(h));
    const ring=unique([...hints].filter(h=>/^radar_ring_task_[123]_old$/.test(h)));
    const yellow=/yellow|노란|노랑|黄色|黃色|(?:color|quality|rarity)=#?ff(?:d700|ff00)\b/i.test(evidence)
      && !/purple|blue|green|red[_-]?dot|회색|보라/i.test(evidence);
    const candidate=hints.has('radarevent_monster_old')||[...hints].some(h=>/^radar_ring_task_\d+_old$/.test(h))||/radar.*(?:rescue|save|stronghold|fort)/i.test(evidence);
    const completed=hints.has('state=4')&&![...hints].some(v=>v.startsWith('state=')&&v!=='state=4');
    items.push({...x,dot,completed,claimable:dot&&completed,red,ring,candidate,yellow:!red&&(yellow||!!ring),id:x.n.name,summary:x.n.name+' dot='+(dot?1:0)+' '+(yellow?'노란색 ':'')+evidence.slice(0,155)});
  }
  return {seconds,items,clockName:clock?.[0].startsWith('5성')?'5성 임무 시작':'신규 임무'};
}

function radarStoryAction(env,dialog){
  if(!dialog || !/^RadarTaskPrefab(?:New)?\d*$/.test(dialog.name))return null;
  const list=sceneNodes(env,dialog), labels=list.flatMap(words);
  const title=unique(['구조임무','암흑군단잔재','암흑군단보루'].filter(t=>labels.includes(t)));
  if(!title||labels.some(t=>/^(잠김|미개방|해금필요|구조중|출정중)$/.test(t)))return null;
  const actions=list.map(n=>visibleButton(env,n)).filter(x=>x && (x.handler==='taskClick'||(/^(구조|보상수령|수령|완료)$/.test(x.labels.join(''))&&/rescue|save|complete|claim|reward/i.test(x.handler))) &&
    !/buy|purchase|pay|advert|speedup|gem|diamond|구매|광고|즉시|가속/i.test(x.key));
  const action=unique(actions.filter(x=>/^(이동|완료|수령|임무완료|보상수령)$/.test(x.labels.join('')) ||
    (title==='구조임무'&&x.labels.join('')==='구조')));
  return action && {...action,title,running:labels.includes('진행중')&&!/완료|수령/.test(action.labels.join(''))};
}

function remnantAttack(env,all,before,state){
  const owners=all.filter(n=>n.name==='NWorldMapEnemy'||parts(n).some(c=>env.cc.js?.getClassName?.(c)==='NWorldMapEnemy'));
  const owner=unique(owners);
  if(!owner)return null;
  const scope=sceneNodes(env,owner);
  if(scope.flatMap(words).some(t=>/암흑군단보루|구조임무|암흑오딘/.test(t)))return null;
  const matches=scope.filter(n=>!before.has(owner)||!before.has(n)).map(n=>visibleButton(env,n)).filter(x=>{
    if(!x||/rally|assembly|assemble|alliance|purchase|buy|집결|集结/i.test(x.key))return false;
    const event=x.b.clickEvents.find(e=>e.handler===x.handler);
    const arg=String(event?.customEventData??'');
    if(arg!==''&&arg!=='0')return false;
    const normal=x.handler==='onAttackNormalMonster'&&x.n.name==='attackBtn';
    if(!normal&&x.handler!=='onBtnClickAtack')return false;
    const label=x.labels.join('');
    if(/\d/.test(label)&&!/^(?:\D*[-−]?10\D*)$/.test(label))return false;
    return normal||arg==='0'||/^(?:-?10)?(?:일반)?공격(?:-?10)?$/.test(label);
  });
  state.diagnostic='잔재 일반 공격 후보 '+matches.length+'개\n'+radarStorySnapshot(env,'암흑군단잔재',owner);
  const target=unique(matches);
  return target&&{...target,owner};
}

function slowestRadarGather(marches,now){
  if(!marches||marches.ids.size!==marches.max||!marches.max)return null;
  let best=null;
  for(const [id,m] of marches.ids){
    const cell=marches.cells.get(id);
    if(!m||!cell||String(cell._marchId)!==id)return null;
    if([cell,m].some(v=>v.isEventMarch||v.isActivityMarch||v.isSpecialMarch)||+m.autoHunt===1)continue;
    if(+m.marchType!==26||+m.marchState!==5||!(m.gatherStartTime>0&&m.gatherStartTime<=now&&m.returnStartTime>now))continue;
    const speed=Number(m.gatherSpeed);
    if(!Number.isFinite(speed)||speed<=0)return null;
    if(!best||speed<best.speed)best={id,cell,speed};
  }
  return best;
}

function radarMarchList(env){
  const ui=unique(sceneNodes(env).flatMap(parts).filter(c=>c?.myMarchLabel && Array.isArray(c.cells)&&
    env.cc.js?.getClassName?.(c)==='NWorldMapUIMyMarchComponent'));
  const m=String(ui?.myMarchLabel?.string||'').replace(/<[^>]*>/g,'').match(/(\d+)\s*\/\s*(\d+)/);
  if(!m || !+m[2])return null;
  const ids=new Map(),cells=new Map();
  for(const c of ui.cells){
    if(!c?.node?.activeInHierarchy||!c._marchId)continue;
    let info;
    try{info=c.getMarchInfo?.(c._marchId);}catch{}
    if(String(c._marchId)==='0'||/event|activity|special|radarCell/i.test(c.node.name+' '+env.cc.js?.getClassName?.(c)))continue;
    cells.set(String(c._marchId),c);
    ids.set(String(c._marchId),info);
  }
  return ids.size===+m[1]?{ids,cells,max:+m[2]}:null;
}

function radarStorySnapshot(env,title,focus){
  const nodes=focus?sceneNodes(env,focus):sceneNodes(env);
  const buttons=nodes.map(n=>visibleButton(env,n)).filter(Boolean).map(x=>{
    const data=x.b.clickEvents.find(e=>e.handler===x.handler)?.customEventData;
    return x.info+(data!=null?' ['+data+']':'');
  });
  const names=nodes.filter(n=>/Enemy|BattleEmPanel|RadarTaskPrefab|Rescue|Stronghold|QuickArmy/i.test(n.name)).map(n=>identity(env,n));
  return [title+' · 임무 진단',...new Set([...buttons.filter(t=>/attack|atack|fight|quick|march|rescue|공격|구조|집결|출정|출전/i.test(t)),
    ...names,...buttons,...nodes.flatMap(words)])].join('\n').slice(0,1700);
}

function isFortAttack(x){
  if(x?.n.name!=='attackBtn'||x.handler!=='onAttackNormalMonster')return false;
  const event=x.b.clickEvents.find(e=>e.handler===x.handler);
  return String(event?.customEventData)==='0' && /^(?:-10공격|공격-10|공격)$/.test(x.labels.join(''));
}

function findRadarFortAttack(env,all,before,state){
  const forts=all.filter(n=>n.name==='NWorldMapAssemblyEnemyComponent'||
    parts(n).some(c=>env.cc.js?.getClassName?.(c)==='NWorldMapAssemblyEnemyComponent'));
  const matches=[];
  let titled=0;
  for(const owner of forts){
    const scope=sceneNodes(env,owner);
    if(!scope.flatMap(words).join('').includes('암흑군단보루'))continue;
    titled++;
    for(const n of scope){
      if(n.name!=='attackBtn'||(before.has(n)&&before.has(owner)))continue;
      const button=visibleButton(env,n);
      if(isFortAttack(button))matches.push({...button,owner});
    }
  }
  const hit=unique(matches);
  const reason='보루 창 '+forts.length+'개 · 제목 일치 '+titled+'개 · 일반 공격 '+matches.length+'개';
  state.diagnostic=reason+'\n'+radarStorySnapshot(env,'암흑군단보루',hit?.owner||unique(forts));
  return hit;
}

async function runRadarStory(env,dialog,action,wait,press,state,dismiss,story){
  const title=action.title, rescue=title==='구조임무', label=action.labels.join('');
  const nodes=()=>sceneNodes(env);
  const snapshot=focus=>{state.diagnostic=radarStorySnapshot(env,title,focus);};
  const findDeployment=()=>unique(nodes().flatMap(parts).filter(c=>c?.node &&
    (env.cc.js?.getClassName?.(c)==='BattleEmPanel'||c.node.name==='BattleEmPanel') &&
    typeof c.getBattleParams==='function'));
  let expectedPanel=null;
  const check=(opening=false)=>{
    const all=nodes();
    const battles=all.filter(n=>n.name==='BattlePanel');
    // BattlePanel is also the container for the normal BattleEmPanel formation.
    // While it loads, only observe it. Bind all later actions to that exact component.
    if(battles.length>1 || (battles.length===1&&!opening&&
       (expectedPanel?.node!==battles[0]||findDeployment()!==expectedPanel)))
      throw Error(title+' · 다른 전투 창 감지');
    if(all.some(n=>/^(BuyEnergyPanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name) ||
       n.getComponent?.('BuyEnergyPanel')?.ItemList))throw Error(title+' · 추가 확인 창 감지');
  };
  async function paid(button,valid=()=>true){
    for(;;){
      check();
      if(!nodes().includes(button.n)||!valid()||visibleButton(env,button.n)?.handler!==button.handler)throw Error(title+' · 실행 대상 변경');
      press(button);
      let p;
      for(let i=0;i<10;i++){
        await wait(150);
        p=inspectRadar(env).energy;
        if(p)break;
        if(!nodes().includes(button.n)&&i>=3)return;
      }
      if(!p)return;
      await recover(p,press.guard,wait,state,10);
      for(let i=0;i<20&&inspectRadar(env).energy;i++)await wait(150);
      const live=visibleButton(env,button.n);
      if(!live||live.handler!==button.handler||live.key!==button.key||!nodes().includes(button.n))
        throw Error(title+' · 보충 후 대상 재확인 필요');
      button=live;
    }
  }
  async function poll(read,n,ms,reason){
    for(let i=0;i<n;i++){
      await wait(ms);
      check(read===findDeployment);
      const v=read();
      if(v)return v;
    }
    throw Error(title+' · '+reason);
  }
  async function reopen(){
    state.message=title+' · 레이더 복귀 중';
    let pressed=false;
    for(let i=0;i<40;i++){
      await wait(300);
      const v=inspectRadar(env);
      if(v.reward){await dismiss(v);continue;}
      if(v.root&&!v.blocked&&!/^RadarTaskPrefab/.test(v.root.name))return;
      if(v.blocked||v.energy||v.energyPrompt||pressed)continue;
      const entry=unique(v.actions.filter(x=>x.kind==='입장'));
      if(entry&&env.TOPWAR_NAV?.detect?.()?.state==='WORLD'){
        pressed=true;
        press(entry);
      }
    }
    snapshot();
    throw Error(title+' · 레이더 복귀 미확인');
  }
  if(/완료|수령/.test(label)){
    state.message=title+' · 완료 보상 확인';
    press(action);
    await poll(()=>!nodes().includes(dialog)||inspectRadar(env).reward,25,250,'보상 미확인');
    await reopen();
    state.count++;
    return;
  }
  if(story.has(title))throw Error(title+' · 완료 상태 미확인 · 중복 실행 방지');
  const before=new Set(nodes());
  state.message=title+' · '+label;
  press(action);
  let command;
  if(label==='이동'){
    command=await poll(()=>{
      const all=nodes();
      if(all.includes(dialog))return;
      if(title==='암흑군단보루')return findRadarFortAttack(env,all,before,state);
      if(title==='암흑군단잔재')return remnantAttack(env,all,before,state);
      if(rescue){
        const panels=all.filter(n=>n.name==='prefabWorldUIRadarEnemy'||
          parts(n).some(c=>env.cc.js?.getClassName?.(c)==='prefabWorldUIRadarEnemy'));
        if(panels.length){
          const panel=unique(panels);
          snapshot(panel);
          if(!panel)return;
          const scope=sceneNodes(env,panel);
          if(!scope.flatMap(words).includes('구조임무'))return;
          const matches=scope.filter(n=>n.name==='Btn'&&(!before.has(n)||!before.has(panel)))
            .map(n=>visibleButton(env,n)).filter(x=>{
              if(x?.handler!=='attackClick')return false;
              const event=x.b.clickEvents.find(e=>e.handler===x.handler);
              return String(event?.customEventData)==='0'&&/^(10구조하기|구조하기10)$/.test(x.labels.join(''));
            });
          state.diagnostic='구조하기 버튼 '+matches.length+'개\n'+state.diagnostic;
          return unique(matches);
        }
      }
      const added=all.filter(n=>!before.has(n));
      const owners=added.filter(n=>/^(NWorldMapEnemy|NWorldMapAssemblyEnemyComponent|NWorldMap.*(?:Fort|Rescue|Stronghold))/.test(n.name) ||
        parts(n).some(c=>c.ownerDialogFrame||['NWorldMapEnemy','NWorldMapAssemblyEnemyComponent'].includes(env.cc.js?.getClassName?.(c))));
      const owner=unique(owners);
      const scope=owner?sceneNodes(env,owner):added;
      snapshot(owner);
      if(!owner||!(/Enemy|Rescue|Fort|Stronghold/i.test(identity(env,owner))||scope.flatMap(words).includes(title)))return;
      const names=scope.flatMap(words).join(' ');
      if(/암흑군단(?:잔재|보루)|구조임무/.test(names)&&!names.includes(title))return;

      const candidates=scope.map(n=>visibleButton(env,n)).filter(x=>{
        if(!x||/rally|assemble|gatherarmy|alliance|buy|pay|purchase|集结|집결|구매|광고|보석|다이아/i.test(x.key))return false;
        const text=x.labels.join(''), e=x.b.clickEvents.find(e=>e.handler===x.handler);
        if(rescue)return text==='구조'&&/rescue|save|help|taskClick|assist/i.test(x.handler);
        if(x.handler==='onBtnClickAtack')return String(e?.customEventData)==='0' ? (!text||text.includes('공격')) : !e?.customEventData&&/^(공격|일반공격)$/.test(text);
        return /^(공격|일반공격)$/.test(text)&&/attack|atack/i.test(x.handler)&&!Number(e?.customEventData);
      });
      return unique(candidates);
    },32,250,rescue?'구조 버튼 미확인':'일반 공격 버튼 미확인');
  }
  if(rescue){
    story.add(title);
    state.message='구조임무 · 이벤트 대열 상태 확인';
    if(command)await paid(command);
    await poll(()=>{
      const v=inspectRadar(env);
      return v.reward || (!nodes().includes(dialog) && (!command||!nodes().includes(command.n)));
    },32,250,'구조 요청 결과 미확인');
    await reopen();
    state.message='구조임무 · 이벤트 임무 갱신 확인';
    return;
  }
  if(!command)throw Error('공격 대상 미확인');
  let initial=await poll(()=>radarMarchList(env),12,250,'일반 행군 수 미확인');
  let recallStatus='귀환 대기';
  if(initial.ids.size===initial.max&&!story.has('radarGatherRecall')){
    const candidate=slowestRadarGather(initial,Date.now()/1000);
    recallStatus='채집 속도 비교 대상 없음 · 자연 귀환 대기';
    if(candidate){
      await wait(350);
      check();
      initial=await poll(()=>radarMarchList(env),8,250,'복귀 전 행군 재확인 실패');
      const live=slowestRadarGather(initial,Date.now()/1000);
      if(live&&live.id===candidate.id&&live.cell===candidate.cell&&typeof live.cell.sendRecallMarchToServer==='function'){
        const all=nodes();
        if(!all.includes(command.n)||findDeployment()||visibleButton(env,command.n)?.key!==command.key)throw Error('복귀 전 공격 대상 변경');
        story.add('radarGatherRecall');
        recallStatus='채집 속도 '+live.speed+' · 대열 '+live.id+' 복귀 요청';
        state.message=recallStatus;
        state.diagnostic=recallStatus+'\n'+state.diagnostic;
        const sent=await live.cell.sendRecallMarchToServer();
        await wait(200);
        if(sent===false)throw Error('채집 대열 복귀 요청 실패');
        recallStatus+=' · 빈자리 확인 중';
      }
    }
  }
  for(let attempt=0;initial.ids.size>=initial.max;attempt++){
    const status=title+' · 일반 행군 '+initial.ids.size+'/'+initial.max;
    if(attempt>=90)throw Error(status+' · 3분 내 빈 대열 없음 · 공격 보류');
    state.message=status+' · '+recallStatus;
    await wait(2000);
    check();
    if(!nodes().includes(command.n))throw Error(title+' · 귀환 대기 중 대상 변경');
    initial=await poll(()=>radarMarchList(env),12,250,'귀환 후 일반 행군 수 미확인');
  }
  if(title==='암흑군단잔재'){
    const live=remnantAttack(env,nodes(),before,state);
    if(!live||live.owner!==command.owner||live.n!==command.n||live.handler!==command.handler||live.key!==command.key)
      throw Error('잔재 공격 대상 변경 · 중지');
    command=live;
  }
  if(!nodes().includes(command.n)||findDeployment())throw Error('공격 대상 변경');
  if(title==='암흑군단보루'){
    const live=findRadarFortAttack(env,nodes(),before,state);
    if(live?.n!==command.n||live.owner!==command.owner)throw Error('보루 공격 버튼 변경 · 중지');
    command=live;
  }
  state.message=title+' · 일반 공격';
  await paid(command);
  state.message=title+' · 출전 편성창 확인 중';
  const panel=await poll(findDeployment,40,250,'출전 편성창 미확인');
  expectedPanel=panel;
  await wait(550);
  check();
  if(findDeployment()!==panel)throw Error('출전 편성창 변경');
  snapshot(panel.node);
  const choice=state.troop, directQuick=choice==='quick', index=directQuick?null:choice-1;
  const preset=directQuick?null:unique((panel.presetMarchBtnList||[]).filter(n=>n?.name===String(index)));
  if(!directQuick&&!preset)throw Error(choice+'번 부대 버튼 미확인');
  if(preset)state.diagnostic=(choice+'번 · '+sceneNodes(env,preset).map(n=>n.name+' '+words(n).join(' ')).join(' / ').slice(0,350)+'\n'+state.diagnostic).slice(0,1750);
  const inUse=()=>sceneNodes(env,preset).some(n=>
    /^(inUse|using|used|marching|isMarch|inMarch|deployed)(Node|Icon|Tip|Flag)?$/i.test(n.name)||
    parts(n).some(c=>c.isMarching===true||c.inUse===true)||
    words(n).some(w=>/사용중|출정중|출전중|행군중|파견중|inuse|marching/i.test(w)));
  const occupied=()=>directQuick||inUse()||[...initial.ids.values()].some(m=>m?._PresetMarchNum!=null&&m._PresetMarchNum!==''&&Number(m._PresetMarchNum)===index);
  const ready=()=>panel.getBattleParams?.()?.armyListNew?.some(u=>Number(u.armyNum)>0);
  const verify=()=>{
    check();
    if(findDeployment()!==panel)throw Error('출전 편성창 변경');
  };
  verify();
  if(!occupied()&&String(panel._PresetMarchNum)!==String(index)){
    const target=preset.getChildByName?.('normal');
    if(!target?.activeInHierarchy||typeof panel.onPresetMarchBtnClick!=='function')throw Error(choice+'번 부대 상태 미확인');
    state.message=title+' · '+choice+'번 부대 선택';
    panel.onPresetMarchBtnClick({target});
    await wait(1100);
    verify();
  }
  const quick=occupied();
  if(!quick&&String(panel._PresetMarchNum)!==String(index))throw Error(choice+'번 부대 선택 미확인');
  const baseline=radarMarchList(env)||initial;
  if(baseline.ids.size>=baseline.max)throw Error('출전 대열 부족');
  const fresh=()=>{
    const current=radarMarchList(env);
    if(!current)return null;
    const added=[...current.ids.keys()].filter(id=>!baseline.ids.has(id));
    if(added.length>1)throw Error('신규 대열 여러 개 · 출전 확인 불가');
    return added[0];
  };
  story.add(title);
  let id;
  if(quick){
    state.message=title+(directQuick?' · 빠른 출전':' · '+choice+'번 사용 중 · 빠른 출전');
    const btn=unique(sceneNodes(env,panel.node).map(n=>visibleButton(env,n)).filter(x=>x?.n.name==='quickArmyNode'&&x.handler==='onClick'));
    if(!btn)throw Error('빠른 출전 버튼 미확인');
    await paid(btn,()=>{verify();return !fresh()&&occupied();});
    await wait(1100);
    id=fresh();
  }
  if(!id&&findDeployment()===panel){
    verify();
    const fight=panel.fightNode?.activeInHierarchy && visibleButton(env,panel.fightNode);
    if(!ready()||(!quick&&(String(panel._PresetMarchNum)!==String(index)||occupied()))||fight?.handler!=='StartFight')throw Error('편성 또는 출전 버튼 미확인');
    id=fresh();
    if(!id)await paid(fight,()=>{verify();return !fresh()&&ready();});
  }
  state.message=title+' · 출전 대열 확인';
  id ||= await poll(fresh,80,250,'출전 미확인 · 재출전 방지');
  if(title==='암흑군단보루')state.fortMarch=id;
  state.message=title+' · 출전 대열 귀환 대기';
  let absent=0;
  await poll(()=>{
    const current=radarMarchList(env);
    absent=current&&!current.ids.has(id)&&current.ids.size<=baseline.ids.size?absent+1:0;
    return absent>=2;
  },600,1000,'귀환 미확인');
  await reopen();
  state.message=title+' · 귀환 확인 · 완료 보상 확인 중';
}

function radarLiveDiagnostic(env,previous){
  try{
    const view=inspectRadar(env), nodes=sceneNodes(env);
    const dialogs=nodes.filter(n=>n!==view.root && (parts(n).some(c=>c.ownerDialogFrame) ||
      /radar.*(?:detail|info|task|mission).*(?:panel|prefab|view|pop)/i.test(n.name)));
    const lines=dialogs.slice(-3).reverse().map(n=>{
      const list=sceneNodes(env,n);
      return [identity(env,n),...list.map(v=>visibleButton(env,v)?.info),
        ...list.flatMap(words).slice(0,24)].filter(Boolean).join('\n');
    });
    if(!view.root&&!lines.length)return previous;
    if(previous?.includes('임무 진단'))lines.unshift(previous);
    return [...lines,...view.items.map(x=>x.summary),view.diagnostic,previous!==view.diagnostic?previous:''].filter(Boolean).join('\n').slice(0,1850);
  }catch{return previous;}
}

async function syncRadarRescue(env,view,wait,press,state,dismiss){
  const running=x=>x && /(?:^| )state=1(?: |$)/.test(x.summary) && x.summary.includes('radar_ring_task_2_old');
  const item=unique(view.items.filter(running));
  if(!item||!view.root||!/^RadarMainPrefab/.test(view.root.name))return false;
  const screen=()=>sceneNodes(env);
  const detail=unique(screen().filter(n=>/^RadarTaskPrefab/.test(n.name)));
  if(!detail&&!view.blocked&&(view.reward||view.actions.some(x=>x.kind==='일괄 수령')))return false;
  if(detail){
    const layers=screen().filter(n=>n!==view.root&&n!==detail&&n!==view.popup&&
      (parts(n).some(c=>c.ownerDialogFrame)||/^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name)));
    if(layers.length)return false;
    if(view.reward&&view.popup){
      const mask=unique(sceneNodes(env,view.popup).map(n=>visibleButton(env,n))
        .filter(x=>x?.n.name==='closeNode'&&x.handler==='onMaskCloseClick'));
      const owner=parts(view.popup).find(c=>typeof c.close==='function');
      if(!/^rewardOutPanel$/i.test(view.popup.name)||(!mask&&!owner))return false;
      state.message='구조 임무 · 보상 창 닫기';
      if(mask)press(mask);else owner.close();
      for(let i=0;i<20&&screen().includes(view.popup);i++)await wait(200);
      if(screen().includes(view.popup))throw Error('구조 임무 보상 창 닫힘 미확인');
    }
    if(screen().includes(detail)){
      const close=unique(sceneNodes(env,detail).map(n=>visibleButton(env,n))
        .filter(x=>x?.n.name==='close'&&x.handler==='close'));
      if(!close)throw Error('진행 중 구조 임무 · 상세 창 닫기 미확인');
      press(close);
      for(let i=0;i<20&&screen().includes(detail);i++)await wait(200);
      if(screen().includes(detail))throw Error('구조 임무 상세 창 닫힘 미확인');
    }
  }else if(view.blocked)return false;
  state.message='구조 임무 · 이벤트 대열 결과 확인 중';
  for(let i=0;i<120;i++){
    await wait(2000);
    const next=inspectRadar(env);
    if(next.diagnostic)state.diagnostic=next.diagnostic;
    if(next.blocked||next.energy||next.energyPrompt)throw Error('구조 임무 대기 중 다른 창 감지');
    if(next.reward){await dismiss(next);return true;}
    if(next.root&&(next.actions.some(x=>x.kind==='일괄 수령')||!next.items.some(x=>x.id===item.id&&running(x))))return true;
  }
  throw Error('구조 임무 · 이벤트 대열 갱신 미확인');
}

async function runYellowRadar(env,item,wait,press,dismiss,state,main,story){
  const before=new Set(sceneNodes(env));
  state.message='노란 임무 '+item.id+' 상세 확인';
  press(item);
  let clicked=false;
  for(let i=0;i<24;i++){
    await wait(250);
    const v=inspectRadar(env);
    if(v.energy||v.energyPrompt)throw Error('노란 임무 체력 확인 필요');
    if(await syncRadarRescue(env,v,wait,press,state,dismiss))return;
    if(v.reward){
      await dismiss(v);
      state.count++;
      return;
    }
    const dialogs=sceneNodes(env).filter(n=>!before.has(n)&&n!==main&&(parts(n).some(c=>c.ownerDialogFrame)||/radar.*(?:detail|info|mission|task).*(?:panel|prefab|pop|view)/i.test(n.name)));
    if(clicked&&!dialogs.length&&v.root===main&&!v.items.some(x=>x.id===item.id)&&i>=2){
      state.count++;
      return;
    }
    if(clicked||dialogs.length!==1)continue;
    const dialog=dialogs[0], list=sceneNodes(env,dialog);
    if(!/radar|레이더/i.test(identity(env,dialog)+' '+list.flatMap(words).join(' ')))continue;
    const live=sceneNodes(env,main).includes(item.n)&&item.id===item.n.name&&
      radarMissionInfo(env,main,[item],[]).items[0];
    const move=live&&!live.red&&radarStoryAction(env,dialog);
    if(move?.title==='암흑군단보루'&&(!live.yellow||!item.yellow||live.ring!==item.ring||live.ring&&live.ring!=='radar_ring_task_3_old')){
      state.diagnostic=item.summary+' · 보루 연계 임무 미확인';
      const close=unique(list.map(n=>visibleButton(env,n)).filter(x=>x?.n.name==='close'&&x.handler==='close'));
      if(!close)throw Error('보루 구분 불가 · 공격 제외');
      press(close);await wait(500);return;
    }
    // 3147 is marked in progress as soon as the fortress appears on the map.
    const spawnedFort=move?.title==='암흑군단보루'&&live.id==='3147'&&
      live.ring==='radar_ring_task_3_old'&&move.n.name==='BtnBuild'&&move.handler==='taskClick'&&
      move.labels.join('')==='이동';
    if(move&&((move.running&&!spawnedFort)||story.has(move.title)&&!/완료|수령/.test(move.labels.join('')))){
      const close=unique(list.map(n=>visibleButton(env,n)).filter(x=>x?.n.name==='close'&&x.handler==='close'));
      if(!close)throw Error(move.title+' · 진행 중 상세 창 닫기 미확인');
      press(close);await wait(500);return move.title;
    }
    if(move){
      await runRadarStory(env,dialog,move,wait,press,state,dismiss,story);
      return move.title;
    }
    if(!item.yellow||/^RadarTaskPrefab/.test(dialog.name)){
      if(i>=5 && /^RadarTaskPrefab/.test(dialog.name)){
        const close=unique(list.map(n=>visibleButton(env,n)).filter(x=>x?.n.name==='close'&&x.handler==='close'));
        if(close){
          press(close);
          for(let j=0;j<10;j++){
            await wait(200);
            if(!sceneNodes(env).includes(dialog)&&inspectRadar(env).root===main)return;
          }
          throw Error('개별 임무 창 닫힘 미확인');
        }
      }
      continue;
    }
    const action=unique(list.map(n=>visibleButton(env,n)).filter(x=>x &&
      /^(지원|임무지원|수령|보상수령|완료|임무완료)$/.test(x.labels.join('')) &&
      /help|support|claim|reward|complete|finish/i.test(x.handler) &&
      !/buy|pay|quick|instant|speed|purchase|attack|dispatch|march|battle|gem|diamond|advert|watchad|구매|유료|다이아|보석|광고|가속|즉시|출정|출격/i.test(x.key+' '+list.flatMap(words).join(' '))));
    if(!action)continue;
    state.message='노란 임무 '+item.id+' · '+action.labels.join('');
    clicked=true;
    press(action);
  }
  state.diagnostic=radarLiveDiagnostic(env,state.diagnostic);
  if(clicked)state.unconfirmed++;
  throw Error('노란 임무 '+item.id+' · '+(clicked?'결과 미확인':'상세 버튼 확인 필요')+' · 진단 복사');
}

function freeRadarScan(env,x){
  const exact=x.n.name==='scanBtn'&&x.handler==='scanClick';
  if(!exact&&!(x.n.name==='boost'&&x.handler==='onBoost'))return false;
  const active=sceneNodes(env,x.n).filter(n=>n.opacity!==0&&n.active!==false);
  const text=active.flatMap(words).join('').replace(/[()（）【】\[\]]/g,'').toLowerCase();
  const icons=active.flatMap(parts).map(c=>c.spriteFrame?.name||'').join(' ');
  if(/diamond|gem|currency|price|watchad|advert|paid|purchase|buy/i.test(icons+' '+text)||/\d/.test(text))return false;
  return /^(?:신호증강무료|무료신호증강)$/.test(text)||
    exact&&/^(?:(?:signalboost|amplifysignal|boostsignal|신호증강|信号増幅|信号增强|信號增強)?(?:무료|free|無料|免费|免費)|(?:무료|free|無料|免费|免費)(?:signalboost|amplifysignal|boostsignal|信号増幅|信号增强|信號增強))$/.test(text);
}

function singleReward(view){
  if(!view.root||view.actions.some(x=>x.kind==='일괄 수령'))return null;
  return view.items.find(x=>x.claimable);
}

async function claimRadarItem(env,view,item,wait,press,dismiss,state){
  const live=inspectRadar(env);
  const same=unique(live.items.filter(x=>x.id===item.id));
  if(live.root!==view.root||live.blocked||live.reward||live.energy||live.energyPrompt||
     !same?.claimable||same.n!==item.n||!singleReward(live))throw Error('개별 보상 대상 변경');
  state.message='레이더 '+item.id+' · 개별 보상 수령';
  press(same);
  let stable=0;
  for(let i=0;i<32;i++){
    await wait(250);
    const next=inspectRadar(env);
    if(next.energy||next.energyPrompt)throw Error('개별 수령 중 체력 창 감지');
    if(next.reward&&!next.blocked){stable=0;await dismiss(next);continue;}
    if(next.blocked){
      state.diagnostic=radarLiveDiagnostic(env,item.summary);
      throw Error('임무 '+item.id+' · 개별 수령 상세 창 확인 필요');
    }
    const current=next.items.find(x=>x.id===item.id);
    const updated=next.root===view.root&&(!current||(!current.dot||!current.completed));
    stable=updated?stable+1:0;
    if(stable>=2){state.count++;return;}
  }
  state.unconfirmed++;
  throw Error('임무 '+item.id+' · 개별 보상 수령 미확인 · 재클릭 중지');
}

export function inspectRadar(env){
  const nodes=radarScreenNodes(env);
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
    const batchId=x.n.name+'/'+x.handler;
    if(batchId==='btnreward/onClickGetAllReward'){actions.push({...x,kind:'일괄 수령'});continue;}
    if(batchId==='btnhelp/onStartAllClick'){actions.push({...x,kind:'일괄 지원'});continue;}
    if(x.n.name==='btnhelping')continue;
    if(text==='일괄수령')actions.push({...x,kind:'일괄 수령'});
    if(text==='일괄지원')actions.push({...x,kind:'일괄 지원'});
    if(freeRadarScan(env,x))
      actions.push({...x,kind:'무료 신호 증강'});
  }
  for(const [kind,name,handler] of [['일괄 수령','btnreward','onClickGetAllReward'],['일괄 지원','btnhelp','onStartAllClick']]){
    const exact=x=>x.n.name===name&&x.handler===handler;
    if(actions.some(exact))for(let i=actions.length-1;i>=0;i--)if(actions[i].kind===kind&&!exact(actions[i]))actions.splice(i,1);
  }
  const labels=scope.flatMap(words);
  const cost=Number(labels.join('').match(/체력(\d+)소모/)?.[1]);
  const empty=labels.some(t=>/^임무0개완료가능/.test(t)) ||
    (actions.some(x=>x.n.name==='btnhelp'&&x.handler==='onStartAllClick') &&
     labels.some(t=>{const numbers=t.match(/\d+/g);return numbers?.length===2&&numbers.every(n=>Number(n)===0);}));
  const claimCount=labels.join('').match(/임무보상(\d+)개수령가능/)?.[1];
  const supporting=!!root && scope.some(n=>n.name==='btnhelping' || words(n).includes('지원중'));
  return {...radarMissionInfo(env,root,buttons,labels),supporting,root,claimCount,energy,energyPrompt:!!label(/^체력회복$/),blocked,reward,notice,popup,diagnostic,actions,cost,empty};
}

// Follow the existing BuyEnergyPanel protocol, restricted to owned small potions.
async function recover(p,guard,wait,state,cost){
  const id=c=>Number(c?.ItemId??c?._ItemId);
  const allowed=[600001,700003,700004,600002];
  if(!guard.refill())throw Error('체력 부족 · 자동보충 꺼짐 · 중지');
  if(state.potions>=3||!Number.isFinite(cost)||cost<=0)throw Error('체력 자동보충 한도 또는 소모량 확인 필요');
  const item=()=>p.ItemList.find(c=>id(c)===chosen&&c.getShopItemType?.()===0);
  const count=c=>Number(c?.PropItem?._itemCount);
  const available=c=>!!c&&c.node?.activeInHierarchy!==false&&c.getShopItemType?.()===0&&count(c)>0;
  const energy=()=>String(p.LabEnergy?.string||'').replace(/,/g,'').match(/(\d+)\s*\/\s*(\d+)/);
  for(let i=0;i<20 && p._energyUpdate===false;i++)await wait(150);
  guard();
  p.SecondUpdate?.();
  const chosen=allowed.find(key=>p.ItemList.some(c=>id(c)===key&&available(c)));
  const owned=c=>available(c)&&id(c)===chosen;
  const before=energy(),c=item(),qty=count(c);
  if(!chosen||!before||p._energyUpdate===false||p._useItemLock||!owned(c)||!Number.isInteger(qty)||
     +before[1]>=+before[2]||+before[1]>=cost||typeof p.OnCloseClick!=='function'||
     typeof p.OnUserItemClick!=='function'||typeof p.UseItem!=='function')
    throw Error('체력 또는 보유 회복 아이템 확인 필요');
  if(!guard.refill())throw Error('체력 자동보충 해제');
  p.OnUserItemClick(chosen);
  guard();
  const selected=p.ItemList[p.CurrItemIndex];
  if(!guard.refill()||!selected||!owned(selected)||count(selected)!==qty||p.BtnUse?.active!==true||p._useItemLock)
    throw Error('체력 회복 아이템 선택 미확인');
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

export function createRadarTask(env,busy,pause=ms=>new Promise(r=>setTimeout(r,ms)),autoRefill=()=>false){
  let generation=0;
  const state={troop:7,enabled:false,message:'대기',count:0,potions:0,unconfirmed:0,diagnostic:''};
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
    guard.refill=autoRefill;
    press.guard=guard;
    async function wait(ms){await pause(ms);guard();}
    function read(){
      guard();
      const view=inspectRadar(env);
      if(view.diagnostic)state.diagnostic=[...view.items.map(x=>x.summary),view.diagnostic].join('\n').slice(0,1850);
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
      const mask=popup&&unique(sceneNodes(env,popup).map(n=>visibleButton(env,n))
        .filter(x=>x?.n.name==='closeNode'&&x.handler==='onMaskCloseClick'));
      if(close)close.close();
      else if(mask)press(mask);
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
      guard();
      const nav=env.TOPWAR_NAV;
      const inWorld=()=>nav?.detect?.()?.state==='WORLD';
      const chatPanels=()=>sceneNodes(env).flatMap(n=>{
        const matches=parts(n).filter(c=>env.cc.js?.getClassName?.(c)==='TLChatMainPrefab');
        if(matches.length||n.name!=='TLChatMainPrefab')return matches;
        return [unique(parts(n).filter(c=>typeof c.closeClick==='function'))];
      });
      async function closeChat(){
        const panels=chatPanels();
        if(!panels.length)return;
        state.message='레이더 · 채팅창 닫는 중';
        const chat=unique(panels);
        if(typeof chat?.closeClick!=='function')throw Error('채팅창 닫기 기능 미확인');
        guard();
        chat.closeClick();
        for(let i=0;i<25;i++){
          await wait(200);
          if(!chatPanels().length){
            await wait(300);
            if(!chatPanels().length)return;
          }
        }
        throw Error('채팅창 닫힘 미확인 · 레이더 중지');
      }
      // sceneNodes visits parents before children. Propagate close buttons upwards once.
      function topWindow(){
        const all=sceneNodes(env), hasClose=new Set(), nested=new Set();
        let world,top=null;
        for(let i=all.length-1;i>=0;i--){
          const n=all[i];
          if(/^(?:close|btnclose|closebtn|closeNode)$/i.test(n.name)&&visibleButton(env,n)||
             n.children?.some(child=>hasClose.has(child)))hasClose.add(n);
          if(n.children?.some(child=>nested.has(child))){nested.add(n);continue;}
          if(/^(?:RadarMainPrefab(?:New)?\d*|RadarPanel|RadarTaskPrefab(?:New)?\d*)$/i.test(n.name)){
            world??=inWorld();
            if(world)continue;
          }
          if(parts(n).some(c=>c?.ownerDialogFrame&&c.enabledInHierarchy!==false)||
            /^(?:BattlePanel|ConfirmPanel|BuyEnergyPanel|NWorldResourcePopup|NWorldMap(?:Enemy|AssemblyEnemyComponent)|prefabWorldUIRadarEnemy|RadarTaskPrefab|rewardOutPanel)$/i.test(n.name)||
            (hasClose.has(n)&&/(?:Popup|Dialog|Panel|Prefab)(?:New)?\d*$/i.test(n.name)&&
             !/MainUI|WorldUI|BaseUI|CityUI|MainHud|RadarMainPrefab/i.test(n.name))){nested.add(n);top=n;}
        }
        return top;
      }
      async function clearWindows(first){
        for(let round=0;round<20;round++){
          guard();
          if(chatPanels().length){await closeChat();continue;}
          const top=round===0?first:topWindow();
          if(!top)return;
          const scope=sceneNodes(env,top);
          const close=unique(scope.map(n=>visibleButton(env,n)).filter(x=>x&&
            /^(?:close|btnclose|closebtn|closeNode|btn_back|backbtn|back)$/i.test(x.n.name)&&
            /^(?:close|closeClick|onClose|onCloseClick|onBtnCloseClick|onClickClose|onMaskCloseClick|onBackClick|backClick)$/i.test(x.handler)));
          const owner=unique(parts(top).filter(c=>c.ownerDialogFrame&&typeof c.close==='function'));
          const energy=top.getComponent?.('BuyEnergyPanel');
          state.message='레이더 · '+top.name+' 닫는 중';
          if(close)press(close);
          else if(energy?.ItemList&&typeof energy.OnCloseClick==='function')energy.OnCloseClick();
          else if(owner)owner.close();
          else throw Error('다른 창 닫기 미확인 · '+top.name);
          for(let i=0;i<20&&sceneNodes(env).includes(top);i++)await wait(150);
          if(sceneNodes(env).includes(top))throw Error('다른 창 닫힘 미확인 · '+top.name);
          await wait(200);
        }
        throw Error('레이더 · 열린 창 정리 한도 도달');
      }
      const first=topWindow();
      if(first||chatPanels().length)await clearWindows(first);
      guard();
      if(!inWorld()){
        state.message='레이더 · 월드맵 이동 중';
        const moved=await nav?.goto?.('WORLD',{timeout:15000});
        guard();
        if(chatPanels().length)await closeChat();
        guard();
        if(!moved?.ok&&!inWorld())throw Error('레이더 · 월드맵 이동 실패');
        for(let i=0;i<12&&!inWorld();i++)await wait(250);
        if(!inWorld())throw Error('레이더 · 월드맵 진입 미확인');
        await wait(500);
        const afterMove=topWindow();
        if(afterMove||chatPanels().length)await clearWindows(afterMove);
        if(!inWorld())throw Error('레이더 · 월드맵 이탈');
      }
      guard();
      const initialRadar=inspectRadar(env);
      if(initialRadar.root&&initialRadar.blocked)await syncRadarRescue(env,initialRadar,wait,press,state,dismiss);
      const opened=sceneNodes(env).filter(n=>parts(n).some(c=>c.ownerDialogFrame)||/^RadarTaskPrefab/.test(n.name)||/^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name))
        .filter(n=>!/^RadarMainPrefab/.test(n.name));
      const detail=unique(opened);
      const story=new Set();
      if(state.fortMarch)story.add('암흑군단보루');
      const go=radarStoryAction(env,detail);
      if(detail&&/^RadarTaskPrefab/.test(detail.name)&&initialRadar.items.length){
        const close=unique(sceneNodes(env,detail).map(n=>visibleButton(env,n)).filter(x=>x?.n.name==='close'&&x.handler==='close'));
        if(!close)throw Error('기존 상세 창 닫기 미확인');
        press(close);for(let i=0;i<20&&sceneNodes(env).includes(detail);i++)await wait(200);
      }else if(go?.title==='암흑군단보루')throw Error('보루 원본 아이콘 미확인');
      else if(go&&!go.running)await runRadarStory(env,detail,go,wait,press,state,dismiss,story);
      let view=read(),boosted=false;
      if(view.reward&&!view.root)throw Error('기존 보상 창 확인 필요');
      
      if(view.energy||view.energyPrompt)throw Error('기존 체력 회복 창 닫기 필요');
      if(!view.root){
        for(let i=0;!view.actions.length&&!view.root&&i<8;i++){
          await wait(200);
          view=read();
        }
      }
      if(!view.root){
        if(!inWorld())throw Error('레이더 · 월드맵 이탈');
        const entry=unique(view.actions);
        if(!entry)throw Error('레이더 입구 '+view.actions.length+'개 · 직접 열고 다시 실행');
        press(entry);
        for(let i=0;i<24;i++){await wait(200);if(read().root)break;}
        const fresh=read();
        if(!fresh.root&&!fresh.reward&&!fresh.energy&&!fresh.energyPrompt&&inWorld()){
          const hud=unique(fresh.actions.filter(x=>x.n.name==='btnradar'&&x.handler==='onClick'));
          if(hud){
            state.message='레이더 · 월드 입구 재확인';
            if(env.TOPWAR?.clickCanvasRatio&&hud.n.getBoundingBoxToWorld&&env.cc.view?.getVisibleSize)tapRadar(env,hud.n);
            else press(hud);
          }
        }
      }
      const attempted=new Set();
      let pendingStory=null;
      for(let step=0;step<40;step++){
        await wait(550);
        view=read();
        view=await waitRadarContents(view,read,wait,state);
        if(state.fortMarch&&view.root&&!view.reward&&view.items.some(x=>x.ring&&x.id!=='3147')&&!view.items.some(x=>x.id==='3147')){
          state.fortMarch=null;
          story.delete('암흑군단보루');
        }
        if(view.supporting&&!singleReward(view)&&!view.actions.some(x=>x.kind==='일괄 수령')){
          state.message='일괄 지원 중 · 수령 버튼 대기';
          for(let poll=0;poll<180;poll++){
            await wait(1000);
            view=read();
            if(view.energy||view.energyPrompt||view.reward||singleReward(view)||view.actions.some(x=>x.kind==='일괄 수령'))break;
          }
          if(!view.energy&&!view.energyPrompt&&!view.reward&&!singleReward(view)&&!view.actions.some(x=>x.kind==='일괄 수령')){
            state.unconfirmed++;
            throw Error('일괄 지원 · 3분간 수령 버튼 미확인 · 재요청 안 함');
          }
        }
        if(view.reward){await dismiss(view);continue;}
        if(!view.root)throw Error('레이더 화면 미확인');
        if(view.energy||view.energyPrompt)throw Error('체력 회복 창 확인 필요');
        const individual=singleReward(view);
        if(individual){
          await claimRadarItem(env,view,individual,wait,press,dismiss,state);
          attempted.clear();
          if(pendingStory?.id===individual.id)pendingStory=null;
          continue;
        }
        const kinds=['일괄 수령',...(!view.empty?['일괄 지원']:[]),...(!boosted?['무료 신호 증강']:[])];
        const kind=kinds.find(k=>view.actions.some(x=>x.kind===k));
        if(!kind){
          if(await syncRadarRescue(env,view,wait,press,state,dismiss)){
            pendingStory=null;attempted.clear();continue;
          }
          if(pendingStory){
            const original=view.items.find(x=>x.id===pendingStory.id);
            if(original && (original.summary===pendingStory.summary || (pendingStory.title==='구조임무' && /구조중|진행중/.test(original.key)))){
              if(++pendingStory.checks%5===0){attempted.delete(original.id);pendingStory=null;step--;continue;}
              state.message=pendingStory.title+' · '+(pendingStory.title==='구조임무'?'이벤트 대열 결과':'완료 상태')+' 확인 중';
              await wait(2000);
              step--;
              continue;
            }
            attempted.clear();
            pendingStory=null;
          }
          const yellow=view.items.find(x=>x.ring&&!x.red&&!x.completed&&!x.dot&&!attempted.has(x.id)) || view.items.find(x=>x.yellow&&!x.completed&&!x.dot&&!attempted.has(x.id)) || view.items.find(x=>x.candidate&&!x.red&&!x.completed&&!x.dot&&!attempted.has(x.id));
          if(yellow){
            attempted.add(yellow.id);
            const completed=await runYellowRadar(env,yellow,wait,press,dismiss,state,view.root,story);
            if(completed)pendingStory={id:yellow.id,summary:yellow.summary,title:completed,checks:0};
            continue;
          }
          if(!view.actions.length&&!view.empty&&!view.items.length&&view.seconds===null&&!state.count&&!state.unconfirmed)
            return off('레이더 임무 목록 10초간 미확인 · 진단 확인 필요');
          // Recheck after the last reward animation before closing the main radar.
          const main=view.root;
          await wait(500);
          const latest=read();
          if(latest.root!==main||latest.reward||latest.supporting||latest.energy||latest.energyPrompt||
             latest.empty!==view.empty||latest.items.map(x=>x.summary).join('|')!==view.items.map(x=>x.summary).join('|')||
             latest.actions.some(x=>kinds.includes(x.kind)))continue;
          if(!/^RadarMainPrefab(?:New)?\d*$/.test(main.name)&&main.name!=='RadarPanel')
            return off('레이더 메인 창 미확인 · 닫기 보류');
          const close=unique(sceneNodes(env,main).filter(n=>n.name==='CLOSE')
            .map(n=>visibleButton(env,n)).filter(x=>x?.handler==='close'));
          if(!close)return off('수행할 임무 없음 · 레이더 닫기 버튼 미확인');
          state.message='수행할 임무 없음 · 레이더 닫는 중';
          press(close);
          for(let i=0;i<20;i++){
            await wait(200);
            if(!sceneNodes(env).includes(main)&&!inspectRadar(env).root)
              return off((state.unconfirmed?'무료 증강 결과 미확인 · ':'')+'수행할 임무 없음 · 레이더 종료');
          }
          return off('수행할 임무 없음 · 레이더 닫힘 미확인');
        }
        const action=unique(view.actions.filter(x=>x.kind===kind));
        if(!action)throw Error(kind+' 버튼 중복');
        if(kind==='무료 신호 증강'){
          const live=visibleButton(env,action.n);
          if(!live||!freeRadarScan(env,live)||live.handler!==action.handler)throw Error('무료 신호 증강 상태 변경');
          boosted=true;
        }
        state.message=kind+' 확인 중';
        const scan=kind==='무료 신호 증강';
        if(scan&&action.n.name==='scanBtn'&&env.TOPWAR?.clickCanvasRatio&&action.n.getBoundingBoxToWorld&&env.cc.view?.getVisibleSize){
          try{tapRadar(env,action.n);}
          catch(e){
            state.unconfirmed++;
            state.message='무료 증강 입력 미확인 · '+e.message;
            await wait(650);
            continue;
          }
        }
        else press(action);
        const gained=v=>scan&&v.root===view.root&&(
          v.items.some(item=>!view.items.some(old=>old.id===item.id))||
          (view.empty&&!v.empty&&v.actions.some(x=>x.kind==='일괄 지원')));
        let confirmed=false;
        const support=kind==='일괄 지원';
        for(let i=0;i<(support?195:24);i++){
          await wait(support&&i>=20?1000:250);
          const next=read();
          if(support&&next.supporting)state.message='일괄 지원 중 · 수령 버튼 대기';
          if(next.energy||next.energyPrompt){
            if(kind!=='일괄 지원'||!next.energy||!next.root||next.root!==view.root)
              throw Error('체력 회복 창 연결 미확인');
            if(state.potions>=3)throw Error('회복 아이템 3개 사용 · 체력 부족');
            state.message='체력 회복 아이템 사용 확인 중';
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
          if(!next.root)continue;
          if(support){
            if(!singleReward(next)&&!next.actions.some(x=>x.kind==='일괄 수령'))continue;
            await wait(350);
            const stable=read();
            if(!stable.root||(!singleReward(stable)&&!stable.actions.some(x=>x.kind==='일괄 수령')))continue;
            state.message='일괄 지원 완료 · 보상 '+(stable.claimCount?stable.claimCount+'개 ':'')+'수령 준비';
            state.count++;confirmed=true;break;
          }
          if(next.root!==view.root)continue;
          const changed=gained(next)||!next.actions.some(x=>x.kind===kind);
          if(changed){
            await wait(350);
            const stable=read();
            if(stable.reward)await dismiss(stable);
            else if(!stable.root||(!gained(stable)&&stable.actions.some(x=>x.kind===kind)))continue;
            state.count++;confirmed=true;break;
          }
        }
        if(!confirmed&&scan){
          state.unconfirmed++;
          state.message='무료 증강 결과 미확인 · 남은 임무 계속 진행';
          await wait(650);
          continue;
        }
        if(!confirmed){state.unconfirmed++;throw Error(kind+' 결과 미확인 · 반복 중지');}
          if(kind==='일괄 수령'){attempted.clear();pendingStory=null;}
      }
      off('점검 한도 도달');
    }catch(e){if(id===generation)off(e.message);}
  }
  function selectTroop(value){
    if(value!=='quick'&&(!Number.isInteger(value)||value<1||value>8))throw Error('부대 선택 범위 오류');
    state.troop=value;
  }
  return {name:'레이더',on,off,selectTroop,diagnostic:()=>radarLiveDiagnostic(env,state.diagnostic),state:()=>({...state})};
}
