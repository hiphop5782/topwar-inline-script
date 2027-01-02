// ==UserScript==
// @name TopWar Automation
// @namespace https://github.com/hiphop5782/topwar-inline-script
// @version 0.3.80
// @match https://*.topwargame.com/*
// @match https://*.topwarapp.com/*
// @run-at document-end
// @grant none
// @noframes
// @updateURL https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/unified/dist/topwar-automation.user.js
// @downloadURL https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/unified/dist/topwar-automation.user.js
// ==/UserScript==
(()=>{
if(window.TOPWAR||window.__TOPWAR_ALLINONE_STARTED__||window.__TOPWAR_EARLY_SOCKET_V1__||window.__TW_AUTOMATION_ONLY__)return;
window.__TW_AUTOMATION_ONLY__=true;
(() => {
    'use strict';
    const installation = {};
    try {

    /* ============================================================
     * TopWar Navigation Controller
     * v0.4.0
     *
     * 상태
     * - BASE
     * - WORLD
     * - WORLD_MINIMAP
     * - WORLD_MAP
     *
     * UI 버튼
     * - 기지
     * - 월드
     * - 월드맵
     *
     * WORLD_MINIMAP은 내부 중간 상태
     * ============================================================ */

    const VERSION = '0.4.1-integrated';

    const UI_ID = 'topwar-nav-v040';
    const STYLE_ID = 'topwar-nav-v040-style';

    const WATCH_INTERVAL = 250;


    /* ============================================================
     * STATE
     * ============================================================ */

    const STATE = Object.freeze({

        BASE:
            'BASE',

        WORLD:
            'WORLD',

        WORLD_MINIMAP:
            'WORLD_MINIMAP',

        WORLD_MAP:
            'WORLD_MAP',

        UNKNOWN:
            'UNKNOWN'
    });


    /* ============================================================
     * 실제 확인된 경로
     * ============================================================ */

    const PATH = Object.freeze({

        MINIMAP:
            'NWorldMap/UICanvas/WorldMapUIWrapper/NWorldMapUI/' +
            'leftTopNode/leftMoveNode/minimapNode/infoNode/MinimapBtn',

        WORLD_MAP:
            'NWorldMap/UICanvas/PopLayer/UIFrameNone/CONTENT/' +
            'NWorldMinimap3D/UINodeNormal/worldmapBtn'
    });


    let watcher = null;

    let moving = false;

    let lastState = null;


    /* ============================================================
     * 기존 버전 제거
     * ============================================================ */

    const previousNav = window.TOPWAR_NAV;
    const uiEvents = new AbortController();
    installation.events = uiEvents;
    let disposed = false;
    let profileBusy = false;
    const runtimeErrors = [];

    /* ============================================================
     * 공통
     * ============================================================ */

    const sleep = ms =>
        new Promise(
            resolve =>
                setTimeout(
                    resolve,
                    Number(ms) || 0
                )
        );


    function scene() {

        try {

            return (
                window.cc
                    ?.director
                    ?.getScene?.()
                || null
            );

        } catch {

            return null;
        }
    }


    function isActive(node) {

        if (!node)
            return false;


        try {

            if (
                node.active === false
            )
                return false;

        } catch {}


        try {

            if (
                node.activeInHierarchy ===
                false
            )
                return false;

        } catch {}


        return true;
    }


    function nodePath(node) {

        const names = [];

        let current =
            node;


        while (current) {

            names.unshift(
                current.name || '?'
            );

            current =
                current.parent;
        }


        return names.join('/');
    }


    function componentName(component) {

        return String(

            component
                ?.__classname__

            ||

            component
                ?.constructor
                ?.name

            ||

            component
                ?.name

            ||

            ''
        );
    }


    function walk(
        root,
        callback
    ) {

        if (!root)
            return;


        const stack =
            [root];

        const visited =
            new Set();


        while (
            stack.length
        ) {

            const node =
                stack.pop();


            if (!node)
                continue;


            if (
                visited.has(node)
            )
                continue;


            visited.add(node);


            callback(node);


            for (
                const child
                of node.children || []
            ) {

                stack.push(
                    child
                );
            }
        }
    }


    /* ============================================================
     * 정확한 direct child 경로 탐색
     * ============================================================ */

    function findDirectPath(path) {

        const root =
            scene();


        if (!root)
            return null;


        const parts =
            String(path)
                .split('/')
                .filter(Boolean);


        if (
            !parts.length
        )
            return null;


        /*
         * 첫 번째 root 이름 검색
         */

        let current =
            null;


        walk(
            root,
            node => {

                if (current)
                    return;


                if (
                    node.name ===
                    parts[0]
                ) {

                    current =
                        node;
                }
            }
        );


        if (!current)
            return null;


        /*
         * 이후는 반드시 direct child
         */

        for (
            let i = 1;
            i < parts.length;
            i++
        ) {

            const name =
                parts[i];


            current =

                current
                    .getChildByName
                    ?.(name)

                ||

                (
                    current.children || []
                ).find(
                    child =>
                        child?.name ===
                        name
                )

                ||

                null;


            if (!current)
                return null;
        }


        return current;
    }


    /* ============================================================
     * 이름으로 Node 찾기
     * ============================================================ */

    function findNodeByName(
        name,
        activeOnly = false
    ) {

        let result =
            null;


        walk(
            scene(),
            node => {

                if (result)
                    return;


                if (
                    node.name !== name
                )
                    return;


                if (
                    activeOnly &&
                    !isActive(node)
                )
                    return;


                result =
                    node;
            }
        );


        return result;
    }


    /* ============================================================
     * Component 찾기
     * ============================================================ */

    function findComponent(
        name,
        activeOnly = false
    ) {

        let result =
            null;


        walk(
            scene(),
            node => {

                if (result)
                    return;


                if (
                    activeOnly &&
                    !isActive(node)
                )
                    return;


                /*
                 * getComponent(name)
                 */

                try {

                    const direct =
                        node.getComponent?.(
                            name
                        );


                    if (direct) {

                        if (
                            !activeOnly ||
                            isActive(
                                direct.node
                            )
                        ) {

                            result =
                                direct;

                            return;
                        }
                    }

                } catch {}


                /*
                 * _components
                 */

                for (
                    const component
                    of node._components || []
                ) {

                    if (
                        componentName(
                            component
                        ) !==
                        name
                    )
                        continue;


                    if (
                        activeOnly &&
                        !isActive(
                            component.node
                        )
                    )
                        continue;


                    result =
                        component;

                    return;
                }
            }
        );


        return result;
    }


    /* ============================================================
     * Cocos Button 실행
     * ============================================================ */

    function triggerButton(node) {

        if (!node) {

            return {

                ok: false,

                reason:
                    'node 없음'
            };
        }


        /*
         * 1. cc.Button clickEvents
         */

        try {

            const button =
                node.getComponent?.(
                    cc.Button
                );


            if (
                button
                    ?.clickEvents
                    ?.length

                &&

                cc.Component
                    ?.EventHandler
                    ?.emitEvents
            ) {

                const event = {

                    type:
                        'click',

                    target:
                        node,

                    currentTarget:
                        node
                };


                cc.Component
                    .EventHandler
                    .emitEvents(
                        button.clickEvents,
                        event
                    );


                return {

                    ok: true,

                    method:
                        'clickEvents',

                    node:
                        node.name,

                    path:
                        nodePath(node)
                };
            }

        } catch (
            error
        ) {

            console.warn(
                '[NAV] clickEvents 실패',
                error
            );
        }


        /*
         * 2. node.emit
         */

        try {

            if (
                typeof node.emit ===
                'function'
            ) {

                node.emit(
                    'click',
                    {
                        type:
                            'click',

                        target:
                            node,

                        currentTarget:
                            node
                    }
                );


                return {

                    ok: true,

                    method:
                        'node.emit',

                    node:
                        node.name,

                    path:
                        nodePath(node)
                };
            }

        } catch (
            error
        ) {

            console.warn(
                '[NAV] node.emit 실패',
                error
            );
        }


        return {

            ok: false,

            reason:
                '실행 가능한 이벤트 없음',

            node:
                node.name,

            path:
                nodePath(node)
        };
    }


    /* ============================================================
     * 상태 신호
     * ============================================================ */

    function getSignals() {

        const serverPanel =
            findComponent(
                'WorldServerListPanel',
                true
            );


        const serverPanelNode =

            serverPanel?.node

            ||

            findNodeByName(
                'WorldServerListPanel',
                true
            );


        const minimapButton =
            findDirectPath(
                PATH.MINIMAP
            );


        const worldmapButton =
            findDirectPath(
                PATH.WORLD_MAP
            );


        const nWorldMap =
            findNodeByName(
                'NWorldMap',
                true
            );


        const minimapRoot =
            findNodeByName(
                'NWorldMinimap3D',
                true
            );


        return {

            serverPanel:
                !!(
                    serverPanelNode &&
                    isActive(
                        serverPanelNode
                    )
                ),

            serverPanelNode,


            minimapButton:
                !!(
                    minimapButton &&
                    isActive(
                        minimapButton
                    )
                ),

            minimapButtonNode:
                minimapButton,


            worldmapButton:
                !!(
                    worldmapButton &&
                    isActive(
                        worldmapButton
                    )
                ),

            worldmapButtonNode:
                worldmapButton,


            minimapRoot:
                !!(
                    minimapRoot &&
                    isActive(
                        minimapRoot
                    )
                ),

            minimapRootNode:
                minimapRoot,


            nWorldMap:
                !!(
                    nWorldMap &&
                    isActive(
                        nWorldMap
                    )
                ),

            nWorldMapNode:
                nWorldMap
        };
    }


    function simplifySignals(s) {

        return {

            serverPanel:
                s.serverPanel,

            minimapButton:
                s.minimapButton,

            worldmapButton:
                s.worldmapButton,

            minimapRoot:
                s.minimapRoot,

            nWorldMap:
                s.nWorldMap
        };
    }


    /* ============================================================
     * 상태 감지
     * ============================================================ */

    function detect() {

        const s =
            getSignals();


        /*
         * 1.
         * WorldServerListPanel
         */

        if (
            s.serverPanel
        ) {

            return {

                state:
                    STATE.WORLD_MAP,

                confidence:
                    1,

                reason:
                    'WorldServerListPanel active',

                signals:
                    simplifySignals(s)
            };
        }


        /*
         * 2.
         * 중간 미니맵
         */

        if (
            s.worldmapButton ||
            s.minimapRoot
        ) {

            return {

                state:
                    STATE.WORLD_MINIMAP,

                confidence:
                    1,

                reason:
                    'NWorldMinimap3D active',

                signals:
                    simplifySignals(s)
            };
        }


        /*
         * 3.
         * 일반 WORLD
         */

        if (
            s.minimapButton
        ) {

            return {

                state:
                    STATE.WORLD,

                confidence:
                    1,

                reason:
                    'MinimapBtn active',

                signals:
                    simplifySignals(s)
            };
        }


        /*
         * 4.
         * 전환중
         */

        if (
            s.nWorldMap
        ) {

            return {

                state:
                    STATE.UNKNOWN,

                confidence:
                    0.4,

                reason:
                    'NWorldMap active but UI not confirmed',

                signals:
                    simplifySignals(s)
            };
        }


        /*
         * 5.
         * BASE
         */

        return {

            state:
                STATE.BASE,

            confidence:
                0.9,

            reason:
                'World UI not active',

            signals:
                simplifySignals(s)
        };
    }


    /* ============================================================
     * 상태 대기
     * ============================================================ */

    async function waitForState(
        target,
        options = {}
    ) {

        const timeout =
            Number(
                options.timeout ??
                12000
            );


        const interval =
            Number(
                options.interval ??
                150
            );


        const stableRequired =
            Number(
                options.stable ??
                2
            );


        const started =
            Date.now();


        let stable = 0;

        let last = null;


        while (
            Date.now() -
            started <
            timeout
        ) {

            last =
                detect();


            if (
                last.state ===
                target
            ) {

                stable++;


                if (
                    stable >=
                    stableRequired
                ) {

                    return {

                        ok: true,

                        state:
                            target,

                        elapsed:
                            Date.now() -
                            started,

                        detected:
                            last
                    };
                }

            } else {

                stable = 0;
            }


            await sleep(
                interval
            );
        }


        return {

            ok: false,

            target,

            elapsed:
                Date.now() -
                started,

            last
        };
    }


    /* ============================================================
     * Button 수집
     * ============================================================ */

    function collectActiveButtons(
        root = scene()
    ) {

        const rows =
            [];


        walk(
            root,
            node => {

                if (
                    !isActive(node)
                )
                    return;


                let button =
                    null;


                try {

                    button =
                        node.getComponent?.(
                            cc.Button
                        );

                } catch {}


                if (!button)
                    return;


                const events =
                    [];


                for (
                    const event
                    of button.clickEvents || []
                ) {

                    events.push(

                        [
                            event?.component,
                            event?.handler,
                            event?.target?.name
                        ]
                            .filter(Boolean)
                            .join(' ')
                    );
                }


                const value =

                    [
                        node.name,
                        nodePath(node),
                        ...events
                    ]

                        .join(' ')

                        .replace(
                            /[^a-zA-Z0-9가-힣]/g,
                            ''
                        )

                        .toLowerCase();


                rows.push({

                    node,

                    button,

                    events,

                    value,

                    path:
                        nodePath(node)
                });
            }
        );


        return rows;
    }


    /* ============================================================
     * BASE 버튼 점수
     * ============================================================ */

    function scoreGoBase(row) {

        const value =
            row.value;


        let score = 0;


        if (
            value.includes('btnhome')
        )
            score += 180;


        if (
            value.includes('gohome')
        )
            score += 180;


        if (
            value.includes('returnbase')
        )
            score += 150;


        if (
            value.includes('backhome')
        )
            score += 150;


        if (
            value.includes('maincity')
        )
            score += 140;


        if (
            value.includes('기지')
        )
            score += 100;


        if (
            value.includes('home')
        )
            score += 100;


        if (
            value.includes('base')
        )
            score += 80;


        if (
            value.includes('city')
        )
            score += 50;


        if (
            value.includes('close')
        )
            score -= 200;


        if (
            value.includes('chat')
        )
            score -= 160;


        if (
            value.includes('share')
        )
            score -= 160;


        if (
            value.includes('guild') ||
            value.includes('alliance')
        )
            score -= 100;


        return score;
    }


    /* ============================================================
     * WORLD 버튼 점수
     * ============================================================ */

    function scoreGoWorld(row) {

        const value =
            row.value;


        let score = 0;


        if (
            value.includes('worldmap')
        )
            score += 190;


        if (
            value.includes('btnworld')
        )
            score += 170;


        if (
            value.includes('btnmap')
        )
            score += 150;


        if (
            value.includes('mapbtn')
        )
            score += 140;


        if (
            value.includes('nworld')
        )
            score += 130;


        if (
            value.includes('월드맵')
        )
            score += 180;


        if (
            value.includes('월드')
        )
            score += 110;


        if (
            value.includes('지도')
        )
            score += 90;


        if (
            value.includes('world')
        )
            score += 70;


        if (
            value.includes('map')
        )
            score += 60;


        if (
            value.includes('chat')
        )
            score -= 240;


        if (
            value.includes('share')
        )
            score -= 160;


        if (
            value.includes('close')
        )
            score -= 180;


        return score;
    }


    /* ============================================================
     * BASE -> WORLD
     * ============================================================ */

    async function baseToWorld(
        options = {}
    ) {

        if (
            detect().state ===
            STATE.WORLD
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        const candidates =

            collectActiveButtons()

                .map(
                    row => ({
                        ...row,

                        score:
                            scoreGoWorld(
                                row
                            )
                    })
                )

                .filter(
                    row =>
                        row.score >=
                        80
                )

                .sort(
                    (a, b) =>
                        b.score -
                        a.score
                );


        if (
            !candidates.length
        ) {

            return {

                ok: false,

                reason:
                    'WORLD 이동 버튼을 찾지 못함'
            };
        }


        const target =
            candidates[0];


        const click =
            triggerButton(
                target.node
            );


        if (
            !click.ok
        ) {

            return {

                ok: false,

                click,

                target
            };
        }


        const verified =
            await waitForState(
                STATE.WORLD,
                {
                    timeout:
                        options.timeout ??
                        12000
                }
            );


        return {

            ok:
                verified.ok,

            click,

            target: {

                node:
                    target.node.name,

                path:
                    target.path,

                score:
                    target.score
            },

            verified
        };
    }


    /* ============================================================
     * WORLD -> BASE
     * ============================================================ */

    async function worldToBase(
        options = {}
    ) {

        if (
            detect().state ===
            STATE.BASE
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        const candidates =

            collectActiveButtons()

                .map(
                    row => ({
                        ...row,

                        score:
                            scoreGoBase(
                                row
                            )
                    })
                )

                .filter(
                    row =>
                        row.score >=
                        80
                )

                .sort(
                    (a, b) =>
                        b.score -
                        a.score
                );


        if (
            !candidates.length
        ) {

            return {

                ok: false,

                reason:
                    'BASE 복귀 버튼을 찾지 못함'
            };
        }


        const target =
            candidates[0];


        const click =
            triggerButton(
                target.node
            );


        if (
            !click.ok
        ) {

            return {

                ok: false,

                click,

                target
            };
        }


        const verified =
            await waitForState(
                STATE.BASE,
                {
                    timeout:
                        options.timeout ??
                        12000
                }
            );


        return {

            ok:
                verified.ok,

            click,

            target: {

                node:
                    target.node.name,

                path:
                    target.path,

                score:
                    target.score
            },

            verified
        };
    }


    /* ============================================================
     * WORLD -> WORLD_MINIMAP
     * ============================================================ */

    async function worldToWorldMinimap(
        options = {}
    ) {

        const current =
            detect();


        if (
            current.state ===
            STATE.WORLD_MINIMAP
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        const minimapButton =
            findDirectPath(
                PATH.MINIMAP
            );


        if (
            !minimapButton ||
            !isActive(
                minimapButton
            )
        ) {

            return {

                ok: false,

                reason:
                    'MinimapBtn을 찾지 못함'
            };
        }


        const click =
            triggerButton(
                minimapButton
            );


        if (
            !click.ok
        ) {

            return {

                ok: false,

                click
            };
        }


        const verified =
            await waitForState(
                STATE.WORLD_MINIMAP,
                {
                    timeout:
                        options.timeout ??
                        7000
                }
            );


        return {

            ok:
                verified.ok,

            click,

            verified
        };
    }


    /* ============================================================
     * WORLD_MINIMAP -> WORLD_MAP
     * ============================================================ */

    async function worldMinimapToWorldMap(options = {}) {
        const deadline = Date.now() + Number(options.timeout ?? 10000);
        let previous = null, readySince = 0, nextTry = 0, attempts = 0;
        let click = null, reason = '미니맵 준비 대기', stable = 0;
        while (Date.now() < deadline) {
            if (disposed || options.signal?.aborted) return { ok:false, reason:'이동 중지' };
            const state = detect().state;
            if (state === STATE.WORLD_MAP) {
                if (++stable >= 2) return {ok:true, alreadyThere:!attempts, attempts, click,
                    verified:{ok:true,state}};
                await sleep(150);
                continue;
            }
            stable = 0;
            if (state !== STATE.WORLD_MINIMAP) {
                if (!attempts) return {ok:false, reason:'미니맵 화면 변경',state};
                previous = null;
                await sleep(200);
                continue;
            }
            const candidates = [];
            // Dialog wrappers can change or be recycled. Only use the live minimap.
            walk(scene(), root => {
                if (root.name !== 'NWorldMinimap3D' || !isActive(root)) return;
                walk(root, node => {
                    if (node.name !== 'worldmapBtn' || !isActive(node)) return;
                    const b = node.getComponent?.(cc.Button);
                    if (b?.enabled === false || b?.enabledInHierarchy === false || b?.interactable === false) return;
                    if (!b?.clickEvents?.some(e => e.handler && e.handler !== 'playSound') &&
                        !node.hasEventListener?.('click')) return;
                    candidates.push(node);
                });
            });
            const target = candidates.length === 1 ? candidates[0] : null;
            if (target !== previous) {
                previous = target;
                readySince = Date.now();
            }
            if (!target) reason = candidates.length ? '월드맵 버튼 중복' : '월드맵 버튼 활성화 대기';
            else if (Date.now() - readySince >= 400 && Date.now() >= nextTry && attempts < 3) {
                attempts++;
                click = triggerButton(target);
                reason = click.ok ? '서버 목록 표시 대기' : '월드맵 버튼 실행 실패';
                nextTry = Date.now() + 2500;
            }
            await sleep(200);
        }
        return {ok:false,reason,attempts,click,verified:{ok:false,state:detect().state}};
    }


    /* ============================================================
     * WORLD -> WORLD_MAP
     * ============================================================ */

    async function worldToWorldMap(
        options = {}
    ) {

        let current =
            detect();


        if (
            current.state ===
            STATE.WORLD_MAP
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        if (
            current.state ===
            STATE.WORLD
        ) {

            const step1 =
                await worldToWorldMinimap(
                    options
                );


            if (
                !step1.ok
            ) {

                return {

                    ok: false,

                    stage:
                        'WORLD_TO_WORLD_MINIMAP',

                    detail:
                        step1
                };
            }
        }


        current =
            detect();


        if (
            current.state ===
            STATE.WORLD_MINIMAP
        ) {

            const step2 =
                await worldMinimapToWorldMap(
                    options
                );


            return step2;
        }


        return {

            ok: false,

            reason:
                'WORLD_MAP 이동 실패',

            current:
                detect()
        };
    }


    /* ============================================================
     * 뒤로가기 후보 찾기
     * ============================================================ */

    function findBackCandidates(
        root,
        options = {}
    ) {

        if (!root)
            return [];


        const candidates =
            [];


        walk(
            root,
            node => {

                if (
                    !isActive(node)
                )
                    return;


                let button =
                    null;


                try {

                    button =
                        node.getComponent?.(
                            cc.Button
                        );

                } catch {}


                if (!button)
                    return;


                const handlers =
                    [];


                for (
                    const event
                    of button.clickEvents || []
                ) {

                    handlers.push({

                        event,

                        component:
                            String(
                                event?.component ||
                                ''
                            ),

                        handler:
                            String(
                                event?.handler ||
                                ''
                            ),

                        targetName:
                            String(
                                event
                                    ?.target
                                    ?.name ||
                                ''
                            )
                    });
                }


                const text =

                    [
                        node.name,
                        nodePath(node),

                        ...handlers.map(
                            h =>
                                `${h.component} ${h.handler} ${h.targetName}`
                        )
                    ]

                        .join(' ')

                        .replace(
                            /[^a-zA-Z0-9가-힣]/g,
                            ''
                        )

                        .toLowerCase();


                let score = 0;


                if (
                    text.includes(
                        'btnback'
                    )
                )
                    score += 10000;


                if (
                    text.includes(
                        'backbtn'
                    )
                )
                    score += 9500;


                if (
                    text.includes(
                        'onclickback'
                    )
                )
                    score += 9000;


                if (
                    text.includes(
                        'onbtnback'
                    )
                )
                    score += 9000;


                if (
                    text.includes(
                        'onback'
                    )
                )
                    score += 8500;


                if (
                    text.includes(
                        'back'
                    )
                )
                    score += 7000;


                if (
                    text.includes(
                        'btnclose'
                    )
                )
                    score += 8000;


                if (
                    text.includes(
                        'closebtn'
                    )
                )
                    score += 7500;


                if (
                    text.includes(
                        'onclickclose'
                    )
                )
                    score += 7300;


                if (
                    text.includes(
                        'onbtnclose'
                    )
                )
                    score += 7300;


                if (
                    text.includes(
                        'onclose'
                    )
                )
                    score += 7000;


                if (
                    text.includes(
                        'close'
                    )
                )
                    score += 5000;


                if (
                    text.includes(
                        'return'
                    )
                )
                    score += 4500;


                /*
                 * 제외
                 */

                if (
                    text.includes(
                        'worldmapbtn'
                    )
                )
                    score -= 30000;


                if (
                    text.includes(
                        'btnsevermap'
                    )
                )
                    score -= 30000;


                if (
                    text.includes(
                        'servermap'
                    )
                )
                    score -= 20000;


                if (
                    text.includes(
                        'transfer'
                    )
                )
                    score -= 10000;


                if (
                    text.includes(
                        'rank'
                    )
                )
                    score -= 8000;


                if (
                    score > 0
                ) {

                    candidates.push({

                        node,

                        button,

                        handlers,

                        score,

                        path:
                            nodePath(node),

                        text
                    });
                }
            }
        );


        candidates.sort(
            (a, b) =>
                b.score -
                a.score
        );


        return candidates;
    }


    /* ============================================================
     * WORLD_MAP -> WORLD_MINIMAP
     * ============================================================ */

    async function worldMapToWorldMinimap(
        options = {}
    ) {

        let current =
            detect();


        if (
            current.state ===
            STATE.WORLD_MINIMAP
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        if (
            current.state !==
            STATE.WORLD_MAP
        ) {

            return {

                ok: false,

                reason:
                    '현재 WORLD_MAP 상태가 아님',

                current
            };
        }


        const panel =
            findComponent(
                'WorldServerListPanel',
                true
            );


        const panelNode =

            panel?.node

            ||

            findNodeByName(
                'WorldServerListPanel',
                true
            );


        if (!panelNode) {

            return {

                ok: false,

                reason:
                    'WorldServerListPanel 없음'
            };
        }


        /*
         * 버튼 우선
         */

        const candidates =
            findBackCandidates(
                panelNode
            );


        console.table(
            candidates.map(
                (row, index) => ({

                    index,

                    score:
                        row.score,

                    node:
                        row.node.name,

                    path:
                        row.path,

                    handlers:
                        row.handlers
                            .map(
                                h =>
                                    `${h.component}.${h.handler}`
                            )
                            .join(' | ')
                })
            )
        );


        for (
            const candidate
            of candidates
        ) {

            const click =
                triggerButton(
                    candidate.node
                );


            if (
                !click.ok
            )
                continue;


            await sleep(
                350
            );


            current =
                detect();


            if (
                current.state ===
                STATE.WORLD_MINIMAP
            ) {

                return {

                    ok: true,

                    method:
                        'button',

                    target: {

                        node:
                            candidate.node.name,

                        path:
                            candidate.path,

                        score:
                            candidate.score
                    },

                    detected:
                        current
                };
            }


            if (
                current.state ===
                STATE.WORLD
            ) {

                return {

                    ok: true,

                    directWorld:
                        true,

                    method:
                        'button',

                    detected:
                        current
                };
            }
        }


        /*
         * component method fallback
         */

        if (panel) {

            const preferred = [

                'onClickBack',
                'onBtnBack',
                'onBack',
                'back',

                'onClickClose',
                'onBtnClose',
                'onClose',
                'close',

                'closePanel',
                'hide'
            ];


            for (
                const methodName
                of preferred
            ) {

                if (
                    typeof panel[
                        methodName
                    ] !==
                    'function'
                )
                    continue;


                try {

                    panel[
                        methodName
                    ]();


                    await sleep(
                        350
                    );


                    current =
                        detect();


                    if (
                        current.state ===
                        STATE.WORLD_MINIMAP
                    ) {

                        return {

                            ok: true,

                            method:
                                `component.${methodName}`,

                            detected:
                                current
                        };
                    }


                    if (
                        current.state ===
                        STATE.WORLD
                    ) {

                        return {

                            ok: true,

                            directWorld:
                                true,

                            method:
                                `component.${methodName}`,

                            detected:
                                current
                        };
                    }

                } catch (
                    error
                ) {

                    console.warn(
                        `[NAV] ${methodName} 실패`,
                        error
                    );
                }
            }
        }


        return {

            ok: false,

            reason:
                'WORLD_MAP 뒤로가기 실패',

            current:
                detect()
        };
    }


    /* ============================================================
     * WORLD_MINIMAP -> WORLD
     * ============================================================ */

    async function worldMinimapToWorld(
        options = {}
    ) {

        let current =
            detect();


        if (
            current.state ===
            STATE.WORLD
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        if (
            current.state !==
            STATE.WORLD_MINIMAP
        ) {

            return {

                ok: false,

                reason:
                    '현재 WORLD_MINIMAP 상태가 아님',

                current
            };
        }


        const minimapRoot =

            findNodeByName(
                'NWorldMinimap3D',
                true
            )

            ||

            findDirectPath(
                'NWorldMap/UICanvas/PopLayer/UIFrameNone/CONTENT/NWorldMinimap3D'
            );


        if (!minimapRoot) {

            return {

                ok: false,

                reason:
                    'NWorldMinimap3D 찾지 못함'
            };
        }


        const candidates =
            findBackCandidates(
                minimapRoot
            );


        console.table(
            candidates.map(
                (row, index) => ({

                    index,

                    score:
                        row.score,

                    node:
                        row.node.name,

                    path:
                        row.path,

                    handlers:
                        row.handlers
                            .map(
                                h =>
                                    `${h.component}.${h.handler}`
                            )
                            .join(' | ')
                })
            )
        );


        for (
            const candidate
            of candidates
        ) {

            const click =
                triggerButton(
                    candidate.node
                );


            if (
                !click.ok
            )
                continue;


            const verified =
                await waitForState(
                    STATE.WORLD,
                    {
                        timeout:
                            options.timeout ??
                            5000,

                        stable:
                            2
                    }
                );


            if (
                verified.ok
            ) {

                return {

                    ok: true,

                    target: {

                        node:
                            candidate.node.name,

                        path:
                            candidate.path,

                        score:
                            candidate.score
                    },

                    click,

                    verified
                };
            }
        }


        /*
         * 상위 PopLayer/UIFrame close 버튼까지 확인
         */

        let parent =
            minimapRoot.parent;


        for (
            let depth = 0;
            depth < 5 &&
            parent;
            depth++
        ) {

            const parentCandidates =
                findBackCandidates(
                    parent
                );


            for (
                const candidate
                of parentCandidates
            ) {

                /*
                 * worldmapBtn 제외
                 */

                if (
                    candidate.node.name ===
                    'worldmapBtn'
                )
                    continue;


                const click =
                    triggerButton(
                        candidate.node
                    );


                if (
                    !click.ok
                )
                    continue;


                const verified =
                    await waitForState(
                        STATE.WORLD,
                        {
                            timeout:
                                3000,

                            stable:
                                2
                        }
                    );


                if (
                    verified.ok
                ) {

                    return {

                        ok: true,

                        method:
                            'parent-close',

                        target: {

                            node:
                                candidate.node.name,

                            path:
                                candidate.path,

                            score:
                                candidate.score
                        },

                        verified
                    };
                }
            }


            parent =
                parent.parent;
        }


        return {

            ok: false,

            reason:
                'WORLD_MINIMAP 뒤로가기 실패',

            candidates:
                candidates
                    .slice(0, 15)
                    .map(
                        row => ({

                            node:
                                row.node.name,

                            path:
                                row.path,

                            score:
                                row.score,

                            handlers:
                                row.handlers
                                    .map(
                                        h =>
                                            `${h.component}.${h.handler}`
                                    )
                        })
                    )
        };
    }


    /* ============================================================
     * WORLD_MAP -> WORLD
     *
     * 뒤로 두 번
     * ============================================================ */

    async function worldMapToWorld(
        options = {}
    ) {

        let current =
            detect();


        if (
            current.state ===
            STATE.WORLD
        ) {

            return {

                ok: true,

                alreadyThere:
                    true
            };
        }


        /*
         * 1단계
         * WORLD_MAP -> WORLD_MINIMAP
         */

        if (
            current.state ===
            STATE.WORLD_MAP
        ) {

            const step1 =
                await worldMapToWorldMinimap(
                    options
                );


            if (
                !step1.ok
            ) {

                return {

                    ok: false,

                    stage:
                        'WORLD_MAP_TO_WORLD_MINIMAP',

                    detail:
                        step1
                };
            }


            current =
                detect();


            /*
             * 한번에 WORLD까지 빠진 경우
             */

            if (
                current.state ===
                STATE.WORLD
            ) {

                return {

                    ok: true,

                    direct:
                        true,

                    step1
                };
            }
        }


        /*
         * 2단계
         * WORLD_MINIMAP -> WORLD
         */

        if (
            current.state ===
            STATE.WORLD_MINIMAP
        ) {

            const step2 =
                await worldMinimapToWorld(
                    options
                );


            return {

                ok:
                    step2.ok,

                step2
            };
        }


        return {

            ok: false,

            reason:
                'WORLD_MAP → WORLD 전환 중 상태 이상',

            current:
                detect()
        };
    }


    /* ============================================================
     * goto
     * ============================================================ */

    async function goto(
        target,
        options = {}
    ) {

        target =
            String(
                target || ''
            ).toUpperCase();


        let current =
            detect();


        console.log(
            '[NAV]',
            current.state,
            '→',
            target
        );


        if (
            current.state ===
            target
        ) {

            return {

                ok: true,

                alreadyThere:
                    true,

                state:
                    target
            };
        }


        /* ========================================================
         * TARGET = WORLD_MAP
         * ======================================================== */

        if (
            target ===
            STATE.WORLD_MAP
        ) {

            /*
             * BASE -> WORLD
             */

            if (
                current.state ===
                STATE.BASE
            ) {

                const step =
                    await baseToWorld(
                        options
                    );


                if (
                    !step.ok
                ) {

                    return {

                        ok: false,

                        stage:
                            'BASE_TO_WORLD',

                        detail:
                            step
                    };
                }


                current =
                    detect();
            }


            /*
             * WORLD -> WORLD_MINIMAP
             */

            if (
                current.state ===
                STATE.WORLD
            ) {

                const step =
                    await worldToWorldMinimap(
                        options
                    );


                if (
                    !step.ok
                ) {

                    return {

                        ok: false,

                        stage:
                            'WORLD_TO_WORLD_MINIMAP',

                        detail:
                            step
                    };
                }


                current =
                    detect();
            }


            /*
             * WORLD_MINIMAP -> WORLD_MAP
             */

            if (
                current.state ===
                STATE.WORLD_MINIMAP
            ) {

                return await worldMinimapToWorldMap(
                    options
                );
            }
        }


        /* ========================================================
         * TARGET = WORLD
         * ======================================================== */

        if (
            target ===
            STATE.WORLD
        ) {

            /*
             * BASE -> WORLD
             */

            if (
                current.state ===
                STATE.BASE
            ) {

                return await baseToWorld(
                    options
                );
            }


            /*
             * WORLD_MINIMAP -> WORLD
             */

            if (
                current.state ===
                STATE.WORLD_MINIMAP
            ) {

                return await worldMinimapToWorld(
                    options
                );
            }


            /*
             * WORLD_MAP -> WORLD_MINIMAP -> WORLD
             */

            if (
                current.state ===
                STATE.WORLD_MAP
            ) {

                return await worldMapToWorld(
                    options
                );
            }
        }


        /* ========================================================
         * TARGET = BASE
         * ======================================================== */

        if (
            target ===
            STATE.BASE
        ) {

            /*
             * WORLD_MAP -> WORLD
             */

            if (
                current.state ===
                STATE.WORLD_MAP
            ) {

                const step =
                    await worldMapToWorld(
                        options
                    );


                if (
                    !step.ok
                ) {

                    return {

                        ok: false,

                        stage:
                            'WORLD_MAP_TO_WORLD',

                        detail:
                            step
                    };
                }


                current =
                    detect();
            }


            /*
             * WORLD_MINIMAP -> WORLD
             */

            if (
                current.state ===
                STATE.WORLD_MINIMAP
            ) {

                const step =
                    await worldMinimapToWorld(
                        options
                    );


                if (
                    !step.ok
                ) {

                    return {

                        ok: false,

                        stage:
                            'WORLD_MINIMAP_TO_WORLD',

                        detail:
                            step
                    };
                }


                current =
                    detect();
            }


            /*
             * WORLD -> BASE
             */

            if (
                current.state ===
                STATE.WORLD
            ) {

                return await worldToBase(
                    options
                );
            }
        }


        return {

            ok: false,

            reason:
                '지원되지 않는 상태 전환',

            from:
                current.state,

            to:
                target,

            current
        };
    }


    /* ============================================================
     * 진단
     * ============================================================ */

    function diagnose() {

        const detected =
            detect();


        const signals =
            getSignals();


        const result = {

            version:
                VERSION,

            detected,

            signals:
                simplifySignals(
                    signals
                ),

            paths: {

                minimap: {

                    expected:
                        PATH.MINIMAP,

                    found:
                        !!signals.minimapButtonNode,

                    active:
                        signals.minimapButton,

                    actual:
                        signals.minimapButtonNode
                            ? nodePath(
                                signals.minimapButtonNode
                            )
                            : null
                },


                worldmap: {

                    expected:
                        PATH.WORLD_MAP,

                    found:
                        !!signals.worldmapButtonNode,

                    active:
                        signals.worldmapButton,

                    actual:
                        signals.worldmapButtonNode
                            ? nodePath(
                                signals.worldmapButtonNode
                            )
                            : null
                },


                minimapRoot: {

                    found:
                        !!signals.minimapRootNode,

                    active:
                        signals.minimapRoot,

                    actual:
                        signals.minimapRootNode
                            ? nodePath(
                                signals.minimapRootNode
                            )
                            : null
                },


                serverPanel: {

                    found:
                        !!signals.serverPanelNode,

                    active:
                        signals.serverPanel,

                    actual:
                        signals.serverPanelNode
                            ? nodePath(
                                signals.serverPanelNode
                            )
                            : null
                }
            }
        };


        console.log(
            '[TOPWAR_NAV diagnose]',
            result
        );


        console.table([

            {
                item:
                    'MinimapBtn',

                found:
                    result.paths
                        .minimap
                        .found,

                active:
                    result.paths
                        .minimap
                        .active,

                path:
                    result.paths
                        .minimap
                        .actual
            },

            {
                item:
                    'NWorldMinimap3D',

                found:
                    result.paths
                        .minimapRoot
                        .found,

                active:
                    result.paths
                        .minimapRoot
                        .active,

                path:
                    result.paths
                        .minimapRoot
                        .actual
            },

            {
                item:
                    'worldmapBtn',

                found:
                    result.paths
                        .worldmap
                        .found,

                active:
                    result.paths
                        .worldmap
                        .active,

                path:
                    result.paths
                        .worldmap
                        .actual
            },

            {
                item:
                    'WorldServerListPanel',

                found:
                    result.paths
                        .serverPanel
                        .found,

                active:
                    result.paths
                        .serverPanel
                        .active,

                path:
                    result.paths
                        .serverPanel
                        .actual
            }

        ]);


        return result;
    }


    /* ============================================================
     * CSS
     * ============================================================ */

    const style =
        document.createElement(
            'style'
        );


    installation.style = style;

    style.id =
        STYLE_ID;


    style.textContent = `

        #${UI_ID} {

            position:fixed;

            top:80px;
            right:20px;

            width:310px;

            z-index:2147483647;

            background:
                rgba(20,20,24,.96);

            color:#eee;

            border:
                1px solid #555;

            border-radius:10px;

            font-family:
                Arial,sans-serif;

            box-shadow:
                0 8px 30px
                rgba(0,0,0,.5);

            overflow:hidden;

            user-select:none;
        }


        #${UI_ID} .header {

            height:38px;

            display:flex;

            align-items:center;

            justify-content:
                space-between;

            padding:0 10px;

            background:#29292f;

            border-bottom:
                1px solid #444;

            cursor:move;
        }


        #${UI_ID} .title {

            font-size:13px;

            font-weight:bold;
        }


        #${UI_ID} .version {

            font-size:9px;

            color:#888;
        }


        #${UI_ID} .body {

            padding:10px;
        }


        #${UI_ID} .state-box {

            display:flex;

            align-items:center;

            justify-content:
                space-between;

            padding:10px;

            margin-bottom:9px;

            background:#151519;

            border:
                1px solid #3a3a40;

            border-radius:7px;
        }


        #${UI_ID} .small {

            font-size:10px;

            color:#888;
        }


        #${UI_ID} .state {

            margin-top:2px;

            font-size:16px;

            font-weight:bold;
        }


        #${UI_ID} .reason {

            margin-top:3px;

            max-width:240px;

            font-size:9px;

            color:#777;

            word-break:
                break-all;
        }


        #${UI_ID} .dot {

            width:15px;
            height:15px;

            border-radius:50%;

            background:#777;
        }


        #${UI_ID} .buttons {

            display:grid;

            grid-template-columns:
                1fr 1fr 1fr;

            gap:6px;
        }


        #${UI_ID} button {

            cursor:pointer;
        }


        #${UI_ID} .move {

            height:40px;

            background:#333;

            color:#eee;

            border:
                1px solid #555;

            border-radius:6px;

            font-size:11px;
        }


        #${UI_ID} .move.current {

            background:#234623;

            color:#9cff9c;

            border-color:#6cc96c;
        }


        #${UI_ID} .move:disabled {

            opacity:.4;
        }


        #${UI_ID} .tools {

            display:grid;

            grid-template-columns:
                1fr 1fr;

            gap:6px;

            margin-top:7px;
        }


        #${UI_ID} .tool {

            height:28px;

            background:#28282e;

            color:#aaa;

            border:
                1px solid #444;

            border-radius:5px;

            font-size:10px;
        }


        #${UI_ID} .log {

            height:115px;

            overflow:auto;

            margin-top:8px;

            padding:6px;

            background:#101012;

            border:
                1px solid #333;

            border-radius:5px;

            font-family:
                Consolas,monospace;

            font-size:9px;

            line-height:1.45;

            color:#aaa;

            white-space:
                pre-wrap;
        }


        #${UI_ID} .collapse {

            width:25px;
            height:25px;

            border:0;

            border-radius:4px;

            background:#444;

            color:#ddd;
        }


        #${UI_ID}.collapsed .body {

            display:none;
        }

    `;


    (document.head || document.documentElement).appendChild(
        style
    );


    /* ============================================================
     * UI
     * ============================================================ */

    const root =
        document.createElement(
            'div'
        );


    installation.root = root;

    root.id =
        UI_ID;


    root.innerHTML = `

        <div class="header">

            <div>

                <span class="title">
                    TopWar Navigator
                </span>

                <span class="version">
                    v${VERSION}
                </span>

            </div>


            <button
                class="collapse"
            >
                −
            </button>

        </div>


        <div class="body">

            <div class="state-box">

                <div>

                    <div class="small">
                        현재 위치
                    </div>

                    <div class="state">
                        -
                    </div>

                    <div class="reason">
                        -
                    </div>

                </div>


                <div class="dot">
                </div>

            </div>


            <div class="buttons">

                <button
                    class="move"
                    data-target="BASE"
                >
                    기지
                </button>

                <button
                    class="move"
                    data-target="WORLD"
                >
                    월드
                </button>

                <button
                    class="move"
                    data-target="WORLD_MAP"
                >
                    월드맵
                </button>

            </div>


            <div class="tools">

                <button
                    class="tool diagnose"
                >
                    진단
                </button>

                <button
                    class="tool signal"
                >
                    신호
                </button>

            </div>


            <div class="log">
            </div>

        </div>
    `;


    (document.body || document.documentElement).appendChild(
        root
    );


    const stateElement =
        root.querySelector(
            '.state'
        );


    const reasonElement =
        root.querySelector(
            '.reason'
        );


    const dotElement =
        root.querySelector(
            '.dot'
        );


    const logElement =
        root.querySelector(
            '.log'
        );


    const moveButtons =
        [
            ...root.querySelectorAll(
                '.move'
            )
        ];


    /* ============================================================
     * UI helper
     * ============================================================ */

    function stateColor(state) {

        switch (state) {

            case STATE.BASE:

                return '#42a5f5';


            case STATE.WORLD:

                return '#66bb6a';


            case STATE.WORLD_MINIMAP:

                return '#ab47bc';


            case STATE.WORLD_MAP:

                return '#ffa726';


            default:

                return '#888';
        }
    }


    function log(
        message,
        object
    ) {

        const time =
            new Date()
                .toLocaleTimeString();


        let text =
            `[${time}] ${message}`;


        if (
            object !==
            undefined
        ) {

            try {

                text +=
                    '\n' +
                    JSON.stringify(
                        object,
                        null,
                        2
                    );

            } catch {}
        }


        logElement.textContent =

            text +

            '\n\n' +

            logElement.textContent;


        console.log(
            '[TOPWAR_NAV]',
            message,
            object ?? ''
        );
    }


    function refreshUnsafe() {

        const current =
            detect();


        stateElement.textContent =

            moving

                ? `${current.state} · 이동중`

                : current.state;


        reasonElement.textContent =
            current.reason;


        dotElement.style.background =
            stateColor(
                current.state
            );


        /*
         * WORLD_MINIMAP은
         * 월드 버튼을 현재상태 처리하지 않음.
         */

        for (
            const button
            of moveButtons
        ) {

            button.classList.toggle(

                'current',

                button.dataset.target ===
                current.state
            );
        }


        return current;
    }

    function recordError(stage, error) {
        const entry = { stage, message: error?.message || String(error), stack: error?.stack };
        runtimeErrors.push(entry);
        if (runtimeErrors.length > 30) runtimeErrors.shift();
        console.error('[TOPWAR_NAV] ' + stage, error);
        log(stage + ': ' + entry.message);
        return { ok: false, reason: entry.message, stage };
    }

    function refresh() {
        try { return refreshUnsafe(); }
        catch (error) {
            if (runtimeErrors.at(-1)?.message !== error.message) recordError('화면 감지', error);
            stateElement.textContent = 'ERROR';
            reasonElement.textContent = error.message;
            return { state: STATE.UNKNOWN, reason: error.message };
        }
    }



    /* ============================================================
     * 실시간 watcher
     * ============================================================ */

    function startWatcher() {

        if (watcher) {

            clearInterval(
                watcher
            );
        }


        lastState =
            refresh().state;


        watcher =
            setInterval(
                () => {

                    if (disposed) return;
                    if (!root.isConnected) (document.body || document.documentElement).appendChild(root);
                    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);

                    const current =
                        refresh();


                    if (
                        current.state !==
                        lastState
                    ) {

                        const previous =
                            lastState;


                        lastState =
                            current.state;


                        log(
                            `${previous} → ${current.state}`
                        );


                        window.dispatchEvent(

                            new CustomEvent(
                                'topwar:navigation-state-change',
                                {

                                    detail: {

                                        previous,

                                        current:
                                            current.state,

                                        detected:
                                            current,

                                        time:
                                            Date.now()
                                    }
                                }
                            )
                        );
                    }

                },

                WATCH_INTERVAL
            );
    }


    /* ============================================================
     * UI 이동
     * ============================================================ */

    async function move(target) {

        if (moving)
            return;


        moving =
            true;


        for (
            const button
            of moveButtons
        ) {

            button.disabled =
                true;
        }


        try {

            const before =
                detect();


            log(
                `${before.state} → ${target}`
            );


            const result =
                await goto(
                    target
                );


            log(

                result.ok
                    ? `${target} 이동 성공`
                    : `${target} 이동 실패`,

                result
            );


            return result;

        } catch (
            error
        ) {

            const result = {

                ok:
                    false,

                error:
                    error?.message ||
                    String(error)
            };


            log(
                '이동 오류',
                result
            );


            return result;

        } finally {

            moving =
                false;


            for (
                const button
                of moveButtons
            ) {

                button.disabled =
                    false;
            }


            refresh();
        }
    }


    /* ============================================================
     * UI Event
     * ============================================================ */

    for (
        const button
        of moveButtons
    ) {

        button.addEventListener(

            'click',

            () =>

                move(
                    button.dataset.target
                )
        );
    }


    root
        .querySelector(
            '.diagnose'
        )
        .addEventListener(
            'click',
            () => {

                const result =
                    diagnose();


                log(
                    '진단',
                    result
                );
            }
        );


    root
        .querySelector(
            '.signal'
        )
        .addEventListener(
            'click',
            () => {

                const result =
                    getSignals();


                console.log(
                    '[TOPWAR_NAV signals]',
                    result
                );


                console.table([

                    {
                        signal:
                            'MinimapBtn',

                        active:
                            result.minimapButton
                    },

                    {
                        signal:
                            'NWorldMinimap3D',

                        active:
                            result.minimapRoot
                    },

                    {
                        signal:
                            'worldmapBtn',

                        active:
                            result.worldmapButton
                    },

                    {
                        signal:
                            'WorldServerListPanel',

                        active:
                            result.serverPanel
                    },

                    {
                        signal:
                            'NWorldMap',

                        active:
                            result.nWorldMap
                    }

                ]);


                log(
                    '신호 확인',
                    simplifySignals(
                        result
                    )
                );
            }
        );


    root
        .querySelector(
            '.collapse'
        )
        .addEventListener(
            'click',
            event => {

                root.classList.toggle(
                    'collapsed'
                );


                event.target.textContent =

                    root.classList.contains(
                        'collapsed'
                    )

                        ? '+'

                        : '−';
            }
        );


    /* ============================================================
     * Drag
     * ============================================================ */

    const header =
        root.querySelector(
            '.header'
        );


    let dragging =
        false;


    let offsetX =
        0;


    let offsetY =
        0;


    header.addEventListener(
        'mousedown',
        event => {

            if (
                event.target.closest(
                    'button'
                )
            )
                return;


            dragging =
                true;


            const rect =
                root
                    .getBoundingClientRect();


            offsetX =
                event.clientX -
                rect.left;


            offsetY =
                event.clientY -
                rect.top;
        }
    );


    document.addEventListener(
        'mousemove',
        event => {

            if (
                !dragging
            )
                return;


            root.style.left =
                `${event.clientX - offsetX}px`;


            root.style.top =
                `${event.clientY - offsetY}px`;


            root.style.right =
                'auto';
        },
        { signal: uiEvents.signal }
    );


    document.addEventListener(
        'mouseup',
        () => {

            dragging =
                false;
        },
        { signal: uiEvents.signal }
    );


    /* ============================================================
     * Destroy
     * ============================================================ */

    function destroy() {
        disposed = true;
        try { stopGameMacro(); } catch {}
        uiEvents.abort();

        if (watcher) {

            clearInterval(
                watcher
            );


            watcher =
                null;
        }


        root.remove();


        style.remove();


        if (
            window.TOPWAR_NAV ===
            api
        ) {

            delete window.TOPWAR_NAV;
        }
    }


    /* ============================================================
     * Public API
     * ============================================================ */


    // Profile integration; the navigation functions above are unchanged from the supplied v0.4.0.
    const profileModule = (() => {

    /* ============================================================
     * TOPWAR_PROFILE
     *
     * TOPWAR_NAV 위에 억지로 함수를 추가하지 않고
     * 별도 모듈로 사용한다.
     *
     * 실행:
     *
     *   const data = await TOPWAR_PROFILE.collectAll();
     *
     * 결과:
     *
     *   window.TOPWAR_PROFILE_DATA
     *
     * ============================================================ */


    const VERSION = '0.1.0';


    const TAB_ORDER = [
        'toggle1',   // 기지 외관
        'toggle3',   // 대열 외관
        'toggle4',   // 기지 효과
        'toggle5',   // 이동 효과
        'toggle6',   // 행군 참여
        'toggle7',   // 수호 효과
        'toggle8',   // 영광의 장식
        'toggle10'   // 기지 오라
    ];


    const TAB_ORDER_MAP =
        new Map(
            TAB_ORDER.map(
                (name, index) => [
                    name,
                    index
                ]
            )
        );


    /* ============================================================
     * BASIC
     * ============================================================ */


    function sleep(ms) {

        return new Promise(
            resolve =>
                setTimeout(
                    resolve,
                    ms
                )
        );
    }


    function isActive(node) {

        return !!node &&
            node.active !== false &&
            node.activeInHierarchy !== false;
    }


    function nodePath(node) {

        const arr = [];

        let cur =
            node;


        while (cur) {

            arr.unshift(
                cur.name || '?'
            );

            cur =
                cur.parent;
        }


        return arr.join('/');
    }


    function walk(
        root,
        callback,
        options = {}
    ) {

        if (!root)
            return;


        const includeInactive =
            !!options.includeInactive;


        const stack =
            [root];


        while (stack.length) {

            const node =
                stack.pop();


            if (!node)
                continue;


            if (
                !includeInactive &&
                !isActive(node)
            ) {
                continue;
            }


            callback(node);


            const children =
                node.children || [];


            for (
                let i =
                    children.length - 1;

                i >= 0;

                i--
            ) {

                stack.push(
                    children[i]
                );
            }
        }
    }


    function findChildPath(
        root,
        path
    ) {

        const parts =
            String(path)
                .split('/')
                .filter(Boolean);


        let cur =
            root;


        for (
            const part
            of parts
        ) {

            if (!cur)
                return null;


            cur =
                cur.getChildByName?.(
                    part
                ) ||
                (cur.children || [])
                    .find(
                        child =>
                            child.name ===
                            part
                    ) ||
                null;
        }


        return cur;
    }


    /* ============================================================
     * TEXT
     * ============================================================ */


    function collectTexts(node) {

        const values =
            [];


        walk(
            node,
            cur => {

                try {

                    const label =
                        cur.getComponent?.(
                            cc.Label
                        );


                    const text =
                        String(
                            label?.string ??
                            ''
                        ).trim();


                    if (text) {

                        values.push(
                            text
                        );
                    }

                } catch {}


                try {

                    const rich =
                        cur.getComponent?.(
                            cc.RichText
                        );


                    const text =
                        String(
                            rich?.string ??
                            ''
                        ).trim();


                    if (text) {

                        values.push(
                            text
                        );
                    }

                } catch {}

            },
            {
                includeInactive:
                    true
            }
        );


        return [
            ...new Set(values)
        ];
    }


    function getText(node) {

        return collectTexts(node)
            .join(' / ');
    }


    /* ============================================================
     * SPRITES
     * ============================================================ */





    /* ============================================================
     * BUTTON HANDLERS
     * ============================================================ */


    function getButtonHandlers(node) {

        let button =
            null;


        try {

            button =
                node.getComponent?.(
                    cc.Button
                );

        } catch {}


        if (!button) {

            return [];
        }


        return (
            button.clickEvents || []
        ).map(
            event => ({

                component:
                    String(
                        event?.component ||
                        event?._componentName ||
                        ''
                    ),

                handler:
                    String(
                        event?.handler ||
                        event?._handler ||
                        ''
                    ),

                customEventData:
                    event?.customEventData ??
                    event?._customEventData ??
                    ''
            })
        );
    }


    function isSkinItemNode(node) {
        const selected = collectToggles().find(tab => tab.toggle.isChecked)?.name;
        const events = {
            toggle1: ['towerDetailNode', 'itemClickCallBack'],
            toggle3: ['armyLineSkinNode', 'itemClickCallBack'],
            toggle4: ['CityEffectCellNode', 'onSelectClick'],
            toggle5: ['TransportEffectNode', 'onItemClick'],
            toggle6: ['SkinBaseItem', 'onItemClick'],
            toggle7: ['SkinBaseItem', 'onItemClick'],
            toggle8: ['ZSWEnigmaNode', 'onItemClick'],
            toggle10: ['CastleHaloItem', 'itemClick']
        };
        const expected = events[selected];
        return !!expected && getButtonHandlers(node).some(event => event.component === expected[0] && event.handler === expected[1]);
    }


    /* ============================================================
     * COMPONENT STATE INSPECTION
     *
     * 보유 상태와 관련된 실제 필드가 존재하면 읽는다.
     * ============================================================ */


    function detectOwnership(itemNode) {
        const evidence = [];
        walk(itemNode, node => {
            if (node.name === 'notHaveNode') evidence.push({ name: node.name, path: nodePath(node), active: node.active });
        }, { includeInactive: true });
        const allTrue = evidence.length && evidence.every(row => row.active === true);
        const allFalse = evidence.length && evidence.every(row => row.active === false);
        return { owned: allTrue ? false : allFalse ? true : null,
            confidence: allTrue || allFalse ? 'HIGH' : 'UNKNOWN',
            reason: allTrue ? 'notHaveNode 활성' : allFalse ? 'notHaveNode 비활성' : '확정 근거 없음 또는 충돌', evidence };
    }


    /* ============================================================
     * PROFILE
     * ============================================================ */


    function findProfileRoot() {
        // Use the proven NAV traversal. The profile walker prunes inactive ancestors
        // and can miss a live panel below a scene/container traversal boundary.
        return findNodeByName('UserInfoMainPanel', true);
    }


    /* ============================================================
     * TOGGLES
     * ============================================================ */


    function collectToggles() {

        const root =
            findProfileRoot();


        if (!root) {

            return [];
        }


        const result =
            [];


        walk(
            root,
            node => {

                let toggle =
                    null;


                try {

                    toggle =
                        node.getComponent?.(
                            cc.Toggle
                        );

                } catch {}


                if (!toggle)
                    return;


                /*
                 * 현재 우리가 확인한
                 * towerNode ToggleContainer만
                 */
                const path =
                    nodePath(node);


                if (
                    !path.includes(
                        '/towerNode/toggleNode/'
                    )
                ) {
                    return;
                }


                result.push({

                    node,

                    toggle,

                    name:
                        node.name,

                    text:
                        getText(node) || {"toggle1":"기지 외관","toggle3":"대열 외관","toggle4":"기지 효과","toggle5":"이동 효과","toggle6":"행군 참여","toggle7":"수호 효과","toggle8":"영광의 장식","toggle10":"기지 오라"}[node.name],

                    active:
                        isActive(node),

                    checked:
                        !!toggle.isChecked,

                    path
                });

            },
            {
                includeInactive:
                    true
            }
        );


        return result
            .filter(
                row =>
                    row.active
                    &&
                    row.text
                    &&
                    TAB_ORDER_MAP.has(
                        row.name
                    )
            )
            .sort(
                (a, b) =>
                    TAB_ORDER_MAP.get(
                        a.name
                    )
                    -
                    TAB_ORDER_MAP.get(
                        b.name
                    )
            );
    }


    /* ============================================================
     * CONTENT
     * ============================================================ */


    function findTowerNode() {

        const root =
            findProfileRoot();


        if (!root)
            return null;


        return findChildPath(
            root,
            'contentNode/towerNode'
        );
    }


    function findContentRoot() {
    const tower = findTowerNode();
    if (!tower) return null;
    const selected = collectToggles().filter(tab => tab.toggle.isChecked);
    if (selected.length !== 1) return null;
    // Confirmed by the user's 2026-09-14 runtime diagnostics, not guessed names.
    const paths = {
        toggle1: 'skinNode',
        toggle3: 'armyparentNode/armyLineSkinNode',
        toggle4: 'headFrameNode/CityEffectNode',
        toggle5: 'transportParentNode/TransportEffectNode',
        toggle6: 'marchEnigmaParent/MarchEnigmaNode',
        toggle7: 'castleEnigmaParent/CastleEnigmaNode',
        toggle8: 'zswEnigmaParent/ZSWEnigmaNode',
        toggle10: 'castleHaloParent/CastleHaloNode'
    };
    const prefix = paths[selected[0].name];
    const content = prefix && findChildPath(tower, prefix + '/allTowerNode/view/content');
    return content && isActive(content) ? content : null;
}


    /* ============================================================
     * DATA STABILITY
     * ============================================================ */


    function contentSignature() {
        const content = findContentRoot();
        if (!content) return '';
        const items = collectCurrentItems();
        // Animated labels and sprite frames do not determine list readiness.
        // Item identity and explicit ownership markers must settle instead.
        return items.length ? JSON.stringify(items.map(item => ({
            id: item.id, key: item.key, path: item.path, owned: item.owned
        })).sort((a, b) => a.key.localeCompare(b.key))) : '';
    }


    async function waitForContentStable(options = {}) {
    const timeout = Number(options.timeout ?? 20000);
    const interval = Number(options.interval ?? 150);
    const settle = Number(options.settleMs ?? 1000);
    if (![timeout, interval, settle].every(Number.isFinite) || timeout <= 0 || interval <= 0 || settle < 0) {
        throw new Error('timeout/interval은 양수, settleMs는 0 이상의 유한한 숫자여야 합니다');
    }
    const panel = findProfileRoot();
    const tab = collectToggles().find(row => row.toggle.isChecked)?.name;
    const started = Date.now();
    let previous = '', lastChange = started, changes = 0, lastCount = 0;
    while (Date.now() - started < timeout) {
        if (disposed || findProfileRoot() !== panel || collectToggles().find(row => row.toggle.isChecked)?.name !== tab) {
            throw new Error('수집 중 프로필 또는 선택 탭 변경');
        }
        const signature = contentSignature();
        if (signature !== previous) { previous = signature; lastChange = Date.now(); changes++; }
        if (signature) {
            lastCount = JSON.parse(signature).length;
            if (Date.now() - lastChange >= settle) return {
                ok: true, signature, elapsedMs: Date.now() - started, changes, itemCount: lastCount
            };
        }
        await sleep(interval);
    }
    return { ok: false, signature: previous, elapsedMs: Date.now() - started, changes,
        itemCount: lastCount, reason: previous ? '제한 시간 내 목록 안정화 미완료' : '선택 탭의 아이템 미확인' };
}


    /* ============================================================
     * ITEM COLLECTION
     * ============================================================ */


    function itemKey(node) {
        const parts = [];
        for (let current = node; current; current = current.parent) {
            parts.unshift(current.name + '[' + (current.parent?.children || []).indexOf(current) + ']');
        }
        return parts.join('/');
    }

    function collectCurrentItems() {

        const content =
            findContentRoot();


        const tower =
            findTowerNode();


        if (!tower) {

            return [];
        }


        const nodes =
            [];


        /*
         * 가장 정확한 방법:
         * allTowerNode/view/content의 직계 아이템
         */
        if (content) {

            for (
                const child
                of content.children || []
            ) {

                if (
                    !isActive(child)
                ) {
                    continue;
                }


                if (
                    isSkinItemNode(
                        child
                    )
                ) {

                    nodes.push(
                        child
                    );
                }
            }
        }


        /*
         * fallback:
         * towerNode 전체에서 itemClickCallBack 탐색
         */
        if (
            !nodes.length
        ) {

            walk(
                content,
                node => {

                    if (
                        isSkinItemNode(
                            node
                        )
                    ) {

                        nodes.push(
                            node
                        );
                    }
                }
            );
        }


        const seen =
            new Set();


        return nodes
            .filter(
                node => {

                    if (
                        seen.has(node)
                    ) {
                        return false;
                    }


                    seen.add(node);

                    return true;
                }
            )
            .map(
                node => {

                    const ownership =
                        detectOwnership(
                            node
                        );


                    const texts =
                        collectTexts(
                            node
                        );


                    return {

                        id:
                            String(
                                node.name ||
                                ''
                            ),

                        name:
                            texts[0] ||
                            null,

                        texts,

                        owned:
                            ownership.owned,

                        ownership: {

                            confidence:
                                ownership
                                    .confidence,

                            reason:
                                ownership
                                    .reason,

                            evidence:
                                ownership
                                    .evidence
                        },

                        path:
                            nodePath(node),
                        key: itemKey(node)
                    };
                }
            );
    }


    /* ============================================================
     * TAB LOAD
     * ============================================================ */


    async function loadTab(tab, options = {}) {
        if (disposed) throw new Error('Navigator 종료됨');
        const panel = findProfileRoot();
        const beforeContent = findContentRoot();
        const beforeSignature = contentSignature();
        const wasChecked = !!tab.toggle.isChecked;
        if (typeof tab.toggle.check !== 'function') throw new Error(tab.name + ': toggle.check 없음');
        tab.toggle.check();
        await sleep(Number(options.delay ?? 700));
        if (disposed || findProfileRoot() !== panel || !tab.toggle.isChecked) throw new Error('프로필 또는 선택 탭 변경됨');
        const stable = await waitForContentStable(options);
        const afterSignature = contentSignature();
        const changed = wasChecked || beforeContent !== findContentRoot() || beforeSignature !== afterSignature;
        return { ok: stable.ok && changed && !disposed && findProfileRoot() === panel && tab.toggle.isChecked,
            tab: tab.text, toggle: tab.name, beforeSignature, afterSignature, stable };
    }


    /* ============================================================
     * SINGLE TAB
     * ============================================================ */


function inspectCurrentProfileItems() {
    const panel = findProfileRoot();
    const tower = findTowerNode();
    const content = findContentRoot();
    const describe = node => node ? {
        name: node.name, path: nodePath(node), active: node.active,
        activeInHierarchy: node.activeInHierarchy, children: node.children?.length || 0
    } : null;
    const candidates = [];
    const itemButtons = [];
    walk(panel, node => {
        if (node.name === 'content' && /\/allTowerNode\/view\/content$/.test(nodePath(node))) candidates.push(describe(node));
    }, { includeInactive: true });
    walk(content, node => {
        const handlers = getButtonHandlers(node);
        if (handlers.length && itemButtons.length < 20) itemButtons.push({
            ...describe(node), matches: isSkinItemNode(node), handlers
        });
    }, { includeInactive: true });
    return {
        panel: describe(panel), tower: describe(tower), content: describe(content),
        selectedTabs: collectToggles().filter(tab => tab.toggle.isChecked).map(tab => tab.name),
        contentCandidates: candidates, itemButtons,
        matchedItems: collectCurrentItems().length
    };
}


    async function collectTab(
        tab,
        options = {}
    ) {

        const load =
            await loadTab(
                tab,
                options
            );


        const observedItems = collectCurrentItems();
        const items = load.ok ? observedItems : [];
        if (!load.ok) {
            return { toggle: tab.name, name: tab.text, loaded: false, stable: !!load.stable?.ok,
                count: null, ownedCount: null, unownedCount: null, unknownCount: null,
                items: [], observedItems, observedCount: observedItems.length,
                error: !load.stable?.ok ? '아이템 로딩 확인 실패' : '탭 전환 전후 데이터 변화 미확인',
                diagnostics: inspectCurrentProfileItems(), load };
        }


        const owned =
            items.filter(
                item =>
                    item.owned === true
            );


        const unowned =
            items.filter(
                item =>
                    item.owned === false
            );


        const unknown =
            items.filter(
                item =>
                    item.owned === null
            );


        const result = {

            toggle:
                tab.name,

            name:
                tab.text,

            loaded:
                load.ok,

            stable:
                load.stable?.ok ??
                false,

            count:
                items.length,

            ownedCount:
                owned.length,

            unownedCount:
                unowned.length,

            unknownCount:
                unknown.length,

            items
        };


        console.log(
            `[PROFILE] ${tab.text}`,
            {
                total:
                    result.count,

                owned:
                    result.ownedCount,

                unowned:
                    result.unownedCount,

                unknown:
                    result.unknownCount
            }
        );


        return result;
    }


    /* ============================================================
     * ALL
     * ============================================================ */


    async function collectAll(
        options = {}
    ) {

        /*
         * WORLD_MAP / WORLD_MINIMAP이면
         * 기존 NAV가 막아줌.
         */
        if (![STATE.BASE, STATE.WORLD].includes(detect().state)) return { ok: false, reason: '현재 화면에서는 프로필 수집 불가' };
        let profile = findProfileRoot();


        if (!profile) {

            if (
                typeof openOwnProfile !==
                'function'
            ) {

                return {

                    ok: false,

                    reason:
                        'TOPWAR_NAV.openOwnProfile 없음'
                };
            }


            const opened =
                await openOwnProfile({
                        timeout:
                            options
                                .profileTimeout ??
                            3000
                    });


            if (!opened.ok) {

                return {

                    ok: false,

                    stage:
                        'OPEN_PROFILE',

                    detail:
                        opened
                };
            }


            await sleep(
                Number(
                    options
                        .profileDelay ??
                    400
                )
            );


            profile =
                findProfileRoot();
        }


        if (!profile) {

            return {

                ok: false,

                reason:
                    'UserInfoMainPanel 확인 실패'
            };
        }


        const tabs =
            collectToggles();


        if (!tabs.length) {

            return {

                ok: false,

                reason:
                    '프로필 탭 없음'
            };
        }


        const result = {

            ok: true,

            version:
                VERSION,

            collectedAt:
                new Date()
                    .toISOString(),

            tabCount:
                tabs.length,

            totalItems:
                0,

            ownedCount:
                0,

            unownedCount:
                0,

            unknownCount:
                0,

            tabs: {},

            flat: []
        };


        for (
            let index = 0;
            index < tabs.length;
            index++
        ) {

            const tab =
                tabs[index];


            console.log(
                `[PROFILE ${index + 1}/${tabs.length}] ${tab.text}`
            );


            if (disposed || findProfileRoot() !== profile) { result.ok = false; break; }
            let data;
            try { data = await collectTab(tab, options); }
            catch (error) {
                recordError('프로필 탭 ' + tab.name, error);
                data = { name: tab.text, toggle: tab.name, loaded: false, stable: false, count: null,
                    ownedCount: null, unownedCount: null, unknownCount: null, items: [], error: error.message };
            }
            if (!data.loaded || !data.stable) result.ok = false;


            result.tabs[
                tab.text
            ] =
                data;


            for (
                const item
                of data.items
            ) {

                result.flat.push({

                    tab:
                        tab.text,

                    toggle:
                        tab.name,

                    ...item
                });
            }


            result.totalItems +=
                data.count;

            result.ownedCount +=
                data.ownedCount;

            result.unownedCount +=
                data.unownedCount;

            result.unknownCount +=
                data.unknownCount;
        }


        result.ok = result.ok && tabs.length === TAB_ORDER.length && Object.keys(result.tabs).length === TAB_ORDER.length;
        if (!result.ok) {
            result.confirmedItemCount = result.totalItems;
            result.totalItems = result.ownedCount = result.unownedCount = result.unknownCount = null;
        }
        window.TOPWAR_PROFILE_DATA = result;


        console.log(
            '=============================='
        );

        console.log(
            '[TOPWAR_PROFILE] 수집 완료'
        );

        console.table(
            Object.values(
                result.tabs
            ).map(
                tab => ({

                    tab:
                        tab.name,

                    total:
                        tab.count,

                    owned:
                        tab.ownedCount,

                    unowned:
                        tab.unownedCount,

                    unknown:
                        tab.unknownCount
                })
            )
        );


        console.log(
            'TOTAL',
            {
                tabs:
                    result.tabCount,

                items:
                    result.totalItems,

                owned:
                    result.ownedCount,

                unowned:
                    result.unownedCount,

                unknown:
                    result.unknownCount
            }
        );


        console.log(
            '최종 객체:',
            result
        );


        return result;
    }


    /* ============================================================
     * OWNED ONLY
     * ============================================================ */


    function getOwned(
        data =
            window.TOPWAR_PROFILE_DATA
    ) {

        if (!data?.flat) {

            return [];
        }


        return data.flat.filter(
            item =>
                item.owned === true
        );
    }


    function getUnowned(
        data =
            window.TOPWAR_PROFILE_DATA
    ) {

        if (!data?.flat) {

            return [];
        }


        return data.flat.filter(
            item =>
                item.owned === false
        );
    }


    function getUnknown(
        data =
            window.TOPWAR_PROFILE_DATA
    ) {

        if (!data?.flat) {

            return [];
        }


        return data.flat.filter(
            item =>
                item.owned === null
        );
    }


    /* ============================================================
     * PUBLIC
     * ============================================================ */


    return {
        inspectCurrentProfileItems,

        version:
            VERSION,

        TAB_ORDER,

        findProfileRoot,

        collectToggles,

        findContentRoot,

        collectCurrentItems,

        detectOwnership,

        waitForContentStable,

        collectTab,

        collectAll,

        getOwned,

        getUnowned,

        getUnknown
    };


})();

    function findProfileRoot() { return profileModule.findProfileRoot(); }

    function getProfileDiagnostics() {
        const currentScene = scene();
        const candidates = [];
        walk(currentScene, node => {
            if (/userinfo|profile/i.test(node.name || '')) candidates.push({
                name: node.name, path: nodePath(node), active: node.active,
                activeInHierarchy: node.activeInHierarchy
            });
        });
        const panel = findProfileRoot();
        return { scene: currentScene ? { name: currentScene.name, active: currentScene.active,
            activeInHierarchy: currentScene.activeInHierarchy } : null,
            panel: panel ? nodePath(panel) : null, candidates };
    }

    function findOwnProfileButton() {

    const root =
        scene();

    if (!root)
        return null;


    const candidates = [];


    walk(
        root,
        node => {

            if (!isActive(node))
                return;


            let button = null;

            try {

                button =
                    node.getComponent?.(
                        cc.Button
                    );

            } catch {}


            if (!button)
                return;


            if (
                button.enabled === false ||
                button.interactable === false
            )
                return;


            const handlers =
                button.clickEvents || [];


            for (
                const event
                of handlers
            ) {

                const component =
                    String(
                        event?.component ||
                        event?._componentName ||
                        event?.componentName ||
                        ''
                    );


                const handler =
                    String(
                        event?.handler ||
                        event?._handler ||
                        ''
                    );


                /*
                 * 실제 캡처된 프로필 버튼
                 */
                if (
                    component ===
                        'NMainUI'
                    &&
                    handler ===
                        'checkUserAuthor'
                ) {

                    candidates.push({

                        node,

                        button,

                        event,

                        component,

                        handler,

                        name:
                            node.name,

                        path:
                            nodePath(node)
                    });
                }
            }
        }
    );


    /*
     * AuthorBtn 우선
     */
    candidates.sort(
        (a, b) => {

            const aScore =
                a.name ===
                'AuthorBtn'
                    ? 100
                    : 0;

            const bScore =
                b.name ===
                'AuthorBtn'
                    ? 100
                    : 0;


            return (
                bScore -
                aScore
            );
        }
    );


    return (
        candidates[0] ||
        null
    );
}


    async function openOwnProfile(options = {}) {

    const current =
        detect();


    if (
        current.state === STATE.WORLD_MAP ||
        current.state === STATE.WORLD_MINIMAP
    ) {

        return {
            ok: false,
            reason:
                'WORLD_MAP / WORLD_MINIMAP에서는 프로필을 열 수 없음',
            current
        };
    }


    /*
     * 이미 열려있으면 성공
     */
    const already =
        findProfileRoot?.();

    if (already) {

        return {
            ok: true,
            alreadyOpen: true,
            path:
                nodePath(already)
        };
    }


    /*
     * 현재 활성 AuthorBtn 찾기
     */
    const target =
        findOwnProfileButton();


    if (!target) {

        return {
            ok: false,
            reason:
                'NMainUI.checkUserAuthor가 연결된 AuthorBtn을 찾지 못함',
            current
        };
    }


    const node =
        target.node;


    let button = null;

    try {

        button =
            node.getComponent?.(
                cc.Button
            );

    } catch {}


    if (!button) {

        return {
            ok: false,
            reason:
                'AuthorBtn에서 cc.Button을 찾지 못함',
            target
        };
    }


    /*
     * 프로필 열림 확인
     */
    async function waitOpen(
        timeout = 2000
    ) {

        const started =
            Date.now();


        while (
            Date.now() - started <
            timeout
        ) {

            const root =
                findProfileRoot?.();


            if (root) {

                return {
                    ok: true,
                    root,
                    path:
                        nodePath(root)
                };
            }


            await sleep(100);
        }


        return {
            ok: false
        };
    }


    const attempts = [];


    /*
     * ============================================================
     * 1순위
     * 실제 cc.EventHandler.emit()
     *
     * Cocos 버튼이 내부적으로 사용하는 방식에 가장 가까움
     * ============================================================ */

    for (
        const event
        of button.clickEvents || []
    ) {

        const componentName =
            String(
                event?.component ||
                event?._componentName ||
                ''
            );


        const handlerName =
            String(
                event?.handler ||
                event?._handler ||
                ''
            );


        if (
            componentName !==
                'NMainUI'
            ||
            handlerName !==
                'checkUserAuthor'
        ) {
            continue;
        }


        try {

            if (
                typeof event.emit ===
                'function'
            ) {

                /*
                 * 중요:
                 * 이벤트 객체가 아니라 Button 전달
                 */
                event.emit(
                    [button]
                );


                attempts.push({
                    method:
                        'event.emit([button])',
                    ok:
                        true
                });


                const opened =
                    await waitOpen(
                        options.timeout ??
                        2000
                    );


                if (!opened.ok) {
                    return { ok: false, stage: 'PROFILE_PANEL_NOT_DETECTED',
                        reason: '프로필 이벤트는 호출했지만 열린 패널을 확인하지 못함 (추가 클릭 중단)',
                        attempts, diagnostics: getProfileDiagnostics() };
                }
                if (opened.ok) {

                    return {

                        ok: true,

                        state:
                            current.state,

                        method:
                            'event.emit([button])',

                        target: {
                            name:
                                node.name,

                            path:
                                nodePath(node),

                            component:
                                componentName,

                            handler:
                                handlerName
                        },

                        profile: {
                            path:
                                opened.path
                        },

                        attempts
                    };
                }
            }

        } catch (
            error
        ) {

            console.error('[TOPWAR_NAV] profile event', error);
            attempts.push({

                method:
                    'event.emit([button])',

                ok:
                    false,

                error:
                    error?.message ||
                    String(error)
            });
        }
    }


    /*
     * ============================================================
     * 2순위
     * emitEvents(clickEvents, button)
     *
     * 이것도 이벤트 객체가 아니라 cc.Button 전달
     * ============================================================ */

    try {

        if (
            button.clickEvents?.length &&
            cc.Component
                ?.EventHandler
                ?.emitEvents
        ) {

            cc.Component
                .EventHandler
                .emitEvents(
                    button.clickEvents,
                    button
                );


            attempts.push({
                method:
                    'emitEvents(clickEvents, button)',
                ok:
                    true
            });


            const opened =
                await waitOpen(
                    options.timeout ??
                    2000
                );


            if (opened.ok) {

                return {

                    ok: true,

                    state:
                        current.state,

                    method:
                        'emitEvents(clickEvents, button)',

                    target: {
                        name:
                            node.name,

                        path:
                            nodePath(node)
                    },

                    profile: {
                        path:
                            opened.path
                    },

                    attempts
                };
            }
        }

    } catch (
        error
    ) {

        attempts.push({

            method:
                'emitEvents(clickEvents, button)',

            ok:
                false,

            error:
                error?.message ||
                String(error)
        });
    }


    /*
     * ============================================================
     * 3순위
     * node.emit("click", button)
     *
     * 네가 직접 클릭했을 때 trace에도 이 이벤트가 찍힘
     * ============================================================ */

    try {

        node.emit(
            'click',
            button
        );


        attempts.push({
            method:
                'node.emit("click", button)',
            ok:
                true
        });


        const opened =
            await waitOpen(
                options.timeout ??
                2000
            );


        if (opened.ok) {

            return {

                ok: true,

                state:
                    current.state,

                method:
                    'node.emit("click", button)',

                target: {
                    name:
                        node.name,

                    path:
                        nodePath(node)
                },

                profile: {
                    path:
                        opened.path
                },

                attempts
            };
        }

    } catch (
        error
    ) {

        attempts.push({

            method:
                'node.emit("click", button)',

            ok:
                false,

            error:
                error?.message ||
                String(error)
        });
    }


    return {

        ok: false,

        reason:
            'AuthorBtn은 찾았지만 프로필이 열리지 않음',

        state:
            current.state,

        target: {
            name:
                node.name,

            path:
                nodePath(node),

            component:
                target.component,

            handler:
                target.handler
        },

        attempts
    };
}

        function profileCloseCandidates() {
        const panel = findProfileRoot();
        if (!panel) return [];
        let scope = panel;
        for (let n = panel.parent; n && n !== scene(); n = n.parent) {
            if (/^UIFrame/.test(n.name || '')) { scope = n; break; }
        }
        const candidates = [];
        walk(scope, node => {
            if (!isActive(node)) return;
            const button = node.getComponent?.(window.cc?.Button);
            if (!button || button.enabled === false || button.interactable === false) return;
            const events = (button.clickEvents || []).filter(event =>
                isWindowCloseHandler(event.handler));
            if (events.length === 1 && button.clickEvents.length === 1) candidates.push({node, button, event: events[0]});
        });
        return candidates;
    }
    async function closeOwnProfile(options = {}) {
        if (!findProfileRoot()) return {ok:true, alreadyClosed:true};
        const candidates = profileCloseCandidates();
        const diagnostics = candidates.map(c => ({path:nodePath(c.node), component:c.event.component, handler:c.event.handler}));
        if (candidates.length !== 1) return {ok:false, reason:'프로필 닫기 이벤트를 하나로 확인할 수 없음', candidates:diagnostics, buttons:listGameButtons(), closeButtons:listWindowCloseButtons()};
        const {button,event} = candidates[0];
        if (typeof event.emit !== 'function') return {ok:false,reason:'닫기 이벤트 emit 없음',candidates:diagnostics};
        event.emit([button]);
        const deadline = Date.now() + (options.timeout ?? 3000);
        while (!disposed && findProfileRoot() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve,100));
        return {ok:!disposed && !findProfileRoot(), reason:disposed ? '종료됨' : findProfileRoot() ? '닫기 이벤트 호출 후 창이 아직 열려 있음' : undefined, target:diagnostics[0]};
    }
    function selectedProfileTab(name) {
        if (!findProfileRoot()) return null;
        return profileModule.collectToggles().find(tab => name ? tab.name === name || tab.text === name : tab.toggle.isChecked);
    }
    function readCurrentProfileItems() {
        const tab = selectedProfileTab();
        if (!tab) return {ok:false,reason:'열린 프로필에서 선택된 탭을 확인할 수 없음'};
        const items = profileModule.collectCurrentItems();
        return {ok:!!profileModule.findContentRoot(), toggle:tab.name, name:tab.text, snapshot:true, count:items.length, items};
    }
    async function selectProfileTab(name) {
        const tab = selectedProfileTab(name);
        if (!tab) return {ok:false,reason:'프로필을 먼저 열거나 탭 이름을 확인하세요'};
        tab.toggle.check();
        return {ok:!!tab.toggle.isChecked,toggle:tab.name,name:tab.text};
    }
    async function collectProfileTab(name, options = {}) {
        const tab = selectedProfileTab(name);
        if (!tab) return {ok:false,reason:'프로필을 먼저 열거나 탭 이름을 확인하세요'};
        const result = await profileModule.collectTab(tab, options);
        return { ...result, ok:!!result.loaded && !!result.stable };
    }

        function isWindowCloseHandler(handler) {
        const name=String(handler || '').replace(/callback/ig,'');
        return /^(?:(?:on|btn|button|click|clicked|handle|close|back|return|pressed|tap|_))+$/i.test(name) && /close|back|return/i.test(name);
    }
    // General controls use live component references; no coordinates or guessed menu paths.
    const gameButtonIds = new WeakMap();
    let gameButtonSequence = 0;
    const gameActionBindings = new Map();
    const gameMacros = new Map();
    const hiddenGameButtons = new Map();
    const hiddenPanelButtons = new Set();
    const controlsStorageKey = 'TOPWAR_NAV.controls.v1';
    let macroRuntime = null;

    try {
        const saved = JSON.parse(localStorage.getItem(controlsStorageKey) || '{}');
        for (const [key,value] of saved.hidden || []) hiddenGameButtons.set(key,value);
        for (const [key,value] of saved.actions || Object.entries(previousNav?.getGameActions?.() || {})) gameActionBindings.set(key,value);
        for (const [name,value] of saved.macros || Object.entries(previousNav?.getGameMacros?.() || {})) gameMacros.set(name,value);
        for (const label of saved.panel || []) hiddenPanelButtons.add(label);
    } catch (error) { console.warn('[TOPWAR_NAV] 버튼 설정 읽기 실패',error); }

    function saveGameControls() {
        try {
            localStorage.setItem(controlsStorageKey,JSON.stringify({
                hidden:[...hiddenGameButtons],
                actions:[...gameActionBindings],
                macros:[...gameMacros],
                panel:[...hiddenPanelButtons]
            }));
            return true;
        }
        catch (error) { console.warn('[TOPWAR_NAV] 버튼 설정 저장 실패',error); return false; }
    }
    function gameControlKey(row) { return JSON.stringify([row.path,row.events]); }
    function hideGameButton(id) {
        const row=listGameButtons().find(row=>row.id===id);
        if (!row) return {ok:false,reason:'현재 버튼을 찾지 못함'};
        hiddenGameButtons.set(gameControlKey(row),row);
        return {ok:true,persisted:saveGameControls()};
    }
    function restoreGameButton(key) { const ok=hiddenGameButtons.delete(key);return {ok,persisted:saveGameControls()}; }
    function removeGameAction(name) { const ok=gameActionBindings.delete(name);return {ok,persisted:saveGameControls()}; }
    let lastOpenedRoots = [];
    function gameNodes() {
        const nodes = new Set();
        walk(scene(), node => { if (isActive(node)) nodes.add(node); });
        return nodes;
    }
    function gameButtonRows() {
        const rows = [];
        if (!window.cc?.Button) return rows;
        walk(scene(), node => {
            if (!isActive(node)) return;
            const toggle = window.cc.Toggle && node.getComponent?.(window.cc.Toggle);
            const component = toggle || node.getComponent?.(window.cc.Button);
            const listeners = ['click','toggle','touchstart','touchend'].filter(type => node.hasEventListener?.(type));
            if (!component && !listeners.length) return;
            const button = component || node;
            const method = toggle && typeof toggle.check === 'function' ? 'toggle.check' :
                (button.clickEvents || []).length ? 'clickEvents' :
                listeners.includes('click') && typeof node.emit === 'function' ? 'node.click' : null;
            if (!gameButtonIds.has(button)) gameButtonIds.set(button, 'button-' + ++gameButtonSequence);
            const events = (toggle ? toggle.checkEvents || [] : button.clickEvents || []).filter(Boolean);
            const texts = [];
            walk(node, child => {
                if (!isActive(child)) return;
                for (const type of [window.cc.Label, window.cc.RichText].filter(Boolean)) {
                    const value = child.getComponent?.(type)?.string;
                    if (value && texts.length < 3) texts.push(String(value));
                }
            });
            rows.push({node, button, events, toggle, method, listeners, id:gameButtonIds.get(button), name:node.name,
                path:nodePath(node), text:[...new Set(texts)].join(' / '),
                enabled:button.enabled !== false && button.interactable !== false,
                supported:!!method && (method !== 'clickEvents' || events.every(e => typeof e.emit === 'function'))});
        });
        return rows;
    }
    function describeGameButton(row) {
        return {id:row.id,name:row.name,path:row.path,text:row.text,enabled:row.enabled,supported:row.supported,method:row.method,listeners:row.listeners,checked:row.toggle ? !!row.toggle.isChecked : undefined,
            events:row.events.map(e => ({component:e.component,handler:e.handler}))};
    }
    function listGameButtons() { return gameButtonRows().map(describeGameButton); }
    function withinGameRoot(node, ancestor) {
        for (let n=node;n;n=n.parent) if (n === ancestor) return true;
        return false;
    }
    function listWindowCloseButtons() {
        return gameButtonRows().filter(row => row.events.some(e => isWindowCloseHandler(e.handler)))
            .map(row => ({...describeGameButton(row),inLastOpenedWindow:lastOpenedRoots.some(n => withinGameRoot(row.node,n))}));
    }
    async function pressGameButton(id, options = {}) {
        const row = gameButtonRows().find(row => row.id === id);
        if (!row) return {ok:false,reason:'버튼이 현재 화면에 없습니다. 목록을 새로 읽으세요.'};
        if (!row.enabled || !row.supported) return {ok:false,reason:'비활성 항목이거나 실행 가능한 연결을 확인하지 못했습니다.',target:describeGameButton(row)};
        const before = gameNodes();
        // Dispatch once. Never retry after a callback may already have changed the game.
        if (row.method === 'toggle.check') row.toggle.check();
        else if (row.method === 'node.click') row.node.emit('click',row.button);
        else for (const event of row.events) event.emit([row.button]);
        await new Promise(resolve => setTimeout(resolve, Math.max(0,Math.min(options.waitMs ?? 500,5000))));
        if (disposed) return {ok:false,reason:'종료됨',dispatched:true};
        const after = gameNodes();
        const added = [...after].filter(node => !before.has(node));
        const roots = added.filter(node => !added.includes(node.parent));
        if (roots.length) lastOpenedRoots = roots;
        else lastOpenedRoots = lastOpenedRoots.filter(node => after.has(node));
        return {ok:true,dispatched:true,target:describeGameButton(row),
            opened:roots.map(nodePath),hidden:[...before].filter(node => !after.has(node)).map(nodePath),
            closeButtons:listWindowCloseButtons()};
    }
    async function closeLastWindow(options = {}) {
        const live = gameNodes();
        lastOpenedRoots = lastOpenedRoots.filter(node => live.has(node));
        if (!lastOpenedRoots.length) return {ok:false,reason:'추적 중인 창이 없습니다. 닫기 후보에서 직접 선택하세요.'};
        const candidates = listWindowCloseButtons().filter(row => row.inLastOpenedWindow && row.enabled && row.supported);
        if (candidates.length !== 1) return {ok:false,reason:'닫기 후보를 하나로 확정할 수 없습니다. 목록에서 선택하세요.',candidates};
        const expected = lastOpenedRoots.slice();
        const result = await pressGameButton(candidates[0].id,options);
        const closed = expected.every(node => !gameNodes().has(node));
        return {...result,ok:result.ok && closed,closed,reason:closed ? undefined : '닫기 이벤트 호출 후 창이 아직 활성 상태입니다.'};
    }
    function bindGameAction(name,id) {
        const row = gameButtonRows().find(row => row.id === id);
        if (!name || !row) return {ok:false,reason:'이름과 현재 버튼을 확인하세요.'};
        const descriptor=describeGameButton(row);
        gameActionBindings.set(name,descriptor);
        return {ok:true,name,target:descriptor,persisted:saveGameControls()};
    }
    async function runGameAction(name,options) {
        const binding=gameActionBindings.get(name);
        if (!binding) return {ok:false,reason:'등록되지 않은 동작'};
        const matches=gameButtonRows().filter(row => row.path === binding.path && JSON.stringify(describeGameButton(row).events) === JSON.stringify(binding.events));
        if(matches.length !== 1) return {ok:false,reason:'저장된 동작의 버튼이 없거나 중복됩니다.'};
        return pressGameButton(matches[0].id,options);
    }


    /* ============================================================
     * MACRO ENGINE
     *
     * 저장된 동작 + 대기 + Navigator 기본 동작을 순서대로 실행한다.
     * 저장된 동작은 실행할 때마다 현재 Scene에서 버튼을 다시 찾는다.
     * ============================================================ */

    const MACRO_BUILTINS = new Map([
        ['프로필', options => openOwnProfile(options)],
        ['프로필 닫기', options => closeOwnProfile(options)],
        ['프로필 수집', options => profileModule.collectAll(options)],
        ['기지', options => goto(STATE.BASE, options)],
        ['월드', options => goto(STATE.WORLD, options)],
        ['월드맵', options => goto(STATE.WORLD_MAP, options)]
    ]);

    function cloneMacroSteps(steps) {
        return normalizeMacroSteps(steps).map(step => ({...step}));
    }

    function normalizeMacroSteps(steps) {
        if (!Array.isArray(steps)) return [];
        const normalized=[];
        for (const source of steps) {
            if (source?.type === 'wait') {
                normalized.push({
                    type:'wait',
                    ms:Math.max(0,Math.min(600000,Number(source.ms) || 0))
                });
                continue;
            }
            if (source?.type !== 'action') continue;
            const name=String(source.name || '').trim();
            if (!name) continue;
            normalized.push({
                type:'action',
                kind:source.kind === 'builtin' ? 'builtin' : 'saved',
                name
            });
        }
        return normalized;
    }

    function validateGameMacro(name,steps) {
        name=String(name || '').trim();
        if (!name) return {ok:false,reason:'매크로 이름을 입력하세요.'};
        const normalized=normalizeMacroSteps(steps);
        if (!normalized.length) return {ok:false,reason:'매크로 동작이 없습니다.'};
        if (!normalized.some(step => step.type === 'action')) return {ok:false,reason:'실행할 동작이 하나 이상 필요합니다.'};
        for (let index=0; index<normalized.length; index++) {
            const step=normalized[index];
            if (step.type !== 'action') continue;
            if (step.kind === 'saved' && !gameActionBindings.has(step.name)) {
                return {ok:false,reason:`저장된 동작 없음: ${step.name}`,step:index};
            }
            if (step.kind === 'builtin' && !MACRO_BUILTINS.has(step.name)) {
                return {ok:false,reason:`기본 동작 없음: ${step.name}`,step:index};
            }
        }
        return {ok:true,name,steps:normalized};
    }

    function saveGameMacro(name,steps) {
        const checked=validateGameMacro(name,steps);
        if (!checked.ok) return checked;
        const macro={
            version:1,
            name:checked.name,
            steps:checked.steps,
            updatedAt:Date.now()
        };
        gameMacros.set(checked.name,macro);
        return {ok:true,name:checked.name,macro,persisted:saveGameControls()};
    }

    function renameGameMacro(oldName,newName,steps) {
        oldName=String(oldName || '').trim();
        newName=String(newName || '').trim();
        const checked=validateGameMacro(newName,steps);
        if (!checked.ok) return checked;
        if (oldName && oldName !== newName) gameMacros.delete(oldName);
        const macro={
            version:1,
            name:newName,
            steps:checked.steps,
            updatedAt:Date.now()
        };
        gameMacros.set(newName,macro);
        return {ok:true,name:newName,renamedFrom:oldName || undefined,macro,persisted:saveGameControls()};
    }

    function removeGameMacro(name) {
        const ok=gameMacros.delete(String(name || '').trim());
        return {ok,persisted:saveGameControls()};
    }

    function waitGameMacro(ms,runtime) {
        ms=Math.max(0,Number(ms) || 0);
        if (!ms) return Promise.resolve(!runtime.cancelled && !disposed);
        return new Promise(resolve => {
            let finished=false;
            const finish=value => {
                if (finished) return;
                finished=true;
                if (runtime.timer) clearTimeout(runtime.timer);
                runtime.timer=null;
                runtime.waitResolve=null;
                resolve(value);
            };
            runtime.waitResolve=finish;
            runtime.timer=setTimeout(() => finish(!runtime.cancelled && !disposed),ms);
        });
    }

    function stopGameMacro() {
        const runtime=macroRuntime;
        if (!runtime) return {ok:true,alreadyStopped:true};
        runtime.cancelled=true;
        if (runtime.waitResolve) runtime.waitResolve(false);
        return {ok:true,stopped:runtime.name,step:runtime.index};
    }

    async function runGameMacroAction(step,options={}) {
        if (step.kind === 'saved') return runGameAction(step.name,options);
        if (step.kind === 'builtin') {
            const action=MACRO_BUILTINS.get(step.name);
            if (!action) return {ok:false,reason:`기본 동작 없음: ${step.name}`};
            return action(options);
        }
        return {ok:false,reason:`알 수 없는 매크로 동작: ${step.kind}`};
    }

    async function runGameMacro(name,options={}) {
        name=String(name || '').trim();
        if (macroRuntime) return {ok:false,reason:'이미 다른 매크로가 실행 중입니다.',running:macroRuntime.name};
        const macro=gameMacros.get(name);
        if (!macro) return {ok:false,reason:`등록되지 않은 매크로: ${name}`};
        const steps=normalizeMacroSteps(macro.steps);
        const runtime={
            name,
            startedAt:Date.now(),
            index:-1,
            total:steps.length,
            phase:'START',
            current:null,
            cancelled:false,
            timer:null,
            waitResolve:null
        };
        macroRuntime=runtime;
        const results=[];
        try {
            for (let index=0; index<steps.length; index++) {
                if (disposed || runtime.cancelled) return {ok:false,cancelled:true,name,index,results};
                const step=steps[index];
                runtime.index=index;
                runtime.current=step;
                if (step.type === 'wait') {
                    runtime.phase='WAIT';
                    log(`[매크로] ${name} · ${step.ms / 1000}초 대기`);
                    const continued=await waitGameMacro(step.ms,runtime);
                    if (!continued) return {ok:false,cancelled:true,name,index,results};
                    results.push({index,type:'wait',ms:step.ms,ok:true});
                    continue;
                }
                runtime.phase='ACTION';
                log(`[매크로] ${name} · ${step.name}`);
                let result;
                try {
                    result=await runGameMacroAction(step,options);
                } catch (error) {
                    result={ok:false,reason:error?.message || String(error),error};
                }
                results.push({index,step,result});
                if (!result?.ok) {
                    return {
                        ok:false,
                        name,
                        failedStep:index,
                        failedAction:step.name,
                        reason:result?.reason || '동작 실행 실패',
                        result,
                        results
                    };
                }
                if (runtime.cancelled) return {ok:false,cancelled:true,name,index,results};
            }
            return {ok:true,name,elapsed:Date.now()-runtime.startedAt,results};
        } finally {
            if (runtime.timer) clearTimeout(runtime.timer);
            if (macroRuntime === runtime) macroRuntime=null;
        }
    }

    function getGameMacroStatus() {
        if (!macroRuntime) return null;
        return {
            name:macroRuntime.name,
            index:macroRuntime.index,
            total:macroRuntime.total,
            phase:macroRuntime.phase,
            current:macroRuntime.current ? {...macroRuntime.current} : null,
            startedAt:macroRuntime.startedAt,
            cancelled:macroRuntime.cancelled
        };
    }
    function mountGameControls(api) {
        const section=document.createElement('div');

        const makePanel=(id,title)=>{
            const panel=document.createElement('details');panel.id=id;
            panel.style.cssText='border-top:1px solid #425063;margin-top:6px;padding:4px 0';
            const header=document.createElement('summary');header.textContent=title;
            header.style.cssText='cursor:pointer;font-weight:bold;padding:8px';panel.appendChild(header);
            root.querySelector('.body').appendChild(panel);
            return panel;
        };
        const searchPanel=makePanel('topwar-nav-search','버튼 검색 · 관리');
        const detailPanel=makePanel('topwar-nav-details','상세 버튼 · 저장한 동작');
        const macroPanel=makePanel('topwar-nav-macro','연속 작업 · 매크로');
        const savedList=document.createElement('div');detailPanel.appendChild(savedList);
        const summary=document.createElement('summary'); summary.textContent='화면 버튼 · 창 열기/닫기';
        summary.style.cssText='cursor:pointer;padding:8px'; // Section title is provided by the containing disclosure.
        const body=document.createElement('div'); body.style.cssText='padding:8px;display:grid;gap:6px';section.appendChild(body);
        const filter=document.createElement('input');filter.placeholder='이름 / 경로 / 이벤트 검색';filter.style.cssText='width:100%;box-sizing:border-box;color:#111';body.appendChild(filter);
        const status=document.createElement('div');body.appendChild(status);
        const toolbar=document.createElement('div');toolbar.style.cssText='display:flex;gap:4px;flex-wrap:wrap';body.appendChild(toolbar);
        const list=document.createElement('div');list.style.cssText='max-height:260px;overflow:auto;display:grid;gap:5px';detailPanel.appendChild(list);
        let closeOnly=false, hiddenOnly=false;
        const existingButtons=[...root.querySelectorAll('button')].map(node=>({node,label:node.textContent}));
        const applyPanelVisibility=()=>existingButtons.forEach(({node,label})=>{node.hidden=hiddenPanelButtons.has(label);node.style.display=node.hidden?'none':'';});
        applyPanelVisibility();
        const button=(parent,label,action)=>{const b=document.createElement('button');b.className='tool';b.textContent=label;b.addEventListener('click',action,{signal:uiEvents.signal});parent.appendChild(b);return b;};

        /* -------------------- Macro editor UI -------------------- */
        const macroBody=document.createElement('div');
        macroBody.style.cssText='padding:8px;display:grid;gap:7px';
        macroPanel.appendChild(macroBody);

        const macroName=document.createElement('input');
        macroName.placeholder='매크로 이름 (예: 암흑오딘 검색)';
        macroName.style.cssText='width:100%;box-sizing:border-box;color:#111';
        macroBody.appendChild(macroName);

        const macroActionRow=document.createElement('div');
        macroActionRow.style.cssText='display:flex;gap:4px';
        macroBody.appendChild(macroActionRow);
        const macroAction=document.createElement('select');
        macroAction.style.cssText='min-width:0;flex:1;color:#111';
        macroActionRow.appendChild(macroAction);

        const macroWaitRow=document.createElement('div');
        macroWaitRow.style.cssText='display:flex;gap:4px;align-items:center';
        macroBody.appendChild(macroWaitRow);
        const macroWait=document.createElement('input');
        macroWait.type='number';macroWait.min='0.1';macroWait.step='0.1';macroWait.value='1';
        macroWait.style.cssText='width:76px;color:#111';
        macroWaitRow.appendChild(macroWait);
        const waitUnit=document.createElement('span');waitUnit.textContent='초';macroWaitRow.appendChild(waitUnit);

        const macroDraftList=document.createElement('div');
        macroDraftList.style.cssText='border:1px solid #444;border-radius:4px;padding:5px;display:grid;gap:4px;max-height:240px;overflow:auto';
        macroBody.appendChild(macroDraftList);

        const macroControls=document.createElement('div');
        macroControls.style.cssText='display:flex;gap:4px;flex-wrap:wrap';
        macroBody.appendChild(macroControls);
        const macroStatus=document.createElement('small');
        macroStatus.style.cssText='color:#aaa;min-height:14px';
        macroBody.appendChild(macroStatus);
        const savedMacros=document.createElement('div');
        savedMacros.style.cssText='border-top:1px solid #555;padding-top:7px;display:grid;gap:4px';
        macroBody.appendChild(savedMacros);

        let macroDraft=[];
        let editingMacroName=null;

        const renderMacroActions=()=>{
            const previous=macroAction.value;
            macroAction.replaceChildren();
            const placeholder=document.createElement('option');
            placeholder.value='';placeholder.textContent='동작 선택';macroAction.appendChild(placeholder);
            for(const [name] of gameActionBindings){
                const option=document.createElement('option');
                option.value=JSON.stringify({kind:'saved',name});
                option.textContent='[저장] '+name;
                macroAction.appendChild(option);
            }
            for(const [name] of MACRO_BUILTINS){
                const option=document.createElement('option');
                option.value=JSON.stringify({kind:'builtin',name});
                option.textContent='[기본] '+name;
                macroAction.appendChild(option);
            }
            if([...macroAction.options].some(option=>option.value===previous)) macroAction.value=previous;
        };

        const renderMacroDraft=()=>{
            macroDraftList.replaceChildren();
            if(!macroDraft.length){
                const empty=document.createElement('small');empty.textContent='동작과 대기를 순서대로 추가하세요.';macroDraftList.appendChild(empty);return;
            }
            macroDraft.forEach((step,index)=>{
                const row=document.createElement('div');
                row.style.cssText='display:flex;align-items:center;gap:3px;background:#202026;padding:4px;border-radius:3px';
                const text=document.createElement('span');text.style.cssText='flex:1;overflow-wrap:anywhere';
                text.textContent=step.type==='wait' ? `${index+1}. 대기 ${step.ms/1000}초` : `${index+1}. ${step.kind==='builtin'?'[기본]':'[저장]'} ${step.name}`;
                row.appendChild(text);
                const up=button(row,'↑',()=>{if(index<=0)return;[macroDraft[index-1],macroDraft[index]]=[macroDraft[index],macroDraft[index-1]];renderMacroDraft();});
                up.disabled=index===0;
                const down=button(row,'↓',()=>{if(index>=macroDraft.length-1)return;[macroDraft[index+1],macroDraft[index]]=[macroDraft[index],macroDraft[index+1]];renderMacroDraft();});
                down.disabled=index===macroDraft.length-1;
                button(row,'×',()=>{macroDraft.splice(index,1);renderMacroDraft();});
                macroDraftList.appendChild(row);
            });
        };

        const resetMacroEditor=()=>{
            editingMacroName=null;
            macroName.value='';
            macroDraft=[];
            renderMacroDraft();
        };

        const renderSavedMacros=()=>{
            savedMacros.replaceChildren();
            const title=document.createElement('strong');title.textContent='저장한 매크로';savedMacros.appendChild(title);
            if(!gameMacros.size){
                const empty=document.createElement('small');empty.textContent='저장된 매크로가 없습니다.';savedMacros.appendChild(empty);return;
            }
            for(const [name,macro] of gameMacros){
                const row=document.createElement('div');row.style.cssText='display:flex;gap:3px;align-items:center';
                const play=button(row,'▶ '+name,()=>run('매크로 '+name,()=>api.runGameMacro(name)));
                play.style.flex='1';
                button(row,'편집',()=>{
                    editingMacroName=name;
                    macroName.value=name;
                    macroDraft=cloneMacroSteps(macro.steps);
                    macroPanel.open=true;
                    renderMacroDraft();
                });
                button(row,'삭제',()=>run('매크로 삭제 '+name,()=>api.removeGameMacro(name)));
                savedMacros.appendChild(row);
                const preview=document.createElement('small');
                preview.style.cssText='color:#777;padding-left:3px;overflow-wrap:anywhere';
                preview.textContent=normalizeMacroSteps(macro.steps).map(step=>step.type==='wait'?`${step.ms/1000}초`:`[${step.name}]`).join(' → ');
                savedMacros.appendChild(preview);
            }
        };

        const renderMacroStatus=()=>{
            const state=api.getGameMacroStatus();
            if(!state){macroStatus.textContent=editingMacroName?`편집 중: ${editingMacroName}`:'대기 중';return;}
            const current=state.current?.type==='wait' ? `${state.current.ms/1000}초 대기` : state.current?.name || '';
            macroStatus.textContent=`실행 중: ${state.name} · ${state.index+1}/${state.total} · ${current}`;
        };

        const renderMacroUI=()=>{
            renderMacroActions();
            renderMacroDraft();
            renderSavedMacros();
            renderMacroStatus();
        };

        const run=async(label,action)=>{
            try{
                const result=await action();
                log(label+(result?.ok?' 완료':' 실패'),result);
                render();
            }catch(error){recordError(label,error);}
        };

        button(macroActionRow,'동작 추가',()=>{
            if(!macroAction.value)return;
            const selected=JSON.parse(macroAction.value);
            macroDraft.push({type:'action',kind:selected.kind,name:selected.name});
            renderMacroDraft();
        });
        button(macroWaitRow,'대기 추가',()=>{
            const seconds=Number(macroWait.value);
            if(!Number.isFinite(seconds)||seconds<=0)return;
            macroDraft.push({type:'wait',ms:Math.round(seconds*1000)});
            renderMacroDraft();
        });
        button(macroControls,'저장',()=>run('매크로 저장',()=>{
            const name=macroName.value.trim();
            const result=editingMacroName ? api.renameGameMacro(editingMacroName,name,macroDraft) : api.saveGameMacro(name,macroDraft);
            if(result.ok){editingMacroName=name;macroDraft=cloneMacroSteps(result.macro.steps);}
            return result;
        }));
        button(macroControls,'새로 만들기',()=>{resetMacroEditor();renderMacroUI();});
        button(macroControls,'■ 중지',()=>{const result=api.stopGameMacro();log('매크로 중지',result);renderMacroStatus();});

        const macroUiTimer=setInterval(renderMacroStatus,250);
        uiEvents.signal.addEventListener('abort',()=>clearInterval(macroUiTimer),{once:true});

        const render=()=>{
            list.replaceChildren();
            const all=hiddenOnly?[...hiddenGameButtons.values()]:closeOnly?listWindowCloseButtons():listGameButtons();
            const query=filter.value.toLowerCase();
            const rows=all.filter(row=>(hiddenOnly || !hiddenGameButtons.has(gameControlKey(row))) && JSON.stringify(row).toLowerCase().includes(query));
            status.textContent=rows.length+'개 · 실행은 이벤트 호출 결과이며 창 열림 보장은 아닙니다.';
            for(const row of rows){
                const item=document.createElement('div');item.style.cssText='border-top:1px solid #555;padding:5px 0;overflow-wrap:anywhere';list.appendChild(item);
                const label=document.createElement('div');label.textContent=(row.text||row.name)+(row.inLastOpenedWindow?' · 방금 연 창':'');item.appendChild(label);
                const detail=document.createElement('small');detail.textContent=row.path+' · '+(row.method || '추가 조사 필요')+' · '+(row.listeners || []).join(', ')+' · '+row.events.map(e=>e.component+'.'+e.handler).join(', ');item.appendChild(detail);
                const actions=document.createElement('div');item.appendChild(actions);
                if(hiddenOnly){button(actions,'목록 복구',()=>run('목록 복구',()=>restoreGameButton(gameControlKey(row))));continue;}
                button(actions,'목록에서 제거',()=>run('목록 제거',()=>api.hideGameButton(row.id)));
                const execute=button(actions,closeOnly?'닫기 실행':'실행',()=>run(row.name,()=>api.pressGameButton(row.id)));
                execute.disabled=!row.enabled||!row.supported;
                if(!row.supported){const note=document.createElement('div');note.textContent='실행 연결 미확인 · 버튼 조사 출력 필요';item.appendChild(note);}
                const name=document.createElement('input');name.placeholder='저장 이름 (예: 검색 열기)';name.style.cssText='width:155px;color:#111';actions.appendChild(name);
                button(actions,'동작 저장',()=>run('동작 저장',()=>api.bindGameAction(name.value.trim(),row.id)));
            }
            savedList.replaceChildren();
            const savedTitle=document.createElement('strong');savedTitle.textContent='저장한 동작';savedList.appendChild(savedTitle);
            for(const [name] of gameActionBindings) {
                const row=document.createElement('div');savedList.appendChild(row);
                button(row,name,()=>run(name,()=>api.runGameAction(name)));
                button(row,'삭제',()=>run('동작 삭제',()=>api.removeGameAction(name)));
            }
            renderMacroActions();
            renderSavedMacros();
            renderMacroStatus();
        };
        button(toolbar,'버튼 새로 읽기',()=>{closeOnly=false;hiddenOnly=false;detailPanel.open=true;render();});
        button(toolbar,'닫기 후보',()=>{closeOnly=true;hiddenOnly=false;render();});
        button(toolbar,'방금 연 창 닫기',()=>run('창 닫기',()=>api.closeLastWindow()));
        button(toolbar,'버튼 조사 출력',()=>run('버튼 조사',()=>({ok:true,buttons:listGameButtons()})));
        button(toolbar,'제거한 목록 / 복구',()=>{hiddenOnly=true;render();});
        const management=document.createElement('details');body.appendChild(management);
        const title=document.createElement('summary');title.textContent='기존 패널 버튼 관리';management.appendChild(title);
        for(const {node,label} of existingButtons){
            const line=document.createElement('label');line.style.display='block';management.appendChild(line);
            const check=document.createElement('input');check.type='checkbox';check.checked=!hiddenPanelButtons.has(label);line.appendChild(check);
            line.appendChild(document.createTextNode(label));
            check.addEventListener('change',()=>{if(check.checked)hiddenPanelButtons.delete(label);else hiddenPanelButtons.add(label);saveGameControls();applyPanelVisibility();},{signal:uiEvents.signal});
        }
        filter.addEventListener('input',render,{signal:uiEvents.signal});
        searchPanel.appendChild(section);

        root.querySelector('.body').style.cssText+=';max-height:75vh;overflow:auto';
        // Lazy scan keeps UI installation independent of scene errors.
        status.textContent='버튼 새로 읽기를 누르세요.';
        renderMacroUI();
    }


    async function runProfileTask(task) {
        if (disposed || moving || profileBusy) return { ok: false, reason: '종료되었거나 작업 진행 중' };
        profileBusy = true;
        const previousDisabled = moveButtons.map(button => button.disabled);
        moveButtons.forEach(button => { button.disabled = true; });
        try { return await task(); }
        catch (error) { return recordError('프로필', error); }
        finally {
            profileBusy = false;
            moveButtons.forEach((button, i) => { button.disabled = previousDisabled[i]; });
        }
    }

    const api = {
        integrationVersion: '0.4.0-profile.12-macro.1',
        hideGameButton, restoreGameButton, removeGameAction,
        getHiddenGameButtons: () => Object.fromEntries(hiddenGameButtons),
        listGameButtons,
        listWindowCloseButtons,
        pressGameButton: (id, options) => runProfileTask(() => pressGameButton(id, options)),
        closeLastWindow: options => runProfileTask(() => closeLastWindow(options)),
        bindGameAction,
        runGameAction: (name, options) => runProfileTask(() => runGameAction(name, options)),
        getGameActions: () => Object.fromEntries(gameActionBindings),
        saveGameMacro,
        renameGameMacro,
        removeGameMacro,
        runGameMacro: (name, options) => runProfileTask(() => runGameMacro(name, options)),
        stopGameMacro,
        getGameMacros: () => Object.fromEntries(gameMacros),
        getGameMacroStatus,
        closeOwnProfile: options => runProfileTask(() => closeOwnProfile(options)),
        selectProfileTab: name => runProfileTask(() => selectProfileTab(name)),
        collectProfileTab: (name, options) => runProfileTask(() => collectProfileTab(name, options)),
        collectCurrentProfileTab: options => runProfileTask(() => collectProfileTab(null, options)),
        readCurrentProfileItems,
        inspectProfileClose: () => ({panel:getProfileDiagnostics(), candidates:profileCloseCandidates().map(c => ({path:nodePath(c.node),component:c.event.component,handler:c.event.handler})), buttons:listGameButtons(), closeButtons:listWindowCloseButtons()}),
        getProfileDiagnostics,
        inspectProfileItems: profileModule.inspectCurrentProfileItems,
        findOwnProfileButton,
        findProfileRoot,
        openOwnProfile: options => runProfileTask(() => openOwnProfile(options)),
        collectProfileData: options => runProfileTask(() => profileModule.collectAll(options)),
        collectProfileToggles: profileModule.collectToggles,
        getOwnedProfileItems: profileModule.getOwned,
        getUnownedProfileItems: profileModule.getUnowned,
        getUnknownProfileItems: profileModule.getUnknown,
        getProfileData: () => window.TOPWAR_PROFILE_DATA,
        getErrors: () => runtimeErrors.slice(),


        version:
            VERSION,

        STATE,

        PATH,


        detect,

        diagnose,

        getSignals,

        goto,

        waitForState,


        baseToWorld,

        worldToBase,


        worldToWorldMinimap,

        worldMinimapToWorld,

        worldMinimapToWorldMap,

        worldToWorldMap,

        worldMapToWorldMinimap,

        worldMapToWorld,


        findDirectPath,

        findNodeByName,

        findComponent,

        triggerButton,

        findBackCandidates,


        ui: {

            root,

            refresh,

            move,

            log
        },


        destroy
    };



    for (const [label, action] of [
        ['프로필', () => api.openOwnProfile()],
        ['프로필 수집', () => api.collectProfileData()],
        ['프로필 닫기', () => api.closeOwnProfile()]
    ]) {
        const button = document.createElement('button');
        button.className = 'tool';
        button.textContent = label;
        button.addEventListener('click', async () => {
            const result = await action();
            log(label + (result.ok ? ' 완료' : ' 실패'), result);
        });
        root.querySelector('.signal').parentElement.appendChild(button);
    }

    const controls = document.createElement('details');
    controls.innerHTML = '<summary style="cursor:pointer;padding:8px">개별 작업</summary>';
    const controlGrid = document.createElement('div');
    controlGrid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:8px;max-height:45vh;overflow:auto';
    controls.appendChild(controlGrid);
    root.querySelector('.body').appendChild(controls);
    const actions = [
        ['기지 → 월드', () => runProfileTask(() => api.baseToWorld())],
        ['월드 → 기지', () => runProfileTask(() => api.worldToBase())],
        ['월드 → 미니맵', () => runProfileTask(() => api.worldToWorldMinimap())],
        ['미니맵 → 월드', () => runProfileTask(() => api.worldMinimapToWorld())],
        ['미니맵 → 월드맵', () => runProfileTask(() => api.worldMinimapToWorldMap())],
        ['월드맵 → 미니맵', () => runProfileTask(() => api.worldMapToWorldMinimap())],
        ...Object.entries({"toggle1":"기지 외관","toggle3":"대열 외관","toggle4":"기지 효과","toggle5":"이동 효과","toggle6":"행군 참여","toggle7":"수호 효과","toggle8":"영광의 장식","toggle10":"기지 오라"}).map(([name,label]) => [label + ' 선택', () => api.selectProfileTab(name)]),
        ['현재 목록 읽기', () => api.readCurrentProfileItems()],
        ['현재 탭 수집', () => api.collectCurrentProfileTab()],
        ['아이템 조사', () => ({ok:true,data:api.inspectProfileItems()})],
        ['닫기 조사', () => ({ok:true,data:api.inspectProfileClose()})],
        ['보유 결과', () => ({ok:true,items:api.getOwnedProfileItems()})],
        ['미보유 결과', () => ({ok:true,items:api.getUnownedProfileItems()})],
        ['불확실 결과', () => ({ok:true,items:api.getUnknownProfileItems()})]
    ];
    for (const [label, action] of actions) {
        const button = document.createElement('button');
        button.className = 'tool'; button.textContent = label;
        button.addEventListener('click', async () => {
            try { const result = await action(); log(label + (result.ok ? ' 완료' : ' 실패'), result); }
            catch (error) { recordError(label,error); }
        }, {signal:uiEvents.signal});
        controlGrid.appendChild(button);
    }
    // Integrated build: standalone navigation control grid is intentionally not mounted.
    // Commit replacement after the original UI and integrated API are ready.
    try { previousNav?.destroy?.(); } catch (error) { recordError('이전 UI 정리', error); }
    document.querySelectorAll('#' + UI_ID).forEach(node => { if (node !== root) node.remove(); });
    document.querySelectorAll('#' + STYLE_ID).forEach(node => { if (node !== style) node.remove(); });
    // Integrated build: keep navigation UI hidden; automation uses the API internally.
    try { root.style.display = 'none'; } catch {}
    window.TOPWAR_NAV = api;
    installation.committed = true;


    /* ============================================================
     * 시작
     * ============================================================ */

    const initial =
        refresh();


    log(
        'Navigator 설치 완료',
        {

            version:
                VERSION,

            state:
                initial.state,

            reason:
                initial.reason,

            watchInterval:
                WATCH_INTERVAL
        }
    );


    startWatcher();


    console.log(

        `%c[TOPWAR_NAV ${VERSION}] installed`,

        'color:#00e676;font-weight:bold'
    );

    } catch (error) {
        if (!installation.committed) {
            installation.root?.remove();
            installation.style?.remove();
            installation.events?.abort();
        }
        console.error('[TOPWAR_NAV] 초기화 실패 (기존 인스턴스 보존)', error);
    }
})();
const state={};

  function isValidMapController(c) {
    return !!(c && typeof c.getWorldMapDataInstance === "function" && typeof c.getWorldMapComponent === "function");
  }

  function findMapController() {
    if (isValidMapController(state.mapCtrlCache)) return state.mapCtrlCache;
    const candidates = [window.NWorldController, window.NWorldMapController, window.mapCtrl];
    for (const c of candidates) {
      if (isValidMapController(c)) {
        state.mapCtrlCache = c;
        window.mapCtrl = c;
        console.log("[TopWar] mapCtrl selected from global:", c);
        return c;
      }
    }
    return null;
  }

  function getMapCtrl() {
    return findMapController();
  }

  function getWorldMapComponent() {
    return getMapCtrl()?.getWorldMapComponent?.() || null;
  }

  function range() {
    return getMapCtrl()?.getWorldMapDataInstance?.()?.status?.viewport?.range ?? null;
  }

  function clickCanvasClient(clientX, clientY) {
    const canvas = document.querySelector("canvas");
    if (!canvas) {
      console.error("[TopWar] canvas를 찾을 수 없습니다.");
      return false;
    }

    function fireMouse(type, buttons = 1) {
      canvas.dispatchEvent(new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX,
        clientY,
        screenX: clientX,
        screenY: clientY,
        button: 0,
        buttons
      }));
    }

    function firePointer(type, buttons = 1) {
      try {
        canvas.dispatchEvent(new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          clientX,
          clientY,
          screenX: clientX,
          screenY: clientY,
          button: 0,
          buttons
        }));
      } catch {}
    }

    firePointer("pointermove", 0);
    fireMouse("mousemove", 0);
    firePointer("pointerdown", 1);
    fireMouse("mousedown", 1);
    firePointer("pointerup", 0);
    fireMouse("mouseup", 0);
    fireMouse("click", 0);
    return true;
  }

  function clickCanvasRatio(rx, ry) {
    const canvas = document.querySelector("canvas");
    if (!canvas) {
      console.error("[TopWar] canvas를 찾을 수 없습니다.");
      return false;
    }
    const rect = canvas.getBoundingClientRect();
    return clickCanvasClient(rect.left + rect.width * Number(rx), rect.top + rect.height * Number(ry));
  }

  function clickCanvasCenter() {
    return clickCanvasRatio(0.5, 0.5);
  }
// Read only resource tiles already in the local map, without socket interception.
function objects(){
  const serverId=Number(range()?.k);
  if(!serverId)return [];
  const time=new Date().toISOString(),rows=[],seen=new WeakSet();
  let budget=12000;
  function visit(v,depth){
    if(!v||typeof v!=='object'||depth>6||seen.has(v)||--budget<0)return;
    seen.add(v);
    if(v.pointType!=null&&Number.isInteger(v.x)&&Number.isInteger(v.y)){
      if(Number(v.k||v.serverId)===serverId)rows.push({serverId,x:v.x,y:v.y,pointType:v.pointType,r:v.r,time,c:'localMap'});
      return;
    }
    const values=v instanceof Map?v.values():Array.isArray(v)?v:Object.values(Object.getOwnPropertyDescriptors(v)).slice(0,80).map(d=>d.value);
    for(const child of values){
      if(budget<=0)break;
      visit(child,depth+1);
    }
  }
  visit(getWorldMapComponent(),0);
  return rows;
}
async function moveMapToStableUnified(x,y,options={}){
  const serverId=Number(options.serverId??range()?.k),map=getWorldMapComponent();
  if(!serverId||!map?.onFMessage_WorldMapSetTileView)return {ok:false};
  map.onFMessage_WorldMapSetTileView({data:{x,y,s:serverId,subMap:options.subMap??range()?.sub??0,scale:options.scale??0.27,noZoomChange:true}});
  for(let i=0;i<10;i++){
    await new Promise(r=>setTimeout(r,250));
    if(i>=2&&Number(range()?.k)===serverId)return {ok:true,source:'localMap',actualServerId:serverId};
  }
  return {ok:false};
}
window.TOPWAR={mapCtrl:getMapCtrl,range,objects,moveMapToStableUnified,clickCanvasCenter,clickCanvasRatio};

(() => {
  // src/features/gather-facility/odin.js
  function facilityLog(clock = Date.now) {
    const entries = /* @__PURE__ */ new Map();
    let last = "";
    const recent = () => [...entries.values()].reverse().filter((r) => clock() - r.at < 12e4);
    return {
      capture(detail) {
        try {
          for (const point of detail.pointList) {
            if (Number(point?.pointType) !== 24 || !Number.isInteger(point.x) || !Number.isInteger(point.y)) continue;
            const serverId = Number(point.k || detail.k);
            const key = [serverId, point.x, point.y].join(":");
            const raw = JSON.stringify(point, (_, v) => typeof v === "bigint" ? String(v) : v);
            entries.delete(key);
            entries.set(key, {
              at: clock(),
              serverId,
              x: point.x,
              y: point.y,
              raw: raw.slice(0, 4096),
              type: Number(point.produce_type ?? point.r?.produce_type ?? point.extData?.produce_type)
            });
            if (entries.size > 64) entries.delete(entries.keys().next().value);
          }
        } catch {
        }
      },
      recent,
      note(text2) {
        last = String(text2).slice(0, 700);
      },
      summary() {
        return [
          "901 · 시설 24 · 최근 2분 " + recent().length + "곳",
          last,
          ...recent().slice(0, 3).map((r) => r.serverId + " (" + r.x + "," + r.y + ") " + r.raw.slice(0, 1100))
        ].filter(Boolean).join("\n");
      }
    };
  }
  function seconds(value) {
    const m = String(value ?? "").replace(/<[^>]*>/g, "").trim().match(/^(?:(\d+)\s*일\s*)?(\d+):([0-5]\d):([0-5]\d)$/);
    return m ? Number(m[1] || 0) * 86400 + Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]) : null;
  }
  function timer(components3, fields) {
    const values = /* @__PURE__ */ new Set();
    for (const c of components3) for (const k of fields) {
      const label = c?.[k];
      if (label?.node?.activeInHierarchy === false) continue;
      const n = seconds(label?.string);
      if (n !== null) values.add(n);
    }
    return values.size === 1 ? [...values][0] : null;
  }
  function labeledTime(words2, pattern) {
    const values = /* @__PURE__ */ new Set();
    words2.forEach((word, i) => {
      if (!pattern.test(word)) return;
      const value = seconds(word.replace(pattern, "").replace(/^[:：]/, "") || words2[i + 1]);
      if (value !== null) values.add(value);
    });
    return values.size === 1 ? [...values][0] : null;
  }
  function bestFit(options, left) {
    return options.filter((o) => Number.isFinite(left) && left > 0 && Number.isFinite(o.travel) && o.travel >= 0 && o.travel + 5 < left && Number.isFinite(o.collect) && o.collect > left).sort((a, b) => a.collect - b.collect || a.travel - b.travel)[0];
  }
  async function fitPreset(panel, deadline, { sample, wait: wait2, now, guard }) {
    const presets = (panel.presetMarchBtnList || []).filter((b) => b.activeInHierarchy && /^\d+$/.test(b.name));
    const current = () => Number(panel._PresetMarchNum);
    const options = [];
    function measure(button2) {
      guard();
      const units = panel.getBattleParams?.()?.armyListNew || [];
      if (!units.some((u) => Number(u.armyNum) > 0)) return;
      const { travel, collect } = sample();
      options.push({ button: button2, travel, collect });
    }
    async function select(button2) {
      guard();
      if (current() === Number(button2.name)) return true;
      const target = button2.getChildByName?.("normal");
      if (!target?.activeInHierarchy || !panel.onPresetMarchBtnClick) return false;
      panel.onPresetMarchBtnClick({ target });
      await wait2(1100);
      guard();
      return current() === Number(button2.name);
    }
    const initial = presets.find((b) => Number(b.name) === current());
    measure(initial);
    if (initial || !options.length || !bestFit(options, (deadline - now()) / 1e3)) {
      for (const b of presets) {
        if (b !== initial && await select(b)) measure(b);
      }
    }
    const left = () => Math.floor((deadline - now()) / 1e3);
    const best = bestFit(options, left());
    if (!options.length) return null;
    if (!best) {
      if (options.every((v) => v.travel == null)) throw Error("행군 시간 미확인");
      if (options.every((v) => !v.collect)) throw Error("예상 채집 시간 미확인");
      throw Error("시설 잔여 시간보다 긴 채집 편성 없음");
    }
    if (best.button && !await select(best.button)) throw Error("선택한 부대 복원 실패");
    guard();
    const again = sample();
    if (best.travel !== again.travel || best.collect !== again.collect || !bestFit([again], left()))
      throw Error("출정 직전 시간 변경");
    return { ...again, left: left() };
  }

  // src/features/gather-facility/planning.js
  var FACILITY_LIFETIME_SECONDS = 10 * 60 * 60;
  function readProfessionCell(cell) {
    const label = String(cell?.titleLabel?.string || "").replace(/<[^>]*>/g, "").trim();
    if (/^기계\s*전문가$/.test(label) || /^Mechanic Master$/i.test(label))
      return { role: "MM", careerId: 72002, label };
    if (/^전투\s*정예$/.test(label) || /^Combat Elite$/i.test(label))
      return { role: "CE", careerId: 72001, label };
    return null;
  }

  // src/features/gather-facility/runtime.js
  var RESOURCE_TYPES = [{ type: 5, name: "석유" }, { type: 7, name: "식량" }, { type: 20, name: "오딘" }];
  var visible = (n) => n?.activeInHierarchy === true && n.isValid !== false;
  var zero = (value) => value != null && /^0+$/.test(String(value));
  function nearbyCandidates(rows, home, since, now = Date.now()) {
    const byPosition = /* @__PURE__ */ new Map();
    for (const row of rows) {
      const time = Date.parse(row.time);
      if (Number(row.c) !== 901 && row.c !== "localMap" || !Number.isFinite(time) || time < since || time > now + 1e3 || Number(row.serverId) !== home.serverId || row.x == null || row.y == null || !Number.isFinite(Number(row.x)) || !Number.isFinite(Number(row.y))) continue;
      const key = `${row.x}:${row.y}`;
      if (!byPosition.has(key) || Date.parse(byPosition.get(key).time) <= time) byPosition.set(key, row);
    }
    return [...byPosition.values()].filter((row) => [4, 38].includes(Number(row.pointType)) && zero(row.r?.ownerId) && Number(row.r?.amount) > 0 && Number(row.r?.expireTime) * 1e3 > now).map((row) => ({
      x: Number(row.x),
      y: Number(row.y),
      serverId: home.serverId,
      itemId: String(row.r?.itemId ?? ""),
      resourceKey: `${home.serverId}:${row.x}:${row.y}:${row.r?.itemId ?? ""}:${row.r?.expireTime ?? ""}`,
      distance2: (Number(row.x) - home.x) ** 2 + (Number(row.y) - home.y) ** 2
    })).sort((a, b) => a.distance2 - b.distance2 || a.x - b.x || a.y - b.y);
  }
  function resourceTypeIndex(env, learned2 = /* @__PURE__ */ new Map()) {
    const types = new Map([["506", 5], ["706", 7], ["1603", 20], ...learned2]);
    const cache = env.cc?.loader?._cache;
    const roots = cache?._map ? Object.values(cache._map) : Object.values(cache || {});
    const stack = roots, seen = /* @__PURE__ */ new Set();
    while (stack.length && seen.size < 6e4) {
      const value = stack.pop();
      if (!value || typeof value !== "object" || seen.has(value)) continue;
      seen.add(value);
      for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
        if (!("value" in descriptor)) continue;
        const row = descriptor.value;
        if (!row || typeof row !== "object") continue;
        if (row.resource_type != null && row.gather_speed != null) {
          const id = String(row.id ?? key), type = Number(row.resource_type);
          if (/^\d+$/.test(id) && Number.isFinite(type)) types.set(id, type);
        }
        if (!row.node && !row._components) stack.push(row);
      }
    }
    return types;
  }
  function resourcePopupMatches(popup, target, type) {
    const tile = popup?._tileInfo, resource = popup?._resInfo;
    return !!(visible(popup?.node) && visible(popup.nobodyPopNode) && zero(tile?.extData?.ownerId) && !tile.extData.totem && resource && (!("ownerId" in resource) || zero(resource.ownerId)) && Number(tile.tileX) === target.x && Number(tile.tileY) === target.y && Number(tile.serverId) === target.serverId && (type == null || Number(resource.type) === type) && Number(resource.amount) > 0);
  }
  function sceneNodes(env, root = env.cc?.director?.getScene?.()) {
    const out = [], seen = /* @__PURE__ */ new Set(), stack = [root];
    while (stack.length && seen.size < 6e4) {
      const n = stack.pop();
      if (!n || seen.has(n) || !visible(n)) continue;
      seen.add(n);
      out.push(n);
      stack.push(...n.children || []);
    }
    return out;
  }
  function isFacilityDeployment(env, panel) {
    const nodes = sceneNodes(env, panel?.node);
    if (nodes.some((n) => n._components?.some((c) => env.cc.js.getClassName(c) === "MarchCreatTowerTipsComponent"))) return true;
    const labels4 = nodes.flatMap((n) => (n._components || []).filter((c) => ["cc.Label", "cc.RichText"].includes(env.cc.js.getClassName(c))).map((c) => String(c.string || "").replace(/\s/g, "")));
    return labels4.includes("예상건설시간:") && labels4.includes("건설필요자원:");
  }
  function facilityCostConfirmButtons(env) {
    const normalize = (value) => String(value || "").replace(/<[^>]*>/g, "").replace(/\s/g, "");
    const buttons = /* @__PURE__ */ new Set();
    for (const dialog of sceneNodes(env).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "ConfirmPanel")) {
      const content = visible(dialog.richTextContent?.node) ? dialog.richTextContent.string : dialog.LabContent?.string;
      if (!/^시설을건설하려면(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[KMBT])?(?:식량|석유|골드)(?:이|가)필요합니다[.!。]?건설하시겠습니까[?？]?$/i.test(normalize(content))) continue;
      const node = dialog.BtnSure, button2 = node?.getComponent?.(env.cc.Button);
      const events = button2?.clickEvents?.filter((e) => e.handler === "OnSureClick" && e.target === dialog.node);
      if (visible(node) && button2?.interactable !== false && normalize(dialog.LabBtnSure?.string) === "확인" && events?.length === 1)
        buttons.add(node);
    }
    return [...buttons];
  }
  function ownedResourceFacilities(items) {
    const found = /* @__PURE__ */ new Map();
    for (const item of items) {
      const type = Number(item?._cfg?.produce_type), data = item?._data;
      if (!RESOURCE_TYPES.some((r) => r.type === type) || Number(data?.pt?.pointType) !== 24) continue;
      if (data.bid == null || data.id == null || !Number.isInteger(data.pt.x) || !Number.isInteger(data.pt.y))
        throw Error("기존 시설 상세 정보 확인 실패");
      found.set(type, {
        type,
        x: data.pt.x,
        y: data.pt.y,
        serverId: Number(data.serverId),
        facilityId: String(data.id),
        remainingText: String(item.timeLeftLabel?.string || ""),
        underConstruction: visible(item.buildingNode)
      });
    }
    return found;
  }
  function createGatherFacility(env = globalThis) {
    let running = false, cancelled = false, message = "준비", results = [], job = null, profession = null, facilityList = null;
    const rejected = /* @__PURE__ */ new Set(), listRetriedTypes = /* @__PURE__ */ new Set();
    const now = () => env.Date?.now?.() ?? Date.now();
    const read = (type) => sceneNodes(env).flatMap((n) => n._components || []).find((c) => env.cc.js.getClassName(c) === type);
    const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() || env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() || env.TOPWAR_TRUCK_SCANNER?.state?.().running || env.TOPWAR_TITAN_MAP_AUTO?.state?.().enabled || env.TOPWAR_MARCH_LIVE_TEST?.running);
    const safe = () => {
      managed?.signal.throwIfAborted();
      if (cancelled) throw Error("사용자 중지");
      if (busy()) throw Error("다른 자동화 대기 중");
    };
    let interruptWait = null;
    const wait2 = async (ms, retry = false) => {
      if (!cancelled) await new Promise((resolve) => {
        const timer2 = env.setTimeout(resolve, ms);
        interruptWait = () => {
          env.clearTimeout?.(timer2);
          resolve();
        };
      });
      interruptWait = null;
      if (!retry) {
        managed?.signal.throwIfAborted();
        if (cancelled) throw Error("사용자 중지");
      }
    };
    async function until(check, reason, timeout = 1e4, retry = null) {
      let nextNotice = now() + timeout;
      for (; ; ) {
        safe();
        let value;
        try {
          value = check();
        } catch (error) {
          message = error.message + " · 다시 확인 중";
        }
        if (value) return value;
        if (now() >= nextNotice) {
          if (managed || reason === "채집 화면 닫기 실패" || reason === "빠른 편성 후 병력 미확인" || reason === "빠른 출정 결과 미확인" || reason === "오딘 파견 미확인") throw Object.assign(Error(reason), { facilityBlocked: true });
          message = reason + " · 계속 대기 중";
          if (retry) {
            safe();
            await retry();
          }
          nextNotice = now() + timeout;
        }
        await wait2(150);
      }
    }
    function marches() {
      const ui = read("NWorldMapUIMyMarchComponent");
      const match = String(ui?.myMarchLabel?.string || "").match(/(\d+)\s*\/\s*(\d+)/);
      if (!match || Number(match[2]) <= 0) throw Error("빈 대열 수를 확인하지 못했습니다");
      const cells = (ui.cells || []).filter((c) => c?._marchId && c.node?.active !== false);
      const ids = new Set(cells.map((c) => String(c._marchId)));
      if (ids.size !== Number(match[1])) throw Error("내 출정 대열 목록 로딩 중 · 잠시 후 다시 실행해 주세요");
      return { used: Number(match[1]), max: Number(match[2]), ids, cells };
    }
    const availableMarches = (q) => Math.max(0, q.max - q.used);
    const fullMarchMessage = "빈 대열 없음";
    function requireSlot() {
      safe();
      if (!availableMarches(marches())) throw Object.assign(Error(fullMarchMessage), { facilityBlocked: true });
    }
    function newMarch(before, target) {
      let current;
      try {
        current = marches();
      } catch {
        return null;
      }
      const fresh = current.cells.filter((c) => !before.ids.has(String(c._marchId)));
      for (const cell of fresh) {
        const march = cell.getMarchInfo?.(cell._marchId);
        if (march && Number(march.target_tx) === target.x && Number(march.target_ty) === target.y)
          return String(cell._marchId);
      }
      return null;
    }
    async function closePopup() {
      const popup = read("NWorldResourcePopup");
      if (!popup) return;
      if (typeof popup.close !== "function") throw Error("자원 팝업을 닫을 수 없습니다");
      safe();
      popup.close();
      await until(() => !read("NWorldResourcePopup"), "자원 팝업 닫기 실패");
    }
    async function move2(target, scale = 1) {
      safe();
      const result = await env.TOPWAR.moveMapToStableUnified(target.x, target.y, {
        serverId: target.serverId,
        scale,
        collectCache: false,
        maxRetries: 0,
        wait901Timeout: 3500
      });
      safe();
      if (result?.ok && result.source === "localMap") return;
      const alreadyLoaded = result?.reason === "no network 901 and no cache objects" && Number(result.actualServerId) === target.serverId;
      if (!alreadyLoaded) throw Error("지도 이동 확인 실패");
    }
    const retryAfter = /* @__PURE__ */ new Map();
    const position = (target) => target.serverId + ":" + target.x + ":" + target.y;
    async function open(target) {
      await closePopup();
      await move2(target);
      const stillFree = () => nearbyCandidates(env.TOPWAR.objects(), target, target.since, now()).some((row) => row.resourceKey === target.resourceKey);
      if (!stillFree()) return null;
      safe();
      env.TOPWAR.clickCanvasCenter();
      const started = now();
      const limit = target.hasAlternative ? 8e3 : 25e3;
      let popup;
      for (; ; ) {
        safe();
        popup = read("NWorldResourcePopup");
        if (popup) break;
        const elapsed = now() - started;
        if (!stillFree()) return null;
        if (elapsed >= limit) {
          retryAfter.set(position(target), now() + 6e4);
          return null;
        }
        message = (target.label || "자원지") + " (" + target.x + ", " + target.y + ") · 팝업 대기 " + Math.floor(elapsed / 1e3) + "/" + limit / 1e3 + "초";
        await wait2(500);
      }
      return resourcePopupMatches(popup, target) ? popup : null;
    }
    function emitButton(node, handler, customData) {
      const button2 = node?.getComponent?.(env.cc.Button);
      const events = button2?.clickEvents?.filter((e) => e.handler === handler && (customData == null || String(e.customEventData ?? "") === customData));
      if (!visible(node) || button2?.interactable === false || events?.length !== 1)
        throw Error(`${handler}: 활성 버튼 연결 확인 실패`);
      safe();
      env.cc.Component.EventHandler.emitEvents(events, { target: node, currentTarget: node });
    }
    async function closeFacilityList() {
      const list = read("ProfessionTowerListPrefabNew");
      if (!list) return;
      if (typeof list.close !== "function") throw Error("시설 목록 닫기 연결 확인 실패");
      safe();
      list.close();
      await until(() => !read("ProfessionTowerListPrefabNew"), "시설 목록 닫기 대기");
    }
    async function refreshOwnedFacilities(keepOpen = false) {
      safe();
      message = "내 시설 목록 갱신";
      await closePopup();
      facilityList = { checked: false, types: [], openMethod: "ALREADY_OPEN" };
      if (!read("ProfessionTowerListPrefabNew")) {
        const world = read("NWorldMapUIComponent");
        if (typeof world?.onBtnTowerListClick !== "function") throw Error("필드 건물 목록 입구 확인 실패");
        const buttons = sceneNodes(env, world.node).filter((n) => {
          const b = n.getComponent?.(env.cc.Button);
          return b?.interactable !== false && b?.clickEvents?.some((e) => e.handler === "onBtnTowerListClick");
        });
        safe();
        if (buttons.length === 1) {
          facilityList.openMethod = "BUTTON";
          emitButton(buttons[0], "onBtnTowerListClick");
        } else if (!buttons.length) {
          facilityList.openMethod = "HANDLER_WHEN_HIDDEN";
          world.onBtnTowerListClick();
        } else throw Error("시설 명단 버튼을 하나로 확인하지 못했습니다");
      }
      const list = await until(() => read("ProfessionTowerListPrefabNew"), "필드 건물 목록 열기 실패");
      message = "시설 명단 열림 · 서버 목록 확인 중";
      const content = list.content;
      if (!content || typeof content.safetyDestroyAllChildren !== "function" || typeof list.initData !== "function" || typeof list.close !== "function")
        throw Error("시설 목록 갱신 연결 확인 실패");
      const original = content.safetyDestroyAllChildren;
      let rendered = false;
      const observeRender = function(...args) {
        const value = original.apply(this, args);
        rendered = true;
        return value;
      };
      content.safetyDestroyAllChildren = observeRender;
      try {
        safe();
        list.initData();
        await until(() => rendered, "서버 시설 목록 갱신 확인 실패", 1e4, () => list.initData());
        await wait2(200);
        safe();
        const items = sceneNodes(env, content).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "ProfessionTowerItemNew");
        const actual = ownedResourceFacilities(items);
        facilityList = { ...facilityList, checked: true, checkedAt: now(), types: [...actual.keys()] };
        return actual;
      } finally {
        if (content.safetyDestroyAllChildren === observeRender) content.safetyDestroyAllChildren = original;
        if (!cancelled && !keepOpen && typeof list.close === "function") {
          safe();
          list.close();
          await until(() => !read("ProfessionTowerListPrefabNew"), "필드 건물 목록 닫기 실패");
        }
      }
    }
    function skipExisting(resource, facility) {
      if (results.some((r) => r.type === resource.type)) return;
      results.push({
        name: resource.name,
        type: resource.type,
        status: "ALREADY_EXISTS",
        x: facility.x,
        y: facility.y,
        facilityId: facility.facilityId,
        underConstruction: facility.underConstruction,
        profession: "MM"
      });
    }
    async function dispatch(target, resource, popup = null, manualBuild = false) {
      const before = marches();
      requireSlot();
      popup ||= await open(target);
      if (!resourcePopupMatches(popup, target, resource.type)) return false;
      const findBuild = (current) => {
        const matches = sceneNodes(env, current.node).filter((n) => {
          const b = n.getComponent?.(env.cc.Button);
          const events = b?.clickEvents?.filter((e) => e.handler !== "playSound");
          return b?.enabled !== false && b?.enabledInHierarchy !== false && b?.interactable !== false && events?.length === 1 && events[0].handler === "onAttackBtnClick" && String(events[0].customEventData) === "1";
        });
        return matches.length === 1 ? matches[0] : null;
      };
      let build = findBuild(popup);
      if (manualBuild) {
        for (let i = 0; i < 8 && !build; i++) {
          await wait2(200);
          safe();
          build = findBuild(popup);
        }
        if (!build || !resourcePopupMatches(popup, target, resource.type))
          throw Error(resource.name + " · 시설 건설 버튼 없음 또는 사용 불가 · 중지");
      }
      if (!build && !listRetriedTypes.has(resource.type)) {
        listRetriedTypes.add(resource.type);
        const actual = await refreshOwnedFacilities();
        if (actual.has(resource.type)) {
          skipExisting(resource, actual.get(resource.type));
          return true;
        }
        popup = await open(target);
        if (!resourcePopupMatches(popup, target, resource.type)) return false;
        build = findBuild(popup);
      }
      if (!build) return false;
      emitButton(build, "onAttackBtnClick", "1");
      const panel = await until(() => read("BattleEmPanel"), "시설 병력 설정 화면 확인 실패");
      await until(
        () => read("BattleEmPanel") === panel && isFacilityDeployment(env, panel),
        "시설 건설 화면 확인 실패 · 직업과 출전 화면을 확인해 주세요",
        8e3
      );
      return quickDispatch(panel, before, target, resource, "BUILD");
    }
    async function quickDispatch(panel, before, target, resource, action) {
      const preexisting = new Set(facilityCostConfirmButtons(env));
      const accepted = /* @__PURE__ */ new Set();
      function confirmCost() {
        if (action !== "BUILD") return false;
        const buttons = facilityCostConfirmButtons(env).filter((n) => !preexisting.has(n) && !accepted.has(n));
        if (!buttons.length) return false;
        if (buttons.length !== 1 || accepted.size) throw Error("시설 건설 확인창이 반복되거나 여러 개여서 재확인 필요");
        const button2 = buttons[0], event = button2.getComponent(env.cc.Button).clickEvents.find((e) => e.handler === "OnSureClick");
        requireSlot();
        accepted.add(button2);
        message = `${resource.name} · 건설 비용 확인`;
        emitButton(button2, event.handler, String(event.customEventData ?? ""));
        return true;
      }
      const quick = await until(() => {
        const buttons = sceneNodes(env, panel.node).filter((n) => n.name === "quickArmyNode" && n.getComponent?.(env.cc.Button)?.clickEvents?.some((e) => e.handler === "onClick"));
        return buttons.length === 1 && buttons[0];
      }, "빠른 출정 버튼 확인 실패");
      message = `${resource.name} · 빠른 출정`;
      requireSlot();
      emitButton(quick, "onClick");
      await wait2(1e3);
      safe();
      const alreadyConfirmed = confirmCost();
      let id = newMarch(before, target);
      if (!id && !alreadyConfirmed && read("BattleEmPanel") === panel) {
        await until(
          () => panel.getBattleParams?.()?.armyListNew?.some((unit) => Number(unit.armyNum) > 0),
          "빠른 출정 병력 편성 확인 실패"
        );
        await until(
          () => visible(panel.fightNode) && panel.fightNode.getComponent?.(env.cc.Button)?.interactable !== false,
          "출정 버튼 준비 대기"
        );
        requireSlot();
        emitButton(panel.fightNode, "StartFight");
      }
      let closedAt;
      id ||= await until(
        () => {
          confirmCost();
          if (read("BattleEmPanel") || facilityCostConfirmButtons(env).length) {
            closedAt = null;
            return false;
          }
          const found = newMarch(before, target);
          if (found || action !== "BUILD") return found;
          closedAt ??= now();
          if (now() - closedAt < 2e4) return false;
          const current = marches();
          return current.cells.some((c) => {
            if (before.ids.has(String(c._marchId))) return false;
            const info = c.getMarchInfo?.(c._marchId);
            return info?.target_tx == null || info?.target_ty == null;
          }) ? false : "NO_MARCH";
        },
        `${resource.name}: 파견 결과 미확인 · 중복 파견 없이 결과 대기`,
        15e3
      );
      if (id === "NO_MARCH") {
        const actual = await refreshOwnedFacilities();
        if (!actual.has(resource.type)) return false;
        skipExisting(resource, actual.get(resource.type));
        return true;
      }
      results.push({
        resourceKey: target.resourceKey,
        name: resource.name,
        type: resource.type,
        x: target.x,
        y: target.y,
        marchId: String(id),
        status: "DISPATCH_CONFIRMED",
        profession: profession?.role,
        action,
        troopMode: "GAME_QUICK_DEPLOY",
        constructionCostConfirmed: accepted.size === 1
      });
      return true;
    }
    function labels4(root) {
      return sceneNodes(env, root).flatMap((n) => (n._components || []).filter((c) => ["cc.Label", "cc.RichText"].includes(env.cc.js.getClassName(c))).map((c) => String(c.string || "").replace(/<[^>]*>/g, "").replace(/\s/g, "")));
    }
    const positions = [1, 2, 3, 11, 12, 13, 21, 22, 23];
    const slotCache = /* @__PURE__ */ new Map();
    let stopLearning = () => {
    };
    function geometry() {
      const canvas = env.cc?.game?.canvas || env.document?.querySelector?.("#GameCanvas") || env.document?.querySelector?.("canvas");
      const rect = canvas?.getBoundingClientRect?.();
      if (!rect?.width || !rect.height) return null;
      const key = "tw-odin-slots-v1-" + [rect.width, rect.height, canvas.width, canvas.height].join("-");
      if (!slotCache.has(key)) {
        let data = {};
        try {
          data = JSON.parse(env.localStorage?.getItem(key) || "{}") || {};
        } catch {
        }
        slotCache.set(key, data);
      }
      return { canvas, rect, key, data: slotCache.get(key) };
    }
    function learnSlots(panel, goalCount) {
      stopLearning();
      const log = [];
      const update = (text2) => {
        message = text2;
        log.push(text2);
        slotReport = "[슬롯 학습] " + log.slice(-8).join("\n") + "\n" + initialReport;
      };
      const initialReport = slotReport.slice(0, 2800);
      const doc = env.document;
      if (!doc?.addEventListener || !geometry()) {
        update("슬롯 위치 학습 불가 · 게임 캔버스 미확인");
        return;
      }
      const snapshot = () => new Map((panel.getBattleParams?.()?.armyListNew || []).filter((u) => +u.armyNum > 0).map((u) => [+u.pos, [+u.armyNum, String(u.armyId)].join(":")]));
      let active = true, serial = 0, expiry;
      const down = (e) => {
        if (!active || !e.isTrusted || running || read("BattleEmPanel") !== panel) return;
        const geo = geometry();
        if (!geo || e.target !== geo.canvas) return;
        const x = (e.clientX - geo.rect.left) / geo.rect.width, y = (e.clientY - geo.rect.top) / geo.rect.height;
        if (!(x > 0 && x < 1 && y > 0 && y < 1)) return;
        const before = snapshot(), token = ++serial;
        update("슬롯 위치 학습 · 클릭 감지 · 병력 변경 확인 중");
        const verify = (attempt) => {
          if (!active || running || token !== serial || read("BattleEmPanel") !== panel) return;
          if (geometry()?.key !== geo.key) {
            update("화면 크기 변경 · 슬롯을 다시 눌러 주세요");
            return;
          }
          const after = snapshot(), missing = [...before.keys()].filter((pos) => !after.has(pos));
          if (missing.length !== 1 || !positions.includes(missing[0]) || [...after].some(([k, v]) => before.get(k) !== v)) {
            if (attempt < 8) {
              env.setTimeout(() => verify(attempt + 1), 150);
              return;
            }
            update("슬롯 저장 보류 · " + before.size + "→" + after.size + "칸 · 한 칸 해제 미확인");
            return;
          }
          for (const [k, v] of Object.entries(geo.data)) if (v && Math.hypot(v.x - x, v.y - y) < 0.015) delete geo.data[k];
          geo.data[missing[0]] = { x, y };
          let persistent = false;
          try {
            env.localStorage?.setItem(geo.key, JSON.stringify(geo.data));
            persistent = !!env.localStorage?.getItem(geo.key);
          } catch {
          }
          const soldiers = [...after.values()].reduce((sum, v) => sum + Number(v.split(":")[0]), 0);
          const saved = Object.keys(geo.data).length;
          update("병력 슬롯 " + missing[0] + " 확인 · " + saved + "/9칸 " + (persistent ? "저장" : "이번 접속만 저장") + " · 남은 병력 " + soldiers + "명 · " + (soldiers <= goalCount ? "학습 중지 · 현재 편성은 직접 출정하세요" : "다음 한 칸을 눌러 주세요"));
          if (soldiers <= goalCount) stopLearning();
        };
        env.setTimeout(() => verify(0), 250);
      };
      doc.addEventListener("pointerdown", down, true);
      stopLearning = () => {
        active = false;
        doc.removeEventListener("pointerdown", down, true);
        env.clearTimeout?.(expiry);
      };
      expiry = env.setTimeout(() => {
        if (active) {
          stopLearning();
          update("슬롯 학습 시간 종료 · 확인된 위치만 저장");
        }
      }, 18e4);
      update("슬롯 위치 학습 · " + goalCount + "명이 남을 때까지 병력을 1초 간격으로 한 칸씩 눌러 주세요. 다음 실행부터 적용됩니다.");
    }
    let managed = null, slotReport = "", fullSkipped = 0, shortSkipped = 0;
    const ownSkipped = /* @__PURE__ */ new Set();
    const coordinate = (t) => [t.serverId, t.x, t.y].join(":");
    function hasOwnMarchButton(root) {
      return sceneNodes(env, root).some((n) => {
        const b = n.getComponent?.(env.cc.Button);
        if (!b) return false;
        return n.name === "btnReturn" && b.clickEvents?.some((e) => e.handler === "onReturnBtnClick") || labels4(n).some((word) => /^(?:부대|대열)철수$/.test(word));
      });
    }
    function eventTime(sources, keys) {
      for (const source of sources) for (const field of keys) {
        const value = source?.[field];
        if (typeof value !== "number" && typeof value !== "string") continue;
        const n = Number(value);
        const stamp = Number.isFinite(n) ? n < 1e11 ? n * 1e3 : n : Date.parse(value);
        if (stamp >= Date.UTC(2015, 0, 1) && stamp <= now() + 3e5) return stamp;
      }
      return 0;
    }
    async function runCE(used, firstWorldReady = false) {
      if (!firstWorldReady) {
        const world = await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
        safe();
        if (!world?.ok) throw Error("CE 월드맵 진입 실패");
      }
      const initial = marches();
      if (!availableMarches(initial)) throw Error("빈 대열 대기");
      let network = [];
      {
        const server = Number(env.TOPWAR.range?.()?.k);
        let world;
        try {
          world = env.TOPWAR.mapCtrl?.()?.getWorldMapDataInstance?.();
        } catch {
        }
        const lookup = (table, id) => table instanceof Map ? table.get(id) ?? table.get(String(id)) : table?.[String(id)];
        for (const cell of initial.cells) {
          const id = cell._marchId;
          let info;
          try {
            info = cell.getMarchInfo?.(id);
          } catch {
          }
          for (const m of [info, lookup(world?.model?.myMarch, id), lookup(world?.marches, id)]) {
            if (m?.target_tx == null || m?.target_ty == null) continue;
            used.add([server, Number(m.target_tx), Number(m.target_ty)].join(":"));
            break;
          }
        }
        network = (env.TOPWAR_FACILITY_901?.recent() || []).filter((r) => r.serverId === server && server > 0 && r.type === 20 && !used.has(coordinate(r))).map((row) => {
          let raw;
          try {
            raw = JSON.parse(row.raw);
          } catch {
          }
          const time = eventTime([row, raw, raw?.r, raw?.extData], ["createTime", "create_time", "buildTime", "build_time", "startTime"]);
          return { ...row, time };
        }).sort((a, b) => b.time - a.time);
      }
      message = "CE · 시스템 건물 메시지 확인";
      if (!read("TLChatMainPrefab")) {
        const chat2 = read("MainUIChatCompent");
        const buttons = sceneNodes(env, chat2?.node).filter((n) => n.getComponent?.(env.cc.Button)?.clickEvents?.some((e) => e.handler === "onOpenChat"));
        if (buttons.length !== 1 && network.length) {
          used.add(coordinate(network[0]));
          return visitOdin(network[0]);
        }
        if (buttons.length !== 1) throw Error("채팅 입구를 하나로 확인하지 못했습니다");
        emitButton(buttons[0], "onOpenChat");
      }
      const chat = await until(() => read("TLChatMainPrefab"), "채팅 화면 진입 실패");
      const header = await until(() => read("TLChatHeadListPrefab"), "채팅 탭 확인 실패");
      if (Number(header.currChannel) !== 98) {
        const toggle = header.mainToggles?.find((t) => t.node?.name === "system");
        safe();
        if (toggle && typeof header.onClickMainToggle === "function") header.onClickMainToggle(toggle, 98);
        else if (typeof header.onClickSubToggle === "function") header.onClickSubToggle(null, "98");
        else throw Error("시스템 탭 전환 기능 확인 실패");
      }
      await until(() => Number(header.currChannel) === 98, "시스템 탭 선택 확인 실패");
      const record = await until(() => read("NAllianceRecordChatView"), "시스템 건물 메시지 목록 확인 실패");
      if (record.filterPanel && typeof record.filterToggleClick === "function") {
        if (!visible(record.filterPanel)) {
          safe();
          record.filterToggleClick();
          await wait2(150);
        }
        const building = sceneNodes(env, record.filterPanel).find((n) => {
          const b = n.getComponent?.(env.cc.Button);
          return b?.interactable !== false && b?.clickEvents?.some((e) => e.handler === "onToggle") && labels4(n).some((t) => /^(건물|건물메시지)$/.test(t));
        });
        if (building) emitButton(building, "onToggle");
        if (visible(record.filterPanel)) {
          safe();
          record.filterToggleClick();
        }
      }
      await wait2(400);
      safe();
      const components3 = sceneNodes(env, record.node).flatMap((n) => n._components || []);
      const views = components3.filter((c) => typeof c.scrollToTop === "function");
      const view = views.length === 1 ? views[0] : views.find((v) => v.content && sceneNodes(env, v.content).some((n) => n._components?.some((c) => env.cc.js.getClassName(c) === "AllianceRecordChatCell")));
      if (view) {
        view.stopAutoScroll?.();
        view.scrollToTop(0, false);
        await wait2(350);
        safe();
      }
      const chatStarted = now();
      let previous = "", stableSince = chatStarted;
      const target = await until(() => {
        const rows = sceneNodes(env, record.node).reverse().flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "AllianceRecordChatCell");
        const choices = [];
        for (const cell of rows) {
          const text2 = labels4(cell.node).join(" ");
          if (!/오딘/.test(text2) || !/시설/.test(text2)) continue;
          const positions2 = sceneNodes(env, cell.node).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "AllianceRecordChatCellPosClickEvent" && Number(c.resultLen) === 1 && typeof c.posClick === "function" && c._targetX != null && c._targetY != null && Number.isInteger(Number(c._targetX)) && Number.isInteger(Number(c._targetY)));
          if (positions2.length !== 1) continue;
          const serverId = Number(env.TOPWAR.range?.()?.k);
          if (!(serverId > 0)) throw Error("현재 서버 확인 실패");
          if (used.has([serverId, Number(positions2[0]._targetX), Number(positions2[0]._targetY)].join(":"))) continue;
          const box = cell.node.getBoundingBoxToWorld?.();
          const top = box ? box.y + (box.height || 0) : void 0;
          choices.push({
            x: Number(positions2[0]._targetX),
            y: Number(positions2[0]._targetY),
            serverId,
            position: positions2[0],
            top,
            node: cell.node
          });
        }
        if (choices.length) {
          if (choices.every((c) => Number.isFinite(c.top))) choices.sort((a, b) => b.top - a.top);
          else if (choices.every((c) => c.node.parent === choices[0].node.parent && Number.isFinite(c.node.y)))
            choices.sort((a, b) => b.node.y - a.node.y);
          const signature = choices.map(coordinate).join("|");
          if (previous !== signature) {
            previous = signature;
            stableSince = now();
          }
          return now() - stableSince >= 450 ? choices[0] : null;
        }
        previous = "";
        if (now() - chatStarted < 1800) return null;
        return network[0] || "EMPTY";
      }, "현재 시스템 목록에서 좌표가 하나로 확인되는 오딘 시설 메시지를 찾지 못했습니다");
      if (target === "EMPTY") {
        safe();
        chat.closeClick();
        await until(() => !read("TLChatMainPrefab"), "채팅 닫기 실패");
        return false;
      }
      safe();
      target.position?.posClick(null, "0");
      if (typeof chat.closeClick !== "function") throw Error("채팅 닫기 기능 확인 실패");
      safe();
      chat.closeClick();
      await until(() => !read("TLChatMainPrefab"), "채팅 닫기 실패");
      used.add(coordinate(target));
      return visitOdin(target);
    }
    function previewCapacity(root) {
      const words2 = labels4(root).map((s) => s.replace(/[,，]/g, ""));
      const inline = words2.map((w) => w.match(/부대용량[:：]?(\d+)\/(\d+)/)).filter(Boolean);
      const values = inline.length ? inline : words2.some((w) => /^부대용량[:：]?$/.test(w)) ? words2.map((w) => w.match(/^(\d+)\/(\d+)$/)).filter(Boolean) : [];
      if (values.length !== 1 || +values[0][2] <= 0) return null;
      return { used: +values[0][1], max: +values[0][2] };
    }
    function stationCapacity(root) {
      const words2 = labels4(root).map((w) => w.replace(/,/g, ""));
      if (!words2.some((w) => w.includes("유닛수량"))) return null;
      const values = words2.flatMap((w) => {
        const m = w.match(/^(?:유닛수량[:：]?)?(\d+)\/(\d+)$/);
        return m && +m[2] > 0 && +m[1] <= +m[2] ? [+m[2] - Number(m[1])] : [];
      });
      return values.length === 1 ? values[0] : null;
    }
    function stationDialog(previous, scope) {
      const scene = env.cc.director.getScene();
      const matches = [];
      for (const n of sceneNodes(env, scope)) {
        if (previous.has(n)) continue;
        const b = n.getComponent?.(env.cc.Button);
        if (!b || !labels4(n).includes("방어")) continue;
        const events = (b.clickEvents || []).filter((e) => e.handler && !/sound/i.test(e.handler));
        if (events.length !== 1 || /delete|remove|kick|recall|buy|attack/i.test(events[0].handler)) continue;
        for (let root = n.parent; root && root !== scene; root = root.parent) {
          const free = stationCapacity(root);
          if (free == null) continue;
          matches.push({ root, n, event: events[0], free });
          break;
        }
      }
      return matches.length === 1 ? matches[0] : null;
    }
    async function dispatchStation(panel, target, deadline, free, before) {
      stopLearning();
      slotReport = "";
      const report = (text2) => {
        message = text2;
        managed?.report(text2);
      };
      const fail = (text2) => {
        throw Object.assign(Error(text2), { facilityBlocked: true });
      };
      const check = () => {
        safe();
        if (read("BattleEmPanel") !== panel || isFacilityDeployment(env, panel) || facilityCostConfirmButtons(env).length || Number(env.TOPWAR.range?.()?.k) !== target.serverId) fail("주둔 채집 편성 화면 변경");
      };
      const count = () => {
        const params = panel.getBattleParams?.();
        return (params?.armyListNew || []).reduce((sum, u) => sum + Number(u.armyNum || 0), Number(params?.extraArmy?.armyNum || 0));
      };
      const timing = () => {
        const tips = sceneNodes(env, panel.node).flatMap((n) => n._components || []).find((c) => env.cc.js.getClassName(c) === "MarchBattleTipsComponent");
        const words2 = labels4(panel.node);
        const travel = timer([tips, panel], ["marchTimeLabel", "moveTimeLabel", "marchTimeLab", "labMarchTime", "marchCostTimeLabel", "marchTime", "moveTime", "labMoveTime", "labMarchCostTime", "marchTimeText", "marchTimeTxt", "marchTimeLb"]) ?? labeledTime(words2, /^(?:예상)?(?:행군|이동|도착)시간/);
        const collect = timer([tips, panel], ["collectTimeLabel", "gatherTimeLabel", "labCollectTime", "collectTimeText"]) ?? labeledTime(words2, /^(?:예상)?채집시간/);
        return { travel, collect };
      };
      const controls = () => sceneNodes(env, panel.node).flatMap((n) => {
        const b = n.getComponent?.(env.cc.Button);
        const events = b?.clickEvents?.filter((e) => e.handler && !/sound/i.test(e.handler));
        return b && b.enabled !== false && b.interactable !== false && events?.length === 1 ? [{ n, e: events[0] }] : [];
      });
      const press2 = ({ n, e }) => emitButton(n, e.handler, String(e.customEventData ?? ""));
      const left = () => Math.floor((deadline - now()) / 1e3);
      check();
      const buttons = controls();
      const named = buttons.filter(({ n, e }) => labels4(n).some((w) => /^빠른채집(?:하기)?$/.test(w)) && !/buy|attack|delete|remove|startfight/i.test(e.handler));
      const quickIds = buttons.filter(({ n, e }) => n.name === "quickArmyNode" && e.handler === "onClick");
      const quick = quickIds.length ? quickIds : named;
      if (quick.length !== 1) fail("빠른 채집 버튼 " + quick.length + "개 · " + buttons.map((b) => b.n.name).join(", ").slice(0, 160));
      if (left() <= 5 || !availableMarches(marches())) fail("시설 시간 또는 빈 대열 부족");
      const preview = timing();
      if (preview.travel != null && left() <= preview.travel + 5) fail("도착 전 시설 종료");
      report("방어 · 여유 " + free + "명 · 빠른 채집 편성");
      requireSlot();
      press2(quick[0]);
      await wait2(1e3);
      safe();
      let fitted = {};
      if (read("BattleEmPanel") === panel && !newMarch(before, target)) {
        check();
        report("주둔 채집 · 병력 및 예상 시간 확인 중");
        for (let i = 0; i < 24; i++) {
          const value = timing();
          if (count() > 0 && value.travel != null && value.collect > 0) break;
          await wait2(150);
          check();
        }
        const cap = free;
        let steps = 0;
        for (; ; ) {
          check();
          const troops = count(), { travel, collect } = timing();
          if (!Number.isInteger(troops) || troops <= 0) fail("빠른 채집 편성 병력 미확인");
          if (travel == null || !collect) fail("주둔 채집 시간 미확인 · " + troops + "명 · " + labels4(panel.node).join(" ").slice(0, 180));
          const goal = left();
          if (goal <= travel + 5) fail("도착 전 시설 종료");
          if (collect <= goal) {
            const reason = "채집 시간 부족 · 예상 " + collect + "초 / 시설 " + goal + "초";
            const visited = /* @__PURE__ */ new Set();
            let selected = false;
            for (let i = 0; i < 8; i++) {
              check();
              const presets = controls().filter(({ n: n2, e }) => n2.name === "normal" && e.handler === "onPresetMarchBtnClick" && n2.parent?.parent?.name === "presetList" && /^[0-7]$/.test(n2.parent.name) && !visited.has(n2.parent.name));
              if (!presets.length) break;
              const choice = presets[0], id = choice.n.parent.name;
              visited.add(id);
              if (presets.filter((x) => x.n.parent.name === id).length !== 1) continue;
              report("주둔 채집 · 저장 편성 " + (Number(id) + 1) + " 확인");
              press2(choice);
              await wait2(1100);
              check();
              const n = count(), t = timing();
              if (Number(panel._PresetMarchNum) !== Number(id) || !Number.isInteger(n) || n <= 0 || n > cap || !bestFit([t], left())) continue;
              await wait2(350);
              check();
              const again = timing();
              if (count() === n && again.collect === t.collect && bestFit([again], left())) {
                fitted = { troops: n, ...again, left: left() };
                selected = true;
                break;
              }
            }
            if (selected) break;
            check();
            if (newMarch(before, target)) fail("새 행군 감지 · 중복 파견 방지");
            const back = controls().filter(({ n, e }) => n.name === "button" && n.parent?.name === "Top" && n.parent.parent === panel.node && e.handler === "Back");
            if (back.length === 1) {
              press2(back[0]);
              for (let i = 0; i < 24 && read("BattleEmPanel"); i++) await wait2(150);
              if (read("BattleEmPanel")) fail(reason + " · 편성창 닫기 미확인");
            } else if (typeof panel.close === "function") await dismiss(panel);
            else fail(reason + " · 뒤로가기 미확인");
            safe();
            lastSkip = reason;
            if (managed) managed.reason = reason;
            report(reason + " · 다음 시설 확인");
            return true;
          }
          const minimum = Math.floor(goal * troops / collect) + 1;
          if (troops < minimum) fail("편성 부족 · " + troops + "명 / 목표 최소 " + minimum + "명");
          const noSmaller = (panel.getBattleParams()?.armyListNew || []).filter((u) => +u.armyNum > 0).every((u) => troops - Number(u.armyNum) < minimum);
          if (troops <= cap && (collect <= goal + Math.max(300, goal * 0.05) || troops === minimum || noSmaller)) {
            fitted = { troops, travel, collect, left: left() };
            break;
          }
          const params = panel.getBattleParams();
          const units = (params?.armyListNew || []).map((u) => Number(u.armyNum)).filter((n) => n > 0);
          const extra = Number(params?.extraArmy?.armyNum || 0);
          const possible = /* @__PURE__ */ new Set([extra]);
          for (const size of units.slice(0, 9)) for (const value of [...possible]) possible.add(value + size);
          const goalCount = [...possible].filter((n) => n >= minimum && n <= cap).sort((a, b) => Math.abs(a * collect / troops - goal) - Math.abs(b * collect / troops - goal))[0];
          if (!goalCount) {
            const needed = Math.min(...[...possible].filter((n) => n >= minimum));
            fail("시설 여유 " + free + "명 · 슬롯 단위 최소 " + needed + "명 · 정원과 목표 시간에 맞는 편성 없음");
          }
          const inspected = [], seenSlots = [];
          for (const n of sceneNodes(env, panel.node)) {
            const b = n.getComponent?.(env.cc.Button);
            const click = b?.clickEvents?.filter((e) => e.handler === "onItemClick") || [];
            if (!/^TroopsHeadItem(?:\s*\(\d+\))?$/i.test(n.name)) continue;
            const path = [];
            for (let up = n.parent; up && up !== panel.node && path.length < 12; up = up.parent) path.push(up.name);
            const nodes = sceneNodes(env, n);
            const num = nodes.find((child) => /^(num|armyNum|unitNum|count|numLabel|labNum)$/i.test(child.name));
            const text2 = num && labels4(num).find((w) => /^[x×]?\d[\d,]*$/i.test(w));
            const data = (n._components || []).map((c) => c._data?.armyNum ?? c._itemData?.armyNum ?? c.armyNum).find((v) => v != null);
            const size = Number(text2 ? text2.replace(/[^\d]/g, "") : data);
            const branch = path.find((name) => /^(?:army|troop|unit|hero)(?:Parent|Grid|Slots?|List|Layout)$/i.test(name));
            const army = /^(?:army|troop|unit)/i.test(branch || "") || nodes.some((c) => c.name === "levelArmy");
            const hero = path.some((v) => /^myHeroNode$/i.test(v)) || /^hero/i.test(branch || "") || !army && nodes.some((c) => c.name === "levelHero") && data == null;
            const reason = hero ? "영웅" : click.length !== 1 ? "이벤트" + click.length : b.enabled === false || b.interactable === false || b.enabledInHierarchy === false ? "비활성" : path.some((name) => /^preset(?:Parent|List|Grid|Panel)$/i.test(name)) ? "저장편성" : "후보";
            inspected.push(reason + " " + path.slice(0, 3).join("/") + " " + (Number.isInteger(size) ? size : "?") + " " + nodes.slice(1, 9).map((c) => c.name).join(","));
            if (reason === "후보" && size !== 0) seenSlots.push({ n, e: click[0], size, army });
          }
          const extraRows = [], groups = /* @__PURE__ */ new Map();
          const kind2 = (c) => env.cc.js.getClassName(c) || "";
          const addGroup = (key, row) => {
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(row);
          };
          const occupied = (params?.armyListNew || []).filter((u) => Number(u.armyNum) > 0);
          const panelNodes = sceneNodes(env, panel.node);
          const layoutInfo = ["편성 pos=" + occupied.map((u) => u.pos).join(",")];
          const excluded2 = (n) => {
            for (let up = n; up && up !== panel.node; up = up.parent) {
              if (up === panel.armyParent && up.children?.length > 9 || /^(?:myHeroNode|heroParent|heroSlot|heroGrid|heroList|preset.*|armyBag|armyInventory|Bottom|New ScrollView)$/i.test(up.name) || up._components?.some((c) => kind2(c) === "BattleSelectArmyLayout")) return true;
            }
            return false;
          };
          const nodeOf = (v) => v?.node || v;
          const gridRows = [];
          for (const key of ["armyParent", "armyseled", "armylayout"]) {
            if (key === "armyParent" && panel.armyParent?.children?.length > 9) continue;
            const ref = panel[key], root = nodeOf(ref);
            const list = Array.isArray(ref) ? ref : root?.children || [];
            const keys = ref && typeof ref === "object" && !Array.isArray(ref) ? Object.keys(ref).filter((k) => /army|slot|pos|item|grid|node|cell|list/i.test(k)).slice(0, 12) : [];
            layoutInfo.push(key + " " + (Array.isArray(ref) ? "array" : root?.name || typeof ref) + " [" + list.length + "] " + keys.join(","));
            const lists = [[key, list]];
            for (const k of keys) if (Array.isArray(ref[k])) lists.push([key + "." + k, ref[k]]);
            if (!Array.isArray(ref) && root && panelNodes.includes(root) && !excluded2(root)) {
              for (const sub of sceneNodes(env, root).slice(1, 160)) {
                if (sub.children?.length === 9) lists.push([key + "/" + sub.name, sub.children]);
              }
            }
            for (const [name, items] of lists) {
              const nodes = items.map(nodeOf);
              const sample = nodes.find((n) => n?.activeInHierarchy);
              if (sample) layoutInfo.push(name + " " + nodes.slice(0, 10).map((n) => n?.name || "?").join(",") + " · " + (sample._components || []).map(kind2).join(",") + " · 子 " + (sample.children || []).slice(0, 10).map((n) => n.name).join(","));
              if (items.length !== 9 || new Set(nodes).size !== 9 || nodes.some((n) => !n || excluded2(n))) continue;
              const group = [];
              for (let i = 0; i < 9; i++) {
                const n = nodes[i];
                if (!panelNodes.includes(n) || !visible(n)) continue;
                const model = items[i];
                const pos = model.pos ?? model._pos ?? model.armyPos;
                const record = pos != null ? occupied.find((u) => u.pos != null && +u.pos === +pos) : null;
                const num = sceneNodes(env, n).find((c) => /^(num|armyNum|unitNum|count|numLabel|labNum)$/i.test(c.name));
                const text2 = num && labels4(num).find((w) => /^[x×]?\d[\d,]*$/i.test(w));
                const size = Number(text2 ? text2.replace(/[^\d]/g, "") : model.armyNum ?? model._data?.armyNum ?? record?.armyNum);
                if (size === 0 || pos != null && !record && occupied.every((u) => u.pos != null)) continue;
                const button2 = n.getComponent?.(env.cc.Button);
                if (button2 && (button2.enabled === false || button2.interactable === false)) continue;
                const events = button2?.clickEvents || [];
                if (events.length) {
                  if (events.length === 1 && /^(?:on)?(?:army|slot|unit|item|armyItem|armySlot)(?:btn)?click$/i.test(events[0].handler)) group.push({ n, e: events[0], size });
                  continue;
                }
                if (n.hasEventListener?.("click") && n.emit) {
                  group.push({ n, listener: "click", size });
                  continue;
                }
                const box = n.getBoundingBoxToWorld?.(), view = env.cc.view, sz = view?.getVisibleSize?.();
                if (!env.TOPWAR?.clickCanvasRatio || !sz || !box || !(box.width > 0 && box.height > 0) || box.width > sz.width * 0.45 || box.height > sz.height * 0.45) continue;
                const origin = view.getVisibleOrigin?.() || { x: 0, y: 0 };
                const x = (box.x + box.width / 2 - origin.x) / sz.width, y = 1 - (box.y + box.height / 2 - origin.y) / sz.height;
                if (x > 0 && x < 1 && y > 0 && y < 1) group.push({ n, size, point: { x, y } });
              }
              const pts = group.filter((v) => v.point);
              if (pts.some((r, i) => pts.slice(i + 1).some((v) => Math.hypot(r.point.x - v.point.x, r.point.y - v.point.y) < 0.01))) continue;
              if (group.length) gridRows.push([name, group]);
            }
          }
          for (const [key, group] of gridRows) groups.set(key, group);
          for (const n of panelNodes) {
            if (excluded2(n)) continue;
            const comps2 = n._components || [];
            const model = comps2.find((c) => /^(NBattleArmy|BattleArmyItem|BattleArmySlot|BattleEmArmyItem)$/.test(kind2(c)));
            const id = model ? kind2(model) : n.name;
            const path = [];
            for (let up = n; up && up !== panel.node && path.length < 10; up = up.parent) path.push(up.name);
            if (path.some((name) => /^(?:myHeroNode|heroParent|heroSlot|heroGrid|heroList|preset.*|armyBag|armyInventory)$/i.test(name))) continue;
            const bound = n.getComponent?.(env.cc.Button);
            const click = (bound?.clickEvents || []).filter((e) => /^(?:on)?(?:btn)?(?:item|army|slot|soldier|unit|troop|battleArmy|armyItem|armySlot)(?:btn)?(?:click|touchEnd)$/i.test(e.handler));
            const listener = ["click", "touchend"].find((k) => n.hasEventListener?.(k));
            const inArmy = path.some((name) => /army|soldier|troop|formation|grid|unit|slot/i.test(name));
            if (!model && !inArmy) continue;
            if (!model && !click.length && !listener && !/army|unit|soldier|slot/i.test(n.name)) continue;
            const data = model?._data ?? model?.data ?? model;
            const pos = data?.pos ?? model?._pos ?? model?.armyPos;
            const record = pos == null ? null : occupied.find((u) => u.pos != null && Number(u.pos) === Number(pos));
            const size = Number(data?.armyNum ?? model?._armyNum ?? record?.armyNum);
            const methods = model ? [...Object.getOwnPropertyNames(Object.getPrototypeOf(model) || {}), ...Object.keys(model)].filter((k) => /click|touch|remove|pos|num/i.test(k)).slice(0, 9) : [];
            const info = id + "@" + path.slice(0, 3).join("/") + " " + (pos ?? "?") + "=" + (size || "?") + " " + [listener, ...(bound?.clickEvents || []).map((e) => e.handler), ...methods].filter(Boolean).join(",");
            if (model || listener || click.length) extraRows.unshift(info);
            else extraRows.push(info);
            if (bound && (bound.interactable === false || bound.enabled === false || bound.enabledInHierarchy === false)) continue;
            if (!model && !/^(?:army|unit|soldier|troop|slot|grid|battleArmy)/i.test(n.name)) continue;
            if (/hero|inventory|bag|preset|quick|list|scroll|shop|add|picker|template/i.test(n.name)) continue;
            if (!model && !record && !path.some((v) => /^(?:myArmyNode|armyParent|armyGrid|armyLayout|armySlots|formationGrid)$/i.test(v))) continue;
            const exact = click.length === 1 && click[0];
            const dynamic = !bound?.clickEvents?.length && listener && typeof n.emit === "function" && (!bound || listener === "click");
            if (!exact && !dynamic) continue;
            if (Number.isInteger(size) && size <= 0) continue;
            if (pos != null && occupied.every((u) => u.pos != null) && !record) continue;
            addGroup(model ? kind2(model) : n.parent, { n, e: exact, listener: dynamic ? listener : null, size, pos, army: true });
          }
          const byPos = new Map(occupied.map((u) => [Number(u.pos), Number(u.armyNum)]));
          const isFormation = byPos.size === occupied.length && [...byPos.keys()].every((pos) => positions.includes(pos));
          const placements = /* @__PURE__ */ new Map();
          const register = (pos, n) => {
            if (!byPos.has(pos) || !visible(n) || excluded2(n) || !env.TOPWAR?.clickCanvasRatio) return;
            const box = n.getBoundingBoxToWorld?.(), view = env.cc.view, size = view?.getVisibleSize?.();
            if (!box || !size || !(box.width > 0 && box.height > 0) || box.width > size.width * 0.45 || box.height > size.height * 0.45) return;
            const origin = view.getVisibleOrigin?.() || { x: 0, y: 0 };
            const x = (box.x + box.width / 2 - origin.x) / size.width, y = 1 - (box.y + box.height / 2 - origin.y) / size.height;
            if (x > 0 && x < 1 && y > 0 && y < 1) placements.set(pos, { n, pos, point: { x, y }, size: byPos.get(pos), army: true });
          };
          if (isFormation) {
            for (const key of ["armyseled", "armylayout", "formationNode", "formationContainbgLayout"]) {
              const ref = panel[key], root = nodeOf(ref);
              if (!ref || excluded2(root)) continue;
              const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(ref) || {}).filter((k) => /army|pos|select|click|touch|slot|grid|remove/i.test(k));
              layoutInfo.push(key + " 함수 " + methods.slice(0, 18).join(",") + " · " + Object.keys(ref).filter((k) => !k.startsWith("_")).slice(0, 22).join(","));
              const children = sceneNodes(env, root);
              layoutInfo.push(key + " 하위 " + children.slice(0, 24).map((n) => n.name).join("/"));
              for (const n of children) {
                const match = /^(?:pos|army|cell|grid|slot|unit|armypos|point)[_ -]?(\d+)$/i.exec(n.name);
                const model = (n._components || []).find((c) => /army|soldier|slot|grid/i.test(kind2(c)) && c.pos != null);
                if (model || match) register(Number(model?.pos ?? match[1]), n);
              }
            }
            for (const n of sceneNodes(env)) {
              const army = (n._components || []).find((c) => kind2(c) === "NBattleArmy");
              if (!army || excluded2(n)) continue;
              const pos = Number(army.pos ?? army._pos ?? army.armyPos ?? army._data?.pos);
              if (!byPos.has(pos)) continue;
              const unit = occupied.find((u) => Number(u.pos) === pos);
              if (unit.armyId != null && String(unit.armyId) === String(army._army?.id) && panelNodes.includes(n)) register(pos, n);
            }
            const geo = geometry();
            if (geo && env.TOPWAR?.clickCanvasRatio) {
              for (const [pos, size] of byPos) {
                const pt = geo.data[pos];
                if (pt && pt.x > 0 && pt.x < 1 && pt.y > 0 && pt.y < 1) placements.set(pos, { pos, size, point: pt, learned: geo, army: true });
              }
            }
            const assigned = [...placements.values()];
            layoutInfo.push("위치 확인 " + [...placements.keys()].join(","));
            if (assigned.length && !assigned.some((r, i) => assigned.slice(i + 1).some((v) => Math.hypot(r.point.x - v.point.x, r.point.y - v.point.y) < 0.01))) {
              const rows = [...byPos].map(([pos, size]) => placements.get(pos) || { pos, size, locked: true });
              if (assigned.length === byPos.size || !groups.size) groups.set("position", rows);
            }
          }
          const expectedCounts = units.slice().sort((a, b) => a - b).join();
          for (const group of groups.values()) {
            if (group.length !== units.length || group.length > 9) continue;
            const uniformSize = new Set(units).size === 1;
            const identified = group.map((slot) => ({ ...slot, size: Number.isInteger(slot.size) ? slot.size : uniformSize ? units[0] : NaN }));
            if (identified.map((v) => v.size).sort((a, b) => a - b).join() !== expectedCounts) continue;
            seenSlots.splice(0, seenSlots.length, ...identified);
            break;
          }
          if (extra > 0 && seenSlots.length === units.length + 1) units.push(extra);
          const uniform = units.length === seenSlots.length && new Set(units).size === 1;
          const slots = seenSlots.map((slot) => !Number.isInteger(slot.size) && uniform && (slot.army || seenSlots.length === 9) ? { ...slot, size: units[0] } : slot).filter((v) => Number.isInteger(v.size) && v.size > 0);
          const total = slots.reduce((sum, v) => sum + v.size, 0);
          const counts = slots.map((v) => v.size).sort((a, b) => a - b);
          const expected = [...units].sort((a, b) => a - b);
          if (!slots.length || slots.length > 9 || counts.join() !== expected.join() || total !== troops && total !== troops - extra) {
            const summary = [...new Set(extraRows.map((v) => v.replace(/ [0-9?]+=[0-9?]+ /, " ")))];
            const fields = Object.keys(panel).filter((k) => /army|slot|grid|troop|formation/i.test(k));
            const active = panelNodes.flatMap((n) => {
              const kinds = (n._components || []).map(kind2).filter((k) => /battle|army|unit|soldier|slot/i.test(k));
              const events = ["click", "touchend", "touchstart"].filter((k) => n.hasEventListener?.(k));
              if (!kinds.length && !events.length) return [];
              return [n.name + "@" + n.parent?.name + " " + [...kinds, ...events].join(",")];
            });
            const detail = [...layoutInfo.slice(0, 6), ...summary.slice(0, 6), fields.join(","), ...active.slice(0, 5)].join(" | ");
            const info = "병력 슬롯 " + slots.length + "/" + inspected.length + "칸 · " + total + "/" + troops + "명 · 편성 " + expected.join(",") + " · " + detail.slice(0, 340);
            slotReport = [info, ...layoutInfo, "패널 " + fields.join(","), ...new Set(active), ...extraRows.slice(0, 24), ...inspected.slice(0, 3)].join("\n").slice(0, 3600);
            env.TOPWAR_FACILITY_901?.note(info);
            if (troops <= cap && bestFit([{ travel, collect }], goal)) {
              fitted = { troops, travel, collect, left: goal };
              report("슬롯 미확인 · 현재 편성 " + troops + "/" + cap + "명 · 시간 재검증");
              break;
            }
            if (isFormation) learnSlots(panel, goalCount);
            fail(message.startsWith("슬롯 위치 학습") ? message : info);
          }
          let best;
          for (let mask = 0; mask < 1 << slots.length; mask++) {
            if (slots.some((v, i) => v.locked && mask & 1 << i)) continue;
            const remaining = troops - slots.reduce((sum, v, i) => sum + (mask >> i & 1 ? v.size : 0), 0);
            if (remaining < minimum || remaining > cap) continue;
            const error = collect * remaining / troops - goal;
            if (error <= 0) continue;
            if (!best || error < best.error) best = { mask, error, remaining };
          }
          if (!best && slots.some((v) => v.locked)) {
            slotReport = layoutInfo.join("\n").slice(0, 3600);
            learnSlots(panel, goalCount);
            fail("추가 병력 슬롯 위치 확인 필요");
          }
          if (!best) fail("슬롯 단위 편성 불가 · 목표 " + minimum + "~" + cap + "명 · " + slots.map((v) => v.size).join("/"));
          if (!best.mask) {
            fitted = { troops, travel, collect, left: left() };
            break;
          }
          if (++steps > 9) fail("병력 슬롯 재확인 필요");
          const remove = slots.find((v, i) => best.mask & 1 << i);
          report("주둔 채집 " + troops + "명 → " + best.remaining + "명 · " + remove.size + "명 슬롯 해제");
          if (remove.point) {
            check();
            if (remove.learned && geometry()?.key !== remove.learned.key) fail("화면 크기 변경");
            env.TOPWAR.clickCanvasRatio(remove.point.x, remove.point.y);
          } else if (remove.listener) {
            const n = remove.n;
            const event = { target: n, currentTarget: n, type: remove.listener, bubbles: false, stopPropagation() {
            }, stopPropagationImmediate() {
            } };
            n.emit(remove.listener, remove.listener === "click" ? n.getComponent?.(env.cc.Button) || event : event);
          } else press2(remove);
          let updated = false;
          for (let i = 0; i < 16; i++) {
            await wait2(150);
            check();
            const current2 = count(), next = timing().collect;
            if (current2 === troops - remove.size && next > 0 && next < collect) {
              if (remove.pos != null && panel.getBattleParams()?.armyListNew?.some((u) => +u.pos === remove.pos && +u.armyNum > 0)) break;
              updated = true;
              break;
            }
          }
          if (!updated && remove.learned) {
            delete remove.learned.data[remove.pos];
            try {
              env.localStorage?.setItem(remove.learned.key, JSON.stringify(remove.learned.data));
            } catch {
            }
          }
          if (!updated && isFormation) learnSlots(panel, goalCount);
          if (!updated) slotReport = layoutInfo.join("\n").slice(0, 3600);
          if (!updated) fail("슬롯 해제 결과 미확인 · " + troops + "→" + count() + "명 · " + collect + "→" + timing().collect + "초");
        }
        check();
        await wait2(350);
        check();
        const current = marches();
        if (!availableMarches(current) || newMarch(before, target) || count() !== fitted.troops || left() <= fitted.travel + 5) fail("대열 또는 시설 상태 변경");
        const final = timing(), secondsLeft = left();
        if (count() !== fitted.troops || fitted.troops > free || !bestFit([final], secondsLeft))
          fail("주둔 채집 출정 보류 · 예상 " + (final.collect ?? "?") + "초 / 시설 " + secondsLeft + "초");
        fitted = { ...fitted, ...final, left: secondsLeft };
        report("주둔 채집 " + fitted.troops + "명 출정 확인 중");
        requireSlot();
        emitButton(panel.fightNode, "StartFight");
      }
      for (let i = 0; i < 80; i++) {
        safe();
        const id = !read("BattleEmPanel") && newMarch(before, target);
        if (id) {
          results.push({ name: "오딘", type: 20, x: target.x, y: target.y, marchId: id, status: "DISPATCH_CONFIRMED", action: "GATHER", free, ...fitted });
          report("오딘 주둔 채집 " + (fitted.troops ? fitted.troops + "명" : "빠른 출정") + " 파견 확인");
          return true;
        }
        await wait2(180);
      }
      fail("주둔 채집 결과 미확인 · 중복 출정 중지");
    }
    async function visitOdin(target) {
      await move2(target);
      safe();
      env.TOPWAR.clickCanvasCenter();
      const popup = await until(() => sceneNodes(env).flatMap((n) => n._components || []).find((c) => {
        const tile2 = c._tileInfo ?? c.tileInfo ?? c._tileEntity;
        return c.ownerDialogFrame && visible(c.node) && Number(tile2?.type ?? tile2?.pointType) === 24 && Number(tile2.tileX) === target.x && Number(tile2.tileY) === target.y && Number(tile2.serverId) === target.serverId;
      }), "오딘 시설 팝업 위치 확인 실패");
      let deadline;
      const minimumFor = (seconds2) => Math.ceil(Math.max(0, seconds2) * 100 / 36e3);
      const insufficient = (c) => c && (c.used >= c.max || deadline && c.max - c.used < minimumFor((deadline - now()) / 1e3));
      const skipOwn = async () => {
        message = "오딘 (" + target.x + "," + target.y + ") · 이미 내 부대 채집 중 · 다음 시설 확인";
        managed?.report(message);
        await dismiss(popup);
        ownSkipped.add(coordinate(target));
        return true;
      };
      const skipFull = async (capacity2) => {
        message = "오딘 (" + target.x + "," + target.y + ") · 부대 용량 " + capacity2.used + "/" + capacity2.max + " · 만석 건너뜀";
        const free = capacity2.max - capacity2.used;
        if (free > 0) message = "주둔 여유 " + free + "명 · 목표 최소 " + minimumFor((deadline - now()) / 1e3) + "명 · 다음 시설 확인";
        managed?.report(message);
        await dismiss(popup);
        if (free > 0) shortSkipped++;
        else fullSkipped++;
        return true;
      };
      await wait2(350);
      safe();
      if (hasOwnMarchButton(popup.node)) return skipOwn();
      const capacity = previewCapacity(popup.node);
      if (capacity && capacity.used >= capacity.max) return skipFull(capacity);
      if (managed || !target.position) {
        const words2 = labels4(popup.node);
        const tile2 = popup._tileInfo ?? popup.tileInfo ?? popup._tileEntity;
        const type = Number(popup._cfg?.produce_type ?? tile2.extData?.produce_type);
        const left = timer([popup], ["timeLeftLabel", "leftTimeLabel", "remainTimeLabel", "countDownLabel", "labEndTime"]) ?? labeledTime(words2, /^(?:시설)?(?:남은시간|잔여시간|남은기간)/);
        env.TOPWAR_FACILITY_901?.note("시설 " + coordinate(target) + " " + words2.join(" "));
        const odin = type > 0 ? type === 20 : words2.some((w) => /오딘.*시설|시설.*오딘/.test(w));
        if (!odin || !(left > 5)) {
          message = !odin ? "오딘 시설 여부 미확인" : left == null ? "시설 잔여 시간 미확인" : "시설 잔여 시간 부족";
          if (managed) managed.report(managed.reason = message);
          await dismiss(popup);
          return true;
        }
        deadline = now() + left * 1e3;
      }
      if (!managed) {
        const left = timer([popup], ["timeLeftLabel", "leftTimeLabel", "remainTimeLabel", "countDownLabel", "labEndTime"]) ?? labeledTime(labels4(popup.node), /^(?:시설)?(?:남은시간|잔여시간|남은기간)/);
        if (left != null) deadline = now() + left * 1e3;
      }
      if (!deadline) {
        message = "시설 잔여 시간 미확인 · 출정 보류";
        await dismiss(popup);
        return true;
      }
      if (insufficient(capacity)) return skipFull(capacity);
      const existingDefense = stationDialog(/* @__PURE__ */ new Set(), popup.node);
      let selected, diagnostic, previous, stationSeen = false;
      for (let attempt = 0; !existingDefense && attempt < 20; attempt++) {
        safe();
        if (!visible(popup.node)) throw Error("오딘 시설 창이 닫혔습니다");
        if (hasOwnMarchButton(popup.node)) return skipOwn();
        const candidates = [], rows = [];
        for (const n of sceneNodes(env, popup.node)) {
          const button2 = n.getComponent?.(env.cc.Button);
          if (!button2) continue;
          const words2 = labels4(n);
          const station = [...words2, words2.join(""), [...words2].reverse().join("")].some((w) => /^주둔채집(?:하기|시작)?$/.test(w));
          stationSeen ||= station;
          const events = button2.clickEvents || [];
          const active = button2.interactable !== false && button2.enabled !== false && button2.enabledInHierarchy !== false;
          const names = events.map((e) => e.handler + "(" + String(e.customEventData ?? "").slice(0, 8) + ")");
          rows.push((active ? "" : "비활성 ") + n.name + " " + words2.join("/").slice(0, 30) + " " + names.join(","));
          if (!active || words2.some((w) => /공격|건설|건축|구매|철거|회수|취소|가속|집결|약탈|수령|보상/.test(w))) continue;
          const exact = station || words2.some((w) => /^(?:채집(?:하기|시작|하러가기|파견)?|자원채집|시설채집|gather(?:ing)?|采集|採集)$/i.test(w));
          const explicit = events.filter((e) => /^(?:on)?(?:btn)?(?:gather|gathering|stationGather|garrisonGather|startGather|collectResource|resourceCollect)(?:btn)?(?:click)?$/i.test(e.handler));
          const actions = events.filter((e) => e.handler && !/^(?:on)?(?:playSound|clickSound|playClickSound|buttonSound)$/i.test(e.handler));
          const event2 = explicit.length === 1 ? explicit[0] : exact && actions.length === 1 ? actions[0] : null;
          if (!event2 || /buy|purchase|build|createTower|recall|remove|destroy|reward|rally|speedup|cancel/i.test(event2.handler)) continue;
          if (/attack/i.test(event2.handler) && !(event2.handler === "onAttackBtnClick" && String(event2.customEventData) === "0" && exact)) continue;
          if (!exact && words2.length && !words2.some((w) => /채집|gather/i.test(w))) continue;
          if (events.filter((e) => e.handler === event2.handler && String(e.customEventData ?? "") === String(event2.customEventData ?? "")).length !== 1) continue;
          candidates.push({ node: n, event: event2, station });
        }
        const eligible = stationSeen ? candidates.filter((c) => c.station) : attempt >= 6 ? candidates : [];
        const match = eligible.length === 1 ? eligible[0] : null;
        if (match && previous?.node === match.node && previous.event.handler === match.event.handler) {
          selected = match;
          break;
        }
        previous = match;
        diagnostic = (stationSeen ? "오딘 주둔 채집 후보 " : "오딘 채집 후보 ") + eligible.length + "개 · " + (rows.join(" | ") || "버튼 없음 · " + labels4(popup.node).join(" ")).slice(0, 440);
        await wait2(150);
      }
      if (!selected && !existingDefense) {
        env.TOPWAR_FACILITY_901?.note(diagnostic);
        message = lastSkip = diagnostic;
        if (managed) managed.report(managed.reason = diagnostic);
        try {
          await dismiss(popup);
        } catch (error) {
          safe();
          throw Object.assign(Error(diagnostic + " · " + error.message), { facilityBlocked: true });
        }
        return true;
      }
      const tile = popup._tileInfo ?? popup.tileInfo ?? popup._tileEntity;
      if (Number(tile?.type ?? tile?.pointType) !== 24 || Number(tile.tileX) !== target.x || Number(tile.tileY) !== target.y || Number(tile.serverId) !== target.serverId) throw Error("오딘 시설 위치 변경");
      const before = marches();
      if (managed && !availableMarches(before)) {
        await dismiss(popup);
        return false;
      }
      if (!availableMarches(before)) throw Error("빈 대열 대기");
      const event = selected?.event;
      message = selected?.station ? "오딘 주둔 채집 · 병력 설정 열기" : "오딘 시설 선택 · 병력 설정 열기";
      managed?.report(message);
      if (hasOwnMarchButton(popup.node)) return skipOwn();
      const refreshed = previewCapacity(popup.node);
      if (insufficient(refreshed)) return skipFull(refreshed);
      const beforeDefense = new Set(sceneNodes(env));
      if (selected) emitButton(selected.node, event.handler, String(event.customEventData ?? ""));
      let panel, defense;
      for (let i = 0; i < 65; i++) {
        safe();
        panel = read("BattleEmPanel");
        if (panel) break;
        if (!defense) {
          const dialog = existingDefense ? stationDialog(/* @__PURE__ */ new Set(), popup.node) : stationDialog(beforeDefense);
          if (dialog) {
            const secondsLeft = Math.floor((deadline - now()) / 1e3);
            const minimum = minimumFor(secondsLeft);
            const alreadyHere = hasOwnMarchButton(dialog.root);
            if (alreadyHere || dialog.free < minimum || secondsLeft <= 5) {
              message = alreadyHere ? "이미 내 부대 채집 중 · 창 닫는 중" : "주둔 여유 " + dialog.free + "명 · 목표 최소 " + minimum + "명 · 창 닫는 중";
              managed?.report(message);
              if (existingDefense) await dismiss(popup);
              else {
                const scene = env.cc.director.getScene();
                const opened = () => sceneNodes(env).includes(dialog.n);
                for (let root = dialog.root; root && root !== scene && !beforeDefense.has(root); root = root.parent) {
                  const owner = (root._components || []).find((c) => c.ownerDialogFrame && typeof c.close === "function");
                  const closers = sceneNodes(env, root).flatMap((n) => {
                    const b = n.getComponent?.(env.cc.Button);
                    if (!b || b.interactable === false || b.enabled === false) return [];
                    return (b.clickEvents || []).filter((e) => /^(?:on)?(?:btn)?(?:close|back)(?:btn)?(?:click)?$/i.test(e.handler)).map((e) => ({ n, e }));
                  });
                  safe();
                  if (owner) {
                    owner.close();
                    break;
                  }
                  if (closers.length === 1) {
                    const { n, e } = closers[0];
                    emitButton(n, e.handler, String(e.customEventData ?? ""));
                    break;
                  }
                  if (/(?:Panel|Popup|Pop|Dialog|Prefab)(?:New)?$/i.test(root.name) && env.TOPWAR_NAV?.closeSalePanelByName) {
                    await env.TOPWAR_NAV.closeSalePanelByName(root.name, { timeout: 3e3 });
                    break;
                  }
                }
                for (let k = 0; k < 24 && opened(); k++) {
                  await wait2(150);
                  safe();
                }
                if (opened()) throw Object.assign(Error(message + " · 방어창 닫기 미확인"), { facilityBlocked: true });
                if (visible(popup.node) && sceneNodes(env).includes(popup.node)) await dismiss(popup);
              }
              if (alreadyHere) ownSkipped.add(coordinate(target));
              else if (dialog.free <= 0) fullSkipped++;
              else shortSkipped++;
              message = alreadyHere ? "내 채집 중 · 다음 시설 확인" : "정원 부족 · 다음 시설 확인";
              return true;
            }
            if (dialog.n.getComponent(env.cc.Button).interactable !== false) {
              defense = dialog;
              message = "주둔 여유 " + dialog.free + "명 · 방어 선택";
              managed?.report(message);
              emitButton(dialog.n, dialog.event.handler, String(dialog.event.customEventData ?? ""));
            }
          }
        }
        await wait2(150);
      }
      if (!panel) throw Object.assign(Error(defense ? "방어 후 편성창 미확인" : "방어 버튼 또는 유닛 수량 미확인"), { facilityBlocked: true });
      if (defense) {
        await wait2(450);
        safe();
        try {
          return await dispatchStation(panel, target, deadline, defense.free, before);
        } catch (e) {
          throw Object.assign(e, { facilityBlocked: true });
        }
      }
      await until(() => {
        const tips = sceneNodes(env, panel.node).flatMap((n) => n._components || []).find((c) => env.cc.js.getClassName(c) === "MarchBattleTipsComponent");
        return tips && !isFacilityDeployment(env, panel);
      }, "시설 채집용 출전 화면 확인 실패");
      {
        const report = (text2) => {
          message = text2;
          managed?.report(text2);
        };
        const skip = async (reason) => {
          report(reason);
          guard();
          lastSkip = reason;
          if (managed) managed.reason = reason;
          await dismiss(panel);
          return true;
        };
        await wait2(400);
        const guard = () => {
          safe();
          if (Number(env.TOPWAR.range?.()?.k) !== target.serverId || read("BattleEmPanel") !== panel || isFacilityDeployment(env, panel) || facilityCostConfirmButtons(env).length)
            throw Error("채집 화면 변경");
        };
        const sample = () => {
          const tips = sceneNodes(env, panel.node).flatMap((n) => n._components || []).find((c) => env.cc.js.getClassName(c) === "MarchBattleTipsComponent");
          const words2 = labels4(panel.node);
          const collect = timer([tips, panel], ["collectTimeLabel", "gatherTimeLabel", "labCollectTime", "collectTimeText"]) ?? labeledTime(words2, /^(?:예상)?채집시간/);
          const travel = timer([tips, panel], ["marchTimeLabel", "moveTimeLabel", "marchTimeLab", "labMarchTime", "marchCostTimeLabel", "marchTime", "moveTime", "labMoveTime", "labMarchCostTime", "marchTimeText", "marchTimeTxt", "marchTimeLb"]) ?? labeledTime(words2, /^(?:예상)?(?:행군|이동|도착)시간/);
          const fields = [tips, panel].flatMap((c) => Object.keys(c || {}).filter((k) => /time|duration/i.test(k) && typeof c[k]?.string === "string").map((k) => k + "=" + c[k].string));
          env.TOPWAR_FACILITY_901?.note("행군 " + (travel ?? "?") + "초 · 채집 " + (collect ?? "?") + "초 · " + fields.join(" ") + " · " + words2.join(" "));
          return { travel, collect };
        };
        report("오딘 채집 · 저장 편성별 시간 확인");
        let fitted;
        try {
          fitted = await fitPreset(panel, deadline, { now, wait: wait2, guard, sample });
        } catch (e) {
          safe();
          return skip(e.message);
        }
        guard();
        const latest = marches();
        if (!availableMarches(latest)) {
          await dismiss(panel);
          return false;
        }
        const armed = () => panel.getBattleParams?.()?.armyListNew?.some((u) => Number(u.armyNum) > 0);
        const remaining = () => Math.floor((deadline - now()) / 1e3);
        let id = null;
        if (!fitted) {
          const quick = sceneNodes(env, panel.node).filter((n) => n.name === "quickArmyNode" && n.getComponent?.(env.cc.Button)?.clickEvents?.some((e) => e.handler === "onClick"));
          const preview = sample();
          const tooLate = remaining() <= (preview.travel ?? 0) + 5;
          if (quick.length !== 1 || tooLate || armed() || !(Number.isFinite(preview.collect) && preview.collect > remaining())) {
            return skip(quick.length !== 1 ? "빈 편성 · 빠른 편성 버튼 미확인" : "빠른 편성 예상 채집 시간 부족 또는 미확인");
          }
          report("빈 편성 · 오딘 채집 병력 자동 편성 중");
          requireSlot();
          emitButton(quick[0], "onClick");
          await wait2(1e3);
          safe();
          await until(
            () => newMarch(latest, target) || read("BattleEmPanel") !== panel || armed(),
            "빠른 편성 후 병력 미확인",
            5e3
          );
          id = newMarch(latest, target);
          if (id || read("BattleEmPanel") !== panel) {
            id = await until(() => !read("BattleEmPanel") && newMarch(latest, target), "빠른 출정 결과 미확인", 15e3);
            fitted = { ...preview, left: remaining(), troopMode: "GAME_QUICK_DEPLOY" };
          } else {
            guard();
            report("오딘 채집 · 편성 후 예상 시간 확인 중");
            for (let i = 0; i < 24; i++) {
              const value = sample();
              if (value.travel != null && value.collect > 0) break;
              await wait2(150);
              guard();
            }
            fitted = { ...sample(), left: remaining(), troopMode: "GAME_QUICK_FORMATION" };
          }
        }
        if (!id) {
          await until(
            () => visible(panel.fightNode) && panel.fightNode.getComponent?.(env.cc.Button)?.interactable !== false,
            "오딘 출정 버튼 준비 실패",
            4e3
          );
          await wait2(350);
          guard();
          const current = marches();
          if (!availableMarches(current) || newMarch(latest, target) || !armed()) {
            report("대열 또는 편성 변경 · 중복 출정 방지");
            await dismiss(panel);
            return false;
          }
          const timing = sample(), left = remaining();
          if (!bestFit([timing], left)) return skip("출정 보류 · 예상 채집 " + (timing.collect ?? "?") + "초 / 시설 " + left + "초");
          fitted = { ...fitted, ...timing, left };
          report("오딘 출정 요청 · 새 대열 확인 중");
          requireSlot();
          emitButton(panel.fightNode, "StartFight");
          id = await until(() => !read("BattleEmPanel") && newMarch(current, target), "오딘 파견 미확인", 15e3);
        }
        results.push({ name: "오딘", type: 20, x: target.x, y: target.y, marchId: id, status: "DISPATCH_CONFIRMED", action: "GATHER", ...fitted });
        report("오딘 " + (managed?.sent() ?? results.length) + "대열 파견 · 행군 " + (fitted.travel ?? "?") + "초 · 채집 " + (fitted.collect ?? "?") + "초 · 잔여 " + fitted.left + "초");
        return true;
      }
    }
    async function detectProfession() {
      message = "사관학교 직업 확인";
      const fallback = { role: "UNKNOWN", label: "직업 미확인 · 오딘 채집 적용" };
      const academyView = () => read("ProfessionTalentMainNew");
      let role = null;
      try {
        safe();
        const base = await env.TOPWAR_NAV.goto("BASE", { timeout: 15e3 });
        safe();
        if (!base?.ok) return fallback;
        if (!academyView()) {
          const entries = sceneNodes(env).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "BuildingItem" && Number(c.GroupId ?? c._GroupId) === 7700 && typeof c.ProfessionTalentNewClick === "function");
          if (entries.length !== 1) return fallback;
          safe();
          entries[0].ProfessionTalentNewClick();
        }
        for (let i = 0; i < 32; i++) {
          safe();
          const cell = academyView()?.contentNode?.getChildByName?.("cell1")?.getComponent?.("ProfessionTalentMainItem");
          role = readProfessionCell(cell);
          if (role) break;
          await wait2(150);
        }
      } catch {
        safe();
      } finally {
        safe();
        const academy = academyView();
        if (academy && typeof academy.close === "function") {
          academy.close();
          for (let i = 0; i < 20 && academyView(); i++) await wait2(150);
        }
      }
      return role || fallback;
    }
    async function locateHome(baseReady = false) {
      message = "기지 진입 → 월드 중심 복귀";
      if (!baseReady) {
        const base = await env.TOPWAR_NAV.goto("BASE", { timeout: 15e3 });
        safe();
        if (!base?.ok) throw Error("기지 진입 실패");
      }
      const world = await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
      safe();
      if (!world?.ok) throw Error("월드맵 복귀 실패");
      await wait2(600);
      safe();
      env.TOPWAR.clickCanvasCenter();
      const found = await until(() => {
        const entries = sceneNodes(env).flatMap((n) => n._components || []).map((component) => ({
          component,
          tile: component.tileInfo
        })).filter(({ component, tile }) => env.cc.js.getClassName(component) === "NWorldCityPopup" && component.ownerDialogFrame && typeof component.close === "function" && Number(tile?.type ?? tile?.pointType) === 1 && Number.isInteger(tile?.tileX) && Number.isInteger(tile?.tileY) && Number(tile?.serverId) > 0);
        const coordinates = new Set(entries.map(({ tile }) => `${tile.serverId}:${tile.tileX}:${tile.tileY}`));
        return coordinates.size === 1 && entries[0];
      }, "월드 중심의 내 기지 좌표를 확인하지 못했습니다");
      const home = {
        x: found.tile.tileX,
        y: found.tile.tileY,
        serverId: Number(found.tile.serverId),
        playerId: found.tile.extData?.pid == null ? null : String(found.tile.extData.pid)
      };
      safe();
      found.component.close();
      await until(() => !visible(found.component.node), "기지 팝업 닫기 실패");
      return home;
    }
    async function targetBuildEvidence(result, home, current) {
      const cell = current.cells.find((c) => String(c._marchId) === result.marchId);
      const march = cell?.getMarchInfo?.(cell._marchId);
      if (march && (Number(march.returnStartTime) > 0 && Number(march.returnStartTime) <= now() / 1e3 || Number(march.target_tx) === home.x && Number(march.target_ty) === home.y))
        return "RETURNING_WITHOUT_FACILITY";
      if (march && typeof cell.checkMarchGathering === "function" && cell.checkMarchGathering(march))
        return "GATHERING_WITHOUT_OWN_FACILITY";
      await move2({ x: result.x, y: result.y, serverId: home.serverId });
      const towers = sceneNodes(env).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "NWorldModelTower");
      for (const tower of towers) {
        const tile = tower._tileInfo;
        if (Number(tile?.type) !== 24 || Number(tile.serverId) !== home.serverId || Number(tile.tileX) !== result.x || Number(tile.tileY) !== result.y || !tile.extData?.id) continue;
        const owner = tile.extData.pid;
        if (home.playerId && owner != null && !zero(owner))
          return String(owner) === home.playerId ? null : "OTHER_PLAYER_FACILITY";
        return "TOWER_WITHOUT_OWN_LIST_ENTRY";
      }
      return null;
    }
    let lastSkip = "";
    const learnedTypes = /* @__PURE__ */ new Map();
    async function fillWildOdin(used, remaining, report) {
      const server = Number(env.TOPWAR.range?.()?.k);
      if (!(server > 0) || typeof env.TOPWAR.objects !== "function" || read("BattleEmPanel")) return;
      const stop = (msg) => {
        throw Object.assign(Error(msg), { facilityBlocked: true });
      };
      const rows = () => env.TOPWAR.objects() || [];
      const since = now() - 12e4;
      const origin = { serverId: server, x: 0, y: 0 };
      if (!nearbyCandidates(rows(), origin, since, now()).length) return;
      const types = resourceTypeIndex(env, learnedTypes);
      const candidates = () => nearbyCandidates(rows(), origin, since, now()).filter((r) => types.get(r.itemId) === 20 && !used.has(position(r)) && Number.isInteger(r.x) && Number.isInteger(r.y));
      report("시설 후보 소진 · 빈 오딘 자원지 확인");
      let sent = 0;
      for (let i = 0; i < 20 && sent < remaining; i++) {
        safe();
        if (!availableMarches(marches()) || Number(env.TOPWAR.range?.()?.k) !== server) break;
        const list = candidates(), target = list[0];
        if (!target) break;
        used.add(position(target));
        const popup = await open({ ...target, since, hasAlternative: list.length > 1, label: "빈 오딘" });
        const free = () => resourcePopupMatches(popup, target, 20) && nearbyCandidates(rows(), origin, since, now()).some((r) => r.resourceKey === target.resourceKey);
        if (!free()) {
          await closePopup();
          continue;
        }
        const unique3 = (root, handler, arg, name) => {
          const matches = sceneNodes(env, root).filter((n) => {
            const b = n.getComponent?.(env.cc.Button);
            const events = b?.clickEvents?.filter((e) => !/^playSound$/i.test(e.handler));
            return (!name || n.name === name) && b?.enabled !== false && b?.enabledInHierarchy !== false && b?.interactable !== false && events?.length === 1 && events[0].handler === handler && (arg == null || String(events[0].customEventData) === arg);
          });
          return matches.length === 1 ? matches[0] : null;
        };
        const gather = unique3(popup.node, "onAttackBtnClick", "0");
        if (!gather) {
          await closePopup();
          continue;
        }
        const before = marches();
        if (!availableMarches(before) || !free()) {
          await closePopup();
          break;
        }
        report("빈 오딘 " + target.x + "," + target.y + " · 일반 채집 편성");
        emitButton(gather, "onAttackBtnClick", "0");
        let panel;
        for (let j = 0; j < 30 && !panel; j++) {
          await wait2(150);
          safe();
          panel = read("BattleEmPanel");
        }
        if (!panel) stop("빈 오딘 · 편성창 미확인");
        const guard = () => {
          safe();
          if (read("BattleEmPanel") !== panel || isFacilityDeployment(env, panel) || facilityCostConfirmButtons(env).length || Number(env.TOPWAR.range?.()?.k) !== server || !nearbyCandidates(rows(), origin, since, now()).some((r) => r.resourceKey === target.resourceKey))
            stop("빈 오딘 · 대상 또는 편성 변경");
        };
        const armed = () => panel.getBattleParams?.()?.armyListNew?.some((u) => Number(u.armyNum) > 0);
        await wait2(600);
        guard();
        if (!sceneNodes(env, panel.node).some((n) => n._components?.some((c) => env.cc.js.getClassName(c) === "MarchBattleTipsComponent")))
          stop("빈 오딘 · 채집 편성 미확인");
        if (!armed()) {
          const quick = unique3(panel.node, "onClick", null, "quickArmyNode");
          if (!quick) stop("빈 오딘 · 빠른 편성 미확인");
          requireSlot();
          emitButton(quick, "onClick");
          await wait2(1100);
          safe();
        }
        if (read("BattleEmPanel") === panel && !newMarch(before, target)) {
          guard();
          if (!armed() || !panel.fightNode || unique3(panel.node, "StartFight") !== panel.fightNode) stop("빈 오딘 · 병력 또는 출정 버튼 미확인");
          requireSlot();
          emitButton(panel.fightNode, "StartFight");
        }
        let id;
        for (let j = 0; j < 80 && !id; j++) {
          await wait2(180);
          safe();
          if (!read("BattleEmPanel")) id = newMarch(before, target);
        }
        if (!id) stop("빈 오딘 · 파견 미확인 · 중복 출정 중지");
        results.push({ name: "빈 오딘", type: 20, x: target.x, y: target.y, marchId: id, status: "DISPATCH_CONFIRMED", action: "GATHER", wild: true });
        sent++;
        report("빈 오딘 " + sent + "대열 파견 확인");
      }
    }
    async function fillAvailable(free, offset, report, worldReady) {
      ownSkipped.clear();
      fullSkipped = shortSkipped = 0;
      const used = /* @__PURE__ */ new Set(), limit = availableMarches(free);
      lastSkip = "";
      const sent = () => results.length - offset;
      while (sent() < limit) {
        safe();
        const current = marches();
        if (!availableMarches(current)) break;
        report("오딘 " + sent() + "/" + limit + "대열 파견 · 남은 " + availableMarches(current) + "대열 · 다음 시설 확인");
        const prev = used.size;
        if (!await runCE(used, worldReady)) {
          if (!read("BattleEmPanel") && !read("TLChatMainPrefab") && availableMarches(marches())) {
            try {
              await fillWildOdin(used, limit - sent(), report);
            } catch (error) {
              throw Object.assign(error, { facilityBlocked: true });
            }
          }
          break;
        }
        if (used.size <= prev) throw Error("시설 좌표 중복 · 추가 출정 중지");
        worldReady = false;
        if (sent() < limit) {
          report("오딘 " + sent() + "/" + limit + "대열 파견 · 대열 목록 갱신 중");
          await wait2(650);
          safe();
        }
      }
      const estimated = results.slice(offset).filter((r) => !r.wild && r.collect == null).length;
      const wild = results.slice(offset).filter((r) => r.wild).length;
      return message = "오딘 " + sent() + "/" + limit + "대열 파견 확인" + (wild ? " · 일반 오딘 " + wild + "곳" : "") + (ownSkipped.size ? " · 내 채집 중 " + ownSkipped.size + "곳 제외" : "") + (fullSkipped ? " · 만석 " + fullSkipped + "곳 제외" : "") + (shortSkipped ? " · 정원 부족 " + shortSkipped + "곳 제외" : "") + (estimated ? " · 채집 시간 미표시 " + estimated + "건" : "") + (sent() < limit ? " · " + (managed?.reason || lastSkip || "추가 파견 가능 시설 미확인") : "");
    }
    async function run(mode) {
      safe();
      if (!env.TOPWAR?.moveMapToStableUnified || !env.TOPWAR?.clickCanvasCenter || !env.TOPWAR_NAV?.goto)
        throw Error("지도 이동 도구 준비 전");
      if (read("BattleEmPanel")) throw Error("열린 병력 설정 화면을 먼저 닫아 주세요");
      await closePopup();
      if (!mode) profession ||= await detectProfession();
      safe();
      managed?.report(profession.label + (profession.role === "MM" ? " · 미보유 시설 건설 확인" : " · 오딘 채집 확인"));
      if (mode === "gather" || !mode && profession.role !== "MM") {
        const world = await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
        safe();
        if (!world?.ok) throw Error("CE 월드맵 진입 실패");
        const free = await until(() => marches(), "일반 대열 목록 로딩", 5e3);
        if (!availableMarches(free)) return message = fullMarchMessage + " · 사용 " + free.used + "/" + free.max;
        return fillAvailable(free, results.length, (text2) => {
          message = text2;
          managed?.report(text2);
        }, true);
      }
      const since = now() - 1e3;
      const home = await locateHome(false);
      const existing = await refreshOwnedFacilities();
      const completed = /* @__PURE__ */ new Set([...existing.keys(), ...results.filter((r) => r.status === "DISPATCH_CONFIRMED").map((r) => r.type)]);
      for (const resource of RESOURCE_TYPES) if (existing.has(resource.type)) skipExisting(resource, existing.get(resource.type));
      if (existing.size === 3) {
        message = "시설 3종 확인 완료";
        return;
      }
      if (!availableMarches(marches())) return message = fullMarchMessage;
      const types = resourceTypeIndex(env, learnedTypes);
      const missingObserved = /* @__PURE__ */ new Map();
      for (; ; ) {
        safe();
        await closeFacilityList();
        if (completed.size < 3) {
          message = "기지 주변 미보유 자원 확인";
          await move2(home, 0.27);
        }
        const targets = completed.size === 3 ? [] : nearbyCandidates(env.TOPWAR.objects(), home, since, now()).filter((target) => {
          const type = types.get(target.itemId);
          return !(retryAfter.get(position(target)) > now()) && !rejected.has(target.resourceKey) && !!target.itemId && (type == null || RESOURCE_TYPES.some((r) => r.type === type) && !completed.has(type));
        }).sort((a, b) => Number(!types.has(a.itemId)) - Number(!types.has(b.itemId)));
        let unknownChecked = false;
        for (let index = 0; index < targets.length && completed.size < 3; index++) {
          const target = targets[index], knownType = types.get(target.itemId);
          if (knownType != null && (!RESOURCE_TYPES.some((r) => r.type === knownType) || completed.has(knownType))) continue;
          if (knownType == null) {
            if (unknownChecked) continue;
            unknownChecked = true;
          }
          const queue = await until(() => marches(), "대열 정보 갱신 대기");
          if (!availableMarches(queue)) return message = fullMarchMessage;
          safe();
          message = "미보유 자원 후보 확인 " + (index + 1) + "/" + targets.length;
          target.since = since;
          target.label = RESOURCE_TYPES.find((r) => r.type === knownType)?.name;
          target.hasAlternative = knownType != null && targets.slice(index + 1).some((t) => types.get(t.itemId) === knownType);
          const popup = await open(target);
          if (!popup) {
            if (!(retryAfter.get(position(target)) > now())) rejected.add(target.resourceKey);
            await closePopup();
            continue;
          }
          const type = Number(popup._resInfo?.type);
          if (target.itemId && Number.isFinite(type)) {
            learnedTypes.set(target.itemId, type);
            types.set(target.itemId, type);
          }
          const resource = RESOURCE_TYPES.find((r) => r.type === type);
          if (resource && !completed.has(type)) {
            message = resource.name + " 시설 파견 준비";
            if (await dispatch(target, resource, popup, mode === "build")) completed.add(type);
            else {
              if (!(retryAfter.get(position(target)) > now())) rejected.add(target.resourceKey);
              message = resource.name + " · 건설 불가 자원 제외, 다음 후보 확인";
              await closePopup();
            }
          } else await closePopup();
        }
        if (completed.size < 3 && !availableMarches(marches())) return message = fullMarchMessage;
        if (completed.size === 3 || results.some((r) => r.status === "DISPATCH_CONFIRMED" && !facilityList?.types.includes(r.type))) {
          for (; ; ) {
            const actual = await refreshOwnedFacilities(true);
            for (const resource of RESOURCE_TYPES) {
              if (actual.has(resource.type)) {
                completed.add(resource.type);
                skipExisting(resource, actual.get(resource.type));
              } else if (results.some((r) => r.type === resource.type && r.status === "ALREADY_EXISTS")) {
                results = results.filter((r) => r.type !== resource.type);
                completed.delete(resource.type);
              }
            }
            if (RESOURCE_TYPES.every((r) => actual.has(r.type))) {
              await closeFacilityList();
              message = "시설 3종 명단 확인 완료";
              return;
            }
            const current = await until(() => marches(), "대열 정보 갱신 대기");
            let lost = false;
            for (const result of results.filter((r) => r.status === "DISPATCH_CONFIRMED")) {
              if (actual.has(result.type)) {
                missingObserved.delete(result.type);
                continue;
              }
              if (!missingObserved.has(result.type)) {
                missingObserved.set(result.type, now());
                continue;
              }
              if (now() - missingObserved.get(result.type) < 2e4) continue;
              const evidence = current.ids.has(result.marchId) ? await targetBuildEvidence(result, home, current) : "MARCH_ENDED_WITHOUT_FACILITY";
              if (!evidence) continue;
              rejected.add(result.resourceKey);
              results = results.filter((r) => r !== result);
              completed.delete(result.type);
              missingObserved.delete(result.type);
              message = result.name + " · 내 시설 건설 실패 확인, 다른 자원지 선택";
              lost = true;
            }
            if (lost) {
              await closeFacilityList();
              break;
            }
            if (completed.size < 3 && !availableMarches(current) && !missingObserved.size) {
              await closeFacilityList();
              return message = fullMarchMessage;
            }
            if (completed.size < 3 && availableMarches(current)) {
              await wait2(1e4);
              break;
            }
            message = "파견 진행 중 · 실제 시설 명단 반영 대기";
            await wait2(1e4);
            safe();
          }
        } else {
          if (mode === "build") return message = "건설 가능한 자원지 없음 · 중지";
          message = "다음 미점유 자원 대기 · 실패한 자원지는 제외";
          await wait2(1e4);
          safe();
        }
      }
    }
    async function dismiss(component) {
      safe();
      if (typeof component.close === "function") component.close();
      else if (typeof component.ownerDialogFrame?.close === "function") component.ownerDialogFrame.close();
      else if (component.node?.name && sceneNodes(env).filter((n) => n.name === component.node.name).length === 1)
        await env.TOPWAR_NAV.closeSalePanelByName(component.node.name, { timeout: 3e3 });
      await until(() => !visible(component.node), "채집 화면 닫기 실패", 3500);
    }
    return {
      async beginSession(signal, report) {
        signal.throwIfAborted();
        if (running) throw Error("채집 실행 중");
        running = true;
        cancelled = false;
        profession = null;
        managed = { signal, report };
        try {
          report("사관학교 직업 확인");
          const role = await detectProfession();
          safe();
          profession = role;
          report("직업 확인 · " + role.label);
          return Object.freeze({ ...role });
        } finally {
          running = false;
          managed = null;
        }
      },
      async runManaged(signal, report, sessionRole = null) {
        if (running) throw Error("채집 실행 중");
        signal.throwIfAborted();
        if (read("BattleEmPanel") || read("TLChatMainPrefab")) throw Error("기존 창 열림");
        rejected.clear();
        retryAfter.clear();
        listRetriedTypes.clear();
        results = [];
        profession = sessionRole;
        facilityList = null;
        managed = { signal, report, sent: () => results.length };
        running = true;
        cancelled = false;
        try {
          await run();
          return (profession.role === "MM" ? "기계전문가 · 건설" : profession.role === "CE" ? "전투정예 · 채집" : profession.label) + " · " + message;
        } finally {
          running = false;
          managed = null;
        }
      },
      fillOdin(signal, report) {
        return this.runManaged(signal, report);
      },
      start(request) {
        if (running) return job;
        const mode = request === "build" || request === "gather" ? request : null;
        message = "채집 준비 중";
        running = true;
        cancelled = false;
        rejected.clear();
        retryAfter.clear();
        listRetriedTypes.clear();
        results = [];
        profession = null;
        facilityList = null;
        job = (async () => {
          while (!cancelled) {
            try {
              if (mode === "build") message = "시설 건설 준비 중";
              await run(mode);
              return;
            } catch (error) {
              if (cancelled) return;
              if (mode === "build") {
                message = error.message;
                return;
              }
              if (error.facilityBlocked) {
                if (!message.startsWith("슬롯 위치 학습")) message = error.message;
                return;
              }
              message = error.message + " · 재확인 대기 중";
              await wait2(3e3, true);
            }
          }
        })().finally(() => {
          running = false;
        });
        return job;
      },
      stop(reason = "사용자 중지") {
        cancelled = true;
        message = reason;
        interruptWait?.();
      },
      state: () => ({ version: "0.3.80", slotReport, running, managed: !!managed, message, profession, facilityList, results: results.map((r) => ({ ...r })) })
    };
  }
  function installGatherFacility(env = globalThis) {
    if (env.TOPWAR_GATHER_FACILITY) return env.TOPWAR_GATHER_FACILITY;
    const api = createGatherFacility(env);
    return env.TOPWAR_GATHER_FACILITY = api;
  }

  // src/features/auto-service/profile.js
  function resolveAccountBasicInfo(labels4) {
    const rows = labels4 || [];
    const evidence = {};
    const textAt = (key, pattern) => {
      const found = rows.filter((row) => pattern.test(row.path || ""));
      const values = [...new Set(found.map((row) => String(row.text || "").replace(/<[^>]*>/g, "").trim()).filter(Boolean))];
      evidence[key] = found;
      return values.length === 1 ? values[0] : null;
    };
    const integer = (value) => {
      if (value == null || !/^\d[\d,\s]*$/.test(value)) return null;
      const number = Number(value.replace(/[,\s]/g, ""));
      return Number.isSafeInteger(number) ? number : null;
    };
    const nickname = textAt("nickname", /\/NameLayout\/LabName$/);
    const uidText = textAt("uid", /\/(?:desNode|titleBg1\/NewNode)\/idNode\/value$/);
    const uid = uidText && /^\d+$/.test(uidText) ? uidText : null;
    const serverText = textAt("server", /\/desNode\/serverNode\/value$/);
    const level = integer(textAt("level", /\/desNode\/levelNode\/value$/));
    const power = integer(textAt("power", /\/(?:desNode|titleBg1\/NewNode)\/powerNode\/value$/));
    const vipRows = rows.filter((row) => /^vip-field:|^vip-sprite$/.test(row.type || "") || (row.type === "vip-label" || /vip/i.test(row.path || "")) && /^(?:VIP\s*)?\d{1,2}$/i.test(String(row.text || "").replace(/<[^>]*>/g, "").trim()));
    const vipValues = [...new Set(vipRows.map((row) => Number(String(row.text).replace(/<[^>]*>/g, "").replace(/VIP/ig, "").trim())))];
    evidence.vip = vipRows;
    const vip = vipValues.length === 1 && Number.isInteger(vipValues[0]) ? vipValues[0] : null;
    const serverMatch = serverText?.match(/^S\s*(\d+)$/i);
    const account = { uid, nickname, server: serverMatch ? Number(serverMatch[1]) : null, level, vip, power };
    return { ...account, missingFields: Object.keys(account).filter((key) => account[key] == null), evidence };
  }
  function labels(env, root) {
    const rows = [];
    for (const node of sceneNodes(env, root)) {
      const parts2 = [];
      for (let n = node; n && parts2.length < 40; n = n.parent) {
        parts2.unshift(n.name);
        if (n === root) break;
      }
      const path = "/" + parts2.join("/");
      for (const c of node._components || []) {
        if (typeof c?.string === "string") rows.push({ path, text: c.string });
      }
    }
    return rows;
  }
  async function inspectProfile(env, nav, signal, pause2 = (ms) => new Promise((r) => setTimeout(r, ms))) {
    signal.throwIfAborted();
    if (typeof nav.inspectAccountBasicInfo === "function") return nav.inspectAccountBasicInfo();
    if (!nav.openOwnProfile || !nav.findProfileRoot || !nav.closeOwnProfile)
      throw Error("내 프로필 열기 또는 닫기 기능 미확인");
    const vip = labels(env, env.cc?.director?.getScene?.()).filter((r) => /vip/i.test(r.path) && /mainTopNode/i.test(r.path));
    const opened = await nav.openOwnProfile({ timeout: 4e3 });
    signal.throwIfAborted();
    if (!opened?.ok) return opened;
    let account = resolveAccountBasicInfo(vip);
    for (let i = 0; i < 12; i++) {
      await pause2(250);
      signal.throwIfAborted();
      const root = nav.findProfileRoot();
      if (!root) continue;
      account = resolveAccountBasicInfo([...labels(env, root), ...vip]);
      if (i >= 2 && account.uid && account.nickname && account.server) break;
    }
    return { account };
  }

  // src/features/auto-service/daily.js
  function installDaily(env, nodes, tasks, radar2, rewards, container) {
    const clock = () => Math.floor((Date.now() + 288e5) / 864e5);
    const options = {}, trace = /* @__PURE__ */ new Map();
    const settings = document.createElement("details");
    const title2 = document.createElement("summary");
    title2.textContent = "전체 자동화 포함 설정 · 소모 작업 기본 해제";
    settings.append(title2);
    function option(name, checked) {
      const label = document.createElement("label"), input = document.createElement("input");
      input.type = "checkbox";
      input.checked = checked;
      label.style.display = "block";
      label.append(input, " " + name);
      settings.append(label);
      options[name] = input;
    }
    let lastError = "";
    const inPlace = /* @__PURE__ */ new Set(["길드 과학 기부", "VIP 상자", "장바구니"]);
    const baseActions = /* @__PURE__ */ new Set(["일반 모집", "스킬 모집", "고급 모집", "골드 수확", "장식 세트"]);
    function snapshot(name = "") {
      const lines2 = [];
      for (const n of nodes(env)) {
        const path = [n.parent?.parent?.name, n.parent?.name, n.name].join("/");
        const components3 = (n._components || []).map((c) => env.cc.js.getClassName(c)).filter((k) => k && !k.startsWith("cc."));
        const b = n.getComponent?.(env.cc.Button), t = n.getComponent?.(env.cc.Toggle);
        const events = [...b?.clickEvents || [], ...t?.checkEvents || []].map((e) => e.handler);
        const purpose = (n._components || []).find((c) => env.cc.js.getClassName(c) === "openBuildingViewCell")?._nowData?.purpose;
        if (Number.isInteger(purpose)) events.push("purpose=" + purpose);
        if (!b && !t && !events.length && !/vip|shop|mall|quest|recruit|daily|gold|gift|activity|panel|guild|alliance|union|tech|science|legion|league|decor|summon|harvest|building/i.test(n.name + " " + components3.join(" "))) continue;
        lines2.push(path + " " + components3.join(",") + " " + (t ? "T" : "") + events.join(",") + (n.hasEventListener?.("click") ? " *" : ""));
      }
      const priority = name.includes("모집") ? /recruit|summon|draw|tavern|hero|purpose=|zhaomu/i : name === "골드 수확" ? /gold|harvest|collect|purpose=/i : name === "장식 세트" ? /decor|setshop|token|purpose=/i : name === "VIP 상자" || name === "장바구니" ? /vip|shop|cart|mall|exchange/i : /guild|alliance|tech|science|union|legion|league|donate|research/i;
      const sorted = [...new Set(lines2)].sort((a, b) => Number(priority.test(b)) - Number(priority.test(a)));
      return sorted.slice(0, 100).join("\n").slice(0, 5500);
    }
    function remember(name, reason) {
      lastError = (/* @__PURE__ */ new Date()).toLocaleTimeString("ko-KR") + " " + name + " · " + reason;
      try {
        lastError += "\n" + (trace.get(name) || "") + "\n" + snapshot(name);
      } catch {
      }
    }
    function errorControl(log, version) {
      const copy = document.createElement("button"), manual = document.createElement("textarea");
      copy.type = "button";
      copy.textContent = "오류 내용 복사";
      copy.style.cssText = "width:100%;margin:6px 0;padding:8px;background:#355d96;color:white;border:0;border-radius:6px;cursor:pointer";
      manual.hidden = true;
      manual.readOnly = true;
      manual.style.cssText = "width:100%;height:110px";
      let feedback;
      copy.onclick = async () => {
        let details = lastError;
        if (!details) {
          try {
            details = "현재 화면\n" + snapshot();
          } catch {
          }
        }
        const value = ["TW " + version, details.slice(0, 6500), log().slice(-2200)].join("\n");
        manual.hidden = true;
        try {
          await env.navigator.clipboard.writeText(value);
          copy.textContent = "복사 완료";
        } catch {
          manual.value = value;
          manual.hidden = false;
          manual.select();
          copy.textContent = "Ctrl+C로 복사";
        }
        clearTimeout(feedback);
        feedback = setTimeout(() => {
          copy.textContent = "오류 내용 복사";
        }, 1800);
      };
      return [copy, manual];
    }
    container.append(settings);
    function buttons(root, vipOnly = false) {
      const cc = env.cc;
      return nodes(env, root).flatMap((n) => {
        const b = n.getComponent?.(cc.Button);
        const events = vipOnly ? b?.clickEvents?.filter((e) => e.handler !== "playSound") : b?.clickEvents;
        if (!b || b.enabled === false || b.interactable === false || b.enabledInHierarchy === false || events?.length !== 1 || !events[0]?.handler) return [];
        return [{ n, b, h: events[0].handler || "" }];
      });
    }
    const single = (a) => a.length === 1 ? a[0] : null;
    const match = (rule, n) => rule.test(n.name) || (n._components || []).some((c) => rule.test(env.cc.js.getClassName(c)));
    const definitions = [
      ["길드 과학 기부", /^(?:btn(?:Alliance|Guild)(?:Tech|Science)|(?:Alliance|Guild)(?:Tech|Science)Btn)$/i, /^(?:Alliance|Guild)(?:Tech|Science)(?:Main)?Panel$/i, /^on(?:Click)?FreeDonate(?:Click)?$/i],
      ["VIP 상자", /^(?:btnVIP|vipBtn|IconVIP)$/i, /^VIP(?:Main)?Panel$/i, /^on(?:Click)?(?:DailyGift|DailyBox|GetDailyReward)(?:Click)?$/i],
      ["금융센터", /^(?:btnShop|btnMall|IconMall)$/i, /^(?:Shop|Mall|Store|FinanceCenter)(?:Main)?Panel$/i, /^on(?:Click)?(?:GetDailySupply|GetFreeReward|GetFreeGift)(?:Click)?$/i],
      ["장바구니", /^(?:btnShop|btnMall|IconMall)$/i, /^(?:Shop|Mall|Store|FinanceCenter)(?:Main)?Panel$/i, /^on(?:Free)?QuickExchangeClick$/],
      ["장식 세트", /^btnDecorationShop$/i, /^DecorationSetShopPanel$/i, /^on(?:GetFreeToken|FreeGift)Click$/i],
      ["패키지 상점", /^giftShopNodeNew$/i, /^(?:GiftShop|Package|GiftPack|Recharge)(?:Main)?Panel$/i, /^on(?:Click)?(?:GetFreeGift|GetFreeReward|GetDailySupply|GetFreeDiamond|GetFreeBox)(?:Click)?$/i],
      ["한정 이벤트", /^IconActivityFestival$/i, /^(?:Activity|LimitedActivity)Component$/, /^(?:onClickGetAllReward|onGetAllRewardClick|onGetFreeRewardClick|onClickFreeGift)$/i],
      ["정기 이벤트", /^IconActivityRegular$/, /^ActivityComponent$/, /^(?:onClickGetAllReward|onGetAllRewardClick|onGetFreeRewardClick)$/i],
      ...["일반 모집", "스킬 모집", "고급 모집"].map((name, i) => [name, /^(?:btnRecruit|btnHeroRecruit)$/i, /^(?:Hero)?Recruit(?:Main)?Panel$/i, [/^onNormalFreeRecruitClick$/i, /^onSkillFreeRecruitClick$/i, /^onAdvanced(?:Free|Ticket)RecruitClick$/i][i]]),
      ["골드 수확", /^btnGoldHarvester$/i, /^GoldHarvesterPanel$/i, /^onFreeQuickHarvestClick$/i],
      ["일일 보상", /^icon$/, /^(?:DailyTask|TaskDaily|Task)(?:Main)?Panel$/i, /^on(?:Click)?(?:GetDailyReward|GetDailyBox|GetAllReward|GetTaskReward)(?:Click)?$/i]
    ];
    let account = "", supplyUntil = 0;
    const limited = /* @__PURE__ */ new Set(["VIP 상자", "일반 모집", "스킬 모집", "골드 수확", "장바구니"]);
    const period = (name, day = clock()) => name.startsWith("장식 세트") ? Math.floor((day + 3) / 7) : day;
    const keyFor = (name, who = account) => "tw:auto:v1:" + who + ":" + name;
    function readRecord(name, who = account) {
      if (!who) return null;
      try {
        const data = JSON.parse(env.localStorage.getItem(keyFor(name, who)));
        if (data?.period === period(name)) return data;
      } catch {
      }
      return null;
    }
    function saveRecord(name, status, who = account) {
      if (!who) return false;
      const now = Date.now(), previous = readRecord(name, who);
      const row = { period: period(name), at: now, status, count: (previous?.count || 0) + (status === "done" ? 1 : 0) };
      try {
        env.localStorage.setItem(keyFor(name, who), JSON.stringify(row));
        return true;
      } catch {
        return false;
      }
    }
    async function identify(signal, report) {
      account = "";
      supplyUntil = 0;
      report("수행 이력 · 내 프로필 확인");
      const nav = [env.TOPWAR_NAV, env.TOPWAR_CHARACTER_NAV].find((n) => typeof n?.inspectAccountBasicInfo === "function") || env.TOPWAR_NAV;
      let data;
      try {
        if (!nav?.closeOwnProfile && !nav?.inspectAccountBasicInfo) throw Error("프로필 조회 기능 없음");
        try {
          data = await inspectProfile(env, nav, signal);
        } finally {
          if (!signal.aborted && nav.findProfileRoot?.() && nav.closeOwnProfile) await nav.closeOwnProfile();
        }
        signal.throwIfAborted();
        const a = data?.account;
        const server = String(a?.server ?? "").trim().match(/^S?\s*([1-9]\d*)$/i)?.[1];
        if (/^[1-9]\d*$/.test(a?.uid) && server) account = server + ":" + a.uid;
      } catch (e) {
        signal.throwIfAborted();
        report("계정 식별 실패 · " + e.message);
      }
      supplyUntil = (readRecord("매일 보급")?.at || 0) + 6e4;
      if (history.open) refreshHistory();
      if (!account) report("계정 미확인 · 횟수 제한 작업 보류");
    }
    const history = document.createElement("details"), header = document.createElement("summary"), body = document.createElement("div");
    header.textContent = "계정별 수행 이력 · 한국시간 01시 초기화";
    history.append(header, body);
    container.append(history);
    function refreshHistory() {
      const names = [...limited, "고급 모집", "매일 보급", "특별 패키지", "장식 세트 토큰", "장식 세트 증정", "한정 이벤트", "정기 이벤트", "일일 보상"];
      body.style.whiteSpace = "pre-line";
      body.textContent = account ? ["S" + account, ...names.map((name) => {
        const row = readRecord(name);
        return name + " · " + (row ? row.status === "pending" ? "결과 확인 필요" : row.count + "건 확인" : "기록 없음");
      })].join("\n") : "계정 미확인";
    }
    history.ontoggle = refreshHistory;
    async function run([name, entry, panel, action], signal, report, confirmed) {
      const who = account;
      const guard = () => signal.throwIfAborted();
      const wait2 = async (ms = 600) => {
        await new Promise((r) => setTimeout(r, ms));
        guard();
      };
      const key = (x) => [x.n.parent?.name, x.n.name, x.h].join("/");
      const isGuild = name === "길드 과학 기부";
      const isVip = name === "VIP 상자";
      const controls = (root2) => buttons(root2, isVip);
      const guildPanels = () => nodes(env).filter((n) => n.name === "AllianceMainPanelNew" && (n.getComponent?.("AllianceMainPanel") || n._components?.some((c) => env.cc.js.getClassName(c) === "AllianceMainPanel")));
      let guildRows = [], guildAdvice = "";
      function guildEntry(panels) {
        if (panels.length !== 1) {
          guildAdvice = "길드 화면 중복";
          return null;
        }
        const items = buttons(panels[0]).filter((x) => x.h === "onAllianceFunctionClick" && x.n.parent?.name === "content" && x.n.parent.parent?.name === "view" && /^\d+$/.test(x.n.name));
        const techId = /^(?:icon|btn|img|node|lab)?(?:alliance|guild|union|lianmeng)?(?:tech|technology|science|keji)(?:icon|btn|node|panel|main|old|new|\d)*$/i;
        const techLabel = /^(?:(?:길드|연맹)?(?:과학기술|과학|기술)|(?:alliance|guild|union)?(?:tech|technology|science)|(?:联盟|聯盟|同盟|連盟)?(?:科技|科学技術|科学|技術))$/i;
        guildRows = items.map((x) => {
          const event = x.b.clickEvents[0];
          const arg = String(event.customEventData ?? "").slice(0, 48);
          const ids = /* @__PURE__ */ new Set([arg]), labels4 = /* @__PURE__ */ new Set();
          for (const n of nodes(env, x.n)) {
            ids.add(n.name);
            const sprite = env.cc.Sprite && n.getComponent?.(env.cc.Sprite)?.spriteFrame;
            if (sprite) ids.add(sprite.name || sprite._name);
            for (const c of n._components || []) {
              const type = env.cc.js.getClassName(c);
              if (type && !type.startsWith("cc.")) ids.add(type);
              if (/^(?:cc\.)?(?:Label|RichText)$/.test(type) && typeof c.string === "string")
                labels4.add(c.string.replace(/<[^>]*>/g, "").trim().slice(0, 32));
            }
          }
          const names = [...ids].filter(Boolean);
          const byId = names.some((v) => techId.test(String(v).replace(/[_ -]/g, "")));
          const byLabel = [...labels4].some((v) => techLabel.test(v.replace(/\s/g, "")));
          return { x, byId, byLabel, info: ("#" + x.n.name + " arg=" + arg + " " + [...labels4].join("|") + " " + names.join(" ")).slice(0, 190) };
        });
        const matches = guildRows.filter((row) => row.byId || row.byLabel);
        guildAdvice = matches.length > 1 ? "과학 기술 후보 중복" : "길드 메뉴 진입 후 과학 기술 입구 미확인";
        return single(matches)?.x;
      }
      trace.delete(name);
      const recordFailure = (reason, scope) => {
        const rows = buttons(scope).filter((x) => scope || /vip|shop|mall|recruit|guild|alliance|task|tech|activity|pack|gold|harvest|decor|gift|draw|science|summon/i.test(key(x)));
        const details = [...new Set(rows.map(key))].slice(0, 28).join("\n");
        trace.set(name, [reason, ...guildRows.map((r) => r.info), details].join("\n"));
        throw Error(reason + " · 진단 확인");
      };
      const direct = {
        "패키지 상점": "giftShopNodeNew/giftShopNodeNew/openGiftShop",
        "금융센터": "giftShopNodeNew/giftShopNodeNew/openGiftShop",
        "일일 보상": "btnNode/desc/CompleteTask",
        "정기 이벤트": "rightIconsPanel/IconActivityRegular/onClick",
        "한정 이벤트": "rightIconsPanel/IconActivityFestival/onClick"
      };
      function marker() {
        const list = nodes(env);
        if (name === "패키지 상점" || name === "금융센터") return single(list.filter((n) => n.name === "prefabGiftShop" && n.getComponent?.("GiftShopComponent")));
        if (name === "일일 보상") return single(list.filter((n) => n.name === "prefabQuestPanel" && n.getComponent?.("QuestComponent")));
        return single(list.filter((n) => match(panel, n)));
      }
      const find = marker;
      const menuHandlers = {
        "길드 과학 기부": /^(?:on)?(?:open|show)(?:Alliance|Guild)(?:Tech|Science)(?:Main)?(?:Panel)?$/i,
        "VIP 상자": /^(?:on)?(?:open|show)Vip(?:Main)?Panel$/i,
        "장바구니": /^(?:on)?(?:open|show)(?:ShoppingCart|FinanceCenter)(?:Panel)?$/i,
        "골드 수확": /^(?:on)?(?:open|show)GoldHarvester(?:Panel)?$/i,
        "장식 세트": /^(?:on)?(?:open|show)DecorationSetShop(?:Panel)?$/i
      };
      const menuHandler = name.endsWith("모집") ? /^(?:on)?(?:open|show)(?:Hero)?Recruit(?:Main)?Panel$/i : menuHandlers[name];
      const dot = (n) => nodes(env, n).some((v) => /hongdian|redpoint|reddot|redtip/i.test(v.name + " " + (v.getComponent?.(env.cc.Sprite)?.spriteFrame?.name || "")));
      const marked = (id) => nodes(env, root).some((n) => n.name === id && n.parent?.name === "toggleContainer" && dot(n));
      const permitted = (x) => {
        const k = key(x);
        if (name === "일일 보상") return /^boxLayoutNode\/[0-3]\/boxBtnClick$/.test(k) && dot(x.n);
        if (name === "금융센터" || name === "패키지 상점") {
          if (k === "nodeTop/btnGetFreeReward/onBtnGetFreeReward") return Date.now() >= supplyUntil && x.n.parent.parent?.name === "SUPPLY_GIFT" && marked("SUPPLY_GIFT");
          if (k === "bgtop_PreferentialGift/detailBtn2/onClickGetFreeGift") return name === "패키지 상점" && marked("PREFERENTIAL_GIFT");
          return false;
        }
        if (isVip) return k === "rewardNode/btnReward/onRewardClick";
        if (name === "고급 모집") return x.h === "onAdvancedFreeRecruitClick";
        return action.test(x.h);
      };
      const click = (x) => {
        guard();
        if (!x || x.n.activeInHierarchy === false || x.b.interactable === false) throw Error("버튼 상태 변경");
        env.cc.Component.EventHandler.emitEvents(x.b.clickEvents, { target: x.n, currentTarget: x.n });
      };
      let root = find();
      if (!root && nodes(env).some((n) => n.name === "MainGiftCenterPanel")) {
        const dismiss = single(buttons().filter((x) => key(x) === "MainGiftCenterPanel/BtnBack/onCloseClick"));
        if (dismiss) {
          click(dismiss);
          await wait2();
        } else throw Error("시작 팝업 닫기 버튼 미확인");
        guard();
        if (nodes(env).some((n) => n.name === "MainGiftCenterPanel")) throw Error("시작 팝업 닫기 실패");
      }
      if (!root) {
        const entrance = () => {
          if (isGuild) {
            const panels = guildPanels();
            if (panels.length) return guildEntry(panels);
          }
          const links = menuHandler ? controls().filter((x) => menuHandler.test(x.h)) : [];
          if (links.length) return single(links);
          const candidates = controls().filter((x) => direct[name] ? key(x) === direct[name] : entry.test(x.n.name) && /click|open|show/i.test(x.h) && !/buy|pay|purchase|exchange|donate|draw|claim|reward|free|cost|harvestnow|recruitnow/i.test(x.h));
          if (candidates.length) return single(candidates);
          if (name !== "VIP 상자") return null;
          const vip = single(nodes(env).filter((n) => /^vipNode$/i.test(n.name) && (n.getComponent?.("vipNode") || n._components?.some((c) => /^vipNode$/i.test(env.cc.js.getClassName(c))))));
          if (!vip) return null;
          const touch = vip.hasEventListener?.("touchend") ? vip : single(nodes(env, vip).filter((n) => n.hasEventListener?.("touchend") && !n.getComponent?.(env.cc.Button)));
          return touch ? { touch } : null;
        };
        report(name + " · 입구 확인");
        let e = entrance();
        for (let i = 0; i < 5 && !root && !e; i++) {
          await wait2(250);
          root = find();
          if (!root) e = entrance();
        }
        if (!root && !e && !inPlace.has(name) && env.TOPWAR_NAV?.goto && env.TOPWAR_NAV.detect?.()?.state !== "BASE") {
          report(name + " · 기지에서 입구 재확인");
          guard();
          const base = await env.TOPWAR_NAV.goto("BASE", { timeout: 15e3 });
          guard();
          if (!base?.ok) recordFailure("기지 진입 미확인");
          for (let i = 0; i < 12 && !root && !e; i++) {
            await wait2(250);
            root = find();
            if (!root) e = entrance();
          }
        }
        if (!root && !e && name === "길드 과학 기부") {
          if (guildPanels().length) recordFailure(guildAdvice || "길드 기능 목록 미확인");
          const menus = buttons().filter((x) => key(x) === "btnAlliance/btnAlliance/onClick" && x.n.parent?.parent?.name === "btnAlliance" && x.n.parent.parent.parent?.name === "RightBottom" || /^(?:btnAlliance|btnGuild|allianceBtn|guildBtn)$/i.test(x.n.name) && /^(?:on)?(?:Open|Show|Click)(?:Alliance|Guild)(?:Main|Panel)?(?:Click)?$/i.test(x.h));
          if (menus.length !== 1) recordFailure(menus.length ? "길드 입구 중복" : "길드 입구 미확인");
          report("길드 메뉴 · 과학 기술 입구 확인");
          click(menus[0]);
          for (let i = 0; i < 16 && !root && !e; i++) {
            await wait2(250);
            root = find();
            if (!root) e = entrance();
          }
          if (!root && !e) recordFailure(guildAdvice || "길드 메뉴 진입 후 과학 기술 입구 미확인");
        }
        if (!root && !e && baseActions.has(name)) {
          const cells = () => nodes(env).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "openBuildingViewCell");
          if (!cells().length) {
            const daily = single(nodes(env).flatMap((n) => n._components || []).filter((c) => env.cc.js.getClassName(c) === "DailyQuestNodeComponent" && typeof c.showDailyQuest === "function"));
            if (daily) {
              report(name + " · 일일 임무 이동 경로 확인");
              guard();
              daily.showDailyQuest();
              for (let i = 0; i < 12 && !root && !e; i++) {
                await wait2(250);
                root = find();
                if (!root) e = entrance();
              }
            }
          }
          if (!root && !e && cells().length) recordFailure("일일 임무 이동 대상 ID 미확인");
        }
        if (!root && !e) recordFailure("입구 미확인");
        if (!root) {
          guard();
          if (e.touch) e.touch.emit("touchend", { target: e.touch, currentTarget: e.touch, stopPropagation() {
          } });
          else {
            if (isGuild && e.h === "onAllianceFunctionClick") {
              await wait2(350);
              if (guildEntry(guildPanels())?.n !== e.n) recordFailure("과학 기술 메뉴 변경");
              report("길드 과학 기술 · 메뉴 #" + e.n.name + " 진입");
            }
            click(e);
          }
          for (let i = 0; i < 16 && !root; i++) {
            await wait2(300);
            root = find();
          }
        }
      }
      if (!root) recordFailure("화면 미확인");
      await wait2();
      if (name.endsWith("모집") && !buttons(root).some(permitted)) {
        const mode = { "일반 모집": "normal", "고급 모집": "advanced", "스킬 모집": "skill" }[name];
        const switches = nodes(env, root).flatMap((n) => {
          const toggle = n.getComponent?.(env.cc.Toggle);
          if (!toggle || toggle.interactable === false || toggle.enabled === false) return [];
          const events = toggle.checkEvents || [];
          if (events.length !== 1 || !/^on(?:Click|Select|Change)?Recruit(?:Tab|Toggle)(?:Click|Change)?$/i.test(events[0].handler)) return [];
          const label = String(n.name || "").toLowerCase();
          return [mode + "recruittab", mode + "recruittoggle", "tab" + mode + "recruit", "toggle" + mode + "recruit"].includes(label) ? [toggle] : [];
        });
        const tab = single(switches);
        if (tab && !tab.isChecked && typeof tab.check === "function") {
          guard();
          tab.check();
          for (let i = 0; i < 10; i++) {
            await wait2(200);
            if (find() !== root) recordFailure("모집 화면 변경");
            if (tab.isChecked && buttons(root).some(permitted)) break;
          }
          if (!tab.isChecked) recordFailure("모집 탭 전환 미확인", root);
        }
      }
      const main = root._components?.find((c) => c._toggleHandlerByActivityId);
      const map = main?._toggleHandlerByActivityId;
      const tabs = map && ["정기 이벤트", "한정 이벤트"].includes(name) ? Array.from(map instanceof Map ? map : Object.entries(map)) : [];
      const groups = /* @__PURE__ */ new Map();
      if (name === "금융센터" || name === "패키지 상점") {
        for (let i = 0; i < 8; i++) {
          const visibleTabs = nodes(env, root).filter((n) => n.parent?.name === "toggleContainer" && n.getComponent?.("GiftShopToggleCellComponent"));
          if (visibleTabs.some((n) => n.name === "SUPPLY_GIFT") && (name === "금융센터" || visibleTabs.some((n) => n.name === "PREFERENTIAL_GIFT"))) break;
          await wait2(200);
          guard();
          if (find() !== root) throw Error("상점 화면 변경");
        }
        for (const id of name === "금융센터" ? ["SUPPLY_GIFT"] : ["SUPPLY_GIFT", "PREFERENTIAL_GIFT"]) {
          if (id === "PREFERENTIAL_GIFT" && readRecord("특별 패키지")) continue;
          if (id === "SUPPLY_GIFT" && Date.now() < supplyUntil) continue;
          const node = single(nodes(env, root).filter((n) => n.parent?.name === "toggleContainer" && n.name === id && n.getComponent?.("GiftShopToggleCellComponent")));
          if (!node) continue;
          tabs.push([id, { toggleComponent: node.getComponent(env.cc.Toggle) }]);
        }
        if (!tabs.length) recordFailure("보급 탭 미확인", root);
      }
      if (!tabs.length && ["장바구니", "한정 이벤트", "정기 이벤트"].includes(name) && !(name === "장바구니" && buttons(root).some((x) => action.test(x.h)))) {
        for (const n of nodes(env, root)) {
          const t = n.getComponent?.(env.cc.Toggle);
          if (!t || t.interactable === false || !/(tab|menu|toggle)/i.test(n.name + n.parent?.name)) continue;
          const key2 = t.toggleGroup || n.parent;
          if (!groups.has(key2)) groups.set(key2, []);
          groups.get(key2).push(t);
        }
        const group = single([...groups.values()].filter((g) => g.length > 1 && g.some((t) => t.isChecked)));
        for (const t of group || []) tabs.push([t.node.name, { toggleComponent: t }]);
      }
      let count = 0, missed = 0, visited = 0;
      const live = () => {
        guard();
        if (find() !== root) throw Error("화면 변경 · 재확인 필요");
      };
      for (const [id, link] of tabs.length ? tabs : [[null, null]]) {
        live();
        const t = link?.toggleComponent;
        if (link) {
          if (!t || t.interactable === false || t.node?.activeInHierarchy === false) {
            missed++;
            continue;
          }
          if (!t.isChecked) {
            if (t.check) t.check();
            else t.isChecked = true;
            if (t.node.parent?.name === "toggleContainer") {
              await wait2(550);
              live();
              if (!nodes(env, root).some((n) => n.parent?.name === "viewParentNode" && n.name === id) && t.node.hasEventListener?.("click")) t.node.emit("click", t);
            }
          }
          await wait2(850);
          live();
          if (t.node.parent?.name === "toggleContainer" && !nodes(env, root).some((n) => n.parent?.name === "viewParentNode" && n.name === id)) {
            missed++;
            continue;
          }
          if (!t.isChecked || main && ["정기 이벤트", "한정 이벤트"].includes(name) && String(main._curShowActivityId) !== String(id)) {
            missed++;
            continue;
          }
        }
        visited++;
        report(name + " · " + String(id ?? "현재 화면") + " 확인 중");
        const targets = () => controls(root).filter((x) => permitted(x) && !(id === "SUPPLY_GIFT" && x.h !== "onBtnGetFreeReward") && !(id === "PREFERENTIAL_GIFT" && x.h !== "onClickGetFreeGift") && !/buy|pay|purchase|chargeBtn|advert|watchAd|cost|price/i.test(x.n.name) && !(supplyUntil > Date.now() && /DailySupply/i.test(x.h)));
        const seen = /* @__PURE__ */ new Set();
        if (!["한정 이벤트", "정기 이벤트", "일일 보상"].includes(name)) {
          for (let j = 0; j < (isVip ? 16 : 6) && !targets().length; j++) {
            await wait2(250);
            live();
          }
          if (isVip && !targets().length) {
            const box = single(nodes(env, root).filter((n) => n.name === "btnReward" && n.parent?.name === "rewardNode"));
            const b = box?.getComponent?.(env.cc.Button);
            if (b?.interactable === false && b.clickEvents?.some((e) => e.handler === "onRewardClick")) return "VIP 상자 · 수령 버튼 비활성";
            recordFailure("VIP 상자 버튼 미확인", root);
          }
        }
        for (let i = 0; i < 32; i++) {
          live();
          const list = targets().filter((x2) => !seen.has(x2.n));
          if (!list.length) break;
          const x = name === "장식 세트" ? list.find((y) => y.h === "onGetFreeTokenClick") || list[0] : list[0];
          if (list.filter((y) => y.h === x.h && y.n.name === x.n.name).length > 1 || list.length > 1 && ["장바구니", "골드 수확", "일반 모집", "스킬 모집", "고급 모집", "길드 과학 기부", "VIP 상자"].includes(name)) {
            recordFailure("동작 후보 중복 · 실행 보류", root);
          }
          seen.add(x.n);
          if (name === "장바구니" && x.h !== "onFreeQuickExchangeClick") recordFailure("빠른 교환 비용 미확인 · 보류", root);
          const advancedData = () => root._components?.find((c) => c._data?.todayAdvancedRecruitCount != null)?._data;
          let advancedBefore;
          if (name === "고급 모집") {
            const data = advancedData();
            if (!Number.isInteger(data?.todayAdvancedRecruitCount)) return "고급 모집 진행도 미확인 · 보류";
            const event = data.activeEvent;
            const target = event?.type === "militarySupply" ? 15 : 0;
            const progress = event?.advancedRecruitCount;
            if (data.todayAdvancedRecruitCount < 0 || target && (!Number.isInteger(progress) || progress < 0)) return "이벤트 진행도 미확인 · 보류";
            const remaining = Math.max(2 - data.todayAdvancedRecruitCount, target ? target - progress : 0);
            report("고급 모집 · 오늘 " + data.todayAdvancedRecruitCount + "/2" + (target ? " · 이벤트 " + progress + "/" + target : "") + " · 남은 " + Math.max(remaining, 0) + "회");
            if (remaining <= 0) return "고급 모집 목표 충족";
            advancedBefore = data.todayAdvancedRecruitCount;
            if (x.h !== "onAdvancedFreeRecruitClick" || !Number.isInteger(data.freeAdvancedRecruitCount) || data.freeAdvancedRecruitCount < 1) return "목표까지 " + remaining + "회 · 무료 모집 없음 · 모집권 소모 보류";
          }
          const record = x.h === "onBtnGetFreeReward" ? "매일 보급" : x.h === "onClickGetFreeGift" ? "특별 패키지" : name === "장식 세트" ? x.h === "onGetFreeTokenClick" ? "장식 세트 토큰" : "장식 세트 증정" : name;
          const actionPeriod = period(record);
          const beforeOverlay = nodes(env).some((n) => n.name === "rewardOutPanel");
          if (beforeOverlay) recordFailure("다른 보상 창 열림", root);
          const restricted = limited.has(record) || record.startsWith("장식 세트") || record === "특별 패키지";
          const prior = readRecord(record, who);
          if (prior?.status === "pending") return record + " 이전 실행 결과 미확인 · 중복 방지";
          if (restricted && prior) continue;
          if (name === "장식 세트" && record === "장식 세트 증정" && readRecord("장식 세트 토큰", who)?.status !== "done") return "장식 세트 토큰 수령 확인 필요";
          if (isVip && !who) {
            if (!dot(x.n.parent)) return "VIP 상자 · 계정 미확인 및 수령 표시 없음";
          } else if ((restricted || name === "고급 모집") && !saveRecord(record, "pending", who)) return "계정 이력 기록 실패 · 실행 보류";
          report(x.n.name + "/" + x.h + " 확인 중");
          click(x);
          await wait2(900);
          if (isVip) {
            for (let j = 0; j < 14 && !nodes(env).some((n) => n.name === "rewardOutPanel"); j++) {
              live();
              if (j >= 4 && !targets().some((y) => y.n === x.n)) break;
              await wait2(250);
            }
          }
          const overlay = single(nodes(env).filter((n) => n.name === "rewardOutPanel"));
          if (overlay) {
            const close2 = single(controls(overlay).filter((y) => y.n.name === "closeNode" && y.h === "onMaskCloseClick"));
            if (close2) {
              click(close2);
              await wait2();
              if (isVip) for (let j = 0; j < 10 && nodes(env).includes(overlay); j++) await wait2(150);
            }
          }
          live();
          if (nodes(env).some((n) => n.name === "rewardOutPanel")) throw Error("보상 창 닫기 미확인");
          if (name === "고급 모집" ? advancedData()?.todayAdvancedRecruitCount !== advancedBefore + 1 : !overlay && targets().some((y) => y.n === x.n && y.h === x.h)) {
            missed++;
            if (isVip) recordFailure("VIP 상자 수령 결과 미확인", root);
            report(x.h + " 결과 미확인 · 다음 탭");
            break;
          }
          confirmed();
          count++;
          if (period(record) === actionPeriod) saveRecord(record, "done", who);
          if (history.open) refreshHistory();
          if (/DailySupply|onBtnGetFreeReward/i.test(x.h)) supplyUntil = Date.now() + 6e4;
          if (limited.has(name)) return "수령 확인";
          if (name === "고급 모집") {
            const data = advancedData();
            if (data?.todayAdvancedRecruitCount > advancedBefore && data.freeAdvancedRecruitCount > 0 && count < 15) seen.delete(x.n);
          }
        }
      }
      if (!count && !["한정 이벤트", "정기 이벤트", "일일 보상"].includes(name)) {
        const preview = buttons(root).map(key).slice(0, 25).join("\n");
        trace.set(name, preview);
        remember(name, "활성 보상 또는 동작 미확인");
      }
      return "조회 " + visited + "개 · 수령 확인 " + count + "건 · 미확인 " + missed + "개" + (!count ? " · 활성 대상 없음 또는 식별 필요" : "");
    }
    async function closeVip(signal) {
      const panels = () => nodes(env).filter((n) => match(/^VIP(?:Main)?Panel$/i, n));
      if (panels().length > 1) throw Error("VIP 창 중복");
      const panel = single(panels());
      if (!panel) return;
      const pause2 = async () => {
        await new Promise((r) => setTimeout(r, 150));
        signal.throwIfAborted();
      };
      for (let i = 0; i < 12; i++) {
        signal.throwIfAborted();
        if (!panels().length) return;
        if (single(panels()) !== panel) throw Error("VIP 창 변경");
        if (nodes(env).some((n) => n.name === "rewardOutPanel")) throw Error("VIP 보상 창 닫기 미확인");
        let scope = panel;
        for (let p = panel.parent; p && p.name !== "PopLayer"; p = p.parent) {
          if (/^UIFrameScreen/.test(p.name)) {
            scope = p;
            break;
          }
        }
        const inside = new Set(nodes(env, panel));
        const candidates = nodes(env, scope).filter((n) => {
          if (n.parent !== scope && !inside.has(n)) return false;
          const b = n.getComponent?.(env.cc.Button);
          return /^(close|btnClose|closeBtn|btnBack|back)$/i.test(n.name) && b?.enabled !== false && b?.enabledInHierarchy !== false && b?.interactable !== false && b?.clickEvents?.some((e) => /^(close|closeBtnClick|onCloseClick|onBtnCloseClick|onBackClick|back)$/i.test(e.handler)) && b.clickEvents.every((e) => /^(close|closeBtnClick|closeBtnActiveClick|onCloseClick|onBtnCloseClick|onBackClick|back|playSound)$/i.test(e.handler));
        });
        if (candidates.length > 1) throw Error("VIP 창 닫기 버튼 중복");
        if (candidates.length) {
          const n = candidates[0];
          env.cc.Component.EventHandler.emitEvents(n.getComponent(env.cc.Button).clickEvents, { target: n, currentTarget: n });
          for (let j = 0; j < 16 && panels().includes(panel); j++) await pause2();
          if (panels().length) throw Error("VIP 창 닫기 미확인");
          return;
        }
        await pause2();
      }
      const nav = [env.TOPWAR_NAV, env.TOPWAR_CHARACTER_NAV].find((v) => typeof v?.closeSalePanelByName === "function");
      if (nav && single(panels()) === panel) await nav.closeSalePanelByName(panel.name, { timeout: 2500 });
      if (panels().length) throw Error("VIP 창 닫기 미확인");
    }
    function make(def) {
      const name = def[0];
      let controller, next = 0, day = -1, lastAccount;
      const s = { enabled: false, idle: true, count: 0, unconfirmed: 0, message: "대기" };
      return {
        name,
        timeout: 36e4,
        holdOnUnconfirmed: limited.has(name) || name === "고급 모집",
        needed: () => !(limited.has(name) && readRecord(name) || readRecord(name)?.status === "pending") && (lastAccount !== account || day !== clock() || Date.now() >= next),
        state: () => ({ ...s }),
        off(reason = "중지") {
          controller?.abort();
          s.enabled = false;
          s.message = reason;
        },
        async on({ sequential = false } = {}) {
          if (s.enabled) return;
          controller = new AbortController();
          const { signal } = controller;
          Object.assign(s, { enabled: true, idle: false, failed: false, message: "확인 중" });
          const report = (m) => {
            if (!signal.aborted) s.message = m;
          };
          const start = s.count;
          try {
            if (!sequential && name !== "길드 과학 기부") await identify(signal, report);
            signal.throwIfAborted();
            const previous = readRecord(name);
            if (name === "VIP 상자" && !account) {
              report("VIP 상자 · 게임 내 수령 표시 확인");
              report(await run(def, signal, report, () => s.count++));
            } else if ((limited.has(name) || name === "고급 모집" || name === "장식 세트") && !account) throw Error("계정 미확인 · 실행 보류");
            else if (previous?.status === "pending") report("이전 실행 결과 미확인 · 중복 방지");
            else if (limited.has(name) && previous) report("오늘 처리 완료 · 중복 방지");
            else report(await run(def, signal, report, () => s.count++));
          } catch (e) {
            if (!signal.aborted) {
              s.failed = true;
              remember(name, e.message);
            }
            report(e.message);
          }
          if (signal.aborted) return;
          try {
            const closeName = { "한정 이벤트": "prefabActivityNew", "정기 이벤트": "prefabActivityNew", "패키지 상점": "prefabGiftShop", "금융센터": "prefabGiftShop", "VIP 상자": "VipMainPanel", "일일 보상": "prefabQuestPanel" }[name];
            if (name === "VIP 상자") await closeVip(signal);
            else if (closeName && nodes(env).some((n) => n.name === closeName)) {
              const active = () => nodes(env).some((n) => n.name === closeName);
              const frameName = closeName === "prefabActivityNew" ? "UIFrameScreenNoMask" : closeName;
              const frame = single(nodes(env).filter((n) => n.name === frameName && n.parent?.name === "PopLayer" && nodes(env, n).some((v) => v.name === closeName)));
              const close2 = frame && single(nodes(env, frame).filter((n) => n.name === "CLOSE" && n.parent === frame));
              const b = close2?.getComponent?.(env.cc.Button);
              if (b?.interactable !== false && b?.clickEvents?.some((e) => e.handler === "close") && b.clickEvents.every((e) => /^(close|closeBtnClick|closeBtnActiveClick)$/.test(e.handler))) {
                env.cc.Component.EventHandler.emitEvents(b.clickEvents, { target: close2, currentTarget: close2 });
                await new Promise((r) => setTimeout(r, 600));
                signal.throwIfAborted();
              }
              if (active()) {
                const nav = [env.TOPWAR_NAV, env.TOPWAR_CHARACTER_NAV].find((v) => typeof v?.closeSalePanelByName === "function");
                if (nav) await nav.closeSalePanelByName(closeName, { timeout: 2500 });
                signal.throwIfAborted();
              }
              if (active() && !inPlace.has(name)) {
                await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
                signal.throwIfAborted();
              }
              if (active()) throw Error(s.message + " · 창 닫기 미확인");
              signal.throwIfAborted();
            }
            if (!inPlace.has(name) && !closeName && !s.failed && !s.message.startsWith("입구 미확인") && env.TOPWAR_NAV.detect()?.state !== "WORLD" && !(await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 }))?.ok) throw Error("월드 복귀 실패");
          } catch (e) {
            if (!signal.aborted) {
              s.enabled = false;
              s.idle = true;
              s.failed = true;
              s.message = e.message;
              s.unconfirmed++;
              remember(name, e.message);
            }
            return;
          }
          if (signal.aborted) return;
          lastAccount = account;
          day = clock();
          next = s.count > start && limited.has(name) && readRecord(name)?.status === "done" ? Infinity : Date.now() + 3e5;
          s.idle = true;
          s.enabled = sequential;
        }
      };
    }
    const extras = definitions.map(make);
    const gather = tasks.find((t) => t.name === "채집");
    if (gather) {
      const previous = gather.needed;
      gather.needed = () => {
        if (previous?.() === false) return false;
        const ui = single(nodes(env).flatMap((n) => n._components || []).filter((c) => c.myMarchLabel && Array.isArray(c.cells) && env.cc.js.getClassName(c) === "NWorldMapUIMyMarchComponent"));
        const ratio = String(ui?.myMarchLabel?.string || "").replace(/<[^>]*>/g, "").match(/(\d+)\s*\/\s*(\d+)/);
        return !ratio || !Number(ratio[2]) || Number(ratio[2]) > Number(ratio[1]);
      };
    }
    let managed = false, due = 0;
    const adapter = {
      name: radar2.name,
      holdOnUnconfirmed: true,
      timeout: 6e5,
      needed: () => Date.now() >= due,
      on() {
        managed = true;
        radar2.on();
      },
      off(reason) {
        managed = false;
        due = Date.now() + 3e5;
        if (radar2.state().enabled) radar2.off(reason);
      },
      state() {
        const s = radar2.state();
        return { ...s, enabled: managed || s.enabled, idle: !s.enabled, count: managed ? s.count : 0, failed: managed && !s.enabled && !/수행할 임무 없음 · 레이더 종료$/.test(s.message), unconfirmed: managed && !s.enabled ? s.unconfirmed : 0 };
      }
    };
    tasks.splice(3, 0, adapter);
    tasks.splice(tasks.length - 2, 1, ...extras);
    for (const t of tasks) option(t.name, !extras.includes(t) || ["정기 이벤트", "한정 이벤트", "일일 보상", "패키지 상점", "VIP 상자"].includes(t.name));
    option("길드지원", true);
    return {
      identify,
      stop(reason) {
        for (const t of [...extras, rewards]) if (t.state().enabled) t.off(reason);
      },
      selected: (name) => options[name]?.checked,
      extras: [...extras, rewards],
      rows: [...extras, rewards].map((task, i) => [task.name, task.name, task, "daily" + i]),
      trace,
      errorControl
    };
  }

  // src/features/auto-service/world-queue.js
  function createWorldQueue(tasks, blocked, now = Date.now) {
    const slots = tasks.map(() => ({ on: false, due: 0, message: "" }));
    let active = -1, cursor = 0, started = 0;
    function release(reason, delay = 0) {
      if (active < 0) return;
      const i = active;
      active = -1;
      slots[i].message = reason;
      slots[i].due = now() + delay;
      if (tasks[i].state().enabled) tasks[i].off(reason);
      cursor = (i + 1) % tasks.length;
    }
    function tick() {
      if (active >= 0) {
        const s = tasks[active].state();
        const multi = slots.filter((x) => x.on).length > 1;
        if (!s.enabled) release(s.message || "재확인 대기", 1e4);
        else if (s.idle && !s.waiting && (multi || active === 2)) release(s.message || "점검 완료", active === 2 ? 6e4 : 5e3);
        else if ((multi || active === 2) && now() - started >= 12e4 && (!s.waiting || active === 2)) release("점검 시간 초과", 15e3);
        else return;
      }
      if (!slots.some((x) => x.on) || blocked()) return;
      for (let n = 0; n < slots.length; n++) {
        const i = (cursor + n) % slots.length;
        if (!slots[i].on || slots[i].due > now()) continue;
        active = i;
        started = now();
        try {
          tasks[i].on({ sequential: slots.filter((x) => x.on).length > 1 });
        } catch (e) {
          release("시작 실패 · " + e.message, 1e4);
        }
        return;
      }
    }
    function stop(reason) {
      slots.forEach((x) => {
        if (x.on) x.message = reason;
        x.on = false;
      });
      release(reason);
      cursor = 0;
    }
    const controls = slots.map((slot, i) => ({
      on() {
        if (slot.on) return;
        slot.on = true;
        slot.due = 0;
        slot.message = "화면 대기";
        tick();
      },
      off(reason = "직접 중지") {
        slot.on = false;
        slot.message = reason;
        if (active === i) release(reason);
        tick();
      },
      state() {
        const s = tasks[i].state();
        return {
          ...s,
          enabled: slot.on,
          idle: active !== i || s.idle,
          message: active === i ? s.message : slot.on ? "대기 · " + slot.message : slot.message || "꺼짐"
        };
      }
    }));
    return { controls, tick, stop, pauseIdle() {
      if (active >= 0 && tasks[active].state().idle && !tasks[active].state().waiting) release("행군 복귀 중");
    }, enabled: () => slots.some((x) => x.on) };
  }
  function createAutomationLog() {
    const lines2 = [], last = /* @__PURE__ */ new Map();
    return {
      add(name, value) {
        if (!value || last.get(name) === value) return;
        if (!last.has(name) && /^OFF(?: · (?:대기|꺼짐|중지))?$/.test(value)) {
          last.set(name, value);
          return;
        }
        last.set(name, value);
        lines2.push((/* @__PURE__ */ new Date()).toTimeString().slice(0, 8) + "  " + name + " · " + value);
        if (lines2.length > 150) lines2.shift();
      },
      text: () => lines2.join("\n")
    };
  }

  // src/features/auto-service/recall-all.js
  function createRecallAll(env, nodes, blocked) {
    let run = null, message = "", total = 0, returned = 0, sent = 0;
    const now = () => env.Date.now();
    function finish(reason) {
      if (!run) return;
      env.clearInterval(run.timer);
      run = null;
      message = reason;
    }
    const isEvent = (x) => x?.isEventMarch === true || x?.isActivityMarch === true || /(?:event|activity|special)march|march(?:event|activity)/i.test([x?.node?.name, env.cc?.js?.getClassName?.(x)].join(" "));
    let detail = "";
    function read() {
      const panels = nodes(env).flatMap((n) => n._components || []).filter((c) => c?.myMarchLabel && Array.isArray(c.cells) && env.cc?.js?.getClassName?.(c) === "NWorldMapUIMyMarchComponent");
      detail = "일반 행군 목록 " + panels.length + "개";
      if (panels.length !== 1) return null;
      const ui = panels[0];
      const ratio = String(ui.myMarchLabel.string || "").replace(/<[^>]*>/g, "").match(/(\d+)\s*\/\s*(\d+)/);
      if (!ratio || !+ratio[2] || +ratio[1] > +ratio[2]) return null;
      const used = +ratio[1], rows = /* @__PURE__ */ new Map();
      if (!used) return rows;
      for (const cell of ui.cells) {
        if (!cell?.node || cell.node.active === false || !cell._marchId || String(cell._marchId) === "0" || isEvent(cell)) continue;
        let info;
        try {
          info = cell.getMarchInfo?.(cell._marchId);
        } catch {
        }
        if (info && (info.isEventMarch === true || info.isActivityMarch === true)) continue;
        rows.set(String(cell._marchId), cell);
      }
      detail = "일반 행군 " + rows.size + "/" + used + "개 확인";
      if (rows.size !== used) {
        const visible6 = new Map([...rows].filter(([, c]) => c.node.activeInHierarchy === true));
        if (visible6.size === used && rows.size > used && [...rows.values()].some((c) => c.node.activeInHierarchy === false)) return visible6;
        return null;
      }
      return rows;
    }
    function tick(r) {
      if (r !== run) return;
      try {
        if (blocked()) return finish("다른 작업 감지 · 복귀 중지");
        if (now() >= r.end) return finish(r.ids ? "귀환 확인 시간 초과" : "일반 행군 확인 실패 · " + detail);
        if (r.moving) return;
        const scene = env.TOPWAR_NAV?.detect?.()?.state;
        if (scene && scene !== "WORLD") {
          message = "월드 화면 대기";
          return;
        }
        const rows = read();
        if (!rows) {
          message = detail + " · 갱신 대기";
          return;
        }
        const key = JSON.stringify([...rows.keys()].sort());
        if (key !== r.key) {
          r.key = key;
          return;
        }
        if (!r.ids) {
          r.ids = [...rows.keys()];
          total = rows.size;
          if (!total) return finish("복귀할 일반 행군 없음");
          r.end = now() + 3e5;
        }
        returned = r.ids.filter((id) => !rows.has(id)).length;
        if (returned === total) return finish("일반 행군 귀환 완료");
        message = "귀환 확인 중";
        for (const id of r.ids) {
          const cell = rows.get(id);
          if (!cell || r.handled.has(id)) continue;
          let info;
          try {
            info = cell.getMarchInfo?.(cell._marchId);
          } catch {
            continue;
          }
          if (!info || info.isEventMarch === true || info.isActivityMarch === true || isEvent(cell) || String(cell._marchId) !== id) continue;
          const sec = now() / 1e3;
          if (info.returnStartTime > 0 && info.returnStartTime <= sec && info.returnArriveTime > sec || /귀환|복귀|return/i.test(String(info.status || info.state || ""))) {
            r.handled.add(id);
            continue;
          }
          if (typeof cell.sendRecallMarchToServer !== "function") continue;
          r.handled.add(id);
          try {
            const result = cell.sendRecallMarchToServer();
            if (result !== false) sent++;
            else r.failed++;
            result?.catch?.(() => {
              r.failed++;
            });
          } catch {
            r.failed++;
          }
          break;
        }
        if (r.failed) message = "요청 오류 " + r.failed + "건 · 귀환 확인 중";
        else if (r.ids.some((id) => rows.has(id) && !r.handled.has(id))) message = "복귀 요청 진행 중";
      } catch (error) {
        finish("복귀 확인 실패 · " + error.message);
      }
    }
    async function start() {
      if (run) return;
      total = returned = sent = 0;
      if (blocked()) {
        message = "다른 자동화를 먼저 중지하세요";
        return;
      }
      const r = run = { handled: /* @__PURE__ */ new Set(), failed: 0, end: now() + 2e4, moving: true };
      message = "일반 행군 확인 중";
      r.timer = env.setInterval(() => tick(r), 600);
      try {
        const nav = env.TOPWAR_NAV;
        if (nav?.detect?.()?.state !== "WORLD" && nav?.goto) {
          const result = await nav.goto("WORLD", { timeout: 15e3 });
          if (run !== r) return;
          if (!result?.ok) return finish("월드 이동 실패");
        }
        r.moving = false;
        tick(r);
      } catch (error) {
        if (run === r) finish("월드 이동 실패 · " + error.message);
      }
    }
    return {
      start,
      stop: () => finish("중지 · 이미 요청한 복귀는 유지"),
      state: () => ({ running: !!run, total, sent, returned, message: message + (total ? " · 요청 " + sent + " · 귀환 " + returned + "/" + total + " · 미확인 " + (total - returned) : "") })
    };
  }

  // src/features/auto-service/radar.js
  var radar = /radar|레이더|雷达|雷達|レーダー/i;
  var risky = /instant|quickfinish|autoFinish|energy|stamina|currency|price|pay|consume|advert|watchad|buy|purchase|shop|paid|gem|diamond|spend|refresh|reset|speedup|attack|march|dispatch|battle|fight|cost|vip|광고|다이아|보석|구매|즉시|가속|소모|출정|출격|공격|체력|갱신|유료/i;
  var compact = (s) => String(s || "").replace(/<[^>]+>|\s/g, "");
  var parts = (n) => n?._components || [];
  function identity(env, n) {
    return [n.name, ...parts(n).map((c) => env.cc.js?.getClassName?.(c))].filter(Boolean).join(" ");
  }
  function visibleButton(env, n) {
    const b = n.getComponent?.(env.cc.Button);
    if (!b || b.enabled === false || b.enabledInHierarchy === false || b.interactable === false) return null;
    const events = b.clickEvents?.filter((e) => e.handler !== "playSound");
    if (events?.length !== 1 || !events[0].handler) return null;
    const handler = events[0].handler;
    const children = sceneNodes(env, n);
    const labels4 = children.flatMap(parts).map((c) => compact(c.string)).filter(Boolean);
    const icons = children.flatMap(parts).map((c) => c.spriteFrame?.name).filter(Boolean);
    const key = [n.name, handler, ...labels4, ...icons].join(" ");
    const info = n.name + "/" + handler + " " + labels4.join(" ").slice(0, 50);
    return { n, b, handler, labels: labels4, key, info };
  }
  var words = (n) => parts(n).map((c) => compact(c.string)).filter(Boolean);
  var unique = (list) => list.length === 1 ? list[0] : null;
  function parentOf(node, test) {
    const seen = /* @__PURE__ */ new Set();
    for (let n = node; n && !seen.has(n); n = n.parent) {
      seen.add(n);
      if (test(n)) return n;
    }
  }
  function radarEntrances(env, nodes, buttons) {
    const exact = buttons.filter((x) => x.n.name === "btnradar" && x.handler === "onClick" && x.n.opacity !== 0);
    if (exact.length) return { entries: exact.map((x) => ({ ...x, kind: "입장" })), hints: exact.map((x) => x.info) };
    const byNode = new Map(buttons.map((x) => [x.n, x]));
    const found = /* @__PURE__ */ new Map(), hints = [];
    const marker = /radar|leida|레이더|雷达|雷達|レーダー/i;
    const excluded2 = /radarCell|NRadarUIMyMarchCellComponent|WorldRadarNode|radar_ring_task|icon_radar_march|bg_radar_worldmap|upgrade|levelup|close|help|reward|claim|detail|guild|alliance|infoClick|skill|shop|unlock|buildingitem/i;
    for (const n of nodes) {
      const components3 = parts(n);
      const raw = n.getComponent?.(env.cc.Button);
      const tokens = [
        identity(env, n),
        ...words(n),
        ...(raw?.clickEvents || []).flatMap((e) => [e.handler, e.component]),
        ...components3.flatMap((c) => [c.spriteFrame?.name || c.spriteFrame?._name, c._data?.icon, c.icon?.spriteFrame?.name])
      ].filter(Boolean).join(" ");
      if (!marker.test(tokens)) continue;
      hints.push(tokens.slice(0, 120));
      if (excluded2.test(tokens) || risky.test(tokens)) continue;
      let target = n;
      for (let depth = 0; target && depth < 4; depth++, target = target.parent) {
        const b = target.getComponent?.(env.cc.Button);
        const activity2 = parts(target).find((c) => typeof c.onBtnClick === "function" && (c._data?.icon || env.cc.js?.getClassName?.(c) === "NWorldUIActBtn"));
        const touch = target.hasEventListener?.("touchend") || target._touchListener;
        if (!b && !activity2 && !touch) continue;
        const x = byNode.get(target);
        const key = [tokens, target.name, ...(b?.clickEvents || []).map((e) => e.handler), activity2?._data?.icon].join(" ");
        if (excluded2.test(key) || risky.test(key) || target.opacity === 0 || b?.interactable === false || b?.enabled === false || b?.enabledInHierarchy === false) break;
        const entry = { n: target, kind: "입장", info: key.slice(0, 120) };
        if (x && /click|open|show|enter|radar|leida|jump|touch/i.test(x.handler)) {
          found.set(target, { ...x, ...entry });
        } else if (activity2 && !b?.clickEvents?.length) {
          found.set(target, { ...entry, activate: () => activity2.onBtnClick() });
        } else if (!b?.clickEvents?.length && (touch || b) && env.TOPWAR?.clickCanvasRatio) {
          found.set(target, { ...entry, activate: () => tapRadar(env, target) });
        }
        break;
      }
    }
    return { entries: [...found.values()], hints };
  }
  function tapRadar(env, n) {
    const box = n.getBoundingBoxToWorld?.(), size = env.cc.view?.getVisibleSize?.();
    const origin = env.cc.view?.getVisibleOrigin?.() || { x: 0, y: 0 };
    if (!n.activeInHierarchy || !box || !size || !(box.width > 0 && box.height > 0) || box.width > size.width * 0.35 || box.height > size.height * 0.35) throw Error("레이더 아이콘 범위 미확인");
    const x = (box.x + box.width / 2 - origin.x) / size.width, y = 1 - (box.y + box.height / 2 - origin.y) / size.height;
    if (!(x > 0 && x < 1 && y > 0 && y < 1)) throw Error("레이더 아이콘 화면 밖");
    const canvas = env.document?.querySelector?.("canvas"), rect = canvas?.getBoundingClientRect?.();
    const top = rect && env.document.elementFromPoint?.(rect.left + rect.width * x, rect.top + rect.height * y);
    if (top && top !== canvas) throw Error("레이더 아이콘이 다른 창에 가려짐");
    if (!env.TOPWAR.clickCanvasRatio(x, y)) throw Error("레이더 아이콘 클릭 미확인");
  }
  function radarScreenNodes(env) {
    const nodes = sceneNodes(env);
    const bosses = nodes.filter((n) => /PrefabBossRadar|WorldRadarEnemyNode|NRadarUIMyMarchCellComponent|WorldRadarNode|^radarCell\b/i.test(identity(env, n)));
    if (!bosses.length) return nodes;
    const excluded2 = new Set(bosses.flatMap((n) => sceneNodes(env, n)));
    return nodes.filter((n) => !excluded2.has(n));
  }
  async function waitRadarContents(view, read, wait2, state) {
    let last = "";
    for (let i = 0; i <= 40; i++) {
      if (view.reward || view.energy || view.energyPrompt || view.supporting) return view;
      if (view.root) {
        const key = [
          view.seconds !== null,
          view.empty,
          view.items.map((x) => x.id).join(","),
          view.actions.map((x) => x.kind).join(",")
        ].join("/");
        if ((view.items.length || view.actions.length || view.seconds !== null || view.empty) && last === key) return view;
        last = key;
      } else last = "";
      if (i === 40) break;
      state.message = "레이더 임무 목록 불러오는 중";
      await wait2(250);
      view = read();
    }
    return view;
  }
  function radarMissionInfo(env, root, buttons, labels4) {
    const clock = labels4.join("").match(/(?:신규임무|5성임무시작까지)[:：]?(\d{1,3}):([0-5]\d):([0-5]\d)/);
    const seconds2 = clock ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3] : null;
    const items = [];
    if (root) for (const x of buttons) {
      if (x.handler !== "itemClick" || !/^\d+$/.test(x.n.name)) continue;
      const hints = /* @__PURE__ */ new Set();
      let dot = false;
      for (const n of sceneNodes(env, x.n)) {
        const tint = n.color;
        if (n === x.n && tint && tint.r >= 235 && tint.g >= 175 && tint.b <= 60) hints.add("color=yellow");
        for (const c of parts(n)) {
          const sprite = c.spriteFrame?.name || c.spriteFrame?._name;
          if (sprite) hints.add(sprite);
          if (sprite === "img_hongdian_firstChargeBenefitPanelNew" && c.enabled !== false && c.enabledInHierarchy !== false && n.active !== false && n.opacity !== 0 && !parentOf(n, (p) => p !== x.n && p.name === "RadarPlayerItem")) dot = true;
          for (const d of [c, c._data, c.data, c._cfg, c.cfg, c._config]) {
            if (!d) continue;
            for (const k of ["quality", "color", "rarity", "grade", "taskType", "missionType", "state"]) {
              const v = d[k];
              if (typeof v === "number" || typeof v === "string") hints.add(k + "=" + String(v).slice(0, 32));
            }
          }
        }
      }
      const evidence = [...hints].join(" ");
      const red = !!(x.n.color?.r >= 220 && x.n.color.g < 105 && x.n.color.b < 105) || [...hints].some((h) => /^(?:(?:color|quality|rarity)=|radar_)(?:red|#?ff0000)$/i.test(h));
      const ring = unique([...hints].filter((h) => /^radar_ring_task_[123]_old$/.test(h)));
      const yellow = /yellow|노란|노랑|黄色|黃色|(?:color|quality|rarity)=#?ff(?:d700|ff00)\b/i.test(evidence) && !/purple|blue|green|red[_-]?dot|회색|보라/i.test(evidence);
      const candidate2 = hints.has("radarevent_monster_old") || [...hints].some((h) => /^radar_ring_task_\d+_old$/.test(h)) || /radar.*(?:rescue|save|stronghold|fort)/i.test(evidence);
      const completed = hints.has("state=4") && ![...hints].some((v) => v.startsWith("state=") && v !== "state=4");
      items.push({ ...x, dot, completed, claimable: dot && completed, red, ring, candidate: candidate2, yellow: !red && (yellow || !!ring), id: x.n.name, summary: x.n.name + " dot=" + (dot ? 1 : 0) + " " + (yellow ? "노란색 " : "") + evidence.slice(0, 155) });
    }
    return { seconds: seconds2, items, clockName: clock?.[0].startsWith("5성") ? "5성 임무 시작" : "신규 임무" };
  }
  function radarStoryAction(env, dialog) {
    if (!dialog || !/^RadarTaskPrefab(?:New)?\d*$/.test(dialog.name)) return null;
    const list = sceneNodes(env, dialog), labels4 = list.flatMap(words);
    const title2 = unique(["구조임무", "암흑군단잔재", "암흑군단보루"].filter((t) => labels4.includes(t)));
    if (!title2 || labels4.some((t) => /^(잠김|미개방|해금필요|구조중|출정중)$/.test(t))) return null;
    const actions = list.map((n) => visibleButton(env, n)).filter((x) => x && (x.handler === "taskClick" || /^(구조|보상수령|수령|완료)$/.test(x.labels.join("")) && /rescue|save|complete|claim|reward/i.test(x.handler)) && !/buy|purchase|pay|advert|speedup|gem|diamond|구매|광고|즉시|가속/i.test(x.key));
    const action = unique(actions.filter((x) => /^(이동|완료|수령|임무완료|보상수령)$/.test(x.labels.join("")) || title2 === "구조임무" && x.labels.join("") === "구조"));
    return action && { ...action, title: title2, running: labels4.includes("진행중") && !/완료|수령/.test(action.labels.join("")) };
  }
  function remnantAttack(env, all, before, state) {
    const owners = all.filter((n) => n.name === "NWorldMapEnemy" || parts(n).some((c) => env.cc.js?.getClassName?.(c) === "NWorldMapEnemy"));
    const owner = unique(owners);
    if (!owner) return null;
    const scope = sceneNodes(env, owner);
    if (scope.flatMap(words).some((t) => /암흑군단보루|구조임무|암흑오딘/.test(t))) return null;
    const matches = scope.filter((n) => !before.has(owner) || !before.has(n)).map((n) => visibleButton(env, n)).filter((x) => {
      if (!x || /rally|assembly|assemble|alliance|purchase|buy|집결|集结/i.test(x.key)) return false;
      const event = x.b.clickEvents.find((e) => e.handler === x.handler);
      const arg = String(event?.customEventData ?? "");
      if (arg !== "" && arg !== "0") return false;
      const normal = x.handler === "onAttackNormalMonster" && x.n.name === "attackBtn";
      if (!normal && x.handler !== "onBtnClickAtack") return false;
      const label = x.labels.join("");
      if (/\d/.test(label) && !/^(?:\D*[-−]?10\D*)$/.test(label)) return false;
      return normal || arg === "0" || /^(?:-?10)?(?:일반)?공격(?:-?10)?$/.test(label);
    });
    state.diagnostic = "잔재 일반 공격 후보 " + matches.length + "개\n" + radarStorySnapshot(env, "암흑군단잔재", owner);
    const target = unique(matches);
    return target && { ...target, owner };
  }
  function slowestRadarGather(marches, now) {
    if (!marches || marches.ids.size !== marches.max || !marches.max) return null;
    let best = null;
    for (const [id, m] of marches.ids) {
      const cell = marches.cells.get(id);
      if (!m || !cell || String(cell._marchId) !== id) return null;
      if ([cell, m].some((v) => v.isEventMarch || v.isActivityMarch || v.isSpecialMarch) || +m.autoHunt === 1) continue;
      if (+m.marchType !== 26 || +m.marchState !== 5 || !(m.gatherStartTime > 0 && m.gatherStartTime <= now && m.returnStartTime > now)) continue;
      const speed = Number(m.gatherSpeed);
      if (!Number.isFinite(speed) || speed <= 0) return null;
      if (!best || speed < best.speed) best = { id, cell, speed };
    }
    return best;
  }
  function radarMarchList(env) {
    const ui = unique(sceneNodes(env).flatMap(parts).filter((c) => c?.myMarchLabel && Array.isArray(c.cells) && env.cc.js?.getClassName?.(c) === "NWorldMapUIMyMarchComponent"));
    const m = String(ui?.myMarchLabel?.string || "").replace(/<[^>]*>/g, "").match(/(\d+)\s*\/\s*(\d+)/);
    if (!m || !+m[2]) return null;
    const ids = /* @__PURE__ */ new Map(), cells = /* @__PURE__ */ new Map();
    for (const c of ui.cells) {
      if (!c?.node?.activeInHierarchy || !c._marchId) continue;
      let info;
      try {
        info = c.getMarchInfo?.(c._marchId);
      } catch {
      }
      if (String(c._marchId) === "0" || /event|activity|special|radarCell/i.test(c.node.name + " " + env.cc.js?.getClassName?.(c))) continue;
      cells.set(String(c._marchId), c);
      ids.set(String(c._marchId), info);
    }
    return ids.size === +m[1] ? { ids, cells, max: +m[2] } : null;
  }
  function radarStorySnapshot(env, title2, focus) {
    const nodes = focus ? sceneNodes(env, focus) : sceneNodes(env);
    const buttons = nodes.map((n) => visibleButton(env, n)).filter(Boolean).map((x) => {
      const data = x.b.clickEvents.find((e) => e.handler === x.handler)?.customEventData;
      return x.info + (data != null ? " [" + data + "]" : "");
    });
    const names = nodes.filter((n) => /Enemy|BattleEmPanel|RadarTaskPrefab|Rescue|Stronghold|QuickArmy/i.test(n.name)).map((n) => identity(env, n));
    return [title2 + " · 임무 진단", .../* @__PURE__ */ new Set([
      ...buttons.filter((t) => /attack|atack|fight|quick|march|rescue|공격|구조|집결|출정|출전/i.test(t)),
      ...names,
      ...buttons,
      ...nodes.flatMap(words)
    ])].join("\n").slice(0, 1700);
  }
  function isFortAttack(x) {
    if (x?.n.name !== "attackBtn" || x.handler !== "onAttackNormalMonster") return false;
    const event = x.b.clickEvents.find((e) => e.handler === x.handler);
    return String(event?.customEventData) === "0" && /^(?:-10공격|공격-10|공격)$/.test(x.labels.join(""));
  }
  function findRadarFortAttack(env, all, before, state) {
    const forts = all.filter((n) => n.name === "NWorldMapAssemblyEnemyComponent" || parts(n).some((c) => env.cc.js?.getClassName?.(c) === "NWorldMapAssemblyEnemyComponent"));
    const matches = [];
    let titled = 0;
    for (const owner of forts) {
      const scope = sceneNodes(env, owner);
      if (!scope.flatMap(words).join("").includes("암흑군단보루")) continue;
      titled++;
      for (const n of scope) {
        if (n.name !== "attackBtn" || before.has(n) && before.has(owner)) continue;
        const button2 = visibleButton(env, n);
        if (isFortAttack(button2)) matches.push({ ...button2, owner });
      }
    }
    const hit = unique(matches);
    const reason = "보루 창 " + forts.length + "개 · 제목 일치 " + titled + "개 · 일반 공격 " + matches.length + "개";
    state.diagnostic = reason + "\n" + radarStorySnapshot(env, "암흑군단보루", hit?.owner || unique(forts));
    return hit;
  }
  async function runRadarStory(env, dialog, action, wait2, press2, state, dismiss, story) {
    const title2 = action.title, rescue = title2 === "구조임무", label = action.labels.join("");
    const nodes = () => sceneNodes(env);
    const snapshot = (focus) => {
      state.diagnostic = radarStorySnapshot(env, title2, focus);
    };
    const findDeployment = () => unique(nodes().flatMap(parts).filter((c) => c?.node && (env.cc.js?.getClassName?.(c) === "BattleEmPanel" || c.node.name === "BattleEmPanel") && typeof c.getBattleParams === "function"));
    let expectedPanel = null;
    const check = (opening = false) => {
      const all = nodes();
      const battles = all.filter((n) => n.name === "BattlePanel");
      if (battles.length > 1 || battles.length === 1 && !opening && (expectedPanel?.node !== battles[0] || findDeployment() !== expectedPanel))
        throw Error(title2 + " · 다른 전투 창 감지");
      if (all.some((n) => /^(BuyEnergyPanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name) || n.getComponent?.("BuyEnergyPanel")?.ItemList)) throw Error(title2 + " · 추가 확인 창 감지");
    };
    async function paid(button2, valid = () => true) {
      for (; ; ) {
        check();
        if (!nodes().includes(button2.n) || !valid() || visibleButton(env, button2.n)?.handler !== button2.handler) throw Error(title2 + " · 실행 대상 변경");
        press2(button2);
        let p;
        for (let i = 0; i < 10; i++) {
          await wait2(150);
          p = inspectRadar(env).energy;
          if (p) break;
          if (!nodes().includes(button2.n) && i >= 3) return;
        }
        if (!p) return;
        await recover(p, press2.guard, wait2, state, 10);
        for (let i = 0; i < 20 && inspectRadar(env).energy; i++) await wait2(150);
        const live = visibleButton(env, button2.n);
        if (!live || live.handler !== button2.handler || live.key !== button2.key || !nodes().includes(button2.n))
          throw Error(title2 + " · 보충 후 대상 재확인 필요");
        button2 = live;
      }
    }
    async function poll(read, n, ms, reason) {
      for (let i = 0; i < n; i++) {
        await wait2(ms);
        check(read === findDeployment);
        const v = read();
        if (v) return v;
      }
      throw Error(title2 + " · " + reason);
    }
    async function reopen() {
      state.message = title2 + " · 레이더 복귀 중";
      let pressed = false;
      for (let i = 0; i < 40; i++) {
        await wait2(300);
        const v = inspectRadar(env);
        if (v.reward) {
          await dismiss(v);
          continue;
        }
        if (v.root && !v.blocked && !/^RadarTaskPrefab/.test(v.root.name)) return;
        if (v.blocked || v.energy || v.energyPrompt || pressed) continue;
        const entry = unique(v.actions.filter((x) => x.kind === "입장"));
        if (entry && env.TOPWAR_NAV?.detect?.()?.state === "WORLD") {
          pressed = true;
          press2(entry);
        }
      }
      snapshot();
      throw Error(title2 + " · 레이더 복귀 미확인");
    }
    if (/완료|수령/.test(label)) {
      state.message = title2 + " · 완료 보상 확인";
      press2(action);
      await poll(() => !nodes().includes(dialog) || inspectRadar(env).reward, 25, 250, "보상 미확인");
      await reopen();
      state.count++;
      return;
    }
    if (story.has(title2)) throw Error(title2 + " · 완료 상태 미확인 · 중복 실행 방지");
    const before = new Set(nodes());
    state.message = title2 + " · " + label;
    press2(action);
    let command;
    if (label === "이동") {
      command = await poll(() => {
        const all = nodes();
        if (all.includes(dialog)) return;
        if (title2 === "암흑군단보루") return findRadarFortAttack(env, all, before, state);
        if (title2 === "암흑군단잔재") return remnantAttack(env, all, before, state);
        if (rescue) {
          const panels = all.filter((n) => n.name === "prefabWorldUIRadarEnemy" || parts(n).some((c) => env.cc.js?.getClassName?.(c) === "prefabWorldUIRadarEnemy"));
          if (panels.length) {
            const panel2 = unique(panels);
            snapshot(panel2);
            if (!panel2) return;
            const scope2 = sceneNodes(env, panel2);
            if (!scope2.flatMap(words).includes("구조임무")) return;
            const matches = scope2.filter((n) => n.name === "Btn" && (!before.has(n) || !before.has(panel2))).map((n) => visibleButton(env, n)).filter((x) => {
              if (x?.handler !== "attackClick") return false;
              const event = x.b.clickEvents.find((e) => e.handler === x.handler);
              return String(event?.customEventData) === "0" && /^(10구조하기|구조하기10)$/.test(x.labels.join(""));
            });
            state.diagnostic = "구조하기 버튼 " + matches.length + "개\n" + state.diagnostic;
            return unique(matches);
          }
        }
        const added = all.filter((n) => !before.has(n));
        const owners = added.filter((n) => /^(NWorldMapEnemy|NWorldMapAssemblyEnemyComponent|NWorldMap.*(?:Fort|Rescue|Stronghold))/.test(n.name) || parts(n).some((c) => c.ownerDialogFrame || ["NWorldMapEnemy", "NWorldMapAssemblyEnemyComponent"].includes(env.cc.js?.getClassName?.(c))));
        const owner = unique(owners);
        const scope = owner ? sceneNodes(env, owner) : added;
        snapshot(owner);
        if (!owner || !(/Enemy|Rescue|Fort|Stronghold/i.test(identity(env, owner)) || scope.flatMap(words).includes(title2))) return;
        const names = scope.flatMap(words).join(" ");
        if (/암흑군단(?:잔재|보루)|구조임무/.test(names) && !names.includes(title2)) return;
        const candidates = scope.map((n) => visibleButton(env, n)).filter((x) => {
          if (!x || /rally|assemble|gatherarmy|alliance|buy|pay|purchase|集结|집결|구매|광고|보석|다이아/i.test(x.key)) return false;
          const text2 = x.labels.join(""), e = x.b.clickEvents.find((e2) => e2.handler === x.handler);
          if (rescue) return text2 === "구조" && /rescue|save|help|taskClick|assist/i.test(x.handler);
          if (x.handler === "onBtnClickAtack") return String(e?.customEventData) === "0" ? !text2 || text2.includes("공격") : !e?.customEventData && /^(공격|일반공격)$/.test(text2);
          return /^(공격|일반공격)$/.test(text2) && /attack|atack/i.test(x.handler) && !Number(e?.customEventData);
        });
        return unique(candidates);
      }, 32, 250, rescue ? "구조 버튼 미확인" : "일반 공격 버튼 미확인");
    }
    if (rescue) {
      story.add(title2);
      state.message = "구조임무 · 이벤트 대열 상태 확인";
      if (command) await paid(command);
      await poll(() => {
        const v = inspectRadar(env);
        return v.reward || !nodes().includes(dialog) && (!command || !nodes().includes(command.n));
      }, 32, 250, "구조 요청 결과 미확인");
      await reopen();
      state.message = "구조임무 · 이벤트 임무 갱신 확인";
      return;
    }
    if (!command) throw Error("공격 대상 미확인");
    let initial = await poll(() => radarMarchList(env), 12, 250, "일반 행군 수 미확인");
    let recallStatus = "귀환 대기";
    if (initial.ids.size === initial.max && !story.has("radarGatherRecall")) {
      const candidate2 = slowestRadarGather(initial, Date.now() / 1e3);
      recallStatus = "채집 속도 비교 대상 없음 · 자연 귀환 대기";
      if (candidate2) {
        await wait2(350);
        check();
        initial = await poll(() => radarMarchList(env), 8, 250, "복귀 전 행군 재확인 실패");
        const live = slowestRadarGather(initial, Date.now() / 1e3);
        if (live && live.id === candidate2.id && live.cell === candidate2.cell && typeof live.cell.sendRecallMarchToServer === "function") {
          const all = nodes();
          if (!all.includes(command.n) || findDeployment() || visibleButton(env, command.n)?.key !== command.key) throw Error("복귀 전 공격 대상 변경");
          story.add("radarGatherRecall");
          recallStatus = "채집 속도 " + live.speed + " · 대열 " + live.id + " 복귀 요청";
          state.message = recallStatus;
          state.diagnostic = recallStatus + "\n" + state.diagnostic;
          const sent = await live.cell.sendRecallMarchToServer();
          await wait2(200);
          if (sent === false) throw Error("채집 대열 복귀 요청 실패");
          recallStatus += " · 빈자리 확인 중";
        }
      }
    }
    for (let attempt = 0; initial.ids.size >= initial.max; attempt++) {
      const status = title2 + " · 일반 행군 " + initial.ids.size + "/" + initial.max;
      if (attempt >= 90) throw Error(status + " · 3분 내 빈 대열 없음 · 공격 보류");
      state.message = status + " · " + recallStatus;
      await wait2(2e3);
      check();
      if (!nodes().includes(command.n)) throw Error(title2 + " · 귀환 대기 중 대상 변경");
      initial = await poll(() => radarMarchList(env), 12, 250, "귀환 후 일반 행군 수 미확인");
    }
    if (title2 === "암흑군단잔재") {
      const live = remnantAttack(env, nodes(), before, state);
      if (!live || live.owner !== command.owner || live.n !== command.n || live.handler !== command.handler || live.key !== command.key)
        throw Error("잔재 공격 대상 변경 · 중지");
      command = live;
    }
    if (!nodes().includes(command.n) || findDeployment()) throw Error("공격 대상 변경");
    if (title2 === "암흑군단보루") {
      const live = findRadarFortAttack(env, nodes(), before, state);
      if (live?.n !== command.n || live.owner !== command.owner) throw Error("보루 공격 버튼 변경 · 중지");
      command = live;
    }
    state.message = title2 + " · 일반 공격";
    await paid(command);
    state.message = title2 + " · 출전 편성창 확인 중";
    const panel = await poll(findDeployment, 40, 250, "출전 편성창 미확인");
    expectedPanel = panel;
    await wait2(550);
    check();
    if (findDeployment() !== panel) throw Error("출전 편성창 변경");
    snapshot(panel.node);
    const choice = state.troop, directQuick = choice === "quick", index = directQuick ? null : choice - 1;
    const preset = directQuick ? null : unique((panel.presetMarchBtnList || []).filter((n) => n?.name === String(index)));
    if (!directQuick && !preset) throw Error(choice + "번 부대 버튼 미확인");
    if (preset) state.diagnostic = (choice + "번 · " + sceneNodes(env, preset).map((n) => n.name + " " + words(n).join(" ")).join(" / ").slice(0, 350) + "\n" + state.diagnostic).slice(0, 1750);
    const inUse = () => sceneNodes(env, preset).some((n) => /^(inUse|using|used|marching|isMarch|inMarch|deployed)(Node|Icon|Tip|Flag)?$/i.test(n.name) || parts(n).some((c) => c.isMarching === true || c.inUse === true) || words(n).some((w) => /사용중|출정중|출전중|행군중|파견중|inuse|marching/i.test(w)));
    const occupied = () => directQuick || inUse() || [...initial.ids.values()].some((m) => m?._PresetMarchNum != null && m._PresetMarchNum !== "" && Number(m._PresetMarchNum) === index);
    const ready = () => panel.getBattleParams?.()?.armyListNew?.some((u) => Number(u.armyNum) > 0);
    const verify = () => {
      check();
      if (findDeployment() !== panel) throw Error("출전 편성창 변경");
    };
    verify();
    if (!occupied() && String(panel._PresetMarchNum) !== String(index)) {
      const target = preset.getChildByName?.("normal");
      if (!target?.activeInHierarchy || typeof panel.onPresetMarchBtnClick !== "function") throw Error(choice + "번 부대 상태 미확인");
      state.message = title2 + " · " + choice + "번 부대 선택";
      panel.onPresetMarchBtnClick({ target });
      await wait2(1100);
      verify();
    }
    const quick = occupied();
    if (!quick && String(panel._PresetMarchNum) !== String(index)) throw Error(choice + "번 부대 선택 미확인");
    const baseline = radarMarchList(env) || initial;
    if (baseline.ids.size >= baseline.max) throw Error("출전 대열 부족");
    const fresh = () => {
      const current = radarMarchList(env);
      if (!current) return null;
      const added = [...current.ids.keys()].filter((id2) => !baseline.ids.has(id2));
      if (added.length > 1) throw Error("신규 대열 여러 개 · 출전 확인 불가");
      return added[0];
    };
    story.add(title2);
    let id;
    if (quick) {
      state.message = title2 + (directQuick ? " · 빠른 출전" : " · " + choice + "번 사용 중 · 빠른 출전");
      const btn = unique(sceneNodes(env, panel.node).map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "quickArmyNode" && x.handler === "onClick"));
      if (!btn) throw Error("빠른 출전 버튼 미확인");
      await paid(btn, () => {
        verify();
        return !fresh() && occupied();
      });
      await wait2(1100);
      id = fresh();
    }
    if (!id && findDeployment() === panel) {
      verify();
      const fight = panel.fightNode?.activeInHierarchy && visibleButton(env, panel.fightNode);
      if (!ready() || !quick && (String(panel._PresetMarchNum) !== String(index) || occupied()) || fight?.handler !== "StartFight") throw Error("편성 또는 출전 버튼 미확인");
      id = fresh();
      if (!id) await paid(fight, () => {
        verify();
        return !fresh() && ready();
      });
    }
    state.message = title2 + " · 출전 대열 확인";
    id ||= await poll(fresh, 80, 250, "출전 미확인 · 재출전 방지");
    if (title2 === "암흑군단보루") state.fortMarch = id;
    state.message = title2 + " · 출전 대열 귀환 대기";
    let absent = 0;
    await poll(() => {
      const current = radarMarchList(env);
      absent = current && !current.ids.has(id) && current.ids.size <= baseline.ids.size ? absent + 1 : 0;
      return absent >= 2;
    }, 600, 1e3, "귀환 미확인");
    await reopen();
    state.message = title2 + " · 귀환 확인 · 완료 보상 확인 중";
  }
  function radarLiveDiagnostic(env, previous) {
    try {
      const view = inspectRadar(env), nodes = sceneNodes(env);
      const dialogs = nodes.filter((n) => n !== view.root && (parts(n).some((c) => c.ownerDialogFrame) || /radar.*(?:detail|info|task|mission).*(?:panel|prefab|view|pop)/i.test(n.name)));
      const lines2 = dialogs.slice(-3).reverse().map((n) => {
        const list = sceneNodes(env, n);
        return [
          identity(env, n),
          ...list.map((v) => visibleButton(env, v)?.info),
          ...list.flatMap(words).slice(0, 24)
        ].filter(Boolean).join("\n");
      });
      if (!view.root && !lines2.length) return previous;
      if (previous?.includes("임무 진단")) lines2.unshift(previous);
      return [...lines2, ...view.items.map((x) => x.summary), view.diagnostic, previous !== view.diagnostic ? previous : ""].filter(Boolean).join("\n").slice(0, 1850);
    } catch {
      return previous;
    }
  }
  async function syncRadarRescue(env, view, wait2, press2, state, dismiss) {
    const running = (x) => x && /(?:^| )state=1(?: |$)/.test(x.summary) && x.summary.includes("radar_ring_task_2_old");
    const item = unique(view.items.filter(running));
    if (!item || !view.root || !/^RadarMainPrefab/.test(view.root.name)) return false;
    const screen = () => sceneNodes(env);
    const detail = unique(screen().filter((n) => /^RadarTaskPrefab/.test(n.name)));
    if (!detail && !view.blocked && (view.reward || view.actions.some((x) => x.kind === "일괄 수령"))) return false;
    if (detail) {
      const layers = screen().filter((n) => n !== view.root && n !== detail && n !== view.popup && (parts(n).some((c) => c.ownerDialogFrame) || /^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name)));
      if (layers.length) return false;
      if (view.reward && view.popup) {
        const mask = unique(sceneNodes(env, view.popup).map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "closeNode" && x.handler === "onMaskCloseClick"));
        const owner = parts(view.popup).find((c) => typeof c.close === "function");
        if (!/^rewardOutPanel$/i.test(view.popup.name) || !mask && !owner) return false;
        state.message = "구조 임무 · 보상 창 닫기";
        if (mask) press2(mask);
        else owner.close();
        for (let i = 0; i < 20 && screen().includes(view.popup); i++) await wait2(200);
        if (screen().includes(view.popup)) throw Error("구조 임무 보상 창 닫힘 미확인");
      }
      if (screen().includes(detail)) {
        const close2 = unique(sceneNodes(env, detail).map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "close" && x.handler === "close"));
        if (!close2) throw Error("진행 중 구조 임무 · 상세 창 닫기 미확인");
        press2(close2);
        for (let i = 0; i < 20 && screen().includes(detail); i++) await wait2(200);
        if (screen().includes(detail)) throw Error("구조 임무 상세 창 닫힘 미확인");
      }
    } else if (view.blocked) return false;
    state.message = "구조 임무 · 이벤트 대열 결과 확인 중";
    for (let i = 0; i < 120; i++) {
      await wait2(2e3);
      const next = inspectRadar(env);
      if (next.diagnostic) state.diagnostic = next.diagnostic;
      if (next.blocked || next.energy || next.energyPrompt) throw Error("구조 임무 대기 중 다른 창 감지");
      if (next.reward) {
        await dismiss(next);
        return true;
      }
      if (next.root && (next.actions.some((x) => x.kind === "일괄 수령") || !next.items.some((x) => x.id === item.id && running(x)))) return true;
    }
    throw Error("구조 임무 · 이벤트 대열 갱신 미확인");
  }
  async function runYellowRadar(env, item, wait2, press2, dismiss, state, main, story) {
    const before = new Set(sceneNodes(env));
    state.message = "노란 임무 " + item.id + " 상세 확인";
    press2(item);
    let clicked = false;
    for (let i = 0; i < 24; i++) {
      await wait2(250);
      const v = inspectRadar(env);
      if (v.energy || v.energyPrompt) throw Error("노란 임무 체력 확인 필요");
      if (await syncRadarRescue(env, v, wait2, press2, state, dismiss)) return;
      if (v.reward) {
        await dismiss(v);
        state.count++;
        return;
      }
      const dialogs = sceneNodes(env).filter((n) => !before.has(n) && n !== main && (parts(n).some((c) => c.ownerDialogFrame) || /radar.*(?:detail|info|mission|task).*(?:panel|prefab|pop|view)/i.test(n.name)));
      if (clicked && !dialogs.length && v.root === main && !v.items.some((x) => x.id === item.id) && i >= 2) {
        state.count++;
        return;
      }
      if (clicked || dialogs.length !== 1) continue;
      const dialog = dialogs[0], list = sceneNodes(env, dialog);
      if (!/radar|레이더/i.test(identity(env, dialog) + " " + list.flatMap(words).join(" "))) continue;
      const live = sceneNodes(env, main).includes(item.n) && item.id === item.n.name && radarMissionInfo(env, main, [item], []).items[0];
      const move2 = live && !live.red && radarStoryAction(env, dialog);
      if (move2?.title === "암흑군단보루" && (!live.yellow || !item.yellow || live.ring !== item.ring || live.ring && live.ring !== "radar_ring_task_3_old")) {
        state.diagnostic = item.summary + " · 보루 연계 임무 미확인";
        const close2 = unique(list.map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "close" && x.handler === "close"));
        if (!close2) throw Error("보루 구분 불가 · 공격 제외");
        press2(close2);
        await wait2(500);
        return;
      }
      const spawnedFort = move2?.title === "암흑군단보루" && live.id === "3147" && live.ring === "radar_ring_task_3_old" && move2.n.name === "BtnBuild" && move2.handler === "taskClick" && move2.labels.join("") === "이동";
      if (move2 && (move2.running && !spawnedFort || story.has(move2.title) && !/완료|수령/.test(move2.labels.join("")))) {
        const close2 = unique(list.map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "close" && x.handler === "close"));
        if (!close2) throw Error(move2.title + " · 진행 중 상세 창 닫기 미확인");
        press2(close2);
        await wait2(500);
        return move2.title;
      }
      if (move2) {
        await runRadarStory(env, dialog, move2, wait2, press2, state, dismiss, story);
        return move2.title;
      }
      if (!item.yellow || /^RadarTaskPrefab/.test(dialog.name)) {
        if (i >= 5 && /^RadarTaskPrefab/.test(dialog.name)) {
          const close2 = unique(list.map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "close" && x.handler === "close"));
          if (close2) {
            press2(close2);
            for (let j = 0; j < 10; j++) {
              await wait2(200);
              if (!sceneNodes(env).includes(dialog) && inspectRadar(env).root === main) return;
            }
            throw Error("개별 임무 창 닫힘 미확인");
          }
        }
        continue;
      }
      const action = unique(list.map((n) => visibleButton(env, n)).filter((x) => x && /^(지원|임무지원|수령|보상수령|완료|임무완료)$/.test(x.labels.join("")) && /help|support|claim|reward|complete|finish/i.test(x.handler) && !/buy|pay|quick|instant|speed|purchase|attack|dispatch|march|battle|gem|diamond|advert|watchad|구매|유료|다이아|보석|광고|가속|즉시|출정|출격/i.test(x.key + " " + list.flatMap(words).join(" "))));
      if (!action) continue;
      state.message = "노란 임무 " + item.id + " · " + action.labels.join("");
      clicked = true;
      press2(action);
    }
    state.diagnostic = radarLiveDiagnostic(env, state.diagnostic);
    if (clicked) state.unconfirmed++;
    throw Error("노란 임무 " + item.id + " · " + (clicked ? "결과 미확인" : "상세 버튼 확인 필요") + " · 진단 복사");
  }
  function freeRadarScan(env, x) {
    const exact = x.n.name === "scanBtn" && x.handler === "scanClick";
    if (!exact && !(x.n.name === "boost" && x.handler === "onBoost")) return false;
    const active = sceneNodes(env, x.n).filter((n) => n.opacity !== 0 && n.active !== false);
    const text2 = active.flatMap(words).join("").replace(/[()（）【】\[\]]/g, "").toLowerCase();
    const icons = active.flatMap(parts).map((c) => c.spriteFrame?.name || "").join(" ");
    if (/diamond|gem|currency|price|watchad|advert|paid|purchase|buy/i.test(icons + " " + text2) || /\d/.test(text2)) return false;
    return /^(?:신호증강무료|무료신호증강)$/.test(text2) || exact && /^(?:(?:signalboost|amplifysignal|boostsignal|신호증강|信号増幅|信号增强|信號增強)?(?:무료|free|無料|免费|免費)|(?:무료|free|無料|免费|免費)(?:signalboost|amplifysignal|boostsignal|信号増幅|信号增强|信號增強))$/.test(text2);
  }
  function singleReward(view) {
    if (!view.root || view.actions.some((x) => x.kind === "일괄 수령")) return null;
    return view.items.find((x) => x.claimable);
  }
  async function claimRadarItem(env, view, item, wait2, press2, dismiss, state) {
    const live = inspectRadar(env);
    const same = unique(live.items.filter((x) => x.id === item.id));
    if (live.root !== view.root || live.blocked || live.reward || live.energy || live.energyPrompt || !same?.claimable || same.n !== item.n || !singleReward(live)) throw Error("개별 보상 대상 변경");
    state.message = "레이더 " + item.id + " · 개별 보상 수령";
    press2(same);
    let stable = 0;
    for (let i = 0; i < 32; i++) {
      await wait2(250);
      const next = inspectRadar(env);
      if (next.energy || next.energyPrompt) throw Error("개별 수령 중 체력 창 감지");
      if (next.reward && !next.blocked) {
        stable = 0;
        await dismiss(next);
        continue;
      }
      if (next.blocked) {
        state.diagnostic = radarLiveDiagnostic(env, item.summary);
        throw Error("임무 " + item.id + " · 개별 수령 상세 창 확인 필요");
      }
      const current = next.items.find((x) => x.id === item.id);
      const updated = next.root === view.root && (!current || (!current.dot || !current.completed));
      stable = updated ? stable + 1 : 0;
      if (stable >= 2) {
        state.count++;
        return;
      }
    }
    state.unconfirmed++;
    throw Error("임무 " + item.id + " · 개별 보상 수령 미확인 · 재클릭 중지");
  }
  function inspectRadar(env) {
    const nodes = radarScreenNodes(env);
    const textNodes = nodes.filter((n) => words(n).length);
    const label = (re) => textNodes.find((n) => words(n).some((s) => re.test(s)));
    const energyNode = nodes.find((n) => n.getComponent?.("BuyEnergyPanel")?.ItemList);
    const energy = energyNode?.getComponent("BuyEnergyPanel");
    const dialogs = nodes.filter((n) => parts(n).some((c) => c.ownerDialogFrame) || /^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name));
    const title2 = label(/^(레이더|레이더미션|레이더임무|radar|radarmissions)$/i);
    const named = (n) => /radar|leida/i.test(identity(env, n)) && /panel|view|window|prefab|layer/i.test(identity(env, n)) && !/item|button|btn|cell/i.test(n.name);
    const root = nodes.find((n) => /^RadarMainPrefab/i.test(n.name)) || parentOf(title2, (n) => named(n) || dialogs.includes(n)) || nodes.find(named) || title2 && parentOf(title2, (n) => n.children?.length > 1 && sceneNodes(env, n).some((c) => words(c).includes("신호증강")));
    const scope = root ? sceneNodes(env, root) : nodes;
    const buttons = scope.map((n) => visibleButton(env, n)).filter(Boolean);
    const entrance = root ? { entries: [], hints: [] } : radarEntrances(env, nodes, buttons);
    const hints = buttons.filter((x) => root || radar.test(x.key) || /mission|task|leida/i.test(x.key));
    const diagnostic = [
      ...entrance.hints,
      ...dialogs.map((n) => identity(env, n)),
      root && identity(env, root),
      ...(hints.length ? hints : buttons.slice(0, 30)).map((x) => hints.length ? x.info : x.n.name + "/" + x.handler),
      ...scope.flatMap(words).filter((t) => /임무|신호증강|일괄|레이더|체력|무료/.test(t))
    ].filter(Boolean).join("\n").slice(0, 1800);
    const notice = label(/클릭하여계속진행|터치하여계속진행/);
    const rewardPanel = nodes.find((n) => /^rewardOutPanel$/i.test(n.name) || parts(n).some((c) => env.cc.js?.getClassName?.(c) === "RewardOutPanel"));
    const popup = rewardPanel || notice && label(/축하드립니다/) && parentOf(notice, (n) => dialogs.includes(n) || /reward|getitem|congratulat/i.test(identity(env, n)));
    const reward = !!(rewardPanel || notice && label(/축하드립니다/));
    const blocked = dialogs.some((n) => n !== root && n !== popup && n !== energyNode);
    const actions = entrance.entries;
    for (const x of root ? buttons : []) {
      if (/buy|purchase|attack|dispatch|march|battle|speedup|광고|구매|출정|출격|즉시|유료/i.test(x.key)) continue;
      const text2 = x.labels.join("");
      const batchId = x.n.name + "/" + x.handler;
      if (batchId === "btnreward/onClickGetAllReward") {
        actions.push({ ...x, kind: "일괄 수령" });
        continue;
      }
      if (batchId === "btnhelp/onStartAllClick") {
        actions.push({ ...x, kind: "일괄 지원" });
        continue;
      }
      if (x.n.name === "btnhelping") continue;
      if (text2 === "일괄수령") actions.push({ ...x, kind: "일괄 수령" });
      if (text2 === "일괄지원") actions.push({ ...x, kind: "일괄 지원" });
      if (freeRadarScan(env, x))
        actions.push({ ...x, kind: "무료 신호 증강" });
    }
    for (const [kind2, name, handler] of [["일괄 수령", "btnreward", "onClickGetAllReward"], ["일괄 지원", "btnhelp", "onStartAllClick"]]) {
      const exact = (x) => x.n.name === name && x.handler === handler;
      if (actions.some(exact)) {
        for (let i = actions.length - 1; i >= 0; i--) if (actions[i].kind === kind2 && !exact(actions[i])) actions.splice(i, 1);
      }
    }
    const labels4 = scope.flatMap(words);
    const cost = Number(labels4.join("").match(/체력(\d+)소모/)?.[1]);
    const empty = labels4.some((t) => /^임무0개완료가능/.test(t)) || actions.some((x) => x.n.name === "btnhelp" && x.handler === "onStartAllClick") && labels4.some((t) => {
      const numbers = t.match(/\d+/g);
      return numbers?.length === 2 && numbers.every((n) => Number(n) === 0);
    });
    const claimCount = labels4.join("").match(/임무보상(\d+)개수령가능/)?.[1];
    const supporting = !!root && scope.some((n) => n.name === "btnhelping" || words(n).includes("지원중"));
    return { ...radarMissionInfo(env, root, buttons, labels4), supporting, root, claimCount, energy, energyPrompt: !!label(/^체력회복$/), blocked, reward, notice, popup, diagnostic, actions, cost, empty };
  }
  async function recover(p, guard, wait2, state, cost) {
    const id = (c2) => Number(c2?.ItemId ?? c2?._ItemId);
    const allowed = [600001, 700003, 700004, 600002];
    if (!guard.refill()) throw Error("체력 부족 · 자동보충 꺼짐 · 중지");
    if (state.potions >= 3 || !Number.isFinite(cost) || cost <= 0) throw Error("체력 자동보충 한도 또는 소모량 확인 필요");
    const item = () => p.ItemList.find((c2) => id(c2) === chosen && c2.getShopItemType?.() === 0);
    const count = (c2) => Number(c2?.PropItem?._itemCount);
    const available = (c2) => !!c2 && c2.node?.activeInHierarchy !== false && c2.getShopItemType?.() === 0 && count(c2) > 0;
    const energy = () => String(p.LabEnergy?.string || "").replace(/,/g, "").match(/(\d+)\s*\/\s*(\d+)/);
    for (let i = 0; i < 20 && p._energyUpdate === false; i++) await wait2(150);
    guard();
    p.SecondUpdate?.();
    const chosen = allowed.find((key) => p.ItemList.some((c2) => id(c2) === key && available(c2)));
    const owned = (c2) => available(c2) && id(c2) === chosen;
    const before = energy(), c = item(), qty = count(c);
    if (!chosen || !before || p._energyUpdate === false || p._useItemLock || !owned(c) || !Number.isInteger(qty) || +before[1] >= +before[2] || +before[1] >= cost || typeof p.OnCloseClick !== "function" || typeof p.OnUserItemClick !== "function" || typeof p.UseItem !== "function")
      throw Error("체력 또는 보유 회복 아이템 확인 필요");
    if (!guard.refill()) throw Error("체력 자동보충 해제");
    p.OnUserItemClick(chosen);
    guard();
    const selected = p.ItemList[p.CurrItemIndex];
    if (!guard.refill() || !selected || !owned(selected) || count(selected) !== qty || p.BtnUse?.active !== true || p._useItemLock)
      throw Error("체력 회복 아이템 선택 미확인");
    p.UseItem();
    state.potions++;
    for (let i = 0; i < 50; i++) {
      await wait2(160);
      p.SecondUpdate?.();
      const after = energy();
      if (after && +after[1] > +before[1] && count(item()) === qty - 1) {
        guard();
        p.OnCloseClick();
        return;
      }
    }
    throw Error("포션 수량 감소·체력 증가 미확인 · 추가 사용 중지");
  }
  function createRadarTask(env, busy, pause2 = (ms) => new Promise((r) => setTimeout(r, ms)), autoRefill = () => false) {
    let generation = 0;
    const state = { troop: 7, enabled: false, message: "대기", count: 0, potions: 0, unconfirmed: 0, diagnostic: "" };
    function off(reason = "중지") {
      generation++;
      state.enabled = false;
      state.message = reason;
    }
    async function on() {
      if (state.enabled) return;
      const id = ++generation;
      Object.assign(state, { enabled: true, count: 0, potions: 0, unconfirmed: 0, message: "버튼 확인 중", diagnostic: "" });
      const guard = () => {
        if (id !== generation) throw Error("중지");
        if (busy()) throw Error("다른 자동화 실행 중");
      };
      guard.refill = autoRefill;
      press2.guard = guard;
      async function wait2(ms) {
        await pause2(ms);
        guard();
      }
      function read() {
        guard();
        const view = inspectRadar(env);
        if (view.diagnostic) state.diagnostic = [...view.items.map((x) => x.summary), view.diagnostic].join("\n").slice(0, 1850);
        if (view.blocked) throw Error("다른 창 열림 · 중지");
        return view;
      }
      function press2(action) {
        guard();
        if (action.activate) return action.activate();
        env.cc.Component.EventHandler.emitEvents(action.b.clickEvents, { target: action.n, currentTarget: action.n });
      }
      async function dismiss(view) {
        state.message = "보상 창 닫기 확인 중";
        for (let i = 0; !view.notice && i < 10; i++) {
          await wait2(200);
          view = read();
          if (!view.reward) return;
        }
        const popup = view.popup;
        const close2 = popup && popup !== view.root && parts(popup).find((c) => (c.ownerDialogFrame || env.cc.js?.getClassName?.(c) === "RewardOutPanel") && typeof c.close === "function");
        const button2 = parentOf(view.notice, (n) => n !== view.root && visibleButton(env, n)?.labels.some((t) => /계속진행/.test(t)));
        const tapPrompt = () => {
          const box = view.notice?.getBoundingBoxToWorld?.(), size = env.cc.view?.getVisibleSize?.();
          const origin = env.cc.view?.getVisibleOrigin?.() || { x: 0, y: 0 };
          if (!box || !size || !view.notice.activeInHierarchy) return false;
          const x = (box.x + box.width / 2 - origin.x) / size.width;
          const y = 1 - (box.y + box.height / 2 - origin.y) / size.height;
          guard();
          return x > 0 && x < 1 && y > 0 && y < 1 && env.TOPWAR?.clickCanvasRatio?.(x, y);
        };
        const mask = popup && unique(sceneNodes(env, popup).map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "closeNode" && x.handler === "onMaskCloseClick"));
        if (close2) close2.close();
        else if (mask) press2(mask);
        else if (button2 && /close|continue|confirm|mask|okclick/i.test(visibleButton(env, button2).handler))
          press2(visibleButton(env, button2));
        else if (!tapPrompt()) {
          if (!popup || popup === view.root || !env.TOPWAR_NAV?.closeSalePanelByName || !/reward|getitem|congratulat/i.test(popup.name)) throw Error("보상 창 닫기 미확인");
          await env.TOPWAR_NAV.closeSalePanelByName(popup.name, { timeout: 2500 });
        }
        for (let i = 0; i < 15; i++) {
          await wait2(200);
          view = read();
          if (!view.reward) return;
          if (i === 6 && popup && view.popup === popup) tapPrompt();
        }
        throw Error("보상 창 종료 미확인");
      }
      try {
        let topWindow = function() {
          const all = sceneNodes(env), hasClose = /* @__PURE__ */ new Set(), nested = /* @__PURE__ */ new Set();
          let world, top = null;
          for (let i = all.length - 1; i >= 0; i--) {
            const n = all[i];
            if (/^(?:close|btnclose|closebtn|closeNode)$/i.test(n.name) && visibleButton(env, n) || n.children?.some((child) => hasClose.has(child))) hasClose.add(n);
            if (n.children?.some((child) => nested.has(child))) {
              nested.add(n);
              continue;
            }
            if (/^(?:RadarMainPrefab(?:New)?\d*|RadarPanel|RadarTaskPrefab(?:New)?\d*)$/i.test(n.name)) {
              world ??= inWorld();
              if (world) continue;
            }
            if (parts(n).some((c) => c?.ownerDialogFrame && c.enabledInHierarchy !== false) || /^(?:BattlePanel|ConfirmPanel|BuyEnergyPanel|NWorldResourcePopup|NWorldMap(?:Enemy|AssemblyEnemyComponent)|prefabWorldUIRadarEnemy|RadarTaskPrefab|rewardOutPanel)$/i.test(n.name) || hasClose.has(n) && /(?:Popup|Dialog|Panel|Prefab)(?:New)?\d*$/i.test(n.name) && !/MainUI|WorldUI|BaseUI|CityUI|MainHud|RadarMainPrefab/i.test(n.name)) {
              nested.add(n);
              top = n;
            }
          }
          return top;
        };
        guard();
        const nav = env.TOPWAR_NAV;
        const inWorld = () => nav?.detect?.()?.state === "WORLD";
        const chatPanels = () => sceneNodes(env).flatMap((n) => {
          const matches = parts(n).filter((c) => env.cc.js?.getClassName?.(c) === "TLChatMainPrefab");
          if (matches.length || n.name !== "TLChatMainPrefab") return matches;
          return [unique(parts(n).filter((c) => typeof c.closeClick === "function"))];
        });
        async function closeChat() {
          const panels = chatPanels();
          if (!panels.length) return;
          state.message = "레이더 · 채팅창 닫는 중";
          const chat = unique(panels);
          if (typeof chat?.closeClick !== "function") throw Error("채팅창 닫기 기능 미확인");
          guard();
          chat.closeClick();
          for (let i = 0; i < 25; i++) {
            await wait2(200);
            if (!chatPanels().length) {
              await wait2(300);
              if (!chatPanels().length) return;
            }
          }
          throw Error("채팅창 닫힘 미확인 · 레이더 중지");
        }
        async function clearWindows(first2) {
          for (let round = 0; round < 20; round++) {
            guard();
            if (chatPanels().length) {
              await closeChat();
              continue;
            }
            const top = round === 0 ? first2 : topWindow();
            if (!top) return;
            const scope = sceneNodes(env, top);
            const close2 = unique(scope.map((n) => visibleButton(env, n)).filter((x) => x && /^(?:close|btnclose|closebtn|closeNode|btn_back|backbtn|back)$/i.test(x.n.name) && /^(?:close|closeClick|onClose|onCloseClick|onBtnCloseClick|onClickClose|onMaskCloseClick|onBackClick|backClick)$/i.test(x.handler)));
            const owner = unique(parts(top).filter((c) => c.ownerDialogFrame && typeof c.close === "function"));
            const energy = top.getComponent?.("BuyEnergyPanel");
            state.message = "레이더 · " + top.name + " 닫는 중";
            if (close2) press2(close2);
            else if (energy?.ItemList && typeof energy.OnCloseClick === "function") energy.OnCloseClick();
            else if (owner) owner.close();
            else throw Error("다른 창 닫기 미확인 · " + top.name);
            for (let i = 0; i < 20 && sceneNodes(env).includes(top); i++) await wait2(150);
            if (sceneNodes(env).includes(top)) throw Error("다른 창 닫힘 미확인 · " + top.name);
            await wait2(200);
          }
          throw Error("레이더 · 열린 창 정리 한도 도달");
        }
        const first = topWindow();
        if (first || chatPanels().length) await clearWindows(first);
        guard();
        if (!inWorld()) {
          state.message = "레이더 · 월드맵 이동 중";
          const moved = await nav?.goto?.("WORLD", { timeout: 15e3 });
          guard();
          if (chatPanels().length) await closeChat();
          guard();
          if (!moved?.ok && !inWorld()) throw Error("레이더 · 월드맵 이동 실패");
          for (let i = 0; i < 12 && !inWorld(); i++) await wait2(250);
          if (!inWorld()) throw Error("레이더 · 월드맵 진입 미확인");
          await wait2(500);
          const afterMove = topWindow();
          if (afterMove || chatPanels().length) await clearWindows(afterMove);
          if (!inWorld()) throw Error("레이더 · 월드맵 이탈");
        }
        guard();
        const initialRadar = inspectRadar(env);
        if (initialRadar.root && initialRadar.blocked) await syncRadarRescue(env, initialRadar, wait2, press2, state, dismiss);
        const opened = sceneNodes(env).filter((n) => parts(n).some((c) => c.ownerDialogFrame) || /^RadarTaskPrefab/.test(n.name) || /^(BattlePanel|ConfirmPanel|TLChatMainPrefab)$/.test(n.name)).filter((n) => !/^RadarMainPrefab/.test(n.name));
        const detail = unique(opened);
        const story = /* @__PURE__ */ new Set();
        if (state.fortMarch) story.add("암흑군단보루");
        const go = radarStoryAction(env, detail);
        if (detail && /^RadarTaskPrefab/.test(detail.name) && initialRadar.items.length) {
          const close2 = unique(sceneNodes(env, detail).map((n) => visibleButton(env, n)).filter((x) => x?.n.name === "close" && x.handler === "close"));
          if (!close2) throw Error("기존 상세 창 닫기 미확인");
          press2(close2);
          for (let i = 0; i < 20 && sceneNodes(env).includes(detail); i++) await wait2(200);
        } else if (go?.title === "암흑군단보루") throw Error("보루 원본 아이콘 미확인");
        else if (go && !go.running) await runRadarStory(env, detail, go, wait2, press2, state, dismiss, story);
        let view = read(), boosted = false;
        if (view.reward && !view.root) throw Error("기존 보상 창 확인 필요");
        if (view.energy || view.energyPrompt) throw Error("기존 체력 회복 창 닫기 필요");
        if (!view.root) {
          for (let i = 0; !view.actions.length && !view.root && i < 8; i++) {
            await wait2(200);
            view = read();
          }
        }
        if (!view.root) {
          if (!inWorld()) throw Error("레이더 · 월드맵 이탈");
          const entry = unique(view.actions);
          if (!entry) throw Error("레이더 입구 " + view.actions.length + "개 · 직접 열고 다시 실행");
          press2(entry);
          for (let i = 0; i < 24; i++) {
            await wait2(200);
            if (read().root) break;
          }
          const fresh = read();
          if (!fresh.root && !fresh.reward && !fresh.energy && !fresh.energyPrompt && inWorld()) {
            const hud2 = unique(fresh.actions.filter((x) => x.n.name === "btnradar" && x.handler === "onClick"));
            if (hud2) {
              state.message = "레이더 · 월드 입구 재확인";
              if (env.TOPWAR?.clickCanvasRatio && hud2.n.getBoundingBoxToWorld && env.cc.view?.getVisibleSize) tapRadar(env, hud2.n);
              else press2(hud2);
            }
          }
        }
        const attempted = /* @__PURE__ */ new Set();
        let pendingStory = null;
        for (let step = 0; step < 40; step++) {
          await wait2(550);
          view = read();
          view = await waitRadarContents(view, read, wait2, state);
          if (state.fortMarch && view.root && !view.reward && view.items.some((x) => x.ring && x.id !== "3147") && !view.items.some((x) => x.id === "3147")) {
            state.fortMarch = null;
            story.delete("암흑군단보루");
          }
          if (view.supporting && !singleReward(view) && !view.actions.some((x) => x.kind === "일괄 수령")) {
            state.message = "일괄 지원 중 · 수령 버튼 대기";
            for (let poll = 0; poll < 180; poll++) {
              await wait2(1e3);
              view = read();
              if (view.energy || view.energyPrompt || view.reward || singleReward(view) || view.actions.some((x) => x.kind === "일괄 수령")) break;
            }
            if (!view.energy && !view.energyPrompt && !view.reward && !singleReward(view) && !view.actions.some((x) => x.kind === "일괄 수령")) {
              state.unconfirmed++;
              throw Error("일괄 지원 · 3분간 수령 버튼 미확인 · 재요청 안 함");
            }
          }
          if (view.reward) {
            await dismiss(view);
            continue;
          }
          if (!view.root) throw Error("레이더 화면 미확인");
          if (view.energy || view.energyPrompt) throw Error("체력 회복 창 확인 필요");
          const individual = singleReward(view);
          if (individual) {
            await claimRadarItem(env, view, individual, wait2, press2, dismiss, state);
            attempted.clear();
            if (pendingStory?.id === individual.id) pendingStory = null;
            continue;
          }
          const kinds = ["일괄 수령", ...!view.empty ? ["일괄 지원"] : [], ...!boosted ? ["무료 신호 증강"] : []];
          const kind2 = kinds.find((k) => view.actions.some((x) => x.kind === k));
          if (!kind2) {
            if (await syncRadarRescue(env, view, wait2, press2, state, dismiss)) {
              pendingStory = null;
              attempted.clear();
              continue;
            }
            if (pendingStory) {
              const original = view.items.find((x) => x.id === pendingStory.id);
              if (original && (original.summary === pendingStory.summary || pendingStory.title === "구조임무" && /구조중|진행중/.test(original.key))) {
                if (++pendingStory.checks % 5 === 0) {
                  attempted.delete(original.id);
                  pendingStory = null;
                  step--;
                  continue;
                }
                state.message = pendingStory.title + " · " + (pendingStory.title === "구조임무" ? "이벤트 대열 결과" : "완료 상태") + " 확인 중";
                await wait2(2e3);
                step--;
                continue;
              }
              attempted.clear();
              pendingStory = null;
            }
            const yellow = view.items.find((x) => x.ring && !x.red && !x.completed && !x.dot && !attempted.has(x.id)) || view.items.find((x) => x.yellow && !x.completed && !x.dot && !attempted.has(x.id)) || view.items.find((x) => x.candidate && !x.red && !x.completed && !x.dot && !attempted.has(x.id));
            if (yellow) {
              attempted.add(yellow.id);
              const completed = await runYellowRadar(env, yellow, wait2, press2, dismiss, state, view.root, story);
              if (completed) pendingStory = { id: yellow.id, summary: yellow.summary, title: completed, checks: 0 };
              continue;
            }
            if (!view.actions.length && !view.empty && !view.items.length && view.seconds === null && !state.count && !state.unconfirmed)
              return off("레이더 임무 목록 10초간 미확인 · 진단 확인 필요");
            const main = view.root;
            await wait2(500);
            const latest = read();
            if (latest.root !== main || latest.reward || latest.supporting || latest.energy || latest.energyPrompt || latest.empty !== view.empty || latest.items.map((x) => x.summary).join("|") !== view.items.map((x) => x.summary).join("|") || latest.actions.some((x) => kinds.includes(x.kind))) continue;
            if (!/^RadarMainPrefab(?:New)?\d*$/.test(main.name) && main.name !== "RadarPanel")
              return off("레이더 메인 창 미확인 · 닫기 보류");
            const close2 = unique(sceneNodes(env, main).filter((n) => n.name === "CLOSE").map((n) => visibleButton(env, n)).filter((x) => x?.handler === "close"));
            if (!close2) return off("수행할 임무 없음 · 레이더 닫기 버튼 미확인");
            state.message = "수행할 임무 없음 · 레이더 닫는 중";
            press2(close2);
            for (let i = 0; i < 20; i++) {
              await wait2(200);
              if (!sceneNodes(env).includes(main) && !inspectRadar(env).root)
                return off((state.unconfirmed ? "무료 증강 결과 미확인 · " : "") + "수행할 임무 없음 · 레이더 종료");
            }
            return off("수행할 임무 없음 · 레이더 닫힘 미확인");
          }
          const action = unique(view.actions.filter((x) => x.kind === kind2));
          if (!action) throw Error(kind2 + " 버튼 중복");
          if (kind2 === "무료 신호 증강") {
            const live = visibleButton(env, action.n);
            if (!live || !freeRadarScan(env, live) || live.handler !== action.handler) throw Error("무료 신호 증강 상태 변경");
            boosted = true;
          }
          state.message = kind2 + " 확인 중";
          const scan = kind2 === "무료 신호 증강";
          if (scan && action.n.name === "scanBtn" && env.TOPWAR?.clickCanvasRatio && action.n.getBoundingBoxToWorld && env.cc.view?.getVisibleSize) {
            try {
              tapRadar(env, action.n);
            } catch (e) {
              state.unconfirmed++;
              state.message = "무료 증강 입력 미확인 · " + e.message;
              await wait2(650);
              continue;
            }
          } else press2(action);
          const gained = (v) => scan && v.root === view.root && (v.items.some((item) => !view.items.some((old) => old.id === item.id)) || view.empty && !v.empty && v.actions.some((x) => x.kind === "일괄 지원"));
          let confirmed = false;
          const support = kind2 === "일괄 지원";
          for (let i = 0; i < (support ? 195 : 24); i++) {
            await wait2(support && i >= 20 ? 1e3 : 250);
            const next = read();
            if (support && next.supporting) state.message = "일괄 지원 중 · 수령 버튼 대기";
            if (next.energy || next.energyPrompt) {
              if (kind2 !== "일괄 지원" || !next.energy || !next.root || next.root !== view.root)
                throw Error("체력 회복 창 연결 미확인");
              if (state.potions >= 3) throw Error("회복 아이템 3개 사용 · 체력 부족");
              state.message = "체력 회복 아이템 사용 확인 중";
              await recover(next.energy, guard, wait2, state, view.cost);
              for (let j = 0; j < 15; j++) {
                await wait2(200);
                if (!read().energy) break;
              }
              confirmed = true;
              break;
            }
            if (next.reward) {
              await dismiss(next);
              if (kind2 === "일괄 수령") {
                let updated = false;
                for (let j = 0; j < 15; j++) {
                  await wait2(200);
                  const after = read();
                  if (after.reward) continue;
                  if (after.root && (!after.actions.some((x) => x.kind === kind2) || after.claimCount && after.claimCount !== view.claimCount)) {
                    updated = true;
                    if (after.actions.some((x) => x.kind === "일괄 지원")) break;
                  }
                }
                if (!updated) throw Error("보상 창 닫힘 · 일괄 버튼 갱신 미확인");
                state.count++;
                confirmed = true;
                break;
              }
              continue;
            }
            if (!next.root) continue;
            if (support) {
              if (!singleReward(next) && !next.actions.some((x) => x.kind === "일괄 수령")) continue;
              await wait2(350);
              const stable = read();
              if (!stable.root || !singleReward(stable) && !stable.actions.some((x) => x.kind === "일괄 수령")) continue;
              state.message = "일괄 지원 완료 · 보상 " + (stable.claimCount ? stable.claimCount + "개 " : "") + "수령 준비";
              state.count++;
              confirmed = true;
              break;
            }
            if (next.root !== view.root) continue;
            const changed = gained(next) || !next.actions.some((x) => x.kind === kind2);
            if (changed) {
              await wait2(350);
              const stable = read();
              if (stable.reward) await dismiss(stable);
              else if (!stable.root || !gained(stable) && stable.actions.some((x) => x.kind === kind2)) continue;
              state.count++;
              confirmed = true;
              break;
            }
          }
          if (!confirmed && scan) {
            state.unconfirmed++;
            state.message = "무료 증강 결과 미확인 · 남은 임무 계속 진행";
            await wait2(650);
            continue;
          }
          if (!confirmed) {
            state.unconfirmed++;
            throw Error(kind2 + " 결과 미확인 · 반복 중지");
          }
          if (kind2 === "일괄 수령") {
            attempted.clear();
            pendingStory = null;
          }
        }
        off("점검 한도 도달");
      } catch (e) {
        if (id === generation) off(e.message);
      }
    }
    function selectTroop(value) {
      if (value !== "quick" && (!Number.isInteger(value) || value < 1 || value > 8)) throw Error("부대 선택 범위 오류");
      state.troop = value;
    }
    return { name: "레이더", on, off, selectTroop, diagnostic: () => radarLiveDiagnostic(env, state.diagnostic), state: () => ({ ...state }) };
  }

  // src/features/auto-service/guild-help.js
  var help = /(?:alliance|guild|union|legion|league|lianmeng)(?:quick|onekey|all|mutual|btn)?(?:help|assist|aid|support|bangzhu|huzhu)|(?:help|assist|aid|support)(?:alliance|guild|union|legion|league)|(?:길드|연맹)(?:지원|도움)|联盟帮助|联盟互助/i;
  var other = /mail|gift|reward|shop|purchase|buy|gem|donate|march|reinforce|attack|speedup|request|askfor|tutorial|guide|open|show|enter|jump|detail|list|panel|window|popup|dialog|tips/i;
  var clean = (s) => String(s || "").replace(/[^a-zA-Z0-9가-힣一-龥]/g, "");
  function hud(node) {
    for (let n = node; n; n = n.parent) {
      if (n.activeInHierarchy === false || n.opacity === 0 || n.isValid === false) return false;
      if (/dialog|popup|tips|^(?!.*(?:MainUI|WorldUI|BaseUI|CityUI)).*panel/i.test(n.name)) return false;
      if (/MainUI|WorldUI|BaseUI|CityUI|MainView|MainHud/i.test(n.name)) return true;
    }
    return false;
  }
  function createGuildHelp(env) {
    let pressed = null, retryAt = 0, count = 0, next = 0, message = "대기";
    function scan(enabled, now = Date.now()) {
      if (!enabled) {
        next = 0;
        pressed = null;
        retryAt = 0;
        return;
      }
      if (now < next) return;
      next = now + 1500;
      try {
        if (!env.cc?.Button || !["WORLD", "BASE"].includes(env.TOPWAR_NAV?.detect?.()?.state)) return;
        const nodes = sceneNodes(env);
        const matches = [], hints = [];
        for (const node2 of nodes) {
          if (node2._components?.some((c) => c?.ownerDialogFrame && c.enabledInHierarchy !== false) || /^(BattlePanel|ConfirmPanel|NWorldResourcePopup|TLChatMainPrefab)$/i.test(node2.name)) return;
          const b2 = node2.getComponent?.(env.cc.Button);
          if (!b2?.clickEvents?.length || !hud(node2)) continue;
          const events = b2.clickEvents.filter((e) => !/^playSound$/i.test(e.handler));
          const id = [node2.name, ...events.map((e) => e.handler), node2, ...(node2.children || []).filter((c) => c.activeInHierarchy)].flatMap((x) => typeof x === "string" ? [x] : (x?._components || []).flatMap((c) => [c.spriteFrame?.name, c.string])).filter(Boolean).map(clean).join(" ");
          if (!/help|assist|support|aid|huzhu|bangzhu|지원|도움|帮助|互助/i.test(id)) continue;
          if (other.test(id) || /(?:help|assist|aid|support)(?:me|request|info|rule|center)/i.test(id)) continue;
          const quick = /^(?:on)?(?:click)?(?:helpall|assistall|onekeyhelp|quickhelp|allhelp)(?:btn)?(?:click)?$/i.test(clean(events[0]?.handler));
          if (!help.test(id) && !quick || events.length !== 1 || !events[0].handler || /^(?:on)?(?:click)?(?:guild|alliance)(?:btn)?(?:click)?$/i.test(clean(events[0].handler))) {
            hints.push(id.slice(0, 85));
            continue;
          }
          matches.push({ node: node2, b: b2 });
        }
        if (!matches.length) {
          pressed = null;
          message = hints.length ? "버튼 미확인 · " + hints.slice(0, 2).join(" / ") : "표시 대기";
          return;
        }
        if (matches.length !== 1) {
          message = "후보 여러 개 · 보류";
          return;
        }
        const { node, b } = matches[0];
        if (b.enabled === false || b.enabledInHierarchy === false || b.interactable === false) {
          pressed = null;
          message = "비활성";
          return;
        }
        if (pressed === node && now < retryAt) {
          message = "다음 지원 대기";
          return;
        }
        pressed = node;
        retryAt = now + 5e3;
        env.cc.Component.EventHandler.emitEvents(b.clickEvents, { target: node, currentTarget: node });
        count++;
        message = "클릭 전송";
        return true;
      } catch {
        message = "버튼 확인 실패";
      }
    }
    return { scan, status: () => "길드 지원 · 클릭 " + count + "회 · " + message };
  }

  // src/features/auto-service/events.js
  var visible2 = (n) => n?.activeInHierarchy && n.isValid !== false;
  var components = (n) => n?._components || [];
  var lines = (n) => components(n).flatMap((c) => typeof c?.string === "string" ? [c.string.replace(/<[^>]+>/g, "").trim()].filter(Boolean) : []);
  var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var claim = /^(?:일괄\s*수령|모두\s*받기|전체\s*수령|수령(?:하기)?|보상\s*받기|받기|무료\s*받기|claim(?: all)?|collect(?: all)?|领取|一键领取|受け取る)$/i;
  var excluded = /구매|결제|광고|충전|₩|\$|purchase|watch ad/i;
  function readClaims(env, root, excludedNodes = /* @__PURE__ */ new Set()) {
    const found = [];
    for (const node of sceneNodes(env, root)) {
      if (excludedNodes.has(node)) continue;
      const button2 = node.getComponent?.(env.cc.Button);
      if (!button2 || button2.enabled === false || button2.interactable === false || button2.enabledInHierarchy === false) continue;
      const words2 = sceneNodes(env, node).flatMap(lines);
      if (!words2.some((w) => claim.test(w)) || words2.some((w) => excluded.test(w))) continue;
      const row = node.parent;
      const local = row && row !== root ? sceneNodes(env, row) : [];
      const single = local.filter((n) => n.getComponent?.(env.cc.Button)).length === 1;
      const items = single ? local.flatMap((n) => components(n).flatMap((c) => {
        const item = c?._itemData ?? c?.itemData;
        const name = item?.name ?? item?.itemName;
        if (typeof name !== "string" || !name.trim()) return [];
        const qty = Number(item.count ?? item.num);
        return [name + (qty > 0 ? " × " + qty : "")];
      })) : [];
      found.push([...new Set(items)].join(", ") || "수령 가능 · 아이템명 미확인");
    }
    return found;
  }
  async function inspectEvents(env, signal, report, update, pause2 = wait) {
    const cc = env.cc, nav = env.TOPWAR_NAV;
    const check = () => signal.throwIfAborted();
    const find = () => sceneNodes(env).flatMap(components).find((c) => cc.js?.getClassName?.(c) === "ActivityComponent");
    const poll = async (fn, n = 30) => {
      for (let i = 0; i < n; i++) {
        check();
        const v = fn();
        if (v) return v;
        await pause2(150);
      }
      check();
      return null;
    };
    const entries = sceneNodes(env).filter((n) => n.name === "IconActivityRegular");
    const button2 = entries.length === 1 && entries[0].getComponent?.(cc.Button);
    if (find() || !button2?.clickEvents?.length || button2.interactable === false) {
      update("일반 이벤트 입구 미확인", "조사 불가");
      return;
    }
    check();
    cc.Component.EventHandler.emitEvents(button2.clickEvents, button2);
    const panel = await poll(find, 60);
    if (!panel) throw Error("이벤트 창 열기 시간 초과");
    const results = [];
    const publish = () => update(
      results.map((r) => "• " + r.name + " · " + r.status).join("\n") || "이벤트 목록 확인 중",
      results.flatMap((r) => r.claims.map((v) => r.name + " · " + v)).join("\n") || "수령 가능 버튼 미확인"
    );
    try {
      const links = await poll(() => {
        const group = panel._toggleHandlerByActivityId;
        const pairs = group instanceof Map ? [...group] : Object.entries(group || {});
        const active = pairs.filter(([, v]) => visible2(v?.toggleComponent?.node));
        return active.length ? active : null;
      });
      if (!links) {
        update("이벤트 목록 미확인", "조사 불가");
        return;
      }
      const tabs = new Set(links.flatMap(([, v]) => sceneNodes(env, v.toggleComponent.node)));
      for (const [id, link] of links) {
        check();
        if (find() !== panel) throw Error("이벤트 화면 변경");
        const toggle = link.toggleComponent;
        const nodes = sceneNodes(env, toggle.node);
        const name = nodes.flatMap(lines).find((v) => v.length <= 50 && /[가-힣A-Za-z一-龥]/.test(v) && !/남음|종료까지/.test(v)) || "이벤트 #" + id;
        const dot = nodes.some((n) => /red[_-]?(dot|point)|reddotnode/i.test(n.name));
        const row = { name, claims: [], status: dot ? "알림 · 상세 미확인" : "상세 미확인" };
        results.push(row);
        publish();
        report("이벤트 " + results.length + "/" + links.length + " · " + name);
        if (!visible2(toggle.node) || toggle.interactable === false) continue;
        const selected = () => String(panel._curShowActivityId) === String(id);
        if (!selected()) {
          if (typeof toggle.check === "function") toggle.check();
          else toggle.isChecked = true;
          if (!await poll(selected, 12)) continue;
        }
        await pause2(550);
        check();
        if (!selected() || find() !== panel) continue;
        const body = sceneNodes(env, panel.node).filter((n) => !tabs.has(n));
        const text2 = body.flatMap(lines);
        if (text2.some((v) => /^(?:이벤트 종료|이벤트가 종료되었습니다\.?|진행 예정|종료됨|event ended|coming soon)$/i.test(v))) {
          row.status = "종료 또는 예정";
          publish();
          continue;
        }
        row.claims = readClaims(env, panel.node, tabs);
        row.status = row.claims.length ? "수령 가능 버튼 " + row.claims.length + "개" : dot ? "알림 있음 · 수령 여부 미확인" : "수령 버튼 미확인";
        publish();
      }
    } finally {
      if (!signal.aborted && find() === panel) {
        if (typeof panel.close === "function") panel.close();
        else if (panel.node?.name && sceneNodes(env).filter((n) => n.name === panel.node.name).length === 1)
          await nav.closeSalePanelByName?.(panel.node.name, { timeout: 3e3 });
        if (!await poll(() => !find(), 20)) throw Error("이벤트 창 닫기 미확인");
      }
    }
  }

  // src/features/auto-service/checks.js
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var labels2 = (n) => sceneNodes({}, n).flatMap((x) => (x._components || []).map((c) => c.string).filter((v) => typeof v === "string"));
  var unique2 = (list) => list.length === 1 ? list[0] : null;
  async function move(env, state, signal) {
    signal.throwIfAborted();
    const nav = env.TOPWAR_NAV;
    if (nav.detect?.()?.state !== state) {
      const result = await nav.goto(state, { timeout: 15e3 });
      signal.throwIfAborted();
      if (!result?.ok) throw Error(state + " 이동 실패");
    }
  }
  async function close(env, node, signal) {
    signal.throwIfAborted();
    const live = () => sceneNodes(env).filter((n) => n.name === node.name);
    if (!live().includes(node)) return;
    if (unique2(live()) !== node) throw Error("창 식별 실패");
    await env.TOPWAR_NAV.closeSalePanelByName(node.name, { timeout: 3e3 });
    if (live().includes(node)) throw Error(node.name + " 닫기 실패");
  }
  async function shop(env, signal, report, pause2 = sleep) {
    await move(env, "BASE", signal);
    const cc = env.cc;
    const panels = () => sceneNodes(env).filter((n) => /^(?:Mall|Store|Shop|ShopMain|MallMain|StoreMain|MainShop|MainMall|MainStore)(?:Panel|View|UI)$/i.test(n.name) && /shop|mall|store/i.test(n.name));
    if (panels().length) throw Error("기존 상점 창 열림");
    const allowedShop = sceneNodes(env).filter((n) => {
      const control = n.getComponent?.(cc.Button);
      if (!control?.clickEvents?.length || control.interactable === false || control.enabled === false || control.enabledInHierarchy === false) return false;
      return !/guild|alliance|buy|pay|charge|gift|purchase|vip|quest/i.test([n.name, ...control.clickEvents.map((e) => e.handler)].join(" "));
    });
    const shopIds = allowedShop.filter((n) => /^(?:btn|icon)?(?:shop|store|mall)(?:btn|icon)?$/i.test(n.name));
    const entry = unique2(shopIds.length ? shopIds : allowedShop.filter((n) => labels2(n).some((v) => /^상점$/.test(v.trim()))));
    if (!entry) return "상점 입구 미확인";
    const b = entry.getComponent(cc.Button);
    signal.throwIfAborted();
    cc.Component.EventHandler.emitEvents(b.clickEvents, b);
    for (let i = 0; i < 30 && !panels().length; i++) {
      await pause2(150);
      signal.throwIfAborted();
    }
    const root = unique2(panels());
    if (!root) throw Error("상점 화면 미확인");
    try {
      await pause2(450);
      signal.throwIfAborted();
      const groups = /* @__PURE__ */ new Map();
      for (const n of sceneNodes(env, root).reverse()) {
        const t = n.getComponent?.(cc.Toggle);
        if (!t || t.interactable === false || t.enabled === false || !/tab|toggle|category|menu/i.test(n.name + " " + n.parent?.name)) continue;
        const group = t.toggleGroup || n.parent;
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(t);
      }
      const tabs = unique2([...groups.values()].filter((g) => g.length > 1 && g.some((t) => t.isChecked)));
      if (!tabs) return "탭 미확인 · 현재 화면 수령 버튼 " + readClaims(env, root).length + "개";
      const excluded2 = new Set(tabs.flatMap((t) => sceneNodes(env, t.node)));
      const results = [];
      for (const [i, t] of tabs.entries()) {
        signal.throwIfAborted();
        if (unique2(panels()) !== root || !sceneNodes(env, root).includes(t.node)) throw Error("상점 화면 변경");
        const name = labels2(t.node).find((v) => v.trim() && v.length < 30) || "탭 " + (i + 1);
        report(name + " 확인 중");
        if (!t.isChecked) {
          if (t.check) t.check();
          else t.isChecked = true;
        }
        await pause2(650);
        signal.throwIfAborted();
        if (unique2(panels()) !== root) throw Error("상점 화면 변경");
        const items = t.isChecked ? readClaims(env, root, excluded2) : null;
        results.push(name + " " + (!items ? "탭 미확인" : items.length ? items.length + "건 " + items.join(", ") : "수령 버튼 없음"));
      }
      return results.join(" · ");
    } finally {
      if (!signal.aborted) await close(env, root, signal);
    }
  }
  function checkTask(name, run) {
    let controller, state = { enabled: false, count: 0, unconfirmed: 0, message: "대기" };
    return {
      name,
      inspection: true,
      state: () => ({ ...state }),
      off() {
        controller?.abort();
        state.enabled = false;
      },
      on() {
        controller = new AbortController();
        const { signal } = controller;
        state = { ...state, enabled: true, idle: false, message: "확인 중" };
        const report = (text2) => {
          if (!signal.aborted) state.message = text2;
        };
        Promise.resolve().then(() => {
          signal.throwIfAborted();
          return run(signal, report);
        }).then((text2) => {
          if (signal.aborted) return;
          report(text2);
          state.idle = true;
        }).catch((e) => {
          if (!signal.aborted) {
            report(e.message);
            state.enabled = false;
          }
        });
      }
    };
  }

  // src/features/auto-service/vein.js
  var visible3 = (n) => n?.activeInHierarchy === true && n.isValid !== false;
  var comps = (n) => n?._components || [];
  var text = (n) => comps(n).flatMap((c) => typeof c?.string === "string" ? [c.string.replace(/<[^>]+>|\s/g, "")] : []).filter(Boolean);
  var sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var kind = (env, c) => env.cc.js?.getClassName?.(c) || "";
  var iconKey = (c) => c.key || [c._data?.showUIType, c._data?.icon, c.icon?.spriteFrame?.name].filter(Boolean).join("|");
  var mineIcon = /초능력광맥|(?:enigma|psionic|superpower|power|special|realm|domain|beast|energy|ability|crystal|psychic).{0,24}(?:mine|mining|vein|ore|treasure)|(?:mine|vein).{0,15}enigma|orevein|minevein/i;
  var guild = /guild|alliance|길드|연맹/i;
  function guildControl(env, n) {
    return !!ancestor(n, (p) => {
      const b = p.getComponent?.(env.cc.Button);
      return guild.test(p.name) || text(p).some((t) => /^(길드|연맹)$/.test(t)) || b?.clickEvents?.some((e) => guild.test(e.handler) || guild.test(e.component));
    }, 3);
  }
  function hitsGuild(env, x, y) {
    const size = env.cc.view?.getVisibleSize?.();
    if (!size) return false;
    const origin = env.cc.view.getVisibleOrigin?.() || { x: 0, y: 0 };
    const point = { x: origin.x + size.width * x, y: origin.y + size.height * (1 - y) };
    return sceneNodes(env).some((n) => {
      if (!n.getBoundingBoxToWorld || !(n.getComponent?.(env.cc.Button) || text(n).some((t) => /^(길드|연맹)$/.test(t)))) return false;
      if (!guildControl(env, n)) return false;
      const box = n.getBoundingBoxToWorld();
      return point.x >= box.x - 8 && point.x <= box.x + box.width + 8 && point.y >= box.y - 8 && point.y <= box.y + box.height + 8;
    });
  }
  var activity = (c) => typeof c?.onBtnClick === "function" && (c._activityId || c._data?.showUIType || c._data?.icon);
  function candidate(env, n) {
    const c = comps(n).find((c2) => typeof c2?.onBtnClick === "function" && (kind(env, c2) === "NWorldUIActBtn" || activity(c2)));
    if (c) return guild.test(iconKey(c)) || guildControl(env, n) ? null : c;
    const b = button(env, n);
    if (!b) return;
    const event = b.clickEvents[0];
    if (!/open|click|enter|show|jump/i.test(event.handler)) return;
    const sprite = sceneNodes(env, n).flatMap(comps).map((x) => x.spriteFrame?.name || x.spriteFrame?._name).filter(Boolean).slice(0, 3);
    const key = [event.component, event.handler, n.name, ...sprite].join("|");
    if (guild.test(key) || guildControl(env, n) || !sprite.length && !mineIcon.test(key)) return;
    return { node: n, key, onBtnClick: () => press(env, n) };
  }
  var title = "초능력광맥";
  var countPattern = /^(?:영역보물찾기)?([0-6])\/6$/;
  function ancestor(n, fn, limit = 7) {
    for (let p = n; p && limit--; p = p.parent) if (fn(p)) return p;
  }
  function button(env, n) {
    const b = n?.getComponent?.(env.cc.Button);
    return b && b.enabled !== false && b.interactable !== false && b.enabledInHierarchy !== false && b.clickEvents?.length === 1 && !/attack|buy|purchase|gem|speedup|recall/i.test(b.clickEvents[0].handler || "") ? b : null;
  }
  function press(env, node) {
    const b = button(env, node);
    if (!visible3(node) || !b || guildControl(env, node)) throw Error("버튼 상태 변경");
    env.cc.Component.EventHandler.emitEvents(b.clickEvents, { target: node, currentTarget: node });
  }
  function observeVein(env) {
    const nodes = sceneNodes(env), entries = [], icons = [], cache = /* @__PURE__ */ new Map();
    for (const n of nodes) {
      const entry = candidate(env, n);
      if (entry && (!entry.key || iconKey(entry) === learned || mineIcon.test(entry.key))) icons.push(entry);
      for (const word of text(n)) {
        const e = { n, word };
        entries.push(e);
        for (let p = n, i = 0; p && i < 9; p = p.parent, i++) {
          if (!cache.has(p)) cache.set(p, []);
          cache.get(p).push(e);
        }
      }
    }
    const at = (p) => cache.get(p) || [];
    const has = (p, word) => at(p).some((e) => e.word === word);
    const label = (w) => entries.find((e) => e.word === w)?.n;
    const panelFor = (n) => ancestor(n, (p) => comps(p).some((c) => c?.ownerDialogFrame && typeof c.close === "function") || /(?:Panel|Popup|Pop|Dialog)(?:New)?$/i.test(p.name));
    const panel = panelFor(label(title)) || ancestor(label(title), (p) => has(p, "월드광맥") && has(p, "내광맥")) || panelFor(label("월드광맥"));
    const header = entries.find((e) => e.word.includes("영역보물찾기"));
    let used = null;
    if (header) {
      for (let p = header.n, i = 0; p && i < 4; i++, p = p.parent) {
        const nearby = at(p);
        if (nearby.some((e) => /^행군/.test(e.word)) && !header.word.match(countPattern)) break;
        if (nearby.some((e) => /^(?:영역보물찾기)?6\/6$/.test(e.word))) {
          used = 6;
          break;
        }
        const ratios = nearby.map((e) => e.word.match(countPattern)).filter(Boolean);
        if (!ratios.length && nearby.length <= 5) {
          const assembled = nearby.map((e) => e.word).reverse().join("").match(countPattern);
          if (assembled) ratios.push(assembled);
        }
        if (ratios.length === 1) {
          used = Number(ratios[0][1]);
          break;
        }
        if (ratios.length > 1) break;
      }
    }
    const rows = [];
    if (panel) for (const item of at(panel).filter((e) => e.word === "이동")) {
      const go = ancestor(item.n, (n) => button(env, n), 4);
      const row = ancestor(item.n, (p) => p !== panel && at(p).filter((e) => e.word === "이동").length === 1 && has(p, "채굴가능") && at(p).some((e) => /\d+:\d\d:\d\d/.test(e.word)), 7);
      if (!go || !row) continue;
      const words2 = at(row).map((e) => e.word);
      const duration = words2.join(" ").match(/(\d+):(\d\d):(\d\d)/);
      const seconds2 = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
      if (seconds2 <= 0) continue;
      const key = words2.filter((w) => !w.includes(":") && !/^(移动|이동|채굴가능)$/.test(w)).sort().join("|") + ":" + Math.round((Date.now() / 1e3 + seconds2) / 10);
      rows.push({ go, seconds: seconds2, key });
    }
    const mine = entries.filter((e) => e.word === "채굴하기");
    const popup = mine.length === 1 && ancestor(mine[0].n, (p) => at(p).some((e) => /발견한광맥|초능력.*광맥|채굴종료후획득가능/.test(e.word)));
    const dig = popup && ancestor(mine[0].n, (n) => button(env, n), 4);
    const tab = ancestor(label("월드광맥"), (p) => env.cc.Toggle && p.getComponent?.(env.cc.Toggle) || button(env, p), 5);
    return {
      icons,
      used,
      header: !!header,
      panel,
      tab,
      rows: rows.sort((a, b) => b.seconds - a.seconds),
      dig,
      popup: popup && (panelFor(mine[0].n) || popup),
      short: entries.some((e) => /광맥잔여시간부족/.test(e.word)),
      full: entries.some((e) => /(영역보물찾기|이벤트대열).*(가득|한도|부족|최대)/.test(e.word))
    };
  }
  function createVeinTask(env, busy, read = () => observeVein(env), pause2 = sleep2) {
    let generation = 0, locked = false;
    const state = { enabled: false, idle: false, waiting: 0, count: 0, unconfirmed: 0, message: "대기", used: null, skipped: 0, info: "" };
    const skipped = /* @__PURE__ */ new Map();
    function off(reason = "중지") {
      generation++;
      if (state.waiting) {
        state.unconfirmed++;
        state.waiting = 0;
      }
      state.enabled = false;
      state.message = reason;
    }
    function rememberControl(role, node) {
      const event = button(env, node)?.clickEvents?.[0];
      if (!event) return;
      const signature = [node.parent?.name, node.name, event.component, event.handler].filter(Boolean).join("/").slice(0, 120);
      state.controlIds = { ...state.controlIds, [role]: signature };
    }
    async function run(id) {
      const guard = () => {
        if (id !== generation || !state.enabled) throw Error("중지");
        if (busy()) throw Error("다른 자동화 실행 중");
      };
      async function until(fn, n = 32) {
        for (let i = 0; i < n; i++) {
          guard();
          const v = read();
          if (fn(v)) return v;
          await pause2(170);
        }
        guard();
        return null;
      }
      async function close2(root) {
        if (!root || !visible3(root)) return;
        guard();
        const owner = ancestor(root, (p) => comps(p).some((c) => c?.ownerDialogFrame && typeof c.close === "function"));
        const closer = comps(owner).find((c) => c?.ownerDialogFrame && typeof c.close === "function");
        if (closer) closer.close();
        else if (env.TOPWAR_NAV?.closeSalePanelByName && /Panel|Pop|Dialog/.test(root.name))
          await env.TOPWAR_NAV.closeSalePanelByName(root.name, { timeout: 2e3 });
        if (!await until(() => !visible3(root), 12)) throw Error("광맥 창 닫기 미확인");
      }
      function finish(message) {
        state.message = message;
        state.idle = true;
      }
      try {
        guard();
        if (locked) throw Error("이전 파견 미확인 · 중복 파견 차단");
        if (env.TOPWAR_NAV?.detect?.()?.state !== "WORLD") {
          const result = await env.TOPWAR_NAV?.goto?.("WORLD", { timeout: 15e3 });
          guard();
          if (!result?.ok) throw Error("월드 이동 실패");
        }
        for (const [k, t] of skipped) if (t < Date.now()) skipped.delete(k);
        for (let step = 0; step < 12; step++) {
          guard();
          let v = read();
          if (v.used == null && !v.panel && v.header) {
            v = await until((x) => x.used != null, 6) || read();
          }
          state.used = v.used;
          if (v.used === 6 || v.full) return finish("영역 보물찾기 6/6 · 파견 한도 도달");
          if (!v.panel) {
            const matched = v.icons.filter((c) => learned && iconKey(c) === learned);
            const direct = v.icons.filter((c) => !c.key && mineIcon.test(iconKey(c)));
            const candidates = matched.length ? matched : direct.length ? direct : v.icons.filter((c) => mineIcon.test(iconKey(c)));
            state.info = v.icons.map(iconKey).filter(Boolean).slice(0, 6).join("\n").slice(0, 500);
            if (candidates.length === 1) {
              state.message = "광맥 아이콘 클릭 · 목록 확인 중";
              guard();
              if (guild.test(iconKey(candidates[0])) || guildControl(env, candidates[0].node)) return finish("길드 버튼 제외");
              try {
                candidates[0].onBtnClick();
              } catch {
                state.message = "아이콘 호출 실패 · 화면 확인 중";
              }
              v = await until((x) => x.panel, 18);
            } else v = null;
            if (!v) {
              guard();
              v = read();
              if (!v.panel) {
                state.message = "광맥 아이콘 화면 검색 중";
                const click = await clickVisibleVein(env, guard);
                guard();
                if (click !== "clicked") return finish("광맥 아이콘 확인 대기 · 내부 후보 " + candidates.length + "개 · " + click);
                state.message = "광맥 화면 클릭 · 목록 확인 중";
                v = await until((x) => x.panel);
                if (!v) throw Error("광맥 화면 클릭 후 목록 미확인");
              }
            }
          }
          await pause2(350);
          guard();
          v = read();
          if (!v.panel) throw Error("광맥 목록 변경");
          if (v.tab && !guildControl(env, v.tab)) {
            const toggle = env.cc.Toggle && v.tab.getComponent?.(env.cc.Toggle);
            if (toggle && !toggle.isChecked && toggle.interactable !== false) {
              if (typeof toggle.check === "function") toggle.check();
              else toggle.isChecked = true;
            } else if (!toggle && !v.rows.length) press(env, v.tab);
          }
          const list = await until((x) => x.panel && x.rows.length, 10);
          if (list?.full || list?.used === 6) {
            state.used = 6;
            await close2(list.panel);
            return finish("영역 보물찾기 6/6 · 파견 한도 도달");
          }
          const available = list?.rows.filter((r) => !skipped.has(r.key)) || [];
          const row = available[0];
          if (!row) {
            await close2(v.panel);
            return finish("채굴 가능한 광맥 없음");
          }
          state.message = "월드 광맥 이동 · " + row.seconds + "초 남음";
          guard();
          rememberControl("이동", row.go);
          press(env, row.go);
          const target = await until((x) => x.dig && !x.panel && !x.short, 55);
          if (!target) throw Error("광맥 채굴하기 버튼 미확인");
          const before = target.used ?? list?.used ?? state.used;
          const first = before == null;
          if (before === 6 || target.full) {
            await close2(target.popup);
            return finish("영역 보물찾기 가득 참");
          }
          guard();
          state.waiting = 1;
          locked = true;
          state.message = first ? "첫 파견 · 1/6 확인 중" : "채굴 파견 확인 중";
          rememberControl("채굴", target.dig);
          press(env, target.dig);
          const expected = first ? 1 : before + 1;
          const result = await until((x) => x.short || x.full || x.used === expected, 50);
          if (!result) throw Error(first ? "첫 채굴 요청 후 1/6 미확인 · 추가 파견 중지" : "영역 보물찾기 증가 미확인 · 재시도 차단");
          state.waiting = 0;
          locked = false;
          skipped.set(row.key, Date.now() + row.seconds * 1e3);
          if (result.short) {
            state.skipped++;
            state.message = "광맥 잔여시간 부족 · 건너뜀";
          } else if (!result.full) {
            state.count++;
            state.used = result.used;
            state.message = "채굴 파견 확인";
          }
          if (result.popup) await close2(result.popup);
          if (result.short && !await until((x) => !x.short, 24)) throw Error("시간 부족 안내 종료 미확인");
          if (result.full || result.used === 6) return finish("영역 보물찾기 6/6 · 파견 한도 도달");
          if (available.length === 1) return finish("광맥 목록 처리 완료");
          await pause2(450);
        }
        finish("광맥 점검 횟수 한도 도달");
      } catch (e) {
        if (id === generation) off(e.message);
      }
    }
    return { name: "초능력 광맥", state: () => ({ ...state }), off, on() {
      if (state.enabled) return;
      Object.assign(state, { enabled: true, idle: false, message: "광맥 확인 중", info: "" });
      return run(++generation);
    } };
  }
  var storageKey = "TOPWAR_VEIN_ICON_V1";
  var learned = "";
  function learnVeinIcon(env) {
    try {
      learned = env.localStorage?.getItem(storageKey) || "";
    } catch {
    }
    let pending = null;
    const hooks = /* @__PURE__ */ new Map();
    const scan = () => {
      const buttons = /* @__PURE__ */ new Set();
      let opened = false;
      for (const n of sceneNodes(env)) {
        if (pending && text(n).includes(title)) opened = true;
        if (!n.on) continue;
        const c = candidate(env, n);
        if (c && iconKey(c)) {
          buttons.add(n);
          if (hooks.has(n)) continue;
          const remember = () => {
            const entry = candidate(env, n);
            if (entry) pending = { key: iconKey(entry), at: Date.now() };
          };
          n.on("click", remember);
          hooks.set(n, remember);
        }
      }
      for (const [c, fn] of hooks) if (!buttons.has(c)) {
        c.off?.("click", fn);
        hooks.delete(c);
      }
      if (pending && Date.now() - pending.at > 4e3) pending = null;
      if (pending && opened && observeVein(env).panel) {
        learned = pending.key;
        pending = null;
        try {
          env.localStorage?.setItem(storageKey, learned);
        } catch {
        }
      }
    };
    const timer2 = env.setInterval(scan, 1500);
    return () => {
      env.clearInterval(timer2);
      for (const [c, fn] of hooks) c.off?.("click", fn);
    };
  }
  function veinPoints({ width: w, height: h, data }) {
    const points = [];
    const gold = (r, g, b) => r > 172 && g > 108 && r > b + 83 && g > b + 38 && r >= g - 10;
    const blue = (r, g, b) => b > 145 && g > 83 && b > r + 55 && b > g + 12;
    const ember = (r, g, b) => r > 165 && r > g + 40 && g > b + 28 && g > 56;
    const dark = (r, g, b) => r < 100 && g < 105 && b < 120;
    const hit = (x, y, test) => {
      const i = 4 * (Math.round(y) * w + Math.round(x));
      return data[i + 3] > 140 && test(data[i], data[i + 1], data[i + 2]);
    };
    for (let y = Math.floor(h * 0.5); y < h * 0.88; y += 2) for (let x = 10; x < w - 10; x += 2) {
      if (!hit(x, y, gold)) continue;
      for (let r = Math.max(8, Math.floor(Math.min(w, h) * 0.017)); r <= Math.min(w, h) * 0.105; r += 2) {
        const cy = y + 0.53 * r;
        if (x < r || x + r >= w || cy + r >= h || cy > h * 0.84) continue;
        const sample = (a, b, test) => hit(x + a * r, cy + b * r, test);
        const patch = (a, b, test) => {
          let n = 0;
          for (const dx of [-0.12, 0, 0.12]) for (const dy of [-0.13, 0, 0.13]) if (sample(a + dx, b + dy, test)) n++;
          return n;
        };
        const yellow = patch(0, -0.5, gold);
        if (yellow < 5 || patch(0, -0.22, gold) < 2) continue;
        const cyan = patch(-0.43, 0.08, blue) + patch(-0.32, 0.32, blue);
        if (cyan < 5) continue;
        const orange = patch(0.46, 0.23, ember) + patch(0.56, 0.07, ember);
        if (orange < 2) continue;
        const shade = patch(0.43, -0.13, dark) + patch(0, 0.48, dark);
        if (shade < 4) continue;
        const score = yellow + cyan + orange + shade;
        const other2 = points.find((p) => Math.hypot(p.x - x, p.y - cy) < Math.max(p.r, r));
        const match = { x, y: cy, r, score };
        if (!other2) points.push(match);
        else if (score > other2.score) Object.assign(other2, match);
      }
    }
    return points;
  }
  async function clickVisibleVein(env, guard) {
    const canvas = env.document?.querySelector?.("canvas");
    const director = env.cc?.director, after = env.cc?.Director?.EVENT_AFTER_DRAW;
    if (!canvas?.width || !canvas.height || !env.TOPWAR?.clickCanvasRatio) return "게임 화면 연결 미확인";
    const image = await new Promise((resolve) => {
      let ended = false;
      const timer2 = setTimeout(() => {
        ended = true;
        resolve(null);
      }, 1300);
      const capture = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer2);
        try {
          const temp = env.document.createElement("canvas");
          const scale = Math.min(1, 1100 / Math.max(canvas.width, canvas.height));
          temp.width = Math.round(canvas.width * scale);
          temp.height = Math.round(canvas.height * scale);
          const ctx = temp.getContext("2d");
          ctx.drawImage(canvas, 0, 0, temp.width, temp.height);
          resolve(ctx.getImageData(0, 0, temp.width, temp.height));
        } catch {
          resolve(null);
        }
      };
      if (after && director?.once) director.once(after, capture);
      else capture();
    });
    guard();
    if (!image) return "화면 읽기 실패";
    const points = veinPoints(image);
    if (points.length !== 1) return "화면 후보 " + points.length + "개";
    if (env.TOPWAR_NAV?.detect?.()?.state !== "WORLD") return "월드 화면 변경";
    const { x, y, r } = points[0];
    let red = 0;
    for (let dy = -r; dy < -0.36 * r; dy++) for (let dx = 0.36 * r; dx < 1.1 * r; dx++) {
      const i = 4 * (Math.round(y + dy) * image.width + Math.round(x + dx));
      const d = image.data;
      if (d[i] > 165 && d[i + 1] < 105 && d[i + 2] < 90 && d[i] - d[i + 1] > 95) red++;
    }
    if (red < Math.max(4, r * r * 0.025)) return "광맥 알림 없음";
    if (hitsGuild(env, x / image.width, y / image.height)) return "길드 버튼 제외";
    const rect = canvas.getBoundingClientRect();
    const top = env.document.elementFromPoint?.(rect.left + rect.width * x / image.width, rect.top + rect.height * y / image.height);
    if (top && top !== canvas) return "광맥 아이콘이 다른 창에 가려짐";
    return env.TOPWAR.clickCanvasRatio(x / image.width, y / image.height) ? "clicked" : "게임 클릭 실패";
  }

  // src/features/auto-service/march-diagnostic.js
  var wanted = /march|state|status|type|action|target|gather|collect|resource|resId|load|amount|speed|time|duration|start|end|arrival|return|rally|team|hero|army|unit|troop|monster|level|queue|slot|point|tile|pos|coord|task|mission|mine|battle|hunt|^([xy]|t[xy]|id|num|count|mode|kind|data|info|extra)$/i;
  var sensitive = /^__|token|session|secret|password|auth|cookie|credential|user|owner|player|uid|pid|name|avatar|chat|account|device|alliance|guild|email|phone|signature/i;
  function marchFields(source) {
    const fields = /* @__PURE__ */ Object.create(null), seen = /* @__PURE__ */ new Set();
    let budget = 350, count = 0;
    function visit(obj, path, depth) {
      if (!obj || typeof obj !== "object" || seen.has(obj) || depth > 4) return;
      seen.add(obj);
      for (const key of Object.keys(obj)) {
        if (--budget < 0 || count >= 60) return;
        if (key.length > 48 || sensitive.test(key) || !(wanted.test(key) || depth && /^\d+$/.test(key))) continue;
        const value = Object.getOwnPropertyDescriptor(obj, key)?.value;
        const label = path ? path + "." + key : key;
        if (typeof value === "object") {
          visit(value, label, depth + 1);
          continue;
        }
        if (typeof value === "boolean" || Number.isFinite(value) || typeof value === "string" && /^[\w .:+/-]{1,60}$/.test(value)) {
          fields[label] = value;
          count++;
        }
      }
    }
    try {
      visit(source, "", 0);
    } catch {
    }
    return fields;
  }
  function captureMarch(env, ui) {
    const ratio = ui?.myMarchLabel?.string?.match(/(\d+)\s*\/\s*(\d+)/);
    if (!ratio || !+ratio[2] || +ratio[1] > +ratio[2]) return null;
    const used = +ratio[1], capacity = +ratio[2];
    let world;
    try {
      world = env.TOPWAR?.mapCtrl?.()?.getWorldMapDataInstance?.();
    } catch {
    }
    const groups = { own: world?.model?.myMarch, world: world?.marches };
    const lookup = (table, id) => {
      if (!table) return;
      if (table instanceof Map) return table.get(id) ?? table.get(String(id)) ?? (Number.isSafeInteger(+id) && String(+id) === String(id) ? table.get(+id) : void 0);
      return Object.getOwnPropertyDescriptor(table, String(id))?.value;
    };
    const rows = [], seen = /* @__PURE__ */ new Set();
    function add(id, cell) {
      const key = String(id);
      if (!id || key === "0" || seen.has(key) || rows.length >= used) return;
      seen.add(key);
      const labels4 = /* @__PURE__ */ new Set(), icons = /* @__PURE__ */ new Set(), sources = {};
      if (cell) {
        for (const node of sceneNodes(env, cell.node)) for (const c of node._components || []) {
          const text2 = typeof c?.string === "string" && c.string.replace(/<[^>]+>/g, "").trim();
          if (text2 && labels4.size < 12) labels4.add(text2.slice(0, 64));
          const icon = c?.spriteFrame?.name ?? c?.spriteFrame?._name;
          if (typeof icon === "string" && icons.size < 8) icons.add(icon.slice(0, 64));
        }
        try {
          sources.cell = marchFields(cell.getMarchInfo?.(id));
        } catch {
          sources.cell = {};
        }
      }
      for (const [name, table] of Object.entries(groups)) {
        const entry = lookup(table, id);
        if (entry && typeof entry === "object") sources[name] = marchFields(entry);
      }
      rows.push({ id: key, labels: [...labels4], icons: [...icons], sources });
    }
    for (const cell of ui.cells || []) if (cell?.node?.activeInHierarchy) add(cell._marchId, cell);
    const own = groups.own;
    if (rows.length < used && own && !Array.isArray(own)) {
      for (const id of own instanceof Map ? own.keys() : Object.keys(own)) {
        if (rows.length >= used) break;
        if (lookup(groups.world, id)) add(id);
      }
    }
    const withData = rows.filter((r) => Object.values(r.sources).some((x) => Object.keys(x).length)).length;
    return { at: (/* @__PURE__ */ new Date()).toISOString(), used, capacity, rows, missing: used - withData };
  }
  function diagnosticText(snapshot) {
    if (!snapshot) return "월드 대열 확인 대기";
    const lines2 = [new Date(snapshot.at).toLocaleTimeString("ko-KR") + " · 출정 " + snapshot.used + "/" + snapshot.capacity + " · 내부 정보 미확인 " + snapshot.missing + "개"];
    for (const [i, r] of snapshot.rows.entries()) {
      lines2.push("", i + 1 + ". 행군 ID " + r.id, "화면  " + (r.labels.join(" / ") || "미확인"));
      if (r.icons.length) lines2.push("아이콘  " + r.icons.join(", "));
      const shown = /* @__PURE__ */ new Map();
      for (const [source, fields] of Object.entries(r.sources)) {
        for (const [key, value] of Object.entries(fields)) {
          if (shown.get(key) === value) continue;
          shown.set(key, value);
          lines2.push(source + "." + key + " = " + value);
        }
      }
      if (!shown.size) lines2.push("내부 필드 미확인");
    }
    return lines2.join("\n");
  }
  function marchSummaryParts(snapshot) {
    if (!snapshot) return [];
    const header = "대열 진단 " + snapshot.at + " · 출정 " + snapshot.used + "/" + snapshot.capacity + " · 내부 정보 미확인 " + snapshot.missing;
    const parts2 = [];
    let page = "";
    const clean2 = (value) => String(value).replace(/(?:uid|pid|닉네임|계정|서버)\s*[:=]?\s*\S+|\d{15,}/gi, "[숨김]").slice(0, 80);
    for (const [i, row] of snapshot.rows.entries()) {
      const title2 = "대열 " + (i + 1);
      const lines2 = [title2 + " · " + row.labels.map(clean2).join(" / "), "아이콘 " + row.icons.map(clean2).join(", ")];
      const seen = /* @__PURE__ */ new Map();
      for (const [source, fields] of Object.entries(row.sources)) {
        for (const [key, value] of Object.entries(fields)) {
          if (/uid|pid|user|player|owner|guild|account|name|token|password|secret|march_?id|^id$/i.test(key) || seen.get(key) === value) continue;
          seen.set(key, value);
          lines2.push(source + "." + key + " = " + clean2(value));
        }
      }
      if (!seen.size) lines2.push("내부 필드 미확인");
      const size = lines2.reduce((n, l) => n + l.length + 1, 0);
      if (page && page.length + size > 5500) {
        parts2.push(page);
        page = "";
      }
      for (const line of lines2) {
        if (page.length + line.length + 1 > 5500) {
          parts2.push(page);
          page = title2 + " (계속)\n";
        }
        page += line + "\n";
      }
    }
    if (page || !parts2.length) parts2.push(page);
    return parts2.map((body, i) => header + " [" + (i + 1) + "/" + parts2.length + "]\n" + body);
  }

  // src/features/auto-service/monitor.js
  var received = /* @__PURE__ */ new Set();
  function recordCityReward(key) {
    received.add(key);
  }
  function labels3(node) {
    return (node._components || []).flatMap((c) => typeof c?.string === "string" ? [c.string.replace(/<[^>]*>/g, "").trim()] : []);
  }
  function marchActivity(m, now) {
    if (!m) return "";
    const left = (end) => {
      const n = Math.floor(Number(end) - now);
      if (!(n > 0 && Number.isFinite(n))) return "";
      return " · " + [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((x) => String(x).padStart(2, "0")).join(":");
    };
    if (m.returnStartTime > 0 && m.returnStartTime <= now && m.returnArriveTime > now)
      return "귀환 중" + left(m.returnArriveTime);
    if (+m.marchType === 26 && +m.marchState === 5 && m.gatherStartTime > 0 && m.gatherStartTime <= now && m.gatherSpeed > 0 && m.returnStartTime > now)
      return "채집 중" + left(m.returnStartTime);
    if (+m.autoHunt === 1) {
      const until = +m.marchType === 42 && +m.marchState === 13 ? left(m.ctnTime) : "";
      return "자동 사냥" + (until ? until + " (화면 타이머)" : "");
    }
    return "";
  }
  function readMarch(ui, dispatches = [], now = Math.floor(Date.now() / 1e3)) {
    const ratio = ui?.myMarchLabel?.string?.match(/(\d+)\s*\/\s*(\d+)/);
    if (!ratio || !+ratio[2] || +ratio[1] > +ratio[2]) return "월드 대열 확인 대기";
    const rows = ["출정 " + ratio[1] + " / " + ratio[2] + "  ·  여유 " + (ratio[2] - ratio[1])];
    const seen = /* @__PURE__ */ new Set();
    for (const cell of ui.cells || []) {
      if (!cell?.node?.activeInHierarchy || !cell._marchId || seen.has(cell._marchId) || seen.size >= +ratio[1]) continue;
      seen.add(cell._marchId);
      let info;
      try {
        info = cell.getMarchInfo?.(cell._marchId);
      } catch {
      }
      const words2 = sceneNodes({}, cell.node).flatMap(labels3);
      const action = marchActivity(info, now) || [...words2, info?.state, info?.status, info?.type, info?.marchType].find((v) => typeof v === "string" && /귀환|복귀|채집|사냥|집결|지원|주둔|공격|정찰|행군|방어|gather|hunt|return|rally|attack/i.test(v));
      const known = dispatches.find((d) => d.marchId === String(cell._marchId) && d.status === "DISPATCH_CONFIRMED");
      const coords = [info?.target_tx, info?.target_ty].every(Number.isInteger) ? "  (" + info.target_tx + ", " + info.target_ty + ")" : "";
      rows.push("대열 " + seen.size + " · " + (action || (known ? known.name + " 채집 출정" : "임무 미확인")) + coords);
    }
    if (seen.size < +ratio[1]) rows.push("상세 미확인 " + (+ratio[1] - seen.size) + "개 대열");
    return rows.join("\n");
  }
  function createMonitor(env, tasks) {
    let events = "조사 대기", claims = "조사 대기";
    let snapshot = null;
    let donation, lastMarch, account, lastUid;
    let cityOffset = 0, offsets = [];
    async function survey(signal, report, worldOnly = false) {
      signal.throwIfAborted();
      let nav = env.TOPWAR_NAV;
      for (let i = 0; !nav?.goto && i < 20; i++) {
        report("월드 이동 기능 준비 중");
        await new Promise((resolve) => setTimeout(resolve, 250));
        signal.throwIfAborted();
        nav = env.TOPWAR_NAV;
      }
      if (!nav?.goto) throw Error("월드 이동 기능을 찾지 못했습니다");
      account = null;
      lastMarch = snapshot = null;
      events = claims = "조사 대기";
      report(worldOnly ? "지도 확인 준비 · 월드 이동" : "월드 이동 · 출정 대열 확인 중");
      if (nav.detect?.()?.state !== "WORLD") {
        const moved = await nav.goto("WORLD", { timeout: 15e3 });
        signal.throwIfAborted();
        if (!moved?.ok) throw Error("월드 이동 실패");
      }
      if (worldOnly) {
        events = claims = "자동 조사 제외";
        read(true);
        return;
      }
      for (let i = 0; i < 10; i++) {
        signal.throwIfAborted();
        read(true);
        if (lastMarch && snapshot?.missing === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      signal.throwIfAborted();
      report("일반 이벤트 · 미수령 아이템 확인 중");
      await inspectEvents(env, signal, report, (list, items) => {
        events = list;
        claims = items;
      });
      signal.throwIfAborted();
      report("내 프로필 조사 중");
      const before = env.TOPWAR_SURVEY_CONTROL;
      const inspection = inspectProfile(env, nav, signal);
      const control = env.TOPWAR_SURVEY_CONTROL;
      const cancel = () => {
        if (control && control !== before) control.cancelled = true;
      };
      signal.addEventListener("abort", cancel, { once: true });
      let result;
      try {
        result = await inspection;
      } finally {
        signal.removeEventListener("abort", cancel);
      }
      signal.throwIfAborted();
      if (!result?.account) throw Error(result?.reason || "프로필 확인 불가");
      const closed = await nav.closeOwnProfile();
      signal.throwIfAborted();
      if (!closed?.ok) throw Error("프로필 닫기 실패");
      const a = result.account;
      if (!a.uid) throw Error("UID 미확인");
      if (lastUid && lastUid !== a.uid) {
        donation = null;
        offsets = tasks.map((t) => t.state().count);
        cityOffset = received.size;
      }
      lastUid = a.uid;
      account = [a.nickname || "이름 미확인", "S" + (a.server ?? "?"), "UID " + a.uid].join(" · ") + "\nLv. " + (a.level ?? "?") + " · VIP " + (a.vip ?? "?") + " · 전투력 " + (a.power?.toLocaleString() ?? "미확인");
      if (!lastMarch) throw Error("출정 대열 미확인");
    }
    const providers = /* @__PURE__ */ new Map();
    function read(capture = false) {
      const time = (/* @__PURE__ */ new Date()).toLocaleTimeString("ko-KR", { hour12: false });
      let march = "월드 대열 확인 대기";
      try {
        const nodes = sceneNodes(env);
        const donations = /* @__PURE__ */ new Set();
        let ui;
        for (const node of nodes) {
          for (const c of node._components || []) if (c?.myMarchLabel) ui = c;
          for (const line of labels3(node)) {
            if (line.length <= 90 && /기부|기증|donation/i.test(line) && /\d+\s*\/\s*\d+|\d+\s*회|기부\s*완료|donation complete/i.test(line) && !/보상|목표|랭킹|순위|연맹 전체|reward|ranking/i.test(line)) donations.add(line);
          }
        }
        if (donations.size) donation = [...donations].join("\n") + "\n마지막 확인 " + time;
        if (capture) snapshot = captureMarch(env, ui) ?? snapshot;
        march = readMarch(ui, env.TOPWAR_GATHER_FACILITY?.state()?.results);
        if (march.startsWith("출정")) lastMarch = march + "\n마지막 확인 " + time;
      } catch {
        march = "대열 조회 실패";
      }
      const rows = /* @__PURE__ */ new Map([
        ["현재 계정", account || "프로필 미확인"],
        ["부대 현황", march.startsWith("출정") ? march : [march, lastMarch].filter(Boolean).join("\n")],
        ["일반 이벤트 · 화면 기준", events],
        ["미수령 아이템 · 수령 버튼 기준", claims],
        ["보상 수령 현황 · 이번 접속", ["도시 보상  " + (received.size - cityOffset) + "건", ...tasks.map((t, i) => {
          const s = t.state();
          return t.name + "  " + (s.count - (offsets[i] || 0)) + "건 · 확인 중 " + s.waiting + " · 미확인 " + s.unconfirmed;
        })].join("\n")],
        ["기부 현황 · 화면 기록", donation || "기부 횟수가 표시된 화면 확인 대기"]
      ]);
      for (const [name, provider] of providers) {
        try {
          rows.set(name, String(provider() ?? "확인 대기"));
        } catch {
          rows.set(name, "조회 실패");
        }
      }
      return { time, rows };
    }
    return { read, survey, marchSnapshot: () => structuredClone(snapshot), register(name, provider) {
      providers.set(name, provider);
      return () => providers.delete(name);
    } };
  }

  // src/features/auto-service/service.js
  function createService(tasks, busy, clock = globalThis, survey) {
    let controller, pending, ready, once;
    let timer2 = null, current, index, due, started, baseline, selected;
    let message = "대기", results = {};
    const retryAt = /* @__PURE__ */ new Map();
    let generation = 0, waitingSince = null, runError = null;
    function stop(reason = "직접 중지") {
      if (timer2 !== null) clock.clearInterval(timer2);
      timer2 = null;
      generation++;
      pending = null;
      controller?.abort();
      const task = current;
      current = null;
      message = reason;
      if (task?.state().enabled) task.off(reason);
    }
    function advance(now, status, failed = false, uncertain = false) {
      const task = current;
      generation++;
      current = null;
      runError = null;
      waitingSince = null;
      if (task) {
        const result = results[task.name] ??= { confirmed: 0, unconfirmed: 0 };
        if (failed) {
          const hold = uncertain && task.holdOnUnconfirmed;
          retryAt.set(task, hold ? Infinity : now + 3e5);
          status += hold ? " · 재실행 보류" : " · 5분 뒤 재점검";
        }
        result.status = status;
        try {
          task.off(status);
        } catch (e) {
          result.status += " · 중지 실패 " + e.message;
        }
      }
      index = (index + 1) % selected.length;
      if (once && !index) return stop(status);
      due = now + (index ? 750 : 3e4);
      message = index ? "다음 작업 준비" : "점검 완료";
    }
    function tick() {
      if (timer2 === null) return;
      try {
        if (pending) return;
        const now = clock.Date.now();
        if (busy() || tasks.some((t) => t !== current && t.state().enabled)) {
          if (current) advance(now, "다른 작업 감지", true, true);
          else message = "다른 작업 종료 대기";
          return;
        }
        if (!ready) {
          if (now < due) return;
          const { signal } = controller;
          message = "현재 계정 조사 중";
          pending = Promise.resolve().then(() => survey(signal, (text2) => {
            if (!signal.aborted) message = text2;
          })).then(() => {
            if (signal.aborted) return;
            ready = true;
            message = selected.length ? "계정 조사 완료 · 작업 준비" : "계정 조사 완료 · 상태 확인 중";
            due = clock.Date.now() + 1e3;
          }).catch((error) => {
            if (!signal.aborted) {
              message = "계정 조사 실패 · " + error.message;
              if (once) stop(message);
              else due = clock.Date.now() + 3e4;
            }
          }).finally(() => {
            if (!signal.aborted) pending = null;
          });
          return;
        }
        if (!selected.length) {
          message = "다음 점검 대기";
          return;
        }
        if (!current) {
          if (now < due) {
            message = "다음 점검 대기";
            return;
          }
          let skipped = 0;
          while ((retryAt.get(selected[index]) || 0) > now || selected[index].needed?.() === false) {
            waitingSince = null;
            index = (index + 1) % selected.length;
            if (once && !index) return stop("점검 완료");
            if (++skipped === selected.length || !index) {
              due = now + 3e4;
              message = "다음 점검 대기";
              return;
            }
          }
          if (selected[index].state().loading) {
            waitingSince ??= now;
            message = "보상 목록 조회 종료 대기";
            if (now - waitingSince >= 3e4) {
              const task = selected[index];
              retryAt.set(task, now + 3e5);
              results[task.name] = { confirmed: 0, unconfirmed: 0, status: "목록 조회 지연 · 5분 뒤 재점검" };
              advance(now, "목록 조회 지연");
            }
            return;
          }
          waitingSince = null;
          current = selected[index];
          baseline = current.state();
          delete results[current.name];
          started = now;
          const id = ++generation;
          Promise.resolve(current.on({ sequential: true })).catch((e) => {
            if (id === generation) runError = e?.message || "실행 실패";
          });
        }
        const s = current.state();
        message = current.name + " · " + s.message;
        if (current.name === "지도먹기" && s.count > baseline.count + (results[current.name]?.confirmed || 0)) started = now;
        const result = results[current.name] = {
          confirmed: Math.max(0, (s.count || 0) - (baseline.count || 0)),
          unconfirmed: Math.max(0, (s.unconfirmed || 0) - (baseline.unconfirmed || 0)),
          status: s.message
        };
        if (runError || !s.enabled || result.unconfirmed || s.failed)
          return advance(now, runError || s.message || "실행 중단", true, !!result.unconfirmed);
        if (now - started >= (current.timeout ?? 12e4)) return advance(now, message + " · 시간 초과", true, true);
        if (!s.idle || s.waiting) return;
        advance(now, s.message || "점검 완료");
      } catch (error) {
        if (current) advance(clock.Date.now(), "오류 · " + error.message, true, true);
        else stop("오류 · " + error.message);
      }
    }
    return {
      start(names = [], { runOnce = false } = {}) {
        if (timer2 !== null) return;
        once = runOnce;
        retryAt.clear();
        waitingSince = null;
        runError = null;
        selected = tasks.filter((t) => names.includes(t.name));
        ready = !survey;
        controller = new AbortController();
        results = {};
        index = due = 0;
        timer2 = clock.setInterval(tick, 250);
        tick();
      },
      stop,
      state: () => ({ enabled: timer2 !== null, selected: timer2 === null ? [] : selected.map((t) => t.name), canHelp: timer2 !== null && ready && !pending && !current && !busy() && !tasks.some((t) => t.state().enabled), active: current?.name, message, results: structuredClone(results) })
    };
  }

  // src/features/world-window-cleanup.js
  function createWindowCleanup(env = globalThis) {
    let deadline = 0, retryAt = 0;
    const now = () => env.Date?.now?.() ?? Date.now();
    return {
      reset() {
        deadline = 0;
        retryAt = 0;
      },
      step({ panels = [], closers = [], frames = [], popups = [] }, keep = null) {
        const active = (c) => c && c.isValid !== false && c.node?.activeInHierarchy !== false;
        const candidates = [.../* @__PURE__ */ new Set([...panels, ...closers])].filter((c) => active(c) && c !== keep && !(keep?.ownerDialogFrame && c.ownerDialogFrame === keep.ownerDialogFrame));
        const otherFrames = frames.filter((f) => active(f) && f !== keep?.ownerDialogFrame);
        const blocked = candidates.length || otherFrames.length || popups.length > (keep ? 1 : 0);
        if (!blocked) {
          deadline = 0;
          retryAt = 0;
          return true;
        }
        if (!deadline) deadline = now() + 15e3;
        if (now() >= deadline) throw new Error("열린 창을 닫지 못해 중지");
        if (now() < retryAt) return false;
        retryAt = now() + 500;
        const frame = otherFrames[0];
        const panel = frame ? candidates.find((c) => c.ownerDialogFrame === frame) : candidates[0];
        if (typeof panel?.close === "function") panel.close();
        else if (typeof frame?.onMaskNodeClick === "function") frame.onMaskNodeClick();
        return false;
      }
    };
  }

  // src/features/rewards/user-interruption.js
  function installUserInterruption(target, { active, stop }) {
    const interrupt = (event) => {
      if (!event.isTrusted || !active()) return;
      if (event.target?.closest?.("[data-automation-progress]")) return;
      if (event.type === "pointerdown" && event.target?.closest?.("#tw-all-tabs")) return;
      if (event.type === "wheel" && event.target?.closest?.(".tw-all-page")) return;
      if (event.type === "pointerdown" && event.target?.closest?.("#tw-all-edge-handle, #tw26-slide-toggle, #tw26-header")) return;
      stop(event);
    };
    const events = ["pointerdown", "wheel"];
    for (const name of events) target.addEventListener(name, interrupt, { capture: true, passive: true });
    return () => {
      for (const name of events) target.removeEventListener(name, interrupt, true);
    };
  }

  // src/features/gift-box/runtime.js
  var ICON = "image/activity/ChipBlessing_WorldItemDrop/ItemDropBuilding";
  var visible4 = (n) => !!n && n.activeInHierarchy === true && n.isValid !== false;
  var isRobotGift = (c) => c?._uiCfg?.worldPopIcon === ICON && !!c._tileInfo?.extData;
  function giftKey(tile) {
    const e = tile?.extData;
    if (!e?.marchIdStr || e.luckyBagNum == null || !Number.isInteger(Number(e.luckyBagNum))) return null;
    return `${tile.serverId}:${tile.subMap ?? 0}:${e.marchIdStr}:${e.luckyBagNum}`;
  }
  function inspectGiftScene(env) {
    const scene = env.cc?.director?.getScene?.(), stack = [scene], seen = /* @__PURE__ */ new Set();
    const boxes = [], panels = [], frames = [], closers = [];
    while (stack.length && seen.size < 6e4) {
      const n = stack.pop();
      if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
      seen.add(n);
      stack.push(...n.children || []);
      for (const c of n._components || []) {
        const type = env.cc?.js?.getClassName?.(c);
        if (c?.ownerDialogFrame && typeof c.close === "function") closers.push(c);
        if (type === "WIItemDrop" && isRobotGift(c)) boxes.push(c);
        if (type === "WorldItemDropPop") panels.push(c);
        if (type === "DialogFrameComponent") frames.push(c);
      }
    }
    return { sceneName: scene?.name, boxes, panels, frames, closers };
  }
  function createGiftBoxAutomation(env = globalThis, inspect = () => inspectGiftScene(env)) {
    let enabled = false, timer2 = null, generation = 0, task = null, pending = null;
    let worldPrepared = false;
    const cleanup = createWindowCleanup(env);
    let count = 0, unconfirmed = 0, message = "꺼짐";
    const receipts = /* @__PURE__ */ new Map();
    const visited = /* @__PURE__ */ new Set(), queue = /* @__PURE__ */ new Map(), retries = /* @__PURE__ */ new Map(), cooldowns = /* @__PURE__ */ new Map();
    const now = () => env.Date?.now?.() ?? Date.now();
    const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() || env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() || env.TOPWAR_TRUCK_SCANNER?.state?.().running || env.TOPWAR_TITAN_MAP_AUTO?.state?.().enabled);
    let retryAt = 0;
    function retry(reason) {
      if (sequential) return off(reason);
      retryAt = now() + 5e3;
      message = reason.replace(/( · |으로 | )중지/g, "") + " · 5초 뒤 재확인";
    }
    function off(reason = "꺼짐") {
      retryAt = 0;
      enabled = false;
      generation++;
      pending = null;
      task = null;
      queue.clear();
      message = reason;
      if (timer2 !== null) env.clearInterval(timer2);
      timer2 = null;
    }
    function remember(key) {
      visited.add(key);
      queue.delete(key);
      if (visited.size > 2e3) visited.delete(visited.values().next().value);
    }
    function recover2(reason) {
      if (!pending) return;
      const target = pending;
      const attempts = (retries.get(target.key) || 0) + 1;
      retries.set(target.key, attempts);
      pending = null;
      cleanup.reset();
      if (attempts >= 3) {
        cooldowns.set(target.key, now() + 3e4);
        retries.delete(target.key);
        message = `${reason} · 다른 상자 탐색 후 30초 뒤 재시도`;
      } else message = `${reason} · 위치 재정렬 후 재시도 ${attempts}/3`;
    }
    function run(action, done) {
      const gen = generation;
      const job = Promise.resolve().then(() => {
        if (enabled && gen === generation && !busy()) return action();
      }).then((result) => {
        if (!enabled || gen !== generation) return;
        if (busy()) return off("다른 조사 실행으로 중지");
        if (!result?.ok) return retry("지도 이동 확인 실패");
        done();
      }).catch((error) => {
        if (enabled && gen === generation) retry(`오류로 중지: ${error.message}`);
      }).finally(() => {
        if (task === job) task = null;
      });
      task = job;
    }
    const expired = (c) => /^0+(:0+)*$/.test(String(c.timeLab?.string || "").trim());
    let idle = false, sequential = false, yielding = false, closing = false;
    function tick() {
      idle = false;
      if (!enabled || now() < retryAt) return;
      try {
        if (busy()) return off("다른 조사 실행으로 중지");
        const { sceneName, boxes, panels, frames = [], closers = [] } = inspect();
        for (const [key, r] of receipts) {
          const current = panels.find((c) => giftKey(c._tileInfo) === key);
          const confirmed = current?.getInfoLimit?.()?.isHadReviced === true || boxes.some((c) => giftKey(c._tileInfo) === key && visible4(c.receivedTip));
          if (confirmed) {
            count++;
            receipts.delete(key);
          } else if (now() > r.deadline) {
            unconfirmed++;
            receipts.delete(key);
          }
        }
        if (task) return;
        const panel = panels[0];
        const matchesTarget = panel && isRobotGift(panel) && (!pending || giftKey(panel._tileInfo) === pending.key && Number(panel._tileInfo.tileX) === pending.x && Number(panel._tileInfo.tileY) === pending.y);
        const wrongSelection = pending && (panel && !matchesTarget || frames.some((f) => f !== panel?.ownerDialogFrame) || closers.some((c) => c !== panel && c.ownerDialogFrame !== panel?.ownerDialogFrame));
        if (wrongSelection) recover2("장애물 또는 다른 대상 선택 감지");
        if (!cleanup.step({ panels, frames, closers }, worldPrepared && matchesTarget ? panel : null)) {
          message = "열린 창 닫고 월드맵 준비 중";
          return;
        }
        const state = env.TOPWAR_NAV?.detect?.()?.state;
        const inWorld = state ? state === "WORLD" : sceneName === "NWorldMap";
        if (!worldPrepared || !inWorld) {
          pending = null;
          if (!env.TOPWAR_NAV?.goto) {
            if (!inWorld) return retry("월드맵 이동 기능 준비 전");
            worldPrepared = true;
          } else {
            message = "월드맵으로 이동 중";
            run(() => env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 }), () => {
              const arrived = env.TOPWAR_NAV?.detect?.()?.state;
              if (arrived ? arrived !== "WORLD" : inspect().sceneName !== "NWorldMap") return retry("월드맵 진입 확인 실패");
              worldPrepared = true;
              message = "월드맵 진입 완료 · 상자 대기";
            });
            return;
          }
        }
        if (panels.length > 1) return retry("상자 창이 여러 개여서 중지");
        for (const c of boxes) {
          const tile = c._tileInfo, key = giftKey(tile);
          if (!key || visited.has(key) || expired(c)) continue;
          if (visible4(c.receivedTip)) {
            remember(key);
            continue;
          }
          if (![tile.tileX, tile.tileY, tile.serverId].every((v) => v != null && v !== "" && Number.isFinite(Number(v)))) continue;
          if (queue.size < 200) queue.set(key, {
            key,
            x: Number(tile.tileX),
            y: Number(tile.tileY),
            serverId: Number(tile.serverId),
            subMap: Number(tile.subMap ?? 0),
            end: Number(tile.extData.endSecsTime)
          });
        }
        if (yielding && !panel) {
          idle = !receipts.size;
          return;
        }
        if (panel) {
          if (!isRobotGift(panel)) return retry("다른 종류의 상자 창 · 중지");
          const key = giftKey(panel._tileInfo), limit = panel.getInfoLimit?.();
          if (!key || !limit || !Number.isFinite(Number(limit.lastCount))) return retry("상자 수령 정보 확인 실패");
          if (pending && (pending.key !== key || pending.x !== Number(panel._tileInfo.tileX) || pending.y !== Number(panel._tileInfo.tileY)))
            return retry("이동한 상자와 수령창이 달라 중지");
          if (sequential && Number(limit.lastCount) <= 0) {
            if (!closing) {
              closing = true;
              yielding = true;
              pending = null;
              message = "일일 상자 횟수 소진";
              panel.close();
            }
            return;
          }
          if (Number(limit.lastCount) <= 0) return retry("일일 수령 가능 횟수 소진");
          if (typeof panel.close !== "function") return retry("상자 창 닫기 기능 확인 실패");
          if (limit.isHadReviced || visited.has(key) || panel.getBtn?.interactable === false || expired(panel)) {
            remember(key);
            pending = null;
            panel.close();
            message = "처리했거나 만료된 상자 건너뛰기";
            return;
          }
          const remaining = String(panel.residueNumLab?.string || "").match(/(\d+)\s*$/);
          if (!remaining) {
            message = "남은 상자 보상 수량 확인 중";
            return;
          }
          if (Number(remaining[1]) === 0) {
            remember(key);
            pending = null;
            panel.close();
            return;
          }
          if (!visible4(panel.getBtn?.node) || panel.getBtn.interactable !== true || typeof panel.onClickGetReward !== "function")
            return retry("상자 수령 버튼 확인 실패");
          remember(key);
          retries.delete(key);
          cooldowns.delete(key);
          pending = null;
          if (sequential) yielding = true;
          receipts.set(key, { deadline: now() + 12e4 });
          message = "상자 수령 요청 · 부대 도착 후 획득 확인";
          panel.onClickGetReward();
          return;
        }
        if (pending) {
          if (now() > pending.deadline) {
            recover2("상자 선택 시간 초과");
            return;
          }
          if (now() < pending.clickAt) return;
          if (!boxes.some((c) => giftKey(c._tileInfo) === pending.key)) {
            message = "대상 상자 로딩 대기";
            return;
          }
          if (typeof env.TOPWAR?.clickCanvasCenter !== "function") return retry("지도 선택 기능 준비 전");
          pending.clickAt = now() + 700;
          env.TOPWAR.clickCanvasCenter();
          message = "상자 선택 · 수령창 대기";
          return;
        }
        for (const [key, row] of queue) if (Number.isFinite(row.end) && row.end * 1e3 <= now()) queue.delete(key);
        const target = [...queue.values()].find((row) => (cooldowns.get(row.key) || 0) <= now());
        if (!target) {
          idle = true;
          message = receipts.size ? "부대 도착·상자 획득 확인 중 · 새 상자 계속 탐색" : "다음 상자 대기 · 약 30초 간격으로 등장";
          return;
        }
        if (!env.TOPWAR?.moveMapToStableUnified) return retry("지도 이동 기능 준비 전");
        message = "상자 위치로 이동 중";
        run(() => env.TOPWAR.moveMapToStableUnified(target.x, target.y, {
          serverId: target.serverId,
          subMap: target.subMap,
          scale: 1,
          collectCache: false
        }), () => {
          pending = { ...target, clickAt: now() + 400, deadline: now() + 15e3 };
        });
      } catch (error) {
        retry(`오류로 중지: ${error.message}`);
      }
    }
    return {
      on(options = {}) {
        if (enabled) return;
        sequential = !!options.sequential;
        yielding = false;
        closing = false;
        idle = false;
        env.TOPWAR_TITAN_MAP_AUTO?.off?.("상자먹기 시작으로 OFF");
        enabled = true;
        generation++;
        worldPrepared = false;
        cleanup.reset();
        message = "월드맵·상자 확인 중";
        timer2 = env.setInterval(tick, 200);
        tick();
      },
      off,
      tick,
      state: () => ({ idle: enabled && idle, enabled, message, count, unconfirmed, waiting: receipts.size, queued: queue.size })
    };
  }
  function installGiftBoxAutomation(env = globalThis) {
    if (env.TOPWAR_GIFT_BOX_AUTO) return env.TOPWAR_GIFT_BOX_AUTO;
    const api = createGiftBoxAutomation(env);
    if (env.document?.addEventListener) installUserInterruption(env.document, {
      active: () => api.state().enabled,
      stop: (event) => {
        if (event.target?.closest?.("#topwar-unified-control-panel-v26, [data-service-toggle]") || event.target?.closest?.("[data-gift-box-toggle]")) return;
        api.off("사용자 조작으로 OFF");
      }
    });
    return env.TOPWAR_GIFT_BOX_AUTO = api;
  }

  // src/features/titan-map/runtime.js
  var POPUP = "WorldTiTanBlessingTreasurePop";
  var visible5 = (n) => !!n && n.activeInHierarchy === true && n.isValid !== false;
  var isTitanMapIcon = (c) => c?._data?.showUIType === "ActivityTitanBlessing" && c._data.icon === "image/world_common/actUI/icon_TitanBlessingBtn" && visible5(c.icon?.node) && Number(c._activityId) > 0 && typeof c.onBtnClick === "function";
  function inspectTitanScene(env) {
    const scene = env.cc?.director?.getScene?.(), stack = [scene], seen = /* @__PURE__ */ new Set();
    const components3 = [], popups = [], closers = [], frames = [];
    while (stack.length && seen.size < 6e4) {
      const n = stack.pop();
      if (!n || seen.has(n) || n.activeInHierarchy === false) continue;
      seen.add(n);
      if (n.name === "PopLayer") popups.push(...(n.children || []).filter(visible5));
      for (const c of n._components || []) {
        if (c?.ownerDialogFrame && typeof c.close === "function") closers.push(c);
        const type = env.cc?.js?.getClassName?.(c);
        if (type === "DialogFrameComponent") frames.push(c);
        if (c && (/^(TitanBlessingMainUITipsNode|NTitanBlessing|WorldTiTanBlessingTreasurePop)$/.test(type) || type === "NWorldUIActBtn" && isTitanMapIcon(c)))
          components3.push({ type, c });
      }
      stack.push(...n.children || []);
    }
    return { components: components3, popups, closers, frames, sceneName: scene?.name || "" };
  }
  function createTitanMapAutomation(env = globalThis, inspect = () => inspectTitanScene(env)) {
    let enabled = false, timer2 = null, pending = null, count = 0, message = "꺼짐";
    let nextSearchAt = 0;
    let navigation = null, generation = 0, unconfirmed = 0;
    let worldPrepared = false;
    const cleanup = createWindowCleanup(env);
    const receipts = /* @__PURE__ */ new Map();
    const visited = /* @__PURE__ */ new Set();
    const now = () => env.Date?.now?.() ?? Date.now();
    const busy = () => !!(env.TOPWAR_RECOVERY?.hasActiveAutomation?.() || env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() || env.TOPWAR_TRUCK_SCANNER?.state?.().running);
    let retryAt = 0;
    function retry(reason) {
      if (sequential) return off(reason);
      retryAt = now() + 5e3;
      message = reason.replace(/( · |으로 | )중지/g, "") + " · 5초 뒤 재확인";
    }
    function off(reason = "꺼짐") {
      retryAt = 0;
      enabled = false;
      message = reason;
      pending = null;
      generation++;
      navigation = null;
      if (timer2 !== null) env.clearInterval(timer2);
      timer2 = null;
    }
    function remember(key) {
      visited.add(key);
      if (visited.size > 1e3) visited.delete(visited.values().next().value);
    }
    let idle = false, sequential = false, yielding = false, closing = false;
    let emptySince = null, stale = 0;
    function empty() {
      if (!sequential) {
        idle = true;
        return;
      }
      emptySince ??= now();
      idle = now() - emptySince >= 1800;
      if (idle) message = "추가 지도 없음";
    }
    function tick() {
      idle = false;
      if (!enabled || now() < retryAt) return;
      try {
        if (busy()) {
          if (pending && sequential) off("다른 조사 실행으로 중지");
          else message = "다른 조사 종료 대기";
          return;
        }
        const { components: components3, popups, closers = [], frames = [], sceneName } = inspect();
        const panels = components3.filter((v) => v.type === POPUP).map((v) => v.c);
        const panel = panels[0];
        const units = components3.filter((v) => v.type === "NTitanBlessing").map((v) => v.c);
        for (const [uuid, receipt] of receipts) {
          const record = receipt.panel?._activityCfg?.extra?.rec_other_record;
          const received2 = record?.[uuid] || units.some((c) => String(c._tileEntity?.extData?.uuid) === uuid && (c._activityCfg?.extra?.rec_other_record?.[uuid] || visible5(c.receivedNode)));
          if (received2) {
            stale = 0;
            emptySince = null;
            count++;
            receipts.delete(uuid);
          } else if (now() > receipt.deadline) {
            unconfirmed++;
            receipts.delete(uuid);
          }
        }
        if (navigation) return;
        if (env.titanMapWorldOnly && env.TOPWAR_NAV?.detect?.()?.state !== "WORLD") {
          retry("월드 화면에서 ON을 눌러주세요");
          return;
        }
        const navState = env.TOPWAR_NAV?.detect?.()?.state;
        const hasSceneContext = sceneName !== void 0 || !!env.TOPWAR_NAV;
        if (!env.titanMapWorldOnly && hasSceneContext && !cleanup.step({ panels, closers, frames, popups }, worldPrepared ? panel : null)) {
          message = "열린 창 닫고 월드맵 준비 중";
          return;
        }
        if (panels.length > 1) return retry("수령창이 여러 개여서 중지");
        if (hasSceneContext && (!worldPrepared || (navState ? navState !== "WORLD" : sceneName !== "NWorldMap"))) {
          if (typeof env.TOPWAR_NAV?.goto !== "function") return retry("월드맵 이동 도구 준비 전");
          const run = generation;
          message = "월드맵으로 이동 중";
          pending = null;
          const job = Promise.resolve().then(() => {
            if (!enabled || generation !== run) return;
            return env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
          }).then((result) => {
            if (!enabled || generation !== run) return;
            const arrived = env.TOPWAR_NAV?.detect?.()?.state;
            if (!result?.ok || arrived && arrived !== "WORLD") retry("월드맵 이동 실패 · 실제 월드 화면 확인 필요");
            else {
              worldPrepared = true;
              message = "월드맵 진입 완료 · 지도 탐색 시작";
            }
          }).catch((error) => {
            if (enabled && generation === run) retry(`월드맵 이동 실패: ${error.message}`);
          }).finally(() => {
            if (navigation === job) navigation = null;
          });
          navigation = job;
          return;
        }
        if (yielding && !panel && !popups.length) {
          idle = !receipts.size;
          return;
        }
        if (panel) {
          if (popups.length > 1) {
            message = "다른 창을 닫으면 계속합니다";
            return;
          }
          const tile = panel._tileInfo, ext = tile?.extData, extra = panel._activityCfg?.extra;
          if (!ext?.uuid || !extra) return retry("지도 정보 확인 실패");
          if (pending?.source === "icon" && Number(panel._activityCfg.id) !== pending.activityId)
            return retry("찾은 지도와 수령창 이벤트가 달라 중지");
          if (pending && pending.source !== "icon" && (Number(tile.tileX) !== pending.x || Number(tile.tileY) !== pending.y))
            return retry("이동한 지도와 수령창 위치가 달라 중지");
          const uuid = String(ext.uuid);
          const inFlight = receipts.get(uuid);
          if (inFlight && now() < inFlight.closeAfter) return;
          if (sequential && (extra.rec_other_record?.[uuid] || visible5(panel.btnRewarded) || visible5(panel.selfTip) || visited.has(uuid) || Number(extra.left) === 0 || Number(ext.receive_max) <= Number(ext.receive_cnt) || /^0+(:0+)*$/.test(String(panel.labEndTime?.string || "").trim()))) {
            if (!closing) {
              closing = true;
              if (pending && !inFlight) stale = visited.has(uuid) ? stale + 1 : 0;
              yielding = Number(extra.left) === 0 || stale >= 3;
              remember(uuid);
              pending = null;
              emptySince = null;
              nextSearchAt = now() + 600;
              message = yielding ? "지도 추가 수령 불가 · 창 닫기" : "다음 지도 재탐색";
              panel.close();
            }
            return;
          }
          if (extra.rec_other_record?.[uuid] || visible5(panel.btnRewarded) || visible5(panel.selfTip) || visited.has(uuid)) {
            message = "이미 처리했거나 내 지도 · 새 지도 대기";
            panel.close();
            pending = null;
            nextSearchAt = now();
            return;
          }
          if (!(Number(extra.left) > 0)) return retry("이벤트 수령 가능 횟수가 없어 중지");
          if (!(Number(ext.receive_max) > Number(ext.receive_cnt))) {
            remember(uuid);
            message = "소진된 지도 · 다음 지도 대기";
            panel.close();
            pending = null;
            nextSearchAt = now();
            return;
          }
          const remaining = String(panel.labEndTime?.string || "");
          if (/^0+(:0+)*$/.test(remaining.trim())) {
            remember(uuid);
            pending = null;
            panel.close();
            nextSearchAt = now() + 5e3;
            message = "만료된 지도 건너뜀";
            return;
          }
          if (!visible5(panel.btnReward) || typeof panel.onGetRewardClick !== "function")
            return retry("수령 버튼을 확인하지 못했습니다");
          remember(uuid);
          emptySince = null;
          receipts.set(uuid, { panel, closeAfter: now() + 600, deadline: now() + 15e3 });
          pending = null;
          nextSearchAt = now();
          message = "수령 요청 · 다음 지도 계속 탐색";
          panel.onGetRewardClick();
          return;
        }
        if (popups.length) {
          message = "열린 창을 닫으면 계속합니다";
          return;
        }
        closing = false;
        if (sequential && receipts.size) {
          message = "지도 수령 확인 대기";
          return;
        }
        if (pending) {
          if (now() > pending.deadline) {
            pending = null;
            if (sequential && ++stale < 3) {
              nextSearchAt = now() + 500;
              message = "지도 응답 재확인";
              return;
            }
            nextSearchAt = now() + 3e4;
            message = "지도 응답 지연 · 30초 후 재탐색";
            idle = true;
            return;
          }
          if (pending.source === "icon" && now() >= pending.clickAt && pending.clicks < 20) {
            if (!units.some((c) => visible5(c.mainNode))) {
              message = "지도 찾기 응답·지도 표시 대기";
              return;
            }
            if (typeof env.TOPWAR?.clickCanvasCenter !== "function") return retry("지도 클릭 도구 준비 전");
            pending.clicks++;
            pending.clickAt = now() + 400;
            pending.stage = "popup";
            message = "지도 선택 · 수령창 대기";
            env.TOPWAR.clickCanvasCenter();
          } else if (pending.source !== "icon" && pending.stage === "move" && now() >= pending.clickAt) {
            if (!units.some((c) => visible5(c.mainNode) && Number(c._tileEntity?.tileX) === pending.x && Number(c._tileEntity?.tileY) === pending.y)) return;
            if (typeof env.TOPWAR?.clickCanvasCenter !== "function") return retry("지도 클릭 도구 준비 전");
            pending.stage = "popup";
            message = "지도 선택 · 수령창 대기";
            env.TOPWAR.clickCanvasCenter();
          }
          return;
        }
        if (now() < nextSearchAt) {
          idle = !sequential;
          message = "다음 지도 검색까지 " + Math.ceil((nextSearchAt - now()) / 1e3) + "초";
          return;
        }
        const icon = components3.find((v) => v.type === "NWorldUIActBtn" && isTitanMapIcon(v.c))?.c;
        if (icon) {
          emptySince = null;
          pending = {
            source: "icon",
            stage: "move",
            activityId: Number(icon._activityId),
            clicks: 0,
            clickAt: now() + 400,
            deadline: now() + 15e3
          };
          message = "타이탄 지도 아이콘 클릭 · 지도 찾는 중";
          icon.onBtnClick();
          return;
        }
        const tip = components3.find((v) => v.type === "TitanBlessingMainUITipsNode" && visible5(v.c.mainNode) && v.c._data && (!sequential || !visited.has("tip:" + Number(v.c._data.x) + ":" + Number(v.c._data.y) + ":" + v.c._data.endTime)) && typeof v.c.onJumpToClick === "function")?.c;
        if (!tip) {
          empty();
          message = "보물 지도 아이콘 대기";
          return;
        }
        const d = tip._data, x = Number(d.x), y = Number(d.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return retry("지도 좌표 확인 실패");
        const key = `tip:${x}:${y}:${d.endTime}`;
        if (visited.has(key)) {
          empty();
          message = "다음 지도 아이콘 대기";
          return;
        }
        emptySince = null;
        remember(key);
        pending = { stage: "move", x, y, clickAt: now() + 400, deadline: now() + 12e3 };
        message = "보물 지도 위치로 이동 중";
        tip.onJumpToClick();
      } catch (error) {
        retry(`오류로 중지: ${error.message}`);
      }
    }
    return {
      on(options = {}) {
        if (enabled) return;
        stale = 0;
        emptySince = null;
        nextSearchAt = 0;
        sequential = !!options.sequential;
        yielding = false;
        closing = false;
        idle = false;
        env.TOPWAR_GIFT_BOX_AUTO?.off?.("지도먹기 시작으로 OFF");
        enabled = true;
        generation++;
        worldPrepared = false;
        cleanup.reset();
        message = "월드맵·지도 확인 중";
        timer2 = env.setInterval(tick, 200);
        tick();
      },
      off,
      tick,
      state: () => ({
        idle: enabled && idle,
        version: 4,
        enabled,
        message,
        count,
        waiting: receipts.size,
        unconfirmed,
        stage: navigation ? "world" : pending?.stage || "idle"
      })
    };
  }
  function installTitanMapAutomation(env = globalThis, panelHandlesInput = false) {
    if (env.TOPWAR_TITAN_MAP_AUTO) return env.TOPWAR_TITAN_MAP_AUTO;
    const api = createTitanMapAutomation(env);
    const target = env.document;
    if (!panelHandlesInput && target?.addEventListener) installUserInterruption(target, {
      active: () => api.state().enabled,
      stop: (event) => {
        if (event.target?.closest?.("#topwar-unified-control-panel-v26, [data-service-toggle]") || event.target?.closest?.("[data-titan-map-toggle]")) return;
        if (event.target?.closest?.("#tw26-header, #tw26-slide-toggle, #tw-all-edge-handle, [data-titan-map-fold]")) return;
        api.off("사용자 조작으로 OFF");
      }
    });
    return env.TOPWAR_TITAN_MAP_AUTO = api;
  }

  // src/features/rewards/collect.js
  var pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function components2() {
    const stack = [globalThis.cc?.director?.getScene?.()], seen = /* @__PURE__ */ new Set(), out = [];
    while (stack.length && seen.size < 6e4) {
      const n = stack.pop();
      if (!n || seen.has(n)) continue;
      seen.add(n);
      if (n.activeInHierarchy !== false) out.push(...n._components || []);
      stack.push(...n.children || []);
    }
    return out;
  }
  function rewardShareMatches(data, row) {
    return data?.t === 48 && Number(data.p?.x) === row.x && Number(data.p?.y) === row.y && Number(data.extra?.jumpServerId) === row.serverId && Number(data.extra?.expireTime) === Number(row.cityReward.endTimeMilli) / 1e3;
  }
  var rewardAutomationBusy = () => !!(globalThis.TOPWAR_RECOVERY?.hasActiveAutomation?.() || globalThis.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || globalThis.TOPWAR_FULL_SCAN_DISPATCH?.busy?.() || globalThis.TOPWAR_TRUCK_SCANNER?.state?.().running);
  async function cleanupRewardWindows(before, { stopped, busy = rewardAutomationBusy, read = components2, wait: wait2 = pause }) {
    const owned = () => read().filter((c) => !before.has(c) && (c._params?.addNode?.scriptName === "UserItemCityRewardTips" || c._chatShareLinkData || (globalThis.cc?.js?.getClassName?.(c) || c.__classname__ || c.constructor?.name) === "DialogFrameComponent"));
    for (let attempt = 0; attempt < 12; attempt++) {
      if (stopped() || busy()) return false;
      const current = owned();
      if (!current.length) return true;
      for (const c of current.slice().reverse()) {
        if (stopped() || busy()) return false;
        if (c.node?.activeInHierarchy === false) continue;
        const method = c._chatShareLinkData ? "close" : c._params?.addNode?.scriptName === "UserItemCityRewardTips" ? "onMaskCloseClick" : "onMaskNodeClick";
        try {
          if (typeof c[method] === "function") c[method]();
        } catch {
        }
      }
      await wait2(250);
    }
    return !owned().length;
  }
  async function collectAndShareReward(row, channel, options) {
    const before = new Set(components2());
    try {
      return await collectReward(row, channel, options);
    } catch (error) {
      if (options.stopped() || rewardAutomationBusy()) throw error;
      options.status("수집 실패 · 열린 창 정리 중");
      const cleaned = await cleanupRewardWindows(before, options);
      error.canContinue = cleaned;
      throw error;
    }
  }
  async function collectReward(row, channel, { move: move2, stopped, status, onReceived, beforeClaim = () => {
  } }) {
    const safe = () => {
      if (stopped()) throw new Error("자동수집 중지");
      if (rewardAutomationBusy()) throw new Error("다른 조사가 실행되어 자동수집을 중단했습니다.");
    };
    async function until(read, message) {
      for (let i = 0; i < 60; i++) {
        safe();
        const value = read();
        if (value) return value;
        await pause(200);
      }
      throw new Error(message);
    }
    const api = globalThis.TOPWAR;
    if (!["월드", "길드", "공유 안 함"].includes(channel) || !api?.clickCanvasCenter || !api?.findNewChatListPanel || channel !== "공유 안 함" && !api?.clickNewChatListPanelButton)
      throw new Error("보상 공유 기능이 준비되지 않았습니다.");
    if (row.cityReward.instanceId == null) throw new Error("보상 고유번호가 없습니다.");
    const rewardPanel = () => components2().find((c) => c._params?.addNode?.scriptName === "UserItemCityRewardTips" && c._serverReward && typeof c.onMaskCloseClick === "function");
    if (rewardPanel() || api.findNewChatListPanel()) throw new Error("열린 보상·공유 창을 먼저 닫아주세요.");
    safe();
    status("보상 위치로 이동 중");
    await move2(row);
    safe();
    const match = (c) => String(c._cityReward?.instanceId) === String(row.cityReward.instanceId) && Number(c._tileEntity?.tileX) === row.x && Number(c._tileEntity?.tileY) === row.y && Number(c._tileEntity?.extData?.w) === row.serverId && typeof c.awardClick === "function";
    api.clickCanvasCenter();
    const button2 = await until(() => components2().find(match), "해당 상자의 수령 버튼을 찾지 못했습니다.");
    safe();
    if (Number(button2._cityReward.endTimeMilli) <= Date.now()) throw new Error("만료된 보상입니다.");
    beforeClaim();
    status("보상 수령 요청 중");
    button2.awardClick();
    const received2 = await until(() => {
      if (api.findNewChatListPanel()) throw new Error("이미 수령한 보상입니다. 열린 공유 창을 닫아주세요.");
      return rewardPanel();
    }, "수령 성공을 확인하지 못했습니다.");
    onReceived?.();
    await pause(600);
    safe();
    received2.onMaskCloseClick();
    await until(() => !rewardPanel(), "수령 결과창을 닫지 못했습니다.");
    if (channel === "공유 안 함") {
      status("보상 수령 완료 · 공유 안 함");
      return;
    }
    const share = await until(() => components2().find(match), "수령 후 공유 버튼을 찾지 못했습니다.");
    safe();
    status(`${channel} 공유 준비 중`);
    share.awardClick();
    const chat = await until(() => components2().find((c) => c._chatShareLinkData), "공유 채널 선택창을 확인하지 못했습니다.");
    safe();
    if (!rewardShareMatches(chat._chatShareLinkData, row)) throw new Error("공유 링크의 보상 위치가 일치하지 않습니다.");
    if (!api.clickNewChatListPanelButton(channel)?.ok) throw new Error("공유 채널 선택 실패");
    await until(() => !api.findNewChatListPanel(), "공유 창이 닫히지 않았습니다.");
    status(`수령 완료 · ${channel} 공유 요청 완료`);
  }

  // src/features/auto-service/panel.js
  function servicePanel(rewardTask) {
    const log = globalThis.TOPWAR_FACILITY_901 ??= facilityLog();
    const facilities = installGatherFacility();
    const busy = () => rewardAutomationBusy() || facilities.state().running && !facilities.state().managed || globalThis.TOPWAR_MARCH_LIVE_TEST?.running;
    const vein = globalThis.TOPWAR_VEIN_AUTO ??= createVeinTask(globalThis, () => busy() || globalThis.TOPWAR_GIFT_BOX_AUTO?.state().enabled || globalThis.TOPWAR_TITAN_MAP_AUTO?.state().enabled);
    const unlearn = learnVeinIcon(globalThis);
    let sessionRole = null;
    const tasks = [
      { name: "지도먹기", ...installTitanMapAutomation(globalThis, true) },
      { name: "상자먹기", ...installGiftBoxAutomation(), timeout: 15e4 },
      vein,
      { ...checkTask("채집", (signal, report) => {
        signal.throwIfAborted();
        return facilities.runManaged(signal, report, sessionRole ?? { role: "UNKNOWN", label: "직업 미확인 · 오딘 채집 적용" });
      }), timeout: 36e4 },
      checkTask("상점 미수령", async (signal, report) => {
        const result = await shop(globalThis, signal, report);
        signal.throwIfAborted();
        const moved = await globalThis.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
        if (!moved?.ok) throw Error("상점 확인 후 월드 복귀 실패");
        return result;
      }),
      rewardTask
    ];
    const monitor = globalThis.TOPWAR_CHARACTER_STATUS ??= createMonitor(globalThis, tasks.slice(0, 2));
    monitor.register("초능력 광맥", () => {
      const v = vein.state();
      return [
        v.message,
        ...Object.entries(v.controlIds || {}).map(([role, id2]) => role + " · " + id2),
        "영역 보물찾기 " + (v.used ?? "?") + "/6 · 파견 " + v.count + " · 시간 부족 " + v.skipped + " · 미확인 " + v.unconfirmed,
        v.message.includes("아이콘 확인 대기") ? "아이콘을 직접 한 번 눌러 목록을 열면 기억합니다." : ""
      ].filter(Boolean).join("\n");
    });
    monitor.register("직업", () => sessionRole?.label || "미확인");
    monitor.register("채집시설 901 진단", () => log.summary());
    const api = globalThis.TOPWAR_AUTO_SERVICE ??= createService(
      tasks,
      busy,
      globalThis,
      async (signal, report) => {
        sessionRole = null;
        signal.addEventListener("abort", () => {
          sessionRole = null;
        }, { once: true });
        const role = await facilities.beginSession(signal, report);
        signal.throwIfAborted();
        sessionRole = role;
        try {
          await monitor.survey(signal, report, true);
          await daily.identify(signal, report);
        } finally {
          if (root.isConnected) showSnapshot();
        }
        signal.throwIfAborted();
        updateMonitor();
      }
    );
    const root = document.createElement("section");
    root.className = "tw-all-page";
    root.dataset.page = "automation";
    const button2 = document.createElement("button");
    button2.type = "button";
    button2.dataset.serviceToggle = "";
    button2.style.cssText = "width:100%;padding:8px;border:0;border-radius:6px;font-weight:bold;cursor:pointer";
    const progress = document.createElement("details"), heading = document.createElement("summary");
    progress.dataset.automationProgress = "";
    progress.style.cssText = "margin-top:7px;padding:0 10px;border:1px solid #38465b;border-radius:7px;background:#182331;color:#e2e8f0";
    heading.textContent = "자동화 진행 상황";
    heading.style.cssText = "cursor:pointer;padding:10px 0;font-weight:700;text-align:left";
    const individual = document.createElement("details"), label = document.createElement("summary");
    individual.dataset.automationProgress = "";
    individual.style.cssText = progress.style.cssText;
    label.style.cssText = heading.style.cssText;
    label.textContent = "개별 자동화";
    const grid = document.createElement("div");
    grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(55px,1fr));gap:4px;padding-bottom:10px";
    const mapStatus = document.createElement("div");
    mapStatus.style.cssText = "font-size:12px;color:#cbd5e1;padding-bottom:8px;overflow-wrap:anywhere";
    const refill = document.createElement("input");
    refill.type = "checkbox";
    refill.checked = false;
    refill.dataset.radarRefill = "";
    const refillLabel = document.createElement("label");
    refillLabel.style.cssText = "display:flex;align-items:center;gap:6px;color:#fff;font-size:12px;padding-bottom:8px;cursor:pointer";
    const refillText = document.createElement("span");
    refillText.textContent = "레이더 체력 자동보충";
    refillLabel.append(refill, refillText);
    individual.append(label, grid);
    const extraSettings = document.createElement("details"), extraTitle = document.createElement("summary");
    extraTitle.textContent = "자동화 설정 및 대열 관리";
    extraSettings.append(extraTitle);
    const arkBar = document.createElement("div");
    arkBar.style.cssText = "display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:6px 0";
    const arkStatus = document.createElement("div");
    arkStatus.setAttribute("role", "status");
    arkStatus.style.cssText = "text-align:center;font-size:12px";
    let arkMoving = false;
    const arkBusy = () => busy() || api.state().enabled || recall.state().running || world.enabled() || controls.some((c) => c.task.state().enabled) || rewardTask?.state?.().enabled;
    const arkButtons = [[160, 320], [606, 316], [606, 1220], [156, 1220]].map(([x, y], i) => {
      const el = document.createElement("button");
      const label2 = "아크" + (i + 1) + " (" + x + ", " + y + ")";
      el.type = "button";
      el.textContent = "아크" + (i + 1);
      el.title = label2;
      el.style.cssText = "width:100%;padding:7px 0;border:0;border-radius:6px;background:#355b83;color:white;font-size:12px;cursor:pointer";
      el.onclick = async () => {
        if (arkMoving || arkBusy()) return;
        arkMoving = true;
        arkStatus.textContent = label2 + " 이동 중";
        try {
          refresh();
          const ready = await globalThis.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
          if (!ready?.ok) throw Error("월드 진입 실패");
          if (!root.isConnected || arkBusy()) throw Error("이동 취소");
          const result = await globalThis.TOPWAR.moveMapToStableUnified(x, y, { scale: 1, collectCache: false });
          arkStatus.textContent = label2 + (result?.ok ? " 이동 완료" : " 이동 미확인");
        } catch (e) {
          arkStatus.textContent = label2 + " · " + e.message;
        } finally {
          arkMoving = false;
          refresh();
        }
      };
      arkBar.append(el);
      return el;
    });
    root.append(arkBar, arkStatus);
    root.append(button2, individual, progress);
    const world = createWorldQueue(tasks.slice(0, 3), () => busy() || api.state().enabled || !!rewardTask?.state?.().enabled);
    const historyLog = createAutomationLog();
    function paint(el, name, on) {
      el.textContent = name;
      el.title = el === button2 ? name : name + " " + (on ? "ON" : "OFF");
      el.setAttribute("aria-label", name);
      el.setAttribute("aria-pressed", String(on));
      el.style.background = on ? "#167344" : "#60646b";
      el.style.color = "white";
    }
    function smallButton(key) {
      const el = document.createElement("button");
      el.type = "button";
      el.dataset[key] = "";
      el.style.cssText = button2.style.cssText + ";padding:7px 2px;font-size:12px;white-space:nowrap";
      grid.append(el);
      return el;
    }
    const radarTask = createRadarTask(globalThis, () => busy() || api.state().enabled && api.state().active !== radarTask.name || world.enabled() || tasks.slice(0, 3).some((t) => t.state().enabled) || rewardTask?.state?.().enabled, void 0, () => refill.checked);
    const masterLabel = "올인원 자동화 (" + facilities.state().version + ")";
    const daily = installDaily(globalThis, sceneNodes, tasks, radarTask, rewardTask, extraSettings);
    let manualMode = "gather";
    const manualTask = (mode) => ({
      state() {
        const { running, message } = facilities.state();
        return { enabled: running && manualMode === mode, message: manualMode === mode ? message : "" };
      },
      on() {
        manualMode = mode;
        return facilities.start(mode);
      },
      off() {
        facilities.stop();
      }
    });
    const controls = [
      ["지도", tasks[0].name, world.controls[0], "titanMapToggle"],
      ["상자", tasks[1].name, world.controls[1], "giftBoxToggle"],
      ["광맥", vein.name, world.controls[2], "veinToggle"],
      ["채집", "채집", manualTask("gather"), "run"],
      ["시설 건설", "시설 건설", manualTask("build"), "buildFacility"],
      ["레이더", radarTask.name, radarTask, "radarToggle"],
      ...daily.rows
    ].map(([name, serviceName, task, key]) => {
      const toggle = smallButton(key);
      toggle.onclick = () => {
        if (api.state().enabled) return;
        const shared = world.controls.includes(task);
        if (recall.state().running) return;
        if (task.state().enabled) task.off();
        else if (!controls.some((c) => !world.controls.includes(c.task) && c.task.state().enabled)) {
          if (!shared) {
            const reason = name + " 시작으로 중지";
            world.stop(reason);
            standaloneHelp = false;
            guildHelp.scan(false);
          }
          task.on();
        }
        refresh();
      };
      return { name, serviceName, task, toggle };
    });
    const recall = createRecallAll(globalThis, sceneNodes, () => busy() || api.state().enabled || controls.some((c) => {
      const v = c.task.state();
      return v.enabled && (!world.controls.includes(c.task) || !v.idle || v.waiting);
    }) || !!rewardTask?.state?.().enabled);
    const recallButton = document.createElement("button");
    recallButton.type = "button";
    recallButton.dataset.recallAll = "";
    recallButton.style.cssText = button2.style.cssText + ";margin-bottom:6px";
    const recallStatus = document.createElement("div");
    recallStatus.style.cssText = mapStatus.style.cssText;
    recallStatus.setAttribute("role", "status");
    const troopMenu = document.createElement("div");
    troopMenu.dataset.radarTroops = "";
    const caption = document.createElement("div");
    caption.style.cssText = "font-size:12px;color:#cbd5e1;padding:2px 0 6px";
    const choices = document.createElement("div");
    choices.style.cssText = "display:grid;grid-template-columns:repeat(8,minmax(0,1fr)) minmax(36px,1.6fr);gap:3px;padding-bottom:8px";
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", "레이더 부대 설정");
    const troopButtons = [1, 2, 3, 4, 5, 6, 7, 8, "quick"].map((value) => {
      const el = document.createElement("button");
      el.type = "button";
      el.style.cssText = "min-width:0;padding:7px 0;font-size:12px;font-weight:600;border:0;border-radius:5px;cursor:pointer;white-space:nowrap";
      el.onclick = () => {
        radarTask.selectTroop(value);
        renderTroop();
      };
      choices.append(el);
      return { el, value };
    });
    function renderTroop() {
      const selected = radarTask.state().troop;
      caption.textContent = "레이더 부대 설정 · " + (selected === "quick" ? "빠른 출전" : selected + "번");
      for (const { el, value } of troopButtons) {
        const name = value === "quick" ? "빠른 출전" : value + "번 부대";
        paint(el, value === "quick" ? "빠른" : String(value), value === selected);
        el.title = name;
        el.setAttribute("aria-label", name);
      }
    }
    renderTroop();
    troopMenu.append(caption, choices);
    extraSettings.append(recallButton, recallStatus, refillLabel, troopMenu);
    individual.append(...daily.errorControl(() => historyLog.text(), facilities.state().version));
    recallButton.onclick = () => {
      if (recall.state().running) recall.stop();
      else {
        world.pauseIdle();
        recall.start();
      }
      refresh();
    };
    const helpToggle = smallButton("guildHelpToggle");
    let standaloneHelp = false, managedHelp = true;
    const helpEnabled = () => api.state().enabled ? managedHelp : standaloneHelp;
    helpToggle.onclick = () => {
      if (api.state().enabled) managedHelp = !managedHelp;
      else standaloneHelp = !standaloneHelp;
      if (!helpEnabled()) guildHelp.scan(false);
      refresh();
    };
    individual.ontoggle = refresh;
    const status = document.createElement("div");
    status.setAttribute("role", "log");
    status.style.cssText = "max-height:250px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;color:#dbeafe;font-size:12px;line-height:1.65;user-select:text";
    const title2 = document.createElement("h4"), list = document.createElement("div");
    title2.style.cssText = "margin:12px 0 5px;color:#eee;font-size:12px";
    const details = document.createElement("details"), summary = document.createElement("summary");
    const data = document.createElement("pre");
    summary.textContent = "대열 내부 진단 · ON 시점";
    summary.style.cssText = "cursor:pointer;color:#a5d9ff;padding:8px 0";
    data.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;font-size:11px;line-height:1.5;color:#e2e8f0";
    const copy = document.createElement("button"), select = document.createElement("select");
    const note = document.createElement("div"), fallback = document.createElement("textarea");
    copy.type = "button";
    copy.textContent = "대열 진단 요약 복사";
    copy.style.cssText = "display:block!important;width:100%;margin:6px 0;background:#2563eb;color:white;padding:8px;border:0;border-radius:6px;cursor:pointer;font-weight:bold";
    copy.disabled = true;
    select.hidden = true;
    select.style.cssText = "width:100%;padding:4px;color:white;background:#263445";
    select.setAttribute("aria-label", "복사할 진단 구간");
    note.setAttribute("role", "status");
    note.style.cssText = "color:#b9cadd;font-size:11px;margin:5px 0";
    fallback.readOnly = true;
    fallback.hidden = true;
    fallback.setAttribute("aria-label", "직접 복사할 대열 진단 요약");
    fallback.style.cssText = "width:100%;height:90px;user-select:text";
    let parts2 = [], stamp;
    select.onchange = () => {
      fallback.hidden = true;
      note.textContent = "선택한 구간을 복사하세요";
    };
    copy.onclick = async () => {
      showSnapshot();
      const index = select.selectedIndex, value = parts2[index], captured = stamp;
      if (!value) return;
      fallback.hidden = true;
      try {
        await navigator.clipboard.writeText(value);
        if (captured === stamp) note.textContent = index + 1 + "/" + parts2.length + " 복사 완료 · 채팅에 붙여넣으세요";
      } catch {
        if (captured !== stamp) return;
        fallback.value = value;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
        note.textContent = "자동 복사 차단 · 아래 선택된 내용을 Ctrl+C로 복사하세요";
      }
    };
    details.append(summary, data);
    const character = document.createElement("details"), characterTitle = document.createElement("summary");
    characterTitle.textContent = "캐릭터 상태 및 대열 진단";
    characterTitle.style.cssText = "cursor:pointer;padding:10px 0;border-top:1px solid #38465b;color:#a5d9ff;text-align:left";
    const facilityCopy = document.createElement("button");
    facilityCopy.type = "button";
    facilityCopy.textContent = "채집시설 901 진단 복사";
    facilityCopy.style.cssText = copy.style.cssText;
    facilityCopy.onclick = async () => {
      const value = log.summary();
      try {
        await navigator.clipboard.writeText(value);
        note.textContent = "채집시설 진단 복사 완료";
      } catch {
        fallback.value = value;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
    };
    const slotCopy = document.createElement("button");
    slotCopy.type = "button";
    slotCopy.textContent = "병력 슬롯 진단 복사";
    slotCopy.style.cssText = copy.style.cssText;
    slotCopy.onclick = async () => {
      const value = facilities.state().slotReport;
      if (!value) return;
      try {
        await navigator.clipboard.writeText(value);
        note.textContent = "병력 슬롯 진단 복사 완료";
      } catch {
        fallback.value = value;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
    };
    character.append(characterTitle, facilityCopy, slotCopy, title2, list, select, copy, note, fallback, details);
    const guildHelp = createGuildHelp(globalThis);
    const radarCopy = document.createElement("button");
    radarCopy.type = "button";
    radarCopy.style.cssText = copy.style.cssText;
    radarCopy.textContent = "레이더 진단 복사";
    radarCopy.onclick = async () => {
      const r = radarTask.state(), value = (r.message + "\n" + radarTask.diagnostic()).slice(0, 2e3);
      try {
        await navigator.clipboard.writeText(value);
        radarCopy.textContent = "복사 완료";
      } catch {
        character.open = true;
        fallback.value = value;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
    };
    progress.append(heading, status, mapStatus, extraSettings, radarCopy, character);
    progress.ontoggle = () => {
      if (progress.open) {
        refresh();
        if (character.open) updateMonitor();
      }
    };
    character.ontoggle = () => {
      if (character.open) updateMonitor();
    };
    function showSnapshot() {
      const snapshot = monitor.marchSnapshot();
      if (stamp !== snapshot?.at || !snapshot) {
        stamp = snapshot?.at;
        parts2 = marchSummaryParts(snapshot);
        select.replaceChildren(...parts2.map((_, i) => new Option("복사 구간 " + (i + 1) + " / " + parts2.length, i)));
        select.hidden = parts2.length < 2;
        copy.disabled = !parts2.length;
        fallback.hidden = true;
        note.textContent = !parts2.length ? "ON으로 대열을 먼저 조사하세요" : parts2.length > 1 ? "구간별로 복사해서 전달하세요" : "행군 ID와 프로필 정보 제외";
      }
      if (!details.open) return;
      const value = diagnosticText(snapshot);
      if (data.textContent !== value) data.textContent = value;
    }
    details.ontoggle = showSnapshot;
    let previous;
    function updateMonitor() {
      const { time, rows } = monitor.read();
      if (root.hidden || !progress.open || !character.open) return;
      showSnapshot();
      title2.textContent = "캐릭터 상태 · " + time;
      const key = JSON.stringify([...rows]);
      if (key === previous) return;
      previous = key;
      list.replaceChildren();
      for (const [name, value] of rows) {
        const card = document.createElement("div"), head2 = document.createElement("strong");
        card.style.cssText = "background:#202938;border:1px solid #38465b;border-radius:7px;padding:9px;margin:6px 0;color:#e2e8f0;white-space:pre-line;line-height:1.65;overflow-wrap:anywhere;font-size:12px";
        head2.style.cssText = "display:block;color:#91caff;margin-bottom:3px";
        head2.textContent = name;
        card.append(head2, value);
        list.append(card);
      }
    }
    root.onTabShow = updateMonitor;
    const watch = setInterval(updateMonitor, 3e3);
    function refresh(helpClicked = false) {
      if (!recall.state().running) world.tick();
      const s = api.state();
      paint(button2, masterLabel, s.enabled);
      if (!s.enabled && rewardTask.state().enabled && rewardTask.state().idle) rewardTask.off();
      const states = controls.map((c) => c.task.state());
      const selected = states.findIndex((state) => state.enabled);
      const current = s.enabled ? controls.findIndex((c) => c.serviceName === s.active) : selected >= 0 && (!states[selected].idle || states[selected].waiting) ? selected : -1;
      const recallState = recall.state();
      paint(recallButton, recallState.running ? "복귀 중지" : "일반 행군 전체 복귀", recallState.running);
      recallButton.disabled = arkMoving || !recallState.running && (s.enabled || states.some((v, i) => v.enabled && (i >= 3 || !v.idle || v.waiting)));
      recallStatus.hidden = !recallState.message;
      if (recallStatus.textContent !== recallState.message) recallStatus.textContent = recallState.message;
      const watching = helpEnabled();
      const helping = watching && (!s.enabled || !s.active && helpClicked === true);
      paint(helpToggle, "길드지원", helping);
      helpToggle.setAttribute("aria-pressed", String(watching));
      if (watching && !helping) helpToggle.title = "길드지원 감시 중 · 클릭하여 중지";
      const lockArk = arkMoving || arkBusy();
      for (const el of arkButtons) {
        el.disabled = !!lockArk;
        el.style.opacity = lockArk ? "0.5" : "1";
      }
      button2.disabled = arkMoving || recallState.running || !s.enabled && selected >= 3;
      controls.forEach(({ name, toggle }, i) => {
        toggle.disabled = arkMoving || recallState.running || s.enabled || selected >= 3 && selected !== i;
        paint(toggle, name, s.enabled ? current === i : states[i].enabled);
        if (!s.enabled && states[i].enabled && states[i].idle) toggle.title = name + " 대기 중 · 클릭하여 중지";
        toggle.style.opacity = "1";
      });
      const mapState = states[0];
      mapStatus.hidden = s.enabled || !mapState.enabled && (!mapState.message || mapState.message === "꺼짐");
      const mapText = "지도 " + (mapState.enabled ? "ON" : "OFF") + " · " + (mapState.message || "대기");
      if (mapStatus.textContent !== mapText) mapStatus.textContent = mapText;
      slotCopy.hidden = !facilities.state().slotReport;
      const radarState = radarTask.state();
      radarCopy.hidden = false;
      if (radarState.enabled) radarCopy.textContent = "레이더 진단 복사";
      historyLog.add("올인원", (s.enabled ? "ON" : "OFF") + " · " + s.message);
      if (s.enabled && s.active) historyLog.add("실행", s.active);
      for (const [name, result] of Object.entries(s.results || {})) {
        historyLog.add(name, result.status + " · 확인 " + result.confirmed + "건 · 미확인 " + result.unconfirmed + "건");
      }
      controls.forEach(({ name }, i) => {
        const v = states[i];
        if (!s.enabled) historyLog.add(name, (v.enabled ? "ON" : "OFF") + (v.message ? " · " + v.message : "") + (v.count ? " · 처리 " + v.count + "건" : "") + (v.potions ? " · 포션 " + v.potions + "개" : ""));
      });
      historyLog.add("길드지원", watching ? guildHelp.status() : "OFF");
      historyLog.add("대열 복귀", recallState.message);
      if (progress.open) {
        const logText = historyLog.text();
        if (status.textContent !== logText) {
          const follow = !status.textContent || status.scrollHeight - status.scrollTop - status.clientHeight < 24;
          status.textContent = logText;
          if (follow) status.scrollTop = status.scrollHeight;
        }
      }
    }
    button2.onclick = () => {
      if (api.state().enabled) api.stop();
      else {
        standaloneHelp = false;
        managedHelp = daily.selected("길드지원");
        world.stop("전체 자동화 시작");
        api.start(tasks.filter((t) => daily.selected(t.name)).map((t) => t.name));
      }
      refresh();
    };
    const remove = installUserInterruption(document.defaultView || document, {
      active: () => recall.state().running || standaloneHelp || api.state().enabled || world.enabled() || controls.some((c) => c.task.state().enabled) || vein.state().enabled,
      stop: (event) => {
        if (button2.contains(event.target) || event.target?.closest?.("#topwar-unified-control-panel-v26")) return;
        const standaloneMap = !api.state().enabled && world.enabled();
        if (standaloneMap || recall.state().running) {
          const canvas = globalThis.cc?.game?.canvas || document.querySelector?.("#GameCanvas");
          const hit = canvas ? event.target === canvas || event.composedPath?.().includes(canvas) : event.target?.tagName === "CANVAS";
          if (!hit) return;
        }
        const reason = standaloneMap ? event.type === "wheel" ? "게임 화면 휠로 중지" : "게임 화면 클릭으로 중지" : "게임 직접 조작 · 자동화 중지";
        standaloneHelp = false;
        managedHelp = false;
        recall.stop();
        guildHelp.scan(false);
        if (radarTask.state().enabled) radarTask.off(reason);
        if (facilities.state().running) facilities.stop(reason);
        if (api.state().enabled) api.stop(reason);
        world.stop(reason);
        daily.stop(reason);
        for (const task of tasks.slice(0, 3)) {
          if (task.state().enabled) task.off(reason);
        }
        refresh();
      }
    });
    refresh();
    const id = setInterval(() => {
      if (root.isConnected) {
        refresh(guildHelp.scan(!recall.state().running && helpEnabled() && (api.state().enabled ? api.state().canHelp : !controls.slice(3).some((c) => c.task.state().enabled))));
        if (!root.hidden && progress.open && character.open && copy.disabled) showSnapshot();
      } else {
        clearInterval(id);
        clearInterval(watch);
        recall.stop();
        unlearn();
        daily.stop("패널 종료");
        remove();
        radarTask.off("패널 종료");
        world.stop("패널 종료");
        api.stop("패널 종료");
      }
    }, 500);
    return root;
  }

  // src/features/rewards/index.js
  var REWARD_TYPES = { 260617002: "보물상자", 260617003: "기갑상자", 260617004: "자원상자" };
  var rewardKey = (row) => `${row.serverId}:${row.cityReward.instanceId ?? `${row.x}:${row.y}:${row.cityReward.itemId}:${row.end}`}`;
  var SOURCES = ["https://datahub.progamer.info/api/v1/data/city-rewards", "https://reward.progamer.info/data/city-rewards.json", "https://raw.githubusercontent.com/hiphop5782/topwar-reward-finder/main/data/city-rewards.json"];
  function normalizeRewards(data, now = Date.now()) {
    if (!Array.isArray(data?.locations)) throw new Error("보상 목록 형식이 올바르지 않습니다.");
    const unique3 = /* @__PURE__ */ new Map();
    for (const row of data.locations) {
      const { serverId, x, y } = row || {};
      const end = Number(row?.cityReward?.endTimeMilli);
      if (![serverId, x, y].every((v) => v !== null && v !== "" && Number.isInteger(Number(v))) || Number(serverId) <= 0 || Number(x) < 0 || Number(y) < 0 || !Number.isFinite(end) || end <= now || !REWARD_TYPES[row?.cityReward?.itemId]) continue;
      const discoveredAt = [row.cityRewardSeenAt, row.foundAt].map((value) => Date.parse(value ?? "")).find(Number.isFinite) ?? 0;
      const item = { ...row, serverId: Number(serverId), x: Number(x), y: Number(y), end, discoveredAt };
      unique3.set(`${serverId}:${row.cityReward.instanceId ?? `${x}:${y}:${row.cityReward.itemId}:${end}`}`, item);
    }
    return [...unique3.values()].sort((a, b) => b.discoveredAt - a.discoveredAt || a.serverId - b.serverId);
  }
  async function loadRewards(fetcher = fetch, signal) {
    for (const [index, url] of SOURCES.entries()) {
      signal?.throwIfAborted();
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener("abort", abort, { once: true });
      const timeout = setTimeout(() => controller.abort(), 1e4);
      try {
        const response = await fetcher(`${url}?t=${Date.now()}`, { credentials: "omit", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return { rows: normalizeRewards(data), fallback: index > 0 };
      } catch (error) {
        signal?.throwIfAborted();
        if (index === SOURCES.length - 1) throw error;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abort);
      }
    }
  }
  async function moveToReward(row, env = window) {
    const busy = () => env.TOPWAR_RECOVERY?.hasActiveAutomation?.() || env.TOPWAR_QUICK_REWARD_DISPATCH?.busy?.() || env.TOPWAR_FULL_SCAN_DISPATCH?.busy?.();
    if (busy()) throw new Error("실행 중인 조사를 먼저 중지하세요.");
    if (!normalizeRewards({ locations: [row] }).length) throw new Error("만료되었거나 잘못된 보상입니다. 새로고침하세요.");
    if (!env.TOPWAR?.moveMapToStableUnified || !env.TOPWAR_NAV?.goto) throw new Error("게임 지도 기능이 아직 준비되지 않았습니다.");
    const ready = await env.TOPWAR_NAV.goto("WORLD", { timeout: 15e3 });
    if (!ready?.ok) throw new Error("실제 지도를 열지 못했습니다.");
    if (busy()) throw new Error("조사가 시작되어 이동을 취소했습니다.");
    if (Number(row.cityReward.endTimeMilli) <= Date.now()) throw new Error("보상이 만료되었습니다.");
    const result = await env.TOPWAR.moveMapToStableUnified(Number(row.x), Number(row.y), {
      serverId: Number(row.serverId),
      subMap: Number(row.subMap ?? 0),
      scale: 1,
      collectCache: false
    });
    if (!result?.ok) throw new Error("해당 서버·좌표 이동을 확인하지 못했습니다. 다시 시도하세요.");
    return result;
  }
  function createRewardsPage({ move: move2 = moveToReward, collect = collectAndShareReward } = {}) {
    const page = document.createElement("section");
    page.className = "tw-all-page";
    page.dataset.page = "rewards";
    page.innerHTML = `<style>
    .tw-reward-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-bottom:6px}
    .tw-reward-controls input,.tw-reward-controls select,.tw-reward-controls button{box-sizing:border-box;min-width:0;width:100%!important;height:32px!important;margin:0!important;padding:0 8px!important;border:1px solid #43516a;border-radius:6px;background:#243247;color:#e0eafa;font-size:11px;line-height:normal;white-space:nowrap}
    .tw-reward-controls button{cursor:pointer;background:#2c4667}
    .tw-reward-controls button:disabled{opacity:.55;cursor:default}
    .tw-reward-controls [hidden]{display:none!important}
    .tw-reward-controls [data-restore]{grid-column:1/-1}
    .tw-reward-row button{flex:none;height:28px!important;margin:0!important;border-radius:5px;font-size:11px;cursor:pointer}
    .tw-reward-row [data-move]{width:44px!important;padding:0!important;border:1px solid #476d9a;background:#294f7d;color:#edf5ff}
    .tw-reward-row [data-remove]{width:28px!important;padding:0!important;border:1px solid #5d4550;background:#392833;color:#efadb7;font-size:17px}
  </style><div class="tw-reward-controls">
    <input aria-label="보상 서버 번호" placeholder="전체 서버" type="number" min="1">
    <select aria-label="보상 종류"><option value="">전체 보상</option></select>
    <button type="button">새로고침</button>
    <button type="button" data-auto-refresh aria-pressed="false">자동 갱신 OFF</button>
    <button type="button" data-restore hidden>제거한 보상 복원</button></div>
    <div class="tw-reward-controls"><button type="button" data-collect aria-pressed="false">자동수집 OFF</button><select data-channel aria-label="자동수집 공유 채널"><option>길드</option><option>월드</option><option>공유 안 함</option></select></div>
    <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">자동수집: 기존 목록부터 확인하고 새 보상도 계속 수령·공유</div>
    <div data-status role="status" style="font-size:11px;margin-bottom:6px"></div>
    <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">최근 발견 순 · 목록 안에서 스크롤</div>
    <div data-list tabindex="0" aria-label="최근 발견 순 보상 목록" style="height:min(280px,45vh);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;border:1px solid #354154;border-radius:8px;background:#151e2b;padding:0 6px"></div>`;
    const server = page.querySelector("input"), type = page.querySelector("select");
    const refresh = page.querySelector("button"), status = page.querySelector("[data-status]");
    const list = page.querySelector("[data-list]");
    const autoRefresh = page.querySelector("[data-auto-refresh]");
    const restore = page.querySelector("[data-restore]");
    const collectButton = page.querySelector("[data-collect]"), channel = page.querySelector("[data-channel]");
    try {
      channel.value = localStorage.getItem("TOPWAR_REWARD_SHARE_CHANNEL") || "길드";
    } catch {
    }
    if (!["월드", "길드", "공유 안 함"].includes(channel.value)) channel.value = "길드";
    channel.addEventListener("change", () => {
      try {
        localStorage.setItem("TOPWAR_REWARD_SHARE_CHANNEL", channel.value);
      } catch {
      }
    });
    let managed = false, finished = false, receivedCount = 0, missed = 0;
    let collecting = false, baseline = false, arming = false, generation = 0;
    const queue = [], observed = /* @__PURE__ */ new Set();
    const stopCollect = () => {
      managed = false;
      collecting = false;
      arming = false;
      generation++;
      queue.length = 0;
      collectButton.textContent = "자동수집 OFF";
      collectButton.setAttribute("aria-pressed", "false");
      collectButton.style.background = "";
      channel.disabled = false;
    };
    let interruptedCollectClick = false;
    const removeUserInterruption = installUserInterruption(window, {
      active: () => !managed && (collecting || arming),
      stop: (event) => {
        interruptedCollectClick = event.type === "pointerdown" && event.composedPath().includes(collectButton);
        stopCollect();
        status.textContent = "직접 조작 감지 · 자동수집 중지";
      }
    });
    async function processQueue() {
      if (!collecting || moving) return;
      if (rewardAutomationBusy()) {
        status.textContent = `다른 조사 종료 대기 · 보상 ${queue.length}개 대기`;
        return;
      }
      let row;
      while (queue.length) {
        const candidate2 = queue.shift();
        if (candidate2.end <= Date.now() || hidden[rewardKey(candidate2)] > Date.now() || server.value && candidate2.serverId !== Number(server.value) || type.value && String(candidate2.cityReward.itemId) !== type.value || localStorage.getItem(`TOPWAR_REWARD_COLLECT_ATTEMPT_V1:${rewardKey(candidate2)}`)) continue;
        row = candidate2;
        break;
      }
      if (!row) {
        if (managed) finished = true;
        status.textContent = "처리할 미수령 보상 없음 · 새 보상 대기 중";
        return;
      }
      const run = generation;
      moving = true;
      render();
      try {
        const id = `TOPWAR_REWARD_COLLECT_ATTEMPT_V1:${rewardKey(row)}`;
        await collect(row, managed ? "공유 안 함" : channel.value, {
          move: move2,
          stopped: () => !collecting || generation !== run || lifetime.signal.aborted,
          onReceived: () => {
            recordCityReward(rewardKey(row));
            if (managed && generation === run) receivedCount++;
          },
          beforeClaim: () => localStorage.setItem(id, String(row.end)),
          status: (message) => {
            status.textContent = message;
          }
        });
      } catch (error) {
        if (!collecting || generation !== run || lifetime.signal.aborted) return;
        if (managed && !error.canContinue) missed++;
        if (error.canContinue) status.textContent = `${error.message} · 창 정리 완료, 다음 보상 진행`;
        else {
          stopCollect();
          status.textContent = `${error.message} · 자동수집 중지`;
        }
      } finally {
        moving = false;
        render();
      }
    }
    page.rewardTask = {
      name: "도시 보상",
      async on() {
        if (collecting || moving || loading || lifetime.signal.aborted) return;
        managed = true;
        finished = false;
        collecting = true;
        arming = true;
        baseline = false;
        const run = ++generation;
        queue.length = 0;
        observed.clear();
        channel.disabled = true;
        try {
          await reload();
          if (generation !== run) return;
          arming = false;
          if (!baseline) {
            status.textContent = "보상 목록 조회 실패 · 다음 회차 재시도";
            finished = true;
            return;
          }
          await processQueue();
          if (generation === run) finished = true;
        } catch (error) {
          if (generation === run) {
            status.textContent = error.message;
            stopCollect();
          }
        }
      },
      off() {
        if (managed) stopCollect();
      },
      state: () => ({
        enabled: collecting || moving,
        loading,
        idle: managed && finished && !moving,
        waiting: Number(moving || arming || loading),
        count: receivedCount,
        unconfirmed: missed,
        message: status.textContent
      })
    };
    const hiddenKey = "TOPWAR_HIDDEN_REWARDS_V1";
    let hidden = {};
    try {
      const saved = JSON.parse(localStorage.getItem(hiddenKey) || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) hidden = saved;
    } catch {
    }
    function saveHidden() {
      const now = Date.now();
      hidden = Object.fromEntries(Object.entries(hidden).filter(([, end]) => Number.isFinite(end) && end > now));
      try {
        localStorage.setItem(hiddenKey, JSON.stringify(hidden));
      } catch {
      }
    }
    saveHidden();
    for (const [id, label] of Object.entries(REWARD_TYPES)) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = label;
      type.append(option);
    }
    let rows = [], loading = false, moving = false, loaded = false;
    let autoTimer = null;
    const lifetime = new AbortController();
    const seenRewards = /* @__PURE__ */ new Map();
    function render() {
      restore.hidden = !Object.values(hidden).some((end) => end > Date.now());
      list.replaceChildren();
      const visible6 = rows.filter((row) => row.end > Date.now() && !(hidden[rewardKey(row)] > Date.now()) && (!server.value || row.serverId === Number(server.value)) && (!type.value || String(row.cityReward.itemId) === type.value)).sort((a, b) => b.discoveredAt - a.discoveredAt || a.serverId - b.serverId);
      if (!visible6.length) {
        list.textContent = loaded ? "표시할 보상이 없습니다." : "보상 목록을 불러오세요.";
        return;
      }
      for (const row of visible6) {
        const line = document.createElement("div");
        line.className = "tw-reward-row";
        line.style.cssText = "box-sizing:border-box;height:56px;display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid #303e51";
        const isNew = (seenRewards.get(rewardKey(row))?.highlightUntil ?? 0) > Date.now();
        if (isNew) line.style.cssText += ";background:#493b16;border-left:3px solid #facc15;padding-left:6px;border-radius:4px";
        const label = document.createElement("span");
        label.style.cssText = "flex:1;font-size:11px;overflow-wrap:anywhere;white-space:pre-line";
        label.textContent = `S${row.serverId} · ${REWARD_TYPES[row.cityReward.itemId]}
(${row.x}, ${row.y}) · ${Math.ceil((row.end - Date.now()) / 6e4)}분 남음`;
        if (isNew) {
          const badge = document.createElement("strong");
          badge.textContent = "NEW ";
          badge.style.color = "#fde047";
          label.prepend(badge);
        }
        const button2 = document.createElement("button");
        button2.textContent = "이동";
        button2.disabled = moving;
        button2.type = "button";
        button2.dataset.move = "true";
        button2.addEventListener("click", async () => {
          if (moving) return;
          moving = true;
          render();
          status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 이동 중…`;
          try {
            await move2(row);
            status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 이동 완료`;
          } catch (error) {
            status.textContent = error.message;
          } finally {
            moving = false;
            render();
          }
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "×";
        remove.title = "내 목록에서 제거";
        remove.setAttribute("aria-label", `S${row.serverId} (${row.x}, ${row.y}) 보상 제거`);
        remove.dataset.remove = "true";
        remove.addEventListener("click", () => {
          hidden[rewardKey(row)] = row.end;
          saveHidden();
          render();
          status.textContent = `S${row.serverId} (${row.x}, ${row.y}) 내 목록에서 제거됨`;
        });
        line.append(label, button2, remove);
        list.append(line);
      }
    }
    async function reload() {
      if (loading || lifetime.signal.aborted || managed && !arming) return;
      loading = true;
      refresh.disabled = true;
      status.textContent = "보상 목록 불러오는 중…";
      try {
        const result = await loadRewards(fetch, lifetime.signal);
        const now = Date.now();
        for (const [key, value] of seenRewards) if (value.end <= now) seenRewards.delete(key);
        for (const row of result.rows) {
          const key = rewardKey(row);
          if (!seenRewards.has(key)) seenRewards.set(key, { end: row.end, highlightUntil: loaded ? now + 6e4 : 0 });
        }
        rows = result.rows;
        loaded = true;
        if (collecting) {
          baseline = true;
          for (const row of rows) {
            const key = rewardKey(row);
            if (!observed.has(key)) {
              observed.add(key);
              queue.push(row);
            }
          }
        }
        status.textContent = `${rows.length}개 · ${(/* @__PURE__ */ new Date()).toLocaleTimeString()} 갱신 · ${result.fallback ? "저장본 (최신 조회 실패·반영 지연 가능)" : "최신 보상 목록"}`;
      } catch {
        status.textContent = "목록을 불러오지 못했습니다. 새로고침으로 다시 시도하세요.";
      } finally {
        loading = false;
        refresh.disabled = false;
        render();
      }
    }
    refresh.addEventListener("click", reload);
    collectButton.addEventListener("click", async () => {
      if (interruptedCollectClick) {
        interruptedCollectClick = false;
        return;
      }
      if (collecting || arming) {
        stopCollect();
        status.textContent = "자동수집 중지";
        return;
      }
      if (moving || loading) {
        status.textContent = "현재 이동·목록 조회가 끝난 뒤 켜주세요.";
        return;
      }
      arming = true;
      collecting = true;
      baseline = false;
      generation++;
      observed.clear();
      queue.length = 0;
      channel.disabled = true;
      collectButton.textContent = "자동수집 ON · 중지";
      collectButton.setAttribute("aria-pressed", "true");
      collectButton.style.background = "#15803d";
      await reload();
      arming = false;
      if (!baseline && collecting) {
        stopCollect();
        status.textContent = "기준 목록 조회 실패 · 자동수집을 켜지 못했습니다.";
      }
      if (collecting) void processQueue();
    });
    restore.addEventListener("click", () => {
      hidden = {};
      saveHidden();
      render();
      status.textContent = "제거한 보상을 복원했습니다.";
    });
    autoRefresh.addEventListener("click", () => {
      if (autoTimer !== null) {
        clearInterval(autoTimer);
        autoTimer = null;
      } else {
        void reload();
        autoTimer = setInterval(() => {
          if (!page.isConnected) {
            clearInterval(autoTimer);
            autoTimer = null;
            return;
          }
          void reload();
        }, 1e4);
      }
      const enabled = autoTimer !== null;
      autoRefresh.textContent = enabled ? "자동 갱신 ON · 10초" : "자동 갱신 OFF";
      autoRefresh.setAttribute("aria-pressed", String(enabled));
      autoRefresh.style.background = enabled ? "#15803d" : "";
      autoRefresh.style.color = enabled ? "#fff" : "";
    });
    server.addEventListener("input", render);
    type.addEventListener("change", render);
    page.onTabShow = () => {
      render();
      if (!loaded) void reload();
    };
    const timer2 = setInterval(() => {
      if (!page.isConnected) {
        clearInterval(timer2);
        return;
      }
      if (!page.hidden && !moving) render();
    }, 1e4);
    const collectTimer = setInterval(() => {
      if (!page.isConnected) {
        stopCollect();
        removeUserInterruption();
        clearInterval(collectTimer);
        return;
      }
      if (managed || !collecting || arming || moving) return;
      if (queue.length) void processQueue();
      else void reload();
    }, 1e4);
    page.destroy = () => {
      removeUserInterruption();
      stopCollect();
      clearInterval(collectTimer);
      lifetime.abort();
      clearInterval(autoTimer);
      clearInterval(timer2);
    };
    return page;
  }

  // src/automation-only.js
  var host = document.createElement("aside");
  host.id = "topwar-unified-control-panel-v26";
  host.style.cssText = "position:fixed;right:10px;top:10px;z-index:2147483646;width:min(350px,94vw);box-sizing:border-box;padding:8px;background:#111d2bf5;color:white;font:13px/1.5 sans-serif;border-radius:10px;max-height:95vh;overflow:auto";
  var head = document.createElement("button");
  head.id = "tw26-header";
  head.style.cssText = "width:100%;border:none;background:#24374d;color:white;padding:6px;border-radius:6px;cursor:pointer;margin-bottom:5px";
  head.textContent = "TW Automation · 접기";
  host.append(head);
  document.body.append(host);
  try {
    const rewards = createRewardsPage();
    rewards.hidden = true;
    rewards.querySelector("[data-channel]").value = "공유 안 함";
    const panel = servicePanel(rewards.rewardTask);
    panel.hidden = false;
    host.append(panel, rewards);
    let timer2;
    const update = () => {
      const heap = performance.memory;
      const pct = heap?.jsHeapSizeLimit ? Math.round(100 * heap.usedJSHeapSize / heap.jsHeapSizeLimit) + "% " : "";
      head.textContent = panel.hidden ? pct + "▾" : "TW Automation · 접기";
      head.title = panel.hidden ? (pct ? "JS 힙 " + pct + "· " : "") + "펼치기" : "접기";
      head.setAttribute("aria-expanded", String(!panel.hidden));
      head.setAttribute("aria-label", head.title);
    };
    head.onclick = () => {
      panel.hidden = !panel.hidden;
      host.style.right = panel.hidden ? "58px" : "10px";
      host.style.width = panel.hidden ? "max-content" : "min(350px,94vw)";
      host.style.padding = panel.hidden ? "0" : "8px";
      head.style.marginBottom = panel.hidden ? "0" : "5px";
      head.style.padding = panel.hidden ? "4px 8px" : "6px";
      head.style.fontSize = panel.hidden ? "11px" : "13px";
      clearInterval(timer2);
      update();
      if (panel.hidden) timer2 = setInterval(() => host.isConnected ? update() : clearInterval(timer2), 3e3);
    };
    update();
  } catch (e) {
    head.textContent = "자동화 초기화 실패 · " + e.message;
    throw e;
  }
  function findNewChatListPanel() {
    return sceneNodes(window).flatMap((n) => n._components || []).find((c) => c._chatShareLinkData || window.cc.js.getClassName(c) === "NewChatListPanel");
  }
  window.TOPWAR.findNewChatListPanel = findNewChatListPanel;
})();

})();
