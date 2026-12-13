export function installPanelPosition(panel) {
  const header = panel.querySelector("#tw26-header");
  if (!header || panel.dataset.draggable) return;
  panel.dataset.draggable = "true";
  const key = "TOPWAR_ALLINONE_PANEL_POSITION_V1";
  let drag = null, suppressClick = false;
  header.style.cursor = "grab";
  header.style.touchAction = "none";
  header.style.userSelect = "none";
  header.title = "드래그하여 이동 · 클릭하여 접기/펼치기";
  function place(left, top) {
    const rect = panel.getBoundingClientRect();
    const x = Math.max(0, Math.min(left, Math.max(0, innerWidth - rect.width)));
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
  header.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("button,input,select,a")) return;
    const rect = panel.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    suppressClick = false;
    header.setPointerCapture(event.pointerId);
  });
  header.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    header.style.cursor = "grabbing";
    place(drag.left + dx, drag.top + dy);
    event.preventDefault();
  });
  const finish = event => {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moved;
    if (drag.moved) save();
    drag = null;
    header.style.cursor = "grab";
    if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId);
  };
  header.addEventListener("pointerup", finish);
  header.addEventListener("pointercancel", finish);
  header.addEventListener("lostpointercapture", finish);
  header.addEventListener("click", event => {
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
