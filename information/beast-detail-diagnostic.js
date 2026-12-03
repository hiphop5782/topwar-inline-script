/* Run on an owned animal's abilities screen. Reads nodes and handler sources; never invokes game actions or getters. */
(() => {
    const cc = window.cc;
    const result = {version: 2, purpose: 'DEVELOPMENT_OPTION_MAPPING', ok: false, panels: [], nodes: [], buttons: [], errors: []};
    function path(node) {
        const parts = [], seen = new Set();
        for (let current = node; current && !seen.has(current); current = current.parent) {
            seen.add(current); parts.unshift(current.name);
        }
        return parts.join('/');
    }
    function data(value, depth = 0, seen = new Set()) {
        if (value == null || ['string', 'boolean'].includes(typeof value)) return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value !== 'object' || depth > 5 || seen.has(value)) return undefined;
        if (cc.Node && value instanceof cc.Node) return {node: path(value)};
        if (cc.Component && value instanceof cc.Component) return {component: cc.js.getClassName(value)};
        if (cc.Asset && value instanceof cc.Asset) return undefined;
        seen.add(value);
        let out;
        if (Array.isArray(value)) out = {length: value.length, sample: value.slice(0, 3).map(child => data(child, depth + 1, seen))};
        else {
            out = {};
            for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
                if (!('value' in descriptor) || /token|secret|password|credential|texture|material|assembler/i.test(key)) continue;
                const child = data(descriptor.value, depth + 1, seen);
                if (child !== undefined) out[key] = child;
            }
        }
        seen.delete(value);
        return out;
    }
    function componentInfo(component) {
        const fields = {}, methods = {}, getters = {};
        for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(component))) {
            if (!('value' in descriptor) || !/data|index|select|list|beast|buff|level|star|quality|potential|name|id/i.test(key)) continue;
            const value = data(descriptor.value);
            if (value !== undefined) fields[key] = value;
        }
        for (let proto = component, depth = 0; proto && depth < 3 && proto !== Object.prototype; proto = Object.getPrototypeOf(proto), depth++) {
            for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
                if (!/on.*click|change|next|pre|refresh|update|setData|init|buff|attr|beast|format|value|percent|name|desc/i.test(key)) continue;
                if (typeof descriptor.value === 'function' && !methods[key]) methods[key] = String(descriptor.value).slice(0, 20000);
                if (descriptor.get && !getters[key]) getters[key] = String(descriptor.get).slice(0, 12000);
            }
        }
        return {type: cc.js.getClassName(component), fields, methods, getters};
    }
    try {
        if (!cc?.director) throw new Error('게임 프레임에서 실행해 주세요.');
        const stack = [cc.director.getScene()], seen = new Set(), nodes = [];
        while (stack.length) {
            const node = stack.pop(); if (!node || seen.has(node)) continue;
            seen.add(node); stack.push(...(node.children || []));
            if (node.activeInHierarchy !== false) nodes.push(node);
        }
        const panels = nodes.filter(node => /\/PopLayer\/.*\/CONTENT\/[^/]+$/.test(path(node)) &&
            /EnigmaBeast/i.test(node.name));
        if (!panels.length) throw new Error('보유 동물의 상세 능력치 화면을 먼저 열어 주세요.');
        result.panels = panels.map(path);
        for (const node of nodes) {
            const nodePath = path(node);
            if (!result.panels.some(prefix => nodePath === prefix || nodePath.startsWith(prefix + '/'))) continue;
            const components = (node._components || []).filter(component => {
                const type = cc.js.getClassName(component);
                return !/^cc\.|^sp\./.test(type) && /beast|buff|attr|enhance/i.test(type);
            }).map(componentInfo);
            const texts = [cc.Label, cc.RichText].filter(Boolean).map(type => {
                const text = node.getComponent?.(type)?.string;
                return text ? {type: cc.js.getClassName(type), text: String(text)} : null;
            }).filter(Boolean);
            if ((texts.length || components.length) && result.nodes.length < 500)
                result.nodes.push({name: node.name, path: nodePath, texts, components});
        }
        result.buttons = window.TOPWAR_NAV.listGameButtons().filter(button => /\/PopLayer\//.test(button.path))
            .map(({id, name, path, enabled, supported, events}) => ({id, name, path, enabled, supported, events}));
        result.ok = true;
    } catch (error) {result.errors.push(error.message);}
    window.TOPWAR_BEAST_DETAIL_DIAGNOSTIC = result;
    const json = JSON.stringify(result, null, 2);
    console.log(json);
    if (typeof copy === 'function') copy(json);
    else navigator.clipboard?.writeText(json).catch(() => {});
    return result;
})();
