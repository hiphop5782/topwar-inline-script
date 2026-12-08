import { createRewardsPage, moveToReward } from "./index.js";

async function move(row) {
  // Reuse the scanner if present, otherwise use only the game's map controller.
  if (window.TOPWAR?.moveMapToStableUnified) return moveToReward(row);
  const adapter = {
    async moveMapToStableUnified(x, y, options) {
      const ctrl = [window.NWorldController, window.NWorldMapController, window.mapCtrl]
        .find(item => typeof item?.getWorldMapComponent === "function");
      const map = ctrl?.getWorldMapComponent();
      if (!map?.onFMessage_WorldMapSetTileView) throw new Error("게임 지도가 아직 준비되지 않았습니다.");
      map.onFMessage_WorldMapSetTileView({ data: {
        x, y, s: options.serverId, subMap: options.subMap, scale: 1, noZoomChange: true
      } });
      for (let i = 0; i < 30; i++) {
        await new Promise(resolve => setTimeout(resolve, 200));
        const range = ctrl.getWorldMapDataInstance?.()?.status?.viewport?.range;
        if (Number(range?.k) === options.serverId) {
          ctrl.getWorldMapData?.(true, null);
          return { ok: true };
        }
      }
      return { ok: false };
    }
  };
  return moveToReward(row, { TOPWAR: adapter, TOPWAR_NAV: window.TOPWAR_NAV,
    TOPWAR_RECOVERY: window.TOPWAR_RECOVERY });
}

function boot() {
  if (document.getElementById("tw-rewards-window")) return;
  const style = document.createElement("style");
  style.textContent = `#tw-rewards-window{position:fixed;right:12px;top:70px;width:min(350px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:#191d26;color:#eee;border:1px solid #586174;border-radius:10px;z-index:2147483646;font:12px sans-serif;box-shadow:0 6px 24px #0008}
    #tw-rewards-window *{box-sizing:border-box} #tw-rewards-window [hidden]{display:none!important}
    #tw-rewards-window button,#tw-rewards-open{cursor:pointer;background:#35415a;color:white;border:0;border-radius:5px;padding:6px;font:12px sans-serif}
    #tw-rewards-window button:disabled{opacity:.5;cursor:wait} #tw-rewards-window input,#tw-rewards-window select{background:#272e3c;color:white;border:1px solid #687086;border-radius:4px;padding:4px}
    #tw-rewards-open{position:fixed;right:12px;top:70px;z-index:2147483646}`;
  document.head.append(style);
  const panel = document.createElement("aside"); panel.id = "tw-rewards-window";
  const header = document.createElement("div");
  header.style.cssText = "display:flex;gap:5px;align-items:center;padding:8px;cursor:move;touch-action:none";
  header.innerHTML = '<strong style="flex:1">도시 보상</strong><button type="button" data-hide title="숨김" aria-label="숨김"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l18 18M10 5c5-1 9 3 12 7-1 2-3 4-5 5M6 6c-2 2-3 4-4 6 3 5 7 8 12 7"/></svg></button><button type="button" data-close title="닫기" aria-label="닫기">✕</button>';
  const page = createRewardsPage({ move }); page.style.padding = "8px";
  const launcher = document.createElement("button"); launcher.id = "tw-rewards-open";
  launcher.textContent = "보상 열기"; launcher.hidden = true;
  panel.append(header, page); document.body.append(panel, launcher);
  header.querySelector("[data-hide]").onclick = () => { panel.hidden = true; page.hidden = true; launcher.hidden = false; };
  header.querySelector("[data-close]").onclick = () => { page.destroy(); panel.remove(); launcher.remove(); style.remove(); };
  launcher.onclick = () => { panel.hidden = false; page.hidden = false; launcher.hidden = true; page.onTabShow(); };
  let drag;
  header.onpointerdown = event => {
    if (event.target.closest("button")) return;
    const rect = panel.getBoundingClientRect(); drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    header.setPointerCapture(event.pointerId);
  };
  header.onpointermove = event => {
    if (!drag) return;
    panel.style.right = "auto";
    panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, event.clientX - drag.x))}px`;
    panel.style.top = `${Math.max(0, Math.min(innerHeight - header.offsetHeight, event.clientY - drag.y))}px`;
  };
  header.onpointerup = header.onpointercancel = () => { drag = null; };
  page.onTabShow();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
else boot();
