export function facilityLog(clock=Date.now){
  const entries=new Map();
  let last='';
  const recent=()=>[...entries.values()].reverse().filter(r=>clock()-r.at<120000);
  return {
    capture(detail){
      try{
        for(const point of detail.pointList){
          if(Number(point?.pointType)!==24||!Number.isInteger(point.x)||!Number.isInteger(point.y))continue;
          const serverId=Number(point.k||detail.k);
          const key=[serverId,point.x,point.y].join(':');
          const raw=JSON.stringify(point,(_,v)=>typeof v==='bigint'?String(v):v);
          entries.delete(key);
          entries.set(key,{at:clock(),serverId,x:point.x,y:point.y,raw:raw.slice(0,4096),
            type:Number(point.produce_type??point.r?.produce_type??point.extData?.produce_type)});
          if(entries.size>64)entries.delete(entries.keys().next().value);
        }
      }catch{} // Diagnostics must never interrupt the scanner.
    },
    recent, note(text){last=String(text).slice(0,700);},
    summary(){return ['901 · 시설 24 · 최근 2분 '+recent().length+'곳',last,
      ...recent().slice(0,3).map(r=>r.serverId+' ('+r.x+','+r.y+') '+r.raw.slice(0,1100))].filter(Boolean).join('\n');}
  };
}

export function seconds(value){
  const m=String(value??'').replace(/<[^>]*>/g,'').trim().match(/^(?:(\d+)\s*일\s*)?(\d+):([0-5]\d):([0-5]\d)$/);
  return m ? Number(m[1]||0)*86400+Number(m[2])*3600+Number(m[3])*60+Number(m[4]):null;
}
export function timer(components,fields){
  const values=new Set();
  for(const c of components)for(const k of fields){
    const label=c?.[k];
    if(label?.node?.activeInHierarchy===false)continue;
    const n=seconds(label?.string);
    if(n!==null)values.add(n);
  }
  return values.size===1?[...values][0]:null;
}
export function labeledTime(words,pattern){
  const values=new Set();
  words.forEach((word,i)=>{
    if(!pattern.test(word))return;
    const value=seconds(word.replace(pattern,'').replace(/^[:：]/,'')||words[i+1]);
    if(value!==null)values.add(value);
  });
  return values.size===1?[...values][0]:null;
}
export function bestFit(options,left){
  return options.filter(o=>o.travel!=null&&o.travel>=0&&o.collect>0&&o.travel+5<left)
    .sort((a,b)=>Math.abs(left-a.travel-a.collect)-Math.abs(left-b.travel-b.collect)||
      a.travel+a.collect-b.travel-b.collect)[0];
}

export async function fitPreset(panel,deadline,{sample,wait,now,guard}){
  const presets=(panel.presetMarchBtnList||[]).filter(b=>b.activeInHierarchy&&/^\d+$/.test(b.name));
  const current=()=>Number(panel._PresetMarchNum);
  const options=[];
  function measure(button){
    guard();
    const units=panel.getBattleParams?.()?.armyListNew||[];
    if(!units.some(u=>Number(u.armyNum)>0))return;
    const {travel,collect}=sample();
    options.push({button,travel,collect});
  }
  async function select(button){
    guard();
    if(current()===Number(button.name))return true;
    const target=button.getChildByName?.('normal');
    if(!target?.activeInHierarchy||!panel.onPresetMarchBtnClick)return false;
    panel.onPresetMarchBtnClick({target});
    await wait(1100);guard();
    return current()===Number(button.name);
  }
  const initial=presets.find(b=>Number(b.name)===current());
  measure(initial);
  if(initial||!options.length||!bestFit(options,(deadline-now())/1000)){
    for(const b of presets){
      if(b!==initial&&await select(b))measure(b);
    }
  }
  const left=()=>Math.floor((deadline-now())/1000);
  // When no gathering estimate is displayed, only use a formation that can arrive in time.
  const best=bestFit(options,left())??options.find(v=>v.collect==null&&v.travel!=null&&v.travel+5<left());
  if(!options.length)return null;
  if(!best){
    if(options.every(v=>v.travel==null))throw Error('행군 시간 미확인');
    if(options.every(v=>!v.collect))throw Error('예상 채집 시간 미확인');
    throw Error('시설 잔여 시간 부족 또는 편성별 시간 미확인');
  }
  if(best.button&&!await select(best.button))throw Error('선택한 부대 복원 실패');
  guard();
  const again=sample();
  if(best.travel!==again.travel||best.collect!==again.collect||again.travel==null||again.travel+5>=left())
    throw Error('출정 직전 시간 변경');
  return {...again,left:left()};
}
