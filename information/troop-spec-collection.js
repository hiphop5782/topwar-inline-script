/* Serialized saved-preset survey and real dark-report collection. Imported as a library only. */
(() => {
    'use strict';
    let running = false;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function deployment() {
        let found=null;
        function visit(n){if(!n?.activeInHierarchy)return;found=n.getComponent('BattleEmPanel')||found;for(const c of n.children||[])visit(c);}
        visit(window.cc.director.getScene());return found;
    }
    function mergeIntoCharacter(result) {
        const sale=window.TOPWAR_CHARACTER_SALE_DATA;
        if(!sale)return false;
        sale.troopSpecs=result;
        const pending=new Set(sale.pendingCollectors||[]);pending.delete('troopSpecs');if(!result.ok)pending.add('troopSpecs');sale.pendingCollectors=[...pending];
        sale.ok=[sale.profile?.summary?.ok,sale.heroes?.ok,sale.inventory?.complete,sale.inventory?.close?.ok,
            sale.decorationCatalog?.complete,sale.decorationCatalog?.close?.ok,sale.beasts?.ok,sale.arsenal?.ok,sale.formation?.ok,sale.htChips?.ok,result.ok].every(v=>v===true);
        sale.qualityOk=sale.ok&&sale.heroes?.detailQualityOk===true&&sale.beasts?.qualityOk===true&&sale.arsenal?.qualityOk===true&&
            sale.formation?.qualityOk===true&&sale.htChips?.qualityOk===true&&result.qualityOk===true&&!sale.account?.missingFields?.length&&!sale.decorationCatalog?.effectClassificationWarnings?.length;
        return true;
    }
    window.TOPWAR_TROOP_SPEC_COLLECTION={mergeIntoCharacter,async collect(options={}){
        if(running)throw new Error('부대별 실전 조사 진행 중');
        if(options.numbers!=null&&(!Array.isArray(options.numbers)||options.numbers.some(n=>!Number.isInteger(n)||n<1||n>8)))throw new Error('조사 번호는 1~8 정수 배열로 지정해 주세요.');
        running=true;
        const started=Date.now();
        const result={version:1,purpose:'TROOP_SPEC_COLLECTION',ok:false,qualityOk:false,complete:false,
            scope:'ELIGIBLE_UNIQUE_FULL_PRESETS',survey:null,requestedNumbers:options.numbers||null,candidateNumbers:[],
            items:[],skipped:[],errors:[],worldReturn:null};
        const progress=text=>options.progress?.(text);
        try{
            if(typeof window.TOPWAR_MARCH_LIVE_RUN!=='function'||typeof window.TOPWAR_MARCH_PRESET_SURVEY!=='function')throw new Error('부대 조사 모듈 없음');
            progress('월드 이동·암흑 검색·편성 조사 준비');
            const prepared=await window.TOPWAR_MARCH_LIVE_RUN({prepareOnly:true,number:1,silentCopy:true,progress});
            result.preparation=prepared;
            if(!prepared?.ok)throw new Error('암흑 출정 편성 화면 준비 실패: '+(prepared?.phase||prepared?.reason||'진입 결과 없음'));
            progress('번호별 영웅·군종·충원·중복 조사');
            result.survey=await window.TOPWAR_MARCH_PRESET_SURVEY({silentCopy:true,progress});
            if(result.survey.errors?.length||!result.survey.restored)throw new Error('편성 순회·원래 편성 복원 확인 실패');
            const requested=options.numbers?new Set(options.numbers):null;
            const candidates=result.survey.presets.filter(p=>p.eligible&&(!requested||requested.has(p.number))).sort((a,b)=>a.number-b.number);
            result.candidateNumbers=candidates.map(p=>p.number);
            result.skipped=result.survey.presets.filter(p=>!p.eligible||(requested&&!requested.has(p.number))).map(p=>({number:p.number,
                reasons:!p.eligible?p.reasons:['NOT_REQUESTED'],duplicateOf:p.duplicateOf||null}));
            if(!candidates.length)throw new Error('조건에 맞는 조사 대상 부대가 없음');
            for(const candidate of candidates){
                if(window.TOPWAR_SURVEY_CONTROL?.cancelled){result.cancelled=true;throw Error('사용자 중지');}
                progress(`부대${candidate.number} ${candidate.armyName} 실제 출정·리포트 조사`);
                let item;
                try{item=await window.TOPWAR_MARCH_LIVE_RUN({number:candidate.number,silentCopy:true,progress:text=>progress(`부대${candidate.number} · ${text}`)});}
                catch(error){item={ok:false,number:candidate.number,errors:[String(error)],energyUses:error.energyUses||[],worldReturn:{ok:false}};}
                result.items.push(item);
                if(!item.ok)result.errors.push({number:candidate.number,reason:item.errors?.join(' · ')||'실전 조사 미완료'});
                // Never start another attack while an earlier flow left an unverified window/return state.
                if(item.worldReturn?.ok!==true)break;
            }
            result.complete=result.items.length===candidates.length&&result.items.every(i=>i.ok===true);
            result.ok=result.complete;result.qualityOk=result.ok;
        }catch(error){result.errors.push({reason:String(error)});}
        finally{
            try{
                const panel=deployment();
                if(panel){
                    if(typeof panel.Back!=='function')throw new Error('출정 준비 창 닫기 기능 없음');
                    panel.Back();const end=Date.now()+5000;
                    while(deployment()&&Date.now()<end)await sleep(100);
                    if(deployment())throw new Error('출정 준비 창 닫기 확인 실패');
                }
                if(typeof window.TOPWAR_MARCH_RETURN_TO_WORLD!=='function')throw new Error('월드 복귀 기능 없음');
                result.worldReturn=await window.TOPWAR_MARCH_RETURN_TO_WORLD();
            }catch(error){result.ok=false;result.qualityOk=false;result.complete=false;result.errors.push({stage:'cleanup',reason:String(error)});}
            result.elapsedMs=Date.now()-started;
            result.energyUses=[...(result.preparation?.energyUses||[]),...result.items.flatMap(i=>i.energyUses||[])];
            result.energyItemCount=result.energyUses.filter(e=>e.used).reduce((sum,e)=>sum+(e.amount||0),0);
            window.TOPWAR_TROOP_SPEC_DATA=result;
            if(options.merge!==false)mergeIntoCharacter(result);
            running=false;
        }
        return result;
    }};
})();
