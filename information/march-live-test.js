/* One selected preset, one real dispatch. May recall one bottom march only when queues are full.
 * Opens mail, finds the resulting dark-unit report, verifies its march ID, and reads stats automatically.
 * Never loops attacks, buys, speeds up, replenishes, or saves a preset. */
(() => {
    async function returnMarchTestToWorld() {
        const cc=window.cc;
        function activeComponent(type) {
            let found=null;
            function visit(n){if(!n?.activeInHierarchy)return;const c=n.getComponent(type);if(c)found=c;for(const child of n.children||[])visit(child);}
            visit(cc.director.getScene());return found;
        }
        const result={ok:false,closed:[],navigation:null};
        for(const type of ['BuyEnergyPanel','BattleReportComparisonPanel','NMailBattlePanel','NMailListPanel','NMailGroupPanel','NWorldMapNEnemy','WorldMapMonsterSearchComponentNew']){
            const c=activeComponent(type);if(!c)continue;
            const close=type==='BuyEnergyPanel'?c.OnCloseClick:c.close;
            if(typeof close!=='function')throw new Error(`${type}: 닫기 기능 없음`);
            close.call(c);const deadline=Date.now()+5000;
            while(activeComponent(type)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
            if(activeComponent(type))throw new Error(`${type}: 닫기 확인 실패`);
            result.closed.push(type);
        }
        const nav=window.TOPWAR_NAV;
        if(!nav?.goto||!nav.STATE?.WORLD)throw new Error('월드 복귀를 위한 통합 이동 기능 없음');
        result.navigation=await nav.goto(nav.STATE.WORLD);
        if(!result.navigation?.ok)throw new Error(result.navigation?.reason||'월드 복귀 실패');
        result.finalState=nav.detect?.()?.state||null;
        if(result.finalState!==nav.STATE.WORLD)throw new Error('월드 복귀 상태 확인 실패');
        result.ok=true;return result;
    }
    window.TOPWAR_MARCH_RETURN_TO_WORLD=returnMarchTestToWorld;
    async function runMarchLiveTest(options = {}) {
    if (options.number != null && (!Number.isInteger(options.number) || options.number < 1 || options.number > 8))
        throw new Error('부대 번호는 1~8 정수로 지정해 주세요.');
    if (window.TOPWAR_MARCH_LIVE_TEST?.running) throw new Error('실전 검증 진행 중');
    if (window.TOPWAR_MARCH_ENTRY_RUNNING) throw new Error('월드 이동·암흑 검색 진행 중');
    if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
    const cc = window.cc;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function allNodes(root = cc.director.getScene()) {
        const out = [];
        function visit(n) {if (!n?.activeInHierarchy) return; out.push(n); for (const child of n.children || []) visit(child);}
        visit(root); return out;
    }
    function find(type) {return allNodes().map(n => n.getComponent(type)).find(Boolean);}
    function verifyMarchComparison(comparison, marchId, selfUid) {
        if(!comparison)return {ok:false,reason:'능력치 창 없음'};
        const left=comparison._LeftPlayer;
        const index=comparison._fightIndex;
        const marches=comparison._MailData?.reportStr?.battle?.fightMarches;
        const indexedMarch=Array.isArray(marches)&&Number.isInteger(index)&&index>=0?marches[index]:null;
        const diagnostics={fightType:comparison._fightType,isAttacker:comparison._Attacker,
            leftUid:left?.uid==null?null:String(left.uid),leftMarchId:left?.marchId==null?null:String(left.marchId),
            fightIndex:index??null,indexedAttackMarchId:indexedMarch?.attMarchId==null?null:String(indexedMarch.attMarchId),
            expectedMarchId:marchId,expectedUid:String(selfUid)};
        const fail=reason=>({ok:false,reason,...diagnostics});
        if(Number(comparison._fightType)!==4)return fail('암흑 전투 유형 불일치');
        if(comparison._Attacker!==true)return fail('공격자 측 화면 아님');
        if(diagnostics.leftUid!==String(selfUid))return fail('왼쪽 플레이어 UID 불일치');
        if(diagnostics.leftMarchId!=null){
            if(diagnostics.leftMarchId!==marchId)return fail('왼쪽 플레이어 출정 ID 불일치');
            if(diagnostics.indexedAttackMarchId!=null&&diagnostics.indexedAttackMarchId!==marchId)return fail('선택된 전투 구간 출정 ID 불일치');
            return {ok:true,basis:'LEFT_PLAYER_MARCH_ID',...diagnostics};
        }
        if(diagnostics.indexedAttackMarchId===marchId)return {ok:true,basis:'REPORT_FIGHT_MARCH_INDEX',...diagnostics};
        return fail('능력치 창에서 출정 ID를 확인할 수 없음');
    }

    const energyUses=options._energyUses||[];
    async function replenishEnergy(){
        if(energyUses.length>=3)throw Error('체력 포션 사용 한도 도달 — 추가 사용·출정 중단');
        if(typeof window.TOPWAR_MARCH_ENERGY?.useOne!=='function')throw Error('체력 포션 모듈 없음');
        const use=await window.TOPWAR_MARCH_ENERGY.useOne();energyUses.push(use);
        window.TOPWAR_MARCH_ENERGY_LAST=energyUses;
        if(!use.ok)throw Object.assign(Error(use.reason),{energyUses});
    }
    let entryRecall = options._entryRecall||null;
    let panel = find('BattleEmPanel');
    if (!panel || !panel.fightNode?.activeInHierarchy) {
        window.TOPWAR_MARCH_ENTRY_RUNNING = true;
        try {
        const nav=window.TOPWAR_NAV;
        if (!nav?.goto || !nav.STATE?.WORLD) throw new Error('월드 이동을 위해 최신 통합 조사 스크립트가 필요합니다.');
        console.log('[부대 실전 검증] 열린 리포트 정리 → 월드 이동 → 암흑 검색창 조사');
        for (const type of ['BattleReportComparisonPanel','NMailBattlePanel','NMailListPanel','NMailGroupPanel']) {
            const opened=find(type);
            if (opened) {
                if (typeof opened.close!=='function') throw new Error(`${type}: 닫기 기능 확인 실패`);
                opened.close(); const end=Date.now()+5000;
                while(find(type)&&Date.now()<end) await sleep(100);
                if(find(type)) throw new Error(`${type}: 닫기 확인 실패`);
            }
        }
        const moved=await nav.goto(nav.STATE.WORLD);
        if (!moved?.ok) throw new Error(moved?.reason || '월드 이동 실패');
        const ui=find('NWorldMapUIComponent');
        if(typeof ui?.onBtnClickMonsterSearch!=='function') throw new Error('월드 유닛 검색 버튼 기능 확인 실패');
        if (!find('WorldMapMonsterSearchComponentNew')) ui.onBtnClickMonsterSearch();
        const end=Date.now()+7000;
        let search=null;
        while(Date.now()<end&&!search){
            search=find('WorldMapMonsterSearchComponentNew')?.node || allNodes().find(n=>/MonsterSearch/i.test(n.name));
            if(!search)await sleep(150);
        }
        if(!search)throw new Error('유닛 검색창 확인 실패 — 다른 검색·이벤트 이동을 추측 실행하지 않음');
        const entry={version:2,purpose:'MARCH_AUTOMATIC_ENTRY_SCHEMA',phase:'SEARCH_NOT_READY',
            dispatched:false,reason:'암흑 대상 선택·검색 버튼 동작을 확인할 개발 자료',components:[],buttons:[],texts:[]};
        const searchController=find('WorldMapMonsterSearchComponentNew');
        let captureRoot=search;
        if(searchController){
            await sleep(400);
            // Use the verified enemy-tab handler; do not inspect uninitialized prefab templates.
            searchController.onMonsterTabClick();
            const readyEnd=Date.now()+9000;
            let loaded=[];
            while(Date.now()<readyEnd){
                loaded=allNodes(searchController.node).map(n=>n.getComponent('WorldMapMonsterSearchCellComponent')).filter(c=>c?._data?.id!=null);
                if(loaded.length&&searchController._showIndex>=0)break;
                await sleep(200);
            }
            entry.loadedSearchCells=loaded.map(c=>({id:c._data.id,type:c._data.type,name:c.namelabel?.string||null,data:{...c._data}}));
            const dark=loaded.filter(c=>Number(c._data.type)===1&&/암흑/.test(String(c.namelabel?.string||'').replace(/\s/g,'')));
            // Group 61 + this localized name was verified against the user's successful dark report.
            // Other dark categories are not interchangeable with the tested target.
            const verifiedOdin=dark.filter(c=>Number(c._data.id)===61&&String(c.namelabel?.string||'').replace(/\s/g,'')==='암흑오딘육군');
            const chosen=verifiedOdin.length===1?verifiedOdin[0]:dark.length===1?dark[0]:null;
            if(chosen){
                searchController.typeToggleContainerEvent(chosen.node);
                await sleep(400);
                entry.searchSelection={id:chosen.getId(),type:chosen.getType(),name:chosen.namelabel?.string,
                    levelText:searchController.levelLabel?.string,minLevel:searchController._minLevel,maxLevel:searchController._maxLevel,
                    basis:verifiedOdin.length===1?'VERIFIED_DARK_ODIN_GROUP_61':'UNIQUE_DARK_ENEMY'};
                if(chosen.getType()!==1||!(searchController._maxLevel>0))throw new Error('암흑 적군 검색 설정 확인 실패');
                console.log('[부대 실전 검증] 암흑 유닛 선택 완료 → 실제 검색');
                searchController.onBtnClickMonsterSearch();
                const targetEnd=Date.now()+14000;
                while(Date.now()<targetEnd){
                    panel=find('BattleEmPanel');
                    if(panel?.fightNode?.activeInHierarchy)break;
                    if(find('NWorldMapNEnemy'))break;
                    await sleep(200);
                }
                panel=find('BattleEmPanel');
                if(!panel?.fightNode?.activeInHierarchy){
                    const enemyEnd=Date.now()+7000;
                    let enemy=find('NWorldMapNEnemy');
                    while(!enemy&&Date.now()<enemyEnd){await sleep(150);enemy=find('NWorldMapNEnemy');}
                    if(enemy){
                        const name=String(enemy.nameLabel?.string||'').replace(/\s/g,'');
                        if(name!=='암흑오딘육군'||typeof enemy.onBtnClickAtack!=='function')throw new Error('검색 대상이 검증된 암흑 오딘 육군과 다름');
                        const attack=allNodes(enemy.node).map(n=>({node:n,button:n.getComponent(cc.Button)})).find(row=>
                            row.button?.interactable!==false&&row.button?.clickEvents?.some(e=>e?.handler==='onBtnClickAtack'&&String(e.customEventData)==='0'));
                        if(!attack)throw new Error('일반 공격(customEventData=0) 버튼 확인 실패');
                        // The game's entry routine checks queue capacity before opening deployment.
                        // Free exactly one bottom march here if necessary; never select a different row.
                        const ui=find('NWorldMapUIMyMarchComponent');
                        const readQueue=()=>{
                            const m=String(ui?.myMarchLabel?.string||'').match(/(\d+)\s*\/\s*(\d+)/);
                            if(!m||Number(m[2])<=0)throw new Error('출정 편성 진입 전 대열 수 확인 실패');
                            return {used:Number(m[1]),max:Number(m[2])};
                        };
                        const q=readQueue();
                        if(q.used>=q.max){
                            const rows=(ui.cells||[]).filter(c=>c?.node?.activeInHierarchy&&c._marchId).sort((a,b)=>a.node.getSiblingIndex()-b.node.getSiblingIndex());
                            const bottom=rows[rows.length-1];
                            if(!bottom?.LastMarchItem||typeof bottom.sendRecallMarchToServer!=='function'||!bottom.getMarchInfo(bottom._marchId))throw new Error('편성 진입 전 맨 아래 회수 대열 검증 실패');
                            const id=String(bottom._marchId);
                            if(entryRecall?.requested)throw Error('체력 보충 후 대열이 다시 가득 참 — 추가 회수하지 않음');
                            entry.recallBeforeEntry={marchId:id,requested:true,returned:false};
                            console.log('[부대 실전 검증] 편성 진입 전 맨 아래 대열 회수 → 귀환 확인');
                            const control={stopped:false,stop(){this.stopped=true;}};window.TOPWAR_MARCH_ENTRY_CONTROL=control;
                            if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                            bottom.sendRecallMarchToServer();
                            const returnEnd=Date.now()+300000;
                            while(Date.now()<returnEnd){
                                if(control.stopped)throw new Error('사용자가 회수 후 검증 중단');
                                const current=readQueue();
                                if(current.used<current.max&&!(ui.cells||[]).some(c=>c?.node?.activeInHierarchy&&String(c._marchId)===id)){
                                    entry.recallBeforeEntry.returned=true;break;
                                }
                                await sleep(500);
                            }
                            if(!entry.recallBeforeEntry.returned)throw new Error('회수 대열 귀환 시간 초과 — 추가 회수·공격하지 않음');
                        }
                        if(!enemy.node?.activeInHierarchy||String(enemy.nameLabel?.string||'').replace(/\s/g,'')!=='암흑오딘육군')throw new Error('귀환 대기 중 암흑 대상 창이 변경됨');
                        console.log('[부대 실전 검증] 일반 공격 선택 → 출정 편성 진입');
                        if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                        enemy.onBtnClickAtack(null,'0');
                        let deployEnd=Date.now()+12000;
                        while(Date.now()<deployEnd){
                            if(find('BuyEnergyPanel')){
                                await replenishEnergy();
                                if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                                if(!enemy.node?.activeInHierarchy){
                                    if((options._energyReentries||0)>=3)throw Error('체력 보충 후 암흑 대상 재검색 한도 초과');
                                    window.TOPWAR_MARCH_ENTRY_RUNNING=false;
                                    return await runMarchLiveTest({...options,_energyUses:energyUses,
                                        _entryRecall:entry.recallBeforeEntry||entryRecall,_energyReentries:(options._energyReentries||0)+1});
                                }
                                enemy.onBtnClickAtack(null,'0');deployEnd=Date.now()+12000;
                            }
                            panel=find('BattleEmPanel');if(panel?.fightNode?.activeInHierarchy)break;await sleep(200);
                        }
                        entry.attackEntryMode='SINGLE_ATTACK_0';entry.energyUses=energyUses;
                    }
                }
                entry.purpose='MARCH_TARGET_ACTION_SCHEMA';entry.phase=panel?'DEPLOYMENT_OPENED':'DARK_SEARCH_SENT';
                entry.reason='암흑 검색 후 대상 화면에서 출정 편성 진입 기능 확인';
                captureRoot=cc.director.getScene();
            }else if(loaded.length){
                entry.phase=dark.length?'DARK_SEARCH_AMBIGUOUS':'DARK_SEARCH_CELL_NOT_FOUND';
                entry.reason='실제 로드된 적군 항목을 확인해야 하므로 임의 항목은 검색하지 않음';
            }
        }
        function plain(value,depth=0,seen=new Set()){
            if(value==null||['string','number','boolean'].includes(typeof value))return value;
            if(typeof value!=='object'||depth>5||seen.has(value))return;
            if(value instanceof cc.Node)return {node:value.name,active:value.activeInHierarchy};
            if(value instanceof cc.Component)return {component:cc.js.getClassName(value)};
            if(cc.Asset&&value instanceof cc.Asset)return;
            seen.add(value);let out;
            if(Array.isArray(value))out={length:value.length,sample:value.slice(0,60).map(v=>plain(v,depth+1,seen))};
            else{out={};for(const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(value))){
                if(!('value'in d)||/^__/.test(k)||/token|secret|password|texture|material/i.test(k))continue;
                const v=plain(d.value,depth+1,seen);if(v!==undefined)out[k]=v;
            }}seen.delete(value);return out;
        }
        const seenTypes=new Set();
        for(const n of allNodes(captureRoot)){
            if(captureRoot!==search){const parts=[];for(let p=n;p;p=p.parent)parts.unshift(p.name);if(!parts.join('/').includes('/PopLayer/'))continue;}
            const texts=[n.getComponent(cc.Label)?.string,n.getComponent(cc.RichText)?.string].filter(Boolean);
            if(texts.length)entry.texts.push({node:n.name,texts});
            for(const c of (n._components||[]).filter(Boolean)){
                const type=cc.js.getClassName(c);
                for(const e of Array.isArray(c.clickEvents)?c.clickEvents.filter(Boolean):[])entry.buttons.push({node:n.name,component:e.component,handler:e.handler,customEventData:e.customEventData});
                if(/^(cc|sp)\./.test(type))continue;
                const fields={};for(const [k,d]of Object.entries(Object.getOwnPropertyDescriptors(c))){
                    if('value'in d&&!/^__/.test(k)&&/data|cfg|config|list|level|type|tab|select|index|id|search|target/i.test(k)){const v=plain(d.value);if(v!==undefined)fields[k]=v;}
                }
                const item={node:n.name,type,fields};
                if(!seenTypes.has(type)){
                    seenTypes.add(type);item.methods={};
                    for(let p=c,depth=0;p&&p!==Object.prototype&&depth<4;p=Object.getPrototypeOf(p),depth++){
                        for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(p))){
                            if(typeof d.value==='function'&&!/^(constructor|__|cpn|destroy|schedule|unschedule|addComponent|getComponent)/.test(k))item.methods[k]??=String(d.value).slice(0,22000);
                        }
                    }
                }
                entry.components.push(item);
            }
        }
        window.TOPWAR_MARCH_ENTRY_SCHEMA=entry;
        console.log(entry);
        const text=JSON.stringify(entry,null,2);
        if(!panel?.fightNode?.activeInHierarchy){
            if(!options.silentCopy&&typeof copy==='function'){copy(text);console.log('암흑 검색 진입 결과를 복사했습니다. 아직 출정하지 않았습니다.');}else console.log(entry);
            return entry;
        }
        const first=options.number ?? window.TOPWAR_PRESET_SURVEY_RESULT?.candidateNumbers?.[0] ?? (options.prepareOnly?1:null);
        if(!first)throw new Error('자동 선택할 검증된 부대 번호가 없음');
        const preset=panel.presetMarchBtnList?.find(n=>Number(n.name)===first-1);
        if(!preset)throw new Error('검증된 번호의 편성 버튼 없음');
        panel.onPresetMarchBtnClick({target:preset.getChildByName('normal')||preset.getChildByName('selected')});
        await sleep(1100);
        entryRecall = entry.recallBeforeEntry || entryRecall;
        } catch(error) {error.energyUses=energyUses;throw error;} finally { window.TOPWAR_MARCH_ENTRY_RUNNING = false; }
    }
    if(options.number != null && panel._PresetMarchNum !== options.number-1){
        const preset=panel.presetMarchBtnList?.find(n=>Number(n.name)===options.number-1);
        if(!preset?.activeInHierarchy)throw new Error('지정한 부대 번호 버튼 사용 불가');
        panel.onPresetMarchBtnClick({target:preset.getChildByName('normal')||preset.getChildByName('selected')});
        await sleep(1100);
        if(panel._PresetMarchNum!==options.number-1)throw new Error('지정 부대 선택 확인 실패');
    }
    if(options.prepareOnly)return {ok:true,purpose:'DEPLOYMENT_PREPARED',number:panel._PresetMarchNum+1,recall:entryRecall,energyUses};
    const number = panel._PresetMarchNum + 1;
    if (!Number.isInteger(number) || number < 1) throw new Error('먼저 저장 부대1을 선택해 주세요.');
    const survey = window.TOPWAR_PRESET_SURVEY_RESULT?.presets?.find(p => p.number === number);
    if (!survey?.eligible) throw new Error('이 번호의 편성 조사 결과가 없습니다. 먼저 번호별 편성 조사 후 조사 후보 번호를 선택해 주세요.');
    const readParams = () => JSON.parse(JSON.stringify(panel.getBattleParams()));
    const initial = readParams();
    function key(p) {
        return JSON.stringify({heroes: p.heroList, formation: p.formationV2 ?? null,
            units: [...(p.armyListNew || [])].sort((a,b) => a.pos-b.pos), extra: p.extraArmy ?? null});
    }
    if (key(initial) !== key(survey.params)) throw new Error('편성 조사 이후 영웅·유닛 구성이 달라졌습니다. 다시 편성 조사해 주세요.');
    if (![101,201,301].includes(survey.armyTypes?.[0]) || survey.armyTypes.length !== 1) throw new Error('단일 군종 확인 실패');
    function fullness() {
        const match = String(panel.heroArmyNum?.string || '').replace(/,/g, '').match(/(\d+)\s*\/\s*(\d+)/);
        if (!match || Number(match[2]) <= 0) throw new Error('편성 정원 확인 실패');
        const current = Number(match[1]), max = Number(match[2]);
        const count = initial.armyListNew.reduce((sum,u) => sum + Number(u.armyNum), 0);
        if (![count, count + Number(initial.extraArmy?.armyNum || 0)].includes(current)) throw new Error('편성 수량·표시 수량 불일치');
        if (current !== max) throw new Error('유닛이 정원을 채우지 못한 부대는 출정하지 않습니다.');
        return {current, max};
    }
    const filled = fullness();
    function marchUI() {
        const ui = find('NWorldMapUIMyMarchComponent');
        if (!ui) throw new Error('출정 대열 UI를 찾지 못했습니다.');
        return ui;
    }
    function queue() {
        const ui = marchUI();
        const m = String(ui.myMarchLabel?.string || '').match(/(\d+)\s*\/\s*(\d+)/);
        if (!m || Number(m[2]) <= 0) throw new Error('출정 대열 사용량 확인 실패');
        return {used: Number(m[1]), max: Number(m[2])};
    }
    function cells() {return (marchUI().cells || []).filter(c => c?.node?.activeInHierarchy && c._marchId);}
    function ids() {return new Set(cells().map(c => String(c._marchId)));}
    const state = {running: true, stopped: false, stop() {this.stopped = true;}};
    window.TOPWAR_MARCH_LIVE_TEST = state;
    const result = {version: 4, purpose: 'SINGLE_REAL_MARCH_TEST', reportNavigation: 'AUTOMATIC', ok: false, phase: 'PRECHECK',
        number, armyType: survey.armyTypes[0], armyName: survey.armyName, params: initial, filled,
        dispatchCalls: 0, energyUses, recall: entryRecall, candidateMarchId: null, report: null, errors: []};
    window.TOPWAR_MARCH_LIVE_RESULT = result;
    function phase(text) {result.phase = text; options.progress?.(text,number); console.log('[부대 실전 검증]', text);}
    async function until(check, timeout, message) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
            if (state.stopped) throw new Error('사용자가 검증 중단');
            const value = check(); if (value) return value;
            await sleep(250);
        }
        throw new Error(message);
    }
    async function openMatchingDarkReport(marchId, earliestTime) {
        await until(() => !find('BattleEmPanel'), 20000, '출정 편성 창이 닫히지 않아 우편 진입 중단');
        if (!find('NMailGroupPanel')) {
            const mailNode = allNodes().find(n => {
                const parts = []; for (let p=n;p;p=p.parent) parts.unshift(p.name);
                return /\/RightBottom\/btnMail\/btnMail$/.test(parts.join('/'));
            });
            const button = mailNode?.getComponent(cc.Button);
            const events = button?.clickEvents?.filter(e => e && e.handler === 'onClick');
            if (!button || button.interactable === false || !events?.length) throw new Error('우편 버튼의 실제 클릭 이벤트 확인 실패');
            if (typeof cc.Component?.EventHandler?.emitEvents !== 'function') throw new Error('우편 클릭 이벤트 실행 기능 없음');
            cc.Component.EventHandler.emitEvents(events, {target: mailNode, currentTarget: mailNode});
        }
        const group = await until(() => find('NMailGroupPanel'), 8000, '우편 그룹 창 진입 실패');
        const dark = await until(() => allNodes(group.node).map(n=>n.getComponent('NMailGroupItem')).find(c=>Number(c?.itemData?.showType)===6),
            5000, '암흑 군단 우편 그룹 확인 실패');
        group.btn_itemPress({currentTarget: dark.node});
        const listPanel = await until(() => {
            const c=find('NMailListPanel'); return Number(c?._mailGroupData?.showType)===6?c:null;
        }, 8000, '암흑 군단 우편 목록 진입 실패');
        const inspected = new Set();
        const end = Date.now()+240000;
        while (Date.now()<end) {
            if (state.stopped) throw new Error('사용자가 검증 중단');
            listPanel.loadMails();
            await sleep(1000);
            const candidates=allNodes(listPanel.node).map(n=>n.getComponent('NMailItem')).filter(c=>
                c?.mailData && Number(c.mailData.mailType)===11 && Number(c.mailData.sendTime)>=earliestTime-60 &&
                !inspected.has(String(c.mailData.mailId))).sort((a,b)=>Number(b.mailData.sendTime)-Number(a.mailData.sendTime));
            for (const item of candidates) {
                if (state.stopped) throw new Error('사용자가 검증 중단');
                const mailId=String(item.mailData.mailId);
                inspected.add(mailId);
                item.ClickItem();
                const mail=await until(()=>{
                    const c=find('NMailBattlePanel'); return String(c?.mailData?.mailId)===mailId?c:null;
                },8000,'전투 우편 상세 열기 실패');
                const widget=await until(()=>find('NBPWidgetArmyListNew'),8000,'전투 우편 유닛 정보 준비 실패');
                const md=widget.m_marchData;
                if (String(md?.attMarchId)===marchId) {
                    result.reportNavigationInspectedCount=inspected.size;
                    return;
                }
                // A different/new concurrent report is not evidence for this dispatch.
                mail.close();
                await until(()=>!find('NMailBattlePanel'),4000,'다른 출정 우편 닫기 실패');
            }
            await sleep(2000);
        }
        throw new Error('출정 ID가 일치하는 새 암흑 리포트 자동 탐색 시간 초과');
    }
    try {
        const beforeQueue = queue(); result.beforeQueue = beforeQueue;
        if (beforeQueue.used >= beforeQueue.max) {
            if(entryRecall?.requested)throw Error('이미 회수한 흐름에서 대열이 다시 가득 참 — 추가 회수하지 않음');
            const ordered = cells().sort((a,b) => a.node.getSiblingIndex()-b.node.getSiblingIndex());
            const bottom = ordered[ordered.length-1];
            if (!bottom?.LastMarchItem || typeof bottom.sendRecallMarchToServer !== 'function' || !bottom.getMarchInfo(bottom._marchId))
                throw new Error('맨 아래 대열·회수 기능 검증 실패');
            const id = String(bottom._marchId);
            result.recall = {marchId: id, requested: false, returned: false};
            phase('맨 아래 대열 1개 회수 요청');
            if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                            bottom.sendRecallMarchToServer(); result.recall.requested = true;
            await until(() => {
                const q = queue(); return !ids().has(id) && q.used < q.max;
            }, 300000, '대열 귀환 확인 시간 초과 — 추가 회수·출정하지 않음');
            result.recall.returned = true;
        }
        if (state.stopped) throw new Error('사용자가 검증 중단');
        if (!panel.node?.activeInHierarchy || panel._PresetMarchNum + 1 !== number || key(readParams()) !== key(initial))
            throw new Error('출정 직전 편성 또는 화면이 변경됨');
        fullness();
        const baseline = ids();
        const q = queue(); if (q.used >= q.max) throw new Error('출정 직전 대열이 다시 가득 참');
        phase('현재 선택한 암흑 유닛에 실제 출정 1회');
        result.dispatchStartedAt = Math.floor(Date.now()/1000);
        result.dispatchCalls = 1;
        if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
        panel.StartFight(); // The same verified action as the visible 출정 button; no direct request or bypass.
        let marchId=null,dispatchDeadline=Date.now()+20000;
        while(Date.now()<dispatchDeadline){
            if(state.stopped||window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
            const added=[...ids()].filter(id=>!baseline.has(id));
            if(added.length>1)throw Error('새 대열이 여러 개 생겨 출정 연결이 불명확함');
            if(added.length===1){marchId=added[0];break;}
            if(find('BuyEnergyPanel')){
                await replenishEnergy();
                if(!panel.node?.activeInHierarchy||panel._PresetMarchNum+1!==number||key(readParams())!==key(initial))throw Error('체력 보충 후 편성 변경됨');
                if([...ids()].some(id=>!baseline.has(id)))throw Error('체력 보충 중 새 출정 감지 — 재출정 중단');
                if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
                fullness();result.dispatchCalls++;panel.StartFight();dispatchDeadline=Date.now()+20000;
            }
            await sleep(250);
        }
        if(!marchId)throw Error('출정 성공 확인 실패 — 확인되지 않은 오류에서는 재출정하지 않음');
        result.candidateMarchId = marchId;
        phase('우편 → 암흑 군단 → 새 전투 리포트 자동 탐색');
        await openMatchingDarkReport(marchId, result.dispatchStartedAt);
        const report = await until(() => {
            const mail = find('NMailBattlePanel');
            const list = find('NBPWidgetArmyListNew');
            const md = list?.m_marchData;
            if (!mail?.mailData || !md || String(md.attMarchId) !== marchId) return null;
            const detail = list.m_detailData || mail.mailDetailData;
            if (Number(detail?.reportStr?.battle?.fightType) !== 4 || Number(mail.mailData.mailType) !== 11)
                throw new Error('출정 ID는 일치하지만 암흑 전투 리포트 유형이 아님');
            const power = Number(md.attBattlePowerVal), count = Number(md.attArmyNum), extraCount = Number(md.attExtraArmyNum || 0);
            if (!Number.isFinite(power) || power <= 0 || !Number.isInteger(count) || count <= 0 || !Number.isInteger(extraCount) || extraCount < 0) throw new Error('리포트 실제 전투력·출정 수 확인 실패');
            return {mail, list, md, power, count, extraCount};
        }, 240000, '일치하는 암흑 전투 리포트 확인 시간 초과');
        result.report = {marchId, reportId: String(report.mail.mailData.reportId), mailId: String(report.mail.mailData.mailId),
            sendTime: report.mail.mailData.sendTime, actualPower: report.power, primaryTroops: report.count,
            reinforcementTroops: report.extraCount, totalTroops: report.count + report.extraCount};
        phase('일치 리포트 확인 완료 — 능력치 화면 열기');
        report.list.onDetailButtonClick();
        const comparison = await until(() => {
            const c = find('BattleReportComparisonPanel');
            const match=verifyMarchComparison(c,marchId,report.mail.mailData.toUser);
            result.comparisonDiagnostics=match;
            if(!match.ok)return null;
            result.report.comparisonBinding=match.basis;
            return c;
        }, 8000, '능력치 화면의 본인 출정 ID 확인 실패');
        await sleep(800);
        const statIds = {101:[980101,980201,930101,930001,990203],201:[980102,980202,930102,930002,990204],301:[980103,980203,930103,930003,990205]}[result.armyType].concat(990202);
        const stats = statIds.map(id => {
            const node = comparison.BuffContent?.children?.find(n => n.name === String(id));
            const label = name => node?.getChildByName(name)?.getComponent(cc.Label)?.string ?? null;
            return {id, name: label('name'), value: label('left')};
        });
        // InitBuffs omits zero-only rows. Rebuild its pool with the game's own grouping/filtering rules
        // before accepting an absent armor row as zero; missing/unreadable report data stays unknown.
        const leftEffects=comparison._LeftPlayer?.effectBuffs;
        const special=comparison._leftSpecialBuff;
        if(Array.isArray(leftEffects)&&(!special||Array.isArray(special.effects))&&
            typeof comparison.AddOneBuffToBuffPool==='function'&&typeof comparison.checkBuffSkip==='function'){
            let pool={};
            for(const effect of [...leftEffects,...(special?.effects||[])]){
                const id=effect.id||effect.bufid,value=effect.id?effect.val:effect.value;
                if(!Number.isFinite(Number(id))||!Number.isFinite(value))throw Error('리포트 원본 능력치 형식 확인 실패');
                if(!comparison.checkBuffSkip(id))pool=comparison.AddOneBuffToBuffPool(id,value,pool,true);
            }
            const armorNames={990203:'육군 방어도 증가',990204:'해군 방어도 증가',990205:'공군 방어도 증가',990202:'전체 방어도 증가'};
            for(const stat of stats){
                if(stat.name==null&&stat.value==null&&armorNames[stat.id]&&pool[stat.id]==null){
                    Object.assign(stat,{name:armorNames[stat.id],value:'0%',source:'REPORT_EFFECT_POOL_ZERO',rawValue:0});
                }
            }
        }
        result.report.stats = stats;
        if (stats.some(s => s.name == null || s.value == null)) throw new Error('필수 군종 능력치 누락');
        result.ok = true; phase('실제 출정·리포트 연결·군종 스펙 검증 완료');
    } catch (error) {result.errors.push(String(error)); phase('미완료 — 오류 확인 필요');}
    finally {
        try {
            phase('능력치·리포트·우편 창 닫기 → 월드 복귀');
            result.worldReturn=await returnMarchTestToWorld();
            phase(result.ok?'실제 출정·리포트 수집·월드 복귀 완료':'조사 미완료 · 월드 복귀 완료');
        } catch(error) {
            result.ok=false;
            result.worldReturn={ok:false,reason:String(error)};
            result.errors.push('마무리 실패: '+String(error));
            phase('월드 복귀 미완료 — 오류 확인 필요');
        }
        state.running = false;
        window.TOPWAR_MARCH_LIVE_RESULT = result;
        console.log(result);
        const text = JSON.stringify(result, null, 2);
        if(!options.silentCopy){if (typeof copy === 'function') {copy(text); console.log('검증 결과 복사 완료');} else console.log(text);}
    }
    return result;
    }
    window.TOPWAR_MARCH_LIVE_RUN = runMarchLiveTest;
    return runMarchLiveTest(window.TOPWAR_MARCH_LIVE_OPTIONS || {});
})();
