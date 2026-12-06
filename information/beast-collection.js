/* Read-only inventory snapshots and joins. Never dispatches equip, recycle, breed or upgrade actions. */
(() => {
    'use strict';
    function own(object, key) { return object && Object.getOwnPropertyDescriptor(object, key)?.value; }
    function plain(value, depth = 0, seen = new Set()) {
        if (value == null || ['string', 'boolean'].includes(typeof value)) return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value !== 'object' || depth > 8 || seen.has(value)) return null;
        seen.add(value);
        let result;
        if (Array.isArray(value)) result = value.map(child => plain(child, depth + 1, seen));
        else {
            result = {};
            for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
                if (!('value' in descriptor) || typeof descriptor.value === 'function' ||
                    /^(node|parent|_parent|_components)$|token|password|secret/i.test(key)) continue;
                result[key] = plain(descriptor.value, depth + 1, seen);
            }
        }
        seen.delete(value);
        return result;
    }
    function exactId(value) {
        if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value).toString();
        if (Number.isSafeInteger(value) && value >= 0) return String(value);
        if (value && typeof value === 'object') {
            const low = own(value, '_low'), high = own(value, '_high');
            if (Number.isInteger(low) && Number.isInteger(high)) {
                let bits = (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0);
                if (own(value, '_unsigned') !== true && high < 0) bits -= 1n << 64n;
                return bits >= 0n ? bits.toString() : null;
            }
        }
        return null;
    }
    // Run the game's own attribute renderer against detached label sinks. No game nodes or actions are changed.
    function readOptionValues(raw) {
        try {
            const Type = window.cc?.js?.getClassByName?.('EnigmaBeastAttr');
            if (typeof Type?.prototype?.updateUI !== 'function') return [];
            const rows = [];
            const makeRow = () => {
                const labels = {name: {}, value: {}};
                const row = {active: false, labels, getChildByName: key => labels[key] || null};
                rows.push(row); return row;
            };
            const mainContent = makeRow();
            const children = (own(raw, 'baseBuff') || []).map(makeRow);
            const renderer = Object.create(Type.prototype);
            renderer.mainContent = mainContent;
            renderer.attrContent = {children, getComponent: () => null};
            renderer.updateNodeLabel = (label, text) => {if (label) label.text = String(text);};
            renderer.updateUI(raw, 0, 0);
            return rows.map(row => {
                const displayValue = row.active ? row.labels.value.text : null;
                const match = displayValue?.match(/^\+?(-?\d+(?:\.\d+)?)(%)?$/);
                return match ? {value: Number(match[1]), unit: match[2] ? 'percent' : 'number',
                    displayValue, valueStatus: 'GAME_RENDERER'} : null;
            });
        } catch {return [];}
    }
    function normalizeBeasts(records, visible = []) {
        const items = [], errors = [], warnings = [], seen = new Set();
        for (const [index, record] of records.entries()) {
            const raw = own(record, '_data') || own(record, 'data') || record;
            const id = exactId(own(record, 'strId')) || exactId(own(raw, 'id'));
            if (!id || id === '0' || seen.has(id)) {errors.push({code: 'INVALID_OR_DUPLICATE_BEAST_ID', index, id}); continue;}
            seen.add(id);
            const evidence = visible.find(row => row.id === id);
            const cfg = own(record, '_cfg') || {};
            const metadata = window.TOPWAR_BEAST_METADATA || {};
            const values = readOptionValues(raw);
            const options = [{kind: 'main', id: own(raw, 'mainBuff')},
                ...(own(raw, 'baseBuff') || []).map(optionId => ({kind: 'base', id: optionId}))]
                .map((option, index) => {
                    const key = `${option.kind}:${option.id}`;
                    return {...option, name: metadata.optionNames?.[key] || null,
                        unit: metadata.optionUnits?.[key] || null, value: null, valueStatus: 'CALCULATION_UNVERIFIED',
                        ...(values[index] || {})};
                }).filter(option => option.id);
            const item = {id, raw: plain(raw), fields: plain(record), visibleEvidence: evidence || null,
                name: evidence?.name || metadata.typeStarNames?.[`${own(cfg, 'type')}:${own(raw, 'star')}`] || null,
                level: own(raw, 'level') ?? null, star: own(raw, 'star') ?? null,
                quality: own(cfg, 'quality') ?? own(raw, 'quality') ?? null, potential: own(raw, 'potential') ?? null,
                options};
            item.missingFields = ['name', 'level', 'star', 'quality', 'potential'].filter(key => item[key] == null);
            if (item.missingFields.length) warnings.push({code: 'BEAST_FIELDS_UNCONFIRMED', id, fields: item.missingFields});
            if (options.some(option => !option.name)) warnings.push({code: 'OPTION_NAME_UNCONFIRMED', id});
            if (options.some(option => option.value == null)) warnings.push({code: 'OPTION_VALUES_UNCONFIRMED', id});
            items.push(item);
        }
        return {ok: errors.length === 0, qualityOk: !errors.length && !warnings.length, count: items.length,
            sourceCount: records.length, items, errors, warnings};
    }
    function joinBeastSlots(inventory, fields) {
        const warnings = [], placements = new Map(), byId = new Map(inventory.items.map(item => [item.id, item]));
        const joined = fields.fields.map(field => ({...field, slots: (field.slots || []).map(slot => {
            if (field.unlockStatus !== 'OPEN' || slot.isOther) return {...slot, beast: null, linkStatus: 'FIELD_UNCONFIRMED'};
            const id = exactId(slot.beastId);
            if (!slot.occupied) return {...slot, beast: null, linkStatus: 'EMPTY'};
            if (!id || !byId.has(id)) {warnings.push({code: 'BEAST_NOT_IN_INVENTORY', fieldId: field.id, slotId: slot.id, id});
                return {...slot, beast: null, linkStatus: 'UNRESOLVED'};}
            if (!placements.has(id)) placements.set(id, []);
            placements.get(id).push({fieldId: field.id, slotId: slot.id});
            return {...slot, beast: byId.get(id), linkStatus: 'MATCHED'};
        })}));
        const complete = fields.ok === true && inventory.ok === true && !warnings.length && joined.length === 5 &&
            joined.every(field => ['OPEN', 'LOCKED'].includes(field.unlockStatus) &&
                field.slots.every(slot => ['EMPTY', 'MATCHED'].includes(slot.linkStatus)));
        const items = inventory.items.map(item => ({...item, placements: placements.get(item.id) || [],
            placementStatus: placements.has(item.id) ? 'EQUIPPED' : complete ? 'UNEQUIPPED' : 'UNKNOWN'}));
        return {ok: inventory.ok === true && fields.ok === true, qualityOk: inventory.qualityOk === true &&
            fields.qualityOk === true && !warnings.length, fields: joined, inventory: {...inventory, items},
            unassignedStatusComplete: complete, unequippedIds: items.filter(item => item.placementStatus === 'UNEQUIPPED').map(item => item.id),
            fieldWarnings: fields.warnings || [], fieldErrors: fields.errors || [], warnings};
    }
    function activePanel(name) {
        const cc = window.cc, found = [], seen = new Set(), stack = [cc?.director?.getScene()];
        while (stack.length) {
            const node = stack.pop(); if (!node || seen.has(node)) continue;
            seen.add(node); stack.push(...(node.children || []));
            if (node.name === name && node.activeInHierarchy !== false) found.push(node);
        }
        if (found.length !== 1) throw new Error(`${name} 화면을 하나만 열어 주세요.`);
        return found[0];
    }
    function schema(record) {
        const result = {};
        for (let proto = record, depth = 0; proto && depth < 3 && proto !== Object.prototype; proto = Object.getPrototypeOf(proto), depth++) {
            for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
                if (key === 'constructor' || result[key]) continue;
                const fn = descriptor.get || (typeof descriptor.value === 'function' ? descriptor.value : null);
                if (fn) result[key] = Function.prototype.toString.call(fn).slice(0, 16000);
            }
        }
        return result;
    }
    let inventory = null;
    const api = {version: '0.1.0', exactId, normalizeBeasts, joinBeastSlots,
        async collectAccount({openInventory, openFields, visitField, closeFields, progress = () => {}}) {
            inventory = null;
            const result = {ok: false, qualityOk: false, steps: [], errors: [], visitedFieldIds: []};
            let fieldOpened = false;
            try {
                progress('inventory');
                await openInventory();
                const owned = api.captureInventory();
                result.inventory = owned;
                result.steps.push('INVENTORY_CAPTURED');
                if (!owned.ok) throw new Error('보유 동물 고유 ID 확인 실패');
                if (owned.scope?.complete !== true) throw new Error('동물 목록의 종류·진영·등급·옵션 필터를 전체로 설정해 주세요.');
                progress('fields');
                await openFields(); fieldOpened = true;
                const fields = api.captureFields();
                result.slotActivationSchema = fields.slotActivationSchema;
                result.fields = fields.fields;
                result.frontThreeLevelTotal = fields.frontThreeLevelTotal;
                if (!fields.ok) throw new Error('영역 레벨 또는 해금 판정 실패');
                result.activeFieldIds = fields.fields.filter(field => field.unlockStatus === 'OPEN').map(field => field.id).sort((a, b) => a - b);
                result.activeFieldCount = result.activeFieldIds.length;
                result.steps.push('FIELD_UNLOCKS_CHECKED');
                for (const id of result.activeFieldIds) {
                    progress('field', id);
                    await visitField(id);
                    const observed = api.captureFields();
                    if (!observed.ok || observed.selectedFieldId !== id) throw new Error(`${id}영역 화면 확인 실패`);
                    const fresh = observed.fields.find(field => field.id === id);
                    if (!fresh || fresh.unlockStatus !== 'OPEN') throw new Error(`${id}영역 상태가 조사 중 변경됐습니다.`);
                    fields.fields[fields.fields.findIndex(field => field.id === id)] = fresh;
                    fields.warnings = (fields.warnings || []).filter(warning => warning.fieldId !== id)
                        .concat((observed.warnings || []).filter(warning => warning.fieldId === id));
                    result.visitedFieldIds.push(id);
                }
                fields.qualityOk = fields.ok && !(fields.warnings || []).length;
                result.steps.push('ACTIVE_FIELDS_VISITED');
                Object.assign(result, api.linkFields(fields));
                result.steps.push('BEAST_IDS_LINKED');
            } catch (error) {result.ok = false; result.errors.push({reason: error.message});}
            finally {
                if (fieldOpened) try {result.close = await closeFields();}
                catch (error) {result.close = {ok: false, reason: error.message};}
                if (fieldOpened && result.close?.ok !== true) {result.ok = false; result.qualityOk = false;}
            }
            window.TOPWAR_BEAST_COLLECTION_DATA = result;
            return result;
        },
        async waitForField(id, timeout = 8000) {
            const deadline = Date.now() + timeout;
            let stable = null;
            while (Date.now() < deadline) {
                const panel = activePanel('EnigmaBeastFieldMainPanel').getComponent('EnigmaBeastFieldMainPanel');
                const field = panel?._fieldList?.[panel._selectIndex];
                const expected = field?.holes?.map(hole => hole.id) || [];
                const rendered = (panel?.slotContent?.children || []).filter(node => node.activeInHierarchy !== false).map(node => {
                    const event = node.getComponent(window.cc.Button)?.clickEvents?.find(event => event.handler === 'onAttrClick');
                    return {id: Number(event?.customEventData), active: node.getComponent('EnigmaBeastFieldMainPanelCell')?.sign?.active};
                });
                if (field?.id === id && rendered.length === expected.length && expected.every(slotId =>
                    rendered.filter(row => row.id === slotId && typeof row.active === 'boolean').length === 1)) {
                    const signature = JSON.stringify(rendered);
                    if (signature === stable) return;
                    stable = signature;
                } else stable = null;
                await new Promise(resolve => setTimeout(resolve, 120));
            }
            throw new Error(`${id}영역 슬롯 화면 갱신 시간 초과`);
        },
        captureInventory() {
            const panel = activePanel('EnigmaBeastListPanel');
            const records = panel.getComponent('EnigmaBeastListPanel')?._data;
            if (!Array.isArray(records)) throw new Error('보유 동물 원본 목록이 없습니다.');
            const controller = panel.getComponent('EnigmaBeastListPanel');
            const filterGroups = ['_filterQualityToggles', '_filterFactionToggle', '_filterTypeToggles'];
            const complete = filterGroups.every(key => Array.isArray(controller[key]) && controller[key].length > 0 &&
                controller[key].every(toggle => toggle.isChecked === true)) && controller._randBuffSelIdx === 0;
            const visible = [], stack = [panel];
            while (stack.length) {
                const node = stack.pop();
                if (node.activeInHierarchy === false) continue;
                stack.push(...(node.children || []));
                const component = node.getComponent?.('EnigmaBeastItem');
                if (!component) continue;
                const record = own(component, '_data');
                const raw = own(record, '_data') || record;
                const id = exactId(own(record, 'strId')) || exactId(own(raw, 'id'));
                if (!id) continue;
                const texts = [], descendants = [node];
                while (descendants.length) {
                    const child = descendants.pop();
                    if (child.activeInHierarchy === false) continue;
                    descendants.push(...(child.children || []));
                    for (const type of [window.cc.Label, window.cc.RichText].filter(Boolean)) {
                        const text = child.getComponent?.(type)?.string;
                        if (text) texts.push({node: child.name, text: String(text)});
                    }
                }
                visible.push({id, texts, fields: plain(component)});
            }
            inventory = {...normalizeBeasts(records, visible), collectedAt: new Date().toISOString(),
                scope: {complete, source: 'LIST_FILTER_STATE'},
                source: 'EnigmaBeastListPanel._data', recordSchema: schema(records[0])};
            if (!complete) {inventory.qualityOk = false; inventory.warnings.push({code: 'INVENTORY_FILTER_SCOPE_UNCONFIRMED'});}
            window.TOPWAR_BEAST_INVENTORY_DATA = inventory;
            return inventory;
        },
        linkFields(fields = window.TOPWAR_BEAST_FIELD_DATA) {
            if (!inventory) throw new Error('초능력 동물 목록에서 보유 동물을 먼저 수집해 주세요.');
            if (!fields?.fields) throw new Error('초능력 영역 슬롯을 먼저 수집해 주세요.');
            const result = {...joinBeastSlots(inventory, fields), version: '0.1.0', collectedAt: new Date().toISOString(),
                inventoryCollectedAt: inventory.collectedAt, fieldsCollectedAt: fields.collectedAt};
            window.TOPWAR_BEAST_COLLECTION_DATA = result;
            return result;
        }
    };
    window.TOPWAR_BEAST_COLLECTION = api;
})();
