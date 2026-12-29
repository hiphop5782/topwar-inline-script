export function installUserInterruption(target, { active, stop }) {
  const interrupt = event => {
    // Game automation dispatches synthetic events; only real user input interrupts.
    if (!event.isTrusted || !active()) return;
    if (event.target?.closest?.('[data-automation-progress]')) return;
    if (event.type === 'pointerdown' && event.target?.closest?.('#tw-all-tabs')) return;
    if (event.type === 'wheel' && event.target?.closest?.('.tw-all-page')) return;
    if (event.type === 'pointerdown' && event.target?.closest?.("#tw-all-edge-handle, #tw26-slide-toggle, #tw26-header")) return;
    stop(event);
  };
  const events = ["pointerdown", "wheel"];
  for (const name of events) target.addEventListener(name, interrupt, { capture:true, passive:true });
  return () => { for (const name of events) target.removeEventListener(name, interrupt, true); };
}
