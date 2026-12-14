(async () => {
  if (!window.cc?.director) throw new Error('게임 프레임 Console에서 실행해 주세요.');
  const response = await fetch("https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/unified/dist/topwar-titan-map.js" + '?t=' + Date.now(), { cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error('지도 UI 다운로드 실패: ' + response.status);
  (0, eval)(await response.text());
})();
