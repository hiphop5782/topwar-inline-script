const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const newWorkerId = () => globalThis.crypto?.randomUUID?.() || `qr-${Date.now()}-${Math.random().toString(16).slice(2)}`;

// 예약 요청은 업로드 재전송 큐에 넣지 않는다. 같은 요청 ID로 짧게 재시도한다.
export function createDispatchClient(settings, { fetchImpl = globalThis.fetch, delay = sleep, uuid = newWorkerId,
  timeout = 8000, namespace = "quick-reward", label = "빠른보상" } = {}) {
  const baseUrl = String(settings?.baseUrl || "").replace(/\/+$/, "");
  if (!baseUrl || !settings?.scannerId || !settings?.key)
    throw new Error("설정에서 DataHub 조사기 ID와 API 키를 먼저 저장하세요.");
  return {
    async request(operation, body, { attempts = 3 } = {}) {
      const requestId = uuid();
      for (let attempt = 0; attempt < attempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        try {
          const response = await fetchImpl(`${baseUrl}/api/v1/${namespace}/${operation}`, {
            method: "POST", mode: "cors", cache: "no-store", credentials: "omit",
            headers: {
              Accept: "application/json", "Content-Type": "application/json",
              Authorization: `Bearer ${settings.key}`, "X-Scanner-Id": settings.scannerId,
              "X-Request-Id": requestId
            },
            body: JSON.stringify(body), signal: controller.signal
          });
          let value;
          try { value = await response.json(); }
          catch {
            if (response.ok) throw new Error(`${label} 분배 API의 JSON 응답을 읽지 못했습니다.`);
            value = null;
          }
          if (!response.ok) {
            const message = response.status === 404
              ? `BE에 ${label} 분배 API가 없습니다. 전달한 BE 파일을 적용하고 재시작하세요.`
              : response.status === 401 || response.status === 403
                ? "DataHub 조사기 ID와 API 키를 확인하세요."
                : value?.message || value?.error || `HTTP ${response.status}`;
            const error = new Error(message);
            error.status = response.status;
            throw error;
          }
          if (!value || typeof value !== "object") throw new Error(`${label} 분배 응답이 비어 있습니다.`);
          return value;
        } catch (error) {
          if ((error.status && error.status < 500) || attempt === attempts - 1) throw error;
        } finally { clearTimeout(timer); }
        await delay(500 * (attempt + 1));
      }
    }
  };
}
