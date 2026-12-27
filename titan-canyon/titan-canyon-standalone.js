// Titan Canyon Standalone v1.2.2 — 게임의 cc 런타임만 사용. 올인원 및 외부 라이브러리 불필요.
(() => {
  const G = globalThis;
  const host = typeof canyonToolHost !== 'undefined' ? canyonToolHost : null;
  const panelId = host ? 'tc-inline-register' : 'tc-standalone-register';
  const previous = document.getElementById(panelId);
  if (previous && [...previous.querySelectorAll('button')].some(b => b.textContent === '참가자 화면 열기' && b.disabled)) throw Error('화면 이동이 끝난 뒤 다시 실행해주세요.');
  const drafts = previous ? [...previous.querySelectorAll('textarea')].map(el => el.value) : [];
  previous?.remove();
  const norm = s => String(s).trim().normalize('NFC');
  const names = s => [...new Set(s.split(/[,\s]+/u).map(norm).filter(Boolean))];
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  function nodes() {
    const scene = G.cc?.director?.getScene();
    if (!scene) throw Error('게임 로딩 후 실행해주세요.');
    const stack = [scene], result = [];
    while (stack.length && result.length < 20000) {
      const n = stack.pop();
      if (!G.cc.isValid(n) || !n.activeInHierarchy) continue;
      result.push(n); stack.push(...(n.children || []));
    }
    return result;
  }
  const component = type => nodes().flatMap(n => n._components || []).find(c => G.cc.js.getClassName(c) === type);
  async function waitFor(fn, message) {
    const until = Date.now() + 12000;
    while (Date.now() < until) {
      const result = fn(); if (result) return result;
      await pause(150);
    }
    throw Error(message);
  }
  async function openEditor(legion, report) {
    let editor = component('NewCABAllianceMemberPanel');
    if (editor) {
      if (Number(editor._tabIndex) !== legion) throw Error('다른 군단의 편집 화면이 열려 있습니다. 해당 화면을 닫고 다시 실행해주세요.');
    } else {
      let main = component('NewCABActivityMainPanel');
      if (!main) {
        let activity = component('ActivityComponent');
        if (!activity) {
          report('활동 화면을 여는 중…');
          const entries = nodes().filter(n => n.name === 'IconActivityRegular');
          if (entries.length !== 1) throw Error('일반 활동 버튼을 찾지 못했습니다. 월드 또는 기지 화면에서 실행해주세요.');
          const b = entries[0].getComponent(G.cc.Button);
          if (!b?.clickEvents?.length || b.interactable === false) throw Error('활동 버튼을 사용할 수 없습니다.');
          G.cc.Component.EventHandler.emitEvents(b.clickEvents, b);
          activity = await waitFor(() => component('ActivityComponent'), '활동 화면 열기 시간 초과');
        }
        report('거인의협곡을 여는 중…');
        if (Number(activity._curShowActivityId) !== 20230411) {
          const link = await waitFor(() => activity._toggleHandlerByActivityId?.[20230411], '거인의협곡 활동 탭이 없습니다.');
          const toggle = link.toggleComponent;
          if (!toggle?.node?.activeInHierarchy || toggle.interactable === false) throw Error('거인의협곡 탭을 사용할 수 없습니다.');
          let emitted = false;
          const events = toggle.checkEvents || [], probe = { emit() { emitted = true; } };
          events.push(probe);
          try { if (typeof toggle.check === 'function') toggle.check(); else toggle.isChecked = true; }
          finally { const i = events.indexOf(probe); if (i >= 0) events.splice(i, 1); }
          await pause(150);
          if (Number(activity._curShowActivityId) !== 20230411 && !emitted) {
            if (typeof toggle._emitToggleEvents === 'function') toggle._emitToggleEvents();
            else { G.cc.Component.EventHandler.emitEvents(events, toggle); toggle.node.emit?.('toggle', toggle); }
          }
        }
        main = await waitFor(() => component('NewCABActivityMainPanel'), '거인의협곡 화면 열기 시간 초과');
      }
      await waitFor(() => main._data?.signedList, '거인의협곡 정보 로딩 시간 초과');
      if (!main._data.signedList[legion]?.battleBT) throw Error('선택한 군단은 참가 신청된 전투가 없습니다.');
      report(`${legion + 1}군단 참가자 관리 화면을 여는 중…`);
      let list = component('NewCABChoiceMemberListPanel');
      if (!list) {
        main.managerClick();
        list = await waitFor(() => component('NewCABChoiceMemberListPanel'), '관리 화면 열기 시간 초과');
      }
      list.legionTabClick(null, String(legion));
      (legion === 0 ? list.legionOneToggle : list.legionTwoToggle).isChecked = true;
      if (Number(list._tabIndex) !== legion || !list.choiceNode?.active) throw Error('참가자를 편집할 수 없습니다. 기간과 권한을 확인해주세요.');
      list.choiceClick();
      editor = await waitFor(() => component('NewCABAllianceMemberPanel'), '편집 화면 열기 실패. 게임의 권한 안내를 확인해주세요.');
      if (Number(editor._tabIndex) !== legion) throw Error('열린 편집 화면의 군단이 다릅니다.');
    }
    await waitFor(() => Array.isArray(editor._data) && editor._data.some(r => r.uid != null), '멤버 목록 로딩 시간 초과');
    return editor;
  }
  function findPanel() {
    const cc = G.cc;
    if (!cc?.director?.getScene()) throw Error('게임 프레임에서 실행해주세요.');
    const stack = [cc.director.getScene()], panels = [];
    while (stack.length) {
      const n = stack.pop();
      if (!cc.isValid(n) || !n.activeInHierarchy) continue;
      for (const c of n._components || []) {
        if (cc.js.getClassName(c) === 'NewCABAllianceMemberPanel') panels.push(c);
      }
      stack.push(...(n.children || []));
    }
    if (panels.length !== 1) throw Error('거인의협곡 참가자 편집 화면 하나를 열어주세요.');
    return panels[0];
  }
  function findCell(panel) {
    const stack = [panel.node];
    while (stack.length) {
      const n = stack.pop();
      if (!G.cc.isValid(n) || !n.activeInHierarchy) continue;
      const c = (n._components || []).find(c => G.cc.js.getClassName(c) === 'NewCABAllianceMemberCell');
      if (c?.memberNode?.active && c._data?.uid != null) return c;
      stack.push(...(n.children || []));
    }
    throw Error('멤버 행이 보이도록 검색어를 지우거나 목록을 펼쳐주세요.');
  }
  function withCell(panel, fn) {
    const cell = findCell(panel), data = cell._data, index = cell._index;
    try { return fn(cell); }
    finally { if (G.cc.isValid(cell.node)) cell.UpdateItem(data, index); }
  }
  function plan(panel, official, reserve) {
    const input = [names(official), names(reserve)];
    if (!input.flat().length) throw Error('이름을 쉼표·띄어쓰기·줄바꿈으로 구분해 입력해주세요.');
    const overlap = input[0].filter(n => input[1].includes(n));
    if (overlap.length) throw Error('정식·예비에 동시에 입력됨: ' + overlap.join(', '));
    if (!Array.isArray(panel._data)) throw Error('멤버 목록이 아직 로딩되지 않았습니다.');
    const rows = panel._data.filter(r => r.uid != null), tasks = [], errors = [];
    input.forEach((list, role) => list.forEach(name => {
      const matches = rows.filter(r => [r.name, r.searchName].some(v => v != null && norm(v) === name));
      const unique = [...new Map(matches.map(r => [String(r.uid), r])).values()];
      if (unique.length !== 1) errors.push(`${name}: ${unique.length ? '동명이인' : '목록에서 찾지 못함'}`);
      else tasks.push({ name, role, data: unique[0] });
    }));
    if (errors.length) throw Error(errors.join('\n'));
    withCell(panel, cell => {
      for (const task of tasks) {
        cell.UpdateItem(task.data, 0);
        task.existing = cell.checkTag.active ? 0 : cell.subCheckTag.active ? 1 : -1;
        if (task.existing < 0 && !cell.toggleNode.active) errors.push(`${task.name}: 참가 선택 불가`);
        if (task.existing >= 0 && task.existing !== task.role) errors.push(`${task.name}: 이미 다른 구분으로 선택되어 있음`);
      }
    });
    if (errors.length) throw Error(errors.join('\n'));
    return tasks;
  }
  function clearSelection() {
    const panel = findPanel();
    if (!Array.isArray(panel._data) || !panel._data.some(r => r.uid != null)) throw Error('멤버 목록 로딩 후 실행해주세요.');
    // 화면에 보이는 행이나 검색 결과(_tempData)가 아닌 전체 멤버 데이터 사용.
    const rows = [...new Map(panel._data.filter(r => r.uid != null).map(r => [String(r.uid), r])).values()];
    let cleared = 0;
    try {
      withCell(panel, cell => {
        for (const row of rows) {
          for (const role of [0, 1]) {
            cell.UpdateItem(row, 0);
            if (!(role === 0 ? cell.checkTag.active : cell.subCheckTag.active)) continue;
            cell.clickToggle(null, String(role));
            cell.UpdateItem(row, 0);
            if (role === 0 ? cell.checkTag.active : cell.subCheckTag.active) throw Error(`${row.name || row.uid}: 체크 해제 실패`);
            cleared++;
          }
        }
        for (const row of rows) {
          cell.UpdateItem(row, 0);
          if (cell.checkTag.active || cell.subCheckTag.active) throw Error('선택이 남아 있습니다. 게임 화면을 확인해주세요.');
        }
      });
    } catch (error) {
      throw Error(`${cleared}개 해제 후 중단: ${error.message}\n저장하지 않았습니다. 현재 선택 상태를 확인해주세요.`);
    } finally { panel.updatePersonLabel(); }
    return `정식·예비 전체 체크 ${cleared}개 해제. 아직 저장하지 않았습니다.\n새 명단을 추가하거나, 빈 명단으로 저장하려면 게임의 완료 버튼을 누르세요.`;
  }
  function run(official, reserve) {
    const panel = findPanel(), tasks = plan(panel, official, reserve), added = [];
    // 같은 동기 실행 안에서 선택을 검사하고 적용합니다. 실패하면 이번 추가만 되돌립니다.
    withCell(panel, cell => {
      try {
        for (const task of tasks) {
          cell.UpdateItem(task.data, 0);
          if (task.existing >= 0) continue;
          cell.clickToggle(null, String(task.role));
          cell.UpdateItem(task.data, 0);
          if (!(task.role === 0 ? cell.checkTag.active : cell.subCheckTag.active)) {
            throw Error(`${task.name}: 선택 실패 (정원 또는 참가 조건 확인)`);
          }
          added.push(task);
        }
      } catch (error) {
        const failed = [];
        for (const task of added.reverse()) {
          try {
            cell.UpdateItem(task.data, 0);
            if (task.role === 0 ? cell.checkTag.active : cell.subCheckTag.active) cell.clickToggle(null, String(task.role));
            cell.UpdateItem(task.data, 0);
            if (task.role === 0 ? cell.checkTag.active : cell.subCheckTag.active) failed.push(task.name);
          } catch { failed.push(task.name); }
        }
        throw Error(error.message + (failed.length ? '\n되돌리기 확인 필요: ' + failed.join(', ') : '\n이번 추가를 되돌렸으며 저장하지 않았습니다.'));
      }
    });
    panel.updatePersonLabel();
    panel.choiceClick();
    return `추가 선택 ${added.length}명, 이미 선택 ${tasks.length - added.length}명.\n게임의 완료 처리를 호출했습니다. 참가 명단을 다시 열어 저장 결과를 확인해주세요. (서버 저장 성공은 아직 미확인)`;
  }
  const box = document.createElement('section');
  box.id = 'tc-standalone-register';
  box.style.cssText = 'position:fixed;right:16px;top:16px;width:min(360px,calc(100vw - 32px));box-sizing:border-box;max-height:90vh;overflow:auto;background:#172132;color:white;padding:16px;z-index:2147483647;border:1px solid #7594bd;border-radius:10px;font:14px sans-serif;box-shadow:0 4px 24px #0008';
  const style = document.createElement('style'); style.textContent = '#tc-standalone-register *{box-sizing:border-box}#tc-standalone-register button,#tc-standalone-register select{font:13px sans-serif;border:1px solid #526786;border-radius:6px;padding:8px;margin:4px 4px 8px 0;background:#253b59;color:#fff;cursor:pointer}#tc-standalone-register button:disabled{opacity:.5;cursor:wait}#tc-standalone-register textarea{background:#101a2a;color:#fff;border:1px solid #526786;border-radius:6px;padding:8px;resize:vertical;font:14px sans-serif}#tc-standalone-register label{display:block;margin-top:8px}'; box.append(style);
  const title = document.createElement('strong'); title.textContent = '거인의협곡 참가자 등록 · 독립형'; box.append(title);
  const hint = document.createElement('p'); hint.textContent = '바깥 화면에서는 군단을 선택하고 참가자 화면 열기를 누르세요. 쉼표·띄어쓰기·줄바꿈은 모두 사람 구분자입니다. 전체 체크 해제는 현재 편집 중인 군단의 정식·예비 선택을 해제합니다.'; box.append(hint);
  const legionSelect = document.createElement('select');
  for (const [value, label] of [['0', '1군단'], ['1', '2군단']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; legionSelect.append(option);
  }
  legionSelect.value = '0'; box.append(legionSelect);
  const open = document.createElement('button'); open.textContent = '참가자 화면 열기'; box.append(open);
  const inputs = ['정식 참가자', '예비 참가자'].map(label => {
    const el = document.createElement('label'); el.textContent = label;
    const area = document.createElement('textarea'); area.rows = 5; area.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin:6px 0 12px';
    el.append(area); box.append(el); return area;
  });
  const output = document.createElement('pre'); output.style.cssText = 'white-space:pre-wrap;font:13px sans-serif';
  let submitted = false;
  function button(label, action) {
    const b = document.createElement('button'); b.textContent = label; b.style.marginRight = '6px';
    b.onclick = () => { if (open.disabled) return; try { action(); } catch (e) { output.textContent = e.message; console.error(e); } };
    box.append(b); return b;
  }
  button('이름 확인', () => {
    const tasks = plan(findPanel(), inputs[0].value, inputs[1].value);
    output.textContent = tasks.map(t => `${t.role ? '예비' : '정식'} · ${t.name} · ${t.existing >= 0 ? '이미 선택됨' : '추가 예정'}`).join('\n');
  });
  const register = button('추가 후 완료', () => {
    if (submitted) return;
    output.textContent = run(inputs[0].value, inputs[1].value);
    submitted = true; register.disabled = true;
  });
  button('전체 체크 해제', () => {
    output.textContent = clearSelection();
    submitted = false; register.disabled = false;
  });
  open.onclick = async () => {
    if (open.disabled) return;
    open.disabled = true; register.disabled = true; legionSelect.disabled = true;
    try {
      await openEditor(Number(legionSelect.value), text => { output.textContent = text; });
      submitted = false;
      output.textContent = `${Number(legionSelect.value) + 1}군단 준비 완료. 명단을 입력하고 이름 확인을 누르세요.`;
    } catch (error) { output.textContent = error.message; }
    finally { open.disabled = false; register.disabled = submitted; legionSelect.disabled = false; }
  };
  box.append(output);
  if (host) {
    box.id = panelId;
    style.textContent = style.textContent.replaceAll('#tc-standalone-register', '#' + panelId);
    box.className = 'tw-all-embedded-tool';
    box.style.cssText = 'min-width:0;color:#eee;font:12px sans-serif';
    title.textContent = '거인의협곡 참가자 등록';
    output.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;font:12px sans-serif';
    host.replaceChildren(box);
    return;
  }
  const content = document.createElement('div');
  content.id = 'tc-standalone-content';
  for (const child of [...box.children]) if (child !== title && child !== style) content.append(child);
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:8px;position:sticky;top:0;background:#172132;z-index:1';
  title.style.cssText = 'flex:1;min-width:0;cursor:move;touch-action:none;user-select:none;font-size:14px;padding:8px 0';
  title.title = '드래그하여 이동';
  const minimize = document.createElement('button');
  minimize.type = 'button'; minimize.textContent = '−'; minimize.title = '최소화'; minimize.ariaLabel = '최소화';
  minimize.style.cssText = 'flex:none;margin:0;width:28px;height:28px;font-size:20px;line-height:20px;padding:0';
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = '×'; close.title = '닫기'; close.ariaLabel = '닫기';
  close.style.cssText = minimize.style.cssText;
  close.onclick = event => { event.preventDefault(); event.stopPropagation(); box.remove(); };
  header.append(title, minimize, close); box.append(header, content); document.body.append(box);
  function position(left, top) {
    const rect = box.getBoundingClientRect();
    box.style.right = 'auto';
    box.style.left = Math.max(0, Math.min(left, G.innerWidth - rect.width)) + 'px';
    box.style.top = Math.max(0, Math.min(top, G.innerHeight - rect.height)) + 'px';
  }
  let drag = null;
  title.onpointerdown = event => {
    if (event.button !== 0) return;
    const rect = box.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
    title.setPointerCapture(event.pointerId); event.preventDefault();
  };
  title.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    position(event.clientX - drag.x, event.clientY - drag.y);
  };
  title.onpointerup = title.onpointercancel = title.onlostpointercapture = () => { drag = null; };
  let collapsed = false, lastPointerToggle = -Infinity;
  function toggleMinimize() {
    collapsed = !collapsed;
    content.hidden = collapsed;
    content.style.setProperty('display', collapsed ? 'none' : 'block', 'important');
    minimize.textContent = collapsed ? '□' : '−';
    minimize.title = minimize.ariaLabel = collapsed ? '펼치기' : '최소화';
    const rect = box.getBoundingClientRect(); position(rect.left, rect.top);
  }
  minimize.onpointerup = event => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    lastPointerToggle = Date.now(); toggleMinimize();
  };
  minimize.onclick = event => {
    event.preventDefault(); event.stopPropagation();
    if (event.detail === 0 || Date.now() - lastPointerToggle > 600) toggleMinimize();
  };
  // 게임의 전역 입력 처리기로 UI 조작 이벤트가 전달되지 않게 합니다.
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend']) {
    box.addEventListener(name, event => event.stopPropagation());
  }
  inputs.forEach((el, i) => { if (drafts[i] !== undefined) el.value = drafts[i]; });
})();
