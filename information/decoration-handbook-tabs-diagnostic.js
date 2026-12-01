/* On the decoration museum main screen: inspect only handbook and set display tabs. */
(async () => {
    const cc=window.cc, report={version:1,ok:false,tabs:[],errors:[]};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    function path(node){const parts=[];for(;node;node=node.parent)parts.unshift(node.name);return parts.join('/');}
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function compact(value,depth=0,seen=new Set()){
        if(value==null||['string','number','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>4||seen.has(value))return undefined;
        if(cc.Node&&value instanceof cc.Node)return {node:path(value)};
        if(cc.Component&&value instanceof cc.Component)return {component:cc.js.getClassName(value)};
        if(cc.Asset&&value instanceof cc.Asset)return {asset:value.name};
        seen.add(value);
        if(value instanceof Map)return {size:value.size,sample:[...value.entries()].slice(0,6).map(([key,item])=>[key,compact(item,depth+1,seen)])};
        if(Array.isArray(value))return {length:value.length,sample:value.slice(0,6).map(item=>compact(item,depth+1,seen))};
        const out={};
        for(const key of Object.keys(value).slice(0,180)){
            if(/material|sprite|texture|assembler|eventtarget/i.test(key))continue;
            try{const row=compact(value[key],depth+1,seen);if(row!==undefined)out[key]=row;}catch{}
        }
        return out;
    }
    let panel,main,initialTab;
    try{
        if(!cc?.director)throw new Error('게임 프레임에서 실행해 주세요.');
        walk(cc.director.getScene(),node=>{if(node.name==='ShoppingMallPanel'&&node.activeInHierarchy!==false)panel=node;});
        if(!panel)throw new Error('장식 박물관에서 방금 조사한 화면을 먼저 열어 주세요.');
        main=panel.getComponent('ShoppingMallPanel');initialTab=main?._tab;
        if(typeof main?.OnTogglePageClick!=='function')throw new Error('확인된 표시 탭 전환 함수 없음');
        for(const [index,componentName] of [[2,'NBuildingHandbookPanel'],[3,'DecorationSuitPanelV1']]){
            main.OnTogglePageClick(null,index);
            let target;const deadline=Date.now()+7000;
            while(Date.now()<deadline){
                walk(panel,node=>{if(node.activeInHierarchy!==false&&node.active!==false&&node.getComponent?.(componentName))target=node;});
                if(target)break;await sleep(100);
            }
            if(!target)throw new Error(componentName+' 표시 확인 실패');
            await sleep(700);
            const tab={index,component:componentName,nodes:[],methods:[]};
            walk(target,node=>{
                if(node.activeInHierarchy===false||node.active===false)return;
                const components=[];
                for(const component of node._components||[]){
                    const type=cc.js.getClassName(component);
                    if(/^cc\.|^sp\.|LocalComponent|LayoutRT|AutoFit/.test(type))continue;
                    const fields={};
                    for(const key of Object.keys(component)){
                        if(!/data|list|map|item|group|level|quality|type|id|count|own|have|suit|select|tab|index|filter/i.test(key))continue;
                        try{const value=compact(component[key]);if(value!==undefined)fields[key]=value;}catch{}
                    }
                    components.push({type,fields});
                    if(node===target){
                        for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
                            if(!/init|update|refresh|show|toggle|select|click|get.*data/i.test(key))continue;
                            const descriptor=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(component),key);
                            if(typeof descriptor?.value==='function')tab.methods.push({key,source:String(descriptor.value).slice(0,18000)});
                        }
                    }
                }
                const labels=[cc.Label,cc.RichText].filter(Boolean).map(type=>node.getComponent?.(type)?.string).filter(Boolean);
                const button=node.getComponent?.(cc.Button),toggle=node.getComponent?.(cc.Toggle);
                const events=[...(button?.clickEvents||[]),...(toggle?.checkEvents||[])].map(event=>({component:event.component||event._componentName||'',handler:event.handler,customEventData:event.customEventData}));
                if(components.length||labels.length||events.length)tab.nodes.push({path:path(node),components,labels,events});
            });
            report.tabs.push(tab);
        }
        report.ok=true;
    }catch(error){report.errors.push(error?.message||String(error));}
    finally{
        if(main&&initialTab!=null){try{main.OnTogglePageClick(null,initialTab);}catch(error){report.ok=false;report.errors.push('기존 탭 복귀 실패: '+error.message);}}
        window.TOPWAR_DECORATION_HANDBOOK_DIAGNOSTIC=report;
        const json=JSON.stringify(report,null,2);console.log(json);
        try{await navigator.clipboard.writeText(json);}catch{}
    }
    return report;
})();
