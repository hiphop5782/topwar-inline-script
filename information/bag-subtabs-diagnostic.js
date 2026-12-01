/* Read bag subtab structure; switches only known main tabs 3 and 4. */
(async () => {
    const cc=window.cc,nav=window.TOPWAR_CHARACTER_NAV;
    const result={version:1,ok:false,tabs:[],errors:[]};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function path(node){const names=[];for(;node;node=node.parent)names.unshift(node.name);return names.join('/');}
    function findPanel(){let panel;walk(cc.director.getScene(),node=>{if(node.name==='BagPanel'&&node.activeInHierarchy!==false)panel=node;});return panel;}
    function fields(component){
        const out={};
        for(const key of Object.keys(component)){
            if(!/data|items|list|type|index|tab|select|mode|id|count|quality|level|skill|hero|decoration/i.test(key))continue;
            try{
                const value=component[key];
                if(value==null||['string','number','boolean'].includes(typeof value))out[key]=value;
                else if(Array.isArray(value))out[key]={length:value.length,sample:value.slice(0,3).map(item=>{
                    if(!item||typeof item!=='object')return item;
                    return Object.fromEntries(Object.entries(item).filter(([key,value])=>
                        value==null||['string','number','boolean'].includes(typeof value)));
                })};
                else if(/^_?data$|^itemData$/.test(key))out[key]=Object.fromEntries(Object.entries(value).filter(([key,value])=>
                    value==null||['string','number','boolean'].includes(typeof value)));
            }catch{}
        }
        return out;
    }
    try{
        if(!cc?.director||!nav)throw new Error('게임 프레임에서 캐릭터 조사 메뉴를 먼저 열어 주세요.');
        if(!findPanel()){const opened=await nav.inspectAccountBag();if(!opened.ok)throw new Error(opened.reason);}
        for(const index of [3,4]){
            const row=nav.listGameButtons().find(row=>new RegExp('/BagPanel/ToggleContainer/toggle'+index+'$').test(row.path||''));
            if(!row)throw new Error(index+'번 가방 탭 없음');
            const selected=await nav.pressGameButton(row.id,{waitMs:600});
            if(!selected?.ok)throw new Error('가방 탭 전환 실패');
            await sleep(300);
            const panel=findPanel();if(!panel)throw new Error('가방 패널 없음');
            const tab={index,nodes:[],componentCounts:{},sampleComponents:[],methods:{}};
            const counts={};
            walk(panel,node=>{
                if(node.activeInHierarchy===false||node.active===false)return;
                const p=path(node);
                const toggle=node.getComponent?.(cc.Toggle),button=node.getComponent?.(cc.Button);
                const events=[...(toggle?.checkEvents||[]),...(button?.clickEvents||[])].map(event=>({
                    component:event.component||event._componentName||'',handler:event.handler,customEventData:event.customEventData
                }));
                const labels=[cc.Label,cc.RichText].filter(Boolean).map(type=>node.getComponent?.(type)?.string).filter(Boolean);
                if(events.length||labels.length||node.getComponent?.(cc.ScrollView))tab.nodes.push({path:p,events,labels,
                    toggle:toggle?{checked:toggle.isChecked,interactable:toggle.interactable}:null,childCount:node.children?.length});
                for(const component of node._components||[]){
                    const type=cc.js.getClassName(component);
                    if(/^cc\.|^sp\.|LocalComponent|LayoutRT|AutoFit/.test(type))continue;
                    counts[type]=(counts[type]||0)+1;
                    if(counts[type]<=3)tab.sampleComponents.push({path:p,type,fields:fields(component)});
                    if(type==='BagPanel'){
                        for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
                            if(/toggle|tab|select.*type|change.*type|show.*list|update.*list/i.test(key)&&typeof component[key]==='function')
                                tab.methods[key]=String(component[key]).slice(0,15000);
                        }
                    }
                }
            });
            tab.componentCounts=counts;result.tabs.push(tab);
        }
        result.ok=true;
    }catch(error){result.errors.push(error?.message||String(error));}
    window.TOPWAR_BAG_SUBTABS_DIAGNOSTIC=result;
    const json=JSON.stringify(result,null,2);console.log(json);
    try{await navigator.clipboard.writeText(json);}catch{}
    return result;
})();
