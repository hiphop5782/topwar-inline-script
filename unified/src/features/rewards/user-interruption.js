export function installUserInterruption(target, { active, stop }) {
  const interrupt = event => {
    // Game automation dispatches synthetic events; only real user input interrupts.
    if (!event.isTrusted || !active()) return;
    if (event.target?.closest?.('[data-automation-progress]') &&
        (event.type !== 'keydown' || ['Enter',' ','Tab','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key) ||
         ((event.ctrlKey || event.metaKey) && ['c','a'].includes(event.key?.toLowerCase())))) return;
    if (event.target?.closest?.('#tw-all-tabs') &&
        (event.type==='pointerdown' || (event.type==='keydown' && ['Enter',' ','Tab'].includes(event.key)))) return;
    if (event.type==='wheel' && event.target?.closest?.('.tw-all-page')) return;
    const panelControl = event.target?.closest?.("#tw-all-edge-handle, #tw26-slide-toggle, #tw26-header");
    if (panelControl && (event.type === "pointerdown" ||
        (event.type === "keydown" && ["Enter", " ", "Tab"].includes(event.key)))) return;
    if (event.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "CapsLock", "NumLock"].includes(event.key)) return;
    stop(event);
  };
  const events = ["pointerdown", "wheel", "keydown"];
  for (const name of events) target.addEventListener(name, interrupt, { capture:true, passive:true });
  return () => { for (const name of events) target.removeEventListener(name, interrupt, true); };
}
