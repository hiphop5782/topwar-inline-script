/* DEVELOPMENT ONLY. Uses verified abilities-tab and arrow handlers. Not loaded by the account collector. */
(async () => {
    'use strict';
    async function sweepBeastOptions({expectedIds, read, next, stopped, save, restore, delay,
        now = Date.now, timeout = 4000}) {
        const result = {version: 1, purpose: 'DEVELOPMENT_OPTION_MAPPING', ok: false, complete: false,
            expectedCount: expectedIds.length, count: 0, samples: [], optionNames: {}, configurations: {}, errors: []};
        const expected = new Set(expectedIds), seen = new Set();
        const publish = () => {result.count = result.samples.length; save(result);};
        try {
            if (!expectedIds.length || expected.size !== expectedIds.length || expectedIds.some(id => !/^\d+$/.test(id)))
                throw new Error('상세 목록의 고유 ID가 없거나 중복됐습니다.');
            for (let index = 0; index < expectedIds.length; index++) {
                if (stopped()) {result.stopped = true; break;}
                const deadline = now() + timeout;
                let sample = null, signature = null;
                while (!stopped() && now() < deadline) {
                    const current = read();
                    if (!current || !expected.has(current.id)) throw new Error('현재 동물 ID 또는 목록이 변경됐습니다.');
                    if (current.id === expectedIds[index] && current.ready) {
                        const stable = JSON.stringify(current);
                        if (stable === signature) {sample = current; break;}
                        signature = stable;
                    } else signature = null;
                    await delay(120);
                }
                if (stopped()) {result.stopped = true; break;}
                if (!sample) throw new Error(`상세 화면 갱신 확인 시간 초과: ${expectedIds[index]}`);
                if (seen.has(sample.id)) throw new Error('예상보다 일찍 동물 순회가 반복됐습니다.');
                seen.add(sample.id);
                const {configuration, ready, ...entry} = sample;
                result.configurations[String(entry.cfgId)] = configuration;
                result.samples.push(entry);
                for (const option of [entry.mainOption, ...entry.baseOptions].filter(Boolean)) {
                    const key = `${option.kind}:${option.id}`;
                    const previous = result.optionNames[key];
                    if (previous && previous !== option.name) throw new Error(`옵션 이름 충돌: ${key}`);
                    result.optionNames[key] = option.name;
                }
                publish();
                if (index + 1 < expectedIds.length) await next();
            }
            result.missingIds = expectedIds.filter(id => !seen.has(id));
            result.complete = !result.stopped && !result.missingIds.length;
            result.ok = result.complete;
        } catch (error) {result.errors.push(error.message);}
        finally {
            result.missingIds = expectedIds.filter(id => !seen.has(id));
            try {result.restore = await restore();}
            catch (error) {result.restore = {ok: false, reason: error.message};}
            publish();
        }
        return result;
    }
    const state = {running: true, stopRequested: false, result: null};
    if (window.TOPWAR_BEAST_MAPPING_SWEEP?.running) throw new Error('개발용 동물 조사가 이미 실행 중입니다.');
    window.TOPWAR_BEAST_MAPPING_SWEEP = state;
    state.stop = () => {state.stopRequested = true;};
    const cc = window.cc;
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    function walk(root, visit) {
        const stack = [root], seen = new Set();
        while (stack.length) {
            const node = stack.pop(); if (!node || seen.has(node)) continue;
            seen.add(node); visit(node);
            for (let index = (node.children || []).length - 1; index >= 0; index--) stack.push(node.children[index]);
        }
    }
    function panel() {
        const panels = [];
        walk(cc.director.getScene(), node => {
            if (node.name === 'EnigmaBeastInfoPanel' && node.activeInHierarchy !== false) panels.push(node);
        });
        if (panels.length !== 1) throw new Error('보유 동물의 상세 능력치 화면을 하나만 열어 주세요.');
        return panels[0].getComponent('EnigmaBeastInfoPanel');
    }
    function text(root, name) {
        const values = [];
        walk(root, node => {
            if (node.activeInHierarchy === false || node.name !== name) return;
            for (const type of [cc.RichText, cc.Label].filter(Boolean)) {
                const value = node.getComponent?.(type)?.string;
                if (value) values.push(String(value).replace(/<[^>]*>/g, '').trim());
            }
        });
        return [...new Set(values)].length === 1 ? values[0] : null;
    }
    function option(root, id, kind) {
        return {id, kind, name: text(root, 'name'), displayedValue: text(root, 'value')};
    }
    try {
        if (!cc?.director) throw new Error('게임 프레임에서 실행해 주세요.');
        const initialPanel = panel(), initialIndex = initialPanel._currentIndex;
        if (!Array.isArray(initialPanel._dataList) || initialPanel._dataList.length > 10000)
            throw new Error('유효한 상세 동물 목록을 찾지 못했습니다.');
        const ids = initialPanel._dataList.map(record => record.strId);
        const expectedIds = ids.slice(initialIndex).concat(ids.slice(0, initialIndex));
        const originalTab = initialPanel._currentTab;
        initialPanel.onToggleClick(null, '0');
        function assertPanel() {
            const current = panel();
            if (current !== initialPanel || current._currentTab !== 0 ||
                JSON.stringify(current._dataList.map(record => record.strId)) !== JSON.stringify(ids))
                throw new Error('조사 중 상세 화면·탭·목록이 변경됐습니다.');
            return current;
        }
        const read = () => {
            const current = assertPanel(), record = current._data, raw = record?.data;
            if (!raw || record !== current._dataList[current._currentIndex]) throw new Error('동물 상세 데이터 불일치');
            let attributes, info;
            walk(current.node, node => {
                if (node.activeInHierarchy === false) return;
                const component = node.getComponent?.('EnigmaBeastInfoAttrComp');
                if (component?._data?.strId === record.strId) {
                    attributes = node.getComponent('EnigmaBeastAttr'); info = component;
                }
            });
            const rows = (attributes?.attrContent?.children || []).filter(node => node.activeInHierarchy !== false);
            const mainOption = raw.mainBuff && attributes?.mainContent ? option(attributes.mainContent, raw.mainBuff, 'main') : null;
            const baseOptions = (raw.baseBuff || []).map((id, index) => rows[index] ? option(rows[index], id, 'base') : null);
            const name = text(current.node, 'beastName');
            const ready = !!info && !!name && (!raw.mainBuff || (mainOption?.name && mainOption?.displayedValue)) &&
                rows.length === raw.baseBuff.length && baseOptions.every(row => row?.name && row?.displayedValue) &&
                Number(text(info.node, 'num')) === raw.potential;
            return {id: record.strId, cfgId: raw.cfgId, name, level: raw.level, star: raw.star,
                potential: raw.potential, quality: record.cfg.quality,
                mainOption, baseOptions, ready: !!ready, configuration: JSON.parse(JSON.stringify(record.cfg))};
        };
        state.result = await sweepBeastOptions({expectedIds, read,
            next: async () => {assertPanel().onArrowClick(null, '1');},
            stopped: () => state.stopRequested, delay,
            save: result => {
                state.result = result; window.TOPWAR_BEAST_OPTION_MAPPING = result;
                if (result.count % 25 === 0) console.log(`[동물 개발 조사] ${result.count}/${result.expectedCount}`);
            },
            restore: async () => {
                const current = assertPanel();
                const delta = initialIndex - current._currentIndex;
                if (delta) current.onArrowClick(null, String(delta));
                if (originalTab !== 0) current.onToggleClick(null, String(originalTab));
                return {ok: current._currentIndex === initialIndex && current._currentTab === originalTab};
            }});
    } catch (error) {
        state.result = {ok: false, complete: false, errors: [error.message]};
        window.TOPWAR_BEAST_OPTION_MAPPING = state.result;
    } finally {state.running = false;}
    console.log('[동물 개발 조사 결과]', state.result);
    const json = JSON.stringify(state.result, null, 2);
    if (typeof copy === 'function') copy(json);
    else try {await navigator.clipboard.writeText(json);} catch {}
    return state.result;
})();
