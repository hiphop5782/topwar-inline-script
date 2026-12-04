import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('all 50 confirmed combat heroes use game IDs independently of localized names', () => {
    const roster = JSON.parse(fs.readFileSync(new URL('../../information/combat-hero-roster.json', import.meta.url), 'utf8'));
    const source = fs.readFileSync(new URL('../../information/march-preset-survey.js', import.meta.url), 'utf8');
    const declaration = source.match(/const verifiedCombatIds = new Set\(\[[^\]]+\]\);/)[0];
    const ids = vm.runInNewContext(declaration + '\nArray.from(verifiedCombatIds)');
    assert.equal(roster.heroes.length, 50);
    assert.equal(new Set(roster.heroes.map(h => h.id)).size, 50);
    assert.deepEqual([...ids].sort((a,b)=>a-b), roster.heroes.map(h=>h.id).sort((a,b)=>a-b));
    assert.equal(roster.heroes.find(h=>h.name==='집시 데인저').id, 148);
    assert.equal(roster.heroes.find(h=>h.name==='크리스 래드필드').id, 168);
    assert.equal(roster.heroes.find(h=>h.name==='조앤 매튜어').id, 336);
    assert.ok(source.includes('h.id && !verifiedCombatIds.has(h.id)'));
    for (const excluded of [115,116,117,312]) assert.ok(!ids.includes(excluded));
});
