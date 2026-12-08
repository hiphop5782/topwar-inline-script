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
        function captureReward(panel,frame){
            const saved=window.TOPWAR_POPUP_EVIDENCE ||= [];
            if(saved.some(e=>e.panel===panel.name)||saved.length>=12)return;
            let budget=20000;
            const clip=(value,max=1800)=>{const text=String(value||'').slice(0,Math.min(max,Math.max(0,budget)));budget-=text.length;return text;};
            const evidence={panel:panel.name,framePath:path(frame),controls:[],components:[],labels:[]};
            for(const n of nodes().filter(n=>inside(n,frame))){
                if(budget<=0)break;
                for(const c of(n._components||[]).filter(Boolean)){
                    const events=[...(c.clickEvents||[]),...(c.checkEvents||[])].filter(Boolean);
                    if(events.length&&evidence.controls.length<30)evidence.controls.push({nodePath:clip(path(n),250),events:events.slice(0,5).map(e=>({handler:clip(e.handler,100),component:clip(e.component,100),customEventData:clip(e.customEventData,80),target:e.target?clip(path(e.target),250):null}))});
                    const type=cc.js?.getClassName?.(c)||'';
                    if(/^(?:cc\.|sp\.)/.test(type)||evidence.components.length>=12)continue;
                    const methods={};
                    for(let proto=Object.getPrototypeOf(c),depth=0;proto&&depth<3;proto=Object.getPrototypeOf(proto),depth++){
                        for(const[name,desc]of Object.entries(Object.getOwnPropertyDescriptors(proto))){
                            if(Object.keys(methods).length>=8||budget<=0)break;
                            if(/close|hide|touch|click|back|onShow|cpnEnable/i.test(name)&&typeof desc.value==='function'&&!methods[name])methods[name]=clip(String(desc.value));
                        }
                    }
                    if(Object.keys(methods).length)evidence.components.push({type:clip(type,100),methods});
                }
                if(evidence.labels.length<6)for(const t of[cc.Label,cc.RichText].filter(Boolean)){
                    const text=n.getComponent(t)?.string;if(text)evidence.labels.push(clip(text,120));
                }
            }
            saved.push(evidence);
            result.popupFindings=saved;
        }
        for(let attempt=0;attempt<12;attempt++){
            if(window.TOPWAR_SURVEY_CONTROL?.cancelled){result.errors.push('사용자 중지');break;}
            const opened=panels();
            if(!opened.length){await sleep(350);if(!panels().length){result.ok=true;return result;}continue;}
            // Scene traversal visits the last sibling first (the topmost dialog).
            const panel=opened[0];let frame=panel;
            while(frame.parent&&!/\/PopLayer\/[^/]+$/.test(path(frame)))frame=frame.parent;
            if(panel.name==='MainGiftCloseAnime'){
                options.progress?.('보상 닫힘 애니메이션 종료 확인');
                for(let tick=0;tick<20&&panels().includes(panel);tick++){
                    if(window.TOPWAR_SURVEY_CONTROL?.cancelled){result.errors.push('사용자 중지');break;}
                    await sleep(250);
                }
                if(result.errors.length)break;
                if(!panels().includes(panel)){result.closed.push({panel:panel.name,method:'NATURAL_ANIMATION_END'});continue;}
            }
            captureReward(panel,frame);
            const candidates=nodes().filter(n=>inside(n,frame)).map(node=>({node,button:node.getComponent(cc.Button)}))
                .filter(({button})=>button&&button.interactable!==false&&button.clickEvents?.length&&
                    button.clickEvents.every(e=>e&&e.target&&(closeHandler.test(e.handler)||(
                        panel.name==='rewardOutPanel'&&e.handler==='onMaskCloseClick'&&inside(e.target,panel)&&
                        e.target.getComponent?.('RewardComponentNew')
                    ))));
            const candidate=candidates.find(c=>inside(c.node,panel))||candidates[0];
            if(!candidate){result.errors.push(panel.name+'의 닫기 기능 확인 필요');break;}
            const event=candidate.button.clickEvents;
            options.progress?.('시작 팝업 닫기 · '+panel.name);
            try{
                const reward=panel.name==='rewardOutPanel'&&event.some(e=>e.handler==='onMaskCloseClick');
                for(let click=0;click<(reward?3:1)&&panels().includes(panel);click++){
                    if(reward)await sleep(450); // Verified reward controller ignores its first 0.3 seconds.
                    if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                    if(!candidate.node.activeInHierarchy||candidate.button.interactable===false)break;
                    cc.Component.EventHandler.emitEvents(event,{target:candidate.node,currentTarget:candidate.node});
                    const end=Date.now()+(reward?1000:2500);
                    while(panels().includes(panel)&&Date.now()<end)await sleep(100);
                }
                if(panels().includes(panel))throw Error('닫힘 확인 실패');
                result.closed.push({panel:panel.name,handlers:event.map(e=>e.handler)});
            }catch(e){result.errors.push(panel.name+': '+e.message);break;}
        }
        result.remaining=panels().map(n=>({name:n.name,path:path(n)}));
        if(!result.errors.length&&result.remaining.length)result.errors.push('팝업 정리 횟수 초과');
        return result;
    }};
})();
