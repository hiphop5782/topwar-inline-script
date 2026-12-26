// Headless adapter of TopWar Appearance Manager v0.4.8. Profile tabs are loaded by TOPWAR_NAV.
window.TOPWAR_EXPORT_APPEARANCE = async function exportAppearance({progress = () => {}, activate, onFiles, counts = {}, cancelled = () => false} = {}) {
    function checkpoint() {
        if (cancelled()) throw new Error('이미지 조사 중지');
    }
    function setStatus(message) { checkpoint(); progress(message); }
    const priorCastleCatalog = [];
    const VERSION = '0.5.0';

    const CATEGORY = {
        castle: {
            key: 'castle',
            folder: 'castle',
            name: '기지 외관',

            rootNames: [
                'skinNode'
            ],

            iconNames: [
                'icon'
            ]
        },

        armyLine: {
            key: 'armyLine',
            folder: 'army-line',
            name: '대열 외관',

            rootNames: [
                'armyLineSkinNode'
            ],

            iconNames: [
                'icon'
            ]
        },

        cityEffect: {
            key: 'cityEffect',
            folder: 'city-effect',
            name: '기지 효과',

            rootNames: [
                'CityEffectNode'
            ],

            iconNames: [
                'icon'
            ]
        },

        transport: {key:'transport', folder:'transport-effect', name:'이동 효과', rootNames:['TransportEffectNode'], basic:true},
        march: {key:'march', folder:'march-enigma', name:'행군 참여', rootNames:['MarchEnigmaNode'], basic:true},
        guard: {key:'guard', folder:'castle-enigma', name:'수호 효과', rootNames:['CastleEnigmaNode'], basic:true},
        castleHalo: {
            key: 'castleHalo',
            folder: 'castle-halo',
            name: '기지 오라',

            rootNames: [
                'CastleHaloNode'
            ],

            iconNames: [
                'iconSp'
            ]
        }
    };


    /* ============================================================
     * 상태
     * ============================================================ */

    const state = {

        category: 'castle',

        minimized: false,

        items: {
            castle: [],
            armyLine: [],
            cityEffect: [],
            castleHalo: []
        },

        controllers: {},

        selected: null,

        imageCache: new Map(),

        exporting: false
    };


    /* ============================================================
     * 로그
     * ============================================================ */

    function log(...args) {

        console.log(
            '%c[TopWarAppearance]',
            'color:#4fc3f7;font-weight:bold',
            ...args
        );
    }


    function warn(...args) {

        console.warn(
            '[TopWarAppearance]',
            ...args
        );
    }


    /* ============================================================
     * Cocos Node 탐색
     * ============================================================ */

    function walk(
        node,
        callback,
        path = ''
    ) {

        if (!node)
            return;

        const currentPath =
            path
                ? `${path}/${node.name}`
                : node.name;

        callback(
            node,
            currentPath
        );

        for (
            const child
            of node.children || []
        ) {

            walk(
                child,
                callback,
                currentPath
            );
        }
    }


    function findNodeByNames(
        root,
        names
    ) {

        let result = null;

        walk(
            root,
            node => {

                if (result)
                    return;

                if (
                    names.includes(
                        node.name
                    )
                ) {
                    result = node;
                }
            }
        );

        return result;
    }


    function findCategoryRoot(key) {

        const scene =
            cc.director.getScene();

        if (!scene)
            return null;

        return findNodeByNames(
            scene,
            CATEGORY[key].rootNames
        );
    }


    /* ============================================================
     * Sprite 관련
     * ============================================================ */

    function getSpriteFrame(node) {

        try {

            const sprite =
                node.getComponent?.(
                    cc.Sprite
                );

            return (
                sprite?.spriteFrame ||
                null
            );

        } catch {

            return null;
        }
    }


    function getTexture(sf) {
        try { const texture = sf?.getTexture?.(); if (texture) return texture; } catch {}
        try { return sf?._texture || sf?.texture || null; } catch { return null; }
    }

    function getTextureUrl(sf) {

        const tex =
            getTexture(sf);

        if (!tex)
            return '';

        return (
            tex.url ||
            tex._url ||
            tex.nativeUrl ||
            tex._nativeUrl ||
            ''
        );
    }


    function normalizeTextureUrl(url) {

        if (!url)
            return '';

        if (
            /^https?:\/\//i.test(url)
        ) {
            return url;
        }

        if (
            url.startsWith('//')
        ) {
            return (
                location.protocol +
                url
            );
        }

        if (
            url.startsWith('/')
        ) {
            return (
                location.origin +
                url
            );
        }

        if (
            url.startsWith('assets/')
        ) {
            return (
                location.origin +
                '/h5game/' +
                url
            );
        }

        return new URL(
            url,
            location.href
        ).href;
    }


    function getSpriteInfo(sf) {

        if (!sf)
            return null;

        let rect = null;
        let uv = null;
        let originalSize = null;

        try {

            rect =
                sf.getRect?.() ||
                sf._rect ||
                null;

        } catch {}


        try {

            uv =
                sf.uv ||
                sf._uv ||
                null;

        } catch {}


        try {

            originalSize =
                sf.getOriginalSize?.() ||
                sf._originalSize ||
                null;

        } catch {}


        const textureUrl =
            getTextureUrl(sf);


        return {

            name:
                sf.name || '',

            rotated:
                sf.rotated ??
                sf._rotated ??
                false,

            rect,

            uv,

            originalSize,

            textureUrl,

            fullTextureUrl:
                normalizeTextureUrl(
                    textureUrl
                )
        };
    }


    /* ============================================================
     * Image 로드
     * ============================================================ */

    function loadImage(url) {

        if (
            state.imageCache.has(url)
        ) {
            return state.imageCache.get(
                url
            );
        }


        const promise =
            new Promise(
                (resolve, reject) => {

                    const img =
                        new Image();

                    img.crossOrigin =
                        'anonymous';

                    img.onload =
                        () => resolve(img);

                    img.onerror =
                        () => reject(
                            new Error(
                                `이미지 로드 실패: ${url}`
                            )
                        );

                    img.src = url;
                }
            );


        state.imageCache.set(
            url,
            promise
        );


        return promise;
    }


    /* ============================================================
     * UV Bounds
     * ============================================================ */

    function getUVBounds(sf) {

        const uv =
            sf?.uv ||
            sf?._uv;

        if (
            !uv ||
            !uv.length
        ) {
            return null;
        }


        const xs = [];
        const ys = [];


        if (
            typeof uv[0] === 'number'
        ) {

            for (
                let i = 0;
                i < uv.length - 1;
                i += 2
            ) {

                xs.push(
                    Number(uv[i])
                );

                ys.push(
                    Number(uv[i + 1])
                );
            }

        } else {

            for (
                const point
                of uv
            ) {

                if (
                    point &&
                    typeof point.x === 'number' &&
                    typeof point.y === 'number'
                ) {

                    xs.push(
                        point.x
                    );

                    ys.push(
                        point.y
                    );
                }
            }
        }


        if (
            !xs.length ||
            !ys.length
        ) {
            return null;
        }


        return {

            minX:
                Math.min(...xs),

            maxX:
                Math.max(...xs),

            minY:
                Math.min(...ys),

            maxY:
                Math.max(...ys)
        };
    }


    /* ============================================================
     * SpriteFrame → Canvas
     * ============================================================ */

    // Shared game assets remain retained for this page session. Reinstalling the
    // manager reuses the set, so it neither adds duplicate refs nor releases live assets.
    const retainedImageAssets = window.__twAppearanceRetainedAssets || new Set();
    window.__twAppearanceRetainedAssets = retainedImageAssets;
    const itemCanvases = new WeakMap();
    function retainImageAsset(asset) {
        if (asset && !retainedImageAssets.has(asset) && typeof asset.addRef === 'function') {
            asset.addRef();
            retainedImageAssets.add(asset);
        }
        return asset;
    }
    function retainFrame(frame) {
        retainImageAsset(getTexture(frame));
        return retainImageAsset(frame);
    }
    function findCachedFrame(path) {
        const name = path.split('/').pop();
        const matches = [];
        cc.assetManager?.assets?.forEach(asset => {
            if (asset instanceof cc.SpriteFrame && frameReady(asset) && asset.name === name) matches.push(asset);
        });
        // A basename match is usable only when unambiguous.
        return matches.length === 1 ? retainFrame(matches[0]) : null;
    }
    const imageLoads = new Map();
    let imageLoadCount = 0;
    const imageLoadQueue = [];

    async function limitImageLoad(task) {
        checkpoint();
        if (imageLoadCount >= 4) await new Promise(resolve => imageLoadQueue.push(resolve));
        else imageLoadCount++;
        try { return await task(); }
        finally {
            const next = imageLoadQueue.shift();
            if (next) next();
            else imageLoadCount--;
        }
    }

    function frameReady(sf) {
        const texture = getTexture(sf);
        return Boolean(texture && texture.loaded !== false && texture.width > 0 && texture.height > 0);
    }

    function loadFrameResource(path) {
        if (imageLoads.has(path)) return imageLoads.get(path);
        const promise = limitImageLoad(async () => {
            const bundles = [];
            cc.assetManager?.bundles?.forEach(bundle => bundles.push(bundle));
            if (cc.resources && !bundles.includes(cc.resources)) bundles.push(cc.resources);
            for (const bundle of bundles) {
                const cached = bundle.get?.(path, cc.SpriteFrame);
                if (frameReady(cached)) return retainFrame(cached);
            }
            for (const bundle of bundles) {
                const candidate = bundle.get?.(path + '/spriteFrame', cc.SpriteFrame);
                if (frameReady(candidate)) return retainFrame(candidate);
            }
            // Numeric names also exist in unrelated atlases. Require the full path for those.
            const namedFrame = /\/\d+$/.test(path) ? null : findCachedFrame(path);
            if (namedFrame) return namedFrame;
            const loaders = [];
            for (const bundle of bundles) {
                for (const candidate of [path, path + '/spriteFrame']) {
                    try {
                        if (bundle.getInfoWithPath?.(candidate, cc.SpriteFrame))
                            loaders.push(done => bundle.load(candidate, cc.SpriteFrame, done));
                    } catch { /* Some bundles expose only cached resources. */ }
                }
            }
            if (!loaders.length && cc.resources?.load) loaders.push(done => cc.resources.load(path, cc.SpriteFrame, done));
            if (!loaders.length && cc.loader?.loadRes) loaders.push(done => cc.loader.loadRes(path, cc.SpriteFrame, done));
            let error = new Error(`리소스 로더 또는 경로를 찾지 못함: ${path}`);
            for (const load of loaders) {
                try {
                    return await new Promise((resolve, reject) => {
                        const timeout = setTimeout(() => reject(new Error(`이미지 로드 시간 초과: ${path}`)), 15000);
                        const done = (err, sf) => {
                            clearTimeout(timeout);
                            if (err || !frameReady(sf)) reject(err || new Error(`텍스처 없는 리소스: ${path}`));
                            else resolve(retainFrame(sf));
                        };
                        try { load(done); } catch (err) { done(err); }
                    });
                } catch (err) { error = err; }
            }
            throw error;
        });
        imageLoads.set(path, promise);
        promise.catch(() => { if (imageLoads.get(path) === promise) imageLoads.delete(path); });
        return promise;
    }

    async function ensureItemFrame(item) {
        // The node may now point at a different SpriteFrame than the scan-time placeholder.
        const current = getSpriteFrame(item.node);
        let frame = frameReady(item.sf) ? retainFrame(item.sf) : frameReady(current) ? retainFrame(current) : null;
        if (!frame) {
            const cfg = item.config || (!CATEGORY[item.category].basic && findConfig(item.category, item.id, item.itemRoot,
                findController(item.category, findCategoryRoot(item.category))));
            const paths = [...new Set((item.category === 'castle'
                ? [cfg?.pic, cfg?.pic_new]
                : item.category === 'armyLine'
                    ? [cfg?.icon, cfg?.pic, cfg?.pic_new,
                        /^\d+$/.test(String(item.id)) ? 'image/armyLineSkin/' + item.id : null]
                    : [cfg?.icon, cfg?.pic, cfg?.pic_new, item.spriteFrame])
                .filter(value => typeof value === 'string' && value.trim())
                .map(value => value.trim()))];
            item.imageLoadPaths = paths;
            const failures = [];
            for (const path of paths) {
                checkpoint();
                try { frame = await loadFrameResource(path); item.imageSourcePath = path; break; }
                catch (error) { failures.push(`${path}: ${error.message || error}`); }
            }
            if (!frame) throw new Error(failures.join(' | ') || '로드된 텍스처와 설정 이미지 경로가 모두 없습니다.');
        }
        item.sf = frame;
        item.spriteFrame = frame.name || item.spriteFrame || '';
        item.textureUrl = getTextureUrl(frame);
        item.imageLoadError = null;
        return frame;
    }

    async function itemToCanvas(item) {
        if (itemCanvases.has(item)) return itemCanvases.get(item);
        const promise = (async () => {
            const frame = await ensureItemFrame(item);
            const canvas = await spriteFrameToCanvas(frame);
            // Surface origin/canvas errors now, before caching a success.
            canvas.toDataURL('image/png');
            return canvas;
        })();
        itemCanvases.set(item, promise);
        promise.catch(() => { if (itemCanvases.get(item) === promise) itemCanvases.delete(item); });
        return promise;
    }

    async function readTextureSource(sf) {
        const texture = getTexture(sf);
        if (!texture) throw new Error('SpriteFrame의 텍스처가 아직 로드되지 않았습니다.');
        const candidates = [];
        try { candidates.push(texture.getHtmlElementObj?.()); } catch {}
        candidates.push(texture._nativeAsset, texture._image);
        for (const source of candidates) {
            if (!source) continue;
            const width = source.naturalWidth || source.width;
            const height = source.naturalHeight || source.height;
            if (!(width > 0 && height > 0)) continue;
            try {
                // Test CanvasImageSource compatibility and origin access before using it.
                const probe = document.createElement('canvas');
                probe.width = probe.height = 1;
                const ctx = probe.getContext('2d');
                ctx.drawImage(source, 0, 0, 1, 1);
                ctx.getImageData(0, 0, 1, 1);
                return { atlas: source, width, height, sourceType: 'loaded-element' };
            } catch { /* Try the next source, then the URL. */ }
        }
        // Dynamic render textures may have neither a native image nor a URL.
        if (typeof texture.readPixels === 'function' && texture.width > 0 && texture.height > 0) {
            const width = texture.width, height = texture.height;
            const pixels = texture.readPixels();
            if (pixels && pixels.length === width * height * 4) {
                const atlas = document.createElement('canvas');
                atlas.width = width; atlas.height = height;
                const ctx = atlas.getContext('2d');
                const data = ctx.createImageData(width, height);
                const stride = width * 4;
                for (let y = 0; y < height; y++) {
                    data.data.set(pixels.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride);
                }
                ctx.putImageData(data, 0, 0);
                return { atlas, width, height, sourceType: 'render-texture' };
            }
        }
        const url = getTextureUrl(sf);
        if (url) {
            const atlas = await loadImage(normalizeTextureUrl(url));
            return { atlas, width: atlas.naturalWidth, height: atlas.naturalHeight, sourceType: 'url' };
        }
        throw new Error('텍스처는 있지만 읽을 수 있는 이미지·픽셀·URL이 없습니다. export-report.json의 imageFailures를 확인하세요.');
    }

    async function spriteFrameToCanvas(sf) {

        if (!sf)
            throw new Error(
                'SpriteFrame 없음'
            );


        const info =
            getSpriteInfo(sf);

        const { atlas, width: atlasWidth, height: atlasHeight } = await readTextureSource(sf);

        const bounds =
            getUVBounds(sf);


        let sx;
        let sy;
        let sw;
        let sh;


        /*
         * 우선 UV
         */

        if (bounds) {

            sx =
                Math.round(
                    bounds.minX *
                    atlasWidth
                );

            sy =
                Math.round(
                    bounds.minY *
                    atlasHeight
                );

            sw =
                Math.round(
                    (
                        bounds.maxX -
                        bounds.minX
                    ) *
                    atlasWidth
                );

            sh =
                Math.round(
                    (
                        bounds.maxY -
                        bounds.minY
                    ) *
                    atlasHeight
                );

        } else {

            const rect =
                info.rect;

            if (!rect)
                throw new Error(
                    'UV / Rect 없음'
                );

            sx = rect.x;
            sy = rect.y;

            sw = rect.width;
            sh = rect.height;
        }


        if (
            !sw ||
            !sh ||
            sw <= 0 ||
            sh <= 0
        ) {
            throw new Error(
                `잘못된 이미지 크기 ${sw} x ${sh}`
            );
        }


        const crop =
            document.createElement(
                'canvas'
            );

        crop.width = sw;
        crop.height = sh;


        crop
            .getContext('2d')
            .drawImage(
                atlas,

                sx,
                sy,
                sw,
                sh,

                0,
                0,
                sw,
                sh
            );


        const rotated =
            sf.rotated ??
            sf._rotated ??
            false;


        if (!rotated)
            return crop;


        /*
         * 기존 테스트에서 검증한 Cocos atlas rotation 복원
         */

        const output =
            document.createElement(
                'canvas'
            );

        output.width = sh;
        output.height = sw;


        const ctx =
            output.getContext('2d');


        ctx.translate(
            0,
            output.height
        );

        ctx.rotate(
            -Math.PI / 2
        );

        ctx.drawImage(
            crop,
            0,
            0
        );


        return output;
    }


    function canvasToBlob(canvas) {

        return new Promise(
            (resolve, reject) => {

                canvas.toBlob(
                    blob => {

                        if (blob)
                            resolve(blob);
                        else
                            reject(
                                new Error(
                                    'PNG 변환 실패'
                                )
                            );
                    },

                    'image/png'
                );
            }
        );
    }


    /* ============================================================
     * ID 판별
     * ============================================================ */

    function detectItemId(
        category,
        node,
        sf
    ) {

        /*
         * 기지 / 대열
         * 부모 중 숫자 Node가 ID
         */

        if (
            category === 'castle' ||
            category === 'armyLine'
        ) {

            let p = node;

            while (p) {

                if (
                    /^\d+$/.test(
                        p.name || ''
                    )
                ) {

                    return (
                        p.name
                    );
                }

                p = p.parent;
            }
        }


        /*
         * 기지 효과
         */

        if (
            category === 'cityEffect'
        ) {

            const match =
                String(
                    sf?.name || ''
                ).match(
                    /Castle_Effect_(\d+)_pic/i
                );

            if (match)
                return match[1];
        }


        /*
         * 기지 오라
         */

        if (
            category === 'castleHalo'
        ) {

            let match =
                String(
                    sf?.name || ''
                ).match(
                    /Castle_halo_(\d+)_pic/i
                );

            if (match)
                return match[1];


            match =
                String(
                    sf?.name || ''
                ).match(
                    /Castle_Effect_(\d+)_pic/i
                );

            if (match)
                return match[1];
        }


        return '';
    }


    /* ============================================================
     * 아이템 Root
     * ============================================================ */

    function findItemRoot(
        category,
        iconNode
    ) {

        let p =
            iconNode;

        if (
            category === 'castle' ||
            category === 'armyLine'
        ) {

            while (p) {

                if (
                    /^\d+$/.test(
                        p.name || ''
                    )
                ) {
                    return p;
                }

                p = p.parent;
            }
        }


        if (
            category === 'cityEffect'
        ) {

            while (p) {

                if (
                    p.name ===
                    'CastleItem'
                ) {
                    return p;
                }

                p = p.parent;
            }
        }


        if (
            category === 'castleHalo'
        ) {

            while (p) {

                if (
                    p.name ===
                    'CastleHaloItem'
                ) {
                    return p;
                }

                p = p.parent;
            }
        }


        return (
            iconNode.parent ||
            iconNode
        );
    }


    /* ============================================================
     * Label 읽기
     * ============================================================ */

    function collectLabels(root) {

        const result = [];

        walk(
            root,
            node => {

                try {

                    const label =
                        node.getComponent?.(
                            cc.Label
                        );

                    if (
                        label &&
                        String(
                            label.string || ''
                        ).trim()
                    ) {

                        result.push(
                            String(
                                label.string
                            ).trim()
                        );
                    }

                } catch {}
            }
        );

        return result;
    }


    function detectDisplayName(itemRoot, id, cfg) {
        if (!itemRoot) return '';
        const rejected = /^(?:현재 사용|사용 중|사용중|장착 중|장착중|미보유|보유 중|NEW|New|Equipped|In use|Currently used|使用中|装備中)$/i;
        const read = node => {
            const label = node?.getComponent?.(cc.Label);
            const text = String(label?.string || '').trim();
            return text && text !== String(id) && !rejected.test(text) ? text : '';
        };
        let translated = '';
        // Prefer a label explicitly bound to the config's localization key.
        if (cfg?.name) walk(itemRoot, node => {
            if (translated) return;
            if ((node._components || []).some(comp => comp?.langKey === cfg.name)) {
                translated = read(node);
            }
        });
        if (translated) return translated;
        // Known list name node, independent of label length and traversal order.
        const direct = read(itemRoot.getChildByName?.('name'));
        if (direct) return direct;
        let named = '';
        walk(itemRoot, node => {
            if (!named && /^(?:name|nameLabel|labelName|skinName|skinNameLabel)$/i.test(node.name || '')) {
                named = read(node);
            }
        });
        return named;
    }

    function looksLikeConfig(obj) {

        if (
            !obj ||
            typeof obj !== 'object' ||
            Array.isArray(obj)
        ) {
            return false;
        }


        const keys =
            Object.keys(obj);


        return (
            'id' in obj &&
            (
                'name' in obj ||
                'equip_buff' in obj ||
                'own_buff' in obj ||
                'icon' in obj ||
                'pic' in obj ||
                'anim' in obj ||
                'prefab' in obj ||
                'is_show' in obj
            )
        );
    }


    function idEqual(a, b) {

        return (
            String(a) ===
            String(b)
        );
    }


    function findConfigInObject(
        source,
        id,
        depth = 0,
        visited = new WeakSet()
    ) {

        if (
            !source ||
            typeof source !== 'object'
        ) {
            return null;
        }


        if (
            depth > 4
        ) {
            return null;
        }


        if (
            visited.has(source)
        ) {
            return null;
        }


        visited.add(source);


        if (
            looksLikeConfig(source) &&
            idEqual(
                source.id,
                id
            )
        ) {

            return source;
        }


        if (
            source instanceof Node ||
            source instanceof Element
        ) {
            return null;
        }


        const skipKeys =
            new Set([
                'node',
                '_node',
                'parent',
                '_parent',
                'children',
                '_children',
                'spriteFrame',
                '_spriteFrame',
                '_texture',
                'texture',
                '_sgNode'
            ]);


        let keys;

        try {
            keys =
                Object.keys(source);
        } catch {
            return null;
        }


        for (
            const key
            of keys
        ) {

            if (
                skipKeys.has(key)
            ) {
                continue;
            }


            let value;

            try {
                value =
                    source[key];
            } catch {
                continue;
            }


            if (
                !value ||
                typeof value !==
                    'object'
            ) {
                continue;
            }


            if (
                Array.isArray(value)
            ) {

                for (
                    const child
                    of value
                ) {

                    if (
                        !child ||
                        typeof child !==
                            'object'
                    ) {
                        continue;
                    }


                    const found =
                        findConfigInObject(
                            child,
                            id,
                            depth + 1,
                            visited
                        );

                    if (found)
                        return found;
                }

                continue;
            }


            const found =
                findConfigInObject(
                    value,
                    id,
                    depth + 1,
                    visited
                );

            if (found)
                return found;
        }


        return null;
    }


    function sanitizeObject(
        value,
        depth = 0,
        visited = new WeakSet()
    ) {

        if (
            value === null ||
            value === undefined
        ) {
            return value ?? null;
        }


        if (
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean'
        ) {
            return value;
        }


        if (
            typeof value === 'function'
        ) {
            return undefined;
        }


        if (
            depth > 6
        ) {
            return undefined;
        }


        if (
            typeof value !== 'object'
        ) {
            return undefined;
        }


        if (
            visited.has(value)
        ) {
            return undefined;
        }


        visited.add(value);


        if (
            Array.isArray(value)
        ) {

            return value
                .map(
                    item =>
                        sanitizeObject(
                            item,
                            depth + 1,
                            visited
                        )
                )
                .filter(
                    item =>
                        item !==
                        undefined
                );
        }


        const out = {};


        for (
            const key
            of Object.keys(value)
        ) {

            if (
                key === 'node' ||
                key === '_node' ||
                key === 'parent' ||
                key === 'children' ||
                key === '_components'
            ) {
                continue;
            }


            let child;

            try {
                child =
                    value[key];
            } catch {
                continue;
            }


            const cleaned =
                sanitizeObject(
                    child,
                    depth + 1,
                    visited
                );


            if (
                cleaned !==
                undefined
            ) {
                out[key] =
                    cleaned;
            }
        }


        return out;
    }


    /* ============================================================
     * Buff 파싱
     * ============================================================ */

    function parseBuffString(
        string
    ) {

        if (!string)
            return [];


        return String(string)
            .split('|')
            .map(
                part =>
                    part.trim()
            )
            .filter(Boolean)
            .map(
                part => {

                    const fields =
                        part.split(',');


                    return {

                        buffId:
                            Number(
                                fields[0]
                            ),

                        rawValue:
                            fields[1] !==
                            undefined
                                ? Number(
                                    fields[1]
                                )
                                : null,

                        detail:
                            fields[2] ??
                            null,

                        raw:
                            part
                    };
                }
            );
    }


    function splitBuffText(text) {

        if (!text)
            return {
                name: '',
                value: ''
            };


        const match =
            String(text)
                .trim()
                .match(
                    /^(.*?)(\+\s*[-\d,.]+(?:\.\d+)?%?)$/
                );


        if (!match) {

            return {
                name:
                    String(text)
                        .trim(),

                value: ''
            };
        }


        return {

            name:
                match[1]
                    .trim(),

            value:
                match[2]
                    .replace(
                        /\s+/g,
                        ''
                    )
        };
    }


    /* ============================================================
     * 임시 Buff Container
     * ============================================================ */

    function createTempBuffNode() {

        const parent =
            new cc.Node(
                'TW_TEMP_PARENT'
            );

        const content =
            new cc.Node(
                'TW_TEMP_CONTENT'
            );

        parent.addChild(
            content
        );

        return {
            parent,
            content
        };
    }


    function readBuffChildren(
        content
    ) {

        const result = [];


        for (
            const child
            of content.children || []
        ) {

            const texts =
                collectLabels(
                    child
                )
                .filter(Boolean);


            if (!texts.length)
                continue;


            result.push(
                texts.join(' ')
                    .replace(
                        /\s+/g,
                        ' '
                    )
                    .trim()
            );
        }


        return result;
    }


    function findController(category, root) {
        const matches = comp => comp && (
            category === 'castle' ? typeof comp.getSkinCfg === 'function' && typeof comp.refreshBuffContent === 'function' :
            category === 'armyLine' ? typeof comp.initcontent === 'function' && typeof comp.onSelectChange === 'function' :
            category === 'cityEffect' ? typeof comp.initEffectContent === 'function' && typeof comp.onSelectChange === 'function' :
            typeof comp.initHaloCfg === 'function' && typeof comp.addBuffItemToParent === 'function'
        );
        let found = null;
        // The castle controller lives ABOVE skinNode, not inside its subtree.
        for (let node = root; node && !found; node = node.parent) {
            found = (node._components || []).find(matches) || null;
        }
        if (!found) walk(root, node => {
            if (!found) found = (node._components || []).find(matches) || null;
        });
        if (!found && category === 'castle' && matches(window.__towerController)) found = window.__towerController;
        if (found) state.controllers[category] = found;
        return found;
    }

    function validConfig(cfg, id) {
        return cfg && idEqual(cfg.id, id) && typeof cfg.equip_buff === 'string' && typeof cfg.own_buff === 'string';
    }

    function captureTableConfig(category, id, controller) {
        // Verified game functions fetch the public table row before assigning these fields.
        // Run ONLY that prefix on an isolated receiver and stop at the assignment.
        // No selection changes, live controller writes, UI updates or network calls.
        const fields = { armyLine: '_skincfg', cityEffect: '_effectCfg', castleHalo: '_curHaloCfg' };
        const field = fields[category];
        const method = category === 'castleHalo' ? 'selectHaloId' : 'onSelectChange';
        const fn = controller?.[method];
        if (!field || typeof fn !== 'function') return null;
        const source = Function.prototype.toString.call(fn);
        if (!source.includes('getTableDataById') || !source.includes(field)) return null;
        let captured = null;
        const stop = {};
        const receiver = Object.assign(Object.create(null), {
            content: { childrenCount: 1, children: [{ name: String(id) }] },
            selectIdx: 0, _skinId: Number(id), _effectId: Number(id), _curHaloId: Number(id),
        });
        const probe = new Proxy(receiver, {
            get(target, key) {
                if (Object.prototype.hasOwnProperty.call(target, key)) return target[key];
                throw new Error(`Config lookup prefix changed: ${category}.${String(key)}`);
            },
            set(target, key, value) {
                if (key === field && value != null) {
                    if (validConfig(value, id)) captured = value;
                    throw stop;
                }
                target[key] = value;
                return true;
            },
        });
        try { fn.call(probe, category === 'castleHalo' ? Number(id) : false); }
        catch (error) { if (error !== stop) warn('Config lookup:', category, id, error.message); }
        return captured;
    }

    function findConfig(category, id, itemRoot, controller) {
        if (category === 'castle' && controller?.getSkinCfg) {
            try {
                const cfg = controller.getSkinCfg(Number(id), false);
                if (validConfig(cfg, id)) return cfg;
            } catch (error) { warn('getSkinCfg:', id, error.message); }
        }
        if (category === 'castleHalo') {
            for (const entry of controller?._dataList || []) {
                const cfg = entry?.cfg || entry;
                if (validConfig(cfg, id)) return cfg;
            }
        }
        const captured = captureTableConfig(category, id, controller);
        if (captured) return captured;
        for (const comp of itemRoot?._components || []) {
            const cfg = findConfigInObject(comp, id);
            if (validConfig(cfg, id)) return cfg;
        }
        return null;
    }

    const localizedBuffCache = new Map();
    let haloDecoder;
    function rememberHalo() {
        const h = findController('castleHalo', findCategoryRoot('castleHalo'));
        if (h?.buffItem && typeof h.addBuffItemToParent === 'function') {
            haloDecoder = {buffItem:h.buffItem, addBuffItemToParent:h.addBuffItemToParent};
        }
        return haloDecoder;
    }

    async function renderOneBuff(raw) {
        const halo = haloDecoder || rememberHalo();
        if (!halo?.buffItem || typeof halo.addBuffItemToParent !== 'function') {
            throw new Error('기지 오라 탭을 한 번 열어 효과 설명 렌더러를 로드한 뒤 다시 시도하세요.');
        }
        const temp = createTempBuffNode();
        try {
            // The game's common EFFECTBUFF decoder handles localization and value_type.
            // One buff at a time prevents skipped IDs from shifting text onto another buff.
            halo.addBuffItemToParent.call({ buffItem: halo.buffItem }, [raw.raw], temp.content);
            const child = temp.content.children?.[0];
            const component = child?.getComponent?.('BuffLabelComponent');
            const labels = component?.labelArr;
            const name = String(labels?.[0]?.string || '').trim();
            const value = String(labels?.[1]?.string || '').trim();
            if (!name) {
                return { ...raw, name: '', value: '', text: '', resolved: false,
                    resolutionError: '공통 EFFECTBUFF 렌더러에서 설명을 얻지 못함' };
            }
            return { ...raw, name, value, text: [name, value].filter(Boolean).join(' '), resolved: true };
        } finally {
            temp.parent.destroy();
        }
    }

    async function decodeBuffs(value) {
        const result = [];
        for (const raw of parseBuffString(value)) {
            if (!Number.isFinite(raw.buffId) || !Number.isFinite(raw.rawValue)) {
                throw new Error(`잘못된 효과 데이터: ${raw.raw}`);
            }
            if (!localizedBuffCache.has(raw.raw)) {
                const promise = renderOneBuff(raw).catch(error => { localizedBuffCache.delete(raw.raw); throw error; });
                localizedBuffCache.set(raw.raw, promise);
            }
            result.push({ ...await localizedBuffCache.get(raw.raw) });
        }
        return result;
    }

    function filterDisplayedOwnBuffs(category, id, value) {
        const suppressed = [];
        const parts = String(value || '').split('|').filter(Boolean).filter(part => {
            // Exact exception present in the supplied castle refreshBuffContent source.
            if (category === 'castle' && Number(id) === 1790000 && Number(part.split(',')[0]) === 990432) {
                suppressed.push({ field: 'ownBuff', buffId: 990432, raw: part,
                    reason: '게임의 크리스탈 오두막 보유 효과 표시 제외 조건' });
                return false;
            }
            return true;
        });
        return { value: parts.join('|'), suppressed };
    }

    async function buildExportRecord(item) {
        const controller = findController(item.category, findCategoryRoot(item.category));
        const cfg = findConfig(item.category, item.id, item.itemRoot, controller);
        if (!cfg) throw new Error(`${item.categoryName} ${item.name} (${item.id}): 공용 설정 조회 실패`);
        item.config = cfg;
        item.controller = controller;
        // Resolve before serializing metadata; image failures remain separately reported.
        try { await itemToCanvas(item); }
        catch (error) { item.imageLoadError = String(error.message || error); }
        let own = cfg.own_buff;
        let ownBuffSourceId = cfg.id;
        // Verified castle behavior: variants can inherit the base skin's collection effects.
        if (item.category === 'castle' && own === '' && cfg.change_group) {
            const inherited = findConfig('castle', cfg.change_group, null, controller);
            if (!inherited) throw new Error(`보유 효과 원본 조회 실패: ${cfg.change_group}`);
            own = inherited.own_buff;
            ownBuffSourceId = inherited.id;
        }
        return {
            id: /^\d+$/.test(item.id) ? Number(item.id) : item.id,
            name: detectDisplayName(item.itemRoot, item.id, cfg) || item.name || cfg.displayName || cfg.name || '', nameKey: cfg.name || '', image: item.image, spriteFrame: item.spriteFrame,
            equipBuff: await decodeBuffs(cfg.equip_buff),
            ownBuff: await decodeBuffs(filterDisplayedOwnBuffs(item.category, cfg.id, own).value),
            suppressedEffects: filterDisplayedOwnBuffs(item.category, cfg.id, own).suppressed,
            ownBuffSourceId, raw: sanitizeObject(cfg),
        };
    }

    function diagnoseCatalog() {
        const root = findCategoryRoot('castle');
        const controller = findController('castle', root);
        const children = controller?.castleContent?.children || [];
        const listIds = children.map(node => node.name).filter(name => /^\d+$/.test(name || ''));
        const poolIds = Object.values(controller?._SkinItemPool || {}).map(node => node?.name).filter(name => /^\d+$/.test(name || ''));
        const exportedIds = (state.items.castle || []).map(item => String(item.id));
        const data = { version: VERSION, rootFound: Boolean(root), controllerFound: Boolean(controller),
            listNodeCount: children.length, listIds, poolIds, exportedIds,
            distinctListCount: new Set(listIds).size, collectedCount: exportedIds.length,
            missingFromExport: [...new Set([...listIds,...poolIds])].filter(id => !exportedIds.includes(id)) };
        console.log('[TopWarAppearance] 기지 목록 진단', data);
        return data;
    }

    function completeCastleCatalog(controller, result) {
        const byId = new Map(result.map(item => [String(item.id), item]));
        const roots = new Map();
        // The list item ID exists before its icon/SpriteFrame finishes loading.
        for (const node of controller?.castleContent?.children || []) {
            if (/^\d+$/.test(node.name || '')) roots.set(String(node.name), node);
        }
        for (const node of Object.values(controller?._SkinItemPool || {})) {
            if (/^\d+$/.test(node?.name || '')) roots.set(String(node.name), node);
        }
        const previous = [...priorCastleCatalog, ...(state.items.castle || [])];
        const candidates = new Map(previous.map(item => [String(item.id), { id: String(item.id), previous: item }]));
        for (const [id, node] of roots) candidates.set(id, { id, node });
        for (const { id, node, previous: old } of candidates.values()) {
            if (byId.has(id)) continue;
            const config = findConfig('castle', id, node || null, controller);
            if (!config) continue;
            const icon = node ? findNodeByNames(node, CATEGORY.castle.iconNames) : null;
            const sf = getSpriteFrame(icon);
            const info = getSpriteInfo(sf);
            byId.set(id, {
                category: 'castle', categoryName: CATEGORY.castle.name, folder: 'castle', id,
                name: detectDisplayName(node, id, config) || old?.name || config.displayName || config.name || '',
                nameKey: config.name || '', image: 'images/' + id + '.png',
                spriteFrame: info?.name || '', rotated: info?.rotated || false,
                textureUrl: info?.textureUrl || '', sf, node: icon, itemRoot: node || null,
                controller, config, path: 'castleContent/' + id,
            });
        }
        return [...byId.values()];
    }

    async function settleCastleCatalog() {
        let count = -1, stable = 0;
        // Allow the game's frame-task list construction to finish before export.
        for (let attempt = 0; attempt < 24; attempt++) {
            checkpoint();
            const current = scanCategory('castle').length;
            stable = current === count ? stable + 1 : 0;
            count = current;
            if (stable >= 4 && current > 0) return;
            await new Promise(resolve => setTimeout(resolve, 250));
        }
    }

    // Capture lazy icons while this tab is still active. Never use a badge or lock as an icon.
    async function collectVisibleRows(key, rows) {
        const cfg = CATEGORY[key];
        const root = findCategoryRoot(key);
        let content = root;
        for (const name of ['allTowerNode','view','content'])
            content = content?.children?.find(child => child.name === name);
        if (!content) return;
        const scroll = cc.ScrollView && content.parent?.parent?.getComponent?.(cc.ScrollView);
        const initial = scroll?.getScrollOffset?.();
        const children = (content.children || []).filter(child => child.active !== false);
        const byId = new Map(state.items[key].map(item => [String(item.id),item]));
        const rowItems = new Map();
        for (const item of byId.values()) {
            let parent = item.node;
            while (parent && parent.parent !== content) parent = parent.parent;
            if (parent) rowItems.set(parent,item);
        }
        function sample() {
            for (const [index,row] of children.entries()) {
                let icon, score = -1;
                walk(row,(node,path)=>{
                    const sf = getSpriteFrame(node);
                    if (!sf || /lock|badge|redpoint|select|background|checkmark/i.test(path)) return;
                    const rank = /^(icon|iconSp|spIcon|itemIcon|imgIcon)$/i.test(node.name) ? 4 :
                        /icon|preview|picture/i.test(node.name) ? 3 :
                        /maskNode\//i.test(path) && !/^(bg|mask|frame)$/i.test(node.name) ? 2 : 0;
                    if (rank && rank > score) { icon=node; score=rank; }
                });
                const frame = getSpriteFrame(icon);
                const match = rowItems.get(row);
                const id = String(match?.id || detectItemId(key,icon,frame) ||
                    (/^\d+$/.test(row.name) ? row.name : '') || frame?.name?.match(/_(\d+)(?:_pic)?$/i)?.[1] || 'row-'+index);
                const item = match || byId.get(id) || {id,category:key,categoryName:cfg.name,
                    folder:cfg.folder,itemRoot:row,name:rows[index]?.name || row.name,image:'images/'+id+'.png'};
                if (frameReady(frame) && !frameReady(item.sf)) {
                    item.node=icon;
                    item.sf=retainFrame(frame);
                    item.spriteFrame=frame.name;
                }
                if (!item.node && icon) item.node=icon;
                rowItems.set(row,item);
                byId.set(id,item);
            }
        }
        sample();
        const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
        const unresolved = () => [...byId.values()].some(item => !frameReady(item.sf));
        try {
            if (unresolved() && scroll?.scrollToPercentVertical && initial && scroll.getMaxScrollOffset?.().y > 0) {
                const steps = Math.min(100,Math.ceil(scroll.getMaxScrollOffset().y / Math.max(1,content.parent.height * 0.7)));
                for (let i=0;i<=steps && unresolved();i++) {
                    checkpoint();
                    scroll.scrollToPercentVertical(1-i/steps,0);
                    await delay(240);
                    sample();
                }
            }
            for (let i=0;i<5 && unresolved();i++) {
                checkpoint();
                await delay(200);
                sample();
            }
        } finally {
            if (initial && scroll.scrollToOffset) scroll.scrollToOffset(initial,0);
        }
        // Late-loading sprites may have had only a temporary row number at first.
        const resolved = [];
        for (const item of byId.values()) {
            if (/^row-/.test(item.id)) {
                const frame = item.spriteFrame || item.sf?.name || '';
                let id = key === 'cityEffect' && /^Castle_Effect_(\d+)_pic$/i.exec(frame)?.[1];
                if (key === 'march' || key === 'guard') {
                    if (!frame && item.name?.trim() === '\uD6A8\uACFC \uC5C6\uC74C') continue;
                    if (frame) {
                        // Stable asset key for named sprites without numeric game IDs.
                        const bytes = new TextEncoder().encode(cfg.folder+'/'+frame);
                        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
                        id = String(600000000000000 + hash.slice(0,6).reduce((n,x)=>n*256+x,0));
                        item.assetKeySource = frame;
                    }
                }
                if (id) {
                    item.id = id;
                    item.image = 'images/'+id+'.png';
                }
            }
            resolved.push(item);
        }
        state.items[key]=resolved;
    }

    function scanCategory(key) {

        const cfg =
            CATEGORY[key];


        const root =
            findCategoryRoot(
                key
            );


        if (!root) {

            // A temporarily closed tab must not erase an already collected category.

            warn(
                `${cfg.name}: 노드가 로드되지 않았습니다.`
            );

            return state.items[key] || [];
        }


        const controller =
            findController(
                key,
                root
            );


        let result = [];
        const seen = new Set();


        walk(
            root,

            (
                node,
                path
            ) => {

                if (
                    !cfg.iconNames
                        .includes(
                            node.name
                        )
                ) {
                    return;
                }


                /*
                 * DetailNode 제외
                 */

                if (
                    /DetailNode/i
                        .test(path)
                ) {
                    return;
                }


                /*
                 * 실제 목록에서만
                 */

                if (
                    !/allTowerNode/i
                        .test(path)
                ) {
                    return;
                }


                const sf =
                    getSpriteFrame(
                        node
                    );

                if (!sf && key !== 'castle' && key !== 'armyLine') return;


                const id =
                    detectItemId(
                        key,
                        node,
                        sf
                    );


                if (id === '') return;
                const spriteInfo = getSpriteInfo(sf) || { name: '', rotated: false, textureUrl: '' };


                const unique = String(id);


                if (
                    seen.has(unique)
                ) {
                    return;
                }

                seen.add(unique);


                const itemRoot =
                    findItemRoot(
                        key,
                        node
                    );


                const rawConfig =
                    findConfig(
                        key,
                        id,
                        itemRoot,
                        controller
                    );


                const displayName =
                    detectDisplayName(
                        itemRoot,
                        id,
                        rawConfig
                    );


                result.push({

                    category:
                        key,

                    categoryName:
                        cfg.name,

                    folder:
                        cfg.folder,

                    id:
                        String(id),

                    name:
                        displayName ||
                        rawConfig?.displayName ||
                        rawConfig?.name ||
                        '',

                    nameKey:
                        rawConfig?.name ||
                        '',

                    image:
                        `images/${String(id || spriteInfo.name)}.png`,

                    spriteFrame:
                        spriteInfo.name,

                    rotated:
                        spriteInfo.rotated,

                    textureUrl:
                        spriteInfo.textureUrl,

                    path,

                    sf,

                    node,

                    itemRoot,

                    controller,

                    config:
                        rawConfig
                });
            }
        );


        if (key === 'castle') result = completeCastleCatalog(controller, result);

        result.sort(
            (a, b) => {

                const an =
                    Number(a.id);

                const bn =
                    Number(b.id);


                if (
                    Number.isFinite(an) &&
                    Number.isFinite(bn)
                ) {

                    return (
                        bn - an
                    );
                }


                return (
                    String(a.id)
                        .localeCompare(
                            String(b.id)
                        )
                );
            }
        );


        state.items[key] =
            result;


        log(
            `${cfg.name}: ${result.length}개`
        );


        return result;
    }

    const te = new TextEncoder();
  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n=0;n<256;n++) {let a=n; for (let i=0;i<8;i++) a=(a&1)?0xedb88320^(a>>>1):(a>>>1); table[n]=a>>>0;}
    return table;
  })();
  function crc32(bytes) {let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;}
  function u16(d,i,v) {d.setUint16(i,v,true);}
  function u32(d,i,v) {d.setUint32(i,v>>>0,true);}
  async function makeZip(files) {
    const chunks=[], catalog=[];
    let pointer=0;
    const today=new Date(), yr=Math.max(1980,Math.min(2107,today.getFullYear()));
    const dd=((yr-1980)<<9)|((today.getMonth()+1)<<5)|today.getDate();
    const tt=(today.getHours()<<11)|(today.getMinutes()<<5)|Math.floor(today.getSeconds()/2);
    for (const [name,data] of files) {
      checkpoint(); const filename=te.encode(name);
      const bytes=data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) :
        typeof data==='string' ? te.encode(data) : data;
      if (bytes.length>0xffffffff || pointer+bytes.length+filename.length+30>0xffffffff)
        throw new Error('ZIP 파일이 4GB 제한을 초과했습니다.');
      const crc=crc32(bytes);
      const hdr=new Uint8Array(30+filename.length), h=new DataView(hdr.buffer);
      u32(h,0,0x04034b50);u16(h,4,20);u16(h,6,0x800);u16(h,8,0);
      u16(h,10,tt);u16(h,12,dd);u32(h,14,crc);u32(h,18,bytes.length);
      u32(h,22,bytes.length);u16(h,26,filename.length);u16(h,28,0);
      hdr.set(filename,30);chunks.push(hdr,bytes);
      catalog.push({filename,crc,size:bytes.length,offset:pointer});
      pointer+=hdr.length+bytes.length;
    }
    const centralStart=pointer;
    for(const item of catalog) {
      const hdr=new Uint8Array(46+item.filename.length),h=new DataView(hdr.buffer);
      u32(h,0,0x02014b50);u16(h,4,20);u16(h,6,20);u16(h,8,0x800);
      u16(h,10,0);u16(h,12,tt);u16(h,14,dd);u32(h,16,item.crc);
      u32(h,20,item.size);u32(h,24,item.size);u16(h,28,item.filename.length);
      u16(h,30,0);u16(h,32,0);u16(h,34,0);u16(h,36,0);
      u32(h,38,0);u32(h,42,item.offset);hdr.set(item.filename,46);
      chunks.push(hdr);pointer+=hdr.length;
    }
    const tail=new Uint8Array(22),t=new DataView(tail.buffer);
    u32(t,0,0x06054b50);u16(t,4,0);u16(t,6,0);u16(t,8,catalog.length);
    u16(t,10,catalog.length);u32(t,12,pointer-centralStart);u32(t,16,centralStart);
    u16(t,20,0);chunks.push(tail);
    return new Blob(chunks,{type:'application/zip'});
  }
    setStatus('외관 목록 확인 중');

    const files = new Map();
    const index = {version:1, generatedAt:new Date().toISOString(), categories:{}, total:0};
    const report = {exporterVersion:VERSION, generatedAt:index.generatedAt, castleCatalog:{missingFromExport:[]}, tabFailures:[],
        missingCategories:[], shortfalls:[], imageFailures:[], metadataFailures:[], unresolvedEffects:[]};
    const json = (path, value) => files.set('apperance/'+path, JSON.stringify(value,null,2));
    // The game loads the shared buff prefab only when the halo tab opens.
    const ordered = Object.values(CATEGORY).sort((a,b)=>Number(b.key==='castleHalo')-Number(a.key==='castleHalo'));
    for (const {key,folder,name} of ordered) {
        const toggle = {castle:'toggle1',armyLine:'toggle3',cityEffect:'toggle4',transport:'toggle5',march:'toggle6',guard:'toggle7',castleHalo:'toggle10'}[key];
        setStatus(name+' 목록 확인 중');
        let data;
        state.items[key] = [];
        try {
            data = await activate?.(toggle, name);
            if (activate && key === 'castleHalo') {
                for (let i=0; i<30 && !rememberHalo(); i++) {
                    checkpoint();
                    await new Promise(resolve=>setTimeout(resolve,100));
                }
            }
            checkpoint();
            if (key === 'castle') await settleCastleCatalog();
            else if (!CATEGORY[key].basic || !activate) scanCategory(key);
            if (activate) await collectVisibleRows(key, data.items || []);
            if (key === 'castle') report.castleCatalog = diagnoseCatalog();
        } catch (error) {
            checkpoint();
            report.tabFailures.push({name,reason:error.message});
        }
        const items = state.items[key], records = [];
        if (!items.length) report.missingCategories.push(name);
        const emptyOptions = ['march','guard'].includes(key) ? (data?.items || []).filter(r=>r.name?.trim()==='\uD6A8\uACFC \uC5C6\uC74C').length : 0;
        const expected = (data?.items?.length ?? data?.count ?? counts[toggle] ?? 0) - emptyOptions;
        if (expected > items.length) report.shortfalls.push({name,expected,found:items.length});
        let saved = 0;
        for (const item of items) {
            if (records.length % 8 === 0) await new Promise(resolve => setTimeout(resolve,0));
            setStatus(name+' '+(records.length+1)+'/'+items.length);
            const info = {category:folder, id:item.id, name:item.name};
            let record;
            try {
                record = CATEGORY[key].basic
                    ? {id:item.id,name:item.name,spriteFrame:item.spriteFrame,ownBuff:[],equipBuff:[]}
                    : await buildExportRecord(item);
                for (const field of ['ownBuff','equipBuff']) {
                    for (const buff of record[field]) if (buff.resolved === false)
                        report.unresolvedEffects.push({...info,field,buff});
                }
            } catch (error) {
                report.metadataFailures.push({...info,reason:error.message});
                record = {...info, spriteFrame:item.spriteFrame, metadataError:error.message};
            }
            checkpoint();
            const path = 'images/'+encodeURIComponent(item.id)+'.png';
            record.image = path;
            try {
                const canvas = await itemToCanvas(item);
                const ctx = canvas.getContext?.('2d');
                if (ctx && !ctx.getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=> i%4===3 && v))
                    throw new Error('완전히 투명한 이미지');
                const png = await canvasToBlob(canvas);
                record.spriteFrame = item.spriteFrame;
                if (!png?.size) throw new Error('빈 PNG');
                files.set('apperance/'+folder+'/'+path,png);
                saved++;
            } catch (error) {
                record.image = null;
                report.imageFailures.push({...info,reason:error.message,attemptedPaths:item.imageLoadPaths});
            }
            records.push(record);
        }
        index.total += items.length;
        index.categories[folder] = {name,data:folder+'/data.json',count:items.length,expected,saved};
        json(folder+'/data.json',{category:folder,name,generatedAt:index.generatedAt,count:items.length,items:records});
    }
    checkpoint();
    index.imageFailureCount = report.imageFailures.length;
    index.unresolvedEffectCount = report.unresolvedEffects.length;
    const saved = index.total-index.imageFailureCount;
    if (!saved) throw new Error('저장 가능한 이미지 없음 · '+(report.imageFailures[0]?.reason || report.missingCategories.join(', ')));
    const missing = report.castleCatalog.missingFromExport.length;
    const ok = !report.tabFailures.length && !report.shortfalls.length && !index.imageFailureCount && !missing && !report.missingCategories.length;
    const qualityOk = ok && !report.metadataFailures.length && !index.unresolvedEffectCount;
    const reason = [...report.tabFailures.map(row => row.reason),report.missingCategories.join(', '),
        ...report.shortfalls.map(row => row.name+' '+row.found+'/'+row.expected), missing && '기지 누락 '+missing,
        index.imageFailureCount && '이미지 실패 '+index.imageFailureCount,
        report.metadataFailures.length && '정보 실패 '+report.metadataFailures.length,
        index.unresolvedEffectCount && '효과 미해석 '+index.unresolvedEffectCount].filter(Boolean).join(' · ');
    json('index.json',index);
    json('export-report.json',{...report,ok,qualityOk,reason,imageFailureCount:index.imageFailureCount,unresolvedEffectCount:index.unresolvedEffectCount});
    onFiles?.(files);
    setStatus('ZIP 생성 중');
    const blob = await makeZip(files);
    checkpoint();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'apperance.zip';
    document.body.appendChild(link);
    try { link.click(); } finally {
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    return {...index,ok,qualityOk,reason,saved,filename:link.download,missingCategories:report.missingCategories,
        metadataFailureCount:report.metadataFailures.length,missingCastleCount:missing};
};
