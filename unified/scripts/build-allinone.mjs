import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";
import { connectEarlySocket } from "./remote-runtime.mjs";

const unifiedRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(unifiedRoot, "..");
const dist = path.join(unifiedRoot, "dist");

const metadata = `// ==UserScript==
// @name         TopWar All-in-One UI
// @namespace    https://github.com/hiphop5782/topwar-inline-script
// @version      0.3.79
// @description  Existing TopWar tools connected through one component-based UI
// @match        https://h5.topwargame.com/*
// @match        https://h5v2.topwargame.com/*
// @match        https://*.topwargame.com/*
// @match        https://*.topwarapp.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==`;

function stripMetadata(source) {
  return source.replace(/^\s*\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, "");
}

const scannerPath = path.join(repoRoot, "tampermonkey", "worldmap-scanner", "worldmap-scanner-latest.js");
const rewardMarker = "/* TOPWAR_STANDALONE_REWARDS_GENERATED */";
const scannerSource = (await readFile(scannerPath, "utf8")).split(rewardMarker)[0].trimEnd();
const pointHook = 'if (packet?.c === 901 && Array.isArray(detail?.pointList)) {';
if (!scannerSource.includes(pointHook)) throw Error('Missing 901 point hook');
const coreSource = stripMetadata(scannerSource).replace(pointHook,
  pointHook + '\n      window.TOPWAR_FACILITY_901?.capture(detail);');
const standaloneRewards = await build({
  entryPoints: [path.join(unifiedRoot, "src/features/rewards/standalone.js")],
  bundle: true, platform: "browser", format: "iife", target: ["es2022"],
  charset: "utf8", legalComments: "none", write: false
});
await writeFile(scannerPath, `${scannerSource}\n\n${rewardMarker}\n${standaloneRewards.outputFiles[0].text}`, "utf8");

const modules = [
  ["titanCanyonRegister", "titan-canyon/titan-canyon-standalone.js"],
  ["characterTools", "information/auto-scraping-with-ui.js"],
  ["crossPvp", "warzone/research-latest.js"],
  ["train", "train-scraper/train-scraper-latest.js"],
  ["kartz", "kartz/kartz-recorder.js"],
  ["htChip", "ht-chip-collector/ht-chil-collector-latest.js"],
  ["appearanceImages", "information/appearance-images.js"],
  ["heroImages", "hero/image-scraper.js"],
  ["energyDefense", "ssc2/energy-defense.js"],
  ["mammothDefense", "ssc2/mammoth-live-garrison.js"],
  ["mammothScore", "ssc2/mammoth-cumulative-score.js"],
  ["trainMembers", "ssc2/train-members.js"],
  ["sealRanks", "ssc2/seal-rank-reader.js"],
  ["wlbRanks", "ssc2/wlb-rank-inspector.js"],
  ["neutralCityRanks", "ssc2/neutral-city-rank-reader.js"],
  ["meritHistory", "cq26-merit-history-exporter/cq26-merit-history-exporter.js"],
  ["guildAudit", "el-contribution-checker/el-contribution-checker-ui.min.js"]
];

