// ==UserScript==
// @name         TopWar All-in-One Loader
// @namespace    https://github.com/hiphop5782/topwar-inline-script
// @version      0.4.16
// @description  Early WebSocket hook with automatically loaded GitHub runtime
// @match        https://h5.topwargame.com/*
// @match        https://h5v2.topwargame.com/*
// @match        https://*.topwargame.com/*
// @match        https://*.topwarapp.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
// document-start: 원격 본체가 준비될 때까지 소켓과 초기 패킷을 보관한다.
(() => {
  "use strict";
  const key = "__TOPWAR_EARLY_SOCKET_V1__";
  if (window[key]) return;
  const NativeSocket = window.WebSocket;
  if (!NativeSocket?.prototype?.send) throw new Error("WebSocket을 사용할 수 없습니다.");
  const nativeSend = NativeSocket.prototype.send;
  const seen = new WeakSet();
  const sockets = new Set();
  const listeners = new Map();
  const queue = [];
  let bytes = 0, dropped = 0, consumer = null;
  const size = data => typeof data === "string" ? data.length * 2 : Number(data?.byteLength ?? data?.size ?? 0);
  const remember = record => {
    const length = size(record.data);
    if (length > 8 * 1024 * 1024) { dropped++; return; }
    while (queue.length && (queue.length >= 512 || bytes + length > 8 * 1024 * 1024)) {
      bytes -= queue.shift().length;
      dropped++;
    }
    // send 직후 게임이 버퍼를 재사용해도 초기 패킷이 변하지 않게 복사한다.
    if (record.data instanceof ArrayBuffer) record.data = record.data.slice(0);
    else if (ArrayBuffer.isView(record.data)) {
      record.data = new Uint8Array(record.data.buffer, record.data.byteOffset, record.data.byteLength).slice().buffer;
    }
    queue.push({ ...record, length });
    bytes += length;
  };
  const attach = socket => {
    if (seen.has(socket)) return;
    seen.add(socket);
    if (consumer) { consumer.onSocket(socket); return; }
    sockets.add(socket);
    const listener = event => remember({ kind: "message", socket, data: event.data });
    socket.addEventListener("message", listener);
    listeners.set(socket, listener);
  };
  NativeSocket.prototype.send = function(data) {
    attach(this);
    if (consumer) consumer.onSend(this, data);
    else remember({ kind: "send", socket: this, data });
    return nativeSend.call(this, data);
  };
  // 원본 상수/정적 속성과 서브클래스 동작을 보존한다.
  window.WebSocket = new Proxy(NativeSocket, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget);
      attach(socket);
      return socket;
    }
  });
  window[key] = Object.freeze({
    adopt(next) {
      if (consumer) throw new Error("본체가 이미 연결되어 있습니다. 새로고침하세요.");
      consumer = next;
      for (const socket of sockets) {
        next.onSocket(socket);
        socket.removeEventListener("message", listeners.get(socket));
      }
      listeners.clear();
      const pending = queue.splice(0);
      bytes = 0;
      for (const record of pending) {
        if (record.kind === "message") next.onMessage(record.socket, { data: record.data });
        else next.onSend(record.socket, record.data);
      }
      sockets.clear();
      if (dropped) console.warn(`[TopWar Loader] 본체 로딩 중 초기 패킷 ${dropped}개가 버퍼 한도를 초과했습니다.`);
    },
    getState: () => ({ attached: !!consumer, buffered: queue.length, bytes, dropped })
  });
})();

(() => {
  "use strict";
  if (window.__TOPWAR_REMOTE_LOADER_V1__) return;
  window.__TOPWAR_REMOTE_LOADER_V1__ = true;
  const SOURCE = "https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/unified/dist/topwar-runtime.js";
  let busy = false, started = false, panel;
  const display = (text, retry = false) => {
    const mount = () => {
      if (!panel) {
        panel = document.createElement("div");
        panel.style.cssText = "position:fixed;right:8px;top:8px;z-index:2147483647;background:#20242b;color:#eee;padding:10px;border-radius:7px;font:12px sans-serif;max-width:320px";
        document.documentElement.append(panel);
      }
      panel.replaceChildren(document.createTextNode(text));
      if (retry) {
        const button = document.createElement("button");
        button.textContent = started ? "새로고침" : "다시 불러오기";
        button.style.cssText = "display:block;margin-top:7px";
        button.onclick = () => started ? location.reload() : load();
        panel.append(button);
      }
    };
    if (document.documentElement) mount();
    else document.addEventListener("DOMContentLoaded", () => { if (!window.__TOPWAR_REMOTE_RUNTIME_READY_V1__) mount(); }, { once: true });
  };
  async function load() {
    if (busy) return;
    busy = true;
    display("TopWar 기능을 불러오는 중…");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const url = new URL(SOURCE);
      url.searchParams.set("topwar", String(Date.now()));
      const response = await fetch(url.href, { cache: "no-store", credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error(`GitHub 응답 ${response.status}`);
      const source = await response.text();
      if (!source.startsWith("/* TOPWAR_REMOTE_RUNTIME_V1 */"))
        throw new Error("올바른 TopWar 본체 파일이 아닙니다.");
      // 사용자가 승인한 GitHub 브랜치의 본체를 게임과 같은 window에서 실행한다.
      const execute = new Function(source + "\n//# sourceURL=" + SOURCE);
      started = true;
      execute();
      if (!window.__TOPWAR_REMOTE_RUNTIME_READY_V1__)
        throw new Error("본체 초기화를 완료하지 못했습니다.");
      panel?.remove();
    } catch (error) {
      console.error("[TopWar Loader]", error);
      display(`TopWar 불러오기 실패: ${error.message}`, true);
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  load();
})();
