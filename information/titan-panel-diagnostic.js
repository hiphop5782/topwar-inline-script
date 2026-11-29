/* Open Ella's equipped Titan screen, then run in the game frame console. */
(() => {
    const cc = window.cc;
    const root = cc?.director?.getScene?.();
    const result = { scene: root?.name || null, nodes: [] };
    const seen = new Set();
    function walk(node, parent = '', inPanel = false) {
        if (!node || seen.has(node)) return;
        seen.add(node);
        const path = parent ? `${parent}/${node.name}` : node.name;
        const active = node.activeInHierarchy !== false;
        const relevant = inPanel || /equip|titan|HeroDetail|HeroListPopup/i.test(node.name || '');
        if (active && relevant) {
            const row = { path, labels: [], components: [], buttons: [] };
            for (const component of node._components || []) {
                const type = cc.js?.getClassName?.(component) || component.constructor?.name || '';
                const fields = {};
                for (const key of Object.keys(component)) {
                    if (!/hero|equip|slot|quality|level|skill|item|name/i.test(key)) continue;
                    const value = component[key];
                    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) fields[key] = value;
                }
                row.components.push({ type, fields });
                if ((cc.Label && component instanceof cc.Label) || (cc.RichText && component instanceof cc.RichText)) {
                    row.labels.push(component.string);
                }
                for (const event of component.clickEvents || []) {
                    row.buttons.push({ component: event.component || event._componentName || '', handler: event.handler });
                }
            }
            if (row.components.length || /panel|popup|equip|titan/i.test(node.name || '')) result.nodes.push(row);
        }
        // Scene.active can be false while activeInHierarchy is true.
        for (const child of node.children || []) walk(child, path, active && relevant);
    }
    walk(root);
    const json = JSON.stringify(result, null, 2);
    console.log(json);
    navigator.clipboard?.writeText(json).catch(() => {});
    return result;
})();
