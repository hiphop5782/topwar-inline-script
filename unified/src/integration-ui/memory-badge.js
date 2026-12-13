export function installMemoryBadge(panel) {
  document.getElementById("tw-all-memory-badge")?.remove();
  const gauge = panel.querySelector("#tw26-memory-gauge");
  const title = panel.querySelector("#tw26-header > span:first-child");
  if (!gauge || !title) return;
  // Keep the original live gauge, which the scanner already updates.
  title.after(gauge);
  gauge.style.setProperty("display", "flex", "important");
  gauge.style.marginLeft = "8px";
  gauge.style.marginRight = "auto";
  gauge.style.flexShrink = "0";
  gauge.style.gap = "4px";
  const track = gauge.firstElementChild;
  if (track) track.style.width = "38px";
  if (!gauge.querySelector("[data-js-label]")) {
    const label = document.createElement("span");
    label.dataset.jsLabel = "true";
    label.textContent = "JS";
    gauge.prepend(label);
  }
}
