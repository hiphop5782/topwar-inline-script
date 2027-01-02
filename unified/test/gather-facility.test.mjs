import test from 'node:test';
import assert from 'node:assert/strict';
import { nearbyCandidates, resourcePopupMatches, createGatherFacility, isFacilityDeployment, facilityCostConfirmButtons, ownedResourceFacilities, resourceTypeIndex } from '../src/features/gather-facility/runtime.js';

const now = Date.parse('2026-12-20T00:00:00Z');
const home = { x: 100, y: 100, serverId: 123 };
const row = (x, y, patch = {}) => ({ pointType: 4, c: 901, time: new Date(now).toISOString(),
  serverId: 123, x, y, r: { ownerId: '0', amount: '10000', expireTime: now / 1000 + 60 }, ...patch });

test('nearest candidates exclude occupied, missing ownership, expired, stale, and other-server records', () => {
  const rows = [row(108, 100), row(100, 102), row(101, 100, { r: { ownerId: '123' } }),
    row(100, 101, { r: { amount: 10000, expireTime: now / 1000 + 60 } }),
    row(100, 101, { time: new Date(now - 60000).toISOString() }),
    row(100, 101, { serverId: 999 }), row(100, 101, { pointType: 24 }),
    row(100, 101, { r: { ownerId: '0', amount: 10000, expireTime: now / 1000 - 1 } })];
  assert.deepEqual(nearbyCandidates(rows, home, now - 1000, now).map(r => [r.x, r.y]), [[100, 102], [108, 100]]);
});

test('newer occupied record at a coordinate invalidates its older free record', () => {
  const free = row(100, 101, { time: new Date(now - 500).toISOString() });
  assert.deepEqual(nearbyCandidates([free, row(100, 101, { pointType: 24 })], home, now - 1000, now), []);
  assert.deepEqual(nearbyCandidates([free, row(100, 101, { r: { ownerId: '9' } })], home, now - 1000, now), []);
});

test('resource confirmation requires the correct free target and rejects an existing facility', () => {
  const target = { x: 100, y: 101, serverId: 123 };
  const popup = { node: { activeInHierarchy: true }, nobodyPopNode: { activeInHierarchy: true },
    _tileInfo: { tileX: 100, tileY: 101, serverId: 123, extData: { ownerId: '0' } },
    _resInfo: { type: 5, amount: '10000' } };
  assert.equal(resourcePopupMatches(popup, target, 5), true);
  assert.equal(resourcePopupMatches(popup, target, 7), false);
  popup._tileInfo.extData.ownerId = '1';
  assert.equal(resourcePopupMatches(popup, target, 5), false);
  popup._tileInfo.extData.ownerId = '0'; popup._tileInfo.extData.totem = 99;
  assert.equal(resourcePopupMatches(popup, target, 5), false);
});

test('another automation waits until explicitly stopped', async () => {
  let moved = false, api, ticks = 0;
  api = createGatherFacility({ TOPWAR_RECOVERY: { hasActiveAutomation: () => true },
    TOPWAR_NAV: { goto: () => { moved = true; } },
    setTimeout: callback => queueMicrotask(() => { if (++ticks === 3) { assert.equal(api.state().running, true); api.stop(); } callback(); }) });
  await api.start();
  assert.equal(moved, false);
  assert.equal(ticks, 3);
  assert.equal(api.state().running, false);
});

test('resource table classifies exact IDs across levels without guessing ranges', () => {
  const index = resourceTypeIndex({ cc: { loader: { _cache: { resource: { content: { json: {
    '512': { resource_type: 5, gather_speed: 1 }, '712': { resource_type: 7, gather_speed: 1 },
    '1401': { resource_type: 1, gather_speed: 1 }, '1608': { resource_type: 20, gather_speed: 1 }
  } } } } } } });
  assert.equal(index.get('512'), 5); assert.equal(index.get('712'), 7);
  assert.equal(index.get('1401'), 1); assert.equal(index.get('1608'), 20);
  assert.equal(index.has('599'), false);
});

