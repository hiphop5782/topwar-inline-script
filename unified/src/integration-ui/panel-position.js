export function installPanelPosition(panel) {
  const header = panel.querySelector("#tw26-header");
  if (!header || panel.dataset.draggable) return;
  panel.dataset.draggable = "true";
  const toggle = panel.querySelector("#tw26-slide-toggle");
  const style = document.createElement("style");
  style.textContent = `
    #${panel.id}[data-draggable] { transform:none!important; }
    #${panel.id}[data-mini=true] { width:30px!important;height:58px!important;min-width:0!important;min-height:0!important;padding:0!important;border:0!important;overflow:visible!important;background:transparent!important;box-shadow:none!important; }
    #${panel.id}[data-mini=true] > :not(#tw26-slide-toggle) { display:none!important; }
    #${panel.id}[data-mini=true] #tw26-slide-toggle { left:0!important;top:0!important;border-radius:7px!important;border:1px solid #526073!important; }
  `;
  document.head.append(style);
  const syncMini = () => { panel.dataset.mini = String(toggle?.getAttribute("aria-expanded") === "false"); };
  syncMini();
  if (toggle) new MutationObserver(syncMini).observe(toggle, { attributes:true, attributeFilter:["aria-expanded"] });
  const key = "TOPWAR_ALLINONE_PANEL_POSITION_V1";
  let drag = null, suppressClick = false;
  header.style.cursor = "grab";
  header.style.touchAction = "none";
  header.style.userSelect = "none";
  header.title = "드래그하여 이동 · 클릭하여 접기/펼치기";
  if (toggle) {
    toggle.style.touchAction = "none";
    toggle.style.userSelect = "none";
    toggle.style.cursor = "grab";
  }
  function place(left, top) {
    const rect = panel.getBoundingClientRect();
    const maxX = Math.max(0, innerWidth - rect.width);
    const minX = panel.dataset.mini === "true" ? 0 : Math.min(30, maxX);
    const x = Math.max(minX, Math.min(left, maxX));
    const y = Math.max(0, Math.min(top, Math.max(0, innerHeight - rect.height)));
    panel.style.setProperty("left", `${x}px`, "important");
    panel.style.setProperty("top", `${y}px`, "important");
    panel.style.setProperty("right", "auto", "important");
    panel.style.setProperty("bottom", "auto", "important");
  }
  function save() {
    const rect = panel.getBoundingClientRect();
    try { localStorage.setItem(key, JSON.stringify({ left: rect.left, top: rect.top })); } catch {}
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) place(saved.left, saved.top);
  } catch {}
  panel.addEventListener("pointerdown", event => {
    const handle = event.target.closest("#tw26-header, #tw26-slide-toggle");
    if (!handle || event.button !== 0 || (handle === header && event.target.closest("button,input,select,a"))) return;
    const rect = panel.getBoundingClientRect();
    drag = { id: event.pointerId, handle, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    suppressClick = false;
    handle.setPointerCapture(event.pointerId);
  });
  panel.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    drag.handle.style.cursor = "grabbing";
    place(drag.left + dx, drag.top + dy);
    event.preventDefault();
  });
  const finish = event => {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moved;
    if (drag.moved) save();
    const handle = drag.handle;
    drag = null;
    handle.style.cursor = "grab";
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  };
  panel.addEventListener("pointerup", finish);
  panel.addEventListener("pointercancel", finish);
  panel.addEventListener("lostpointercapture", finish);
  panel.addEventListener("click", event => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  const fit = () => {
    if (!panel.isConnected || drag) return;
    const rect = panel.getBoundingClientRect();
    if (rect.width && rect.height) place(rect.left, rect.top);
  };
  window.addEventListener("resize", fit);
  new ResizeObserver(fit).observe(panel);
}
