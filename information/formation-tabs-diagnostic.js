/* On the open formation screen: visits only the three display tabs. */
(async () => {
    const cc=window.cc, report={version:1,ok:false,tabs:[],methods:{},errors:[]};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function path(node){const parts=[];for(;node;node=node.parent)parts.unshift(node.name);return parts.join('/');}
    function compact(object,depth=0,seen=new Set()){
        if(object==null||['number','string','boolean'].includes(typeof object))return object;
        if(typeof object!=='object'||depth>3||seen.has(object))return undefined;
        if(cc.Node&&object instanceof cc.Node)return {node:path(object)};
        seen.add(object);
        if(Array.isArray(object))return {length:object.length,sample:object.slice(0,8).map(value=>compact(value,depth+1,seen))};
        const out={};
        for(const key of Object.keys(object)){
            if(/sprite|material|texture|assembler|eventtarget|^node$|^_children$|^_parent$/i.test(key))continue;
            try{const value=compact(object[key],depth+1,seen);if(value!==undefined)out[key]=value;}catch{}
        }
        return out;
    }
    let initialTab=null,panel;
    try{
        if(!cc?.director)throw new Error('게임 프레임에서 실행해 주세요.');
        walk(cc.director.getScene(),node=>{if(node.name==='NFightFormationAdvMain'&&node.activeInHierarchy!==false)panel=node;});
        if(!panel)throw new Error('군진 화면을 먼저 열어 주세요.');
        const main=panel.getComponent('NFightFormationAdvMain');
        initialTab=Number(main?._nowOpType);
        for(const name of ['onClickToggle','onClickSwitch','onClickTalent','onClickLobby','onClickDetail']){
            if(typeof main?.[name]==='function')report.methods[name]=String(main[name]).slice(0,20000);
        }
        for(let index=1;index<=3;index++){
            let event,button;
            walk(panel,node=>{
                if(!path(node).endsWith('/content/uiNode/tabScroll/view/content/toggle'+index))return;
                const control=node.getComponent(cc.Toggle)||node.getComponent(cc.Button);
                const match=[...(control?.checkEvents||[]),...(control?.clickEvents||[])].find(event=>
                    event.handler==='onClickToggle'&&String(event.customEventData)===String(index));
                if(match){event=match;button=control;}
            });
            if(!event?.emit)throw new Error(index+'번 표시 탭 이벤트 없음');
            event.emit([button]);await sleep(750);
            if(Number(main._nowOpType)!==index)throw new Error(index+'번 탭 전환 확인 실패');
            const tab={index,nodes:[]};
            walk(panel,node=>{
                if(node.activeInHierarchy===false||node.active===false)return;
                const components=(node._components||[]).filter(component=>/FightFormation/i.test(cc.js.getClassName(component))).map(component=>{
                    const methods={};
                    for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(component)||{})){
                        if(/refresh|init|update|setData|onClickToggle|onClickSwitch/i.test(key)&&typeof component[key]==='function')methods[key]=String(component[key]).slice(0,12000);
                    }
                    return {type:cc.js.getClassName(component),data:compact(component),methods};
                });
                const labels=[cc.Label,cc.RichText].filter(Boolean).map(type=>node.getComponent?.(type)?.string).filter(Boolean);
                if(components.length||labels.length)tab.nodes.push({path:path(node),components,labels});
            });
            report.tabs.push(tab);
        }
        report.ok=true;
    }catch(error){report.errors.push(error?.message||String(error));}
    finally{
        if(panel&&initialTab>=1&&initialTab<=3){
            try{walk(panel,node=>{
                if(!path(node).endsWith('/content/uiNode/tabScroll/view/content/toggle'+initialTab))return;
                const control=node.getComponent(cc.Toggle)||node.getComponent(cc.Button);
                const event=[...(control?.checkEvents||[]),...(control?.clickEvents||[])].find(event=>event.handler==='onClickToggle'&&String(event.customEventData)===String(initialTab));
                event?.emit?.([control]);
            });}catch(error){report.errors.push('기존 탭 복귀: '+error.message);report.ok=false;}
        }
        window.TOPWAR_FORMATION_TABS_DIAGNOSTIC=report;
        const json=JSON.stringify(report,null,2);console.log(json);
        try{await navigator.clipboard.writeText(json);}catch{}
    }
    return report;
})();
