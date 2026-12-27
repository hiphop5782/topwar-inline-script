const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function components() {
  const stack = [globalThis.cc?.director?.getScene?.()], seen = new Set(), out = [];
  while (stack.length && seen.size < 60000) {
    const n = stack.pop(); if (!n || seen.has(n)) continue;
    seen.add(n); if (n.activeInHierarchy !== false) out.push(...(n._components || []));
    stack.push(...(n.children || []));
  }
  return out;
}
export function rewardShareMatches(data, row) {
  return data?.t === 48 && Number(data.p?.x) === row.x && Number(data.p?.y) === row.y &&
    Number(data.extra?.jumpServerId) === row.serverId && Number(data.extra?.expireTime) === Number(row.cityReward.endTimeMilli) / 1000;
}
export const rewardAutomationBusy = () => !!(globalThis.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
  globalThis.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || globalThis.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() ||
  globalThis.TOPWAR_TRUCK_SCANNER?.state?.().running);

export async function cleanupRewardWindows(before, { stopped, busy = rewardAutomationBusy, read = components, wait = pause }) {
  const owned = () => read().filter(c => !before.has(c) && (
    c._params?.addNode?.scriptName === "UserItemCityRewardTips" || c._chatShareLinkData ||
    ((globalThis.cc?.js?.getClassName?.(c) || c.__classname__ || c.constructor?.name) === "DialogFrameComponent")));
  for (let attempt = 0; attempt < 12; attempt++) {
    if (stopped() || busy()) return false;
    const current = owned();
    if (!current.length) return true;
    // Close only newly created windows, never a popup present before collection.
    for (const c of current.slice().reverse()) {
      if (stopped() || busy()) return false;
      if (c.node?.activeInHierarchy === false) continue;
      const method = c._chatShareLinkData ? "close" : c._params?.addNode?.scriptName === "UserItemCityRewardTips" ? "onMaskCloseClick" : "onMaskNodeClick";
      try { if (typeof c[method] === "function") c[method](); } catch {}
    }
    await wait(250);
  }
  return !owned().length;
}

export async function collectAndShareReward(row, channel, options) {
  const before = new Set(components());
  try { return await collectReward(row, channel, options); }
  catch (error) {
    if (options.stopped() || rewardAutomationBusy()) throw error;
    options.status("수집 실패 · 열린 창 정리 중");
    const cleaned = await cleanupRewardWindows(before, options);
    error.canContinue = cleaned;
    throw error;
  }
}

async function collectReward(row, channel, { move, stopped, status, onReceived, beforeClaim = () => {} }) {
  const safe = () => {
    if (stopped()) throw new Error("자동수집 중지");
    if (rewardAutomationBusy()) throw new Error("다른 조사가 실행되어 자동수집을 중단했습니다.");
  };
  async function until(read, message) {
    for (let i = 0; i < 60; i++) { safe(); const value = read(); if (value) return value; await pause(200); }
    throw new Error(message);
  }
  const api = globalThis.TOPWAR;
  if (!["월드", "길드", "공유 안 함"].includes(channel) || !api?.clickCanvasCenter || !api?.findNewChatListPanel ||
      (channel !== "공유 안 함" && !api?.clickNewChatListPanelButton))
    throw new Error("보상 공유 기능이 준비되지 않았습니다.");
  if (row.cityReward.instanceId == null) throw new Error("보상 고유번호가 없습니다.");
  const rewardPanel = () => components().find(c => c._params?.addNode?.scriptName === "UserItemCityRewardTips" && c._serverReward && typeof c.onMaskCloseClick === "function");
  if (rewardPanel() || api.findNewChatListPanel()) throw new Error("열린 보상·공유 창을 먼저 닫아주세요.");
  safe(); status("보상 위치로 이동 중"); await move(row); safe();
  const match = c => String(c._cityReward?.instanceId) === String(row.cityReward.instanceId) &&
    Number(c._tileEntity?.tileX) === row.x && Number(c._tileEntity?.tileY) === row.y &&
    Number(c._tileEntity?.extData?.w) === row.serverId && typeof c.awardClick === "function";
  api.clickCanvasCenter();
  const button = await until(() => components().find(match), "해당 상자의 수령 버튼을 찾지 못했습니다.");
  safe(); if (Number(button._cityReward.endTimeMilli) <= Date.now()) throw new Error("만료된 보상입니다.");
  beforeClaim();
  status("보상 수령 요청 중"); button.awardClick();
  const received = await until(() => {
    if (api.findNewChatListPanel()) throw new Error("이미 수령한 보상입니다. 열린 공유 창을 닫아주세요.");
    return rewardPanel();
  }, "수령 성공을 확인하지 못했습니다.");
  onReceived?.();
  await pause(600); safe(); received.onMaskCloseClick();
  await until(() => !rewardPanel(), "수령 결과창을 닫지 못했습니다.");
  if (channel === "공유 안 함") { status("보상 수령 완료 · 공유 안 함"); return; }
  const share = await until(() => components().find(match), "수령 후 공유 버튼을 찾지 못했습니다.");
  safe(); status(`${channel} 공유 준비 중`); share.awardClick();
  const chat = await until(() => components().find(c => c._chatShareLinkData), "공유 채널 선택창을 확인하지 못했습니다.");
  safe(); if (!rewardShareMatches(chat._chatShareLinkData, row)) throw new Error("공유 링크의 보상 위치가 일치하지 않습니다.");
  if (!api.clickNewChatListPanelButton(channel)?.ok) throw new Error("공유 채널 선택 실패");
  await until(() => !api.findNewChatListPanel(), "공유 창이 닫히지 않았습니다.");
  status(`수령 완료 · ${channel} 공유 요청 완료`);
}
