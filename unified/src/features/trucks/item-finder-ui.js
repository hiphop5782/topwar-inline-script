export function styleItemFinder(card, explanation) {
  card.classList.add("tw-item-finder");
  const style = document.createElement("style");
  style.textContent = `
    .tw-item-finder { color:#e6edf5; padding:14px!important; background:#151c27!important; border:1px solid #344154!important; border-radius:12px!important; font-size:12px; }
    .tw-item-finder *, .tw-item-finder *::before { box-sizing:border-box; }
    .tw-item-finder [hidden] { display:none!important; }
    .tw-item-finder > strong { display:block; font-size:16px; letter-spacing:-.4px; margin-bottom:5px; }
    .tw-item-finder .tf-subtitle { color:#98a9be; margin:0 0 14px; font-size:11px; }
    .tw-item-finder fieldset { border:0; padding:0; margin:0 0 12px; min-width:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
    .tw-item-finder legend { color:#aebed0; font-size:11px; margin-bottom:8px; padding:0; }
    .tw-item-finder fieldset label { display:flex!important; align-items:center; gap:7px; padding:10px 8px; border:1px solid #354153; border-radius:8px; background:#1c2634; cursor:pointer; line-height:1.45; min-width:0; }
    .tw-item-finder fieldset label:has(input:checked) { background:#173b3a; border-color:#3d9a8e; color:#d5fff5; }
    .tw-item-finder input[type=checkbox] { appearance:auto; width:14px!important; height:14px!important; flex:none; margin:0!important; accent-color:#55cdb2; }
    .tw-item-finder input:focus-visible,.tw-item-finder select:focus-visible,.tw-item-finder button:focus-visible,.tw-item-finder summary:focus-visible { outline:2px solid #85dfcc; outline-offset:3px; }
    .tw-item-finder input:disabled,.tw-item-finder select:disabled { opacity:.6; cursor:default; }
    .tw-item-finder .tf-rule { background:#202d40; color:#c1d3ec; padding:10px 11px; border-radius:8px; font-size:11px; line-height:1.7; margin:0 0 12px; }
    .tw-item-finder .tf-channel { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; color:#b5c3d5; }
    .tw-item-finder .tf-channel select { width:120px!important; height:34px; border:1px solid #45566d; border-radius:7px; background:#202c3d; color:#edf4ff; padding:0 9px; }
    .tw-item-finder details { margin:0 0 12px; border-top:1px solid #2c394c; padding-top:10px; }
    .tw-item-finder summary { cursor:pointer; color:#9faec2; font-size:11px; }
    .tw-item-finder .tf-timing { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-top:10px; }
    .tw-item-finder details p { color:#9faec2; font-size:11px; line-height:1.7; margin:10px 0 0; }
    .tw-item-finder .tf-actions { display:block!important; }
    .tw-item-finder [data-action=start] { width:100%; min-height:40px; background:#258c78!important; color:white; border:1px solid #47b29d; border-radius:8px; font-size:13px; font-weight:700; cursor:pointer; margin-bottom:12px; }
    .tw-item-finder[data-running=true] [data-action=start] { background:#a63846!important; border-color:#d56370; }
    .tw-item-finder [data-role=result] { background:#101722; border:1px solid #2c394c; border-radius:8px; padding:10px; white-space:normal; }
    .tw-item-finder .tf-message { font-size:11px; line-height:1.6; color:#b9c8db; overflow-wrap:anywhere; margin-bottom:10px; }
    .tw-item-finder .tf-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px 5px; }
    .tw-item-finder .tf-metric { text-align:center; color:#93a6be; font-size:10px; }
    .tw-item-finder .tf-metric b { display:block; font-size:17px; color:#e2efff; font-variant-numeric:tabular-nums; margin-bottom:2px; }
  `;
  card.prepend(style);
  const subtitle = document.createElement("div");
  subtitle.className = "tf-subtitle";
  subtitle.textContent = "원하는 아이템을 찾아 선택한 채팅으로 공유합니다.";
  card.querySelector("strong").after(subtitle);
  const rule = document.createElement("div");
  rule.className = "tf-rule";
  rule.textContent = "고급 촉매제 1개 · 그 외 선택 아이템 합계 2개 이상\n남은 수량만 확인 · 중복 공유 제외 · 중지까지 반복";
  rule.style.whiteSpace = "pre-line";
  card.querySelector("fieldset").after(rule);
  const channel = card.querySelector('[data-field="shareChannel"]').closest("label");
  const oldGrid = channel.parentElement;
  channel.className = "tf-channel";
  oldGrid.before(channel);
  const advanced = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "대기시간 및 동작 안내";
  advanced.append(summary);
  const timing = document.createElement("div");
  timing.className = "tf-timing";
  for (const field of ["refreshDelayMs", "detailDelayMs"]) timing.append(card.querySelector(`[data-field="${field}"]`).closest("label"));
  advanced.append(timing, explanation);
  oldGrid.replaceWith(advanced);
  card.querySelector('[data-action="start"]').parentElement.classList.add("tf-actions");
  card.querySelector('[data-role="result"]').setAttribute("aria-live", "polite");
}

export function renderItemFinderStatus(card, result, snapshot) {
  card.dataset.running = String(!!snapshot.running);
  const message = document.createElement("div");
  message.className = "tf-message";
  message.textContent = snapshot.message || "시작하면 트럭 화면으로 자동 이동합니다.";
  const metrics = document.createElement("div");
  metrics.className = "tf-metrics";
  for (const [key, label] of [["cycles", "반복"], ["opened", "확인한 트럭"], ["itemMatches", "조건 일치"], ["shared", "공유 요청"], ["shareDuplicates", "중복 제외"], ["failed", "실패"]]) {
    const cell = document.createElement("div");
    cell.className = "tf-metric";
    const value = document.createElement("b");
    value.textContent = String(snapshot.stats?.[key] || 0);
    cell.append(value, document.createTextNode(label));
    metrics.append(cell);
  }
  result.replaceChildren(message, metrics);
}