const installerEntries = [];
for (const [id, relativePath] of modules) {
  let source = stripMetadata(await readFile(path.join(repoRoot, relativePath), "utf8"));
  if (id === "characterTools") {
    source = `${await readFile(path.join(repoRoot, "information/march-energy.js"), "utf8")}\n${source}`;
    source = `${await readFile(path.join(repoRoot, "information/result-export.js"), "utf8")}\n${source}`;
    source = `${await readFile(path.join(repoRoot, "information/character-file.js"), "utf8")}\n${source}`;
    source = `${await readFile(path.join(repoRoot, "information/startup-popup-cleanup.js"), "utf8")}\n${source}`;
    const ht = await readFile(path.join(repoRoot, "information/ht-chip-collection.js"), "utf8");
    const htMap = JSON.parse(await readFile(path.join(repoRoot, "information/ht-chip-option-map.json"), "utf8"));
    const htRun = '  return collect(window.TOPWAR_HT_CHIP_OPTIONS||{});';
    if (!ht.includes(htRun)) throw new Error('HT library auto-run boundary missing');
    source = `window.TOPWAR_HT_CHIP_METADATA=${JSON.stringify(htMap)};\n${ht.replace(htRun, '  return window.TOPWAR_HT_CHIP_COLLECTION;')}\n${source}`;
    const presetLibrary = await readFile(path.join(repoRoot, "information/march-preset-survey.js"), "utf8");
    const liveLibrary = await readFile(path.join(repoRoot, "information/march-live-test.js"), "utf8");
    const troopLibrary = await readFile(path.join(repoRoot, "information/troop-spec-collection.js"), "utf8");
    const presetAutoRun = '    return surveyMarchPresets(window.TOPWAR_PRESET_SURVEY_OPTIONS || {});';
    const liveAutoRun = '    return runMarchLiveTest(window.TOPWAR_MARCH_LIVE_OPTIONS || {});';
    if (!presetLibrary.includes(presetAutoRun) || !liveLibrary.includes(liveAutoRun)) throw new Error('March library auto-run boundary missing');
    source = `${presetLibrary.replace(presetAutoRun, '    return window.TOPWAR_MARCH_PRESET_SURVEY;')}\n${liveLibrary.replace(liveAutoRun, '    return window.TOPWAR_MARCH_LIVE_RUN;')}\n${troopLibrary}\n${source}`;
    const formations = await readFile(path.join(repoRoot, "information/formation-collection.js"), "utf8");
    const talentMap = JSON.parse(await readFile(path.join(repoRoot, "information/formation-talent-node-map.json"), "utf8"));
    source = `window.TOPWAR_FORMATION_TALENT_MAP = ${JSON.stringify(talentMap)};\n${formations}\n${source}`;
    const arsenal = await readFile(path.join(repoRoot, "information/arsenal-test.js"), "utf8");
    source = `${arsenal}\n${source}`;
    const beasts = await readFile(path.join(repoRoot, "information/beast-collection.js"), "utf8");
    const beastMetadata = JSON.parse(await readFile(path.join(repoRoot, "information/beast-option-metadata.json"), "utf8"));
    const fieldReader = (await readFile(path.join(repoRoot, "information/beast-field-collector.js"), "utf8"))
      .replace(/^\s*\/\*[\s\S]*?\*\//, "").trim().replace(/;$/, "");
    source = `window.TOPWAR_BEAST_METADATA = ${JSON.stringify(beastMetadata)};\n${beasts}\nwindow.TOPWAR_BEAST_COLLECTION.captureFields = function() { return (${fieldReader}); };\n${source}`;
  }
  const args = id === "titanCanyonRegister" ? "canyonToolHost" : "";
  installerEntries.push(`${JSON.stringify(id)}: function install_${id}(${args}) {\n${source}\n}`);
}

const installerRegistry = `
;(() => {
  "use strict";
  const installers = {${installerEntries.join(",\n")}};
  Object.defineProperty(window, "__TOPWAR_ALLINONE_INSTALLERS__", {
    value: Object.freeze(installers), configurable: true
  });
})();`;

const uiBuild = await build({
  entryPoints: [path.join(unifiedRoot, "src", "integration-ui", "main.js")],
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["es2022"],
  charset: "utf8",
  legalComments: "none",
  minify: false,
  write: false
});

await mkdir(dist, { recursive: true });
const earlySocket = await readFile(path.join(unifiedRoot, "src/loader/early-socket.js"), "utf8");
// Both entry points share the bridge and the same one-time runtime guard.
const runtime = [
  "/* TOPWAR_REMOTE_RUNTIME_V1 */",
  "if (!window.__TOPWAR_ALLINONE_STARTED__) {",
  "if (window.__TOPWAR_UNIFIED_SCANNER_V23_AUTO_SHARE__) throw new Error('기존 조사기 중복 실행 · Tampermonkey에서 All-in-One UI를 끄고 Loader만 켠 뒤 새로고침하세요');",
  "window.__TOPWAR_ALLINONE_STARTED__ = true;",
  connectEarlySocket(coreSource),
  installerRegistry,
  uiBuild.outputFiles[0].text,
  "}",
  "if (!window.TOPWAR) throw new Error('TopWar 본체 초기화 실패');",
  "if (!window.__TOPWAR_EARLY_SOCKET_V1__?.getState().attached) throw new Error('초기 소켓 연결 실패 · 중복 설치 확인 후 새로고침하세요');",
  "window.__TOPWAR_REMOTE_RUNTIME_READY_V1__ = true;"
].join("\n");
const output = [metadata,earlySocket,runtime].join("\n");
await writeFile(path.join(dist, "topwar-allinone.user.js"), output, "utf8");
console.log("Built dist/topwar-allinone.user.js ("+output.length+" chars)");
const refIndex = process.argv.indexOf("--ref");
const ref = refIndex >= 0 ? process.argv[refIndex + 1] : "codex/cq26-merit-exporter";
if (!ref || ref.startsWith("--")) throw new Error("--ref 다음에 GitHub 브랜치 또는 커밋을 지정하세요.");
const runtimeUrl = `https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/${ref.split('/').map(encodeURIComponent).join('/')}/unified/dist/topwar-runtime.js`;
const remoteLoader = (await readFile(path.join(unifiedRoot, "src/loader/remote-loader.js"), "utf8"))
  .replace("__TOPWAR_RUNTIME_URL__", JSON.stringify(runtimeUrl));
const loaderMetadata = metadata.replace("TopWar All-in-One UI", "TopWar All-in-One Loader")
  .replace("// @version      0.3.79", "// @version      0.4.18")
  .replace("Existing TopWar tools connected through one component-based UI", "Early WebSocket hook with automatically loaded GitHub runtime");
await writeFile(path.join(dist, "topwar-runtime.js"), runtime, "utf8");
await writeFile(path.join(dist, "topwar-loader.user.js"), [loaderMetadata, earlySocket, remoteLoader].join("\n"), "utf8");
console.log(`Built dist/topwar-loader.user.js + topwar-runtime.js (remote: ${runtimeUrl})`);
console.log("[TopWar All-in-One 설치](" + new URL("topwar-loader.user.js", runtimeUrl).href + ")");
