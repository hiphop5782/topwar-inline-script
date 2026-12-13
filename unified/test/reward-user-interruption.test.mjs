import test from "node:test";
import assert from "node:assert/strict";
import { installUserInterruption } from "../src/features/rewards/user-interruption.js";
test("real user input stops collection, synthetic game events do not", () => {
  const listeners = new Map();
  const target = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) };
  let active = true, stops = 0;
  const cleanup = installUserInterruption(target, { active: () => active, stop: () => { stops++; active = false; } });
  listeners.get("pointerdown")({ type:"pointerdown", isTrusted:false });
  assert.equal(stops, 0);
  for (const type of ["pointerdown", "keydown"]) {
    listeners.get(type)({ type, isTrusted:true, key:"Enter", target:{ closest: () => ({}) } });
    assert.equal(stops, 0);
  }
  listeners.get("pointerdown")({ type:"pointerdown", isTrusted:true });
  assert.equal(stops, 1);
  listeners.get("wheel")({ type:"wheel", isTrusted:true });
  assert.equal(stops, 1);
  active = true;
  listeners.get("keydown")({ type:"keydown", isTrusted:true, key:"Shift" });
  assert.equal(stops, 1);
  listeners.get("keydown")({ type:"keydown", isTrusted:true, key:"Escape" });
  assert.equal(stops, 2);
  cleanup(); assert.equal(listeners.size, 0);
});
