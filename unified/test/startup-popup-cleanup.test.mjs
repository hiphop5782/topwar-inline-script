import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../information/startup-popup-cleanup.js',import.meta.url),'utf8');
async function run(handler,panelName='OfferPanel',animationEnds=false){
    function node(name,parent){const n={name,parent,children:[],activeInHierarchy:true,getComponent:()=>null};parent?.children.push(n);return n;}
    const root=node('Home'),canvas=node('UICanvas',root),layer=node('PopLayer',canvas),frame=node('UIFrameNone',layer),content=node('CONTENT',frame),panel=node(panelName,content),button=node('anything',frame);
    class RewardController { onTouchEnd(){throw Error('diagnosis must not invoke this');} }
    panel._components=[new RewardController()];
    panel.getComponent=type=>type==='RewardComponentNew'?panel._components[0]:null;
    let calls=0;button.getComponent=()=>({interactable:true,clickEvents:[{handler,target:panel}]});
    const window={cc:{Button:'Button',js:{getClassName:()=> 'RewardController'},director:{getScene:()=>root},Component:{EventHandler:{emitEvents(){calls++;panel.activeInHierarchy=false;button.activeInHierarchy=false;}}}}};
    let ticks=0;const context=vm.createContext({window,setTimeout:fn=>{if(animationEnds&&++ticks===2)panel.activeInHierarchy=false;fn();}});vm.runInContext(source,context);
    return {result:await window.TOPWAR_STARTUP_POPUPS.close(),calls};
}
test('startup offer closes through registered close event and verifies disappearance',async()=>{
    const {result,calls}=await run('onCloseClick');assert.equal(result.ok,true);assert.equal(calls,1);assert.equal(result.closed[0].panel,'OfferPanel');
});
test('purchase action is never substituted for missing close action',async()=>{
    const {result,calls}=await run('onBuyClick');assert.equal(result.ok,false);assert.equal(calls,0);assert.equal(result.remaining[0].name,'OfferPanel');
});
test('unrecognized reward dismissal captures bounded code evidence without invoking touch methods',async()=>{
    const {result,calls}=await run('onBuyClick','rewardOutPanel');
    assert.equal(result.ok,false);assert.equal(calls,0);
    assert.equal(result.popupFindings[0].panel,'rewardOutPanel');
    assert.match(result.popupFindings[0].components[0].methods.onTouchEnd,/diagnosis must not invoke/);
    assert.ok(JSON.stringify(result.popupFindings).length<30000);
});
test('verified reward continuation event closes reward popup after its display guard',async()=>{
    const {result,calls}=await run('onMaskCloseClick','rewardOutPanel');
    assert.equal(result.ok,true);assert.equal(calls,1);assert.equal(result.closed[0].handlers[0],'onMaskCloseClick');
});
test('reward-only mask handler is not allowed on unrelated windows',async()=>{
    const {result,calls}=await run('onMaskCloseClick');assert.equal(result.ok,false);assert.equal(calls,0);
});

test('gift close animation finishes naturally without clicking any control',async()=>{
 const {result,calls}=await run('onBuyClick','MainGiftCloseAnime',true);
 assert.equal(result.ok,true);assert.equal(calls,0);assert.equal(result.closed[0].method,'NATURAL_ANIMATION_END');
});
test('stuck animation remains a blocker and records evidence without forced dismissal',async()=>{
 const {result,calls}=await run('onBuyClick','MainGiftCloseAnime');
 assert.equal(result.ok,false);assert.equal(calls,0);assert.equal(result.popupFindings[0].panel,'MainGiftCloseAnime');
});
