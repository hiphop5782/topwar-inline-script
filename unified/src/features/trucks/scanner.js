const API_NAME = "TOPWAR_TRUCK_SCANNER";
const SETTINGS_KEY = "TOPWAR_TRUCK_SCANNER_SETTINGS_V1";
const MAIN_PANEL = "TruckMainPanel";
const DETAIL_PANEL = "TruckInterceptPanelV1";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function componentName(component) {
  return String(component?.__classname__ || component?.constructor?.name || component?.name || "");
}

function active(node) {
  return !!node && node.active !== false && node.activeInHierarchy !== false;
}

function components(node) {
  return Array.isArray(node?._components) ? node._components : [];
}

function walk(root, limit = 12000) {
  const rows = [];
  const stack = root ? [root] : [];
  const visited = new Set();
  while (stack.length && rows.length < limit) {
    const node = stack.pop();
    if (!node || visited.has(node)) continue;
    visited.add(node);
    rows.push(node);
    const children = Array.isArray(node.children) ? node.children : [];
    for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
  }
  return rows;
}

function nodePath(node, stop = null) {
  const parts = [];
  let current = node;
  for (let depth = 0; current && depth < 18; depth++) {
    parts.unshift(String(current.name || "<unnamed>"));
    if (current === stop) break;
    current = current.parent;
  }
  return parts.join("/");
}

function ownTexts(node) {
  const values = [];
  for (const type of [globalThis.cc?.Label, globalThis.cc?.RichText].filter(Boolean)) {
    try {
      const value = node.getComponent?.(type)?.string;
      if (typeof value === "string" && value.trim()) values.push(value.trim());
    } catch {}
  }
  for (const component of components(node)) {
    for (const key of ["string", "_string", "text", "_text"]) {
      try {
        const value = component?.[key];
        if (typeof value === "string" && value.trim()) values.push(value.trim());
      } catch {}
    }
  }
  return [...new Set(values)];
}

function visibleTexts(root) {
  const rows = [];
  for (const node of walk(root)) {
    if (!active(node)) continue;
    for (const text of ownTexts(node)) rows.push({ text, path: nodePath(node, root), node });
  }
  return rows;
}

function bestDataComponent(root, wantedName = "") {
  const wanted = wantedName.toLowerCase();
  const rows = [];
  for (const node of walk(root, 500)) {
    for (const component of components(node)) {
      const name = componentName(component);
      let keys = [];
      try { keys = Object.keys(component); } catch {}
      let score = 0;
      if (name.toLowerCase().includes(wanted)) score += 200;
      if (keys.some(key => /configData|truckData|playerInfo|formation/i.test(key))) score += 100;
      if (keys.some(key => /^_?data$/i.test(key))) score += 40;
      if (/Label|RichText|Sprite|Button|Layout|Widget|ScrollView/i.test(name)) score -= 100;
      if (score > 0) rows.push({ component, score });
    }
  }
  return rows.sort((a, b) => b.score - a.score)[0]?.component || null;
}

function findPanel(wantedName) {
  const scene = globalThis.cc?.director?.getScene?.();
  if (!scene) return null;
  const wanted = wantedName.toLowerCase();
  for (const node of walk(scene)) {
    if (!active(node)) continue;
    const component = components(node).find(item => {
      const name = componentName(item).toLowerCase();
      return name === wanted || name.endsWith(wanted);
    });
    if (component) return { node, component, matchedBy: "component" };
    if (String(node.name || "").toLowerCase().includes(wanted)) {
      return {
        node,
        component: bestDataComponent(node, wantedName),
        matchedBy: "node"
      };
    }
  }
  return null;
}

export function parsePower(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value || "").replace(/,/g, "").replace(/\s+/g, "").toUpperCase();
  const match = text.match(/^([0-9]+(?:\.[0-9]+)?)([KMBT]|만|억|조)$/i);
  if (!match) return null;
  const factor = { K: 1e3, M: 1e6, B: 1e9, T: 1e12, "만": 1e4, "억": 1e8, "조": 1e12 }[match[2]];
  const number = Number(match[1]);
  return Number.isFinite(number) && factor ? Math.round(number * factor) : null;
}

