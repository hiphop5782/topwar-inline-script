import test from "node:test";
import assert from "node:assert/strict";
import { installAutoTranslator, TRANSLATOR_LANGUAGES } from "../src/features/auto-translate/runtime.js";

test("integrated translator preserves exclusion policy and settings without duplicate instances", async () => {
  const stored = new Map([["topwar_auto_translate_v1", JSON.stringify({ language: "ko" })]]);
  globalThis.localStorage = { getItem: key => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) };
  globalThis.cc = { director: { getScene: () => ({}) } };
  globalThis.window = { cc: globalThis.cc };
  const api = installAutoTranslator();
  try {
    assert.equal(api.enabled, false);
    assert.equal(api.version, "1.2.6");
    assert.equal(api.hasTranslatableText({ type: "RICH", text: "@CaM", languageText: "" }), false);
    assert.equal(api.hasTranslatableText({ type: "RICH", text: "😭 @CaM", languageText: "😭" }), false);
    assert.equal(api.hasTranslatableText({ type: "RICH", text: "@CaM hello", languageText: "hello" }), true);
    assert.equal(api.hasTranslatableText({ type: "NORMAL", text: "123 😭" }), false);
    assert.equal(api.getLanguage(), "ko");
    assert.equal(installAutoTranslator(), api);
    assert.equal(TRANSLATOR_LANGUAGES.length, 17);
    assert.equal(api.shouldExclude("안녕하세요 오늘도 좋은 하루 보내세요", "ko").exclude, true);
    assert.equal(api.shouldExclude("ok", "en").exclude, false);
    assert.equal(api.shouldExclude("안녕하세요 오늘도 좋은 하루 보내세요", "en").exclude, false);
    api.setLanguage("ja");
    assert.equal(JSON.parse(stored.get("topwar_auto_translate_v1")).language, "ja");
    api.on(); assert.equal(api.enabled, true);
    api.off(); assert.equal(api.enabled, false);
    assert.deepEqual(api.ui, {});
  } finally {
    api.destroy();
    await Promise.resolve();
    delete globalThis.window; delete globalThis.cc; delete globalThis.localStorage;
  }
});

test("existing extension instance is reused without destroying it", () => {
  const existing = { enabled: true, destroy() { throw new Error("must not replace"); } };
  globalThis.window = { __TOPWAR_AUTO_TRANSLATE__: existing };
  try { assert.equal(installAutoTranslator(), existing); }
  finally { delete globalThis.window; }
});
