export function createWorldQueue(tasks, blocked, now = Date.now) {
  const slots=tasks.map(()=>({on:false,due:0,message:''}));
  let active=-1, cursor=0, started=0;
  function release(reason,delay=0){
    if(active<0)return;
    const i=active;
    active=-1;
    slots[i].message=reason;
    slots[i].due=now()+delay;
    if(tasks[i].state().enabled)tasks[i].off(reason);
    cursor=(i+1)%tasks.length;
  }
  function tick(){
    if(active>=0){
      const s=tasks[active].state();
      const multi=slots.filter(x=>x.on).length>1;
      if(!s.enabled)release(s.message||'재확인 대기',10000);
      else if(s.idle&&!s.waiting&&(multi||active===2))release(s.message||'점검 완료',active===2?60000:5000);
      else if((multi||active===2)&&now()-started>=120000&&(!s.waiting||active===2))release('점검 시간 초과',15000);
      else return;
    }
    if(!slots.some(x=>x.on)||blocked())return;
    for(let n=0;n<slots.length;n++){
      const i=(cursor+n)%slots.length;
      if(!slots[i].on||slots[i].due>now())continue;
      active=i;
      started=now();
      try{tasks[i].on({sequential:slots.filter(x=>x.on).length>1});}
      catch(e){release('시작 실패 · '+e.message,10000);}
      return;
    }
  }
  function stop(reason){
    slots.forEach(x=>{if(x.on)x.message=reason;x.on=false;});
    release(reason);
    cursor=0;
  }
  const controls=slots.map((slot,i)=>({
    on(){
      if(slot.on)return;
      slot.on=true;slot.due=0;slot.message='화면 대기';
      tick();
    },
    off(reason='직접 중지'){
      slot.on=false;slot.message=reason;
      if(active===i)release(reason);
      tick();
    },
    state(){
      const s=tasks[i].state();
      return {...s,enabled:slot.on,idle:active!==i||s.idle,
        message:active===i?s.message:slot.on?'대기 · '+slot.message:slot.message||'꺼짐'};
    }
  }));
  return {controls,tick,stop,pauseIdle(){if(active>=0&&tasks[active].state().idle&&!tasks[active].state().waiting)release('행군 복귀 중');},enabled:()=>slots.some(x=>x.on)};
}

export function createAutomationLog(){
  const lines=[],last=new Map();
  return {
    add(name,value){
      if(!value||last.get(name)===value)return;
      if(!last.has(name)&&/^OFF(?: · (?:대기|꺼짐|중지))?$/.test(value)){last.set(name,value);return;}
      last.set(name,value);
      lines.push(new Date().toTimeString().slice(0,8)+'  '+name+' · '+value);
      if(lines.length>150)lines.shift();
    },
    text:()=>lines.join('\n')
  };
}
