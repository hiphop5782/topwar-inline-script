export function installMemoryBadge(panel) {
  if (document.getElementById("tw-all-memory-badge")) return;
  const source = panel.querySelector("#tw26-memory-gauge");
  const sourceFill = panel.querySelector("#tw26-memory-fill");
  const sourcePercent = panel.querySelector("#tw26-memory-percent");
  if (!source || !sourceFill || !sourcePercent) return;
  const badge = document.createElement("div");
  badge.id = "tw-all-memory-badge";
  badge.style.cssText = "position:fixed;top:5px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:7px;padding:5px 9px;border:1px solid #43526a;border-radius:8px;background:rgba(18,26,38,.88);color:#c4d2e5;font:11px Arial,sans-serif;pointer-events:none;box-shadow:0 2px 8px #0004;max-width:calc(100vw - 12px)";
  const label = document.createElement("span");
  label.textContent = "JS 메모리";
  const track = document.createElement("span");
  track.style.cssText = "width:58px;height:5px;overflow:hidden;border-radius:5px;background:#ffffff26";
  const fill = document.createElement("span");
  fill.style.cssText = "display:block;height:100%;border-radius:inherit;transition:width .3s,background .3s";
  const percent = document.createElement("span");
  percent.style.cssText = "min-width:30px;text-align:right;font-variant-numeric:tabular-nums";
  track.append(fill); badge.append(label, track, percent);
  const update = () => {
    percent.textContent = sourcePercent.textContent || "--";
    percent.style.color = sourcePercent.style.color;
    fill.style.width = sourceFill.style.width;
    fill.style.background = sourceFill.style.background;
    badge.setAttribute("aria-label", source.title || "JavaScript 힙 메모리 사용량");
  };
  new MutationObserver(update).observe(source, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:["style", "title"] });
  document.body.append(badge);
  update();
}
