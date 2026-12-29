import {sceneNodes} from '../gather-facility/runtime.js';

const visible=n=>n?.activeInHierarchy===true && n.isValid!==false;
const comps=n=>n?._components||[];
const text=n=>comps(n).flatMap(c=>typeof c?.string==='string'?[c.string.replace(/<[^>]+>|\s/g,'')]:[]).filter(Boolean);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const kind=(env,c)=>env.cc.js?.getClassName?.(c)||'';
const iconKey=c=>c.key||[c._data?.showUIType,c._data?.icon,c.icon?.spriteFrame?.name].filter(Boolean).join('|');
const mineIcon=/초능력광맥|(?:enigma|psionic|superpower|power|special|realm|domain|beast|energy|ability|crystal|psychic).{0,24}(?:mine|mining|vein|ore|treasure)|(?:mine|vein).{0,15}enigma|orevein|minevein/i;
const guild=/guild|alliance|길드|연맹/i;
function guildControl(env,n){
  return !!ancestor(n,p=>{
    const b=p.getComponent?.(env.cc.Button);
    return guild.test(p.name)||text(p).some(t=>/^(길드|연맹)$/.test(t))||
      b?.clickEvents?.some(e=>guild.test(e.handler)||guild.test(e.component));
  },3);
}
function hitsGuild(env,x,y){
  const size=env.cc.view?.getVisibleSize?.();
  if(!size)return false;
  const origin=env.cc.view.getVisibleOrigin?.()||{x:0,y:0};
  const point={x:origin.x+size.width*x,y:origin.y+size.height*(1-y)};
  return sceneNodes(env).some(n=>{
    if(!n.getBoundingBoxToWorld || !(n.getComponent?.(env.cc.Button)||text(n).some(t=>/^(길드|연맹)$/.test(t))))return false;
    if(!guildControl(env,n))return false;
    const box=n.getBoundingBoxToWorld();
    return point.x>=box.x-8&&point.x<=box.x+box.width+8&&point.y>=box.y-8&&point.y<=box.y+box.height+8;
  });
}
const activity=c=>typeof c?.onBtnClick==='function' && (c._activityId || c._data?.showUIType || c._data?.icon);
function candidate(env,n){
  const c=comps(n).find(c=>typeof c?.onBtnClick==='function'&&(kind(env,c)==='NWorldUIActBtn'||activity(c)));
  if(c)return guild.test(iconKey(c))||guildControl(env,n)?null:c;
  const b=button(env,n);
  if(!b)return;
  const event=b.clickEvents[0];
  if(!/open|click|enter|show|jump/i.test(event.handler))return;
  const sprite=sceneNodes(env,n).flatMap(comps).map(x=>x.spriteFrame?.name||x.spriteFrame?._name).filter(Boolean).slice(0,3);
  const key=[event.component,event.handler,n.name,...sprite].join('|');
  if(guild.test(key)||guildControl(env,n)||(!sprite.length&&!mineIcon.test(key)))return;
  return {node:n,key,onBtnClick:()=>press(env,n)};
}
const title='초능력광맥';
const countPattern=/^(?:영역보물찾기)?([0-6])\/6$/;
function ancestor(n,fn,limit=7){
  for(let p=n;p&&limit--;p=p.parent) if(fn(p))return p;
}
function button(env,n){
  const b=n?.getComponent?.(env.cc.Button);
  return b && b.enabled!==false && b.interactable!==false && b.enabledInHierarchy!==false &&
    b.clickEvents?.length===1 && !/attack|buy|purchase|gem|speedup|recall/i.test(b.clickEvents[0].handler||'') ? b:null;
}
function press(env,node){
  const b=button(env,node);
  if(!visible(node)||!b||guildControl(env,node))throw Error('버튼 상태 변경');
  env.cc.Component.EventHandler.emitEvents(b.clickEvents,{target:node,currentTarget:node});
}
export function observeVein(env){
  const nodes=sceneNodes(env), entries=[],icons=[],cache=new Map();
  // Index visible text once; avoid combining labels from unrelated rows.
  for(const n of nodes){
    const entry=candidate(env,n);
    if(entry && (!entry.key || iconKey(entry)===learned || mineIcon.test(entry.key)))icons.push(entry);
    for(const word of text(n)){
      const e={n,word};entries.push(e);
      for(let p=n,i=0;p&&i<9;p=p.parent,i++){
        if(!cache.has(p))cache.set(p,[]);
        cache.get(p).push(e);
      }
    }
  }
  const at=p=>cache.get(p)||[];
  const has=(p,word)=>at(p).some(e=>e.word===word);
  const label=w=>entries.find(e=>e.word===w)?.n;
  const panelFor=n=>ancestor(n,p=>comps(p).some(c=>c?.ownerDialogFrame&&typeof c.close==='function')||
    /(?:Panel|Popup|Pop|Dialog)(?:New)?$/i.test(p.name));
  const panel=panelFor(label(title))||ancestor(label(title),p=>has(p,'월드광맥')&&has(p,'내광맥'))||panelFor(label('월드광맥'));
  const header=entries.find(e=>e.word.includes('영역보물찾기'));
  let used=null;
  if(header){
    for(let p=header.n,i=0;p&&i<4;i++,p=p.parent){
      const nearby=at(p);
      if(nearby.some(e=>/^행군/.test(e.word)) && !header.word.match(countPattern))break;
      if(nearby.some(e=>/^(?:영역보물찾기)?6\/6$/.test(e.word))){used=6;break;}
      const ratios=nearby.map(e=>e.word.match(countPattern)).filter(Boolean);
      if(!ratios.length && nearby.length<=5){
        const assembled=nearby.map(e=>e.word).reverse().join('').match(countPattern);
        if(assembled)ratios.push(assembled);
      }
      if(ratios.length===1){used=Number(ratios[0][1]);break;}
      if(ratios.length>1)break;
    }
  }
  const rows=[];
  if(panel)for(const item of at(panel).filter(e=>e.word==='이동')){
    const go=ancestor(item.n,n=>button(env,n),4);
    const row=ancestor(item.n,p=>p!==panel && at(p).filter(e=>e.word==='이동').length===1 &&
      has(p,'채굴가능') && at(p).some(e=>/\d+:\d\d:\d\d/.test(e.word)),7);
    if(!go||!row)continue;
    const words=at(row).map(e=>e.word);
    const duration=words.join(' ').match(/(\d+):(\d\d):(\d\d)/);
    const seconds=Number(duration[1])*3600+Number(duration[2])*60+Number(duration[3]);
    if(seconds<=0)continue;
    const key=words.filter(w=>!w.includes(':')&&!/^(移动|이동|채굴가능)$/.test(w)).sort().join('|')+
      ':'+Math.round((Date.now()/1000+seconds)/10);
    rows.push({go,seconds,key});
  }
  const mine=entries.filter(e=>e.word==='채굴하기');
  const popup=mine.length===1 && ancestor(mine[0].n,p=>at(p).some(e=>/발견한광맥|초능력.*광맥|채굴종료후획득가능/.test(e.word)));
  const dig=popup && ancestor(mine[0].n,n=>button(env,n),4);
  const tab=ancestor(label('월드광맥'),p=>env.cc.Toggle&&p.getComponent?.(env.cc.Toggle)||button(env,p),5);
  return {icons,used,header:!!header,panel,tab,rows:rows.sort((a,b)=>b.seconds-a.seconds),dig,
    popup:popup && (panelFor(mine[0].n)||popup),short:entries.some(e=>/광맥잔여시간부족/.test(e.word)),
    full:entries.some(e=>/(영역보물찾기|이벤트대열).*(가득|한도|부족|최대)/.test(e.word))};
}

