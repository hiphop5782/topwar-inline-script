import { createRewardsPage } from "./index.js";

// Install inside the original scanner panel; keep its existing controls alive.
function install() {
  const body = document.getElementById("tw26-body");
  if (!body || body.dataset.rewardTabs === "true") return;
  body.dataset.rewardTabs = "true";
  const survey = document.createElement("div");
  survey.append(...body.childNodes);
  const rewards = createRewardsPage();
  rewards.hidden = true;
  const tabs = document.createElement("nav");
  tabs.style.cssText = "display:flex;gap:4px;margin-bottom:8px";
  const buttons = [];
  for (const [label, target] of [["조사", survey], ["보상", rewards]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.style.cssText = "flex:1;padding:7px;border:0;border-radius:5px;color:white;cursor:pointer";
    const select = () => {
      survey.hidden = target !== survey;
      rewards.hidden = target !== rewards;
      for (const [item, page] of buttons) {
        item.style.background = page === target ? "#2563eb" : "#333";
        item.setAttribute("aria-pressed", String(page === target));
      }
      target.onTabShow?.();
    };
    button.addEventListener("click", select);
    buttons.push([button, target]);
    tabs.append(button);
  }
  body.append(tabs, survey, rewards);
  buttons[0][0].click();
  // Late-installed scanner controls still belong to the original survey view.
  new MutationObserver(() => {
    for (const child of [...body.childNodes]) {
      if (child !== tabs && child !== survey && child !== rewards) survey.append(child);
    }
  }).observe(body, { childList: true });
}
install();
new MutationObserver(install).observe(document.documentElement, { childList: true, subtree: true });
