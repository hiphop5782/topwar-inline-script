import {sceneNodes} from '../gather-facility/runtime.js';

const help=/(?:alliance|guild|union|legion|league|lianmeng)(?:quick|onekey|all|mutual|btn)?(?:help|assist|aid|support|bangzhu|huzhu)|(?:help|assist|aid|support)(?:alliance|guild|union|legion|league)|(?:길드|연맹)(?:지원|도움)|联盟帮助|联盟互助/i;
const other=/mail|gift|reward|shop|purchase|buy|gem|donate|march|reinforce|attack|speedup|request|askfor|tutorial|guide|open|show|enter|jump|detail|list|panel|window|popup|dialog|tips/i;
const clean=s=>String(s||'').replace(/[^a-zA-Z0-9가-힣一-龥]/g,'');

function hud(node){
  for(let n=node;n;n=n.parent){
    if(n.activeInHierarchy===false || n.opacity===0 || n.isValid===false)return false;
    if(/dialog|popup|tips|^(?!.*(?:MainUI|WorldUI|BaseUI|CityUI)).*panel/i.test(n.name))return false;
    if(/MainUI|WorldUI|BaseUI|CityUI|MainView|MainHud/i.test(n.name))return true;
  }
  return false;
}

export function createGuildHelp(env){
  let pressed=null, retryAt=0, count=0, next=0, message='대기';
  function scan(enabled,now=Date.now()){
    if(!enabled){next=0;pressed=null;retryAt=0;return;}
    if(now<next)return;
    next=now+1500;
    try{
      if(!env.cc?.Button || !['WORLD','BASE'].includes(env.TOPWAR_NAV?.detect?.()?.state))return;
      const nodes=sceneNodes(env);
      const matches=[], hints=[];
      for(const node of nodes){
        if(node._components?.some(c=>c?.ownerDialogFrame && c.enabledInHierarchy!==false) ||
           /^(BattlePanel|ConfirmPanel|NWorldResourcePopup|TLChatMainPrefab)$/i.test(node.name))return;
        const b=node.getComponent?.(env.cc.Button);
        if(!b?.clickEvents?.length || !hud(node))continue;
        const events=b.clickEvents.filter(e=>!/^playSound$/i.test(e.handler));
        const id=[node.name,...events.map(e=>e.handler),node,...(node.children||[]).filter(c=>c.activeInHierarchy)]
          .flatMap(x=>typeof x==='string'?[x]:(x?._components||[]).flatMap(c=>[c.spriteFrame?.name,c.string]))
          .filter(Boolean).map(clean).join(' ');
        if(!/help|assist|support|aid|huzhu|bangzhu|지원|도움|帮助|互助/i.test(id))continue;
        if(other.test(id) || /(?:help|assist|aid|support)(?:me|request|info|rule|center)/i.test(id))continue;
        const quick=/^(?:on)?(?:click)?(?:helpall|assistall|onekeyhelp|quickhelp|allhelp)(?:btn)?(?:click)?$/i.test(clean(events[0]?.handler));
        if((!help.test(id) && !quick) || events.length!==1 || !events[0].handler ||
           /^(?:on)?(?:click)?(?:guild|alliance)(?:btn)?(?:click)?$/i.test(clean(events[0].handler))){
          hints.push(id.slice(0,85));continue;
        }
        matches.push({node,b});
      }
      if(!matches.length){
        pressed=null;
        message=hints.length?'버튼 미확인 · '+hints.slice(0,2).join(' / '):'표시 대기';
        return;
      }
      if(matches.length!==1){message='후보 여러 개 · 보류';return;}
      const {node,b}=matches[0];
      if(b.enabled===false || b.enabledInHierarchy===false || b.interactable===false){
        pressed=null;message='비활성';return;
      }
      if(pressed===node&&now<retryAt){message='다음 지원 대기';return;}
      pressed=node;
      retryAt=now+5000;
      env.cc.Component.EventHandler.emitEvents(b.clickEvents,{target:node,currentTarget:node});
      count++;
      message='클릭 전송';
      return true;
    }catch{message='버튼 확인 실패';}
  }
  return {scan,status:()=> '길드 지원 · 클릭 '+count+'회 · '+message};
}