export function createVeinTask(env,busy,read=()=>observeVein(env),pause=sleep){
  let generation=0,locked=false;
  const state={enabled:false,idle:false,waiting:0,count:0,unconfirmed:0,message:'대기',used:null,skipped:0,info:''};
  const skipped=new Map();
  function off(reason='중지'){
    generation++;
    if(state.waiting){state.unconfirmed++;state.waiting=0;}
    state.enabled=false;state.message=reason;
  }
  function rememberControl(role,node){
    const event=button(env,node)?.clickEvents?.[0];
    if(!event)return;
    const signature=[node.parent?.name,node.name,event.component,event.handler].filter(Boolean).join('/').slice(0,120);
    state.controlIds={...state.controlIds,[role]:signature};
  }
  async function run(id){
    const guard=()=>{
      if(id!==generation||!state.enabled)throw Error('중지');
      if(busy())throw Error('다른 자동화 실행 중');
    };
    async function until(fn,n=32){
      for(let i=0;i<n;i++){
        guard();const v=read();if(fn(v))return v;
        await pause(170);
      }
      guard();return null;
    }
    async function close(root){
      if(!root||!visible(root))return;
      guard();
      const owner=ancestor(root,p=>comps(p).some(c=>c?.ownerDialogFrame&&typeof c.close==='function'));
      const closer=comps(owner).find(c=>c?.ownerDialogFrame&&typeof c.close==='function');
      if(closer)closer.close();
      else if(env.TOPWAR_NAV?.closeSalePanelByName && /Panel|Pop|Dialog/.test(root.name))
        await env.TOPWAR_NAV.closeSalePanelByName(root.name,{timeout:2000});
      
      if(!await until(()=>!visible(root),12))throw Error('광맥 창 닫기 미확인');
    }
    function finish(message){state.message=message;state.idle=true;}
    try{
      guard();
      if(locked)throw Error('이전 파견 미확인 · 중복 파견 차단');
      if(env.TOPWAR_NAV?.detect?.()?.state!=='WORLD'){
        const result=await env.TOPWAR_NAV?.goto?.('WORLD',{timeout:15000});
        guard();if(!result?.ok)throw Error('월드 이동 실패');
      }
      for(const [k,t] of skipped)if(t<Date.now())skipped.delete(k);
      for(let step=0;step<12;step++){
        guard();
        let v=read();
        // The game can hide the whole treasure HUD until the very first march.
        // A normal 6/6 army label has no bearing on the six event slots.
        if(v.used==null && !v.panel && v.header){
          v=await until(x=>x.used!=null,6) || read();
        }
        state.used=v.used;
        if(v.used===6||v.full)return finish('영역 보물찾기 6/6 · 파견 한도 도달');
        if(!v.panel){
          const matched=v.icons.filter(c=>learned && iconKey(c)===learned);
          const direct=v.icons.filter(c=>!c.key && mineIcon.test(iconKey(c)));
          const candidates=matched.length?matched:direct.length?direct:v.icons.filter(c=>mineIcon.test(iconKey(c)));
          state.info=v.icons.map(iconKey).filter(Boolean).slice(0,6).join('\n').slice(0,500);
          if(candidates.length===1){
            state.message='광맥 아이콘 클릭 · 목록 확인 중';
            guard();
            if(guild.test(iconKey(candidates[0]))||guildControl(env,candidates[0].node))return finish('길드 버튼 제외');
            try{ candidates[0].onBtnClick(); }catch{state.message='아이콘 호출 실패 · 화면 확인 중';}
            v=await until(x=>x.panel,18);
          }else v=null;
          if(!v){
            guard();
            v=read();
            if(!v.panel){
              state.message='광맥 아이콘 화면 검색 중';
              const click=await clickVisibleVein(env,guard);
              guard();
              if(click!=='clicked')return finish('광맥 아이콘 확인 대기 · 내부 후보 '+candidates.length+'개 · '+click);
              state.message='광맥 화면 클릭 · 목록 확인 중';
              v=await until(x=>x.panel);
              if(!v)throw Error('광맥 화면 클릭 후 목록 미확인');
            }
          }
        }
        await pause(350);guard();v=read();
        if(!v.panel)throw Error('광맥 목록 변경');
        if(v.tab && !guildControl(env,v.tab)){
          const toggle=env.cc.Toggle && v.tab.getComponent?.(env.cc.Toggle);
          if(toggle && !toggle.isChecked && toggle.interactable!==false){
            if(typeof toggle.check==='function') toggle.check();else toggle.isChecked=true;
          }else if(!toggle&&!v.rows.length)press(env,v.tab);
        }
        const list=await until(x=>x.panel&&x.rows.length,10);
        if(list?.full || list?.used===6){
          state.used=6;
          await close(list.panel);
          return finish('영역 보물찾기 6/6 · 파견 한도 도달');
        }
        const available=list?.rows.filter(r=>!skipped.has(r.key))||[];
        const row=available[0];
        if(!row){await close(v.panel);return finish('채굴 가능한 광맥 없음');}
        state.message='월드 광맥 이동 · '+row.seconds+'초 남음';
        guard();rememberControl('이동',row.go);press(env,row.go);
        const target=await until(x=>x.dig&&!x.panel&&!x.short,55);
        if(!target)throw Error('광맥 채굴하기 버튼 미확인');
        const before=target.used??list?.used??state.used;
        const first=before==null;
        if(before===6||target.full){await close(target.popup);return finish('영역 보물찾기 가득 참');}
        guard();state.waiting=1;locked=true;state.message=first?'첫 파견 · 1/6 확인 중':'채굴 파견 확인 중';
        rememberControl('채굴',target.dig);press(env,target.dig);
        const expected=first?1:before+1;
        const result=await until(x=>x.short||x.full||x.used===expected,50);
        if(!result)throw Error(first?'첫 채굴 요청 후 1/6 미확인 · 추가 파견 중지':'영역 보물찾기 증가 미확인 · 재시도 차단');
        state.waiting=0;locked=false;
        skipped.set(row.key,Date.now()+row.seconds*1000);
        if(result.short){state.skipped++;state.message='광맥 잔여시간 부족 · 건너뜀';}
        else if(!result.full){state.count++;state.used=result.used;state.message='채굴 파견 확인';}
        if(result.popup)await close(result.popup);
        if(result.short && !await until(x=>!x.short,24))throw Error('시간 부족 안내 종료 미확인');
        if(result.full||result.used===6)return finish('영역 보물찾기 6/6 · 파견 한도 도달');
        if(available.length===1)return finish('광맥 목록 처리 완료');
        await pause(450);
      }
      finish('광맥 점검 횟수 한도 도달');
    }catch(e){if(id===generation)off(e.message);}
  }
  return {name:'초능력 광맥',state:()=>({...state}),off,on(){
    if(state.enabled)return;
    Object.assign(state,{enabled:true,idle:false,message:'광맥 확인 중',info:''});
    return run(++generation);
  }};
}

