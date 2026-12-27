/* Public-key encryption only. Private keys never enter the investigator or the website bundle. */
(() => {
    'use strict';
    const MAGIC = new TextEncoder().encode('TWCHAR1\n');
    const MAX_BYTES = 16 * 1024 * 1024;
    const endpoint = 'https://api.progamer.info/character-files/public-key';
    const encode = value => new TextEncoder().encode(value);
    const base64 = bytes => btoa(String.fromCharCode(...bytes));
    const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
    const number = value => {const out = new Uint8Array(4); new DataView(out.buffer).setUint32(0, value); return out;};
    const concat = (...parts) => {const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) {out.set(p, at); at += p.length;} return out;};
    async function save(data, {filename = 'topwar-character.twchar', onProgress = () => {}, picker = window.showSaveFilePicker, asBlob = false, publicKeyUrl = endpoint} = {}) {
        if (!data) throw Error('저장할 조사 결과가 없습니다.');
        if (!window.crypto?.subtle) throw Error('암호화 저장을 지원하는 HTTPS 브라우저가 필요합니다.');
        if (!window.TOPWAR_RESULT_EXPORT?.tokens) throw Error('조사 결과 저장 모듈이 없습니다.');
        let writer = null;
        if (picker && !asBlob) try {
            const handle = await picker.call(window, {suggestedName: filename, types: [{description: 'TopWar 캐릭터 조사 파일', accept: {'application/octet-stream': ['.twchar']}}]});
            writer = await handle.createWritable();
        } catch (e) {if (e.name === 'AbortError') throw e; if (!['SecurityError', 'NotAllowedError', 'TypeError'].includes(e.name)) throw e;}
        const parts = []; let bytes = 0, plainBytes = 0, sequence = 0;
        async function write(chunk) {
            bytes += chunk.length;
            if (!writer && bytes > 32 * 1024 * 1024) throw Error('파일 직접 저장을 지원하는 Chrome/Edge에서 저장해 주세요.');
            if (writer) await writer.write(chunk); else parts.push(chunk);
            onProgress(bytes);
        }
        try {
            const response = await fetch(publicKeyUrl, {credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000)});
            if (!response.ok) throw Error('전용 파일 저장 서버에 연결하지 못했습니다. 잠시 후 다시 저장해 주세요.');
            const info = await response.json();
            if (!/^[a-f0-9]{24}$/.test(info.kid || '') || typeof info.spki !== 'string' || info.spki.length > 4096) throw Error('저장 공개키 확인 실패');
            const crypto = window.crypto;
            const publicKey = await crypto.subtle.importKey('spki', decode(info.spki), {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['wrapKey']);
            const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
            const wrapped = new Uint8Array(await crypto.subtle.wrapKey('raw', key, publicKey, {name: 'RSA-OAEP'}));
            const prefix = crypto.getRandomValues(new Uint8Array(8));
            const header = encode(JSON.stringify({v: 1, kid: info.kid, alg: 'RSA-OAEP-256', enc: 'A256GCM', wrappedKey: base64(wrapped), nonce: base64(prefix)}));
            await write(concat(MAGIC, number(header.length), header));
            async function frame(plain, final = false) {
                plainBytes += plain.length;
                if (plainBytes > MAX_BYTES || sequence >= 2048) throw Error('조사 파일 저장 한도를 초과했습니다.');
                const index = number(sequence++), flag = new Uint8Array([final ? 1 : 0]);
                const encrypted = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: concat(prefix, index), additionalData: concat(header, index, flag), tagLength: 128}, key, plain));
                await write(concat(number(encrypted.length), flag, encrypted));
                if (sequence % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
            }
            let buffer = '';
            async function flush() {
                const bytes = encode(buffer); buffer = '';
                for (let at = 0; at < bytes.length; at += 65536) await frame(bytes.subarray(at, at + 65536));
            }
            for (const token of window.TOPWAR_RESULT_EXPORT.tokens(data)) {
                buffer += token;
                if (buffer.length >= 16384) await flush();
            }
            if (buffer) await flush();
            await frame(new Uint8Array(), true); // Authenticated terminator detects truncated files, including exact frame boundaries.
            if (asBlob) return new Blob(parts, {type:'application/octet-stream'});
            if (writer) await writer.close();
            else {
                const url = URL.createObjectURL(new Blob(parts, {type: 'application/octet-stream'})), a = document.createElement('a');
                a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
            }
            return {ok: true, bytes, method: writer ? 'encrypted-stream' : 'encrypted-download', format: 'TWCHAR1'};
        } catch (e) {try {await writer?.abort();} catch {} throw e;}
    }
    window.TOPWAR_CHARACTER_FILE = {save};
})();
