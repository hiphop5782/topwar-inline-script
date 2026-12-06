import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const context = vm.createContext({window: {}});
vm.runInContext(fs.readFileSync(new URL('../../information/beast-collection.js', import.meta.url), 'utf8'), context);
const api = context.window.TOPWAR_BEAST_COLLECTION;
const metadata = JSON.parse(fs.readFileSync(new URL('../../information/beast-option-metadata.json', import.meta.url), 'utf8'));
test('full inventory retains exact 64-bit IDs without evaluating getters', () => {
    const record = {_data: {id: {_low: -1004982774, _high: 1026142688, _unsigned: false}, potential: 1234}};
    Object.defineProperty(record, 'strId', {get() {throw new Error('must not invoke');}});
    const result = api.normalizeBeasts([record]);
    assert.equal(result.items[0].id, '4407249289279516170');
    assert.equal(result.items[0].potential, 1234);
    assert.equal(result.items[0].name, null);
    assert.equal(result.qualityOk, false);
    assert.equal(api.exactId(4407249289279516170), null);
});
test('duplicate IDs cannot silently replace an owned animal', () => {
    const result = api.normalizeBeasts([{_data: {id: '123'}}, {_data: {id: '123'}}]);
    assert.equal(result.ok, false);
    assert.equal(result.count, 1);
});
const inventory = () => api.normalizeBeasts([{_data: {id: '123'}}, {_data: {id: '456'}}]);
const fields = () => ({ok: true, qualityOk: true, fields: [1, 2, 3, 4, 5].map(id => ({id,
    unlockStatus: id < 4 ? 'OPEN' : 'LOCKED', slots: id === 1 ? [{id: 1, occupied: true, beastId: '123'}] : []}))});
test('slot join preserves animal identity and determines unequipped only with complete coverage', () => {
    const result = api.joinBeastSlots(inventory(), fields());
    assert.equal(result.fields[0].slots[0].beast.id, '123');
    assert.equal(result.inventory.items[0].placementStatus, 'EQUIPPED');
    assert.equal(result.inventory.items[1].placementStatus, 'UNEQUIPPED');
});
test('unconfirmed fields or unresolved occupied slots prevent false unequipped claims', () => {
    const unconfirmed = fields(); unconfirmed.fields[3].unlockStatus = 'UNKNOWN';
    assert.equal(api.joinBeastSlots(inventory(), unconfirmed).inventory.items[1].placementStatus, 'UNKNOWN');
    const missing = fields(); missing.fields[0].slots[0].beastId = '999';
    const result = api.joinBeastSlots(inventory(), missing);
    assert.equal(result.warnings[0].code, 'BEAST_NOT_IN_INVENTORY');
    assert.equal(result.inventory.items[1].placementStatus, 'UNKNOWN');
});

test('verified names depend on type and star; quality and star come from their distinct fields', () => {
    context.window.TOPWAR_BEAST_METADATA = metadata;
    const result = api.normalizeBeasts([1, 5].map(star => ({data: {id: String(star), level: 100, star,
        potential: 14999, mainBuff: 520000, baseBuff: [520110, 520010, 520120]}, _cfg: {type: 1, quality: 5}})));
    assert.equal(result.items[0].name, '형광 사슴');
    assert.equal(result.items[1].name, '별빛 사슴');
    assert.equal(result.items[0].quality, 5);
    assert.equal(result.items[0].star, 1);
    assert.equal(result.items[1].options[1].name, '전체 공격력 증가');
    assert.equal(result.items[1].options[1].value, null);
    assert.equal(result.qualityOk, false);
    delete context.window.TOPWAR_BEAST_METADATA;
});
test('unseen option IDs stay unknown instead of inheriting another option name', () => {
    context.window.TOPWAR_BEAST_METADATA = metadata;
    const result = api.normalizeBeasts([{data: {id: '100', star: 5, level: 1, potential: 12000,
        mainBuff: 999999}, _cfg: {type: 1, quality: 5}}]);
    assert.equal(result.items[0].options[0].name, null);
    assert.ok(result.warnings.some(row => row.code === 'OPTION_NAME_UNCONFIRMED'));
    delete context.window.TOPWAR_BEAST_METADATA;
});

test('animal option values use the game renderer and retain formatted precision and zero', () => {
    class Attr {
        updateUI(raw) {
            this.mainContent.active = true;
            this.updateNodeLabel(this.mainContent.getChildByName('value'), '+3');
            raw.baseBuff.forEach((id, i) => {
                const row = this.attrContent.children[i]; row.active = true;
                this.updateNodeLabel(row.getChildByName('value'), i ? '+0%' : '+13.695%');
            });
        }
    }
    context.window.cc = {js: {getClassByName: name => name === 'EnigmaBeastAttr' ? Attr : null}};
    try {
        const result = api.normalizeBeasts([{data: {id:'890', level:100, star:5, potential:14604,
            mainBuff:520000,baseBuff:[520110,520010]},_cfg:{type:1,quality:5}}]);
        assert.deepEqual(Array.from(result.items[0].options, o=>o.value), [3,13.695,0]);
        assert.equal(result.items[0].options[1].displayValue, '+13.695%');
        assert.equal(result.items[0].options[1].unit, 'percent');
        assert.equal(result.items[0].options[0].valueStatus, 'GAME_RENDERER');
        assert.ok(!result.warnings.some(w=>w.code==='OPTION_VALUES_UNCONFIRMED'));
        Attr.prototype.updateUI = () => {throw Error('module unavailable');};
        const failed = api.normalizeBeasts([{data:{id:'891',mainBuff:520000}}]);
        assert.equal(failed.items[0].options[0].value, null);
        assert.ok(failed.warnings.some(w=>w.code==='OPTION_VALUES_UNCONFIRMED'));
    } finally {delete context.window.cc;}
});
