/* Close registered dismiss controls only. Never infer an action from button text. */
(() => {
    const closeHandler=/^(?:close|closeBtnClick|onCloseClick|onClickClose|onBtnClose|onClose|closePanel|onClickBack|onBtnBack)$/;
    window.TOPWAR_STARTUP_POPUPS={async close(options={}){
        const cc=window.cc, sleep=ms=>new Promise(r=>setTimeout(r,ms));
        const result={ok:false,closed:[],remaining:[],errors:[]};
        function path(n){const a=[];for(;n;n=n.parent)a.unshift(n.name);return a.join('/');}
        function nodes(){const out=[],stack=[cc.director.getScene()];while(stack.length){const n=stack.pop();if(!n?.activeInHierarchy)continue;out.push(n);stack.push(...(n.children||[]));}return out;}
        function panels(){return nodes().filter(n=>/\/PopLayer\/[^/]+\/(?:BG\/)?CONTENT\/[^/]+$/.test(path(n))&&!options.ignoreNames?.includes(n.name));}
        function inside(n,root){for(;n;n=n.parent)if(n===root)return true;return false;}
        for(let attempt=0;attempt<12;attempt++){
            if(window.TOPWAR_SURVEY_CONTROL?.cancelled){result.errors.push('사용자 중지');break;}
            const opened=panels();
            if(!opened.length){await sleep(350);if(!panels().length){result.ok=true;return result;}continue;}
            // Scene traversal visits the last sibling first (the topmost dialog).
            const panel=opened[0];let frame=panel;
            while(frame.parent&&!/\/PopLayer\/[^/]+$/.test(path(frame)))frame=frame.parent;
            const candidates=nodes().filter(n=>inside(n,frame)).map(node=>({node,button:node.getComponent(cc.Button)}))
                .filter(({button})=>button&&button.interactable!==false&&button.clickEvents?.length&&
                    button.clickEvents.every(e=>e&&e.target&&closeHandler.test(e.handler)));
            const candidate=candidates.find(c=>inside(c.node,panel))||candidates[0];
            if(!candidate){result.errors.push(panel.name+'의 닫기 기능 확인 필요');break;}
            const event=candidate.button.clickEvents;
            options.progress?.('시작 팝업 닫기 · '+panel.name);
            try{
                cc.Component.EventHandler.emitEvents(event,{target:candidate.node,currentTarget:candidate.node});
                const end=Date.now()+2500;
                while(panels().includes(panel)&&Date.now()<end)await sleep(100);
                if(panels().includes(panel))throw Error('닫힘 확인 실패');
                result.closed.push({panel:panel.name,handlers:event.map(e=>e.handler)});
            }catch(e){result.errors.push(panel.name+': '+e.message);break;}
        }
        result.remaining=panels().map(n=>({name:n.name,path:path(n)}));
        if(!result.errors.length&&result.remaining.length)result.errors.push('팝업 정리 횟수 초과');
        return result;
    }};
})();
