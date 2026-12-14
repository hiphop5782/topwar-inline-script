import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await mkdir(dist, { recursive: true });
await build({ entryPoints: [fileURLToPath(new URL('src/features/titan-map/standalone.js', root))],
  outfile: fileURLToPath(new URL('topwar-titan-map.js', dist)), bundle: true, format: 'iife',
  platform: 'browser', target: ['es2022'], charset: 'utf8', legalComments: 'none' });
const ref = process.argv[2] || 'codex/cq26-merit-exporter';
const url = `https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/${ref}/unified/dist/topwar-titan-map.js`;
const loader = `(async () => {
  if (!window.cc?.director) throw new Error('게임 프레임 Console에서 실행해 주세요.');
  const response = await fetch(${JSON.stringify(url)} + '?t=' + Date.now(), { cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error('지도 UI 다운로드 실패: ' + response.status);
  (0, eval)(await response.text());
})();\n`;
await writeFile(new URL('topwar-titan-map-fetch.js', dist), loader, 'utf8');
console.log('Built standalone Titan map UI + fetch launcher');
