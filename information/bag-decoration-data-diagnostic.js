/* Inspect decoration group records and read-only accessors. No item use or composition. */
(async () => {
    const cc=window.cc,nav=window.TOPWAR_CHARACTER_NAV;
    const result={version:1,ok:false,methods:{},groups:null,recordSchemas:[],foldNodes:[],errors:[]};
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function path(node){const out=[];for(;node;node=node.parent)out.unshift(node.name);return out.join('/');}
    function findPanel(){let found;walk(cc.director.getScene(),node=>{if(node.name==='BagPanel'&&node.activeInHierarchy!==false)found=node;});return found;}
    const schemas=new Set();
    function compact(value,depth=0,seen=new Set()){
        if(value==null||['number','string','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>5||seen.has(value))return undefined;
        if(cc.Node&&value instanceof cc.Node)return {node:path(value)};
        if(cc.Component&&value instanceof cc.Component)return {component:cc.js.getClassName(value)};
        seen.add(value);
        if(Number(value._itemId)>0){
            const proto=Object.getPrototypeOf(value);
            if(proto&&!schemas.has(proto)){
                schemas.add(proto);const schema={sampleId:value._itemId,properties:[]};
                for(let p=proto,level=0;p&&level<3;p=Object.getPrototypeOf(p),level++){
                    for(const key of Object.getOwnPropertyNames(p)){
                        if(key==='constructor')continue;
                        const descriptor=Object.getOwnPropertyDescriptor(p,key);
                        if(descriptor.get)schema.properties.push({key,getter:String(descriptor.get).slice(0,10000)});
                        else if(typeof descriptor.value==='function'&&/name|item|data|amount|count/i.test(key))schema.properties.push({key,method:String(descriptor.value).slice(0,10000)});
                    }
                }
                result.recordSchemas.push(schema);
            }
        }
        if(Array.isArray(value))return value.map(item=>compact(item,depth+1,seen));
        const out={};
        for(const key of Object.keys(value)){
            if(/eventtarget|material|texture|assembler/i.test(key))continue;
            try{const row=compact(value[key],depth+1,seen);if(row!==undefined)out[key]=row;}catch{}
        }
        return out;
    }
    async function select(suffix){
        const row=nav.listGameButtons().find(row=>(row.path||'').endsWith(suffix));
        if(!row)throw new Error('탭 없음: '+suffix);
        const pressed=await nav.pressGameButton(row.id,{waitMs:650});
        if(!pressed?.ok)throw new Error('탭 전환 실패');
    }
    try{
        if(!cc?.director||!nav)throw new Error('게임 프레임에서 캐릭터 조사 메뉴를 먼저 열어 주세요.');
        if(!findPanel()){const opened=await nav.inspectAccountBag();if(!opened.ok)throw new Error(opened.reason);}
        await select('/BagPanel/ToggleContainer/toggle3');
        await select('/BagPanel/BuildingNode/ToggleContainer/toggle2');
        const panel=findPanel();let component;
        walk(panel,node=>{component=node.getComponent?.('BagDecoratorPagePanel')||component;});
        if(!component)throw new Error('장식 목록 컴포넌트 없음');
        result.groups=compact(component._itemList);
        for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
            if(/fold|expand|open|refresh|update|create|toggle|item/i.test(key)&&typeof component[key]==='function')
                result.methods[key]=String(component[key]).slice(0,25000);
        }
        walk(panel,node=>{
            if(!/foldTitle/i.test(path(node)))return;
            if(/foldTitle$/.test(path(node)))result.foldNodes.push({path:path(node),active:node.active,children:(node.children||[]).map(child=>({name:child.name,active:child.active,childCount:child.children?.length}))});
        });
        result.ok=true;
    }catch(error){result.errors.push(error?.message||String(error));}
    window.TOPWAR_BAG_DECORATION_DIAGNOSTIC=result;
    const json=JSON.stringify(result,null,2);console.log(json);
    try{await navigator.clipboard.writeText(json);}catch{}
    return result;
})();
