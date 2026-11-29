import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { connectEarlySocket } from "../scripts/remote-runtime.mjs";

const hookSource = await readFile(new URL("../src/loader/early-socket.js", import.meta.url), "utf8");
const loaderSource = (await readFile(new URL("../src/loader/remote-loader.js", import.meta.url), "utf8"))
  .replace("__TOPWAR_RUNTIME_URL__", JSON.stringify("https://raw.githubusercontent.com/example/repo/main/runtime.js"));

function loaderFixture(responses) {
  class Element {
    children = [];
    style = {};
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() { this.removed = true; }
  }
  const root = new Element();
  const requests = [];
  let reloads = 0;
  const context = vm.createContext({
    console: { error() {} }, URL, AbortController, setTimeout, clearTimeout,
    document: { documentElement: root, createElement: () => new Element(), createTextNode: text => ({ text }) },
    location: { reload() { reloads++; } },
    fetch: async (url, options) => {
      requests.push({ url, options });
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return { ok: true, text: async () => response };
    }
  });
  context.window = context;
  vm.runInContext(loaderSource, context);
  return { context, root, requests, reloads: () => reloads };
}
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };

test("로더가 캐시 없이 본체를 한 번 실행하고 안내창을 제거한다", async () => {
  const f = loaderFixture(["/* TOPWAR_REMOTE_RUNTIME_V1 */ window.runs = (window.runs || 0) + 1; window.__TOPWAR_REMOTE_RUNTIME_READY_V1__ = true;"]);
  await settle();
  assert.equal(f.context.runs, 1);
  assert.equal(f.requests[0].options.cache, "no-store");
  assert.equal(f.requests[0].options.credentials, "omit");
  assert.ok(new URL(f.requests[0].url).searchParams.has("topwar"));
  assert.equal(f.root.children[0].removed, true);
  vm.runInContext(loaderSource, f.context);
  await settle();
  assert.equal(f.requests.length, 1);
});

test("다운로드 실패는 재시도 가능하고 잘못된 본체는 실행하지 않는다", async () => {
  const f = loaderFixture([new Error("offline"), "window.untrustedExecuted = true;", "/* TOPWAR_REMOTE_RUNTIME_V1 */ window.__TOPWAR_REMOTE_RUNTIME_READY_V1__ = true;"]);
  await settle();
  const panel = f.root.children[0];
  assert.match(panel.children[0].text, /offline/);
  await panel.children[1].onclick();
  assert.equal(f.context.untrustedExecuted, undefined);
  assert.match(panel.children[0].text, /올바른/);
  await panel.children[1].onclick();
  assert.equal(f.context.__TOPWAR_REMOTE_RUNTIME_READY_V1__, true);
  assert.equal(f.requests.length, 3);
});

test("본체가 일부 실행된 뒤 실패하면 중복 실행 대신 새로고침한다", async () => {
  const f = loaderFixture(["/* TOPWAR_REMOTE_RUNTIME_V1 */ window.partial = true; throw new Error('partial failure');"]);
  await settle();
  const button = f.root.children[0].children[1];
  assert.equal(button.textContent, "새로고침");
  button.onclick();
  assert.equal(f.reloads(), 1);
  assert.equal(f.requests.length, 1);
});

function setup() {
  class Socket extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url, protocols) { super(); this.url = url; this.protocols = protocols; this.readyState = 1; this.sent = []; }
    send(data) { this.sent.push(data); }
    receive(data) { this.dispatchEvent(new MessageEvent("message", { data })); }
  }
  const context = vm.createContext({ WebSocket: Socket, console, ArrayBuffer, Uint8Array });
  context.window = context;
  vm.runInContext(hookSource, context);
  return { context, Native: Socket, bridge: context.__TOPWAR_EARLY_SOCKET_V1__ };
}

test("본체 로딩 전에 생성된 소켓과 송수신 패킷을 순서대로 넘긴다", () => {
  const { context, bridge, Native } = setup();
  const ws = new context.WebSocket("wss://example.test/game", ["game"]);
  assert.ok(ws instanceof Native);
  assert.equal(context.WebSocket.OPEN, 1);
  assert.deepEqual(ws.protocols, ["game"]);
  ws.send("login");
  ws.receive("initial-response");
  const received = [], attached = [];
  bridge.adopt({
    onSocket(socket) {
      attached.push(socket);
      socket.addEventListener("message", event => received.push(["message", event.data]));
    },
    onMessage: (_socket, event) => received.push(["message", event.data]),
    onSend: (_socket, data) => received.push(["send", data])
  });
  assert.deepEqual(received, [["send", "login"], ["message", "initial-response"]]);
  ws.receive("live-response");
  ws.send("live-request");
  assert.equal(received.length, 4);
  assert.equal(attached.length, 1);
  assert.equal(bridge.getState().buffered, 0);
  assert.equal(bridge.getState().bytes, 0);
  const second = new context.WebSocket("wss://example.test/next");
  second.send("next");
  assert.equal(attached.length, 2);
  assert.deepEqual(ws.sent, ["login", "live-request"]);
});

test("원본 생성자를 보관한 코드의 send와 소켓 서브클래스도 유지한다", () => {
  const { context, bridge, Native } = setup();
  class ChildSocket extends context.WebSocket {}
  assert.ok(new ChildSocket("wss://example.test") instanceof ChildSocket);
  const native = new Native("wss://example.test/native");
  native.send("hello");
  const attached = [];
  bridge.adopt({ onSocket: ws => attached.push(ws), onSend() {}, onMessage() {} });
  assert.ok(attached.includes(native));
});

test("재사용된 바이너리 send 버퍼를 복사하고 중복 후킹을 방지한다", () => {
  const { context, bridge } = setup();
  const wrapped = context.WebSocket;
  vm.runInContext(hookSource, context);
  assert.equal(context.WebSocket, wrapped);
  const ws = new wrapped("wss://example.test");
  const buffer = new Uint8Array([1, 2, 3]);
  ws.send(buffer);
  buffer[0] = 99;
  let captured;
  bridge.adopt({ onSocket() {}, onMessage() {}, onSend(_ws, data) { captured = data; } });
  assert.deepEqual([...new Uint8Array(captured)], [1, 2, 3]);
  assert.throws(() => bridge.adopt({}), /이미 연결/);
});

test("다운로드 실패 동안에도 버퍼 메모리는 제한된다", () => {
  const { context, bridge } = setup();
  const ws = new context.WebSocket("wss://example.test");
  for (let i = 0; i < 700; i++) ws.receive(String(i));
  assert.equal(bridge.getState().buffered, 512);
  assert.equal(bridge.getState().dropped, 188);
  ws.receive("x".repeat(5 * 1024 * 1024));
  assert.equal(bridge.getState().dropped, 189);
  assert.ok(bridge.getState().bytes <= 8 * 1024 * 1024);
});

test("원본 본체는 유지하고 원격 빌드의 후킹 부분만 연결 코드로 치환한다", async () => {
  const source = await readFile(new URL("../../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js", import.meta.url), "utf8");
  const remote = connectEarlySocket(source);
  new vm.Script(remote);
  assert.ok(remote.includes("earlySocket.adopt({"));
  assert.ok(remote.includes("OriginalWebSocket.prototype.send = function (data)"));
  assert.throws(() => connectEarlySocket("changed"), /빌드를 중단/);
});
