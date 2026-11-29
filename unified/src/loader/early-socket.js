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
