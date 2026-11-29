export function connectEarlySocket(coreSource) {
  const start = "  if (OriginalWebSocket && originalSend) {";
  const end = "\n  function isValidMapController";
  const from = coreSource.indexOf(start);
  const until = coreSource.indexOf(end, from);
  if (from < 0 || until < 0 || coreSource.indexOf(start, from + start.length) >= 0)
    throw new Error("WebSocket 후킹 위치가 변경되어 원격 본체 빌드를 중단합니다.");
  const originalHook = coreSource.slice(from, until);
  return coreSource.slice(0, from) + `
  const earlySocket = window.__TOPWAR_EARLY_SOCKET_V1__;
  if (earlySocket) {
    earlySocket.adopt({
      onSocket: attachSocket,
      onMessage(ws, event) {
        markConnectionHealthy({ type: "socket-message", url: ws.url });
        handleMessage(ws, event).catch(error => console.warn("[TopWar] buffered message error:", error));
      },
      onSend(ws, data) {
        attachSocket(ws);
        const packet = parseOutgoingPacket(data);
        if (packet) {
          const record = { type: "WS_SEND", time: now(), url: ws.url, packet };
          pushLimited(state.recentOutgoing, record, 16);
          if (state.debug.logOutgoing) console.log("[TopWar OUT]", packet);
        }
      }
    });
  } else {
${originalHook}
  }
` + coreSource.slice(until);
}
