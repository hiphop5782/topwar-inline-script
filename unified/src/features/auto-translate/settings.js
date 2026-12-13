import { installAutoTranslator, TRANSLATOR_LANGUAGES } from "./runtime.js";

export function createAutoTranslateSettings() {
  const root = document.createElement("section");
  root.style.cssText = "padding:10px;border:1px solid #38485d;border-radius:8px;background:#182331;color:#dce8f7";
  root.innerHTML = `<label style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;font-weight:700">채팅 자동 번역<input type="checkbox" data-role="enabled" style="width:16px;height:16px;accent-color:#55cdb2"></label>
    <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;font-size:11px">번역 제외 언어<select data-role="language" style="max-width:150px;height:30px;background:#243348;color:#fff;border:1px solid #526079;border-radius:5px"></select></label>
    <p style="font-size:10px;color:#a5b6cc;line-height:1.6;margin:8px 0">화면에 보이는 채팅을 번역합니다. 제외 언어가 확실한 메시지만 건너뛰며, 번역 결과 언어는 게임 설정을 따릅니다.</p>
    <div data-role="status" style="font-size:11px;color:#81d6be" aria-live="polite">꺼짐</div>`;
  const enabled = root.querySelector('[data-role="enabled"]');
  const language = root.querySelector('[data-role="language"]');
  const status = root.querySelector('[data-role="status"]');
  for (const entry of TRANSLATOR_LANGUAGES) {
    const option = document.createElement("option");
    option.value = entry.value;
    option.textContent = entry.label;
    language.append(option);
  }
  let api = installAutoTranslator();
  function refresh() {
    // An independently installed extension can load later; follow its singleton.
    api = window.__TOPWAR_AUTO_TRANSLATE__ || installAutoTranslator();
    enabled.checked = !!api.enabled;
    let selected = api.getLanguage?.();
    if (!selected) {
      try { selected = JSON.parse(localStorage.getItem("topwar_auto_translate_v1") || "{}").language; } catch {}
    }
    language.value = selected || api.ui?.language?.value || "ko";
    status.textContent = `${api.version ? `v${api.version}` : "외부 확장 연결"} · ${api.enabled ? (!api.started ? "게임 준비 대기" : api.activeCount ? `${api.activeCount}개 번역 중` : "켜짐 · 채팅 대기") : "꺼짐"} · 번역 요청 ${api.translatedCount || 0}개`;
  }
  enabled.addEventListener("change", () => {
    api = window.__TOPWAR_AUTO_TRANSLATE__ || installAutoTranslator();
    enabled.checked ? api.on() : api.off();
    refresh();
  });
  language.addEventListener("change", () => {
    api = window.__TOPWAR_AUTO_TRANSLATE__ || installAutoTranslator();
    api.setLanguage(language.value);
    refresh();
  });
  refresh();
  const timer = setInterval(() => {
    if (!root.isConnected) { clearInterval(timer); return; }
    refresh();
  }, 1000);
  return root;
}
