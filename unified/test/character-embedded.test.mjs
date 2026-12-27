import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js', import.meta.url), 'utf8').replace(/\r/g, '');
const integration = fs.readFileSync(new URL('../src/integration-ui/main.js', import.meta.url), 'utf8').replace(/\r/g, '');

test('mount marks the character panel embedded and moves it into its host', () => {
    const child = {dataset:{},parentElement:null}, host = {append(c) {assert.equal(c.dataset.allInOneEmbedded,'true');c.parentElement=this;}};
    const context = vm.createContext({document:{getElementById:()=>child}});
    vm.runInContext(integration.slice(integration.indexOf('function mountExistingPanel('),integration.indexOf('function runModule(')),context);
    context.mountExistingPanel({id:'characterTools',panelIds:['topwar-nav-v093']},host);
    assert.equal(child.parentElement,host);
    context.mountExistingPanel({id:'characterTools',panelIds:['topwar-nav-v093']},host);
    assert.equal(child.parentElement,host);
});

test('removed embedded panel is never resurrected as a floating window; standalone still recovers', () => {
    for (const embedded of [true,false]) {
        let tick, appended=0;
        const root={isConnected:false,dataset:embedded?{allInOneEmbedded:'true'}:{}};
        const context=vm.createContext({root,style:{isConnected:true},watcher:null,disposed:false,lastState:null,WATCH_INTERVAL:250,
            refresh:()=>({state:'BASE'}),clearInterval(){},setInterval(fn){tick=fn;return 1;},
            document:{body:{appendChild(node){assert.equal(node,root);appended++;root.isConnected=true;}}}});
        vm.runInContext(source.slice(source.indexOf('    function startWatcher()'),source.indexOf('    async function move(target)')),context);
        context.startWatcher();tick();tick();
        assert.equal(appended,embedded?0:1);
    }
});

test('embedded title drag does not move its panel while standalone dragging remains available', () => {
    for (const embedded of [true,false]) {
        const listeners={}, header={addEventListener(type,fn){listeners[type]=fn;}};
        const root={dataset:embedded?{allInOneEmbedded:'true'}:{},style:{},getBoundingClientRect:()=>({left:0,top:0})};
        const context=vm.createContext({header,root,dragging:false,offsetX:0,offsetY:0,uiEvents:{signal:{}},document:{addEventListener(type,fn){listeners[type]=fn;}}});
        const start=source.indexOf("    header.addEventListener(\n        'mousedown'");
        vm.runInContext(source.slice(start,source.indexOf('    function destroy()',start)),context);
        listeners.mousedown({target:{closest:()=>null},clientX:10,clientY:10});
        listeners.mousemove({clientX:30,clientY:40});
        assert.equal(root.style.left,embedded?undefined:'20px');
        assert.equal(root.style.top,embedded?undefined:'30px');
    }
});
