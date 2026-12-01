/* Run in the game frame console while the base is visible. Read-only. */
(async () => {
    'use strict';
    const cc = window.cc;
    const report = {version: 1, collectedAt: new Date().toISOString(), ok: false,
        scene: null, roots: [], buildings: [], entryButtons: [], truncated: false, errors: []};
    const pathOf = node => {
        const names = [], seen = new Set();
        for (let current = node; current && !seen.has(current); current = current.parent) {
            seen.add(current); names.unshift(current.name || '?');
        }
        return names.join('/');
    };
    function walk(root, visit) {
        const stack = [root], seen = new Set();
        while (stack.length && seen.size < 100000) {
            const node = stack.pop();
            if (!node || seen.has(node)) continue;
            seen.add(node); visit(node);
            stack.push(...(node.children || []));
        }
        if (stack.length) report.truncated = true;
    }
    const className = component => cc.js?.getClassName?.(component) || component.constructor?.name || '';
    const interesting = /build|tile|config|cfg|data|model|property|item|home|facility|level|grid|coord|position|type|name|id/i;
    function dataFields(object, depth = 0, visited = new Set()) {
        if (object == null || ['string','number','boolean'].includes(typeof object)) return object;
        if (typeof object !== 'object' || depth > 3 || visited.has(object)) return undefined;
        if (cc.Node && object instanceof cc.Node) return {node: pathOf(object)};
        visited.add(object);
        if (Array.isArray(object)) return {length: object.length,
            sample: object.slice(0, 6).map(value => dataFields(value, depth + 1, visited))};
        const fields = {};
        for (const key of Object.keys(object).slice(0, 200)) {
            if (!interesting.test(key) || /material|sprite|texture|assembler|eventtarget/i.test(key)) continue;
            try {
                const value = dataFields(object[key], depth + 1, visited);
                if (value !== undefined) fields[key] = value;
            } catch {}
        }
        return fields;
    }
    function componentRow(component) {
        const methods = new Set();
        for (let proto = Object.getPrototypeOf(component), depth = 0; proto && depth < 3; proto = Object.getPrototypeOf(proto), depth++) {
            for (const key of Object.getOwnPropertyNames(proto)) {
                if (/click|touch|select|open|enter|show.*(?:menu|function)|function.*(?:menu|tile)/i.test(key)) methods.add(key);
            }
        }
        return {type: className(component), fields: dataFields(component), methods: [...methods]};
    }
    try {
        const scene = cc?.director?.getScene?.();
        if (!scene) throw new Error('게임 프레임을 선택해 주세요.');
        report.scene = {name: scene.name, active: scene.active, activeInHierarchy: scene.activeInHierarchy};
        const roots = [];
        walk(scene, node => {
            if (node.name === 'BuildingNode' && /\/HomeMap\//.test(pathOf(node))) roots.push(node);
        });
        if (!roots.length) throw new Error('기지의 BuildingNode를 찾지 못했습니다. 기지 화면에서 실행해 주세요.');
        for (const root of roots) {
            report.roots.push({path: pathOf(root), childCount: root.children?.length || 0,
                active: root.active, activeInHierarchy: root.activeInHierarchy});
            walk(root, node => {
                const components = (node._components || []).filter(component => {
                    const type = className(component);
                    return type && !/^cc\./.test(type) && !/^(?:sp\.|dragonBones\.)/.test(type);
                });
                if (!components.length) return;
                if (report.buildings.length >= 2000) {report.truncated = true; return;}
                report.buildings.push({path: pathOf(node), active: node.active, activeInHierarchy: node.activeInHierarchy,
                    components: components.map(componentRow)});
            });
        }
        walk(scene, node => {
            const path = pathOf(node);
            if (node.activeInHierarchy === false || !/BuildingUINode|ItemFunctionTile|NMainUIVB/.test(path)) return;
            const button = cc.Button && node.getComponent?.(cc.Button);
            const events = (button?.clickEvents || []).map(event => ({
                component: event.component || event._componentName || '', handler: event.handler,
                customEventData: event.customEventData, target: event.target ? pathOf(event.target) : null}));
            if (!events.length) return;
            report.entryButtons.push({path, enabled: button.enabled, interactable: button.interactable,
                events, components: (node._components || []).filter(component => !/^cc\./.test(className(component))).map(componentRow)});
        });
        report.ok = !report.truncated;
    } catch (error) {report.errors.push(error?.message || String(error));}
    window.TOPWAR_BASE_BUILDING_DIAGNOSTIC = report;
    const json = JSON.stringify(report, null, 2);
    console.log(json);
    try {await navigator.clipboard.writeText(json); console.log('건물 진단 결과를 복사했습니다.');}
    catch {console.log('복사가 안 되면 copy(JSON.stringify(TOPWAR_BASE_BUILDING_DIAGNOSTIC, null, 2)) 를 실행해 주세요.');}
    return report;
})();
