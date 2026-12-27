import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHash, webcrypto } from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
const exporter = fs.readFileSync(new URL('../../information/result-export.js', import.meta.url), 'utf8');
const saver = fs.readFileSync(new URL('../../information/character-file.js', import.meta.url), 'utf8');
const pair = generateKeyPairSync('rsa', {modulusLength: 3072}), pub = pair.publicKey.export({type: 'spki', format: 'der'});
const info = {kid: createHash('sha256').update(pub).digest('hex').slice(0,24), spki: pub.toString('base64')};
function setup({unavailable = false, cancelled = false} = {}) {
    const chunks = []; let aborted = false, closed = false;
    const window = {crypto: webcrypto};
    const context = vm.createContext({window, TextEncoder, Uint8Array, DataView, btoa, atob, Blob, URL, AbortSignal, setTimeout, fetch: async () => Response.json(unavailable ? {} : info, {status: unavailable ? 503 : 200})});
    vm.runInContext(exporter, context); vm.runInContext(saver, context);
    const picker = async () => {if (cancelled) throw Object.assign(Error('cancelled'), {name: 'AbortError'}); return {createWritable: async () => ({write: async c => chunks.push(Buffer.from(c)), close: async () => {closed = true;}, abort: async () => {aborted = true;}})};};
    return {save: (data, asBlob=false) => window.TOPWAR_CHARACTER_FILE.save(data, {picker, asBlob}), chunks, state: () => ({aborted, closed})};
}
test('saver writes binary encrypted chunks and never includes plaintext account strings', async () => {
    const s = setup(); const r = await s.save({account: {nickname: 'private-name'}, payload: '😀'.repeat(50000)});
    const bytes = Buffer.concat(s.chunks);
    assert.equal(r.format, 'TWCHAR1'); assert.equal(bytes.subarray(0,8).toString(), 'TWCHAR1\n');
    assert.ok(!bytes.includes(Buffer.from('private-name'))); assert.ok(s.chunks.every(c => c.length <= 65557));
    assert.equal(s.state().closed, true);
});
test('unavailable key server and circular data abort without plaintext fallback', async () => {
    const down = setup({unavailable: true}); await assert.rejects(down.save({private:'x'})); assert.equal(down.chunks.length,0); assert.equal(down.state().aborted,true);
    const cyclic = setup(), data = {}; data.self = data; await assert.rejects(cyclic.save(data), /순환/); assert.equal(cyclic.state().closed,false); assert.equal(cyclic.state().aborted,true);
});
test('cancelled picker does not proceed to encryption', async () => {
    const s = setup({cancelled:true}); await assert.rejects(s.save({}), {name:'AbortError'}); assert.equal(s.chunks.length,0);
});

test('share mode produces only ciphertext without opening a file picker', async () => {
    const s = setup({cancelled:true});
    const file = await s.save({account:{nickname:'not-plaintext'}, payload:'한'.repeat(90000)}, true);
    assert.equal(file.type, 'application/octet-stream');
    const bytes = Buffer.from(await file.arrayBuffer());
    assert.equal(bytes.subarray(0,8).toString(), 'TWCHAR1\n');
    assert.ok(!bytes.includes(Buffer.from('not-plaintext')));
    assert.equal(s.chunks.length, 0);
});
