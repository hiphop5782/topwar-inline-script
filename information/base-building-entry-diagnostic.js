/* Read navigation implementations only. No clicks, movement, construction or upgrades. */
(() => {
    const cc = window.cc;
    const result = {version:2, ok:false, buildings:[], methods:{}, errors:[]};
    const methods = ['click','doSelectAction','ShowFunctionTile','OnFunctionClick',
        'btnMechaOnClick','BtnFormationClick','BtnStrengthenClick','OnArmyEnhanceClick',
        'ProfessionTalentNewClick','ProfessionTalentClick','arsenalClick',
        'onHeroEquipProduceClick','onSecretWeaponClick','onVipArmyClick',
        'onEnigmaBeastListClick','onEnigmaBeastViewClick','onEnigmaBeastFieldClick','ArmyV6BuildClick'];
    try {
        if(!cc?.director) throw new Error('게임 프레임에서 실행해 주세요.');
        const stack=[cc.director.getScene()],seen=new Set();
        let representative=null;
        while(stack.length) {
            const node=stack.pop();
            if(!node||seen.has(node)) continue;
            seen.add(node);stack.push(...(node.children||[]));
            const build=node.getComponent?.('BuildingItem');
            if(!build || node.activeInHierarchy===false) continue;
            representative ||= build;
            const id=Number(build._ItemId);
            if(id>=10000 && ![60000,46905].includes(id)) continue;
            result.buildings.push({id,group:build._GroupId,uid:String(build._UserBuildingId||build._Id||''),
                name:build._ItemName,model:build._NewModelPath,level:build._Level,
                type:build._curLevelConfigData?.type,pointType:build._PointType,
                typeJump:build._curLevelConfigData?.type_jump});
        }
        if(!representative) throw new Error('활성 기지 건물이 없습니다. 기지 화면에서 실행해 주세요.');
        for(const name of methods) {
            if(typeof representative[name]==='function') {
                const source=Function.prototype.toString.call(representative[name]);
                result.methods[name]={source:source.slice(0,20000),truncated:source.length>20000};
            }
        }
        result.ok=true;
    } catch(error) {result.errors.push(error?.message||String(error));}
    window.TOPWAR_BUILDING_ENTRY_DIAGNOSTIC=result;
    const json=JSON.stringify(result,null,2);console.log(json);
    navigator.clipboard?.writeText(json).catch(()=>{});
    return result;
})();
