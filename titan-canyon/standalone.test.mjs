import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('./titan-canyon-standalone.js', import.meta.url), 'utf8');
test('opens activity, canyon, management and selected legion without submitting members', async () => {
  const scene = { activeInHierarchy: true, children: [], _components: [] }, calls = [];
  const expose = c => scene._components.push(c);
  const editor = { type: 'NewCABAllianceMemberPanel', _tabIndex: 1, _data: [{ uid: 1 }] };
  const list = {
    type: 'NewCABChoiceMemberListPanel', choiceNode: { active: true }, legionOneToggle: {}, legionTwoToggle: {},
    legionTabClick(_, value) { calls.push('legion:' + value); this._tabIndex = Number(value); },
    choiceClick() { calls.push('editor'); expose(editor); },
  };
  const main = {
    type: 'NewCABActivityMainPanel', _data: { signedList: [{ battleBT: 1 }, { battleBT: 1 }] },
    managerClick() { calls.push('manager'); expose(list); },
  };
  const activity = { type: 'ActivityComponent', _curShowActivityId: 0, _toggleHandlerByActivityId: {} };
  const toggle = { node: { activeInHierarchy: true }, checkEvents: [], check() {},
    _emitToggleEvents() { calls.push('canyon'); activity._curShowActivityId = 20230411; expose(main); } };
  activity._toggleHandlerByActivityId[20230411] = { toggleComponent: toggle };
  scene.children.push({ name: 'IconActivityRegular', activeInHierarchy: true, children: [],
    getComponent() { return { clickEvents: [{ emit() { calls.push('activity'); expose(activity); } }] }; } });
  const context = {
    document: { getElementById() { return null; } }, setTimeout: fn => fn(),
    cc: { director: { getScene: () => scene }, isValid: () => true, js: { getClassName: c => c.type },
      Component: { EventHandler: { emitEvents(events) { for (const e of events) e.emit(); } } } },
  };
  vm.runInNewContext(source.replace("  const box = document.createElement('section');", '  globalThis.openEditorTest = openEditor; return;\n  const box = document.createElement(\'section\');'), context);
  await context.openEditorTest(1, () => {});
  assert.deepEqual(calls, ['activity', 'canyon', 'manager', 'legion:1', 'editor']);
  await assert.rejects(context.openEditorTest(0, () => {}), /다른 군단/);
  scene._components = [main]; main._data.signedList[1].battleBT = 0;
  await assert.rejects(context.openEditorTest(1, () => {}), /참가 신청/);
});
function setup({ rows, initial = [[], []], limit = 30, refuseClear = false }) {
  const selected = initial.map(list => new Set(list));
  const elements = [];
  const createElement = tag => {
    const e = { tag, style: { setProperty(k, v) { this[k] = v; } }, value: '', children: [],
      addEventListener() {}, getBoundingClientRect() { return { left: 16, top: 16, width: 360, height: 80 }; },
      append(...children) { for (const c of children) { if (c.parent) c.parent.children = c.parent.children.filter(x => x !== c); c.parent = this; this.children.push(c); } }, remove() {} };
    elements.push(e); return e;
  };
  const cellNode = { activeInHierarchy: true, children: [] };
  const cell = {
    type: 'NewCABAllianceMemberCell', node: cellNode, memberNode: { active: true },
    checkTag: {}, subCheckTag: {}, toggleNode: {},
    UpdateItem(data, index) {
      this._data = data; this._index = index;
      this.checkTag.active = selected[0].has(data.uid);
      this.subCheckTag.active = selected[1].has(data.uid);
      this.toggleNode.active = !data.blocked;
    },
    clickToggle(_, role) {
      const set = selected[Number(role)], uid = this._data.uid;
      if (set.has(uid)) { if (!refuseClear) set.delete(uid); }
      else if (set.size < limit) set.add(uid);
    },
  };
  cell.UpdateItem(rows[0], 7); cellNode._components = [cell];
  let saves = 0;
  const panelNode = { activeInHierarchy: true, children: [cellNode] };
  const panel = { type: 'NewCABAllianceMemberPanel', node: panelNode, _data: rows, updatePersonLabel() {}, choiceClick() { saves++; } };
  panelNode._components = [panel];
  vm.runInNewContext(source, {
    document: { getElementById() { return null; }, createElement, body: createElement('body') },
    cc: { director: { getScene: () => panelNode }, isValid: () => true, js: { getClassName: c => c.type } },
    console: { error() {} },
    innerWidth: 1200, innerHeight: 900,
  });
  return {
    selected, cell, elements, get saves() { return saves; },
    clear() {
      elements.find(e => e.textContent === '전체 체크 해제').onclick();
      return elements.find(e => e.tag === 'pre').textContent;
    },
    run(a, b = '') {
      const areas = elements.filter(e => e.tag === 'textarea'); areas[0].value = a; areas[1].value = b;
      elements.find(e => e.textContent === '추가 후 완료').onclick();
      return elements.find(e => e.tag === 'pre').textContent;
    },
  };
}
const rows = [{ uid: 1, name: '하나' }, { uid: 2, name: '둘' }, { uid: 3, name: '셋' }];
test('pointer minimize hides all controls, synthetic click does not reopen, keyboard restores drafts', () => {
  const app = setup({ rows });
  const b = app.elements.find(e => e.ariaLabel === '최소화');
  const content = app.elements.find(e => e.id === 'tc-standalone-content');
  const input = app.elements.find(e => e.tag === 'textarea'); input.value = '하나 둘';
  assert.ok(content.children.includes(input.parent));
  const event = { button: 0, detail: 1, preventDefault() {}, stopPropagation() {} };
  b.onpointerup(event); b.onclick(event);
  assert.equal(content.hidden, true); assert.equal(content.style.display, 'none');
  assert.equal(b.textContent, '□');
  assert.equal(b.ariaLabel, '펼치기');
  b.onclick({ ...event, detail: 0 });
  assert.equal(content.hidden, false); assert.equal(content.style.display, 'block');
  assert.equal(input.value, '하나 둘');
});
test('spaces, tabs, commas and newlines all separate people', () => {
  const app = setup({ rows });
  assert.match(app.run(' 하나  둘\t셋,\n하나 '), /추가 선택 3명/);
  assert.deepEqual([...app.selected[0]], [1, 2, 3]);
});
test('clear includes offscreen members in both roles, does not save, and allows new registration', () => {
  const app = setup({ rows, initial: [[1, 2], [3]] });
  assert.match(app.clear(), /전체 체크 3개 해제/);
  assert.equal(app.selected[0].size + app.selected[1].size, 0);
  assert.equal(app.saves, 0);
  assert.equal(app.cell._data, rows[0]); assert.equal(app.cell._index, 7);
  assert.match(app.clear(), /전체 체크 0개 해제/);
  assert.match(app.run('셋'), /추가 선택 1명/);
});
test('failed deselection reports failure instead of success or saving', () => {
  const app = setup({ rows, initial: [[1], [2]], refuseClear: true });
  assert.match(app.clear(), /체크 해제 실패/);
  assert.equal(app.saves, 0);
  assert.deepEqual([...app.selected[0]], [1]);
});
test('comma and newline input preserves decorated names and deduplicates entries', () => {
  const decorated = ['ＫＩＤ³²²³', 'SUNNY☀️', 'Ko͡oLྀ✨', '한성❤야르'];
  const app = setup({ rows: decorated.map((name, uid) => ({ uid, name })) });
  assert.match(app.run(' ＫＩＤ³²²³, SUNNY☀️,\r\nKo͡oLྀ✨,한성❤야르,ＫＩＤ³²²³, '), /추가 선택 4명/);
  assert.deepEqual([...app.selected[0]], [0, 1, 2, 3]);
  assert.equal(app.saves, 1);
});
test('adds both roles, preserves existing selection and restores the rendered row', () => {
  const app = setup({ rows, initial: [[1], []] });
  assert.match(app.run('하나\n둘\n둘', '셋'), /추가 선택 2명/);
  assert.deepEqual([...app.selected[0]], [1, 2]);
  assert.deepEqual([...app.selected[1]], [3]);
  assert.equal(app.cell._data, rows[0]); assert.equal(app.cell._index, 7);
  assert.equal(app.saves, 1);
  app.run('둘'); assert.equal(app.saves, 1);
});
test('missing or ambiguous names block every write', () => {
  for (const badRows of [rows, [...rows, { uid: 4, name: '둘' }]]) {
    const app = setup({ rows: badRows });
    app.run(badRows === rows ? '하나\n없음' : '하나\n둘');
    assert.equal(app.saves, 0); assert.equal(app.selected[0].size, 0);
  }
});
test('capacity failure rolls back only newly added members', () => {
  const app = setup({ rows, initial: [[1], []], limit: 2 });
  assert.match(app.run('둘\n셋'), /되돌렸으며 저장하지/);
  assert.deepEqual([...app.selected[0]], [1]); assert.equal(app.saves, 0);
});
test('blocked member and role conflict stop before changes', () => {
  const blocked = setup({ rows: [rows[0], { ...rows[1], blocked: true }] });
  assert.match(blocked.run('하나\n둘'), /참가 선택 불가/);
  assert.equal(blocked.selected[0].size, 0); assert.equal(blocked.saves, 0);
  const conflict = setup({ rows, initial: [[], [2]] });
  assert.match(conflict.run('하나\n둘'), /다른 구분/);
  assert.equal(conflict.selected[0].size, 0); assert.equal(conflict.saves, 0);
});
