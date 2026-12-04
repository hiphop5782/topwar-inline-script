/* Read-only workflow survey: changes the selected saved preset only. Never attacks, recalls, saves or buys. */
(() => {
    async function surveyMarchPresets(options = {}) {
    if (window.TOPWAR_PRESET_SURVEY_RUNNING) throw new Error('편성 조사 진행 중');
    const cc = window.cc;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function nodes(root = cc.director.getScene()) {
        const out = [];
        function visit(n) {if (!n?.activeInHierarchy) return; out.push(n); for (const c of n.children || []) visit(c);}
        visit(root); return out;
    }
    function path(n) {const parts = []; for (; n; n = n.parent) parts.unshift(n.name); return parts.join('/');}
    const panel = nodes().map(n => n.getComponent('BattleEmPanel')).find(Boolean);
    if (!panel) throw new Error('암흑 유닛 출정 직전 편성 화면에서 실행해 주세요.');
    const initial = panel._PresetMarchNum;
    if (!Number.isInteger(initial) || initial < 0) throw new Error('복원할 수 있도록 먼저 저장 부대 번호 하나(예: 부대1)를 누른 뒤 실행해 주세요.');
    const params = () => JSON.parse(JSON.stringify(panel.getBattleParams()));
    const initialParams = params();
    const result = {version: 2, purpose: 'NUMBERED_PRESET_SURVEY', mode: 'NO_ATTACK_NO_RECALL',
        initialNumber: initial + 1, initialParams, presets: [], errors: [], restored: false};
    const normalize = s => String(s || '').replace(/\s/g, '');
    const excludedNames = new Set(['아말리아', '크루조', '록필드', '스나이퍼', '다이애나', '키키']);
    const excludedIds = new Set([115, 116, 117, 312]); // Verified from prior account list; names are also checked.
    // IDs verified against the game hero list; names in combat-hero-roster.json are documentation only.
    const verifiedCombatIds = new Set([145,148,151,153,154,156,159,160,162,165,166,167,168,169,170,171,172,173,174,224,226,227,228,229,230,231,232,233,234,235,236,237,238,239,240,241,325,326,327,328,329,330,331,332,333,334,335,336,337,338]);
    const heroNames = new Map();
    for (const h of [...(window.TOPWAR_CHARACTER_SALE_DATA?.heroes?.listItems || []), ...(window.TOPWAR_CHARACTER_SALE_DATA?.heroes?.items || [])]) {
        if (h.heroIdCandidate && h.name) heroNames.set(Number(h.heroIdCandidate), h.name);
    }
    function unitConfigs() {
        const map = new Map();
        function add(cfg, source) {
            if (!cfg || !Number.isFinite(Number(cfg.id))) return;
            const id = Number(cfg.id), type = Number(cfg.type);
            if (!map.has(id)) map.set(id, []);
            if (!map.get(id).some(v => v.type === type)) map.get(id).push({type, source, level: cfg.level, mechaId: cfg.mecha_id});
        }
        for (const node of nodes()) {
            const army = node.getComponent('NBattleArmy');
            if (army) add(army._army, 'NBattleArmy._army');
            const item = node.getComponent('BattleArmyItem');
            for (const record of item?.datas || []) {
                // ArmyData is the read-only configuration getter used by the verified OnShowPower method.
                try {add(record.ArmyData, 'BattleArmyItem.datas.ArmyData');} catch {}
            }
        }
        return map;
    }
    function presetFullness(params, labelText) {
        const text = String(labelText || '').replace(/<[^>]*>/g, '').replace(/,/g, '');
        const match = text.match(/(\d+)\s*\/\s*(\d+)/);
        const primaryCount = (params.armyListNew || []).reduce((sum, u) => sum + Number(u.armyNum || 0), 0);
        const extraCount = Number(params.extraArmy?.armyNum || 0);
        if (!match) return {full: null, reason: 'UNIT_CAPACITY_UNCONFIRMED', primaryCount, extraCount, labelText};
        const current = Number(match[1]), maximum = Number(match[2]);
        // Some versions include the formation reinforcement in this label; require agreement either way.
        if (maximum <= 0 || ![primaryCount, primaryCount + extraCount].includes(current))
            return {full: null, reason: 'UNIT_CAPACITY_UNCONFIRMED', primaryCount, extraCount, current, maximum, labelText};
        return {full: current === maximum, reason: current === maximum ? null : 'UNITS_NOT_FULL',
            primaryCount, extraCount, current, maximum, labelText};
    }
    function presetFingerprint(params) {
        // Hero order and each slot's unit/count matter. Different formations are not merged.
        return JSON.stringify({heroes: (params.heroList || []).map(Number), formation: params.formationV2 ?? null,
            units: (params.armyListNew || []).map(u => [Number(u.pos), Number(u.armyId), Number(u.armyNum)]).sort((a,b) => a[0]-b[0]),
            extra: params.extraArmy ? [Number(params.extraArmy.armyId), Number(params.extraArmy.armyNum)] : null});
    }
    function dialogs() {
        return new Set(nodes().filter(n => /\/PopLayer\/[^/]+\/(?:BG\/)?CONTENT\/[^/]+$/.test(path(n))).map(path));
    }
    const baselineDialogs = dialogs();
    window.TOPWAR_PRESET_SURVEY_RUNNING = true;
    try {
        const buttons = (panel.presetMarchBtnList || []).filter(n => n?.activeInHierarchy);
        const seenPresets = new Map();
        for (const button of buttons.sort((a,b) => Number(a.name)-Number(b.name))) {
            const index = Number(button.name);
            if (!Number.isInteger(index) || index < 0) continue;
            const row = {number: index + 1, eligible: false, reasons: []}; result.presets.push(row);
            options.progress?.(`부대${row.number} 편성·충원·중복 확인`, row.number);
            try {
                const target = button.getChildByName('normal') || button.getChildByName('selected');
                if (!target?.activeInHierarchy && panel._PresetMarchNum !== index) throw new Error('저장 부대 버튼 사용 불가');
                panel.onPresetMarchBtnClick({target});
                await sleep(1100);
                if (panel._PresetMarchNum !== index) throw new Error('번호 전환 확인 실패');
                if ([...dialogs()].some(p => !baselineDialogs.has(p))) throw new Error('새 안내창이 열림: 닫은 뒤 결과 확인 필요');
                row.params = params();
                row.fullness = presetFullness(row.params, panel.heroArmyNum?.string);
                if (row.fullness.full !== true) row.reasons.push(row.fullness.reason);
                row.heroes = (row.params.heroList || []).map(id => ({id: Number(id), name: heroNames.get(Number(id)) || null}));
                if (!row.heroes.length || row.heroes.every(h => !h.id)) row.reasons.push('EMPTY_HEROES');
                if (row.heroes.some(h => excludedIds.has(h.id) || excludedNames.has(normalize(h.name)))) row.reasons.push('HUNTING_HERO_INCLUDED');
                if (row.heroes.some(h => h.id && !verifiedCombatIds.has(h.id))) row.reasons.push('COMBAT_HERO_NOT_VERIFIED');
                const configs = unitConfigs();
                row.units = (row.params.armyListNew || []).filter(u => Number(u.armyNum) > 0).map(u => ({...u, configCandidates: configs.get(Number(u.armyId)) || []}));
                if (row.params.extraArmy?.armyId && Number(row.params.extraArmy.armyNum) > 0) row.units.push({...row.params.extraArmy, extra: true, configCandidates: configs.get(Number(row.params.extraArmy.armyId)) || []});
                if (!row.units.length) row.reasons.push('EMPTY_UNITS');
                const types = new Set();
                for (const unit of row.units) {
                    if (unit.configCandidates.length !== 1 || ![101,201,301].includes(unit.configCandidates[0]?.type)) row.reasons.push('ARMY_TYPE_UNCONFIRMED');
                    else types.add(unit.configCandidates[0].type);
                }
                row.armyTypes = [...types];
                if (types.size > 1) row.reasons.push('MIXED_ARMY');
                row.reasons = [...new Set(row.reasons)];
                row.armyName = types.size === 1 ? ({101:'육군',201:'해군',301:'공군'})[[...types][0]] : null;
                const fingerprint = presetFingerprint(row.params);
                if (seenPresets.has(fingerprint)) {
                    row.duplicateOf = seenPresets.get(fingerprint);
                    row.reasons.push('DUPLICATE_PRESET');
                }
                row.eligible = row.reasons.length === 0;
                if (row.eligible) seenPresets.set(fingerprint, row.number);
                console.log(`부대${row.number}: ${row.armyName || '판정 대기'} · ${row.eligible ? '조사 후보' : row.reasons.join(', ')}`);
            } catch (error) {
                row.reasons.push(String(error)); result.errors.push({number: row.number, reason: String(error)});
                if ([...dialogs()].some(p => !baselineDialogs.has(p))) break;
            }
        }
    } finally {
        try {
            if ([...dialogs()].some(p => !baselineDialogs.has(p))) throw new Error('안내창이 남아 원래 부대 복원 보류');
            const button = panel.presetMarchBtnList[initial];
            panel.onPresetMarchBtnClick({target: button.getChildByName('normal') || button.getChildByName('selected')});
            await sleep(1100);
            result.restored = panel._PresetMarchNum === initial && JSON.stringify(params()) === JSON.stringify(initialParams);
            if (!result.restored) result.errors.push({reason: '원래 편성 정보 복원 불일치'});
        } catch (error) {result.errors.push({stage:'restore', reason:String(error)});}
        window.TOPWAR_PRESET_SURVEY_RUNNING = false;
        result.candidateNumbers = result.presets.filter(p => p.eligible).map(p => p.number);
        window.TOPWAR_PRESET_SURVEY_RESULT = result;
        console.log(result);
        const text = JSON.stringify(result, null, 2);
        if(!options.silentCopy){if (typeof copy === 'function') {copy(text); console.log('번호별 편성 조사 결과 복사 완료');} else console.log(text);}
    }
    return result;
    }
    window.TOPWAR_MARCH_PRESET_SURVEY = surveyMarchPresets;
    return surveyMarchPresets(window.TOPWAR_PRESET_SURVEY_OPTIONS || {});
})();