function findDeepValue(source, keyPattern, maxDepth = 5) {
  const queue = [{ value: source, depth: 0 }];
  const visited = new Set();
  while (queue.length) {
    const { value, depth } = queue.shift();
    if (!value || typeof value !== "object" || visited.has(value)) continue;
    visited.add(value);
    let entries;
    try { entries = Object.entries(value); } catch { continue; }
    for (const [key, child] of entries) {
      if (keyPattern.test(key) && ["string", "number"].includes(typeof child) && String(child).trim()) return child;
    }
    if (depth >= maxDepth) continue;
    for (const [key, child] of entries) {
      if (!child || typeof child !== "object" || /node|parent|children|asset|texture|sprite|material|prefab/i.test(key)) continue;
      queue.push({ value: child, depth: depth + 1 });
    }
  }
  return null;
}

function safeModelSnapshot(component, maxDepth = 4) {
  const visited = new WeakSet();
  let count = 0;
  const convert = (value, depth, key = "") => {
    if (value == null || ["string", "number", "boolean"].includes(typeof value)) return value;
    if (typeof value !== "object" || depth > maxDepth || count > 800 || visited.has(value)) return undefined;
    if (/^(node|_node|parent|children|_components|_prefab)$/i.test(key) || /asset|texture|spriteframe|material|skeleton/i.test(key)) return undefined;
    visited.add(value);
    count++;
    if (Array.isArray(value)) return value.slice(0, 80).map(item => convert(item, depth + 1)).filter(item => item !== undefined);
    const output = {};
    let entries;
    try { entries = Object.entries(value); } catch { return undefined; }
    for (const [childKey, child] of entries.slice(0, 160)) {
      const converted = convert(child, depth + 1, childKey);
      if (converted !== undefined) output[childKey] = converted;
    }
    return output;
  };
  const output = {};
  for (const [key, value] of Object.entries(component || {})) {
    const important = /data|info|truck|player|user|role|owner|hero|army|unit|soldier|reward|power|server|id/i.test(key);
    if (!important && typeof value === "object") continue;
    const converted = convert(value, 0, key);
    if (converted !== undefined) output[key] = converted;
  }
  return output;
}

function normalizeId(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text && text !== "0" ? text : null;
}

export function buildTruckKey(truck) {
  const truckId = normalizeId(truck?.truckId);
  const ownerId = normalizeId(truck?.ownerId);
  if (truckId) return `truck:${truckId}`;
  if (ownerId) return `owner:${ownerId}:${truck?.truckSlot ?? truck?.quality ?? ""}`;
  return ["visual", Number(truck?.ownerServerId) || 0, String(truck?.nickname || "").trim().toLowerCase(), Number(truck?.power) || 0, String(truck?.quality || "")].join(":");
}

export function extractFormations(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw.formationList)
      ? raw.formationList
      : Array.isArray(raw.formations)
        ? raw.formations
        : raw.armyListNew || raw.armyList || raw.heroList
          ? [raw]
          : [];
  return list.filter(Boolean).map(item => {
    const armyList = Array.isArray(item.armyListNew)
      ? item.armyListNew
      : Array.isArray(item.armyList)
        ? item.armyList
        : [];
    const heroes = Array.isArray(item.heroList)
      ? item.heroList
      : Array.isArray(item.heroes)
        ? item.heroes
        : [];
    const armyById = {};
    let totalArmy = 0;
    for (const army of armyList) {
      const armyId = army?.armyId ?? army?.id;
      const count = Number(army?.armyNum ?? army?.count ?? 0);
      if (armyId == null || !Number.isFinite(count)) continue;
      armyById[armyId] = (armyById[armyId] || 0) + count;
      totalArmy += count;
    }
    return {
      formationId: item.formationId ?? item.id ?? null,
      power: item.power ?? null,
      careerId: item.careerId ?? null,
      mechaId: item.mechaId ?? null,
      formationV2: item.formationV2 ?? null,
      heroes,
      armyById,
      armyList,
      totalArmy
    };
  }).filter(formation => formation.heroes.length || formation.armyList.length || formation.totalArmy > 0);
}

