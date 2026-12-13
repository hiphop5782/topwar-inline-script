import test from "node:test";
import assert from "node:assert/strict";
import { edgePlacement } from "../src/integration-ui/panel-position.js";

test("edge panel keeps its handle and expanded content within the viewport", () => {
  for (const side of ["left", "right"]) {
    const middle = edgePlacement(side, .3, 900, 500);
    assert.equal(middle.side, side);
    assert.equal(middle.handleTop, 270);
    assert.equal(middle.panelTop, 246);
    const bottom = edgePlacement(side, 1, 600, 580);
    assert.equal(bottom.handleTop, 520);
    assert.equal(bottom.panelTop, 14);
    assert.equal(edgePlacement(side, 0, 600, 400).panelTop, 6);
  }
});
