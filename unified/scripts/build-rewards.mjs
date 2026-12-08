import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const scanner = await readFile(new URL("../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js", root), "utf8");
// Normalize line endings before locating the boundary.
const normalized = scanner.replace(/\r\n/g, "\n");
const boundary = normalized.indexOf("/* ============================================================================\n * TopWar navigation/recovery bridge");
if (boundary < 0) throw new Error("Navigation boundary missing");
const navigation = normalized.slice(normalized.indexOf("(() => {"), boundary);
const result = await build({ entryPoints: [fileURLToPath(new URL("src/features/rewards/window.js", root))], bundle: true, format: "iife", target: "es2022", charset: "utf8", write: false });
const metadata = `// ==UserScript==
// @name         TopWar Rewards
// @namespace    topwar-rewards-only
// @version      1.0.0
// @description  도시 보상 목록과 이동, 자동 갱신
// @match        https://*.topwargame.com/*
// @match        https://*.topwarapp.com/*
// @run-at       document-end
// @grant        none
// ==/UserScript==`;
await writeFile(new URL("dist/topwar-rewards.user.js", root), `${metadata}\nif (!window.TOPWAR_NAV) {\n${navigation}\n}\n${result.outputFiles[0].text}`);
console.log("Built dist/topwar-rewards.user.js");
