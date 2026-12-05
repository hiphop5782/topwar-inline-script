import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('character collector never invokes permission-requesting clipboard API',()=>{
    const main=fs.readFileSync(new URL('../../information/auto-scraping-with-ui.js',import.meta.url),'utf8');
    const fields=fs.readFileSync(new URL('../../information/beast-field-collector.js',import.meta.url),'utf8');
    assert.ok(!/navigator\s*\.\s*clipboard/.test(main));
    assert.ok(!/navigator\s*\.\s*clipboard/.test(fields));
    assert.ok(!/\bcopy\(json\)/.test(fields));
    assert.ok(main.includes("document.execCommand?.('copy')"));
});
