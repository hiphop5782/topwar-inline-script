const tabs = [
  ["toggle1", "기지 외관"], ["toggle3", "대열 외관"],
  ["toggle4", "기지 효과"], ["toggle10", "기지 오라"]
];

export async function collectAppearanceImages(nav, exporter, progress, cancelled) {
  const check = () => { if (cancelled()) throw new Error("사용자 중지"); };
  const counts = {};
  let opened = false;
  try {
    check();
    if (!nav.findProfileRoot()) {
      progress("프로필 열기");
      const result = await nav.openOwnProfile();
      if (!result?.ok) throw new Error(result?.reason || "프로필 열기 실패");
      opened = !result.alreadyOpen;
    }
    for (const [key, name] of tabs) {
      let data;
      for (let attempt = 0; attempt < 3; attempt++) {
        check();
        progress(name + " 목록 준비" + (attempt ? " · 재시도 " + attempt : ""));
        data = await nav.collectProfileTab(key);
        if (data?.ok) break;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500));
      }
      check();
      if (!data?.ok) throw new Error(name + " · " + (data?.reason || "목록 로딩 실패"));
      counts[key] = data.items?.length ?? data.count ?? 0;
    }
    check();
    return await exporter({counts, progress, cancelled});
  } finally {
    if (opened && nav.findProfileRoot()) await nav.closeOwnProfile();
  }
}

let card;
export function mountAppearanceImages(host, status) {
  status.textContent = "외관 이미지 수집";
  if (card) return host.replaceChildren(card);
  card = document.createElement("section");
  card.className = "tw-all-embedded-tool";
  const help = document.createElement("p");
  help.textContent = "기지 또는 월드에서 시작하세요. 기지 외관, 대열 외관, 기지 효과, 기지 오라의 PNG와 JSON을 ZIP으로 저장합니다.";
  const action = document.createElement("button");
  action.textContent = "외관 이미지 수집";
  const output = document.createElement("div");
  output.className = "tw-all-embedded-result";
  const progress = text => { output.textContent = text; };
  let running = false, stopped = false;
  action.onclick = async () => {
    if (running) {
      stopped = true;
      action.disabled = true;
      progress("중지 요청됨");
      return;
    }
    running = true;
    stopped = false;
    action.textContent = "중지";
    action.style.background = "#c62828";
    try {
      window.__TOPWAR_ALLINONE_INSTALLERS__.appearanceImages();
      const result = await collectAppearanceImages(window.TOPWAR_NAV, window.TOPWAR_EXPORT_APPEARANCE,
        progress, () => stopped);
      window.TOPWAR_APPEARANCE_RESULT = result;
      progress((result.qualityOk ? "완료" : "일부 누락") + " · " + result.saved + "/" + result.total +
        "장 · " + result.filename + (result.reason ? "\n" + result.reason : ""));
    } catch (error) {
      window.TOPWAR_APPEARANCE_RESULT = {ok:false,qualityOk:false,cancelled:stopped,reason:error.message};
      progress(stopped ? "사용자 중지" : "실패 · " + error.message);
    } finally {
      running = false;
      action.disabled = false;
      action.textContent = "외관 이미지 수집";
      action.style.background = "";
    }
  };
  card.append(help, action, output);
  host.replaceChildren(card);
}