for (const scenario of [
  ...['timeout', 'tower'].map(block => ({ name: 'food ' + block, existing: [5, 20], block })),
  { name: 'manual build', existing: [], build:true },
  { name: 'manual no build', existing: [], manual:true },
  { name: 'empty', existing: [], stale: false }, { name: 'loses simultaneous construction', existing: [], stale: false, race: true },
  ...['hidden', 'return', 'instant', 'swap'].map(activeRace => ({ name: 'race ' + activeRace, existing: [], stale: false, race: true, activeRace })),
  { name: 'loses construction but march keeps gathering', existing: [], stale: false, race: true, activeRace: 'gathering' },
  { name: 'loses construction with active march at foreign tower', existing: [], stale: false, race: true, activeRace: 'tower' }, { name: 'slow active construction', existing: [], stale: false, pending: true }, { name: 'oil exists', existing: [5], stale: false }, { name: 'food exists', existing: [7], stale: false }, { name: 'Odin exists', existing: [20], stale: false },
  { name: 'all exist', existing: [5, 7, 20], stale: false }, { name: 'delayed screens', existing: [5], stale: false, delayed: true }, { name: 'stale block', existing: [], stale: true }
]) for (const noNew901 of [false, true]) for (const requireConfirm of [false, true]) test('facilities=' + scenario.name + '; loaded=' + noNew901 + '; confirm=' + requireConfirm, async () => {
  const node = (name, components = [], children = []) => ({ name, _components: components,
    children, activeInHierarchy: true, getComponent(type) { return this._components.find(c => c.type === type); } });
  const data = { model: { myMarch: {} }, marches: {} };
  const ui = { type: 'NWorldMapUIMyMarchComponent', myMarchLabel: { string: '0/5' }, cells: [] };
  const root = node('root', [], [node('marches', [ui])]);
  let target, popupNode, battleNode, panel, calls = [], refreshes = 0, listOpens = 0, listCloses = 0;
  if (scenario.activeRace === 'swap') {
    ui.cells.push({ _marchId: 'old' });
    ui.myMarchLabel.string = '1/5';
  }
  const built = new Set(scenario.existing);
  let api; const started = Date.now(); let clock = started; const scheduled = [], openedTypes = [], openedPositions = [];
  const later = callback => scheduled.push({ at: clock + 20000, callback });
  const show = n => { if (scenario.delayed) { n.activeInHierarchy = false; later(() => { n.activeInHierarchy = true; }); } root.children.push(n); };
  const worldUI = { type: 'NWorldMapUIComponent', onBtnTowerListClick() {
    listOpens++;
    const content = node('content');
    content.safetyDestroyAllChildren = function() { this.children = []; };
    const list = { type: 'ProfessionTowerListPrefabNew', content, initData() {
      refreshes++;
      content.safetyDestroyAllChildren();
      for (const resourceType of built) {
        const item = { type: 'ProfessionTowerItemNew', _cfg: { produce_type: resourceType },
          _data: { bid: 52006, id: 'existing-' + resourceType, pt: { x: 380, y: 464, pointType: 24 }, serverId: 123 },
          timeLeftLabel: { string: '03:39:21' }, buildingNode: { activeInHierarchy: false } };
        content.children.push(node('item', [item]));
      }
    }, close() { listCloses++; remove(list.node); } };
    list.node = node('facilities', [list], [content]); show(list.node);
  } };
  const listButton = node('facilityListButton', [{ type: 'Button', interactable: true,
    clickEvents: [{ handler: 'onBtnTowerListClick', customEventData: '' }] }]);
  listButton.activeInHierarchy = scenario.name !== 'empty';
  worldUI.node = node('worldUI', [worldUI], [listButton]);
  root.children.push(worldUI.node);
  const professionCell = { type: 'ProfessionTalentMainItem', titleLabel: { string: '기계 전문가' } };
  const building = { type: 'BuildingItem', GroupId: 7700, ProfessionTalentNewClick() {
    const academy = { type: 'ProfessionTalentMainNew',
      contentNode: { getChildByName: name => name === 'cell1' ? node('cell1', [professionCell]) : null },
      close() { remove(academy.node); } };
    academy.node = node('academy', [academy]); root.children.push(academy.node);
  } };
  root.children.push(node('school', [building]));
  const resources = [{ type: 1, x: 100, y: 101, serverId: 123 }, ...[5, 7, 20].map((type, index) => ({ type, x: 101 + index, y: 100, serverId: 123 }))];
  if (scenario.block) resources.push({ type: 7, x: 105, y: 100, serverId: 123 });
  if (scenario.race) resources.push({ type: 5, x: 104, y: 100, serverId: 123 });
  const remove = n => { n.activeInHierarchy = false; root.children = root.children.filter(c => c !== n); };
  const button = (name, handler, customEventData = '') => node(name, [{ type: 'Button',
    interactable: true, clickEvents: [{ handler, customEventData }] }]);
  const env = {
    Date: { now: () => clock },
    setTimeout: (callback, ms) => { clock += ms; if (clock - started > 1000000) api.stop('test watchdog: ' + api.state().message); for (const task of scheduled.splice(0)) { if (task.at <= clock) task.callback(); else scheduled.push(task); } queueMicrotask(callback); },
    cc: { loader: { _cache: { resource: { json: { '1401': { resource_type: 1, gather_speed: 1 } } } } }, Button: 'Button', js: { getClassName: c => c.type }, director: { getScene: () => root },
      Component: { EventHandler: { emitEvents(events) {
        const e = events[0]; calls.push([e.handler, e.customEventData]);
        if (e.handler === 'onBtnTowerListClick') worldUI.onBtnTowerListClick();
        else if (e.handler === 'onAttackBtnClick') {
          assert.equal(e.customEventData, '1'); remove(popupNode);
          panel = { type: 'BattleEmPanel', fightNode: button('fight', 'StartFight'), getBattleParams: () => panel.params };
          battleNode = node('BattlePanel', [panel, { type: 'MarchCreatTowerTipsComponent' }],
            [button('quickArmyNode', 'onClick'), panel.fightNode]);
          panel.node = battleNode; show(battleNode);
        } else if (e.handler === 'onClick') panel.params = { armyListNew: [{ armyNum: 20 }] };
        else if (e.handler === 'StartFight' && requireConfirm) {
          const costText = target.type === 5 ? '50K 골드가' : target.type === 7 ? '50K 석유가' : '50K 식량이';
          const dialog = { type: 'ConfirmPanel', LabContent: { string: `시설을 건설하려면 ${costText} 필요합니다. 건설 하시겠습니까?` }, LabBtnSure: { string: '확인' } };
          dialog.node = node('costDialog', [dialog], [
            node('text', [{ type: 'cc.Label', string: '시설을 건설하려면 50K 식량이 필요합니다. 건설하시겠습니까?' }]),
            node('confirm', [{ type: 'Button', interactable: true, clickEvents: [{ handler: 'OnSureClick', customEventData: '' }] }],
              [node('label', [{ type: 'cc.Label', string: '확인' }])])
          ]);
          dialog.BtnSure = dialog.node.children[1];
          dialog.BtnSure._components[0].clickEvents[0].target = dialog.node;
          root.children.push(dialog.node);
        } else if (e.handler === 'StartFight' || e.handler === 'OnSureClick') {
          if (e.handler === 'OnSureClick') remove(root.children.find(n => n.name === 'costDialog'));
          const losesRace = scenario.race && target.x === 101;
          if (!losesRace) {
            const buildingType = target.type;
            if (scenario.pending) scheduled.push({ at: clock + 60000, callback: () => built.add(buildingType) });
            else built.add(buildingType);
          }
          if (losesRace && scenario.activeRace === 'swap') ui.cells = [];
          if (losesRace && scenario.activeRace === 'instant') { remove(battleNode); return; }
          const recordMarch = () => {
          const id = String(Object.keys(data.marches).length + 1);
          data.model.myMarch[id] = true; data.marches[id] = { target_tx: target.x, target_ty: target.y };
          ui.cells.push({ _marchId: id, getMarchInfo: () => data.marches[id], checkMarchGathering: () => losesRace && scenario.activeRace === 'gathering' });
          if (losesRace && scenario.activeRace === 'tower') root.children.push(node('foreignTower', [{ type: 'NWorldModelTower',
            _tileInfo: { type: 24, tileX: 101, tileY: 100, serverId: 123, extData: { id: 'foreign-facility', pid: 'other-player', st: 3 } } }]));
          ui.myMarchLabel.string = `${ui.cells.filter(c => c.node?.active !== false).length}/5`; remove(battleNode);
          if (losesRace && ['return', 'swap'].includes(scenario.activeRace)) data.marches[id].returnStartTime = clock / 1000;
          if (losesRace && scenario.activeRace === 'hidden') {
            const cell = ui.cells.at(-1);
            later(() => { cell.node = { active: false }; ui.myMarchLabel.string = (ui.cells.length - 1) + '/5'; });
          }
          if (losesRace && !scenario.activeRace) later(() => { ui.cells = ui.cells.filter(c => String(c._marchId) !== id); ui.myMarchLabel.string = `${ui.cells.length}/5`; });
          };
          if (scenario.delayed) later(recordMarch); else recordMarch();
        }
      } } } },
    TOPWAR_NAV: { goto: async state => { calls.push(['goto', state]); return { ok: true }; } },
    TOPWAR: {
      mapCtrl: () => ({ getWorldMapDataInstance: () => ({ status: {} }) }),
      objects: () => [...resources, ...Array.from({ length: 130 }, (_, index) => ({ x: 110 + index, y: 110 }))].map(r => row(r.x, r.y, { pointType: scenario.block === 'tower' && target?.x === 102 && r.x === 102 ? 24 : 4, time: new Date(clock).toISOString(),
        r: { itemId: ({ 1: '1401', 5: '506', 7: '706', 20: '1603' })[r.type] ?? '1401', ownerId: '0', amount: '10000', expireTime: started / 1000 + 10000 } })),
      moveMapToStableUnified: async (x, y) => { target = resources.find(r => r.x === x && r.y === y); return noNew901 ? { ok: false, actualServerId: 123, reason: 'no network 901 and no cache objects' } : { ok: true, source: 'network901' }; },
      clickCanvasCenter() {
        if (!target) {
          const city = { type: 'NWorldCityPopup', ownerDialogFrame: {},
            tileInfo: { type: 1, tileX: 100, tileY: 100, serverId: 123, extData: { pid: 'self-player' } },
            close() { remove(city.node); } };
          city.node = node('city', [city]); root.children.push(city.node); return;
        }
        if (target.type === 7) assert.equal(calls.filter(c => c[0] === 'StartFight').length, scenario.existing.includes(5) ? 0 : 1, 'dispatch the first resource before probing the second');
        openedTypes.push(target.type); openedPositions.push(target.x);
        if (scenario.block && target.x === 102) return;
        const popup = { type: 'NWorldResourcePopup', nobodyPopNode: { activeInHierarchy: true },
          _tileInfo: { tileX: target.x, tileY: target.y, serverId: 123, extData: { ownerId: '0' } },
          _resInfo: { type: target.type, amount: '10000' }, close() { remove(popupNode); } };
        popupNode = node('popup', [popup], scenario.manual ? [button('gather','onAttackBtnClick','0')] : scenario.stale && refreshes < 2 ? [] : [button('build', 'onAttackBtnClick', '1')]);
        popup.node = popupNode; show(popupNode);
      }
    }
  };
  api = createGatherFacility(env);
  if(scenario.manual){
    await api.start('build');
    assert.match(api.state().message,/시설 건설 버튼 없음/);
    assert.equal(api.state().running,false);
    assert.equal(api.state().profession,null);
    assert.equal(openedPositions.length,1);
    assert.ok(!calls.some(c=>['StartFight','onAttackBtnClick'].includes(c[0])));
    return;
  }
  if(noNew901 && requireConfirm && scenario.name==='all exist'){
    ui.cells=Array.from({length:4},(_,i)=>({_marchId:'old'+i}));
    ui.myMarchLabel.string='4/5';
  }
  if(noNew901 && scenario.name==='empty'){
    const role=await api.beginSession(new AbortController().signal,()=>{});
    assert.equal(role.role,'MM');
    if(requireConfirm){
      ui.cells=Array.from({length:5},(_,i)=>({_marchId:'old'+i}));
      ui.myMarchLabel.string='5/5';
      const held=await api.runManaged(new AbortController().signal,()=>{},role);
      assert.match(held,/기계전문가.*빈 대열 없음/);
      assert.deepEqual(openedPositions,[]);
      return;
    }
    const status=await api.runManaged(new AbortController().signal,()=>{},role);
    assert.match(status,/기계전문가 · 건설/);
  }else await api.start(scenario.build?'build':home);
  assert.equal(api.state().results.length, 3, api.state().message);
  assert.deepEqual(api.state().results.slice().sort((a,b)=>a.type-b.type).map(r => r.name), ['석유', '식량', '오딘']);
  assert.equal(openedTypes.includes(1), false, 'gold is filtered before any click');
  for (const type of scenario.existing) assert.equal(openedTypes.includes(type), false, 'existing types are filtered before any click');
  if (scenario.block) {
    assert.deepEqual(openedPositions, scenario.block === 'tower' ? [105] : [102, 105]);
    assert.ok(clock - started < 15000);
  }
  if (scenario.race) {
    assert.equal(openedPositions.filter(x => x === 101).length, 1, 'never return to the lost construction target');
    assert.equal(api.state().results.find(r => r.type === 5).x, 104, 'replace the failed oil facility at another resource');
    assert.ok(refreshes <= 8, 'do not spin on the facility list');
  }
  const expectedDispatches = 3 - scenario.existing.length + (scenario.race ? 1 : 0);
  assert.equal(calls.filter(c => c[0] === 'StartFight').length, expectedDispatches);
  assert.equal(api.state().results.filter(r => r.status === 'ALREADY_EXISTS').length, scenario.existing.length);
  if (!scenario.race && !scenario.pending) assert.equal(refreshes, scenario.name === 'all exist' ? 1 : scenario.stale ? 3 : 2);
  assert.equal(api.state().facilityList.checked, true);
  assert.equal(api.state().facilityList.openMethod, scenario.name === 'empty' ? 'HANDLER_WHEN_HIDDEN' : scenario.pending ? 'ALREADY_OPEN' : 'BUTTON');
  assert.equal(listCloses, listOpens, 'close the held list after completion');
  if (scenario.pending) assert.equal(listOpens, 2, 'hold the same list open during a slow construction');
  assert.equal(calls.filter(c => c[0] === 'onBtnTowerListClick').length, scenario.name === 'empty' ? 0 : listOpens);
  assert.equal(api.state().results.some(r => r.type === 1), false, 'gold resource sites must never be dispatched');
  assert.equal(calls.filter(c => c[0] === 'onClick').length, expectedDispatches);
  assert.equal(calls.filter(c => c[0] === 'OnSureClick').length, requireConfirm ? expectedDispatches : 0);
  assert.equal(api.state().results.filter(r => r.status === 'DISPATCH_CONFIRMED').every(r => r.constructionCostConfirmed === requireConfirm), true);
  assert.deepEqual(calls.filter(c => c[0] === 'goto').map(c => c[1]), scenario.build?['BASE','WORLD']:['BASE', 'BASE', 'WORLD']);
});

