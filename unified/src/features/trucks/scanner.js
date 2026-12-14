import { checkTruckHeroes } from "./hero-filter.js";
import { enterTruckList, waitTruckCards } from "./navigation.js";
import { styleItemFinder, renderItemFinderStatus } from "./item-finder-ui.js";
import { TRUCK_ITEMS, TRUCK_ITEM_IDS, createShareHistory, validateItemShareSettings, matchTruckItems, dispatchTruckShare } from "./item-share.js";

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

export function truckUiRoots(scene) {
  if (!scene) return [];
  const canvas = scene.name === "UICanvas" ? scene : (scene.children || []).find(node => node.name === "UICanvas");
  const popLayer = canvas && (canvas.children || []).find(node => node.name === "PopLayer");
  // Start with the most recently added popup. Large world/cached trees must not
  // exhaust the search budget before a newly created truck detail is reached.
  return popLayer ? (popLayer.children || []).filter(active).slice().reverse() : [scene];
}

function walkVisible(root, limit = 30000) {
  const nodes = [];
  const stack = root ? [root] : [];
  const visited = new Set();
  while (stack.length && nodes.length < limit) {
    const node = stack.pop();
    if (!node || visited.has(node) || !active(node)) continue;
    visited.add(node);
    nodes.push(node);
    for (const child of node.children || []) stack.push(child);
  }
  return nodes;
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

export function findTruckPanel(scene, wantedName) {
  if (!scene) return null;
  const wanted = wantedName.toLowerCase();
  const nodes = truckUiRoots(scene).flatMap(root => walkVisible(root));
  // Component matches take priority over a partial match on an outer node's name.
  for (const node of nodes) {
    const component = components(node).find(item => {
      const name = componentName(item).toLowerCase();
      return name === wanted || name.endsWith(wanted);
    });
    if (component) return { node, component, matchedBy: "component" };
  }
  for (const node of nodes) {
    if (String(node.name || "").toLowerCase().includes(wanted)) {
      return {
        node,
        component: bestDataComponent(node, wantedName),
        matchedBy: "node"
      };
    }
  }
  if (wantedName === DETAIL_PANEL) {
    // The detail's report structure is known from the observed game hierarchy.
    // Recycled/reloaded popups may have a different controller name.
    for (const report of nodes.filter(node => node.name === "simpleReportNode")) {
      const names = new Set(walk(report, 1200).filter(active).map(node => node.name));
      if (!names.has("heroParent") || !names.has("armyParent")) continue;
      let current = report.parent;
      let fallback = null;
      for (let depth = 0; current && depth < 10; depth++, current = current.parent) {
        if (String(current.name || "").includes(MAIN_PANEL) || components(current).some(c => componentName(c).endsWith(MAIN_PANEL))) break;
        if (/^trucknode$/i.test(String(current.name || ""))) fallback = current;
        if (/truck.*(?:panel|popup|detail)/i.test(String(current.name || ""))) {
          return { node: current, component: bestDataComponent(current, "truck"), matchedBy: "report-structure" };
        }
        if (/^UIFrame|^PopLayer$/i.test(String(current.name || ""))) break;
      }
      if (fallback) return { node: fallback, component: bestDataComponent(fallback, "truck"), matchedBy: "report-structure" };
    }
  }
  return null;
}

function findPanel(wantedName) {
  return findTruckPanel(globalThis.cc?.director?.getScene?.(), wantedName);
}

export function truckDetailScope(detailNode) {
  let scope = detailNode;
  for (let depth = 0; scope?.parent && depth < 12; depth++) {
    const parent = scope.parent;
    if (/^(?:Home|UICanvas|PopLayer)$/i.test(String(parent.name || ""))) break;
    if (walk(parent, 2500).some(node => node !== detailNode && (
      String(node.name || "") === MAIN_PANEL || components(node).some(c => componentName(c).endsWith(MAIN_PANEL))
    ))) break;
    scope = parent;
    if (/^UIFrame/i.test(String(scope.name || ""))) break;
  }
  return scope;
}

export function isTruckDismissButton(nodeName, handlers) {
  const hint = `${nodeName} ${handlers}`;
  if (/refresh|intercept|rob|attack|battle|report|reward|detail/i.test(hint)) return false;
  return /(?:^|[_/\s])(?:btn)?(?:close|back|return|exit)(?:btn|button)?(?:$|[_/\s])|on(?:click)?(?:close|back|return|exit)|(?:close|back|return|exit)Click/i.test(hint);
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

export function extractTruckIdentity(raw) {
  const object = value => {
    if (typeof value === "string") { try { return JSON.parse(value); } catch { return null; } }
    return value && typeof value === "object" ? value : null;
  };
  const data = object(raw);
  const player = object(data?.playerInfo) || object(data?.ownerInfo);
  // Never use a generic id: it may identify a truck, hero or formation.
  const value = player?.uid ?? player?.playerUid ?? data?.ownerUid ?? data?.ownerId ?? data?.playerUid ?? data?.uid;
  if (typeof value === "number" && !Number.isSafeInteger(value)) return null;
  const uid = normalizeId(value);
  return /^[1-9]\d*$/.test(uid || "") ? uid : null;
}

function truckBranch(record) {
  const candidates = new Set();
  const heroGroups = {
    army: [151, 153, 165, 169, 170, 172, 173, 174, 228],
    navy: [224, 232, 234, 237, 238, 239, 240, 241],
    air: [332, 333, 334, 335, 336, 337, 338]
  };
  for (const hero of record.heroes || []) {
    for (const [branch, ids] of Object.entries(heroGroups)) {
      if (ids.includes(Number(hero.id ?? hero.heroId))) candidates.add(branch);
    }
  }
  for (const troop of record.troops || []) {
    const id = Number(troop.armyId);
    const standard = Math.trunc(id / 10000);
    const odin = Math.trunc(id / 1000);
    const branch = { 1: "army", 2: "navy", 3: "air" }[standard]
      || { 901: "army", 902: "army", 903: "navy", 904: "navy", 905: "air", 906: "air" }[odin];
    if (branch) candidates.add(branch);
  }
  return candidates.size === 1 ? [...candidates][0] : null;
}

export function buildTruckUploadPayload(records) {
  const players = new Map();
  let skipped = 0;
  for (const record of records) {
    const uid = extractTruckIdentity({ ownerUid: record.ownerId });
    const branch = truckBranch(record);
    const time = Date.parse(record.observedAt);
    if (!checkTruckHeroes(record.heroes).allowed || record.multipleFormations || !uid || !branch || !Number.isSafeInteger(record.power) || record.power <= 0
        || !Number.isFinite(time) || !record.heroes?.length || !record.troops?.length
        || record.troops.some(t => !normalizeId(t.armyId) || !Number.isSafeInteger(t.count) || t.count <= 0)) {
      skipped++;
      continue;
    }
    const armyById = {};
    const armyList = record.troops.map(t => {
      armyById[t.armyId] = (armyById[t.armyId] || 0) + t.count;
      return { pos: t.slot, armyId: Number(t.armyId), armyNum: t.count, hp: t.hp ?? null };
    });
    const totalArmy = armyList.reduce((sum, a) => sum + a.armyNum, 0);
    const formations = [{
      formationId: record.formationId ?? null, mechaId: record.mechaId ?? null,
      heroes: record.heroes.map(h => ({ ...h, id: h.id ?? h.heroId })),
      armyById, armyList, totalArmy
    }];
    const player = players.get(uid) || { uid, branches: { army: null, navy: null, air: null } };
    if (!player.branches[branch] || record.power > player.branches[branch].power
        || (record.power === player.branches[branch].power && time >= Date.parse(player.branches[branch].collectedAt))) {
      player.branches[branch] = { formations, totalArmy, power: record.power, collectedAt: record.observedAt, source: "truck", powerSource: record.powerSource || "truck-detail" };
    }
    if (!player.collectedAt || time >= Date.parse(player.collectedAt)) {
      player.collectedAt = record.observedAt;
      if (record.nickname) player.username = record.nickname;
      if (Number(record.ownerServerId) > 0) player.serverId = Number(record.ownerServerId);
    }
    players.set(uid, player);
  }
  return { payload: { version: 1, source: "truck-scanner", collectedAt: new Date().toISOString(), results: [...players.values()] }, skipped };
}

function truckUploadSettings() {
  const storageKey = "CROSS100_DATAHUB_SETTINGS_V1";
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch {}
  const scannerId = String(saved?.scannerId || "").trim() || prompt("조사기 ID", "cross-pvp-01")?.trim();
  const key = String(saved?.key || "").trim() || prompt("DataHub API 키", "")?.trim();
  if (!scannerId || !key) throw new Error("업로드용 조사기 ID와 API 키가 필요합니다.");
  const settings = { scannerId, key };
  localStorage.setItem(storageKey, JSON.stringify(settings));
  return settings;
}

export function createTruckUploadQueue(send) {
  const pending = new Map();
  const best = new Map();
  let flushing = false;
  return {
    size: () => pending.size,
    reset() { if (flushing) throw new Error("업로드 중에는 초기화할 수 없습니다."); pending.clear(); best.clear(); },
    add(record) {
      const player = buildTruckUploadPayload([record]).payload.results[0];
      if (!player) return false;
      const branch = Object.keys(player.branches).find(key => player.branches[key]);
      const key = `${player.uid}:${branch}`;
      const previous = best.get(key);
      if (previous && previous.power >= record.power) return false;
      best.set(key, { power: record.power });
      const existing = pending.get(player.uid);
      if (existing) player.branches = { ...existing.branches, [branch]: player.branches[branch] };
      pending.set(player.uid, player);
      return true;
    },
    async flush(force = false) {
      if (flushing) throw new Error("이미 업로드 중입니다.");
      flushing = true;
      try {
        while (pending.size >= 10 || (force && pending.size)) {
          const entries = [...pending.entries()].slice(0, 10);
          const payload = { version: 1, source: "truck-scanner", collectedAt: new Date().toISOString(), results: entries.map(([, player]) => player) };
          await send(payload);
          for (const [uid, player] of entries) if (pending.get(uid) === player) pending.delete(uid);
        }
      } finally { flushing = false; }
    }
  };
}

export function buildTruckKey(truck) {
  const truckId = normalizeId(truck?.truckId);
  const ownerId = normalizeId(truck?.ownerId);
  if (truckId) return `truck:${truckId}`;
  if (ownerId) return `owner:${ownerId}:${truck?.truckSlot ?? truck?.troopBranch ?? truck?.quality ?? ""}`;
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
  if (normalizedModelFormation && visibleFormation) {
    normalizedModelFormation.heroes.forEach((hero, index) => {
      const visible = visibleFormation.heroes[index];
      if (visible && (!visible.heroId || visible.heroId === hero.heroId)) hero.name ||= visible.name;
    });
  }
  // Do not search nested formation.power: it is not necessarily the displayed TP.
  const rawPower = rawConfig?.fightPower ?? rawConfig?.combatPower ?? rawConfig?.totalPower ?? rawConfig?.power;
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
    ownerId: extractTruckIdentity(rawConfig),
    multipleFormations: modelFormations.length > 1,
    formationId: modelFormations[0]?.formationId ?? null,
    mechaId: modelFormations[0]?.mechaId ?? null,
    observedAt: new Date().toISOString(),
    ownerServerId: Number(String(serverText || "").match(/\d+/)?.[0]) || null,
    nickname: nickname || null,
    power: visiblePower?.value ?? modelPower ?? null,
    powerSource: visiblePower ? "truck-visible" : "truck-model",
    powerText: visiblePower?.text || null,
    heroes: formation?.heroes || [],
    troops: formation?.troops || [],
    totalArmy: Number(formation?.totalArmy || 0)
  };
  record.troopBranch = truckBranch(record);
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

export async function closeTruckDetailWithVerification(detail, { getDetail, candidates, wait = sleep, timeoutMs = 4000, now = Date.now }) {
  if (!getDetail()) return;
  let attempted = false;
  for (const close of candidates) {
    const visible = getDetail();
    if (!visible) return;
    if (visible.node !== detail.node) throw new Error("다른 트럭 상세창이 열렸습니다. 자동 닫기를 중단합니다.");
    attempted = true;
    try { close(); } catch { continue; }
    const started = now();
    while (now() - started < timeoutMs) {
      if (!getDetail()) return;
      await wait(80);
    }
  }
  throw new Error(attempted ? "트럭 상세창 닫기 실패: 상세창이 남아 있어 다음 카드·새로고침을 중단합니다." : "트럭 상세창 닫기 메서드를 찾지 못했습니다.");
}

async function closeDetail(detail) {
  const candidates = [];
  const scope = truckDetailScope(detail.node);
  // Prefer the detail controller; parent frames may belong to the main screen.
  for (const method of ["close", "onClose", "onClickClose", "closePanel"]) {
    if (typeof detail?.component?.[method] === "function") candidates.push(() => detail.component[method]());
  }
  for (const node of walk(scope, 2500)) {
    if (!active(node)) continue;
    let button;
    try { button = globalThis.cc?.Button && node.getComponent?.(globalThis.cc.Button); } catch {}
    if (!button) continue;
    const handlers = (button.clickEvents || []).map(event => event.handler || "").join(" ");
    if (isTruckDismissButton(node.name || "", handlers)) {
      candidates.push(() => invokeClick({ node, button }));
    }
  }
  const main = findPanel(MAIN_PANEL);
  let current = detail?.node;
  for (let depth = 0; current && depth < 12; depth++, current = current.parent) {
    if (components(current).some(component => componentName(component).endsWith(MAIN_PANEL))) break;
    if (main && walk(current, 1200).includes(main.node)) break;
    for (const component of components(current)) {
      if (componentName(component).endsWith("DialogFrameComponent") && typeof component.close === "function") candidates.push(() => component.close());
    }
    if (current === scope) break;
  }
  await closeTruckDetailWithVerification(detail, { getDetail: () => findPanel(DETAIL_PANEL), candidates });
}

async function readyTruckMain() {
  const detail = findPanel(DETAIL_PANEL);
  if (detail) await closeDetail(detail);
  const main = await waitPanel(MAIN_PANEL, true, 6000);
  if (!main || findPanel(DETAIL_PANEL)) throw new Error("트럭 상세창 종료 후 메인 화면이 복구되지 않았습니다.");
  return main;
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

function sceneDiagnostics() {
  const scene = globalThis.cc?.director?.getScene?.();
  const roots = truckUiRoots(scene);
  const rows = [];
  const nodes = roots.flatMap(root => walkVisible(root));
  for (const node of nodes) {
    const path = nodePath(node);
    if (!/truck|PopLayer|UIFrame/i.test(path)) continue;
    const types = components(node).map(componentName);
    let button;
    try { button = globalThis.cc?.Button && node.getComponent?.(globalThis.cc.Button); } catch {}
    const handlers = (button?.clickEvents || []).map(event => ({ handler: event.handler || "", component: event.component || "" }));
    const interesting = /truck.*(?:panel|popup)|UIFrame|CONTENT|HEADER|simpleReportNode|heroParent|armyParent/i.test(node.name || "")
      || types.some(type => /truck|DialogFrame/.test(type)) || button;
    if (!interesting) continue;
    rows.push({ path, components: types, button: button ? { interactable: button.interactable, handlers } : null });
    if (rows.length >= 180) break;
  }
  return { capturedAt: new Date().toISOString(), roots: roots.map(root => nodePath(root)), examined: nodes.length, nodes: rows };
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}

function readSettings(mode = "power") {
  const key = mode === "items" ? "TOPWAR_TRUCK_ITEM_FINDER_SETTINGS_V1" : SETTINGS_KEY;
  return { shareChannel: "길드", minPower: 5_000_000, cycles: 10, refreshDelayMs: 1200, detailDelayMs: 400, ...readJson(key, {}), ...TRUCK_ITEM_IDS, mode };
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
  const attemptedShares = createShareHistory(globalThis.localStorage);
  let lastDispatchAt = 0;
  const listeners = new Set([onUpdate]);
  const state = {
    running: false,
    stopRequested: false,
    seen: new Set(),
    records: new Map(),
    stats: { cycles: 0, cards: 0, opened: 0, eligible: 0, incomplete: 0, excluded: 0, unidentified: 0, uploaded: 0, duplicates: 0, failed: 0 },
    lastError: null
  };
  const notify = message => {
    state.message = message;
    const snapshot = { ...state, pending: uploadQueue.size(), message };
    for (const listener of listeners) listener(snapshot);
  };
  let uploadSettings = null;
  const uploadQueue = createTruckUploadQueue(async payload => {
    uploadSettings ||= truckUploadSettings();
    notify(`${payload.results.length}명 서버 업로드 중`);
    const response = await fetch("https://datahub.progamer.info/api/v1/trucks/players", {
      method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${uploadSettings.key}`, "X-Scanner-Id": uploadSettings.scannerId, "X-Request-Id": crypto.randomUUID() },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(30000)
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true || result.dataset !== "cross-pvp-top100") throw new Error(result.error || result.message || `업로드 실패 (${response.status})`);
    state.stats.uploaded += payload.results.length;
    notify(`서버 접수 ${payload.results.length}명 · GitHub 게시 대기`);
  });

  async function scanCurrent(options = {}) {
    const settings = { ...readSettings(options.mode), ...options };
    const main = await readyTruckMain();
    const cards = itemCandidates(main);
    if (!cards.length) throw new Error("현재 화면에서 트럭 카드를 찾지 못했습니다. 진단 정보를 확인해주세요.");
    state.stats.cards += cards.length;
    const pageRecords = [];
    for (let index = 0; index < cards.length; index++) {
      if (state.stopRequested) break;
      notify(`트럭 상세 확인 ${index + 1}/${cards.length}`);
      try {
        const currentMain = await readyTruckMain();
        const currentCard = itemCandidates(currentMain)[index];
        if (!currentCard) throw new Error("트럭 카드가 갱신되어 다음 회차에서 다시 확인합니다.");
        invokeClick(currentCard);
        const detail = await waitPanel(DETAIL_PANEL, true, 3500);
        if (!detail) throw new Error(`${currentCard.serverText}: 상세 패널 열기 시간 초과`);
        state.stats.opened++;
        await waitForDetailStable(detail, settings.detailDelayMs);
        if (settings.mode === "items") {
          const controller = components(detail.node).find(c => c._truckInfo && typeof c.onBtnClickShare === "function");
          const match = matchTruckItems(controller?._truckInfo?.lootRewardResult, settings);
          if (match.matched) {
            state.stats.itemMatches = (state.stats.itemMatches || 0) + 1;
            notify(`아이템 조건 일치 · ${settings.shareChannel} 공유 준비`);
            while (!state.stopRequested && Date.now() - lastDispatchAt < 5000) await sleep(100);
            const shared = await dispatchTruckShare({ controller, channel: settings.shareChannel,
              chat: globalThis.TOPWAR, attempted: attemptedShares, stopped: () => state.stopRequested,
              isEligible: () => matchTruckItems(controller?._truckInfo?.lootRewardResult, settings).matched,
              wait: sleep, onDispatch: () => { lastDispatchAt = Date.now(); } });
            if (shared.dispatched) state.stats.shared = (state.stats.shared || 0) + 1;
            if (shared.duplicate) state.stats.shareDuplicates = (state.stats.shareDuplicates || 0) + 1;
          }
          await closeDetail(detail);
          continue;
        }
        const record = detailRecord(detail, currentCard);
        pageRecords.push(record);
        const heroCheck = checkTruckHeroes(record.heroes);
        const hasFormation = record.heroes.length > 0 && record.troops.length > 0;
        if (!heroCheck.allowed) {
          if (heroCheck.reason === "excluded") state.stats.excluded++;
          else state.stats.unidentified++;
        } else if (Number.isFinite(record.power) && record.power >= Number(settings.minPower || 0) && !hasFormation) {
          state.stats.incomplete++;
        } else if (Number.isFinite(record.power) && record.power >= Number(settings.minPower || 0)) {
          const previous = state.records.get(record.key);
          if (previous && previous.power >= record.power) state.stats.duplicates++;
          else {
            state.seen.add(record.key);
            state.records.set(record.key, record);
            state.stats.eligible++;
            uploadQueue.add(record);
          }
        }
        notify(`트럭 상세창 닫기 확인 ${index + 1}/${cards.length}`);
        await closeDetail(detail);
        await sleep(100);
      } catch (error) {
        state.stats.failed++;
        state.lastError = error?.message || String(error);
        // Do not resume scanning with an uncertain share dialog still open.
        if (settings.mode === "items") throw error;
        const detail = findPanel(DETAIL_PANEL);
        if (detail) await closeDetail(detail);
        // An unrecognized open popup must not be followed by more truck clicks.
        if (/상세 패널 열기 시간 초과/.test(state.lastError)) {
          state.lastFailure = sceneDiagnostics();
          throw error;
        }
      }
      // Upload errors stop the run and preserve the pending batch for retry.
      await uploadQueue.flush();
    }
    notify(settings.mode === "items" ? `${cards.length}대 확인 · 공유 요청 ${state.stats.shared || 0}건` : `${cards.length}대 확인 · 누적 기준 통과 ${state.records.size}대`);
    return pageRecords;
  }

  async function start(options = {}) {
    if (state.running) return;
    const settings = { ...readSettings(options.mode), ...options };
    if (settings.mode === "items") validateItemShareSettings(settings);
    localStorage.setItem(settings.mode === "items" ? "TOPWAR_TRUCK_ITEM_FINDER_SETTINGS_V1" : SETTINGS_KEY, JSON.stringify(settings));
    if (settings.mode !== "items") uploadSettings = truckUploadSettings();
    state.running = true;
    state.stopRequested = false;
    state.lastError = null;
    state.stats = { cycles: 0, cards: 0, opened: 0, eligible: 0, incomplete: 0, excluded: 0, unidentified: 0, uploaded: 0, duplicates: 0, failed: 0 };
    notify("트럭 수집 시작");
    try {
      // Reuse the game's daily-task entry and truck controller for both tools.
      const existingDetail = findPanel(DETAIL_PANEL);
      if (existingDetail) await closeDetail(existingDetail);
      await enterTruckList({ stopped: () => state.stopRequested, status: notify });
      const cardsReady = await waitTruckCards({ read: () => { const main = findPanel(MAIN_PANEL); return main && itemCandidates(main).length > 0; }, stopped: () => state.stopRequested, status: notify });
      if (!cardsReady) return;
      if (settings.mode !== "items") await uploadQueue.flush();
      const cycleLimit = settings.mode === "items" ? Infinity : Math.max(1, Number(settings.cycles) || 1);
      for (let cycle = 0; cycle < cycleLimit; cycle++) {
        if (state.stopRequested) break;
        await scanCurrent(settings);
        state.stats.cycles++;
        if (cycle + 1 >= cycleLimit || state.stopRequested) break;
        notify("상세창 종료·메인 화면 복구 확인 중");
        const main = await readyTruckMain();
        if (state.stopRequested) break;
        const refresh = main && refreshCandidate(main);
        if (!refresh) throw new Error("우측 상단 새로고침 버튼을 찾지 못했습니다.");
        notify(settings.mode === "items" ? `새로고침 ${cycle + 1} · 중지할 때까지 계속 검색` : `새로고침 ${cycle + 1}/${cycleLimit - 1}`);
        invokeClick(refresh);
        const refreshWaitUntil = Date.now() + Math.max(500, Number(settings.refreshDelayMs) || 1200);
        while (!state.stopRequested && Date.now() < refreshWaitUntil) await sleep(Math.min(100, refreshWaitUntil - Date.now()));
        if (state.stopRequested) break;
        await readyTruckMain();
      }
      if (settings.mode !== "items") await uploadQueue.flush(true);
      notify(settings.mode === "items" ? (state.stopRequested ? "아이템 검색 중지" : "아이템 검색 완료 · 공유 요청 결과는 채팅에서 확인") : state.stopRequested ? "사용자 중지 · 남은 기록 업로드 완료" : "트럭 수집·업로드 완료");
    } catch (error) {
      state.lastError = error?.message || String(error);
      state.lastFailure = sceneDiagnostics();
      notify(`실패: ${state.lastError}`);
      throw error;
    } finally {
      if (settings.mode !== "items" && !state.lastError && uploadQueue.size()) {
        try { await uploadQueue.flush(true); }
        catch (error) { state.lastError = error.message; }
      }
      state.running = false;
      notify(state.lastError ? `실패: ${state.lastError}` : state.message || "대기 중");
    }
  }

  function stop() {
    state.stopRequested = true;
    notify("현재 트럭 처리 후 중지합니다.");
  }

  function resetSeen() {
    if (state.running || uploading) throw new Error("수집 또는 업로드가 끝난 뒤 초기화하세요.");
    if (uploadQueue.size()) throw new Error("미전송 기록이 있습니다. 서버 업로드 후 초기화하세요.");
    uploadQueue.reset();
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

  let uploading = false;
  async function upload() {
    if (uploading || state.running) throw new Error("수집 또는 업로드가 끝난 뒤 다시 시도하세요.");
    if (!uploadQueue.size()) { notify("업로드 대기 기록이 없습니다."); return; }
    uploadSettings = truckUploadSettings();
    uploading = true;
    try {
      await uploadQueue.flush(true);
      notify("대기 기록 업로드 완료 · GitHub 게시 대기");
    } finally { uploading = false; }
  }

  function diagnose() {
    const main = findPanel(MAIN_PANEL);
    const detail = findPanel(DETAIL_PANEL);
    return {
      version: "1.2.3",
      capturedAt: new Date().toISOString(),
      scene: sceneDiagnostics(),
      lastFailure: state.lastFailure || null,
      detailPanel: detail ? { path: nodePath(detail.node), matchedBy: detail.matchedBy, scope: nodePath(truckDetailScope(detail.node)), component: componentName(detail.component) } : null,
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
  const api = Object.freeze({ version: "1.2.3", start, stop, scanCurrent, diagnose, resetSeen, exportJson, upload, subscribe, state: () => ({ ...state, pending: uploadQueue.size(), seen: state.seen.size, records: state.records.size }) });
  globalThis[API_NAME] = api;
  return api;
}

export function mountTruckItemFinderTool(host, externalStatus) {
  return mountTruckScannerTool(host, externalStatus, "items");
}

export function mountTruckScannerTool(host, externalStatus, mode = "power") {
  const itemsMode = mode === "items";
  const settingsKey = itemsMode ? "TOPWAR_TRUCK_ITEM_FINDER_SETTINGS_V1" : SETTINGS_KEY;
  const settings = readSettings(mode);
  const card = document.createElement("section");
  card.className = "tw-all-embedded-tool tw-truck-tool";
  card.innerHTML = `
    <strong>${itemsMode ? "트럭 아이템 찾기·공유" : "화물차 전투력 수집"}</strong>
    ${itemsMode ? `<fieldset><legend>공유할 아이템</legend>${TRUCK_ITEMS.map(item => `<label style="display:block"><input type="checkbox" data-item-id="${item.id}"> ${item.name}</label>`).join("")}</fieldset>` : "<p>제외 영웅이 포함된 부대는 건너뜁니다. 같은 유저·병종의 최고 전투력을 남기고, 10명마다 자동 업로드합니다. 종료·중지 시 남은 인원도 전송합니다.</p>"}
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin-bottom:6px">
      ${itemsMode ? '<label>공유 채널<select data-field="shareChannel"><option value="길드">길드</option><option value="월드">월드</option></select></label>' : ''}
      <label style="color:#aaa;font-size:10px">최소 전투력<input data-field="minPower" type="number" min="0" step="100000" value="${Number(settings.minPower)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">새로고침 포함 회차<input data-field="cycles" type="number" min="1" max="200" value="${Number(settings.cycles)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">새로고침 대기(ms)<input data-field="refreshDelayMs" type="number" min="500" step="100" value="${Number(settings.refreshDelayMs)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
      <label style="color:#aaa;font-size:10px">상세 로딩 대기(ms)<input data-field="detailDelayMs" type="number" min="0" step="50" value="${Number(settings.detailDelayMs)}" style="width:100%;height:28px;margin-top:2px;background:#222;color:#eee;border:1px solid #555;border-radius:5px;padding:0 5px"></label>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:5px">
      <button data-action="start">수집 시작</button>
      <button data-action="stop" style="background:#8b2f2f" hidden>중지</button>
      <button data-action="export" style="background:#2563eb">JSON 저장</button>
      <button data-action="upload" style="background:#2563eb">서버 업로드</button>
      <button data-action="diagnose" style="background:#315c49">진단 복사</button>
      <button data-action="reset" style="grid-column:1 / -1;background:#444">중복 초기화</button>
    </div>
    <div class="tw-all-embedded-result" data-role="result">대기 중</div>`;
  host.replaceChildren(card);
  if (itemsMode) {
    card.querySelector('[data-field="shareChannel"]').value = settings.shareChannel;
    card.querySelector('[data-field="minPower"]').closest("label").remove();
    card.querySelector('[data-field="cycles"]').closest("label").remove();
    for (const field of card.querySelectorAll("[data-item-id]"))
      field.checked = (settings.selectedItemIds || TRUCK_ITEMS.map(item => item.id)).includes(Number(field.dataset.itemId));
    for (const action of ["export", "upload", "reset", "diagnose"])
      card.querySelector(`[data-action="${action}"]`).hidden = true;
  }
  const explanation = document.createElement("p");
  explanation.textContent = "체크한 아이템의 남은 수량만 판별합니다. 고급 촉매제는 1개 이상, 나머지 선택한 아이템은 합계 2개 이상이면 공유합니다. 같은 아이템 2개도 포함하며 이미 뺏긴 수량은 제외합니다. 공유한 트럭은 채널 변경·재시작·새로고침 후에도 다시 보내지 않습니다. 기록은 이 브라우저에 저장되며, 전송 결과가 불확실한 경우에도 재전송하지 않습니다. 공유 간격은 최소 5초입니다.";
  if (itemsMode) {
    explanation.textContent = "중지를 누를 때까지 목록 확인과 새로고침을 계속 반복합니다. " + explanation.textContent;
    card.querySelector("strong").after(explanation);
    styleItemFinder(card, explanation);
  }
  const result = card.querySelector('[data-role="result"]');
  const startButton = card.querySelector('[data-action="start"]');
  const update = snapshot => {
    const stats = snapshot.stats || {};
    result.textContent = `${snapshot.message || "대기 중"}\n회차 ${stats.cycles || 0} · 상세 ${stats.opened || 0} · 수집 ${stats.eligible || 0} · 제외영웅 ${stats.excluded || 0} · 영웅미확인 ${stats.unidentified || 0} · 전송 ${stats.uploaded || 0} · 대기 ${snapshot.pending || 0}명 · 실패 ${stats.failed || 0}`;
    if (itemsMode) renderItemFinderStatus(card, result, snapshot);
    startButton.textContent = snapshot.running ? "중지" : itemsMode ? "검색·공유 시작" : "조사 시작";
    startButton.style.background = snapshot.running ? "#8b2f2f" : "";
    for (const field of card.querySelectorAll("[data-field], [data-item-id]")) field.disabled = !!snapshot.running;
    if (externalStatus) externalStatus.textContent = snapshot.message || "화물차 수집기 준비됨";
  };
  const api = globalThis[API_NAME] || installApi(update);
  api.subscribe?.(update);
  startButton.addEventListener("click", () => {
    if (api.state().running) { api.stop(); return; }
    const options = Object.fromEntries([...card.querySelectorAll("[data-field]")].map(input => [input.dataset.field, input.tagName === "SELECT" ? input.value : Number(input.value)]));
    options.mode = mode;
    if (itemsMode) options.selectedItemIds = [...card.querySelectorAll("[data-item-id]:checked")].map(input => Number(input.dataset.itemId));
    localStorage.setItem(settingsKey, JSON.stringify(options));
    api.start(options).catch(error => { result.textContent = error.message; console.error("[TopWar Truck Scanner]", error); });
  });
  card.querySelector('[data-action="stop"]').addEventListener("click", () => api.stop());
  card.querySelector('[data-action="export"]').addEventListener("click", () => api.exportJson());
  card.querySelector('[data-action="upload"]').addEventListener("click", async event => {
    event.target.disabled = true;
    try { await api.upload(); }
    catch (error) { result.textContent = error.message; }
    finally { event.target.disabled = false; }
  });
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
  card.querySelector('[data-action="reset"]').addEventListener("click", () => {
    try { api.resetSeen(); } catch (error) { result.textContent = error.message; }
  });
  update(api.state());
  return api;
}