function itemDataValue(root, specificPattern, genericPattern = null) {
  for (const node of walk(root, 120)) {
    for (const component of components(node)) {
      const specific = findDeepValue(component, specificPattern, 3);
      if (specific != null) return specific;
      if (!genericPattern) continue;
      for (const [key, value] of Object.entries(component || {})) {
        if (!/data|info|config|item/i.test(key) || !value || typeof value !== "object") continue;
        const generic = findDeepValue(value, genericPattern, 2);
        if (generic != null) return generic;
      }
    }
  }
  return null;
}

function itemIconKey(root) {
  const candidates = [];
  for (const node of walk(root, 120)) {
    for (const component of components(node)) {
      const frame = component?._spriteFrame || component?.spriteFrame;
      if (!frame) continue;
      const value = frame.name || frame._name || frame._uuid || frame._native;
      if (!value) continue;
      const hint = `${node.name || ""} ${value}`;
      let score = /icon|head|hero|army|unit/i.test(hint) ? 20 : 0;
      if (/bg|frame|quality|star|level|mask|border/i.test(hint)) score -= 15;
      candidates.push({ value: String(value), score });
    }
  }
  return candidates.sort((a, b) => b.score - a.score)[0]?.value || null;
}

export function extractVisibleFormation(textRows, detailRoot = null) {
  const rows = Array.isArray(textRows) ? textRows : [];
  const heroRoots = detailRoot
    ? walk(detailRoot).filter(node =>
      active(node) && String(node.name || "") === "TroopsHeadItem" && /\/heroParent\/TroopsHeadItem$/.test(nodePath(node, detailRoot))
    )
    : [];
  const armyRoots = detailRoot
    ? walk(detailRoot).filter(node =>
      active(node) && String(node.name || "") === "TroopsHeadItem" && /\/armyParent\/TroopsHeadItem$/.test(nodePath(node, detailRoot))
    )
    : [];
  const heroLevelRows = rows.filter(row =>
    /\/heroParent\/TroopsHeadItem\//.test(row.path || "") && /\/levelHero$/.test(row.path || "")
  );
  const heroes = heroLevelRows.map((row, index) => {
    const root = heroRoots[index] || null;
    return {
      slot: index + 1,
      heroId: root ? normalizeId(itemDataValue(root, /^(heroId|hid)$/i, /^(id|itemId|cfgId)$/i)) : null,
      name: root ? normalizeId(itemDataValue(root, /^(heroName|name)$/i)) : null,
      level: Number(String(row.text || "").match(/\d+/)?.[0]) || null,
      iconKey: root ? itemIconKey(root) : null
    };
  });

  const armyRows = rows.filter(row => /\/armyParent\/TroopsHeadItem\//.test(row.path || ""));
  const troops = [];
  let current = null;
  for (const row of armyRows) {
    if (/\/levelArmy$/.test(row.path || "")) {
      const root = armyRoots[troops.length] || null;
      current = {
        slot: troops.length + 1,
        armyId: root ? normalizeId(itemDataValue(root, /^(armyId|unitId|soldierId)$/i, /^(id|itemId|cfgId)$/i)) : null,
        level: Number(String(row.text || "").match(/\d+/)?.[0]) || null,
        count: 0,
        iconKey: root ? itemIconKey(root) : null
      };
      troops.push(current);
      continue;
    }
    if (/\/num$/.test(row.path || "") && current) {
      current.count = Number(String(row.text || "").match(/\d+/)?.[0]) || 0;
      current = null;
    }
  }
  if (!heroes.length && !troops.length) return null;
  return {
    source: "visible-detail",
    heroes,
    troops,
    totalArmy: troops.reduce((sum, troop) => sum + Number(troop.count || 0), 0)
  };
}

function nearestClickable(node, root) {
  const cc = globalThis.cc;
  let fallback = null;
  let current = node;
  for (let depth = 0; current && depth < 8; depth++) {
    let button = null;
    try { button = cc?.Button ? current.getComponent?.(cc.Button) : null; } catch {}
    if (button) return { node: current, button, method: "button" };
    if (components(current).some(component => Array.isArray(component?.clickEvents) && component.clickEvents.length)) {
      return { node: current, button: null, method: "component-events" };
    }
    if (!fallback && /truck|car|item|cell|role/i.test(String(current.name || ""))) fallback = current;
    if (current === root) break;
    current = current.parent;
  }
  const guessed = fallback || node?.parent?.parent || node?.parent || node;
  return guessed ? { node: guessed, button: null, method: "node-event" } : null;
}

function itemCandidates(mainPanel) {
  const rows = visibleTexts(mainPanel.node).filter(row => /^S\s*\d+$/i.test(row.text));
  const result = [];
  const seen = new Set();
  for (const row of rows) {
    const clickable = nearestClickable(row.node, mainPanel.node);
    if (!clickable || seen.has(clickable.node)) continue;
    seen.add(clickable.node);
    result.push({ ...clickable, serverText: row.text, path: nodePath(clickable.node, mainPanel.node) });
  }
  return result;
}

function invokeClick(target) {
  const cc = globalThis.cc;
  const node = target?.node;
  if (!node) throw new Error("클릭할 트럭 노드를 찾지 못했습니다.");
  let button = target.button;
  try { button ||= cc?.Button ? node.getComponent?.(cc.Button) : null; } catch {}
  if (button?.clickEvents?.length && cc?.Component?.EventHandler?.emitEvents) {
    cc.Component.EventHandler.emitEvents(button.clickEvents, node);
    return "button.clickEvents";
  }
  for (const component of components(node)) {
    if (component?.clickEvents?.length && cc?.Component?.EventHandler?.emitEvents) {
      cc.Component.EventHandler.emitEvents(component.clickEvents, node);
      return `${componentName(component)}.clickEvents`;
    }
  }
  node.emit?.("click", { type: "click", target: node, currentTarget: node });
  return "node.click";
}

async function waitPanel(name, present, timeoutMs = 3500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const panel = findPanel(name);
    if ((present && panel) || (!present && !panel)) return panel;
    await sleep(80);
  }
  return null;
}

