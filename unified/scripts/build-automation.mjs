import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Script} from 'node:vm';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {build}=require(require.resolve('esbuild',{paths:[process.cwd(),process.env.ESBUILD_ROOT].filter(Boolean)}));
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8').replaceAll('\r','');
const source=read('../tampermonkey/worldmap-scanner/worldmap-scanner-latest.js');
const nav=source.slice(source.indexOf('(() => {'),source.indexOf('\n})();',source.indexOf('installation.committed = true;'))+6);
if(!nav.includes('window.TOPWAR_NAV = api;'))throw Error('Navigation module missing');
const helpers='isValidMapController findMapController getMapCtrl getWorldMapComponent range clickCanvasClient clickCanvasRatio clickCanvasCenter'.split(' ').map(name=>{
  const start=source.indexOf('\n  function '+name+'(');
  if(start<0)throw Error(name);
  return source.slice(start,source.indexOf('\n  }',start)+4);
}).join('\n');
const version=read('src/features/gather-facility/runtime.js').match(/version:"([\d.]+)"/)[1];
const url='https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/unified/dist/topwar-automation.user.js';
const plugins=[{name:'local-map',setup(builder){
  builder.onLoad({filter:/gather-facility[\\/]runtime\.js$/},()=>({
    contents:read('src/features/gather-facility/runtime.js')
      .replace('Number(row.c) !== 901',"(Number(row.c) !== 901 && row.c !== 'localMap')")
      .replace("result.source === 'network901'","result.source === 'localMap'"),
    loader:'js',resolveDir:fileURLToPath(new URL('src/features/gather-facility/',root))
  }));
}}];
const ui=await build({plugins,entryPoints:[fileURLToPath(new URL('src/automation-only.js',root))],bundle:true,write:false,format:'iife',target:'es2022',charset:'utf8',legalComments:'none'});
const header=['// ==UserScript==','// @name TopWar Automation','// @namespace https://github.com/hiphop5782/topwar-inline-script','// @version '+version,'// @match https://*.topwargame.com/*','// @match https://*.topwarapp.com/*','// @run-at document-end','// @grant none','// @noframes','// @updateURL '+url,'// @downloadURL '+url,'// ==/UserScript=='];
const out=[...header,'(()=>{','if(window.TOPWAR||window.__TOPWAR_ALLINONE_STARTED__||window.__TOPWAR_EARLY_SOCKET_V1__||window.__TW_AUTOMATION_ONLY__)return;','window.__TW_AUTOMATION_ONLY__=true;',nav,'const state={};',helpers,read('src/automation-map.js'),ui.outputFiles[0].text,'})();',''].join('\n');
new Script(out);
if(/__TOPWAR_ALLINONE_INSTALLERS__|new WebSocket|window\.WebSocket\s*=|topwar-runtime\.js|ensureGithubToken/.test(out))throw Error('Unexpected all-in-one dependency');
writeFileSync(new URL('dist/topwar-automation.user.js',root),out);
console.log(url);
