export function edgePlacement(side, ratio, height, panelHeight) {
  const handleTop = Math.max(8, Math.min(Math.max(8, height - 80), ratio * height));
  return { side: side === 'left' ? 'left' : 'right', handleTop,
    panelTop: Math.max(6, Math.min(handleTop - 24, height - panelHeight - 6)) };
}

export function installPanelPosition(panel) {
  const toggle = panel.querySelector('#tw26-slide-toggle');
  if (!toggle || panel.dataset.edgePanel) return;
  panel.dataset.edgePanel = 'true';
  const key = 'TOPWAR_EDGE_PANEL_POSITION_V1';
  let side = 'right', ratio = .3, drag = null, suppressClick = false;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.side === 'left') side = 'left';
    if (Number.isFinite(saved?.ratio)) ratio = Math.max(0, Math.min(1, saved.ratio));
  } catch {}
  const handle = document.createElement('button');
  handle.id = 'tw-all-edge-handle'; handle.type = 'button';
  handle.setAttribute('aria-controls', panel.id);
  handle.title = '클릭하여 열기·닫기 · 드래그하여 높이 및 좌우 위치 변경';
  const style = document.createElement('style');
  style.textContent = `
    #${panel.id}[data-edge-panel] { position:fixed!important;bottom:auto!important;border-radius:16px!important;background:rgba(20,28,40,.97)!important;border:1px solid #43526a!important;box-shadow:0 12px 40px #0008!important;transition:transform .24s ease,visibility .24s!important; }
    #${panel.id}[data-edge-side=right] { right:22px!important;left:auto!important; }
    #${panel.id}[data-edge-side=left] { left:22px!important;right:auto!important; }
    #${panel.id}[data-edge-open=true] { transform:translateX(0)!important;visibility:visible; }
    #${panel.id}[data-edge-open=false] { visibility:hidden;pointer-events:none; }
    #${panel.id}[data-edge-open=false][data-edge-side=right] { transform:translateX(calc(100% + 24px))!important; }
    #${panel.id}[data-edge-open=false][data-edge-side=left] { transform:translateX(calc(-100% - 24px))!important; }
    #${panel.id} #tw26-slide-toggle { display:none!important; }
    #tw-all-edge-handle { position:fixed;z-index:2147483647;width:20px;height:72px;padding:0;border:0;background:transparent;cursor:grab;touch-action:none;user-select:none; }
    #tw-all-edge-handle::before { content:'';display:block;position:absolute;top:0;bottom:0;width:5px;border-radius:8px;background:#91a9c8b3;box-shadow:0 0 5px #0004;transition:background .15s,width .15s; }
    #tw-all-edge-handle[data-side=right] { right:0;left:auto; }
    #tw-all-edge-handle[data-side=left] { left:0;right:auto; }
    #tw-all-edge-handle[data-side=right]::before { right:3px; }
    #tw-all-edge-handle[data-side=left]::before { left:3px; }
    #tw-all-edge-handle:hover::before,#tw-all-edge-handle[aria-expanded=true]::before { width:7px;background:#7edbc8; }
    #tw-all-edge-handle:focus-visible { outline:2px solid #7edbc8;outline-offset:-2px;border-radius:8px; }
    @media(prefers-reduced-motion:reduce) { #${panel.id}[data-edge-panel] { transition:none!important; } }
  `;
  document.head.append(style); document.body.append(handle);
  function place() {
    const p = edgePlacement(side, ratio, innerHeight, panel.getBoundingClientRect().height);
    panel.dataset.edgeSide = p.side; handle.dataset.side = p.side;
    handle.style.top = `${p.handleTop}px`;
    panel.style.setProperty('top', `${p.panelTop}px`, 'important');
  }
  function syncOpen() {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    panel.dataset.edgeOpen = String(open);
    handle.setAttribute('aria-expanded', String(open));
    handle.setAttribute('aria-label', open ? '자동화 패널 닫기' : '자동화 패널 열기');
    for (const child of panel.children) if (child !== toggle) child.inert = !open;
    place();
  }
  new MutationObserver(syncOpen).observe(toggle, { attributes:true, attributeFilter:['aria-expanded'] });
  handle.addEventListener('click', event => {
    event.stopPropagation();
    if (suppressClick) { suppressClick = false; return; }
    toggle.click(); syncOpen();
  });
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, top:parseFloat(handle.style.top), moved:false };
    suppressClick = false; handle.setPointerCapture(event.pointerId); event.stopPropagation();
  });
  handle.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    drag.moved = true;
    ratio = Math.max(0, Math.min(1, (drag.top + event.clientY - drag.y) / innerHeight));
    side = event.clientX < innerWidth / 2 ? 'left' : 'right';
    handle.style.cursor = 'grabbing'; place(); event.preventDefault(); event.stopPropagation();
  });
  const finish = event => {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moved;
    if (drag.moved) { try { localStorage.setItem(key, JSON.stringify({ side, ratio })); } catch {} }
    drag = null; handle.style.cursor = 'grab';
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  handle.addEventListener('lostpointercapture', finish);
  window.addEventListener('resize', place);
  new ResizeObserver(place).observe(panel);
  syncOpen();
}