function detailRecord(detail, source = {}) {
  const textRows = visibleTexts(detail.node);
  const model = safeModelSnapshot(detail.component);
  const rawConfig = detail.component?._configData
    || detail.component?.configData
    || detail.component?._data
    || detail.component?.data
    || null;
  const modelFormations = extractFormations(rawConfig)
    .concat(extractFormations(rawConfig?.playerInfo))
    .filter((formation, index, rows) => {
      const key = JSON.stringify([formation.formationId, formation.armyById, formation.heroes]);
      return rows.findIndex(candidate =>
        JSON.stringify([candidate.formationId, candidate.armyById, candidate.heroes]) === key
      ) === index;
    });
  const visibleFormation = extractVisibleFormation(textRows, detail.node);
  const normalizedModelFormation = modelFormations[0] ? {
    source: "panel-model",
    heroes: modelFormations[0].heroes.map((hero, index) => ({
      slot: index + 1,
      heroId: normalizeId(hero?.id ?? hero?.heroId),
      name: normalizeId(hero?.name ?? hero?.heroName),
      level: Number(hero?.level) || null,
      star: hero?.star ?? null,
      awakenLevel: hero?.awakenLevel ?? null
    })),
    troops: modelFormations[0].armyList.map((army, index) => ({
      slot: Number(army?.pos) || index + 1,
      armyId: normalizeId(army?.armyId ?? army?.id),
      level: Number(army?.level ?? army?.armyLevel) || null,
      count: Number(army?.armyNum ?? army?.count) || 0,
      hp: army?.hp ?? null
    })),
    totalArmy: modelFormations[0].totalArmy
  } : null;
  const formation = normalizedModelFormation || visibleFormation;
  const rawPower = findDeepValue(model, /^(power|fightPower|combatPower|fc|totalPower)$/i);
  const numericRawPower = Number(rawPower);
  const modelPower = parsePower(rawPower) ?? (Number.isFinite(numericRawPower) && numericRawPower > 10_000 ? numericRawPower : null);
  const powerRows = textRows.map((row, index) => ({ ...row, value: parsePower(row.text), index })).filter(row => Number.isFinite(row.value));
  const visiblePower = powerRows.sort((a, b) => {
    const hintA = /power|fight|combat|force|fc|전투|战力|戦力/i.test(a.path) ? 1 : 0;
    const hintB = /power|fight|combat|force|fc|전투|战力|戦力/i.test(b.path) ? 1 : 0;
    return hintB - hintA || b.value - a.value || a.index - b.index;
  })[0];
  const serverText = textRows.find(row => /^S\s*\d+$/i.test(row.text))?.text || source.serverText || null;
  const nickname = textRows.find(row => !/^S\s*\d+$/i.test(row.text) && /\[[^\]]+\]/.test(row.text))?.text
    || normalizeId(findDeepValue(model, /^(nickname|userName|playerName|roleName|name)$/i));
  const record = {
    observedAt: new Date().toISOString(),
    ownerServerId: Number(String(serverText || "").match(/\d+/)?.[0]) || null,
    nickname: nickname || null,
    power: Number.isFinite(modelPower) ? modelPower : visiblePower?.value ?? null,
    powerText: visiblePower?.text || null,
    heroes: formation?.heroes || [],
    troops: formation?.troops || [],
    totalArmy: Number(formation?.totalArmy || 0)
  };
  record.key = buildTruckKey(record);
  return record;
}

