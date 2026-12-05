import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/startup-popup-cleanup.js',import.meta.url),'utf8');
async function run(handler){
    function node(name,parent){const n={name,parent,children:[],activeInHierarchy:true,getComponent:()=>null};parent?.children.push(n);return n;}
    const root=node('Home'),canvas=node('UICanvas',root),layer=node('PopLayer',canvas),frame=node('UIFrameNone',layer),content=node('CONTENT',frame),panel=node('OfferPanel',content),button=node('anything',frame);
    let calls=0;button.getComponent=()=>({interactable:true,clickEvents:[{handler,target:panel}]});
    const window={cc:{Button:'Button',director:{getScene:()=>root},Component:{EventHandler:{emitEvents(){calls++;panel.activeInHierarchy=false;button.activeInHierarchy=false;}}}}};
    const context=vm.createContext({window,setTimeout:fn=>fn()});vm.runInContext(source,context);
    return {result:await window.TOPWAR_STARTUP_POPUPS.close(),calls};
}
test('startup offer closes through registered close event and verifies disappearance',async()=>{
    const {result,calls}=await run('onCloseClick');assert.equal(result.ok,true);assert.equal(calls,1);assert.equal(result.closed[0].panel,'OfferPanel');
});
test('purchase action is never substituted for missing close action',async()=>{
    const {result,calls}=await run('onBuyClick');assert.equal(result.ok,false);assert.equal(calls,0);assert.equal(result.remaining[0].name,'OfferPanel');
});
