/* Close report windows and return to world. Never attacks or recalls. */
(async () => {
    async function returnMarchTestToWorld() {
        const cc=window.cc;
        function activeComponent(type) {
            let found=null;
            function visit(n){if(!n?.activeInHierarchy)return;const c=n.getComponent(type);if(c)found=c;for(const child of n.children||[])visit(child);}
            visit(cc.director.getScene());return found;
        }
        const result={ok:false,closed:[],navigation:null};
        for(const type of ['BattleReportComparisonPanel','NMailBattlePanel','NMailListPanel','NMailGroupPanel','NWorldMapNEnemy','WorldMapMonsterSearchComponentNew']){
            const c=activeComponent(type);if(!c)continue;
            if(typeof c.close!=='function')throw new Error(`${type}: 닫기 기능 없음`);
            c.close();const deadline=Date.now()+5000;
            while(activeComponent(type)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
            if(activeComponent(type))throw new Error(`${type}: 닫기 확인 실패`);
            result.closed.push(type);
        }
        const nav=window.TOPWAR_NAV;
        if(!nav?.goto||!nav.STATE?.WORLD)throw new Error('월드 복귀를 위한 통합 이동 기능 없음');
        result.navigation=await nav.goto(nav.STATE.WORLD);
        if(!result.navigation?.ok)throw new Error(result.navigation?.reason||'월드 복귀 실패');
        result.finalState=nav.detect?.()?.state||null;
        if(result.finalState!==nav.STATE.WORLD)throw new Error('월드 복귀 상태 확인 실패');
        result.ok=true;return result;
    }
    window.TOPWAR_MARCH_RETURN_TO_WORLD=returnMarchTestToWorld;
    const result=await returnMarchTestToWorld();
    console.log("월드 복귀 완료",result);
    return result;
})();
