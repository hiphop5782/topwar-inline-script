/* Read-only: run on the profession screen, then on a gathering popup/march.
 * Does not click, change profession, build, dispatch, or recall. */
(() => {
  'use strict';
  const cc = window.cc;
  if (!cc?.director?.getScene) throw Error('게임 프레임에서 실행해 주세요.');
  const result = { version: 1, purpose: 'JOB_AND_GATHER_TIME', mode: 'READ_ONLY',
    capturedAt: new Date().toISOString(), components: [], schemas: {}, marches: [], truncated: false };
  const skip = /^__|token|secret|password|credential|uid|pid|owner|playerInfo|username|nickname|avatar|chatContent/i;
  function plain(value, depth = 0, seen = new Set()) {
    if (value == null || ['number', 'boolean'].includes(typeof value)) return value;
    if (typeof value === 'string') return value.slice(0, 300);
    if (typeof value !== 'object' || depth > 3 || seen.has(value)) return undefined;
    if (value instanceof cc.Node) return { node: value.name, active: value.activeInHierarchy };
    if (value instanceof cc.Component) return { component: cc.js.getClassName(value) };
    if (cc.Asset && value instanceof cc.Asset) return undefined;
    seen.add(value);
    const out = {};
    for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(value)).slice(0, 60)) {
      if (!('value' in d) || skip.test(key)) continue;
      const next = plain(d.value, depth + 1, seen);
      if (next !== undefined) out[key] = next;
    }
    seen.delete(value); return out;
  }
  const nodes = [], stack = [cc.director.getScene()], seen = new Set();
  while (stack.length && seen.size < 60000) {
    const n = stack.pop();
    if (!n || seen.has(n) || !n.activeInHierarchy) continue;
    seen.add(n); nodes.push(n); stack.push(...(n.children || []));
  }
  const roots = nodes.filter(n => (n._components || []).some(c =>
    /profession|career|occupation|WorldResourcePopup|Tower.*Pop|March.*(Detail|Item)|BattleEmPanel/i.test(cc.js.getClassName(c))));
  const inside = n => { for (let p = n; p; p = p.parent) if (roots.includes(p)) return true; return false; };
  let budget = 350000;
  for (const n of nodes) for (const c of n._components || []) {
    const type = cc.js.getClassName(c);
    if (type === 'NWorldMapUIMyMarchComponent') for (const cell of c.cells || []) {
      if (!cell._marchId || typeof cell.getMarchInfo !== 'function') continue;
      const info = cell.getMarchInfo(cell._marchId), fields = {};
      for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(info || {}))) {
        if ('value' in d && !skip.test(key) && /time|start|end|dur|state|status|type|resource|gather|collect|load|amount|speed/i.test(key))
          fields[key] = plain(d.value);
      }
      result.marches.push(fields);
    }
    const fields = {};
    for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(c))) {
      if ('value' in d && !skip.test(key) && /career|profession|occupation/i.test(key)) fields[key] = plain(d.value);
      else if (inside(n) && 'value' in d && !skip.test(key) && /time|remain|start|end|dur|speed|resInfo|career|job|select|current|type|data/i.test(key))
        fields[key] = plain(d.value);
    }
    const label = /^cc\.(Label|RichText)$/.test(type) && inside(n) ? String(c.string || '').slice(0, 300) : null;
    if (label != null || Object.keys(fields).length) result.components.push({ type, node: n.name, fields, label });
    if (result.schemas[type]) continue;
    const methods = {};
    for (let p = c, depth = 0; p && depth < 3; p = Object.getPrototypeOf(p), depth++) {
      for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(p))) {
        if (typeof d.value !== 'function' || methods[key] ||
            !(/career|profession|occupation/i.test(key) || (inside(n) && /gather|collect|time|duration|update|show|init/i.test(key)))) continue;
        const source = String(d.value), size = Math.min(source.length, 24000, budget);
        if (size < source.length) result.truncated = true;
        if (size) methods[key] = source.slice(0, size);
        budget -= size;
      }
    }
    if (Object.keys(methods).length) result.schemas[type] = methods;
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url;
  link.download = `topwar-job-gather-time-${Date.now()}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  console.log('[직업·채집 시간 진단] 현재 화면의 정보만 저장했습니다.');
})();