test('facility detection accepts recorded build labels but rejects an ordinary gathering screen', () => {
  const env = { cc: { js: { getClassName: c => c.type } } };
  const label = string => ({ activeInHierarchy: true, children: [], _components: [{ type: 'cc.Label', string }] });
  const panel = { node: { activeInHierarchy: true, _components: [], children: [label('행군 시간:'), label('채집 시간:')] } };
  assert.equal(isFacilityDeployment(env, panel), false);
  panel.node.children.push(label('예상 건설 시간:'), label('건설 필요 자원:'));
  assert.equal(isFacilityDeployment(env, panel), true);
  panel.node.children[2].activeInHierarchy = false;
  assert.equal(isFacilityDeployment(env, panel), false);
});

test('recorded TipsLayer confirmation without ownerDialogFrame is handled precisely', () => {
  const dialog = { type: 'ConfirmPanel', LabContent: { string: '시설을 건설하려면 50K 식량이 필요합니다. 건설 하시겠습니까?' },
    LabBtnSure: { string: '확인' } };
  const event = { handler: 'OnSureClick' };
  const b = { interactable: true, clickEvents: [event] };
  const button = { activeInHierarchy: true, children: [], _components: [], getComponent: () => b };
  dialog.node = { activeInHierarchy: true, children: [button], _components: [dialog] };
  dialog.BtnSure = button; event.target = dialog.node;
  const env = { cc: { Button: 'Button', js: { getClassName: c => c.type }, director: { getScene: () => dialog.node } } };
  assert.deepEqual(facilityCostConfirmButtons(env), [button]);
  dialog.LabContent.string = '다이아 50K를 구매하시겠습니까?';
  assert.deepEqual(facilityCostConfirmButtons(env), []);
  dialog.LabContent.string = '시설을 건설하려면 50K 다이아가 필요합니다. 건설 하시겠습니까?';
  assert.deepEqual(facilityCostConfirmButtons(env), []);
  dialog.LabContent.string = '시설을 건설하려면 50K 식량이 필요합니다. 건설 하시겠습니까?';
  for (const cost of ['50K 골드가', '50K 석유가', '50,000 식량이', '1.5M 골드가']) {
    dialog.LabContent.string = `시설을 건설하려면 ${cost} 필요합니다. 건설 하시겠습니까?`;
    assert.deepEqual(facilityCostConfirmButtons(env), [button], cost);
  }
  event.handler = 'OnCloseClick';
  assert.deepEqual(facilityCostConfirmButtons(env), []);
  event.handler = 'OnSureClick'; b.interactable = false;
  assert.deepEqual(facilityCostConfirmButtons(env), []);
});

test('server-listed facilities, including building and expired-but-still-listed entries, reserve their resource type', () => {
  const item = (type, building) => ({ _cfg: { produce_type: type }, _data: { bid: 52006, id: 'abc', serverId: 123,
    pt: { x: 380, y: 464, pointType: 24 } }, buildingNode: { activeInHierarchy: building }, timeLeftLabel: { string: '00:00:00' } });
  const records = ownedResourceFacilities([item(5, false), item(7, true), item(1, false)]);
  assert.deepEqual([...records.keys()], [5, 7]);
  assert.equal(records.get(7).underConstruction, true);
  assert.equal(ownedResourceFacilities([]).size, 0);
});