// Remember only the activity icon whose own click was followed by the named list.
const storageKey='TOPWAR_VEIN_ICON_V1';
let learned='';
export function learnVeinIcon(env){
  try{learned=env.localStorage?.getItem(storageKey)||'';}catch{}
  let pending=null;
  const hooks=new Map();
  const scan=()=>{
    const buttons=new Set();
    let opened=false;
    for(const n of sceneNodes(env)){
      if(pending && text(n).includes(title))opened=true;
      if(!n.on)continue;
      const c=candidate(env,n);
      if(c && iconKey(c)){
        buttons.add(n);
        if(hooks.has(n))continue;
        const remember=()=>{
          const entry=candidate(env,n);
          if(entry)pending={key:iconKey(entry),at:Date.now()};
        };
        n.on('click',remember);
        hooks.set(n,remember);
      }
    }
    for(const [c,fn] of hooks)if(!buttons.has(c)){c.off?.('click',fn);hooks.delete(c);}
    if(pending && Date.now()-pending.at>4000)pending=null;
    if(pending && opened && observeVein(env).panel){
      learned=pending.key;pending=null;
      try{env.localStorage?.setItem(storageKey,learned);}catch{}
    }
  };
  const timer=env.setInterval(scan,1500);
  return ()=>{env.clearInterval(timer);for(const [c,fn] of hooks)c.off?.('click',fn);};
}
// Lower world HUD only. A bright gold peak alone also matches buildings and reward icons.
export function veinPoints({width:w,height:h,data}){
  const points=[];
  const gold=(r,g,b)=>r>172&&g>108&&r>b+83&&g>b+38&&r>=g-10;
  const blue=(r,g,b)=>b>145&&g>83&&b>r+55&&b>g+12;
  const ember=(r,g,b)=>r>165&&r>g+40&&g>b+28&&g>56;
  const dark=(r,g,b)=>r<100&&g<105&&b<120;
  const hit=(x,y,test)=>{
    const i=4*(Math.round(y)*w+Math.round(x));
    return data[i+3]>140&&test(data[i],data[i+1],data[i+2]);
  };
  for(let y=Math.floor(h*.50);y<h*.88;y+=2)for(let x=10;x<w-10;x+=2){
    if(!hit(x,y,gold))continue;
    for(let r=Math.max(8,Math.floor(Math.min(w,h)*.017));r<=Math.min(w,h)*.105;r+=2){
      const cy=y+.53*r;
      if(x<r||x+r>=w||cy+r>=h||cy>h*.84)continue;
      const sample=(a,b,test)=>hit(x+a*r,cy+b*r,test);
      const patch=(a,b,test)=>{
        let n=0;
        for(const dx of [-.12,0,.12])for(const dy of [-.13,0,.13])if(sample(a+dx,b+dy,test))n++;
        return n;
      };
      const yellow=patch(0,-.5,gold);
      if(yellow<5||patch(0,-.22,gold)<2)continue;
      const cyan=patch(-.43,.08,blue)+patch(-.32,.32,blue);
      if(cyan<5)continue;
      const orange=patch(.46,.23,ember)+patch(.56,.07,ember);
      if(orange<2)continue;
      const shade=patch(.43,-.13,dark)+patch(0,.48,dark);
      if(shade<4)continue;
      const score=yellow+cyan+orange+shade;
      const other=points.find(p=>Math.hypot(p.x-x,p.y-cy)<Math.max(p.r,r));
      const match={x,y:cy,r,score};
      if(!other)points.push(match);else if(score>other.score)Object.assign(other,match);
    }
  }
  return points;
}
async function clickVisibleVein(env,guard){
  const canvas=env.document?.querySelector?.('canvas');
  const director=env.cc?.director, after=env.cc?.Director?.EVENT_AFTER_DRAW;
  if(!canvas?.width||!canvas.height||!env.TOPWAR?.clickCanvasRatio)return '게임 화면 연결 미확인';
  const image=await new Promise(resolve=>{
    let ended=false;
    const timer=setTimeout(()=>{ended=true;resolve(null);},1300);
    const capture=()=>{
      if(ended)return;
      ended=true;clearTimeout(timer);
      try{
        const temp=env.document.createElement('canvas');
        const scale=Math.min(1,1100/Math.max(canvas.width,canvas.height));
        temp.width=Math.round(canvas.width*scale);temp.height=Math.round(canvas.height*scale);
        const ctx=temp.getContext('2d');
        ctx.drawImage(canvas,0,0,temp.width,temp.height);
        resolve(ctx.getImageData(0,0,temp.width,temp.height));
      }catch{resolve(null);}
    };
    if(after&&director?.once)director.once(after,capture);else capture();
  });
  guard();
  if(!image)return '화면 읽기 실패';
  const points=veinPoints(image);
  if(points.length!==1)return '화면 후보 '+points.length+'개';
  if(env.TOPWAR_NAV?.detect?.()?.state!=='WORLD')return '월드 화면 변경';
  const {x,y,r}=points[0];
  // Require the red notification dot in the upper-right of the ore icon.
  // Empty slots and the bottom toolbar must not receive a coordinate click.
  let red=0;
  for(let dy=-r;dy<-.36*r;dy++)for(let dx=.36*r;dx<1.1*r;dx++){
    const i=4*(Math.round(y+dy)*image.width+Math.round(x+dx));
    const d=image.data;
    if(d[i]>165&&d[i+1]<105&&d[i+2]<90&&d[i]-d[i+1]>95)red++;
  }
  if(red<Math.max(4,r*r*.025))return '광맥 알림 없음';
  if(hitsGuild(env,x/image.width,y/image.height))return '길드 버튼 제외';
  const rect=canvas.getBoundingClientRect();
  const top=env.document.elementFromPoint?.(rect.left+rect.width*x/image.width,rect.top+rect.height*y/image.height);
  if(top&&top!==canvas)return '광맥 아이콘이 다른 창에 가려짐';
  return env.TOPWAR.clickCanvasRatio(x/image.width,y/image.height)?'clicked':'게임 클릭 실패';
}
