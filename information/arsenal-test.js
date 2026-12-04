/* Development survey: verified navigation only; never equip, strengthen or consume. */
(() => {
    let running = false;
    const pause = () => new Promise(resolve => setTimeout(resolve, 100));
    function nodes(root = window.cc?.director?.getScene()) {
        const out = [];
        function visit(node) {if (!node) return; if (node.activeInHierarchy) out.push(node); for (const child of node.children || []) visit(child);}
        visit(root); return out;
    }
    function component(type) {return nodes().map(node => node.getComponent?.(type)).find(Boolean);}
    async function wait(type, predicate = () => true) {
        const end = Date.now() + 6000;
        while (Date.now() < end) {const found = component(type); if (found && predicate(found)) {await pause(); return found;} await pause();}
        throw new Error(`${type}: 화면 전환 확인 시간 초과`);
    }
    function plain(value, depth = 0, seen = new Set()) {
        if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
        if (typeof value !== 'object' || depth > 7 || seen.has(value) || value instanceof window.cc.Node || value instanceof window.cc.Component) return undefined;
        seen.add(value);
        const out = Array.isArray(value) ? value.map(v => plain(v, depth + 1, seen)) : Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(value)).filter(([key, d]) => 'value' in d && !/callback|token|password|secret/i.test(key)).map(([key, d]) => [key, plain(d.value, depth + 1, seen)]).filter(([, v]) => v !== undefined));
        seen.delete(value); return out;
    }
    function snapshot(panel) {
        return nodes(panel.node).map(node => ({name: node.name, texts: [node.getComponent?.(window.cc.Label)?.string, node.getComponent?.(window.cc.RichText)?.string].filter(Boolean),
            records: (node._components || []).filter(c => /ArmyMastery|ArmyEquipNewConfigurationEquipCell/.test(window.cc.js.getClassName(c))).map(c => ({type: window.cc.js.getClassName(c), data: plain(c._data ?? c.m_data ?? c._currAMTData), position: c.m_pos}))})).filter(row => row.texts.length || row.records.length);
    }
    async function close(type) {const c = component(type); if (c) {c.close(); const end = Date.now() + 4000; while (component(type) && Date.now() < end) await pause(); if (component(type)) throw new Error(`${type}: 창 닫기 실패`);}}
    window.TOPWAR_ARSENAL_TEST = {async run(progress = () => {}) {
        const options = typeof progress === 'function' ? {progress} : progress;
        progress = options.progress || (() => {});
        if (running) throw new Error('무기고 조사 진행 중');
        running = true;
        const result = {version: 1, purpose: 'ARSENAL_TEST', ok: false, armies: [], errors: [], restored: false};
        let strength, equipment, originalStrength, originalEquipment, originalPage, main, equipmentWasOpen = false;
        try {
            main = component('ArmyEquipAndScienceMainPanel');
            if (!main && options.open) {await options.open(); main = await wait('ArmyEquipAndScienceMainPanel');}
            if (!main) throw new Error('무기고 창을 열고 실행해 주세요.');
            originalPage = main._lastPageIndex;
            if (component('ArmyEquipNewItemDesPop') || component('ArmyMasteryPropertyPanel') || component('ArmyMasteryPanel')) throw new Error('장비·전문강화 상세 창을 닫고 무기고에서 실행해 주세요.');
            equipment = component('ArmyEquipNewConfigurationPanel');
            equipmentWasOpen = !!equipment;
            originalEquipment = equipment?.m_selectArmyTab;
            if (equipment) await close('ArmyEquipNewConfigurationPanel');
            main.OnTypePageClick(null, '1');
            strength = await wait('ArmyStrengthViewNew'); originalStrength = strength._armyType;
            for (const id of [101, 201, 301]) {
                const row = {id, name: ({101: '육군', 201: '해군', 301: '공군'})[id]}; result.armies.push(row); progress(row.name + ' 전문강화');
                try {
                    strength.onArmyToggleClick(null, String(id));
                    await wait('ArmyStrengthViewNew', c => c._armyType === id);
                    strength.onArmyMasteryClick();
                    const mastery = await wait('ArmyMasteryPanel', c => c._armyType === id);
                    row.mastery = snapshot(mastery);
                    mastery.onBuffDetailClick();
                    row.masteryEffects = snapshot(await wait('ArmyMasteryPropertyPanel', c => c._armyType === id));
                } catch (error) {result.errors.push({army: id, feature: 'mastery', reason: error.message});}
                finally {await close('ArmyMasteryPropertyPanel'); await close('ArmyMasteryPanel');}
            }
            main.onEquipShowClick(); equipment = await wait('ArmyEquipNewConfigurationPanel');
            if (originalEquipment == null) originalEquipment = equipment.m_selectArmyTab;
            for (const row of result.armies) {
                progress(row.name + ' 무기장비');
                try {
                    const toggle = equipment.toggleArmyType?.find(t => Number(t.node.name) === row.id);
                    if (!toggle || !toggle.node.activeInHierarchy) throw new Error('군종 탭 없음 또는 잠김');
                    equipment.toggleClickEvent(toggle);
                    await wait('ArmyEquipNewConfigurationPanel', c => c.m_selectArmyTab === row.id);
                    row.equipment = snapshot(equipment);
                } catch (error) {result.errors.push({army: row.id, feature: 'equipment', reason: error.message});}
            }
        } catch (error) {result.errors.push({reason: error.message});}
        finally {
            try {
                if (equipment && component('ArmyEquipNewConfigurationPanel')) {
                    const toggle = equipment.toggleArmyType?.find(t => Number(t.node.name) === originalEquipment);
                    if (toggle) equipment.toggleClickEvent(toggle);
                    await close('ArmyEquipNewConfigurationPanel');
                }
                if (strength && originalStrength != null) strength.onArmyToggleClick(null, String(originalStrength));
                if (main && originalPage != null) main.OnTypePageClick(null, String(originalPage));
                if (equipmentWasOpen) {
                    main.onEquipShowClick();
                    const restored = await wait('ArmyEquipNewConfigurationPanel');
                    const toggle = restored.toggleArmyType?.find(t => Number(t.node.name) === originalEquipment);
                    if (!toggle) throw new Error('원래 장비 탭 복원 실패');
                    restored.toggleClickEvent(toggle);
                }
                result.restored = !!strength;
            } catch (error) {result.errors.push({feature: 'restore', reason: error.message});}
            running = false;
        }
        result.ok = result.armies.length === 3 && result.errors.length === 0;
        result.qualityOk = result.ok;
        result.warnings = [];
        result.scope = '군종별 전문 레벨·누적 효과 및 착용 장비 ID·위치·강화·잠금·합산 효과';
        result.omittedDetails = ['장비별 이름·등급·개별 옵션은 합의된 수집 범위에서 제외'];
        window.TOPWAR_ARSENAL_TEST_RESULT = result; return result;
    }};
})();
