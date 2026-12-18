# 거인의협곡 참가자 등록 — 독립형

`titan-canyon-standalone.js` 하나만 실행합니다. 올인원 로더, 조사기, Tampermonkey, 외부 라이브러리가 필요하지 않습니다. 로그인된 탑워 게임 페이지의 `cc` 런타임은 필요합니다.

게임의 개발자 도구 Console에서 아래 코드를 실행하세요. `cc`가 없는 경우 Console 상단에서 게임이 실행 중인 프레임을 선택하세요.

```js
fetch('https://raw.githubusercontent.com/hiphop5782/topwar-inline-script/codex/cq26-merit-exporter/titan-canyon/titan-canyon-standalone.js?t=' + Date.now(), { cache: 'no-store' })
  .then(r => { if (!r.ok) throw new Error('다운로드 실패: HTTP ' + r.status); return r.text(); })
  .then(code => (0, eval)(code))
  .catch(console.error);
```

1. 독립 창에서 1·2군단을 선택하고 **참가자 화면 열기**를 누릅니다.
2. 정식·예비 명단을 쉼표, 띄어쓰기, 탭 또는 줄바꿈으로 구분해 입력합니다. 닉네임 내부 공백도 구분자로 처리합니다.
3. **이름 확인 → 추가 후 완료**를 누릅니다.
4. 게임 참가 명단을 다시 열어 저장 결과를 확인합니다. 완료 함수 호출만으로 서버 저장 성공을 단정하지 않습니다.

기존 참가자는 유지합니다. 찾지 못한 이름, 동명이인, 정식·예비 충돌은 저장 전에 중단합니다. 정원 초과로 선택에 실패하면 이번에 추가한 선택을 되돌립니다.

**전체 체크 해제**는 현재 열린 군단의 전체 멤버 목록을 대상으로 정식·예비 체크를 해제하고 결과를 검사합니다. 자동 저장하지 않으므로 새 명단을 추가할 수 있습니다. 빈 명단으로 저장하려면 게임의 완료 버튼을 누르세요.

올인원과 독립 창을 함께 사용할 경우 같은 참가 명단을 동시에 편집하지 마세요. 창의 **닫기**는 독립 UI만 제거합니다.

제목을 드래그하면 창을 이동할 수 있습니다. **최소화**를 누르면 제목줄만 남고, **펼치기**로 복원하면 입력한 명단과 진행 결과가 유지됩니다.

검증: `node --test titan-canyon/standalone.test.mjs`를 실행하면 올인원 전역값 없이 자동 진입과 등록을 모의 검증합니다.
