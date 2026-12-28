import { recordCityReward } from '../auto-service/monitor.js';
import { collectAndShareReward, rewardAutomationBusy } from "./collect.js";
import { installUserInterruption } from "./user-interruption.js";
export const REWARD_TYPES = { 260617002: "보물상자", 260617003: "기갑상자", 260617004: "자원상자" };
export const rewardKey = row => `${row.serverId}:${row.cityReward.instanceId ?? `${row.x}:${row.y}:${row.cityReward.itemId}:${row.end}`}`;
const SOURCES = ["https://datahub.progamer.info/api/v1/data/city-rewards", "https://reward.progamer.info/data/city-rewards.json", "https://raw.githubusercontent.com/hiphop5782/topwar-reward-finder/main/data/city-rewards.json"];

export function normalizeRewards(data, now = Date.now()) {
  if (!Array.isArray(data?.locations)) throw new Error("보상 목록 형식이 올바르지 않습니다.");
  const unique = new Map();
  for (const row of data.locations) {
    const { serverId, x, y } = row || {};
    const end = Number(row?.cityReward?.endTimeMilli);
    if (![serverId, x, y].every(v => v !== null && v !== "" && Number.isInteger(Number(v))) ||
        Number(serverId) <= 0 || Number(x) < 0 || Number(y) < 0 || !Number.isFinite(end) || end <= now ||
        !REWARD_TYPES[row?.cityReward?.itemId]) continue;
    const discoveredAt = [row.cityRewardSeenAt, row.foundAt]
      .map(value => Date.parse(value ?? "")).find(Number.isFinite) ?? 0;
    const item = { ...row, serverId: Number(serverId), x: Number(x), y: Number(y), end, discoveredAt };
    unique.set(`${serverId}:${row.cityReward.instanceId ?? `${x}:${y}:${row.cityReward.itemId}:${end}`}`, item);
  }
  // 발견 시각이 없는 항목은 아래에 두며, 남은 시간은 정렬에 사용하지 않는다.
  return [...unique.values()].sort((a, b) => b.discoveredAt - a.discoveredAt || a.serverId - b.serverId);
}

