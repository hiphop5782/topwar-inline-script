export function installUserInterruption(target, { active, stop }) {
  const interrupt = event => {
    // Game automation dispatches synthetic events; only real user input interrupts.
    if (!event.isTrusted || !active()) return;
    if (event.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "CapsLock", "NumLock"].includes(event.key)) return;
    stop(event);
  };
  const events = ["pointerdown", "wheel", "keydown"];
  for (const name of events) target.addEventListener(name, interrupt, { capture:true, passive:true });
  return () => { for (const name of events) target.removeEventListener(name, interrupt, true); };
}