async function waitForDetailStable(detail, minimumDelayMs = 400, timeoutMs = 1800) {
  await sleep(Math.max(400, Number(minimumDelayMs) || 0));
  const started = Date.now();
  let previous = null;
  let stable = 0;
  while (Date.now() - started < timeoutMs) {
    const fingerprint = visibleTexts(detail.node)
      .filter(row => /heroParent|armyParent/.test(row.path))
      .map(row => `${row.path}=${row.text}`)
      .join("|");
    if (fingerprint === previous) stable++;
    else stable = 0;
    if (stable >= 2) return;
    previous = fingerprint;
    await sleep(100);
  }
}

async function closeDetail(detail) {
  let current = detail?.node;
  for (let depth = 0; current && depth < 12; depth++) {
    for (const component of components(current)) {
      if (componentName(component) === "DialogFrameComponent" && typeof component.close === "function") {
        component.close();
        await waitPanel(DETAIL_PANEL, false, 2500);
        return;
      }
    }
    current = current.parent;
  }
  for (const method of ["close", "onClose", "onClickClose", "closePanel"]) {
    if (typeof detail?.component?.[method] === "function") {
      detail.component[method]();
      await waitPanel(DETAIL_PANEL, false, 2500);
      return;
    }
  }
  throw new Error("트럭 상세창 닫기 메서드를 찾지 못했습니다.");
}

function refreshCandidate(mainPanel) {
  const cc = globalThis.cc;
  const rows = [];
  for (const node of walk(mainPanel.node)) {
    if (!active(node)) continue;
    let button = null;
    try { button = cc?.Button ? node.getComponent?.(cc.Button) : null; } catch {}
    if (!button) continue;
    const handlers = (button.clickEvents || []).map(row => `${row?.handler || ""} ${row?.component || ""}`).join(" ");
    const hint = `${nodePath(node, mainPanel.node)} ${handlers} ${ownTexts(node).join(" ")}`;
    let score = /refresh|reload|reflush|change|reset|刷新|갱신|새로고침/i.test(hint) ? 100 : 0;
    if (/close|back|help|record|history/i.test(hint)) score -= 120;
    if (score > 0) rows.push({ node, button, method: "button", hint, score });
  }
  return rows.sort((a, b) => b.score - a.score)[0] || null;
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}

function readSettings() {
  return { minPower: 5_000_000, cycles: 10, refreshDelayMs: 1200, detailDelayMs: 400, ...readJson(SETTINGS_KEY, {}) };
}

