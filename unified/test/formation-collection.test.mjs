import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const mapping = JSON.parse(readFileSync(new URL('../../information/formation-talent-node-map.json', import.meta.url), 'utf8')).nodes;
const source = readFileSync(new URL('../../information/formation-collection.js', import.meta.url), 'utf8');
function api() {
    const window = {cc: {Node: class {}, Component: class {}}};
    vm.runInNewContext(source, {window, setTimeout});
    return window.TOPWAR_FORMATION_COLLECTION;
}
function item(ref, level = 0) {
    return {_groupId: ref.gameGroupId, _talentId: ref.gameGroupId + level + 1,
        treeCfg: {position: ref.treePosition, max_lv: ref.maxLevel},
        _talentCfg: {formation_talent_lv: level, research_need: String(ref.pointsPerLevel), effect_id: '1', effect_value: '0'}};
}
test('all 50 sparse coordinates match unique game groups and live tree positions', () => {
    const collector = api();
    assert.equal(mapping.length, 50);
    assert.equal(new Set(mapping.map(n => n.coordinateId)).size, 50);
    assert.equal(new Set(mapping.map(n => n.gameGroupId)).size, 50);
    for (const ref of mapping) {
        const [x, y] = ref.treePosition.split(';').map(Number);
        assert.equal((y + 3) / 6, ref.row);
        assert.equal(({3: 1, 4: 1, 8: 2, 12: 3, 13: 3, 21: 4, 26: 5, 31: 6})[x], ref.column);
        assert.equal(collector.readTalent(item(ref), mapping).coordinateId, ref.coordinateId);
    }
    assert.equal(mapping.some(n => n.coordinateId === 11), false);
});
test('coordinate or max-level drift rejects stale mapping', () => {
    const collector = api(), node = item(mapping[0]);
    node.treeCfg.position = '99;99';
    assert.throws(() => collector.readTalent(node, mapping), /좌표 검증/);
    node.treeCfg.position = mapping[0].treePosition; node.treeCfg.max_lv = 999;
    assert.throws(() => collector.readTalent(node, mapping), /좌표 검증/);
});
test('reference point totals and corrected single-level costs are explicit', () => {
    const collector = api();
    let spent = 0;
    for (const [coordinate, level] of [[12, 5], [15, 5], [25, 3]]) {
        const ref = mapping.find(n => n.coordinateId === coordinate);
        spent += collector.readTalent(item(ref, level), mapping).estimatedSpent;
    }
    assert.equal(spent, 78);
    assert.equal(mapping.find(n => n.coordinateId === 42).pointsPerLevel, 30);
    assert.equal(mapping.find(n => n.coordinateId === 45).pointsPerLevel, 25);
});
