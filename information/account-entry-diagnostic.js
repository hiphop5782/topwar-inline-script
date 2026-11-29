/* Run in the game frame console from the normal waiting screen. */
(async () => {
    'use strict';
    const cc = window.cc;
    const nav = window.TOPWAR_CHARACTER_NAV;
    const report = { version: 2, at: new Date().toISOString(), collectorLoaded: !!nav, snapshots: [] };
    function snapshot(stage) {
        const root = cc?.director?.getScene?.();
        const rows = [];
        function walk(node, parent = '', depth = 0) {
            if (!node || depth > 80) return;
            const path = `${parent}/${node.name || '?'}`;
            // Inspect inactive nodes too: scene roots can report active=false.
            const buttons = [];
            try {
                const button = cc.Button && node.getComponent?.(cc.Button);
                for (const event of button?.clickEvents || []) {
                    const component = event.component || event._componentName || event.componentName || '';
                    const handler = event.handler || event._handler || '';
                    buttons.push({ component, handler, enabled: button.enabled, interactable: button.interactable });
                }
            } catch {}
            if (buttons.length || /userinfo|profile|NMainUI|MainUIPanel/i.test(node.name || '')) {
                rows.push({ path, active: node.active, activeInHierarchy: node.activeInHierarchy, buttons });
            }
            for (const child of node.children || []) walk(child, path, depth + 1);
        }
        walk(root);
        report.snapshots.push({ stage, scene: root?.name || null, nodes: rows,
            profile: nav?.getProfileDiagnostics?.() || null });
    }
    try {
        snapshot('before');
        if (!cc?.director) report.error = '게임 프레임이 아닙니다. 콘솔의 실행 대상을 게임 프레임으로 바꿔 주세요.';
        else if (!nav) report.error = '올인원에서 캐릭터 판매·영웅 조사를 먼저 열어 주세요. 수집 버튼은 누르지 않아도 됩니다.';
    } catch (error) { report.error = String(error?.stack || error); }
    window.TOPWAR_ACCOUNT_ENTRY_DIAGNOSTIC = report;
    const json = JSON.stringify(report, null, 2);
    console.log(json);
    try { await navigator.clipboard.writeText(json); console.log('진단 결과를 복사했습니다.'); }
    catch { console.log('위 JSON을 복사해 주세요.'); }
    return report;
})();
