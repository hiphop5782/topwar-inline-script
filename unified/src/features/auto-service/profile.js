import {sceneNodes} from '../gather-facility/runtime.js';

function resolveAccountBasicInfo(labels) {
        const rows = labels || [];
        const evidence = {};
        const textAt = (key, pattern) => {
            const found = rows.filter(row => pattern.test(row.path || ''));
            const values = [...new Set(found.map(row => String(row.text || '').replace(/<[^>]*>/g, '').trim()).filter(Boolean))];
            evidence[key] = found;
            return values.length === 1 ? values[0] : null;
        };
        const integer = value => {
            if (value == null || !/^\d[\d,\s]*$/.test(value)) return null;
            const number = Number(value.replace(/[,\s]/g, ''));
            return Number.isSafeInteger(number) ? number : null;
        };
        const nickname = textAt('nickname', /\/NameLayout\/LabName$/);
        const uidText = textAt('uid', /\/(?:desNode|titleBg1\/NewNode)\/idNode\/value$/);
        const uid = uidText && /^\d+$/.test(uidText) ? uidText : null;
        const serverText = textAt('server', /\/desNode\/serverNode\/value$/);
        const level = integer(textAt('level', /\/desNode\/levelNode\/value$/));
        const power = integer(textAt('power', /\/(?:desNode|titleBg1\/NewNode)\/powerNode\/value$/));
        const vipRows = rows.filter(row => /^vip-field:|^vip-sprite$/.test(row.type || '') ||
            ((row.type === 'vip-label' || /vip/i.test(row.path || '')) && /^(?:VIP\s*)?\d{1,2}$/i.test(String(row.text || '').replace(/<[^>]*>/g, '').trim())));
        const vipValues = [...new Set(vipRows.map(row => Number(String(row.text).replace(/<[^>]*>/g, '').replace(/VIP/ig, '').trim())))];
        evidence.vip = vipRows;
        const vip = vipValues.length === 1 && Number.isInteger(vipValues[0]) ? vipValues[0] : null;
        const serverMatch = serverText?.match(/^S\s*(\d+)$/i);
        const account = {uid, nickname, server: serverMatch ? Number(serverMatch[1]) : null, level, vip, power};
        return {...account, missingFields: Object.keys(account).filter(key => account[key] == null), evidence};
    }

function labels(env,root) {
  const rows=[];
  for(const node of sceneNodes(env,root)){
    const parts=[];
    for(let n=node;n && parts.length<40;n=n.parent){
      parts.unshift(n.name);
      if(n===root)break;
    }
    const path='/'+parts.join('/');
    for(const c of node._components || []){
      if(typeof c?.string==='string') rows.push({path,text:c.string});
    }
  }
  return rows;
}

// The normal world scanner exposes open/find/close, not the optional sale inspector.
export async function inspectProfile(env,nav,signal,pause=ms=>new Promise(r=>setTimeout(r,ms))){
  signal.throwIfAborted();
  if(typeof nav.inspectAccountBasicInfo==='function') return nav.inspectAccountBasicInfo();
  if(!nav.openOwnProfile || !nav.findProfileRoot || !nav.closeOwnProfile)
    throw Error('내 프로필 열기 또는 닫기 기능 미확인');
  const vip=labels(env,env.cc?.director?.getScene?.()).filter(r=>/vip/i.test(r.path) && /mainTopNode/i.test(r.path));
  const opened=await nav.openOwnProfile({timeout:4000});
  signal.throwIfAborted();
  if(!opened?.ok) return opened;
  let account=resolveAccountBasicInfo(vip);
  for(let i=0;i<12;i++){
    await pause(250);
    signal.throwIfAborted();
    const root=nav.findProfileRoot();
    if(!root)continue;
    account=resolveAccountBasicInfo([...labels(env,root),...vip]);
    if(i>=2 && account.uid && account.nickname && account.server) break;
  }
  return {account};
}
