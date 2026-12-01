/* Read-only: inspect the already-instantiated special bag item and its callback. */
(() => {
    const cc = window.cc;
    const report = {itemId:1000002, candidates:[]};
    const seen = new Set();
    function compact(value, depth=0) {
        if(value===null || ['string','number','boolean'].includes(typeof value)) return value;
        if(!value || typeof value!=='object' || depth>2 || seen.has(value)) return undefined;
        if(value instanceof cc.Node) return {node:value.name};
        seen.add(value);
        if(Array.isArray(value)) return {length:value.length,sample:value.slice(0,2).map(item=>compact(item,depth+1))};
        const out={};
        for(const key of Object.keys(value)) {
            if(['node','_eventTargets','_components','_children','_parent'].includes(key)) continue;
            let row;try{row=compact(value[key],depth+1);}catch{continue;}
            if(row!==undefined) out[key]=row;
        }
        return out;
    }
    const stack=[cc.director.getScene()];
    while(stack.length) {
        const node=stack.pop();stack.push(...(node.children||[]));
        const prop=node.getComponent?.('PropItem');
        if(Number(prop?._ItemId)!==1000002 || node.activeInHierarchy===false) continue;
        const entry={parents:[],clickSource:String(prop.Click_ShowDeatil).slice(0,12000)};
        for(let parent=node,depth=0;parent&&depth<4;parent=parent.parent,depth++) {
            entry.parents.push({name:parent.name,components:(parent._components||[]).map(component=>({
                type:cc.js.getClassName(component),data:compact(component),
                methods:Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{}).filter(key=>/click|detail|select/i.test(key))
            }))});
        }
        report.candidates.push(entry);
    }
    const json=JSON.stringify(report,null,2);console.log(json);
    navigator.clipboard?.writeText(json).catch(()=>{});
    return report;
})();
