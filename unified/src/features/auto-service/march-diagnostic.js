import {sceneNodes} from '../gather-facility/runtime.js';

const wanted = /march|state|status|type|action|target|gather|collect|resource|resId|load|amount|speed|time|duration|start|end|arrival|return|rally|team|hero|army|unit|troop|monster|level|queue|slot|point|tile|pos|coord|task|mission|mine|battle|hunt|^([xy]|t[xy]|id|num|count|mode|kind|data|info|extra)$/i;
const sensitive = /^__|token|session|secret|password|auth|cookie|credential|user|owner|player|uid|pid|name|avatar|chat|account|device|alliance|guild|email|phone|signature/i;

// Never serialize game objects, invoke accessors or follow scene pointers.
export function marchFields(source) {
  const fields = Object.create(null), seen = new Set();
  let budget=350, count=0;
  function visit(obj,path,depth) {
    if (!obj || typeof obj!=='object' || seen.has(obj) || depth>4) return;
    seen.add(obj);
    for (const key of Object.keys(obj)) {
      if (--budget<0 || count>=60) return;
      if (key.length>48 || sensitive.test(key) || !(wanted.test(key) || (depth && /^\d+$/.test(key)))) continue;
      const value=Object.getOwnPropertyDescriptor(obj,key)?.value;
      const label=path ? path+'.'+key : key;
      if (typeof value==='object') {visit(value,label,depth+1);continue;}
      if (typeof value==='boolean'||Number.isFinite(value)||
        (typeof value==='string' && /^[\w .:+/-]{1,60}$/.test(value))) {
        fields[label]=value; count++;
      }
    }
  }
  try {visit(source,'',0);} catch {}
  return fields;
}

export function captureMarch(env,ui) {
  const ratio=ui?.myMarchLabel?.string?.match(/(\d+)\s*\/\s*(\d+)/);
  if(!ratio || !+ratio[2] || +ratio[1]>+ratio[2]) return null;
  const used=+ratio[1], capacity=+ratio[2];
  let world;
  try {world=env.TOPWAR?.mapCtrl?.()?.getWorldMapDataInstance?.();} catch {}
  const groups = {own:world?.model?.myMarch, world:world?.marches};
  const lookup=(table,id)=>{
    if(!table) return;
    if(table instanceof Map) return table.get(id) ?? table.get(String(id)) ??
      (Number.isSafeInteger(+id) && String(+id)===String(id) ? table.get(+id) : undefined);
    return Object.getOwnPropertyDescriptor(table,String(id))?.value;
  };
  const rows=[], seen=new Set();
  function add(id,cell){
    const key=String(id);
    if (!id || key==='0' || seen.has(key) || rows.length>=used) return;
    seen.add(key);
    const labels=new Set(),icons=new Set(),sources={};
    if(cell) {
      for(const node of sceneNodes(env,cell.node)) for(const c of node._components || []) {
        const text=typeof c?.string==='string' && c.string.replace(/<[^>]+>/g,'').trim();
        if(text && labels.size<12) labels.add(text.slice(0,64));
        const icon=c?.spriteFrame?.name ?? c?.spriteFrame?._name;
        if(typeof icon==='string' && icons.size<8) icons.add(icon.slice(0,64));
      }
      try {sources.cell=marchFields(cell.getMarchInfo?.(id));} catch {sources.cell={};}
    }
    for(const [name,table] of Object.entries(groups)){
      const entry=lookup(table,id);
      if(entry && typeof entry==='object') sources[name]=marchFields(entry);
    }
    rows.push({id:key,labels:[...labels],icons:[...icons],sources});
  }
  for(const cell of ui.cells || []) if(cell?.node?.activeInHierarchy) add(cell._marchId,cell);
  const own=groups.own;
  if(rows.length<used && own && !Array.isArray(own)){
    for(const id of own instanceof Map ? own.keys() : Object.keys(own)){
      if(rows.length>=used)break;
      if(lookup(groups.world,id))add(id);
    }
  }
  const withData=rows.filter(r=>Object.values(r.sources).some(x=>Object.keys(x).length)).length;
  return {at:new Date().toISOString(),used,capacity,rows,missing:used-withData};
}

export function diagnosticText(snapshot){
  if(!snapshot) return '월드 대열 확인 대기';
  const lines=[new Date(snapshot.at).toLocaleTimeString('ko-KR')+' · 출정 '+snapshot.used+'/'+snapshot.capacity+
    ' · 내부 정보 미확인 '+snapshot.missing+'개'];
  for(const [i,r] of snapshot.rows.entries()){
    lines.push('',(i+1)+'. 행군 ID '+r.id,'화면  '+(r.labels.join(' / ')||'미확인'));
    if(r.icons.length) lines.push('아이콘  '+r.icons.join(', '));
    const shown=new Map();
    for(const [source,fields] of Object.entries(r.sources)){
      for(const [key,value] of Object.entries(fields)){
        if(shown.get(key)===value)continue;
        shown.set(key,value);
        lines.push(source+'.'+key+' = '+value);
      }
    }
    if(!shown.size)lines.push('내부 필드 미확인');
  }
  return lines.join('\n');
}

// Only the diagnostic subset is shared. Keep each clipboard operation bounded.
export function marchSummaryParts(snapshot) {
  if (!snapshot) return [];
  const header = '대열 진단 ' + snapshot.at + ' · 출정 ' + snapshot.used + '/' + snapshot.capacity +
    ' · 내부 정보 미확인 ' + snapshot.missing;
  const parts=[];
  let page='';
  const clean = value => String(value).replace(/(?:uid|pid|닉네임|계정|서버)\s*[:=]?\s*\S+|\d{15,}/gi,'[숨김]').slice(0,80);
  for (const [i,row] of snapshot.rows.entries()) {
    const title='대열 '+(i+1);
    const lines=[title+' · '+row.labels.map(clean).join(' / '),'아이콘 '+row.icons.map(clean).join(', ')];
    const seen=new Map();
    for (const [source,fields] of Object.entries(row.sources)) {
      for (const [key,value] of Object.entries(fields)) {
        if (/uid|pid|user|player|owner|guild|account|name|token|password|secret|march_?id|^id$/i.test(key) || seen.get(key)===value) continue;
        seen.set(key,value);
        lines.push(source+'.'+key+' = '+clean(value));
      }
    }
    if (!seen.size) lines.push('내부 필드 미확인');
    const size=lines.reduce((n,l)=>n+l.length+1,0);
    if (page && page.length+size>5500) { parts.push(page);page=''; }
    for(const line of lines){
      if (page.length+line.length+1>5500) {parts.push(page);page=title+' (계속)\n';}
      page+=line+'\n';
    }
  }
  if(page || !parts.length) parts.push(page);
  return parts.map((body,i)=>header+' ['+(i+1)+'/'+parts.length+']\n'+body);
}
