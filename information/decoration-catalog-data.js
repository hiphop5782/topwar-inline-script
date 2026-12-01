/* On the museum screen. Reads complete handbook/set models; changes display tabs only. */
(async () => {
    const cc=window.cc, result={version:1,ok:false,categories:[],decorations:[],sets:[],schemas:[],errors:[]};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    function walk(root,visit){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);visit(node);stack.push(...(node.children||[]));}}
    function findComponent(root,type){let found;walk(root,node=>{if(node.activeInHierarchy!==false&&node.active!==false)found=node.getComponent?.(type)||found;});return found;}
    function clone(value,depth=0,seen=new Set()){
        if(value==null||['string','number','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>5||seen.has(value))return undefined;
        if((cc.Node&&value instanceof cc.Node)||(cc.Component&&value instanceof cc.Component)||(cc.Asset&&value instanceof cc.Asset))return undefined;
        seen.add(value);
        if(value instanceof Map)return [...value.entries()].map(([key,row])=>[key,clone(row,depth+1,seen)]);
        if(Array.isArray(value))return value.map(row=>clone(row,depth+1,seen));
        const out={};for(const key of Object.keys(value)){try{const row=clone(value[key],depth+1,seen);if(row!==undefined)out[key]=row;}catch{}}
        return out;
    }
    function schema(record){
        for(let proto=Object.getPrototypeOf(record),depth=0;proto&&depth<3;proto=Object.getPrototypeOf(proto),depth++){
            for(const key of Object.getOwnPropertyNames(proto)){
                const descriptor=Object.getOwnPropertyDescriptor(proto,key);
                if(descriptor.get)result.schemas.push({key,getter:String(descriptor.get)});
                else if(typeof descriptor.value==='function'&&(key==='constructor'||/name|level|open|own|data/i.test(key)))
                    result.schemas.push({key,source:String(descriptor.value).slice(0,20000)});
            }
        }
    }
    let main,initialTab;
    try{
        if(!cc?.director)throw new Error('게임 프레임에서 실행해 주세요.');
        const scene=cc.director.getScene();
        main=findComponent(scene,'ShoppingMallPanel');
        if(!main||typeof main.OnTogglePageClick!=='function')throw new Error('장식 박물관 화면을 먼저 열어 주세요.');
        initialTab=main._tab;
        async function select(index,type){
            main.OnTogglePageClick(null,index);
            const deadline=Date.now()+7000;let component;
            while(Date.now()<deadline){component=findComponent(main.node,type);if(component)break;await sleep(100);}
            if(!component)throw new Error(type+' 진입 확인 실패');
            await sleep(700);return component;
        }
        const handbook=await select(2,'NBuildingHandbookPanel');
        if(!Array.isArray(handbook._zswToggleData))throw new Error('도감 원본 분류 배열 없음');
        const unique=new Map();
        for(const category of handbook._zswToggleData){
            if(!(category.kv instanceof Map))throw new Error('도감 그룹 목록 구조 불일치');
            result.categories.push({id:category.id,titleKey:category.title,groupIds:[...category.kv.keys()],
                subgroups:(category.subGroup||[]).map(sub=>({id:sub.subId,titleKey:sub.subTitle,groupIds:[...(sub.subKv?.keys?.()||[])]}))});
            for(const [groupId,record] of category.kv){
                if(unique.has(groupId))continue;
                if(!unique.size)schema(record);
                unique.set(groupId,{groupId,raw:clone(record)});
            }
        }
        result.decorations=[...unique.values()];
        const suits=await select(3,'DecorationSuitPanelV1');
        if(!Array.isArray(suits._infoList))throw new Error('세트 목록 원본 배열 없음');
        result.sets=suits._infoList.map(record=>({setId:record.suitId,level:record.curLevel,
            reportedHasNum:record.hasNum,reportedAllNum:record.allNum,
            groupIds:String(record.suitCfg?.group_content||'').split('|').filter(Boolean).map(Number),
            buildingIds:String(record.suitCfg?.content||'').split('|').filter(Boolean).map(Number),
            nameKey:record.suitCfg?.name,raw:clone(record)}));
        result.count=result.decorations.length;result.setCount=result.sets.length;
        result.ok=true;
    }catch(error){result.errors.push(error?.message||String(error));}
    finally{
        if(main&&initialTab!=null){try{main.OnTogglePageClick(null,initialTab);}catch(error){result.ok=false;result.errors.push('탭 복귀 실패: '+error.message);}}
        window.TOPWAR_DECORATION_CATALOG_DATA=result;
        const json=JSON.stringify(result,null,2);console.log(json);
        try{await navigator.clipboard.writeText(json);}catch{}
    }
    return result;
})();
