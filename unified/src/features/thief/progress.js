const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const bounded = (value, max) => Math.min(max, Math.max(0, finite(value)));

// 표시용 상태만 읽는다. 조사/네트워크/재시도에는 관여하지 않는다.
export function thiefProgressSnapshot(state) {
  const watch = state?.watch133;
  const progress = watch?.thiefProgress;
  if (!progress || progress.runId !== watch.runId || progress.mode !== "thief") return null;
  if (watch.operation && watch.operation !== "thief") return null;
  if (state.fullScan?.running || state.ui?.serverSurvey?.running || state.ui?.serverSurveyBatch?.running) return null;
  const total = Math.max(0, Math.trunc(finite(progress.totalServers)));
  const processed = Math.trunc(bounded(progress.processedServers, total));
  const currentId = progress.currentServerId;
  const current = watch.current || {};
  const sameServer = currentId != null && Number(current.serverId) === Number(currentId);
  const totalMoves = sameServer ? Math.max(0, Math.trunc(finite(current.totalMoves))) : 0;
  const moves = totalMoves ? Math.trunc(bounded(current.moveIndex, totalMoves)) : 0;
  const fraction = currentId != null && totalMoves > 0 ? moves / totalMoves : 0;
  const raw = total ? (processed + Math.min(fraction, total - processed)) / total * 100 : 0;
  // 마지막 좌표를 읽어도 최종 확인/업로드가 끝나기 전에는 100%로 표시하지 않는다.
  const percent = processed === total && total > 0 ? 100 : Math.min(99.9, Math.floor(raw * 10) / 10);
  return { runId: progress.runId, cycle: progress.cycle || 0,
    running: !!progress.running && !!watch.running && !watch.stopping, stopping: !!watch.stopping,
    phase: progress.phase, total, processed, currentServerId: currentId, moves, totalMoves, percent,
    successful: Math.trunc(bounded(progress.successfulServers, total)),
    failed: Math.trunc(bounded(progress.failedServers, total)),
    resumed: Math.trunc(bounded(progress.resumedServers, total)) };
}

export function createThiefProgressBar() {
  const group = document.createElement("section");
  group.id = "tw-thief-progress";
  group.hidden = true;
  group.style.cssText = "margin-top:6px;padding:8px;border:1px solid #65512d;border-radius:6px;background:#28251f";
  const heading = document.createElement("div");
  heading.style.cssText = "display:flex;justify-content:space-between;gap:7px;font-size:11px;color:#eee;margin-bottom:7px";
  const title = document.createElement("span");
  const value = document.createElement("strong");
  value.style.color = "#fbbf24";
  heading.append(title, value);
  const track = document.createElement("div");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", "도둑찾기 현재 회차 전체 진행률");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.style.cssText = "height:11px;border-radius:6px;background:#44403a;overflow:hidden";
  const fill = document.createElement("div");
  fill.style.cssText = "height:100%;width:0;background:#eab308;border-radius:6px";
  track.append(fill);
  const caption = document.createElement("div");
  caption.style.cssText = "font-size:10px;color:#d5cebf;margin-top:6px;line-height:1.5";
  const detail = document.createElement("div");
  detail.style.cssText = "font-size:9px;color:#aaa08f;margin-top:2px;line-height:1.4";
  group.append(heading, track, caption, detail);
  let signature = "", cycleKey = "", wasConnected = false;
  const render = () => {
    const snapshot = thiefProgressSnapshot(window.TOPWAR?.state);
    group.hidden = !snapshot;
    const nextSignature = JSON.stringify(snapshot);
    if (!snapshot || signature === nextSignature) return;
    signature = nextSignature;
    const nextCycle = `${snapshot.runId}:${snapshot.cycle}`;
    fill.style.transition = nextCycle === cycleKey ? "width .2s linear" : "none";
    cycleKey = nextCycle;
    fill.style.width = `${snapshot.percent}%`;
    track.setAttribute("aria-valuenow", String(snapshot.percent));
    track.setAttribute("aria-valuetext", `${snapshot.percent}% · ${snapshot.processed}/${snapshot.total} 서버 처리`);
    title.textContent = `도둑찾기 전체 진행 · ${snapshot.cycle || "-"}회차${snapshot.running ? "" : snapshot.stopping ? " · 중지 중" : snapshot.phase === "connectionFailure" ? " · 연결 오류" : " · 중지"}`;
    value.textContent = `${snapshot.percent.toFixed(1)}%`;
    caption.textContent = `${snapshot.processed.toLocaleString()} / ${snapshot.total.toLocaleString()} 서버 처리`;
    if (snapshot.currentServerId != null)
      caption.textContent += ` · S${snapshot.currentServerId} ${snapshot.running ? "조사 중" : "에서 중지"}`;
    else if (snapshot.phase === "cycleWaiting") caption.textContent += " · 다음 회차 대기";
    const parts = [];
    if (snapshot.totalMoves) parts.push(`현재 서버 지도 ${snapshot.moves}/${snapshot.totalMoves}`);
    if (snapshot.running && snapshot.currentServerId != null && snapshot.totalMoves && snapshot.moves === snapshot.totalMoves)
      parts.push("최종 확인·업로드 중");
    parts.push(`정상 ${snapshot.successful} · 실패 ${snapshot.failed}`);
    if (snapshot.resumed) parts.push(`복구 진도 ${snapshot.resumed}개 포함`);
    detail.textContent = parts.join(" · ");
  };
  const dispose = () => { clearInterval(timer); window.removeEventListener("beforeunload", dispose); };
  const timer = setInterval(() => {
    if (group.isConnected) wasConnected = true;
    else if (wasConnected) { dispose(); return; }
    render();
  }, 250);
  window.addEventListener("beforeunload", dispose, { once: true });
  render();
  return group;
}