function downloadJson(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `topwar-trucks-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cleanExportValue(value, key = "") {
  if (key === "key") return undefined;
  if (value == null || value === "") return undefined;
  if (Array.isArray(value)) return value.map(item => cleanExportValue(item)).filter(item => item !== undefined);
  if (typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .map(([childKey, child]) => [childKey, cleanExportValue(child, childKey)])
    .filter(([, child]) => child !== undefined));
}

function installApi(onUpdate = () => {}) {
  const listeners = new Set([onUpdate]);
  const state = {
    running: false,
    stopRequested: false,
    seen: new Set(),
    records: new Map(),
    stats: { cycles: 0, cards: 0, opened: 0, eligible: 0, incomplete: 0, duplicates: 0, failed: 0 },
    lastError: null
  };
  const notify = message => {
    const snapshot = { ...state, message };
    for (const listener of listeners) listener(snapshot);
  };

  async function scanCurrent(options = {}) {
    const settings = { ...readSettings(), ...options };
    const main = findPanel(MAIN_PANEL);
    if (!main) throw new Error("화물차 쟁탈전 메인 화면(TruckMainPanel)을 먼저 열어주세요.");
    const cards = itemCandidates(main);
    if (!cards.length) throw new Error("현재 화면에서 트럭 카드를 찾지 못했습니다. 진단 정보를 확인해주세요.");
    state.stats.cards += cards.length;
    const pageRecords = [];
    for (let index = 0; index < cards.length; index++) {
      if (state.stopRequested) break;
      notify(`트럭 상세 확인 ${index + 1}/${cards.length}`);
      try {
        invokeClick(cards[index]);
        const detail = await waitPanel(DETAIL_PANEL, true, 3500);
        if (!detail) throw new Error(`${cards[index].serverText}: 상세 패널 열기 시간 초과`);
        state.stats.opened++;
        await waitForDetailStable(detail, settings.detailDelayMs);
        const record = detailRecord(detail, cards[index]);
        pageRecords.push(record);
        const hasFormation = record.heroes.length > 0 && record.troops.length > 0;
        if (Number.isFinite(record.power) && record.power >= Number(settings.minPower || 0) && !hasFormation) {
          state.stats.incomplete++;
        } else if (Number.isFinite(record.power) && record.power >= Number(settings.minPower || 0)) {
          if (state.seen.has(record.key)) state.stats.duplicates++;
          else {
            state.seen.add(record.key);
            state.records.set(record.key, record);
            state.stats.eligible++;
          }
        }
        await closeDetail(detail);
        await sleep(100);
      } catch (error) {
        state.stats.failed++;
        state.lastError = error?.message || String(error);
        const detail = findPanel(DETAIL_PANEL);
        if (detail) try { await closeDetail(detail); } catch {}
      }
    }
    notify(`${cards.length}대 확인 · 누적 기준 통과 ${state.records.size}대`);
    return pageRecords;
  }

  async function start(options = {}) {
    if (state.running) return;
    const settings = { ...readSettings(), ...options };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    state.running = true;
    state.stopRequested = false;
    state.lastError = null;
    state.stats = { cycles: 0, cards: 0, opened: 0, eligible: 0, incomplete: 0, duplicates: 0, failed: 0 };
    notify("트럭 수집 시작");
    try {
      for (let cycle = 0; cycle < Math.max(1, Number(settings.cycles) || 1); cycle++) {
        if (state.stopRequested) break;
        await scanCurrent(settings);
        state.stats.cycles++;
        if (cycle + 1 >= Number(settings.cycles) || state.stopRequested) break;
        const main = findPanel(MAIN_PANEL);
        const refresh = main && refreshCandidate(main);
        if (!refresh) throw new Error("우측 상단 새로고침 버튼을 찾지 못했습니다.");
        notify(`새로고침 ${cycle + 1}/${settings.cycles - 1}`);
        invokeClick(refresh);
        await sleep(Math.max(500, Number(settings.refreshDelayMs) || 1200));
      }
      notify(state.stopRequested ? "사용자 중지" : "트럭 수집 완료");
    } catch (error) {
      state.lastError = error?.message || String(error);
      notify(`실패: ${state.lastError}`);
      throw error;
    } finally {
      state.running = false;
      notify(state.lastError ? `실패: ${state.lastError}` : "대기 중");
    }
  }

  function stop() {
    state.stopRequested = true;
    notify("현재 트럭 처리 후 중지합니다.");
  }

  function resetSeen() {
    state.seen.clear();
    state.records.clear();
    notify("중복 기록과 현재 결과를 초기화했습니다.");
  }

  function exportJson() {
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      count: state.records.size,
      trucks: [...state.records.values()].map(record => cleanExportValue(record))
    };
    downloadJson(payload);
    return payload;
  }

  function diagnose() {
    const main = findPanel(MAIN_PANEL);
    const detail = findPanel(DETAIL_PANEL);
    return {
      capturedAt: new Date().toISOString(),
      main: main ? {
        path: nodePath(main.node),
        component: componentName(main.component),
        cards: itemCandidates(main).map(row => ({ serverText: row.serverText, path: row.path, method: row.method })),
        refresh: refreshCandidate(main)?.hint || null,
        labels: visibleTexts(main.node).map(({ text, path }) => ({ text, path }))
      } : null,
      detail: detail ? detailRecord(detail) : null,
      state: { ...state, seen: state.seen.size, records: state.records.size }
    };
  }

  const subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const api = Object.freeze({ version: "1.0.0", start, stop, scanCurrent, diagnose, resetSeen, exportJson, subscribe, state: () => ({ ...state, seen: state.seen.size, records: state.records.size }) });
  globalThis[API_NAME] = api;
  return api;
}

export function mountTruckScannerTool(host, externalStatus) {
  const settings = readSettings();
  const card = document.createElement("section");
  card.className = "tw-all-embedded-tool tw-truck-tool";
  card.innerHTML = `
    <strong>화물차 전투력 수집</strong>
    <p>화물차 쟁탈전 메인 화면에서 각 트럭 상세를 확인하고 기준 전투력 이상을 중복 없이 브라우저에 모읍니다. 서버 전송 연결 전에는 JSON으로 검증할 수 있습니다.</p>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin-bottom:6px">
      <label style="color:#aaa;font-size:10px">최소 전투력<input data-field="minPower" type="number" min="0" step="100000" value="${Number(settings.minPower)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">새로고침 포함 회차<input data-field="cycles" type="number" min="1" max="200" value="${Number(settings.cycles)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">새로고침 대기(ms)<input data-field="refreshDelayMs" type="number" min="500" step="100" value="${Number(settings.refreshDelayMs)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">상세 로딩 대기(ms)<input data-field="detailDelayMs" type="number" min="0" step="50" value="${Number(settings.detailDelayMs)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:5px">
      <button data-action="start">수집 시작</button>
      <button data-action="stop" style="background:#8b2f2f">중지</button>
      <button data-action="export" style="background:#2563eb">JSON 저장</button>
      <button data-action="diagnose" style="background:#315c49">진단 복사</button>
      <button data-action="reset" style="grid-column:1 / -1;background:#444">중복 초기화</button>
    </div>
    <div class="tw-all-embedded-result" data-role="result">대기 중</div>`;
  host.replaceChildren(card);
  const result = card.querySelector('[data-role="result"]');
  const startButton = card.querySelector('[data-action="start"]');
  const update = snapshot => {
    const stats = snapshot.stats || {};
    result.textContent = `${snapshot.message || "대기 중"}\n회차 ${stats.cycles || 0} · 카드 ${stats.cards || 0} · 상세 ${stats.opened || 0} · 신규 ${stats.eligible || 0} · 편성누락 ${stats.incomplete || 0} · 중복 ${stats.duplicates || 0} · 실패 ${stats.failed || 0}`;
    startButton.disabled = !!snapshot.running;
    if (externalStatus) externalStatus.textContent = snapshot.message || "화물차 수집기 준비됨";
  };
  const api = globalThis[API_NAME] || installApi(update);
  api.subscribe?.(update);
  startButton.addEventListener("click", () => {
    const options = Object.fromEntries([...card.querySelectorAll("[data-field]")].map(input => [input.dataset.field, Number(input.value)]));
    api.start(options).catch(error => console.error("[TopWar Truck Scanner]", error));
  });
  card.querySelector('[data-action="stop"]').addEventListener("click", () => api.stop());
  card.querySelector('[data-action="export"]').addEventListener("click", () => api.exportJson());
  card.querySelector('[data-action="diagnose"]').addEventListener("click", async () => {
    const diagnostics = JSON.stringify(api.diagnose(), null, 2);
    try {
      await navigator.clipboard.writeText(diagnostics);
      result.textContent = "진단 정보를 클립보드에 복사했습니다.";
    } catch {
      console.info("[TopWar Truck Scanner diagnostics]", api.diagnose());
      result.textContent = "클립보드 복사 실패 · 콘솔에 진단 정보를 출력했습니다.";
    }
  });
  card.querySelector('[data-action="reset"]').addEventListener("click", () => api.resetSeen());
  update(api.state());
  return api;
}

