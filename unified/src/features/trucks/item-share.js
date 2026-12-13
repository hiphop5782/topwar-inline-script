// Verified from the user's item detail panels and matching cargo PropItems.
export const TRUCK_ITEM_IDS = Object.freeze({
  highCatalystId: 820016,
  mediumCatalystId: 820015,
  mediumChipBoxId: 69359,
  chipBoxId: 69159
});

export const TRUCK_ITEMS = Object.freeze([
  { id: 820016, name: "고급 촉매제" }, { id: 820015, name: "중급 촉매제" },
  { id: 69359, name: "중급 메카 칩 상자" }, { id: 69159, name: "메카 칩 상자" },
  { id: 2300003, name: "SSR 만능 조각" }, { id: 1600029, name: "직업 아이템 선택 상자" }
]);

export function createShareHistory(storage) {
  const prefix = "TOPWAR_TRUCK_SHARED_V1:";
  return {
    has: id => storage.getItem(prefix + id) !== null,
    add(id) {
      storage.setItem(prefix + id, String(Date.now()));
      if (storage.getItem(prefix + id) === null) throw new Error("공유 기록 저장 실패: 전송을 중단합니다.");
    }
  };
}

export function validateItemShareSettings(settings) {
  if (!["월드", "길드"].includes(settings.shareChannel)) throw new Error("공유 채널을 선택하세요.");
  if (settings.selectedItemIds !== undefined && (!Array.isArray(settings.selectedItemIds) ||
      !settings.selectedItemIds.length || settings.selectedItemIds.some(id => !TRUCK_ITEMS.some(item => item.id === id))))
    throw new Error("공유할 아이템을 하나 이상 선택하세요.");
  const ids = [settings.highCatalystId, settings.mediumCatalystId, settings.mediumChipBoxId, settings.chipBoxId].map(Number);
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== 4)
    throw new Error("트럭 아이템 설정을 확인하지 못했습니다. 최신 버전으로 다시 열어주세요.");
  return ids;
}

export function matchTruckItems(rewards, settings) {
  const [high, medium, chip, basicChip] = validateItemShareSettings(settings);
  if (!Array.isArray(rewards)) throw new Error("트럭 보상 목록을 읽지 못했습니다.");
  const counts = new Map();
  for (const row of rewards) {
    const id = Number(row.itemId), count = Number(row.itemCount);
    if (settings.selectedItemIds && !settings.selectedItemIds.includes(id)) continue;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("트럭 보상 수량이 올바르지 않습니다.");
    // updateView marks an item as looted (empty) exactly when itemCount is zero.
    // This list already contains remaining quantities; never subtract recordList again.
    if (count === 0) continue;
    counts.set(id, (counts.get(id) || 0) + count);
  }
  const highCount = counts.get(high) || 0;
  const mediumCount = counts.get(medium) || 0;
  const chipCount = counts.get(chip) || 0;
  const basicChipCount = counts.get(basicChip) || 0;
  const ssrFragmentCount = counts.get(2300003) || 0;
  const careerBoxCount = counts.get(1600029) || 0;
  return { matched: highCount >= 1 || mediumCount + chipCount + basicChipCount + ssrFragmentCount + careerBoxCount >= 2,
    highCount, mediumCount, chipCount, basicChipCount, ssrFragmentCount, careerBoxCount };
}

// A channel click is a dispatch attempt, not a server delivery receipt.
// Reserve before clicking so an uncertain result is never sent twice.
export async function dispatchTruckShare(options) {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request("TOPWAR_TRUCK_SHARE", () => dispatchLocked(options));
  return dispatchLocked(options);
}

async function dispatchLocked({ controller, channel, chat, attempted, stopped, wait, onDispatch, isEligible = () => true }) {
  if (!["월드", "길드"].includes(channel)) throw new Error("공유 채널이 올바르지 않습니다.");
  const id = controller?._truckInfo?.truckId?.toString();
  if (!id || !/^\d+$/.test(id)) throw new Error("트럭 고유 ID를 확인하지 못했습니다.");
  const key = id;
  if (attempted.has(key)) return { duplicate: true };
  if (stopped()) return { stopped: true };
  if (!isEligible()) return { noLongerEligible: true };
  if (typeof controller.onBtnClickShare !== "function" ||
      typeof chat?.waitForNewChatListPanel !== "function" ||
      typeof chat?.clickNewChatListPanelButton !== "function" ||
      typeof chat?.findNewChatListPanel !== "function") throw new Error("트럭 공유 기능을 찾지 못했습니다.");
  if (chat.findNewChatListPanel()) throw new Error("기존 채널 선택창을 먼저 닫아주세요.");
  controller.onBtnClickShare();
  const panel = await chat.waitForNewChatListPanel({ timeout: 5000, interval: 100 });
  if (!panel?.ok) throw new Error("채널 선택창을 확인하지 못했습니다. 화면 확인 후 다시 시작하세요.");
  if (stopped()) throw new Error("공유 전 중지됨: 채널 선택창을 닫아주세요.");
  if (!isEligible()) throw new Error("공유 전 남은 보상이 변경되어 전송을 중단했습니다. 채널 선택창을 닫아주세요.");
  if (attempted.has(key)) throw new Error("이미 공유한 트럭입니다. 채널 선택창을 닫아주세요.");
  attempted.add(key);
  onDispatch();
  const result = chat.clickNewChatListPanelButton(channel);
  if (!result?.ok) throw new Error("채널 선택 실패: 화면 확인이 필요합니다. 중복 방지를 위해 재전송하지 않습니다.");
  await wait(500);
  for (let attempt = 0; attempt < 10 && chat.findNewChatListPanel(); attempt++) await wait(200);
  if (chat.findNewChatListPanel()) throw new Error("공유 후 채널 선택창이 남아 있습니다. 화면 확인이 필요합니다.");
  return { dispatched: true, key };
}
