(() => {
  "use strict";
  if (window.__TOPWAR_REMOTE_LOADER_V1__) return;
  window.__TOPWAR_REMOTE_LOADER_V1__ = true;
  const SOURCE = __TOPWAR_RUNTIME_URL__;
  let busy = false, started = false, panel;
  const display = (text, retry = false) => {
    const mount = () => {
      if (!panel) {
        panel = document.createElement("div");
        panel.style.cssText = "position:fixed;right:8px;top:8px;z-index:2147483647;background:#20242b;color:#eee;padding:10px;border-radius:7px;font:12px sans-serif;max-width:320px";
        document.documentElement.append(panel);
      }
      panel.replaceChildren(document.createTextNode(text));
      if (retry) {
        const button = document.createElement("button");
        button.textContent = started ? "새로고침" : "다시 불러오기";
        button.style.cssText = "display:block;margin-top:7px";
        button.onclick = () => started ? location.reload() : load();
        panel.append(button);
      }
    };
    if (document.documentElement) mount();
    else document.addEventListener("DOMContentLoaded", () => { if (!window.__TOPWAR_REMOTE_RUNTIME_READY_V1__) mount(); }, { once: true });
  };
  async function load() {
    if (busy) return;
    busy = true;
    display("TopWar 기능을 불러오는 중…");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const url = new URL(SOURCE);
      url.searchParams.set("topwar", String(Date.now()));
      const response = await fetch(url.href, { cache: "no-store", credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error(`GitHub 응답 ${response.status}`);
      const source = await response.text();
      if (!source.startsWith("/* TOPWAR_REMOTE_RUNTIME_V1 */"))
        throw new Error("올바른 TopWar 본체 파일이 아닙니다.");
      // 사용자가 승인한 GitHub 브랜치의 본체를 게임과 같은 window에서 실행한다.
      const execute = new Function(source + "\n//# sourceURL=" + SOURCE);
      started = true;
      execute();
      if (!window.__TOPWAR_REMOTE_RUNTIME_READY_V1__)
        throw new Error("본체 초기화를 완료하지 못했습니다.");
      panel?.remove();
    } catch (error) {
      console.error("[TopWar Loader]", error);
      display(`TopWar 불러오기 실패: ${error.message}`, true);
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  load();
})();
