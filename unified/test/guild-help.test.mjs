import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuildHelp} from '../src/features/auto-service/guild-help.js';

function setup(){
  const clicks=[];
  const scene={name:'MainUI',activeInHierarchy:true,children:[]};
  const env={cc:{Button:'Button',director:{getScene:()=>scene},
    Component:{EventHandler:{emitEvents:(events,e)=>clicks.push(e.target.name)}}},
    TOPWAR_NAV:{detect:()=>({state:'WORLD'})}};
  function add(name,handler){
    const button={clickEvents:[{handler}]};
    const n={parent:scene,name,activeInHierarchy:true,getComponent:()=>button,button};
    scene.children.push(n);return n;
  }
  return {env,add,clicks,task:createGuildHelp(env)};
}
test('visible guild help only once per appearance while ON',()=>{
  const {add,clicks,task}=setup();
  const help=add('btn_alliance_help','onAllianceHelpClick');
  add('guild','openGuild');add('mail','onMailClick');add('gift','onGiftClick');
  task.scan(false,0);assert.equal(clicks.length,0);
  assert.equal(task.scan(true,1),true);assert.equal(task.scan(true,2000),undefined);
  assert.deepEqual(clicks,[help.name]);
  help.activeInHierarchy=false;task.scan(true,4000);
  help.activeInHierarchy=true;task.scan(true,6000);
  assert.equal(clicks.length,2);
});
test('reject ambiguous, hidden, disabled, request and navigation buttons',()=>{
  const {add,clicks,task,env}=setup();
  add('guildHelp','onOpenGuildHelp');add('guildHelp','requestHelp');
  add('Help','onHelpClick');add('guildHelp','onGuildClick');
  const n=add('btn','onHelpAllClick');
  const second=add('guildHelp','onGuildHelpClick');
  task.scan(true,0);
  second.activeInHierarchy=false;n.button.interactable=false;
  task.scan(true,2000);
  n.button.interactable=true;n.opacity=0;task.scan(true,4000);
  n.opacity=255;env.TOPWAR_NAV.detect=()=>({state:'BATTLE'});task.scan(true,6000);
  assert.deepEqual(clicks,[]);
  env.TOPWAR_NAV.detect=()=>({state:'BASE'});task.scan(true,8000);
  assert.deepEqual(clicks,['btn']);
});

test('persistent help target repeats with cooldown, respects disable and reactivation',()=>{
  const {add,task,clicks}=setup();
  const n=add('btn_alliance_help','onAllianceHelpClick');
  for(const t of [0,1500,3000,4500,6000])task.scan(true,t);
  assert.equal(clicks.length,2);
  n.button.interactable=false;task.scan(true,7500);
  n.button.interactable=true;task.scan(true,9000);
  assert.equal(clicks.length,3);
  task.scan(false,10000);task.scan(false,18000);assert.equal(clicks.length,3);
  task.scan(true,18001);assert.equal(clicks.length,4);
});
