/* Read the open field panel. Only verified data accessors are called; no game actions are dispatched. */
(() => {
    function snapshotBeastFields(fields) {
        const result = {ok: false, qualityOk: false, fields: [], frontThreeLevelTotal: null, errors: [], warnings: []};
        const seen = new Set();
        for (const field of fields) {
            const id = field.id;
            if (!Number.isInteger(id) || id < 1 || id > 5 || seen.has(id)) {
                result.errors.push({code: 'INVALID_FIELD_ID', id}); continue;
            }
            seen.add(id);
            try {
                const cfg = field.cfg;
                const slots = field.holes.map(hole => {
                    if (!Number.isInteger(hole.id) || !Number.isInteger(hole.lv) || hole.lv < 1)
                        throw new Error('슬롯 ID 또는 레벨이 올바르지 않습니다.');
                    const copyAttrs = rows => rows.map(row => {
                        if (!row || !Number.isFinite(row.value) || row.enhanceid == null)
                            throw new Error('효과 원시값을 확인하지 못했습니다.');
                        return {conditionId: row.condition, enhancementId: row.enhanceid, rawValue: row.value};
                    });
                    const slotCfg = hole.cfg;
                    return {id: hole.id, level: hole.lv, beastId: hole.beastId || null,
                        occupied: !!hole.beastId, isOther: hole.isOther === true,
                        activationStatus: 'UNKNOWN',
                        activationEvidence: {conditionIds: field._data?.condition || [], requiredCondition: slotCfg.field_condition_id},
                        requirements: {type: slotCfg.type, minimumQuality: slotCfg.min_quality,
                            faction: slotCfg.faction, minimumLevel: slotCfg.min_level},
                        upgradeAttributes: copyAttrs(hole.getUpgradeAttr()),
                        beastAttributes: copyAttrs(hole.getBeastAttr())};
                });
                if (!slots.length || new Set(slots.map(slot => slot.id)).size !== slots.length)
                    throw new Error('슬롯이 없거나 중복됐습니다.');
                result.fields.push({id, nameKey: cfg.name, levelTotal: slots.reduce((sum, slot) => sum + slot.level, 0),
                    slotCount: slots.length, occupiedCount: slots.filter(slot => slot.occupied).length,
                    requiredFrontThreeLevelTotal: cfg.unlock_condition || 0,
                    requiredFunctionLevel: cfg.limit_func_level, slots,
                    attributeStatus: 'RAW_CONDITIONAL_VALUES', unlockStatus: 'UNKNOWN'});
            } catch (error) {result.errors.push({code: 'FIELD_READ_FAILED', id, reason: error.message});}
        }
        const firstThree = [1, 2, 3].map(id => result.fields.find(field => field.id === id));
        if (firstThree.every(Boolean)) result.frontThreeLevelTotal = firstThree.reduce((sum, field) => sum + field.levelTotal, 0);
        else result.errors.push({code: 'REQUIRED_FIELD_MISSING'});
        for (const field of result.fields) {
            if (field.id <= 3) {
                field.levelRequirementMet = true;
                field.unlockStatus = 'OPEN';
                field.unlockBasis = 'USER_CONFIRMED_REQUIRED_FIELDS';
                continue;
            }
            const expected = field.id === 4 ? 40 : 150;
            if (field.requiredFrontThreeLevelTotal !== expected) {
                result.errors.push({code: 'UNLOCK_THRESHOLD_CHANGED', id: field.id}); continue;
            }
            field.levelRequirementMet = result.frontThreeLevelTotal == null ? null : result.frontThreeLevelTotal >= expected;
            if (field.levelRequirementMet === false) {
                field.unlockStatus = 'LOCKED';
                field.unlockBasis = 'FRONT_THREE_LEVEL_TOTAL';
                // Default slots exist in locked fields; do not present them as account progress.
                field.slots = []; field.slotCount = 0; field.occupiedCount = 0; field.levelTotal = null;
            } else if (field.levelRequirementMet === true) {
                field.unlockStatus = 'OPEN';
                field.unlockBasis = 'FRONT_THREE_LEVEL_TOTAL';
            }
        }
        result.fields.sort((a, b) => a.id - b.id);
        for (const id of [4, 5]) if (!seen.has(id)) result.warnings.push({code: 'OPTIONAL_FIELD_MISSING', id});
        result.ok = result.errors.length === 0;
        result.qualityOk = result.ok && result.warnings.length === 0;
        return result;
    }
    function applyBeastSlotPresentation(field, rows) {
        const expected = field.slots.filter(slot => slot.upgradeAttributes.length || slot.beastAttributes.length);
        const matches = expected.every(slot => rows.filter(row => row.id === slot.id).length === 1);
        if (!matches || rows.some(row => !expected.some(slot => slot.id === row.id))) return false;
        for (const slot of expected) {
            const row = rows.find(row => row.id === slot.id);
            if (typeof row.signActive !== 'boolean') return false;
        }
        for (const slot of expected) {
            const row = rows.find(row => row.id === slot.id);
            slot.activationStatus = row.signActive ? 'ACTIVE' : 'INACTIVE';
            slot.activationEvidence.source = 'MATCHED_SLOT_BUTTON_AND_SIGN';
            slot.activationEvidence.presentation = row.presentation;
        }
        return true;
    }

    const result = {version: 2, collectedAt: new Date().toISOString(), ok: false, errors: []};
    try {
        const cc = window.cc;
        if (!cc?.director) throw new Error('게임 프레임에서 실행해 주세요.');
        const stack = [cc.director.getScene()], panels = [], seen = new Set();
        while (stack.length) {
            const node = stack.pop();
            if (!node || seen.has(node)) continue;
            seen.add(node); stack.push(...(node.children || []));
            if (node.name === 'EnigmaBeastFieldMainPanel' && node.activeInHierarchy !== false) panels.push(node);
        }
        if (panels.length !== 1) throw new Error('초능력 영역 메인 화면을 하나만 열어 주세요.');
        const panel = panels[0].getComponent('EnigmaBeastFieldMainPanel');
        if (!Array.isArray(panel?._fieldList)) throw new Error('영역 원본 목록을 찾지 못했습니다.');
        Object.assign(result, snapshotBeastFields(panel._fieldList));
        result.selectedIndex = panel._selectIndex;
        result.selectedFieldId = panel._fieldList[panel._selectIndex]?.id ?? null;
        const selected = result.fields.find(field => field.id === result.selectedFieldId);
        const cells = panel.slotContent?.children || [];
        const rows = cells.filter(node => node.activeInHierarchy !== false).map(node => {
            const component = node.getComponent('EnigmaBeastFieldMainPanelCell');
            const event = node.getComponent(cc.Button)?.clickEvents?.find(event => event.handler === 'onAttrClick');
            return {id: Number(event?.customEventData), signActive: component?.sign?.active,
                presentation: (node.children || []).map(child => ({name: child.name, active: child.active, visible: child.activeInHierarchy}))};
        });
        result.renderedSelectionReady = selected ? applyBeastSlotPresentation(selected, rows) : false;
        const firstCell = cells[0]?.getComponent('EnigmaBeastFieldMainPanelCell');
        result.slotActivationSchema = firstCell && typeof firstCell.updateUI === 'function' ?
            {updateUI: Function.prototype.toString.call(firstCell.updateUI).slice(0, 20000)} : null;
        for (const field of result.fields) {
            for (const slot of field.slots) {
                if (field.unlockStatus === 'OPEN' && slot.activationStatus === 'UNKNOWN') result.warnings.push({code: 'SLOT_ACTIVATION_UNCONFIRMED', fieldId: field.id, slotId: slot.id});
            }
        }
        result.qualityOk = result.ok && !result.warnings.length;
        const cell = panel._switchNode?.node?.getComponentsInChildren?.('EnigmaBeastFieldMainSelectNodeCell')?.find(c => c._data);
        result.selectionCellSchema = {};
        // Read implementations so the remaining function gate can be verified without clicking.
        if (cell) for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(Object.getPrototypeOf(cell)))) {
            if (/updateUI|on.*Click|lock|open/i.test(key) && typeof descriptor.value === 'function')
                result.selectionCellSchema[key] = Function.prototype.toString.call(descriptor.value).slice(0, 16000);
        }
    } catch (error) {result.errors.push({reason: error.message});}
    window.TOPWAR_BEAST_FIELD_DATA = result;
    const json = JSON.stringify(result, null, 2);
    console.log(json);
    if (typeof copy === 'function') copy(json);
    else navigator.clipboard?.writeText(json).catch(() => {});
    return result;
})();
