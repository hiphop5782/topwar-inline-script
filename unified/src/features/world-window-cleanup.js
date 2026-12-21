// Close known dialog APIs only; never invoke reward or confirmation buttons.
export function createWindowCleanup(env = globalThis) {
  let deadline = 0, retryAt = 0;
  const now = () => env.Date?.now?.() ?? Date.now();
  return {
    reset() { deadline = 0; retryAt = 0; },
    step({ panels = [], closers = [], frames = [], popups = [] }, keep = null) {
      const active = c => c && c.isValid !== false && c.node?.activeInHierarchy !== false;
      const candidates = [...new Set([...panels, ...closers])].filter(c => active(c) && c !== keep &&
        !(keep?.ownerDialogFrame && c.ownerDialogFrame === keep.ownerDialogFrame));
      const otherFrames = frames.filter(f => active(f) && f !== keep?.ownerDialogFrame);
      const blocked = candidates.length || otherFrames.length || popups.length > (keep ? 1 : 0);
      if (!blocked) { deadline = 0; retryAt = 0; return true; }
      if (!deadline) deadline = now() + 15000;
      if (now() >= deadline) throw new Error('열린 창을 닫지 못해 중지');
      if (now() < retryAt) return false;
      retryAt = now() + 500;
      // The scene walk visits topmost siblings first. Re-inspect after each close.
      const frame = otherFrames[0];
      const panel = frame ? candidates.find(c => c.ownerDialogFrame === frame) : candidates[0];
      if (typeof panel?.close === 'function') panel.close();
      else if (typeof frame?.onMaskNodeClick === 'function') frame.onMaskNodeClick();
      return false;
    }
  };
}
