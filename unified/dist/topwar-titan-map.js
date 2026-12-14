(() => {
  // unified/src/features/titan-map/runtime.js
  var POPUP = "WorldTiTanBlessingTreasurePop";
  var visible = (n) => !!n && n.activeInHierarchy === true && n.isValid !== false;
  var isTitanMapIcon = (c) => c?._data?.showUIType === "ActivityTitanBlessing" && c._data.icon === "image/world_common/actUI/icon_TitanBlessingBtn" && visible(c.icon?.node) && Number(c._activityId) > 0 && typeof c.onBtnClick === "function";
  function inspectTitanScene(env) {
    const scene = env.cc?.director?.getScene?.(), stack = [scene], seen = /* @__PURE__ */ new Set();
    const components = [], popups = [], closers = [];
    while (stack.length && seen.size < 6e4) {
      const n = stack.pop();
      if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
      seen.add(n);
      if (n.name === "PopLayer") popups.push(...(n.children || []).filter(visible));
      for (const c of n._components || []) {
        if (c?.ownerDialogFrame && typeof c.close === "function") closers.push(c);
        const type = env.cc?.js?.getClassName?.(c);
        if (c && (/^(TitanBlessingMainUITipsNode|NTitanBlessing|WorldTiTanBlessingTreasurePop)$/.test(type) || type === "NWorldUIActBtn" && isTitanMapIcon(c)))
          components.push({ type, c });
      }
      stack.push(...n.children || []);
    }
    return { components, popups, closers, sceneName: scene?.name || "" };
  }
  function createTitanMapAutomation(env = globalThis, inspect = () => inspectTitanScene(env)) {
    let enabled = false, timer2 = null, pending = null, count = 0, message = "꺼짐";
    let nextSearchAt = 0;
    let navigation = null, generation = 0, unconfirmed = 0;
    let worldPrepared = false;
    const receipts = /* @__PURE__ */ new Map();
    const visited = /* @__PURE__ */ new Set();
    const now = () => env.Date?.now?.() ?? Date.now();
    const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() || env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() || env.TOPWAR_TRUCK_SCANNER?.state?.().running);
    function off(reason = "꺼짐") {
      enabled = false;
      message = reason;
      pending = null;
      generation++;
      navigation = null;
      if (timer2 !== null) env.clearInterval(timer2);
      timer2 = null;
    }
    function remember(key) {
      visited.add(key);
      if (visited.size > 1e3) visited.delete(visited.values().next().value);
    }
    function tick() {
      if (!enabled) return;
      try {
        if (busy()) {
          if (pending) off("다른 조사 실행으로 중지");
          else message = "다른 조사 종료 대기";
          return;
        }
        const { components, popups, closers = [], sceneName } = inspect();
        const panels = components.filter((v) => v.type === POPUP).map((v) => v.c);
        if (panels.length > 1) return off("수령창이 여러 개여서 중지");
        const panel = panels[0];
        const units = components.filter((v) => v.type === "NTitanBlessing").map((v) => v.c);
        for (const [uuid, receipt] of receipts) {
          const record = receipt.panel?._activityCfg?.extra?.rec_other_record;
          const received = record?.[uuid] || units.some((c) => String(c._tileEntity?.extData?.uuid) === uuid && (c._activityCfg?.extra?.rec_other_record?.[uuid] || visible(c.receivedNode)));
          if (received) {
            count++;
            receipts.delete(uuid);
          } else if (now() > receipt.deadline) {
            unconfirmed++;
            receipts.delete(uuid);
          }
        }
        if (navigation) return;
        if (env.titanMapWorldOnly && env.TOPWAR_NAV?.detect?.()?.state !== "WORLD") {
          off("월드 화면에서 ON을 눌러주세요");
          return;
        }
        if (!env.titanMapWorldOnly && popups.length && (!panel || popups.length > 1) && closers.length) {
          const closer = closers.find((c) => c !== panel);
          if (closer) {
            message = "열린 화면 닫고 월드맵 준비 중";
            closer.close();
            return;
          }
        }
        const navState = env.TOPWAR_NAV?.detect?.()?.state;
        const hasSceneContext = sceneName !== void 0 || !!env.TOPWAR_NAV;
        if (hasSceneContext && (!worldPrepared || (navState ? navState !== "WORLD" : sceneName !== "NWorldMap"))) {
          if (typeof env.TOPWAR_NAV?.goto !== "function") return off("월드맵 이동 도구 준비 전");
          const run = generation;
          message = "월드맵으로 이동 중";
          pending = null;
          const job = Promise.resolve().then(() => {
            if (!enabled || generation !== run) return;
            return env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
          }).then((result) => {
            if (!enabled || generation !== run) return;
            const arrived = env.TOPWAR_NAV?.detect?.()?.state;
            if (!result?.ok || arrived && arrived !== "WORLD") off("월드맵 이동 실패 · 실제 월드 화면 확인 필요");
            else {
              worldPrepared = true;
              message = "월드맵 진입 완료 · 지도 탐색 시작";
            }
          }).catch((error) => {
            if (enabled && generation === run) off(`월드맵 이동 실패: ${error.message}`);
          }).finally(() => {
            if (navigation === job) navigation = null;
          });
          navigation = job;
          return;
        }
        if (panel) {
          if (popups.length > 1) {
            message = "다른 창을 닫으면 계속합니다";
            return;
          }
          const tile = panel._tileInfo, ext = tile?.extData, extra = panel._activityCfg?.extra;
          if (!ext?.uuid || !extra) return off("지도 정보 확인 실패");
          if (pending?.source === "icon" && Number(panel._activityCfg.id) !== pending.activityId)
            return off("찾은 지도와 수령창 이벤트가 달라 중지");
          if (pending && pending.source !== "icon" && (Number(tile.tileX) !== pending.x || Number(tile.tileY) !== pending.y))
            return off("이동한 지도와 수령창 위치가 달라 중지");
          const uuid = String(ext.uuid);
          const inFlight = receipts.get(uuid);
          if (inFlight && now() < inFlight.closeAfter) return;
          if (extra.rec_other_record?.[uuid] || visible(panel.btnRewarded) || visible(panel.selfTip) || visited.has(uuid)) {
            message = "이미 처리했거나 내 지도 · 새 지도 대기";
            panel.close();
            pending = null;
            nextSearchAt = now();
            return;
          }
          if (!(Number(extra.left) > 0)) return off("이벤트 수령 가능 횟수가 없어 중지");
          if (!(Number(ext.receive_max) > Number(ext.receive_cnt))) {
            remember(uuid);
            message = "소진된 지도 · 다음 지도 대기";
            panel.close();
            pending = null;
            nextSearchAt = now();
            return;
          }
          const remaining = String(panel.labEndTime?.string || "");
          if (/^0+(:0+)*$/.test(remaining.trim())) return off("만료된 지도");
          if (!visible(panel.btnReward) || typeof panel.onGetRewardClick !== "function")
            return off("수령 버튼을 확인하지 못했습니다");
          remember(uuid);
          receipts.set(uuid, { panel, closeAfter: now() + 600, deadline: now() + 15e3 });
          pending = null;
          nextSearchAt = now();
          message = "수령 요청 · 다음 지도 계속 탐색";
          panel.onGetRewardClick();
          return;
        }
        if (popups.length) {
          message = "열린 창을 닫으면 계속합니다";
          return;
        }
        if (pending) {
          if (now() > pending.deadline) return off("지도 수령창을 열지 못해 중지");
          if (pending.source === "icon" && now() >= pending.clickAt && pending.clicks < 20) {
            if (!units.some((c) => visible(c.mainNode))) {
              message = "지도 찾기 응답·지도 표시 대기";
              return;
            }
            if (typeof env.TOPWAR?.clickCanvasCenter !== "function") return off("지도 클릭 도구 준비 전");
            pending.clicks++;
            pending.clickAt = now() + 400;
            pending.stage = "popup";
            message = "지도 선택 · 수령창 대기";
            env.TOPWAR.clickCanvasCenter();
          } else if (pending.source !== "icon" && pending.stage === "move" && now() >= pending.clickAt) {
            if (!units.some((c) => visible(c.mainNode) && Number(c._tileEntity?.tileX) === pending.x && Number(c._tileEntity?.tileY) === pending.y)) return;
            if (typeof env.TOPWAR?.clickCanvasCenter !== "function") return off("지도 클릭 도구 준비 전");
            pending.stage = "popup";
            message = "지도 선택 · 수령창 대기";
            env.TOPWAR.clickCanvasCenter();
          }
          return;
        }
        if (now() < nextSearchAt) {
          message = "다음 지도 검색 대기";
          return;
        }
        const icon = components.find((v) => v.type === "NWorldUIActBtn" && isTitanMapIcon(v.c))?.c;
        if (icon) {
          pending = {
            source: "icon",
            stage: "move",
            activityId: Number(icon._activityId),
            clicks: 0,
            clickAt: now() + 400,
            deadline: now() + 15e3
          };
          message = "타이탄 지도 아이콘 클릭 · 지도 찾는 중";
          icon.onBtnClick();
          return;
        }
        const tip = components.find((v) => v.type === "TitanBlessingMainUITipsNode" && visible(v.c.mainNode) && v.c._data && typeof v.c.onJumpToClick === "function")?.c;
        if (!tip) {
          message = "보물 지도 아이콘 대기";
          return;
        }
        const d = tip._data, x = Number(d.x), y = Number(d.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return off("지도 좌표 확인 실패");
        const key = `tip:${x}:${y}:${d.endTime}`;
        if (visited.has(key)) {
          message = "다음 지도 아이콘 대기";
          return;
        }
        remember(key);
        pending = { stage: "move", x, y, clickAt: now() + 400, deadline: now() + 12e3 };
        message = "보물 지도 위치로 이동 중";
        tip.onJumpToClick();
      } catch (error) {
        off(`오류로 중지: ${error.message}`);
      }
    }
    return {
      on() {
        if (enabled) return;
        enabled = true;
        generation++;
        worldPrepared = false;
        message = "월드맵·지도 확인 중";
        timer2 = env.setInterval(tick, 200);
        tick();
      },
      off,
      tick,
      state: () => ({
        version: 4,
        enabled,
        message,
        count,
        waiting: receipts.size,
        unconfirmed,
        stage: navigation ? "world" : pending?.stage || "idle"
      })
    };
  }

  // unified/src/features/titan-map/standalone-adapter.js
  function createStandaloneMap(env = window) {
    function nodes() {
      const out = [], stack = [env.cc?.director?.getScene?.()], seen = /* @__PURE__ */ new Set();
      while (stack.length && seen.size < 6e4) {
        const n = stack.pop();
        if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
        seen.add(n);
        out.push(n);
        stack.push(...n.children || []);
      }
      return out;
    }
    function clickCenter() {
      const canvas = env.document.querySelector("canvas");
      if (!canvas) throw Error("게임 캔버스 없음");
      const r = canvas.getBoundingClientRect(), point = {
        bubbles: true,
        cancelable: true,
        view: env,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        button: 0
      };
      for (const type of ["mousedown", "mouseup", "click"]) canvas.dispatchEvent(new env.MouseEvent(type, point));
      return true;
    }
    const world = () => nodes().some((n) => n.name === "NWorldMapUI");
    const adapter = {
      titanMapWorldOnly: true,
      cc: env.cc,
      document: env.document,
      Date: env.Date,
      setInterval: env.setInterval.bind(env),
      clearInterval: env.clearInterval.bind(env),
      TOPWAR: { clickCanvasCenter: clickCenter },
      TOPWAR_NAV: { detect: () => ({ state: world() ? "WORLD" : "BASE" }), goto: async () => ({ ok: world() }) }
    };
    const api2 = createTitanMapAutomation(adapter, () => inspectTitanScene(adapter));
    return { ...api2, on() {
      if (!world()) {
        api2.off("월드 화면에서 ON을 눌러주세요");
        return;
      }
      api2.on();
    }, off: api2.off };
  }

  // unified/src/features/titan-map/standalone.js
  window.TOPWAR_TITAN_MAP_STANDALONE?.destroy();
  document.getElementById("topwar-titan-map-panel")?.remove();
  var api = createStandaloneMap();
  var frame = document.createElement("iframe");
  frame.id = "topwar-titan-map-panel";
  frame.style.cssText = "position:fixed!important;left:12px!important;top:100px!important;width:290px!important;height:140px!important;border:0!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important;border-radius:10px!important";
  document.body.append(frame);
  var doc = frame.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;padding:10px;background:#182331;color:#e4edf8;font:12px/1.5 sans-serif;border:1px solid #526783;border-radius:10px}header{display:flex;gap:6px;align-items:center;touch-action:none;user-select:none;cursor:move}strong{flex:1}button{border:0;border-radius:5px;padding:6px 10px;background:#344860;color:white;cursor:pointer}main button{width:100%;margin-top:10px}#toggle{height:38px;border:1px solid #657387;background:#344153;color:#d3dbe6;font-size:14px;font-weight:800}#toggle[aria-pressed=true]{background:#087344;border-color:#62e7a5;color:#fff;box-shadow:0 0 0 2px #34d39925}#toggle:focus-visible{outline:2px solid #8ce7bd;outline-offset:2px}#badge{font-size:10px;font-weight:800;padding:2px 7px;border-radius:10px;background:#344153;color:#b7c3d3}#badge[data-on=true]{background:#087344;color:#baffd7}#status{margin-top:8px;font-size:11px;overflow-wrap:anywhere}[hidden]{display:none!important}
</style></head><body><header><strong>지도먹기</strong><span id="badge" data-on="false">OFF</span><button id="fold">−</button><button id="close">×</button></header><main><button id="toggle" aria-pressed="false">▶ 시작 · OFF</button><div id="status"></div></main></body></html>`);
  doc.close();
  var minimized = false;
  var drag = null;
  var header = doc.querySelector("header");
  header.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    drag = { id: e.pointerId, x: e.screenX, y: e.screenY, left: parseFloat(frame.style.left), top: parseFloat(frame.style.top) };
    header.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  header.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    frame.style.setProperty("left", Math.max(0, Math.min(innerWidth - 290, drag.left + e.screenX - drag.x)) + "px", "important");
    frame.style.setProperty("top", Math.max(0, Math.min(innerHeight - 50, drag.top + e.screenY - drag.y)) + "px", "important");
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) header.addEventListener(type, () => {
    drag = null;
  });
  doc.getElementById("fold").onclick = () => {
    minimized = !minimized;
    doc.querySelector("main").hidden = minimized;
    frame.style.setProperty("height", minimized ? "51px" : "140px", "important");
    doc.getElementById("fold").textContent = minimized ? "+" : "−";
  };
  doc.getElementById("toggle").onclick = () => {
    api.state().enabled ? api.off() : api.on();
    refresh();
  };
  function refresh() {
    const s = api.state();
    const toggle = doc.getElementById("toggle");
    toggle.textContent = s.enabled ? "■ 중지 · ON" : "▶ 시작 · OFF";
    toggle.setAttribute("aria-pressed", String(s.enabled));
    toggle.setAttribute("aria-label", s.enabled ? "자동 지도먹기 실행 중, 누르면 중지" : "자동 지도먹기 꺼짐, 누르면 시작");
    const badge = doc.getElementById("badge");
    badge.textContent = s.enabled ? "ON" : "OFF";
    badge.dataset.on = String(s.enabled);
    doc.getElementById("status").textContent = s.message + " · 수령 확인 " + s.count + "개";
  }
  var interrupt = (e) => {
    if (e.isTrusted && api.state().enabled) api.off("사용자 조작으로 OFF");
  };
  for (const type of ["pointerdown", "wheel", "keydown"]) document.addEventListener(type, interrupt, true);
  var timer = setInterval(refresh, 300);
  function destroy() {
    api.off("독립 UI 종료");
    clearInterval(timer);
    frame.remove();
    for (const type of ["pointerdown", "wheel", "keydown"]) document.removeEventListener(type, interrupt, true);
  }
  doc.getElementById("close").onclick = destroy;
  window.TOPWAR_TITAN_MAP_STANDALONE = { api, destroy };
  refresh();
})();
