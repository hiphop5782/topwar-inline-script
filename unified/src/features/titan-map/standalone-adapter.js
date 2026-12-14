import { createTitanMapAutomation, inspectTitanScene } from './runtime.js';

export function createStandaloneMap(env = window) {
  let stopped = true;
  function nodes() {
    const out = [], stack = [env.cc?.director?.getScene?.()], seen = new Set();
    while (stack.length && seen.size < 60000) {
      const n = stack.pop();
      if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
      seen.add(n); out.push(n); stack.push(...(n.children || []));
    }
    return out;
  }
  function clickCenter() {
    const canvas = env.document.querySelector('canvas');
    if (!canvas) throw Error('게임 캔버스 없음');
    const r = canvas.getBoundingClientRect(), point = { bubbles:true, cancelable:true,
      view:env, clientX:r.left+r.width/2, clientY:r.top+r.height/2, button:0 };
    for (const type of ['mousedown','mouseup','click']) canvas.dispatchEvent(new env.MouseEvent(type, point));
    return true;
  }
  const world = () => nodes().some(n => n.name === 'NWorldMapUI');
  async function gotoWorld() {
    for (let attempt = 0; attempt < 30 && !stopped; attempt++) {
      if (world()) return { ok:true };
      const all = nodes();
      const close = all.flatMap(n => n._components || []).find(c => c?.ownerDialogFrame && typeof c.close === 'function');
      if (close) close.close();
      else {
        const button = all.find(n => /^(btn_?world|btn_?worldmap|btn_?map|mapbtn)$/i.test(n.name));
        const b = button?.getComponent?.(env.cc.Button);
        if (!b?.clickEvents?.length) throw Error('월드 이동 버튼을 찾지 못했습니다');
        env.cc.Component.EventHandler.emitEvents(b.clickEvents, { target:button });
      }
      await new Promise(resolve => env.setTimeout(resolve, 400));
    }
    return { ok:false };
  }
  const adapter = { cc:env.cc, document:env.document, Date:env.Date,
    setInterval:env.setInterval.bind(env), clearInterval:env.clearInterval.bind(env),
    TOPWAR: { clickCanvasCenter:clickCenter },
    TOPWAR_NAV: { detect:() => ({ state:world() ? 'WORLD' : 'BASE' }), goto:gotoWorld } };
  const api = createTitanMapAutomation(adapter, () => inspectTitanScene(adapter));
  return { ...api, on() { stopped = false; api.on(); }, off(reason) { stopped = true; api.off(reason); } };
}
