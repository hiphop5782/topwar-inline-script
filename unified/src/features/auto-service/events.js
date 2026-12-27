import { sceneNodes } from '../gather-facility/runtime.js';

const visible = n => n?.activeInHierarchy && n.isValid !== false;
const components = n => n?._components || [];
const lines = n => components(n).flatMap(c => typeof c?.string === 'string'
  ? [c.string.replace(/<[^>]+>/g,'').trim()].filter(Boolean) : []);
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const claim = /^(?:일괄\s*수령|모두\s*받기|전체\s*수령|수령(?:하기)?|보상\s*받기|받기|무료\s*받기|claim(?: all)?|collect(?: all)?|领取|一键领取|受け取る)$/i;
const excluded = /구매|결제|광고|충전|₩|\$|purchase|watch ad/i;

export function readClaims(env,root,excludedNodes=new Set()) {
  const found=[];
  for(const node of sceneNodes(env,root)) {
    if(excludedNodes.has(node)) continue;
    const button=node.getComponent?.(env.cc.Button);
    if (!button || button.enabled===false || button.interactable===false || button.enabledInHierarchy===false) continue;
    const words=sceneNodes(env,node).flatMap(lines);
    if(!words.some(w=>claim.test(w)) || words.some(w=>excluded.test(w))) continue;
    const row=node.parent;
    const local=row && row!==root ? sceneNodes(env,row) : [];
    const single=local.filter(n=>n.getComponent?.(env.cc.Button)).length===1;
    const items=single ? local.flatMap(n=>components(n).flatMap(c=>{
      const item=c?._itemData ?? c?.itemData;
      const name=item?.name ?? item?.itemName;
      if(typeof name!=='string' || !name.trim()) return [];
      const qty=Number(item.count ?? item.num);
      return [name+(qty>0?' × '+qty:'')];
    })) : [];
    found.push([...new Set(items)].join(', ') || '수령 가능 · 아이템명 미확인');
  }
  return found;
}

export async function inspectEvents(env,signal,report,update,pause=wait) {
  const cc=env.cc, nav=env.TOPWAR_NAV;
  const check=()=>signal.throwIfAborted();
  const find=()=>sceneNodes(env).flatMap(components).find(c=>cc.js?.getClassName?.(c)==='ActivityComponent');
  const poll=async(fn,n=30)=>{
    for(let i=0;i<n;i++){check();const v=fn();if(v)return v;await pause(150);}
    check();return null;
  };
  const entries=sceneNodes(env).filter(n=>n.name==='IconActivityRegular');
  const button=entries.length===1 && entries[0].getComponent?.(cc.Button);
  if(find() || !button?.clickEvents?.length || button.interactable===false) {
    update('일반 이벤트 입구 미확인','조사 불가');return;
  }
  check();
  cc.Component.EventHandler.emitEvents(button.clickEvents,button);
  const panel=await poll(find,60);
  if(!panel) throw Error('이벤트 창 열기 시간 초과');
  const results=[];
  const publish=()=>update(results.map(r=>'• '+r.name+' · '+r.status).join('\n') || '이벤트 목록 확인 중',
    results.flatMap(r=>r.claims.map(v=>r.name+' · '+v)).join('\n') || '수령 가능 버튼 미확인');
  try {
    const links=await poll(()=>{
      const group=panel._toggleHandlerByActivityId;
      const pairs=group instanceof Map?[...group]:Object.entries(group||{});
      const active=pairs.filter(([,v])=>visible(v?.toggleComponent?.node));
      return active.length?active:null;
    });
    if(!links){update('이벤트 목록 미확인','조사 불가');return;}
    const tabs=new Set(links.flatMap(([,v])=>sceneNodes(env,v.toggleComponent.node)));
    for(const [id,link] of links){
      check();
      if(find()!==panel) throw Error('이벤트 화면 변경');
      const toggle=link.toggleComponent;
      const nodes=sceneNodes(env,toggle.node);
      const name=nodes.flatMap(lines).find(v=>v.length<=50 && /[가-힣A-Za-z一-龥]/.test(v) && !/남음|종료까지/.test(v)) || '이벤트 #'+id;
      const dot=nodes.some(n=>/red[_-]?(dot|point)|reddotnode/i.test(n.name));
      const row={name,claims:[],status:dot?'알림 · 상세 미확인':'상세 미확인'};
      results.push(row); publish();
      report('이벤트 '+results.length+'/'+links.length+' · '+name);
      if(!visible(toggle.node)||toggle.interactable===false) continue;
      const selected=()=>String(panel._curShowActivityId)===String(id);
      if(!selected()){
        if(typeof toggle.check==='function') toggle.check(); else toggle.isChecked=true;
        if(!await poll(selected,12)) continue;
      }
      await pause(550);check();
      if(!selected() || find()!==panel) continue;
      const body=sceneNodes(env,panel.node).filter(n=>!tabs.has(n));
      const text=body.flatMap(lines);
      if(text.some(v=>/^(?:이벤트 종료|이벤트가 종료되었습니다\.?|진행 예정|종료됨|event ended|coming soon)$/i.test(v))){
        row.status='종료 또는 예정';publish();continue;
      }
      row.claims=readClaims(env,panel.node,tabs);
      row.status=row.claims.length?'수령 가능 버튼 '+row.claims.length+'개':dot?'알림 있음 · 수령 여부 미확인':'수령 버튼 미확인';
      publish();
    }
  } finally {
    if(!signal.aborted && find()===panel) {
      if(typeof panel.close==='function') panel.close();
      else if(panel.node?.name && sceneNodes(env).filter(n=>n.name===panel.node.name).length===1)
        await nav.closeSalePanelByName?.(panel.node.name,{timeout:3000});
      if(!await poll(()=>!find(),20)) throw Error('이벤트 창 닫기 미확인');
    }
  }
}
