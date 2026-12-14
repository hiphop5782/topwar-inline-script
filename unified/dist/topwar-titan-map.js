(() => {
  // unified/src/features/rewards/user-interruption.js
  function installUserInterruption(target, { active, stop }) {
    const interrupt = (event) => {
      if (!event.isTrusted || !active()) return;
      const panelControl = event.target?.closest?.("#tw-all-edge-handle, #tw26-slide-toggle, #tw26-header");
      if (panelControl && (event.type === "pointerdown" || event.type === "keydown" && ["Enter", " ", "Tab"].includes(event.key))) return;
      if (event.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "CapsLock", "NumLock"].includes(event.key)) return;
      stop(event);
    };
    const events = ["pointerdown", "wheel", "keydown"];
    for (const name of events) target.addEventListener(name, interrupt, { capture: true, passive: true });
    return () => {
      for (const name of events) target.removeEventListener(name, interrupt, true);
    };
  }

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
    let enabled = false, timer = null, pending = null, count = 0, message = "꺼짐";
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
      if (timer !== null) env.clearInterval(timer);
      timer = null;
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
        if (popups.length && (!panel || popups.length > 1) && closers.length) {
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
        timer = env.setInterval(tick, 200);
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
  function installTitanMapAutomation(env = globalThis) {
    if (env.TOPWAR_TITAN_MAP_AUTO) return env.TOPWAR_TITAN_MAP_AUTO;
    const api = createTitanMapAutomation(env);
    const target = env.document;
    if (target?.addEventListener) installUserInterruption(target, {
      active: () => api.state().enabled,
      stop: (event) => {
        if (event.target?.closest?.("[data-titan-map-toggle]")) return;
        if (event.target?.closest?.("#tw26-header, #tw26-slide-toggle, #tw-all-edge-handle, [data-titan-map-fold]")) return;
        api.off("사용자 조작으로 OFF");
      }
    });
    return env.TOPWAR_TITAN_MAP_AUTO = api;
  }

  // unified/src/features/titan-map/settings.js
  function createTitanMapSettings() {
    const api = installTitanMapAutomation();
    const root = document.createElement("section");
    root.innerHTML = `<button type="button" data-toggle data-titan-map-toggle>자동 지도먹기 OFF</button>
    <p>ON 시 월드맵으로 이동해 지도 찾기 → 선택 → 수령을 빠르게 반복합니다. 직접 클릭·스크롤·키보드 조작 시 OFF됩니다. 새로고침하면 OFF로 시작합니다.</p>
    <div data-status aria-live="polite"></div>`;
    const button = root.querySelector("[data-toggle]"), status = root.querySelector("[data-status]");
    const refresh = () => {
      const s = api.state();
      button.textContent = `자동 지도먹기 ${s.enabled ? "ON" : "OFF"}`;
      button.setAttribute("aria-pressed", String(s.enabled));
      button.style.background = s.enabled ? "#a53030" : "#285b49";
      button.style.color = "#fff";
      status.textContent = `${s.message} · 수령 확인 ${s.count}개 · 확인 중 ${s.waiting || 0}개 · 미확인 ${s.unconfirmed || 0}개`;
    };
    button.addEventListener("click", () => {
      api.state().enabled ? api.off() : api.on();
      refresh();
    });
    refresh();
    const timer = setInterval(() => {
      if (!root.isConnected) clearInterval(timer);
      else refresh();
    }, 500);
    return root;
  }

  // unified/src/features/titan-map/standalone.js
  var id = "topwar-titan-map-panel";
  var existing = document.getElementById(id);
  if (existing) {
    existing.remove();
  }
  {
    const panel = document.createElement("section");
    panel.id = id;
    panel.style.cssText = "position:fixed;left:12px;top:100px;width:280px;max-width:calc(100vw - 24px);z-index:2147483647;background:#182331;color:#e4edf8;border:1px solid #526783;border-radius:10px;padding:10px;font:12px/1.6 sans-serif;box-shadow:0 6px 24px #0008";
    panel.innerHTML = `<style>
    #${id} button{cursor:pointer;border:0;border-radius:5px;padding:6px 10px;color:#fff;background:#344860}
    #${id} [data-toggle]{width:100%;margin-top:8px;font-weight:bold}
    #${id} p{font-size:11px;color:#aebed2;margin:8px 0}
    #${id} [data-status]{font-size:11px;overflow-wrap:anywhere}
    #${id} [hidden]{display:none!important}
    #${id} header{cursor:move;touch-action:none;user-select:none}
  </style><header style="display:flex;align-items:center;gap:6px"><strong style="flex:1">타이탄 지도먹기</strong><button data-titan-map-fold type="button">접기</button><button data-close type="button">닫기</button></header><div data-body></div>`;
    const body = panel.querySelector("[data-body]");
    const header = panel.querySelector("header");
    header.setAttribute("data-titan-map-toggle", "");
    header.title = "제목을 드래그하여 위치 이동";
    let drag = null;
    header.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button")) return;
      const rect = panel.getBoundingClientRect();
      drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
      header.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    header.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, event.clientX - drag.x))}px`;
      panel.style.top = `${Math.max(0, Math.min(innerHeight - header.offsetHeight - 20, event.clientY - drag.y))}px`;
    });
    const finish = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId);
    };
    header.addEventListener("pointerup", finish);
    header.addEventListener("pointercancel", finish);
    header.addEventListener("lostpointercapture", () => {
      drag = null;
    });
    for (const name of ["pointerdown", "pointerup", "pointermove", "click", "touchstart", "touchend", "mousedown", "mouseup"])
      panel.addEventListener(name, (event) => event.stopPropagation());
    panel.querySelector("[data-titan-map-fold]").setAttribute("data-titan-map-toggle", "");
    body.append(createTitanMapSettings());
    const note = document.createElement("p");
    note.textContent = "기존 조사기의 이동 기능을 사용합니다. 기존 조사기를 켜 둔 상태에서 사용하세요.";
    body.append(note);
    panel.querySelector("[data-titan-map-fold]").addEventListener("click", (event) => {
      body.hidden = !body.hidden;
      body.style.setProperty("display", body.hidden ? "none" : "block", "important");
      event.currentTarget.textContent = body.hidden ? "펼치기" : "접기";
    });
    panel.querySelector("[data-close]").addEventListener("click", () => {
      installTitanMapAutomation().off("독립 지도 UI 닫음");
      panel.remove();
    });
    document.body.append(panel);
  }
})();
