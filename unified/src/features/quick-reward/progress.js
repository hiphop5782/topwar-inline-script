export function serverProgressItems(detail = {}) {
  const completed = new Set(detail.completedServerIds || []);
  const failed = new Set(detail.failedServerIds || []);
  return (detail.serverIds || []).filter(id => Number.isSafeInteger(id) && id > 0).map(serverId => ({
    serverId,
    state: detail.running && serverId === detail.currentServerId ? "current"
      : completed.has(serverId) ? "completed" : failed.has(serverId) ? "failed" : "pending"
  }));
}

export function createQuickRewardServerList({ label = "빠른보상", id = "tw-quick-reward-server-list",
  eventName = "topwar:quick-reward-dispatch", getProgress = () => window.TOPWAR_QUICK_REWARD_DISPATCH?.progress?.() } = {}) {
  const group = document.createElement("section");
  group.id = id;
  group.hidden = true;
  group.style.cssText = "margin-top:6px;padding:7px;border:1px solid #3b4657;border-radius:6px;background:#20252d";
  const title = document.createElement("div");
  title.style.cssText = "font-size:10px;color:#c7d2e2;margin-bottom:6px;line-height:1.4";
  title.setAttribute("aria-live", "polite");
  const list = document.createElement("div");
  list.style.cssText = "position:relative;display:flex;flex-wrap:wrap;gap:4px;max-height:150px;overflow:auto;align-content:flex-start";
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", `${label} 배정 서버`);
  const legend = document.createElement("div");
  legend.style.cssText = "margin-top:6px;color:#98a5b8;font-size:9px";
  legend.textContent = "▶ 조사 중 · ✓ 완료 · ! 실패 · 나머지는 대기";
  const colors = {
    current: "background:#2563eb;border-color:#93c5fd;color:#fff;font-weight:800;box-shadow:0 0 0 1px #93c5fd",
    completed: "background:#163b2e;border-color:#287956;color:#a7f3c4",
    failed: "background:#48272b;border-color:#a34f59;color:#fecaca",
    pending: "background:#2d3440;border-color:#485261;color:#bac3d1"
  };
  const labels = { current: "조사 중", completed: "완료", failed: "실패·재시도 예정", pending: "대기" };
  const symbols = { current: "▶ ", completed: "✓ ", failed: "! ", pending: "" };
  const render = (detail = {}) => {
    const items = serverProgressItems(detail);
    group.hidden = !items.length;
    const doneCount = items.filter(item => item.state === "completed").length;
    title.textContent = `${label} ${detail.running ? "배정 서버" : "직전 배정"} · ${detail.cycle || "-"}회차 · ${doneCount}/${items.length} 완료`;
    const previousScroll = list.scrollTop;
    let current;
    const chips = items.map(item => {
      const chip = document.createElement("span");
      chip.dataset.serverId = String(item.serverId);
      chip.dataset.state = item.state;
      chip.setAttribute("role", "listitem");
      chip.textContent = `${symbols[item.state]}S${item.serverId}`;
      chip.title = `서버 ${item.serverId} · ${labels[item.state]}`;
      chip.style.cssText = "display:inline-flex;align-items:center;border:1px solid;border-radius:4px;padding:4px 5px;font-size:10px;line-height:13px;white-space:nowrap;" + colors[item.state];
      if (item.state === "current") {
        chip.setAttribute("aria-current", "step");
        current = chip;
      }
      return chip;
    });
    list.replaceChildren(...chips);
    list.scrollTop = previousScroll;
    // 긴 묶음에서도 페이지 전체를 움직이지 않고 목록 안에서 현재 서버를 보여준다.
    if (current && list.clientHeight > 0) {
      if (current.offsetTop < list.scrollTop) list.scrollTop = current.offsetTop;
      else if (current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = current.offsetTop + current.offsetHeight - list.clientHeight;
    }
  };
  group.append(title, list, legend);
  window.addEventListener(eventName, event => render(event.detail));
  render(getProgress());
  return group;
}
