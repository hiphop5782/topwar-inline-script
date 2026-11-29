const ACTIVITY_ID = 20200326;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function selectGameToggle(cc, toggle, selected, label) {
  if (selected()) return;
  if (!toggle?.node?.activeInHierarchy || toggle.interactable === false)
    throw new Error(`${label}: 탭을 선택할 수 없습니다.`);
  const events = toggle.checkEvents || [];
  let emitted = false;
  const probe = { emit() { emitted = true; } };
  events.push(probe);
  try {
    // 활동 탭은 checkEvents 대신 런타임 node 'toggle' 리스너를 사용하기도 한다.
    if (typeof toggle.check === "function") toggle.check();
    else toggle.isChecked = true;
  } finally {
    const index = events.indexOf(probe);
    if (index >= 0) events.splice(index, 1);
  }
  await pause(150);
  if (selected()) return;
  if (!emitted) {
    if (typeof toggle._emitToggleEvents === "function") toggle._emitToggleEvents();
    else {
      if (events.length) cc.Component.EventHandler.emitEvents(events, toggle);
      toggle.node.emit?.("toggle", toggle);
    }
  }
  const until = Date.now() + 12000;
  while (Date.now() < until) {
    if (selected()) return;
    await pause(150);
  }
  throw new Error(`${label}: 선택 이벤트 후 화면이 전환되지 않았습니다. (checkEvents ${events.length}개)`);
}

export function rankingRows(list) {
  return list.map((row, index) => {
    let player = row.playerInfo || {};
    if (typeof player === "string") {
      try { player = JSON.parse(player); } catch { player = {}; }
    }
    return {
      rank: row.rank ?? index + 1,
      uid: String(row.uid ?? ""),
      nickname: player.username || player.nickname || "",
      serverId: row.serverId ?? "",
      score: row.score ?? "",
      level: row.lv ?? "",
      power: row.power ?? ""
    };
  });
}

