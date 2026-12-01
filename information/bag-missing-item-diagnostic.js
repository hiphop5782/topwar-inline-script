/* Run in game frame console; reads only the missing item's description. */
(async () => {
    const nav = window.TOPWAR_CHARACTER_NAV, cc = window.cc;
    if (!nav || !cc) throw new Error('게임 프레임에서 캐릭터 조사 메뉴를 먼저 열어 주세요.');
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function find(name) {
        const stack = [cc.director.getScene()];
        while (stack.length) {
            const node = stack.pop();
            if (node.name === name && node.activeInHierarchy !== false) return node;
            stack.push(...(node.children || []));
        }
    }
    function walk(root, callback) {
        const stack = [root];
        while (stack.length) { const node = stack.pop(); callback(node); stack.push(...(node.children || [])); }
    }
    function path(node) { const parts=[]; for (;node;node=node.parent) parts.unshift(node.name); return parts.join('/'); }
    if (!find('BagPanel')) {
        const opened = await nav.inspectAccountBag();
        if (!opened.ok) throw new Error(opened.reason);
    }
    const panel = find('BagPanel');
    const tab = nav.listGameButtons().find(row => /\/BagPanel\/ToggleContainer\/toggle1$/.test(row.path || ''));
    if (tab) await nav.pressGameButton(tab.id, {waitMs:600});
    let scroll, target;
    walk(panel,node=>{if(node.name==='New ScrollView') scroll=node.getComponent?.(cc.ScrollView)||scroll;});
    if (!scroll) throw new Error('가방 스크롤 없음');
    let offset=0;
    for(let page=0;page<300;page++) {
        scroll.scrollToOffset(cc.v2(0,offset),0); await sleep(300);
        walk(panel,node=>{
            const prop=node.getComponent?.('PropItem');
            if(node.activeInHierarchy!==false && Number(prop?._ItemId)===1000002) target=node;
        });
        if(target) break;
        const max=scroll.getMaxScrollOffset().y;
        if(offset>=max) break;
        offset=Math.min(max,offset+(scroll.node.getChildByName('view')?.height||scroll.node.height)*0.7);
    }
    if(!target) throw new Error('아이템 1000002를 찾지 못했습니다.');
    const button=target.getComponent(cc.Button);
    const event=button?.clickEvents?.find(value=>value.handler==='Click_ShowDeatil');
    if(!event?.emit) throw new Error('설명 선택 버튼 없음');
    event.emit([button]); await sleep(800);
    const report={itemId:1000002, selectedItemId:panel.getComponent('BagPanel')?.curItemID, targetFields:{},labels:[],panels:[]};
    const prop=target.getComponent('PropItem');
    for(const key of Object.keys(prop)) {
        const value=prop[key];
        if(value===null||['string','number','boolean'].includes(typeof value)) report.targetFields[key]=value;
    }
    walk(cc.director.getScene(),node=>{
        if(node.activeInHierarchy===false) return;
        const p=path(node);
        if(/\/CONTENT\/[^/]+$/.test(p)) report.panels.push(p);
        if(!/\/PopLayer\//.test(p)) return;
        for(const type of [cc.Label,cc.RichText].filter(Boolean)) {
            const label=node.getComponent?.(type);
            if(label?.string) report.labels.push({path:p,text:label.string});
        }
    });
    const json=JSON.stringify(report,null,2); console.log(json);
    try {await navigator.clipboard.writeText(json);} catch {}
    return report;
})();
