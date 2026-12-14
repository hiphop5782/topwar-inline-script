const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const className = (cc, c) => cc.js?.getClassName?.(c) || c.__classname__ || c.constructor?.name || "";
function nodes(cc) {
  const stack = [cc.director.getScene()], out = [], seen = new Set();
  while (stack.length && out.length < 60000) {
    const node = stack.pop();
    if (!node || seen.has(node)) continue;
    seen.add(node); out.push(node);
    stack.push(...(node.children || []));
  }
  return out;
}
function find(cc, name) {
  return nodes(cc).filter(n => n.activeInHierarchy !== false)
    .flatMap(n => n._components || []).filter(c => className(cc, c) === name);
}
export function selectTruckEntry(cells) {
  const matches = cells.filter(c => Number(c?._nowData?.purpose) === 28 && typeof c.jumpClick === "function");
  if (matches.length !== 1) throw new Error("일일 임무에서 화물차 쟁탈전 항목을 하나로 확인하지 못했습니다.");
  return matches[0];
}
export async function waitTruckCards({ read, stopped, status, wait = sleep }) {
  status("트럭 목록 로딩 대기 중");
  for (let i = 0; i < 100; i++) {
    if (stopped()) return false;
    if (read()) return true;
    await wait(150);
  }
  throw new Error("트럭 목록 로딩 시간 초과: 카드가 표시되지 않았습니다.");
}
export async function enterTruckList({ cc = globalThis.cc, stopped = () => false, status = () => {}, wait = sleep } = {}) {
  if (!cc?.director?.getScene?.()) throw new Error("게임 로딩 후 시작하세요.");
  const checkStop = () => { if (stopped()) throw new Error("트럭 화면 진입 중지"); };
  async function until(read, message) {
    for (let i = 0; i < 80; i++) {
      checkStop();
      const value = read();
      if (value) return value;
      await wait(150);
    }
    throw new Error(message);
  }
  checkStop();
  let main = find(cc, "TruckMainPanel")[0];
  if (!main) {
    let cells = find(cc, "openBuildingViewCell");
    if (!cells.some(c => Number(c._nowData?.purpose) === 28)) {
      const daily = find(cc, "DailyQuestNodeComponent").filter(c => typeof c.showDailyQuest === "function");
      if (daily.length !== 1) throw new Error("일일 임무 입구를 찾지 못했습니다. 기지 또는 월드 화면에서 다시 시작하세요.");
      status("일일 임무 여는 중");
      daily[0].showDailyQuest();
      cells = await until(() => {
        const list = find(cc, "openBuildingViewCell");
        return list.some(c => Number(c._nowData?.purpose) === 28) && list;
      }, "일일 임무의 화물차 쟁탈전 항목을 불러오지 못했습니다.");
    }
    checkStop(); status("화물차 쟁탈전으로 이동 중");
    selectTruckEntry(cells).jumpClick();
    main = await until(() => find(cc, "TruckMainPanel")[0], "화물차 화면 진입 시간 초과");
  }
  if (find(cc, "TruckMainInterceptNode").length) return main;
  status("강탈 기록 탭 선택 중");
  const toggles = await until(() => {
    const list = (main.toggleList || []).filter(t => t?.node?.activeInHierarchy !== false);
    return list.length && list;
  }, "트럭 탭 로딩 시간 초과");
  const matches = toggles.filter(toggle => {
    const stack = [toggle.node], labels = [];
    while (stack.length) {
      const n = stack.pop();
      for (const c of n?._components || []) if (typeof c.string === "string") labels.push(c.string.trim());
      stack.push(...(n?.children || []));
    }
    return labels.some(label => /^(강탈 기록|강탈|강탈 목록|Intercept|Interception|Plunder|抢夺记录|拦截记录)$/i.test(label));
  });
  if (matches.length !== 1) throw new Error("강탈 기록 탭을 하나로 확인하지 못했습니다. 해당 탭을 연 뒤 다시 시작하세요.");
  const toggle = matches[0];
  checkStop();
  if (toggle.interactable === false) throw new Error("강탈 기록 탭을 선택할 수 없습니다.");
  if (typeof toggle.check === "function") toggle.check();
  else toggle.isChecked = true;
  if (!find(cc, "TruckMainInterceptNode").length) main.onToggleChange();
  await until(() => find(cc, "TruckMainInterceptNode")[0], "강탈 목록 로딩 시간 초과");
  return main;
}