export async function loadRewards(fetcher = fetch, signal) {
  for (const [index, url] of SOURCES.entries()) {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetcher(`${url}?t=${Date.now()}`, { credentials: "omit", cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      return { rows: normalizeRewards(data), fallback: index > 0 };
    } catch (error) {
      signal?.throwIfAborted();
      if (index === SOURCES.length - 1) throw error;
    } finally { clearTimeout(timeout); signal?.removeEventListener("abort", abort); }
  }
}

export async function moveToReward(row, env = window) {
  const busy = () => env.TOPWAR_RECOVERY?.hasActiveAutomation?.() ||
    env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.();
  if (busy()) throw new Error("실행 중인 조사를 먼저 중지하세요.");
  if (!normalizeRewards({ locations: [row] }).length) throw new Error("만료되었거나 잘못된 보상입니다. 새로고침하세요.");
  if (!env.TOPWAR?.moveMapToStableUnified || !env.TOPWAR_NAV?.goto) throw new Error("게임 지도 기능이 아직 준비되지 않았습니다.");
  const ready = await env.TOPWAR_NAV.goto("WORLD", { timeout: 15000 });
  if (!ready?.ok) throw new Error("실제 지도를 열지 못했습니다.");
  if (busy()) throw new Error("조사가 시작되어 이동을 취소했습니다.");
  if (Number(row.cityReward.endTimeMilli) <= Date.now()) throw new Error("보상이 만료되었습니다.");
  const result = await env.TOPWAR.moveMapToStableUnified(Number(row.x), Number(row.y), {
    serverId: Number(row.serverId), subMap: Number(row.subMap ?? 0), scale: 1, collectCache: false
  });
  if (!result?.ok) throw new Error("해당 서버·좌표 이동을 확인하지 못했습니다. 다시 시도하세요.");
  return result;
}

export function createRewardsPage({ move = moveToReward, collect = collectAndShareReward } = {}) {
  const page = document.createElement("section");
  page.className = "tw-all-page";
  page.dataset.page = "rewards";
  page.innerHTML = `<style>
    .tw-reward-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:6px}
    .tw-reward-controls input,.tw-reward-controls select,.tw-reward-controls button{box-sizing:border-box;min-width:0;width:100%!important;height:32px!important;margin:0!important;padding:0 8px!important;border:1px solid #43516a;border-radius:6px;background:#243247;color:#e0eafa;font-size:11px;line-height:normal;white-space:nowrap}
    .tw-reward-controls button{cursor:pointer;background:#2c4667}
    .tw-reward-controls button:disabled{opacity:.55;cursor:default}
    .tw-reward-controls [hidden]{display:none!important}
    .tw-reward-controls [data-restore]{grid-column:1/-1}
    .tw-reward-row button{flex:none;height:28px!important;margin:0!important;border-radius:5px;font-size:11px;cursor:pointer}
    .tw-reward-row [data-move]{width:44px!important;padding:0!important;border:1px solid #476d9a;background:#294f7d;color:#edf5ff}
    .tw-reward-row [data-remove]{width:28px!important;padding:0!important;border:1px solid #5d4550;background:#392833;color:#efadb7;font-size:17px}
  </style><div class="tw-reward-controls">
    <input aria-label="보상 서버 번호" placeholder="전체 서버" type="number" min="1">
    <select aria-label="보상 종류"><option value="">전체 보상</option></select>
    <button type="button">새로고침</button>
    <button type="button" data-auto-refresh aria-pressed="false">자동 갱신 OFF</button>
    <button type="button" data-restore hidden>제거한 보상 복원</button></div>
    <div class="tw-reward-controls"><button type="button" data-collect aria-pressed="false">자동수집 OFF</button><select data-channel aria-label="자동수집 공유 채널"><option>길드</option><option>월드</option><option>공유 안 함</option></select></div>
    <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">자동수집: 기존 목록부터 확인하고 새 보상도 계속 수령·공유</div>
    <div data-status role="status" style="font-size:11px;margin-bottom:6px"></div>
    <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">최근 발견 순 · 목록 안에서 스크롤</div>
    <div data-list tabindex="0" aria-label="최근 발견 순 보상 목록" style="height:min(280px,45vh);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;border:1px solid #354154;border-radius:8px;background:#151e2b;padding:0 6px"></div>`;
  const server = page.querySelector("input"), type = page.querySelector("select");
  const refresh = page.querySelector("button"), status = page.querySelector("[data-status]");
  const list = page.querySelector("[data-list]");
  const autoRefresh = page.querySelector("[data-auto-refresh]");
  const restore = page.querySelector("[data-restore]");
  const collectButton = page.querySelector("[data-collect]"), channel = page.querySelector("[data-channel]");
  try { channel.value = localStorage.getItem("TOPWAR_REWARD_SHARE_CHANNEL") || "길드"; } catch {}
  if (!["월드", "길드", "공유 안 함"].includes(channel.value)) channel.value = "길드";
  channel.addEventListener("change", () => { try { localStorage.setItem("TOPWAR_REWARD_SHARE_CHANNEL", channel.value); } catch {} });
  let managed=false, finished=false, receivedCount=0, missed=0;
  let collecting = false, baseline = false, arming = false, generation = 0;
  const queue = [], observed = new Set();
  const stopCollect = () => {
    managed=false; collecting = false; arming = false; generation++; queue.length = 0;
    collectButton.textContent = "자동수집 OFF"; collectButton.setAttribute("aria-pressed", "false");
    collectButton.style.background = ""; channel.disabled = false;
  };
  let interruptedCollectClick = false;
  const removeUserInterruption = installUserInterruption(window, {
    active: () => !managed && (collecting || arming),
    stop: event => {
      interruptedCollectClick = event.type === "pointerdown" && event.composedPath().includes(collectButton);
      stopCollect();
      status.textContent = "직접 조작 감지 · 자동수집 중지";
    }
  });
  async function processQueue() {
    if (!collecting || moving) return;
    if (rewardAutomationBusy()) { status.textContent = `다른 조사 종료 대기 · 보상 ${queue.length}개 대기`; return; }
    let row;
    while (queue.length) {
      const candidate = queue.shift();
      if (candidate.end <= Date.now() || hidden[rewardKey(candidate)] > Date.now() ||
          (server.value && candidate.serverId !== Number(server.value)) || (type.value && String(candidate.cityReward.itemId) !== type.value) ||
          localStorage.getItem(`TOPWAR_REWARD_COLLECT_ATTEMPT_V1:${rewardKey(candidate)}`)) continue;
      row = candidate; break;
    }
    if (!row) { if(managed)finished=true; status.textContent = "처리할 미수령 보상 없음 · 새 보상 대기 중"; return; }
    const run = generation;
    moving = true; render();
    try {
      const id = `TOPWAR_REWARD_COLLECT_ATTEMPT_V1:${rewardKey(row)}`;
      await collect(row, managed ? "공유 안 함" : channel.value, { move, stopped: () => !collecting || generation !== run || lifetime.signal.aborted,
        onReceived: () => { recordCityReward(rewardKey(row)); if(managed && generation===run)receivedCount++; },
        beforeClaim: () => localStorage.setItem(id, String(row.end)),
        status: message => { status.textContent = message; } });
    } catch (error) {
      if (!collecting || generation !== run || lifetime.signal.aborted) return;
      if(managed && !error.canContinue)missed++;
      if (error.canContinue) status.textContent = `${error.message} · 창 정리 완료, 다음 보상 진행`;
      else { stopCollect(); status.textContent = `${error.message} · 자동수집 중지`; }
    }
    finally { moving = false; render(); }
  }
  // One city reward per pass, then give the higher priority tasks another turn.
  page.rewardTask={
    name:'도시 보상',
    async on(){
      if(collecting||moving||loading||lifetime.signal.aborted)return;
      managed=true;finished=false;collecting=true;arming=true;baseline=false;
      const run=++generation;
      queue.length=0;observed.clear();channel.disabled=true;
      try{
        await reload();
        if(generation!==run)return;
        arming=false;
        if(!baseline){status.textContent='보상 목록 조회 실패 · 다음 회차 재시도';finished=true;return;}
        await processQueue();
        if(generation===run)finished=true;
      }catch(error){
        if(generation===run){status.textContent=error.message;stopCollect();}
      }
    },
    off(){if(managed)stopCollect();},
    state:()=>({enabled:collecting||moving, loading, idle:managed&&finished&&!moving,
      waiting:Number(moving||arming||loading), count:receivedCount, unconfirmed:missed,
      message:status.textContent})
  };
  const hiddenKey = "TOPWAR_HIDDEN_REWARDS_V1";
  let hidden = {};
  try { const saved = JSON.parse(localStorage.getItem(hiddenKey) || "{}"); if (saved && typeof saved === "object" && !Array.isArray(saved)) hidden = saved; } catch {}
  function saveHidden() {
    const now = Date.now();
    hidden = Object.fromEntries(Object.entries(hidden).filter(([, end]) => Number.isFinite(end) && end > now));
    try { localStorage.setItem(hiddenKey, JSON.stringify(hidden)); } catch {}
  }
  saveHidden();
  for (const [id, label] of Object.entries(REWARD_TYPES)) {
    const option = document.createElement("option"); option.value = id; option.textContent = label; type.append(option);
  }
  let rows = [], loading = false, moving = false, loaded = false;
  let autoTimer = null;
  const lifetime = new AbortController();
  const seenRewards = new Map();
  function render() {
    restore.hidden = !Object.values(hidden).some(end => end > Date.now());
    list.replaceChildren();
    const visible = rows.filter(row => row.end > Date.now() && !(hidden[rewardKey(row)] > Date.now()) && (!server.value || row.serverId === Number(server.value)) &&
      (!type.value || String(row.cityReward.itemId) === type.value))
      .sort((a, b) => b.discoveredAt - a.discoveredAt || a.serverId - b.serverId);
    if (!visible.length) { list.textContent = loaded ? "표시할 보상이 없습니다." : "보상 목록을 불러오세요."; return; }
    for (const row of visible) {
      const line = document.createElement("div");
      line.className = "tw-reward-row";
      line.style.cssText = "box-sizing:border-box;height:56px;display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid #303e51";
      const isNew = (seenRewards.get(rewardKey(row))?.highlightUntil ?? 0) > Date.now();
      if (isNew) line.style.cssText += ";background:#493b16;border-left:3px solid #facc15;padding-left:6px;border-radius:4px";
      const label = document.createElement("span"); label.style.cssText = "flex:1;font-size:11px;overflow-wrap:anywhere;white-space:pre-line";
      label.textContent = `S${row.serverId} · ${REWARD_TYPES[row.cityReward.itemId]}\n(${row.x}, ${row.y}) · ${Math.ceil((row.end - Date.now()) / 60000)}분 남음`;
      if (isNew) {
        const badge = document.createElement("strong");
        badge.textContent = "NEW ";
        badge.style.color = "#fde047";
        label.prepend(badge);
      }
      const button = document.createElement("button"); button.textContent = "이동"; button.disabled = moving;
      button.type = "button"; button.dataset.move = "true";
      button.addEventListener("click", async () => {
        if (moving) return;
        moving = true; render(); status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 이동 중…`;
        try { await move(row); status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 이동 완료`; }
        catch (error) { status.textContent = error.message; }
        finally { moving = false; render(); }
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.title = "내 목록에서 제거";
      remove.setAttribute("aria-label", `S${row.serverId} (${row.x}, ${row.y}) 보상 제거`);
      remove.dataset.remove = "true";
      remove.addEventListener("click", () => {
        hidden[rewardKey(row)] = row.end;
        saveHidden(); render();
        status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 내 목록에서 제거됨`;
      });
      line.append(label, button, remove); list.append(line);
    }
  }
  async function reload() {
    if (loading || lifetime.signal.aborted || (managed&&!arming)) return;
    loading = true; refresh.disabled = true; status.textContent = "보상 목록 불러오는 중…";
    try {
      const result = await loadRewards(fetch, lifetime.signal);
      const now = Date.now();
      for (const [key, value] of seenRewards) if (value.end <= now) seenRewards.delete(key);
      for (const row of result.rows) {
        const key = rewardKey(row);
        if (!seenRewards.has(key)) seenRewards.set(key, { end: row.end, highlightUntil: loaded ? now + 60000 : 0 });
      }
      rows = result.rows; loaded = true;
      if (collecting) {
        baseline = true;
        for (const row of rows) {
          const key = rewardKey(row);
          if (!observed.has(key)) { observed.add(key); queue.push(row); }
        }
      }
      status.textContent = `${rows.length}개 · ${new Date().toLocaleTimeString()} 갱신 · ${result.fallback ? "저장본 (최신 조회 실패·반영 지연 가능)" : "최신 보상 목록"}`;
    } catch { status.textContent = "목록을 불러오지 못했습니다. 새로고침으로 다시 시도하세요."; }
    finally { loading = false; refresh.disabled = false; render(); }
  }
  refresh.addEventListener("click", reload);
  collectButton.addEventListener("click", async () => {
    if (interruptedCollectClick) { interruptedCollectClick = false; return; }
    if (collecting || arming) { stopCollect(); status.textContent = "자동수집 중지"; return; }
    if (moving || loading) { status.textContent = "현재 이동·목록 조회가 끝난 뒤 켜주세요."; return; }
    arming = true; collecting = true; baseline = false; generation++; observed.clear(); queue.length = 0;
    channel.disabled = true; collectButton.textContent = "자동수집 ON · 중지";
    collectButton.setAttribute("aria-pressed", "true"); collectButton.style.background = "#15803d";
    await reload(); arming = false;
    if (!baseline && collecting) { stopCollect(); status.textContent = "기준 목록 조회 실패 · 자동수집을 켜지 못했습니다."; }
    if (collecting) void processQueue();
  });
  restore.addEventListener("click", () => {
    hidden = {}; saveHidden(); render();
    status.textContent = "제거한 보상을 복원했습니다.";
  });
  autoRefresh.addEventListener("click", () => {
    if (autoTimer !== null) {
      clearInterval(autoTimer);
      autoTimer = null;
    } else {
      void reload();
      autoTimer = setInterval(() => {
        if (!page.isConnected) { clearInterval(autoTimer); autoTimer = null; return; }
        void reload();
      }, 10000);
    }
    const enabled = autoTimer !== null;
    autoRefresh.textContent = enabled ? "자동 갱신 ON · 10초" : "자동 갱신 OFF";
    autoRefresh.setAttribute("aria-pressed", String(enabled));
    autoRefresh.style.background = enabled ? "#15803d" : "";
    autoRefresh.style.color = enabled ? "#fff" : "";
  });
  server.addEventListener("input", render); type.addEventListener("change", render);
  page.onTabShow = () => { render(); if (!loaded) void reload(); };
  const timer = setInterval(() => {
    if (!page.isConnected) { clearInterval(timer); return; }
    if (!page.hidden && !moving) render();
  }, 10000);
  const collectTimer = setInterval(() => {
    if (!page.isConnected) { stopCollect(); removeUserInterruption(); clearInterval(collectTimer); return; }
    if (managed || !collecting || arming || moving) return;
    if (queue.length) void processQueue();
    else void reload();
  }, 10000);
  page.destroy = () => {
    removeUserInterruption();
    stopCollect(); clearInterval(collectTimer);
    lifetime.abort();
    clearInterval(autoTimer);
    clearInterval(timer);
  };
  return page;
}
