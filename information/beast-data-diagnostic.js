/* On the beast list screen. Read-only; never selects, recycles or breeds an animal. */
(async () => {
    const cc=window.cc, result={version:1,ok:false,count:0,samples:[],recordSchema:[],panelMethods:{},errors:[]};
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function compact(value,depth=0,seen=new Set()){
        if(value==null||['number','string','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>4||seen.has(value))return undefined;
        if(cc.Node&&value instanceof cc.Node)return {node:value.name};
        if(cc.Component&&value instanceof cc.Component)return {component:cc.js.getClassName(value)};
        if(cc.Asset&&value instanceof cc.Asset)return {asset:value.name};
        seen.add(value);
        if(Array.isArray(value))return {length:value.length,sample:value.slice(0,10).map(item=>compact(item,depth+1,seen))};
        const out={};
        for(const key of Object.keys(value).slice(0,200)){
            if(/eventtarget|material|texture|assembler/i.test(key))continue;
            try{const row=compact(value[key],depth+1,seen);if(row!==undefined)out[key]=row;}catch{}
        }
        return out;
    }
    try{
        if(!cc?.director)throw new Error('ゲーム 프레임에서 실행해 주세요.');
        let panel;
        walk(cc.director.getScene(),node=>{if(node.name==='EnigmaBeastListPanel'&&node.activeInHierarchy!==false)panel=node;});
        if(!panel)throw new Error('초능력동물 목록 화면을 먼저 열어 주세요.');
        const component=panel.getComponent('EnigmaBeastListPanel'), records=component._data;
        if(!Array.isArray(records))throw new Error('목록 원본 배열 없음');
        result.count=records.length;
        result.samples=records.slice(0,5).map(row=>compact(row));
        const record=records[0];
        for(let proto=record,depth=0;proto&&depth<3;proto=Object.getPrototypeOf(proto),depth++){
            for(const key of Object.getOwnPropertyNames(proto)){
                if(key==='constructor')continue;
                const descriptor=Object.getOwnPropertyDescriptor(proto,key);
                if(descriptor.get)result.recordSchema.push({key,getter:String(descriptor.get).slice(0,12000)});
                else if(typeof descriptor.value==='function'&&/get|data|buff|skill|level|star|quality|name|type/i.test(key))
                    result.recordSchema.push({key,source:String(descriptor.value).slice(0,12000)});
            }
        }
        for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
            if(/refresh|setData|initData|updateData|onItemClick/i.test(key)&&typeof component[key]==='function')
                result.panelMethods[key]=String(component[key]).slice(0,15000);
        }
        result.visibleItems=[];
        walk(panel,node=>{
            if(node.activeInHierarchy===false)return;
            const item=node.getComponent?.('EnigmaBeastItem');
            if(!item||result.visibleItems.length>=3)return;
            const fields={};
            for(const key of Object.keys(item)){
                if(!/data|strId|level|star|quality|type|info/i.test(key))continue;
                const value=compact(item[key]);if(value!==undefined)fields[key]=value;
            }
            result.visibleItems.push(fields);
        });
        result.ok=true;
    }catch(error){result.errors.push(error?.message||String(error));}
    window.TOPWAR_BEAST_DATA_DIAGNOSTIC=result;
    const json=JSON.stringify(result,null,2);console.log(json);
    try{await navigator.clipboard.writeText(json);}catch{}
    return result;
})();