export function rankingCsv(rows) {
  const cell = value => {
    let text = String(value ?? "");
    if (/^[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [
    ["순위", "UID", "닉네임", "서버", "점수", "레벨", "전투력"],
    ...rows.map(r => [r.rank, r.uid, r.nickname, r.serverId, r.score, r.level, r.power])
  ].map(row => row.map(cell).join(",")).join("\r\n");
}

export function rankingTsv(rows) {
  const cell = value => String(value ?? "").replace(/[\t\r\n]+/g, " ");
  return [
    ["순위", "UID", "닉네임", "서버", "점수", "레벨", "전투력"],
    ...rows.map(r => [r.rank, r.uid ? `'${r.uid}` : "",
      /^[=+@-]/.test(r.nickname) ? `'${r.nickname}` : r.nickname,
      r.serverId, r.score, r.level, r.power])
  ].map(row => row.map(cell).join("\t")).join("\n");
}

async function copyRanking(text) {
  // 버튼 클릭 시 동기 복사를 먼저 시도하여 브라우저의 사용자 동작 권한을 이용한다.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = "position:fixed;left:0;top:0;opacity:0;width:1px;height:1px";
  const focused = document.activeElement;
  document.body.append(textarea);
  let copied = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    copied = document.execCommand("copy");
  } catch {} finally {
    textarea.remove();
    focused?.focus?.({ preventScroll: true });
  }
  if (!copied) {
    try { await navigator.clipboard.writeText(text); copied = true; } catch {}
  }
  if (!copied) throw new Error("클립보드 복사에 실패했습니다. 복사 버튼을 다시 눌러주세요.");
}

export async function collectServerWarRanking({ cc = window.cc, status = () => {} } = {}) {
  if (!cc?.director?.getScene?.()) throw new Error("게임 로딩 후 실행하세요.");
  const className = c => cc.js?.getClassName?.(c) || c.constructor?.name || "";
  const walk = (root = cc.director.getScene()) => {
    const nodes = [], stack = [root], seen = new Set();
    while (stack.length && nodes.length < 20000) {
      const node = stack.pop();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      nodes.push(node);
      stack.push(...(node.children || []));
    }
    return nodes;
  };
  const find = type => walk().filter(n => n.activeInHierarchy)
    .flatMap(n => n._components || []).find(c => className(c) === type);
  const wait = async (fn, message) => {
    const until = Date.now() + 12000;
    while (Date.now() < until) {
      const value = fn();
      if (value) return value;
      await pause(150);
    }
    throw new Error(message);
  };
  const select = (toggle, selected, label) => selectGameToggle(cc, toggle, selected, label);
  const manager = find("UIManagerImpl");
  let activity = find("ActivityComponent");
  const existed = !!activity;
  const originalId = activity?._curShowActivityId;
  const originalCross = find("CrossServerActivity");
  const originalPage = originalCross?._CurrentPage;
  let opened = false, frame, dataInfo, output, failure;
  try {
    if (!activity) {
      const entries = walk().filter(n => n.activeInHierarchy && n.name === "IconActivityRegular");
      if (entries.length !== 1) throw new Error("일반 활동 입구를 찾지 못했습니다.");
      const button = entries[0].getComponent(cc.Button);
      if (!button?.clickEvents?.length || button.interactable === false)
        throw new Error("활동 입구를 사용할 수 없습니다.");
      status("활동창을 여는 중…");
      opened = true;
      cc.Component.EventHandler.emitEvents(button.clickEvents, button);
      activity = await wait(() => find("ActivityComponent"), "활동창 열기 시간 초과");
    }
    // 프리팹 자체가 아닌 UIManager가 관리하는 프레임의 설정으로 닫는다.
    frame = manager?.DataPool?.prefabActivityNew;
    for (let node = frame || activity.node; node && !dataInfo; node = node.parent) {
      dataInfo = (node._components || []).map(c => c.dataInfo)
        .find(info => info?.name === "prefabActivityNew");
    }
    if (!existed && (!dataInfo || typeof manager?.CloseUI !== "function"))
      throw new Error("활동창 복귀 연결을 확인하지 못했습니다.");

    status("서버전 개인랭킹을 여는 중…");
    if (Number(activity._curShowActivityId) !== ACTIVITY_ID) {
      const link = await wait(() => activity._toggleHandlerByActivityId?.[ACTIVITY_ID], "서버전 탭이 없습니다.");
      await select(link.toggleComponent, () => Number(activity._curShowActivityId) === ACTIVITY_ID, "서버전 활동 탭");
    }
    const cross = await wait(() => find("CrossServerActivity"), "서버전 로딩 시간 초과");
    const toggle = cc.find("titleNode/New ToggleContainer/toggle3", cross.node)?.getComponent(cc.Toggle);
    if (!toggle?.checkEvents?.some(e => e.handler === "onToggleClick" && String(e.customEventData) === "3"))
      throw new Error("개인랭킹 탭 연결이 변경되었습니다.");
    await select(toggle, () => Number(cross._CurrentPage) === 3, "개인랭킹 탭");
    const rank = await wait(() => find("CrossServerKillRank"), "개인랭킹 로딩 시간 초과");
    await wait(() => Array.isArray(rank._rankList) && rank._rankList.length, "랭킹 데이터가 비어 있습니다.");
    // 탭 전환 직후의 목록 갱신이 끝난 다음 배열 전체를 복사한다.
    let signature = "", stableSince = Date.now();
    await wait(() => {
      const next = JSON.stringify(rank._rankList);
      if (signature !== next) { signature = next; stableSince = Date.now(); }
      return Date.now() - stableSince >= 750;
    }, "랭킹 목록 갱신 시간 초과");
    output = {
      capturedAt: new Date().toISOString(),
      rows: rankingRows(rank._rankList),
      rawRows: JSON.parse(JSON.stringify(rank._rankList))
    };
    output.count = output.rows.length;
  } catch (error) { failure = error; }
  finally {
    status("원래 화면으로 돌아가는 중…");
    try {
      if (!existed && opened) {
        // 비동기 열기 중 오류가 난 경우에도 열린 프레임을 다시 찾는다.
        frame ||= manager?.DataPool?.prefabActivityNew;
        dataInfo ||= (frame?._components || []).map(c => c.dataInfo)
          .find(info => info?.name === "prefabActivityNew");
        if (frame && dataInfo && typeof manager?.CloseUI === "function") {
          manager.CloseUI(dataInfo);
          await wait(() => !manager.DataPool?.prefabActivityNew?.activeInHierarchy, "활동창 닫기 시간 초과");
        } else if (frame) throw new Error("활동창 자동 닫기에 실패했습니다.");
      } else if (activity && originalId != null) {
        if (Number(originalId) === ACTIVITY_ID && originalPage != null) {
          const cross = find("CrossServerActivity");
          await select(cc.find(`titleNode/New ToggleContainer/toggle${originalPage}`, cross?.node)?.getComponent(cc.Toggle),
            () => cross?._CurrentPage === originalPage, "원래 서버전 탭 복귀");
        } else if (activity._curShowActivityId !== originalId) {
          await select(activity._toggleHandlerByActivityId?.[originalId]?.toggleComponent,
            () => activity._curShowActivityId === originalId, "원래 활동 탭 복귀");
        }
      }
    } catch (error) {
      if (output) output.restoreError = error.message;
      else failure = new Error(`${failure?.message || "수집 실패"} / 복귀 실패: ${error.message}`);
    }
  }
  if (failure) throw failure;
  return output;
}

export function mountServerWarRankingTool(host, status) {
  const card = document.createElement("section");
  card.className = "tw-all-embedded-tool";
  const title = document.createElement("strong");
  title.textContent = "서버전 개인랭킹";
  const help = document.createElement("p");
  help.textContent = "활동창과 개인랭킹을 자동으로 열어 전체 인원을 읽습니다. 완료 후 원래 화면으로 돌아옵니다.";
  const action = document.createElement("button");
  action.textContent = "전체 랭킹 수집·CSV 다운로드";
  const again = document.createElement("button");
  again.textContent = "CSV 다시 다운로드";
  again.hidden = true;
  again.style.marginTop = "5px";
  const copyButton = document.createElement("button");
  copyButton.textContent = "구글 스프레드시트용 복사";
  copyButton.hidden = true;
  copyButton.style.marginTop = "5px";
  const message = document.createElement("div");
  message.className = "tw-all-embedded-result";
  let last = window.TOPWAR_SERVER_WAR_RANK_RESULT;
  if (last?.rows?.length) {
    again.hidden = false;
    copyButton.hidden = false;
    message.textContent = `${last.count}명 수집 결과 사용 가능`;
  }
  const download = () => {
    const blob = new Blob([rankingCsv(last.rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `server-war-personal-ranking-${last.capturedAt.replace(/[:.]/g, "-")}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  again.addEventListener("click", download);
  copyButton.addEventListener("click", async () => {
    copyButton.disabled = true;
    try {
      await copyRanking(rankingTsv(last.rows));
      message.textContent = `${last.count}명 복사 완료 · 구글 스프레드시트의 셀에 붙여넣으세요.${last.restoreError ? `\n화면 복귀 실패: ${last.restoreError}` : ""}`;
    } catch (error) { message.textContent = error.message; }
    finally { copyButton.disabled = false; }
  });
  action.addEventListener("click", async () => {
    if (window.__TOPWAR_SERVER_WAR_BUSY__) return;
    window.__TOPWAR_SERVER_WAR_BUSY__ = true;
    action.disabled = true;
    copyButton.disabled = true;
    again.disabled = true;
    try {
      last = await collectServerWarRanking({ status: text => { message.textContent = text; } });
      window.TOPWAR_SERVER_WAR_RANK_RESULT = last;
      again.hidden = false;
      copyButton.hidden = false;
      download();
      message.textContent = `${last.count}명 수집 · CSV 다운로드 요청 완료\n${last.restoreError ? `화면 복귀 실패: ${last.restoreError}` : "원래 화면 복귀 완료"}`;
    } catch (error) { message.textContent = `실행 실패: ${error.message}`; }
    finally {
      action.disabled = false;
      copyButton.disabled = false;
      again.disabled = false;
      window.__TOPWAR_SERVER_WAR_BUSY__ = false;
    }
  });
  card.append(title, help, action, copyButton, again, message);
  host.replaceChildren(card);
  status.textContent = "서버전 개인랭킹 도구 연결 완료";
}
