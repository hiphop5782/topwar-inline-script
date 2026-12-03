/* Verified UI navigation and read-only controller queries. No upgrade or equip actions. */
(() => {
    'use strict';
    let running = false;
    function nodes(root = window.cc?.director?.getScene()) {
        const out = [];
        function visit(n) {if (!n?.activeInHierarchy) return; out.push(n); for (const child of n.children || []) visit(child);}
        visit(root); return out;
    }
    function find(type) {return nodes().map(n => n.getComponent?.(type)).find(Boolean);}
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function wait(type, check = () => true) {
        const end = Date.now() + 6500;
        while (Date.now() < end) {const c = find(type); if (c && check(c)) {await sleep(150); return c;} await sleep(100);}
        throw new Error(`${type}: 화면 준비 확인 실패`);
    }
    function plain(v, depth = 0, seen = new Set()) {
        if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) return v;
        if (typeof v !== 'object' || depth > 7 || seen.has(v) || v instanceof window.cc.Node || v instanceof window.cc.Component) return undefined;
        seen.add(v);
        const out = Array.isArray(v) ? v.map(x => plain(x, depth + 1, seen)) : Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(v)).filter(([k, d]) => 'value' in d && !/token|secret|callback/i.test(k)).map(([k, d]) => [k, plain(d.value, depth + 1, seen)]).filter(([, x]) => x !== undefined));
        seen.delete(v); return out;
    }
    function labels(root) {
        return nodes(root).map(n => ({name: n.name, texts: [n.getComponent?.(window.cc.Label)?.string, n.getComponent?.(window.cc.RichText)?.string].filter(Boolean)})).filter(n => n.texts.length);
    }
    async function close(type) {
        const c = find(type); if (!c) return;
        c.close(); const end = Date.now() + 4000;
        while (find(type) && Date.now() < end) await sleep(100);
        if (find(type)) throw new Error(`${type}: 닫기 실패`);
    }
    function readTalent(item, mapping) {
        const cfg = item._talentCfg, tree = item.treeCfg;
        const ref = mapping.find(n => n.gameGroupId === item._groupId);
        if (!ref || tree?.position !== ref.treePosition || tree?.max_lv !== ref.maxLevel) throw new Error(`특성 좌표 검증 실패: ${item._groupId}`);
        const level = cfg?.formation_talent_lv;
        if (!Number.isInteger(level) || level < 0 || level > ref.maxLevel) throw new Error(`특성 단계 오류: ${item._groupId}`);
        return {coordinateId: ref.coordinateId, row: ref.row, column: ref.column, groupId: item._groupId,
            talentId: item._talentId, level, maxLevel: ref.maxLevel, pointsPerLevel: ref.pointsPerLevel,
            estimatedSpent: level * ref.pointsPerLevel, nextCost: cfg.research_need,
            effects: {ids: cfg.effect_id, values: cfg.effect_value}, config: plain(cfg)};
    }
    window.TOPWAR_FORMATION_COLLECTION = {readTalent, async collect(options = {}) {
        if (running) throw new Error('군진 조사 진행 중');
        running = true;
        const result = {version: 1, purpose: 'FORMATION_COLLECTION', ok: false, qualityOk: false,
            formations: [], science: null, talents: null, errors: [], warnings: [], restored: false};
        let main, originalId, originalTab;
        const progress = text => options.progress?.(text);
        try {
            main = find('NFightFormationAdvMain');
            if (!main && options.open) {await options.open(); main = await wait('NFightFormationAdvMain');}
            if (!main) throw new Error('군진 메인 화면에서 실행해 주세요.');
            // Require a clean main panel so an unrelated child popup is never closed.
            if (nodes().some(n => /\/CONTENT\/[^/]+$/.test(path(n)) && n !== main.node)) throw new Error('군진 상세 창을 닫고 실행해 주세요.');
            originalId = main._nowChoiceData?.id; originalTab = main._nowOpType;
            const c = main._ffac;
            for (const [id, name] of [[1001, '샤크'], [1002, '스콜피온'], [1003, '이글']]) {
                progress(name);
                try {
                    if (c.getAdvFormation(id)?.id !== id) throw new Error('군진 설정 없음');
                    main.onFormationSelect(id);
                    await sleep(900);
                    const row = {id, name, level: c.getAdvFormationLevel(id), quality: c.getAdvFormationQuality(id), tabs: []};
                    result.formations.push(row);
                    for (const [tab, type, layer] of [[1, 'NFightFormationAdvMainQuality', 'qualityLayer'], [2, 'NFightFormationAdvMainMastery', 'masteryLayer'], [3, 'NFightFormationAdvMainLevelUp', 'levelLayer']]) {
                        main.onClickToggle(null, String(tab));
                        await wait(type, panel => panel._fid === id && main._nowOpType === tab);
                        row.tabs.push({tab, labels: labels(main[layer])});
                    }
                    row.slots = c.getAdvMaseryCells(id).map(position => ({position, slot: c.cellIndex2Id(position) + 1,
                        level: c.getAdvFormationMastery(id, position), maxLevel: c.getAdvFormationMaxMastery(id, position),
                        unlocked: !c.useAdvancedMastery() || c.isAdvFormationMasteryUnlocked(id, position)}));
                } catch (error) {result.errors.push({feature: 'formation', id, reason: error.message});}
            }
            progress('군진 과학기술');
            try {
                main.onClickLobby();
                const lobby = await wait('FightFormationAdvLobby');
                const lc = lobby._ffac, groups = new Map();
                for (const type of lc.typeArray) for (const cfg of lc.typeDataObj[type] || []) groups.set(cfg.group, cfg);
                const items = [];
                for (const cfg of groups.values()) {
                    const level = lc.getLearnedFormationLevel(cfg.type, cfg.group);
                    lobby.onClickItem(cfg.group, level); await sleep(150);
                    items.push({group: cfg.group, type: cfg.type, name: lobby.titleLab?.string || cfg.group_name,
                        level, config: plain(lc.getFormationConfig(cfg.group, Math.max(level, 1)))});
                }
                result.science = {items, totalLevel: lc.getTotalLearnedLevel(), expectedMaxTotal: 240};
                if (items.length !== 5) result.warnings.push(`과학기술 종류 ${items.length}개: 예상 5개와 다름`);
            } catch (error) {result.errors.push({feature: 'science', reason: error.message});}
            finally {await close('FightFormationAdvLobby');}
            progress('군진 특성');
            try {
                main.onClickTalent();
                const panel = await wait('FightFormationAdvTalentPanel', p => p._talentItems?.size > 0);
                const mapping = window.TOPWAR_FORMATION_TALENT_MAP.nodes;
                const items = [...panel._talentItems.values()].map(entry => readTalent(entry.item, mapping));
                const remaining = Number(panel.talentPointLabel?.string);
                if (!Number.isFinite(remaining)) throw new Error('잔여 특성 포인트 확인 실패');
                if (items.length !== mapping.length || new Set(items.map(i => i.coordinateId)).size !== mapping.length) throw new Error('특성 노드 누락·중복');
                const estimatedSpent = items.reduce((sum, i) => sum + i.estimatedSpent, 0);
                result.talents = {items, remaining, estimatedSpent, estimatedTotal: remaining + estimatedSpent,
                    pointCalculation: 'REFERENCE_COST_PER_LEVEL', buffs: labels(panel.buffList)};
                result.warnings.push('특성 사용·총 포인트는 기준 비용표 계산값이며 과거 단계별 비용은 미검증');
            } catch (error) {result.errors.push({feature: 'talents', reason: error.message});}
            finally {await close('FightFormationAdvTalentPanel');}
        } catch (error) {result.errors.push({reason: error.message});}
        finally {
            try {
                if (main && originalId != null) {
                    main.onFormationSelect(originalId); await sleep(900);
                    main.onClickToggle(null, String(originalTab));
                    result.restored = main._nowChoiceData?.id === originalId && main._nowOpType === originalTab;
                    if (!result.restored) throw new Error('원래 군진·탭 복원 확인 실패');
                }
            } catch (error) {result.errors.push({feature: 'restore', reason: error.message});}
            running = false;
        }
        result.ok = result.errors.length === 0 && result.formations.length === 3 && result.formations.every(f => f.tabs.length === 3) && !!result.science && !!result.talents;
        result.qualityOk = result.ok && result.warnings.length === 0;
        window.TOPWAR_FORMATION_COLLECTION_RESULT = result; return result;
    }};
    function path(n) {const parts = []; for (; n; n = n.parent) parts.unshift(n.name); return parts.join('/');}
})();
