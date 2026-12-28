import { createTitanMapAutomation, inspectTitanScene } from './runtime.js';

export function createStandaloneMap(env = window) {

  function nodes() {
    const out = [], stack = [env.cc?.director?.getScene?.()], seen = new Set();
    while (stack.length && seen.size < 60000) {
      const n = stack.pop();
      if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
      seen.add(n); out.push(n); stack.push(...(n.children || []));
    }
    return out;
  }
  const world = () => nodes().some(n => n.name === 'NWorldMapUI');
  const adapter = { titanMapWorldOnly:true, cc:env.cc, document:env.document, Date:env.Date,
    setInterval:env.setInterval.bind(env), clearInterval:env.clearInterval.bind(env),
TOPWAR_NAV: { detect:() => ({ state:world() ? 'WORLD' : 'BASE' }), goto:async () => ({ ok:world() }) } };
  const api = createTitanMapAutomation(adapter, () => inspectTitanScene(adapter));
  return { ...api, on() { if (!world()) { api.off('월드 화면에서 ON을 눌러주세요'); return; } api.on(); }, off:api.off };
}
