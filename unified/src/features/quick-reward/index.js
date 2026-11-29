import { createDispatchClient } from "./client.js";
import { runQuickRewardDispatch } from "./runner.js";

const KEY = "TOPWAR_QUICK_REWARD_DISPATCH_SETTINGS_V1";
function read() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { saved = {}; }
  const count = Number(saved.batchSize);
  return { enabled: saved.enabled !== false, batchSize: Number.isInteger(count) && count >= 1 && count <= 500 ? count : 10 };
}

export function installQuickRewardDispatch() {
  if (window.TOPWAR_QUICK_REWARD_DISPATCH) return;
  let busy = false;
  let lastProgress = {};
  const publish = detail => {
    lastProgress = detail;
    window.dispatchEvent(new CustomEvent("topwar:quick-reward-dispatch", { detail }));
  };
  window.TOPWAR_QUICK_REWARD_DISPATCH = {
    enabled: () => read().enabled,
    settings: read,
    busy: () => busy,
    progress: () => lastProgress,
    async run({ state, topwar, scanServer, order, overrides = {} }) {
      if (busy) return { ok: true, distributed: true, alreadyRunning: true };
      if (window.REALPOWER?.getState?.()?.running) throw new Error("Top100조사를 먼저 중지하세요.");
      const required = ["getFortCacheEntry", "saveFortLocations", "buildScanCoords", "buildScanPlan",
        "moveMapToStableUnified", "clearCollected", "collectRewardsFromRecent901", "uploadRewardServerResults"];
      const missing = required.filter(name => typeof topwar[name] !== "function");
      if (missing.length) throw new Error(`빠른보상 필수 API 누락: ${missing.join(", ")}`);
      const settings = read();
      const client = createDispatchClient(window.TOPWAR_DATAHUB?.readSettings?.());
      busy = true;
      window.TOPWAR_REWARD_TRACKER?.stop?.("quick-reward-dispatch-start");
      publish({ running: true, message: "빠른보상 공동 조사를 시작하는 중…" });
      try {
        return await runQuickRewardDispatch({ client, state, topwar, scanServer, order,
          requestedCount: settings.batchSize, notify: publish,
          betweenServerDelay: Math.max(0, Number(overrides.betweenServerDelay ?? 1000)) });
      } finally { busy = false; }
    }
  };
}

export function createQuickRewardDispatchSettings() {
  const group = document.createElement("section");
  group.className = "tw-all-settings-group";
  const title = document.createElement("strong");
  title.textContent = "빠른보상 공동 조사";
  const label = document.createElement("label");
  label.style.cssText = "display:flex;gap:5px;align-items:center;font-size:11px";
  const enabled = document.createElement("input");
  enabled.type = "checkbox";
  enabled.checked = read().enabled;
  label.append(enabled, document.createTextNode("BE에서 서버 자동 배정"));
  const countLabel = document.createElement("label");
  countLabel.style.cssText = "display:flex;gap:6px;align-items:center;margin-top:7px;font-size:11px";
  const count = document.createElement("input");
  count.type = "number";
  count.min = "1";
  count.max = "500";
  count.value = String(read().batchSize);
  count.style.cssText = "width:65px;background:#292929;color:#eee;border:1px solid #555;border-radius:4px;padding:4px";
  countLabel.append(document.createTextNode("한 번에 배정받을 서버 수"), count);
  const help = document.createElement("p");
  help.style.cssText = "font-size:10px;color:#999;line-height:1.5;margin:6px 0 0";
  help.textContent = "저장 후 조사 탭의 빠른보상을 누르세요. 공동 조사에서는 BE 전체 대상 목록을 사용하며, 전체 완료 후 다음 회차를 시작합니다. 개수는 BE 허용 범위 안에서 지정하세요.";
  const message = document.createElement("div");
  message.className = "tw-all-embedded-result";
  const save = () => {
    if (window.TOPWAR_QUICK_REWARD_DISPATCH.busy()) return;
    const batchSize = Number(count.value);
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 500) {
      count.value = String(read().batchSize);
      message.textContent = "배정 개수는 1~500 사이의 정수로 입력하세요.";
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ enabled: enabled.checked, batchSize }));
      message.textContent = "빠른보상 설정 저장 완료";
    } catch { message.textContent = "설정을 저장하지 못했습니다."; }
  };
  enabled.addEventListener("change", save);
  count.addEventListener("change", save);
  const update = event => {
    const detail = event.detail;
    enabled.disabled = count.disabled = !!detail.running;
    message.textContent = detail.message || "";
  };
  window.addEventListener("topwar:quick-reward-dispatch", update);
  enabled.disabled = count.disabled = window.TOPWAR_QUICK_REWARD_DISPATCH.busy();
  group.append(title, label, countLabel, help, message);
  return group;
}
