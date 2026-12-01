/* Open the decoration museum manually, then run in the game-frame console. Read-only. */
(async () => {
    'use strict';
    const cc=window.cc;
    const report={version:1,ok:false,buildings:[],panels:[],nodes:[],methods:[],errors:[]};
    function walk(root,visit){
        const stack=[root],seen=new Set();
        while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);visit(node);stack.push(...(node.children||[]));}
    }
    function path(node){const names=[];for(;node;node=node.parent)names.unshift(node.name);return names.join('/');}
    function compact(value,depth=0,seen=new Set()){
        if(value==null||['string','number','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>4||seen.has(value))return undefined;
        if(cc.Node&&value instanceof cc.Node)return {node:path(value)};
        if(cc.Component&&value instanceof cc.Component)return {component:cc.js.getClassName(value)};
        if(cc.Asset&&value instanceof cc.Asset)return {asset:value.name};
        seen.add(value);
        if(value instanceof Map)return {mapSize:value.size,sample:[...value.entries()].slice(0,5).map(([key,row])=>[key,compact(row,depth+1,seen)])};
        if(Array.isArray(value))return {length:value.length,sample:value.slice(0,5).map(row=>compact(row,depth+1,seen))};
        const out={};
        for(const key of Object.keys(value).slice(0,150)){
            if(/material|sprite|texture|assembler|eventtarget/i.test(key))continue;
            try{const row=compact(value[key],depth+1,seen);if(row!==undefined)out[key]=row;}catch{}
        }
        return out;
    }
    try{
        const scene=cc?.director?.getScene?.();
        if(!scene)throw new Error('게임 프레임에서 실행해 주세요.');
        const panels=[];
        walk(scene,node=>{
            const building=node.getComponent?.('BuildingItem');
            if(Number(building?._GroupId)===2400){
                const methods={};
                for(const key of ['onDecorationMuseumClick','OnTreasureBoxClick'])
                    if(typeof building[key]==='function')methods[key]=String(building[key]).slice(0,15000);
                report.buildings.push({id:building._ItemId,group:2400,name:building._ItemName,
                    uid:String(building._UserBuildingId||building._Id||''),methods});
            }
            if(node.activeInHierarchy!==false&&node.active!==false&&/\/CONTENT\/[^/]+$/.test(path(node)))panels.push(node);
        });
        if(!panels.length)throw new Error('기지에서 장식 박물관 화면을 먼저 열고 다시 실행해 주세요.');
        for(const panel of panels){
            report.panels.push(path(panel));
            walk(panel,node=>{
                if(node.activeInHierarchy===false||node.active===false)return;
                const components=[];
                for(const component of node._components||[]){
                    const type=cc.js.getClassName(component);
                    if(/^cc\.|^sp\.|LocalComponent|LayoutRT|AutoFit/.test(type))continue;
                    const fields={};
                    for(const key of Object.keys(component)){
                        if(!/data|list|item|decor|museum|build|suit|set|group|count|num|id|level|quality|select|tab|index|filter/i.test(key))continue;
                        try{const value=compact(component[key]);if(value!==undefined)fields[key]=value;}catch{}
                    }
                    components.push({type,fields});
                    if(node===panel||/Museum|Handbook|Decorat.*Panel|Decorat.*Page/i.test(type)){
                        for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
                            if(!/click|toggle|init|refresh|update|handbook|select/i.test(key))continue;
                            const descriptor=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(component),key);
                            if(typeof descriptor?.value==='function'){
                                const source=String(descriptor.value);
                                report.methods.push({type,key,source:source.slice(0,10000),truncated:source.length>10000});
                            }
                        }
                    }
                }
                const labels=[cc.Label,cc.RichText].filter(Boolean).map(type=>node.getComponent?.(type)?.string).filter(Boolean);
                const button=node.getComponent?.(cc.Button),toggle=node.getComponent?.(cc.Toggle);
                const events=[...(button?.clickEvents||[]),...(toggle?.checkEvents||[])].map(event=>({component:event.component||event._componentName||'',
                    handler:event.handler,customEventData:event.customEventData}));
                if(components.length||labels.length||events.length)report.nodes.push({path:path(node),labels,events,components});
            });
        }
        report.ok=true;
    }catch(error){report.errors.push(error?.message||String(error));}
    window.TOPWAR_DECORATION_MUSEUM_DIAGNOSTIC=report;
    const json=JSON.stringify(report,null,2);console.log(json);
    try{await navigator.clipboard.writeText(json);console.log('박물관 진단 결과를 복사했습니다.');}catch{}
    return report;
})();
