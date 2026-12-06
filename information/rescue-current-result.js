/* Bounded summaries and incremental JSON export. Loading never copies or downloads. */
(() => {
    function summary(data) {
        let budget=1200;
        function small(v,depth=0) {
            if(--budget<0)return '[요약 한도]';
            if(v==null||typeof v==='boolean'||typeof v==='number')return v;
            if(typeof v==='string')return v.length>300?v.slice(0,300)+'…':v;
            if(depth>=4)return Array.isArray(v)?{count:v.length}:'[상세 생략]';
            if(Array.isArray(v))return {count:v.length,sample:v.slice(0,5).map(x=>small(x,depth+1))};
            if(typeof v!=='object')return undefined;
            const out={};for(const k of Object.keys(v).slice(0,45)){
                if(/diagnostic|navigation|methods|schema|source|raw|params|attempts|node|path/i.test(k))continue;
                out[k]=small(v[k],depth+1);
            }return out;
        }
        const shortError=e=>String(e?.reason||e?.message||e||'').slice(0,600);
        const stages={};
        for(const key of ['profile','heroes','inventory','decorationCatalog','beasts','arsenal','formation','htChips','troopSpecs']){
            const s=data?.[key];if(!s)continue;
            stages[key]={ok:s.ok??s.summary?.ok,qualityOk:s.qualityOk??s.detailQualityOk,complete:s.complete,
                errors:(Array.isArray(s.errors)?s.errors:[]).slice(0,8).map(shortError),
                warnings:(Array.isArray(s.warnings)?s.warnings:[]).slice(0,5).map(shortError)};
        }
        const energyUse=e=>({itemId:e.itemId,amount:e.amount,used:e.used,ok:e.ok,before:e.before,after:e.after,reason:e.reason});
        return {exportType:'SUMMARY',fullDataPreserved:true,version:data?.schemaVersion||data?.source?.version,
            status:{ok:data?.ok,qualityOk:data?.qualityOk,pendingCollectors:data?.pendingCollectors,stages,
                troops:(data?.troopSpecs?.items||[]).slice(0,8).map(i=>({number:i.number,ok:i.ok,errors:(i.errors||[]).slice(0,3).map(shortError),energyUses:(i.energyUses||[]).slice(0,3).map(energyUse)})),
                energyItemCount:data?.troopSpecs?.energyItemCount},
            data:small(data),popupFindings:(data?.popupFindings||[]).slice(0,1)};
    }
    function* tokens(value,ancestors=new Set(),arrayItem=false) {
        if(value===null){yield 'null';return;}
        if(typeof value==='string'){
            yield '"';for(let i=0;i<value.length;i+=4096)yield JSON.stringify(value.slice(i,i+4096)).slice(1,-1);yield '"';return;
        }
        if(typeof value==='number'||typeof value==='boolean'){yield JSON.stringify(value);return;}
        if(typeof value==='bigint')throw Error('BigInt 값은 JSON으로 저장할 수 없습니다.');
        if(typeof value!=='object'){yield arrayItem?'null':'null';return;}
        if(ancestors.has(value))throw Error('순환 참조가 있어 전체 저장을 중단했습니다.');
        ancestors.add(value);
        try {
            const array=Array.isArray(value);yield array?'[':'{';let first=true;
            for(const key of array?value.keys():Object.keys(value)){
                const item=value[key];
                if(!array&&(item===undefined||typeof item==='function'||typeof item==='symbol'))continue;
                if(!first)yield ',';first=false;
                if(!array){yield JSON.stringify(key);yield ':';}
                yield* tokens(item,ancestors,array);
            }
            yield array?']':'}';
        }finally{ancestors.delete(value);}
    }
    async function save(data,{filename='topwar-result.json',onProgress=()=>{},picker=window.showSaveFilePicker}={}) {
        if(!data)throw Error('저장할 조사 결과가 없습니다.');
        let writer=null;const parts=[];let bytes=0,buffer='',chunks=0;
        if(picker)try{const handle=await picker.call(window,{suggestedName:filename,types:[{description:'JSON',accept:{'application/json':['.json']}}]});writer=await handle.createWritable();}
        catch(e){if(e.name==='AbortError')throw e;if(!['SecurityError','NotAllowedError','TypeError'].includes(e.name))throw e;}
        async function flush(){
            if(!buffer)return;const chunk=new TextEncoder().encode(buffer);buffer='';bytes+=chunk.byteLength;
            if(!writer&&bytes>32*1024*1024)throw Error('이 브라우저의 안전 저장 한도(32MB)를 넘었습니다. 파일 직접 저장을 지원하는 Chrome/Edge에서 저장해 주세요.');
            if(writer)await writer.write(chunk);else parts.push(chunk);
            onProgress(bytes);if(++chunks%8===0)await new Promise(r=>setTimeout(r,0));
        }
        try{
            for(const token of tokens(data)){buffer+=token;if(buffer.length>=65536)await flush();}
            await flush();
            if(writer)await writer.close();
            else{
                const blob=new Blob(parts,{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
                a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
            }
            return {ok:true,bytes,method:writer?'stream':'download'};
        }catch(e){try{await writer?.abort();}catch{}throw e;}
    }
    window.TOPWAR_RESULT_EXPORT={summary,tokens,save};
})();

(() => {
    document.getElementById('topwar-rescue-save')?.remove();
    const button=document.createElement('button');button.id='topwar-rescue-save';
    button.textContent='현재 조사결과 파일 저장';
    button.style.cssText='position:fixed;top:12px;left:12px;z-index:2147483647;padding:14px;background:#245938;color:white;border:1px solid white;border-radius:6px;cursor:pointer';
    button.onclick=async()=>{
        const data=window.TOPWAR_CHARACTER_SALE_DATA||window.TOPWAR_CHARACTER_NAV?.getCharacterSaleData?.()||window.TOPWAR_NAV?.getCharacterSaleData?.();
        if(!data){alert('현재 창에서 캐릭터 조사 결과를 찾지 못했습니다. 새로고침하지 말고 알려주세요.');return;}
        button.disabled=true;
        try{await window.TOPWAR_RESULT_EXPORT.save(data,{filename:'topwar-rescued-result.json',onProgress:bytes=>button.textContent='저장 중 '+(bytes/1048576).toFixed(1)+'MB'});button.textContent='저장 완료';}
        catch(e){button.textContent='현재 조사결과 파일 저장';if(e.name!=='AbortError')alert(e.message);}
        finally{button.disabled=false;}
    };
    document.body.appendChild(button);
})();
