/* HT chip inventory test. Visits seven display tabs; never equips, upgrades or changes schemes. */
(() => {
  function readMothership(main) {
    const mecha=(main._mechaList||[]).find(m=>Number(m.mechaId)===1008);
    if(!mecha)return {ok:false,reason:'모함 설정 데이터 없음'};
    if(Number(main._curSelectMecha)!==1008)return {ok:false,reason:'모함 선택 상태 확인 실패'};
    const skills=(main._skillState||[]).filter(s=>Number(s.belongMechaId)===1008).map(s=>({
        skillId:String(s.mechaSkillId),unlocked:s.isOpen===true,currentParts:Number(s.curFixCount),requiredParts:Number(s.needFixCount)}));
    const counts=String(mecha.mechaCfg.bonus_need_count||'').split('|').map(Number);
    const effects=String(mecha.mechaCfg.bonus_effect||'').split('|');
    const stages=counts.map((requiredParts,index)=>{
        const skillIds=(effects[index]||'').split(',').filter(Boolean);
        const matches=skillIds.map(id=>skills.find(s=>s.skillId===id&&s.requiredParts===requiredParts));
        return {stage:index+1,requiredParts,skillIds,unlocked:matches.every(Boolean)?matches.every(s=>s.unlocked):null};
    });
    const currentParts=skills[0]?.currentParts;
    const ok=stages.length>0&&stages.every(s=>s.requiredParts>0&&s.skillIds.length&&s.unlocked!==null)&&
        Number.isInteger(currentParts)&&skills.every(s=>s.currentParts===currentParts&&s.unlocked===(currentParts>=s.requiredParts));
    return {ok,mechaId:1008,owned:!!mecha.mechaServerData,currentParts,totalParts:String(mecha.mechaCfg.position).split('|').length,
        unlockedStage:ok?stages.filter(s=>s.unlocked).length:null,totalStages:stages.length,stages,skills,
        ...(!ok?{reason:'모함 단계·스킬 해제 상태 불일치'}:{})};
  }
  async function collect(options={}) {
    if(window.TOPWAR_HT_CHIP_RUNNING)throw Error('HT칩 조사 진행 중');
    const cc=window.cc, sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const result={version:1,purpose:'HT_CHIP_COLLECTION',ok:false,qualityOk:false,complete:false,items:[],tabs:[],errors:[],restored:false};
    function find(type){const stack=[cc?.director?.getScene()];while(stack.length){const n=stack.pop();if(!n?.activeInHierarchy)continue;
        const c=n.getComponent(type);if(c)return c;stack.push(...(n.children||[]));}return null;}
    const chips=new Map();let panel,initialTab;
    function read(chip){
        if(!chip)return;
        if(chip.id==null||!chip.cfg)throw Error('칩 ID 또는 설정 데이터 누락');
        const buff=method=>{
            if(typeof chip[method]!=='function')throw Error('칩 옵션 함수 누락: '+method);
            return chip[method]().filter(b=>String(b.buffId||'').trim()).map(b=>{
                if(!Number.isFinite(b.num))throw Error('옵션 수치 확인 실패: '+b.buffId);
                const meta=window.TOPWAR_HT_CHIP_METADATA?.options?.[String(b.buffId)];
                return {id:String(b.buffId),rawValue:b.num,name:meta?.name||null,unit:meta?.unit||null,value:meta?b.num/meta.rawDivisor:null};
            });
        };
        const cfg=chip.cfg;
        chips.set(String(chip.id),{id:String(chip.id),chipId:chip.chipId,level:chip.level,exp:chip.exp,
            mechaId:chip.mechaId,equipped:Number(chip.mechaId)>0,locked:Number(chip.state)===1,
            reservation:chip.reservation,refineTimes:chip.refineTimes,
            position:cfg.position,type:cfg.chip_type,color:cfg.color,setId:cfg.set_id,setGroupId:cfg.set_group_id,
            nameKey:cfg.chip_name,coreSkillId:cfg.core_chip_skill||null,isExpChip:Number(cfg.exp_chip)===1,
            baseOptions:buff('getChipBuff'),randomOptions:buff('getRanBuff'),
            rndAttrs:chip.rndAttrs,otherRndAttrs:chip.otherRndAttrs});
    }
    window.TOPWAR_HT_CHIP_RUNNING=true;
    try{
        const opened=await options.open?.();
        if(opened?.mothership)result.mothership=opened.mothership;
        panel=find('MechaChipPanel');if(!panel)throw Error('HT칩 목록 화면을 열어 주세요.');
        if(find('MechaChipDetailPanel'))throw Error('칩 상세창을 닫고 목록에서 실행해 주세요.');
        initialTab=panel._selectBagTab;
        if(!Number.isInteger(initialTab)||initialTab<0||initialTab>6)throw Error('원래 슬롯 탭 확인 실패');
        if(Number(panel._curScreenChipSchemesIndex)!==0)throw Error('칩 목록의 세트 필터를 전체로 설정해 주세요.');
        const total=String(panel.chipCountLabel?.string||'').replace(/,/g,'').match(/(\d+)\s*\/\s*(\d+)/);
        if(!total)throw Error('전체 보유 칩 수 확인 실패');
        result.sourceCount=Number(total[1]);result.selectedMecha=panel._mechaDataId;
        for(let tab=0;tab<7;tab++){
            if(window.TOPWAR_SURVEY_CONTROL?.cancelled){result.cancelled=true;throw Error('사용자 중지');}
            panel.setBagTab(tab);await sleep(250);
            if(panel._selectBagTab!==tab)throw Error(tab+'번 슬롯 전환 실패');
            if(Number(panel._curScreenChipSchemesIndex)!==0)throw Error('조사 중 세트 필터 변경 감지');
            const rows=(panel._bagChip||[]).filter(Boolean);
            for(const chip of rows)read(chip);
            panel._mechaChipMap?.forEach(read);
            result.tabs.push({position:tab,bagCount:rows.length,uniqueCount:chips.size});
            options.progress?.('슬롯 '+tab+' 완료 · '+chips.size+'/'+result.sourceCount+'개');
        }
        result.complete=chips.size===result.sourceCount;
        if(!result.complete)result.errors.push('전체 수량 불일치: '+chips.size+'/'+result.sourceCount);
    }catch(e){result.errors.push(e.message||String(e));}
    finally{
        if(panel&&Number.isInteger(initialTab))try{
            panel.setBagTab(initialTab);await sleep(250);result.restored=panel._selectBagTab===initialTab;
            if(!result.restored)result.errors.push('원래 슬롯 탭 복원 실패');
        }catch(e){result.errors.push('탭 복원: '+e.message);}
        result.items=[...chips.values()];result.count=result.items.length;
        result.equippedCount=result.items.filter(c=>c.equipped).length;
        result.unequippedCount=result.count-result.equippedCount;
        result.equippedMechas=[...new Set(result.items.filter(c=>c.equipped).map(c=>c.mechaId))].map(mechaId=>({
            mechaId,
            chips:result.items.filter(c=>c.equipped&&c.mechaId===mechaId).sort((a,b)=>a.position-b.position)
        }));
        result.ok=result.complete&&result.restored&&result.errors.length===0;
        result.unknownOptionIds=[...new Set(result.items.flatMap(c=>[...c.baseOptions,...c.randomOptions]).filter(o=>!o.name).map(o=>o.id))];
        result.qualityIssues=result.unknownOptionIds.length?['OPTION_MAPPING_MISSING']:[];
        if(options.requireMothership&&result.mothership?.ok!==true)result.qualityIssues.push('MOTHERSHIP_STAGE_UNCONFIRMED');
        if(options.close)try{result.cleanup=await options.close();if(result.cleanup?.ok!==true){result.ok=false;result.errors.push('HT 화면 정리 실패');}}catch(e){result.ok=false;result.errors.push('HT 화면 정리: '+e.message);}
        result.qualityOk=result.ok&&result.qualityIssues.length===0;
        window.TOPWAR_HT_CHIP_DATA=result;window.TOPWAR_HT_CHIP_RUNNING=false;
        const json=JSON.stringify(result,null,2);console.log(json);
        if(!options.silentCopy)try{if(typeof copy==='function')copy(json);else await navigator.clipboard.writeText(json);}catch{}
    }
    return result;
  }
  window.TOPWAR_HT_CHIP_COLLECTION={collect,readMothership};
  return collect(window.TOPWAR_HT_CHIP_OPTIONS||{});
})();
