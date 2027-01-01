import {inspectProfile} from './profile.js';
export function installDaily(env,nodes,tasks,radar,rewards,container){
  const clock=()=>Math.floor((Date.now()+28800000)/86400000);
  const options={}, trace=new Map();
  const settings=document.createElement('details');
  const title=document.createElement('summary');
  title.textContent='전체 자동화 포함 설정 · 소모 작업 기본 해제';
  settings.append(title);
  function option(name,checked){
    const label=document.createElement('label'), input=document.createElement('input');
    input.type='checkbox'; input.checked=checked;
    label.style.display='block'; label.append(input,' '+name);
    settings.append(label); options[name]=input;
  }
  let lastError='';
  const inPlace=new Set(['길드 과학 기부','VIP 상자','장바구니']);
  const baseActions=new Set(['일반 모집','스킬 모집','고급 모집','골드 수확','장식 세트']);
  function snapshot(name=''){
    const lines=[];
    for(const n of nodes(env)){
      const path=[n.parent?.parent?.name,n.parent?.name,n.name].join('/');
      const components=(n._components||[]).map(c=>env.cc.js.getClassName(c)).filter(k=>k&&!k.startsWith('cc.'));
      const b=n.getComponent?.(env.cc.Button), t=n.getComponent?.(env.cc.Toggle);
      const events=[...(b?.clickEvents||[]),...(t?.checkEvents||[])].map(e=>e.handler);
      const purpose=(n._components||[]).find(c=>env.cc.js.getClassName(c)==='openBuildingViewCell')?._nowData?.purpose;
      if(Number.isInteger(purpose))events.push('purpose='+purpose);
      if(!b&&!t&&!events.length&&!/vip|shop|mall|quest|recruit|daily|gold|gift|activity|panel|guild|alliance|union|tech|science|legion|league|decor|summon|harvest|building/i.test(n.name+' '+components.join(' ')))continue;
      lines.push(path+' '+components.join(',')+' '+(t?'T':'')+events.join(',')+(n.hasEventListener?.('click')?' *':''));
    }
    const priority=name.includes('모집')?/recruit|summon|draw|tavern|hero|purpose=|zhaomu/i:
      name==='골드 수확'?/gold|harvest|collect|purpose=/i:
      name==='장식 세트'?/decor|setshop|token|purpose=/i:
      name==='VIP 상자'||name==='장바구니'?/vip|shop|cart|mall|exchange/i:
      /guild|alliance|tech|science|union|legion|league|donate|research/i;
    const sorted=[...new Set(lines)].sort((a,b)=>Number(priority.test(b))-Number(priority.test(a)));
    return sorted.slice(0,100).join('\n').slice(0,5500);
  }
  function remember(name,reason){
    lastError=new Date().toLocaleTimeString('ko-KR')+' '+name+' · '+reason;
    try{lastError+='\n'+(trace.get(name)||'')+'\n'+snapshot(name);}catch{}
  }
  function errorControl(log,version){
    const copy=document.createElement('button'),manual=document.createElement('textarea');
    copy.type='button';
    copy.textContent='오류 내용 복사';
    copy.style.cssText='width:100%;margin:6px 0;padding:8px;background:#355d96;color:white;border:0;border-radius:6px;cursor:pointer';
    manual.hidden=true;manual.readOnly=true;manual.style.cssText='width:100%;height:110px';
    let feedback;
    copy.onclick=async()=>{
      let details=lastError;
      if(!details){try{details='현재 화면\n'+snapshot();}catch{}}
      const value=['TW '+version,details.slice(0,6500),log().slice(-2200)].join('\n');
      manual.hidden=true;
      try{await env.navigator.clipboard.writeText(value);copy.textContent='복사 완료';}
      catch{manual.value=value;manual.hidden=false;manual.select();copy.textContent='Ctrl+C로 복사';}
      clearTimeout(feedback);
      feedback=setTimeout(()=>{copy.textContent='오류 내용 복사';},1800);
    };
    return [copy,manual];
  }
  container.append(settings);
  function buttons(root,vipOnly=false){
    const cc=env.cc;
    return nodes(env,root).flatMap(n=>{
      const b=n.getComponent?.(cc.Button);
      const events=vipOnly?b?.clickEvents?.filter(e=>e.handler!=='playSound'):b?.clickEvents;
      if(!b||b.enabled===false||b.interactable===false||b.enabledInHierarchy===false||events?.length!==1||!events[0]?.handler)return [];
      return [{n,b,h:events[0].handler||''}];
    });
  }
  const single=a=>a.length===1?a[0]:null;
  const match=(rule,n)=>rule.test(n.name)||(n._components||[]).some(c=>rule.test(env.cc.js.getClassName(c)));
  const definitions=[
    ['길드 과학 기부',/^(?:btn(?:Alliance|Guild)(?:Tech|Science)|(?:Alliance|Guild)(?:Tech|Science)Btn)$/i,/^(?:Alliance|Guild)(?:Tech|Science)(?:Main)?Panel$/i,/^on(?:Click)?FreeDonate(?:Click)?$/i],
    ['VIP 상자',/^(?:btnVIP|vipBtn|IconVIP)$/i,/^VIP(?:Main)?Panel$/i,/^on(?:Click)?(?:DailyGift|DailyBox|GetDailyReward)(?:Click)?$/i],
    ['금융센터',/^(?:btnShop|btnMall|IconMall)$/i,/^(?:Shop|Mall|Store|FinanceCenter)(?:Main)?Panel$/i,/^on(?:Click)?(?:GetDailySupply|GetFreeReward|GetFreeGift)(?:Click)?$/i],
    ['장바구니',/^(?:btnShop|btnMall|IconMall)$/i,/^(?:Shop|Mall|Store|FinanceCenter)(?:Main)?Panel$/i,/^on(?:Free)?QuickExchangeClick$/],
    ['장식 세트',/^btnDecorationShop$/i,/^DecorationSetShopPanel$/i,/^on(?:GetFreeToken|FreeGift)Click$/i],
    ['패키지 상점',/^giftShopNodeNew$/i,/^(?:GiftShop|Package|GiftPack|Recharge)(?:Main)?Panel$/i,/^on(?:Click)?(?:GetFreeGift|GetFreeReward|GetDailySupply|GetFreeDiamond|GetFreeBox)(?:Click)?$/i],
    ['한정 이벤트',/^IconActivityFestival$/i,/^(?:Activity|LimitedActivity)Component$/,/^(?:onClickGetAllReward|onGetAllRewardClick|onGetFreeRewardClick|onClickFreeGift)$/i],
    ['정기 이벤트',/^IconActivityRegular$/,/^ActivityComponent$/,/^(?:onClickGetAllReward|onGetAllRewardClick|onGetFreeRewardClick)$/i],
    ...['일반 모집','스킬 모집','고급 모집'].map((name,i)=>[name,/^(?:btnRecruit|btnHeroRecruit)$/i,/^(?:Hero)?Recruit(?:Main)?Panel$/i,[/^onNormalFreeRecruitClick$/i,/^onSkillFreeRecruitClick$/i,/^onAdvanced(?:Free|Ticket)RecruitClick$/i][i]]),
    ['골드 수확',/^btnGoldHarvester$/i,/^GoldHarvesterPanel$/i,/^onFreeQuickHarvestClick$/i],
    ['일일 보상',/^icon$/,/^(?:DailyTask|TaskDaily|Task)(?:Main)?Panel$/i,/^on(?:Click)?(?:GetDailyReward|GetDailyBox|GetAllReward|GetTaskReward)(?:Click)?$/i]
  ];
  let account='', supplyUntil=0;
  const limited=new Set(['VIP 상자','일반 모집','스킬 모집','골드 수확','장바구니']);
  const period=(name,day=clock())=>name.startsWith('장식 세트')?Math.floor((day+3)/7):day;
  const keyFor=(name,who=account)=>'tw:auto:v1:'+who+':'+name;
  function readRecord(name,who=account){
    if(!who)return null;
    try{
      const data=JSON.parse(env.localStorage.getItem(keyFor(name,who)));
      if(data?.period===period(name))return data;
    }catch{}
    return null;
  }
  function saveRecord(name,status,who=account){
    if(!who)return false;
    const now=Date.now(),previous=readRecord(name,who);
    const row={period:period(name),at:now,status,count:(previous?.count||0)+(status==='done'?1:0)};
    try{
      env.localStorage.setItem(keyFor(name,who),JSON.stringify(row));
      return true;
    }catch{return false;}
  }
  async function identify(signal,report){
    account='';supplyUntil=0;
    report('수행 이력 · 내 프로필 확인');
    const nav=[env.TOPWAR_NAV,env.TOPWAR_CHARACTER_NAV].find(n=>typeof n?.inspectAccountBasicInfo==='function')||env.TOPWAR_NAV;
    let data;
    try{
      if(!nav?.closeOwnProfile&&!nav?.inspectAccountBasicInfo)throw Error('프로필 조회 기능 없음');
      try{data=await inspectProfile(env,nav,signal);}
      finally{
        if(!signal.aborted&&nav.findProfileRoot?.()&&nav.closeOwnProfile)await nav.closeOwnProfile();
      }
      signal.throwIfAborted();
      const a=data?.account;
      const server=String(a?.server??'').trim().match(/^S?\s*([1-9]\d*)$/i)?.[1];
      if(/^[1-9]\d*$/.test(a?.uid)&&server)account=server+':'+a.uid;
    }catch(e){signal.throwIfAborted();report('계정 식별 실패 · '+e.message);}
    supplyUntil=(readRecord('매일 보급')?.at||0)+60000;
    if(history.open)refreshHistory();
    if(!account)report('계정 미확인 · 횟수 제한 작업 보류');
  }
  const history=document.createElement('details'),header=document.createElement('summary'),body=document.createElement('div');
  header.textContent='계정별 수행 이력 · 한국시간 01시 초기화';
  history.append(header,body);container.append(history);
  function refreshHistory(){
    const names=[...limited,'고급 모집','매일 보급','특별 패키지','장식 세트 토큰','장식 세트 증정','한정 이벤트','정기 이벤트','일일 보상'];
    body.style.whiteSpace='pre-line';
    body.textContent=account?['S'+account,...names.map(name=>{
      const row=readRecord(name);
      return name+' · '+(row?(row.status==='pending'?'결과 확인 필요':row.count+'건 확인'):'기록 없음');
    })].join('\n'):'계정 미확인';
  }
  history.ontoggle=refreshHistory;

  async function run([name,entry,panel,action],signal,report,confirmed){
    const who=account;
    const guard=()=>signal.throwIfAborted();
    const wait=async(ms=600)=>{await new Promise(r=>setTimeout(r,ms));guard();};
    const key=x=>[x.n.parent?.name,x.n.name,x.h].join('/');
    const isGuild=name==='길드 과학 기부';
    const isVip=name==='VIP 상자';
    const controls=root=>buttons(root,isVip);
    const guildPanels=()=>nodes(env).filter(n=>n.name==='AllianceMainPanelNew'&&
      (n.getComponent?.('AllianceMainPanel')||n._components?.some(c=>env.cc.js.getClassName(c)==='AllianceMainPanel')));
    let guildRows=[],guildAdvice='';
    function guildEntry(panels){
      if(panels.length!==1){guildAdvice='길드 화면 중복';return null;}
      const items=buttons(panels[0]).filter(x=>x.h==='onAllianceFunctionClick'&&
        x.n.parent?.name==='content'&&x.n.parent.parent?.name==='view'&&/^\d+$/.test(x.n.name));
      const techId=/^(?:icon|btn|img|node|lab)?(?:alliance|guild|union|lianmeng)?(?:tech|technology|science|keji)(?:icon|btn|node|panel|main|old|new|\d)*$/i;
      const techLabel=/^(?:(?:길드|연맹)?(?:과학기술|과학|기술)|(?:alliance|guild|union)?(?:tech|technology|science)|(?:联盟|聯盟|同盟|連盟)?(?:科技|科学技術|科学|技術))$/i;
      guildRows=items.map(x=>{
        const event=x.b.clickEvents[0];
        const arg=String(event.customEventData??'').slice(0,48);
        const ids=new Set([arg]),labels=new Set();
        for(const n of nodes(env,x.n)){
          ids.add(n.name);
          const sprite=env.cc.Sprite&&n.getComponent?.(env.cc.Sprite)?.spriteFrame;
          if(sprite)ids.add(sprite.name||sprite._name);
          for(const c of n._components||[]){
            const type=env.cc.js.getClassName(c);
            if(type&&!type.startsWith('cc.'))ids.add(type);
            if(/^(?:cc\.)?(?:Label|RichText)$/.test(type)&&typeof c.string==='string')
              labels.add(c.string.replace(/<[^>]*>/g,'').trim().slice(0,32));
          }
        }
        const names=[...ids].filter(Boolean);
        const byId=names.some(v=>techId.test(String(v).replace(/[_ -]/g,'')));
        const byLabel=[...labels].some(v=>techLabel.test(v.replace(/\s/g,'')));
        return {x,byId,byLabel,info:('#'+x.n.name+' arg='+arg+' '+[...labels].join('|')+' '+names.join(' ')).slice(0,190)};
      });
      const matches=guildRows.filter(row=>row.byId||row.byLabel);
      guildAdvice=matches.length>1?'과학 기술 후보 중복':'길드 메뉴 진입 후 과학 기술 입구 미확인';
      return single(matches)?.x;
    }
    trace.delete(name);
    const recordFailure=(reason,scope)=>{
      const rows=buttons(scope).filter(x=>scope||/vip|shop|mall|recruit|guild|alliance|task|tech|activity|pack|gold|harvest|decor|gift|draw|science|summon/i.test(key(x)));
      const details=[...new Set(rows.map(key))].slice(0,28).join('\n');
      trace.set(name,[reason,...guildRows.map(r=>r.info),details].join('\n'));
      throw Error(reason+' · 진단 확인');
    };
    const direct={
      '패키지 상점':'giftShopNodeNew/giftShopNodeNew/openGiftShop',
      '금융센터':'giftShopNodeNew/giftShopNodeNew/openGiftShop',
      '일일 보상':'btnNode/desc/CompleteTask',
      '정기 이벤트':'rightIconsPanel/IconActivityRegular/onClick',
      '한정 이벤트':'rightIconsPanel/IconActivityFestival/onClick'
    };
    function marker(){
      const list=nodes(env);
      if(name==='패키지 상점'||name==='금융센터')return single(list.filter(n=>n.name==='prefabGiftShop'&&n.getComponent?.('GiftShopComponent')));
      if(name==='일일 보상')return single(list.filter(n=>n.name==='prefabQuestPanel'&&n.getComponent?.('QuestComponent')));
      return single(list.filter(n=>match(panel,n)));
    }
    const find=marker;
    const menuHandlers={
      '길드 과학 기부':/^(?:on)?(?:open|show)(?:Alliance|Guild)(?:Tech|Science)(?:Main)?(?:Panel)?$/i,
      'VIP 상자':/^(?:on)?(?:open|show)Vip(?:Main)?Panel$/i,
      '장바구니':/^(?:on)?(?:open|show)(?:ShoppingCart|FinanceCenter)(?:Panel)?$/i,
      '골드 수확':/^(?:on)?(?:open|show)GoldHarvester(?:Panel)?$/i,
      '장식 세트':/^(?:on)?(?:open|show)DecorationSetShop(?:Panel)?$/i
    };
    const menuHandler=name.endsWith('모집')?/^(?:on)?(?:open|show)(?:Hero)?Recruit(?:Main)?Panel$/i:menuHandlers[name];
    const dot=n=>nodes(env,n).some(v=>/hongdian|redpoint|reddot|redtip/i.test(v.name+' '+(v.getComponent?.(env.cc.Sprite)?.spriteFrame?.name||'')));
    const marked=id=>nodes(env,root).some(n=>n.name===id&&n.parent?.name==='toggleContainer'&&dot(n));
    const permitted=x=>{
      const k=key(x);
      if(name==='일일 보상')return /^boxLayoutNode\/[0-3]\/boxBtnClick$/.test(k)&&dot(x.n);
      if(name==='금융센터'||name==='패키지 상점'){
        if(k==='nodeTop/btnGetFreeReward/onBtnGetFreeReward')return Date.now()>=supplyUntil&&x.n.parent.parent?.name==='SUPPLY_GIFT'&&marked('SUPPLY_GIFT');
        if(k==='bgtop_PreferentialGift/detailBtn2/onClickGetFreeGift')return name==='패키지 상점'&&marked('PREFERENTIAL_GIFT');
        return false;
      }
      if(isVip)return k==='rewardNode/btnReward/onRewardClick';
      if(name==='고급 모집')return x.h==='onAdvancedFreeRecruitClick';
      return action.test(x.h);
    };
    const click=x=>{
      guard();
      if(!x||x.n.activeInHierarchy===false||x.b.interactable===false)throw Error('버튼 상태 변경');
      env.cc.Component.EventHandler.emitEvents(x.b.clickEvents,{target:x.n,currentTarget:x.n});
    };
    let root=find();
    if(!root&&nodes(env).some(n=>n.name==='MainGiftCenterPanel')){
      const dismiss=single(buttons().filter(x=>key(x)==='MainGiftCenterPanel/BtnBack/onCloseClick'));
      if(dismiss){click(dismiss);await wait();}
      else throw Error('시작 팝업 닫기 버튼 미확인');
      guard();
      if(nodes(env).some(n=>n.name==='MainGiftCenterPanel'))throw Error('시작 팝업 닫기 실패');
    }
    if(!root){
      const entrance=()=>{
        if(isGuild){
          const panels=guildPanels();
          if(panels.length)return guildEntry(panels);
        }
        const links=menuHandler?controls().filter(x=>menuHandler.test(x.h)):[];
        if(links.length)return single(links);
        const candidates=controls().filter(x=>direct[name]?key(x)===direct[name]:
          entry.test(x.n.name)&&/click|open|show/i.test(x.h)&&
          !/buy|pay|purchase|exchange|donate|draw|claim|reward|free|cost|harvestnow|recruitnow/i.test(x.h));
        if(candidates.length)return single(candidates);
        if(name!=='VIP 상자')return null;
        const vip=single(nodes(env).filter(n=>/^vipNode$/i.test(n.name)&&
          (n.getComponent?.('vipNode')||n._components?.some(c=>/^vipNode$/i.test(env.cc.js.getClassName(c))))));
        if(!vip)return null;
        const touch=vip.hasEventListener?.('touchend')?vip:single(nodes(env,vip).filter(n=>
          n.hasEventListener?.('touchend')&&!n.getComponent?.(env.cc.Button)));
        return touch?{touch}:null;
      };
      report(name+' · 입구 확인');
      let e=entrance();
      for(let i=0;i<5&&!root&&!e;i++){await wait(250);root=find();if(!root)e=entrance();}
      if(!root&&!e&&!inPlace.has(name)&&env.TOPWAR_NAV?.goto&&env.TOPWAR_NAV.detect?.()?.state!=='BASE'){
        report(name+' · 기지에서 입구 재확인');
        guard();
        const base=await env.TOPWAR_NAV.goto('BASE',{timeout:15000});
        guard();
        if(!base?.ok)recordFailure('기지 진입 미확인');
        for(let i=0;i<12&&!root&&!e;i++){await wait(250);root=find();if(!root)e=entrance();}
      }
      if(!root&&!e&&name==='길드 과학 기부'){
        if(guildPanels().length)recordFailure(guildAdvice||'길드 기능 목록 미확인');
        const menus=buttons().filter(x=>
          (key(x)==='btnAlliance/btnAlliance/onClick'&&x.n.parent?.parent?.name==='btnAlliance'&&
           x.n.parent.parent.parent?.name==='RightBottom')||
          (/^(?:btnAlliance|btnGuild|allianceBtn|guildBtn)$/i.test(x.n.name)&&
           /^(?:on)?(?:Open|Show|Click)(?:Alliance|Guild)(?:Main|Panel)?(?:Click)?$/i.test(x.h)));
        if(menus.length!==1)recordFailure(menus.length?'길드 입구 중복':'길드 입구 미확인');
        report('길드 메뉴 · 과학 기술 입구 확인');
        click(menus[0]);
        for(let i=0;i<16&&!root&&!e;i++){await wait(250);root=find();if(!root)e=entrance();}
        if(!root&&!e)recordFailure(guildAdvice||'길드 메뉴 진입 후 과학 기술 입구 미확인');
      }
      if(!root&&!e&&baseActions.has(name)){
        const cells=()=>nodes(env).flatMap(n=>n._components||[]).filter(c=>env.cc.js.getClassName(c)==='openBuildingViewCell');
        if(!cells().length){
          const daily=single(nodes(env).flatMap(n=>n._components||[]).filter(c=>
            env.cc.js.getClassName(c)==='DailyQuestNodeComponent'&&typeof c.showDailyQuest==='function'));
          if(daily){
            report(name+' · 일일 임무 이동 경로 확인');
            guard();daily.showDailyQuest();
            for(let i=0;i<12&&!root&&!e;i++){await wait(250);root=find();if(!root)e=entrance();}
          }
        }
        if(!root&&!e&&cells().length)recordFailure('일일 임무 이동 대상 ID 미확인');
      }
      if(!root&&!e)recordFailure('입구 미확인');
      if(!root){
        guard();
        if(e.touch)e.touch.emit('touchend',{target:e.touch,currentTarget:e.touch,stopPropagation(){}});
        else {
          if(isGuild&&e.h==='onAllianceFunctionClick'){
            await wait(350);
            if(guildEntry(guildPanels())?.n!==e.n)recordFailure('과학 기술 메뉴 변경');
            report('길드 과학 기술 · 메뉴 #'+e.n.name+' 진입');
          }
          click(e);
        }
        for(let i=0;i<16&&!root;i++){await wait(300);root=find();}
      }
    }
    if(!root)recordFailure('화면 미확인');
    await wait();
    if(name.endsWith('모집')&&!buttons(root).some(permitted)){
      const mode={'일반 모집':'normal','고급 모집':'advanced','스킬 모집':'skill'}[name];
      const switches=nodes(env,root).flatMap(n=>{
        const toggle=n.getComponent?.(env.cc.Toggle);
        if(!toggle||toggle.interactable===false||toggle.enabled===false)return [];
        const events=toggle.checkEvents||[];
        if(events.length!==1||!/^on(?:Click|Select|Change)?Recruit(?:Tab|Toggle)(?:Click|Change)?$/i.test(events[0].handler))return [];
        const label=String(n.name||'').toLowerCase();
        return [mode+'recruittab',mode+'recruittoggle','tab'+mode+'recruit','toggle'+mode+'recruit'].includes(label)?[toggle]:[];
      });
      const tab=single(switches);
      if(tab&&!tab.isChecked&&typeof tab.check==='function'){
        guard();tab.check();
        for(let i=0;i<10;i++){await wait(200);if(find()!==root)recordFailure('모집 화면 변경');if(tab.isChecked&&buttons(root).some(permitted))break;}
        if(!tab.isChecked)recordFailure('모집 탭 전환 미확인',root);
      }
    }
    const main=root._components?.find(c=>c._toggleHandlerByActivityId);
    const map=main?._toggleHandlerByActivityId;
    const tabs=map&&['정기 이벤트','한정 이벤트'].includes(name)?Array.from(map instanceof Map?map:Object.entries(map)):[];
    const groups=new Map();
    if(name==='금융센터'||name==='패키지 상점'){
      for(let i=0;i<8;i++){
        const visibleTabs=nodes(env,root).filter(n=>n.parent?.name==='toggleContainer'&&n.getComponent?.('GiftShopToggleCellComponent'));
        if(visibleTabs.some(n=>n.name==='SUPPLY_GIFT')&&(name==='금융센터'||visibleTabs.some(n=>n.name==='PREFERENTIAL_GIFT')))break;
        await wait(200);
        guard();
        if(find()!==root)throw Error('상점 화면 변경');
      }
      for(const id of name==='금융센터'?['SUPPLY_GIFT']:['SUPPLY_GIFT','PREFERENTIAL_GIFT']){
        if(id==='PREFERENTIAL_GIFT'&&readRecord('특별 패키지'))continue;
        if(id==='SUPPLY_GIFT'&&Date.now()<supplyUntil)continue;
        const node=single(nodes(env,root).filter(n=>n.parent?.name==='toggleContainer'&&n.name===id&&n.getComponent?.('GiftShopToggleCellComponent')));
        if(!node)continue;
        tabs.push([id,{toggleComponent:node.getComponent(env.cc.Toggle)}]);
      }
      if(!tabs.length)recordFailure('보급 탭 미확인',root);
    }
    if(!tabs.length&&['장바구니','한정 이벤트','정기 이벤트'].includes(name)&&
       !(name==='장바구니'&&buttons(root).some(x=>action.test(x.h)))){
      for(const n of nodes(env,root)){
        const t=n.getComponent?.(env.cc.Toggle);
        if(!t||t.interactable===false||!/(tab|menu|toggle)/i.test(n.name+n.parent?.name))continue;
        const key=t.toggleGroup||n.parent;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(t);
      }
      const group=single([...groups.values()].filter(g=>g.length>1&&g.some(t=>t.isChecked)));
      for(const t of group||[])tabs.push([t.node.name,{toggleComponent:t}]);
    }
    let count=0, missed=0, visited=0;
    const live=()=>{guard();if(find()!==root)throw Error('화면 변경 · 재확인 필요');};
    for(const [id,link] of tabs.length?tabs:[[null,null]]){
      live();
      const t=link?.toggleComponent;
      if(link){
        if(!t||t.interactable===false||t.node?.activeInHierarchy===false){missed++;continue;}
        if(!t.isChecked){
          if(t.check)t.check();else t.isChecked=true;
          if(t.node.parent?.name==='toggleContainer'){
            await wait(550);live();
            if(!nodes(env,root).some(n=>n.parent?.name==='viewParentNode'&&n.name===id)&&t.node.hasEventListener?.('click'))t.node.emit('click',t);
          }
        }
        await wait(850);live();
        if(t.node.parent?.name==='toggleContainer'&&!nodes(env,root).some(n=>n.parent?.name==='viewParentNode'&&n.name===id)){missed++;continue;}
        if(!t.isChecked||(main&&['정기 이벤트','한정 이벤트'].includes(name)&&String(main._curShowActivityId)!==String(id))){missed++;continue;}
      }
      visited++;
      report(name+' · '+String(id??'현재 화면')+' 확인 중');
      const targets=()=>controls(root).filter(x=>permitted(x)&&
        !(id==='SUPPLY_GIFT'&&x.h!=='onBtnGetFreeReward')&&
        !(id==='PREFERENTIAL_GIFT'&&x.h!=='onClickGetFreeGift')&&
        !/buy|pay|purchase|chargeBtn|advert|watchAd|cost|price/i.test(x.n.name)&&
        !(supplyUntil>Date.now()&&/DailySupply/i.test(x.h)));
      const seen=new Set();
      if(!['한정 이벤트','정기 이벤트','일일 보상'].includes(name)){
        for(let j=0;j<(isVip?16:6)&&!targets().length;j++){await wait(250);live();}
        if(isVip&&!targets().length){
          const box=single(nodes(env,root).filter(n=>n.name==='btnReward'&&n.parent?.name==='rewardNode'));
          const b=box?.getComponent?.(env.cc.Button);
          if(b?.interactable===false&&b.clickEvents?.some(e=>e.handler==='onRewardClick'))return 'VIP 상자 · 수령 버튼 비활성';
          recordFailure('VIP 상자 버튼 미확인',root);
        }
      }
      for(let i=0;i<32;i++){
        live();
        const list=targets().filter(x=>!seen.has(x.n));
        if(!list.length)break;
        const x=name==='장식 세트'?list.find(y=>y.h==='onGetFreeTokenClick')||list[0]:list[0];
        if(list.filter(y=>y.h===x.h&&y.n.name===x.n.name).length>1||
           (list.length>1&&['장바구니','골드 수확','일반 모집','스킬 모집','고급 모집','길드 과학 기부','VIP 상자'].includes(name))){
          recordFailure('동작 후보 중복 · 실행 보류',root);
        }
        seen.add(x.n);
        if(name==='장바구니'&&x.h!=='onFreeQuickExchangeClick')recordFailure('빠른 교환 비용 미확인 · 보류',root);
        const advancedData=()=>root._components?.find(c=>c._data?.todayAdvancedRecruitCount!=null)?._data;
        let advancedBefore;
        if(name==='고급 모집'){
          const data=advancedData();
          if(!Number.isInteger(data?.todayAdvancedRecruitCount))return '고급 모집 진행도 미확인 · 보류';
          const event=data.activeEvent;
          const target=event?.type==='militarySupply'?15:0;
          const progress=event?.advancedRecruitCount;
          if(data.todayAdvancedRecruitCount<0||target&&(!Number.isInteger(progress)||progress<0))return '이벤트 진행도 미확인 · 보류';
          const remaining=Math.max(2-data.todayAdvancedRecruitCount,target?target-progress:0);
          report('고급 모집 · 오늘 '+data.todayAdvancedRecruitCount+'/2'+(target?' · 이벤트 '+progress+'/'+target:'')+' · 남은 '+Math.max(remaining,0)+'회');
          if(remaining<=0)return '고급 모집 목표 충족';
          advancedBefore=data.todayAdvancedRecruitCount;
          if(x.h!=='onAdvancedFreeRecruitClick'||!Number.isInteger(data.freeAdvancedRecruitCount)||data.freeAdvancedRecruitCount<1)return '목표까지 '+remaining+'회 · 무료 모집 없음 · 모집권 소모 보류';
        }
        const record=x.h==='onBtnGetFreeReward'?'매일 보급':x.h==='onClickGetFreeGift'?'특별 패키지':
          name==='장식 세트'?(x.h==='onGetFreeTokenClick'?'장식 세트 토큰':'장식 세트 증정'):name;
        const actionPeriod=period(record);
        const beforeOverlay=nodes(env).some(n=>n.name==='rewardOutPanel');
        if(beforeOverlay)recordFailure('다른 보상 창 열림',root);
        const restricted=limited.has(record)||record.startsWith('장식 세트')||record==='특별 패키지';
        const prior=readRecord(record,who);
        if(prior?.status==='pending')return record+' 이전 실행 결과 미확인 · 중복 방지';
        if(restricted&&prior)continue;
        if(name==='장식 세트'&&record==='장식 세트 증정'&&readRecord('장식 세트 토큰',who)?.status!=='done')return '장식 세트 토큰 수령 확인 필요';
        if(isVip&&!who){
          if(!dot(x.n.parent))return 'VIP 상자 · 계정 미확인 및 수령 표시 없음';
        }else if((restricted||name==='고급 모집')&&!saveRecord(record,'pending',who))return '계정 이력 기록 실패 · 실행 보류';
        report(x.n.name+'/'+x.h+' 확인 중');
        click(x);await wait(900);
        if(isVip){
          for(let j=0;j<14&&!nodes(env).some(n=>n.name==='rewardOutPanel');j++){
            live();
            if(j>=4&&!targets().some(y=>y.n===x.n))break;
            await wait(250);
          }
        }
        const overlay=single(nodes(env).filter(n=>n.name==='rewardOutPanel'));
        if(overlay){
          const close=single(controls(overlay).filter(y=>y.n.name==='closeNode'&&y.h==='onMaskCloseClick'));
          if(close){
            click(close);await wait();
            if(isVip)for(let j=0;j<10&&nodes(env).includes(overlay);j++)await wait(150);
          }
        }
        live();
        if(nodes(env).some(n=>n.name==='rewardOutPanel'))throw Error('보상 창 닫기 미확인');
        if(name==='고급 모집'?advancedData()?.todayAdvancedRecruitCount!==advancedBefore+1:
          !overlay&&targets().some(y=>y.n===x.n&&y.h===x.h)){
          missed++;
          if(isVip)recordFailure('VIP 상자 수령 결과 미확인',root);
          report(x.h+' 결과 미확인 · 다음 탭');
          break;
        }
        confirmed();count++;
        if(period(record)===actionPeriod)saveRecord(record,'done',who);
        if(history.open)refreshHistory();
        if(/DailySupply|onBtnGetFreeReward/i.test(x.h))supplyUntil=Date.now()+60000;
        if(limited.has(name))return '수령 확인';
        if(name==='고급 모집'){
          const data=advancedData();
          if(data?.todayAdvancedRecruitCount>advancedBefore&&data.freeAdvancedRecruitCount>0&&count<15)seen.delete(x.n);
        }
      }
    }
    if(!count&&!['한정 이벤트','정기 이벤트','일일 보상'].includes(name)){
      const preview=buttons(root).map(key).slice(0,25).join('\n');
      trace.set(name,preview);
      remember(name,'활성 보상 또는 동작 미확인');
    }
    return '조회 '+visited+'개 · 수령 확인 '+count+'건 · 미확인 '+missed+'개'+(!count?' · 활성 대상 없음 또는 식별 필요':'');
  }
  async function closeVip(signal){
    const panels=()=>nodes(env).filter(n=>match(/^VIP(?:Main)?Panel$/i,n));
    if(panels().length>1)throw Error('VIP 창 중복');
    const panel=single(panels());
    if(!panel)return;
    const pause=async()=>{await new Promise(r=>setTimeout(r,150));signal.throwIfAborted();};
    for(let i=0;i<12;i++){
      signal.throwIfAborted();
      if(!panels().length)return;
      if(single(panels())!==panel)throw Error('VIP 창 변경');
      if(nodes(env).some(n=>n.name==='rewardOutPanel'))throw Error('VIP 보상 창 닫기 미확인');
      let scope=panel;
      for(let p=panel.parent;p&&p.name!=='PopLayer';p=p.parent){
        if(/^UIFrameScreen/.test(p.name)){scope=p;break;}
      }
      const inside=new Set(nodes(env,panel));
      const candidates=nodes(env,scope).filter(n=>{
        if(n.parent!==scope&&!inside.has(n))return false;
        const b=n.getComponent?.(env.cc.Button);
        return /^(close|btnClose|closeBtn|btnBack|back)$/i.test(n.name)&&b?.enabled!==false&&
          b?.enabledInHierarchy!==false&&b?.interactable!==false&&
          b?.clickEvents?.some(e=>/^(close|closeBtnClick|onCloseClick|onBtnCloseClick|onBackClick|back)$/i.test(e.handler))&&
          b.clickEvents.every(e=>/^(close|closeBtnClick|closeBtnActiveClick|onCloseClick|onBtnCloseClick|onBackClick|back|playSound)$/i.test(e.handler));
      });
      if(candidates.length>1)throw Error('VIP 창 닫기 버튼 중복');
      if(candidates.length){
        const n=candidates[0];
        env.cc.Component.EventHandler.emitEvents(n.getComponent(env.cc.Button).clickEvents,{target:n,currentTarget:n});
        for(let j=0;j<16&&panels().includes(panel);j++)await pause();
        if(panels().length)throw Error('VIP 창 닫기 미확인');
        return;
      }
      await pause();
    }
    const nav=[env.TOPWAR_NAV,env.TOPWAR_CHARACTER_NAV].find(v=>typeof v?.closeSalePanelByName==='function');
    if(nav&&single(panels())===panel)await nav.closeSalePanelByName(panel.name,{timeout:2500});
    if(panels().length)throw Error('VIP 창 닫기 미확인');
  }
  function make(def){
    const name=def[0];
    let controller,next=0,day=-1,lastAccount;
    const s={enabled:false,idle:true,count:0,unconfirmed:0,message:'대기'};
    return {name,timeout:360000,holdOnUnconfirmed:limited.has(name)||name==='고급 모집',
      needed:()=>!((limited.has(name)&&readRecord(name))||readRecord(name)?.status==='pending')&&
        (lastAccount!==account||day!==clock()||Date.now()>=next),
      state:()=>({...s}),off(reason='중지'){controller?.abort();s.enabled=false;s.message=reason;},
      async on({sequential=false}={}){
        if(s.enabled)return;
        controller=new AbortController();
        const {signal}=controller;
        Object.assign(s,{enabled:true,idle:false,failed:false,message:'확인 중'});
        const report=m=>{if(!signal.aborted)s.message=m;};
        const start=s.count;
        try{
          if(!sequential&&name!=='길드 과학 기부')await identify(signal,report);
          signal.throwIfAborted();
          const previous=readRecord(name);
          if(name==='VIP 상자'&&!account){
            report('VIP 상자 · 게임 내 수령 표시 확인');
            report(await run(def,signal,report,()=>s.count++));
          }
          else if((limited.has(name)||name==='고급 모집'||name==='장식 세트')&&!account)throw Error('계정 미확인 · 실행 보류');
          else if(previous?.status==='pending')report('이전 실행 결과 미확인 · 중복 방지');
          else if(limited.has(name)&&previous)report('오늘 처리 완료 · 중복 방지');
          else report(await run(def,signal,report,()=>s.count++));
        }catch(e){if(!signal.aborted){s.failed=true;remember(name,e.message);}report(e.message);}
        if(signal.aborted)return;
        try{
          const closeName={'한정 이벤트':'prefabActivityNew','정기 이벤트':'prefabActivityNew','패키지 상점':'prefabGiftShop','금융센터':'prefabGiftShop','VIP 상자':'VipMainPanel','일일 보상':'prefabQuestPanel'}[name];
        if(name==='VIP 상자')await closeVip(signal);
        else if(closeName&&nodes(env).some(n=>n.name===closeName)){
          const active=()=>nodes(env).some(n=>n.name===closeName);
          const frameName=closeName==='prefabActivityNew'?'UIFrameScreenNoMask':closeName;
          const frame=single(nodes(env).filter(n=>n.name===frameName&&n.parent?.name==='PopLayer'&&nodes(env,n).some(v=>v.name===closeName)));
          const close=frame&&single(nodes(env,frame).filter(n=>n.name==='CLOSE'&&n.parent===frame));
          const b=close?.getComponent?.(env.cc.Button);
          if(b?.interactable!==false&&b?.clickEvents?.some(e=>e.handler==='close')&&b.clickEvents.every(e=>/^(close|closeBtnClick|closeBtnActiveClick)$/.test(e.handler))){
            env.cc.Component.EventHandler.emitEvents(b.clickEvents,{target:close,currentTarget:close});
            await new Promise(r=>setTimeout(r,600));
            signal.throwIfAborted();
          }
          if(active()){
            const nav=[env.TOPWAR_NAV,env.TOPWAR_CHARACTER_NAV].find(v=>typeof v?.closeSalePanelByName==='function');
            if(nav)await nav.closeSalePanelByName(closeName,{timeout:2500});
            signal.throwIfAborted();
          }
          if(active()&&!inPlace.has(name)){
            await env.TOPWAR_NAV.goto('WORLD',{timeout:15000});
            signal.throwIfAborted();
          }
          if(active())throw Error(s.message+' · 창 닫기 미확인');
          signal.throwIfAborted();
        }
        if(!inPlace.has(name)&&!closeName&&!s.failed&&!s.message.startsWith('입구 미확인')&&env.TOPWAR_NAV.detect()?.state!=='WORLD'&&!((await env.TOPWAR_NAV.goto('WORLD',{timeout:15000}))?.ok))throw Error('월드 복귀 실패');
        }catch(e){if(!signal.aborted){s.enabled=false;s.idle=true;s.failed=true;s.message=e.message;s.unconfirmed++;remember(name,e.message);}return;}
        if(signal.aborted)return;
        lastAccount=account;day=clock();
        next=s.count>start&&limited.has(name)&&readRecord(name)?.status==='done'?Infinity:Date.now()+300000;
        s.idle=true;s.enabled=sequential;
      }};
  }
  const extras=definitions.map(make);
  const gather=tasks.find(t=>t.name==='채집');
  if(gather){
    const previous=gather.needed;
    gather.needed=()=>{
      if(previous?.()===false)return false;
      const ui=single(nodes(env).flatMap(n=>n._components||[]).filter(c=>
        c.myMarchLabel&&Array.isArray(c.cells)&&env.cc.js.getClassName(c)==='NWorldMapUIMyMarchComponent'));
      const ratio=String(ui?.myMarchLabel?.string||'').replace(/<[^>]*>/g,'').match(/(\d+)\s*\/\s*(\d+)/);
      // Unknown ratios are checked again by the task.
      return !ratio||!Number(ratio[2])||Number(ratio[2])>Number(ratio[1]);
    };
  }
  let managed=false, due=0;
  const adapter={name:radar.name,holdOnUnconfirmed:true,timeout:600000,needed:()=>Date.now()>=due,
    on(){managed=true;radar.on();},
    off(reason){managed=false;due=Date.now()+300000;if(radar.state().enabled)radar.off(reason);},
    state(){const s=radar.state();return {...s,enabled:managed||s.enabled,idle:!s.enabled,count:managed?s.count:0,failed:managed&&!s.enabled&&!/수행할 임무 없음 · 레이더 종료$/.test(s.message),unconfirmed:managed&&!s.enabled?s.unconfirmed:0};}};
  tasks.splice(3,0,adapter);
  tasks.splice(tasks.length-2,1,...extras);
  for(const t of tasks)option(t.name,!extras.includes(t)||['정기 이벤트','한정 이벤트','일일 보상','패키지 상점','VIP 상자'].includes(t.name));
  option('길드지원',true);
  return {identify,stop(reason){for(const t of [...extras,rewards])if(t.state().enabled)t.off(reason);},selected:name=>options[name]?.checked,extras:[...extras,rewards],
    rows:[...extras,rewards].map((task,i)=>[task.name,task.name,task,'daily'+i]),
    trace,errorControl};
}
